import { useEffect, useRef, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { billAsExpense, billWhtRow, CASH_KINDS, type CashKind, computeDoc, d, descriptionAfterPick, DEPOSIT_REFUND, DOC_CLASSES, dueDate, fillRowCount, fmt, isBlankTextLine, isCompleteTextLine, settlementTotals, textLineIssues, todayIso, partyWhtFill, type PartyRecord, docHeadCols } from '@buddy/core';
import { api } from '../../api';
import { HoldNote, holdTag } from './HoldNote';
import { WhtCert } from './WhtCert';
import { useCan, useSession } from '../../session';
import { focusAfterTable, SearchPick } from '../../components/LkSelect';
import { WHT_DEFAULTS, whtDefaultsOf, type WhtDefaults } from '../../components/partyWht';
import { useLineEnd } from '../../components/LineEndPrompt';
import { PartyAddress, savedPartyOf } from '../../components/PartyAddress';
import { BranchPick } from '../../components/BranchPick';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys, useYearSystem } from '../../ui';
import { useVatAt, vatOffNote } from '../../components/VatHistory';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { useDocEdit } from '../../components/DocEdit';
import { DocLink } from '../../components/DocLink';
import { useDocNo } from '../../components/DocNo';
import { AiBillButton, type AiBillResult } from '../../components/AiBill';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { SubstituteReceiptButton } from '../../components/SubstituteReceipt';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { PostingTab } from './PostingTab';
import { nextKey, PayChoiceDialog, PaymentsTable, paysBody, paysFrom, WhtTable, whtsBody, whtsFrom, type Pay, type PayChoice, type Wht } from './MoneyParts';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { DocVatTab, VatCheckAfterSave, vatTabLabel } from '../../components/DocTaxTabs';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { JobSelect, followHeadJob, showJob, useJobs } from '../../components/JobSelect';
import { useWorkRangeState } from '../../workRange';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton, typeOpts } from '../../components/ListExport';
import { viewH } from '../../zoom';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

const kindOf = (path: string) => CASH_KINDS.find((k) => k.path === path)!;
const partyEndpoint = (K: CashKind) => (K.party === 'customer' ? '/api/v1/customers' : '/api/v1/suppliers');
const partyWord = (K: CashKind) => (K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย');
const rp = (K: CashKind) => (K.direction === 'R' ? 'รับ' : 'จ่าย');
const TONE = (K: CashKind) => (K.module === 'AR' ? 'sales' : 'purchase');
const num = (v: unknown) => (v === null || v === undefined || v === '' ? '' : d(v as string).toString());

/* ---------------------------------------------------------------- รายการเอกสาร */
interface ListRow { id: string; doc_no: string; doc_date: string; due_date: string | null; party_name: string | null; party_code: string | null; ref_no: string | null; amount: string; vat_amount: string; net_amount: string; wht_amount: string; doc_status: string; remaining: string | null }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: ListRow) { return r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ'; }
export function CashListPage({ path }: { path: string }) {
  const K = kindOf(path);
  const nav = useNavigate();
  const can = useCan(K.menu);
  const { me } = useSession();
  const today = me?.work_date ?? todayIso();
  const [q, setQ] = useState('');
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (วันทำการ — HANDOFF 174)
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const [status, setStatus] = useState<'N' | 'C' | 'all'>('all');
  const tt = useTypeTabs(K.cls);
  const st = useListSort<ListRow>(`list:${K.path}`, [
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'party_code', type: 'docno' }, { key: 'party_name', type: 'text' }, { key: 'ref_no', type: 'docno' },
    { key: 'vat_amount', type: 'money' }, { key: 'net_amount', type: 'money' }, { key: 'remaining', type: 'money' }, { key: 'wht_amount', type: 'money' }, { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<ListRow>[]);
  const list = useQuery({ queryKey: [K.path, q, from, to, status, tt.tab, st.params], queryFn: () => api.get<{ total: number; rows: ListRow[] }>(`/api/v1/${K.path}`, { type_id: tt.tab || undefined, q, from, to, status, limit: 500, ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${K.route}/new`)) : undefined }, [tt.tab, ]);
  const total = list.data?.rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(d(r.net_amount)), d(0));
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone={TONE(K)}>
      <PageHead eyebrow={`${K.module === 'AR' ? 'ขาย' : 'ซื้อ'} › ${K.label}`} title={K.label}
        lead={K.deposit ? `${rp(K)}เงินมัดจำล่วงหน้า แล้วนำไปหักในบิล${K.module === 'AR' ? 'ขาย' : 'ซื้อ'} (ประเภทราคาต้องเหมือนกัน) · บันทึกแล้วลงบัญชีทันที · ใบที่หักในบิลแล้วยกเลิกไม่ได้`
          : `${K.module === 'AR' ? 'รายได้' : 'ค่าใช้จ่าย'}ที่ไม่ใช่การ${K.module === 'AR' ? 'ขาย' : 'ซื้อ'}สินค้า ${rp(K)}เงินทันที ไม่ตั้ง${K.module === 'AR' ? 'ลูกหนี้' : 'เจ้าหนี้'} · ไม่ระบุ${partyWord(K)}ได้ · บันทึกแล้วลงบัญชีทันที`}
        actions={<><ListExportButton api={`/api/v1/${K.path}`} title={K.label} q={q} range={{ from, to }} party={K.party} status={docStatus(status)} types={typeOpts(tt)} params={st.params}
          cols={docHeadCols(partyWord(K), K.deposit ? [{ key: 'remaining', label: 'มัดจำคงเหลือ', type: 'money' }] : [])} />
          {can('add') && <button className={cx('primary', tt.color && 'book-btn')} style={bookStyle(tt.color)} onClick={() => nav(tt.newUrl(`${K.route}/new`))}>+ {K.label} {tt.cur ? `${tt.cur.code} ` : ''}<kbd>Ins</kbd></button>}</>} />
      {tt.tabs()}
      <div className="toolbar">
        <input type="search" autoFocus placeholder={`ค้นหาเลขที่ ${partyWord(K)} หรืออ้างอิง`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเอกสาร" />
        <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label>
        <label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
        <select value={status} onChange={(e) => setStatus(e.target.value as 'N')} aria-label="สถานะ"><option value="all">ทุกสถานะ</option><option value="N">ปกติ</option><option value="C">ยกเลิก</option></select>
        <span className="muted small">{list.data ? `${list.data.rows.length.toLocaleString()} จาก ${list.data.total.toLocaleString()} ใบ` : ''}</span>
      </div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 130 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('party_code', 'รหัส', { style: { width: 100 } })}{st.th('party_name', partyWord(K))}{K.module === 'AP' && st.th('ref_no', 'เลขที่บิล', { style: { width: 120 } })}
            {st.th('vat_amount', 'ภาษี', { className: 'r', style: { width: 120 } })}{st.th('net_amount', 'ยอดรวมทั้งสิ้น', { className: 'r', style: { width: 140 } })}{K.deposit ? st.th('remaining', 'มัดจำคงเหลือ', { className: 'r', style: { width: 130 } }) : st.th('wht_amount', 'ภาษีหัก ณ ที่จ่าย', { className: 'r', style: { width: 120 } })}{st.th('doc_status', 'สถานะ', { style: { width: 80 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${K.route}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${K.route}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td className="mono">{r.party_code}</td><td>{r.party_name}</td>{K.module === 'AP' && <td className="mono">{r.ref_no}</td>}
                <td className="r"><Money v={r.vat_amount} blankZero /></td><td className="r"><Money v={r.net_amount} /></td>
                {K.deposit ? <td className="r"><Money v={r.remaining} blankZero /></td> : <td className="r"><Money v={r.wht_amount} blankZero /></td>}
                <td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(9) + (showBr ? 1 : 0)} className="empty">ไม่มีเอกสารในช่วงนี้ — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot><tr><td colSpan={(K.module === 'AP' ? 6 : 5) + (showBr ? 1 : 0)} className="r">รวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={total?.toFixed(2)} /></b></td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', `เพิ่ม${K.label}`], ['คลิก/Enter', 'เปิดเอกสาร']]} />
    </div>
  );
}

/* ---------------------------------------------------------------- หน้าเอกสาร */
interface Line { key: number; item_id: string; item_code: string; /** ชื่อของรหัสที่เลือกอยู่ (ดู descriptionAfterPick) */ item_name?: string | null; description: string; amount: string; line_note?: string; line_note_print?: boolean; project_id?: string | null }
interface Head { doc_type_id: string; doc_date: string; party: { id: string; code: string; name?: string | null } | null; party_name: string; party_tax_branch_no: string; your_ref: string; ref_no: string; ref_date: string;
  department_id: string; project_id: string; salesperson_id: string; credit_days: string; price_type: '0' | '1' | '2'; vat_rate: string; remark: string; wht: string; cash: string }
interface Detail extends Record<string, unknown> { doc_no: string; doc_status: string; editable: boolean; remaining: string | null;
  lines: Array<{ item_id: string | null; item_code: string | null; description: string | null; line_note?: string | null; line_note_print?: boolean; amount: string; project_id?: string | null }>; used_by: Array<{ id: string; doc_no: string; doc_date: string; doc_class: string; amount: string }>;
  payments: Parameters<typeof paysFrom>[0]; wht: Parameters<typeof whtsFrom>[0] }

export function CashFormPage({ path }: { path: string }) {
  const K = kindOf(path);
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(K.menu);
  const denyWhy = useDenyText(K.menu);
  const canRefund = useCan(DEPOSIT_REFUND.menu);
  const { me } = useSession();
  const defs = useQuery({ queryKey: ['trade-defaults', K.cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string; price_type: string | null; vat_rate: string | null }>; vat_rate: number; price_type: string; vat_registered?: boolean; central_supplier_id?: string | null }>(`/api/v1/trade-defaults/${K.cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const slms = useQuery({ enabled: K.module === 'AR', queryKey: ['salespersons'], queryFn: () => api.get<Array<{ id: string; code: string; name: string; status: string }>>('/api/v1/salespersons') });
  const cur = useQuery({ enabled: !!id, queryKey: [K.path, 'one', id], queryFn: () => api.get<Detail>(`/api/v1/${K.path}/${id}`), staleTime: 0 });
  const br = useDocBranch(id, cur.data?.branch_id);
  const [h, setH] = useState<Head | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const [whts, setWhts] = useState<Wht[]>([]);
  const [whtDef, setWhtDef] = useState<WhtDefaults>(WHT_DEFAULTS);
  const [tab, setTab] = useState('lines');
  const fileTab = useAttachTab('doc', id);
  useLineNoteHotkey();
  const [vatCheck, setVatCheck] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [dirty, setDirty] = useState(false);
  // บริษัทไม่จด VAT / บิลเจ้าหนี้กลาง (เจ้าของ 19/11/2569): VAT รวมเป็นค่าใช้จ่าย (ประเภทราคา 0) · เจ้าหนี้กลางต้องมีผู้จ่ายเงิน (พนักงาน) + พิมพ์ใบรับรองแทนใบเสร็จ
  const isCentral = K.module === 'AP' && !!h?.party?.id && h.party.id === defs.data?.central_supplier_id;
  // จด/ไม่จด VAT ตามวันที่เอกสาร (ประวัติการจดทะเบียน VAT · HANDOFF 209): จ่าย = VAT รวมเป็นค่าใช้จ่าย · รับ = ไม่มี VAT · เปลี่ยนวันที่ = ถามใหม่
  const ys = useYearSystem();
  const vatAt = useVatAt(h?.doc_date);
  const noVatDate = vatAt.data ? !vatAt.data.registered : null;
  const apNoVat = K.module === 'AP' && (noVatDate === true || isCentral);
  const arNoVat = K.module === 'AR' && noVatDate === true;
  const wasNoVat = useRef<boolean | null>(null);
  const [payer, setPayer] = useState<{ id: string; code: string; name: string } | null>(null);
  useEffect(() => { setPayer((cur.data as { payer?: { id: string; code: string; name: string } | null } | undefined)?.payer ?? null); }, [cur.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!h) setPayer(null); }, [h]);
  useEffect(() => { if ((apNoVat || arNoVat) && h && h.price_type !== '0' && !roBase) setH((x) => x && { ...x, price_type: '0' }); }, [apNoVat, arNoVat, h?.price_type]);   // eslint-disable-line react-hooks/exhaustive-deps
  // เปลี่ยนวันที่จากช่วงไม่จด → ช่วงจด: ประเภทราคากลับเป็นค่าของประเภทเอกสาร
  useEffect(() => {
    const prev = wasNoVat.current; wasNoVat.current = noVatDate;
    if (prev === true && noVatDate === false && !isCentral && h && !roBase && h.price_type === '0') setH((x) => x && { ...x, price_type: (dtCode?.price_type || defs.data?.price_type || '2') as Head['price_type'] });
  }, [noVatDate]);   // eslint-disable-line react-hooks/exhaustive-deps
  const date0 = me?.work_date ?? todayIso();
  const blankLine = (): Line => ({ key: nextKey(), item_id: '', item_code: '', description: '', amount: '', project_id: h?.project_id || null });
  if (!h && !id && defs.data) {
    const t = initialType(defs.data.types);
    setH({ doc_type_id: t?.id ?? '', doc_date: date0, party: null, party_name: '', party_tax_branch_no: '', your_ref: '', ref_no: '', ref_date: '', department_id: '', project_id: '', salesperson_id: '', credit_days: '',
      price_type: (t?.price_type || defs.data.price_type || '2') as Head['price_type'], vat_rate: num(t?.vat_rate ?? defs.data.vat_rate), remark: '', wht: '', cash: '' });
    setLines([blankLine()]);
  }
  if (!h && id && cur.data) {
    const c = cur.data as Record<string, string | null>;
    const pid = c.customer_id ?? c.supplier_id;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), party: pid ? { id: pid, code: c.party_code ?? '', name: c.party_name } : null, party_name: pid ? '' : c.party_name ?? '', party_tax_branch_no: c.party_tax_branch_no ?? '',
      your_ref: c.your_ref ?? '', ref_no: c.ref_no ?? '', ref_date: c.ref_date ? String(c.ref_date).slice(0, 10) : '', department_id: c.department_id ?? '', project_id: c.project_id ?? '', salesperson_id: c.salesperson_id ?? '',
      credit_days: c.credit_days === null || c.credit_days === undefined ? '' : String(c.credit_days), price_type: (c.price_type ?? '2') as Head['price_type'], vat_rate: num(c.vat_rate), remark: c.remark ?? '',
      // เงินสด = ส่วนที่เหลือคำนวณเอง (เดิมโหลดยอดเดิมมาเป็นค่าคงที่ → เพิ่มเงินโอนแล้วยอดเกิน · ข้อกำหนดเจ้าของ 01/11/2569)
      wht: K.whtEntries ? '' : num(c.wht_amount), cash: '' });
    setLines(cur.data.lines.map((l) => ({ key: nextKey(), item_id: l.item_id ?? '', item_code: l.item_code ?? '', item_name: (l as { item_name?: string | null }).item_name ?? null, description: l.description ?? '', line_note: String(l.line_note ?? ''), line_note_print: !!l.line_note_print, amount: num(l.amount), project_id: l.project_id ?? null })));
    setPays(paysFrom(cur.data.payments));
    setWhts(whtsFrom(cur.data.wht));
  }
  /** เอกสารที่ย้ายมาจาก Express โดยไม่มีบรรทัดรายการ (Express เก็บแต่ยอด) — แสดงยอดตามเอกสาร และแก้ไขไม่ได้ */
  const noLines = !!id && !!cur.data && cur.data.lines.length === 0 && !d(String((cur.data as Record<string, unknown>).net_amount ?? 0)).isZero();
  const storedCalc = <T extends object>(c: T): T => {
    const s = cur.data as Record<string, string | null>;
    const v = (k: string) => d(s[k] ?? 0).toFixed(2);
    return { ...c, amount: v('amount'), discount_amount: v('discount_amount'), amount_after_discount: v('amount_after_discount'), deposit_amount: v('deposit_amount'), zero_rate_amount: v('zero_rate_amount'),
      taxable_amount: v('taxable_amount'), vat_amount: v('vat_amount'), net_amount: v('net_amount'), errors: [] };
  };
  const roBase = !!id && (!cur.data?.editable || !can('edit') || noLines);
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setLines([]); setPays([]); setWhts([]); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); }, reset: clearForm });
  const readOnly = roBase || ed.locked;
  const ro = readOnly;
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  const setLine = (k: number, p: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l))); setDirty(true); };
  const used = lines.filter((l) => (K.lines === 'code' ? l.item_id : l.description || l.amount));
  const jobs = useJobs();
  /** Job เฉพาะรายได้/ค่าใช้จ่ายอื่น (OI/OE) — มัดจำไม่ใช่ต้นทุน/รายได้ของงาน */
  const jobCol = K.lines === 'code' && showJob(jobs.enabled, h?.project_id, ...lines.map((l) => l.project_id));

  const calc0 = h && computeDoc({ price_type: h.price_type, vat_rate: h.vat_rate || 0, lines: used.map((l) => ({ qty: 1, unit_price: l.amount || 0 })) });
  const calc = calc0 && noLines ? storedCalc(calc0) : calc0;
  const whtAmount = K.whtEntries ? whts.reduce((s, w) => s.plus(d(w.tax_amount || 0)), d(0)).toFixed(2) : h?.wht || '0';
  const t = settlementTotals({ settlements: [calc?.net_amount ?? '0'], wht: whtAmount, payments: pays.filter((p) => p.payment_method_id).map((p) => p.amount || 0), cash: h?.cash ? h.cash : null });
  const base = calc ? d(calc.net_amount).minus(d(calc.vat_amount)).toFixed(2) : '0';

  const branches = useQuery({ enabled: !!h?.party?.id, queryKey: ['party-branches', K.party, h?.party?.id], queryFn: () => api.get<{ tax_branches: string[] }>(`${partyEndpoint(K)}/${h!.party!.id}`) });
  const pickParty = async (p: { id: string; code: string; name: string } | null) => {
    if (!p) { setWhtDef(WHT_DEFAULTS); return set({ party: null }); }
    const x = await api.get<Record<string, string | null>>(`${partyEndpoint(K)}/${p.id}`);
    set({ party: p, party_name: '', party_tax_branch_no: x.tax_branch_no || '00000', ...(K.module === 'AR' ? { salesperson_id: x.salesperson_id ?? '' } : {}), ...(K.deposit && x.credit_days ? { credit_days: String(x.credit_days) } : {}) });
    // ภาษีหัก ณ ที่จ่าย: แบบ ประเภทเงินได้ อัตรา เงื่อนไข จากทะเบียนผู้จำหน่าย (เจ้าของ 03/12/2569 · components/partyWht)
    setWhtDef(whtDefaultsOf(partyWhtFill(x as unknown as PartyRecord)));
  };
  /** เติมร่างจากบิลที่ AI อ่าน (T7.7): ไม่พบผู้จำหน่าย = ใส่เป็นชื่อ · รายการไม่พบรหัสค่าใช้จ่าย = เลือกเอง */
  const applyBill = async (r: AiBillResult) => {
    // ฝั่งรับเงิน (มัดจำรับ AI · รายได้อื่น OI — HANDOFF 171): คู่ค้า = ลูกค้า (ผู้ซื้อในเอกสาร) · ฝั่งจ่าย = ผู้จำหน่าย (ผู้ขาย)
    const cust = K.party === 'customer', who = cust ? r.bill.buyer : r.bill.supplier;
    if (r.supplier) await pickParty({ id: r.supplier.id, code: r.supplier.code, name: r.supplier.name });
    else if (who.name) set({ party: null, party_name: who.name.slice(0, 200) });
    const asExp = K.module === 'AP' && (noVatDate === true || (!!r.supplier && r.supplier.id === defs.data?.central_supplier_id)) ? billAsExpense(r.bill) : null;
    set({ price_type: asExp ? '0' : r.bill.price_type, vat_rate: r.bill.vat_rate, ...(cust ? { ...(r.bill.doc_no ? { your_ref: r.bill.doc_no.slice(0, 30) } : {}), ...(r.bill.doc_date ? { doc_date: r.bill.doc_date } : {}) } : { ref_no: r.bill.doc_no, ref_date: r.bill.doc_date ?? '' }),
      ...(r.supplier && who.branch_no ? { party_tax_branch_no: who.branch_no } : {}) });
    setLines((ls) => [...ls.filter((l) => l.item_id), ...r.lines.map((l, i) => ({ ...blankLine(), item_id: l.item?.id ?? '', item_code: l.item?.code ?? '', item_name: l.item?.name_th ?? null, description: l.description, amount: asExp ? asExp[i]!.amount : l.amount }))]);
    // บิลที่หัก ณ ที่จ่าย → แท็บภาษีหัก ณ ที่จ่าย (ฐาน = ยอดก่อน VAT · อัตรามาตรฐาน — HANDOFF 167) · เจ้าหนี้กลาง/บริษัทไม่จด VAT ไม่หัก
    const w = K.whtEntries && !asExp ? billWhtRow(r.bill) : null;
    if (w) setWhts([{ key: nextKey(), ...w, taxEdited: true, certificate_no: '', certificate_date: '' }]);
    const missing = r.lines.filter((l) => !l.item).length;
    toast(`เติมจากเอกสารแล้ว${missing && K.lines === 'code' ? ` — เลือกรหัส${K.itemType === '4' ? 'รายได้' : 'ค่าใช้จ่าย'}อีก ${missing} บรรทัด` : ''}${w ? ` · ภาษีหัก ณ ที่จ่าย ${w.tax_amount}${w.rate ? ` (${w.rate}%)` : ' — ใส่อัตราเอง'}` : ''} · ตรวจยอดกับบิลก่อนบันทึก`);
  };
  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => { const t = defs.data?.types.find((x) => x.id === v); set({ doc_type_id: v, ...(t?.price_type ? { price_type: t.price_type as Head['price_type'] } : {}), ...(t?.vat_rate != null ? { vat_rate: num(t.vat_rate) } : {}) }); };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const dn = useDocNo(tCur, id ? cur.data?.doc_no : undefined, { disabled: ro, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, party_id: h.party?.id ?? null, payer_employee_id: isCentral ? payer?.id ?? null : null, party_name: h.party ? null : h.party_name || null, party_tax_branch_no: h.party ? h.party_tax_branch_no || null : null, your_ref: h.your_ref || null,
        ref_no: h.ref_no || null, ref_date: h.ref_date || null, department_id: h.department_id || null, project_id: jobCol ? h.project_id || null : null, salesperson_id: h.salesperson_id || null, credit_days: h.credit_days === '' ? null : Number(h.credit_days),
        price_type: h.price_type, vat_rate: h.vat_rate || '0', remark: h.remark || null, wht_amount: K.whtEntries ? '0' : h.wht || '0', cash_amount: h.cash === '' ? null : h.cash,
        lines: used.map((l) => ({ item_id: K.lines === 'code' ? l.item_id || null : null, description: l.description || null, amount: l.amount || '0', project_id: jobCol ? l.project_id ?? null : null, line_note: l.line_note || null, line_note_print: !!l.line_note_print })),
        payments: paysBody(pays), wht: K.whtEntries ? whtsBody(whts) : [] };
  };
  // ก่อนบันทึก: เลือกวิธีรับ/จ่ายเงิน (ใบใหม่ที่ยังไม่ได้เลือก) หรือยอดวิธีอื่นยังไม่ครบ — ตกลงแล้วจำไว้จนกว่ายอดจะเปลี่ยน
  const [payAsk, setPayAsk] = useState<{ next: 'save' | 'confirm'; andNew: boolean } | null>(null);
  const [payOk, setPayOk] = useState('');
  const [pendingSave, setPendingSave] = useState<{ andNew: boolean } | null>(null);
  const needsPay = () => {
    if (!h || ro || !used.length || h.cash !== '') return false;
    const due = d(t.due), other = d(t.other);
    if (!due.gt(0) || payOk === `${t.due}|${t.other}`) return false;
    return other.isZero() ? !id : other.lt(due);
  };
  const choosePay = (c: PayChoice) => {
    const ask = payAsk!;
    setPayAsk(null);
    if (c.kind === 'split' || (c.kind === 'method' && c.method.creates_cheque)) {
      if (c.kind === 'method') setPays([{ key: nextKey(), payment_method_id: c.method.id, amount: t.due, reference_no: '', cheque_date: h!.doc_date, bank_id: null, bank_branch: '' }]);
      else if (!pays.some((p) => !p.payment_method_id)) setPays((ps) => [...ps, { key: nextKey(), payment_method_id: '', amount: d(t.cash).gt(0) ? t.cash : '', reference_no: '', cheque_date: h!.doc_date, bank_id: null, bank_branch: '' }]);
      setDirty(true); setTab('pay');
      toast(c.kind === 'split' ? `ป้อนวิธี${rp(K)}เงินและยอดในแท็บชำระโดยอื่น ๆ แล้วกด F9` : 'ป้อนเลขที่เช็ค/ลงวันที่/ธนาคาร แล้วกด F9');
      return;
    }
    if (c.kind === 'method') { setPays([{ key: nextKey(), payment_method_id: c.method.id, amount: t.due, reference_no: '', cheque_date: h!.doc_date, bank_id: null, bank_branch: '' }]); setDirty(true); setPayOk(`${t.due}|${t.due}`); }
    else setPayOk(`${t.due}|${t.other}`);
    if (ask.next === 'confirm') ed.end(); else setPendingSave({ andNew: ask.andNew });
  };
  // บันทึกหลังเลือกวิธีชำระ — รอ state วิธีชำระใหม่ก่อน
  useEffect(() => { if (pendingSave) { const n = pendingSave.andNew; setPendingSave(null); void save(n, true); } });
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body }; };
  const save = async (andNew = false, payChosen = false) => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || ro || !can(id ? 'edit' : 'add')) return;
    // มัดจำ: บรรทัดที่คีย์ต้องมีคำอธิบายและจำนวนเงินมากกว่า 0 อย่างน้อย 1 บรรทัด (เจ้าของ 18/11/2569) — แจ้งบรรทัดแล้วพาไปช่องนั้น
    if (K.lines === 'text') {
      const miss = textLineIssues(lines);
      if (miss.length) { setErr(new Error(miss[0]!.message)); const k = lines[miss[0]!.line - 1]?.key, f = miss[0]!.field; if (k) setTimeout(() => (document.querySelector(`td[data-cell="${f}-${k}"] input`) as HTMLElement | null)?.focus(), 50); return; }
    }
    if (!payChosen && needsPay()) { setPayAsk({ next: 'save', andNew }); return; }
    setErr(null); setBusy(true);
    const body = bodyOf()!;
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string; journal_id?: string | null; warnings?: string[] }>(`/api/v1/${K.path}/${id}`, body) : await api.post<{ id: string; doc_no: string; journal_id?: string | null; warnings?: string[] }>(`/api/v1/${K.path}`, body);
      toast(r.journal_id ? `บันทึก${K.label} ${r.doc_no} แล้ว — ลงบัญชีแล้ว` : `บันทึก${K.label} ${r.doc_no} แล้ว (ไม่ลงบัญชี)`);
      for (const w of r.warnings ?? []) toast(`คำเตือน ${r.doc_no}: ${w}`, 'warn');
      setDirty(false); if (id) ed.lock();
      qc.invalidateQueries({ queryKey: [K.path] }); qc.invalidateQueries({ queryKey: ['doc-journal', r.id] }); qc.invalidateQueries({ queryKey: ['doc-vat'] });
      if (K.module === 'AP' && calc && !d(calc.vat_amount).isZero()) setVatCheck(r.id);   // มีภาษีซื้อ: ตรวจรายการในแฟ้มภาษีซื้อทันที
      setPayOk('');
      if (andNew) { clearForm(); ed.go(`${K.route}/new`); }
      // ใบใหม่: ไปที่ใบที่บันทึก — ล้างฟอร์มแล้วโหลดจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
      else { await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  // Enter ที่บรรทัดว่าง (มีรายการแล้ว) = ถามว่าจะทำอะไรต่อ ไม่ข้ามออกจากตารางเงียบ ๆ (เจ้าของ 18/11/2569)
  // มัดจำ (คำอธิบาย + จำนวนเงิน): ช่องที่ต้องมีด้วยการทำงาน ไม่ใช้ * (เจ้าของ 18/11/2569) — บรรทัดแรก หรือบรรทัดที่เริ่มคีย์แล้ว ต้องมีคำอธิบายและจำนวนเงินมากกว่า 0
  //   บรรทัดว่างถัดจากบรรทัดที่ครบแล้ว: Enter/Esc ที่คำอธิบาย = ถามว่าจะทำอะไรต่อ (บันทึก / กลับไปคีย์ต่อ / ไปส่วนหัว / ยกเลิกเอกสาร)
  const othersDone = (l: Line) => lines.some((x) => x.key !== l.key && isCompleteTextLine(x));
  const textReq = (l: Line) => K.lines === 'text' && !(isBlankTextLine(l) && othersDone(l));
  const textEndKey = (e: React.KeyboardEvent<HTMLInputElement>, l: Line) => {
    if (K.lines !== 'text' || ro || e.ctrlKey || e.altKey || e.shiftKey || !isBlankTextLine(l)) return;
    if ((e.key === 'Enter' && othersDone(l)) || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); le.onEmptyEscape(e.currentTarget); }
  };
  const le = useLineEnd({ onSave: () => void save(), hasLines: K.lines === 'text' ? lines.some(isCompleteTextLine) : lines.some((l) => l.item_id), word: K.deposit ? 'มัดจำ' : K.module === 'AR' ? 'รายได้' : 'ค่าใช้จ่าย', onDiscard: id ? undefined : () => { clearForm(); ed.go(`${K.route}/new`); } });
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.path}/${id}/cancel`, { reason }); toast('ยกเลิกเอกสารแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.path] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  const addLine = () => { setLines((ls) => [...ls, blankLine()]); };
  // บรรทัดว่างให้พอดีจอ (เจ้าของ 18/11/2569) — บรรทัดว่างไม่บันทึก ไม่นับ
  const hOn = !!h;
  useEffect(() => {
    if (!hOn || ro) return;
    const want = fillRowCount(viewH());
    if (lines.length < want) setLines((ls) => [...ls, ...Array.from({ length: want - ls.length }, blankLine)]);
  }, [hOn, ro, lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), F7: () => setTab('pay'), 'Ctrl+F7': id ? () => setTab('vat') : undefined, 'Ctrl+F10': K.whtEntries ? () => setTab('wht') : undefined, 'Ctrl+Insert': ro ? undefined : addLine,
    'Alt+C': id && can('cancel') && cur.data?.doc_status !== 'C' ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(K.route) }, [], { inFields: ['Escape'] });
  const dtCode = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const cancelled = cur.data?.doc_status === 'C';
  // รายได้/ค่าใช้จ่ายอื่น: ต้องมีรหัสคู่ค้าหรือชื่อ (ข้อกำหนดเจ้าของ — Enter ห้ามปล่อยผ่าน) · ไม่มีรหัส → ไปช่องชื่อ
  const noPartyEnter = (el: HTMLInputElement) => {
    const name = el.closest('.col')?.querySelector<HTMLInputElement>('input[data-noparty-name]');
    if (name) { name.focus(); toast(`ไม่ได้เลือกรหัส${partyWord(K)} — คีย์ชื่อ${partyWord(K)}ในช่องนี้ (ต้องมีรหัสหรือชื่ออย่างใดอย่างหนึ่ง) · มีรหัส กด Shift+Enter กลับไปค้นหา`, 'warn', name); }
  };
  const docNo = id ? cur.data?.doc_no : dn.value ?? (dtCode ? `${dtCode.code}**NEW**` : '');
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone={TONE(K)} style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">{K.module === 'AR' ? 'ขาย' : 'ซื้อ'} › {K.label}</p><h1>{docNo}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">ลงบัญชีแล้ว</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}
          {K.deposit && id && cur.data?.remaining != null && <Pill tone={d(cur.data.remaining).isZero() ? 'd' : 'm'}>มัดจำคงเหลือ {fmt(cur.data.remaining)}</Pill>}</span></div>
      <div className="toolbar">
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่</button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกเอกสาร</button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={K.menu} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route }} />
        {!ro && h && <AiBillButton target={K.path} party={K.party} textLines={K.lines === 'text'} onApply={applyBill} />}
        {id && (cur.data as { receipt_substitute?: boolean } | undefined)?.receipt_substitute && <SubstituteReceiptButton id={id} />}
        {K.cls === 'AI' && id && !cancelled && cur.data?.remaining != null && d(cur.data.remaining).gt(0) && d(String(cur.data.vat_amount ?? 0)).isZero() && canRefund('add') &&
          <button title="คืนยอดมัดจำคงเหลือให้ลูกค้า (เงินสด/โอน/เช็ค)" onClick={() => nav(`${DEPOSIT_REFUND.route}/new?ai=${id}`)}>คืนเงินมัดจำ</button>}
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
        <ImportExcelButton cls={K.cls} menu={K.menu} label={K.label} />
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      {le.dialog}
      <ErrorBox error={err ?? cur.error} />
      {payAsk && h && <PayChoiceDialog direction={K.direction} due={t.due} other={t.other} onChoose={choosePay} onClose={() => setPayAsk(null)} />}
      {h && <div className="doc-body" data-navorder=".head-grid|.trade-foot|.table-wrap.lines" onKeyDown={(e) => navKey(e, () => (needsPay() ? setPayAsk({ next: 'confirm', andNew: false }) : ed.end()))}>
        <div className="head-grid trade-head">
          <div className="col">
            <Field label={`รหัส${partyWord(K)}`} req hint={K.partyRequired ? undefined : `ไม่มีรหัส: คีย์ชื่อ${partyWord(K)}ในช่อง "ชื่อ (ไม่มีรหัส)" — ต้องมีอย่างใดอย่างหนึ่ง`}>
              <SearchPick<{ id: string; code: string; name: string; tax_id?: string | null }> endpoint={partyEndpoint(K)} value={h.party} required={K.partyRequired} disabled={ro}
                onEmptyEnter={K.partyRequired ? undefined : (el) => noPartyEnter(el)} autoFocus={!id} label={(r: { name: string }) => r.name} describe={(r: { tax_id?: string | null; on_hold?: boolean }) => holdTag(K.party, r) + (r.tax_id ?? '')}
                onPick={(r: { id: string; code: string; name: string } | null) => pickParty(r)} /></Field>
            <PartyAddress kind={K.party} party={h.party} saved={savedPartyOf(cur.data)} />
            {!h.party && !K.partyRequired && <Field label="ชื่อ (ไม่มีรหัส)" req><input value={h.party_name} data-noparty-name maxLength={200} disabled={ro} onChange={(e) => set({ party_name: e.target.value })} /></Field>}
            {K.module === 'AP' && <Field label="เลขที่บิล / ลงวันที่" hint="ใบกำกับภาษีที่ได้รับจากผู้จำหน่าย"><div className="pair"><input value={h.ref_no} maxLength={30} disabled={ro} onChange={(e) => set({ ref_no: e.target.value })} aria-label="เลขที่บิล" /><DateInput value={h.ref_date} disabled={ro} onChange={(v) => set({ ref_date: v })} /></div></Field>}
            {h.party && <Field label="สาขา#"><BranchPick value={h.party_tax_branch_no} options={branches.data?.tax_branches} disabled={ro} onChange={(v) => set({ party_tax_branch_no: v })} /></Field>}
            <Field label={K.deposit ? 'หมายเหตุสั้น' : 'คำอธิบาย/อ้างอิง'}><input value={h.your_ref} maxLength={60} disabled={ro} onChange={(e) => set({ your_ref: e.target.value })} /></Field>
            {K.module === 'AR' && <Field label="พนักงานขาย"><AddWrap kind="slm"><select value={h.salesperson_id} disabled={ro} onChange={(e) => set({ salesperson_id: e.target.value })}><option value="">—</option>{slms.data?.filter((x) => x.status === 'A' || x.id === h.salesperson_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></AddWrap></Field>}
          </div>
          <div className="col">
            
            {dn.field}
            
            <Field label="วันที่" req><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
            {K.deposit && <Field label="ครบกำหนด (วัน)" hint="ใช้ติดตามว่าตัดสินใจซื้อ/ส่งของเกินกำหนดหรือไม่"><div className="pair"><input type="number" min={0} value={h.credit_days} disabled={ro} onChange={(e) => set({ credit_days: e.target.value })} aria-label="ครบกำหนด (วัน)" /><span className="muted small" style={{ alignSelf: 'center' }}><DateText v={dueDate(h.doc_date, Number(h.credit_days || 0))} /></span></div></Field>}
            <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={ro} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
            {jobCol && <Field label="Job/โครงการ" hint="ค่าเริ่มต้นของทุกบรรทัด — แก้รายบรรทัดได้"><AddWrap kind="job"><JobSelect value={h.project_id} disabled={ro} onChange={(v) => { setLines((ls) => followHeadJob(ls, h.project_id, v)); set({ project_id: v ?? '' }); }} /></AddWrap></Field>}
            <Field label="ประเภทราคา" hint={K.deposit ? 'ต้องตรงกับบิลที่จะนำมัดจำไปหัก' : undefined}><select value={h.price_type} disabled={ro || apNoVat || arNoVat} onChange={(e) => set({ price_type: e.target.value as Head['price_type'] })}><option value="0">0 ยกเว้นภาษี</option><option value="1">1 รวมภาษีแล้ว</option><option value="2">2 แยก VAT</option></select></Field>
            {(apNoVat || arNoVat) && <p className="hint party-addr-note vat-off-note">{isCentral ? 'บิลไม่มีชื่อผู้ขาย (เจ้าหนี้กลาง) — ใบรับรองแทนใบเสร็จรับเงิน: ไม่ใช่ใบกำกับภาษี VAT รวมเป็นค่าใช้จ่าย ไม่หัก ณ ที่จ่าย' : ro && h.price_type !== '0' ? 'เอกสารนี้มี VAT แต่ลงวันที่ในช่วงที่บริษัทไม่ได้จดทะเบียน VAT — ตรวจสอบ (ระบบไม่แก้เอกสารเดิมให้)' : vatOffNote(vatAt.data, K.module === 'AP' ? 'AP' : 'AR', ys)}</p>}
            {isCentral && <Field label="ผู้จ่ายเงิน (พนักงาน)" hint="พนักงานที่จ่ายเงินจริงและลงชื่อในใบรับรองแทนใบเสร็จรับเงิน — จากทะเบียนพนักงาน (ระบบเงินเดือน)"><SearchPick<{ id: string; code: string; name: string; position?: string | null }> endpoint="/api/v1/payers" value={payer} required disabled={ro}
              label={(r: { name: string }) => r.name} describe={(r: { position?: string | null }) => r.position ?? ''} onPick={(r: { id: string; code: string; name: string } | null) => { setPayer(r ? { id: r.id, code: r.code, name: r.name } : null); setDirty(true); }} aria-label="ผู้จ่ายเงิน" /></Field>}
          </div>
        </div>
        {!id && !readOnly && <HoldNote party={K.party} partyId={h.party?.id} cls={K.cls} />}
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: K.deposit ? 'รายการมัดจำ' : `รายการ${K.module === 'AR' ? 'รายได้' : 'ค่าใช้จ่าย'}`, badge: used.length || undefined },
          { key: 'pay', label: 'ชำระโดยอื่น ๆ (เช็ค/โอน)', badge: pays.length || undefined }, ...(K.whtEntries ? [{ key: 'wht', label: 'ภาษีหัก ณ ที่จ่าย', badge: whts.length || undefined }] : []),
          ...(K.deposit && id ? [{ key: 'used', label: K.cls === 'AI' ? 'หักในบิล/ใบเสร็จ/คืนเงินแล้ว' : 'หักในบิลแล้ว', badge: cur.data?.used_by.length || undefined }] : []), ...(id ? [{ key: 'vat', label: vatTabLabel(K.cls) }] : []), { key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }, fileTab]} />
        {tab === 'lines' && noLines && <div className="notebox">เอกสารนี้ย้ายมาจากระบบเดิมโดยไม่มีรายการ (ระบบเดิมเก็บเฉพาะยอดเงิน) — แสดงยอดตามเอกสาร · แก้ไขไม่ได้ ยกเลิกหรือดูการลงบัญชีได้ตามปกติ</div>}
        {tab === 'lines' && <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th style={{ width: 36 }}>#</th>{K.lines === 'code' && <th style={{ width: 220 }}>รหัส{K.module === 'AR' ? 'รายได้' : 'ค่าใช้จ่าย'}</th>}<th>{K.lines === 'code' ? 'รายละเอียด' : 'คำอธิบาย'}</th>{jobCol && <th style={{ width: 84 }} title="Job/โครงการ (ไม่บังคับ) — ค่าเริ่มต้นจากหัวเอกสาร">Job</th>}<th className="r" style={{ width: 160 }}>จำนวนเงิน</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="muted">{i + 1}</td>
                  {K.lines === 'code' && <td><SearchPick endpoint="/api/v1/item-search" params={{ module: K.module, types: K.cls === 'OI' ? '4' : '5,2' }} value={l.item_id ? { id: l.item_id, code: l.item_code } : null} required={!lines.some((x) => x.item_id && x.key !== l.key)} onEmptyEnter={le.onEmptyEnter} onEmptyEscape={le.onEmptyEscape} disabled={ro}
                    label={(r: { name_th: string }) => r.name_th} onPick={(r: { id: string; code: string; name_th: string; price_1: string | null; std_cost: string | null } | null) => setLine(l.key, r ? { item_id: r.id, item_code: r.code, item_name: r.name_th, description: descriptionAfterPick(l.description, l.item_name, r.name_th), amount: l.amount || num(K.module === 'AR' ? r.price_1 : r.std_cost) } : { item_id: '', item_code: '' })} aria-label={`รหัส ${i + 1}`} /></td>}
                  <td data-cell={`description-${l.key}`} className={cx(textReq(l) && !ro && !isBlankTextLine(l) && !l.description.trim() && 'cell-err')}><div className="desc-cell"><input value={l.description} maxLength={200} disabled={ro} data-required={textReq(l) ? 'คำอธิบาย' : undefined} onKeyDown={(e) => textEndKey(e, l)} placeholder={K.deposit ? 'เช่น รับเงินมัดจำล่วงหน้า 10% สำหรับคอมพิวเตอร์ 1 ชุด' : ''} onChange={(e) => setLine(l.key, { description: e.target.value })} aria-label="คำอธิบาย" /><LineNoteButton note={l.line_note} print={l.line_note_print} disabled={ro} label={l.item_code || l.description} onChange={(v) => setLine(l.key, v)} /></div><LineNotePreview note={l.line_note} print={l.line_note_print} /></td>
                  {jobCol && <td><JobSelect value={l.project_id} disabled={ro} label={`Job บรรทัด ${i + 1}`} onChange={(v) => setLine(l.key, { project_id: v })} /></td>}
                  <td data-cell={`amount-${l.key}`} className={cx(textReq(l) && !ro && !!l.description.trim() && !isCompleteTextLine(l) && 'cell-err')}><MoneyInput value={l.amount} disabled={ro} onChange={(v) => setLine(l.key, { amount: v })} aria-label="จำนวนเงิน" data-required={textReq(l) ? 'จำนวนเงิน' : undefined} data-positive={textReq(l) ? '' : undefined} /></td>
                  <td>{!ro && <button type="button" className="icon-btn" tabIndex={-1} title="ลบบรรทัด" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
            {!ro && <tfoot><tr><td colSpan={5}><button type="button" onClick={addLine}>+ เพิ่มบรรทัด <kbd>Ctrl+Ins</kbd></button></td></tr></tfoot>}
          </table>
        </div>}
        {tab === 'pay' && <PaymentsTable pays={pays} setPays={setPays} direction={K.direction} partyId={h.party?.id ?? null} readOnly={ro} payDate={h.doc_date} rest={!h.cash ? t.cash : ''} onDirty={() => setDirty(true)} />}
        {tab === 'wht' && K.whtEntries && <WhtTable whts={whts} setWhts={setWhts} readOnly={ro} base={base} defaults={h.party ? whtDef : { ...whtDef, form: 'S03' }} canAdd={used.length > 0} dirty={dirty} onDirty={() => setDirty(true)} />}
        {tab === 'used' && cur.data && <div className="table-wrap"><table className="grid"><thead><tr><th>เอกสาร</th><th>ชนิด</th><th>วันที่</th><th className="r">ยอดที่หัก/คืน</th></tr></thead>
          <tbody>{cur.data.used_by.map((u) => <tr key={u.id} className="row-open" onClick={() => nav(`/doc/${u.id}`)}><td><DocLink id={u.id} no={u.doc_no} cls={u.doc_class} /></td><td>{u.doc_class === 'RE' ? 'ใบเสร็จ (หักมัดจำ)' : DOC_CLASSES[u.doc_class]?.label ?? u.doc_class}</td><td><DateText v={u.doc_date} /></td><td className="r"><Money v={u.amount} /></td></tr>)}
            {!cur.data.used_by.length && <tr><td colSpan={4} className="empty">ยังไม่ได้ใช้มัดจำนี้ — คงเหลือ <Money v={cur.data.remaining} /></td></tr>}</tbody>
            {cur.data.used_by.length > 0 && <tfoot><tr><td colSpan={3} className="r">คงเหลือ</td><td className="r"><b><Money v={cur.data.remaining} /></b></td></tr></tfoot>}</table></div>}
        {tab === 'vat' && id && <DocVatTab headerId={id} cls={K.cls} />}
        {tab === 'gl' && <PostingTab id={id} path={K.path} editing={!ro} bodyOf={bodyOf} />}
        {tab === 'files' && <AttachmentsTab kind="doc" id={id} />}
        <div className="trade-foot">
          {calc && <table className="totals-table"><tbody>
            <tr><td>จำนวนเงิน</td><td className="r"><Money v={calc.amount} /></td></tr>
            <tr><td>ภาษีมูลค่าเพิ่ม <input className="r" inputMode="decimal" value={h.vat_rate} disabled={ro || h.price_type === '0'} onChange={(e) => set({ vat_rate: e.target.value.replace(/[^\d.]/g, '') })} aria-label="อัตราภาษี" style={{ width: 60 }} /> %</td><td className="r"><Money v={calc.vat_amount} /></td></tr>
            <tr className="grand"><td>จำนวนเงินรวมทั้งสิ้น</td><td className="r"><Money v={calc.net_amount} /></td></tr>
            <tr><td>หัก {K.whtEntries ? <a href="#wht" onClick={(e) => { e.preventDefault(); setTab('wht'); }}>ภาษีหัก ณ ที่จ่าย</a> : 'ภาษีถูกหัก ณ ที่จ่าย'}</td>
              <td>{K.whtEntries ? <span className="r num" style={{ display: 'block' }}>{fmt(whtAmount)}</span> : <MoneyInput value={h.wht} disabled={ro} onChange={(v) => set({ wht: v })} aria-label="ภาษีถูกหัก ณ ที่จ่าย" />}</td></tr>
            {K.direction === 'R' && id && <tr><td colSpan={2} className="r"><WhtCert docId={id} wht={String(cur.data?.wht_amount ?? '')} certNo={cur.data?.wht_cert_no as string | null} certDate={cur.data?.wht_cert_date as string | null} cancelled={cur.data?.doc_status === 'C'} onSaved={() => cur.refetch()} /></td></tr>}
            <tr><td>ชำระโดยอื่น ๆ (เช็ค/โอน)</td><td className="r"><Money v={t.other} /></td></tr>
            <tr><td>{rp(K)}เป็นเงินสด</td><td><MoneyInput value={h.cash} disabled={ro} placeholder={fmt(t.cash)} onChange={(v) => set({ cash: v })} aria-label="เงินสด" /></td></tr>
            {calc.errors.length > 0 && <tr><td colSpan={2} className="bad small">{calc.errors[0]}</td></tr>}
            {!t.ok && used.length > 0 && <tr><td colSpan={2} className="bad small">{d(t.cash).lt(0) ? `ชำระโดยวิธีอื่นมากกว่ายอดที่ต้อง${rp(K)}` : `จำนวนเงินรวมทั้งสิ้นต้องเท่ากับยอด${rp(K)}จริง ต่าง ${fmt(t.diff)} — ล้างช่องเงินสดให้คำนวณเอง`}</td></tr>}
          </tbody></table>}
          <Field label="หมายเหตุ"><textarea data-enterend="" title="Enter = ไปคีย์รายการ · Shift+Enter = ขึ้นบรรทัดใหม่" rows={2} value={h.remark} maxLength={2000} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
        </div>
      </div>}
      {vatCheck && <VatCheckAfterSave headerId={vatCheck} cls={K.cls} onDone={() => setVatCheck(null)} />}
      <div className="page-foot">
        {calc && h && <div className="sum-strip" aria-label="สรุปยอด"><span>รายการ <b>{used.length}</b></span><span>จำนวนเงิน <b><Money v={calc.amount} /></b></span>{!d(calc.vat_amount).isZero() && <span>VAT <b><Money v={calc.vat_amount} /></b></span>}<span className="grand">รวมทั้งสิ้น <b><Money v={calc.net_amount} /></b></span></div>}
        <KeyHints keys={[['Enter', K.lines === 'text' ? 'ช่องถัดไป: หัว → ท้าย (VAT หมายเหตุ) → รายการ · คำอธิบายและจำนวนเงินต้องมี · คำอธิบายบรรทัดว่าง = บันทึก/ยกเลิก' : 'ช่องถัดไป: หัว → ท้าย (VAT หมายเหตุ) → รายการ · ช่องรหัสว่าง = เลือกรหัส'], ['Esc', K.lines === 'text' ? 'ที่คำอธิบายบรรทัดว่าง = บันทึก/ยกเลิก' : 'ที่ช่องรหัสว่าง = บันทึก/ยกเลิก'], ['Shift+Enter', 'ขึ้นบรรทัดใหม่ในหมายเหตุ'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหารหัส'], ['Ctrl+Ins', 'เพิ่มบรรทัด'], ['F7', 'ชำระโดยอื่น'], ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Esc', 'กลับรายการ']]} />
      </div>
      {askCancel && <Confirm danger title="ยกเลิกเอกสาร" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? เอกสารและใบสำคัญจะเป็นสถานะยกเลิก (ไม่ลบ) · เช็คออกจากทะเบียน{K.whtEntries ? ' · ภาษีหัก ณ ที่จ่ายยกเลิก' : ''}</>} okText="ยกเลิกเอกสาร" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}
