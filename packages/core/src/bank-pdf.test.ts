import { describe, expect, it } from 'vitest';
import { mapStatementRows, pdfItemsToRows, prepareStatement, type PdfTextItem } from './index.js';

/** สร้างชิ้นตัวอักษรแบบใบแจ้งยอดทั่วไป: วันที่ | รายการ | ถอน | ฝาก | คงเหลือ | ช่องทาง (ตัวเลขชิดขวา) */
const COLS = { date: 40, desc: 110, wd: 330, dep: 420, bal: 510, ch: 540 };
const H = 9;
function t(page: number, y: number, x: number, str: string, right = false): PdfTextItem {
  const w = str.length * 4.4;
  return { page, y, x: right ? x - w : x, w, h: H, str };
}
function head(page: number, y: number): PdfTextItem[] {
  return [t(page, y, COLS.date, 'วันที่'), t(page, y, COLS.desc, 'รายการ'), t(page, y, COLS.wd - 30, 'ถอนเงิน'), t(page, y, COLS.dep - 30, 'ฝากเงิน'), t(page, y, COLS.bal - 40, 'ยอดคงเหลือ'), t(page, y, COLS.ch, 'ช่องทาง'),
    t(page, y + 11, COLS.date, 'Date'), t(page, y + 11, COLS.desc, 'Description'), t(page, y + 11, COLS.wd - 40, 'Withdrawal'), t(page, y + 11, COLS.dep - 35, 'Deposit'), t(page, y + 11, COLS.bal - 35, 'Balance'), t(page, y + 11, COLS.ch, 'Channel')];
}
function line(page: number, y: number, date: string, desc: string, wd: string, dep: string, bal: string, ch = 'NEXT'): PdfTextItem[] {
  return [t(page, y, COLS.date, date), t(page, y, COLS.desc, desc), ...(wd ? [t(page, y, COLS.wd, wd, true)] : []), ...(dep ? [t(page, y, COLS.dep, dep, true)] : []), t(page, y, COLS.bal, bal, true), t(page, y, COLS.ch, ch)];
}

describe('pdfItemsToRows — Bank statement PDF → ตาราง', () => {
  const items: PdfTextItem[] = [
    t(1, 20, 40, 'ธนาคารตัวอย่าง จำกัด (มหาชน)'), t(1, 32, 40, 'เลขที่บัญชี 123-4-56789-0'),
    ...head(1, 60),
    t(1, 86, COLS.desc, 'ยอดยกมา'), t(1, 86, COLS.bal, '10,000.00', true),
    ...line(1, 100, '01/12/2569', 'รับโอนเงิน', '', '1,500.00', '11,500.00'),
    t(1, 111, COLS.desc, 'จาก นาย ก ข'),            // รายละเอียดบรรทัดที่สอง
    ...line(1, 125, '02/12/2569', 'ค่าธรรมเนียม', '25.00', '', '11,475.00', 'AUTO'),
    t(1, 300, 260, 'หน้า 1/2'),                       // ท้ายหน้า
    t(2, 20, 40, 'ธนาคารตัวอย่าง จำกัด (มหาชน)'),
    ...head(2, 60),
    ...line(2, 86, '03/12/2569', 'ถอนเงินสด', '475.00', '', '11,000.00', 'ATM'),
    t(2, 110, COLS.desc, 'รวม'), t(2, 110, COLS.wd, '500.00', true), t(2, 110, COLS.dep, '1,500.00', true),
  ];

  it('finds the header, aligns columns by position, joins wrapped descriptions, drops page furniture', () => {
    const r = pdfItemsToRows(items);
    expect(r.header_found).toBe(true);
    expect(r.dated_rows).toBe(3);
    expect(r.rows[0]).toEqual(['วันที่ Date', 'รายการ Description', 'ถอนเงิน Withdrawal', 'ฝากเงิน Deposit', 'ยอดคงเหลือ Balance', 'ช่องทาง Channel']);
    expect(r.rows[1]).toEqual(['', 'ยอดยกมา', '', '', '10,000.00', '']);
    expect(r.rows[2]).toEqual(['01/12/2569', 'รับโอนเงิน จาก นาย ก ข', '', '1,500.00', '11,500.00', 'NEXT']);
    expect(r.rows[3]).toEqual(['02/12/2569', 'ค่าธรรมเนียม', '25.00', '', '11,475.00', 'AUTO']);
    expect(r.rows[4]).toEqual(['03/12/2569', 'ถอนเงินสด', '475.00', '', '11,000.00', 'ATM']);
    expect(r.rows[5]?.[1]).toBe('รวม');
    expect(r.rows).toHaveLength(6);
  });

  it('feeds the normal statement reader: opening balance, every balance continuous, totals skipped', () => {
    const { rows } = pdfItemsToRows(items);
    const parsed = mapStatementRows(rows, { header_row: 0, first_row: 1, date: 0, time: null, description: [1], amount_mode: 'split', withdrawal: 2, deposit: 3, amount: null, drcr: null,
      sign_positive: 'D', balance: 4, reference: null, counterparty: null, date_order: 'dmy', year: 'auto' });
    expect(parsed.errors).toEqual([]);
    expect(parsed.opening).toBe('10000.00');
    expect(parsed.rows.map((x) => [x.date, x.withdrawal, x.deposit])).toEqual([['2026-12-01', '0.00', '1500.00'], ['2026-12-02', '25.00', '0.00'], ['2026-12-03', '475.00', '0.00']]);
    expect(prepareStatement(parsed).balance_errors).toBe(0);
  });

  it('scanned PDF (no text) → nothing to read; no header → raw cells for manual mapping', () => {
    expect(pdfItemsToRows([])).toMatchObject({ rows: [], header_found: false, text_items: 0 });
    const r = pdfItemsToRows([t(1, 10, 40, '01/12/2569'), t(1, 10, 200, '100.00', true), t(1, 22, 40, 'หมายเหตุ')]);
    expect(r.header_found).toBe(false);
    expect(r.rows).toEqual([['01/12/2569', '100.00']]);
  });
  it('control characters from odd PDF fonts are dropped (the database refuses \\u0000)', () => {
    const r = pdfItemsToRows([t(1, 10, 40, '01/12/2569'), t(1, 10, 110, 'ค่า\u0000บริการ\u0007'), t(1, 10, 200, '100.00', true)]);
    expect(r.rows).toEqual([['01/12/2569', 'ค่าบริการ', '100.00']]);
  });
});
