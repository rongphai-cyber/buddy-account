/**
 * HANDOFF 229: นำเข้า Bank statement + กระทบยอดอัตโนมัติ (ระยะ 1 Excel/CSV)
 *
 * บริษัท A (ปีบัญชี 2569) บัญชีเงินฝาก KB1 (GL 1112-91) · ใบสำคัญเดือน ธ.ค. 2569:
 *   J1 01/12 รับฝากเงินสด 50,000.00        ↔ ธนาคาร 01/12 ฝากเงินสด 50,000.00          (ยอดตรง 1:1 ไม่มีตัวเลือกอื่น → ยืนยันอัตโนมัติ)
 *   J2 03/12 ยอดขาย QR 245.50               ↔ ธนาคาร 02/12 K SHOP 120 + 80 + 45.50       (รวมรายวัน → ผู้ใช้ติ๊กยืนยัน)
 *   J3 05/12 จ่ายผู้จำหน่าย 15,000.00 PV6912001 ↔ ธนาคาร 06/12 โอนเงิน PV6912001       (ยอด + อ้างอิงตรง → อัตโนมัติ)
 *   J4 10/12 รับชำระ 3,500 · J5 10/12 รับชำระ 1,500 ↔ ธนาคาร 11/12 รับโอน 5,000          (หนึ่งรายการธนาคาร = สองใบสำคัญ)
 *   J6 20/12 รับเงิน 7,777.00                (เงินฝากระหว่างทาง — ไม่มีในธนาคาร)
 *   J7 18/12 รับเงิน 990.00                  ↔ ธนาคาร 18/12 รับโอน 1,000.00               (จับคู่เองพร้อมเหตุผล ผลต่าง 10)
 *   ธนาคาร 15/12 ค่าธรรมเนียม 25.00 · 31/12 ดอกเบี้ย 12.34 (มีในธนาคาร ไม่มีในบัญชี → เสนอใบสำคัญ)
 * ยอดตามธนาคาร 31/12 = 41,232.84 · หลังจับคู่ครบ ผลต่าง = 0
 * บริษัท B / ลูกค้าอื่น: มองไม่เห็น/แก้ไม่ได้ (404)
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';

async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_CHANGES_HOLDBACK_MS = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

const FIX = join(__dirname, 'fixtures');
const file = (name: string) => ({ file_name: name, data: readFileSync(join(FIX, name)).toString('base64') });
const co: Record<string, string> = {};
const ids: Record<string, string> = {};
const q1 = async <T,>(s: { execute: (db: Database['db']) => Promise<{ rows: T[] }> }) => (await s.execute(database.db)).rows[0]!;
const cleared = async (jv: string) => (await q1(sql<{ c: string | null }>`SELECT l.bank_cleared_date::text AS c FROM gl_journal_line l WHERE l.journal_id = ${jv} AND l.account_id = ${ids.bankGl!}`)).c;
const recon = async (extra = '') => (await call('GET', `/api/v1/bank-statements/recon?bank_account_id=${ids.kb1}&from=2026-12-01&to=2026-12-31${extra}`)).body;
type Line = { id: string; description: string; amount: string; txn_type: string; voucher_no?: string; match_id: string | null };
type Proposal = { kind: string; stmt_ids: string[]; book_ids: string[]; confidence: string; auto: boolean };

describe('HANDOFF 229: bank statement import + automatic reconciliation', () => {
  it('setup: company A with two bank accounts and December vouchers; company B', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `BS${c}`, name_th: `บริษัททดสอบกระทบยอด ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A, work_date: '2026-12-31' })).status).toBe(200);
    const acc = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
    const gl = async (no: string) => (await q1(sql<{ id: string }>`INSERT INTO gl_account (company_id, account_no, name_th, level, account_group, is_control, normal_side) VALUES (${co.A!}, ${no}, ${'เงินฝากทดสอบ ' + no}, 3, '1', false, 'D') RETURNING id`)).id;
    ids.bankGl = await gl('1112-91');
    ids.kb1 = (await call('POST', '/api/v1/bank-accounts', { code: 'KB1', name: 'ออมทรัพย์ทดลอง', account_number: '111-1-11111-1', account_kind: 'S', gl_account_id: ids.bankGl })).body.id;
    ids.kb2 = (await call('POST', '/api/v1/bank-accounts', { code: 'KB2', name: 'กระแสรายวันทดลอง', account_number: '222-2-22222-2', account_kind: 'C', gl_account_id: await gl('1112-92') })).body.id;
    expect([ids.kb1, ids.kb2].every(Boolean)).toBe(true);
    const capital = acc.find((a) => a.account_no === '3100-00')!.id, revenue = acc.find((a) => a.account_no === '4100-11')!.id, expense = acc.find((a) => a.account_no === '5380-06')!.id;
    ids.expense = expense;
    const book = (await call('GET', '/api/v1/gl/books')).body.find((b: { code: string }) => b.code === '00').id;
    ids.book = book;
    const jv = async (date: string, amount: string, other: string, description: string, reference?: string) => {
      const dr = amount.startsWith('-') ? other : ids.bankGl!, cr = amount.startsWith('-') ? ids.bankGl! : other, a = amount.replace('-', '');
      const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, description, reference, lines: [{ account_id: dr, debit: a }, { account_id: cr, credit: a }] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.id as string;
    };
    ids.j1 = await jv('2026-12-01', '50000', capital, 'รับฝากเงินสด');
    ids.j2 = await jv('2026-12-03', '245.50', revenue, 'ยอดขาย QR วันที่ 2');
    ids.j3 = await jv('2026-12-05', '-15000', expense, 'จ่ายผู้จำหน่าย', 'PV6912001');
    ids.j4 = await jv('2026-12-10', '3500', revenue, 'รับชำระบิล 1');
    ids.j5 = await jv('2026-12-10', '1500', revenue, 'รับชำระบิล 2');
    ids.j6 = await jv('2026-12-20', '7777', revenue, 'รับเงินปลายเดือน');
    ids.j7 = await jv('2026-12-18', '990', revenue, 'รับเงินลูกค้า ข');
  });

  it('preview reads the CSV, guesses Thai columns, checks the running balance, classifies — and saves nothing', async () => {
    const r = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv') });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.mapping_source).toBe('guess');
    expect(r.body.mapping).toMatchObject({ header_row: 2, date: 0, time: 1, description: [2, 3], withdrawal: 4, deposit: 5, balance: 6, reference: 7, year: 'be' });
    expect(r.body.summary).toMatchObject({ count: 9, new_count: 9, duplicates: 0, balance_errors: 0, opening: '0.00', closing: '41232.84', from: '2026-12-01', to: '2026-12-31', deposits: '56257.84', withdrawals: '15025.00', errors: 0 });
    expect(r.body.rows.map((x: { type: string }) => x.type)).toEqual(['CASH_DEP', 'QR', 'QR', 'QR', 'TRF_SAME', 'TRF_SAME', 'FEE', 'TRF_OTHER', 'INTEREST']);
    expect(r.body.rows[1]).toMatchObject({ group_daily: true, description: 'รับโอนเงิน K SHOP ร้านทดลอง', time: '10:01', check: true });
    expect(r.body.closing_at_to).toBe('41232.84');
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM fin_bank_statement_line`)).n).toBe(0);
    // ยอดคงเหลือไม่ต่อเนื่อง → แถวนั้นถูกชี้พร้อมยอดที่ควรเป็น
    const bad = readFileSync(join(FIX, 'bank-statement-test.csv'), 'utf8').replace('"50,120.00"', '"50,130.00"');
    const rb = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, file_name: 'bad.csv', data: Buffer.from(bad).toString('base64') });
    expect(rb.body.summary.balance_errors).toBe(2);
    expect(rb.body.rows[1]).toMatchObject({ check: false, expected: '50120.00' });
    // ช่วงวันที่ที่เลือกแคบกว่าแฟ้ม → เตือนนอกช่วง
    expect((await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv'), period_from: '2026-12-01', period_to: '2026-12-15' })).body.summary.out_of_period).toBe(2);
    // การจับคู่ที่ไม่ครบ = ข้อผิดพลาดบอกวิธีแก้
    const m = { ...r.body.mapping, amount_mode: 'split', deposit: null };
    expect((await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv'), mapping: m })).body.error.message).toMatch(/เลือกคอลัมน์ "ถอน" และ "ฝาก"/);
  });

  it('import saves the new lines, the column template and the statement balance, and auto-accepts only unique exact pairs', async () => {
    const pre = (await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv') })).body;
    const r = await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv'), mapping: pre.mapping, period_from: '2026-12-01', period_to: '2026-12-31' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ imported: 9, duplicates: 0, balance_errors: 0, auto_matched: 2, template_saved: true, statement_saved: true });
    ids.imp = r.body.import_id;
    expect([await cleared(ids.j1!), await cleared(ids.j3!), await cleared(ids.j2!)]).toEqual(['2026-12-01', '2026-12-06', null]);
    const st = await q1(sql<{ b: string; r: string }>`SELECT closing_balance::text AS b, remark AS r FROM fin_bank_statement WHERE bank_account_id = ${ids.kb1!} AND statement_date = '2026-12-31' AND deleted_at IS NULL`);
    expect(st).toEqual({ b: '41232.84', r: 'จากแฟ้ม bank-statement-test.csv' });
    const lines = (await sql<{ d: string; t: string; h: string }>`SELECT description AS d, txn_type AS t, line_hash AS h FROM fin_bank_statement_line WHERE import_id = ${ids.imp!} ORDER BY line_no`.execute(database.db)).rows;
    expect(lines).toHaveLength(9);
    expect(lines[0]!.h).toMatch(/^[0-9a-f]{64}$/);
    const log = (await sql<{ a: string; t: string }>`SELECT action AS a, table_name AS t FROM sys_activity_log WHERE company_id = ${co.A!} AND module = 'BK' ORDER BY seq`.execute(database.db)).rows.map((x) => `${x.a}:${x.t}`);
    expect(log).toEqual(['ADD:fin_bank_template', 'ADD:fin_bank_statement', 'IMPORT:fin_bank_statement_import', 'BANK_MATCH:fin_bank_match', 'BANK_MATCH:fin_bank_match']);
  });

  it('re-importing the same file skips every duplicate; the saved template is reused; a TIS-620 CSV reads the same', async () => {
    const again = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv') });
    expect([again.body.mapping_source, again.body.template_matches, again.body.summary.duplicates, again.body.summary.new_count]).toEqual(['template', true, 9, 0]);
    const imp = await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv'), mapping: again.body.mapping, period_from: '2026-12-01', period_to: '2026-12-31' });
    expect(imp.status).toBe(400);
    expect(imp.body.error.message).toMatch(/นำเข้าแล้ว \(ซ้ำ 9 รายการ\)/);
    const tis = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test-tis620.csv') });
    expect(tis.status).toBe(200);
    expect([tis.body.mapping_source, tis.body.summary.duplicates, tis.body.rows[0].description]).toEqual(['template', 9, 'ฝากเงินสด สาขาทดลอง']);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM fin_bank_statement_import WHERE deleted_at IS NULL`)).n).toBe(1);
  });

  it('reconcile screen: matched · bank-only · book-only lists and proposals (daily group, one deposit = two receipts)', async () => {
    const r = await recon();
    expect(r.carry_from).toBe('2026-12-01');
    expect(r.matched.map((m: { kind: string; auto: boolean; book: Line[] }) => `${m.kind}:${m.auto}:${m.book.map((b) => b.voucher_no).length}`)).toEqual(['exact:true:1', 'exact:true:1']);
    const bankOnly = (r.bank_only as Line[]).map((x) => x.amount);
    expect(bankOnly).toEqual(['120.00', '80.00', '45.50', '5000.00', '-25.00', '1000.00', '12.34']);
    expect((r.book_only as Line[]).map((x) => x.amount)).toEqual(['245.50', '3500.00', '1500.00', '990.00', '7777.00']);
    const ps = r.proposals as Proposal[];
    expect(ps.map((p) => `${p.kind}:${p.stmt_ids.length}:${p.book_ids.length}:${p.auto}`)).toEqual(['group:3:1:false', 'split:1:2:false']);
    expect(r.report).toMatchObject({ book_balance: '49012.50', deposits_in_transit: '14012.50', outstanding_payments: '0.00', bank_only_deposits: '6257.84', bank_only_withdrawals: '25.00', statement_balance: '41232.84', difference: '0.00' });
    expect(r.statement_balance_source).toBe('keyed');
    // เจ้าของ 16/12/2569: ผลต่างยกมาจากก่อนงวด / ของงวดนี้ — ทั้งเดือน: ต้นงวดบัญชี 0 ธนาคาร 0 (คงเหลือรายการแรก − ฝาก)
    expect(r.report).toMatchObject({ book_opening: '0.00', statement_opening: '0.00', carried_difference: '0.00', period_difference: '0.00' });
    // งวด 11–31 ธ.ค. เฉพาะงวด: บัญชีรับชำระ 3,500+1,500 วันที่ 10 แต่เงินเข้าธนาคาร 5,000 วันที่ 11 → ผลต่าง 5,000 ยกมาทั้งหมด งวดนี้ 0
    const mid = (await call('GET', `/api/v1/bank-statements/recon?bank_account_id=${ids.kb1}&from=2026-12-11&to=2026-12-31&carry_from=2026-12-11`)).body;
    expect(mid.report).toMatchObject({ book_opening: '40245.50', statement_opening: '35245.50', difference: '5000.00', carried_difference: '5000.00', period_difference: '0.00' });
    // ยืนยันคู่ที่เสนอ
    for (const p of ps) expect((await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: p.stmt_ids, gl_line_ids: p.book_ids, kind: p.kind, confidence: p.confidence })).status).toBe(200);
    expect([await cleared(ids.j2!), await cleared(ids.j4!), await cleared(ids.j5!)]).toEqual(['2026-12-02', '2026-12-11', '2026-12-11']);
  });

  it('manual match: unequal totals need a reason; the difference is carried into the report (difference 0)', async () => {
    let r = await recon();
    const s = (r.bank_only as Line[]).find((x) => x.amount === '1000.00')!;
    const b = (r.book_only as Line[]).find((x) => x.amount === '990.00')!;
    const no = await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: [s.id], gl_line_ids: [b.id] });
    expect(no.status).toBe(400);
    expect(no.body.error.message).toMatch(/ยอดสองฝั่งไม่เท่ากัน .*ต่าง 10\.00.*ใส่เหตุผล/);
    expect((await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: [s.id], gl_line_ids: [b.id], reason: 'ธนาคารหักค่าธรรมเนียม 10 บาท' })).status).toBe(200);
    // จับคู่ซ้ำไม่ได้
    expect((await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: [s.id], gl_line_ids: [b.id], reason: 'x' })).body.error.message).toMatch(/จับคู่ไปแล้ว/);
    // บรรทัดของบัญชีเงินฝากอื่น/บัญชีอื่นจับคู่ไม่ได้
    const exp = (await q1(sql<{ id: string }>`SELECT id FROM gl_journal_line WHERE journal_id = ${ids.j3!} AND account_id = ${ids.expense!}`)).id;
    expect((await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: [(r.bank_only as Line[])[0]!.id], gl_line_ids: [exp], reason: 'x' })).body.error.message).toMatch(/ไม่ใช่บรรทัดบัญชีเงินฝากนี้/);
    r = await recon();
    expect(r.matched).toHaveLength(5);
    expect((r.bank_only as Line[]).map((x) => x.amount)).toEqual(['-25.00', '12.34']);
    expect((r.book_only as Line[]).map((x) => x.amount)).toEqual(['7777.00']);
    expect(r.report).toMatchObject({ deposits_in_transit: '7777.00', bank_only_deposits: '12.34', bank_only_withdrawals: '25.00', match_differences: '10.00', adjusted_book: '41235.50', expected_statement: '41232.84', difference: '0.00' });
    // หน้ากระทบยอดแบบติ๊กเดิมเห็นวันกระทบยอดเดียวกัน (ยอดตามบัญชีหลังปรับปรุง = สรุปของหน้าใหม่)
    const old = (await call('GET', `/api/v1/bank-recon?bank_account_id=${ids.kb1}&statement_date=2026-12-31&from=2026-12-01`)).body;
    expect([old.book_balance, old.deposits_in_transit, old.outstanding_payments, old.adjusted_balance, old.statement_balance]).toEqual(['49012.50', '7777.00', '0.00', '41235.50', '41232.84']);
  });

  it('unmatch clears the cleared date; the import cannot be deleted while its lines are matched', async () => {
    const r = await recon();
    const split = (r.matched as Array<{ id: string; kind: string }>).find((m) => m.kind === 'split')!;
    expect((await call('POST', `/api/v1/bank-statements/matches/${split.id}/unmatch`)).status).toBe(200);
    expect([await cleared(ids.j4!), await cleared(ids.j5!)]).toEqual([null, null]);
    expect((await recon()).report.difference).toBe('0.00');   // กลับเป็นรายการค้างทั้งสองฝั่ง ยอดยังกระทบได้
    const del = await call('DELETE', `/api/v1/bank-statements/imports/${ids.imp}`);
    expect(del.status).toBe(400);
    expect(del.body.error.message).toMatch(/มีรายการที่จับคู่แล้ว \d+ รายการ — ยกเลิกการจับคู่ก่อน/);
    // จับคู่กลับ
    const p = ((await recon()).proposals as Proposal[]).find((x) => x.kind === 'split')!;
    expect((await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: p.stmt_ids, gl_line_ids: p.book_ids, kind: 'split', confidence: p.confidence })).status).toBe(200);
  });

  it('rules: company rule reclassifies; manual type change wins; settings saved', async () => {
    const r = await call('POST', '/api/v1/bank-statements/rules', { contains: 'ดอกเบี้ยเงินฝาก|ดอกเบี้ยเงินฝากออมทรัพย์ประจำเดือน', direction: 'D', txn_type: 'INTEREST', gl_account_id: ids.expense, apply: true, seq: 10 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.reclassified).toBe(1);   // บรรทัดดอกเบี้ย: ที่มาเปลี่ยนจากคำทั่วไปเป็นกฎ
    expect((await call('POST', '/api/v1/bank-statements/rules', { txn_type: 'FEE' })).body.error.message).toMatch(/เงื่อนไขอย่างน้อย 1 อย่าง/);
    expect((await call('POST', '/api/v1/bank-statements/rules', { contains: 'x', txn_type: 'NOPE' })).status).toBe(400);
    const setup = (await call('GET', `/api/v1/bank-statements/setup?bank_account_id=${ids.kb1}`)).body;
    expect(setup.rules).toHaveLength(1);
    expect(setup.imports[0]).toMatchObject({ file_name: 'bank-statement-test.csv', imported_count: 9 });
    const interest = (await recon()).bank_only.find((x: Line) => x.amount === '12.34');
    expect(interest.txn_type).toBe('INTEREST');
    expect((await call('PUT', `/api/v1/bank-statements/lines/${interest.id}`, { txn_type: 'OTHER' })).status).toBe(200);
    expect((await q1(sql<{ s: string }>`SELECT type_source AS s FROM fin_bank_statement_line WHERE id = ${interest.id}`)).s).toBe('M');
    expect((await call('PUT', `/api/v1/bank-statements/rules/${r.body.id}`, { contains: 'ดอกเบี้ย', direction: 'D', txn_type: 'INTEREST', apply: true })).body.reclassified).toBe(0);   // ผู้ใช้เลือกแล้ว — กฎไม่ทับ
    expect((await call('PUT', `/api/v1/bank-statements/lines/${interest.id}`, { txn_type: 'INTEREST' })).status).toBe(200);
    expect((await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 5, auto_accept: true })).status).toBe(200);
    expect((await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 40, auto_accept: true })).body.error.message).toMatch(/ไม่เกิน 31 วัน/);
    expect((await recon()).match_days).toBe(5);
    // ข้อ 3 เทียบยอดรวมทั้งวัน (เจ้าของ 15/12/2569): ค่าเริ่มต้นเปิด · ปิดได้ · ไม่ส่งค่า = คงค่าเดิม
    expect((await recon()).daily_total).toBe(true);
    expect((await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 0, auto_accept: true, daily_total: false })).status).toBe(200);
    expect((await recon())).toMatchObject({ match_days: 0, daily_total: false });
    expect((await call('GET', `/api/v1/bank-statements/setup?bank_account_id=${ids.kb1}`)).body.daily_total).toBe(false);
    expect((await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 5, auto_accept: true })).status).toBe(200);
    expect((await recon()).daily_total).toBe(false);
    expect((await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 5, auto_accept: true, daily_total: true })).status).toBe(200);
    expect((await recon()).daily_total).toBe(true);
    expect((await call('DELETE', `/api/v1/bank-statements/rules/${r.body.id}`)).status).toBe(200);
  });

  it('suggest voucher for a bank-only fee: pre-filled lines (bank charge account) — nothing saved until the user saves the journal; then auto-match picks it up', async () => {
    const fee = (await recon()).bank_only.find((x: Line) => x.amount === '-25.00');
    const n0 = (await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal WHERE company_id = ${co.A!}`)).n;
    const s = await call('GET', `/api/v1/bank-statements/lines/${fee.id}/suggest`);
    expect(s.status).toBe(200);
    const charge = (await q1(sql<{ id: string | null }>`SELECT account_id AS id FROM gl_default_account WHERE company_id = ${co.A!} AND role = 'BANK_CHARGE' AND deleted_at IS NULL`))?.id ?? null;
    expect(s.body).toMatchObject({ voucher_date: '2026-12-15', amount: '25.00', type: 'FEE', missing_account: !charge });
    expect(s.body.lines).toEqual([{ account_id: charge, description: s.body.description, debit: '25.00', credit: '' }, { account_id: ids.bankGl, description: s.body.description, debit: '', credit: '25.00' }]);
    expect(s.body.description).toMatch(/^ค่าธรรมเนียม ตามรายการธนาคาร KB1 15\/12\/2569 — ค่าธรรมเนียม ค่าธรรมเนียมรายเดือน/);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal WHERE company_id = ${co.A!}`)).n).toBe(n0);
    // ผู้ใช้บันทึกใบสำคัญจากหน้าจอใบสำคัญ
    const jv = await call('POST', '/api/v1/gl/journals', { journal_book_id: ids.book, voucher_date: s.body.voucher_date, description: s.body.description,
      lines: s.body.lines.map((l: { account_id: string | null; description: string; debit: string; credit: string }) => ({ account_id: l.account_id ?? ids.expense, description: l.description, ...(l.debit ? { debit: l.debit } : { credit: l.credit }) })) });
    expect(jv.status, JSON.stringify(jv.body)).toBe(200);
    ids.jfee = jv.body.id;
    expect((await call('POST', '/api/v1/bank-statements/auto-match', { bank_account_id: ids.kb1, from: '2026-12-01', to: '2026-12-31' })).body.matched).toBe(1);
    const r = await recon();
    expect((r.bank_only as Line[]).map((x) => x.amount)).toEqual(['12.34']);
    expect(r.report).toMatchObject({ book_balance: '48987.50', difference: '0.00' });
    expect((await call('GET', `/api/v1/bank-statements/lines/${fee.id}/suggest`)).body.error.message).toMatch(/จับคู่กับใบสำคัญแล้ว/);
  });

  it('company B (same customer) and another customer cannot see or change company A\'s statements (404 / empty)', async () => {
    const r = await recon();
    const m = (r.matched as Array<{ id: string; stmt: Line[] }>)[0]!;
    const line = (r.bank_only as Line[])[0]!;
    const rule = (await call('POST', '/api/v1/bank-statements/rules', { contains: 'ทดสอบข้าม', txn_type: 'OTHER' })).body.id;
    const mapping = (await q1(sql<{ m: unknown }>`SELECT mapping AS m FROM fin_bank_template WHERE bank_account_id = ${ids.kb1!}`)).m;
    const tryAll = async () => {
      const out = [
        (await call('GET', `/api/v1/bank-statements/setup?bank_account_id=${ids.kb1}`)).status,
        (await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv') })).status,
        (await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv'), mapping, period_from: '2026-12-01', period_to: '2026-12-31' })).status,
        (await call('GET', `/api/v1/bank-statements/recon?bank_account_id=${ids.kb1}&from=2026-12-01&to=2026-12-31`)).status,
        (await call('POST', '/api/v1/bank-statements/auto-match', { bank_account_id: ids.kb1, from: '2026-12-01', to: '2026-12-31' })).status,
        (await call('POST', '/api/v1/bank-statements/match', { bank_account_id: ids.kb1, statement_line_ids: [line.id], gl_line_ids: [m.stmt[0]!.id], reason: 'x' })).status,
        (await call('POST', `/api/v1/bank-statements/matches/${m.id}/unmatch`)).status,
        (await call('PUT', `/api/v1/bank-statements/lines/${line.id}`, { txn_type: 'OTHER' })).status,
        (await call('GET', `/api/v1/bank-statements/lines/${line.id}/suggest`)).status,
        (await call('DELETE', `/api/v1/bank-statements/imports/${ids.imp}`)).status,
        (await call('PUT', `/api/v1/bank-statements/rules/${rule}`, { contains: 'x', txn_type: 'OTHER' })).status,
        (await call('DELETE', `/api/v1/bank-statements/rules/${rule}`)).status,
        (await call('PUT', '/api/v1/bank-statements/settings', { bank_account_id: ids.kb1, match_days: 1, auto_accept: false })).status,
      ];
      return out;
    };
    const before = (await q1(sql<{ n: number; c: number }>`SELECT (SELECT count(*)::int FROM fin_bank_match WHERE deleted_at IS NULL) AS n, (SELECT count(*)::int FROM fin_bank_statement_line WHERE deleted_at IS NULL) AS c`));
    // บริษัท B ของลูกค้าเดียวกัน
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.B, work_date: '2026-12-31' })).status).toBe(200);
    expect(await tryAll()).toEqual(Array(13).fill(404));
    // ลูกค้ารายอื่น (ผู้ดูแลของลูกค้านั้น กับบริษัทของตัวเอง)
    const platform = cookie;
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'CUSTX', name: 'ลูกค้า X', admin_username: 'x.admin', admin_name: 'ผู้ดูแล X', admin_password: 'passX1234' })).status).toBe(200);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'x.admin', password: 'passX1234' })).status).toBe(200);
    const cx = (await call('POST', '/api/v1/companies', { code: 'X-CO1', name_th: 'บริษัท เอ็กซ์ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A })).status).not.toBe(200);   // เลือกบริษัทของลูกค้าอื่นไม่ได้
    expect((await call('POST', '/api/v1/auth/select', { company_id: cx, work_date: '2026-12-31' })).status).toBe(200);
    expect(await tryAll()).toEqual(Array(13).fill(404));
    cookie = platform;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A, work_date: '2026-12-31' })).status).toBe(200);
    const after = (await q1(sql<{ n: number; c: number }>`SELECT (SELECT count(*)::int FROM fin_bank_match WHERE deleted_at IS NULL) AS n, (SELECT count(*)::int FROM fin_bank_statement_line WHERE deleted_at IS NULL) AS c`));
    expect(after).toEqual(before);
    expect((await call('DELETE', `/api/v1/bank-statements/rules/${rule}`)).status).toBe(200);
  });

  it('bank account with imported lines cannot be deleted; after unmatching everything the import is deleted (lines soft-deleted, cleared dates empty) — all logged', async () => {
    expect((await call('DELETE', `/api/v1/bank-accounts/${ids.kb1}`)).body.error.message).toMatch(/รายการธนาคารที่นำเข้า/);
    for (const m of (await recon()).matched as Array<{ id: string }>) expect((await call('POST', `/api/v1/bank-statements/matches/${m.id}/unmatch`)).status).toBe(200);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal_line WHERE company_id = ${co.A!} AND bank_cleared_date IS NOT NULL`)).n).toBe(0);
    const del = await call('DELETE', `/api/v1/bank-statements/imports/${ids.imp}`);
    expect(del.body).toEqual({ ok: true, lines: 9 });
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM fin_bank_statement_line WHERE import_id = ${ids.imp!} AND deleted_at IS NULL`)).n).toBe(0);
    expect((await call('GET', `/api/v1/bank-statements/setup?bank_account_id=${ids.kb1}`)).body.imports).toEqual([]);
    // นำเข้าแฟ้มเดิมได้อีกครั้ง (รายการที่ลบแล้วไม่นับเป็นรายการซ้ำ)
    expect((await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, ...file('bank-statement-test.csv') })).body.summary.duplicates).toBe(0);
    const actions = (await sql<{ a: string }>`SELECT DISTINCT action AS a FROM sys_activity_log WHERE company_id = ${co.A!} AND module = 'BK' ORDER BY 1`.execute(database.db)).rows.map((x) => x.a);
    expect(actions).toEqual(['ADD', 'BANK_MATCH', 'BANK_UNMATCH', 'DELETE', 'EDIT', 'IMPORT']);
    // ชื่อแฟ้มยาว (เกินช่องเลขที่ของแฟ้มบันทึกเหตุการณ์) นำเข้าได้
    const long = 'รายการเคลื่อนไหว-ออมทรัพย์-ธนาคารทดลอง-ธันวาคม-2569-ฉบับเต็ม.csv';
    const m2 = (await q1(sql<{ m: unknown }>`SELECT mapping AS m FROM fin_bank_template WHERE bank_account_id = ${ids.kb1!}`)).m;
    const again = await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, file_name: long, data: file('bank-statement-test.csv').data, mapping: m2, period_from: '2026-12-01', period_to: '2026-12-31' });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.imported).toBe(9);
    expect((await q1(sql<{ d: string }>`SELECT doc_no AS d FROM sys_activity_log WHERE company_id = ${co.A!} AND action = 'IMPORT' ORDER BY seq DESC LIMIT 1`)).d).toBe(`KB1 ${long}`.slice(0, 30));
  });

  it('owner 15/12/2569: imported bank lines are listed per file or date range (not GL); a corrected file replaces the old file (same lines move over with their matches, missing ones are removed, emptied files disappear); PDF rows import the same way', async () => {
    const setup = async () => (await call('GET', `/api/v1/bank-statements/setup?bank_account_id=${ids.kb1}`)).body.imports as Array<{ id: string; file_name: string; lines: number; imported_count: number; source: string }>;
    const imp = (await setup())[0]!;
    expect(imp).toMatchObject({ lines: 9, imported_count: 9, source: 'EXCEL' });
    const lines = async (qs: string) => (await call('GET', `/api/v1/bank-statements/lines?bank_account_id=${ids.kb1}&${qs}`)).body.rows as Array<{ txn_date: string; description: string; deposit: string; matched: boolean; vouchers: string | null; file_name: string; type_th: string }>;
    const all = await lines(`import_id=${imp.id}`);
    expect(all).toHaveLength(9);
    const j1no = (await q1(sql<{ v: string }>`SELECT voucher_no AS v FROM gl_journal WHERE id = ${ids.j1!}`)).v;
    expect(all[0]).toMatchObject({ txn_date: '2026-12-01', deposit: '50000.00', matched: true, vouchers: j1no, file_name: imp.file_name, type_th: 'ฝากเงินสด' });
    expect((await lines(`import_id=${imp.id}&status=open`)).length).toBe(all.filter((x) => !x.matched).length);
    expect((await lines('from=2026-12-02&to=2026-12-02')).map((x) => x.deposit)).toEqual(['120.00', '80.00', '45.50']);
    expect((await lines('from=2026-12-01&to=2026-12-31&q=ดอกเบี้ย')).map((x) => x.deposit)).toEqual(['12.34']);

    // แฟ้มแก้ไข: บรรทัดดอกเบี้ยเปลี่ยนรายละเอียด → รายการเดิม 1 รายการไม่มีในแฟ้มใหม่
    const csv = readFileSync(join(FIX, 'bank-statement-test.csv'), 'utf8');
    const fixed = csv.replace('ดอกเบี้ยเงินฝาก', 'ดอกเบี้ยเงินฝากออมทรัพย์');
    const m = (await q1(sql<{ m: unknown }>`SELECT mapping AS m FROM fin_bank_template WHERE bank_account_id = ${ids.kb1!}`)).m;
    const body = (text: string, name = 'แก้ไข.csv') => ({ bank_account_id: ids.kb1, file_name: name, data: Buffer.from(text).toString('base64'), mapping: m, period_from: '2026-12-01', period_to: '2026-12-31' });
    const pre = (await call('POST', '/api/v1/bank-statements/preview', body(fixed))).body;
    expect(pre.summary).toMatchObject({ count: 9, new_count: 1, duplicates: 8, stale: 1, stale_matched: 0 });
    expect(pre.stale[0]).toMatchObject({ txn_date: '2026-12-31', description: 'ดอกเบี้ย ดอกเบี้ยเงินฝาก', deposit: '12.34', matched: false, file_name: imp.file_name });
    const rep = await call('POST', '/api/v1/bank-statements/import', { ...body(fixed), mode: 'replace' });
    expect(rep.status, JSON.stringify(rep.body)).toBe(200);
    expect(rep.body).toMatchObject({ imported: 1, duplicates: 8, replaced: 1, taken: 8, removed_files: 1 });
    const dec = await lines('from=2026-12-01&to=2026-12-31');
    expect(dec).toHaveLength(9);
    expect(dec.filter((x) => x.description.startsWith('ดอกเบี้ย')).map((x) => x.description)).toEqual(['ดอกเบี้ย ดอกเบี้ยเงินฝากออมทรัพย์']);
    // เจ้าของ: "ถ้าแทนที่ file เดิมก็ไม่ควรจะมีอยู่" — รายการเดิมย้ายมาแฟ้มใหม่ (คู่ที่จับไว้คงอยู่) แฟ้มเดิมหายจากรายการแฟ้ม
    expect((await setup()).map((i) => [i.file_name, i.lines, i.imported_count])).toEqual([['แก้ไข.csv', 9, 9]]);
    expect(dec[0]).toMatchObject({ deposit: '50000.00', matched: true, vouchers: j1no, file_name: 'แก้ไข.csv' });
    expect((await q1(sql<{ d: string | null }>`SELECT deleted_at::text AS d FROM fin_bank_statement_import WHERE id = ${imp.id}`)).d).not.toBeNull();
    const log = await q1(sql<{ d: { mode: string; replaced_count: number; taken_from_old_files: number; removed_files: string[] } }>`SELECT detail AS d FROM sys_activity_log WHERE company_id = ${co.A!} AND action = 'IMPORT' ORDER BY seq DESC LIMIT 1`);
    expect([log.d.mode, log.d.replaced_count, log.d.taken_from_old_files, log.d.removed_files]).toEqual(['replace', 1, 8, [imp.file_name]]);
    // แฟ้มที่ไม่มีรายการเดิมที่จับคู่แล้ว (เงินฝาก 50,000 จับคู่กับใบสำคัญ) — แทนที่ไม่ได้จนกว่าจะยกเลิกการจับคู่
    const changedMatched = fixed.replace('ฝากเงินสด,สาขาทดลอง', 'ฝากเงินสด,สาขาทดลอง 2');
    expect((await call('POST', '/api/v1/bank-statements/preview', body(changedMatched))).body.summary).toMatchObject({ stale: 1, stale_matched: 1, new_count: 1 });
    const no = await call('POST', '/api/v1/bank-statements/import', { ...body(changedMatched), mode: 'replace' });
    expect(no.status).toBe(400);
    expect(no.body.error.message).toMatch(new RegExp(`จับคู่กับใบสำคัญแล้ว \\(${j1no}\\) — ยกเลิกการจับคู่ก่อน`));
    // ทุกรายการซ้ำแต่มีรายการเดิมที่หายไป → บอกให้เลือกแทนที่
    const gone = fixed.replace(/^15\/12\/2569[^\n]*\n/m, '');
    expect((await call('POST', '/api/v1/bank-statements/import', body(gone))).body.error.message).toMatch(/มีรายการเดิม 1 รายการที่ไม่มีในแฟ้มนี้ — เลือก "แฟ้มแก้ไข — แทนที่ของเดิม"/);

    // PDF: หน้าจออ่านตารางในเครื่องแล้วส่งเป็นแถว — ตรวจ/นำเข้าแบบเดียวกัน · แฟ้ม PDF ดิบส่งมาตรงๆ = บอกวิธีแก้
    const table = (await call('POST', '/api/v1/bank-statements/preview', body(fixed))).body.preview as string[][];
    const extra = ['31/12/2569', '23:59', 'ค่าบริการ', 'SMS แจ้งเตือน\u0000', '10.00', '', '41,222.84', ''];
    const rows = [...table.slice(0, -1), extra, table[table.length - 1]!];
    const pdfPre = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, file_name: 'statement.pdf', rows, mapping: m });
    expect(pdfPre.status, JSON.stringify(pdfPre.body)).toBe(200);
    expect(pdfPre.body.summary).toMatchObject({ count: 10, new_count: 1, duplicates: 9, balance_errors: 0, stale: 0 });
    const pdfImp = await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, file_name: 'statement.pdf', rows, mapping: m, period_from: '2026-12-01', period_to: '2026-12-31' });
    expect(pdfImp.body).toMatchObject({ imported: 1, duplicates: 9, replaced: 0 });
    expect((await setup()).map((i) => [i.file_name, i.lines])).toEqual([['statement.pdf', 1], ['แก้ไข.csv', 9]]);
    // นำเข้าแฟ้มเดิมซ้ำแบบแทนที่ (ไม่มีรายการใหม่ ไม่มีรายการหาย) = รวมเป็นแฟ้มเดียว · แบบเพิ่ม = บอกว่าไม่มีรายการใหม่
    expect((await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, file_name: 'statement.pdf', rows, mapping: m, period_from: '2026-12-01', period_to: '2026-12-31' })).body.error.message).toMatch(/ทุกรายการในแฟ้มนำเข้าแล้ว \(ซ้ำ 10 รายการ\)/);
    const one = await call('POST', '/api/v1/bank-statements/import', { bank_account_id: ids.kb1, file_name: 'statement.pdf', rows, mapping: m, period_from: '2026-12-01', period_to: '2026-12-31', mode: 'replace' });
    expect(one.body).toMatchObject({ imported: 0, replaced: 0, taken: 10, removed_files: 2 });
    expect((await setup()).map((i) => [i.file_name, i.lines, i.source])).toEqual([['statement.pdf', 10, 'PDF']]);
    expect((await lines('from=2026-12-01&to=2026-12-31')).filter((x) => x.matched).length).toBe(dec.filter((x) => x.matched).length);
    const raw = await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, file_name: 'x.pdf', data: Buffer.from('%PDF-1.7\n...').toString('base64') });
    expect(raw.body.error.message).toMatch(/แฟ้ม PDF — เลือกแฟ้มใหม่จากปุ่ม/);
    expect((await call('POST', '/api/v1/bank-statements/preview', { bank_account_id: ids.kb1, file_name: 'x.csv' })).status).toBe(400);

    // บริษัทอื่นดูรายการธนาคารของบริษัทนี้ไม่ได้
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.B, work_date: '2026-12-31' })).status).toBe(200);
    expect((await call('GET', `/api/v1/bank-statements/lines?bank_account_id=${ids.kb1}&import_id=${imp.id}`)).status).toBe(404);
    expect((await call('POST', '/api/v1/bank-statements/import', { ...body(fixed), mode: 'replace' })).status).toBe(404);
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A, work_date: '2026-12-31' })).status).toBe(200);
  });
});
