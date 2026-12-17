import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { findReport, MCP_MAX_ROWS, MCP_MENU, MCP_PROTOCOL_VERSIONS, MCP_SCOPE, MCP_TOOLS, mcpDate, mcpReportAllowed, mcpReports, mcpTool, type McpToolDef, type ReportResult } from '@buddy/core';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { AppError, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { rateLimit } from '../botguard.js';
import { appVersion } from '../app.js';
import { baseUrl, grantOfAccessToken, mcpContext, mcpResource, touchGrant } from './mcp-oauth.js';
import { MCP_BLOCKED, MCP_INTERNAL_HEADER, withMcpInternal } from './mcp-rules.js';
import { permissionMatrix } from './permissions.js';

/**
 * ประตู MCP (Streamable HTTP · JSON-RPC ทาง POST /mcp · ตอบ JSON ไม่เปิด SSE · ไม่มี session) — HANDOFF 344
 * - ทุกคำขอต้องมีโทเคนจากการอนุญาต (mcp-oauth.ts) · ไม่มี/หมดอายุ = 401 + บอกที่อยู่ขออนุญาต (RFC 9728)
 * - เครื่องมืออ่านอย่างเดียวทั้งหมด (core/mcp.ts) เรียก API เดิมของโปรแกรมภายในเครื่องด้วยสิทธิ์ของผู้ใช้ — ผลเท่าที่ผู้ใช้เห็นบนหน้าจอ
 * - ไม่เก็บผลลัพธ์ · บันทึกทุกการเรียกใน sys_activity_log (ชื่อเครื่องมือ เงื่อนไข จำนวนแถว เวลา — ไม่บันทึกตัวข้อมูล)
 * - ไม่มี AI ฝั่ง WTS — แอป AI ของลูกค้าเป็นผู้คิด ค่าใช้จ่าย AI อยู่ที่บัญชีแอปของลูกค้าเอง
 */

/** เว็บที่ส่งคำขอจากเบราว์เซอร์มาได้ (ข้อกำหนด MCP: ตรวจ Origin) — แอป AI ส่วนใหญ่เรียกจากเซิร์ฟเวอร์ (ไม่มี Origin) */
const ORIGINS = ['https://claude.ai', 'https://claude.com', 'https://chatgpt.com', 'https://chat.openai.com'];

const INSTRUCTIONS = 'Buddy Account is a Thai accounting program. These tools are READ-ONLY: they cannot create, change, cancel or delete anything — ask the user to do that in the program. '
  + 'All data belongs to one company chosen when the user connected; the user\'s own menu rights apply. Call company_info first. '
  + 'Amounts are decimal strings in Thai baht (do not round them when quoting). Dates are YYYY-MM-DD in the Gregorian calendar; when the company uses the Thai Buddhist year (year_system B), add 543 when showing years to the user. '
  + 'Labels and names are mostly Thai. Results longer than ' + MCP_MAX_ROWS + ' rows are cut — narrow the date range or filters.';

class ToolError extends Error {}
type Call = <T>(method: 'GET' | 'POST', url: string, payload?: object) => Promise<T>;
type Perms = Record<string, Record<string, boolean | 'S'>>;
const canRead = (perms: Perms, menu: string) => !MCP_BLOCKED.has(menu) && !!perms[menu]?.read;
const toolAllowed = (t: McpToolDef, perms: Perms) => !t.menus.length || t.menus.some((m) => canRead(perms, m));

/* ------------------------------------------------------------------ ตัวช่วย */

const day = (v: unknown, name: string) => { const d = mcpDate(v, 'day'); if (!d) throw new ToolError(`${name} must be a date YYYY-MM-DD`); return d; };
const optDay = (v: unknown, name: string) => (v === undefined || v === null || v === '' ? undefined : day(v, name));
const qs = (o: Record<string, string | number | boolean | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();
const code = z.string().trim().max(30).optional();
function args<T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> {
  const r = schema.safeParse(v ?? {});
  if (!r.success) throw new ToolError(`Invalid arguments: ${r.error.issues.map((i) => `${i.path.join('.') || 'arguments'} ${i.message}`).join('; ')}`);
  return r.data;
}
/** ตัดรายการยาว (ทุกช่องที่เป็นรายการ) ไม่เกิน MCP_MAX_ROWS */
function cap<T>(v: T): T {
  if (Array.isArray(v)) return (v.length > MCP_MAX_ROWS ? [...v.slice(0, MCP_MAX_ROWS), { note: `${v.length - MCP_MAX_ROWS} more rows not shown — narrow the filters` }] : v) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Array.isArray(x) ? cap(x) : x])) as T;
  return v;
}
function reportOut(r: ReportResult) {
  const rows = r.rows.slice(0, MCP_MAX_ROWS).map((x) => ({
    ...(x.t && x.t !== 'row' ? { _type: x.t } : {}), ...x.c,
    ...(x.sub ? { _sub: { title: x.sub.title, rows: x.sub.rows.slice(0, 50).map((s) => s.c) } } : {}),
  }));
  const cut = r.truncated || r.rows.length > MCP_MAX_ROWS;
  return { code: r.code, title: r.title, subtitle: r.subtitle ?? null, columns: r.columns.map((c) => ({ key: c.key, label: c.label, kind: c.kind ?? 'text' })), rows,
    ...(cut ? { truncated: true, note: `Only the first ${rows.length} rows are shown — narrow the dates or code range` } : {}) };
}
const rowCount = (v: unknown): number | null => {
  if (Array.isArray(v)) return v.length;
  if (v && typeof v === 'object') for (const k of ['rows', 'lines', 'accounts', 'reports', 'results']) { const x = (v as Record<string, unknown>)[k]; if (Array.isArray(x)) return x.length; }
  return null;
};
/** ลดข้อมูลส่วนบุคคลของคู่ค้า (เลขผู้เสียภาษี โทรศัพท์ ผู้ติดต่อ) — แอป AI ไม่จำเป็นต้องใช้ตอบคำถามบัญชี */
const PERSONAL = new Set(['tax_id', 'tax_branch_no', 'phone', 'contact', 'email', 'mobile', 'fax', 'line_id', 'id_card']);
function stripPersonal<T>(v: T): T {
  if (Array.isArray(v)) return v.map(stripPersonal) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !PERSONAL.has(k)).map(([k, x]) => [k, stripPersonal(x)])) as T;
  return v;
}

/* ------------------------------------------------------------------ เครื่องมือ */

type Impl = (a: unknown, ctx: { call: Call; db: Db; auth: AuthContext; perms: Perms }) => Promise<unknown>;
const REPORT = (call: Call, c: string, params: Record<string, string | boolean | undefined>) =>
  call<ReportResult>('POST', `/api/v1/rpt/${encodeURIComponent(c)}/run`, { params: Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')) }).then(reportOut);
const range = (key: string, from?: string, to?: string) => (from ? { [`${key}_from`]: from, [`${key}_to`]: to || from } : {});

const IMPL: Record<string, Impl> = {
  async company_info(_a, { call, db, auth, perms }) {
    const c = await call<Record<string, unknown>>('GET', '/api/v1/company');
    const years = await db.selectFrom('gl_fiscal_year').select(['code', 'start_date', 'end_date', 'status']).where('company_id', '=', auth.companyId!).where('deleted_at', 'is', null).orderBy('start_date').execute();
    return {
      company: { code: c.code, name_th: c.name_th, name_en: c.name_en, tax_id: c.tax_id, tax_branch_no: c.tax_branch_no, business_type: c.business_type === 'P' ? 'individual' : 'juristic person',
        year_system: c.year_system, year_system_note: c.year_system === 'B' ? 'Thai Buddhist year (Gregorian + 543) is used on screen' : 'Gregorian year is used on screen',
        vat_registered: c.vat_registered, vat_rate: c.vat_rate },
      fiscal_years: years.map((y) => ({ code: y.code, start: String(y.start_date).slice(0, 10), end: String(y.end_date).slice(0, 10), closed: y.status === 'C' })),
      today: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
      user: { username: auth.username, name: auth.displayName },
      tools_available: MCP_TOOLS.filter((t) => toolAllowed(t, perms)).map((t) => t.name),
      access: 'read-only',
    };
  },
  async chart_of_accounts(a, { call }) {
    const { search } = args(z.object({ search: z.string().trim().max(60).optional() }), a);
    const rows = await call<Array<Record<string, unknown>>>('GET', '/api/v1/gl/accounts');
    const s = search?.toLowerCase();
    const list = rows.filter((r) => !s || String(r.account_no).toLowerCase().startsWith(s) || String(r.name_th ?? '').toLowerCase().includes(s) || String(r.name_en ?? '').toLowerCase().includes(s))
      .map((r) => ({ account_no: r.account_no, name_th: r.name_th, name_en: r.name_en, group: r.account_group, level: r.level, parent_no: r.parent_no, control: r.is_control, active: r.status === 'A' }));
    return { accounts: cap(list), groups: { 1: 'assets', 2: 'liabilities', 3: 'equity', 4: 'revenue', 5: 'expenses' } };
  },
  async trial_balance(a, { call }) {
    const p = args(z.object({ from: z.string(), to: z.string(), level: z.number().int().min(0).max(9).optional(), account_from: code, account_to: code, include_zero: z.boolean().optional() }), a);
    return cap(await call('GET', `/api/v1/reports/trial-balance?${qs({ from: day(p.from, 'from'), to: day(p.to, 'to'), level: p.level, account_from: p.account_from, account_to: p.account_to, zero: p.include_zero ? 1 : 0 })}`));
  },
  async account_ledger(a, { call }) {
    const p = args(z.object({ account_no: z.string().trim().min(1).max(30), account_to: code, from: z.string(), to: z.string() }), a);
    return cap(await call('GET', `/api/v1/reports/ledgers?${qs({ from: day(p.from, 'from'), to: day(p.to, 'to'), account_from: p.account_no, account_to: p.account_to || p.account_no })}`));
  },
  async financial_statement(a, { call }) {
    const p = args(z.object({ kind: z.enum(['BS', 'PL']), end: z.string() }), a);
    return cap(await call('GET', `/api/v1/fs/run?${qs({ kind: p.kind, end: day(p.end, 'end') })}`));
  },
  async business_overview(a, { call }) {
    const p = args(z.object({ from: z.string(), to: z.string() }), a);
    return cap(await call('GET', `/api/v1/dashboard?${qs({ from: day(p.from, 'from'), to: day(p.to, 'to'), grain: 'month' })}`));
  },
  async find_party(a, { call, perms }) {
    const p = args(z.object({ type: z.enum(['customer', 'supplier', 'item']), query: z.string().trim().min(1).max(60), limit: z.number().int().min(1).max(50).optional() }), a);
    const menu = { customer: 'SA.CUS', supplier: 'PU.SUP', item: 'IC.ITEM' }[p.type];
    if (!canRead(perms, menu)) throw new ToolError(`This user may not read ${p.type}s in Buddy Account (no read right on menu ${menu}).`);
    const limit = p.limit ?? 20;
    if (p.type === 'item') {
      const r = await call<{ rows: Array<Record<string, unknown>> }>('GET', `/api/v1/item-search?${qs({ q: p.query, module: 'AR', limit })}`);
      return { results: r.rows.map((x) => ({ code: x.code, name: x.name_th, type: x.item_type, unit: x.base_unit_code, price_1: x.price_1, vat_code: x.vat_code })) };
    }
    const r = await call<{ total: number; rows: Array<Record<string, unknown>> }>('GET', `/api/v1/${p.type === 'customer' ? 'customers' : 'suppliers'}?${qs({ q: p.query, limit, status: 'all' })}`);
    return { total: r.total, results: stripPersonal(r.rows).map(({ id: _id, ...x }) => x) };
  },
  async sales_summary(a, { call }) {
    const p = args(z.object({ from: z.string(), to: z.string(), by: z.enum(['month', 'customer', 'item', 'salesperson']).optional(), customer_code: code, item_code: code }), a);
    return REPORT(call, '7.6', { date_from: day(p.from, 'from'), date_to: day(p.to, 'to'), by: p.by ?? 'month', ...range('customer', p.customer_code), ...range('item', p.item_code) });
  },
  async purchase_summary(a, { call }) {
    const p = args(z.object({ from: z.string(), to: z.string(), by: z.enum(['month', 'supplier', 'item']).optional(), supplier_code: code, item_code: code }), a);
    return REPORT(call, '8.2', { date_from: day(p.from, 'from'), date_to: day(p.to, 'to'), by: p.by ?? 'month', ...range('supplier', p.supplier_code), ...range('item', p.item_code) });
  },
  async receivables(a, { call }) {
    const p = args(z.object({ as_of: z.string(), view: z.enum(['summary', 'detail', 'aging', 'aging_detail']).optional(), customer_code: code }), a);
    const c = { summary: '1.A.1', detail: '1.A.2', aging: '1.C.1', aging_detail: '1.C.2' }[p.view ?? 'summary'];
    return REPORT(call, c, { as_of: day(p.as_of, 'as_of'), ...range('customer', p.customer_code) });
  },
  async payables(a, { call }) {
    const p = args(z.object({ as_of: z.string(), view: z.enum(['summary', 'detail', 'aging', 'aging_detail']).optional(), supplier_code: code }), a);
    const c = { summary: '2.A.1', detail: '2.A.2', aging: '2.C.1', aging_detail: '2.C.2' }[p.view ?? 'summary'];
    return REPORT(call, c, { as_of: day(p.as_of, 'as_of'), ...range('supplier', p.supplier_code) });
  },
  async stock_balance(a, { call }) {
    const p = args(z.object({ as_of: z.string(), item_code: code, item_to: code, include_zero: z.boolean().optional() }), a);
    return REPORT(call, '4.2.1', { as_of: day(p.as_of, 'as_of'), ...(p.item_code ? { item_from: p.item_code, item_to: p.item_to || p.item_code } : {}), zero: p.include_zero ? true : undefined });
  },
  async vat_report(a, { call }) {
    const p = args(z.object({ period: z.string() }), a);
    const period = mcpDate(p.period, 'month');
    if (!period) throw new ToolError('period must be YYYY-MM');
    return REPORT(call, '6.1', { period });
  },
  async search_documents(a, { call }) {
    const p = args(z.object({ query: z.string().trim().min(1).max(60), from: z.string().optional(), to: z.string().optional(), limit: z.number().int().min(1).max(50).optional() }), a);
    const r = await call<{ total: number; rows: Array<Record<string, unknown>> }>('GET', `/api/v1/gl/journals?${qs({ q: p.query, from: optDay(p.from, 'from'), to: optDay(p.to, 'to'), limit: p.limit ?? 20 })}`);
    return { total: r.total, results: r.rows.map((x) => ({ id: x.id, voucher_no: x.voucher_no, date: String(x.voucher_date).slice(0, 10), description: x.description, reference: x.reference,
      amount: x.total_debit, cancelled: x.doc_status === 'C', document_no: x.source_doc_no ?? null, document_class: x.source_doc_class ?? null, book: x.book_code })) };
  },
  async get_document(a, { call }) {
    const p = args(z.object({ id: z.string().uuid() }), a);
    const j = await call<Record<string, unknown> & { lines: Array<Record<string, unknown>> }>('GET', `/api/v1/gl/journals/${p.id}`);
    const voucher = { voucher_no: j.voucher_no, date: String(j.voucher_date).slice(0, 10), book: j.book_code, description: j.description, reference: j.reference, cancelled: j.doc_status === 'C',
      total_debit: j.total_debit, total_credit: j.total_credit, document_no: j.source_doc_no ?? null, document_class: j.source_doc_class ?? null,
      lines: j.lines.map((l) => ({ account_no: l.account_no, account_name: l.account_name, description: l.description, department: l.department_code, project: l.project_code, debit: l.debit, credit: l.credit })) };
    if (!j.source_header_id) return { voucher };
    // เอกสารต้นทาง (ใบกำกับ ใบเสร็จ …): สิทธิ์ตามเมนูของหมวดเอกสาร — ไม่มีสิทธิ์ก็ยังเห็นใบสำคัญ
    try {
      const d = await call<{ data: Record<string, unknown> }>('GET', `/api/v1/print/doc/${j.source_header_id}`);
      const { company: _c, images: _i, ...doc } = d.data as Record<string, unknown>;
      return { voucher, document: stripPersonal(cap(doc)) };
    } catch (e) {
      return { voucher, document: null, document_note: e instanceof ToolError ? e.message : 'The source document could not be read' };
    }
  },
  async list_reports(a, { perms }) {
    const { search } = args(z.object({ search: z.string().trim().max(60).optional() }), a);
    const s = search?.toLowerCase();
    const list = mcpReports().filter((r) => canRead(perms, r.menu) && (!s || r.code.toLowerCase().startsWith(s) || r.title.toLowerCase().includes(s)))
      .map(({ menu: _m, ...r }) => r);
    return { reports: list, note: 'Pass parameters to run_report by these names. Ranges: give both <key>_from and <key>_to (same value for one code).' };
  },
  async run_report(a, { call }) {
    const p = args(z.object({ code: z.string().regex(/^[0-9A-Z.]{1,12}$/), params: z.record(z.union([z.string().max(60), z.boolean()])).optional() }), a);
    if (!mcpReportAllowed(p.code) || MCP_BLOCKED.has(findReport(p.code)!.menu)) throw new ToolError(`Report ${p.code} not found — use list_reports`);
    const params: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(p.params ?? {}).slice(0, 40)) {
      if (!/^[a-z_]{1,40}$/.test(k)) throw new ToolError(`Unknown parameter name ${k}`);
      params[k] = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? day(v, k) : typeof v === 'string' && k === 'period' ? (mcpDate(v, 'month') ?? v) : v;
    }
    return REPORT(call, p.code, params);
  },
};

/* ------------------------------------------------------------------ JSON-RPC */

type Rpc = { jsonrpc?: unknown; id?: string | number | null; method?: unknown; params?: Record<string, unknown> };
const ok = (id: Rpc['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export function mcpServerRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const challenge = (req: FastifyRequest, reply: FastifyReply, error?: string) => {
    const b = baseUrl(req, cfg);
    reply.code(401).header('www-authenticate', `Bearer resource_metadata="${b}/.well-known/oauth-protected-resource/mcp", scope="${MCP_SCOPE}"${error ? `, error="${error}"` : ''}`);
    return { error: error ?? 'unauthorized', error_description: 'Connect Buddy Account first (sign in and allow access).' };
  };

  const notAllowed = async (_req: FastifyRequest, reply: FastifyReply) => reply.code(405).header('allow', 'POST').send({ error: 'method_not_allowed', error_description: 'Use POST (this server does not open event streams or sessions).' });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);

  app.post('/mcp', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && origin !== new URL(baseUrl(req, cfg)).origin && !ORIGINS.includes(origin)) return reply.code(403).send(fail(null, -32000, 'Origin not allowed'));
    const pv = req.headers['mcp-protocol-version'];
    if (typeof pv === 'string' && !(MCP_PROTOCOL_VERSIONS as readonly string[]).includes(pv)) return reply.code(400).send(fail(null, -32000, `Unsupported MCP-Protocol-Version ${pv}; supported: ${MCP_PROTOCOL_VERSIONS.join(', ')}`));

    const grant = await grantOfAccessToken(db, req.headers.authorization, mcpResource(req, cfg));
    if (!grant) return challenge(req, reply, req.headers.authorization ? 'invalid_token' : undefined);
    const msg = req.body as Rpc | Rpc[] | undefined;
    if (Array.isArray(msg)) return reply.code(400).send(fail(null, -32600, 'Batch requests are not supported'));
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return reply.code(400).send(fail(msg?.id, -32600, 'Invalid JSON-RPC request'));
    // ข้อความแจ้ง (ไม่มี id) / คำตอบจากแอป — รับทราบ
    if (msg.id === undefined) return reply.code(202).send();

    const { ctx, problem } = await mcpContext(db, grant.user_id, grant.company_id, grant);
    if (!ctx) return reply.code(403).send(fail(msg.id, -32001, `Buddy Account: ${problem}`));
    await touchGrant(db, grant, req.ip);

    switch (msg.method) {
      case 'initialize': {
        const want = String(msg.params?.protocolVersion ?? '');
        return ok(msg.id, {
          protocolVersion: (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(want) ? want : MCP_PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'buddy-account', title: 'Buddy Account (read-only)', version: appVersion() },
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping': return ok(msg.id, {});
      case 'tools/list': {
        const perms = (await permissionMatrix(db, ctx)) as Perms;
        return ok(msg.id, { tools: MCP_TOOLS.filter((t) => toolAllowed(t, perms)).map((t) => ({
          name: t.name, title: t.title, description: t.description, inputSchema: t.input,
          annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })) });
      }
      case 'tools/call': return ok(msg.id, await callTool(req, reply, ctx, grant.id, msg.params ?? {}));
      default: return fail(msg.id, -32601, `Method not found: ${msg.method}`);
    }
  });

  async function callTool(req: FastifyRequest, reply: FastifyReply, auth: AuthContext, grantId: string, params: Record<string, unknown>) {
    const name = String(params.name ?? '');
    const started = Date.now();
    const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });
    const log = (action: 'MCP_TOOL' | 'MCP_DENIED', detail: Record<string, unknown>) => logActivity(db, auth, { module: MCP_MENU, action, table: 'sys_mcp_grant', rowId: grantId,
      detail: { tool: name.slice(0, 40), args: JSON.stringify(params.arguments ?? {}).slice(0, 500), client: auth.mcp?.clientName, ms: Date.now() - started, ...detail } });
    try {
      rateLimit('mcp-grant', grantId, reply);
      rateLimit('mcp-user', auth.userId, reply);
    } catch (e) {
      await log('MCP_DENIED', { reason: 'rate' });
      return text(e instanceof AppError ? e.message : 'Too many requests — wait a minute', true);
    }
    const tool = mcpTool(name);
    const impl = tool ? IMPL[tool.name] : undefined;
    if (!tool || !impl) { await log('MCP_DENIED', { reason: 'unknown' }); return text(`Unknown tool "${name}". Buddy Account tools are read-only; use tools/list to see them.`, true); }
    const perms = (await permissionMatrix(db, auth)) as Perms;
    if (!toolAllowed(tool, perms)) { await log('MCP_DENIED', { reason: 'right' }); return text(`This user has no right to use ${tool.name} in Buddy Account (menus: ${tool.menus.join(', ')}). Ask the company's administrator.`, true); }
    try {
      const out = await withMcpInternal(auth, (key) => {
        const call: Call = async <T>(method: 'GET' | 'POST', url: string, payload?: object): Promise<T> => {
          const res = await req.server.inject({ method, url, headers: { [MCP_INTERNAL_HEADER]: key, 'user-agent': 'buddy-mcp' }, ...(payload ? { payload } : {}), remoteAddress: req.ip });
          let data: unknown = null;
          try { data = res.body ? JSON.parse(res.body) : null; } catch { /* ไม่ใช่ JSON */ }
          if (res.statusCode !== 200) throw new ToolError((data as { error?: { message?: string } } | null)?.error?.message ?? `Buddy Account returned HTTP ${res.statusCode}`);
          return data as T;
        };
        return impl(params.arguments, { call, db, auth, perms });
      });
      await log('MCP_TOOL', { rows: rowCount(out) });
      return text(JSON.stringify(out));
    } catch (e) {
      if (e instanceof ToolError) { await log('MCP_TOOL', { error: e.message.slice(0, 200) }); return text(e.message, true); }
      req.log.error(e);
      await log('MCP_TOOL', { error: 'internal' });
      return text('Buddy Account could not read this data (internal error) — try again or narrow the request.', true);
    }
  }
}
