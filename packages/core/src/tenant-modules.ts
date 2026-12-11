/**
 * โมดูล/โปรแกรมของ WTS Solutions ที่ลูกค้าผู้ใช้บริการซื้อใช้ได้ (docs/17 B0.6) — Hub แสดงไทล์ตามนี้
 * buddy เปิดเป็นค่าเริ่มต้น (ลูกค้าเดิมใช้ต่อได้) · โมดูลอื่นต้องเปิดให้ก่อน
 */
export const TENANT_MODULES = [
  { key: 'buddy', label: 'Buddy Account (ระบบบัญชี)', default_on: true },
  { key: 'pos', label: 'WTS-POS (หน้าร้าน ครัวกลาง แฟรนไชส์)', default_on: false },
  { key: 'living', label: 'WTS-Living (หอพัก อพาร์ตเมนต์ นิติบุคคล)', default_on: false },
  { key: 'hr', label: 'WTS-HR (ระบบบุคคลและเงินเดือน)', default_on: false },
  { key: 'hotel', label: 'Hotel (โรงแรม)', default_on: false },
  { key: 'spa', label: 'Spa (สปา)', default_on: false },
  // เจ้าของ 11/12/2569: การ์ดข้อมูลจดทะเบียนและใบอนุญาต (เดิมชื่อคลังใบอนุญาต) — ผู้ให้บริการเปิดรายลูกค้า · ตัวหน้าเป็นหน้าสาธารณะ /licenses/ ไม่ต้องเข้าระบบ
  { key: 'licenses', label: 'ข้อมูลจดทะเบียนและใบอนุญาต', default_on: false },
] as const;
export type TenantModuleKey = (typeof TENANT_MODULES)[number]['key'];
export const isTenantModuleKey = (k: string): k is TenantModuleKey => TENANT_MODULES.some((m) => m.key === k);

export type TenantModuleRow = { module_key: string; enabled: boolean; valid_to: string | null; seats: number | null; remark?: string | null; app_url?: string | null };

/**
 * สิทธิ์เปิดโปรแกรมรายผู้ใช้ (sys_user.app_access · เจ้าของ 09/11/2569) — ผู้ดูแลระบบของลูกค้ากำหนดที่ ผู้ใช้งานและสิทธิ์
 * null = ทุกโปรแกรมที่ลูกค้าเปิดใช้ (ค่าเดิมของผู้ใช้ทุกคน) · [] = ยังไม่ให้เปิดโปรแกรมใด · ค่าที่ไม่รู้จักถูกตัด · เรียงตาม TENANT_MODULES
 */
export function normalizeAppAccess(v: unknown): TenantModuleKey[] | null {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return null; } }   // เครื่องสาขา (SQLite) เก็บเป็นข้อความ JSON
  if (!Array.isArray(x)) return null;
  const keys = new Set(x.map(String));
  return TENANT_MODULES.map((m) => m.key).filter((k) => keys.has(k));
}
/** ผู้ใช้เปิดโปรแกรมนี้ได้ไหม (ยังต้องผ่านสิทธิ์ระดับลูกค้า tenantModuleStatus อีกชั้น) — ผู้ดูแลระบบได้เสมอ */
export function userCanOpen(apps: readonly string[] | null | undefined, key: TenantModuleKey, isAdmin = false): boolean {
  return isAdmin || apps == null || apps.includes(key);
}
/** ผู้ใช้ที่ไม่มีสิทธิ์ Buddy (เปิดได้เฉพาะโปรแกรมอื่น) ยังใช้เมนูเหล่านี้ของ Buddy ได้: หน้าเปิดโปรแกรม + เปลี่ยนรหัสผ่าน/ยืนยันตัวตน */
export const HUB_ONLY_MENUS: readonly string[] = ['OT.HUB', 'OT.PASS'];
/** ใช้ได้เฉพาะหน้าเปิดโปรแกรม (ไม่เห็นเมนูบัญชี) */
export const hubOnly = (apps: readonly string[] | null | undefined, isAdmin = false) => !userCanOpen(apps, 'buddy', isAdmin);

/** สถานะโมดูลทุกตัวของลูกค้า: แถวที่ตั้งไว้ หรือค่าเริ่มต้น · active = เปิดและยังไม่หมดอายุ (วันที่ YYYY-MM-DD ค.ศ. · ใช้ได้ถึงสิ้นวัน valid_to) */
export function tenantModuleStatus(rows: TenantModuleRow[], today: string) {
  return TENANT_MODULES.map((m) => {
    const r = rows.find((x) => x.module_key === m.key);
    const enabled = r ? r.enabled : m.default_on;
    const valid_to = r?.valid_to ? String(r.valid_to).slice(0, 10) : null;
    const expired = !!valid_to && valid_to < today;
    return { key: m.key, label: m.label, enabled, valid_to, seats: r?.seats ?? null, remark: r?.remark ?? null, app_url: r?.app_url ?? null, active: enabled && !expired, expired };
  });
}

/** ชื่อระบบต้นทางที่แสดงบนหน้าจอ/ข้อความ (รหัสในฐานข้อมูล/กุญแจ API คงเดิม) — wts-sop แสดงเป็น WTS-HR (เจ้าของ 10/11/2569: "เป็นระบบ HR ทั้งระบบ") */
const SOURCE_NAMES: Record<string, string> = { 'wts-sop': 'WTS-HR', express: 'ระบบเดิม' }; // ห้ามแสดงชื่อโปรแกรมอื่น (เจ้าของ 30/11/2569 · HANDOFF 227)
export const sourceSystemLabel = (code: string) => SOURCE_NAMES[code.toLowerCase()] ?? code.toUpperCase();

/**
 * เมนูที่ซ่อนจากลูกค้าจนกว่าจะเปิดให้รายลูกค้า (HANDOFF 200 · เจ้าของ 26/11/2569) — ที่เดียวที่กำหนด (หน้าจอและ server ใช้ชุดนี้ คู่กับ PLATFORM_MENUS)
 * เก็บใน sys_tenant_module (module_key = key) ตารางเดียวกับโปรแกรมของลูกค้า แต่ไม่ใช่ไทล์ใน Hub · เจ้าหน้าที่ผู้ให้บริการใช้ได้เสมอ
 * auto = เปิดเองเมื่อลูกค้าใช้โปรแกรมนี้ (active) · autoDevices = เปิดเองเมื่อลูกค้ามีเครื่องสาขาที่ลงทะเบียนไว้แล้ว (เครื่องเดิมจัดการต่อได้)
 * เมนูที่อยู่ทั้งที่นี่และใน ADMIN_MENUS (menu.ts) ต้องผ่านทั้งสองข้อ: ลูกค้ารายนี้เปิดแล้ว และผู้ใช้อยู่กลุ่ม ADMIN ของลูกค้า (นำเข้าจากระบบบัญชีอื่น HANDOFF 213)
 */
export const TENANT_FEATURES: ReadonlyArray<{ key: string; label: string; menus: readonly string[]; auto: readonly TenantModuleKey[]; autoDevices?: boolean; hint: string }> = [
  // HANDOFF 213 (เจ้าของ 30/11/2569): นำเข้าจากระบบบัญชีอื่น (OT.IMPORT) กลับมาเป็นสวิตช์รายลูกค้า — ลูกค้าส่วนใหญ่ไม่ใช้และสับสน ผู้ให้บริการเปิดให้เฉพาะราย
  //   รหัสเดิม express_import (ลูกค้าที่เคยเปิดไว้ก่อน 212 ยังเปิดอยู่) · ปกติปิด · เปิดแล้วเฉพาะกลุ่ม ADMIN ของลูกค้า (ADMIN_MENUS 'hide' จาก 212 คงเดิม)
  { key: 'express_import', label: 'นำเข้าจากระบบบัญชีอื่น', menus: ['OT.IMPORT'], auto: [], hint: 'เปิดให้ผู้ดูแลระบบของลูกค้ารายนี้นำเข้าข้อมูลจากโปรแกรมบัญชีอื่นได้เอง — เห็นเฉพาะกลุ่ม ADMIN ของลูกค้า พนักงานไม่เห็น' },
  { key: 'devices', label: 'เครื่องสาขา (ออฟไลน์)', menus: ['SET.DEVICE'], auto: ['pos'], autoDevices: true, hint: 'เปิดเองเมื่อลูกค้าใช้ WTS-POS หรือมีเครื่องสาขาที่ลงทะเบียนไว้แล้ว — ติ๊กเพื่อเปิดให้แม้ไม่มี' },
  // HANDOFF 204 (เจ้าของ 27/11/2569 ข้อ d4): ผู้ให้บริการเปิดให้รายลูกค้า แล้วผู้ดูแลของลูกค้าสร้างกุญแจเอง — ผู้ให้บริการไม่เห็นรหัสกุญแจ (รหัสกุญแจ = เข้าถึงข้อมูลบัญชี)
  { key: 'api_keys', label: 'กุญแจ API (เชื่อมต่อระบบอื่น)', menus: ['SET.API'], auto: [], hint: 'เปิดเมื่อลูกค้าเชื่อมโปรแกรมอื่นกับ Buddy (เช่น WTS-POS WTS-Living ระบบของลูกค้า) — ผู้ดูแลของลูกค้าสร้าง/ยกเลิกกุญแจเองที่ เริ่มระบบ › กุญแจ API · กุญแจเดิมใช้ได้ตามเดิม' },
];
export const isTenantFeatureKey = (k: string) => TENANT_FEATURES.some((f) => f.key === k);
/**
 * สวิตช์ที่เลิกใช้แล้ว (แถวเดิมใน sys_tenant_module ยังอยู่แต่ไม่มีผล) — ชื่อไว้แสดงในประวัติ (สิ่งที่เจ้าหน้าที่ทำกับบัญชีลูกค้า)
 * PUT /tenants/:id/modules รับรหัสนี้ได้แต่ไม่บันทึก (หน้าจอผู้ให้บริการที่เปิดค้างไว้ก่อนปรับรุ่นบันทึกได้ตามเดิม)
 * ตอนนี้ไม่มี — express_import กลับไปอยู่ใน TENANT_FEATURES (HANDOFF 213)
 */
export const RETIRED_TENANT_FEATURES: ReadonlyArray<{ key: string; label: string }> = [];
export const isRetiredTenantFeature = (k: string) => RETIRED_TENANT_FEATURES.some((f) => f.key === k);
/** เมนูที่ต้องเปิดให้รายลูกค้า */
export const TENANT_MENUS: ReadonlySet<string> = new Set(TENANT_FEATURES.flatMap((f) => f.menus));
export const tenantOnlyMenu = (code: string) => TENANT_MENUS.has(code);

/** สถานะเมนูเปิดรายลูกค้า: ติ๊กไว้ (enabled ยังไม่หมดอายุ) หรือเปิดเอง (auto = เหตุที่เปิดเอง) */
export function tenantFeatureStatus(rows: TenantModuleRow[], today: string, ctx: { hasDevices?: boolean } = {}) {
  const mods = tenantModuleStatus(rows, today);
  return TENANT_FEATURES.map((f) => {
    const r = rows.find((x) => x.module_key === f.key);
    const valid_to = r?.valid_to ? String(r.valid_to).slice(0, 10) : null;
    const expired = !!valid_to && valid_to < today;
    const auto = [...mods.filter((m) => m.active && f.auto.includes(m.key as TenantModuleKey)).map((m) => m.label), ...(f.autoDevices && ctx.hasDevices ? ['มีเครื่องสาขาที่ลงทะเบียนไว้'] : [])];
    const enabled = !!r?.enabled;
    return { key: f.key, label: f.label, hint: f.hint, menus: [...f.menus], enabled, valid_to, remark: r?.remark ?? null, expired, auto, active: (enabled && !expired) || auto.length > 0 };
  });
}
/** เมนูที่ลูกค้านี้ยังไม่ได้เปิด (ซ่อนจากลูกค้าทุกคน รวมผู้ดูแลของลูกค้า) */
export function tenantMenusOff(rows: TenantModuleRow[], today: string, ctx: { hasDevices?: boolean } = {}): string[] {
  return tenantFeatureStatus(rows, today, ctx).filter((f) => !f.active).flatMap((f) => f.menus);
}
