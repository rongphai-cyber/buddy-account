import { useEffect, useMemo, useRef, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { billAsExpense, billWhtRow, computeDoc, d, descriptionAfterPick, docHeadCols, dueDate, fillRowCount, fmt, lineUnitMissing, requiredLineIssues, SETTLE_KINDS, TRADE_KINDS, todayIso, UNIT_ENTER_HINT, partyWhtFill, type PartyRecord, type TradeKind } from '@buddy/core';
import { PartyAddress, savedPartyOf, usePartyDetail } from '../../components/PartyAddress';
import { api } from '../../api';
import { HoldNote, holdTag } from './HoldNote';
import { WhtCert } from './WhtCert';
import { PostingTab } from './PostingTab';
import { useCan, useSession } from '../../session';
import { focusAfterTable, LkSelect, SearchPick, useLookups } from '../../components/LkSelect';
import { WHT_DEFAULTS, whtDefaultsOf, type WhtDefaults } from '../../components/partyWht';
import { useLineEnd } from '../../components/LineEndPrompt';
import { useDocNo } from '../../components/DocNo';
import { NumInput, Confirm, cx, DateInput, DateText, ErrorBox, Field, focusNext, KeyHints, Modal, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys, useYearSystem } from '../../ui';
import { useVatAt, vatOffNote } from '../../components/VatHistory';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { DiscountInput, LineAmountInput } from '../../components/DiscountInput';
import { DocLink } from '../../components/DocLink';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { BranchPick } from '../../components/BranchPick';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { useDocEdit } from '../../components/DocEdit';
import { AiBillButton, type AiBillResult } from '../../components/AiBill';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { SubstituteReceiptButton } from '../../components/SubstituteReceipt';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { DocVatTab, DocWhtList, VAT_KIND_OF, VatCheckAfterSave, vatTabLabel } from '../../components/DocTaxTabs';
import { nextKey, WhtTable, whtsBody, whtsFrom, type Wht } from './MoneyParts';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { JobSelect, followHeadJob, showJob, useJobs } from '../../components/JobSelect';
import { useWorkRangeState } from '../../workRange';
import { docStatus, ListExportButton, typeOpts } from '../../components/ListExport';
import { confirmLeave } from '../../unsaved';
import { viewH } from '../../zoom';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

const kindOf = (path: string) => TRADE_KINDS.find((k) => k.path === path)!;
const partyEndpoint = (K: TradeKind) => (K.party === 'customer' ? '/api/v1/customers' : '/api/v1/suppliers');
const partyWord = (K: TradeKind) => (K.party === 'customer' ? 'ลูกค้า' : 'ผู้จำหน่าย');
const TONE = (K: TradeKind) => (K.module === 'AR' ? 'sales' : 'purchase');
/** บิลที่หักเงินมัดจำได้ (S-IV-01 ช่องหักมัดจำ, S-PU-03) */
const DEPOSIT_CLASSES = ['IV', 'HS', 'RR', 'HP'];

/* ---------------------------------------------------------------- รายการเอกสาร */
interface ListRow { id: string; doc_no: string; doc_date: string; due_date: string | null; delivery_date: string | null; party_name: string; party_code: string | null; net_amount: string; vat_amount: string; doc_status: string; gl_posted: string; ref_no: string | null; outstanding: string | null }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: ListRow) { return r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ'; }
export function TradeListPage({ path }: { path: string }) {
  const K = kindOf(path);
  /** ซื้อเชื่อ/ซื้อสด: แสดงเลขที่บิล/ใบกำกับของผู้จำหน่าย (ค้นหาได้) */
  const supBillCol = K.module === 'AP' && !K.refInvoice && !K.order;
  const nav = useNavigate();
  const can = useCan(K.menu);
  const { me } = useSession();
  const today = me?.work_date ?? todayIso();
  const [q, setQ] = useState('');
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (วันทำการ — HANDOFF 174)
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const [status, setStatus] = useState<'N' | 'C' | 'all'>('all');
  const tt = useTypeTabs(K.cls);
  const dueKey = K.cls === 'QT' ? 'due_date' : 'delivery_date';
  const st = useListSort<ListRow>(`list:${K.path}`, [
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'party_code', type: 'docno' }, { key: 'party_name', type: 'text' }, { key: 'ref_no', type: 'docno' },
    { key: 'vat_amount', type: 'money' }, { key: 'net_amount', type: 'money' }, { key: dueKey, type: 'date' }, { key: 'outstanding', type: 'money' }, { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<ListRow>[]);
  const list = useQuery({ queryKey: [K.path, q, from, to, status, tt.tab, st.params], queryFn: () => api.get<{ total: number; rows: ListRow[] }>(`/api/v1/${K.path}`, { type_id: tt.tab || undefined, q, from, to, status, limit: 500, ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${K.route}/new`)) : undefined }, [tt.tab, ]);
  const total = list.data?.rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(d(r.net_amount)), d(0));
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone={TONE(K)}>
      <PageHead eyebrow={`${K.module === 'AR' ? 'ขาย' : 'ซื้อ'} › ${K.label}`} title={K.label}
        lead={`บันทึกแล้วลงบัญชีทันที (ดูใบสำคัญได้ที่เอกสาร) · ยกเลิก = เปลี่ยนสถานะ ไม่ลบ · เอกสารที่${K.module === 'AR' ? 'รับ' : 'จ่าย'}ชำระแล้วแก้ไข/ยกเลิกไม่ได้`}
        actions={<><ListExportButton api={`/api/v1/${K.path}`} title={K.label} q={q} range={{ from, to }} party={K.party} status={docStatus(status)} types={typeOpts(tt)} params={st.params}
          cols={docHeadCols(partyWord(K), K.order ? [{ key: dueKey, label: K.cls === 'QT' ? 'ยืนราคาถึง' : 'กำหนดส่ง', type: 'date' }] : K.payments ? [] : [{ key: 'outstanding', label: 'ค้างชำระ', type: 'money' }])} />
          {can('add') && <button className={cx('primary', tt.color && 'book-btn')} style={bookStyle(tt.color)} onClick={() => nav(tt.newUrl(`${K.route}/new`))}>+ เพิ่ม{K.label} {tt.cur ? `${tt.cur.code} ` : ''}<kbd>Ins</kbd></button>}</>} />
      {TRADE_KINDS.filter((k) => k.menu === K.menu).length > 1 && <div className="seg kind-switch">{TRADE_KINDS.filter((k) => k.menu === K.menu).map((k) => <button key={k.path} className={cx(k.path === K.path && 'on')} onClick={() => nav(k.route)}>{k.label}</button>)}</div>}
      {tt.tabs()}
      <div className="toolbar">
        <input type="search" autoFocus placeholder={`ค้นหาเลขที่ ${partyWord(K)} ${supBillCol ? 'เลขที่บิลผู้จำหน่าย ' : ''}หรืออ้างอิง`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเอกสาร" />
        <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label>
        <label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
        <select value={status} onChange={(e) => setStatus(e.target.value as 'N')} aria-label="สถานะ"><option value="all">ทุกสถานะ</option><option value="N">ปกติ</option><option value="C">ยกเลิก</option></select>
        <span className="muted small">{list.data ? `${list.data.rows.length.toLocaleString()} จาก ${list.data.total.toLocaleString()} ใบ` : ''}</span>
      </div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 130 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('party_code', 'รหัส', { style: { width: 100 } })}{st.th('party_name', partyWord(K))}{K.refInvoice && st.th('ref_no', 'อ้างใบกำกับ', { style: { width: 120 } })}{supBillCol && st.th('ref_no', 'เลขที่บิลผู้จำหน่าย', { style: { width: 130 } })}{st.th('vat_amount', 'ภาษี', { className: 'r', style: { width: 120 } })}{st.th('net_amount', 'ยอดรวมทั้งสิ้น', { className: 'r', style: { width: 140 } })}{K.order ? st.th(dueKey, K.cls === 'QT' ? 'ยืนราคาถึง' : 'กำหนดส่ง', { style: { width: 120 } }) : !K.payments && st.th('outstanding', 'ค้างชำระ', { className: 'r', style: { width: 130 } })}{st.th('doc_status', 'สถานะ', { style: { width: 90 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${K.route}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${K.route}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td className="mono">{r.party_code}</td><td>{r.party_name}</td>{(K.refInvoice || supBillCol) && <td className="mono">{r.ref_no}</td>}
                <td className="r"><Money v={r.vat_amount} blankZero /></td><td className="r"><Money v={r.net_amount} /></td>{K.order ? <td><DateText v={K.cls === 'QT' ? r.due_date : r.delivery_date} /></td> : !K.payments && <td className="r"><Money v={r.outstanding} blankZero /></td>}
                <td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(9) + (showBr ? 1 : 0)} className="empty">ไม่มีเอกสารในช่วงนี้ — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot><tr><td colSpan={(K.refInvoice || supBillCol ? 6 : 5) + (showBr ? 1 : 0)} className="r">รวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={total?.toFixed(2)} /></b></td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', `เพิ่ม${K.label}`], ['คลิก/Enter', 'เปิดเอกสาร']]} />
    </div>
  );
}

export { DocJournalTab } from './PostingTab';

/** S-IV-02/03/04 · S-PU-03a: เลือกรายการค้างส่ง/ค้างรับจากใบสั่ง แล้วป้อนจำนวนที่ส่งครั้งนี้ */
interface OpenLine { header_id: string; doc_no: string; doc_date: string; price_type: string; line_id: string; line_no: number; item_id: string | null; item_code: string | null; description: string | null;
  warehouse_id: string | null; unit_id: string | null; factor: string; unit_price: string; discount_text: string | null; is_free: boolean; project_id?: string | null; delivery_date: string | null; ordered_qty: string; remaining_qty: string }
type RefLine = { id: string; project_id?: string | null; item_id: string; item_code: string | null; description: string | null; warehouse_id: string | null; qty: string; unit_id: string | null; factor: string; unit_price: string; discount_text: string | null; is_free: boolean; vat_code: string | null; line_kind?: string };
/** เลือกรายการจากใบกำกับเดิม (S-PU-04b / S-PU-05a · ใบเพิ่มหนี้/ลดหนี้): นำสินค้า จำนวน ราคา จากใบกำกับที่อ้างถึงมาแก้ไขต่อ */
function RefInvoicePicker({ K, refId, onPick, onClose }: { K: TradeKind; refId: string; onPick: (rows: Array<RefLine & { pick_qty: string; pick_price: string }>) => void; onClose: () => void }) {
  const path = K.module === 'AR' ? 'sales-invoices' : 'purchase-invoices';
  const q = useQuery({ queryKey: [path, 'one', refId, 'pick'], queryFn: () => api.get<{ doc_no: string; lines: RefLine[] }>(`/api/v1/${path}/${refId}`) });
  const [sel, setSel] = useState<Record<string, { qty: string; price: string }>>({});
  const rows = (q.data?.lines ?? []).filter((l) => l.item_id);
  const chosen = rows.filter((r) => sel[r.id] && d(sel[r.id]!.qty || 0).gt(0));
  const word = K.cls === 'CN' || K.cls === 'DN' ? 'ลดหนี้/คืน' : 'เพิ่มหนี้';
  return (
    <Modal title={`เลือกรายการจากใบกำกับเดิม ${q.data?.doc_no ?? ''}`} size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" disabled={!chosen.length} onClick={() => onPick(chosen.map((r) => ({ ...r, pick_qty: sel[r.id]!.qty, pick_price: sel[r.id]!.price })))}>นำ {chosen.length} รายการเข้าเอกสาร</button></>}>
      <ErrorBox error={q.error} />
      <p className="hint">ติ๊กรายการที่จะ{word} แก้จำนวน/ราคาได้ — {K.cls === 'CN' || K.cls === 'DN' ? 'ลดราคา: ใส่จำนวนตามเดิมและราคาส่วนที่ลด · คืนสินค้า: ใส่จำนวนที่คืน' : 'ใส่จำนวนและราคาส่วนที่เพิ่ม'}</p>
      <table className="grid">
        <thead><tr><th style={{ width: 36 }} /><th style={{ width: 130 }}>รหัส</th><th>รายละเอียด</th><th className="r" style={{ width: 90 }}>จำนวนเดิม</th><th className="r" style={{ width: 110 }}>ราคาเดิม</th><th className="r" style={{ width: 100 }}>จำนวน</th><th className="r" style={{ width: 120 }}>ราคา/หน่วย</th></tr></thead>
        <tbody>
          {rows.map((r) => { const on = !!sel[r.id]; return (
            <tr key={r.id} className={cx(on && 'picked')}>
              <td className="c"><input type="checkbox" checked={on} onChange={(e) => setSel((m) => { const n = { ...m }; if (e.target.checked) n[r.id] = { qty: d(r.qty).toString(), price: d(r.unit_price).toString() }; else delete n[r.id]; return n; })} aria-label={`เลือก ${r.item_code}`} /></td>
              <td className="mono">{r.item_code}</td><td>{r.description}{r.is_free && <span className="muted small"> (ของแถม)</span>}</td><td className="r">{d(r.qty).toString()}</td><td className="r num">{fmt(r.unit_price)}</td>
              <td>{on && <NumInput value={sel[r.id]!.qty} onChange={(v) => setSel((m) => ({ ...m, [r.id]: { ...m[r.id]!, qty: v } }))} aria-label="จำนวน" />}</td>
              <td>{on && <NumInput places={2} value={sel[r.id]!.price} onChange={(v) => setSel((m) => ({ ...m, [r.id]: { ...m[r.id]!, price: v } }))} aria-label="ราคา" />}</td>
            </tr>); })}
          {q.data && !rows.length && <tr><td colSpan={7} className="empty">ใบกำกับนี้ไม่มีรายการสินค้า</td></tr>}
        </tbody>
      </table>
    </Modal>
  );
}

/**
 * มีเงินมัดจำคงเหลือ: เลือกใบมัดจำและยอดที่หักในหน้าต่างเดียว (เจ้าของ 18/11/2569 — เดิมถามแล้วต้องไปคีย์ที่แท็บ "หักเงินมัดจำ" แล้วไม่มีอะไรเกิดขึ้น)
 * ↑↓ เลื่อน · Space ติ๊ก (ยอดเริ่มต้น = คงเหลือทั้งหมด แก้ได้) · Enter ที่ยอด = ใบถัดไป · F9/ตกลง = หักแล้วไปคีย์รายการสินค้า · Esc/ไม่หัก = ไม่หักมัดจำ
 * ยังไม่ติ๊กใบใดเลย: Enter / F9 / ตกลง = ไม่หักมัดจำ แล้วคีย์ต่อที่ช่องถัดไปของส่วนหัว (เจ้าของ 19/11/2569 "ไม่ได้เลือก Enter ผ่าน … เคอเซอร์ต่อไปไม่มี" · HANDOFF 148)
 * กติกาเดิม: ประเภทราคาต้องตรงกับบิล · หักไม่เกินยอดคงเหลือ · แท็บ "หักเงินมัดจำ" ยังใช้ตรวจ/แก้ภายหลัง
 */
type OpenDep = { header_id: string; doc_no: string; doc_date: string; price_type: string; amount: string; outstanding: string; vat_amount: string | null };
function DepositAsk({ K, rows, priceType, initial, onOk, onClose }: { K: TradeKind; rows: OpenDep[]; priceType: string; initial: Record<string, string>; onOk: (picks: Record<string, string>) => void; onClose: () => void }) {
  const [amt, setAmt] = useState<Record<string, string>>(initial);
  const [err, setErr] = useState<string | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const total = Object.values(amt).reduce((s, v) => s.plus(d(v || 0)), d(0));
  const at = (i: number, sel: string) => body.current?.querySelectorAll('tr')[i]?.querySelector<HTMLInputElement>(sel) ?? null;
  const focusAt = (i: number, sel: string) => setTimeout(() => { const x = at(i, sel); x?.focus(); x?.select?.(); }, 0);
  const firstOk = rows.findIndex((o) => o.price_type === priceType);
  const badOf = (o: OpenDep, v: string | undefined) => (v === undefined ? null : !d(v || 0).gt(0) ? `${o.doc_no}: ใส่ยอดที่หักมากกว่า 0 — หรือเอาเครื่องหมายถูกออก` : d(v).gt(d(o.outstanding)) ? `${o.doc_no}: หักได้ไม่เกินยอดคงเหลือ ${fmt(o.outstanding)}` : null);
  const ok = () => {
    for (const [i, o] of rows.entries()) { const m = badOf(o, amt[o.header_id]); if (m) { setErr(m); focusAt(i, 'input[data-amt]'); return; } }
    onOk(amt);
  };
  useHotkeys({ F9: ok, 'Ctrl+S': ok });
  const toggle = (i: number, o: OpenDep, on: boolean) => {
    setErr(null);
    setAmt((m) => { const n = { ...m }; if (on) n[o.header_id] = num(o.outstanding); else delete n[o.header_id]; return n; });
    if (on) focusAt(i, 'input[data-amt]');
  };
  const move = (e: React.KeyboardEvent, i: number, step: number) => {
    let j = i + step;
    while (j >= 0 && j < rows.length && rows[j]!.price_type !== priceType) j += step;
    e.preventDefault();
    if (j >= 0 && j < rows.length) focusAt(j, 'input[type=checkbox]');
    else if (step > 0) (document.querySelector('.modal .modal-foot button.primary') as HTMLElement | null)?.focus();
  };
  const word = partyWord(K);
  return (
    <Modal title="มีเงินมัดจำคงเหลือ — เลือกใบที่จะหักในบิลนี้" size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>ไม่หักมัดจำ <kbd>Esc</kbd></button><button className="primary" onClick={ok}>{total.gt(0) ? <>หักเงินมัดจำ <Money v={total.toFixed(2)} /></> : <>ตกลง</>} <span>แล้วคีย์รายการสินค้า</span> <kbd>F9</kbd></button></>}>
      <p>{word}รายนี้มีเงินมัดจำคงเหลือ {rows.length} ใบ รวม <Money v={rows.reduce((t, o) => t.plus(d(o.outstanding)), d(0)).toFixed(2)} /> — ติ๊กใบที่จะหัก แล้วใส่ยอดที่หัก (ไม่เกินยอดคงเหลือ)</p>
      {err && <p className="bad" role="alert">{err}</p>}
      <div className="table-wrap"><table className="grid">
        <thead><tr><th style={{ width: 36 }} /><th style={{ width: 130 }}>ใบมัดจำ</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 120 }}>ประเภทราคา</th><th className="r" style={{ width: 130 }}>ยอดมัดจำ</th><th className="r" style={{ width: 130 }}>คงเหลือ</th><th className="r" style={{ width: 150 }}>หักในบิลนี้</th></tr></thead>
        <tbody ref={body}>
          {rows.map((o, i) => {
            const on = amt[o.header_id] !== undefined;
            const bad = o.price_type !== priceType;
            const cellBad = on && !!badOf(o, amt[o.header_id]);
            return (
              <tr key={o.header_id} className={cx(on && 'picked')}>
                <td className="c"><input type="checkbox" checked={on} disabled={bad} autoFocus={i === firstOk} title={bad ? 'ประเภทราคาของใบมัดจำไม่ตรงกับบิล' : 'Space = ติ๊ก/เอาออก'} aria-label={`หักมัดจำ ${o.doc_no}`}
                  onChange={(e) => toggle(i, o, e.target.checked)}
                  onKeyDown={(e) => { if (e.key === 'ArrowDown') move(e, i, 1); else if (e.key === 'ArrowUp') move(e, i, -1); else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (on) focusAt(i, 'input[data-amt]'); else if (!Object.keys(amt).length) onClose(); else move(e, i, 1); } }} /></td>
                <td className="mono">{o.doc_no}</td><td><DateText v={o.doc_date} /></td><td>{o.price_type}{bad && <span className="bad small"> ไม่ตรงกับบิล</span>}</td>
                <td className="r"><Money v={o.amount} /></td><td className="r"><Money v={o.outstanding} /></td>
                <td className={cx(cellBad && 'cell-err')}>{on && <MoneyInput data-amt="" value={amt[o.header_id]} onChange={(v) => { setErr(null); setAmt((m) => ({ ...m, [o.header_id]: v })); }} aria-label={`ยอดหักมัดจำ ${o.doc_no}`}
                  onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const m = badOf(o, amt[o.header_id]); if (m) { setErr(m); return; } move(e, i, 1); } else if (e.key === 'ArrowDown') move(e, i, 1); else if (e.key === 'ArrowUp') move(e, i, -1); }} />}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot><tr><td colSpan={6} className="r">หักเงินมัดจำรวม</td><td className="r"><b><Money v={total.toFixed(2)} /></b></td></tr></tfoot>
      </table></div>
      <p className="hint">↑↓ เลื่อน · Space ติ๊ก (ยอดเริ่มต้น = คงเหลือทั้งหมด แก้ได้) · Enter ที่ยอด = ใบถัดไป · F9 ตกลง แล้วไปคีย์รายการสินค้า · Esc หรือ Enter ตอนยังไม่ติ๊ก = ไม่หักมัดจำ คีย์ต่อช่องถัดไป · ใบมัดจำต้องมีประเภทราคา/ภาษีเหมือนบิลนี้</p>
    </Modal>
  );
}

function OrderPicker({ K, partyId, invoiceId, priceType, taken, onPick, onClose }: { K: TradeKind; partyId: string; invoiceId: string | null; priceType: string; taken: string[]; onPick: (rows: Array<OpenLine & { qty: string }>) => void; onClose: () => void }) {
  const open = useQuery({ queryKey: ['orders-open', K.orderRef, partyId, invoiceId], queryFn: () => api.get<{ rows: OpenLine[] }>('/api/v1/orders/open', { cls: K.orderRef!, party_id: partyId, ...(invoiceId ? { invoice_id: invoiceId } : {}) }), staleTime: 0 });
  const [qty, setQty] = useState<Record<string, string>>({});
  const rows = (open.data?.rows ?? []).filter((r) => !taken.includes(r.line_id));
  const word = K.orderRef === 'SO' ? 'ใบสั่งขาย' : 'ใบสั่งซื้อ';
  const chosen = rows.filter((r) => qty[r.line_id] !== undefined && d(qty[r.line_id] || 0).gt(0));
  return (
    <Modal title={`อ้าง${word} — เลือกรายการค้าง${K.orderRef === 'SO' ? 'ส่ง' : 'รับ'}`} size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" disabled={!chosen.length} onClick={() => onPick(chosen.map((r) => ({ ...r, qty: qty[r.line_id]! })))}>นำ {chosen.length} รายการเข้าบิล <kbd>F5</kbd></button></>}>
      <ErrorBox error={open.error} />
      <table className="grid">
        <thead><tr><th style={{ width: 36 }} /><th style={{ width: 130 }}>{word}</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 120 }}>รหัส</th><th>รายละเอียด</th><th style={{ width: 110 }}>กำหนดส่ง</th><th className="r" style={{ width: 90 }}>สั่ง</th><th className="r" style={{ width: 90 }}>ค้าง</th><th className="r" style={{ width: 110 }}>ส่งครั้งนี้</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const on = qty[r.line_id] !== undefined;
            const bad = r.price_type !== priceType;
            return (
              <tr key={r.line_id} className={cx(on && 'picked')}>
                <td className="c"><input type="checkbox" checked={on} disabled={bad} title={bad ? 'ประเภทราคาของใบสั่งไม่ตรงกับบิล' : undefined} onChange={(e) => setQty((m) => { const n = { ...m }; if (e.target.checked) n[r.line_id] = d(r.remaining_qty).toString(); else delete n[r.line_id]; return n; })} aria-label={`เลือก ${r.doc_no} บรรทัด ${r.line_no}`} /></td>
                <td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td className="mono">{r.item_code}</td><td>{r.description}{bad && <span className="bad small"> ประเภทราคาไม่ตรง</span>}</td><td><DateText v={r.delivery_date} /></td>
                <td className="r">{d(r.ordered_qty).toString()}</td><td className="r">{d(r.remaining_qty).toString()}</td>
                <td>{on && <NumInput value={qty[r.line_id]} onChange={(v) => setQty((m) => ({ ...m, [r.line_id]: v }))} aria-label={`จำนวนส่ง ${r.doc_no} ${r.line_no}`} />}</td>
              </tr>
            );
          })}
          {open.data && !rows.length && <tr><td colSpan={9} className="empty">ไม่มี{word}ค้าง{K.orderRef === 'SO' ? 'ส่ง' : 'รับ'}ของรายนี้</td></tr>}
        </tbody>
      </table>
    </Modal>
  );
}

/** ประเภท VAT รายบรรทัด (ข้อกำหนดเจ้าของ): 0 ยกเว้น · 1 มี VAT · 2 อัตรา 0% — ว่าง/อื่น = มี VAT */
type VatCode = '0' | '1' | '2';
const vatOf = (c: string | null | undefined): VatCode => (c === '0' || c === '2' ? c : '1');
/* ---------------------------------------------------------------- หน้าเอกสาร */
interface ItemHit { id: string; code: string; name_th: string; item_type: string; vat_code: string | null; base_unit_id: string | null; sales_unit_id: string | null; sales_factor: string | null; purchase_unit_id: string | null; purchase_factor: string | null; price_1: string | null; price_2: string | null; price_3: string | null; price_4: string | null; price_5: string | null; std_cost: string | null }
interface Line { key: number; item_id: string; item_code: string; /** ชื่อของรหัสที่เลือกอยู่ — เลือกรหัสใหม่แล้วคำอธิบายยังเป็นชื่อนี้ = เปลี่ยนตาม (ข้อความตามบิล/ที่พิมพ์เองคงไว้) */ item_name?: string | null; /** ชนิดสินค้า (0/1/2 = มีสต๊อก ต้องมีคลัง) */ item_type?: string | null; description: string; line_note?: string; line_note_print?: boolean; warehouse_id: string | null; qty: string; unit_id: string | null; factor: string; unit_price: string; discount_text: string; is_free: boolean; return_to_stock: boolean; vat: VatCode; /** Job/โครงการของบรรทัด */ project_id?: string | null;
  /** บรรทัดใบสั่งที่อ้าง (บิล) */ source_line_id?: string | null; source_no?: string | null; source_header_id?: string | null;
  /** ใบสั่ง: รหัสบรรทัด + ยอดค้าง (ดูอย่างเดียว) */ line_id?: string; remaining?: string | null; delivered?: string | null; cancelled?: string | null }
interface Pay { key: number; payment_method_id: string; amount: string; reference_no: string }
interface Head { doc_type_id: string; doc_date: string; party: { id: string; code: string; name?: string | null } | null; bill_to: { id: string; code: string; name?: string | null } | null; party_tax_branch_no: string; your_ref: string; ref: { id: string; code: string } | null;
  department_id: string; project_id: string; salesperson_id: string; sales_area_code: string; ship_via_code: string; credit_days: string; price_type: '0' | '1' | '2'; vat_rate: string; vat_basis: '1' | '2'; discount_text: string; remark: string; price_level: string; /** สถานที่ส่งของ (ลูกค้า) */ ship_to_id: string }
let seq = 0;
const num = (v: unknown) => (v === null || v === undefined || v === '' ? '' : d(v as string).toString());

export function TradeFormPage({ path }: { path: string }) {
  const K = kindOf(path);
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(K.menu);
  const denyWhy = useDenyText(K.menu);
  const { me } = useSession();
  const lk = useLookups('40,41,UNIT,WH');
  /** หน่วยนับที่ใช้ได้: อยู่ในตารางหน่วยนับและมีรหัส/ชื่อ — หน่วยว่างเปล่าหรือไม่พบในตาราง = ยังไม่มีหน่วย ต้องเลือก (เจ้าของ 08/12/2569 ช่องหน่วยว่างแล้ว Enter ผ่านได้) */
  const unitOk = (u: string | null | undefined) => !!u && (!lk.data?.UNIT || lk.data.UNIT.some((r) => r.id === u && `${r.code ?? ''}${r.name ?? ''}`.trim() !== ''));
  const unitOf = (l: { unit_id: string | null }) => (unitOk(l.unit_id) ? l.unit_id : null);
  /** คลังเริ่มต้นของบรรทัด: คลังของประเภทเอกสาร → คลังหลักของกิจการ (HO) */
  const defWh = () => defs.data?.types.find((t) => t.id === h?.doc_type_id)?.warehouse_id ?? defs.data?.main_warehouse_id ?? null;
  const defs = useQuery({ queryKey: ['trade-defaults', K.cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string; next_no: string; price_type: string | null; vat_rate: string | null; vat_basis: string | null; warehouse_id?: string | null }>; main_warehouse_id?: string | null; vat_rate: number; price_type: string ; service_vat_basis?: string; vat_registered?: boolean; central_supplier_id?: string | null }>(`/api/v1/trade-defaults/${K.cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const slms = useQuery({ enabled: K.module === 'AR', queryKey: ['salespersons'], queryFn: () => api.get<Array<{ id: string; code: string; name: string; status: string }>>('/api/v1/salespersons') });
  const methods = useQuery({ enabled: !!K.payments, queryKey: ['payment-methods', K.module === 'AR' ? 'R' : 'P'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>(`/api/v1/payment-methods/${K.module === 'AR' ? 'R' : 'P'}`) });
  const cur = useQuery({ enabled: !!id, queryKey: [K.path, 'one', id], queryFn: () => api.get<Record<string, unknown> & { lines: Array<Record<string, unknown>>; payments: Array<Record<string, unknown>>; settlements: Array<{ id: string; doc_no: string; doc_date: string; doc_class: string; amount: string; doc_status: string }>; deposits: Array<{ header_id: string; doc_no: string; amount: string }>; deliveries: Array<{ id: string; doc_class: string; doc_no: string; doc_date: string; order_line_no: number; item_code: string | null; qty: string }>;
    cancels: Array<{ id: string; line_no: number; cancelled_qty: string; cancel_reason_code: string | null; cancel_date: string | null }>; converted: Array<{ id: string; doc_no: string; doc_date: string }>; editable: boolean; doc_no: string; doc_status: string; outstanding: string | null }>(`/api/v1/${K.path}/${id}`), staleTime: 0 });
  const [h, setH] = useState<Head | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const [delivery, setDelivery] = useState('');
  /** บิลซื้อ: วันที่ใบกำกับภาษีของผู้จำหน่าย (เข้าแฟ้มภาษีซื้อ) */
  const [refDate, setRefDate] = useState('');
  const supInv = K.module === 'AP' && !K.refInvoice && !K.order;
  const [pickOrder, setPickOrder] = useState(false);
  const [pickRef, setPickRef] = useState(false);
  const [cancelLine, setCancelLine] = useState<Line | null>(null);
  const [askConvert, setAskConvert] = useState(false);
  const canSO = useCan('SA.SO');
  /** หักเงินมัดจำ: ใบมัดจำ → ยอดที่หัก */
  const [deps, setDeps] = useState<Record<string, string>>({});
  const [tab, setTab] = useState('lines');
  const fileTab = useAttachTab('doc', id);
  useLineNoteHotkey();
  /** ซื้อเงินสด: ภาษีหัก ณ ที่จ่าย (รายละเอียด) · ขายเงินสด: ยอดที่ลูกค้าหักไว้ · หลังบันทึก: เปิดรายการภาษีซื้อให้ตรวจ */
  const [whts, setWhts] = useState<Wht[]>([]);
  const [whtAmt, setWhtAmt] = useState('');
  const [whtDef, setWhtDef] = useState<WhtDefaults>(WHT_DEFAULTS);
  const [vatCheck, setVatCheck] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  // ถามภาระภาษีเมื่อรายการแรกเป็นสินค้าบริการ (S-SL-01 / S-PU-C1) · ถามของแถมเมื่อไม่ป้อนราคา (S-PU-C3)
  const [askBasis, setAskBasis] = useState(false);
  const [askFree, setAskFree] = useState<{ key: number; andNew: boolean } | null>(null);
  const [notFree, setNotFree] = useState<Set<number>>(new Set());
  const [reason, setReason] = useState('');
  const [dirty, setDirty] = useState(false);
  /** ไปรับ/จ่ายชำระบิลนี้ได้ทันที (เจ้าของ 08/12/2569) — ใบเสร็จ/ใบจ่ายใหม่ ลูกค้า/ผู้จำหน่ายเดียวกัน ติ๊กบิลนี้ไว้แล้ว เพิ่มบิลอื่นของรายเดียวกันได้ */
  const stK = SETTLE_KINDS.find((x) => x.module === K.module);
  const canSettle = useCan(stK?.menu ?? K.menu);
  const br = useDocBranch(id, cur.data?.branch_id);
  const date0 = me?.work_date ?? todayIso();
  if (!h && !id && defs.data) {
    const t = initialType(defs.data.types);
    setH({ doc_type_id: t?.id ?? '', doc_date: date0, party: null, bill_to: null, party_tax_branch_no: '', your_ref: '', ref: null, department_id: '', project_id: '', salesperson_id: '', sales_area_code: '', ship_via_code: '', credit_days: '',
      price_type: ((t?.price_type || defs.data.price_type || '2') as Head['price_type']), vat_rate: num(t?.vat_rate ?? defs.data.vat_rate), vat_basis: (t?.vat_basis === '2' ? '2' : '1'), discount_text: '', remark: '', price_level: '1', ship_to_id: '' });
  }
  if (!h && id && cur.data) {
    const c = cur.data as Record<string, string | null>;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), party: { id: (c.customer_id ?? c.supplier_id)!, code: c.party_code ?? '', name: c.party_name }, bill_to: c.bill_to_customer_id ? { id: c.bill_to_customer_id, code: '' } : null,
      party_tax_branch_no: c.party_tax_branch_no ?? '', your_ref: c.your_ref ?? '', ref: c.ref_no ? { id: c.ref_header_id ?? '', code: c.ref_no } : null, department_id: c.department_id ?? '', project_id: c.project_id ?? '', salesperson_id: c.salesperson_id ?? '', sales_area_code: c.sales_area_code ?? '', ship_via_code: c.ship_via_code ?? '',
      credit_days: c.credit_days === null ? '' : String(c.credit_days), price_type: (c.price_type ?? '2') as Head['price_type'], vat_rate: num(c.vat_rate), vat_basis: (c.vat_basis === '2' ? '2' : '1'), discount_text: c.discount_text ?? '', remark: c.remark ?? '', price_level: '1', ship_to_id: c.ship_to_id ?? '' });
    setWhts(whtsFrom((cur.data as { wht?: Parameters<typeof whtsFrom>[0] }).wht ?? [])); setWhtAmt(d(c.wht_amount ?? 0).isZero() ? '' : num(c.wht_amount));
    setLines(cur.data.lines.map((l) => ({ key: ++seq, item_id: String(l.item_id), item_code: String(l.item_code ?? ''), item_name: (l.item_name as string | null) ?? null, item_type: (l.item_type as string) ?? null, description: String(l.description ?? ''), line_note: String(l.line_note ?? ''), line_note_print: !!l.line_note_print, warehouse_id: (l.warehouse_id as string) ?? null, qty: num(l.qty), unit_id: (l.unit_id as string) ?? null, factor: num(l.factor) || '1',
      unit_price: num(l.unit_price), discount_text: String(l.discount_text ?? ''), is_free: !!l.is_free, return_to_stock: !!l.return_to_stock, vat: vatOf(l.vat_code as string | null), project_id: (l.project_id as string) ?? null,
      source_line_id: (l.source_line_id as string) ?? null, source_no: (l.source as { doc_no?: string } | null)?.doc_no ?? null, source_header_id: (l.source as { header_id?: string } | null)?.header_id ?? null, line_id: l.id as string,
      remaining: (l.remaining_qty as string) ?? null, delivered: (l.delivered_qty as string) ?? null, cancelled: (l.cancelled_qty as string) ?? null })));
    setDelivery(c.delivery_date ? String(c.delivery_date).slice(0, 10) : '');
    setRefDate(c.ref_date ? String(c.ref_date).slice(0, 10) : '');
    setPays(cur.data.payments.map((p) => ({ key: ++seq, payment_method_id: String(p.payment_method_id), amount: num(p.amount), reference_no: String(p.reference_no ?? '') })));
    setDeps(Object.fromEntries(cur.data.deposits.map((x) => [x.header_id, num(x.amount)])));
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
  const clearForm = () => { setH(null); setLines([]); setPays([]); setDeps({}); setWhts([]); setWhtAmt(''); setDelivery(''); setRefDate(''); setNotFree(new Set()); setAskFree(null); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); }, reset: clearForm });
  const readOnly = roBase || ed.locked;
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  const setLine = (k: number, p: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l))); setDirty(true); };
  const canDeposit = DEPOSIT_CLASSES.includes(K.cls);
  const depTotal = Object.values(deps).reduce((s, v) => s.plus(d(v || 0)), d(0));
  const depOpen = useQuery({ enabled: canDeposit && !!h?.party, queryKey: ['deposits-open', K.module, h?.party?.id, id], queryFn: () => api.get<{ rows: Array<{ header_id: string; doc_no: string; doc_date: string; price_type: string; amount: string; outstanding: string; vat_amount: string | null }> }>('/api/v1/deposits/open', { module: K.module, party_id: h!.party!.id, ...(id ? { invoice_id: id } : {}) }), staleTime: 0 });
  // มัดจำที่มี VAT หักจากมูลค่าที่มี VAT เท่านั้น (เหมือนเซิร์ฟเวอร์ · เจ้าของ 12/11/2569)
  const depTaxable = Object.entries(deps).reduce((s, [hid, v]) => (d(depOpen.data?.rows.find((o) => o.header_id === hid)?.vat_amount ?? 0).isZero() ? s : s.plus(d(v || 0))), d(0));
  // ข้อกำหนดเจ้าของ (30/10/2569): คู่ค้ามีเงินมัดจำคงเหลือ → ถามว่าจะหักในบิลนี้หรือไม่ (ถามครั้งเดียวต่อคู่ค้า ในเอกสารใหม่)
  const [depAsk, setDepAsk] = useState(false);
  const [depAsked, setDepAsked] = useState<string | null>(null);
  const depReturn = useRef<HTMLElement | null>(null);
  /**
   * ไม่หักมัดจำ (Esc · ปุ่ม · Enter/F9 ตอนยังไม่ติ๊ก): คีย์ต่อที่ช่องถัดไปของส่วนหัวตามลำดับ Enter — ช่องที่อยู่ตอนหน้าต่างขึ้น (ถ้าคีย์เลยรหัสคู่ค้าไปแล้ว)
   * ไม่เช่นนั้น = ช่องถัดจากรหัสลูกค้า/ผู้จำหน่าย (Bill to / สาขาผู้ขาย) · รอหน้าต่างปิดและคืนโฟกัสเดิมก่อน (HANDOFF 148 — เดิมเคอร์เซอร์หายไป ต้องคลิกเอง)
   */
  const afterNoDeposit = () => setTimeout(() => {
    const party = document.querySelector<HTMLElement>('.trade-head .pick input');
    const was = depReturn.current;
    depReturn.current = null;
    if (was?.isConnected && was !== party && was.matches('.trade-head input:not([disabled]):not([readonly]), .trade-head select:not([disabled])')) { was.focus(); (was as HTMLInputElement).select?.(); return; }
    if (party) focusNext(party);
  }, 80);
  useEffect(() => {
    const pid = h?.party?.id;
    if (!pid || id || readOnly || depAsked === pid || !depOpen.data?.rows.length || Object.keys(deps).length) return;
    depReturn.current = document.activeElement as HTMLElement | null;
    setDepAsked(pid); setDepAsk(true);
  }, [depOpen.data, h?.party?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ยังไม่มีรายการ: ยังไม่หักมัดจำในยอด (แสดง "หักเมื่อมีรายการ") ไม่ให้ยอดติดลบ/เตือนแดงก่อนคีย์สินค้า — ตอนบันทึกยังตรวจว่าหักไม่เกินยอดหลังหักส่วนลด (เจ้าของ 18/11/2569)
  const hasItems = lines.some((l) => l.item_id);
  const calc0 = useMemo(() => h && computeDoc({ price_type: h.price_type, vat_rate: h.vat_rate || 0, discount_text: h.discount_text, deposit_amount: (hasItems ? depTotal : d(0)).toFixed(2), deposit_taxable: (hasItems ? depTaxable : d(0)).toFixed(2), lines: lines.filter((l) => l.item_id).map((l) => ({ qty: l.qty || 0, unit_price: l.is_free ? 0 : l.unit_price || 0, discount_text: l.discount_text, vat_code: l.vat })) }), [h, lines, depTotal, depTaxable, hasItems]);
  const calc = calc0 && noLines ? storedCalc(calc0) : calc0;
  const payTotal = pays.reduce((s, p) => s.plus(d(p.amount || 0)), d(0));
  const whtTotal = K.cls === 'HP' ? whts.reduce((s, w) => s.plus(d(w.tax_amount || 0)), d(0)) : K.cls === 'HS' ? d(whtAmt || 0) : d(0);
  const cashLeft = calc ? d(calc.net_amount).minus(payTotal).minus(whtTotal) : d(0);

  // หลังหักมัดจำ: ไปช่องรหัสสินค้าบรรทัดว่างแรก แล้วเปิดรายการสินค้า (ลำดับ หัว → ท้าย → รายการ)
  const focusFirstItem = () => {
    const el = [...document.querySelectorAll('.table-wrap.lines tbody tr')].map((tr) => tr.querySelector<HTMLInputElement>('.pick input')).find((x) => x && !x.value && !x.disabled);
    if (!el) return;
    el.focus(); (el.parentElement?.querySelector('.pick-btn') as HTMLButtonElement | null)?.click();
  };
  const pickParty = async (p: { id: string; code: string; name: string } | null) => {
    setDeps({});
    if (!p) return set({ party: null });
    const x = await api.get<Record<string, string | null>>(`${partyEndpoint(K)}/${p.id}`);
    // ภาษีหัก ณ ที่จ่าย: แบบ ประเภทเงินได้ อัตรา เงื่อนไข จากทะเบียนผู้จำหน่าย (เจ้าของ 03/12/2569 · components/partyWht)
    if (K.cls === 'HP') setWhtDef(whtDefaultsOf(partyWhtFill(x as unknown as PartyRecord)));
    const ships = (x as unknown as { ship_tos?: Array<{ id: string; code: string }> }).ship_tos ?? [];
    set({ party: p, bill_to: null, ship_to_id: K.party === 'customer' ? ships.find((s) => s.code === x.default_ship_to)?.id ?? '' : '', credit_days: x.credit_days === null || x.credit_days === undefined ? '' : String(x.credit_days), discount_text: x.discount_text ?? '', party_tax_branch_no: x.tax_branch_no || '00000',
      ...(K.party === 'customer' ? { salesperson_id: x.salesperson_id ?? '', sales_area_code: x.sales_area_code ?? '', ship_via_code: x.ship_via_code ?? '', price_level: x.price_level && x.price_level !== '0' ? x.price_level : '1', ...(x.price_type ? { price_type: x.price_type as Head['price_type'] } : {}) }
        : { ship_via_code: x.ship_via_code ?? '', ...(x.price_type ? { price_type: x.price_type as Head['price_type'] } : {}), ...(x.vat_rate ? { vat_rate: num(x.vat_rate) } : {}) }) });
  };
  const pickItem = (k: number, it: ItemHit | null) => {
    if (!it) return setLine(k, { item_id: '', item_code: '' });
    const first = !lines.some((l) => l.item_id && l.key !== k);
    if (first && it.item_type === '3' && !K.order && h?.price_type !== '0') {
      const pref = defs.data?.service_vat_basis ?? '3';
      if (pref === '1' || pref === '2') set({ vat_basis: pref }); else setAskBasis(true);
    }
    const ar = K.module === 'AR';
    const price = ar ? (it[`price_${h?.price_level || '1'}` as 'price_1'] ?? it.price_1) : it.std_cost;
    const unit0 = ar ? (it.sales_unit_id ?? it.base_unit_id) : (it.purchase_unit_id ?? it.base_unit_id);
    const unit = unitOk(unit0) ? unit0 : null;
    const factor = ar ? (it.sales_unit_id ? it.sales_factor : '1') : (it.purchase_unit_id ? it.purchase_factor : '1');
    const was = lines.find((l) => l.key === k);
    const fromBill = !!was && !was.item_id && !!was.unit_price;   // บรรทัดที่ AI เติมจากบิล — คงราคาตามบิล
    // ทุกบรรทัดมีคลัง รวมบริการ (เจ้าของ 08/12/2569): คลังเดิมของบรรทัด → คลังของประเภทเอกสาร → คลังหลัก (HO)
    const wh = was?.warehouse_id ?? defWh();
    setLine(k, { item_id: it.id, item_code: it.code, item_name: it.name_th, item_type: it.item_type, description: descriptionAfterPick(was?.description, was?.item_name, it.name_th), warehouse_id: wh, unit_id: unit, factor: num(factor) || '1', unit_price: fromBill ? was.unit_price : num(price), vat: vatOf(it.vat_code), qty: was?.qty || '1' });
  };
  /** เติมร่างจากบิลที่ AI อ่าน (T7.7) — ยังไม่บันทึก ผู้ใช้ตรวจ/เลือกรหัสที่ยังไม่พบ แล้วบันทึกเอง */
  const applyBill = async (r: AiBillResult) => {
    if (r.supplier) await pickParty({ id: r.supplier.id, code: r.supplier.code, name: r.supplier.name });
    // บริษัทไม่จด VAT / เจ้าหนี้กลาง: VAT รวมเป็นค่าใช้จ่าย — บรรทัดเป็นยอดรวม VAT ประเภทราคา 0 (เจ้าของ 19/11/2569)
    const asExp = K.module === 'AP' && (noVatDate === true || (!!r.supplier && r.supplier.id === defs.data?.central_supplier_id)) ? billAsExpense(r.bill) : null;
    // เลขที่ของกระดาษ (HANDOFF 171): ซื้อเงินเชื่อ/เงินสด = เลขที่ใบกำกับผู้จำหน่าย + ลงวันที่ · เอกสารอื่น = อ้างอิง (เลขที่ใบสั่งซื้อของลูกค้า ใบเสนอราคา/ใบลดหนี้ของผู้จำหน่าย)
    // ฝั่งขาย: ลูกค้า = ผู้ซื้อในเอกสาร (สาขาตามเอกสาร) · วันที่เอกสาร = วันที่ในกระดาษ (บิลเขียนมือคีย์ย้อนหลัง)
    const br = K.party === 'customer' ? r.bill.buyer.branch_no : r.bill.supplier.branch_no;
    set({ price_type: asExp ? '0' : r.bill.price_type, vat_rate: r.bill.vat_rate,
      ...(r.bill.doc_no ? (supInv ? { ref: { id: '', code: r.bill.doc_no } } : { your_ref: r.bill.doc_no.slice(0, 30) }) : {}),
      ...(K.party === 'customer' && r.bill.doc_date ? { doc_date: r.bill.doc_date } : {}),
      ...(r.supplier && br ? { party_tax_branch_no: br } : {}) });
    if (supInv && r.bill.doc_date) setRefDate(r.bill.doc_date);
    setLines((ls) => [...ls.filter((l) => l.item_id), ...r.lines.map((l0, i) => {
      const l = asExp ? { ...l0, ...asExp[i] } : l0;
      const gross = d(l.qty || 0).times(d(l.unit_price || 0)).toDecimalPlaces(2), disc = l.amount ? gross.minus(d(l.amount)) : d(0);
      return { key: ++seq, item_id: l.item?.id ?? '', item_code: l.item?.code ?? '', item_name: l.item?.name_th ?? null, description: l.description, warehouse_id: ls.at(-1)?.warehouse_id ?? defWh(), qty: l.qty, unit_id: l.item?.base_unit_id ?? null,
        factor: '1', unit_price: l.unit_price, discount_text: disc.gt(0.005) ? disc.toFixed(2) : '', is_free: false, return_to_stock: false, vat: '1' as VatCode, project_id: h?.project_id || null };
    })]);
    // บิลที่หัก ณ ที่จ่าย (HANDOFF 167): ซื้อเงินสด → แท็บภาษีหัก ณ ที่จ่าย · ซื้อเงินเชื่อหักตอนจ่ายชำระหนี้
    const w = asExp ? null : billWhtRow(r.bill);
    if (w && K.cls === 'HP') setWhts([{ key: nextKey(), ...w, taxEdited: true, certificate_no: '', certificate_date: '' }]);
    if (w && K.cls !== 'HP') toast(K.party === 'customer' ? `เอกสารนี้ลูกค้าหักภาษี ณ ที่จ่าย ${w.tax_amount} — บันทึกตอนรับชำระหนี้` : `บิลนี้หักภาษี ณ ที่จ่าย ${w.tax_amount} — ${K.label}บันทึกภาษีหัก ณ ที่จ่ายตอนจ่ายชำระหนี้`, 'warn');
    const missing = r.lines.filter((l) => !l.item).length;
    toast(`เติมจากเอกสารแล้ว${w && K.cls === 'HP' ? ` · ภาษีหัก ณ ที่จ่าย ${w.tax_amount}${w.rate ? ` (${w.rate}%)` : ' — ใส่อัตราเอง'}` : ''}${r.supplier ? '' : ` — ไม่พบ${partyWord(K)}ตามเลขผู้เสียภาษี เลือก/เพิ่ม${partyWord(K)}เอง`}${missing ? ` · เลือกรหัสสินค้าอีก ${missing} บรรทัด` : ''} · ตรวจยอดกับเอกสารก่อนบันทึก`);
  };
  const addLine = () => { setLines((ls) => [...ls, { key: ++seq, item_id: '', item_code: '', description: '', warehouse_id: ls.at(-1)?.warehouse_id ?? null, qty: '', unit_id: null, factor: '1', unit_price: '', discount_text: '', is_free: false, return_to_stock: K.cls === 'CN' || K.cls === 'DN', vat: '1' as VatCode, project_id: h?.project_id || null }]); };
  // บรรทัดว่างให้พอดีจอ (เจ้าของ 18/11/2569 "ให้แสดงหลายๆแถวให้พอดีกับหน้าจอ") — บรรทัดว่างไม่บันทึก ไม่นับ · Ctrl+Ins/+ เพิ่มบรรทัด ยังเพิ่มต่อได้
  const hOn = !!h;
  useEffect(() => {
    if (!hOn || readOnly) return;
    const want = fillRowCount(viewH());
    if (lines.length < want) setLines((ls) => [...ls, ...Array.from({ length: want - ls.length }, () => ({ key: ++seq, item_id: '', item_code: '', description: '', warehouse_id: ls.at(-1)?.warehouse_id ?? null, qty: '', unit_id: null, factor: '1', unit_price: '', discount_text: '', is_free: false, return_to_stock: K.cls === 'CN' || K.cls === 'DN', vat: '1' as VatCode, project_id: h?.project_id || null }))]);
  }, [hOn, readOnly, lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => { const t = defs.data?.types.find((x) => x.id === v); set({ doc_type_id: v, ...(t?.price_type ? { price_type: t.price_type as Head['price_type'] } : {}), ...(t?.vat_rate != null ? { vat_rate: num(t.vat_rate) } : {}), ...(t?.vat_basis ? { vat_basis: (t.vat_basis === '2' ? '2' : '1') as Head['vat_basis'] } : {}) }); };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, party_id: h.party?.id, payer_employee_id: isCentral ? payer?.id ?? null : null, bill_to_customer_id: h.bill_to?.id ?? null, party_tax_branch_no: h.party_tax_branch_no || null, your_ref: h.your_ref || null,
        ref_header_id: h.ref?.id || null, ref_no: h.ref?.code || null, ref_date: supInv ? refDate || null : null, department_id: h.department_id || null, project_id: h.project_id || null, salesperson_id: h.salesperson_id || null, ship_to_id: K.party === 'customer' ? h.ship_to_id || null : null, sales_area_code: h.sales_area_code || null, ship_via_code: h.ship_via_code || null,
        credit_days: h.credit_days === '' ? null : Number(h.credit_days), price_type: h.price_type, vat_rate: h.vat_rate || '0', vat_basis: h.vat_basis, discount_text: h.discount_text || null, remark: h.remark || null,
        lines: lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id, description: l.description || null, warehouse_id: l.warehouse_id, qty: l.qty || '0', unit_id: l.unit_id, factor: l.factor || '1', unit_price: l.unit_price || '0', discount_text: l.discount_text || null, is_free: l.is_free, return_to_stock: l.return_to_stock, source_line_id: l.source_line_id ?? null, vat_code: l.vat, project_id: l.project_id ?? null, line_note: l.line_note || null, line_note_print: !!l.line_note_print })),
        delivery_date: K.order && K.cls !== 'QT' ? delivery || null : null,
        payments: pays.filter((p) => p.payment_method_id && d(p.amount || 0).gt(0)).map((p) => ({ payment_method_id: p.payment_method_id, amount: p.amount, reference_no: p.reference_no || null })),
        deposits: Object.entries(deps).filter(([, v]) => d(v || 0).gt(0)).map(([header_id, amount]) => ({ header_id, amount })),
        wht: K.cls === 'HP' ? whtsBody(whts) : [], wht_amount: K.cls === 'HS' ? whtAmt || '0' : '0' };
  };
  // ใบกำกับภาษีอย่างย่อจาก POS (docs/17 B0.4) ส่งเข้ามาทาง API เท่านั้น — แก้เอกสารที่หน้าจอคงไว้ตามเดิม
  const abbr = (cur.data as { abbr_invoices?: AbbrInv[] } | undefined)?.abbr_invoices ?? [];
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body, ...(abbr.length ? { abbr_invoices: abbr } : {}) }; };
  const save = async (andNew = false, ok: Set<number> = notFree) => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || readOnly || !can(id ? 'edit' : 'add')) return;
    // ทุกรายการต้องมีหน่วยนับ (เจ้าของ 18/11/2569) — แจ้งบรรทัดแล้วพาไปช่องหน่วย
    const used = lines.filter((l) => l.item_id);
    const miss = requiredLineIssues(used.map((l) => ({ code: l.item_code, item_type: l.item_type, unit_id: unitOf(l), qty: l.qty, warehouse_id: l.warehouse_id, need_warehouse: true })));
    if (miss.length) {
      setErr(new Error(miss[0]!.message)); setTab('lines');
      const k = used[miss[0]!.line - 1]!.key, f = miss[0]!.field;
      setTimeout(() => (document.querySelector(`td[data-cell="${f}-${k}"] select, td[data-cell="${f}-${k}"] input`) as HTMLElement | null)?.focus(), 50);
      return;
    }
    const zero = lines.find((l) => l.item_id && !l.is_free && !ok.has(l.key) && d(l.unit_price || 0).isZero() && K.cls !== 'QT');
    if (zero) { setAskFree({ key: zero.key, andNew }); return; }
    setErr(null); setBusy(true);
    const body = bodyOf()!;
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string; journal_id?: string | null; warnings?: string[] }>(`/api/v1/${K.path}/${id}`, body) : await api.post<{ id: string; doc_no: string; journal_id?: string | null; warnings?: string[] }>(`/api/v1/${K.path}`, body);
      toast(r.journal_id ? `บันทึก${K.label} ${r.doc_no} แล้ว — ลงบัญชีแล้ว` : `บันทึก${K.label} ${r.doc_no} แล้ว (ไม่ลงบัญชี)`);
      // ขายต่ำกว่าทุน (ค่าเริ่มต้นระบบขาย ข้อ 5): บันทึกแล้ว แจ้งเตือนให้ตรวจราคา
      for (const w of r.warnings ?? []) toast(`คำเตือน ${r.doc_no}: ${w}`, 'warn');
      setDirty(false); if (id) ed.lock();
      qc.invalidateQueries({ queryKey: [K.path] }); qc.invalidateQueries({ queryKey: ['doc-journal', r.id] }); qc.invalidateQueries({ queryKey: ['doc-vat'] });
      // มีภาษีซื้อ: เปิดรายการในแฟ้มภาษีซื้อให้ตรวจเลขที่/วันที่ใบกำกับทันที (แบบ Express)
      if (VAT_KIND_OF[K.cls] === 'P' && !K.order && calc && !d(calc.vat_amount).isZero() && h.vat_basis !== '2') setVatCheck(r.id);
      if (andNew) { clearForm(); ed.go(`${K.route}/new`); }
      // ใบใหม่: ไปที่ใบที่บันทึก — หน้าจอล้างฟอร์มแล้วโหลดใบนั้นจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211: เดิมล้างก่อนเปลี่ยนหน้า → ฟอร์มว่างค้าง)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
      // แสดงเอกสารตามที่บันทึกจริง (ค่าที่ระบบเติมให้ เช่น คลังหลัก) — โหลดใหม่จาก server
      else { await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); setLines([]); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  // Enter ที่บรรทัดว่าง (มีรายการแล้ว) = ถามว่าจะทำอะไรต่อ ไม่ข้ามออกจากตารางเงียบ ๆ (เจ้าของ 18/11/2569)
  const le = useLineEnd({ onSave: () => void save(), hasLines: lines.some((l) => l.item_id), onDiscard: id ? undefined : () => { clearForm(); ed.go(`${K.route}/new`); } });
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.path}/${id}/cancel`, { reason }); toast('ยกเลิกเอกสารแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.path] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), F7: K.payments ? () => setTab('pay') : undefined, 'Ctrl+F7': id && !K.order && VAT_KIND_OF[K.cls] ? () => setTab('vat') : undefined,
    'Ctrl+F10': K.cls === 'HP' ? () => setTab('wht') : id && (K.cls === 'RR' || K.cls === 'CP') ? () => setTab('whtb') : undefined, 'Alt+C': id && can('cancel') && cur.data?.doc_status !== 'C' ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(K.route), 'Ctrl+Insert': readOnly ? undefined : addLine, F6: K.orderRef && !readOnly ? () => setPickOrder(true) : K.refInvoice && !readOnly && h?.ref?.id ? () => setPickRef(true) : undefined }, [], { inFields: ['Escape'] });
  const dtCode = defs.data?.types.find((t) => t.id === h?.doc_type_id);
  // สาขาของคู่ค้าให้เลือก (สำนักงานใหญ่ + แฟ้มคู่ค้า + ที่เคยใช้)
  const pd = usePartyDetail(K.party, h?.party?.id);
  // บริษัทไม่จด VAT / บิลเจ้าหนี้กลาง (เจ้าของ 19/11/2569): VAT รวมเป็นค่าใช้จ่าย (ประเภทราคา 0) · เจ้าหนี้กลางต้องมีผู้จ่ายเงิน (พนักงาน) + พิมพ์ใบรับรองแทนใบเสร็จ
  const isCentral = K.module === 'AP' && !!h?.party?.id && h.party.id === defs.data?.central_supplier_id;
  // จด/ไม่จด VAT ตามวันที่เอกสาร (ประวัติการจดทะเบียน VAT · HANDOFF 209): ซื้อ = VAT รวมเป็นค่าใช้จ่าย · ขาย = ไม่มี VAT · เปลี่ยนวันที่ = ถามใหม่
  const ys = useYearSystem();
  const vatAt = useVatAt(h?.doc_date);
  const noVatDate = vatAt.data ? !vatAt.data.registered : null;
  const apNoVat = K.module === 'AP' && (noVatDate === true || isCentral);
  const arNoVat = K.module === 'AR' && noVatDate === true;
  const vatNote = !noVatDate ? null : readOnly && h && h.price_type !== '0' ? 'เอกสารนี้มี VAT แต่ลงวันที่ในช่วงที่บริษัทไม่ได้จดทะเบียน VAT — ตรวจสอบ (ระบบไม่แก้เอกสารเดิมให้)' : vatOffNote(vatAt.data, K.module === 'AP' ? 'AP' : 'AR', ys);
  const wasNoVat = useRef<boolean | null>(null);
  const [payer, setPayer] = useState<{ id: string; code: string; name: string } | null>(null);
  useEffect(() => { setPayer((cur.data as { payer?: { id: string; code: string; name: string } | null } | undefined)?.payer ?? null); }, [cur.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!h) setPayer(null); }, [h]);
  useEffect(() => { if ((apNoVat || arNoVat) && h && h.price_type !== '0' && !readOnly) setH((x) => x && { ...x, price_type: '0' }); }, [apNoVat, arNoVat, h?.price_type]);   // eslint-disable-line react-hooks/exhaustive-deps
  // เปลี่ยนวันที่จากช่วงไม่จด → ช่วงจด: ประเภทราคากลับเป็นค่าของประเภทเอกสาร
  useEffect(() => {
    const prev = wasNoVat.current; wasNoVat.current = noVatDate;
    if (prev === true && noVatDate === false && !isCentral && h && !readOnly && h.price_type === '0') setH((x) => x && { ...x, price_type: (dtCode?.price_type || defs.data?.price_type || '2') as Head['price_type'] });
  }, [noVatDate]);   // eslint-disable-line react-hooks/exhaustive-deps
  const branches = { data: pd.data };
  // Bill to = สาขาของลูกค้ารายเดียวกัน (เจ้าของ 18/11/2569 รอบ 2): สาขาตามแฟ้มลูกค้า + แท็บสาขา (+ เลขที่ที่เอกสารนี้ใช้อยู่)
  const masterBr = pd.data?.tax_branch_no || '00000';
  const billBr = h?.party_tax_branch_no || masterBr;
  const billOpts = [{ no: masterBr, label: `${masterBr} ${masterBr === '00000' ? 'สำนักงานใหญ่' : 'สาขา'} (ตามแฟ้ม${partyWord(K)})`, addr: '' }, ...(pd.data?.branches ?? []).map((b) => ({ no: b.branch_no, label: `${b.branch_no} ${b.name}`, addr: [b.address_1, b.address_2, b.address_3, b.zip_code].filter(Boolean).join(' ') }))];
  if (h?.party_tax_branch_no && !billOpts.some((o) => o.no === h.party_tax_branch_no)) billOpts.push({ no: h.party_tax_branch_no, label: h.party_tax_branch_no, addr: '' });
  const shipOpts = (pd.data?.ship_tos ?? []).filter((x) => !x.branch_no || x.branch_no === billBr || x.id === h?.ship_to_id);
  const needWh = (l: Line) => !!l.item_id;
  const srcOrders = useMemo(() => [...new Map(lines.filter((l) => l.source_header_id && l.source_no).map((l) => [l.source_header_id!, { id: l.source_header_id!, no: l.source_no! }])).values()], [lines]);
  const dn = useDocNo(dtCode, id ? cur.data?.doc_no : undefined, { disabled: readOnly, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  const cancelled = cur.data?.doc_status === 'C';
  const jobs = useJobs();
  const jobOn = showJob(jobs.enabled, h?.project_id, ...lines.map((l) => l.project_id));
  const docNo = id ? cur.data?.doc_no : dn.value ?? (dtCode ? `${dtCode.code}**NEW**` : '');
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone={TONE(K)} style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">{K.module === 'AR' ? 'ขาย' : 'ซื้อ'} › {K.label}</p><h1>{docNo}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={readOnly} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">{K.order ? 'บันทึกแล้ว (ไม่ลงบัญชี)' : 'ลงบัญชีแล้ว'}</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && !cancelled && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}{roBase && !cancelled && id && <Pill tone="d">{cur.data?.is_opening ? 'ยอดยกมา — แก้ที่เมนูคงค้าง-ยกมา' : noLines ? 'ย้ายมาจากระบบเดิม — แก้ไขไม่ได้' : K.order ? `${K.module === 'AR' ? 'ส่งของ' : 'รับของ'}แล้ว — แก้ไขไม่ได้` : 'ชำระแล้ว — แก้ไขไม่ได้'}</Pill>}</span></div>
      <div className="toolbar">
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || readOnly} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || readOnly} onClick={() => save(true)}>บันทึก+ใหม่</button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกเอกสาร</button>
        {K.cls === 'QT' && id && !cancelled && <button disabled={!canSO('add')} onClick={() => setAskConvert(true)}>แปลงเป็นใบสั่งขาย</button>}
        <DocActions kind="doc" id={id} dirty={dirty} menu={K.menu} typeId={h?.doc_type_id} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route }} />
        {/* ใบเสนอราคา/ใบสั่งขาย/ใบสั่งซื้อไม่ลงบัญชี — ไม่มีปุ่มอ่านบิล/นำเข้า (เจ้าของ 22/11/2569 "เอาออก") */}
        {!K.order && !readOnly && h && <AiBillButton target={K.path} party={K.party} onApply={applyBill} />}
        {id && (cur.data as { receipt_substitute?: boolean } | undefined)?.receipt_substitute && <SubstituteReceiptButton id={id} />}
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
        {!K.order && <ImportExcelButton cls={K.cls} menu={K.menu} label={K.label} />}
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      {le.dialog}
      <ErrorBox error={err ?? cur.error} help />
      {K.cls === 'QT' && !!cur.data?.converted.length && <p className="hint">แปลงเป็นใบสั่งขายแล้ว: {cur.data.converted.map((x) => <span key={x.id}><DocLink id={x.id} no={x.doc_no} cls="SO" /> </span>)}</p>}
      {h && <div className="doc-body" data-navorder=".head-grid|.trade-foot|.table-wrap.lines" onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col">
            <Field label={`รหัส${partyWord(K)}`} req><SearchPick<{ id: string; code: string; name: string; tax_id?: string | null }> endpoint={partyEndpoint(K)} value={h.party} required disabled={readOnly} autoFocus={!id} label={(r: { name: string }) => r.name} describe={(r: { tax_id?: string | null; on_hold?: boolean }) => holdTag(K.party, r) + (r.tax_id ?? '')}
              onPick={(r: { id: string; code: string; name: string } | null) => pickParty(r)} /></Field>
            {K.party === 'customer' || (pd.data?.branches?.length ?? 0) > 0
              ? <Field label={K.party === 'customer' ? 'Bill to (สาขา)' : 'สาขาผู้ขาย'} hint={K.party === 'customer' ? 'ออกใบกำกับถึงสาขาไหนของลูกค้ารายนี้ — ลูกหนี้ยังเป็นรหัสลูกค้า · เพิ่มสาขาที่แท็บสาขาในรายละเอียดลูกค้า' : 'สาขาของผู้จำหน่ายที่ออกบิล — ภาษีซื้อใช้เลขที่และที่อยู่ของสาขานี้ · เจ้าหนี้ยังเป็นรหัสผู้จำหน่าย · เพิ่มสาขาที่แท็บสาขาในรายละเอียดผู้จำหน่าย'}><select value={billBr} disabled={readOnly || !h.party} title={billOpts.find((o) => o.no === billBr)?.addr || undefined}
                  onChange={(e) => { const no = e.target.value; const keep = (pd.data?.ship_tos ?? []).find((x) => x.id === h.ship_to_id); set({ party_tax_branch_no: no, ...(keep?.branch_no && keep.branch_no !== no ? { ship_to_id: '' } : {}) }); }} aria-label="Bill to (สาขา)">
                  {billOpts.map((o) => <option key={o.no} value={o.no}>{o.label}</option>)}</select></Field>
              : <Field label="สาขา#"><BranchPick value={h.party_tax_branch_no} options={branches.data?.tax_branches} disabled={readOnly} onChange={(v) => set({ party_tax_branch_no: v })} /></Field>}
            <PartyAddress kind={K.party} party={h.party} saved={savedPartyOf(cur.data)} branchNo={billBr} />
            {h.bill_to && <p className="hint party-addr-note">Bill to เดิมจากข้อมูลที่ย้ายมา (ลูกค้าอีกราย) — คงไว้ตามเอกสาร · เอกสารใหม่ใช้ Bill to เป็นสาขาของลูกค้ารายเดียวกัน</p>}
            {K.party === 'customer' && <Field label="สถานที่ส่งของ" hint="ของสาขาที่ออกบิล — เพิ่มที่แท็บสถานที่ส่งสินค้าในรายละเอียดลูกค้า"><select value={h.ship_to_id} disabled={readOnly || !h.party} onChange={(e) => set({ ship_to_id: e.target.value })} aria-label="สถานที่ส่งของ"><option value="">— ที่อยู่ตาม Bill to —</option>{shipOpts.map((x) => <option key={x.id} value={x.id}>{x.code} {[x.address_1, x.address_2].filter(Boolean).join(' ')}</option>)}</select></Field>}
            <Field label={K.refInvoice && K.module === 'AP' ? 'เลขที่ใบลด/เพิ่มหนี้ของผู้จำหน่าย' : 'อ้างอิง'} hint={K.refInvoice && K.module === 'AP' ? 'เข้าแฟ้มภาษีซื้อ — ว่าง = ใช้เลขที่เอกสาร' : srcOrders.length ? <>{K.orderRef === 'SO' ? 'ใบสั่งขายที่อ้าง:' : 'ใบสั่งซื้อที่อ้าง:'} {srcOrders.map((o) => <span key={o.id}><DocLink id={o.id} no={o.no} cls={K.orderRef} keep={dirty} /> </span>)}</> : undefined}><input value={h.your_ref} maxLength={30} disabled={readOnly} onChange={(e) => set({ your_ref: e.target.value })} /></Field>
            {supInv && <Field label="เลขที่ใบกำกับ/บิลผู้จำหน่าย / ลงวันที่" hint="เข้าแฟ้มภาษีซื้อ — ว่าง = ใช้เลขที่/วันที่เอกสาร"><div className="pair" style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px' }}><input value={h.ref?.code ?? ''} maxLength={30} disabled={readOnly} onChange={(e) => set({ ref: e.target.value ? { id: '', code: e.target.value } : null })} aria-label="เลขที่ใบกำกับผู้จำหน่าย" /><DateInput value={refDate} disabled={readOnly} onChange={(v) => { setRefDate(v); setDirty(true); }} /></div></Field>}
            {K.refInvoice && <Field label="เลขที่ใบกำกับที่อ้างถึง" req hint={h.ref?.id ? <>เปิดใบกำกับ <DocLink id={h.ref.id} no={h.ref.code} keep={dirty} /></> : undefined}><SearchPick<{ id: string; doc_no: string; party_name: string; net_amount: string }> required endpoint={`/api/v1/${K.module === 'AR' ? 'sales-invoices' : 'purchase-invoices'}`} params={h.party ? { party_id: h.party.id, status: 'N' } : undefined} value={h.ref} disabled={readOnly || !h.party}
              codeOf={(r: { doc_no: string }) => r.doc_no} label={(r: { party_name: string; net_amount: string }) => `${r.party_name} ${fmt(r.net_amount)}`} onPick={(r: { id: string; doc_no: string } | null) => set({ ref: r ? { id: r.id, code: r.doc_no } : null })} placeholder={h.party ? 'พิมพ์เลขที่ใบกำกับ' : `เลือก${partyWord(K)}ก่อน`} /></Field>}
          </div>
          <div className="col">
            
            {dn.field}
            <Field label="วันที่" req><DateInput value={h.doc_date} disabled={readOnly} onChange={(v) => set({ doc_date: v })} /></Field>
            {K.order && K.cls !== 'QT' && <Field label={K.cls === 'SO' ? 'ส่งของวันที่' : 'รับของวันที่'}><DateInput value={delivery || h.doc_date} disabled={readOnly} onChange={(v) => { setDelivery(v); setDirty(true); }} /></Field>}
            {!K.payments && <Field label={K.cls === 'QT' ? 'กำหนดยืนราคา (วัน) / ครบกำหนด' : 'เครดิต (วัน) / ครบกำหนด'} hint={K.cls === 'QT' ? '0 = ไม่กำหนด ใช้อ้างซ้ำเป็นแม่แบบได้' : undefined}><div className="pair"><input type="number" min={0} value={h.credit_days} disabled={readOnly} onChange={(e) => set({ credit_days: e.target.value })} aria-label="เครดิต" /><span className="muted small" style={{ alignSelf: 'center' }}><DateText v={dueDate(h.doc_date, Number(h.credit_days || 0))} /></span></div></Field>}
            <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={readOnly} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
            {jobOn && <Field label="Job/โครงการ" hint="ค่าเริ่มต้นของทุกบรรทัด — แก้รายบรรทัดได้"><AddWrap kind="job"><JobSelect value={h.project_id} disabled={readOnly} onChange={(v) => { setLines((ls) => followHeadJob(ls, h.project_id, v)); set({ project_id: v ?? '' }); }} /></AddWrap></Field>}
            {K.module === 'AR' && <Field label="พนักงานขาย"><AddWrap kind="slm"><select value={h.salesperson_id} disabled={readOnly} onChange={(e) => set({ salesperson_id: e.target.value })}><option value="">—</option>{slms.data?.filter((x) => x.status === 'A' || x.id === h.salesperson_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></AddWrap></Field>}
            {K.module === 'AR' && <Field label="เขตการขาย"><LkSelect table="40" rows={lk.data?.['40']} value={h.sales_area_code} disabled={readOnly} onChange={(v) => set({ sales_area_code: v })} /></Field>}
            <Field label="ขนส่งโดย"><LkSelect table="41" rows={lk.data?.['41']} value={h.ship_via_code} disabled={readOnly} onChange={(v) => set({ ship_via_code: v })} /></Field>
            <Field label="ประเภทราคา"><select value={h.price_type} disabled={readOnly || apNoVat || arNoVat} onChange={(e) => set({ price_type: e.target.value as Head['price_type'] })}><option value="0">0 ยกเว้นภาษี</option><option value="1">1 รวมภาษีแล้ว</option><option value="2">2 แยก VAT</option></select></Field>
            {(apNoVat || arNoVat) && <p className="hint party-addr-note vat-off-note">{isCentral ? 'บิลไม่มีชื่อผู้ขาย (เจ้าหนี้กลาง) — ใบรับรองแทนใบเสร็จรับเงิน: ไม่ใช่ใบกำกับภาษี VAT รวมเป็นค่าใช้จ่าย ไม่หัก ณ ที่จ่าย' : vatNote}</p>}
            {isCentral && <Field label="ผู้จ่ายเงิน (พนักงาน)" hint="พนักงานที่จ่ายเงินจริงและลงชื่อในใบรับรองแทนใบเสร็จรับเงิน — จากทะเบียนพนักงาน (ระบบเงินเดือน)"><SearchPick<{ id: string; code: string; name: string; position?: string | null }> endpoint="/api/v1/payers" value={payer} required disabled={readOnly}
              label={(r: { name: string }) => r.name} describe={(r: { position?: string | null }) => r.position ?? ''} onPick={(r: { id: string; code: string; name: string } | null) => { setPayer(r ? { id: r.id, code: r.code, name: r.name } : null); setDirty(true); }} aria-label="ผู้จ่ายเงิน" /></Field>}
            {K.module === 'AP' && !K.order && <Field label="ภาระภาษีซื้อ" hint="บริการ: เกณฑ์เงินสด = ภาษีซื้อเกิดเมื่อจ่ายเงิน"><select value={h.vat_basis} disabled={readOnly} onChange={(e) => set({ vat_basis: e.target.value as '1' | '2' })}><option value="1">เกณฑ์สิทธิ</option><option value="2">เกณฑ์เงินสด</option></select></Field>}
            {K.module === 'AR' && !K.order && <Field label="ภาระภาษีขาย" hint="บริการ/ผ่อนชำระ เลือกเกณฑ์เงินสดได้"><select value={h.vat_basis} disabled={readOnly} onChange={(e) => set({ vat_basis: e.target.value as '1' | '2' })}><option value="1">เกณฑ์สิทธิ</option><option value="2">เกณฑ์เงินสด</option></select></Field>}
          </div>
        </div>
        {!id && !readOnly && <HoldNote party={K.party} partyId={h.party?.id} cls={K.cls} />}
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: 'รายการสินค้า', badge: lines.filter((l) => l.item_id).length || undefined }, ...(K.payments ? [{ key: 'pay', label: `${K.module === 'AR' ? 'รับ' : 'จ่าย'}ชำระด้วยวิธีอื่น`, badge: pays.length || undefined }] : []),
          ...(canDeposit ? [{ key: 'deposit', label: 'หักเงินมัดจำ', badge: Object.keys(deps).length || undefined }] : []),
          ...(K.order && K.cls !== 'QT' && id ? [{ key: 'delivered', label: K.module === 'AR' ? 'ส่งแล้ว / ยกเลิกยอด' : 'รับแล้ว / ยกเลิกยอด', badge: cur.data?.deliveries.length || undefined }] : []),
          ...(id && !K.payments && !K.order ? [{ key: 'settle', label: `รายการ${K.module === 'AR' ? 'รับ' : 'จ่าย'}ชำระ`, badge: cur.data?.settlements.length || undefined }] : []),
          ...(K.cls === 'HP' ? [{ key: 'wht', label: 'ภาษีหัก ณ ที่จ่าย', badge: whts.length || undefined }] : []), ...(id && !K.order && VAT_KIND_OF[K.cls] ? [{ key: 'vat', label: vatTabLabel(K.cls) }] : []),
          ...(id && (K.cls === 'RR' || K.cls === 'CP') ? [{ key: 'whtb', label: 'รายการภาษีหัก ณ ที่จ่าย' }] : []), ...(!K.order ? [{ key: 'gl', label: id && readOnly ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }] : []), fileTab]} />
        {tab === 'lines' && noLines && <div className="notebox">เอกสารนี้ย้ายมาจากระบบเดิมโดยไม่มีรายการสินค้า (ระบบเดิมเก็บเฉพาะยอดเงิน) — แสดงยอดตามเอกสาร · แก้ไขไม่ได้ ยกเลิกหรือดูการลงบัญชีได้ตามปกติ</div>}
        {tab === 'lines' && <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th style={{ width: 28 }}>#</th><th style={{ width: 150 }}>รหัส</th><th style={{ minWidth: 160 }}>รายละเอียด</th><th style={{ width: 66 }} title="คลัง (แสดงรหัส)">คลัง</th><th className="r" style={{ width: 70 }}>จำนวน</th><th style={{ width: 72 }}>หน่วย</th><th className="r" style={{ width: 96 }}>ราคา/หน่วย</th><th style={{ width: 70 }}>ส่วนลด</th>{jobOn && <th style={{ width: 72 }} title="Job/โครงการ (ไม่บังคับ) — ค่าเริ่มต้นจากหัวเอกสาร">Job</th>}<th style={{ width: 26 }} title="ของแถม">F</th><th style={{ width: 76 }} title="ประเภท VAT รายบรรทัด: 1 = มี VAT · 0 = ยกเว้น VAT · 2 = อัตรา 0% (ค่าเริ่มต้นตามแฟ้มสินค้า แก้ที่เอกสารได้)">VAT</th>{(K.cls === 'CN' || K.cls === 'DN') && <th style={{ width: 36 }} title={K.cls === 'CN' ? 'รับคืนสินค้า' : 'ส่งคืนสินค้า'}>R</th>}<th className="r" style={{ width: 104 }}>จำนวนเงิน</th>{K.order && K.cls !== 'QT' && id && <th className="r" style={{ width: 90 }}>ค้าง{K.module === 'AR' ? 'ส่ง' : 'รับ'}</th>}<th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="muted">{i + 1}</td>
                  <td><SearchPick endpoint="/api/v1/item-search" params={{ module: K.module }} value={l.item_id ? { id: l.item_id, code: l.item_code } : null} disabled={readOnly} label={(r: ItemHit) => r.name_th} onPick={(r: ItemHit | null) => pickItem(l.key, r)}
                    required={!lines.some((x) => x.item_id && x.key !== l.key)} onEmptyEnter={le.onEmptyEnter} onEmptyEscape={le.onEmptyEscape} aria-label={`รหัสสินค้า ${i + 1}`} /></td>
                  <td><div className="desc-cell"><input value={l.description} title={l.description || undefined} maxLength={200} disabled={readOnly} onChange={(e) => setLine(l.key, { description: e.target.value })} aria-label="รายละเอียด" /><LineNoteButton note={l.line_note} print={l.line_note_print} disabled={readOnly} label={l.item_code} onChange={(v) => setLine(l.key, v)} /></div><LineNotePreview note={l.line_note} print={l.line_note_print} />{l.source_no && <span className="small muted">อ้าง <DocLink id={l.source_header_id} no={l.source_no} cls={K.orderRef} keep={dirty} /></span>}</td>
                  <td data-cell={`warehouse-${l.key}`} className={cx(needWh(l) && !l.warehouse_id && !readOnly && 'cell-err')}><LkSelect byId table="21" rows={lk.data?.WH} value={l.warehouse_id} disabled={readOnly} onChange={(v) => setLine(l.key, { warehouse_id: v || null })} aria-label="คลัง" data-required={needWh(l) ? 'คลัง' : undefined} /></td>
                  <td data-cell={`qty-${l.key}`} className={cx(!!l.item_id && !Number(l.qty || 0) && !readOnly && 'cell-err')}><NumInput neg value={l.qty} disabled={readOnly} onChange={(v) => setLine(l.key, { qty: v })} aria-label="จำนวน" data-required={l.item_id ? 'จำนวน' : undefined} /></td>
                  <td data-cell={`unit-${l.key}`} className={cx(!readOnly && lineUnitMissing({ ...l, unit_id: unitOf(l) }) && 'cell-err')} title={!readOnly && lineUnitMissing({ ...l, unit_id: unitOf(l) }) ? 'ต้องมีหน่วยนับ — เลือกหน่วย' : undefined}><LkSelect byId table="20" rows={lk.data?.UNIT} value={readOnly ? l.unit_id : unitOf(l)} disabled={readOnly} onChange={(v) => setLine(l.key, { unit_id: v || null })} aria-label="หน่วย" data-required={l.item_id ? 'หน่วย' : undefined} data-required-hint={UNIT_ENTER_HINT} /></td>
                  <td><NumInput places={2} value={l.unit_price} disabled={readOnly || l.is_free} onChange={(v) => setLine(l.key, { unit_price: v })} aria-label="ราคาต่อหน่วย" /></td>
                  <td><DiscountInput value={l.discount_text} disabled={readOnly} label="ส่วนลด" base={d(l.qty || 0).times(d(l.unit_price || 0)).toFixed(2)} onChange={(v) => setLine(l.key, { discount_text: v })} /></td>
                  {jobOn && <td><JobSelect value={l.project_id} disabled={readOnly} label={`Job บรรทัด ${i + 1}`} onChange={(v) => setLine(l.key, { project_id: v })} /></td>}
                  <td className="c"><input type="checkbox" checked={l.is_free} disabled={readOnly} onChange={(e) => setLine(l.key, { is_free: e.target.checked })} aria-label="ของแถม" /></td>
                  <td><select value={h.price_type === '0' ? '0' : l.vat} disabled={readOnly || h.price_type === '0'} onChange={(e) => setLine(l.key, { vat: vatOf(e.target.value) })} aria-label="ประเภท VAT" title={h.price_type === '0' ? 'ประเภทราคา 0 = ยกเว้นภาษีทั้งบิล' : '1 = มี VAT · 0 = ยกเว้น VAT · 2 = อัตรา 0%'}><option value="1">1 7%</option><option value="0">0 ยกเว้น</option><option value="2">2 0%</option></select></td>
                  {(K.cls === 'CN' || K.cls === 'DN') && <td className="c"><input type="checkbox" checked={l.return_to_stock} disabled={readOnly} onChange={(e) => setLine(l.key, { return_to_stock: e.target.checked })} aria-label="คืนสินค้า" /></td>}
                  <td><LineAmountInput amount={calc?.lines[lines.filter((x) => x.item_id).indexOf(l)]?.line_amount} qty={l.qty} price={l.unit_price} disabled={readOnly || l.is_free || !l.item_id}
                    onApply={(p) => setLine(l.key, p)} /></td>
                  {K.order && K.cls !== 'QT' && id && <td className="r num">{l.remaining != null && d(l.remaining).toString()}{l.remaining != null && d(l.remaining).gt(0) && can('cancel') && !cancelled && <button type="button" className="icon-btn" title="ยกเลิกยอดค้าง" onClick={() => setCancelLine(l)}>⊘</button>}</td>}
                  <td>{!readOnly && <button type="button" className="icon-btn" tabIndex={-1} title="ลบบรรทัด" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
            {!readOnly && <tfoot><tr><td colSpan={14}><button type="button" onClick={addLine}>+ เพิ่มบรรทัด <kbd>Ctrl+Ins</kbd></button>{K.orderRef && <> <button type="button" disabled={!h.party} onClick={() => setPickOrder(true)}>อ้าง{K.orderRef === 'SO' ? 'ใบสั่งขาย' : 'ใบสั่งซื้อ'} <kbd>F6</kbd></button></>}{K.refInvoice && <> <button type="button" disabled={!h.ref?.id} title={h.ref?.id ? '' : 'เลือกเลขที่ใบกำกับที่อ้างถึงก่อน'} onClick={() => setPickRef(true)}>เลือกรายการจากใบกำกับเดิม <kbd>F6</kbd></button></>} <span className="hint">ราคาตาม{K.module === 'AR' ? 'ตารางราคาของลูกค้า' : 'ราคาทุนมาตรฐาน'} — แก้ได้ · ของแถมติ๊ก F</span></td></tr></tfoot>}
          </table>
        </div>}
        {tab === 'pay' && <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th>วิธีชำระ</th><th className="r" style={{ width: 150 }}>จำนวนเงิน</th><th style={{ width: 200 }}>เลขที่อ้างอิง/เช็ค</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.key}>
                  <td><select value={p.payment_method_id} disabled={readOnly} onChange={(e) => { setPays((ps) => ps.map((x) => (x.key === p.key ? { ...x, payment_method_id: e.target.value } : x))); setDirty(true); }} aria-label="วิธีชำระ"><option value="">— เลือก —</option>{methods.data?.filter((m) => m.status === 'A' || m.id === p.payment_method_id).map((m) => <option key={m.id} value={m.id}>{m.code} {m.name_th}</option>)}</select></td>
                  <td><NumInput places={2} value={p.amount} disabled={readOnly} onChange={(v) => { setPays((ps) => ps.map((x) => (x.key === p.key ? { ...x, amount: v } : x))); setDirty(true); }} aria-label="จำนวนเงิน" /></td>
                  <td><input value={p.reference_no} maxLength={30} disabled={readOnly} onChange={(e) => { setPays((ps) => ps.map((x) => (x.key === p.key ? { ...x, reference_no: e.target.value } : x))); setDirty(true); }} aria-label="เลขที่อ้างอิง" /></td>
                  <td>{!readOnly && <button type="button" className="icon-btn" tabIndex={-1} onClick={() => setPays((ps) => ps.filter((x) => x.key !== p.key))}>✕</button>}</td>
                </tr>
              ))}
              {!pays.length && <tr><td colSpan={4} className="empty">{K.module === 'AR' ? 'รับ' : 'จ่าย'}เป็นเงินสดทั้งหมด</td></tr>}
            </tbody>
            <tfoot><tr><td>{!readOnly && <button type="button" onClick={() => setPays((ps) => [...ps, { key: ++seq, payment_method_id: '', amount: cashLeft.gt(0) ? cashLeft.toFixed(2) : '', reference_no: '' }])}>+ เพิ่มวิธีชำระ</button>} เงินสด <b><Money v={cashLeft.toFixed(2)} /></b></td><td className="r"><b><Money v={payTotal.toFixed(2)} /></b></td><td colSpan={2} /></tr></tfoot>
          </table>
        </div>}
        {tab === 'settle' && cur.data && <table className="grid"><thead><tr><th>เลขที่</th><th>วันที่</th><th className="r">จำนวนเงิน</th><th>สถานะ</th></tr></thead>
          <tbody>{cur.data.settlements.map((s) => <tr key={s.id}><td><DocLink id={s.id} no={s.doc_no} cls={s.doc_class} /></td><td><DateText v={s.doc_date} /></td><td className="r"><Money v={s.amount} /></td><td>{s.doc_status === 'C' ? 'ยกเลิก' : ''}</td></tr>)}
            {!cur.data.settlements.length && <tr><td colSpan={4} className="empty">ยังไม่มีการชำระ · ค้างชำระ <Money v={cur.data.outstanding} /></td></tr>}</tbody>
          {stK && K.cls !== stK.neg && cur.data.doc_status !== 'C' && d(String(cur.data.outstanding ?? 0)).gt(0) && canSettle('add') && h?.party && !dirty &&
            <tfoot><tr><td colSpan={4}><button type="button" className="primary" data-testid="settle-now" onClick={() => nav(`${stK.route}/new`, { state: { settleBill: { id, party: h.party } } })}>
              ＋ {K.module === 'AR' ? 'รับชำระบิลนี้' : 'จ่ายชำระบิลนี้'}</button> <span className="muted small">เปิดใบ{stK.label}ใหม่ ติ๊กบิลนี้ไว้ให้ — เพิ่มบิลอื่นของ{K.module === 'AR' ? 'ลูกค้า' : 'ผู้จำหน่าย'}รายนี้ได้ (F5)</span></td></tr></tfoot>}</table>}
        {tab === 'delivered' && cur.data && <div>
          <table className="grid"><thead><tr><th>เอกสาร</th><th>วันที่</th><th>บรรทัดใบสั่ง</th><th>รหัส</th><th className="r">จำนวน</th></tr></thead>
            <tbody>{cur.data.deliveries.map((x, i) => <tr key={i}><td><DocLink id={x.id} no={x.doc_no} cls={x.doc_class} /></td><td><DateText v={x.doc_date} /></td><td>{x.order_line_no}</td><td className="mono">{x.item_code}</td><td className="r">{d(x.qty).toString()}</td></tr>)}
              {!cur.data.deliveries.length && <tr><td colSpan={5} className="empty">ยังไม่มีบิลที่อ้างใบสั่งนี้</td></tr>}</tbody></table>
          {cur.data.cancels.length > 0 && <table className="grid"><thead><tr><th>บรรทัด</th><th className="r">ยกเลิกยอด</th><th>เหตุผล</th><th>วันที่ยกเลิก</th></tr></thead>
            <tbody>{cur.data.cancels.map((x) => <tr key={x.id}><td>{x.line_no}</td><td className="r">{d(x.cancelled_qty).toString()}</td><td>{x.cancel_reason_code}</td><td><DateText v={x.cancel_date} /></td></tr>)}</tbody></table>}
        </div>}
        {tab === 'deposit' && canDeposit && <div className="table-wrap lines">
          {!h.party ? <p className="empty">เลือก{partyWord(K)}ก่อน</p> : <table className="grid">
            <thead><tr><th style={{ width: 36 }} /><th style={{ width: 140 }}>ใบมัดจำ</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 120 }}>ประเภทราคา</th><th className="r" style={{ width: 130 }}>ยอดมัดจำ</th><th className="r" style={{ width: 130 }}>คงเหลือ</th><th className="r" style={{ width: 150 }}>หักในบิลนี้</th></tr></thead>
            <tbody>
              {depOpen.data?.rows.map((o) => {
                const on = deps[o.header_id] !== undefined;
                const bad = o.price_type !== h.price_type;
                return (
                  <tr key={o.header_id} className={cx(on && 'picked')}>
                    <td className="c"><input type="checkbox" checked={on} disabled={readOnly || (bad && !on)} onChange={(e) => { setDeps((m) => { const n = { ...m }; if (e.target.checked) n[o.header_id] = num(o.outstanding); else delete n[o.header_id]; return n; }); setDirty(true); }} aria-label={`หักมัดจำ ${o.doc_no}`} /></td>
                    <td><DocLink id={o.header_id} no={o.doc_no} cls={K.module === 'AR' ? 'AI' : 'AE'} keep={dirty} /></td><td><DateText v={o.doc_date} /></td><td>{o.price_type}{bad && <span className="bad small"> ไม่ตรงกับบิล</span>}</td>
                    <td className="r"><Money v={o.amount} /></td><td className="r"><Money v={o.outstanding} /></td>
                    <td>{on && <MoneyInput value={deps[o.header_id]} disabled={readOnly} onChange={(v) => { setDeps((m) => ({ ...m, [o.header_id]: v })); setDirty(true); }} aria-label={`ยอดหักมัดจำ ${o.doc_no}`} />}</td>
                  </tr>
                );
              })}
              {depOpen.data && !depOpen.data.rows.length && <tr><td colSpan={7} className="empty">ไม่มีเงินมัดจำคงเหลือของ{partyWord(K)}รายนี้</td></tr>}
            </tbody>
            <tfoot><tr><td colSpan={6} className="r">หักเงินมัดจำรวม (ตามประเภทราคาของบิล)</td><td className="r"><b><Money v={depTotal.toFixed(2)} /></b></td></tr></tfoot>
          </table>}
        </div>}
        {tab === 'wht' && K.cls === 'HP' && <WhtTable whts={whts} setWhts={setWhts} readOnly={readOnly} base={calc ? d(calc.net_amount).minus(calc.vat_amount).toFixed(2) : ''} defaults={whtDef} canAdd={!!h.party} dirty={dirty} onDirty={() => setDirty(true)} />}
        {tab === 'whtb' && id && <DocWhtList headerId={id} />}
        {tab === 'vat' && id && abbr.length > 0 && <AbbrTable rows={abbr} />}
        {tab === 'vat' && id && <DocVatTab headerId={id} cls={K.cls} vatBasis={h.vat_basis} />}
        {tab === 'gl' && <PostingTab id={id} path={K.path} editing={!readOnly} bodyOf={bodyOf} />}
        {tab === 'files' && <AttachmentsTab kind="doc" id={id} />}
        <div className="trade-foot">
          {calc && <table className="totals-table"><tbody>
            <tr><td>จำนวนเงิน</td><td className="r"><Money v={calc.amount} /></td></tr>
            <tr><td>หักส่วนลด <DiscountInput value={h.discount_text} disabled={readOnly} onChange={(v) => set({ discount_text: v })} label="ส่วนลดท้ายบิล" base={calc?.amount} style={{ width: 110 }} /></td><td className="r"><Money v={calc.discount_amount} /></td></tr>
            {d(calc.deposit_amount).gt(0) && <tr><td><a href="#deposit" onClick={(e) => { e.preventDefault(); setTab('deposit'); }}>หักเงินมัดจำ</a></td><td className="r"><Money v={calc.deposit_amount} /></td></tr>}
            {!hasItems && !noLines && depTotal.gt(0) && <tr className="muted" title="ยังไม่มีรายการสินค้า — ยอดหักเงินมัดจำจะหักจากยอดบิลเมื่อคีย์รายการ"><td><a href="#deposit" onClick={(e) => { e.preventDefault(); setTab('deposit'); }}>หักเงินมัดจำ</a> <span className="small">(หักเมื่อมีรายการ)</span></td><td className="r"><Money v={depTotal.toFixed(2)} /></td></tr>}
            {h.price_type !== '0' && d(calc.exempt_amount).gt(0) && <tr title="รายการที่เลือก VAT = 0 ยกเว้น — ไม่นำไปคิดภาษี"><td>มูลค่ายกเว้น VAT</td><td className="r"><Money v={calc.exempt_amount} /></td></tr>}
            {h.price_type !== '0' && d(calc.zero_rate_amount).gt(0) && <tr title="รายการที่เลือก VAT = 2 อัตรา 0% — ภาษี 0 บาท แสดงในรายงานภาษีขายช่องอัตราศูนย์"><td>มูลค่าอัตรา 0%</td><td className="r"><Money v={calc.zero_rate_amount} /></td></tr>}
            {h.price_type !== '0' && <tr title="ยอดที่นำไปคำนวณภาษีมูลค่าเพิ่ม (ไม่รวมรายการยกเว้น VAT)"><td>มูลค่าที่คิด VAT</td><td className="r"><Money v={calc.taxable_amount} /></td></tr>}
            <tr><td>ภาษีมูลค่าเพิ่ม <input className="r" inputMode="decimal" value={h.vat_rate} disabled={readOnly || h.price_type === '0'} onChange={(e) => set({ vat_rate: e.target.value.replace(/[^\d.]/g, '') })} aria-label="อัตราภาษี" style={{ width: 60 }} /> %</td><td className="r"><Money v={calc.vat_amount} /></td></tr>
            <tr className="grand"><td>จำนวนเงินรวมทั้งสิ้น</td><td className="r"><Money v={calc.net_amount} /></td></tr>
            {K.cls === 'HP' && <tr><td><a href="#wht" onClick={(e) => { e.preventDefault(); setTab('wht'); }}>หักภาษี ณ ที่จ่าย</a></td><td className="r"><Money v={whtTotal.toFixed(2)} blankZero /></td></tr>}
            {K.cls === 'HS' && <tr><td>ภาษีถูกหัก ณ ที่จ่าย</td><td className="r"><MoneyInput value={whtAmt} disabled={readOnly} onChange={(v) => { setWhtAmt(v); setDirty(true); }} aria-label="ภาษีถูกหัก ณ ที่จ่าย" style={{ width: 130 }} /></td></tr>}
            {K.cls === 'HS' && id && <tr><td colSpan={2} className="r"><WhtCert docId={id} wht={String(cur.data?.wht_amount ?? '')} certNo={cur.data?.wht_cert_no as string | null} certDate={cur.data?.wht_cert_date as string | null} cancelled={cur.data?.doc_status === 'C'} onSaved={() => cur.refetch()} /></td></tr>}
            {K.payments && !whtTotal.isZero() && <tr><td>ยอด{K.module === 'AR' ? 'รับ' : 'จ่าย'}จริง</td><td className="r"><b><Money v={d(calc.net_amount).minus(whtTotal).toFixed(2)} /></b></td></tr>}
            {calc.errors.length > 0 && <tr><td colSpan={2} className="bad small">{calc.errors[0]}</td></tr>}
          </tbody></table>}
          <Field label="หมายเหตุ"><textarea id="doc-remark" data-enterend="" title="Enter = ไปคีย์รายการ · Shift+Enter = ขึ้นบรรทัดใหม่" rows={2} value={h.remark} maxLength={2000} disabled={readOnly} onChange={(e) => set({ remark: e.target.value })} /></Field>
        </div>
      </div>}
      {vatCheck && <VatCheckAfterSave headerId={vatCheck} cls={K.cls} onDone={() => setVatCheck(null)} />}
      <div className="page-foot">
        {calc && h && <div className="sum-strip" aria-label="สรุปยอด"><span>รายการ <b>{lines.filter((l) => l.item_id).length}</b></span><span>จำนวนเงิน <b><Money v={calc.amount} /></b></span>{!d(calc.discount_amount).isZero() && <span>ส่วนลด <b><Money v={calc.discount_amount} /></b></span>}{h.price_type !== '0' && <span>VAT <b><Money v={calc.vat_amount} /></b></span>}<span className="grand">รวมทั้งสิ้น <b><Money v={calc.net_amount} /></b></span>{!whtTotal.isZero() && <span>หัก ณ ที่จ่าย <b><Money v={whtTotal.toFixed(2)} /></b></span>}</div>}
        <KeyHints keys={[['Enter', 'ช่องถัดไป: หัว → ท้าย (ส่วนลด VAT หมายเหตุ) → รายการ · ช่องรหัสว่าง = เลือกสินค้า'], ['Esc', 'ที่ช่องรหัสว่าง = บันทึก/ยกเลิก'], ['Shift+Enter', 'ขึ้นบรรทัดใหม่ในหมายเหตุ'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหารหัส'], ['Ctrl+Ins', 'เพิ่มบรรทัด'], ...(K.payments ? [['F7', 'ชำระโดยอื่น'] as [string, string]] : []), ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Esc', 'กลับรายการ']]} />
      </div>
      {depAsk && depOpen.data && h && <DepositAsk K={K} rows={depOpen.data.rows} priceType={h.price_type} initial={deps} onClose={() => { setDepAsk(false); afterNoDeposit(); }}
        onOk={(picks) => { setDeps(picks); if (Object.keys(picks).length) setDirty(true); setDepAsk(false); setTab('lines'); if (Object.keys(picks).length) setTimeout(focusFirstItem, 80); else afterNoDeposit(); }} />}
      {pickOrder && h?.party && <OrderPicker K={K} partyId={h.party.id} invoiceId={id} priceType={h.price_type} taken={lines.map((l) => l.source_line_id).filter((x): x is string => !!x)} onClose={() => setPickOrder(false)}
        onPick={(rows) => { setLines((ls) => [...ls.filter((l) => l.item_id), ...rows.map((r) => ({ key: ++seq, item_id: r.item_id ?? '', item_code: r.item_code ?? '', description: r.description ?? '', warehouse_id: r.warehouse_id ?? defWh(), qty: r.qty, unit_id: r.unit_id, factor: num(r.factor) || '1',
          unit_price: num(r.unit_price), discount_text: r.discount_text ?? '', is_free: r.is_free, return_to_stock: false, vat: '1' as VatCode, project_id: r.project_id ?? (h.project_id || null), source_line_id: r.line_id, source_no: r.doc_no }))]); setDirty(true); setPickOrder(false); setTab('lines'); }} />}
      {pickRef && h?.ref?.id && <RefInvoicePicker K={K} refId={h.ref.id} onClose={() => setPickRef(false)}
        onPick={(rows) => { setLines((ls) => [...ls.filter((l) => l.item_id), ...rows.map((r) => ({ key: ++seq, item_id: r.item_id, item_code: r.item_code ?? '', description: r.description ?? '', warehouse_id: r.warehouse_id ?? defWh(), qty: r.pick_qty, unit_id: r.unit_id, factor: num(r.factor) || '1',
          unit_price: r.pick_price, discount_text: '', is_free: false, return_to_stock: K.cls === 'CN' || K.cls === 'DN', vat: vatOf(r.vat_code), project_id: r.project_id ?? (h.project_id || null) }))]); setDirty(true); setPickRef(false); setTab('lines'); }} />}
      {cancelLine && <CancelLineModal K={K} headerId={id!} line={cancelLine} onClose={() => setCancelLine(null)} onDone={async () => { setCancelLine(null); await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); qc.invalidateQueries({ queryKey: [K.path] }); }} />}
      {askConvert && <Confirm title="แปลงเป็นใบสั่งขาย" text={<>สร้างใบสั่งขายจาก <b>{cur.data?.doc_no}</b> (คัดลอกลูกค้า รายการสินค้า ราคา ส่วนลด) ลงวันที่ทำงาน</>} okText="สร้างใบสั่งขาย" onClose={() => setAskConvert(false)}
        onOk={async () => { try { const r = await api.post<{ id: string; doc_no: string }>(`/api/v1/quotations/${id}/convert`, { doc_date: me?.work_date ?? todayIso() }); toast(`สร้างใบสั่งขาย ${r.doc_no} แล้ว`); setAskConvert(false); nav(`/sa/orders/${r.id}`); } catch (e) { setAskConvert(false); setErr(e); } }} />}
      {askBasis && h && <Modal title={K.module === 'AR' ? 'ภาระภาษีขาย' : 'ภาระภาษีซื้อ'} size="confirm" onClose={() => setAskBasis(false)}
        footer={<><button className="primary" autoFocus onClick={() => { set({ vat_basis: '1' }); setAskBasis(false); }}>เกณฑ์สิทธิ</button><button onClick={() => { set({ vat_basis: '2' }); setAskBasis(false); }}>เกณฑ์เงินสด</button></>}>
        <p>ภาษี{K.module === 'AR' ? 'ขาย' : 'ซื้อ'}ของสินค้าบริการในที่นี้เป็นแบบ</p>
        <p className="small muted">เกณฑ์สิทธิ = ภาษีเกิด ณ วันที่ใบกำกับ · เกณฑ์เงินสด = ภาษีเกิดเมื่อ{K.module === 'AR' ? 'รับ' : 'จ่าย'}ชำระ (แก้ภายหลังได้ที่ช่อง "ภาระภาษี")</p>
      </Modal>}
      {askFree && (() => { const l = lines.find((x) => x.key === askFree.key); return <Modal title="ไม่ได้ป้อนราคา" size="confirm" onClose={() => setAskFree(null)}
        footer={<><button onClick={() => setAskFree(null)}>ป้อนใหม่</button><button className="primary" autoFocus onClick={() => { const k = askFree.key; setAskFree(null); setLines((ls) => ls.map((x) => (x.key === k ? { ...x, is_free: true } : x))); setDirty(true); toast(`ทำเครื่องหมายของแถม ${l?.item_code ?? ''} แล้ว — กดบันทึกอีกครั้ง`); }}>ของแถม</button>
          <button onClick={() => { const ok = new Set(notFree).add(askFree.key); setNotFree(ok); const n = askFree.andNew; setAskFree(null); void save(n, ok); }}>ไม่ใช่</button></>}>
        <p>รายการ <b className="mono">{l?.item_code}</b> {l?.description} ไม่ได้ป้อนราคา — เป็นรายการ{K.module === 'AR' ? 'แถมให้ลูกค้า' : 'ที่ผู้จำหน่ายแถมให้'}ใช่หรือไม่?</p>
      </Modal>; })()}
      {askCancel && <Confirm danger title="ยกเลิกเอกสาร" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? เอกสารและใบสำคัญจะเป็นสถานะยกเลิก (ไม่ลบ)</>} okText="ยกเลิกเอกสาร" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}

/** ยกเลิกยอดค้างส่ง/ค้างรับรายบรรทัด พร้อมวันที่และเหตุผล (คู่มือหน้า 207) */
function CancelLineModal({ K, headerId, line, onClose, onDone }: { K: TradeKind; headerId: string; line: Line; onClose: () => void; onDone: () => void }) {
  const { me } = useSession();
  const table = K.module === 'AR' ? '42' : '43';   // เหตุผลการยกเลิกยอดสั่งขาย / สั่งซื้อ
  const lk = useLookups(table);
  const [qty, setQty] = useState(line.remaining ? d(line.remaining).toString() : '');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(me?.work_date ?? todayIso());
  const [err, setErr] = useState<unknown>(null);
  const ok = async () => {
    try { await api.post(`/api/v1/${K.path}/${headerId}/lines/${line.line_id}/cancel`, { qty, reason_code: reason || null, date }); toast('ยกเลิกยอดค้างแล้ว'); onDone(); } catch (e) { setErr(e); }
  };
  return (
    <Modal title={`ยกเลิกยอดค้าง — ${line.item_code}`} size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ไม่ใช่</button><button className="danger" onClick={ok}>ยกเลิกยอด</button></>}>
      <ErrorBox error={err} />
      <p>ค้าง{K.module === 'AR' ? 'ส่ง' : 'รับ'} {line.remaining ? d(line.remaining).toString() : 0} — ยกเลิกบางส่วนหรือทั้งหมดได้ ประวัติยังอยู่ในเอกสาร</p>
      <div className="form-grid">
        <Field label="จำนวนที่ยกเลิก" req><NumInput autoFocus value={qty} onChange={setQty} /></Field>
        <Field label="วันที่ยกเลิก" req><DateInput value={date} onChange={setDate} /></Field>
        <Field label="เหตุผล" wide><LkSelect table={table} rows={lk.data?.[table]} value={reason} onChange={setReason} /></Field>
      </div>
    </Modal>
  );
}

type AbbrInv = { line_no: number; pos_device_code: string; inv_from: string; inv_to: string; inv_count: number; base_amount: string; vat_amount: string; exempt_amount: string };
/** ใบกำกับภาษีอย่างย่อรายเครื่อง POS ที่รวมอยู่ในขายสดรายวัน (docs/17 B0.4) — รายงานภาษีขาย 1 บรรทัดต่อเครื่อง */
function AbbrTable({ rows }: { rows: AbbrInv[] }) {
  const total = (k: 'base_amount' | 'vat_amount' | 'exempt_amount') => rows.reduce((s, x) => s.plus(d(x[k])), d(0));
  const count = rows.reduce((s, x) => s + x.inv_count, 0);
  return (
    <div className="table-wrap lines">
      <p className="hint">ใบกำกับภาษีอย่างย่อจากเครื่อง POS ที่รวมอยู่ในเอกสารนี้ — รายงานภาษีขายแสดง 1 บรรทัดต่อเครื่อง</p>
      <table className="grid">
        <thead><tr><th>เครื่อง POS</th><th>เลขที่</th><th className="r">จำนวนใบ</th><th className="r">มูลค่าก่อน VAT</th><th className="r">ภาษีมูลค่าเพิ่ม</th><th className="r">ยกเว้น VAT</th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.line_no}><td className="mono">{x.pos_device_code}</td><td className="mono">{`${x.inv_from}–${x.inv_to}`}</td><td className="r">{x.inv_count.toLocaleString()}</td>
          <td className="r">{fmt(x.base_amount)}</td><td className="r">{fmt(x.vat_amount)}</td><td className="r">{fmt(x.exempt_amount)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={2}>รวม</td><td className="r">{count.toLocaleString()}</td><td className="r">{fmt(total('base_amount'))}</td><td className="r">{fmt(total('vat_amount'))}</td><td className="r">{fmt(total('exempt_amount'))}</td></tr></tfoot>
      </table>
    </div>
  );
}
