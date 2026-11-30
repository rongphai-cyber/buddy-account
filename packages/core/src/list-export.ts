/**
 * ส่งออก Excel จากหน้ารายการ (HANDOFF 215 — เจ้าของ 30/11/2569 "การส่งออกเป็น Excel ทุกหน้าจอของรายการถ้ามี
 * และสามารถเลือกได้ตามช่วงเวลา หรือเดือน ปี หรือตามเงื่อนไขที่เหลือ เช่นตามลูกค้า หรืออื่นๆ")
 *
 * ของกลางที่ใช้ทั้ง server และหน้าจอ:
 *  - EXPORT_LISTS = API รายการที่ส่งออกได้ (เส้นทาง → เมนูสิทธิ์ + ชนิดข้อมูล) — server รับเฉพาะเส้นทางในชุดนี้
 *  - periodRange = ช่วงเวลา เดือนนี้/เดือนที่แล้ว/ปีนี้/ปีที่แล้ว/เลือกเดือน/เลือกปี/กำหนดเอง → วันที่ ISO
 *  - exportWorkbook = แถวข้อมูล → แผ่นงาน Excel (หัวคอลัมน์ตัวหนา ตรึงแถวบน · เงินเป็นตัวเลขจริงจากข้อความทศนิยม ไม่ผ่าน number)
 */
import { d } from './money.js';
import { addDays, addMonths, daysInMonth, endOfMonth, formatDate, isoDate, parseIso, type YearSystem } from './date.js';
import { workRange, type FiscalYearLike } from './work-year.js';
import { BANK_KINDS, BILL_KINDS, CASH_KINDS, DEPOSIT_REFUND, SETTLE_KINDS, STOCK_KINDS, TRADE_KINDS } from './doc-calc.js';
import { ITEM_KINDS } from './items.js';
import type { XlsxCell, XlsxOutSheet } from './xlsx-write.js';

/** ส่งออกได้ไม่เกินครั้งละ (แถวหัวเอกสาร/แถวข้อมูลหลัก) */
export const EXPORT_CAP = 50_000;
export const exportTooMany = (n?: number) =>
  `พบข้อมูล${n ? ` ${n.toLocaleString('en-US')}` : 'มากกว่า'} รายการ เกิน ${EXPORT_CAP.toLocaleString('en-US')} รายการต่อแฟ้ม — เลือกช่วงเวลาให้สั้นลง (เช่น ทีละเดือน) หรือเลือกลูกค้า/ผู้จำหน่าย แล้วส่งออกอีกครั้ง`;

/**
 * doc = หัวเอกสาร (doc_header): server เติมช่องหัวเอกสาร (ก่อน VAT, VAT, ยอดรวม, อ้างอิง, ผู้เสียภาษี …) และส่งออกแบบ "หัวเอกสาร + รายการ" ได้
 * journal = ใบสำคัญ (gl_journal): ส่งออกพร้อมบรรทัดเดบิต/เครดิตได้
 */
export type ExportSrc = 'doc' | 'journal';
export interface ExportList {
  /** เมนูที่ใช้ตรวจสิทธิ์ "พิมพ์" (ส่งออกแฟ้ม = พิมพ์ออก) และบันทึกเหตุการณ์ */
  menu: string;
  src?: ExportSrc;
  /** ส่งออกบรรทัดรายการได้ (ค่าเริ่มต้น = ตาม src) — false = หัวเอกสารเท่านั้น (เช่น ใบนำฝากเช็ค) */
  lines?: boolean;
  /** เมนูขึ้นกับค่าในเงื่อนไข เช่น ทะเบียนเช็ค direction R/P */
  menuBy?: { param: string; map: Record<string, string> };
}
const list = (menu: string, src?: ExportSrc, extra: Partial<ExportList> = {}): ExportList => ({ menu, ...(src ? { src } : {}), ...extra });
export const EXPORT_LISTS: Readonly<Record<string, ExportList>> = {
  // เอกสาร ซื้อ/ขาย/การเงิน/ธนาคาร/สินค้า
  ...Object.fromEntries(TRADE_KINDS.map((k) => [`/api/v1/${k.path}`, list(k.menu, 'doc')])),
  ...Object.fromEntries(CASH_KINDS.map((k) => [`/api/v1/${k.path}`, list(k.menu, 'doc')])),
  ...Object.fromEntries(SETTLE_KINDS.map((k) => [`/api/v1/${k.path}`, list(k.menu, 'doc')])),
  ...Object.fromEntries(BILL_KINDS.map((k) => [`/api/v1/${k.path}`, list(k.menu, 'doc', { lines: false })])),
  [`/api/v1/${DEPOSIT_REFUND.path}`]: list(DEPOSIT_REFUND.menu, 'doc', { lines: false }),
  ...Object.fromEntries(BANK_KINDS.map((k) => [`/api/v1/${k.path}`, list('FI.BK.TX', 'doc', { lines: false })])),
  ...Object.fromEntries(STOCK_KINDS.map((k) => [`/api/v1/${k.path}`, list('IC.TRN', 'doc')])),
  '/api/v1/ar-opening': list('FI.AR.OB', 'doc', { lines: false }), '/api/v1/ap-opening': list('FI.AP.OB', 'doc', { lines: false }),
  '/api/v1/ar-deposit-opening': list('FI.AR.DOB', 'doc', { lines: false }),
  '/api/v1/petty-payments': list('GL.PC', 'doc'), '/api/v1/petty-reimbursements': list('GL.PC', 'doc', { lines: false }),
  '/api/v1/cheque-deposits': list('FI.BK.DQ', 'doc', { lines: false }),
  '/api/v1/gl/journals': list('GL.JNL', 'journal'),
  // ทะเบียน
  '/api/v1/cheques': list('FI.BK.CR', undefined, { menuBy: { param: 'direction', map: { R: 'FI.BK.CR', P: 'FI.BK.CP' } } }),
  '/api/v1/vat/P': list('FI.VAT.IN'), '/api/v1/vat/S': list('FI.VAT.OUT'), '/api/v1/wht': list('FI.WHT'),
  // ข้อมูลหลัก
  '/api/v1/customers': list('SA.CUS'), '/api/v1/suppliers': list('PU.SUP'), '/api/v1/salespersons': list('SA.SLM'),
  ...Object.fromEntries(Object.values(ITEM_KINDS).map((k) => [`/api/v1/${k.path}`, list(k.menu)])),
  '/api/v1/gl/accounts': list('GL.ACC'), '/api/v1/bank-accounts': list('FI.BK.ACC'), '/api/v1/fa/assets': list('FA.ASSET'),
  '/api/v1/pay/employees': list('PAY.EMP'), '/api/v1/projects': list('GL.JOB'), '/api/v1/serials': list('IC.SERIAL'),
  '/api/v1/stock-opening': list('IC.OB'),
};
/** ส่งบรรทัดรายการได้หรือไม่ */
export const exportHasLines = (l: ExportList | undefined) => !!l?.src && l.lines !== false;
/** เมนูของการส่งออกครั้งนี้ (null = เส้นทางนี้ส่งออกไม่ได้) */
export function exportMenuOf(api: string, params: Record<string, unknown> = {}): string | null {
  const l = EXPORT_LISTS[api];
  if (!l) return null;
  if (l.menuBy) { const v = params[l.menuBy.param]; return typeof v === 'string' ? l.menuBy.map[v] ?? null : null; }
  return l.menu;
}

/* ---------------------------------------------------------------- ช่วงเวลา */
export type PeriodKind = 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'month' | 'year' | 'custom' | 'all';
export const PERIOD_LABELS: ReadonlyArray<[PeriodKind, string]> = [
  ['this_month', 'เดือนนี้'], ['last_month', 'เดือนที่แล้ว'], ['this_year', 'ปีนี้'], ['last_year', 'ปีที่แล้ว'],
  ['month', 'เลือกเดือน'], ['year', 'เลือกปี'], ['custom', 'กำหนดเอง (ตั้งแต่–ถึง)'], ['all', 'ทุกวันที่'],
];
export interface PeriodOpts {
  /** วันทำการ (ISO) — "เดือนนี้/ปีนี้" นับจากวันนี้ */
  today: string;
  fiscalYears?: readonly FiscalYearLike[] | null;
  /** เลือกเดือน: เดือน 1–12 + ปี ค.ศ. · เลือกปี: ปี ค.ศ. */
  month?: number; year?: number;
  /** กำหนดเอง */
  from?: string | null; to?: string | null;
}
/**
 * ช่วงเวลา → วันที่ ISO ตั้งแต่–ถึง (null = ไม่จำกัดฝั่งนั้น)
 * ปีนี้/ปีที่แล้ว/เลือกปี = ปีบัญชีของบริษัท (ไม่มีปีบัญชีนั้น = 1 ม.ค.–31 ธ.ค.) แบบเดียวกับช่วงค่าเริ่มต้นของหน้ารายการ (docs/18 ข้อ 7)
 * เลือกปี = ปีบัญชีที่สิ้นสุดในปีนั้น · ค่าไม่ครบ/ผิด = null (หน้าจอบอกให้เลือกก่อน)
 */
export function periodRange(kind: PeriodKind, o: PeriodOpts): { from: string | null; to: string | null } | null {
  const t = o.today.slice(0, 10);
  const first = `${t.slice(0, 7)}-01`;
  switch (kind) {
    case 'this_month': return { from: first, to: endOfMonth(first) };
    case 'last_month': { const f = addMonths(first, -1); return { from: f, to: endOfMonth(f) }; }
    case 'this_year': return workRange(t, o.fiscalYears);
    case 'last_year': { const cur = workRange(t, o.fiscalYears); return workRange(addDays(cur.from, -1), o.fiscalYears); }
    case 'month': {
      if (!o.month || !o.year || o.month < 1 || o.month > 12 || o.year < 1000 || o.year > 9999) return null;
      const f = isoDate(o.year, o.month, 1);
      return { from: f, to: isoDate(o.year, o.month, daysInMonth(o.year, o.month)) };
    }
    case 'year': {
      if (!o.year || o.year < 1000 || o.year > 9999) return null;
      const fy = (o.fiscalYears ?? []).find((y) => parseIso(String(y.end_date)).y === o.year);
      return fy ? { from: String(fy.start_date).slice(0, 10), to: String(fy.end_date).slice(0, 10) } : { from: `${o.year}-01-01`, to: `${o.year}-12-31` };
    }
    case 'custom': {
      const f = o.from || null, e = o.to || null;
      if (f && e && f > e) return null;
      return { from: f, to: e };
    }
    case 'all': return { from: null, to: null };
  }
}
/** ข้อความช่วงวันที่ตามระบบปีของบริษัท "01/11/2569 – 30/11/2569" */
export function periodText(r: { from: string | null; to: string | null } | null, ys: YearSystem = 'B') {
  if (!r || (!r.from && !r.to)) return 'ทุกวันที่';
  if (r.from && r.to) return `${formatDate(r.from, ys)} – ${formatDate(r.to, ys)}`;
  return r.from ? `ตั้งแต่ ${formatDate(r.from, ys)}` : `ถึง ${formatDate(r.to, ys)}`;
}

/* ---------------------------------------------------------------- คอลัมน์และแถว */
export type ExportColType = 'text' | 'date' | 'money' | 'qty' | 'int';
export interface ExportCol<R = Record<string, unknown>> {
  key: string; label: string; type?: ExportColType;
  /** ไม่มีค่าเลยทุกแถว = ไม่ส่งออกคอลัมน์นี้ (คอลัมน์มาตรฐานที่บางเอกสารไม่ใช้ เช่น หัก ณ ที่จ่ายของเอกสารขาย) */
  optional?: boolean;
  get?: (r: R) => unknown;
}
const NUM = /^-?\d+(\.\d+)?$/;
/** ค่าหนึ่งช่อง → เซลล์ Excel · เงิน/จำนวน = ตัวเลขจริงจากข้อความทศนิยม (Decimal) ไม่ใช่ข้อความ · วันที่ = dd/mm/ปปปป ตามระบบปีของบริษัท */
export function exportCell(v: unknown, type: ExportColType = 'text', ys: YearSystem = 'B'): XlsxCell {
  if (v === null || v === undefined || v === '') return null;
  if (type === 'money' || type === 'qty') {
    const s = typeof v === 'string' ? v.replace(/,/g, '').trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    if (!s || !/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return String(v);
    const dec = d(s).toFixed();
    return NUM.test(dec) ? { v: null, dec, fmt: type } : String(v);
  }
  if (type === 'int') { const n = Number(v); return Number.isFinite(n) ? n : String(v); }
  if (type === 'date') { const s = String(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? formatDate(s.slice(0, 10), ys) : s; }
  if (typeof v === 'boolean') return v ? 'ใช่' : '';
  return String(v);
}
const valueOf = <R>(c: ExportCol<R>, r: R) => (c.get ? c.get(r) : (r as Record<string, unknown>)[c.key]);
/** คอลัมน์ที่ส่งออกจริง (ตัดคอลัมน์ optional ที่ว่างทุกแถว) */
export function usedCols<R>(cols: ReadonlyArray<ExportCol<R>>, rows: readonly R[]): Array<ExportCol<R>> {
  return cols.filter((c) => !c.optional || rows.some((r) => { const v = valueOf(c, r); return v !== null && v !== undefined && v !== '' && !(typeof v === 'string' && c.type === 'money' && /^-?0*(\.0*)?$/.test(v)); }));
}
/** แถวข้อมูล → แถวของแผ่นงาน: หัวคอลัมน์ตัวหนา + ข้อมูล */
export function exportRows<R>(cols: ReadonlyArray<ExportCol<R>>, rows: readonly R[], ys: YearSystem = 'B'): XlsxCell[][] {
  return [cols.map((c) => ({ v: c.label, bold: true })), ...rows.map((r) => cols.map((c) => exportCell(valueOf(c, r), c.type, ys)))];
}
/**
 * แบบ "หัวเอกสาร + รายการ": 1 แถวต่อ 1 บรรทัดรายการ — ช่องหัวเอกสาร (headCols) ซ้ำทุกบรรทัด ต่อด้วยช่องของบรรทัด (lineCols)
 * เอกสารที่ไม่มีบรรทัด = 1 แถว ช่องบรรทัดว่าง · ยอดเงินของหัวเอกสารไม่ซ้ำทุกบรรทัด (ใส่ headCols เฉพาะช่องระบุเอกสาร) เพื่อให้รวมใน Excel ไม่เกิน
 */
export function exportLineRows<H extends { id: string }, L extends { header_id: string }>(headCols: ReadonlyArray<ExportCol<H>>, lineCols: ReadonlyArray<ExportCol<L>>, heads: readonly H[], lines: readonly L[], ys: YearSystem = 'B'): XlsxCell[][] {
  const by = new Map<string, L[]>();
  for (const l of lines) { const a = by.get(l.header_id); if (a) a.push(l); else by.set(l.header_id, [l]); }
  const out: XlsxCell[][] = [[...headCols, ...lineCols].map((c) => ({ v: c.label, bold: true }))];
  for (const h of heads) {
    const hc = headCols.map((c) => exportCell(valueOf(c, h), c.type, ys));
    const ls = by.get(h.id);
    if (!ls?.length) { out.push([...hc, ...lineCols.map(() => null)]); continue; }
    for (const l of ls) out.push([...hc, ...lineCols.map((c) => exportCell(valueOf(c, l), c.type, ys))]);
  }
  return out;
}
/** ความกว้างคอลัมน์จากข้อความยาวสุด (ตัวเลข 14) */
export function exportWidths(rows: readonly XlsxCell[][]): number[] {
  const n = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: n }, (_, i) => {
    const len = Math.max(6, ...rows.slice(0, 2000).map((r) => { const c = r[i]; if (c && typeof c === 'object') return c.dec !== undefined ? 14 : String(c.v ?? '').length; return typeof c === 'number' ? 12 : String(c ?? '').length; }));
    return Math.min(60, Math.round(len * 1.1) + 2);
  });
}
export interface ExportBook {
  title: string; company: string; rows: XlsxCell[][];
  /** เงื่อนไขที่ใช้ [ป้าย, ค่า] — แผ่นงาน "เงื่อนไข" */
  conditions: ReadonlyArray<[string, string]>;
  count: string; exportedAt: string; exportedBy: string;
}
/** แผ่นงาน 1 = ข้อมูล (หัวคอลัมน์ตัวหนา ตรึงแถวบน) · แผ่นงาน 2 "เงื่อนไข" = บริษัท หน้าจอ เงื่อนไข จำนวน ผู้ส่งออก */
export function exportWorkbook(b: ExportBook): XlsxOutSheet[] {
  const cond: XlsxCell[][] = [
    [{ v: 'บริษัท', bold: true }, b.company], [{ v: 'หน้าจอ', bold: true }, b.title],
    ...b.conditions.map(([k, v]): XlsxCell[] => [{ v: k, bold: true }, v]),
    [{ v: 'จำนวน', bold: true }, b.count], [{ v: 'ส่งออกเมื่อ', bold: true }, b.exportedAt], [{ v: 'ผู้ส่งออก', bold: true }, b.exportedBy],
  ];
  return [
    { name: b.title, rows: b.rows, widths: exportWidths(b.rows), freeze: 1 },
    { name: 'เงื่อนไข', rows: cond, widths: [18, 60] },
  ];
}
/** ชื่อแฟ้ม <รหัสบริษัท>_<ชื่อหน้าจอ>_<ตั้งแต่>-<ถึง> (วันที่ ปปปปดดวว ตามระบบปีของบริษัท · ไม่จำกัดวันที่ = "ทุกวันที่") — ไม่รวม .xlsx */
export function exportFileName(companyCode: string, title: string, r: { from: string | null; to: string | null } | null, ys: YearSystem = 'B') {
  const ymd = (iso: string) => { const p = parseIso(iso); return `${ys === 'B' ? p.y + 543 : p.y}${String(p.m).padStart(2, '0')}${String(p.d).padStart(2, '0')}`; };
  const range = !r || (!r.from && !r.to) ? 'ทุกวันที่' : `${r.from ? ymd(r.from) : ''}-${r.to ? ymd(r.to) : ''}`;
  return [companyCode, title, range].filter(Boolean).join('_').replace(/[\\/:*?"<>|\s]+/g, '_');
}

/* ---------------------------------------------------------------- คอลัมน์มาตรฐานของเอกสาร */
const DOC_STATUS_TH: Record<string, string> = { N: 'ปกติ', C: 'ยกเลิก', M: 'ปิดแล้ว', D: 'ร่าง' };
export const docStatusText = (s: unknown) => DOC_STATUS_TH[String(s ?? '')] ?? String(s ?? '');
/**
 * หัวเอกสาร 1 แถวต่อใบ: ช่องบนหน้าจอ + ช่องหัวเอกสารที่ใช้บ่อย (server เติมให้เมื่อ src = doc)
 * party = คำเรียกคู่ค้า (ลูกค้า/ผู้จำหน่าย) · extra = ช่องเฉพาะของหน้าจอ (เช่น ค้างชำระ มัดจำคงเหลือ) ต่อท้ายก่อนสถานะ
 */
export function docHeadCols(party: string | null, extra: ExportCol[] = []): ExportCol[] {
  return [
    { key: 'branch_code', label: 'สาขา', optional: true },
    { key: 'type_code', label: 'ประเภทเอกสาร', optional: true },
    { key: 'doc_no', label: 'เลขที่' },
    { key: 'doc_date', label: 'วันที่', type: 'date' },
    { key: 'due_date', label: 'วันครบกำหนด', type: 'date', optional: true },
    ...(party ? [{ key: 'party_code', label: `รหัส${party}`, optional: true }, { key: 'party_name', label: `ชื่อ${party}`, optional: true }, { key: 'party_tax_id', label: 'เลขผู้เสียภาษี', optional: true }] : []),
    { key: 'your_ref', label: 'อ้างอิง', optional: true },
    { key: 'ref_no', label: 'เลขที่บิล/ใบกำกับอ้างอิง', optional: true },
    { key: 'remark', label: 'หมายเหตุ', optional: true },
    { key: 'taxable_amount', label: 'มูลค่าก่อน VAT', type: 'money', optional: true },
    { key: 'vat_amount', label: 'ภาษีมูลค่าเพิ่ม', type: 'money', optional: true },
    { key: 'net_amount', label: 'ยอดรวมทั้งสิ้น', type: 'money' },
    { key: 'wht_amount', label: 'ภาษีหัก ณ ที่จ่าย', type: 'money', optional: true },
    ...extra,
    { key: 'salesperson_code', label: 'พนักงานขาย', optional: true },
    { key: 'doc_status', label: 'สถานะ', get: (r) => docStatusText(r.doc_status) },
  ];
}
/** ช่องระบุเอกสารที่ซ้ำทุกบรรทัดในแบบ "หัวเอกสาร + รายการ" (ไม่มียอดเงินของหัวเอกสาร) */
export function docKeyCols(party: string | null): ExportCol[] {
  return [
    { key: 'branch_code', label: 'สาขา', optional: true }, { key: 'doc_no', label: 'เลขที่' }, { key: 'doc_date', label: 'วันที่', type: 'date' },
    ...(party ? [{ key: 'party_code', label: `รหัส${party}`, optional: true }, { key: 'party_name', label: `ชื่อ${party}`, optional: true }] : []),
    { key: 'your_ref', label: 'อ้างอิง', optional: true }, { key: 'doc_status', label: 'สถานะ', get: (r) => docStatusText(r.doc_status) },
  ];
}
/** บรรทัดรายการของเอกสาร (doc_line) — ชื่อช่องตรงกับที่ server ส่ง (list-export lines) */
export const DOC_LINE_COLS: ExportCol[] = [
  { key: 'line_no', label: 'ลำดับ', type: 'int' },
  { key: 'item_code', label: 'รหัสสินค้า/บริการ', optional: true },
  { key: 'description', label: 'รายละเอียด' },
  { key: 'account_no', label: 'เลขที่บัญชี', optional: true },
  { key: 'warehouse_code', label: 'คลัง', optional: true },
  { key: 'qty', label: 'จำนวน', type: 'qty', optional: true },
  { key: 'unit_code', label: 'หน่วย', optional: true },
  { key: 'unit_price', label: 'ราคาต่อหน่วย', type: 'qty', optional: true },
  { key: 'discount_text', label: 'ส่วนลด', optional: true },
  { key: 'discount_amount', label: 'ส่วนลด (บาท)', type: 'money', optional: true },
  { key: 'line_amount', label: 'จำนวนเงิน', type: 'money' },
  { key: 'department_code', label: 'แผนก', optional: true },
  { key: 'project_code', label: 'Job / โครงการ', optional: true },
];
/** ใบสำคัญ: ช่องระบุใบสำคัญ + บรรทัดเดบิต/เครดิต */
export const JOURNAL_KEY_COLS: ExportCol[] = [
  { key: 'branch_code', label: 'สาขา', optional: true }, { key: 'voucher_date', label: 'วันที่', type: 'date' }, { key: 'voucher_no', label: 'เลขที่ใบสำคัญ' },
  { key: 'book_code', label: 'สมุด' }, { key: 'description', label: 'คำอธิบาย' }, { key: 'doc_status', label: 'สถานะ', get: (r) => docStatusText(r.doc_status) },
];
export const JOURNAL_LINE_COLS: ExportCol[] = [
  { key: 'line_no', label: 'ลำดับ', type: 'int' }, { key: 'account_no', label: 'เลขที่บัญชี' }, { key: 'account_name', label: 'ชื่อบัญชี' },
  { key: 'description', label: 'คำอธิบายรายการ', optional: true }, { key: 'debit', label: 'เดบิต', type: 'money' }, { key: 'credit', label: 'เครดิต', type: 'money' },
  { key: 'department_code', label: 'แผนก', optional: true }, { key: 'project_code', label: 'Job / โครงการ', optional: true },
];
