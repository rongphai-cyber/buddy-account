import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash, createPublicKey, randomBytes, verify, type KeyObject } from 'node:crypto';
import { sql } from 'kysely';
import { z } from 'zod';
import { b64urlToBytes, bytesToB64url, checkClientData, parseAuthData, passkeyDeviceName, rpIdOfOrigin, tenantBlockedMessage } from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, badRequest, notFound, parse, requireAuth } from '../http.js';
import { logActivity } from '../audit.js';
import { rateLimit } from '../botguard.js';
import type { Config } from '../config.js';
import { newSession, SESSION_COOKIE, sessionCookieOptions, tenantActive } from './auth.js';
import { checkPassword, lockedError, lockedUntil, secOf } from './security.js';

/**
 * เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn) — เจ้าของ 13/12/2569 "การ Login ขอเป็นแบบขั้นเดียว ... เป็นมือถือแทนได้หรือไม่" → "ทำสแกนนิ้วเลย"
 * - ผูกเครื่อง: ผู้ใช้ที่เข้าระบบอยู่ (ผ่านรหัสผ่าน + รหัส 6 หลักแล้ว) ยืนยันรหัสผ่านอีกครั้ง → มือถือสร้างกุญแจ (ต้องสแกนนิ้ว/ใบหน้า/PIN ของเครื่อง)
 * - เข้าระบบ: แตะปุ่ม → มือถือถามนิ้ว/ใบหน้า → ลงลายเซ็น → เซิร์ฟเวอร์ตรวจด้วยกุญแจสาธารณะ = ขั้นเดียว แทนรหัสผ่าน + รหัส 6 หลัก
 *   (มีมือถือเครื่องนั้น + นิ้ว/ใบหน้าเจ้าของ = สองปัจจัยในตัว · บังคับ user verification ทุกครั้ง)
 * - กุญแจผูกกับชื่อเว็บ (rp id) — เว็บปลอมใช้ไม่ได้ · ตัวนับลายเซ็นถอยหลัง = กุญแจถูกคัดลอก → ปฏิเสธ
 * - ผู้ใช้ลบเครื่องของตัวเองได้ · ผู้ดูแล "ล้างยืนยันตัวตนสองขั้น" (มือถือหาย) ล้างเครื่องที่ผูกด้วย
 * ไม่ใช้ไลบรารีภายนอก: หน้าจอส่งกุญแจสาธารณะ SPKI (getPublicKey) + authenticatorData · ตรวจลายเซ็นด้วย node:crypto
 */

const ALGS = [-7, -257, -8] as const;
const CHALLENGE_MS = 5 * 60_000;
type Pending = { kind: 'reg' | 'login'; userId?: string; rpId: string; exp: number };
const pending = new Map<string, Pending>();
function newChallenge(p: Omit<Pending, 'exp'>) {
  const now = Date.now();
  for (const [k, v] of pending) if (v.exp < now) pending.delete(k);
  const c = bytesToB64url(randomBytes(32));
  pending.set(c, { ...p, exp: now + CHALLENGE_MS });
  return c;
}
/** ใช้ได้ครั้งเดียว — ดึงแล้วลบ */
function takeChallenge(c: string, kind: Pending['kind']) {
  const p = pending.get(c);
  pending.delete(c);
  if (!p || p.kind !== kind || p.exp < Date.now()) throw new AppError(400, 'PASSKEY_EXPIRED', 'หมดเวลา — กดใหม่อีกครั้ง (ต้องสแกนภายใน 5 นาที)');
  return p;
}

const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest();
const bytes = (s: string, what: string) => {
  const b = b64urlToBytes(s);
  if (!b) throw badRequest(`ข้อมูล${what}จากมือถือไม่ถูกต้อง — ลองใหม่อีกครั้ง`);
  return Buffer.from(b);
};
/** หน้าเว็บที่ส่งคำขอ (Origin) → ชื่อเว็บของกุญแจ · https เท่านั้น (http เฉพาะ localhost) */
function rpIdOf(req: FastifyRequest) {
  const rp = rpIdOfOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : null);
  if (!rp) throw badRequest('เข้าด้วยสแกนนิ้วได้เฉพาะหน้าเว็บของโปรแกรมแบบปลอดภัย (https) — เปิดจากที่อยู่เว็บของโปรแกรม');
  return rp;
}
/** uuid ของผู้ใช้ = user handle 16 ไบต์ (มือถือส่งกลับตอนเข้าระบบ) */
const userHandle = (id: string) => bytesToB64url(Buffer.from(id.replace(/-/g, ''), 'hex'));

function keyFor(spki: Buffer, alg: number): KeyObject {
  let k: KeyObject;
  try { k = createPublicKey({ key: spki, format: 'der', type: 'spki' }); } catch { throw badRequest('กุญแจจากมือถือไม่ถูกต้อง — ลองใหม่อีกครั้ง'); }
  const t = k.asymmetricKeyType, d = k.asymmetricKeyDetails;
  const ok = (alg === -7 && t === 'ec' && d?.namedCurve === 'prime256v1') || (alg === -257 && t === 'rsa' && (d?.modulusLength ?? 0) >= 2048) || (alg === -8 && t === 'ed25519');
  if (!ok) throw badRequest('มือถือนี้ใช้ชนิดกุญแจที่โปรแกรมไม่รองรับ — ใช้รหัสผ่านตามเดิม');
  return k;
}
function signatureOk(k: KeyObject, alg: number, authData: Buffer, clientData: Buffer, sig: Buffer) {
  const data = Buffer.concat([authData, sha256(clientData)]);
  try { return verify(alg === -8 ? null : 'sha256', data, k, sig); } catch { return false; }
}

export async function removePasskeys(db: Db, userId: string) {
  return (await sql`UPDATE sys_user_passkey SET deleted_at = now() WHERE user_id = ${userId} AND deleted_at IS NULL`.execute(db)).numAffectedRows ?? 0n;
}

export function passkeyRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  /* ───── เครื่องที่ผูกไว้ของตัวเอง ───── */
  app.get('/api/v1/auth/passkeys', async (req) => {
    const a = requireAuth(req);
    const rows = await db.selectFrom('sys_user_passkey').select(['id', 'name', 'rp_id', sql<string>`created_at::text`.as('created_at'), sql<string | null>`last_used_at::text`.as('last_used_at')])
      .where('user_id', '=', a.userId).where('deleted_at', 'is', null).orderBy('created_at', 'desc').execute();
    return { rows };
  });

  /** ผูกเครื่อง ขั้น 1: ยืนยันรหัสผ่าน (กันคนที่หยิบเครื่องที่เปิดค้างไว้มาผูกมือถือตัวเอง) → ค่าสำหรับมือถือสร้างกุญแจ */
  app.post('/api/v1/auth/passkeys/register/start', async (req, reply) => {
    const a = requireAuth(req);
    if (a.apiKeyId) throw badRequest('กุญแจ API ผูกมือถือไม่ได้');
    rateLimit('password-user', a.userId, reply);
    const { password } = parse(z.object({ password: z.string().min(1, 'ป้อนรหัสผ่าน Buddy ที่ใช้เข้าโปรแกรม (ไม่ใช่รหัสปลดล็อกมือถือ)') }), req.body);
    // เจ้าของ 13/12: สับสนกับรหัสปลดล็อกมือถือ/ผู้ใช้ไหน → บอกชื่อผู้ใช้ที่เข้าอยู่และชนิดรหัสให้ชัด
    await checkPassword(db, a.userId, password).catch(() => {
      throw badRequest(`รหัสผ่าน Buddy ไม่ถูกต้อง — ใช้รหัสเดียวกับที่พิมพ์ตอนเข้าโปรแกรมด้วยรหัสผู้ใช้ "${a.username}" (ไม่ใช่รหัสปลดล็อกมือถือ)`);
    });
    const rpId = rpIdOf(req);
    const mine = await db.selectFrom('sys_user_passkey').select('credential_id').where('user_id', '=', a.userId).where('rp_id', '=', rpId).where('deleted_at', 'is', null).execute();
    return {
      challenge: newChallenge({ kind: 'reg', userId: a.userId, rpId }),
      rp: { id: rpId, name: 'Buddy Account' },
      user: { id: userHandle(a.userId), name: a.username, displayName: a.displayName },
      algs: ALGS, timeout: CHALLENGE_MS,
      // เครื่องเดิมที่ผูกแล้ว — มือถือแจ้งว่าผูกไว้แล้วแทนการสร้างซ้ำ
      exclude: mine.map((m) => m.credential_id),
    };
  });

  /** ผูกเครื่อง ขั้น 2: ตรวจผลจากมือถือ แล้วเก็บกุญแจสาธารณะ */
  app.post('/api/v1/auth/passkeys/register/finish', async (req) => {
    const a = requireAuth(req);
    const b = parse(z.object({
      challenge: z.string().min(20).max(200), id: z.string().min(8).max(1400), client_data: z.string().min(10).max(4000),
      authenticator_data: z.string().min(40).max(8000), public_key: z.string().min(40).max(4000), alg: z.number().int(),
    }), req.body);
    const p = takeChallenge(b.challenge, 'reg');
    if (p.userId !== a.userId) throw new AppError(400, 'PASSKEY_EXPIRED', 'หมดเวลา — กดใหม่อีกครั้ง');
    const clientData = bytes(b.client_data, '');
    const bad = checkClientData(clientData.toString('utf8'), { type: 'webauthn.create', challenge: b.challenge, rpId: p.rpId });
    if (bad) throw badRequest(bad);
    const ad = parseAuthData(bytes(b.authenticator_data, ''));
    if (!ad || !ad.credentialId) throw badRequest('ข้อมูลจากมือถือไม่ครบ — ลองใหม่อีกครั้ง');
    if (!sha256(p.rpId).equals(Buffer.from(ad.rpIdHash))) throw badRequest('กุญแจนี้ผูกกับเว็บอื่น — ลองใหม่จากที่อยู่เว็บของโปรแกรม');
    if (!ad.up || !ad.uv) throw badRequest('มือถือไม่ได้ยืนยันตัวผู้ใช้ — ตั้งล็อกหน้าจอด้วยลายนิ้วมือ/ใบหน้า/PIN ในมือถือก่อน แล้วลองใหม่');
    const credId = bytesToB64url(ad.credentialId);
    if (credId !== b.id.replace(/=+$/, '')) throw badRequest('ข้อมูลจากมือถือไม่ตรงกัน — ลองใหม่อีกครั้ง');
    if (!(ALGS as readonly number[]).includes(b.alg)) throw badRequest('มือถือนี้ใช้ชนิดกุญแจที่โปรแกรมไม่รองรับ — ใช้รหัสผ่านตามเดิม');
    const spki = bytes(b.public_key, 'กุญแจ');
    keyFor(spki, b.alg);
    const dup = await db.selectFrom('sys_user_passkey').select('id').where('credential_id', '=', credId).where('deleted_at', 'is', null).executeTakeFirst();
    if (dup) throw new AppError(409, 'PASSKEY_EXISTS', 'มือถือเครื่องนี้ผูกไว้แล้ว');
    const name = passkeyDeviceName(req.headers['user-agent']).slice(0, 100);
    const row = await db.insertInto('sys_user_passkey').values({
      user_id: a.userId, rp_id: p.rpId, credential_id: credId, public_key: bytesToB64url(spki), alg: b.alg, sign_count: ad.signCount, name, created_by: a.userId,
    }).returning('id').executeTakeFirstOrThrow();
    await logActivity(db, a, { module: 'SYS', action: 'PASSKEY_ADD', table: 'sys_user_passkey', rowId: row.id, detail: { name } });
    return { id: row.id, name };
  });

  app.delete('/api/v1/auth/passkeys/:id', async (req) => {
    const a = requireAuth(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const r = await db.updateTable('sys_user_passkey').set({ deleted_at: sql`now()` as never, updated_by: a.userId })
      .where('id', '=', id).where('user_id', '=', a.userId).where('deleted_at', 'is', null).returning('name').executeTakeFirst();
    if (!r) throw notFound('มือถือที่ผูกไว้');
    await logActivity(db, a, { module: 'SYS', action: 'PASSKEY_REMOVE', table: 'sys_user_passkey', rowId: id, detail: { name: r.name } });
    return { ok: true };
  });

  /* ───── เข้าระบบ (ไม่ต้องมี session) ───── */
  app.post('/api/v1/auth/passkey/login/start', async (req, reply) => {
    rateLimit('login-ip', req.ip, reply);
    const rpId = rpIdOf(req);
    return { challenge: newChallenge({ kind: 'login', rpId }), rp_id: rpId, timeout: CHALLENGE_MS };
  });

  app.post('/api/v1/auth/passkey/login/finish', async (req, reply) => {
    rateLimit('login-ip', req.ip, reply);
    const b = parse(z.object({
      challenge: z.string().min(20).max(200), id: z.string().min(8).max(1400), client_data: z.string().min(10).max(4000),
      authenticator_data: z.string().min(40).max(4000), signature: z.string().min(8).max(2000), user_handle: z.string().max(200).nullable().optional(),
      work_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }), req.body);
    const p = takeChallenge(b.challenge, 'login');
    const fail = async (userId: string | null, why: string) => {
      await logActivity(db, { companyId: null, userId }, { module: 'SYS', action: 'LOGIN_FAIL', detail: { ip: req.ip, via: 'passkey', why } });
      return new AppError(401, 'PASSKEY_FAILED', 'เข้าด้วยสแกนนิ้วไม่สำเร็จ — มือถือนี้อาจยังไม่ได้ผูก หรือถูกยกเลิกแล้ว · เข้าด้วยรหัสผ่านแล้วผูกมือถือใหม่ที่ "บัญชีของฉัน"');
    };
    const cred = await db.selectFrom('sys_user_passkey').select(['id', 'user_id', 'rp_id', 'public_key', 'alg', 'sign_count'])
      .where('credential_id', '=', b.id.replace(/=+$/, '')).where('deleted_at', 'is', null).executeTakeFirst();
    if (!cred || cred.rp_id !== p.rpId) throw await fail(cred?.user_id ?? null, 'unknown');
    const clientData = bytes(b.client_data, '');
    const authData = bytes(b.authenticator_data, '');
    const bad = checkClientData(clientData.toString('utf8'), { type: 'webauthn.get', challenge: b.challenge, rpId: cred.rp_id });
    if (bad) throw badRequest(bad);
    const ad = parseAuthData(authData);
    if (!ad || !sha256(cred.rp_id).equals(Buffer.from(ad.rpIdHash))) throw await fail(cred.user_id, 'rp');
    if (!ad.up || !ad.uv) throw badRequest('มือถือไม่ได้ยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN) — ลองใหม่อีกครั้ง');
    if (b.user_handle && b.user_handle.replace(/=+$/, '') !== userHandle(cred.user_id)) throw await fail(cred.user_id, 'handle');
    if (!signatureOk(keyFor(Buffer.from(b64urlToBytes(cred.public_key)!), cred.alg), cred.alg, authData, clientData, bytes(b.signature, 'ลายเซ็น'))) throw await fail(cred.user_id, 'signature');
    // ตัวนับถอยหลัง/ไม่เพิ่ม (เมื่อมือถือนับ) = มีสำเนากุญแจอยู่ที่อื่น → ไม่ให้เข้า
    const prev = Number(cred.sign_count);
    if ((ad.signCount > 0 || prev > 0) && ad.signCount <= prev) {
      await logActivity(db, { companyId: null, userId: cred.user_id }, { module: 'SYS', action: 'PASSKEY_CLONED', table: 'sys_user_passkey', rowId: cred.id, detail: { ip: req.ip } });
      throw new AppError(401, 'PASSKEY_FAILED', 'กุญแจในมือถือนี้ผิดปกติ (อาจถูกคัดลอก) — เข้าด้วยรหัสผ่าน แล้วลบและผูกมือถือใหม่ที่ "บัญชีของฉัน"');
    }
    // ผู้ใช้/ลูกค้ายังใช้งานได้ — เงื่อนไขเดียวกับเข้าด้วยรหัสผ่าน
    const u = await db.selectFrom('sys_user as u').leftJoin('sys_tenant as t', 't.id', 'u.tenant_id')
      .select(['u.id', 'u.status', 'u.tenant_id', 't.status as tenant_status', 't.expires_on', 't.moved_to', 't.suspend_reason', 't.purge_after'])
      .where('u.id', '=', cred.user_id).where('u.deleted_at', 'is', null).executeTakeFirst();
    if (!u || u.status !== 'A') throw await fail(cred.user_id, 'user');
    const until = lockedUntil(await secOf(db, u.id));
    if (until) throw lockedError(until);
    if (u.tenant_id && u.moved_to) throw new AppError(403, 'TENANT_MOVED', `บัญชีของท่านย้ายไปใช้ที่ ${u.moved_to} แล้ว — เข้าระบบที่ที่อยู่ใหม่ด้วยรหัสผู้ใช้และรหัสผ่านเดิม`);
    if (u.tenant_id && !tenantActive(u.tenant_status, u.expires_on)) throw new AppError(403, 'TENANT_SUSPENDED', tenantBlockedMessage({ status: u.tenant_status === 'A' ? null : u.tenant_status, suspend_reason: u.suspend_reason, purge_after: u.purge_after }));
    await db.updateTable('sys_user_passkey').set({ sign_count: ad.signCount, last_used_at: sql`now()` as never }).where('id', '=', cred.id).execute();
    const token = await newSession(db, cfg, u.id, req, b.work_date);
    await db.updateTable('sys_user').set({ last_login_at: sql`now()` }).where('id', '=', u.id).execute();
    await logActivity(db, { companyId: null, userId: u.id }, { module: 'SYS', action: 'LOGIN', detail: { ip: req.ip, via: 'passkey' } });
    reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions(cfg, req));
    return { ok: true };
  });
}
