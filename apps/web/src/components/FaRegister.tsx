/**
 * หน้าต่างกรอกทะเบียนทรัพย์สินหลังบันทึกเอกสาร (เจ้าของ 14/12/2569 "คีย์เอกสารหน้าจอไหน ที่ต้องลงบัญชี ที่ดิน อาคารและอุปกรณ์ … ให้ Pop up ให้กรอก ทะเบียนทรัพย์สิน
 * (กรอกหรือไม่กรอกขึ้นอยู่กับผู้ใช้ ถ้าไม่กรอกหรือกรอกทีหลังก็ให้ ESC ออก แต่ให้ Popup)")
 * - server ส่ง header x-fa-register (รหัสใบสำคัญ) เมื่อการบันทึกลงบัญชีที่ดิน อาคารและอุปกรณ์ที่ยังไม่ลงทะเบียน → api.ts ส่งเหตุการณ์ buddy:fa-register → FaRegisterHost เปิดหน้าต่าง
 *   ทุกหน้าจอที่บันทึกเอกสาร (ซื้อ จ่าย สมุดรายวัน เงินสด/ธนาคาร นำเข้าบิลที่ AI อ่าน ฯลฯ) ได้เหมือนกัน — ไม่ต้องแก้ทีละหน้า
 * - เติมจากรายการ: บัญชี→กลุ่มบัญชีทรัพย์สิน ราคาทุน (ยอดที่ยังไม่ลงทะเบียน) วันที่ซื้อ/เริ่มใช้ ชื่อ (คำอธิบายรายการ) แผนก รหัสถัดไป
 * - หลายรายการ: ทำทีละรายการ (บันทึกแล้วไปรายการถัดไป · คลิกเลือกจากตาราง · ข้ามรายการนี้) · Esc / ข้ามไปก่อน = ปิด ไม่สร้างอะไร
 * - ลงทะเบียนภายหลัง: บัญชี › รายการทรัพย์สิน › ปุ่ม "รอลงทะเบียน"
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { d, faRate, fmt, formatDate } from '@buddy/core';
import { api, type Department } from '../api';
import { useCan } from '../session';
import { DateInput, DateText, ErrorBox, Field, Modal, Money, navKey, NumInput, Pill, toast, useHotkeys, useYearSystem } from '../ui';
import { AddWrap } from './AddWrap';
import { AssetGroupForm } from '../pages/fa/Assets';

export interface RegisterLine {
  journal_id: string; voucher_no: string; voucher_date: string; journal_desc: string | null; doc_no: string | null; doc_class: string | null; supplier_name: string | null;
  line_no: number; account_id: string; account_no: string; account_name: string; description: string | null; department_id: string | null;
  amount: string; registered: string; remaining: string; group_id: string | null;
}
interface Group { id: string; code: string; name_th: string; asset_account_id: string | null }
type Form = { code: string; name_th: string; account_group_id: string; serial_no: string; department_id: string; is_depreciable: boolean; purchase_date: string; start_date: string; cost: string; salvage_value: string; useful_life_years: string; rate: string };
const keyOf = (l: RegisterLine) => `${l.journal_id}:${l.line_no}`;
/** ที่ดินไม่คิดค่าเสื่อม (บัญชีชื่อ "ที่ดิน" ที่ไม่ใช่อาคาร/ส่วนปรับปรุง) */
const isLand = (l: RegisterLine) => /ที่ดิน/.test(l.account_name) && !/อาคาร|ปรับปรุง|อุปกรณ์/.test(l.account_name);

function formFor(l: RegisterLine, code: string, groups: Group[]): Form {
  const g = l.group_id ?? groups.find((x) => x.asset_account_id === l.account_id)?.id ?? '';
  // คำอธิบายบรรทัด = คำอธิบายหัว · รายละเอียดรายการ (ชื่อสินค้า/บริการ) → ใช้ส่วนท้าย
  const segs = (l.description || l.journal_desc || l.account_name).split(' · ');
  const name = (segs[segs.length - 1] || l.account_name).trim().slice(0, 120);
  return { code, name_th: name, account_group_id: g, serial_no: '', department_id: l.department_id ?? '', is_depreciable: !isLand(l), purchase_date: l.voucher_date, start_date: l.voucher_date,
    cost: d(l.remaining).toFixed(2), salvage_value: '1', useful_life_years: '5', rate: '20' };
}

/** วางครั้งเดียวในแอป (ภายใน router) — ฟังเหตุการณ์จาก api.ts */
export function FaRegisterHost() {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    const h = (e: Event) => { const add = (e as CustomEvent<string[]>).detail; setIds((cur) => [...new Set([...(cur ?? []), ...add])]); };
    window.addEventListener('buddy:fa-register', h);
    return () => window.removeEventListener('buddy:fa-register', h);
  }, []);
  // บันทึกแล้วหน้าเอกสารเปลี่ยนเส้นทาง (เช่น /new → /<id>) = หน้าจอใหม่ลงทะเบียนปุ่มลัดทับหน้าต่างนี้ (F9 ไปบันทึกเอกสารข้างหลัง Alt+C ทะลุ)
  // → ผูก key กับเส้นทาง ให้หน้าต่างลงทะเบียนปุ่มลัด/กำแพงใหม่ไว้บนสุดเสมอ (Host อยู่หลัง Shell ใน App — effect ทำงานหลังหน้าจอ)
  const loc = useLocation();
  if (!ids) return null;
  return <FaRegisterDialog key={ids.join(',') + loc.pathname} journals={ids} onClose={() => setIds(null)} />;
}

/** journals = หลังบันทึกเอกสาร · ไม่ส่ง = รายการรอลงทะเบียนทั้งหมด (หน้ารายการทรัพย์สิน) */
export function FaRegisterDialog({ journals, onClose }: { journals?: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const can = useCan('FA.ASSET');
  const canGroup = useCan('SET.FAG');
  const ys = useYearSystem();
  const qkey = ['fa-register-lines', journals?.join(',') ?? 'all'];
  const lines = useQuery({ queryKey: qkey, staleTime: 0, queryFn: () => api.get<{ lines: RegisterLine[]; next_code: string }>('/api/v1/fa/register-lines', journals ? { journals: journals.join(',') } : {}) });
  const groups = useQuery({ queryKey: ['asset-groups'], queryFn: () => api.get<Group[]>('/api/v1/asset-account-groups') });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/v1/departments') });
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [curKey, setCurKey] = useState<string | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const rows = lines.data?.lines ?? [];
  const open = rows.filter((l) => d(l.remaining).gt(0));
  const cur = open.find((l) => keyOf(l) === curKey) ?? open.find((l) => !skipped.has(keyOf(l))) ?? null;
  // รายการที่เลือกเปลี่ยน / ยอดคงเหลือเปลี่ยนหลังบันทึก → เติมแบบฟอร์มใหม่
  const sig = cur ? `${keyOf(cur)}|${cur.remaining}|${lines.data?.next_code}` : '';
  useEffect(() => { if (cur && groups.data) { setF(formFor(cur, lines.data?.next_code ?? '', groups.data)); setErr(null); } }, [sig, groups.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ไม่มีรายการรอลงทะเบียนแล้ว (ลงครบ หรือมีคนลงไปก่อน) → ปิด
  useEffect(() => { if (lines.data && !open.length) { if (rows.length) toast('ลงทะเบียนทรัพย์สินครบทุกรายการแล้ว'); onClose(); } }, [lines.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => [...new Set(open.map((l) => l.doc_no || l.voucher_no))], [open]);
  const set = (p: Partial<Form>) => setF((x) => (x ? { ...x, ...p } : x));
  const s = (k: keyof Form) => String(f?.[k] ?? '');

  const save = async () => {
    if (!f || !cur || busy || !can('add')) return;
    setErr(null); setBusy(true);
    const body = { code: f.code, name_th: f.name_th, account_group_id: f.account_group_id, serial_no: f.serial_no || null, department_id: f.department_id || null, is_depreciable: f.is_depreciable,
      purchase_date: f.purchase_date, start_date: f.start_date, cost: f.cost || '0', salvage_value: f.salvage_value || '0', method: '1',
      useful_life_years: f.useful_life_years || null, rate: f.rate || null, source_journal_id: cur.journal_id };
    try {
      const r = await api.post<{ id: string; code: string; depreciation?: { periods: unknown[]; error: string | null } }>('/api/v1/fa/assets', body);
      const dp = r.depreciation;
      toast(`ลงทะเบียนทรัพย์สิน ${r.code} แล้ว${dp && !dp.error && dp.periods.length ? ` — ลงค่าเสื่อมอัตโนมัติ ${dp.periods.length} งวด` : ''}`);
      if (dp?.error) toast(`ยังไม่ได้ลงค่าเสื่อม: ${dp.error}`, 'bad');
      setCurKey(null);
      for (const k of [['fa-assets'], ['fa-dep-periods'], ['journals'], ['fa-register-lines']]) void qc.invalidateQueries({ queryKey: k });
      await lines.refetch();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const skipOne = () => { if (!cur) return; const n = new Set(skipped); n.add(keyOf(cur)); setSkipped(n); setCurKey(null); if (open.every((l) => n.has(keyOf(l)))) onClose(); };
  const full = () => {
    if (!cur || !f) return;
    onClose();
    nav(`/fa/assets/new?${new URLSearchParams({ group: f.account_group_id, cost: f.cost, date: f.purchase_date, name: f.name_th, from: cur.doc_no || cur.voucher_no, journal: cur.journal_id }).toString()}`);
  };
  useHotkeys({ F9: save, 'Ctrl+S': save }, []);

  const title = journals ? 'ลงบัญชีที่ดิน อาคารและอุปกรณ์ — กรอกทะเบียนทรัพย์สิน' : 'รายการรอลงทะเบียนทรัพย์สิน';
  const noGroups = groups.data && !groups.data.length;
  return (
    <Modal title={title} size="wide" onClose={onClose} footer={<>
      <button onClick={onClose}>ข้ามไปก่อน <kbd>Esc</kbd></button>
      {open.length > 1 && <button onClick={skipOne} disabled={!cur}>ข้ามรายการนี้ →</button>}
      <button onClick={full} disabled={!cur || !f} title="เปิดหน้าทะเบียนทรัพย์สินเต็ม (ช่องครบ เช่น ค่าเสื่อมสะสมยกมา ชื่ออังกฤษ)">เปิดหน้าทะเบียนเต็ม</button>
      <button className="primary" disabled={!cur || !f || busy || !can('add')} onClick={save}>บันทึกทะเบียน <kbd>F9</kbd></button>
    </>}>
      {lines.isLoading && <p className="muted">กำลังโหลดรายการ…</p>}
      <ErrorBox error={lines.error ?? groups.error} />
      {lines.data && open.length > 0 && <>
        <p>{journals ? `เอกสาร ${docs.join(', ')} ลงบัญชีที่ดิน อาคารและอุปกรณ์ ${open.length} รายการ — กรอกทะเบียนเพื่อให้ระบบคิดค่าเสื่อมให้ (ไม่บังคับ)`
          : `บรรทัดที่ลงบัญชีที่ดิน อาคารและอุปกรณ์แล้วยังไม่ได้ลงทะเบียน ${open.length} รายการ — กรอกทะเบียนเพื่อให้ระบบคิดค่าเสื่อมให้ (ไม่บังคับ)`}</p>
        {open.length > 1 && <div className="table-wrap" style={{ maxHeight: 190 }}>
          <table className="grid">
            <thead><tr><th style={{ width: 96 }}>วันที่</th><th style={{ width: 130 }}>เอกสาร</th><th>บัญชี / รายการ</th><th className="r" style={{ width: 120 }}>ยอดที่ลงบัญชี</th><th className="r" style={{ width: 120 }}>ยังไม่ลงทะเบียน</th><th style={{ width: 70 }} /></tr></thead>
            <tbody>{open.map((l) => {
              const k = keyOf(l), on = cur && keyOf(cur) === k;
              return <tr key={k} className={on ? 'row-open sel' : 'row-open'} tabIndex={0} aria-selected={!!on} onClick={() => setCurKey(k)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), setCurKey(k))}>
                <td><DateText v={l.voucher_date} /></td><td className="mono">{l.doc_no || l.voucher_no}</td>
                <td><span className="mono">{l.account_no}</span> {l.account_name}{l.description ? <div className="small muted">{l.description}</div> : null}</td>
                <td className="r"><Money v={l.amount} /></td><td className="r"><Money v={l.remaining} /></td>
                <td>{on ? <Pill tone="m">กำลังกรอก</Pill> : skipped.has(k) ? <Pill tone="c">ข้ามแล้ว</Pill> : null}</td></tr>;
            })}</tbody>
          </table>
        </div>}
        {cur && <p className="small muted">{`รายการ ${cur.account_no} ${cur.account_name} · เอกสาร ${cur.doc_no || cur.voucher_no} ใบสำคัญ ${cur.voucher_no} · วันที่ ${formatDate(cur.voucher_date, ys)}`}
          {cur.supplier_name ? ` · ผู้ขาย ${cur.supplier_name}` : ''}{` · ยอด ${fmt(cur.amount)}`}{d(cur.registered).gt(0) ? ` (ลงทะเบียนแล้ว ${fmt(cur.registered)})` : ''}</p>}
        {!can('add') && <p className="errbox">คุณไม่มีสิทธิ์เพิ่มทะเบียนทรัพย์สิน — ข้ามไปก่อน แล้วแจ้งผู้มีสิทธิ์ลงทะเบียนที่ บัญชี › รายการทรัพย์สิน</p>}
        {noGroups && (canGroup('add')
          ? <p className="hint">ยังไม่มีกลุ่มบัญชีทรัพย์สิน (กำหนดบัญชีค่าเสื่อมราคา/ค่าเสื่อมราคาสะสม) — <button type="button" className="link-btn" onClick={() => setNewGroup(true)}>+ เพิ่มกลุ่มบัญชี</button></p>
          : <p className="hint">ยังไม่มีกลุ่มบัญชีทรัพย์สิน — ให้ผู้มีสิทธิ์เพิ่มที่ เริ่มระบบ › กลุ่มบัญชีทรัพย์สิน</p>)}
        <ErrorBox error={err} />
        {/* Enter ช่องสุดท้าย → ไปปุ่มบันทึกทะเบียน (Modal navend) แล้ว Enter = บันทึก */}
        {cur && f && <div className="form-grid" onKeyDown={navKey}>
          <Field label="รหัสทรัพย์สิน" req hint={lines.data.next_code ? 'ต่อจากรหัสล่าสุด — แก้ได้' : 'เช่น F-69-0001'}><input className="mono" autoFocus value={s('code')} maxLength={30} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
          <Field label="ชื่อทรัพย์สิน" req wide><input value={s('name_th')} maxLength={120} onChange={(e) => set({ name_th: e.target.value })} /></Field>
          <Field label="กลุ่มบัญชี" req hint="กำหนดบัญชีค่าเสื่อม/ค่าเสื่อมสะสม">
            <div className="pair"><select value={s('account_group_id')} onChange={(e) => set({ account_group_id: e.target.value })}><option value="">— เลือก —</option>
              {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.code} {g.name_th}</option>)}</select>
              {canGroup('add') && <button type="button" className="icon-btn" title="เพิ่มกลุ่มบัญชีทรัพย์สิน" aria-label="เพิ่มกลุ่มบัญชีทรัพย์สิน" onClick={() => setNewGroup(true)}>➕</button>}</div></Field>
          <Field label="ราคาทุน" req><NumInput value={s('cost')} places={2} onChange={(v) => set({ cost: v })} /></Field>
          <Field label="วันที่ซื้อ" req><DateInput value={s('purchase_date')} onChange={(v) => set({ purchase_date: v })} /></Field>
          <Field label="วันที่เริ่มใช้" req hint="เริ่มคิดค่าเสื่อมตั้งแต่วันนี้"><DateInput value={s('start_date')} onChange={(v) => set({ start_date: v })} /></Field>
          <Field label="คิดค่าเสื่อม"><select value={f.is_depreciable ? 'Y' : 'N'} onChange={(e) => set({ is_depreciable: e.target.value === 'Y' })}><option value="Y">คิด — วิธีเส้นตรง</option><option value="N">ไม่คิด (ที่ดิน)</option></select></Field>
          {f.is_depreciable && <Field label="อายุการใช้งาน (ปี) / อัตรา (%)"><div className="pair"><input type="number" min={0} max={100} value={s('useful_life_years')} aria-label="อายุการใช้งาน"
            onChange={(e) => set({ useful_life_years: e.target.value, ...(Number(e.target.value) ? { rate: faRate({ rate: null, useful_life_years: Number(e.target.value) }).toString() } : {}) })} />
            <NumInput value={s('rate')} places={2} onChange={(v) => set({ rate: v })} aria-label="อัตรา" /></div></Field>}
          <Field label="ราคาซาก" hint="อย่างน้อย 1 บาท"><NumInput value={s('salvage_value')} places={2} onChange={(v) => set({ salvage_value: v })} /></Field>
          <Field label="แผนก"><AddWrap kind="dept"><select value={s('department_id')} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>
            {depts.data?.filter((x) => x.status === 'A' || x.id === f.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
          <Field label="เลขทะเบียน/หมายเลขเครื่อง"><input value={s('serial_no')} maxLength={40} onChange={(e) => set({ serial_no: e.target.value })} /></Field>
        </div>}
        <p className="hint">ราคาทุนน้อยกว่ายอดของรายการ (เช่น ซื้อ 3 เครื่องในบรรทัดเดียว) = ลงทะเบียนทีละเครื่อง ระบบถามยอดที่เหลือต่อ · บันทึกแล้วระบบลงค่าเสื่อมให้อัตโนมัติ · ข้ามไปก่อน (Esc) ไม่สร้างอะไร — ลงทะเบียนภายหลังที่ บัญชี › รายการทรัพย์สิน › รอลงทะเบียน</p>
      </>}
      {newGroup && cur && <AssetGroupForm g={null} initial={{ asset_account_id: cur.account_id, name_th: cur.account_name }} onClose={() => setNewGroup(false)}
        onSaved={(id) => { setNewGroup(false); void qc.invalidateQueries({ queryKey: ['asset-groups'] }).then(() => { if (id) set({ account_group_id: id }); }); }} />}
    </Modal>
  );
}
