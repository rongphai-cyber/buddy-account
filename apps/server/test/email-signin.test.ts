/**
 * เข้าระบบด้วยรหัสผ่าน + รหัส 6 หลักทางอีเมล และลืมรหัสผ่าน (เจ้าของ 16/12/2569
 * "ใช้รหัส Password and Send OTP แทน Google, MS Authen … Admin ของลูกค้ายังคงต้องเข้าแบบเดิม"
 * "Admin ของลูกค้าเป็นผู้กำหนดให้ และสามารถ Reset ให้พนักงานได้ถ้าลืมรหัสผ่าน หรือยกเลิกได้ หรือห้ามใช้งานได้")
 * - ผู้ดูแลตั้งอีเมล + วิธี E ให้พนักงาน · กลุ่ม ADMIN ใช้วิธี E ไม่ได้ · วิธี E ต้องมีอีเมล
 * - เข้าระบบ: รหัสผ่านถูก → รหัสทางอีเมล → session · ผิด 5 ครั้งต้องขอใหม่ · ขอใหม่หลัง 60 วินาที · ใส่ถูก = ยืนยันอีเมล · ไม่ต้องตั้ง Authenticator
 * - ลืมรหัสผ่าน: ตอบเหมือนกันทุกรหัสผู้ใช้ · เฉพาะอีเมลที่ยืนยันแล้ว · ผู้ดูแลต้องใส่รหัสจาก Authenticator ด้วย · แจ้งอีเมลผู้ติดต่อ · ออกจากทุกเครื่อง
 * - ลบผู้ใช้: เฉพาะที่ระงับแล้ว · ข้ามลูกค้าไม่ได้ · ลบตัวเองไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';
import { flushMail, memoryMail, setMailDriver } from '../src/mail/index.js';
import { base32Decode, stepOf, totpAt } from '../src/modules/security.js';
import { resetEmailCodes } from '../src/modules/email-code.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  const r = await app.inject({ method, url, payload: body as object, headers });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : r.body };
}
const as = async (u: string, p: string) => {
  cookie = '';
  const r = await call('POST', '/api/v1/auth/login', { username: u, password: p });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
/** รหัส 6 หลักในอีเมลฉบับล่าสุดถึงที่อยู่นี้ */
const codeTo = (to: string) => {
  const m = [...memoryMail.outbox].reverse().find((x) => x.to.includes(to));
  return m?.text.match(/รหัส: (\d{6})/)?.[1] ?? null;
};
const wrong = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, '0');
/** ย้อนเวลาส่งของตั๋วไม่ได้จากภายนอก — ชุดทดสอบรอ 60 วินาทีไม่ไหว จึงเลื่อน Date.now */
const later = async <T>(sec: number, f: () => Promise<T>) => { const real = Date.now; Date.now = () => real() + sec * 1000; try { return await f(); } finally { Date.now = real; } };

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
  setMailDriver(memoryMail.driver);
}, 120_000);
afterAll(async () => { setMailDriver(null); process.env.BUDDY_REQUIRE_ADMIN_2FA = '0'; await app?.close(); await database?.close(); });

describe('รหัสผ่าน + รหัสทางอีเมล · ลืมรหัสผ่าน · ลบผู้ใช้', () => {
  const ids: Record<string, string> = {};

  it('ผู้ดูแลตั้งอีเมลและวิธีเข้าระบบให้พนักงาน — กลุ่ม ADMIN ใช้วิธีอีเมลไม่ได้ · วิธีอีเมลต้องมีอีเมล', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const code of ['EMA', 'EMB']) expect((await call('POST', '/api/v1/tenants', { is_demo: true, code, name: `ลูกค้า ${code}`, admin_username: `${code.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${code}`, admin_password: 'passA1234', contact_email: `${code.toLowerCase()}@contact.test` })).status).toBeLessThan(300);
    const tenants = (await call('GET', '/api/v1/tenants')).body;
    ids.tA = tenants.find((t: { code: string }) => t.code === 'EMA').id;
    await as('emb.admin', 'passA1234');
    const coB = (await call('POST', '/api/v1/companies', { code: 'EMB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/users', { username: 'emb.staff', display_name: 'พนักงาน B', password: 'staffB1234', companies: [coB] })).status).toBe(200);
    ids.staffB = (await call('GET', '/api/v1/users')).body.users.find((u: { username: string }) => u.username === 'emb.staff').id;

    await as('ema.admin', 'passA1234');
    const co = (await call('POST', '/api/v1/companies', { code: 'EMA1', name_th: 'บริษัท เอ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    ids.co = co;
    const noMail = await call('POST', '/api/v1/users', { username: 'ema.staff', display_name: 'พนักงาน A', password: 'staffA1234', companies: [co], signin_method: 'E' });
    expect([noMail.status, noMail.body.error?.message]).toEqual([400, expect.stringMatching(/ต้องใส่อีเมล/)]);
    const bad = await call('POST', '/api/v1/users', { username: 'ema.staff', display_name: 'พนักงาน A', password: 'staffA1234', companies: [co], email: 'not-mail', signin_method: 'E' });
    expect(bad.status).toBe(400);
    const ok = await call('POST', '/api/v1/users', { username: 'ema.staff', display_name: 'พนักงาน A', password: 'staffA1234', companies: [co], email: 'Staff.A@Mail.test', signin_method: 'E' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const list = (await call('GET', '/api/v1/users')).body;
    const st = list.users.find((u: { username: string }) => u.username === 'ema.staff');
    expect([st.email, st.signin_method, st.email_verified]).toEqual(['staff.a@mail.test', 'E', false]);
    ids.staff = st.id;
    const admin = list.users.find((u: { username: string }) => u.username === 'ema.admin');
    ids.adminA = admin.id;
    const adminGroup = list.groups.find((g: { code: string }) => g.code === 'ADMIN').id;
    const toAdmin = await call('PUT', `/api/v1/users/${ids.staff}`, { username: 'ema.staff', display_name: 'พนักงาน A', user_group_id: adminGroup, companies: [co] });
    expect([toAdmin.status, toAdmin.body.error?.message]).toEqual([400, expect.stringMatching(/ผู้ดูแลระบบ.*Authenticator/)]);
    // ข้ามลูกค้า: แก้/ลบผู้ใช้ของลูกค้าอื่นไม่ได้
    expect((await call('PUT', `/api/v1/users/${ids.staffB}`, { username: 'emb.staff', display_name: 'x', companies: [], email: 'evil@mail.test', signin_method: 'E' })).status).toBe(404);
    expect((await call('DELETE', `/api/v1/users/${ids.staffB}`)).status).toBe(404);
  });

  it('เข้าระบบ: รหัสผ่านถูก → รหัสทางอีเมล → เข้าได้ · ใส่ถูก = ยืนยันอีเมล · ไม่ต้องตั้ง Authenticator แม้บังคับทุกผู้ใช้', async () => {
    process.env.BUDDY_REQUIRE_ADMIN_2FA = '1';
    try {
      memoryMail.outbox = [];
      cookie = '';
      const r = await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'staffA1234' });
      expect([r.status, r.body.need_email_code, r.body.email]).toEqual([200, true, 'st***@mail.test']);
      expect(cookie).toBe('');
      const code = codeTo('staff.a@mail.test')!;
      expect(code).toMatch(/^\d{6}$/);
      expect(memoryMail.outbox.at(-1)!.subject).toContain(code);
      // สองภาษา (เจ้าของ 16/12/2569)
      expect(memoryMail.outbox.at(-1)!.subject).toContain('is your Buddy Account sign-in code');
      expect(memoryMail.outbox.at(-1)!.text).toContain(`Code: ${code}`);
      // ขอใหม่ทันทีไม่ได้ · หลัง 60 วินาทีได้ (รหัสเดิมใช้ไม่ได้)
      expect((await call('POST', '/api/v1/auth/email-code/resend', { ticket: r.body.ticket })).body.error?.message).toMatch(/ในอีก \d+ วินาที/);
      expect((await later(61, () => call('POST', '/api/v1/auth/email-code/resend', { ticket: r.body.ticket }))).status).toBe(200);
      const code2 = codeTo('staff.a@mail.test')!;
      if (code2 !== code) expect((await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code })).status).toBe(401);
      const ok = await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code: code2 });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      const me = await call('GET', '/api/v1/auth/me');
      expect([me.status, me.body.user.username]).toEqual([200, 'ema.staff']);
      // พนักงานวิธีอีเมลใช้งานได้เลย (ไม่ติดด่าน "ต้องตั้ง Authenticator")
      expect((await call('GET', '/api/v1/auth/2fa')).body.required).toBe(false);
      expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
      // ใช้ตั๋วซ้ำไม่ได้
      expect((await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code: code2 })).status).toBe(401);
      const v = await database.db.selectFrom('sys_user').select(['email_verified_at']).where('id', '=', ids.staff!).executeTakeFirstOrThrow();
      expect(v.email_verified_at).not.toBeNull();
      // ผู้ดูแลของลูกค้ายังเข้าแบบเดิม (ต้องตั้ง Authenticator)
      const ad = await as('ema.admin', 'passA1234');
      expect(ad.need_email_code).toBeUndefined();
      expect((await call('GET', '/api/v1/auth/2fa')).body.required).toBe(true);
    } finally { process.env.BUDDY_REQUIRE_ADMIN_2FA = '0'; }
  });

  it('ใส่รหัสผิด: บอกจำนวนครั้งที่เหลือ · ครบ 5 ครั้งล็อกบัญชี · รหัสผ่านผิดไม่ส่งอีเมล', async () => {
    memoryMail.outbox = [];
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'nope-nope-1' })).status).toBe(401);
    expect(memoryMail.outbox.length).toBe(0);
    const r = await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'staffA1234' });
    const code = codeTo('staff.a@mail.test')!;
    // รหัสผ่านผิดก่อนหน้านับรวมการล็อกบัญชี — ล้างก่อน แล้วนับเฉพาะรหัสอีเมลผิด
    await database.db.updateTable('sys_user_security').set({ failed_logins: 0, locked_until: null }).where('user_id', '=', ids.staff!).execute();
    for (let i = 0; i < 4; i++) expect((await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code: wrong(code) })).body.error?.message).toMatch(new RegExp(`ใส่ได้อีก ${4 - i} ครั้ง`));
    // ครั้งที่ 5 = ล็อกบัญชี 15 นาที (กติกาเดียวกับรหัสผ่านผิด) และตั๋วนี้ใช้ไม่ได้อีก
    expect((await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code: wrong(code) })).status).toBe(423);
    await database.db.updateTable('sys_user_security').set({ failed_logins: 0, locked_until: null }).where('user_id', '=', ids.staff!).execute();
    const after = await call('POST', '/api/v1/auth/login/email', { ticket: r.body.ticket, code });
    expect(after.status).toBe(401);
    await database.db.updateTable('sys_user_security').set({ failed_logins: 0, locked_until: null }).where('user_id', '=', ids.staff!).execute();
  });

  it('ลืมรหัสผ่าน: ตอบเหมือนกันทุกรหัสผู้ใช้ · ส่งเฉพาะอีเมลที่ยืนยันแล้ว · ตั้งใหม่แล้วออกจากทุกเครื่อง + แจ้งผู้ติดต่อ', async () => {
    resetEmailCodes();
    memoryMail.outbox = [];
    await as('ema.admin', 'passA1234');
    const adminCookie = cookie;
    cookie = '';
    const ghost = await call('POST', '/api/v1/auth/forgot', { username: 'nobody.here' });
    const unverified = await call('POST', '/api/v1/auth/forgot', { username: 'emb.staff' });
    const real = await call('POST', '/api/v1/auth/forgot', { username: 'EMA.staff' });
    for (const x of [ghost, unverified, real]) expect([x.status, Object.keys(x.body).sort()]).toEqual([200, ['minutes', 'resend_after', 'ticket']]);
    expect(memoryMail.outbox.map((m) => m.to[0])).toEqual(['staff.a@mail.test']);
    const code = codeTo('staff.a@mail.test')!;
    expect((await call('POST', '/api/v1/auth/forgot/reset', { ticket: ghost.body.ticket, code, new_password: 'newPass1234' })).status).toBe(401);
    expect((await call('POST', '/api/v1/auth/forgot/reset', { ticket: real.body.ticket, code, new_password: '123' })).status).toBe(400);
    const ok = await call('POST', '/api/v1/auth/forgot/reset', { ticket: real.body.ticket, code, new_password: 'newPass1234' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    await flushMail();
    const note = memoryMail.outbox.find((m) => m.to.includes('ema@contact.test'));
    expect(note?.subject).toMatch(/ema\.staff ตั้งรหัสผ่านใหม่เอง/);
    expect(note?.text).toContain('User ema.staff set a new password');
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'staffA1234' })).status).toBe(401);
    expect((await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'newPass1234' })).body.need_email_code).toBe(true);
    const log = await database.db.selectFrom('sys_activity_log').select('action').where('row_id', '=', ids.staff!).where('action', '=', 'RESET_PASSWORD_SELF').execute();
    expect(log.length).toBe(1);
    cookie = adminCookie;
  });

  it('ผู้ดูแลลืมรหัสผ่าน: ต้องใส่รหัสจากอีเมลและรหัสจาก Authenticator', async () => {
    await as('ema.admin', 'passA1234');
    const s = await call('POST', '/api/v1/auth/2fa/setup');
    const secret = base32Decode(s.body.secret);
    expect((await call('POST', '/api/v1/auth/2fa/enable', { code: totpAt(secret, stepOf()) })).status).toBe(200);
    // อีเมลของผู้ดูแลเอง (ตั้งที่หน้าผู้ใช้ — ผู้ดูแลแก้ตัวเองได้) แล้วยืนยันในฐานข้อมูล (ผู้ดูแลไม่ได้เข้าด้วยรหัสอีเมล)
    const me = (await call('GET', '/api/v1/users')).body.users.find((u: { id: string }) => u.id === ids.adminA);
    expect((await call('PUT', `/api/v1/users/${ids.adminA}`, { username: me.username, display_name: me.display_name, user_group_id: me.user_group_id, companies: me.companies, email: 'boss@mail.test' })).status).toBe(200);
    await database.db.updateTable('sys_user').set({ email_verified_at: new Date().toISOString() as never }).where('id', '=', ids.adminA!).execute();
    memoryMail.outbox = [];
    cookie = '';
    const f = await call('POST', '/api/v1/auth/forgot', { username: 'ema.admin' });
    const code = codeTo('boss@mail.test')!;
    const need = await call('POST', '/api/v1/auth/forgot/reset', { ticket: f.body.ticket, code, new_password: 'bossNew1234' });
    expect([need.status, need.body.error?.code]).toEqual([400, 'NEED_TOTP']);
    const badTotp = await call('POST', '/api/v1/auth/forgot/reset', { ticket: f.body.ticket, code, new_password: 'bossNew1234', totp_code: '000000' });
    expect(badTotp.status).toBe(400);
    await new Promise((r) => setTimeout(r, 5));
    const ok = await call('POST', '/api/v1/auth/forgot/reset', { ticket: f.body.ticket, code, new_password: 'bossNew1234', totp_code: totpAt(secret, stepOf() + 1) });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const login = await call('POST', '/api/v1/auth/login', { username: 'ema.admin', password: 'bossNew1234' });
    expect(login.body.need_totp).toBe(true);
    await database.db.updateTable('sys_user_security').set({ totp_enabled: false, totp_secret_enc: null }).where('user_id', '=', ids.adminA!).execute();
  });

  it('เปลี่ยนอีเมล = ต้องยืนยันใหม่ · ลบผู้ใช้ได้เฉพาะที่ระงับแล้ว · ลบตัวเองไม่ได้ · รหัสผู้ใช้ว่างให้ใช้ใหม่', async () => {
    await as('ema.admin', 'bossNew1234');
    const st = (await call('GET', '/api/v1/users')).body.users.find((u: { id: string }) => u.id === ids.staff);
    const base = { username: st.username, display_name: st.display_name, user_group_id: st.user_group_id, companies: st.companies };
    expect((await call('PUT', `/api/v1/users/${ids.staff}`, { ...base, email: 'new.a@mail.test' })).status).toBe(200);
    const after = (await call('GET', '/api/v1/users')).body.users.find((u: { id: string }) => u.id === ids.staff);
    expect([after.email, after.email_verified, after.signin_method]).toEqual(['new.a@mail.test', false, 'E']);
    // ล้างอีเมลขณะใช้วิธีอีเมลไม่ได้
    expect((await call('PUT', `/api/v1/users/${ids.staff}`, { ...base, email: '' })).status).toBe(400);
    const notOff = await call('DELETE', `/api/v1/users/${ids.staff}`);
    expect([notOff.status, notOff.body.error?.message]).toEqual([400, expect.stringMatching(/ระงับ/)]);
    expect((await call('DELETE', `/api/v1/users/${ids.adminA}`)).status).toBe(400);
    expect((await call('PUT', `/api/v1/users/${ids.staff}`, { ...base, status: 'I' })).status).toBe(200);
    expect((await call('DELETE', `/api/v1/users/${ids.staff}`)).status).toBe(200);
    expect((await call('GET', '/api/v1/users')).body.users.some((u: { id: string }) => u.id === ids.staff)).toBe(false);
    const log = await database.db.selectFrom('sys_activity_log').select('doc_no').where('action', '=', 'DELETE_USER').execute();
    expect(log.map((x) => x.doc_no)).toEqual(['ema.staff']);
    expect((await call('POST', '/api/v1/users', { username: 'ema.staff', display_name: 'พนักงานใหม่', password: 'staffA1234', companies: [ids.co] })).status).toBe(200);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'ema.staff', password: 'newPass1234' })).status).toBe(401);
  });
  it('ลิงก์เชิญ: ผู้ใช้มีอีเมล = ส่งลิงก์ + รหัสผู้ใช้ทางอีเมล · เปิดลิงก์ = ยืนยันอีเมล · ไม่มีอีเมล = ไม่ส่ง', async () => {
    await as('ema.admin', 'bossNew1234');
    memoryMail.outbox = [];
    expect((await call('POST', '/api/v1/users', { username: 'ema.new', display_name: 'พนักงานใหม่', invite: true, companies: [ids.co], email: 'new.hire@mail.test', signin_method: 'E' })).status).toBe(200);
    const nu = (await call('GET', '/api/v1/users')).body.users.find((x: { username: string }) => x.username === 'ema.new');
    const link = await call('POST', `/api/v1/users/${nu.id}/invite`);
    expect([link.status, link.body.emailed_to, link.body.email_sent, link.body.signin_method]).toEqual([200, 'ne***@mail.test', true, 'E']);
    const m = memoryMail.outbox.find((x) => x.to.includes('new.hire@mail.test'))!;
    expect(m.subject).toContain('ema.new');
    expect(m.text).toContain(link.body.url);
    expect(m.text).toMatch(/รหัสผู้ใช้ของคุณ: ema\.new/);
    expect(m.text).toContain('Your user ID: ema.new');
    expect(m.subject).toContain('Invitation to Buddy Account');
    cookie = '';
    const token = link.body.url.split('/invite/')[1];
    expect((await call('GET', `/api/v1/invite/${token}`)).body.signin).toBe('email');
    const acc = await call('POST', `/api/v1/invite/${token}/accept`, { password: 'hirePass1234' });
    // พนักงานวิธีอีเมล: ตั้งรหัสผ่านแล้วไม่เข้าระบบให้ — เข้าเองด้วยรหัสทางอีเมล
    expect([acc.status, acc.body.signin, cookie]).toEqual([200, 'email', '']);
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(401);
    const li = await call('POST', '/api/v1/auth/login', { username: 'ema.new', password: 'hirePass1234' });
    expect([li.status, li.body.need_email_code]).toEqual([200, true]);
    const v = await database.db.selectFrom('sys_user').select('email_verified_at').where('id', '=', nu.id as string).executeTakeFirstOrThrow();
    expect(v.email_verified_at).not.toBeNull();
    // ไม่มีอีเมล: ได้ลิงก์อย่างเดียว ไม่ส่งอีเมล
    await as('ema.admin', 'bossNew1234');
    memoryMail.outbox = [];
    expect((await call('POST', '/api/v1/users', { username: 'ema.nomail', display_name: 'ไม่มีอีเมล', invite: true, companies: [ids.co] })).status).toBe(200);
    const nm = (await call('GET', '/api/v1/users')).body.users.find((x: { username: string }) => x.username === 'ema.nomail');
    const l2 = await call('POST', `/api/v1/users/${nm.id}/invite`);
    expect([l2.status, l2.body.emailed_to, l2.body.email_sent]).toEqual([200, null, null]);
    expect(memoryMail.outbox.length).toBe(0);
  });
});
