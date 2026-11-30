/**
 * HANDOFF 228: ชื่อ placeholder ของการย้ายข้อมูลเป็นภาษาไทย (เจ้าของ 30/11/2569 เห็น "[MISSING] MI" ในแท็บการเคลื่อนไหว)
 * migration 0091: ประเภทเอกสารที่ใช้เฉพาะกับใบ MIG-… → "ใบปรับปรุงการย้ายข้อมูล" · ชื่ออื่นที่ขึ้นต้น "[MISSING] " → "[ไม่พบชื่อ] " · รันซ้ำไม่เปลี่ยนอะไร
 * ประเภทเอกสาร "[MISSING] XX" ที่มีเอกสารอื่นใช้ด้วย ไม่ถูกตั้งชื่อเป็นใบปรับปรุง (ได้แค่คำนำหน้าภาษาไทย)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
const MIGRATION = readFileSync(fileURLToPath(new URL('../../../db/migrations/0091_placeholder_names_thai.sql', import.meta.url)), 'utf8');
/** คำสั่งทีละคำสั่ง (prepared statement รับได้ครั้งละหนึ่ง) */
const runMigration = async () => {
  const body = MIGRATION.split(/\r?\n/).filter((l) => !l.startsWith('--')).join('\n');
  for (const stmt of body.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean)) await sql.raw(stmt).execute(database.db);
};

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('HANDOFF 228: migration placeholder names in Thai', () => {
  it('renames the MIG-only doc type and the other [MISSING] names; running again changes nothing', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    const co = (await call('POST', '/api/v1/companies', { code: 'PLH', name_th: 'บริษัททดสอบชื่อ placeholder', fiscal_start: '2026-01-01', chart: 'express' })).body.id as string;
    await call('POST', '/api/v1/auth/select', { company_id: co, work_date: '2026-06-15' });
    const branch = (await sql<{ id: string }>`SELECT id FROM sys_branch WHERE company_id = ${co} ORDER BY code LIMIT 1`.execute(database.db)).rows[0]!.id;
    const period = (await sql<{ id: string }>`SELECT p.id FROM gl_period p JOIN gl_fiscal_year y ON y.id = p.fiscal_year_id WHERE y.company_id = ${co} ORDER BY p.start_date LIMIT 1`.execute(database.db)).rows[0]!.id;
    const dt = async (code: string, cls: string) => (await sql<{ id: string }>`INSERT INTO md_doc_type (company_id, code, doc_class, module, name_th, status)
        VALUES (${co}, ${code}, ${cls}, 'AR', ${'[MISSING] ' + code}, 'I') RETURNING id`.execute(database.db)).rows[0]!.id;
    const mi = await dt('MI', 'RE'), zz = await dt('ZZ', 'IV');
    for (const [t, no] of [[mi, 'MIG-ADJ-AR'], [zz, 'MIG-ADJ-XX'], [zz, 'ZZ0001']] as const)
      await sql`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id) VALUES (${co}, ${branch}, ${t}, 'RE', 'AR', ${no}, '2026-01-31', ${period})`.execute(database.db);
    await sql`INSERT INTO md_customer (company_id, code, name, status) VALUES (${co}, 'X1', '[MISSING] X1', 'I')`.execute(database.db);
    await sql`INSERT INTO md_customer (company_id, code, name, status) VALUES (${co}, 'OK1', 'ลูกค้าปกติ [MISSING]', 'A')`.execute(database.db);

    const names = async () => ({
      dt: (await sql<{ code: string; name_th: string }>`SELECT code, name_th FROM md_doc_type WHERE company_id = ${co} AND code IN ('MI', 'ZZ') ORDER BY code`.execute(database.db)).rows,
      cus: (await sql<{ code: string; name: string }>`SELECT code, name FROM md_customer WHERE company_id = ${co} AND code IN ('X1', 'OK1') ORDER BY code`.execute(database.db)).rows,
    });
    await runMigration();
    const once = await names();
    expect(once).toEqual({
      dt: [{ code: 'MI', name_th: 'ใบปรับปรุงการย้ายข้อมูล' }, { code: 'ZZ', name_th: '[ไม่พบชื่อ] ZZ' }],
      cus: [{ code: 'OK1', name: 'ลูกค้าปกติ [MISSING]' }, { code: 'X1', name: '[ไม่พบชื่อ] X1' }],
    });
    await runMigration();
    expect(await names()).toEqual(once);
  });
});
