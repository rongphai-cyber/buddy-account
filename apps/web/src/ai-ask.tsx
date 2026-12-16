/**
 * ถามข้อมูลบริษัท — ใช้ร่วมกันในแผงผู้ช่วย (แท็บ ข้อมูลบริษัท) และหน้า ผู้ช่วยงานบัญชี (AI) /ai/desk
 * แบบ ข (เจ้าของ 15/12/2569) + ถามเจาะรายตัว (HANDOFF 336 · 16/12/2569 "เริ่มระยะ 1 และ 2"):
 * - AI ช่วยเข้าใจคำถามเท่านั้น — ตัวเลขคำนวณในโปรแกรมจากรายงานเดิม ด้วยสิทธิ์ของผู้ใช้
 * - ถามถึงลูกค้า/ผู้จำหน่าย/สินค้า → ป้าย "กำลังคุยเรื่อง" ถามต่อได้ (เช่น "แล้วกำไรล่ะ") · ✕ หรือ "เริ่มเรื่องใหม่" = ล้าง
 *   ส่งให้ AI แค่ว่ากำลังคุยเรื่อง "ลูกค้ารายหนึ่ง" — ไม่ส่งชื่อ/รหัส (โปรแกรมเก็บรหัสไว้เอง)
 * - พบหลายราย = ปุ่มให้เลือก · ค่า AI ของแต่ละคำตอบแสดงใต้คำตอบ
 * - คำถาม-คำตอบล่าสุดเก็บในแท็บเบราว์เซอร์นี้เท่านั้น (sessionStorage)
 */
import { useEffect, useRef, useState, type MouseEvent as RME } from 'react';
import { ASK_QUESTIONS, type AskFigure } from '@buddy/core';
import { api } from './api';
import { cx, DateText, Money } from './ui';

export type AskLink = { route: string; label: string };
type EntityType = 'customer' | 'supplier' | 'item';
export type AskEntity = { type: EntityType; id: string; code: string; name: string };
export type DataAnswer = {
  ok: boolean; id?: string; title?: string; kind?: 'range' | 'asof' | 'month' | 'any'; from?: string; to?: string; via?: 'pick' | 'ai' | 'words'; note?: string | null; message?: string; code?: string;
  figures: AskFigure[]; lists: Array<{ title: string; rows: AskFigure[] }>; links: AskLink[]; suggestions?: Array<{ id: string; title: string; example: string }>;
  periods?: Array<{ id: string; label: string; example: string }>;
  entity?: AskEntity; choices?: AskEntity[]; usage?: { cost_usd: string };
};
type DA = { q: string; r: DataAnswer };
type Saved = { items: DA[]; topic: AskEntity | null };
const MAX = 5;
const ENTITY_WORD: Record<EntityType, string> = { customer: 'ลูกค้า', supplier: 'ผู้จำหน่าย', item: 'สินค้า' };
/** ค่า AI โดยประมาณเป็นบาท (อัตราโดยประมาณ — ยอดจริงดูที่ ตั้งค่า › AI) */
const THB_PER_USD = 34;
export function aiCostText(usd: string | null | undefined, whole = false) {
  const n = Number(usd ?? 0);
  if (!(n > 0)) return null;
  const thb = n * THB_PER_USD;
  const v = thb < 0.01 ? '< 0.01' : thb.toFixed(2);
  return whole ? `ค่า AI ทั้งแฟ้ม ประมาณ ${v} บาท` : `ค่า AI ครั้งนี้ ประมาณ ${v} บาท`;
}
/** ปุ่มหมุนขณะทำงาน (docs/18: กดแล้วหมุน กดซ้ำไม่ได้) */
export function Spin({ on }: { on: boolean }) { return on ? <span className="spinner" aria-hidden /> : null; }

function FigValue({ f }: { f: AskFigure }) {
  if (f.value === null || f.value === '') return <span className="muted">—</span>;
  if (f.kind === 'money') return <Money v={f.value} />;
  if (f.kind === 'int') return <span className="num">{Number(f.value).toLocaleString('th-TH')}</span>;
  if (f.kind === 'pct') return <span className="num">{f.value}%</span>;
  return <span>{f.value}</span>;
}
function Figs({ rows, follow }: { rows: AskFigure[]; follow: (route: string) => (e: RME) => void }) {
  return <dl className="qa-figs">{rows.map((f, i) => <div key={i} className={cx(f.warn && 'warn')}>
    <dt>{f.link ? <a href={f.link} onClick={follow(f.link)}>{f.label}</a> : f.label}</dt>
    <dd>{f.kind === 'text' && f.value === null ? null : <FigValue f={f} />}</dd>
  </div>)}</dl>;
}
function AskPeriod({ r }: { r: DataAnswer }) {
  if (!r.from || !r.to) return null;
  if (r.kind === 'asof') return <span className="qa-period">ณ วันที่ <DateText v={r.to} /></span>;
  return <span className="qa-period"><DateText v={r.from} /> – <DateText v={r.to} /></span>;
}

const keyOf = (uid: string, place: string) => `buddy.ask.${place}.${uid}`;
function readSaved(uid: string, place: string): Saved {
  try {
    const s = JSON.parse(sessionStorage.getItem(keyOf(uid, place)) ?? 'null') as Saved | DA[] | null;
    if (Array.isArray(s)) return { items: s, topic: null };
    return s ?? { items: [], topic: null };
  } catch { return { items: [], topic: null }; }
}

/** wide = หน้าเต็ม (/ai/desk) ไม่จำกัดความสูงรายการ · place = ที่เก็บประวัติแยกตามที่ใช้ */
export function DataAsk({ uid, pending, done, follow, wide, place = 'panel' }: {
  uid: string; pending?: { text: string; id: string } | null; done?: () => void; follow: (route: string) => (e: RME) => void; wide?: boolean; place?: string;
}) {
  const [saved, setSaved] = useState<Saved>(() => readSaved(uid, place));
  const { items, topic } = saved;
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { try { sessionStorage.setItem(keyOf(uid, place), JSON.stringify({ items: items.slice(-MAX), topic })); } catch { /* ไม่มีที่เก็บ */ } }, [items, topic, uid, place]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [items.length, busy]);
  const send = async (text: string, o: { id?: string; from?: string; to?: string; pick?: AskEntity } = {}) => {
    const question = text.trim();
    if ((!o.id && question.length < 2) || busy) return;
    setBusy(true);
    const prev = [...items].reverse().find((x) => x.r.ok)?.q;
    const context = topic ? { [`${topic.type}_id`]: topic.id } : {};
    try {
      const r = await api.post<DataAnswer>('/api/v1/company-ask', {
        question, ...(o.id ? { question_id: o.id } : {}), ...(o.from && o.to ? { from: o.from, to: o.to } : {}),
        ...(o.pick ? { entity_type: o.pick.type, entity_id: o.pick.id } : {}), context, ...(prev && !o.id ? { prev } : {}),
      });
      setSaved((s) => ({ items: [...s.items, { q: question, r }].slice(-MAX), topic: r.entity ?? s.topic }));
      if (!o.id) setQ('');
    } catch (e) {
      setSaved((s) => ({ ...s, items: [...s.items, { q: question, r: { ok: false, message: (e as Error).message, figures: [], lists: [], links: [] } }].slice(-MAX) }));
    } finally { setBusy(false); input.current?.focus(); }
  };
  // คำถามที่ส่งมาจากแท็บวิธีใช้
  useEffect(() => { if (pending) { done?.(); void send(pending.text, { id: pending.id }); } }, [pending]);   // eslint-disable-line react-hooks/exhaustive-deps
  const chip = (x: { id: string; example: string }) => <button key={x.id} type="button" className="qa-chip" onClick={() => void send(x.example, { id: x.id })} disabled={busy}>{x.example}</button>;
  const examples = wide ? ASK_QUESTIONS : ASK_QUESTIONS.slice(0, 8);
  const clearTopic = () => setSaved((s) => ({ ...s, topic: null }));
  const fresh = () => { setSaved({ items: [], topic: null }); setQ(''); input.current?.focus(); };
  return (
    <div data-testid="ask-data" className={cx(wide && 'ask-wide')}>
      <div className="help-qa" ref={list} aria-live="polite">
        {!items.length && !busy && <div className="qa-start">
          <div className="muted small">ถามตัวเลขของบริษัทที่เปิดอยู่ เช่น</div>
          <div className="qa-chips">{examples.map(chip)}</div>
        </div>}
        {items.map((x, i) => <div key={i} className={cx('qa', !x.r.ok && 'off')}>
          <div className="qa-q">{x.q}</div>
          {x.r.ok ? <>
            <div className="qa-head"><b>{x.r.title}</b> <AskPeriod r={x.r} /></div>
            <Figs rows={x.r.figures} follow={follow} />
            {x.r.lists.map((l, j) => <div key={j} className="qa-list"><div className="qa-list-title">{l.title}</div><Figs rows={l.rows} follow={follow} /></div>)}
          </> : <div className="qa-a">{x.r.message}</div>}
          {!!x.r.choices?.length && <div className="qa-chips" data-testid="ask-choices">{x.r.choices.map((c) =>
            <button key={c.id} type="button" className="qa-chip" disabled={busy} onClick={() => void send(x.q, { id: x.r.id, from: x.r.from, to: x.r.to, pick: c })}>{c.code} {c.name}</button>)}</div>}
          {!!x.r.suggestions?.length && <div className="qa-chips">{x.r.suggestions.map(chip)}</div>}
          {!!x.r.note && <div className="qa-note muted small">{x.r.note}</div>}
          {!!x.r.periods?.length && <div className="qa-chips qa-periods"><span className="muted small">ดูช่วงอื่น:</span>{x.r.periods.map((p) =>
            <button key={p.label} type="button" className="qa-chip" onClick={() => void send(p.example, { id: p.id })} disabled={busy}>{p.label}</button>)}</div>}
          {x.r.links.length > 0 && <div className="qa-links">{x.r.links.map((l) => <a key={l.route} href={l.route} onClick={follow(l.route)}>{l.label} ›</a>)}</div>}
          {!!aiCostText(x.r.usage?.cost_usd) && <div className="qa-cost muted small">{aiCostText(x.r.usage?.cost_usd)}</div>}
        </div>)}
        {busy && <div className="qa busy">กำลังคำนวณจากรายงาน…</div>}
      </div>
      {(topic || items.length > 0) && <div className="qa-topic">
        {topic && <span className="qa-topic-chip" data-testid="ask-topic">กำลังคุยเรื่อง{ENTITY_WORD[topic.type]}: <b>{topic.code} {topic.name}</b>
          <button type="button" className="link" onClick={clearTopic} aria-label="เลิกคุยเรื่องนี้" title="เลิกคุยเรื่องนี้">✕</button></span>}
        <button type="button" className="link" onClick={fresh} disabled={busy} data-testid="ask-fresh">เริ่มเรื่องใหม่</button>
      </div>}
      <div className="help-ask-row">
        <input ref={input} value={q} maxLength={300} onChange={(e) => setQ(e.target.value)}
          placeholder={topic ? `ถามต่อเรื่อง ${topic.name} เช่น แล้วกำไรล่ะ` : 'ถามข้อมูลบริษัท เช่น ยอดขายให้ร้านสมใจ ปีนี้'}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); void send(q); } }} aria-label="คำถามข้อมูลบริษัท" data-testid="ask-data-input" />
        <button type="button" className="primary" onClick={() => void send(q)} disabled={busy || q.trim().length < 2}><Spin on={busy} />ถาม</button>
      </div>
      <div className="help-ask-note muted small">AI ช่วยเข้าใจคำถามเท่านั้น · ตัวเลขคำนวณในโปรแกรมตามสิทธิ์ของคุณ ไม่ส่งข้อมูลบัญชีให้ AI</div>
    </div>
  );
}
