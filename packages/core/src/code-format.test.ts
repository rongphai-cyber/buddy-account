import { describe, expect, it } from 'vitest';
import { codeFormat, describePattern, isFreeMask, learnCodePattern, maskExample, maskTyping, patternLead } from './code-format.js';

describe('รูปแบบรหัสทรัพย์สิน (เจ้าของ 15/12/2569)', () => {
  it('เรียนจากรหัสที่มี: ตัวเลข = 9 · อักษรเหมือนกันทุกตัว = คงที่ · ต่างกัน = !', () => {
    expect(learnCodePattern(['F-69-4-007', 'F-69-4-006', 'F-68-2-015'])).toEqual({ pattern: 'F-99-9-999', example: 'F-69-4-007' });
    expect(learnCodePattern(['FA-FUR-003', 'FA-COM-001', 'FA-VEH-002'])?.pattern).toBe('FA-!!!-999');
    // กลุ่มที่ใช้มากที่สุดชนะ · รหัสแปลก 1 ตัวไม่เปลี่ยนรูปแบบ
    expect(learnCodePattern(['X1', 'F-69-4-007', 'F-69-4-006'])?.pattern).toBe('F-99-9-999');
    // ไม่มีตัวคั่น/ตัวคงที่ = ไม่มีอะไรช่วยได้
    expect(learnCodePattern(['00012', '00013'])).toBeNull();
    expect(learnCodePattern([])).toBeNull();
  });
  it('ค่าตั้งต้นที่กำหนดรูปแบบไว้ชนะรหัสที่มี · ค่าเริ่มต้น !!!! = ไม่บังคับ', () => {
    expect(isFreeMask('!!!!!!!!!!!!!!')).toBe(true);
    expect(isFreeMask('F-99-999')).toBe(false);
    expect(codeFormat('F-99-999', ['A-1', 'F-69-001'])).toEqual({ pattern: 'F-99-999', example: 'F-69-001', source: 'setting' });
    expect(codeFormat('F-99-999', [])?.example).toBe('F-12-001');
    expect(codeFormat('!!!!!!!!!!!!!!', ['F-69-4-007'])).toMatchObject({ pattern: 'F-99-9-999', source: 'codes' });
    expect(codeFormat(null, [])).toBeNull();
    expect(describePattern('F-99-9-999')).toBe('F-99-9-999 (9 = ตัวเลข)');
    expect(describePattern('FA-!!!-999')).toBe('FA-!!!-999 (9 = ตัวเลข · ! = ตัวอักษรหรือตัวเลข)');
  });
  it('ตัวอย่างจากรูปแบบ (หน้าค่าเริ่มต้น): รหัสที่มีที่ตรงรูปแบบก่อน ไม่มีก็สร้างเอง', () => {
    expect(maskExample('!-99-!-999')).toBe('A-12-B-001');
    expect(maskExample('!-99-!-999', ['PC-0001', 'F-69-4-007'])).toBe('F-69-4-007');
    expect(maskExample('9999-99')).toBe('1234-01');
    expect(maskExample('99-!!!!-!!!!!!')).toBe('01-ABCD-EFGHIJ');   // กลุ่มตัวเลขเดียว = ลำดับ
    expect(maskExample('')).toBe('');
  });
  it('พิมพ์แล้วใส่ตัวคั่นให้เอง — พิมพ์ตัวคั่นเองก็ไม่ซ้ำ', () => {
    expect(patternLead('F-99-9-999')).toBe('F-');
    expect(maskTyping('F-99-9-999', 'F-6')).toBe('F-6');
    expect(maskTyping('F-99-9-999', 'F-69')).toBe('F-69-');
    expect(maskTyping('F-99-9-999', '6947')).toBe('F-69-4-7');
    expect(maskTyping('F-99-9-999', 'F-69-4-007')).toBe('F-69-4-007');
    expect(maskTyping('F-99-9-999', 'F-69-4-0071')).toBe('F-69-4-007');
    expect(maskTyping('FA-!!!-999', 'COM1')).toBe('FA-COM-1');
    expect(maskTyping('', 'abc')).toBe('abc');
  });
});
