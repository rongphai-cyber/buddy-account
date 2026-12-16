/**
 * ผู้ช่วย Buddy ขั้น 1 (เจ้าของ 15/12/2569 "คำอธิบายไม่ควรรกหน้าจอ ... เหมือนมีผู้ช่วยคอยแนะนำได้ตลอดเวลา และไม่กวนผู้ใช้งาน")
 * - แผงผู้ช่วย: F1 หรือปุ่ม 💡 ผู้ช่วย บนแถบบน · จอคอม = แผงขวาไม่บังฟอร์ม (เนื้อหาหลักหดให้) · มือถือ = แผ่นล่าง · Esc ปิด
 *   เนื้อหาตามหน้าที่เปิด (packages/core/src/help) · หน้าที่ยังไม่มี = แผงทั่วไป (ชื่อหน้า ปุ่มลัดของหน้า เมนูในกลุ่มเดียวกัน)
 * - InfoTip ⓘ: ชี้ = คำอธิบายสั้น · คลิก/แตะ/Enter = ข้อความเต็ม · ปิด ⓘ ได้รายผู้ใช้ (ui_style.hints)
 * - ไม่เปิดเอง: จุดเล็ก ๆ บนปุ่มผู้ช่วยครั้งแรกที่เข้าหน้าที่มีคำแนะนำใหม่ (จำรายผู้ใช้ในเครื่อง) เท่านั้น
 */
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent as RME } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { askLooksHowTo, findHelp, helpAnswerLines, matchAskQuestions, helpScreen, helpTopic, normalizeUserStyle, routeLabel, siblingRoutes, type HelpTopic } from '@buddy/core';
import { api } from './api';
import { getLang } from './i18n';
import { useCan, useSession } from './session';
import { cx, toastError } from './ui';

type HelpState = { open: boolean; topic: string | null; path: string; section: 'fixes' | null; n: number; wide: boolean };
// HANDOFF 339 (เจ้าของ 16/12/2569 "กล่องเล็กอ่านยาก ขยายได้ไหม"): ⤢ ขยายแผง — จำไว้ในเบราว์เซอร์นี้
const WIDE_KEY = 'buddy.help.wide';
const readWide = () => { try { return localStorage.getItem(WIDE_KEY) === '1'; } catch { return false; } };
let state: HelpState = { open: false, topic: null, path: '', section: null, n: 0, wide: readWide() };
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
export const useHelpWide = () => { const s = useHelpState(); return s.open && s.wide; };
export function toggleHelpWide() { const wide = !state.wide; try { localStorage.setItem(WIDE_KEY, wide ? '1' : '0'); } catch { /* ไม่มีที่เก็บ */ } set({ wide }); }

/**
 * เปิดลิงก์จากแผงผู้ช่วย (เจ้าของ 15/12/2569 "มี Link ให้กด ก็ไม่ไปไหน"):
 * ลิงก์ไปหน้าที่เปิดอยู่แล้ว หรือจอแคบที่แผงบังหน้า = ปิดแผงให้เห็นหน้าที่เปิด · หน้าจอปลายทางรับลิงก์ซ้ำได้ (เช่น ศูนย์รายงานเลื่อนไปกลุ่ม/รายงานนั้น)
 */
function useFollow() {
  const nav = useNavigate();
  const loc = useLocation();
  return (route: string) => (e: RME) => {
    e.preventDefault();
    const same = route === loc.pathname + loc.search || route === loc.pathname;
    nav(route);
    if (same || window.matchMedia('(max-width: 760px)').matches) closeHelp();
  };
}


// ---- หัวข้อที่เคยเห็น (จุดบนปุ่มผู้ช่วย แสดงครั้งเดียว) — รายผู้ใช้ในเครื่องนี้ ----
const seenKey = (uid: string) => `buddy.help.seen.${uid}`;
function readSeen(uid: string): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) ?? '{}') as Record<string, number>; } catch { return {}; }
}
function markSeen(uid: string, t: HelpTopic) {
  try { localStorage.setItem(seenKey(uid), JSON.stringify({ ...readSeen(uid), [t.id]: t.v })); } catch { /* เบราว์เซอร์ไม่ให้เก็บ = ไม่แสดงจุด */ }
}

/** ปุ่ม 💡 วิธีใช้งาน บนแถบบน (เดิม "ผู้ช่วย" — เจ้าของ 16/12/2569 HANDOFF 338: แยกจากงาน AI ที่เสียเงินในกลุ่ม AI ช่วยงาน) */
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
      title={isNew ? 'วิธีใช้งาน — มีคำแนะนำของหน้านี้ (F1)' : 'วิธีใช้งาน — หน้านี้ใช้ทำอะไร ใช้อย่างไร (F1)'}>
      💡<span className="lbl"> วิธีใช้งาน</span>{isNew && <i className="help-dot" aria-label="มีคำแนะนำใหม่" />}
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
const GLOBAL_KEYS: Array<[string, string]> = [['F1', 'เปิด/ปิดวิธีใช้งาน'], ['Ctrl+K', 'ค้นหาเมนู'], ['Alt+H', 'หน้าแรก']];

/** แผงผู้ช่วย — วางครั้งเดียวใน Shell */
export function HelpPanel() {
  const st = useHelpState();
  return st.open ? <HelpPanelBody st={st} /> : null;
}

function HelpPanelBody({ st }: { st: HelpState }) {
  const loc = useLocation();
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
  const go = useFollow();
  return (
    <aside className="help-panel" aria-label="วิธีใช้งาน" data-topic={topic?.id ?? ''}>
      <div className="help-head">
        <h2 ref={head} tabIndex={-1}><span aria-hidden="true">💡</span> วิธีใช้งาน</h2>
        <span className="help-head-btns">
          <button type="button" className="help-wide-btn" onClick={toggleHelpWide} aria-pressed={st.wide} data-testid="help-wide"
            title={st.wide ? 'ย่อแผงกลับขนาดเดิม' : 'ขยายแผงให้อ่านคำตอบได้เต็ม ๆ'}>{st.wide ? '⤡ ย่อ' : '⤢ ขยาย'}</button>
          <button type="button" className="help-close" onClick={closeHelp} title="ปิด (Esc)" aria-label="ปิดวิธีใช้งาน">✕ <kbd>Esc</kbd></button>
        </span>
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
      <AskBox uid={me?.user.id ?? ''} />
      <label className="help-foot"><input type="checkbox" checked={hintsOn} onChange={(e) => void setHints(e.target.checked)} /> แสดงคำแนะนำ ⓘ ในหน้าจอ</label>
    </aside>
  );
}

/**
 * ถามผู้ช่วย (ขั้น 2 · เจ้าของ 15/12/2569): พิมพ์คำถาม Enter ส่ง · AI ตอบจากคำแนะนำของ Buddy เท่านั้น
 * ส่งเฉพาะคำถาม + หน้าที่เปิดอยู่ (เซิร์ฟเวอร์ลบตัวเลข/อีเมลก่อนส่ง) · คำถาม-คำตอบล่าสุดเก็บในแท็บนี้เท่านั้น (sessionStorage)
 * AI ยังไม่เปิด/ครบเพดาน = ข้อความเป็นมิตร + หัวข้อที่เกี่ยวข้อง (คำแนะนำด้านบนยังใช้ได้)
 */
type QA = { q: string; ok: boolean; a: string; found?: boolean; links: Array<{ route: string; label: string }> };
const QA_MAX = 5;
const qaKey = (uid: string) => `buddy.help.qa.${uid}`;
function readQa(uid: string): QA[] { try { return JSON.parse(sessionStorage.getItem(qaKey(uid)) ?? '[]') as QA[]; } catch { return []; } }

/**
 * HANDOFF 338 (เจ้าของ 16/12/2569): แผงวิธีใช้งานถามได้เฉพาะวิธีใช้โปรแกรม (WTS จ่ายค่า AI ส่วนนี้ ไม่คิดกิจการ)
 * ถามตัวเลขของบริษัทย้ายไปหน้า AI ช่วยงาน › ผู้ช่วยงานบัญชี (AI) — ที่นี่เหลือลิงก์ไปหน้านั้น (ถ้ามีสิทธิ์)
 */
function AskBox({ uid }: { uid: string }) {
  const canDesk = useCan('RP.AI')('read');
  const nav = useNavigate();
  const toDesk = (text?: string, id?: string) => {
    nav('/ai/desk', { state: text && id ? { ask: { text, id } } : null });
    if (window.matchMedia('(max-width: 760px)').matches) closeHelp();
  };
  return (
    <section className="help-ask" aria-label="ถามวิธีใช้งาน">
      <HelpAsk uid={uid} toData={canDesk ? toDesk : null} />
      {canDesk && <div className="help-ask-desk"><a href="/ai/desk" onClick={(e) => { e.preventDefault(); toDesk(); }} data-testid="help-to-desk">📊 ถามตัวเลขของบริษัท (ยอดขาย ลูกหนี้ สินค้า เอกสาร) › AI ช่วยงาน</a></div>}
    </section>
  );
}

function HelpAsk({ uid, toData }: { uid: string; toData: ((text: string, id: string) => void) | null }) {
  const loc = useLocation();
  const follow = useFollow();
  const [items, setItems] = useState<QA[]>(() => readQa(uid));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { try { sessionStorage.setItem(qaKey(uid), JSON.stringify(items.slice(-QA_MAX))); } catch { /* ไม่มีที่เก็บ */ } }, [items, uid]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [items.length, busy]);
  const send = async () => {
    const question = q.trim();
    if (question.length < 2 || busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ ok: boolean; answer?: string; found?: boolean; message?: string; links: QA['links'] }>('/api/v1/help/ask', { question, path: loc.pathname, search: loc.search, lang: getLang() });
      setItems((x) => [...x, { q: question, ok: r.ok, a: r.ok ? r.answer ?? '' : r.message ?? '', found: r.found, links: r.links ?? [] }].slice(-QA_MAX));
      setQ('');
    } catch (e) {
      setItems((x) => [...x, { q: question, ok: false, a: (e as Error).message, links: [] }].slice(-QA_MAX));
    } finally { setBusy(false); }
  };
  return (
    <div>
      {(items.length > 0 || busy) && <div className="help-qa" ref={list} aria-live="polite">
        {items.map((x, i) => <div key={i} className={cx('qa', !x.ok && 'off', x.ok && x.found === false && 'notfound')}>
          <div className="qa-q">{x.q}</div>
          <div className="qa-a">{x.ok ? helpAnswerLines(x.a) : x.a}</div>
          {x.links.length > 0 && <div className="qa-links">{x.links.map((l) => <a key={l.route} href={l.route} onClick={follow(l.route)}>{l.label} ›</a>)}</div>}
          {toData && <AskAsData q={x.q} toData={toData} />}
        </div>)}
        {busy && <div className="qa busy">กำลังหาคำตอบ…</div>}
      </div>}
      <div className="help-ask-row">
        <input value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="ถามวิธีใช้ เช่น ยกเลิกใบกำกับยังไง"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); void send(); } }} aria-label="คำถามวิธีใช้งาน" />
        <button type="button" className="primary" onClick={() => void send()} disabled={busy || q.trim().length < 2}>ถาม</button>
      </div>
      <div className="help-ask-note muted small">ตอบจากคำแนะนำของ Buddy · ไม่ส่งข้อมูลบัญชีของกิจการ · ไม่คิดค่า AI (WTS ดูแลให้)</div>
    </div>
  );
}

/** คำถามวิธีใช้ที่เป็นคำถามตัวเลข (เช่น ปีนี้มียอดขายเท่าไร) = ปุ่มไปถามที่หน้า ผู้ช่วยงานบัญชี (AI) — ถามตามรหัสคำถาม ไม่เรียก AI */
function AskAsData({ q, toData }: { q: string; toData: (text: string, id: string) => void }) {
  // ถามวิธีทำ (ยังไง / อย่างไร / วิธี …) = ไม่ใช่คำถามตัวเลข — ไม่แสดงปุ่ม (เจ้าของเห็น "ยกเลิกใบสำคัญยังไง" ได้ปุ่มค้นหาเอกสาร)
  const m = askLooksHowTo(q) ? undefined : matchAskQuestions(q, 1)[0];
  if (!m) return null;
  return <button type="button" className="qa-chip qa-todata" onClick={() => toData(q, m.question.id)} data-testid="ask-to-data">📊 ดูตัวเลขจริงที่ ผู้ช่วยงานบัญชี (AI): {m.question.title} ›</button>;
}

// ถามข้อมูลบริษัท (DataAsk) อยู่ใน ai-ask.tsx — ใช้ร่วมกับหน้า ผู้ช่วยงานบัญชี (AI) /ai/desk (HANDOFF 336)

// ⓘ คำอธิบาย (InfoTip / HintLine / useHintsOn) อยู่ใน ui.tsx — ใช้ได้ทุกช่อง (Field) โดยไม่วนกัน
export { HintLine, InfoTip, useHintsOn } from './ui';
