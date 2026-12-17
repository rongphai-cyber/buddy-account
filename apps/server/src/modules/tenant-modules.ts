import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { checkAppUrl, isRetiredTenantFeature, isTenantFeatureKey, isTenantModuleKey, RETIRED_TENANT_FEATURES, tenantFeatureStatus, tenantModuleStatus, TENANT_FEATURES, TENANT_MODULES } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, forbidden, notFound, parse, requireAuth } from '../http.js';
import { appUrlProblem } from './hub.js';
import { logActivity } from '../audit.js';

/**
 * สิทธิ์โมดูลระดับลูกค้าผู้ใช้บริการ (docs/17 ข้อ 5.6 · B0.6)
 *  - GET /api/v1/tenant/modules — ลูกค้าของผู้ใช้/กุญแจนี้ใช้โปรแกรมใดได้บ้าง (Hub แสดงไทล์ · โปรแกรมอื่นตรวจสิทธิ์)
 *  - GET/PUT /api/v1/tenants/:id/modules — เจ้าหน้าที่ผู้ให้บริการตั้งค่า (หน้า ลูกค้าผู้ใช้บริการ)
 */
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);   // วันที่ไทย

async function rowsOf(db: Db, tenantId: string) {
  return (await sql<{ module_key: string; enabled: boolean; valid_to: string | null; seats: number | null; remark: string | null; app_url: string | null }>`
    SELECT module_key, enabled, valid_to::text AS valid_to, seats, remark, app_url FROM sys_tenant_module WHERE tenant_id = ${tenantId} AND deleted_at IS NULL`.execute(db)).rows;
}

const putBody = z.object({
  modules: z.array(z.object({
    // HANDOFF 200: + เมนูที่เปิดให้รายลูกค้า (TENANT_FEATURES) เก็บในตารางเดียวกัน
    // HANDOFF 212: สวิตช์ที่เลิกใช้ (RETIRED_TENANT_FEATURES) รับได้แต่ไม่บันทึก — หน้าจอที่เปิดค้างก่อนปรับรุ่นบันทึกได้ · 213: express_import กลับมาเป็นสวิตช์ (ตอนนี้ไม่มีสวิตช์ที่เลิกใช้)
    key: z.string().refine((k) => isTenantModuleKey(k) || isTenantFeatureKey(k) || isRetiredTenantFeature(k), `ไม่รู้จักโมดูล — ใช้ได้: ${[...TENANT_MODULES, ...TENANT_FEATURES].map((m) => m.key).join(' ')}`),
    enabled: z.boolean(),
    valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ใช้ได้ถึงต้องเป็น YYYY-MM-DD').nullable().optional().transform((v) => v || null),
    seats: z.coerce.number().int().min(1, 'จำนวนผู้ใช้/เครื่องต้องอย่างน้อย 1').max(100000).nullable().optional().transform((v) => v ?? null),
    remark: z.string().trim().max(200).nullable().optional().transform((v) => v || null),
    // ที่อยู่โปรแกรมของลูกค้านี้ (Hub เปิดพร้อมบัตรผ่าน · docs/17 B6) — ไม่ส่งช่องนี้ = คงค่าเดิม
    app_url: z.string().trim().max(200).nullable().optional().superRefine((v, ctx) => { const m = v ? checkAppUrl(v) : null; if (m) ctx.addIssue({ code: 'custom', message: m }); }),
  })).max(TENANT_MODULES.length + TENANT_FEATURES.length + RETIRED_TENANT_FEATURES.length),
});

export function tenantModuleRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/tenant/modules', async (req) => {
    const a = requireAuth(req);
    // ?scope=company: โปรแกรมของลูกค้าเจ้าของบริษัทที่เลือกอยู่ (หน้ารายละเอียดกิจการซ่อนแท็บเชื่อมต่อโปรแกรมที่ไม่ได้ใช้ · เจ้าของ 17/12/2569)
    // — บริษัทจาก session (ตรวจสิทธิ์แล้ว) ไม่ใช่ลูกค้าของผู้ใช้ จึงถูกต้องทั้งเจ้าหน้าที่ผู้ให้บริการและผู้ใช้ของลูกค้า
    if ((req.query as { scope?: string } | undefined)?.scope === 'company' && a.companyId) {
      const c = await db.selectFrom('sys_company').select('tenant_id').where('id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (c?.tenant_id) return { tenant: null, modules: tenantModuleStatus(await rowsOf(db, c.tenant_id), today()) };
    }
    // เจ้าหน้าที่ผู้ให้บริการ (ไม่สังกัดลูกค้า) เห็นทุกโมดูล
    if (!a.tenantId) return { tenant: null, modules: tenantModuleStatus(TENANT_MODULES.map((m) => ({ module_key: m.key, enabled: true, valid_to: null, seats: null })), today()) };
    const t = await db.selectFrom('sys_tenant').select(['code', 'name', 'expires_on', 'status']).where('id', '=', a.tenantId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!t) throw notFound('ลูกค้าผู้ใช้บริการ');
    return { tenant: { code: t.code, name: t.name, expires_on: t.expires_on ? String(t.expires_on).slice(0, 10) : null }, modules: tenantModuleStatus(await rowsOf(db, a.tenantId), today()) };
  });

  const platform = (req: Parameters<typeof requireAuth>[0]) => { const a = requireAuth(req); if (!a.isPlatform) throw forbidden('เฉพาะเจ้าหน้าที่ผู้ให้บริการโปรแกรม'); return a; };
  const tenantOf = async (id: string) => {
    const t = await db.selectFrom('sys_tenant').select(['id', 'code']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!t) throw notFound('ลูกค้าผู้ใช้บริการ');
    return t;
  };
  app.get('/api/v1/tenants/:id/modules', async (req) => {
    platform(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    await tenantOf(id);
    return tenantModuleStatus(await rowsOf(db, id), today());
  });
  /** เมนูที่เปิดให้รายลูกค้า (HANDOFF 200): นำเข้าจากระบบบัญชีอื่น (HANDOFF 213 · เปิดแล้วเฉพาะกลุ่ม ADMIN ของลูกค้า) · เครื่องสาขา (เปิดเองเมื่อใช้ WTS-POS/มีเครื่องแล้ว) · กุญแจ API — บันทึกด้วย PUT …/modules */
  const featuresOf = async (id: string) => {
    const dev = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_device d JOIN sys_company c ON c.id = d.company_id
      WHERE c.tenant_id = ${id} AND c.deleted_at IS NULL AND d.status = 'A' AND d.deleted_at IS NULL`.execute(db)).rows[0]!.n;
    return tenantFeatureStatus(await rowsOf(db, id), today(), { hasDevices: dev > 0 });
  };
  app.get('/api/v1/tenants/:id/features', async (req) => {
    platform(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    await tenantOf(id);
    return featuresOf(id);
  });
  app.put('/api/v1/tenants/:id/modules', async (req) => {
    const a = platform(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const b = parse(putBody, req.body);
    b.modules = b.modules.filter((m) => !isRetiredTenantFeature(m.key));
    // HANDOFF 204 C4: ที่อยู่โปรแกรมต้องเป็นเครื่องของ WTS
    for (const m of b.modules) { const bad = m.app_url ? appUrlProblem(m.app_url) : null; if (bad) throw badRequest(bad, [{ field: `modules.${m.key}.app_url`, message: bad }]); }
    const t = await tenantOf(id);
    const before = await rowsOf(db, id);
    for (const m of b.modules) {
      const cur = await db.selectFrom('sys_tenant_module').select('id').where('tenant_id', '=', id).where('module_key', '=', m.key).where('deleted_at', 'is', null).executeTakeFirst();
      const v = { enabled: m.enabled, valid_to: m.valid_to, seats: m.seats, remark: m.remark, ...(m.app_url !== undefined ? { app_url: m.app_url || null } : {}), updated_by: a.userId };
      if (cur) await db.updateTable('sys_tenant_module').set(v).where('id', '=', cur.id).execute();
      else await db.insertInto('sys_tenant_module').values({ tenant_id: id, module_key: m.key, ...v, created_by: a.userId }).execute();
    }
    const after = tenantModuleStatus(await rowsOf(db, id), today());
    await logActivity(db, { companyId: null, userId: a.userId }, { module: 'SYS', action: 'TENANT_MODULES', table: 'sys_tenant', rowId: id, docNo: t.code, detail: { before, after: b.modules } });
    return after;
  });
}
