import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { DATA_TABLES, ITEM_KINDS, itemKindOf } from '@buddy/core';
import { useCan } from '../session';
import { advanceFrom, clearFieldTips, ErrorBox, Field, keepInList, Modal, navKey, toast, useHotkeys } from '../ui';
import type { AddKind } from './AddMaster';
import { cssRect, viewH, viewW } from '../zoom';

const AddMaster = lazy(() => import('./AddMaster'));
/** ช่องค้นหานี้เพิ่มข้อมูลหลักชนิดไหนได้ (ดูจาก API ที่ค้น) — ลูกค้า ผู้จำหน่าย สินค้าตามชนิดในพารามิเตอร์ types */
function addKindOf(endpoint: string, params?: Record<string, string>): AddKind | null {
  if (endpoint === '/api/v1/customers') return 'customer';
  if (endpoint === '/api/v1/suppliers') return 'supplier';
  if (endpoint === '/api/v1/item-search') return itemKindOf((params?.types ?? '0').split(',')[0]!);
  return null;
}
const ADD_MENU = (k: AddKind) => (k === 'customer' ? 'SA.CUS' : k === 'supplier' ? 'PU.SUP' : ITEM_KINDS[k].menu);
/**
 * รายการให้เลือกของช่องค้นหา — ลอยเหนือทุกกรอบ (ตาราง/แท็บ/หน้าต่าง ที่ตัดส่วนเกิน) วางใต้ช่อง หรือเหนือช่องถ้าที่ด้านล่างไม่พอ
 * ตามช่องเมื่อเลื่อนหน้าจอ/ปรับขนาด (ข้อกำหนดเจ้าของ: รายการต้องแสดงขึ้นมาให้เลือก ไม่ถูกบัง)
 */
function PickPopup({ anchor, sel, listKey, children }: { anchor: React.RefObject<HTMLDivElement>; /** แถวที่เลือก (ลูกศรขึ้น/ลง) */ sel: number; /** เปลี่ยนเมื่อได้รายการชุดใหม่ (คำค้น) */ listKey: string; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current ? cssRect(anchor.current) : null, el = ref.current;
      if (!a || !el) return;
      const vw = viewW(), vh = viewH(), gap = 2;
      const width = Math.min(Math.max(a.width, 440), vw - 16);
      const left = Math.min(Math.max(8, a.left), vw - width - 8);
      const below = vh - a.bottom - 8, above = a.top - 8;
      const up = below < Math.min(el.scrollHeight, 300) && above > below;
      const maxHeight = Math.max(120, Math.min(300, up ? above : below) - gap);
      setPos(up ? { left, width, bottom: vh - a.top + gap, maxHeight } : { left, width, top: a.bottom + gap, maxHeight });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [anchor, children]);
  // เลื่อนด้วยลูกศรขึ้น/ลง: เลื่อนรายการตามแถวที่เลือก (li.on) ให้มองเห็นเสมอ — เลื่อนเฉพาะในกรอบรายการ ไม่เลื่อนหน้าจอ (เจ้าของ 19/11/2569)
  // ขึ้นกับแถวที่เลือก/ชุดรายการ ไม่ใช่ทุก render — เลื่อนด้วยล้อเมาส์แล้วผลค้นหามาใหม่ (render ซ้ำ) รายการไม่ดีดกลับ
  useEffect(() => keepInList(ref.current), [sel, listKey]);
  return createPortal(<ul ref={ref} className="pick-list floating" role="listbox" style={pos} onMouseDown={(e) => e.preventDefault()}>{children}</ul>, document.body);
}

/** บรรทัดว่างท้ายตาราง: Enter = จบการคีย์รายการ ไปช่องแรกที่อยู่ถัดจากตาราง (หมายเหตุ ส่วนลด …) */
export function focusAfterTable(input: HTMLElement) {
  const table = input.closest('table');
  if (!table) return;
  const all = [...document.querySelectorAll<HTMLElement>('input:not([disabled]):not([readonly]):not([type=checkbox]), select:not([disabled]), textarea:not([disabled])')].filter((x) => x.offsetParent);
  const next = all.find((x) => !table.contains(x) && (table.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING));
  next?.focus();
}
/** คำเรียกสิ่งที่ต้องเลือก (ข้อความเตือนช่องที่ต้องมี) */
const placeholderWord = (endpoint: string) => (/customers/.test(endpoint) ? 'ลูกค้า' : /suppliers/.test(endpoint) ? 'ผู้จำหน่าย' : /item/.test(endpoint) ? 'รหัสสินค้า/บริการ' : /invoices/.test(endpoint) ? 'เอกสารที่อ้างถึง' : 'รายการ');
const ADD_WORD = (k: AddKind) => (k === 'customer' ? 'ลูกค้า' : k === 'supplier' ? 'ผู้จำหน่าย' : ITEM_KINDS[k].label);

export type LkRow = { id?: string; code: string; name: string };
export type Lk = Record<string, LkRow[]>;
/** ตารางอ้างอิง: เลขตาราง (40 เขตการขาย, 22 หมวดสินค้า …) หรือ BANK / UNIT / WH / IAG */
export function useLookups(types: string) {
  return useQuery({ queryKey: ['lookups', types], queryFn: () => api.get<Lk>('/api/v1/lookups', { types }), staleTime: 60_000 });
}
/** ชนิดตารางของ useLookups → รหัสตารางข้อมูล (DATA_TABLES) สำหรับเพิ่มรายการใหม่จากช่อง */
const TABLE_OF: Record<string, string> = { BANK: '01', UNIT: '20', WH: '21' };
/** ชื่อตารางข้อมูลสำหรับข้อความ "เพิ่ม…ใหม่" */
function tableLabel(code: string | null | undefined): string {
  for (const t of DATA_TABLES) if (t.code === code) return t.label;
  return 'รายการ';
}
export const lkTable = (type: string) => TABLE_OF[type] ?? (/^\d{2}$/.test(type) ? type : null);

/**
 * หน้าต่างเพิ่มข้อมูลหลักเร็ว (รหัส + ชื่อไทย + ชื่ออังกฤษ) จากช่องที่ใช้ — docs/18 ข้อ 12
 * ไม่ใส่รหัส = รหัสถัดไปอัตโนมัติ · F9/Enter บันทึก · บันทึกแล้วเลือกให้ทันที
 */
export function QuickAdd({ title, onClose, onSave, rate, initialName = '', codeHint = 'ว่าง = รหัสถัดไปอัตโนมัติ' }: { title: string; onClose: () => void; onSave: (b: { code: string; name_th: string; name_en: string; rate?: string }) => Promise<void>; rate?: boolean; initialName?: string; codeHint?: string }) {
  const [f, setF] = useState({ code: '', name_th: initialName, name_en: '', rate: '1' });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    if (!f.name_th.trim()) { toast('ป้อนชื่อก่อน', 'warn'); return; }
    setBusy(true); setErr(null);
    try { await onSave({ code: f.code.trim(), name_th: f.name_th.trim(), name_en: f.name_en.trim(), ...(rate ? { rate: f.rate } : {}) }); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: save, 'Ctrl+S': save }, [f]);
  return createPortal(
    <Modal title={title} onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก <kbd>Esc</kbd></button><button className="primary" disabled={busy} onClick={save}>บันทึก <kbd>F9</kbd></button></>}>
      <ErrorBox error={err} />
      <div className="form-grid" onKeyDown={(e) => navKey(e, save)}>
        <Field label="ชื่อ (ไทย)" req><input autoFocus value={f.name_th} maxLength={120} onChange={(e) => setF({ ...f, name_th: e.target.value })} /></Field>
        <Field label="ชื่อภาษาอังกฤษ"><input value={f.name_en} maxLength={120} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        <Field label="รหัส" hint={codeHint}><input className="mono" value={f.code} maxLength={10} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        {rate && <Field label="อัตรา (ตัวคูณเป็นหน่วยย่อย)" req hint="เช่น ชิ้น = 1 · โหล = 12"><input className="num" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>}
      </div>
    </Modal>, document.body);
}

/**
 * ช่องเลือกจากตารางข้อมูล (คู่มือบทที่ 6) — byId = ค่าเป็น id (หน่วยนับ คลัง กลุ่มบัญชี) · byName = ค่าเป็นชื่อ (คำนำหน้า ตำแหน่ง …) · ค่าเดิมที่ไม่อยู่ในตารางยังแสดงอยู่
 * table = รหัสตารางข้อมูล → ปุ่ม ➕ / กด Insert ในช่อง เพิ่มรายการใหม่ได้ทันที (สิทธิ์ "เพิ่ม" ของตารางข้อมูล · docs/18 ข้อ 12)
 */
export function LkSelect({ rows, value, onChange, blank = '—', byId, byName, missing = '(ไม่พบในตาราง)', table, ...rest }: { rows?: LkRow[]; value: string | null | undefined; onChange: (v: string) => void; blank?: string; byId?: boolean; byName?: boolean; missing?: string; table?: string | null; [k: string]: unknown }) {
  const v = value ?? '';
  const key = (r: LkRow) => (byId ? r.id! : byName ? r.name : r.code);
  const qc = useQueryClient();
  const canAdd = useCan('SET.TBL')('add') && !!table && !rest.disabled;
  const [adding, setAdding] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const label = tableLabel(table);
  const sel = (
    <select value={v} onChange={(e) => onChange(e.target.value)} {...rest}
      onKeyDown={(e) => { if (canAdd && e.key === 'Insert') { e.preventDefault(); setAdding(true); } (rest.onKeyDown as ((e: React.KeyboardEvent<HTMLSelectElement>) => void) | undefined)?.(e); }}
      title={canAdd ? `กด Insert = เพิ่ม${label}ใหม่` : (rest.title as string | undefined)}>
      <option value="">{blank}</option>
      {v && rows && !rows.some((r) => key(r) === v) && <option value={v}>{byId ? missing : v}</option>}
      {rows?.map((r) => <option key={key(r)} value={key(r)}>{byName ? r.name : `${r.code} ${r.name}`}</option>)}
    </select>
  );
  if (!canAdd) return sel;
  return (
    <span className="lk-add" ref={wrap}>
      {sel}
      <button type="button" className="icon-btn" tabIndex={-1} title={`เพิ่ม${label}ใหม่ (Insert)`} aria-label={`เพิ่ม${label}ใหม่`} onClick={() => setAdding(true)}>➕</button>
      {adding && <QuickAdd title={`เพิ่ม${label}`} rate={table === '20'} onClose={() => setAdding(false)} onSave={async (b) => {
        const r = await api.post<{ id: string; code: string; name: string }>(`/api/v1/data-tables/${table}/rows`, b);
        await qc.invalidateQueries({ queryKey: ['lookups'] });
        toast(`เพิ่ม${label} ${r.code} ${r.name} แล้ว`);
        onChange(byId ? r.id : byName ? r.name : r.code);
        setAdding(false);
        advanceFrom(wrap.current?.querySelector('select'));   // เลือกรายการใหม่แล้วไปช่องถัดไป (HANDOFF 162)
      }} />}
    </span>
  );
}

/** ค้นในรายการคงที่: ไม่สนตัวพิมพ์/เว้นวรรค/ขีด · หลายคำไม่สนลำดับ (docs/18 ข้อ 3) */
const squash = (v: string) => v.toLowerCase().replace(/[\s\-_.]/g, '');
const localMatch = (q: string, hay: string) => { const h = squash(hay); return q.trim().split(/\s+/).filter(Boolean).every((w) => h.includes(squash(w))); };

/** ช่องค้นหาแล้วเลือก (สินค้า ผู้จำหน่าย) — พิมพ์รหัส/ชื่อ เลือกจากรายการ · F4 / ลูกศรลง เปิดรายการ · options = รายการคงที่ (ค้นในเครื่อง ไม่เรียก API) */
export function SearchPick<T extends { id: string }>({ endpoint = '', options, params, value, label, onPick, placeholder = 'พิมพ์รหัสหรือชื่อเพื่อค้นหา', describe, exclude, codeOf, addNew = true, required, onEmptyEnter, onEmptyEscape, ...rest }: {
  endpoint?: string; options?: T[]; params?: Record<string, string>; value: { id: string; code: string; name?: string | null } | null; label?: (r: T) => string; codeOf?: (r: T) => string;
  onPick: (r: T | null) => void; placeholder?: string; describe?: (r: T) => string; exclude?: string[];
  /** ค้นหาไม่พบ → เพิ่มใหม่จากช่องนี้ (ข้อกำหนดเจ้าของ) — false = ปิด */
  addNew?: boolean;
  /** ช่องที่ต้องมี: Enter ตอนว่างไม่ข้ามไปช่องถัดไป แต่เปิดรายการให้เลือก (ค้นไม่พบ → เพิ่มใหม่) */
  required?: boolean;
  /** Enter ตอนว่าง (ไม่บังคับ) — เช่น บรรทัดว่างท้ายตาราง = จบรายการ ไปช่องถัดจากตาราง */
  onEmptyEnter?: (input: HTMLInputElement) => void;
  /** Esc ที่ช่องว่าง (ปิดรายการแล้วยังไม่ได้เลือก) — บรรทัดรายการ: ถามบันทึก/ยกเลิก */
  onEmptyEscape?: (input: HTMLInputElement) => void;
  [k: string]: unknown;
}) {
  const [q, setQ] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  /** เปิดรายการจากปุ่ม 🔍 / F4 โดยยังไม่พิมพ์ — แสดงรายการแรก ๆ ให้เลือก */
  const [browse, setBrowse] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const res = useQuery({ enabled: !options && (!!q?.trim() || (browse && q !== null)), queryKey: ['pick', endpoint, params, q], queryFn: () => api.get<{ rows: T[] }>(endpoint, { ...params, q: q ?? '', limit: 15 }), placeholderData: (p) => p });
  const codeText = (r: T) => (codeOf ? codeOf(r) : (r as unknown as { code: string }).code);
  const local = options && q !== null ? options.filter((r) => localMatch(q, `${codeText(r)} ${label ? label(r) : ''} ${describe ? describe(r) : ''}`)) : null;
  const loaded = options ? true : !!res.data;
  const rows = (local ?? res.data?.rows ?? []).filter((r) => !exclude?.includes(r.id));
  useEffect(() => setSel(0), [q]);
  const pick = (r: T | null) => { if (r) clearFieldTips(); onPick(r); setQ(null); setBrowse(false); };
  // เพิ่มใหม่จากช่องค้นหา: Insert หรือ Enter ตอนค้นหาไม่พบ → ฟอร์มข้อมูลหลัก (สิทธิ์เพิ่มของเมนูนั้น) → บันทึกแล้วเลือกให้
  const addKind = options ? null : addKindOf(endpoint, params);
  const canAdd = useCan(addKind ? ADD_MENU(addKind) : 'ALL')('add') && !!addKind && addNew && !rest.disabled;
  const [adding, setAdding] = useState<string | null>(null);
  const startAdd = (text: string) => { setQ(null); setBrowse(false); setAdding(text); };
  const added = async (code: string) => {
    setAdding(null);
    const r = await api.get<{ rows: T[] }>(endpoint, { ...params, q: code, limit: 15 });
    const hit = r.rows.find((x) => (codeOf ? codeOf(x) : (x as unknown as { code: string }).code)?.toUpperCase() === code.toUpperCase()) ?? r.rows[0];
    if (hit) { pick(hit); advanceFrom(box.current?.querySelector('input')); }   // ไปช่องถัดไปเหมือน Enter (HANDOFF 162)
  };
  const openList = () => { setBrowse(true); setQ(''); box.current?.querySelector('input')?.focus(); };
  const shown = q ?? (value ? `${value.code}${value.name ? ' ' + value.name : ''}` : '');
  return (
    <div className="pick" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) { setQ(null); setBrowse(false); } }}>
      <input value={shown} placeholder={placeholder} data-noenter={q !== null ? '' : undefined} {...rest}
        onChange={(e) => { setQ(e.target.value); if (!e.target.value) onPick(null); }}
        onKeyDown={(e) => {
          if (e.key === 'Insert' && canAdd) { e.preventDefault(); e.stopPropagation(); startAdd(q ?? ''); return; }
          if (q === null) {
            if (e.key === 'F4' || e.key === 'ArrowDown') { e.preventDefault(); setBrowse(true); setQ(value?.code ?? ''); }
            else if (e.key === 'Escape' && !value && onEmptyEscape && !rest.disabled) { e.preventDefault(); e.stopPropagation(); onEmptyEscape(e.currentTarget); }
            else if (e.key === 'Enter' && !value && !rest.disabled && (required || onEmptyEnter)) {
              e.preventDefault(); e.stopPropagation();
              // บรรทัดรายการ (onEmptyEnter): เปิดรายการให้เลือกแบบเดียวกันทุกบรรทัด (บรรทัดแรกด้วย) · ช่องหัวเอกสารที่ต้องมี: เปิดรายการ + เตือน
              if (onEmptyEnter) onEmptyEnter(e.currentTarget);
              else if (required) { setBrowse(true); setQ(''); toast(`ต้องเลือก${placeholderWord(endpoint)}ก่อน — พิมพ์รหัส/ชื่อเพื่อค้นหา แล้ว Enter เลือก${canAdd ? ' (ไม่พบ กด Insert เพิ่มใหม่)' : ''}`, 'warn'); }
              else onEmptyEnter!(e.currentTarget);
            }
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, rows.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); if (rows[sel]) pick(rows[sel]!); else if (canAdd && q.trim() && loaded && !res.isFetching) startAdd(q); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQ(null); setBrowse(false); if (!value && onEmptyEscape) onEmptyEscape(e.currentTarget); }
        }} />
      {!rest.disabled && <button type="button" className="pick-btn" tabIndex={-1} title="ค้นหา (F4)" aria-label="ค้นหา" onMouseDown={(e) => e.preventDefault()} onClick={() => (q === null ? openList() : (setQ(null), setBrowse(false)))}>🔍</button>}
      {q !== null && (q.trim() || browse) && (
        <PickPopup anchor={box} sel={sel} listKey={q ?? ''}>
          {rows.map((r, i) => <li key={r.id} role="option" aria-selected={i === sel} tabIndex={-1} className={i === sel ? 'on' : undefined} onMouseDown={(e) => { e.preventDefault(); pick(r); }}>
            {(r as { image_id?: string | null }).image_id && <img className="pick-thumb" src={`/api/v1/item-images/${(r as { image_id?: string }).image_id}?size=thumb`} alt="" loading="lazy" />}
            <b className="mono">{codeText(r)}</b> {label ? label(r) : ''} {describe && <span className="muted small">{describe(r)}</span>}
          </li>)}
          {loaded && !rows.length && <li className="muted">ไม่พบ{canAdd ? ' — กด Enter เพื่อเพิ่มใหม่' : ''}</li>}
          {canAdd && <li className="pick-add" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); startAdd(q ?? ''); }}>＋ เพิ่ม{ADD_WORD(addKind!)}ใหม่{q?.trim() ? ` “${q.trim()}”` : ''} <kbd>Ins</kbd></li>}
        </PickPopup>
      )}
      {adding !== null && addKind && <Suspense fallback={null}><AddMaster kind={addKind} text={adding} onClose={() => setAdding(null)} onSaved={(code) => void added(code)} /></Suspense>}
    </div>
  );
}
