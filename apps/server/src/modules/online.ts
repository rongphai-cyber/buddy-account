import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { deviceKind, IDLE_MINUTES, presenceMenu, presenceState, PRESENCE_MIN_WRITE_SECONDS } from '@buddy/core';
import type { Db } from '../db.js';
import { forbidden, parse, requireAuth } from '../http.js';

/**
 * ผู้ใช้ที่ออนไลน์อยู่ (HANDOFF 214 · เจ้าของ 30/11/2569 "Admin ระบบสามารถเช็คได้หรือไม่ว่าใครออนไลน์อยู่ (ใช้งานอยู่เมนูไหน) ขอทำให้ดูได้ด้วยเพื่อจะได้ช่วยแก้ไขปัญหาหรือเช็คได้")
 *  - POST /api/v1/auth/presence — หน้าจอแจ้งที่อยู่หน้าที่เปิด (เปลี่ยนหน้า + ทุก 60 วินาทีขณะแท็บแสดงอยู่)
 *    เขียนเฉพาะ session ของผู้เรียกเอง (ไม่รับรหัส session/ผู้ใช้จากหน้าจอ) · UPDATE แถวเดียว ข้ามเมื่อเมนูเดิมและเพิ่งเขียนไม่ถึง 55 วินาที
 *    เก็บเฉพาะรหัสเมนูจาก menu.ts (presenceMenu) — ที่อยู่ เลขที่เอกสาร รหัสแถว query ไม่ถูกเก็บ · ไม่ลง sys_activity_log (log มีไว้สำหรับการแก้ข้อมูล)
 *  - GET /api/v1/provider/online — เจ้าหน้าที่ผู้ให้บริการเท่านั้น (ลูกค้า รวมผู้ดูแลระดับ 9 = 403)
 *    ส่งเฉพาะข้อมูลการใช้งาน (ONLINE_FIELDS): ลูกค้า ผู้ใช้ บริษัทที่เลือก รหัสเมนู เวลาเข้าระบบ/ใช้งานล่าสุด อุปกรณ์ — ไม่มี IP ชื่อเบราว์เซอร์ รหัส session ข้อมูลบัญชี
 *    (ศูนย์ผู้ให้บริการไม่เคยแสดง IP ของลูกค้า — HANDOFF 204/207 ตามเดิม)
 */
export const ONLINE_FIELDS = ['tenant_code', 'tenant_name', 'tenant_demo', 'username', 'display_name', 'company_code', 'menu_code', 'login_at', 'last_seen_at', 'device', 'state'] as const;
type OnlineRow = { tenant_code: string | null; tenant_name: string | null; tenant_demo: boolean | null; username: string; display_name: string; company_code: string | null; menu_code: string | null;
  login_at: string; last_seen_at: string; device: 'mobile' | 'desktop'; state: 'online' | 'idle' };
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

export function onlineRoutes(app: FastifyInstance, db: Db) {
  app.post('/api/v1/auth/presence', async (req) => {
    const a = requireAuth(req);
    // กุญแจ API ไม่มี session (ระบบอื่นเรียก ไม่ใช่คนใช้หน้าจอ)
    if (a.apiKeyId || !a.sessionId) return { ok: true };
    // active = ผู้ใช้ขยับเมาส์/กดแป้น/แตะจอ ตั้งแต่แจ้งครั้งก่อน (ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · 16/12/2569) — แจ้งตามรอบเฉย ๆ ไม่นับ
    const b = parse(z.object({ path: z.string().max(2000), active: z.boolean().optional() }), req.body);
    const menu = presenceMenu(b.path);
    const active = !!b.active;
    await sql`UPDATE sys_session SET last_seen_at = now(), current_menu = ${menu},
        last_active_at = CASE WHEN ${active}::boolean THEN now() ELSE last_active_at END
      WHERE id = ${a.sessionId} AND ended_at IS NULL AND deleted_at IS NULL
        AND (current_menu IS DISTINCT FROM ${menu}::varchar OR last_seen_at IS NULL OR last_seen_at < now() - ${PRESENCE_MIN_WRITE_SECONDS}::int * interval '1 second'
          OR (${active}::boolean AND (last_active_at IS NULL OR last_active_at < now() - ${PRESENCE_MIN_WRITE_SECONDS}::int * interval '1 second')))`.execute(db);
    return { ok: true };
  });

  app.get('/api/v1/provider/online', async (req) => {
    const a = requireAuth(req);
    if (!a.isPlatform || a.apiKeyId) throw forbidden('เฉพาะเจ้าหน้าที่ผู้ให้บริการโปรแกรม (ศูนย์ผู้ให้บริการ › ผู้ใช้ที่ออนไลน์อยู่)');
    const q = parse(z.object({ tenant: z.union([z.string().uuid(), z.literal('none')]).optional().or(z.literal('').transform(() => undefined)) }), req.query);
    const tw = q.tenant === 'none' ? sql`AND u.tenant_id IS NULL` : q.tenant ? sql`AND u.tenant_id = ${q.tenant}::uuid` : sql``;
    const now = (await sql<{ now: string }>`SELECT now() AS now`.execute(db)).rows[0]!.now;
    // session ที่ยังใช้ได้จริง (ไม่ออก ไม่หมดอายุ ผู้ใช้/ลูกค้ายังใช้งาน — แบบเดียวกับ loadSession) และใช้งานภายใน 15 นาที
    const r = await sql<{ login_at: string; last_seen_at: string; current_menu: string | null; user_agent: string | null; username: string; display_name: string;
        tenant_code: string | null; tenant_name: string | null; tenant_demo: boolean | null; company_code: string | null }>`
      SELECT s.created_at AS login_at, s.last_seen_at, s.current_menu, s.user_agent, u.username, u.display_name,
             t.code AS tenant_code, t.name AS tenant_name, t.is_demo AS tenant_demo, c.code AS company_code
        FROM sys_session s
        JOIN sys_user u ON u.id = s.user_id AND u.deleted_at IS NULL AND u.status = 'A'
        LEFT JOIN sys_tenant t ON t.id = u.tenant_id
        LEFT JOIN sys_company c ON c.id = s.current_company_id AND c.deleted_at IS NULL
       WHERE s.ended_at IS NULL AND s.deleted_at IS NULL AND s.expires_at > now()
         AND s.last_seen_at >= now() - ${IDLE_MINUTES}::int * interval '1 minute'
         AND (u.tenant_id IS NULL OR (t.deleted_at IS NULL AND t.status = 'A' AND (t.expires_on IS NULL OR t.expires_on >= current_date)))
         ${tw}
       ORDER BY (u.tenant_id IS NULL), t.is_demo, t.code, s.last_seen_at DESC`.execute(db);
    const rows: OnlineRow[] = [];
    for (const x of r.rows) {
      const state = presenceState(x.last_seen_at, now);
      if (!state) continue;
      rows.push({ tenant_code: x.tenant_code, tenant_name: x.tenant_name, tenant_demo: x.tenant_code ? !!x.tenant_demo : null, username: x.username, display_name: x.display_name,
        company_code: x.company_code, menu_code: x.current_menu, login_at: iso(x.login_at), last_seen_at: iso(x.last_seen_at), device: deviceKind(x.user_agent), state });
    }
    const tenants = await db.selectFrom('sys_tenant').select(['id', 'code', 'name', 'is_demo']).where('deleted_at', 'is', null).orderBy('is_demo').orderBy('code').execute();
    return { rows, tenants, server_now: iso(now), online: rows.filter((x) => x.state === 'online').length, idle: rows.filter((x) => x.state === 'idle').length };
  });
}
