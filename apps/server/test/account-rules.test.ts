/**
 * แนวทางลงบัญชี + แนะนำบัญชีให้บิลที่ AI อ่าน (เจ้าของ 12/12/2569)
 * - สอนแนวทาง (เลขผู้เสียภาษี/ชื่อผู้ขาย/คำในรายการ) · สอนซ้ำ = เปลี่ยนบัญชี · บัญชีคุมไม่ได้ · ลบ + log
 * - แนะนำจากแนวทางก่อน แล้วจากประวัติใบสำคัญที่ลงจริง
 * - ข้ามลูกค้า (tenant) ไม่เห็นแนวทาง/ประวัติ และลบไม่ได้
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
async function call(method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); };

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

describe('แนวทางลงบัญชี + แนะนำบัญชี', () => {
  const ids: Record<string, string> = {};
  const hint = async (name: string | null, tax: string | null, lines: string[]) =>
    (await call('POST', '/api/v1/gl/account-hints', { bills: [{ supplier: { name, tax_id: tax }, lines }] })).body.bills[0] as Array<{ account_no: string; source: string; reason: string } | null>;

  it('สอนแนวทาง · สอนซ้ำเปลี่ยนบัญชี · บัญชีคุมไม่ได้ · แนะนำจากแนวทาง', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'AR1', name_th: 'บริษัท แนวทาง ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const exps = post.filter((x) => x.account_no.startsWith('5'));
    ids.exp1 = exps[0]!.id; ids.exp1no = exps[0]!.account_no; ids.exp2 = exps[1]!.id; ids.exp2no = exps[1]!.account_no; ids.exp3no = exps[2]!.account_no; ids.exp3 = exps[2]!.id;
    ids.cash = post.find((x) => x.account_no.startsWith('111'))!.id;
    ids.ctrl = accts.find((x) => x.is_control)!.id;

    expect((await hint('บริษัท ออฟฟิศเมท จำกัด', '0107561000013', ['ถ่าน AA']))).toEqual([null]);
    const t = await call('POST', '/api/v1/gl/account-rules', { match_type: 'T', match_text: '0-1075-61000-01-3', account_id: ids.exp1, note: 'ออฟฟิศเมท' });
    expect([t.status, t.body.updated, t.body.match_text]).toEqual([200, false, '0107561000013']);
    ids.ruleT = t.body.id;
    expect((await call('POST', '/api/v1/gl/account-rules', { match_type: 'T', match_text: '0107561000013', account_id: ids.exp2 })).body.updated).toBe(true);
    expect((await call('POST', '/api/v1/gl/account-rules', { match_type: 'T', match_text: '12345', account_id: ids.exp2 })).status).toBe(400);
    expect((await call('POST', '/api/v1/gl/account-rules', { match_type: 'K', match_text: 'ถ่าน', account_id: ids.ctrl })).status).toBe(400);
    expect((await call('POST', '/api/v1/gl/account-rules', { match_type: 'K', match_text: '  ถ่าน ', account_id: ids.exp3 })).status).toBe(200);
    const rows = (await call('GET', '/api/v1/gl/account-rules')).body.rows as Array<{ match_type: string; match_text: string; account_no: string }>;
    expect(rows.map((r) => [r.match_type, r.match_text, r.account_no])).toEqual([['K', 'ถ่าน', ids.exp3no], ['T', '0107561000013', ids.exp2no]]);
    const h = await hint('บริษัท ออฟฟิศเมท จำกัด', '0107561000013', ['ถ่าน AA 8 ก้อน', 'ซองเอกสาร A4']);
    expect(h.map((x) => [x?.account_no, x?.source])).toEqual([[ids.exp3no, 'rule'], [ids.exp2no, 'rule']]);
  });

  it('แนะนำจากประวัติใบสำคัญที่ลงจริง (ไม่นับบรรทัดเครดิต/ใบยกเลิก)', async () => {
    const books = (await call('GET', '/api/v1/gl/books')).body as Array<{ id: string; code: string }>;
    const b1 = books.find((b) => b.code === '01')!.id;
    const jv = async (description: string, lineDesc: string, acc: string) => {
      const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: b1, voucher_date: '2026-01-10', description, lines: [{ account_id: acc, debit: '100', description: lineDesc }, { account_id: ids.cash, credit: '100', description: lineDesc }] });
      expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
      return r.body.id as string;
    };
    await jv('ร้านเครื่องเขียนสยาม IV-1', 'ปากกาลูกลื่น น้ำเงิน', ids.exp1!);
    await jv('ร้านเครื่องเขียนสยาม IV-2', 'ปากกาลูกลื่น แดง', ids.exp1!);
    const gone = await jv('ร้านอื่น IV-9', 'ปากกาลูกลื่น ดำ', ids.exp3!);
    expect((await call('POST', `/api/v1/gl/journals/${gone}/cancel`, { reason: 'คีย์ผิด' })).status).toBe(200);
    const h = await hint('ร้านเครื่องเขียนสยาม', null, ['ปากกาลูกลื่น สีดำ', 'ค่าขนส่ง']);
    expect(h[0]).toMatchObject({ account_no: ids.exp1no, source: 'history' });
    expect(h[0]!.reason).toContain('กับผู้ขายนี้ 2 ครั้ง');
    expect(h[1]).toMatchObject({ account_no: ids.exp1no, reason: 'เคยลงกับผู้ขายนี้ที่บัญชีนี้ 2 ครั้ง' });
    expect(await hint('ร้านใหม่', null, ['ค่าซ่อมแอร์'])).toEqual([null]);
  });

  it('ลบแนวทาง + log', async () => {
    expect((await call('DELETE', `/api/v1/gl/account-rules/${ids.ruleT}`)).status).toBe(200);
    expect((await call('DELETE', `/api/v1/gl/account-rules/${ids.ruleT}`)).status).toBe(404);
    const log = await database.db.selectFrom('sys_activity_log').select(['action']).where('table_name', '=', 'gl_account_rule').execute();
    expect(log.map((l) => l.action).sort()).toEqual(['ADD', 'ADD', 'DELETE', 'EDIT']);
    ids.keep = (await call('GET', '/api/v1/gl/account-rules')).body.rows[0].id;
  });

  it('ข้ามลูกค้าไม่ได้: ไม่เห็นแนวทาง/ประวัติ และลบของบริษัทอื่นไม่ได้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'ARB', name: 'ลูกค้า B', admin_username: 'arb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('arb.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'ARB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    expect((await call('GET', '/api/v1/gl/account-rules')).body).toEqual({ rows: [] });
    expect(await hint('ร้านเครื่องเขียนสยาม', null, ['ถ่าน AA', 'ปากกาลูกลื่น สีดำ'])).toEqual([null, null]);
    expect((await call('DELETE', `/api/v1/gl/account-rules/${ids.keep}`)).status).toBe(404);
    // บัญชีของบริษัทอื่นใช้สอนไม่ได้
    expect((await call('POST', '/api/v1/gl/account-rules', { match_type: 'K', match_text: 'ถ่าน', account_id: ids.exp1 })).status).toBe(400);
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    expect((await call('GET', '/api/v1/gl/account-rules')).body.rows).toHaveLength(1);
  });
});
