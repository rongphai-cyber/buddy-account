import { useEffect, useMemo, useRef, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, Decimal, fmt, formatDate, SETTLE_KINDS, settlementTotals, todayIso, partyWhtFill, type PartyRecord, type SettleKind, docHeadCols } from '@buddy/core';
import { api } from '../../api';
import { HoldNote, holdTag } from './HoldNote';
import { WhtCert } from './WhtCert';
import { useCan, useSession } from '../../session';
import { SearchPick } from '../../components/LkSelect';
import { WHT_DEFAULTS, whtDefaultsOf, type WhtDefaults } from '../../components/partyWht';
import { PartyAddress, savedPartyOf } from '../../components/PartyAddress';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Modal, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys, useYearSystem } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { useDocEdit } from '../../components/DocEdit';
import { useDocNo } from '../../components/DocNo';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { PostingTab } from './PostingTab';
import { DocLink } from '../../components/DocLink';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { chargesBody, chargesFrom, ChargesTable, chargeTotal, emptyChargeHead, supplierChargeDefaults, PaymentsTable, paysBody, paysFrom, WhtTable, whtsBody, whtsFrom, type ChargeHead, type ChargeLine, type ChargeRow, type Pay, type Wht } from './MoneyParts';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { DocVatTab, VatCheckAfterSave, vatTabLabel } from '../../components/DocTaxTabs';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { AiBillButton, type AiBillResult } from '../../components/AiBill';
import { DepositPickTable, depositsBody, depositsFrom, depositTotal, usableDeposits, useOpenDeposits, type DepositPicks } from './DepositPick';
import { useWorkRangeState } from '../../workRange';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton, typeOpts } from '../../components/ListExport';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

const kindOf = (path: string) => SETTLE_KINDS.find((k) => k.path === path)!;
const partyEndpoint = (K: SettleKind) => (K.party === 'customer' ? '/api/v1/customers' : '/api/v1/suppliers');
const partyWord = (K: SettleKind) => (K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย');
const rp = (K: SettleKind) => (K.direction === 'R' ? 'รับ' : 'จ่าย');
/** รายชื่อคู่ค้าในหน้าตัดชำระ: เฉพาะรายที่มีบิลค้าง พร้อมจำนวนบิลและยอดค้าง (ข้อกำหนดเจ้าของ 31/10/2569) */
export type OpenParty = { id: string; code: string; name: string; tax_id?: string | null; open_count?: number; balance?: string; on_hold?: boolean };
export const openDescribe = (r: OpenParty) => { const bal = fmt(r.balance ?? 0); return `ค้าง ${r.open_count ?? 0} ใบ · ${bal}`; };
const CLASS_TH: Record<string, string> = { IV: 'บิลขาย', DR: 'เพิ่มหนี้', CN: 'ลดหนี้', RR: 'บิลซื้อ', CP: 'เพิ่มหนี้', DN: 'ลดหนี้' };

/* ---------------------------------------------------------------- รายการใบเสร็จ/ใบสำคัญจ่าย */
interface ListRow { id: string; doc_no: string; doc_date: string; payment_date: string | null; party_name: string; party_code: string | null; net_amount: string; wht_amount: string; cash_amount: string; cheque_amount: string; doc_status: string; bills: number }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: ListRow) { return r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ'; }
export function SettleListPage({ path }: { path: string }) {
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
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'payment_date', type: 'date' }, { key: 'party_code', type: 'docno' }, { key: 'party_name', type: 'text' }, { key: 'bills', type: 'num' },
    { key: 'net_amount', type: 'money' }, { key: 'wht_amount', type: 'money' }, { key: 'cash_amount', type: 'money' }, { key: 'cheque_amount', type: 'money' }, { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<ListRow>[]);
  const list = useQuery({ queryKey: [K.path, q, from, to, status, tt.tab, st.params], queryFn: () => api.get<{ total: number; rows: ListRow[] }>(`/api/v1/${K.path}`, { type_id: tt.tab || undefined, q, from, to, status, limit: 500, ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${K.route}/new`)) : undefined }, [tt.tab, ]);
  const sum = (k: 'net_amount' | 'wht_amount') => list.data?.rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(d(r[k])), d(0)).toFixed(2);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="finance">
      <PageHead eyebrow={`การเงิน › ${K.module === 'AR' ? 'ลูกหนี้' : 'เจ้าหนี้'}`} title={K.label}
        lead={`ตัดบิลค้างได้หลายใบในใบเดียว (ใบลดหนี้นำมาหักได้) · ${rp(K)}เป็นเงินสด เช็ค เงินโอน ผสมกันได้ · บันทึกแล้วลงบัญชีทันที · ยกเลิกแล้วบิลกลับเป็นค้าง`}
        actions={<><ListExportButton api={`/api/v1/${K.path}`} title={K.label} q={q} range={{ from, to }} party={K.party} status={docStatus(status)} types={typeOpts(tt)} params={st.params}
          cols={docHeadCols(partyWord(K), [{ key: 'payment_date', label: `วันที่${K.direction === 'R' ? 'รับ' : 'จ่าย'}เงิน`, type: 'date', optional: true }, { key: 'bills', label: 'จำนวนบิล', type: 'int', optional: true }, { key: 'cash_amount', label: 'เงินสด', type: 'money', optional: true }, { key: 'cheque_amount', label: 'เช็ค/อื่น ๆ', type: 'money', optional: true }])} />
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
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 130 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('payment_date', <>วันที่{rp(K)}เงิน</>, { style: { width: 110 } })}{st.th('party_code', 'รหัส', { style: { width: 100 } })}{st.th('party_name', partyWord(K))}{st.th('bills', 'บิล', { className: 'r', style: { width: 60 } })}
            {st.th('net_amount', 'ยอดตามใบกำกับ', { className: 'r', style: { width: 140 } })}{st.th('wht_amount', 'ภาษีหัก ณ ที่จ่าย', { className: 'r', style: { width: 110 } })}{st.th('cash_amount', 'เงินสด', { className: 'r', style: { width: 120 } })}{st.th('cheque_amount', 'เช็ค/อื่น ๆ', { className: 'r', style: { width: 130 } })}{st.th('doc_status', 'สถานะ', { style: { width: 80 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${K.route}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${K.route}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td><DateText v={r.payment_date} /></td><td className="mono">{r.party_code}</td><td>{r.party_name}</td><td className="r">{r.bills}</td>
                <td className="r"><Money v={r.net_amount} /></td><td className="r"><Money v={r.wht_amount} blankZero /></td><td className="r"><Money v={r.cash_amount} blankZero /></td><td className="r"><Money v={r.cheque_amount} blankZero /></td>
                <td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(11) + (showBr ? 1 : 0)} className="empty">ไม่มีเอกสารในช่วงนี้ — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot><tr><td colSpan={(6) + (showBr ? 1 : 0)} className="r">รวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={sum('net_amount')} /></b></td><td className="r"><b><Money v={sum('wht_amount')} blankZero /></b></td><td colSpan={3} /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', `เพิ่ม${K.label}`], ['คลิก/Enter', 'เปิดเอกสาร']]} />
    </div>
  );
}

/* ---------------------------------------------------------------- หน้าเอกสาร */
interface Open { header_id: string; doc_class: string; doc_no: string; doc_date: string; due_date: string | null; amount: string; outstanding: string; own: string; vat_basis: string | null; net_amount: string; vat_amount: string; ref_no: string | null; bill_no: string | null; bill_id: string | null; is_opening: boolean }
interface Head { doc_type_id: string; doc_date: string; payment_date: string; party: { id: string; code: string; name?: string | null } | null; department_id: string; salesperson_id: string; your_ref: string; remark: string;
  interest: string; discount: string; wht: string; fx: string; cash: string }
interface Detail extends Record<string, unknown> { doc_no: string; doc_status: string; editable: boolean;
  settlements: Array<{ invoice_header_id: string; amount: string; line_note?: string | null; line_note_print?: boolean; doc_class?: string; doc_no?: string; doc_date?: string; invoice_amount?: string; outstanding?: string; is_opening?: boolean; party_code?: string | null; party_name?: string | null }>;
  /** ใบปรับปรุงการย้ายข้อมูลจาก Express (MIG-ADJ — ไม่มีคู่ค้าที่หัว ตัดบิลหลายราย · HANDOFF 223) */
  migration?: boolean;
  payments: Array<{ payment_method_id: string; amount: string; reference_no: string | null; cheque_date: string | null; bank_id: string | null; bank_branch: string | null }>;
  wht: Array<{ id: string; form_type: 'S03' | 'S53'; income_type: string; rate: string; paid_amount: string; tax_amount: string; certificate_no: string | null; certificate_date: string; doc_status: string }>;
  /** ใบเสร็จ: รายการที่แพลตฟอร์มหัก + ภาษีหัก ณ ที่จ่ายที่เราหักจากรายการนั้น */
  charges?: ChargeRow[]; charge_wht?: Array<{ id: string; tax_amount: string; doc_status: string }>;
  /** ใบเสร็จ: มัดจำรับที่หักแทนเงินรับ (05/11/2569) */
  deposits?: Array<{ header_id: string; doc_no: string; amount: string; doc_date?: string; doc_class?: string; party_name?: string | null }> }
const num = (v: unknown) => (v === null || v === undefined || v === '' ? '' : d(v as string).toString());

export function SettleFormPage({ path }: { path: string }) {
  const K = kindOf(path);
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(K.menu);
  const denyWhy = useDenyText(K.menu);
  const { me } = useSession();
  const defs = useQuery({ queryKey: ['trade-defaults', K.cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string }> }>(`/api/v1/trade-defaults/${K.cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const slms = useQuery({ enabled: K.module === 'AR', queryKey: ['salespersons'], queryFn: () => api.get<Array<{ id: string; code: string; name: string; status: string }>>('/api/v1/salespersons') });
  const cur = useQuery({ enabled: !!id, queryKey: [K.path, 'one', id], queryFn: () => api.get<Detail>(`/api/v1/${K.path}/${id}`), staleTime: 0 });
  const br = useDocBranch(id, cur.data?.branch_id);
  const [h, setH] = useState<Head | null>(null);
  /** บิลที่เลือก: header_id → ยอดชำระ */
  const [pick, setPick] = useState<Record<string, string>>({});
  const [billRef, setBillRef] = useState('');
  const [pays, setPays] = useState<Pay[]>([]);
  const [whts, setWhts] = useState<Wht[]>([]);
  const [whtDef, setWhtDef] = useState<WhtDefaults>(WHT_DEFAULTS);
  /** หักโดยแพลตฟอร์ม (ใบเสร็จ — ข้อกำหนดเจ้าของ 31/10/2569) */
  const [chHead, setChHead] = useState<ChargeHead>(emptyChargeHead);
  const [charges, setCharges] = useState<ChargeLine[]>([]);
  /** ใบเสร็จหักเงินมัดจำ (ใบมัดจำ → ยอดที่หัก) */
  const [deps, setDeps] = useState<DepositPicks>({});
  const isRe = K.cls === 'RE';
  const [tab, setTab] = useState('bills');
  const fileTab = useAttachTab('doc', id);
  /** หน้าต่างเลือกบิลค้างชำระ (F5) */
  const [picking, setPicking] = useState(false);
  /** หมายเหตุรายการต่อบิลที่ตัด (ข้อกำหนดเจ้าของ) */
  const [notes, setNotes] = useState<Record<string, { line_note: string; line_note_print: boolean }>>({});
  useLineNoteHotkey();
  const [vatCheck, setVatCheck] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [dirty, setDirty] = useState(false);
  /** ผู้ใช้พิมพ์ช่องเงินสดเองในรอบแก้ไขนี้หรือยัง — ยัง = เงินสดคำนวณตามยอด (เจ้าของ 08/12/2569: เพิ่มวิธีชำระแล้วเงินสดต้องลดให้ทันที) */
  const cashTyped = useRef(false);
  const bills = useQuery({ enabled: !!h?.party, queryKey: [K.path, 'bills', h?.party?.id], queryFn: () => api.get<{ rows: Array<{ id: string; doc_no: string; invoice_ids: string[]; total: string }> }>(`/api/v1/${K.path}/bills`, { party_id: h!.party!.id }) });
  const open = useQuery({ enabled: !!h?.party, queryKey: [K.path, 'open', h?.party?.id, id], queryFn: () => api.get<{ rows: Open[] }>(`/api/v1/${K.path}/open-items`, { party_id: h!.party!.id, ...(id ? { receipt_id: id } : {}) }), staleTime: 0 });
  const date0 = me?.work_date ?? todayIso();
  if (!h && !id && defs.data) setH({ doc_type_id: initialType(defs.data.types)?.id ?? '', doc_date: date0, payment_date: date0, party: null, department_id: '', salesperson_id: '', your_ref: '', remark: '', interest: '', discount: '', wht: '', fx: '', cash: '' });
  if (!h && id && cur.data) {
    const c = cur.data as Record<string, string | null>;
    const pid = c.customer_id ?? c.supplier_id;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), payment_date: String(c.payment_date ?? c.doc_date).slice(0, 10), party: pid ? { id: pid, code: c.party_code ?? '', name: c.party_name } : null,
      department_id: c.department_id ?? '', salesperson_id: c.salesperson_id ?? '', your_ref: c.your_ref ?? '', remark: c.remark ?? '', interest: num(c.interest_amount), discount: num(c.cash_discount_amount), wht: num(c.wht_amount), fx: num(c.fx_amount), cash: num(c.cash_amount) });
    cashTyped.current = false;
    setPick(Object.fromEntries(cur.data.settlements.map((s) => [s.invoice_header_id, num(s.amount)])));
    setNotes(Object.fromEntries(cur.data.settlements.filter((s) => s.line_note).map((s) => [s.invoice_header_id, { line_note: s.line_note ?? '', line_note_print: !!s.line_note_print }])));
    setPays(paysFrom(cur.data.payments));
    setWhts(whtsFrom(cur.data.wht));
    const ch = chargesFrom(cur.data.charges ?? []); setChHead(ch.head); setCharges(ch.lines);
    setDeps(depositsFrom(cur.data.deposits));
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setPick({}); setNotes({}); setPays([]); setWhts([]); setChHead(emptyChargeHead()); setCharges([]); setDeps({}); setReason(''); setErr(null); setDirty(false); setBusy(false); cashTyped.current = false; };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); } , reset: clearForm });
  const readOnly = roBase || ed.locked;
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  /**
   * เอกสารที่บันทึกแล้วเก็บยอดเงินสดไว้ — พอเริ่มแก้ (เพิ่ม/แก้วิธีชำระ ยอดบิล ส่วนลด ภาษี ฯลฯ) และยังไม่ได้พิมพ์เงินสดเอง
   * ให้กลับเป็นเงินสดคำนวณ = ยอดที่ต้องรับ/จ่าย − วิธีอื่น (ก่อนแก้ยอดดุลอยู่แล้ว ค่าเท่าเดิม) · วิธีอื่นเกินยอด = ขึ้นเตือนให้แก้
   */
  useEffect(() => { if (dirty && id && !cashTyped.current && h && h.cash !== '') setH((x) => x && ({ ...x, cash: '' })); }, [dirty, id, h]);
  const rows = open.data?.rows ?? [];
  /**
   * ใบเสร็จ/ใบแจ้งการโอน/ใบสำคัญรับเงินของคู่ค้า → ร่าง (HANDOFF 171 · เจ้าของ 22/11/2569 ข้อ 1): คู่ค้าตามเอกสาร · วันที่ · ติ๊กบิลค้างที่เลขที่ (หรือเลขที่ใบกำกับผู้จำหน่าย) ปรากฏในเอกสาร
   * บิลเดียว = ยอดตามเอกสาร (ไม่เกินคงค้าง) · หลายบิล = ยอดคงค้างของแต่ละบิล — ผู้ใช้ตรวจ/แก้ที่แท็บบิลก่อนบันทึก
   */
  const [aiMatch, setAiMatch] = useState<{ text: string; total: string | null } | null>(null);
  // มาจากปุ่ม รับ/จ่ายชำระบิลนี้ ที่หน้าบิล (เจ้าของ 08/12/2569): เลือกคู่ค้าของบิล แล้วติ๊กบิลนั้นด้วยยอดคงค้าง — เพิ่มบิลอื่นได้ (F5)
  const loc = useLocation();
  const fromBill = (loc.state as { settleBill?: { id: string; party: { id: string; code: string; name?: string | null } } } | null)?.settleBill;
  const [preBill, setPreBill] = useState<string | null>(null);
  useEffect(() => {
    if (id || !fromBill || !h || h.party) return;
    setPreBill(fromBill.id); nav(loc.pathname, { replace: true, state: null });
    void pickParty({ id: fromBill.party.id, code: fromBill.party.code, name: fromBill.party.name ?? '' });
  }, [!!h, fromBill?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!preBill || !h?.party || open.isFetching || !open.data) return;
    const o = open.data.rows.find((r) => r.header_id === preBill);
    if (o) { setPick({ [o.header_id]: d(o.outstanding).toFixed(2) }); setPicking(false); setTab('bills'); setDirty(true); toast(`ติ๊กบิล ${o.doc_no} แล้ว — เพิ่มบิลอื่นของรายนี้ได้ (F5)`); }
    setPreBill(null);
  }, [preBill, h?.party, open.isFetching, open.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const applyBill = async (r: AiBillResult) => {
    const b = r.bill;
    if (r.supplier && r.supplier.id !== h?.party?.id) await pickParty({ id: r.supplier.id, code: r.supplier.code, name: r.supplier.name });
    set({ ...(b.doc_date ? { doc_date: b.doc_date, payment_date: b.doc_date } : {}), ...(b.doc_no ? { your_ref: b.doc_no.slice(0, 60) } : {}) });
    setAiMatch({ text: [b.doc_no, ...b.lines.map((l) => l.description), ...b.warnings].join(' '), total: b.total });
    if (!r.supplier && !h?.party) toast(`ไม่พบ${K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย'}ตามเอกสาร — เลือกเอง แล้วเลือกบิลค้าง (F5)`, 'warn');
  };
  useEffect(() => {
    if (!aiMatch || !h?.party || open.isFetching || !open.data) return;
    const norm = (v: string | null | undefined) => (v ?? '').toUpperCase().replace(/[\s-]/g, '');
    const text = norm(aiMatch.text);
    const hits = rows.filter((o) => (norm(o.doc_no).length >= 4 && text.includes(norm(o.doc_no))) || (K.module === 'AP' && norm(o.ref_no).length >= 4 && text.includes(norm(o.ref_no))));
    if (hits.length) {
      const one = hits.length === 1 && aiMatch.total ? d(aiMatch.total) : null;
      setPick(Object.fromEntries(hits.map((o) => [o.header_id, (one && one.gt(0) && one.lt(d(o.outstanding)) ? one : d(o.outstanding)).toFixed(2)])));
      setPicking(false); setTab('bills'); setDirty(true);
    }
    toast(hits.length ? `เติมจากเอกสารแล้ว — ติ๊กบิล ${hits.map((o) => o.doc_no).join(', ')} · ตรวจยอดก่อนบันทึก` : 'เติมจากเอกสารแล้ว — ไม่พบเลขที่บิลค้างในเอกสาร เลือกบิลเอง (F5)', hits.length ? undefined : 'warn');
    setAiMatch(null);
  }, [aiMatch, h?.party, open.isFetching, open.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  // เลือกคู่ค้าที่ไม่มีบิลค้าง (เช่น พิมพ์รหัสตรง) → เตือนทันทีและไม่ให้ทำต่อ
  useEffect(() => {
    if (id || !h?.party || !open.data || open.data.rows.length || open.isFetching) return;
    toast(`${h.party.code} ${h.party.name ?? ''} ไม่มีบิลค้างชำระ — เลือก${partyWord(K)}รายอื่น`, 'warn');
    setH((x) => (x ? { ...x, party: null } : x)); setPicking(false);
  }, [open.data, open.isFetching, h?.party?.id, id]);
  const chosen = rows.filter((o) => pick[o.header_id] !== undefined);
  const whtTotal = whts.reduce((s, w) => s.plus(d(w.tax_amount || 0)), d(0));
  const whtAmount = K.cls === 'PS' && whts.length ? whtTotal.toFixed(2) : h?.wht || '0';
  const feeTotal = isRe ? chargeTotal(charges) : '0';
  const depTotal = isRe ? depositTotal(deps).toFixed(2) : '0';
  const depOpen = useOpenDeposits(isRe ? h?.party?.id : null, id);
  const depUsable = usableDeposits(depOpen.data?.rows).length;
  const t = useMemo(() => settlementTotals({ settlements: chosen.map((o) => d(pick[o.header_id] || 0).times(o.doc_class === K.neg ? -1 : 1).toFixed(2)), interest: h?.interest || 0, discount: h?.discount || 0, wht: whtAmount, fx: h?.fx || 0, charges: feeTotal, direction: K.direction,
    payments: pays.filter((p) => p.payment_method_id).map((p) => p.amount || 0), cash: h?.cash === '' || h?.cash === undefined ? null : h.cash, deposits: depTotal }), [chosen, pick, h, pays, whtAmount, feeTotal, depTotal, K.neg]);
  /** ยอดก่อน VAT ของบิลที่เลือก — ค่าเริ่มต้นของ "จำนวนเงินที่จ่าย" ในภาษีหัก ณ ที่จ่าย */
  const baseOfChosen = chosen.reduce((s, o) => { const n = d(o.net_amount); const p = d(pick[o.header_id] || 0).times(o.doc_class === K.neg ? -1 : 1); return s.plus(n.isZero() ? p : p.times(n.minus(d(o.vat_amount))).div(n)); }, d(0)).toDecimalPlaces(2).toFixed(2);

  const pickParty = async (p: { id: string; code: string; name: string } | null) => {
    setPick({}); setNotes({}); setWhts([]); setChHead(emptyChargeHead()); setCharges([]); setDeps({});
    if (!p) { setPicking(false); setWhtDef(WHT_DEFAULTS); return set({ party: null }); }
    setPicking(!id);   // ใบใหม่: เลือกลูกค้า/ผู้จำหน่ายแล้วเปิดหน้าต่างเลือกบิลค้างให้ทันที
    const x = await api.get<Record<string, string | null>>(`${partyEndpoint(K)}/${p.id}`);
    if (isRe) await loadChargeTemplate(p.id, h?.doc_type_id);
    set({ party: p, ...(K.module === 'AR' ? { salesperson_id: x.salesperson_id ?? '' } : {}) });
    // ภาษีหัก ณ ที่จ่าย: แบบ ประเภทเงินได้ อัตรา เงื่อนไข จากทะเบียนผู้จำหน่าย (เจ้าของ 03/12/2569 · components/partyWht)
    setWhtDef(whtDefaultsOf(partyWhtFill(x as unknown as PartyRecord)));
  };
  /**
   * ค่าเริ่มต้นรายการที่แพลตฟอร์มหัก (ใบใหม่): รายการที่ตั้งที่ประเภทเอกสาร (ค่า GP ค่าการตลาด ค่าโฆษณา … + บัญชี + ผู้ให้บริการ)
   * หรือแบบใบเสร็จครั้งก่อนของลูกค้ารายนี้ — ป้อนเฉพาะยอดตามรายงานการโอน
   */
  const loadChargeTemplate = async (partyId: string | null | undefined, typeId: string | null | undefined) => {
    if (!isRe || id || (!partyId && !typeId)) return;
    const tpl = await api.get<{ source: 'doc_type' | 'last' | null; rows: ChargeRow[] }>(`/api/v1/${K.path}/charge-template`, { ...(partyId ? { party_id: partyId } : {}), ...(typeId ? { type_id: typeId } : {}) });
    if (!tpl.rows.length) return;
    const ch = chargesFrom(tpl.rows, false);
    if (tpl.source === 'doc_type' && ch.head.supplier) ch.head.wht_form = (await supplierChargeDefaults(ch.head.supplier.id)).wht_form;
    setChHead(ch.head); setCharges(ch.lines);
    toast(tpl.source === 'doc_type' ? `ดึงรายการหักที่ตั้งไว้ที่ประเภทเอกสาร ${ch.lines.length} รายการ — ป้อนยอดตามรายงานการโอนที่แท็บ "หักโดยแพลตฟอร์ม" (F8)`
      : `ดึงรายการหักของ ${ch.head.supplier?.name ?? ''} แบบครั้งก่อนแล้ว — ป้อนยอดตามรายงานการโอนที่แท็บ "หักโดยแพลตฟอร์ม" (F8)`, 'warn');
  };
  const toggle = (o: Open, on: boolean) => { setPick((m) => { const n = { ...m }; if (on) n[o.header_id] = num(o.outstanding); else delete n[o.header_id]; return n; }); setDirty(true); };
  /** รับ/จ่ายชำระก่อนวันที่บิลไม่ได้ (วันเดียวกันได้ — ข้อกำหนดเจ้าของ 31/10/2569): เทียบกับวันที่เอกสารและวันที่รับ/จ่ายเงินที่ก่อนกว่า */
  const payDay = [h?.doc_date, h?.payment_date].filter((x): x is string => !!x).map((x) => x.slice(0, 10)).sort()[0] ?? '';
  const ys = useYearSystem();
  const fmtDate = (v: string) => formatDate(v, ys);
  const isLate = (o: Open) => !!payDay && String(o.doc_date).slice(0, 10) > payDay;
  const lateChosen = chosen.filter(isLate);
  const lateNos = lateChosen.map((o) => o.doc_no).join(', ');
  const chosenNote = chosen.length ? `เลือก ${chosen.length} ใบ — ยอดชำระตามใบกำกับ (ใบลดหนี้หักออก)` : '';

  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => {
    set({ doc_type_id: v });
    // เปลี่ยนประเภท (เช่น รับชำระ Grab → Shopee) ก่อนป้อนยอดรายการหัก: ดึงรายการหักของประเภทใหม่
    if (isRe && !id && !charges.some((c) => c.amount)) { setChHead(emptyChargeHead()); setCharges([]); void loadChargeTemplate(h?.party?.id, v); }
  };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, payment_date: h.payment_date || null, party_id: h.party?.id, department_id: h.department_id || null, salesperson_id: h.salesperson_id || null,
        your_ref: h.your_ref || null, remark: h.remark || null, interest_amount: h.interest || '0', cash_discount_amount: h.discount || '0', fx_amount: h.fx || '0', wht_amount: K.cls === 'PS' && whts.length ? '0' : h.wht || '0', cash_amount: h.cash === '' ? null : h.cash,
        settlements: chosen.map((o) => ({ invoice_header_id: o.header_id, amount: pick[o.header_id] || '0', line_note: notes[o.header_id]?.line_note || null, line_note_print: !!notes[o.header_id]?.line_note_print })),
        payments: paysBody(pays), wht: K.cls === 'PS' ? whtsBody(whts) : [], charges: isRe ? chargesBody(chHead, charges) : [], deposits: isRe ? depositsBody(deps) : [] };
  };
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body }; };
  const save = async (andNew = false) => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || readOnly || !can(id ? 'edit' : 'add')) return;
    if (lateChosen.length) { setErr(new Error(`บิล ${lateNos} ลงวันที่หลังวันที่${rp(K)}เงิน (${fmtDate(payDay)}) — ${rp(K)}ชำระก่อนวันที่บิลไม่ได้ (วันเดียวกันได้) เปลี่ยนวันที่เอกสาร/วันที่${rp(K)}เงิน หรือเอาบิลออก`)); setTab('bills'); return; }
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
      if (K.cls === 'PS') setVatCheck(r.id);   // ภาษีซื้อเกณฑ์เงินสด (ค่าบริการ) เกิดตอนจ่าย: ตรวจรายการในแฟ้มภาษีซื้อ (ไม่มีรายการ = ปิดเอง)
      if (isRe) qc.invalidateQueries({ queryKey: ['deposits-open'] });
      if (andNew) { clearForm(); ed.go(`${K.route}/new`); }
      // โหลดจากเซิร์ฟเวอร์ใหม่ (ได้รหัสรายการภาษีหัก ณ ที่จ่ายสำหรับพิมพ์ 50 ทวิ)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
      else { await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.path}/${id}/cancel`, { reason }); toast('ยกเลิกเอกสารแล้ว — บิลกลับเป็นค้างชำระ'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.path] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), F5: () => { setTab('bills'); if (!ro && h?.party && rows.length) setPicking(true); }, F7: () => setTab('pay'), F8: isRe ? () => setTab('fee') : undefined, F6: isRe ? () => setTab('deposit') : undefined, 'Ctrl+F7': id ? () => setTab('vat') : undefined, 'Ctrl+F10': K.cls === 'PS' ? () => setTab('wht') : undefined,
    'Alt+C': id && can('cancel') && cur.data?.doc_status !== 'C' ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(K.route) }, [], { inFields: ['Escape'] });
  const dn = useDocNo(tCur, id ? cur.data?.doc_no : undefined, { disabled: readOnly, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  const dtCode = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const cancelled = cur.data?.doc_status === 'C';
  const docNo = id ? cur.data?.doc_no : dn.value ?? (dtCode ? `${dtCode.code}**NEW**` : '');
  const ro = readOnly;
  if (id && cur.data?.migration) return <MigrationAdjust K={K} id={id} data={cur.data} onBack={() => ed.back(K.route)} err={err}
    cancel={{ allowed: can('cancel'), why: denyWhy('cancel'), ask: askCancel, setAsk: setAskCancel, reason, setReason, run: cancelDoc }} />;
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone="finance" style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">การเงิน › {K.label}</p><h1>{docNo}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={readOnly} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">ลงบัญชีแล้ว</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}
          {h?.party && chosen.length > 0 && !t.ok && !ro && <Pill tone="d">ยอดเงินไม่เรียบร้อย</Pill>}</span></div>
      <div className="toolbar">
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่</button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกเอกสาร</button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={K.menu} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route }} />
        {!ro && h && <AiBillButton target={K.path} party={K.party} textLines onApply={(r) => void applyBill(r)} />}
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
        <ImportExcelButton cls={K.cls} menu={K.menu} label={K.label} />
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      <ErrorBox error={err ?? cur.error ?? open.error} help />
      {h && <div className="doc-body" onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col">
            <Field label={`รหัส${partyWord(K)}`} req><SearchPick<OpenParty> endpoint={partyEndpoint(K)} params={{ open: '1' }} addNew={false} value={h.party} required disabled={ro || !!id} autoFocus={!id} label={(r: { name: string }) => r.name} describe={(r: OpenParty) => holdTag(K.party, r) + openDescribe(r)}
              onPick={(r: { id: string; code: string; name: string } | null) => pickParty(r)} /></Field>
            <PartyAddress kind={K.party} party={h.party} saved={savedPartyOf(cur.data)} />
            {!ro && <Field label={K.module === 'AR' ? 'อ้างใบวางบิล' : 'อ้างใบรับวางบิล'} hint="เลือกแล้วติ๊กบิลทุกใบในใบวางบิลให้ (ยอดค้างเต็ม) — แก้ยอดได้"><select value={billRef} disabled={!h.party} onChange={(e) => {
              const b = bills.data?.rows.find((x) => x.id === e.target.value); setBillRef(e.target.value);
              if (!b) return;
              const inBill = rows.filter((o) => b.invoice_ids.includes(o.header_id));
              const sel = inBill.filter((o) => !isLate(o));
              if (sel.length < inBill.length) toast(`บิล ${inBill.filter(isLate).map((o) => o.doc_no).join(', ')} ลงวันที่หลังวันที่${rp(K)}เงิน — ไม่ได้เลือกให้ (${rp(K)}ชำระก่อนวันที่บิลไม่ได้)`, 'warn');
              setPick((m) => ({ ...m, ...Object.fromEntries(sel.map((o) => [o.header_id, num(o.outstanding)])) }));
              if (!h.your_ref) set({ your_ref: b.doc_no });
              setDirty(true); setTab('bills');
              toast(sel.length ? `เลือกบิลตาม ${b.doc_no} ${sel.length} ใบ` : `บิลใน ${b.doc_no} ชำระครบแล้ว`, sel.length ? 'ok' : 'warn');
            }}><option value="">—</option>{bills.data?.rows.map((b) => <option key={b.id} value={b.id}>{b.doc_no} · {b.invoice_ids.length} ใบ · {fmt(b.total)}</option>)}</select></Field>}
            <Field label="อ้างอิง/หมายเหตุสั้น"><input value={h.your_ref} maxLength={60} disabled={ro} onChange={(e) => set({ your_ref: e.target.value })} /></Field>
          </div>
          <div className="col">
            
            {dn.field}
            
            <Field label={K.cls === 'RE' ? 'วันที่ใบเสร็จ' : 'วันที่ทำเอกสาร'} req><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v, ...(h.payment_date === h.doc_date ? { payment_date: v } : {}) })} /></Field>
            <Field label={`วันที่${rp(K)}เงิน`} hint="วันรับ/จ่ายเงินจริง ไม่ต้องตรงวันที่เอกสาร"><DateInput value={h.payment_date} disabled={ro} onChange={(v) => set({ payment_date: v })} /></Field>
            <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={ro} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
            {/* พนักงานเก็บเงินอยู่กล่องขวาข้างแผนก — หัวเอกสารเตี้ยลง ตารางกลางเห็นได้หลายบรรทัดขึ้น (เจ้าของ 09/12/2569) */}
            {K.module === 'AR' && <Field label="พนักงานเก็บเงิน"><AddWrap kind="slm"><select value={h.salesperson_id} disabled={ro} onChange={(e) => set({ salesperson_id: e.target.value })}><option value="">—</option>{slms.data?.filter((x) => x.status === 'A' || x.id === h.salesperson_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></AddWrap></Field>}
          </div>
        </div>
        {!id && !readOnly && <HoldNote party={K.party} partyId={h.party?.id} cls={K.cls} />}
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'bills', label: `รายการบิลที่${rp(K)}ชำระ`, badge: chosen.length || undefined }, { key: 'pay', label: 'ชำระโดยอื่น ๆ (เช็ค/โอน)', badge: pays.length || undefined },
          ...(K.cls === 'PS' ? [{ key: 'wht', label: 'ภาษีหัก ณ ที่จ่าย', badge: whts.length || undefined }] : []), ...(isRe ? [{ key: 'fee', label: 'หักโดยแพลตฟอร์ม (GP/ค่าธรรมเนียม)', badge: charges.length || undefined }, { key: 'deposit', label: depUsable && !Object.keys(deps).length ? `หักเงินมัดจำ (มี ${depUsable} ใบ)` : 'หักเงินมัดจำ', badge: Object.keys(deps).length || undefined }] : []), ...(id ? [{ key: 'vat', label: vatTabLabel(K.cls) }] : []), { key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }, fileTab]} />
        {tab === 'bills' && <div className="table-wrap lines">
          {!h.party ? <p className="empty">เลือก{partyWord(K)}ก่อน แล้วเลือกบิลที่จะ{rp(K)}ชำระ (F5)</p> : <>
          {lateChosen.length > 0 && <p className="notebox bad" role="alert">⚠ บิล {lateNos} ลงวันที่หลังวันที่{rp(K)}เงิน ({fmtDate(payDay)}) — {rp(K)}ชำระก่อนวันที่บิลไม่ได้ (วันเดียวกันได้) · เปลี่ยนวันที่เอกสาร/วันที่{rp(K)}เงิน หรือเอาบิลออก (✕)</p>}
          <table className="grid">
            <thead><tr><th style={{ width: 150 }}>เลขที่</th><th style={{ width: 80 }}>ชนิด</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 110 }}>ครบกำหนด</th><th style={{ width: 120 }}>{K.module === 'AR' ? 'ใบวางบิล#' : 'ใบรับวางบิล#'}</th>{K.module === 'AP' && <th>เลขที่บิลผู้จำหน่าย</th>}
              <th className="r" style={{ width: 130 }}>จำนวนเงิน</th><th className="r" style={{ width: 130 }}>ยอดคงค้าง</th><th className="r" style={{ width: 150 }}>ยอดชำระ</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {chosen.map((o) => (
                <tr key={o.header_id} className="picked">
                  <td><DocLink id={o.header_id} no={o.doc_no} cls={o.doc_class} opening={o.is_opening} keep={dirty} /><LineNoteButton note={notes[o.header_id]?.line_note} print={notes[o.header_id]?.line_note_print} disabled={ro} label={o.doc_no} onChange={(v) => { setNotes((m) => ({ ...m, [o.header_id]: v })); setDirty(true); }} />
                    <LineNotePreview note={notes[o.header_id]?.line_note} print={notes[o.header_id]?.line_note_print} /></td><td>{o.doc_class === K.neg ? <Pill tone="c">{CLASS_TH[o.doc_class]}</Pill> : CLASS_TH[o.doc_class]}{o.vat_basis === '2' && <span className="muted small"> ภาษีเกณฑ์เงินสด</span>}</td>
                  <td><DateText v={o.doc_date} />{isLate(o) && <span className="bad small" title={`ลงวันที่หลังวันที่${rp(K)}เงิน`}> ⚠</span>}</td><td><DateText v={o.due_date} /></td><td><DocLink id={o.bill_id} no={o.bill_no} cls={K.module === 'AR' ? 'BS' : 'BR'} keep={dirty} /></td>{K.module === 'AP' && <td className="mono">{o.ref_no}</td>}
                  <td className="r"><Money v={o.doc_class === K.neg ? d(o.amount).neg().toFixed(2) : o.amount} /></td><td className="r"><Money v={o.doc_class === K.neg ? d(o.outstanding).neg().toFixed(2) : o.outstanding} /></td>
                  <td><MoneyInput value={pick[o.header_id]} disabled={ro} onChange={(v) => { setPick((m) => ({ ...m, [o.header_id]: v })); setDirty(true); }} aria-label={`ยอดชำระ ${o.doc_no}`} /></td>
                  <td>{!ro && <button type="button" className="icon-btn" tabIndex={-1} title="เอาบิลนี้ออก" onClick={() => toggle(o, false)}>✕</button>}</td>
                </tr>
              ))}
              {!chosen.length && <tr><td colSpan={10} className="empty">{open.data && !rows.length ? `ไม่มีบิลค้างชำระของ${partyWord(K)}รายนี้` : `ยังไม่ได้เลือกบิล — กด F5 หรือปุ่ม "เลือกบิลค้างชำระ" (มีบิลค้าง ${rows.length} ใบ)`}</td></tr>}
            </tbody>
            <tfoot><tr><td colSpan={K.module === 'AP' ? 6 : 5}>{!ro && <button type="button" disabled={!rows.length} onClick={() => setPicking(true)}>+ เลือกบิลค้างชำระ <kbd>F5</kbd></button>} <span className="muted small">บิลค้าง {rows.length} ใบ</span></td>
              <td colSpan={2} className="r">{chosenNote}</td><td className="r"><b><Money v={t.billed} /></b></td><td /></tr></tfoot>
          </table></>}
        </div>}
        {picking && !ro && h.party && rows.length > 0 && <PickBillsDialog K={K} rows={rows} pick={pick} payDay={payDay} onClose={() => setPicking(false)}
          onOk={(sel) => { setPick(sel); setDirty(true); setPicking(false); setTab('bills');
 }} />}
        {tab === 'pay' && <PaymentsTable pays={pays} setPays={setPays} direction={K.direction} partyId={h.party?.id ?? null} readOnly={ro} payDate={h.payment_date} rest={!h.cash ? t.cash : ''} onDirty={() => setDirty(true)} />}
        {tab === 'wht' && K.cls === 'PS' && <WhtTable whts={whts} setWhts={setWhts} readOnly={ro} base={baseOfChosen} defaults={whtDef} canAdd={chosen.length > 0} dirty={dirty} onDirty={() => setDirty(true)} />}
        {tab === 'deposit' && isRe && <>
          <p className="hint">ลูกค้าจ่ายด้วยเงินมัดจำที่รับไว้ (เช่น เงินประกันตอนย้ายออก) — ติ๊กใบมัดจำแล้วป้อนยอดที่หัก (ไม่เกินคงเหลือ) · ยอดชำระจริง = เงินสด + ชำระโดยอื่น + มัดจำที่หัก · ภาษีเกณฑ์เงินสดของบิลถึงกำหนดเหมือนรับเงิน · มัดจำที่มี VAT หักในบิลขายเท่านั้น</p>
          <DepositPickTable partyId={h.party?.id} ownId={id} picks={deps} setPicks={setDeps} readOnly={ro} verb="หัก" keep={dirty} onDirty={() => setDirty(true)}
            defaultOf={(o) => { const left = d(t.due).minus(d(t.other)).minus(d(depTotal)); const v = left.gt(0) ? Decimal.min(left, d(o.outstanding)) : d(o.outstanding); return v.toFixed(2).replace(/\.00$/, ''); }} />
        </>}
        {tab === 'fee' && isRe && <ChargesTable head={chHead} setHead={setChHead} lines={charges} setLines={setCharges} readOnly={ro} onDirty={() => setDirty(true)} />}
        {tab === 'vat' && id && <DocVatTab headerId={id} cls={K.cls} vatBasis="2" />}
        {tab === 'vat' && id && isRe && charges.some((c) => c.vat_type === '1') && <><h3 className="section-title">ภาษีซื้อจากรายการที่แพลตฟอร์มหัก</h3><DocVatTab headerId={id} cls="OE" /></>}
        {tab === 'gl' && <PostingTab id={id} path={K.path} editing={!ro} bodyOf={bodyOf} />}
        {tab === 'files' && <AttachmentsTab kind="doc" id={id} />}
        {/* ส่วนท้าย 3 คอลัมน์: หมายเหตุ | รายการปรับยอด | ยอดรับ/จ่าย — ไม่ยาวลงล่าง (เจ้าของ 09/12/2569) */}
        <div className="trade-foot settle-foot">
          <Field label="หมายเหตุ"><textarea data-enterend="" title="Enter = ช่องถัดไป · Shift+Enter = ขึ้นบรรทัดใหม่" rows={2} value={h.remark} maxLength={2000} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
          <table className="totals-table"><tbody>
            <tr><td>{K.direction === 'R' ? 'ดอกเบี้ยรับ (รับเกิน)' : 'ดอกเบี้ยจ่าย (จ่ายล่าช้า)'}</td><td><MoneyInput value={h.interest} disabled={ro} onChange={(v) => set({ interest: v })} aria-label="ดอกเบี้ย" /></td></tr>
            <tr><td>{K.direction === 'R' ? 'หัก ส่วนลดเงินสด' : 'หัก ส่วนลดเงินสดรับ'}</td><td><MoneyInput value={h.discount} disabled={ro} onChange={(v) => set({ discount: v })} aria-label="ส่วนลดเงินสด" /></td></tr>
            <tr><td>หัก {K.direction === 'R' ? 'ภาษีถูกหัก ณ ที่จ่าย' : <a href="#wht" onClick={(e) => { e.preventDefault(); setTab('wht'); }}>ภาษีหัก ณ ที่จ่าย</a>}</td>
              <td>{K.cls === 'PS' && whts.length ? <span className="r num" style={{ display: 'block' }}>{fmt(whtTotal.toFixed(2))}</span> : <MoneyInput value={h.wht} disabled={ro} onChange={(v) => set({ wht: v })} aria-label="ภาษีหัก ณ ที่จ่าย" />}</td></tr>
            {isRe && id && <tr><td colSpan={2} className="r"><WhtCert docId={id} wht={String(cur.data?.wht_amount ?? '')} certNo={cur.data?.wht_cert_no as string | null} certDate={cur.data?.wht_cert_date as string | null} cancelled={cur.data?.doc_status === 'C'} onSaved={() => cur.refetch()} /></td></tr>}
            {isRe && (charges.length > 0 || !ro) && <tr><td>หัก <a href="#fee" onClick={(e) => { e.preventDefault(); setTab('fee'); }}>รายการที่แพลตฟอร์มหัก (GP/ค่าธรรมเนียม)</a></td><td className="r num">{fmt(feeTotal)}</td></tr>}
            <tr><td title="กำไรป้อนยอดบวก ขาดทุนป้อนยอดติดลบ — ลงบัญชีกำไร(ขาดทุน)จากอัตราแลกเปลี่ยน (เริ่มระบบ › บัญชีเพื่อลงรายวัน)">กำไร(ขาดทุน)อัตราแลกเปลี่ยน</td><td><MoneyInput value={h.fx} disabled={ro} onChange={(v) => set({ fx: v })} aria-label="ผลต่างอัตราแลกเปลี่ยน" /></td></tr>
          </tbody></table>
          <table className="totals-table"><tbody>
            <tr><td>ยอดชำระตามใบกำกับ</td><td className="r"><Money v={t.billed} /></td></tr>
            <tr className="grand"><td>ยอดที่ต้อง{rp(K)}</td><td className="r"><Money v={t.due} /></td></tr>
            <tr><td>ชำระโดยอื่น ๆ (เช็ค/โอน)</td><td className="r"><Money v={t.other} /></td></tr>
            {isRe && (d(depTotal).gt(0) || depUsable > 0) && <tr><td><a href="#deposit" onClick={(e) => { e.preventDefault(); setTab('deposit'); }}>หักเงินมัดจำ</a></td><td className="r"><Money v={depTotal} /></td></tr>}
            <tr><td>เงินสด</td><td><MoneyInput value={h.cash} disabled={ro} placeholder={fmt(t.cash)} onChange={(v) => { cashTyped.current = true; set({ cash: v }); }} aria-label="เงินสด" /></td></tr>
            <tr><td>ยอดชำระจริง</td><td className="r"><b><Money v={t.paid} /></b></td></tr>
            {!t.ok && chosen.length > 0 && <tr><td colSpan={2} className="bad small">{d(t.cash).lt(0) ? `ชำระโดยวิธีอื่นมากกว่ายอดที่ต้อง${rp(K)} ${fmt(d(t.cash).neg().toFixed(2))}` : `ยอดชำระตามใบกำกับไม่เท่ากับยอดชำระจริง ต่าง ${fmt(t.diff)} — ล้างช่องเงินสดให้คำนวณเอง หรือปรับส่วนลด/ดอกเบี้ย`}</td></tr>}
          </tbody></table>
        </div>
      </div>}
      {vatCheck && <VatCheckAfterSave headerId={vatCheck} cls={K.cls} onDone={() => setVatCheck(null)} />}
      <KeyHints keys={[['Enter', 'ช่องถัดไป (ช่องสุดท้าย = ถามบันทึก)'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหารหัส'], ['F5', 'บิลค้าง'], ['F7', 'ชำระโดยอื่น'], ...(isRe ? [['F6', 'หักเงินมัดจำ'] as [string, string], ['F8', 'หักโดยแพลตฟอร์ม'] as [string, string]] : []), ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Esc', 'กลับรายการ']]} />
      {askCancel && <Confirm danger title="ยกเลิกเอกสาร" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? เอกสารและใบสำคัญจะเป็นสถานะยกเลิก (ไม่ลบ) · บิลที่ตัดกลับเป็นค้างชำระ · เช็คออกจากทะเบียน{K.cls === 'PS' ? ' · ภาษีหัก ณ ที่จ่ายยกเลิก' : ''}</>} okText="ยกเลิกเอกสาร" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}

/**
 * ใบปรับปรุงการย้ายข้อมูลจาก Express (MIG-ADJ-AR / MIG-ADJ-AP — HANDOFF 223): ตัวย้ายข้อมูลสร้าง 1 ใบต่อระบบ ให้ยอดรับ/จ่ายชำระของแต่ละบิลเท่ากับใน Express
 * (Express ตั้งยอดชำระไว้แต่ไม่มีรายการตัดชำระ) — ตัดบิลหลายลูกค้า/ผู้จำหน่ายในใบเดียว จึงไม่มีคู่ค้าที่หัว → แสดงแบบดูอย่างเดียว ทุกบิลที่ตัดพร้อมคู่ค้า
 */
function MigrationAdjust({ K, id, data, onBack, err, cancel }: { K: SettleKind; id: string; data: Detail; onBack: () => void; err: unknown;
  /** ยกเลิกเอกสาร (Alt+C — ตัวจัดการของหน้าเอกสาร) · ลบ (Alt+D) ผ่าน DocActions (HANDOFF 224) */
  cancel: { allowed: boolean; why?: string; ask: boolean; setAsk: (v: boolean) => void; reason: string; setReason: (v: string) => void; run: () => Promise<void> } }) {
  const rows = data.settlements;
  const deps = data.deposits ?? [];
  const total = rows.reduce((t, s) => t.plus(d(s.amount).times(s.doc_class === K.neg ? -1 : 1)), d(0)).toFixed(2);
  const cancelled = data.doc_status === 'C';
  return (
    <div className={cx('page', cancelled && 'doc-cancelled')} data-tone="finance">
      <div className="doc-title"><p className="eyebrow">การเงิน › {K.label}</p><h1>{data.doc_no}</h1><CancelStamp show={cancelled} reason={(data as { cancel_reason?: string | null }).cancel_reason} />
        <span className="doc-state">{cancelled ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปรับปรุงการย้ายข้อมูล — ดูอย่างเดียว</Pill>}</span></div>
      <div className="toolbar">
        <button disabled={cancelled || !cancel.allowed} title={cancel.why ?? 'ยกเลิกใบนี้ — ยอดที่ตัดกลับเป็นค้างชำระของบิลเหล่านั้น (Alt+C)'} onClick={() => cancel.setAsk(true)}>ยกเลิกเอกสาร <kbd>Alt+C</kbd></button>
        <DocActions kind="doc" id={id} menu={K.menu} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route, docNo: data.doc_no }} />
        <button onClick={onBack}>รายการ <kbd>Esc</kbd></button>
      </div>
      <ErrorBox error={err} />
      <p className="notebox" role="note">ใบนี้ระบบสร้างให้อัตโนมัติตอนย้ายข้อมูลจากระบบเดิม — ในระบบเดิมบิลเหล่านี้มียอดชำระแล้วแต่ไม่มีเอกสารตัดชำระ (เช่น ชำระนอกระบบ หรือปรับยอดในระบบเดิม) ใบนี้จึงตัดชำระให้ยอดค้างของแต่ละบิลเท่ากับในระบบเดิม ณ วันย้ายระบบ · ไม่มีใบสำคัญ ไม่มีรายการภาษี · แก้ไขไม่ได้ (คลิกเลขที่บิลเพื่อเปิดบิล)</p>
      {!cancelled && <p className="hint">ถ้ายอดในใบนี้ไม่ถูกต้อง (เช่น บิลไม่มีอยู่จริง) — ยกเลิกเอกสาร (Alt+C) หรือลบ (Alt+D) ได้ทั้งใบ: ยอดที่ใบนี้ตัดจะกลับเป็นยอดค้างชำระของบิลเหล่านั้น{deps.length ? ' และยอดเงินมัดจำคงเหลือกลับเป็นยอดก่อนปรับ' : ''} · หลังยกเลิกแล้วจึงยกเลิก/ลบบิลที่ไม่มีอยู่จริงได้</p>}
      {cancel.ask && <Confirm danger title="ยกเลิกเอกสาร" okText="ยกเลิกเอกสาร" onClose={() => cancel.setAsk(false)} onOk={cancel.run}
        text={<>ยกเลิก <b>{data.doc_no}</b>? (เปลี่ยนสถานะ ไม่ลบ) · ยอดที่ใบนี้ตัด {rows.length} บิล รวม <b>{fmt(total)}</b> กลับเป็นยอดค้างชำระของบิลเหล่านั้น{deps.length ? ` · ยอดเงินมัดจำคงเหลือ ${deps.length} ใบกลับเป็นยอดก่อนปรับ` : ''}</>}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={cancel.reason} onChange={cancel.setReason} /></Field>
      </Confirm>}
      {!!data.remark && <p className="muted small">{String(data.remark)}</p>}
      <div className="table-wrap lines">
        <table className="grid">
          <thead><tr><th style={{ width: 100 }}>รหัส</th><th>{partyWord(K)}</th><th style={{ width: 150 }}>เลขที่บิล</th><th style={{ width: 110 }}>วันที่</th><th className="r" style={{ width: 130 }}>จำนวนเงินบิล</th><th className="r" style={{ width: 130 }}>ยอดที่ตัด</th><th className="r" style={{ width: 130 }}>คงค้างตอนนี้</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const sign = (v: string | undefined) => (s.doc_class === K.neg ? d(v ?? 0).neg().toFixed(2) : v);
              return (
                <tr key={s.invoice_header_id}><td className="mono">{s.party_code}</td><td>{s.party_name}</td>
                  <td><DocLink id={s.invoice_header_id} no={s.doc_no} cls={s.doc_class} opening={s.is_opening} />{s.is_opening && <span className="muted small"> ยอดยกมา</span>}{s.doc_class === K.neg && <span className="muted small"> {CLASS_TH[s.doc_class]}</span>}</td>
                  <td><DateText v={s.doc_date} /></td><td className="r"><Money v={sign(s.invoice_amount)} /></td><td className="r"><Money v={sign(s.amount)} /></td><td className="r"><Money v={sign(s.outstanding)} blankZero /></td></tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="empty">ไม่มีบิลที่ตัดชำระ</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={5} className="r">รวม {rows.length} ใบ</td><td className="r"><b><Money v={total} /></b></td><td /></tr></tfoot>
        </table>
      </div>
      {deps.length > 0 && <>
        <h3 className="section-title">ปรับยอดเงินมัดจำคงเหลือ</h3>
        <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th>{partyWord(K)}</th><th style={{ width: 150 }}>เลขที่ใบมัดจำ</th><th style={{ width: 110 }}>วันที่</th><th className="r" style={{ width: 130 }}>ยอดที่ปรับ</th></tr></thead>
            <tbody>{deps.map((x) => <tr key={x.header_id}><td>{x.party_name}</td><td><DocLink id={x.header_id} no={x.doc_no} cls={x.doc_class} /></td><td><DateText v={x.doc_date} /></td><td className="r"><Money v={x.amount} /></td></tr>)}</tbody>
          </table>
        </div>
      </>}
      <KeyHints keys={[['คลิกเลขที่บิล', 'เปิดบิล'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Alt+D', 'ลบ'], ['Esc', 'กลับรายการ']]} />
    </div>
  );
}

/**
 * หน้าต่างเลือกบิลค้างชำระ (ข้อกำหนดเจ้าของ 31/10/2569): ติ๊กบิล + ยอดที่จะชำระ แล้วกด ตกลง/F5 — บิลที่เลือกจึงไปอยู่ในรายการของเอกสาร
 * บิลที่ลงวันที่หลังวันที่รับ/จ่ายเงินมีเครื่องหมายเตือน (เลือกได้)
 */
function PickBillsDialog({ K, rows, pick, payDay, onClose, onOk }: { K: SettleKind; rows: Open[]; pick: Record<string, string>; payDay: string; onClose: () => void; onOk: (sel: Record<string, string>) => void }) {
  const [sel, setSel] = useState<Record<string, string>>(pick);
  const [q, setQ] = useState('');
  const ok = () => onOk(sel);
  useHotkeys({ F5: ok, F9: ok, 'Ctrl+S': ok });
  const shown = q.trim() ? rows.filter((o) => [o.doc_no, o.bill_no, o.ref_no].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase()))) : rows;
  const on = (o: Open) => sel[o.header_id] !== undefined;
  const lateOf = (o: Open) => !!payDay && String(o.doc_date).slice(0, 10) > payDay;
  const flip = (o: Open, v: boolean) => { if (v && lateOf(o)) return; setSel((m) => { const n = { ...m }; if (v) n[o.header_id] = num(o.outstanding); else delete n[o.header_id]; return n; }); };
  const signed = (o: Open, v: string) => (o.doc_class === K.neg ? d(v || 0).neg() : d(v || 0));
  const picked = rows.filter(on);
  const total = picked.reduce((s, o) => s.plus(signed(o, sel[o.header_id]!)), d(0));
  const allOn = shown.some((o) => !lateOf(o)) && shown.filter((o) => !lateOf(o)).every(on);
  return (
    <Modal title={`เลือกบิลค้าง${K.direction === 'R' ? 'รับ' : 'จ่าย'}ชำระ`} size="wide" onClose={onClose}
      footer={<><span className="muted" style={{ marginRight: 'auto' }}>เลือก {picked.length} ใบ · ยอดชำระ <b>{fmt(total.toFixed(2))}</b></span><button onClick={onClose}>ยกเลิก <kbd>Esc</kbd></button><button className="primary" onClick={ok}>ตกลง <kbd>F5</kbd></button></>}>
      <div className="toolbar" style={{ marginBottom: 8 }}><input type="search" value={q} placeholder="ค้นเลขที่บิล / ใบวางบิล" onChange={(e) => setQ(e.target.value)} aria-label="ค้นบิลค้าง" style={{ maxWidth: 280 }} />
        <span className="hint">ติ๊กบิลที่จะชำระ (ค่าเริ่มต้น = ยอดคงค้างเต็ม แก้ยอดได้) แล้วกด ตกลง/F5 · ⚠ = บิลลงวันที่หลังวันที่{K.direction === 'R' ? 'รับ' : 'จ่าย'}เงิน เลือกไม่ได้ — เปลี่ยนวันที่ที่หัวเอกสารก่อน</span></div>
      <div className="table-wrap lines">
        <table className="grid">
          <thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={allOn} onChange={(e) => setSel((m) => { const n = { ...m }; for (const o of shown) { if (e.target.checked) { if (!lateOf(o)) n[o.header_id] ??= num(o.outstanding); } else delete n[o.header_id]; } return n; })} aria-label="เลือกทั้งหมด" /></th>
            <th style={{ width: 130 }}>เลขที่</th><th style={{ width: 80 }}>ชนิด</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 110 }}>ครบกำหนด</th><th style={{ width: 110 }}>{K.module === 'AR' ? 'ใบวางบิล#' : 'ใบรับวางบิล#'}</th>{K.module === 'AP' && <th>เลขที่บิลผู้จำหน่าย</th>}
            <th className="r" style={{ width: 120 }}>ยอดคงค้าง</th><th className="r" style={{ width: 140 }}>ยอดชำระ</th></tr></thead>
          <tbody>
            {shown.map((o) => {
              const late = lateOf(o);
              return (
                <tr key={o.header_id} className={cx(late ? 'row-late' : 'row-open', on(o) && 'picked')} title={late ? `ลงวันที่หลังวันที่${K.direction === 'R' ? 'รับ' : 'จ่าย'}เงิน — ${K.direction === 'R' ? 'รับ' : 'จ่าย'}ชำระก่อนวันที่บิลไม่ได้` : undefined} onClick={(e) => { if (!(e.target as HTMLElement).matches('input')) flip(o, !on(o)); }}>
                  <td className="c"><input type="checkbox" checked={on(o)} disabled={late && !on(o)} onChange={(e) => flip(o, e.target.checked)} aria-label={`เลือก ${o.doc_no}`} /></td>
                  <td className="mono">{o.doc_no}</td><td>{o.doc_class === K.neg ? <Pill tone="c">{CLASS_TH[o.doc_class]}</Pill> : CLASS_TH[o.doc_class]}</td>
                  <td><DateText v={o.doc_date} />{late && <span className="bad small"> ⚠ หลังวันที่{K.direction === 'R' ? 'รับ' : 'จ่าย'}เงิน</span>}</td><td><DateText v={o.due_date} /></td>
                  <td className="mono">{o.bill_no}</td>{K.module === 'AP' && <td className="mono">{o.ref_no}</td>}
                  <td className="r"><Money v={o.doc_class === K.neg ? d(o.outstanding).neg().toFixed(2) : o.outstanding} /></td>
                  <td>{on(o) && <MoneyInput value={sel[o.header_id]!} onChange={(v) => setSel((m) => ({ ...m, [o.header_id]: v }))} aria-label={`ยอดชำระ ${o.doc_no}`} />}</td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={9} className="empty">ไม่พบบิลค้างตามคำค้น</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
