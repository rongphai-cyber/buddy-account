import { describe, it, expect } from 'vitest';
import { mapPriorYearImport, priorYearAmount, priorYearAmounts, PRIOR_YEAR_IMPORT_COLUMNS, priorYearImportHeader } from './prior-year-import.js';

const H = PRIOR_YEAR_IMPORT_COLUMNS.map(priorYearImportHeader);
const row = (account: string, dept: string, ...amts: string[]) => [account, 'ชื่อ', 'หมวด', dept, ...amts];

describe('prior-year import (ยอดปีที่แล้ว — HANDOFF 247)', () => {
  it('reads accounts per department with Thai digits, commas and dashes', () => {
    expect(H[0]).toBe('เลขที่บัญชี *');
    const r = mapPriorYearImport([H,
      row('1111-01', '', '๑,๐๐๐.๕๐', '', '', '', '', ''),
      row('4110-01', '01', '-', '', '', '2,000', '', ''),
      row('4110-01', '02', '', '', '', '500', '', ''),
      ['', '', '', '', '', '', '', '', '', ''],
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.row, x.account, x.department, x.opening_debit, x.credit])).toEqual([
      [2, '1111-01', null, '1000.50', null], [3, '4110-01', '01', null, '2000'], [4, '4110-01', '02', null, '500']]);
  });

  it('flags bad numbers, negatives, both sides, duplicates and missing account per row', () => {
    const r = mapPriorYearImport([H,
      row('1111-01', '', 'abc', '', '', '', '', ''),
      row('1112-01', '', '-5', '', '', '', '', ''),
      row('1113-01', '', '10', '5', '', '', '', ''),
      row('', '', '10', '', '', '', '', ''),
      row('1114-01', '', '10', '', '', '', '', ''),
      row('1114-01', '', '20', '', '', '', '', ''),
    ]);
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4, 5, 7]);
    expect(r.errors[0]!.message).toMatch(/อ่านเป็นตัวเลขไม่ได้/);
    expect(r.errors[1]!.message).toMatch(/ติดลบ/);
    expect(r.errors[2]!.message).toMatch(/ด้านเดียว/);
    expect(r.errors[3]!.message).toMatch(/ไม่มีเลขที่บัญชี/);
    expect(r.errors[4]!.message).toMatch(/ซ้ำกับแถว 6/);
  });

  it('needs the header row', () => {
    expect(mapPriorYearImport([['a', 'b'], ['1', '2']]).errors[0]!.message).toMatch(/ไม่พบหัวตาราง/);
  });

  it('turns rows into opening + period amounts by account kind', () => {
    const base = { row: 2, account: 'x', department: null, opening_debit: null, opening_credit: null, debit: null, credit: null, closing_debit: null, closing_credit: null, periods: [] };
    // งบดุล: ยกมา + ทั้งปี (เก็บงวด 12) + ตรวจคงเหลือ
    expect(priorYearAmounts({ ...base, opening_debit: '1000', debit: '500', credit: '200', closing_debit: '1300' }, false))
      .toEqual({ opening: { debit: '1000.00', credit: '0.00' }, periods: [{ period_no: 12, debit: '500.00', credit: '200.00' }], debit: '500.00', credit: '200.00', closing: '1300.00', source: 'full' });
    expect(priorYearAmounts({ ...base, opening_debit: '1000', closing_debit: '999' }, false)).toEqual({ error: expect.stringMatching(/ไม่ตรงกับ ยกมา/) });
    // มีแต่คงเหลือสิ้นปี: งบดุล → ยกมา · รายได้ → งวด 12
    expect(priorYearAmounts({ ...base, closing_credit: '700' }, false)).toMatchObject({ opening: { debit: '0.00', credit: '700.00' }, periods: [], closing: '-700.00', source: 'closing' });
    expect(priorYearAmounts({ ...base, closing_credit: '700' }, true)).toMatchObject({ opening: { debit: '0.00', credit: '0.00' }, periods: [{ period_no: 12, debit: '0.00', credit: '700.00' }], source: 'closing' });
    // รายได้/ค่าใช้จ่ายไม่มียอดยกมา
    expect(priorYearAmounts({ ...base, opening_credit: '1' }, true)).toEqual({ error: expect.stringMatching(/ไม่มียอดยกมา/) });
    // ว่างทั้งแถว = ล้างยอดเดิมของบัญชีนี้
    expect(priorYearAmounts(base, false)).toMatchObject({ source: 'empty', periods: [], closing: '0.00' });
  });

  it('takes monthly movement from the period sheet and checks it against the year total', () => {
    const P = ['เลขที่บัญชี', 'แผนก', 'งวด', 'เดบิต', 'เครดิต'];
    const r = mapPriorYearImport([H, row('5100-01', '', '', '', '300', '', '', '')], [P, ['5100-01', '', '1', '100', ''], ['5100-01', '', '2', '200', ''], ['5200-01', '', '3', '50', ''], ['5200-01', '', '13', '1', ''], ['5200-01', '', '3', '9', '']]);
    expect(r.errors.map((e) => e.message)).toEqual([expect.stringMatching(/งวด "13"/), expect.stringMatching(/งวด 3 ซ้ำกับแถว 4/)]);
    expect(r.rows.map((x) => [x.account, x.periods.length])).toEqual([['5100-01', 2], ['5200-01', 1]]);
    expect(priorYearAmounts(r.rows[0]!, true)).toMatchObject({ periods: [{ period_no: 1, debit: '100.00' }, { period_no: 2, debit: '200.00' }], debit: '300.00' });
    expect(priorYearAmounts({ ...r.rows[0]!, debit: '301' }, true)).toEqual({ error: expect.stringMatching(/ไม่ตรงกับผลรวมแผ่น "รายงวด"/) });
  });

  it('reads amounts', () => {
    expect([priorYearAmount(''), priorYearAmount('-'), priorYearAmount('(1,200.50)'), priorYearAmount('x')]).toEqual([null, null, '-1200.50', undefined]);
  });
});
