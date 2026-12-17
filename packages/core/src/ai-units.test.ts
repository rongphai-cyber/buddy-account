import { describe, expect, it } from 'vitest';
import { aiModelFactor, aiTopupMonth, aiTopupValidTo, aiUnits } from './ai-units.js';

describe('HANDOFF 340: AI units', () => {
  it('units = task x model, failed calls count 0', () => {
    expect(aiUnits('BILL', 'claude-haiku-5-5', 'OK')).toBe('1');
    expect(aiUnits('BILL', 'claude-sonnet-5-5', 'OK')).toBe('20');
    expect(aiUnits('BILL', 'claude-opus-5-5', 'OK')).toBe('40');
    expect(aiUnits('BILL', 'claude-opus-4-8', 'OK')).toBe('40'); // fallback model
    expect(aiUnits('SUGGEST', 'claude-haiku-5-5', 'OK')).toBe('0');
    expect(aiUnits('HELP', 'claude-haiku-5-5', 'OK')).toBe('0');
    expect(aiUnits('ASK', 'claude-haiku-5-5', 'OK')).toBe('0.2');
    expect(aiUnits('EXCEL', 'claude-sonnet-5-5', 'OK')).toBe('40');
    expect(aiUnits('BILL', 'claude-opus-5-5', 'ERROR')).toBe('0');
    expect(aiModelFactor(null)).toBe(1);
    expect(aiModelFactor('something-new')).toBe(40);
  });
  it('top-up valid 12 months', () => {
    expect(aiTopupValidTo('2026-12-17')).toBe('2027-12-16');
    expect(aiTopupValidTo('2026-01-01')).toBe('2026-12-31');
  });
  it('top-up used after quota, carried over months, expired lots drop', () => {
    const lots = [{ units: 300, valid_from: '2026-10-05', valid_to: '2027-10-04' }];
    // Oct: 150 used, quota 100 -> 50 from top-up
    expect(aiTopupMonth(100, { '2026-10': 150 }, lots, '2026-10')).toEqual({ available: '300', used: '50', left: '250' });
    // Nov: under quota -> nothing used; Dec: 400 -> 300 over but only 250 left
    const use = { '2026-10': 150, '2026-11': 80, '2026-12': 400 };
    expect(aiTopupMonth(100, use, lots, '2026-11')).toEqual({ available: '250', used: '0', left: '250' });
    expect(aiTopupMonth(100, use, lots, '2026-12')).toEqual({ available: '250', used: '250', left: '0' });
    // before purchase / unlimited quota / no lots
    expect(aiTopupMonth(100, use, lots, '2026-09').available).toBe('0');
    expect(aiTopupMonth(null, use, lots, '2026-12').available).toBe('0');
    // expiring lot used first, expired lot not available
    const two = [{ units: 100, valid_from: '2026-01-10', valid_to: '2026-12-31' }, { units: 100, valid_from: '2026-11-01', valid_to: '2027-10-31' }];
    expect(aiTopupMonth(10, { '2026-11': 60 }, two, '2026-11')).toEqual({ available: '200', used: '50', left: '150' });
    expect(aiTopupMonth(10, { '2026-11': 60 }, two, '2027-01')).toEqual({ available: '100', used: '0', left: '100' });
    // fractional units
    expect(aiTopupMonth(1, { '2026-11': '1.4' }, two, '2026-11').used).toBe('0.4');
  });
});
