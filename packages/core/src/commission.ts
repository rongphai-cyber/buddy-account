import Decimal from 'decimal.js';
import { d, round2, ZERO, type MoneyInput } from './money.js';
import { allocate } from './doc-calc.js';

/**
 * ค่าคอมมิชชั่นพนักงานขาย (HANDOFF 230 · เจ้าของ 01/12/2569 "ขอเพิ่มรายชื่อพนักงานขาย และกำหนดค่าคอมมิชั่นหลายๆ แบบ
 * และบันทึกค่าคอมฯ ค้างจ่าย" — ตอบ "ก ใช้ค่าแนะนำทั้งหมด"):
 *  - ฐาน: % ของยอดขายก่อน VAT (S) · % ของกำไรขั้นต้น (G) · บาทต่อหน่วย (Q)
 *  - คิดเมื่อ: เก็บเงินได้แล้ว (C ค่าเริ่มต้น — ตามสัดส่วนยอดรับชำระ) หรือ ออกบิล (I)
 *  - ขั้นบันได: ทั้งยอดได้อัตราของขั้นที่ถึง (W) หรือคิดเฉพาะส่วนที่เกินแต่ละขั้น (M) · ขั้นวัดเป็นจำนวนเงิน (A) หรือ % ของเป้า (T)
 *  - อัตราพิเศษ: ลูกค้า+สินค้า > สินค้า > หมวดสินค้า > ลูกค้า > ขั้นบันได/อัตราพื้นฐาน (ระบุเจาะจงที่สุดชนะ)
 *  - ลดหนี้: ยอดติดลบในงวด · รวมทั้งงวดติดลบ = ยกไปหักงวดถัดไป (ไม่ตั้งค้างจ่ายติดลบ)
 * ส่วนนี้ไม่ขึ้นกับฐานข้อมูล (CLAUDE.md ข้อ 9) — เซิร์ฟเวอร์หารายการขาย/รับชำระแล้วส่งมาคำนวณ
 */

export type CommissionBasis = 'C' | 'I';
export type CommissionMeasure = 'S' | 'G' | 'Q';
export type CommissionTierMode = 'N' | 'W' | 'M';
export type CommissionTierUnit = 'A' | 'T';

export const COMMISSION_BASIS: Record<CommissionBasis, string> = { C: 'เมื่อเก็บเงินได้แล้ว', I: 'เมื่อออกบิล' };
export const COMMISSION_MEASURE: Record<CommissionMeasure, string> = { S: '% ของยอดขายก่อน VAT', G: '% ของกำไรขั้นต้น', Q: 'บาทต่อหน่วยสินค้า' };
export const COMMISSION_TIER_MODE: Record<CommissionTierMode, string> = { N: 'ไม่มีขั้นบันได', W: 'ทั้งยอดได้อัตราของขั้นที่ถึง', M: 'คิดเฉพาะส่วนที่เกินแต่ละขั้น' };
export const COMMISSION_TIER_UNIT: Record<CommissionTierUnit, string> = { A: 'จำนวนเงิน', T: '% ของเป้าการขาย' };
export const SALESPERSON_KIND: Record<'E' | 'P' | 'C', string> = { E: 'พนักงานของบริษัท', P: 'ตัวแทนภายนอก (บุคคลธรรมดา)', C: 'ตัวแทนภายนอก (นิติบุคคล)' };
/** วิธีจ่ายค่าคอมฯ และภาษีหัก ณ ที่จ่ายตามประเภทพนักงานขาย (แสดงเป็นคำแนะนำบนหน้าจอ) */
export const SALESPERSON_KIND_PAY: Record<'E' | 'P' | 'C', string> = {
  E: 'จ่ายผ่านรอบเงินเดือน (ดึงค่าคอมฯ ค้างจ่ายให้เอง) หักภาษีแบบเงินเดือน ภ.ง.ด.1',
  P: 'จ่ายด้วยใบสำคัญจ่าย — เงินได้ 40(2) หักภาษีแบบเงินเดือน (ภ.ง.ด.1)',
  C: 'จ่ายด้วยใบสำคัญจ่าย — หักภาษี ณ ที่จ่าย 3% (ภ.ง.ด.53)',
};

export interface CommissionTier { from_value: MoneyInput; rate: MoneyInput }
export interface CommissionOverride { customer_id?: string | null; item_id?: string | null; item_category_code?: string | null; rate: MoneyInput; label?: string | null }
export interface CommissionScheme {
  basis: CommissionBasis; measure: CommissionMeasure; rate: MoneyInput;
  tier_mode: CommissionTierMode; tier_unit: CommissionTierUnit;
  tiers: CommissionTier[]; overrides: CommissionOverride[];
}
/** พนักงานขายที่ไม่ได้เลือกแบบ = อัตราค่าคอมฯ % ของยอดขายก่อน VAT เมื่อเก็บเงินได้แล้ว */
export function defaultScheme(rate: MoneyInput): CommissionScheme {
  return { basis: 'C', measure: 'S', rate: d(rate).toString(), tier_mode: 'N', tier_unit: 'A', tiers: [], overrides: [] };
}

/** ตรวจแบบค่าคอมฯ ก่อนบันทึก — คืนข้อความผิดพลาดพร้อมวิธีแก้ */
export function checkScheme(s: CommissionScheme): string[] {
  const e: string[] = [];
  const pct = s.measure !== 'Q';
  const bad = (v: MoneyInput) => { try { return d(v).isNaN(); } catch { return true; } };
  if (bad(s.rate) || d(s.rate).lt(0)) e.push('อัตราพื้นฐานต้องเป็นตัวเลขไม่ติดลบ');
  else if (pct && d(s.rate).gt(100)) e.push('อัตราพื้นฐานต้องไม่เกิน 100%');
  if (s.tier_mode !== 'N') {
    if (s.measure === 'Q') e.push('ฐานบาทต่อหน่วยใช้ขั้นบันไดไม่ได้ — เลือก "ไม่มีขั้นบันได" หรือเปลี่ยนฐานเป็น % ของยอดขาย/กำไรขั้นต้น');
    if (!s.tiers.length) e.push('ป้อนขั้นบันไดอย่างน้อย 1 ขั้น หรือเลือก "ไม่มีขั้นบันได"');
    let prev: Decimal | null = null;
    s.tiers.forEach((t, i) => {
      if (bad(t.from_value) || d(t.from_value).lte(0)) e.push(`ขั้นที่ ${i + 1}: "ตั้งแต่" ต้องมากกว่า 0`);
      else if (prev && d(t.from_value).lte(prev)) e.push(`ขั้นที่ ${i + 1}: "ตั้งแต่" ต้องมากกว่าขั้นก่อนหน้า — เรียงจากน้อยไปมาก`);
      if (bad(t.rate) || d(t.rate).lt(0) || d(t.rate).gt(100)) e.push(`ขั้นที่ ${i + 1}: อัตราต้องอยู่ระหว่าง 0–100%`);
      if (!bad(t.from_value)) prev = d(t.from_value);
    });
  }
  const seen = new Set<string>();
  s.overrides.forEach((o, i) => {
    if (!o.customer_id && !o.item_id && !o.item_category_code) e.push(`อัตราพิเศษบรรทัดที่ ${i + 1}: เลือกลูกค้า สินค้า หรือหมวดสินค้าอย่างน้อย 1 อย่าง`);
    if (o.item_id && o.item_category_code) e.push(`อัตราพิเศษบรรทัดที่ ${i + 1}: เลือกสินค้าหรือหมวดสินค้าอย่างใดอย่างหนึ่ง`);
    if (bad(o.rate) || d(o.rate).lt(0) || (pct && d(o.rate).gt(100))) e.push(`อัตราพิเศษบรรทัดที่ ${i + 1}: อัตรา${pct ? 'ต้องอยู่ระหว่าง 0–100%' : 'ต้องไม่ติดลบ'}`);
    const k = `${o.customer_id ?? ''}|${o.item_id ?? ''}|${o.item_category_code ?? ''}`;
    if (seen.has(k)) e.push(`อัตราพิเศษบรรทัดที่ ${i + 1}: ซ้ำกับบรรทัดก่อนหน้า`);
    seen.add(k);
  });
  return e;
}

/** รายการที่นำมาคิด (บรรทัดขาย × สัดส่วนที่นับในงวด) — ค่าติดลบ = ลดหนี้/รับคืน */
export interface CommissionEntry {
  key: string; customer_id: string | null; item_id: string | null; item_category_code: string | null;
  qty: MoneyInput; sales: MoneyInput; cost: MoneyInput;
}
export interface CommissionLineResult { key: string; base: string; rate: string | null; rate_source: string; commission: string }
export interface CommissionResult {
  lines: CommissionLineResult[];
  base_total: string;
  /** อัตราของขั้นที่ถึง (W) หรืออัตราเฉลี่ยของส่วนที่ไม่มีอัตราพิเศษ (M) · null = ไม่มีขั้นบันได */
  tier_rate: string | null;
  tier_label: string;
  commission: string; carry_in: string; accrued: string; carry_out: string;
  warnings: string[];
}

/** ฐานของรายการตามแบบ */
export function commissionBase(m: CommissionMeasure, e: Pick<CommissionEntry, 'qty' | 'sales' | 'cost'>): Decimal {
  return m === 'Q' ? d(e.qty) : m === 'G' ? d(e.sales).minus(d(e.cost)) : d(e.sales);
}

/** อัตราพิเศษที่ตรงกับรายการ (เจาะจงที่สุดชนะ) */
export function findOverride(overrides: CommissionOverride[], e: Pick<CommissionEntry, 'customer_id' | 'item_id' | 'item_category_code'>): { o: CommissionOverride; source: string } | null {
  const pick = (f: (o: CommissionOverride) => boolean, source: string) => { const o = overrides.find(f); return o ? { o, source } : null; };
  return pick((o) => !!o.customer_id && !!o.item_id && o.customer_id === e.customer_id && o.item_id === e.item_id, 'ลูกค้า+สินค้า')
    ?? pick((o) => !o.customer_id && !!o.item_id && o.item_id === e.item_id, 'สินค้า')
    ?? pick((o) => !o.customer_id && !o.item_id && !!o.item_category_code && o.item_category_code === e.item_category_code, 'หมวดสินค้า')
    ?? pick((o) => !!o.customer_id && !!o.item_category_code && !o.item_id && o.customer_id === e.customer_id && o.item_category_code === e.item_category_code, 'ลูกค้า+หมวดสินค้า')
    ?? pick((o) => !!o.customer_id && !o.item_id && !o.item_category_code && o.customer_id === e.customer_id, 'ลูกค้า');
}

/** ขั้นบันได: อัตรา (%) ที่ใช้กับฐานรวม total — W ทั้งยอด · M เฉลี่ยจากการคิดแยกส่วนที่เกินแต่ละขั้น */
export function tierRate(s: CommissionScheme, total: Decimal, target: Decimal | null): { rate: Decimal; label: string; warn?: string } {
  const base = d(s.rate);
  if (s.tier_mode === 'N' || !s.tiers.length) return { rate: base, label: 'อัตราพื้นฐาน' };
  let warn: string | undefined;
  const thresholds = s.tiers.map((t) => {
    if (s.tier_unit === 'T') {
      if (!target || target.lte(0)) { warn = 'ยังไม่มีเป้าการขายของงวด — ใช้อัตราพื้นฐาน (ใส่เป้าที่ รายละเอียดพนักงานขาย › เป้าการขาย)'; return null; }
      return target.times(d(t.from_value)).div(100);
    }
    return d(t.from_value);
  });
  if (warn) return { rate: base, label: 'อัตราพื้นฐาน', warn };
  const steps = s.tiers.map((t, i) => ({ from: thresholds[i]!, rate: d(t.rate), no: i + 1 }));
  if (s.tier_mode === 'W') {
    let rate = base, label = 'อัตราพื้นฐาน (ยังไม่ถึงขั้นแรก)';
    for (const st of steps) if (total.gte(st.from)) { rate = st.rate; label = `ขั้นที่ ${st.no}`; }
    return { rate, label };
  }
  // M: ส่วนต่ำกว่าขั้นแรก = อัตราพื้นฐาน แล้วแต่ละช่วงคิดอัตราของขั้นนั้น
  if (total.lte(0)) return { rate: base, label: 'อัตราพื้นฐาน' };
  const bounds = [{ from: ZERO, rate: base }, ...steps.map((x) => ({ from: x.from, rate: x.rate }))];
  let c = ZERO, reached = 0;
  bounds.forEach((b, i) => {
    const hi = i + 1 < bounds.length ? Decimal.min(total, bounds[i + 1]!.from) : total;
    if (hi.gt(b.from)) { c = c.plus(hi.minus(b.from).times(b.rate)); if (i > 0) reached = i; }
  });
  return { rate: c.div(total), label: reached ? `คิดแยกตามขั้น (ถึงขั้นที่ ${reached})` : 'อัตราพื้นฐาน (ยังไม่ถึงขั้นแรก)' };
}

/**
 * คิดค่าคอมฯ ของพนักงานขายหนึ่งคนในงวด
 * ฐานรวมทั้งงวด (รวมรายการที่มีอัตราพิเศษ) ใช้หาขั้นบันได · รายการที่มีอัตราพิเศษคิดอัตราของตัวเอง
 * รายการที่เหลือคิดรวมกันแล้วเฉลี่ยกลับรายบรรทัดตามฐาน (ปัดเศษให้ผลรวมตรง)
 */
export function computeCommission(s: CommissionScheme, entries: CommissionEntry[], opt: { target?: MoneyInput; carry_in?: MoneyInput } = {}): CommissionResult {
  const warnings: string[] = [];
  const target = opt.target == null || opt.target === '' ? null : d(opt.target);
  const pct = s.measure !== 'Q';
  const rows = entries.map((e) => ({ e, base: commissionBase(s.measure, e), ov: findOverride(s.overrides, e) }));
  const total = rows.reduce((t, r) => t.plus(r.base), ZERO);
  const tr = pct ? tierRate(s, total, target) : { rate: d(s.rate), label: 'อัตราพื้นฐาน' as string, warn: undefined as string | undefined };
  if (tr.warn) warnings.push(tr.warn);
  const amt = (base: Decimal, rate: Decimal) => (pct ? base.times(rate).div(100) : base.times(rate));
  const out = new Map<string, CommissionLineResult>();
  for (const r of rows.filter((x) => x.ov)) {
    const rate = d(r.ov!.o.rate);
    out.set(r.e.key, { key: r.e.key, base: r.base.toFixed(4), rate: rate.toDecimalPlaces(4).toString(), rate_source: r.ov!.o.label ? `${r.ov!.source} ${r.ov!.o.label}` : r.ov!.source, commission: round2(amt(r.base, rate)).toFixed(2) });
  }
  const pool = rows.filter((x) => !x.ov);
  const poolBase = pool.reduce((t, r) => t.plus(r.base), ZERO);
  const poolTotal = round2(amt(poolBase, tr.rate));
  const split = pool.length ? allocate(poolTotal, pool.map((r) => r.base)) : [];
  pool.forEach((r, i) => out.set(r.e.key, { key: r.e.key, base: r.base.toFixed(4), rate: tr.rate.toDecimalPlaces(4).toString(), rate_source: tr.label, commission: (split[i] ?? ZERO).toFixed(2) }));
  const lines = entries.map((e) => out.get(e.key)!);
  const commission = lines.reduce((t, l) => t.plus(d(l.commission)), ZERO);
  const carryIn = Decimal.min(d(opt.carry_in), ZERO);
  const net = commission.plus(carryIn);
  return {
    lines, base_total: total.toFixed(4), tier_rate: s.tier_mode === 'N' || !pct ? null : tr.rate.toDecimalPlaces(4).toString(), tier_label: tr.label,
    commission: commission.toFixed(2), carry_in: carryIn.toFixed(2), accrued: Decimal.max(net, ZERO).toFixed(2), carry_out: Decimal.min(net, ZERO).toFixed(2), warnings,
  };
}

/**
 * สัดส่วนที่นับเมื่อเก็บเงินได้: ยอดรับชำระ ÷ ยอดรวมของบิล (ยอดสุทธิรวม VAT + มัดจำที่หักในบิล)
 * ไม่เกิน 1 · บิลยอด 0 = 0
 */
export function collectedShare(amount: MoneyInput, billTotal: MoneyInput): Decimal {
  const t = d(billTotal).abs();
  if (t.isZero()) return ZERO;
  return Decimal.min(d(amount).abs().div(t), new Decimal(1)).toDecimalPlaces(10);
}

/** เลขที่รอบค่าคอมฯ: CM + ปี 2 หลัก (ตามระบบปีของบริษัท) + เดือน + ลำดับ 4 หลัก */
export function commissionRunPrefix(date: string, yearSystem: 'B' | 'C' | string): string {
  const y = Number(date.slice(0, 4)) + (yearSystem === 'B' ? 543 : 0);
  return `CM${String(y).slice(-2)}${date.slice(5, 7)}`;
}
