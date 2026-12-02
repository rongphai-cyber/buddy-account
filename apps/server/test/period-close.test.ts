/**
 * HANDOFF 232 (เจ้าของ 02/12/2569 "ก แยกล็อกกับปิดงวด"): งวดบัญชี 3 สถานะ เปิด → ล็อก → ปิดงวด
 *   ล็อก/ปลดล็อก = POST /gl/periods/:id/lock (เดิม) · ปิดงวด = GET close-check แล้ว POST close · เปิดงวดที่ปิดแล้ว = POST reopen + เหตุผล (กลับเป็นล็อก)
 *   งวดที่ปิดงวดแล้วปลดล็อกไม่ได้ · ข้อต้องผ่าน (ใบสำคัญดุล) ไม่ผ่าน = ปิดไม่ได้ · ข้อเตือน (เอกสารยังไม่ลงบัญชี) ปิดได้และบันทึกในประวัติ
 *   ปีที่ประมวลผลสิ้นปีแล้วเปิดงวดกลับไม่ได้ · งวดของบริษัทอื่น = 404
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

async function call(method: 'GET' | 'POST', url: string, body?: unknown) {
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

type P = { id: string; period_no: number; is_locked: boolean; is_closed: boolean; closed_by_name: string | null };
const co: Record<string, string> = {};
let book = '';
let cash = '';
let capital = '';
const periods = async () => (await call('GET', '/api/v1/gl/periods')).body.find((y: { code: string }) => y.code === '2569').periods as P[];
const pid = async (n: number) => (await periods())[n - 1]!.id;
const states = async () => (await periods()).slice(0, 6).map((p) => (p.is_closed ? 'C' : p.is_locked ? 'L' : 'O')).join('');
const journal = (date: string) => call('POST', '/api/v1/gl/journals', { journal_book_id: book, voucher_date: date, lines: [{ account_id: cash, debit: '100' }, { account_id: capital, credit: '100' }] });

describe('HANDOFF 232: lock vs close period', () => {
  it('setup: company A (journal in Feb) and company B', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `PC${c}`, name_th: `บริษัททดสอบปิดงวด ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A, work_date: '2026-06-15' })).status).toBe(200);
    const accts = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
    cash = accts.find((a) => a.account_no === '1111-00')!.id;
    capital = accts.find((a) => a.account_no === '3100-00')!.id;
    book = (await call('GET', '/api/v1/gl/books')).body.find((b: { code: string }) => b.code === '00').id;
    expect((await journal('2026-02-10')).status).toBe(200);
    expect(await states()).toBe('OOOOOO');
    // ปีก่อน (2568) ประมวลผลสิ้นปีแล้ว งวดล็อกหมด — ปิดงวดปี 2569 ต้องไม่นับปีนี้
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2025-01-01' })).status).toBe(200);
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${co.A!} AND code = '2568'`.execute(database.db);
    await sql`UPDATE gl_period p SET is_locked = true FROM gl_fiscal_year y WHERE y.id = p.fiscal_year_id AND y.company_id = ${co.A!} AND y.code = '2568'`.execute(database.db);
  });

  it('close-check lists checks; close Mar closes Jan–Mar (closed = locked) and blocks posting', async () => {
    const c = (await call('GET', `/api/v1/gl/periods/${await pid(3)}/close-check`)).body;
    expect(c).toMatchObject({ from: '2026-01-01', to: '2026-03-31', periods: 3, can_close: true, already_closed: false });
    expect(c.checks.find((k: { key: string }) => k.key === 'tb')).toMatchObject({ ok: true, block: true });
    const r = await call('POST', `/api/v1/gl/periods/${await pid(3)}/close`, {});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changed).toBe(3);
    expect(await states()).toBe('CCCOOO');
    expect((await periods())[0]!.closed_by_name).toBe('ผู้ดูแล');
    const y68 = (await call('GET', '/api/v1/gl/periods')).body.find((y: { code: string }) => y.code === '2568').periods as P[];
    expect(y68.every((p) => p.is_locked && !p.is_closed)).toBe(true);   // ปีที่ประมวลผลสิ้นปีแล้วคงสถานะเดิม
    const j = await journal('2026-02-20');
    expect(j.status).toBe(400);
    expect(j.body.error.message).toMatch(/งวดที่ล็อกหรือปิดงวดแล้ว \(Message# 1021\)/);
    expect((await journal('2026-04-05')).status).toBe(200);
    // ปิดซ้ำ = แจ้งว่าปิดแล้ว
    expect((await call('GET', `/api/v1/gl/periods/${await pid(2)}/close-check`)).body.already_closed).toBe(true);
    expect((await call('POST', `/api/v1/gl/periods/${await pid(2)}/close`, {})).status).toBe(400);
  });

  it('lock/unlock still works after the closed months; a closed month cannot be unlocked', async () => {
    expect((await call('POST', `/api/v1/gl/periods/${await pid(5)}/lock`, { locked: true })).body.changed).toBe(2);
    expect(await states()).toBe('CCCLLO');
    const u = await call('POST', `/api/v1/gl/periods/${await pid(2)}/lock`, { locked: false });
    expect(u.status).toBe(400);
    expect(u.body.error.message).toMatch(/ปิดงวดแล้ว — ปลดล็อกไม่ได้/);
    expect(await states()).toBe('CCCLLO');
    expect((await call('POST', `/api/v1/gl/periods/${await pid(4)}/lock`, { locked: false })).body.changed).toBe(2);
    expect(await states()).toBe('CCCOOO');
  });

  it('reopen needs a reason, reopens that month and later closed ones back to locked, and is logged', async () => {
    expect((await call('POST', `/api/v1/gl/periods/${await pid(2)}/reopen`, { reason: '' })).status).toBe(400);
    const r = await call('POST', `/api/v1/gl/periods/${await pid(2)}/reopen`, { reason: 'พบใบกำกับลงผิดเดือน' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changed).toBe(2);
    expect(await states()).toBe('CLLOOO');
    const log = (await sql<{ action: string; detail: { reason?: string } }>`SELECT action, detail FROM sys_activity_log WHERE company_id = ${co.A!} AND action IN ('PERIOD_CLOSE', 'PERIOD_REOPEN') ORDER BY seq`.execute(database.db)).rows;
    expect(log.map((l) => l.action)).toEqual(['PERIOD_CLOSE', 'PERIOD_REOPEN']);
    expect(log[1]!.detail.reason).toBe('พบใบกำกับลงผิดเดือน');
    // เปิดกลับแล้วยังล็อก → ปลดล็อกจึงบันทึกได้
    expect((await journal('2026-02-21')).status).toBe(400);
    expect((await call('POST', `/api/v1/gl/periods/${await pid(2)}/lock`, { locked: false })).body.changed).toBe(2);
    expect((await journal('2026-02-21')).status).toBe(200);
    expect(await states()).toBe('COOOOO');
    // เดือนที่ยังไม่ปิด = เปิดกลับไม่ได้
    expect((await call('POST', `/api/v1/gl/periods/${await pid(4)}/reopen`, { reason: 'ทดสอบ' })).status).toBe(400);
  });

  it('unbalanced vouchers block closing; unposted documents only warn', async () => {
    await sql`UPDATE gl_journal SET total_credit = total_credit + 1 WHERE company_id = ${co.A!} AND voucher_date = '2026-04-05'`.execute(database.db);
    const c = (await call('GET', `/api/v1/gl/periods/${await pid(4)}/close-check`)).body;
    expect(c.can_close).toBe(false);
    expect(c.checks.find((k: { key: string }) => k.key === 'tb').ok).toBe(false);
    const r = await call('POST', `/api/v1/gl/periods/${await pid(4)}/close`, {});
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/ปิดงวดไม่ได้/);
    await sql`UPDATE gl_journal SET total_credit = total_debit WHERE company_id = ${co.A!} AND voucher_date = '2026-04-05'`.execute(database.db);
    // เอกสารไม่มีใบสำคัญในเดือน พ.ค. = คำเตือน ปิดได้
    const t = (await sql<{ id: string; branch: string }>`SELECT t.id, (SELECT b.id FROM sys_branch b WHERE b.company_id = t.company_id ORDER BY b.code LIMIT 1) AS branch
        FROM md_doc_type t WHERE t.company_id = ${co.A!} AND t.doc_class = 'IV' ORDER BY t.code LIMIT 1`.execute(database.db)).rows[0]!;
    await sql`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date) VALUES (${co.A!}, ${t.branch}, ${t.id}, 'IV', 'AR', 'IV6905001', '2026-05-15')`.execute(database.db);
    const w = (await call('GET', `/api/v1/gl/periods/${await pid(5)}/close-check`)).body;
    expect(w.can_close).toBe(true);
    expect(w.checks.find((k: { key: string }) => k.key === 'docs')).toMatchObject({ ok: false, block: false });
    expect((await call('POST', `/api/v1/gl/periods/${await pid(5)}/close`, {})).body.changed).toBe(4);
    expect(await states()).toBe('CCCCCO');
    const last = (await sql<{ detail: { warnings: string[] } }>`SELECT detail FROM sys_activity_log WHERE company_id = ${co.A!} AND action = 'PERIOD_CLOSE' ORDER BY seq DESC LIMIT 1`.execute(database.db)).rows[0]!;
    expect(last.detail.warnings.join(' ')).toMatch(/ยังไม่ลงบัญชี/);
  });

  it('a year-end-closed year cannot have its months reopened or unlocked', async () => {
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${co.A!} AND code = '2569'`.execute(database.db);
    const r = await call('POST', `/api/v1/gl/periods/${await pid(3)}/reopen`, { reason: 'ทดสอบ' });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/ประมวลผลสิ้นปีแล้ว/);
    expect((await call('POST', `/api/v1/gl/periods/${await pid(3)}/lock`, { locked: false })).status).toBe(400);
    await sql`UPDATE gl_fiscal_year SET status = 'O' WHERE company_id = ${co.A!} AND code = '2569'`.execute(database.db);
  });

  it('another company cannot check, close or reopen company A periods (404)', async () => {
    const a3 = await pid(3), a6 = await pid(6);
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.B, work_date: '2026-06-15' })).status).toBe(200);
    expect((await call('GET', `/api/v1/gl/periods/${a6}/close-check`)).status).toBe(404);
    expect((await call('POST', `/api/v1/gl/periods/${a6}/close`, {})).status).toBe(404);
    expect((await call('POST', `/api/v1/gl/periods/${a3}/reopen`, { reason: 'ข้ามบริษัท' })).status).toBe(404);
    expect(await states()).toBe('OOOOOO');   // งวดของบริษัท B ไม่เปลี่ยน
    await call('POST', '/api/v1/auth/select', { company_id: co.A, work_date: '2026-06-15' });
    expect(await states()).toBe('CCCCCO');
  });
});
