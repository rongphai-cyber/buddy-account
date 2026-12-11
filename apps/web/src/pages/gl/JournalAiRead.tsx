import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { billToJournalRows, d, formatDate, todayIso, type AiJournalResult } from '@buddy/core';
import { api, type Book } from '../../api';
import { useCan } from '../../session';
import { ErrorBox, KeyHints, Money, PageHead, Pill, toast, useHotkeys, useYearSystem } from '../../ui';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import type { AiBillResult } from '../../components/AiBill';
import { checkOllama, localOcrOn, readBillLocally } from '../../localOcr';

type Res = AiBillResult & { seller_check?: { status: string } };
type Status = 'wait' | 'reading' | 'ok' | 'error';
type Item = { key: string; file: File; url: string; status: Status; res?: Res; accounts: Array<string | null>; include: boolean; err?: string; vatReg?: boolean; flags: string[] };

const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const MAX = 10 * 1024 * 1024;
const KIND: Record<string, string> = { tax_invoice: 'ใบกำกับภาษี', receipt_tax_invoice: 'ใบเสร็จ/ใบกำกับภาษี', abbreviated_tax_invoice: 'ใบกำกับภาษีอย่างย่อ', invoice: 'ใบแจ้งหนี้', receipt: 'ใบเสร็จรับเงิน', other: 'ไม่ใช่เอกสารซื้อขาย' };
const VAT_LABEL = { claim: 'ภาษีซื้อ → แฟ้มภาษี', expense: 'รวม VAT ในค่าใช้จ่าย', none: 'ไม่มี VAT' } as const;
const toB64 = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => bad(new Error('อ่านแฟ้มไม่ได้')); r.readAsDataURL(f); });
const creditKey = (book: string) => `buddy.ai-journal.credit.${book}`;

/**
 * AI อ่านบิลหลายใบลงสมุดรายวันโดยตรง (เจ้าของ 12/12/2569) — ไม่ผ่านระบบเจ้าหนี้
 * เลือกแฟ้มหลายแฟ้มหรือทั้งโฟลเดอร์ → AI อ่านทีละใบ (แยกชนิดเอกสาร · ผู้ขาย · VAT · ภาษีหัก ณ ที่จ่าย · แนะนำบัญชีจากประวัติ)
 * → ตรวจ/เปลี่ยนบัญชีบนจอ → ดาวน์โหลด Excel แบบฟอร์มนำเข้าใบสำคัญไปตรวจ หรือส่งต่อไปหน้านำเข้า (ตรวจซ้ำ งวด อ้างอิงซ้ำ แล้วลงบัญชีพร้อมแฟ้มภาษี)
 * VAT: จด ณ วันที่บิล + ใบกำกับเต็มรูป = ภาษีซื้อเข้าแฟ้มภาษี · นอกนั้นรวมในค่าใช้จ่าย (billToJournalRows ใน core)
 */
export function JournalAiReadPage() {
  const can = useCan('GL.JNL');
  const nav = useNavigate();
  const qc = useQueryClient();
  const ys = useYearSystem();
  const [sp] = useSearchParams();
  const books = useQuery({ queryKey: ['books'], queryFn: () => api.get<Book[]>('/api/v1/gl/books') });
  const roles = useQuery({ queryKey: ['default-accounts'], queryFn: () => api.get<Array<{ role: string; account_id: string }>>('/api/v1/gl/default-accounts') });
  const ai = useQuery({ queryKey: ['ai-status'], queryFn: () => api.get<{ available: boolean; monthly_limit_usd: number | null; month_cost_usd: string }>('/api/v1/ai/status'), staleTime: 30_000 });
  const accts = useAccounts();
  const [bookId, setBookId] = useState<string>(sp.get('book') ?? '');
  const book = books.data?.find((b) => b.id === bookId);
  useEffect(() => {
    if (bookId || !books.data?.length) return;
    setBookId((books.data.find((b) => (b.prefix || b.code).toUpperCase().startsWith('PV')) ?? books.data[0]!).id);
  }, [books.data, bookId]);
  const [credit, setCredit] = useState<string | null>(null);
  useEffect(() => { if (book) setCredit(localStorage.getItem(creditKey(book.code)) || null); }, [book?.code]);
  const pickCredit = (id: string | null) => { setCredit(id); if (book) { if (id) localStorage.setItem(creditKey(book.code), id); else localStorage.removeItem(creditKey(book.code)); } };
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [cost, setCost] = useState(d(0));
  const stop = useRef(false);
  useEffect(() => () => items.forEach((x) => URL.revokeObjectURL(x.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const noOf = (id: string | null | undefined) => (id ? accts.data?.find((a) => a.id === id)?.account_no ?? '' : '');
  const idOfNo = (no: string | null | undefined) => (no ? accts.data?.find((a) => a.account_no === no)?.id ?? null : null);
  const role = (r: string) => noOf(roles.data?.find((x) => x.role === r)?.account_id);

  /** เพิ่มแฟ้ม (เลือกหลายแฟ้ม / ทั้งโฟลเดอร์) — รับเฉพาะรูปและ PDF ไม่เกิน 10 MB · แฟ้มเดิมชื่อและขนาดเท่ากันไม่เพิ่มซ้ำ */
  const add = (list: FileList | null) => {
    if (!list) return;
    const all = [...list];
    const ok = all.filter((f) => MEDIA.includes(f.type) && f.size <= MAX);
    const skipped = all.length - ok.length;
    setItems((xs) => {
      const seen = new Set(xs.map((x) => `${x.file.name}|${x.file.size}`));
      const fresh = ok.filter((f) => !seen.has(`${f.name}|${f.size}`)).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'th'))
        .map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, file: f, url: URL.createObjectURL(f), status: 'wait' as const, accounts: [], include: true, flags: [] }));
      return [...xs, ...fresh];
    });
    if (skipped) toast(`ข้าม ${skipped} แฟ้ม (ไม่ใช่รูป JPG PNG WEBP GIF หรือ PDF หรือใหญ่เกิน 10 MB)`, 'bad');
  };
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  /** อ่านทีละใบตามลำดับ (คุมค่าใช้จ่าย/เพดานได้) · หยุดได้ทุกเมื่อ · ใบที่ผิดพลาดกดอ่านใหม่ได้ */
  const readAll = async () => {
    const todo = items.filter((x) => x.status === 'wait' || x.status === 'error');
    if (!todo.length || running) return;
    stop.current = false; setRunning(true); setErr(null);
    let local = false;
    if (localOcrOn()) { setStep('กำลังตรวจ Ollama ในเครื่องนี้…'); const ck = await checkOllama(); local = ck.ok && ck.model; if (!local) toast(`อ่านในเครื่องไม่ได้ — ให้ Claude อ่านภาพแทน (${ck.message})`, 'bad'); }
    const vatCache = new Map<string, boolean>();
    for (const [n, x] of todo.entries()) {
      if (stop.current) break;
      patch(x.key, { status: 'reading', err: undefined });
      setStep(`กำลังอ่านใบที่ ${n + 1} จาก ${todo.length}: ${x.file.name}`);
      try {
        let r: Res;
        const lr = local ? await readBillLocally(x.file).catch(() => null) : null;
        r = lr ? await api.post<Res>('/api/v1/ai/read-bill-text', { target: 'journal', file_name: x.file.name, file_size: x.file.size, text: lr.text, pages: lr.pages, ocr_ms: lr.ms })
          : await api.post<Res>('/api/v1/ai/read-bill', { target: 'journal', file_name: x.file.name, media_type: x.file.type, data: await toB64(x.file) });
        const date = r.bill.doc_date ?? todayIso();
        if (!vatCache.has(date)) vatCache.set(date, (await api.get<{ registered: boolean }>('/api/v1/company/vat-at', { date })).registered);
        // บัญชีเดบิตตั้งต้น: รหัสที่ AI/ประวัติแนะนำ (ยกเว้น "ไม่แน่ใจ") → บัญชีของรหัสนั้น
        const accounts = r.lines.map((l) => (l.suggestion && l.suggestion.confidence !== 'low' && l.suggestion.account ? idOfNo(l.suggestion.account.split(' ')[0]) : null));
        const flags: string[] = [];
        const sale = r.seller_check?.status === 'same' || r.seller_check?.status === 'misread';
        if (sale) flags.push('เป็นเอกสารขายของกิจการนี้ — ไม่ลงในสมุดนี้ (ติ๊กเองถ้าต้องการ)');
        if (r.bill.doc_kind === 'other') flags.push('AI ไม่แน่ใจว่าเป็นเอกสารซื้อขาย — ตรวจภาพ');
        if (r.buyer_check?.status === 'other') flags.push(r.buyer_check.message ?? 'ผู้ซื้อในบิลไม่ใช่กิจการนี้');
        setCost((c) => c.plus(d(r.usage.cost_usd)));
        patch(x.key, { status: 'ok', res: r, accounts, vatReg: vatCache.get(date), flags, include: !sale && r.bill.doc_kind !== 'other' && r.buyer_check?.status !== 'other' });
      } catch (e) {
        patch(x.key, { status: 'error', err: e instanceof Error ? e.message : String(e) });
        // เกินเพดาน/ไม่มีกุญแจ = หยุดทั้งชุด (ใบถัดไปก็ไม่ผ่าน)
        if (/เพดาน|กุญแจ|ไม่ได้เปิด|limit/i.test(String((e as Error)?.message ?? ''))) { setErr(e); break; }
      }
    }
    setRunning(false); setStep(null); qc.invalidateQueries({ queryKey: ['ai-status'] });
  };

  // บิลซ้ำในชุดนี้ (เลขผู้เสียภาษี/ชื่อผู้ขาย + เลขที่บิล) — ใบหลังไม่นำเข้า (ค่าเริ่มต้น)
  const dupOf = useMemo(() => {
    const seen = new Map<string, string>(), out = new Map<string, string>();
    for (const x of items) {
      if (!x.res?.bill.doc_no) continue;
      const k = `${x.res.bill.supplier.tax_id ?? x.res.bill.supplier.name}|${x.res.bill.doc_no}`;
      if (seen.has(k)) out.set(x.key, seen.get(k)!); else seen.set(k, x.file.name);
    }
    return out;
  }, [items]);
  useEffect(() => { dupOf.forEach((_, k) => setItems((xs) => xs.map((x) => (x.key === k && x.include && !x.flags.includes('dup') ? { ...x, include: false, flags: [...x.flags, 'dup'] } : x)))); }, [dupOf]);

  const creditNo = noOf(credit);
  const creditName = accts.data?.find((a) => a.id === credit)?.name_th ?? '';
  const built = useMemo(() => {
    let g = 0;
    return items.map((x) => {
      if (x.status !== 'ok' || !x.res) return null;
      const on = x.include;
      const r: AiJournalResult = billToJournalRows({ bill: x.res.bill, accounts: x.accounts.map(noOf) }, {
        book: book ? (book.prefix?.trim() || book.code) : '', group: on ? String(++g) : '', vatRegistered: !!x.vatReg, creditAccount: creditNo,
        inputVatAccount: role('INPUT_VAT'), whtPayableAccount: role('WHT_PAYABLE'), yearSystem: ys, fallbackDate: todayIso(),
      });
      return r;
    });
  }, [items, book, creditNo, roles.data, accts.data, ys]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = items.map((x, i) => ({ x, r: built[i] })).filter((p): p is { x: Item; r: AiJournalResult } => !!p.r && p.x.include);
  const missing = chosen.reduce((n, p) => n + p.r.warnings.filter((w) => w.includes('ยังไม่มีเลขที่บัญชี')).length, 0);
  const sumPay = chosen.reduce((t, p) => t.plus(d(p.r.pay)), d(0));
  const sumVat = chosen.filter((p) => p.r.vat === 'claim').reduce((t, p) => t.plus(d(p.r.vat_amount)), d(0));

  const makeFile = async () => {
    const rows = chosen.flatMap((p) => p.r.rows);
    const notes = chosen.map((p) => {
      const b = p.x.res!.bill;
      return [p.r.rows[0]!.group ?? '', p.x.file.webkitRelativePath || p.x.file.name, KIND[b.doc_kind] ?? b.doc_kind, b.supplier.name, b.doc_no, formatDate(b.doc_date, ys), p.r.base, p.r.vat_amount,
        VAT_LABEL[p.r.vat] + (p.r.vat_reason ? ` (${p.r.vat_reason})` : ''), p.r.wht, p.r.pay, [...p.x.flags.filter((f) => f !== 'dup'), ...b.warnings, ...p.r.warnings].join(' · ').slice(0, 1000)];
    });
    return api.post<{ file_name: string; data: string }>('/api/v1/gl/journal-import/xlsx', { rows, notes });
  };
  const excel = async () => {
    setErr(null);
    try {
      const f = await makeFile();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = f.file_name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(`ดาวน์โหลด ${f.file_name} แล้ว — ตรวจ/แก้ใน Excel แล้วนำเข้าที่ "นำเข้า Excel" ของสมุดรายวัน`);
    } catch (e) { setErr(e); }
  };
  const toImport = async () => {
    setErr(null);
    try {
      const f = await makeFile();
      nav('/gl/journals/import', { state: { file: { name: f.file_name, data: `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${f.data}` } } });
    } catch (e) { setErr(e); }
  };
  const ready = chosen.length > 0 && !running && !!creditNo;
  useHotkeys({ F9: ready && can('add') ? () => void toImport() : undefined, Escape: running ? undefined : () => nav(`/gl/journals${bookId ? `?book=${bookId}` : ''}`) }, [ready, running, bookId]);
  const waiting = items.filter((x) => x.status === 'wait' || x.status === 'error').length;

  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › ลงประจำวัน › AI อ่านบิล" title="AI อ่านบิลลงสมุดรายวัน"
        lead={<>เลือกบิลหลายใบหรือ<b>ทั้งโฟลเดอร์</b> → AI อ่านทีละใบ แยกชนิดเอกสาร ผู้ขาย VAT ภาษีหัก ณ ที่จ่าย และแนะนำบัญชีจากประวัติ → ตรวจบนจอ → <b>ดาวน์โหลด Excel ไปตรวจ</b> หรือ<b>ส่งไปหน้านำเข้า</b> (ลงบัญชีในสมุดรายวันโดยตรง ไม่ตั้งเจ้าหนี้) ·
          <b> VAT</b>: กิจการจด VAT ณ วันที่บิลและเป็นใบกำกับภาษีเต็มรูป = ภาษีซื้อเข้าแฟ้มภาษี · นอกนั้นรวม VAT ในค่าใช้จ่าย</>}
        actions={<>
          {can('add') && <button className="primary" disabled={!ready} onClick={() => void toImport()} title="สร้างแฟ้มแล้วไปหน้านำเข้า — ระบบตรวจเดบิต/เครดิต งวด อ้างอิงซ้ำ ก่อนลงบัญชี">ตรวจและนำเข้า {chosen.length ? `${chosen.length} ใบ` : ''} <kbd>F9</kbd></button>}
          <button disabled={!chosen.length || running} onClick={() => void excel()} title="แฟ้มแบบฟอร์มนำเข้าใบสำคัญ + แผ่นผลอ่าน AI — แก้ใน Excel แล้วนำเข้าที่ นำเข้า Excel">⬇ Excel ไปตรวจ</button>
          <button disabled={running} onClick={() => nav(`/gl/journals${bookId ? `?book=${bookId}` : ''}`)}>รายการ <kbd>Esc</kbd></button>
        </>} />
      <div className="card ti-steps">
        <div className="ai-jnl-set">
          <label>สมุดรายวัน<select value={bookId} onChange={(e) => setBookId(e.target.value)} disabled={running}>
            {books.data?.map((b) => <option key={b.id} value={b.id}>{(b.prefix || b.code)} {b.name_th}</option>)}
          </select></label>
          <label className="ai-jnl-credit">บัญชีที่จ่าย (เครดิต) *<AccountCell value={credit} onChange={(a) => pickCredit(a?.id ?? null)} required invalid={!credit && items.length > 0} aria-label="บัญชีที่จ่าย" />
            {credit ? <span className="hint">{creditName}</span> : <span className="hint">เงินสด / ธนาคาร / ค่าใช้จ่ายค้างจ่าย — ระบบจำไว้ต่อสมุด</span>}</label>
        </div>
        <div className="ti-actions">
          <label className="btn primary-soft">📄 เลือกแฟ้มบิล…<input type="file" multiple accept={MEDIA.join(',')} hidden aria-label="เลือกแฟ้มบิล" onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
          <label className="btn primary-soft">📁 เลือกทั้งโฟลเดอร์…<input type="file" hidden aria-label="เลือกโฟลเดอร์" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
          {can('add') && <button className="primary" disabled={!waiting || running || !ai.data?.available} onClick={() => void readAll()}>🤖 อ่านด้วย AI {waiting ? `${waiting} ใบ` : ''}</button>}
          {running && <button onClick={() => { stop.current = true; }}>■ หยุด</button>}
          {!!items.length && !running && <button onClick={() => { items.forEach((x) => URL.revokeObjectURL(x.url)); setItems([]); setCost(d(0)); }}>ล้างรายการ</button>}
          {step && <span className="muted small">{step}</span>}
        </div>
        <p className="hint">
          {ai.data && !ai.data.available && <b className="warn-text">ยังใช้ AI อ่านบิลไม่ได้ — ตั้งที่ เริ่มระบบ › AI อ่านบิล · </b>}
          <span>รับรูป JPG PNG WEBP GIF และ PDF (ไม่เกิน 10 MB ต่อแฟ้ม) · บิลละหนึ่งใบสำคัญ · ค่าใช้จ่ายประมาณ 1–3 บาทต่อใบ</span>
          {ai.data && <span>{` · เดือนนี้ใช้ไป $${d(ai.data.month_cost_usd).toFixed(2)}${ai.data.monthly_limit_usd != null ? ` / เพดาน $${ai.data.monthly_limit_usd}` : ''}`}</span>}
          {cost.gt(0) && <span>{` · ชุดนี้ $${cost.toFixed(4)}`}</span>}
        </p>
      </div>
      <ErrorBox error={err} />
      {items.length > 0 && <>
        <div className="ti-summary">
          <span>แฟ้ม <b>{items.length}</b></span><span>อ่านแล้ว <b>{items.filter((x) => x.status === 'ok').length}</b></span>
          {items.some((x) => x.status === 'error') && <span className="warn-text">อ่านไม่ได้ <b>{items.filter((x) => x.status === 'error').length}</b></span>}
          <span>นำเข้า <b>{chosen.length}</b> ใบ</span><span>จ่ายสุทธิรวม <b><Money v={sumPay.toFixed(2)} /></b></span>
          {sumVat.gt(0) && <span>ภาษีซื้อเข้าแฟ้มภาษี <b><Money v={sumVat.toFixed(2)} /></b></span>}
          {missing > 0 && <span className="warn-text">ยังไม่มีเลขที่บัญชี <b>{missing}</b> บรรทัด</span>}
          {!creditNo && <span className="warn-text">เลือกบัญชีที่จ่ายก่อน</span>}
        </div>
        <div className="table-wrap">
          <table className="grid ai-jnl">
            <thead><tr>
              <th style={{ width: 44 }} title="นำเข้าใบนี้">ใช้</th><th style={{ width: 210 }}>แฟ้ม / ชนิดเอกสาร</th><th>ผู้ขาย · รายการ</th><th style={{ width: 190 }}>เลขที่บัญชี (เดบิต)</th>
              <th className="r" style={{ width: 115 }}>จำนวนเงิน</th><th style={{ width: 210 }}>VAT · ภาษีหัก ณ ที่จ่าย</th>
            </tr></thead>
            {items.map((x, i) => {
              const r = built[i], b = x.res?.bill;
              const notes = [...x.flags.map((f) => (f === 'dup' ? `บิลซ้ำกับแฟ้ม ${dupOf.get(x.key) ?? ''} ในชุดนี้` : f)), ...(b?.warnings ?? []), ...(r?.warnings.filter((w) => !w.includes('ยังไม่มีเลขที่บัญชี') && !w.includes('บัญชีที่จ่าย')) ?? [])];
              return <tbody key={x.key} className={x.include ? undefined : 'ai-jnl-off'}>
                <tr className="ai-jnl-head">
                  <td><input type="checkbox" checked={x.include} disabled={x.status !== 'ok'} onChange={(e) => patch(x.key, { include: e.target.checked })} aria-label={`นำเข้า ${x.file.name}`} /></td>
                  <td><a href={x.url} target="_blank" rel="noreferrer" title="เปิดดูบิล">{x.file.webkitRelativePath || x.file.name}</a><br />
                    {x.status === 'wait' && <Pill tone="x">รออ่าน</Pill>}{x.status === 'reading' && <Pill tone="m">กำลังอ่าน…</Pill>}{x.status === 'error' && <Pill tone="c">อ่านไม่ได้</Pill>}
                    {b && <Pill tone={b.doc_kind === 'tax_invoice' || b.doc_kind === 'receipt_tax_invoice' ? 'n' : b.doc_kind === 'other' ? 'c' : 'd'}>{KIND[b.doc_kind] ?? b.doc_kind}</Pill>}
                    {r?.rows[0]?.group && x.include && <span className="muted small"> กลุ่ม {r.rows[0].group}</span>}</td>
                  <td>{b ? <><b>{b.supplier.name || 'ไม่มีชื่อผู้ขาย'}</b>{b.supplier.tax_id && <span className="mono small muted"> {b.supplier.tax_id}{b.supplier.branch_no ? ` สาขา ${b.supplier.branch_no}` : ''}</span>}
                    <br /><span className="small">เลขที่ <b className="mono">{b.doc_no || '—'}</b> · วันที่ <b>{b.doc_date ? formatDate(b.doc_date, ys) : '—'}</b></span></> : x.err ? <span className="warn-text small">{x.err}</span> : null}</td>
                  <td className="small muted">{r && x.include ? `เครดิต ${creditNo || '(ยังไม่เลือก)'}` : ''}</td>
                  <td className="r">{r && <><Money v={r.pay} /><br /><span className="muted small">ก่อน VAT <Money v={r.base} /></span></>}</td>
                  <td className="small">{r && <><Pill tone={r.vat === 'claim' ? 'n' : r.vat === 'expense' ? 'd' : 'x'}>{VAT_LABEL[r.vat]}</Pill>{r.vat !== 'none' && <> <Money v={r.vat_amount} /></>}
                    {r.vat_reason && <div className="muted">{r.vat_reason}</div>}{r.wht_kind && <div>หัก ณ ที่จ่าย {r.wht_kind === 'ภงด53' ? 'ภ.ง.ด.53' : 'ภ.ง.ด.3'} <Money v={r.wht} /></div>}</>}</td>
                </tr>
                {x.res?.lines.map((l, j) => <tr key={j} className="ai-jnl-line">
                  <td /><td className="muted small r">{j + 1}</td>
                  <td className="small">{l.description}{l.suggestion && <span className="muted"> · แนะนำ {l.suggestion.item.code} {l.suggestion.reason}</span>}</td>
                  <td><AccountCell value={x.accounts[j] ?? null} onChange={(a) => patch(x.key, { accounts: x.res!.lines.map((_, k) => (k === j ? a?.id ?? null : x.accounts[k] ?? null)) })} invalid={x.include && !x.accounts[j]} aria-label={`เลขที่บัญชี บรรทัด ${j + 1}`} /></td>
                  <td className="r"><Money v={r?.rows[j]?.debit ?? l.amount} /></td><td />
                </tr>)}
                {notes.length > 0 && <tr className="ai-jnl-note"><td /><td colSpan={5} className="small warn-text">⚠ {notes.join(' · ')}</td></tr>}
              </tbody>;
            })}
          </table>
        </div>
      </>}
      <KeyHints keys={[['F9', 'ตรวจและนำเข้า'], ['F4', 'ค้นหาเลขที่บัญชี'], ['Esc', 'กลับรายการ']]} />
    </div>
  );
}
