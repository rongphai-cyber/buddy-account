import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ACCOUNT_RULE_LABEL, billToJournalRows, d, formatDate, supplierCore, todayIso, type AccountHint, type AccountRuleType, type AiJournalResult } from '@buddy/core';
import { api, type Book } from '../../api';
import { useCan } from '../../session';
import { ErrorBox, KeyHints, Modal, Money, PageHead, Pill, toast, useHotkeys, useYearSystem } from '../../ui';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import type { AiBillResult } from '../../components/AiBill';
import { checkOllama, localOcrOn, readBillLocally } from '../../localOcr';
import type { InboxHandoff } from './BillInbox';

type Res = AiBillResult & { seller_check?: { status: string } };
type Status = 'wait' | 'reading' | 'ok' | 'error';
/** ที่มาของเลขที่บัญชีในบรรทัด: user = ผู้ใช้เลือกเอง (ไม่ทับ) · rule = แนวทางที่สอนไว้ · ai = รหัสที่ AI/ประวัติเอกสารซื้อแนะนำ · history = ประวัติใบสำคัญ */
type Src = 'user' | 'rule' | 'ai' | 'history' | null;
type Item = { key: string; file: File; url: string; inboxId?: string; status: Status; res?: Res; accounts: Array<string | null>; src: Src[]; hints: Array<AccountHint | null>; include: boolean; err?: string; vatReg?: boolean; flags: string[] };
type Rule = { id: string; match_type: AccountRuleType; match_text: string; account_id: string; account_no: string; account_name: string; note: string | null };
type Teach = { type: AccountRuleType; text: string; account_id: string | null; note: string; tax: string; name: string; word: string };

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
  // กล่องบิล (เจ้าของ 13/12/2569): หน้ากล่องบิลส่งบิลที่รอลงบัญชี + สมุด/บัญชีที่จ่ายของหมวดมา → ดึงไฟล์จากกล่องบิลเข้ารายการ
  // ผู้ช่วยงานบัญชี (AI) /ai/desk ส่งรูป/PDF ที่แนบมา (HANDOFF 336)
  const handed = (useLocation().state as (Partial<InboxHandoff> & { files?: File[] }) | null) ?? null;
  const tookInbox = useRef(false);
  useEffect(() => {
    if (tookInbox.current) return;
    if (handed?.files?.length) { tookInbox.current = true; add(handed.files); return; }
    const inbox = handed?.inbox;
    if (!inbox?.length) return;
    tookInbox.current = true;
    if (handed?.book) setBookId(handed.book);
    void (async () => {
      setStep(`กำลังดึงบิลจากกล่องบิล ${inbox.length} ใบ…`);
      const got: Item[] = [];
      for (const [i, b] of inbox.entries()) {
        try {
          const r = await fetch(`/api/v1/bill-inbox/${b.id}/file`, { credentials: 'same-origin' });
          if (!r.ok) throw new Error(String(r.status));
          const f = new File([await r.blob()], b.name, { type: b.mime });
          got.push({ key: `inbox-${b.id}`, file: f, url: URL.createObjectURL(f), inboxId: b.id, status: 'wait', accounts: [], src: [], hints: [], include: true, flags: [] });
        } catch { toast(`ดึงบิล ${b.name} ไม่ได้ (ใบที่ ${i + 1})`, 'bad'); }
      }
      setItems((xs) => [...xs, ...got.filter((g) => !xs.some((x) => x.inboxId === g.inboxId))]);
      setStep(null);
    })();
  }, [handed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (handed?.credit && book) pickCredit(handed.credit); }, [book?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const noOf = (id: string | null | undefined) => (id ? accts.data?.find((a) => a.id === id)?.account_no ?? '' : '');
  const idOfNo = (no: string | null | undefined) => (no ? accts.data?.find((a) => a.account_no === no)?.id ?? null : null);
  const role = (r: string) => noOf(roles.data?.find((x) => x.role === r)?.account_id);

  /** เพิ่มแฟ้ม (เลือกหลายแฟ้ม / ทั้งโฟลเดอร์) — รับเฉพาะรูปและ PDF ไม่เกิน 10 MB · แฟ้มเดิมชื่อและขนาดเท่ากันไม่เพิ่มซ้ำ */
  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    const all = [...list];
    const ok = all.filter((f) => MEDIA.includes(f.type) && f.size <= MAX);
    const skipped = all.length - ok.length;
    setItems((xs) => {
      const seen = new Set(xs.map((x) => `${x.file.name}|${x.file.size}`));
      const fresh = ok.filter((f) => !seen.has(`${f.name}|${f.size}`)).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'th'))
        .map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, file: f, url: URL.createObjectURL(f), status: 'wait' as const, accounts: [], src: [], hints: [], include: true, flags: [] }));
      return [...xs, ...fresh];
    });
    if (skipped) toast(`ข้าม ${skipped} แฟ้ม (ไม่ใช่รูป JPG PNG WEBP GIF หรือ PDF หรือใหญ่เกิน 10 MB)`, 'bad');
  };
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  type HintBill = { supplier: { name: string | null; tax_id: string | null }; lines: string[] };
  const hintBill = (r: Res): HintBill => ({ supplier: { name: r.bill.supplier.name || null, tax_id: r.bill.supplier.tax_id }, lines: r.lines.map((l) => l.description) });
  const fetchHints = async (bills: HintBill[]) => (await api.post<{ bills: Array<Array<AccountHint | null>> }>('/api/v1/gl/account-hints', { bills })).bills;
  /** บัญชีตั้งต้นของบรรทัด: แนวทางที่สอนไว้ → รหัสที่ AI แนะนำ (ยกเว้น "ไม่แน่ใจ") → ประวัติใบสำคัญ — บรรทัดที่ผู้ใช้เลือกเองไม่ทับ */
  const defaults = (r: Res, hints: Array<AccountHint | null>, prev?: { accounts: Array<string | null>; src: Src[] }) => {
    const accounts: Array<string | null> = [], src: Src[] = [];
    r.lines.forEach((l, j) => {
      if (prev?.src[j] === 'user') { accounts.push(prev.accounts[j] ?? null); src.push('user'); return; }
      const h = hints[j], ai = l.suggestion && l.suggestion.confidence !== 'low' && l.suggestion.account ? idOfNo(l.suggestion.account.split(' ')[0]) : null;
      const rule = h?.source === 'rule' ? idOfNo(h.account_no) : null, hist = h?.source === 'history' ? idOfNo(h.account_no) : null;
      const [acc, s] = rule ? [rule, 'rule' as const] : ai ? [ai, 'ai' as const] : hist ? [hist, 'history' as const] : [null, null];
      accounts.push(acc); src.push(s);
    });
    return { accounts, src };
  };
  /** แนวทางเปลี่ยน → แนะนำใหม่ทุกใบที่อ่านแล้ว (บรรทัดที่เลือกเองคงเดิม) */
  const rehint = async () => {
    const ok = items.filter((x) => x.status === 'ok' && x.res);
    if (!ok.length) return;
    try {
      const hs = await fetchHints(ok.map((x) => hintBill(x.res!)));
      const byKey = new Map(ok.map((x, i) => [x.key, hs[i] ?? []]));
      setItems((xs) => xs.map((x) => (byKey.has(x.key) && x.res ? { ...x, hints: byKey.get(x.key)!, ...defaults(x.res, byKey.get(x.key)!, x) } : x)));
    } catch (e) { setErr(e); }
  };
  const rules = useQuery({ queryKey: ['account-rules'], queryFn: () => api.get<{ rows: Rule[] }>('/api/v1/gl/account-rules') });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [teach, setTeach] = useState<Teach | null>(null);
  const [askMissing, setAskMissing] = useState(false);
  /** 📌 จำไว้: ผู้ขายนี้ (เลขผู้เสียภาษี / ชื่อ) หรือคำในรายการ → บัญชีที่เลือก */
  const openTeach = (x: Item, j: number) => {
    const b = x.res!.bill, tax = (b.supplier.tax_id ?? '').replace(/\D/g, ''), name = supplierCore(b.supplier.name), word = (x.res!.lines[j]?.description ?? '').trim().split(/\s+/).find((w) => w.length >= 2 && !/[\d.]/.test(w)) ?? '';
    // บิลหลายรายการที่ลงคนละบัญชี → ค่าเริ่มต้น = คำในรายการ (จำทั้งผู้ขายจะทับรายการอื่นของผู้ขายนี้ด้วย)
    const mixed = new Set(x.accounts.filter(Boolean)).size > 1 || (x.res!.lines.length > 1 && x.accounts.some((acc, k) => k !== j && acc && acc !== x.accounts[j]));
    const type: AccountRuleType = mixed && word ? 'K' : tax.length === 13 ? 'T' : name ? 'N' : 'K';
    setTeach({ type, text: type === 'T' ? tax : type === 'N' ? name : word, account_id: x.accounts[j] ?? null, note: b.supplier.name, tax, name, word });
  };
  const saveRule = async (t: { type: AccountRuleType; text: string; account_id: string | null; note?: string }) => {
    if (!t.account_id) { toast('เลือกเลขที่บัญชีก่อน', 'bad'); return false; }
    try {
      const r = await api.post<{ updated: boolean; match_text: string }>('/api/v1/gl/account-rules', { match_type: t.type, match_text: t.text, account_id: t.account_id, note: t.note || null });
      toast(r.updated ? `เปลี่ยนบัญชีของแนวทาง "${r.match_text}" แล้ว` : `จำแนวทาง "${r.match_text}" แล้ว — ใช้กับบิลถัดไปทันที`);
      await qc.invalidateQueries({ queryKey: ['account-rules'] });
      await rehint();
      return true;
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'bad'); return false; }
  };
  const delRule = async (id: string) => {
    try { await api.del(`/api/v1/gl/account-rules/${id}`); await qc.invalidateQueries({ queryKey: ['account-rules'] }); await rehint(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'bad'); }
  };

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
        // บัญชีเดบิตตั้งต้น: แนวทางที่สอนไว้ → รหัสที่ AI แนะนำ → ประวัติใบสำคัญของบริษัทนี้
        const hints = (await fetchHints([hintBill(r)]).catch(() => [[]]))[0] ?? [];
        const dft = defaults(r, hints);
        const flags: string[] = [];
        const sale = r.seller_check?.status === 'same' || r.seller_check?.status === 'misread';
        if (sale) flags.push('เป็นเอกสารขายของกิจการนี้ — ไม่ลงในสมุดนี้ (ติ๊กเองถ้าต้องการ)');
        if (r.bill.doc_kind === 'other') flags.push('AI ไม่แน่ใจว่าเป็นเอกสารซื้อขาย — ตรวจภาพ');
        if (r.buyer_check?.status === 'other') flags.push(r.buyer_check.message ?? 'ผู้ซื้อในบิลไม่ใช่กิจการนี้');
        setCost((c) => c.plus(d(r.usage.cost_usd)));
        patch(x.key, { status: 'ok', res: r, ...dft, hints, vatReg: vatCache.get(date), flags, include: !sale && r.bill.doc_kind !== 'other' && r.buyer_check?.status !== 'other' });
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
      // บิลจากกล่องบิล: เลขที่กลุ่มในแฟ้ม → บิล (นำเข้าแล้วบิลขึ้น "ลงแล้ว" + ไฟล์ไปเป็นไฟล์แนบของใบสำคัญ)
      const inbox = Object.fromEntries(chosen.filter((p) => p.x.inboxId && p.r.rows[0]?.group).map((p) => [p.r.rows[0]!.group!, p.x.inboxId!]));
      nav('/gl/journals/import', { state: { file: { name: f.file_name, data: `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${f.data}` }, inbox } });
    } catch (e) { setErr(e); }
  };
  const ready = chosen.length > 0 && !running && !!creditNo;
  /** ยังมีบรรทัดไม่มีเลขที่บัญชี → ถามก่อน (หน้านำเข้าจะไม่นับยอดบรรทัดนั้น ผลต่างไม่เป็นศูนย์) */
  const goImport = () => (missing > 0 ? setAskMissing(true) : void toImport());
  useHotkeys({ F9: ready && can('add') && !askMissing && !teach && !rulesOpen ? goImport : undefined, Escape: running ? undefined : () => nav(`/gl/journals${bookId ? `?book=${bookId}` : ''}`) }, [ready, running, bookId]);
  const waiting = items.filter((x) => x.status === 'wait' || x.status === 'error').length;

  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › ลงประจำวัน › AI อ่านบิล" title="AI อ่านบิลลงสมุดรายวัน"
        lead={<>เลือกบิลหลายใบหรือ<b>ทั้งโฟลเดอร์</b> → AI อ่านทีละใบ แยกชนิดเอกสาร ผู้ขาย VAT ภาษีหัก ณ ที่จ่าย และแนะนำบัญชีจากประวัติ → ตรวจบนจอ → <b>ดาวน์โหลด Excel ไปตรวจ</b> หรือ<b>ส่งไปหน้านำเข้า</b> (ลงบัญชีในสมุดรายวันโดยตรง ไม่ตั้งเจ้าหนี้) ·
          <b> VAT</b>: กิจการจด VAT ณ วันที่บิลและเป็นใบกำกับภาษีเต็มรูป = ภาษีซื้อเข้าแฟ้มภาษี · นอกนั้นรวม VAT ในค่าใช้จ่าย</>}
        actions={<>
          {can('add') && <button className="primary" disabled={!ready} onClick={goImport} title="สร้างแฟ้มแล้วไปหน้านำเข้า — ระบบตรวจเดบิต/เครดิต งวด อ้างอิงซ้ำ ก่อนลงบัญชี">ตรวจและนำเข้า {chosen.length ? `${chosen.length} ใบ` : ''} <kbd>F9</kbd></button>}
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
          <button onClick={() => nav('/gl/journals/bills')} title="บิลที่ทุกคนถ่ายส่งจากมือถือ แยกโฟลเดอร์ เดือน × หมวด">📥 กล่องบิล</button>
          {can('add') && <button className="primary" disabled={!waiting || running || !ai.data?.available} onClick={() => void readAll()}>🤖 อ่านด้วย AI {waiting ? `${waiting} ใบ` : ''}</button>}
          {running && <button onClick={() => { stop.current = true; }}>■ หยุด</button>}
          {!!items.length && !running && <button onClick={() => { items.forEach((x) => URL.revokeObjectURL(x.url)); setItems([]); setCost(d(0)); }}>ล้างรายการ</button>}
          <button onClick={() => setRulesOpen(true)} title="แนวทางลงบัญชีที่สอนไว้: ผู้ขาย / คำในรายการ → เลขที่บัญชี (ใช้ก่อนประวัติและ AI)">📘 แนวทางลงบัญชี {rules.data?.rows.length ? `(${rules.data.rows.length})` : ''}</button>
          {step && <span className="muted small">{step}</span>}
        </div>
        <p className="hint">
          {ai.data && !ai.data.available && <b className="warn-text">ยังใช้ AI อ่านบิลไม่ได้ — ตั้งที่ AI ช่วยงาน › AI อ่านบิล · </b>}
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
                  <td className="small">{l.description}<LineWhy src={x.src[j] ?? null} has={!!x.accounts[j]} hint={x.hints[j] ?? null} ai={l.suggestion ? `${l.suggestion.item.code} ${l.suggestion.reason}` : null} /></td>
                  <td><div className="ai-jnl-acc"><AccountCell value={x.accounts[j] ?? null} onChange={(a) => patch(x.key, { accounts: x.res!.lines.map((_, k) => (k === j ? a?.id ?? null : x.accounts[k] ?? null)), src: x.res!.lines.map((_, k) => (k === j ? 'user' : x.src[k] ?? null)) })} invalid={x.include && !x.accounts[j]} aria-label={`เลขที่บัญชี บรรทัด ${j + 1}`} />
                    {can('add') && <button type="button" className="icon-btn" disabled={!x.accounts[j]} onClick={() => openTeach(x, j)} title="จำไว้: ครั้งหน้าบิลของผู้ขายนี้ (หรือรายการที่มีคำนี้) ลงบัญชีนี้" aria-label={`จำบัญชี บรรทัด ${j + 1}`}>📌</button>}</div></td>
                  <td className="r"><Money v={r?.rows[j]?.debit ?? l.amount} /></td><td />
                </tr>)}
                {notes.length > 0 && <tr className="ai-jnl-note"><td /><td colSpan={5} className="small warn-text">⚠ {notes.join(' · ')}</td></tr>}
              </tbody>;
            })}
          </table>
        </div>
      </>}
      <KeyHints keys={[['F9', 'ตรวจและนำเข้า'], ['F4', 'ค้นหาเลขที่บัญชี'], ['Esc', 'กลับรายการ']]} />
      {askMissing && <Modal title="ยังมีบรรทัดที่ไม่มีเลขที่บัญชี" size="confirm" onClose={() => setAskMissing(false)} footer={<>
        <button onClick={() => { setAskMissing(false); void excel(); }}>⬇ Excel ไปแก้</button>
        <button onClick={() => { setAskMissing(false); void toImport(); }}>ไปหน้านำเข้าต่อ</button>
        <button className="primary" autoFocus onClick={() => { setAskMissing(false); setTimeout(() => (document.querySelector('.ai-jnl input.invalid, .ai-jnl [aria-invalid=true]') as HTMLInputElement | null)?.focus(), 50); }}>กลับไปใส่บัญชี</button>
      </>}>
        <p>ยังไม่มีเลขที่บัญชี <b>{missing}</b> บรรทัด — หน้านำเข้าจะไม่นับยอดบรรทัดเหล่านี้ (เดบิตไม่เท่าเครดิต) และนำเข้าไม่ได้จนกว่าจะใส่ครบ</p>
        <p className="hint">ใส่บนหน้าจอนี้ (กด 📌 จำไว้ ครั้งหน้าระบบแนะนำให้เอง) หรือดาวน์โหลด Excel ไปแก้แล้วนำเข้าที่ "นำเข้า Excel" — ระบบเรียนรู้จากบัญชีที่ลงจริงทั้งสองทาง</p>
      </Modal>}
      {teach && <Modal title="📌 จำการลงบัญชีนี้" size="confirm" onClose={() => setTeach(null)} footer={<>
        <button onClick={() => setTeach(null)}>ยกเลิก</button>
        <button className="primary" autoFocus onClick={async () => { if (await saveRule(teach)) setTeach(null); }}>จำไว้</button>
      </>}>
        <div className="ai-jnl-teach">
          {teach.tax.length === 13 && <label><input type="radio" checked={teach.type === 'T'} onChange={() => setTeach({ ...teach, type: 'T', text: teach.tax })} /> ผู้ขายเลขผู้เสียภาษี <b className="mono">{teach.tax}</b> ({teach.note}) ทุกรายการ</label>}
          {teach.name && <label><input type="radio" checked={teach.type === 'N'} onChange={() => setTeach({ ...teach, type: 'N', text: teach.name })} /> ผู้ขายที่ชื่อมีคำ</label>}
          <label><input type="radio" checked={teach.type === 'K'} onChange={() => setTeach({ ...teach, type: 'K', text: teach.word })} /> รายการในบิลที่มีคำ (ผู้ขายใดก็ได้)</label>
          {teach.type !== 'T' && <input value={teach.text} onChange={(e) => setTeach({ ...teach, text: e.target.value })} aria-label="คำที่ให้จำ" maxLength={120} />}
          <label className="ai-jnl-teach-acc">ลงบัญชี<AccountCell value={teach.account_id} onChange={(a) => setTeach({ ...teach, account_id: a?.id ?? null })} aria-label="บัญชีที่ให้จำ" /></label>
          <p className="hint">แนวทางใช้ก่อนประวัติและ AI · คำในรายการใช้ก่อนผู้ขาย · สอนซ้ำ = เปลี่ยนบัญชี · ดู/ลบได้ที่ 📘 แนวทางลงบัญชี</p>
        </div>
      </Modal>}
      {rulesOpen && <RulesDialog rows={rules.data?.rows ?? []} canEdit={can('add')} onClose={() => setRulesOpen(false)} onAdd={saveRule} onDelete={delRule} />}
    </div>
  );
}

/** ที่มาของบัญชีที่แนะนำในบรรทัด (ให้ผู้ใช้รู้ว่าทำไมระบบเลือกบัญชีนี้) */
function LineWhy({ src, has, hint, ai }: { src: Src; has: boolean; hint: AccountHint | null; ai: string | null }) {
  if (src === 'user') return has ? <span className="muted"> · เลือกเอง</span> : null;
  if ((src === 'rule' || src === 'history') && hint) return <span className={src === 'rule' ? 'ai-jnl-rule' : 'muted'}> · {hint.reason}</span>;
  if (src === 'ai' && ai) return <span className="muted"> · แนะนำ {ai}</span>;
  return hint ? <span className="muted"> · {hint.reason} ({hint.account_no})</span> : null;
}

/** 📘 แนวทางลงบัญชีของบริษัท: ดู · เพิ่ม · ลบ */
function RulesDialog({ rows, canEdit, onClose, onAdd, onDelete }: { rows: Rule[]; canEdit: boolean; onClose: () => void;
  onAdd: (t: { type: AccountRuleType; text: string; account_id: string | null; note?: string }) => Promise<boolean>; onDelete: (id: string) => Promise<void> }) {
  const [f, setF] = useState<{ type: AccountRuleType; text: string; account_id: string | null; note: string }>({ type: 'K', text: '', account_id: null, note: '' });
  const [q, setQ] = useState('');
  const shown = rows.filter((r) => !q || `${r.match_text} ${r.account_no} ${r.account_name} ${r.note ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return <Modal title="📘 แนวทางลงบัญชีของบริษัท" size="wide" onClose={onClose} footer={<button onClick={onClose}>ปิด <kbd>Esc</kbd></button>}>
    <p className="hint">สอนระบบว่าบิลแบบไหนลงบัญชีอะไร — AI อ่านบิลใช้แนวทางก่อนประวัติและก่อน AI เดา · ระบบเรียนรู้จากใบสำคัญที่ลงจริงด้วย (รวมที่แก้ใน Excel แล้วนำเข้า) · แนวทางแยกตามบริษัท</p>
    {canEdit && <div className="ai-jnl-rule-add">
      <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as AccountRuleType })} aria-label="ชนิดแนวทาง">
        {(['K', 'N', 'T'] as const).map((t) => <option key={t} value={t}>{ACCOUNT_RULE_LABEL[t]}</option>)}
      </select>
      <input value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder={f.type === 'T' ? 'เลขผู้เสียภาษี 13 หลัก' : 'เช่น LAZADA, ค่าไฟฟ้า, ถ่าน'} aria-label="คำหรือเลขผู้เสียภาษี" maxLength={120} />
      <AccountCell value={f.account_id} onChange={(a) => setF({ ...f, account_id: a?.id ?? null })} aria-label="บัญชีของแนวทาง" />
      <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="หมายเหตุ" aria-label="หมายเหตุแนวทาง" maxLength={200} />
      <button className="primary" disabled={!f.text.trim() || !f.account_id} onClick={async () => { if (await onAdd(f)) setF({ ...f, text: '', note: '' }); }}>+ เพิ่ม</button>
    </div>}
    {rows.length > 8 && <input className="ai-jnl-rule-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาแนวทาง" aria-label="ค้นหาแนวทาง" />}
    <div className="table-wrap"><table className="grid">
      <thead><tr><th style={{ width: 170 }}>ชนิด</th><th>เลขผู้เสียภาษี / คำ</th><th style={{ width: 260 }}>บัญชี</th><th>หมายเหตุ</th>{canEdit && <th style={{ width: 70 }} />}</tr></thead>
      <tbody>{shown.length ? shown.map((r) => <tr key={r.id}>
        <td>{ACCOUNT_RULE_LABEL[r.match_type]}</td><td className={r.match_type === 'T' ? 'mono' : undefined}>{r.match_text}</td>
        <td><span className="mono">{r.account_no}</span> {r.account_name}</td><td className="small muted">{r.note}</td>
        {canEdit && <td><button className="icon-btn" onClick={() => void onDelete(r.id)} title="ลบแนวทางนี้" aria-label={`ลบแนวทาง ${r.match_text}`}>🗑</button></td>}
      </tr>) : <tr><td colSpan={canEdit ? 5 : 4} className="muted">ยังไม่มีแนวทาง — กด 📌 ข้างเลขที่บัญชีในบิลที่อ่านแล้ว หรือเพิ่มด้านบน</td></tr>}</tbody>
    </table></div>
  </Modal>;
}
