/**
 * HANDOFF 233 (เจ้าของ 02/12/2569 "ถ้าติ๊กที่สามารถเข้าบริษัทไหนได้แล้วควรจะใช้สิทธิที่เหมือนกันได้เลย และเข้าไปแก้ไขเฉพาะบริษัทเองได้อีกระดับ"):
 *   ลูกค้า WTS-Leela: ผู้ใช้ BEST-01 กลุ่ม EXC ซ่อนเมนูที่ไม่มีสิทธิ์ · กลุ่มตั้งสิทธิ์ไว้ใน OCIO/RIA แต่ไม่ได้ตั้งใน SOJA → เข้า SOJA ไม่เห็นเมนู
 *   บันทึกผู้ใช้ = บริษัทที่ติ๊กที่กลุ่ม/ผู้ใช้ยังไม่มีสิทธิ์เลย ได้สิทธิ์เหมือนบริษัทต้นแบบ (บริษัทที่ทำงานอยู่) ให้เอง · บริษัทที่ตั้งไว้แล้วไม่ถูกทับ · บริษัทที่ไม่ได้ติ๊ก/ลูกค้ารายอื่นไม่โดน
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

async function call(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const login = async (u: string, pw: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: pw }); expect([u, r.status]).toEqual([u, 200]); return cookie; };
const R = (menu_code: string, v: Partial<Record<string, string>>) => ({ menu_code, can_read: '', can_add: '', can_edit: '', can_cancel: '', can_delete: '', can_print: '', can_approve: '', ...v });
const rowsOf = async (subject: string, company: string) =>
  (await sql<{ menu: string; can_read: string | null; can_add: string | null }>`SELECT m.code AS menu, p.can_read, p.can_add FROM sys_permission p JOIN sys_menu m ON m.id = p.menu_id
     WHERE p.subject_id = ${subject} AND p.company_id = ${company} AND p.deleted_at IS NULL ORDER BY m.code`.execute(database.db)).rows;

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

describe('HANDOFF 233: ticking a company for a user gives it the same rights', () => {
  const co: Record<string, string> = {};
  let exc = '';
  let best = '';
  const userBody = (companies: string[]) => ({ username: 'best.01', display_name: 'Best', password: 'Best-Pass-233', user_group_id: exc, approval_level: 8, check_rights: true, status: 'A', companies });

  it('setup: customer A (3 companies, group EXC with rights only in A1), customer B', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const [code, u] of [['P233A', 'p233.a'], ['P233B', 'p233.b']]) expect((await call('POST', '/api/v1/tenants', { is_demo: true, code, name: `ลูกค้า ${code}`, admin_username: u, admin_name: `ผู้ดูแล ${code}`, admin_password: 'passX1234' })).status).toBe(200);
    await login('p233.b', 'passX1234');
    co.B1 = (await call('POST', '/api/v1/companies', { code: 'P233B1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    await login('p233.a', 'passX1234');
    for (const n of ['1', '2', '3']) co[`A${n}`] = (await call('POST', '/api/v1/companies', { code: `P233A${n}`, name_th: `บริษัท เอ ${n} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    await call('POST', '/api/v1/auth/select', { company_id: co.A1 });
    exc = (await call('POST', '/api/v1/user-groups', { code: 'EXC', name: 'ฝ่ายบริหาร' })).body.id;
    expect((await call('PUT', '/api/v1/permissions', { subject_type: 'G', subject_id: exc, rows: [R('SA.IV', { can_read: 'Y', can_add: 'Y' }), R('GL.JNL', { can_read: 'Y', can_add: 'N' })] })).status).toBe(200);
    const r = await call('POST', '/api/v1/users', userBody([co.A1!]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    best = r.body.id;
    expect(r.body.rights_copied).toEqual([]);
    expect(await rowsOf(exc, co.A2!)).toEqual([]);
  });

  it('adding A2 and A3 to the user copies group EXC rights from A1 (the working company) and tells what was copied', async () => {
    const r = await call('PUT', `/api/v1/users/${best}`, userBody([co.A1!, co.A2!, co.A3!]));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.rights_copied).toEqual([{ company: 'P233A2', from: 'P233A1', subject: 'กลุ่ม EXC' }, { company: 'P233A3', from: 'P233A1', subject: 'กลุ่ม EXC' }]);
    const a1 = await rowsOf(exc, co.A1!);
    expect(a1).toHaveLength(2);
    expect(await rowsOf(exc, co.A3!)).toEqual(a1);
    // ผู้ใช้เข้า A3 แล้วเห็นเมนูเหมือน A1 (เดิม = ไม่เห็นเมนูเลยเพราะซ่อนเมนูที่ไม่มีสิทธิ์)
    await login('best.01', 'Best-Pass-233');
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A3 })).status).toBe(200);
    const m = (await call('GET', '/api/v1/auth/me')).body as { perms: Record<string, Record<string, boolean>> };
    expect([m.perms['SA.IV']!.read, m.perms['SA.IV']!.add, m.perms['GL.JNL']!.add]).toEqual([true, true, false]);
    const log = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_activity_log WHERE action = 'PERMISSION_COPY' AND company_id = ${co.A3!} AND detail->>'auto' = 'true'`.execute(database.db)).rows[0]!.n;
    expect(log).toBe(1);
  });

  it('a company that already has its own rights is not overwritten (edit per company), and re-saving copies nothing', async () => {
    await login('p233.a', 'passX1234');
    await call('POST', '/api/v1/auth/select', { company_id: co.A3 });
    expect((await call('PUT', '/api/v1/permissions', { subject_type: 'G', subject_id: exc, rows: [R('SA.IV', { can_read: 'Y', can_add: 'N' })] })).status).toBe(200);
    await call('POST', '/api/v1/auth/select', { company_id: co.A1 });
    const r = await call('PUT', `/api/v1/users/${best}`, userBody([co.A1!, co.A2!, co.A3!]));
    expect(r.body.rights_copied).toEqual([]);
    expect(await rowsOf(exc, co.A3!)).toEqual([{ menu: 'SA.IV', can_read: 'Y', can_add: 'N' }]);
  });

  it('source = the working company when it has rights there; unticked companies and other customers are untouched', async () => {
    // ทำงานที่ A3 (สิทธิ์ของ A3 เอง) แล้วติ๊ก A1 A3 + บริษัทใหม่ A4 → A4 ได้แบบ A3
    co.A4 = (await call('POST', '/api/v1/companies', { code: 'P233A4', name_th: 'บริษัท เอ 4 จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    await call('POST', '/api/v1/auth/select', { company_id: co.A3 });
    const r = await call('PUT', `/api/v1/users/${best}`, userBody([co.A1!, co.A3!, co.A4!]));
    expect(r.body.rights_copied).toEqual([{ company: 'P233A4', from: 'P233A3', subject: 'กลุ่ม EXC' }]);
    expect(await rowsOf(exc, co.A4!)).toEqual([{ menu: 'SA.IV', can_read: 'Y', can_add: 'N' }]);
    // บริษัทของลูกค้ารายอื่นติ๊กไม่ได้ และไม่มีแถวสิทธิ์ของกลุ่มนี้
    expect((await call('PUT', `/api/v1/users/${best}`, userBody([co.A1!, co.B1!]))).status).toBe(400);
    expect(await rowsOf(exc, co.B1!)).toEqual([]);
  });
});
