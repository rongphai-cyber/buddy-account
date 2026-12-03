import { d, partyWhtFill, type PartyRecord, type PartyWhtFill } from '@buddy/core';
import { api } from '../api';

/**
 * เลือกผู้จำหน่าย/ลูกค้าจากทะเบียน → ค่าที่เติมในภาษีหัก ณ ที่จ่าย (เจ้าของ 03/12/2569 · docs/18 ข้อ 3) — ใช้ร่วมทุกหน้าที่ป้อนภาษีหัก ณ ที่จ่าย
 * ชื่อ เลขผู้เสียภาษี/สาขา ที่อยู่ แบบ ภ.ง.ด.3/53 ประเภทเงินได้ อัตรา เงื่อนไข (เท่าที่ทะเบียนมี) · ค่าที่เติมแก้ได้ ไม่ไปแก้ทะเบียน
 */
export async function fetchPartyWht(kind: 'supplier' | 'customer', id: string): Promise<PartyWhtFill> {
  return partyWhtFill(await api.get<PartyRecord>(`/api/v1/${kind === 'supplier' ? 'suppliers' : 'customers'}/${id}`));
}

/** ภาษี = จำนวนเงินที่จ่าย × อัตรา (ทศนิยม 2 ตำแหน่ง) */
export const whtTaxOf = (paid: string, rate: string) => (paid ? d(paid || 0).times(d(rate || 0)).div(100).toDecimalPlaces(2).toFixed(2) : '');

/** แบบ/ประเภทเงินได้/อัตรา/เงื่อนไข ที่ตั้งต้นของแถวภาษีหัก ณ ที่จ่ายใหม่ (ไม่มีในทะเบียน = ค่าเริ่มต้นของหน้าจอ) */
export interface WhtDefaults { form: 'S03' | 'S53'; rate: string; income_type: string; condition: '1' | '2' | '3' }
export const WHT_DEFAULTS: WhtDefaults = { form: 'S53', rate: '3', income_type: 'ค่าบริการ', condition: '1' };
export function whtDefaultsOf(f: PartyWhtFill | null): WhtDefaults {
  return { form: f?.form_type ?? WHT_DEFAULTS.form, rate: f?.rate ?? WHT_DEFAULTS.rate, income_type: f?.income_type ?? WHT_DEFAULTS.income_type, condition: f?.condition ?? WHT_DEFAULTS.condition };
}
