import { describe, expect, it } from 'vitest';
import { contrastRatio, DEFAULT_UI_THEME, DEFAULT_USER_STYLE, effectiveUiTheme, isDefaultUserStyle, normalizeUiTheme, normalizeUserStyle, THEME_FONTS, THEMES, themeVars, UI_INKS, UI_LOOKS, UI_SIZES, userStyleVars } from './theme.js';

describe('ธีมของแต่ละบริษัท', () => {
  it('every theme stays readable: white text on accent, ink/muted on background and fields', () => {
    expect(new Set(THEMES.map((t) => t.key)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect([t.key, contrastRatio(t.accent, '#ffffff') >= 4.5]).toEqual([t.key, true]);       // ปุ่มหลักตัวอักษรขาว
      expect([t.key, contrastRatio('#2b2840', t.bg) >= 7]).toEqual([t.key, true]);              // ตัวอักษรหลักบนพื้น
      expect([t.key, contrastRatio('#69657f', t.surface2) >= 4.5]).toEqual([t.key, true]);      // ตัวอักษรรองบนพื้นรอง
      expect([t.key, contrastRatio('#2b2840', t.accentSoft) >= 7]).toEqual([t.key, true]);      // แถวที่เลือก/ป้าย
      // พาสเทล: พื้นและแถบสว่างมาก
      for (const c of [t.bg, t.surface2, t.accentSoft, ...t.bar]) expect([t.key, c, contrastRatio(c, '#ffffff') < 1.25]).toEqual([t.key, c, true]);
    }
  });

  it('the default theme equals the original look; unknown values fall back', () => {
    expect(themeVars(DEFAULT_UI_THEME)).toMatchObject({ '--accent': '#6f5db8', '--bg': '#f8f6fc', '--bar': 'linear-gradient(90deg, #e9e3fa 0%, #e0f1fb 50%, #dff5e9 100%)' });
    expect(themeVars(DEFAULT_UI_THEME)['--sans']).toBe(THEME_FONTS[0]!.css);
    expect(normalizeUiTheme({ theme: 'mint', font: 'sarabun' })).toEqual({ theme: 'mint', font: 'sarabun', look: 'flat' });
    expect(normalizeUiTheme({ theme: 'neon', font: 'comic' })).toEqual(DEFAULT_UI_THEME);
    expect(normalizeUiTheme(null)).toEqual(DEFAULT_UI_THEME);
    expect(normalizeUiTheme('x')).toEqual(DEFAULT_UI_THEME);
  });

  it('button/tab look: flat by default, old saved values (no look) stay flat, raised kept, unknown falls back', () => {
    expect(DEFAULT_UI_THEME.look).toBe('flat');
    expect(UI_LOOKS.map((l) => l.key)).toEqual(['flat', 'raised']);
    expect(normalizeUiTheme({ theme: 'peach', font: 'plex' }).look).toBe('flat');
    expect(normalizeUiTheme({ theme: 'peach', font: 'plex', look: 'raised' })).toEqual({ theme: 'peach', font: 'plex', look: 'raised' });
    expect(normalizeUiTheme({ theme: 'peach', font: 'plex', look: '3d' }).look).toBe('flat');
    expect(normalizeUiTheme({ look: 'raised' })).toEqual({ ...DEFAULT_UI_THEME, look: 'raised' });
    expect(Object.keys(themeVars({ ...DEFAULT_UI_THEME, look: 'raised' }))).toEqual(Object.keys(themeVars(DEFAULT_UI_THEME)));
  });

  it('raised look stays readable in every theme: accent text on the light gradient ends, dark ink on the darkest stop', () => {
    // buddy.css [data-look="raised"]: ปุ่มทั่วไปไล่สี #ffffff → --surface-2 (ล่างสุดเข้มสุด) ตัวอักษร --ink
    // รายการตั้งค่าที่เลือก ผสม --accent-soft กับ --line → --accent-soft ตัวอักษร --accent 65% + --ink · ปุ่มหลัก/กลุ่มเมนูที่เปิด --accent → เข้มขึ้น 18% ตัวอักษรขาว
    // ปุ่มกลุ่มที่เลือก (ยุบ) เข้ม 20% → --accent ตัวอักษรขาว · แท็บที่เลือก พื้นขาว ตัวอักษร --accent 65% + --ink · เมนูย่อยที่เลือก --accent 24% บนขาว ตัวอักษร --ink
    const mix = (a: string, b: string, wa: number) => {
      const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const [x, y] = [p(a), p(b)];
      return '#' + x.map((c, i) => Math.round(c * wa + y[i]! * (1 - wa)).toString(16).padStart(2, '0')).join('');
    };
    for (const t of THEMES) {
      for (const bottom of [t.surface2, t.line]) expect([t.key, contrastRatio('#2b2840', bottom) >= 7]).toEqual([t.key, true]);
      expect([t.key, contrastRatio(mix(t.accent, '#2b2840', 0.65), t.accentSoft) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio(mix(t.accent, '#2b2840', 0.65), mix(t.accentSoft, t.line, 0.5)) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#ffffff', mix(t.accent, '#000000', 0.82)) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#ffffff', mix(t.accent, '#000000', 0.8)) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio(mix(t.accent, '#2b2840', 0.65), '#ffffff') >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#2b2840', mix(t.accent, '#ffffff', 0.24)) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#2b2840', mix(t.accent, t.surface2, 0.2)) >= 4.5]).toEqual([t.key, true]);   // กลุ่มเมนู (ล่าง) ตัวอักษร --ink
      // ปุ่มนูนแบบปุ่มกด (เจ้าของ 03/12/2569 รอบสอง): ล่างสุดของหน้าปุ่ม --accent 15% บน --surface-2 · ป้ายเลือกแฟ้ม --accent 16% บน --accent-soft
      expect([t.key, contrastRatio('#2b2840', mix(t.accent, t.surface2, 0.15)) >= 7]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#2b2840', mix(t.accent, t.accentSoft, 0.16)) >= 4.5]).toEqual([t.key, true]);
      expect([t.key, contrastRatio('#69657f', mix(t.accent, t.surface2, 0.15)) >= 3]).toEqual([t.key, true]);   // ตัวอักษรรองบนปุ่ม (ขนาดเล็ก ใช้คู่กับตัวหลัก)
    }
  });

  // สไตล์ของผู้ใช้ (ปุ่ม 🎨 สไตล์ · เจ้าของ 04/12/2569 HANDOFF 248)
  it('user style: empty or junk = company theme, nothing overridden', () => {
    for (const v of [null, undefined, {}, { tone: 'neon', ink: '#ff0000', size: 'huge', font: 'comic', look: 'wavy', bar: 1, head: 'x' }]) {
      expect(normalizeUserStyle(v)).toEqual(DEFAULT_USER_STYLE);
      expect(isDefaultUserStyle(normalizeUserStyle(v))).toBe(true);
      expect(Object.values(userStyleVars(v)).every((x) => x === null)).toBe(true);
    }
    const co = { theme: 'mint', font: 'sarabun', look: 'raised' };
    expect(effectiveUiTheme(co, null)).toEqual(co);
    expect(effectiveUiTheme(co, { tone: 'rose', font: 'system', look: 'flat' })).toEqual({ theme: 'rose', font: 'system', look: 'flat' });
    expect(effectiveUiTheme(null, { size: 'lg' })).toEqual(DEFAULT_UI_THEME);
  });

  it('user style: CSS variables for ink, heading, bar and size', () => {
    const v = userStyleVars({ ink: 'navy', head: 'sky', bar: 'peach', size: 'xl' });
    expect(v['--ink']).toBe('#1b2a4e');
    expect(v['--head-c']).toBe(THEMES.find((t) => t.key === 'sky')!.accent);
    expect(v['--bar']).toContain('#fde4d6');
    expect(v['--ui-zoom']).toBe('1.2');
    expect(userStyleVars({ size: 'md' })['--ui-zoom']).toBeNull();
    expect(UI_SIZES.map((z) => z.zoom)).toEqual([...UI_SIZES.map((z) => z.zoom)].sort((a, b) => a - b));
  });

  it('user style: every text colour reads well on every theme', () => {
    for (const t of THEMES) for (const i of UI_INKS) {
      for (const bottom of [t.bg, t.surface2, t.accentSoft, '#ffffff']) expect([t.key, i.key, contrastRatio(i.ink, bottom) >= 7]).toEqual([t.key, i.key, true]);
      for (const bottom of [t.bg, t.surface2, '#ffffff']) expect([t.key, i.key, contrastRatio(i.muted, bottom) >= 4.5]).toEqual([t.key, i.key, true]);
      // หัวเรื่องสีของชุดอื่น บนพื้นของชุดนี้
      for (const h of THEMES) expect([t.key, h.key, contrastRatio(h.accent, t.bg) >= 4.5]).toEqual([t.key, h.key, true]);
      // ตัวหนังสือบนแถบสีด้านบนของทุกชุด
      for (const b of THEMES) for (const c of b.bar) expect([b.key, i.key, contrastRatio(i.ink, c) >= 7]).toEqual([b.key, i.key, true]);
    }
  });

  it('computes WCAG contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1);
  });
});
