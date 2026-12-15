import { describe, expect, it } from 'vitest';
import { flattenMenu } from '../menu.js';
import { SETTING_SECTIONS } from '../settings.js';
import { ALIAS_ROUTES, findHelp, HELP_TOPICS, helpCoverage, helpScreen, helpTopic, routeLabel, siblingRoutes, splitHint } from './index.js';

const MENU_ROUTES = new Set(flattenMenu().filter((m) => m.route).map((m) => m.route!.split('?')[0]!));
const PAGE_ROUTES = new Set([...MENU_ROUTES, ...ALIAS_ROUTES.map((a) => a.route)]);

describe('ผู้ช่วย Buddy — เนื้อหาคำแนะนำ (เจ้าของ 15/12/2569)', () => {
  it('ทุกหัวข้อชี้ที่อยู่ที่มีจริงใน menu.ts · รหัสไม่ซ้ำ · มีคำอธิบายสั้น', () => {
    const ids = HELP_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of HELP_TOPICS) {
      expect(PAGE_ROUTES.has(t.route), `${t.id}: ${t.route} ไม่มีใน menu.ts`).toBe(true);
      expect(t.what.length, `${t.id}: what ยาวเกิน 2 บรรทัด`).toBeLessThanOrEqual(160);
      expect(t.v).toBeGreaterThanOrEqual(1);
      for (const r of t.related ?? []) expect(routeLabel(r), `${t.id}: related ${r} ไม่ใช่เมนู`).not.toBeNull();
    }
  });
  it('ค่าเริ่มต้นแต่ละระบบ: มีครบทุกหมวด และ ?s ตรงกับหมวดจริง', () => {
    const secs = HELP_TOPICS.filter((t) => t.route === '/settings/defaults').map((t) => t.query?.s);
    expect(secs.sort()).toEqual(SETTING_SECTIONS.map((s) => s.code).sort());
  });
  it('หาหัวข้อของหน้าที่เปิดอยู่: รายการ / ฟอร์ม / ?query / เมนูร่วม', () => {
    expect(findHelp('/gl/journals')?.id).toBe('gl.journals.list');
    expect(findHelp('/gl/journals/new')?.id).toBe('gl.journals.form');
    expect(findHelp('/gl/journals/0f7c2a4e-1111-4222-8333-944455556666')?.id).toBe('gl.journals.form');
    expect(findHelp('/settings/defaults')?.id).toBe('settings.defaults.GEN');
    expect(findHelp('/settings/defaults', '?s=FA')?.id).toBe('settings.defaults.FA');
    expect(findHelp('/settings/defaults', '?s=PAY')?.id).toBe('settings.defaults.PAY');
    expect(findHelp('/sa/cash-sales/new')?.id).toBe('sa.cash-sales');
    expect(findHelp('/gl/accounts')?.id).toBe('gl.accounts');
    expect(findHelp('/settings/gl-link')?.id).toBe('settings.gl-link');
    // หน้าต่างเปิดจากปุ่มเท่านั้น ไม่ใช่หัวข้อของหน้า
    expect(findHelp('/fa/assets')?.id).toBe('fa.assets.list');
    expect(helpTopic('fa.register-popup')?.view).toBe('popup');
    // หน้าที่ยังไม่มีคำแนะนำ = null (แผงทั่วไป) · ไม่ใช่หน้าของเมนู = null
    expect(findHelp('/no/such/screen')).toBeNull();
    // หน้าที่ใช้เมนูร่วม: แท็บโอนย้ายสินค้า ถอนเงิน ใช้หัวข้อของเมนูนั้น · หน้าย่อยกล่องบิลมีหัวข้อของตัวเอง
    expect(findHelp('/ic/transfers')?.route).toBe('/ic/issues');
    expect(findHelp('/fi/bank/withdrawals/new')?.view).toBe('form');
    expect(findHelp('/gl/journals/bills')?.sub).toBe('/bills');
    expect(findHelp('/reports/center', '?g=2')?.query).toEqual({ g: '2' });
    expect(findHelp('/no/such/page')).toBeNull();
  });
  it('แผงทั่วไป: ชื่อเมนูของหน้า (เลือกเมนูที่ ?query ตรง) และเมนูในกลุ่มเดียวกัน', () => {
    expect(helpScreen('/settings/defaults', '?s=FA')?.code).toBe('SET.DEF');
    expect(helpScreen('/settings/defaults', '?s=PAY')?.code).toBe('PAY.SET');
    expect(helpScreen('/gl/budget')?.label).toBe('งบประมาณ');
    expect(helpScreen('/pu/cash-purchases')?.label).toBe('ซื้อเงินสด');
    const sib = siblingRoutes('/gl/budget');
    expect(sib.length).toBeGreaterThan(0);
    expect(sib).not.toContain('/gl/budget');
    expect(routeLabel('/settings/defaults?s=FA')).toBe('ค่าเริ่มต้นแต่ละระบบ › ค่าเริ่มต้น — ระบบทรัพย์สินถาวร');
  });
  it('คำอธิบายใต้ช่อง: สั้นแสดงเลย · ยาวเหลือบรรทัดแรกที่สั้นพอ ที่เหลือหลัง ⓘ', () => {
    expect(splitHint('')).toEqual({ short: null, more: null });
    expect(splitHint('ใช้เมื่อข้อ 9 = A')).toEqual({ short: 'ใช้เมื่อข้อ 9 = A', more: null });
    const long = 'บัญชีที่นับ: บัญชีย่อยใต้ "ที่ดิน อาคารและอุปกรณ์" · การเชื่อมต่อบัญชีและบัญชีทรัพย์สินของกลุ่มบัญชีทรัพย์สิน (ไม่นับค่าเสื่อมราคาสะสม) · กรอกหรือกด Esc ข้ามได้';
    const r = splitHint(long);
    expect(r.short).toBe('บัญชีที่นับ: บัญชีย่อยใต้ "ที่ดิน อาคารและอุปกรณ์"');
    expect(r.more).toBe(long);
    expect(splitHint('ก'.repeat(90)).short).toBeNull();
  });
  // ขั้น 2 (เจ้าของ 15/12/2569): ทุกเมนูต้องมีคำแนะนำ — เพิ่มหน้าจอใหม่ใน menu.ts โดยไม่เพิ่มหัวข้อใน packages/core/src/help = ชุดทดสอบนี้ล้ม (docs/18 ข้อ 5)
  it('ทุกเมนูที่มีหน้าจอมีคำแนะนำของตัวเอง (100%) — หน้าจอใหม่ต้องมาพร้อมหัวข้อ', () => {
    const c = helpCoverage();
    expect(c.total).toBeGreaterThan(120);
    expect(c.missing, 'เมนูที่ยังไม่มีหัวข้อคำแนะนำ — เพิ่มใน packages/core/src/help/<ระบบ>.ts').toEqual([]);
    expect(c.covered).toBe(c.total);
  });
});
