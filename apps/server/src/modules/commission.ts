import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { checkScheme, collectedShare, commissionRunPrefix, computeCommission, d, defaultScheme, formatDate, round2, sum, type CommissionEntry, type CommissionScheme } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, conflict, notFound, parse, requireCompany, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { checkOwned } from '../owned.js';
import { createJournal } from './gl/journals.js';
import { voidJournal } from './cheques.js';
import { branchOf } from './docs/payments.js';

/**
 * ค่าคอมมิชชั่นพนักงานขาย (HANDOFF 230 · เจ้าของ 01/12/2569 — ตอบ "ก ใช้ค่าแนะนำทั้งหมด")
 * แบบค่าคอมฯ (md_commission_scheme) · คำนวณรายงวด (ดูก่อน ไม่บันทึกอะไร) · บันทึกรอบ = ผู้ใช้ตรวจแล้วกดบันทึกเอง
 *   → ลงบัญชีตั้งค้างจ่ายในทรานแซกชันเดียวกัน (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย แยกบรรทัดตามพนักงานขาย)
 * รายการที่อยู่ในรอบที่ยังไม่ยกเลิกไม่ถูกคิดซ้ำ · เอกสารขาย/รับชำระที่รอบค่าคอมฯ ใช้อยู่ ยกเลิก/ลบ/แก้ไม่ได้ (usedBy · commissionUse)
 * จ่าย: พนักงาน → รอบเงินเดือนดึงยอดค้างจ่าย (pay_run_line source COMMISSION) · ตัวแทนภายนอก → ใบสำคัญจ่ายของผู้จำหน่ายที่ผูกไว้ (เดบิตบัญชีค้างจ่าย)
 */
type Ctx = AuthContext & { companyId: string };
const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
const numStr = z.union([z.number(), z.string()]).transform((v) => String(v).replace(/,/g, '').trim() || '0');
const optStr = (n: number) => z.string().trim().max(n).nullable().optional().transform((v) => (v ? v : null));
const gone = (a: Ctx) => ({ deleted_at: sql`now()` as never, updated_by: a.userId });
const iso = (x: unknown) => (x ? (x instanceof Date ? x.toISOString().slice(0, 10) : String(x).slice(0, 10)) : null);
const jsonb = (v: unknown) => sql`${JSON.stringify(v)}::jsonb` as never;
const NIL = '00000000-0000-0000-0000-000000000000';

/* ------------------------------------------------------------------ แบบค่าคอมฯ */
type SchemeRow = { id: string; code: string; name: string; basis: string; measure: string; rate: string; tier_mode: string; tier_unit: string; remark: string | null; status: string };
async function loadSchemes(db: Db, companyId: string, ids?: string[]) {
  let q = db.selectFrom('md_commission_scheme').select(['id', 'code', 'name', 'basis', 'measure', 'rate', 'tier_mode', 'tier_unit', 'remark', 'status']).where('company_id', '=', companyId).where('deleted_at', 'is', null);
  if (ids) q = q.where('id', 'in', ids.length ? ids : [NIL]);
  const rows = (await q.orderBy('code').execute()) as SchemeRow[];
  const sids = rows.map((r) => r.id);
  const tiers = sids.length ? await db.selectFrom('md_commission_tier').select(['scheme_id', 'line_no', 'from_value', 'rate']).where('company_id', '=', companyId).where('scheme_id', 'in', sids).where('deleted_at', 'is', null).orderBy('line_no').execute() : [];
  const ovs = sids.length ? await db.selectFrom('md_commission_rate as r').leftJoin('md_customer as c', 'c.id', 'r.customer_id').leftJoin('md_item as i', 'i.id', 'r.item_id')
    .select(['r.scheme_id', 'r.line_no', 'r.customer_id', 'r.item_id', 'r.item_category_code', 'r.rate', 'r.remark', 'c.code as customer_code', 'c.name as customer_name', 'i.code as item_code', 'i.name_th as item_name'])
    .where('r.company_id', '=', companyId).where('r.scheme_id', 'in', sids).where('r.deleted_at', 'is', null).orderBy('r.line_no').execute() : [];
  return rows.map((r) => ({ ...r, tiers: tiers.filter((t) => t.scheme_id === r.id), overrides: ovs.filter((o) => o.scheme_id === r.id) }));
}
type FullScheme = Awaited<ReturnType<typeof loadSchemes>>[number];
const toCore = (s: FullScheme): CommissionScheme => ({
  basis: s.basis as 'C', measure: s.measure as 'S', rate: s.rate, tier_mode: s.tier_mode as 'N', tier_unit: s.tier_unit as 'A',
  tiers: s.tiers.map((t) => ({ from_value: t.from_value, rate: t.rate })),
  overrides: s.overrides.map((o) => ({ customer_id: o.customer_id, item_id: o.item_id, item_category_code: o.item_category_code, rate: o.rate, label: o.item_code ?? o.item_category_code ?? o.customer_code ?? null })),
});
const schemeBody = z.object({
  code: z.string().trim().min(1, 'ป้อนรหัสแบบ').max(20), name: z.string().trim().min(1, 'ป้อนชื่อแบบ').max(120),
  basis: z.enum(['C', 'I']).default('C'), measure: z.enum(['S', 'G', 'Q']).default('S'), rate: numStr.default('0'),
  tier_mode: z.enum(['N', 'W', 'M']).default('N'), tier_unit: z.enum(['A', 'T']).default('A'), remark: optStr(200), status: z.enum(['A', 'I']).default('A'),
  tiers: z.array(z.object({ from_value: numStr, rate: numStr })).max(20).default([]),
  overrides: z.array(z.object({ customer_id: uuid.nullable().optional(), item_id: uuid.nullable().optional(), item_category_code: optStr(10), rate: numStr, remark: optStr(200) })).max(500).default([]),
});

/* ------------------------------------------------------------------ หารายการที่จะคิด */
type Src = {
  salesperson_id: string; source_kind: 'I' | 'S' | 'D'; header_id: string; doc_no: string; doc_class: string; doc_line_id: string; settlement_id: string | null; payment_header_id: string | null;
  payment_no: string | null; event_date: string; customer_id: string | null; customer_code: string | null; item_id: string | null; item_code: string | null; item_name: string | null;
  item_category_code: string | null; share: string; qty: string; sales: string; cost: string;
};
/** บรรทัดขายที่คิดได้: IV HS DR (+) CN (−) ที่บันทึกแล้ว ไม่ใช่ยอดยกมา · ต้นทุน = ต้นทุนที่ตัดสต๊อก (แบบรายงาน 7.1) */
const LINE_SELECT = sql`l.id AS doc_line_id, h.id AS header_id, h.doc_no, h.doc_class, h.salesperson_id, h.customer_id, c.code AS customer_code, l.item_id, i.code AS item_code, coalesce(l.description, i.name_th) AS item_name, i.category_code AS item_category_code,
  CASE WHEN h.doc_class = 'CN' THEN -l.qty ELSE l.qty END AS qty, CASE WHEN h.doc_class = 'CN' THEN -l.net_amount ELSE l.net_amount END AS sales,
  coalesce((SELECT -sum(coalesce(k.cost_amount, 0) * k.stock_effect) FROM doc_line k WHERE (k.id = l.id OR (k.source_line_id = l.id AND k.line_kind = 'K')) AND k.deleted_at IS NULL), 0) AS cost`;
const LINE_FROM = sql`doc_line l JOIN doc_header h ON h.id = l.header_id LEFT JOIN md_item i ON i.id = l.item_id LEFT JOIN md_customer c ON c.id = h.customer_id`;
const LINE_WHERE = (companyId: string) => sql`h.company_id = ${companyId} AND h.deleted_at IS NULL AND h.doc_status IN ('N', 'M') AND NOT h.is_opening AND l.deleted_at IS NULL AND l.line_kind IN ('I', 'G')
  AND h.doc_class IN ('IV', 'HS', 'DR', 'CN') AND h.salesperson_id IS NOT NULL`;
/** รายการในรอบที่ยังใช้งาน */
const ACTIVE_CL = sql`doc_commission_line cl JOIN doc_commission_run r ON r.id = cl.run_id AND r.status = 'N' AND r.deleted_at IS NULL`;

async function sources(db: Db, companyId: string, from: string, to: string, slmBasis: Map<string, 'C' | 'I'>) {
  const ids = [...slmBasis.keys()];
  if (!ids.length) return [] as Src[];
  const inv = ids.filter((x) => slmBasis.get(x) === 'I'), col = ids.filter((x) => slmBasis.get(x) === 'C');
  const out: Src[] = [];
  const list = (xs: string[]) => sql.join(xs.length ? xs : [NIL]);
  // ออกบิล: ทุกบรรทัดตามวันที่เอกสาร · เก็บเงินได้แล้ว: ขายสด HS ตามวันที่เอกสาร
  const byDoc = await sql<Omit<Src, 'source_kind' | 'settlement_id' | 'payment_header_id' | 'payment_no' | 'event_date' | 'share'> & { event_date: string }>`
    SELECT ${LINE_SELECT}, h.doc_date AS event_date FROM ${LINE_FROM}
     WHERE ${LINE_WHERE(companyId)} AND h.doc_date >= ${from} AND h.doc_date <= ${to}
       AND (h.salesperson_id IN (${list(inv)}) OR (h.doc_class = 'HS' AND h.salesperson_id IN (${list(col)})))
       AND NOT EXISTS (SELECT 1 FROM ${ACTIVE_CL} WHERE cl.doc_line_id = l.id AND cl.deleted_at IS NULL)
     ORDER BY h.doc_date, h.doc_no, l.line_no`.execute(db);
  for (const r of byDoc.rows) out.push({ ...r, source_kind: 'I', settlement_id: null, payment_header_id: null, payment_no: null, event_date: iso(r.event_date)!, share: '1' });
  if (!col.length) return out;
  // เก็บเงินได้แล้ว: การตัดชำระของบิล/ใบเพิ่มหนี้/ใบลดหนี้ (ใบเสร็จหรือใบสำคัญที่ตัดหนี้) ตามวันที่รับเงิน — สัดส่วน = ยอดตัด ÷ (ยอดสุทธิ + มัดจำที่หัก)
  const bySettle = await sql<Omit<Src, 'source_kind' | 'share'> & { amount: string; bill_total: string }>`
    SELECT ${LINE_SELECT}, s.id AS settlement_id, s.payment_header_id, coalesce(p.doc_no, j.voucher_no) AS payment_no,
           coalesce(p.payment_date, p.doc_date, j.voucher_date) AS event_date, s.amount, h.net_amount + h.deposit_amount AS bill_total
      FROM doc_settlement s JOIN doc_header h ON h.id = s.invoice_header_id JOIN doc_line l ON l.header_id = h.id
      LEFT JOIN doc_header p ON p.id = s.payment_header_id LEFT JOIN gl_journal j ON j.id = s.payment_journal_id
      LEFT JOIN md_item i ON i.id = l.item_id LEFT JOIN md_customer c ON c.id = h.customer_id
     WHERE ${LINE_WHERE(companyId)} AND s.deleted_at IS NULL AND h.doc_class IN ('IV', 'DR', 'CN') AND h.salesperson_id IN (${list(col)})
       AND ((p.id IS NOT NULL AND p.deleted_at IS NULL AND p.doc_status IN ('N', 'M')) OR (j.id IS NOT NULL AND j.deleted_at IS NULL AND j.doc_status <> 'C'))
       AND coalesce(p.payment_date, p.doc_date, j.voucher_date) >= ${from} AND coalesce(p.payment_date, p.doc_date, j.voucher_date) <= ${to}
       AND NOT EXISTS (SELECT 1 FROM ${ACTIVE_CL} WHERE cl.doc_line_id = l.id AND cl.deleted_at IS NULL AND (cl.source_kind = 'I' OR cl.settlement_id = s.id))
     ORDER BY 1`.execute(db);
  for (const r of bySettle.rows) {
    const share = collectedShare(r.amount, r.bill_total);
    out.push({ ...r, source_kind: 'S', event_date: iso(r.event_date)!, share: share.toString(), qty: d(r.qty).times(share).toFixed(4), sales: round2(d(r.sales).times(share)).toFixed(2), cost: round2(d(r.cost).times(share)).toFixed(2) });
  }
  // มัดจำที่หักในบิล = เก็บเงินแล้ว ณ วันที่บิล
  const byDep = await sql<Omit<Src, 'source_kind' | 'share' | 'settlement_id' | 'payment_header_id' | 'payment_no'> & { deposit_amount: string; bill_total: string; event_date: string }>`
    SELECT ${LINE_SELECT}, h.doc_date AS event_date, h.deposit_amount, h.net_amount + h.deposit_amount AS bill_total FROM ${LINE_FROM}
     WHERE ${LINE_WHERE(companyId)} AND h.doc_class = 'IV' AND h.deposit_amount > 0 AND h.salesperson_id IN (${list(col)}) AND h.doc_date >= ${from} AND h.doc_date <= ${to}
       AND NOT EXISTS (SELECT 1 FROM ${ACTIVE_CL} WHERE cl.doc_line_id = l.id AND cl.deleted_at IS NULL AND cl.source_kind IN ('I', 'D'))
     ORDER BY 1`.execute(db);
  for (const r of byDep.rows) {
    const share = collectedShare(r.deposit_amount, r.bill_total);
    out.push({ ...r, source_kind: 'D', settlement_id: null, payment_header_id: null, payment_no: null, event_date: iso(r.event_date)!, share: share.toString(), qty: d(r.qty).times(share).toFixed(4), sales: round2(d(r.sales).times(share)).toFixed(2), cost: round2(d(r.cost).times(share)).toFixed(2) });
  }
  return out.sort((a, b) => (a.event_date + (a.payment_no ?? a.doc_no)).localeCompare(b.event_date + (b.payment_no ?? b.doc_no)));
}

/** ช่วงต้นของรายการย้อนหลังที่ยังไม่ได้คิด: วันเริ่มของรอบแรกที่ยังใช้งาน (ไม่ก่อน date_from ถ้ายังไม่เคยทำรอบ) */
async function lowerBound(db: Db, companyId: string, from: string) {
  const r = await db.selectFrom('doc_commission_run').select(sql<string | null>`min(date_from)`.as('f')).where('company_id', '=', companyId).where('status', '=', 'N').where('deleted_at', 'is', null).executeTakeFirst();
  const f = iso(r?.f);
  return f && f < from ? f : from;
}

type Slm = { id: string; code: string; name: string; status: string; salesperson_kind: string; commission_rate: string | null; commission_scheme_id: string | null; employee_id: string | null; supplier_id: string | null };
async function salespersons(db: Db, companyId: string) {
  return (await db.selectFrom('md_salesperson').select(['id', 'code', 'name', 'status', 'salesperson_kind', 'commission_rate', 'commission_scheme_id', 'employee_id', 'supplier_id'])
    .where('company_id', '=', companyId).where('deleted_at', 'is', null).orderBy('code').execute()) as Slm[];
}

/** คำนวณค่าคอมฯ ทุกพนักงานขาย (หรือเฉพาะที่เลือก) ของงวด — ไม่บันทึกอะไร */
export async function calculate(db: Db, companyId: string, q: { date_from: string; date_to: string; salesperson_ids?: string[] | null; earlier?: boolean }) {
  if (q.date_from > q.date_to) throw badRequest('วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด');
  const slms = (await salespersons(db, companyId)).filter((s) => !q.salesperson_ids?.length || q.salesperson_ids.includes(s.id));
  const schemes = new Map((await loadSchemes(db, companyId)).map((s) => [s.id, s]));
  const schemeOf = (s: Slm) => (s.commission_scheme_id ? schemes.get(s.commission_scheme_id) : undefined);
  const basis = new Map(slms.map((s) => [s.id, (schemeOf(s)?.basis ?? 'C') as 'C' | 'I']));
  const from = q.earlier === false ? q.date_from : await lowerBound(db, companyId, q.date_from);
  const src = await sources(db, companyId, from, q.date_to, basis);
  // เป้าการขายของงวดที่เริ่มในช่วง · ยอดติดลบยกมาจากรอบล่าสุดของแต่ละคน
  const targets = await sql<{ salesperson_id: string; t: string }>`SELECT t.salesperson_id, sum(t.target_amount) AS t FROM md_sales_target t JOIN gl_period p ON p.id = t.period_id
     WHERE t.company_id = ${companyId} AND t.deleted_at IS NULL AND p.start_date >= ${q.date_from} AND p.start_date <= ${q.date_to} GROUP BY t.salesperson_id`.execute(db);
  const carries = await sql<{ salesperson_id: string; carry_out: string }>`SELECT DISTINCT ON (rp.salesperson_id) rp.salesperson_id, rp.carry_out
      FROM doc_commission_run_person rp JOIN doc_commission_run r ON r.id = rp.run_id
     WHERE rp.company_id = ${companyId} AND rp.deleted_at IS NULL AND r.deleted_at IS NULL AND r.status = 'N' ORDER BY rp.salesperson_id, r.date_to DESC, r.created_at DESC`.execute(db);
  const tgt = new Map(targets.rows.map((x) => [x.salesperson_id, x.t])), car = new Map(carries.rows.map((x) => [x.salesperson_id, x.carry_out]));
  const people = [];
  for (const s of slms) {
    const mine = src.filter((x) => x.salesperson_id === s.id);
    const carryIn = car.get(s.id) ?? '0';
    if (!mine.length && d(carryIn).isZero()) continue;
    const sch = schemeOf(s);
    const core = sch ? toCore(sch) : defaultScheme(s.commission_rate ?? '0');
    const entries: CommissionEntry[] = mine.map((x, i) => ({ key: String(i), customer_id: x.customer_id, item_id: x.item_id, item_category_code: x.item_category_code, qty: x.qty, sales: x.sales, cost: x.cost }));
    const res = computeCommission(core, entries, { target: tgt.get(s.id) ?? null, carry_in: carryIn });
    const warnings = [...res.warnings];
    if (!sch && d(s.commission_rate).isZero()) warnings.push('ยังไม่ได้เลือกแบบค่าคอมฯ และอัตราค่าคอมฯ เป็น 0 — กำหนดที่ รายละเอียดพนักงานขาย');
    if (sch && sch.status !== 'A') warnings.push(`แบบค่าคอมฯ ${sch.code} เลิกใช้แล้ว`);
    people.push({
      salesperson_id: s.id, code: s.code, name: s.name, kind: s.salesperson_kind, employee_id: s.employee_id, supplier_id: s.supplier_id,
      scheme: sch ? { id: sch.id, code: sch.code, name: sch.name, basis: sch.basis, measure: sch.measure, rate: sch.rate, tier_mode: sch.tier_mode, tier_unit: sch.tier_unit, tiers: sch.tiers.map((t) => ({ from_value: t.from_value, rate: t.rate })) }
        : { id: null, code: null, name: `อัตรา ${d(s.commission_rate).toString()}% ของยอดขาย`, basis: 'C', measure: 'S', rate: d(s.commission_rate).toString(), tier_mode: 'N', tier_unit: 'A', tiers: [] },
      target_amount: tgt.has(s.id) ? d(tgt.get(s.id)).toFixed(2) : null,
      sales_total: sum(mine.map((x) => x.sales)).toFixed(2), base_total: res.base_total, tier_rate: res.tier_rate, tier_label: res.tier_label,
      commission: res.commission, carry_in: res.carry_in, accrued: res.accrued, carry_out: res.carry_out, warnings,
      lines: mine.map((x, i) => ({ ...x, base: res.lines[i]!.base, rate: res.lines[i]!.rate, rate_source: res.lines[i]!.rate_source, commission: res.lines[i]!.commission })),
    });
  }
  return { date_from: q.date_from, date_to: q.date_to, earlier_from: from < q.date_from ? from : null, people, total: sum(people.map((p) => p.accrued)).toFixed(2) };
}

/* ------------------------------------------------------------------ บัญชีและสมุด */
async function roleAccounts(db: Db, companyId: string) {
  const r = await db.selectFrom('gl_default_account').select(['role', 'account_id']).where('company_id', '=', companyId).where('role', 'in', ['COMMISSION_EXPENSE', 'COMMISSION_PAYABLE']).where('deleted_at', 'is', null).execute();
  const m = new Map(r.map((x) => [x.role, x.account_id]));
  // บริษัทเดิมที่ยังไม่ได้กำหนด: เสนอบัญชีจากชื่อในผังบัญชี (ผู้ใช้เปลี่ยนได้ก่อนบันทึก)
  const guess = async (names: string[]) => (await db.selectFrom('gl_account').select('id').where('company_id', '=', companyId).where('deleted_at', 'is', null).where('status', '=', 'A').where('is_control', '=', false)
    .where('name_th', 'in', names).orderBy('account_no').executeTakeFirst())?.id ?? null;
  return {
    expense: m.get('COMMISSION_EXPENSE') ?? (await guess(['ค่านายหน้า', 'ค่าคอมมิชชั่น', 'ค่าคอมมิชชั่นพนักงานขาย'])),
    payable: m.get('COMMISSION_PAYABLE') ?? (await guess(['ค่านายหน้าค้างจ่าย', 'ค่าคอมมิชชั่นค้างจ่าย'])),
    expense_set: m.has('COMMISSION_EXPENSE'), payable_set: m.has('COMMISSION_PAYABLE'),
  };
}
async function commissionBook(db: Db, companyId: string) {
  const r = await db.selectFrom('gl_journal_route').select('journal_book_id').where('company_id', '=', companyId).where('txn_kind', '=', 'COMMISSION').where('deleted_at', 'is', null).executeTakeFirst();
  const b = r?.journal_book_id ?? (await db.selectFrom('gl_journal_book').select('id').where('company_id', '=', companyId).where('code', '=', '00').where('deleted_at', 'is', null).executeTakeFirst())?.id
    ?? (await db.selectFrom('gl_journal_book').select('id').where('company_id', '=', companyId).where('deleted_at', 'is', null).orderBy('code').executeTakeFirst())?.id;
  if (!b) throw badRequest('ไม่พบสมุดรายวันสำหรับตั้งค้างจ่ายค่าคอมฯ — สร้างสมุดรายวันทั่วไป (00) ก่อน หรือกำหนดที่ เริ่มระบบ › การเชื่อมต่อบัญชี › สมุดรายวัน');
  return b;
}
async function nextRunNo(tx: Db, companyId: string, date: string) {
  const co = await tx.selectFrom('sys_company').select('year_system').where('id', '=', companyId).executeTakeFirstOrThrow();
  const prefix = commissionRunPrefix(date, co.year_system ?? 'B');
  const max = (await sql<{ v: string | null }>`SELECT max(v) AS v FROM (SELECT doc_no AS v FROM doc_commission_run WHERE company_id = ${companyId} AND deleted_at IS NULL AND doc_no LIKE ${prefix + '%'}
      UNION ALL SELECT voucher_no FROM gl_journal WHERE company_id = ${companyId} AND voucher_no LIKE ${prefix + '%'} AND deleted_at IS NULL) x WHERE length(v) = ${prefix.length + 4}`.execute(tx)).rows[0]?.v;
  return prefix + String((max ? Number(max.slice(-4)) || 0 : 0) + 1).padStart(4, '0');
}

/* ------------------------------------------------------------------ ค้างจ่าย */
/** ค่าคอมฯ ค้างจ่ายต่อพนักงานขาย ณ วันที่ = ตั้งค้างจ่าย (รอบที่ยังใช้งาน) − จ่ายผ่านรอบเงินเดือน (Buddy + ใบสำคัญเงินเดือนจาก WTS-HR) − จ่ายด้วยใบสำคัญจ่ายของผู้จำหน่ายที่ผูกไว้ (คำนวณสด) */
export async function outstanding(db: Db, companyId: string, asOf: string, opt: { excludePayRunId?: string; excludeJournalId?: string } = {}) {
  const rows = (await sql<{ id: string; code: string; name: string; salesperson_kind: string; employee_id: string | null; supplier_id: string | null; hr_employee_code: string | null; accrued: string; paid_payroll: string; paid_voucher: string }>`
    SELECT s.id, s.code, s.name, s.salesperson_kind, s.employee_id, s.supplier_id, s.hr_employee_code,
      coalesce((SELECT sum(rp.accrued) FROM doc_commission_run_person rp JOIN doc_commission_run r ON r.id = rp.run_id
                 WHERE rp.salesperson_id = s.id AND rp.deleted_at IS NULL AND r.deleted_at IS NULL AND r.status = 'N' AND r.accrual_date <= ${asOf}), 0) AS accrued,
      coalesce((SELECT sum(pl.amount) FROM pay_run_line pl JOIN pay_run pr ON pr.id = pl.run_id
                 WHERE pl.salesperson_id = s.id AND pl.source = 'COMMISSION' AND pl.deleted_at IS NULL AND pr.deleted_at IS NULL AND pr.status <> 'C' AND pr.pay_date <= ${asOf}
                   AND pr.id <> ${opt.excludePayRunId ?? NIL}), 0)
      + coalesce((SELECT sum(jc.amount) FROM gl_journal_commission jc JOIN gl_journal j ON j.id = jc.journal_id
                 WHERE jc.salesperson_id = s.id AND jc.deleted_at IS NULL AND j.deleted_at IS NULL AND j.doc_status <> 'C' AND j.voucher_date <= ${asOf}
                   AND j.id <> ${opt.excludeJournalId ?? NIL}), 0) AS paid_payroll,
      coalesce((SELECT sum(jl.debit - jl.credit) FROM gl_journal_line jl JOIN gl_journal j ON j.id = jl.journal_id JOIN doc_header h ON h.id = j.source_header_id
                 WHERE s.supplier_id IS NOT NULL AND h.supplier_id = s.supplier_id AND h.doc_status <> 'C' AND h.deleted_at IS NULL AND j.deleted_at IS NULL AND j.doc_status <> 'C' AND jl.deleted_at IS NULL
                   AND j.voucher_date <= ${asOf}
                   AND jl.account_id IN (SELECT DISTINCT r.payable_account_id FROM doc_commission_run r WHERE r.company_id = ${companyId} AND r.status = 'N' AND r.deleted_at IS NULL)), 0) AS paid_voucher
      FROM md_salesperson s WHERE s.company_id = ${companyId} AND s.deleted_at IS NULL ORDER BY s.code`.execute(db)).rows;
  return rows.map((r) => ({ ...r, accrued: d(r.accrued).toFixed(2), paid_payroll: d(r.paid_payroll).toFixed(2), paid_voucher: d(r.paid_voucher).toFixed(2), outstanding: d(r.accrued).minus(d(r.paid_payroll)).minus(d(r.paid_voucher)).toFixed(2) }))
    .filter((r) => !d(r.accrued).isZero() || !d(r.paid_payroll).isZero() || !d(r.paid_voucher).isZero());
}

/** รอบเงินเดือน: ค่าคอมฯ ค้างจ่ายของพนักงาน (พนักงานขายประเภทพนักงานที่ผูกไว้) ณ วันที่สิ้นงวด — ไม่นับรอบเงินเดือนนี้เอง */
export async function commissionForEmployee(db: Db, companyId: string, employeeId: string, asOf: string, payRunId: string) {
  const s = await db.selectFrom('md_salesperson').select(['id', 'code', 'name', 'salesperson_kind']).where('company_id', '=', companyId).where('employee_id', '=', employeeId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!s || s.salesperson_kind !== 'E') return null;
  const o = (await outstanding(db, companyId, asOf, { excludePayRunId: payRunId })).find((x) => x.id === s.id);
  if (!o || d(o.outstanding).lte(0)) return null;
  return { salesperson_id: s.id, code: s.code, amount: o.outstanding };
}

/* ------------------------------------------------------------------ WTS-HR (HANDOFF 254 ระยะ 2) */
/** บัญชีค่าคอมฯ ค้างจ่ายของบริษัท: ที่กำหนดไว้ (COMMISSION_PAYABLE) + ที่รอบค่าคอมฯ ที่ยังใช้งานใช้ */
async function payableAccounts(db: Db, companyId: string) {
  const r = await sql<{ id: string }>`SELECT account_id AS id FROM gl_default_account WHERE company_id = ${companyId} AND role = 'COMMISSION_PAYABLE' AND deleted_at IS NULL
      UNION SELECT DISTINCT payable_account_id FROM doc_commission_run WHERE company_id = ${companyId} AND status = 'N' AND deleted_at IS NULL AND payable_account_id IS NOT NULL`.execute(db);
  return r.rows.map((x) => x.id);
}
export const hrCommissionBody = z.array(z.object({ hr_employee_code: z.string().trim().toUpperCase().min(1).max(20), amount: numStr })).max(1000);
export type HrCommissionInput = z.infer<typeof hrCommissionBody>;

/**
 * ใบสำคัญเงินเดือนจาก WTS-HR: ค่าคอมฯ ค้างจ่ายที่จ่ายในใบสำคัญนี้ (แทนของเดิมทั้งชุด — ส่งรุ่นใหม่ = แทน)
 * ตรวจ: รหัสพนักงานผูกพนักงานขายประเภทพนักงานแล้ว · ไม่เกินยอดค้างจ่าย ณ วันที่ใบสำคัญ · รวมเท่ากับยอดเดบิตสุทธิบัญชีค่าคอมฯ ค้างจ่ายในใบสำคัญ
 */
export async function saveJournalCommission(db: Db, a: Ctx, journalId: string, items: HrCommissionInput) {
  const j = await db.selectFrom('gl_journal').select(['id', 'voucher_no', 'voucher_date']).where('id', '=', journalId).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
  const asOf = iso(j.voucher_date)!;
  await db.updateTable('gl_journal_commission').set(gone(a)).where('journal_id', '=', journalId).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
  if (!items.length) return;
  const seen = new Set<string>();
  const out = await outstanding(db, a.companyId, asOf, { excludeJournalId: journalId });
  const rows: { salesperson_id: string; amount: string }[] = [];
  for (const it of items) {
    if (seen.has(it.hr_employee_code)) throw badRequest(`ค่าคอมฯ ของรหัสพนักงาน ${it.hr_employee_code} ส่งมาซ้ำ — รวมเป็นบรรทัดเดียว`);
    seen.add(it.hr_employee_code);
    const amt = d(it.amount);
    if (!amt.isFinite() || amt.lte(0)) throw badRequest(`ค่าคอมฯ ของรหัสพนักงาน ${it.hr_employee_code} ต้องมากกว่า 0`);
    const s = await db.selectFrom('md_salesperson').select(['id', 'code', 'salesperson_kind']).where('company_id', '=', a.companyId).where('hr_employee_code', '=', it.hr_employee_code).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s || s.salesperson_kind !== 'E') throw badRequest(`รหัสพนักงาน ${it.hr_employee_code} ยังไม่ได้ผูกกับพนักงานขายใน Buddy — เปิด Buddy › ขาย › พนักงานขาย แล้วใส่ "รหัสพนักงานใน WTS-HR" ก่อน`);
    const o = out.find((x) => x.id === s.id);
    const left = d(o?.outstanding ?? 0);
    if (amt.gt(left)) throw badRequest(`ค่าคอมฯ ของ ${s.code} (รหัสพนักงาน ${it.hr_employee_code}) ${amt.toFixed(2)} เกินยอดค้างจ่ายใน Buddy ณ ${formatDate(asOf)} ซึ่งเหลือ ${left.toFixed(2)} — ดึงค่าคอมฯ จาก Buddy ใหม่แล้วส่งอีกครั้ง`);
    rows.push({ salesperson_id: s.id, amount: round2(amt).toFixed(2) });
  }
  const acc = await payableAccounts(db, a.companyId);
  const net = acc.length ? (await sql<{ v: string }>`SELECT coalesce(sum(debit - credit), 0) AS v FROM gl_journal_line WHERE journal_id = ${journalId} AND deleted_at IS NULL
      AND account_id IN (${sql.join(acc)})`.execute(db)).rows[0]!.v : '0';
  const total = sum(rows.map((r) => r.amount));
  if (!d(net).eq(total)) throw badRequest(`ค่าคอมฯ ที่ส่งมารวม ${total.toFixed(2)} ไม่เท่ากับยอดเดบิตบัญชีค่าคอมมิชชั่นค้างจ่ายในใบสำคัญ ${d(net).toFixed(2)} — ใน WTS-HR ให้รายการค่าคอมมิชชั่นลงบัญชีค่าคอมมิชชั่นค้างจ่าย แล้วส่งใหม่`);
  for (const r of rows) await db.insertInto('gl_journal_commission').values({ company_id: a.companyId, journal_id: journalId, salesperson_id: r.salesperson_id, amount: r.amount, created_by: a.userId }).execute();
}

/** เอกสารขาย/รับชำระที่รอบค่าคอมฯ (ยังใช้งาน) นับอยู่ — แก้/ยกเลิก/ลบไม่ได้ */
export async function commissionUse(db: Db, headerId: string) {
  return (await sql<{ doc_no: string }>`SELECT r.doc_no FROM ${ACTIVE_CL} WHERE (cl.header_id = ${headerId} OR cl.payment_header_id = ${headerId}) AND cl.deleted_at IS NULL LIMIT 1`.execute(db)).rows[0] ?? null;
}
export const commissionUseMessage = (docNo: string, runNo: string, act = 'แก้ไข') => `${act} ${docNo} ไม่ได้ — รอบค่าคอมมิชชั่น ${runNo} คิดค่าคอมฯ จากเอกสารนี้แล้ว ต้องยกเลิกรอบ ${runNo} ก่อน (ขาย › คำนวณค่าคอมมิชชั่น)`;

/* ------------------------------------------------------------------ routes */
const runBody = z.object({
  date_from: isoDate, date_to: isoDate, accrual_date: isoDate, expense_account_id: uuid, payable_account_id: uuid, note: optStr(200),
  salesperson_ids: z.array(uuid).max(1000).nullable().optional(), earlier: z.boolean().optional(),
  /** ยอดรวมที่ผู้ใช้เห็นบนหน้าจอ — ยอดคำนวณใหม่ไม่ตรง (มีเอกสารเปลี่ยนระหว่างนั้น) = ให้กดคำนวณใหม่ก่อนบันทึก */
  expected_total: numStr.optional(),
});
const reasonBody = z.object({ reason: z.string().trim().min(1, 'ป้อนเหตุผล').max(200) });

async function runDetail(db: Db, a: Ctx, id: string) {
  const r = await db.selectFrom('doc_commission_run as r').leftJoin('gl_journal as j', 'j.id', 'r.journal_id').leftJoin('gl_account as e', 'e.id', 'r.expense_account_id').leftJoin('gl_account as p', 'p.id', 'r.payable_account_id')
    .select(['r.id', 'r.doc_no', 'r.date_from', 'r.date_to', 'r.accrual_date', 'r.status', 'r.journal_id', 'r.salesperson_count', 'r.total_commission', 'r.note', 'r.cancel_reason', 'r.created_at',
      'j.voucher_no', 'j.doc_status as journal_status', 'e.account_no as expense_account_no', 'e.name_th as expense_account_name', 'p.account_no as payable_account_no', 'p.name_th as payable_account_name'])
    .where('r.id', '=', id).where('r.company_id', '=', a.companyId).where('r.deleted_at', 'is', null).executeTakeFirst();
  if (!r) throw notFound('รอบค่าคอมมิชชั่น');
  const people = await db.selectFrom('doc_commission_run_person as rp').innerJoin('md_salesperson as s', 's.id', 'rp.salesperson_id')
    .select(['rp.id', 'rp.salesperson_id', 's.code', 's.name', 's.salesperson_kind as kind', 'rp.scheme', 'rp.target_amount', 'rp.base_total', 'rp.tier_rate', 'rp.commission', 'rp.carry_in', 'rp.accrued', 'rp.carry_out'])
    .where('rp.run_id', '=', id).where('rp.company_id', '=', a.companyId).where('rp.deleted_at', 'is', null).orderBy('s.code').execute();
  const lines = await sql<Record<string, string | null>>`SELECT cl.run_person_id, cl.source_kind, cl.header_id, h.doc_no, h.doc_class, cl.payment_header_id, p.doc_no AS payment_no, cl.event_date, c.code AS customer_code,
        i.code AS item_code, coalesce(l.description, i.name_th) AS item_name, cl.share, cl.qty, cl.sales_amount AS sales, cl.cost_amount AS cost, cl.base_amount AS base, cl.rate, cl.rate_source, cl.commission
      FROM doc_commission_line cl JOIN doc_header h ON h.id = cl.header_id JOIN doc_line l ON l.id = cl.doc_line_id LEFT JOIN doc_header p ON p.id = cl.payment_header_id
      LEFT JOIN md_customer c ON c.id = cl.customer_id LEFT JOIN md_item i ON i.id = cl.item_id
     WHERE cl.run_id = ${id} AND cl.company_id = ${a.companyId} AND cl.deleted_at IS NULL ORDER BY cl.event_date, h.doc_no, l.line_no`.execute(db);
  return { ...r, date_from: iso(r.date_from), date_to: iso(r.date_to), accrual_date: iso(r.accrual_date),
    people: people.map((p) => ({ ...p, tier_label: (p.scheme as { tier_label?: string } | null)?.tier_label ?? null, lines: lines.rows.filter((l) => l.run_person_id === p.id).map((l) => ({ ...l, event_date: iso(l.event_date) })) })) };
}

export function commissionRoutes(app: FastifyInstance, db: Db) {
  // ----- แบบค่าคอมฯ
  app.get('/api/v1/commission/schemes', async (req) => {
    const a = requireCompany(req);
    const s = await loadSchemes(db, a.companyId);
    const used = await sql<{ id: string; n: number }>`SELECT commission_scheme_id AS id, count(*)::int AS n FROM md_salesperson WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND commission_scheme_id IS NOT NULL GROUP BY 1`.execute(db);
    const n = new Map(used.rows.map((x) => [x.id, x.n]));
    return s.map((x) => ({ ...x, salesperson_count: n.get(x.id) ?? 0 }));
  });
  app.get('/api/v1/commission/schemes/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const s = (await loadSchemes(db, a.companyId, [id]))[0];
    if (!s) throw notFound('แบบค่าคอมมิชชั่น');
    const users = await db.selectFrom('md_salesperson').select(['id', 'code', 'name']).where('company_id', '=', a.companyId).where('commission_scheme_id', '=', id).where('deleted_at', 'is', null).orderBy('code').execute();
    return { ...s, salespersons: users };
  });
  async function saveScheme(a: Ctx, id: string | null, b: z.infer<typeof schemeBody>) {
    const errs = checkScheme({ ...b, tiers: b.tiers, overrides: b.overrides });
    if (errs.length) throw badRequest(errs[0]!, errs.map((m) => ({ message: m })));
    const dup = await db.selectFrom('md_commission_scheme').select('id').where('company_id', '=', a.companyId).where('code', '=', b.code).where('deleted_at', 'is', null).executeTakeFirst();
    if (dup && dup.id !== id) throw conflict(`รหัสแบบค่าคอมฯ ${b.code} มีอยู่แล้ว`);
    await checkOwned(db, a.companyId, b.overrides.flatMap((o, i) => [{ table: 'md_customer' as const, id: o.customer_id, field: 'customer_id', line: i + 1 }, { table: 'md_item' as const, id: o.item_id, field: 'item_id', line: i + 1 }]));
    return db.transaction().execute(async (tx) => {
      const head = { code: b.code, name: b.name, basis: b.basis, measure: b.measure, rate: d(b.rate).toString(), tier_mode: b.tier_mode, tier_unit: b.tier_unit, remark: b.remark, status: b.status };
      let sid = id;
      let before: unknown = null;
      if (id) {
        before = (await loadSchemes(tx, a.companyId, [id]))[0];
        if (!before) throw notFound('แบบค่าคอมมิชชั่น');
        await tx.updateTable('md_commission_scheme').set({ ...head, updated_by: a.userId }).where('id', '=', id).where('company_id', '=', a.companyId).execute();
        await tx.updateTable('md_commission_tier').set(gone(a)).where('scheme_id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
        await tx.updateTable('md_commission_rate').set(gone(a)).where('scheme_id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      } else sid = (await tx.insertInto('md_commission_scheme').values({ ...head, company_id: a.companyId, created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
      if (b.tier_mode !== 'N') for (const [i, t] of b.tiers.entries())
        await tx.insertInto('md_commission_tier').values({ company_id: a.companyId, scheme_id: sid!, line_no: i + 1, from_value: d(t.from_value).toString(), rate: d(t.rate).toString(), created_by: a.userId }).execute();
      for (const [i, o] of b.overrides.entries())
        await tx.insertInto('md_commission_rate').values({ company_id: a.companyId, scheme_id: sid!, line_no: i + 1, customer_id: o.customer_id || null, item_id: o.item_id || null, item_category_code: o.item_id ? null : o.item_category_code, rate: d(o.rate).toString(), remark: o.remark, created_by: a.userId }).execute();
      await logActivity(tx, a, { module: 'SO', action: id ? 'EDIT' : 'ADD', docNo: b.code, table: 'md_commission_scheme', rowId: sid, detail: id ? { before } : undefined });
      return { id: sid };
    });
  }
  app.post('/api/v1/commission/schemes', async (req) => saveScheme(requireCompany(req), null, parse(schemeBody, req.body)));
  app.put('/api/v1/commission/schemes/:id', async (req) => saveScheme(requireCompany(req), parse(z.object({ id: uuid }), req.params).id, parse(schemeBody, req.body)));
  app.delete('/api/v1/commission/schemes/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const s = (await loadSchemes(db, a.companyId, [id]))[0];
    if (!s) throw notFound('แบบค่าคอมมิชชั่น');
    const u = await db.selectFrom('md_salesperson').select('code').where('company_id', '=', a.companyId).where('commission_scheme_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (u) throw badRequest(`แบบ ${s.code} ใช้อยู่กับพนักงานขาย ${u.code} — เปลี่ยนแบบของพนักงานขายก่อน หรือเปลี่ยนสถานะเป็นเลิกใช้แทน`);
    await db.transaction().execute(async (tx) => {
      for (const t of ['md_commission_tier', 'md_commission_rate'] as const) await tx.updateTable(t).set(gone(a)).where('scheme_id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      await tx.updateTable('md_commission_scheme').set(gone(a)).where('id', '=', id).where('company_id', '=', a.companyId).execute();
      await logActivity(tx, a, { module: 'SO', action: 'DELETE', docNo: s.code, table: 'md_commission_scheme', rowId: id, detail: { before: s } });
    });
    return { ok: true };
  });

  // ----- คำนวณ (ดูก่อน)
  app.get('/api/v1/commission/setup', async (req) => {
    const a = requireCompany(req);
    const acc = await roleAccounts(db, a.companyId);
    const last = await db.selectFrom('doc_commission_run').select(['date_to']).where('company_id', '=', a.companyId).where('status', '=', 'N').where('deleted_at', 'is', null).orderBy('date_to', 'desc').executeTakeFirst();
    const accs = await db.selectFrom('gl_account').select(['id', 'account_no', 'name_th']).where('company_id', '=', a.companyId).where('id', 'in', [acc.expense ?? NIL, acc.payable ?? NIL]).execute();
    const pick = (id: string | null) => (id ? accs.find((x) => x.id === id) ?? null : null);
    return { expense_account: pick(acc.expense), payable_account: pick(acc.payable), expense_set: acc.expense_set, payable_set: acc.payable_set, last_date_to: iso(last?.date_to) };
  });
  app.get('/api/v1/commission/preview', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ date_from: isoDate, date_to: isoDate, salesperson_ids: z.string().max(40000).optional().transform((v) => (v ? v.split(',').filter(Boolean) : null)).pipe(z.array(uuid).nullable()) }), req.query);
    return calculate(db, a.companyId, b);
  });

  // ----- รอบค่าคอมฯ
  app.get('/api/v1/commission/runs', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }), req.query);
    let s = db.selectFrom('doc_commission_run as r').leftJoin('gl_journal as j', 'j.id', 'r.journal_id')
      .select(['r.id', 'r.doc_no', 'r.date_from', 'r.date_to', 'r.accrual_date', 'r.status', 'r.salesperson_count', 'r.total_commission', 'r.note', 'j.voucher_no'])
      .where('r.company_id', '=', a.companyId).where('r.deleted_at', 'is', null);
    if (q.year) s = s.where('r.date_to', '>=', `${q.year}-01-01`).where('r.date_to', '<=', `${q.year}-12-31`);
    return (await s.orderBy('r.date_to', 'desc').orderBy('r.doc_no', 'desc').execute()).map((r) => ({ ...r, date_from: iso(r.date_from), date_to: iso(r.date_to), accrual_date: iso(r.accrual_date) }));
  });
  app.get('/api/v1/commission/runs/:id', async (req) => runDetail(db, requireCompany(req), parse(z.object({ id: uuid }), req.params).id));
  app.post('/api/v1/commission/runs', async (req) => {
    const a = requireCompany(req);
    const b = parse(runBody, req.body);
    if (b.accrual_date < b.date_from) throw badRequest('วันที่ใบสำคัญตั้งค้างจ่ายต้องไม่ก่อนวันเริ่มงวด', [{ field: 'accrual_date', message: 'เลือกวันที่ในงวดหรือหลังงวด' }]);
    if (b.expense_account_id === b.payable_account_id) throw badRequest('บัญชีค่าคอมมิชชั่นและบัญชีค้างจ่ายต้องเป็นคนละบัญชี');
    await checkOwned(db, a.companyId, [{ table: 'gl_account', id: b.expense_account_id, field: 'expense_account_id' }, { table: 'gl_account', id: b.payable_account_id, field: 'payable_account_id' }]);
    const branch = await branchOf(db, a);
    return db.transaction().execute(async (tx) => {
      // ทีละรอบต่อบริษัท — สองคนกดบันทึกพร้อมกันไม่คิดรายการเดียวกันซ้ำ
      await sql`SELECT id FROM sys_company WHERE id = ${a.companyId} FOR UPDATE`.execute(tx);
      const calc = await calculate(tx, a.companyId, b);
      const people = calc.people.filter((p) => p.lines.length || !d(p.carry_in).isZero());
      if (!people.some((p) => p.lines.length)) throw badRequest('ไม่มีรายการขาย/รับชำระที่ยังไม่ได้คิดค่าคอมฯ ในงวดนี้');
      const total = sum(people.map((p) => p.accrued));
      if (b.expected_total !== undefined && !total.eq(d(b.expected_total))) throw conflict(`ยอดค่าคอมฯ เปลี่ยนเป็น ${total.toFixed(2)} (มีเอกสารเปลี่ยนระหว่างนั้น) — กดคำนวณใหม่แล้วตรวจอีกครั้งก่อนบันทึก`);
      const no = await nextRunNo(tx, a.companyId, b.accrual_date);
      const desc = `ตั้งค้างจ่ายค่าคอมมิชชั่น ${no} งวด ${b.date_from} ถึง ${b.date_to}`;
      let jid: string | null = null;
      if (total.gt(0)) {
        const cr = people.filter((p) => d(p.accrued).gt(0)).map((p) => ({ account_id: b.payable_account_id, debit: '0', credit: p.accrued, description: `ค่าคอมฯ ค้างจ่าย ${p.code} ${p.name}`.slice(0, 200) }));
        jid = (await createJournal(tx, { companyId: a.companyId, userId: a.userId, branchId: branch }, {
          journal_book_id: await commissionBook(tx, a.companyId), voucher_no: no, voucher_date: b.accrual_date, description: desc, reference: no, branch_id: branch,
          lines: [{ account_id: b.expense_account_id, debit: total.toFixed(2), credit: '0', description: desc.slice(0, 200) }, ...cr] as never,
        }, '4', { sourceModule: 'COM' })).id;
      }
      const run = await tx.insertInto('doc_commission_run').values({ company_id: a.companyId, doc_no: no, date_from: b.date_from, date_to: b.date_to, accrual_date: b.accrual_date, status: 'N', journal_id: jid,
        expense_account_id: b.expense_account_id, payable_account_id: b.payable_account_id, salesperson_count: people.length, total_commission: total.toFixed(2), note: b.note, created_by: a.userId, updated_by: a.userId })
        .returning('id').executeTakeFirstOrThrow();
      for (const p of people) {
        const rp = await tx.insertInto('doc_commission_run_person').values({ company_id: a.companyId, run_id: run.id, salesperson_id: p.salesperson_id, scheme: jsonb({ ...p.scheme, tier_label: p.tier_label }), target_amount: p.target_amount,
          base_total: p.base_total, tier_rate: p.tier_rate, commission: p.commission, carry_in: p.carry_in, accrued: p.accrued, carry_out: p.carry_out, created_by: a.userId }).returning('id').executeTakeFirstOrThrow();
        for (const l of p.lines)
          await tx.insertInto('doc_commission_line').values({ company_id: a.companyId, run_id: run.id, run_person_id: rp.id, salesperson_id: p.salesperson_id, source_kind: l.source_kind, header_id: l.header_id, doc_line_id: l.doc_line_id,
            settlement_id: l.settlement_id, payment_header_id: l.payment_header_id, event_date: l.event_date, customer_id: l.customer_id, item_id: l.item_id, share: l.share, qty: d(l.qty).toFixed(4),
            sales_amount: d(l.sales).toFixed(2), cost_amount: d(l.cost).toFixed(2), base_amount: l.base, rate: l.rate, rate_source: l.rate_source.slice(0, 60), commission: l.commission, created_by: a.userId }).execute();
      }
      // ยังไม่ได้กำหนดบัญชีค่าคอมฯ ที่การเชื่อมต่อบัญชี → จำบัญชีที่เลือกครั้งแรกไว้เป็นค่าเริ่มต้น (บันทึกการทำงาน)
      for (const [role, acc] of [['COMMISSION_EXPENSE', b.expense_account_id], ['COMMISSION_PAYABLE', b.payable_account_id]] as const) {
        const has = await tx.selectFrom('gl_default_account').select('id').where('company_id', '=', a.companyId).where('role', '=', role).where('deleted_at', 'is', null).executeTakeFirst();
        if (!has) {
          await tx.insertInto('gl_default_account').values({ company_id: a.companyId, role, account_id: acc }).execute();
          await logActivity(tx, a, { module: 'GL', action: 'EDIT', table: 'gl_default_account', detail: { role, account_id: acc, source: 'COMMISSION' } });
        }
      }
      await logActivity(tx, a, { module: 'SO', action: 'ADD', docNo: no, table: 'doc_commission_run', rowId: run.id, detail: { date_from: b.date_from, date_to: b.date_to, total: total.toFixed(2), salespersons: people.length, journal_id: jid } });
      return { id: run.id, doc_no: no, journal_id: jid, total: total.toFixed(2) };
    });
  });
  app.post('/api/v1/commission/runs/:id/cancel', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(reasonBody, req.body);
    return db.transaction().execute(async (tx) => {
      await sql`SELECT id FROM sys_company WHERE id = ${a.companyId} FOR UPDATE`.execute(tx);
      const r = await tx.selectFrom('doc_commission_run').select(['doc_no', 'status', 'journal_id', 'date_to', 'created_at', 'accrual_date']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!r) throw notFound('รอบค่าคอมมิชชั่น');
      if (r.status === 'C') throw badRequest('รอบนี้ถูกยกเลิกแล้ว');
      // ยอดติดลบยกไปรอบหลัง: ต้องยกเลิกรอบที่ทำหลังรอบนี้ก่อน
      const later = await sql<{ doc_no: string }>`SELECT r2.doc_no FROM doc_commission_run r2 WHERE r2.company_id = ${a.companyId} AND r2.id <> ${id} AND r2.status = 'N' AND r2.deleted_at IS NULL
         AND (r2.date_to > ${iso(r.date_to)} OR (r2.date_to = ${iso(r.date_to)} AND r2.created_at > ${r.created_at}))
         AND EXISTS (SELECT 1 FROM doc_commission_run_person a2 JOIN doc_commission_run_person a1 ON a1.salesperson_id = a2.salesperson_id AND a1.run_id = ${id} AND a1.deleted_at IS NULL WHERE a2.run_id = r2.id AND a2.deleted_at IS NULL)
         ORDER BY r2.date_to DESC LIMIT 1`.execute(tx);
      if (later.rows[0]) throw badRequest(`ยกเลิก ${r.doc_no} ไม่ได้ — ต้องยกเลิกรอบ ${later.rows[0].doc_no} ที่ทำหลังรอบนี้ก่อน`);
      // จ่ายไปแล้ว: ยอดค้างจ่ายหลังยกเลิกต้องไม่ติดลบ
      const mine = await tx.selectFrom('doc_commission_run_person as rp').innerJoin('md_salesperson as s', 's.id', 'rp.salesperson_id').select(['rp.salesperson_id', 'rp.accrued', 's.code'])
        .where('rp.run_id', '=', id).where('rp.deleted_at', 'is', null).orderBy('s.code').execute();
      const outs = new Map((await outstanding(tx, a.companyId, '9999-12-31')).map((o) => [o.id, o.outstanding]));
      const paid = mine.find((p) => d(outs.get(p.salesperson_id) ?? 0).minus(d(p.accrued)).lt(0));
      if (paid) throw badRequest(`ยกเลิก ${r.doc_no} ไม่ได้ — จ่ายค่าคอมฯ ของ ${paid.code} ไปแล้ว (รอบเงินเดือน/ใบสำคัญเงินเดือนจาก WTS-HR/ใบสำคัญจ่าย) ต้องยกเลิกการจ่ายนั้นก่อน`);
      await voidJournal(tx, a, r.journal_id, `ยกเลิกรอบค่าคอมมิชชั่น ${r.doc_no}: ${b.reason}`);
      await tx.updateTable('doc_commission_run').set({ status: 'C', cancel_reason: b.reason, updated_by: a.userId }).where('id', '=', id).execute();
      await logActivity(tx, a, { module: 'SO', action: 'CANCEL', docNo: r.doc_no, table: 'doc_commission_run', rowId: id, detail: { reason: b.reason } });
      return { ok: true };
    });
  });
  app.delete('/api/v1/commission/runs/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ reason: z.string().trim().max(200).optional() }), req.body ?? {});
    return db.transaction().execute(async (tx) => {
      const r = await tx.selectFrom('doc_commission_run').select(['doc_no', 'status', 'journal_id', 'total_commission']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!r) throw notFound('รอบค่าคอมมิชชั่น');
      if (r.status !== 'C') throw badRequest(`ยกเลิกรอบ ${r.doc_no} ก่อนจึงลบได้`);
      if (r.journal_id) {
        await tx.updateTable('gl_journal_line').set(gone(a)).where('journal_id', '=', r.journal_id).where('deleted_at', 'is', null).execute();
        await tx.updateTable('gl_journal').set(gone(a)).where('id', '=', r.journal_id).execute();
      }
      for (const t of ['doc_commission_line', 'doc_commission_run_person'] as const) await tx.updateTable(t).set(gone(a)).where('run_id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      await tx.updateTable('doc_commission_run').set(gone(a)).where('id', '=', id).execute();
      await logActivity(tx, a, { module: 'SO', action: 'DELETE', docNo: r.doc_no, table: 'doc_commission_run', rowId: id, detail: { reason: b.reason, total: r.total_commission, journal_id: r.journal_id } });
      return { ok: true, doc_no: r.doc_no };
    });
  });

  // ----- WTS-HR: ค่าคอมฯ ค้างจ่ายของพนักงานขายที่ผูกรหัสพนักงาน WTS-HR (HANDOFF 254 ระยะ 2) — WTS-HR ดึงเข้ารอบเงินเดือน
  app.get('/api/v1/hr/commission', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ as_of: isoDate, exclude_ref: z.string().trim().max(60).optional() }), req.query);
    const ex = q.exclude_ref ? await db.selectFrom('gl_journal').select('id').where('company_id', '=', a.companyId).where('source_system', '=', 'wts-sop').where('source_ref', '=', q.exclude_ref).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const rows = (await outstanding(db, a.companyId, q.as_of, { excludeJournalId: ex?.id })).filter((r) => r.salesperson_kind === 'E' && r.hr_employee_code && d(r.outstanding).gt(0));
    const acc = (await roleAccounts(db, a.companyId)).payable;
    const pa = acc ? await db.selectFrom('gl_account').select(['account_no', 'name_th']).where('id', '=', acc).where('company_id', '=', a.companyId).executeTakeFirst() : undefined;
    return { as_of: q.as_of, payable_account_no: pa?.account_no ?? null, payable_account_name: pa?.name_th ?? null,
      rows: rows.map((r) => ({ hr_employee_code: r.hr_employee_code!, salesperson_code: r.code, name: r.name, outstanding: r.outstanding })) };
  });

  // ----- ค้างจ่าย
  app.get('/api/v1/commission/outstanding', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ as_of: isoDate.optional() }), req.query);
    const asOf = q.as_of ?? new Date().toISOString().slice(0, 10);
    const rows = await outstanding(db, a.companyId, asOf);
    // ยอดคงเหลือของบัญชีค้างจ่ายในบัญชีแยกประเภท (ตรวจเทียบ)
    const gl = await sql<{ account_no: string; name_th: string; bal: string }>`SELECT a.account_no, a.name_th, coalesce(sum(jl.credit - jl.debit), 0) AS bal
        FROM gl_account a LEFT JOIN gl_journal_line jl ON jl.account_id = a.id AND jl.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM gl_journal j WHERE j.id = jl.journal_id AND j.deleted_at IS NULL AND j.doc_status <> 'C' AND j.voucher_date <= ${asOf})
       WHERE a.company_id = ${a.companyId} AND a.id IN (SELECT DISTINCT payable_account_id FROM doc_commission_run WHERE company_id = ${a.companyId} AND status = 'N' AND deleted_at IS NULL)
       GROUP BY a.account_no, a.name_th ORDER BY 1`.execute(db);
    return { as_of: asOf, rows, total: sum(rows.map((r) => r.outstanding)).toFixed(2), gl: gl.rows };
  });
}
