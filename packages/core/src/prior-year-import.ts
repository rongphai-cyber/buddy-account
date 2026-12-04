import { d, ZERO, type Decimal } from './money.js';
import { findHeader, importNumber, MAX_IMPORT_ROWS, type ImportIssue } from './trade-import.js';

/**
 * นำเข้ายอดปีที่แล้ว (ยอดปีที่แล้ว S-GL-16) จาก Excel — เจ้าของ 04/12/2569 "ขอเพิ่มนำเข้า ยอดยกมากรณีไม่ได้ทำบัญชีประมวลผลปิดงวดในระบบมาก่อน" (HANDOFF 247)
 * แผ่น "นำเข้า": 1 แถว = 1 บัญชี (+ แผนก) — ยอดยกมาต้นปี · ยอดเคลื่อนไหวทั้งปี · คงเหลือสิ้นปี (ตรวจยอด หรือใส่อย่างเดียวเมื่อมีแต่งบทดลองสิ้นปี)
 * แผ่น "รายงวด" (ว่างได้): 1 แถว = บัญชี + แผนก + งวด 1–12 — ยอดเคลื่อนไหวรายเดือน แทนยอดทั้งปี
 * ส่วนนี้ไม่แตะฐานข้อมูล: ตาราง → แถวร่าง + ข้อผิดพลาดรายแถว · หาบัญชี/แผนกและบันทึกอยู่ที่ server
 */
export type PriorYearImportKey = 'account' | 'account_name' | 'group' | 'department' | 'opening_debit' | 'opening_credit' | 'debit' | 'credit' | 'closing_debit' | 'closing_credit';
export interface PriorYearImportColumn { key: PriorYearImportKey; th: string; aliases: string[]; required?: boolean; need: 'req' | 'cond' | 'opt' | 'info'; number?: boolean; hint: string }
export const PRIOR_YEAR_IMPORT_COLUMNS: PriorYearImportColumn[] = [
  { key: 'account', th: 'เลขที่บัญชี', aliases: ['บัญชี', 'รหัสบัญชี', 'account', 'accountno'], required: true, need: 'req', hint: 'เลขที่บัญชีย่อยในผังบัญชี (บัญชีคุมใส่ยอดไม่ได้)' },
  { key: 'account_name', th: 'ชื่อบัญชี', aliases: ['accountname'], need: 'info', hint: 'ไว้ดูเท่านั้น ระบบไม่อ่าน' },
  { key: 'group', th: 'หมวด', aliases: ['หมวดบัญชี'], need: 'info', hint: 'ไว้ดูเท่านั้น — สินทรัพย์ หนี้สิน ทุน มียอดยกมา · รายได้ ค่าใช้จ่าย ไม่มียอดยกมา' },
  { key: 'department', th: 'แผนก', aliases: ['รหัสแผนก', 'department'], need: 'cond', hint: 'รหัสแผนก — ต้องใส่เมื่อบัญชีนั้นตั้ง "ต้องระบุแผนก" · ว่าง = ไม่แยกแผนก · บัญชีเดียวกันหลายแผนก = หลายแถว' },
  { key: 'opening_debit', th: 'ยกมา เดบิต', aliases: ['ยอดยกมาเดบิต', 'openingdebit'], need: 'opt', number: true, hint: 'ยอดยกมาต้นปีด้านเดบิต (เฉพาะบัญชีสินทรัพย์ หนี้สิน ทุน)' },
  { key: 'opening_credit', th: 'ยกมา เครดิต', aliases: ['ยอดยกมาเครดิต', 'openingcredit'], need: 'opt', number: true, hint: 'ยอดยกมาต้นปีด้านเครดิต — ใส่ได้ด้านเดียวกับเดบิต' },
  { key: 'debit', th: 'เดบิต ทั้งปี', aliases: ['เดบิต', 'เดบิตทั้งปี', 'ยอดเคลื่อนไหวเดบิต', 'debit'], need: 'opt', number: true, hint: 'ยอดเคลื่อนไหวเดบิตทั้งปี — ระบบเก็บไว้ที่งวด 12 (มียอดรายเดือน ใส่แผ่น "รายงวด" แทน)' },
  { key: 'credit', th: 'เครดิต ทั้งปี', aliases: ['เครดิต', 'เครดิตทั้งปี', 'ยอดเคลื่อนไหวเครดิต', 'credit'], need: 'opt', number: true, hint: 'ยอดเคลื่อนไหวเครดิตทั้งปี — ใส่ทั้งเดบิตและเครดิตได้' },
  { key: 'closing_debit', th: 'คงเหลือสิ้นปี เดบิต', aliases: ['คงเหลือเดบิต', 'ยอดคงเหลือเดบิต', 'closingdebit'], need: 'opt', number: true, hint: 'ว่างได้ — ใส่แล้วระบบตรวจว่า ยกมา + เดบิต − เครดิต ตรงกัน · ใส่ช่องนี้อย่างเดียว (มีแต่งบทดลองสิ้นปี): บัญชีงบดุลเก็บเป็นยอดยกมา บัญชีรายได้/ค่าใช้จ่ายเก็บเป็นยอดทั้งปีที่งวด 12 · ใช้ยอดจากงบทดลองหลังปรับปรุง ก่อนปิดบัญชี (สินค้าคงเหลือเป็นยอดปลายปีแล้ว)' },
  { key: 'closing_credit', th: 'คงเหลือสิ้นปี เครดิต', aliases: ['คงเหลือเครดิต', 'ยอดคงเหลือเครดิต', 'closingcredit'], need: 'opt', number: true, hint: 'คงเหลือสิ้นปีด้านเครดิต — ใส่ได้ด้านเดียวกับเดบิต' },
];
export type PriorYearPeriodKey = 'account' | 'department' | 'period' | 'debit' | 'credit';
export const PRIOR_YEAR_PERIOD_COLUMNS: Array<{ key: PriorYearPeriodKey; th: string; aliases: string[]; required?: boolean }> = [
  { key: 'account', th: 'เลขที่บัญชี', aliases: ['บัญชี', 'รหัสบัญชี', 'account'], required: true },
  { key: 'department', th: 'แผนก', aliases: ['รหัสแผนก', 'department'] },
  { key: 'period', th: 'งวด', aliases: ['งวดที่', 'เดือน', 'period'], required: true },
  { key: 'debit', th: 'เดบิต', aliases: ['dr', 'debit'] },
  { key: 'credit', th: 'เครดิต', aliases: ['cr', 'credit'] },
];
export const PRIOR_YEAR_PERIOD_SHEET = 'รายงวด';
/** หัวคอลัมน์ในแบบฟอร์ม: ต้องใส่มี * (ตัวอ่านไม่สนใจ *) */
export const priorYearImportHeader = (c: { th: string; required?: boolean }) => (c.required ? `${c.th} *` : c.th);

export interface PriorYearImportRow {
  row: number; account: string; department: string | null;
  opening_debit: string | null; opening_credit: string | null; debit: string | null; credit: string | null; closing_debit: string | null; closing_credit: string | null;
  /** ยอดรายงวดจากแผ่น "รายงวด" (งวด → เดบิต/เครดิต) */
  periods: Array<{ period_no: number; debit: string; credit: string; row: number }>;
}
/** จำนวนเงินจากแฟ้ม: ว่าง/ขีด = ไม่มี (null) · เลขไทย จุลภาค (100) รับได้ · อ่านไม่ได้ = undefined */
export function priorYearAmount(v: string): string | null | undefined {
  const t = String(v ?? '').trim().replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50));
  if (!t || /^-+$/.test(t)) return null;
  const n = importNumber(t);
  return n === null ? undefined : n;
}
const key = (account: string, department: string | null) => `${account.toUpperCase()}|${(department ?? '').toUpperCase()}`;

/** อ่านแผ่น "นำเข้า" (+ แผ่น "รายงวด") → แถวร่างต่อบัญชี/แผนก + ข้อผิดพลาด (เลขแถวตาม Excel; แผ่นรายงวดขึ้นต้นด้วย "รายงวด") */
export function mapPriorYearImport(main: string[][], periodRows: string[][] = []): { rows: PriorYearImportRow[]; errors: ImportIssue[] } {
  const errors: ImportIssue[] = [];
  const h = findHeader(main, PRIOR_YEAR_IMPORT_COLUMNS);
  if ('error' in h) return { rows: [], errors: [h.error] };
  if (main.length - h.headAt - 1 > MAX_IMPORT_ROWS) return { rows: [], errors: [{ row: 1, message: `แฟ้มมีเกิน ${MAX_IMPORT_ROWS.toLocaleString()} แถว — แบ่งเป็นหลายแฟ้ม` }] };
  const rows: PriorYearImportRow[] = [];
  const seen = new Map<string, number>();
  for (let i = h.headAt + 1; i < main.length; i++) {
    const r = main[i]!, rowNo = i + 1;
    const cell = (k: PriorYearImportKey) => { const c = h.cols.get(k); return c === undefined ? '' : String(r[c] ?? '').trim(); };
    const amounts = PRIOR_YEAR_IMPORT_COLUMNS.filter((c) => c.number);
    const account = cell('account');
    if (!account && amounts.every((c) => !cell(c.key))) continue;   // แถวว่าง
    const bad = (m: string) => errors.push({ row: rowNo, message: m });
    const n0 = errors.length;
    if (!account) bad('ไม่มีเลขที่บัญชี — ใส่เลขที่บัญชีย่อยตามผังบัญชี');
    const val: Partial<Record<PriorYearImportKey, string | null>> = {};
    for (const c of amounts) {
      const raw = cell(c.key), v = priorYearAmount(raw);
      if (v === undefined) bad(`คอลัมน์ "${c.th}" อ่านเป็นตัวเลขไม่ได้ ("${raw}") — ใส่ตัวเลข เช่น 1,500.00`);
      else if (v !== null && d(v).isNegative()) bad(`คอลัมน์ "${c.th}" ติดลบไม่ได้ — ใส่ยอดในอีกด้าน (เดบิต/เครดิต) แทน`);
      val[c.key] = v ?? null;
    }
    const both = (a: PriorYearImportKey, b: PriorYearImportKey, label: string) => {
      if (val[a] && val[b] && !d(val[a]).isZero() && !d(val[b]).isZero()) bad(`${label} ใส่ได้ด้านเดียว — เดบิตหรือเครดิต (ถ้ามีทั้งสองด้าน ใส่ผลต่างด้านที่มากกว่า)`);
    };
    both('opening_debit', 'opening_credit', 'ยอดยกมา');
    both('closing_debit', 'closing_credit', 'คงเหลือสิ้นปี');
    const department = cell('department') || null;
    if (account) {
      const k = key(account, department), first = seen.get(k);
      if (first) bad(`บัญชี ${account}${department ? ` แผนก ${department}` : ''} ซ้ำกับแถว ${first} — รวมเป็นแถวเดียว`);
      else seen.set(k, rowNo);
    }
    if (errors.length > n0) continue;
    rows.push({ row: rowNo, account, department, opening_debit: val.opening_debit ?? null, opening_credit: val.opening_credit ?? null, debit: val.debit ?? null, credit: val.credit ?? null,
      closing_debit: val.closing_debit ?? null, closing_credit: val.closing_credit ?? null, periods: [] });
  }
  // แผ่นรายงวด (ว่างได้)
  const hasPeriod = periodRows.some((r) => r.some((c) => String(c ?? '').trim()));
  if (hasPeriod) {
    const ph = findHeader(periodRows, PRIOR_YEAR_PERIOD_COLUMNS);
    if ('error' in ph) errors.push({ row: ph.error.row, message: `แผ่น "${PRIOR_YEAR_PERIOD_SHEET}": ${ph.error.message}` });
    else {
      const byKey = new Map(rows.map((x) => [key(x.account, x.department), x]));
      const seenP = new Map<string, number>();
      for (let i = ph.headAt + 1; i < periodRows.length; i++) {
        const r = periodRows[i]!, rowNo = i + 1;
        const cell = (k: PriorYearPeriodKey) => { const c = ph.cols.get(k); return c === undefined ? '' : String(r[c] ?? '').trim(); };
        const account = cell('account'), p = cell('period');
        if (!account && !p && !cell('debit') && !cell('credit')) continue;
        const bad = (m: string) => errors.push({ row: rowNo, message: `แผ่น "${PRIOR_YEAR_PERIOD_SHEET}" แถว ${rowNo}: ${m}` });
        const n0 = errors.length;
        if (!account) bad('ไม่มีเลขที่บัญชี');
        const pn = Number(priorYearAmount(p) ?? NaN);
        if (!Number.isInteger(pn) || pn < 1 || pn > 12) bad(`งวด "${p}" ต้องเป็นเลข 1–12 (งวดที่ 1 = เดือนแรกของปีบัญชี)`);
        const dr = priorYearAmount(cell('debit')), cr = priorYearAmount(cell('credit'));
        if (dr === undefined || cr === undefined) bad('เดบิต/เครดิตอ่านเป็นตัวเลขไม่ได้ — ใส่ตัวเลข เช่น 1,500.00');
        else if ((dr && d(dr).isNegative()) || (cr && d(cr).isNegative())) bad('จำนวนเงินติดลบไม่ได้ — ใส่ยอดในอีกด้านแทน');
        const department = cell('department') || null;
        if (errors.length > n0) continue;
        const k = key(account, department), pk = `${k}|${pn}`;
        if (seenP.has(pk)) { bad(`บัญชี ${account}${department ? ` แผนก ${department}` : ''} งวด ${pn} ซ้ำกับแถว ${seenP.get(pk)}`); continue; }
        seenP.set(pk, rowNo);
        let target = byKey.get(k);
        if (!target) {
          // บัญชีที่มีแต่ยอดรายงวด (ไม่อยู่ในแผ่นนำเข้า)
          target = { row: rowNo, account, department, opening_debit: null, opening_credit: null, debit: null, credit: null, closing_debit: null, closing_credit: null, periods: [] };
          byKey.set(k, target); rows.push(target);
        }
        target.periods.push({ period_no: pn, debit: d(dr ?? 0).toFixed(2), credit: d(cr ?? 0).toFixed(2), row: rowNo });
      }
    }
  }
  return { rows, errors };
}

export interface PriorYearAmounts {
  opening: { debit: string; credit: string };
  periods: Array<{ period_no: number; debit: string; credit: string }>;
  /** ยอดเคลื่อนไหวรวมทั้งปี · คงเหลือสิ้นปี (เดบิต + / เครดิต −) */
  debit: string; credit: string; closing: string;
  /** ที่มาของยอด: full = ยกมา/เคลื่อนไหว · closing = มีแต่คงเหลือสิ้นปี · empty = ทุกช่องว่าง/ศูนย์ (ล้างยอดเดิมของบัญชีนี้) */
  source: 'full' | 'closing' | 'empty';
}
/**
 * แปลงแถวร่างเป็นยอดที่จะเก็บ (gl_prior_year_balance: งวด 0 = ยกมา · งวด 1–12 = เคลื่อนไหว) ตามหมวดบัญชี
 * isPL = บัญชีรายได้/ค่าใช้จ่าย (ไม่มียอดยกมา) · คืน error เป็นข้อความบอกวิธีแก้
 */
export function priorYearAmounts(r: PriorYearImportRow, isPL: boolean): PriorYearAmounts | { error: string } {
  const z = (v: string | null) => d(v ?? 0);
  let opening = z(r.opening_debit).minus(z(r.opening_credit));
  if (isPL && !opening.isZero()) return { error: 'บัญชีรายได้/ค่าใช้จ่ายไม่มียอดยกมา — ใส่ในคอลัมน์ "เดบิต ทั้งปี"/"เครดิต ทั้งปี" แทน' };
  const periods = new Map<number, { debit: Decimal; credit: Decimal }>();
  let dr = ZERO, cr = ZERO;
  if (r.periods.length) {
    for (const p of r.periods) { periods.set(p.period_no, { debit: d(p.debit), credit: d(p.credit) }); dr = dr.plus(d(p.debit)); cr = cr.plus(d(p.credit)); }
    const yDr = r.debit === null ? null : z(r.debit), yCr = r.credit === null ? null : z(r.credit);
    if ((yDr && !yDr.eq(dr)) || (yCr && !yCr.eq(cr)))
      return { error: `ยอดทั้งปี (เดบิต ${(yDr ?? dr).toFixed(2)} เครดิต ${(yCr ?? cr).toFixed(2)}) ไม่ตรงกับผลรวมแผ่น "${PRIOR_YEAR_PERIOD_SHEET}" (เดบิต ${dr.toFixed(2)} เครดิต ${cr.toFixed(2)}) — แก้ให้ตรงกัน หรือเว้นยอดทั้งปีว่าง` };
  } else {
    dr = z(r.debit); cr = z(r.credit);
    if (!dr.isZero() || !cr.isZero()) periods.set(12, { debit: dr, credit: cr });
  }
  const given = r.closing_debit !== null || r.closing_credit !== null;
  const closingGiven = z(r.closing_debit).minus(z(r.closing_credit));
  let source: PriorYearAmounts['source'] = 'full';
  if (opening.isZero() && dr.isZero() && cr.isZero()) {
    if (closingGiven.isZero()) source = 'empty';
    else {
      // มีแต่คงเหลือสิ้นปี (งบทดลองสิ้นปี): บัญชีงบดุล = ยอดยกมา (ไม่มีเคลื่อนไหว) · รายได้/ค่าใช้จ่าย = ยอดทั้งปีที่งวด 12
      source = 'closing';
      if (isPL) {
        const side = closingGiven.isPositive() ? { debit: closingGiven, credit: ZERO } : { debit: ZERO, credit: closingGiven.neg() };
        periods.set(12, side); dr = side.debit; cr = side.credit;
      } else opening = closingGiven;
    }
  }
  const closing = opening.plus(dr).minus(cr);
  if (given && source === 'full' && !closing.eq(closingGiven))
    return { error: `คงเหลือสิ้นปีในแฟ้ม ${fmtSide(closingGiven)} ไม่ตรงกับ ยกมา + เดบิต − เครดิต = ${fmtSide(closing)} — ตรวจตัวเลข หรือเว้นคงเหลือสิ้นปีว่าง` };
  return {
    opening: opening.isNegative() ? { debit: '0.00', credit: opening.neg().toFixed(2) } : { debit: opening.toFixed(2), credit: '0.00' },
    periods: [...periods.entries()].sort((a, b) => a[0] - b[0]).filter(([, v]) => !v.debit.isZero() || !v.credit.isZero())
      .map(([period_no, v]) => ({ period_no, debit: v.debit.toFixed(2), credit: v.credit.toFixed(2) })),
    debit: dr.toFixed(2), credit: cr.toFixed(2), closing: closing.toFixed(2), source,
  };
}
const fmtSide = (v: Decimal) => (v.isZero() ? '0.00' : v.isNegative() ? `เครดิต ${v.neg().toFixed(2)}` : `เดบิต ${v.toFixed(2)}`);
