import { describe, expect, it } from 'vitest';
import { vatDateTaken, vatOffPeriods, vatStatusAt } from './vat-registration.js';

// จดทะเบียน 01/03/2568 · ยกเลิกจด 01/07/2569 · จดใหม่ 01/01/2570
const R = [
  { id: 'c1', effective_from: '2026-07-01', registered: false },
  { id: 'r1', effective_from: '2025-03-01', registered: true },
  { id: 'r2', effective_from: '2027-01-01', registered: true },
];

describe('VAT registration by document date (HANDOFF 209)', () => {
  it('before the first registration row there is no VAT, and it says when registration starts', () => {
    expect(vatStatusAt(R, '2025-02-28')).toMatchObject({ registered: false, reason: 'BEFORE_REGISTRATION', row: null, next_registered_from: '2025-03-01' });
  });
  it('the registration day and after use VAT', () => {
    expect(vatStatusAt(R, '2025-03-01')).toMatchObject({ registered: true, reason: 'REGISTERED', since: '2025-03-01' });
    expect(vatStatusAt(R, '2026-06-30').row?.id).toBe('r1');
  });
  it('a later cancel row stops VAT from its date; registering again starts it again', () => {
    expect(vatStatusAt(R, '2026-07-01')).toMatchObject({ registered: false, reason: 'CANCELLED', since: '2026-07-01', next_registered_from: '2027-01-01' });
    expect(vatStatusAt(R, '2027-01-01')).toMatchObject({ registered: true, row: { id: 'r2' } });
  });
  it('no history follows the company setting; a first row that is not registered means never registered', () => {
    expect(vatStatusAt([], '2026-01-01')).toMatchObject({ registered: true, reason: 'NO_HISTORY' });
    expect(vatStatusAt([], '2026-01-01', false).registered).toBe(false);
    const never = [{ id: 'n', effective_from: '2024-01-01', registered: false }];
    expect(vatStatusAt(never, '2023-01-01').reason).toBe('NOT_REGISTERED');
    expect(vatStatusAt(never, '2026-01-01')).toMatchObject({ registered: false, reason: 'NOT_REGISTERED', next_registered_from: null });
  });
  it('lists the not-registered periods (inclusive) and refuses two rows on the same date', () => {
    expect(vatOffPeriods(R)).toEqual([{ from: null, to: '2025-02-28' }, { from: '2026-07-01', to: '2026-12-31' }]);
    expect(vatOffPeriods([{ effective_from: '2024-01-01', registered: true }])).toEqual([{ from: null, to: '2023-12-31' }]);
    expect(vatOffPeriods([])).toEqual([]);
    expect(vatOffPeriods([], false)).toEqual([{ from: null, to: null }]);
    expect(vatOffPeriods([{ effective_from: '2024-01-01', registered: false }, { effective_from: '2025-01-01', registered: false }])).toEqual([{ from: null, to: null }]);
    expect(vatDateTaken(R, '2025-03-01')).toBe(true);
    expect(vatDateTaken(R, '2025-03-01', 'r1')).toBe(false);
  });
});
