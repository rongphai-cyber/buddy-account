/**
 * ติดตามการยื่นภาษี + เปรียบเทียบยอดยื่นกับแฟ้มภาษีและบัญชีแยกประเภท (เจ้าของ 10/12/2569)
 * - บันทึกยอดที่ยื่นจริง (ไม่ลงบัญชี) · ยื่นซ้ำงวดเดิมไม่ได้ · วันที่ยื่นก่อนสิ้นเดือนไม่ได้ · แนบไฟล์ได้ (ยกเลิกแล้วแนบไม่ได้)
 * - รายงานเปรียบเทียบบอกสาเหตุรายเอกสาร: ลงบัญชีโดยไม่มีในแฟ้มภาษี / มีในแฟ้มภาษีแต่ไม่ได้ลงบัญชี / ยื่นต่างจากแฟ้ม
 * - ข้ามลูกค้า (tenant) ไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); };
const PDF = Buffer.from('%PDF-1.4\n% test\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n').toString('base64');

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('ติดตามการยื่นภาษี', () => {
  const ids: Record<string, string> = {};
  const base = { form: 'PP30', month: '2026-01', filed_date: '2026-02-10', channel: 'I', output_vat: '7', input_vat: '0', base_amount: '100' };

  it('ตั้งบริษัท + รายการภาษีขาย 3 แบบ (ตรงกัน / ลงบัญชีไม่มีแฟ้ม / แฟ้มไม่ได้ลงบัญชี)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'TF1', name_th: 'บริษัท ยื่นภาษี ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const cash = post.find((x) => x.account_no.startsWith('111'))!.id;
    const sales = post.find((x) => x.account_no.startsWith('41'))!.id;
    const outVat = (await database.db.selectFrom('gl_default_account').select('account_id').where('company_id', '=', ids.co!).where('role', '=', 'OUTPUT_VAT').where('deleted_at', 'is', null).executeTakeFirstOrThrow()).account_id!;
    const book = (await call('GET', '/api/v1/gl/books')).body[0].id as string;
    const jv = async (date: string, vat: string, sale: string) => {
      const lines = [{ account_id: cash, debit: String(Number(vat) + Number(sale)) }, { account_id: outVat, credit: vat }, ...(Number(sale) ? [{ account_id: sales, credit: sale }] : [])];
      const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, description: 'ขายทดสอบ', lines });
      expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
      return r.body.id as string;
    };
    ids.jv1 = await jv('2026-01-10', '7', '100');
    ids.jv2 = await jv('2026-01-15', '14', '0');
    const v1 = await call('POST', '/api/v1/vat/S', { tax_invoice_no: 'INV1', tax_invoice_date: '2026-01-10', month: '2026-01', base_amount: '100', vat_amount: '7', party_name: 'ลูกค้า ก', journal_id: ids.jv1 });
    expect([v1.status, v1.body?.error?.message]).toEqual([200, undefined]);
    const v2 = await call('POST', '/api/v1/vat/S', { tax_invoice_no: 'INV2', tax_invoice_date: '2026-01-20', month: '2026-01', base_amount: '50', vat_amount: '3.50', party_name: 'ลูกค้า ข' });
    expect(v2.status).toBe(200);
  });

  it('ยอดตามระบบ = แบบ ภ.พ.30 ของเดือน', async () => {
    const s = await call('GET', '/api/v1/tax/filings/system?form=PP30&month=2026-01');
    expect([s.status, s.body.output_vat, s.body.input_vat, s.body.tax_amount]).toEqual([200, '10.50', '0.00', '10.50']);
  });

  it('บันทึกการยื่น: ภาษีที่ต้องชำระคิดให้ · ยื่นซ้ำไม่ได้ · ยื่นก่อนสิ้นเดือนไม่ได้ · ไม่ลงบัญชี', async () => {
    const jBefore = await database.db.selectFrom('gl_journal').select((e) => e.fn.countAll<number>().as('n')).where('company_id', '=', ids.co!).executeTakeFirstOrThrow();
    const r = await call('POST', '/api/v1/tax/filings', { ...base, tax_amount: '999', receipt_no: 'RD-0001' });
    expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
    ids.f = r.body.id;
    expect(r.body.system_tax).toBe('10.50');
    const f = (await call('GET', `/api/v1/tax/filings/${ids.f}`)).body;
    expect([f.tax_amount, f.output_vat, f.status, f.due]).toEqual(['7.00', '7.00', 'A', '2026-02-23']);
    expect((await call('POST', '/api/v1/tax/filings', base)).status).toBe(409);
    const early = await call('POST', '/api/v1/tax/filings', { ...base, filing_no: 1, filed_date: '2026-01-25' });
    expect(early.status).toBe(400);
    expect(early.body.error.message).toMatch(/ก่อนสิ้นเดือนภาษี/);
    const jAfter = await database.db.selectFrom('gl_journal').select((e) => e.fn.countAll<number>().as('n')).where('company_id', '=', ids.co!).executeTakeFirstOrThrow();
    expect(Number(jAfter.n)).toBe(Number(jBefore.n));
    const log = await database.db.selectFrom('sys_activity_log').select(['action']).where('table_name', '=', 'tax_filing').where('row_id', '=', ids.f!).execute();
    expect(log.map((x) => x.action)).toContain('ADD');
  });

  it('ตารางติดตาม: ภ.พ.30 ม.ค. ยื่นแล้ว · ก.พ. ต้องยื่น (จดทะเบียน VAT)', async () => {
    const g = await call('GET', '/api/v1/tax/filings?year=2026');
    expect(g.status).toBe(200);
    const jan = g.body.rows.find((r: { month: string }) => r.month === '2026-01');
    expect(jan.cells.PP30.state).toBe('filed');
    expect(jan.cells.PP30.system_tax).toBe('10.50');
    expect(jan.cells.PND3.state).toBe('none');
    const feb = g.body.rows.find((r: { month: string }) => r.month === '2026-02');
    expect(feb.cells.PP30.required).toBe(true);
    expect(feb.cells.PP30.due).toBe('2026-03-23');
  });

  it('เปรียบเทียบ: ยื่น 7 · แฟ้มภาษี 10.50 · บัญชี 21 — บอกสาเหตุรายเอกสาร', async () => {
    const r = await call('GET', '/api/v1/tax/reconcile?from=2026-01&to=2026-01&branch=all&group=PP30');
    expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
    const out = r.body.rows.find((x: { unit: string }) => x.unit === 'PP30_OUT');
    expect([out.filed, out.register, out.gl, out.status]).toEqual(['7.00', '10.50', '21.00', 'diff']);
    expect(out.notes).toContain('FILED_DIFF');
    const reasons = Object.fromEntries(out.lines.map((l: { reason: string; diff: string; doc_no: string }) => [l.reason, l.diff]));
    expect(reasons).toEqual({ NO_REGISTER: '-14.00', NOT_POSTED: '3.50' });
    expect(out.changed.length).toBeGreaterThan(0);   // รายการในแฟ้มเพิ่มหลังวันที่ยื่น (10/02/2026)
    const net = r.body.rows.find((x: { unit: string }) => x.unit === 'PP30_NET');
    expect(net.notes).toContain('NO_CLOSING');
  });

  it('แนบไฟล์ของการยื่น · ยกเลิกแล้วแนบไม่ได้ · ยื่นใหม่ได้หลังยกเลิก', async () => {
    const up = await call('POST', `/api/v1/attachments/filing/${ids.f}`, { name: 'ใบเสร็จ ภพ30.pdf', mime: 'application/pdf', data: PDF });
    expect([up.status, up.body?.error?.message]).toEqual([200, undefined]);
    expect((await call('GET', `/api/v1/attachments/filing/${ids.f}`)).body.rows).toHaveLength(1);
    expect((await call('POST', `/api/v1/tax/filings/${ids.f}/cancel`, { reason: '' })).status).toBe(400);
    expect((await call('POST', `/api/v1/tax/filings/${ids.f}/cancel`, { reason: 'คีย์ยอดผิด' })).status).toBe(200);
    expect((await call('POST', `/api/v1/attachments/filing/${ids.f}`, { name: 'x.pdf', mime: 'application/pdf', data: PDF })).status).toBe(400);
    expect((await call('PUT', `/api/v1/tax/filings/${ids.f}`, base)).status).toBe(400);
    const again = await call('POST', '/api/v1/tax/filings', { ...base, output_vat: '10.50' });
    expect(again.status).toBe(200);
    ids.f2 = again.body.id;
    const r = await call('GET', '/api/v1/tax/reconcile?from=2026-01&to=2026-01&branch=split&group=PP30');
    const out = r.body.rows.find((x: { unit: string }) => x.unit === 'PP30_OUT');
    expect([out.filed, out.register]).toEqual(['10.50', '10.50']);
    expect(out.notes).not.toContain('FILED_DIFF');
  });

  it('ข้ามลูกค้าไม่ได้: ลูกค้าอื่นเปิด/แก้/ยกเลิก/แนบไฟล์การยื่นของบริษัทนี้ไม่ได้ และไม่เห็นในรายงาน', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'TFB', name: 'ลูกค้า B', admin_username: 'tfb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('tfb.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'TFB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect([co.status, co.body?.error?.message]).toEqual([200, undefined]);
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    expect((await call('GET', `/api/v1/tax/filings/${ids.f2}`)).status).toBe(404);
    expect((await call('PUT', `/api/v1/tax/filings/${ids.f2}`, base)).status).toBe(404);
    expect((await call('POST', `/api/v1/tax/filings/${ids.f2}/cancel`, { reason: 'x' })).status).toBe(404);
    expect((await call('GET', `/api/v1/attachments/filing/${ids.f}`)).status).toBe(404);
    expect((await call('POST', `/api/v1/attachments/filing/${ids.f2}`, { name: 'x.pdf', mime: 'application/pdf', data: PDF })).status).toBe(404);
    const g = await call('GET', '/api/v1/tax/filings?year=2026');
    expect(g.body.rows.find((r: { month: string }) => r.month === '2026-01').cells.PP30.filings).toEqual([]);
    const rec = await call('GET', '/api/v1/tax/reconcile?from=2026-01&to=2026-01&branch=all');
    expect(rec.body.rows).toEqual([]);
    const still = await database.db.selectFrom('tax_filing').select('status').where('id', '=', ids.f2!).executeTakeFirstOrThrow();
    expect(still.status).toBe('A');
  });
});
