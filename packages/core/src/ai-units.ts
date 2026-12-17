import { d } from './money.js';

/**
 * หน่วย AI (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่คุณแนะนำ แบบ ก." — docs/research/mcp-and-ai-pricing.md ข้อ 4)
 * ตัวนับกลางของ AI ที่ WTS จ่ายให้ (ลูกค้าเข้าใจง่ายกว่าโทเคน): อ่านบิลรุ่นประหยัด 1 ใบ = 1 หน่วย
 * งาน × รุ่น — รุ่นแพงนับหลายหน่วย ปิดช่องขาดทุน (Opus บิลละ 2–5 บาท > ส่วนเกินเดิม 2 บาท/บิล)
 * คิดตอนบันทึกการใช้ (sys_ai_usage.units) — กติกาเปลี่ยนภายหลังไม่ย้อนแก้ของเดิม · migration 0112 ย้อนคิดของเดิมด้วยกติกาเดียวกัน
 */
export const AI_UNIT_BASE: Record<string, string> = {
  BILL: '1',      // อ่านบิล/ใบเสร็จ 1 ใบ (รวมแนะนำรหัส)
  SUGGEST: '0',   // แนะนำรหัสหลังอ่านบิล — รวมอยู่ในการอ่านบิลแล้ว
  MAP: '0.2',     // จับคู่คอลัมน์ Excel
  ASK: '0.2',     // ถามข้อมูลบริษัท 1 ข้อ (ตอบด้วยคำค้นโดยไม่ใช้ AI = ไม่นับ)
  EXCEL: '2',     // ร่างใบสำคัญจาก Excel ทีละ 60 แถว
  HELP: '0',      // ถามวิธีใช้งาน — WTS จ่ายแยก ไม่นับ (HANDOFF 338)
};
/** ตัวคูณตามรุ่น: ประหยัด ×1 · สมดุล ×20 · แม่นยำ ×40 (ตามต้นทุนจริงต่อบิล) — รุ่นที่ไม่รู้จัก = ×40 กันขาดทุน */
export function aiModelFactor(model: string | null | undefined): number {
  if (!model || /haiku/i.test(model)) return 1;
  if (/sonnet/i.test(model)) return 20;
  return 40;
}
/** หน่วยของการเรียกครั้งหนึ่ง (ไม่สำเร็จ = 0) — ข้อความทศนิยม */
export function aiUnits(purpose: string, model: string | null | undefined, status: string): string {
  if (status !== 'OK') return '0';
  return d(AI_UNIT_BASE[purpose] ?? '1').times(aiModelFactor(model)).toString();
}
/** ข้อความตัวคูณบนหน้าจอเลือกรุ่น */
export const aiFactorText = (model: string) => `${aiModelFactor(model)} หน่วย/บิล`;
/** ตารางวิธีนับ (หน้าการใช้งาน) */
export const AI_UNIT_RULES: Array<[string, string]> = [
  ['อ่านบิล/ใบเสร็จ 1 ใบ (รวมแนะนำรหัส)', '1'],
  ['ร่างใบสำคัญจาก Excel ทุก 60 แถว', '2'],
  ['ถามข้อมูลบริษัทที่ใช้ AI 1 ข้อ', '0.2'],
  ['จับคู่คอลัมน์ Excel ด้วย AI', '0.2'],
  ['ถามวิธีใช้งาน', '0 (WTS ดูแลให้)'],
];
export const AI_FACTOR_RULE = 'รุ่นประหยัด ×1 · รุ่นสมดุล ×20 · รุ่นแม่นยำ ×40 (ตั้งรุ่นที่ AI ช่วยงาน › AI อ่านบิล)';

/** ชุดเติม (บาท ไม่รวม VAT · ใช้ได้ 12 เดือนนับจากวันเติม) — ระยะแรกผู้ให้บริการเติมให้หลังลูกค้าชำระ */
export const AI_TOPUP_PACKS = [
  { code: 'U300', units: 300, price: '99.00' },
  { code: 'U1500', units: 1500, price: '299.00' },
] as const;
export const AI_TOPUP_VALID_MONTHS = 12;
export const aiTopupPackText = (p: { units: number; price: string }) => `${p.units.toLocaleString('en-US')} หน่วย ${d(p.price).toFixed(0)} บาท`;
/** วันหมดอายุเริ่มต้น: เติมวันที่ x → ใช้ได้ถึงวันก่อนวันเดียวกันของ 12 เดือนถัดไป */
export function aiTopupValidTo(from: string): string {
  const [y, m, dd] = from.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y + 1, m - 1, dd) - 86_400_000);
  return t.toISOString().slice(0, 10);
}

export interface AiTopupLot { units: number; valid_from: string; valid_to: string }
export interface AiTopupMonth { available: string; used: string; left: string }
const monthOf = (date: string) => date.slice(0, 7);
const nextMonth = (m: string) => { const [y, mm] = m.split('-').map(Number) as [number, number]; return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; };
/**
 * ชุดเติมของเดือน (คำนวณสด ไม่เก็บยอด — กฎข้อ 8): ไล่ทุกเดือนตั้งแต่ชุดแรก
 * เดือนหนึ่ง ๆ ใช้โควตาของแพ็กเกจก่อน ส่วนที่เกินหักจากชุดเติมที่ยังไม่หมดอายุ (หมดอายุก่อนใช้ก่อน)
 * available = คงเหลือต้นเดือน (รวมชุดที่เติมในเดือนนั้น) · used = หักไปในเดือนนั้น · left = เหลือ
 * quota ว่าง (ไม่จำกัด) = ไม่ใช้ชุดเติม · ใช้โควตาปัจจุบันกับทุกเดือนย้อนหลัง (แพ็กเกจเปลี่ยนกลางทาง = ประมาณ)
 */
export function aiTopupMonth(quota: number | null, monthUnits: Record<string, string | number>, lots: AiTopupLot[], month: string): AiTopupMonth {
  const zero = { available: '0', used: '0', left: '0' };
  const live = lots.filter((l) => l.units > 0 && monthOf(l.valid_from) <= month);
  if (quota === null || !live.length) return zero;
  const pool = live.map((l) => ({ left: d(l.units), from: monthOf(l.valid_from), to: monthOf(l.valid_to) })).sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  let m = pool.reduce((x, l) => (l.from < x ? l.from : x), month);
  for (;;) {
    const open = pool.filter((l) => l.from <= m && l.to >= m && l.left.gt(0));
    const avail = open.reduce((s, l) => s.plus(l.left), d(0));
    let over = d(monthUnits[m] ?? 0).minus(quota);
    let used = d(0);
    for (const l of open) {
      if (!over.gt(0)) break;
      const take = over.lt(l.left) ? over : l.left;
      l.left = l.left.minus(take); over = over.minus(take); used = used.plus(take);
    }
    if (m === month) return { available: avail.toString(), used: used.toString(), left: avail.minus(used).toString() };
    m = nextMonth(m);
  }
}
