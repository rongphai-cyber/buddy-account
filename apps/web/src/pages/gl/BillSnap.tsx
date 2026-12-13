import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, formatDate, MONTH_TH_SHORT, todayIso, type YearSystem } from '@buddy/core';
import { api } from '../../api';
import { useSession } from '../../session';
import { Confirm, ErrorBox, toast, toastError, useHotkeys, useYearSystem } from '../../ui';
import { PasskeyOffer } from '../../components/Passkey';
import { base64Of, shrinkImage, sizeText } from '../../components/Attachments';

/**
 * กล่องบิล — หน้ามือถือ (เจ้าของ 13/12/2569 "ขอดูวิธีการถ่ายรูปจากมือถือ เพื่อถ่ายบิล ใบเสร็จต่างๆ แทนระบบสแกน โดยใครก็ได้ที่ login
 * เพื่อถ่ายไว้ก่อนสะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชี โดย Ai" · ตกลงตามแบบ 13/12/2569)
 * ปุ่มใหญ่ "ถ่ายบิล" เปิดกล้องหลัง → เลือกหมวด (จำหมวดล่าสุด) · เดือน = เดือนที่ถ่าย · ยอดเงิน/หมายเหตุไม่บังคับ → ส่งเข้ากล่อง แล้วถ่ายใบต่อไป
 * รูปย่อในมือถือก่อนส่ง (ด้านยาว ≤ 2000 px) · ไม่เรียก AI ตอนส่ง · ทุกคนที่เข้าระบบใช้ได้ (ไม่ต้องมีสิทธิ์เมนู) · เห็น/ลบเฉพาะบิลของตัวเอง
 * ฝ่ายบัญชีเปิดโฟลเดอร์ เดือน × หมวด ที่ บัญชี › ลงประจำวัน › 📥 กล่องบิล แล้วให้ AI อ่านลงสมุดรายวัน
 */
type Cat = { id: string; code: string; name_th: string; icon: string | null };
type Mine = { id: string; category_id: string | null; category: string | null; icon: string | null; bill_month: string; amount: string | null; note: string | null; name: string; mime: string; bytes: number; created_at: string; status: 'W' | 'P' | 'X'; voucher_no: string | null };
type Pick = { file: File; url: string | null };

const LAST_CAT = 'buddy.bill-snap.category';
const ACCEPT = 'image/*,application/pdf';   // image/* = iPhone แปลง HEIC เป็น JPEG ให้
const MAX = 10 * 1024 * 1024;
export const monthLabel = (m: string, ys: YearSystem) => `${MONTH_TH_SHORT[Number(m.slice(5, 7)) - 1]} ${ys === 'B' ? Number(m.slice(0, 4)) + 543 : m.slice(0, 4)}`;
const STATUS: Record<Mine['status'], [string, string]> = { W: ['รอลงบัญชี', 'st-d'], P: ['ลงแล้ว', 'st-n'], X: ['ไม่ใช้', 'st-x'] };

export function BillSnapPage() {
  const { me } = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const ys = useYearSystem();
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const cats = useQuery({ queryKey: ['bill-cats'], queryFn: () => api.get<{ rows: Cat[] }>('/api/v1/bill-inbox/categories') });
  const mine = useQuery({ queryKey: ['bill-mine', month], queryFn: () => api.get<{ rows: Mine[] }>('/api/v1/bill-inbox/mine', { month }) });
  const [picks, setPicks] = useState<Pick[]>([]);
  const [cat, setCat] = useState<string | null>(() => localStorage.getItem(LAST_CAT));
  const [billMonth, setBillMonth] = useState(thisMonth);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [del, setDel] = useState<Mine | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (cat && cats.data && !cats.data.rows.some((c) => c.id === cat)) setCat(null); }, [cats.data, cat]);
  useEffect(() => () => picks.forEach((p) => p.url && URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (list: FileList | null) => {
    if (!list?.length) return;
    const all = [...list];
    const ok = all.filter((f) => f.size <= 40 * 1024 * 1024 && (f.type.startsWith('image/') || f.type === 'application/pdf'));
    if (ok.length < all.length) toast(`ข้าม ${all.length - ok.length} ไฟล์ (รับเฉพาะรูปหรือ PDF)`, 'bad');
    if (!ok.length) return;
    picks.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    setPicks(ok.map((f) => ({ file: f, url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null })));
    setBillMonth(thisMonth); setAmount(''); setNote(''); setErr(null);
  };
  const reset = () => { picks.forEach((p) => p.url && URL.revokeObjectURL(p.url)); setPicks([]); setAmount(''); setNote(''); setErr(null); };

  const send = async () => {
    if (!picks.length || busy) return;
    if (amount && !/^\d{1,12}(\.\d{1,2})?$/.test(amount.replace(/,/g, ''))) { toast('ยอดเงินไม่ถูกต้อง — ใส่ตัวเลข เช่น 1200.50 หรือเว้นว่าง', 'bad'); amountRef.current?.focus(); return; }
    setErr(null);
    let done = 0;
    try {
      for (const [i, p] of picks.entries()) {
        setBusy(picks.length > 1 ? `กำลังส่งใบที่ ${i + 1} จาก ${picks.length}…` : 'กำลังส่ง…');
        const pdf = p.file.type === 'application/pdf';
        const s = pdf ? { blob: p.file as Blob, name: p.file.name, mime: 'application/pdf' } : await shrinkImage(p.file);
        if (s.blob.size > MAX) throw new Error(`${p.file.name} ใหญ่ ${sizeText(s.blob.size)} เกิน 10 MB — ${pdf ? 'แบ่ง PDF เป็นหลายไฟล์' : 'ถ่ายใหม่'}`);
        // ชื่อไฟล์จากกล้องมักเป็น image.jpg — ตั้งชื่อตามหมวด+เวลา ให้ฝ่ายบัญชีอ่านง่าย
        const c = cats.data?.rows.find((x) => x.id === cat);
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
        const name = /^(image|photo|img)[-_]?\d*\.(jpe?g|png|heic|webp)$/i.test(p.file.name) || !p.file.name ? `${c?.name_th ?? 'บิล'}-${todayIso()}-${stamp}${i ? `-${i + 1}` : ''}.${pdf ? 'pdf' : 'jpg'}` : s.name;
        await api.post('/api/v1/bill-inbox', { category_id: cat, month: billMonth, amount: picks.length === 1 && amount ? amount.replace(/,/g, '') : null, note: note.trim() || null,
          name, mime: s.mime, data: await base64Of(s.blob), original_bytes: p.file.size });
        done++;
      }
      if (cat) localStorage.setItem(LAST_CAT, cat);
      toast(done > 1 ? `ส่งเข้ากล่องบิลแล้ว ${done} ใบ` : 'ส่งเข้ากล่องบิลแล้ว — ถ่ายใบต่อไปได้เลย');
      reset();
      setMonth(billMonth);
      await qc.invalidateQueries({ queryKey: ['bill-mine'] });
    } catch (e) {
      setErr(e);
      if (done) { toast(`ส่งแล้ว ${done} ใบ — ใบที่เหลือส่งไม่ได้`, 'bad'); setPicks((xs) => xs.slice(done)); void qc.invalidateQueries({ queryKey: ['bill-mine'] }); }
    } finally { setBusy(null); }
  };
  const remove = async (x: Mine) => {
    try { await api.del(`/api/v1/bill-inbox/${x.id}`); toast(`ลบ ${x.name} แล้ว`); await qc.invalidateQueries({ queryKey: ['bill-mine'] }); } catch (e) { toastError(e); }
  };
  useHotkeys({ F9: picks.length ? () => void send() : undefined, Escape: picks.length ? reset : () => nav('/hub') }, [picks, cat, billMonth, amount, note, busy]);

  const rows = mine.data?.rows ?? [];
  const sum = useMemo(() => ({ W: rows.filter((x) => x.status === 'W').length, P: rows.filter((x) => x.status === 'P').length }), [rows]);
  const months = [thisMonth, addMonths(`${thisMonth}-01`, -1).slice(0, 7)];
  return (
    <div className="bill-snap">
      <header className="bill-snap-head">
        <button type="button" className="bill-snap-back" onClick={() => nav('/hub')} aria-label="กลับหน้าเปิดโปรแกรม">←</button>
        <div><b>📥 กล่องบิล</b><span data-no-i18n>{me?.company?.name_th}</span><span className="muted">ผู้ส่ง: <span data-no-i18n>{me?.user.display_name}</span></span></div>
      </header>
      <ErrorBox error={err} />
      {!picks.length && <PasskeyOffer />}
      {!picks.length ? <section className="bill-snap-start">
        <label className="bill-snap-big">📷 ถ่ายบิล<input type="file" accept="image/*" capture="environment" hidden aria-label="ถ่ายบิล" onChange={(e) => { choose(e.target.files); e.target.value = ''; }} /></label>
        <label className="bill-snap-pick">🖼 เลือกรูปจากเครื่อง / PDF<input type="file" accept={ACCEPT} multiple hidden aria-label="เลือกรูปหรือ PDF" onChange={(e) => { choose(e.target.files); e.target.value = ''; }} /></label>
        <p className="hint">ถ่ายให้เห็นทั้งใบ ตัวหนังสืออ่านออก · ส่งแล้วฝ่ายบัญชีให้ AI อ่านลงบัญชีต่อ · ใบเสร็จหลายหน้า = ส่งเป็น PDF ไฟล์เดียว</p>
      </section> : <section className="bill-snap-form" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); if (e.target === amountRef.current) noteRef.current?.focus(); else if (e.target === noteRef.current) void send(); } }}>
        <div className="bill-snap-preview">
          {picks.map((p, i) => p.url ? <img key={i} src={p.url} alt={`บิล ${i + 1}`} /> : <div key={i} className="bill-snap-pdf">📄<span>{p.file.name}</span></div>)}
        </div>
        {picks.length > 1 && <p className="hint">{picks.length} ไฟล์ — ส่งเข้าหมวดเดียวกัน (บิลละหนึ่งไฟล์)</p>}
        <div className="bill-snap-lbl">หมวด</div>
        <div className="bill-snap-chips" role="radiogroup" aria-label="หมวด">
          {cats.data?.rows.map((c) => <button key={c.id} type="button" role="radio" aria-checked={cat === c.id} className={cat === c.id ? 'on' : undefined} onClick={() => setCat(cat === c.id ? null : c.id)}>
            {c.icon && <span aria-hidden="true">{c.icon} </span>}{c.name_th}</button>)}
          {cats.isLoading && <span className="muted">กำลังโหลด…</span>}
        </div>
        {!cat && <p className="hint">ไม่เลือกหมวดก็ส่งได้ — ฝ่ายบัญชีจัดหมวดให้ภายหลัง</p>}
        <div className="bill-snap-row">
          <label>เดือนของบิล<select value={billMonth} onChange={(e) => setBillMonth(e.target.value)} aria-label="เดือนของบิล">
            {months.map((m) => <option key={m} value={m}>{monthLabel(m, ys)}</option>)}
          </select></label>
          {picks.length === 1 && <label>ยอดเงิน (ไม่บังคับ)<input ref={amountRef} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label="ยอดเงิน" autoComplete="off" /></label>}
        </div>
        <label className="bill-snap-note">หมายเหตุ (ไม่บังคับ)<input ref={noteRef} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="เช่น เติมน้ำมันรถ กข 1234" aria-label="หมายเหตุ" /></label>
        <button ref={sendRef} type="button" className="bill-snap-big send" disabled={!!busy} onClick={() => void send()}>{busy ?? <>ส่งเข้ากล่อง · ถ่ายใบต่อไป <kbd>F9</kbd></>}</button>
        <button type="button" className="bill-snap-cancel" disabled={!!busy} onClick={reset}>ยกเลิก ไม่ส่ง <kbd>Esc</kbd></button>
      </section>}
      <section className="bill-snap-mine">
        <div className="bill-snap-mine-head">
          <b>บิลที่ฉันส่ง</b>
          <span className="bill-snap-month">
            <button type="button" onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))} aria-label="เดือนก่อน">◀</button>
            <span>{monthLabel(month, ys)}</span>
            <button type="button" disabled={month >= thisMonth} onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))} aria-label="เดือนถัดไป">▶</button>
          </span>
        </div>
        {rows.length > 0 && <p className="hint">รอลงบัญชี {sum.W} · ลงแล้ว {sum.P}</p>}
        {mine.isLoading ? <p className="muted">กำลังโหลด…</p> : mine.error ? <ErrorBox error={mine.error} /> : !rows.length ? <p className="muted">ยังไม่มีบิลที่ส่งในเดือนนี้</p> :
          <ul className="bill-snap-list">{rows.map((x) => <li key={x.id}>
            <a href={`/api/v1/bill-inbox/${x.id}/file`} target="_blank" rel="noreferrer" className="bill-snap-thumb" aria-label={`เปิดดู ${x.name}`}>
              {x.mime.startsWith('image/') ? <img src={`/api/v1/bill-inbox/${x.id}/file`} alt="" loading="lazy" /> : <span>📄</span>}</a>
            <div className="t"><b>{x.icon ? `${x.icon} ` : ''}{x.category ?? 'ยังไม่จัดหมวด'}{x.amount ? <> · <span className="num">{Number(x.amount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span></> : null}</b>
              <small>{formatDate(x.created_at.slice(0, 10), ys)} {new Date(x.created_at).toTimeString().slice(0, 5)}{x.note ? ` · ${x.note}` : ''}</small></div>
            <span className={`pill ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}{x.status === 'P' && x.voucher_no ? ` ${x.voucher_no}` : ''}</span>
            {x.status === 'W' && <button type="button" className="icon-btn" onClick={() => setDel(x)} aria-label={`ลบ ${x.name}`} title="ลบบิลที่ส่งผิด">🗑</button>}
          </li>)}</ul>}
      </section>
      {del && <Confirm title="ลบบิลที่ส่งผิด?" text={<>ลบ <b>{del.name}</b> ออกจากกล่องบิล — ฝ่ายบัญชีจะไม่เห็นบิลนี้</>} okText="ลบ" danger onOk={() => { const x = del; setDel(null); void remove(x); }} onClose={() => setDel(null)} />}
    </div>
  );
}
