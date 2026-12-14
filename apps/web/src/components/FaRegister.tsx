/**
 * หน้าต่างกรอกทะเบียนทรัพย์สินหลังบันทึกเอกสาร (เจ้าของ 14/12/2569 "คีย์เอกสารหน้าจอไหน ที่ต้องลงบัญชี ที่ดิน อาคารและอุปกรณ์ … ให้ Pop up ให้กรอก ทะเบียนทรัพย์สิน
 * (กรอกหรือไม่กรอกขึ้นอยู่กับผู้ใช้ ถ้าไม่กรอกหรือกรอกทีหลังก็ให้ ESC ออก แต่ให้ Popup)")
 * - server ส่ง header x-fa-register (รหัสใบสำคัญ) เมื่อการบันทึกลงบัญชีที่ดิน อาคารและอุปกรณ์ที่ยังไม่ลงทะเบียน → api.ts ส่งเหตุการณ์ buddy:fa-register → FaRegisterHost เปิดหน้าต่าง
 *   ทุกหน้าจอที่บันทึกเอกสาร (ซื้อ จ่าย สมุดรายวัน เงินสด/ธนาคาร นำเข้าบิลที่ AI อ่าน ฯลฯ) ได้เหมือนกัน — ไม่ต้องแก้ทีละหน้า
 * - เติมจากรายการ: บัญชี→กลุ่มบัญชีทรัพย์สิน ราคาทุน (ยอดที่ยังไม่ลงทะเบียน) วันที่ซื้อ/เริ่มใช้ ชื่อ (คำอธิบายรายการ) แผนก รหัสถัดไป
 * - หลายรายการ: ทำทีละรายการ (บันทึกแล้วไปรายการถัดไป · คลิกเลือกจากตาราง · ข้ามรายการนี้) · Esc / ข้ามไปก่อน = ปิด ไม่สร้างอะไร
 * - ช่องครบเท่าหน้าทะเบียนเต็ม (AssetForm ใช้ร่วมกัน) แบ่ง 2 แท็บ: ทรัพย์สินและราคา / การคิดค่าเสื่อม — บันทึกแล้วอยู่หน้าเอกสารเดิม (เจ้าของ 15/12/2569)
 * - ลงทะเบียนภายหลัง: บัญชี › รายการทรัพย์สิน › ปุ่ม "รอลงทะเบียน"
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { d, fmt, formatDate, type CodeFormat } from '@buddy/core';
import { api } from '../api';
import { useCan } from '../session';
import { DateText, ErrorBox, Modal, Money, navKey, Pill, Tabs, toast, useHotkeys, useYearSystem } from '../ui';
import { AssetGroupForm } from '../pages/fa/Assets';
import { openHelp } from '../help';
import { ASSET_EMPTY, AssetCodeField, AssetDeprBox, AssetMainBoxes, AssetNameFields, assetBody, type AssetForm, type AssetGroupOpt } from './AssetForm';

export interface RegisterLine {
  journal_id: string; voucher_no: string; voucher_date: string; journal_desc: string | null; doc_no: string | null; doc_class: string | null; supplier_name: string | null;
  line_no: number; account_id: string; account_no: string; account_name: string; description: string | null; department_id: string | null;
  amount: string; registered: string; remaining: string; group_id: string | null;
}
type Group = AssetGroupOpt;
type Form = AssetForm;
const keyOf = (l: RegisterLine) => `${l.journal_id}:${l.line_no}`;
/** ที่ดินไม่คิดค่าเสื่อม (บัญชีชื่อ "ที่ดิน" ที่ไม่ใช่อาคาร/ส่วนปรับปรุง) */
const isLand = (l: RegisterLine) => /ที่ดิน/.test(l.account_name) && !/อาคาร|ปรับปรุง|อุปกรณ์/.test(l.account_name);

function formFor(l: RegisterLine, code: string, groups: Group[]): Form {
  const g = l.group_id ?? groups.find((x) => x.asset_account_id === l.account_id)?.id ?? '';
  // คำอธิบายบรรทัด = คำอธิบายหัว · รายละเอียดรายการ (ชื่อสินค้า/บริการ) → ใช้ส่วนท้าย
  const segs = (l.description || l.journal_desc || l.account_name).split(' · ');
  const name = (segs[segs.length - 1] || l.account_name).trim().slice(0, 120);
  return { ...ASSET_EMPTY, code, name_th: name, account_group_id: g, department_id: l.department_id ?? '', is_depreciable: !isLand(l), purchase_date: l.voucher_date, start_date: l.voucher_date,
    cost: d(l.remaining).toFixed(2) };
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
  const can = useCan('FA.ASSET');
  const canGroup = useCan('SET.FAG');
  const ys = useYearSystem();
  const qkey = ['fa-register-lines', journals?.join(',') ?? 'all'];
  const lines = useQuery({ queryKey: qkey, staleTime: 0, queryFn: () => api.get<{ lines: RegisterLine[]; next_code: string; code_format: CodeFormat | null }>('/api/v1/fa/register-lines', journals ? { journals: journals.join(',') } : {}) });
  const groups = useQuery({ queryKey: ['asset-groups'], queryFn: () => api.get<Group[]>('/api/v1/asset-account-groups') });
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [curKey, setCurKey] = useState<string | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  // ช่องไม่พอในหน้าต่าง → แบ่งแท็บ (เจ้าของ 15/12/2569) · Enter ช่องสุดท้ายของแท็บแรก = ไปแท็บการคิดค่าเสื่อม
  const [tab, setTab] = useState<'main' | 'depr'>('main');
  const deprBox = useRef<HTMLDivElement>(null);
  const goDepr = () => { setTab('depr'); setTimeout(() => deprBox.current?.querySelector<HTMLElement>('input:not([readonly]):not([disabled]), select:not([disabled])')?.focus(), 30); };
  const rows = lines.data?.lines ?? [];
  const open = rows.filter((l) => d(l.remaining).gt(0));
  const cur = open.find((l) => keyOf(l) === curKey) ?? open.find((l) => !skipped.has(keyOf(l))) ?? null;
  // รายการที่เลือกเปลี่ยน / ยอดคงเหลือเปลี่ยนหลังบันทึก → เติมแบบฟอร์มใหม่
  const sig = cur ? `${keyOf(cur)}|${cur.remaining}|${lines.data?.next_code}` : '';
  useEffect(() => { if (cur && groups.data) { setF(formFor(cur, lines.data?.next_code ?? '', groups.data)); setErr(null); setTab('main'); } }, [sig, groups.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ไม่มีรายการรอลงทะเบียนแล้ว (ลงครบ หรือมีคนลงไปก่อน) → ปิด
  useEffect(() => { if (lines.data && !open.length) { if (rows.length) toast('ลงทะเบียนทรัพย์สินครบทุกรายการแล้ว'); onClose(); } }, [lines.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => [...new Set(open.map((l) => l.doc_no || l.voucher_no))], [open]);
  const set = (p: Form) => setF((x) => (x ? { ...x, ...p } : x));
  const s = (k: string) => String(f?.[k] ?? '');

  const save = async () => {
    if (!f || !cur || busy || !can('add')) return;
    setErr(null); setBusy(true);
    const body = { ...assetBody(f), source_journal_id: cur.journal_id };
    try {
      const r = await api.post<{ id: string; code: string; depreciation?: { periods: unknown[]; error: string | null } }>('/api/v1/fa/assets', body);
      const dp = r.depreciation;
      toast(`ลงทะเบียนทรัพย์สิน ${r.code} แล้ว${dp && !dp.error && dp.periods.length ? ` — ลงค่าเสื่อมอัตโนมัติ ${dp.periods.length} งวด` : ''}`);
      if (dp?.error) toast(`ยังไม่ได้ลงค่าเสื่อม: ${dp.error}`, 'bad');
      setCurKey(null);
      for (const k of [['fa-assets'], ['fa-dep-periods'], ['journals'], ['fa-register-lines'], ['fa-asset-code']]) void qc.invalidateQueries({ queryKey: k });
      await lines.refetch();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const skipOne = () => { if (!cur) return; const n = new Set(skipped); n.add(keyOf(cur)); setSkipped(n); setCurKey(null); if (open.every((l) => n.has(keyOf(l)))) onClose(); };
  useHotkeys({ F9: save, 'Ctrl+S': save }, []);

  const title = journals ? 'ลงบัญชีที่ดิน อาคารและอุปกรณ์ — กรอกทะเบียนทรัพย์สิน' : 'รายการรอลงทะเบียนทรัพย์สิน';
  const noGroups = groups.data && !groups.data.length;
  return (
    <Modal title={title} size="wide" onClose={onClose} footer={<>
      <button onClick={onClose}>ข้ามไปก่อน <kbd>Esc</kbd></button>
      <button type="button" className="link fa-reg-help" onClick={() => openHelp('fa.register-popup')} title="ผู้ช่วย — วิธีใช้หน้าต่างนี้">💡 วิธีใช้</button>
      {open.length > 1 && <button onClick={skipOne} disabled={!cur}>ข้ามรายการนี้ →</button>}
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
        <ErrorBox error={err} help="fa.register-popup" />
        {cur && f && <>
          <Tabs className="fa-reg-tabs" active={tab} onChange={(k) => setTab(k as 'main')} tabs={[{ key: 'main', label: '1 ทรัพย์สินและราคา' }, { key: 'depr', label: '2 การคิดค่าเสื่อม', title: 'ค่าเสื่อมรายเดือน/รายปี · ค่าเสื่อมสะสมยกมา · ค่าเสื่อมที่คำนวณเอง' }]} />
          {/* แท็บ 1: Enter ช่องสุดท้าย → แท็บ 2 · แท็บ 2: Enter ช่องสุดท้าย → ปุ่มบันทึกทะเบียน (Modal navend) แล้ว Enter = บันทึก */}
          <div hidden={tab !== 'main'} onKeyDown={(e) => navKey(e, goDepr)}>
            <div className="form-grid">
              <AssetCodeField value={s('code')} onChange={(v) => set({ code: v })} info={{ next_code: lines.data.next_code, code_format: lines.data.code_format ?? null }} autoFocus />
              <AssetNameFields f={f} set={set} />
            </div>
            <div className="fa-grid two"><AssetMainBoxes f={f} set={set} groups={groups.data} onAddGroup={() => setNewGroup(true)} /></div>
          </div>
          <div hidden={tab !== 'depr'} ref={deprBox} onKeyDown={navKey}>
            <div className="fa-grid two"><AssetDeprBox f={f} set={set} /></div>
          </div>
        </>}
        <p className="hint">ราคาทุนน้อยกว่ายอดของรายการ (เช่น ซื้อ 3 เครื่องในบรรทัดเดียว) = ลงทะเบียนทีละเครื่อง ระบบถามยอดที่เหลือต่อ · บันทึกแล้วระบบลงค่าเสื่อมให้อัตโนมัติ · ข้ามไปก่อน (Esc) ไม่สร้างอะไร — ลงทะเบียนภายหลังที่ บัญชี › รายการทรัพย์สิน › รอลงทะเบียน</p>
      </>}
      {newGroup && cur && <AssetGroupForm g={null} initial={{ asset_account_id: cur.account_id, name_th: cur.account_name }} onClose={() => setNewGroup(false)}
        onSaved={(id) => { setNewGroup(false); void qc.invalidateQueries({ queryKey: ['asset-groups'] }).then(() => { if (id) set({ account_group_id: id }); }); }} />}
    </Modal>
  );
}
