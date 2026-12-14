/**
 * ผู้ช่วย Buddy ขั้น 1 (เจ้าของ 15/12/2569 "คำอธิบายไม่ควรรกหน้าจอ ... เหมือนมีผู้ช่วยคอยแนะนำได้ตลอดเวลา และไม่กวนผู้ใช้งาน")
 * - แผงผู้ช่วย: F1 หรือปุ่ม 💡 ผู้ช่วย บนแถบบน · จอคอม = แผงขวาไม่บังฟอร์ม (เนื้อหาหลักหดให้) · มือถือ = แผ่นล่าง · Esc ปิด
 *   เนื้อหาตามหน้าที่เปิด (packages/core/src/help) · หน้าที่ยังไม่มี = แผงทั่วไป (ชื่อหน้า ปุ่มลัดของหน้า เมนูในกลุ่มเดียวกัน)
 * - InfoTip ⓘ: ชี้ = คำอธิบายสั้น · คลิก/แตะ/Enter = ข้อความเต็ม · ปิด ⓘ ได้รายผู้ใช้ (ui_style.hints)
 * - ไม่เปิดเอง: จุดเล็ก ๆ บนปุ่มผู้ช่วยครั้งแรกที่เข้าหน้าที่มีคำแนะนำใหม่ (จำรายผู้ใช้ในเครื่อง) เท่านั้น
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as RKE, type MouseEvent as RME } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { findHelp, helpScreen, helpTopic, normalizeUserStyle, routeLabel, siblingRoutes, splitHint, type HelpTopic } from '@buddy/core';
import { api } from './api';
import { trUi } from './i18n';
import { useSession } from './session';
import { cx, toastError } from './ui';

type HelpState = { open: boolean; topic: string | null; path: string; section: 'fixes' | null; n: number };
let state: HelpState = { open: false, topic: null, path: '', section: null, n: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<HelpState>) => { state = { ...state, ...p, n: state.n + 1 }; subs.forEach((f) => f()); };
const useHelpState = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

/** เปิดแผงผู้ช่วย (topic = รหัสหัวข้อ เช่น ปุ่ม "วิธีแก้" · ไม่ส่ง = หัวข้อของหน้าที่เปิดอยู่) */
export function openHelp(topic?: string | null, section: 'fixes' | null = null) {
  set({ open: true, topic: topic ?? null, section, path: window.location.pathname });
}
// ปุ่ม "วิธีแก้" ในข้อความผิดพลาด (ui.tsx ส่งเหตุการณ์ — ไม่ import กันวนกัน)
// F1 = เปิด/ปิดผู้ช่วย ได้ทุกที่ (รวมในหน้าต่าง Modal ที่กันปุ่มลัดของหน้าข้างหลัง) · Esc ขณะแผงเปิด = ปิดแผงก่อนอย่างอื่น
// ฟังที่ window ช่วง capture และลงทะเบียนตอนโหลดโมดูล = ทำงานก่อนตัวจัดการปุ่มของหน้าต่าง/หน้าจอทั้งหมด
window.addEventListener('keydown', (e) => {
  const f1 = e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
  if (!f1 && !(e.key === 'Escape' && state.open)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (f1) toggleHelp(); else closeHelp();
}, true);
window.addEventListener('buddy:help', (e) => { const x = (e as CustomEvent<{ topic?: string; section?: 'fixes' }>).detail; openHelp(x?.topic ?? null, x?.section ?? null); });
export function closeHelp() { if (state.open) set({ open: false, topic: null, section: null }); }
export function toggleHelp() { if (state.open) closeHelp(); else openHelp(); }
export const useHelpOpen = () => useHelpState().open;

/** ผู้ใช้คนนี้เปิดคำแนะนำ ⓘ ไว้หรือไม่ (ค่าเริ่มต้น = เปิด) */
export function useHintsOn() {
  const { me } = useSession();
  return normalizeUserStyle(me?.ui_style).hints !== 'off';
}

// ---- หัวข้อที่เคยเห็น (จุดบนปุ่มผู้ช่วย แสดงครั้งเดียว) — รายผู้ใช้ในเครื่องนี้ ----
const seenKey = (uid: string) => `buddy.help.seen.${uid}`;
function readSeen(uid: string): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) ?? '{}') as Record<string, number>; } catch { return {}; }
}
function markSeen(uid: string, t: HelpTopic) {
  try { localStorage.setItem(seenKey(uid), JSON.stringify({ ...readSeen(uid), [t.id]: t.v })); } catch { /* เบราว์เซอร์ไม่ให้เก็บ = ไม่แสดงจุด */ }
}

/** ปุ่ม 💡 ผู้ช่วย บนแถบบน */
export function HelpButton() {
  const st = useHelpState();
  const loc = useLocation();
  const { me } = useSession();
  const topic = findHelp(loc.pathname, loc.search);
  const [dot, setDot] = useState<string | null>(null);
  const uid = me?.user.id;
  // ครั้งแรกที่เข้าหน้าที่มีคำแนะนำใหม่ = จุดเล็ก ๆ (ครั้งเดียว — จดว่าเห็นแล้วทันที ออกจากหน้าแล้วจุดหาย)
  useEffect(() => {
    if (!uid || !topic) { setDot(null); return; }
    if ((readSeen(uid)[topic.id] ?? 0) < topic.v) { markSeen(uid, topic); setDot(topic.id); } else setDot(null);
  }, [uid, topic?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (st.open) setDot(null); }, [st.open]);
  const isNew = !!dot && dot === topic?.id && !st.open;
  return (
    <button type="button" className={cx('help-btn', st.open && 'on')} aria-pressed={st.open} onClick={toggleHelp}
      title={isNew ? 'ผู้ช่วย — มีคำแนะนำของหน้านี้ (F1)' : 'ผู้ช่วย — หน้านี้ใช้ทำอะไร ใช้อย่างไร (F1)'}>
      💡<span className="lbl"> ผู้ช่วย</span>{isNew && <i className="help-dot" aria-label="มีคำแนะนำใหม่" />}
    </button>
  );
}

/** ปุ่มลัดของหน้าจอ — อ่านจากแถบปุ่มลัดของหน้าที่เปิดอยู่ (หน้าต่างที่เปิดอยู่ก่อน) */
function readPageKeys(): Array<[string, string]> {
  const bar = document.querySelector('.modal .keyhints') ?? document.querySelector('.page .keyhints');
  if (!bar) return [];
  return [...bar.querySelectorAll(':scope > span')].map((s) => {
    const k = s.querySelector('kbd')?.textContent?.trim() ?? '';
    return [k, (s.textContent ?? '').replace(k, '').trim()] as [string, string];
  }).filter(([k, t]) => k && t);
}
const GLOBAL_KEYS: Array<[string, string]> = [['F1', 'เปิด/ปิดผู้ช่วย'], ['Ctrl+K', 'ค้นหาเมนู'], ['Alt+H', 'หน้าแรก']];

/** แผงผู้ช่วย — วางครั้งเดียวใน Shell */
export function HelpPanel() {
  const st = useHelpState();
  return st.open ? <HelpPanelBody st={st} /> : null;
}

function HelpPanelBody({ st }: { st: HelpState }) {
  const loc = useLocation();
  const nav = useNavigate();
  const { me, refresh } = useSession();
  // หัวข้อที่สั่งเปิด (เช่น จากข้อความผิดพลาด) ใช้เฉพาะหน้าที่สั่ง · เปลี่ยนหน้า = หัวข้อของหน้าใหม่
  const pinned = st.topic && st.path === loc.pathname ? helpTopic(st.topic) : null;
  const topic = pinned ?? findHelp(loc.pathname, loc.search);
  const screen = helpScreen(loc.pathname, loc.search);
  const [pageKeys, setPageKeys] = useState<Array<[string, string]>>([]);
  useEffect(() => { const t = setTimeout(() => setPageKeys(readPageKeys()), 200); return () => clearTimeout(t); }, [loc.pathname, loc.search, st.n]);
  const head = useRef<HTMLHeadingElement>(null);
  // เปิดแผง = เคอร์เซอร์ที่หัวแผง (อ่านต่อด้วยแป้นพิมพ์ได้) · ปิด = กลับช่องเดิม
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    head.current?.focus();
    return () => { if (back?.isConnected) back.focus(); };
  }, []);
  useEffect(() => { if (st.section) document.getElementById(`help-${st.section}`)?.scrollIntoView({ block: 'start' }); }, [st.n, st.section]);
  const title = topic?.title ?? screen?.label ?? document.querySelector('.page h1')?.textContent ?? 'หน้านี้';
  const keys = topic?.keys ?? pageKeys;
  const related = (topic?.related ?? siblingRoutes(loc.pathname, loc.search)).map((r) => ({ r, label: routeLabel(r) })).filter((x): x is { r: string; label: string } => !!x.label);
  const saved = normalizeUserStyle(me?.ui_style).hints !== 'off';
  const [hintsOn, setHintsOn] = useState(saved);   // ติ๊กแล้วเปลี่ยนทันที บันทึกตามหลัง (ไม่ผ่าน = กลับค่าเดิม)
  useEffect(() => setHintsOn(saved), [saved]);
  const setHints = async (on: boolean) => {
    setHintsOn(on);
    try { await api.put('/api/v1/auth/ui-style', { ...normalizeUserStyle(me?.ui_style), hints: on ? 'on' : 'off' }); await refresh(); } catch (e) { setHintsOn(!on); toastError(e); }
  };
  const go = (r: string) => (e: RME) => { e.preventDefault(); nav(r); };
  return (
    <aside className="help-panel" aria-label="ผู้ช่วย" data-topic={topic?.id ?? ''}>
      <div className="help-head">
        <h2 ref={head} tabIndex={-1}><span aria-hidden="true">💡</span> ผู้ช่วย</h2>
        <button type="button" className="help-close" onClick={closeHelp} title="ปิด (Esc)" aria-label="ปิดผู้ช่วย">✕ <kbd>Esc</kbd></button>
      </div>
      <div className="help-body">
        <h3 className="help-title">{title}</h3>
        {topic ? <>
          <section><h4>หน้านี้ใช้ทำอะไร</h4><p>{topic.what}</p></section>
          {!!topic.steps?.length && <section><h4>ทำอย่างไร</h4><ol>{topic.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></section>}
          {!!topic.fields?.length && <section><h4>ช่องและการตั้งค่าที่สำคัญ</h4><dl className="help-dl">{topic.fields.map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.text}</dd></div>)}</dl></section>}
          {!!topic.fixes?.length && <section id="help-fixes"><h4>ปัญหาที่พบบ่อยและวิธีแก้</h4><dl className="help-dl">{topic.fixes.map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.text}</dd></div>)}</dl></section>}
        </> : <p className="muted">ยังไม่มีคำแนะนำละเอียดของหน้านี้ — ด้านล่างคือปุ่มลัดของหน้าและเมนูที่เกี่ยวข้อง</p>}
        <section><h4>ปุ่มลัดของหน้านี้</h4>
          <ul className="help-keys">{[...keys, ...GLOBAL_KEYS.filter(([k]) => !keys.some(([x]) => x === k))].map(([k, t]) => <li key={k + t}><kbd>{k}</kbd> {t}</li>)}</ul>
        </section>
        {related.length > 0 && <section><h4>เกี่ยวข้อง</h4><ul className="help-links">{related.map((x) => <li key={x.r}><a href={x.r} onClick={go(x.r)}>{x.label}</a></li>)}</ul></section>}
      </div>
      <label className="help-foot"><input type="checkbox" checked={hintsOn} onChange={(e) => void setHints(e.target.checked)} /> แสดงคำแนะนำ ⓘ ในหน้าจอ</label>
    </aside>
  );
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
