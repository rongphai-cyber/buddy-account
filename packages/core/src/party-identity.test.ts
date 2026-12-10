import { describe, it, expect } from 'vitest';
import { customerCodeByPhone, customerCodeByTax, linkedCustomerCode, nameKey, phoneKey, phoneLast4, thaiMobile } from './party-identity.js';

/** ชุดเดียวกับที่ทดสอบ API เทียบกับฟังก์ชัน SQL md_phone_key() — ต้องให้ผลตรงกัน */
const PHONE_KEY_CASES: Array<[string | null, string | null]> = [
  ['081-234-5678', '0812345678'],
  ['+66 81 234 5678', '0812345678'],
  ['66812345678', '0812345678'],
  ['(081) 234 5678', '0812345678'],
  ['02-123-4567', '021234567'],
  ['02-123-4567 ต่อ 12', '021234567'],
  ['02-123-4567 ext. 5', '021234567'],
  ['081-234-5678, 02-111-2222', '0812345678'],
  ['081-234-5678 / 089-999-0000', '0812345678'],
  ['1234', null],
  ['', null],
  [null, null],
  ['0812345678901', null],
];

describe('party identity (docs/23 C1)', () => {
  it('normalises Thai phone numbers to digits (first number, no extension, +66 → 0)', () => {
    for (const [i, o] of PHONE_KEY_CASES) expect([i, phoneKey(i)]).toEqual([i, o]);
  });
  it('accepts only Thai mobiles as a person identity', () => {
    expect(thaiMobile('+66 91 234 5678')).toEqual({ ok: true, key: '0912345678' });
    expect(thaiMobile('06-1234-5678')).toEqual({ ok: true, key: '0612345678' });
    const land = thaiMobile('02-123-4567');
    expect(land.ok).toBe(false);
    expect(!land.ok && land.error).toMatch(/ไม่ใช่เบอร์มือถือ.*เลขผู้เสียภาษี/);
    expect(!thaiMobile('12').ok && (thaiMobile('12') as { error: string }).error).toMatch(/10 หลัก เช่น 081-234-5678/);
  });
  it('builds canonical codes that fit code20', () => {
    expect(customerCodeByPhone('0812345678')).toBe('M0812345678');
    expect(customerCodeByTax('0105560000019', '00000')).toBe('T010556000001900000');
    expect(customerCodeByTax('0105560000019', '00000').length).toBeLessThanOrEqual(20);
  });
  it('shows only the last 4 digits and compares names without honorifics/spaces', () => {
    expect(phoneLast4('081-234-5678')).toBe('5678');
    expect(phoneLast4('12')).toBeNull();
    expect(phoneLast4(null)).toBeNull();
    expect(nameKey('คุณ สมชาย  ใจดี')).toBe('สมชายใจดี');
    expect(nameKey('นางสาวสมหญิง')).toBe('สมหญิง');
    expect(nameKey(' Mr. John Smith ')).toBe('johnsmith');
  });
});

describe('linkedCustomerCode (rename guard)', () => {
  it('blocks codes other programs look up by code, allows the rest', () => {
    for (const c of ['M0812345678', 'm0912345678', 'C0812345678', 'SPC0812345678', 'SPA-WALKIN', 'PF-GRAB', 'LV0001']) expect([c, linkedCustomerCode(c)]).toEqual([c, expect.any(String)]);
    for (const c of ['C-020', 'BKK-01', 'T010556200001800000', 'M001', 'C001', 'ก-001', '', null]) expect([c, linkedCustomerCode(c)]).toEqual([c, null]);
  });
});
