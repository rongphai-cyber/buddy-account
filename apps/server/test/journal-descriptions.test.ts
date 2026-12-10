/**
 * คำอธิบายที่เคยคีย์ในใบสำคัญ — ช่องคำอธิบายแนะนำให้เลือก (เจ้าของ 10/12/2569)
 * - เฉพาะใบที่คีย์เอง · ไม่ซ้ำ · สมุดเล่มเดียวกันก่อน · ใบที่ลบแล้วไม่นับ · ข้ามลูกค้า (tenant) ไม่เห็น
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
async function call(method: 'GET' | 'POST', url: string, body?: unknown): Promise<Res> {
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

describe('คำอธิบายที่เคยคีย์ในใบสำคัญ', () => {
  const ids: Record<string, string> = {};
  it('สมุดเดียวกันก่อน ไม่ซ้ำ ไม่รวมใบที่ลบ', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'JD1', name_th: 'บริษัท คำอธิบาย ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean; status: string }>;
    const post = accts.filter((x) => !x.is_control && x.status === 'A');
    const cash = post.find((x) => x.account_no.startsWith('111'))!.id;
    const exp = post.find((x) => x.account_no.startsWith('5'))!.id;
    const books = (await call('GET', '/api/v1/gl/books')).body as Array<{ id: string; code: string }>;
    const b0 = books.find((b) => b.code === '00')!.id, b1 = books.find((b) => b.code === '01')!.id;
    const jv = async (book: string, date: string, description: string) => {
      const r = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, description, lines: [{ account_id: exp, debit: '10' }, { account_id: cash, credit: '10' }] });
      expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
      return r.body.id as string;
    };
    await jv(b0, '2026-01-05', 'ค่าน้ำดื่มบิ๊กเบลล์ ม.ค.');
    await jv(b1, '2026-01-06', 'ค่าไฟฟ้า ม.ค.');
    await jv(b1, '2026-01-07', 'ค่าไฟฟ้า ม.ค.');
    ids.cancel = await jv(b1, '2026-01-08', 'ใบที่ยกเลิกแล้วลบ');
    expect((await call('POST', `/api/v1/gl/journals/${ids.cancel}/cancel`, { reason: 'คีย์ผิด' })).status).toBe(200);
    await database.db.updateTable('gl_journal').set({ deleted_at: new Date() } as never).where('id', '=', ids.cancel!).execute();
    const r = await call('GET', `/api/v1/gl/journal-descriptions?book=${b1}`);
    expect(r.status).toBe(200);
    expect(r.body.rows).toEqual(['ค่าไฟฟ้า ม.ค.', 'ค่าน้ำดื่มบิ๊กเบลล์ ม.ค.']);
    const all = await call('GET', '/api/v1/gl/journal-descriptions');
    expect(all.body.rows).toEqual(['ค่าไฟฟ้า ม.ค.', 'ค่าน้ำดื่มบิ๊กเบลล์ ม.ค.']);
  });

  it('ข้ามลูกค้าไม่ได้: ลูกค้าอื่นไม่เห็นคำอธิบายของบริษัทนี้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'JDB', name: 'ลูกค้า B', admin_username: 'jdb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('jdb.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'JDB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    const r = await call('GET', '/api/v1/gl/journal-descriptions');
    expect([r.status, r.body.rows]).toEqual([200, []]);
  });
});
