import { useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { computeDoc, d, docPath, dueDate, fmt, docHeadCols } from '@buddy/core';
import { api } from '../../api';
import { useCan } from '../../session';
import { SearchPick } from '../../components/LkSelect';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Modal, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { DiscountInput } from '../../components/DiscountInput';
import { useDocEdit } from '../../components/DocEdit';
import { DocLink } from '../../components/DocLink';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton } from '../../components/ListExport';

/** ลูกหนี้/เจ้าหนี้คงค้างยกมา (คู่มือ S-OB-03/04) — บิลค้าง ณ วันเริ่มใช้ ไม่ลงบัญชี (ยอดบัญชีป้อนที่ บันทึกยอดยกมา) */
const KINDS = {
  ar: { api: 'ar-opening', menu: 'FI.AR.OB', label: 'ลูกหนี้คงค้าง-ยกมา', party: 'ลูกค้า', endpoint: '/api/v1/customers', route: '/fi/ar/opening', tone: 'sales', cls: 'IV' },
  ap: { api: 'ap-opening', menu: 'FI.AP.OB', label: 'เจ้าหนี้คงค้าง-ยกมา', party: 'ผู้จำหน่าย', endpoint: '/api/v1/suppliers', route: '/fi/ap/opening', tone: 'purchase', cls: 'RR' },
} as const;
type Kind = keyof typeof KINDS;

/** carried = บิลของปีที่ปิดแล้วที่ยังค้าง (เอกสารขาย/ซื้อเดิม — HANDOFF 223) แสดงเป็นยอดยกมา ดูอย่างเดียว คลิกเปิดเอกสารเดิม */
interface Row { id: string; doc_no: string; doc_date: string; due_date: string | null; ref_no: string | null; party_name: string; party_code: string | null; net_amount: string; vat_basis: string | null; doc_status: string; outstanding: string | null; carried?: boolean; doc_class?: string }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: Row) { return r.carried ? 'ยกมาจากปีที่ปิดแล้ว' : r.doc_status === 'C' ? 'ยกเลิก' : r.vat_basis === '2' ? 'ภาษีเกณฑ์เงินสด' : 'ปกติ'; }
interface MoveRow { id: string; doc_no: string; doc_date: string; party_code: string | null; party_name: string | null; net_amount: string; outstanding: string }
/** ใบที่ตัดบิลนี้ (ใบเสร็จ/ใบสำคัญจ่าย · ใบสำคัญ GL · ใบปรับปรุงการย้ายข้อมูล MIG-ADJ = migration) รวมที่ยกเลิก */
interface SettledRow { id: string; doc_class: string; doc_no: string; doc_date: string; payment_date: string | null; amount: string; doc_status: string; migration?: boolean }
const SETTLED_TYPE: Record<string, string> = { RE: 'ใบเสร็จรับเงิน', PS: 'ใบสำคัญจ่าย', GL: 'ใบสำคัญ (บัญชี)' };

/**
 * แท็บ รายการรับชำระ / รายการจ่ายชำระ ของบิลยกมา (Express S-OB-04 / S-OB-03 <F7> · HANDOFF 224): ใบที่ตัดบิลนี้ในปีต่อ ๆ มา
 * คลิกเลขที่เปิดใบนั้น (รวม MIG-ADJ และใบสำคัญ) · ใบที่ยกเลิกแล้วขีดฆ่า ไม่นับยอด · ท้ายตาราง: ยอดบิล ยอดชำระ ยอดคงค้าง ชำระเรียบร้อย
 */
function SettledTab({ kind, rows, net, outstanding, cancelled }: { kind: Kind; rows: SettledRow[]; net: string | null; outstanding: string | null; cancelled: boolean }) {
  const rp = kind === 'ar' ? 'รับ' : 'จ่าย';
  const live = rows.filter((r) => r.doc_status !== 'C');
  const paid = live.reduce((t, r) => t.plus(d(r.amount)), d(0)).toFixed(2);
  const last = live.map((r) => String(r.payment_date ?? r.doc_date).slice(0, 10)).sort().pop() ?? null;
  const done = !cancelled && !!live.length && outstanding !== null && d(outstanding).isZero();
  return (
    <section id="ob-settle" className="ob-settle">
      <Tabs active="settle" onChange={() => undefined} tabs={[{ key: 'settle', label: `รายการ${rp}ชำระ`, badge: rows.length || undefined, title: 'F7' }]} />
      <div className="table-wrap lines">
        <table className="grid">
          <thead><tr><th style={{ width: 150 }}>เลขที่</th><th>ชนิด</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 120 }}>วันที่{rp}เงิน</th><th className="r" style={{ width: 140 }}>ยอด{rp}ชำระ</th><th style={{ width: 90 }}>สถานะ</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.id}-${r.amount}`} className={cx(r.doc_status === 'C' && 'cancelled')}>
                <td><DocLink id={r.id} no={r.doc_no} cls={r.doc_class} /></td>
                <td>{r.migration ? 'ปรับปรุงการย้ายข้อมูล (Express)' : SETTLED_TYPE[r.doc_class] ?? r.doc_class}</td>
                <td><DateText v={r.doc_date} /></td><td><DateText v={r.payment_date ?? r.doc_date} /></td>
                <td className="r"><Money v={r.amount} /></td>
                <td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="empty">ยังไม่มีการ{rp}ชำระบิลนี้</td></tr>}
          </tbody>
          <tfoot>
            <tr><td colSpan={4} className="r">จำนวนเงินรวมทั้งสิ้น</td><td className="r"><Money v={net} /></td><td /></tr>
            <tr><td colSpan={4} className="r">ยอด{rp}ชำระ (ไม่รวมที่ยกเลิก)</td><td className="r"><Money v={paid} /></td><td /></tr>
            <tr><td colSpan={4} className="r">ยอดคงค้าง</td><td className="r"><b><Money v={cancelled ? '0' : outstanding} /></b></td><td>{done && <Pill tone="n">ชำระเรียบร้อย</Pill>}</td></tr>
            {done && last && <tr><td colSpan={4} className="r muted">วันที่เรียบร้อย</td><td className="r"><DateText v={last} /></td><td /></tr>}
          </tfoot>
        </table>
      </div>
      <p className="hint">คลิกเลขที่เพื่อเปิดใบนั้น · ใบที่ยกเลิกแล้วแสดงขีดฆ่า ไม่นับยอด · บิลที่ยังมีใบ{rp}ชำระ (ที่ไม่ยกเลิก) ตัดอยู่ ยกเลิก/ลบไม่ได้ — ยกเลิกใบนั้นก่อน</p>
    </section>
  );
}

/**
 * HANDOFF 223: บิลก่อนวันเริ่มใช้ที่ยังเป็นเอกสารขาย/ซื้อ (เช่น ย้ายมาจาก Express ในปีที่ปิดแล้ว) → ย้ายมาเป็นยอดยกมา
 * แสดงรายการที่จะย้ายก่อนยืนยัน · ย้ายเฉพาะบิลที่มีแต่ยอดเงิน (ไม่มีใบสำคัญ ภาษี บรรทัดสินค้า) · การรับ/จ่ายชำระเดิมติดไปกับบิล
 */
function MoveDialog({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: (n: number) => void }) {
  const K = KINDS[kind];
  const c = useQuery({ queryKey: [K.api, 'move-candidates'], queryFn: () => api.get<{ start_date: string | null; rows: MoveRow[] }>(`/api/v1/${K.api}/move-candidates`), staleTime: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const rows = c.data?.rows ?? [];
  const sum = (k: 'net_amount' | 'outstanding') => rows.reduce((t, r) => t.plus(d(r[k])), d(0)).toFixed(2);
  const go = async () => {
    if (busy || !rows.length) return;
    setBusy(true); setErr(null);
    try { const r = await api.post<{ moved: number }>(`/api/v1/${K.api}/move-to-opening`, { ids: rows.map((x) => x.id) }); onDone(r.moved); }
    catch (e) { setErr(e); setBusy(false); }
  };
  return (
    <Modal title="ย้ายบิลก่อนวันเริ่มใช้มาเป็นยอดยกมา" size="wide" onClose={onClose}
      footer={<><span className="muted" style={{ marginRight: 'auto' }}>{rows.length} ใบ · ค้างชำระ <b>{fmt(sum('outstanding'))}</b></span><button onClick={onClose}>ไม่ใช่ <kbd>Esc</kbd></button><button className="primary" disabled={busy || !rows.length} onClick={go} autoFocus>ย้าย {rows.length} ใบ</button></>}>
      <p>วันเริ่มใช้โปรแกรม <DateText v={c.data?.start_date ?? null} /></p>
      <p>บิลเหล่านี้ลงวันที่ก่อนวันเริ่มใช้โปรแกรม แต่ยังเป็นเอกสารของปีเก่า — ย้ายมาเป็นยอดยกมาของหน้านี้ (ไม่ลงบัญชี ไม่เข้าแฟ้มภาษี เหมือนบิลที่คีย์ที่หน้านี้) · รายการรับ/จ่ายชำระที่ตัดบิลไว้ยังอยู่ ยอดค้างไม่เปลี่ยน · ย้ายแล้วปีเก่าที่ไม่มีรายการอื่นลบได้ที่ รอบบัญชี</p>
      <p className="hint">ย้ายเฉพาะบิลที่มีแต่ยอดเงิน — บิลที่มีใบสำคัญ รายการภาษี หรือบรรทัดสินค้า ไม่อยู่ในรายการนี้ (ยังแสดงเป็น "ยกมาจากปีที่ปิดแล้ว")</p>
      <ErrorBox error={err ?? c.error} />
      <div className="table-wrap lines">
        <table className="grid">
          <thead><tr><th style={{ width: 130 }}>เลขที่</th><th style={{ width: 110 }}>วันที่</th><th style={{ width: 100 }}>รหัส</th><th>{K.party}</th><th className="r" style={{ width: 130 }}>จำนวนเงินรวม</th><th className="r" style={{ width: 130 }}>ค้างชำระ</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id}><td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td className="mono">{r.party_code}</td><td>{r.party_name}</td><td className="r"><Money v={r.net_amount} /></td><td className="r"><Money v={r.outstanding} /></td></tr>)}
            {c.data && !rows.length && <tr><td colSpan={6} className="empty">ไม่มีบิลที่ต้องย้าย</td></tr>}
          </tbody>
          {rows.length > 1 && <tfoot><tr><td colSpan={4} className="r">รวม</td><td className="r"><b><Money v={sum('net_amount')} /></b></td><td className="r"><b><Money v={sum('outstanding')} /></b></td></tr></tfoot>}
        </table>
      </div>
    </Modal>
  );
}
export function OpeningListPage({ kind }: { kind: Kind }) {
  const K = KINDS[kind];
  const nav = useNavigate();
  const can = useCan(K.menu);
  const [q, setQ] = useState('');
  const st = useListSort<Row>(`list:${K.api}`, [
    { key: 'branch_code', type: 'text' }, { key: 'party_code', type: 'docno' }, { key: 'party_name', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'due_date', type: 'date' }, { key: 'ref_no', type: 'docno' },
    { key: 'net_amount', type: 'money' }, { key: 'outstanding', type: 'money' },
    { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<Row>[]);
  const list = useQuery({ queryKey: [K.api, q, st.params], queryFn: () => api.get<{ rows: Row[]; total: string; carried_total: string; movable: number; start_date: string | null }>(`/api/v1/${K.api}`, { q, ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  const qc = useQueryClient();
  const [askMove, setAskMove] = useState(false);
  /** แถวยอดยกมา = หน้าจอนี้ · แถวยกมาจากปีที่ปิดแล้ว = เอกสารขาย/ซื้อเดิม */
  const open = (r: Row) => nav(r.carried ? docPath(r.doc_class, r.id) ?? K.route : `${K.route}/${r.id}`);
  useHotkeys({ Insert: can('add') ? () => nav(`${K.route}/new`) : undefined }, []);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="finance">
      <PageHead eyebrow={`การเงิน › ${kind === 'ar' ? 'ลูกหนี้' : 'เจ้าหนี้'}`} title={`บันทึกรายการ${K.label}`}
        lead={<>บิลที่ค้าง ณ วันเริ่มใช้โปรแกรม{list.data?.start_date ? <> (<DateText v={list.data.start_date} />)</> : ''} ลงวันที่ก่อนวันเริ่มใช้ · ป้อนรายใบ หรือยอดรวมของรายนั้นเป็นใบเดียว · ไม่ลงบัญชี — ยอดบัญชีป้อนที่ บันทึกยอดยกมา · รับ/จ่ายชำระได้ตามปกติ</>}
        actions={<><ListExportButton api={`/api/v1/${K.api}`} title={`บันทึกรายการ${K.label}`} q={q} status={docStatus('all')} params={st.params}
          cols={docHeadCols(kind === 'ar' ? 'ลูกค้า' : 'ผู้จำหน่าย', [{ key: 'outstanding', label: 'ค้างชำระ', type: 'money' }])} />
          {can('edit') && !!list.data?.movable && <button onClick={() => setAskMove(true)} title="บิลที่ลงวันที่ก่อนวันเริ่มใช้แต่ยังเป็นเอกสารของปีเก่า (มีแต่ยอดเงิน)">ย้ายบิลก่อนวันเริ่มใช้มาเป็นยอดยกมา ({list.data.movable})</button>}
          {can('add') && <button className="primary" onClick={() => nav(`${K.route}/new`)}>+ เพิ่มรายการ <kbd>Ins</kbd></button>}</>} />
      <div className="toolbar"><input type="search" autoFocus placeholder={`ค้นหาเลขที่ หรือ${K.party}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" /></div>
      <ErrorBox error={list.error} />
      {!d(list.data?.carried_total ?? 0).isZero() && <p className="hint">บิลของปีที่ปิดแล้วที่ยังค้าง แสดงเป็นยกมาจากปีที่ปิดแล้ว — เป็นเอกสารขาย/ซื้อเดิม ดูอย่างเดียว คลิกเพื่อเปิดเอกสารนั้น</p>}
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('party_code', 'รหัส', { style: { width: 100 } })}{st.th('party_name', K.party)}{st.th('doc_no', 'เลขที่', { style: { width: 130 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{st.th('due_date', 'ครบกำหนด', { style: { width: 110 } })}{kind === 'ap' && st.th('ref_no', 'เลขที่บิล', { style: { width: 120 } })}{st.th('net_amount', 'จำนวนเงินรวม', { className: 'r', style: { width: 140 } })}{st.th('outstanding', 'ค้างชำระ', { className: 'r', style: { width: 140 } })}{st.th('doc_status', 'สถานะ', { style: { width: 90 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} title={r.carried ? 'เอกสารของปีที่ปิดแล้วที่ยังค้าง — คลิกเปิดเอกสารเดิม' : undefined} onClick={() => open(r)} onKeyDown={(e) => e.key === 'Enter' && open(r)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.party_code}</td><td>{r.party_name}</td><td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td><DateText v={r.due_date} /></td>{kind === 'ap' && <td className="mono">{r.ref_no}</td>}
                <td className="r"><Money v={r.net_amount} /></td><td className="r"><Money v={r.outstanding} blankZero /></td><td>{r.carried ? <Pill tone="c">ยกมาจากปีที่ปิดแล้ว</Pill> : r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : r.vat_basis === '2' ? <Pill tone="c">ภาษีเกณฑ์เงินสด</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(9) + (showBr ? 1 : 0)} className="empty">ยังไม่มีรายการยกมา — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot>
            {!d(list.data.carried_total ?? 0).isZero() && <tr><td colSpan={(kind === 'ap' ? 7 : 6) + (showBr ? 1 : 0)} className="r muted">ในนี้ ยกมาจากปีที่ปิดแล้ว</td><td className="r"><Money v={list.data.carried_total} /></td><td /></tr>}
            <tr><td colSpan={(kind === 'ap' ? 7 : 6) + (showBr ? 1 : 0)} className="r">ค้างชำระรวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={list.data.total} /></b></td><td /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', 'เพิ่มรายการ'], ['คลิก/Enter', 'เปิดรายการ']]} />
      {askMove && <MoveDialog kind={kind} onClose={() => setAskMove(false)} onDone={(n) => { setAskMove(false); toast(n ? `ย้ายมาเป็น${K.label}แล้ว ${n} ใบ` : 'ไม่มีบิลที่ย้ายได้ (อาจย้ายไปแล้ว)', n ? undefined : 'warn'); void qc.invalidateQueries({ queryKey: [K.api] }); }} />}
    </div>
  );
}

export function OpeningFormPage({ kind }: { kind: Kind }) {
  const K = KINDS[kind];
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(K.menu);
  const denyWhy = useDenyText(K.menu);
  const cur = useQuery({ enabled: !!id, queryKey: [K.api, 'one', id], queryFn: () => api.get<Record<string, string | null> & { editable: boolean; settlements: SettledRow[] }>(`/api/v1/${K.api}/${id}`), staleTime: 0 });
  const br = useDocBranch(id, cur.data?.branch_id);
  // พนักงานขาย (ลูกหนี้ยกมา — รายงานลูกหนี้แยกพนักงานขาย/ค่าคอมมิชชั่นเหมือนบิลขาย) · แผนก (ทั้งสองฝั่ง)
  const slms = useQuery({ enabled: kind === 'ar', queryKey: ['salespersons'], queryFn: () => api.get<Array<{ id: string; code: string; name: string; status: string }>>('/api/v1/salespersons') });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const meta = useQuery({ enabled: !id, queryKey: [K.api, 'meta'], queryFn: () => api.get<{ start_date: string | null }>(`/api/v1/${K.api}`, { limit: 1 }) });
  type Head = { party: { id: string; code: string; name?: string | null } | null; doc_no: string; doc_date: string; ref_no: string; credit_days: string; price_type: '0' | '1' | '2'; amount: string; discount_text: string; vat_rate: string; vat_amount: string; vat_known: boolean; vat_date: string; remark: string; salesperson_id: string; department_id: string };
  const [h, setH] = useState<Head | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  if (!h && !id && meta.data) {
    const before = meta.data.start_date ? new Date(new Date(meta.data.start_date).getTime() - 86400000).toISOString().slice(0, 10) : '';
    setH({ party: null, doc_no: '', doc_date: before, ref_no: '', credit_days: '', price_type: '2', amount: '', discount_text: '', vat_rate: '7', vat_amount: '', vat_known: true, vat_date: before, remark: '', salesperson_id: '', department_id: '' });
  }
  if (!h && id && cur.data) {
    const c = cur.data;
    setH({ party: { id: (c.customer_id ?? c.supplier_id)!, code: c.party_code ?? '', name: c.party_name }, doc_no: c.doc_no ?? '', doc_date: String(c.doc_date).slice(0, 10), ref_no: c.ref_no ?? '', credit_days: c.credit_days === null ? '' : String(c.credit_days),
      price_type: (c.price_type ?? '2') as Head['price_type'], amount: d(c.amount ?? 0).toString(), discount_text: c.discount_text ?? '', vat_rate: d(c.vat_rate ?? 0).toString(), vat_amount: d(c.vat_rate ?? 0).isZero() ? d(c.vat_amount ?? 0).toString() : '',
      vat_known: c.vat_basis !== '2', vat_date: c.vat_date ? String(c.vat_date).slice(0, 10) : '', remark: c.remark ?? '', salesperson_id: c.salesperson_id ?? '', department_id: c.department_id ?? '' });
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); } , reset: clearForm });
  const ro = roBase || ed.locked;
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  const calc = h && computeDoc({ price_type: h.price_type, vat_rate: h.vat_rate || 0, discount_text: h.discount_text, lines: [{ qty: 1, unit_price: h.amount || 0 }] });
  const manualVat = !!h && d(h.vat_rate || 0).isZero() && h.vat_amount !== '';
  const vat = manualVat ? d(h!.vat_amount) : d(calc?.vat_amount ?? 0);
  const net = calc ? (manualVat ? d(calc.amount_after_discount).plus(h!.price_type === '1' ? 0 : vat) : d(calc.net_amount)) : d(0);
  const pickParty = async (p: { id: string; code: string; name: string } | null) => {
    if (!p) return set({ party: null });
    const x = await api.get<Record<string, string | null>>(`${K.endpoint}/${p.id}`);
    set({ party: p, credit_days: x.credit_days === null || x.credit_days === undefined ? '' : String(x.credit_days), discount_text: x.discount_text ?? '', ...(kind === 'ar' ? { salesperson_id: x.salesperson_id ?? '' } : {}) });
  };
  const save = async (andNew = false) => {
    if (!h || busy || ro) return;
    setErr(null); setBusy(true);
    const body = { branch_id: br.body, party_id: h.party?.id, doc_no: h.doc_no, doc_date: h.doc_date, ref_no: h.ref_no || null, credit_days: h.credit_days === '' ? null : Number(h.credit_days), price_type: h.price_type,
      amount: h.amount || '0', discount_text: h.discount_text || null, vat_rate: h.vat_rate || '0', vat_amount: manualVat ? h.vat_amount : null, vat_date: h.vat_known ? h.vat_date || h.doc_date : null, remark: h.remark || null,
      salesperson_id: kind === 'ar' ? h.salesperson_id || null : null, department_id: h.department_id || null };
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string }>(`/api/v1/${K.api}/${id}`, body) : await api.post<{ id: string; doc_no: string }>(`/api/v1/${K.api}`, body);
      toast(`บันทึก ${r.doc_no} แล้ว`); setDirty(false); if (id) ed.lock(); qc.invalidateQueries({ queryKey: [K.api] });
      if (andNew) { setH((x) => ({ ...x!, party: null, doc_no: '', ref_no: '', amount: '', vat_amount: '', remark: '' })); ed.go(`${K.route}/new`); }
      // ใบใหม่: ไปที่ใบที่บันทึก — ล้างฟอร์มแล้วโหลดจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.api}/${id}/cancel`, { reason }); toast('ยกเลิกรายการแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.api] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), 'Alt+C': id && can('cancel') && cur.data?.doc_status !== 'C' ? () => setAskCancel(true) : undefined,
    F7: id ? () => document.getElementById('ob-settle')?.scrollIntoView({ block: 'start', behavior: 'smooth' }) : undefined,
    Escape: () => ed.back(K.route) }, [], { inFields: ['Escape'] });
  const cancelled = cur.data?.doc_status === 'C';
  return (
    <div className={cx('page', cancelled && 'doc-cancelled')} data-tone={K.tone}>
      <div className="doc-title"><p className="eyebrow">การเงิน › {K.label}</p><h1>{id ? cur.data?.doc_no : 'รายการใหม่'}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">ยอดยกมา (ไม่ลงบัญชี)</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && !cancelled && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}{roBase && !cancelled && id && cur.data && (cur.data.settlements.some((s) => s.doc_status !== 'C') ? <Pill tone="d">ชำระแล้ว — แก้ไขไม่ได้</Pill> : cur.data.source_system ? <Pill tone="d">มาจากระบบอื่น — แก้ไขไม่ได้</Pill> : null)}</span></div>
      <div className="toolbar">
        {/* + ใหม่: หน้าจอว่างเริ่มคีย์ใหม่ทุกครั้ง (ข้อกำหนดเจ้าของ 01/11/2569 — แถบเครื่องมือมาตรฐาน) */}
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่ <kbd>Ctrl+Enter</kbd></button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกรายการ</button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={K.menu} del={{ cancelled, cancelUrl: `/api/v1/${K.api}/${id}/cancel`, listPath: K.route }} />
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
      </div>
      {ed.dialog}
      <ErrorBox error={err ?? cur.error} />
      {h && <div onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col">
            <Field label={`รหัส${K.party}`} req><SearchPick<{ id: string; code: string; name: string }> endpoint={K.endpoint} value={h.party} required disabled={ro} autoFocus={!id} label={(r: { name: string }) => r.name} onPick={(r: { id: string; code: string; name: string } | null) => pickParty(r)} /></Field>
            {kind === 'ap' && <Field label="เลขที่บิล" hint="ใบกำกับภาษี/เอกสารที่ผู้จำหน่ายออกให้"><input value={h.ref_no} maxLength={30} disabled={ro} onChange={(e) => set({ ref_no: e.target.value })} /></Field>}
            <Field label="หมายเหตุ"><input value={h.remark} maxLength={200} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
            {kind === 'ar' && <Field label="พนักงานขาย" hint="ค่าเริ่มต้นจากรายละเอียดลูกค้า"><AddWrap kind="slm"><select value={h.salesperson_id} disabled={ro} onChange={(e) => set({ salesperson_id: e.target.value })}><option value="">—</option>{slms.data?.filter((x) => x.status === 'A' || x.id === h.salesperson_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></AddWrap></Field>}
            <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={ro} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
          </div>
          <div className="col">
            <Field label="เลขที่เอกสาร" req hint={`ป้อนเอง ห้ามซ้ำเลขปีปัจจุบัน — แนะนำใส่ปีนำหน้า เช่น ${K.cls}67/0001`}><input className="mono" value={h.doc_no} maxLength={30} disabled={ro} onChange={(e) => set({ doc_no: e.target.value })} /></Field>
            <Field label="วันที่" req hint="ต้องก่อนวันเริ่มใช้โปรแกรม"><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
            <Field label="เครดิต (วัน) / ครบกำหนด"><div className="pair"><input type="number" min={0} value={h.credit_days} disabled={ro} onChange={(e) => set({ credit_days: e.target.value })} aria-label="เครดิต" /><span className="muted small" style={{ alignSelf: 'center' }}><DateText v={dueDate(h.doc_date, Number(h.credit_days || 0))} /></span></div></Field>
            <Field label="ประเภทราคา"><select value={h.price_type} disabled={ro} onChange={(e) => set({ price_type: e.target.value as Head['price_type'] })}><option value="0">0 ยกเว้นภาษี</option><option value="1">1 รวมภาษีแล้ว</option><option value="2">2 แยก VAT</option></select></Field>
          </div>
        </div>
        <div className="trade-foot">
          <div>
            <Field label={`ภาษี${kind === 'ar' ? 'ขาย' : 'ซื้อ'}เกิดขึ้นแล้วเมื่อ`} hint="สินค้าทั่วไป = วันที่บิล (เกณฑ์สิทธิ) · ค่าบริการ/ผ่อนชำระที่ยังไม่ได้รับ/จ่ายเงิน ติ๊กออก (เกณฑ์เงินสด — ภาษีเกิดเมื่อชำระ)">
              <label className="check"><input type="checkbox" checked={h.vat_known} disabled={ro} onChange={(e) => set({ vat_known: e.target.checked })} /> เกณฑ์สิทธิ</label>
              {h.vat_known && <DateInput value={h.vat_date || h.doc_date} disabled={ro} onChange={(v) => set({ vat_date: v })} />}
            </Field>
          </div>
          {calc && <table className="totals-table"><tbody>
            <tr><td>จำนวนเงิน</td><td><MoneyInput value={h.amount} disabled={ro} onChange={(v) => set({ amount: v })} aria-label="จำนวนเงิน" /></td></tr>
            <tr><td>หักส่วนลด <DiscountInput value={h.discount_text} disabled={ro} onChange={(v) => set({ discount_text: v })} label="ส่วนลด" base={h.amount || 0} style={{ width: 110 }} /></td><td className="r"><Money v={calc.discount_amount} /></td></tr>
            <tr><td>ภาษีมูลค่าเพิ่ม <input className="r" inputMode="decimal" value={h.vat_rate} disabled={ro || h.price_type === '0'} onChange={(e) => set({ vat_rate: e.target.value.replace(/[^\d.]/g, '') })} aria-label="อัตราภาษี" style={{ width: 60 }} /> %</td>
              <td>{d(h.vat_rate || 0).isZero() && h.price_type !== '0' ? <MoneyInput value={h.vat_amount} disabled={ro} placeholder="ป้อนภาษีเอง" onChange={(v) => set({ vat_amount: v })} aria-label="จำนวนภาษี" /> : <span className="r num" style={{ display: 'block' }}>{fmt(vat.toFixed(2))}</span>}</td></tr>
            <tr className="grand"><td>จำนวนเงินรวมทั้งสิ้น</td><td className="r"><Money v={net.toFixed(2)} /></td></tr>
            {calc.errors.length > 0 && <tr><td colSpan={2} className="bad small">{calc.errors[0]}</td></tr>}
          </tbody></table>}
        </div>
        {id && cur.data && <SettledTab kind={kind} rows={cur.data.settlements} net={cur.data.net_amount ?? null} outstanding={cur.data.outstanding ?? null} cancelled={cancelled} />}
      </div>}
      <KeyHints keys={[['Enter', 'ช่องถัดไป (ช่องสุดท้าย = ถามบันทึก)'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหารหัส'], ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ...(id ? [['F7', `รายการ${kind === 'ar' ? 'รับ' : 'จ่าย'}ชำระ`] as [string, string]] : []), ['Alt+C', 'ยกเลิก'], ['Alt+D', 'ลบ'], ['Esc', 'กลับรายการ']]} />
      {askCancel && <Confirm danger title="ยกเลิกรายการ" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? (เปลี่ยนสถานะ ไม่ลบ)</>} okText="ยกเลิกรายการ" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}
