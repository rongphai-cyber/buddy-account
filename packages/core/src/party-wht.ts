import { d } from './money.js';

/**
 * เลือกผู้จำหน่าย/ลูกค้าจากทะเบียนแล้ว เติมข้อมูลภาษีหัก ณ ที่จ่ายจากทะเบียน (เจ้าของ 03/12/2569 · docs/18 ข้อ 3)
 * ทะเบียนผู้จำหน่าย (APMAS) เก็บ: คำนำหน้า ชื่อ เลขผู้เสียภาษี/สาขา ที่อยู่ 1–3 + รหัสไปรษณีย์ (ประกอบจากที่อยู่แยกช่องให้แล้ว)
 * แบบ ภ.ง.ด. (TAXTYP) ประเภทเงินได้ (TAXDES) อัตรา (TAXRAT) เงื่อนไข (TAXCOND) · ลูกค้า (ARMAS) ไม่มีประเภทเงินได้
 * ค่าที่เติมแก้ได้ในหนังสือรับรองนั้น ไม่ไปแก้ทะเบียน · จำนวนเงินที่จ่ายไม่แตะ
 */
export interface PartyRecord {
  title?: string | null; name: string; tax_id?: string | null; tax_branch_no?: string | null;
  address_1?: string | null; address_2?: string | null; address_3?: string | null; zip_code?: string | null;
  wht_form?: string | null; wht_income_desc?: string | null; wht_rate?: string | number | null; wht_condition?: string | null;
}
export type WhtForm = 'S03' | 'S53';
export type WhtCondition = '1' | '2' | '3';
/** ค่าที่เติมได้ — ไม่มีในทะเบียน = ไม่มีคีย์นั้น (ไม่ทับค่าในหน้าจอ) */
export interface PartyWhtFill {
  payee_name: string; payee_tax_id: string; payee_tax_branch_no: string; payee_address: string; form_type: WhtForm;
  income_type?: string; rate?: string; condition?: WhtCondition;
}

const s = (v: unknown) => String(v ?? '').trim();
/** คำนำหน้า/ชื่อของบุคคลธรรมดา และคณะบุคคล/ห้างหุ้นส่วนสามัญที่ไม่ได้จดทะเบียน → ภ.ง.ด.3 */
const PERSON = /^(นางสาว|นาย|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|คุณ|ว่าที่|ดร\.|นพ\.|พญ\.|คณะบุคคล|หสม\.?|ห้างหุ้นส่วนสามัญ(?!นิติบุคคล)|(mr|mrs|ms|miss)\.?(\s|$))/iu;
/** นิติบุคคล → ภ.ง.ด.53 */
const JURISTIC = /^(บริษัท|บจก\.?|บมจ\.?|ห้างหุ้นส่วน|หจก\.?|หสน\.?|มูลนิธิ|สมาคม|สหกรณ์|ธนาคาร|องค์การ|co\.|company|corporation)|(จำกัด(\s*\(มหาชน\))?|co\.,?\s*ltd\.?|ltd\.?|limited|inc\.?|corp\.?|plc\.?)$/iu;

/**
 * แบบ ภ.ง.ด. ของคู่ค้า: แบบที่ตั้งในทะเบียน → คำนำหน้า/ชื่อ (บุคคล = 3 · นิติบุคคล = 53) → เลขผู้เสียภาษี 13 หลัก (ขึ้นต้น 0 = นิติบุคคล) → 53
 * คำนำหน้ามาก่อนเลขผู้เสียภาษี: ห้างหุ้นส่วนสามัญ/คณะบุคคลมีเลขขึ้นต้น 0 แต่ยื่น ภ.ง.ด.3
 */
export function whtFormOfParty(p: Pick<PartyRecord, 'title' | 'name' | 'tax_id' | 'wht_form'>): WhtForm {
  const code = s(p.wht_form).toUpperCase();
  if (/53/.test(code)) return 'S53';
  if (/3/.test(code)) return 'S03';
  if (PERSON.test(s(p.title)) || PERSON.test(s(p.name))) return 'S03';
  if (JURISTIC.test(s(p.title)) || JURISTIC.test(s(p.name))) return 'S53';
  const t = s(p.tax_id).replace(/\D/g, '');
  if (t.length === 13) return t[0] === '0' ? 'S53' : 'S03';
  return 'S53';
}

/** ชื่อผู้ถูกหักภาษีตามทะเบียน: คำนำหน้า + ชื่อ (ชื่อที่ขึ้นต้นด้วยคำนำหน้าอยู่แล้วไม่ซ้ำ) */
export function payeeNameOf(p: Pick<PartyRecord, 'title' | 'name'>): string {
  const title = s(p.title), name = s(p.name);
  return title && !name.startsWith(title) ? `${title} ${name}` : name;
}

/** ที่อยู่บรรทัดเดียวแบบที่พิมพ์ในหนังสือรับรอง: ที่อยู่ 1–3 + รหัสไปรษณีย์ (ไม่ซ้ำถ้ามีในข้อความแล้ว) */
export function payeeAddressOf(p: Pick<PartyRecord, 'address_1' | 'address_2' | 'address_3' | 'zip_code'>): string {
  const text = [p.address_1, p.address_2, p.address_3].map(s).filter(Boolean).join(' ');
  const zip = s(p.zip_code);
  return zip && !text.includes(zip) ? [text, zip].filter(Boolean).join(' ') : text;
}

/** ทะเบียนคู่ค้า → ค่าที่เติมในหนังสือรับรองภาษีหัก ณ ที่จ่าย */
export function partyWhtFill(p: PartyRecord): PartyWhtFill {
  const f: PartyWhtFill = {
    payee_name: payeeNameOf(p), payee_tax_id: s(p.tax_id).replace(/\D/g, ''), payee_tax_branch_no: s(p.tax_branch_no), payee_address: payeeAddressOf(p), form_type: whtFormOfParty(p),
  };
  if (s(p.wht_income_desc)) f.income_type = s(p.wht_income_desc);
  if (s(p.wht_rate) && !d(s(p.wht_rate)).isZero()) f.rate = d(s(p.wht_rate)).toString();
  if (['1', '2', '3'].includes(s(p.wht_condition))) f.condition = s(p.wht_condition) as WhtCondition;
  return f;
}

/**
 * เลือกคู่ค้าใหม่ = เติมใหม่ทับค่าที่มาจากทะเบียนของรายเดิม
 * - ค่าที่รายใหม่มี → ใช้ค่ารายใหม่
 * - ค่าที่รายเดิมเติมไว้แต่รายใหม่ไม่มี และผู้ใช้ยังไม่แก้ → กลับเป็นค่าเริ่มต้นของหน้าจอ
 * - ค่าที่ผู้ใช้คีย์เอง (ไม่ได้มาจากทะเบียน หรือแก้หลังเติม) และรายใหม่ไม่มี → คงไว้
 */
export function refillFromParty<T extends object>(current: T, prev: Partial<T> | null, next: Partial<T>, defaults: Partial<T>): T {
  const cur = current as Record<string, unknown>, was = (prev ?? {}) as Record<string, unknown>, now = next as Record<string, unknown>, def = defaults as Record<string, unknown>;
  const out: Record<string, unknown> = { ...cur };
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (k in now) out[k] = now[k];
    else if (k in was && cur[k] === was[k] && k in def) out[k] = def[k];
  }
  return out as T;
}

/**
 * Amount paid vs tax when the rate changes (owner 03/12/2569, option ก).
 * derived = the amount paid was worked out from a known tax amount (the voucher's WHT line) and the user has not keyed
 * the amount or the tax since. Then a new rate keeps the tax and recomputes amount paid = tax / rate.
 * Once the user keys the amount paid or the tax (derived = false), a new rate recomputes tax = amount x rate, as before.
 */
export interface WhtAmounts { paid_amount: string; rate: string; tax_amount: string; derived: boolean }

const dec = (v: string) => { try { const x = d(s(v).replace(/,/g, '') || 0); return x.isFinite() ? x : null; } catch { return null; } };

/** amount paid that gives this tax at this rate (2 decimals) · '' when the rate or tax is empty/zero */
export function paidFromTax(tax: string, rate: string): string {
  const t = dec(tax), r = dec(rate);
  return t && r && !t.isZero() && r.gt(0) ? t.times(100).div(r).toDecimalPlaces(2).toFixed(2) : '';
}

/** set a new rate on a WHT entry following the derived-vs-keyed rule */
export function whtWithRate<T extends WhtAmounts>(w: T, rate: string): T {
  const r = dec(rate);
  if (w.derived) {
    const paid = paidFromTax(w.tax_amount, rate);
    return paid ? { ...w, rate, paid_amount: paid } : { ...w, rate };   // rate empty/0 while typing: leave the amounts alone
  }
  const p = dec(w.paid_amount);
  return { ...w, rate, tax_amount: p && r && !p.isZero() ? p.times(r).div(100).toDecimalPlaces(2).toFixed(2) : w.tax_amount };
}
