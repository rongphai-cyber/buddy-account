/**
 * ผู้ใช้ที่ออนไลน์อยู่ (HANDOFF 214 · เจ้าของ 30/11/2569 "Admin ระบบสามารถเช็คได้หรือไม่ว่าใครออนไลน์อยู่ (ใช้งานอยู่เมนูไหน)")
 * หน้าจอแจ้งที่อยู่หน้าที่เปิด → เซิร์ฟเวอร์แปลงเป็นรหัสเมนูด้วย presenceMenu แล้วเก็บเฉพาะรหัส (ไม่เก็บที่อยู่ เลขที่เอกสาร หรือ query)
 * ผู้ให้บริการเห็นชื่อเมนู (presenceMenuInfo) ไม่เห็นที่อยู่หน้าจอ — /sa/invoices/<id> = "ขายเงินเชื่อ / ขายเงินสด"
 */
import { flattenMenu, menuForPath } from './menu.js';

/** ออนไลน์ = ใช้งานภายใน 5 นาที (session ยังไม่ออกจากระบบ) */
export const ONLINE_MINUTES = 5;
/** ไม่ได้ใช้งานสักพัก = 5–15 นาที (แสดงสีเทา) · เกินนี้ไม่แสดงในรายการ */
export const IDLE_MINUTES = 15;
/** หน้าจอแจ้งว่ายังใช้งานอยู่ทุก 60 วินาที ขณะแท็บแสดงอยู่ (ซ่อนแท็บ = หยุด) */
export const PRESENCE_HEARTBEAT_SECONDS = 60;
/**
 * เซิร์ฟเวอร์ข้ามการเขียนเมื่อเมนูเดิมและเพิ่งเขียนไปไม่ถึง 55 วินาที (หนึ่งรอบแจ้ง 60 วินาที ลบเวลาที่ตัวจับเวลาของเบราว์เซอร์คลาดได้)
 * — ไม่ใช่ 60 พอดี เพราะรอบที่มาถึงเร็วกว่ากำหนดเสี้ยววินาทีจะถูกข้าม แล้วเวลาใช้งานล่าสุดค้างไป 2 นาที
 */
export const PRESENCE_MIN_WRITE_SECONDS = 55;

/** หน้าที่ไม่ใช่เมนู แต่บอกได้ว่าผู้ใช้อยู่ตรงไหน */
export const PRESENCE_PAGES: Readonly<Record<string, string>> = { HOME: 'หน้าแรก', PRINT: 'หน้าพิมพ์เอกสาร' };

/**
 * ที่อยู่หน้าจอ → รหัสเมนูที่จะเก็บ (ไม่ใช่หน้าของเมนูใด = null)
 * ตัด query/hash ออกก่อน · ส่วนท้ายของที่อยู่ (รหัสเอกสาร) ไม่ถูกเก็บ เพราะคืนเฉพาะรหัสเมนูจาก menu.ts
 */
export function presenceMenu(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  const p = path.split(/[?#]/)[0]!.trim();
  if (!p.startsWith('/') || p.length > 300) return null;
  if (p === '/' || p === '') return 'HOME';
  if (p.startsWith('/print/')) return 'PRINT';
  return menuForPath(p);
}

const FLAT = flattenMenu();
const BY_CODE = new Map(FLAT.map((m) => [m.code, m]));
/** ชื่อเมนู + กลุ่มเมนูจากบนลงล่าง (เช่น ['การเงิน', 'ลูกหนี้']) จากรหัสที่เก็บไว้ — รหัสที่ไม่รู้จัก = null · หน้าจอแสดงทีละคำ (แปลภาษาได้) */
export function presenceMenuInfo(code: string | null | undefined): { label: string; groups: string[] } | null {
  if (!code) return null;
  if (PRESENCE_PAGES[code]) return { label: PRESENCE_PAGES[code]!, groups: [] };
  const it = BY_CODE.get(code);
  if (!it) return null;
  const groups: string[] = [];
  for (let p = it.parent; p; p = BY_CODE.get(p)?.parent) { const g = BY_CODE.get(p); if (g) groups.unshift(g.label); }
  return { label: it.label, groups };
}

type When = string | number | Date;
const ms = (v: When) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v));
/** สถานะจากเวลาใช้งานล่าสุด: online ≤ 5 นาที · idle ≤ 15 นาที · null = ไม่แสดง */
export function presenceState(lastSeen: When | null | undefined, now: When = Date.now()): 'online' | 'idle' | null {
  if (lastSeen === null || lastSeen === undefined || lastSeen === '') return null;
  const t = ms(lastSeen), n = ms(now);
  if (!Number.isFinite(t) || !Number.isFinite(n)) return null;
  const min = (n - t) / 60_000;
  if (min <= ONLINE_MINUTES) return 'online';
  if (min <= IDLE_MINUTES) return 'idle';
  return null;
}

/** อุปกรณ์จากชื่อเบราว์เซอร์ที่เก็บตอนเข้าระบบ — มือถือ/แท็บเล็ต = mobile · อื่น ๆ = desktop (ไม่ส่งชื่อเบราว์เซอร์ให้ผู้ให้บริการ) */
export function deviceKind(userAgent: string | null | undefined): 'mobile' | 'desktop' {
  return /Mobi|Android|iPhone|iPad|iPod|Windows Phone|Tablet/i.test(userAgent ?? '') ? 'mobile' : 'desktop';
}

/** "เมื่อสักครู่" · "2 นาทีที่แล้ว" · "1 ชม. 5 นาทีที่แล้ว" — ช่วงเวลาตั้งแต่ใช้งานล่าสุด */
export function agoText(from: When, now: When = Date.now()): string {
  const t = ms(from), n = ms(now);
  if (!Number.isFinite(t) || !Number.isFinite(n)) return '—';
  const min = Math.floor(Math.max(0, n - t) / 60_000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} ชม. ${m} นาทีที่แล้ว` : `${h} ชม.ที่แล้ว`;
}

/**
 * ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (เจ้าของ 16/12/2569 "พนักงานลืมปิด หรือ logout โปรแกรม จะมีผลอย่างไร ... มีวิธีจัดการอย่างไร" → "ทำต่อเลย")
 * ผู้ดูแลระบบของลูกค้าเลือกจำนวนนาที (sys_tenant.idle_logout_minutes · 0 = ไม่ออกเอง ใช้ได้ครบ 12 ชม. ตามเดิม)
 * "ใช้งาน" = ขยับเมาส์ คลิก กดแป้น แตะจอ เลื่อนหน้า ในแท็บใดแท็บหนึ่งของ Buddy — ตัวจับเวลาแจ้งทุก 60 วินาทีเฉย ๆ ไม่นับ
 */
export const IDLE_LOGOUT_DEFAULT = 60;
export const IDLE_LOGOUT_CHOICES = [15, 30, 60, 120, 240, 480, 0] as const;
/** เตือนก่อนออก 60 วินาที (กดใช้งานต่อ/ขยับเมาส์ = นับใหม่) */
export const IDLE_WARN_SECONDS = 60;
/** เซิร์ฟเวอร์ปิด session เมื่อเกินเวลาที่ตั้ง + 2 นาที (เผื่อรอบแจ้งของหน้าจอ) — กันเครื่องที่ปิดฝา/ปิดเบราว์เซอร์ค้างไว้ */
export const IDLE_SERVER_GRACE_SECONDS = 120;
export const validIdleMinutes = (m: number) => (IDLE_LOGOUT_CHOICES as readonly number[]).includes(m);
/** หน้าจอ: ok = ใช้งานอยู่ · warn = ขึ้นเตือน (เหลือ ≤ 60 วินาที) · out = ออกจากระบบ · minutes 0 = ไม่ออกเอง */
export function idleState(lastActive: When, now: When, minutes: number): { state: 'ok' | 'warn' | 'out'; secondsLeft: number } {
  if (!minutes || minutes <= 0) return { state: 'ok', secondsLeft: Infinity };
  const left = Math.ceil((minutes * 60_000 - (ms(now) - ms(lastActive))) / 1000);
  if (!Number.isFinite(left)) return { state: 'ok', secondsLeft: Infinity };
  if (left <= 0) return { state: 'out', secondsLeft: 0 };
  return { state: left <= IDLE_WARN_SECONDS ? 'warn' : 'ok', secondsLeft: left };
}
