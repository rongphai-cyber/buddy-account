/**
 * ตัวตนลูกค้าข้ามโปรแกรม (docs/23 ข้อ 8.5 / 9 C1 · เจ้าของ "ใช้ค่าแนะนำ" 09/12/2569)
 * - บุคคล: เบอร์มือถือ = ตัวตน (1 เบอร์ = 1 คนต่อบริษัท) → รหัสกลาง M<เบอร์ 10 หลัก>
 * - นิติบุคคล/ผู้ขอใบกำกับเต็มรูป: เลขผู้เสียภาษี 13 หลัก + สาขา 5 หลัก → รหัสกลาง T<เลข13><สาขา5>
 * ชื่อซ้ำกันได้ ไม่ใช่ตัวตัดสิน (ใช้เตือนเท่านั้น)
 *
 * phoneKey ต้องตรงกับฟังก์ชัน SQL md_phone_key() ใน db/spec/gen.py (ทริกเกอร์เติม md_customer.phone_key) — แก้ต้องแก้ทั้งสองที่
 */

/**
 * เบอร์โทรไทยแบบตัวเลขล้วน (ใช้ค้น/จับคู่): เอาเบอร์แรก (คั่นด้วย , ; /) ตัดเบอร์ต่อ ("ต่อ 12", "ext 5", "x5")
 * เหลือตัวเลขอย่างเดียว · +66 / 66 นำหน้า → 0 · ต้องเป็น 0 + 8–9 หลัก ไม่งั้น null
 */
export function phoneKey(input: string | null | undefined): string | null {
  const first = (input ?? '').split(/[,;/]/)[0]!.replace(/(ต่อ|ext\.?|x)\s*[0-9]+\s*$/i, '');
  const digits = first.replace(/[^0-9]/g, '');
  if (/^0[0-9]{8,9}$/.test(digits)) return digits;
  if (/^66[1-9][0-9]{7,8}$/.test(digits)) return `0${digits.slice(2)}`;
  return null;
}

/** เบอร์มือถือไทย 10 หลัก (06/08/09) — ตัวตนของลูกค้าบุคคล */
export function thaiMobile(input: string | null | undefined): { ok: true; key: string } | { ok: false; error: string } {
  const k = phoneKey(input);
  if (!k) return { ok: false, error: 'เบอร์มือถือไม่ถูกต้อง — ป้อนเบอร์มือถือไทย 10 หลัก เช่น 081-234-5678 หรือ +66 81 234 5678' };
  if (!/^0[689][0-9]{8}$/.test(k)) return { ok: false, error: `เบอร์ ${k} ไม่ใช่เบอร์มือถือ — ใช้เบอร์มือถือ 10 หลักที่ขึ้นต้นด้วย 06 08 หรือ 09 (ลูกค้าบริษัทใช้เลขผู้เสียภาษี + สาขาแทน)` };
  return { ok: true, key: k };
}

/** รหัสลูกค้ากลาง: M<เบอร์มือถือ> หรือ T<เลขผู้เสียภาษี 13 หลัก><สาขา 5 หลัก> */
export const customerCodeByPhone = (mobileKey: string) => `M${mobileKey}`;
export const customerCodeByTax = (taxId13: string, branch5: string) => `T${taxId13}${branch5}`;

/** 4 ตัวท้ายของเบอร์ (แสดงในคำเตือนชื่อซ้ำ ไม่เปิดเผยเบอร์เต็ม) */
export function phoneLast4(input: string | null | undefined): string | null {
  const d = (phoneKey(input) ?? (input ?? '').replace(/[^0-9]/g, ''));
  return d.length >= 4 ? d.slice(-4) : null;
}

const HONORIFIC = /^(คุณ|นางสาว|นาง|นาย|น\.ส\.|ด\.ช\.|ด\.ญ\.|mrs\.?|mr\.?|ms\.?|miss)\s*/i;
/** ชื่อสำหรับเทียบความคล้าย: ตัดคำนำหน้า ช่องว่าง ตัวพิมพ์ใหญ่/เล็ก */
export function nameKey(input: string | null | undefined): string {
  return (input ?? '').trim().replace(HONORIFIC, '').replace(/\s+/g, '').toLowerCase();
}

/**
 * รหัสลูกค้าที่โปรแกรมที่เชื่อมกับ Buddy ใช้ "ค้นด้วยรหัส" (ตรวจ 10/12/2569 · เปลี่ยนรหัสลูกค้า/ผู้จำหน่าย):
 * เปลี่ยนรหัสเหล่านี้แล้ว โปรแกรมนั้นจะหาลูกค้ารายเดิมไม่เจอและสร้างลูกค้าซ้ำ → ไม่ให้เปลี่ยนรหัส (แก้ช่องอื่นได้)
 * - M<เบอร์มือถือ 10 หลัก> = customers/ensure (ไม่มีทางสำรองด้วยเบอร์ — ต่างจาก T… ที่ค้นซ้ำด้วยเลขผู้เสียภาษี+สาขาได้ จึงเปลี่ยนได้)
 * - LV… = ลูกค้าผู้เช่า/เจ้าของแปลงที่โปรแกรมอสังหาฯ สร้าง · PF-… = ลูกค้าแพลตฟอร์มส่งอาหารที่ตั้งจากโปรแกรมร้านอาหาร
 * - SPA-WALKIN / SPC<เบอร์> = ลูกค้าหน้าร้านของโปรแกรมสปา · C0<เบอร์ 9 หลัก> = รหัสเบอร์โทรแบบเดิมของโปรแกรมร้านอาหาร
 * คืนคำอธิบายภาษาไทย (ไม่มีชื่อโปรแกรม — docs/18 ข้อ 5) หรือ null = เปลี่ยนได้
 */
export function linkedCustomerCode(code: string | null | undefined): string | null {
  const c = (code ?? '').trim().toUpperCase();
  if (/^M0[0-9]{9}$/.test(c)) return 'รหัสลูกค้าจากเบอร์มือถือที่โปรแกรมหน้าร้านใช้ค้นหาลูกค้า';
  if (/^C0[0-9]{9}$/.test(c) || /^SPC[0-9]{9,10}$/.test(c)) return 'รหัสลูกค้าจากเบอร์โทรที่โปรแกรมหน้าร้านใช้ค้นหาลูกค้า';
  if (c === 'SPA-WALKIN') return 'รหัสลูกค้าหน้าร้าน (ไม่ระบุชื่อ) ที่โปรแกรมหน้าร้านใช้';
  if (c.startsWith('PF-')) return 'รหัสลูกค้าแพลตฟอร์มส่งอาหารที่โปรแกรมหน้าร้านใช้';
  if (/^LV.+/.test(c)) return 'รหัสลูกค้าผู้เช่า/เจ้าของแปลงที่โปรแกรมบริหารอาคารสร้างและใช้ค้นหา';
  return null;
}
