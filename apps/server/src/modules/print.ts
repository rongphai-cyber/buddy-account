import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { bahtText, depositRefundPurpose, etaxPurposeText, fmt, receiptVatSummary, depositCreditNoteAmounts, checkApprove, checkPrint, checkUnapprove, copyMark, d, depositRefundParts, DOC_CLASSES, docMenuOf, findReport, formatDate, normalizeLayout, PRINT_BASES, printFamily, printMenu, printDefaultKey, printDefaultSlot, printTitle, receiptItemTotals, lineNameEn, PRINT_WORDS_EN, parsePromptPayId, type PrintPayInfo, RD_CREDIT_NOTE_TITLE, type ApprovalRule, type ApprovalState, type Decimal } from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, badRequest, forbidden, notFound, parse, requireCompany, type AuthContext } from '../http.js';
import { companyImages } from './company-images.js';
import { logActivity } from '../audit.js';
import { allowedFor } from './permissions.js';
import { companyAddressAt } from './company-address.js';
import { setSetting } from '../company-template.js';

const uuid = z.string().uuid();
const kindParam = z.object({ kind: z.enum(['doc', 'journal']), id: uuid });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
const scopeRe = /^[A-Z]{2,4}$/;
type Ctx = AuthContext & { companyId: string };
type Row = Record<string, string | null>;
const money = (v: unknown) => d(String(v ?? 0)).toFixed(2);
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const joinAddr = (...p: Array<string | null | undefined>) => p.map((x) => (x ?? '').trim()).filter(Boolean).join(' ');

/** หัวเอกสาร + กฎรับรองของประเภทเอกสาร/สมุดรายวัน (กรองบริษัทจาก session เสมอ) */
async function loadHead(db: Db, a: Ctx, kind: 'doc' | 'journal', id: string) {
  if (kind === 'doc') {
    const r = (await sql<Row & { print_count: number; approve_level: number | null; reprint_level: number | null; is_opening: boolean }>`
      SELECT h.*, t.code AS type_code, t.name_th AS type_name, t.name_en AS type_name_en, t.approve_level, t.approve_method, t.reprint_level
        FROM doc_header h JOIN md_doc_type t ON t.id = h.doc_type_id
       WHERE h.id = ${id} AND h.company_id = ${a.companyId} AND h.deleted_at IS NULL`.execute(db)).rows[0];
    if (!r) throw notFound('เอกสาร');
    return { row: r, scope: r.doc_class!, no: r.doc_no!, table: 'doc_header',
      rule: { approveLevel: r.approve_level ?? 0, method: r.approve_method, reprintLevel: r.reprint_level ?? 0 } as ApprovalRule,
      state: { printCount: r.print_count, approved: !!r.approved_by, cancelled: r.doc_status === 'C' } as ApprovalState };
  }
  const r = (await sql<Row & { print_count: number; approve_level: number; reprint_level: number | null }>`
    SELECT j.*, b.code AS book_code, b.name_th AS book_name, b.name_en AS book_name_en, b.approve_level, b.approve_method, b.reprint_level
      FROM gl_journal j JOIN gl_journal_book b ON b.id = j.journal_book_id
     WHERE j.id = ${id} AND j.company_id = ${a.companyId} AND j.deleted_at IS NULL`.execute(db)).rows[0];
  if (!r) throw notFound('ใบสำคัญ');
  return { row: r, scope: 'GL', no: r.voucher_no!, table: 'gl_journal',
    rule: { approveLevel: r.approve_level ?? 0, method: r.approve_method, reprintLevel: r.reprint_level ?? 0 } as ApprovalRule,
    state: { printCount: r.print_count, approved: !!r.approved_by, cancelled: r.doc_status === 'C' } as ApprovalState };
}

async function journalLines(db: Db, journalIds: string[]) {
  if (!journalIds.length) return [];
  return (await sql<Row>`SELECT l.journal_id, g.account_no AS code, g.name_th AS account_name, l.description, dp.code AS dept, l.debit, l.credit, CASE WHEN l.line_note_print THEN l.line_note END AS note
      FROM gl_journal_line l JOIN gl_account g ON g.id = l.account_id LEFT JOIN md_department dp ON dp.id = l.department_id
     WHERE l.journal_id IN (${sql.join(journalIds)}) AND l.deleted_at IS NULL ORDER BY l.journal_id, l.line_no`.execute(db)).rows
    .map((l) => ({ code: txt(l.code), name: l.description && l.description !== l.account_name ? `${l.account_name} — ${l.description}` : txt(l.account_name), dept: txt(l.dept),
      debit: d(l.debit ?? 0).isZero() ? '' : money(l.debit), credit: d(l.credit ?? 0).isZero() ? '' : money(l.credit), ...(l.note ? { note: txt(l.note) } : {}) }));
}

/**
 * กล่องรายละเอียดการชำระเงิน (เจ้าของ 07/12/2569): พร้อมเพย์ (fn.promptpay_id — ตรวจรูปแบบแล้วเท่านั้น) และบัญชีเงินฝากที่แจ้งลูกค้าโอน (fn.payment_bank)
 * ของบริษัทใน session · ชื่อบัญชี = ชื่อกิจการ · amount = ยอดใน QR (จำนวนเงินรวมทั้งสิ้น · เอกสารยกเลิก/ยอดไม่เกินศูนย์ = '' ไม่พิมพ์ QR)
 */
async function payInfo(db: Db, companyId: string, company: { name: string; name_en: string }, total: string): Promise<PrintPayInfo> {
  const set = new Map((await db.selectFrom('sys_setting').select(['key', 'value']).where('company_id', '=', companyId).where('branch_id', 'is', null).where('deleted_at', 'is', null)
    .where('key', 'in', ['fn.promptpay_id', 'fn.payment_bank']).execute()).map((r) => [r.key, typeof r.value === 'string' ? r.value : '']));
  const pp = parsePromptPayId(set.get('fn.promptpay_id'));
  const code = (set.get('fn.payment_bank') ?? '').trim();
  const b = code ? (await sql<Row>`SELECT a.name, a.branch, a.account_number, k.name_th AS bank_th, k.name_en AS bank_en FROM md_bank_account a LEFT JOIN md_bank k ON k.id = a.bank_id AND k.company_id = a.company_id
      WHERE a.company_id = ${companyId} AND a.code = ${code} AND a.deleted_at IS NULL AND a.status = 'A'`.execute(db)).rows[0] : undefined;
  const amt = d(total || 0);
  return { promptpay: pp?.value ?? '', amount: amt.gt(0) ? amt.toFixed(2) : '',
    bank: b ? { bank: txt(b.bank_th) || txt(b.name), bank_en: txt(b.bank_en), branch: txt(b.branch), number: txt(b.account_number), account_name: company.name, account_name_en: company.name_en } : null };
}

/** ข้อมูลสำหรับพิมพ์เอกสาร (รูปแบบเดียวทุกชนิดเอกสาร — แบบฟอร์มเลือกคอลัมน์/ช่องที่จะแสดง) */
async function printData(db: Db, a: Ctx, kind: 'doc' | 'journal', id: string) {
  const H = await loadHead(db, a, kind, id);
  const h = H.row;
  const co = (await sql<Row>`SELECT c.name_th, c.name_en, c.address_th, c.address_en, c.phone, c.tax_id, c.year_system, b.name AS branch_name, b.tax_branch_no, b.address AS branch_address, b.is_head_office
      FROM sys_company c LEFT JOIN sys_branch b ON b.id = ${h.branch_id ?? null} AND b.company_id = c.id WHERE c.id = ${a.companyId}`.execute(db)).rows[0]!;
  // ผู้ออกใบกำกับภาษีต้องระบุสำนักงานใหญ่/สาขาที่ (ประกาศอธิบดีฯ VAT ฉบับที่ 199) — เอกสารที่ไม่ระบุสาขา = ออกที่สำนักงานใหญ่
  const branchText = (no: string | null | undefined, head: unknown) => (no ? (head || no === '00000' ? 'สำนักงานใหญ่' : `สาขาที่ ${no}`) : '');
  // ที่อยู่ภาษาอังกฤษ (แบบฟอร์มภาษาอังกฤษ · HANDOFF 151) = ของบริษัท (สำนักงานใหญ่) — สาขาที่มีที่อยู่ของตัวเองยังไม่มีที่อยู่อังกฤษ จึงใช้ที่อยู่ไทยของสาขา
  // ที่อยู่ที่มีผล ณ วันที่เอกสาร (HANDOFF 180 — ประวัติที่อยู่สำนักงานใหญ่/สาขา) · ที่อยู่ของสาขาไม่มีภาษาอังกฤษ = แบบฟอร์มอังกฤษใช้ที่อยู่ไทยของสาขา
  const at = await companyAddressAt(db, a.companyId, txt(kind === 'journal' ? h.voucher_date : h.doc_date), h.branch_id ?? null);
  const company = { name: txt(co.name_th), name_en: txt(co.name_en), address: txt(at.address_th), address_en: at.from_branch ? '' : txt(at.address_en), phone: txt(co.phone), tax_id: txt(co.tax_id),
    branch: branchText(co.tax_branch_no, co.is_head_office) || (co.tax_id ? 'สำนักงานใหญ่' : '') };
  if (kind === 'journal') {
    const lines = await journalLines(db, [id]);
    return { kind, scope: 'GL', family: 'journal' as const, title: txt(h.book_name) || 'ใบสำคัญ', title_en: txt(h.book_name_en), doc_no: txt(h.voucher_no), doc_date: txt(h.voucher_date),
      cancelled: h.doc_status === 'C', company, party: null, fields: { remark: txt(h.description), voucher_no: txt(h.voucher_no), your_ref: txt(h.reference) },
      lines, totals: [{ label: 'รวม', value: money(h.total_debit), value2: money(h.total_credit) }], amount_text: '', payments: [], notes: [], journal: [],
      print_count: H.state.printCount, approved: H.state.approved };
  }
  const fam = printFamily(H.scope);
  const party = h.customer_id || h.supplier_id ? (await sql<Row>`SELECT p.code, p.name, p.name_en, p.address_1, p.address_2, p.address_3, p.zip_code, p.phone, p.tax_id, p.tax_branch_no, p.doc_lang
      FROM ${sql.table(h.customer_id ? 'md_customer' : 'md_supplier')} p WHERE p.id = ${h.customer_id ?? h.supplier_id} AND p.company_id = ${a.companyId}`.execute(db)).rows[0] : undefined;
  const billTo = h.bill_to_customer_id ? (await sql<Row>`SELECT code, name, name_en, address_1, address_2, address_3, zip_code, phone, tax_id, tax_branch_no, doc_lang FROM md_customer WHERE id = ${h.bill_to_customer_id} AND company_id = ${a.companyId}`.execute(db)).rows[0] : undefined;
  const pp = billTo ?? party;
  const branchNo = h.party_tax_branch_no ?? pp?.tax_branch_no ?? null;
  const partyOut = pp || h.party_name ? { code: txt(pp?.code), name: txt(h.party_name || pp?.name), address: txt(h.party_address) || joinAddr(pp?.address_1, pp?.address_2, pp?.address_3, pp?.zip_code),
    phone: txt(pp?.phone), tax_id: txt(h.party_tax_id || pp?.tax_id), branch: branchNo ? (branchNo === '00000' ? 'สำนักงานใหญ่' : `สาขาที่ ${branchNo}`) : '',
    // ภาษาเอกสารของคู่ค้า (HANDOFF 210): Bill to ที่ตั้งไว้ก่อน แล้วจึงลูกค้า/ผู้จำหน่ายของเอกสาร · '' = ตามแบบฟอร์ม
    doc_lang: txt(billTo?.doc_lang || party?.doc_lang).trim(),
    // ชื่อภาษาอังกฤษในแฟ้ม (HANDOFF 212 · แผ่นอังกฤษ printPartyName) — เฉพาะเมื่อชื่อบนเอกสารเป็นชื่อในแฟ้ม (ชื่อที่คีย์ต่างไป เช่น ลูกค้าเงินสด = ไม่ส่ง)
    name_en: pp && (!txt(h.party_name).trim() || txt(h.party_name).trim() === txt(pp.name).trim()) ? txt(pp.name_en).trim() : '' } : null;
  const look = async (table: string, idv: string | null | undefined, cols = 'code, name_th AS name') => (idv ? (await sql<Row>`SELECT ${sql.raw(cols)} FROM ${sql.table(table)} WHERE id = ${idv} AND company_id = ${a.companyId}`.execute(db)).rows[0] : undefined);
  const [slm, dept, wh, toWh, bank, toBank, jnl] = await Promise.all([look('md_salesperson', h.salesperson_id, 'code, name'), look('md_department', h.department_id), look('md_warehouse', h.warehouse_id),
    look('md_warehouse', h.to_warehouse_id), look('md_bank_account', h.bank_account_id, 'code, name'), look('md_bank_account', h.to_bank_account_id, 'code, name'),
    h.journal_id ? (await sql<Row>`SELECT voucher_no FROM gl_journal WHERE id = ${h.journal_id} AND company_id = ${a.companyId}`.execute(db)).rows[0] : undefined]);
  const nm = (x?: Row) => (x ? [x.code, x.name].filter(Boolean).join(' ') : '');
  const fields: Record<string, string> = {
    due_date: txt(h.due_date), credit_days: txt(h.credit_days), your_ref: txt(h.your_ref), ref_no: txt(h.ref_no), salesperson: nm(slm), department: nm(dept),
    delivery_date: txt(h.delivery_date), ship_via: txt(h.ship_via_code), payment_terms: txt(h.payment_terms), appointment_date: txt(h.appointment_date),
    warehouse: nm(wh), to_warehouse: nm(toWh), bank_account: nm(bank), to_bank_account: nm(toBank), voucher_no: txt(jnl?.voucher_no), remark: txt(h.remark),
    // ใบเสร็จ/ใบสำคัญจ่าย: วันที่รับ/จ่ายเงินจริง เมื่อไม่ตรงวันที่เอกสาร (วันที่ภาษีถึงกำหนดของภาษีเกณฑ์เงินสด)
    payment_date: h.payment_date && txt(h.payment_date).slice(0, 10) !== txt(h.doc_date).slice(0, 10) ? txt(h.payment_date).slice(0, 10) : '',
  };

  /** ชื่อสินค้า/บริการ (หรือชื่อบัญชี) และหน่วยภาษาอังกฤษจากแฟ้ม สำหรับแผ่นอังกฤษ (เจ้าของ 07/12/2569 · printLineText) — รายละเอียดที่คีย์เปลี่ยนเองไม่ส่ง */
  const enOf = (desc: string | null | undefined, th: string | null | undefined, en: string | null | undefined, unitEn: string | null | undefined, free: boolean) => {
    const name = lineNameEn(desc, th, en);
    return { ...(name ? { name_en: name + (free ? ` ${PRINT_WORDS_EN.free}` : '') } : {}), ...(txt(unitEn).trim() ? { unit_en: txt(unitEn).trim() } : {}) };
  };
  let lines: Array<Record<string, string>> = [];
  /** ใบเสร็จ: รายการสินค้า/บริการของทุกบิลที่ชำระ (แบบฟอร์มเลือกแสดงแทนเลขที่บิล) */
  let detail: Array<Record<string, string>> | undefined;
  /** ใบเสร็จแบบรายการสินค้า (HANDOFF 153): แถวสินค้า/บริการของบิล + ยอดรวมตามบิลเดิม (ItemTotals) */
  let receiptItems: Array<Record<string, string>> | undefined;
  let payHistory: Array<{ bill_no: string; doc_no: string; date: string; amount: string; current?: boolean; remaining?: string; bill_total?: string }> = [];
  let settleRows: Row[] = [];
  let itemTotals: Array<{ label: string; value: string }> | undefined;
  /** ใบเสร็จรับเงิน/ใบกำกับภาษี: ตัดบิลภาษีเกณฑ์เงินสด (ค่าบริการ — ภาษีถึงกำหนดเมื่อรับเงิน) */
  // ฐานภาษี = ยอดชำระของบิลที่มีภาษีถึงกำหนด − ภาษี (ตรงกับรายการภาษีขายของใบเสร็จ vat.ts syncVatEntries) · บิลที่ไม่มีภาษีแสดงแยก
  let vatDue = d(0), paidTotal = d(0), vatBase = d(0);
  const vatRates = new Set<string>();
  if (fam === 'settle') {
    const sr = (await sql<Row>`SELECT i.id, i.doc_no, i.doc_date, i.due_date, i.doc_class, i.net_amount, i.vat_rate, i.exempt_amount, i.zero_rate_amount, s.amount, s.vat_amount, s.express_rectype, CASE WHEN s.line_note_print THEN s.line_note END AS note,
          i.amount AS inv_amount, i.discount_amount AS inv_discount, i.discount_text AS inv_discount_text, i.amount_after_discount AS inv_after, i.deposit_amount AS inv_deposit, i.price_type AS inv_price_type,
          i.taxable_amount AS inv_taxable, i.vat_amount AS inv_vat, i.vat_basis AS inv_vat_basis
        FROM doc_settlement s JOIN doc_header i ON i.id = s.invoice_header_id
        WHERE s.payment_header_id = ${id} AND s.deleted_at IS NULL ORDER BY i.doc_date, i.doc_no`.execute(db)).rows;
    // ยอดภาษีชุดเดียวกับ e-Tax T03 (receiptVatSummary · core)
    const sum = receiptVatSummary(sr.map((r) => ({ amount: r.amount ?? 0, vat: r.vat_amount, inv_net: r.net_amount, inv_exempt: r.exempt_amount, inv_zero: r.zero_rate_amount, vat_rate: r.vat_rate, rectype: r.express_rectype })));
    vatDue = sum.vat; paidTotal = sum.paid; vatBase = sum.base;
    for (const x of sum.rates) vatRates.add(x);
    const billRow = (r: Row, i: number) => ({ no: String(i + 1), code: txt(r.doc_no), ref_date: txt(r.doc_date), due_date: txt(r.due_date), name: DOC_CLASSES[r.doc_class ?? '']?.label ?? '', ref_amount: money(r.net_amount), amount: money(r.amount) });
    lines = sr.map((r, i) => ({ ...billRow(r, i), ...(r.note ? { note: txt(r.note) } : {}) }));
    const items = sr.length ? (await sql<Row>`SELECT l.header_id, it.code AS item_code, it.name_th AS item_name, it.name_en AS item_name_en, l.description, l.qty, u.name_th AS unit, u.name_en AS unit_en, l.unit_price, l.discount_text, l.line_amount, l.is_free, CASE WHEN l.line_note_print THEN l.line_note END AS note
        FROM doc_line l LEFT JOIN md_item it ON it.id = l.item_id LEFT JOIN md_unit u ON u.id = l.unit_id
       WHERE l.header_id IN (${sql.join(sr.map((r) => r.id))}) AND l.deleted_at IS NULL AND l.line_kind <> 'K' ORDER BY l.line_no`.execute(db)).rows : [];
    detail = sr.flatMap((r, i) => [{ ...billRow(r, i), kind: 'bill', name: `${DOC_CLASSES[r.doc_class ?? '']?.label ?? ''}${d(r.amount ?? 0).lt(d(r.net_amount ?? 0)) ? ' (ชำระบางส่วน)' : ''}` },
      ...items.filter((l) => l.header_id === r.id).map((l) => ({ kind: 'item', no: '', code: txt(l.item_code), ref_date: '', due_date: '', amount: '', ref_amount: money(l.line_amount),
        name: [txt(l.description), l.qty !== null && !d(l.qty).isZero() ? `${d(l.qty).toString()} ${txt(l.unit)} × ${l.unit_price !== null ? fmt(l.unit_price) : ''}`.trim() : ''].filter(Boolean).join('  '), ...(l.note ? { note: txt(l.note) } : {}) }))]);
    // HANDOFF 153 (เจ้าของ: ใบเสร็จแสดงรายละเอียดสินค้าของ Invoice ยอดแต่ละแถว ยอดรวมใหม่ตาม invoice เดิม · เลขที่บิลเป็นเอกสารอ้างอิง):
    // รายการสินค้า/บริการของทุกบิลเป็นแถวปกติ (คอลัมน์แบบใบแจ้งหนี้) · บิลไม่มีรายการ (ยกมา) = หนึ่งแถว · ใบลดหนี้ที่นำมาหัก = หนึ่งแถวยอดลบ
    const sign = (r: Row) => (r.express_rectype === '5' ? -1 : 1);
    let no = 0;
    // หมายเหตุของบิล (ช่องหมายเหตุ + หมายเหตุเอกสาร ตามที่พิมพ์บนใบแจ้งหนี้) ต่อท้ายรายการของบิลนั้น — แบบฟอร์มติ๊กซ่อนได้ (show_bill_notes · เจ้าของ 08/12/2569)
    const billNotes = new Map<string, string[]>();
    if (sr.length) {
      for (const r of (await sql<Row>`SELECT id, remark FROM doc_header WHERE id IN (${sql.join(sr.map((r) => r.id))})`.execute(db)).rows) if (txt(r.remark)) billNotes.set(txt(r.id), [txt(r.remark)]);
      for (const n of (await sql<Row>`SELECT header_id, text FROM doc_note WHERE header_id IN (${sql.join(sr.map((r) => r.id))}) AND line_id IS NULL AND deleted_at IS NULL ORDER BY seq`.execute(db)).rows)
        if (txt(n.text)) billNotes.set(txt(n.header_id), [...(billNotes.get(txt(n.header_id)) ?? []), txt(n.text)]);
    }
    const withBillNote = (rows: Array<Record<string, string>>, r: Row) => {
      const bn = (billNotes.get(txt(r.id)) ?? []).join(' · ');
      return bn && rows.length ? [...rows.slice(0, -1), { ...rows[rows.length - 1]!, bill_note: bn }] : rows;
    };
    function receiptRowsOf(r: Row): Array<Record<string, string>> {
      const mine = items.filter((l) => l.header_id === r.id);
      const label = DOC_CLASSES[r.doc_class ?? '']?.label ?? '';
      if (sign(r) < 0 || !mine.length) return [{ no: String(++no), code: txt(r.doc_no), name: sign(r) < 0 ? `หัก${label} ${txt(r.doc_no)}` : `${label} ${txt(r.doc_no)}`.trim(), qty: '', unit: '', price: '', disc: '', amount: d(r.net_amount ?? 0).times(sign(r)).toFixed(2) }];
      return mine.map((l) => ({ no: String(++no), code: txt(l.item_code), name: txt(l.description) + (l.is_free ? ' (ของแถม)' : ''), ...(l.note ? { note: txt(l.note) } : {}),
        ...enOf(l.description, l.item_name, l.item_name_en, l.unit_en, !!l.is_free),
        qty: l.qty !== null && !d(l.qty).isZero() ? d(l.qty).toString() : '', unit: txt(l.unit), price: l.unit_price !== null && !d(l.unit_price).isZero() ? d(l.unit_price).toFixed(2) : '',
        disc: txt(l.discount_text), amount: money(l.line_amount) }));
    }
    receiptItems = sr.flatMap((r) => withBillNote(receiptRowsOf(r), r));
    // ประวัติรับ/จ่ายชำระของบิล (เจ้าของ 08/12/2569): บิลที่เคยชำระบางส่วนก่อนใบนี้ หรือยังค้างหลังใบนี้ — เลขที่ วันที่ จำนวนเงิน + คงค้าง
    const posBills = sr.filter((r) => sign(r) > 0);
    const prior = posBills.length ? (await sql<Row>`SELECT s.invoice_header_id, p.doc_no, coalesce(p.payment_date, p.doc_date) AS pay_date, s.amount
        FROM doc_settlement s JOIN doc_header p ON p.id = s.payment_header_id
       WHERE s.company_id = ${a.companyId} AND s.invoice_header_id IN (${sql.join(posBills.map((r) => r.id))}) AND s.payment_header_id <> ${id} AND s.deleted_at IS NULL
         AND p.deleted_at IS NULL AND p.doc_status <> 'C' AND (p.doc_date, p.doc_no) < (${h.doc_date}::date, ${h.doc_no})
       ORDER BY 3, p.doc_no`.execute(db)).rows : [];
    const myDate = txt(h.payment_date || h.doc_date).slice(0, 10);
    payHistory = posBills.flatMap((r) => {
      const mine = prior.filter((x) => x.invoice_header_id === r.id);
      const left = d(r.net_amount ?? 0).minus(mine.reduce((t, x) => t.plus(d(x.amount ?? 0)), d(0))).minus(d(r.amount ?? 0));
      if (!mine.length && !left.gt(0)) return [];
      return [...mine.map((x) => ({ bill_no: txt(r.doc_no), doc_no: txt(x.doc_no), date: txt(x.pay_date).slice(0, 10), amount: money(x.amount) })),
        { bill_no: txt(r.doc_no), doc_no: txt(h.doc_no), date: myDate, amount: money(r.amount), current: true, remaining: left.toFixed(2), bill_total: money(r.net_amount) }];
    });
    // เลขที่บิลที่ชำระ = เอกสารอ้างอิงที่หัวเอกสาร (วันที่ ISO — หน้าจอพิมพ์ตามระบบปีของบริษัท) · ชำระไม่เต็มบิล = ชำระบางส่วน
    fields.ref_docs = sr.map((r) => `${txt(r.doc_no)} (${txt(r.doc_date).slice(0, 10)})${sign(r) > 0 && d(r.amount ?? 0).lt(d(r.net_amount ?? 0)) ? ' ชำระบางส่วน' : ''}`).join(', ');
    settleRows = sr;
  } else if (fam === 'bill') {
    lines = (await sql<Row>`SELECT i.doc_no, i.doc_date, i.due_date, i.doc_class, b.amount FROM doc_bill_item b JOIN doc_header i ON i.id = b.invoice_header_id
        WHERE b.bill_header_id = ${id} AND b.deleted_at IS NULL ORDER BY i.doc_date, i.doc_no`.execute(db)).rows
      .map((r, i) => ({ no: String(i + 1), code: txt(r.doc_no), ref_date: txt(r.doc_date), due_date: txt(r.due_date), name: DOC_CLASSES[r.doc_class ?? '']?.label ?? '', amount: money(r.amount) }));
  } else {
    const rows = (await sql<Row & { is_free: boolean }>`SELECT l.id AS line_id, l.line_kind, it.code AS item_code, it.name_th AS item_name, it.name_en AS item_name_en, g.account_no, g.name_th AS account_name, g.name_en AS account_name_en,
          l.description, w.code AS wh, l.qty, u.name_th AS unit, u.name_en AS unit_en,
          l.unit_price, l.discount_text, l.line_amount, l.cost_unit, l.cost_amount, l.is_free, dp.code AS dept, CASE WHEN l.line_note_print THEN l.line_note END AS note
        FROM doc_line l LEFT JOIN md_item it ON it.id = l.item_id LEFT JOIN gl_account g ON g.id = l.account_id LEFT JOIN md_warehouse w ON w.id = l.warehouse_id
        LEFT JOIN md_unit u ON u.id = l.unit_id LEFT JOIN md_department dp ON dp.id = l.department_id
       WHERE l.header_id = ${id} AND l.deleted_at IS NULL AND l.line_kind <> 'K' ORDER BY l.line_no`.execute(db)).rows;
    const stockCost = fam === 'stock';
    lines = rows.map((r, i) => ({
      no: String(i + 1), code: txt(r.item_code || r.account_no), name: txt(r.description || r.account_name) + (r.is_free ? ' (ของแถม)' : ''), ...(r.note ? { note: txt(r.note) } : {}), wh: txt(r.wh), dept: txt(r.dept),
      ...(r.item_code ? enOf(r.description, r.item_name, r.item_name_en, r.unit_en, r.is_free) : enOf(r.description, r.account_name, r.account_name_en, r.unit_en, r.is_free)),
      qty: r.qty !== null && !d(r.qty).isZero() ? d(r.qty).toString() : '', unit: txt(r.unit),
      price: stockCost ? (r.cost_unit ? d(r.cost_unit).toFixed(2) : '') : r.unit_price !== null && !d(r.unit_price).isZero() ? d(r.unit_price).toFixed(2) : '',
      disc: txt(r.discount_text), amount: stockCost ? (r.cost_amount ? money(r.cost_amount) : '') : money(r.line_amount),
    }));
    if (!lines.length && fam === 'bank') lines = [{ no: '1', code: '', name: txt(h.remark) || txt(h.type_name), amount: money(h.net_amount ?? h.amount) }];
  }
  const nzv = (v: unknown) => !d(String(v ?? 0)).isZero();
  // มัดจำรับที่ใช้ (05/11/2569): ใบคืนเงินมัดจำพิมพ์ใบมัดจำที่คืนเป็นรายการ · ใบเสร็จพิมพ์เป็นวิธีชำระ "หักเงินมัดจำ"
  const depUsed = H.scope === 'RD' || H.scope === 'RE' ? (await sql<Row>`SELECT f.id, f.doc_no, f.doc_date, l.amount, l.vat_amount, f.price_type, f.net_amount AS dep_net, f.vat_amount AS dep_vat FROM doc_link l JOIN doc_header f ON f.id = l.from_header_id
      WHERE l.company_id = ${a.companyId} AND l.to_header_id = ${id} AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL ORDER BY f.doc_date, f.doc_no`.execute(db)).rows : [];
  // ใบคืนเงินมัดจำที่มี VAT = ใบลดหนี้ (ม.86/10 · 06/11/2569): ใบกำกับภาษีเดิม (ใบมัดจำ) เลขที่ วันที่ มูลค่า · มูลค่าเดิม ที่ถูกต้อง ผลต่าง ภาษีของผลต่าง · เหตุผล
  const rdVat = H.scope === 'RD' && nzv(h.vat_amount);
  const ys = co.year_system === 'C' ? 'C' : 'B';
  const fdate = (v: unknown) => formatDate(txt(v).slice(0, 10), ys);
  let cn: { orig: Decimal; before: Decimal; diff: Decimal } | null = null;
  if (H.scope === 'RD' && rdVat) {
    // ลดหนี้ครั้งก่อนของใบมัดจำเดียวกัน (ใบคืนเงินที่ยังใช้ ลงก่อนใบนี้) → มูลค่าที่ถูกต้อง = เดิม − ลดครั้งก่อน − ผลต่างของใบนี้
    const prior = (await sql<Row>`SELECT l.amount, l.vat_amount, f.price_type FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id JOIN doc_header f ON f.id = l.from_header_id
        WHERE l.company_id = ${a.companyId} AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL AND t.doc_class = 'RD' AND t.doc_status <> 'C' AND t.deleted_at IS NULL AND t.id <> ${id}
          AND l.from_header_id IN (${sql.join(depUsed.map((r) => r.id))}) AND (t.doc_date, t.doc_no) < (${h.doc_date}::date, ${h.doc_no})`.execute(db)).rows;
    // มูลค่าเดิม/ลดครั้งก่อน/ผลต่าง ชุดเดียวกับ e-Tax 81 (depositCreditNoteAmounts · core)
    const link = (r: Row) => ({ amount: r.amount ?? 0, vat: r.vat_amount ?? 0, price_type: r.price_type });
    cn = depositCreditNoteAmounts({ deposits: depUsed.map((r) => ({ ...link(r), dep_net: r.dep_net ?? 0, dep_vat: r.dep_vat ?? 0 })), prior: prior.map(link) });
    lines = depUsed.map((r, i) => {
      const p = depositRefundParts(r.amount ?? 0, r.price_type, r.vat_amount ?? 0);
      return { no: String(i + 1), code: txt(r.doc_no), qty: '', amount: p.paid.toFixed(2),
        name: `ใบกำกับภาษีเดิม ${txt(r.doc_no)} ลงวันที่ ${fdate(r.doc_date)} มูลค่า ${d(r.dep_net ?? 0).minus(d(r.dep_vat ?? 0)).toFixed(2)} ภาษี ${money(r.dep_vat)} — ลดมูลค่า ${p.base.toFixed(2)} ภาษี ${p.vat.toFixed(2)}` };
    });
    fields.ref_invoice = depUsed.map((r) => `${txt(r.doc_no)} ลงวันที่ ${fdate(r.doc_date)}`).join(', ');
    // รหัสเหตุผล e-Tax ที่เลือก (ใบเดิม = CDNS04 · HANDOFF ข้อ 90) ต่อด้วยข้อความเหตุผล
    fields.remark = `เหตุผลที่ลดหนี้: ${etaxPurposeText(depositRefundPurpose(txt(h.etax_purpose_code)))} — ${txt(h.remark)}`;
  } else if (H.scope === 'RD') lines = depUsed.map((r, i) => ({ no: String(i + 1), code: txt(r.doc_no), name: `คืนเงินมัดจำ ${txt(r.doc_no)} ลงวันที่ ${txt(r.doc_date)}`, qty: '', amount: money(r.amount) }));
  // วิธีรับ/จ่ายชำระ (เจ้าของ 07/12/2569): มัดจำ · เงินสด · วิธีอื่น · ภาษีหัก ณ ที่จ่าย · ค่าบริการแพลตฟอร์ม — รวมแล้ว = ยอดหนี้ที่ตัดชำระ (payments_total)
  type PayRow = { method: string; ref: string; date: string; amount: string; kind?: 'wht' | 'fee' };
  const payments: PayRow[] = (await sql<Row>`SELECT m.name_th AS method, p.reference_no, p.amount, c.cheque_no, c.cheque_date, c.bank_branch FROM doc_payment p
      LEFT JOIN md_payment_method m ON m.id = p.payment_method_id LEFT JOIN fin_cheque c ON c.id = p.cheque_id
     WHERE p.header_id = ${id} AND p.deleted_at IS NULL ORDER BY p.line_no`.execute(db)).rows
    .map((p) => ({ method: txt(p.method), ref: txt(p.cheque_no || p.reference_no), date: txt(p.cheque_date), amount: money(p.amount) }));
  if (H.scope === 'RE') payments.unshift(...depUsed.map((r) => ({ method: 'หักเงินมัดจำ', ref: txt(r.doc_no), date: txt(r.doc_date), amount: money(r.amount) })));
  const notes = (await sql<{ text: string }>`SELECT text FROM doc_note WHERE header_id = ${id} AND line_id IS NULL AND deleted_at IS NULL ORDER BY seq`.execute(db)).rows.map((n) => n.text);
  const jl = h.journal_id ? await journalLines(db, [h.journal_id]) : [];

  const nz = (v: unknown) => !d(String(v ?? 0)).isZero();
  // ใบเสร็จ/จ่ายชำระ: ส่วนที่รับ/จ่ายเป็นเงินสดอยู่ที่หัวเอกสาร (cash_amount) — พิมพ์เป็นแถวแรกต่อจากมัดจำ
  if (fam === 'settle' && nz(h.cash_amount)) payments.splice(H.scope === 'RE' ? depUsed.length : 0, 0, { method: 'เงินสด', ref: '', date: '', amount: money(h.cash_amount) });
  const totals: Array<{ label: string; value: string }> = [];
  // ใบเพิ่มหนี้/ใบลดหนี้ (ประมวลรัษฎากร ม.86/9 86/10 · คู่มือ S-PU-04a): พิมพ์ใบกำกับเดิม มูลค่าตามใบกำกับเดิม มูลค่าที่ถูกต้อง และผลต่าง
  if (fam === 'trade' && ['CN', 'DR', 'DN', 'CP'].includes(H.scope) && h.ref_no) {
    // มูลค่าไม่รวม VAT = ยอดสุทธิ − VAT (ใช้ได้ทุกประเภทราคา)
    const base = (x: Row) => d(String(x.net_amount ?? 0)).minus(d(String(x.vat_amount ?? 0)));
    const ref = (await sql<Row>`SELECT doc_no, doc_date::text AS doc_date, net_amount, vat_amount FROM doc_header
        WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND doc_no = ${h.ref_no} AND doc_class IN (${sql.join(h.module === 'AR' ? ['IV', 'HS'] : ['RR', 'HP'])})
          AND ${h.customer_id ? sql`customer_id = ${h.customer_id}` : sql`supplier_id = ${h.supplier_id}`} ORDER BY doc_date DESC LIMIT 1`.execute(db)).rows[0];
    fields.ref_invoice = `${txt(h.ref_no)}${h.ref_date ? ` ลงวันที่ ${h.ref_date}` : ''}`;
    if (ref) {
      const orig = base(ref), diff = base(h);
      const correct = ['CN', 'DN'].includes(H.scope) ? orig.minus(diff) : orig.plus(diff);
      totals.push({ label: 'มูลค่าสินค้าตามใบกำกับเดิม', value: orig.toFixed(2) }, { label: 'มูลค่าที่ถูกต้อง', value: correct.toFixed(2) }, { label: 'ผลต่าง', value: diff.toFixed(2) });
    }
  }
  if (fam === 'trade') {
    // HANDOFF 152 (เจ้าของ: ไม่มีส่วนลด รวมเงินกับมูลค่าสินค้า/บริการ ยอดเท่ากัน ให้เหลือบรรทัดเดียว):
    // มูลค่าสินค้า/บริการ = มูลค่าไม่รวม VAT เสมอ (ราคารวม VAT: มูลค่าที่คิด VAT − VAT · ม.86/4 แยกภาษีออกจากมูลค่าสินค้า)
    // ไม่มีส่วนลด/มัดจำ แล้ว "รวมเงิน" เท่ากับบรรทัดอื่น (แยก VAT = มูลค่าสินค้า/บริการ · รวม VAT/ไม่มี VAT = จำนวนเงินรวมทั้งสิ้น) = ไม่พิมพ์ "รวมเงิน"
    const value = h.price_type === '1' ? d(String(h.taxable_amount ?? 0)).minus(d(String(h.vat_amount ?? 0))) : d(String(h.taxable_amount ?? 0));
    const amt = d(String(h.amount ?? 0));
    const sumDup = !nz(h.discount_amount) && !nz(h.deposit_amount) && (amt.eq(d(String(h.net_amount ?? 0))) || (h.price_type !== '0' && amt.eq(value)));
    if (!sumDup) totals.push({ label: 'รวมเงิน', value: money(h.amount) });
    if (nz(h.discount_amount)) totals.push({ label: `ส่วนลด ${txt(h.discount_text)}`.trim(), value: money(h.discount_amount) }, { label: 'หลังหักส่วนลด', value: money(h.amount_after_discount) });
    if (nz(h.deposit_amount)) totals.push({ label: 'หักเงินมัดจำ', value: money(h.deposit_amount) });
    if (h.price_type !== '0') totals.push({ label: 'มูลค่าสินค้า/บริการ', value: value.toFixed(2) }, { label: `ภาษีมูลค่าเพิ่ม ${d(h.vat_rate ?? 0).toString()}%`, value: money(h.vat_amount) });
    totals.push({ label: 'จำนวนเงินรวมทั้งสิ้น', value: money(h.net_amount) });
  } else if (fam === 'settle') {
    type T = { label: string; value: string };
    const adjBefore: T[] = [], adjAfter: T[] = [], vatBlock: T[] = [];
    if (nz(h.cash_discount_amount)) adjBefore.push({ label: 'ส่วนลดเงินสด', value: money(h.cash_discount_amount) });
    if (nz(h.interest_amount)) adjBefore.push({ label: 'ดอกเบี้ย', value: money(h.interest_amount) });
    if (nz(h.fx_amount)) adjBefore.push({ label: d(h.fx_amount).gt(0) ? 'กำไรจากอัตราแลกเปลี่ยน' : 'ขาดทุนจากอัตราแลกเปลี่ยน', value: money(d(h.fx_amount).abs()) });
    // ใบเสร็จรับเงิน/ใบกำกับภาษี (ม.86/4 (6)): ภาษีแยกจากมูลค่า + อัตรา · มูลค่าที่ไม่มีภาษี (ค่าเช่าที่อยู่อาศัย ค่าปรับ) แยกบรรทัด
    // HANDOFF 153: บิลขายสินค้าที่ออกใบกำกับภาษีไปแล้ว (VAT เกณฑ์สิทธิ) = "ชำระตามใบกำกับภาษีที่ออกแล้ว" ไม่ใช่ "มูลค่าที่ไม่มีภาษี" — ใบกำกับภาษีฉบับนี้มีผลเฉพาะส่วนเกณฑ์เงินสด
    const issued = settleRows.filter((r) => d(r.vat_amount ?? 0).isZero() && !d(r.inv_vat ?? 0).isZero() && r.inv_vat_basis !== '2')
      .reduce((s, r) => s.plus(d(r.amount ?? 0).times(r.express_rectype === '5' ? -1 : 1)), d(0));
    if (!vatDue.isZero()) {
      const nonVat = paidTotal.minus(vatBase).minus(vatDue).minus(issued);
      const rate = vatRates.size === 1 ? ` ${[...vatRates][0]}%` : '';
      vatBlock.push({ label: nonVat.isZero() && issued.isZero() ? 'มูลค่าสินค้า/บริการ' : 'มูลค่าสินค้า/บริการที่มีภาษีมูลค่าเพิ่ม', value: vatBase.toFixed(2) }, { label: `ภาษีมูลค่าเพิ่ม${rate}`, value: vatDue.toFixed(2) });
      if (!issued.isZero()) vatBlock.push({ label: 'ชำระตามใบกำกับภาษีที่ออกแล้ว', value: issued.toFixed(2) });
      if (!nonVat.isZero()) vatBlock.push({ label: 'มูลค่าที่ไม่มีภาษีมูลค่าเพิ่ม', value: nonVat.toFixed(2) });
    }
    // ภาษีหัก ณ ที่จ่าย/ค่าบริการแพลตฟอร์ม พิมพ์ใต้วิธีรับชำระ ไม่อยู่ในยอดรวม (เจ้าของ 07/12/2569 — ยอดสุทธิ = ยอดหนี้ที่ตัดชำระ)
    if (nz(h.wht_amount)) payments.push({ method: 'ภาษีหัก ณ ที่จ่าย', ref: '', date: '', amount: money(h.wht_amount), kind: 'wht' });
    // รายการที่แพลตฟอร์มหักก่อนโอน (ค่าบริการ + VAT ในประเทศ)
    const fee = d((await sql<{ v: string }>`SELECT coalesce(sum(amount + CASE WHEN vat_type = '1' THEN vat_amount ELSE 0 END), 0) AS v FROM doc_charge WHERE header_id = ${id} AND company_id = ${a.companyId} AND deleted_at IS NULL`.execute(db)).rows[0]!.v);
    if (!fee.isZero()) payments.push({ method: PLATFORM_FEE_LABEL, ref: '', date: '', amount: fee.toFixed(2), kind: 'fee' });
    totals.push({ label: 'รวมยอดชำระ', value: lines.reduce((s, l) => s.plus(d(l.amount || 0)), d(0)).toFixed(2) }, ...adjBefore, ...vatBlock, ...adjAfter, { label: 'ยอดสุทธิ', value: money(h.net_amount) });
    if (receiptItems) itemTotals = receiptItemTotals(settleRows as unknown as Parameters<typeof receiptItemTotals>[0], { paid: paidTotal, vatDue, issued, net: d(String(h.net_amount ?? 0)), vatBlock, adjBefore, adjAfter });
  } else if (fam === 'stock') {
    if (lines.some((l) => l.amount)) totals.push({ label: 'รวมมูลค่า', value: lines.reduce((s, l) => s.plus(d(l.amount || 0)), d(0)).toFixed(2) });
  } else if (cn) {
    totals.push({ label: 'มูลค่าตามใบกำกับภาษีเดิม', value: cn.orig.toFixed(2) }, ...(cn.before.isZero() ? [] : [{ label: 'ลดหนี้ครั้งก่อน', value: cn.before.toFixed(2) }]),
      { label: 'มูลค่าที่ถูกต้อง', value: cn.orig.minus(cn.before).minus(cn.diff).toFixed(2) }, { label: 'ผลต่าง', value: cn.diff.toFixed(2) },
      { label: `ภาษีมูลค่าเพิ่มของผลต่าง ${d(h.vat_rate ?? 0).toString()}%`, value: money(h.vat_amount) }, { label: 'รวมเงินคืนทั้งสิ้น', value: money(h.net_amount) });
  } else {
    if (nz(h.vat_amount)) totals.push({ label: 'มูลค่าก่อนภาษี', value: money(h.taxable_amount) }, { label: 'ภาษีมูลค่าเพิ่ม', value: money(h.vat_amount) });
    if (nz(h.wht_amount)) totals.push({ label: 'ภาษีหัก ณ ที่จ่าย', value: money(h.wht_amount) });
    totals.push({ label: 'รวมทั้งสิ้น', value: money(nz(h.net_amount) ? h.net_amount : h.amount) });
  }
  const net = totals.at(-1)?.value ?? '0';
  // ใบเสร็จ 2 แบบ (ข้อกำหนดเจ้าของ 31/10/2569): ใบเสร็จรับเงิน (ใบกำกับภาษีออกตอนขายแล้ว) · ใบเสร็จรับเงิน/ใบกำกับภาษี (ภาษีเกณฑ์เงินสด ถึงกำหนดเมื่อรับเงิน)
  const receiptTax = H.scope === 'RE' && !vatDue.isZero();
  // ชื่อเอกสารที่พิมพ์ (04/11/2569 แบบฟอร์มมืออาชีพ): ประเภทเอกสารชื่อทั่วไป "ขายเงินเชื่อ" → "ใบแจ้งหนี้/ใบกำกับภาษี" ฯลฯ · ชื่อที่บริษัทตั้งเองคงเดิม
  // บิลภาษีเกณฑ์เงินสด (vat_basis 2 · ค่าบริการ): ใบกำกับภาษีคือใบเสร็จตอนรับเงิน (docs/19 ข้อ 3 4) — บิลพิมพ์ "ใบแจ้งหนี้" ไม่มีคำว่าใบกำกับภาษี
  // (ออกใบกำกับภาษีก่อนรับเงิน = ภาษีถึงกำหนดทันที ม.78/1)
  const std = printTitle(H.scope, txt(h.type_name), txt(h.type_name_en), nz(h.vat_amount) && h.vat_basis !== '2');
  // ใบคืนเงินมัดจำที่มี VAT ต้องมีคำว่า "ใบลดหนี้" เสมอ (แม้บริษัทตั้งชื่อประเภทเอกสารเอง)
  const title = H.scope === 'RE' ? (receiptTax ? 'ใบเสร็จรับเงิน/ใบกำกับภาษี' : 'ใบเสร็จรับเงิน') : H.scope === 'PS' ? 'ใบสำคัญจ่าย' : rdVat ? RD_CREDIT_NOTE_TITLE : std.th || DOC_CLASSES[H.scope]?.label || 'เอกสาร';
  const titleEn = H.scope === 'RE' ? (receiptTax ? 'RECEIPT / TAX INVOICE' : 'RECEIPT') : H.scope === 'PS' ? 'PAYMENT VOUCHER' : rdVat ? 'CREDIT NOTE / DEPOSIT REFUND' : std.en;
  const pay = await payInfo(db, a.companyId, company, h.doc_status === 'C' ? '0' : net);
  // แถวรวมวิธีรับ/จ่ายชำระ พิมพ์เมื่อรวมแล้วเท่ากับยอดหนี้ที่ตัดชำระจริง (มีส่วนลดเงินสด/ดอกเบี้ย = ไม่เท่า ไม่พิมพ์แถวรวม)
  const payTotal = payments.reduce((s, p) => s.plus(d(p.amount || 0)), d(0));
  return { kind, scope: H.scope, family: fam, title, title_en: titleEn, doc_no: txt(h.doc_no), doc_date: txt(h.doc_date), receipt_tax: receiptTax, ...(detail ? { detail } : {}), pay,
    ...(receiptItems ? { items: receiptItems, item_totals: itemTotals } : {}),
    ...(payHistory.length ? { pay_history: payHistory } : {}),
    cancelled: h.doc_status === 'C', company, party: partyOut, fields, lines, totals, amount_text: fam === 'stock' ? '' : bahtText(net), payments,
    ...(fam === 'settle' && payTotal.eq(d(String(h.net_amount ?? 0))) ? { payments_total: payTotal.toFixed(2) } : {}), notes, journal: jl,
    print_count: H.state.printCount, approved: H.state.approved, source_system: txt(h.source_system) || null };
}

/** พิมพ์เอกสาร (S-RD-01 · S-UI-08/09/10) · รับรองเอกสาร (S-UI-11/12 · S-GL-10) · รายละเอียดแฟ้มข้อมูล (S-RD-06) · แบบฟอร์ม (S-RD-02) · รายงานของผู้ใช้ (S-RD-03/04) */
const PLATFORM_FEE_LABEL = 'หักค่าบริการแพลตฟอร์ม';

export function printRoutes(app: FastifyInstance, db: Db) {
  const formsOf = async (a: Ctx, scope: string) => (await db.selectFrom('sys_print_form').select(['slot', 'name', 'base', 'layout', 'status', 'updated_at'])
    .where('company_id', '=', a.companyId).where('scope', '=', scope).where('deleted_at', 'is', null).orderBy('slot').execute())
    .map((f) => ({ ...f, layout: typeof f.layout === 'string' ? JSON.parse(f.layout) : f.layout }));
  // แบบฟอร์มที่ปุ่มพิมพ์ใช้ประจำของบริษัทใน session (ค่าตั้ง rp.print_default.<ชนิด>)
  const defaultSetting = async (a: Ctx, scope: string) => (await db.selectFrom('sys_setting').select('value').where('company_id', '=', a.companyId).where('branch_id', 'is', null)
    .where('key', '=', printDefaultKey(scope)).where('deleted_at', 'is', null).executeTakeFirst())?.value ?? null;

  app.get('/api/v1/print/:kind/:id', async (req) => {
    const a = requireCompany(req);
    const { kind, id } = parse(kindParam, req.params);
    const data = await printData(db, a, kind, id);
    const H = await loadHead(db, a, kind, id);
    const forms = printMenu(data.scope, await formsOf(a, data.scope), data.title);
    return { data, forms, default_slot: printDefaultSlot(forms, await defaultSetting(a, data.scope)), rule: H.rule, block: checkPrint(H.rule, H.state, a.approvalLevel, a.isAdmin), images: await companyImages(db, a.companyId) };
  });

  /**
   * เอกสารสำหรับพิมพ์ให้ระบบอื่น (HANDOFF ข้อ 87 · docs/19 ข้อ 3): WTS-Living ดึงใบเสร็จรับเงิน/ใบกำกับภาษี (RE) ของ Buddy ไปพิมพ์ PDF ให้ผู้เช่า
   * - กุญแจ API เท่านั้น · บริษัทของกุญแจ · X-Source-System ต้องตรงระบบที่ผูกกับกุญแจ (ถ้าผูก)
   * - doc_scope S (ค่าเริ่มต้น) = เฉพาะเอกสารที่ระบบเดียวกันส่งเข้ามา (อื่น ๆ ตอบ 404 เหมือนไม่มีเอกสาร) · A = ทุกเอกสารของบริษัท
   * - ไม่แก้เอกสาร/บัญชี · ทำตามกฎพิมพ์ของประเภทเอกสาร (รับรองก่อนพิมพ์) · นับครั้งที่พิมพ์ + log PRINT/REPRINT (ครั้งแรก = ต้นฉบับ ต่อไป = สำเนา)
   */
  app.get('/api/v1/docs/:id/print', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    if (!a.apiKeyId) throw badRequest('API นี้ใช้กับกุญแจ API ของระบบอื่น — หน้าจอ Buddy ใช้ปุ่ม 🖨 พิมพ์ของเอกสาร');
    const key = await db.selectFrom('sys_api_key').select(['source_system', 'doc_scope']).where('id', '=', a.apiKeyId).where('company_id', '=', a.companyId).executeTakeFirstOrThrow();
    const raw = req.headers['x-source-system'];
    const sys = (Array.isArray(raw) ? raw[0] : raw)?.trim() || null;
    if (sys !== null && !/^[a-z][a-z0-9-]{1,29}$/.test(sys)) throw new AppError(400, 'BAD_SOURCE', 'X-Source-System ต้องเป็นตัวพิมพ์เล็ก a-z ตัวเลข และ - ยาว 2–30 ตัว เช่น wts-living');
    if (!sys && key.doc_scope !== 'A') throw new AppError(400, 'BAD_SOURCE', 'ส่ง X-Source-System ของระบบที่ส่งเอกสารนี้เข้ามา เช่น wts-living (docs/07)');
    if (sys && key.source_system && sys !== key.source_system) throw new AppError(403, 'SOURCE_MISMATCH', `กุญแจ API นี้ผูกกับระบบ ${key.source_system} — ใช้กุญแจของระบบ ${sys} หรือแก้ "ระบบที่ใช้กุญแจ" ที่หน้ากุญแจ API`);
    const doc = await db.selectFrom('doc_header').select(['source_system']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    // เอกสารของระบบอื่น/ที่คีย์ใน Buddy = ไม่มีให้กุญแจนี้ (ไม่บอกว่ามีอยู่)
    if (!doc || (key.doc_scope !== 'A' && doc.source_system !== sys)) throw notFound('เอกสาร');
    const H = await loadHead(db, a, 'doc', id);
    const r = await allowedFor(db, a, docMenuOf(H.scope, !!H.row.is_opening), 'print');
    if (r.screenOnly) throw forbidden('ผู้ใช้ของกุญแจนี้พิมพ์ได้เฉพาะแสดงทางจอภาพ — ให้สิทธิ์พิมพ์ออกเครื่องพิมพ์ที่ แผงควบคุม › ผู้ใช้งานและสิทธิ์');
    const why = checkPrint(H.rule, H.state, a.approvalLevel, a.isAdmin);
    if (why) throw new AppError(409, 'PRINT_BLOCKED', why);
    const data = await printData(db, a, 'doc', id);
    const count = await db.transaction().execute(async (tx) => {
      const upd = await tx.updateTable('doc_header').set({ print_count: sql`print_count + 1` as never, last_printed_by: a.userId, last_printed_at: sql`now()` as never })
        .where('id', '=', id).where('company_id', '=', a.companyId).returning('print_count').executeTakeFirstOrThrow();
      const n = Number(upd.print_count);
      await logActivity(tx, a, { module: String(H.row.module), action: n > 1 ? 'REPRINT' : 'PRINT', docNo: H.no, table: 'doc_header', rowId: id,
        detail: { via: 'api', system: sys, copy: copyMark(n - 1), count: n, tax_invoice: 'receipt_tax' in data && !!data.receipt_tax } });
      return n;
    });
    const copy = copyMark(count - 1);
    return { data: { ...data, print_count: count }, copy, doc_status: H.state.cancelled ? 'C' : 'N', logo: (await companyImages(db, a.companyId)).logo };
  });

  /** ก่อนสั่งพิมพ์ออกเครื่องพิมพ์: ตรวจกฎรับรอง/พิมพ์ซ้ำ แล้วนับจำนวนครั้งที่พิมพ์ (ดูทางจอภาพไม่นับ) */
  app.post('/api/v1/print/:kind/:id/printed', async (req) => {
    const a = requireCompany(req);
    const { kind, id } = parse(kindParam, req.params);
    const b = parse(z.object({ slot: z.number().int().min(1).max(9).default(1) }), req.body ?? {});
    const H = await loadHead(db, a, kind, id);
    const r = await allowedFor(db, a, docMenuOf(H.scope, !!H.row.is_opening), 'print');
    if (r.screenOnly) throw forbidden('สิทธิ์ของคุณพิมพ์ได้เฉพาะแสดงทางจอภาพ — ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์พิมพ์ออกเครื่องพิมพ์');
    const why = checkPrint(H.rule, H.state, a.approvalLevel, a.isAdmin);
    if (why) throw new AppError(409, 'PRINT_BLOCKED', why);
    // ครั้งที่พิมพ์จากฐานข้อมูลหลังเพิ่ม (กดพิมพ์พร้อมกันสองเครื่อง = เครื่องที่สองได้ "สำเนา")
    const upd = await db.updateTable(H.table as 'doc_header').set({ print_count: sql`print_count + 1` as never, last_printed_by: a.userId, last_printed_at: sql`now()` as never })
      .where('id', '=', id).where('company_id', '=', a.companyId).returning('print_count').executeTakeFirstOrThrow();
    const count = Number(upd.print_count);
    const copy = copyMark(count - 1);
    await logActivity(db, a, { module: kind === 'doc' ? String(H.row.module) : 'GL', action: count > 1 ? 'REPRINT' : 'PRINT', docNo: H.no, table: H.table, rowId: id, detail: { slot: b.slot, count, copy } });
    return { print_count: count, copy };
  });

  /** รับรองเอกสารใบนี้ (Alt+O) / ยกเลิกการรับรอง (Ctrl+O) */
  app.post('/api/v1/approve/:kind/:id', async (req) => {
    const a = requireCompany(req);
    const { kind, id } = parse(kindParam, req.params);
    const { undo } = parse(z.object({ undo: z.boolean().default(false) }), req.body ?? {});
    const H = await loadHead(db, a, kind, id);
    const why = undo ? checkUnapprove(H.rule, H.state, a.approvalLevel, a.isAdmin) : checkApprove(H.rule, H.state, a.approvalLevel, a.isAdmin);
    if (why) throw new AppError(409, 'APPROVE_BLOCKED', why);
    await db.updateTable(H.table as 'doc_header').set(undo ? { approved_by: null, approved_at: null } : { approved_by: a.userId, approved_at: sql`now()` as never })
      .where('id', '=', id).where('company_id', '=', a.companyId).execute();
    await logActivity(db, a, { module: kind === 'doc' ? String(H.row.module) : 'GL', action: undo ? 'UNAPPROVE' : 'APPROVE', docNo: H.no, table: H.table, rowId: id });
    return { approved: !undo };
  });

  /** รับรองเอกสารเป็นช่วง (Alt+Shift+O · S-UI-12): ตามประเภทเอกสาร/สมุดรายวัน ช่วงเลขที่และวันที่ — นับที่รับรองได้และไม่ได้พร้อมเหตุผล */
  app.post('/api/v1/approve-range', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ kind: z.enum(['doc', 'journal']), type_id: uuid, from_no: z.string().trim().max(30).optional().default(''), to_no: z.string().trim().max(30).optional().default(''),
      from_date: isoDate, to_date: isoDate }), req.body ?? {});
    if (b.from_date > b.to_date) throw badRequest('วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด');
    const ids = b.kind === 'doc'
      ? (await sql<{ id: string }>`SELECT id FROM doc_header WHERE company_id = ${a.companyId} AND doc_type_id = ${b.type_id} AND deleted_at IS NULL AND doc_status <> 'C' AND approved_by IS NULL
          AND doc_date BETWEEN ${b.from_date} AND ${b.to_date} ${b.from_no ? sql`AND doc_no >= ${b.from_no}` : sql``} ${b.to_no ? sql`AND doc_no <= ${b.to_no}` : sql``} ORDER BY doc_no LIMIT 5001`.execute(db)).rows
      : (await sql<{ id: string }>`SELECT id FROM gl_journal WHERE company_id = ${a.companyId} AND journal_book_id = ${b.type_id} AND deleted_at IS NULL AND doc_status <> 'C' AND approved_by IS NULL
          AND voucher_date BETWEEN ${b.from_date} AND ${b.to_date} ${b.from_no ? sql`AND voucher_no >= ${b.from_no}` : sql``} ${b.to_no ? sql`AND voucher_no <= ${b.to_no}` : sql``} ORDER BY voucher_no LIMIT 5001`.execute(db)).rows;
    if (ids.length > 5000) throw badRequest('ช่วงนี้มีเอกสารเกิน 5,000 ใบ — แบ่งช่วงวันที่ให้แคบลง');
    let approved = 0;
    const skipped: Array<{ doc_no: string; reason: string }> = [];
    for (const { id } of ids) {
      const H = await loadHead(db, a, b.kind, id);
      const why = checkApprove(H.rule, H.state, a.approvalLevel, a.isAdmin);
      if (why) { skipped.push({ doc_no: H.no, reason: why }); continue; }
      await db.updateTable(H.table as 'doc_header').set({ approved_by: a.userId, approved_at: sql`now()` as never }).where('id', '=', id).where('company_id', '=', a.companyId).execute();
      await logActivity(db, a, { module: b.kind === 'doc' ? String(H.row.module) : 'GL', action: 'APPROVE', docNo: H.no, table: H.table, rowId: id, detail: { range: true } });
      approved++;
    }
    return { approved, not_approved: skipped.length, skipped: skipped.slice(0, 200) };
  });

  /** รายละเอียดแฟ้มข้อมูลของเอกสาร (S-RD-06): ผู้สร้าง/แก้ไข/พิมพ์/รับรอง ลำดับระเบียน */
  app.get('/api/v1/record-info/:kind/:id', async (req) => {
    const a = requireCompany(req);
    const { kind, id } = parse(kindParam, req.params);
    const H = await loadHead(db, a, kind, id);
    const h = H.row;
    const users = [h.created_by, h.updated_by, h.last_printed_by, h.approved_by].filter((x): x is string => !!x);
    const names = new Map(users.length ? (await db.selectFrom('sys_user').select(['id', 'username', 'display_name']).where('id', 'in', users).execute()).map((u) => [u.id, `${u.username} ${u.display_name}`]) : []);
    const who = (x: string | null | undefined) => (x ? names.get(x) ?? '' : '');
    const pos = kind === 'doc'
      ? (await sql<{ n: string; total: string }>`SELECT count(*) FILTER (WHERE doc_no <= ${h.doc_no}) AS n, count(*) AS total FROM doc_header WHERE company_id = ${a.companyId} AND doc_type_id = ${h.doc_type_id} AND deleted_at IS NULL`.execute(db)).rows[0]!
      : (await sql<{ n: string; total: string }>`SELECT count(*) FILTER (WHERE voucher_no <= ${h.voucher_no}) AS n, count(*) AS total FROM gl_journal WHERE company_id = ${a.companyId} AND journal_book_id = ${h.journal_book_id} AND deleted_at IS NULL`.execute(db)).rows[0]!;
    const lines = kind === 'doc' ? (await sql<{ n: string }>`SELECT count(*) AS n FROM doc_line WHERE header_id = ${id} AND deleted_at IS NULL`.execute(db)).rows[0]!.n
      : (await sql<{ n: string }>`SELECT count(*) AS n FROM gl_journal_line WHERE journal_id = ${id} AND deleted_at IS NULL`.execute(db)).rows[0]!.n;
    const log = await db.selectFrom('sys_activity_log').select(['occurred_at', 'action', 'user_id']).where('company_id', '=', a.companyId).where('row_id', '=', id).orderBy('seq', 'desc').limit(20).execute();
    const logUsers = [...new Set(log.map((l) => l.user_id).filter((x): x is string => !!x && !names.has(x)))];
    if (logUsers.length) for (const u of await db.selectFrom('sys_user').select(['id', 'username', 'display_name']).where('id', 'in', logUsers).execute()) names.set(u.id, `${u.username} ${u.display_name}`);
    return {
      table: H.table, table_th: kind === 'doc' ? 'หัวเอกสาร (doc_header) + บรรทัดรายการ (doc_line)' : 'ใบสำคัญ (gl_journal) + รายการเดบิต/เครดิต (gl_journal_line)',
      doc_no: H.no, type: kind === 'doc' ? `${h.type_code} ${h.type_name}` : `${h.book_code} ${h.book_name}`, id, line_count: Number(lines),
      created_at: h.created_at, created_by: who(h.created_by), updated_at: h.updated_at, updated_by: who(h.updated_by), row_version: h.row_version,
      print_count: H.state.printCount, last_printed_at: h.last_printed_at ?? null, last_printed_by: who(h.last_printed_by ?? null),
      approved_at: h.approved_at ?? null, approved_by: who(h.approved_by), status: h.doc_status, gl_posted: h.gl_posted ?? null,
      rule: H.rule, position: { index: Number(pos.n), total: Number(pos.total) },
      log: log.map((l) => ({ at: l.occurred_at, action: l.action, user: who(l.user_id) })),
    };
  });

  // ---- แบบฟอร์มพิมพ์ของบริษัท (S-RD-02 ทำแบบใหม่: แก้จากหน้าจอแทนภาษารายงาน)
  app.get('/api/v1/print-forms', async (req) => {
    const a = requireCompany(req);
    const { scope } = parse(z.object({ scope: z.string().regex(scopeRe, 'ชนิดเอกสารไม่ถูกต้อง') }), req.query);
    const rows = await formsOf(a, scope);
    const latest = scope === 'GL'
      ? (await sql<{ id: string }>`SELECT id FROM gl_journal WHERE company_id = ${a.companyId} AND deleted_at IS NULL ORDER BY voucher_date DESC, created_at DESC LIMIT 1`.execute(db)).rows[0]
      : (await sql<{ id: string }>`SELECT id FROM doc_header WHERE company_id = ${a.companyId} AND doc_class = ${scope} AND deleted_at IS NULL ORDER BY doc_date DESC, created_at DESC LIMIT 1`.execute(db)).rows[0];
    const menu = printMenu(scope, rows);
    return { menu, custom: rows, default_slot: printDefaultSlot(menu, await defaultSetting(a, scope)), sample: latest ? { kind: scope === 'GL' ? 'journal' : 'doc', id: latest.id } : null };
  });
  // ตั้งแบบฟอร์มที่ปุ่ม 🖨 พิมพ์ / Alt+P ใช้ประจำ ของเอกสารชนิดนี้ (ทั้งบริษัท · เจ้าของ 07/12/2569) — ต้องเป็นฟอร์มที่แสดงในเมนูพิมพ์
  app.put('/api/v1/print-forms/:scope/default', async (req) => {
    const a = requireCompany(req);
    const { scope } = parse(z.object({ scope: z.string().regex(scopeRe, 'ชนิดเอกสารไม่ถูกต้อง') }), req.params);
    const { slot } = parse(z.object({ slot: z.number().int().min(1).max(9) }), req.body ?? {});
    const menu = printMenu(scope, await formsOf(a, scope));
    if (!menu.some((f) => f.slot === slot)) throw badRequest(`ไม่มีแบบฟอร์มหมายเลข ${slot} ในเมนูพิมพ์ (ถูกซ่อนหรือยังไม่ได้สร้าง) — เลือกหมายเลขที่แสดงในเมนูพิมพ์ ▾`);
    await setSetting(db, a.companyId, printDefaultKey(scope), slot, a.userId);
    await logActivity(db, a, { module: 'RP', action: 'EDIT', docNo: `${scope}-${slot}`, table: 'sys_setting', detail: { print_default: slot } });
    return { default_slot: slot };
  });
  app.put('/api/v1/print-forms/:scope/:slot', async (req) => {
    const a = requireCompany(req);
    const p = parse(z.object({ scope: z.string().regex(scopeRe), slot: z.coerce.number().int().min(1).max(9) }), req.params);
    const b = parse(z.object({ name: z.string().trim().min(1, 'ป้อนชื่อแบบฟอร์ม').max(120), base: z.enum(PRINT_BASES.map((x) => x.key) as [string, ...string[]]), layout: z.unknown(), status: z.enum(['A', 'I']).default('A') }), req.body);
    const layout = JSON.stringify(normalizeLayout(p.scope, b.base as 'grid', b.layout));
    const cur = await db.selectFrom('sys_print_form').select('id').where('company_id', '=', a.companyId).where('scope', '=', p.scope).where('slot', '=', p.slot).where('deleted_at', 'is', null).executeTakeFirst();
    if (cur) await db.updateTable('sys_print_form').set({ name: b.name, base: b.base, layout, status: b.status, updated_by: a.userId }).where('id', '=', cur.id).execute();
    else await db.insertInto('sys_print_form').values({ company_id: a.companyId, scope: p.scope, slot: p.slot, name: b.name, base: b.base, layout, status: b.status, created_by: a.userId, updated_by: a.userId }).execute();
    await logActivity(db, a, { module: 'RP', action: cur ? 'EDIT' : 'ADD', docNo: `${p.scope}-${p.slot}`, table: 'sys_print_form', detail: { name: b.name, base: b.base } });
    return { ok: true };
  });
  app.delete('/api/v1/print-forms/:scope/:slot', async (req) => {
    const a = requireCompany(req);
    const p = parse(z.object({ scope: z.string().regex(scopeRe), slot: z.coerce.number().int().min(1).max(9) }), req.params);
    const r = await db.updateTable('sys_print_form').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('company_id', '=', a.companyId).where('scope', '=', p.scope).where('slot', '=', p.slot).where('deleted_at', 'is', null).executeTakeFirst();
    if (!r.numUpdatedRows) throw notFound('แบบฟอร์มที่บริษัทกำหนด (ฟอร์มต้นแบบในโปรแกรมลบไม่ได้)');
    await logActivity(db, a, { module: 'RP', action: 'DELETE', docNo: `${p.scope}-${p.slot}`, table: 'sys_print_form' });
    return { ok: true };
  });

  // ---- รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (S-RD-03/04 ทำแบบใหม่: บันทึกเงื่อนไข + คอลัมน์ แทนภาษารายงาน)
  const custom = z.object({ code: z.string().trim().regex(/^[A-Z0-9]{1,10}$/i, 'รหัสรายงานใช้ตัวอักษรอังกฤษ/ตัวเลข 1–10 ตัว').transform((v) => v.toUpperCase()),
    base_code: z.string().trim().min(1).max(10), name: z.string().trim().min(1, 'ป้อนชื่อรายงาน').max(120), params: z.record(z.unknown()).default({}),
    hidden_cols: z.array(z.string().max(40)).max(40).default([]), landscape: z.boolean().nullable().default(null) });
  app.get('/api/v1/rpt-custom', async (req) => {
    const a = requireCompany(req);
    const rows = await db.selectFrom('sys_report_custom').select(['id', 'code', 'base_code', 'name', 'params', 'hidden_cols', 'landscape', 'updated_at'])
      .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).orderBy('code').execute();
    return rows.map((r) => ({ ...r, params: typeof r.params === 'string' ? JSON.parse(r.params) : r.params, hidden_cols: typeof r.hidden_cols === 'string' ? JSON.parse(r.hidden_cols) : r.hidden_cols ?? [] }));
  });
  const saveCustom = async (a: Ctx, b: z.infer<typeof custom>, id?: string) => {
    if (!findReport(b.base_code)) throw badRequest('ไม่พบรายงานต้นฉบับ ' + b.base_code);
    const dup = await db.selectFrom('sys_report_custom').select('id').where('company_id', '=', a.companyId).where('code', '=', b.code).where('deleted_at', 'is', null).executeTakeFirst();
    if (dup && dup.id !== id) throw badRequest(`รหัสรายงาน ${b.code} มีอยู่แล้ว — ใช้รหัสอื่น`);
    const vals = { code: b.code, base_code: b.base_code, name: b.name, params: JSON.stringify(b.params), hidden_cols: JSON.stringify(b.hidden_cols), landscape: b.landscape, updated_by: a.userId };
    if (id) {
      const r = await db.updateTable('sys_report_custom').set(vals).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!r.numUpdatedRows) throw notFound('รายงานของผู้ใช้');
    } else id = (await db.insertInto('sys_report_custom').values({ ...vals, company_id: a.companyId, created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
    await logActivity(db, a, { module: 'RP', action: 'SAVE_REPORT', docNo: b.code, table: 'sys_report_custom', rowId: id, detail: { base: b.base_code, name: b.name } });
    return { id };
  };
  app.post('/api/v1/rpt-custom', async (req) => saveCustom(requireCompany(req), parse(custom, req.body)));
  app.put('/api/v1/rpt-custom/:id', async (req) => saveCustom(requireCompany(req), parse(custom, req.body), parse(z.object({ id: uuid }), req.params).id));
  app.delete('/api/v1/rpt-custom/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const r = await db.updateTable('sys_report_custom').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!r.numUpdatedRows) throw notFound('รายงานของผู้ใช้');
    await logActivity(db, a, { module: 'RP', action: 'DELETE', table: 'sys_report_custom', rowId: id });
    return { ok: true };
  });
}
