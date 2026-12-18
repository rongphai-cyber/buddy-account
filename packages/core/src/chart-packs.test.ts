import { describe, expect, it } from 'vitest';
import { CHART_PACKS, composeChart, hasBankNumber, packsForStarter, starterForPacks, type ChartPackKey } from './chart-packs.js';
import { GL_ROLES } from './gl-link.js';

const ALL: ChartPackKey[] = ['TRADE', 'SERVICE', 'MFG', 'NPO'];
const combos: ChartPackKey[][] = [];
for (let m = 1; m < 16; m++) combos.push(ALL.filter((_, i) => m & (1 << i)));
const byNo = (packs: ChartPackKey[]) => new Map(composeChart(packs).accounts.map((a) => [a.no, a]));

describe('ready-made charts by business type (HANDOFF 347)', () => {
  it('has the four packs; at least one is required', () => {
    expect(CHART_PACKS.map((p) => p.key)).toEqual(ALL);
    expect(() => composeChart([])).toThrow();
  });

  for (const packs of combos) {
    it(`${packs.join('+')}: unique numbers, valid tree, postable roles, no business data`, () => {
      const c = composeChart(packs);
      const m = new Map(c.accounts.map((a) => [a.no, a]));
      expect(m.size).toBe(c.accounts.length);
      const kids = new Set(c.accounts.map((a) => a.parent).filter(Boolean));
      for (const a of c.accounts) {
        expect(a.no).toMatch(/^\d{4}-\d{2}$/);
        expect(a.th.length).toBeLessThanOrEqual(120);
        expect((a.en ?? '').length).toBeLessThanOrEqual(120);
        if (a.parent) {
          const p = m.get(a.parent)!;
          expect(p, `${a.no} parent ${a.parent}`).toBeTruthy();
          expect(p.control).toBe(true);
          expect(p.level).toBe(a.level - 1);
          expect(p.group).toBe(a.group);
        } else expect(a.level).toBe(1);
        if (a.control) expect(kids.has(a.no), `${a.no} control without children`).toBe(true);
        expect(a.side).toBe(a.group === '1' || a.group === '5' ? 'D' : 'C');
        // ไม่มีเลขบัญชีธนาคาร/ชื่อกิจการ/ชื่อคน
        expect(hasBankNumber(a.th) || hasBankNumber(a.en)).toBe(false);
        expect(a.th).not.toMatch(/(^|[-\s])(นาย|นาง|น\.ส\.)\s?[ก-๙]|บจ\.|บริษัท .+ จำกัด|\.\.\./);
      }
      // บทบาทที่ระบบต้องใช้ทุกผัง
      for (const r of ['CASH', 'AR', 'AP', 'CASH_SALES', 'CREDIT_SALES', 'SALES_RETURN', 'SALES_DISCOUNT', 'INPUT_VAT', 'OUTPUT_VAT', 'WHT_PAYABLE', 'PREPAID_TAX', 'RETAINED_EARNINGS', 'SUSPENSE', 'COGS', 'PURCHASES', 'INVENTORY'].filter((r) => !['INVENTORY', 'COGS'].includes(r) || !(packs.length === 1 && packs[0] === 'NPO')))
        expect(c.default_roles[r], r).toBeTruthy();
      const known = new Set(GL_ROLES.map((g) => g.role));
      for (const [role, no] of Object.entries(c.default_roles)) {
        expect(known.has(role), role).toBe(true);
        expect(m.has(no), `${role} ${no}`).toBe(true);
        if (role !== 'FIXED_ASSET') expect(m.get(no)!.control, `${role} ${no}`).toBe(false);
      }
    });
  }

  it('packs add their own accounts; combined = union with no duplicates', () => {
    const t = byNo(['TRADE']), s = byNo(['SERVICE']), mf = byNo(['MFG']), n = byNo(['NPO']), all = byNo(ALL);
    expect(t.has('4100-11') && t.has('5110-00') && !t.has('4200-10') && !t.has('1140-01')).toBe(true);
    expect(s.has('4200-10') && s.has('5160-01') && !s.has('4100-11') && !s.has('5110-00')).toBe(true);
    expect(s.get('1140-02')!.th).toBe('วัสดุคงเหลือ');
    expect(t.get('1140-02')!.th).toBe('สินค้าคงเหลือ');
    expect(mf.has('1140-01') && mf.has('5150-00') && mf.has('4100-12') && mf.has('5130-06') && mf.has('1130-01')).toBe(true);
    expect(n.has('4400-01') && n.has('3500-01') && !n.has('3100-00') && !n.has('7000-00') && !n.has('4100-11')).toBe(true);
    expect(n.get('3000-00')!.th).toBe('ส่วนของกองทุน');
    expect(n.get('3200-00')!.th).toContain('รายได้สูง');
    expect(all.get('3000-00')!.th).toBe('ส่วนของผู้ถือหุ้น');
    for (const k of [...t.keys(), ...s.keys(), ...mf.keys(), ...n.keys()]) expect(all.has(k), k).toBe(true);
    expect(all.size).toBe(new Set([...t.keys(), ...s.keys(), ...mf.keys(), ...n.keys()]).size);
    expect(composeChart(['SERVICE']).default_roles.CASH_SALES).toBe('4200-10');
    expect(composeChart(['NPO']).default_roles.CASH_SALES).toBe('4400-01');
    expect(composeChart(['TRADE', 'SERVICE']).default_roles.CASH_SALES).toBe('4100-11');
  });

  it('bank account numbers in names are detected', () => {
    for (const x of ['C/A - BBL 531-3-01174-3', 'S/A - SCB 840-204673-1', 'C/A - BBL 8401010019005116501', 'SCB-F-840-1-0003536', 'C/A - BBL 423-3-04339', 'บัญชีออมทรัพย์ ธนาคารกรุงไทย 501-0-74167-9'])
      expect(hasBankNumber(x), x).toBe(true);
    for (const x of ['เงินฝากออมทรัพย์-บัญชีหลัก', 'ภาษีหัก ณ ที่จ่ายค้างจ่าย ภ.ง.ด.3/53', 'ค่าเสื่อมราคา 2569', '1112-01', null, ''])
      expect(hasBankNumber(x), String(x)).toBe(false);
  });

  it('starter and packs line up', () => {
    expect(packsForStarter('SERVICE')).toEqual(['SERVICE']);
    expect(packsForStarter('MFG')).toEqual(['MFG']);
    expect(packsForStarter('TRADE')).toEqual(['TRADE']);
    expect(packsForStarter(undefined)).toEqual(['TRADE']);
    expect(starterForPacks(['NPO'])).toBe('SERVICE');
    expect(starterForPacks(['SERVICE', 'MFG'])).toBe('MFG');
    expect(starterForPacks(['SERVICE', 'TRADE'])).toBe('TRADE');
  });
});
