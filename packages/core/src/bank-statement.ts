import Decimal from 'decimal.js';
import { d, ZERO } from './money.js';
import { BE_OFFSET, isoDate, isValidYmd, MONTH_EN_SHORT, MONTH_TH, MONTH_TH_SHORT, parseIso } from './date.js';

/**
 * นำเข้า Bank statement + กระทบยอดอัตโนมัติ (HANDOFF 229 · เจ้าของ 01/12/2569 ระยะที่ 1: Excel/CSV)
 * ทุกแหล่ง (Excel/CSV ตอนนี้ · PDF/AI ระยะ 2–3) แปลงเป็น "บรรทัดมาตรฐาน" แบบเดียว → จัดประเภทด้วยกฎของบริษัท + คำทั่วไป → จับคู่กับบรรทัดบัญชีเงินฝากในใบสำคัญ
 * ส่วนนี้ไม่ขึ้นกับฐานข้อมูล (CLAUDE.md ข้อ 9): อ่านวันที่/จำนวนเงิน ตรวจยอดคงเหลือทีละแถว จัดประเภท และเสนอการจับคู่ — เงินเป็น Decimal เสมอ
 * ระบบไม่สร้างใบสำคัญเอง (กติกาเจ้าของ) — เสนอได้อย่างเดียว ผู้ใช้ยืนยัน
 */

/* ------------------------------------------------------------------ ประเภทรายการมาตรฐาน */
export type BankTxnType = 'CASH_DEP' | 'CASH_WD' | 'TRF_SAME' | 'TRF_OTHER' | 'PROMPTPAY' | 'QR' | 'FX_IN' | 'CHQ_IN' | 'CHQ_OUT' | 'FEE' | 'INTEREST' | 'WHT_INT' | 'AUTO_DEBIT' | 'OWN_TRF' | 'OTHER';
export interface BankTxnTypeInfo {
  code: BankTxnType;
  th: string;
  /** ทิศทางปกติ D = เงินเข้า W = เงินออก null = ได้ทั้งสองทาง */
  dir: 'D' | 'W' | null;
  /** รวมยอดรายวันก่อนจับคู่ (QR/KShop/แม่มณี/wallet — กิจการมักบันทึกยอดรวมของวัน) */
  group_daily: boolean;
  /** รายการที่ธนาคารทำเอง (ค่าธรรมเนียม ดอกเบี้ย ภาษี หักบัญชี) — มีปุ่มเสนอใบสำคัญ */
  suggest: boolean;
  /** บทบาทบัญชีมาตรฐาน (gl_default_account.role) ที่ใช้เสนอบัญชีอีกข้างของใบสำคัญ */
  role: string | null;
}
export const BANK_TXN_TYPES: BankTxnTypeInfo[] = [
  { code: 'CASH_DEP', th: 'ฝากเงินสด', dir: 'D', group_daily: false, suggest: false, role: null },
  { code: 'CASH_WD', th: 'ถอนเงินสด', dir: 'W', group_daily: false, suggest: false, role: null },
  { code: 'TRF_SAME', th: 'โอนภายในธนาคาร', dir: null, group_daily: false, suggest: false, role: null },
  { code: 'TRF_OTHER', th: 'โอนต่างธนาคาร', dir: null, group_daily: false, suggest: false, role: null },
  { code: 'PROMPTPAY', th: 'รับโอนพร้อมเพย์', dir: 'D', group_daily: false, suggest: false, role: null },
  { code: 'QR', th: 'QR / KShop / แม่มณี / wallet', dir: 'D', group_daily: true, suggest: false, role: null },
  { code: 'FX_IN', th: 'เงินโอนต่างประเทศ', dir: 'D', group_daily: false, suggest: false, role: null },
  { code: 'CHQ_IN', th: 'เช็คเข้า', dir: 'D', group_daily: false, suggest: false, role: null },
  { code: 'CHQ_OUT', th: 'เช็คจ่าย', dir: 'W', group_daily: false, suggest: false, role: null },
  { code: 'FEE', th: 'ค่าธรรมเนียม', dir: 'W', group_daily: false, suggest: true, role: 'BANK_CHARGE' },
  { code: 'INTEREST', th: 'ดอกเบี้ย', dir: 'D', group_daily: false, suggest: true, role: 'INTEREST_INCOME' },
  { code: 'WHT_INT', th: 'ภาษีหักจากดอกเบี้ย', dir: 'W', group_daily: false, suggest: true, role: 'PREPAID_TAX' },
  { code: 'AUTO_DEBIT', th: 'หักบัญชีอัตโนมัติ', dir: 'W', group_daily: false, suggest: true, role: null },
  { code: 'OWN_TRF', th: 'โอนระหว่างบัญชีบริษัท', dir: null, group_daily: false, suggest: false, role: null },
  { code: 'OTHER', th: 'อื่น ๆ', dir: null, group_daily: false, suggest: true, role: null },
];
export const BANK_TXN_TYPE_CODES = BANK_TXN_TYPES.map((t) => t.code);
export const bankTxnType = (code: string | null | undefined): BankTxnTypeInfo => BANK_TXN_TYPES.find((t) => t.code === code) ?? BANK_TXN_TYPES[BANK_TXN_TYPES.length - 1]!;

/**
 * คำทั่วไปเริ่มต้น (ไทย/อังกฤษ) — ไม่ใส่รหัสเฉพาะของธนาคารใด (ระยะ 2 เพิ่มจากตัวอย่างจริงของแต่ละธนาคาร)
 * เรียงจากเฉพาะไปกว้าง: ตัวแรกที่ตรงชนะ · dir = ใช้เฉพาะเงินเข้า (D) / ออก (W)
 */
export const BANK_KEYWORDS: Array<{ type: BankTxnType; words: string[]; dir?: 'D' | 'W' }> = [
  { type: 'WHT_INT', words: ['ภาษีดอกเบี้ย', 'ภาษีหัก ณ ที่จ่าย', 'หักภาษี', 'WITHHOLDING TAX', 'WHT', 'INTEREST TAX'], dir: 'W' },
  { type: 'INTEREST', words: ['ดอกเบี้ย', 'INTEREST'], dir: 'D' },
  { type: 'FEE', words: ['ค่าธรรมเนียม', 'ค่าบริการ', 'FEE', 'CHARGE', 'COMMISSION'], dir: 'W' },
  { type: 'FX_IN', words: ['ต่างประเทศ', 'FOREIGN', 'INWARD', 'SWIFT', 'TELEX'], dir: 'D' },
  { type: 'QR', words: ['K SHOP', 'KSHOP', 'แม่มณี', 'MAE MANEE', 'MAEMANEE', 'WALLET', 'วอลเล็ท', 'QR'], dir: 'D' },
  { type: 'PROMPTPAY', words: ['พร้อมเพย์', 'PROMPTPAY', 'PROMPT PAY'], dir: 'D' },
  { type: 'CHQ_IN', words: ['เช็คเข้า', 'ฝากเช็ค', 'เคลียร์ริ่ง', 'CHEQUE DEPOSIT', 'CHQ DEPOSIT', 'CLEARING'], dir: 'D' },
  { type: 'CHQ_OUT', words: ['เช็คจ่าย', 'จ่ายเช็ค', 'ขึ้นเงินเช็ค', 'CHEQUE PAID', 'CHQ PAID', 'CHEQUE', 'CHQ'], dir: 'W' },
  { type: 'CASH_DEP', words: ['ฝากเงินสด', 'ฝากเงิน', 'CASH DEPOSIT', 'CDM'], dir: 'D' },
  { type: 'CASH_WD', words: ['ถอนเงินสด', 'ถอนเงิน', 'CASH WITHDRAWAL', 'ATM'], dir: 'W' },
  { type: 'AUTO_DEBIT', words: ['หักบัญชีอัตโนมัติ', 'หักบัญชี', 'DIRECT DEBIT', 'AUTO DEBIT', 'BILL PAYMENT', 'ชำระค่า'], dir: 'W' },
  { type: 'TRF_OTHER', words: ['ต่างธนาคาร', 'ข้ามธนาคาร', 'INTERBANK', 'ORFT', 'BAHTNET'] },
  { type: 'TRF_SAME', words: ['โอนเงิน', 'รับโอน', 'โอน', 'TRANSFER', 'TRF'] },
];

const squash = (s: string) => s.toUpperCase().replace(/\s+/g, '');
const latinWord = /^[A-Z0-9 ]+$/;
/** คำอังกฤษ: ต้องเป็นคำทั้งคำ (FEE ไม่ตรง COFFEE) · ช่องว่างในคำ = มีหรือไม่มีก็ได้ · คำไทย: มีอยู่ในข้อความ (ไม่สนช่องว่าง) */
export function bankTextHas(text: string, word: string): boolean {
  const w = word.trim().toUpperCase();
  if (!w) return false;
  if (latinWord.test(w)) {
    const re = new RegExp(`(^|[^A-Z0-9])${w.split(/\s+/).join('\\s*')}($|[^A-Z0-9])`);
    return re.test(text.toUpperCase());
  }
  return squash(text).includes(squash(w));
}

/** กฎของบริษัท: ข้อความมี X (คั่นหลายคำด้วย | = คำใดก็ได้) และ/หรือ ช่วงจำนวนเงิน เงินเข้า/ออก → ประเภท T (+ บัญชีที่เสนอ + รวมยอดรายวัน) */
export interface BankRule {
  id: string;
  seq: number;
  contains: string | null;
  direction: 'D' | 'W' | null;
  amount_min: string | null;
  amount_max: string | null;
  txn_type: string;
  gl_account_id: string | null;
  group_daily: boolean;
  /** ว่าง = ใช้กับทุกบัญชีเงินฝาก */
  bank_account_id: string | null;
}
export interface BankLineIn { description: string; deposit: string; withdrawal: string; reference?: string | null }
export interface BankClassified { type: BankTxnType; source: 'R' | 'K' | 'O' | 'D'; rule_id: string | null; group_daily: boolean; gl_account_id: string | null }

export function bankRuleMatches(r: BankRule, line: BankLineIn, bankAccountId?: string | null): boolean {
  if (r.bank_account_id && bankAccountId && r.bank_account_id !== bankAccountId) return false;
  const dep = d(line.deposit), wd = d(line.withdrawal);
  const dir: 'D' | 'W' = dep.gt(0) ? 'D' : 'W';
  if (r.direction && r.direction !== dir) return false;
  const amt = dir === 'D' ? dep : wd;
  if (r.amount_min !== null && r.amount_min !== '' && amt.lt(d(r.amount_min))) return false;
  if (r.amount_max !== null && r.amount_max !== '' && amt.gt(d(r.amount_max))) return false;
  const words = (r.contains ?? '').split('|').map((x) => x.trim()).filter(Boolean);
  if (words.length) {
    const text = squash(`${line.description} ${line.reference ?? ''}`);
    if (!words.some((w) => text.includes(squash(w)))) return false;
  }
  return !!words.length || r.direction !== null || !!r.amount_min || !!r.amount_max;
}

/** ตัวเลขล้วนของเลขบัญชี (≥ 6 หลัก) */
const digitsOf = (s: string) => s.replace(/\D/g, '');

/**
 * จัดประเภทบรรทัด: กฎของบริษัท (ตามลำดับ) → เลขบัญชีเงินฝากอื่นของบริษัทในคำอธิบาย (โอนระหว่างบัญชีบริษัท) → คำทั่วไป → อื่น ๆ
 */
export function classifyBankLine(line: BankLineIn, rules: BankRule[] = [], opts: { bankAccountId?: string | null; ownAccounts?: string[] } = {}): BankClassified {
  for (const r of [...rules].sort((a, b) => a.seq - b.seq)) {
    if (bankRuleMatches(r, line, opts.bankAccountId)) {
      const t = bankTxnType(r.txn_type);
      return { type: t.code, source: 'R', rule_id: r.id, group_daily: r.group_daily || t.group_daily, gl_account_id: r.gl_account_id };
    }
  }
  const dir: 'D' | 'W' = d(line.deposit).gt(0) ? 'D' : 'W';
  const text = `${line.description} ${line.reference ?? ''}`;
  const digits = digitsOf(text);
  if (digits && (opts.ownAccounts ?? []).some((a) => { const x = digitsOf(a); return x.length >= 6 && digits.includes(x); })) {
    return { type: 'OWN_TRF', source: 'O', rule_id: null, group_daily: false, gl_account_id: null };
  }
  for (const k of BANK_KEYWORDS) {
    if (k.dir && k.dir !== dir) continue;
    if (k.words.some((w) => bankTextHas(text, w))) return { type: k.type, source: 'K', rule_id: null, group_daily: bankTxnType(k.type).group_daily, gl_account_id: null };
  }
  return { type: 'OTHER', source: 'D', rule_id: null, group_daily: false, gl_account_id: null };
}

/* ------------------------------------------------------------------ อ่านวันที่/จำนวนเงินจากแฟ้มธนาคาร */
export type StatementDateOrder = 'dmy' | 'mdy' | 'ymd';
export type StatementYear = 'auto' | 'be' | 'ce';

const MONTH_WORDS: Array<[string, number]> = ([
  ...MONTH_TH.map((m, i) => [m, i + 1] as [string, number]),
  ...MONTH_TH_SHORT.map((m, i) => [m, i + 1] as [string, number]),
  ...MONTH_TH_SHORT.map((m, i) => [m.replace(/\./g, ''), i + 1] as [string, number]),
  ...['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'].map((m, i) => [m, i + 1] as [string, number]),
  ...MONTH_EN_SHORT.map((m, i) => [m.toUpperCase(), i + 1] as [string, number]),
  ['SEPT', 9],
] as Array<[string, number]>).sort((a, b) => b[0].length - a[0].length);

/** ปีจากแฟ้ม → ค.ศ. · สี่หลัก > 2400 = พ.ศ. เสมอ · สองหลัก: be = 25xx · ce = 20xx · auto = ≥ 40 ถือเป็น พ.ศ. (2540+) น้อยกว่าถือเป็น ค.ศ. (2000–2039) */
export function statementYear(y: number, mode: StatementYear): number {
  if (y >= 1000) return y > 2400 ? y - BE_OFFSET : y;
  if (y >= 100) return NaN;
  if (mode === 'be') return 2500 + y - BE_OFFSET;
  if (mode === 'ce') return 2000 + y;
  return y >= 40 ? 2500 + y - BE_OFFSET : 2000 + y;
}

/** เวลา hh:mm หรือ hh:mm:ss ในข้อความ */
const TIME_RE = /(?:^|[\sT,])(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*(?:น\.|AM|PM))?\s*$/i;

/**
 * วันที่ในแฟ้มธนาคาร → { date: yyyy-mm-dd ค.ศ., time: hh:mm(:ss) | null }
 * รับ: เลขวันที่ของ Excel (มีเศษ = เวลา) · 01/12/2569 · 1-12-69 · 2026-12-01 · 01.12.2026 · "1 ธ.ค. 69" · "01 Dec 2026" · มีเวลาต่อท้ายได้
 */
export function parseStatementDate(v: string, order: StatementDateOrder = 'dmy', year: StatementYear = 'auto'): { date: string; time: string | null } | null {
  let t = (v ?? '').trim();
  if (!t) return null;
  // เลขวันที่ของ Excel (Excel เครื่องไทยรับ "01/12/2569" เป็นปี ค.ศ. 2569 — ปีเกิน 2400 = พ.ศ.)
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const [whole, frac] = t.split('.');
    const n = Number(whole);
    if (n < 20000 || n > 2958465) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    let y = dt.getUTCFullYear();
    if (y > 2400) y -= BE_OFFSET;
    let time: string | null = null;
    if (frac && Number(`0.${frac}`) > 0) {
      const secs = Math.round(Number(`0.${frac}`) * 86400);
      time = `${String(Math.floor(secs / 3600) % 24).padStart(2, '0')}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}`;
    }
    return isValidYmd(y, dt.getUTCMonth() + 1, dt.getUTCDate()) ? { date: isoDate(y, dt.getUTCMonth() + 1, dt.getUTCDate()), time } : null;
  }
  let time: string | null = null;
  const tm = TIME_RE.exec(t);
  if (tm && Number(tm[1]) < 24 && Number(tm[2]) < 60 && t.slice(0, tm.index).trim()) {
    time = `${tm[1]!.padStart(2, '0')}:${tm[2]}${tm[3] ? `:${tm[3]}` : ''}`;
    t = t.slice(0, tm.index).trim().replace(/[T,]$/, '').trim();
  }
  // ชื่อเดือน (ไทย/อังกฤษ) → เลขเดือน: วัน เดือน ปี
  const up = t.toUpperCase();
  for (const [w, m] of MONTH_WORDS) {
    const at = up.indexOf(w.toUpperCase());
    if (at < 0) continue;
    const before = t.slice(0, at).replace(/[^\d]+/g, ' ').trim().split(' ').filter(Boolean);
    const after = t.slice(at + w.length).replace(/[^\d]+/g, ' ').trim().split(' ').filter(Boolean);
    let day: number, y: number;
    if (before.length === 1 && after.length >= 1) { day = Number(before[0]); y = Number(after[0]); }
    else if (after.length >= 2) { day = Number(after[0]); y = Number(after[1]); }   // Dec 01, 2026
    else return null;
    const ce = statementYear(y, year);
    return isValidYmd(ce, m, day) ? { date: isoDate(ce, m, day), time } : null;
  }
  const parts = t.split(/[/.\-\s]+/).filter(Boolean);
  let dd: number, mm: number, yy: number;
  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    if (parts[0]!.length === 4 || order === 'ymd') { yy = Number(parts[0]); mm = Number(parts[1]); dd = Number(parts[2]); }
    else if (order === 'mdy') { mm = Number(parts[0]); dd = Number(parts[1]); yy = Number(parts[2]); }
    else { dd = Number(parts[0]); mm = Number(parts[1]); yy = Number(parts[2]); }
  } else if (parts.length === 1 && /^\d{8}$/.test(t)) {
    // 01122569 / 20261201
    if (Number(t.slice(0, 4)) > 1900 && order === 'ymd') { yy = Number(t.slice(0, 4)); mm = Number(t.slice(4, 6)); dd = Number(t.slice(6)); }
    else { dd = Number(t.slice(0, 2)); mm = Number(t.slice(2, 4)); yy = Number(t.slice(4)); }
  } else return null;
  const ce = statementYear(yy, year);
  return isValidYmd(ce, mm, dd) ? { date: isoDate(ce, mm, dd), time } : null;
}

/** เวลาแยกคอลัมน์: 9:05 · 09:05:33 · 0.378 (เศษวันของ Excel) */
export function parseStatementTime(v: string): string | null {
  const t = (v ?? '').trim();
  if (!t) return null;
  if (/^0?\.\d+$/.test(t)) {
    const secs = Math.round(Number(t) * 86400);
    return `${String(Math.floor(secs / 3600) % 24).padStart(2, '0')}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}`;
  }
  const m = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/.exec(t);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2]}${m[3] ? `:${m[3]}` : ''}`;
}

/**
 * จำนวนเงินในแฟ้มธนาคาร → { value (Decimal มีเครื่องหมาย), drcr } · ว่าง/ขีด = null · อ่านไม่ได้ = 'error'
 * รับ: 1,234.56 · -1,234.56 · (1,234.56) · 1,234.56- · 1,234.56 DR / CR · ฿ · THB · บาท · เดบิต/เครดิต
 */
export function parseStatementAmount(v: string): { value: Decimal; drcr: 'DR' | 'CR' | null } | null | 'error' {
  let t = (v ?? '').trim();
  if (!t || /^[-–—]+$/.test(t)) return null;
  let drcr: 'DR' | 'CR' | null = null;
  const dc = /\s*(DR|CR|D|C|เดบิต|เครดิต)\.?\s*$/i.exec(t) ?? /^\s*(DR|CR|เดบิต|เครดิต)\.?\s+/i.exec(t);
  if (dc && /\d/.test(t.replace(dc[0], ''))) {
    const k = dc[1]!.toUpperCase();
    drcr = k === 'DR' || k === 'D' || k === 'เดบิต' ? 'DR' : 'CR';
    t = t.replace(dc[0], '');
  }
  t = t.replace(/฿|THB|บาท|[,\s]/gi, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (/-$/.test(t)) { neg = !neg; t = t.slice(0, -1); }
  if (/^-/.test(t)) { neg = !neg; t = t.slice(1); }
  if (/^\+/.test(t)) t = t.slice(1);
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return 'error';
  const value = new Decimal(t).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { value: neg ? value.negated() : value, drcr };
}

/** ค่าในคอลัมน์ ฝาก/ถอน (DR/CR) → ทิศทางเงิน: เข้า (D) / ออก (W) / ไม่รู้ */
export function drcrDirection(v: string): 'D' | 'W' | null {
  const t = (v ?? '').trim().toUpperCase().replace(/\./g, '');
  if (!t) return null;
  if (['CR', 'C', 'เครดิต', 'ฝาก', 'DEPOSIT', 'IN', '+', 'รับ', 'เงินเข้า'].includes(t)) return 'D';
  if (['DR', 'D', 'เดบิต', 'ถอน', 'WITHDRAWAL', 'OUT', '-', 'จ่าย', 'เงินออก'].includes(t)) return 'W';
  return null;
}

/* ------------------------------------------------------------------ แบบฟอร์มคอลัมน์ (template) */
export interface StatementMapping {
  /** แถวหัวตาราง (0 = แถวแรก · −1 = ไม่มีหัว) */
  header_row: number;
  /** แถวข้อมูลแรก (ข้ามแถวบนนี้) */
  first_row: number;
  date: number;
  time: number | null;
  /** หลายคอลัมน์ต่อกันด้วยช่องว่าง (เช่น รายการ + รายละเอียด) */
  description: number[];
  /** split = คอลัมน์ถอน/ฝากแยกกัน · signed = คอลัมน์เดียวมีเครื่องหมาย · drcr = คอลัมน์เดียว + คอลัมน์ DR/CR */
  amount_mode: 'split' | 'signed' | 'drcr';
  withdrawal: number | null;
  deposit: number | null;
  amount: number | null;
  drcr: number | null;
  /** signed: ค่าบวก = เงินเข้า (D · ค่าเริ่มต้น) หรือเงินออก (W) */
  sign_positive: 'D' | 'W';
  balance: number | null;
  reference: number | null;
  counterparty: number | null;
  date_order: StatementDateOrder;
  year: StatementYear;
}
export const EMPTY_STATEMENT_MAPPING: StatementMapping = {
  header_row: 0, first_row: 1, date: 0, time: null, description: [], amount_mode: 'split', withdrawal: null, deposit: null, amount: null, drcr: null,
  sign_positive: 'D', balance: null, reference: null, counterparty: null, date_order: 'dmy', year: 'auto',
};

const HEAD_WORDS: Record<'date' | 'time' | 'description' | 'withdrawal' | 'deposit' | 'amount' | 'drcr' | 'balance' | 'reference' | 'counterparty', RegExp> = {
  // ขึ้นต้นด้วยคำนี้ (หัวสองภาษา เช่น "วันที่ (Date)" ก็ได้)
  date: /^(วันที่|วัน ?ที่|DATE\b|TRANS(ACTION)? ?DATE|POSTING ?DATE|TXN ?DATE|VALUE ?DATE)/i,
  time: /^(เวลา|TIME\b)/i,
  description: /(รายการ|รายละเอียด|คำอธิบาย|DESCRIPTION|DETAIL|PARTICULAR|NARRATIVE|TRANSACTION$|ช่องทาง|CHANNEL)/i,
  withdrawal: /(ถอน|เดบิต|WITHDRAW|DEBIT|เงินออก|จ่าย)/i,
  deposit: /(ฝาก|เครดิต|DEPOSIT|CREDIT|เงินเข้า)/i,
  amount: /^(จำนวนเงิน|จำนวน|AMOUNT\b|ยอดเงิน)/i,
  drcr: /^(DR\/CR|D\/C|ประเภท|TYPE\b)/i,
  balance: /(คงเหลือ|BALANCE)/i,
  reference: /(อ้างอิง|เลขที่เช็ค|เช็คเลขที่|REF|CHEQUE ?NO|CHQ ?NO|DOCUMENT)/i,
  counterparty: /(ผู้โอน|ชื่อบัญชี|คู่สัญญา|จาก ?\/ ?ถึง|COUNTERPARTY|FROM ?\/ ?TO|PAYER|PAYEE)/i,
};

/** เดาการจับคู่คอลัมน์จากแถวต้นแฟ้ม (หาแถวหัวตารางที่มีคำว่า วันที่/ฝาก/ถอน/คงเหลือ ฯลฯ) */
export function guessStatementMapping(preview: string[][]): StatementMapping {
  let best = -1, score = 0;
  preview.slice(0, 30).forEach((row, i) => {
    const cells = row.map((c) => (c ?? '').trim());
    const s = (['date', 'description', 'withdrawal', 'deposit', 'balance', 'amount'] as const).filter((k) => cells.some((c) => c && HEAD_WORDS[k].test(c))).length;
    if (s > score) { score = s; best = i; }
  });
  const m: StatementMapping = { ...EMPTY_STATEMENT_MAPPING, description: [] };
  if (best < 0 || score < 2) return { ...m, header_row: -1, first_row: 0 };
  const head = preview[best]!.map((c) => (c ?? '').trim());
  const used = new Set<number>();
  const find = (k: keyof typeof HEAD_WORDS, not?: number[]) => {
    const i = head.findIndex((c, ci) => !!c && !used.has(ci) && !(not ?? []).includes(ci) && HEAD_WORDS[k].test(c));
    if (i >= 0) used.add(i);
    return i >= 0 ? i : null;
  };
  // คงเหลือ/เวลา/วันที่ก่อน (ชื่อคอลัมน์ "ยอดคงเหลือ" มีคำว่า "ยอด" ที่คล้ายจำนวนเงิน)
  m.balance = find('balance');
  m.date = find('date') ?? 0; used.add(m.date);
  m.time = find('time');
  m.reference = find('reference');
  m.counterparty = find('counterparty');
  m.withdrawal = find('withdrawal');
  m.deposit = find('deposit');
  m.amount = find('amount');
  m.drcr = find('drcr');
  if (m.withdrawal !== null && m.deposit !== null) m.amount_mode = 'split';
  else if (m.amount !== null) m.amount_mode = m.drcr !== null ? 'drcr' : 'signed';
  m.description = head.map((c, ci) => (c && !used.has(ci) && HEAD_WORDS.description.test(c) ? ci : -1)).filter((x) => x >= 0);
  m.header_row = best;
  m.first_row = best + 1;
  // ปีแบบไหน: ดูวันที่ในแถวข้อมูลแรก
  const sample = preview.slice(best + 1, best + 6).map((r) => (r[m.date] ?? '').trim()).find((x) => /\d/.test(x)) ?? '';
  const yr = /(\d{4})\s*$/.exec(sample.replace(/\s+\d{1,2}[:.]\d{2}([:.]\d{2})?.*$/, ''))?.[1];
  m.year = yr ? (Number(yr) > 2400 ? 'be' : 'ce') : 'auto';
  if (/^\d{4}[-/.]/.test(sample)) m.date_order = 'ymd';
  return m;
}

/** หัวตารางตาม mapping (ใช้จำแบบฟอร์มของบัญชีเงินฝาก — แฟ้มครั้งต่อไปหัวตรงกัน = ใช้แบบเดิมได้เลย) */
export function statementHeaderSignature(preview: string[][], m: StatementMapping): string {
  if (m.header_row < 0) return '';
  return (preview[m.header_row] ?? []).map((c) => squash(c ?? '')).join('|').replace(/\|+$/, '');
}

/** บรรทัดมาตรฐานของ Bank statement (ทุกแหล่งแปลงมาเป็นแบบนี้) */
export interface StatementRow {
  /** แถวในแฟ้ม (เริ่ม 1) */
  row: number;
  date: string;
  time: string | null;
  description: string;
  reference: string | null;
  counterparty: string | null;
  withdrawal: string;
  deposit: string;
  balance: string | null;
}
export interface StatementParse { rows: StatementRow[]; errors: Array<{ row: number; message: string }>; skipped: number[]; opening: string | null }

const cellOf = (r: string[], i: number | null | undefined) => (i === null || i === undefined || i < 0 ? '' : String(r[i] ?? '').trim());
const SUMMARY_WORDS = /^(รวม|ยอดรวม|TOTAL|SUBTOTAL|GRAND ?TOTAL|ยอดยกไป|CARRIED ?FORWARD|CLOSING)/i;
const OPENING_WORDS = /(ยอดยกมา|ยกมา|BALANCE ?(B\/F|BROUGHT|FORWARD)|BROUGHT ?FORWARD|OPENING|BEGINNING)/i;

/** แฟ้ม "Excel" ที่ธนาคารส่งออกเป็นตาราง HTML (.xls ที่เปิดด้วย Notepad แล้วเป็น <table>) → ตาราง · colspan เติมช่องว่าง */
export function htmlTableRows(html: string): string[][] {
  const text = (s: string) => s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ')
    .replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[e.toLowerCase()]!))
    .replace(/\s+/g, ' ').trim();
  const out: string[][] = [];
  for (const tr of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>|$)/gi)) {
    const row: string[] = [];
    for (const c of tr[1]!.matchAll(/<t([dh])\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi)) {
      row.push(text(c[3]!.replace(/<\/t[dh]>[\s\S]*$/i, '')));
      const span = Number(/colspan\s*=\s*["']?(\d+)/i.exec(c[2]!)?.[1] ?? 1);
      for (let k = 1; k < Math.min(span, 50); k++) row.push('');
    }
    out.push(row);
  }
  return out;
}

/** ตาราง (จาก Excel/CSV) + การจับคู่คอลัมน์ → บรรทัดมาตรฐาน · แถวว่าง/แถวรวม = ข้าม · ยอดยกมา = opening */
export function mapStatementRows(table: string[][], m: StatementMapping): StatementParse {
  const rows: StatementRow[] = [], errors: StatementParse['errors'] = [], skipped: number[] = [];
  let opening: string | null = null;
  for (let i = Math.max(0, m.first_row); i < table.length; i++) {
    const r = table[i] ?? [];
    const no = i + 1;
    if (r.every((c) => !String(c ?? '').trim())) continue;
    const desc = m.description.map((ci) => cellOf(r, ci)).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const rawDate = cellOf(r, m.date);
    let wd = ZERO, dep = ZERO;
    let bad = '';
    const amt = (ci: number | null) => { const x = parseStatementAmount(cellOf(r, ci)); if (x === 'error') { bad = `จำนวนเงิน "${cellOf(r, ci)}" อ่านไม่ได้`; return null; } return x; };
    if (m.amount_mode === 'split') {
      const w = amt(m.withdrawal), dp = amt(m.deposit);
      // บางธนาคารแสดงยอดถอนติดลบ — ใช้ค่าสัมบูรณ์ · ยอดติดลบในคอลัมน์ฝาก = เงินออก
      if (w) wd = w.value.abs();
      if (dp) { if (dp.value.isNeg()) wd = wd.plus(dp.value.abs()); else dep = dp.value; }
    } else {
      const a = amt(m.amount);
      if (a) {
        let dir: 'D' | 'W' | null = null;
        if (m.amount_mode === 'drcr') dir = drcrDirection(cellOf(r, m.drcr)) ?? (a.drcr === 'CR' ? 'D' : a.drcr === 'DR' ? 'W' : null);
        else if (a.drcr) dir = a.drcr === 'CR' ? 'D' : 'W';
        else { const pos = !a.value.isNeg(); dir = pos === (m.sign_positive === 'D') ? 'D' : 'W'; }
        if (!dir && !a.value.isZero()) bad = `ไม่รู้ว่าเงินเข้าหรือออก — คอลัมน์ DR/CR เป็น "${cellOf(r, m.drcr)}"`;
        else if (dir === 'D') dep = a.value.abs(); else wd = a.value.abs();
      }
    }
    const balRaw = cellOf(r, m.balance);
    const bal = balRaw ? parseStatementAmount(balRaw) : null;
    if (bal === 'error') bad ||= `ยอดคงเหลือ "${balRaw}" อ่านไม่ได้`;
    const balance = bal && bal !== 'error' ? (bal.drcr === 'DR' ? bal.value.abs().negated() : bal.value).toFixed(2) : null;
    const dt = parseStatementDate(rawDate, m.date_order, m.year);
    const noMoney = wd.isZero() && dep.isZero();
    if (noMoney && (OPENING_WORDS.test(desc) || OPENING_WORDS.test(rawDate)) && balance !== null) { if (!rows.length) opening = balance; skipped.push(no); continue; }
    if (SUMMARY_WORDS.test(desc) || SUMMARY_WORDS.test(rawDate)) { skipped.push(no); continue; }
    if (!dt) {
      if (noMoney && !bad) { skipped.push(no); continue; }   // แถวหัวซ้ำ/หมายเหตุท้ายแฟ้ม
      errors.push({ row: no, message: rawDate ? `วันที่ "${rawDate}" อ่านไม่ได้ — ตรวจรูปแบบวันที่ (วว/ดด/ปปปป) และ พ.ศ./ค.ศ.` : 'ไม่มีวันที่' });
      continue;
    }
    if (bad) { errors.push({ row: no, message: bad }); continue; }
    if (!wd.isZero() && !dep.isZero()) { errors.push({ row: no, message: 'มีทั้งยอดถอนและยอดฝากในแถวเดียว — แยกเป็นสองแถว' }); continue; }
    if (noMoney) { if (!rows.length && balance !== null) opening = balance; skipped.push(no); continue; }
    const time = m.time !== null ? parseStatementTime(cellOf(r, m.time)) ?? dt.time : dt.time;
    rows.push({ row: no, date: dt.date, time, description: desc, reference: cellOf(r, m.reference) || null, counterparty: cellOf(r, m.counterparty) || null,
      withdrawal: wd.toFixed(2), deposit: dep.toFixed(2), balance });
  }
  return { rows, errors, skipped, opening };
}

/* ------------------------------------------------------------------ ตรวจยอดคงเหลือทีละแถว */
export interface PreparedStatement {
  /** เรียงตามเวลา (แฟ้มที่เรียงใหม่→เก่าถูกกลับให้) */
  rows: StatementRow[];
  order: 'asc' | 'desc';
  /** ผลตรวจแต่ละแถว: true ตรง · false ไม่ตรง · null ตรวจไม่ได้ (ไม่มียอดคงเหลือ/แถวแรกไม่มียอดยกมา) */
  checks: Array<boolean | null>;
  /** ยอดที่ควรเป็น (ยอดก่อนหน้า + ฝาก − ถอน) ของแถวที่ไม่ตรง */
  expected: Array<string | null>;
  balance_errors: number;
  opening: string | null;
  closing: string | null;
  from: string | null;
  to: string | null;
  deposits: string;
  withdrawals: string;
  /** คีย์กันนำเข้าซ้ำ (วันที่|เวลา|คำอธิบาย|ถอน|ฝาก|คงเหลือ#ลำดับที่ซ้ำในแฟ้ม) */
  keys: string[];
}

function balanceChecks(rows: StatementRow[], opening: string | null) {
  const checks: Array<boolean | null> = [], expected: Array<string | null> = [];
  let prev: Decimal | null = opening !== null ? d(opening) : null;
  for (const r of rows) {
    if (r.balance === null) { checks.push(null); expected.push(null); prev = null; continue; }
    const bal = d(r.balance);
    if (prev === null) { checks.push(null); expected.push(null); }
    else {
      const exp = prev.plus(d(r.deposit)).minus(d(r.withdrawal));
      checks.push(exp.eq(bal)); expected.push(exp.eq(bal) ? null : exp.toFixed(2));
    }
    prev = bal;
  }
  return { checks, expected, errors: checks.filter((c) => c === false).length };
}

/** ข้อความคีย์ของบรรทัด (ฝั่ง server ทำ SHA-256) */
export function statementLineKey(r: Pick<StatementRow, 'date' | 'time' | 'description' | 'withdrawal' | 'deposit' | 'balance'>): string {
  return [r.date, r.time ?? '', r.description.replace(/\s+/g, ' ').trim().toUpperCase(), d(r.withdrawal).toFixed(2), d(r.deposit).toFixed(2), r.balance === null ? '' : d(r.balance).toFixed(2)].join('|');
}

/** เรียงตามเวลา + ตรวจยอดคงเหลือ + สรุป · แฟ้มเรียงใหม่→เก่า (วันแรก > วันสุดท้าย หรือยอดตรงเฉพาะเมื่อกลับลำดับ) ถูกกลับให้ */
export function prepareStatement(parsed: Pick<StatementParse, 'rows' | 'opening'>): PreparedStatement {
  const src = parsed.rows;
  let order: 'asc' | 'desc' = 'asc';
  if (src.length > 1) {
    const first = src[0]!.date, last = src[src.length - 1]!.date;
    if (first > last) order = 'desc';
    else if (first === last) {
      const a = balanceChecks(src, null).errors, b = balanceChecks([...src].reverse(), null).errors;
      if (b < a) order = 'desc';
    }
  }
  const rows = order === 'desc' ? [...src].reverse() : [...src];
  // ยอดยกมาของแฟ้มที่กลับลำดับ = แถวยกมาอยู่ท้ายแฟ้ม (mapStatementRows เก็บเฉพาะก่อนรายการแรก) — ใช้ยอดคงเหลือแถวแรกย้อนคำนวณแทน
  const chk = balanceChecks(rows, order === 'asc' ? parsed.opening : null);
  // ไม่มีแถวยอดยกมา: ย้อนคำนวณจากแถวแรก (ยอดคงเหลือ − ฝาก + ถอน) — แถวแรกจึงตรวจไม่ได้ (null)
  let opening = order === 'asc' ? parsed.opening : null;
  if (opening === null && rows[0]?.balance != null) opening = d(rows[0].balance).minus(d(rows[0].deposit)).plus(d(rows[0].withdrawal)).toFixed(2);
  const lastBal = [...rows].reverse().find((r) => r.balance !== null);
  const seen = new Map<string, number>();
  const keys = rows.map((r) => { const k = statementLineKey(r); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return `${k}#${n}`; });
  return {
    rows, order, checks: chk.checks, expected: chk.expected, balance_errors: chk.errors, opening,
    closing: lastBal?.balance ?? null,
    from: rows.length ? rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0]!.date) : null,
    to: rows.length ? rows.reduce((m, r) => (r.date > m ? r.date : m), rows[0]!.date) : null,
    deposits: rows.reduce((s, r) => s.plus(d(r.deposit)), ZERO).toFixed(2),
    withdrawals: rows.reduce((s, r) => s.plus(d(r.withdrawal)), ZERO).toFixed(2),
    keys,
  };
}

/* ------------------------------------------------------------------ จับคู่กับบรรทัดบัญชี */
export interface MatchStmtLine {
  id: string;
  date: string;
  /** มีเครื่องหมาย: + เงินเข้า (ฝาก) − เงินออก (ถอน) */
  amount: string;
  type: string;
  group_daily: boolean;
  reference?: string | null;
  description?: string | null;
}
export interface MatchBookLine {
  id: string;
  date: string;
  /** มีเครื่องหมาย: เดบิต − เครดิต ของบัญชีเงินฝาก */
  amount: string;
  /** เลขที่ใบสำคัญ เลขที่เอกสาร อ้างอิง */
  refs: string[];
  /** เลขที่เช็คที่ผูกกับใบสำคัญนี้ */
  cheques: string[];
}
export interface MatchOptions {
  /** ห่างกันได้กี่วัน (ค่าเริ่มต้น 3) */
  window_days: number;
  /** เช็ค: ห่างกันได้กี่วัน (ค่าเริ่มต้น 60 — เช็คอาจขึ้นเงินช้า) */
  cheque_days?: number;
  /** หนึ่งบรรทัดธนาคาร ↔ หลายบรรทัดบัญชี: สูงสุดกี่บรรทัด (ค่าเริ่มต้น 5) */
  max_split?: number;
  /** ผู้สมัครที่ใกล้ที่สุดกี่บรรทัดต่อการค้นหา (ค่าเริ่มต้น 20) */
  max_candidates?: number;
  /** จำนวนขั้นค้นหาสูงสุดต่อบรรทัด (ค่าเริ่มต้น 20,000 — กันช้า) */
  max_steps?: number;
  /** เทียบยอดรวมรายวันกับทุกรายการ (ไม่เฉพาะประเภทรวมรายวัน): รายการธนาคารที่ยังไม่จับคู่ของวันเดียวกัน ทิศทางเดียวกัน รวมกัน = ใบสำคัญหนึ่งบรรทัด (ค่าเริ่มต้น เปิด · เจ้าของ 15/12/2569) */
  daily_total?: boolean;
}
export type MatchKind = 'exact' | 'cheque' | 'group' | 'split';
export type MatchConfidence = 'high' | 'medium' | 'low';
export interface MatchProposal {
  kind: MatchKind;
  stmt_ids: string[];
  book_ids: string[];
  /** ยอดรวม (มีเครื่องหมาย) */
  amount: string;
  confidence: MatchConfidence;
  /** ยืนยันให้อัตโนมัติได้ (เฉพาะคู่ 1↔1 ที่ยอดตรงและไม่มีตัวเลือกอื่น / เลขที่เช็คตรง) */
  auto: boolean;
  /** วันที่ห่างกันมากที่สุด (วัน) */
  date_gap: number;
  note: string;
}
export const MATCH_DEFAULTS: Required<MatchOptions> = { window_days: 3, cheque_days: 60, max_split: 5, max_candidates: 20, max_steps: 20000, daily_total: true };
export const MATCH_KIND_TH: Record<MatchKind | 'manual', string> = { exact: 'ยอดตรง 1:1', cheque: 'เลขที่เช็คตรง', group: 'รวมหลายรายการธนาคาร', split: 'หนึ่งรายการธนาคาร = หลายใบสำคัญ', manual: 'จับคู่เอง' };
export const MATCH_CONFIDENCE_TH: Record<MatchConfidence, string> = { high: 'มั่นใจสูง', medium: 'ควรตรวจ', low: 'มีหลายตัวเลือก — ต้องตรวจ' };

const DAY = 86400000;
export function daysBetween(a: string, b: string): number {
  const x = parseIso(a), y = parseIso(b);
  return Math.round((Date.UTC(x.y, x.m - 1, x.d) - Date.UTC(y.y, y.m - 1, y.d)) / DAY);
}
const alnum = (s: string) => s.toUpperCase().replace(/[^A-Z0-9฀-๿]/g, '');
const chequeNos = (s: string) => [...s.matchAll(/\d{6,10}/g)].map((m) => m[0].replace(/^0+/, ''));

/** อ้างอิงตรงกัน: เลขที่ใบสำคัญ/เอกสาร/อ้างอิง (≥ 4 ตัว) อยู่ในข้อความธนาคาร หรืออ้างอิงของธนาคารอยู่ในเลขที่ของบัญชี */
export function refHint(s: MatchStmtLine, b: MatchBookLine): boolean {
  const text = alnum(`${s.reference ?? ''} ${s.description ?? ''}`);
  const sref = alnum(s.reference ?? '');
  return b.refs.some((r) => { const x = alnum(r); return x.length >= 4 && (text.includes(x) || (sref.length >= 4 && x.includes(sref))); });
}
function chequeHit(s: MatchStmtLine, b: MatchBookLine): boolean {
  if (!b.cheques.length) return false;
  const mine = new Set(chequeNos(`${s.reference ?? ''} ${s.description ?? ''}`));
  return b.cheques.some((c) => { const x = c.replace(/\D/g, '').replace(/^0+/, ''); return x.length >= 4 && mine.has(x); });
}
const sign = (v: Decimal) => (v.isNeg() ? -1 : 1);

/**
 * เสนอการจับคู่ (ไม่บันทึก) — ลำดับ:
 * 1) เลขที่เช็คตรง + ยอดตรง (ภายใน cheque_days) — ไม่มีตัวเลือกอื่น = ยืนยันอัตโนมัติได้
 * 2) ยอดตรง 1↔1 ภายใน ±window_days (ไม่รวมประเภทรวมรายวัน) — อ้างอิงตรงก่อน แล้ววันที่ใกล้ที่สุด · คู่ที่ทั้งสองฝั่งมีตัวเลือกเดียว = มั่นใจสูง ยืนยันอัตโนมัติได้
 * 3) รวมรายวัน: บรรทัดประเภทรวมรายวัน (QR/KShop/แม่มณี/wallet หรือกฎที่ติ๊ก) ของวันเดียวกัน (ประเภทเดียวกัน แล้วทุกประเภทรวมรายวัน) = ใบสำคัญหนึ่งบรรทัด
 *    แล้วลองช่วงหลายวันติดกันภายใน ±window_days ของใบสำคัญ
 * 4) บรรทัดรวมรายวันที่เหลือ: ยอดตรง 1↔1 (ต้องตรวจ)
 * 4.1) เทียบยอดรวมรายวัน (daily_total): รายการธนาคารที่เหลือทุกประเภทของวันเดียวกัน ทิศทางเดียวกัน (≥ 2 รายการ) รวมกัน = ใบสำคัญหนึ่งบรรทัด ภายใน ±window_days
 * 5) หนึ่งบรรทัดธนาคาร = หลายบรรทัดบัญชี (เช่น ฝากครั้งเดียวรวมหลายใบเสร็จ) — ค้นแบบจำกัด: ผู้สมัครใกล้สุด max_candidates บรรทัด ไม่เกิน max_split บรรทัด ไม่เกิน max_steps ขั้น
 * 6) หลายบรรทัดธนาคาร = หนึ่งบรรทัดบัญชี (ประเภทอื่น เช่น ลูกค้าโอนสองครั้ง) — ค้นแบบจำกัดเดียวกัน
 * ข้อ 3–6 ไม่ยืนยันอัตโนมัติ — ผู้ใช้ติ๊กยืนยัน · ไม่แตะยอดในใบสำคัญ
 */
export function proposeMatches(stmt: MatchStmtLine[], book: MatchBookLine[], options: Partial<MatchOptions> = {}): MatchProposal[] {
  const o = { ...MATCH_DEFAULTS, ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined && v !== null)) } as Required<MatchOptions>;
  const S = [...stmt].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((s) => ({ ...s, amt: d(s.amount) }));
  const B = [...book].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((b) => ({ ...b, amt: d(b.amount) }));
  const usedS = new Set<string>(), usedB = new Set<string>();
  const out: MatchProposal[] = [];
  const gap = (a: string, b: string) => Math.abs(daysBetween(a, b));

  // 1) เช็ค
  {
    const pairs: Array<[typeof S[number], typeof B[number]]> = [];
    for (const s of S) for (const b of B) if (!s.amt.isZero() && s.amt.eq(b.amt) && gap(s.date, b.date) <= o.cheque_days && chequeHit(s, b)) pairs.push([s, b]);
    const cs = new Map<string, number>(), cb = new Map<string, number>();
    for (const [s, b] of pairs) { cs.set(s.id, (cs.get(s.id) ?? 0) + 1); cb.set(b.id, (cb.get(b.id) ?? 0) + 1); }
    for (const [s, b] of pairs) {
      if (cs.get(s.id) !== 1 || cb.get(b.id) !== 1) continue;
      usedS.add(s.id); usedB.add(b.id);
      out.push({ kind: 'cheque', stmt_ids: [s.id], book_ids: [b.id], amount: s.amt.toFixed(2), confidence: 'high', auto: true, date_gap: gap(s.date, b.date), note: 'เลขที่เช็คและยอดเงินตรงกัน' });
    }
  }

  // 1↔1 ยอดตรง (ใช้ทั้งข้อ 2 และ 4)
  const oneToOne = (pool: typeof S, allowAuto: boolean) => {
    type P = { s: typeof S[number]; b: typeof B[number]; g: number; ref: boolean };
    const pairs: P[] = [];
    for (const s of pool) {
      if (usedS.has(s.id) || s.amt.isZero()) continue;
      for (const b of B) {
        if (usedB.has(b.id) || !s.amt.eq(b.amt)) continue;
        const g = gap(s.date, b.date);
        if (g <= o.window_days) pairs.push({ s, b, g, ref: refHint(s, b) });
      }
    }
    const cs = new Map<string, P[]>(), cb = new Map<string, P[]>();
    for (const p of pairs) { cs.set(p.s.id, [...(cs.get(p.s.id) ?? []), p]); cb.set(p.b.id, [...(cb.get(p.b.id) ?? []), p]); }
    pairs.sort((x, y) => Number(y.ref) - Number(x.ref) || x.g - y.g || x.s.date.localeCompare(y.s.date) || x.b.date.localeCompare(y.b.date) || x.s.id.localeCompare(y.s.id) || x.b.id.localeCompare(y.b.id));
    for (const p of pairs) {
      if (usedS.has(p.s.id) || usedB.has(p.b.id)) continue;
      // ไม่มีตัวเลือกอื่นตั้งแต่แรก (ไม่นับที่ถูกจับคู่ไปก่อน) = มั่นใจสูง · ตัวเลือกที่ยังว่างอยู่ไกลกว่า = ควรตรวจ
      const unique = (cs.get(p.s.id) ?? []).length === 1 && (cb.get(p.b.id) ?? []).length === 1;
      const rivalsS = (cs.get(p.s.id) ?? []).filter((x) => x !== p && !usedB.has(x.b.id));
      const rivalsB = (cb.get(p.b.id) ?? []).filter((x) => x !== p && !usedS.has(x.s.id));
      const refUnique = p.ref && !rivalsS.some((x) => x.ref) && !rivalsB.some((x) => x.ref);
      const closest = [...rivalsS, ...rivalsB].every((x) => x.g > p.g);
      const confidence: MatchConfidence = unique || refUnique ? 'high' : closest ? 'medium' : 'low';
      usedS.add(p.s.id); usedB.add(p.b.id);
      // ยืนยันอัตโนมัติ: ยอดตรง วันที่ตรงกัน (หรือเลขที่อ้างอิงตรง) ไม่มีตัวเลือกอื่น · วันที่ห่างกัน = เสนอให้ติ๊กยืนยัน (เจ้าของ 15/12/2569)
      out.push({ kind: 'exact', stmt_ids: [p.s.id], book_ids: [p.b.id], amount: p.s.amt.toFixed(2), confidence, auto: allowAuto && confidence === 'high' && (p.g === 0 || refUnique),
        date_gap: p.g, note: p.ref ? 'ยอดเงินและเลขที่อ้างอิงตรงกัน' : unique ? 'ยอดเงินตรง ไม่มีรายการอื่นยอดเท่ากันในช่วงวันที่' : closest ? 'ยอดเงินตรง เลือกวันที่ใกล้ที่สุด' : 'ยอดเงินตรง แต่มีหลายรายการยอดเท่ากัน — ตรวจก่อนยืนยัน' });
    }
  };
  // 2) ยอดตรง 1↔1 (ไม่รวมประเภทรวมรายวัน)
  oneToOne(S.filter((s) => !s.group_daily), true);

  // 3) รวมรายวัน
  const groupPool = () => S.filter((s) => s.group_daily && !usedS.has(s.id) && !s.amt.isZero());
  const tryBuckets = (keyOf: (s: typeof S[number]) => string) => {
    const buckets = new Map<string, typeof S>();
    for (const s of groupPool()) buckets.set(keyOf(s), [...(buckets.get(keyOf(s)) ?? []), s]);
    for (const [, lines] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (lines.length < 2 || lines.some((s) => usedS.has(s.id))) continue;
      const total = lines.reduce((t, s) => t.plus(s.amt), ZERO);
      const day = lines[0]!.date;
      const cands = B.filter((b) => !usedB.has(b.id) && b.amt.eq(total) && gap(b.date, day) <= o.window_days).sort((x, y) => gap(x.date, day) - gap(y.date, day));
      if (!cands.length) continue;
      const best = cands[0]!, tie = cands.length > 1 && gap(cands[1]!.date, day) === gap(best.date, day);
      lines.forEach((s) => usedS.add(s.id)); usedB.add(best.id);
      out.push({ kind: 'group', stmt_ids: lines.map((s) => s.id), book_ids: [best.id], amount: total.toFixed(2), confidence: tie ? 'low' : cands.length === 1 ? 'high' : 'medium', auto: false,
        date_gap: gap(best.date, day), note: `รวม ${lines.length} รายการของวันเดียวกัน = ยอดในใบสำคัญ` });
    }
  };
  tryBuckets((s) => `${s.date}|${sign(s.amt)}|${s.type}`);
  tryBuckets((s) => `${s.date}|${sign(s.amt)}`);
  // หลายวันติดกัน: ใบสำคัญหนึ่งบรรทัด = ยอดรวมรายการรวมรายวันของช่วงวัน [a..b] ภายใน ±window_days
  for (const b of B) {
    if (usedB.has(b.id)) continue;
    const pool = groupPool().filter((s) => sign(s.amt) === sign(b.amt) && gap(s.date, b.date) <= o.window_days);
    if (pool.length < 2) continue;
    const days = [...new Set(pool.map((s) => s.date))].sort();
    let found: typeof S | null = null;
    for (let i = 0; i < days.length && !found; i++) {
      for (let j = i + 1; j < days.length && !found; j++) {
        const lines = pool.filter((s) => s.date >= days[i]! && s.date <= days[j]!);
        if (lines.reduce((t, s) => t.plus(s.amt), ZERO).eq(b.amt)) found = lines;
      }
    }
    if (!found) continue;
    found.forEach((s) => usedS.add(s.id)); usedB.add(b.id);
    out.push({ kind: 'group', stmt_ids: found.map((s) => s.id), book_ids: [b.id], amount: b.amt.toFixed(2), confidence: 'medium', auto: false,
      date_gap: Math.max(...found.map((s) => gap(s.date, b.date))), note: `รวม ${found.length} รายการหลายวัน = ยอดในใบสำคัญ` });
  }
  // 4) รายการรวมรายวันที่เหลือ: 1↔1 (ต้องตรวจ)
  oneToOne(S.filter((s) => s.group_daily), false);
  // 4.1) เทียบยอดรวมรายวันกับทุกรายการ: บัญชีคีย์ยอดรวมของวัน ธนาคารมีหลายรายการ (เจ้าของ 15/12/2569)
  if (o.daily_total) {
    const buckets = new Map<string, typeof S>();
    for (const s of S) if (!usedS.has(s.id) && !s.amt.isZero()) { const k = `${s.date}|${sign(s.amt)}`; buckets.set(k, [...(buckets.get(k) ?? []), s]); }
    for (const [, lines] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (lines.length < 2) continue;
      const total = lines.reduce((t, s) => t.plus(s.amt), ZERO);
      const day = lines[0]!.date;
      const cands = B.filter((b) => !usedB.has(b.id) && b.amt.eq(total) && gap(b.date, day) <= o.window_days).sort((x, y) => gap(x.date, day) - gap(y.date, day));
      if (!cands.length) continue;
      const best = cands[0]!, tie = cands.length > 1 && gap(cands[1]!.date, day) === gap(best.date, day);
      lines.forEach((s) => usedS.add(s.id)); usedB.add(best.id);
      out.push({ kind: 'group', stmt_ids: lines.map((s) => s.id), book_ids: [best.id], amount: total.toFixed(2), confidence: tie ? 'low' : 'medium', auto: false,
        date_gap: gap(best.date, day), note: sign(total) > 0 ? `ยอดรวมเงินเข้าทั้งวัน ${lines.length} รายการ = ยอดในใบสำคัญ` : `ยอดรวมเงินออกทั้งวัน ${lines.length} รายการ = ยอดในใบสำคัญ` });
    }
  }

  // ค้นผลรวมแบบจำกัด: เลือกชุดย่อยของ cands (≤ max_split) ที่รวมได้ target · คืนชุดแรกและบอกว่ามีชุดอื่นด้วยไหม
  const subset = <T extends { amt: Decimal }>(cands: T[], target: Decimal): { pick: T[]; more: boolean } | null => {
    const xs = [...cands].sort((a, b) => b.amt.abs().cmp(a.amt.abs()));
    const tail: Decimal[] = []; let acc = ZERO;
    for (let i = xs.length - 1; i >= 0; i--) { acc = acc.plus(xs[i]!.amt.abs()); tail[i] = acc; }
    const goal = target.abs();
    let steps = 0; const found: T[][] = [];
    const walk = (i: number, left: Decimal, pick: T[]) => {
      if (found.length > 1 || steps++ > o.max_steps) return;
      if (left.isZero() && pick.length >= 2) { found.push([...pick]); return; }
      if (i >= xs.length || pick.length >= o.max_split || left.isNeg() || tail[i]!.lt(left)) return;
      const x = xs[i]!;
      if (x.amt.abs().lte(left)) { pick.push(x); walk(i + 1, left.minus(x.amt.abs()), pick); pick.pop(); }
      walk(i + 1, left, pick);
    };
    walk(0, goal, []);
    return found.length ? { pick: found[0]!, more: found.length > 1 } : null;
  };
  // 5) หนึ่งบรรทัดธนาคาร = หลายบรรทัดบัญชี
  for (const s of [...S].sort((a, b) => b.amt.abs().cmp(a.amt.abs()))) {
    if (usedS.has(s.id) || s.amt.isZero()) continue;
    const cands = B.filter((b) => !usedB.has(b.id) && sign(b.amt) === sign(s.amt) && !b.amt.isZero() && b.amt.abs().lt(s.amt.abs()) && gap(b.date, s.date) <= o.window_days)
      .sort((x, y) => gap(x.date, s.date) - gap(y.date, s.date)).slice(0, o.max_candidates);
    const r = subset(cands, s.amt);
    if (!r) continue;
    usedS.add(s.id); r.pick.forEach((b) => usedB.add(b.id));
    out.push({ kind: 'split', stmt_ids: [s.id], book_ids: r.pick.map((b) => b.id), amount: s.amt.toFixed(2), confidence: r.more ? 'low' : 'medium', auto: false,
      date_gap: Math.max(...r.pick.map((b) => gap(b.date, s.date))), note: `ยอดธนาคาร = รวม ${r.pick.length} รายการในบัญชี` });
  }
  // 6) หลายบรรทัดธนาคาร = หนึ่งบรรทัดบัญชี
  for (const b of [...B].sort((x, y) => y.amt.abs().cmp(x.amt.abs()))) {
    if (usedB.has(b.id) || b.amt.isZero()) continue;
    const cands = S.filter((s) => !usedS.has(s.id) && sign(s.amt) === sign(b.amt) && !s.amt.isZero() && s.amt.abs().lt(b.amt.abs()) && gap(s.date, b.date) <= o.window_days)
      .sort((x, y) => gap(x.date, b.date) - gap(y.date, b.date)).slice(0, o.max_candidates);
    const r = subset(cands, b.amt);
    if (!r) continue;
    usedB.add(b.id); r.pick.forEach((s) => usedS.add(s.id));
    out.push({ kind: 'group', stmt_ids: r.pick.map((s) => s.id), book_ids: [b.id], amount: b.amt.toFixed(2), confidence: r.more ? 'low' : 'medium', auto: false,
      date_gap: Math.max(...r.pick.map((s) => gap(s.date, b.date))), note: `รวม ${r.pick.length} รายการธนาคาร = ยอดในใบสำคัญ` });
  }
  const firstDate = (p: MatchProposal) => S.find((s) => s.id === p.stmt_ids[0])?.date ?? '';
  return out.sort((a, b) => firstDate(a).localeCompare(firstDate(b)) || a.stmt_ids[0]!.localeCompare(b.stmt_ids[0]!));
}

/* ------------------------------------------------------------------ สรุปกระทบยอด */
export interface BankReconFigures {
  book_balance: string;
  deposits_in_transit: string;
  outstanding_payments: string;
  bank_only_deposits: string;
  bank_only_withdrawals: string;
  /** ผลต่างของคู่ที่จับคู่เองพร้อมเหตุผล (ธนาคาร − บัญชี) */
  match_differences?: string;
  statement_balance: string | null;
}
/**
 * ยอดตามบัญชี − เงินฝากระหว่างทาง + รายการจ่ายที่ธนาคารยังไม่ตัด + รายการที่มีในธนาคารแต่ยังไม่บันทึกบัญชี (ฝาก − ถอน) = ยอดตามธนาคารที่ควรเป็น
 * ผลต่าง = ยอดที่ควรเป็น − ยอดตามใบแจ้งยอด (ควรเป็น 0)
 */
export function bankReconSummary(f: BankReconFigures) {
  const adjustedBook = d(f.book_balance).minus(d(f.deposits_in_transit)).plus(d(f.outstanding_payments));
  const expected = adjustedBook.plus(d(f.bank_only_deposits)).minus(d(f.bank_only_withdrawals)).plus(d(f.match_differences ?? '0'));
  return {
    adjusted_book: adjustedBook.toFixed(2),
    expected_statement: expected.toFixed(2),
    difference: f.statement_balance === null ? null : expected.minus(d(f.statement_balance)).toFixed(2),
  };
}

/**
 * แยกผลต่างหลังกระทบยอดเป็น ยกมาจากก่อนงวด กับ ของงวดนี้ (เจ้าของ 16/12/2569 — กระทบเฉพาะเดือนที่เลือก แต่ผลต่างรวมยอดที่ไม่ตรงตั้งแต่ก่อนงวด)
 * ยกมา = ยอดตามบัญชี − ยอดตามธนาคาร ณ วันก่อนวันเริ่มงวด ปรับด้วยรายการค้างที่ลงวันที่ก่อนงวดซึ่งรวมอยู่ในการกระทบ (ติ๊ก รวมรายการค้างจากเดือนก่อน)
 * ของงวดนี้ = ผลต่างหลังกระทบยอด − ยกมา (0 = รายการในงวดกระทบครบ) · ไม่รู้ยอดธนาคารต้นงวด/ยอดสิ้นงวด = null
 */
export function bankReconCarried(difference: string | null, bookOpening: string, statementOpening: string | null, pre: Omit<BankReconFigures, 'book_balance' | 'statement_balance'>): { carried: string; period: string } | null {
  if (difference === null || statementOpening === null) return null;
  const carried = d(bookOpening).minus(d(statementOpening)).minus(d(pre.deposits_in_transit)).plus(d(pre.outstanding_payments))
    .plus(d(pre.bank_only_deposits)).minus(d(pre.bank_only_withdrawals)).plus(d(pre.match_differences ?? '0'));
  return { carried: carried.toFixed(2), period: d(difference).minus(carried).toFixed(2) };
}

/** ยอดรวมของสองฝั่งที่เลือกจับคู่เอง — เท่ากัน หรือต่างได้เมื่อใส่เหตุผล */
export function manualMatchDifference(stmtAmounts: string[], bookAmounts: string[]): string {
  return stmtAmounts.reduce((t, x) => t.plus(d(x)), ZERO).minus(bookAmounts.reduce((t, x) => t.plus(d(x)), ZERO)).toFixed(2);
}
