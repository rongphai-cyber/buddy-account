import { d } from './money.js';

/**
 * ติดตามการยื่นภาษี + เปรียบเทียบยอดยื่นกับแฟ้มภาษีและบัญชีแยกประเภท (เจ้าของ 10/12/2569)
 * "ขอทำติดตามการยื่นภาษี แต่ไม่ต้องลงบัญชีให้" · "รายงานเปรียบเทียบการยื่น ภ.พ.30 ภาษีหัก ณ ที่จ่าย ยอดที่ยื่นสรรพากรแต่ละเดือน และที่ลงบัญชีแยกประเภท แต่ละสาขา ว่าตรงกันหรือไม่ หรือต่างกันเพราะอะไร"
 */
export type TaxFilingForm = 'PP30' | 'PP36' | 'PND1' | 'PND3' | 'PND53';
export const TAX_FILING_FORMS: ReadonlyArray<{ code: TaxFilingForm; th: string; desc: string; day: number; eDay: number }> = [
  { code: 'PP30', th: 'ภ.พ.30', desc: 'ภาษีมูลค่าเพิ่ม', day: 15, eDay: 23 },
  { code: 'PND1', th: 'ภ.ง.ด.1', desc: 'ภาษีหัก ณ ที่จ่าย เงินเดือน', day: 7, eDay: 15 },
  { code: 'PND3', th: 'ภ.ง.ด.3', desc: 'ภาษีหัก ณ ที่จ่าย บุคคลธรรมดา', day: 7, eDay: 15 },
  { code: 'PND53', th: 'ภ.ง.ด.53', desc: 'ภาษีหัก ณ ที่จ่าย นิติบุคคล', day: 7, eDay: 15 },
  { code: 'PP36', th: 'ภ.พ.36', desc: 'ภาษีมูลค่าเพิ่มที่นำส่งแทนผู้ให้บริการต่างประเทศ', day: 7, eDay: 15 },
];
export const taxFormTh = (f: string) => TAX_FILING_FORMS.find((x) => x.code === f)?.th ?? f;

const iso = (t: Date) => t.toISOString().slice(0, 10);
/**
 * วันครบกำหนดยื่นของเดือนภาษี (ปปปป-ดด): วันที่ของเดือนถัดไป — ยื่นทางอินเทอร์เน็ตได้ช้ากว่า (ภ.พ.30 วันที่ 23 · อื่น ๆ วันที่ 15)
 * ตรงวันเสาร์/อาทิตย์ เลื่อนเป็นวันจันทร์ · วันหยุดราชการอื่นไม่ได้คิด (ระบบไม่มีปฏิทินวันหยุด)
 */
export function taxDueDate(form: TaxFilingForm, month: string, channel: 'I' | 'O' = 'I'): string {
  const f = TAX_FILING_FORMS.find((x) => x.code === form);
  if (!f || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(`งวดภาษีไม่ถูกต้อง: ${form} ${month}`);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m, channel === 'I' ? f.eDay : f.day));   // m (1–12) = เดือนถัดไปแบบนับจาก 0
  while (t.getUTCDay() === 0 || t.getUTCDay() === 6) t.setUTCDate(t.getUTCDate() + 1);
  return iso(t);
}

/**
 * สถานะของช่องในตารางติดตาม: filed = ยื่นแล้ว · late = เลยกำหนดยังไม่ยื่น · soon = ครบกำหนดภายใน 7 วัน · open = ยังไม่ถึงกำหนด · none = ไม่มีรายการต้องยื่น
 * required = ต้องยื่นเดือนนี้ (ภ.พ.30 ผู้จดทะเบียนต้องยื่นทุกเดือนแม้ไม่มีรายการ · แบบอื่นยื่นเมื่อมีรายการ)
 */
export type TaxFilingState = 'filed' | 'late' | 'soon' | 'open' | 'none';
export function taxFilingState(a: { due: string; today: string; filed: boolean; required: boolean; month: string }): TaxFilingState {
  if (a.filed) return 'filed';
  if (!a.required) return 'none';
  if (a.today > a.due) return 'late';
  if (a.today.slice(0, 7) <= a.month) return 'open';   // เดือนภาษียังไม่จบ
  const days = (Date.parse(a.due) - Date.parse(a.today)) / 86_400_000;
  return days <= 7 ? 'soon' : 'open';
}

/**
 * เทียบรายเอกสาร: รายการในแฟ้มภาษี (ของงวด) กับรายการในบัญชีแยกประเภท (ของเดือน) จับคู่ด้วยกุญแจเดียวกัน (เอกสารต้นทาง หรือใบสำคัญ)
 * ผลต่างทุกบรรทัดรวมกัน = ยอดแฟ้มภาษี − ยอดบัญชี เสมอ (อธิบายผลต่างได้ครบ)
 */
export interface TaxRecItem { key: string; amount: string; doc_no?: string | null; date?: string | null; link?: string | null; desc?: string | null; nonclaim?: string | null }
export type TaxRecReason = 'AMOUNT' | 'NONCLAIM' | 'GL_OTHER_MONTH' | 'NOT_POSTED' | 'REG_OTHER_MONTH' | 'NO_REGISTER';
export interface TaxRecLine { reason: TaxRecReason; key: string; doc_no: string | null; date: string | null; link: string | null; desc: string | null; register: string; gl: string; diff: string; months: string[] }

export function reconcileTaxItems(register: TaxRecItem[], gl: TaxRecItem[], elsewhere: { gl?: Map<string, string[]>; register?: Map<string, string[]> } = {}) {
  type G = { amount: ReturnType<typeof d>; nonclaim: ReturnType<typeof d>; first: TaxRecItem };
  const group = (xs: TaxRecItem[]) => {
    const m = new Map<string, G>();
    for (const x of xs) {
      const g = m.get(x.key);
      if (g) { g.amount = g.amount.plus(d(x.amount)); g.nonclaim = g.nonclaim.plus(d(x.nonclaim ?? 0)); }
      else m.set(x.key, { amount: d(x.amount), nonclaim: d(x.nonclaim ?? 0), first: x });
    }
    return m;
  };
  const R = group(register), L = group(gl);
  const lines: TaxRecLine[] = [];
  let tr = d(0), tg = d(0);
  for (const g of R.values()) tr = tr.plus(g.amount);
  for (const g of L.values()) tg = tg.plus(g.amount);
  const line = (reason: TaxRecReason, key: string, src: TaxRecItem, r: ReturnType<typeof d>, g: ReturnType<typeof d>, months: string[] = []) =>
    lines.push({ reason, key, doc_no: src.doc_no ?? null, date: src.date ?? null, link: src.link ?? null, desc: src.desc ?? null, register: r.toFixed(2), gl: g.toFixed(2), diff: r.minus(g).toFixed(2), months });
  for (const key of new Set([...R.keys(), ...L.keys()])) {
    const r = R.get(key), g = L.get(key);
    if (r && g) {
      if (r.amount.eq(g.amount)) continue;
      // ภาษีซื้อที่ย้ายเป็นขอคืนไม่ได้ในแฟ้มภาษี แต่บัญชียังอยู่ในบัญชีภาษีซื้อ
      const reason = !r.nonclaim.isZero() && r.amount.plus(r.nonclaim).eq(g.amount) ? 'NONCLAIM' : 'AMOUNT';
      line(reason, key, r.first, r.amount, g.amount);
    } else if (r) {
      if (r.amount.isZero()) continue;
      const ms = elsewhere.gl?.get(key) ?? [];
      line(ms.length ? 'GL_OTHER_MONTH' : 'NOT_POSTED', key, r.first, r.amount, d(0), ms);
    } else if (g) {
      if (g.amount.isZero()) continue;
      const ms = elsewhere.register?.get(key) ?? [];
      line(ms.length ? 'REG_OTHER_MONTH' : 'NO_REGISTER', key, g.first, d(0), g.amount, ms);
    }
  }
  lines.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.doc_no ?? '').localeCompare(b.doc_no ?? ''));
  return { register: tr.toFixed(2), gl: tg.toFixed(2), diff: tr.minus(tg).toFixed(2), lines };
}
