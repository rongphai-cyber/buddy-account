/**
 * ผู้ช่วยข้อมูลบริษัท — แบบ ข (เจ้าของเลือก 15/12/2569)
 * ผู้ใช้ถาม เช่น "เดือนนี้คีย์ขายไปกี่ใบ" "ลูกหนี้ค้างเท่าไร" → ได้ตัวเลข + ลิงก์ไปรายงาน/หน้าจอ
 * - AI ช่วยเข้าใจคำถามเท่านั้น: ส่งให้ AI เฉพาะข้อความที่ผู้ใช้พิมพ์ (ลบเลขยาว/ยอดเงิน/อีเมล) วันที่วันนี้ ปีบัญชี
 *   และรายการคำถามสำเร็จรูปด้านล่าง — AI ตอบแค่ "คำถามข้อไหน ช่วงวันที่ไหน"
 * - ตัวเลขคำนวณใน server จากรายงานเดิมของโปรแกรม ด้วยสิทธิ์ของผู้ใช้คนนั้น — ไม่ส่งข้อมูลบัญชีให้ AI
 * - AI ใช้ไม่ได้ (ยังไม่ตั้ง / ครบเพดาน / ขัดข้อง) = จับคำถามด้วยคำสำคัญ (matchAskQuestions) + อ่านช่วงวันที่เอง (askPeriod)
 */
import { addDays, addMonths, endOfMonth, formatDate, type YearSystem } from '../date.js';
import { d, ZERO } from '../money.js';
import type { ReportResult, ReportRow } from '../reports.js';
import { grams } from './ask.js';

/** range = ช่วงวันที่ · asof = ณ วันที่ · month = เดือนภาษี */
export type AskKind = 'range' | 'asof' | 'month' | 'any';
/** คำถามที่ต้องระบุตัวตน (HANDOFF 336): ลูกค้า ผู้จำหน่าย สินค้า หรือคำค้นเอกสาร */
export type AskEntity = 'customer' | 'supplier' | 'item' | 'doc';
export interface AskQuestion { id: string; title: string; kind: AskKind; /** คำสำคัญสำหรับจับคำถามเมื่อไม่ใช้ AI */ keys: string; /** ตัวอย่างคำถาม */ example: string; entity?: AskEntity }

/** คำถามสำเร็จรูป (ลำดับ = ลำดับที่แสดงเป็นตัวอย่าง) */
export const ASK_QUESTIONS: AskQuestion[] = [
  { id: 'sales_docs', title: 'จำนวนเอกสารขายที่คีย์', kind: 'range', keys: 'คีย์ขาย กี่ใบ จำนวนใบ เอกสารขาย ใบกำกับ บิลเงินสด ขายเชื่อ ขายสด ใบลดหนี้ ใบเพิ่มหนี้ ออกบิล', example: 'เดือนนี้คีย์ขายไปกี่ใบ' },
  { id: 'sales', title: 'ยอดขาย', kind: 'range', keys: 'ยอดขาย ขายได้ รายได้จากการขาย ขายได้เท่าไร ยอดขายรวม', example: 'ยอดขายเดือนนี้เท่าไร' },
  { id: 'purchase_docs', title: 'จำนวนเอกสารซื้อที่คีย์', kind: 'range', keys: 'คีย์ซื้อ กี่ใบ เอกสารซื้อ ใบรับสินค้า ซื้อเชื่อ ซื้อสด ค่าใช้จ่ายอื่น ใบส่งคืน', example: 'เดือนนี้คีย์ซื้อไปกี่ใบ' },
  { id: 'purchases', title: 'ยอดซื้อ', kind: 'range', keys: 'ยอดซื้อ ซื้อไป ซื้อเท่าไร ยอดซื้อรวม', example: 'ยอดซื้อเดือนที่แล้ว' },
  { id: 'receipts', title: 'จำนวนใบรับชำระหนี้', kind: 'range', keys: 'รับชำระ ใบเสร็จ รับเงิน เก็บเงิน ลูกค้าจ่าย', example: 'เดือนนี้ออกใบเสร็จรับเงินกี่ใบ' },
  { id: 'payments', title: 'จำนวนใบจ่ายชำระหนี้', kind: 'range', keys: 'จ่ายชำระ จ่ายเงิน จ่ายเจ้าหนี้ ใบสำคัญจ่าย', example: 'เดือนนี้จ่ายชำระเจ้าหนี้กี่ใบ' },
  { id: 'ar', title: 'ลูกหนี้คงค้าง', kind: 'asof', keys: 'ลูกหนี้ ค้างรับ ลูกค้าค้าง ลูกค้าติดเงิน หนี้ค้างรับ เกินกำหนด อายุหนี้ ยังไม่จ่าย', example: 'ลูกหนี้ค้างเท่าไร' },
  { id: 'ap', title: 'เจ้าหนี้คงค้าง', kind: 'asof', keys: 'เจ้าหนี้ ค้างจ่าย ติดหนี้ ต้องจ่าย หนี้ค้างจ่าย ผู้จำหน่ายค้าง', example: 'เจ้าหนี้ค้างจ่ายเท่าไร' },
  { id: 'profit', title: 'รายได้ ค่าใช้จ่าย และกำไร', kind: 'range', keys: 'กำไร ขาดทุน กำไรสุทธิ รายได้ ค่าใช้จ่าย อัตรากำไร', example: 'ปีนี้กำไรเท่าไร' },
  { id: 'cash', title: 'เงินสดรับ-จ่าย', kind: 'range', keys: 'เงินเข้า เงินออก เงินสดรับ เงินสดจ่าย กระแสเงินสด เงินหมุน', example: 'เดือนนี้เงินเข้าเงินออกเท่าไร' },
  { id: 'bank', title: 'ยอดเงินฝากธนาคารแต่ละบัญชี', kind: 'asof', keys: 'เงินในธนาคาร เงินฝาก ยอดเงินฝาก บัญชีธนาคาร เงินเหลือ เงินคงเหลือ แบงก์', example: 'เงินในธนาคารเหลือเท่าไร' },
  { id: 'top_customers', title: 'ลูกค้ายอดขายสูงสุด', kind: 'range', keys: 'ลูกค้ารายใหญ่ ลูกค้าซื้อมากสุด ลูกค้าอันดับ ลูกค้าประจำ ลูกค้าดีที่สุด', example: 'ปีนี้ลูกค้ารายไหนซื้อเยอะสุด' },
  { id: 'top_items', title: 'สินค้าขายดี', kind: 'range', keys: 'สินค้าขายดี ขายดีที่สุด สินค้าอันดับ สินค้ายอดนิยม', example: 'สินค้าขายดีเดือนนี้' },
  { id: 'top_suppliers', title: 'ผู้จำหน่ายที่ซื้อมากที่สุด', kind: 'range', keys: 'ผู้จำหน่ายรายใหญ่ ซื้อจากใครมากสุด ซัพพลายเออร์ ผู้ขายรายใหญ่', example: 'ปีนี้ซื้อจากผู้จำหน่ายรายไหนมากสุด' },
  { id: 'vat', title: 'ภาษีขาย ภาษีซื้อ และภาษีที่ต้องชำระ', kind: 'month', keys: 'ภาษีมูลค่าเพิ่ม vat แวต ภาษีขาย ภาษีซื้อ ภพ30 ภ.พ.30 ภาษีที่ต้องชำระ ภาษีที่ต้องจ่าย ต้องจ่ายภาษี ยื่นภาษี', example: 'VAT เดือนที่แล้วต้องจ่ายเท่าไร' },
  { id: 'low_stock', title: 'สินค้าต่ำกว่าจุดสั่งซื้อ', kind: 'asof', keys: 'สินค้าใกล้หมด ต่ำกว่าจุดสั่งซื้อ ต้องสั่งซื้อ สต็อกน้อย สินค้าหมด ของใกล้หมด', example: 'สินค้าไหนใกล้หมด' },
  { id: 'cheques', title: 'เช็ครับในมือ และเช็คจ่ายยังไม่ผ่าน', kind: 'asof', keys: 'เช็ค เช็ครับ เช็คจ่าย เช็คในมือ เช็คยังไม่ผ่าน', example: 'มีเช็ครับในมือเท่าไร' },
  // ถามเจาะรายตัว (HANDOFF 336 · ผู้ช่วยงานบัญชี ระยะ 1): ไม่ระบุช่วง = ปีบัญชีนี้ถึงวันนี้ · ตัวตนหาด้วยทะเบียนของโปรแกรม (AI ไม่เห็นข้อมูล)
  { id: 'customer_sales', title: 'ยอดขายให้ลูกค้า', kind: 'range', entity: 'customer', keys: 'ขายให้ ยอดขายของลูกค้า ลูกค้าซื้อไป ลูกค้าซื้อเท่าไร ยอดขายลูกค้า', example: 'ยอดขายให้ลูกค้า (ชื่อหรือรหัส) ปีนี้' },
  { id: 'customer_items', title: 'สินค้าที่ขายให้ลูกค้า', kind: 'range', entity: 'customer', keys: 'ขายอะไรให้ ลูกค้าซื้ออะไร สินค้าที่ลูกค้าซื้อ ซื้ออะไรไปบ้าง', example: 'ขายอะไรให้ลูกค้า (ชื่อหรือรหัส) บ้าง' },
  { id: 'customer_profit', title: 'กำไรขั้นต้นจากลูกค้า', kind: 'range', entity: 'customer', keys: 'กำไรจากลูกค้า ขายลูกค้ากำไร กำไรขั้นต้นลูกค้า ต้นทุนขายลูกค้า มีกำไร', example: 'ขายให้ลูกค้า (ชื่อหรือรหัส) กำไรเท่าไร' },
  { id: 'customer_ar', title: 'ยอดค้างชำระของลูกค้า', kind: 'asof', entity: 'customer', keys: 'ลูกค้าค้างชำระ ค้างชำระ บิลค้าง ยังไม่จ่ายเรา ลูกค้าติดเงิน', example: 'ลูกค้า (ชื่อหรือรหัส) ค้างชำระเท่าไร' },
  { id: 'supplier_purchases', title: 'ยอดซื้อจากผู้จำหน่าย', kind: 'range', entity: 'supplier', keys: 'ซื้อจาก ยอดซื้อจาก ซื้อร้าน ซื้อกับ ซัพพลายเออร์', example: 'ปีนี้ซื้อจากผู้จำหน่าย (ชื่อหรือรหัส) เท่าไร' },
  { id: 'supplier_ap', title: 'ยอดค้างจ่ายผู้จำหน่าย', kind: 'asof', entity: 'supplier', keys: 'ค้างจ่าย ค้างจ่ายร้าน ติดเงินร้าน ต้องจ่ายให้ หนี้ผู้จำหน่าย', example: 'ค้างจ่ายผู้จำหน่าย (ชื่อหรือรหัส) เท่าไร' },
  { id: 'item_sales', title: 'ยอดขายของสินค้า', kind: 'range', entity: 'item', keys: 'สินค้านี้ขายได้ ขายได้กี่ชิ้น ใครซื้อสินค้า ยอดขายสินค้า ขายสินค้า', example: 'สินค้า (ชื่อหรือรหัส) ขายได้เท่าไร' },
  { id: 'item_info', title: 'ราคาและคงเหลือของสินค้า', kind: 'asof', entity: 'item', keys: 'ราคาสินค้า ราคาขาย คงเหลือ สต็อก มีของ เหลือกี่ ค้นหาสินค้า หาสินค้า', example: 'ค้นหาสินค้า (ชื่อหรือรหัส) ราคาและคงเหลือ' },
  { id: 'find_doc', title: 'ค้นหาเอกสาร', kind: 'any', entity: 'doc', keys: 'ค้นหาเอกสาร หาเอกสาร เลขที่ หาบิล หาใบกำกับ หาใบสำคัญ เอกสารเลขที่', example: 'ค้นหาเอกสาร (เลขที่หรือชื่อคู่ค้า)' },
];
const BY_ID = new Map(ASK_QUESTIONS.map((q) => [q.id, q]));
export const askQuestion = (id: string | null | undefined): AskQuestion | null => (id ? BY_ID.get(id) ?? null : null);
export const ASK_MAX = 300;

/**
 * ลบข้อมูลที่อาจเป็นข้อมูลธุรกิจออกจากคำถามก่อนส่ง AI: อีเมล · ตัวเลขยาว 6 หลักขึ้นไป (เลขผู้เสียภาษี เบอร์โทร เลขที่เอกสาร)
 * · ยอดเงินที่มีจุลภาค/ทศนิยม — วันที่ (1/3/2569) ปี (2569) เดือน และเลขสั้นยังอยู่ (ต้องใช้บอกช่วงวันที่)
 */
export function scrubAskQuestion(q: string): string {
  const keep: string[] = [];
  return q.normalize('NFC')
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, (m) => `\u0000${keep.push(m) - 1}\u0000`)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[อีเมล]')
    .replace(/[A-Za-z]{0,4}\d[\d\s,.\-/]*[,.]\d[\d,.]*/g, '[ตัวเลข]')
    .replace(/[A-Za-z]{0,4}\d[\d\-/]{4,}\d/g, '[ตัวเลข]')
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => keep[Number(i)]!)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ASK_MAX);
}

/** คำถามที่ใกล้ข้อความที่สุด (ไม่ใช้ AI) — คะแนน = สัดส่วนชิ้นคำของคำถามที่พบในชื่อ/คำสำคัญ/ตัวอย่าง */
export function matchAskQuestions(text: string, max = 4): Array<{ question: AskQuestion; score: number }> {
  const q = grams(stripPeriodWords(text));
  if (!q.size) return [];
  return ASK_QUESTIONS.map((question) => {
    const g = grams(`${question.title} ${question.keys} ${question.example}`);
    const k = grams(question.keys);
    let hit = 0, kHit = 0;
    for (const x of q) { if (g.has(x)) hit++; if (k.has(x)) kHit++; }
    return { question, hit, score: (hit + kHit) / (2 * q.size) };
  }).filter((x) => x.hit >= Math.min(2, q.size) && x.score > 0.25).map(({ question, score }) => ({ question, score })).sort((a, b) => b.score - a.score).slice(0, max);
}
/** คำบอกช่วงเวลาไม่ช่วยเลือกคำถาม (ทุกคำถามมี) — ตัดออกก่อนจับคำ */
const PERIOD_WORDS = /เดือนนี้|เดือนที่แล้ว|เดือนก่อน|เดือนที่ผ่านมา|ปีนี้|ปีที่แล้ว|ปีก่อน|ไตรมาสนี้|ไตรมาสก่อน|ไตรมาสที่แล้ว|วันนี้|เมื่อวาน|สัปดาห์นี้|อาทิตย์นี้|ณ วันที่|ตอนนี้|ล่าสุด|เท่าไร|เท่าไหร่|กี่|ไหม|บ้าง|ครับ|ค่ะ|คะ/g;
const stripPeriodWords = (s: string) => s.replace(PERIOD_WORDS, ' ');

/* ------------------------------------------------------------------ ช่วงวันที่ */
export interface AskRange { from: string; to: string }
export interface FiscalYear { start: string; end: string }
const TH_MONTHS: Array<[RegExp, number]> = [
  [/มกรา|ม\.ค\./, 1], [/กุมภา|ก\.พ\./, 2], [/มีนา|มี\.ค\./, 3], [/เมษา|เม\.ย\./, 4], [/พฤษภา|พ\.ค\./, 5], [/มิถุนา|มิ\.ย\./, 6],
  [/กรกฎา|ก\.ค\./, 7], [/สิงหา|ส\.ค\./, 8], [/กันยา|ก\.ย\./, 9], [/ตุลา|ต\.ค\./, 10], [/พฤศจิกา|พ\.ย\./, 11], [/ธันวา|ธ\.ค\./, 12],
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (x: unknown): x is string => typeof x === 'string' && ISO.test(x) && !Number.isNaN(Date.parse(x + 'T00:00:00Z')) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const ymd = (y: number, m: number, d = 1) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** ปี 4 หลัก: มากกว่า 2400 = พ.ศ. */
const ceYear = (y: number) => (y > 2400 ? y - 543 : y);
const quarterOf = (iso: string) => { const m = Number(iso.slice(5, 7)); const q0 = Math.floor((m - 1) / 3) * 3 + 1; const from = ymd(Number(iso.slice(0, 4)), q0); return { from, to: addDays(addMonths(from, 3), -1) }; };

/**
 * อ่านช่วงวันที่จากคำถาม (ไม่ใช้ AI): วันนี้ เมื่อวาน เดือนนี้/ที่แล้ว ไตรมาสนี้/ก่อน ปีนี้/ที่แล้ว (ปีบัญชี)
 * ชื่อเดือน (มีนาคม / มี.ค. + ปี พ.ศ./ค.ศ.) "ปี 2569" วันที่ 1/3/2569 ถึง 31/3/2569 — ไม่พบ = null
 */
export function readAskPeriod(text: string, today: string, fy: FiscalYear | null): AskRange | null {
  const t = text.replace(/\s+/g, ' ');
  const dates = [...t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)].map((m) => {
    let y = Number(m[3]);
    if (y < 100) y += y > 40 ? 2500 : 2000;   // 69 = 2569 · 26 = 2026
    const iso = ymd(ceYear(y), Number(m[2]), Number(m[1]));
    return isIsoDate(iso) ? iso : null;
  }).filter((x): x is string => !!x);
  if (dates.length >= 2) return dates[0]! <= dates[1]! ? { from: dates[0]!, to: dates[1]! } : { from: dates[1]!, to: dates[0]! };
  if (dates.length === 1) return { from: dates[0]!, to: dates[0]! };
  if (/วันนี้|ตอนนี้/.test(t)) return { from: today, to: today };
  if (/เมื่อวาน/.test(t)) { const y = addDays(today, -1); return { from: y, to: y }; }
  if (/สัปดาห์นี้|อาทิตย์นี้/.test(t)) { const dow = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; return { from: addDays(today, -dow), to: today }; }
  const year = /(?:ปี|พ\.ศ\.|ค\.ศ\.)?\s*(\d{4})/.exec(t);
  const yNum = year ? ceYear(Number(year[1])) : null;
  const month = TH_MONTHS.find(([re]) => re.test(t))?.[1] ?? null;
  if (month) {
    // ไม่ระบุปี = เดือนนั้นล่าสุดที่ไม่เกินวันนี้
    let y = yNum ?? Number(today.slice(0, 4));
    if (!yNum && ymd(y, month) > today) y -= 1;
    const from = ymd(y, month);
    return { from, to: endOfMonth(from) };
  }
  const monthStart = ymd(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
  if (/เดือนที่แล้ว|เดือนก่อน|เดือนที่ผ่านมา/.test(t)) { const from = addMonths(monthStart, -1); return { from, to: endOfMonth(from) }; }
  if (/เดือนนี้/.test(t)) return { from: monthStart, to: today };
  if (/ไตรมาส(ที่แล้ว|ก่อน)/.test(t)) return quarterOf(addMonths(quarterOf(today).from, -3));
  if (/ไตรมาสนี้/.test(t)) return { from: quarterOf(today).from, to: today };
  if (/ปี(ที่แล้ว|ก่อน)/.test(t)) {
    if (fy) return { from: addMonths(fy.start, -12), to: addDays(fy.start, -1) };
    const y = Number(today.slice(0, 4)) - 1; return { from: ymd(y, 1), to: ymd(y, 12, 31) };
  }
  if (yNum && yNum > 1900 && yNum < 2200) {
    // "ปี 2569" = ปีบัญชีที่ตรงกับปีนั้น (ปีบัญชีเริ่มเดือนเดียวกับปีบัญชีปัจจุบัน)
    const startMonth = fy ? Number(fy.start.slice(5, 7)) : 1;
    const from = ymd(startMonth === 1 ? yNum : yNum - 1, startMonth);
    return { from, to: addDays(addMonths(from, 12), -1) };
  }
  if (/ปีนี้|ทั้งปี/.test(t)) return fy ? { from: fy.start, to: today < fy.end ? today : fy.end } : { from: ymd(Number(today.slice(0, 4)), 1), to: today };
  return null;
}

/** ช่วงวันที่ที่ใช้จริงตามชนิดคำถาม — ไม่ระบุ: ช่วง = ต้นเดือนถึงวันนี้ · ณ วันที่ = วันนี้ · เดือนภาษี = เดือนนี้ */
export function askRangeFor(kind: AskKind, r: AskRange | null, today: string): AskRange {
  const monthStart = `${today.slice(0, 7)}-01`;
  if (kind === 'any') return r ?? { from: '', to: '' };   // ค้นหาเอกสาร: ไม่ระบุ = ทุกวันที่
  if (kind === 'asof') { const to = r ? r.to : today; return { from: to, to }; }
  if (kind === 'month') { const from = r ? `${r.to.slice(0, 7)}-01` : monthStart; return { from, to: endOfMonth(from) }; }
  if (!r) return { from: monthStart, to: today };
  // ยาวเกิน 3 ปี (รายงานรับไม่ได้) = ตัดเหลือ 3 ปีล่าสุดของช่วง
  const min = addDays(addMonths(r.to, -36), 1);
  return { from: r.from < min ? min : r.from, to: r.to };
}

/**
 * ปุ่ม "ดูช่วงอื่น" ใต้คำตอบ (เจ้าของ 15/12/2569 คำตอบเดือนนี้เป็น 0 แล้วไม่รู้จะถามต่ออย่างไร)
 * ช่วง = เดือนนี้ เดือนที่แล้ว ปีนี้ ปีที่แล้ว (ปีบัญชี) · ภาษีรายเดือน = เดือนนี้ เดือนที่แล้ว · ณ วันที่ = ไม่มี · ไม่แสดงช่วงที่ตอบไปแล้ว
 * ข้อความที่ส่ง = ชื่อคำถาม + ช่วง (เซิร์ฟเวอร์อ่านช่วงจากข้อความ ไม่เรียก AI)
 */
export function askOtherPeriods(q: AskQuestion, current: AskRange, today: string, fy: FiscalYear | null): Array<{ id: string; label: string; example: string }> {
  if (q.kind === 'asof' || q.kind === 'any') return [];
  const words = q.kind === 'month' ? ['เดือนนี้', 'เดือนที่แล้ว'] : ['เดือนนี้', 'เดือนที่แล้ว', 'ปีนี้', 'ปีที่แล้ว'];
  const out: Array<{ id: string; label: string; example: string }> = [];
  for (const w of words) {
    const r = askRangeFor(q.kind, readAskPeriod(w, today, fy), today);
    if (r.from === current.from && r.to === current.to) continue;
    out.push({ id: q.id, label: w, example: `${q.title} ${w}` });
  }
  return out;
}

/* ------------------------------------------------------------------ AI (เข้าใจคำถามเท่านั้น) */
export const ASK_SYSTEM = [
  'คุณช่วยโปรแกรมบัญชี Buddy Account เข้าใจคำถามของผู้ใช้ที่ถามข้อมูลบริษัทของตัวเอง',
  'งานของคุณคือเลือกว่าคำถามตรงกับ "คำถามสำเร็จรูป" ข้อไหน และช่วงวันที่ไหน เท่านั้น — คุณไม่เห็นข้อมูลบัญชี และไม่ต้องตอบตัวเลข',
  'กติกา:',
  '1. question_id ต้องเป็นรหัสในรายการที่ให้มาเท่านั้น ไม่ตรงข้อใดเลย (เช่น ถามวิธีใช้โปรแกรม ถามเรื่องอื่น หรือขอให้ทำรายการ) = "none"',
  '2. วันที่ตอบเป็น ปปปป-ดด-วว แบบ ค.ศ. เสมอ (ปี พ.ศ. ลบ 543) · ไม่ระบุช่วงเวลา = from/to/as_of เป็น "" (โปรแกรมใช้ค่าเริ่มต้นเอง)',
  '3. "ปีนี้/ปีที่แล้ว" = ปีบัญชีที่ให้มา · "เดือนนี้" = ต้นเดือนถึงวันนี้ · คำถาม ณ วันที่ (ยอดคงค้าง ยอดคงเหลือ) ใช้ as_of · คำถามช่วงเวลาใช้ from/to',
  '4. ข้อความ [ตัวเลข] [อีเมล] คือข้อมูลที่โปรแกรมลบออกก่อนส่งมา — ไม่ต้องเดา',
  '5. entity = ชื่อหรือรหัสลูกค้า ผู้จำหน่าย สินค้า หรือคำที่ใช้ค้นเอกสาร ตามที่ผู้ใช้พิมพ์ (คัดลอกคำเดิม ไม่แปล ไม่เติมคำว่า ลูกค้า/บริษัท ที่ผู้ใช้ไม่ได้พิมพ์) · คำถามที่ไม่ต้องระบุตัวตน หรือผู้ใช้หมายถึงรายที่กำลังคุยอยู่ (เขา รายนี้ ลูกค้าคนนี้ สินค้านี้) = ""',
  '6. "คำถามก่อนหน้า" ให้มาเพื่อเข้าใจคำถามต่อเนื่อง เช่น ก่อนหน้าถามยอดขายของลูกค้า แล้วถาม "แล้วกำไรล่ะ" = กำไรขั้นต้นจากลูกค้ารายเดิม (entity "")',
].join('\n');
export const ASK_SCHEMA = {
  type: 'object',
  properties: {
    question_id: { type: 'string', enum: [...ASK_QUESTIONS.map((q) => q.id), 'none'] },
    from: { type: 'string', description: 'วันเริ่ม ปปปป-ดด-วว (ค.ศ.) หรือ ""' },
    to: { type: 'string', description: 'วันสิ้นสุด ปปปป-ดด-วว (ค.ศ.) หรือ ""' },
    as_of: { type: 'string', description: 'ณ วันที่ ปปปป-ดด-วว (ค.ศ.) หรือ ""' },
    entity: { type: 'string', description: 'ชื่อ/รหัส/คำค้น ตามที่ผู้ใช้พิมพ์ หรือ ""' },
  },
  required: ['question_id', 'from', 'to', 'as_of', 'entity'],
  additionalProperties: false,
} as const;
/** ข้อความที่ส่งให้ AI — คำถาม (ลบข้อมูลแล้ว) วันนี้ ปีบัญชี และรายการคำถามสำเร็จรูป · ไม่มีข้อมูลบริษัท */
export interface AskTalk {
  /** ชนิดของตัวตนที่กำลังคุยอยู่ (ไม่ส่งชื่อ/รหัสให้ AI) */
  topics?: AskEntity[];
  /** คำถามก่อนหน้า (ลบข้อมูลแล้ว) */
  prev?: string | null;
}
const ENTITY_TH: Record<AskEntity, string> = { customer: 'ลูกค้ารายหนึ่ง', supplier: 'ผู้จำหน่ายรายหนึ่ง', item: 'สินค้าตัวหนึ่ง', doc: 'เอกสาร' };
const KIND_TH = (k: AskKind) => (k === 'asof' ? 'ณ วันที่' : k === 'month' ? 'เดือนภาษี (from/to = ทั้งเดือน)' : k === 'any' ? 'ช่วงวันที่ถ้าผู้ใช้ระบุ' : 'ช่วงวันที่');
export function askPrompt(question: string, today: string, fy: FiscalYear | null, talk: AskTalk = {}): string {
  const topics = (talk.topics ?? []).filter((t) => t !== 'doc');
  return [
    `วันนี้: ${today}`,
    `ปีบัญชีปัจจุบัน: ${fy ? `${fy.start} ถึง ${fy.end}` : 'ไม่ทราบ (ใช้ปีปฏิทิน)'}`,
    'คำถามสำเร็จรูป (รหัส: ความหมาย · ชนิดช่วงวันที่):',
    ...ASK_QUESTIONS.map((q) => `- ${q.id}: ${q.title} · ${KIND_TH(q.kind)}${q.entity ? ` · ต้องระบุ${q.entity === 'doc' ? 'คำค้น' : ENTITY_TH[q.entity].replace('รายหนึ่ง', '').replace('ตัวหนึ่ง', '')}` : ''} · เช่น "${q.example}"`),
    '',
    ...(topics.length ? [`กำลังคุยเรื่อง: ${topics.map((t) => ENTITY_TH[t]).join(' และ ')} (โปรแกรมจำไว้แล้ว)`] : []),
    ...(talk.prev ? [`คำถามก่อนหน้า: ${talk.prev}`] : []),
    `คำถามของผู้ใช้: ${question}`,
  ].join('\n');
}
/** ผลจาก AI → คำถาม + ช่วงวันที่ (ตรวจรูปแบบวันที่ · ผิด = ใช้ค่าที่อ่านเอง) */
export function askFromAi(out: unknown, text: string, today: string, fy: FiscalYear | null): { question: AskQuestion | null; range: AskRange | null; entity: string | null } {
  const o = (out ?? {}) as { question_id?: unknown; from?: unknown; to?: unknown; as_of?: unknown; entity?: unknown };
  const question = typeof o.question_id === 'string' ? askQuestion(o.question_id) : null;
  if (!question) return { question: null, range: null, entity: null };
  const ent = typeof o.entity === 'string' ? o.entity.replace(/\[(ตัวเลข|อีเมล)\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const entity = question.entity && ent.length >= 2 ? ent : null;
  const own = readAskPeriod(text, today, fy);
  if (question.kind === 'asof') return { question, entity, range: isIsoDate(o.as_of) ? { from: o.as_of, to: o.as_of } : isIsoDate(o.to) ? { from: o.to, to: o.to } : own };
  if (isIsoDate(o.from) && isIsoDate(o.to) && o.from <= o.to) return { question, entity, range: { from: o.from, to: o.to } };
  return { question, entity, range: own };
}

/* ------------------------------------------------------------------ ตัวตนในคำถาม (ไม่ใช้ AI) */
/** รหัส/เลขที่ที่พิมพ์มา (มีตัวเลข) เช่น IV6912001 C-0012 A100 — โปรแกรมค้นเอง (ถูกลบออกก่อนส่ง AI) */
export function askCodeTokens(text: string): string[] {
  const out = new Set<string>();
  // รหัสมีขีด/ทับ (11-SERV-000001 C-0012) · ตัวอักษรปนตัวเลข (IV6912001 A100 12AB) · ตัวเลขล้วน 5 หลักขึ้นไป — ไม่รวมวันที่ 1/3/2569
  for (const m of text.normalize('NFC').matchAll(/[A-Za-z0-9]+(?:[-/][A-Za-z0-9]+)+|[A-Za-z]+\d[A-Za-z0-9]*|\d+[A-Za-z][A-Za-z0-9]*|\b\d{5,}\b/g)) {
    const t = m[0];
    if (t.length >= 3 && /\d/.test(t) && !/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(t)) out.add(t);
  }
  return [...out].slice(0, 5);
}
/** คำที่ไม่ใช่ชื่อ (ตัดออกเมื่อหาชื่อจากคำถามเอง) */
const NOT_NAME = new RegExp(['ลูกค้า', 'ผู้จำหน่าย', 'ซัพพลายเออร์', 'สินค้า', 'ยอดขายให้', 'ยอดขาย', 'ยอดซื้อจาก', 'ยอดซื้อ', 'ขายอะไรให้', 'ขายให้', 'ขายได้', 'ซื้อจาก', 'ซื้ออะไร', 'ซื้อไป',
  'กำไรขั้นต้น', 'กำไร', 'ต้นทุน', 'ค้างชำระ', 'ค้างจ่าย', 'ค้นหา', 'หาเอกสาร', 'เอกสาร', 'เลขที่', 'ราคาขาย', 'ราคา', 'คงเหลือ', 'สต็อก', 'รายนี้', 'คนนี้', 'ตัวนี้', 'แล้วล่ะ', 'ทั้งหมด', 'รายการ', 'ขอดู', 'ช่วยหา']
  .sort((x, y) => y.length - x.length).join('|'), 'g');
/** ชื่อ/คำค้นจากคำถาม (ไม่ใช้ AI): ตัดคำบอกช่วงเวลา คำถาม และวันที่ — สั้นกว่า 2 ตัว = null */
export function askEntityText(text: string): string | null {
  const t = stripPeriodWords(text.normalize('NFC'))
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ').replace(/(?:ปี|พ\.ศ\.|ค\.ศ\.)\s*\d{4}/g, ' ')
    .replace(/มกรา\S*|กุมภา\S*|มีนา\S*|เมษา\S*|พฤษภา\S*|มิถุนา\S*|กรกฎา\S*|สิงหา\S*|กันยา\S*|ตุลา\S*|พฤศจิกา\S*|ธันวา\S*/g, ' ')
    .replace(NOT_NAME, ' ').replace(/[?？!,:;()"'“”]/g, ' ')
    .replace(/(บ้าง|เท่าไร|เท่าไหร่|ล่ะ|ครับ|ค่ะ|คะ|หน่อย|ไหม|มั้ย)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  // สรรพนาม/รายเดิม = หมายถึงเรื่องที่กำลังคุย (ไม่ใช่ชื่อ)
  if (TOPIC_WORDS.test(t)) return null;
  return t.length >= 2 ? t.slice(0, 80) : null;
}
const TOPIC_WORDS = /^(?:แล้ว\s*)?(?:เขา|เค้า|เธอ|มัน|ท่าน|รายนี้|รายเดิม|คนนี้|คนเดิม|ตัวนี้|ตัวเดิม|ร้านนี้|บริษัทนี้|อันนี้|แล้ว)?$/;

/* ------------------------------------------------------------------ คำตอบ (ตัวเลขจากรายงานของโปรแกรม) */
export type AskValueKind = 'money' | 'int' | 'pct' | 'text';
export interface AskFigure { label: string; value: string | null; kind: AskValueKind; /** ตัวเลขที่ควรสังเกต (ติดลบ/เกินกำหนด) */ warn?: boolean; /** เปิดเอกสาร/หน้าจอ (คลิกที่ชื่อ) */ link?: string }
export interface AskList { title: string; rows: AskFigure[] }
export interface AskAnswer { figures: AskFigure[]; lists: AskList[]; note?: string }

/** ส่วนของแดชบอร์ดที่ใช้ (GET /api/v1/dashboard) */
export interface AskDashboard {
  kpis: { current: Record<string, string | number | null> };
  trend: Array<{ docs: number }>;
  aging: { buckets: string[]; ar: Array<string | null>; ap: Array<string | null> };
  top_customers: Array<{ code: string | null; name: string; amount: string | null }>;
  top_suppliers: Array<{ code: string | null; name: string; amount: string | null }>;
  top_items: Array<{ code: string; name: string; qty: string; amount: string | null }>;
}
const k = (D: AskDashboard, key: string) => { const v = D.kpis.current[key]; return v === null || v === undefined ? null : String(v); };
const fig = (label: string, value: string | null, kind: AskValueKind = 'money', warn = false): AskFigure => ({ label, value, kind, ...(warn ? { warn } : {}) });
const sum = (xs: Array<string | null | undefined>) => xs.reduce((s, x) => s.plus(d(x ?? 0)), ZERO);
const neg = (x: string | null) => x !== null && d(x).isNegative();
const pos = (x: string | null | undefined) => x !== null && x !== undefined && d(x).gt(0);
const top = (title: string, rows: Array<{ code: string | null; name: string; amount: string | null }>, n = 5): AskList[] =>
  rows.length ? [{ title, rows: rows.slice(0, n).map((r, i) => fig(`${i + 1}. ${r.code ? r.code + ' ' : ''}${r.name}`, r.amount)) }] : [];

export function answerFromDashboard(id: string, D: AskDashboard): AskAnswer {
  switch (id) {
    case 'sales': return { figures: [fig('ยอดขาย (ก่อน VAT หักลดหนี้แล้ว)', k(D, 'sales')), fig('จำนวนเอกสารขาย', String(D.trend.reduce((s, x) => s + Number(x.docs || 0), 0)), 'int')], lists: [] };
    case 'purchases': return { figures: [fig('ยอดซื้อ (ก่อน VAT หักส่งคืนแล้ว)', k(D, 'purchases'))], lists: [] };
    case 'profit': return { figures: [fig('รายได้', k(D, 'revenue')), fig('ค่าใช้จ่าย', k(D, 'expense')), fig('กำไร (ขาดทุน) สุทธิ', k(D, 'profit'), 'money', neg(k(D, 'profit'))), fig('อัตรากำไร', k(D, 'margin'), 'pct')],
      lists: [], ...(k(D, 'revenue') === null ? { note: 'ช่วงนี้ยังไม่มีรายการรายได้/ค่าใช้จ่ายในบัญชี' } : {}) };
    case 'cash': return { figures: [fig('เงินสดรับ', k(D, 'cash_in')), fig('เงินสดจ่าย', k(D, 'cash_out')), fig('สุทธิ', k(D, 'cash_net'), 'money', neg(k(D, 'cash_net'))), fig('จำนวนใบสำคัญ', k(D, 'cash_vouchers'), 'int')], lists: [] };
    case 'ar': case 'ap': {
      const b = id === 'ar' ? D.aging.ar : D.aging.ap;
      const over = sum(b.slice(1));
      return { figures: [fig(id === 'ar' ? 'ลูกหนี้คงค้างรวม' : 'เจ้าหนี้คงค้างรวม', k(D, id)), fig('ในจำนวนนี้เกินกำหนดแล้ว', over.toFixed(2), 'money', over.gt(0))],
        lists: [{ title: 'แยกตามอายุหนี้', rows: D.aging.buckets.map((label, i) => fig(label, b[i] ?? '0.00', 'money', i >= 3 && pos(b[i]))) }] };
    }
    case 'top_customers': return { figures: [fig('ยอดขายรวมช่วงนี้', k(D, 'sales'))], lists: top('ลูกค้า 5 อันดับแรก (ยอดก่อน VAT)', D.top_customers) };
    case 'top_suppliers': return { figures: [fig('ยอดซื้อรวมช่วงนี้', k(D, 'purchases'))], lists: top('ผู้จำหน่าย 5 อันดับแรก (ยอดก่อน VAT)', D.top_suppliers) };
    case 'top_items': return { figures: [fig('ยอดขายรวมช่วงนี้', k(D, 'sales'))], lists: D.top_items.length ? [{ title: 'สินค้า 5 อันดับแรก (ยอดก่อน VAT · จำนวน)', rows: D.top_items.slice(0, 5).map((r, i) => fig(`${i + 1}. ${r.code} ${r.name} · ${r.qty}`, r.amount)) }] : [] };
    default: return { figures: [], lists: [] };
  }
}

/** ตัวเลขทุกตัวในคำตอบเป็นศูนย์/ว่าง (ช่วงนี้ยังไม่มีรายการ) */
export function askAllZero(a: Pick<AskAnswer, 'figures' | 'lists'>): boolean {
  const vals = [...a.figures, ...a.lists.flatMap((l) => l.rows)].filter((f) => f.kind !== 'text');
  return vals.length > 0 && vals.every((f) => f.value === null || f.value === '' || d(f.value).isZero());
}
/** แถวเอกสาร/รายการของรายงาน (ไม่นับหัวกลุ่ม ยอดรวม บรรทัดต่อ รายละเอียด และเอกสารที่ยกเลิก) */
export const reportItemRows = (r: Pick<ReportResult, 'rows'>): ReportRow[] => r.rows.filter((x) => (!x.t || x.t === 'row') && !x.muted);
/** ยอดรวมทั้งรายงาน (แถว total สุดท้าย) ของคอลัมน์ key */
export function reportTotal(r: Pick<ReportResult, 'rows'>, key: string): string | null {
  const t = [...r.rows].reverse().find((x) => x.t === 'total');
  const v = t?.c[key];
  return v === null || v === undefined || v === '' ? null : String(v);
}
/** ทะเบียนเอกสารหลายชนิด → จำนวนใบและยอดรวมทั้งสิ้นแต่ละชนิด (ทะเบียนรับ/จ่ายชำระไม่มีช่องรวมทั้งสิ้น = จำนวนใบอย่างเดียว) */
export function answerFromRegisters(parts: Array<{ label: string; result: Pick<ReportResult, 'rows'> }>): AskAnswer {
  const n = parts.map((p) => reportItemRows(p.result).length);
  const total = n.reduce((s, x) => s + x, 0);
  return {
    figures: [fig('รวมทุกชนิด (ไม่นับที่ยกเลิก)', String(total), 'int')],
    lists: [{ title: 'แยกตามชนิดเอกสาร', rows: parts.map((p, i) => {
      const net = reportTotal(p.result, 'net');
      return { label: `${p.label} ${n[i]} ใบ`, value: net, kind: net === null ? 'text' : 'money' } as AskFigure;
    }) }],
  };
}
/** สรุปภาษีมูลค่าเพิ่มของเดือน (รายงาน 6.1) */
export function answerFromVat(r: Pick<ReportResult, 'rows'>): AskAnswer {
  const row = (label: string) => r.rows.find((x) => String(x.c.item ?? '').trim() === label);
  const sale = row('มูลค่าขายที่ต้องเสียภาษี'), buy = row('ขอคืนได้');
  const t = [...r.rows].reverse().find((x) => x.t === 'total');
  const due = String(t?.c.item ?? '');
  return { figures: [
    fig('ภาษีขาย', sale?.c.vat == null ? '0.00' : String(sale.c.vat)), fig('ยอดขายที่ต้องเสียภาษี', sale?.c.base == null ? '0.00' : String(sale.c.base)),
    fig('ภาษีซื้อที่ขอคืนได้', buy?.c.vat == null ? '0.00' : String(buy.c.vat)),
    fig(due || 'ภาษีที่ต้องชำระ', t?.c.vat == null ? '0.00' : String(t.c.vat), 'money', due === 'ภาษีที่ต้องชำระ' && pos(t?.c.vat == null ? null : String(t.c.vat))),
  ], lists: [] };
}
/** รายงานรายการ (เช่น สินค้าต่ำกว่าจุดสั่งซื้อ เช็ค) → จำนวนรายการ ยอดรวม และ 5 รายการแรก */
export function answerFromList(title: string, r: Pick<ReportResult, 'rows' | 'columns'>, moneyKey: string | null): AskList & { count: number; total: string | null } {
  const rows = reportItemRows(r);
  const textCols = r.columns.filter((c) => !c.kind || c.kind === 'text' || c.kind === 'mono').slice(0, 2).map((c) => c.key);
  const mKey = moneyKey ?? r.columns.find((c) => c.kind === 'money')?.key ?? null;
  return {
    title, count: rows.length, total: mKey ? reportTotal(r, mKey) ?? (sum(rows.map((x) => (x.c[mKey] === null || x.c[mKey] === undefined ? null : String(x.c[mKey])))).toFixed(2)) : null,
    rows: rows.slice(0, 5).map((x) => fig(textCols.map((c) => String(x.c[c] ?? '')).filter(Boolean).join(' '), mKey && x.c[mKey] != null ? String(x.c[mKey]) : null, mKey ? 'money' : 'text')),
  };
}

/* ------------------------------------------------------------------ ถามเจาะรายตัว (HANDOFF 336) */
const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
/** แถวข้อมูลของสรุปยอดขาย/ซื้อ (7.6 / 8.2) เรียงตามยอดมากไปน้อย */
const byNet = (r: Pick<ReportResult, 'rows'>) => reportItemRows(r).sort((x, y) => d(str(y.c.net) ?? 0).cmp(d(str(x.c.net) ?? 0)));
const docsOf = (r: Pick<ReportResult, 'rows'>) => reportItemRows(r).reduce((n, x) => n + Number(x.c.docs ?? 0), 0);
const qtyText = (v: unknown) => { const q = str(v); return q === null ? '' : ` · จำนวน ${d(q).toDecimalPlaces(4).toString()}`; };

/** ยอดขาย/ซื้อของคู่ค้ารายเดียว — สรุปยอดตามเดือน (7.6/8.2 by=month กรองรหัส) */
export function answerPartyTotals(r: Pick<ReportResult, 'rows'>, sales: boolean): AskAnswer {
  const months = reportItemRows(r);
  const gp = reportTotal(r, 'gp');
  return {
    figures: [fig(sales ? 'ยอดขาย (ก่อน VAT หักลดหนี้แล้ว)' : 'ยอดซื้อ (ก่อน VAT หักส่งคืนแล้ว)', reportTotal(r, 'net') ?? '0.00'), fig(sales ? 'จำนวนเอกสารขาย' : 'จำนวนเอกสารซื้อ', String(docsOf(r)), 'int'),
      ...(sales ? [fig('กำไรขั้นต้น', gp ?? '0.00', 'money', neg(gp))] : [])],
    lists: months.length > 1 ? [{ title: 'แยกตามเดือน', rows: months.slice(-12).map((x) => fig(String(x.c.code ?? ''), str(x.c.net))) }] : [],
  };
}
/** สินค้าที่ขายให้ลูกค้า — สรุปยอดขายตามสินค้า (7.6 by=item กรองลูกค้า) 10 อันดับตามยอด */
export function answerPartyItems(r: Pick<ReportResult, 'rows'>): AskAnswer {
  const rows = byNet(r);
  return {
    figures: [fig('ยอดขายรวม (ก่อน VAT)', reportTotal(r, 'net') ?? '0.00'), fig('จำนวนรายการสินค้า', String(rows.length), 'int')],
    lists: rows.length ? [{ title: rows.length > 10 ? `สินค้า 10 อันดับแรก (จาก ${rows.length} รายการ)` : 'สินค้าที่ขาย', rows: rows.slice(0, 10).map((x) => fig(`${x.c.code ?? ''} ${x.c.name ?? ''}${qtyText(x.c.qty)}`.trim(), str(x.c.net))) }] : [],
  };
}
/** กำไรขั้นต้นจากลูกค้า (7.6 by=customer) + สินค้าที่ทำกำไรมากสุด (7.6 by=item) */
export function answerPartyProfit(total: Pick<ReportResult, 'rows'>, items: Pick<ReportResult, 'rows'>): AskAnswer {
  const gp = reportTotal(total, 'gp'), pct = reportTotal(total, 'pct');
  const best = reportItemRows(items).sort((x, y) => d(str(y.c.gp) ?? 0).cmp(d(str(x.c.gp) ?? 0)));
  return {
    figures: [fig('ยอดขาย (ก่อน VAT)', reportTotal(total, 'net') ?? '0.00'), fig('ต้นทุนขาย', reportTotal(total, 'cost') ?? '0.00'), fig('กำไรขั้นต้น', gp ?? '0.00', 'money', neg(gp)), fig('อัตรากำไรขั้นต้น', pct, 'pct')],
    lists: best.length ? [{ title: 'สินค้าที่ทำกำไรขั้นต้นมากสุด', rows: best.slice(0, 5).map((x) => fig(`${x.c.code ?? ''} ${x.c.name ?? ''}`.trim(), str(x.c.gp), 'money', neg(str(x.c.gp)))) }] : [],
    note: 'ต้นทุน = ต้นทุนสินค้าที่ตัดสต๊อก · บริการ/รายการที่ไม่ตัดสต๊อกไม่มีต้นทุน',
  };
}
/** ยอดขายของสินค้า: ยอดรวม จำนวน กำไรขั้นต้น (7.6 by=item กรองสินค้า) + ลูกค้าที่ซื้อมากสุด (7.6 by=customer) */
export function answerItemSales(item: Pick<ReportResult, 'rows'>, customers: Pick<ReportResult, 'rows'>): AskAnswer {
  const row = reportItemRows(item)[0];
  const gp = reportTotal(item, 'gp');
  const top5 = byNet(customers).slice(0, 5);
  return {
    figures: [fig('ยอดขาย (ก่อน VAT)', reportTotal(item, 'net') ?? '0.00'), fig('จำนวนที่ขาย', row ? str(row.c.qty) : '0', 'text'), fig('จำนวนเอกสาร', String(docsOf(item)), 'int'), fig('กำไรขั้นต้น', gp ?? '0.00', 'money', neg(gp))],
    lists: top5.length ? [{ title: 'ลูกค้าที่ซื้อมากสุด', rows: top5.map((x) => fig(`${x.c.code ?? ''} ${x.c.name ?? ''}`.trim(), str(x.c.net))) }] : [],
  };
}
/** บิลค้างของคู่ค้ารายเดียว (1.A.2 / 2.A.2 แบบละเอียด) — ยอดค้าง จำนวนใบ เกินกำหนด + 8 ใบที่ค้างนานสุด (คลิกเปิดเอกสาร) */
export function answerOutstanding(r: Pick<ReportResult, 'rows'>, ys: YearSystem): AskAnswer {
  const bills = reportItemRows(r);
  const over = bills.filter((x) => Number(x.c.days ?? 0) > 0);
  const overSum = sum(over.map((x) => str(x.c.out)));
  const oldest = [...bills].sort((x, y) => String(x.c.due ?? x.c.date ?? '').localeCompare(String(y.c.due ?? y.c.date ?? ''))).slice(0, 8);
  return {
    figures: [fig('ยอดค้างรวม', reportTotal(r, 'out') ?? '0.00'), fig('จำนวนบิลที่ค้าง', String(bills.length), 'int'), fig(`เกินกำหนดแล้ว ${over.length} ใบ`, overSum.toFixed(2), 'money', overSum.gt(0))],
    lists: oldest.length ? [{ title: bills.length > 8 ? `บิลที่ค้างนานสุด 8 ใบ (จาก ${bills.length} ใบ)` : 'บิลที่ค้าง', rows: oldest.map((x) => ({
      ...fig(`${x.c.no ?? ''} ลงวันที่ ${x.c.date ? formatDate(String(x.c.date).slice(0, 10), ys) : '-'}${Number(x.c.days ?? 0) > 0 ? ` · เกินกำหนด ${x.c.days} วัน` : ''}`, str(x.c.out), 'money', Number(x.c.days ?? 0) > 0),
      ...(x.link ? { link: x.link } : {}),
    })) }] : [],
  };
}
