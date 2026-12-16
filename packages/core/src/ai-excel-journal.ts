import { d } from './money.js';
import { formatDate, type YearSystem } from './date.js';
import type { AiJournalRow } from './ai-journal.js';

/**
 * ผู้ช่วยงานบัญชี — ลงบัญชีจากแฟ้ม Excel ใด ๆ (HANDOFF 336 ระยะ 2 · เจ้าของ 16/12/2569 "เริ่มระยะ 1 และ 2")
 * AI อ่านตารางที่ผู้ใช้แนบ (ทีละช่วงแถว) + ผังบัญชีที่ลงบัญชีได้ + แนวทางที่ผู้ใช้สอน → ร่างใบสำคัญ
 * โปรแกรมตรวจทุกใบก่อนแสดง: บัญชีต้องมีในผัง · เดบิต = เครดิต · วันที่ถูกต้อง — AI ไม่บันทึกอะไรเอง
 * ผู้ใช้ตรวจ/แก้บัญชีบนจอ แล้วส่งเข้าหน้านำเข้าใบสำคัญเดิม (ตรวจงวด/เลขซ้ำอีกชั้นก่อนบันทึก)
 */
export const EXCEL_JOURNAL_BATCH = 60;
export const EXCEL_JOURNAL_MAX_ROWS = 1500;
const CELL_MAX = 80;

export const EXCEL_JOURNAL_SYSTEM = `คุณเป็นนักบัญชีไทยผู้ช่วยในโปรแกรมบัญชี ได้รับตาราง Excel ที่ผู้ใช้แนบ (บางช่วงแถว) ผังบัญชีของกิจการ และแนวทางการลงบัญชีที่ผู้ใช้สอนไว้
หน้าที่: อ่านแต่ละรายการในตารางแล้วร่างใบสำคัญทั่วไปตามหลักบัญชีคู่
กติกา:
1. ใช้เฉพาะเลขที่บัญชีที่อยู่ในผังที่ให้มา ห้ามคิดเลขบัญชีขึ้นเอง ถ้าไม่แน่ใจให้เลือกบัญชีที่ใกล้เคียงที่สุดและบอกเหตุผลใน note ของใบนั้น
2. แต่ละใบสำคัญ เดบิตรวมต้องเท่ากับเครดิตรวม จำนวนเงินเป็นตัวเลขทศนิยม 2 ตำแหน่ง ไม่มีจุลภาค ไม่ติดลบ (ใส่ฝั่งเดบิตหรือเครดิตแทน)
3. วันที่เป็น YYYY-MM-DD แบบ ค.ศ. (ถ้าตารางเป็น พ.ศ. ให้ลบ 543) ถ้าแถวไม่มีวันที่ ใช้วันที่ของแถวก่อนหน้า หรือ "" ถ้าไม่รู้
4. แถวหัวตาราง แถวยอดรวม แถวว่าง หรือแถวที่ไม่ใช่รายการบัญชี ให้ใส่ใน skipped พร้อมเหตุผลสั้น ๆ
5. rows = เลขแถวในตารางที่ใช้สร้างใบนั้น (เช่น "12" หรือ "12-14") ใช้เลขแถวตามที่ให้มาเท่านั้น
6. แนวทางที่ผู้ใช้สอน (ชื่อ/คำ → บัญชี) ใช้ก่อนการเดาของคุณเสมอ
7. ภาษีซื้อ/ภาษีขาย/ภาษีหัก ณ ที่จ่าย: ถ้าตารางแยกยอดภาษีไว้ ให้ลงบัญชีภาษีตามผังแยกบรรทัด ถ้าไม่แยกไว้ อย่าคำนวณภาษีเอง
8. ตอบเป็นภาษาไทย คำอธิบายสั้น กระชับ`;

export const EXCEL_JOURNAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['vouchers', 'skipped', 'notes'],
  properties: {
    vouchers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['rows', 'date', 'ref', 'description', 'note', 'lines'], properties: {
      rows: { type: 'string' }, date: { type: 'string' }, ref: { type: 'string' }, description: { type: 'string' }, note: { type: 'string' },
      lines: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['account', 'description', 'debit', 'credit'], properties: {
        account: { type: 'string' }, description: { type: 'string' }, debit: { type: 'string' }, credit: { type: 'string' } } } },
    } } },
    skipped: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['rows', 'reason'], properties: { rows: { type: 'string' }, reason: { type: 'string' } } } },
    notes: { type: 'string' },
  },
} as const;

export interface ExcelJournalAccount { account_no: string; name: string }
export interface ExcelJournalRule { match: string; account_no: string }
const cell = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, CELL_MAX).replace(/\|/g, '/');

/** ช่วงแถวที่จะส่ง: หัวตาราง (แถวแรกที่มีข้อมูล 2 ช่องขึ้นไป) + แถว offset..offset+batch · เลขแถว = เลขแถวใน Excel */
export function excelJournalSlice(table: string[][], offset: number, batch = EXCEL_JOURNAL_BATCH) {
  const total = Math.min(table.length, EXCEL_JOURNAL_MAX_ROWS);
  const head = table.findIndex((r) => r.filter((c) => cell(c)).length >= 2);
  const start = Math.max(offset, head + 1, 0);
  const end = Math.min(total, start + batch);
  const width = Math.min(30, Math.max(0, ...table.slice(0, Math.max(end, 1)).map((r) => r.length)));
  const line = (r: string[], i: number) => `${i + 1}| ${Array.from({ length: width }, (_, k) => cell(r[k])).join(' | ')}`;
  const body: string[] = [];
  for (let i = start; i < end; i++) if (table[i]!.some((c) => cell(c))) body.push(line(table[i]!, i));
  return { header: head >= 0 ? line(table[head]!, head) : null, body, start, end, total, more: end < total, truncated: table.length > EXCEL_JOURNAL_MAX_ROWS };
}

export function excelJournalPrompt(o: { file_name: string; header: string | null; body: string[]; accounts: ExcelJournalAccount[]; rules: ExcelJournalRule[]; today: string; instruction?: string | null; prev?: string | null }) {
  return [
    `วันนี้: ${o.today}`,
    `ผังบัญชีที่ลงบัญชีได้ (เลขที่บัญชี ชื่อ):\n${o.accounts.map((a) => `${a.account_no} ${a.name}`).join('\n')}`,
    o.rules.length ? `แนวทางที่ผู้ใช้สอน (คำในชื่อ/รายการ → บัญชี):\n${o.rules.map((r) => `${r.match} → ${r.account_no}`).join('\n')}` : '',
    o.instruction ? `คำสั่งเพิ่มเติมจากผู้ใช้: ${o.instruction}` : '',
    o.prev ? `วันที่ของรายการก่อนหน้าช่วงนี้: ${o.prev}` : '',
    `ตารางจากแฟ้ม ${cell(o.file_name)} (คอลัมน์คั่นด้วย | เลขหน้าสุดคือเลขแถว):`,
    o.header ? `หัวตาราง: ${o.header}` : '',
    o.body.join('\n'),
  ].filter(Boolean).join('\n\n');
}

export interface ExcelJournalVoucher { rows: string; date: string; ref: string; description: string; note: string; lines: Array<{ account: string; description: string; debit: string; credit: string }> }
export interface ExcelJournalDraft {
  /** แถวของแบบฟอร์มนำเข้าใบสำคัญ (เลขที่กลุ่มต่อจาก firstGroup) */
  rows: AiJournalRow[];
  vouchers: Array<{ group: string; source_rows: string; date: string | null; ref: string; description: string; debit: string; credit: string; note: string | null; problems: string[];
    lines: Array<{ account: string; account_name: string | null; description: string; debit: string; credit: string }> }>;
  skipped: Array<{ rows: string; reason: string }>;
  notes: string;
  last_date: string | null;
}

const money = (s: string) => {
  const t = String(s ?? '').replace(/[,\s฿]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (!t) return d(0);
  return /^-?\d+(\.\d+)?$/.test(t) ? d(t).abs().toDecimalPlaces(2) : null;
};
const isoOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** คำตอบของ AI → ใบสำคัญที่ตรวจแล้ว (ไม่เชื่อ AI: บัญชีนอกผัง/ยอดไม่ดุล/วันที่ผิด = แจ้งปัญหา ให้ผู้ใช้แก้บนจอ) */
export function excelJournalDraft(parsed: unknown, o: { book: string; yearSystem: YearSystem; accounts: ExcelJournalAccount[]; firstGroup: number; prevDate?: string | null; rowRange: [number, number] }): ExcelJournalDraft {
  const p = (parsed ?? {}) as { vouchers?: ExcelJournalVoucher[]; skipped?: Array<{ rows: string; reason: string }>; notes?: string };
  const names = new Map(o.accounts.map((a) => [a.account_no.toUpperCase(), a]));
  const out: ExcelJournalDraft = { rows: [], vouchers: [], skipped: [], notes: cell(p.notes ?? '').slice(0, 300), last_date: o.prevDate ?? null };
  const inRange = (rows: string) => { const n = (rows.match(/\d+/g) ?? []).map(Number); return n.length > 0 && n.every((x) => x >= o.rowRange[0] && x <= o.rowRange[1]); };
  let g = o.firstGroup;
  for (const v of (p.vouchers ?? []).slice(0, 200)) {
    const problems: string[] = [];
    // AI ลืมลบ 543 (ปี พ.ศ. ในรูป YYYY-MM-DD) = แปลงให้
    const raw = String(v.date ?? '').trim();
    const iso = /^2[4-6]\d{2}-/.test(raw) ? `${Number(raw.slice(0, 4)) - 543}${raw.slice(4)}` : raw;
    const ok = isoOk(iso) && iso >= '1990-01-01' && iso <= '2200-12-31';
    const date = ok ? iso : out.last_date;
    if (!ok) problems.push(date ? 'ไม่มีวันที่ในแถวนี้ — ใช้วันที่ของรายการก่อนหน้า ตรวจอีกครั้ง' : 'ไม่มีวันที่ — ใส่วันที่ในแฟ้มก่อนนำเข้า');
    if (ok) out.last_date = iso;
    if (!inRange(String(v.rows ?? ''))) problems.push('อ้างเลขแถวนอกช่วงที่อ่าน — ตรวจกับแฟ้มต้นทาง');
    let dr = d(0), cr = d(0);
    const lines: ExcelJournalDraft['vouchers'][number]['lines'] = [];
    for (const l of (v.lines ?? []).slice(0, 40)) {
      const a = money(l.debit), c = money(l.credit);
      if (!a || !c) { problems.push(`ยอดเงินอ่านไม่ได้: ${cell(l.debit)} / ${cell(l.credit)}`); continue; }
      if (a.isZero() && c.isZero()) continue;
      const acc = cell(l.account).toUpperCase();
      const known = names.get(acc);
      if (!known) problems.push(`บัญชี ${acc || '(ว่าง)'} ไม่มีในผังที่ลงบัญชีได้ — เลือกบัญชีใหม่`);
      dr = dr.plus(a); cr = cr.plus(c);
      lines.push({ account: known?.account_no ?? acc, account_name: known?.name ?? null, description: cell(l.description), debit: a.isZero() ? '' : a.toFixed(2), credit: c.isZero() ? '' : c.toFixed(2) });
    }
    if (lines.length < 2) problems.push('ใบสำคัญต้องมีอย่างน้อย 2 บรรทัด (เดบิตและเครดิต)');
    if (!dr.eq(cr)) problems.push(`เดบิต ${dr.toFixed(2)} ไม่เท่าเครดิต ${cr.toFixed(2)} — แก้ยอดก่อนนำเข้า`);
    const group = String(g++);
    out.vouchers.push({ group, source_rows: cell(v.rows), date: date ?? null, ref: cell(v.ref).slice(0, 30), description: cell(v.description), debit: dr.toFixed(2), credit: cr.toFixed(2), note: cell(v.note) || null, problems, lines });
  }
  out.skipped = (p.skipped ?? []).slice(0, 200).map((s) => ({ rows: cell(s.rows), reason: cell(s.reason) }));
  out.rows = excelJournalRows(out.vouchers, o.book, o.yearSystem);
  return out;
}

/** ใบสำคัญบนจอ (ผู้ใช้แก้บัญชีแล้ว) → แถวแบบฟอร์มนำเข้าใบสำคัญ */
export function excelJournalRows(vouchers: Array<Pick<ExcelJournalDraft['vouchers'][number], 'group' | 'date' | 'ref' | 'description' | 'lines'>>, book: string, ys: YearSystem): AiJournalRow[] {
  const rows: AiJournalRow[] = [];
  for (const v of vouchers) for (const l of v.lines) rows.push({ book, group: v.group, date: v.date ? formatDate(v.date, ys) : '', ref: v.ref, description: v.description, account: l.account, line_description: l.description, debit: l.debit, credit: l.credit });
  return rows;
}
