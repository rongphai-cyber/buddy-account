import { describe, expect, it } from 'vitest';
import { paidFromTax, partyWhtFill, refillFromParty, whtFormOfParty, whtWithRate } from './party-wht.js';

// เลือกผู้จำหน่ายจากทะเบียนในหน้าต่างภาษีหัก ณ ที่จ่าย → เติมทุกช่องที่ทะเบียนมี (เจ้าของ 03/12/2569)
const COMPANY = {
  title: 'บริษัท', name: 'ขนส่งตัวอย่าง จำกัด', tax_id: '0105551234567', tax_branch_no: '00000',
  address_1: '99/1 ถนนทดสอบ', address_2: 'แขวงทดสอบ เขตทดสอบ', address_3: 'กรุงเทพมหานคร', zip_code: '10110',
  wht_form: 'S53', wht_income_desc: 'ค่าขนส่ง', wht_rate: '1.00', wht_condition: '1',
};

describe('vendor register → WHT certificate fields', () => {
  it('fills name, tax id/branch, address, form, income type, rate and condition', () => {
    expect(partyWhtFill(COMPANY)).toEqual({
      payee_name: 'บริษัท ขนส่งตัวอย่าง จำกัด', payee_tax_id: '0105551234567', payee_tax_branch_no: '00000',
      payee_address: '99/1 ถนนทดสอบ แขวงทดสอบ เขตทดสอบ กรุงเทพมหานคร 10110', form_type: 'S53', income_type: 'ค่าขนส่ง', rate: '1', condition: '1',
    });
  });

  it('leaves out what the register does not have (no income type / rate 0 / no condition)', () => {
    const f = partyWhtFill({ name: 'นายสมชาย ใจดี', tax_id: '3-1001-00123-45-6', wht_rate: '0', address_1: '1 หมู่ 2', zip_code: '' });
    expect(f).toEqual({ payee_name: 'นายสมชาย ใจดี', payee_tax_id: '3100100123456', payee_tax_branch_no: '', payee_address: '1 หมู่ 2', form_type: 'S03' });
  });

  it('title is not doubled; zip is not repeated when the address text already has it', () => {
    const f = partyWhtFill({ title: 'บริษัท', name: 'บริษัท ตัวอย่าง จำกัด', address_1: 'กรุงเทพฯ 10110', zip_code: '10110' });
    expect([f.payee_name, f.payee_address]).toEqual(['บริษัท ตัวอย่าง จำกัด', 'กรุงเทพฯ 10110']);
  });

  it('ภ.ง.ด.3 vs 53: register form first, then prefix (person / juristic), then the tax id, else 53', () => {
    expect(whtFormOfParty({ name: 'ก', wht_form: 'S03', tax_id: '0105551234567' })).toBe('S03');   // register wins
    expect(whtFormOfParty({ name: 'ก', wht_form: '53' })).toBe('S53');
    expect(whtFormOfParty({ title: 'นาย', name: 'สมชาย' })).toBe('S03');
    expect(whtFormOfParty({ name: 'นางสาวสมหญิง ใจดี' })).toBe('S03');
    expect(whtFormOfParty({ name: 'Mr. John Smith' })).toBe('S03');
    expect(whtFormOfParty({ name: 'ห้างหุ้นส่วนสามัญ ทดสอบ', tax_id: '0993000123456' })).toBe('S03');   // not juristic although the id starts with 0
    expect(whtFormOfParty({ name: 'ห้างหุ้นส่วนสามัญนิติบุคคล ทดสอบ' })).toBe('S53');
    expect(whtFormOfParty({ title: 'หจก.', name: 'ทดสอบ' })).toBe('S53');
    expect(whtFormOfParty({ name: 'ทดสอบ จำกัด (มหาชน)' })).toBe('S53');
    expect(whtFormOfParty({ name: 'Example Co., Ltd.' })).toBe('S53');
    expect(whtFormOfParty({ name: 'ร้านทดสอบ', tax_id: '1100100123456' })).toBe('S03');
    expect(whtFormOfParty({ name: 'ร้านทดสอบ', tax_id: '0105551234567' })).toBe('S53');
    expect(whtFormOfParty({ name: 'ร้านทดสอบ' })).toBe('S53');
  });

  it('choosing another vendor refills register values; keeps what the user keyed; amount untouched', () => {
    const defaults = { income_type: 'ค่าบริการ', rate: '3', condition: '1' };
    const start = { payee_name: '', income_type: 'ค่าบริการ', rate: '3', condition: '1', paid_amount: '1000.00' };
    const a = { payee_name: 'บริษัท ก จำกัด', income_type: 'ค่าขนส่ง', rate: '1' };
    const afterA = refillFromParty(start, null, a, defaults);
    expect(afterA).toEqual({ payee_name: 'บริษัท ก จำกัด', income_type: 'ค่าขนส่ง', rate: '1', condition: '1', paid_amount: '1000.00' });
    // the user edits the income type, then picks vendor B (no income type, no rate in the register)
    const edited = { ...afterA, income_type: 'ค่าขนส่งสินค้า' };
    const b = { payee_name: 'นาย ข' };
    expect(refillFromParty(edited, a, b, defaults)).toEqual({ payee_name: 'นาย ข', income_type: 'ค่าขนส่งสินค้า', rate: '3', condition: '1', paid_amount: '1000.00' });
  });
});

describe('amount paid vs tax when the rate changes (owner option a, 03/12/2569)', () => {
  it('amount derived from the voucher tax: a new rate keeps the tax and recomputes the amount', () => {
    const w = { paid_amount: paidFromTax('1579.00', '3'), rate: '3', tax_amount: '1579.00', derived: true };
    expect(w.paid_amount).toBe('52633.33');
    expect(whtWithRate(w, '5')).toEqual({ paid_amount: '31580.00', rate: '5', tax_amount: '1579.00', derived: true });
  });

  it('amount or tax keyed by the user: never rescaled, tax = amount x rate as before', () => {
    const keyed = { paid_amount: '52633.33', rate: '3', tax_amount: '1579.00', derived: false };
    expect(whtWithRate(keyed, '5')).toEqual({ paid_amount: '52633.33', rate: '5', tax_amount: '2631.67', derived: false });
  });

  it('rate empty or 0 while typing leaves the amounts alone; no tax = nothing to derive', () => {
    const w = { paid_amount: '31580.00', rate: '5', tax_amount: '1579.00', derived: true };
    expect(whtWithRate(w, '')).toEqual({ ...w, rate: '' });
    expect(whtWithRate(w, '0')).toEqual({ ...w, rate: '0' });
    expect(whtWithRate(w, '.')).toEqual({ ...w, rate: '.' });
    expect(paidFromTax('', '5')).toBe('');
    expect(paidFromTax('1579', '1.5')).toBe('105266.67');
  });
});
