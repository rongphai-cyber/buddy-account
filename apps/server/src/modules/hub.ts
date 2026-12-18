import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { aggregateSync, d, HUB_APPS, HUB_ORDER, hubTileState, isTenantModuleKey, normalizeAppAccess, PAGE_URL, syncStateOf, syncText, tenantModuleStatus, TENANT_MODULES, userCanOpen, type TenantModuleKey } from '@buddy/core';
import type { Db } from '../db.js';
import type { Config } from '../config.js';
import { AppError, badRequest, forbidden, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { jwks, signSsoToken, SSO_TTL_SECONDS, verifySsoToken, type SsoClaims } from '../sso.js';
import { companiesForUser, requireDemoForProvider, tenantActive } from './auth.js';
import { companyAddressAt } from './company-address.js';
import { vatStatusOn } from './company-vat.js';
import { payrollSource } from './wts.js';

/**
 * ที่อยู่โปรแกรมที่ Hub เปิดได้ (HANDOFF 204 C4 — กันตั้งไทล์ของลูกค้าให้ชี้ไปเครื่องของผู้อื่นแล้วดักบัตรผ่าน buddy_sso):
 * https เท่านั้น · โดเมนของ WTS (*.worktruesolution.net) + รายการเพิ่มใน BUDDY_APP_HOSTS (คั่นด้วยจุลภาค เช่น pos.example.com,*.wts.example)
 * ไม่ผ่าน = บันทึกไม่ได้ และเปิด/แสดงลิงก์ไม่ได้ (แถวเดิมที่ไม่ผ่าน)
 */
export function appUrlProblem(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return 'ที่อยู่โปรแกรมไม่ถูกต้อง'; }
  const host = u.hostname.toLowerCase();
  const allow = ['*.worktruesolution.net', ...(process.env.BUDDY_APP_HOSTS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)];
  const ok = allow.some((p) => (p.startsWith('*.') ? host === p.slice(2) || host.endsWith(p.slice(1)) : host === p));
  const local = (host === 'localhost' || host === '127.0.0.1') && allow.includes(host);
  if (u.protocol !== 'https:' && !local) return `ที่อยู่โปรแกรม ${u.host} ต้องเป็น https:// (ความปลอดภัยของบัตรผ่านเข้าระบบ)`;
  // HANDOFF 207: ห้ามมีชื่อผู้ใช้/รหัสผ่านในที่อยู่ (https://a@b) และห้ามมี # (Hub ต่อท้าย #buddy_sso=…) — กันหลอกตาและบัตรผ่านปนกับ fragment เดิม
  if (u.username || u.password) return `ที่อยู่โปรแกรมต้องไม่มีชื่อผู้ใช้/รหัสผ่าน (ส่วนก่อน @) — ใช้แบบ https://${u.host}/`;
  if (u.hash || url.includes('#')) return 'ที่อยู่โปรแกรมต้องไม่มี # (Hub ต่อท้ายด้วยบัตรผ่าน #buddy_sso=…)';
  if (!ok) return `ที่อยู่โปรแกรม ${u.host} ไม่อยู่ในรายชื่อเครื่องของ WTS (*.worktruesolution.net หรือ BUDDY_APP_HOSTS) — เปิดไม่ได้ เพื่อกันส่งบัตรผ่านเข้าระบบไปเครื่องอื่น · ให้ผู้ให้บริการแก้ที่อยู่ของโปรแกรม`;
  return null;
}

/**
 * WTS Solutions Hub + ล็อกอินกลาง (docs/17 B6.1/B6.2 · ข้อ 5.8)
 *  - GET  /.well-known/jwks.json (และ /api/v1/sso/jwks) — กุญแจสาธารณะให้โปรแกรมอื่นตรวจบัตรผ่าน (ไม่ต้องเข้าระบบ)
 *  - GET  /api/v1/hub — ไทล์ของบริษัทที่เลือก: สิทธิ์โมดูลของลูกค้า + ตัวเลขสำคัญ + สถานะคิวส่งเอกสาร (SyncStatus รวม)
 *  - POST /api/v1/hub/launch — ออกบัตรผ่าน (JWT อายุ 2 นาที) แล้วตอบที่อยู่โปรแกรม + #buddy_sso=… (ส่วนหลัง # ไม่ถูกส่งไปเซิร์ฟเวอร์/ไม่ลง log)
 *  - PUT  /api/v1/source-status — โปรแกรมอื่นรายงานคิวส่งเอกสารของตัวเอง (กุญแจ API เท่านั้น) · เป็นสถานะชั่วคราว ไม่ลง sys_activity_log
 * ตอนขาย/เช็คอิน ไม่มีโปรแกรมไหนต้องรอ Buddy (D11) — Hub เป็นแค่ทางเข้า และรายงานสถานะเป็นงานเสริมที่ล้มเหลวได้
 */
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);   // วันที่ไทย
const iso = z.string().datetime({ offset: true, message: 'เวลาต้องเป็น ISO 8601 เช่น 2026-11-05T14:02:00+07:00' });
const statusBody = z.object({
  system: z.string().trim().regex(/^[a-z][a-z0-9-]{1,29}$/, 'system ต้องเป็นตัวพิมพ์เล็ก a-z ตัวเลข และ - ยาว 2–30 ตัว เช่น wts-pos'),
  pending: z.number().int().min(0).max(100_000_000),
  failed: z.number().int().min(0).max(100_000_000),
  oldest_pending_at: iso.nullable().optional(),
  last_sent_at: iso.nullable().optional(),
  message: z.string().trim().max(200).nullable().optional(),
  metric: z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(40) }).nullable().optional(),
});

type ModRow = { module_key: string; enabled: boolean; valid_to: string | null; seats: number | null; remark: string | null; app_url: string | null };
async function tenantRows(db: Db, tenantId: string | null): Promise<ModRow[]> {
  if (!tenantId) return [];
  return (await sql<ModRow>`SELECT module_key, enabled, valid_to::text AS valid_to, seats, remark, app_url FROM sys_tenant_module
    WHERE tenant_id = ${tenantId} AND deleted_at IS NULL`.execute(db)).rows;
}

async function companyOf(db: Db, companyId: string) {
  return db.selectFrom('sys_company as c').leftJoin('sys_tenant as t', 't.id', 'c.tenant_id')
    .select(['c.id', 'c.code', 'c.name_th', 'c.tax_id', 'c.tenant_id', 't.code as tenant_code', 't.name as tenant_name'])
    .where('c.id', '=', companyId).where('c.deleted_at', 'is', null).executeTakeFirstOrThrow();
}

/** ยอดขายเดือนนี้ (ก่อน VAT หลังส่วนลด) — สูตรเดียวกับแดชบอร์ดผู้บริหาร คำนวณสดจากเอกสาร */
async function salesThisMonth(db: Db, companyId: string) {
  const to = today(), from = `${to.slice(0, 8)}01`;
  const r = (await sql<{ v: string | null }>`SELECT sum(CASE WHEN h.doc_class = 'CN' THEN -l.net_amount ELSE l.net_amount END) AS v
    FROM doc_line l JOIN doc_header h ON h.id = l.header_id
    WHERE h.company_id = ${companyId} AND h.doc_class IN ('IV', 'HS', 'DR', 'CN') AND h.doc_status <> 'C' AND h.deleted_at IS NULL AND l.deleted_at IS NULL
      AND NOT h.is_opening AND l.line_kind IS DISTINCT FROM 'K' AND h.doc_date BETWEEN ${from} AND ${to}`.execute(db)).rows[0];
  return d(r?.v ?? 0).toFixed(2);
}

const originOf = (req: FastifyRequest, cfg: Config) => cfg.publicUrl ?? `${req.protocol}://${req.host}`;

export function hubRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const keySet = async () => jwks();
  app.get('/.well-known/jwks.json', keySet);
  app.get('/api/v1/sso/jwks', keySet);

  /**
   * รายชื่อบริษัทสำหรับ WTS-HR (สำนักงานบัญชี: ลูกค้า 1 รายมีหลายกิจการ — บางกิจการทำเงินเดือนที่ WTS-HR บางกิจการที่ Buddy)
   * POST /api/v1/sso/companies { token } — WTS-HR เรียกจากเครื่องแม่ข่ายทันทีหลังรับบัตรผ่าน (ไม่มี session/กุญแจ API · บัตรผ่านคือหลักฐานตัวตน)
   *  - ตรวจแบบผู้รับบัตรผ่าน (verifySsoToken): ลายเซ็นด้วยกุญแจของเครื่องนี้ · exp (เผื่อนาฬิกา 60 วินาที) · aud = wts-sop เท่านั้น
   *    ไม่ตรวจ iss: ลายเซ็นของกุญแจเครื่องนี้ยืนยันผู้ออกแล้ว และ iss เป็นชื่อเว็บที่ผู้ใช้เปิด (WTS-HR เรียกได้ทั้ง app และ buddy-api)
   *  - ไม่จด jti: อ่านอย่างเดียว ใช้ซ้ำได้จนหมดอายุ (WTS-HR เป็นผู้จด jti ตอนเข้าระบบ)
   *  - ลูกค้าและผู้ใช้มาจากบัตรผ่านที่ลงนามเท่านั้น ไม่รับรหัสลูกค้า/บริษัทจาก body (CLAUDE.md 7 · 7.1) · ตรวจผู้ใช้ซ้ำจากฐานข้อมูล (ถูกระงับ/ถอนสิทธิ์ = มีผลทันที)
   *  - บริษัทที่ตอบ = companiesForUser (กติกาเดียวกับตัวเลือกบริษัท) เฉพาะลูกค้าในบัตรผ่าน · เจ้าหน้าที่ผู้ให้บริการได้เฉพาะลูกค้าข้อมูลตัวอย่าง (HANDOFF 204)
   */
  app.post('/api/v1/sso/companies', async (req) => {
    const { token } = parse(z.object({ token: z.string({ required_error: 'ส่ง token = บัตรผ่านที่ได้จาก Buddy (ส่วนหลัง #buddy_sso=)' }).trim().min(1, 'ส่ง token = บัตรผ่านที่ได้จาก Buddy (ส่วนหลัง #buddy_sso=)').max(8000) }), req.body ?? {});
    const again = 'กลับไปที่ Buddy แล้วกดเปิด WTS-HR จากหน้าเปิดโปรแกรมใหม่';
    let c: SsoClaims;
    try { c = verifySsoToken(token, jwks(), HUB_APPS.hr.audience!); } catch (e) {
      const m = e instanceof Error && /[฀-๿]/.test(e.message) ? e.message : 'บัตรผ่านไม่ถูกรูปแบบ';
      throw new AppError(401, 'SSO_INVALID', `บัตรผ่านใช้ไม่ได้: ${m} — ${again}`);
    }
    const tenantId = c.buddy?.tenant?.id ?? null;
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(String(c.sub)) || (tenantId && !uuidRe.test(tenantId))) throw new AppError(401, 'SSO_INVALID', `บัตรผ่านไม่ถูกรูปแบบ — ${again}`);
    const u = await db.selectFrom('sys_user as u')
      .leftJoin('sys_user_group as g', (j) => j.onRef('g.id', '=', 'u.user_group_id').on('g.deleted_at', 'is', null))
      .leftJoin('sys_tenant as t', 't.id', 'u.tenant_id')
      .select(['u.id', 'u.status', 'u.tenant_id', 'u.app_access', 'g.code as group_code', 'g.tenant_id as group_tenant_id', 't.status as tenant_status', 't.expires_on as tenant_expires'])
      .where('u.id', '=', c.sub).where('u.deleted_at', 'is', null).executeTakeFirst();
    if (!u || u.status !== 'A' || (u.tenant_id && !tenantActive(u.tenant_status, u.tenant_expires))) throw new AppError(401, 'SSO_USER_INACTIVE', 'ผู้ใช้ในบัตรผ่านถูกระงับ ถูกลบ หรือลูกค้าหมดอายุการใช้งาน — ติดต่อผู้ดูแลระบบของบริษัท');
    // ผู้ดูแลระบบ = กลุ่ม ADMIN ของ tenant เดียวกับผู้ใช้ (กติกาเดียวกับ loadSession)
    const isAdmin = u.group_code === 'ADMIN' && (u.group_tenant_id ?? null) === (u.tenant_id ?? null);
    const who = { userId: u.id, isAdmin, isPlatform: isAdmin && !u.tenant_id, tenantId: u.tenant_id };
    if (!tenantId) throw new AppError(403, 'SSO_NO_TENANT', 'บัตรผ่านนี้ไม่ได้ออกจากบริษัทของลูกค้า — เลือกบริษัทของลูกค้าใน Buddy แล้วกดเปิด WTS-HR ใหม่');
    if (!who.isPlatform && who.tenantId !== tenantId) throw new AppError(401, 'SSO_INVALID', `บัตรผ่านไม่ตรงกับลูกค้าของผู้ใช้ — ${again}`);
    await requireDemoForProvider(db, who, tenantId);
    if (!userCanOpen(normalizeAppAccess(u.app_access), 'hr', isAdmin)) throw forbidden(`ผู้ดูแลระบบยังไม่ให้สิทธิ์คุณเปิด ${HUB_APPS.hr.name} — ขอสิทธิ์จากผู้ดูแลระบบของบริษัท (แผงควบคุม › ผู้ใช้งานและสิทธิ์ › โปรแกรมที่เปิดได้)`);
    const mod = tenantModuleStatus(await tenantRows(db, tenantId), today()).find((x) => x.key === 'hr');
    if (!mod?.active) throw forbidden(`ลูกค้านี้ยังไม่ได้เปิดใช้ ${HUB_APPS.hr.name} หรือหมดอายุแล้ว — ติดต่อผู้ให้บริการ`);
    const tenant = await db.selectFrom('sys_tenant').select(['code', 'name']).where('id', '=', tenantId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!tenant) throw new AppError(401, 'SSO_INVALID', `ไม่พบลูกค้าในบัตรผ่าน — ${again}`);
    const list = (await companiesForUser(db, who)).filter((x) => x.tenant_id === tenantId);
    const ids = list.map((x) => x.id);
    const info = ids.length ? await db.selectFrom('sys_company').select(['id', 'name_en', 'tax_id', 'phone', 'social_security_no']).where('id', 'in', ids).execute() : [];
    const hq = ids.length ? await db.selectFrom('sys_branch').select(['company_id', 'tax_branch_no']).where('company_id', 'in', ids).where('is_head_office', '=', true).where('deleted_at', 'is', null).execute() : [];
    const day = today();
    const oneLine = (t: string | null | undefined, zip: string | null | undefined) => {
      const s = (t ?? '').replace(/\s*\n\s*/g, ' ').trim();
      return s && zip && !s.includes(zip) ? `${s} ${zip}` : s;
    };
    const companies = [];
    for (const x of list) {
      const i = info.find((r) => r.id === x.id);
      const at = await companyAddressAt(db, x.id, day, null);
      companies.push({
        code: x.code, name_th: x.name_th, name_en: i?.name_en ?? null, tax_id: i?.tax_id ?? null,
        branch_no: String(hq.find((b) => b.company_id === x.id)?.tax_branch_no ?? '0').padStart(5, '0'),
        address_th: oneLine(at.address_th, at.zip_code), address_en: oneLine(at.address_en, at.zip_code) || null, zip_code: at.zip_code ?? null,
        phone: i?.phone ?? null, social_security_no: i?.social_security_no ?? null,
        vat_registered: (await vatStatusOn(db, x.id, day)).registered, pay_source: await payrollSource(db, x.id),
      });
    }
    return { tenant: { code: tenant.code, name: tenant.name }, companies };
  });

  app.get('/api/v1/hub', async (req) => {
    const a = requireCompany(req);
    if (a.apiKeyId) throw forbidden('Hub ใช้ผ่านหน้าจอเท่านั้น — กุญแจ API ใช้ GET /api/v1/tenant/modules');
    const c = await companyOf(db, a.companyId);
    const rows = await tenantRows(db, c.tenant_id);
    const mods = tenantModuleStatus(rows, today());
    const status = (await db.selectFrom('sys_source_status').selectAll().where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute());
    const now = new Date();
    // ไทล์เฉพาะโปรแกรมที่ผู้ดูแลให้ผู้ใช้คนนี้เปิดได้ (sys_user.app_access · 09/11/2569) — ไม่ให้ = ไม่แสดง
    const apps = HUB_ORDER.filter((key) => userCanOpen(a.apps, key, a.isAdmin)).map((key) => {
      const hub = HUB_APPS[key], m = mods.find((x) => x.key === key)!;
      // การ์ดแบบ page (หน้าสาธารณะในเว็บนี้ เช่น /licenses/) ใช้ที่อยู่คงที่ — ไม่ใช้ app_url ที่ตั้งรายลูกค้า
      const page = hub.launch === 'page' ? PAGE_URL[key] ?? null : null;
      const url = page ?? rows.find((r) => r.module_key === key)?.app_url ?? null;
      const bad = url && !page ? appUrlProblem(url) : null;
      const tile = bad ? { status: 'locked' as const, reason: bad } : hubTileState(key, m, url);
      const st = hub.source ? status.find((s) => s.source_system === hub.source) : undefined;
      const state = st ? syncStateOf(st, now) : null;
      return {
        key, name: hub.name, description: hub.description, mark: hub.mark, tone: hub.tone, launch: hub.launch,
        status: tile.status, reason: tile.reason, valid_to: m.valid_to,
        // ลิงก์ธรรมดา (ยังไม่รับบัตรผ่าน) ให้ที่อยู่ไปเลย · แบบบัตรผ่านต้องกดเปิด (POST launch)
        url: (hub.launch === 'link' || hub.launch === 'page') && tile.status === 'active' ? url : null,
        metric: st?.metric_label && st.metric_value ? { label: st.metric_label, value: st.metric_value, at: st.reported_at } : null,
        sync: st && state ? { state, pending: st.pending, failed: st.failed, reported_at: st.reported_at, last_sent_at: st.last_sent_at, oldest_pending_at: st.oldest_pending_at, message: st.message, text: syncText(state, st.pending, st.failed, hub.name) } : null,
      };
    });
    // Buddy เอง: ยอดขายเดือนนี้
    const erp = apps.find((x) => x.key === 'buddy');
    if (erp && erp.status === 'active') erp.metric = { label: 'ยอดขายเดือนนี้ (ก่อน VAT)', value: await salesThisMonth(db, a.companyId), at: now.toISOString() };
    // สถานะรวม: เฉพาะโปรแกรมที่เปิดใช้อยู่
    const live = status.filter((s) => apps.some((x) => x.status === 'active' && HUB_APPS[x.key].source === s.source_system));
    const agg = aggregateSync(live, now);
    return {
      tenant: c.tenant_id ? { code: c.tenant_code, name: c.tenant_name } : null,
      company: { id: c.id, code: c.code, name_th: c.name_th },
      user: { name: a.displayName, username: a.username, restricted: !a.isAdmin && a.apps != null },
      apps,
      sync: agg ? { ...agg, text: syncText(agg.state, agg.pending, agg.failed) } : null,
    };
  });

  app.post('/api/v1/hub/launch', async (req) => {
    const a = requireCompany(req);
    if (a.apiKeyId) throw forbidden('บัตรผ่านออกให้ผู้ใช้ที่เข้าระบบผ่านหน้าจอเท่านั้น');
    const { module } = parse(z.object({ module: z.string().refine(isTenantModuleKey, `ไม่รู้จักโปรแกรม — ใช้ได้: ${TENANT_MODULES.map((m) => m.key).join(' ')}`) }), req.body);
    const key = module as TenantModuleKey;
    const hub = HUB_APPS[key];
    if (hub.launch !== 'sso' || !hub.audience) throw badRequest(hub.launch === 'page' ? `${hub.name} เป็นหน้าเว็บที่เปิดได้โดยไม่ต้องเข้าระบบ — เปิดที่ ${PAGE_URL[key] ?? '/'}` : hub.launch === 'link' ? `${hub.name} ยังไม่รับบัตรผ่าน — เปิดจากลิงก์แล้วเข้าระบบที่ ${hub.name}` : `${hub.name} ยังเปิดจาก Hub ไม่ได้`);
    const c = await companyOf(db, a.companyId);
    const rows = await tenantRows(db, c.tenant_id);
    const m = tenantModuleStatus(rows, today()).find((x) => x.key === key)!;
    const url = rows.find((r) => r.module_key === key)?.app_url ?? null;
    const tile = hubTileState(key, m, url);
    if (!userCanOpen(a.apps, key, a.isAdmin)) throw forbidden(`ผู้ดูแลระบบยังไม่ให้สิทธิ์คุณเปิด ${hub.name} — ขอสิทธิ์จากผู้ดูแลระบบของบริษัท (แผงควบคุม › ผู้ใช้งานและสิทธิ์ › โปรแกรมที่เปิดได้)`);
    if (tile.status !== 'active') throw forbidden(tile.reason ?? `เปิด ${hub.name} ไม่ได้`);
    if (!url) throw new AppError(409, 'APP_URL_MISSING', tile.reason!);
    const bad = appUrlProblem(url);
    if (bad) throw new AppError(409, 'APP_URL_NOT_ALLOWED', bad);
    const branch = a.branchId ? await db.selectFrom('sys_branch').select(['id', 'code', 'name']).where('id', '=', a.branchId).where('company_id', '=', a.companyId).executeTakeFirst() : undefined;
    const { token, claims } = signSsoToken({
      iss: originOf(req, cfg), aud: hub.audience, sub: a.userId, name: a.displayName, preferred_username: a.username,
      buddy: {
        tenant: c.tenant_id ? { id: c.tenant_id, code: c.tenant_code ?? '', name: c.tenant_name ?? '' } : null,
        company: { id: c.id, code: c.code, name_th: c.name_th, tax_id: c.tax_id ?? null },
        branch: branch ? { id: branch.id, code: branch.code, name: branch.name } : null,
        admin: a.isAdmin, platform: a.isPlatform,
      },
    });
    await logActivity(db, a, { module: 'SYS', action: 'HUB_LAUNCH', table: 'sys_tenant_module', docNo: hub.name, detail: { module: key, aud: hub.audience, jti: claims.jti, exp: claims.exp } });
    return { url: `${url}#buddy_sso=${token}`, expires_in: SSO_TTL_SECONDS };
  });

  app.put('/api/v1/source-status', async (req) => {
    const a = requireCompany(req);
    if (!a.apiKeyId) throw forbidden('รายงานสถานะได้เฉพาะโปรแกรมที่ใช้กุญแจ API ของบริษัท');
    const b = parse(statusBody, req.body);
    const v = {
      pending: b.pending, failed: b.failed, oldest_pending_at: b.oldest_pending_at ?? null, last_sent_at: b.last_sent_at ?? null,
      message: b.message || null, metric_label: b.metric?.label ?? null, metric_value: b.metric?.value ?? null,
      reported_at: sql<string>`now()`, updated_by: a.userId, updated_at: sql<string>`now()`,
    };
    const cur = await db.selectFrom('sys_source_status').select('id').where('company_id', '=', a.companyId).where('source_system', '=', b.system).where('deleted_at', 'is', null).executeTakeFirst();
    if (cur) await db.updateTable('sys_source_status').set(v).where('id', '=', cur.id).execute();
    else await db.insertInto('sys_source_status').values({ company_id: a.companyId, source_system: b.system, ...v, created_by: a.userId }).execute();
    return { ok: true, state: syncStateOf({ pending: b.pending, failed: b.failed, reported_at: new Date() }) };
  });
}
