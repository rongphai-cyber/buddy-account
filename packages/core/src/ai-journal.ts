import { d, type Money as Decimal } from './money.js';
import { formatDate, type YearSystem } from './date.js';
import type { BillDraft } from './ai-bill.js';
import type { JournalImportKey } from './journal-import.js';
import { checkTaxId } from './taxid.js';

/**
 * AI อ่านบิลหลายใบ → ลงสมุดรายวันโดยตรง (เจ้าของ 12/12/2569 "ให้ Ai อ่านบิล และช่วยบันทึกบัญชีในสมุดรายวันโดยตรง โดยที่ไม่ได้ไปเพิ่มระบบเจ้าหนี้ …
 * อ่านจากไฟล์ทั้ง Folder แยกแยะเอกสาร และใส่ข้อมูลใน Template excel เพื่อตรวจสอบการลงบัญชีก่อน" · "กรณีเข้าระบบ VAT ให้นำเข้าสู่แฟ้มภาษีให้ด้วย ถ้าไม่อยู่ในระบบก็รวมเป็นค่าใช้จ่ายนั้น ๆ")
 * บิลหนึ่งใบ = ใบสำคัญหนึ่งใบ ในรูปแถวของแบบฟอร์มนำเข้าใบสำคัญ (JOURNAL_IMPORT_COLUMNS) — ตรวจ/นำเข้าด้วยขั้นตอนนำเข้าเดิม (เดบิต = เครดิต งวดเปิด อ้างอิงซ้ำ แฟ้มภาษี)
 * เดบิต: ค่าใช้จ่าย/ซื้อตามบรรทัดบิล (ยอดก่อน VAT · หักส่วนลดตามสัดส่วน) + ภาษีซื้อ (เมื่อขอคืนได้)
 * เครดิต: ภาษีหัก ณ ที่จ่ายค้างจ่าย (ถ้ามี) + บัญชีที่จ่าย (เงินสด/ธนาคาร/ค้างจ่าย ผู้ใช้เลือก)
 * ภาษีซื้อเข้าแฟ้มภาษีเฉพาะเมื่อ: กิจการจด VAT ณ วันที่บิล · เป็นใบกำกับภาษีเต็มรูป · มีเลขผู้เสียภาษีผู้ขาย 13 หลัก และเลขที่ใบกำกับ — นอกนั้นรวม VAT เป็นค่าใช้จ่าย (บอกเหตุ)
 */
export type AiJournalRow = Partial<Record<JournalImportKey, string>>;
export interface AiJournalInput {
  bill: BillDraft;
  /** เลขที่บัญชีเดบิตของแต่ละบรรทัดบิล (ว่าง = ยังไม่เลือก — ขั้นตรวจนำเข้าจะแจ้งให้ใส่) */
  accounts: Array<string | null | undefined>;
}
export interface AiJournalOptions {
  /** ตัวนำหน้าหรือรหัสสมุด (เช่น PV) */
  book: string;
  /** เลขที่กลุ่มในแฟ้ม (บิลละหนึ่งกลุ่ม) */
  group: string;
  /** กิจการจด VAT ณ วันที่บิล */
  vatRegistered: boolean;
  /** บัญชีที่จ่าย (เครดิต) */
  creditAccount: string;
  inputVatAccount: string;
  whtPayableAccount: string;
  yearSystem: YearSystem;
  /** วันที่ใช้เมื่อบิลไม่มีวันที่ (YYYY-MM-DD) */
  fallbackDate: string;
}
export type AiJournalVat = 'claim' | 'expense' | 'none';
export interface AiJournalResult {
  rows: AiJournalRow[];
  /** claim = ภาษีซื้อเข้าแฟ้มภาษี · expense = รวม VAT ในค่าใช้จ่าย · none = บิลไม่มี VAT */
  vat: AiJournalVat;
  /** เหตุที่รวม VAT ในค่าใช้จ่าย */
  vat_reason: string | null;
  wht_kind: 'ภงด3' | 'ภงด53' | null;
  /** ยอดก่อน VAT · VAT · ภาษีหัก ณ ที่จ่าย · จ่ายสุทธิ (ข้อความทศนิยม 2 ตำแหน่ง) */
  base: string; vat_amount: string; wht: string; pay: string;
  warnings: string[];
}

const FULL_TAX_INVOICE = new Set(['tax_invoice', 'receipt_tax_invoice']);
const cut = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const f2 = (v: Decimal) => v.toFixed(2);

/** แบ่งยอดตามสัดส่วนของบรรทัด — เศษสตางค์ไปบรรทัดสุดท้าย · ไม่มีบรรทัด/ยอดรวมศูนย์ = ทั้งก้อนอยู่บรรทัดแรก */
export function splitByWeight(total: Decimal, weights: Decimal[]): Decimal[] {
  if (!weights.length) return [];
  const sum = weights.reduce((t, w) => t.plus(w), d(0));
  if (sum.isZero()) return weights.map((_, i) => (i === 0 ? total : d(0)));
  const parts = weights.map((w) => w.times(total).div(sum).toDecimalPlaces(2));
  const rest = total.minus(parts.reduce((t, x) => t.plus(x), d(0)));
  parts[parts.length - 1] = parts[parts.length - 1]!.plus(rest);
  return parts;
}

/** ผู้ถูกหักเป็นนิติบุคคล (ภ.ง.ด.53): เลขผู้เสียภาษีขึ้นต้นด้วย 0 · ไม่มีเลข = ดูจากชื่อ */
export function whtFormOf(taxId: string | null | undefined, name: string): 'ภงด3' | 'ภงด53' {
  const t = String(taxId ?? '').replace(/\D/g, '');
  if (t.length === 13) return t.startsWith('0') ? 'ภงด53' : 'ภงด3';
  return /บริษัท|ห้างหุ้นส่วน|จำกัด|มหาชน|co\.|ltd|limited|inc\b|corp/i.test(name) ? 'ภงด53' : 'ภงด3';
}

export function billToJournalRows(input: AiJournalInput, o: AiJournalOptions): AiJournalResult {
  const b = input.bill, sp = b.supplier;
  const warnings: string[] = [];
  const iso = b.doc_date ?? o.fallbackDate;
  if (!b.doc_date) warnings.push('บิลไม่มีวันที่ — ใช้วันที่ที่ตั้งไว้ ตรวจก่อนนำเข้า');
  const date = formatDate(iso, o.yearSystem);
  const vat = d(b.vat_amount ?? 0).abs();
  const lineSum = b.lines.reduce((t, l) => t.plus(d(l.amount || 0)), d(0));
  // ยอดก่อน VAT: จากยอดรวมสุทธิของบิล (หลังส่วนลด) ถ้ามี — ไม่มีก็จากบรรทัด (ราคารวม VAT = หัก VAT ออก)
  const total = b.total !== null && b.total !== undefined && b.total !== '' ? d(b.total) : null;
  const base = total ? total.minus(vat) : b.price_type === '1' ? lineSum.minus(vat) : lineSum;
  if (total && !lineSum.isZero()) {
    const fromLines = b.price_type === '1' ? lineSum.minus(vat) : lineSum;
    if (fromLines.minus(base).abs().gt(0.01) && !d(b.discount ?? 0).gt(0)) warnings.push(`ผลรวมรายการ ${f2(fromLines)} ไม่เท่ายอดก่อน VAT ตามยอดรวมบิล ${f2(base)} — แบ่งตามสัดส่วน ตรวจกับบิล`);
  }
  if (base.lte(0)) warnings.push('ยอดก่อน VAT เป็นศูนย์หรือติดลบ — ตรวจบิล');

  let vatMode: AiJournalVat = vat.gt(0) ? 'claim' : 'none';
  let vatReason: string | null = null;
  if (vat.gt(0)) {
    const taxId = (sp.tax_id ?? '').replace(/\D/g, '');
    const taxOk = taxId.length === 13 && checkTaxId(taxId).ok;
    vatReason = !o.vatRegistered ? 'กิจการไม่ได้จด VAT ณ วันที่บิล'
      : b.doc_kind === 'abbreviated_tax_invoice' ? 'ใบกำกับภาษีอย่างย่อ ขอคืนภาษีซื้อไม่ได้'
      : !FULL_TAX_INVOICE.has(b.doc_kind) ? 'ไม่ใช่ใบกำกับภาษีเต็มรูป'
      : taxId.length !== 13 ? 'ไม่มีเลขผู้เสียภาษีผู้ขาย 13 หลัก'
      : !taxOk ? 'เลขผู้เสียภาษีผู้ขายไม่ถูกต้อง (หลักตรวจสอบไม่ตรง) — ตรวจกับบิล'
      : !b.doc_no ? 'ไม่มีเลขที่ใบกำกับภาษี' : null;
    if (vatReason) vatMode = 'expense';
  }
  const debitTotal = vatMode === 'expense' ? base.plus(vat) : base;
  const weights = b.lines.length ? b.lines.map((l) => d(l.amount || 0)) : [];
  const parts = weights.length ? splitByWeight(debitTotal, weights) : [debitTotal];
  const wht = b.wht ? d(b.wht.amount || 0).abs() : d(0);
  const pay = base.plus(vat).minus(wht);
  const whtKind = wht.gt(0) ? whtFormOf(sp.tax_id ?? sp.tax_id_read, sp.name) : null;

  const head = { book: o.book, group: o.group, date };
  // เลขผู้เสียภาษีที่ผ่านหลักตรวจสอบเท่านั้นลงแฟ้มภาษี (ภาษีหัก ณ ที่จ่าย: เลขไม่ถูก = เว้นว่าง ให้ใส่เอง)
  const tid = (sp.tax_id ?? '').replace(/\D/g, '');
  const tidOk = tid.length === 13 && checkTaxId(tid).ok;
  const party = cut(sp.name || 'ไม่ระบุชื่อผู้ขาย', 120);
  const rows: AiJournalRow[] = [];
  const descs = b.lines.length ? b.lines.map((l) => l.description) : [`ค่าใช้จ่ายตามบิล ${b.doc_no}`];
  parts.forEach((v, i) => {
    const acc = input.accounts[i] ?? '';
    if (!acc) warnings.push(`บรรทัด ${i + 1} "${cut(descs[i] ?? '', 40)}" ยังไม่มีเลขที่บัญชี`);
    rows.push({ ...head, ...(i === 0 ? { ref: cut(b.doc_no, 30), description: cut(`${party} ${b.doc_no}`, 200) } : {}),
      account: acc, line_description: cut(descs[i] ?? '', 200), debit: f2(v), credit: '' });
  });
  if (vatMode === 'claim') {
    rows.push({ ...head, account: o.inputVatAccount, line_description: cut(`ภาษีซื้อ ${b.doc_no}`, 200), debit: f2(vat), credit: '',
      tax: 'ภาษีซื้อ', tax_no: cut(b.doc_no, 30), tax_date: date, party, party_tax_id: tid, party_branch: sp.branch_no ?? '00000', tax_base: f2(base) });
    if (!o.inputVatAccount) warnings.push('ยังไม่ได้ตั้งบัญชีภาษีซื้อ (บัญชี › ผังบัญชี › บัญชีมาตรฐาน)');
  }
  if (wht.gt(0)) {
    const wbase = b.wht?.base ? d(b.wht.base) : base;
    rows.push({ ...head, account: o.whtPayableAccount, line_description: cut(`ภาษีหัก ณ ที่จ่าย ${b.doc_no}`, 200), debit: '', credit: f2(wht),
      tax: whtKind!, tax_date: date, party, party_tax_id: tidOk ? tid : '', tax_base: f2(wbase), tax_rate: b.wht?.rate ?? '', income_type: 'ค่าบริการ' });
    if (tid && !tidOk) warnings.push('เลขผู้เสียภาษีผู้ถูกหักไม่ถูกต้อง — เว้นว่างในแฟ้มภาษีหัก ณ ที่จ่าย ใส่เองภายหลัง');
    if (!o.whtPayableAccount) warnings.push('ยังไม่ได้ตั้งบัญชีภาษีหัก ณ ที่จ่ายค้างจ่าย (บัญชี › ผังบัญชี › บัญชีมาตรฐาน)');
  }
  rows.push({ ...head, account: o.creditAccount, line_description: cut(`จ่าย ${party} ${b.doc_no}`, 200), debit: '', credit: f2(pay) });
  if (!o.creditAccount) warnings.push('ยังไม่ได้เลือกบัญชีที่จ่าย (เครดิต)');
  return { rows, vat: vatMode, vat_reason: vatReason, wht_kind: whtKind, base: f2(base), vat_amount: f2(vat), wht: f2(wht), pay: f2(pay), warnings };
}
