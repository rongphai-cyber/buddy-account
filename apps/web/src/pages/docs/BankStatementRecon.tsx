import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, BANK_TXN_TYPES, bankTxnType, d, endOfMonth, formatDate, MATCH_CONFIDENCE_TH, MATCH_KIND_TH, type MatchConfidence, type StatementMapping, type XlsxCell, type XlsxOutSheet, type YearSystem } from '@buddy/core';
import { api } from '../../api';
import { useCan, useSession } from '../../session';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, InfoTip, KeyHints, Modal, Money, MoneyInput, navKey, Pill, Tabs, toast, toastError, useHotkeys, useYearSystem } from '../../ui';
import { readBase64 } from '../tools/TradeImport';
import { downloadXlsx, ExcelButton } from '../../components/ExcelExport';
import { AccountCell } from '../../components/AccountCell';
import { PdfPasswordError, readStatementPdf } from '../../pdfStatement';
import { RangePicks } from '../../RangePicks';

/**
 * กระทบยอดอัตโนมัติจาก Bank statement (HANDOFF 229 · เจ้าของ 01/12/2569 ระยะที่ 1 Excel/CSV)
 * นำเข้าแฟ้มจากธนาคาร (จับคู่คอลัมน์ · ตรวจยอดคงเหลือ · ข้ามรายการซ้ำ) → ระบบเสนอคู่ (ยอดตรง ±วัน · รวมรายวัน KShop/แม่มณี/wallet · หนึ่งยอด = หลายใบเสร็จ · เลขที่เช็ค)
 * → ผู้ใช้ติ๊กยืนยัน / จับคู่เอง · รายการค่าธรรมเนียม ดอกเบี้ย ฯลฯ ที่ยังไม่บันทึก = ปุ่มเสนอใบสำคัญ (ผู้ใช้บันทึกเอง — ระบบไม่สร้างเอกสารเอง)
 */
type StmtLine = { id: string; txn_date: string; txn_time: string | null; description: string; txn_type: string; type_th: string; type_source: string; group_daily: boolean; counterparty: string | null;
  reference: string | null; withdrawal: string; deposit: string; balance: string | null; amount: string; match_id: string | null; suggest: boolean; earlier: boolean; booked_later?: boolean };
type BookLine = { id: string; journal_id: string; voucher_no: string; voucher_date: string; description: string | null; debit: string; credit: string; source_doc_no: string | null; reference: string | null;
  bank_cleared_date: string | null; amount: string; cheques: string[]; match_id: string | null; cleared_later?: boolean };
type MatchRow = { id: string; kind: string; confidence: MatchConfidence | null; auto: boolean; cleared_date: string; stmt_amount: string; book_amount: string; difference: string; reason: string | null;
  created_by_name: string | null; stmt: StmtLine[]; book: BookLine[] };
type Proposal = { kind: 'exact' | 'cheque' | 'group' | 'split'; stmt_ids: string[]; book_ids: string[]; amount: string; confidence: MatchConfidence; auto: boolean; date_gap: number; note: string };
type Report = { book_balance: string; deposits_in_transit: string; outstanding_payments: string; bank_only_deposits: string; bank_only_withdrawals: string; match_differences: string;
  statement_balance: string | null; adjusted_book: string; expected_statement: string; difference: string | null;
  /** ยอดต้นงวด และผลต่างแยก ยกมาจากก่อนงวด / ของงวดนี้ (null = ไม่รู้ยอดธนาคารต้นงวด) */
  book_opening: string; statement_opening: string | null; carried_difference: string | null; period_difference: string | null };
type Recon = { bank: { id: string; code: string; name: string; account_number: string | null }; from: string; to: string; carry_from: string; match_days: number; auto_accept: boolean; daily_total: boolean;
  matched: MatchRow[]; bank_only: StmtLine[]; book_only: BookLine[]; book_candidates: BookLine[]; proposals: Proposal[]; statement_balance_source: 'keyed' | 'file' | null;
  file_balance: string | null; file_balance_date: string | null; report: Report; truncated: boolean };
type Rule = { id: string; seq: number; contains: string | null; direction: 'D' | 'W' | null; amount_min: string | null; amount_max: string | null; txn_type: string; gl_account_id: string | null;
  account_no: string | null; account_name: string | null; group_daily: boolean; status: string; remark: string | null; bank_account_id: string | null; bank_code: string | null };
type Imp = { id: string; file_name: string; period_from: string; period_to: string; row_count: number; imported_count: number; duplicate_count: number; balance_errors: number;
  opening_balance: string | null; closing_balance: string | null; created_at: string; created_by_name: string | null; matched: number; lines: number; source: string };
type Setup = { template: { mapping: StatementMapping | null } | null; match_days: number; auto_accept: boolean; daily_total: boolean; rules: Rule[]; imports: Imp[] };

const CONF_TONE: Record<MatchConfidence, 'n' | 'c' | 'd'> = { high: 'n', medium: 'c', low: 'd' };
const SOURCE_TH: Record<string, string> = { R: 'ตามกฎของบริษัท', K: 'ตามคำในรายการ', O: 'เลขบัญชีของบริษัท', M: 'ผู้ใช้เลือก', D: 'ไม่รู้ประเภท' };
const amtOf = (x: { amount: string }) => d(x.amount);
const sumOf = (xs: Array<{ amount: string }>) => xs.reduce((t, x) => t.plus(amtOf(x)), d(0));
/** รวมรายการค้างจากเดือนก่อน = วันเริ่มรายการค้างก่อนวันเริ่มงวด */
const withOld = (x: Recon) => x.carry_from !== x.from && [x.carry_from, x.from].sort()[0] === x.carry_from;
const OLD_HINT = ' (ติ๊ก รวมรายการค้างจากเดือนก่อน เพื่อดูรายการที่ยังไม่จับคู่)';
const OLD_FROM = 'รวมรายการค้างตั้งแต่';
/** ข้อที่ใช้จับคู่ (ข้อความสั้นบนแท็บคู่ที่ระบบเสนอ) */
function ruleNote(x: Recon) {
  const near = x.match_days ? `วันที่ห่างได้ไม่เกิน ${x.match_days} วัน` : 'เฉพาะวันที่ตรงกัน';
  return x.daily_total ? `${near} · ${'เทียบยอดรวมทั้งวัน'}` : near;
}
/** มีผลต่างยกมาจากก่อนงวด (ไม่เป็น 0) = แสดงแยก ยกมา / ของงวดนี้ (เจ้าของ 16/12/2569) */
const hasCarry = (r: Report) => r.carried_difference !== null && r.period_difference !== null && !d(r.carried_difference).isZero();
const STEP_HELP: Record<string, string> = {
  import: 'กด ⬆ นำเข้า Bank statement แล้วเลือกแฟ้ม Excel/CSV/PDF ที่ดาวน์โหลดจากธนาคาร',
  proposals: 'ตรวจคู่ที่ระบบเสนอทีละแถว เอาติ๊กออกคู่ที่ไม่ใช่ แล้วกด ยืนยันที่เลือก (F9)',
  open: 'ติ๊กรายการธนาคาร (ซ้าย) กับรายการในบัญชี (ขวา) ที่เป็นเรื่องเดียวกัน แล้วกด จับคู่ที่เลือก (F9) · รายการที่บัญชียังไม่บันทึก กด เสนอใบสำคัญ',
  report: 'กด 🔄 ปรับปรุงการกระทบยอด แล้วดูรายงานกระทบยอด — ผลต่างของงวดนี้ควรเป็น 0.00 · พิมพ์ Alt+P หรือส่งออก Excel',
};
/** แถบขั้นตอน ① นำเข้า → ② ยืนยันคู่ที่ระบบเสนอ → ③ จับคู่เอง → ④ ดูรายงาน (เจ้าของ 16/12/2569 "ต้องคลิกตรงไหน ให้ชัดเจนเป็นขั้นตอน") */
function ReconSteps({ x, imports, openCount, view, dirty, canEdit, onImport, onView, onReport }: { x: Recon; imports: number; openCount: number; view: string; dirty: boolean; canEdit: boolean;
  onImport: () => void; onView: (v: string) => void; onReport: () => void }) {
  const diff = x.report.period_difference ?? x.report.difference;
  const steps = [
    { key: 'import', label: 'นำเข้า Bank statement', count: imports ? `${imports} แฟ้ม` : '', done: imports > 0, go: canEdit ? onImport : undefined },
    { key: 'proposals', label: 'ยืนยันคู่ที่ระบบเสนอ', count: String(x.proposals.length), done: imports > 0 && !x.proposals.length, go: () => onView('proposals') },
    { key: 'open', label: 'จับคู่เองที่เหลือ', count: String(openCount), done: imports > 0 && !openCount, go: () => onView('open') },
    { key: 'report', label: 'ปรับปรุงและดูรายงาน', count: '', done: !dirty && diff !== null && d(diff).isZero(), go: onReport },
  ];
  const active = steps.find((st) => st.key === view)?.key ?? (steps.find((st) => !st.done) ?? steps[3]!).key;
  return (
    <div className="bsr-steps no-print" data-testid="recon-steps">
      <ol>
        {steps.map((st, i) => (
          <li key={st.key}>
            <button type="button" className={cx('bsr-step', st.key === active && 'on', st.done && 'done')} disabled={!st.go} onClick={st.go} aria-current={st.key === active ? 'step' : undefined}>
              <span className="n">{st.done ? '✓' : i + 1}</span> {st.label}{st.count && <span className="c">{st.count}</span>}
            </button>
          </li>
        ))}
      </ol>
      <p className="small">ขั้นที่ {steps.findIndex((st) => st.key === active) + 1}: {STEP_HELP[active]}</p>
    </div>
  );
}
const textHit = (q: string, ...xs: Array<string | null | undefined>) => !q || xs.some((x) => (x ?? '').toLowerCase().includes(q));

export function BankStatementRecon({ bank }: { bank: string }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const can = useCan('FI.BK.REC');
  const { me } = useSession();
  const wd = me?.work_date ?? new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(`${wd.slice(0, 7)}-01`);
  const [to, setTo] = useState(endOfMonth(wd));
  // กระทบเฉพาะงวดที่เลือก (เจ้าของ 15/12/2569 "เลือกแค่เดือน พ.ย. รายการค้างไม่ต้องแสดง") · ติ๊ก = รวมรายการค้างที่ยังไม่จับคู่จากเดือนก่อน (ตั้งแต่ใบแจ้งยอดแรกที่นำเข้า)
  const [oldOpen, setOldOpen] = useState(false);
  const carryOf = (f: string, all: boolean) => (all ? '' : f);
  const carry = carryOf(from, oldOpen);
  const [view, setView] = useState('open');
  const [err, setErr] = useState<unknown>(null);
  const [upload, setUpload] = useState(false);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selS, setSelS] = useState<Set<string>>(new Set());
  const [selB, setSelB] = useState<Set<string>>(new Set());
  const [selP, setSelP] = useState<Set<number>>(new Set());
  const [reasonAsk, setReasonAsk] = useState(false);
  const [reason, setReason] = useState('');
  const [typeEdit, setTypeEdit] = useState<StmtLine | null>(null);
  const [ruleDraft, setRuleDraft] = useState<Partial<Rule> | null>(null);
  const [unmatchAsk, setUnmatchAsk] = useState<MatchRow | null>(null);
  const [delImp, setDelImp] = useState<Imp | null>(null);
  const [q, setQ] = useState('');
  const [typeF, setTypeF] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [linesImp, setLinesImp] = useState('');
  // ผลกระทบยอดคำนวณเมื่อเปิดหน้า และเมื่อกด 🔄 ปรับปรุงการกระทบยอด (เจ้าของ 04/12/2569 "เพื่อไม่ให้โปรแกรมทำงานช้า ให้มีปุ่มเพื่อ Update การ reconcile ใหม่เอง")
  // เปลี่ยนวันที่ในช่อง / แก้วิธีจับคู่ = ยังไม่คำนวณ (ปุ่มช่วงวันที่ด่วน ◀ ▶ ติ๊กรายการค้าง = คำนวณทันที) · จับคู่/ยกเลิกการจับคู่ = ย้ายรายการบนจอทันที (ไม่คำนวณทั้งชุดใหม่) · ◀ ▶ นำเข้าแฟ้ม จับคู่อัตโนมัติ = คำนวณใหม่
  const [applied, setApplied] = useState({ from, to, carry, n: 0 });
  const r = useQuery({ enabled: !!bank, queryKey: ['bank-stmt-recon', bank, applied], staleTime: Infinity, gcTime: 0,
    queryFn: async () => {
      const t0 = performance.now();
      const res = await api.get<Recon>('/api/v1/bank-statements/recon', { bank_account_id: bank, from: applied.from, to: applied.to, ...(applied.carry ? { carry_from: applied.carry } : {}) });
      return { res, at: new Date(), ms: performance.now() - t0 };
    } });
  const setup = useQuery({ enabled: !!bank, queryKey: ['bank-stmt-setup', bank], queryFn: () => api.get<Setup>('/api/v1/bank-statements/setup', { bank_account_id: bank }) });
  const [x, setX] = useState<Recon | undefined>();
  const [stale, setStale] = useState(false);
  const exportAfter = useRef(false);
  useEffect(() => { setX(undefined); }, [bank]);
  // เปิดหน้า/เปลี่ยนบัญชี: มีคู่ที่ระบบเสนอ = เริ่มที่ขั้นที่ 2 (ยืนยันคู่ที่ระบบเสนอ) ก่อนจับคู่เอง (เจ้าของ 16/12/2569)
  const firstView = useRef(true);
  useEffect(() => { firstView.current = true; }, [bank]);
  useEffect(() => { if (x && firstView.current) { firstView.current = false; if (x.proposals.length) setView('proposals'); } }, [x]);
  useEffect(() => {
    if (!r.data) return;
    setX(r.data.res); setStale(false);
    if (exportAfter.current) { exportAfter.current = false; exportExcel(r.data.res, r.data.at); }
  }, [r.data]);
  const rangeDirty = applied.from !== from || applied.to !== to || applied.carry !== carry;
  const dirty = rangeDirty || stale;
  const clearSel = () => { setSelS(new Set()); setSelB(new Set()); setSelP(new Set()); };
  /** คำนวณผลกระทบยอดใหม่ (ช่วงที่ส่งมา หรือช่วงในช่องวันที่) */
  const update = (p?: { from: string; to: string; carry?: string }) => { clearSel(); setApplied((o) => ({ from: p?.from ?? from, to: p?.to ?? to, carry: p?.carry ?? carryOf(p?.from ?? from, oldOpen), n: o.n + 1 })); };
  /** ปุ่มช่วงวันที่ด่วน / ติ๊กรายการค้าง = คำนวณใหม่ทันที (docs/18) */
  const quickRange = (nf: string, nt: string) => { setFrom(nf); setTo(nt); update({ from: nf, to: nt }); };
  const toggleOld = (v: boolean) => { setOldOpen(v); update({ from, to, carry: carryOf(from, v) }); };
  /** หลังงานที่เปลี่ยนข้อมูลหลายรายการ (นำเข้า ลบแฟ้ม จับคู่อัตโนมัติ): คำนวณใหม่ช่วงเดิม */
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); void qc.invalidateQueries({ queryKey: ['bank-recon'] }); update(applied); };
  useEffect(() => { clearSel(); }, [bank]);
  // คู่ที่มั่นใจสูง/ควรตรวจ ติ๊กไว้ให้ก่อน (ผู้ใช้เอาออกได้) · มีหลายตัวเลือก = ไม่ติ๊ก
  useEffect(() => { if (x) setSelP(new Set(x.proposals.map((p, i) => (p.confidence !== 'low' ? i : -1)).filter((i) => i >= 0))); }, [x]);
  const shift = (n: number) => { const f = addMonths(from, n); const nf = `${f.slice(0, 7)}-01`, nt = endOfMonth(f); setFrom(nf); setTo(nt); update({ from: nf, to: nt }); };
  const ys = useYearSystem();
  const exportExcel = (data: Recon, at: Date) => downloadXlsx(`กระทบยอด ${data.bank.code} ${formatDate(data.from, ys)}-${formatDate(data.to, ys)}`.replace(/\//g, '.'), reconWorkbook(data, me?.company?.name_th ?? '', ys, at, me?.user.display_name ?? ''));
  /** ส่งออกทุกแท็บ — มีการเปลี่ยนแปลงหลังคำนวณ = ปรับปรุงก่อนแล้วส่งออก */
  const exportAll = () => {
    if (!x || !r.data) return;
    if (dirty) { exportAfter.current = true; toast('กำลังปรับปรุงการกระทบยอดก่อนส่งออก Excel…'); update(); return; }
    exportExcel(x, r.data.at);
  };
  /** ย้ายรายการบนจอทันทีหลังจับคู่สำเร็จ (ตัวเลขสรุปและคู่ที่ระบบเสนอ ปรับปรุงเมื่อกด 🔄) */
  const localMatch = (id: string, ss: StmtLine[], bs: BookLine[], kind: string, confidence: MatchConfidence | null, why: string | null) => {
    if (!ss.length || !bs.length) return;
    const sIds = new Set(ss.map((s) => s.id)), bIds = new Set(bs.map((b) => b.id));
    const sAmt = sumOf(ss), bAmt = sumOf(bs);
    const cleared = ss.reduce((m, s) => (s.txn_date > m ? s.txn_date : m), ss[0]!.txn_date);
    const row: MatchRow = { id, kind, confidence, auto: false, cleared_date: cleared, stmt_amount: sAmt.toFixed(2), book_amount: bAmt.toFixed(2), difference: sAmt.minus(bAmt).toFixed(2), reason: why,
      created_by_name: me?.user.display_name ?? null, stmt: ss.map((s) => ({ ...s, match_id: id })), book: bs.map((b) => ({ ...b, match_id: id, bank_cleared_date: cleared })) };
    setX((o) => o && { ...o, bank_only: o.bank_only.filter((s) => !sIds.has(s.id)), book_only: o.book_only.filter((b) => !bIds.has(b.id)), book_candidates: o.book_candidates.filter((b) => !bIds.has(b.id)),
      proposals: o.proposals.filter((p) => !p.stmt_ids.some((i) => sIds.has(i)) && !p.book_ids.some((i) => bIds.has(i))),
      matched: [...o.matched, row].sort((a, b) => a.cleared_date.localeCompare(b.cleared_date)) });
    setStale(true);
  };
  const localUnmatch = (m: MatchRow) => {
    setX((o) => o && { ...o, matched: o.matched.filter((y) => y.id !== m.id),
      bank_only: [...o.bank_only, ...m.stmt.filter((s) => s.txn_date >= o.carry_from && s.txn_date <= o.to).map((s) => ({ ...s, match_id: null, booked_later: false }))]
        .sort((a, b) => a.txn_date.localeCompare(b.txn_date) || (a.txn_time ?? '').localeCompare(b.txn_time ?? '')),
      book_only: [...o.book_only, ...m.book.filter((b) => b.voucher_date >= o.carry_from && b.voucher_date <= o.to).map((b) => ({ ...b, match_id: null, bank_cleared_date: null, cleared_later: false }))],
      book_candidates: [...o.book_candidates, ...m.book.map((b) => ({ ...b, match_id: null, bank_cleared_date: null }))] });
    setStale(true);
  };

  const q2 = q.trim().toLowerCase();
  const amountQ = q2.replace(/[,฿\s]/g, '');
  const hitAmount = (a: string) => !!amountQ && /^\d+(\.\d+)?$/.test(amountQ) && d(a).abs().eq(d(amountQ));
  const bankOnly = (x?.bank_only ?? []).filter((s) => (!typeF || s.txn_type === typeF) && (textHit(q2, s.description, s.counterparty, s.reference, s.type_th) || hitAmount(s.amount)));
  // รายการในบัญชีที่จับคู่ได้: ค้างในช่วง + หลังวันสิ้นงวด (ธนาคารบันทึกก่อน) · ก่อนช่วง (ย้อนหลัง 90 วัน) แสดงเมื่อติ๊ก/ค้นหา
  const bookOnly = (x?.book_only ?? []).filter((b) => !b.cleared_later).concat((x?.book_candidates ?? []).filter((b) => !(x?.book_only ?? []).some((o) => o.id === b.id) && (showOld || !!q2 || b.voucher_date > x!.to)))
    .filter((b) => textHit(q2, b.description, b.voucher_no, b.source_doc_no, b.reference) || hitAmount(b.amount))
    .sort((a, b) => a.voucher_date.localeCompare(b.voucher_date) || a.voucher_no.localeCompare(b.voucher_no));
  const stmtById = useMemo(() => new Map([...(x?.bank_only ?? []), ...(x?.matched ?? []).flatMap((m) => m.stmt)].map((s) => [s.id, s])), [x]);
  const bookById = useMemo(() => new Map([...(x?.book_only ?? []), ...(x?.book_candidates ?? []), ...(x?.matched ?? []).flatMap((m) => m.book)].map((b) => [b.id, b])), [x]);
  const pickedS = [...selS].map((id) => stmtById.get(id)).filter((s): s is StmtLine => !!s);
  const pickedB = [...selB].map((id) => bookById.get(id)).filter((b): b is BookLine => !!b);
  const diff = sumOf(pickedS).minus(sumOf(pickedB));

  const doMatch = async (why: string | null) => {
    if (busy || !pickedS.length || !pickedB.length) return;
    setBusy(true); setErr(null);
    try {
      const res = await api.post<{ id: string }>('/api/v1/bank-statements/match', { bank_account_id: bank, statement_line_ids: pickedS.map((s) => s.id), gl_line_ids: pickedB.map((b) => b.id), kind: 'manual', reason: why });
      toast(`จับคู่แล้ว — ธนาคาร ${pickedS.length} รายการ กับบัญชี ${pickedB.length} รายการ`);
      localMatch(res.id, pickedS, pickedB, 'manual', null, why);
      // จับคู่เองรายการเดียว: เสนอให้จำเป็นกฎ (ครั้งหน้าจัดประเภทให้เอง)
      if (pickedS.length === 1 && pickedS[0]!.type_source !== 'R') offerRule(pickedS[0]!);
      setReasonAsk(false); setReason(''); setSelS(new Set()); setSelB(new Set());
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const tryMatch = () => { if (!pickedS.length || !pickedB.length) { toast('เลือกรายการธนาคาร (ซ้าย) และรายการในบัญชี (ขวา) อย่างน้อยฝั่งละ 1 รายการ', 'warn'); return; } if (diff.isZero()) void doMatch(null); else setReasonAsk(true); };
  const acceptProposals = async () => {
    const ps = (x?.proposals ?? []).filter((_, i) => selP.has(i));
    if (busy || !ps.length) return;
    setBusy(true); setErr(null);
    let n = 0;
    try {
      for (const p of ps) {
        const res = await api.post<{ id: string }>('/api/v1/bank-statements/match', { bank_account_id: bank, statement_line_ids: p.stmt_ids, gl_line_ids: p.book_ids, kind: p.kind, confidence: p.confidence });
        localMatch(res.id, p.stmt_ids.map((id) => stmtById.get(id)).filter((s): s is StmtLine => !!s), p.book_ids.map((id) => bookById.get(id)).filter((b): b is BookLine => !!b), p.kind, p.confidence, null);
        n++;
      }
      toast(`ยืนยันการจับคู่ ${n} คู่แล้ว`);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const autoMatch = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { const res = await api.post<{ matched: number }>('/api/v1/bank-statements/auto-match', { bank_account_id: bank, from: applied.from, to: applied.to, ...(applied.carry ? { carry_from: applied.carry } : {}) }); toast(res.matched ? `จับคู่อัตโนมัติ ${res.matched} คู่ (ยอดตรง วันที่ตรง ไม่มีตัวเลือกอื่น)` : 'ไม่มีคู่ที่มั่นใจสูงพอจะจับคู่อัตโนมัติ — ดูแท็บ คู่ที่ระบบเสนอ', res.matched ? 'ok' : 'warn'); refresh(); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const unmatch = async (m: MatchRow) => {
    setErr(null);
    try { await api.post(`/api/v1/bank-statements/matches/${m.id}/unmatch`); toast('ยกเลิกการจับคู่แล้ว — รายการกลับไปที่ยังไม่จับคู่'); setUnmatchAsk(null); localUnmatch(m); } catch (e) { setErr(e); }
  };
  const offerRule = (s: StmtLine) => {
    const words = s.description.replace(/\d[\d,./:-]*/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
    setRuleDraft({ contains: words || s.description.slice(0, 40), direction: d(s.amount).isNeg() ? 'W' : 'D', txn_type: s.txn_type, group_daily: s.group_daily, seq: 100, status: 'A' });
  };
  const openPeriod = (i: Imp) => { const f = String(i.period_from).slice(0, 10), t = String(i.period_to).slice(0, 10); setFrom(f); setTo(t); update({ from: f, to: t }); setView('open'); };
  const suggest = (s: StmtLine) => nav(`/gl/journals/new?bank_line=${s.id}&n=${Date.now()}`);
  const toggle = (set: Set<string>, id: string, on: (n: Set<string>) => void) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); on(n); };

  useHotkeys({
    F9: can('edit') ? () => (view === 'proposals' ? void acceptProposals() : view === 'open' ? tryMatch() : undefined) : undefined,
    Insert: can('edit') && bank ? () => setUpload(true) : undefined,
    'Alt+P': view === 'report' ? () => window.print() : undefined,
    'Alt+U': bank ? () => update() : undefined,
  }, [view, selS, selB, selP, x, bank, from, to, carry]);

  const rep = x?.report;
  const diffZero = !!rep?.difference && d(rep.difference).isZero();
  const openCount = (x?.bank_only.length ?? 0) + (x?.book_only.filter((b) => !b.cleared_later).length ?? 0);
  const tabs = [
    { key: 'open', label: 'ยังไม่จับคู่', badge: openCount || undefined },
    { key: 'proposals', label: 'คู่ที่ระบบเสนอ', badge: x?.proposals.length || undefined },
    { key: 'matched', label: 'จับคู่แล้ว', badge: x?.matched.length || undefined },
    { key: 'report', label: 'รายงานกระทบยอด' },
    { key: 'lines', label: 'รายการจากธนาคาร (แฟ้ม)' },
    { key: 'imports', label: 'แฟ้มที่นำเข้า', badge: setup.data?.imports.length || undefined },
  ];
  return (
    <>
      <div className="toolbar no-print">
        <label>ตั้งแต่วันที่ <DateInput value={from} onChange={(v) => setFrom(v)} /></label>
        <label>ถึงวันที่ <DateInput value={to} onChange={(v) => setTo(v)} /></label>
        <span className="seg"><button type="button" onClick={() => shift(-1)} title="เดือนก่อน">◀</button><button type="button" onClick={() => shift(1)} title="เดือนถัดไป">▶</button></span>
        <RangePicks from={from} to={to} onChange={(v) => quickRange(v.from, v.to)} />
        <label className="inline chk" title="ไม่ติ๊ก = กระทบเฉพาะรายการในช่วงวันที่ที่เลือก · ติ๊ก = รวมรายการที่ยังไม่จับคู่จากเดือนก่อน (ตั้งแต่ใบแจ้งยอดแรกที่นำเข้า) เพื่อดูว่าค้างอะไรอยู่"><input type="checkbox" checked={oldOpen} onChange={(e) => toggleOld(e.target.checked)} disabled={!bank || r.isFetching} /> รวมรายการค้างจากเดือนก่อน</label>
        <button className={cx(dirty && 'primary')} disabled={!bank || r.isFetching} onClick={() => update()} title="คำนวณผลกระทบยอดใหม่ตามช่วงวันที่ กฎ และค่าการจับคู่ล่าสุด (Alt+U)">
          {r.isFetching ? '⏳ กำลังคำนวณ…' : '🔄 ปรับปรุงการกระทบยอด'} <kbd>Alt+U</kbd></button>
        {can('edit') && <button className="primary" disabled={!bank} onClick={() => setUpload(true)} title="นำเข้าแฟ้ม Excel/CSV/PDF จากธนาคาร (Insert)">⬆ นำเข้า Bank statement <kbd>Ins</kbd></button>}
        {can('edit') && <button disabled={!x || busy || rangeDirty} onClick={() => void autoMatch()} title={rangeDirty ? 'ช่วงวันที่เปลี่ยนแล้ว — กด 🔄 ปรับปรุงการกระทบยอด ก่อน' : 'ยืนยันคู่ที่ยอดเงินตรง วันที่ตรงกัน ไม่มีตัวเลือกอื่น หรือเลขที่เช็คตรง (คู่อื่นดูแท็บ คู่ที่ระบบเสนอ)'}>⚡ จับคู่อัตโนมัติ</button>}
        <button disabled={!bank} onClick={() => setSettings(true)} title="ดู/เปิดปิดวิธีจับคู่: ยอดตรงวันที่ตรง · ยอดตรงวันที่ห่างกันไม่เกินกี่วัน · ยอดรวมทั้งวัน">⚙ วิธีจับคู่รายการ</button>
        <button disabled={!x || r.isFetching || !can('print')} onClick={exportAll} title={can('print') ? 'ส่งออกทุกแท็บเป็นแฟ้ม Excel: สรุปกระทบยอด · ธนาคารยังไม่จับคู่ · บัญชียังไม่จับคู่ · คู่ที่ระบบเสนอ · จับคู่แล้ว' : 'ไม่มีสิทธิ์พิมพ์ของเมนูนี้ — ขอสิทธิ์จากผู้ดูแลระบบ'}>📊 ส่งออก Excel (ทุกแท็บ)</button>
      </div>
      <ErrorBox error={err ?? r.error ?? setup.error} />
      {x && r.data && <p className="muted small no-print" data-testid="recon-calc">คำนวณเมื่อ {r.data.at.toLocaleTimeString('th-TH')} · ใช้เวลา {(r.data.ms / 1000).toFixed(2)} วินาที · งวด <DateText v={x.from} /> – <DateText v={x.to} /></p>}
      {x && dirty && <div className="notebox warn no-print" data-testid="recon-dirty" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <span>{rangeDirty ? 'ช่วงวันที่ในช่องยังไม่ได้คำนวณ — ด้านล่างเป็นผลของงวดเดิม' : 'มีการจับคู่หรือแก้กฎหลังคำนวณ — รายการย้ายแล้ว แต่ตัวเลขสรุปและคู่ที่ระบบเสนอยังเป็นผลเดิม'}</span>
        <button className="primary" disabled={r.isFetching} onClick={() => update()}>🔄 ปรับปรุงการกระทบยอด <kbd>Alt+U</kbd></button>
      </div>}
      {x && rep && <div className="kpis bsr-kpis no-print">
        <div className="kpi"><span>ยอดตามบัญชี ณ <DateText v={x.to} /></span><b><Money v={rep.book_balance} /></b></div>
        <div className="kpi"><span>ยอดตามใบแจ้งยอด{x.statement_balance_source === 'file' ? ' (จากแฟ้ม)' : ''}</span><b>{rep.statement_balance === null ? <span className="muted">— นำเข้าแฟ้ม หรือป้อนที่แท็บ ติ๊กเอง</span> : <Money v={rep.statement_balance} />}</b></div>
        {hasCarry(rep)
          ? <div className="kpi" data-testid="recon-diff-split"><span>ผลต่างของงวดนี้{stale ? ' (ก่อนปรับปรุง)' : ''}</span><b>{d(rep.period_difference!).isZero() ? <Pill tone="n">✓ ตรงกัน 0.00</Pill> : <span className="bad"><Money v={rep.period_difference} /></span>}</b>
            <span className="muted small" title="ยอดตามบัญชี − ยอดตามธนาคาร ณ วันก่อนวันเริ่มงวด — ยังไม่ได้กระทบในเดือนก่อน ๆ (ดูได้โดยเลือกเดือนก่อน หรือติ๊ก รวมรายการค้างจากเดือนก่อน)">ยกมาจากก่อนงวด <Money v={rep.carried_difference} /> · รวม <Money v={rep.difference} /></span></div>
          : <div className="kpi"><span>ผลต่างหลังกระทบยอด{stale ? ' (ก่อนปรับปรุง)' : ''}</span><b>{rep.difference === null ? '—' : diffZero ? <Pill tone="n">✓ ตรงกัน 0.00</Pill> : <span className="bad"><Money v={rep.difference} /></span>}</b></div>}
        <div className="kpi"><span>จับคู่แล้ว / เสนอ / ค้าง</span><b>{x.matched.length} / {x.proposals.length} / {x.bank_only.length + x.book_only.length}</b></div>
      </div>}
      {x?.truncated && <p className="bad small">รายการมากเกิน 20,000 บรรทัด — เลือกช่วงวันที่ให้สั้นลง</p>}
      {x && <ReconSteps x={x} imports={setup.data?.imports.length ?? 0} openCount={openCount} view={view} dirty={dirty} canEdit={can('edit')}
        onImport={() => setUpload(true)} onView={setView} onReport={() => { if (dirty) update(); setView('report'); }} />}
      <Tabs tabs={tabs} active={view} onChange={setView} className="no-print" />
      {(view === 'open' || view === 'proposals') && x && <div className="toolbar no-print">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา รายการ เลขที่ หรือจำนวนเงิน" aria-label="ค้นหา" style={{ minWidth: 220 }} />
        <select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="ประเภทรายการ"><option value="">ทุกประเภท</option>{BANK_TXN_TYPES.map((t) => <option key={t.code} value={t.code}>{t.th}</option>)}</select>
        {view === 'open' && <label className="inline chk" title="บรรทัดบัญชีที่ยังไม่กระทบก่อนวันเริ่มงวด (ย้อนหลัง 90 วัน) ไว้เลือกจับคู่ — เช่น เช็คจ่ายปลายเดือนก่อนที่ธนาคารเพิ่งตัด"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} /> แสดงรายการในบัญชีก่อนช่วงด้วย</label>}
      </div>}

      {view === 'open' && x && <>
        <div className={cx('notebox', diff.isZero() ? 'ok' : 'warn', 'no-print')} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>เลือกธนาคาร <b>{pickedS.length}</b> รายการ <Money v={sumOf(pickedS).toFixed(2)} /> · บัญชี <b>{pickedB.length}</b> รายการ <Money v={sumOf(pickedB).toFixed(2)} /> · ต่าง <b className={diff.isZero() ? '' : 'bad'}><Money v={diff.toFixed(2)} /></b></span>
          {can('edit') && <button className="primary" disabled={busy || !pickedS.length || !pickedB.length} onClick={tryMatch}>จับคู่ที่เลือก <kbd>F9</kbd></button>}
          {(selS.size > 0 || selB.size > 0) && <button onClick={() => { setSelS(new Set()); setSelB(new Set()); }}>ล้างที่เลือก</button>}
        </div>
        <div className="bsr-two">
          <section>
            <h3>มีในธนาคารแต่ไม่มีในบัญชี <span className="muted small">({bankOnly.length})</span></h3>
            <div className="table-wrap tall">
              <table className="grid">
                <thead><tr><th style={{ width: 32 }} /><th style={{ width: 96 }}>วันที่</th><th>รายการ (ตามธนาคาร)</th><th style={{ width: 120 }}>ประเภท</th><th className="r" style={{ width: 120 }}>จำนวนเงิน</th><th style={{ width: 120 }} /></tr></thead>
                <tbody>
                  {bankOnly.map((s) => (
                    <tr key={s.id} className={cx('row-open', selS.has(s.id) && 'selected')} tabIndex={0} onClick={() => !s.booked_later && toggle(selS, s.id, setSelS)}
                      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && e.target === e.currentTarget && (e.preventDefault(), !s.booked_later && toggle(selS, s.id, setSelS))}>
                      <td><input type="checkbox" checked={selS.has(s.id)} readOnly disabled={s.booked_later} aria-label={`เลือก ${s.description}`} /></td>
                      <td><DateText v={s.txn_date} />{s.txn_time && <div className="muted small">{s.txn_time}</div>}</td>
                      <td><span data-no-i18n>{s.description}</span>{s.counterparty && <span className="muted" data-no-i18n> · {s.counterparty}</span>}{s.reference && <span className="muted mono"> · {s.reference}</span>}
                        {s.earlier && <div className="muted small">ค้างจากงวดก่อน</div>}{s.booked_later && <div className="muted small">จับคู่กับใบสำคัญที่ลงวันที่หลังวันสิ้นงวด</div>}</td>
                      <td><button className="link" title={`${SOURCE_TH[s.type_source] ?? ''} — คลิกเพื่อเปลี่ยนประเภท`} disabled={!can('edit')} onClick={(e) => { e.stopPropagation(); setTypeEdit(s); }}>{s.type_th}</button>{s.group_daily && <div className="muted small">รวมยอดรายวัน</div>}</td>
                      <td className={cx('r', d(s.amount).isNeg() && 'bad')}><Money v={s.amount} /></td>
                      <td>{s.suggest && !s.booked_later && <button className="small" onClick={(e) => { e.stopPropagation(); suggest(s); }} title="เปิดหน้าใบสำคัญพร้อมรายการที่เสนอ — ตรวจแล้วกดบันทึกเอง">📝 เสนอใบสำคัญ</button>}</td>
                    </tr>
                  ))}
                  {!bankOnly.length && <tr><td colSpan={6} className="empty">{x.matched.length || x.proposals.length ? 'ไม่มีรายการธนาคารค้าง' : 'ยังไม่มีรายการธนาคารในช่วงนี้ — กด ⬆ นำเข้า Bank statement'}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h3>มีในบัญชีแต่ไม่มีในธนาคาร <span className="muted small">({bookOnly.length})</span></h3>
            <div className="table-wrap tall">
              <table className="grid">
                <thead><tr><th style={{ width: 32 }} /><th style={{ width: 96 }}>วันที่</th><th style={{ width: 120 }}>ใบสำคัญ</th><th>รายการ</th><th className="r" style={{ width: 120 }}>จำนวนเงิน</th></tr></thead>
                <tbody>
                  {bookOnly.map((b) => (
                    <tr key={b.id} className={cx('row-open', selB.has(b.id) && 'selected')} tabIndex={0} onClick={() => toggle(selB, b.id, setSelB)}
                      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle(selB, b.id, setSelB))}>
                      <td><input type="checkbox" checked={selB.has(b.id)} readOnly aria-label={`เลือก ${b.voucher_no}`} /></td>
                      <td><DateText v={b.voucher_date} />{b.voucher_date > x.to && <div className="muted small">หลังวันสิ้นงวด</div>}{b.voucher_date < x.carry_from && <div className="muted small">ก่อนช่วง</div>}</td>
                      <td className="mono">{b.voucher_no}{b.source_doc_no && b.source_doc_no !== b.voucher_no && <div className="muted small">{b.source_doc_no}</div>}</td>
                      <td><span data-no-i18n>{b.description}</span>{b.reference && b.reference !== b.voucher_no && b.reference !== b.source_doc_no && <span className="muted"> · {b.reference}</span>}{!!b.cheques.length && <span className="muted"> · เช็ค {b.cheques.join(', ')}</span>}</td>
                      <td className={cx('r', d(b.amount).isNeg() && 'bad')}><Money v={b.amount} /></td>
                    </tr>
                  ))}
                  {!bookOnly.length && <tr><td colSpan={5} className="empty">ไม่มีรายการในบัญชีที่ค้าง</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </>}

      {view === 'proposals' && x && <>
        <div className="notebox no-print" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>ระบบเสนอ {x.proposals.length} คู่ ({ruleNote(x)}) — ติ๊กคู่ที่ถูกต้องแล้วกดยืนยัน · ระบบไม่บันทึกเองจนกว่าจะกดยืนยัน</span>
          {can('edit') && <button className="primary" disabled={busy || !selP.size} onClick={() => void acceptProposals()}>ยืนยันที่เลือก ({selP.size}) <kbd>F9</kbd></button>}
          <button onClick={() => setSelP(new Set(x.proposals.map((_, i) => i)))}>เลือกทั้งหมด</button>
          <button onClick={() => setSelP(new Set())}>ไม่เลือก</button>
        </div>
        <div className="table-wrap tall">
          <table className="grid">
            <thead><tr><th style={{ width: 32 }} /><th style={{ width: 150 }}>วิธีจับคู่</th><th>รายการธนาคาร</th><th>รายการในบัญชี</th><th className="r" style={{ width: 120 }}>จำนวนเงิน</th></tr></thead>
            <tbody>
              {x.proposals.map((p, i) => {
                const ss = p.stmt_ids.map((id) => stmtById.get(id)).filter((s): s is StmtLine => !!s), bs = p.book_ids.map((id) => bookById.get(id)).filter((b): b is BookLine => !!b);
                if ((q2 || typeF) && !ss.some((s) => (!typeF || s.txn_type === typeF) && (textHit(q2, s.description, s.reference) || hitAmount(s.amount))) && !bs.some((b) => textHit(q2, b.voucher_no, b.description) || hitAmount(b.amount))) return null;
                return (
                  <tr key={i} className={cx('row-open', selP.has(i) && 'selected')} tabIndex={0} onClick={() => { const n = new Set(selP); if (n.has(i)) n.delete(i); else n.add(i); setSelP(n); }}
                    onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), setSelP((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; }))}>
                    <td><input type="checkbox" checked={selP.has(i)} readOnly aria-label={`เลือกคู่ที่ ${i + 1}`} /></td>
                    <td>{MATCH_KIND_TH[p.kind]}<div><Pill tone={CONF_TONE[p.confidence]}>{MATCH_CONFIDENCE_TH[p.confidence]}</Pill></div><div className="muted small">{p.note}{p.date_gap ? ` · ห่าง ${p.date_gap} วัน` : ''}</div></td>
                    <td>{ss.map((s) => <div key={s.id}><DateText v={s.txn_date} /> <span data-no-i18n>{s.description}</span> <Money v={s.amount} /></div>)}</td>
                    <td>{bs.map((b) => <div key={b.id}><DateText v={b.voucher_date} /> <span className="mono">{b.voucher_no}</span> <span data-no-i18n>{b.description}</span> <Money v={b.amount} /></div>)}</td>
                    <td className="r"><Money v={p.amount} /></td>
                  </tr>
                );
              })}
              {!x.proposals.length && <tr><td colSpan={5} className="empty">ไม่มีคู่ที่ระบบเสนอ — จับคู่เองที่แท็บ ยังไม่จับคู่</td></tr>}
            </tbody>
          </table>
        </div>
      </>}

      {view === 'matched' && x && <div className="table-wrap tall">
        <table className="grid">
          <thead><tr><th style={{ width: 100 }}>วันที่กระทบ</th><th style={{ width: 150 }}>วิธีจับคู่</th><th>รายการธนาคาร</th><th>รายการในบัญชี</th><th className="r" style={{ width: 120 }}>จำนวนเงิน</th><th style={{ width: 110 }} /></tr></thead>
          <tbody>
            {x.matched.map((m) => (
              <tr key={m.id}>
                <td><DateText v={m.cleared_date} /></td>
                <td>{MATCH_KIND_TH[m.kind as keyof typeof MATCH_KIND_TH] ?? m.kind}{m.auto && <div><Pill tone="m">ระบบยืนยันให้</Pill></div>}{m.confidence && !m.auto && <div className="muted small">{MATCH_CONFIDENCE_TH[m.confidence]}</div>}
                  {m.created_by_name && <div className="muted small">โดย {m.created_by_name}</div>}</td>
                <td>{m.stmt.map((s) => <div key={s.id}><DateText v={s.txn_date} /> <span data-no-i18n>{s.description}</span> <Money v={s.amount} /></div>)}</td>
                <td>{m.book.map((b) => <div key={b.id}><DateText v={b.voucher_date} /> <span className="mono">{b.voucher_no}</span> <span data-no-i18n>{b.description}</span> <Money v={b.amount} /></div>)}
                  {!d(m.difference).isZero() && <div className="bad small">ต่าง <Money v={m.difference} /> — <span data-no-i18n>{m.reason}</span></div>}</td>
                <td className="r"><Money v={m.stmt_amount} /></td>
                <td>{can('edit') && <button className="small" onClick={() => setUnmatchAsk(m)}>ยกเลิกการจับคู่</button>}</td>
              </tr>
            ))}
            {!x.matched.length && <tr><td colSpan={6} className="empty">ยังไม่มีรายการที่จับคู่ในช่วงนี้</td></tr>}
          </tbody>
        </table>
      </div>}

      {view === 'report' && x && rep && <ReconReport x={x} />}

      {view === 'lines' && bank && <StatementLines bank={bank} imports={setup.data?.imports ?? []} imp={linesImp} setImp={setLinesImp} from={from} to={to} />}

      {view === 'imports' && <div className="table-wrap">
        <p className="muted small">นำเข้าแฟ้มเดิมอีกครั้ง: รายการที่เหมือนเดิมทุกช่องข้ามให้ · แฟ้มที่แก้แล้ว เลือก "แฟ้มแก้ไข — แทนที่ของเดิม" ตอนนำเข้า แฟ้มใหม่แทนแฟ้มเดิม (รายการที่เหมือนเดิมย้ายมา คู่ที่จับไว้คงอยู่ · รายการเดิมที่ไม่มีในแฟ้มใหม่ถูกลบ · แฟ้มเดิมที่ว่างหายจากตารางนี้) · คลิกแถวเพื่อกระทบยอดช่วงนั้น · ปุ่ม ดูรายการ = รายการธนาคารของแฟ้มนั้น</p>
        <table className="grid">
          <thead><tr><th>แฟ้ม</th><th style={{ width: 200 }}>ช่วงวันที่</th><th className="r">รายการ</th><th className="r">ซ้ำ (ข้าม)</th><th className="r">ยอดไม่ต่อเนื่อง</th><th className="r">ยอดคงเหลือ</th><th>นำเข้าเมื่อ</th><th /></tr></thead>
          <tbody>
            {(setup.data?.imports ?? []).map((i) => (
              <tr key={i.id} className="row-open" tabIndex={0} onClick={() => openPeriod(i)}
                onKeyDown={(e) => e.key === 'Enter' && openPeriod(i)} title="คลิกเพื่อกระทบยอดช่วงนี้">
                <td>{i.file_name}{i.source === 'PDF' && <span className="muted small"> · PDF</span>}</td><td><DateText v={i.period_from} /> – <DateText v={i.period_to} /></td>
                <td className="r">{i.lines.toLocaleString()}{i.lines < i.imported_count && <div className="muted small" title="รายการที่ถูกแทนที่ด้วยแฟ้มแก้ไขที่นำเข้าภายหลัง">แทนที่แล้ว {(i.imported_count - i.lines).toLocaleString()}</div>}</td><td className="r">{i.duplicate_count || ''}</td>
                <td className={cx('r', i.balance_errors > 0 && 'bad')}>{i.balance_errors || ''}</td><td className="r"><Money v={i.closing_balance} /></td>
                <td><DateText v={i.created_at} /> {i.created_by_name}</td>
                <td style={{ whiteSpace: 'nowrap' }}><button className="small" onClick={(e) => { e.stopPropagation(); setLinesImp(i.id); setView('lines'); }} title="ดูรายการธนาคารทุกบรรทัดของแฟ้มนี้ · ส่งออก Excel ได้">ดูรายการ</button>{' '}
                  {can('delete') && <button className="small danger" onClick={(e) => { e.stopPropagation(); setDelImp(i); }} title={i.matched ? `มีรายการที่จับคู่แล้ว ${i.matched} รายการ — ยกเลิกการจับคู่ก่อน` : 'ลบแฟ้มนี้และรายการที่นำเข้า'}>ลบ</button>}</td>
              </tr>
            ))}
            {!setup.data?.imports.length && <tr><td colSpan={8} className="empty">ยังไม่เคยนำเข้าแฟ้มของบัญชีนี้</td></tr>}
          </tbody>
        </table>
      </div>}

      <KeyHints keys={[['Alt+U', 'ปรับปรุงการกระทบยอด'], ['Ins', 'นำเข้า Bank statement'], ['คลิก/Space', 'เลือกรายการ'], ['F9', view === 'proposals' ? 'ยืนยันคู่ที่เลือก' : 'จับคู่ที่เลือก'], ['Alt+P', 'พิมพ์รายงาน (แท็บรายงาน)']]} />

      {upload && <UploadWizard bank={bank} hasTemplate={!!setup.data?.template?.mapping} onClose={() => setUpload(false)} onDone={(p) => {
        setUpload(false); setFrom(p.from); setTo(p.to); setView(p.proposals ? 'proposals' : 'open');
        void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); void qc.invalidateQueries({ queryKey: ['bank-recon'] }); update({ from: p.from, to: p.to }); }} />}
      {settings && setup.data && <RulesDialog bank={bank} setup={setup.data} onClose={() => setSettings(false)} onChanged={() => setStale(true)} onUpdate={() => update()} />}
      {ruleDraft && <RuleForm bank={bank} rule={ruleDraft} title="บันทึกเป็นกฎ — ครั้งต่อไปจัดประเภทให้เอง" onClose={() => setRuleDraft(null)} onSaved={() => { setRuleDraft(null); void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); setStale(true); }} />}
      {typeEdit && <TypeDialog line={typeEdit} onClose={() => setTypeEdit(null)} onSaved={(s) => {
        setTypeEdit(null); offerRule(s); setStale(true);
        const t = bankTxnType(s.txn_type);
        setX((o) => o && { ...o, bank_only: o.bank_only.map((y) => (y.id === s.id ? { ...y, txn_type: s.txn_type, type_th: t.th, suggest: t.suggest, group_daily: s.group_daily, type_source: 'M' } : y)) }); }} />}
      {reasonAsk && <Modal title="ยอดสองฝั่งไม่เท่ากัน" size="confirm" onClose={() => setReasonAsk(false)}
        footer={<><button onClick={() => setReasonAsk(false)}>กลับไปเลือกใหม่</button><button className="primary" disabled={!reason.trim() || busy} onClick={() => void doMatch(reason.trim())}>จับคู่พร้อมเหตุผล</button></>}>
        <p>ธนาคาร <Money v={sumOf(pickedS).toFixed(2)} /> · บัญชี <Money v={sumOf(pickedB).toFixed(2)} /> · ต่าง <b className="bad"><Money v={diff.toFixed(2)} /></b></p>
        <Field label="เหตุผลที่ยอดต่าง" req hint="เช่น ธนาคารหักค่าธรรมเนียม 10 บาท — ผลต่างนี้แสดงในรายงานกระทบยอด"><input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && reason.trim() && void doMatch(reason.trim())} /></Field>
      </Modal>}
      {unmatchAsk && <Confirm title="ยกเลิกการจับคู่" danger okText="ยกเลิกการจับคู่" text={`รายการธนาคาร ${unmatchAsk.stmt.length} รายการ และใบสำคัญ ${unmatchAsk.book.map((b) => b.voucher_no).join(', ')} จะกลับไปเป็นรายการที่ยังไม่กระทบยอด (ไม่แก้ใบสำคัญ)`}
        onOk={() => void unmatch(unmatchAsk)} onClose={() => setUnmatchAsk(null)} />}
      {delImp && <Confirm title={`ลบแฟ้ม ${delImp.file_name}`} danger okText="ลบแฟ้ม" onClose={() => setDelImp(null)}
        text={delImp.matched ? `แฟ้มนี้มีรายการที่จับคู่แล้ว ${delImp.matched} รายการ — ต้องยกเลิกการจับคู่ก่อน (แท็บ จับคู่แล้ว)` : `ลบรายการธนาคาร ${delImp.imported_count} รายการของแฟ้มนี้ (นำเข้าใหม่ได้ภายหลัง) — ใบสำคัญไม่เปลี่ยน`}
        onOk={async () => { try { await api.del(`/api/v1/bank-statements/imports/${delImp.id}`); toast('ลบแฟ้มที่นำเข้าแล้ว'); refresh(); } catch (e) { toastError(e); } setDelImp(null); }} />}
    </>
  );
}

/**
 * ส่งออกผลกระทบยอดทุกแท็บเป็น Excel ไว้ตรวจนอกโปรแกรม (เจ้าของ 04/12/2569 "Export รายการกระทบยอดออกเป็น Excel เพื่อออกมาตรวจสอบได้")
 * แผ่นงาน: สรุปกระทบยอด · ธนาคารยังไม่จับคู่ · บัญชียังไม่จับคู่ · คู่ที่ระบบเสนอ · จับคู่แล้ว — เงินเป็นตัวเลขจริง (dec) วันที่ตามระบบปีของบริษัท
 */
function reconWorkbook(x: Recon, company: string, ys: YearSystem, at: Date, by: string): XlsxOutSheet[] {
  const D = (v: string | null | undefined) => formatDate(v, ys);
  const M = (v: string | null | undefined, blankZero = false): XlsxCell => (v === null || v === undefined || v === '' || (blankZero && d(v).isZero()) ? null : { v: null, dec: d(v).toFixed(2) });
  const B = (v: string): XlsxCell => ({ v, bold: true });
  const N = (v: number): XlsxCell => ({ v, int: true });
  const cond = `บัญชี ${x.bank.code} ${x.bank.name}${x.bank.account_number ? ` เลขที่ ${x.bank.account_number}` : ''} · งวด ${D(x.from)} – ${D(x.to)}${withOld(x) ? ` · ${OLD_FROM} ${D(x.carry_from)}` : ''}`;
  const stamp = `คำนวณเมื่อ ${D(`${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`)} ${at.toLocaleTimeString('th-TH')}${by ? ` · ผู้ส่งออก ${by}` : ''}`;
  const sheet = (name: string, title: string, head: string[], body: XlsxCell[][], widths: number[]): XlsxOutSheet => {
    const top: XlsxCell[][] = [[B(company)], [B(title)], [cond], [stamp], []];
    return { name, rows: [...top, head.map(B), ...body], widths, freeze: top.length + 1 };
  };
  const rep = x.report;
  const summary: XlsxCell[][] = [
    [B(`ยอดคงเหลือตามบัญชี ณ วันที่ ${D(x.to)}`), M(rep.book_balance)],
    ['หัก เงินฝาก/รับที่ธนาคารยังไม่แสดง (เงินฝากระหว่างทาง)', M(rep.deposits_in_transit)],
    ['บวก เช็ค/รายการจ่ายที่ธนาคารยังไม่ตัด', M(rep.outstanding_payments)],
    [B('ยอดตามบัญชีหลังปรับปรุง'), M(rep.adjusted_book)],
    ['บวก เงินเข้าที่มีในธนาคารแต่ยังไม่บันทึกบัญชี', M(rep.bank_only_deposits)],
    ['หัก เงินออกที่มีในธนาคารแต่ยังไม่บันทึกบัญชี', M(rep.bank_only_withdrawals)],
    ['บวก/หัก ผลต่างของคู่ที่จับคู่เองพร้อมเหตุผล (ธนาคาร − บัญชี)', M(rep.match_differences)],
    [B('ยอดตามธนาคารที่ควรเป็น'), M(rep.expected_statement)],
    [B(`ยอดคงเหลือตามใบแจ้งยอด${x.statement_balance_source === 'file' ? ' (จากแฟ้มที่นำเข้า)' : ''}`), M(rep.statement_balance)],
    [B(hasCarry(rep) ? 'ผลต่างรวม' : 'ผลต่าง (ควรเป็น 0)'), M(rep.difference)],
    ...(hasCarry(rep) ? [['หัก ผลต่างยกมาจากก่อนงวด (ยอดตามบัญชี − ยอดตามธนาคาร ณ วันก่อนวันเริ่มงวด)', M(rep.carried_difference)], [B('ผลต่างของงวดนี้ (ควรเป็น 0)'), M(rep.period_difference)]] as XlsxCell[][] : []),
    [],
    [B('จำนวนรายการ'), null],
    ['จับคู่แล้ว (คู่)', N(x.matched.length)],
    ['คู่ที่ระบบเสนอ (คู่)', N(x.proposals.length)],
    ['ธนาคารยังไม่จับคู่ (รายการ)', N(x.bank_only.length)],
    ['บัญชียังไม่จับคู่ (รายการ)', N(x.book_only.length)],
  ];
  const stmtNote = (s: StmtLine) => [s.earlier ? 'ค้างจากงวดก่อน' : '', s.booked_later ? 'จับคู่กับใบสำคัญที่ลงวันที่หลังวันสิ้นงวด' : ''].filter(Boolean).join(' · ');
  const bookNote = (b: BookLine) => [b.cleared_later ? 'ธนาคารตัดหลังวันสิ้นงวด' : '', b.voucher_date < x.carry_from ? 'ก่อนช่วง' : ''].filter(Boolean).join(' · ');
  const sumBy = <T,>(xs: T[], f: (t: T) => string) => xs.reduce((t, y) => t.plus(d(f(y) || 0)), d(0)).toFixed(2);
  const bankRows: XlsxCell[][] = x.bank_only.map((s) => [D(s.txn_date), s.txn_time ?? '', s.description, s.counterparty ?? '', s.reference ?? '', s.type_th, M(s.deposit, true), M(s.withdrawal, true), M(s.balance), stmtNote(s)]);
  bankRows.push([B('รวม'), null, null, null, null, null, { v: null, dec: sumBy(x.bank_only, (s) => s.deposit), bold: true }, { v: null, dec: sumBy(x.bank_only, (s) => s.withdrawal), bold: true }, null, null]);
  const bookRows: XlsxCell[][] = x.book_only.map((b) => [D(b.voucher_date), b.voucher_no, b.source_doc_no && b.source_doc_no !== b.voucher_no ? b.source_doc_no : '', b.description ?? '', b.reference ?? '', b.cheques.join(', '), M(b.debit, true), M(b.credit, true), bookNote(b)]);
  bookRows.push([B('รวม'), null, null, null, null, null, { v: null, dec: sumBy(x.book_only, (b) => b.debit), bold: true }, { v: null, dec: sumBy(x.book_only, (b) => b.credit), bold: true }, null]);
  const stmtById = new Map([...x.bank_only, ...x.matched.flatMap((m) => m.stmt)].map((s) => [s.id, s]));
  const bookById = new Map([...x.book_only, ...x.book_candidates, ...x.matched.flatMap((m) => m.book)].map((b) => [b.id, b]));
  // คู่ที่จับ: ธนาคาร | บัญชี อยู่แถวเดียวกันคนละคอลัมน์ ตรวจยันได้ทีละแถว (เจ้าของ 04/12/2569 "ยอดธนาคารและบัญชีคนละ column") · 1 ต่อหลายรายการ = หลายแถวในคู่เดียวกัน
  const pairRows = (no: number, lead: XlsxCell[], ss: StmtLine[], bs: BookLine[], tail: (first: boolean) => XlsxCell[]) =>
    Array.from({ length: Math.max(ss.length, bs.length, 1) }, (_, i): XlsxCell[] => {
      const st = ss[i], b = bs[i];
      return [N(no), ...lead,
        st ? D(st.txn_date) : '', st?.type_th ?? '', st ? [st.description, st.counterparty].filter(Boolean).join(' · ') : '', st ? M(st.amount) : null,
        b ? D(b.voucher_date) : '', b?.voucher_no ?? '', b?.description ?? '', b ? M(b.amount) : null, ...tail(i === 0)];
    });
  const totalRow = (lead: number, ss: StmtLine[], bs: BookLine[], tail: XlsxCell[]): XlsxCell[] =>
    [B('รวม'), ...Array.from({ length: lead + 3 }, () => null), { v: null, dec: sumOf(ss).toFixed(2), bold: true }, null, null, null, { v: null, dec: sumOf(bs).toFixed(2), bold: true }, ...tail];
  const props = x.proposals.map((p) => ({ p, ss: p.stmt_ids.map((id) => stmtById.get(id)).filter((y): y is StmtLine => !!y), bs: p.book_ids.map((id) => bookById.get(id)).filter((y): y is BookLine => !!y) }));
  const propRows = props.flatMap(({ p, ss, bs }, i) => pairRows(i + 1, [MATCH_KIND_TH[p.kind], MATCH_CONFIDENCE_TH[p.confidence], p.date_gap ? N(p.date_gap) : ''], ss, bs, (f) => [f ? p.note : '']));
  propRows.push(totalRow(3, props.flatMap((y) => y.ss), props.flatMap((y) => y.bs), [null]));
  const matchRows = x.matched.flatMap((m, i) => pairRows(i + 1, [D(m.cleared_date), MATCH_KIND_TH[m.kind as keyof typeof MATCH_KIND_TH] ?? m.kind, m.auto ? 'ระบบยืนยันให้' : m.created_by_name ?? ''], m.stmt, m.book,
    (f) => (f ? [M(m.difference, true), m.reason ?? ''] : [null, ''])));
  matchRows.push(totalRow(3, x.matched.flatMap((m) => m.stmt), x.matched.flatMap((m) => m.book), [{ v: null, dec: x.matched.reduce((t, m) => t.plus(d(m.difference)), d(0)).toFixed(2), bold: true }, null]));
  const pairHead = ['วันที่ (ธนาคาร)', 'ประเภท', 'รายการตามธนาคาร', 'ยอดตามธนาคาร', 'วันที่ (บัญชี)', 'ใบสำคัญ', 'รายการในบัญชี', 'ยอดตามบัญชี'];
  const pairW = [12, 18, 44, 15, 12, 16, 36, 15];
  return [
    sheet('สรุปกระทบยอด', 'รายงานกระทบยอดเงินฝากธนาคาร', ['รายการ', 'จำนวนเงิน'], summary, [62, 18]),
    sheet('ธนาคารยังไม่จับคู่', 'มีในธนาคารแต่ไม่มีในบัญชี', ['วันที่', 'เวลา', 'รายการ (ตามธนาคาร)', 'คู่ค้า', 'อ้างอิง', 'ประเภท', 'เงินเข้า', 'เงินออก', 'ยอดคงเหลือ', 'หมายเหตุ'], bankRows, [12, 8, 40, 24, 16, 18, 15, 15, 15, 30]),
    sheet('บัญชียังไม่จับคู่', 'มีในบัญชีแต่ไม่มีในธนาคาร', ['วันที่', 'ใบสำคัญ', 'เลขที่เอกสาร', 'รายการ', 'อ้างอิง', 'เช็ค', 'เดบิต (เงินเข้า)', 'เครดิต (เงินออก)', 'หมายเหตุ'], bookRows, [12, 16, 16, 40, 16, 14, 15, 15, 26]),
    sheet('คู่ที่ระบบเสนอ', 'คู่ที่ระบบเสนอ (ยังไม่ยืนยัน)', ['คู่ที่', 'วิธีจับคู่', 'ความมั่นใจ', 'ห่าง (วัน)', ...pairHead, 'หมายเหตุ'], propRows, [7, 22, 20, 9, ...pairW, 30]),
    sheet('จับคู่แล้ว', 'รายการที่จับคู่แล้ว', ['คู่ที่', 'วันที่กระทบ', 'วิธีจับคู่', 'ยืนยันโดย', ...pairHead, 'ผลต่าง', 'เหตุผล'], matchRows, [7, 12, 18, 20, ...pairW, 12, 30]),
  ];
}

/** รายงานกระทบยอดเงินฝากธนาคาร — พิมพ์/ส่งออก Excel */
function ReconReport({ x }: { x: Recon }) {
  const { me } = useSession();
  const rep = x.report;
  const transit = x.book_only.filter((b) => d(b.amount).gt(0)), outstanding = x.book_only.filter((b) => d(b.amount).lt(0));
  const bankIn = x.bank_only.filter((s) => d(s.amount).gt(0)), bankOut = x.bank_only.filter((s) => d(s.amount).lt(0));
  const diffs = x.matched.filter((m) => !d(m.difference).isZero());
  const Head = ({ label, v, strong }: { label: React.ReactNode; v: string | null; strong?: boolean }) => <tr className={strong ? 'rpt-total' : 'rpt-sub'}><td colSpan={3}>{strong ? <b>{label}</b> : label}</td><td className="r">{strong ? <b><Money v={v} /></b> : <Money v={v} />}</td></tr>;
  const Book = ({ rows }: { rows: BookLine[] }) => <>{rows.map((b) => <tr key={b.id}><td><DateText v={b.voucher_date} /></td><td className="mono">{b.voucher_no}</td><td><span data-no-i18n>{b.description}</span></td><td className="r"><Money v={d(b.amount).abs().toFixed(2)} /></td></tr>)}</>;
  const Bank = ({ rows }: { rows: StmtLine[] }) => <>{rows.map((s) => <tr key={s.id}><td><DateText v={s.txn_date} /></td><td>{s.type_th}</td><td><span data-no-i18n>{s.description}</span></td><td className="r"><Money v={d(s.amount).abs().toFixed(2)} /></td></tr>)}</>;
  return (
    <div className="bsr-report">
      <div className="toolbar no-print"><button onClick={() => window.print()}>🖨 พิมพ์ <kbd>Alt+P</kbd></button><ExcelButton name={`กระทบยอด ${x.bank.code} ${x.to}`} selector=".bsr-report table" /></div>
      <div className="print-only"><b>{me?.company?.name_th}</b></div>
      <h2>รายงานกระทบยอดเงินฝากธนาคาร</h2>
      <p data-report-cond>บัญชี {x.bank.code} {x.bank.name}{x.bank.account_number ? ` เลขที่ ${x.bank.account_number}` : ''} · งวด <DateText v={x.from} /> – <DateText v={x.to} />{withOld(x) && <> · {OLD_FROM} <DateText v={x.carry_from} /></>}</p>
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th style={{ width: 110 }}>วันที่</th><th style={{ width: 140 }}>เลขที่/ประเภท</th><th>รายการ</th><th className="r" style={{ width: 150 }}>จำนวนเงิน</th></tr></thead>
          <tbody>
            <Head label={<>ยอดคงเหลือตามบัญชี ณ วันที่ <DateText v={x.to} /></>} v={rep.book_balance} strong />
            <Head label="หัก เงินฝาก/รับที่ธนาคารยังไม่แสดง (เงินฝากระหว่างทาง)" v={rep.deposits_in_transit} /><Book rows={transit} />
            <Head label="บวก เช็ค/รายการจ่ายที่ธนาคารยังไม่ตัด" v={rep.outstanding_payments} /><Book rows={outstanding} />
            <Head label="ยอดตามบัญชีหลังปรับปรุง" v={rep.adjusted_book} strong />
            <Head label="บวก เงินเข้าที่มีในธนาคารแต่ยังไม่บันทึกบัญชี" v={rep.bank_only_deposits} /><Bank rows={bankIn} />
            <Head label="หัก เงินออกที่มีในธนาคารแต่ยังไม่บันทึกบัญชี" v={rep.bank_only_withdrawals} /><Bank rows={bankOut} />
            {!d(rep.match_differences).isZero() && <><Head label="บวก/หัก ผลต่างของคู่ที่จับคู่เองพร้อมเหตุผล (ธนาคาร − บัญชี)" v={rep.match_differences} />
              {diffs.map((m) => <tr key={m.id}><td><DateText v={m.cleared_date} /></td><td className="mono">{m.book.map((b) => b.voucher_no).join(', ')}</td><td data-no-i18n>{m.reason}</td><td className="r"><Money v={m.difference} /></td></tr>)}</>}
            <Head label="ยอดตามธนาคารที่ควรเป็น" v={rep.expected_statement} strong />
            <Head label={`ยอดคงเหลือตามใบแจ้งยอด${x.statement_balance_source === 'file' ? ' (จากแฟ้มที่นำเข้า)' : ''}`} v={rep.statement_balance} strong />
            <tr className="rpt-total"><td colSpan={3}><b>{hasCarry(rep) ? 'ผลต่างรวม' : 'ผลต่าง (ควรเป็น 0)'}</b></td><td className={cx('r', !hasCarry(rep) && rep.difference !== null && !d(rep.difference).isZero() && 'bad')}><b>{rep.difference === null ? '—' : <Money v={rep.difference} />}</b></td></tr>
            {hasCarry(rep) && <><tr><td colSpan={3}>หัก ผลต่างยกมาจากก่อนงวด (ยอดตามบัญชี <Money v={rep.book_opening} /> − ยอดตามธนาคาร <Money v={rep.statement_opening} /> ณ วันก่อนวันเริ่มงวด)</td><td className="r"><Money v={rep.carried_difference} /></td></tr>
              <tr className="rpt-total" data-testid="report-period-diff"><td colSpan={3}><b>ผลต่างของงวดนี้ (ควรเป็น 0)</b></td><td className={cx('r', !d(rep.period_difference!).isZero() && 'bad')}><b><Money v={rep.period_difference} /></b></td></tr></>}
          </tbody>
        </table>
      </div>
      <p className="muted small">ยอดตามบัญชีคำนวณสดจากใบสำคัญ ณ วันที่ <DateText v={x.to} /> · รายการก่อนวันที่ <DateText v={x.carry_from} /> ไม่นำมากระทบ{withOld(x) ? '' : OLD_HINT} · พิมพ์เมื่อ <DateText v={me?.work_date ?? ''} /></p>
    </div>
  );
}

/* ------------------------------------------------------------------ รายการจากธนาคาร (ข้อมูลตามแฟ้มที่นำเข้า — ไม่ใช่บัญชี GL) */
type SLine = { id: string; import_id: string; file_name: string; txn_date: string; txn_time: string | null; description: string; counterparty: string | null; reference: string | null;
  txn_type: string; type_th: string; withdrawal: string; deposit: string; balance: string | null; matched: boolean; vouchers: string | null; cleared_date: string | null };
/**
 * เจ้าของ 15/12/2569 "ข้อมูลที่นำเข้า (Bank statement) ต้องดูได้จากไหน หรือ Export ตรงไหนเพื่อมาตรวจสอบ · แยกให้ชัดเจนอันไหนที่นำเข้ามาเทียบ และอันไหนคือ GL ของระบบ"
 * ทั้งแฟ้ม (เลือกแฟ้ม) หรือตามช่วงวันที่ด้านบน · สถานะจับคู่ · ค้นหา · ส่งออก Excel
 */
function StatementLines({ bank, imports, imp, setImp, from, to }: { bank: string; imports: Imp[]; imp: string; setImp: (v: string) => void; from: string; to: string }) {
  const { me } = useSession();
  const can = useCan('FI.BK.REC');
  const ys = useYearSystem();
  const [status, setStatus] = useState<'all' | 'open' | 'matched'>('all');
  const [q, setQ] = useState('');
  const [qq, setQq] = useState('');
  useEffect(() => { const t = window.setTimeout(() => setQq(q.trim()), 300); return () => window.clearTimeout(t); }, [q]);
  const r = useQuery({ queryKey: ['bank-stmt-lines', bank, imp, imp ? '' : from, imp ? '' : to, status, qq], placeholderData: (p) => p,
    queryFn: () => api.get<{ bank: Recon['bank']; rows: SLine[]; truncated: boolean }>('/api/v1/bank-statements/lines', { bank_account_id: bank, ...(imp ? { import_id: imp } : { from, to }), status, ...(qq ? { q: qq } : {}) }) });
  const rows = r.data?.rows ?? [];
  const tot = rows.reduce((t, x) => ({ dep: t.dep.plus(d(x.deposit)), wd: t.wd.plus(d(x.withdrawal)) }), { dep: d(0), wd: d(0) });
  const file = imports.find((i) => i.id === imp);
  const scope = file ? `แฟ้ม ${file.file_name} (${formatDate(file.period_from, ys)} – ${formatDate(file.period_to, ys)})` : `วันที่ ${formatDate(from, ys)} – ${formatDate(to, ys)}`;
  const exportXlsx = () => {
    const x = r.data;
    if (!x) return;
    const M = (v: string | null, blankZero = false): XlsxCell => (v === null || (blankZero && d(v).isZero()) ? null : { v: null, dec: d(v).toFixed(2) });
    const B = (v: string): XlsxCell => ({ v, bold: true });
    const top: XlsxCell[][] = [[B(me?.company?.name_th ?? '')], [B('รายการจากธนาคาร (ตามแฟ้ม Bank statement ที่นำเข้า — ไม่ใช่บัญชี GL)')],
      [`บัญชี ${x.bank.code} ${x.bank.name}${x.bank.account_number ? ` เลขที่ ${x.bank.account_number}` : ''} · ${scope}${status !== 'all' ? ` · ${status === 'open' ? 'ยังไม่จับคู่' : 'จับคู่แล้ว'}` : ''}${qq ? ` · ค้นหา "${qq}"` : ''}`], []];
    const head = ['วันที่', 'เวลา', 'รายการ (ตามธนาคาร)', 'ผู้โอน/ผู้รับ', 'อ้างอิง', 'ประเภท', 'ถอน/เงินออก', 'ฝาก/เงินเข้า', 'ยอดคงเหลือ', 'จับคู่กับใบสำคัญ', 'แฟ้ม'].map(B);
    const body: XlsxCell[][] = x.rows.map((s) => [formatDate(s.txn_date, ys), s.txn_time ?? '', s.description, s.counterparty ?? '', s.reference ?? '', s.type_th, M(s.withdrawal, true), M(s.deposit, true), M(s.balance), s.vouchers ?? '', s.file_name]);
    body.push([B(`รวม ${x.rows.length.toLocaleString()} รายการ`), null, null, null, null, null, { v: null, dec: tot.wd.toFixed(2), bold: true }, { v: null, dec: tot.dep.toFixed(2), bold: true }, null, null, null]);
    downloadXlsx(`รายการจากธนาคาร ${x.bank.code} ${file ? file.file_name : `${formatDate(from, ys)}-${formatDate(to, ys)}`}`.replace(/\//g, '.'),
      [{ name: 'รายการจากธนาคาร', rows: [...top, head, ...body], widths: [12, 8, 44, 26, 16, 20, 15, 15, 15, 22, 30], freeze: top.length + 1 }]);
  };
  return (
    <>
      <div className="notebox no-print"><b>ข้อมูลตามแฟ้มธนาคารที่นำเข้า — ไม่ใช่บัญชี (GL)</b> · ฝั่งบัญชีที่ลงไว้ดูที่ สมุดเงินฝาก หรือ รายละเอียดบัญชีเงินฝาก › ดูรายการ · แท็บนี้ไว้ตรวจว่าแฟ้มที่นำเข้าครบและถูกต้อง</div>
      <div className="toolbar no-print">
        <select value={imp} onChange={(e) => setImp(e.target.value)} aria-label="แฟ้ม" style={{ maxWidth: 360 }}>
          <option value="">ทุกแฟ้ม — ตามช่วงวันที่ด้านบน</option>
          {imports.map((i) => <option key={i.id} value={i.id}>{i.file_name} ({formatDate(i.period_from, ys)} – {formatDate(i.period_to, ys)})</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as 'all' | 'open' | 'matched')} aria-label="สถานะจับคู่"><option value="all">ทุกสถานะ</option><option value="open">ยังไม่จับคู่</option><option value="matched">จับคู่แล้ว</option></select>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา รายการ ผู้โอน อ้างอิง" aria-label="ค้นหา" style={{ minWidth: 200 }} />
        <button disabled={!rows.length || !can('print')} onClick={exportXlsx} title={can('print') ? 'ส่งออกรายการที่แสดงเป็นแฟ้ม Excel' : 'ไม่มีสิทธิ์พิมพ์ของเมนูนี้ — ขอสิทธิ์จากผู้ดูแลระบบ'}>📊 ส่งออก Excel</button>
        {r.isFetching && <span className="muted">กำลังโหลด…</span>}
      </div>
      <ErrorBox error={r.error} />
      <p className="muted small">{scope} · {rows.length.toLocaleString()} รายการ · เงินเข้า <Money v={tot.dep.toFixed(2)} /> · เงินออก <Money v={tot.wd.toFixed(2)} />{r.data?.truncated && <span className="bad"> · แสดง 20,000 รายการแรก — เลือกช่วงวันที่ให้สั้นลง</span>}</p>
      <div className="table-wrap" style={{ maxHeight: 'calc(60vh / var(--ui-zoom, 1))' }}>
        <table className="grid">
          <thead><tr><th style={{ width: 100 }}>วันที่</th><th>รายการ (ตามธนาคาร)</th><th style={{ width: 150 }}>ประเภท</th><th className="r">ถอน/เงินออก</th><th className="r">ฝาก/เงินเข้า</th><th className="r">ยอดคงเหลือ</th><th style={{ width: 150 }}>จับคู่กับใบสำคัญ</th>{!imp && <th>แฟ้ม</th>}</tr></thead>
          <tbody>
            {rows.slice(0, 3000).map((s) => (
              <tr key={s.id}>
                <td><DateText v={s.txn_date} />{s.txn_time && <div className="muted small">{s.txn_time}</div>}</td>
                <td><span data-no-i18n>{s.description}</span>{(s.counterparty || s.reference) && <div className="muted small" data-no-i18n>{[s.counterparty, s.reference].filter(Boolean).join(' · ')}</div>}</td>
                <td>{s.type_th}</td><td className="r"><Money v={s.withdrawal} blankZero /></td><td className="r"><Money v={s.deposit} blankZero /></td><td className="r"><Money v={s.balance} /></td>
                <td>{s.matched ? <span className="mono small">{s.vouchers || 'จับคู่แล้ว'}</span> : <span className="muted small">ยังไม่จับคู่</span>}</td>
                {!imp && <td className="muted small" data-no-i18n>{s.file_name}</td>}
              </tr>
            ))}
            {rows.length > 3000 && <tr><td colSpan={8} className="muted">แสดง 3,000 รายการแรกบนจอ — ส่งออก Excel เพื่อดูทั้งหมด {rows.length.toLocaleString()} รายการ</td></tr>}
            {!rows.length && !r.isFetching && <tr><td colSpan={8} className="empty">ไม่มีรายการจากธนาคาร{imp ? 'ในแฟ้มนี้' : 'ในช่วงวันที่นี้'} — นำเข้า Bank statement (Insert)</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ นำเข้าแฟ้ม: เลือกแฟ้ม → จับคู่คอลัมน์ → ตรวจ → ยืนยัน */
type PreviewRow = { row: number; date: string; time: string | null; description: string; reference: string | null; counterparty: string | null; withdrawal: string; deposit: string; balance: string | null;
  type: string; type_th: string; type_source: string; group_daily: boolean; check: boolean | null; expected: string | null; duplicate: boolean; out_of_period: boolean };
type Preview = { sheets: string[]; sheet: number; preview: string[][]; width: number; total_rows: number; mapping: StatementMapping; mapping_source: 'given' | 'template' | 'guess'; template_matches: boolean; has_template: boolean;
  rows: PreviewRow[]; errors: Array<{ row: number; message: string }>; summary: { count: number; new_count: number; duplicates: number; balance_errors: number; out_of_period: number; opening: string | null;
    closing: string | null; from: string | null; to: string | null; deposits: string; withdrawals: string; order: 'asc' | 'desc'; errors: number; skipped: number; stale: number; stale_matched: number };
  period_from: string | null; period_to: string | null; closing_at_to: string | null; stale: StaleRow[] };
/** รายการเดิม (นำเข้าไว้แล้ว) ในช่วงวันที่ของแฟ้มนี้ ที่ไม่มีในแฟ้มนี้ */
type StaleRow = { file_name: string; txn_date: string; txn_time: string | null; description: string; withdrawal: string; deposit: string; balance: string | null; matched: boolean; vouchers: string | null };
/** แฟ้มที่เลือก: Excel/CSV ส่งทั้งแฟ้ม · PDF อ่านตารางในเครื่องแล้วส่งเป็นแถว */
type PickedFile = { name: string; data?: string; rows?: string[][]; pdf?: { pages: number; header_found: boolean; dated_rows: number } };
const colName = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));

function UploadWizard({ bank, hasTemplate, onClose, onDone }: { bank: string; hasTemplate: boolean; onClose: () => void; onDone: (p: { from: string; to: string; proposals: boolean }) => void }) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [mode, setMode] = useState<'add' | 'replace' | null>(null);
  const [pwFile, setPwFile] = useState<{ f: File; wrong: boolean } | null>(null);
  const [pw, setPw] = useState('');
  const [p, setP] = useState<Preview | null>(null);
  const [m, setM] = useState<StatementMapping | null>(null);
  const [sheet, setSheet] = useState(0);
  const [pf, setPf] = useState(''); const [pt, setPt] = useState('');
  const [keep, setKeep] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [askBal, setAskBal] = useState(false);
  const [show, setShow] = useState<'all' | 'problems'>('all');
  const timer = useRef<number>();
  const run = async (f = file, mapping: StatementMapping | null = m, sh = sheet, from = pf, to = pt) => {
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      const res = await api.post<Preview>('/api/v1/bank-statements/preview', { bank_account_id: bank, file_name: f.name, ...(f.rows ? { rows: f.rows } : { data: f.data, sheet: sh }), ...(mapping ? { mapping } : {}), ...(from ? { period_from: from } : {}), ...(to ? { period_to: to } : {}) });
      setP(res); setM(res.mapping);
      if (!res.summary.stale && !res.summary.duplicates) setMode(null);
      // ช่วงวันที่ค่าเริ่มต้น: รายการทั้งแฟ้มอยู่ในเดือนเดียว = ทั้งเดือน (ใบแจ้งยอดรายเดือน) · ข้ามเดือน = วันแรก–วันสุดท้ายของรายการ
      const oneMonth = !!res.period_from && !!res.period_to && res.period_from.slice(0, 7) === res.period_to.slice(0, 7);
      if (!from && res.period_from) setPf(oneMonth ? `${res.period_from.slice(0, 7)}-01` : res.period_from);
      if (!to && res.period_to) setPt(oneMonth ? endOfMonth(res.period_to) : res.period_to);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const pick = async (f: File | undefined, password?: string) => {
    if (!f) return;
    setP(null); setM(null); setPf(''); setPt(''); setSheet(0); setMode(null); setErr(null);
    try {
      let v: PickedFile;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        setBusy(true);
        try {
          const t = await readStatementPdf(f, password);
          setPwFile(null); setPw('');
          if (t.text_items < 20 || !t.dated_rows) throw new Error('อ่านรายการจาก PDF นี้ไม่พบ — แฟ้มอาจเป็นภาพสแกน (ไม่มีตัวอักษรในแฟ้ม) · ดาวน์โหลดใบแจ้งยอด PDF จากเว็บ/แอปธนาคารใหม่ หรือส่งออกเป็น Excel/CSV');
          v = { name: f.name, rows: t.rows, pdf: { pages: t.pages, header_found: t.header_found, dated_rows: t.dated_rows } };
        } catch (e) {
          if (e instanceof PdfPasswordError) { setPwFile({ f, wrong: e.wrong }); setFile(null); return; }
          throw e;
        } finally { setBusy(false); }
      } else v = { name: f.name, data: await readBase64(f) };
      setFile(v); await run(v, null, 0, '', '');
    } catch (e) { setErr(e); }
  };
  // เปลี่ยนการจับคู่คอลัมน์ → ตรวจใหม่ (รอพิมพ์เสร็จ)
  const change = (patch: Partial<StatementMapping>) => { if (!m) return; const next = { ...m, ...patch }; setM(next); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void run(file, next), 350); };
  const doImport = async () => {
    if (!file || !m || !p || busy) return;
    setBusy(true); setErr(null);
    try {
      const res = await api.post<{ imported: number; duplicates: number; replaced: number; taken: number; removed_files: number; auto_matched: number; statement_saved: boolean }>('/api/v1/bank-statements/import', { bank_account_id: bank, file_name: file.name,
        ...(file.rows ? { rows: file.rows } : { data: file.data, sheet }), mapping: m, period_from: pf, period_to: pt, save_template: keep, mode: mode ?? 'add' });
      toast(mode === 'replace'
        ? `แทนที่แฟ้มเดิมแล้ว · รายการใหม่ ${res.imported}${res.taken ? ` · รายการเดิมย้ายมาแฟ้มนี้ ${res.taken}` : ''}${res.replaced ? ` · ลบรายการเดิมที่ไม่มีในแฟ้มนี้ ${res.replaced}` : ''}${res.removed_files ? ` · แฟ้มเดิมที่ถูกแทนที่ ${res.removed_files} แฟ้ม` : ''}${res.auto_matched ? ` · จับคู่อัตโนมัติ ${res.auto_matched} คู่` : ''}`
        : `นำเข้า ${res.imported} รายการ${res.duplicates ? ` (ข้ามรายการซ้ำ ${res.duplicates})` : ''}${res.auto_matched ? ` · จับคู่อัตโนมัติ ${res.auto_matched} คู่` : ''}`);
      onDone({ from: pf, to: pt, proposals: true });
    } catch (e) { setErr(e); setAskBal(false); } finally { setBusy(false); }
  };
  const staleN = p?.summary.stale ?? 0;
  const dupN = p?.summary.duplicates ?? 0;
  const overlap = staleN > 0 || dupN > 0;   // ช่วงวันที่ของแฟ้มนี้มีรายการที่นำเข้าไว้แล้ว → ต้องเลือก แทนที่/เพิ่ม
  const ready = !!p && !p.errors.length && !!pf && !!pt && (!overlap || mode !== null)
    && (mode === 'replace' ? !p.summary.stale_matched : p.summary.new_count > 0);
  const tryImport = () => { if (!ready) return; if (p!.summary.balance_errors) setAskBal(true); else void doImport(); };
  useHotkeys({ F9: ready ? tryImport : undefined }, [ready, p, m, pf, pt, keep, mode]);
  const cols = Array.from({ length: Math.max(1, p?.width ?? 0) }, (_, i) => i);
  const head = p && m && m.header_row >= 0 ? p.preview[m.header_row] ?? [] : [];
  const colOpt = (i: number) => `${colName(i)}${head[i] ? ` · ${head[i]}` : ''}`;
  const ColSel = ({ k, label, req }: { k: 'date' | 'time' | 'withdrawal' | 'deposit' | 'amount' | 'drcr' | 'balance' | 'reference' | 'counterparty'; label: string; req?: boolean }) => (
    <Field label={label} req={req}><select value={m?.[k] ?? ''} onChange={(e) => change({ [k]: e.target.value === '' ? null : Number(e.target.value) } as Partial<StatementMapping>)} aria-label={label}>
      {!req && <option value="">— ไม่มี —</option>}{cols.map((i) => <option key={i} value={i}>{colOpt(i)}</option>)}</select></Field>);
  const rows = (p?.rows ?? []).filter((r) => show === 'all' || r.check === false || r.duplicate || r.out_of_period);
  return (
    <Modal title="นำเข้า Bank statement (Excel / CSV / PDF)" size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>ปิด <kbd>Esc</kbd></button><button className="primary" disabled={!ready || busy} onClick={tryImport}
        title={overlap && mode === null ? 'เลือกก่อนว่าแฟ้มนี้เป็นแฟ้มแก้ไข หรือเพิ่มรายการใหม่' : undefined}>{mode === 'replace' ? <>แทนที่แฟ้มเดิม · ใหม่ {(p?.summary.new_count ?? 0).toLocaleString()}{staleN ? <> · ลบเดิม {staleN.toLocaleString()}</> : null}</> : <>นำเข้า {p ? `${p.summary.new_count.toLocaleString()} รายการ` : ''}</>} <kbd>F9</kbd></button></>}>
      <div onKeyDown={(e) => navKey(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="toolbar">
          <label className="btn primary-soft">📂 เลือกแฟ้มจากธนาคาร (.xlsx / .xls / .csv / .pdf)…<input type="file" accept=".xlsx,.xls,.csv,.txt,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {file && <span className="muted">{file.name}{file.pdf ? ` · PDF ${file.pdf.pages} หน้า` : ''}{p ? ` · ${p.total_rows.toLocaleString()} แถว` : ''}</span>}
          {p && p.sheets.length > 1 && <label>แผ่นงาน <select value={sheet} onChange={(e) => { const s = Number(e.target.value); setSheet(s); void run(file, null, s); }}>{p.sheets.map((s, i) => <option key={i} value={i}>{s}</option>)}</select></label>}
          {busy && <span className="muted">กำลังตรวจแฟ้ม…</span>}
        </div>
        {!file && !pwFile && <p className="muted">ส่งออกรายการเคลื่อนไหวจากเว็บ/แอปธนาคารเป็น Excel หรือ CSV หรือใช้ใบแจ้งยอด PDF ที่ดาวน์โหลดจากธนาคาร แล้วเลือกแฟ้ม — ระบบอ่านให้ก่อน ยังไม่บันทึกจนกว่าจะกด นำเข้า · PDF อ่านในเครื่องนี้ ไม่ส่งแฟ้มออกไป{hasTemplate ? ' · บัญชีนี้มีรูปแบบคอลัมน์ที่จำไว้แล้ว ใช้ให้อัตโนมัติเมื่อหัวตารางตรงกัน' : ''}</p>}
        {pwFile && <div className="notebox warn" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>{pwFile.wrong ? 'รหัสผ่านไม่ถูกต้อง — พิมพ์ใหม่' : `แฟ้ม ${pwFile.f.name} ล็อกรหัสผ่าน (ธนาคารมักใช้วันเกิดหรือเลขประจำตัว) — พิมพ์รหัสผ่านของแฟ้ม`}</span>
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pw) { e.preventDefault(); e.stopPropagation(); void pick(pwFile.f, pw); } }} aria-label="รหัสผ่านแฟ้ม PDF" autoComplete="off" style={{ width: 200 }} />
          <button className="primary" disabled={!pw || busy} onClick={() => void pick(pwFile.f, pw)}>เปิดแฟ้ม</button>
          <span className="muted small">รหัสผ่านใช้เปิดแฟ้มในเครื่องนี้เท่านั้น ไม่บันทึกและไม่ส่งไปที่ใด</span>
        </div>}
        {file?.pdf && !file.pdf.header_found && <p className="warn small">⚠ หาแถวหัวตารางใน PDF ไม่พบ — คอลัมน์อาจเหลื่อมกัน ตรวจการจับคู่คอลัมน์และยอดคงเหลือให้ดี หรือใช้แฟ้ม Excel/CSV จากธนาคาร</p>}
        <ErrorBox error={err} />
        {p && m && <>
          <p className="small">{p.mapping_source === 'template' ? <Pill tone="n">ใช้รูปแบบคอลัมน์ที่จำไว้ของบัญชีนี้</Pill> : p.mapping_source === 'guess' ? <Pill tone="c">ระบบเดาคอลัมน์จากหัวตาราง — ตรวจให้ถูกก่อนนำเข้า</Pill> : <Pill tone="m">ตามที่เลือก</Pill>}</p>
          <fieldset className="bsr-map">
            <legend>จับคู่คอลัมน์</legend>
            <Field label="แถวหัวตาราง" hint="0 = ไม่มีหัวตาราง"><input type="number" min={0} value={m.header_row + 1} onChange={(e) => { const v = Math.max(0, Number(e.target.value) || 0) - 1; change({ header_row: v, first_row: Math.max(m.first_row, v + 1) }); }} /></Field>
            <Field label="ข้อมูลเริ่มแถวที่"><input type="number" min={1} value={m.first_row + 1} onChange={(e) => change({ first_row: Math.max(1, Number(e.target.value) || 1) - 1 })} /></Field>
            <ColSel k="date" label="วันที่" req />
            <Field label="รูปแบบวันที่"><select value={m.date_order} onChange={(e) => change({ date_order: e.target.value as StatementMapping['date_order'] })}><option value="dmy">วว/ดด/ปปปป</option><option value="mdy">ดด/วว/ปปปป</option><option value="ymd">ปปปป-ดด-วว</option></select></Field>
            <Field label="ปี"><select value={m.year} onChange={(e) => change({ year: e.target.value as StatementMapping['year'] })}><option value="auto">ดูจากตัวเลข (2569 = พ.ศ.)</option><option value="be">พ.ศ.</option><option value="ce">ค.ศ.</option></select></Field>
            <ColSel k="time" label="เวลา" />
            <Field label="รายการ/รายละเอียด" hint="เลือกได้หลายคอลัมน์ (ต่อกัน)">
              <span className="chips">{cols.map((i) => <button key={i} type="button" className={cx('chip', m.description.includes(i) && 'on')} onClick={() => change({ description: m.description.includes(i) ? m.description.filter((x) => x !== i) : [...m.description, i].sort((a, b) => a - b) })}>{colOpt(i)}</button>)}</span>
            </Field>
            <Field label="จำนวนเงิน"><select value={m.amount_mode} onChange={(e) => change({ amount_mode: e.target.value as StatementMapping['amount_mode'] })}><option value="split">คอลัมน์ถอน/ฝากแยกกัน</option><option value="signed">คอลัมน์เดียว มีเครื่องหมาย +/−</option><option value="drcr">คอลัมน์เดียว + คอลัมน์ DR/CR</option></select></Field>
            {m.amount_mode === 'split' ? <><ColSel k="withdrawal" label="ถอน/เงินออก" req /><ColSel k="deposit" label="ฝาก/เงินเข้า" req /></> : <ColSel k="amount" label="จำนวนเงิน" req />}
            {m.amount_mode === 'drcr' && <ColSel k="drcr" label="คอลัมน์ DR/CR" req />}
            {m.amount_mode === 'signed' && <Field label="ค่าบวก ="><select value={m.sign_positive} onChange={(e) => change({ sign_positive: e.target.value as 'D' | 'W' })}><option value="D">เงินเข้า (ฝาก)</option><option value="W">เงินออก (ถอน)</option></select></Field>}
            <ColSel k="balance" label="ยอดคงเหลือ" />
            <ColSel k="reference" label="เลขที่อ้างอิง/เช็ค" />
            <ColSel k="counterparty" label="ผู้โอน/ผู้รับ" />
          </fieldset>
          <details>
            <summary>แถวต้นแฟ้ม (ดูตำแหน่งคอลัมน์)</summary>
            <div className="table-wrap" style={{ maxHeight: 220 }}>
              <table className="grid small"><thead><tr><th>แถว</th>{cols.map((i) => <th key={i}>{colName(i)}</th>)}</tr></thead>
                <tbody>{p.preview.slice(0, 15).map((row, ri) => <tr key={ri} className={cx(ri === m.header_row && 'selected')}><td className="muted">{ri + 1}</td>{cols.map((i) => <td key={i}>{row[i] ?? ''}</td>)}</tr>)}</tbody></table>
            </div>
          </details>
          <div className="kpis bsr-kpis">
            <div className="kpi"><span>รายการในแฟ้ม</span><b>{p.summary.count.toLocaleString()}</b></div>
            <div className="kpi"><span>ใหม่ (จะนำเข้า)</span><b>{p.summary.new_count.toLocaleString()}</b></div>
            <div className="kpi"><span>ซ้ำ — นำเข้าแล้ว (ข้าม)</span><b className={p.summary.duplicates ? 'warn' : ''}>{p.summary.duplicates.toLocaleString()}</b></div>
            <div className="kpi"><span>ยอดคงเหลือไม่ต่อเนื่อง</span><b className={p.summary.balance_errors ? 'bad' : ''}>{p.summary.balance_errors ? `${p.summary.balance_errors} แถว` : '✓ ต่อเนื่องทุกแถว'}</b></div>
            <div className="kpi"><span>ยอดยกมา → คงเหลือ</span><b><Money v={p.summary.opening} /> → <Money v={p.summary.closing} /></b></div>
          </div>
          {!!p.errors.length && <div className="errbox" role="alert"><b>อ่านไม่ได้ {p.errors.length} แถว — แก้การจับคู่คอลัมน์/รูปแบบวันที่ หรือแก้แฟ้ม</b><ul>{p.errors.slice(0, 8).map((e) => <li key={e.row}>แถว {e.row}: {e.message}</li>)}</ul></div>}
          {p.summary.order === 'desc' && <p className="muted small">แฟ้มเรียงจากใหม่ไปเก่า — ระบบเรียงตามวันที่ให้แล้ว</p>}
          {overlap && <fieldset className="bsr-replace" data-testid="bsr-replace">
            {staleN > 0
              ? <legend>มีรายการที่นำเข้าไว้แล้ว {staleN.toLocaleString()} รายการ ในช่วงวันที่ของแฟ้มนี้ แต่ไม่มีในแฟ้มนี้ — เลือกก่อนนำเข้า</legend>
              : <legend>แฟ้มนี้มีรายการที่นำเข้าไว้แล้ว {dupN.toLocaleString()} รายการ — เลือกก่อนนำเข้า</legend>}
            <label className="inline chk"><input type="radio" name="bsr-mode" checked={mode === 'replace'} disabled={p.summary.stale_matched > 0} onChange={() => setMode('replace')} />
              <span><b>แฟ้มแก้ไข — แทนที่ของเดิม</b> <span>· แฟ้มนี้แทนแฟ้มเดิมของช่วงนี้: รายการที่เหมือนเดิมย้ายมาอยู่แฟ้มนี้ (คู่ที่จับไว้คงอยู่)</span>{staleN > 0 && <span> · ลบรายการเดิม {staleN.toLocaleString()} รายการด้านล่าง</span>} <span>· แฟ้มเดิมที่ไม่เหลือรายการหายจากแท็บแฟ้มที่นำเข้า</span>
                {p.summary.stale_matched > 0 && <span className="bad"> — ทำไม่ได้: มี {p.summary.stale_matched} รายการจับคู่กับใบสำคัญแล้ว ยกเลิกการจับคู่ก่อน (แท็บ จับคู่แล้ว)</span>}</span></label>
            <label className="inline chk"><input type="radio" name="bsr-mode" checked={mode === 'add'} onChange={() => setMode('add')} />
              <span><b>เพิ่มเฉพาะรายการใหม่</b> · รายการเดิมและแฟ้มเดิมคงไว้ทั้งหมด (เช่น เดือนใหม่ที่วันที่คาบกัน หรือแฟ้มนี้เป็นอีกแฟ้มของช่วงเดียวกัน)</span></label>
            {staleN > 0 && <details>
              <summary>ดูรายการเดิมที่ไม่มีในแฟ้มนี้ ({staleN.toLocaleString()})</summary>
              <div className="table-wrap" style={{ maxHeight: 220 }}>
                <table className="grid small"><thead><tr><th>วันที่</th><th>รายการ (ตามธนาคาร)</th><th className="r">ถอน</th><th className="r">ฝาก</th><th className="r">คงเหลือ</th><th>จากแฟ้ม</th><th>จับคู่กับ</th></tr></thead>
                  <tbody>{p.stale.slice(0, 500).map((s, i) => <tr key={i}><td><DateText v={s.txn_date} /></td><td data-no-i18n>{s.description}</td><td className="r"><Money v={s.withdrawal} blankZero /></td><td className="r"><Money v={s.deposit} blankZero /></td>
                    <td className="r"><Money v={s.balance} /></td><td className="muted" data-no-i18n>{s.file_name}</td><td>{s.matched ? <span className="bad mono">{s.vouchers || 'จับคู่แล้ว'}</span> : ''}</td></tr>)}</tbody></table>
              </div>
            </details>}
          </fieldset>}
          <div className="toolbar">
            <label>ช่วงวันที่ของใบแจ้งยอด <DateInput value={pf} onChange={(v) => { setPf(v); void run(file, m, sheet, v, pt); }} /></label>
            <label>ถึง <DateInput value={pt} onChange={(v) => { setPt(v); void run(file, m, sheet, pf, v); }} /></label>
            {!!p.summary.out_of_period && <span className="warn">⚠ {p.summary.out_of_period} รายการอยู่นอกช่วงนี้ (ยังนำเข้า)</span>}
            <label className="inline chk"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> จำรูปแบบคอลัมน์นี้ไว้ใช้ครั้งต่อไป</label>
            <select value={show} onChange={(e) => setShow(e.target.value as 'all' | 'problems')} aria-label="แสดง"><option value="all">ทุกรายการ</option><option value="problems">เฉพาะที่ต้องตรวจ</option></select>
          </div>
          <div className="table-wrap" style={{ maxHeight: 'calc(38vh / var(--ui-zoom, 1))' }}>
            <table className="grid">
              <thead><tr><th style={{ width: 50 }}>แถว</th><th style={{ width: 96 }}>วันที่</th><th>รายการ</th><th style={{ width: 130 }}>ประเภท</th><th className="r">ถอน</th><th className="r">ฝาก</th><th className="r">คงเหลือ</th><th style={{ width: 110 }}>ตรวจ</th></tr></thead>
              <tbody>
                {rows.slice(0, 1000).map((r) => (
                  <tr key={r.row} className={cx(r.check === false && 'bad-row', r.duplicate && 'muted')}>
                    <td className="muted">{r.row}</td><td><DateText v={r.date} />{r.time && <div className="muted small">{r.time}</div>}</td><td><span data-no-i18n>{r.description}</span>{r.reference && <span className="muted mono"> · {r.reference}</span>}</td>
                    <td>{r.type_th}</td><td className="r"><Money v={r.withdrawal} blankZero /></td><td className="r"><Money v={r.deposit} blankZero /></td><td className="r"><Money v={r.balance} /></td>
                    <td>{r.duplicate ? <Pill tone="x">ซ้ำ — ข้าม</Pill> : r.check === false ? <span className="bad" title={`ยอดก่อนหน้า + ฝาก − ถอน = ${r.expected}`}>✕ ควรเป็น <Money v={r.expected} /></span> : r.check ? <span className="ok">✓</span> : ''}
                      {r.out_of_period && <div className="warn small">นอกช่วง</div>}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={8} className="empty">{show === 'problems' ? 'ไม่มีรายการที่ต้องตรวจ' : 'ไม่พบรายการ — ตรวจแถวหัวตารางและคอลัมน์วันที่/จำนวนเงิน'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
      </div>
      {askBal && p && <Confirm title="ยอดคงเหลือไม่ต่อเนื่อง" okText="นำเข้าต่อ" onClose={() => setAskBal(false)} onOk={() => void doImport()}
        text={`มี ${p.summary.balance_errors} แถวที่ ยอดก่อนหน้า + ฝาก − ถอน ไม่เท่ายอดคงเหลือ — แฟ้มอาจขาดบางรายการหรือเรียงผิด ตรวจแฟ้มก่อนดีกว่า · นำเข้าต่อหรือไม่?`} />}
    </Modal>
  );
}

/* ------------------------------------------------------------------ เปลี่ยนประเภทรายการ */
function TypeDialog({ line, onClose, onSaved }: { line: StmtLine; onClose: () => void; onSaved: (s: StmtLine) => void }) {
  const [t, setT] = useState(line.txn_type);
  const [g, setG] = useState(line.group_daily);
  const [err, setErr] = useState<unknown>(null);
  const save = async () => {
    try { await api.put(`/api/v1/bank-statements/lines/${line.id}`, { txn_type: t, group_daily: g }); toast('เปลี่ยนประเภทแล้ว'); onSaved({ ...line, txn_type: t, group_daily: g }); } catch (e) { setErr(e); }
  };
  useHotkeys({ F9: () => void save() }, [t, g]);
  return (
    <Modal title="ประเภทรายการธนาคาร" size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" onClick={() => void save()}>บันทึก <kbd>F9</kbd></button></>}>
      <p className="small"><DateText v={line.txn_date} /> <span data-no-i18n>{line.description}</span> <Money v={line.amount} /></p>
      <ErrorBox error={err} />
      <Field label="ประเภท" req><select autoFocus value={t} onChange={(e) => { setT(e.target.value); setG(bankTxnType(e.target.value).group_daily); }}>{BANK_TXN_TYPES.map((x) => <option key={x.code} value={x.code}>{x.th}</option>)}</select></Field>
      <label className="inline chk"><input type="checkbox" checked={g} onChange={(e) => setG(e.target.checked)} /> รวมยอดรายวันก่อนจับคู่ (เช่น KShop/แม่มณี/wallet ที่บันทึกบัญชีเป็นยอดรวม)</label>
    </Modal>
  );
}

/* ------------------------------------------------------------------ วิธีจับคู่รายการ (เจ้าของ 15/12/2569: 3 ข้อเข้าใจง่าย + กฎจัดประเภทอยู่ใน ขั้นสูง) */
function RulesDialog({ bank, setup, onClose, onChanged, onUpdate }: { bank: string; setup: Setup; onClose: () => void; onChanged: () => void; onUpdate: () => void }) {
  const can = useCan('FI.BK.REC');
  const qc = useQueryClient();
  const [changed, setChanged] = useState(false);
  const changedNow = () => { setChanged(true); onChanged(); };
  // ข้อ 2 ปิด = จำนวนวัน 0 (จับคู่เฉพาะวันที่ตรงกัน) · เปิดใหม่ใช้ 3 วัน
  const [near, setNear] = useState(setup.match_days > 0);
  const [days, setDays] = useState(String(setup.match_days > 0 ? setup.match_days : 3));
  const [auto, setAuto] = useState(setup.auto_accept);
  const [daily, setDaily] = useState(setup.daily_total);
  const [edit, setEdit] = useState<Partial<Rule> | null>(null);
  const [del, setDel] = useState<Rule | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const saveSettings = async () => {
    setErr(null);
    try { await api.put('/api/v1/bank-statements/settings', { bank_account_id: bank, match_days: near ? Number(days) : 0, auto_accept: auto, daily_total: daily }); toast('บันทึกวิธีจับคู่แล้ว'); void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); changedNow(); } catch (e) { setErr(e); }
  };
  useHotkeys({ Insert: can('edit') ? () => setEdit({ seq: 100, status: 'A', txn_type: 'OTHER', group_daily: false }) : undefined }, []);
  return (
    <Modal title="วิธีจับคู่รายการ" size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>ปิด <kbd>Esc</kbd></button><button className={cx(changed && 'primary')} onClick={() => { onClose(); onUpdate(); }} title="ปิดหน้าต่างแล้วคำนวณผลกระทบยอดใหม่ด้วยกฎและค่าล่าสุด">🔄 ปิดและปรับปรุงการกระทบยอด</button></>}>
      <ErrorBox error={err} />
      <p>ระบบเทียบรายการในใบแจ้งยอดธนาคารกับรายการที่ลงบัญชีเงินฝากนี้ทีละข้อ — <b>เงินเข้าเทียบกับเงินเข้า เงินออกเทียบกับเงินออก</b> · เช็คที่เลขที่เช็คและยอดเงินตรงกัน จับคู่ให้เสมอ</p>
      <fieldset onKeyDown={(e) => navKey(e, () => void saveSettings())} className="bsr-rules">
        <legend>ข้อที่ใช้จับคู่ (บัญชีเงินฝากนี้)</legend>
        <div className="notebox" data-testid="match-rule-1">
          <b>ข้อ 1 · ยอดเงินตรง และวันที่ตรงกัน</b>
          <div className="muted small">เช่น ธนาคาร 5 พ.ย. เงินเข้า 1,500.00 = ใบสำคัญรับเงิน 5 พ.ย. 1,500.00 (ใช้เสมอ)</div>
          <label className="inline chk"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} disabled={!can('edit')} /> ยืนยันให้เลย เมื่อมีคู่เดียว (ไม่ต้องติ๊ก) — มีหลายรายการยอดเท่ากัน ระบบเสนอให้ติ๊กเอง</label>
        </div>
        <div className="notebox" data-testid="match-rule-2">
          <label className="inline chk"><input type="checkbox" checked={near} onChange={(e) => setNear(e.target.checked)} disabled={!can('edit')} /> <b>ข้อ 2 · ยอดเงินตรง แต่วันที่ห่างกันได้ไม่เกิน</b></label>{' '}
          <input type="number" min={1} max={31} value={days} onChange={(e) => setDays(e.target.value)} disabled={!can('edit') || !near} aria-label="จำนวนวันที่ห่างกันได้" style={{ width: 64 }} /> วัน
          <div className="muted small">เช่น คีย์รับชำระ 3 พ.ย. แต่เงินเข้าธนาคาร 5 พ.ย. — ระบบเสนอคู่ให้ติ๊กยืนยัน (ไม่ยืนยันเอง) · ปิดข้อนี้ = จับคู่เฉพาะวันที่ตรงกัน</div>
        </div>
        <div className="notebox" data-testid="match-rule-3">
          <label className="inline chk"><input type="checkbox" checked={daily} onChange={(e) => setDaily(e.target.checked)} disabled={!can('edit')} /> <b>ข้อ 3 · บัญชีลงยอดรวมของวัน แต่ธนาคารมีหลายรายการ → เทียบยอดรวมทั้งวัน</b></label>
          <div className="muted small">เช่น ธนาคาร 5 พ.ย. เงินเข้า 12 รายการ รวม 18,450.00 = ใบสำคัญยอดขายวันที่ 5 พ.ย. 18,450.00 · ใช้ทั้งเงินเข้าและเงินออก วันที่ห่างได้ตามข้อ 2 · ระบบเสนอคู่ให้ติ๊กยืนยันเสมอ</div>
        </div>
        {can('edit') && <div className="toolbar"><button className="primary" onClick={() => void saveSettings()}>บันทึกวิธีจับคู่</button><span className="muted small">บันทึกแล้วกด 🔄 ปิดและปรับปรุงการกระทบยอด เพื่อดูผลใหม่</span></div>}
      </fieldset>
      <details className="bsr-advanced" data-testid="match-advanced">
        <summary><b>ขั้นสูง: กฎจัดประเภทรายการ</b> <span className="muted small">— ใช้เมื่อธนาคารเขียนรายการแบบเฉพาะของบริษัท ปกติไม่ต้องตั้ง ({setup.rules.length} กฎ)</span></summary>
      <div className="toolbar"><b>กฎของบริษัท</b><span className="muted small">ตรวจตามลำดับ กฎแรกที่ตรงใช้ก่อนคำทั่วไป</span><InfoTip text={RULE_HELP} label="กฎใช้ทำอะไร" />
        {can('edit') && <button onClick={() => setEdit({ seq: 100, status: 'A', txn_type: 'OTHER', group_daily: false })}>+ เพิ่มกฎ <kbd>Ins</kbd></button>}
        {can('edit') && <button onClick={() => setEdit(DAILY_SALES_RULE(bank))} title="กฎสำเร็จรูป: เงินเข้าทีละรายการ (โอน/QR/พร้อมเพย์) รวมเป็นยอดของวัน แล้วจับคู่กับยอดขายรวมที่ลงบัญชีวันนั้น — ตรวจคำในรายการให้ตรงกับธนาคารก่อนบันทึก">+ กฎสำเร็จรูป: รวมยอดขายรายวัน</button>}</div>
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th className="r">ลำดับ</th><th>ข้อความในรายการ</th><th>เงินเข้า/ออก</th><th>ช่วงยอด</th><th>ประเภท</th><th>บัญชีที่เสนอ</th><th>บัญชีเงินฝาก</th><th>สถานะ</th></tr></thead>
          <tbody>
            {setup.rules.map((r) => (
              <tr key={r.id} className="row-open" tabIndex={0} onClick={() => can('edit') && setEdit(r)} onKeyDown={(e) => e.key === 'Enter' && can('edit') && setEdit(r)}>
                <td className="r">{r.seq}</td><td>{r.contains}</td><td>{r.direction === 'D' ? 'เงินเข้า' : r.direction === 'W' ? 'เงินออก' : 'ทั้งสอง'}</td>
                <td>{r.amount_min || r.amount_max ? <><Money v={r.amount_min} /> – <Money v={r.amount_max} /></> : ''}</td>
                <td>{bankTxnType(r.txn_type).th}{r.group_daily && <div className="muted small">รวมยอดรายวัน</div>}</td><td className="mono">{r.account_no} {r.account_name}</td><td>{r.bank_code ?? 'ทุกบัญชี'}</td>
                <td>{r.status === 'A' ? <Pill tone="n">ใช้</Pill> : <Pill tone="x">เลิกใช้</Pill>} {can('edit') && <button className="small danger" onClick={(e) => { e.stopPropagation(); setDel(r); }}>ลบ</button>}</td>
              </tr>
            ))}
            {!setup.rules.length && <tr><td colSpan={8} className="empty">ยังไม่มีกฎ — ระบบใช้คำทั่วไป (ฝากเงินสด ถอนเงินสด ค่าธรรมเนียม ดอกเบี้ย KShop แม่มณี พร้อมเพย์ ฯลฯ)</td></tr>}
          </tbody>
        </table>
      </div>
      </details>
      {edit && <RuleForm bank={bank} rule={edit} title={edit.id ? 'แก้ไขกฎ' : 'เพิ่มกฎ'} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); changedNow(); }} />}
      {del && <Confirm title="ลบกฎ" danger okText="ลบกฎ" text={`ลบกฎ "${del.contains ?? bankTxnType(del.txn_type).th}" — รายการที่จัดด้วยกฎนี้จะจัดประเภทใหม่ตามกฎที่เหลือ/คำทั่วไป`} onClose={() => setDel(null)}
        onOk={async () => { try { await api.del(`/api/v1/bank-statements/rules/${del.id}`); toast('ลบกฎแล้ว'); void qc.invalidateQueries({ queryKey: ['bank-stmt-setup'] }); changedNow(); } catch (e) { toastError(e); } setDel(null); }} />}
    </Modal>
  );
}

/** คำอธิบายกฎ (ⓘ) — เจ้าของ 15/12/2569 "การเพิ่มกฎจับคู่ของแต่ละบริษัทไม่เหมือนกัน ให้เพิ่มได้ และต้องอธิบายตรงไหนอย่างไร" */
const RULE_HELP = 'กฎบอกระบบว่ารายการธนาคารแบบไหนเป็นประเภทอะไร และจับคู่อย่างไร — ระบบอ่านคำในรายการ (เช่น K SHOP, ค่าธรรมเนียม) ตรวจกฎตามลำดับ กฎแรกที่ตรงใช้ก่อน ถ้าไม่ตรงกฎใดใช้คำทั่วไป · '
  + 'ใช้กฎเมื่อธนาคารเขียนรายการแบบเฉพาะของบริษัท เช่น โอนจากเครื่อง EDC ของร้าน หรืออยากให้ปุ่มเสนอใบสำคัญใช้บัญชีที่กำหนด · แก้กฎแล้วกด 🔄 ปรับปรุงการกระทบยอด';
const DAILY_HELP = 'รวมยอดรายวันก่อนจับคู่: ใช้เมื่อบัญชีบันทึกยอดขายเป็นยอดรวมของวัน แต่เงินเข้าธนาคารทีละรายการ (เช่น ร้านอาหารรับโอน/QR ทั้งวัน แล้วลงบัญชีขายวันละใบ) — '
  + 'ระบบรวมเงินเข้าของวันเดียวกันที่ตรงกฎนี้ เช่น 5 ธ.ค. เข้า 12 รายการ รวม 18,450.00 แล้วเสนอจับคู่กับยอดที่ลงบัญชีวันที่ 5 ธ.ค. 18,450.00 (วันที่ห่างได้ตามค่าการจับคู่) · คู่แบบนี้ต้องติ๊กยืนยันเองเสมอ · '
  + 'ยอดรวมไม่เท่ากัน = ยังไม่จับคู่ ตรวจว่ามีรายการที่ไม่ใช่ยอดขายปนอยู่ (ใช้ ยอดตั้งแต่/ยอดไม่เกิน หรือคำในรายการกรองออก)';
const DAILY_SALES_RULE = (bank: string): Partial<Rule> => ({ seq: 50, status: 'A', contains: 'รับโอน|โอนเข้า|พร้อมเพย์|PROMPTPAY|QR|K SHOP|แม่มณี|TRANSFER IN', direction: 'D', txn_type: 'QR', group_daily: true, bank_account_id: bank });

function RuleForm({ bank, rule, title, onClose, onSaved }: { bank: string; rule: Partial<Rule>; title: string; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Partial<Rule>>({ ...rule, bank_account_id: rule.id ? rule.bank_account_id ?? null : rule.bank_account_id ?? null });
  const [apply, setApply] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Rule>) => setV((x) => ({ ...x, ...p }));
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    const body = { seq: Number(v.seq ?? 100), contains: v.contains || null, direction: v.direction ?? null, amount_min: v.amount_min || null, amount_max: v.amount_max || null, txn_type: v.txn_type ?? 'OTHER',
      gl_account_id: v.gl_account_id ?? null, group_daily: !!v.group_daily, status: v.status ?? 'A', bank_account_id: v.bank_account_id ?? null, apply };
    try {
      const r = v.id ? await api.put<{ reclassified: number }>(`/api/v1/bank-statements/rules/${v.id}`, body) : await api.post<{ reclassified: number }>('/api/v1/bank-statements/rules', body);
      toast(`บันทึกกฎแล้ว${r.reclassified ? ` — จัดประเภทใหม่ ${r.reclassified} รายการ` : ''}`); onSaved();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: () => void save() }, [v, apply]);
  return (
    <Modal title={title} onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" disabled={busy} onClick={() => void save()}>บันทึก <kbd>F9</kbd></button></>}>
      <ErrorBox error={err} />
      <div className="form-grid" onKeyDown={(e) => navKey(e, () => void save())}>
        <Field label="ข้อความที่มีในรายการ" hint="หลายคำคั่นด้วย | = คำใดก็ได้ · ไม่สนช่องว่าง/ตัวพิมพ์"><input autoFocus value={v.contains ?? ''} maxLength={200} onChange={(e) => set({ contains: e.target.value })} placeholder="เช่น K SHOP|แม่มณี" /></Field>
        <Field label="เงินเข้า/ออก"><select value={v.direction ?? ''} onChange={(e) => set({ direction: (e.target.value || null) as Rule['direction'] })}><option value="">ทั้งสองทาง</option><option value="D">เงินเข้า</option><option value="W">เงินออก</option></select></Field>
        <Field label="ยอดตั้งแต่"><MoneyInput value={v.amount_min ?? ''} onChange={(x) => set({ amount_min: x })} /></Field>
        <Field label="ยอดไม่เกิน"><MoneyInput value={v.amount_max ?? ''} onChange={(x) => set({ amount_max: x })} /></Field>
        <Field label="ประเภท" req><select value={v.txn_type ?? 'OTHER'} onChange={(e) => set({ txn_type: e.target.value, group_daily: bankTxnType(e.target.value).group_daily })}>{BANK_TXN_TYPES.map((t) => <option key={t.code} value={t.code}>{t.th}</option>)}</select></Field>
        <Field label="บัญชีที่เสนอในใบสำคัญ" hint="ใช้กับปุ่มเสนอใบสำคัญ (ค่าธรรมเนียม ดอกเบี้ย ฯลฯ) — ว่าง = บัญชีมาตรฐานตามประเภท"><AccountCell value={v.gl_account_id ?? null} onChange={(a) => set({ gl_account_id: a?.id ?? null })} /></Field>
        <Field label="ใช้กับ"><select value={v.bank_account_id ? 'this' : 'all'} onChange={(e) => set({ bank_account_id: e.target.value === 'this' ? bank : null })}><option value="all">ทุกบัญชีเงินฝาก</option><option value="this">เฉพาะบัญชีนี้</option></select></Field>
        <Field label="ลำดับ" hint="น้อยตรวจก่อน"><input type="number" min={0} value={v.seq ?? 100} onChange={(e) => set({ seq: Number(e.target.value) })} /></Field>
        <Field label="สถานะ"><select value={v.status ?? 'A'} onChange={(e) => set({ status: e.target.value })}><option value="A">ใช้</option><option value="I">เลิกใช้</option></select></Field>
      </div>
      <div><label className="inline chk"><input type="checkbox" checked={!!v.group_daily} onChange={(e) => set({ group_daily: e.target.checked })} /> รวมยอดรายวันก่อนจับคู่ (บัญชีบันทึกเป็นยอดรวมของวัน)</label>
        <InfoTip text={DAILY_HELP} label="รวมยอดรายวันคืออะไร" /></div>
      {!!v.group_daily && <p className="muted small">ตัวอย่าง: เงินเข้า 12 รายการของวันที่ 5 รวม 18,450.00 → ระบบเสนอคู่กับยอดขายที่ลงบัญชีวันที่ 5 ยอด 18,450.00 ให้ติ๊กยืนยัน</p>}
      <label className="inline chk"><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> จัดประเภทรายการที่นำเข้าแล้วใหม่ตามกฎ (ไม่ทับรายการที่ผู้ใช้เลือกเอง)</label>
    </Modal>
  );
}
