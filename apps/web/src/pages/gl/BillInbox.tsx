import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, d, formatDate, todayIso } from '@buddy/core';
import { api, type Book } from '../../api';
import { useCan } from '../../session';
import { Confirm, ErrorBox, KeyHints, Modal, Money, PageHead, Pill, toast, toastError, useHotkeys, useYearSystem } from '../../ui';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { monthLabel } from './BillSnap';

/**
 * กล่องบิล — หน้าฝ่ายบัญชี (เจ้าของ 13/12/2569 · ตกลงตามแบบ): โฟลเดอร์ เดือน × หมวด ของบิลที่ทุกคนถ่ายส่งจากมือถือ (/bills)
 * เลือกโฟลเดอร์ → 🤖 ให้ AI อ่านและลงบัญชี = เปิดหน้า AI อ่านบิล พร้อมบิลที่รอลงบัญชี + สมุด/บัญชีที่จ่ายตั้งต้นของหมวด
 * → นำเข้าใบสำคัญแล้ว บิลขึ้น "ลงแล้ว" และไฟล์ไปอยู่ในไฟล์แนบของใบสำคัญ · ไม่ใช้ / ย้ายหมวด / ย้ายเดือน ได้ทีละใบ · ตั้งหมวดที่ ⚙ หมวด
 */
type Cat = { id: string; code: string; name_th: string; name_en: string | null; icon: string | null; journal_book_id: string | null; credit_account_id: string | null; sort: number };
type Summary = { categories: Cat[]; counts: Array<{ category_id: string | null; status: 'W' | 'P' | 'X'; n: number; amount: string | null }>; pending: Array<{ m: string; n: number }> };
type Bill = { id: string; category_id: string | null; bill_month: string; amount: string | null; note: string | null; name: string; mime: string; bytes: number; created_at: string; created_by_name: string | null; status: 'W' | 'P' | 'X'; journal_id: string | null; voucher_no: string | null };
export type InboxHandoff = { inbox: Array<{ id: string; name: string; mime: string }>; book: string | null; credit: string | null };

const NONE = 'none';
const ST: Record<Bill['status'], [string, 'd' | 'n' | 'x']> = { W: ['รอลงบัญชี', 'd'], P: ['ลงแล้ว', 'n'], X: ['ไม่ใช้', 'x'] };

export function BillInboxPage() {
  const can = useCan('GL.JNL');
  const nav = useNavigate();
  const qc = useQueryClient();
  const ys = useYearSystem();
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(() => sessionStorage.getItem('buddy.bill-inbox.month') || thisMonth);
  useEffect(() => { sessionStorage.setItem('buddy.bill-inbox.month', month); }, [month]);
  const sum = useQuery({ queryKey: ['bill-summary', month], queryFn: () => api.get<Summary>('/api/v1/bill-inbox/summary', { month }) });
  const books = useQuery({ queryKey: ['books'], queryFn: () => api.get<Book[]>('/api/v1/gl/books') });
  const accts = useAccounts();
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<'W' | 'P' | 'X' | ''>('W');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [catsOpen, setCatsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const bills = useQuery({ queryKey: ['bill-list', month, open, tab], enabled: !!open, queryFn: () => api.get<{ rows: Bill[] }>('/api/v1/bill-inbox', { month, category_id: open, status: tab || undefined }) });

  const cats = sum.data?.categories ?? [];
  const count = (c: string | null, s: Bill['status']) => sum.data?.counts.find((x) => x.category_id === c && x.status === s)?.n ?? 0;
  const amt = (c: string | null) => sum.data?.counts.find((x) => x.category_id === c && x.status === 'W')?.amount ?? null;
  const folders = useMemo(() => {
    const f: Array<{ key: string; id: string | null; label: string; icon: string | null; cat: Cat | null }> = cats.map((c) => ({ key: c.id, id: c.id, label: c.name_th, icon: c.icon, cat: c }));
    if (sum.data?.counts.some((x) => x.category_id === null)) f.push({ key: NONE, id: null, label: 'ยังไม่จัดหมวด', icon: '🗂', cat: null });
    // หมวดที่ลบแล้วแต่ยังมีบิล
    for (const x of sum.data?.counts ?? []) if (x.category_id && !cats.some((c) => c.id === x.category_id) && !f.some((y) => y.id === x.category_id)) f.push({ key: x.category_id, id: x.category_id, label: 'หมวดที่ลบแล้ว', icon: '🗂', cat: null });
    return f;
  }, [sum.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = folders.filter((f) => sel.has(f.key)).reduce((n, f) => n + count(f.id, 'W'), 0);
  const allWaiting = folders.reduce((n, f) => n + count(f.id, 'W'), 0);
  useEffect(() => { setSel(new Set()); setOpen(null); }, [month]);
  const bookName = (id: string | null) => { const b = books.data?.find((x) => x.id === id); return b ? `${b.prefix?.trim() || b.code} ${b.name_th}` : ''; };
  const accName = (id: string | null) => { const a = accts.data?.find((x) => x.id === id); return a ? `${a.account_no} ${a.name_th}` : ''; };

  /** 🤖 เปิดหน้า AI อ่านบิลพร้อมบิลที่รอลงบัญชีของโฟลเดอร์ที่เลือก (สมุด/บัญชีที่จ่าย = ของหมวดแรกที่ตั้งไว้) */
  const toAi = async () => {
    const keys = folders.filter((f) => sel.has(f.key) && count(f.id, 'W') > 0);
    if (!keys.length || busy) return;
    setBusy(true);
    try {
      const lists = await Promise.all(keys.map((f) => api.get<{ rows: Bill[] }>('/api/v1/bill-inbox', { month, category_id: f.id ?? NONE, status: 'W' })));
      const inbox = lists.flatMap((l) => l.rows).map((b) => ({ id: b.id, name: b.name, mime: b.mime }));
      const first = keys.map((f) => f.cat).find((c) => c?.journal_book_id || c?.credit_account_id);
      const books2 = new Set(keys.map((f) => f.cat?.journal_book_id ?? null)), credits = new Set(keys.map((f) => f.cat?.credit_account_id ?? null));
      if (books2.size > 1 || credits.size > 1) toast('โฟลเดอร์ที่เลือกตั้งสมุด/บัญชีที่จ่ายต่างกัน — ใช้ของหมวดแรก เปลี่ยนได้ที่หน้า AI อ่านบิล (หรือเลือกทีละโฟลเดอร์)', 'bad');
      const state: InboxHandoff = { inbox, book: first?.journal_book_id ?? null, credit: first?.credit_account_id ?? null };
      nav('/gl/journals/ai-read', { state });
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const setStatus = async (b: Bill, status: 'W' | 'X') => {
    try { await api.put(`/api/v1/bill-inbox/${b.id}`, { status }); await refresh(); toast(status === 'X' ? `${b.name} → ไม่ใช้` : `${b.name} → รอลงบัญชี`); } catch (e) { toastError(e); }
  };
  const move = async (b: Bill, p: { category_id?: string | null; month?: string }) => {
    try { await api.put(`/api/v1/bill-inbox/${b.id}`, p); await refresh(); toast(`ย้าย ${b.name} แล้ว`); } catch (e) { toastError(e); }
  };
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['bill-summary'] }), qc.invalidateQueries({ queryKey: ['bill-list'] })]);
  useHotkeys({ F9: can('add') && waiting ? () => void toAi() : undefined, F5: () => void refresh(), Escape: catsOpen ? undefined : open ? () => setOpen(null) : () => nav('/gl/journals') }, [waiting, open, catsOpen, sel, month]);

  const toggle = (k: string) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const withW = folders.filter((f) => count(f.id, 'W') > 0);
  const openF = folders.find((f) => f.key === open);
  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › ลงประจำวัน › กล่องบิล" title="📥 กล่องบิล"
        lead={<>ทุกคนในบริษัทถ่ายบิลจากมือถือส่งเข้ากล่องได้ที่ <b>{window.location.host}/bills</b> (หรือปุ่ม 📷 ถ่ายบิล ที่หน้าเปิดโปรแกรม) · บิลแยกโฟลเดอร์ตาม<b>เดือน × หมวด</b> ·
          เลือกโฟลเดอร์แล้วกด <b>🤖 ให้ AI อ่านและลงบัญชี</b> → ตรวจบนจอ → นำเข้าสมุดรายวัน · บิลที่ลงแล้วไปอยู่ในไฟล์แนบของใบสำคัญ</>}
        actions={<>
          {can('add') && <button className="primary" disabled={!waiting || busy} onClick={() => void toAi()} title={waiting ? undefined : 'ติ๊กโฟลเดอร์ที่มีบิลรอลงบัญชีก่อน'}>🤖 ให้ AI อ่านและลงบัญชี{waiting ? ` (${waiting} ใบ)` : ''} <kbd>F9</kbd></button>}
          {can('add') && <button onClick={() => setCatsOpen(true)}>⚙ หมวด</button>}
          <button onClick={() => nav('/bills')}>📷 ถ่ายบิล</button>
          <button onClick={() => nav('/gl/journals')}>รายการ <kbd>Esc</kbd></button>
        </>} />
      <div className="bill-inbox-bar">
        <button type="button" onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))} aria-label="เดือนก่อน">◀</button>
        <b className="bill-inbox-month">{monthLabel(month, ys)}</b>
        <button type="button" onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))} aria-label="เดือนถัดไป">▶</button>
        {month !== thisMonth && <button type="button" onClick={() => setMonth(thisMonth)}>เดือนนี้</button>}
        <button type="button" onClick={() => void refresh()} title="ดึงบิลใหม่ (F5)">↻ <kbd>F5</kbd></button>
        {!!sum.data?.pending.filter((p) => p.m !== month).length && <span className="bill-inbox-pending">ค้างลงบัญชี:
          {sum.data.pending.filter((p) => p.m !== month).map((p) => <button key={p.m} type="button" className="chip" onClick={() => setMonth(p.m)}>{monthLabel(p.m, ys)} ({p.n})</button>)}</span>}
      </div>
      <ErrorBox error={sum.error} />
      <div className="table-wrap">
        <table className="grid bill-inbox">
          <thead><tr>
            <th style={{ width: 40 }}><input type="checkbox" aria-label="เลือกทุกโฟลเดอร์ที่มีบิลรอลงบัญชี" disabled={!withW.length} checked={!!withW.length && withW.every((f) => sel.has(f.key))}
              onChange={(e) => setSel(e.target.checked ? new Set(withW.map((f) => f.key)) : new Set())} /></th>
            <th>โฟลเดอร์ (หมวด)</th><th className="r" style={{ width: 110 }}>รอลงบัญชี</th><th className="r" style={{ width: 90 }}>ลงแล้ว</th><th className="r" style={{ width: 80 }}>ไม่ใช้</th>
            <th className="r" style={{ width: 130 }} title="ยอดที่ผู้ถ่ายใส่ไว้ (ไม่บังคับ) ของบิลที่รอลงบัญชี">ยอดที่ผู้ถ่ายใส่</th><th>สมุด · บัญชีที่จ่าย (ตั้งต้น)</th>
          </tr></thead>
          <tbody>
            {sum.isLoading ? <tr><td colSpan={7} className="muted">กำลังโหลด…</td></tr> : !folders.length ? <tr><td colSpan={7} className="muted">ยังไม่มีหมวด — กด ⚙ หมวด เพื่อเพิ่ม</td></tr> :
              folders.map((f) => { const w = count(f.id, 'W'); return <tr key={f.key} className={`row-open${open === f.key ? ' sel' : ''}`} onClick={() => { setOpen(open === f.key ? null : f.key); setTab(w ? 'W' : ''); }}>
                <td onClick={(e) => e.stopPropagation()}><input type="checkbox" disabled={!w} checked={sel.has(f.key)} onChange={() => toggle(f.key)} aria-label={`เลือกโฟลเดอร์ ${f.label}`} /></td>
                <td className="bill-folder">📁 {f.icon && <span aria-hidden="true">{f.icon} </span>}<b>{f.label}</b></td>
                <td className="r">{w ? <b className="warn-text">{w}</b> : <span className="muted">0</span>}</td>
                <td className="r">{count(f.id, 'P')}</td><td className="r">{count(f.id, 'X')}</td>
                <td className="r">{amt(f.id) ? <Money v={d(amt(f.id)!).toFixed(2)} /> : ''}</td>
                <td className="small muted">{[bookName(f.cat?.journal_book_id ?? null), accName(f.cat?.credit_account_id ?? null)].filter(Boolean).join(' · ') || (f.cat ? 'ยังไม่ตั้ง (เลือกที่หน้า AI อ่านบิล)' : '')}</td>
              </tr>; })}
          </tbody>
          {allWaiting > 0 && <tfoot><tr><td /><td>รวม</td><td className="r"><b>{allWaiting}</b></td><td colSpan={4} /></tr></tfoot>}
        </table>
      </div>
      {openF && <div className="card bill-inbox-open">
        <div className="bill-inbox-open-head">
          <b>📂 {openF.icon ? `${openF.icon} ` : ''}{openF.label} · {monthLabel(month, ys)}</b>
          <div className="seg" role="tablist">{(['W', 'P', 'X', ''] as const).map((t) => <button key={t || 'all'} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : undefined} onClick={() => setTab(t)}>{t ? ST[t][0] : 'ทั้งหมด'}</button>)}</div>
          <button type="button" onClick={() => setOpen(null)}>ปิดโฟลเดอร์</button>
        </div>
        {bills.isLoading ? <p className="muted">กำลังโหลด…</p> : bills.error ? <ErrorBox error={bills.error} /> : !bills.data?.rows.length ? <p className="muted">ไม่มีบิลในแท็บนี้</p> :
          <div className="bill-cards">{bills.data.rows.map((b) => <div key={b.id} className={`bill-card st-${b.status}`}>
            <a className="bill-card-img" href={`/api/v1/bill-inbox/${b.id}/file`} target="_blank" rel="noreferrer" title="เปิดดูบิล">
              {b.mime.startsWith('image/') ? <img src={`/api/v1/bill-inbox/${b.id}/file`} alt={b.name} loading="lazy" /> : <span>📄 PDF</span>}</a>
            <div className="bill-card-body">
              <div><Pill tone={ST[b.status][1]}>{ST[b.status][0]}</Pill>{b.voucher_no && <> <button type="button" className="link-btn" onClick={() => nav(`/gl/journals/${b.journal_id}`)}>{b.voucher_no}</button></>}
                {b.amount && <b className="num"> <Money v={d(b.amount).toFixed(2)} /></b>}</div>
              <div className="small" title={b.name}>{b.name}</div>
              <div className="small muted">{b.created_by_name ?? ''} · {formatDate(b.created_at.slice(0, 10), ys)} {new Date(b.created_at).toTimeString().slice(0, 5)}</div>
              {b.note && <div className="small">📝 {b.note}</div>}
              {can('add') && b.status !== 'P' && <div className="bill-card-act">
                {b.status === 'W' ? <button type="button" onClick={() => void setStatus(b, 'X')} title="บิลนี้ไม่ต้องลงบัญชี (ซ้ำ ส่วนตัว ฯลฯ)">ไม่ใช้</button> : <button type="button" onClick={() => void setStatus(b, 'W')}>กลับมารอลงบัญชี</button>}
                <select value="" aria-label={`ย้ายหมวด ${b.name}`} onChange={(e) => { if (e.target.value) void move(b, { category_id: e.target.value === NONE ? null : e.target.value }); }}>
                  <option value="">ย้ายหมวด…</option>{cats.filter((c) => c.id !== b.category_id).map((c) => <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{c.name_th}</option>)}
                </select>
                <select value="" aria-label={`ย้ายเดือน ${b.name}`} onChange={(e) => { if (e.target.value) void move(b, { month: e.target.value }); }}>
                  <option value="">ย้ายเดือน…</option>{[-2, -1, 1].map((k) => addMonths(`${month}-01`, k).slice(0, 7)).map((m) => <option key={m} value={m}>{monthLabel(m, ys)}</option>)}
                </select>
              </div>}
            </div>
          </div>)}</div>}
      </div>}
      <KeyHints keys={[['F9', 'ให้ AI อ่านและลงบัญชี'], ['F5', 'ดึงบิลใหม่'], ['Esc', open ? 'ปิดโฟลเดอร์' : 'กลับรายการ']]} />
      {catsOpen && <CategoriesDialog cats={cats} books={books.data ?? []} onClose={() => setCatsOpen(false)} onChanged={refresh} />}
    </div>
  );
}

/** ⚙ หมวดของกล่องบิล: ชื่อ ไอคอน สมุดรายวัน บัญชีที่จ่าย (ตั้งต้นเมื่อให้ AI ลงบัญชี) · เพิ่ม · ลบ (ไม่มีบิลรอลงบัญชี) */
function CategoriesDialog({ cats, books, onClose, onChanged }: { cats: Cat[]; books: Book[]; onClose: () => void; onChanged: () => Promise<unknown> }) {
  type F = { id: string | null; name_th: string; icon: string; journal_book_id: string | null; credit_account_id: string | null };
  const blank: F = { id: null, name_th: '', icon: '', journal_book_id: null, credit_account_id: null };
  const [f, setF] = useState<F>(blank);
  const [del, setDel] = useState<Cat | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const save = async () => {
    if (!f.name_th.trim()) { toast('ใส่ชื่อหมวดก่อน', 'bad'); (document.querySelector('#bill-cat-name') as HTMLInputElement | null)?.focus(); return; }
    setErr(null);
    try {
      const body = { name_th: f.name_th, icon: f.icon || null, journal_book_id: f.journal_book_id, credit_account_id: f.credit_account_id };
      if (f.id) await api.put(`/api/v1/bill-inbox/categories/${f.id}`, { ...body, code: cats.find((c) => c.id === f.id)?.code });
      else await api.post('/api/v1/bill-inbox/categories', body);
      toast(f.id ? `แก้หมวด ${f.name_th} แล้ว` : `เพิ่มหมวด ${f.name_th} แล้ว`);
      setF(blank); await onChanged();
    } catch (e) { setErr(e); }
  };
  const remove = async (c: Cat) => {
    try { await api.del(`/api/v1/bill-inbox/categories/${c.id}`); toast(`ลบหมวด ${c.name_th} แล้ว`); if (f.id === c.id) setF(blank); await onChanged(); } catch (e) { setErr(e); }
  };
  return <Modal title="⚙ หมวดของกล่องบิล" size="wide" onClose={onClose} footer={<button onClick={onClose}>ปิด <kbd>Esc</kbd></button>}>
    <p className="hint">หมวด = โฟลเดอร์ที่ผู้ถ่ายเลือกในมือถือ · สมุดรายวันและบัญชีที่จ่ายของหมวด ใช้เป็นค่าตั้งต้นเมื่อให้ AI อ่านบิลของโฟลเดอร์นั้น (เปลี่ยนได้ทุกครั้ง)</p>
    <ErrorBox error={err} />
    <div className="bill-cat-form" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLElement).id === 'bill-cat-name') { e.preventDefault(); void save(); } }}>
      <label>ไอคอน<input value={f.icon} maxLength={4} onChange={(e) => setF({ ...f, icon: e.target.value })} aria-label="ไอคอน" placeholder="⛽" style={{ width: 64 }} /></label>
      <label>ชื่อหมวด *<input id="bill-cat-name" value={f.name_th} maxLength={100} onChange={(e) => setF({ ...f, name_th: e.target.value })} aria-label="ชื่อหมวด" placeholder="เช่น ค่าซ่อมรถ" /></label>
      <label>สมุดรายวัน<select value={f.journal_book_id ?? ''} onChange={(e) => setF({ ...f, journal_book_id: e.target.value || null })} aria-label="สมุดรายวันของหมวด">
        <option value="">— เลือกที่หน้า AI —</option>{books.map((b) => <option key={b.id} value={b.id}>{b.prefix?.trim() || b.code} {b.name_th}</option>)}
      </select></label>
      <label className="bill-cat-acc">บัญชีที่จ่าย (เครดิต)<AccountCell value={f.credit_account_id} onChange={(a) => setF({ ...f, credit_account_id: a?.id ?? null })} aria-label="บัญชีที่จ่ายของหมวด" /></label>
      <button className="primary" onClick={() => void save()}>{f.id ? 'บันทึกหมวด' : '+ เพิ่มหมวด'}</button>
      {f.id && <button onClick={() => setF(blank)}>ยกเลิกแก้</button>}
    </div>
    <div className="table-wrap"><table className="grid">
      <thead><tr><th style={{ width: 70 }}>รหัส</th><th>หมวด</th><th>สมุดรายวัน</th><th>บัญชีที่จ่าย</th><th style={{ width: 60 }} /></tr></thead>
      <tbody>{cats.map((c) => <tr key={c.id} className={`row-open${f.id === c.id ? ' sel' : ''}`} onClick={() => setF({ id: c.id, name_th: c.name_th, icon: c.icon ?? '', journal_book_id: c.journal_book_id, credit_account_id: c.credit_account_id })}>
        <td className="mono">{c.code}</td><td>{c.icon ? `${c.icon} ` : ''}{c.name_th}</td>
        <td className="small">{(() => { const b = books.find((x) => x.id === c.journal_book_id); return b ? `${b.prefix?.trim() || b.code} ${b.name_th}` : <span className="muted">—</span>; })()}</td>
        <td className="small"><CreditName id={c.credit_account_id} /></td>
        <td onClick={(e) => e.stopPropagation()}><button type="button" className="icon-btn" onClick={() => setDel(c)} aria-label={`ลบหมวด ${c.name_th}`} title="ลบหมวด (ต้องไม่มีบิลรอลงบัญชี)">🗑</button></td>
      </tr>)}</tbody>
    </table></div>
    {del && <Confirm title="ลบหมวด?" text={<>ลบหมวด <b>{del.name_th}</b> — บิลเดิมในหมวดนี้ยังอยู่ (แสดงเป็น "หมวดที่ลบแล้ว")</>} okText="ลบ" danger onOk={() => { const c = del; setDel(null); void remove(c); }} onClose={() => setDel(null)} />}
  </Modal>;
}
function CreditName({ id }: { id: string | null }) {
  const accts = useAccounts();
  const a = accts.data?.find((x) => x.id === id);
  return a ? <><span className="mono">{a.account_no}</span> {a.name_th}</> : <span className="muted">—</span>;
}
