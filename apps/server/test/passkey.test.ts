/**
 * เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย")
 * จำลองมือถือด้วย node:crypto (กุญแจ P-256 / Ed25519 · authenticatorData · ลายเซ็นแบบเดียวกับมือถือจริง)
 * - ผูกต้องยืนยันรหัสผ่าน · https เท่านั้น · ต้องยืนยันตัวผู้ใช้ (UV) · ผูกซ้ำไม่ได้
 * - เข้าระบบขั้นเดียว · คำขอใช้ครั้งเดียว · ลายเซ็นผิด/ตัวนับถอยหลัง/เว็บอื่น = ไม่ได้
 * - ลบได้เฉพาะของตัวเอง · ข้ามลูกค้าไม่ได้ · ผู้ดูแลล้างยืนยันสองขั้น (มือถือหาย) = ล้างมือถือที่ผูกด้วย · ผู้ใช้ถูกปิด = เข้าไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
const ORIGIN = 'https://app.test-buddy.example';
const RP = 'app.test-buddy.example';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, origin = ORIGIN): Promise<Res> {
  const headers: Record<string, string> = { origin, 'user-agent': 'Mozilla/5.0 (Linux; Android 14; Test) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' };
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
};
const b64u = (b: Buffer) => b.toString('base64url');
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest();

/** มือถือจำลอง: เก็บกุญแจลับ + ตัวนับ เหมือนมือถือจริง */
class Phone {
  key: { publicKey: KeyObject; privateKey: KeyObject };
  credId = randomBytes(16);
  count = 0;
  constructor(public alg: -7 | -8 = -7, public counts = true) {
    this.key = alg === -8 ? generateKeyPairSync('ed25519') : generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  }
  authData(rpId: string, flags: number, attested: boolean) {
    const head = Buffer.alloc(37);
    sha(rpId).copy(head, 0);
    head[32] = flags | (attested ? 0x40 : 0);
    head.writeUInt32BE(this.count, 33);
    if (!attested) return head;
    const len = Buffer.alloc(2); len.writeUInt16BE(this.credId.length);
    return Buffer.concat([head, Buffer.alloc(16), len, this.credId, Buffer.from([0xa0])]);
  }
  async register(opt: { rpId?: string; origin?: string; flags?: number } = {}) {
    const s = await call('POST', '/api/v1/auth/passkeys/register/start', { password: PASS }, opt.origin ?? ORIGIN);
    if (s.status !== 200) return s;
    const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: s.body.challenge, origin: opt.origin ?? ORIGIN }));
    return call('POST', '/api/v1/auth/passkeys/register/finish', {
      challenge: s.body.challenge, id: b64u(this.credId), client_data: b64u(cd),
      authenticator_data: b64u(this.authData(opt.rpId ?? s.body.rp.id, opt.flags ?? 0x05, true)),
      public_key: b64u(this.key.publicKey.export({ type: 'spki', format: 'der' })), alg: this.alg,
    }, opt.origin ?? ORIGIN);
  }
  /** แตะปุ่ม "เข้าด้วยสแกนนิ้ว" → มือถือลงลายเซ็น */
  async login(opt: { origin?: string; flags?: number; tamper?: boolean; reuse?: string; handle?: string; noCount?: boolean } = {}) {
    cookie = '';
    const s = opt.reuse ? { body: { challenge: opt.reuse, rp_id: RP } } : await call('POST', '/api/v1/auth/passkey/login/start', {}, opt.origin ?? ORIGIN);
    if (this.counts && !opt.noCount) this.count++;
    const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: s.body.challenge, origin: opt.origin ?? ORIGIN }));
    const ad = this.authData(RP, opt.flags ?? 0x05, false);
    let sig = sign(this.alg === -8 ? null : 'sha256', Buffer.concat([ad, sha(cd)]), this.key.privateKey);
    if (opt.tamper) sig = Buffer.from(sig.map((x, i) => (i === sig.length - 1 ? x ^ 1 : x)));
    const r = await call('POST', '/api/v1/auth/passkey/login/finish', {
      challenge: s.body.challenge, id: b64u(this.credId), client_data: b64u(cd), authenticator_data: b64u(ad), signature: b64u(sig), user_handle: opt.handle ?? null,
    }, opt.origin ?? ORIGIN);
    return { ...r, challenge: s.body.challenge as string };
  }
}
let PASS = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('เข้าระบบด้วยสแกนนิ้ว/ใบหน้า (passkey)', () => {
  const ids: Record<string, string> = {};
  const phone = new Phone();

  it('ผูกมือถือ: ต้องยืนยันรหัสผ่าน · https เท่านั้น · ต้องยืนยันตัวผู้ใช้ · ผูกซ้ำไม่ได้', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const code of ['PKA', 'PKB']) expect((await call('POST', '/api/v1/tenants', { is_demo: true, code, name: `ลูกค้า ${code}`, admin_username: `${code.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${code}`, admin_password: 'passA1234' })).status).toBe(200);
    ids.tenantA = (await call('GET', '/api/v1/tenants')).body.find((t: { code: string }) => t.code === 'PKA').id;
    await as('pka.admin', 'passA1234');
    PASS = 'wrong-pass';
    expect((await phone.register()).body.error?.message).toMatch(/รหัสผ่าน/);
    PASS = 'passA1234';
    expect((await phone.register({ origin: 'http://app.test-buddy.example' })).status).toBe(400);
    expect((await phone.register({ origin: 'https://10.0.0.5' })).status).toBe(400);
    const noUv = await phone.register({ flags: 0x01 });
    expect([noUv.status, noUv.body.error?.message]).toEqual([400, expect.stringMatching(/ลายนิ้วมือ/)]);
    expect((await phone.register({ rpId: 'evil.example.com' })).status).toBe(400);
    const ok = await phone.register();
    expect([ok.status, ok.body.name]).toEqual([200, 'Android · Chrome']);
    const list = (await call('GET', '/api/v1/auth/passkeys')).body.rows;
    expect(list.map((x: { name: string; rp_id: string }) => [x.name, x.rp_id])).toEqual([['Android · Chrome', RP]]);
    ids.pk = list[0].id;
    expect((await phone.register()).status).toBe(409);
    // ผูกแล้ว: รอบถัดไปมือถือได้รายการ exclude
    expect((await call('POST', '/api/v1/auth/passkeys/register/start', { password: PASS })).body.exclude).toEqual([phone.credId.toString('base64url')]);
  });

  it('เข้าระบบขั้นเดียว · คำขอใช้ครั้งเดียว · ลายเซ็นผิด/ไม่ยืนยันตัว/เว็บอื่น/ผู้ใช้อื่น = ไม่ได้', async () => {
    const r = await phone.login();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const me = await call('GET', '/api/v1/auth/me');
    expect([me.status, me.body.user.username]).toEqual([200, 'pka.admin']);
    expect((await phone.login({ reuse: r.challenge })).status).toBe(400);
    expect((await phone.login({ tamper: true })).status).toBe(401);
    expect((await call('GET', '/api/v1/auth/me')).status).toBe(401);
    expect((await phone.login({ flags: 0x01 })).status).toBe(400);
    expect((await phone.login({ origin: 'https://other.test-buddy.example' })).status).toBe(401);
    expect((await phone.login({ handle: Buffer.alloc(16, 1).toString('base64url') })).status).toBe(401);
    const stranger = new Phone();
    expect((await stranger.login()).status).toBe(401);
    expect((await phone.login({ handle: undefined })).status).toBe(200);
    const log = (await database.db.selectFrom('sys_activity_log').select(['action', 'detail']).where('action', '=', 'LOGIN').execute()).filter((x) => (x.detail as { via?: string } | null)?.via === 'passkey');
    expect(log.length).toBe(2);
    const row = await database.db.selectFrom('sys_user_passkey').select(['sign_count', 'last_used_at']).where('id', '=', ids.pk!).executeTakeFirstOrThrow();
    expect(Number(row.sign_count)).toBe(phone.count);
    expect(row.last_used_at).not.toBeNull();
  });

  it('ตัวนับลายเซ็นไม่เพิ่ม = กุญแจถูกคัดลอก → ไม่ให้เข้า · มือถือที่ไม่นับ (0) และ Ed25519 ใช้ได้', async () => {
    const r = await phone.login({ noCount: true });
    expect([r.status, r.body.error?.message]).toEqual([401, expect.stringMatching(/คัดลอก/)]);
    await as('pka.admin', 'passA1234');
    const ed = new Phone(-8, false);
    expect((await ed.register()).status).toBe(200);
    expect((await ed.login()).status).toBe(200);
    expect((await ed.login()).status).toBe(200);
  });

  it('ลบได้เฉพาะของตัวเอง · ข้ามลูกค้าไม่ได้ · ลบแล้วเข้าไม่ได้', async () => {
    await as('pkb.admin', 'passA1234');
    expect((await call('DELETE', `/api/v1/auth/passkeys/${ids.pk}`)).status).toBe(404);
    expect((await call('GET', '/api/v1/auth/passkeys')).body.rows).toEqual([]);
    await as('pka.admin', 'passA1234');
    expect((await call('DELETE', `/api/v1/auth/passkeys/${ids.pk}`)).status).toBe(200);
    expect((await phone.login()).status).toBe(401);
    expect((await call('GET', '/api/v1/auth/passkeys')).status).toBe(401);
  });

  it('ผู้ดูแลล้างยืนยันสองขั้นของผู้ใช้ (มือถือหาย) = ล้างมือถือที่ผูก · ผู้ใช้ถูกปิด = เข้าไม่ได้', async () => {
    await as('pka.admin', 'passA1234');
    const co = (await call('POST', '/api/v1/companies', { code: 'PK1', name_th: 'บริษัท สแกนนิ้ว ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    const cu = await call('POST', '/api/v1/users', { tenant_id: ids.tenantA, username: 'pka.staff', display_name: 'พนักงาน A', password: 'staffA1234', approval_level: 1, companies: [co] });
    expect(cu.status, JSON.stringify(cu.body)).toBeLessThan(300);
    const staffId = (await call('GET', '/api/v1/users')).body.users.find((u: { username: string }) => u.username === 'pka.staff').id;
    await as('pka.staff', 'staffA1234');
    PASS = 'staffA1234';
    const p2 = new Phone();
    expect((await p2.register()).status).toBe(200);
    expect((await p2.login()).status).toBe(200);
    await as('pka.admin', 'passA1234');
    expect((await call('POST', `/api/v1/users/${staffId}/reset-2fa`)).status).toBe(200);
    expect((await p2.login()).status).toBe(401);
    // ผูกใหม่แล้วถูกปิดผู้ใช้
    await as('pka.staff', 'staffA1234');
    const p3 = new Phone();
    expect((await p3.register()).status).toBe(200);
    await database.db.updateTable('sys_user').set({ status: 'I' }).where('id', '=', staffId).execute();
    expect((await p3.login()).status).toBe(401);
    PASS = 'passA1234';
  });
});
