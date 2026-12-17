import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { sql } from 'kysely';
import { z } from 'zod';
import { MCP_MENU, MCP_SCOPE, MCP_TOOLS, mcpRedirectProblem, normalizeAppAccess } from '@buddy/core';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { AppError, badRequest, forbidden, notFound, parse, PROVIDER_LOCKED, requireAuth, requireCompany, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { rateLimit } from '../botguard.js';
import { canAccessCompany, tenantActive, tenantIsDemo } from './auth.js';
import { allowedFor, whyText } from './permissions.js';

/**
 * แอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344) — การอนุญาตแบบ OAuth 2.1 + PKCE ตามข้อกำหนด MCP 2025-11-25
 * - แอปลงทะเบียนตัวเอง (RFC 7591 · แอปสาธารณะ ไม่มีรหัสลับ) → พาผู้ใช้มาหน้า /connect/ai ของ Buddy
 *   ผู้ใช้เข้าระบบตามปกติ (รหัสผ่าน + ยืนยันสองขั้น) แล้วกด "อนุญาต" → แอปได้โทเคนอ่านอย่างเดียว ผูก 1 ผู้ใช้ × 1 บริษัท (บริษัทที่เลือกอยู่ใน session)
 * - โทเคนเข้าใช้อายุ 1 ชั่วโมง · โทเคนต่ออายุ 30 วัน ใช้ได้ครั้งเดียว (ได้ชุดใหม่ทุกครั้ง) · เก็บเฉพาะ SHA-256
 * - ทุกครั้งที่ใช้ ตรวจใหม่: ผู้ใช้/บริษัท/ลูกค้ายังใช้งาน · บริษัทเปิดเชื่อมแอป AI · ผู้ใช้ยังมีสิทธิ์ที่เมนูนี้ · เจ้าหน้าที่ผู้ให้บริการ = เฉพาะลูกค้าข้อมูลตัวอย่าง
 * - ผู้ใช้/ผู้ดูแลระบบเพิกถอนได้ที่หน้า AI ช่วยงาน › เชื่อมแอป AI ภายนอก (สถานะ I ไม่ลบ) · ไม่มีโทเคนใดเขียนข้อมูลได้ (mcp-rules.ts)
 */

const ACCESS_TTL = 3600;               // วินาที
const REFRESH_DAYS = 30;
const CODE_TTL = 10 * 60_000;          // ms
const ACCESS_PREFIX = 'bmcp_', REFRESH_PREFIX = 'bmcpr_';
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const b64sha = (t: string) => createHash('sha256').update(t).digest('base64url');

export const baseUrl = (req: FastifyRequest, cfg: Config) => cfg.publicUrl ?? `${req.protocol}://${req.host}`;
export const mcpResource = (req: FastifyRequest, cfg: Config) => `${baseUrl(req, cfg)}/mcp`;
const sameResource = (given: string, want: string) => given.replace(/\/+$/, '') === want;

/* ------------------------------------------------------------------ บริบทผู้ใช้ของการอนุญาต */

/**
 * บริบทผู้ใช้ที่แอป AI ใช้อ่านข้อมูล (เหมือนผู้ใช้เปิดหน้าจอเอง แต่ไม่มี session) — problem = เหตุที่ใช้ไม่ได้ (ข้อความไทย)
 * บริษัทมาจากการอนุญาตเท่านั้น · ลูกค้า (tenant) = ลูกค้าเจ้าของบริษัท
 */
export async function mcpContext(db: Db, userId: string, companyId: string, grant?: { id: string; client_name: string }): Promise<{ ctx?: AuthContext; problem?: string }> {
  const u = await db.selectFrom('sys_user as u')
    .leftJoin('sys_user_group as g', (j) => j.onRef('g.id', '=', 'u.user_group_id').on('g.deleted_at', 'is', null)).leftJoin('sys_tenant as t', 't.id', 'u.tenant_id')
    .select(['u.id', 'u.username', 'u.display_name', 'u.status', 'u.tenant_id', 'u.approval_level', 'u.check_rights', 'u.user_group_id', 'u.app_access',
      'g.code as group_code', 'g.tenant_id as group_tenant_id', 't.status as tenant_status', 't.expires_on as tenant_expires'])
    .where('u.id', '=', userId).where('u.deleted_at', 'is', null).executeTakeFirst();
  if (!u || u.status !== 'A') return { problem: 'ผู้ใช้นี้ถูกระงับหรือถูกลบแล้ว' };
  if (u.tenant_id && !tenantActive(u.tenant_status, u.tenant_expires)) return { problem: 'บัญชีผู้ใช้บริการถูกระงับหรือหมดอายุ' };
  const c = await db.selectFrom('sys_company').select(['id', 'tenant_id', 'status', 'mcp_enabled']).where('id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!c || c.status !== 'A') return { problem: 'บริษัทนี้ถูกระงับหรือถูกลบแล้ว' };
  const isAdmin = u.group_code === 'ADMIN' && (u.group_tenant_id ?? null) === (u.tenant_id ?? null);
  const isPlatform = isAdmin && !u.tenant_id;
  // HANDOFF 204: เจ้าหน้าที่ผู้ให้บริการเปิดข้อมูลบัญชีได้เฉพาะลูกค้าข้อมูลตัวอย่าง — ผ่านแอป AI ก็เช่นกัน
  if (!u.tenant_id && c.tenant_id && !(await tenantIsDemo(db, c.tenant_id))) return { problem: PROVIDER_LOCKED };
  if (u.tenant_id && u.tenant_id !== c.tenant_id) return { problem: 'บริษัทนี้ไม่ใช่ของกิจการของผู้ใช้' };
  if (!(await canAccessCompany(db, { userId: u.id, isAdmin, isPlatform, tenantId: u.tenant_id }, c.id))) return { problem: 'ผู้ใช้นี้ไม่มีสิทธิ์เข้าบริษัทนี้แล้ว' };
  if (!c.mcp_enabled) return { problem: 'ผู้ดูแลระบบของบริษัทยังไม่ได้เปิด "เชื่อมแอป AI ภายนอก" (หรือปิดไปแล้ว) — ให้ผู้ดูแลระบบเปิดที่ AI ช่วยงาน › เชื่อมแอป AI ภายนอก' };
  const ctx: AuthContext = {
    sessionId: '', mcp: grant ? { grantId: grant.id, clientName: grant.client_name } : undefined,
    userId: u.id, username: u.username, displayName: u.display_name,
    // ทำงานในขอบเขตของลูกค้าเจ้าของบริษัท (เหมือนกุญแจ API) — ไม่ใช้ทางผ่านของผู้ให้บริการ
    isAdmin, isPlatform: false, tenantId: c.tenant_id, companyId: c.id, branchId: null, workDate: null,
    approvalLevel: u.approval_level, checkRights: u.check_rights, groupId: u.user_group_id, apps: normalizeAppAccess(u.app_access),
  };
  const r = await allowedFor(db, ctx, MCP_MENU, 'read');
  if (!r.allowed) return { problem: `ไม่มีสิทธิ์เชื่อมแอป AI ภายนอก (${whyText(r, ctx, MCP_MENU, 'read')})` };
  return { ctx };
}

/* ------------------------------------------------------------------ คำขออนุญาต (authorize) */

const authorizeQuery = z.object({
  response_type: z.string().max(40).optional(), client_id: z.string().max(80), redirect_uri: z.string().max(500),
  state: z.string().max(1000).optional(), scope: z.string().max(300).optional(), resource: z.string().max(500).optional(),
  code_challenge: z.string().max(200).optional(), code_challenge_method: z.string().max(20).optional(),
});
type AuthorizeQuery = z.infer<typeof authorizeQuery>;
type ClientRow = { id: string; client_id: string; client_name: string; redirect_uris: unknown };

/** ตรวจคำขออนุญาต: แอป/ที่อยู่รับผลผิด = แสดงข้อผิดพลาด (ไม่ส่งกลับแอป) · ข้ออื่นผิด = ส่งกลับแอปพร้อม error */
async function checkAuthorize(db: Db, resource: string, raw: unknown): Promise<{ q: AuthorizeQuery; client: ClientRow; redirectError?: [string, string] }> {
  const p = authorizeQuery.safeParse(raw);
  if (!p.success) throw badRequest('ลิงก์ขออนุญาตไม่ครบหรือไม่ถูกต้อง — เริ่มเชื่อมต่อใหม่จากแอป AI');
  const q = p.data;
  const client = await db.selectFrom('sys_mcp_client').select(['id', 'client_id', 'client_name', 'redirect_uris']).where('client_id', '=', q.client_id).where('deleted_at', 'is', null).executeTakeFirst();
  if (!client) throw badRequest('ไม่พบแอปที่ขอเชื่อมต่อ (ยังไม่ได้ลงทะเบียน หรือลงทะเบียนนานแล้ว) — เริ่มเชื่อมต่อใหม่จากแอป AI');
  if (!urisOf(client.redirect_uris).includes(q.redirect_uri)) throw badRequest('ที่อยู่รับผลไม่ตรงกับที่แอปลงทะเบียนไว้ — ไม่อนุญาตเพื่อความปลอดภัย · เริ่มเชื่อมต่อใหม่จากแอป AI');
  let redirectError: [string, string] | undefined;
  if (q.response_type !== 'code') redirectError = ['unsupported_response_type', 'response_type must be code'];
  else if (!q.code_challenge || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge) || q.code_challenge_method !== 'S256') redirectError = ['invalid_request', 'PKCE with code_challenge_method=S256 is required'];
  else if (q.resource && !sameResource(q.resource, resource)) redirectError = ['invalid_target', `resource must be ${resource}`];
  return { q, client, redirectError };
}
const urisOf = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? (JSON.parse(v) as unknown[]) : []).map(String);
function withParams(uri: string, params: Record<string, string | undefined>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}

/** รหัสอนุญาตใช้ครั้งเดียว อายุ 10 นาที — เก็บในหน่วยความจำ (เครื่องเดียว เหมือนรหัสทางอีเมล) */
type Code = { clientRef: string; clientId: string; clientName: string; redirectUri: string; challenge: string; resource: string; userId: string; companyId: string; exp: number };
const codes = new Map<string, Code>();
function sweepCodes() { const now = Date.now(); for (const [k, v] of codes) if (v.exp < now) codes.delete(k); }

/* ------------------------------------------------------------------ โทเคน */

const newTokens = () => {
  const access = ACCESS_PREFIX + randomBytes(32).toString('base64url'), refresh = REFRESH_PREFIX + randomBytes(32).toString('base64url');
  return { access, refresh, set: {
    access_hash: sha(access), access_expires: sql<string>`now() + ${`${ACCESS_TTL} seconds`}::interval` as unknown as string,
    refresh_hash: sha(refresh), refresh_expires: sql<string>`now() + ${`${REFRESH_DAYS} days`}::interval` as unknown as string,
  } };
};
const tokenBody = (t: { access: string; refresh: string }) => ({ access_token: t.access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: t.refresh, scope: MCP_SCOPE });

/** โทเคนเข้าใช้ → การอนุญาตที่ยังใช้ได้ (ไม่พบ/หมดอายุ/เพิกถอน = null) */
export async function grantOfAccessToken(db: Db, header: string | undefined, resource: string) {
  const m = /^Bearer\s+(bmcp_[A-Za-z0-9_-]{20,100})$/i.exec(header?.trim() ?? '');
  if (!m) return null;
  const h = sha(m[1]!);
  const g = await db.selectFrom('sys_mcp_grant').select(['id', 'company_id', 'user_id', 'client_name', 'access_hash', 'resource', 'last_used_at'])
    .where('access_hash', '=', h).where('status', '=', 'A').where('deleted_at', 'is', null).where('access_expires', '>', sql<string>`now()`).executeTakeFirst();
  if (!g || !g.access_hash || !timingSafeEqual(Buffer.from(g.access_hash), Buffer.from(h)) || !sameResource(g.resource, resource)) return null;
  return g;
}
export async function touchGrant(db: Db, g: { id: string; last_used_at: string | null }, ip: string | undefined) {
  if (g.last_used_at && Date.now() - new Date(g.last_used_at).getTime() < 60_000) return;
  await db.updateTable('sys_mcp_grant').set({ last_used_at: sql`now()` as never, last_used_ip: ip?.slice(0, 60) ?? null }).where('id', '=', g.id).execute();
}

/* ------------------------------------------------------------------ เส้นทาง */

export async function mcpOauthRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const protectedResource = (req: FastifyRequest) => ({
    resource: mcpResource(req, cfg), authorization_servers: [baseUrl(req, cfg)], scopes_supported: [MCP_SCOPE], bearer_methods_supported: ['header'],
    resource_name: 'Buddy Account', resource_documentation: `${baseUrl(req, cfg)}/ai/connector`,
  });
  // RFC 9728 — ทั้งแบบมีชื่อทาง (/mcp) และไม่มี
  app.get('/.well-known/oauth-protected-resource', async (req) => protectedResource(req));
  app.get('/.well-known/oauth-protected-resource/mcp', async (req) => protectedResource(req));
  // RFC 8414
  app.get('/.well-known/oauth-authorization-server', async (req) => {
    const b = baseUrl(req, cfg);
    return {
      issuer: b, authorization_endpoint: `${b}/oauth/authorize`, token_endpoint: `${b}/oauth/token`, registration_endpoint: `${b}/oauth/register`, revocation_endpoint: `${b}/oauth/revoke`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: [MCP_SCOPE],
      authorization_response_iss_parameter_supported: true, service_documentation: `${b}/ai/connector`,
    };
  });

  /** เริ่มขออนุญาต: ตรวจแอปแล้วพาไปหน้าอนุญาตของ Buddy (หน้าจอใช้การเข้าระบบเดิม) */
  app.get('/oauth/authorize', async (req, reply) => {
    try {
      const { q, redirectError } = await checkAuthorize(db, mcpResource(req, cfg), req.query);
      if (redirectError) return reply.redirect(withParams(q.redirect_uri, { error: redirectError[0], error_description: redirectError[1], state: q.state, iss: baseUrl(req, cfg) }));
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      return reply.redirect(`/connect/ai${qs}`);
    } catch (e) {
      const msg = e instanceof AppError ? e.message : 'คำขออนุญาตไม่ถูกต้อง';
      return reply.code(400).type('text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Buddy Account</title><body style="font-family:sans-serif;padding:2rem;background:#f6f8fc"><h3>เชื่อมแอป AI ไม่สำเร็จ</h3><p>${esc(msg)}</p></body>`);
    }
  });

  /** หน้าอนุญาต: ข้อมูลที่แสดง + ใช้ได้หรือไม่ (ผู้ใช้ที่เข้าระบบแล้ว · บริษัทที่เลือกอยู่) */
  app.get('/api/v1/mcp/authorize/check', async (req) => {
    const a = requireAuth(req);
    const { q, client, redirectError } = await checkAuthorize(db, mcpResource(req, cfg), req.query);
    const company = a.companyId ? await db.selectFrom('sys_company').select(['id', 'code', 'name_th']).where('id', '=', a.companyId).executeTakeFirst() : undefined;
    const problem = redirectError ? `แอปส่งคำขอไม่ครบ (${redirectError[1]})`
      : !a.companyId ? 'ยังไม่ได้เลือกบริษัท — เลือกบริษัทที่จะให้แอป AI อ่านก่อน แล้วเปิดลิงก์นี้อีกครั้ง'
      : (await mcpContext(db, a.userId, a.companyId)).problem ?? null;
    return { client_name: client.client_name, redirect_host: new URL(q.redirect_uri).host, company: company ?? null,
      user: { username: a.username, display_name: a.displayName }, problem, tools: MCP_TOOLS.map((t) => ({ name: t.name, title_th: t.title_th })) };
  });

  /** ผู้ใช้กดอนุญาต/ไม่อนุญาต → ที่อยู่ที่หน้าจอต้องพากลับไปที่แอป */
  app.post('/api/v1/mcp/authorize', async (req) => {
    const a = requireAuth(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const decision = parse(z.object({ decision: z.enum(['allow', 'deny']) }), body).decision;
    const resource = mcpResource(req, cfg), iss = baseUrl(req, cfg);
    const { q, client, redirectError } = await checkAuthorize(db, resource, body);
    if (redirectError) return { redirect: withParams(q.redirect_uri, { error: redirectError[0], error_description: redirectError[1], state: q.state, iss }) };
    if (decision === 'deny') return { redirect: withParams(q.redirect_uri, { error: 'access_denied', error_description: 'The user did not allow access', state: q.state, iss }) };
    if (!a.companyId) throw badRequest('ยังไม่ได้เลือกบริษัท — เลือกบริษัทก่อนแล้วลองอีกครั้ง');
    const { problem } = await mcpContext(db, a.userId, a.companyId);
    if (problem) throw forbidden(problem);
    sweepCodes();
    const code = randomBytes(32).toString('base64url');
    codes.set(code, { clientRef: client.id, clientId: client.client_id, clientName: client.client_name, redirectUri: q.redirect_uri, challenge: q.code_challenge!, resource, userId: a.userId, companyId: a.companyId, exp: Date.now() + CODE_TTL });
    return { redirect: withParams(q.redirect_uri, { code, state: q.state, iss }) };
  });

  // โทเคน/เพิกถอน/ลงทะเบียน: แบบฟอร์ม (application/x-www-form-urlencoded) ตาม OAuth — รับเฉพาะในขอบเขตนี้ (API อื่นยังรับเฉพาะ JSON)
  await app.register(async (inst) => {
    inst.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16_384 }, (_req, body, done) => {
      try { done(null, Object.fromEntries(new URLSearchParams(String(body)))); } catch (e) { done(e as Error, undefined); }
    });
    const oauthError = (reply: FastifyReply, status: number, error: string, description: string) =>
      reply.code(status).header('cache-control', 'no-store').send({ error, error_description: description });

    /** RFC 7591: แอปลงทะเบียนตัวเอง (แอปสาธารณะ ไม่มีรหัสลับ · PKCE บังคับ) */
    inst.post('/oauth/register', async (req, reply) => {
      try { rateLimit('mcp-register-ip', req.ip, reply); } catch (e) { return oauthError(reply, 429, 'too_many_requests', e instanceof AppError ? e.message : 'Too many requests'); }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
      if (!uris.length || uris.length > 5) return oauthError(reply, 400, 'invalid_redirect_uri', 'redirect_uris: 1-5 URIs are required');
      for (const u of uris) { const p = mcpRedirectProblem(u); if (p) return oauthError(reply, 400, 'invalid_redirect_uri', `${u}: ${p}`); }
      const grants = Array.isArray(b.grant_types) ? b.grant_types.map(String) : ['authorization_code'];
      if (!grants.includes('authorization_code') || grants.some((g) => g !== 'authorization_code' && g !== 'refresh_token')) return oauthError(reply, 400, 'invalid_client_metadata', 'grant_types: authorization_code and refresh_token only');
      const name = (typeof b.client_name === 'string' ? b.client_name : '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 120) || 'แอป AI';
      const clientId = `mcp_${randomBytes(16).toString('hex')}`;
      await db.insertInto('sys_mcp_client').values({ client_id: clientId, client_name: name, redirect_uris: JSON.stringify(uris), created_ip: req.ip?.slice(0, 60) ?? null }).execute();
      return reply.code(201).header('cache-control', 'no-store').send({
        client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
        grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: MCP_SCOPE,
      });
    });

    inst.post('/oauth/token', async (req, reply) => {
      try { rateLimit('mcp-token-ip', req.ip, reply); } catch (e) { return oauthError(reply, 429, 'too_many_requests', e instanceof AppError ? e.message : 'Too many requests'); }
      const b = (req.body ?? {}) as Record<string, string | undefined>;
      const resource = mcpResource(req, cfg);
      if (b.resource && !sameResource(b.resource, resource)) return oauthError(reply, 400, 'invalid_target', `resource must be ${resource}`);
      if (b.grant_type === 'authorization_code') {
        const c = b.code ? codes.get(b.code) : undefined;
        if (b.code) codes.delete(b.code);   // ใช้ครั้งเดียว — ผิดก็ทิ้ง
        if (!c || c.exp < Date.now()) return oauthError(reply, 400, 'invalid_grant', 'Authorization code is invalid or expired');
        if (b.client_id !== c.clientId || b.redirect_uri !== c.redirectUri) return oauthError(reply, 400, 'invalid_grant', 'client_id or redirect_uri does not match');
        if (!b.code_verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier) || b64sha(b.code_verifier) !== c.challenge) return oauthError(reply, 400, 'invalid_grant', 'PKCE code_verifier does not match');
        const { ctx, problem } = await mcpContext(db, c.userId, c.companyId);
        if (!ctx) return oauthError(reply, 400, 'invalid_grant', problem ?? 'Not allowed');
        const t = newTokens();
        const redirectHost = new URL(c.redirectUri).host.slice(0, 200);
        const id = await db.transaction().execute(async (tx) => {
          // เชื่อมแอปเดิมซ้ำ (ผู้ใช้/บริษัท/แอปเดียวกัน) = แทนของเดิม
          await tx.updateTable('sys_mcp_grant').set({ status: 'I', revoked_at: sql`now()` as never, revoked_by: c.userId, revoke_reason: 'เชื่อมต่อใหม่แทน', access_hash: null, refresh_hash: null })
            .where('company_id', '=', c.companyId).where('user_id', '=', c.userId).where('client_ref', '=', c.clientRef).where('status', '=', 'A').execute();
          const g = await tx.insertInto('sys_mcp_grant').values({ company_id: c.companyId, user_id: c.userId, client_ref: c.clientRef, client_name: c.clientName, redirect_host: redirectHost,
            scope: MCP_SCOPE, resource: c.resource, ...t.set, status: 'A', created_by: c.userId, updated_by: c.userId }).returning('id').executeTakeFirstOrThrow();
          await logActivity(tx, { companyId: c.companyId, userId: c.userId }, { module: MCP_MENU, action: 'MCP_CONNECT', table: 'sys_mcp_grant', rowId: g.id, detail: { client: c.clientName, host: redirectHost, ip: req.ip } });
          return g.id;
        });
        void id;
        return reply.header('cache-control', 'no-store').header('pragma', 'no-cache').send(tokenBody(t));
      }
      if (b.grant_type === 'refresh_token') {
        const m = /^bmcpr_[A-Za-z0-9_-]{20,100}$/.exec(b.refresh_token ?? '');
        if (!m) return oauthError(reply, 400, 'invalid_grant', 'refresh_token is invalid');
        const g = await db.selectFrom('sys_mcp_grant as g').innerJoin('sys_mcp_client as c', 'c.id', 'g.client_ref')
          .select(['g.id', 'g.company_id', 'g.user_id', 'g.client_name', 'c.client_id']).where('g.refresh_hash', '=', sha(m[0])).where('g.status', '=', 'A').where('g.deleted_at', 'is', null)
          .where('g.refresh_expires', '>', sql<string>`now()`).executeTakeFirst();
        if (!g) return oauthError(reply, 400, 'invalid_grant', 'refresh_token is invalid, expired or revoked — connect again');
        if (b.client_id && b.client_id !== g.client_id) return oauthError(reply, 400, 'invalid_grant', 'client_id does not match');
        const { problem } = await mcpContext(db, g.user_id, g.company_id);
        if (problem) return oauthError(reply, 400, 'invalid_grant', problem);
        const t = newTokens();
        // ต่ออายุแบบหมุน: โทเคนต่ออายุเดิมใช้ไม่ได้อีก (ถ้ามีคนแอบใช้ซ้ำ จะได้ invalid_grant)
        const r = await db.updateTable('sys_mcp_grant').set({ ...t.set, updated_by: g.user_id }).where('id', '=', g.id).where('refresh_hash', '=', sha(m[0])).where('status', '=', 'A').executeTakeFirst();
        if (!Number(r.numUpdatedRows)) return oauthError(reply, 400, 'invalid_grant', 'refresh_token was already used');
        return reply.header('cache-control', 'no-store').header('pragma', 'no-cache').send(tokenBody(t));
      }
      return oauthError(reply, 400, 'unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
    });

    /** RFC 7009: แอปยกเลิกโทเคนเอง (ตอบ 200 เสมอ) */
    inst.post('/oauth/revoke', async (req, reply) => {
      const tok = String(((req.body ?? {}) as Record<string, unknown>).token ?? '');
      if (/^bmcpr?_[A-Za-z0-9_-]{20,100}$/.test(tok)) {
        const h = sha(tok);
        const g = await db.selectFrom('sys_mcp_grant').select(['id', 'company_id', 'user_id', 'client_name']).where('status', '=', 'A')
          .where((eb) => eb.or([eb('access_hash', '=', h), eb('refresh_hash', '=', h)])).executeTakeFirst();
        if (g) await revokeGrant(db, g, g.user_id, 'แอปขอยกเลิกเอง');
      }
      return reply.header('cache-control', 'no-store').send({});
    });
  });

  /* ---------------------------------------------------------------- หน้าตั้งค่า (AI ช่วยงาน › เชื่อมแอป AI ภายนอก) */

  /** สถานะ + ที่อยู่สำหรับเชื่อม + (ผู้ดูแล) กลุ่มที่ใช้ได้ */
  app.get('/api/v1/mcp/status', async (req) => {
    const a = requireCompany(req);
    const co = await db.selectFrom('sys_company').select(['mcp_enabled', 'tenant_id']).where('id', '=', a.companyId).executeTakeFirstOrThrow();
    const r = await allowedFor(db, a, MCP_MENU, 'read');
    const groups = a.isAdmin ? await groupsOf(db, a.companyId, co.tenant_id) : [];
    return { enabled: co.mcp_enabled, url: mcpResource(req, cfg), is_admin: a.isAdmin, can_use: r.allowed, why: r.allowed ? null : whyText(r, a, MCP_MENU, 'read'), groups,
      tools: MCP_TOOLS.map((t) => ({ name: t.name, title_th: t.title_th })) };
  });

  /** ผู้ดูแลระบบ: เปิด/ปิด + เลือกกลุ่มที่ใช้ได้ (สิทธิ์อ่านที่เมนูนี้ของกลุ่ม) · ปิด = ตัดการเชื่อมต่อทั้งหมด */
  app.put('/api/v1/mcp/settings', async (req) => {
    const a = requireCompany(req);
    if (!a.isAdmin) throw forbidden('เปิด/ปิดและเลือกกลุ่มที่เชื่อมแอป AI ภายนอกได้ เฉพาะผู้ดูแลระบบ (กลุ่ม ADMIN)');
    const b = parse(z.object({ enabled: z.boolean(), group_ids: z.array(z.string().uuid()).max(200).default([]) }), req.body);
    const co = await db.selectFrom('sys_company').select(['mcp_enabled', 'tenant_id']).where('id', '=', a.companyId).executeTakeFirstOrThrow();
    const groups = await groupsOf(db, a.companyId, co.tenant_id);
    const want = new Set(b.group_ids);
    for (const id of want) if (!groups.some((g) => g.id === id)) throw notFound('กลุ่มผู้ใช้');
    const menuId = (await db.selectFrom('sys_menu').select('id').where('code', '=', MCP_MENU).where('deleted_at', 'is', null).executeTakeFirstOrThrow()).id;
    const changed: string[] = [];
    let revoked = 0;
    await db.transaction().execute(async (tx) => {
      for (const g of groups) {
        const on = want.has(g.id);
        if (on === g.allowed) continue;
        changed.push(`${on ? '+' : '-'}${g.code}`);
        const ex = await tx.selectFrom('sys_permission').select('id').where('company_id', '=', a.companyId).where('subject_type', '=', 'G').where('subject_id', '=', g.id).where('menu_id', '=', menuId).where('deleted_at', 'is', null).executeTakeFirst();
        if (ex) await tx.updateTable('sys_permission').set({ can_read: on ? 'Y' : 'N', updated_by: a.userId }).where('id', '=', ex.id).execute();
        else if (on) await tx.insertInto('sys_permission').values({ company_id: a.companyId, subject_type: 'G', subject_id: g.id, menu_id: menuId, can_read: 'Y', created_by: a.userId, updated_by: a.userId }).execute();
      }
      if (b.enabled !== co.mcp_enabled) {
        await tx.updateTable('sys_company').set({ mcp_enabled: b.enabled, updated_by: a.userId }).where('id', '=', a.companyId).execute();
        if (!b.enabled) {
          const r = await tx.updateTable('sys_mcp_grant').set({ status: 'I', revoked_at: sql`now()` as never, revoked_by: a.userId, revoke_reason: 'ผู้ดูแลระบบปิดการเชื่อมแอป AI ภายนอก', access_hash: null, refresh_hash: null, updated_by: a.userId })
            .where('company_id', '=', a.companyId).where('status', '=', 'A').executeTakeFirst();
          revoked = Number(r.numUpdatedRows);
        }
        await logActivity(tx, a, { module: MCP_MENU, action: b.enabled ? 'MCP_ON' : 'MCP_OFF', table: 'sys_company', rowId: a.companyId, detail: { revoked } });
      }
      if (changed.length) await logActivity(tx, a, { module: MCP_MENU, action: 'MCP_GROUPS', table: 'sys_permission', detail: { groups: changed } });
    });
    return { ok: true, revoked };
  });

  /** การเชื่อมต่อ: ผู้ดูแลระบบเห็นทุกคนในบริษัท · ผู้ใช้อื่นเห็นของตัวเอง (จำนวนครั้งที่เรียก 30 วันล่าสุด) */
  app.get('/api/v1/mcp/connections', async (req) => {
    const a = requireCompany(req);
    return (await sql<Record<string, unknown>>`SELECT g.id, g.client_name, g.redirect_host, g.status, g.created_at, g.last_used_at, g.last_used_ip, g.revoked_at, g.revoke_reason,
        u.username, u.display_name, rb.display_name AS revoked_by_name, g.user_id = ${a.userId} AS mine,
        (SELECT count(*)::int FROM sys_activity_log l WHERE l.company_id = g.company_id AND l.row_id = g.id AND l.action = 'MCP_TOOL' AND l.occurred_at > now() - interval '30 days') AS calls_30d
        FROM sys_mcp_grant g JOIN sys_user u ON u.id = g.user_id LEFT JOIN sys_user rb ON rb.id = g.revoked_by
       WHERE g.company_id = ${a.companyId} AND g.deleted_at IS NULL ${a.isAdmin ? sql`` : sql`AND g.user_id = ${a.userId}`}
       ORDER BY g.status, coalesce(g.last_used_at, g.created_at) DESC LIMIT 500`.execute(db)).rows;
  });

  /** เพิกถอน: ของตัวเอง หรือผู้ดูแลระบบเพิกถอนของทุกคนในบริษัท — มีผลทันที (โทเคนทั้งสองใช้ไม่ได้) */
  app.post('/api/v1/mcp/connections/:id/revoke', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const g = await db.selectFrom('sys_mcp_grant').select(['id', 'company_id', 'user_id', 'client_name', 'status']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!g || (!a.isAdmin && g.user_id !== a.userId)) throw notFound('การเชื่อมต่อ');
    if (g.status !== 'A') throw badRequest('การเชื่อมต่อนี้ถูกยกเลิกไปแล้ว');
    await revokeGrant(db, g, a.userId, g.user_id === a.userId ? 'ผู้ใช้ยกเลิกเอง' : 'ผู้ดูแลระบบยกเลิก');
    return { ok: true };
  });
}

async function revokeGrant(db: Db, g: { id: string; company_id: string; user_id: string; client_name: string }, by: string, reason: string) {
  await db.transaction().execute(async (tx) => {
    const r = await tx.updateTable('sys_mcp_grant').set({ status: 'I', revoked_at: sql`now()` as never, revoked_by: by, revoke_reason: reason, access_hash: null, refresh_hash: null, updated_by: by })
      .where('id', '=', g.id).where('status', '=', 'A').executeTakeFirst();
    if (Number(r.numUpdatedRows)) await logActivity(tx, { companyId: g.company_id, userId: by }, { module: MCP_MENU, action: 'MCP_REVOKE', table: 'sys_mcp_grant', rowId: g.id, detail: { client: g.client_name, reason } });
  });
}

/** กลุ่มผู้ใช้ของลูกค้าเจ้าของบริษัท (ไม่รวม ADMIN — ผู้ดูแลระบบใช้ได้เสมอ) + ได้รับสิทธิ์ที่เมนูนี้แล้วหรือยัง */
async function groupsOf(db: Db, companyId: string, tenantId: string | null) {
  const rows = await sql<{ id: string; code: string; name: string; allowed: boolean; members: number }>`SELECT gr.id, gr.code, gr.name,
      EXISTS (SELECT 1 FROM sys_permission p JOIN sys_menu m ON m.id = p.menu_id WHERE p.company_id = ${companyId} AND p.subject_type = 'G' AND p.subject_id = gr.id
               AND m.code = ${MCP_MENU} AND p.deleted_at IS NULL AND p.can_read IN ('Y', 'L')) AS allowed,
      (SELECT count(*)::int FROM sys_user u WHERE u.user_group_id = gr.id AND u.deleted_at IS NULL AND u.status = 'A') AS members
      FROM sys_user_group gr WHERE gr.deleted_at IS NULL AND gr.code <> 'ADMIN' AND gr.tenant_id IS NOT DISTINCT FROM ${tenantId}::uuid ORDER BY gr.code`.execute(db);
  return rows.rows;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
