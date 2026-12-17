import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode, type KeyboardEvent as RKE, type FocusEvent as RFE } from 'react';
import { d, findHelp, fmt, formatDate, helpTopic, normalizeUserStyle, parseDateInput, parseInput, splitHint, type YearSystem } from '@buddy/core';
import { trUi } from './i18n';
import { ApiError, net } from './api';
import { confirmLeave, useUnsaved } from './unsaved';
import { isReadOnlyNow } from './roflag';
import { useSession } from './session';
import { cssRect, viewH, viewW } from './zoom';

export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

/* ---------------------------------------------------------------- toast */
/**
 * ข้อความแจ้ง: ทั่วไปแสดงมุมขวาล่าง · คำเตือน/ข้อผิดพลาดระหว่างคีย์ (มีช่องที่กำลังคีย์อยู่ หรือส่ง anchor มา)
 * แสดงเป็นกล่องลอยติดช่องนั้น (ข้อกำหนดเจ้าของ: แจ้งใกล้ ๆ ช่องที่เกี่ยวข้อง)
 */
type Toast = { id: number; text: string; tone: 'ok' | 'bad' | 'warn'; at?: ReturnType<typeof cssRect> };
let pushToast: ((t: Omit<Toast, 'id'>) => void) | null = null;
const fieldOf = (el: Element | null | undefined) => (el instanceof HTMLElement && el.matches('input, select, textarea') && el.offsetParent ? el : null);
export function toast(text: string, tone: Toast['tone'] = 'ok', anchor?: Element | null) {
  const el = fieldOf(anchor) ?? (tone !== 'ok' ? fieldOf(document.activeElement) : null);
  pushToast?.({ text, tone, at: el ? cssRect(el) : undefined });
}
/** ปิดกล่องเตือนที่ติดช่อง (เช่น เลือกผู้จำหน่ายแล้ว คำเตือน "ต้องเลือก…ก่อน" ไม่ค้างอยู่ — เจ้าของ 18/11/2569) */
let dropFieldTips: (() => void) | null = null;
export function clearFieldTips() { dropFieldTips?.(); }
export function toastError(e: unknown) { toast(e instanceof Error ? e.message : String(e), 'bad'); }
export function Toasts() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (t) => {
      const id = ++n;
      // กล่องติดช่อง: ทีละกล่อง (อันใหม่แทนอันเดิม)
      // ข้อความเดียวกันซ้ำ (เช่น กดการ์ดสองครั้ง) = แทนอันเดิม ไม่ซ้อนกัน
      setList((l) => [...l.filter((x) => !(t.at && x.at) && !(x.text === t.text && !x.at === !t.at)), { ...t, id }].slice(-3));
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.tone === 'bad' ? 7000 : t.at ? 5000 : 4000);
    };
    // คลิกที่อื่น = ปิดกล่องที่ติดช่อง
    const close = () => setList((l) => (l.some((x) => x.at) ? l.filter((x) => !x.at) : l));
    window.addEventListener('mousedown', close);
    dropFieldTips = close;
    return () => { pushToast = null; dropFieldTips = null; window.removeEventListener('mousedown', close); };
  }, []);
  const tip = list.find((t) => t.at);
  return <>
    <div className="toasts" role="status" aria-live="polite">{list.filter((t) => !t.at).map((t) => <div key={t.id} className={'toast t-' + t.tone} title="คลิกเพื่อปิด" onMouseDown={(e) => e.stopPropagation()} onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}>{t.text}</div>)}</div>
    {tip && <FieldTip t={tip} />}
  </>;
}
/** กล่องข้อความลอยใต้ช่อง (หรือเหนือช่องเมื่อที่ด้านล่างไม่พอ) มีลูกศรชี้ช่อง */
function FieldTip({ t }: { t: Toast }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean; arrow: number } | null>(null);
  useEffect(() => {
    const place = () => {
      const a = t.at!, el = ref.current;
      if (!el) return;
      const w = el.offsetWidth, h = el.offsetHeight, vw = viewW(), vh = viewH();
      const left = Math.min(Math.max(8, a.left), vw - w - 8);
      // รายการค้นหาเปิดอยู่ใต้ช่อง → วางกล่องแจ้งเหนือช่อง ไม่ให้บังรายการ
      const lp = document.querySelector('.pick-list.floating'), list = lp ? cssRect(lp) : null;
      const listBelow = !!list && list.top >= a.bottom - 4 && list.left < a.right && list.right > a.left;
      const up = (listBelow || a.bottom + h + 12 > vh) && a.top - h - 12 > 0;
      setPos({ left, top: up ? a.top - h - 10 : a.bottom + 10, up, arrow: Math.min(Math.max(12, a.left + Math.min(a.width, 160) / 2 - left), w - 16) });
    };
    place();
    const r = requestAnimationFrame(place);   // รายการค้นหาวางตำแหน่งเสร็จหลังเฟรมนี้
    return () => cancelAnimationFrame(r);
  }, [t]);
  return (
    <div ref={ref} className={cx('field-tip', 't-' + t.tone, pos?.up && 'up')} role="alert" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
      <i className="field-tip-arrow" style={{ left: pos?.arrow ?? 12 }} />{t.text}
    </div>
  );
}

/* ---------------------------------------------------------------- modal */
/**
 * คีย์บอร์ดในหน้าต่าง: ลูกศร ← → ↑ ↓ เลื่อนระหว่างปุ่มด้านล่าง (Enter = กดปุ่มที่เลือก) · Tab / Shift+Tab วนอยู่ในหน้าต่าง
 * (ข้อกำหนดเจ้าของ: ใช้คีย์บอร์ดเลือกได้ ไม่ต้องใช้เมาส์) · ช่องกรอก Enter = ช่องถัดไป (navKey)
 */
function modalKey(e: RKE<HTMLElement>) {
  const box = e.currentTarget as HTMLElement, t = e.target as HTMLElement;
  // หน้าต่างซ้อน (เช่น เพิ่มชื่อธนาคาร ➕ ในหน้าต่างเพิ่มบัญชีเงินฝาก) อยู่ใน portal แต่คีย์ยังส่งต่อขึ้นหน้าต่างแม่ตามโครง React
  // → หน้าต่างแม่ไม่จัดการคีย์ที่ไม่ได้เกิดในหน้าต่างตัวเอง (เดิม Tab ในหน้าต่างลูกเด้งไปปุ่ม ✕ ของหน้าต่างแม่ — เจ้าของ 30/11/2569)
  if (!box.contains(t) || t.closest('.modal') !== box) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && t.matches('.modal-foot button')) {
    const btns = [...box.querySelectorAll<HTMLButtonElement>('.modal-foot button:not([disabled])')].filter((x) => x.offsetParent);
    const i = btns.indexOf(t as HTMLButtonElement);
    if (i < 0 || btns.length < 2) return;
    e.preventDefault();
    btns[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + btns.length) % btns.length]!.focus();
    return;
  }
  if (e.key === 'Tab') {
    const all = [...box.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((x) => x.offsetParent && x.tabIndex !== -1);
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLElement);
    const n = i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length;
    e.preventDefault();
    all[n]!.focus();
    return;
  }
  navKey(e, () => focusSave(box));
}
/** Enter ที่ช่องสุดท้ายของหน้าต่าง → ไปที่ปุ่มบันทึก/ตกลง (Enter อีกครั้ง = บันทึก) — ข้อกำหนดเจ้าของ 01/11/2569 */
function focusSave(box: HTMLElement) {
  // ปุ่มยืนยันของหน้าต่างยกเลิก/ลบเป็นสีแดง (.danger) — เดิมหาแค่ .primary จึงกด Enter ยืนยันยกเลิกไม่ได้ (แก้ 06/11/2569)
  const b = box.querySelector<HTMLButtonElement>('.modal-foot button.primary:not([disabled]), .modal-foot button.danger:not([disabled])');
  if (b) b.focus();
}
/** ปุ่มบันทึกในแถวปุ่มของหน้าต่าง (หน้าต่างแบบฟอร์ม) — ไม่มี = หน้าต่างค้นหา/ถาม/เลือก ไม่ต้องถามก่อนปิด */
const saveButtonOf = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLButtonElement>('.modal-foot button') ?? [])].find((b) => !b.disabled && /บันทึก/.test(b.textContent ?? '')) ?? null;
export function Modal({ title, onClose, children, size = 'form', footer }: { title: string; onClose: () => void; children: ReactNode; size?: 'form' | 'wide' | 'confirm'; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // ช่องที่เปิดหน้าต่างนี้ — จำตอน render ครั้งแรก (ก่อนช่อง autoFocus ในหน้าต่างแย่งโฟกัส) · ปิดหน้าต่างแล้วกลับไปที่ช่องนี้ (HANDOFF 162)
  const opener = useRef<HTMLElement | null | undefined>(undefined);
  if (opener.current === undefined) opener.current = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  /**
   * หน้าต่างแบบฟอร์ม (มีปุ่มบันทึก): คีย์แล้วยังไม่บันทึก → ปิดด้วย Esc / คลิกนอกหน้าต่าง / ✕ หรือเปลี่ยนหน้า = ถามก่อน (HANDOFF 149 — เดิมหายเงียบ ๆ)
   * ปุ่มยกเลิกในแถวปุ่ม = ตั้งใจทิ้ง ปิดเลย · บันทึกผ่าน (ไม่มีข้อผิดพลาดหลังส่งข้อมูลเสร็จ) = ไม่ค้าง
   */
  const [dirty, setDirty] = useState(false);
  const unsavedId = useUnsaved(dirty, { word: `ข้อมูลในหน้าต่าง "${title}"`, save: () => saveButtonOf(ref.current)?.click(), discard: onClose });
  const close = () => { if (!dirty) onClose(); else void confirmLeave(unsavedId).then((ok) => { if (ok && ref.current?.isConnected) onClose(); }); };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const typed = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!t.closest('.modal-body') || t.closest('.modal') !== box || t.matches('input[type=search], input.search') || !saveButtonOf(box)) return;
      setDirty(true);
    };
    // กดบันทึกแล้วส่งข้อมูลเสร็จโดยไม่มีข้อผิดพลาดในหน้าต่าง = ไม่ค้าง (หน้าต่างที่ยังเปิดต่อหลังบันทึก)
    const saved = (e: Event) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b !== saveButtonOf(box)) return;
      const t0 = Date.now();
      const poll = () => { if (!box.isConnected) return; if (net.inflight > 0 && Date.now() - t0 < 60_000) { setTimeout(poll, 150); return; } if (!box.querySelector('.errbox, [role=alert], [aria-invalid=true]')) setDirty(false); };
      setTimeout(poll, 300);
    };
    box.addEventListener('input', typed, true);
    box.addEventListener('change', typed, true);
    box.addEventListener('click', saved, true);
    return () => { box.removeEventListener('input', typed, true); box.removeEventListener('change', typed, true); box.removeEventListener('click', saved, true); };
  }, []);
  useEffect(() => {
    // ช่องในแท็บที่ซ่อนอยู่ (TabPanels) โฟกัสไม่ได้ — เริ่มที่ช่องแรกของแท็บที่เปิดอยู่
    const f = [...(ref.current?.querySelectorAll<HTMLElement>('[autofocus], input:not([readonly]), select, textarea, button.primary') ?? [])].find((x) => !x.closest('[hidden]'));
    f?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] === ref.current) { e.preventDefault(); e.stopPropagation(); closeRef.current(); }
    };
    window.addEventListener('keydown', esc, true);
    // ฟอร์มในหน้าต่างที่ใช้ navKey ของตัวเอง: จบช่องสุดท้ายแล้วส่ง navend → ไปปุ่มบันทึก
    const box = ref.current;
    if (box && opener.current) MODAL_OPENER.set(box, opener.current);
    const onEnd = (e: Event) => { e.stopPropagation(); if (box) focusSave(box); };
    box?.addEventListener('navend', onEnd);
    const popLayer = pushHotkeyLayer({});
    return () => { window.removeEventListener('keydown', esc, true); box?.removeEventListener('navend', onEnd); popLayer(); restoreFocus(opener.current ?? null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={'modal m-' + size} role="dialog" aria-modal="true" aria-label={title} ref={ref} onKeyDown={modalKey}>
        <div className="modal-head"><h2>{viewTitle(title)}</h2><button className="icon-btn" onClick={close} aria-label="ปิด" title="ปิด (Esc)">✕</button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * ปิดหน้าต่างแล้วโฟกัสกลับไปที่ช่องที่เปิดหน้าต่าง (HANDOFF 162 · เจ้าของ "บันทึกแล้ว Enter เคอร์เซอร์ไม่ไปแสดงตรงช่องไหนเลย … เช็คระบบอื่นๆด้วย")
 * ปุ่ม ➕/🔍 ข้างช่อง = กลับไปที่ช่องนั้น · ช่องเดิมไม่อยู่แล้ว = หน้าต่างที่ยังเปิดอยู่ หรือแถบเครื่องมือ/ช่องแรกของหน้า — ไม่ปล่อยไว้ที่ body
 */
/**
 * ผู้ใช้ที่อ่านได้แต่แก้ไม่ได้ (โหมดดูอย่างเดียว readonly.tsx · HANDOFF 164): "แก้ไข…" ที่เปิดรายการ = "ดู…"
 * ชื่อหน้าต่าง (แก้ไขลูกค้า C001 → ดูลูกค้า C001) · คำอธิบายปุ่มลัด (คลิก/Enter แก้ไข → ดู)
 */
const EDIT_WORD = 'แก้ไข', VIEW_WORD = 'ดู';
export function viewTitle(t: string) {
  if (!isReadOnlyNow() || !t.startsWith(EDIT_WORD)) return t;
  return VIEW_WORD + t.slice(EDIT_WORD.length);
}
/** หน้าต่าง → ช่องที่เปิดหน้าต่างนั้น (ช่องเดิมอยู่ในหน้าต่างที่ปิดไปแล้ว เช่น ค้นหาบัญชี F4 → Insert เพิ่มบัญชี = ย้อนไปช่องที่เปิดหน้าต่างค้นหา) */
const MODAL_OPENER = new WeakMap<Element, HTMLElement>();
export function restoreFocus(opener0: HTMLElement | null) {
  let opener = opener0;
  for (let i = 0; i < 5 && opener && !opener.isConnected; i++) { const m = opener.closest('.modal'); opener = m ? MODAL_OPENER.get(m) ?? null : null; }
  const target = () => {
    if (!opener?.isConnected) return null;
    const field = opener.closest('.lk-add, .pick, .desc-cell')?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled])');
    return field ?? opener;
  };
  const t = target();
  if (t && t !== document.body) t.focus?.();
  // หลังหน้าจอวาดใหม่ (แถวรายการ/หน้าต่างที่ปิดตามกัน): ยังค้างที่ body → ช่องเดิม หรือที่ที่เหมาะสม
  setTimeout(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    const again = target();
    if (again && again !== document.body && again.offsetParent !== null) { again.focus(); return; }
    focusFallback();
  }, 0);
}
/** ที่วางโฟกัสเมื่อช่องเดิมหายไป: หน้าต่างบนสุดที่ยังเปิด → ช่อง/ปุ่มแรก · ไม่มีหน้าต่าง → แถบเครื่องมือ/ช่องแรกของหน้า */
export function focusFallback() {
  const modals = document.querySelectorAll<HTMLElement>('.modal');
  const scope = modals[modals.length - 1] ?? document.querySelector<HTMLElement>('#main .page, .page');
  if (!scope) return;
  const el = scope.querySelector<HTMLElement>('input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])')
    ?? scope.querySelector<HTMLElement>('.toolbar button:not([disabled]), button:not([disabled])');
  el?.focus();
}
/**
 * หลังเลือก/เพิ่มรายการใหม่จากหน้าต่าง (เพิ่มสินค้า ลูกค้า ผู้จำหน่าย แผนก ตารางข้อมูล …): ไปช่องถัดไปเหมือนกด Enter ในช่องนั้น (กติกาข้อ 11 · HANDOFF 162)
 * รอให้ค่าที่เลือกแสดงในช่องก่อน แล้วส่ง Enter ให้ลำดับการคีย์ของหน้า (navKey) · ไม่มีลำดับ = ช่องถัดไปในหน้า
 */
export function advanceFrom(el: HTMLElement | null | undefined, delay = 80) {
  if (!el) return;
  setTimeout(() => {
    if (!el.isConnected || (el as HTMLInputElement).disabled) return;
    el.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    if (document.activeElement === el && !ev.defaultPrevented) focusNext(el);
  }, delay);
}

export function Confirm({ title, text, okText = 'ยืนยัน', danger, onOk, onClose, children }: { title: string; text: ReactNode; okText?: string; danger?: boolean; onOk: () => void; onClose: () => void; children?: ReactNode }) {
  return (
    <Modal title={title} size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ไม่ใช่</button><button className={danger ? 'danger' : 'primary'} onClick={onOk} autoFocus>{okText}</button></>}>
      <p>{text}</p>{children}
    </Modal>
  );
}

/** Enter = ช่องถัดไป, Shift+Enter = ช่องก่อนหน้า (แบบ Express) */
/** ไปช่องถัดไปจากช่องนี้ (หลังเลือกจากหน้าต่างค้นหา — เคอร์เซอร์ไม่หายไป · ข้อกำหนดเจ้าของ 01/11/2569) */
export function focusNext(el: HTMLElement | null) {
  if (!el?.isConnected) return;
  const box = el.closest('fieldset, .modal, .page') ?? document.body;
  const els = [...box.querySelectorAll<HTMLElement>('input:not([disabled]):not([readonly]):not([type=checkbox]):not([type=radio]), select:not([disabled])')].filter((x) => x.offsetParent);
  const n = els[els.indexOf(el) + 1];
  if (n) { n.focus(); (n as HTMLInputElement).select?.(); } else el.focus();
}
export function navKey(e: RKE<HTMLElement>, onEnd?: () => void) {
  if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target as HTMLElement;
  // หมายเหตุท้ายเอกสาร (data-enterend): Enter = ไปช่องถัดไปตามลำดับ · Shift+Enter = ขึ้นบรรทัดใหม่ (เจ้าของ 18/11/2569)
  const memo = t.matches('textarea') && t.dataset.enterend != null;
  if (memo && e.shiftKey) return;
  if (!(t.matches('input, select') || memo) || t.dataset.noenter != null) return;
  const box = e.currentTarget as HTMLElement;
  let els = [...box.querySelectorAll<HTMLElement>('input:not([disabled]):not([readonly]):not([type=checkbox]):not([type=radio]), select:not([disabled]), textarea[data-enterend]:not([disabled])')]
    // data-navskip = ข้ามเมื่อมีค่าแล้ว (เช่น จังหวัด/อำเภอที่เติมจากรหัสไปรษณีย์ · ข้อความที่อยู่ที่ประกอบให้เอง)
    .filter((x) => x.offsetParent && (x === t || x.dataset.navskip == null || !(x as HTMLInputElement).value));
  // ลำดับการคีย์ของหน้า (data-navorder="ส่วนหัว|ส่วนท้าย|รายการ") — เอกสาร: หัว → ท้าย (ส่วนลด VAT หมายเหตุ) → รายการ (เจ้าของ 18/11/2569)
  const order = box.dataset.navorder?.split('|');
  const group = (x: HTMLElement) => { const g = order ? order.findIndex((sel) => x.closest(sel)) : 0; return g < 0 ? order!.length : g; };
  if (order) els = els.map((x, k) => [x, k] as const).sort((p, q) => group(p[0]) - group(q[0]) || p[1] - q[1]).map((p) => p[0]);
  const i = els.indexOf(t);
  if (i < 0) return;
  e.preventDefault();
  // ช่องบังคับ (ป้ายมี *) ว่างอยู่ → Enter ไม่ผ่าน เตือนติดช่อง (ข้อกำหนดเจ้าของ: ทุกหน้าจอเอกสาร ช่องที่ต้องมีต้องไม่ปล่อยผ่าน)
  const field = t.closest('label.field');
  if (!e.shiftKey && field?.querySelector(':scope > .lbl .req') && field.querySelector('input:not([type=checkbox]):not([type=radio]), select') === t && !(t as HTMLInputElement).value.trim()) {
    const name = field.querySelector(':scope > .lbl')?.firstChild?.textContent?.trim() ?? '';
    t.setAttribute('aria-invalid', 'true');
    t.addEventListener('input', () => t.removeAttribute('aria-invalid'), { once: true });
    t.addEventListener('change', () => t.removeAttribute('aria-invalid'), { once: true });
    toast(`ต้อง${t.matches('select') ? 'เลือก' : 'กรอก'} ${name ? `"${name}"` : 'ช่องนี้'} ก่อน — ช่องที่มี * ต้องมีข้อมูล`, 'warn', t);
    return;
  }
  // ช่องในตารางที่ต้องมี (data-required="ชื่อช่อง") เช่น แผนกของบัญชีที่ต้องระบุแผนก · data-positive = ต้องมากกว่า 0 (จำนวนเงินมัดจำ — เจ้าของ 18/11/2569)
  const notPositive = t.dataset.positive != null && !(Number((t as HTMLInputElement).value.replace(/,/g, '')) > 0);
  if (!e.shiftKey && t.dataset.required != null && (!(t as HTMLInputElement).value.trim() || notPositive)) {
    t.setAttribute('aria-invalid', 'true');
    t.addEventListener('change', () => t.removeAttribute('aria-invalid'), { once: true });
    const fieldName = t.dataset.required || 'ช่องนี้';
    if (notPositive && (t as HTMLInputElement).value.trim()) toast(`"${fieldName}" ต้องมากกว่า 0 — ใส่จำนวนที่มากกว่า 0 ก่อน`, 'warn', t);
    // data-required-hint = คำเตือนเฉพาะช่อง (เช่น หน่วยนับ: เลือกจากรายการ หรือเพิ่มหน่วยใหม่ — HANDOFF 211)
    else toast(t.dataset.requiredHint || `ต้อง${t.matches('select') ? 'เลือก' : 'กรอก'} ${t.dataset.required ? `"${t.dataset.required}"` : 'ช่องนี้'} ก่อน`, 'warn', t);
    try { (t as HTMLSelectElement).showPicker?.(); } catch { /* บางเบราว์เซอร์ไม่ให้เปิดเอง */ }
    return;
  }
  const n = els[i + (e.shiftKey ? -1 : 1)];
  if (n) {
    n.focus(); (n as HTMLInputElement).select?.();
    // เข้าส่วนรายการจากส่วนอื่น ที่ช่องรหัสว่าง = เปิดรายการให้เลือกเลย
    if (order && !e.shiftKey && group(n) !== group(t) && n.closest('.table-wrap.lines') && n.closest('.pick') && !(n as HTMLInputElement).value) (n.parentElement?.querySelector('.pick-btn') as HTMLElement | null)?.click();
  }
  else if (onEnd) onEnd();   // ช่องสุดท้ายของหน้า — เช่น ถามบันทึก (useDocEdit)
  else box.dispatchEvent(new CustomEvent('navend', { bubbles: true }));
}

/**
 * ชั้นของปุ่มลัด เรียงตามลำดับที่เปิด: หน้าจอ → หน้าต่าง (Modal) → ฟอร์มในหน้าต่าง …
 * กดปุ่มแล้วหาจากชั้นบนสุดลงมา; Modal เป็น "กำแพง" ไม่ให้ปุ่มลัดทะลุไปถึงหน้าจอข้างหลัง
 * (เช่น F9 ในหน้าต่างเพิ่มบัญชี/ต้นแบบ ต้องไม่บันทึกใบสำคัญที่เปิดอยู่ข้างหลังด้วย)
 */
type HotkeyMap = Record<string, (() => void) | undefined | false>;
const hotkeyLayers: Array<{ map?: { current: HotkeyMap }; inFields?: string[] }> = [];
function onHotkey(e: KeyboardEvent) {
  const k = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+');
  for (let i = hotkeyLayers.length - 1; i >= 0; i--) {
    const layer = hotkeyLayers[i]!;
    if (!layer.map) return;
    const fn = layer.map.current[k];
    if (!fn) continue;
    // ปุ่มธรรมดา (ลูกศร Enter Delete) ไม่ทำงานขณะพิมพ์ในช่องข้อมูล — ใช้ได้เฉพาะ F-keys, Insert, Ctrl/Alt
    // inFields = ปุ่มที่หน้าจอให้ทำงานในช่องด้วย (หน้าเอกสาร: Esc = ปิดเอกสาร/กลับรายการ — ช่องค้นหา/รายการที่เปิดอยู่รับ Esc ไปก่อน · HANDOFF 211)
    const inField = (e.target as HTMLElement)?.matches?.('input, select, textarea');
    if (inField && !/^F\d+$/.test(e.key) && e.key !== 'Insert' && !e.ctrlKey && !e.altKey && !e.metaKey && !layer.inFields?.includes(k)) return;
    e.preventDefault(); e.stopPropagation(); fn();
    return;
  }
}
function pushHotkeyLayer(layer: (typeof hotkeyLayers)[number], base = false) {
  if (!hotkeyLayers.length) window.addEventListener('keydown', onHotkey);
  if (base) hotkeyLayers.unshift(layer); else hotkeyLayers.push(layer);
  return () => {
    hotkeyLayers.splice(hotkeyLayers.indexOf(layer), 1);
    if (!hotkeyLayers.length) window.removeEventListener('keydown', onHotkey);
  };
}

/**
 * เคอร์เซอร์ไปช่องแรกของเอกสารใหม่ (ข้อกำหนดเจ้าของ 31/10/2569: + ใหม่ · Alt+A · + เพิ่ม · บันทึก+ใหม่ → เริ่มคีย์ได้ทันที)
 * รอให้หน้าจอพร้อม (ข้อมูลตั้งต้นโหลดเสร็จ) แล้วโฟกัสช่องแรกที่คีย์ได้ในส่วนหัวเอกสาร — ถ้าผู้ใช้ย้ายไปช่องอื่นเองแล้วไม่แย่งกลับ
 */
const START_FIELD = '.page .head-grid input:not([disabled]):not([readonly]):not([type=checkbox]):not([type=hidden]), .page .head-grid select:not([disabled]), .page .head-grid textarea:not([disabled])';
let startTimer: ReturnType<typeof setInterval> | null = null;
export function focusStart() {
  if (startTimer) clearInterval(startTimer);
  let n = 0, done: HTMLElement | null = null;
  startTimer = setInterval(() => {
    n++;
    const el = document.querySelector<HTMLElement>(START_FIELD);
    const a = document.activeElement as HTMLElement | null;
    const free = !a || a === document.body || !!a.closest('.toolbar, .page-head, .tabs') || (done !== null && !done.isConnected);
    if (el && !document.querySelector('.modal') && a !== el && (done === null || free)) { el.focus(); (el as HTMLInputElement).select?.(); done = el; }
    if (n >= 20 || (done && n >= 8 && document.activeElement === done)) { clearInterval(startTimer!); startTimer = null; }
  }, 100);
}

/** ปุ่มลัดของหน้าจอ: { 'F9': save, 'Ctrl+S': save, 'Alt+C': cancel } — ใช้ค่าล่าสุดของ map เสมอ (deps คงไว้เพื่อเข้ากันได้กับโค้ดเดิม) */
/**
 * รายการในกรอบที่เลื่อนได้ (รายการค้นหา/เลือก): ให้แถวที่เลือกด้วยลูกศรขึ้น/ลงอยู่ในกรอบเสมอ — เลื่อนเฉพาะกรอบรายการ ไม่เลื่อนหน้าจอ (เจ้าของ 19/11/2569 · HANDOFF 147)
 * เรียกใน useEffect ที่ขึ้นกับแถวที่เลือก (ไม่ใช่ทุกครั้งที่ render — ผู้ใช้เลื่อนด้วยล้อเมาส์แล้วรายการไม่ดีดกลับ)
 */
export function keepInList(list: HTMLElement | null, item = 'li.on') {
  const li = list?.querySelector<HTMLElement>(item);
  if (!list || !li) return;
  if (!li.previousElementSibling) { list.scrollTop = 0; return; }   // แถวแรก = ชิดบนสุด (รวมระยะขอบในกรอบ)
  const a = cssRect(list), b = cssRect(li);
  const top = a.top + list.clientTop, bottom = top + list.clientHeight;
  if (b.top < top) list.scrollTop -= top - b.top;
  else if (b.bottom > bottom) list.scrollTop += b.bottom - bottom;
}
/** ตารางในหน้า (แฟ้มข้อมูล รายการเอกสาร): เลื่อนแถวที่เลือก (tr.sel) ให้เห็นหลังกดลูกศรขึ้น/ลง — เรียกจากปุ่มลัดลูกศรเท่านั้น (เมาส์ชี้ไม่เลื่อนหน้าจอ) */
export function revealSelectedRow() {
  requestAnimationFrame(() => document.querySelector<HTMLElement>('.page tr.sel')?.scrollIntoView({ block: 'nearest' }));
}

export function useHotkeys(map: HotkeyMap, _deps: unknown[] = [], opts?: { base?: boolean; inFields?: string[] }) {
  const ref = useRef(map);
  ref.current = map;
  // base = ชั้นล่างสุด (ปุ่มลัดทั้งโปรแกรม) — หน้าจอที่กำหนดปุ่มเดียวกันเองได้ก่อน
  useEffect(() => pushHotkeyLayer({ map: ref, inFields: opts?.inFields }, opts?.base), []);
}

/**
 * คลิกที่ว่าง/ชื่อช่อง/คำอธิบาย ภายในป้ายช่อง (label) ที่ครอบรายการเลือก (select) ไม่เปิดรายการ — เปิดเฉพาะคลิกที่ตัวช่อง
 * (เจ้าของ 17/12/2569 "คลิกที่ว่างแล้ว List เปิดออก ทำให้พลาดเปลี่ยนค่า · ขอคลิกตรงช่องข้อมูลถึงมี List") · ช่องพิมพ์/ช่องติ๊ก ทำงานตามเดิม
 * ฟังที่ window ช่วงจับ ครอบทุกฟอร์ม (Field และ label ที่เขียนเอง)
 */
export function labelClickOpensSelect(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const lab = target.closest('label');
  if (!lab || !(lab.control instanceof HTMLSelectElement)) return false;
  // คลิกในตัวควบคุม/ลิงก์/ปุ่ม/หัวข้อพับได้ ภายในป้าย = ตั้งใจ — ไม่ยุ่ง
  const hit = target.closest('input, select, textarea, button, a, summary, [contenteditable], [role=button], label');
  return hit === lab;
}
if (typeof window !== 'undefined') {
  window.addEventListener('click', (e) => { if (labelClickOpensSelect(e.target)) e.preventDefault(); }, true);
}

export function Field({ label, hint, error, children, wide, req }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; wide?: boolean; req?: boolean }) {
  return (
    <label className={cx('field', wide && 'wide', error && 'has-err')}>
      <span className="lbl">{label}{req && <b className="req" aria-hidden="true">*</b>}{typeof hint === 'string' && !error && <span className="tip" title={hint} aria-hidden="true">ⓘ</span>}</span>
      {children}
      {/* คำอธิบายแบบข้อความ: หัวเอกสาร (head-grid) แสดงเป็น ⓘ ชี้เมาส์ดู ให้หัวเอกสารเตี้ย (เจ้าของ 18/11/2569) · มือถือ/ฟอร์มอื่นแสดงใต้ช่องตามเดิม */}
      {error ? <span className="err-msg">{error}</span> : hint ? <span className={cx('hint', typeof hint === 'string' && 'txt')}>{typeof hint === 'string' ? <FieldHint text={hint} /> : hint}</span> : null}
    </label>
  );
}

/**
 * ช่องรหัสผ่าน + ปุ่มรูปตา แสดง/ซ่อนรหัสที่พิมพ์ (เจ้าของ 20/11/2569 "ขอเพิ่มที่ปิด เปิดดูรหัสที่พิมพ์หน่อยจะได้รู้ว่าพิมพ์ถูกต้อง" · HANDOFF 155)
 * เริ่มต้นซ่อน · ปุ่มกดด้วยเมาส์/นิ้ว หรือ Tab ไปที่ปุ่มแล้ว Space/Enter · ไม่อยู่ในลำดับ Enter ไปช่องถัดไป (navKey ข้ามปุ่ม) · กดปุ่มแล้วเคอร์เซอร์อยู่ในช่องเดิม
 * capsHint = เตือน "Caps Lock เปิดอยู่" ใต้ช่อง (หน้าเข้าระบบ)
 */
export function PasswordInput({ capsHint, onKeyDown, onKeyUp, onBlur, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { capsHint?: boolean }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const tip = show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน';
  const capsOf = (e: RKE<HTMLInputElement>) => { if (capsHint) setCaps(!!e.getModifierState?.('CapsLock')); };
  return (
    <span className="pw-wrap">
      <span className="pw-box">
        <input {...p} type={show ? 'text' : 'password'} spellCheck={false} autoCapitalize="off" autoCorrect="off"
          onKeyDown={(e) => { capsOf(e); onKeyDown?.(e); }} onKeyUp={(e) => { capsOf(e); onKeyUp?.(e); }} onBlur={(e) => { setCaps(false); onBlur?.(e); }} />
        <button type="button" className="pw-eye" aria-label={tip} title={tip} aria-pressed={show} disabled={p.disabled}
          onMouseDown={(e) => e.preventDefault()} onClick={() => setShow((x) => !x)}>
          {show
            ? <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.4 10.4 0 0 1 12 5c5 0 9 4.5 10 7a12.6 12.6 0 0 1-3.2 4.3M6.6 6.6C4.4 8 2.8 10.1 2 12c1 2.5 5 7 10 7a9.8 9.8 0 0 0 5.4-1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            : <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}
        </button>
      </span>
      {capsHint && caps && <span className="pw-caps" role="status">Caps Lock เปิดอยู่ — ตัวอักษรที่พิมพ์เป็นตัวพิมพ์ใหญ่</span>}
    </span>
  );
}

export function useYearSystem(): YearSystem { return useSession().me?.company?.year_system ?? 'B'; }
export function DateText({ v }: { v: string | null | undefined }) { const ys = useYearSystem(); return <>{formatDate(v, ys)}</>; }
export const Money = ({ v, blankZero, paren }: { v: string | number | null | undefined; blankZero?: boolean; paren?: boolean }) => <span className="num">{v === null || v === undefined || v === '' ? '' : fmt(v, { blankZero, paren })}</span>;

/** ช่องวันที่ — พิมพ์ได้แบบ Express: 150369, 15/3/69, 15/03/2569 */
export function DateInput({ value, onChange, id, disabled, invalid, autoFocus }: { value: string | null | undefined; onChange: (iso: string) => void; id?: string; disabled?: boolean; invalid?: boolean; autoFocus?: boolean }) {
  const ys = useYearSystem();
  const { me } = useSession();
  const [txt, setTxt] = useState(formatDate(value, ys));
  useEffect(() => setTxt(formatDate(value, ys)), [value, ys]);
  const commit = () => {
    const iso = parseDateInput(txt, ys, value || me?.work_date || undefined);
    if (iso) { onChange(iso); setTxt(formatDate(iso, ys)); } else setTxt(formatDate(value, ys));
  };
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [open]);
  return (
    <span className="date-in" ref={box}>
      <input id={id} value={txt} disabled={disabled} autoFocus={autoFocus} aria-invalid={invalid || undefined} placeholder={ys === 'B' ? 'วว/ดด/ปปปป' : 'dd/mm/yyyy'} inputMode="numeric"
        // เข้าช่องวันที่ (หลังบันทึก+ใหม่ / Enter / Tab) → เลือกทั้งช่อง เคอร์เซอร์อยู่หน้าสุด คีย์ทับได้ทันทีไม่ต้องลบ (เจ้าของ 10/12/2569)
        onFocus={(e) => { const el = e.currentTarget; setTimeout(() => { if (document.activeElement === el) el.setSelectionRange(0, el.value.length, 'backward'); }, 0); }}
        onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); setOpen(true); } }} />
      <button type="button" className="cal-btn" tabIndex={-1} disabled={disabled} title="เลือกจากปฏิทิน (F4)" aria-label="เลือกจากปฏิทิน" onClick={() => setOpen((x) => !x)}>📅</button>
      <span className="cal" aria-hidden="true">{ys === 'B' ? 'พ.ศ.' : 'ค.ศ.'}</span>
      {open && <Calendar value={value || me?.work_date || null} ys={ys} onPick={(iso) => { onChange(iso); setTxt(formatDate(iso, ys)); setOpen(false); box.current?.querySelector('input')?.focus(); }} onClose={() => setOpen(false)} />}
    </span>
  );
}

const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const TH_DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const isoOf = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** ปฏิทินเลือกวันที่ (ปีตามระบบปีของบริษัท) — ลูกศรเลื่อนวัน PageUp/PageDown เลื่อนเดือน Enter เลือก Esc ปิด */
function Calendar({ value, ys, onPick, onClose }: { value: string | null; ys: YearSystem; onPick: (iso: string) => void; onClose: () => void }) {
  const today = new Date();
  const todayIso = isoOf(today.getFullYear(), today.getMonth(), today.getDate());
  const [cur, setCur] = useState(() => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : todayIso));
  const y = Number(cur.slice(0, 4)), m = Number(cur.slice(5, 7)) - 1;
  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  const move = (dd: number, mm = 0) => {
    const nd = mm ? new Date(y, m + mm, Math.min(Number(cur.slice(8, 10)), new Date(y, m + mm + 1, 0).getDate())) : new Date(y, m, Number(cur.slice(8, 10)) + dd);
    setCur(isoOf(nd.getFullYear(), nd.getMonth(), nd.getDate()));
  };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const key = (e: RKE<HTMLDivElement>) => {
    const k: Record<string, () => void> = { ArrowLeft: () => move(-1), ArrowRight: () => move(1), ArrowUp: () => move(-7), ArrowDown: () => move(7), PageUp: () => move(0, -1), PageDown: () => move(0, 1), Enter: () => onPick(cur), Escape: onClose };
    if (k[e.key]) { e.preventDefault(); e.stopPropagation(); k[e.key]!(); }
  };
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  return (
    <div className="calendar" role="dialog" aria-label="ปฏิทิน" tabIndex={-1} ref={ref} onKeyDown={key}>
      <div className="cal-head">
        <button type="button" onClick={() => move(0, -12)} title="ปีก่อน" aria-label="ปีก่อน">«</button>
        <button type="button" onClick={() => move(0, -1)} title="เดือนก่อน (PageUp)" aria-label="เดือนก่อน">‹</button>
        <b>{TH_MONTHS[m]} {ys === 'B' ? y + 543 : y}</b>
        <button type="button" onClick={() => move(0, 1)} title="เดือนถัดไป (PageDown)" aria-label="เดือนถัดไป">›</button>
        <button type="button" onClick={() => move(0, 12)} title="ปีถัดไป" aria-label="ปีถัดไป">»</button>
      </div>
      <div className="cal-grid">
        {TH_DAYS.map((x) => <span key={x} className="cal-dow">{x}</span>)}
        {cells.map((n, i) => n === null ? <span key={'b' + i} /> : (
          <button type="button" key={n} className={cx(isoOf(y, m, n) === cur && 'on', isoOf(y, m, n) === todayIso && 'today', isoOf(y, m, n) === value?.slice(0, 10) && 'sel')} onClick={() => onPick(isoOf(y, m, n))}>{n}</button>
        ))}
      </div>
      <div className="cal-foot"><button type="button" onClick={() => onPick(todayIso)}>วันนี้</button></div>
    </div>
  );
}

/** ช่องจำนวนเงิน — แสดงจุลภาคเมื่อไม่ได้แก้ไข, ค่าเป็นข้อความทศนิยม */
export function MoneyInput({ value, onChange, onNegative, disabled, invalid, className, ...rest }: { value: string | null | undefined; onChange: (v: string) => void; /** ออกจากช่องด้วยยอดติดลบ (คีย์ผิดฝั่ง → ย้ายไปอีกฝั่ง · เจ้าของ 04/12/2569) */ onNegative?: () => void; disabled?: boolean; invalid?: boolean; className?: string; [k: string]: unknown }) {
  const [focus, setFocus] = useState(false);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLInputElement>(null);
  // ค่าเปลี่ยนจากภายนอกขณะเคอร์เซอร์อยู่ในช่อง (เช่น เติมยอดให้ดุล / F2) — ไม่ใช่ค่าที่เพิ่งพิมพ์เอง → แสดงค่าใหม่และเลือกข้อความไว้ พิมพ์ทับได้
  // select() ของเบราว์เซอร์ดึงเคอร์เซอร์กลับมาที่ช่อง → เลือกข้อความเฉพาะเมื่อเคอร์เซอร์ยังอยู่ช่องนี้ (ไม่แย่งกับช่องที่ย้ายไป)
  useEffect(() => {
    if (!focus) return;
    const mine = draft.trim() ? parseInput(draft) : d(0);
    if (mine !== null && mine.eq(d(value || 0))) return;
    setDraft(value && !d(value).isZero() ? value : '');
    setTimeout(() => { if (document.activeElement === box.current) box.current?.select(); }, 0);
  }, [value]);   // eslint-disable-line react-hooks/exhaustive-deps
  const shown = focus ? draft : value ? fmt(value, { blankZero: true }) : '';
  return (
    <input {...rest} ref={box} className={cx('num', className)} inputMode="decimal" value={shown} disabled={disabled} aria-invalid={invalid || undefined}
      onFocus={(e) => { setFocus(true); setDraft(value && parseFloat(value) !== 0 ? value : ''); const el = e.target; setTimeout(() => { if (document.activeElement === el) el.select(); }, 0); (rest.onFocus as ((e: RFE<HTMLInputElement>) => void) | undefined)?.(e); }}
      onBlur={() => { setFocus(false); const v = parseInput(draft); onChange(v === null ? (value ?? '') : v.isZero() ? '' : v.toFixed(2)); if (v?.isNegative() && onNegative) onNegative(); }}
      onChange={(e) => {
        // ส่งค่าทันทีที่พิมพ์ (ไม่รอออกจากช่อง) — กด F9 ขณะอยู่ในช่องแล้วบันทึกค่าที่เพิ่งพิมพ์
        setDraft(e.target.value);
        const v = e.target.value.trim() ? parseInput(e.target.value) : null;
        if (!e.target.value.trim()) onChange(''); else if (v !== null) onChange(v.isZero() ? '' : v.toFixed(2));
      }} />
  );
}

/** แสดงตัวเลขมีเครื่องหมายคั่นหลักพัน (ข้อความทศนิยม ไม่ผ่าน number) — places = ทศนิยมอย่างน้อย */
export function groupNum(v: string | null | undefined, places = 0): string {
  const raw = (v ?? '').replace(/,/g, '').trim();
  if (!/^-?\d*\.?\d+$|^-?\d+\.?$/.test(raw)) return v ?? '';
  const x = d(raw);
  const s = x.toFixed(Math.max(places, Math.min(x.decimalPlaces(), 6)));
  const [i, f] = s.split('.');
  const neg = i!.startsWith('-');
  return (neg ? '-' : '') + i!.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}
/**
 * ช่องตัวเลข (จำนวน ราคา ต้นทุน): ขณะคีย์แสดงค่าดิบ ออกจากช่องแสดงคั่นหลักพัน (ข้อกำหนดเจ้าของ) · ส่งค่าทันทีที่พิมพ์
 * places = ทศนิยมที่แสดงอย่างน้อย (ราคา 2 · จำนวน 0) · neg = ติดลบได้
 */
export function NumInput({ value, onChange, places = 0, neg, className, ...rest }: { value: string | null | undefined; onChange: (v: string) => void; places?: number; neg?: boolean; className?: string; [k: string]: unknown }) {
  const [focus, setFocus] = useState(false);
  const raw = value ?? '';
  return (
    <input {...rest} className={cx('r', className)} inputMode="decimal" value={focus ? raw : groupNum(raw, places)}
      onFocus={(e) => { setFocus(true); const el = e.currentTarget; setTimeout(() => el.select(), 0); (rest.onFocus as ((e: RFE<HTMLInputElement>) => void) | undefined)?.(e); }}
      onBlur={(e) => { setFocus(false); (rest.onBlur as ((e: RFE<HTMLInputElement>) => void) | undefined)?.(e); }}
      onChange={(e) => onChange(e.target.value.replace(neg ? /[^\d.-]/g : /[^\d.]/g, ''))} />
  );
}

export function Tabs({ tabs, active, onChange, className }: { tabs: Array<{ key: string; label: string; badge?: number | string; color?: string; title?: string }>; active: string; onChange: (k: string) => void; className?: string }) {
  return (
    <div className={cx('tabs', className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={active === t.key} className={cx('tab', active === t.key && 'on', t.color && 'colored')} onClick={() => onChange(t.key)} title={t.title}
          style={t.color ? ({ ['--tab-c' as string]: t.color } as React.CSSProperties) : undefined}>
          {t.label}{t.badge ? <span className="badge">{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * แท็บย่อยตามหมวด (เจ้าของ 05/11 · 02/12 · 10/12/2569 "ถ้ามีข้อมูลยาวๆ ควรจะเพิ่ม Tab ขึ้นมาเพื่อจะได้สั้นลง และง่ายขึ้น ทุกๆ โปรแกรม" · docs/18 ข้อ 6)
 *  - หน้า/ฟอร์มที่มีหลายกลุ่ม (กรอบหัวข้อ) = กลุ่มละ 1 แท็บ · แท็บมีจำนวนรายการกำกับ (count)
 *  - แท็บที่มีช่องบังคับ (*) ว่าง หรือช่องผิด (aria-invalid) = จุดแดง · กดบันทึกแล้วเรียก revealTabProblem → พาไปแท็บนั้น
 *  - จำแท็บล่าสุดในเครื่อง (storageKey → localStorage `buddy.tab.<key>`) · มือถือแท็บเลื่อนข้างในแถบเดียว · ←/→ เลื่อนแท็บ
 *  - ลำดับและที่ของปุ่มแท็บคงที่ · เนื้อหาทุกแท็บอยู่ในหน้าเสมอ (แท็บที่ไม่ได้เลือกซ่อน) — ค่าที่กรอกไม่หาย บันทึก/F9 ทำงานได้จากทุกแท็บ
 */
export interface TabPanel { key: string; label: string; count?: number | null; title?: string; content: ReactNode }
const TAB_STORE = 'buddy.tab.';
const readTab = (k?: string) => { try { return k ? window.localStorage.getItem(TAB_STORE + k) : null; } catch { return null; } };
const writeTab = (k: string | undefined, v: string) => { try { if (k) window.localStorage.setItem(TAB_STORE + k, v); } catch { /* เครื่องไม่ให้เก็บ = ไม่จำ */ } };
const TAB_REVEAL = 'buddy-tab-reveal';
/** ช่องแรกในแผงนี้ที่ยังไม่ผ่าน: aria-invalid · ช่องบังคับ (ป้ายมี *) หรือ required ที่ว่าง — ไม่นับช่องเลือกแฟ้ม/ติ๊ก */
export function panelProblem(panel: Element): HTMLElement | null {
  const bad = panel.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (bad) return bad;
  const empty = (el: HTMLInputElement | null) => !!el && !el.disabled && !el.readOnly && !el.closest('fieldset:disabled') && !el.value.trim();
  for (const f of panel.querySelectorAll('label.field')) {
    if (!f.querySelector(':scope > .lbl .req')) continue;
    const el = f.querySelector<HTMLInputElement>('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), select, textarea');
    if (empty(el)) return el;
  }
  for (const el of panel.querySelectorAll<HTMLInputElement>('input[required]:not([type=file]):not([type=checkbox]), select[required], textarea[required]')) if (empty(el)) return el;
  return null;
}
/** เปิดแท็บที่มีช่องนี้อยู่ (เช่น ปุ่ม "ไปสำรองข้อมูลก่อน" ที่อยู่อีกแท็บ) */
export function revealInTab(el: Element | null | undefined) { el?.dispatchEvent(new CustomEvent(TAB_REVEAL, { bubbles: true })); }
/**
 * ก่อนบันทึก: มีช่องบังคับว่าง/ช่องผิดในแท็บใด → เปิดแท็บนั้น (แท็บที่เปิดอยู่ก่อน) โฟกัสช่อง เตือนติดช่อง แล้วคืน true (ไม่ต้องส่งข้อมูล)
 * scope = หน้าต่าง/หน้าที่มีแท็บ (ไม่ส่ง = ทั้งหน้าจอ)
 */
export function revealTabProblem(scope?: ParentNode | null): boolean {
  const panels = [...(scope ?? document).querySelectorAll<HTMLElement>('.tab-panels > [role=tabpanel]')].sort((a, b) => Number(a.hidden) - Number(b.hidden));
  for (const p of panels) {
    const el = panelProblem(p);
    if (!el) continue;
    revealInTab(p);
    setTimeout(() => {
      el.focus();
      const name = el.closest('label.field')?.querySelector(':scope > .lbl')?.firstChild?.textContent?.trim() || el.getAttribute('aria-label') || '';
      toast(el.getAttribute('aria-invalid') === 'true' && (el as HTMLInputElement).value?.trim() ?`แก้ "${name}" ก่อนบันทึก` : `ต้อง${el.matches('select') ? 'เลือก' : 'กรอก'} ${name ? `"${name}"` : 'ช่องนี้'} ก่อน — ช่องที่มี * ต้องมีข้อมูล`, 'warn', el);
    }, 40);
    return true;
  }
  return false;
}
/** dots={false} = หน้าที่ช่องเป็นของปุ่มทำงานแต่ละแท็บ (เช่น รหัสผ่านของแฟ้มสำรอง) ไม่ใช่ฟอร์มที่บันทึกรวม — ไม่แสดงจุดแดง */
export function TabPanels({ tabs, label, storageKey, active, onChange, className, dots = true }: { tabs: TabPanel[]; label: string; storageKey?: string; active?: string; onChange?: (k: string) => void; className?: string; dots?: boolean }) {
  const keys = tabs.map((t) => t.key);
  // แท็บที่จำไว้อาจยังไม่มีตอนข้อมูลกำลังโหลด — เก็บไว้ตามเดิม แล้วเลือกเมื่อแท็บนั้นปรากฏ
  const [own, setOwn] = useState(() => readTab(storageKey) ?? '');
  const cur = active && keys.includes(active) ? active : keys.includes(own) ? own : keys[0] ?? '';
  const choose = (k: string) => { setOwn(k); writeTab(storageKey, k); onChange?.(k); };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const root = useRef<HTMLDivElement>(null);
  const [bad, setBad] = useState<string[]>([]);
  const base = useRef(`tp${Math.random().toString(36).slice(2, 8)}`).current;
  // จุดแดง: ตรวจทุกแผงเมื่อค่าเปลี่ยน/หน้าจอเปลี่ยน · แท็บย่อยที่ซ้อนอยู่ข้างใน (ปุ่ม/แผงของแถบอื่น) ไม่นับซ้ำ
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let queued = 0;
    const scan = () => {
      queued = 0;
      const next = [...el.querySelectorAll<HTMLElement>(':scope > [role=tabpanel]')].filter((p) => panelProblem(p)).map((p) => p.dataset.tab!);
      setBad((b) => (b.join() === next.join() ? b : next));
    };
    const later = () => { if (!queued) queued = requestAnimationFrame(scan); };
    scan();
    el.addEventListener('input', later, true);
    el.addEventListener('change', later, true);
    const obs = new MutationObserver(later);
    obs.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-invalid', 'disabled', 'readonly', 'value'] });
    const reveal = (e: Event) => {
      // แผงของแถบนี้ที่มีช่องนั้นอยู่ (แท็บซ้อน: แถบนอกก็เปิดแผงที่ครอบไว้ด้วย)
      let p = e.target as HTMLElement | null;
      while (p && p.parentElement !== el) p = p.parentElement;
      if (p?.dataset.tab) chooseRef.current(p.dataset.tab);
    };
    el.addEventListener(TAB_REVEAL, reveal);
    return () => { el.removeEventListener('input', later, true); el.removeEventListener('change', later, true); el.removeEventListener(TAB_REVEAL, reveal); obs.disconnect(); if (queued) cancelAnimationFrame(queued); };
  }, [keys.join()]);
  const onKey = (e: RKE<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = keys.indexOf(cur);
    const n = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length]!;
    choose(n);
    root.current?.querySelector<HTMLButtonElement>(`:scope > .tabs > [data-tab-key="${CSS.escape(n)}"]`)?.focus();
  };
  return (
    <div className={cx('tab-panels', className)} ref={root}>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${base}-t-${t.key}`} aria-controls={`${base}-p-${t.key}`} aria-selected={t.key === cur} tabIndex={t.key === cur ? 0 : -1}
            className={cx('tab', t.key === cur && 'on')} data-tab-key={t.key} title={t.title} onClick={() => choose(t.key)} onKeyDown={onKey}>
            {t.label}{t.count != null && <span className="badge">{t.count.toLocaleString()}</span>}
            {dots && bad.includes(t.key) && <span className="tab-dot" role="img" aria-label="มีช่องที่ต้องแก้" title="มีช่องที่ต้องแก้">●</span>}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${base}-p-${t.key}`} aria-labelledby={`${base}-t-${t.key}`} data-tab={t.key} hidden={t.key !== cur} className="tab-panel">{t.content}</div>
      ))}
    </div>
  );
}

export function Pill({ tone, children }: { tone?: 'n' | 'm' | 'c' | 'd' | 'x'; children: ReactNode }) { return <span className={cx('pill', tone && 'st-' + tone)}>{children}</span>; }

/**
 * ข้อความผิดพลาด · help = ปุ่ม "วิธีแก้" เปิดแผงผู้ช่วยที่ ปัญหาที่พบบ่อยและวิธีแก้ (ผู้ช่วย Buddy · เจ้าของ 15/12/2569)
 * help: รหัสหัวข้อ หรือ true = หัวข้อของหน้าที่เปิดอยู่ — แสดงปุ่มเฉพาะเมื่อหัวข้อนั้นมีวิธีแก้
 */
export function ErrorBox({ error, help = true }: { error: unknown; help?: string | boolean }) {
  if (!error) return null;
  const e = error as ApiError;
  const issues = e.issues?.filter((i) => i.message !== e.message) ?? [];
  const topic = help === false ? null : help === true ? findHelp(window.location.pathname, window.location.search) : helpTopic(help);
  return (
    <div className="errbox" role="alert">
      <b>{e.message ?? String(error)}</b>
      {topic?.fixes?.length ? <button type="button" className="link errbox-help" onClick={() => window.dispatchEvent(new CustomEvent('buddy:help', { detail: { topic: topic.id, section: 'fixes' } }))} title="เปิดผู้ช่วยที่ ปัญหาที่พบบ่อยและวิธีแก้ (F1)">💡 วิธีแก้</button> : null}
      {issues.length > 0 && <ul>{issues.slice(0, 12).map((i, k) => <li key={k}>{i.message}</li>)}</ul>}
    </div>
  );
}

export function PageHead({ eyebrow, title, lead, actions }: { eyebrow?: string; title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{lead && <p className="lead">{typeof lead === 'string' ? <LeadText text={lead} /> : lead}</p>}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function KeyHints({ keys }: { keys: Array<[string, string]> }) {
  return <div className="keyhints" aria-label="ปุ่มลัด">{keys.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {viewTitle(t)}</span>)}</div>;
}

export function Empty({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><b>{title}</b>{text && <p>{text}</p>}{action}</div>;
}

/* ---------------------------------------------------------------- หน้าต่างค้นหา (Lookup) — คู่มือบทที่ 3 S-UI-04 */
export interface LookupCol<T> { key: keyof T & string; label: string; w?: number | string; num?: boolean; render?: (r: T) => ReactNode }
export function Lookup<T extends object>({ title, rows, cols, onPick, onClose, initial = '', onAdd, filter }: {
  title: string; rows: T[]; cols: LookupCol<T>[]; onPick: (r: T) => void; onClose: () => void; initial?: string; onAdd?: (text: string) => void; filter?: (r: T) => boolean;
}) {
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState(0);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = filter ? rows.filter(filter) : rows;
    const r = !s ? base : base.filter((x) => cols.some((c) => String((x as Record<string, unknown>)[c.key] ?? '').toLowerCase().includes(s)));
    // อันดับ (ข้อกำหนดเจ้าของ 01/11/2569 — พิมพ์ 1 ได้เลขที่ขึ้นต้นด้วย 1 ก่อน, 12 ได้ 12xx ก่อน): เลขที่/รหัสขึ้นต้นด้วยคำค้น → ชื่อขึ้นต้น → รหัสมีคำค้น → ชื่อมีคำค้น · ในกลุ่มเดียวกันคงลำดับเดิม (เรียงตามรหัส)
    if (!s) return r.slice(0, 300);
    const s0 = s.replace(/-/g, '');
    const rank = (x: T) => {
      const code = String((x as Record<string, unknown>)[cols[0]!.key] ?? '').toLowerCase();
      if (code.startsWith(s) || code.replace(/-/g, '').startsWith(s0)) return 0;
      if (cols.slice(1).some((c) => String((x as Record<string, unknown>)[c.key] ?? '').toLowerCase().startsWith(s))) return 1;
      return code.includes(s) ? 2 : 3;
    };
    return r.map((x, i) => ({ x, k: rank(x), i })).sort((a, b) => a.k - b.k || a.i - b.i).slice(0, 300).map((y) => y.x);
  }, [q, rows, cols, filter]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { body.current?.querySelector('tr.sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <Modal title={title} onClose={onClose} size="wide">
      <div className="lk-bar">
        <input autoFocus className="search" placeholder="พิมพ์รหัสหรือชื่อเพื่อค้นหา" value={q} data-noenter onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); if (list[sel]) onPick(list[sel]!); }
            else if (e.key === 'Insert' && onAdd) { e.preventDefault(); onAdd(q); }
          }} />
        {onAdd && <button className="primary" onClick={() => onAdd(q)} title="เพิ่มใหม่ (Insert)">+ เพิ่มใหม่ <kbd>Ins</kbd></button>}
      </div>
      <div className="table-wrap lk-table" ref={body}>
        <table className="grid">
          <thead><tr>{cols.map((c) => <th key={c.key} style={{ width: c.w }} className={c.num ? 'r' : ''}>{c.label}</th>)}</tr></thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i} className={cx('row-open', i === sel && 'sel')} onMouseEnter={() => setSel(i)} onClick={() => onPick(r)}>
                {cols.map((c) => <td key={c.key} className={c.num ? 'r num' : ''}>{c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? '')}</td>)}
              </tr>
            ))}
            {!list.length && <tr><td colSpan={cols.length} className="empty">ไม่พบ "{q}"{onAdd ? <> — กด <kbd>Ins</kbd> เพื่อเพิ่มใหม่จากหน้าต่างนี้</> : null}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="hint">↑ ↓ เลือก · Enter ใช้รายการนี้ {onAdd ? '· Insert เพิ่มใหม่ ' : ''}· Esc ปิด</p>
    </Modal>
  );
}

/* ---------------------------------------------------------------- ส่งออก CSV (เปิดด้วย Excel ได้ ภาษาไทยไม่เพี้ยน) */
export function downloadCsv(name: string, header: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: unknown) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = '﻿' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name.endsWith('.csv') ? name : name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const GROUP_TH: Record<string, string> = { '1': 'สินทรัพย์', '2': 'หนี้สิน', '3': 'ทุน', '4': 'รายได้', '5': 'ค่าใช้จ่าย' };

/* ===== ผู้ช่วย Buddy: คำอธิบาย ⓘ (เจ้าของ 15/12/2569 "คำอธิบายไม่ควรรกหน้าจอ") ===== */
/** ผู้ใช้คนนี้เปิดคำแนะนำ ⓘ ไว้หรือไม่ (ค่าเริ่มต้น = เปิด) */
export function useHintsOn() {
  const { me } = useSession();
  return normalizeUserStyle(me?.ui_style).hints !== 'off';
}

/**
 * ⓘ คำอธิบาย: ชี้ = ข้อความสั้น · คลิก/แตะ/Enter/Space = ข้อความเต็มใต้ช่อง · Esc ปิด
 * เป็น span (ไม่ใช่ปุ่ม) ให้ใช้ได้ใน fieldset ที่ปิดอยู่ (หน้าค่าเริ่มต้นก่อนกดแก้ไข) และไม่อยู่ในลำดับ Enter ไปช่องถัดไป
 */
export function InfoTip({ text, label = 'คำอธิบาย' }: { text: string; label?: string }) {
  const on = useHintsOn();
  const [open, setOpen] = useState(false);
  if (!on || !text) return null;
  const tip = text.length <= 120 ? text : `${splitHint(text, 117).short ?? text.slice(0, 117)} … (คลิกอ่านทั้งหมด)`;
  const key = (e: RKE) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setOpen((x) => !x); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  };
  return (
    <span className="info-tip">
      <span className="info-tip-btn" role="button" tabIndex={0} aria-expanded={open} aria-label={label} title={tip}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((x) => !x); }} onKeyDown={key}>ⓘ</span>
      {open && <span className="info-tip-pop" role="note">{text}</span>}
    </span>
  );
}

/** คำอธิบายใต้ช่อง: บรรทัดสั้นแสดงเลย ที่เหลือหลัง ⓘ (แปลก่อนแบ่ง ให้ภาษาอังกฤษแบ่งได้เหมือนกัน) */
export function HintLine({ text }: { text?: string | null }) {
  const on = useHintsOn();
  const h = splitHint(text ? trUi(text) : null);
  if (!h.short && !(h.more && on)) return null;
  return <div className="hint">{h.short}{h.more && <InfoTip text={h.more} />}</div>;
}

/** คำอธิบายใต้ช่อง (Field): สั้นพอแสดงเลย · ยาว = ส่วนแรก + ⓘ (ปิด ⓘ = เห็นส่วนแรกอย่างเดียว ไม่ได้ซ่อนข้อความสั้น) */
function FieldHint({ text }: { text: string }) {
  const on = useHintsOn();
  const t = trUi(text);
  const h = splitHint(t);
  // ไม่มีส่วนสั้นที่ตัดได้ (ไม่มี " · ") = แสดงทั้งหมดเหมือนเดิม ไม่ซ่อนข้อความที่ผู้ใช้ต้องอ่าน
  if (!h.more || !h.short) return <>{t}</>;
  return <>{h.short}{on && <InfoTip text={h.more} />}</>;
}
/** คำนำของหน้า (PageHead lead): ยาวเกิน ~2 บรรทัด = ประโยคแรก + ⓘ อ่านทั้งหมด (แผงผู้ช่วยมีคำอธิบายเต็ม) */
function LeadText({ text }: { text: string }) {
  const on = useHintsOn();
  const t = trUi(text);
  if (t.length <= 140) return <>{t}</>;
  const cut = t.search(/ — | · |\. |。/);
  const first = cut > 20 && cut <= 140 ? t.slice(0, cut) : null;
  if (!first) return <>{t}</>;
  return <>{first}{on && <InfoTip text={t} label="อ่านคำอธิบายทั้งหมด" />}</>;
}
