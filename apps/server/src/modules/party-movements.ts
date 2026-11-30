import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { d } from '@buddy/core';
import type { Db } from '../db.js';
import { notFound, parse, requireCompany } from '../http.js';

/**
 * แท็บ "รายการเคลื่อนไหว" ของลูกค้า/ผู้จำหน่าย (HANDOFF 226 — เจ้าของ 30/11/2569 "ควรจะมี Link เพื่อดูรายการเคลื่อนไหวของแต่ละรายได้ เหมือนสินค้า")
 * ทุกเอกสารที่ยังใช้งานของคู่ค้ารายนี้เรียงตามวันที่ · ยอดคงค้างสะสมคำนวณจาก view ลูกหนี้/เจ้าหนี้คงค้างตัวเดียวกับแท็บบิลค้างชำระ
 *   bill = บิล/เพิ่มหนี้/ลดหนี้ (รวมยอดยกมา) — เพิ่มยอดค้างตามยอดเอกสาร (ลดหนี้ = ลด)
 *   pay  = ใบรับ/จ่ายชำระ ใบปรับปรุงการย้ายข้อมูล (MIG-ADJ ไม่มีคู่ค้าที่หัว) ใบสำคัญ GL ที่ตัดบิลของรายนี้ — ลดยอดค้างเท่ายอดที่ตัด (ตัดใบลดหนี้ = เพิ่ม)
 *   info = ขายสด/ซื้อสด มัดจำ คืนมัดจำ ใบวางบิล รายได้/ค่าใช้จ่ายอื่น — แสดงจำนวนเงิน ไม่กระทบยอดค้าง
 * ตัวกรองเหมือน v_ar_outstanding/v_ap_outstanding ทุกข้อ → ยอดสะสมทุกวันที่ = ผลรวม outstanding ของ view (ทดสอบใน party-movements.test.ts)
 * ไม่กรองสาขา — ให้ตรงกับแท็บบิลค้างชำระ/ยอดคงค้างของหน้ารายการ (ทั้งบริษัท) · บริษัทจาก session เท่านั้น
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
type Kind = 'bill' | 'pay' | 'info';
interface Row {
  kind: Kind; id: string; doc_class: string; doc_no: string; doc_date: string; is_opening: boolean; migration: boolean; type_name: string | null;
  amount: string; effect: string; outstanding: string | null; deposit_left: string | null; branch_code: string | null;
}

const SIDES = {
  AR: { path: 'customers', tbl: 'md_customer', col: 'customer_id', view: 'v_ar_outstanding', neg: 'CN', who: 'ลูกค้า', info: ['HS', 'AI', 'RD', 'BS', 'OI', 'RE'], pay: 'RE' },
  AP: { path: 'suppliers', tbl: 'md_supplier', col: 'supplier_id', view: 'v_ap_outstanding', neg: 'DN', who: 'ผู้จำหน่าย', info: ['HP', 'AE', 'BR', 'OE', 'PS'], pay: 'PS' },
} as const;

export async function partyMovements(db: Db, companyId: string, mod: 'AR' | 'AP', partyId: string, q: { from: string; to: string }) {
  const S = SIDES[mod];
  const party = await db.selectFrom(S.tbl).select(['id', 'code', 'name']).where('id', '=', partyId).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!party) throw notFound(S.who);
  const view = sql.table(S.view), col = sql.ref(`o.${S.col}`);
  const branch = (h: string) => sql`(SELECT b.code FROM sys_branch b WHERE b.id = ${sql.ref(`${h}.branch_id`)})`;
  const bills = (await sql<Row>`SELECT 'bill' AS kind, o.header_id AS id, o.doc_class, o.doc_no, o.doc_date, h.is_opening, false AS migration, t.name_th AS type_name,
        h.net_amount AS amount, o.amount AS effect, o.outstanding, NULL AS deposit_left, ${branch('h')} AS branch_code
      FROM ${view} o JOIN doc_header h ON h.id = o.header_id LEFT JOIN md_doc_type t ON t.id = h.doc_type_id
     WHERE o.company_id = ${companyId} AND ${col} = ${partyId}`.execute(db)).rows;
  // ใบที่ตัดบิลของรายนี้ (รวมใบที่ไม่มีคู่ค้าที่หัว) — ตัวกรองเดียวกับ view: รายการตัดที่ไม่ลบ ใบรับ/จ่ายและใบสำคัญที่ไม่ยกเลิก
  const pays = (await sql<Row>`SELECT 'pay' AS kind, coalesce(p.id, j.id) AS id, CASE WHEN p.id IS NULL THEN 'GL' ELSE p.doc_class END AS doc_class,
        coalesce(p.doc_no, j.voucher_no) AS doc_no, coalesce(p.doc_date, j.voucher_date) AS doc_date, coalesce(p.is_opening, false) AS is_opening,
        (p.id IS NOT NULL AND p.customer_id IS NULL AND p.supplier_id IS NULL) AS migration, t.name_th AS type_name,
        sum(s.amount) AS amount, sum(CASE WHEN o.doc_class = ${S.neg} THEN s.amount ELSE -s.amount END) AS effect, NULL AS outstanding, NULL AS deposit_left,
        (SELECT b.code FROM sys_branch b WHERE b.id = coalesce(p.branch_id, j.branch_id)) AS branch_code
      FROM doc_settlement s JOIN ${view} o ON o.header_id = s.invoice_header_id
      LEFT JOIN doc_header p ON p.id = s.payment_header_id LEFT JOIN gl_journal j ON j.id = s.payment_journal_id LEFT JOIN md_doc_type t ON t.id = p.doc_type_id
     WHERE s.company_id = ${companyId} AND ${col} = ${partyId} AND s.deleted_at IS NULL AND COALESCE(p.doc_status, 'N') <> 'C' AND COALESCE(j.doc_status, 'N') <> 'C'
     GROUP BY p.id, j.id, t.id`.execute(db)).rows;
  const seen = new Set(pays.map((p) => p.id));
  const infos = (await sql<Row>`SELECT 'info' AS kind, h.id, h.doc_class, h.doc_no, h.doc_date, h.is_opening, false AS migration, t.name_th AS type_name,
        h.net_amount AS amount, 0 AS effect, NULL AS outstanding, dp.outstanding AS deposit_left, ${branch('h')} AS branch_code
      FROM doc_header h LEFT JOIN md_doc_type t ON t.id = h.doc_type_id LEFT JOIN v_deposit_outstanding dp ON dp.header_id = h.id
     WHERE h.company_id = ${companyId} AND ${sql.ref(`h.${S.col}`)} = ${partyId} AND h.doc_class IN (${sql.join(S.info)}) AND h.doc_status <> 'C' AND h.deleted_at IS NULL`.execute(db)).rows
    .filter((r) => !seen.has(r.id));
  const order: Record<Kind, number> = { bill: 0, info: 1, pay: 2 };
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
  const all = [...bills, ...pays, ...infos].map((r) => ({ ...r, doc_date: iso(r.doc_date) }))
    .sort((a, b) => a.doc_date.localeCompare(b.doc_date) || order[a.kind] - order[b.kind] || a.doc_no.localeCompare(b.doc_no, 'en', { numeric: true }));
  let opening = d(0), current = d(0);
  for (const r of all) { current = current.plus(d(r.effect)); if (r.doc_date < q.from) opening = opening.plus(d(r.effect)); }
  let bal = opening, inc = d(0), dec = d(0);
  const lines = all.filter((r) => r.doc_date >= q.from && r.doc_date <= q.to).map((r) => {
    const e = d(r.effect);
    bal = bal.plus(e);
    if (e.gt(0)) inc = inc.plus(e); else dec = dec.minus(e);
    return { ...r, amount: d(r.amount).toFixed(2), effect: e.toFixed(2), increase: e.gt(0) ? e.toFixed(2) : null, decrease: e.lt(0) ? e.neg().toFixed(2) : null,
      outstanding: r.outstanding === null ? null : d(r.outstanding).toFixed(2), deposit_left: r.deposit_left === null ? null : d(r.deposit_left).toFixed(2), balance: bal.toFixed(2) };
  });
  return { party, opening: opening.toFixed(2), lines, increase: inc.toFixed(2), decrease: dec.toFixed(2), closing: bal.toFixed(2), current: current.toFixed(2),
    after_to: all.filter((r) => r.doc_date > q.to).length };
}

export function partyMovementRoutes(app: FastifyInstance, db: Db) {
  for (const mod of ['AR', 'AP'] as const) {
    app.get(`/api/v1/${SIDES[mod].path}/:id/movements`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
      const q = parse(z.object({ from: isoDate, to: isoDate }), req.query);
      return partyMovements(db, a.companyId, mod, id, q);
    });
  }
}
