import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db.js';
import { AppError, badRequest, forbidden, notFound, parse, requireAuth, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { decryptSecret, encryptSecret } from '../secret.js';
import { requireDemoForProvider, tenantIsDemo } from './auth.js';
import { noticeCustomer, publicBase } from './provider.js';
import { noteLoginFail } from '../alerts.js';
import { validIdleMinutes } from '@buddy/core';

/**
 * ความปลอดภัยการเข้าระบบ (T0.16) — ใส่รหัสผิด 5 ครั้งล็อก 15 นาที · ไม่บังคับเปลี่ยนรหัสตามรอบ
 * ยืนยันตัวตนสองขั้น: เดิมบังคับเฉพาะผู้ดูแลระบบ → HANDOFF 184 (เจ้าของ 24/11/2569 "ใช้แอปยืนยันตัวตน แต่ไม่อยากจะต้องมาใส่อีเมล์ให้ Cloudflare ทุกอีเมล์" · "ทำต่อเลย")
 *   บังคับ **ทุกผู้ใช้** (ผู้ดูแล ผู้ใช้ของลูกค้า ผู้ใช้ดูอย่างเดียว เจ้าหน้าที่ผู้ให้บริการ) — Buddy เป็นด่านเดียวแทน Cloudflare Access · ผู้ใช้เดิมที่ยังไม่ตั้งถูกพาไปหน้าตั้งค่าตอนเข้าระบบครั้งถัดไป
 * TOTP ตาม RFC 6238 (SHA-1, 6 หลัก, 30 วินาที — ใช้กับ Google/Microsoft Authenticator ได้) · กุญแจเข้ารหัสด้วยกุญแจหลักของเครื่องแม่ข่าย
 * BUDDY_REQUIRE_ADMIN_2FA=0 ปิดการบังคับ (ชื่อเดิมคงไว้ · ใช้กับชุดทดสอบ/เครื่องทดสอบอัตโนมัติเท่านั้น) — ค่าของลูกค้า "บังคับทุกผู้ใช้" (HANDOFF 146) ยังมีผลแม้ปิด
 */
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;
const ISSUER = 'Buddy Account';
/** บังคับยืนยันตัวตนสองขั้นทุกผู้ใช้ (ค่าเริ่มต้น) — ปิดได้เฉพาะชุดทดสอบด้วย BUDDY_REQUIRE_ADMIN_2FA=0 */
export const mfaForAll = () => process.env.BUDDY_REQUIRE_ADMIN_2FA !== '0';

/* ───────── TOTP ───────── */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf: Buffer): string {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out: number[] = [];
  for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
/** รหัส TOTP ของช่วงเวลา step (RFC 4226 dynamic truncation) */
export function totpAt(secret: Buffer, step: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 10 ** digits).padStart(digits, '0');
}
export const stepOf = (ms = Date.now()) => Math.floor(ms / 30_000);
/** ตรวจรหัส (ยอมเวลาเครื่องคลาดได้ ±1 ช่วง) — คืนช่วงที่ตรง หรือ null · ช่วงที่ใช้ไปแล้วใช้ซ้ำไม่ได้ */
export function verifyTotp(secret: Buffer, code: string, lastStep: number | null, now = Date.now()): number | null {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  for (const d of [0, -1, 1]) {
    const s = stepOf(now) + d;
    if (lastStep !== null && s <= lastStep) continue;
    const want = Buffer.from(totpAt(secret, s)), got = Buffer.from(c);
    if (timingSafeEqual(want, got)) return s;
  }
  return null;
}
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const normRecovery = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function newRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => { const h = randomBytes(5).toString('hex'); return `${h.slice(0, 5)}-${h.slice(5)}`; });
  return { codes, hashes: codes.map((c) => sha(normRecovery(c))) };
}

/* ───────── ข้อมูลความปลอดภัยของผู้ใช้ ───────── */
type Sec = { id: string; totp_secret_enc: string | null; totp_enabled: boolean; totp_last_step: string | null; totp_recovery: unknown; failed_logins: number; locked_until: string | null };
export async function secOf(db: Db, userId: string): Promise<Sec | undefined> {
  return db.selectFrom('sys_user_security').select(['id', 'totp_secret_enc', 'totp_enabled', 'totp_last_step', 'totp_recovery', 'failed_logins', 'locked_until'])
    .where('user_id', '=', userId).where('deleted_at', 'is', null).executeTakeFirst() as Promise<Sec | undefined>;
}
/**
 * ยืนยันตัวตนซ้ำก่อนทำงานสำคัญ (เช่น ลบบริษัท — HANDOFF 175): ผู้ใช้ที่เปิดยืนยันสองขั้นต้องป้อนรหัส 6 หลักจากแอป · ไม่ได้เปิด = ผ่าน
 */
export async function confirmSecondFactor(db: Db, userId: string, code: string | null | undefined) {
  const sec = await secOf(db, userId);
  if (!sec?.totp_enabled || !sec.totp_secret_enc) return;
  if (!code?.trim()) throw new AppError(400, 'MFA_REQUIRED', 'ป้อนรหัสยืนยันตัวตน 6 หลักจากแอปยืนยันตัวตน (บัญชีนี้เปิดยืนยันสองขั้น)');
  const secret = decryptSecret(sec.totp_secret_enc);
  const step = secret ? verifyTotp(base32Decode(secret), code.trim(), sec.totp_last_step === null ? null : Number(sec.totp_last_step)) : null;
  if (step === null) throw new AppError(400, 'MFA_INVALID', 'รหัสยืนยันตัวตนไม่ถูกต้อง — ใช้รหัส 6 หลักล่าสุดจากแอป (ตรวจเวลาในมือถือ)');
  await setSec(db, userId, { totp_last_step: String(step) });
}
export async function setSec(db: Db, userId: string, patch: Record<string, unknown>) {
  const cur = await secOf(db, userId);
  if (cur) await db.updateTable('sys_user_security').set(patch as never).where('id', '=', cur.id).execute();
  else await db.insertInto('sys_user_security').values({ user_id: userId, ...patch } as never).execute();
}
export const lockedUntil = (s: Sec | undefined) => (s?.locked_until && new Date(s.locked_until).getTime() > Date.now() ? new Date(s.locked_until) : null);
const hhmm = (d: Date) => d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
export function lockedError(until: Date) {
  return new AppError(423, 'ACCOUNT_LOCKED', `บัญชีถูกล็อกชั่วคราวเพราะใส่รหัสผิด ${MAX_FAILS} ครั้ง — ลองใหม่หลัง ${hhmm(until)} น. หรือให้ผู้ดูแลระบบปลดล็อก`);
}
/** นับครั้งที่ผิด · ครบ 5 ครั้งล็อก 15 นาที (คืนเวลาที่ล็อก) */
export async function registerFail(db: Db, userId: string, ip: string | undefined): Promise<Date | null> {
  await noteLoginFail(db, userId, ip);   // HANDOFF 207: บัญชีผู้ให้บริการใส่ผิดซ้ำ ๆ → แจ้งเตือน
  const cur = await secOf(db, userId);
  const n = (cur?.failed_logins ?? 0) + 1;
  if (n >= MAX_FAILS) {
    const until = new Date(Date.now() + LOCK_MINUTES * 60_000);
    await setSec(db, userId, { failed_logins: 0, locked_until: until.toISOString() });
    await logActivity(db, { companyId: null, userId }, { module: 'SYS', action: 'LOGIN_LOCKED', detail: { ip, minutes: LOCK_MINUTES } });
    return until;
  }
  await setSec(db, userId, { failed_logins: n });
  return null;
}
export async function clearFails(db: Db, userId: string) {
  const cur = await secOf(db, userId);
  if (cur && (cur.failed_logins || cur.locked_until)) await setSec(db, userId, { failed_logins: 0, locked_until: null });
}
export async function markPasswordChanged(db: Db, userId: string) { await setSec(db, userId, { password_changed_at: new Date().toISOString() }); }

/* ───────── เข้าระบบขั้นที่ 2 ───────── */
const pending = new Map<string, { userId: string; exp: number; workDate?: string; tries: number }>();
export function startSecondStep(userId: string, workDate?: string) {
  for (const [k, v] of pending) if (v.exp < Date.now()) pending.delete(k);
  const ticket = randomBytes(24).toString('base64url');
  pending.set(ticket, { userId, exp: Date.now() + 5 * 60_000, workDate, tries: 0 });
  return ticket;
}
/** ตรวจรหัสจากแอป (หรือรหัสสำรอง) ของการเข้าระบบที่รอขั้นที่ 2 — สำเร็จคืน userId */
export async function finishSecondStep(db: Db, ticket: string, code: string, ip: string | undefined): Promise<{ userId: string; workDate?: string; via: 'totp' | 'recovery' }> {
  const p = pending.get(ticket);
  if (!p || p.exp < Date.now()) { pending.delete(ticket); throw new AppError(401, 'MFA_EXPIRED', 'หมดเวลายืนยันตัวตน — เข้าสู่ระบบใหม่อีกครั้ง'); }
  const sec = await secOf(db, p.userId);
  const until = lockedUntil(sec);
  if (until) { pending.delete(ticket); throw lockedError(until); }
  if (!sec?.totp_enabled || !sec.totp_secret_enc) { pending.delete(ticket); throw new AppError(401, 'MFA_EXPIRED', 'เข้าสู่ระบบใหม่อีกครั้ง'); }
  const secret = decryptSecret(sec.totp_secret_enc);
  const step = secret ? verifyTotp(base32Decode(secret), code, sec.totp_last_step === null ? null : Number(sec.totp_last_step)) : null;
  if (step !== null) {
    await setSec(db, p.userId, { totp_last_step: String(step), failed_logins: 0, locked_until: null });
    pending.delete(ticket);
    return { userId: p.userId, workDate: p.workDate, via: 'totp' };
  }
  const hashes = Array.isArray(sec.totp_recovery) ? (sec.totp_recovery as string[]) : [];
  const h = sha(normRecovery(code));
  if (normRecovery(code).length === 10 && hashes.includes(h)) {
    await setSec(db, p.userId, { totp_recovery: JSON.stringify(hashes.filter((x) => x !== h)), failed_logins: 0, locked_until: null });
    pending.delete(ticket);
    await logActivity(db, { companyId: null, userId: p.userId }, { module: 'SYS', action: 'MFA_RECOVERY_USED', detail: { left: hashes.length - 1 } });
    return { userId: p.userId, workDate: p.workDate, via: 'recovery' };
  }
  p.tries++;
  const locked = await registerFail(db, p.userId, ip);
  if (locked) { pending.delete(ticket); throw lockedError(locked); }
  if (p.tries >= MAX_FAILS) pending.delete(ticket);
  throw new AppError(401, 'MFA_INVALID', 'รหัสยืนยันไม่ถูกต้อง — ใช้รหัส 6 หลักล่าสุดจากแอป (ตรวจเวลาในมือถือให้ตรง) หรือรหัสสำรอง');
}

/** ผู้ที่ต้องตั้งยืนยันตัวตนสองขั้นแต่ยังไม่ตั้ง ใช้ได้เฉพาะ API เหล่านี้ */
export const MFA_SETUP_ALLOWED = new Set(['GET /api/v1/auth/me', 'POST /api/v1/auth/logout', 'GET /api/v1/auth/2fa', 'POST /api/v1/auth/2fa/setup', 'POST /api/v1/auth/2fa/enable', 'GET /api/v1/menu', 'POST /api/v1/auth/password',
  // ลิงก์เชิญ (HANDOFF 184): เปิดจากเครื่องที่มี session ของผู้ใช้อื่นค้างอยู่ได้
  'GET /api/v1/invite/:token', 'POST /api/v1/invite/:token/accept']);
/** ผู้ใช้นี้ต้องมียืนยันตัวตนสองขั้นหรือไม่ (ทุกผู้ใช้ · หรือลูกค้าบังคับทุกผู้ใช้เมื่อชุดทดสอบปิดค่ากลาง) — กุญแจ API ไม่ผ่านด่านนี้ */
export const mfaRequiredFor = (a: AuthContext) => !a.emailSignin && (mfaForAll() || !!a.tenantRequireMfa);
export function checkMfaGate(req: FastifyRequest, method: string, url: string) {
  if (req.auth?.mfaSetupRequired && !MFA_SETUP_ALLOWED.has(`${method} ${url}`))
    throw new AppError(403, 'MFA_SETUP_REQUIRED', mfaForAll() ? 'ทุกผู้ใช้ต้องตั้งค่ายืนยันตัวตนสองขั้น (แอปในมือถือ) ก่อนใช้งาน — ทำตามขั้นตอนบนหน้าจอ' : 'กิจการของคุณกำหนดให้ทุกผู้ใช้ตั้งค่ายืนยันตัวตนสองขั้นก่อนใช้งาน — ทำตามขั้นตอนบนหน้าจอ');
}

export async function checkPassword(db: Db, userId: string, password: string) {
  const u = await db.selectFrom('sys_user').select('password_hash').where('id', '=', userId).executeTakeFirstOrThrow();
  if (!u.password_hash || !(await bcrypt.compare(password, u.password_hash))) throw badRequest('รหัสผ่านไม่ถูกต้อง');
}

export function securityRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/auth/2fa', async (req) => {
    const a = requireAuth(req);
    const s = await secOf(db, a.userId);
    return { enabled: !!s?.totp_enabled, required: mfaRequiredFor(a), recovery_left: Array.isArray(s?.totp_recovery) ? (s!.totp_recovery as string[]).length : 0 };
  });
  /** เริ่มตั้งค่า: สร้างกุญแจใหม่ (ยังไม่เปิดจนกว่าจะยืนยันรหัสจากแอป) */
  app.post('/api/v1/auth/2fa/setup', async (req) => {
    const a = requireAuth(req);
    const s = await secOf(db, a.userId);
    if (s?.totp_enabled) throw badRequest('เปิดยืนยันตัวตนสองขั้นอยู่แล้ว — ถ้าเปลี่ยนมือถือ ให้ปิดก่อนแล้วตั้งใหม่');
    const secret = base32Encode(randomBytes(20));
    await setSec(db, a.userId, { totp_secret_enc: encryptSecret(secret), totp_enabled: false, totp_last_step: null });
    const label = encodeURIComponent(`${ISSUER}:${a.username}`);
    return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30` };
  });
  /** ยืนยันรหัสจากแอป → เปิดใช้ + รหัสสำรอง 10 ชุด (แสดงครั้งเดียว) */
  app.post('/api/v1/auth/2fa/enable', async (req) => {
    const a = requireAuth(req);
    const { code } = parse(z.object({ code: z.string().trim().min(1, 'ป้อนรหัส 6 หลักจากแอป') }), req.body);
    const s = await secOf(db, a.userId);
    const secret = s?.totp_secret_enc ? decryptSecret(s.totp_secret_enc) : null;
    if (!s || !secret || s.totp_enabled) throw badRequest('เริ่มตั้งค่าใหม่อีกครั้ง');
    const step = verifyTotp(base32Decode(secret), code, null);
    if (step === null) throw badRequest('รหัสไม่ถูกต้อง — ตรวจว่าเพิ่มกุญแจในแอปถูกต้อง และเวลาในมือถือตรงกับเวลาจริง');
    const r = newRecoveryCodes();
    await setSec(db, a.userId, { totp_enabled: true, totp_enabled_at: new Date().toISOString(), totp_last_step: String(step), totp_recovery: JSON.stringify(r.hashes) });
    await logActivity(db, a, { module: 'SYS', action: 'MFA_ENABLE' });
    return { recovery_codes: r.codes };
  });
  app.post('/api/v1/auth/2fa/recovery', async (req) => {
    const a = requireAuth(req);
    const { password } = parse(z.object({ password: z.string().min(1, 'ป้อนรหัสผ่าน') }), req.body);
    await checkPassword(db, a.userId, password);
    const s = await secOf(db, a.userId);
    if (!s?.totp_enabled) throw badRequest('ยังไม่ได้เปิดยืนยันตัวตนสองขั้น');
    const r = newRecoveryCodes();
    await setSec(db, a.userId, { totp_recovery: JSON.stringify(r.hashes) });
    await logActivity(db, a, { module: 'SYS', action: 'MFA_RECOVERY_NEW' });
    return { recovery_codes: r.codes };
  });
  app.post('/api/v1/auth/2fa/disable', async (req) => {
    const a = requireAuth(req);
    const { password } = parse(z.object({ password: z.string().min(1, 'ป้อนรหัสผ่าน') }), req.body);
    await checkPassword(db, a.userId, password);
    await setSec(db, a.userId, { totp_secret_enc: null, totp_enabled: false, totp_enabled_at: null, totp_last_step: null, totp_recovery: null });
    await logActivity(db, a, { module: 'SYS', action: 'MFA_DISABLE' });
    return { ok: true, required: mfaRequiredFor(a) };
  });

  /**
   * ผู้ดูแลระบบของลูกค้า: "บังคับยืนยันตัวตนสองขั้นทุกผู้ใช้" (HANDOFF 146 · ค่าเริ่มต้น ปิด) — ตั้งที่ระดับลูกค้า (ผู้ใช้หนึ่งคนเข้าได้หลายบริษัทของลูกค้าเดียวกัน)
   * เปิดแล้ว: ผู้ใช้ที่ยังไม่ตั้งถูกพาไปหน้าตั้งค่าทันทีหลังเข้าระบบ (และคำขอถัดไปของ session ที่เปิดอยู่) · ไม่กระทบลูกค้ารายอื่นและเจ้าหน้าที่ผู้ให้บริการ
   */
  // HANDOFF 208: เจ้าหน้าที่ผู้ให้บริการ = ลูกค้าเจ้าของบริษัทที่เลือกอยู่ เฉพาะข้อมูลตัวอย่าง (is_demo) — หน้าผู้ใช้งานเหมือนที่ผู้ดูแลของลูกค้าเห็น · ลูกค้าจริง/ไม่ได้เลือกบริษัท = 403 PROVIDER_LOCKED
  const tenantAdmin = async (req: FastifyRequest) => {
    const a = requireAuth(req);
    if (a.isAdmin && a.isPlatform && !a.tenantId && !a.apiKeyId) {
      const tid = a.companyId ? (await db.selectFrom('sys_company').select('tenant_id').where('id', '=', a.companyId).executeTakeFirst())?.tenant_id ?? null : null;
      await requireDemoForProvider(db, a, tid);
      return { ...a, tenantId: tid! };
    }
    if (!a.isAdmin || !a.tenantId) throw forbidden('ตั้งได้เฉพาะผู้ดูแลระบบของลูกค้า — เข้าระบบด้วยผู้ดูแลของกิจการ');
    return { ...a, tenantId: a.tenantId };
  };
  const tenantSecurity = async (tid: string) => {
    const t = await db.selectFrom('sys_tenant').select(['require_mfa', 'single_session', 'idle_logout_minutes']).where('id', '=', tid).executeTakeFirstOrThrow();
    const u = (await sql<{ users: number; without: number }>`SELECT count(*)::int AS users, count(*) FILTER (WHERE NOT coalesce(s.totp_enabled, false) AND x.signin_method = 'T')::int AS without
        FROM sys_user x LEFT JOIN sys_user_security s ON s.user_id = x.id AND s.deleted_at IS NULL WHERE x.tenant_id = ${tid} AND x.deleted_at IS NULL AND x.status = 'A'`.execute(db)).rows[0]!;
    return { require_mfa: t.require_mfa, service_requires_mfa: mfaForAll(), single_session: t.single_session, idle_logout_minutes: t.idle_logout_minutes, users: u.users, without_mfa: u.without };
  };
  app.get('/api/v1/tenant/security', async (req) => tenantSecurity((await tenantAdmin(req)).tenantId));
  app.put('/api/v1/tenant/security', async (req) => {
    const a = await tenantAdmin(req);
    // ส่งเฉพาะข้อที่เปลี่ยน: บังคับยืนยันตัวตนสองขั้น และ/หรือ ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (16/12/2569)
    const b = parse(z.object({
      require_mfa: z.boolean().optional(),
      idle_logout_minutes: z.number().int().refine(validIdleMinutes, 'เลือกจำนวนนาทีจากรายการ (15 30 60 120 240 480 หรือ ไม่ออกเอง)').optional(),
    }), req.body);
    if (b.require_mfa !== undefined) {
      await db.updateTable('sys_tenant').set({ require_mfa: b.require_mfa, updated_by: a.userId }).where('id', '=', a.tenantId).execute();
      await logActivity(db, a, { module: 'SET.SEC', action: b.require_mfa ? 'TENANT_MFA_ON' : 'TENANT_MFA_OFF', table: 'sys_tenant', rowId: a.tenantId });
    }
    if (b.idle_logout_minutes !== undefined) {
      const old = (await db.selectFrom('sys_tenant').select('idle_logout_minutes').where('id', '=', a.tenantId).executeTakeFirstOrThrow()).idle_logout_minutes;
      await db.updateTable('sys_tenant').set({ idle_logout_minutes: b.idle_logout_minutes, updated_by: a.userId }).where('id', '=', a.tenantId).execute();
      await logActivity(db, a, { module: 'SET.SEC', action: 'TENANT_IDLE_LOGOUT', table: 'sys_tenant', rowId: a.tenantId, detail: { from: old, to: b.idle_logout_minutes } });
    }
    return tenantSecurity(a.tenantId);
  });

  /**
   * อีเมลผู้ติดต่อของบัญชี (HANDOFF 204 C3): ผู้ดูแลระบบของลูกค้าเปลี่ยนเอง — ผู้ให้บริการเปลี่ยนไม่ได้ (ลิงก์ตั้งรหัสผ่านที่ผู้ให้บริการสั่งส่งไปอีเมลนี้)
   * เปลี่ยน = แจ้งอีเมลเดิมและอีเมลใหม่ + จดเวลา (ลิงก์จากผู้ให้บริการไปอีเมลใหม่ได้หลัง 7 วัน)
   */
  app.get('/api/v1/tenant/contact', async (req) => {
    const a = await tenantAdmin(req);
    const t = await db.selectFrom('sys_tenant').select(['code', 'name', 'contact_email', 'contact_phone', sql<string | null>`contact_email_changed_at::text`.as('changed_at')]).where('id', '=', a.tenantId).executeTakeFirstOrThrow();
    return t;
  });
  app.put('/api/v1/tenant/contact', async (req) => {
    const a = await tenantAdmin(req);
    if (a.apiKeyId) throw forbidden('กุญแจ API เปลี่ยนอีเมลผู้ติดต่อไม่ได้');
    const b = parse(z.object({ contact_email: z.string().trim().email('อีเมลไม่ถูกต้อง').max(120), contact_phone: z.string().trim().max(60).nullable().optional().transform((v) => v || null), totp_code: z.string().trim().max(20).nullable().optional() }), req.body);
    const cur = await db.selectFrom('sys_tenant').select(['code', 'contact_email']).where('id', '=', a.tenantId).executeTakeFirstOrThrow();
    const changed = (cur.contact_email ?? '').toLowerCase() !== b.contact_email.toLowerCase();
    if (changed) await confirmSecondFactor(db, a.userId, b.totp_code);
    await db.updateTable('sys_tenant').set({ contact_email: b.contact_email, contact_phone: b.contact_phone ?? null, updated_by: a.userId, ...(changed ? { contact_email_changed_at: sql`now()` as never } : {}) }).where('id', '=', a.tenantId).execute();
    await logActivity(db, a, { module: 'SET.SEC', action: 'TENANT_CONTACT', table: 'sys_tenant', rowId: a.tenantId, detail: { email_changed: changed } });
    if (changed) {
      const when = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
      const lines = [`ผู้ดูแลระบบ ${a.username} เปลี่ยนอีเมลผู้ติดต่อของบัญชี ${cur.code} เป็น ${b.contact_email} เมื่อ ${when}`, 'อีเมลนี้ใช้รับลิงก์ตั้งรหัสผ่านและการแจ้งเตือนของบัญชี — ถ้าท่านไม่ได้เปลี่ยน โปรดแจ้งผู้ให้บริการทันที'];
      const base = publicBase(req);
      if (cur.contact_email) noticeCustomer(db, base, a.tenantId, `แจ้งเตือน: เปลี่ยนอีเมลผู้ติดต่อของบัญชี ${cur.code}`, lines, cur.contact_email);
      noticeCustomer(db, base, a.tenantId, `แจ้งเตือน: เปลี่ยนอีเมลผู้ติดต่อของบัญชี ${cur.code}`, lines, b.contact_email);
    }
    return { ok: true, changed };
  });

  /** ผู้ดูแล: ปลดล็อก / ล้างยืนยันตัวตนสองขั้นของผู้ใช้ในลูกค้าเดียวกัน (ผู้ให้บริการทำได้ทุกราย) */
  // HANDOFF 206: หน้าผู้ใช้งาน (/users/...) — ผู้ให้บริการทำกับผู้ใช้ของลูกค้าจริงไม่ได้ (403) · ศูนย์ผู้ให้บริการใช้ /provider/users/... (ลูกค้าจริง + แจ้งลูกค้าทางอีเมล)
  const target = async (a: AuthContext, id: string, provider: boolean) => {
    if (!a.isAdmin) throw forbidden('เฉพาะผู้ดูแลระบบ');
    if (provider && (!a.isPlatform || a.apiKeyId)) throw forbidden('เฉพาะเจ้าหน้าที่ผู้ให้บริการโปรแกรม');
    const u = await db.selectFrom('sys_user').select(['id', 'username', 'tenant_id']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!u || (!a.isPlatform && u.tenant_id !== a.tenantId) || (provider && !u.tenant_id)) throw notFound('ผู้ใช้');
    if (!provider && u.tenant_id) await requireDemoForProvider(db, a, u.tenant_id);
    return u;
  };
  for (const base of ['/api/v1/users', '/api/v1/provider/users']) {
  const provider = base.includes('/provider/');
  app.post(`${base}/:id/unlock`, async (req) => {
    const a = requireAuth(req);
    const u = await target(a, parse(z.object({ id: z.string().uuid() }), req.params).id, provider);
    await setSec(db, u.id, { failed_logins: 0, locked_until: null });
    await logActivity(db, a, { module: 'SET.SEC', action: 'USER_UNLOCK', docNo: u.username, table: 'sys_user', rowId: u.id });
    return { ok: true };
  });
  app.post(`${base}/:id/reset-2fa`, async (req) => {
    const a = requireAuth(req);
    const u = await target(a, parse(z.object({ id: z.string().uuid() }), req.params).id, provider);
    if (u.id === a.userId) throw badRequest('ล้างของตัวเองไม่ได้ — ใช้ บัญชีของฉัน › ยืนยันตัวตนสองขั้น');
    await setSec(db, u.id, { totp_secret_enc: null, totp_enabled: false, totp_enabled_at: null, totp_last_step: null, totp_recovery: null });
    // มือถือหาย: ล้างมือถือที่ผูกเข้าด้วยสแกนนิ้ว/ใบหน้า (passkey · 13/12/2569) ไปด้วย
    await sql`UPDATE sys_user_passkey SET deleted_at = now() WHERE user_id = ${u.id} AND deleted_at IS NULL`.execute(db);
    await sql`UPDATE sys_session SET ended_at = now() WHERE user_id = ${u.id} AND ended_at IS NULL`.execute(db);
    await logActivity(db, a, { module: 'SET.SEC', action: 'USER_RESET_2FA', docNo: u.username, table: 'sys_user', rowId: u.id });
    // HANDOFF 204 ข้อ d1: ผู้ให้บริการล้าง 2FA ของผู้ใช้ลูกค้าจริง → แจ้งลูกค้าทางอีเมลผู้ติดต่อ
    if (a.isPlatform && u.tenant_id && !(await tenantIsDemo(db, u.tenant_id))) noticeCustomer(db, publicBase(req), u.tenant_id, `แจ้งเตือน: ล้างการยืนยันตัวตนสองขั้นของ ${u.username}`, [
      `เจ้าหน้าที่ผู้ให้บริการ Buddy Account ล้างการยืนยันตัวตนสองขั้น (รหัส 6 หลักจากแอปในมือถือ) ของผู้ใช้ ${u.username} เมื่อ ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`,
      'ผู้ใช้ต้องตั้งการยืนยันตัวตนสองขั้นใหม่เมื่อเข้าระบบครั้งถัดไป — ถ้าท่านไม่ได้ขอ โปรดแจ้งผู้ให้บริการทันที']);
    return { ok: true };
  });
  }
}
