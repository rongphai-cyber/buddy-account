import { describe, expect, it } from 'vitest';
import { d } from './money.js';
import { reconcileTaxItems, taxDueDate, taxFilingState } from './tax-filing.js';

describe('tax filing due dates', () => {
  it('ภ.พ.30 due on the 15th (office) / 23rd (internet) of the next month', () => {
    expect(taxDueDate('PP30', '2026-01', 'O')).toBe('2026-02-16');   // 15 ก.พ. 2026 = วันอาทิตย์ → จันทร์ 16
    expect(taxDueDate('PP30', '2026-01', 'I')).toBe('2026-02-23');
  });
  it('withholding forms due on the 7th / 15th; December rolls into January next year', () => {
    expect(taxDueDate('PND3', '2026-12', 'O')).toBe('2027-01-07');
    expect(taxDueDate('PND53', '2026-12', 'I')).toBe('2027-01-15');
    expect(taxDueDate('PND1', '2026-02', 'O')).toBe('2026-03-09');   // 7 มี.ค. 2026 = เสาร์ → จันทร์ 9
  });
  it('rejects a bad month', () => {
    expect(() => taxDueDate('PP30', '2026-13')).toThrow();
  });
});

describe('tax filing state', () => {
  const base = { due: '2026-02-23', month: '2026-01', required: true, filed: false };
  it('filed beats everything', () => expect(taxFilingState({ ...base, filed: true, today: '2026-03-30' })).toBe('filed'));
  it('nothing to file', () => expect(taxFilingState({ ...base, required: false, today: '2026-03-30' })).toBe('none'));
  it('overdue', () => expect(taxFilingState({ ...base, today: '2026-02-24' })).toBe('late'));
  it('due within 7 days', () => expect(taxFilingState({ ...base, today: '2026-02-17' })).toBe('soon'));
  it('month not over yet', () => expect(taxFilingState({ ...base, today: '2026-01-20' })).toBe('open'));
  it('due later', () => expect(taxFilingState({ ...base, today: '2026-02-03' })).toBe('open'));
});

describe('reconcile register vs ledger', () => {
  it('explains every baht of the difference', () => {
    const reg = [
      { key: 'A', amount: '70.00', doc_no: 'IV1' },          // ตรงกัน
      { key: 'B', amount: '35.00', doc_no: 'IV2' },          // บัญชี 30 → ยอดต่าง
      { key: 'C', amount: '14.00', doc_no: 'RR1' },          // ลงบัญชีเดือนอื่น
      { key: 'D', amount: '7.00', doc_no: 'RR2' },           // ไม่ได้ลงบัญชี
      { key: 'E', amount: '50.00', nonclaim: '20.00', doc_no: 'RR3' },   // ย้ายเป็นขอคืนไม่ได้
    ];
    const gl = [
      { key: 'A', amount: '70.00' }, { key: 'B', amount: '30.00' }, { key: 'E', amount: '70.00' },
      { key: 'F', amount: '21.00', doc_no: 'JV1' },          // ยื่นงวดอื่น
      { key: 'G', amount: '3.00', doc_no: 'JV2' },           // ไม่มีในแฟ้มภาษี
    ];
    const r = reconcileTaxItems(reg, gl, { gl: new Map([['C', ['2026-02']]]), register: new Map([['F', ['2025-12']]]) });
    expect(r.register).toBe('176.00');
    expect(r.gl).toBe('194.00');
    expect(r.diff).toBe('-18.00');
    expect(Object.fromEntries(r.lines.map((l) => [l.key, l.reason]))).toEqual({ B: 'AMOUNT', C: 'GL_OTHER_MONTH', D: 'NOT_POSTED', E: 'NONCLAIM', F: 'REG_OTHER_MONTH', G: 'NO_REGISTER' });
    expect(r.lines.reduce((s, l) => s.plus(d(l.diff)), d(0)).toFixed(2)).toBe(r.diff);
    expect(r.lines.find((l) => l.key === 'C')!.months).toEqual(['2026-02']);
  });
  it('sums several lines of the same document before comparing', () => {
    const r = reconcileTaxItems([{ key: 'A', amount: '10' }, { key: 'A', amount: '5' }], [{ key: 'A', amount: '15' }]);
    expect(r.lines).toEqual([]);
    expect(r.diff).toBe('0.00');
  });
});
