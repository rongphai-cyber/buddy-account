/**
 * ปุ่มเลือกช่วงวันที่ด่วนของรายงาน/หน้ารายการ (เจ้าของ 15/12/2569 "ขอเพิ่มขอบเขตได้หลากหลายง่าย ๆ เช่น คลิก วันนี้ เดือนนี้ เดือนก่อน
 * ไตรมาส รายปี ปีก่อน ช่วงเดือนนี้-ถึงเดือนไหน ... ทุกรายงานที่มีแบบนี้")
 * "วันนี้" = วันทำการ · ปี/ไตรมาส = ตามปีบัญชีของวันทำการ (ไม่มีปีบัญชี = ปีปฏิทิน) · ไตรมาส = ทีละ 3 เดือนนับจากต้นปีบัญชี
 */
import { addDays, addMonths, endOfMonth, MONTH_TH_SHORT } from './date.js';
import { fiscalYearOf, type FiscalYearLike } from './work-year.js';

export type RangePresetId = 'today' | 'month' | 'prev-month' | 'quarter' | 'prev-quarter' | 'year' | 'prev-year';
export interface DateRange { from: string; to: string }

export const RANGE_PRESETS: ReadonlyArray<{ id: RangePresetId; label: string }> = [
  { id: 'today', label: 'วันนี้' },
  { id: 'month', label: 'เดือนนี้' },
  { id: 'prev-month', label: 'เดือนก่อน' },
  { id: 'quarter', label: 'ไตรมาสนี้' },
  { id: 'prev-quarter', label: 'ไตรมาสก่อน' },
  { id: 'year', label: 'ปีนี้' },
  { id: 'prev-year', label: 'ปีก่อน' },
];

const iso = (v: string) => String(v).slice(0, 10);
const monthStart = (d: string) => `${iso(d).slice(0, 7)}-01`;

/** ปีบัญชีของวันทำการ (ไม่มี = ปีปฏิทิน) */
function yearOf(workDate: string, years: readonly FiscalYearLike[] | null | undefined): DateRange {
  const y = fiscalYearOf(workDate, years);
  if (y) return { from: iso(y.start_date), to: iso(y.end_date) };
  const yr = iso(workDate).slice(0, 4);
  return { from: `${yr}-01-01`, to: `${yr}-12-31` };
}

/** ช่วงวันที่ของปุ่ม */
export function presetRange(id: RangePresetId, workDate: string, years?: readonly FiscalYearLike[] | null): DateRange {
  const wd = iso(workDate);
  const ms = monthStart(wd);
  const fy = yearOf(wd, years);
  switch (id) {
    case 'today': return { from: wd, to: wd };
    case 'month': return { from: ms, to: endOfMonth(ms) };
    case 'prev-month': { const f = addMonths(ms, -1); return { from: f, to: endOfMonth(f) }; }
    case 'quarter': case 'prev-quarter': {
      // จำนวนเดือนนับจากต้นปีบัญชี → ไตรมาสที่ 1–4 ของปีบัญชี
      const n = (Number(ms.slice(0, 4)) - Number(fy.from.slice(0, 4))) * 12 + Number(ms.slice(5, 7)) - Number(fy.from.slice(5, 7));
      const q0 = addMonths(monthStart(fy.from), Math.floor(n / 3) * 3 - (id === 'prev-quarter' ? 3 : 0));
      return { from: q0, to: addDays(addMonths(q0, 3), -1) };
    }
    case 'year': return fy;
    case 'prev-year': {
      const p = fiscalYearOf(addDays(fy.from, -1), years);
      return p ? { from: iso(p.start_date), to: iso(p.end_date) } : { from: addMonths(fy.from, -12), to: addDays(fy.from, -1) };
    }
  }
}

/** ปุ่มที่ตรงกับช่วงที่เลือกอยู่ (ไม่ตรง = null) — วันนี้ก่อน (ปีที่มีวันเดียวไม่มี) */
export function matchPreset(range: DateRange, workDate: string, years?: readonly FiscalYearLike[] | null): RangePresetId | null {
  for (const p of RANGE_PRESETS) {
    const r = presetRange(p.id, workDate, years);
    if (r.from === range.from && r.to === range.to) return p.id;
  }
  return null;
}

/**
 * เดือนที่เลือกได้ในช่อง "ช่วงเดือน" (YYYY-MM เก่า→ใหม่): ปีบัญชีก่อนหน้า + ปีบัญชีของวันทำการ + ปีบัญชีที่เปิดไว้ข้างหน้า (ไม่เกิน 5 ปีบัญชี)
 * รวมเดือนของช่วงที่เลือกอยู่เสมอ (เลือกช่วงเก่ากว่าแล้วยังเห็นในรายการ)
 */
export function monthChoices(workDate: string, years?: readonly FiscalYearLike[] | null, range?: DateRange | null): string[] {
  const fy = yearOf(workDate, years);
  const prev = presetRange('prev-year', workDate, years);
  let first = prev.from, last = fy.to;
  for (const y of years ?? []) {
    const s = iso(y.start_date), e = iso(y.end_date);
    if (s > fy.to && e > last && s <= addMonths(fy.to, 36)) last = e;
  }
  if (range?.from && range.from < first) first = range.from;
  if (range?.to && range.to > last) last = range.to;
  if (first < addMonths(last, -60)) first = addMonths(monthStart(last), -59);
  const out: string[] = [];
  for (let m = monthStart(first); m <= last && out.length < 120; m = addMonths(m, 1)) out.push(m.slice(0, 7));
  return out;
}

/** ช่วงเดือน (YYYY-MM ถึง YYYY-MM) → ต้นเดือนแรกถึงสิ้นเดือนสุดท้าย (กลับด้านได้) */
export function monthSpan(fromYm: string, toYm: string): DateRange {
  const [a, b] = fromYm <= toYm ? [fromYm, toYm] : [toYm, fromYm];
  return { from: `${a}-01`, to: endOfMonth(`${b}-01`) };
}

/** ช่วงที่เลือกอยู่เป็นเดือนเต็ม = เดือนแรก/เดือนสุดท้าย (ไม่ใช่ = null) */
export function rangeMonths(range: DateRange): { from: string; to: string } | null {
  if (!/^\d{4}-\d{2}-01$/.test(range.from) || !/^\d{4}-\d{2}-\d{2}$/.test(range.to) || endOfMonth(range.to) !== range.to || range.from > range.to) return null;
  return { from: range.from.slice(0, 7), to: range.to.slice(0, 7) };
}

/** ชื่อเดือนสั้น + ปีตามระบบปีของบริษัท เช่น ม.ค. 2569 */
export function monthLabel(ym: string, ys: 'B' | 'C' = 'B'): string {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return `${MONTH_TH_SHORT[m - 1]} ${ys === 'B' ? y + 543 : y}`;
}
