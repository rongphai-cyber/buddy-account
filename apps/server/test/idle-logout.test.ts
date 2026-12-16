/**
 * ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (เจ้าของ 16/12/2569 "พนักงานลืมปิด หรือ logout โปรแกรม ... มีวิธีจัดการอย่างไร" → "ทำต่อเลย")
 * ผู้ดูแลระบบของลูกค้าตั้งจำนวนนาที (ค่าเริ่มต้น 60 · 0 = ไม่ออกเอง) · เซิร์ฟเวอร์ปิด session ที่ไม่ได้ใช้งานเกินเวลา + 2 นาที
 * "ใช้งาน" = เข้าระบบ หรือหน้าจอแจ้ง active (เมาส์/แป้นพิมพ์) — รอบแจ้งเฉย ๆ ไม่นับ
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
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : null, raw: r.body };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); return cookie; };
const linkIn = (text: string) => /\/invite\/([A-Za-z0-9_-]{20,100})/.exec(text)?.[1];
const sess = async (username: string) => (await sql<{ id: string; last_active_at: string | null; ended_at: string | null; end_reason: string | null }>`
  SELECT s.id, s.last_active_at, s.ended_at, s.end_reason FROM sys_session s JOIN sys_user u ON u.id = s.user_id
   WHERE u.username = ${username} ORDER BY s.created_at DESC LIMIT 1`.execute(database.db)).rows[0]!;
/** ทำให้ session ล่าสุดของผู้ใช้ "ไม่ได้ใช้งาน" มาแล้วกี่นาที (รอบแจ้งยังมาเรื่อย ๆ — last_seen_at ใหม่) */
const idleFor = async (username: string, minutes: number) => {
  const s = await sess(username);
  await sql`UPDATE sys_session SET last_active_at = now() - ${minutes}::int * interval '1 minute', last_seen_at = now() WHERE id = ${s.id}`.execute(database.db);
};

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

describe('auto sign-out when idle (16/12/2569)', () => {
  let provider = '', a1 = '', clerk = '';

  it('setup: provider + two customers with their own admin · customer 1 has a clerk', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแลผู้ให้บริการ', password: 'secret123' })).status).toBe(200);
    provider = cookie;
    for (const [code, user] of [['IDL1', 'i1.admin'], ['IDL2', 'i2.admin']] as const) {
      cookie = provider;
      memoryMail.outbox = [];
      const t = await call('POST', '/api/v1/tenants', { code, name: `ลูกค้า ${code}`, admin_username: user, admin_name: `ผู้ดูแล ${code}`, contact_email: `${code.toLowerCase()}@example.test` });
      expect(t.status, t.raw).toBe(200);
      cookie = '';
      expect((await call('POST', `/api/v1/invite/${linkIn(memoryMail.outbox.at(-1)!.text)!}/accept`, { password: 'passIdl1234' })).status).toBe(200);
    }
    a1 = await as('i1.admin', 'passIdl1234');
    const co = await call('POST', '/api/v1/companies', { code: 'IDCO1', name_th: 'บริษัท ไอเดิลหนึ่ง', fiscal_start: '2026-01-01', chart: 'express' });
    expect(co.status, co.raw).toBe(200);
    await call('POST', '/api/v1/auth/select', { company_id: co.body.id });
    const u = await call('POST', '/api/v1/users', { username: 'i1.clerk', display_name: 'พนักงาน ไอเดิล', password: 'clerkIdl1234', companies: [co.body.id] });
    expect(u.status, u.raw).toBe(200);
    a1 = cookie;
    clerk = await as('i1.clerk', 'clerkIdl1234');
    // เข้าระบบ = ใช้งานจริง
    expect((await sess('i1.clerk')).last_active_at).not.toBeNull();
  });

  it('default 60 minutes: the screen gets it from /auth/me · the admin sees it in security settings', async () => {
    cookie = clerk;
    expect((await call('GET', '/api/v1/auth/me')).body.user.idle_logout_minutes).toBe(60);
    cookie = a1;
    expect((await call('GET', '/api/v1/tenant/security')).body.idle_logout_minutes).toBe(60);
    // ผู้ให้บริการ (ไม่มีลูกค้า) = 60 เช่นกัน
    cookie = provider;
    expect((await call('GET', '/api/v1/auth/me')).body.user.idle_logout_minutes).toBe(60);
  });

  it('heartbeats without activity do not keep the session alive; activity does', async () => {
    cookie = clerk;
    await idleFor('i1.clerk', 30);
    const before = (await sess('i1.clerk')).last_active_at;
    // รอบแจ้งเฉย ๆ (ไม่มี active) — เวลาใช้งานจริงไม่เปลี่ยน
    expect((await call('POST', '/api/v1/auth/presence', { path: '/gl/journals' })).status).toBe(200);
    expect((await call('POST', '/api/v1/auth/presence', { path: '/gl/journals', active: false })).status).toBe(200);
    expect((await sess('i1.clerk')).last_active_at).toEqual(before);
    // ใช้งานจริง — นับใหม่
    expect((await call('POST', '/api/v1/auth/presence', { path: '/gl/journals', active: true })).status).toBe(200);
    const after = (await sess('i1.clerk')).last_active_at!;
    expect(Date.now() - new Date(after).getTime()).toBeLessThan(60_000);
  });

  it('idle 61 minutes = still in (2-minute grace for the screen\'s report) · idle 63 minutes = signed out with SESSION_IDLE, the session is ended IDLE', async () => {
    cookie = clerk;
    await idleFor('i1.clerk', 61);
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(200);
    await idleFor('i1.clerk', 63);
    const r = await call('GET', '/api/v1/auth/me');
    expect(r.status).toBe(401);
    const again = await call('POST', '/api/v1/auth/presence', { path: '/gl/journals', active: true });
    expect([again.status, again.body.error.code]).toEqual([401, 'SESSION_IDLE']);
    expect(again.body.error.message).toMatch(/ไม่ได้ใช้งาน/);
    const s = await sess('i1.clerk');
    expect(s.ended_at).not.toBeNull();
    expect(s.end_reason).toBe('IDLE');
    // เข้าระบบใหม่ได้ตามปกติ
    clerk = await as('i1.clerk', 'clerkIdl1234');
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(200);
  });

  it('only the customer admin sets it, only from the list, it is logged, and it applies to sessions already open', async () => {
    cookie = clerk;
    expect((await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 0 })).status).toBe(403);
    cookie = a1;
    expect((await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 7 })).status).toBe(400);
    expect((await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 9999 })).status).toBe(400);
    const r = await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 15 });
    expect(r.status, r.raw).toBe(200);
    expect(r.body.idle_logout_minutes).toBe(15);
    // ส่งเฉพาะข้อนี้ — การบังคับยืนยันตัวตนสองขั้นไม่เปลี่ยน
    expect(r.body.require_mfa).toBe(false);
    const log = (await sql<{ detail: unknown }>`SELECT detail FROM sys_activity_log WHERE action = 'TENANT_IDLE_LOGOUT' ORDER BY seq DESC LIMIT 1`.execute(database.db)).rows[0];
    const d = typeof log?.detail === 'string' ? JSON.parse(log.detail) : log?.detail;
    expect(d).toEqual({ from: 60, to: 15 });
    // session ที่เปิดอยู่ใช้ค่าใหม่ทันที: ไม่ได้ใช้งาน 18 นาที (> 15 + 2) = ออก
    cookie = clerk;
    expect((await call('GET', '/api/v1/auth/me')).body.user.idle_logout_minutes).toBe(15);
    await idleFor('i1.clerk', 18);
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(401);
    clerk = await as('i1.clerk', 'clerkIdl1234');
  });

  it('0 = never signs out for idleness (the 12-hour limit still applies)', async () => {
    cookie = a1;
    expect((await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 0 })).status).toBe(200);
    cookie = clerk;
    await idleFor('i1.clerk', 600);
    const me = await call('GET', '/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.idle_logout_minutes).toBe(0);
  });

  it('one customer\'s setting does not touch another customer (tenant from the session, not from the request)', async () => {
    const a2 = await as('i2.admin', 'passIdl1234');
    cookie = a2;
    expect((await call('GET', '/api/v1/tenant/security')).body.idle_logout_minutes).toBe(60);
    // ส่งรหัสลูกค้าอื่นมาด้วย — ไม่สนใจ ใช้ลูกค้าจาก session
    const t1 = (await sql<{ id: string }>`SELECT id FROM sys_tenant WHERE code = 'IDL1'`.execute(database.db)).rows[0]!.id;
    const r = await call('PUT', '/api/v1/tenant/security', { idle_logout_minutes: 30, tenant_id: t1 });
    expect(r.status, r.raw).toBe(200);
    const rows = (await sql<{ code: string; idle_logout_minutes: number }>`SELECT code, idle_logout_minutes FROM sys_tenant WHERE code IN ('IDL1', 'IDL2') ORDER BY code`.execute(database.db)).rows;
    expect(rows).toEqual([{ code: 'IDL1', idle_logout_minutes: 0 }, { code: 'IDL2', idle_logout_minutes: 30 }]);
    // ลูกค้า 1 ตั้ง "ไม่ออกเอง" — admin ของลูกค้า 2 ที่ไม่ได้ใช้งาน 35 นาที ออก (30 + 2) · พนักงานลูกค้า 1 ไม่ออก
    await idleFor('i2.admin', 35);
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(401);
    await idleFor('i1.clerk', 35);
    cookie = clerk;
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(200);
  });
});
