/**
 * แอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344)
 * - ค้นพบ/ลงทะเบียน/อนุญาต OAuth 2.1 + PKCE · ปกติปิด · ผู้ดูแลเปิดและเลือกกลุ่ม · เลือกกลุ่มแล้วสิทธิ์เมนูอื่นของกลุ่มเท่าเดิม
 * - เครื่องมืออ่านได้ตามสิทธิ์ของผู้ใช้ · ไม่มีเครื่องมือเขียน · โทเคน MCP ใช้กับ API อื่นไม่ได้ · ภายในก็เรียก API เขียนไม่ได้
 * - ข้ามลูกค้าไม่ได้ · ผู้ไม่มีสิทธิ์ถูกปฏิเสธ · เพิกถอน/ปิด = ใช้ไม่ได้ทันที · เจ้าหน้าที่ผู้ให้บริการ = เฉพาะลูกค้าข้อมูลตัวอย่าง · บันทึกทุกการเรียกโดยไม่เก็บผล
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { MCP_TOOLS, taxIdCheckDigit } from '@buddy/core';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { mcpContext } from '../src/modules/mcp-oauth.js';
import { withMcpInternal } from '../src/modules/mcp-rules.js';
import { openTestDatabase } from './test-db.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any; raw: string; headers: Record<string, unknown> };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: { ...(cookie ? { cookie } : {}), ...headers } });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  let parsed: unknown = null;
  try { parsed = r.body ? JSON.parse(r.body) : null; } catch { parsed = null; }
  return { status: r.statusCode, body: parsed, raw: r.body, headers: r.headers };
}
const as = async (u: string, p: string, company?: string) => {
  cookie = '';
  expect((await call('POST', '/api/v1/auth/login', { username: u, password: p })).status).toBe(200);
  if (company) expect((await call('POST', '/api/v1/auth/select', { company_id: company })).status).toBe(200);
};
const tid = (n: number) => { const b = `0105565${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
/** ที่อยู่ประตู MCP ตามที่ server ประกาศ (ชุดทดสอบไม่ตั้ง BUDDY_PUBLIC_URL) */
let RES = '';

/** ลูกค้า 1 ราย + บริษัท + ลูกค้า (คู่ค้า) 1 ราย + ใบกำกับ 1 ใบ (มีใบสำคัญ) */
async function customer(k: string, n: number, demo: boolean) {
  await as('admin', 'secret123');
  const t = await call('POST', '/api/v1/tenants', { is_demo: true, code: `MC${k}`, name: `ลูกค้า MCP ${k}`, admin_username: `mc${k.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${k}`, admin_password: 'passMcp1234' });
  expect(t.status, t.raw).toBe(200);
  await as(`mc${k.toLowerCase()}.admin`, 'passMcp1234');
  const co = await call('POST', '/api/v1/companies', { code: `MC${k}CO`, name_th: `บริษัท เอไอ ${k} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' });
  expect(co.status, co.raw).toBe(200);
  expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
  const cu = await call('POST', '/api/v1/customers', { code: `CMCP${k}`, name: `ห้างคู่ค้า ${k}`, tax_id: tid(n), phone: '021234567' });
  expect(cu.status, cu.raw).toBe(200);
  const u = await call('POST', '/api/v1/data-tables/20/rows', { code: 'PC', name_th: 'ชิ้น', rate: '1' });
  const wh = (await call('GET', '/api/v1/lookups?types=WH')).body.WH[0]?.id ?? (await call('POST', '/api/v1/data-tables/21/rows', { code: 'W1', name_th: 'คลังหลัก' })).body.id;
  const item = await call('POST', '/api/v1/services', { code: `${20 + n}-SERV-000001`, name_th: `บริการ ${k}`, base_unit_id: u.body.id,
    accounts: { revenue: ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_group: string; is_control: boolean; status: string }>).find((x) => x.account_group === '4' && !x.is_control && x.status === 'A')!.id } });
  expect(item.status, item.raw).toBe(200);
  const type = (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id as string;
  const iv = await call('POST', '/api/v1/sales-invoices', { doc_type_id: type, doc_date: '2026-11-05', party_id: cu.body.id, price_type: '2', vat_rate: 7,
    lines: [{ item_id: item.body.id, warehouse_id: wh, qty: '1', unit_id: u.body.id, unit_price: '1000' }] });
  expect(iv.status, iv.raw).toBe(200);
  // ลูกค้าจริง: ผู้ให้บริการตั้งรหัสผ่านให้ไม่ได้ — สร้างแบบข้อมูลตัวอย่างแล้วเปลี่ยนเป็นลูกค้าจริง
  if (!demo) await database.db.updateTable('sys_tenant').set({ is_demo: false }).where('id', '=', t.body.id).execute();
  return co.body.id as string;
}

const pkce = () => { const verifier = randomBytes(48).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; };
async function register() {
  const r = await call('POST', '/oauth/register', { client_name: 'Claude', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], token_endpoint_auth_method: 'none' });
  expect(r.status, r.raw).toBe(201);
  return r.body.client_id as string;
}
const authQuery = (clientId: string, challenge: string, state = 'st-1') => new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge,
  code_challenge_method: 'S256', state, scope: 'buddy.read', resource: RES });
/** ผู้ใช้ที่เข้าระบบอยู่ (cookie) กดอนุญาต → แลกโทเคน */
async function connect(clientId: string) {
  const { verifier, challenge } = pkce();
  const q = authQuery(clientId, challenge);
  const ok = await call('POST', '/api/v1/mcp/authorize', { ...Object.fromEntries(q), decision: 'allow' });
  expect(ok.status, ok.raw).toBe(200);
  const back = new URL(ok.body.redirect);
  expect(back.origin + back.pathname).toBe(REDIRECT);
  expect(back.searchParams.get('state')).toBe('st-1');
  const code = back.searchParams.get('code')!;
  const saved = cookie;
  cookie = '';
  const t = await token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT, resource: RES });
  cookie = saved;
  expect(t.status, t.raw).toBe(200);
  return t.body as { access_token: string; refresh_token: string };
}
const token = (form: Record<string, string>) => app.inject({ method: 'POST', url: '/oauth/token', payload: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } })
  .then((r) => ({ status: r.statusCode, body: JSON.parse(r.body), raw: r.body }));
let rpcId = 0;
async function rpc(accessToken: string, method: string, params?: unknown) {
  const r = await app.inject({ method: 'POST', url: '/mcp', payload: { jsonrpc: '2.0', id: ++rpcId, method, ...(params ? { params } : {}) },
    headers: { authorization: `Bearer ${accessToken}`, 'mcp-protocol-version': '2025-11-25', accept: 'application/json, text/event-stream' } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, raw: r.body, headers: r.headers };
}
async function tool(accessToken: string, name: string, args: Record<string, unknown> = {}) {
  const r = await rpc(accessToken, 'tools/call', { name, arguments: args });
  expect(r.status, r.raw).toBe(200);
  const res = r.body.result as { content: Array<{ text: string }>; isError?: boolean };
  return { isError: !!res.isError, text: res.content[0]!.text, data: res.isError ? null : JSON.parse(res.content[0]!.text) };
}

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

describe('แอป AI ภายนอก (MCP อ่านอย่างเดียว)', () => {
  const S = { client: '', coA: '', coB: '', journalA: '' };
  let A: { access_token: string; refresh_token: string };

  it('ค้นพบการอนุญาต (RFC 9728/8414) · ไม่มีโทเคน = 401 บอกที่อยู่ · GET = 405 · ลงทะเบียนแอปได้เฉพาะที่อยู่ https', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    cookie = '';
    const pr = await call('GET', '/.well-known/oauth-protected-resource/mcp');
    expect(pr.status).toBe(200);
    expect(pr.body.resource).toMatch(/\/mcp$/);
    RES = pr.body.resource;
    expect(pr.body.scopes_supported).toEqual(['buddy.read']);
    const as2 = await call('GET', '/.well-known/oauth-authorization-server');
    expect(as2.body).toMatchObject({ code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] });
    expect(as2.body.registration_endpoint).toMatch(/\/oauth\/register$/);
    const no = await app.inject({ method: 'POST', url: '/mcp', payload: { jsonrpc: '2.0', id: 1, method: 'initialize' } });
    expect(no.statusCode).toBe(401);
    expect(String(no.headers['www-authenticate'])).toMatch(/resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/);
    const bad = await app.inject({ method: 'POST', url: '/mcp', payload: { jsonrpc: '2.0', id: 1, method: 'initialize' }, headers: { authorization: 'Bearer bmcp_' + 'x'.repeat(40) } });
    expect(bad.statusCode).toBe(401);
    expect(String(bad.headers['www-authenticate'])).toMatch(/invalid_token/);
    expect((await app.inject({ method: 'GET', url: '/mcp' })).statusCode).toBe(405);
    expect((await call('POST', '/oauth/register', { client_name: 'x', redirect_uris: ['http://evil.example.com/cb'] })).status).toBe(400);
    expect((await call('POST', '/oauth/register', { client_name: 'x', redirect_uris: [] })).status).toBe(400);
    S.client = await register();
    expect(S.client).toMatch(/^mcp_[0-9a-f]{32}$/);
  });

  it('ปกติปิด: หน้าอนุญาตบอกเหตุ · กดอนุญาตไม่ได้ · ผู้ดูแลเปิดแล้วเชื่อมได้ · /oauth/authorize พาไปหน้าอนุญาต', async () => {
    S.coA = await customer('A', 1, true);
    S.coB = await customer('B', 2, false);
    await as('mca.admin', 'passMcp1234', S.coA);
    const { challenge } = pkce();
    const q = authQuery(S.client, challenge);
    const c1 = await call('GET', `/api/v1/mcp/authorize/check?${q}`);
    expect(c1.status, c1.raw).toBe(200);
    expect(c1.body).toMatchObject({ client_name: 'Claude', redirect_host: 'claude.ai', company: { id: S.coA } });
    expect(c1.body.problem).toMatch(/ยังไม่ได้เปิด/);
    expect((await call('POST', '/api/v1/mcp/authorize', { ...Object.fromEntries(q), decision: 'allow' })).status).toBe(403);
    expect((await call('GET', '/api/v1/mcp/status')).body).toMatchObject({ enabled: false, is_admin: true, can_use: true });
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [] })).status).toBe(200);
    expect((await call('GET', `/api/v1/mcp/authorize/check?${q}`)).body.problem).toBeNull();
    // เริ่มจากแอป: ไปหน้าอนุญาตของ Buddy พร้อมเงื่อนไขเดิม · แอป/ที่อยู่รับผลผิด = ไม่ส่งกลับ
    const go = await app.inject({ method: 'GET', url: `/oauth/authorize?${q}` });
    expect(go.statusCode).toBe(302);
    expect(go.headers.location).toBe(`/connect/ai?${q}`);
    const wrong = new URLSearchParams(q); wrong.set('redirect_uri', 'https://evil.example.com/cb');
    expect((await app.inject({ method: 'GET', url: `/oauth/authorize?${wrong}` })).statusCode).toBe(400);
    const noPkce = new URLSearchParams(q); noPkce.delete('code_challenge');
    const r2 = await app.inject({ method: 'GET', url: `/oauth/authorize?${noPkce}` });
    expect(r2.statusCode).toBe(302);
    expect(r2.headers.location).toMatch(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?error=invalid_request/);
    // ไม่อนุญาต = ส่งกลับแอปพร้อม access_denied
    const deny = await call('POST', '/api/v1/mcp/authorize', { ...Object.fromEntries(q), decision: 'deny' });
    expect(new URL(deny.body.redirect).searchParams.get('error')).toBe('access_denied');
  });

  it('แลกโทเคนด้วย PKCE · รหัสใช้ครั้งเดียว · ผิดรหัสพิสูจน์ = invalid_grant · ต่ออายุแบบหมุน', async () => {
    const { verifier, challenge } = pkce();
    const q = authQuery(S.client, challenge);
    const ok = await call('POST', '/api/v1/mcp/authorize', { ...Object.fromEntries(q), decision: 'allow' });
    const code = new URL(ok.body.redirect).searchParams.get('code')!;
    const base = { grant_type: 'authorization_code', code, client_id: S.client, redirect_uri: REDIRECT };
    expect((await token({ ...base, code_verifier: pkce().verifier })).body.error).toBe('invalid_grant');
    // ผิดครั้งเดียว รหัสถูกทิ้ง — ใช้ซ้ำแม้รหัสพิสูจน์ถูกก็ไม่ได้
    expect((await token({ ...base, code_verifier: verifier })).body.error).toBe('invalid_grant');
    A = await connect(S.client);
    expect(A.access_token).toMatch(/^bmcp_/);
    const r = await token({ grant_type: 'refresh_token', refresh_token: A.refresh_token, client_id: S.client });
    expect(r.status, r.raw).toBe(200);
    expect(r.body.access_token).not.toBe(A.access_token);
    expect((await token({ grant_type: 'refresh_token', refresh_token: A.refresh_token, client_id: S.client })).body.error).toBe('invalid_grant');
    expect((await rpc(A.access_token, 'ping')).status).toBe(401);   // โทเคนเดิมถูกแทนแล้ว
    A = r.body;
    // เชื่อมซ้ำแอปเดิม = แทนของเดิม (เหลือรายการใช้งานเดียว)
    const conns = (await call('GET', '/api/v1/mcp/connections')).body as Array<{ status: string; client_name: string }>;
    expect(conns.filter((x) => x.status === 'A')).toHaveLength(1);
  });

  it('เครื่องมืออ่านอย่างเดียวทั้งหมด · ทำงานได้ · ข้อมูลส่วนบุคคลของคู่ค้าไม่ส่ง · บันทึกทุกการเรียกโดยไม่เก็บผล', async () => {
    const init = await rpc(A.access_token, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    expect(init.body.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'buddy-account' } });
    expect(init.body.result.instructions).toMatch(/READ-ONLY/);
    expect((await app.inject({ method: 'POST', url: '/mcp', payload: { jsonrpc: '2.0', method: 'notifications/initialized' }, headers: { authorization: `Bearer ${A.access_token}` } })).statusCode).toBe(202);
    const list = await rpc(A.access_token, 'tools/list');
    const tools = list.body.result.tools as Array<{ name: string; annotations: Record<string, boolean>; inputSchema: { properties: Record<string, unknown> } }>;
    expect(tools.map((t) => t.name).sort()).toEqual(MCP_TOOLS.map((t) => t.name).sort());
    for (const t of tools) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(t.name).not.toMatch(/create|add|update|edit|delete|remove|cancel|post|save|write|approve/);
      expect(Object.keys(t.inputSchema.properties)).not.toContain('company_id');
    }
    const info = await tool(A.access_token, 'company_info');
    expect(info.data.company.name_th).toBe('บริษัท เอไอ A จำกัด');
    expect(info.data.access).toBe('read-only');
    expect(info.data.fiscal_years[0]).toMatchObject({ start: '2026-01-01' });
    const sales = await tool(A.access_token, 'sales_summary', { from: '2569-11-01', to: '2569-11-30', by: 'customer' });
    expect(sales.isError, sales.text).toBe(false);
    expect(JSON.stringify(sales.data.rows)).toContain('CMCPA');
    expect(JSON.stringify(sales.data.rows)).toMatch(/1,?000\.00/);
    const tb = await tool(A.access_token, 'trial_balance', { from: '2026-01-01', to: '2026-11-30' });
    expect(tb.isError, tb.text).toBe(false);
    const ar = await tool(A.access_token, 'receivables', { as_of: '2026-11-30' });
    expect(ar.isError, ar.text).toBe(false);
    expect(JSON.stringify(ar.data)).toContain('CMCPA');
    const party = await tool(A.access_token, 'find_party', { type: 'customer', query: 'CMCP' });
    expect(party.data.results[0]).toMatchObject({ code: 'CMCPA' });
    expect(party.data.results[0]).not.toHaveProperty('tax_id');
    expect(party.data.results[0]).not.toHaveProperty('phone');
    const found = await tool(A.access_token, 'search_documents', { query: 'IV' });
    expect(found.isError, found.text).toBe(false);
    expect(found.data.results.length).toBeGreaterThan(0);
    S.journalA = found.data.results[0].id;
    const doc = await tool(A.access_token, 'get_document', { id: S.journalA });
    expect(doc.isError, doc.text).toBe(false);
    expect(doc.data.voucher.lines.length).toBeGreaterThan(1);
    expect(JSON.stringify(doc.data)).not.toContain(tid(1));
    const reps = await tool(A.access_token, 'list_reports', { search: '7.6' });
    expect(reps.data.reports[0]).toMatchObject({ code: '7.6' });
    const run = await tool(A.access_token, 'run_report', { code: '1.A.1', params: { as_of: '2026-11-30' } });
    expect(run.isError, run.text).toBe(false);
    expect((await tool(A.access_token, 'run_report', { code: 'ZZ.9' })).isError).toBe(true);
    expect((await tool(A.access_token, 'trial_balance', { from: 'yesterday', to: '2026-11-30' })).text).toMatch(/YYYY-MM-DD/);
    // บันทึกการใช้: ชื่อเครื่องมือ/เงื่อนไข ไม่มีตัวข้อมูล
    const logs = (await database.db.selectFrom('sys_activity_log').select(['action', 'detail', 'company_id']).where('module', '=', 'SET.MCP').where('action', '=', 'MCP_TOOL').execute());
    expect(logs.length).toBeGreaterThanOrEqual(10);
    expect(logs.every((l) => l.company_id === S.coA)).toBe(true);
    const all = JSON.stringify(logs.map((l) => l.detail));
    expect(all).toContain('sales_summary');
    expect(all).not.toContain('ห้างคู่ค้า A');
    expect(all).not.toContain('บริษัท เอไอ A');
  });

  it('เขียนไม่ได้: ไม่มีเครื่องมือเขียน · โทเคนใช้กับ API อื่นไม่ได้ · ปลอม header ภายใน = 401 · ภายในเรียก API เขียน = 403', async () => {
    const w = await tool(A.access_token, 'create_invoice', { party: 'x' });
    expect(w.isError).toBe(true);
    expect(w.text).toMatch(/read-only/);
    const saved = cookie; cookie = '';
    expect((await call('GET', '/api/v1/customers', undefined, { authorization: `Bearer ${A.access_token}` })).status).toBe(401);
    expect((await call('POST', '/api/v1/customers', { code: 'HACK', name: 'x' }, { authorization: `Bearer ${A.access_token}` })).status).toBe(401);
    expect((await call('GET', '/api/v1/customers', undefined, { 'x-buddy-mcp': 'guess-' + 'x'.repeat(40) })).status).toBe(401);
    cookie = saved;
    // ด่านในตัวตรวจสิทธิ์: แม้โค้ดเครื่องมือจะเรียก API เขียน/อ่านนอกรายการ ก็ถูกปฏิเสธ (ผู้ดูแลระบบของลูกค้าก็ตาม)
    const admin = await database.db.selectFrom('sys_user').select('id').where('username', '=', 'mca.admin').executeTakeFirstOrThrow();
    const { ctx } = await mcpContext(database.db, admin.id, S.coA, { id: '00000000-0000-0000-0000-000000000000', client_name: 't' });
    expect(ctx).toBeDefined();
    await withMcpInternal(ctx!, async (key) => {
      const h = { 'x-buddy-mcp': key };
      expect((await app.inject({ method: 'POST', url: '/api/v1/customers', payload: { code: 'HACK', name: 'แฮก' }, headers: h })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url: '/api/v1/mcp/settings', payload: { enabled: false }, headers: h })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/api/v1/users', headers: h })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/api/v1/backup/companies', headers: h })).statusCode).toBeGreaterThanOrEqual(403);
      expect((await app.inject({ method: 'GET', url: '/api/v1/customers?q=CMCP', headers: h })).statusCode).toBe(200);
    });
    expect((await database.db.selectFrom('md_customer').select('id').where('code', '=', 'HACK').execute())).toHaveLength(0);
  });

  it('ข้ามลูกค้าไม่ได้: เห็นเฉพาะบริษัทที่อนุญาต · เอกสารของลูกค้าอื่น = ไม่พบ · ผู้ดูแลลูกค้าอื่นไม่เห็น/เพิกถอนไม่ได้', async () => {
    await as('mcb.admin', 'passMcp1234', S.coB);
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [] })).status).toBe(200);
    const conns = (await call('GET', '/api/v1/mcp/connections')).body as unknown[];
    expect(conns).toHaveLength(0);
    const B = await connect(S.client);
    const jB = ((await call('GET', '/api/v1/gl/journals')).body.rows as Array<{ id: string }>)[0]!.id;
    const other = await tool(A.access_token, 'get_document', { id: jB });
    expect(other.isError).toBe(true);
    const infoB = await tool(B.access_token, 'company_info');
    expect(infoB.data.company.name_th).toBe('บริษัท เอไอ B จำกัด');
    expect(JSON.stringify((await tool(B.access_token, 'find_party', { type: 'customer', query: 'CMCP' })).data)).not.toContain('CMCPA');
    const grantA = (await database.db.selectFrom('sys_mcp_grant').select('id').where('company_id', '=', S.coA).where('status', '=', 'A').executeTakeFirstOrThrow()).id;
    expect((await call('POST', `/api/v1/mcp/connections/${grantA}/revoke`)).status).toBe(404);
    expect((await tool(A.access_token, 'company_info')).isError).toBe(false);
  });

  it('ผู้ไม่มีสิทธิ์ถูกปฏิเสธ · ผู้ดูแลเลือกกลุ่มแล้วใช้ได้ (สิทธิ์เมนูอื่นของกลุ่มเท่าเดิม) · ถอนกลุ่ม = ใช้ไม่ได้ทันที', async () => {
    await as('mca.admin', 'passMcp1234', S.coA);
    const grp = (await call('POST', '/api/v1/user-groups', { code: 'STAFF', name: 'พนักงาน' })).body.id as string;
    const u = await call('POST', '/api/v1/users', { username: 'mca.clerk', display_name: 'พนักงาน เอ', password: 'clerkPass123', approval_level: 0, user_group_id: grp, companies: [S.coA] });
    expect(u.status, u.raw).toBe(200);
    await as('mca.clerk', 'clerkPass123', S.coA);
    const before = (await call('GET', '/api/v1/gl/journals')).status;
    const q = authQuery(S.client, pkce().challenge);
    const c = await call('GET', `/api/v1/mcp/authorize/check?${q}`);
    expect(c.body.problem).toMatch(/ไม่มีสิทธิ์เชื่อมแอป AI/);
    expect((await call('POST', '/api/v1/mcp/authorize', { ...Object.fromEntries(q), decision: 'allow' })).status).toBe(403);
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [grp] })).status).toBe(403);   // ไม่ใช่ผู้ดูแล
    await as('mca.admin', 'passMcp1234', S.coA);
    const st = await call('GET', '/api/v1/mcp/status');
    expect(st.body.groups.map((g: { code: string }) => g.code)).toContain('STAFF');
    expect(st.body.groups.map((g: { code: string }) => g.code)).not.toContain('ADMIN');
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [grp] })).status).toBe(200);
    await as('mca.clerk', 'clerkPass123', S.coA);
    expect((await call('GET', '/api/v1/gl/journals')).status).toBe(before);   // ติ๊กเชื่อมแอป AI ไม่ทำให้กลุ่มเข้าโหมดตารางสิทธิ์
    const C = await connect(S.client);
    expect((await tool(C.access_token, 'company_info')).isError).toBe(false);
    // ผู้ใช้เห็นเฉพาะการเชื่อมต่อของตัวเอง
    const mine = (await call('GET', '/api/v1/mcp/connections')).body as Array<{ username: string }>;
    expect(mine.map((x) => x.username)).toEqual(['mca.clerk']);
    await as('mca.admin', 'passMcp1234', S.coA);
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [] })).status).toBe(200);
    const denied = await rpc(C.access_token, 'tools/call', { name: 'company_info', arguments: {} });
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toMatch(/ไม่มีสิทธิ์/);
    expect((await token({ grant_type: 'refresh_token', refresh_token: C.refresh_token, client_id: S.client })).body.error).toBe('invalid_grant');
    // ผู้ดูแลเห็นทุกคน
    const every = (await call('GET', '/api/v1/mcp/connections')).body as Array<{ username: string }>;
    expect(new Set(every.map((x) => x.username))).toEqual(new Set(['mca.admin', 'mca.clerk']));
  });

  it('เพิกถอน = ใช้ไม่ได้ทันที (บันทึกเหตุการณ์) · ปิดทั้งบริษัท = ตัดทุกการเชื่อมต่อ', async () => {
    await as('mca.admin', 'passMcp1234', S.coA);
    const g = (await call('GET', '/api/v1/mcp/connections')).body.find((x: { username: string; status: string }) => x.username === 'mca.admin' && x.status === 'A');
    expect(g.calls_30d).toBeGreaterThan(5);
    expect((await call('POST', `/api/v1/mcp/connections/${g.id}/revoke`)).status).toBe(200);
    expect((await rpc(A.access_token, 'ping')).status).toBe(401);
    expect((await token({ grant_type: 'refresh_token', refresh_token: A.refresh_token, client_id: S.client })).body.error).toBe('invalid_grant');
    expect((await call('POST', `/api/v1/mcp/connections/${g.id}/revoke`)).status).toBe(400);
    const D = await connect(S.client);
    expect((await rpc(D.access_token, 'ping')).status).toBe(200);
    const off = await call('PUT', '/api/v1/mcp/settings', { enabled: false, group_ids: [] });
    expect(off.body.revoked).toBe(2);   // ของผู้ดูแล + ของพนักงาน (ถอนกลุ่มแล้วใช้ไม่ได้ แต่รายการยังค้าง จนปิดทั้งบริษัท)
    expect((await rpc(D.access_token, 'ping')).status).toBe(401);
    const acts = (await database.db.selectFrom('sys_activity_log').select('action').where('company_id', '=', S.coA).where('module', '=', 'SET.MCP').execute()).map((x) => x.action);
    for (const x of ['MCP_ON', 'MCP_OFF', 'MCP_GROUPS', 'MCP_CONNECT', 'MCP_REVOKE', 'MCP_TOOL']) expect(acts).toContain(x);
  });

  it('เจ้าหน้าที่ผู้ให้บริการ: ลูกค้าจริง = ไม่ได้ · ลูกค้าข้อมูลตัวอย่าง = ได้', async () => {
    const pv = await database.db.selectFrom('sys_user').select('id').where('username', '=', 'admin').executeTakeFirstOrThrow();
    const real = await mcpContext(database.db, pv.id, S.coB);
    expect(real.ctx).toBeUndefined();
    expect(real.problem).toMatch(/ผู้ให้บริการ/);
    await as('mca.admin', 'passMcp1234', S.coA);
    expect((await call('PUT', '/api/v1/mcp/settings', { enabled: true, group_ids: [] })).status).toBe(200);
    expect((await mcpContext(database.db, pv.id, S.coA)).ctx).toBeDefined();
  });
});
