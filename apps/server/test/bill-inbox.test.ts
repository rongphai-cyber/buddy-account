/**
 * กล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปบิลจากมือถือ … ใครก็ได้ที่ login … สะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชีโดย AI")
 * - หมวดตั้งต้นครั้งแรก (ไม่ใส่ซ้ำ) · ส่งรูป/PDF ตรวจชนิดและไบต์แรก · ผู้ใช้ดูอย่างเดียวก็ส่งได้ เห็น/ลบเฉพาะของตัวเอง
 * - ฝ่ายบัญชี: โฟลเดอร์ เดือน × หมวด · ไม่ใช้/กลับมารอ · นำเข้าใบสำคัญพร้อมบิล = ลงแล้ว + ไฟล์ย้ายไปไฟล์แนบ (ตรวจแฟ้ม = ไม่เปลี่ยน)
 * - ยกเลิกใบสำคัญ = บิลกลับมารอ ลงใหม่ได้ (ไฟล์ย้ายตาม) · ข้ามลูกค้าไม่ได้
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
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : r.body };
}
const as = async (u: string, p: string, company?: string) => {
  cookie = '';
  const r = await call('POST', '/api/v1/auth/login', { username: u, password: p });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  if (company) expect((await call('POST', '/api/v1/auth/select', { company_id: company })).status).toBe(200);
};
const file = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
// JPEG เล็ก ๆ (ไบต์แรก FF D8) — ระบบตรวจไบต์แรก ไม่ถอดรูป
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('bill-photo-'.repeat(40))]);
const jpg = (extra: Record<string, unknown> = {}) => ({ name: 'IMG_0001.jpg', mime: 'image/jpeg', data: JPG.toString('base64'), original_bytes: 3_000_000, month: '2026-12', ...extra });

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

describe('กล่องบิล', () => {
  const ids: Record<string, string> = {};
  let cats: Array<{ id: string; code: string; name_th: string }> = [];

  it('หมวดตั้งต้น + ส่งบิล (ตรวจชนิด/ไบต์แรก/ยอดเงิน) + บิลของฉัน + เปิดไฟล์', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'BXA', name: 'ลูกค้า กล่องบิล', admin_username: 'bxa.admin', admin_name: 'ผู้ดูแล A', admin_password: 'passA1234' })).status).toBe(200);
    ids.tenant = (await call('GET', '/api/v1/tenants')).body.find((t: { code: string }) => t.code === 'BXA').id;
    await as('bxa.admin', 'passA1234');
    ids.co = (await call('POST', '/api/v1/companies', { code: 'BX1', name_th: 'บริษัท กล่องบิล ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    cats = (await call('GET', '/api/v1/bill-inbox/categories')).body.rows;
    expect(cats.map((c) => c.name_th)).toEqual(['ค่าน้ำมัน', 'ค่ารับรอง', 'วัสดุสำนักงาน', 'น้ำ-ไฟ-เน็ต', 'ค่าเดินทาง', 'ซื้อสินค้า', 'อื่นๆ']);
    expect((await call('GET', '/api/v1/bill-inbox/categories')).body.rows).toHaveLength(7);
    const fuel = cats[0]!.id;

    expect((await call('POST', '/api/v1/bill-inbox', jpg({ mime: 'text/plain' }))).body.error.message).toMatch(/รูป \(JPG PNG WEBP\) หรือ PDF/);
    expect((await call('POST', '/api/v1/bill-inbox', jpg({ data: Buffer.from('<html>not a photo</html>').toString('base64') }))).body.error.message).toMatch(/ไม่ใช่ JPG จริง/);
    expect((await call('POST', '/api/v1/bill-inbox', jpg({ amount: '12,00' }))).status).toBe(400);
    expect((await call('POST', '/api/v1/bill-inbox', jpg({ category_id: '00000000-0000-4000-8000-000000000000' }))).status).toBe(404);
    const r = await call('POST', '/api/v1/bill-inbox', jpg({ category_id: fuel, amount: '1200.00', note: 'ปตท. บางนา' }));
    expect([r.status, r.body.error?.message]).toEqual([200, undefined]);
    ids.b1 = r.body.id;
    // PDF ข้อความบีบอัดได้ → เก็บแบบ gzip เปิดแล้วได้ไฟล์เดิม
    const pdf = Buffer.from(`%PDF-1.4\n${'ใบเสร็จรับเงิน 1 รายการ\n'.repeat(80)}%%EOF`);
    ids.b2 = (await call('POST', '/api/v1/bill-inbox', { name: 'ค่าไฟ.pdf', mime: 'application/pdf', data: pdf.toString('base64'), month: '2026-12', category_id: cats[3]!.id })).body.id;
    expect((await database.db.selectFrom('gl_bill_inbox').select('encoding').where('id', '=', ids.b2!).executeTakeFirstOrThrow()).encoding).toBe('gzip');
    const mine = (await call('GET', '/api/v1/bill-inbox/mine?month=2026-12')).body.rows as Array<{ id: string; status: string; category: string; amount: string | null }>;
    expect(mine.map((x) => [x.id, x.status, x.category])).toEqual([[ids.b2, 'W', 'น้ำ-ไฟ-เน็ต'], [ids.b1, 'W', 'ค่าน้ำมัน']]);
    expect(mine.find((x) => x.id === ids.b1)!.amount).toBe('1200.00');
    const f = await file(`/api/v1/bill-inbox/${ids.b1}/file`);
    expect([f.statusCode, f.headers['content-type']]).toEqual([200, 'image/jpeg']);
    expect(f.rawPayload.equals(JPG)).toBe(true);
    expect((await file(`/api/v1/bill-inbox/${ids.b2}/file`)).rawPayload.equals(pdf)).toBe(true);
  });

  it('ผู้ใช้ดูอย่างเดียว: ส่งบิลได้ · บิลของฉัน/ลบ เฉพาะของตัวเอง · จัดการบิล/หมวดไม่ได้', async () => {
    await as('admin', 'secret123');
    const v = await call('POST', `/api/v1/tenants/${ids.tenant}/viewers`, { username: 'bxa.view', display_name: 'พนักงานขาย ถ่ายบิล', password: 'View-Bill-99' });
    expect([v.status, v.body.error?.message]).toEqual([200, undefined]);
    await as('bxa.view', 'View-Bill-99', ids.co);
    const mine = await call('POST', '/api/v1/bill-inbox', jpg({ name: 'ทางด่วน.jpg', category_id: cats[4]!.id }));
    expect([mine.status, mine.body.error?.message]).toEqual([200, undefined]);
    ids.v1 = mine.body.id;
    expect((await call('GET', '/api/v1/bill-inbox/mine?month=2026-12')).body.rows.map((x: { id: string }) => x.id)).toEqual([ids.v1]);
    // ผู้ใช้ดูอย่างเดียวอ่านสมุดรายวันได้ (ดูโฟลเดอร์/เปิดบิลได้) แต่จัดการบิลไม่ได้
    expect((await call('GET', '/api/v1/bill-inbox/summary?month=2026-12')).status).toBe(200);
    expect((await call('PUT', `/api/v1/bill-inbox/${ids.b1}`, { status: 'X' })).status).toBe(403);
    expect((await call('POST', '/api/v1/bill-inbox/categories', { name_th: 'หมวดใหม่' })).status).toBe(403);
    expect((await call('DELETE', `/api/v1/bill-inbox/${ids.b1}`)).body.error.message).toMatch(/ลบได้เฉพาะบิลที่คุณส่งเอง/);
    expect((await file(`/api/v1/bill-inbox/${ids.v1}/file`)).statusCode).toBe(200);
    ids.v2 = (await call('POST', '/api/v1/bill-inbox', jpg({ name: 'ส่งผิด.jpg' }))).body.id;
    expect((await call('DELETE', `/api/v1/bill-inbox/${ids.v2}`)).status).toBe(200);
    expect((await call('DELETE', `/api/v1/bill-inbox/${ids.v2}`)).status).toBe(404);
  });

  it('ฝ่ายบัญชี: โฟลเดอร์ เดือน × หมวด · ไม่ใช้ / กลับมารอ · ย้ายหมวด · หมวดที่มีบิลรอลบไม่ได้', async () => {
    await as('bxa.admin', 'passA1234', ids.co);
    const sum = async () => (await call('GET', '/api/v1/bill-inbox/summary?month=2026-12')).body as { counts: Array<{ category_id: string | null; status: string; n: number }>; pending: Array<{ m: string; n: number }> };
    let s = await sum();
    expect(s.pending).toEqual([{ m: '2026-12', n: 3 }]);
    expect(s.counts.find((c) => c.category_id === cats[0]!.id)).toMatchObject({ status: 'W', n: 1 });
    const all = (await call('GET', '/api/v1/bill-inbox?month=2026-12')).body.rows as Array<{ id: string; created_by_name: string }>;
    expect(all.map((x) => x.id).sort()).toEqual([ids.b1, ids.b2, ids.v1].sort());
    expect(all.find((x) => x.id === ids.v1)!.created_by_name).toBe('พนักงานขาย ถ่ายบิล');
    expect((await call('GET', `/api/v1/bill-inbox?month=2026-12&category_id=${cats[0]!.id}`)).body.rows.map((x: { id: string }) => x.id)).toEqual([ids.b1]);
    expect((await file(`/api/v1/bill-inbox/${ids.v1}/file`)).statusCode).toBe(200);   // ฝ่ายบัญชีเปิดบิลของทุกคนได้
    expect((await call('PUT', `/api/v1/bill-inbox/${ids.v1}`, { status: 'X' })).status).toBe(200);
    s = await sum();
    expect(s.counts.find((c) => c.category_id === cats[4]!.id)).toMatchObject({ status: 'X', n: 1 });
    expect((await call('GET', '/api/v1/bill-inbox?month=2026-12&status=X')).body.rows.map((x: { id: string }) => x.id)).toEqual([ids.v1]);
    expect((await call('PUT', `/api/v1/bill-inbox/${ids.v1}`, { status: 'W', category_id: cats[1]!.id, month: '2026-11' })).status).toBe(200);
    expect((await sum()).pending).toEqual([{ m: '2026-11', n: 1 }, { m: '2026-12', n: 2 }]);
    expect((await call('DELETE', `/api/v1/bill-inbox/categories/${cats[1]!.id}`)).body.error.message).toMatch(/ยังมีบิลรอลงบัญชี 1 ใบ/);
    const add = await call('POST', '/api/v1/bill-inbox/categories', { name_th: 'ค่าซ่อมรถ', icon: '🔧' });
    expect(add.body.code).toBe('C07');
    expect((await call('POST', '/api/v1/bill-inbox/categories', { code: 'c07', name_th: 'ซ้ำ' })).status).toBe(409);
    expect((await call('DELETE', `/api/v1/bill-inbox/categories/${add.body.id}`)).status).toBe(200);
    // ลบหมวดหมดแล้วก็ไม่ใส่หมวดตั้งต้นซ้ำ (นับรวมที่ลบแล้ว)
    expect((await call('GET', '/api/v1/bill-inbox/categories')).body.rows).toHaveLength(7);
  });

  it('นำเข้าใบสำคัญพร้อมบิล: ตรวจแฟ้มไม่เปลี่ยน · บันทึก = ลงแล้ว + ไฟล์ย้ายไปไฟล์แนบ · ยกเลิกใบ = กลับมารอ ลงใหม่ได้', async () => {
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const cash = post.find((x) => x.account_no.startsWith('111'))!.account_no, exp = post.find((x) => x.account_no.startsWith('5'))!.account_no;
    const bk = (await call('GET', '/api/v1/gl/books')).body.find((b: { code: string }) => b.code === '01') as { code: string; prefix: string | null };
    const B = bk.prefix?.trim() || bk.code;
    const csv = (ref: string) => Buffer.from([['สมุด', 'เลขที่กลุ่ม', 'วันที่', 'อ้างอิง', 'คำอธิบาย', 'เลขที่บัญชี', 'คำอธิบายรายการ', 'แผนก', 'Job', 'เดบิต', 'เครดิต'],
      [B, '1', '12/12/2569', ref, 'ค่าน้ำมัน ปตท.', exp, '', '', '', '1200', ''], [B, '1', '12/12/2569', '', '', cash, '', '', '', '', '1200']].map((r) => r.join(',')).join('\n')).toString('base64');
    const imp = (commit: boolean, ref: string) => call('POST', '/api/v1/gl/journal-import', { file_name: 'ai-journal.csv', data: csv(ref), commit, inbox: { 1: ids.b1 } });
    const chk = await imp(false, 'BILL-1');
    expect([chk.body.ok, chk.body.errors]).toEqual([true, []]);
    const row = () => database.db.selectFrom('gl_bill_inbox').select(['status', 'journal_id', 'attachment_id', 'data', 'storage_key']).where('id', '=', ids.b1!).executeTakeFirstOrThrow();
    expect(await row()).toMatchObject({ status: 'W', journal_id: null, attachment_id: null });
    const done = await imp(true, 'BILL-1');
    expect([done.body.ok, done.body.import_count]).toEqual([true, 1]);
    const r1 = await row();
    expect(r1).toMatchObject({ status: 'P', data: '', storage_key: null });
    ids.j1 = r1.journal_id!;
    const att = (await call('GET', `/api/v1/attachments/journal/${ids.j1}`)).body;
    expect(att.rows.map((x: { name: string }) => x.name)).toEqual(['IMG_0001.jpg']);
    expect((await file(`/api/v1/attachments/journal/${ids.j1}/${att.rows[0].id}`)).rawPayload.equals(JPG)).toBe(true);
    expect((await file(`/api/v1/bill-inbox/${ids.b1}/file`)).rawPayload.equals(JPG)).toBe(true);   // ยังเปิดจากกล่องบิลได้ (อ่านจากไฟล์แนบ)
    const list = (await call('GET', '/api/v1/bill-inbox?month=2026-12')).body.rows.find((x: { id: string }) => x.id === ids.b1);
    expect([list.status, list.voucher_no]).toEqual(['P', done.body.vouchers[0].voucher_no]);
    expect((await call('PUT', `/api/v1/bill-inbox/${ids.b1}`, { status: 'X' })).body.error.message).toMatch(/ลงบัญชีในใบสำคัญแล้ว/);
    // ยกเลิกใบสำคัญ → บิลกลับมารอลงบัญชี → ลงใหม่ ไฟล์ย้ายจากใบเดิมมาใบใหม่
    expect((await call('POST', `/api/v1/gl/journals/${ids.j1}/cancel`, { reason: 'ลงผิดบัญชี' })).status).toBe(200);
    expect((await call('GET', '/api/v1/bill-inbox?month=2026-12&status=W')).body.rows.map((x: { id: string }) => x.id)).toContain(ids.b1);
    const again = await imp(true, 'BILL-2');
    expect([again.body.ok, again.body.import_count]).toEqual([true, 1]);
    const r2 = await row();
    expect(r2.status).toBe('P');
    expect(r2.journal_id).not.toBe(ids.j1);
    expect((await call('GET', `/api/v1/attachments/journal/${r2.journal_id}`)).body.rows).toHaveLength(1);
    expect((await call('GET', `/api/v1/attachments/journal/${ids.j1}`)).body.rows).toHaveLength(0);
    expect((await file(`/api/v1/bill-inbox/${ids.b1}/file`)).rawPayload.equals(JPG)).toBe(true);
    // บิลที่ลงแล้วซ้ำในแฟ้มอื่น = ข้าม (ไม่ย้ายไฟล์ซ้ำ ไม่ล้มการนำเข้า)
    expect((await imp(true, 'BILL-3')).body.ok).toBe(true);
    expect((await row()).journal_id).toBe(r2.journal_id);
    const log = await database.db.selectFrom('sys_activity_log').select('action').where('table_name', '=', 'gl_bill_inbox').execute();
    expect(log.filter((l) => l.action === 'BILL_POST')).toHaveLength(2);
    expect(log.filter((l) => l.action === 'BILL_IN').length).toBeGreaterThanOrEqual(4);
  });

  it('ข้ามลูกค้าไม่ได้: ไม่เห็นบิล/โฟลเดอร์ เปิดไฟล์ แก้ ลบ ไม่ได้ · นำเข้าผูกบิลของลูกค้าอื่นไม่ได้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'BXB', name: 'ลูกค้า B', admin_username: 'bxb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('bxb.admin', 'passB1234');
    const co = (await call('POST', '/api/v1/companies', { code: 'BXB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co })).status).toBe(200);
    expect((await call('GET', '/api/v1/bill-inbox?month=2026-12')).body.rows).toEqual([]);
    expect((await call('GET', '/api/v1/bill-inbox/mine?month=2026-12')).body.rows).toEqual([]);
    expect((await file(`/api/v1/bill-inbox/${ids.b2}/file`)).statusCode).toBe(404);
    expect((await call('PUT', `/api/v1/bill-inbox/${ids.b2}`, { status: 'X' })).status).toBe(404);
    expect((await call('DELETE', `/api/v1/bill-inbox/${ids.b2}`)).status).toBe(404);
    expect((await call('PUT', `/api/v1/bill-inbox/categories/${cats[0]!.id}`, { name_th: 'แฮ็ก' })).status).toBe(404);
    expect((await call('POST', '/api/v1/bill-inbox', jpg({ category_id: cats[0]!.id }))).status).toBe(404);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const data = Buffer.from([['สมุด', 'เลขที่กลุ่ม', 'วันที่', 'อ้างอิง', 'คำอธิบาย', 'เลขที่บัญชี', 'คำอธิบายรายการ', 'แผนก', 'Job', 'เดบิต', 'เครดิต'],
      ['00', '1', '12/12/2569', 'X-1', 'ลองผูกบิลคนอื่น', post.find((x) => x.account_no.startsWith('5'))!.account_no, '', '', '', '10', ''], ['00', '1', '12/12/2569', '', '', post.find((x) => x.account_no.startsWith('111'))!.account_no, '', '', '', '', '10']].map((r) => r.join(',')).join('\n')).toString('base64');
    expect((await call('POST', '/api/v1/gl/journal-import', { file_name: 'x.csv', data, commit: true, inbox: { 1: ids.b2 } })).body.ok).toBe(true);
    expect((await database.db.selectFrom('gl_bill_inbox').select('status').where('id', '=', ids.b2!).executeTakeFirstOrThrow()).status).toBe('W');
    await as('bxa.admin', 'passA1234', ids.co);
    expect((await call('GET', '/api/v1/bill-inbox?month=2026-12&status=W')).body.rows.map((x: { id: string }) => x.id)).toEqual([ids.b2]);
  });
});
