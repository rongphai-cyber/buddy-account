/**
 * HANDOFF 214 (เจ้าของ 30/11/2569 "Admin ระบบสามารถเช็คได้หรือไม่ว่าใครออนไลน์อยู่ (ใช้งานอยู่เมนูไหน)")
 * หน้าจอแจ้งเมนูที่เปิด → เก็บเฉพาะรหัสเมนูใน session ของผู้แจ้งเอง · ศูนย์ผู้ให้บริการเห็นรายการ (เฉพาะข้อมูลการใช้งาน) · ลูกค้า = 403
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { memoryMail, setMailDriver } from '../src/mail/index.js';
import { ONLINE_FIELDS } from '../src/modules/online.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
let ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36';
type Res = { status: number; body: any; raw: string };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: { 'user-agent': ua, ...(cookie ? { cookie } : {}) } });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : null, raw: r.body };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); return cookie; };
const linkIn = (text: string) => /\/invite\/([A-Za-z0-9_-]{20,100})/.exec(text)?.[1];
/** session ล่าสุดที่ยังเปิดของผู้ใช้ */
const sess = async (username: string) => (await sql<{ id: string; current_menu: string | null; last_seen_at: string | null; row_version: number }>`
  SELECT s.id, s.current_menu, s.last_seen_at, s.row_version FROM sys_session s JOIN sys_user u ON u.id = s.user_id
   WHERE u.username = ${username} AND s.ended_at IS NULL ORDER BY s.created_at DESC LIMIT 1`.execute(database.db)).rows[0]!;
const ageSession = (id: string, seconds: number) => sql`UPDATE sys_session SET last_seen_at = now() - ${seconds}::int * interval '1 second' WHERE id = ${id}`.execute(database.db);
/** ทุก session ของผู้ใช้ (ลิงก์เชิญ + เข้าระบบ = 2 session) */
const ageUser = (username: string, seconds: number) => sql`UPDATE sys_session SET last_seen_at = now() - ${seconds}::int * interval '1 second' WHERE user_id = (SELECT id FROM sys_user WHERE username = ${username})`.execute(database.db);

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

describe('HANDOFF 214: who is online', () => {
  let provider = '', a1 = '', clerk = '', a2 = '';
  const ids: Record<string, string> = {};

  it('setup: provider + two customers, each with its own admin (emailed link) · customer 1 has a clerk', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแลผู้ให้บริการ', password: 'secret123' })).status).toBe(200);
    provider = cookie;
    for (const [code, user] of [['ONL1', 'o1.admin'], ['ONL2', 'o2.admin']] as const) {
      cookie = provider;
      memoryMail.outbox = [];
      const t = await call('POST', '/api/v1/tenants', { code, name: `ลูกค้า ${code}`, admin_username: user, admin_name: `ผู้ดูแล ${code}`, contact_email: `${code.toLowerCase()}@example.test` });
      expect(t.status, t.raw).toBe(200);
      ids[code] = t.body.id;
      cookie = '';
      expect((await call('POST', `/api/v1/invite/${linkIn(memoryMail.outbox.at(-1)!.text)!}/accept`, { password: 'passOnl1234' })).status).toBe(200);
    }
    a1 = await as('o1.admin', 'passOnl1234');
    const co = await call('POST', '/api/v1/companies', { code: 'ONCO1', name_th: 'บริษัท ออนไลน์หนึ่ง', fiscal_start: '2026-01-01', chart: 'express' });
    expect(co.status, co.raw).toBe(200);
    await call('POST', '/api/v1/auth/select', { company_id: co.body.id });
    const u = await call('POST', '/api/v1/users', { username: 'o1.clerk', display_name: 'พนักงาน หนึ่ง', password: 'clerkOnl1234', companies: [co.body.id] });
    expect(u.status, u.raw).toBe(200);
    a1 = cookie;
    ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148';
    clerk = await as('o1.clerk', 'clerkOnl1234');
    await call('GET', '/api/v1/auth/me');   // หน้าจอเรียกหลังเข้าระบบ = เลือกบริษัทแรกที่เข้าได้
    ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36';
    a2 = await as('o2.admin', 'passOnl1234');
    // เข้าระบบแล้ว = ใช้งานอยู่ (ยังไม่รู้เมนู)
    const s = await sess('o1.clerk');
    expect(s.last_seen_at).not.toBeNull();
    expect(s.current_menu).toBeNull();
  });

  it('heartbeat writes the caller\'s own session only; ids, query strings and other people\'s ids in the body change nothing else', async () => {
    const before = { a1: await sess('o1.admin'), a2: await sess('o2.admin'), pv: await sess('admin') };
    cookie = clerk;
    const r = await call('POST', '/api/v1/auth/presence', { path: '/sa/invoices/0190a3c2-1111-7aaa-8bbb-123456789abc?q=IV6811-0042', session_id: before.a2.id, user_id: before.a1.id });
    expect(r.status, r.raw).toBe(200);
    expect((await sess('o1.clerk')).current_menu).toBe('SA.IV');
    for (const [u, b] of [['o1.admin', before.a1], ['o2.admin', before.a2], ['admin', before.pv]] as const) {
      const now = await sess(u);
      expect([u, now.current_menu, now.row_version]).toEqual([u, b.current_menu, b.row_version]);
    }
    // ทุกช่องเมนูที่เก็บเป็นรหัสเมนู — ไม่มีเลขที่เอกสาร รหัสแถว หรือ query
    const all = (await sql<{ current_menu: string | null }>`SELECT current_menu FROM sys_session`.execute(database.db)).rows.map((x) => x.current_menu);
    for (const m of all) expect(m === null || /^[A-Z][A-Z0-9.]{1,29}$/.test(m)).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/IV6811|0190a3c2|\?|\//);
    // ไม่ใช่หน้าของเมนู = ว่าง (ไม่เก็บที่อยู่)
    await call('POST', '/api/v1/auth/presence', { path: '/doc/0190a3c2-1111-7aaa-8bbb-123456789abc' });
    expect((await sess('o1.clerk')).current_menu).toBeNull();
    // เขียนไม่ได้ถ้าไม่ได้เข้าระบบ · ช่องผิดรูป = 400
    cookie = '';
    expect((await call('POST', '/api/v1/auth/presence', { path: '/sa/invoices' })).status).toBe(401);
    cookie = clerk;
    expect((await call('POST', '/api/v1/auth/presence', { path: 42 })).status).toBe(400);
  });

  it('cheap write: same menu within 55 s = no UPDATE · new menu or ≥ 55 s = one UPDATE · no activity log rows', async () => {
    cookie = clerk;
    await call('POST', '/api/v1/auth/presence', { path: '/gl/journals' });
    const s0 = await sess('o1.clerk');
    expect(s0.current_menu).toBe('GL.JNL');
    const logBefore = Number((await sql<{ n: string }>`SELECT count(*) AS n FROM sys_activity_log`.execute(database.db)).rows[0]!.n);
    await ageSession(s0.id, 10);
    const s1 = await sess('o1.clerk');
    await call('POST', '/api/v1/auth/presence', { path: '/gl/journals/new' });
    expect((await sess('o1.clerk')).row_version).toBe(s1.row_version);   // เมนูเดิม 10 วินาที — ข้าม
    await ageSession(s0.id, 70);
    const s2 = await sess('o1.clerk');
    await call('POST', '/api/v1/auth/presence', { path: '/gl/journals' });
    const s3 = await sess('o1.clerk');
    expect(s3.row_version).toBe(s2.row_version + 1);
    expect(Date.now() - Date.parse(s3.last_seen_at!)).toBeLessThan(30_000);
    await call('POST', '/api/v1/auth/presence', { path: '/ic/items' });   // เปลี่ยนเมนู = เขียนทันที
    expect((await sess('o1.clerk')).current_menu).toBe('IC.ITEM');
    const logAfter = Number((await sql<{ n: string }>`SELECT count(*) AS n FROM sys_activity_log`.execute(database.db)).rows[0]!.n);
    expect(logAfter).toBe(logBefore);
  });

  it('provider list: sessions of every customer, only the allowed fields (no IP, browser, session id)', async () => {
    cookie = a2;
    await call('POST', '/api/v1/auth/presence', { path: '/reports/trial-balance' });
    cookie = provider;
    await call('POST', '/api/v1/auth/presence', { path: '/provider/online' });
    const r = await call('GET', '/api/v1/provider/online');
    expect(r.status, r.raw).toBe(200);
    const by = (u: string) => r.body.rows.find((x: { username: string }) => x.username === u);
    expect(by('o1.clerk')).toMatchObject({ tenant_code: 'ONL1', tenant_demo: false, display_name: 'พนักงาน หนึ่ง', company_code: 'ONCO1', menu_code: 'IC.ITEM', device: 'mobile', state: 'online' });
    expect(by('o2.admin')).toMatchObject({ tenant_code: 'ONL2', menu_code: 'RP.TB', device: 'desktop', state: 'online' });
    expect(by('admin')).toMatchObject({ tenant_code: null, menu_code: 'PV.ONLINE' });
    expect(by('o1.admin')).toBeTruthy();
    for (const row of r.body.rows) expect(Object.keys(row).sort()).toEqual([...ONLINE_FIELDS].sort());
    expect(Object.keys(r.body).sort()).toEqual(['idle', 'online', 'rows', 'server_now', 'tenants']);
    expect(r.body.online).toBe(r.body.rows.length);
    const sessions = (await sql<{ id: string; token_hash: string }>`SELECT id, token_hash FROM sys_session`.execute(database.db)).rows;
    for (const s of sessions) { expect(r.raw).not.toContain(s.id); expect(r.raw).not.toContain(s.token_hash); }
    expect(r.raw).not.toContain('127.0.0.1');
    expect(r.raw).not.toMatch(/iPhone|Chrome|Mozilla|user_agent|ip_address/);
    // กรองลูกค้า · เฉพาะเจ้าหน้าที่ผู้ให้บริการ
    const t1 = (await call('GET', `/api/v1/provider/online?tenant=${ids_(0)}`)).body.rows.map((x: { tenant_code: string }) => x.tenant_code);
    expect([...new Set(t1)]).toEqual(['ONL1']);
    const staff = (await call('GET', '/api/v1/provider/online?tenant=none')).body.rows.map((x: { username: string }) => x.username);
    expect(staff).toEqual(['admin']);
    expect((await call('GET', '/api/v1/provider/online?tenant=xyz')).status).toBe(400);
  });
  const ids_ = (i: number) => ids[['ONL1', 'ONL2'][i]!]!;

  it('customer users get 403 — the ADMIN group at approval level 9 too; no customer can read another customer\'s sessions through the new routes', async () => {
    await sql`UPDATE sys_user SET approval_level = 9 WHERE username IN ('o1.admin', 'o1.clerk')`.execute(database.db);
    for (const c of [a1, clerk, a2]) {
      cookie = c;
      const r = await call('GET', '/api/v1/provider/online');
      expect(r.status).toBe(403);
      expect(r.raw).not.toMatch(/o2\.admin|o1\.clerk|ONL2/);
      expect((await call('GET', `/api/v1/provider/online?tenant=${ids_(1)}`)).status).toBe(403);
    }
    // แจ้งเมนูแทนผู้ใช้ของลูกค้าอื่นไม่ได้ — ไม่มีช่องรับรหัส session/ผู้ใช้
    const b = await sess('o2.admin');
    cookie = a1;
    await call('POST', '/api/v1/auth/presence', { path: '/sa/quotations', session_id: b.id, user_id: b.id, tenant_id: ids_(1) });
    const after = await sess('o2.admin');
    expect([after.current_menu, after.row_version]).toEqual([b.current_menu, b.row_version]);
    expect((await sess('o1.admin')).current_menu).toBe('SA.QT');
  });

  it('ended sessions and sessions not seen for over 15 minutes are not listed; 5–15 minutes = idle', async () => {
    cookie = clerk;
    expect((await call('POST', '/api/v1/auth/logout')).status).toBe(200);
    await ageUser('o2.admin', 16 * 60);
    await ageUser('o1.admin', 10 * 60);
    cookie = provider;
    const r = await call('GET', '/api/v1/provider/online');
    const names = r.body.rows.map((x: { username: string }) => x.username);
    expect(names).not.toContain('o1.clerk');
    expect(names).not.toContain('o2.admin');
    expect(r.body.rows.find((x: { username: string }) => x.username === 'o1.admin')).toMatchObject({ state: 'idle' });
    expect(r.body.rows.filter((x: { username: string }) => x.username === 'o1.admin').every((x: { state: string }) => x.state === 'idle')).toBe(true);
    expect(r.body.online).toBe(1);   // เจ้าหน้าที่ที่กำลังดูหน้านี้
    expect(r.body.idle).toBe(r.body.rows.length - 1);
    // ลูกค้าที่ถูกระงับ = ไม่แสดง (session ใช้ไม่ได้แล้ว)
    await sql`UPDATE sys_tenant SET status = 'S' WHERE code = 'ONL1'`.execute(database.db);
    expect((await call('GET', '/api/v1/provider/online')).body.rows.map((x: { username: string }) => x.username)).toEqual(['admin']);
    await sql`UPDATE sys_tenant SET status = 'A' WHERE code = 'ONL1'`.execute(database.db);
  });
});
