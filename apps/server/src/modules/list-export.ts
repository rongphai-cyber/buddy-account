import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { EXPORT_CAP, EXPORT_LISTS, exportHasLines, exportMenuOf, exportTooMany, flattenMenu, MENU } from '@buddy/core';
import { runInCompanyScope, type Database } from '../db.js';
import { AppError, badRequest, forbidden, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { EXPORT_HEADER, EXPORT_SECRET } from '../list-export.js';
import { allowedFor, whyText } from './permissions.js';
import { requireDemoForProvider } from './auth.js';

/**
 * HANDOFF 215 — ส่งออก Excel จากหน้ารายการ (เจ้าของ 30/11/2569)
 * POST /api/v1/list-export { api, params, lines, count_only, screen }
 *  1. api ต้องอยู่ใน EXPORT_LISTS (packages/core/src/list-export.ts) — ไม่รับเส้นทางอื่น
 *  2. สิทธิ์ = "พิมพ์" ของเมนูหน้าจอนั้น (ส่งออกแฟ้ม = พิมพ์ออก · พิมพ์ออกจอเท่านั้น S = ส่งออกไม่ได้) + สิทธิ์อ่านของ API รายการเดิม (ตรวจตอนเรียกซ้ำ)
 *  3. เรียก API รายการเดิมภายใน server ด้วย session เดิม (cookie/กุญแจ) — company_id/tenant/สาขา/RLS/ผู้ให้บริการ = เหมือนหน้าจอ
 *     ไม่รับ company_id/tenant_id จากหน้าจอ (params ส่งต่อให้ API รายการซึ่งไม่รับค่าเหล่านี้อยู่แล้ว · ตัด limit/offset ทิ้ง)
 *  4. ได้ทุกแถวที่ตรงเงื่อนไข ไม่เกิน EXPORT_CAP (50,000) — เกิน = แจ้งให้เลือกช่วงสั้นลง
 *  5. src = doc: เติมช่องหัวเอกสาร (ก่อน VAT ผู้เสียภาษี อ้างอิง …) · lines = บรรทัดรายการ/บรรทัดใบสำคัญ (กรอง company_id ของ session)
 *  6. ส่งออกจริง (ไม่ใช่นับจำนวน) = บันทึก sys_activity_log EXPORT_EXCEL: หน้าจอ เงื่อนไข จำนวน — ไม่เก็บข้อมูลที่ส่งออก (PDPA)
 */
const LABEL = new Map(flattenMenu(MENU).map((m) => [m.code, m.label]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Body = z.object({
  api: z.string().max(80),
  params: z.record(z.string().regex(/^[a-z_]{1,40}$/, 'ชื่อเงื่อนไขไม่ถูกต้อง'), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])).default({}),
  lines: z.boolean().default(false),
  count_only: z.boolean().default(false),
  screen: z.string().trim().max(120).optional(),
});
/** ไม่ส่งต่อให้ API รายการ: จำนวน/หน้า (server กำหนดเอง) · รหัสบริษัท/ลูกค้า (มาจาก session เท่านั้น) */
const DROP = new Set(['limit', 'offset', 'company_id', 'tenant_id']);
type Row = Record<string, unknown> & { id?: unknown };

export function listExportRoutes(app: FastifyInstance, database: Database, rls: boolean) {
  const db = database.db;
  const scoped = async <T>(a: { companyId: string; tenantId: string | null; isPlatform: boolean }, fn: () => Promise<T>) => {
    let tenantId = a.tenantId;
    if (a.isPlatform) {
      tenantId = (await db.selectFrom('sys_company').select('tenant_id').where('id', '=', a.companyId).executeTakeFirst())?.tenant_id ?? null;
      await requireDemoForProvider(db, a, tenantId);
    }
    return runInCompanyScope(database, { companyId: a.companyId, tenantId, isPlatform: false, rls }, fn);
  };

  app.post('/api/v1/list-export', async (req) => {
    const a = requireCompany(req);
    const b = parse(Body, req.body);
    const spec = EXPORT_LISTS[b.api];
    const menu = exportMenuOf(b.api, b.params);
    if (!spec || !menu) throw badRequest('หน้าจอนี้ยังส่งออก Excel ไม่ได้ — แจ้งผู้พัฒนาโปรแกรม');
    const perm = await allowedFor(db, a, menu, 'print');
    if (!perm.allowed) throw forbidden(`ไม่มีสิทธิ์พิมพ์/ส่งออก Excel ในเมนู "${LABEL.get(menu) ?? menu}" (${whyText(perm, a, menu, 'print')}) — ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์ (เมนู แผงควบคุม › ผู้ใช้งานและสิทธิ์)`);
    if (perm.screenOnly) throw forbidden('สิทธิ์ของคุณพิมพ์ได้เฉพาะแสดงทางจอภาพ — ส่งออก Excel ไม่ได้ ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์พิมพ์');

    const fetchRows = async (limit: number) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(b.params)) if (v !== null && v !== '' && !DROP.has(k)) qs.set(k, String(v));
      qs.set('limit', String(limit));
      const headers: Record<string, string> = { [EXPORT_HEADER]: EXPORT_SECRET };
      for (const h of ['cookie', 'authorization', 'user-agent', 'x-buddy-device'] as const) { const v = req.headers[h]; if (typeof v === 'string') headers[h] = v; }
      const res = await app.inject({ method: 'GET', url: `${b.api}?${qs}`, headers, remoteAddress: req.ip });
      let data: unknown;
      try { data = JSON.parse(res.body); } catch { data = null; }
      if (res.statusCode !== 200) {
        const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
        throw new AppError(res.statusCode, e?.code ?? 'EXPORT_FAILED', e?.message ?? 'อ่านรายการไม่ได้ — ลองใหม่อีกครั้ง');
      }
      const rows: Row[] = Array.isArray(data) ? data as Row[] : Array.isArray((data as { rows?: unknown })?.rows) ? (data as { rows: Row[] }).rows : [];
      const total = typeof (data as { total?: unknown })?.total === 'number' ? (data as { total: number }).total : null;
      return { rows, total };
    };

    const withLines = b.lines && exportHasLines(spec);
    // ขอ 1 แถวก่อน: API ที่บอกจำนวนทั้งหมด (total) รู้ได้ทันทีว่าเกินหรือไม่ โดยไม่ต้องอ่านทั้งชุด · API ที่ไม่มีการจำกัดจำนวน (ส่งทุกแถวมาแล้ว) ใช้ผลนี้เลย
    const first = await fetchRows(1);
    const tooMany = (n: number) => {
      if (b.count_only) return { count: n, too_many: true, message: exportTooMany(n) };
      throw new AppError(400, 'EXPORT_TOO_MANY', exportTooMany(n));
    };
    if (first.total !== null && first.total > EXPORT_CAP) return tooMany(first.total);
    if (b.count_only && !withLines && first.total !== null) return { count: first.total, too_many: false };
    const got = first.rows.length > 1 || !first.rows.length || (first.total !== null && first.total <= first.rows.length) ? first : await fetchRows(EXPORT_CAP + 1);
    const count = Math.max(got.total ?? 0, got.rows.length);
    if (count > EXPORT_CAP) return tooMany(count);
    const rows = got.rows;
    const ids = rows.map((r) => r.id).filter((v): v is string => typeof v === 'string' && UUID.test(v));
    const chunks = <T>(xs: T[], n = 5000) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
    let lines: Row[] = [];
    if (withLines && ids.length) {
      lines = await scoped(a, async () => {
        const out: Row[] = [];
        for (const part of chunks(ids)) {
          const q = spec.src === 'journal'
            ? sql<Row>`SELECT jl.journal_id AS header_id, jl.line_no, ac.account_no, ac.name_th AS account_name, jl.description, jl.debit, jl.credit, dp.code AS department_code, pj.code AS project_code
                FROM gl_journal_line jl JOIN gl_journal j ON j.id = jl.journal_id JOIN gl_account ac ON ac.id = jl.account_id
                LEFT JOIN md_department dp ON dp.id = jl.department_id LEFT JOIN md_project pj ON pj.id = jl.project_id
               WHERE j.company_id = ${a.companyId} AND jl.journal_id = ANY(${part}::uuid[]) AND jl.deleted_at IS NULL ORDER BY jl.journal_id, jl.line_no`
            : sql<Row>`SELECT l.header_id, l.line_no, i.code AS item_code, coalesce(nullif(l.description, ''), i.name_th, ac.name_th) AS description, ac.account_no, w.code AS warehouse_code,
                     l.qty, u.code AS unit_code, l.unit_price, l.discount_text, l.discount_amount, l.line_amount, dp.code AS department_code, pj.code AS project_code
                FROM doc_line l JOIN doc_header h ON h.id = l.header_id
                LEFT JOIN md_item i ON i.id = l.item_id LEFT JOIN md_unit u ON u.id = l.unit_id LEFT JOIN gl_account ac ON ac.id = l.account_id LEFT JOIN md_warehouse w ON w.id = l.warehouse_id
                LEFT JOIN md_department dp ON dp.id = l.department_id LEFT JOIN md_project pj ON pj.id = l.project_id
               WHERE h.company_id = ${a.companyId} AND l.header_id = ANY(${part}::uuid[]) AND l.deleted_at IS NULL AND l.line_kind <> 'K' ORDER BY l.header_id, l.line_no`;
          out.push(...(await q.execute(db)).rows);
        }
        return out;
      });
    }
    if (b.count_only) return { count, lines: withLines ? lines.length : undefined, too_many: false };

    // หัวเอกสาร: ช่องที่หน้ารายการไม่ได้ส่ง (ค่าจากหน้ารายการใช้ก่อน)
    let out = rows;
    if (spec.src === 'doc' && ids.length) {
      const extra = await scoped(a, async () => {
        const m = new Map<string, Row>();
        for (const part of chunks(ids)) {
          const r = await sql<Row & { id: string }>`SELECT h.id, h.doc_no, h.doc_date, h.due_date, h.doc_status, br.code AS branch_code, t.code AS type_code,
                 coalesce(c.code, s.code) AS party_code, coalesce(nullif(h.party_name, ''), nullif(trim(concat_ws(' ', c.title, c.name)), ''), nullif(trim(concat_ws(' ', s.title, s.name)), '')) AS party_name,
                 h.party_tax_id, h.your_ref, h.ref_no, h.remark, h.taxable_amount, h.vat_amount, h.net_amount, h.wht_amount, sp.code AS salesperson_code
            FROM doc_header h LEFT JOIN md_doc_type t ON t.id = h.doc_type_id LEFT JOIN md_customer c ON c.id = h.customer_id LEFT JOIN md_supplier s ON s.id = h.supplier_id
            LEFT JOIN md_salesperson sp ON sp.id = h.salesperson_id LEFT JOIN sys_branch br ON br.id = h.branch_id
           WHERE h.company_id = ${a.companyId} AND h.id = ANY(${part}::uuid[])`.execute(db);
          for (const x of r.rows) m.set(x.id, x);
        }
        return m;
      });
      out = rows.map((r) => {
        const x = extra.get(String(r.id));
        if (!x) return r;
        const o: Row = { ...x };
        for (const [k, v] of Object.entries(r)) if (v !== null && v !== undefined && v !== '') o[k] = v;
        return o;
      });
    }
    // บันทึกเหตุการณ์: เงื่อนไขและจำนวนเท่านั้น (ไม่เก็บข้อมูลที่ส่งออก)
    const filters = Object.fromEntries(Object.entries(b.params).filter(([k, v]) => v !== null && v !== '' && !DROP.has(k)));
    await logActivity(db, a, { module: menu, action: 'EXPORT_EXCEL', detail: { screen: b.screen ?? LABEL.get(menu) ?? menu, api: b.api, filters, rows: out.length, ...(withLines ? { lines: lines.length, format: 'lines' } : { format: 'head' }) } });
    return { count: out.length, rows: out, ...(withLines ? { lines } : {}) };
  });
}
