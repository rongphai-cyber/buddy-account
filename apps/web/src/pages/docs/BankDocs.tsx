import { useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BANK_KINDS, d, docPath, todayIso, type BankKind, docHeadCols } from '@buddy/core';
import { DocLink } from '../../components/DocLink';
import { api } from '../../api';
import { WhtCert } from './WhtCert';
import { useCan, useSession } from '../../session';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { useDocEdit } from '../../components/DocEdit';
import { useDocNo } from '../../components/DocNo';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { PostingTab } from './PostingTab';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { AiBillButton, type AiBillResult } from '../../components/AiBill';
import { useWorkRangeState } from '../../workRange';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { ListExportButton, typeOpts } from '../../components/ListExport';
import { ExcelButton } from '../../components/ExcelExport';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

/** การเคลื่อนไหวบัญชีเงินฝาก (คู่มือบทที่ 13 S-BK-02/03 + รายได้/ค่าใช้จ่ายธนาคาร) — ลงบัญชีทันทีเมื่อบันทึก */
const MENU = 'FI.BK.TX';
const kindOf = (cls: string) => BANK_KINDS.find((k) => k.cls === cls)!;
const LEAD: Record<BankKind['cls'], string> = {
  BD: 'นำเงินสดฝากเข้าบัญชีเงินฝาก — Dr เงินฝาก / Cr เงินสด (บัญชีตามประเภทเอกสาร)',
  BW: 'ถอนเงินสดจากบัญชีเงินฝาก — Dr เงินสด / Cr เงินฝาก',
  BT: 'โอนเงินระหว่างบัญชีเงินฝาก 2 บัญชี (ค่าธรรมเนียมหักจากบัญชีต้นทาง) — Dr ปลายทาง + Dr ค่าธรรมเนียม / Cr ต้นทาง',
  BU: 'ดอกเบี้ยรับ/รายได้ที่ธนาคารนำเข้าบัญชี (ธนาคารหักภาษี ณ ที่จ่ายได้) — Dr เงินฝาก + Dr ภาษีถูกหัก / Cr รายได้ธนาคาร',
  BV: 'ค่าธรรมเนียม/ดอกเบี้ยจ่ายที่ธนาคารหักจากบัญชี — Dr ค่าใช้จ่ายธนาคาร / Cr เงินฝาก',
};
interface BankAcc { id: string; code: string; name: string; status: string; gl_account_id: string | null; account_number: string | null }
const useBanks = () => useQuery({ queryKey: ['bank-accounts'], queryFn: () => api.get<BankAcc[]>('/api/v1/bank-accounts') });
function BankSelect({ value, onChange, disabled, label, exclude }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string; exclude?: string }) {
  const banks = useBanks();
  return <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={label}><option value="">—</option>
    {banks.data?.filter((b) => (b.status === 'A' || b.id === value) && b.id !== exclude).map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}{b.account_number ? ` (${b.account_number})` : ''}</option>)}</select>;
}

interface Row { id: string; doc_no: string; doc_date: string; remark: string | null; amount: string; wht_amount: string; net_amount: string; doc_status: string; bank_code: string; bank_name: string; to_bank_code: string | null; voucher_no: string | null; journal_id: string | null }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: Row) { return r.doc_status === 'C' ? 'ยกเลิก' : 'ลงบัญชีแล้ว'; }
export function BankDocListPage({ cls }: { cls: BankKind['cls'] }) {
  const K = kindOf(cls);
  const nav = useNavigate();
  const can = useCan(MENU);
  const [q, setQ] = useState('');
  const [bank, setBank] = useState('');
  const bankList = useBanks();
  const tt = useTypeTabs(cls);
  const st = useListSort<Row>(`list:${K.path}`, [
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'bank_code', type: 'docno' }, { key: 'remark', type: 'text' }, { key: 'amount', type: 'money' }, { key: 'voucher_no', type: 'docno' },
    { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<Row>[]);
  const list = useQuery({ queryKey: [K.path, q, bank, tt.tab, st.params], queryFn: () => api.get<{ rows: Row[] }>(`/api/v1/${K.path}`, { type_id: tt.tab || undefined, q, ...(bank ? { bank_account_id: bank } : {}), ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${K.route}/new`)) : undefined }, [tt.tab, K.route]);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="finance">
      <PageHead eyebrow="ธนาคาร" title={K.label} lead={LEAD[cls]} actions={<><ListExportButton api={`/api/v1/${K.path}`} title={K.label} q={q} range={{}} types={typeOpts(tt)} params={st.params}
          selects={[{ param: 'bank_account_id', label: 'บัญชีเงินฝาก', value: bank, options: [['', 'ทุกบัญชี'], ...(bankList.data ?? []).map((b): [string, string] => [b.id, `${b.code} ${b.name}`])] }]}
          cols={docHeadCols(null, [{ key: 'bank_code', label: 'บัญชีเงินฝาก', optional: true }, { key: 'to_bank_code', label: 'โอนเข้าบัญชี', optional: true }, { key: 'amount', label: 'จำนวนเงิน', type: 'money' }, { key: 'voucher_no', label: 'ใบสำคัญ', optional: true }])} />
          {can('add') && <button className={cx('primary', tt.color && 'book-btn')} style={bookStyle(tt.color)} onClick={() => nav(tt.newUrl(`${K.route}/new`))}>+ เพิ่มรายการ {tt.cur ? `${tt.cur.code} ` : ''}<kbd>Ins</kbd></button>}</>} />
      <Tabs active={cls} onChange={(c) => nav(kindOf(c).route)} tabs={BANK_KINDS.map((k) => ({ key: k.cls, label: k.label.replace(/ \(.*\)$/, '') }))} />
      {tt.tabs()}
      <div className="toolbar">
        <input type="search" autoFocus placeholder="ค้นหาเลขที่ หรือหมายเหตุ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
        <label>บัญชีเงินฝาก <BankSelect value={bank} onChange={setBank} label="บัญชีเงินฝาก" /></label>
        <button onClick={() => nav('/fi/bank/book')}>สมุดเงินฝาก</button>
      </div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 140 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('bank_code', cls === 'BT' ? 'โอนจาก → เข้า' : 'บัญชีเงินฝาก', { style: { width: 220 } })}{st.th('remark', 'หมายเหตุ')}{st.th('amount', 'จำนวนเงิน', { className: 'r', style: { width: 140 } })}{st.th('voucher_no', 'ใบสำคัญ', { style: { width: 130 } })}{st.th('doc_status', 'สถานะ', { style: { width: 90 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${K.route}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${K.route}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td>{r.bank_code} {cls === 'BT' ? `→ ${r.to_bank_code}` : r.bank_name}</td><td>{r.remark}</td>
                <td className="r"><Money v={r.amount} /></td><td><DocLink id={r.journal_id} no={r.voucher_no} cls="GL" /></td><td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ลงบัญชีแล้ว</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(7) + (showBr ? 1 : 0)} className="empty">ยังไม่มีรายการ — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
        </table>
      </div>
      <KeyHints keys={[['Ins', 'เพิ่มรายการ'], ['คลิก/Enter', 'เปิดรายการ']]} />
    </div>
  );
}

type Head = { doc_type_id: string; doc_date: string; department_id: string; remark: string; bank_account_id: string; to_bank_account_id: string; amount: string; fee: string; wht: string };
export function BankDocFormPage({ cls }: { cls: BankKind['cls'] }) {
  const K = kindOf(cls);
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(MENU);
  const denyWhy = useDenyText(MENU);
  const { me } = useSession();
  const defs = useQuery({ queryKey: ['trade-defaults', cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string; department_id: string | null }> }>(`/api/v1/trade-defaults/${cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const cur = useQuery({ enabled: !!id, queryKey: [K.path, 'one', id], staleTime: 0, queryFn: () => api.get<Record<string, string | null> & { editable: boolean }>(`/api/v1/${K.path}/${id}`) });
  const br = useDocBranch(id, cur.data?.branch_id);
  const [h, setH] = useState<Head | null>(null);
  const [tab, setTab] = useState('main');
  const fileTab = useAttachTab('doc', id);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  if (!h && !id && defs.data) {
    const t = initialType(defs.data.types);
    setH({ doc_type_id: t?.id ?? '', doc_date: me?.work_date ?? todayIso(), department_id: t?.department_id ?? '', remark: '', bank_account_id: '', to_bank_account_id: '', amount: '', fee: '', wht: '' });
  }
  if (!h && id && cur.data) {
    const c = cur.data;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), department_id: c.department_id ?? '', remark: c.remark ?? '', bank_account_id: c.bank_account_id ?? '', to_bank_account_id: c.to_bank_account_id ?? '',
      amount: d(c.amount ?? 0).toFixed(2), fee: d(c.fee ?? 0).isZero() ? '' : d(c.fee!).toFixed(2), wht: d(c.wht_amount ?? 0).isZero() ? '' : d(c.wht_amount!).toFixed(2) });
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); } , reset: clearForm });
  const ro = roBase || ed.locked;
  const cancelled = cur.data?.doc_status === 'C';
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  /** สลิปธนาคาร/ใบแจ้งดอกเบี้ย-ค่าธรรมเนียม → ร่าง (HANDOFF 171): วันที่ จำนวนเงิน (ยอดรวม/ผลรวมรายการ) หมายเหตุ · ภาษีที่ธนาคารหัก (รายได้ธนาคาร) — บัญชีเงินฝากเลือกเอง */
  const applyBill = (r: AiBillResult) => {
    const b = r.bill, sum = b.lines.reduce((t, l) => t.plus(d(l.amount || 0)), d(0));
    const amt = b.total ? d(b.total).plus(K.cls === 'BU' && b.wht ? d(b.wht.amount) : 0) : sum;
    set({ ...(b.doc_date ? { doc_date: b.doc_date } : {}), ...(amt.gt(0) ? { amount: amt.toFixed(2) } : {}), remark: [b.lines[0]?.description, b.doc_no].filter(Boolean).join(' ').slice(0, 200), ...(K.cls === 'BU' && b.wht ? { wht: b.wht.amount } : {}) });
    toast(`เติมจากเอกสารแล้ว${h?.bank_account_id ? '' : ' — เลือกบัญชีเงินฝาก'} · ตรวจยอดกับสลิปก่อนบันทึก`);
  };
  const total = h ? (cls === 'BT' ? d(h.amount || 0).plus(d(h.fee || 0)) : cls === 'BU' ? d(h.amount || 0).minus(d(h.wht || 0)) : d(h.amount || 0)) : d(0);
  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => { const t = defs.data?.types.find((x) => x.id === v); set({ doc_type_id: v, ...(t?.department_id ? { department_id: t.department_id } : {}) }); };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const dn = useDocNo(tCur, id ? cur.data?.doc_no : undefined, { disabled: ro, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, department_id: h.department_id || null, remark: h.remark || null, bank_account_id: h.bank_account_id || undefined,
        to_bank_account_id: cls === 'BT' ? h.to_bank_account_id || null : null, amount: h.amount || '0', fee: cls === 'BT' ? h.fee || '0' : undefined, wht: cls === 'BU' ? h.wht || '0' : undefined };
  };
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body }; };
  const save = async (andNew = false) => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || ro) return;
    setErr(null); setBusy(true);
    const body = bodyOf()!;
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string }>(`/api/v1/${K.path}/${id}`, body) : await api.post<{ id: string; doc_no: string }>(`/api/v1/${K.path}`, body);
      toast(`บันทึก ${r.doc_no} แล้ว`); setDirty(false); if (id) ed.lock(); await qc.invalidateQueries({ queryKey: [K.path] }); qc.invalidateQueries({ queryKey: ['doc-journal'] }); qc.invalidateQueries({ queryKey: ['bank-book'] });
      if (andNew) { clearForm(); ed.go(`${K.route}/new`); }
      // ใบใหม่: ไปที่ใบที่บันทึก — ล้างฟอร์มแล้วโหลดจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
      else { await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.path}/${id}/cancel`, { reason }); toast('ยกเลิกรายการแล้ว (ใบสำคัญยกเลิกด้วย)'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.path] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), 'Alt+C': id && can('cancel') && !cancelled ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(K.route) }, [], { inFields: ['Escape'] });
  const bankLabel = cls === 'BT' ? 'โอนจากบัญชี' : cls === 'BD' || cls === 'BU' ? 'เข้าบัญชีเงินฝาก' : 'จากบัญชีเงินฝาก';
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone="finance" style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">ธนาคาร › {K.label}</p><h1>{id ? cur.data?.doc_no : 'รายการใหม่'}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">ลงบัญชีแล้ว</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}</span></div>
      <div className="toolbar">
        {/* + ใหม่: หน้าจอว่างเริ่มคีย์ใหม่ทุกครั้ง (ข้อกำหนดเจ้าของ 01/11/2569 — แถบเครื่องมือมาตรฐาน) */}
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่ <kbd>Ctrl+Enter</kbd></button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกรายการ <kbd>Alt+C</kbd></button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={MENU} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route }} />
        {!ro && h && <AiBillButton target={K.path} party="none" textLines onApply={applyBill} />}
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
        <ImportExcelButton cls={K.cls} menu={'FI.BK.TX'} label={K.label} />
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      <ErrorBox error={err ?? cur.error ?? defs.error} />
      {h && <>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'main', label: 'รายละเอียด' }, { key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }, fileTab]} />
        {tab === 'files' ? <AttachmentsTab kind="doc" id={id} /> : tab === 'gl' ? <PostingTab id={id} path={K.path} editing={!ro} bodyOf={bodyOf} /> : <div onKeyDown={(e) => navKey(e, ed.end)}>
          <div className="head-grid trade-head">
            <div className="col">
              <Field label={bankLabel} req><BankSelect value={h.bank_account_id} disabled={ro} label={bankLabel} onChange={(v) => set({ bank_account_id: v })} /></Field>
              {cls === 'BT' && <Field label="โอนเข้าบัญชี" req><BankSelect value={h.to_bank_account_id} disabled={ro} label="โอนเข้าบัญชี" exclude={h.bank_account_id} onChange={(v) => set({ to_bank_account_id: v })} /></Field>}
              <Field label={cls === 'BT' ? 'จำนวนเงินที่โอน' : cls === 'BU' ? 'ดอกเบี้ย/รายได้ (ก่อนหักภาษี)' : 'จำนวนเงิน'} req><MoneyInput value={h.amount} disabled={ro} onChange={(v) => set({ amount: v })} aria-label="จำนวนเงิน" /></Field>
              {cls === 'BT' && <Field label="ค่าธรรมเนียม" hint="ถ้าธนาคารหักค่าธรรมเนียมจากบัญชีต้นทาง"><MoneyInput value={h.fee} disabled={ro} onChange={(v) => set({ fee: v })} aria-label="ค่าธรรมเนียม" /></Field>}
              {cls === 'BU' && <Field label="ภาษีที่ธนาคารหัก ณ ที่จ่าย"><MoneyInput value={h.wht} disabled={ro} onChange={(v) => set({ wht: v })} aria-label="ภาษีหัก ณ ที่จ่าย" /></Field>}
              {cls === 'BU' && id && <div className="field wide"><WhtCert docId={id} wht={String(cur.data?.wht_amount ?? '')} certNo={cur.data?.wht_cert_no as string | null} certDate={cur.data?.wht_cert_date as string | null} cancelled={cur.data?.doc_status === 'C'} onSaved={() => cur.refetch()} /></div>}
              {(cls === 'BT' || cls === 'BU') && <Field label={cls === 'BT' ? 'รวมเงินที่โอนออกทั้งสิ้น' : 'เงินเข้าบัญชีสุทธิ'}><span className="num" style={{ display: 'block', textAlign: 'right' }}><b><Money v={total.toFixed(2)} /></b></span></Field>}
            </div>
            <div className="col">
              
              {dn.field}
              
              <Field label="วันที่" req><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
              <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={ro} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
              <Field label="หมายเหตุ"><input value={h.remark} maxLength={200} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
            </div>
          </div>
          {defs.data && !defs.data.types.length && <p className="bad">ยังไม่มีประเภทเอกสารของ{K.label} — เพิ่มที่ เริ่มระบบ › เลขที่เอกสาร</p>}
        </div>}
      </>}
      <KeyHints keys={[['Enter', 'ช่องถัดไป (ช่องสุดท้าย = ถามบันทึก)'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิก'], ['Esc', 'กลับรายการ']]} />
      {askCancel && <Confirm danger title="ยกเลิกรายการ" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? ใบสำคัญจะถูกยกเลิกด้วย (เปลี่ยนสถานะ ไม่ลบ)</>} okText="ยกเลิกรายการ" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}

/** สมุดเงินฝาก — รายการเคลื่อนไหวและยอดคงเหลือของบัญชีเงินฝาก (จากใบสำคัญ ตรงกับงบทดลอง) */
export function BankBookPage() {
  const nav = useNavigate();
  const { me } = useSession();
  const banks = useBanks();
  const today = me?.work_date ?? todayIso();
  const [bank, setBank] = useState('');
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (วันทำการ — HANDOFF 174)
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const cur = bank || banks.data?.find((b) => b.status === 'A' && b.gl_account_id)?.id || '';
  const book = useQuery({ enabled: !!cur, queryKey: ['bank-book', cur, from, to], queryFn: () => api.get<{ bank: { code: string; name: string; account_number: string | null }; account: { account_no: string; name_th: string }; opening: string; closing: string; debit: string; credit: string;
    rows: Array<{ journal_id: string; voucher_no: string; voucher_date: string; journal_description: string | null; description: string | null; debit: string; credit: string; balance: string; source_doc_no: string | null; source_header_id: string | null; source_doc_class: string | null; reference: string | null }> }>('/api/v1/bank-book', { bank_account_id: cur, from, to }) });
  const b = book.data;
  const open = (r: NonNullable<typeof b>['rows'][number]) => { const to2 = r.source_header_id ? docPath(r.source_doc_class, r.source_header_id) : null; nav(to2 ?? `/gl/journals/${r.journal_id}`); };
  return (
    <div className="page" data-tone="finance">
      <PageHead eyebrow="ธนาคาร" title="สมุดเงินฝาก" actions={<ExcelButton name="สมุดเงินฝาก" />} lead="ความเคลื่อนไหวของบัญชีเงินฝาก คำนวณสดจากใบสำคัญของเลขที่บัญชีที่ผูกไว้ (ตรงกับงบทดลองเสมอ) · คลิกรายการเพื่อเปิดเอกสาร" />
      <div className="toolbar">
        <label>บัญชีเงินฝาก <BankSelect value={cur} onChange={setBank} label="บัญชีเงินฝาก" /></label>
        <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label>
        <label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
        {b && <span className="muted small">เลขที่บัญชี {b.account.account_no} {b.account.name_th}{b.bank.account_number ? ` · สมุดบัญชี ${b.bank.account_number}` : ''}</span>}
      </div>
      <ErrorBox error={book.error ?? banks.error} />
      <div className="table-wrap tall">
        <table className="grid">
          <thead><tr><th style={{ width: 100 }}>วันที่</th><th style={{ width: 130 }}>ใบสำคัญ</th><th style={{ width: 130 }}>เอกสาร</th><th>รายการ</th><th className="r" style={{ width: 130 }}>ฝาก/เข้า</th><th className="r" style={{ width: 130 }}>ถอน/ออก</th><th className="r" style={{ width: 150 }}>คงเหลือ</th></tr></thead>
          <tbody>
            {b && <tr className="muted"><td colSpan={6}>ยอดยกมา</td><td className="r"><Money v={b.opening} /></td></tr>}
            {b?.rows.map((r, i) => (
              <tr key={i} className="row-open" tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => e.key === 'Enter' && open(r)}>
                <td><DateText v={r.voucher_date} /></td><td><DocLink id={r.journal_id} no={r.voucher_no} cls="GL" /></td><td>{r.source_doc_no ? <DocLink id={r.source_header_id} no={r.source_doc_no} cls={r.source_doc_class} /> : <span className="mono">{r.reference}</span>}</td><td>{r.description || r.journal_description}</td>
                <td className="r"><Money v={r.debit} blankZero /></td><td className="r"><Money v={r.credit} blankZero /></td><td className={cx('r', d(r.balance).lt(0) && 'bad')}><Money v={r.balance} /></td>
              </tr>
            ))}
            {b && !b.rows.length && <tr><td colSpan={7} className="empty">ไม่มีความเคลื่อนไหวในช่วงนี้</td></tr>}
          </tbody>
          {b && <tfoot><tr><td colSpan={4} className="r">รวม</td><td className="r"><b><Money v={b.debit} /></b></td><td className="r"><b><Money v={b.credit} /></b></td><td className="r"><b><Money v={b.closing} /></b></td></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['คลิก/Enter', 'เปิดเอกสาร/ใบสำคัญ']]} />
    </div>
  );
}
