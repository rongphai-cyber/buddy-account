/**
 * POST /api/v1/sso/companies — WTS-HR ขอรายชื่อบริษัทด้วยบัตรผ่าน Buddy (สำนักงานบัญชี: ลูกค้า 1 รายมีหลายกิจการ)
 * ไม่ต้องเข้าระบบ · ตรวจบัตรผ่านแบบผู้รับ (ลายเซ็น · หมดอายุ · audience wts-sop) · ได้เฉพาะบริษัทของลูกค้าในบัตรผ่านที่ผู้ใช้เข้าได้
 * ข้ามลูกค้าไม่ได้ (CLAUDE.md 7.1) · ผู้ให้บริการได้เฉพาะลูกค้าข้อมูลตัวอย่าง (HANDOFF 204)
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { signSsoToken, type SsoClaims } from '../src/sso.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); };
/** เรียกแบบ WTS-HR: ไม่มีคุกกี้ ไม่มีกุญแจ API */
const companiesOf = async (token: unknown) => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/sso/companies', payload: { token } as object });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const launchHr = async () => {
  const r = await call('POST', '/api/v1/hub/launch', { module: 'hr' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return (r.body.url as string).split('#buddy_sso=')[1]!;
};

beforeAll(async () => {
  process.env.BUDDY_APP_HOSTS = '*.example.test';
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('รายชื่อบริษัทสำหรับ WTS-HR ด้วยบัตรผ่าน', () => {
  const ids: Record<string, string> = {};
  const HR = 'https://hr.example.test/';
  /** บัตรผ่านที่ Buddy ลงนามเอง (ใช้กุญแจเดียวกับ Hub) — สำหรับกรณีที่ Hub ไม่ยอมออกให้ */
  const sign = (over: Partial<Omit<SsoClaims, 'iat' | 'exp' | 'jti'>>, now = Date.now()) => signSsoToken({
    iss: 'https://buddy.example.test', aud: 'wts-sop', sub: ids.aAdmin!, name: 'x', preferred_username: 'x',
    buddy: { tenant: { id: ids.tA!, code: 'SSOA', name: 'ลูกค้า A' }, company: { id: ids.a1!, code: 'SA1', name_th: 'x', tax_id: null }, branch: null, admin: true, platform: false },
    ...over,
  }, now).token;

  it('ตั้งลูกค้า A (3 บริษัท · ผู้ใช้เห็นบางบริษัท) และลูกค้า B (1 บริษัท) · เปิดใช้ WTS-HR', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.platform = (await call('GET', '/api/v1/auth/me')).body.user.id;
    for (const [code, u, pw] of [['SSOA', 'a.admin', 'passA1234'], ['SSOB', 'b.admin', 'passB1234']]) {
      expect((await call('POST', '/api/v1/tenants', { is_demo: true, code, name: `ลูกค้า ${code}`, admin_username: u, admin_name: `ผู้ดูแล ${code}`, admin_password: pw })).status).toBe(200);
    }
    const tenants = (await call('GET', '/api/v1/tenants')).body as Array<{ id: string; code: string }>;
    ids.tA = tenants.find((t) => t.code === 'SSOA')!.id; ids.tB = tenants.find((t) => t.code === 'SSOB')!.id;
    for (const t of [ids.tA, ids.tB]) expect((await call('PUT', `/api/v1/tenants/${t}/modules`, { modules: [{ key: 'hr', enabled: true, app_url: HR }] })).status).toBe(200);

    await as('a.admin', 'passA1234');
    ids.aAdmin = (await call('GET', '/api/v1/auth/me')).body.user.id;
    for (const code of ['SA1', 'SA2', 'SA3']) {
      const r = await call('POST', '/api/v1/companies', { code, name_th: `บริษัท ${code} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      ids[code.toLowerCase()] = r.body.id;
    }
    // SA2 ทำเงินเดือนที่ WTS-HR · SA1 ใส่ชื่ออังกฤษ เลขผู้เสียภาษี ประกันสังคม
    await call('POST', '/api/v1/auth/select', { company_id: ids.sa2 });
    expect((await call('PUT', '/api/v1/company/payroll-source', { source: 'wts-sop' })).status).toBe(200);
    await sql`UPDATE sys_company SET name_en = 'SA One Co., Ltd.', tax_id = '0105556000010', social_security_no = '1000123456', phone = '02-000-0000' WHERE id = ${ids.sa1!}`.execute(database.db);
    const mk = async (username: string, companies: string[], app_access?: string[]) => {
      const r = await call('POST', '/api/v1/users', { username, display_name: username, password: 'pass12345', approval_level: 4, companies, tenant_id: ids.tA, ...(app_access ? { app_access } : {}) });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.id as string;
    };
    ids.u1 = await mk('u.a1', [ids.sa1!, ids.sa3!]);
    ids.uPos = await mk('u.pos', [ids.sa1!], ['pos']);

    await as('b.admin', 'passB1234');
    ids.bAdmin = (await call('GET', '/api/v1/auth/me')).body.user.id;
    ids.sb1 = (await call('POST', '/api/v1/companies', { code: 'SB1', name_th: 'บริษัท บีหนึ่ง จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
  });

  it('ผู้ดูแลของลูกค้า A: บัตรผ่านจาก Hub → ทุกบริษัทของลูกค้า A (ไม่ต้องเข้าระบบ) พร้อมข้อมูลกิจการและที่ทำเงินเดือน', async () => {
    await as('a.admin', 'passA1234');
    await call('POST', '/api/v1/auth/select', { company_id: ids.sa1 });
    const token = await launchHr();
    cookie = '';
    const r = await companiesOf(token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.tenant).toEqual({ code: 'SSOA', name: 'ลูกค้า SSOA' });
    expect(r.body.companies.map((c: { code: string; pay_source: string }) => `${c.code}:${c.pay_source}`)).toEqual(['SA1:buddy', 'SA2:wts-sop', 'SA3:buddy']);
    const sa1 = r.body.companies[0];
    expect(sa1).toMatchObject({ name_th: 'บริษัท SA1 จำกัด', name_en: 'SA One Co., Ltd.', tax_id: '0105556000010', branch_no: '00000', social_security_no: '1000123456', phone: '02-000-0000' });
    expect(typeof sa1.vat_registered).toBe('boolean');
    expect(Object.keys(sa1).sort()).toEqual(['address_en', 'address_th', 'branch_no', 'code', 'name_en', 'name_th', 'pay_source', 'phone', 'social_security_no', 'tax_id', 'vat_registered', 'zip_code']);
    // ไม่มีรหัสภายใน (id) และไม่มีบริษัทของลูกค้าอื่น
    expect(JSON.stringify(r.body)).not.toMatch(new RegExp(`${ids.sb1}|${ids.tB}|SB1|SSOB`));
    // ใช้ซ้ำได้จนหมดอายุ (อ่านอย่างเดียว)
    expect((await companiesOf(token)).status).toBe(200);
  });

  it('ผู้ใช้ทั่วไป: เฉพาะบริษัทที่ได้รับสิทธิ์ · ผู้ใช้ที่ไม่ได้รับสิทธิ์เปิด WTS-HR = 403 · ผู้ใช้ถูกระงับ = 401', async () => {
    await as('u.a1', 'pass12345');
    await call('POST', '/api/v1/auth/select', { company_id: ids.sa1 });
    const token = await launchHr();
    const r = await companiesOf(token);
    expect(r.body.companies.map((c: { code: string }) => c.code)).toEqual(['SA1', 'SA3']);
    const pos = await companiesOf(sign({ sub: ids.uPos! }));
    expect([pos.status, pos.body.error.message]).toEqual([403, expect.stringMatching(/ยังไม่ให้สิทธิ์คุณเปิด WTS-HR/)]);
    await sql`UPDATE sys_user SET status = 'I' WHERE id = ${ids.u1!}`.execute(database.db);
    expect((await companiesOf(token)).status).toBe(401);
    await sql`UPDATE sys_user SET status = 'A' WHERE id = ${ids.u1!}`.execute(database.db);
  });

  it('ข้ามลูกค้าไม่ได้ (7.1): ลูกค้า B ได้เฉพาะ SB1 · บัตรผ่านของผู้ใช้ลูกค้า B ที่ระบุลูกค้า A ไม่ได้บริษัทของ A', async () => {
    await as('b.admin', 'passB1234');
    await call('POST', '/api/v1/auth/select', { company_id: ids.sb1 });
    const r = await companiesOf(await launchHr());
    expect([r.body.tenant.code, r.body.companies.map((c: { code: string }) => c.code)]).toEqual(['SSOB', ['SB1']]);
    const cross = await companiesOf(sign({ sub: ids.bAdmin! }));   // tenant ในบัตร = A แต่ผู้ใช้อยู่ B
    expect(cross.status).toBe(401);
    expect(JSON.stringify(cross.body)).not.toMatch(/SA1|SA2|SA3/);
    // body ส่งรหัสลูกค้า/บริษัทมาเองก็ไม่มีผล
    const extra = await app.inject({ method: 'POST', url: '/api/v1/sso/companies', payload: { token: sign({ sub: ids.bAdmin!, buddy: { tenant: { id: ids.tB!, code: 'SSOB', name: 'x' }, company: { id: ids.sb1!, code: 'SB1', name_th: 'x', tax_id: null }, branch: null, admin: true, platform: false } }), tenant_id: ids.tA, company_id: ids.sa1 } });
    expect(JSON.parse(extra.body).companies.map((c: { code: string }) => c.code)).toEqual(['SB1']);
  });

  it('บัตรผ่านผิด: โปรแกรมอื่น (pos) · หมดอายุ · ถูกแก้ · ไม่ถูกรูปแบบ · ไม่ส่ง → ไม่ได้ข้อมูล พร้อมข้อความไทย', async () => {
    const pos = await companiesOf(sign({ aud: 'wts-pos' }));
    expect([pos.status, pos.body.error.code, pos.body.error.message]).toEqual([401, 'SSO_INVALID', expect.stringMatching(/ออกให้โปรแกรมอื่น/)]);
    const old = await companiesOf(sign({}, Date.now() - 10 * 60_000));
    expect([old.status, old.body.error.message]).toEqual([401, expect.stringMatching(/หมดอายุ/)]);
    const [h, p, s] = sign({}).split('.') as [string, string, string];
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: ids.platform, buddy: { ...claims.buddy, tenant: { ...claims.buddy.tenant, id: ids.tB } } })).toString('base64url');
    const bad = await companiesOf(`${h}.${forged}.${s}`);
    expect([bad.status, bad.body.error.message]).toEqual([401, expect.stringMatching(/ลายเซ็น/)]);
    for (const t of ['abc', 'a.b.c', `${h}.${p}`]) {
      const r = await companiesOf(t);
      expect([t, r.status, r.body.error.code]).toEqual([t, 401, 'SSO_INVALID']);
      expect(r.body.error.message).toMatch(/[฀-๿]/);
    }
    expect((await companiesOf(undefined)).status).toBe(400);
  });

  it('เจ้าหน้าที่ผู้ให้บริการ: ลูกค้าข้อมูลตัวอย่างได้ · ลูกค้าจริงไม่ได้ (PROVIDER_LOCKED)', async () => {
    const tok = sign({ sub: ids.platform! });
    expect((await companiesOf(tok)).body.companies.map((c: { code: string }) => c.code)).toEqual(['SA1', 'SA2', 'SA3']);
    await sql`UPDATE sys_tenant SET is_demo = false WHERE id = ${ids.tA!}`.execute(database.db);
    const locked = await companiesOf(tok);
    expect([locked.status, locked.body.error.code]).toEqual([403, 'PROVIDER_LOCKED']);
    // ผู้ดูแลของลูกค้าเองยังได้ตามปกติ
    expect((await companiesOf(sign({}))).body.companies).toHaveLength(3);
    await sql`UPDATE sys_tenant SET is_demo = true WHERE id = ${ids.tA!}`.execute(database.db);
  });

  it('ลูกค้าปิด WTS-HR แล้ว = 403', async () => {
    await as('admin', 'secret123');
    expect((await call('PUT', `/api/v1/tenants/${ids.tB}/modules`, { modules: [{ key: 'hr', enabled: false }] })).status).toBe(200);
    const r = await companiesOf(sign({ sub: ids.bAdmin!, buddy: { tenant: { id: ids.tB!, code: 'SSOB', name: 'x' }, company: { id: ids.sb1!, code: 'SB1', name_th: 'x', tax_id: null }, branch: null, admin: true, platform: false } }));
    expect([r.status, r.body.error.message]).toEqual([403, expect.stringMatching(/ยังไม่ได้เปิดใช้ WTS-HR/)]);
  });
});
