/**
 * ช่องทะเบียนทรัพย์สิน ใช้ร่วมกันระหว่างหน้าทะเบียนเต็ม (/fa/assets/:id) และหน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสาร (FaRegister)
 * เจ้าของ 15/12/2569: "ควรจะมีทะเบียนเต็มให้กรอกได้เลย ข้อมูลแสดงไม่พอให้แสดง Tab เพิ่มได้" — หน้าต่างใช้ช่องชุดเดียวกับหน้าเต็ม (ไม่ต้องออกจากใบสำคัญ)
 * รหัส: บอกรูปแบบรหัส (ค่าตั้งต้นระบบทรัพย์สินข้อ 1 หรือเรียนจากรหัสที่มี) ใต้ช่อง · พิมพ์แล้วใส่ตัวคั่น/ตัวนำหน้าให้เอง
 */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { d, faAnnual, faRate, fmt, maskTyping, patternLead, type CodeFormat } from '@buddy/core';
import { api, type Department } from '../api';
import { useCan } from '../session';
import { DateInput, Field, NumInput } from '../ui';
import { LkSelect, useLookups } from './LkSelect';
import { AddWrap } from './AddWrap';

export type AssetForm = Record<string, string | boolean>;
export interface AssetGroupOpt { id: string; code: string; name_th: string; asset_account_id: string | null }
export const ASSET_EMPTY: AssetForm = { code: '', name_th: '', name_en: '', category_code: '', account_group_id: '', serial_no: '', department_id: '', is_depreciable: true, purchase_date: '', cost: '', salvage_value: '1',
  method: '1', start_date: '', useful_life_years: '5', rate: '20', depr_monthly: true, accum_depr_bf: '0', accum_bf_date: '', manual_depr: '0', manual_depr_to: '' };
const str = (f: AssetForm, k: string) => String(f[k] ?? '');

/** ข้อมูลที่ส่งบันทึก (POST/PUT /api/v1/fa/assets) */
export function assetBody(f: AssetForm) {
  const s = (k: string) => str(f, k);
  return { ...f, name_en: s('name_en') || null, category_code: s('category_code') || null, serial_no: s('serial_no') || null, department_id: s('department_id') || null,
    useful_life_years: s('useful_life_years') || null, rate: s('rate') || null, accum_bf_date: s('accum_bf_date') || null, manual_depr_to: s('manual_depr_to') || null,
    cost: s('cost') || '0', salvage_value: s('salvage_value') || '0', accum_depr_bf: s('accum_depr_bf') || '0', manual_depr: s('manual_depr') || '0' };
}

export interface AssetCodeInfo { next_code: string; code_format: CodeFormat | null }
export const useAssetCodeInfo = (enabled = true) => useQuery({ enabled, queryKey: ['fa-asset-code'], staleTime: 0, queryFn: () => api.get<AssetCodeInfo>('/api/v1/fa/asset-code') });

/** คำอธิบายรูปแบบรหัสใต้ช่อง (เจ้าของ 15/12/2569 "มีคำอธิบายให้ผู้ใช้รู้ว่ารูปแบบรหัสที่กำหนดไว้ต้องมีอย่างไร") */
export function codeFormatHint(cf: CodeFormat | null | undefined): string {
  if (!cf) return 'ยังไม่มีรูปแบบรหัส — รหัสที่ใช้จะเป็นแบบให้รหัสถัดไป (เช่น F-69-4-001) · กำหนดรูปแบบได้ที่ เริ่มระบบ › ค่าตั้งต้นระบบทรัพย์สิน';
  const fixed = [...cf.pattern].some((m) => !'9!Xx'.includes(m));
  const legend = [cf.pattern.includes('9') ? '9 = ตัวเลข' : '', /[!Xx]/.test(cf.pattern) ? '! = ตัวอักษรหรือตัวเลข' : ''].filter(Boolean).join(' · ');
  return `รูปแบบรหัส ${cf.pattern}${legend ? ` (${legend})` : ''} เช่น ${cf.example}${fixed ? ' · ตัวคั่นและตัวนำหน้าใส่ให้เอง พิมพ์เฉพาะส่วนที่เปลี่ยน' : ''} · ${cf.source === 'setting' ? 'ตามค่าตั้งต้นระบบทรัพย์สิน' : 'ตามรหัสที่มีอยู่'}`;
}

/** ช่องรหัสทรัพย์สิน: ตัวพิมพ์ใหญ่ · พิมพ์ต่อท้ายแล้วเติมตัวคั่นตามรูปแบบ · ช่องว่าง = เติมตัวนำหน้าให้เมื่อเข้าช่อง */
export function AssetCodeField({ value, onChange, info, disabled, autoFocus, lockedHint }: { value: string; onChange: (v: string) => void; info?: AssetCodeInfo; disabled?: boolean; autoFocus?: boolean; lockedHint?: string }) {
  const pat = info?.code_format?.pattern ?? '';
  return (
    <Field label="รหัสทรัพย์สิน" req hint={lockedHint ?? codeFormatHint(info?.code_format)}>
      <input className="mono" autoFocus={autoFocus} value={value} maxLength={30} disabled={disabled} placeholder={info?.code_format?.example}
        onFocus={() => { if (!value && pat && !disabled) onChange(patternLead(pat)); }}
        onChange={(e) => {
          let v = e.target.value.toUpperCase();
          const atEnd = e.target.selectionStart === null || e.target.selectionStart >= v.length;
          if (pat && atEnd && v.length > value.length) v = maskTyping(pat, v);
          onChange(v);
        }} />
    </Field>
  );
}

export function AssetNameFields({ f, set, readOnly }: { f: AssetForm; set: (p: AssetForm) => void; readOnly?: boolean }) {
  return <>
    <Field label="ชื่อไทย" req wide><input value={str(f, 'name_th')} maxLength={120} disabled={readOnly} onChange={(e) => set({ name_th: e.target.value })} /></Field>
    <Field label="ชื่ออังกฤษ" wide><input value={str(f, 'name_en')} maxLength={120} disabled={readOnly} onChange={(e) => set({ name_en: e.target.value })} /></Field>
  </>;
}

/** กลุ่มช่อง "ทรัพย์สิน" + "ราคาและวิธีคิดค่าเสื่อม" · onAddGroup = ปุ่ม ➕ เพิ่มกลุ่มบัญชี (ผู้มีสิทธิ์) */
export function AssetMainBoxes({ f, set, readOnly, groups, onAddGroup }: { f: AssetForm; set: (p: AssetForm) => void; readOnly?: boolean; groups?: AssetGroupOpt[]; onAddGroup?: () => void }) {
  const s = (k: string) => str(f, k);
  const lk = useLookups('52');
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/v1/departments') });
  const canGroup = useCan('SET.FAG');
  return <>
    <fieldset className="box"><legend>ทรัพย์สิน</legend>
      <Field label="หมวด"><LkSelect table="52" rows={lk.data?.['52']} value={s('category_code')} disabled={readOnly} onChange={(v) => set({ category_code: v })} /></Field>
      <Field label="กลุ่มบัญชี" req hint="กำหนดบัญชีค่าเสื่อม/ค่าเสื่อมสะสม">{(() => {
        const sel = <select value={s('account_group_id')} disabled={readOnly} onChange={(e) => set({ account_group_id: e.target.value })}><option value="">— เลือก —</option>
          {groups?.map((g) => <option key={g.id} value={g.id}>{g.code} {g.name_th}</option>)}</select>;
        // เพิ่มกลุ่มบัญชีจากช่อง (Insert / ➕ — docs/18 ข้อ 12)
        return onAddGroup && canGroup('add') && !readOnly
          ? <span className="lk-add" onKeyDown={(e) => { if (e.key === 'Insert') { e.preventDefault(); onAddGroup(); } }}>{sel}
            <button type="button" className="icon-btn" tabIndex={-1} title="เพิ่มกลุ่มบัญชีทรัพย์สิน (Insert)" aria-label="เพิ่มกลุ่มบัญชีทรัพย์สิน" onClick={onAddGroup}>➕</button></span>
          : sel;
      })()}</Field>
      <Field label="เลขทะเบียน/หมายเลขเครื่อง"><input value={s('serial_no')} maxLength={40} disabled={readOnly} onChange={(e) => set({ serial_no: e.target.value })} /></Field>
      <Field label="แผนก"><AddWrap kind="dept"><select value={s('department_id')} disabled={readOnly} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>
        {depts.data?.filter((x) => x.status === 'A' || x.id === f.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
    </fieldset>
    <fieldset className="box"><legend>ราคาและวิธีคิดค่าเสื่อม</legend>
      <label className="check"><input type="checkbox" checked={!!f.is_depreciable} disabled={readOnly} onChange={(e) => set({ is_depreciable: e.target.checked })} /> คิดค่าเสื่อม (ไม่ติ๊ก = ที่ดิน หรือยังไม่ต้องการคิด)</label>
      <Field label="วันที่ซื้อ" req><DateInput value={s('purchase_date')} disabled={readOnly} onChange={(v) => set({ purchase_date: v, ...(!s('start_date') ? { start_date: v } : {}) })} /></Field>
      <Field label="ราคาทุน" req><NumInput value={s('cost')} disabled={readOnly} onChange={(v) => set({ cost: v })} /></Field>
      <Field label="ราคาซาก" req hint="อย่างน้อย 1 บาท · ส่วนที่เกินเพดานกฎหมาย (เช่น รถยนต์นั่งเกิน 1 ล้าน) ใส่ที่นี่"><NumInput value={s('salvage_value')} disabled={readOnly} onChange={(v) => set({ salvage_value: v })} /></Field>
      <Field label="วิธีคิดค่าเสื่อม"><select value={s('method')} disabled={readOnly || !f.is_depreciable} onChange={(e) => set({ method: e.target.value })}><option value="1">วิธีเส้นตรง</option><option value="2">วิธีลดยอด</option></select></Field>
      <Field label="วันที่เริ่มใช้" req hint="เริ่มคิดค่าเสื่อมตั้งแต่วันนี้"><DateInput value={s('start_date')} disabled={readOnly} onChange={(v) => set({ start_date: v })} /></Field>
      <Field label="อายุการใช้งาน (ปี) / อัตรา (%)"><div className="pair"><input type="number" min={0} max={100} value={s('useful_life_years')} disabled={readOnly || !f.is_depreciable} aria-label="อายุการใช้งาน"
        onChange={(e) => set({ useful_life_years: e.target.value, ...(Number(e.target.value) ? { rate: faRate({ rate: null, useful_life_years: Number(e.target.value) }).toString() } : {}) })} />
        <NumInput value={s('rate')} disabled={readOnly || !f.is_depreciable} onChange={(v) => set({ rate: v })} aria-label="อัตรา" /></div></Field>
    </fieldset>
  </>;
}

/** กลุ่มช่อง "การคิดค่าเสื่อม" · extra = แถวท้าย (หน้าเต็ม: ค่าเสื่อมสะสมที่ลงแล้ว / การขาย) */
export function AssetDeprBox({ f, set, readOnly, extra }: { f: AssetForm; set: (p: AssetForm) => void; readOnly?: boolean; extra?: ReactNode }) {
  const s = (k: string) => str(f, k);
  const annual = faAnnual({ method: s('method'), is_depreciable: !!f.is_depreciable, cost: s('cost') || 0, salvage_value: s('salvage_value') || 0, rate: s('rate') || null, useful_life_years: Number(s('useful_life_years')) || null,
    start_date: s('start_date'), depr_monthly: !!f.depr_monthly, manual_depr: s('manual_depr') || 0 }, s('accum_depr_bf') || 0).toFixed(2);
  return (
    <fieldset className="box"><legend>การคิดค่าเสื่อม</legend>
      <Field label="คิดค่าเสื่อม"><select value={f.depr_monthly ? 'M' : 'Y'} disabled={readOnly} onChange={(e) => set({ depr_monthly: e.target.value === 'M' })}><option value="M">รายเดือน</option><option value="Y">รายปี (ลงงวดสุดท้าย)</option></select></Field>
      <Field label="ค่าเสื่อมสะสมยกมา / ณ วันที่" hint="ใช้เมื่อไม่ได้เริ่มใช้โปรแกรมในปีแรกของทรัพย์สิน — ยอดสะสมถึงก่อนวันที่นี้"><div className="pair"><NumInput value={s('accum_depr_bf')} disabled={readOnly} onChange={(v) => set({ accum_depr_bf: v })} aria-label="ค่าเสื่อมสะสมยกมา" />
        <DateInput value={s('accum_bf_date')} disabled={readOnly} onChange={(v) => set({ accum_bf_date: v })} /></div></Field>
      <Field label="ค่าเสื่อมที่คำนวณเอง / ถึงวันที่" hint="เริ่มใช้โปรแกรมระหว่างปี: ค่าเสื่อมตั้งแต่ต้นปีถึงวันที่นี้ (ว่าง = ลงงวดที่เริ่มใช้)"><div className="pair"><NumInput value={s('manual_depr')} disabled={readOnly} onChange={(v) => set({ manual_depr: v })} aria-label="ค่าเสื่อมที่คำนวณเอง" />
        <DateInput value={s('manual_depr_to')} disabled={readOnly} onChange={(v) => set({ manual_depr_to: v })} /></div></Field>
      <Field label="ค่าเสื่อมเบื้องต้น (ต่อปี)"><input className="r" readOnly value={d(annual).isZero() && !f.is_depreciable ? 'ไม่คิดค่าเสื่อม' : fmt(annual)} tabIndex={-1} /></Field>
      {extra}
    </fieldset>
  );
}
