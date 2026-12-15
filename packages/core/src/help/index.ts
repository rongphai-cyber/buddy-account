/**
 * ผู้ช่วย Buddy — ทะเบียนคำแนะนำและการหาหัวข้อของหน้าที่เปิดอยู่ (เจ้าของ 15/12/2569 ขั้น 1)
 * เพิ่มหน้าจอใหม่ = เพิ่มหัวข้อในไฟล์ของระบบนั้น (docs/18) · ขั้น 2 ใช้ HELP_TOPICS ชุดเดียวกันเป็นฐานความรู้ของ "ถามผู้ช่วย"
 */
import { flattenMenu, menuForPath } from '../menu.js';
import { BANK_KINDS, STOCK_KINDS, TRADE_KINDS } from '../doc-calc.js';
import type { HelpTopic } from './types.js';
import { DEFAULTS_HELP } from './defaults.js';
import { FA_HELP } from './fa.js';
import { GL_HELP } from './gl.js';
import { TRADE_HELP } from './trade.js';
import { PURCHASE_HELP } from './purchase.js';
import { SALES_HELP } from './sales.js';
import { BANK_HELP } from './bank.js';
import { TAX_HELP } from './tax.js';
import { IC_HELP } from './inventory.js';
import { GL_MORE_HELP } from './gl-more.js';
import { PAY_HELP } from './payroll.js';
import { REPORTS_HELP } from './reports.js';
import { SETTINGS_HELP } from './settings.js';
import { OTHER_HELP } from './other.js';

export type { HelpField, HelpTopic } from './types.js';

export const HELP_TOPICS: HelpTopic[] = [...DEFAULTS_HELP, ...FA_HELP, ...GL_HELP, ...TRADE_HELP, ...PURCHASE_HELP, ...SALES_HELP, ...BANK_HELP, ...TAX_HELP,
  ...IC_HELP, ...GL_MORE_HELP, ...PAY_HELP, ...REPORTS_HELP, ...SETTINGS_HELP, ...OTHER_HELP];
const BY_ID = new Map(HELP_TOPICS.map((t) => [t.id, t]));
export const helpTopic = (id: string | null | undefined): HelpTopic | null => (id ? BY_ID.get(id) ?? null : null);

/** ค่า ?query ที่หน้าจอใช้เมื่อที่อยู่ไม่ได้ระบุ (ค่าเริ่มต้นแต่ละระบบ ไม่มี ?s = เรื่องทั่วไป) */
const QUERY_DEFAULTS: Record<string, Record<string, string>> = { '/settings/defaults': { s: 'GEN' } };

const MENU_ITEMS = flattenMenu();
const pathOf = (route: string) => route.split('?')[0]!;
/** หน้าเอกสารที่ใช้เมนูร่วมกับเมนูอื่น (ที่อยู่ไม่อยู่ใน menu.ts) */
export const ALIAS_ROUTES: Array<{ route: string; menu: string; label: string }> = [
  ...TRADE_KINDS.map((k) => ({ route: k.route, menu: k.menu, label: k.label })),
  // รายการประจำวันสินค้า: แท็บโอนย้าย/ปรับปรุง/ต้นทุน ใช้เมนูเดียวกับ จ่ายสินค้าใช้ภายใน
  ...STOCK_KINDS.map((k) => ({ route: k.route, menu: 'IC.TRN', label: k.label })),
  // ฝาก/ถอน/โอน: แท็บถอน โอน รายได้ ค่าใช้จ่ายธนาคาร ใช้เมนูเดียวกับ ฝากเงิน · นำฝากเช็คเป็นใบ ๆ = เมนูบันทึกเช็คนำฝาก
  ...BANK_KINDS.map((k) => ({ route: k.route, menu: 'FI.BK.TX', label: k.label })),
  { route: '/fi/cheques/deposit', menu: 'FI.BK.DQ', label: 'นำฝากเช็คเป็นใบ ๆ' },
].filter((k) => !MENU_ITEMS.some((m) => m.route && pathOf(m.route) === k.route));
const queryOf = (route: string) => Object.fromEntries(new URLSearchParams(route.split('?')[1] ?? ''));

/**
 * เมนูของหน้าที่เปิด: รหัส ชื่อ ที่อยู่ (ไม่มี ?) กลุ่มแม่ — ไม่ใช่หน้าของเมนูใด = null
 * ที่อยู่เดียวกันหลายเมนู (ค่าเริ่มต้นแต่ละระบบ / ตั้งค่าระบบเงินเดือน = ?s=PAY) เลือกเมนูที่ ?query ตรง
 */
export function helpScreen(pathname: string, search = ''): { code: string; label: string; route: string; parent: string | null } | null {
  const code = menuForPath(pathname);
  const hit = code ? MENU_ITEMS.find((m) => m.code === code) : undefined;
  if (!hit?.route) {
    // หน้าที่ไม่มีเมนูของตัวเอง แต่อยู่ใต้เมนูอื่น (ขายเงินสด/ซื้อเงินสด สลับจากปุ่มบนหน้าขายเงินเชื่อ/ซื้อเงินเชื่อ)
    const p = pathname.replace(/\/+$/, '');
    const k = ALIAS_ROUTES.find((x) => p === x.route || p.startsWith(x.route + '/'));
    const m = k && MENU_ITEMS.find((x) => x.code === k.menu);
    return k && m ? { code: m.code, label: k.label, route: k.route, parent: m.parent ?? null } : null;
  }
  const base = pathOf(hit.route);
  const q = new URLSearchParams(search);
  const qv = (k: string) => q.get(k) ?? QUERY_DEFAULTS[base]?.[k] ?? null;
  const same = MENU_ITEMS.filter((m) => m.route && pathOf(m.route) === base);
  const withQ = same.filter((m) => Object.keys(queryOf(m.route!)).length);
  const it = withQ.find((m) => Object.entries(queryOf(m.route!)).every(([k, v]) => qv(k) === v)) ?? same.find((m) => !withQ.includes(m)) ?? hit;
  return { code: it.code, label: it.label, route: base, parent: it.parent ?? null };
}

/** ชื่อเมนูของที่อยู่ (ลิงก์ "เกี่ยวข้อง" — ใส่ ?query ได้ เช่น /settings/defaults?s=FA) */
export function routeLabel(route: string): string | null {
  const s = helpScreen(pathOf(route), route.includes('?') ? '?' + route.split('?')[1] : '');
  if (!s || s.route !== pathOf(route)) return null;
  const sec = queryOf(route).s;
  return s.code === 'SET.DEF' && sec ? `${s.label} › ${DEFAULTS_HELP.find((t) => t.query?.s === sec)?.title ?? sec}` : s.label;
}

/** เมนูอื่นในกลุ่มเดียวกัน (แผงทั่วไปของหน้าที่ยังไม่มีคำแนะนำ) */
export function siblingRoutes(pathname: string, search = '', max = 6): string[] {
  const s = helpScreen(pathname, search);
  if (!s?.parent) return [];
  return MENU_ITEMS.filter((m) => m.parent === s.parent && m.route && m.nav !== false && m.code !== s.code).slice(0, max).map((m) => m.route!);
}

/** หัวข้อคำแนะนำของหน้าที่เปิดอยู่ (ไม่มี = null → แผงทั่วไป) · search = location.search */
export function findHelp(pathname: string, search = ''): HelpTopic | null {
  const s = helpScreen(pathname, search);
  if (!s) return null;
  const p = pathname.replace(/\/+$/, '') || '/';
  const view = p === s.route ? 'list' : 'form';
  const q = new URLSearchParams(search);
  const qv = (k: string) => q.get(k) ?? QUERY_DEFAULTS[s.route]?.[k] ?? null;
  // หน้าย่อย (sub เช่น /gl/journals/bills): ตรงเฉพาะหน้านั้นและหน้าใต้ลงไป · หัวข้อทั่วไปของเมนูไม่ใช้กับหน้าย่อยที่มีหัวข้อของตัวเอง
  const subOk = (t: HelpTopic) => !t.sub || p === s.route + t.sub || p.startsWith(s.route + t.sub + '/');
  const viewOk = (t: HelpTopic) => (t.sub ? (!t.view || t.view === (p === s.route + t.sub ? 'list' : 'form')) : (!t.view || t.view === view));
  const match = (route: string) => HELP_TOPICS.filter((t) => t.route === route && t.view !== 'popup' && subOk(t) && viewOk(t) && Object.entries(t.query ?? {}).every(([k, v]) => qv(k) === v));
  // หน้าที่ใช้เมนูร่วม (แท็บโอนย้าย/ปรับปรุงสินค้า) ไม่มีหัวข้อของตัวเอง = ใช้หัวข้อของเมนูนั้น
  const menuRoute = MENU_ITEMS.find((m) => m.code === s.code)?.route;
  let hits = match(s.route);
  if (!hits.length && menuRoute && pathOf(menuRoute) !== s.route) hits = match(pathOf(menuRoute));
  // เฉพาะเจาะจงที่สุดก่อน: หน้าย่อย > ตรง query > ตรงแบบหน้า
  const score = (t: HelpTopic) => (t.sub ? 8 : 0) + Object.keys(t.query ?? {}).length * 2 + (t.view ? 1 : 0);
  return hits.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/**
 * คำอธิบายใต้ช่อง: ให้เห็นบนจอไม่เกิน 1 บรรทัดสั้น ที่เหลือซ่อนหลัง ⓘ (เจ้าของ 15/12/2569 "คำอธิบายไม่ควรรกหน้าจอ")
 * สั้นพอ = แสดงทั้งหมด · ยาว = ส่วนแรก (ก่อน " · ") ถ้าสั้นพอ + ข้อความเต็มหลัง ⓘ
 */
export function splitHint(text: string | null | undefined, max = 70): { short: string | null; more: string | null } {
  const t = (text ?? '').trim();
  if (!t) return { short: null, more: null };
  if (t.length <= max) return { short: t, more: null };
  const first = t.split(' · ')[0]!.trim();
  return { short: first.length <= max && first !== t ? first : null, more: t };
}

/**
 * ความครอบคลุม: ทุกเมนูที่มีหน้าจอ (รวมเมนูผู้ให้บริการและเมนูที่ไม่แสดงในแถบ) ต้องมีหัวข้อของตัวเอง (ขั้น 2 · เจ้าของ 15/12/2569)
 * เมนูที่มี ?query (ศูนย์รายงานแต่ละกลุ่ม · ค่าเริ่มต้นแต่ละระบบ) ต้องมีหัวข้อที่ระบุ query นั้น · ชุดทดสอบล้มถ้าเมนูใหม่ไม่มีหัวข้อ
 */
export function helpCoverage(): { total: number; covered: number; missing: Array<{ code: string; label: string; route: string }> } {
  const routes = MENU_ITEMS.filter((m) => m.route).map((m) => ({ code: m.code, label: m.label, route: m.route! }));
  const missing = routes.filter((r) => {
    const t = findHelp(pathOf(r.route), r.route.includes('?') ? '?' + r.route.split('?')[1] : '');
    return !t || (r.route.includes('?') && !Object.keys(t.query ?? {}).length);
  });
  return { total: routes.length, covered: routes.length - missing.length, missing };
}
