import { describe, expect, it } from 'vitest';
import { ADMIN_MENUS, PLATFORM_MENUS, flattenMenu } from './menu.js';
import { IMPORT_SOURCES, importSourceOf } from './import-sources.js';
import { RETIRED_TENANT_FEATURES, TENANT_FEATURES, TENANT_MENUS, isRetiredTenantFeature, isTenantFeatureKey, tenantFeatureStatus, tenantMenusOff } from './tenant-modules.js';

const today = '2026-11-26';
describe('menus opened per customer (HANDOFF 200)', () => {
  it('import from another program, branch devices and API keys are hidden until opened; the menus exist and are not provider-only', () => {
    const codes = new Set(flattenMenu().map((m) => m.code));
    expect([...TENANT_MENUS].sort()).toEqual(['OT.IMPORT', 'SET.API', 'SET.DEVICE']);   // HANDOFF 204: กุญแจ API เปิดรายลูกค้า · 213: นำเข้าจากระบบบัญชีอื่นกลับมาเปิดรายลูกค้า
    for (const c of TENANT_MENUS) { expect(codes.has(c)).toBe(true); expect(PLATFORM_MENUS.has(c)).toBe(false); }
    expect(tenantMenusOff([], today).sort()).toEqual(['OT.IMPORT', 'SET.API', 'SET.DEVICE']);
  });
  it('a provider switch opens a menu until its end date', () => {
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: true, valid_to: null, seats: null }], today).sort()).toEqual(['OT.IMPORT', 'SET.DEVICE']);
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: true, valid_to: '2026-11-25', seats: null }], today)).toContain('SET.API');
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: false, valid_to: null, seats: null }], today)).toContain('SET.API');
  });
  it('branch devices open by themselves with WTS-POS or with already registered devices', () => {
    const pos = [{ module_key: 'pos', enabled: true, valid_to: null, seats: null }];
    expect(tenantMenusOff(pos, today).sort()).toEqual(['OT.IMPORT', 'SET.API']);
    expect(tenantFeatureStatus(pos, today).find((f) => f.key === 'devices')).toMatchObject({ enabled: false, active: true, auto: [expect.stringMatching(/WTS-POS/)] });
    expect(tenantMenusOff([{ module_key: 'pos', enabled: true, valid_to: '2026-01-01', seats: null }], today)).toContain('SET.DEVICE');   // POS หมดอายุ
    expect(tenantMenusOff([], today, { hasDevices: true }).sort()).toEqual(['OT.IMPORT', 'SET.API']);
  });
});

describe('import from another accounting program (HANDOFF 212 owner 29/11/2569 · 213 owner 30/11/2569)', () => {
  it('a per-customer switch (old key express_import, off by default, no automatic opening) and admin-only: both must hold', () => {
    expect(isTenantFeatureKey('express_import')).toBe(true);
    const f = TENANT_FEATURES.find((x) => x.key === 'express_import')!;
    expect([f.label, f.menus, f.auto, f.autoDevices ?? false]).toEqual(['นำเข้าจากระบบบัญชีอื่น', ['OT.IMPORT'], [], false]);
    expect(f.hint).toMatch(/ผู้ดูแลระบบของลูกค้ารายนี้/);
    // ไม่มีแถว = ปิด · ปิด/หมดอายุ = ปิด · เปิด = เปิด (แถวที่เปิดไว้ก่อน 212 ยังเปิด)
    expect(tenantMenusOff([], today)).toContain('OT.IMPORT');
    expect(tenantMenusOff([{ module_key: 'express_import', enabled: false, valid_to: null, seats: null }], today)).toContain('OT.IMPORT');
    expect(tenantMenusOff([{ module_key: 'express_import', enabled: true, valid_to: '2026-11-25', seats: null }], today)).toContain('OT.IMPORT');
    expect(tenantMenusOff([{ module_key: 'express_import', enabled: true, valid_to: null, seats: null }], today)).not.toContain('OT.IMPORT');
    // WTS-POS / เครื่องสาขา ไม่เปิดเมนูนี้เอง
    expect(tenantMenusOff([{ module_key: 'pos', enabled: true, valid_to: null, seats: null }], today, { hasDevices: true })).toContain('OT.IMPORT');
    expect(tenantFeatureStatus([], today).find((x) => x.key === 'express_import')).toMatchObject({ enabled: false, active: false, auto: [] });
    // ยังเฉพาะกลุ่ม ADMIN (212) — พนักงานไม่เห็นแม้เปิดสวิตช์
    expect(ADMIN_MENUS['OT.IMPORT']).toBe('hide');
    // ไม่ใช่สวิตช์ที่เลิกใช้แล้ว
    expect(isRetiredTenantFeature('express_import')).toBe(false);
    expect(RETIRED_TENANT_FEATURES).toEqual([]);
  });
  it('the menu does not name a program; the page lists real programs only (Express today)', () => {
    const m = flattenMenu().find((x) => x.code === 'OT.IMPORT')!;
    expect([m.label, m.route, m.parent]).toEqual(['นำเข้าจากระบบบัญชีอื่น', '/admin/import', 'ADM']);   // HANDOFF 348: ย้ายจาก อื่น ๆ ไป แผงควบคุม
    expect(m.label).not.toMatch(/express/i);
    expect(IMPORT_SOURCES.map((s) => [s.key, s.label])).toEqual([['express', 'Express (เอ็กซ์เพรส)']]);
    expect(new Set(IMPORT_SOURCES.map((s) => s.key)).size).toBe(IMPORT_SOURCES.length);
    expect([importSourceOf('express')?.key, importSourceOf('nope'), importSourceOf(null)]).toEqual(['express', null, null]);
  });
});
