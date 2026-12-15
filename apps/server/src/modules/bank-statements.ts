import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  addDays, BANK_TXN_TYPE_CODES, bankReconCarried, bankReconSummary, bankTxnType, classifyBankLine, d, formatDate, guessStatementMapping, htmlTableRows, mapStatementRows, MATCH_DEFAULTS,
  prepareStatement, proposeMatches, statementHeaderSignature, ZERO, type BankRule, type MatchBookLine, type MatchProposal, type MatchStmtLine, type StatementMapping,
} from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, notFound, parse, requireCompany, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { readSheets } from './trade-import.js';
import { closingOf, fiscalYearOf, leafTotals, loadChart } from './gl/balances.js';

/**
 * นำเข้า Bank statement + กระทบยอดอัตโนมัติ (HANDOFF 229 · เจ้าของ 01/12/2569 ระยะที่ 1: Excel/CSV)
 * 1) ตรวจแฟ้ม (preview — ไม่บันทึก): อ่าน .xlsx/.csv (UTF-8 หรือ TIS-620)/ตาราง HTML (.xls ของธนาคาร) → จับคู่คอลัมน์ (แบบของบัญชีเงินฝากนี้ หรือเดาจากหัวตาราง)
 *    → บรรทัดมาตรฐาน · ตรวจยอดคงเหลือทีละแถว · รายการซ้ำที่นำเข้าแล้ว (line_hash) · นอกช่วงวันที่ · จัดประเภท (กฎของบริษัท → เลขบัญชีของบริษัท → คำทั่วไป)
 * 2) นำเข้า (ผู้ใช้ยืนยัน): บันทึกเฉพาะรายการใหม่ · จำแบบคอลัมน์ · ยอดคงเหลือ ณ วันสิ้นงวด → fin_bank_statement (ถ้ายังไม่มี) · ยืนยันคู่ที่มั่นใจสูงให้อัตโนมัติ (ตั้งค่าได้)
 * 3) กระทบยอด: จับคู่แล้ว · มีในธนาคารแต่ไม่มีในบัญชี · มีในบัญชีแต่ไม่มีในธนาคาร + คู่ที่ระบบเสนอ (ผู้ใช้ติ๊กยืนยัน) · จับคู่เอง/ยกเลิก
 *    จับคู่ = ตั้ง gl_journal_line.bank_cleared_date = วันที่รายการธนาคารล่าสุดในคู่ (หน้ากระทบยอดแบบติ๊กเดิมเห็นตรงกัน) · ยกเลิก = ล้างเป็นว่าง
 * ไม่แตะยอดในใบสำคัญ · ไม่สร้างใบสำคัญเอง — รายการค่าธรรมเนียม/ดอกเบี้ย ฯลฯ มีปุ่มเสนอใบสำคัญ (เปิดหน้าใบสำคัญพร้อมรายการ ผู้ใช้บันทึกเอง)
 */
const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
const MAX_ROWS = 20000;
/** บรรทัดบัญชีก่อน "ตั้งแต่" ที่ยังไม่กระทบ ใช้จับคู่ได้ย้อนหลังกี่วัน (เช่น เช็คจ่ายปลายเดือนก่อนที่ธนาคารตัดต้นเดือนนี้) */
const LOOKBACK_DAYS = 90;

const col = z.number().int().min(0).max(300).nullable();
export const statementMappingSchema = z.object({
  header_row: z.number().int().min(-1).max(1000),
  first_row: z.number().int().min(0).max(100000),
  date: z.number().int().min(0).max(300),
  time: col,
  description: z.array(z.number().int().min(0).max(300)).max(8),
  amount_mode: z.enum(['split', 'signed', 'drcr']),
  withdrawal: col, deposit: col, amount: col, drcr: col,
  sign_positive: z.enum(['D', 'W']),
  balance: col, reference: col, counterparty: col,
  date_order: z.enum(['dmy', 'mdy', 'ymd']),
  year: z.enum(['auto', 'be', 'ce']),
}).superRefine((m, ctx) => {
  if (m.amount_mode === 'split' && (m.withdrawal === null || m.deposit === null)) ctx.addIssue({ code: 'custom', message: 'เลือกคอลัมน์ "ถอน" และ "ฝาก" (หรือเปลี่ยนเป็นแบบยอดเงินคอลัมน์เดียว)' });
  if (m.amount_mode !== 'split' && m.amount === null) ctx.addIssue({ code: 'custom', message: 'เลือกคอลัมน์ "จำนวนเงิน"' });
  if (m.amount_mode === 'drcr' && m.drcr === null) ctx.addIssue({ code: 'custom', message: 'เลือกคอลัมน์ DR/CR (เงินเข้า/ออก)' });
});

type Ctx = AuthContext & { companyId: string };
type Bank = { id: string; code: string; name: string; account_number: string | null; gl_account_id: string };

async function bankOf(db: Db, companyId: string, id: string): Promise<Bank> {
  const b = await db.selectFrom('md_bank_account').select(['id', 'code', 'name', 'account_number', 'gl_account_id']).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!b) throw notFound('บัญชีเงินฝาก');
  if (!b.gl_account_id) throw badRequest(`บัญชีเงินฝาก ${b.code} ยังไม่ได้ผูกเลขที่บัญชี — กำหนดที่ รายละเอียดบัญชีเงินฝาก`);
  return b as Bank;
}

/** sys_activity_log.doc_no ยาวได้ 30 ตัว */
const logNo = (s: string | null | undefined) => (s ?? '').slice(0, 30) || null;
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const iso = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const money = (v: unknown) => d(v as string).toFixed(2);

/** แฟ้มที่ผู้ใช้ส่งมา → ตาราง (xlsx · csv UTF-8/TIS-620 · ตาราง HTML ที่ธนาคารตั้งชื่อเป็น .xls) */
function readStatementFile(fileName: string, b64: string, sheet = 0): { sheets: string[]; sheet: number; rows: string[][] } {
  const buf = Buffer.from(b64.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw badRequest('แฟ้มว่าง — เลือกแฟ้มใหม่');
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') throw badRequest('แฟ้ม PDF — เลือกแฟ้มใหม่จากปุ่ม เลือกแฟ้มจากธนาคาร (ระบบอ่านตาราง PDF ให้ในเครื่อง)');
  const head = buf.subarray(0, 600).toString('latin1').replace(/^\xEF\xBB\xBF/, '').trimStart().toLowerCase();
  if (head.startsWith('<')) {
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-874').decode(buf);
    const rows = htmlTableRows(text);
    if (!rows.length) throw badRequest('ไม่พบตารางรายการในแฟ้ม — ส่งออกจากธนาคารเป็น Excel (.xlsx) หรือ CSV แล้วเลือกแฟ้มใหม่');
    return { sheets: ['ตาราง'], sheet: 0, rows };
  }
  const sheets = readSheets(fileName, buf);
  const i = Math.min(Math.max(0, sheet), sheets.length - 1);
  return { sheets: sheets.map((s, k) => s.name || `แผ่นที่ ${k + 1}`), sheet: i, rows: sheets[i]!.rows };
}

async function rulesOf(db: Db, companyId: string): Promise<BankRule[]> {
  const rows = await db.selectFrom('fin_bank_rule').select(['id', 'seq', 'contains', 'direction', 'amount_min', 'amount_max', 'txn_type', 'gl_account_id', 'group_daily', 'bank_account_id'])
    .where('company_id', '=', companyId).where('deleted_at', 'is', null).where('status', '=', 'A').orderBy('seq').orderBy('created_at').execute();
  return rows.map((r) => ({ ...r, direction: (r.direction as 'D' | 'W' | null) ?? null, amount_min: r.amount_min === null ? null : money(r.amount_min), amount_max: r.amount_max === null ? null : money(r.amount_max), seq: Number(r.seq) }));
}
async function ownAccountsOf(db: Db, companyId: string, bankId: string) {
  return (await db.selectFrom('md_bank_account').select('account_number').where('company_id', '=', companyId).where('deleted_at', 'is', null).where('id', '<>', bankId).execute())
    .map((r) => r.account_number ?? '').filter((x) => x.replace(/\D/g, '').length >= 6);
}
async function templateOf(db: Db, companyId: string, bankId: string) {
  const t = await db.selectFrom('fin_bank_template').select(['id', 'mapping', 'header_signature', 'match_days', 'auto_accept', 'match_daily_total']).where('company_id', '=', companyId).where('bank_account_id', '=', bankId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!t) return null;
  const mapping = (typeof t.mapping === 'string' ? JSON.parse(t.mapping) : t.mapping) as StatementMapping | null;
  return { id: t.id, mapping, header_signature: t.header_signature, match_days: Number(t.match_days), auto_accept: !!t.auto_accept, daily_total: t.match_daily_total !== false };
}

const analyzeBase = z.object({
  bank_account_id: uuid, file_name: z.string().trim().min(1).max(200), data: z.string().min(1).optional(), sheet: z.number().int().min(0).max(50).optional(),
  // แฟ้ม PDF: หน้าจออ่านตารางจาก PDF ในเครื่องผู้ใช้ (pdfjs) แล้วส่งเป็นแถว — ตรวจ/จับคู่คอลัมน์/นำเข้าแบบเดียวกับ Excel
  rows: z.array(z.array(z.string().max(2000).transform((v) => v.replace(/\u0000/g, ''))).max(40)).max(MAX_ROWS).optional(),   // \u0000 จาก PDF บางแฟ้ม — PostgreSQL รับไม่ได้
  mapping: statementMappingSchema.optional(), period_from: isoDate.optional(), period_to: isoDate.optional(),
});
const hasFile = (b: { data?: string; rows?: string[][] }) => !!b.data || !!b.rows;
const analyzeBody = analyzeBase.refine(hasFile, { message: 'เลือกแฟ้มจากธนาคารก่อน' });

/** ตรวจแฟ้ม (ไม่บันทึก) — ใช้ทั้งหน้าตรวจและตอนนำเข้า (นำเข้าคำนวณใหม่ที่ server เสมอ) */
async function analyze(db: Db, a: Ctx, bank: Bank, b: z.infer<typeof analyzeBase>) {
  const file = b.rows ? { sheets: ['PDF'], sheet: 0, rows: b.rows } : readStatementFile(b.file_name, b.data!, b.sheet ?? 0);
  if (file.rows.length > MAX_ROWS) throw badRequest(`แฟ้มมี ${file.rows.length.toLocaleString()} แถว เกิน ${MAX_ROWS.toLocaleString()} แถว — ส่งออกจากธนาคารทีละเดือน`);
  const tpl = await templateOf(db, a.companyId, bank.id);
  const tplMatches = !!tpl?.mapping && !!tpl.header_signature && statementHeaderSignature(file.rows, tpl.mapping) === tpl.header_signature;
  const mapping: StatementMapping = b.mapping ?? (tplMatches ? tpl!.mapping! : guessStatementMapping(file.rows));
  const mappingSource: 'given' | 'template' | 'guess' = b.mapping ? 'given' : tplMatches ? 'template' : 'guess';
  const parsed = mapStatementRows(file.rows, mapping);
  const prep = prepareStatement(parsed);
  const hashes = prep.keys.map(sha);
  const dup = new Set<string>();
  for (let i = 0; i < hashes.length; i += 1000) {
    const chunk = hashes.slice(i, i + 1000);
    if (!chunk.length) continue;
    for (const r of await db.selectFrom('fin_bank_statement_line').select('line_hash').where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id)
      .where('deleted_at', 'is', null).where('line_hash', 'in', chunk).execute()) dup.add(r.line_hash);
  }
  const rules = await rulesOf(db, a.companyId), own = await ownAccountsOf(db, a.companyId, bank.id);
  const from = b.period_from ?? prep.from, to = b.period_to ?? prep.to;
  const rows = prep.rows.map((r, i) => {
    const c = classifyBankLine({ description: r.description, deposit: r.deposit, withdrawal: r.withdrawal, reference: r.reference }, rules, { bankAccountId: bank.id, ownAccounts: own });
    return { ...r, hash: hashes[i]!, type: c.type, type_th: bankTxnType(c.type).th, type_source: c.source, rule_id: c.rule_id, group_daily: c.group_daily,
      check: prep.checks[i] ?? null, expected: prep.expected[i] ?? null, duplicate: dup.has(hashes[i]!), out_of_period: !!from && !!to && (r.date < from || r.date > to) };
  });
  // ยอดคงเหลือ ณ วันสิ้นงวด (แถวสุดท้ายที่ไม่เกินวันถึงและมียอดคงเหลือ)
  const closingAtTo = to ? [...rows].reverse().find((r) => r.date <= to && r.balance !== null)?.balance ?? null : null;
  // รายการเดิมในช่วงวันที่ของแฟ้มนี้ที่ไม่มีในแฟ้มนี้ (เจ้าของ 15/12/2569 "แก้แฟ้มแล้วนำเข้าอีกรอบ ระบบต้องแยกให้ชัด")
  // นำเข้าแบบ "แฟ้มแก้ไข — แทนที่ของเดิม" = ลบรายการเหล่านี้ · แบบ "เพิ่ม" = คงไว้
  const stale = prep.from && prep.to ? await staleLines(db, a.companyId, bank.id, prep.from, prep.to, new Set(hashes)) : [];
  return {
    file, mapping, mapping_source: mappingSource, template: tpl, template_matches: tplMatches, parsed, prep, rows, period_from: from, period_to: to, closing_at_to: closingAtTo, stale,
    summary: {
      stale: stale.length, stale_matched: stale.filter((s) => s.matched).length,
      count: rows.length, new_count: rows.filter((r) => !r.duplicate).length, duplicates: rows.filter((r) => r.duplicate).length, balance_errors: prep.balance_errors,
      out_of_period: rows.filter((r) => r.out_of_period).length, opening: prep.opening, closing: prep.closing, from: prep.from, to: prep.to,
      deposits: prep.deposits, withdrawals: prep.withdrawals, order: prep.order, errors: parsed.errors.length, skipped: parsed.skipped.length,
    },
  };
}

type StaleLine = { id: string; import_id: string; file_name: string; txn_date: string; txn_time: string | null; description: string; withdrawal: string; deposit: string; balance: string | null;
  matched: boolean; vouchers: string | null };
/** รายการธนาคารที่นำเข้าไว้แล้ว (ทุกแฟ้มของบัญชีนี้) ในช่วงวันที่ from–to ที่ไม่มีในแฟ้มใหม่ (เทียบ line_hash) */
async function staleLines(db: Db, co: string, bankId: string, from: string, to: string, keep: Set<string>): Promise<StaleLine[]> {
  const rows = (await sql<StaleLine & { line_hash: string }>`
      SELECT s.id, s.import_id, i.file_name, s.txn_date::text AS txn_date, s.txn_time, s.description, s.withdrawal::text AS withdrawal, s.deposit::text AS deposit, s.balance::text AS balance, s.line_hash,
             EXISTS (SELECT 1 FROM fin_bank_match_line ml WHERE ml.statement_line_id = s.id AND ml.deleted_at IS NULL) AS matched,
             (SELECT string_agg(DISTINCT j.voucher_no, ', ') FROM fin_bank_match_line ml JOIN fin_bank_match_line g ON g.match_id = ml.match_id AND g.gl_line_id IS NOT NULL AND g.deleted_at IS NULL
                JOIN gl_journal_line l ON l.id = g.gl_line_id JOIN gl_journal j ON j.id = l.journal_id
               WHERE ml.statement_line_id = s.id AND ml.deleted_at IS NULL) AS vouchers
        FROM fin_bank_statement_line s JOIN fin_bank_statement_import i ON i.id = s.import_id
       WHERE s.company_id = ${co} AND s.bank_account_id = ${bankId} AND s.deleted_at IS NULL AND s.txn_date >= ${from} AND s.txn_date <= ${to}
       ORDER BY s.txn_date, s.txn_time NULLS FIRST, s.import_id, s.line_no LIMIT 50000`.execute(db)).rows;
  return rows.filter((r) => !keep.has(r.line_hash)).map(({ line_hash: _h, ...r }) => ({ ...r, matched: !!r.matched }));
}

/* ------------------------------------------------------------------ ข้อมูลสำหรับจับคู่ */
type StmtRow = { id: string; import_id: string; line_no: number; txn_date: string; txn_time: string | null; description: string; txn_type: string; type_source: string; group_daily: boolean;
  counterparty: string | null; reference: string | null; withdrawal: string; deposit: string; balance: string | null; match_id: string | null };
type BookRow = { id: string; journal_id: string; voucher_no: string; voucher_date: string; description: string | null; debit: string; credit: string; source_doc_no: string | null;
  reference: string | null; bank_cleared_date: string | null; cheques: string | null; match_id: string | null };

async function stmtLines(db: Db, co: string, bankId: string, from: string, to: string, onlyOpen = false) {
  const rows = (await sql<StmtRow>`
      SELECT s.id, s.import_id, s.line_no, s.txn_date::text AS txn_date, s.txn_time, s.description, s.txn_type, s.type_source, s.group_daily, s.counterparty, s.reference,
             s.withdrawal::text AS withdrawal, s.deposit::text AS deposit, s.balance::text AS balance,
             (SELECT ml.match_id FROM fin_bank_match_line ml WHERE ml.statement_line_id = s.id AND ml.deleted_at IS NULL LIMIT 1) AS match_id
        FROM fin_bank_statement_line s
       WHERE s.company_id = ${co} AND s.bank_account_id = ${bankId} AND s.deleted_at IS NULL AND s.txn_date >= ${from} AND s.txn_date <= ${to}
       ORDER BY s.txn_date, s.txn_time NULLS FIRST, s.import_id, s.line_no LIMIT 20000`.execute(db)).rows;
  return onlyOpen ? rows.filter((r) => !r.match_id) : rows;
}
async function bookLines(db: Db, co: string, bank: Bank, from: string, to: string) {
  return (await sql<BookRow>`
      SELECT l.id, j.id AS journal_id, j.voucher_no, j.voucher_date::text AS voucher_date, coalesce(l.description, j.description) AS description, l.debit::text AS debit, l.credit::text AS credit,
             h.doc_no AS source_doc_no, j.reference, l.bank_cleared_date::text AS bank_cleared_date,
             (SELECT string_agg(c.cheque_no, ',') FROM fin_cheque c WHERE c.company_id = j.company_id AND c.deleted_at IS NULL
                 AND (c.pass_journal_id = j.id OR c.source_journal_id = j.id OR (j.source_header_id IS NOT NULL AND (c.source_header_id = j.source_header_id OR c.deposit_header_id = j.source_header_id)))) AS cheques,
             (SELECT ml.match_id FROM fin_bank_match_line ml WHERE ml.gl_line_id = l.id AND ml.deleted_at IS NULL LIMIT 1) AS match_id
        FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id LEFT JOIN doc_header h ON h.id = j.source_header_id
       WHERE j.company_id = ${co} AND j.doc_status = 'N' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND l.account_id = ${bank.gl_account_id}
         AND j.voucher_date >= ${from} AND j.voucher_date <= ${to}
       ORDER BY j.voucher_date, j.voucher_no, l.line_no LIMIT 20000`.execute(db)).rows;
}
const stmtAmount = (s: { deposit: string; withdrawal: string }) => d(s.deposit).minus(d(s.withdrawal));
const bookAmount = (b: { debit: string; credit: string }) => d(b.debit).minus(d(b.credit));
const toStmt = (s: StmtRow): MatchStmtLine => ({ id: s.id, date: s.txn_date, amount: stmtAmount(s).toFixed(2), type: s.txn_type, group_daily: s.group_daily, reference: s.reference, description: `${s.description} ${s.counterparty ?? ''}` });
const toBook = (b: BookRow): MatchBookLine => ({ id: b.id, date: b.voucher_date, amount: bookAmount(b).toFixed(2), refs: [b.voucher_no, b.source_doc_no, b.reference].filter((x): x is string => !!x), cheques: (b.cheques ?? '').split(',').filter(Boolean) });

/** ช่วงที่ใช้: ตั้งแต่ (รายการก่อนหน้านี้ถือว่ากระทบแล้ว) ค่าเริ่มต้น = วันเริ่มของใบแจ้งยอดแรกที่นำเข้า (ไม่เกินวันเริ่มงวด) · ยังไม่เคยนำเข้า = ต้นปีบัญชี */
async function carryFromOf(db: Db, co: string, bankId: string, from: string, fyStart: string) {
  const r = await sql<{ m: string | null }>`SELECT min(period_from)::text AS m FROM fin_bank_statement_import WHERE company_id = ${co} AND bank_account_id = ${bankId} AND deleted_at IS NULL`.execute(db);
  const m = r.rows[0]?.m ?? null;
  return m ? (m < from ? m : from) : fyStart;
}

/** คู่ที่ระบบเสนอ (ไม่บันทึก) ของช่วงนี้ */
async function proposalsFor(db: Db, co: string, bank: Bank, from: string, to: string, carry: string, days: number, daily = true) {
  const stmt = await stmtLines(db, co, bank.id, carry < from ? carry : from, to, true);
  const book = (await bookLines(db, co, bank, addDays(carry, -LOOKBACK_DAYS), addDays(to, days))).filter((b) => !b.match_id && !b.bank_cleared_date);
  return { proposals: proposeMatches(stmt.map(toStmt), book.map(toBook), { window_days: days, daily_total: daily }), stmt, book };
}

/** จับคู่ (ตรวจทุกบรรทัดเป็นของบริษัท/บัญชีนี้ ยังไม่ถูกจับคู่) → ตั้งวันกระทบยอดของบรรทัดบัญชี */
async function createMatch(tx: Db, a: Ctx, bank: Bank, stmtIds: string[], glIds: string[], o: { kind: string; confidence: string | null; auto: boolean; reason: string | null }) {
  const sIds = [...new Set(stmtIds)], gIds = [...new Set(glIds)];
  if (!sIds.length || !gIds.length) throw badRequest('เลือกรายการธนาคารอย่างน้อย 1 รายการ และรายการในบัญชีอย่างน้อย 1 รายการ');
  const ss = (await sql<{ id: string; txn_date: string; deposit: string; withdrawal: string; matched: boolean }>`
      SELECT s.id, s.txn_date::text AS txn_date, s.deposit::text AS deposit, s.withdrawal::text AS withdrawal,
             EXISTS (SELECT 1 FROM fin_bank_match_line ml WHERE ml.statement_line_id = s.id AND ml.deleted_at IS NULL) AS matched
        FROM fin_bank_statement_line s WHERE s.company_id = ${a.companyId} AND s.bank_account_id = ${bank.id} AND s.deleted_at IS NULL AND s.id IN (${sql.join(sIds)}) FOR UPDATE`.execute(tx)).rows;
  if (ss.length !== sIds.length) throw notFound('รายการธนาคาร (ของบัญชีเงินฝากนี้)');
  const gs = (await sql<{ id: string; voucher_no: string; voucher_date: string; debit: string; credit: string; matched: boolean }>`
      SELECT l.id, j.voucher_no, j.voucher_date::text AS voucher_date, l.debit::text AS debit, l.credit::text AS credit,
             EXISTS (SELECT 1 FROM fin_bank_match_line ml WHERE ml.gl_line_id = l.id AND ml.deleted_at IS NULL) AS matched
        FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id
       WHERE j.company_id = ${a.companyId} AND l.account_id = ${bank.gl_account_id} AND l.deleted_at IS NULL AND j.deleted_at IS NULL AND j.doc_status = 'N' AND l.id IN (${sql.join(gIds)}) FOR UPDATE OF l`.execute(tx)).rows;
  if (gs.length !== gIds.length) throw badRequest('มีรายการในบัญชีที่ไม่ใช่บรรทัดบัญชีเงินฝากนี้ หรือใบสำคัญถูกยกเลิกแล้ว — โหลดหน้าใหม่แล้วเลือกอีกครั้ง');
  const taken = [...ss.filter((s) => s.matched).map(() => 'รายการธนาคาร'), ...gs.filter((g) => g.matched).map((g) => g.voucher_no)];
  if (taken.length) throw badRequest(`มีรายการที่จับคู่ไปแล้ว (${[...new Set(taken)].join(', ')}) — ยกเลิกการจับคู่เดิมก่อน หรือโหลดหน้าใหม่`);
  const sAmt = ss.reduce((t, s) => t.plus(stmtAmount(s)), ZERO), gAmt = gs.reduce((t, g) => t.plus(bookAmount(g)), ZERO);
  const diff = sAmt.minus(gAmt);
  if (!diff.isZero() && !o.reason) throw badRequest(`ยอดสองฝั่งไม่เท่ากัน (ธนาคาร ${sAmt.toFixed(2)} · บัญชี ${gAmt.toFixed(2)} · ต่าง ${diff.toFixed(2)}) — เลือกรายการให้ยอดเท่ากัน หรือใส่เหตุผลเพื่อจับคู่ทั้งที่ยอดต่าง`);
  const cleared = ss.reduce((m, s) => (s.txn_date > m ? s.txn_date : m), ss[0]!.txn_date);
  const m = await tx.insertInto('fin_bank_match').values({ company_id: a.companyId, bank_account_id: bank.id, kind: o.kind, confidence: o.confidence, auto: o.auto, cleared_date: cleared,
    stmt_amount: sAmt.toFixed(2), book_amount: gAmt.toFixed(2), difference: diff.toFixed(2), reason: o.reason, created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
  await tx.insertInto('fin_bank_match_line').values([
    ...sIds.map((id) => ({ company_id: a.companyId, match_id: m.id, statement_line_id: id, gl_line_id: null, created_by: a.userId, updated_by: a.userId })),
    ...gIds.map((id) => ({ company_id: a.companyId, match_id: m.id, statement_line_id: null, gl_line_id: id, created_by: a.userId, updated_by: a.userId })),
  ]).execute();
  await tx.updateTable('gl_journal_line').set({ bank_cleared_date: cleared }).where('id', 'in', gIds).where('company_id', '=', a.companyId).execute();
  await logActivity(tx, a, { module: 'BK', action: 'BANK_MATCH', docNo: logNo(`${bank.code} ${cleared}`), table: 'fin_bank_match', rowId: m.id,
    detail: { kind: o.kind, confidence: o.confidence, auto: o.auto, statement_lines: sIds.length, vouchers: [...new Set(gs.map((g) => g.voucher_no))], amount: sAmt.toFixed(2), difference: diff.toFixed(2), reason: o.reason } });
  return m.id;
}

/** จับคู่อัตโนมัติ: carryFrom = งวดที่หน้าจอเลือก (ไม่ส่ง = รวมรายการค้างตั้งแต่ใบแจ้งยอดแรกที่นำเข้า เช่น ตอนนำเข้าแฟ้ม) */
async function autoMatch(tx: Db, a: Ctx, bank: Bank, from: string, to: string, carryFrom?: string) {
  const fy = await fiscalYearOf(tx, a.companyId, to);
  const carry = carryFrom ?? await carryFromOf(tx, a.companyId, bank.id, from, iso(fy?.start_date) ?? from);
  const tpl = await templateOf(tx, a.companyId, bank.id);
  const { proposals } = await proposalsFor(tx, a.companyId, bank, from, to, carry, tpl?.match_days ?? MATCH_DEFAULTS.window_days, tpl?.daily_total ?? true);
  let n = 0;
  for (const p of proposals.filter((x) => x.auto)) { await createMatch(tx, a, bank, p.stmt_ids, p.book_ids, { kind: p.kind, confidence: p.confidence, auto: true, reason: null }); n++; }
  return n;
}

const ruleBody = z.object({
  bank_account_id: uuid.nullable().optional(), seq: z.number().int().min(0).max(100000).default(100), contains: z.string().trim().max(200).nullable().optional(),
  direction: z.enum(['D', 'W']).nullable().optional(), amount_min: z.union([z.string(), z.number()]).transform(String).nullable().optional(), amount_max: z.union([z.string(), z.number()]).transform(String).nullable().optional(),
  txn_type: z.string().refine((v) => (BANK_TXN_TYPE_CODES as string[]).includes(v), 'ประเภทรายการไม่ถูกต้อง'), gl_account_id: uuid.nullable().optional(), group_daily: z.boolean().default(false),
  status: z.enum(['A', 'I']).default('A'), remark: z.string().trim().max(200).nullable().optional(), apply: z.boolean().default(false),
});
const numOrNull = (v: string | null | undefined) => {
  const t = (v ?? '').replace(/,/g, '').trim();
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) throw badRequest(`ช่วงยอด "${v}" ต้องเป็นตัวเลขไม่ติดลบ`);
  return d(t).toFixed(2);
};

/** จัดประเภทรายการที่ระบบจัดเอง (ไม่ใช่ที่ผู้ใช้เลือก) ใหม่ตามกฎปัจจุบัน */
async function reclassify(tx: Db, a: Ctx, bankId: string | null) {
  const rules = await rulesOf(tx, a.companyId);
  let q = tx.selectFrom('fin_bank_statement_line').select(['id', 'bank_account_id', 'description', 'deposit', 'withdrawal', 'reference', 'txn_type', 'type_source', 'rule_id', 'group_daily'])
    .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('type_source', '<>', 'M');
  if (bankId) q = q.where('bank_account_id', '=', bankId);
  const lines = await q.limit(50000).execute();
  const own = new Map<string, string[]>();
  let n = 0;
  for (const l of lines) {
    if (!own.has(l.bank_account_id)) own.set(l.bank_account_id, await ownAccountsOf(tx, a.companyId, l.bank_account_id));
    const c = classifyBankLine({ description: l.description, deposit: money(l.deposit), withdrawal: money(l.withdrawal), reference: l.reference }, rules, { bankAccountId: l.bank_account_id, ownAccounts: own.get(l.bank_account_id) });
    if (c.type === l.txn_type && c.source === l.type_source && c.rule_id === l.rule_id && c.group_daily === l.group_daily) continue;
    await tx.updateTable('fin_bank_statement_line').set({ txn_type: c.type, type_source: c.source, rule_id: c.rule_id, group_daily: c.group_daily, updated_by: a.userId }).where('id', '=', l.id).execute();
    n++;
  }
  return n;
}

export function bankStatementRoutes(app: FastifyInstance, db: Db) {
  /** แบบคอลัมน์ ค่าการจับคู่ กฎ และแฟ้มที่นำเข้าแล้วของบัญชีเงินฝาก */
  app.get('/api/v1/bank-statements/setup', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ bank_account_id: uuid }), req.query);
    const bank = await bankOf(db, a.companyId, q.bank_account_id);
    const tpl = await templateOf(db, a.companyId, bank.id);
    const rules = await db.selectFrom('fin_bank_rule as r').leftJoin('gl_account as g', 'g.id', 'r.gl_account_id').leftJoin('md_bank_account as b', 'b.id', 'r.bank_account_id')
      .select(['r.id', 'r.seq', 'r.contains', 'r.direction', 'r.amount_min', 'r.amount_max', 'r.txn_type', 'r.gl_account_id', 'g.account_no', 'g.name_th as account_name', 'r.group_daily', 'r.status', 'r.remark', 'r.bank_account_id', 'b.code as bank_code'])
      .where('r.company_id', '=', a.companyId).where('r.deleted_at', 'is', null).orderBy('r.seq').orderBy('r.created_at').execute();
    const imports = (await sql<{ id: string; file_name: string; period_from: string; period_to: string; row_count: number; imported_count: number; duplicate_count: number; balance_errors: number;
        opening_balance: string | null; closing_balance: string | null; created_at: string; created_by_name: string | null; matched: number; lines: number; source: string }>`
        SELECT i.id, i.file_name, i.period_from::text AS period_from, i.period_to::text AS period_to, i.row_count, i.imported_count, i.duplicate_count, i.balance_errors,
               i.opening_balance::text AS opening_balance, i.closing_balance::text AS closing_balance, i.created_at::text AS created_at, u.display_name AS created_by_name,
               (SELECT count(*)::int FROM fin_bank_statement_line s JOIN fin_bank_match_line ml ON ml.statement_line_id = s.id AND ml.deleted_at IS NULL WHERE s.import_id = i.id AND s.deleted_at IS NULL) AS matched,
               (SELECT count(*)::int FROM fin_bank_statement_line s WHERE s.import_id = i.id AND s.deleted_at IS NULL) AS lines, i.source
          FROM fin_bank_statement_import i LEFT JOIN sys_user u ON u.id = i.created_by
         WHERE i.company_id = ${a.companyId} AND i.bank_account_id = ${bank.id} AND i.deleted_at IS NULL ORDER BY i.period_to DESC, i.created_at DESC LIMIT 60`.execute(db)).rows;
    return { bank, template: tpl, match_days: tpl?.match_days ?? MATCH_DEFAULTS.window_days, auto_accept: tpl?.auto_accept ?? true, daily_total: tpl?.daily_total ?? true,
      rules: rules.map((r) => ({ ...r, amount_min: r.amount_min === null ? null : money(r.amount_min), amount_max: r.amount_max === null ? null : money(r.amount_max) })), imports };
  });

  /**
   * รายการจากธนาคารที่นำเข้าแล้ว (ข้อมูลตามแฟ้มธนาคาร — ไม่ใช่บัญชี GL) ดู/ส่งออก Excel ตรวจนอกโปรแกรม (เจ้าของ 15/12/2569)
   * กรองตามแฟ้ม (ทั้งแฟ้ม ไม่สนวันที่) หรือช่วงวันที่ · สถานะจับคู่ · คำค้น
   */
  app.get('/api/v1/bank-statements/lines', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ bank_account_id: uuid, import_id: uuid.optional(), from: isoDate.optional(), to: isoDate.optional(), status: z.enum(['all', 'open', 'matched']).default('all'),
      q: z.string().trim().max(100).optional() }), req.query);
    const bank = await bankOf(db, a.companyId, q.bank_account_id);
    const like = q.q ? `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const rows = (await sql<{ id: string; import_id: string; file_name: string; txn_date: string; txn_time: string | null; description: string; counterparty: string | null; reference: string | null;
        txn_type: string; withdrawal: string; deposit: string; balance: string | null; matched: boolean; vouchers: string | null; cleared_date: string | null }>`
        SELECT s.id, s.import_id, i.file_name, s.txn_date::text AS txn_date, s.txn_time, s.description, s.counterparty, s.reference, s.txn_type,
               s.withdrawal::text AS withdrawal, s.deposit::text AS deposit, s.balance::text AS balance, (m.id IS NOT NULL) AS matched, m.cleared_date::text AS cleared_date,
               (SELECT string_agg(DISTINCT j.voucher_no, ', ') FROM fin_bank_match_line g JOIN gl_journal_line l ON l.id = g.gl_line_id JOIN gl_journal j ON j.id = l.journal_id
                 WHERE g.match_id = m.id AND g.gl_line_id IS NOT NULL AND g.deleted_at IS NULL) AS vouchers
          FROM fin_bank_statement_line s JOIN fin_bank_statement_import i ON i.id = s.import_id
          LEFT JOIN fin_bank_match_line ml ON ml.statement_line_id = s.id AND ml.deleted_at IS NULL
          LEFT JOIN fin_bank_match m ON m.id = ml.match_id AND m.deleted_at IS NULL
         WHERE s.company_id = ${a.companyId} AND s.bank_account_id = ${bank.id} AND s.deleted_at IS NULL
           ${q.import_id ? sql`AND s.import_id = ${q.import_id}` : sql``}
           ${!q.import_id && q.from ? sql`AND s.txn_date >= ${q.from}` : sql``} ${!q.import_id && q.to ? sql`AND s.txn_date <= ${q.to}` : sql``}
           ${q.status === 'open' ? sql`AND m.id IS NULL` : q.status === 'matched' ? sql`AND m.id IS NOT NULL` : sql``}
           ${like ? sql`AND (s.description ILIKE ${like} OR s.counterparty ILIKE ${like} OR s.reference ILIKE ${like})` : sql``}
         ORDER BY s.txn_date, s.txn_time NULLS FIRST, i.created_at, s.line_no LIMIT 20001`.execute(db)).rows;
    const truncated = rows.length > 20000;
    return { bank: { id: bank.id, code: bank.code, name: bank.name, account_number: bank.account_number }, truncated,
      rows: rows.slice(0, 20000).map((r) => ({ ...r, matched: !!r.matched, type_th: bankTxnType(r.txn_type).th })) };
  });

  /** ตรวจแฟ้ม — ไม่บันทึกอะไร */
  app.post('/api/v1/bank-statements/preview', async (req) => {
    const a = requireCompany(req);
    const b = parse(analyzeBody, req.body);
    const bank = await bankOf(db, a.companyId, b.bank_account_id);
    const r = await analyze(db, a, bank, b);
    return {
      sheets: r.file.sheets, sheet: r.file.sheet, preview: r.file.rows.slice(0, 40).map((x) => x.slice(0, 30).map((c) => String(c ?? ''))),
      width: Math.min(30, Math.max(0, ...r.file.rows.slice(0, 60).map((x) => x.length))), total_rows: r.file.rows.length,
      mapping: r.mapping, mapping_source: r.mapping_source, template_matches: r.template_matches, has_template: !!r.template?.mapping,
      rows: r.rows.map(({ hash: _h, ...x }) => x), errors: r.parsed.errors, summary: r.summary, period_from: r.period_from, period_to: r.period_to, closing_at_to: r.closing_at_to,
      stale: r.stale.slice(0, 2000).map(({ id: _i, import_id: _m, ...x }) => x),
    };
  });

  /** นำเข้า (ผู้ใช้ยืนยันแล้ว) — บันทึกเฉพาะรายการใหม่ ในทรานแซกชันเดียว */
  app.post('/api/v1/bank-statements/import', async (req) => {
    const a = requireCompany(req);
    const b = parse(analyzeBase.extend({ mapping: statementMappingSchema, period_from: isoDate, period_to: isoDate, save_template: z.boolean().default(true),
      // add = เพิ่มเฉพาะรายการใหม่ (เดือนใหม่/ต่อท้าย) · replace = แฟ้มแก้ไข แทนแฟ้มเดิม: รายการที่เหมือนเดิมย้ายมาอยู่แฟ้มนี้ (คู่ที่จับไว้คงอยู่)
      // ลบรายการเดิมในช่วงวันที่ของแฟ้มที่ไม่มีในแฟ้มนี้ · แฟ้มเดิมที่ไม่เหลือรายการหายจากรายการแฟ้ม (เจ้าของ 15/12/2569: "ถ้าแทนที่ file เดิมก็ไม่ควรจะมีอยู่")
      mode: z.enum(['add', 'replace']).default('add') }).refine(hasFile, { message: 'เลือกแฟ้มจากธนาคารก่อน' }), req.body);
    if (b.period_from > b.period_to) throw badRequest('ช่วงวันที่ไม่ถูกต้อง — วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด');
    const bank = await bankOf(db, a.companyId, b.bank_account_id);
    const r = await analyze(db, a, bank, b);
    if (r.parsed.errors.length) throw badRequest(`มีแถวที่อ่านไม่ได้ ${r.parsed.errors.length} แถว (เช่น แถว ${r.parsed.errors.slice(0, 5).map((e) => e.row).join(', ')}) — แก้การจับคู่คอลัมน์/รูปแบบวันที่ หรือแก้แฟ้ม แล้วตรวจใหม่`);
    if (!r.rows.length) throw badRequest('ไม่พบรายการในแฟ้ม — ตรวจแถวหัวตารางและคอลัมน์วันที่/จำนวนเงิน');
    const fresh = r.rows.filter((x) => !x.duplicate);
    const replace = b.mode === 'replace' ? r.stale : [];
    const takeHashes = b.mode === 'replace' ? r.rows.filter((x) => x.duplicate).map((x) => x.hash) : [];
    if (!fresh.length && !replace.length && !takeHashes.length) throw badRequest(`ทุกรายการในแฟ้มนำเข้าแล้ว (ซ้ำ ${r.rows.length} รายการ) — ไม่มีรายการใหม่${r.stale.length ? ` · มีรายการเดิม ${r.stale.length} รายการที่ไม่มีในแฟ้มนี้ — เลือก "แฟ้มแก้ไข — แทนที่ของเดิม" ถ้าต้องการลบ` : ''}`);
    const usedOld = replace.filter((x) => x.matched);
    if (usedOld.length) throw badRequest(`รายการเดิมที่จะถูกแทนที่ ${usedOld.length} รายการจับคู่กับใบสำคัญแล้ว (${[...new Set(usedOld.map((x) => x.vouchers).filter(Boolean))].slice(0, 5).join(', ')}) — ยกเลิกการจับคู่ก่อน (แท็บ จับคู่แล้ว) แล้วนำเข้าใหม่`);
    return db.transaction().execute(async (tx) => {
      // แฟ้มแก้ไข: ลบ (soft) รายการเดิมที่ไม่มีในแฟ้มนี้ · แฟ้มเดิมที่ไม่เหลือรายการ = ลบแฟ้มนั้นด้วย
      const touched = new Set(replace.map((x) => x.import_id));
      if (replace.length) {
        const ids = replace.map((x) => x.id);
        for (let i = 0; i < ids.length; i += 1000) {
          await tx.updateTable('fin_bank_statement_line').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('company_id', '=', a.companyId).where('id', 'in', ids.slice(i, i + 1000)).where('deleted_at', 'is', null).execute();
        }
      }
      const imp = await tx.insertInto('fin_bank_statement_import').values({ company_id: a.companyId, bank_account_id: bank.id, file_name: b.file_name, source: b.rows ? 'PDF' : 'EXCEL', period_from: b.period_from, period_to: b.period_to,
        row_count: r.rows.length, imported_count: fresh.length + takeHashes.length, duplicate_count: takeHashes.length ? 0 : r.rows.length - fresh.length, balance_errors: r.prep.balance_errors, opening_balance: r.prep.opening, closing_balance: r.prep.closing,
        mapping: JSON.stringify(r.mapping), created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
      // แฟ้มแก้ไข: รายการที่เหมือนเดิมย้ายมาอยู่แฟ้มนี้ (id เดิม → คู่ที่จับไว้คงอยู่)
      let taken = 0;
      for (let i = 0; i < takeHashes.length; i += 1000) {
        const chunk = takeHashes.slice(i, i + 1000);
        const own = tx.selectFrom('fin_bank_statement_line').select('import_id').distinct().where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id)
          .where('deleted_at', 'is', null).where('line_hash', 'in', chunk).where('import_id', '<>', imp.id);
        for (const o of await own.execute()) touched.add(o.import_id);
        const u = await tx.updateTable('fin_bank_statement_line').set({ import_id: imp.id, updated_by: a.userId }).where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id)
          .where('deleted_at', 'is', null).where('line_hash', 'in', chunk).where('import_id', '<>', imp.id).executeTakeFirst();
        taken += Number(u.numUpdatedRows ?? 0);
      }
      // แฟ้มเดิมที่ไม่เหลือรายการ = ลบแฟ้มนั้น (ไม่ค้างในรายการแฟ้ม)
      const removedFiles: string[] = [];
      for (const impId of touched) {
        const left = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM fin_bank_statement_line WHERE import_id = ${impId} AND company_id = ${a.companyId} AND deleted_at IS NULL`.execute(tx)).rows[0]!.n;
        if (left) continue;
        const gone = await tx.updateTable('fin_bank_statement_import').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', impId).where('company_id', '=', a.companyId)
          .where('deleted_at', 'is', null).returning('file_name').executeTakeFirst();
        if (gone) removedFiles.push(gone.file_name);
      }
      for (let i = 0; i < fresh.length; i += 500) {
        await tx.insertInto('fin_bank_statement_line').values(fresh.slice(i, i + 500).map((x) => ({
          company_id: a.companyId, import_id: imp.id, bank_account_id: bank.id, line_no: r.rows.indexOf(x) + 1, file_row: x.row, txn_date: x.date, txn_time: x.time, description: x.description.slice(0, 2000),
          txn_type: x.type, type_source: x.type_source, rule_id: x.rule_id, group_daily: x.group_daily, counterparty: x.counterparty?.slice(0, 200) ?? null, reference: x.reference?.slice(0, 60) ?? null,
          withdrawal: x.withdrawal, deposit: x.deposit, balance: x.balance, line_hash: x.hash, created_by: a.userId, updated_by: a.userId,
        }))).execute();
      }
      let templateSaved = false;
      if (b.save_template) {
        const sig = statementHeaderSignature(r.file.rows, r.mapping);
        if (r.template) {
          if (JSON.stringify(r.template.mapping) !== JSON.stringify(r.mapping) || r.template.header_signature !== sig) {
            await tx.updateTable('fin_bank_template').set({ mapping: JSON.stringify(r.mapping), header_signature: sig, updated_by: a.userId }).where('id', '=', r.template.id).execute();
            await logActivity(tx, a, { module: 'BK', action: 'EDIT', docNo: logNo(bank.code), table: 'fin_bank_template', rowId: r.template.id, detail: { before: r.template.mapping, after: r.mapping } });
            templateSaved = true;
          }
        } else {
          const t = await tx.insertInto('fin_bank_template').values({ company_id: a.companyId, bank_account_id: bank.id, mapping: JSON.stringify(r.mapping), header_signature: sig, created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
          await logActivity(tx, a, { module: 'BK', action: 'ADD', docNo: logNo(bank.code), table: 'fin_bank_template', rowId: t.id, detail: { mapping: r.mapping } });
          templateSaved = true;
        }
      }
      // ยอดตามใบแจ้งยอด ณ วันสิ้นงวด → หน้ากระทบยอดแบบติ๊ก (เฉพาะวันที่ยังไม่มียอดที่ผู้ใช้ป้อนไว้)
      let statementSaved = false;
      if (r.closing_at_to !== null) {
        const has = await tx.selectFrom('fin_bank_statement').select('id').where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id).where('statement_date', '=', b.period_to).where('deleted_at', 'is', null).executeTakeFirst();
        if (!has) {
          const s = await tx.insertInto('fin_bank_statement').values({ company_id: a.companyId, bank_account_id: bank.id, statement_date: b.period_to, closing_balance: r.closing_at_to, remark: `จากแฟ้ม ${b.file_name}`.slice(0, 200), created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
          await logActivity(tx, a, { module: 'BK', action: 'ADD', docNo: logNo(`${bank.code} ${b.period_to}`), table: 'fin_bank_statement', rowId: s.id, detail: { closing_balance: r.closing_at_to, from_import: imp.id } });
          statementSaved = true;
        }
      }
      await logActivity(tx, a, { module: 'BK', action: 'IMPORT', docNo: logNo(`${bank.code} ${b.file_name}`), table: 'fin_bank_statement_import', rowId: imp.id,
        detail: { file: b.file_name, source: b.rows ? 'PDF' : 'EXCEL', mode: b.mode, period: [b.period_from, b.period_to], rows: r.rows.length, imported: fresh.length, duplicates: r.rows.length - fresh.length, balance_errors: r.prep.balance_errors,
          replaced_count: replace.length, taken_from_old_files: taken, removed_files: removedFiles, replaced: replace.slice(0, 200).map((x) => ({ date: x.txn_date, description: x.description.slice(0, 80), withdrawal: x.withdrawal, deposit: x.deposit, file: x.file_name })) } });
      const autoOn = r.template?.auto_accept ?? true;
      const auto = autoOn ? await autoMatch(tx, a, bank, b.period_from, b.period_to) : 0;
      return { import_id: imp.id, imported: fresh.length, duplicates: r.rows.length - fresh.length, replaced: replace.length, taken, removed_files: removedFiles.length, balance_errors: r.prep.balance_errors, auto_matched: auto, template_saved: templateSaved, statement_saved: statementSaved };
    });
  });

  /** ลบแฟ้มที่นำเข้า (soft) — ลบรายการที่ยังไม่จับคู่ทั้งหมดของแฟ้ม · มีรายการที่จับคู่แล้ว = ลบไม่ได้จนกว่าจะยกเลิกการจับคู่ */
  app.delete('/api/v1/bank-statements/imports/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const imp = await db.selectFrom('fin_bank_statement_import as i').innerJoin('md_bank_account as b', 'b.id', 'i.bank_account_id').select(['i.id', 'i.file_name', 'i.period_from', 'i.period_to', 'i.imported_count', 'b.code'])
      .where('i.id', '=', id).where('i.company_id', '=', a.companyId).where('i.deleted_at', 'is', null).executeTakeFirst();
    if (!imp) throw notFound('แฟ้มที่นำเข้า');
    return db.transaction().execute(async (tx) => {
      const used = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM fin_bank_statement_line s JOIN fin_bank_match_line ml ON ml.statement_line_id = s.id AND ml.deleted_at IS NULL
          WHERE s.import_id = ${id} AND s.company_id = ${a.companyId} AND s.deleted_at IS NULL`.execute(tx)).rows[0]!.n;
      if (used) throw badRequest(`แฟ้ม ${imp.file_name} มีรายการที่จับคู่แล้ว ${used} รายการ — ยกเลิกการจับคู่ก่อน (แท็บ จับคู่แล้ว) แล้วจึงลบแฟ้ม`);
      const n = await tx.updateTable('fin_bank_statement_line').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('import_id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      await tx.updateTable('fin_bank_statement_import').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
      await logActivity(tx, a, { module: 'BK', action: 'DELETE', docNo: logNo(`${imp.code} ${imp.file_name}`), table: 'fin_bank_statement_import', rowId: id,
        detail: { file: imp.file_name, period: [iso(imp.period_from), iso(imp.period_to)], lines: Number(n.numUpdatedRows) } });
      return { ok: true, lines: Number(n.numUpdatedRows) };
    });
  });

  /** หน้ากระทบยอด: จับคู่แล้ว · มีในธนาคารแต่ไม่มีในบัญชี · มีในบัญชีแต่ไม่มีในธนาคาร · คู่ที่ระบบเสนอ · รายงาน */
  app.get('/api/v1/bank-statements/recon', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ bank_account_id: uuid, from: isoDate, to: isoDate, carry_from: isoDate.optional() }), req.query);
    if (q.from > q.to) throw badRequest('ช่วงวันที่ไม่ถูกต้อง — วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด');
    const bank = await bankOf(db, a.companyId, q.bank_account_id);
    const fy = await fiscalYearOf(db, a.companyId, q.to);
    if (!fy) throw badRequest('วันที่สิ้นสุดไม่อยู่ในรอบบัญชี — เลือกช่วงวันที่ในปีบัญชีที่มี');
    const fyStart = iso(fy.start_date)!;
    const carry = q.carry_from ?? await carryFromOf(db, a.companyId, bank.id, q.from, fyStart);
    const tpl = await templateOf(db, a.companyId, bank.id);
    const days = tpl?.match_days ?? MATCH_DEFAULTS.window_days;
    const lo = carry < q.from ? carry : q.from;
    // รายการธนาคาร: ช่วงนี้ทั้งหมด + ที่ค้างไม่จับคู่ตั้งแต่ "ตั้งแต่"
    const stmtAll = await stmtLines(db, a.companyId, bank.id, lo, q.to);
    // บรรทัดบัญชี: ย้อนหลังเพื่อจับคู่ได้ (เช็คปลายงวดก่อน) ถึงหลังวันสิ้นงวด (ธนาคารบันทึกก่อนบัญชี)
    const bookAll = await bookLines(db, a.companyId, bank, addDays(lo, -LOOKBACK_DAYS), addDays(q.to, days));
    const matchIds = [...new Set([...stmtAll, ...bookAll].map((x) => x.match_id).filter((x): x is string => !!x))];
    const inRangeMatches = (await db.selectFrom('fin_bank_match').select('id').where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id).where('deleted_at', 'is', null)
      .where('cleared_date', '>=', q.from).where('cleared_date', '<=', q.to).execute()).map((x) => x.id);
    const allMatchIds = [...new Set([...matchIds, ...inRangeMatches])];
    const matches = allMatchIds.length ? await db.selectFrom('fin_bank_match as m').leftJoin('sys_user as u', 'u.id', 'm.created_by')
      .select(['m.id', 'm.kind', 'm.confidence', 'm.auto', 'm.cleared_date', 'm.stmt_amount', 'm.book_amount', 'm.difference', 'm.reason', 'm.created_at', 'u.display_name as created_by_name'])
      .where('m.id', 'in', allMatchIds).where('m.company_id', '=', a.companyId).where('m.deleted_at', 'is', null).execute() : [];
    const mLines = allMatchIds.length ? await db.selectFrom('fin_bank_match_line').select(['match_id', 'statement_line_id', 'gl_line_id']).where('match_id', 'in', allMatchIds).where('deleted_at', 'is', null).execute() : [];
    // บรรทัดของคู่ที่อยู่นอกช่วงที่โหลด (เช่น คู่ที่จับกับใบสำคัญเก่า)
    const stmtById = new Map(stmtAll.map((s) => [s.id, s]));
    const bookById = new Map(bookAll.map((b) => [b.id, b]));
    const missS = mLines.map((x) => x.statement_line_id).filter((x): x is string => !!x && !stmtById.has(x));
    const missB = mLines.map((x) => x.gl_line_id).filter((x): x is string => !!x && !bookById.has(x));
    if (missS.length) for (const s of (await sql<StmtRow>`SELECT s.id, s.import_id, s.line_no, s.txn_date::text AS txn_date, s.txn_time, s.description, s.txn_type, s.type_source, s.group_daily, s.counterparty, s.reference,
        s.withdrawal::text AS withdrawal, s.deposit::text AS deposit, s.balance::text AS balance, NULL::uuid AS match_id FROM fin_bank_statement_line s WHERE s.company_id = ${a.companyId} AND s.id IN (${sql.join(missS)})`.execute(db)).rows) stmtById.set(s.id, s);
    if (missB.length) for (const b of (await sql<BookRow>`SELECT l.id, j.id AS journal_id, j.voucher_no, j.voucher_date::text AS voucher_date, coalesce(l.description, j.description) AS description, l.debit::text AS debit, l.credit::text AS credit,
        h.doc_no AS source_doc_no, j.reference, l.bank_cleared_date::text AS bank_cleared_date, NULL::text AS cheques, NULL::uuid AS match_id
        FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id LEFT JOIN doc_header h ON h.id = j.source_header_id WHERE j.company_id = ${a.companyId} AND l.id IN (${sql.join(missB)})`.execute(db)).rows) bookById.set(b.id, b);
    const matchInfo = new Map(matches.map((m) => [m.id, { ...m, cleared_date: iso(m.cleared_date)!, stmt_ids: [] as string[], book_ids: [] as string[] }]));
    for (const l of mLines) { const m = matchInfo.get(l.match_id); if (!m) continue; if (l.statement_line_id) m.stmt_ids.push(l.statement_line_id); if (l.gl_line_id) m.book_ids.push(l.gl_line_id); }
    const maxVoucher = (m: { book_ids: string[] }) => m.book_ids.map((id) => bookById.get(id)?.voucher_date ?? '').reduce((x, y) => (y > x ? y : x), '');

    // คู่ที่ระบบเสนอ (ยังไม่บันทึก)
    const openStmt = stmtAll.filter((s) => !s.match_id);
    const candBook = bookAll.filter((b) => !b.match_id && !b.bank_cleared_date);
    const proposals: MatchProposal[] = proposeMatches(openStmt.map(toStmt), candBook.map(toBook), { window_days: days, daily_total: tpl?.daily_total ?? true });

    // รายการธนาคารที่ยังไม่มีในบัญชี ณ วันสิ้นงวด: ไม่ได้จับคู่ หรือจับคู่กับใบสำคัญที่ลงวันที่หลังวันสิ้นงวด (ตั้งแต่ "ตั้งแต่")
    const bankOnly = stmtAll.filter((s) => s.txn_date >= carry && s.txn_date <= q.to && (!s.match_id || maxVoucher(matchInfo.get(s.match_id) ?? { book_ids: [] }) > q.to));
    // รายการในบัญชีที่ธนาคารยังไม่แสดง ณ วันสิ้นงวด (ตั้งแต่ "ตั้งแต่" ถึงวันสิ้นงวด)
    const bookOnly = bookAll.filter((b) => b.voucher_date >= carry && b.voucher_date <= q.to && (!b.bank_cleared_date || b.bank_cleared_date > q.to));
    const chart = await loadChart(db, a.companyId);
    const t = (await leafTotals(db, a.companyId, chart, fyStart, q.to)).get(bank.gl_account_id);
    const bookBal = t ? closingOf(t) : ZERO;
    // ยอดตามบัญชี ณ ต้นงวด (ยอดยกมาถึงวันก่อนวันเริ่มงวด) — ใช้แยกผลต่างยกมา/ของงวดนี้
    const tOpen = (await leafTotals(db, a.companyId, chart, q.from, q.to)).get(bank.gl_account_id);
    const bookOpen = tOpen ? tOpen.opening : ZERO;
    const inTransit = bookOnly.reduce((s, b) => s.plus(d(b.debit)), ZERO), outstanding = bookOnly.reduce((s, b) => s.plus(d(b.credit)), ZERO);
    const bankDep = bankOnly.reduce((s, x) => s.plus(d(x.deposit)), ZERO), bankWd = bankOnly.reduce((s, x) => s.plus(d(x.withdrawal)), ZERO);
    const matchDiff = [...matchInfo.values()].filter((m) => !d(m.difference).isZero() && m.cleared_date >= carry && m.cleared_date <= q.to && maxVoucher(m) <= q.to)
      .reduce((s, m) => s.plus(d(m.difference)), ZERO);
    // ยอดตามใบแจ้งยอด: ที่ป้อน/บันทึกไว้ ณ วันสิ้นงวด หรือยอดคงเหลือของรายการสุดท้ายที่ไม่เกินวันสิ้นงวด
    const keyed = await db.selectFrom('fin_bank_statement').select(['closing_balance', 'remark']).where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id).where('statement_date', '=', q.to).where('deleted_at', 'is', null).executeTakeFirst();
    const lastFile = (await sql<{ balance: string; txn_date: string }>`SELECT s.balance::text AS balance, s.txn_date::text AS txn_date FROM fin_bank_statement_line s
        WHERE s.company_id = ${a.companyId} AND s.bank_account_id = ${bank.id} AND s.deleted_at IS NULL AND s.balance IS NOT NULL AND s.txn_date <= ${q.to}
        ORDER BY s.txn_date DESC, s.txn_time DESC NULLS LAST, s.created_at DESC, s.line_no DESC LIMIT 1`.execute(db)).rows[0] ?? null;
    const statementBalance = keyed ? money(keyed.closing_balance) : lastFile ? money(lastFile.balance) : null;
    // ยอดธนาคาร ณ ต้นงวด: ที่ป้อนไว้ ณ วันก่อนวันเริ่มงวด หรือคงเหลือของรายการสุดท้ายก่อนงวด หรือ (ไม่มีรายการก่อนงวด) คงเหลือของรายการแรกในงวดย้อนกลับ
    const dayBefore = addDays(q.from, -1);
    const keyedOpen = await db.selectFrom('fin_bank_statement').select(['closing_balance']).where('company_id', '=', a.companyId).where('bank_account_id', '=', bank.id).where('statement_date', '=', dayBefore).where('deleted_at', 'is', null).executeTakeFirst();
    const beforeLine = (await sql<{ balance: string }>`SELECT s.balance::text AS balance FROM fin_bank_statement_line s
        WHERE s.company_id = ${a.companyId} AND s.bank_account_id = ${bank.id} AND s.deleted_at IS NULL AND s.balance IS NOT NULL AND s.txn_date < ${q.from}
        ORDER BY s.txn_date DESC, s.txn_time DESC NULLS LAST, s.created_at DESC, s.line_no DESC LIMIT 1`.execute(db)).rows[0] ?? null;
    const firstLine = beforeLine ? null : (await sql<{ balance: string; deposit: string | null; withdrawal: string | null }>`SELECT s.balance::text AS balance, s.deposit::text AS deposit, s.withdrawal::text AS withdrawal FROM fin_bank_statement_line s
        WHERE s.company_id = ${a.companyId} AND s.bank_account_id = ${bank.id} AND s.deleted_at IS NULL AND s.balance IS NOT NULL AND s.txn_date >= ${q.from} AND s.txn_date <= ${q.to}
        ORDER BY s.txn_date, s.txn_time NULLS FIRST, s.created_at, s.line_no LIMIT 1`.execute(db)).rows[0] ?? null;
    const statementOpen = keyedOpen ? money(keyedOpen.closing_balance) : beforeLine ? money(beforeLine.balance)
      : firstLine ? d(firstLine.balance).minus(d(firstLine.deposit ?? '0')).plus(d(firstLine.withdrawal ?? '0')).toFixed(2) : null;
    const figures = { book_balance: bookBal.toFixed(2), deposits_in_transit: inTransit.toFixed(2), outstanding_payments: outstanding.toFixed(2), bank_only_deposits: bankDep.toFixed(2),
      bank_only_withdrawals: bankWd.toFixed(2), match_differences: matchDiff.toFixed(2), statement_balance: statementBalance };
    const stmtOut = (s: StmtRow) => ({ ...s, amount: stmtAmount(s).toFixed(2), type_th: bankTxnType(s.txn_type).th, suggest: bankTxnType(s.txn_type).suggest, earlier: s.txn_date < q.from });
    const bookOut = (b: BookRow) => ({ ...b, amount: bookAmount(b).toFixed(2), cheques: b.cheques ? b.cheques.split(',') : [] });
    return {
      bank, from: q.from, to: q.to, carry_from: carry, match_days: days, auto_accept: tpl?.auto_accept ?? true, daily_total: tpl?.daily_total ?? true, fiscal_year_start: fyStart,
      matched: [...matchInfo.values()].filter((m) => m.cleared_date >= q.from && m.cleared_date <= q.to || m.stmt_ids.some((id) => { const s = stmtById.get(id); return !!s && s.txn_date >= q.from && s.txn_date <= q.to; }))
        .sort((x, y) => x.cleared_date.localeCompare(y.cleared_date))
        .map((m) => ({ ...m, stmt_amount: money(m.stmt_amount), book_amount: money(m.book_amount), difference: money(m.difference),
          stmt: m.stmt_ids.map((id) => stmtById.get(id)).filter((x): x is StmtRow => !!x).map(stmtOut), book: m.book_ids.map((id) => bookById.get(id)).filter((x): x is BookRow => !!x).map(bookOut) })),
      bank_only: bankOnly.map((s) => ({ ...stmtOut(s), booked_later: !!s.match_id })),
      book_only: bookOnly.map((b) => ({ ...bookOut(b), cleared_later: !!b.bank_cleared_date })),
      // บรรทัดบัญชีที่ยังจับคู่ได้ (รวมย้อนหลัง/หลังวันสิ้นงวด) — ใช้ในหน้าต่างจับคู่เอง
      book_candidates: candBook.map(bookOut),
      proposals,
      statement_balance_source: keyed ? 'keyed' : lastFile ? 'file' : null, file_balance: lastFile ? money(lastFile.balance) : null, file_balance_date: lastFile?.txn_date ?? null,
      report: (() => {
        const sum = bankReconSummary(figures);
        // รายการค้างที่ลงวันที่ก่อนงวด (มีเมื่อติ๊ก รวมรายการค้างจากเดือนก่อน) อยู่ในส่วนยกมา
        const preB = bookOnly.filter((b) => b.voucher_date < q.from), preS = bankOnly.filter((x) => x.txn_date < q.from);
        const preM = [...matchInfo.values()].filter((m) => !d(m.difference).isZero() && m.cleared_date >= carry && m.cleared_date < q.from && maxVoucher(m) <= q.to);
        const split = bankReconCarried(sum.difference, bookOpen.toFixed(2), statementOpen, {
          deposits_in_transit: preB.reduce((x, b) => x.plus(d(b.debit)), ZERO).toFixed(2), outstanding_payments: preB.reduce((x, b) => x.plus(d(b.credit)), ZERO).toFixed(2),
          bank_only_deposits: preS.reduce((x, y) => x.plus(d(y.deposit)), ZERO).toFixed(2), bank_only_withdrawals: preS.reduce((x, y) => x.plus(d(y.withdrawal)), ZERO).toFixed(2),
          match_differences: preM.reduce((x, m) => x.plus(d(m.difference)), ZERO).toFixed(2) });
        return { ...figures, ...sum, book_opening: bookOpen.toFixed(2), statement_opening: statementOpen, carried_difference: split?.carried ?? null, period_difference: split?.period ?? null };
      })(),
      truncated: stmtAll.length >= 20000 || bookAll.length >= 20000,
    };
  });

  /** ยืนยันคู่ที่ระบบมั่นใจสูง (ยอดตรง 1:1 ไม่มีตัวเลือกอื่น / เลขที่เช็คตรง) ของช่วงนี้ */
  app.post('/api/v1/bank-statements/auto-match', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ bank_account_id: uuid, from: isoDate, to: isoDate, carry_from: isoDate.optional() }), req.body);
    const bank = await bankOf(db, a.companyId, b.bank_account_id);
    return db.transaction().execute(async (tx) => ({ matched: await autoMatch(tx, a, bank, b.from, b.to, b.carry_from) }));
  });

  /** จับคู่: ยืนยันคู่ที่ระบบเสนอ (kind ตามที่เสนอ) หรือจับคู่เอง (manual) · ยอดต้องเท่ากัน หรือใส่เหตุผล */
  app.post('/api/v1/bank-statements/match', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ bank_account_id: uuid, statement_line_ids: z.array(uuid).min(1).max(500), gl_line_ids: z.array(uuid).min(1).max(500),
      kind: z.enum(['exact', 'cheque', 'group', 'split', 'manual']).default('manual'), confidence: z.enum(['high', 'medium', 'low']).nullable().optional(),
      reason: z.string().trim().max(200).nullable().optional() }), req.body);
    const bank = await bankOf(db, a.companyId, b.bank_account_id);
    return db.transaction().execute(async (tx) => ({ id: await createMatch(tx, a, bank, b.statement_line_ids, b.gl_line_ids, { kind: b.kind, confidence: b.kind === 'manual' ? null : b.confidence ?? null, auto: false, reason: b.reason || null }) }));
  });

  /** ยกเลิกการจับคู่ — ลบแบบ soft · วันกระทบยอดของบรรทัดบัญชีกลับเป็นว่าง */
  app.post('/api/v1/bank-statements/matches/:id/unmatch', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const m = await db.selectFrom('fin_bank_match as m').innerJoin('md_bank_account as b', 'b.id', 'm.bank_account_id').select(['m.id', 'm.kind', 'm.cleared_date', 'm.stmt_amount', 'b.code'])
      .where('m.id', '=', id).where('m.company_id', '=', a.companyId).where('m.deleted_at', 'is', null).executeTakeFirst();
    if (!m) throw notFound('การจับคู่');
    return db.transaction().execute(async (tx) => {
      const gl = (await tx.selectFrom('fin_bank_match_line').select('gl_line_id').where('match_id', '=', id).where('deleted_at', 'is', null).where('gl_line_id', 'is not', null).execute()).map((x) => x.gl_line_id!);
      await tx.updateTable('fin_bank_match_line').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('match_id', '=', id).where('deleted_at', 'is', null).execute();
      await tx.updateTable('fin_bank_match').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
      if (gl.length) await tx.updateTable('gl_journal_line').set({ bank_cleared_date: null }).where('id', 'in', gl).where('company_id', '=', a.companyId).execute();
      await logActivity(tx, a, { module: 'BK', action: 'BANK_UNMATCH', docNo: logNo(`${m.code} ${iso(m.cleared_date)}`), table: 'fin_bank_match', rowId: id, detail: { kind: m.kind, amount: money(m.stmt_amount), gl_lines: gl.length } });
      return { ok: true };
    });
  });

  /** เปลี่ยนประเภทรายการธนาคารเอง (ผู้ใช้เลือก — กฎไม่ทับ) */
  app.put('/api/v1/bank-statements/lines/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ txn_type: z.string().refine((v) => (BANK_TXN_TYPE_CODES as string[]).includes(v), 'ประเภทรายการไม่ถูกต้อง'), group_daily: z.boolean().optional() }), req.body);
    const l = await db.selectFrom('fin_bank_statement_line').select(['id', 'txn_type', 'type_source', 'group_daily', 'txn_date']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!l) throw notFound('รายการธนาคาร');
    const group = b.group_daily ?? bankTxnType(b.txn_type).group_daily;
    return db.transaction().execute(async (tx) => {
      await tx.updateTable('fin_bank_statement_line').set({ txn_type: b.txn_type, type_source: 'M', rule_id: null, group_daily: group, updated_by: a.userId }).where('id', '=', id).execute();
      await logActivity(tx, a, { module: 'BK', action: 'EDIT', docNo: logNo(iso(l.txn_date)), table: 'fin_bank_statement_line', rowId: id,
        detail: { before: { txn_type: l.txn_type, type_source: l.type_source, group_daily: l.group_daily }, after: { txn_type: b.txn_type, type_source: 'M', group_daily: group } } });
      return { ok: true };
    });
  });

  /** เสนอใบสำคัญจากรายการธนาคาร (ค่าธรรมเนียม ดอกเบี้ย ภาษี หักบัญชี ฯลฯ) — ไม่บันทึก หน้าใบสำคัญเติมให้ ผู้ใช้ตรวจแล้วบันทึกเอง */
  app.get('/api/v1/bank-statements/lines/:id/suggest', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const l = await db.selectFrom('fin_bank_statement_line').select(['id', 'bank_account_id', 'txn_date', 'description', 'txn_type', 'rule_id', 'reference', 'deposit', 'withdrawal'])
      .where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!l) throw notFound('รายการธนาคาร');
    const matched = await db.selectFrom('fin_bank_match_line').select('id').where('statement_line_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (matched) throw badRequest('รายการนี้จับคู่กับใบสำคัญแล้ว — ไม่ต้องบันทึกใบสำคัญซ้ำ');
    const bank = await bankOf(db, a.companyId, l.bank_account_id);
    const t = bankTxnType(l.txn_type);
    let other: string | null = null;
    if (l.rule_id) other = (await db.selectFrom('fin_bank_rule').select('gl_account_id').where('id', '=', l.rule_id).where('company_id', '=', a.companyId).executeTakeFirst())?.gl_account_id ?? null;
    if (!other && t.role) other = (await db.selectFrom('gl_default_account').select('account_id').where('company_id', '=', a.companyId).where('role', '=', t.role).where('deleted_at', 'is', null).executeTakeFirst())?.account_id ?? null;
    const dep = d(money(l.deposit)), wd = d(money(l.withdrawal));
    const amount = (dep.gt(0) ? dep : wd).toFixed(2);
    const date = iso(l.txn_date)!;
    const desc = `${t.th} ตามรายการธนาคาร ${bank.code} ${formatDate(date)}${l.description ? ` — ${l.description}` : ''}`.slice(0, 200);
    const lines = dep.gt(0)
      ? [{ account_id: bank.gl_account_id, description: desc, debit: amount, credit: '' }, { account_id: other, description: desc, debit: '', credit: amount }]
      : [{ account_id: other, description: desc, debit: amount, credit: '' }, { account_id: bank.gl_account_id, description: desc, debit: '', credit: amount }];
    return { voucher_date: date, description: desc, reference: (l.reference ?? '').slice(0, 30), lines, type: t.code, type_th: t.th, amount, missing_account: !other };
  });

  /* ---------------------------------------------------------------- กฎของบริษัท */
  const saveRule = async (a: Ctx, id: string | null, b: z.infer<typeof ruleBody>) => {
    const min = numOrNull(b.amount_min), max = numOrNull(b.amount_max);
    if (min && max && d(min).gt(d(max))) throw badRequest('ช่วงยอดไม่ถูกต้อง — "ยอดตั้งแต่" ต้องไม่เกิน "ยอดไม่เกิน"');
    if (!b.contains && !b.direction && !min && !max) throw badRequest('กฎต้องมีเงื่อนไขอย่างน้อย 1 อย่าง — ข้อความที่มีในรายการ เงินเข้า/ออก หรือช่วงยอด');
    if (b.bank_account_id) await bankOf(db, a.companyId, b.bank_account_id);
    if (b.gl_account_id) {
      const g = await db.selectFrom('gl_account').select(['id', 'is_control']).where('id', '=', b.gl_account_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!g) throw notFound('เลขที่บัญชี');
    }
    const vals = { bank_account_id: b.bank_account_id ?? null, seq: b.seq, contains: b.contains || null, direction: b.direction ?? null, amount_min: min, amount_max: max, txn_type: b.txn_type,
      gl_account_id: b.gl_account_id ?? null, group_daily: b.group_daily, status: b.status, remark: b.remark || null };
    return db.transaction().execute(async (tx) => {
      let rid = id;
      if (id) {
        const cur = await tx.selectFrom('fin_bank_rule').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!cur) throw notFound('กฎ');
        await tx.updateTable('fin_bank_rule').set({ ...vals, updated_by: a.userId }).where('id', '=', id).execute();
        await logActivity(tx, a, { module: 'BK', action: 'EDIT', docNo: logNo(b.contains ?? b.txn_type), table: 'fin_bank_rule', rowId: id,
          detail: { before: { contains: cur.contains, direction: cur.direction, amount_min: cur.amount_min, amount_max: cur.amount_max, txn_type: cur.txn_type, gl_account_id: cur.gl_account_id, group_daily: cur.group_daily, status: cur.status }, after: vals } });
      } else {
        rid = (await tx.insertInto('fin_bank_rule').values({ company_id: a.companyId, ...vals, created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
        await logActivity(tx, a, { module: 'BK', action: 'ADD', docNo: logNo(b.contains ?? b.txn_type), table: 'fin_bank_rule', rowId: rid, detail: vals });
      }
      const changed = b.apply ? await reclassify(tx, a, null) : 0;
      return { id: rid, reclassified: changed };
    });
  };
  app.post('/api/v1/bank-statements/rules', async (req) => saveRule(requireCompany(req), null, parse(ruleBody, req.body)));
  app.put('/api/v1/bank-statements/rules/:id', async (req) => saveRule(requireCompany(req), parse(z.object({ id: uuid }), req.params).id, parse(ruleBody, req.body)));
  app.delete('/api/v1/bank-statements/rules/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const cur = await db.selectFrom('fin_bank_rule').select(['id', 'contains', 'txn_type']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!cur) throw notFound('กฎ');
    return db.transaction().execute(async (tx) => {
      await tx.updateTable('fin_bank_rule').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
      // รายการที่จัดด้วยกฎนี้: จัดใหม่ตามกฎที่เหลือ/คำทั่วไป
      await tx.updateTable('fin_bank_statement_line').set({ rule_id: null, type_source: 'D' }).where('rule_id', '=', id).where('company_id', '=', a.companyId).where('type_source', '=', 'R').execute();
      await logActivity(tx, a, { module: 'BK', action: 'DELETE', docNo: logNo(cur.contains ?? cur.txn_type), table: 'fin_bank_rule', rowId: id, detail: { contains: cur.contains, txn_type: cur.txn_type } });
      return { ok: true, reclassified: await reclassify(tx, a, null) };
    });
  });

  /** ค่าการจับคู่ของบัญชีเงินฝาก: ห่างกันได้กี่วัน · ยืนยันคู่ที่มั่นใจสูงอัตโนมัติ */
  app.put('/api/v1/bank-statements/settings', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ bank_account_id: uuid, match_days: z.number().int().min(0, 'จำนวนวันต้องไม่ติดลบ').max(31, 'ห่างกันได้ไม่เกิน 31 วัน'), auto_accept: z.boolean(), daily_total: z.boolean().optional() }), req.body);
    const bank = await bankOf(db, a.companyId, b.bank_account_id);
    return db.transaction().execute(async (tx) => {
      const cur = await templateOf(tx, a.companyId, bank.id);
      if (cur) {
        const daily = b.daily_total ?? cur.daily_total;
        await tx.updateTable('fin_bank_template').set({ match_days: b.match_days, auto_accept: b.auto_accept, match_daily_total: daily, updated_by: a.userId }).where('id', '=', cur.id).execute();
        await logActivity(tx, a, { module: 'BK', action: 'EDIT', docNo: logNo(bank.code), table: 'fin_bank_template', rowId: cur.id, detail: { before: { match_days: cur.match_days, auto_accept: cur.auto_accept, daily_total: cur.daily_total }, after: { match_days: b.match_days, auto_accept: b.auto_accept, daily_total: daily } } });
      } else {
        const t = await tx.insertInto('fin_bank_template').values({ company_id: a.companyId, bank_account_id: bank.id, mapping: null, match_days: b.match_days, auto_accept: b.auto_accept, match_daily_total: b.daily_total ?? true, created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
        await logActivity(tx, a, { module: 'BK', action: 'ADD', docNo: logNo(bank.code), table: 'fin_bank_template', rowId: t.id, detail: { match_days: b.match_days, auto_accept: b.auto_accept, daily_total: b.daily_total ?? true } });
      }
      return { ok: true };
    });
  });
}
