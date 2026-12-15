import { describe, expect, it } from 'vitest';
import { matchPreset, monthChoices, monthLabel, monthSpan, presetRange, rangeMonths } from './range-presets.js';

const CAL = [{ start_date: '2025-01-01', end_date: '2025-12-31' }, { start_date: '2026-01-01', end_date: '2026-12-31' }];
// ปีบัญชีเริ่ม ต.ค. (1 ต.ค. 2568 – 30 ก.ย. 2569)
const OCT = [{ start_date: '2024-10-01', end_date: '2025-09-30' }, { start_date: '2025-10-01', end_date: '2026-09-30' }];

describe('ปุ่มช่วงวันที่ด่วน (เจ้าของ 15/12/2569)', () => {
  it('วันนี้ เดือนนี้ เดือนก่อน (ข้ามปี) ตามวันทำการ', () => {
    expect(presetRange('today', '2026-12-15', CAL)).toEqual({ from: '2026-12-15', to: '2026-12-15' });
    expect(presetRange('month', '2026-02-10', CAL)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetRange('prev-month', '2026-01-20', CAL)).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('ไตรมาสและปีตามปีบัญชี (ปีปฏิทิน / ปีบัญชีเริ่ม ต.ค.)', () => {
    expect(presetRange('quarter', '2026-12-15', CAL)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(presetRange('prev-quarter', '2026-02-15', CAL)).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    expect(presetRange('quarter', '2026-02-15', OCT)).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(presetRange('quarter', '2025-11-03', OCT)).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    expect(presetRange('prev-quarter', '2025-11-03', OCT)).toEqual({ from: '2025-07-01', to: '2025-09-30' });
    expect(presetRange('year', '2026-02-15', OCT)).toEqual({ from: '2025-10-01', to: '2026-09-30' });
    expect(presetRange('prev-year', '2026-02-15', OCT)).toEqual({ from: '2024-10-01', to: '2025-09-30' });
    // ไม่มีปีบัญชี = ปีปฏิทิน · ปีก่อนที่ยังไม่เปิด = 12 เดือนก่อนต้นปี
    expect(presetRange('year', '2027-03-01', [])).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    expect(presetRange('prev-year', '2026-02-15', OCT.slice(1))).toEqual({ from: '2024-10-01', to: '2025-09-30' });
  });
  it('รู้ว่าช่วงที่เลือกตรงปุ่มไหน · ช่วงเดือน', () => {
    expect(matchPreset({ from: '2026-01-01', to: '2026-12-31' }, '2026-12-15', CAL)).toBe('year');
    expect(matchPreset({ from: '2026-12-01', to: '2026-12-31' }, '2026-12-15', CAL)).toBe('month');
    expect(matchPreset({ from: '2026-03-01', to: '2026-05-31' }, '2026-12-15', CAL)).toBeNull();
    expect(monthSpan('2026-05', '2026-03')).toEqual({ from: '2026-03-01', to: '2026-05-31' });
    expect(rangeMonths({ from: '2026-03-01', to: '2026-05-31' })).toEqual({ from: '2026-03', to: '2026-05' });
    expect(rangeMonths({ from: '2026-03-02', to: '2026-05-31' })).toBeNull();
    expect(rangeMonths({ from: '2026-03-01', to: '2026-05-30' })).toBeNull();
    const m = monthChoices('2026-12-15', CAL);
    expect(m[0]).toBe('2025-01');
    expect(m.at(-1)).toBe('2026-12');
    expect(m).toHaveLength(24);
    expect(monthChoices('2026-12-15', CAL, { from: '2023-04-01', to: '2023-04-30' })[0]).toBe('2023-04');
    expect(monthLabel('2026-03', 'B')).toBe('มี.ค. 2569');
    expect(monthLabel('2026-03', 'C')).toBe('มี.ค. 2026');
  });
});
