/**
 * ผู้ช่วย Buddy — ทะเบียนคำแนะนำและการหาหัวข้อของหน้าที่เปิดอยู่ (เจ้าของ 15/12/2569 ขั้น 1)
 * เพิ่มหน้าจอใหม่ = เพิ่มหัวข้อในไฟล์ของระบบนั้น (docs/18) · ขั้น 2 ใช้ HELP_TOPICS ชุดเดียวกันเป็นฐานความรู้ของ "ถามผู้ช่วย"
 */
import { flattenMenu, menuForPath, PLATFORM_MENUS } from '../menu.js';
import { TRADE_KINDS } from '../doc-calc.js';
import type { HelpTopic } from './types.js';
import { DEFAULTS_HELP } from './defaults.js';
import { FA_HELP } from './fa.js';
import { GL_HELP } from './gl.js';
import { TRADE_HELP } from './trade.js';

export type { HelpField, HelpTopic } from './types.js';

export const HELP_TOPICS: HelpTopic[] = [...DEFAULTS_HELP, ...FA_HELP, ...GL_HELP, ...TRADE_HELP];
const BY_ID = new Map(HELP_TOPICS.map((t) => [t.id, t]));
export const helpTopic = (id: string | null | undefined): HelpTopic | null => (id ? BY_ID.get(id) ?? null : null);

/** ค่า ?query ที่หน้าจอใช้เมื่อที่อยู่ไม่ได้ระบุ (ค่าเริ่มต้นแต่ละระบบ ไม่มี ?s = เรื่องทั่วไป) */
const QUERY_DEFAULTS: Record<string, Record<string, string>> = { '/settings/defaults': { s: 'GEN' } };

const MENU_ITEMS = flattenMenu();
const pathOf = (route: string) => route.split('?')[0]!;
/** หน้าเอกสารที่ใช้เมนูร่วมกับเมนูอื่น (ที่อยู่ไม่อยู่ใน menu.ts) */
export const ALIAS_ROUTES: Array<{ route: string; menu: string; label: string }> = TRADE_KINDS
  .filter((k) => !MENU_ITEMS.some((m) => m.route && pathOf(m.route) === k.route))
  .map((k) => ({ route: k.route, menu: k.menu, label: k.label }));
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
  const hits = HELP_TOPICS.filter((t) => t.route === s.route && t.view !== 'popup' && (!t.view || t.view === view) && Object.entries(t.query ?? {}).every(([k, v]) => qv(k) === v));
  // เฉพาะเจาะจงที่สุดก่อน: ตรง query + ตรงแบบหน้า
  const score = (t: HelpTopic) => Object.keys(t.query ?? {}).length * 2 + (t.view ? 1 : 0);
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

/** ความครอบคลุม: เมนูที่มีคำแนะนำจริง / เมนูทั้งหมดที่มีหน้าจอของลูกค้า (ไม่นับเมนูของผู้ให้บริการ · ขั้น 2 เติมที่เหลือ) */
export function helpCoverage(): { total: number; covered: number; missing: Array<{ code: string; label: string; route: string }> } {
  const routes = MENU_ITEMS.filter((m) => m.route && m.nav !== false && !PLATFORM_MENUS.has(m.code)).map((m) => ({ code: m.code, label: m.label, route: pathOf(m.route!) }));
  const have = new Set(HELP_TOPICS.map((t) => t.route));
  const missing = routes.filter((r) => !have.has(r.route));
  return { total: routes.length, covered: routes.length - missing.length, missing };
}
