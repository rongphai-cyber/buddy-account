import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { CASH_KINDS, computeDoc, d, dueDate, settlementTotals, textLineIssues, type CashKind } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, notFound, parse, requireCompany, type AuthContext } from '../../http.js';
import { checkOwned } from '../../owned.js';
import { previewQuery, previewSave } from './preview.js';
import { logActivity } from '../../audit.js';
import { periodFor } from '../gl/journals.js';
import { lineNoteFields, noteCols, cancelDocument, postDocument, unpostDocument, docNoFor, docNoInput } from './engine.js';
import { checkHold, noteHold } from './hold.js';
import { checkJobs, jobsOfDoc } from '../projects.js';
import { checkWht, clearMoneyParts, loadMethods, num, paymentsSchema, readMoneyParts, releaseCheques, saveBranch, whtSchema, writePayments, writeWht } from './payments.js';
import { apTaxRules, payerOf } from './substitute.js';
import { partyNameSql } from './party-name.js';
import { sortedList, sortShape } from '../../list-sort.js';
import { listLimit } from '../../list-export.js';

type Ctx = AuthContext & { companyId: string };
const uuid = z.string().uuid();
const optId = uuid.nullable().optional().transform((v) => v ?? null);
const str = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
/** รหัสที่ใช้ในบรรทัด: รายได้อื่น = 4 · ค่าใช้จ่ายอื่น = 5 (และ 2 ตามข้อมูลที่ย้ายจาก Express — ดู HANDOFF เรื่อง item_type) */
const CODE_TYPES: Record<string, string[]> = { OI: ['4'], OE: ['5', '2'] };

export const cashBody = z.object({
  branch_id: z.string().uuid().nullable().optional(), doc_type_id: uuid, doc_no: docNoInput, doc_date: isoDate, party_id: optId, party_name: str(200), party_tax_branch_no: str(5), your_ref: str(60),
  ref_no: str(30), ref_date: isoDate.nullable().optional(), department_id: optId, project_id: optId, salesperson_id: optId,
  credit_days: z.coerce.number().int().min(0).max(999).nullable().optional(), price_type: z.enum(['0', '1', '2']), vat_rate: num, remark: str(2000),
  /** ผู้จ่ายเงิน (พนักงาน) — บิลเจ้าหนี้กลาง/ใบรับรองแทนใบเสร็จ (เจ้าของ 19/11/2569) */
  payer_employee_id: optId,
  lines: z.array(z.object({ item_id: optId, description: str(200), amount: num, department_id: optId, project_id: optId, ...lineNoteFields })).min(1, 'ป้อนรายการอย่างน้อย 1 บรรทัด').max(200),
  /** มัดจำรับ/รายได้อื่น: ยอดที่ลูกค้าหักภาษี ณ ที่จ่ายไว้ */
  wht_amount: num.default('0'),
  cash_amount: num.nullable().optional(),
  payments: paymentsSchema, wht: whtSchema,
});
type Body = z.infer<typeof cashBody>;

/** opt.keyed: บันทึกจากหน้าจอ (session) — บรรทัดคำอธิบาย+จำนวนเงิน ต้องมีทั้งสองช่องและจำนวนเงินมากกว่า 0 (เจ้าของ 18/11/2569) · กุญแจ API (WTS-Living ฯลฯ) ตามเดิม */
export async function saveCash(db: Db, a: Ctx, K: CashKind, id: string | null, b: Body, opt: { keyed?: boolean } = {}) {
  const dt = await db.selectFrom('md_doc_type').select(['id', 'doc_class', 'department_id', 'status']).where('id', '=', b.doc_type_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!dt || dt.doc_class !== K.cls) throw badRequest(`เลือกประเภทเอกสารของ${K.label}`);
  // บริษัทไม่จด VAT / บิลเจ้าหนี้กลาง: VAT รวมเป็นค่าใช้จ่าย · เจ้าหนี้กลางต้องมีผู้จ่ายเงิน ไม่หัก ณ ที่จ่าย (เจ้าของ 19/11/2569)
  const apx = await apTaxRules(db, a, K.module, b.party_id, b);
  b = { ...b, price_type: apx.price_type };
  if (!id && dt.status !== 'A') throw badRequest('ประเภทเอกสารนี้เลิกใช้แล้ว');
  const word = K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย';
  if (K.partyRequired && !b.party_id) throw badRequest(`เลือก${word}`, [{ field: 'party_id', message: `เลือก${word}` }]);
  if (!b.party_id && !b.party_name?.trim()) throw badRequest(`เลือกรหัส${word} หรือคีย์ชื่อ${word}`, [{ field: 'party_id', message: `ต้องมีรหัสหรือชื่อ${word}` }]);
  const partyTbl = K.party === 'customer' ? 'md_customer' : 'md_supplier';
  const party = b.party_id ? await db.selectFrom(partyTbl).select(['id', 'code', 'title', 'name', 'address_1', 'address_2', 'address_3', 'zip_code', 'tax_id', 'tax_branch_no', 'status', 'credit_days']).where('id', '=', b.party_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst() : null;
  if (b.party_id && !party) throw badRequest(`ไม่พบ${word}นี้`);
  if (!id && party?.status === 'I') throw badRequest(`${party.code} เลิกใช้แล้ว — เปลี่ยนสถานะที่รายละเอียด${word}ก่อน`);
  const hold = await checkHold(db, a, K.party, K.cls, party?.id, id);
  await checkJobs(db, a.companyId, [{ id: b.project_id }, ...b.lines.map((l, i) => ({ id: l.project_id, line: i + 1 }))], await jobsOfDoc(db, a.companyId, id));
  await checkOwned(db, a.companyId, [{ table: 'md_department', id: b.department_id, field: 'department_id' }, { table: 'md_salesperson', id: b.salesperson_id, field: 'salesperson_id' },
    ...b.lines.map((l, i) => ({ table: 'md_department', id: l.department_id, field: 'department_id', line: i + 1 }) as const)]);

  // บรรทัด: มัดจำ = คำอธิบาย + จำนวนเงิน · รายได้/ค่าใช้จ่ายอื่น = รหัส (ตารางรหัสรายได้/ค่าใช้จ่าย) + จำนวนเงิน
  const itemIds = [...new Set(b.lines.map((l) => l.item_id).filter((x): x is string => !!x))];
  const items = itemIds.length ? await db.selectFrom('md_item').select(['id', 'code', 'name_th', 'item_type', 'vat_code']).where('company_id', '=', a.companyId).where('id', 'in', itemIds).where('deleted_at', 'is', null).execute() : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  b.lines.forEach((l, i) => {
    if (K.lines === 'code') {
      const it = l.item_id ? byId.get(l.item_id) : undefined;
      if (!it) throw badRequest(`บรรทัดที่ ${i + 1}: เลือกรหัส${K.cls === 'OI' ? 'รายได้' : 'ค่าใช้จ่าย'}`);
      if (!CODE_TYPES[K.cls]!.includes(it.item_type ?? '')) throw badRequest(`บรรทัดที่ ${i + 1}: ${it.code} ไม่ใช่รหัส${K.cls === 'OI' ? 'รายได้อื่น' : 'ค่าใช้จ่ายอื่น'} — กำหนดที่รายละเอียด${K.cls === 'OI' ? 'รายได้' : 'ค่าใช้จ่าย'}อื่น ๆ`);
    } else if (l.item_id) throw badRequest(`บรรทัดที่ ${i + 1}: ${K.label}ป้อนคำอธิบายและจำนวนเงินเท่านั้น`);
    else if (!l.description) throw badRequest(`บรรทัดที่ ${i + 1}: ป้อนคำอธิบาย`);
    if (d(l.amount).isZero()) throw badRequest(`บรรทัดที่ ${i + 1}: ป้อนจำนวนเงิน`);
  });
  // หน้าจอ: คำอธิบายต้องไม่ใช่ช่องว่าง จำนวนเงินต้องมากกว่า 0 (ติดลบไม่ได้) — ข้อความระบุบรรทัดและช่อง
  if (opt.keyed && K.lines === 'text') { const miss = textLineIssues(b.lines); if (miss.length) throw badRequest(miss[0]!.message, miss.map((x) => ({ field: x.field, line: x.line, message: x.message }))); }
  const calc = computeDoc({ price_type: b.price_type, vat_rate: b.vat_rate, lines: b.lines.map((l) => ({ qty: 1, unit_price: l.amount, vat_code: l.item_id ? byId.get(l.item_id)?.vat_code : null })) });
  if (calc.errors.length) throw badRequest(calc.errors[0]!, calc.errors.map((m) => ({ message: m })));
  if (d(calc.net_amount).lte(0)) throw badRequest('จำนวนเงินรวมทั้งสิ้นต้องมากกว่า 0');

  if (b.wht.length && !K.whtEntries) throw badRequest(`${K.label}ป้อนเพียงยอดภาษีที่ถูกหัก — รายละเอียด 50 ทวิ ออกโดยผู้จ่าย`);
  const wht = b.wht.length ? checkWht(b.wht) : d(b.wht_amount);
  if (wht.lt(0)) throw badRequest('ภาษีหัก ณ ที่จ่ายต้องไม่ติดลบ');
  const methods = await loadMethods(db, a.companyId, K.direction, b.payments);
  // จำนวนเงินรวมทั้งสิ้น = ยอดชำระจริง (เงินสด + ชำระโดยอื่น + ภาษีหัก ณ ที่จ่าย) เสมอ (คู่มือหน้า 171, 189, 233)
  const t = settlementTotals({ settlements: [calc.net_amount], wht: wht.toFixed(2), payments: b.payments.map((p) => p.amount), cash: b.cash_amount });
  if (d(t.cash).lt(0)) throw badRequest(`ชำระโดยวิธีอื่นรวม ${t.other} มากกว่ายอดที่ต้อง${K.direction === 'R' ? 'รับ' : 'จ่าย'} ${t.due}`);
  if (!t.ok) throw badRequest(`จำนวนเงินรวมทั้งสิ้น ${calc.net_amount} ไม่เท่ากับยอดชำระจริง ${d(t.paid).plus(wht).toFixed(2)} — ล้างช่องเงินสดให้คำนวณเอง`);

  const name = party ? [party.title, party.name].filter(Boolean).join(' ') : (b.party_name ?? '');
  const credit = b.credit_days ?? 0;
  const branchId = await saveBranch(db, a, id, b.branch_id);
  // สาขาของผู้จำหน่ายที่ออกบิล (แท็บสาขา) → ที่อยู่ของสาขานั้นในเอกสาร/ภาษีซื้อ (เจ้าของ 19/11/2569)
  const sb = K.party === 'supplier' && party && b.party_tax_branch_no && b.party_tax_branch_no !== (party.tax_branch_no || '00000')
    ? await db.selectFrom('md_supplier_branch').select(['address_1', 'address_2', 'address_3', 'zip_code']).where('company_id', '=', a.companyId).where('supplier_id', '=', party.id).where('branch_no', '=', b.party_tax_branch_no).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
  const header = {
    ...(branchId ? { branch_id: branchId } : {}), 
    doc_type_id: dt.id, doc_class: K.cls, module: K.module, doc_date: b.doc_date, payment_date: b.doc_date,
    customer_id: K.party === 'customer' ? party?.id ?? null : null, supplier_id: K.party === 'supplier' ? party?.id ?? null : null,
    party_name: name.slice(0, 200) || null, party_address: party ? [(sb ?? party).address_1, (sb ?? party).address_2, (sb ?? party).address_3, (sb ?? party).zip_code].filter(Boolean).join(' ').slice(0, 500) || null : null,
    party_tax_id: party?.tax_id ?? null, party_tax_branch_no: b.party_tax_branch_no ?? party?.tax_branch_no ?? null,
    your_ref: b.your_ref, ref_no: b.ref_no, ref_date: b.ref_date ?? null, department_id: b.department_id ?? dt.department_id, project_id: b.project_id ?? null, salesperson_id: b.salesperson_id,
    credit_days: K.deposit ? credit : null, due_date: K.deposit ? dueDate(b.doc_date, credit) : null,
    receipt_substitute: apx.receipt_substitute, payer_employee_id: apx.payer_employee_id,
    price_type: b.price_type, vat_rate: b.vat_rate, vat_basis: '1', vat_date: b.ref_date ?? b.doc_date,
    amount: calc.amount, amount_after_discount: calc.amount_after_discount, zero_rate_amount: calc.zero_rate_amount, exempt_amount: calc.exempt_amount, taxable_amount: calc.taxable_amount, vat_amount: calc.vat_amount, net_amount: calc.net_amount,
    wht_amount: wht.toFixed(2), cash_amount: t.cash, cheque_amount: t.other, remark: b.remark, updated_by: a.userId,
  };
  return db.transaction().execute(async (tx) => {
    await periodFor(tx, a.companyId, b.doc_date);
    let hid = id, docNo: string;
    if (id) {
      const cur = await tx.selectFrom('doc_header').select(['doc_no', 'doc_status', 'doc_class', 'doc_date', 'amount']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!cur || cur.doc_class !== K.cls) throw notFound(K.label);
      if (cur.doc_status === 'C') throw badRequest('เอกสารนี้ถูกยกเลิกแล้ว แก้ไขไม่ได้');
      await periodFor(tx, a.companyId, String(cur.doc_date).slice(0, 10));
      if (K.deposit) {
        const used = await depositUsed(tx, id);
        if (used.gt(d(calc.amount))) throw badRequest(`มัดจำนี้หักในบิลไปแล้ว ${used.toFixed(2)} — ยอดมัดจำต้องไม่น้อยกว่านี้`);
      }
      await releaseCheques(tx, a, id, cur.doc_no);
      docNo = cur.doc_no;
      await tx.updateTable('doc_header').set(header).where('id', '=', id).execute();
      await clearMoneyParts(tx, id);
      await tx.updateTable('doc_line').set({ deleted_at: sql`now()` as never }).where('header_id', '=', id).where('deleted_at', 'is', null).execute();
    } else {
      docNo = await docNoFor(tx, a.companyId, dt.id, b.doc_no, b.doc_date);
      hid = (await tx.insertInto('doc_header').values({ ...header, company_id: a.companyId, branch_id: branchId!, doc_no: docNo, doc_status: 'N', created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
    }
    await tx.insertInto('doc_line').values(b.lines.map((l, i) => ({
      company_id: a.companyId, header_id: hid!, line_no: i + 1, line_kind: 'I', item_id: l.item_id, description: l.description ?? (l.item_id ? byId.get(l.item_id)!.name_th : null),
      department_id: l.department_id ?? header.department_id, project_id: l.project_id ?? null, qty: '1', factor: '1', base_qty: '1', unit_price: l.amount, line_amount: calc.lines[i]!.line_amount, net_amount: calc.lines[i]!.net_amount,
      vat_code: l.item_id ? byId.get(l.item_id)!.vat_code : null, stock_effect: 0, ...noteCols(l), created_by: a.userId,
    }))).execute();
    await writePayments(tx, a, { headerId: hid!, direction: K.direction, payDate: b.doc_date, methods, payments: b.payments, customerId: header.customer_id, supplierId: header.supplier_id, partyName: name, departmentId: header.department_id });
    if (b.wht.length) {
      if (!name) throw badRequest('ป้อนชื่อผู้ถูกหักภาษี (เลือกผู้จำหน่าย หรือป้อนชื่อ) ก่อนบันทึกภาษีหัก ณ ที่จ่าย');
      await writeWht(tx, a, { headerId: hid!, docNo, payDate: b.doc_date, wht: b.wht, supplierId: header.supplier_id, departmentId: header.department_id,
        payee: { name, address: header.party_address, tax_id: header.party_tax_id, branch_no: header.party_tax_branch_no } });
    }
    const curJ = id ? await tx.selectFrom('gl_journal').select('id').where('source_header_id', '=', id).where('doc_status', '=', 'N').where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const posted = await postDocument(tx, a, hid!, curJ?.id);
    if (!posted.journal_id && curJ) await unpostDocument(tx, a, hid!);
    const warnings: string[] = [];
    await noteHold(tx, a, hold, K.module, docNo, hid!, warnings);
    await logActivity(tx, a, { module: K.module, action: id ? 'EDIT' : 'ADD', docNo, table: 'doc_header', rowId: hid });
    return { id: hid, doc_no: docNo, journal_id: posted.journal_id, net_amount: calc.net_amount, cash_amount: t.cash, warnings };
  });
}

/** ยอดมัดจำที่หักในบิลแล้ว (บิลที่ยังไม่ยกเลิก) */
async function depositUsed(db: Db, headerId: string) {
  const r = (await sql<{ used: string }>`SELECT used FROM v_deposit_outstanding WHERE header_id = ${headerId}`.execute(db)).rows[0];
  return d(r?.used ?? 0);
}

export function cashDocRoutes(app: FastifyInstance, db: Db) {
  for (const K of CASH_KINDS) {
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
        ...(like ? [sql`(h.doc_no ILIKE ${like} OR ${partyNameSql('h', 'p')} ILIKE ${like} OR p.code ILIKE ${like} OR h.your_ref ILIKE ${like} OR h.ref_no ILIKE ${like})`] : []),
      ], sql` AND `);
      const from = sql`FROM doc_header h LEFT JOIN ${sql.table(partyTbl)} p ON p.id = h.${sql.ref(partyCol)} WHERE ${where}`;
      const total = (await sql<{ n: number }>`SELECT count(*) AS n ${from}`.execute(db)).rows[0]!.n;
      const rows = (await sortedList(sql`SELECT h.id, (SELECT b.code FROM sys_branch b WHERE b.id = h.branch_id) AS branch_code, h.doc_no, h.doc_date, h.due_date, ${partyNameSql('h', 'p')} AS party_name, p.code AS party_code, h.ref_no, h.amount, h.vat_amount, h.net_amount, h.wht_amount, h.doc_status,
          ${K.deposit ? sql`(SELECT o.outstanding FROM v_deposit_outstanding o WHERE o.header_id = h.id)` : sql`NULL`} AS remaining ${from}`, q, ['branch_code', 'doc_no', 'doc_date', 'due_date', 'party_code', 'party_name', 'ref_no', 'amount', 'vat_amount', 'net_amount', 'wht_amount', 'remaining', 'doc_status'], sql`h.doc_date DESC, h.doc_no DESC`, sql`LIMIT ${q.limit} OFFSET ${q.offset}`).execute(db)).rows;
      return { total: Number(total), rows };
    });
    app.get(`${base}/:id`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: uuid }), req.params);
      const h = await db.selectFrom('doc_header').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('doc_class', '=', K.cls).where('deleted_at', 'is', null).executeTakeFirst();
      if (!h) throw notFound(K.label);
      const lines = await db.selectFrom('doc_line as l').leftJoin('md_item as i', 'i.id', 'l.item_id')
        .select(['l.line_no', 'l.item_id', 'i.code as item_code', 'i.name_th as item_name', 'l.description', 'l.line_amount as amount', 'l.net_amount', 'l.department_id', 'l.project_id', 'l.line_note', 'l.line_note_print'])
        .where('l.header_id', '=', id).where('l.deleted_at', 'is', null).orderBy('l.line_no').execute();
      const { payments, wht } = await readMoneyParts(db, a.companyId, id);
      const partyId = h.customer_id ?? h.supplier_id;
      const pc = partyId ? await db.selectFrom(partyTbl).select('code').where('id', '=', partyId).executeTakeFirst() : undefined;
      const usedBy = K.deposit ? (await sql<{ id: string; doc_no: string; doc_date: string; doc_class: string; amount: string }>`SELECT t.id, t.doc_no, t.doc_date, t.doc_class, l.amount FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id
          WHERE l.from_header_id = ${id} AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL AND t.doc_status <> 'C' AND t.deleted_at IS NULL ORDER BY t.doc_date, t.doc_no`.execute(db)).rows : [];
      const rem = K.deposit ? (await sql<{ outstanding: string }>`SELECT outstanding FROM v_deposit_outstanding WHERE header_id = ${id}`.execute(db)).rows[0]?.outstanding ?? null : null;
      return { ...h, party_code: pc?.code ?? null, payer: await payerOf(db, a.companyId, h.payer_employee_id), lines, payments, wht, used_by: usedBy, remaining: rem, editable: h.doc_status !== 'C' };
    });
    // ตัวอย่างการลงบัญชีก่อนบันทึก (บันทึกจริงในทรานแซกชันแล้วย้อนกลับ)
    app.post(`${base}/posting-preview`, async (req) => { const a = requireCompany(req); const { id } = parse(previewQuery, req.query); return previewSave(db, a.companyId, (tx) => saveCash(tx, a, K, id ?? null, parse(cashBody, req.body), { keyed: !a.apiKeyId })); });
    app.post(base, async (req) => { const a = requireCompany(req); return saveCash(db, a, K, null, parse(cashBody, req.body), { keyed: !a.apiKeyId }); });
    app.put(`${base}/:id`, async (req) => { const a = requireCompany(req); return saveCash(db, a, K, parse(z.object({ id: uuid }), req.params).id, parse(cashBody, req.body), { keyed: !a.apiKeyId }); });
    app.post(`${base}/:id/cancel`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: uuid }), req.params);
      const { reason } = parse(z.object({ reason: z.string().trim().min(1, 'ป้อนเหตุผลที่ยกเลิก').max(200) }), req.body);
      const h = await db.selectFrom('doc_header').select(['id', 'doc_no']).where('id', '=', id).where('company_id', '=', a.companyId).where('doc_class', '=', K.cls).where('deleted_at', 'is', null).executeTakeFirst();
      if (!h) throw notFound(K.label);
      return cancelDocument(db, a, id, reason, async (tx) => {
        if (K.deposit && (await depositUsed(tx, id)).gt(0)) {
          const by = (await sql<{ doc_no: string }>`SELECT t.doc_no FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id WHERE l.from_header_id = ${id} AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL
              AND t.doc_status <> 'C' AND t.deleted_at IS NULL ORDER BY t.doc_date, t.doc_no`.execute(tx)).rows.map((r) => r.doc_no);
          throw badRequest(`${h.doc_no} หักในบิลแล้วหรือคืนเงินแล้ว (${by.join(', ')}) — ยกเลิกบิล/ใบเสร็จ/ใบคืนเงินมัดจำที่ใช้มัดจำนี้ก่อน`);
        }
        await releaseCheques(tx, a, id, h.doc_no);
        await tx.updateTable('tax_wht_entry').set({ doc_status: 'C', updated_by: a.userId }).where('company_id', '=', a.companyId).where('header_id', '=', id).where('deleted_at', 'is', null).execute();
      });
    });
  }
  /** มัดจำคงเหลือของคู่ค้า — ใช้หักในบิลขาย/ซื้อ (ประเภทราคาต้องตรงกับบิล คู่มือหน้า 210) · ใบเสร็จ/ใบคืนเงินมัดจำ (invoice_id = เอกสารที่กำลังแก้ · vat_amount ≠ 0 ใช้ไม่ได้) */
  app.get('/api/v1/deposits/open', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ module: z.enum(['AR', 'AP']), party_id: uuid, invoice_id: uuid.optional() }), req.query);
    const own = q.invoice_id ? sql`(SELECT coalesce(sum(l.amount), 0) FROM doc_link l WHERE l.from_header_id = o.header_id AND l.to_header_id = ${q.invoice_id} AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL)` : sql`0`;
    // ใบคืนเงินมัดจำที่มี VAT (06/11/2569): อัตรา VAT + VAT ของใบคืนเงินอื่นที่ยังใช้ + มีเอกสารชนิดอื่นใช้มัดจำนี้ไหม (หน้าจอคำนวณ VAT ปิดยอดแบบเดียวกับเซิร์ฟเวอร์)
    const notOwn = q.invoice_id ? sql`AND t.id <> ${q.invoice_id}` : sql``;
    const links = (rd: boolean, expr: ReturnType<typeof sql>) => sql`(SELECT ${expr} FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id
        WHERE l.from_header_id = o.header_id AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL AND t.doc_status <> 'C' AND t.deleted_at IS NULL ${notOwn} AND ${rd ? sql`t.doc_class = 'RD'` : sql`t.doc_class <> 'RD'`})`;
    const rows = (await sql`SELECT o.header_id, o.doc_class, o.doc_no, o.doc_date, o.due_date, o.price_type, o.amount, (SELECT h.vat_amount FROM doc_header h WHERE h.id = o.header_id) AS vat_amount,
        (SELECT h.vat_rate FROM doc_header h WHERE h.id = o.header_id) AS vat_rate, o.outstanding + ${own} AS outstanding, ${own} AS own,
        ${links(true, sql`coalesce(sum(l.vat_amount), 0)`)} AS rd_vat, ${links(false, sql`count(*) > 0`)} AS other_use
      FROM v_deposit_outstanding o WHERE o.company_id = ${a.companyId} AND o.module = ${q.module} AND o.${sql.ref(q.module === 'AR' ? 'customer_id' : 'supplier_id')} = ${q.party_id}
        AND (o.outstanding > 0 OR ${own} <> 0) ORDER BY o.doc_date, o.doc_no`.execute(db)).rows;
    return { rows };
  });
}
