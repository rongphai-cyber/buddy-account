import { describe, expect, it } from 'vitest';
import { autoBalanceFor, balancingAmount } from './journal.js';

// ตัวอย่างของเจ้าของ (03/12/2569): ค่าเช่า Dr 31,579.00 · ภาษีหัก ณ ที่จ่ายค้างจ่าย Cr 1,579.00 · เงินสด ยังว่าง → Cr 30,000.00
const OWNER = [
  { account_id: '5320-05', debit: '31579.00', credit: '' },
  { account_id: '2132-02', debit: '', credit: '1579.00' },
  { account_id: '1111-00', debit: '', credit: '' },
];

describe('ยอดที่ทำให้ดุล เติมให้เอง / F2 (เจ้าของ 03/12/2569)', () => {
  it("owner's example: the empty cash line gets Cr 30,000.00", () => {
    const r = autoBalanceFor(OWNER, 2)!;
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

  it('no fill when the other lines already balance, when the line has no account, or when the user typed an amount', () => {
    expect(balancingAmount([{ debit: '10', credit: '' }, { debit: '', credit: '10' }, { debit: '', credit: '' }], 2)).toBeNull();
    expect(autoBalanceFor([{ account_id: 'a', debit: '10', credit: '' }, { account_id: null, debit: '', credit: '' }], 1)).toBeNull();
    expect(autoBalanceFor([{ account_id: 'a', debit: '10', credit: '' }, { account_id: 'b', debit: '', credit: '3' }], 1)).toBeNull();
    expect(autoBalanceFor([{ account_id: 'a', debit: '10', credit: '' }, { account_id: 'b', debit: '0.00', credit: '' }], 1)!.amount.toFixed(2)).toBe('10.00');
  });
});
