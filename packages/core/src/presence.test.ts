import { describe, expect, it } from 'vitest';
import { agoText, deviceKind, IDLE_LOGOUT_CHOICES, IDLE_LOGOUT_DEFAULT, IDLE_MINUTES, idleState, validIdleMinutes, ONLINE_MINUTES, PLATFORM_MENUS, presenceMenu, presenceMenuInfo, presenceState, PROVIDER_ROUTES, providerOnly } from './index.js';

describe('who is online (HANDOFF 214)', () => {
  it('route → menu code only: ids, query strings and hashes never come back', () => {
    expect(presenceMenu('/sa/invoices/0190a3c2-1111-7aaa-8bbb-123456789abc')).toBe('SA.IV');
    expect(presenceMenu('/sa/invoices/new')).toBe('SA.IV');
    expect(presenceMenu('/sa/invoices?q=IV6811-0001&customer=ABC')).toBe('SA.IV');
    expect(presenceMenu('/fi/ar/bills/123#line-4')).toBe('FI.AR.BI');
    expect(presenceMenu('/reports/center?g=2')).toBe('RP.CENTER');
    expect(presenceMenu('/provider/customers/0190a3c2-1111-7aaa-8bbb-123456789abc')).toBe('PV.CUS');
    expect(presenceMenu('/provider/online')).toBe('PV.ONLINE');
    expect(presenceMenu('/')).toBe('HOME');
    expect(presenceMenu('/print/doc/0190a3c2-1111-7aaa-8bbb-123456789abc?slot=2')).toBe('PRINT');
    // ไม่ใช่หน้าของเมนู / ค่าแปลก = ไม่เก็บอะไร
    for (const bad of ['/doc/0190a3c2-1111-7aaa-8bbb-123456789abc', '/nothing-here', 'sa/invoices', 'javascript:alert(1)', '', 42, null, undefined, { path: '/sa/invoices' }, '/' + 'x'.repeat(400)])
      expect(presenceMenu(bad)).toBeNull();
    // ทุกค่าที่คืนเป็นรหัสเมนูที่รู้จัก ยาวไม่เกินช่อง (code30) ไม่มีตัวเลขยาว/เครื่องหมายของที่อยู่
    for (const p of ['/sa/invoices/1/2/3', '/gl/journals/abc?x=1', '/ic/items/ITEM-0001']) {
      const c = presenceMenu(p)!;
      expect(c).toMatch(/^[A-Z][A-Z0-9.]{1,29}$/);
      expect(presenceMenuInfo(c)).not.toBeNull();
    }
  });
  it('menu name and group come from menu.ts', () => {
    expect(presenceMenuInfo('SA.IV')).toEqual({ label: 'ขายเงินเชื่อ / ขายเงินสด', groups: ['ขาย'] });
    expect(presenceMenuInfo('FI.AR.BI')).toEqual({ label: 'ใบวางบิล', groups: ['การเงิน', 'ลูกหนี้'] });
    expect(presenceMenuInfo('PV.ONLINE')).toEqual({ label: 'ผู้ใช้ที่ออนไลน์อยู่', groups: ['ศูนย์ผู้ให้บริการ'] });
    expect(presenceMenuInfo('HOME')).toEqual({ label: 'หน้าแรก', groups: [] });
    expect(presenceMenuInfo('NOPE')).toBeNull();
    expect(presenceMenuInfo(null)).toBeNull();
  });
  it('online ≤ 5 min · idle 5–15 min (grey) · older = not listed', () => {
    expect([ONLINE_MINUTES, IDLE_MINUTES]).toEqual([5, 15]);
    const now = Date.parse('2026-11-30T10:00:00Z');
    const ago = (m: number) => new Date(now - m * 60_000).toISOString();
    expect(presenceState(ago(0), now)).toBe('online');
    expect(presenceState(ago(4.9), now)).toBe('online');
    expect(presenceState(ago(5), now)).toBe('online');
    expect(presenceState(ago(5.1), now)).toBe('idle');
    expect(presenceState(ago(15), now)).toBe('idle');
    expect(presenceState(ago(15.1), now)).toBeNull();
    expect(presenceState(null, now)).toBeNull();
    expect(presenceState('not a date', now)).toBeNull();
  });
  it('device from the browser name: phone/tablet vs computer', () => {
    expect(deviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).toBe('mobile');
    expect(deviceKind('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe('mobile');
    expect(deviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe('desktop');
    expect(deviceKind('')).toBe('desktop');
    expect(deviceKind(null)).toBe('desktop');
  });
  it('"x minutes ago" text', () => {
    const now = Date.parse('2026-11-30T10:00:00Z');
    expect(agoText(new Date(now - 20_000), now)).toBe('เมื่อสักครู่');
    expect(agoText(new Date(now - 2 * 60_000 - 5_000), now)).toBe('2 นาทีที่แล้ว');
    expect(agoText(new Date(now - 65 * 60_000), now)).toBe('1 ชม. 5 นาทีที่แล้ว');
    expect(agoText(new Date(now - 120 * 60_000), now)).toBe('2 ชม.ที่แล้ว');
    expect(agoText(new Date(now + 30_000), now)).toBe('เมื่อสักครู่');
  });
  it('the screen is provider-only and opens without choosing a company', () => {
    expect(PLATFORM_MENUS.has('PV.ONLINE')).toBe(true);
    expect(providerOnly(presenceMenu('/provider/online')!)).toBe(true);
    expect(PROVIDER_ROUTES).toContain('/provider/online');
  });
  it('auto sign-out when idle: warn in the last minute, sign out at the set minutes, 0 = never', () => {
    const now = Date.parse('2026-12-16T10:00:00Z');
    const ago = (sec: number) => now - sec * 1000;
    expect(IDLE_LOGOUT_DEFAULT).toBe(60);
    expect(validIdleMinutes(60) && validIdleMinutes(0) && validIdleMinutes(480)).toBe(true);
    expect(validIdleMinutes(7) || validIdleMinutes(-1) || validIdleMinutes(1000)).toBe(false);
    expect(IDLE_LOGOUT_CHOICES).toContain(IDLE_LOGOUT_DEFAULT);
    expect(idleState(ago(10), now, 60)).toEqual({ state: 'ok', secondsLeft: 3590 });
    expect(idleState(ago(59 * 60 - 1), now, 60).state).toBe('ok');
    expect(idleState(ago(59 * 60), now, 60)).toEqual({ state: 'warn', secondsLeft: 60 });
    expect(idleState(ago(60 * 60 - 5), now, 60)).toEqual({ state: 'warn', secondsLeft: 5 });
    expect(idleState(ago(60 * 60), now, 60)).toEqual({ state: 'out', secondsLeft: 0 });
    expect(idleState(ago(15 * 60 + 30), now, 15).state).toBe('out');
    expect(idleState(ago(999 * 60), now, 0).state).toBe('ok');
  });
});
