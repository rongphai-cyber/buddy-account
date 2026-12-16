import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { sql } from 'kysely';
import { z } from 'zod';
import { passwordProblem } from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, badRequest, parse } from '../http.js';
import { logActivity } from '../audit.js';
import { rateLimit, requireHuman } from '../botguard.js';
import { mailCustomer, maskEmail, noticeCustomer, publicBase } from './provider.js';
import { confirmSecondFactor, lockedError, lockedUntil, registerFail, secOf, setSec } from './security.js';

/**
 * รหัส 6 หลักทางอีเมล (เจ้าของ 16/12/2569 "ใช้รหัส Password and Send OTP แทน Google, MS Authen … Admin ของลูกค้ายังคงต้องเข้าแบบเดิม")
 * - เข้าระบบ: พนักงานที่ผู้ดูแลของลูกค้าตั้งวิธี E (sys_user.signin_method) — รหัสผ่านถูกแล้วส่งรหัสไปอีเมลของผู้ใช้ · ผู้ดูแลระบบใช้ Authenticator เสมอ
 * - ลืมรหัสผ่าน: ส่งรหัสไปอีเมลที่ยืนยันแล้ว → ตั้งรหัสผ่านใหม่ · ผู้ดูแลระบบต้องใส่รหัสจาก Authenticator ด้วย · แจ้งอีเมลผู้ติดต่อของลูกค้า
 * รหัสใช้ได้ 10 นาที ครั้งเดียว · ขอใหม่ได้หลัง 60 วินาที · ผิด 5 ครั้งต้องขอรหัสใหม่ · เก็บในหน่วยความจำเหมือนขั้นที่ 2 ของ Authenticator (เริ่มเครื่องใหม่ = ขอรหัสใหม่)
 */
export const CODE_MINUTES = 10;
export const RESEND_SECONDS = 60;
export const CODE_TRIES = 5;
const SENDS_PER_TICKET = 5;
const SENDS_PER_USER_DAY = 20;

type Purpose = 'login' | 'reset';
interface Pending { userId: string | null; purpose: Purpose; email: string; hash: string; exp: number; sentAt: number; tries: number; sends: number; workDate?: string }
const store = new Map<string, Pending>();
const sentByUser = new Map<string, number[]>();
/** ชุดทดสอบ: รหัสล่าสุดที่ส่ง (อ่านจากกล่องขาออกก็ได้ — ใช้กรณีส่งไม่สำเร็จ) */
export function resetEmailCodes() { store.clear(); sentByUser.clear(); }

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const codeHash = (ticket: string, code: string) => sha(`${ticket}|${code}`);
function prune() { const now = Date.now(); for (const [k, v] of store) if (v.exp < now) store.delete(k); }

const MAIL_SUBJECT: Record<Purpose, (code: string) => string> = {
  login: (c) => `${c} คือรหัสเข้าระบบ Buddy Account / is your Buddy Account sign-in code`,
  reset: (c) => `${c} คือรหัสตั้งรหัสผ่านใหม่ Buddy Account / is your Buddy Account password reset code`,
};
/** อีเมลสองภาษา: ไทยก่อน ตามด้วยอังกฤษ (เจ้าของ 16/12/2569 "ขออีเมล์เป็นภาษาอังกฤษด้วย") */
function mailLines(p: Pending, code: string, username: string) {
  const what = p.purpose === 'login' ? 'เข้าระบบ' : 'ตั้งรหัสผ่านใหม่';
  const en = p.purpose === 'login' ? 'sign in' : 'reset the password';
  return [`รหัสยืนยันสำหรับ${what}ของผู้ใช้ ${username}`, '', `รหัส: ${code}`, '',
    `ใช้ได้ภายใน ${CODE_MINUTES} นาที และใช้ได้ครั้งเดียว — อย่าบอกรหัสนี้กับผู้อื่น เจ้าหน้าที่ไม่มีวันขอรหัสนี้`,
    'ถ้าคุณไม่ได้ขอรหัสนี้ ไม่ต้องทำอะไร และแจ้งผู้ดูแลระบบของกิจการ (อาจมีผู้รู้รหัสผ่านของคุณ — ควรเปลี่ยนรหัสผ่าน)', '',
    '———',
    `Verification code to ${en} for user ${username}`, '', `Code: ${code}`, '',
    `Valid for ${CODE_MINUTES} minutes, one use only — do not share this code with anyone. Our staff will never ask for it.`,
    'If you did not request this code, do nothing and tell your business administrator (someone may know your password — please change it).', '',
    'Buddy Account — WTS Solutions'];
}

/** ส่งรหัสใหม่ของตั๋วนี้ — ส่งไม่สำเร็จ = false (ผู้เรียกตัดสินใจว่าจะบอกผู้ใช้หรือไม่) */
async function deliver(db: Db, base: string, ticket: string, p: Pending, username: string): Promise<boolean> {
  const now = Date.now();
  if (p.userId) {
    const day = (sentByUser.get(p.userId) ?? []).filter((t) => now - t < 86400_000);
    if (day.length >= SENDS_PER_USER_DAY) throw new AppError(429, 'CODE_LIMIT', `ขอรหัสทางอีเมลครบ ${SENDS_PER_USER_DAY} ครั้งใน 24 ชั่วโมงแล้ว — ให้ผู้ดูแลระบบส่งลิงก์ตั้งรหัสผ่าน หรือรอวันพรุ่งนี้`);
    day.push(now); sentByUser.set(p.userId, day);
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  p.hash = codeHash(ticket, code); p.exp = now + CODE_MINUTES * 60_000; p.sentAt = now; p.tries = 0; p.sends++;
  if (!p.userId) return true; // ตั๋วหลอก (ลืมรหัสผ่านของรหัสผู้ใช้ที่ไม่มีอีเมลยืนยัน) — ไม่ส่งอะไร
  const r = await mailCustomer(db, base, p.email, MAIL_SUBJECT[p.purpose](code), mailLines(p, code, username));
  await logActivity(db, { companyId: null, userId: p.userId }, { module: 'SYS', action: p.purpose === 'login' ? 'EMAIL_CODE_LOGIN' : 'EMAIL_CODE_RESET', detail: { to: maskEmail(p.email), status: r.status, note: r.note } });
  return r.status === 'S';
}
const MAIL_FAILED = 'ส่งอีเมลรหัสยืนยันไม่สำเร็จ — ลองอีกครั้งในอีกสักครู่ ถ้ายังไม่ได้ ให้ผู้ดูแลระบบเปลี่ยนวิธีเข้าระบบของคุณเป็นแอป Authenticator ชั่วคราว';

/** เริ่มขั้นรหัสทางอีเมลของการเข้าระบบ (รหัสผ่านถูกแล้ว) — คืนตั๋วและอีเมลแบบปิดบางส่วน */
export async function startEmailLogin(db: Db, req: FastifyRequest, u: { id: string; username: string; email: string }, workDate?: string) {
  prune();
  const ticket = randomBytes(24).toString('base64url');
  const p: Pending = { userId: u.id, purpose: 'login', email: u.email, hash: '', exp: 0, sentAt: 0, tries: 0, sends: 0, workDate };
  store.set(ticket, p);
  if (!(await deliver(db, publicBase(req), ticket, p, u.username))) { store.delete(ticket); throw new AppError(503, 'MAIL_FAILED', MAIL_FAILED); }
  return { need_email_code: true as const, ticket, email: maskEmail(u.email), resend_after: RESEND_SECONDS, minutes: CODE_MINUTES };
}

/** ตรวจรหัสของตั๋ว — ถูก = ลบตั๋ว คืนข้อมูล · ผิด = นับครั้ง (ครบ 5 ครั้งต้องขอรหัสใหม่) */
function checkCode(ticket: string, purpose: Purpose, code: string): Pending {
  const p = store.get(ticket);
  if (!p || p.purpose !== purpose) throw new AppError(401, 'CODE_EXPIRED', purpose === 'login' ? 'หมดเวลายืนยันตัวตน — เข้าสู่ระบบใหม่อีกครั้ง' : 'หมดเวลา — กด "ลืมรหัสผ่าน" แล้วขอรหัสใหม่อีกครั้ง');
  if (p.exp < Date.now()) throw new AppError(401, 'CODE_OLD', `รหัสหมดอายุแล้ว (ใช้ได้ ${CODE_MINUTES} นาที) — กด "ส่งรหัสใหม่"`);
  if (p.tries >= CODE_TRIES) throw new AppError(401, 'CODE_TRIES', `ใส่รหัสผิดครบ ${CODE_TRIES} ครั้ง — กด "ส่งรหัสใหม่" แล้วใช้รหัสในอีเมลฉบับล่าสุด`);
  const want = Buffer.from(p.hash, 'hex');
  const got = Buffer.from(codeHash(ticket, code.replace(/\s+/g, '')), 'hex');
  if (!p.userId || want.length !== got.length || !timingSafeEqual(want, got)) {
    p.tries++;
    const left = CODE_TRIES - p.tries;
    throw new AppError(401, 'CODE_INVALID', left > 0 ? `รหัสไม่ถูกต้อง — ใช้รหัส 6 หลักในอีเมลฉบับล่าสุด (ใส่ได้อีก ${left} ครั้ง)` : `ใส่รหัสผิดครบ ${CODE_TRIES} ครั้ง — กด "ส่งรหัสใหม่" แล้วใช้รหัสในอีเมลฉบับล่าสุด`);
  }
  store.delete(ticket);
  return p;
}

/** ขั้นที่ 2 แบบอีเมลของการเข้าระบบ — คืน userId (auth.ts ออก session ต่อ) */
export async function finishEmailLogin(db: Db, ticket: string, code: string, ip: string | undefined): Promise<{ userId: string; workDate?: string }> {
  const p0 = store.get(ticket);
  if (p0?.purpose === 'login' && p0.userId) {
    const until = lockedUntil(await secOf(db, p0.userId));
    if (until) { store.delete(ticket); throw lockedError(until); }
  }
  let p: Pending;
  try { p = checkCode(ticket, 'login', code); }
  catch (e) {
    if (e instanceof AppError && e.code === 'CODE_INVALID' && p0?.userId) {
      const locked = await registerFail(db, p0.userId, ip);
      if (locked) { store.delete(ticket); throw lockedError(locked); }
    }
    throw e;
  }
  // ใส่รหัสจากอีเมลถูก = ยืนยันว่าอีเมลนี้เป็นของผู้ใช้ (เฉพาะถ้าผู้ดูแลยังไม่ได้เปลี่ยนอีเมลระหว่างนั้น)
  await sql`UPDATE sys_user SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = ${p.userId} AND lower(email) = lower(${p.email})`.execute(db);
  await setSec(db, p.userId!, { failed_logins: 0, locked_until: null });
  return { userId: p.userId!, workDate: p.workDate };
}

export function emailCodeRoutes(app: FastifyInstance, db: Db) {
  /** ส่งรหัสใหม่ (เข้าระบบหรือลืมรหัสผ่าน) — หลัง 60 วินาที · ตั๋วละไม่เกิน 5 ครั้ง */
  app.post('/api/v1/auth/email-code/resend', async (req, reply) => {
    const b = parse(z.object({ ticket: z.string().min(10).max(100) }), req.body);
    rateLimit('totp-ip', req.ip, reply);
    const p = store.get(b.ticket);
    if (!p) throw new AppError(401, 'CODE_EXPIRED', 'หมดเวลา — เริ่มใหม่อีกครั้ง');
    const wait = Math.ceil((p.sentAt + RESEND_SECONDS * 1000 - Date.now()) / 1000);
    if (wait > 0) throw new AppError(429, 'CODE_WAIT', `ขอรหัสใหม่ได้ในอีก ${wait} วินาที`);
    if (p.sends >= SENDS_PER_TICKET) throw new AppError(429, 'CODE_LIMIT', `ส่งรหัสครบ ${SENDS_PER_TICKET} ครั้งแล้ว — เริ่มใหม่อีกครั้ง หรือให้ผู้ดูแลระบบส่งลิงก์ตั้งรหัสผ่าน`);
    const u = p.userId ? await db.selectFrom('sys_user').select('username').where('id', '=', p.userId).executeTakeFirst() : undefined;
    const ok = await deliver(db, publicBase(req), b.ticket, p, u?.username ?? '');
    if (!ok && p.purpose === 'login') throw new AppError(503, 'MAIL_FAILED', MAIL_FAILED);
    return { ok: true, resend_after: RESEND_SECONDS };
  });

  /**
   * ลืมรหัสผ่าน ขั้น 1: รหัสผู้ใช้ → ส่งรหัสไปอีเมลที่ยืนยันแล้ว
   * ตอบแบบเดียวกันเสมอ (ไม่บอกว่ามีรหัสผู้ใช้นี้หรือมีอีเมลหรือไม่ — กันสุ่มหารหัสผู้ใช้)
   */
  app.post('/api/v1/auth/forgot', async (req, reply) => {
    const b = parse(z.object({ username: z.string().trim().min(1, 'ป้อนรหัสผู้ใช้').max(60), turnstile: z.string().optional() }), req.body);
    rateLimit('login-ip', req.ip, reply);
    rateLimit('login-user', b.username, reply);
    await requireHuman(req);
    prune();
    const u = await db.selectFrom('sys_user').select(['id', 'username', 'email', 'status']).where(sql`lower(username)`, '=', b.username.toLowerCase())
      .where('deleted_at', 'is', null).where('email_verified_at', 'is not', null).executeTakeFirst();
    const real = !!u && u.status === 'A' && !!u.email;
    const ticket = randomBytes(24).toString('base64url');
    const p: Pending = { userId: real ? u!.id : null, purpose: 'reset', email: real ? u!.email! : '', hash: '', exp: 0, sentAt: 0, tries: 0, sends: 0 };
    store.set(ticket, p);
    await deliver(db, publicBase(req), ticket, p, real ? u!.username : '');
    return { ticket, resend_after: RESEND_SECONDS, minutes: CODE_MINUTES };
  });

  /** ลืมรหัสผ่าน ขั้น 2: รหัสจากอีเมล (+ รหัสจาก Authenticator ของผู้ดูแลระบบ) + รหัสผ่านใหม่ */
  app.post('/api/v1/auth/forgot/reset', async (req, reply) => {
    const b = parse(z.object({
      ticket: z.string().min(10).max(100), code: z.string().trim().min(1, 'ป้อนรหัส 6 หลักจากอีเมล').max(12),
      new_password: z.string().max(200).refine((p) => !passwordProblem(p), (p) => ({ message: passwordProblem(p) ?? '' })),
      totp_code: z.string().trim().max(20).nullable().optional(),
    }), req.body);
    rateLimit('totp-ip', req.ip, reply);
    const p0 = store.get(b.ticket);
    // ผู้ดูแลระบบ (กลุ่ม ADMIN ของลูกค้าเดียวกัน หรือเจ้าหน้าที่ผู้ให้บริการ) ต้องผ่าน Authenticator ด้วย — ตรวจหลังรหัสอีเมลถูกเท่านั้น
    const who = p0?.userId ? await db.selectFrom('sys_user as u').leftJoin('sys_user_group as g', (j) => j.onRef('g.id', '=', 'u.user_group_id').on('g.deleted_at', 'is', null))
      .select(['u.id', 'u.username', 'u.tenant_id', 'u.email', 'g.code as group_code', 'g.tenant_id as group_tenant_id']).where('u.id', '=', p0.userId).where('u.deleted_at', 'is', null).where('u.status', '=', 'A').executeTakeFirst() : undefined;
    const isAdmin = !!who && who.group_code === 'ADMIN' && (who.group_tenant_id ?? null) === (who.tenant_id ?? null);
    const sec = who ? await secOf(db, who.id) : undefined;
    const needTotp = isAdmin && !!sec?.totp_enabled;
    if (needTotp && !b.totp_code?.trim()) {
      // ยังไม่ใช้รหัสอีเมล: ตรวจว่าถูกก่อนบอกว่าต้องใช้ Authenticator (คนที่ไม่มีรหัสอีเมลไม่รู้ว่าเป็นผู้ดูแล)
      const p = store.get(b.ticket)!;
      const want = Buffer.from(p.hash, 'hex'), got = Buffer.from(codeHash(b.ticket, b.code.replace(/\s+/g, '')), 'hex');
      if (p.exp >= Date.now() && p.tries < CODE_TRIES && want.length === got.length && timingSafeEqual(want, got))
        throw new AppError(400, 'NEED_TOTP', 'บัญชีผู้ดูแลระบบ: ป้อนรหัส 6 หลักจากแอป Authenticator ด้วย (สิทธิ์สูง ต้องยืนยัน 2 ชั้น) — มือถือหาย ให้ผู้ดูแลอีกคนในกิจการตั้งรหัสให้ หรือติดต่อผู้ให้บริการ');
    }
    const p = checkCode(b.ticket, 'reset', b.code);
    if (!who || (who.email ?? '').toLowerCase() !== p.email.toLowerCase()) throw new AppError(401, 'CODE_EXPIRED', 'บัญชีนี้เปลี่ยนแปลงระหว่างนั้น — กด "ลืมรหัสผ่าน" แล้วขอรหัสใหม่อีกครั้ง');
    if (needTotp) {
      try { await confirmSecondFactor(db, who.id, b.totp_code); }
      catch (e) { store.set(b.ticket, { ...p, tries: p.tries + 1 }); throw e; } // รหัสอีเมลยังใช้ต่อได้ — แก้รหัสจากแอปแล้วกดอีกครั้ง
    }
    await db.transaction().execute(async (tx) => {
      await tx.updateTable('sys_user').set({ password_hash: await bcrypt.hash(b.new_password, 10), updated_by: who.id }).where('id', '=', who.id).execute();
      await setSec(tx, who.id, { password_changed_at: new Date().toISOString(), failed_logins: 0, locked_until: null });
      await tx.updateTable('sys_session').set({ ended_at: sql`now()` as never }).where('user_id', '=', who.id).where('ended_at', 'is', null).execute();
      await logActivity(tx, { companyId: null, userId: who.id }, { module: 'SYS', action: 'RESET_PASSWORD_SELF', docNo: who.username, table: 'sys_user', rowId: who.id, detail: { via: needTotp ? 'email+totp' : 'email', ip: req.ip } });
    });
    // แจ้งผู้ดูแลของลูกค้า (อีเมลผู้ติดต่อ) ว่ามีผู้ใช้ตั้งรหัสผ่านใหม่เอง
    if (who.tenant_id) noticeCustomer(db, publicBase(req), who.tenant_id, `แจ้ง: ${who.username} ตั้งรหัสผ่านใหม่เอง (ลืมรหัสผ่าน)` + ` / Notice: ${who.username} reset their own password`, [
      `ผู้ใช้ ${who.username} ตั้งรหัสผ่านใหม่ด้วยรหัสยืนยันทางอีเมล ${maskEmail(who.email!)} เมื่อ ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`,
      'เครื่องที่เข้าระบบอยู่ของผู้ใช้นี้ถูกออกจากระบบแล้ว — ถ้าผู้ใช้ไม่ได้ทำเอง ให้ระงับผู้ใช้ที่ ตั้งค่า › ผู้ใช้งาน แล้วตรวจอีเมลของผู้ใช้',
      '———',
      `User ${who.username} set a new password with an email verification code (${maskEmail(who.email!)}) on ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Bangkok' })}.`,
      'All devices signed in as this user have been signed out. If the user did not do this, suspend the user in Settings > Users and contact the provider.']);
    return { ok: true };
  });
}

/** ตรวจค่าที่ผู้ดูแลตั้งให้ผู้ใช้: วิธี E ต้องมีอีเมล และใช้ไม่ได้กับกลุ่ม ADMIN */
export function checkSigninMethod(method: 'T' | 'E', email: string | null, adminGroup: boolean) {
  if (method !== 'E') return;
  if (adminGroup) throw badRequest('ผู้ดูแลระบบ (กลุ่ม ADMIN) ใช้แอป Authenticator เสมอ — เลือก "แอป Authenticator" หรือเปลี่ยนกลุ่มผู้ใช้', [{ field: 'signin_method', message: 'ผู้ดูแลระบบใช้ Authenticator' }]);
  if (!email) throw badRequest('วิธี "รหัสทางอีเมล" ต้องใส่อีเมลของผู้ใช้ — ป้อนอีเมล หรือเลือก "แอป Authenticator"', [{ field: 'email', message: 'ป้อนอีเมล' }]);
}
