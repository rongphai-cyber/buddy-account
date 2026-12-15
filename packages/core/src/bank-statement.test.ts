import { describe, expect, it } from 'vitest';
import {
  bankReconCarried, bankReconSummary, bankTextHas, htmlTableRows, classifyBankLine, daysBetween, drcrDirection, guessStatementMapping, manualMatchDifference, mapStatementRows, parseStatementAmount,
  parseStatementDate, parseStatementTime, prepareStatement, proposeMatches, statementHeaderSignature, statementLineKey, statementYear,
  type BankRule, type MatchBookLine, type MatchStmtLine, type StatementMapping,
} from './bank-statement.js';

const amt = (v: string) => { const r = parseStatementAmount(v); return r === null || r === 'error' ? r : `${r.value.toFixed(2)}${r.drcr ? ` ${r.drcr}` : ''}`; };

describe('HANDOFF 229: bank statement — parsing helpers', () => {
  it('dates: B.E./C.E., 2-digit years, dd/mm vs mm/dd vs ISO, Thai/English month names, Excel serials, time suffix', () => {
    expect(parseStatementDate('01/12/2569')).toEqual({ date: '2026-12-01', time: null });
    expect(parseStatementDate('01/12/2026')).toEqual({ date: '2026-12-01', time: null });
    expect(parseStatementDate('1-12-69')).toEqual({ date: '2026-12-01', time: null });          // auto: 69 ≥ 40 = พ.ศ.
    expect(parseStatementDate('1-12-26')).toEqual({ date: '2026-12-01', time: null });          // auto: 26 < 40 = ค.ศ.
    expect(parseStatementDate('1-12-26', 'dmy', 'be')?.date).toBe('1983-12-01');                // บังคับ พ.ศ. 2526
    expect(parseStatementDate('12/01/2026', 'mdy')?.date).toBe('2026-12-01');
    expect(parseStatementDate('2026-12-01')?.date).toBe('2026-12-01');
    expect(parseStatementDate('2569.12.01', 'ymd')?.date).toBe('2026-12-01');
    expect(parseStatementDate('01.12.2026')?.date).toBe('2026-12-01');
    expect(parseStatementDate('1 ธ.ค. 69')?.date).toBe('2026-12-01');
    expect(parseStatementDate('01 ธันวาคม 2569')?.date).toBe('2026-12-01');
    expect(parseStatementDate('01 Dec 2026')?.date).toBe('2026-12-01');
    expect(parseStatementDate('Dec 01, 2026')?.date).toBe('2026-12-01');
    expect(parseStatementDate('01/12/2569 14:05')).toEqual({ date: '2026-12-01', time: '14:05' });
    expect(parseStatementDate('01/12/2026 09:30:15')).toEqual({ date: '2026-12-01', time: '09:30:15' });
    expect(parseStatementDate('46357')?.date).toBe('2026-12-01');                                 // Excel serial
    expect(parseStatementDate('46357.5')).toEqual({ date: '2026-12-01', time: '12:00' });
    expect(parseStatementDate('31/11/2569')).toBeNull();                                         // ไม่มีวันจริง
    expect(parseStatementDate('ยอดยกมา')).toBeNull();
    expect(parseStatementDate('')).toBeNull();
    expect(statementYear(69, 'auto')).toBe(2026);
    expect(statementYear(2569, 'ce')).toBe(2026);                                                // ปีสี่หลักบอกตัวเอง
    expect(parseStatementTime('9:05')).toBe('09:05');
    expect(parseStatementTime('0.5')).toBe('12:00');
    expect(parseStatementTime('25:00')).toBeNull();
  });
  it('amounts: commas, parentheses, trailing minus, DR/CR, currency marks — never JS numbers', () => {
    expect(amt('1,234.56')).toBe('1234.56');
    expect(amt('-1,234.56')).toBe('-1234.56');
    expect(amt('(1,234.56)')).toBe('-1234.56');
    expect(amt('1,234.56-')).toBe('-1234.56');
    expect(amt('1,234.56 DR')).toBe('1234.56 DR');
    expect(amt('500.00CR')).toBe('500.00 CR');
    expect(amt('฿ 2,000')).toBe('2000.00');
    expect(amt('2,000 บาท')).toBe('2000.00');
    expect(amt('0.105')).toBe('0.11');
    expect(amt('')).toBeNull();
    expect(amt('-')).toBeNull();
    expect(amt('abc')).toBe('error');
    expect(amt('12,345,678.90')).toBe('12345678.90');
    expect(drcrDirection('CR')).toBe('D');
    expect(drcrDirection('เดบิต')).toBe('W');
    expect(drcrDirection('ฝาก')).toBe('D');
    expect(drcrDirection('?')).toBeNull();
  });
});

const SAMPLE = [
  ['ธนาคารทดลอง จำกัด', '', '', '', '', ''],
  ['เลขที่บัญชี 123-4-56789-0', '', '', '', '', ''],
  ['วันที่', 'เวลา', 'รายการ', 'ถอนเงิน', 'ฝากเงิน', 'ยอดคงเหลือ'],
  ['', '', 'ยอดยกมา', '', '', '10,000.00'],
  ['01/12/2569', '09:15', 'ฝากเงินสด', '', '5,000.00', '15,000.00'],
  ['02/12/2569', '10:00', 'ค่าธรรมเนียมโอนเงิน', '25.00', '', '14,975.00'],
  ['02/12/2569', '11:30', 'รับโอนเงิน K SHOP', '', '120.00', '15,095.00'],
  ['02/12/2569', '11:45', 'รับโอนเงิน K SHOP', '', '80.00', '15,175.00'],
  ['', '', 'รวม', '25.00', '5,200.00', ''],
];

describe('HANDOFF 229: column mapping, running balance, duplicate keys', () => {
  it('guesses the header row and columns (Thai headers) and reads B.E. dates', () => {
    const m = guessStatementMapping(SAMPLE);
    expect(m).toMatchObject({ header_row: 2, first_row: 3, date: 0, time: 1, description: [2], amount_mode: 'split', withdrawal: 3, deposit: 4, balance: 5, year: 'be' });
    expect(statementHeaderSignature(SAMPLE, m)).toBe('วันที่|เวลา|รายการ|ถอนเงิน|ฝากเงิน|ยอดคงเหลือ');
    const en = guessStatementMapping([['Date', 'Description', 'Withdrawal', 'Deposit', 'Balance', 'Cheque No.'], ['2026-12-01', 'x', '', '1', '1', '']]);
    expect(en).toMatchObject({ header_row: 0, date: 0, withdrawal: 2, deposit: 3, balance: 4, reference: 5, date_order: 'ymd' });
    const one = guessStatementMapping([['Date', 'Details', 'Amount', 'DR/CR', 'Balance'], ['01/12/2026', 'x', '1', 'CR', '1']]);
    expect(one).toMatchObject({ amount_mode: 'drcr', amount: 2, drcr: 3, year: 'ce' });
  });
  it('maps rows: opening balance row, summary row skipped, running-balance check passes', () => {
    const m = guessStatementMapping(SAMPLE);
    const p = mapStatementRows(SAMPLE, m);
    expect(p.errors).toEqual([]);
    expect(p.opening).toBe('10000.00');
    expect(p.skipped).toEqual([4, 9]);
    expect(p.rows.map((r) => [r.row, r.date, r.time, r.description, r.withdrawal, r.deposit, r.balance])).toEqual([
      [5, '2026-12-01', '09:15', 'ฝากเงินสด', '0.00', '5000.00', '15000.00'],
      [6, '2026-12-02', '10:00', 'ค่าธรรมเนียมโอนเงิน', '25.00', '0.00', '14975.00'],
      [7, '2026-12-02', '11:30', 'รับโอนเงิน K SHOP', '0.00', '120.00', '15095.00'],
      [8, '2026-12-02', '11:45', 'รับโอนเงิน K SHOP', '0.00', '80.00', '15175.00'],
    ]);
    const s = prepareStatement(p);
    expect([s.order, s.balance_errors, s.opening, s.closing, s.from, s.to, s.deposits, s.withdrawals]).toEqual(['asc', 0, '10000.00', '15175.00', '2026-12-01', '2026-12-02', '5200.00', '25.00']);
    expect(s.checks).toEqual([true, true, true, true]);
  });
  it('flags the row whose balance does not follow (prev + deposit − withdrawal) with the expected figure', () => {
    const bad = SAMPLE.map((r) => [...r]);
    bad[6]![5] = '15,105.00';   // ควรเป็น 15,095.00
    const s = prepareStatement(mapStatementRows(bad, guessStatementMapping(bad)));
    expect(s.checks).toEqual([true, true, false, false]);
    expect(s.expected).toEqual([null, null, '15095.00', '15185.00']);
    expect(s.balance_errors).toBe(2);
  });
  it('newest-first files are reversed into date order; single amount + DR/CR and signed modes', () => {
    const desc = [['Date', 'Description', 'Amount', 'DR/CR', 'Balance'],
      ['03/12/2026', 'ATM WITHDRAWAL', '1,000.00', 'DR', '9,500.00'],
      ['02/12/2026', 'TRANSFER FROM A', '500.00', 'CR', '10,500.00'],
      ['01/12/2026', 'CASH DEPOSIT', '10,000.00', 'CR', '10,000.00']];
    const s = prepareStatement(mapStatementRows(desc, guessStatementMapping(desc)));
    expect(s.order).toBe('desc');
    expect(s.rows.map((r) => r.description)).toEqual(['CASH DEPOSIT', 'TRANSFER FROM A', 'ATM WITHDRAWAL']);
    expect([s.opening, s.closing, s.balance_errors, s.checks]).toEqual(['0.00', '9500.00', 0, [null, true, true]]);
    const signed: StatementMapping = { ...guessStatementMapping(desc), amount_mode: 'signed', drcr: null };
    const tbl = [desc[0]!, ['01/12/2026', 'x', '-1,000.00', '', '1'], ['01/12/2026', 'y', '(50.00)', '', '1'], ['01/12/2026', 'z', '200', '', '1']];
    expect(mapStatementRows(tbl, signed).rows.map((r) => [r.withdrawal, r.deposit])).toEqual([['1000.00', '0.00'], ['50.00', '0.00'], ['0.00', '200.00']]);
    expect(mapStatementRows(tbl, { ...signed, sign_positive: 'W' }).rows.map((r) => [r.withdrawal, r.deposit])).toEqual([['0.00', '1000.00'], ['0.00', '50.00'], ['200.00', '0.00']]);
  });
  it('bank "Excel" files that are really HTML tables are read (entities, <br>, colspan)', () => {
    const html = '<html><body><table><thead><tr><th>วันที่</th><th>รายการ</th><th colspan="2">ถอน/ฝาก</th></tr></thead>'
      + '<tr><td>01/12/2569</td><td>ฝาก&nbsp;เงินสด<br>สาขา A&amp;B</td><td></td><td>1,000.00</td></tr><!-- x --><tr><td>02/12/2569<td>FEE<td>10.00<td></tr></table></body></html>';
    expect(htmlTableRows(html)).toEqual([['วันที่', 'รายการ', 'ถอน/ฝาก', ''], ['01/12/2569', 'ฝาก เงินสด สาขา A&B', '', '1,000.00'], ['02/12/2569', 'FEE', '10.00', '']]);
  });
  it('rows that cannot be read are reported with the file row and how to fix', () => {
    const t = [['วันที่', 'รายการ', 'ถอน', 'ฝาก', 'คงเหลือ'], ['32/12/2569', 'x', '', '1', '1'], ['01/12/2569', 'y', 'abc', '', ''], ['01/12/2569', 'z', '5', '5', '']];
    const p = mapStatementRows(t, guessStatementMapping(t));
    expect(p.errors.map((e) => e.row)).toEqual([2, 3, 4]);
    expect(p.errors[0]!.message).toMatch(/วันที่ "32\/12\/2569" อ่านไม่ได้/);
    expect(p.errors[1]!.message).toMatch(/จำนวนเงิน "abc" อ่านไม่ได้/);
    expect(p.errors[2]!.message).toMatch(/ทั้งยอดถอนและยอดฝาก/);
  });
  it('duplicate key: same line twice in one file gets #1/#2 (a re-import of the same file gives the same keys)', () => {
    const r = { date: '2026-12-02', time: null, description: 'QR  payment', withdrawal: '0', deposit: '100', balance: null };
    expect(statementLineKey(r)).toBe('2026-12-02||QR PAYMENT|0.00|100.00|');
    const p = { rows: [{ ...r, row: 1, reference: null, counterparty: null }, { ...r, row: 2, reference: null, counterparty: null }], opening: null };
    expect(prepareStatement(p).keys).toEqual(['2026-12-02||QR PAYMENT|0.00|100.00|#1', '2026-12-02||QR PAYMENT|0.00|100.00|#2']);
    expect(prepareStatement(p).keys).toEqual(prepareStatement(p).keys);
  });
});

describe('HANDOFF 229: classification (company rules → own accounts → generic words)', () => {
  const line = (description: string, deposit = '0', withdrawal = '0') => ({ description, deposit, withdrawal });
  it('generic Thai/English words with direction; English words match whole words only', () => {
    expect(classifyBankLine(line('ฝากเงินสด', '100')).type).toBe('CASH_DEP');
    expect(classifyBankLine(line('ถอนเงินสด ATM', '0', '100')).type).toBe('CASH_WD');
    expect(classifyBankLine(line('ค่าธรรมเนียม', '0', '10')).type).toBe('FEE');
    expect(classifyBankLine(line('ดอกเบี้ยเงินฝาก', '12')).type).toBe('INTEREST');
    expect(classifyBankLine(line('ภาษีดอกเบี้ย', '0', '1.80')).type).toBe('WHT_INT');
    expect(classifyBankLine(line('รับโอน K SHOP', '120'))).toMatchObject({ type: 'QR', group_daily: true, source: 'K' });
    expect(classifyBankLine(line('แม่มณี QR', '50')).type).toBe('QR');
    expect(classifyBankLine(line('PromptPay transfer in', '50')).type).toBe('PROMPTPAY');
    expect(classifyBankLine(line('INWARD REMITTANCE SWIFT', '5000')).type).toBe('FX_IN');
    expect(classifyBankLine(line('โอนเงินต่างธนาคาร', '0', '500')).type).toBe('TRF_OTHER');
    expect(classifyBankLine(line('โอนเงิน', '500')).type).toBe('TRF_SAME');
    expect(classifyBankLine(line('COFFEE SHOP', '0', '80')).type).toBe('OTHER');      // FEE ไม่ตรงคำว่า COFFEE
    expect(bankTextHas('COFFEE', 'FEE')).toBe(false);
    expect(bankTextHas('BANK FEE 10', 'FEE')).toBe(true);
    expect(bankTextHas('รับโอน KSHOP', 'K SHOP')).toBe(true);
    expect(classifyBankLine(line('ฝากเงินสด', '0', '100')).type).not.toBe('CASH_DEP'); // ทิศทางต้องตรง
  });
  it('company rules win (seq order, contains with |, direction, amount range, bank account) and carry GL account + daily grouping', () => {
    const rules: BankRule[] = [
      { id: 'r2', seq: 20, contains: 'ร้านสาขา', direction: 'D', amount_min: null, amount_max: null, txn_type: 'QR', gl_account_id: null, group_daily: true, bank_account_id: null },
      { id: 'r1', seq: 10, contains: 'SMS|แจ้งเตือน', direction: 'W', amount_min: '0', amount_max: '50', txn_type: 'FEE', gl_account_id: 'acc-fee', group_daily: false, bank_account_id: 'bank-1' },
    ];
    expect(classifyBankLine(line('ค่าบริการ SMS', '0', '20'), rules, { bankAccountId: 'bank-1' })).toEqual({ type: 'FEE', source: 'R', rule_id: 'r1', group_daily: false, gl_account_id: 'acc-fee' });
    expect(classifyBankLine(line('ค่าบริการ SMS', '0', '60'), rules, { bankAccountId: 'bank-1' }).source).toBe('K');          // เกินช่วงยอด
    expect(classifyBankLine(line('ค่าบริการ SMS', '0', '20'), rules, { bankAccountId: 'bank-2' }).rule_id).toBeNull();     // กฎของบัญชีอื่น
    expect(classifyBankLine(line('โอนจาก ร้าน สาขา 2', '300'), rules)).toMatchObject({ type: 'QR', rule_id: 'r2', group_daily: true });
  });
  it('a transfer that names another of the company\'s own accounts = transfer between company accounts', () => {
    expect(classifyBankLine(line('โอนไปบัญชี 987-6-54321-0', '0', '1000'), [], { ownAccounts: ['987-6-54321-0'] }).type).toBe('OWN_TRF');
    expect(classifyBankLine(line('โอนไปบัญชี 987-6-54321-0', '0', '1000'), [], { ownAccounts: ['123'] }).type).toBe('TRF_SAME');
  });
});

const S = (id: string, date: string, amount: string, extra: Partial<MatchStmtLine> = {}): MatchStmtLine => ({ id, date, amount, type: 'TRF_SAME', group_daily: false, ...extra });
const B = (id: string, date: string, amount: string, extra: Partial<MatchBookLine> = {}): MatchBookLine => ({ id, date, amount, refs: [], cheques: [], ...extra });
const brief = (ps: ReturnType<typeof proposeMatches>) => ps.map((p) => `${p.kind}:${p.stmt_ids.join('+')}=${p.book_ids.join('+')}:${p.confidence}${p.auto ? ':auto' : ''}`);

describe('HANDOFF 229: matching engine', () => {
  it('exact 1↔1 within the date window (±3 default): unique pairs are high confidence; only same-date pairs are auto-acceptable (owner 15/12/2569)', () => {
    expect(daysBetween('2026-12-04', '2026-12-01')).toBe(3);
    const ps = proposeMatches([S('s1', '2026-12-04', '1000.00'), S('s2', '2026-12-10', '-250.00')], [B('b1', '2026-12-01', '1000'), B('b2', '2026-12-05', '-250')]);
    expect(brief(ps)).toEqual(['exact:s1=b1:high']);                     // ห่าง 3 วัน = เสนอ ติ๊กยืนยันเอง · s2 ห่าง 5 วัน — ไม่จับคู่
    expect(brief(proposeMatches([S('s2', '2026-12-10', '-250.00')], [B('b2', '2026-12-05', '-250')], { window_days: 5 }))).toEqual(['exact:s2=b2:high']);
    // วันที่ตรงกัน = ยืนยันให้อัตโนมัติ · จำนวนวัน 0 = จับคู่เฉพาะวันที่ตรงกัน
    expect(brief(proposeMatches([S('s3', '2026-12-10', '-250.00')], [B('b3', '2026-12-10', '-250')], { window_days: 0 }))).toEqual(['exact:s3=b3:high:auto']);
    expect(proposeMatches([S('s3', '2026-12-10', '-250.00')], [B('b3', '2026-12-09', '-250')], { window_days: 0 })).toEqual([]);
    // เครื่องหมายต้องตรง (เงินเข้า ≠ เงินออก)
    expect(proposeMatches([S('s1', '2026-12-01', '100')], [B('b1', '2026-12-01', '-100')])).toEqual([]);
  });
  it('ties: closest date wins (medium); equal distance = low; reference hint beats distance', () => {
    expect(brief(proposeMatches([S('s1', '2026-12-03', '500')], [B('b1', '2026-12-01', '500'), B('b2', '2026-12-03', '500')]))).toEqual(['exact:s1=b2:medium']);
    expect(brief(proposeMatches([S('s1', '2026-12-03', '500')], [B('b1', '2026-12-02', '500'), B('b2', '2026-12-04', '500')]))).toEqual(['exact:s1=b1:low']);
    expect(brief(proposeMatches([S('s1', '2026-12-03', '500', { description: 'TRANSFER RE6912001' })], [B('b1', '2026-12-03', '500'), B('b2', '2026-12-01', '500', { refs: ['RE6912001'] })])))
      .toEqual(['exact:s1=b2:high:auto']);
    // สองฝั่งยอดเท่ากันสองคู่: จับคู่ตามวันที่ใกล้ที่สุดทั้งคู่
    expect(brief(proposeMatches([S('s1', '2026-12-01', '500'), S('s2', '2026-12-05', '500')], [B('b1', '2026-12-05', '500'), B('b2', '2026-12-02', '500')])))
      .toEqual(['exact:s1=b2:medium', 'exact:s2=b1:medium']);
  });
  it('cheques by number (wider window) are auto-acceptable', () => {
    const ps = proposeMatches([S('s1', '2026-12-20', '-15000', { reference: '00123456', type: 'CHQ_OUT' })], [B('b1', '2026-11-25', '-15000', { cheques: ['123456'] })]);
    expect(brief(ps)).toEqual(['cheque:s1=b1:high:auto']);
  });
  it('daily grouping: many KShop/QR lines of one day = one book line (never auto)', () => {
    const q = (id: string, date: string, a: string) => S(id, date, a, { type: 'QR', group_daily: true });
    const ps = proposeMatches([q('q1', '2026-12-02', '120'), q('q2', '2026-12-02', '80'), q('q3', '2026-12-02', '45.50'), q('q4', '2026-12-03', '60'), q('q5', '2026-12-03', '40')],
      [B('b1', '2026-12-02', '245.50'), B('b2', '2026-12-03', '100')]);
    expect(brief(ps)).toEqual(['group:q1+q2+q3=b1:high', 'group:q4+q5=b2:high']);
    expect(ps.every((p) => !p.auto)).toBe(true);
    // ยอดรวมสองวันติดกัน = ใบสำคัญเดียว (กิจการบันทึกยอดรวมช่วงวัน)
    const multi = proposeMatches([q('q1', '2026-12-01', '100'), q('q2', '2026-12-02', '150'), q('q3', '2026-12-02', '50')], [B('b1', '2026-12-02', '300')]);
    expect(brief(multi)).toEqual(['group:q1+q2+q3=b1:medium']);
    // รายการรวมรายวันรายการเดียวที่ตรงกับใบสำคัญ = 1↔1 แต่ต้องตรวจ (ไม่อัตโนมัติ)
    expect(brief(proposeMatches([q('q1', '2026-12-01', '99')], [B('b1', '2026-12-01', '99')]))).toEqual(['exact:q1=b1:high']);
  });
  it('daily total for every line type (owner 15/12/2569): book keys the day total, bank has each transfer — off = not proposed', () => {
    // โอนเข้า 3 รายการวันที่ 5 (ประเภททั่วไป) = ยอดรวมในบัญชีวันที่ 6 · 1↔1 ยังมาก่อน · เงินออกแยกจากเงินเข้า
    const stmt = [S('t1', '2026-11-05', '5000'), S('t2', '2026-11-05', '7954'), S('t3', '2026-11-05', '1700'), S('t4', '2026-11-05', '-30'), S('t5', '2026-11-05', '850')];
    const book = [B('b1', '2026-11-06', '14654'), B('b2', '2026-11-05', '850')];
    const ps = proposeMatches(stmt, book);
    expect(brief(ps)).toEqual(['group:t1+t2+t3=b1:medium', 'exact:t5=b2:high:auto']);
    expect(ps[0]!.note).toBe('ยอดรวมเงินเข้าทั้งวัน 3 รายการ = ยอดในใบสำคัญ');
    expect(ps[0]!.auto).toBe(false);
    // วันที่มีรายการมาก (7 รายการ เกินที่ค้นแบบผลรวมย่อยได้ 5 รายการ): เปิด = เสนอยอดรวมทั้งวัน · ปิด = ไม่เสนอ
    const day = ['1000', '1200', '1500', '800', '950', '2000', '700'].map((a, i) => S(`d${i + 1}`, '2026-11-12', a));
    expect(brief(proposeMatches(day, [B('bd', '2026-11-12', '8150')]))).toEqual(['group:d1+d2+d3+d4+d5+d6+d7=bd:medium']);
    expect(brief(proposeMatches(day, [B('bd', '2026-11-12', '8150')], { daily_total: false }))).toEqual([]);
    // เงินออกทั้งวันรวมกัน = ใบสำคัญจ่ายยอดรวม · ห่างเกินจำนวนวัน = ไม่เสนอ
    expect(brief(proposeMatches([S('w1', '2026-11-10', '-100'), S('w2', '2026-11-10', '-250')], [B('p1', '2026-11-10', '-350')]))).toEqual(['group:w1+w2=p1:medium']);
    expect(brief(proposeMatches([S('w1', '2026-11-10', '-100'), S('w2', '2026-11-10', '-250')], [B('p1', '2026-11-20', '-350')]))).toEqual([]);
  });
  it('one deposit = several receipts (bounded subset sum) and several transfers = one book line', () => {
    const ps = proposeMatches([S('s1', '2026-12-05', '3500')], [B('b1', '2026-12-04', '1000'), B('b2', '2026-12-05', '2000'), B('b3', '2026-12-05', '500'), B('b4', '2026-12-30', '500')]);
    expect(brief(ps)).toEqual(['split:s1=b2+b1+b3:medium']);
    const many = proposeMatches([S('s1', '2026-12-05', '-700'), S('s2', '2026-12-06', '-300')], [B('b1', '2026-12-05', '-1000')]);
    expect(brief(many)).toEqual(['group:s1+s2=b1:medium']);
    // ไม่เกิน max_split บรรทัด
    expect(proposeMatches([S('s1', '2026-12-05', '6')], ['1', '1', '1', '1', '1', '1'].map((a, i) => B(`b${i}`, '2026-12-05', a)), { max_split: 5 })).toEqual([]);
    // ค้นนานเกินกำหนด = เลิก (ไม่ค้าง)
    const big = Array.from({ length: 40 }, (_, i) => B(`b${i}`, '2026-12-05', String(1000 + i * 7)));
    const t0 = Date.now();
    proposeMatches([S('s1', '2026-12-05', '1')], big, { max_steps: 5000 });
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it('summary: book − in transit + outstanding + bank-only deposits − bank-only withdrawals = statement (difference 0)', () => {
    expect(bankReconSummary({ book_balance: '15000.00', deposits_in_transit: '2000.00', outstanding_payments: '500.00', bank_only_deposits: '200.00', bank_only_withdrawals: '25.00', statement_balance: '13675.00' }))
      .toEqual({ adjusted_book: '13500.00', expected_statement: '13675.00', difference: '0.00' });
    expect(bankReconSummary({ book_balance: '1', deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0', statement_balance: null }).difference).toBeNull();
    // เจ้าของ 16/12/2569: ผลต่างยกมาจากก่อนงวด / ของงวดนี้ — บัญชี 31/10 3,108,004.68 ธนาคาร 1,368,816.54 · ผลต่าง 30/11 1,739,188.14 = ยกมาทั้งหมด งวดนี้ 0
    expect(bankReconCarried('1739188.14', '3108004.68', '1368816.54', { deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0' })).toEqual({ carried: '1739188.14', period: '0.00' });
    expect(bankReconCarried('-50.00', '1000', '1000', { deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0' })).toEqual({ carried: '0.00', period: '-50.00' });
    // รวมรายการค้างก่อนงวด (เงินฝากระหว่างทาง 300 ลงวันที่ก่อนงวด) = หักออกจากยอดยกมา
    expect(bankReconCarried('0.00', '1300', '1000', { deposits_in_transit: '300', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0' })).toEqual({ carried: '0.00', period: '0.00' });
    expect(bankReconCarried(null, '1', '1', { deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0' })).toBeNull();
    expect(bankReconCarried('1', '1', null, { deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0' })).toBeNull();
    expect(manualMatchDifference(['100.00', '-0.50'], ['100'])).toBe('-0.50');
    // คู่ที่จับเองพร้อมเหตุผล (ธนาคาร 1,000 = ใบสำคัญ 990): ผลต่าง 10 นับเข้ายอดที่ควรเป็น
    expect(bankReconSummary({ book_balance: '990', deposits_in_transit: '0', outstanding_payments: '0', bank_only_deposits: '0', bank_only_withdrawals: '0', match_differences: '10.00', statement_balance: '1000' }).difference).toBe('0.00');
  });
});
