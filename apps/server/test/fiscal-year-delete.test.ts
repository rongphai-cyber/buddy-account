/**
 * HANDOFF 221: หน้ารอบบัญชีบอกว่าแต่ละปีบัญชีมีอะไรอยู่ และลบปีที่ว่างจริงได้
 *
 * บริษัท A ปีบัญชี 2567–2570 (ค.ศ. 2024–2027) · วันทำการ 15/06/2569
 *   2567, 2568 = ปีเก่าที่การย้ายจาก Express สร้างให้ (ประมวลผลสิ้นปีแล้ว งวดปิดหมด)
 *   2568 มีเอกสาร 1 ใบ (ใบกำกับ 15/03/2568 ผูกงวด มี.ค.) + ภาษีขาย 1 รายการ + ภาษีซื้อ 1 รายการ (งวด มี.ค. 2568) — ไม่มีใบสำคัญ
 *   2569 มีใบสำคัญ 1 ใบ · 2567, 2570 ว่าง
 * ลบ 2567 (ปีแรกสุดที่ว่าง) = ได้ · หายจาก /auth/me และ /gl/periods · เพิ่มกลับได้
 * ลบไม่ได้ (400): ปีที่มีเอกสาร/ใบสำคัญ (บอกว่ามีอะไร) · ปีกลาง · ปีของวันทำการ · ปีเดียวของบริษัท · ปีของบริษัทอื่น = 404
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';

async function call(method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown) {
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

type Usage = { key: string; label: string; count: number; first: string | null };
type Year = { id: string; code: string; start_date: string; status: string; usage: Usage[]; delete_block: string | null; periods: Array<{ id: string; start_date: string }> };
const co: Record<string, string> = {};
const years = async () => (await call('GET', '/api/v1/gl/periods')).body as Year[];
const yearOf = async (code: string) => (await years()).find((y) => y.code === code);
const select = (c: string, work_date: string | null = '2026-06-15') => call('POST', '/api/v1/auth/select', { company_id: co[c], work_date });

describe('HANDOFF 221: fiscal year contents and deleting an empty year', () => {
  it('setup: company A with years 2567–2570 (two closed Express years), company B with one year', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `FY${c}`, name_th: `บริษัททดสอบปีบัญชี ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    await select('A');
    for (const s of ['2024-01-01', '2025-01-01', '2027-01-01']) expect((await call('POST', '/api/v1/gl/periods/years', { start_date: s })).status).toBe(200);
    expect((await years()).map((y) => y.code)).toEqual(['2567', '2568', '2569', '2570']);
    // เอกสาร + ภาษีขาย + ภาษีซื้อ ในปี 2568 (ไม่มีใบสำคัญ — แบบข้อมูลที่ย้ายมา)
    const mar = (await yearOf('2568'))!.periods.find((p) => p.start_date.startsWith('2025-03'))!.id;
    const t = (await sql<{ id: string; branch: string }>`SELECT t.id, (SELECT b.id FROM sys_branch b WHERE b.company_id = t.company_id ORDER BY b.code LIMIT 1) AS branch
        FROM md_doc_type t WHERE t.company_id = ${co.A!} AND t.doc_class = 'IV' ORDER BY t.code LIMIT 1`.execute(database.db)).rows[0]!;
    const h = (await sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, vat_period_id)
        VALUES (${co.A!}, ${t.branch}, ${t.id}, 'IV', 'AR', 'IV6800001', '2025-03-15', ${mar}, ${mar}) RETURNING id`.execute(database.db)).rows[0]!;
    for (const k of ['S', 'P'])
      await sql`INSERT INTO tax_vat_entry (company_id, vat_kind, doc_no, doc_date, tax_invoice_date, vat_period_id, header_id) VALUES (${co.A!}, ${k}, ${`V${k}6800001`}, '2025-03-15', '2025-03-15', ${mar}, ${k === 'S' ? h.id : null})`.execute(database.db);
    // ปีเก่าแบบที่การย้ายจาก Express สร้าง: ประมวลผลสิ้นปีแล้ว งวดปิดหมด (หลังใส่รายการ — งวดที่ปิดแล้วใส่รายการไม่ได้)
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${co.A!} AND code IN ('2567', '2568')`.execute(database.db);
    await sql`UPDATE gl_period p SET is_locked = true FROM gl_fiscal_year y WHERE y.id = p.fiscal_year_id AND y.company_id = ${co.A!} AND y.code IN ('2567', '2568')`.execute(database.db);
    // ใบสำคัญ 1 ใบในปี 2569
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
    const book = (await call('GET', '/api/v1/gl/books')).body.find((b: { code: string }) => b.code === '00').id;
    const j = await call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: '2026-02-01', lines: [{ account_id: accts.find((a) => a.account_no === '1111-00')!.id, debit: '100' }, { account_id: accts.find((a) => a.account_no === '3100-00')!.id, credit: '100' }] });
    expect(j.status).toBe(200);
  });

  it('GET /gl/periods: each year says what it contains and whether it can be deleted', async () => {
    const ys = await years();
    const by = Object.fromEntries(ys.map((y) => [y.code, y]));
    expect(by['2567']!.usage).toEqual([]);
    expect(by['2567']!.delete_block).toBeNull();
    expect(by['2568']!.usage.map((u) => [u.key, u.label, u.count, u.first])).toEqual([
      ['doc_header', 'เอกสาร', 1, '2025-03-01'], ['vat_p', 'ภาษีซื้อ', 1, '2025-03-01'], ['vat_s', 'ภาษีขาย', 1, '2025-03-01']]);
    expect(by['2568']!.delete_block).toMatch(/ยังมีรายการ: เอกสาร 1 · ภาษีซื้อ 1 · ภาษีขาย 1/);
    expect(by['2569']!.usage.map((u) => [u.key, u.count])).toEqual([['gl_journal', 1]]);
    expect(by['2569']!.delete_block).toMatch(/ใบสำคัญ 1/);
    expect(by['2570']!.usage).toEqual([]);
    expect(by['2570']!.delete_block).toBeNull();
    // เอกสารในปี (คลิกจำนวนเอกสาร)
    const docs = await call('GET', `/api/v1/gl/periods/years/${by['2568']!.id}/documents`);
    expect([docs.status, docs.body.rows.map((r: { doc_no: string }) => r.doc_no)]).toEqual([200, ['IV6800001']]);
  });

  it('deleting a year that holds a document or a voucher → 400 saying what is there', async () => {
    const r = await call('DELETE', `/api/v1/gl/periods/years/${(await yearOf('2568'))!.id}`);
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/ปีบัญชี 2568 ยังมีรายการ: เอกสาร 1 · ภาษีซื้อ 1 · ภาษีขาย 1 — ลบปีไม่ได้/);
    const j = await call('DELETE', `/api/v1/gl/periods/years/${(await yearOf('2569'))!.id}`);
    expect([j.status, j.body.error.message]).toEqual([400, expect.stringMatching(/ใบสำคัญ 1/)]);
  });

  it('deletes an empty end year: gone from /auth/me fiscal_years and /gl/periods, logged, can be added back', async () => {
    const y = (await yearOf('2567'))!;
    const r = await call('DELETE', `/api/v1/gl/periods/years/${y.id}`);
    expect([r.status, r.body.code]).toEqual([200, '2567']);
    expect((await years()).map((x) => x.code)).toEqual(['2568', '2569', '2570']);
    const me = (await call('GET', '/api/v1/auth/me')).body;
    expect(me.fiscal_years.map((x: { code: string }) => x.code)).toEqual(['2568', '2569', '2570']);
    const p = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_period WHERE fiscal_year_id = ${y.id} AND deleted_at IS NOT NULL`.execute(database.db)).rows[0]!;
    expect(p.n).toBe(12);   // ลบแบบ soft delete ทั้งปีและ 12 งวด
    const log = (await sql<{ action: string; doc_no: string }>`SELECT action, doc_no FROM sys_activity_log WHERE table_name = 'gl_fiscal_year' AND row_id = ${y.id} AND action <> 'ADD_YEAR'`.execute(database.db)).rows;
    expect(log).toEqual([{ action: 'DELETE_YEAR', doc_no: '2567' }]);
    // ลบแล้วเรียกซ้ำ = ไม่พบ
    expect((await call('DELETE', `/api/v1/gl/periods/years/${y.id}`)).status).toBe(404);
    // เพิ่มปีเดิมกลับได้ (ดัชนีไม่ซ้ำนับเฉพาะแถวที่ยังไม่ลบ)
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2024-01-01' })).status).toBe(200);
    const back = (await yearOf('2567'))!;
    expect([back.id !== y.id, back.periods.length, back.status]).toEqual([true, 12, 'O']);
  });

  it('a middle year cannot be deleted; the latest can', async () => {
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2028-01-01' })).status).toBe(200);
    const mid = await call('DELETE', `/api/v1/gl/periods/years/${(await yearOf('2570'))!.id}`);
    expect([mid.status, mid.body.error.message]).toEqual([400, expect.stringMatching(/ปีบัญชี 2570 อยู่ระหว่างปี 2569 กับ 2571 — ลบได้เฉพาะปีแรกสุดหรือปีล่าสุด/)]);
    expect((await call('DELETE', `/api/v1/gl/periods/years/${(await yearOf('2571'))!.id}`)).status).toBe(200);
  });

  it('the year of the work date cannot be deleted', async () => {
    await select('A', '2027-05-01');
    const r = await call('DELETE', `/api/v1/gl/periods/years/${(await yearOf('2570'))!.id}`);
    expect([r.status, r.body.error.message]).toEqual([400, expect.stringMatching(/ปีบัญชี 2570 เป็นปีของวันทำการ 01\/05\/2570 — ลบไม่ได้/)]);
    expect((await yearOf('2570'))!.delete_block).toMatch(/วันทำการ/);
    await select('A');
  });

  it('the only year of a company cannot be deleted', async () => {
    await select('B', '2030-01-01');
    const only = (await years())[0]!;
    const r = await call('DELETE', `/api/v1/gl/periods/years/${only.id}`);
    expect([r.status, r.body.error.message]).toEqual([400, expect.stringMatching(/เป็นปีเดียวของบริษัท/)]);
    await select('A');
  });

  it("another company's year → 404 (company comes from the session)", async () => {
    await select('B');
    const bYear = (await years())[0]!.id;
    await select('A');
    expect((await call('DELETE', `/api/v1/gl/periods/years/${bYear}`)).status).toBe(404);
    expect((await call('GET', `/api/v1/gl/periods/years/${bYear}/documents`)).status).toBe(404);
    await select('B');
    expect((await years()).map((y) => y.id)).toEqual([bYear]);
  });
});
