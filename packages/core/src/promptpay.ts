import { d, type MoneyInput } from './money.js';
import { formatTaxId, taxIdCheckDigit } from './taxid.js';

/**
 * QR พร้อมเพย์สำหรับสแกนจ่าย (เจ้าของ 07/12/2569 — กล่องรายละเอียดการชำระเงินในใบแจ้งหนี้)
 * รูปแบบ Thai QR Payment (EMVCo Merchant Presented Mode) ที่แอปธนาคารไทยทุกแอปอ่านได้ — สร้างในโปรแกรม ไม่เรียกบริการภายนอก
 * - 00 รุ่นรูปแบบ "01" · 01 "11" = QR ใช้ซ้ำได้ (ไม่มียอด) / "12" = ใช้ครั้งเดียว (มียอดเงิน)
 * - 29 ข้อมูลพร้อมเพย์: 00 AID A000000677010111 · 01 เบอร์มือถือ (0066 + เลขไม่มี 0 นำ 13 หลัก) · 02 เลขประจำตัวผู้เสียภาษี/บัตรประชาชน 13 หลัก · 03 e-Wallet 15 หลัก
 * - 58 ประเทศ TH · 53 สกุลเงิน 764 (บาท) · 54 ยอดเงิน (ทศนิยม 2 ตำแหน่ง) · 63 CRC-16/CCITT-FALSE ของข้อความทั้งหมดรวม "6304"
 * QR ทำเป็นภาพด้วย qrEncode (qr.ts) — ตัวอักษรในข้อความเป็น ASCII ทั้งหมด
 */
export type PromptPayKind = 'phone' | 'tax_id' | 'ewallet';
export interface PromptPayTarget { kind: PromptPayKind; value: string }

const AID = 'A000000677010111';
const tlv = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021 · เริ่ม 0xFFFF) — คืน 4 หลักฐานสิบหกตัวใหญ่ */
export function crc16ccitt(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= (s.charCodeAt(i) & 0xff) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * แยกชนิดพร้อมเพย์จากที่ผู้ใช้ป้อน (ตัด - เว้นวรรค): เบอร์มือถือ 10 หลักขึ้นต้น 0 · เลขผู้เสียภาษี/บัตรประชาชน 13 หลัก (หลักตรวจสอบถูก) · e-Wallet 15 หลัก
 * ไม่ถูกต้อง = null
 */
export function parsePromptPayId(raw: string | null | undefined): PromptPayTarget | null {
  const v = (raw ?? '').replace(/[\s-]/g, '');
  if (!/^\d+$/.test(v)) return null;
  if (v.length === 10 && v.startsWith('0')) return { kind: 'phone', value: v };
  if (v.length === 13 && taxIdCheckDigit(v.slice(0, 12)) === Number(v[12])) return { kind: 'tax_id', value: v };
  if (v.length === 15) return { kind: 'ewallet', value: v };
  return null;
}

/** ข้อความผิดพลาดภาษาไทยบอกวิธีแก้ (ว่าง = ไม่ใช้พร้อมเพย์ ไม่ผิด) */
export function promptPayIdError(raw: string | null | undefined): string | null {
  const v = (raw ?? '').replace(/[\s-]/g, '');
  if (!v) return null;
  if (parsePromptPayId(v)) return null;
  if (!/^\d+$/.test(v)) return 'พร้อมเพย์ป้อนเป็นตัวเลขเท่านั้น — เบอร์มือถือ 10 หลัก หรือเลขประจำตัวผู้เสียภาษี 13 หลัก';
  if (v.length === 13) return 'เลขประจำตัวผู้เสียภาษีของพร้อมเพย์ไม่ถูกต้อง (หลักตรวจสอบไม่ตรง) — ตรวจเลข 13 หลักอีกครั้ง';
  return `พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลักขึ้นต้นด้วย 0 หรือเลขประจำตัวผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก (ป้อนมา ${v.length} หลัก)`;
}

/** แสดงเลขพร้อมเพย์ให้อ่านง่าย: 081-234-5678 · 0-1055-61234-56-7 · e-Wallet ตามที่ป้อน */
export function formatPromptPayId(raw: string | null | undefined): string {
  const t = parsePromptPayId(raw);
  if (!t) return (raw ?? '').trim();
  if (t.kind === 'phone') return `${t.value.slice(0, 3)}-${t.value.slice(3, 6)}-${t.value.slice(6)}`;
  if (t.kind === 'tax_id') return formatTaxId(t.value);
  return t.value;
}

/**
 * ข้อความใน QR พร้อมเพย์ — amount ว่าง/ศูนย์ = QR ไม่มียอด (ผู้จ่ายป้อนยอดเอง)
 * พร้อมเพย์ไม่ถูกต้อง หรือยอดติดลบ = null (ไม่พิมพ์ QR)
 */
export function promptPayPayload(id: string | null | undefined, amount?: MoneyInput): string | null {
  const t = parsePromptPayId(id);
  if (!t) return null;
  const amt = amount === null || amount === undefined || amount === '' ? null : d(amount);
  if (amt && (amt.isNaN() || amt.isNegative())) return null;
  const withAmount = !!amt && !amt.isZero();
  const target = t.kind === 'phone' ? tlv('01', `0066${t.value.slice(1)}`) : t.kind === 'tax_id' ? tlv('02', t.value) : tlv('03', t.value);
  // ลำดับแท็กเดียวกับ QR พร้อมเพย์ที่ใช้กันทั่วไป (00 01 29 58 53 54 63)
  const body = tlv('00', '01') + tlv('01', withAmount ? '12' : '11') + tlv('29', tlv('00', AID) + target)
    + tlv('58', 'TH') + tlv('53', '764') + (withAmount ? tlv('54', amt!.toFixed(2)) : '') + '6304';
  return body + crc16ccitt(body);
}
