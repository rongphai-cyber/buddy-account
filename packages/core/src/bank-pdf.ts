/**
 * Bank statement แบบ PDF → ตาราง (เจ้าของ 15/12/2569 "นำเข้าเป็น PDF แล้วโปรแกรมอ่านและทำ bank statement เองได้หรือไม่")
 * ใช้กับ PDF ที่ดาวน์โหลดจากเว็บ/แอปธนาคาร (มีตัวอักษรในแฟ้ม) — อ่านในเครื่องผู้ใช้ ไม่ส่งข้อมูลออก ไม่มีค่าใช้จ่าย
 * PDF ที่เป็นภาพสแกนไม่มีตัวอักษร → ตารางว่าง (หน้าจอบอกให้ขอแฟ้ม PDF/Excel จากธนาคาร)
 *
 * วิธีอ่าน: ตัวอักษรแต่ละชิ้น (ตำแหน่ง x,y บนหน้า) → บรรทัด (y ใกล้กัน) → ช่อง (ชิ้นที่ติดกัน)
 * → หาแถวหัวตาราง (มีคำว่า วันที่/Date และ คงเหลือ/Balance) ใช้ตำแหน่งหัวคอลัมน์แบ่งคอลัมน์ทุกหน้า
 * → บรรทัดที่ขึ้นต้นด้วยวันที่ = รายการใหม่ · บรรทัดถัดมาที่ไม่มีวันที่และไม่มีตัวเลขเงิน = รายละเอียดต่อของรายการก่อนหน้า
 * ผลที่ได้เข้าหน้าตรวจแฟ้มแบบเดียวกับ Excel (จับคู่คอลัมน์ · ตรวจยอดคงเหลือทีละแถว) — อ่านผิดจะเห็นจากยอดคงเหลือไม่ต่อเนื่อง
 */
import { parseStatementDate } from './bank-statement.js';

/** ตัวอักษร 1 ชิ้นจาก PDF — x,y = มุมซ้ายของชิ้น (y นับจากขอบบนของหน้า ลงล่างเพิ่มขึ้น) · w กว้าง · h สูง (ขนาดตัวอักษร) */
export interface PdfTextItem { str: string; x: number; y: number; w: number; h: number; page: number }
export interface PdfTableResult {
  /** แถวแรก = หัวตาราง (ถ้าพบ) ตามด้วยรายการ */
  rows: string[][];
  header_found: boolean;
  /** จำนวนชิ้นตัวอักษรทั้งแฟ้ม — 0 หรือน้อยมาก = PDF ภาพสแกน */
  text_items: number;
  /** จำนวนแถวที่ขึ้นต้นด้วยวันที่ */
  dated_rows: number;
}

type Cell = { text: string; x0: number; x1: number };
type Line = { y: number; h: number; page: number; cells: Cell[] };

const HEAD_DATE = /(วันที่|วัน\s*\/\s*เดือน|date)/i;
const HEAD_BAL = /(คงเหลือ|balance)/i;
const HEAD_ANY = /(วันที่|date|รายการ|description|details?|particular|ถอน|withdraw|debit|ฝาก|deposit|credit|คงเหลือ|balance|เวลา|time|ช่องทาง|channel|สาขา|branch|เช็ค|cheque|check|อ้างอิง|ref)/i;
const MONEY = /^[-+(]?\s*[\d,]+\.\d{2}\s*\)?\s*(cr|dr|[+-])?$/i;

const isMoney = (s: string) => MONEY.test(s.trim());
const isDate = (s: string) => !!s.trim() && /\d/.test(s) && parseStatementDate(s.trim(), 'dmy', 'auto') !== null;

/** ชิ้นตัวอักษร → บรรทัด → ช่อง */
function linesOf(items: PdfTextItem[]): Line[] {
  const out: Line[] = [];
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b);
  for (const p of pages) {
    const its = items.filter((i) => i.page === p && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    const groups: PdfTextItem[][] = [];
    for (const it of its) {
      const g = groups[groups.length - 1];
      const gy = g ? g.reduce((t, x) => t + x.y, 0) / g.length : 0;
      const gh = g ? Math.min(...g.map((x) => x.h || 8)) : 8;
      if (g && Math.abs(it.y - gy) <= Math.max(2, 0.45 * Math.min(gh, it.h || gh))) g.push(it);
      else groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const h = Math.max(...g.map((x) => x.h || 8));
      const cells: Cell[] = [];
      for (const it of g) {
        const c = cells[cells.length - 1];
        const gap = c ? it.x - c.x1 : Infinity;
        const fh = it.h || h;
        if (c && gap <= Math.max(1.5, 0.35 * fh)) {
          c.text += gap > 0.15 * fh && !c.text.endsWith(' ') && !it.str.startsWith(' ') ? ` ${it.str}` : it.str;
          c.x1 = Math.max(c.x1, it.x + it.w);
        } else cells.push({ text: it.str, x0: it.x, x1: it.x + it.w });
      }
      for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
      out.push({ y: g.reduce((t, x) => t + x.y, 0) / g.length, h, page: p, cells: cells.filter((c) => c.text) });
    }
  }
  return out;
}

const lineText = (l: Line) => l.cells.map((c) => c.text).join(' ');
const isHeader = (l: Line) => l.cells.length >= 3 && HEAD_DATE.test(lineText(l)) && HEAD_BAL.test(lineText(l)) && !l.cells.some((c) => isDate(c.text) || isMoney(c.text));
/** บรรทัดหัวตารางบรรทัดที่สอง (เช่น หัวภาษาอังกฤษใต้หัวภาษาไทย) / หัวที่พิมพ์ซ้ำทุกหน้า */
const isHeaderLike = (l: Line) => HEAD_ANY.test(lineText(l)) && !l.cells.some((c) => isDate(c.text) || isMoney(c.text));

/** ช่องในบรรทัด → คอลัมน์ตามตำแหน่งหัวตาราง (ตัวเลขเงินชิดขวา ใช้ขอบขวา · ข้อความใช้กึ่งกลาง) */
function assign(cells: Cell[], bounds: number[], n: number): string[] {
  const row: string[] = Array.from({ length: n }, () => '');
  for (const c of cells) {
    const x = isMoney(c.text) ? c.x1 - 0.5 : (c.x0 + c.x1) / 2;
    let k = 0;
    while (k < bounds.length && x > bounds[k]!) k++;
    row[k] = row[k] ? `${row[k]} ${c.text}` : c.text;
  }
  return row;
}

export function pdfItemsToRows(raw: PdfTextItem[]): PdfTableResult {
  // PDF บางแฟ้มมีอักษรควบคุม (เช่น \u0000 จากฟอนต์ที่ฝังไม่ครบ) — ฐานข้อมูลรับไม่ได้ ตัดทิ้งก่อน
  const items = raw.map((i) => ({ ...i, str: i.str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') }));
  const text_items = items.filter((i) => i.str.trim()).length;
  const lines = linesOf(items);
  const hi = lines.findIndex(isHeader);
  if (hi < 0) {
    // ไม่พบหัวตาราง: ส่งช่องตามที่อ่านได้ (ผู้ใช้จับคู่คอลัมน์เอง — คอลัมน์อาจเหลื่อมกันเมื่อบางช่องว่าง)
    const rows = lines.filter((l) => l.cells.length >= 2).map((l) => l.cells.map((c) => c.text));
    return { rows, header_found: false, text_items, dated_rows: rows.filter((r) => isDate(r[0] ?? '')).length };
  }
  let head = lines[hi]!;
  // หัวสองบรรทัด (ไทย/อังกฤษ): รวมข้อความบรรทัดล่างเข้าคอลัมน์ของบรรทัดบน
  const headText = head.cells.map((c) => ({ ...c }));
  const next = lines[hi + 1];
  if (next && next.page === head.page && next.y - head.y <= 2.2 * head.h && isHeaderLike(next)) {
    for (const c of next.cells) {
      const mid = (c.x0 + c.x1) / 2;
      const t = headText.find((h) => mid >= h.x0 - 4 && mid <= h.x1 + 4);
      if (t) t.text = `${t.text} ${c.text}`;
    }
  }
  const cols = headText.sort((a, b) => a.x0 - b.x0);
  const bounds = cols.slice(1).map((c, i) => (cols[i]!.x1 + c.x0) / 2);
  const n = cols.length;
  const dateCol = Math.max(0, cols.findIndex((c) => HEAD_DATE.test(c.text)));
  const rows: string[][] = [cols.map((c) => c.text)];
  let prev: { row: string[]; line: Line } | null = null;
  let dated = 0;
  for (let i = hi + 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (isHeader(l) || (prev === null && isHeaderLike(l)) || (isHeaderLike(l) && l.cells.length >= 3)) { prev = null; continue; }
    const row = assign(l.cells, bounds, n);
    const hasDate = isDate(row[dateCol] ?? '');
    const hasMoney = l.cells.some((c) => isMoney(c.text));
    if (hasDate) { rows.push(row); prev = { row, line: l }; dated++; continue; }
    // รายละเอียดต่อบรรทัดถัดไป (ไม่มีวันที่ ไม่มีเงิน อยู่ชิดรายการก่อนหน้า)
    if (prev && !hasMoney && l.page === prev.line.page && l.y - prev.line.y <= 2.4 * Math.max(prev.line.h, l.h)) {
      row.forEach((t, k) => { if (t) prev!.row[k] = prev!.row[k] ? `${prev!.row[k]} ${t}` : t; });
      prev = { row: prev.row, line: l };
      continue;
    }
    // ยอดยกมา/ยอดรวม/ยอดยกไป (ไม่มีวันที่แต่มีเงิน) — ส่งต่อให้ตัวอ่านใบแจ้งยอดตัดสิน (ยกมา = ยอดเริ่ม · รวม = ข้าม)
    if (hasMoney) { rows.push(row); prev = null; continue; }
    prev = null;   // ท้ายหน้า/หมายเหตุ
  }
  return { rows, header_found: true, text_items, dated_rows: dated };
}

/** แถว → ข้อความ CSV (ใช้ส่งออกตรวจ) */
export function rowsToCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}
