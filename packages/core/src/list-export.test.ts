import { describe, expect, it } from 'vitest';
import { buildXlsxBytes } from './xlsx-write.js';
import { flattenMenu } from './menu.js';
import {
  DOC_LINE_COLS, EXPORT_CAP, EXPORT_LISTS, docHeadCols, docKeyCols, exportCell, exportFileName, exportHasLines, exportLineRows, exportMenuOf, exportRows, exportTooMany, exportWorkbook,
  periodRange, periodText, usedCols, type ExportCol,
} from './list-export.js';

const FY = [
  { code: '2568', start_date: '2025-01-01', end_date: '2025-12-31' },
  { code: '2569', start_date: '2026-01-01', end_date: '2026-12-31' },
];
const FY_JUL = [
  { code: '2569', start_date: '2025-07-01', end_date: '2026-06-30' },
  { code: '2570', start_date: '2026-07-01', end_date: '2027-06-30' },
];

describe('list export (HANDOFF 215) — ช่วงเวลา', () => {
  it('เดือนนี้ / เดือนที่แล้ว นับจากวันทำการ รวมเดือนที่ข้ามปีและ ก.พ. ปีอธิกสุรทิน', () => {
    expect(periodRange('this_month', { today: '2026-11-30' })).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodRange('last_month', { today: '2026-11-30' })).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(periodRange('last_month', { today: '2026-01-15' })).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(periodRange('this_month', { today: '2028-02-10' })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
  it('ปีนี้ / ปีที่แล้ว = ปีบัญชีของบริษัท (ไม่มีปีบัญชี = ปีปฏิทิน) · ปีบัญชีไม่ตรงปีปฏิทินก็ถูก', () => {
    expect(periodRange('this_year', { today: '2026-11-30', fiscalYears: FY })).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange('last_year', { today: '2026-11-30', fiscalYears: FY })).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(periodRange('this_year', { today: '2026-11-30', fiscalYears: FY_JUL })).toEqual({ from: '2026-07-01', to: '2027-06-30' });
    expect(periodRange('last_year', { today: '2026-11-30', fiscalYears: FY_JUL })).toEqual({ from: '2025-07-01', to: '2026-06-30' });
    expect(periodRange('this_year', { today: '2026-11-30' })).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange('last_year', { today: '2026-11-30' })).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });
  it('เลือกเดือน/เลือกปี รับปี ค.ศ. (หน้าจอแปลงจาก พ.ศ. ด้วย yearToCe) · ปีบัญชีที่สิ้นสุดในปีนั้น · ค่าผิด = null', () => {
    expect(periodRange('month', { today: '2026-11-30', month: 2, year: 2024 })).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(periodRange('month', { today: '2026-11-30', month: 13, year: 2026 })).toBeNull();
    expect(periodRange('month', { today: '2026-11-30', year: 2026 })).toBeNull();
    expect(periodRange('year', { today: '2026-11-30', year: 2026, fiscalYears: FY })).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange('year', { today: '2026-11-30', year: 2026, fiscalYears: FY_JUL })).toEqual({ from: '2025-07-01', to: '2026-06-30' });
    expect(periodRange('year', { today: '2026-11-30', year: 2030 })).toEqual({ from: '2030-01-01', to: '2030-12-31' });
    expect(periodRange('year', { today: '2026-11-30', year: 26 })).toBeNull();
  });
  it('กำหนดเอง: ว่างได้ทีละฝั่ง · ตั้งแต่หลังถึง = null · ทุกวันที่ = ไม่จำกัด', () => {
    expect(periodRange('custom', { today: '2026-11-30', from: '2026-03-01', to: '2026-03-31' })).toEqual({ from: '2026-03-01', to: '2026-03-31' });
    expect(periodRange('custom', { today: '2026-11-30', from: '', to: '2026-03-31' })).toEqual({ from: null, to: '2026-03-31' });
    expect(periodRange('custom', { today: '2026-11-30', from: '2026-04-01', to: '2026-03-31' })).toBeNull();
    expect(periodRange('all', { today: '2026-11-30' })).toEqual({ from: null, to: null });
  });
  it('ข้อความช่วงวันที่ตามระบบปีของบริษัท (พ.ศ./ค.ศ.)', () => {
    expect(periodText({ from: '2026-11-01', to: '2026-11-30' }, 'B')).toBe('01/11/2569 – 30/11/2569');
    expect(periodText({ from: '2026-11-01', to: '2026-11-30' }, 'C')).toBe('01/11/2026 – 30/11/2026');
    expect(periodText({ from: null, to: null })).toBe('ทุกวันที่');
    expect(periodText({ from: '2026-11-01', to: null })).toBe('ตั้งแต่ 01/11/2569');
  });
});

describe('list export — เซลล์และแถว', () => {
  it('เงินจากข้อความทศนิยมเป็นตัวเลขจริง ตรงทุกหลัก (ไม่ผ่าน float) · ลบ · คั่นหลัก · ข้อความที่ไม่ใช่ตัวเลขคงเป็นข้อความ', () => {
    expect(exportCell('1234.50', 'money')).toEqual({ v: null, dec: '1234.5', fmt: 'money' });
    expect(exportCell('12345678901234.57', 'money')).toEqual({ v: null, dec: '12345678901234.57', fmt: 'money' });
    expect(exportCell('-0.10', 'money')).toEqual({ v: null, dec: '-0.1', fmt: 'money' });
    expect(exportCell('1,000.00', 'money')).toEqual({ v: null, dec: '1000', fmt: 'money' });
    expect(exportCell('2.5000', 'qty')).toEqual({ v: null, dec: '2.5', fmt: 'qty' });
    expect(exportCell('abc', 'money')).toBe('abc');
    expect(exportCell(null, 'money')).toBeNull();
    expect(exportCell('', 'text')).toBeNull();
  });
  it('วันที่ตามระบบปีของบริษัท · จำนวนเต็ม · ข้อความ', () => {
    expect(exportCell('2026-11-30', 'date', 'B')).toBe('30/11/2569');
    expect(exportCell('2026-11-30T00:00:00.000Z', 'date', 'C')).toBe('30/11/2026');
    expect(exportCell('3', 'int')).toBe(3);
    expect(exportCell(true)).toBe('ใช่');
    expect(exportCell('IV6911-0001')).toBe('IV6911-0001');
  });
  it('หัวคอลัมน์ตัวหนา · ค่าจาก get · คอลัมน์ optional ที่ว่าง/ศูนย์ทุกแถวไม่ส่งออก', () => {
    const cols: ExportCol[] = [{ key: 'doc_no', label: 'เลขที่' }, { key: 'wht_amount', label: 'หัก ณ ที่จ่าย', type: 'money', optional: true }, { key: 'net_amount', label: 'ยอดรวม', type: 'money' }, { key: 's', label: 'สถานะ', get: (r) => (r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ') }];
    const rows = [{ doc_no: 'A1', wht_amount: '0.00', net_amount: '10.00', doc_status: 'N' }, { doc_no: 'A2', wht_amount: null, net_amount: '5.25', doc_status: 'C' }];
    const used = usedCols(cols, rows);
    expect(used.map((c) => c.key)).toEqual(['doc_no', 'net_amount', 's']);
    expect(exportRows(used, rows)).toEqual([
      [{ v: 'เลขที่', bold: true }, { v: 'ยอดรวม', bold: true }, { v: 'สถานะ', bold: true }],
      ['A1', { v: null, dec: '10', fmt: 'money' }, 'ปกติ'],
      ['A2', { v: null, dec: '5.25', fmt: 'money' }, 'ยกเลิก'],
    ]);
    expect(usedCols(cols, [{ wht_amount: '3.00' }]).map((c) => c.key)).toContain('wht_amount');
  });
  it('หัวเอกสาร + รายการ: 1 แถวต่อบรรทัด ช่องเอกสารซ้ำทุกบรรทัด · เอกสารไม่มีบรรทัด = 1 แถวช่องบรรทัดว่าง · ลำดับตามหัวเอกสาร', () => {
    const heads = [{ id: 'h1', doc_no: 'IV1' }, { id: 'h2', doc_no: 'IV2' }];
    const lines = [{ header_id: 'h1', line_no: 1, qty: '2', line_amount: '200.00' }, { header_id: 'h1', line_no: 2, qty: '1.5', line_amount: '15.75' }];
    const out = exportLineRows([{ key: 'doc_no', label: 'เลขที่' }], [{ key: 'line_no', label: 'ลำดับ', type: 'int' }, { key: 'qty', label: 'จำนวน', type: 'qty' }, { key: 'line_amount', label: 'จำนวนเงิน', type: 'money' }], heads, lines);
    expect(out).toEqual([
      [{ v: 'เลขที่', bold: true }, { v: 'ลำดับ', bold: true }, { v: 'จำนวน', bold: true }, { v: 'จำนวนเงิน', bold: true }],
      ['IV1', 1, { v: null, dec: '2', fmt: 'qty' }, { v: null, dec: '200', fmt: 'money' }],
      ['IV1', 2, { v: null, dec: '1.5', fmt: 'qty' }, { v: null, dec: '15.75', fmt: 'money' }],
      ['IV2', null, null, null],
    ]);
  });
  it('คอลัมน์มาตรฐานของเอกสาร: ลูกค้า/ผู้จำหน่าย · สถานะเป็นคำ · แบบรายการไม่มียอดเงินหัวเอกสาร', () => {
    const cols = docHeadCols('ลูกค้า', [{ key: 'outstanding', label: 'ค้างชำระ', type: 'money' }]);
    expect(cols.map((c) => c.label)).toEqual(expect.arrayContaining(['เลขที่', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'มูลค่าก่อน VAT', 'ภาษีมูลค่าเพิ่ม', 'ยอดรวมทั้งสิ้น', 'ค้างชำระ', 'สถานะ']));
    expect(cols.find((c) => c.key === 'doc_status')!.get!({ doc_status: 'C' })).toBe('ยกเลิก');
    expect(docHeadCols(null).some((c) => c.key === 'party_code')).toBe(false);
    expect(docKeyCols('ลูกค้า').some((c) => c.type === 'money')).toBe(false);
    expect(DOC_LINE_COLS.map((c) => c.key)).toEqual(expect.arrayContaining(['item_code', 'description', 'qty', 'unit_code', 'unit_price', 'discount_text', 'line_amount']));
  });
  it('แฟ้ม: เงินเขียนเป็น <v> ตัวเลขตรงตัว รูปแบบ #,##0.00 · แผ่นงาน 2 ชื่อ "เงื่อนไข" · ตรึงแถวบน', () => {
    const sheets = exportWorkbook({ title: 'ขายเงินเชื่อ', company: 'DEMO', rows: [[{ v: 'ยอด', bold: true }], [{ v: null, dec: '12345678901234.57', fmt: 'money' }]], conditions: [['ช่วงเวลา', '01/11/2569 – 30/11/2569']], count: '1 ใบ', exportedAt: '30/11/2569 10:00', exportedBy: 'admin' });
    expect(sheets.map((s) => s.name)).toEqual(['ขายเงินเชื่อ', 'เงื่อนไข']);
    expect(sheets[0]!.freeze).toBe(1);
    const xml = new TextDecoder().decode(buildXlsxBytes(sheets));
    expect(xml).toContain('<c r="A2" s="2"><v>12345678901234.57</v></c>');
    expect(xml).toContain('ช่วงเวลา');
    expect(new TextDecoder().decode(buildXlsxBytes([{ name: 'x', rows: [[{ v: null, dec: '2.5', fmt: 'qty' }, { v: null, dec: '1e5' }]] }]))).toMatch(/<c r="A1" s="4"><v>2\.5<\/v><\/c><\/row>/);
  });
  it('ชื่อแฟ้ม <รหัสบริษัท>_<หน้าจอ>_<ตั้งแต่>-<ถึง> ตามระบบปี · ไม่จำกัดวันที่', () => {
    expect(exportFileName('DEMO', 'ขายเงินเชื่อ', { from: '2026-11-01', to: '2026-11-30' }, 'B')).toBe('DEMO_ขายเงินเชื่อ_25691101-25691130');
    expect(exportFileName('DEMO', 'ขายเงินเชื่อ', { from: '2026-11-01', to: '2026-11-30' }, 'C')).toBe('DEMO_ขายเงินเชื่อ_20261101-20261130');
    expect(exportFileName('DEMO', 'รายละเอียดลูกค้า', null)).toBe('DEMO_รายละเอียดลูกค้า_ทุกวันที่');
    expect(exportFileName('DE/MO', 'ใบเพิ่มหนี้ (ลูกหนี้)', { from: null, to: '2026-11-30' })).toBe('DE_MO_ใบเพิ่มหนี้_(ลูกหนี้)_-25691130');
  });
});

describe('list export — รายการที่ส่งออกได้', () => {
  it('ทุกรายการผูกเมนูที่มีจริง · เอกสารขาย/ซื้อ/การเงิน/ธนาคาร/สมุดรายวัน/ข้อมูลหลัก/ทะเบียนอยู่ครบ', () => {
    const codes = new Set(flattenMenu().map((m) => m.code));
    for (const [api, l] of Object.entries(EXPORT_LISTS)) {
      expect([api, codes.has(l.menu)]).toEqual([api, true]);
      for (const m of Object.values(l.menuBy?.map ?? {})) expect([api, m, codes.has(m)]).toEqual([api, m, true]);
    }
    for (const p of ['/api/v1/sales-invoices', '/api/v1/cash-sales', '/api/v1/purchase-invoices', '/api/v1/ar-receipts', '/api/v1/ap-payments', '/api/v1/ar-bills', '/api/v1/bank-deposits', '/api/v1/gl/journals',
      '/api/v1/petty-payments', '/api/v1/stock-issues', '/api/v1/customers', '/api/v1/suppliers', '/api/v1/items', '/api/v1/gl/accounts', '/api/v1/pay/employees', '/api/v1/fa/assets', '/api/v1/vat/S', '/api/v1/wht', '/api/v1/cheques'])
      expect([p, !!EXPORT_LISTS[p]]).toEqual([p, true]);
    expect(exportMenuOf('/api/v1/sales-invoices')).toBe('SA.IV');
    expect(exportMenuOf('/api/v1/cheques', { direction: 'P' })).toBe('FI.BK.CP');
    expect(exportMenuOf('/api/v1/cheques', {})).toBeNull();
    expect(exportMenuOf('/api/v1/backup')).toBeNull();
    expect(exportHasLines(EXPORT_LISTS['/api/v1/sales-invoices'])).toBe(true);
    expect(exportHasLines(EXPORT_LISTS['/api/v1/gl/journals'])).toBe(true);
    expect(exportHasLines(EXPORT_LISTS['/api/v1/ar-bills'])).toBe(false);
    expect(exportHasLines(EXPORT_LISTS['/api/v1/customers'])).toBe(false);
  });
  it('ข้อความเกินจำนวนบอกวิธีแก้', () => {
    expect(EXPORT_CAP).toBe(50000);
    expect(exportTooMany(50001)).toMatch(/50,001.*50,000.*ช่วงเวลาให้สั้นลง/);
  });
});
