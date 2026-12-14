/**
 * หน้าต่างกรอกทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569)
 * - บันทึกที่เดบิตบัญชีย่อยใต้ FIXED_ASSET (1410-00) → header x-fa-register · ค่าเสื่อมราคาสะสม (1420-xx) / ค่าใช้จ่าย ไม่ขึ้น
 * - ทั้งสมุดรายวันและเอกสาร (จ่ายเงินสดย่อย → postDocument) · ปิดได้ที่ค่าเริ่มต้นระบบ
 * - ไม่กรอก (Esc) = ไม่มีอะไรเกิด รอลงทะเบียนภายหลัง · ลงทะเบียนผูกใบสำคัญ แบ่งยอดได้ · ครบแล้วไม่ถามซ้ำ
 * - ข้ามบริษัท/ข้ามลูกค้าไม่เห็นรายการ และผูกใบสำคัญของบริษัทอื่นไม่ได้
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
type Res = { status: number; body: any; fa: string | null };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  const fa = r.headers['x-fa-register'];
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, fa: typeof fa === 'string' ? fa : null };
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

describe('หน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสาร', () => {
  const ids: Record<string, string> = {};
  const acc: Record<string, string> = {};
  const jv = async (lines: Array<{ account_id: string; debit?: string; credit?: string; description?: string }>, description = 'ซื้อทรัพย์สิน') => {
    const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: ids.book, voucher_date: '2026-03-10', description, lines });
    expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
    return r;
  };
  const lines = async (q: string) => (await call('GET', `/api/v1/fa/register-lines${q}`)).body as { lines: Array<{ journal_id: string; account_no: string; amount: string; registered: string; remaining: string; group_id: string | null; description: string | null }>; next_code: string };

  it('ค่าเริ่มต้น: บริษัทใหม่จากผังตัวอย่างได้บัญชี FIXED_ASSET = 1410-00 (บัญชีคุม) · บทบาทอื่นยังห้ามบัญชีคุม', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'FA1', name_th: 'บริษัท ทรัพย์สิน ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean }>;
    for (const no of ['1410-00', '1410-04', '1410-06', '1410-08', '1420-06', '1111-00']) acc[no] = accts.find((a) => a.account_no === no)!.id;
    acc.exp = accts.find((a) => a.account_no.startsWith('5') && !a.is_control)!.id;
    const link = (await call('GET', '/api/v1/gl/link')).body as { defaults: Array<{ role: string; account_no: string }>; routes: unknown[]; link_gl: boolean };
    expect(link.defaults.find((x) => x.role === 'FIXED_ASSET')?.account_no).toBe('1410-00');
    // เปลี่ยนเป็นบัญชีคุมอื่นได้ (บทบาทนี้เท่านั้น) แล้วตั้งกลับ
    expect((await call('PUT', '/api/v1/gl/link', { link_gl: true, routes: [], defaults: [{ role: 'FIXED_ASSET', account_id: acc['1410-00'] }] })).status).toBe(200);
    expect((await call('PUT', '/api/v1/gl/link', { link_gl: true, routes: [], defaults: [{ role: 'CASH', account_id: acc['1410-00'] }] })).body.error.message).toMatch(/บัญชีคุม/);
    ids.book = ((await call('GET', '/api/v1/gl/books')).body as Array<{ id: string; code: string }>).find((b) => b.code === '00')!.id;
  });

  it('บันทึกสมุดรายวันที่เดบิตบัญชีย่อยใต้ 1410-00 → ส่งสัญญาณ · ค่าเสื่อมสะสม/ค่าใช้จ่าย ไม่ส่ง', async () => {
    const r = await jv([{ account_id: acc['1410-06']!, debit: '30000', description: 'คอมพิวเตอร์ 3 เครื่อง' }, { account_id: acc['1410-04']!, debit: '12000', description: 'โต๊ะประชุม' }, { account_id: acc['1111-00']!, credit: '42000' }]);
    ids.j1 = r.body.id;
    expect(r.fa).toBe(ids.j1);
    expect((await jv([{ account_id: acc['1420-06']!, debit: '500' }, { account_id: acc['1111-00']!, credit: '500' }], 'ตัดค่าเสื่อมสะสม')).fa).toBeNull();
    expect((await jv([{ account_id: acc.exp!, debit: '700' }, { account_id: acc['1111-00']!, credit: '700' }], 'ค่าใช้จ่าย')).fa).toBeNull();
    const l = await lines(`?journals=${ids.j1}`);
    expect(l.lines.map((x) => [x.account_no, x.amount, x.remaining, x.description])).toEqual([['1410-06', '30000.00', '30000.00', 'คอมพิวเตอร์ 3 เครื่อง'], ['1410-04', '12000.00', '12000.00', 'โต๊ะประชุม']]);
    expect(l.next_code).toBe('');
  });

  it('ไม่กรอก (Esc) = ไม่มีทรัพย์สินเกิดขึ้น · รายการค้างอยู่ในรอลงทะเบียน', async () => {
    expect((await call('GET', '/api/v1/fa/assets?status=all')).body).toEqual([]);
    expect((await lines('')).lines.map((x) => x.journal_id)).toEqual([ids.j1, ids.j1]);
  });

  it('ลงทะเบียนผูกใบสำคัญ: แบ่งยอดได้ · รหัสถัดไป · ครบแล้วไม่ส่งสัญญาณซ้ำตอนแก้ใบสำคัญ · log', async () => {
    ids.g = (await call('POST', '/api/v1/asset-account-groups', { code: 'COM', name_th: 'คอมพิวเตอร์', asset_account_id: acc['1410-06'], depr_expense_account_id: acc.exp, accum_depr_account_id: acc['1420-06'] })).body.id;
    expect((await lines(`?journals=${ids.j1}`)).lines[0]!.group_id).toBe(ids.g);
    const base = { name_th: 'คอมพิวเตอร์', account_group_id: ids.g, purchase_date: '2026-03-10', start_date: '2026-03-10', cost: '10000', salvage_value: '1', method: '1', useful_life_years: 3, source_journal_id: ids.j1 };
    const a1 = await call('POST', '/api/v1/fa/assets', { ...base, code: 'PC-0001' });
    expect([a1.status, a1.body?.error?.message]).toEqual([200, undefined]);
    let l = await lines(`?journals=${ids.j1}`);
    expect(l.lines.map((x) => [x.account_no, x.registered, x.remaining])).toEqual([['1410-06', '10000.00', '20000.00'], ['1410-04', '0.00', '12000.00']]);
    expect(l.next_code).toBe('PC-0002');
    expect((await call('GET', `/api/v1/fa/assets/${a1.body.id}`)).body).toMatchObject({ source_journal_id: ids.j1 });
    // ทรัพย์สินกลุ่มอื่นของใบเดียวกัน → ไปบรรทัดที่ยังมียอด
    await call('POST', '/api/v1/fa/assets', { ...base, code: 'PC-0002', cost: '20000' });
    await call('POST', '/api/v1/fa/assets', { ...base, code: 'TB-0001', name_th: 'โต๊ะประชุม', cost: '12000' });
    expect((await lines(`?journals=${ids.j1}`)).lines).toEqual([]);
    expect((await lines(`?journals=${ids.j1}&all=1`)).lines.map((x) => x.remaining)).toEqual(['0.00', '0.00']);
    const j = (await call('GET', `/api/v1/gl/journals/${ids.j1}`)).body;
    const again = await call('PUT', `/api/v1/gl/journals/${ids.j1}`, { journal_book_id: ids.book, voucher_date: '2026-03-10', description: 'ซื้อทรัพย์สิน (แก้)', lines: j.lines.map((x: Record<string, unknown>) => ({ account_id: x.account_id, debit: x.debit, credit: x.credit, description: x.description })) });
    expect([again.status, again.fa]).toEqual([200, null]);
    const log = await database.db.selectFrom('sys_activity_log').select(['detail']).where('table_name', '=', 'fa_asset').where('action', '=', 'ADD').execute();
    expect(log.filter((x) => JSON.stringify(x.detail).includes(ids.j1!))).toHaveLength(3);
  });

  it('เอกสาร (จ่ายเงินสดย่อย → ลงบัญชีพร้อมเอกสาร) ก็ส่งสัญญาณ · ปิดที่ค่าเริ่มต้นระบบได้', async () => {
    const dpType = (await call('GET', '/api/v1/trade-defaults/DP')).body.types[0].id as string;
    const dp = await call('POST', '/api/v1/petty-payments', { doc_type_id: dpType, doc_date: '2026-03-12', remark: 'ซื้อสว่านไฟฟ้า', lines: [{ account_id: acc['1410-08'], description: 'สว่านไฟฟ้า', amount: 3500 }] });
    expect([dp.status, dp.body?.error?.message]).toEqual([200, undefined]);
    expect(dp.fa).toBeTruthy();
    const l = await lines(`?journals=${dp.fa}`);
    expect(l.lines.map((x) => [x.account_no, x.amount])).toEqual([['1410-08', '3500.00']]);
    expect((await call('PUT', '/api/v1/settings', { values: { 'fa.prompt_register': false } })).status).toBe(200);
    expect((await jv([{ account_id: acc['1410-06']!, debit: '900' }, { account_id: acc['1111-00']!, credit: '900' }])).fa).toBeNull();
    expect((await call('PUT', '/api/v1/settings', { values: { 'fa.prompt_register': true } })).status).toBe(200);
    expect((await jv([{ account_id: acc['1410-06']!, debit: '800' }, { account_id: acc['1111-00']!, credit: '800' }])).fa).toBeTruthy();
    // การบันทึกที่ล้มไม่ส่งสัญญาณ
    const bad = await call('POST', '/api/v1/gl/journals', { journal_book_id: ids.book, voucher_date: '2026-03-10', lines: [{ account_id: acc['1410-06'], debit: '10' }, { account_id: acc['1111-00'], credit: '9' }] });
    expect([bad.status, bad.fa]).toEqual([400, null]);
  });

  it('รูปแบบรหัสทรัพย์สิน: เรียนจากรหัสที่มี · ค่าตั้งต้นกำหนดรูปแบบ = รหัสใหม่ต้องตรง และรหัสถัดไปออกตามรูปแบบ (เจ้าของ 15/12/2569)', async () => {
    const info = (await call('GET', '/api/v1/fa/asset-code')).body;
    expect(info.code_format).toMatchObject({ pattern: '!!-9999', source: 'codes' });
    expect(info.next_code).toMatch(/^[A-Z]{2}-\d{4}$/);
    expect((await call('PUT', '/api/v1/settings', { values: { 'fa.asset_code_mask': 'F-99-999' } })).status).toBe(200);
    const m = (await call('GET', '/api/v1/fa/asset-code')).body;
    expect(m).toEqual({ next_code: 'F-99-001', code_format: { pattern: 'F-99-999', example: 'F-99-001', source: 'setting' } });
    const base = { name_th: 'เครื่องพิมพ์', account_group_id: ids.g, purchase_date: '2026-03-10', start_date: '2026-03-10', cost: '100', salvage_value: '1', method: '1', useful_life_years: 3 };
    const bad = await call('POST', '/api/v1/fa/assets', { ...base, code: 'PC-0009' });
    expect([bad.status, bad.body.error.message]).toEqual([400, expect.stringMatching(/ไม่ตรงรูปแบบ F-99-999/)]);
    expect((await call('POST', '/api/v1/fa/assets', { ...base, code: 'F-69-001' })).status).toBe(200);
    expect((await call('GET', '/api/v1/fa/asset-code')).body.next_code).toBe('F-69-002');
    expect((await call('PUT', '/api/v1/settings', { values: { 'fa.asset_code_mask': '!!!!!!!!!!!!!!' } })).status).toBe(200);
  });

  it('ไม่มีสิทธิ์ "คิดค่าเสื่อม-ลงบัญชี" เพิ่ม: บันทึกทะเบียนได้แต่ไม่ลงค่าเสื่อม · ลบทรัพย์สินที่ลงค่าเสื่อมแล้วไม่ได้ (allowedFor(...).allowed)', async () => {
    const u = await call('POST', '/api/v1/users', { username: 'fa.clerk', display_name: 'พนักงานทะเบียนทรัพย์สิน', password: 'faClerk1234', approval_level: 8, companies: [ids.co] });
    expect([u.status, u.body?.error?.message]).toEqual([200, undefined]);
    const menu = await database.db.selectFrom('sys_menu').select('id').where('code', '=', 'FA.DEPR').where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    await database.db.insertInto('sys_permission').values({ company_id: ids.co!, subject_type: 'U', subject_id: u.body.id, menu_id: menu.id, can_read: 'Y', can_add: 'N', can_edit: 'N', can_cancel: 'N', can_delete: 'N', can_print: 'Y', can_approve: 'N' } as never).execute();
    const pc1 = ((await call('GET', '/api/v1/fa/assets?status=all')).body as Array<{ id: string; code: string }>).find((x) => x.code === 'PC-0001')!.id;
    const deps = await database.db.selectFrom('fa_depreciation').select('id').where('asset_id', '=', pc1).execute();
    expect(deps.length).toBeGreaterThan(0);
    await as('fa.clerk', 'faClerk1234');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const r = await call('POST', '/api/v1/fa/assets', { code: 'PC-0101', name_th: 'จอภาพ', account_group_id: ids.g, purchase_date: '2026-03-10', start_date: '2026-03-10', cost: '5000', salvage_value: '1', method: '1', useful_life_years: 3 });
    expect([r.status, r.body.depreciation?.error, r.body.depreciation?.periods]).toEqual([200, expect.stringMatching(/ไม่มีสิทธิ์ "คิดค่าเสื่อม-ลงบัญชี"/), []]);
    const del = await call('DELETE', `/api/v1/fa/assets/${pc1}`);
    expect([del.status, del.body.error?.message]).toEqual([400, expect.stringMatching(/ต้องมีสิทธิ์ "คิดค่าเสื่อม-ลงบัญชี" จึงลบได้/)]);
    expect((await call('GET', `/api/v1/fa/assets/${pc1}`)).status).toBe(200);
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
  });

  it('ข้ามบริษัท/ข้ามลูกค้าไม่ได้: ไม่เห็นรายการ และผูกใบสำคัญของบริษัทอื่นไม่ได้', async () => {
    const co2 = (await call('POST', '/api/v1/companies', { code: 'FA2', name_th: 'บริษัท สอง จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co2 })).status).toBe(200);
    expect((await lines(`?journals=${ids.j1}&all=1`)).lines).toEqual([]);
    expect((await lines('')).lines).toEqual([]);
    const g2 = (await call('GET', '/api/v1/asset-account-groups')).body as unknown[];
    expect(g2).toEqual([]);
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'FAB', name: 'ลูกค้า B', admin_username: 'fab.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('fab.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'FAB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    expect((await lines(`?journals=${ids.j1}&all=1`)).lines).toEqual([]);
    expect((await lines('')).lines).toEqual([]);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean }>;
    const gB = (await call('POST', '/api/v1/asset-account-groups', { code: 'COM', name_th: 'คอมพิวเตอร์', asset_account_id: accts.find((a) => a.account_no === '1410-06')!.id,
      depr_expense_account_id: accts.find((a) => a.account_no.startsWith('5') && !a.is_control)!.id, accum_depr_account_id: accts.find((a) => a.account_no === '1420-06')!.id })).body.id;
    expect(gB).toBeTruthy();
    const r = await call('POST', '/api/v1/fa/assets', { code: 'X-1', name_th: 'x', account_group_id: gB, purchase_date: '2026-03-10', start_date: '2026-03-10', cost: '100', salvage_value: '1', method: '1', useful_life_years: 3, source_journal_id: ids.j1 });
    expect([r.status, r.body.error?.message]).toEqual([400, expect.stringMatching(/ไม่พบใบสำคัญ/)]);
    expect((await call('GET', '/api/v1/fa/assets?status=all')).body).toEqual([]);
  });
});
