/**
 * ช่องคำอธิบายของสมุดรายวัน (เจ้าของ 10/12/2569 ครั้งที่ 2)
 * - คำอธิบายของใบที่บันทึกล่าสุดในเล่มนี้ (แสดงสีเทา) · ใบที่ลบแล้ว/ใบจากเอกสารไม่นับ
 * - คำอธิบายมาตรฐานต่อหน้าจอ: เพิ่ม ซ้ำไม่ได้ ลบ (บันทึก log) · ข้ามลูกค้า (tenant) ไม่เห็น/ลบไม่ได้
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

describe('ช่องคำอธิบาย: คำล่าสุด + คำอธิบายมาตรฐาน', () => {
  const ids: Record<string, string> = {};
  it('คำอธิบายของใบล่าสุดในเล่มนี้ (ไม่นับใบที่ลบ)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'JD1', name_th: 'บริษัท คำอธิบาย ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const cash = post.find((x) => x.account_no.startsWith('111'))!.id;
    const exp = post.find((x) => x.account_no.startsWith('5'))!.id;
    const books = (await call('GET', '/api/v1/gl/books')).body as Array<{ id: string; code: string }>;
    ids.b0 = books.find((b) => b.code === '00')!.id; ids.b1 = books.find((b) => b.code === '01')!.id;
    const jv = async (book: string, date: string, description: string) => {
      const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, description, lines: [{ account_id: exp, debit: '10' }, { account_id: cash, credit: '10' }] });
      expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
      return r.body.id as string;
    };
    expect((await call('GET', `/api/v1/gl/journal-last-description?book=${ids.b1}`)).body).toEqual({ text: null });
    await jv(ids.b1, '2026-01-20', 'ค่าไฟฟ้า ม.ค.');
    await jv(ids.b1, '2026-01-06', 'น้ำดื่ม-TEST');   // บันทึกทีหลัง (วันที่ย้อนหลังได้) = ล่าสุด
    await jv(ids.b0, '2026-01-07', 'ปรับปรุงสิ้นเดือน');
    ids.gone = await jv(ids.b1, '2026-01-08', 'ใบที่ยกเลิกแล้วลบ');
    expect((await call('POST', `/api/v1/gl/journals/${ids.gone}/cancel`, { reason: 'คีย์ผิด' })).status).toBe(200);
    await database.db.updateTable('gl_journal').set({ deleted_at: new Date() } as never).where('id', '=', ids.gone!).execute();
    expect((await call('GET', `/api/v1/gl/journal-last-description?book=${ids.b1}`)).body).toEqual({ text: 'น้ำดื่ม-TEST' });
    expect((await call('GET', `/api/v1/gl/journal-last-description?book=${ids.b0}`)).body).toEqual({ text: 'ปรับปรุงสิ้นเดือน' });
  });

  it('คำอธิบายมาตรฐาน: ไม่กำหนด = ไม่มีรายการ · เพิ่ม · ซ้ำไม่ได้ · แยกหน้าจอ · ลบ + log', async () => {
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body).toEqual({ rows: [] });
    const add = await call('POST', '/api/v1/std-texts', { screen: 'GL.JNL.01', text: '  ค่าน้ำดื่มประจำเดือน  ' });
    expect(add.status).toBe(200);
    ids.std = add.body.id;
    expect((await call('POST', '/api/v1/std-texts', { screen: 'GL.JNL.01', text: 'ค่าน้ำดื่มประจำเดือน' })).status).toBe(409);
    expect((await call('POST', '/api/v1/std-texts', { screen: 'GL.JNL.01', text: ' ' })).status).toBe(400);
    expect((await call('POST', '/api/v1/std-texts', { screen: 'GL.JNL.01', text: 'ค่าโทรศัพท์' })).status).toBe(200);
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body.rows.map((r: { text: string }) => r.text)).toEqual(['ค่าน้ำดื่มประจำเดือน', 'ค่าโทรศัพท์']);
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.00')).body).toEqual({ rows: [] });
    expect((await call('DELETE', `/api/v1/std-texts/${ids.std}`)).status).toBe(200);
    expect((await call('DELETE', `/api/v1/std-texts/${ids.std}`)).status).toBe(404);
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body.rows.map((r: { text: string }) => r.text)).toEqual(['ค่าโทรศัพท์']);
    // ลบแล้วเพิ่มคำเดิมได้อีก
    expect((await call('POST', '/api/v1/std-texts', { screen: 'GL.JNL.01', text: 'ค่าน้ำดื่มประจำเดือน' })).status).toBe(200);
    const log = await database.db.selectFrom('sys_activity_log').select(['action']).where('table_name', '=', 'md_std_text').execute();
    expect(log.map((l) => l.action).sort()).toEqual(['ADD', 'ADD', 'ADD', 'DELETE']);
    ids.keep = (await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body.rows[0].id;
  });

  it('ข้ามลูกค้าไม่ได้: ไม่เห็นคำอธิบาย/คำล่าสุด และลบของบริษัทอื่นไม่ได้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'JDB', name: 'ลูกค้า B', admin_username: 'jdb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('jdb.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'JDB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body).toEqual({ rows: [] });
    expect((await call('GET', `/api/v1/gl/journal-last-description?book=${ids.b1}`)).body).toEqual({ text: null });
    expect((await call('DELETE', `/api/v1/std-texts/${ids.keep}`)).status).toBe(404);
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    expect((await call('GET', '/api/v1/std-texts?screen=GL.JNL.01')).body.rows).toHaveLength(2);
  });
});
