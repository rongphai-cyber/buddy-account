import { describe, expect, it } from 'vitest';
import { balancesAfter, bucketOf, flattenReport, PAID_BY_BUCKETS, paidByBuckets, paidByLines, summarizePaidBy } from './settle-report.js';
import { d } from './money.js';

describe('HANDOFF 217: receipt/payment report detail', () => {
  it('party balance after each receipt follows 1.A as-of-date; same day counts receipts up to this number only', () => {
    // บิล 10,700 (1 มี.ค.) · บิล 2,000 (5 มี.ค.) · ใบลดหนี้ −500 (6 มี.ค.)
    const docs = [{ date: '2027-03-01', amount: '10700' }, { date: '2027-03-05', amount: '2000' }, { date: '2027-03-06', amount: '-500' }];
    // RE-01 (3 มี.ค.) ตัด 5,000 · RE-02 และ RE-03 วันเดียวกัน (10 มี.ค.) · RE-03 ตัดใบลดหนี้ −500 ด้วย
    const setts = [
      { date: '2027-03-03', key: 'RE-01', invDate: '2027-03-01', amount: '5000' },
      { date: '2027-03-10', key: 'RE-02', invDate: '2027-03-01', amount: '5700' },
      { date: '2027-03-10', key: 'RE-03', invDate: '2027-03-05', amount: '2000' },
      { date: '2027-03-10', key: 'RE-03', invDate: '2027-03-06', amount: '-500' },
    ];
    const r = balancesAfter(docs, setts, [{ date: '2027-03-10', key: 'RE-03' }, { date: '2027-03-03', key: 'RE-01' }, { date: '2027-03-10', key: 'RE-02' }]);
    expect(r.map((x) => x.toFixed(2))).toEqual(['0.00', '5700.00', '1500.00']);
  });

  it('a bill dated after its payment (moved data) counts from the bill date', () => {
    const r = balancesAfter([{ date: '2027-01-20', amount: '100' }], [{ date: '2027-01-10', key: 'JV1', invDate: '2027-01-20', amount: '100' }],
      [{ date: '2027-01-15', key: 'ZZ' }, { date: '2027-01-20', key: 'A' }]);
    expect(r.map((x) => x.toFixed(2))).toEqual(['0.00', '0.00']);
  });

  it('paid-by lines add up to the receipt total: cash + transfer, then cheque + WHT; interest and FX keep the equation', () => {
    const a = paidByLines({ direction: 'R', total: '6000', cash: '1000', payments: [{ kind: 'TRANSFER', method: 'เงินโอน', amount: '5000', detail: 'บัญชี S1 ออมทรัพย์', bank: 'S1 ออมทรัพย์' }] });
    expect(a).toMatchObject({ sum: '6000.00', gap: '0.00', ok: true });
    expect(a.lines.map((l) => `${l.key}:${l.amount}`)).toEqual(['CASH:1000.00', 'TRANSFER:S1 ออมทรัพย์:5000.00']);
    const b = paidByLines({ direction: 'R', total: '4700', cash: '0', wht: '141', whtRef: 'WHT-01', payments: [{ kind: 'CHEQUE', method: 'เช็ครับ', amount: '4559', detail: 'เช็ค 1234567' }] });
    expect(b).toMatchObject({ sum: '4700.00', ok: true });
    expect(b.lines.find((l) => l.key === 'WHT')!.detail).toBe('หนังสือรับรองเลขที่ WHT-01');
    // ดอกเบี้ยรับ 50 + กำไรอัตราแลกเปลี่ยน 10: รับเงินจริง 1,060 ตัดหนี้ 1,000
    expect(paidByLines({ direction: 'R', total: '1000', cash: '1060', interest: '50', fx: '10', payments: [] }).ok).toBe(true);
    // จ่าย: กำไร 10 = จ่ายจริงน้อยลง → 990 + 10 = 1,000
    expect(paidByLines({ direction: 'P', total: '1000', cash: '990', fx: '10', payments: [] }).ok).toBe(true);
    // ส่วนลด + มัดจำ + รายการที่แพลตฟอร์มหัก
    expect(paidByLines({ direction: 'R', total: '1000', cash: '700', discount: '50', deposit: '200', charges: [{ label: 'ค่า GP', amount: '50' }], payments: [] }).ok).toBe(true);
  });

  it('methods that do not add up show the gap', () => {
    const x = paidByLines({ direction: 'R', total: '1000', cash: '0', payments: [{ kind: 'CHEQUE', method: 'เช็ครับ', amount: '900' }] });
    expect([x.ok, x.gap, x.sum]).toEqual([false, '100.00', '900.00']);
  });

  it('summary by method: transfers per bank account, cheques together, counts', () => {
    const t = (bank: string, amount: string) => ({ key: `TRANSFER:${bank}`, label: 'เงินโอน', detail: '', amount });
    const s = summarizePaidBy([[{ key: 'CASH', label: 'เงินสด', detail: '', amount: '100' }, t('S1', '50')], [t('S1', '25'), t('C2', '10'), { key: 'CHEQUE', label: 'เช็ครับ', detail: 'x', amount: '5' }], [{ key: 'CASH', label: 'เงินสด', detail: '', amount: '1' }]]);
    expect(s.map((x) => `${x.label}|${x.detail}|${x.n}|${x.amount}`)).toEqual(['เงินสด||2|101.00', 'เงินโอน|S1|2|75.00', 'เงินโอน|C2|1|10.00', 'เช็ค||1|5.00']);
  });

  it('HANDOFF 218: money columns of the Express layout add up to the receipt total (card/QR/other methods go with transfers)', () => {
    const x = paidByLines({ direction: 'R', total: '10000', cash: '1000', deposit: '500', wht: '30', discount: '20', interest: '50', fx: '10', charges: [{ label: 'ค่า GP', amount: '40' }],
      payments: [{ kind: 'TRANSFER', method: 'โอน', amount: '3000', bank: 'S1' }, { kind: 'TRANSFER', method: 'โอน', amount: '1000', bank: 'C2' }, { kind: 'CARD', method: 'บัตรเครดิต', amount: '2000' },
        { kind: 'OTHER', method: 'QR พร้อมเพย์', amount: '470' }, { kind: 'CHEQUE', method: 'เช็ครับ', amount: '2000' }] });
    expect(x.ok).toBe(true);
    const b = paidByBuckets(x.lines);
    // อื่นๆ = ค่า GP 40 − ดอกเบี้ยรับ 50 − กำไรอัตราแลกเปลี่ยน 10 = −20
    expect(b).toEqual({ deposit: '500.00', cash: '1000.00', transfer: '6470.00', cheque: '2000.00', discount: '20.00', wht: '30.00', other: '-20.00' });
    expect(PAID_BY_BUCKETS.reduce((t, k) => t.plus(d(b[k])), d(0)).toFixed(2)).toBe('10000.00');
    expect([bucketOf('TRANSFER:S1'), bucketOf('M:บัตรเครดิต'), bucketOf('CHARGE'), bucketOf('CASH')]).toEqual(['transfer', 'transfer', 'other', 'cash']);
  });

  it('flattens continuation rows as level 1 and formats dates on bill lines', () => {
    const f = flattenReport({ columns: [{ key: 'no', label: 'เลขที่' }, { key: 'date', label: 'วันที่', kind: 'date' }, { key: 'by', label: 'รับชำระโดย' }, { key: 'inv', label: 'ยอดตามใบกำกับ', kind: 'money' }], rows: [
      { c: { no: 'RE-01', date: '2027-03-05', by: 'โอน S1 A', inv: '1000.00' } },
      { t: 'cont', c: { by: 'โอน S1 B' } },
      { t: 'detail', c: { no: 'IV-01', date: '2027-03-01', inv: '1000.00' } },
    ] }, (k, v) => (k === 'date' ? `D${v}` : String(v)));
    expect(f.rows.map((r) => [r.level, ...r.cells.map((c) => c.v)])).toEqual([[1, 'RE-01', 'D2027-03-05', 'โอน S1 A', 1000], [1, '', '', 'โอน S1 B', ''], [2, 'IV-01', 'D2027-03-01', '', 1000]]);
  });

  it('flattens sub-tables into level-2 rows with numbers kept as numbers', () => {
    const f = flattenReport({ columns: [{ key: 'no', label: 'เลขที่' }, { key: 'net', label: 'รวม', kind: 'money' }], rows: [
      { c: { no: 'RE-01', net: '1000.00' } },
      { t: 'detail', c: {}, sub: { title: 'ตัดหนี้', columns: [{ key: 'doc', label: 'เลขที่' }, { key: 'date', label: 'วันที่', kind: 'date' }, { key: 'this', label: 'ตัดชำระครั้งนี้', kind: 'money' }], rows: [{ c: { doc: 'IV-01', date: '2027-03-01', this: '1000.00' } }] } },
      { t: 'total', c: { no: 'รวม', net: '1000.00' } },
    ] }, (k, v) => (k === 'date' ? `D${v}` : String(v)));
    expect(f.leveled).toBe(true);
    expect(f.rows.map((r) => [r.level, ...r.cells.map((c) => c.v)])).toEqual([[1, 'RE-01', 1000], [2, 'ตัดหนี้'], [2, 'เลขที่', 'วันที่', 'ตัดชำระครั้งนี้'], [2, 'IV-01', 'D2027-03-01', 1000], [1, 'รวม', 1000]]);
    expect(f.rows[4]!.bold).toBe(true);
  });
});
