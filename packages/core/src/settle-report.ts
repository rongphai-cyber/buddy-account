/**
 * รายละเอียดรายงานรับชำระหนี้ 1.9 / จ่ายชำระหนี้ 2.9 (HANDOFF 217 — เจ้าของ 30/11/2569 "ขอแสดงรายละเอียดการรับ หรือจ่ายชำระมากกว่านี้")
 * กฎที่ไม่ขึ้นกับฐานข้อมูล: ยอดคงค้างรวมของคู่ค้าหลังแต่ละใบ · บรรทัด "รับชำระโดย/จ่ายชำระโดย" + ตรวจว่ารวมเท่ายอดรับชำระ · สรุปตามวิธีชำระ · แผ่ตารางย่อยเป็นแถวสำหรับ Excel/CSV
 * ยอดที่ตัดนับตามกติกาเดียวกับ 1.A ลูกหนี้คงค้าง ณ วันที่ (server: reports/settled.ts)
 */
import { d, type Decimal, type MoneyInput } from './money.js';
import type { ReportColumn, ReportResult, ReportRow } from './reports.js';

/** ลำดับของเอกสาร: วันที่ แล้วเลขที่ (เทียบแบบรหัสอักขระ = COLLATE "C" ฝั่งฐานข้อมูล) */
export interface DocPoint { date: string; key: string }
const cmp = (a: DocPoint, b: DocPoint) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** บิล/ใบเพิ่มหนี้/ใบลดหนี้ของคู่ค้า (ยอดตามเครื่องหมาย ใบลดหนี้ติดลบ) */
export interface BalanceDoc { date: string; amount: MoneyInput }
/** รายการตัดหนี้ที่นับ (ไม่ยกเลิก): วันที่/เลขที่ของใบรับ-จ่ายชำระ · invDate = วันที่ของบิลที่ถูกตัด · ยอดตามเครื่องหมายของบิล */
export interface BalanceSettlement extends DocPoint { invDate: string; amount: MoneyInput }

/**
 * ยอดคงค้างรวมของคู่ค้าทันทีหลังเอกสาร (วันที่ D เลขที่ K) แต่ละใบ — กติกาเดียวกับ 1.A ณ วันที่ D:
 *  บิลที่ลงวันที่ ≤ D − รายการตัดของบิลเหล่านั้นที่ลงวันที่ ≤ D · ต่างเพียงวันเดียวกัน นับเฉพาะใบรับ/จ่ายชำระที่เลขที่ไม่เกิน K
 *  (ใบสุดท้ายของวัน = ยอด 1.A ณ วันนั้นพอดี)
 * คืนยอดเรียงตาม points ที่ส่งมา
 */
export function balancesAfter(docs: BalanceDoc[], setts: BalanceSettlement[], points: DocPoint[]): Decimal[] {
  const ds = [...docs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // รายการตัดนับเมื่อ (D,K) ≥ max((วันที่,เลขที่ของใบชำระ), (วันที่บิล, '')) — บิลที่ลงวันที่หลังวันชำระ (ข้อมูลย้ายมา) นับเมื่อถึงวันที่บิล
  const ss = setts.map((s) => { const own = { date: s.date, key: s.key }, inv = { date: s.invDate, key: '' }; return { t: cmp(own, inv) >= 0 ? own : inv, amount: d(s.amount) }; }).sort((a, b) => cmp(a.t, b.t));
  const order = points.map((p, i) => ({ p, i })).sort((a, b) => cmp(a.p, b.p));
  const out: Decimal[] = new Array(points.length);
  let di = 0, si = 0, bal = d(0);
  for (const { p, i } of order) {
    while (di < ds.length && ds[di]!.date <= p.date) bal = bal.plus(d(ds[di++]!.amount));
    while (si < ss.length && cmp(ss[si]!.t, p) <= 0) bal = bal.minus(ss[si++]!.amount);
    out[i] = bal;
  }
  return out;
}

/** วิธีรับ/จ่ายชำระหนึ่งบรรทัดของเอกสาร (doc_payment + md_payment_method + เช็ค/บัญชีเงินฝาก) */
export interface PaidByPayment { kind: string; method: string; amount: MoneyInput; detail?: string | null; /** บัญชีเงินฝาก (โอน) สำหรับสรุปแยกบัญชี */ bank?: string | null }
export interface PaidByInput {
  direction: 'R' | 'P';
  /** ยอดรับ/จ่ายชำระของเอกสาร (ยอดตัดหนี้สุทธิ — ใบลดหนี้ติดลบ) */
  total: MoneyInput;
  cash: MoneyInput; deposit?: MoneyInput; wht?: MoneyInput; discount?: MoneyInput; interest?: MoneyInput; fx?: MoneyInput;
  payments: PaidByPayment[];
  /** รายการที่แพลตฟอร์มหักก่อนโอน (ยอดที่ถูกหักจริง = chargeDeducted) */
  charges?: Array<{ label: string; amount: MoneyInput }>;
  depositRef?: string | null; whtRef?: string | null;
}
/** key = กลุ่มสำหรับสรุปท้ายรายงาน */
export interface PaidByLine { key: string; label: string; detail: string; amount: string }

const KIND_KEY: Record<string, string> = { CASH: 'CASH', CHEQUE: 'CHEQUE', WHT: 'WHT', DISCOUNT: 'DISCOUNT', DEPOSIT: 'DEPOSIT', FX: 'FX' };
/**
 * บรรทัด "รับชำระโดย / จ่ายชำระโดย" ที่รวมแล้วต้องเท่ายอดรับ/จ่ายชำระ (สมการเดียวกับ settlementTotals):
 *  ยอดตัดหนี้ = เงินสด + ชำระโดยอื่น + หักเงินมัดจำ + ภาษีหัก ณ ที่จ่าย + ส่วนลด + รายการที่แพลตฟอร์มหัก − ดอกเบี้ย ∓ กำไรจากอัตราแลกเปลี่ยน
 *  (รับ: กำไรเพิ่มเงินที่ได้ → หักออก · จ่าย: กำไรลดเงินที่จ่าย → บวกกลับ)
 * gap ≠ 0 = ข้อมูลเอกสารไม่ครบ/ไม่ตรง (เช่น ข้อมูลย้ายมา) — รายงานแสดงตัวแดงให้เห็น
 */
export function paidByLines(x: PaidByInput): { lines: PaidByLine[]; sum: string; gap: string; ok: boolean } {
  const lines: PaidByLine[] = [];
  const put = (key: string, label: string, detail: string | null | undefined, amt: Decimal) => { if (!amt.isZero()) lines.push({ key, label, detail: detail ?? '', amount: amt.toFixed(2) }); };
  put('CASH', 'เงินสด', '', d(x.cash));
  for (const p of x.payments) {
    const key = p.kind === 'TRANSFER' ? `TRANSFER:${p.bank ?? ''}` : KIND_KEY[p.kind] ?? `M:${p.method}`;
    put(key, p.method, p.detail, d(p.amount));
  }
  put('DEPOSIT', 'หักเงินมัดจำ', x.depositRef, d(x.deposit));
  put('WHT', 'ภาษีหัก ณ ที่จ่าย', x.whtRef ? `หนังสือรับรองเลขที่ ${x.whtRef}` : '', d(x.wht));
  put('DISCOUNT', 'ส่วนลดเงินสด', '', d(x.discount));
  for (const c of x.charges ?? []) put('CHARGE', 'รายการที่แพลตฟอร์มหัก', c.label, d(c.amount));
  put('INTEREST', x.direction === 'R' ? 'ดอกเบี้ยรับ (บวกเพิ่มจากยอดตัดหนี้)' : 'ดอกเบี้ยจ่าย (บวกเพิ่มจากยอดตัดหนี้)', '', d(x.interest).neg());
  put('FX', 'กำไร(+)/ขาดทุน(−) จากอัตราแลกเปลี่ยน', '', x.direction === 'R' ? d(x.fx).neg() : d(x.fx));
  const s = lines.reduce((t, l) => t.plus(d(l.amount)), d(0));
  const gap = d(x.total).minus(s);
  return { lines, sum: s.toFixed(2), gap: gap.toFixed(2), ok: gap.abs().lt('0.005') };
}

/** สรุปตามวิธีชำระ (ท้ายกลุ่ม/ท้ายรายงาน): รวมตาม key — โอนแยกตามบัญชีเงินฝาก · นับจำนวนบรรทัด */
export function summarizePaidBy(all: PaidByLine[][]): Array<PaidByLine & { n: number }> {
  const m = new Map<string, PaidByLine & { n: number }>();
  for (const l of all.flat()) {
    const g = m.get(l.key);
    if (g) { g.amount = d(g.amount).plus(d(l.amount)).toFixed(2); g.n++; }
    else m.set(l.key, { key: l.key, label: l.key.startsWith('TRANSFER:') ? l.label : l.key === 'CHEQUE' ? 'เช็ค' : l.label, detail: l.key.startsWith('TRANSFER:') ? l.key.slice(9) : '', amount: d(l.amount).toFixed(2), n: 1 });
  }
  return [...m.values()];
}

/**
 * ช่องเงินของแถวใบเสร็จ/ใบจ่ายแบบ Express (HANDOFF 218 — เจ้าของ 30/11/2569 "รายการรับจ่ายชำระ ประมาณนี้ครับ แบบสรุป")
 *  ตัดมัดจำ · เงินสด · เงินโอน/บัตร (โอน บัตร QR และวิธีอื่นที่ไม่ใช่เช็ค) · เช็ค · ส่วนลด · ภาษีหัก ณ ที่จ่าย
 *  · อื่นๆ = รายการที่แพลตฟอร์มหัก − ดอกเบี้ย ∓ กำไรขาดทุนอัตราแลกเปลี่ยน (เครื่องหมายตามสมการของ paidByLines)
 * รวมทุกช่อง = รวมบรรทัดรับ/จ่ายชำระโดย (= ยอดตามใบกำกับ เมื่อข้อมูลครบ)
 */
export interface PaidByBuckets { deposit: string; cash: string; transfer: string; cheque: string; discount: string; wht: string; other: string }
export type PaidByBucket = keyof PaidByBuckets;
export const PAID_BY_BUCKETS: PaidByBucket[] = ['deposit', 'cash', 'transfer', 'cheque', 'discount', 'wht', 'other'];
const BUCKET: Record<string, PaidByBucket> = { CASH: 'cash', CHEQUE: 'cheque', WHT: 'wht', DISCOUNT: 'discount', DEPOSIT: 'deposit', CHARGE: 'other', INTEREST: 'other', FX: 'other' };
/** ช่องของบรรทัดรับ/จ่ายชำระโดย (key จาก paidByLines) — โอนทุกบัญชี และวิธีอื่น (บัตร QR ฯลฯ) อยู่ช่องเงินโอน/บัตร */
export const bucketOf = (key: string): PaidByBucket => BUCKET[key] ?? 'transfer';
export function paidByBuckets(lines: PaidByLine[]): PaidByBuckets {
  const t: Record<PaidByBucket, Decimal> = { deposit: d(0), cash: d(0), transfer: d(0), cheque: d(0), discount: d(0), wht: d(0), other: d(0) };
  for (const l of lines) { const b = bucketOf(l.key); t[b] = t[b].plus(d(l.amount)); }
  return Object.fromEntries(PAID_BY_BUCKETS.map((b) => [b, t[b].toFixed(2)])) as unknown as PaidByBuckets;
}

/* ------------------------------------------------------------------ ส่งออก Excel/CSV */
export interface FlatCell { v: string | number; num?: boolean; /** จำนวนเต็ม (คอลัมน์ int) */ int?: boolean; /** ตัวเลขตามที่รายงานส่งมา (CSV/ข้อความ เช่น 30000.00) */ raw?: string }
export interface FlatRow { level: number; bold?: boolean; cells: FlatCell[] }
const NUMERIC = new Set(['money', 'qty', 'int']);
/**
 * แผ่ผลรายงานเป็นแถวสำหรับแฟ้ม: แถวหลักระดับ 1 · ตารางย่อย (row.sub) = แถวแยกระดับ 2 (ชื่อตาราง หัวคอลัมน์ของตารางย่อย แล้วรายการ)
 * ตัวเลขเป็นตัวเลข (num) · ข้อความอื่นผ่าน text() (เช่น วันที่ตามระบบปีของบริษัท) · มีตารางย่อย → คอลัมน์แรก "ระดับ"
 */
export function flattenReport(r: Pick<ReportResult, 'columns' | 'rows'>, text: (kind: string | undefined, v: string | number) => string): { leveled: boolean; head: string[]; rows: FlatRow[] } {
  const leveled = r.rows.some((x) => x.sub || x.t === 'detail');
  const cellsOf = (cols: ReportColumn[], row: ReportRow): FlatCell[] => cols.map((c) => {
    const v = row.c[c.key];
    if (v === null || v === undefined || v === '') return { v: '' };
    if (NUMERIC.has(c.kind ?? '') && !Number.isNaN(Number(v))) return { v: Number(v), num: true, int: c.kind === 'int', raw: String(v) };
    return { v: text(c.kind, v) };
  });
  const rows: FlatRow[] = [];
  const bold = (t: ReportRow['t']) => t === 'group' || t === 'sub' || t === 'total';
  for (const row of r.rows) {
    if (row.sub) {
      rows.push({ level: 2, bold: true, cells: [{ v: row.sub.title }] });
      rows.push({ level: 2, bold: true, cells: row.sub.columns.map((c) => ({ v: c.label })) });
      for (const x of row.sub.rows) rows.push({ level: 2, bold: bold(x.t), cells: cellsOf(row.sub.columns, x) });
      continue;
    }
    rows.push({ level: row.t === 'detail' ? 2 : 1, bold: bold(row.t), cells: cellsOf(r.columns, row) });
  }
  return { leveled, head: r.columns.map((c) => c.label), rows };
}
