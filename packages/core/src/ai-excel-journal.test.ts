import { describe, expect, it } from 'vitest';
import { EXCEL_JOURNAL_SCHEMA, excelJournalDraft, excelJournalPrompt, excelJournalRows, excelJournalSlice } from './ai-excel-journal.js';

const ACC = [{ account_no: '1111-00', name: 'เงินสด' }, { account_no: '5310-01', name: 'ค่าน้ำมันรถ' }, { account_no: '1135-00', name: 'ภาษีซื้อ' }];

describe('HANDOFF 336 ระยะ 2: AI ร่างใบสำคัญจาก Excel — โปรแกรมตรวจทุกใบ', () => {
  it('ส่งเฉพาะหัวตาราง + ช่วงแถว (เลขแถวตาม Excel) · ตัดช่องยาว · ไม่ส่งแถวว่าง', () => {
    const t = [['รายงานค่าใช้จ่าย'], ['วันที่', 'รายการ', 'จำนวนเงิน'], ['01/12/2569', 'เติมน้ำมัน|ปตท', '1,070.00'], ['', '', ''], ['02/12/2569', 'x'.repeat(200), '50']];
    const s = excelJournalSlice(t, 0, 2);
    expect(s.header).toBe('2| วันที่ | รายการ | จำนวนเงิน');
    expect(s.body).toEqual(['3| 01/12/2569 | เติมน้ำมัน/ปตท | 1,070.00']);
    expect(s).toMatchObject({ start: 2, end: 4, more: true, total: 5 });
    const s2 = excelJournalSlice(t, s.end, 2);
    expect(s2.body[0]!.length).toBeLessThan(110);
    expect(s2.more).toBe(false);
    const p = excelJournalPrompt({ file_name: 'a.xlsx', header: s.header, body: s.body, accounts: ACC, rules: [{ match: 'ปตท', account_no: '5310-01' }], today: '2026-12-16', instruction: 'จ่ายเงินสดทั้งหมด' });
    expect(p).toContain('5310-01 ค่าน้ำมันรถ');
    expect(p).toContain('ปตท → 5310-01');
    expect(p).toContain('คำสั่งเพิ่มเติมจากผู้ใช้: จ่ายเงินสดทั้งหมด');
    expect(EXCEL_JOURNAL_SCHEMA.required).toEqual(['vouchers', 'skipped', 'notes']);
  });
  it('ไม่เชื่อ AI: บัญชีนอกผัง · ยอดไม่ดุล · วันที่ผิด · แถวนอกช่วง = แจ้งปัญหา · แถวแบบฟอร์มตามระบบปี', () => {
    const r = excelJournalDraft({
      vouchers: [
        { rows: '3', date: '2026-12-01', ref: 'B1', description: 'ค่าน้ำมัน', note: '', lines: [{ account: '5310-01', description: 'น้ำมัน', debit: '1,000.00', credit: '' }, { account: '1135-00', description: 'VAT', debit: '70', credit: '0' }, { account: '1111-00', description: '', debit: '', credit: '1070' }] },
        { rows: '5', date: '2569-12-02', ref: '', description: 'ไม่รู้', note: 'เดาบัญชี', lines: [{ account: '9999', description: '', debit: '50', credit: '' }, { account: '1111-00', description: '', debit: '', credit: '40' }] },
        { rows: '99', date: '', ref: '', description: '', note: '', lines: [{ account: '1111-00', description: '', debit: 'abc', credit: '' }] },
      ],
      skipped: [{ rows: '4', reason: 'แถวว่าง' }], notes: 'ok',
    }, { book: 'JV', yearSystem: 'B', accounts: ACC, firstGroup: 7, prevDate: null, rowRange: [3, 6] });
    expect(r.vouchers.map((v) => v.group)).toEqual(['7', '8', '9']);
    expect(r.vouchers[0]).toMatchObject({ debit: '1070.00', credit: '1070.00', problems: [], date: '2026-12-01' });
    expect(r.vouchers[0]!.lines[0]).toMatchObject({ account: '5310-01', account_name: 'ค่าน้ำมันรถ', debit: '1000.00', credit: '' });
    expect(r.vouchers[1]!.date).toBe('2026-12-02');   // ปี พ.ศ. ในรูป ISO = แปลงเป็น ค.ศ.
    expect(r.vouchers[2]!.date).toBe('2026-12-02');   // ไม่มีวันที่ = ใช้วันที่ก่อนหน้า + เตือน
    expect(r.vouchers[1]!.problems.join(' ')).toMatch(/บัญชี 9999 ไม่มีในผัง.*เดบิต 50.00 ไม่เท่าเครดิต 40.00/);
    expect(r.vouchers[2]!.problems.join(' ')).toMatch(/ไม่มีวันที่ในแถวนี้.*นอกช่วง.*อ่านไม่ได้.*อย่างน้อย 2 บรรทัด/);
    expect(r.skipped).toEqual([{ rows: '4', reason: 'แถวว่าง' }]);
    expect(r.rows[0]).toEqual({ book: 'JV', group: '7', date: '01/12/2569', ref: 'B1', description: 'ค่าน้ำมัน', account: '5310-01', line_description: 'น้ำมัน', debit: '1000.00', credit: '' });
    expect(r.last_date).toBe('2026-12-02');
    // ผู้ใช้แก้บัญชีบนจอแล้วสร้างแถวใหม่
    const fixed = r.vouchers.slice(1, 2).map((v) => ({ ...v, lines: v.lines.map((l) => (l.account === '9999' ? { ...l, account: '5310-01' } : l)) }));
    expect(excelJournalRows(fixed, 'JV', 'C')[0]).toMatchObject({ account: '5310-01', date: '02/12/2026' });
    expect(excelJournalDraft(null, { book: 'JV', yearSystem: 'B', accounts: ACC, firstGroup: 1, rowRange: [1, 2] }).vouchers).toEqual([]);
  });
});
