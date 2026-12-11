import { describe, it, expect } from 'vitest';
import { billToJournalRows, splitByWeight, whtFormOf, type AiJournalOptions } from './ai-journal.js';
import { mapJournalImport } from './journal-import.js';
import { d } from './money.js';
import type { BillDraft } from './ai-bill.js';

const bill = (x: Partial<BillDraft> = {}): BillDraft => ({
  doc_kind: 'tax_invoice', supplier: { name: 'บริษัท ผู้ขาย จำกัด', tax_id: '0105550123451', tax_id_read: '0105550123451', branch_no: '00000', address: '', phone: null },
  buyer: { name: '', tax_id_read: '' }, doc_no: 'INV-001', doc_date: '2026-12-05', price_type: '2', vat_rate: '7',
  lines: [{ description: 'ค่าเช่าเครื่องถ่ายเอกสาร', qty: '1', unit: null, unit_price: '1000', amount: '1000.00' }, { description: 'ค่ากระดาษ', qty: '1', unit: null, unit_price: '500', amount: '500.00' }],
  subtotal: '1500.00', discount: null, vat_amount: '105.00', total: '1605.00', wht: null, warnings: [], ...x,
});
const opt: AiJournalOptions = { book: 'PV', group: '1', vatRegistered: true, creditAccount: '1112-01', inputVatAccount: '1154-00', whtPayableAccount: '2132-03', yearSystem: 'B', fallbackDate: '2026-12-12' };
const bal = (rows: ReturnType<typeof billToJournalRows>['rows']) => rows.reduce((t, r) => t.plus(d(r.debit || 0)).minus(d(r.credit || 0)), d(0)).toFixed(2);
/** แถว → ตารางแบบแฟ้มนำเข้า (หัวคอลัมน์ไทย) เพื่อให้ตัวอ่านแฟ้มนำเข้าจริงตรวจ */
const asTable = (rows: ReturnType<typeof billToJournalRows>['rows']) => {
  const keys = ['book', 'group', 'date', 'ref', 'description', 'account', 'line_description', 'debit', 'credit', 'tax', 'tax_no', 'tax_date', 'party', 'party_tax_id', 'party_branch', 'tax_base', 'tax_rate', 'income_type'] as const;
  const head = ['สมุด', 'เลขที่กลุ่ม', 'วันที่', 'อ้างอิง', 'คำอธิบาย', 'เลขที่บัญชี', 'คำอธิบายรายการ', 'เดบิต', 'เครดิต', 'ภาษี', 'เลขที่ใบกำกับ', 'วันที่ใบกำกับ', 'ชื่อคู่ค้า', 'เลขผู้เสียภาษี', 'สาขาคู่ค้า', 'ฐานภาษี', 'อัตราภาษี', 'ประเภทเงินได้'];
  return [head, ...rows.map((r) => keys.map((k) => r[k] ?? ''))];
};

describe('AI อ่านบิล → แถวนำเข้าใบสำคัญ (เจ้าของ 12/12/2569)', () => {
  it('จด VAT + ใบกำกับเต็มรูป = ภาษีซื้อเข้าแฟ้มภาษี · เครดิตบัญชีที่จ่าย · สมดุล', () => {
    const r = billToJournalRows({ bill: bill(), accounts: ['5310-01', '5320-02'] }, opt);
    expect(r.vat).toBe('claim');
    expect(r.rows.map((x) => [x.account, x.debit, x.credit])).toEqual([['5310-01', '1000.00', ''], ['5320-02', '500.00', ''], ['1154-00', '105.00', ''], ['1112-01', '', '1605.00']]);
    expect(r.rows[2]).toMatchObject({ tax: 'ภาษีซื้อ', tax_no: 'INV-001', tax_date: '05/12/2569', party_tax_id: '0105550123451', tax_base: '1500.00' });
    expect(r.rows[0]).toMatchObject({ ref: 'INV-001', date: '05/12/2569', book: 'PV', group: '1' });
    expect(bal(r.rows)).toBe('0.00');
    expect(r.warnings).toEqual([]);
  });
  it('ไม่จด VAT = รวม VAT ในค่าใช้จ่าย ไม่มีแถวภาษี', () => {
    const r = billToJournalRows({ bill: bill(), accounts: ['5310-01', '5320-02'] }, { ...opt, vatRegistered: false });
    expect(r.vat).toBe('expense'); expect(r.vat_reason).toContain('ไม่ได้จด');
    expect(r.rows.map((x) => x.debit)).toEqual(['1070.00', '535.00', '']);
    expect(r.rows.some((x) => x.tax)).toBe(false);
    expect(bal(r.rows)).toBe('0.00');
  });
  it('ใบกำกับอย่างย่อ / ไม่มีเลขผู้เสียภาษี = รวม VAT ในค่าใช้จ่าย พร้อมเหตุ', () => {
    expect(billToJournalRows({ bill: bill({ doc_kind: 'abbreviated_tax_invoice' }), accounts: ['5310-01', '5310-01'] }, opt).vat_reason).toContain('อย่างย่อ');
    const r = billToJournalRows({ bill: bill({ supplier: { ...bill().supplier, tax_id: null, tax_id_read: '01055' } }), accounts: ['5310-01', '5310-01'] }, opt);
    expect(r.vat).toBe('expense'); expect(r.vat_reason).toContain('13 หลัก');
    // เลข 13 หลักแต่หลักตรวจสอบไม่ตรง (AI อ่านเพี้ยน) = ไม่ลงแฟ้มภาษี · ภาษีหัก ณ ที่จ่ายเว้นเลขว่าง
    const bad = billToJournalRows({ bill: bill({ supplier: { ...bill().supplier, tax_id: '0105561234567' }, wht: { amount: '45.00', base: '1500.00', rate: '3' } }), accounts: ['5310-01', '5310-01'] }, opt);
    expect(bad.vat_reason).toContain('หลักตรวจสอบ');
    expect(bad.rows.find((x) => x.tax === 'ภงด53')?.party_tax_id).toBe('');
    expect(mapJournalImport(asTable(bad.rows), 'B').errors).toEqual([]);
  });
  it('ราคารวม VAT + ส่วนลด: ยอดก่อน VAT จากยอดรวมบิล แบ่งตามสัดส่วน', () => {
    const r = billToJournalRows({ bill: bill({ price_type: '1', lines: [{ description: 'ก', qty: '1', unit: null, unit_price: '1070', amount: '1070.00' }, { description: 'ข', qty: '1', unit: null, unit_price: '535', amount: '535.00' }], discount: '107.00', vat_amount: '98.00', total: '1498.00' }), accounts: ['5310-01', '5310-02'] }, opt);
    expect(r.base).toBe('1400.00');
    expect(r.rows.slice(0, 2).map((x) => x.debit)).toEqual(['933.33', '466.67']);
    expect(bal(r.rows)).toBe('0.00');
  });
  it('ภาษีหัก ณ ที่จ่าย: นิติบุคคล = ภ.ง.ด.53 · จ่ายสุทธิหักภาษี', () => {
    const r = billToJournalRows({ bill: bill({ wht: { amount: '45.00', base: '1500.00', rate: '3' } }), accounts: ['5310-01', '5310-01'] }, opt);
    expect(r.wht_kind).toBe('ภงด53'); expect(r.pay).toBe('1560.00');
    expect(r.rows.find((x) => x.tax === 'ภงด53')).toMatchObject({ account: '2132-03', credit: '45.00', tax_base: '1500.00', tax_rate: '3' });
    expect(bal(r.rows)).toBe('0.00');
    expect(whtFormOf('3100500123456', 'นาย ก')).toBe('ภงด3');
    expect(whtFormOf(null, 'ห้างหุ้นส่วนจำกัด ข')).toBe('ภงด53');
  });
  it('ไม่มีวันที่/ไม่มีบัญชี = เตือน (ขั้นตรวจนำเข้าแจ้งให้แก้)', () => {
    const r = billToJournalRows({ bill: bill({ doc_date: null }), accounts: ['', null] }, { ...opt, creditAccount: '' });
    expect(r.rows[0]!.date).toBe('12/12/2569');
    expect(r.warnings.join(' ')).toMatch(/ไม่มีวันที่.*บรรทัด 1.*บรรทัด 2.*บัญชีที่จ่าย/);
  });
  it('แถวที่ได้ผ่านตัวอ่านแฟ้มนำเข้าใบสำคัญจริง — ใบเดียว ภาษีซื้อหนึ่งรายการ', () => {
    const r = billToJournalRows({ bill: bill({ wht: { amount: '45.00', base: '1500.00', rate: '3' } }), accounts: ['5310-01', '5320-02'] }, opt);
    const m = mapJournalImport(asTable(r.rows), 'B');
    expect(m.errors).toEqual([]);
    expect(m.vouchers).toHaveLength(1);
    expect(m.vouchers[0]!.lines.filter((l) => l.tax).map((l) => l.tax!.kind)).toEqual(['P', 'S53']);
  });
  it('splitByWeight: เศษไปบรรทัดสุดท้าย', () => {
    expect(splitByWeight(d(100), [d(1), d(1), d(1)]).map((x) => x.toFixed(2))).toEqual(['33.33', '33.33', '33.34']);
    expect(splitByWeight(d(50), [d(0), d(0)]).map((x) => x.toFixed(2))).toEqual(['50.00', '0.00']);
  });
});
