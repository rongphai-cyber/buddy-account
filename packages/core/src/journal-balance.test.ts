import { describe, expect, it } from 'vitest';
import { balancingAmount, normalizeDrCr } from './journal.js';

// ตัวอย่างของเจ้าของ (03/12/2569): ค่าเช่า Dr 31,579.00 · ภาษีหัก ณ ที่จ่ายค้างจ่าย Cr 1,579.00 · เงินสด ยังว่าง → F2 = Cr 30,000.00
const OWNER = [
  { account_id: '5320-05', debit: '31579.00', credit: '' },
  { account_id: '2132-02', debit: '', credit: '1579.00' },
  { account_id: '1111-00', debit: '', credit: '' },
];

describe('ยอดที่ทำให้ดุล กด F2 (เจ้าของ 03/12/2569 · ไม่เติมให้เอง 04/12/2569)', () => {
  it("owner's example: F2 on the empty cash line gives Cr 30,000.00", () => {
    const r = balancingAmount(OWNER, 2)!;
    expect(r.side).toBe('credit');
    expect(r.amount.toFixed(2)).toBe('30000.00');
  });

  it('debit side when credits exceed; decimals exact (no float drift)', () => {
    const r = balancingAmount([{ debit: '', credit: '0.10' }, { debit: '', credit: '0.20' }, { debit: '', credit: '' }], 2)!;
    expect([r.side, r.amount.toFixed(2)]).toEqual(['debit', '0.30']);
  });

  it('F2 ignores the line’s own amounts (replace, not add)', () => {
    const ls = [{ debit: '100.00', credit: '' }, { debit: '', credit: '40.00' }, { debit: '999.00', credit: '' }];
    const r = balancingAmount(ls, 2)!;
    expect([r.side, r.amount.toFixed(2)]).toEqual(['credit', '60.00']);
    expect(balancingAmount(ls, 1)!.amount.toFixed(2)).toBe('1099.00');
  });

  it('nothing to fill when the other lines already balance', () => {
    expect(balancingAmount([{ debit: '10', credit: '' }, { debit: '', credit: '10' }, { debit: '', credit: '' }], 2)).toBeNull();
  });
});

describe('คีย์ผิดฝั่ง ใส่เครื่องหมายลบ → ย้ายไปอีกฝั่ง (เจ้าของ 04/12/2569)', () => {
  it("owner's example: credit -36,000 becomes debit 36,000", () => {
    expect(normalizeDrCr({ key: 2, debit: '', credit: '-36000.00' })).toEqual({ key: 2, debit: '36000.00', credit: '' });
  });

  it('debit -0.30 becomes credit 0.30 (exact decimals)', () => {
    expect(normalizeDrCr({ debit: '-0.30', credit: '' })).toEqual({ debit: '', credit: '0.30' });
  });

  it('positive or empty lines come back unchanged (same object)', () => {
    const a = { debit: '100.00', credit: '' }, b = { debit: '', credit: '' };
    expect(normalizeDrCr(a)).toBe(a);
    expect(normalizeDrCr(b)).toBe(b);
  });
});
