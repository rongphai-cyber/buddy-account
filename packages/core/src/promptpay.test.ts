import { describe, expect, it } from 'vitest';
import { crc16ccitt, formatPromptPayId, parsePromptPayId, promptPayIdError, promptPayPayload } from './promptpay.js';
import { qrEncode } from './qr.js';

/** แยกข้อความ EMVCo เป็นแท็ก (ใช้ตรวจโครงสร้าง) */
function tags(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < s.length;) { const t = s.slice(i, i + 2), n = Number(s.slice(i + 2, i + 4)); out[t] = s.slice(i + 4, i + 4 + n); i += 4 + n; }
  return out;
}

describe('QR พร้อมเพย์ (EMVCo)', () => {
  it('CRC-16/CCITT-FALSE ค่าตรวจสอบมาตรฐาน', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
    expect(crc16ccitt('')).toBe('FFFF');
  });

  it('ตรงกับตัวอย่างที่เผยแพร่ (เบอร์ 000-000-0000 ไม่มียอด)', () => {
    expect(promptPayPayload('000-000-0000')).toBe('00020101021129370016A000000677010111011300660000000005802TH530376463048956');
  });

  it('เบอร์มือถือ + ยอดเงิน = QR ใช้ครั้งเดียว ยอดทศนิยม 2 ตำแหน่ง', () => {
    const p = promptPayPayload('081-234-5678', '75000')!;
    const t = tags(p);
    expect(t['00']).toBe('01');
    expect(t['01']).toBe('12');
    expect(t['29']).toBe('0016A000000677010111' + '0113' + '0066812345678');
    expect(t['58']).toBe('TH');
    expect(t['53']).toBe('764');
    expect(t['54']).toBe('75000.00');
    expect(p.slice(-8, -4)).toBe('6304');
    expect(p.slice(-4)).toBe(crc16ccitt(p.slice(0, -4)));
  });

  it('เลขประจำตัวผู้เสียภาษี 13 หลัก = แท็ก 02 · e-Wallet 15 หลัก = แท็ก 03', () => {
    const tax = tags(promptPayPayload('0-1055-61234-56-0', '1234.5')!);
    expect(tax['29']).toBe('0016A00000067701011102130105561234560');
    expect(tax['54']).toBe('1234.50');
    expect(tags(promptPayPayload('123456789012345')!)['29']).toBe('0016A000000677010111' + '0315123456789012345');
  });

  it('ยอดว่าง/ศูนย์ = QR ไม่มียอด · ยอดติดลบหรือพร้อมเพย์ผิด = ไม่สร้าง', () => {
    expect(tags(promptPayPayload('0812345678', '0.00')!)['01']).toBe('11');
    expect(tags(promptPayPayload('0812345678', null)!)['54']).toBeUndefined();
    expect(promptPayPayload('0812345678', '-1')).toBeNull();
    expect(promptPayPayload('', '100')).toBeNull();
    expect(promptPayPayload('0105561234567', '100')).toBeNull(); // หลักตรวจสอบผิด
  });

  it('ตรวจและแสดงเลขพร้อมเพย์', () => {
    expect(parsePromptPayId('081 234 5678')).toEqual({ kind: 'phone', value: '0812345678' });
    expect(parsePromptPayId('8123456789')).toBeNull();
    expect(promptPayIdError('')).toBeNull();
    expect(promptPayIdError('0812345678')).toBeNull();
    expect(promptPayIdError('08123')).toContain('ป้อนมา 5 หลัก');
    expect(promptPayIdError('0105561234567')).toContain('หลักตรวจสอบไม่ตรง');
    expect(promptPayIdError('081-abc')).toContain('ตัวเลขเท่านั้น');
    expect(formatPromptPayId('0812345678')).toBe('081-234-5678');
    expect(formatPromptPayId('0105561234560')).toBe('0-1055-61234-56-0');
  });

  it('ข้อความยาวพอทำเป็นภาพ QR ได้ (qrEncode)', () => {
    const p = promptPayPayload('0105561234560', '9999999.99')!;
    expect(qrEncode(p).size).toBeGreaterThan(20);
  });
});
