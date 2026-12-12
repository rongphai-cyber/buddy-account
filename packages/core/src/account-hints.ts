import { textSim } from './ai-bill.js';

/**
 * แนะนำเลขที่บัญชีให้บรรทัดบิล (AI อ่านบิลลงสมุดรายวัน · เจ้าของ 12/12/2569 "ระบบจะได้เรียนรู้ของแต่ละบริษัท … ให้ผู้ใช้สอนการลงบัญชีตัวอย่างไว้ให้")
 * ลำดับ: กฎที่ผู้ใช้สอน (คำในรายการ > เลขผู้เสียภาษีผู้ขาย > ชื่อผู้ขาย) → ประวัติใบสำคัญที่ลงจริงของบริษัทนี้ (รวมที่แก้ใน Excel แล้วนำเข้า)
 * คำนวณสดจากข้อมูลทุกครั้ง — ไม่มียอดสะสม/ตัวนับที่ต้องคำนวณใหม่
 */
export type AccountRuleType = 'T' | 'N' | 'K';
export const ACCOUNT_RULE_LABEL: Record<AccountRuleType, string> = { T: 'เลขผู้เสียภาษีผู้ขาย', N: 'ชื่อผู้ขายมีคำ', K: 'รายการในบิลมีคำ' };
export interface AccountRuleLike { match_type: AccountRuleType; match_text: string; account_no: string; account_name: string }
/** บรรทัดเดบิตในใบสำคัญที่ลงแล้ว: head = คำอธิบายใบสำคัญ · party_tax_id = เลขผู้เสียภาษีในแฟ้มภาษีของใบนั้น (ถ้ามี) */
export interface HintHistoryLine { description: string | null; head: string | null; party_tax_id: string | null; account_no: string; account_name: string }
export interface AccountHint { account_no: string; account_name: string; source: 'rule' | 'history'; reason: string }

const low = (s: string | null | undefined) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
/** ชื่อผู้ขายแบบตัดคำนำหน้า/ท้ายนิติบุคคล — ใช้เทียบกับคำอธิบายใบสำคัญ */
export function supplierCore(name: string | null | undefined): string {
  return low(name).replace(/บริษัท|ห้างหุ้นส่วนจำกัด|ห้างหุ้นส่วนสามัญ|ห้างหุ้นส่วน|หจก\.?|บจก\.?|จำกัด|\(มหาชน\)|มหาชน|สาขา.*$|co\.,?|ltd\.?|limited|company|public|\(thailand\)|\(ประเทศไทย\)/gi, ' ').replace(/[.,()]/g, ' ').replace(/\s+/g, ' ').trim();
}
/** ข้อความกฎ: เลขผู้เสียภาษี = ตัวเลขล้วน · คำ = ตัดช่องว่างซ้ำ ตัวพิมพ์เล็ก */
export function normalizeRuleText(type: AccountRuleType, text: string): string {
  return type === 'T' ? text.replace(/\D/g, '') : low(text);
}

export function accountHints(supplier: { name: string | null; tax_id: string | null }, lines: string[], rules: AccountRuleLike[], history: HintHistoryLine[]): Array<AccountHint | null> {
  const tax = String(supplier.tax_id ?? '').replace(/\D/g, '');
  const name = low(supplier.name), core = supplierCore(supplier.name);
  const ruleOf = (t: AccountRuleType) => rules.filter((r) => r.match_type === t);
  const byTax = tax.length === 13 ? ruleOf('T').find((r) => r.match_text === tax) : undefined;
  const byName = ruleOf('N').filter((r) => r.match_text && name.includes(low(r.match_text))).sort((a, b) => b.match_text.length - a.match_text.length)[0];
  const sameSup = (h: HintHistoryLine) => (tax.length === 13 && h.party_tax_id === tax) || (core.length >= 3 && supplierCore(h.head).includes(core));
  return lines.map((desc) => {
    const d = low(desc);
    const kw = ruleOf('K').filter((r) => r.match_text && d.includes(low(r.match_text))).sort((a, b) => b.match_text.length - a.match_text.length)[0];
    const rule = kw ?? byTax ?? byName;
    if (rule) return { account_no: rule.account_no, account_name: rule.account_name, source: 'rule', reason: `แนวทาง: ${ACCOUNT_RULE_LABEL[rule.match_type]} "${rule.match_text}"` };
    // ประวัติ: รายการคล้ายกัน (≥ 0.6) หรือผู้ขายเดียวกัน — นับรายบัญชี เลือกที่คล้ายและผู้ขายเดียวกันมากที่สุด
    const agg = new Map<string, { name: string; sim: number; same: number; simSame: number; best: number }>();
    for (const h of history) {
      const s = textSim(desc, h.description), same = sameSup(h);
      if (s < 0.6 && !same) continue;
      const g = agg.get(h.account_no) ?? { name: h.account_name, sim: 0, same: 0, simSame: 0, best: 0 };
      if (s >= 0.6) g.sim++;
      if (same) g.same++;
      if (same && s >= 0.6) g.simSame++;
      g.best = Math.max(g.best, s);
      agg.set(h.account_no, g);
    }
    const top = [...agg.entries()].sort((p, q) => q[1].simSame - p[1].simSame || q[1].sim - p[1].sim || q[1].same - p[1].same || q[1].best - p[1].best)[0];
    if (!top) return null;
    const [no, g] = top;
    const reason = g.sim ? `เคยลงรายการคล้ายกันที่บัญชีนี้ ${g.sim} ครั้ง${g.simSame ? ` (กับผู้ขายนี้ ${g.simSame} ครั้ง)` : ''}` : `เคยลงกับผู้ขายนี้ที่บัญชีนี้ ${g.same} ครั้ง`;
    return { account_no: no, account_name: g.name, source: 'history', reason };
  });
}
