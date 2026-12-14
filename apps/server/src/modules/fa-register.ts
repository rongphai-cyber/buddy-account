import { AsyncLocalStorage } from 'node:async_hooks';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { codeFormat, d, fitsMask, isFreeMask, newCode, type CodeFormat } from '@buddy/core';
import type { Db } from '../db.js';
import { parse, requireCompany } from '../http.js';
import { companySettings } from '../company-template.js';
import { allowedFor } from './permissions.js';

/**
 * หน้าต่างกรอกทะเบียนทรัพย์สินหลังบันทึกเอกสาร (เจ้าของ 14/12/2569 "คีย์เอกสารหน้าจอไหน ที่ต้องลงบัญชี ที่ดิน อาคารและอุปกรณ์ … ให้ Pop up ให้กรอก ทะเบียนทรัพย์สิน")
 * - ทุกทางที่เขียนบรรทัดใบสำคัญ (postDocument · createJournal/updateJournal) จดรหัสใบสำคัญไว้ในคำขอ (noteJournal)
 * - คำขอสำเร็จ (ทรานแซกชัน commit แล้ว) และมีบรรทัดเดบิตบัญชีที่ดิน อาคารและอุปกรณ์ที่ยังไม่ลงทะเบียน → header x-fa-register = รหัสใบสำคัญ
 *   หน้าเว็บ (api.ts) เห็น header แล้วเปิดหน้าต่าง FaRegisterHost — ทุกหน้าจอได้เหมือนกันโดยไม่ต้องแก้ทีละหน้า
 * - บัญชีที่นับ (fixedAssetAccountIds): บัญชีย่อยทุกระดับใต้บัญชี "ที่ดิน อาคารและอุปกรณ์" (การเชื่อมต่อบัญชี · FIXED_ASSET) + บัญชีทรัพย์สินของกลุ่มบัญชีทรัพย์สิน
 *   ไม่นับ: บัญชีค่าเสื่อมราคาสะสม/ค่าเสื่อมราคาของกลุ่มบัญชี และบัญชีที่ชื่อมี "ค่าเสื่อม" (เช่น 1420-xx ใต้ 1400-00)
 * - ไม่นับใบสำคัญ: ยกเลิกแล้ว · ค่าเสื่อม/ขายทรัพย์สิน (ระบบ FA) · ย้ายมาจากระบบเดิม · ลงบัญชีใหม่ทั้งชุด
 */
const touched = new AsyncLocalStorage<Set<string>>();
/** จดใบสำคัญที่คำขอนี้เขียนบรรทัด (เรียกในทรานแซกชันของเอกสาร — คำขอล้ม = ไม่มีใบสำคัญจริง หาไม่เจอเอง) */
export function noteJournal(id: string) { touched.getStore()?.add(id); }

/** ใบสำคัญในหน้าต่างเดียว — มากกว่านี้ (นำเข้าทั้งแฟ้ม) ดูต่อที่ รายการทรัพย์สิน › รอลงทะเบียน */
const MAX_JOURNALS = 40;
const SKIP_URLS = ['/api/v1/docs/repost-batch', '/api/v1/express-import/'];

export async function fixedAssetAccountIds(db: Db, companyId: string): Promise<string[]> {
  return (await sql<{ id: string }>`
    WITH RECURSIVE tree AS (
      SELECT g.id, g.is_control FROM gl_account g
        JOIN gl_default_account x ON x.account_id = g.id AND x.company_id = ${companyId} AND x.role = 'FIXED_ASSET' AND x.deleted_at IS NULL
       WHERE g.company_id = ${companyId} AND g.deleted_at IS NULL
      UNION
      SELECT g.id, g.is_control FROM gl_account g JOIN tree t ON g.parent_id = t.id WHERE g.company_id = ${companyId} AND g.deleted_at IS NULL
    ), grp AS (
      SELECT asset_account_id, depr_expense_account_id, accum_depr_account_id FROM md_asset_account_group WHERE company_id = ${companyId} AND deleted_at IS NULL
    ), cand AS (
      SELECT id FROM tree WHERE NOT is_control
      UNION SELECT asset_account_id FROM grp WHERE asset_account_id IS NOT NULL
    )
    SELECT g.id FROM cand c JOIN gl_account g ON g.id = c.id
     WHERE g.company_id = ${companyId} AND g.deleted_at IS NULL AND g.is_control = false
       AND g.name_th NOT LIKE '%ค่าเสื่อม%' AND coalesce(g.name_en, '') NOT ILIKE '%depreciation%'
       AND NOT EXISTS (SELECT 1 FROM grp WHERE grp.accum_depr_account_id = g.id OR grp.depr_expense_account_id = g.id)`.execute(db)).rows.map((r) => r.id);
}

export interface RegisterLine {
  journal_id: string; voucher_no: string; voucher_date: string; journal_desc: string | null; source_module: string | null; source_header_id: string | null;
  doc_no: string | null; doc_class: string | null; supplier_name: string | null; line_no: number; account_id: string; account_no: string; account_name: string;
  description: string | null; department_id: string | null; amount: string; registered: string; remaining: string; group_id: string | null;
}

/** บรรทัดเดบิตบัญชีที่ดิน อาคารและอุปกรณ์ + ยอดที่ลงทะเบียนแล้ว (ทรัพย์สินที่ผูกใบสำคัญเดียวกัน แบ่งตามบัญชีของกลุ่มก่อน แล้วตามลำดับบรรทัด) */
export async function registerLines(db: Db, companyId: string, f: { journalIds?: string[]; from?: string | null; to?: string | null; since?: string | null; pendingOnly?: boolean; limit?: number }): Promise<RegisterLine[]> {
  const accs = await fixedAssetAccountIds(db, companyId);
  if (!accs.length || (f.journalIds && !f.journalIds.length)) return [];
  const rows = (await sql<Omit<RegisterLine, 'registered' | 'remaining' | 'group_id'>>`
    SELECT j.id AS journal_id, j.voucher_no, j.voucher_date::text AS voucher_date, j.description AS journal_desc, j.source_module, j.source_header_id,
           h.doc_no, h.doc_class, coalesce(s.name, h.party_name, v.party_name) AS supplier_name,
           l.line_no, l.account_id, g.account_no, g.name_th AS account_name, coalesce(l.description, j.description) AS description, l.department_id, l.debit::text AS amount
      FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id JOIN gl_account g ON g.id = l.account_id
      LEFT JOIN doc_header h ON h.id = j.source_header_id AND h.company_id = j.company_id
      LEFT JOIN md_supplier s ON s.id = h.supplier_id
      LEFT JOIN LATERAL (SELECT e.party_name FROM tax_vat_entry e WHERE e.journal_id = j.id AND e.company_id = j.company_id AND e.deleted_at IS NULL AND e.party_name IS NOT NULL LIMIT 1) v ON true
     WHERE l.company_id = ${companyId} AND j.company_id = ${companyId} AND l.deleted_at IS NULL AND j.deleted_at IS NULL AND j.doc_status <> 'C' AND l.debit > 0
       AND l.account_id IN (${sql.join(accs)}) AND coalesce(j.source_module, '') <> 'FA' AND NOT j.from_express
       ${f.journalIds ? sql`AND j.id IN (${sql.join(f.journalIds)})` : sql``}
       ${f.from ? sql`AND j.voucher_date >= ${f.from}` : sql``} ${f.to ? sql`AND j.voucher_date <= ${f.to}` : sql``} ${f.since ? sql`AND j.created_at >= ${f.since}::timestamptz` : sql``}
     ORDER BY j.voucher_date, j.voucher_no, l.line_no LIMIT ${f.limit ?? 2000}`.execute(db)).rows;
  if (!rows.length) return [];
  const jids = [...new Set(rows.map((r) => r.journal_id))];
  const assets = (await sql<{ journal_id: string; cost: string; account_id: string | null }>`
    SELECT a.source_journal_id AS journal_id, a.cost::text AS cost, g.asset_account_id AS account_id FROM fa_asset a JOIN md_asset_account_group g ON g.id = a.account_group_id
     WHERE a.company_id = ${companyId} AND a.deleted_at IS NULL AND a.source_journal_id IN (${sql.join(jids)})`.execute(db)).rows;
  const groups = (await sql<{ id: string; asset_account_id: string }>`SELECT id, asset_account_id FROM md_asset_account_group
     WHERE company_id = ${companyId} AND deleted_at IS NULL AND asset_account_id IS NOT NULL ORDER BY code`.execute(db)).rows;
  const out: RegisterLine[] = [];
  for (const jid of jids) {
    const ls = rows.filter((r) => r.journal_id === jid).map((r) => ({ ...r, left: d(r.amount) }));
    const mine = assets.filter((a) => a.journal_id === jid).map((a) => ({ ...a, left: d(a.cost) }));
    // ทรัพย์สินของกลุ่มที่บัญชีตรงกับบรรทัด → บรรทัดนั้นก่อน · ที่เหลือ → บรรทัดที่ยังมียอดตามลำดับ
    for (const pass of [true, false]) {
      for (const a of mine) for (const l of ls) {
        if (a.left.lte(0)) break;
        if ((pass && a.account_id !== l.account_id) || l.left.lte(0)) continue;
        const take = a.left.lt(l.left) ? a.left : l.left;
        a.left = a.left.minus(take); l.left = l.left.minus(take);
      }
    }
    for (const l of ls) {
      const { left, ...r } = l;
      const line: RegisterLine = { ...r, amount: d(r.amount).toFixed(2), registered: d(r.amount).minus(left).toFixed(2), remaining: left.toFixed(2), group_id: groups.find((g) => g.asset_account_id === r.account_id)?.id ?? null };
      if (!f.pendingOnly || left.gt(0)) out.push(line);
    }
  }
  return out;
}

/** รหัสทรัพย์สินถัดไป: ต่อจากรหัสล่าสุดที่ลงท้ายด้วยตัวเลข (เช่น F-69-0007 → F-69-0008) — ไม่มี = ว่าง ให้ผู้ใช้คีย์เอง */
export async function nextAssetCode(db: Db, companyId: string) {
  const last = (await sql<{ code: string }>`SELECT code FROM fa_asset WHERE company_id = ${companyId} AND deleted_at IS NULL AND code ~ '[0-9]+$'
      ORDER BY created_at DESC, code DESC LIMIT 1`.execute(db)).rows[0]?.code;
  const m = last?.match(/^(.*?)(\d+)$/);
  if (!m) return '';
  let n = Number(m[2]);
  for (let i = 0; i < 50; i++) {
    const code = m[1]! + String(++n).padStart(m[2]!.length, '0');
    if (code.length > 30) return '';
    const dup = await db.selectFrom('fa_asset').select('id').where('company_id', '=', companyId).where('code', '=', code).where('deleted_at', 'is', null).executeTakeFirst();
    if (!dup) return code;
  }
  return '';
}

/**
 * รหัสถัดไป + รูปแบบรหัสทรัพย์สิน (เจ้าของ 15/12/2569: บอกผู้ใช้ว่ารหัสต้องเป็นอย่างไร ใส่ตัวคั่นให้เอง)
 * รูปแบบ = ค่าตั้งต้นระบบทรัพย์สินข้อ 1 "รูปแบบของรหัสทรัพย์สิน" ถ้ากำหนดไว้ (ไม่ใช่ !!!! ค่าเริ่มต้น) · ไม่งั้นเรียนจากรหัสที่มี
 * รหัสถัดไปไม่ตรงรูปแบบที่กำหนด = ออกรหัสจากรูปแบบเอง
 */
export async function assetCodeInfo(db: Db, companyId: string): Promise<{ next_code: string; code_format: CodeFormat | null }> {
  const mask = (await companySettings(db, companyId))['fa.asset_code_mask'];
  const m = typeof mask === 'string' && !isFreeMask(mask) ? mask : null;
  const codes = (await sql<{ code: string }>`SELECT code FROM fa_asset WHERE company_id = ${companyId} AND deleted_at IS NULL
      ORDER BY created_at DESC, code DESC LIMIT 500`.execute(db)).rows.map((r) => r.code);
  let next = await nextAssetCode(db, companyId);
  if (m && (!next || !fitsMask(m, next).ok)) {
    const all = (await sql<{ code: string }>`SELECT upper(code) AS code FROM fa_asset WHERE company_id = ${companyId} AND deleted_at IS NULL`.execute(db)).rows.map((r) => r.code);
    next = newCode(m, codes, new Set(all), '', 'FA') ?? '';
  }
  return { next_code: next, code_format: codeFormat(m, codes, next) };
}

type Req = FastifyRequest & { faJournals?: Set<string> };
const uuidList = z.string().max(40 * 37).optional().transform((v) => (v ? v.split(',').filter(Boolean) : undefined))
  .refine((v) => !v || (v.length <= MAX_JOURNALS && v.every((x) => /^[0-9a-f-]{36}$/i.test(x))), 'รหัสใบสำคัญไม่ถูกต้อง');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง').nullable().optional();

export function faRegisterRoutes(app: FastifyInstance, db: Db) {
  // เริ่มจดใบสำคัญของคำขอที่เขียนข้อมูล — hook แบบ callback ต่อจากตรวจสิทธิ์ ตัวจัดการคำขอจึงทำงานในบริบทนี้
  app.addHook('preHandler', (req: Req, _reply, done) => {
    if (req.method === 'GET' || req.method === 'HEAD' || !req.url.startsWith('/api/') || !req.auth?.companyId || SKIP_URLS.some((u) => req.url.startsWith(u))) { done(); return; }
    const set = new Set<string>();
    req.faJournals = set;
    touched.run(set, done);
  });
  // ทรานแซกชันของคำขอ commit แล้ว → ถามว่ามีบรรทัดที่ดิน อาคารและอุปกรณ์ที่ยังไม่ลงทะเบียนไหม
  app.addHook('onSend', async (req: Req, reply, payload) => {
    const set = req.faJournals;
    const a = req.auth;
    if (!set?.size || !a?.companyId || reply.statusCode >= 300) return payload;
    try {
      if ((await companySettings(db, a.companyId))['fa.prompt_register'] === false) return payload;
      if (!(await allowedFor(db, a, 'FA.ASSET', 'add')).allowed) return payload;
      const lines = await registerLines(db, a.companyId, { journalIds: [...set].slice(0, 500), pendingOnly: true });
      const ids = [...new Set(lines.map((l) => l.journal_id))].slice(0, MAX_JOURNALS);
      if (ids.length) reply.header('x-fa-register', ids.join(','));
    } catch (e) { req.log.warn({ err: e }, 'fa-register prompt'); }   // หน้าต่างนี้เป็นตัวช่วย — ห้ามทำให้การบันทึกที่สำเร็จแล้วกลายเป็นผิดพลาด
    return payload;
  });

  /** บรรทัดที่รอลงทะเบียน: ?journals=a,b (หน้าต่างหลังบันทึก) หรือ ?from=&to= (รายการรอลงทะเบียน) · all=1 รวมที่ลงทะเบียนครบแล้ว */
  app.get('/api/v1/fa/register-lines', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ journals: uuidList, from: isoDate, to: isoDate, all: z.enum(['0', '1']).optional() }), req.query);
    // รายการรอลงทะเบียน: เฉพาะใบสำคัญที่บันทึกหลังติดตั้งหน้าต่างนี้ (migration 0106 ตั้ง fa.register_since ให้บริษัทเดิม)
    const since = q.journals ? null : (await companySettings(db, a.companyId))['fa.register_since'];
    const lines = await registerLines(db, a.companyId, { journalIds: q.journals, from: q.from, to: q.to, since: typeof since === 'string' ? since : null, pendingOnly: q.all !== '1', limit: q.journals ? 500 : 2000 });
    return { lines, ...(await assetCodeInfo(db, a.companyId)) };
  });
  /** รหัสถัดไป + รูปแบบรหัส (หน้าทะเบียนทรัพย์สินใหม่) */
  app.get('/api/v1/fa/asset-code', async (req) => assetCodeInfo(db, requireCompany(req).companyId));
}
