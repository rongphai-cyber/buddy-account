import { describe, it, expect } from 'vitest';
import { accountHints, normalizeRuleText, supplierCore, type AccountRuleLike, type HintHistoryLine } from './account-hints.js';

const R = (match_type: AccountRuleLike['match_type'], match_text: string, account_no: string): AccountRuleLike => ({ match_type, match_text, account_no, account_name: `บัญชี ${account_no}` });
const H = (description: string, account_no: string, head: string | null = null, party_tax_id: string | null = null): HintHistoryLine => ({ description, account_no, account_name: `บัญชี ${account_no}`, head, party_tax_id });

describe('แนะนำเลขที่บัญชีจากแนวทาง + ประวัติ (เจ้าของ 12/12/2569)', () => {
  const sup = { name: 'บริษัท ออฟฟิศเมท จำกัด (มหาชน)', tax_id: '0107561000013' };
  it('กฎคำในรายการ > เลขผู้เสียภาษี > ชื่อผู้ขาย', () => {
    const rules = [R('N', 'ออฟฟิศเมท', '5310-01'), R('T', '0107561000013', '5310-02'), R('K', 'ถ่าน', '5310-03')];
    const h = accountHints(sup, ['ถ่าน AA 8 ก้อน', 'ซองเอกสาร A4'], rules, []);
    expect(h.map((x) => [x?.account_no, x?.source])).toEqual([['5310-03', 'rule'], ['5310-02', 'rule']]);
    expect(h[0]!.reason).toContain('รายการในบิลมีคำ "ถ่าน"');
    expect(accountHints({ name: sup.name, tax_id: null }, ['ซองเอกสาร'], rules, [])[0]!.account_no).toBe('5310-01');
  });
  it('ประวัติ: รายการคล้าย + ผู้ขายเดียวกันมาก่อน · ไม่มีอะไรคล้าย = null', () => {
    const hist = [H('ซองเอกสาร A4 สีน้ำตาล', '5320-01', 'ออฟฟิศเมท INV1', '0107561000013'), H('ซองเอกสาร A4', '5999-00', 'ร้านอื่น'), H('ซองเอกสาร A4 แพ็ค', '5999-00', 'ร้านอื่น 2'),
      H('กระดาษ A4', '5320-01', 'บริษัท ออฟฟิศเมท จำกัด (มหาชน) RC9')];
    const h = accountHints(sup, ['ซองเอกสาร A4', 'ค่าบริการติดตั้งระบบ'], [], hist);
    expect(h[0]).toMatchObject({ account_no: '5320-01', source: 'history' });
    expect(h[0]!.reason).toContain('กับผู้ขายนี้');
    // บรรทัดที่ไม่คล้าย แต่ผู้ขายเดียวกัน = บัญชีที่เคยลงกับผู้ขายนี้
    expect(h[1]).toMatchObject({ account_no: '5320-01', reason: 'เคยลงกับผู้ขายนี้ที่บัญชีนี้ 2 ครั้ง' });
    expect(accountHints({ name: 'ร้านใหม่', tax_id: null }, ['ค่าซ่อมแอร์'], [], hist)).toEqual([null]);
  });
  it('ชื่อผู้ขายแบบตัดคำนิติบุคคล · ข้อความกฎ', () => {
    expect(supplierCore('บริษัท ออฟฟิศเมท จำกัด (มหาชน) สาขารังสิต')).toBe('ออฟฟิศเมท');
    expect(supplierCore('LAZADA Co., Ltd.')).toBe('lazada');
    expect(normalizeRuleText('T', '0-1075-61000-01-3')).toBe('0107561000013');
    expect(normalizeRuleText('K', '  LAZADA   Ref ')).toBe('lazada ref');
  });
});
