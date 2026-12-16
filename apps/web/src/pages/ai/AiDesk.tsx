import { useEffect, useMemo, useRef, useState, type MouseEvent as RME } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { d, excelJournalRows, type ExcelJournalDraft } from '@buddy/core';
import { api, type Book } from '../../api';
import { useCan, useSession } from '../../session';
import { cx, DateText, ErrorBox, KeyHints, Money, PageHead, Tabs, toast, useHotkeys, useYearSystem } from '../../ui';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { aiCostText, DataAsk, Spin } from '../../ai-ask';

/**
 * ผู้ช่วยงานบัญชี (AI) — HANDOFF 336 (เจ้าของ 16/12/2569 "เริ่มระยะ 1 และ 2")
 * แท็บ ถามข้อมูล: ถามตัวเลข/ลูกค้า/สินค้า/เอกสาร (ชุดเดียวกับแผงผู้ช่วย) — AI ไม่เห็นข้อมูลบัญชี
 * แท็บ ลงบัญชีจากแฟ้ม: รูป/PDF → หน้า AI อ่านบิลเดิม · Excel แบบฟอร์มใบสำคัญ → หน้านำเข้าเดิม
 *   Excel อื่น ๆ → AI ร่างใบสำคัญทีละ 60 แถว → ตรวจ/แก้บัญชีบนจอ → หน้านำเข้าใบสำคัญ (ตรวจงวด/เลขซ้ำ) แล้วผู้ใช้กดบันทึกเอง
 *   AI ไม่บันทึกอะไรเอง · ส่งให้ AI เฉพาะแฟ้มที่แนบ + ผังบัญชี + แนวทางที่สอนไว้
 */
const TAB_KEY = 'buddy.ai-desk.tab';
export function AiDeskPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const { me } = useSession();
  const canJnl = useCan('GL.JNL');
  // HANDOFF 338: คำถามตัวเลขจากแผงวิธีใช้งาน (ถามตามรหัสคำถาม ไม่เรียก AI) — ถามครั้งเดียวแล้วล้าง state
  const handed = (loc.state as { ask?: { text: string; id: string } } | null)?.ask ?? null;
  const [pending, setPending] = useState(handed);
  const [tab, setTab] = useState<'ask' | 'file'>(() => (!handed && sessionStorage.getItem(TAB_KEY) === 'file' ? 'file' : 'ask'));
  useEffect(() => { if (handed) { setPending(handed); setTab('ask'); } }, [loc.key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (k: string) => { const t = k === 'file' ? 'file' : 'ask'; setTab(t); try { sessionStorage.setItem(TAB_KEY, t); } catch { /* ไม่มีที่เก็บ */ } };
  const follow = (route: string) => (e: RME) => { e.preventDefault(); nav(route); };
  return (
    <div className="page ai-desk" data-tone="rp">
      <PageHead eyebrow="AI ช่วยงาน" title="ผู้ช่วยงานบัญชี (AI)"
        lead="ถามตัวเลขของบริษัท ค้นลูกค้า สินค้า เอกสาร หรือแนบแฟ้มให้ AI ร่างการลงบัญชี — AI ร่างและตอบเท่านั้น การบันทึกทุกครั้งคุณเป็นคนกดเอง" />
      <Tabs tabs={[{ key: 'ask', label: 'ถามข้อมูล' }, { key: 'file', label: 'ลงบัญชีจากแฟ้ม' }]} active={tab} onChange={pick} />
      {tab === 'ask' ? <DataAsk uid={me?.user.id ?? ''} follow={follow} wide place="desk" pending={pending} done={() => { setPending(null); nav('.', { replace: true, state: null }); }} />
        : canJnl('add') ? <FileDesk /> : <ErrorBox error={new Error('ไม่มีสิทธิ์เพิ่มใบสำคัญ — ขอสิทธิ์ "สมุดรายวัน › เพิ่ม" จากผู้ดูแล')} />}
    </div>
  );
}

const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const isTable = (f: File) => /\.(xlsx|csv|txt)$/i.test(f.name);
type V = ExcelJournalDraft['vouchers'][number] & { include: boolean };
type Res = Partial<ExcelJournalDraft> & { template?: boolean; ok?: boolean; message?: string; vouchers_count?: number; next_offset?: number | null; total_rows?: number; read_to?: number; truncated?: boolean; usage?: { cost_usd: string } };
const readData = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });

function FileDesk() {
  const nav = useNavigate();
  const ys = useYearSystem();
  const accts = useAccounts();
  const books = useQuery({ queryKey: ['books'], queryFn: () => api.get<Book[]>('/api/v1/gl/books') });
  const [bookId, setBookId] = useState('');
  const book = books.data?.find((b) => b.id === bookId) ?? books.data?.find((b) => /^(JV|GJ)/i.test(b.prefix || b.code)) ?? books.data?.[0];
  const bookCode = book ? (book.prefix?.trim() || book.code) : '';
  const [hint, setHint] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [vs, setVs] = useState<V[]>([]);
  const [skipped, setSkipped] = useState<Array<{ rows: string; reason: string }>>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [cost, setCost] = useState(d(0));
  const [prog, setProg] = useState<{ read: number; total: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [drag, setDrag] = useState(false);
  const stop = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const post = useMemo(() => new Map((accts.data ?? []).filter((a) => !a.is_control && a.status === 'A').map((a) => [a.account_no.toUpperCase(), a])), [accts.data]);

  const take = async (list: FileList | File[] | null) => {
    const all = [...(list ?? [])];
    if (!all.length || running) return;
    setErr(null);
    const media = all.filter((f) => MEDIA.includes(f.type));
    const tables = all.filter(isTable);
    if (media.length && !tables.length) { nav('/gl/journals/ai-read', { state: { files: media } }); return; }
    if (tables.length !== 1 || media.length) { toast('แนบ Excel ครั้งละ 1 แฟ้ม (รูป/PDF แนบแยกได้หลายแฟ้มพร้อมกัน)', 'bad'); return; }
    const f = tables[0]!;
    if (f.size > 10 * 1024 * 1024) { toast('แฟ้มใหญ่เกิน 10 MB — แบ่งเป็นหลายแฟ้ม', 'bad'); return; }
    if (!bookCode) { toast('ยังไม่มีสมุดรายวัน — ตั้งสมุดรายวันก่อน', 'bad'); return; }
    setFile(f); setVs([]); setSkipped([]); setNotes([]); setCost(d(0));
    const data = await readData(f);
    stop.current = false; setRunning(true);
    let offset: number | null = 0, group = 1, prev: string | null = null, spent = d(0);
    try {
      while (offset !== null && !stop.current) {
        const r: Res = await api.post<Res>('/api/v1/ai/excel-journal', { file_name: f.name, data, offset, book: bookCode, first_group: group, prev_date: prev, instruction: hint.trim() || null });
        if (r.template) { nav('/gl/journals/import', { state: { file: { name: f.name, data } } }); toast(r.message ?? 'แฟ้มตรงแบบฟอร์มนำเข้าใบสำคัญ — นำเข้าได้เลย'); return; }
        if (r.usage) { spent = spent.plus(r.usage.cost_usd); setCost(spent); }
        if (r.ok === false) { setErr(new Error(`${r.message ?? 'AI ร่างไม่สำเร็จ'} (อ่านถึงแถว ${offset})`)); break; }
        const got = (r.vouchers ?? []).map((v) => ({ ...v, include: true }));
        group += got.length;
        prev = r.last_date ?? prev;
        setVs((x) => [...x, ...got]);
        setSkipped((x) => [...x, ...(r.skipped ?? [])]);
        if (r.notes) setNotes((x) => [...x, r.notes!]);
        if (r.truncated && offset === 0) toast('แฟ้มยาวเกิน 1,500 แถว — อ่าน 1,500 แถวแรก แบ่งแฟ้มที่เหลือแล้วแนบใหม่', 'bad');
        setProg({ read: r.read_to ?? r.total_rows ?? 0, total: r.total_rows ?? 0 });
        offset = r.next_offset ?? null;
      }
    } catch (e) { setErr(e); } finally { setRunning(false); }
  };

  /** ปัญหาของใบ: ที่โปรแกรมตรวจตอนร่าง (ยกเว้นเรื่องบัญชี/ยอด — ตรวจใหม่ตามที่แก้บนจอ) */
  const problems = (v: V) => {
    const p = v.problems.filter((x) => !/^บัญชี .* ไม่มีในผัง|^เดบิต .* ไม่เท่าเครดิต/.test(x));
    for (const l of v.lines) if (!post.has(l.account.toUpperCase())) p.push(`บัญชี ${l.account || '(ว่าง)'} ไม่มีในผังที่ลงบัญชีได้ — เลือกบัญชีใหม่`);
    const dr = v.lines.reduce((t, l) => t.plus(d(l.debit || 0)), d(0)), cr = v.lines.reduce((t, l) => t.plus(d(l.credit || 0)), d(0));
    if (!dr.eq(cr)) p.push(`เดบิต ${dr.toFixed(2)} ไม่เท่าเครดิต ${cr.toFixed(2)} — แก้ในแฟ้มหลังดาวน์โหลด หรือไม่เลือกใบนี้`);
    return p;
  };
  const setAccount = (vi: number, li: number, no: string) => setVs((x) => x.map((v, i) => (i !== vi ? v : { ...v, lines: v.lines.map((l, j) => (j !== li ? l : { ...l, account: no, account_name: post.get(no.toUpperCase())?.name_th ?? null })) })));
  const chosen = vs.filter((v) => v.include);
  const bad = chosen.filter((v) => problems(v).length).length;
  const makeFile = async () => {
    const rows = excelJournalRows(chosen, bookCode, ys);
    const notes = chosen.map((v) => [v.group, file?.name ?? '', 'แถวในแฟ้ม', v.source_rows, v.ref, v.date ?? '', v.debit, '', v.note ?? '', '', '', problems(v).join(' · ').slice(0, 1000)]);
    return api.post<{ file_name: string; data: string }>('/api/v1/gl/journal-import/xlsx', { rows, notes });
  };
  const run = (fn: () => Promise<void>) => async () => { if (busy) return; setBusy(true); setErr(null); try { await fn(); } catch (e) { setErr(e); } finally { setBusy(false); } };
  const toImport = run(async () => {
    const f = await makeFile();
    nav('/gl/journals/import', { state: { file: { name: f.file_name, data: `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${f.data}` } } });
  });
  const download = run(async () => {
    const f = await makeFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = f.file_name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`ดาวน์โหลด ${f.file_name} แล้ว — ตรวจ/แก้ใน Excel แล้วนำเข้าที่ "นำเข้า Excel" ของสมุดรายวัน`);
  });
  const ready = chosen.length > 0 && !running && !busy;
  useHotkeys({ F9: ready ? () => void toImport() : undefined, Escape: running ? () => { stop.current = true; } : undefined }, [ready, running, chosen.length]);
  const costText = aiCostText(cost.toFixed(4), true);

  return (
    <div>
      <p className="ai-desk-note muted small">รูปบิล/ใบเสร็จ/PDF → ไปหน้า "AI อ่านบิล" · Excel แบบฟอร์มนำเข้าใบสำคัญ → ไปหน้านำเข้าโดยไม่ใช้ AI · Excel อื่น ๆ (เช่น สรุปค่าใช้จ่าย รายการขาย) → AI ร่างใบสำคัญให้ตรวจที่นี่
        · รายการเดินบัญชีธนาคาร ใช้ "นำเข้า Statement" ที่หน้า <a href="/fi/bank-accounts" onClick={(e) => { e.preventDefault(); nav('/fi/bank-accounts'); }}>บัญชีเงินฝาก</a></p>
      <div className="form-grid">
        <label className="field"><span className="lbl">สมุดรายวันที่ลง</span>
          <select value={book?.id ?? ''} onChange={(e) => setBookId(e.target.value)} disabled={running}>
            {books.data?.map((b) => <option key={b.id} value={b.id}>{b.prefix || b.code} {b.name_th}</option>)}
          </select></label>
        <label className="field wide"><span className="lbl">บอก AI เพิ่ม (ถ้ามี)</span>
          <input value={hint} maxLength={500} onChange={(e) => setHint(e.target.value)} disabled={running} placeholder="เช่น จ่ายด้วยเงินสดทั้งหมด · ยอดในแฟ้มรวม VAT แล้ว" /></label>
      </div>
      <div className={cx('xj-drop', drag && 'on')} role="button" tabIndex={0} data-testid="ai-desk-drop"
        onClick={() => picker.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files); }}>
        <b>＋ แนบแฟ้ม</b> <span className="muted">คลิกหรือลากแฟ้มมาวาง — Excel (.xlsx .csv) 1 แฟ้ม หรือรูป/PDF หลายแฟ้ม ไม่เกิน 10 MB ต่อแฟ้ม</span>
        <input ref={picker} type="file" hidden multiple accept=".xlsx,.csv,.txt,image/*,application/pdf" onChange={(e) => { void take(e.target.files); e.target.value = ''; }} />
      </div>
      {err != null && <ErrorBox error={err} />}
      {(running || prog) && <div className="toolbar" style={{ marginTop: 10 }}>
        {running && <span><Spin on />AI กำลังร่าง {file?.name} {prog ? `— อ่านแล้ว ${prog.read.toLocaleString('th-TH')}/${prog.total.toLocaleString('th-TH')} แถว` : ''}</span>}
        {running && <button type="button" onClick={() => { stop.current = true; }}>หยุด (Esc)</button>}
        {!running && prog && <span>อ่าน {file?.name} แล้ว {prog.read.toLocaleString('th-TH')}/{prog.total.toLocaleString('th-TH')} แถว · ร่างได้ {vs.length.toLocaleString('th-TH')} ใบ</span>}
        {costText && <span className="muted small">{costText}</span>}
      </div>}
      {vs.length > 0 && <>
        <div className="toolbar" style={{ margin: '12px 0 8px' }}>
          <button type="button" className="primary" onClick={() => void toImport()} disabled={!ready} data-testid="ai-desk-import"><Spin on={busy} />ไปตรวจและนำเข้า {chosen.length} ใบ (F9)</button>
          <button type="button" onClick={() => void download()} disabled={!ready}>⬇ Excel ไปตรวจ</button>
          {bad > 0 && <span className="muted small">มี {bad} ใบที่ต้องแก้ — หน้านำเข้าจะไม่ให้บันทึกใบนั้นจนกว่าจะแก้</span>}
        </div>
        {vs.map((v, vi) => {
          const p = problems(v);
          return <div key={v.group} className={cx('xj-v', p.length > 0 && 'bad')} data-testid="ai-desk-voucher">
            <div className="xj-head">
              <label><input type="checkbox" checked={v.include} onChange={(e) => setVs((x) => x.map((y, i) => (i === vi ? { ...y, include: e.target.checked } : y)))} /> ใบที่ {v.group}</label>
              <span className="muted small">แถว {v.source_rows}</span>
              <span>{v.date ? <DateText v={v.date} /> : '—'}</span>
              {v.ref && <span className="mono">{v.ref}</span>}
              <span>{v.description}</span>
              {v.note && <span className="muted small">💬 {v.note}</span>}
            </div>
            <table className="grid compact"><thead><tr><th style={{ width: 220 }}>บัญชี</th><th>คำอธิบาย</th><th className="num">เดบิต</th><th className="num">เครดิต</th></tr></thead>
              <tbody>{v.lines.map((l, li) => <tr key={li}>
                <td><AccountCell value={post.get(l.account.toUpperCase())?.id ?? null} invalid={!post.has(l.account.toUpperCase())} onChange={(a) => setAccount(vi, li, a?.account_no ?? '')} aria-label={`บัญชี ใบที่ ${v.group} บรรทัด ${li + 1}`} />
                  {!post.has(l.account.toUpperCase()) && <div className="muted small">AI เสนอ: {l.account || '(ว่าง)'}</div>}</td>
                <td>{l.description}</td><td className="num">{l.debit ? <Money v={l.debit} /> : ''}</td><td className="num">{l.credit ? <Money v={l.credit} /> : ''}</td>
              </tr>)}</tbody></table>
            {p.length > 0 && <ul className="xj-problems">{p.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          </div>;
        })}
        {skipped.length > 0 && <details style={{ marginTop: 8 }}><summary>แถวที่ AI ไม่ได้ลงบัญชี {skipped.length} รายการ</summary>
          <ul className="small">{skipped.map((s, i) => <li key={i}>แถว {s.rows}: {s.reason}</li>)}</ul></details>}
        {notes.length > 0 && <p className="muted small">หมายเหตุจาก AI: {notes.join(' · ')}</p>}
      </>}
      <KeyHints keys={[['F9', 'ไปตรวจและนำเข้า'], ['Esc', 'หยุดอ่าน']]} />
    </div>
  );
}
