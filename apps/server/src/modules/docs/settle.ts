import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { chargeDeducted, d, formatDate, SETTLE_KINDS, settlementTotals, type SettleKind } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, notFound, parse, requireCompany, type AuthContext } from '../../http.js';
import { checkOwned } from '../../owned.js';
import { previewQuery, previewSave } from './preview.js';
import { logActivity } from '../../audit.js';
import { periodFor } from '../gl/journals.js';
import { lineNoteFields, noteCols, cancelDocument, postDocument, unpostDocument, docNoFor, docNoInput } from './engine.js';
import { docTypeCharges } from '../doc-types.js';
import { checkHold, noteHold } from './hold.js';
import { checkReceivedDeposits, clearDepositLinks, depositsSchema, readDepositLinks, writeDepositLinks } from './deposits.js';
import { branchOf, checkWht, clearMoneyParts, docBranch, loadMethods, num, paymentsSchema, readMoneyParts, releaseCheques, saveBranch, whtSchema, writePayments, writeWht } from './payments.js';
import { partyNameSql } from './party-name.js';
import { sortedList, sortShape } from '../../list-sort.js';
import { listLimit } from '../../list-export.js';
import { commissionUse, commissionUseMessage } from '../commission.js';
import { keyDocScope } from '../source.js';

type Ctx = AuthContext & { companyId: string };
const uuid = z.string().uuid();
const optId = uuid.nullable().optional().transform((v) => v ?? null);
const str = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
const money = (v: ReturnType<typeof d>) => v.toDecimalPlaces(2).toFixed(2);

/** รายการที่แพลตฟอร์มออนไลน์หักก่อนโอน (ใบเสร็จ — ข้อกำหนดเจ้าของ 31/10/2569) */
const chargesSchema = z.array(z.object({
  supplier_id: z.string({ required_error: 'เลือกผู้ให้บริการ (แพลตฟอร์ม)', invalid_type_error: 'เลือกผู้ให้บริการ (แพลตฟอร์ม)' }).uuid('เลือกผู้ให้บริการ (แพลตฟอร์ม)'),
  item_id: optId, account_id: optId, description: str(200), amount: num,
  vat_type: z.enum(['0', '1', '3']).default('1'), vat_amount: num.default('0'), tax_invoice_no: str(30), tax_invoice_date: isoDate.nullable().optional().transform((v) => v ?? null),
  wht_form: z.enum(['S03', 'S53']).nullable().optional().transform((v) => v ?? null), wht_income_type: str(60), wht_rate: num.default('0'), wht_amount: num.default('0'), wht_condition: z.enum(['1', '3']).default('1'),
})).max(50).default([]);
type Charges = z.infer<typeof chargesSchema>;

export const body = z.object({
  branch_id: z.string().uuid().nullable().optional(), doc_type_id: uuid, doc_no: docNoInput, doc_date: isoDate, payment_date: isoDate.nullable().optional(),
  party_id: z.string({ required_error: 'เลือกลูกค้า/ผู้จำหน่าย', invalid_type_error: 'เลือกลูกค้า/ผู้จำหน่าย' }).uuid('เลือกลูกค้า/ผู้จำหน่าย'),
  department_id: optId, salesperson_id: optId, your_ref: str(60), remark: str(2000),
  settlements: z.array(z.object({ invoice_header_id: uuid, amount: num, vat_amount: num.nullable().optional(), ...lineNoteFields }))
    .min(1, 'เลือกบิลที่จะตัดชำระอย่างน้อย 1 ใบ (F5 เลือกบิลค้าง)').max(500),
  interest_amount: num.default('0'), cash_discount_amount: num.default('0'), wht_amount: num.default('0'), fx_amount: num.default('0'),
  /** ว่าง = ส่วนที่เหลือหลังชำระโดยวิธีอื่นเป็นเงินสด */
  cash_amount: num.nullable().optional(),
  payments: paymentsSchema,
  /** รายละเอียดภาษีหัก ณ ที่จ่าย (S-PU-C4) สำหรับทะเบียน ภ.ง.ด.3/53 และพิมพ์ 50 ทวิ — ได้ 2 ประเภทเงินได้ */
  wht: whtSchema,
  charges: chargesSchema,
  /** ใบเสร็จหักเงินมัดจำรับ (AI ไม่มี VAT) แทนเงินรับ — นับเป็นยอดชำระจริง (05/11/2569 WTS-Living) */
  deposits: depositsSchema,
});
type Body = z.infer<typeof body>;

/** บิลค้างของคู่ค้า + ยอดที่ใบนี้ตัดไว้เดิม (กรณีแก้ไข) — ยอดเป็นบวกเสมอ ใบลดหนี้แสดงเครื่องหมายลบตอนรวม */
async function openItems(db: Db, companyId: string, K: SettleKind, partyId: string, receiptId: string | null, only?: string[]) {
  const view = K.module === 'AR' ? 'v_ar_outstanding' : 'v_ap_outstanding';
  const partyCol = K.party === 'customer' ? 'customer_id' : 'supplier_id';
  const own = receiptId ? sql`(SELECT coalesce(sum(s.amount), 0) FROM doc_settlement s WHERE s.payment_header_id = ${receiptId} AND s.invoice_header_id = o.header_id AND s.deleted_at IS NULL)` : sql`0`;
  return (await sql<{ header_id: string; doc_class: string; doc_no: string; doc_date: string; due_date: string | null; amount: string; outstanding: string; own: string; vat_basis: string | null; net_amount: string; vat_amount: string; ref_no: string | null; bill_no: string | null; bill_id: string | null; is_opening: boolean;
    source_system: string | null; source_ref: string | null; your_ref: string | null; remark: string | null; branch_code: string | null }>`
    SELECT o.header_id, o.doc_class, o.doc_no, o.doc_date, o.due_date, abs(o.amount) AS amount, abs(o.outstanding) + ${own} AS outstanding, ${own} AS own,
           h.vat_basis, h.net_amount, h.vat_amount, h.ref_no, h.is_opening, bl.doc_no AS bill_no, bl.id AS bill_id,
           h.source_system, h.source_ref, h.your_ref, h.remark, (SELECT br.code FROM sys_branch br WHERE br.id = h.branch_id) AS branch_code
      FROM ${sql.table(view)} o JOIN doc_header h ON h.id = o.header_id
      LEFT JOIN LATERAL (SELECT b.id, b.doc_no FROM doc_bill_item bi JOIN doc_header b ON b.id = bi.bill_header_id
             WHERE bi.invoice_header_id = o.header_id AND bi.deleted_at IS NULL AND b.doc_status <> 'C' AND b.deleted_at IS NULL ORDER BY b.doc_date DESC LIMIT 1) bl ON true
     WHERE o.company_id = ${companyId} AND o.${sql.ref(partyCol)} = ${partyId}
       AND ${only ? sql`o.header_id = ANY(${only}::uuid[])` : sql`(o.outstanding <> 0 OR ${own} <> 0)`}
     ORDER BY o.due_date NULLS LAST, o.doc_date, o.doc_no`.execute(db)).rows;
}

type Supplier = { id: string; code: string; title: string | null; name: string; address_1: string | null; address_2: string | null; address_3: string | null; zip_code: string | null; tax_id: string | null; tax_branch_no: string | null };
/**
 * ตรวจรายการที่แพลตฟอร์มหัก: ผู้ให้บริการ/รหัสค่าใช้จ่ายของบริษัทนี้ · ภาษีซื้อต้องมีเลขที่ใบกำกับ · ภาษีหัก ณ ที่จ่ายต้องเลือกแบบและประเภทเงินได้
 * คืนยอดที่ถูกหักจากเงินโอน (ค่าบริการ + VAT ในประเทศ) และข้อมูลผู้ให้บริการสำหรับแฟ้มภาษี
 */
async function checkCharges(db: Db, companyId: string, K: SettleKind, cs: Charges) {
  if (!cs.length) return { deducted: '0', suppliers: new Map<string, Supplier>() };
  if (K.cls !== 'RE') throw badRequest('รายการที่แพลตฟอร์มหักใช้กับใบเสร็จรับเงินเท่านั้น');
  const sup = new Map<string, Supplier>((await db.selectFrom('md_supplier').select(['id', 'code', 'title', 'name', 'address_1', 'address_2', 'address_3', 'zip_code', 'tax_id', 'tax_branch_no'])
    .where('company_id', '=', companyId).where('id', 'in', [...new Set(cs.map((c) => c.supplier_id))]).where('deleted_at', 'is', null).execute()).map((x) => [x.id, x]));
  const itemIds = [...new Set(cs.flatMap((c) => (c.item_id ? [c.item_id] : [])))], accIds = [...new Set(cs.flatMap((c) => (c.account_id ? [c.account_id] : [])))];
  const items = new Set(itemIds.length ? (await db.selectFrom('md_item').select('id').where('company_id', '=', companyId).where('id', 'in', itemIds).where('deleted_at', 'is', null).execute()).map((x) => x.id) : []);
  const accs = new Set(accIds.length ? (await db.selectFrom('gl_account').select('id').where('company_id', '=', companyId).where('id', 'in', accIds).where('deleted_at', 'is', null).execute()).map((x) => x.id) : []);
  let deducted = d(0);
  cs.forEach((c, i) => {
    const at = `รายการที่แพลตฟอร์มหัก บรรทัดที่ ${i + 1}`;
    if (!sup.has(c.supplier_id)) throw badRequest(`${at}: ไม่พบผู้ให้บริการ (ผู้จำหน่าย) นี้ — เพิ่มที่ ข้อมูลหลัก › ผู้จำหน่าย`);
    if (!c.item_id && !c.account_id) throw badRequest(`${at}: เลือกรายการหัก (ตั้งที่ประเภทเอกสาร) หรือรหัสค่าใช้จ่าย`);
    if (c.account_id && !accs.has(c.account_id)) throw badRequest(`${at}: ไม่พบบัญชีของรายการหักนี้ — ตรวจที่ เริ่มระบบ › ประเภทเอกสาร`);
    if (c.item_id && !items.has(c.item_id)) throw badRequest(`${at}: ไม่พบรหัสค่าใช้จ่ายนี้`);
    if (d(c.amount).lte(0)) throw badRequest(`${at}: ป้อนจำนวนเงินที่ถูกหักมากกว่า 0`);
    if (c.vat_type === '0') c.vat_amount = '0';
    if (d(c.vat_amount).lt(0)) throw badRequest(`${at}: ภาษีมูลค่าเพิ่มต้องไม่ติดลบ`);
    if (c.vat_type === '1' && !c.tax_invoice_no) throw badRequest(`${at}: ป้อนเลขที่ใบกำกับภาษีของผู้ให้บริการ (ภาษีซื้อต้องมีใบกำกับภาษี) — ถ้าไม่มีใบกำกับให้เลือก VAT 0`);
    if (!c.wht_form || d(c.wht_amount).isZero()) { c.wht_form = null; c.wht_amount = '0'; c.wht_rate = '0'; }
    else {
      if (!c.wht_income_type) throw badRequest(`${at}: เลือกประเภทเงินได้ของภาษีหัก ณ ที่จ่าย`);
      if (d(c.wht_amount).lt(0) || d(c.wht_amount).gt(d(c.amount))) throw badRequest(`${at}: ภาษีหัก ณ ที่จ่ายต้องไม่เกินค่าบริการ`);
    }
    deducted = deducted.plus(chargeDeducted(c));
  });
  return { deducted: money(deducted), suppliers: sup };
}

/** บันทึกรายการที่แพลตฟอร์มหัก + ภาษีหัก ณ ที่จ่ายที่เราหัก (แฟ้ม ภ.ง.ด.3/53 · รวมเป็นหนังสือรับรองเดียวต่อผู้ให้บริการ/ประเภทเงินได้) */
async function writeCharges(tx: Db, a: Ctx, x: { headerId: string; docNo: string; payDate: string; departmentId: string | null; charges: Charges; suppliers: Map<string, Supplier> }) {
  if (!x.charges.length) return;
  await tx.insertInto('doc_charge').values(x.charges.map((c, i) => ({ company_id: a.companyId, header_id: x.headerId, line_no: i + 1, supplier_id: c.supplier_id, item_id: c.item_id, account_id: c.account_id, description: c.description,
    amount: money(d(c.amount)), vat_type: c.vat_type, vat_amount: money(d(c.vat_amount)), tax_invoice_no: c.tax_invoice_no, tax_invoice_date: c.tax_invoice_date,
    wht_form: c.wht_form, wht_income_type: c.wht_form ? c.wht_income_type : null, wht_rate: c.wht_rate, wht_amount: money(d(c.wht_amount)), wht_condition: c.wht_condition, created_by: a.userId }))).execute();
  const groups = new Map<string, { c: Charges[number]; paid: ReturnType<typeof d>; tax: ReturnType<typeof d> }>();
  for (const c of x.charges.filter((c) => c.wht_form)) {
    const k = [c.supplier_id, c.wht_form, c.wht_income_type, d(c.wht_rate).toString(), c.wht_condition].join('|');
    const g = groups.get(k) ?? { c, paid: d(0), tax: d(0) };
    g.paid = g.paid.plus(d(c.amount)); g.tax = g.tax.plus(d(c.wht_amount)); groups.set(k, g);
  }
  if (!groups.size) return;
  const per = await periodFor(tx, a.companyId, x.payDate);
  const branchId = await docBranch(tx, a, x.headerId);
  for (const { c, paid, tax } of groups.values()) {
    const s = x.suppliers.get(c.supplier_id)!;
    await tx.insertInto('tax_wht_entry').values({ company_id: a.companyId, form_type: c.wht_form!, header_id: x.headerId, branch_id: branchId, certificate_no: x.docNo, certificate_date: x.payDate, tax_period_id: per.id,
      supplier_id: s.id, payee_name: [s.title, s.name].filter(Boolean).join(' ').slice(0, 200) || s.code, payee_address: [s.address_1, s.address_2, s.address_3, s.zip_code].filter(Boolean).join(' ').slice(0, 500) || null,
      payee_tax_id: s.tax_id, payee_tax_branch_no: s.tax_branch_no, income_type: c.wht_income_type!, paid_amount: money(paid), rate: c.wht_rate, tax_amount: money(tax), condition: c.wht_condition,
      department_id: x.departmentId, created_by: a.userId }).execute();
  }
}

async function readCharges(db: Db, companyId: string, headerId: string) {
  return db.selectFrom('doc_charge as c').innerJoin('md_supplier as s', 's.id', 'c.supplier_id').leftJoin('md_item as i', 'i.id', 'c.item_id').leftJoin('gl_account as g', 'g.id', 'c.account_id')
    .select(['c.line_no', 'c.supplier_id', 's.code as supplier_code', 's.name as supplier_name', 'c.item_id', 'i.code as item_code', 'i.name_th as item_name', 'c.account_id', 'g.account_no', 'g.name_th as account_name', 'c.description', 'c.amount', 'c.vat_type', 'c.vat_amount',
      'c.tax_invoice_no', 'c.tax_invoice_date', 'c.wht_form', 'c.wht_income_type', 'c.wht_rate', 'c.wht_amount', 'c.wht_condition'])
    .where('c.company_id', '=', companyId).where('c.header_id', '=', headerId).where('c.deleted_at', 'is', null).orderBy('c.line_no').execute();
}

/** ใบเสร็จ/ใบสำคัญจ่าย: ตัดบิล ผลต่าง วิธีชำระ เช็ค ภาษีหัก ณ ที่จ่าย แล้วลงบัญชีในทรานแซกชันเดียวกัน */
export async function saveSettle(db: Db, a: Ctx, K: SettleKind, id: string | null, b: Body) {
  const dt = await db.selectFrom('md_doc_type').select(['id', 'doc_class', 'department_id', 'status']).where('id', '=', b.doc_type_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!dt || dt.doc_class !== K.cls) throw badRequest(`เลือกประเภทเอกสารของ${K.label}`);
  if (!id && dt.status !== 'A') throw badRequest('ประเภทเอกสารนี้เลิกใช้แล้ว');
  const partyTbl = K.party === 'customer' ? 'md_customer' : 'md_supplier';
  const party = await db.selectFrom(partyTbl).select(['id', 'code', 'title', 'name', 'address_1', 'address_2', 'address_3', 'zip_code', 'tax_id', 'tax_branch_no', 'status']).where('id', '=', b.party_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!party) throw badRequest(`ไม่พบ${K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย'}นี้`);
  const payDate = b.payment_date ?? b.doc_date;
  const hold = await checkHold(db, a, K.party, K.cls, party.id, id);
  await checkOwned(db, a.companyId, [{ table: 'md_department', id: b.department_id, field: 'department_id' }, { table: 'md_salesperson', id: b.salesperson_id, field: 'salesperson_id' }]);

  // บิลที่ตัด: ของคู่ค้ารายนี้ ยังไม่ยกเลิก ไม่เกินยอดคงค้าง
  const ids = b.settlements.map((s) => s.invoice_header_id);
  if (new Set(ids).size !== ids.length) throw badRequest('เลือกบิลซ้ำในใบเดียวกัน');
  const open = new Map((await openItems(db, a.companyId, K, party.id, id, ids)).map((o) => [o.header_id, o]));
  const setts = b.settlements.map((s, i) => {
    const o = open.get(s.invoice_header_id);
    if (!o) throw badRequest(`บรรทัดที่ ${i + 1}: ไม่พบบิลค้างของ${party.code} (บิลถูกยกเลิก หรือเป็นของคู่ค้ารายอื่น)`);
    const amt = d(s.amount);
    if (amt.lte(0)) throw badRequest(`${o.doc_no}: ป้อนยอดชำระมากกว่า 0`);
    // รับ/จ่ายชำระก่อนวันที่บิลไม่ได้ (วันเดียวกันได้ — ข้อกำหนดเจ้าของ 31/10/2569)
    const billDay = String(o.doc_date).slice(0, 10), earliest = [b.doc_date, payDate].sort()[0]!;
    if (billDay > earliest) throw badRequest(`${o.doc_no} ลงวันที่ ${formatDate(billDay, 'B')} หลังวันที่${K.direction === 'R' ? 'รับ' : 'จ่าย'}เงิน/วันที่เอกสาร (${formatDate(earliest, 'B')}) — ${K.direction === 'R' ? 'รับ' : 'จ่าย'}ชำระก่อนวันที่บิลไม่ได้ เปลี่ยนวันที่ หรือเอาบิลออก`);
    if (amt.gt(d(o.outstanding))) throw badRequest(`${o.doc_no}: ยอดชำระ ${money(amt)} มากกว่ายอดคงค้าง ${money(d(o.outstanding))}`);
    // ภาษีเกณฑ์เงินสด (ค่าบริการ): ภาษีส่วนที่ชำระ = ยอดชำระ × VAT ÷ ยอดรวมของบิล (คู่มือ S-RE-01b แก้ได้)
    const vat = s.vat_amount != null && s.vat_amount !== '' ? d(s.vat_amount) : o.vat_basis === '2' && !d(o.net_amount).isZero() ? amt.times(d(o.vat_amount)).div(d(o.net_amount)) : d(0);
    return { o, amount: money(amt), vat: money(vat), sign: o.doc_class === K.neg ? -1 : 1, rectype: K.open[o.doc_class]! };
  });

  // ภาษีหัก ณ ที่จ่าย: ใบสำคัญจ่ายป้อนรายละเอียดได้ → ยอดรวมแทนช่องยอด
  if (b.wht.length && K.cls !== 'PS') throw badRequest('ใบเสร็จรับเงินป้อนเพียงยอดภาษีที่ถูกหัก — รายละเอียด 50 ทวิ ออกโดยลูกค้า');
  const wht = b.wht.length ? checkWht(b.wht) : d(b.wht_amount);
  for (const [v, n] of [[wht, 'ภาษีหัก ณ ที่จ่าย'], [d(b.cash_discount_amount), 'ส่วนลดเงินสด'], [d(b.interest_amount), 'ดอกเบี้ย']] as const) if (v.lt(0)) throw badRequest(`${n}ต้องไม่ติดลบ`);

  const mById = await loadMethods(db, a.companyId, K.direction, b.payments);
  const charge = await checkCharges(db, a.companyId, K, b.charges);
  // หักเงินมัดจำ: ใบเสร็จรับเงินเท่านั้น (ใบสำคัญจ่ายหักมัดจำจ่ายในบิลซื้อ)
  if (b.deposits.length && K.cls !== 'RE') throw badRequest('หักเงินมัดจำได้เฉพาะใบเสร็จรับเงิน (รับชำระหนี้) — มัดจำจ่ายให้หักในบิลซื้อ (ซื้อเงินเชื่อ/ซื้อเงินสด แท็บหักเงินมัดจำ)');
  const dep = await checkReceivedDeposits(db, a.companyId, { use: 'RE', customerId: party.id, partyCode: party.code, ownId: id, date: [b.doc_date, payDate].sort()[0]!, deposits: b.deposits });

  const t = settlementTotals({ settlements: setts.map((s) => d(s.amount).times(s.sign).toFixed(2)), interest: b.interest_amount, discount: b.cash_discount_amount, wht: wht.toFixed(2),
    fx: b.fx_amount, charges: charge.deducted, direction: K.direction, payments: b.payments.map((p) => p.amount), cash: b.cash_amount, deposits: dep.total.toFixed(2) });
  if (d(t.due).lt(0)) throw badRequest(`ยอดชำระตามใบกำกับติดลบ (${t.due}) — ใบลดหนี้มากกว่าบิลที่เลือก`);
  if (d(t.cash).lt(0)) throw badRequest(`ชำระโดยวิธีอื่นรวม ${t.other}${dep.total.isZero() ? '' : ` + หักเงินมัดจำ ${t.deposit}`} มากกว่ายอดที่ต้อง${K.direction === 'R' ? 'รับ' : 'จ่าย'} ${t.due} — ลดยอดชำระโดยวิธีอื่น${dep.total.isZero() ? '' : '/ยอดหักมัดจำ'}`);
  if (!t.ok) throw badRequest(`ยอดชำระตามใบกำกับ ${t.due} ไม่เท่ากับยอดชำระจริง ${t.paid} (Message# ${K.cls === 'RE' ? '4025' : '4066'}) — ปรับเงินสด ส่วนลด ดอกเบี้ย ภาษีหัก ณ ที่จ่าย ${K.cls === 'RE' ? 'รายการที่แพลตฟอร์มหัก ยอดหักเงินมัดจำ ' : ''}หรือผลต่างอัตราแลกเปลี่ยน`);

  const branchId = await saveBranch(db, a, id, b.branch_id);
  const header = {
    ...(branchId ? { branch_id: branchId } : {}), 
    doc_type_id: dt.id, doc_class: K.cls, module: K.module, doc_date: b.doc_date, payment_date: payDate,
    customer_id: K.party === 'customer' ? party.id : null, supplier_id: K.party === 'supplier' ? party.id : null,
    party_name: [party.title, party.name].filter(Boolean).join(' ').slice(0, 200), party_address: [party.address_1, party.address_2, party.address_3, party.zip_code].filter(Boolean).join(' ').slice(0, 500) || null,
    party_tax_id: party.tax_id, party_tax_branch_no: party.tax_branch_no, department_id: b.department_id ?? dt.department_id, salesperson_id: b.salesperson_id,
    your_ref: b.your_ref, remark: b.remark, price_type: '0', amount: t.billed, net_amount: t.billed,
    vat_amount: money(setts.reduce((s, x) => s.plus(d(x.vat).times(x.sign)), d(0))), vat_date: payDate,
    wht_amount: money(wht), interest_amount: money(d(b.interest_amount)), cash_discount_amount: money(d(b.cash_discount_amount)), fx_amount: money(d(b.fx_amount)),
    cash_amount: t.cash, cheque_amount: t.other, deposit_amount: t.deposit, updated_by: a.userId,
  };
  return db.transaction().execute(async (tx) => {
    await periodFor(tx, a.companyId, b.doc_date);
    let hid = id, docNo: string;
    if (id) {
      const cur = await tx.selectFrom('doc_header').select(['doc_no', 'doc_status', 'doc_class', 'doc_date', 'customer_id', 'supplier_id']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!cur || cur.doc_class !== K.cls) throw notFound(K.label);
      if (cur.doc_status === 'C') throw badRequest('เอกสารนี้ถูกยกเลิกแล้ว แก้ไขไม่ได้');
      // ใบปรับปรุงการย้ายข้อมูล (MIG-ADJ — ไม่มีคู่ค้าที่หัว) แก้ไขไม่ได้ ยกเลิก/ลบทั้งใบได้ (HANDOFF 224)
      if (!cur.customer_id && !cur.supplier_id) throw badRequest(`${cur.doc_no} เป็นใบปรับปรุงการย้ายข้อมูล แก้ไขไม่ได้ — ถ้ายอดที่ตัดไม่ถูกต้อง ให้ยกเลิกเอกสาร (Alt+C) หรือลบ (Alt+D) ทั้งใบ แล้วบิลที่ตัดจะกลับเป็นค้างชำระ`);
      await periodFor(tx, a.companyId, String(cur.doc_date).slice(0, 10));
      const com = await commissionUse(tx, id);
      if (com) throw badRequest(commissionUseMessage(cur.doc_no, com.doc_no));
      await releaseCheques(tx, a, id, cur.doc_no);
      docNo = cur.doc_no;
      await tx.updateTable('doc_header').set(header).where('id', '=', id).execute();
      await clearMoneyParts(tx, id);
      await tx.updateTable('doc_settlement').set({ deleted_at: sql`now()` as never }).where('payment_header_id', '=', id).where('deleted_at', 'is', null).execute();
      await tx.updateTable('doc_charge').set({ deleted_at: sql`now()` as never }).where('header_id', '=', id).where('deleted_at', 'is', null).execute();
      await clearDepositLinks(tx, id);
    } else {
      docNo = await docNoFor(tx, a.companyId, dt.id, b.doc_no, b.doc_date);
      hid = (await tx.insertInto('doc_header').values({ ...header, company_id: a.companyId, branch_id: branchId!, doc_no: docNo, doc_status: 'N', created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
    }
    // HANDOFF 158: ล็อกบิลที่ตัด (เรียงตาม id กันรอกันเอง) — สองใบเสร็จตัดบิลเดียวกันพร้อมกัน / ยกเลิกบิลระหว่างออกใบเสร็จ ต้องรอกันทีละราย
    await lockHeaders(tx, a.companyId, ids);
    // express_rectype: รหัสรายการตัดแบบ Express (3 บิล 4 เพิ่มหนี้ 5 ลดหนี้) — เครื่องลงบัญชีใช้กลับเครื่องหมายใบลดหนี้
    await tx.insertInto('doc_settlement').values(setts.map((s, i) => ({ company_id: a.companyId, payment_header_id: hid!, invoice_header_id: s.o.header_id, express_rectype: s.rectype, amount: s.amount, vat_amount: s.vat, ...noteCols(b.settlements[i]!), created_by: a.userId }))).execute();
    await writePayments(tx, a, { headerId: hid!, direction: K.direction, payDate, methods: mById, payments: b.payments, customerId: header.customer_id, supplierId: header.supplier_id, partyName: header.party_name, departmentId: header.department_id });
    await writeWht(tx, a, { headerId: hid!, docNo, payDate, wht: b.wht, supplierId: header.supplier_id, departmentId: header.department_id,
      payee: { name: header.party_name || party.code, address: header.party_address, tax_id: party.tax_id, branch_no: party.tax_branch_no } });
    await writeCharges(tx, a, { headerId: hid!, docNo, payDate, departmentId: header.department_id, charges: b.charges, suppliers: charge.suppliers });
    await writeDepositLinks(tx, a, hid!, dep.rows);
    await checkSettledAfterWrite(tx, a.companyId, K, ids);
    const curJ = id ? await tx.selectFrom('gl_journal').select('id').where('source_header_id', '=', id).where('doc_status', '=', 'N').where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const posted = await postDocument(tx, a, hid!, curJ?.id);
    if (!posted.journal_id && curJ) await unpostDocument(tx, a, hid!);
    const warnings: string[] = [];
    await noteHold(tx, a, hold, K.module, docNo, hid!, warnings);
    await logActivity(tx, a, { module: K.module, action: id ? 'EDIT' : 'ADD', docNo, table: 'doc_header', rowId: hid });
    return { id: hid, doc_no: docNo, journal_id: posted.journal_id, net_amount: t.billed, cash_amount: t.cash, deposit_amount: t.deposit, warnings };
  });
}

/** ล็อกหัวเอกสารหลายใบเรียงตาม id (ทุกทางที่ล็อกหลายใบเรียงแบบเดียวกัน — ไม่รอกันเป็นวง) */
export async function lockHeaders(tx: Db, companyId: string, ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  if (sorted.length) await sql`SELECT id FROM doc_header WHERE id = ANY(${sorted}::uuid[]) AND company_id = ${companyId} ORDER BY id FOR UPDATE`.execute(tx);
}

/**
 * ตรวจซ้ำหลังเขียนรายการตัด (ในทรานแซกชันเดียวกัน หลังล็อกบิล) — การตรวจก่อนบันทึกอ่านยอดตอนกดบันทึก ซึ่งอีกเครื่องอาจตัดบิลเดียวกันไปพร้อมกัน
 * บิลถูกยกเลิก/ลบไปแล้ว หรือยอดที่ตัดรวมเกินยอดบิล = ไม่บันทึก (ไม่ให้ลูกหนี้/เจ้าหนี้ติดลบ) — HANDOFF 158
 */
async function checkSettledAfterWrite(tx: Db, companyId: string, K: SettleKind, ids: string[]) {
  if (!ids.length) return;
  const view = K.module === 'AR' ? 'v_ar_outstanding' : 'v_ap_outstanding';
  const rows = (await sql<{ header_id: string; doc_no: string; amount: string; settled: string }>`
    SELECT header_id, doc_no, abs(amount) AS amount, settled FROM ${sql.table(view)} WHERE company_id = ${companyId} AND header_id = ANY(${ids}::uuid[])`.execute(tx)).rows;
  const gone = ids.find((x) => !rows.some((r) => r.header_id === x));
  if (gone) {
    const h = await tx.selectFrom('doc_header').select('doc_no').where('id', '=', gone).executeTakeFirst();
    throw badRequest(`${h?.doc_no ?? 'บิลที่เลือก'} ถูกยกเลิกหรือลบระหว่างบันทึก (อาจทำพร้อมกันจากอีกเครื่อง) — ไม่ได้บันทึก${K.label} · เปิดรายการบิลค้างใหม่แล้วบันทึกอีกครั้ง`);
  }
  const over = rows.find((r) => d(r.settled).gt(d(r.amount)));
  if (over) throw badRequest(`${over.doc_no}: ยอด${K.direction === 'R' ? 'รับ' : 'จ่าย'}ชำระรวมเกินยอดคงค้าง — มีใบอื่นตัดบิลนี้พร้อมกัน (ตัดแล้ว ${formatMoney(d(over.settled).minus(d(over.amount)))} เกินยอดบิล) · ไม่ได้บันทึก${K.label} เปิดรายการบิลค้างใหม่แล้วบันทึกอีกครั้ง`);
}
const formatMoney = (v: ReturnType<typeof d>) => v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function settleRoutes(app: FastifyInstance, db: Db) {
  for (const K of SETTLE_KINDS) {
    const base = `/api/v1/${K.path}`;
    const partyCol = K.party === 'customer' ? 'customer_id' : 'supplier_id';
    const partyTbl = K.party === 'customer' ? 'md_customer' : 'md_supplier';
    app.get(base, async (req) => {
      const a = requireCompany(req);
      const q = parse(z.object({ q: z.string().optional(), from: isoDate.optional(), to: isoDate.optional(), party_id: uuid.optional(), status: z.enum(['N', 'C', 'all']).default('all'), type_id: uuid.optional(),
        ...sortShape, limit: listLimit(req, 1000, 200), offset: z.coerce.number().int().min(0).default(0) }), req.query);
      const like = q.q?.trim() ? `%${q.q.trim()}%` : null;
      const where = sql.join([
        sql`h.company_id = ${a.companyId}`, sql`h.doc_class = ${K.cls}`, sql`h.deleted_at IS NULL`, ...(a.branchId ? [sql`h.branch_id = ${a.branchId}`] : []),
        ...(q.from ? [sql`h.doc_date >= ${q.from}`] : []), ...(q.to ? [sql`h.doc_date <= ${q.to}`] : []),
        ...(q.party_id ? [sql`h.${sql.ref(partyCol)} = ${q.party_id}`] : []), ...(q.status !== 'all' ? [sql`h.doc_status = ${q.status}`] : []), ...(q.type_id ? [sql`h.doc_type_id = ${q.type_id}`] : []),
        ...(like ? [sql`(h.doc_no ILIKE ${like} OR ${partyNameSql('h', 'p')} ILIKE ${like} OR p.code ILIKE ${like} OR h.your_ref ILIKE ${like})`] : []),
      ], sql` AND `);
      const from = sql`FROM doc_header h LEFT JOIN ${sql.table(partyTbl)} p ON p.id = h.${sql.ref(partyCol)} WHERE ${where}`;
      const total = (await sql<{ n: number }>`SELECT count(*) AS n ${from}`.execute(db)).rows[0]!.n;
      const rows = (await sortedList(sql`SELECT h.id, (SELECT b.code FROM sys_branch b WHERE b.id = h.branch_id) AS branch_code, h.doc_no, h.doc_date, h.payment_date, ${partyNameSql('h', 'p')} AS party_name, p.code AS party_code, h.net_amount, h.wht_amount, h.cash_amount, h.cheque_amount, h.doc_status, h.gl_posted,
          (SELECT count(*) FROM doc_settlement s WHERE s.payment_header_id = h.id AND s.deleted_at IS NULL)::int AS bills ${from}`, q, ['branch_code', 'doc_no', 'doc_date', 'payment_date', 'party_code', 'party_name', 'bills', 'net_amount', 'wht_amount', 'cash_amount', 'cheque_amount', 'doc_status'], sql`h.doc_date DESC, h.doc_no DESC`, sql`LIMIT ${q.limit} OFFSET ${q.offset}`).execute(db)).rows;
      return { total: Number(total), rows };
    });
    /** S-RE-01a / S-PU-07a: บิลค้างของคู่ค้า (receipt_id = ใบที่กำลังแก้ ให้นับยอดที่ใบนั้นตัดไว้กลับเป็นค้าง) */
    app.get(`${base}/open-items`, async (req) => {
      const a = requireCompany(req);
      const q = parse(z.object({ party_id: uuid, receipt_id: uuid.optional() }), req.query);
      const p = await db.selectFrom(partyTbl).select('id').where('id', '=', q.party_id).where('company_id', '=', a.companyId).executeTakeFirst();
      if (!p) throw notFound(K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย');
      const rows = await openItems(db, a.companyId, K, p.id, q.receipt_id ?? null);
      // docs/23 C3: บิลที่โปรแกรมอื่นส่งเข้ามา ให้กุญแจ API เห็นเฉพาะกุญแจขอบเขต A (หน้าจอ Buddy เห็นทั้งหมดเหมือนเดิม)
      const scope = await keyDocScope(db, req);
      return { rows: scope ? rows.filter((r) => !r.source_system || r.source_system === scope.own) : rows };
    });
    /**
     * ค่าเริ่มต้นรายการหักของใบใหม่ (ไม่รวมยอดเงิน): 1 รายการหักที่ตั้งไว้ที่ประเภทเอกสาร (ค่า GP ค่าการตลาด ค่าโฆษณา … + บัญชี + ผู้ให้บริการ)
     * 2 ไม่ได้ตั้ง → รายการหักของใบเสร็จล่าสุดของลูกค้ารายนี้
     */
    if (K.cls === 'RE') app.get(`${base}/charge-template`, async (req) => {
      const a = requireCompany(req);
      const q = parse(z.object({ party_id: uuid.optional(), type_id: uuid.optional() }), req.query);
      if (q.type_id) {
        const t = await db.selectFrom('md_doc_type as t').leftJoin('md_supplier as s', 's.id', 't.charge_supplier_id').select(['t.id', 't.charge_supplier_id', 's.code', 's.name'])
          .where('t.id', '=', q.type_id).where('t.company_id', '=', a.companyId).where('t.doc_class', '=', 'RE').where('t.deleted_at', 'is', null).executeTakeFirst();
        const cfg = t ? await docTypeCharges(db, a.companyId, t.id) : [];
        if (t && cfg.length) return { source: 'doc_type', rows: cfg.map((c) => ({ line_no: c.line_no, supplier_id: t.charge_supplier_id, supplier_code: t.code, supplier_name: t.name, item_id: null, item_code: null, item_name: null,
          account_id: c.account_id, account_no: c.account_no, account_name: c.account_name, description: c.name, amount: '0', vat_type: c.vat_type, vat_amount: '0', tax_invoice_no: null, tax_invoice_date: null,
          wht_form: null, wht_income_type: c.wht_income_type, wht_rate: c.wht_rate, wht_amount: '0', wht_condition: '1' })) };
      }
      if (!q.party_id) return { source: null, rows: [] };
      const last = await db.selectFrom('doc_header as h').select('h.id').where('h.company_id', '=', a.companyId).where('h.doc_class', '=', 'RE').where('h.customer_id', '=', q.party_id).where('h.doc_status', '<>', 'C').where('h.deleted_at', 'is', null)
        .where((e) => e.exists(e.selectFrom('doc_charge as c').select('c.id').whereRef('c.header_id', '=', 'h.id').where('c.deleted_at', 'is', null))).orderBy('h.doc_date', 'desc').orderBy('h.doc_no', 'desc').executeTakeFirst();
      return { source: last ? 'last' : null, rows: last ? (await readCharges(db, a.companyId, last.id)).map((c) => ({ ...c, amount: '0', vat_amount: '0', wht_amount: '0', tax_invoice_no: null, tax_invoice_date: null })) : [] };
    });
    /** ใบวางบิล/ใบรับวางบิลของคู่ค้า (อ้างใบวางบิลในใบเสร็จ/ใบสำคัญจ่าย — S-PU-07 "ใบรับวางบิล#") */
    app.get(`${base}/bills`, async (req) => {
      const a = requireCompany(req);
      const q = parse(z.object({ party_id: uuid }), req.query);
      const rows = (await sql<{ id: string; doc_no: string; doc_date: string; appointment_date: string | null; invoice_ids: string[]; total: string }>`
        SELECT h.id, h.doc_no, h.doc_date, h.appointment_date, array_agg(b.invoice_header_id) AS invoice_ids, coalesce(sum(b.amount), 0) AS total
          FROM doc_header h JOIN doc_bill_item b ON b.bill_header_id = h.id AND b.deleted_at IS NULL
         WHERE h.company_id = ${a.companyId} AND h.deleted_at IS NULL AND h.doc_status <> 'C' AND h.doc_class = ${K.module === 'AR' ? 'BS' : 'BR'}
           AND ${sql.ref(K.party === 'customer' ? 'h.customer_id' : 'h.supplier_id')} = ${q.party_id}
         GROUP BY h.id, h.doc_no, h.doc_date, h.appointment_date ORDER BY h.doc_date DESC, h.doc_no DESC LIMIT 100`.execute(db)).rows;
      return { rows };
    });
    app.get(`${base}/:id`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: uuid }), req.params);
      const h = await db.selectFrom('doc_header').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('doc_class', '=', K.cls).where('deleted_at', 'is', null).executeTakeFirst();
      if (!h) throw notFound(K.label);
      const partyId = h.customer_id ?? h.supplier_id;
      // คู่ค้าของบิลแต่ละใบ — ใบปรับปรุงการย้ายข้อมูล (MIG-ADJ) ตัดบิลหลายลูกค้า/ผู้จำหน่ายในใบเดียว (HANDOFF 223)
      const settlements = (await sql<{ invoice_header_id: string; doc_class: string; doc_no: string; doc_date: string; due_date: string | null; invoice_amount: string; amount: string; vat_amount: string | null; line_note: string | null; line_note_print: boolean | null; is_opening: boolean; party_code: string | null; party_name: string | null }>`
        SELECT s.invoice_header_id, i.doc_class, i.doc_no, i.doc_date, i.due_date, i.net_amount AS invoice_amount, s.amount, s.vat_amount, s.line_note, s.line_note_print, i.is_opening,
               p.code AS party_code, ${partyNameSql('i', 'p')} AS party_name
          FROM doc_settlement s JOIN doc_header i ON i.id = s.invoice_header_id LEFT JOIN ${sql.table(partyTbl)} p ON p.id = i.${sql.ref(partyCol)}
         WHERE s.payment_header_id = ${id} AND s.deleted_at IS NULL AND i.company_id = ${a.companyId} ORDER BY ${partyId ? sql`` : sql`p.code, `}i.doc_date, i.doc_no`.execute(db)).rows;
      // บิลที่ยังค้าง (ไม่นับยอดที่ใบนี้ตัด) — ใบที่ไม่มีคู่ค้าที่หัว (MIG-ADJ) อ่านจาก view ตรง ๆ
      const view = K.module === 'AR' ? 'v_ar_outstanding' : 'v_ap_outstanding';
      const open = partyId ? new Map((await openItems(db, a.companyId, K, partyId, id, settlements.map((s) => s.invoice_header_id))).map((o) => [o.header_id, o.outstanding]))
        : new Map((await sql<{ header_id: string; outstanding: string }>`SELECT o.header_id, abs(o.outstanding)::text AS outstanding FROM ${sql.table(view)} o WHERE o.company_id = ${a.companyId} AND o.header_id = ANY(${settlements.map((s) => s.invoice_header_id)}::uuid[])`.execute(db)).rows.map((o) => [o.header_id, o.outstanding]));
      const { payments, wht } = await readMoneyParts(db, a.companyId, id);
      const pc = partyId ? await db.selectFrom(partyTbl).select('code').where('id', '=', partyId).executeTakeFirst() : null;
      /**
       * ใบปรับปรุงการย้ายข้อมูลจาก Express (MIG-ADJ-AR/AP — ตัวย้ายข้อมูลสร้างให้ยอดตัดชำระของแต่ละบิลเท่า RCVAMT/PAYAMT ของ Express)
       * ไม่มีคู่ค้าที่หัว (ตัดบิลหลายราย) → หน้าจอแสดงแบบดูอย่างเดียว รายการบิลที่ตัดพร้อมคู่ค้า (HANDOFF 223) · แก้ไขไม่ได้
       */
      const migration = !partyId;
      // ใบเสร็จ: ภาษีหัก ณ ที่จ่ายในแฟ้มเป็นของรายการที่แพลตฟอร์มหัก (ส่วนที่ลูกค้าหักเราป้อนเป็นยอดที่หัว)
      return { ...h, party_code: pc?.code ?? null, migration, settlements: settlements.map((s) => ({ ...s, outstanding: open.get(s.invoice_header_id) ?? (migration ? '0.00' : s.amount) })), payments, wht: K.cls === 'RE' ? [] : wht,
        charges: K.cls === 'RE' ? await readCharges(db, a.companyId, id) : [], charge_wht: K.cls === 'RE' ? wht : [], deposits: K.cls === 'RE' || migration ? await readDepositLinks(db, a.companyId, id) : [], editable: h.doc_status !== 'C' && !migration };
    });
    // ตัวอย่างการลงบัญชีก่อนบันทึก (บันทึกจริงในทรานแซกชันแล้วย้อนกลับ)
    app.post(`${base}/posting-preview`, async (req) => { const a = requireCompany(req); const { id } = parse(previewQuery, req.query); return previewSave(db, a.companyId, (tx) => saveSettle(tx, a, K, id ?? null, parse(body, req.body))); });
    app.post(base, async (req) => saveSettle(db, requireCompany(req), K, null, parse(body, req.body)));
    app.put(`${base}/:id`, async (req) => saveSettle(db, requireCompany(req), K, parse(z.object({ id: uuid }), req.params).id, parse(body, req.body)));
    app.post(`${base}/:id/cancel`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: uuid }), req.params);
      const { reason } = parse(z.object({ reason: z.string().trim().min(1, 'ป้อนเหตุผลที่ยกเลิก').max(200) }), req.body);
      const h = await db.selectFrom('doc_header').select(['id', 'doc_no']).where('id', '=', id).where('company_id', '=', a.companyId).where('doc_class', '=', K.cls).where('deleted_at', 'is', null).executeTakeFirst();
      if (!h) throw notFound(K.label);
      // ยกเลิก = สถานะ C: รายการตัดบิลไม่ถูกนับในยอดคงค้างอีก (view) · เช็คออกจากทะเบียน · ภาษีหัก ณ ที่จ่ายเป็นยกเลิก
      return cancelDocument(db, a, id, reason, async (tx) => {
        await releaseCheques(tx, a, id, h.doc_no);
        await tx.updateTable('tax_wht_entry').set({ doc_status: 'C', updated_by: a.userId }).where('company_id', '=', a.companyId).where('header_id', '=', id).where('deleted_at', 'is', null).execute();
      });
    });
  }
}
