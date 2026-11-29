import { describe, expect, it } from 'vitest';
import { ADMIN_MENUS, PLATFORM_MENUS, flattenMenu } from './menu.js';
import { IMPORT_SOURCES, importSourceOf } from './import-sources.js';
import { RETIRED_TENANT_FEATURES, TENANT_FEATURES, TENANT_MENUS, isTenantFeatureKey, tenantFeatureStatus, tenantMenusOff } from './tenant-modules.js';

const today = '2026-11-26';
describe('menus opened per customer (HANDOFF 200)', () => {
  it('branch devices and API keys are hidden until opened; the menus exist and are not provider-only', () => {
    const codes = new Set(flattenMenu().map((m) => m.code));
    expect([...TENANT_MENUS].sort()).toEqual(['SET.API', 'SET.DEVICE']);   // HANDOFF 204: กุญแจ API เปิดรายลูกค้า · 212: นำเข้าจากระบบบัญชีอื่นไม่ต้องเปิดให้แล้ว
    for (const c of TENANT_MENUS) { expect(codes.has(c)).toBe(true); expect(PLATFORM_MENUS.has(c)).toBe(false); }
    expect(tenantMenusOff([], today).sort()).toEqual(['SET.API', 'SET.DEVICE']);
  });
  it('a provider switch opens a menu until its end date', () => {
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: true, valid_to: null, seats: null }], today)).toEqual(['SET.DEVICE']);
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: true, valid_to: '2026-11-25', seats: null }], today)).toContain('SET.API');
    expect(tenantMenusOff([{ module_key: 'api_keys', enabled: false, valid_to: null, seats: null }], today)).toContain('SET.API');
  });
  it('branch devices open by themselves with WTS-POS or with already registered devices', () => {
    const pos = [{ module_key: 'pos', enabled: true, valid_to: null, seats: null }];
    expect(tenantMenusOff(pos, today)).toEqual(['SET.API']);
    expect(tenantFeatureStatus(pos, today).find((f) => f.key === 'devices')).toMatchObject({ enabled: false, active: true, auto: [expect.stringMatching(/WTS-POS/)] });
    expect(tenantMenusOff([{ module_key: 'pos', enabled: true, valid_to: '2026-01-01', seats: null }], today)).toContain('SET.DEVICE');   // POS หมดอายุ
    expect(tenantMenusOff([], today, { hasDevices: true })).toEqual(['SET.API']);
  });
});

describe('import from another accounting program (HANDOFF 212 owner 29/11/2569)', () => {
  it('every customer has it with no provider switch, old switch rows (on or off) change nothing; admin-only, hidden from staff', () => {
    expect(TENANT_MENUS.has('OT.IMPORT')).toBe(false);
    expect(isTenantFeatureKey('express_import')).toBe(false);
    expect(TENANT_FEATURES.map((f) => f.key)).not.toContain('express_import');
    for (const enabled of [true, false]) expect(tenantMenusOff([{ module_key: 'express_import', enabled, valid_to: '2026-01-01', seats: null }], today)).not.toContain('OT.IMPORT');
    expect(RETIRED_TENANT_FEATURES.map((f) => f.key)).toEqual(['express_import']);
    expect(ADMIN_MENUS['OT.IMPORT']).toBe('hide');
  });
  it('the menu does not name a program; the page lists real programs only (Express today)', () => {
    const m = flattenMenu().find((x) => x.code === 'OT.IMPORT')!;
    expect([m.label, m.route, m.parent]).toEqual(['นำเข้าจากระบบบัญชีอื่น', '/admin/import', 'OT']);
    expect(m.label).not.toMatch(/express/i);
    expect(IMPORT_SOURCES.map((s) => [s.key, s.label])).toEqual([['express', 'Express (เอ็กซ์เพรส)']]);
    expect(new Set(IMPORT_SOURCES.map((s) => s.key)).size).toBe(IMPORT_SOURCES.length);
    expect([importSourceOf('express')?.key, importSourceOf('nope'), importSourceOf(null)]).toEqual(['express', null, null]);
  });
});
