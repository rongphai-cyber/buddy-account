import { useEffect, useMemo, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, departmentForBranch, fillLineDepartments, fillRowCount, fmt, settlementTotals, todayIso, docHeadCols } from '@buddy/core';
import { api } from '../../api';
import { useCan, useSession } from '../../session';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { useLineEnd } from '../../components/LineEndPrompt';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { useDocEdit } from '../../components/DocEdit';
import { DocLink } from '../../components/DocLink';
import { useDocNo } from '../../components/DocNo';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { DocWhtTab, JvVatTab } from '../gl/JvLinks';
import { PostingTab } from './PostingTab';
import { nextKey, PaymentsTable, paysBody, paysFrom, type Pay } from './MoneyParts';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { accountNoOf, AiBillButton, type AiBillResult } from '../../components/AiBill';
import { JobSelect, showJob, useJobs } from '../../components/JobSelect';
import { useWorkRangeState } from '../../workRange';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton, typeOpts } from '../../components/ListExport';
import { viewH } from '../../zoom';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

/**
 * เงินสดย่อย: DP บันทึกการจ่าย = ลงบัญชีทันที (Dr ค่าใช้จ่าย / Cr เงินสดย่อย — เจ้าของ 31/10/2569, ป้ายหน้าจอ 15/12/2569)
 * → VR เบิกชดเชย = ลงบัญชีทันที (Dr เงินสดย่อย / Cr เงินสด-ธนาคาร-เช็ค)
 * ตั้งวงเงิน = DP ที่บรรทัดเป็นบัญชีเงินสดย่อย แล้วเบิกด้วย VR
 */
const BASE = '/fi/petty-cash';
const KINDS = { dp: { api: 'petty-payments', label: 'บันทึกการจ่ายเงินสดย่อย', short: 'จ่าย (DP)', cls: 'DP' }, vr: { api: 'petty-reimbursements', label: 'เบิกชดเชยเงินสดย่อย', short: 'เบิกชดเชย (VR)', cls: 'VR' } } as const;
type Kind = keyof typeof KINDS;

const WAIT_VR = 'ลงบัญชีแล้ว · รอเบิกชดเชย';
interface Row { id: string; doc_no: string; doc_date: string; remark: string | null; net_amount: string; doc_status: string; vr_no?: string | null; vr_id?: string | null; lines?: number; dps?: number; cash_amount?: string; cheque_amount?: string }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function pettyStatus(r: Row, kind: Kind) { return r.doc_status === 'C' ? 'ยกเลิก' : kind === 'dp' && !r.vr_no ? 'รอเบิก' : 'ปกติ'; }
export function PettyListPage({ kind }: { kind: Kind }) {
  const K = KINDS[kind];
  const nav = useNavigate();
  const can = useCan('GL.PC');
  const { me } = useSession();
  const today = me?.work_date ?? todayIso();
  const [q, setQ] = useState('');
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (วันทำการ — HANDOFF 174)
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const [open, setOpen] = useState(false);
  const tt = useTypeTabs(K.cls);
  const st = useListSort<Row>(`list:${K.api}`, [
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'remark', type: 'text' }, { key: 'lines', type: 'num' }, { key: 'vr_no', type: 'docno' },
    { key: 'dps', type: 'num' }, { key: 'cash_amount', type: 'money' }, { key: 'cheque_amount', type: 'money' }, { key: 'net_amount', type: 'money' },
    { key: 'doc_status', type: 'label', get: (r) => pettyStatus(r, kind) },
  ] satisfies SortCol<Row>[]);
  const list = useQuery({ queryKey: [K.api, q, from, to, open, tt.tab, st.params], queryFn: () => api.get<{ rows: Row[] }>(`/api/v1/${K.api}`, { type_id: tt.tab || undefined, q, from, to, ...(open ? { open: 'true' } : {}), ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${BASE}/${kind}/new`)) : undefined }, [tt.tab, ]);
  const total = list.data?.rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(d(r.net_amount)), d(0));
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="การเงิน › เงินสดย่อย" title={K.label}
        lead={kind === 'dp' ? 'บันทึกค่าใช้จ่ายที่จ่ายจากเงินสดย่อย — ลงบัญชีทันทีที่บันทึก (Dr ค่าใช้จ่าย / Cr เงินสดย่อย) · ตั้งวงเงิน = บรรทัดเป็นบัญชีเงินสดย่อย' : 'รวมใบจ่ายที่ยังไม่เบิก แล้วจ่ายชดเชยด้วยเงินสด/เช็ค/โอน — ลงบัญชีทันที (Dr เงินสดย่อย / Cr เงินสด-ธนาคาร)'}
        actions={<><ListExportButton api={`/api/v1/${K.api}`} title={K.label} q={q} range={{ from, to }} status={docStatus('all')} types={typeOpts(tt)} params={{ ...st.params, ...(open ? { open: 'true' } : {}) }}
          cols={docHeadCols(null, [{ key: 'lines', label: 'จำนวนรายการ', type: 'int', optional: true }, { key: 'vr_no', label: 'เบิกชดเชยใน', optional: true }, { key: 'dps', label: 'ใบจ่าย', optional: true }, { key: 'cash_amount', label: 'เงินสด', type: 'money', optional: true }, { key: 'cheque_amount', label: 'เช็ค/โอน', type: 'money', optional: true }])} />
          {can('add') && <button className={cx('primary', tt.color && 'book-btn')} style={bookStyle(tt.color)} onClick={() => nav(tt.newUrl(`${BASE}/${kind}/new`))}>+ {K.label} {tt.cur ? `${tt.cur.code} ` : ''}<kbd>Ins</kbd></button>}</>} />
      <div className="seg kind-switch">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} className={cx(k === kind && 'on')} onClick={() => nav(k === 'dp' ? BASE : `${BASE}/vr`)}>{KINDS[k].short}</button>)}</div>
      {tt.tabs()}
      <div className="toolbar">
        <input type="search" autoFocus placeholder="ค้นหาเลขที่ หรือคำอธิบาย" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเอกสาร" />
        <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label>
        <label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
        {kind === 'dp' && <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> เฉพาะที่ยังไม่เบิกชดเชย</label>}
      </div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 130 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('remark', 'คำอธิบาย')}{kind === 'dp' ? <>{st.th('lines', 'รายการ', { className: 'r', style: { width: 70 } })}{st.th('vr_no', 'เบิกชดเชยใน', { style: { width: 130 } })}</> : <>{st.th('dps', 'ใบจ่าย', { className: 'r', style: { width: 70 } })}{st.th('cash_amount', 'เงินสด', { className: 'r', style: { width: 120 } })}{st.th('cheque_amount', 'เช็ค/โอน', { className: 'r', style: { width: 130 } })}</>}{st.th('net_amount', 'จำนวนเงิน', { className: 'r', style: { width: 140 } })}{st.th('doc_status', 'สถานะ', { style: { width: 80 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${BASE}/${kind}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${BASE}/${kind}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td>{r.remark}</td>
                {kind === 'dp' ? <><td className="r">{r.lines}</td><td><DocLink id={r.vr_id} no={r.vr_no} cls="VR" /></td></> : <><td className="r">{r.dps}</td><td className="r"><Money v={r.cash_amount} blankZero /></td><td className="r"><Money v={r.cheque_amount} blankZero /></td></>}
                <td className="r"><Money v={r.net_amount} /></td><td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : kind === 'dp' && !r.vr_no ? <Pill tone="m">รอเบิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(7) + (showBr ? 1 : 0)} className="empty">ไม่มีเอกสารในช่วงนี้ — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot><tr><td colSpan={(kind === 'dp' ? 5 : 6) + (showBr ? 1 : 0)} className="r">รวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={total?.toFixed(2)} /></b></td><td /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', `เพิ่ม${K.label}`], ['คลิก/Enter', 'เปิดเอกสาร']]} />
    </div>
  );
}

interface Line { key: number; account_id: string | null; department_id: string; dept_auto?: boolean; project_id?: string | null; description: string; amount: string; line_note?: string; line_note_print?: boolean }
export function PettyFormPage({ kind }: { kind: Kind }) {
  const K = KINDS[kind];
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan('GL.PC');
  const denyWhy = useDenyText('GL.PC');
  const { me } = useSession();
  const accts = useAccounts();
  const defs = useQuery({ queryKey: ['trade-defaults', K.cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string; department_id?: string | null }> }>(`/api/v1/trade-defaults/${K.cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const cur = useQuery({ enabled: !!id, queryKey: [K.api, 'one', id], queryFn: () => api.get<Record<string, string | null> & { doc_no: string; doc_status: string; editable: boolean; vr_no?: string | null; vr_id?: string | null;
    lines: Array<{ account_id: string; account_no: string; account_name: string; department_id: string | null; project_id?: string | null; description: string | null; amount: string; line_note?: string | null; line_note_print?: boolean }>; dps?: Array<{ id: string }>; payments?: Parameters<typeof paysFrom>[0] }>(`/api/v1/${K.api}/${id}`), staleTime: 0 });
  const [h, setH] = useState<{ doc_type_id: string; doc_date: string; remark: string; cash: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [pays, setPays] = useState<Pay[]>([]);
  const [tab, setTab] = useState('lines');
  const fileTab = useAttachTab('doc', id);
  useLineNoteHotkey();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const br = useDocBranch(id, cur.data?.branch_id);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  const date0 = me?.work_date ?? todayIso();
  const openDps = useQuery({ enabled: kind === 'vr', queryKey: ['petty-payments', 'open', id], queryFn: () => api.get<{ rows: Row[] }>('/api/v1/petty-payments', { open: 'true', limit: 1000, ...(id ? { vr_id: id } : {}) }), staleTime: 0 });
  const blank = (prev?: Line): Line => ({ key: nextKey(), account_id: null, department_id: '', project_id: prev?.project_id ?? null, description: '', amount: '' });   // บรรทัดใหม่ใช้ Job ของบรรทัดก่อน
  if (!h && !id && defs.data) { setH({ doc_type_id: initialType(defs.data.types)?.id ?? '', doc_date: date0, remark: '', cash: '' }); if (kind === 'dp') setLines([blank()]); }
  if (!h && id && cur.data) {
    const c = cur.data;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), remark: c.remark ?? '', cash: kind === 'vr' ? d(c.cash_amount ?? 0).toString() : '' });
    setLines(c.lines.map((l) => ({ key: nextKey(), account_id: l.account_id, department_id: l.department_id ?? '', dept_auto: false, project_id: l.project_id ?? null, description: l.description ?? '', line_note: String(l.line_note ?? ''), line_note_print: !!l.line_note_print, amount: d(l.amount).toString() })));
    if (kind === 'vr') { setPick(new Set((c.dps ?? []).map((x) => x.id))); setPays(paysFrom(c.payments ?? [])); }
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setLines([]); setPick(new Set()); setPays([]); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: () => void save(), onDiscard: () => { setH(null); setDirty(false); }, noNew: true , reset: clearForm });
  const ro = roBase || ed.locked;
  const set = (p: Partial<NonNullable<typeof h>>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  const setLine = (k: number, p: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l))); setDirty(true); };
  /** ใบเสร็จค่าใช้จ่าย → บรรทัดจ่ายเงินสดย่อย (HANDOFF 171): รายละเอียด จำนวนเงิน (รวม VAT — เงินสดย่อยไม่แยกภาษี) · บัญชีจากรหัสค่าใช้จ่ายที่เลือก */
  const applyBill = (r: AiBillResult) => {
    const accOf = (l: AiBillResult['lines'][number]) => { const no = accountNoOf(l); return no ? accts.data?.find((a) => a.account_no === no)?.id ?? null : null; };
    const rows = r.lines.length ? r.lines : [];
    // ราคาไม่รวม VAT: เฉลี่ย VAT เข้าบรรทัด (ยอดรวมเท่ายอดในใบเสร็จ)
    const sum = rows.reduce((t, l) => t.plus(d(l.amount || 0)), d(0)), total = r.bill.total ? d(r.bill.total) : sum;
    set({ ...(r.bill.doc_date ? { doc_date: r.bill.doc_date } : {}), ...(!h?.remark && r.bill.supplier.name ? { remark: `${r.bill.supplier.name}${r.bill.doc_no ? ` ${r.bill.doc_no}` : ''}`.slice(0, 200) } : {}) });
    setLines((ls) => [...ls.filter((l) => l.account_id), ...rows.map((l, i): Line => {
      const amt = sum.isZero() ? d(0) : i === rows.length - 1 ? total.minus(rows.slice(0, -1).reduce((t, x) => t.plus(d(x.amount || 0).times(total).div(sum).toDecimalPlaces(2)), d(0))) : d(l.amount || 0).times(total).div(sum).toDecimalPlaces(2);
      return { ...blank(), account_id: accOf(l), description: l.description.slice(0, 200), amount: amt.toFixed(2) };
    })]);
    setDirty(true);
    const missing = rows.filter((l) => !accOf(l)).length;
    toast(`เติมจากใบเสร็จแล้ว${missing ? ` — เลือกเลขที่บัญชีอีก ${missing} บรรทัด` : ''} · ตรวจยอดก่อนบันทึก`);
  };
  const jobs = useJobs();
  const jobOn = kind === 'dp' && showJob(jobs.enabled, ...lines.map((l) => l.project_id));
  const dpRows = openDps.data?.rows ?? [];
  const chosen = dpRows.filter((r) => pick.has(r.id));
  const vrTotal = chosen.reduce((s, r) => s.plus(d(r.net_amount)), d(0));
  const dpTotal = lines.reduce((s, l) => s.plus(d(l.amount || 0)), d(0));
  const t = settlementTotals({ settlements: [vrTotal.toFixed(2)], payments: pays.filter((p) => p.payment_method_id).map((p) => p.amount || 0), cash: h?.cash ? h.cash : null });
  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => { const t = defs.data?.types.find((x) => x.id === v); set({ doc_type_id: v }); };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const dn = useDocNo(tCur, id ? cur.data?.doc_no : undefined, { disabled: ro, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return kind === 'dp'
        ? { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, remark: h.remark || null, lines: lines.filter((l) => l.account_id || l.amount).map((l) => ({ account_id: l.account_id, department_id: l.department_id || null, project_id: l.project_id ?? null, description: l.description || null, amount: l.amount || '0', line_note: l.line_note || null, line_note_print: !!l.line_note_print })) }
        : { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, remark: h.remark || null, dp_ids: chosen.map((r) => r.id), cash_amount: h.cash === '' ? null : h.cash, payments: paysBody(pays) };
  };
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body }; };
  // บรรทัดที่ใช้บัญชีภาษีซื้อ/ภาษีหัก ณ ที่จ่าย (การเชื่อมต่อบัญชี) → บันทึกแล้วเปิดหน้าต่างป้อนรายละเอียดเข้าแฟ้มภาษีทันที (ข้อกำหนดเจ้าของ 01/11/2569)
  const roles = useQuery({ enabled: kind === 'dp', queryKey: ['default-accounts'], queryFn: () => api.get<Array<{ role: string; account_id: string }>>('/api/v1/gl/default-accounts') });
  const roleSum = (role: string) => { const acc = roles.data?.find((r) => r.role === role)?.account_id; return acc ? lines.filter((l) => l.account_id === acc).reduce((t, l) => t.plus(d(l.amount || 0)), d(0)).abs() : d(0); };
  const [taxLine, setTaxLine] = useState<{ vat: string; wht: string; n: number }>({ vat: '0', wht: '0', n: 0 });
  const askTax = async (docId: string, vat: ReturnType<typeof d>, wht: ReturnType<typeof d>) => {
    if (!vat.gt(0) && !wht.gt(0)) return;
    const [v, w] = await Promise.all([api.get<{ rows: Array<{ doc_status: string; vat_amount: string; nonclaim_vat: string }> }>('/api/v1/vat/P', { header_id: docId, status: 'all' }),
      api.get<{ rows: Array<{ doc_status: string; tax_amount: string }> }>('/api/v1/wht', { header_id: docId, status: 'all' })]);
    const gotV = v.rows.filter((x) => x.doc_status !== 'C').reduce((t, x) => t.plus(d(x.vat_amount)).plus(d(x.nonclaim_vat || 0)), d(0));
    const gotW = w.rows.filter((x) => x.doc_status !== 'C').reduce((t, x) => t.plus(d(x.tax_amount)), d(0));
    const tab = vat.gt(gotV) ? 'vat' : wht.gt(gotW) ? 'wht' : null;
    if (!tab) return;
    setTaxLine((x) => ({ vat: vat.toFixed(2), wht: wht.toFixed(2), n: x.n + 1 }));
    setTab(tab);
    setTimeout(() => setTaxLine((x) => ({ ...x, n: 0 })), 1500);   // เปิดครั้งเดียว — เปิดแท็บเองภายหลังไม่เด้งซ้ำ
  };
  const save = async () => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || ro || !can(id ? 'edit' : 'add')) return;
    setErr(null); setBusy(true);
    const body = bodyOf()!;
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string; journal_id?: string | null }>(`/api/v1/${K.api}/${id}`, body) : await api.post<{ id: string; doc_no: string; journal_id?: string | null }>(`/api/v1/${K.api}`, body);
      toast(r.journal_id ? `บันทึก ${r.doc_no} แล้ว — ลงบัญชีแล้ว` : `บันทึก ${r.doc_no} แล้ว (ไม่ลงบัญชี)`); setDirty(false); if (id) ed.lock();
      qc.invalidateQueries({ queryKey: [K.api] }); qc.invalidateQueries({ queryKey: ['petty-payments'] }); qc.invalidateQueries({ queryKey: ['doc-journal', r.id] });
      const vatL = kind === 'dp' ? roleSum('INPUT_VAT') : d(0), whtL = kind === 'dp' ? roleSum('WHT_PAYABLE') : d(0);
      // ใบใหม่: ไปที่ใบที่บันทึก — ล้างฟอร์มแล้วโหลดจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211)
      if (!id) { going = true; ed.go(`${BASE}/${kind}/${r.id}`); } else { await qc.refetchQueries({ queryKey: [K.api, 'one', id] }); setH(null); }
      void askTax(r.id, vatL, whtL);
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  // จ่ายค่าใช้จ่ายจากเงินสดย่อย: Enter ที่ช่องบัญชีว่าง = เลือกบัญชี · Esc = ถามบันทึก/ยกเลิก (เจ้าของ 18/11/2569 "ทุกหน้าจอของ ชื้อขาย ค่าใช้จ่าย")
  // บรรทัดว่างพอดีจอ ~5 บรรทัด (เจ้าของ 18/11/2569) — บรรทัดว่างไม่บันทึก
  const hOn = !!h;
  useEffect(() => {
    if (!hOn || ro || kind !== 'dp') return;
    const want = fillRowCount(viewH());
    if (lines.length < want) setLines((ls) => [...ls, ...Array.from({ length: want - ls.length }, () => blank(ls.at(-1)))]);
  }, [hOn, ro, lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const le = useLineEnd({ onSave: () => void save(), hasLines: lines.some((l) => l.account_id), word: 'ค่าใช้จ่าย', onDiscard: id ? undefined : () => { clearForm(); ed.go(`${BASE}/${kind}/new`); } });
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.api}/${id}/cancel`, { reason }); toast('ยกเลิกเอกสารแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.api] }); nav(kind === 'dp' ? BASE : `${BASE}/vr`); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: save, 'Ctrl+S': save, 'Ctrl+Insert': ro || kind === 'vr' ? undefined : () => setLines((ls) => [...ls, blank(ls.at(-1))]),
    'Alt+C': id && can('cancel') && cur.data?.doc_status !== 'C' ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(kind === 'dp' ? BASE : `${BASE}/vr`) }, [], { inFields: ['Escape'] });
  const cancelled = cur.data?.doc_status === 'C';
  const dtCode = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const acctName = (aid: string | null) => accts.data?.find((a) => a.id === aid)?.name_th ?? '';
  // แผนกรายบรรทัดเติมให้เอง (owner 03/12/2569, docs/18 sec 3): branch above -> previous line -> doc type default; only rows that have an account (empty filler rows stay blank)
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<{ values: Record<string, unknown> }>('/api/v1/settings'), staleTime: 60_000 });
  const usesDept = settings.data?.values['gen.use_department'] !== false;
  const branchDept = useMemo(() => departmentForBranch(me?.branches.find((b) => b.id === br.value), depts.data), [me?.branches, br.value, depts.data]);
  const typeDept = defs.data?.types.find((t) => t.id === h?.doc_type_id)?.department_id ?? null;
  useEffect(() => {
    if (ro || !h || !settings.data || !depts.data || !accts.data) return;
    setLines((ls) => fillLineDepartments(ls, { branchDept, defaultDept: typeDept, companyUsesDept: false,
      needsDept: (l) => !!l.account_id && (usesDept || !!accts.data?.find((a) => a.id === l.account_id)?.use_department) }));
  }, [lines, branchDept, typeDept, usesDept, ro, !!h, settings.data, depts.data, accts.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone="gl" style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">การเงิน › เงินสดย่อย › {K.label}</p><h1>{id ? cur.data?.doc_no : dn.value ?? (dtCode ? `${dtCode.code}**NEW**` : '')}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">{kind === 'vr' ? 'ลงบัญชีแล้ว' : cur.data?.vr_no ? <>เบิกชดเชยแล้วใน <DocLink id={cur.data.vr_id} no={cur.data.vr_no} cls="VR" /></> : WAIT_VR}</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}</span></div>
      <div className="toolbar">
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${BASE}/${kind}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={save}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกเอกสาร</button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={'GL.PC'} del={{ cancelled, cancelUrl: `/api/v1/${K.api}/${id}/cancel`, listPath: kind === 'dp' ? BASE : `${BASE}/vr` }} />
        {kind === 'dp' && !ro && h && <AiBillButton target="petty-payments" party="none" onApply={applyBill} />}
        <button onClick={() => ed.back(kind === 'dp' ? BASE : `${BASE}/vr`)}>รายการ <kbd>Esc</kbd></button>
        {kind === 'dp' && <ImportExcelButton cls="DP" menu="GL.PC" label={K.label} />}
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      {le.dialog}
      <ErrorBox error={err ?? cur.error ?? openDps.error} />
      {h && <div className="doc-body" onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col"><Field label="คำอธิบาย/หมายเหตุ" wide><input value={h.remark} maxLength={200} disabled={ro} autoFocus={!id} onChange={(e) => set({ remark: e.target.value })} placeholder={kind === 'vr' ? 'เช่น เบิกชดเชยเงินสดย่อย 1–15/11' : 'เช่น ค่าเดินทางพนักงานขาย'} /></Field></div>
          <div className="col">
            
            {dn.field}
            
            <Field label="วันที่" req><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
          </div>
        </div>
        {kind === 'dp' ? <>
          <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: 'รายการที่จ่าย', badge: lines.filter((l) => l.account_id).length || undefined },
            ...(id ? [{ key: 'vat', label: 'รายการภาษีซื้อ' }, { key: 'wht', label: 'รายการภาษีหัก ณ ที่จ่าย' }] : []), { key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }, fileTab]} />
          {tab === 'gl' && <PostingTab id={id} path={K.api} editing={!ro} bodyOf={bodyOf} />}
          {tab === 'files' && <AttachmentsTab kind="doc" id={id} />}
          {tab === 'vat' && id && <JvVatTab doc kind="P" journal={{ id, voucher_no: cur.data?.doc_no ?? '', date: h.doc_date }} lineVat={taxLine.vat} editable={cur.data?.doc_status !== 'C'} autoOpen={taxLine.n} />}
          {tab === 'wht' && id && <DocWhtTab doc={{ id, doc_no: cur.data?.doc_no ?? '', date: h.doc_date }} editable={cur.data?.doc_status !== 'C'} lineTax={taxLine.wht} autoOpen={taxLine.n} />}
          {tab === 'lines' && <div className="table-wrap lines">
            <table className="grid">
              <thead><tr><th style={{ width: 36 }}>#</th><th style={{ width: 170 }}>เลขที่บัญชี</th><th style={{ width: 220 }}>ชื่อบัญชี</th><th style={{ width: 150 }}>แผนก</th>{jobOn && <th style={{ width: 84 }} title="Job/โครงการ (ไม่บังคับ) — บรรทัดใหม่ใช้ Job ของบรรทัดก่อน">Job</th>}<th>รายละเอียด</th><th className="r" style={{ width: 150 }}>จำนวนเงิน</th><th style={{ width: 36 }} /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.key}>
                    <td className="muted">{i + 1}</td>
                    <td><AccountCell value={l.account_id} disabled={ro} emptyOpensList onEmptyEscape={le.onEmptyEscape} required={!!l.amount || !lines.some((x) => x.account_id && x.key !== l.key)} onChange={(a) => setLine(l.key, { account_id: a?.id ?? null, ...(!l.department_id ? { dept_auto: undefined } : {}) })} aria-label={`เลขที่บัญชี ${i + 1}`} /></td>
                    <td className="small">{acctName(l.account_id)}</td>
                    <td><AddWrap kind="dept"><select value={l.department_id} disabled={ro} onChange={(e) => setLine(l.key, { department_id: e.target.value, dept_auto: false })} data-navskip="" title={l.dept_auto ? 'เติมให้ตามสาขาที่เลือกด้านบน — เลือกใหม่ได้' : undefined} aria-label="แผนก"><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === l.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></td>
                    {jobOn && <td><JobSelect value={l.project_id} disabled={ro} label={`Job บรรทัด ${i + 1}`} onChange={(v) => setLine(l.key, { project_id: v })} /></td>}
                    <td><div className="desc-cell"><input value={l.description} maxLength={200} disabled={ro} onChange={(e) => setLine(l.key, { description: e.target.value })} aria-label="รายละเอียด" /><LineNoteButton note={l.line_note} print={l.line_note_print} disabled={ro} label={l.description} onChange={(v) => setLine(l.key, v)} /></div><LineNotePreview note={l.line_note} print={l.line_note_print} /></td>
                    <td className={cx(!!l.account_id && !Number(l.amount || 0) && !ro && 'cell-err')}><MoneyInput value={l.amount} disabled={ro} onChange={(v) => setLine(l.key, { amount: v })} aria-label="จำนวนเงิน" data-required={l.account_id ? 'จำนวนเงิน' : undefined} /></td>
                    <td>{!ro && <button type="button" className="icon-btn" tabIndex={-1} title="ลบบรรทัด" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>✕</button>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>{!ro && <button type="button" onClick={() => setLines((ls) => [...ls, blank(ls.at(-1))])}>+ เพิ่มบรรทัด <kbd>Ctrl+Ins</kbd></button>} <span className="hint">ตั้งวงเงิน: ใช้บัญชีเงินสดย่อย · จ่ายค่าใช้จ่าย: ใช้บัญชีค่าใช้จ่าย · บันทึกแล้วลงบัญชีทันที Dr บัญชีตามรายการ / Cr เงินสดย่อย</span></td><td className="r"><b><Money v={dpTotal.toFixed(2)} /></b></td><td /></tr></tfoot>
            </table>
          </div>}
        </> : <>
          <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: 'ใบจ่ายที่เบิกชดเชย', badge: chosen.length || undefined }, { key: 'pay', label: 'เบิกชดเชยโดย (เช็ค/โอน)', badge: pays.length || undefined }, { key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }, fileTab]} />
          {tab === 'lines' && <div className="table-wrap lines">
            <table className="grid">
              <thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={dpRows.length > 0 && chosen.length === dpRows.length} disabled={ro || !dpRows.length} onChange={(e) => { setPick(new Set(e.target.checked ? dpRows.map((r) => r.id) : [])); setDirty(true); }} aria-label="เลือกทั้งหมด" /></th>
                <th style={{ width: 130 }}>ใบจ่าย</th><th style={{ width: 110 }}>วันที่</th><th>คำอธิบาย</th><th className="r" style={{ width: 70 }}>รายการ</th><th className="r" style={{ width: 140 }}>จำนวนเงิน</th></tr></thead>
              <tbody>
                {dpRows.map((r) => {
                  const on = pick.has(r.id);
                  return (
                    <tr key={r.id} className={cx('row-open', on && 'picked')} onClick={(e) => { if (ro || (e.target as HTMLElement).matches('input')) return; setPick((s0) => { const s = new Set(s0); if (on) s.delete(r.id); else s.add(r.id); return s; }); setDirty(true); }}>
                      <td className="c"><input type="checkbox" checked={on} disabled={ro} onChange={(e) => { setPick((s0) => { const s = new Set(s0); if (e.target.checked) s.add(r.id); else s.delete(r.id); return s; }); setDirty(true); }} aria-label={`เลือก ${r.doc_no}`} /></td>
                      <td><DocLink id={r.id} no={r.doc_no} cls="DP" keep={dirty} /></td><td><DateText v={r.doc_date} /></td><td>{r.remark}</td><td className="r">{r.lines}</td><td className="r"><Money v={r.net_amount} /></td>
                    </tr>
                  );
                })}
                {openDps.data && !dpRows.length && <tr><td colSpan={6} className="empty">ไม่มีใบจ่ายเงินสดย่อยที่รอเบิกชดเชย</td></tr>}
              </tbody>
              {chosen.length > 0 && <tfoot><tr><td colSpan={5} className="r">ยอดเงินที่เบิกชดเชย ({chosen.length} ใบ)</td><td className="r"><b><Money v={vrTotal.toFixed(2)} /></b></td></tr></tfoot>}
            </table>
            {id && !!cur.data?.lines.length && <><p className="hint">สรุปค่าใช้จ่ายของใบจ่ายที่เบิก (รวมตามบัญชี/แผนก — ลงบัญชีแล้วตอนบันทึกใบจ่าย) · ใบเบิกนี้ลงบัญชี Dr เงินสดย่อย / Cr เงินสด-ธนาคาร</p><table className="grid"><thead><tr><th>เลขที่บัญชี</th><th>ชื่อบัญชี</th><th>รายละเอียด</th><th className="r">จำนวนเงิน</th></tr></thead>
              <tbody>{cur.data.lines.map((l, i) => <tr key={i}><td className="mono">{l.account_no}</td><td>{l.account_name}</td><td>{l.description}</td><td className="r"><Money v={l.amount} /></td></tr>)}</tbody></table></>}
          </div>}
          {tab === 'pay' && <PaymentsTable pays={pays} setPays={setPays} direction="P" readOnly={ro} payDate={h.doc_date} rest={!h.cash ? t.cash : ''} onDirty={() => setDirty(true)} />}
          {tab === 'gl' && <PostingTab id={id} path={K.api} editing={!ro} bodyOf={bodyOf} />}
          {tab === 'files' && <AttachmentsTab kind="doc" id={id} />}
          <div className="trade-foot"><span />
            <table className="totals-table"><tbody>
              <tr className="grand"><td>ยอดเงินที่เบิกชดเชย</td><td className="r"><Money v={vrTotal.toFixed(2)} /></td></tr>
              <tr><td>เช็ค/โอน</td><td className="r"><Money v={t.other} /></td></tr>
              <tr><td>จ่ายเป็นเงินสด</td><td><MoneyInput value={h.cash} disabled={ro} placeholder={fmt(t.cash)} onChange={(v) => set({ cash: v })} aria-label="เงินสด" /></td></tr>
              {!t.ok && chosen.length > 0 && <tr><td colSpan={2} className="bad small">ยอดเบิกชดเชยไม่เท่ากับยอดจ่ายจริง ต่าง {fmt(t.diff)} — ล้างช่องเงินสดให้คำนวณเอง</td></tr>}
            </tbody></table>
          </div>
        </>}
      </div>}
      <KeyHints keys={[['Enter', kind === 'dp' ? 'ช่องถัดไป · ช่องบัญชีว่าง = เลือกบัญชี' : 'ช่องถัดไป (ช่องสุดท้าย = ถามบันทึก)'], ...(kind === 'dp' ? [['Esc', 'ที่ช่องบัญชีว่าง = บันทึก/ยกเลิก'] as [string, string]] : []), ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหาบัญชี'], ['F9', 'บันทึก'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Esc', 'กลับรายการ']]} />
      {askCancel && <Confirm danger title="ยกเลิกเอกสาร" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? (เปลี่ยนสถานะ ไม่ลบ){kind === 'vr' ? ' ใบจ่ายที่เบิกจะกลับมาเบิกใหม่ได้ · เช็คออกจากทะเบียน' : ''}</>} okText="ยกเลิกเอกสาร" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}
