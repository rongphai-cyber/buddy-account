/**
 * เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn — เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย")
 * กฎที่ไม่ขึ้นกับฐานข้อมูล: แปลง base64url · อ่าน authenticatorData · ตรวจ clientDataJSON · ชื่อเครื่อง
 * (ตรวจลายเซ็นอยู่ที่เซิร์ฟเวอร์ด้วย node:crypto — ไม่ใช้ไลบรารีภายนอก)
 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function bytesToB64url(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    if (i + 1 < b.length) out += B64[(n >> 6) & 63]!;
    if (i + 2 < b.length) out += B64[n & 63]!;
  }
  return out;
}

/** base64 หรือ base64url → ไบต์ · ตัวอักษรนอกชุด = null */
export function b64urlToBytes(s: string): Uint8Array | null {
  const t = s.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (/[^A-Za-z0-9_-]/.test(t) || t.length % 4 === 1) return null;
  const out: number[] = [];
  let bits = 0, val = 0;
  for (const ch of t) {
    val = (val << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((val >> bits) & 255); }
  }
  return new Uint8Array(out);
}

export interface AuthData {
  rpIdHash: Uint8Array;
  flags: number;
  /** ผู้ใช้อยู่ที่เครื่อง (แตะ) */
  up: boolean;
  /** ยืนยันตัวผู้ใช้แล้ว (นิ้ว/ใบหน้า/PIN ของเครื่อง) */
  uv: boolean;
  signCount: number;
  /** มีเฉพาะตอนผูกกุญแจ (attested credential data) */
  credentialId: Uint8Array | null;
}

/** authenticatorData: rpIdHash 32 · flags 1 · signCount 4 · [aaguid 16 · credIdLen 2 · credId · กุญแจ COSE] */
export function parseAuthData(b: Uint8Array): AuthData | null {
  if (b.length < 37) return null;
  const flags = b[32]!;
  const signCount = ((b[33]! << 24) >>> 0) + (b[34]! << 16) + (b[35]! << 8) + b[36]!;
  let credentialId: Uint8Array | null = null;
  if (flags & 0x40) {
    if (b.length < 55) return null;
    const len = (b[53]! << 8) | b[54]!;
    if (len < 1 || b.length < 55 + len) return null;
    credentialId = b.slice(55, 55 + len);
  }
  return { rpIdHash: b.slice(0, 32), flags, up: !!(flags & 0x01), uv: !!(flags & 0x04), signCount, credentialId };
}

/** ที่อยู่เว็บที่ใช้ passkey ได้: https ทุกชื่อ · http เฉพาะ localhost (ทดสอบในเครื่อง) — คืนชื่อเว็บ (rp id) หรือ null */
export function rpIdOfOrigin(origin: string | null | undefined): string | null {
  if (!origin) return null;
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if (u.origin !== origin.replace(/\/+$/, '')) return null;
  const host = u.hostname.toLowerCase();
  if (u.protocol === 'https:' && host.includes('.') && !/^[\d.]+$/.test(host)) return host;
  if (u.protocol === 'http:' && (host === 'localhost' || host.endsWith('.localhost'))) return host;
  return null;
}

/** ตรวจ clientDataJSON — คืนข้อความผิดพลาด หรือ null เมื่อถูกต้อง */
export function checkClientData(json: string, want: { type: 'webauthn.create' | 'webauthn.get'; challenge: string; rpId: string }): string | null {
  let c: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try { c = JSON.parse(json); } catch { return 'ข้อมูลจากมือถือไม่ถูกต้อง'; }
  if (c.type !== want.type) return 'ชนิดคำขอไม่ถูกต้อง';
  if (typeof c.challenge !== 'string' || c.challenge.replace(/=+$/, '') !== want.challenge) return 'คำขอหมดอายุหรือไม่ตรงกัน — ลองใหม่อีกครั้ง';
  if (c.crossOrigin === true) return 'ใช้ได้เฉพาะหน้าเว็บของโปรแกรมโดยตรง';
  const rp = rpIdOfOrigin(typeof c.origin === 'string' ? c.origin : null);
  if (!rp || rp !== want.rpId) return 'กุญแจนี้ผูกกับเว็บอื่น — เข้าที่ที่อยู่เว็บเดิมของโปรแกรม';
  return null;
}

/** ชื่อเครื่องจาก User-Agent (ผู้ใช้เห็นในรายการ "มือถือที่ผูกไว้") */
export function passkeyDeviceName(ua: string | null | undefined): string {
  const s = ua ?? '';
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : 'เครื่องนี้';
  const br = /EdgA?\//.test(s) ? 'Edge' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Line\//.test(s) ? 'LINE' : /FBAN|FBAV/.test(s) ? 'Facebook' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /CriOS|Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  return br ? `${os} · ${br}` : os;
}
