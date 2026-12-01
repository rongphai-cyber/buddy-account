import { describe, expect, it } from 'vitest';
import { checkScheme, collectedShare, commissionRunPrefix, computeCommission, defaultScheme, findOverride, tierRate, type CommissionEntry, type CommissionScheme } from './commission.js';
import { d } from './money.js';

const e = (key: string, sales: string, x: Partial<CommissionEntry> = {}): CommissionEntry => ({ key, customer_id: 'C1', item_id: 'I1', item_category_code: 'G1', qty: '1', sales, cost: '0', ...x });
const scheme = (x: Partial<CommissionScheme>): CommissionScheme => ({ ...defaultScheme('0'), ...x });

describe('commission (HANDOFF 230)', () => {
  it('default = % of sales before VAT, collected basis', () => {
    const s = defaultScheme('2.5');
    expect(s).toMatchObject({ basis: 'C', measure: 'S', tier_mode: 'N' });
    const r = computeCommission(s, [e('a', '10000'), e('b', '333.33')]);
    expect(r.commission).toBe('258.33');
    expect(r.lines.map((l) => l.commission)).toEqual(['250.00', '8.33']);
    expect(r.accrued).toBe('258.33');
    expect(r.tier_rate).toBeNull();
  });

  it('gross profit and baht per unit', () => {
    const g = computeCommission(scheme({ measure: 'G', rate: '10' }), [e('a', '1000', { cost: '600' }), e('b', '-200', { cost: '-120' })]);
    expect(g.base_total).toBe('320.0000');
    expect(g.commission).toBe('32.00');
    const q = computeCommission(scheme({ measure: 'Q', rate: '5' }), [e('a', '999', { qty: '12' }), e('b', '0', { qty: '-2' })]);
    expect(q.commission).toBe('50.00');
  });

  it('tiers: whole amount at reached tier (W) vs marginal (M)', () => {
    const tiers = [{ from_value: '100000', rate: '1' }, { from_value: '200000', rate: '2' }];
    const w = computeCommission(scheme({ rate: '0', tier_mode: 'W', tiers }), [e('a', '150000')]);
    expect(w.commission).toBe('1500.00');
    expect(w.tier_label).toBe('ขั้นที่ 1');
    const w2 = computeCommission(scheme({ rate: '0', tier_mode: 'W', tiers }), [e('a', '150000'), e('b', '100000')]);
    expect(w2.commission).toBe('5000.00');
    const m = computeCommission(scheme({ rate: '0.5', tier_mode: 'M', tiers }), [e('a', '250000')]);
    // 100,000 × 0.5% + 100,000 × 1% + 50,000 × 2% = 500 + 1,000 + 1,000
    expect(m.commission).toBe('2500.00');
    expect(m.tier_label).toContain('ขั้นที่ 2');
    const below = computeCommission(scheme({ rate: '0.5', tier_mode: 'W', tiers }), [e('a', '50000')]);
    expect(below.commission).toBe('250.00');
  });

  it('tiers by % of target; missing target falls back to base rate with warning', () => {
    const s = scheme({ rate: '1', tier_mode: 'W', tier_unit: 'T', tiers: [{ from_value: '80', rate: '2' }, { from_value: '100', rate: '3' }] });
    expect(computeCommission(s, [e('a', '90000')], { target: '100000' }).commission).toBe('1800.00');
    expect(computeCommission(s, [e('a', '100000')], { target: '100000' }).commission).toBe('3000.00');
    const no = computeCommission(s, [e('a', '100000')]);
    expect(no.commission).toBe('1000.00');
    expect(no.warnings[0]).toMatch(/เป้าการขาย/);
    expect(tierRate(s, d(50000), d(100000)).rate.toString()).toBe('1');
  });

  it('overrides: most specific wins, still counted toward tier total', () => {
    const s = scheme({ rate: '2', overrides: [
      { customer_id: 'C9', rate: '4' }, { item_category_code: 'G2', rate: '1' }, { item_id: 'I3', rate: '0' }, { customer_id: 'C9', item_id: 'I3', rate: '7' },
    ] });
    expect(findOverride(s.overrides, { customer_id: 'C9', item_id: 'I3', item_category_code: 'G2' })?.source).toBe('ลูกค้า+สินค้า');
    expect(findOverride(s.overrides, { customer_id: 'C1', item_id: 'I3', item_category_code: 'G2' })?.source).toBe('สินค้า');
    expect(findOverride(s.overrides, { customer_id: 'C9', item_id: 'I4', item_category_code: 'G2' })?.source).toBe('หมวดสินค้า');
    expect(findOverride(s.overrides, { customer_id: 'C9', item_id: 'I4', item_category_code: 'G5' })?.source).toBe('ลูกค้า');
    const r = computeCommission(s, [e('a', '1000', { customer_id: 'C9', item_id: 'I3' }), e('b', '1000', { item_id: 'I3' }), e('c', '1000', { item_category_code: 'G2', item_id: 'I4' }), e('d', '1000', { item_id: 'I5' })]);
    expect(r.lines.map((l) => l.commission)).toEqual(['70.00', '0.00', '10.00', '20.00']);
    const t = computeCommission(scheme({ rate: '0', tier_mode: 'W', tiers: [{ from_value: '1500', rate: '5' }], overrides: [{ item_id: 'X', rate: '1' }] }), [e('a', '1000', { item_id: 'X' }), e('b', '1000')]);
    expect(t.lines.map((l) => l.commission)).toEqual(['10.00', '50.00']);
  });

  it('credit notes reduce the period; negative total carries forward', () => {
    const s = defaultScheme('5');
    const r = computeCommission(s, [e('a', '1000'), e('cn', '-3000')]);
    expect(r).toMatchObject({ commission: '-100.00', accrued: '0.00', carry_out: '-100.00' });
    const n = computeCommission(s, [e('a', '4000')], { carry_in: r.carry_out });
    expect(n).toMatchObject({ commission: '200.00', carry_in: '-100.00', accrued: '100.00', carry_out: '0.00' });
    expect(computeCommission(s, [], { carry_in: '-10' })).toMatchObject({ accrued: '0.00', carry_out: '-10.00' });
  });

  it('rounding: pool allocation sums exactly', () => {
    const r = computeCommission(defaultScheme('3'), [e('a', '0.17'), e('b', '0.17'), e('c', '0.17')]);
    expect(r.commission).toBe('0.02');
    expect(r.lines.reduce((t, l) => t.plus(d(l.commission)), d(0)).toFixed(2)).toBe('0.02');
  });

  it('checkScheme messages', () => {
    expect(checkScheme(defaultScheme('3'))).toEqual([]);
    expect(checkScheme(scheme({ rate: '101' }))[0]).toMatch(/100%/);
    expect(checkScheme(scheme({ tier_mode: 'W' }))[0]).toMatch(/อย่างน้อย 1 ขั้น/);
    expect(checkScheme(scheme({ tier_mode: 'W', tiers: [{ from_value: '200', rate: '1' }, { from_value: '100', rate: '2' }] }))[0]).toMatch(/น้อยไปมาก/);
    expect(checkScheme(scheme({ measure: 'Q', rate: '150', tier_mode: 'W', tiers: [{ from_value: '1', rate: '1' }] })).join()).toMatch(/บาทต่อหน่วยใช้ขั้นบันไดไม่ได้/);
    expect(checkScheme(scheme({ overrides: [{ rate: '1' }] }))[0]).toMatch(/อย่างน้อย 1 อย่าง/);
    expect(checkScheme(scheme({ overrides: [{ item_id: 'a', rate: '1' }, { item_id: 'a', rate: '2' }] }))[0]).toMatch(/ซ้ำ/);
  });

  it('collected share and run number', () => {
    expect(collectedShare('535', '1070').toString()).toBe('0.5');
    expect(collectedShare('2000', '1070').toString()).toBe('1');
    expect(collectedShare('10', '0').toString()).toBe('0');
    expect(commissionRunPrefix('2026-11-30', 'B')).toBe('CM6911');
    expect(commissionRunPrefix('2026-11-30', 'C')).toBe('CM2611');
  });
});
