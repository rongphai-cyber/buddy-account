/**
 * จำนวนเอกสาร/ใบสำคัญแยกตามปีบัญชี (เจ้าของ 15/12/2569: "ข้อมูลเอกสาร ขอฐานข้อมูลแต่ละปี … ผู้ดูแลระบบของแต่ลูกค้าก็น่าจะมีข้อมูลนี้เหมือนกัน")
 * ศูนย์ผู้ให้บริการ (GET /provider/customers/:id → companies[].years) และผู้ดูแลของลูกค้า (GET /companies/manage → rows[].years)
 * นับจำนวนอย่างเดียว ไม่มีเลขที่/ยอดเงิน · ไม่นับที่ยกเลิก · ปีเป็น พ.ศ. · ข้ามลูกค้า/ข้ามบริษัทไม่ได้ (ข้อ 7, 7.1)
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { memoryMail, setMailDriver } from '../src/mail/index.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any; raw: string };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : null, raw: r.body };
}
const linkIn = (text: string) => /\/invite\/([A-Za-z0-9_-]{20,100})/.exec(text)?.[1];
type Year = { year: string; start: string; end: string; in_fiscal_year: boolean; docs: number; vouchers: number };

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
  setMailDriver(memoryMail.driver);
}, 120_000);
afterAll(async () => { setMailDriver(null); await app?.close(); await database?.close(); });

describe('เจ้าของ 15/12/2569: เอกสาร/ใบสำคัญแยกตามปีบัญชี — ผู้ให้บริการและผู้ดูแลของลูกค้า', () => {
  let provider = '';
  const ids: Record<string, string> = {};
  const cust: Record<string, string> = {};
  const AMOUNT = '98765.43';

  /** ลูกค้าจริงหนึ่งราย: ผู้ดูแลคนแรกตั้งรหัสจากลิงก์ในอีเมล แล้วสร้างบริษัท (ปีบัญชี 2568) */
  async function customer(code: string, coCode: string) {
    cookie = provider;
    memoryMail.outbox = [];
    const t = await call('POST', '/api/v1/tenants', { code, name: `ลูกค้า ${code}`, admin_username: `${code.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${code}`, contact_email: `owner@${code.toLowerCase()}.example` });
    expect(t.status, t.raw).toBe(200);
    ids[code] = t.body.id;
    const token = linkIn(memoryMail.outbox.at(-1)!.text)!;
    cookie = '';
    expect((await call('POST', `/api/v1/invite/${token}/accept`, { password: 'passWord1234' })).status).toBe(200);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: `${code.toLowerCase()}.admin`, password: 'passWord1234' })).status).toBe(200);
    cust[code] = cookie;
    const co = await call('POST', '/api/v1/companies', { code: coCode, name_th: `บริษัท ${coCode} จำกัด`, fiscal_start: '2025-01-01', chart: 'express' });
    expect(co.status, co.raw).toBe(200);
    ids[coCode] = co.body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
  }
  async function journal(date: string) {
    const book = (await call('GET', '/api/v1/gl/books')).body[0].id;
    const acc = (await call('GET', '/api/v1/gl/accounts')).body.filter((x: { is_control: boolean }) => !x.is_control);
    const jv = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, lines: [{ account_id: acc[0].id, debit: AMOUNT }, { account_id: acc[1].id, credit: AMOUNT }] });
    expect(jv.status, jv.raw).toBe(200);
    return jv.body.id as string;
  }

  it('setup: provider · CUST1 (vouchers in 2568 and 2569, one cancelled) · CUST2 (another customer, one voucher)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแลผู้ให้บริการ', password: 'secret123' })).status).toBe(200);
    provider = cookie;
    await customer('CUST1', 'C1A');
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2026-01-01' })).status).toBe(200);
    await journal('2025-03-01');
    await journal('2025-07-15');
    await journal('2026-02-01');
    const gone = await journal('2026-02-02');
    expect((await call('POST', `/api/v1/gl/journals/${gone}/cancel`, { reason: 'ทดสอบ' })).status).toBe(200);
    // บริษัทที่สองของ CUST1 (ข้ามบริษัท: ตัวเลขต้องไม่ปนกัน)
    const co2 = await call('POST', '/api/v1/companies', { code: 'C1B', name_th: 'บริษัท C1B จำกัด', fiscal_start: '2025-01-01', chart: 'express' });
    expect(co2.status, co2.raw).toBe(200);
    ids.C1B = co2.body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.C1B })).status).toBe(200);
    await journal('2025-05-05');
    await customer('CUST2', 'C2A');
    await journal('2025-09-09');
  });

  it('customer admin sees per-year counts (BE, latest first, cancelled not counted) for own companies only — never another customer', async () => {
    cookie = cust.CUST1!;
    const r = await call('GET', '/api/v1/companies/manage');
    expect(r.status, r.raw).toBe(200);
    const rows = r.body.rows as Array<{ code: string; years: Year[] }>;
    expect(rows.map((x) => x.code).sort()).toEqual(['C1A', 'C1B']);
    expect(rows.find((x) => x.code === 'C1A')!.years).toEqual([
      { year: '2569', start: '2026-01-01', end: '2026-12-31', in_fiscal_year: true, docs: 0, vouchers: 1 },
      { year: '2568', start: '2025-01-01', end: '2025-12-31', in_fiscal_year: true, docs: 0, vouchers: 2 },
    ]);
    expect(rows.find((x) => x.code === 'C1B')!.years).toEqual([{ year: '2568', start: '2025-01-01', end: '2025-12-31', in_fiscal_year: true, docs: 0, vouchers: 1 }]);
    expect(r.raw).not.toContain('C2A');
    expect(r.raw).not.toContain(AMOUNT);
    cookie = cust.CUST2!;
    const r2 = (await call('GET', '/api/v1/companies/manage')).body.rows as Array<{ code: string; years: Year[] }>;
    expect(r2.map((x) => [x.code, x.years.map((y) => [y.year, y.vouchers])])).toEqual([['C2A', [['2568', 1]]]]);
    // ผู้ดูแลของลูกค้าเรียกศูนย์ผู้ให้บริการไม่ได้ (ดูบริษัทของลูกค้าอื่นผ่านทางนั้นไม่ได้)
    expect((await call('GET', `/api/v1/provider/customers/${ids.CUST1}`)).status).toBe(403);
  });

  it('dates outside any open fiscal year count by calendar year (marked), still in BE', async () => {
    await sql`UPDATE gl_fiscal_year SET deleted_at = now() WHERE company_id = ${ids.C1A!} AND start_date = '2026-01-01'`.execute(database.db);
    cookie = cust.CUST1!;
    const rows = (await call('GET', '/api/v1/companies/manage')).body.rows as Array<{ code: string; years: Year[] }>;
    expect(rows.find((x) => x.code === 'C1A')!.years[0]).toEqual({ year: '2569', start: '2026-01-01', end: '2026-12-31', in_fiscal_year: false, docs: 0, vouchers: 1 });
    await sql`UPDATE gl_fiscal_year SET deleted_at = NULL WHERE company_id = ${ids.C1A!} AND start_date = '2026-01-01'`.execute(database.db);
  });

  it('provider console: per-year counts for the chosen customer only (counts, no amounts) — another customer\'s companies never appear', async () => {
    cookie = provider;
    const d = await call('GET', `/api/v1/provider/customers/${ids.CUST1}`);
    expect(d.status, d.raw).toBe(200);
    const cos = d.body.companies as Array<{ code: string; years: Year[] }>;
    expect(cos.map((c) => c.code)).toEqual(['C1A', 'C1B']);
    expect(cos[0]!.years.map((y) => [y.year, y.docs, y.vouchers])).toEqual([['2569', 0, 1], ['2568', 0, 2]]);
    expect(cos[1]!.years.map((y) => [y.year, y.vouchers])).toEqual([['2568', 1]]);
    expect(d.raw).not.toContain('C2A');
    expect(d.raw).not.toContain(AMOUNT);
    const d2 = await call('GET', `/api/v1/provider/customers/${ids.CUST2}`);
    expect((d2.body.companies as Array<{ code: string; years: Year[] }>).map((c) => [c.code, c.years.length])).toEqual([['C2A', 1]]);
    // ผู้ให้บริการไม่เห็นบริษัทของลูกค้าจริงในรายการบริษัททั้งหมด (เห็นเฉพาะข้อมูลตัวอย่าง)
    const man = await call('GET', '/api/v1/companies/manage');
    expect(man.raw).not.toMatch(/C1A|C1B|C2A/);
  });
});
