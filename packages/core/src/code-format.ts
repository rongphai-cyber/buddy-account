/**
 * รูปแบบรหัส (ทะเบียนทรัพย์สิน ฯลฯ) — บอกผู้ใช้ว่ารหัสต้องเป็นอย่างไร และใส่ตัวคั่นให้เองระหว่างพิมพ์ (เจ้าของ 15/12/2569
 * "รหัสทรัพย์สินค้าจะมีคำอธิบายให้ผู้ใช้รู้ว่ารูปแบบรหัสที่กำหนดไว้ต้องมีอย่างไร ... ถ้ามีเครื่องหมาย - ก็แสดงให้กรอกได้เลย")
 * สัญลักษณ์แบบเดียวกับรูปแบบรหัสสินค้า (fitsMask): 9 = ตัวเลข 1 หลัก · ! = ตัวอักษรหรือตัวเลข 1 ตัว (เป็นตัวพิมพ์ใหญ่) · X = ตัวอักษรหรือตัวเลข 1 ตัว
 * อื่น ๆ = ตัวคงที่ (ตัวคั่น "-" "/" หรืออักษรนำหน้า) ต้องตรงตัว ระบบใส่ให้เองระหว่างพิมพ์
 */
export interface CodeFormat { pattern: string; example: string; source: 'setting' | 'codes' }

const isSlot = (m: string | undefined) => m === '9' || m === '!' || m === 'X' || m === 'x';
/** รูปแบบที่ไม่บังคับอะไร (ว่าง หรือ !/X ล้วน = ค่าเริ่มต้น) */
export const isFreeMask = (mask: string | null | undefined) => !mask || /^[!Xx]*$/.test(mask);

/**
 * เรียนรูปแบบจากรหัสที่มีอยู่ (ใหม่ก่อน): จัดกลุ่มตามรูปร่าง (ตัวเลข/ตัวอักษร/ตัวคั่น) เลือกกลุ่มที่ใช้มากที่สุด (เท่ากัน = กลุ่มของรหัสล่าสุด)
 * ตัวเลข = 9 เสมอ (ปี/หมวดเปลี่ยนได้) · ตัวอักษรที่ทุกรหัสเหมือนกัน = ตัวคงที่ · ต่างกัน = ! · ต้องมีตัวคั่นหรือตัวคงที่อย่างน้อย 1 ตัว ไม่งั้นไม่มีอะไรให้ช่วย
 */
export function learnCodePattern(codes: Array<string | null | undefined>): { pattern: string; example: string } | null {
  const list = codes.map((c) => String(c ?? '').trim().toUpperCase()).filter((c) => c && c.length <= 30);
  const shape = (c: string) => [...c].map((ch) => (/\d/.test(ch) ? '9' : /[A-Z฀-๿]/.test(ch) ? 'A' : ch)).join('');
  const groups = new Map<string, string[]>();
  for (const c of list) { const k = shape(c); groups.set(k, [...(groups.get(k) ?? []), c]); }
  let best: string | null = null;
  for (const [k, v] of groups) if (!best || v.length > groups.get(best)!.length) best = k;
  if (!best) return null;
  const same = groups.get(best)!;
  const pattern = [...best].map((m, i) => (m === '9' ? '9' : m === 'A' ? (same.every((c) => c[i] === same[0]![i]) ? same[0]![i]! : '!') : m)).join('');
  if (![...pattern].some((m) => !isSlot(m))) return null;
  return { pattern, example: same[0]! };
}

/** รูปแบบรหัสที่ใช้: ตั้งไว้ที่ค่าตั้งต้น (ไม่ใช่ค่าเริ่มต้น !!!!) > เรียนจากรหัสที่มี > ไม่มี */
export function codeFormat(mask: string | null | undefined, codes: Array<string | null | undefined>, next = ''): CodeFormat | null {
  if (!isFreeMask(mask)) {
    const ex = codes.map((c) => String(c ?? '').toUpperCase()).find((c) => c && fitsPattern(mask!, c)) ?? next;
    return { pattern: mask!, example: ex || maskExample(mask!), source: 'setting' };
  }
  const l = learnCodePattern(codes);
  return l ? { ...l, source: 'codes' } : null;
}

/** รหัสตรงรูปแบบครบทุกตำแหน่ง (ใช้เลือกตัวอย่าง — การตรวจตอนบันทึกใช้ fitsMask ที่ยอมให้สั้นกว่าได้) */
export function fitsPattern(pattern: string, code: string): boolean {
  if (code.length !== pattern.length) return false;
  return [...pattern].every((m, i) => (m === '9' ? /\d/.test(code[i]!) : isSlot(m) ? !/\s/.test(code[i]!) : code[i] === m));
}
/**
 * ตัวอย่างรหัสตามรูปแบบ (หน้าค่าเริ่มต้น — เปลี่ยนรูปแบบแล้วเห็นตัวอย่างทันที): รหัสที่มีอยู่ที่ตรงรูปแบบ (ล่าสุดก่อน) > สร้างจากรูปแบบ
 * สร้างเอง: กลุ่มตัวเลขสุดท้าย = ลำดับ 0…01 · กลุ่มตัวเลขอื่น = 1 2 3 … · ! / X = A B C … (เช่น !-99-!-999 → A-12-B-001)
 */
export function maskExample(pattern: string, samples: Array<string | null | undefined> = []): string {
  if (!pattern) return '';
  const hit = samples.map((c) => String(c ?? '').toUpperCase()).find((c) => c && fitsPattern(pattern, c));
  if (hit) return hit;
  let lastDigit = -1;
  for (let i = pattern.length - 1; i >= 0; i--) if (pattern[i] === '9') { lastDigit = i; break; }
  let lastStart = lastDigit;
  while (lastStart > 0 && pattern[lastStart - 1] === '9') lastStart--;
  let n = 0, a = 0;
  return [...pattern].map((m, i) => {
    if (m === '9') return lastDigit >= 0 && i >= lastStart && i <= lastDigit ? (i === lastDigit ? '1' : '0') : String(++n % 10);
    if (isSlot(m)) return String.fromCharCode(65 + (a++ % 26));
    return m;
  }).join('');
}

/** คำอธิบายรูปแบบสำหรับหน้าจอ เช่น "F-99-9-999 (9 = ตัวเลข)" */
export function describePattern(pattern: string): string {
  const legend = [pattern.includes('9') ? '9 = ตัวเลข' : '', /[!Xx]/.test(pattern) ? '! = ตัวอักษรหรือตัวเลข' : ''].filter(Boolean).join(' · ');
  return legend ? `${pattern} (${legend})` : pattern;
}

/**
 * พิมพ์ต่อท้ายในช่องที่มีรูปแบบ: ใส่ตัวคงที่ (ตัวคั่น "-" อักษรนำหน้า) ให้เอง — พิมพ์ตัวคั่นเองก็ได้ ไม่ซ้ำ
 * หลังตัวสุดท้ายที่พิมพ์ ถ้าตำแหน่งถัดไปเป็นตัวคงที่ ใส่ให้เลย (พร้อมพิมพ์ส่วนถัดไป) · ยาวเกินรูปแบบ = ตัดทิ้ง
 */
export function maskTyping(pattern: string, text: string): string {
  if (!pattern) return text;
  let out = '';
  for (const ch of text) {
    if (out.length >= pattern.length) break;
    let used = false;
    while (out.length < pattern.length && !isSlot(pattern[out.length])) {
      const lit = pattern[out.length]!;
      out += lit;
      if (ch.toUpperCase() === lit.toUpperCase()) { used = true; break; }
    }
    if (!used && out.length < pattern.length) out += ch;
  }
  while (out.length < pattern.length && !isSlot(pattern[out.length])) out += pattern[out.length];
  return out;
}
/** ตัวคงที่ต้นรหัส (เติมให้เมื่อช่องว่าง เช่น "F-") */
export const patternLead = (pattern: string) => maskTyping(pattern, '');
