import { useEffect, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, fillRowCount, fmt, requiredLineIssues } from '@buddy/core';
import { api } from '../../api';
import { CancelStamp, CloseScreen, DocDelete, SourceStamp } from '../../components/DocDelete';
import { useCan } from '../../session';
import { focusAfterTable, LkSelect, SearchPick, useLookups } from '../../components/LkSelect';
import { useLineEnd } from '../../components/LineEndPrompt';
import { NumInput, Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Money, MoneyInput, navKey, PageHead, Pill, toast, useHotkeys } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { useDocEdit } from '../../components/DocEdit';
import { ReasonInput } from '../../components/ReasonInput';
import { confirmLeave } from '../../unsaved';
import { ListExportButton } from '../../components/ListExport';
import { viewH } from '../../zoom';

/** ยอดยกมาสินค้า (คู่มือ S-OB-01 ล็อตยกมา FIFO / S-OB-02 ยอดยกมารายคลัง Average) — 1 ใบ = 1 ล็อต ไม่ลงบัญชี */
const ROUTE = '/ic/opening';
const MENU = 'IC.OB';
interface Row { id: string; doc_no: string; doc_date: string; remark: string | null; net_amount: string; doc_status: string; lines: number; qty: string }
export function StockOpeningListPage() {
  const nav = useNavigate();
  const can = useCan(MENU);
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['stock-opening', q], queryFn: () => api.get<{ rows: Row[]; total: string; start_date: string | null }>('/api/v1/stock-opening', { q }), placeholderData: (p) => p });
  useHotkeys({ Insert: can('add') ? () => nav(`${ROUTE}/new`) : undefined }, []);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="inventory">
      <PageHead eyebrow="สินค้า" title="ยอดยกมาสินค้า"
        lead={<>สินค้าที่มี ณ วันเริ่มใช้โปรแกรม{list.data?.start_date ? <> (<DateText v={list.data.start_date} />)</> : ''} — 1 ใบต่อ 1 ล็อต (FIFO: ใช้เลขที่และวันที่ของเอกสารรับเข้าเดิม · ไม่ทราบล็อต/ถัวเฉลี่ย: เลขที่ “ยอดยกมา” ใบเดียว) ·
          ไม่ลงบัญชี — ยอดบัญชีป้อนที่ บันทึกยอดยกมา (Periodic: ป้อนบัญชีสินค้าคงเหลือด้วย)</>}
        actions={<><ListExportButton api="/api/v1/stock-opening" title="ยอดยกมาสินค้า" q={q} word="ล็อต"
          cols={[{ key: 'branch_code', label: 'สาขา', optional: true }, { key: 'doc_no', label: 'เลขที่ล็อต' }, { key: 'doc_date', label: 'วันที่', type: 'date' }, { key: 'remark', label: 'หมายเหตุ', optional: true }, { key: 'lines', label: 'จำนวนรายการ', type: 'int' },
            { key: 'qty', label: 'จำนวน', type: 'qty' }, { key: 'net_amount', label: 'มูลค่า', type: 'money' }, { key: 'doc_status', label: 'สถานะ', get: (r) => (r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ') }]} />
          {can('add') && <button className="primary" onClick={() => nav(`${ROUTE}/new`)}>+ เพิ่มล็อต <kbd>Ins</kbd></button>}</>} />
      <div className="toolbar"><input type="search" autoFocus placeholder="ค้นหาเลขที่ล็อต หมายเหตุ หรือรหัส/ชื่อสินค้า" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" /></div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && <th style={{ width: 70 }}>สาขา</th>}<th style={{ width: 160 }}>เลขที่ล็อต</th><th style={{ width: 110 }}>วันที่</th><th>หมายเหตุ</th><th className="r" style={{ width: 90 }}>รายการ</th><th className="r" style={{ width: 130 }}>จำนวนรวม</th><th className="r" style={{ width: 150 }}>มูลค่ายกมา</th><th style={{ width: 90 }}>สถานะ</th></tr></thead>
          <tbody>
            {list.data?.rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${ROUTE}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${ROUTE}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono">{r.doc_no}</td><td><DateText v={r.doc_date} /></td><td>{r.remark}</td><td className="r">{r.lines.toLocaleString()}</td><td className="r">{fmt(r.qty, { places: 2 })}</td>
                <td className="r"><Money v={r.net_amount} /></td><td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ยอดยกมา</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(7) + (showBr ? 1 : 0)} className="empty">ยังไม่มียอดยกมาสินค้า — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
          {!!list.data?.rows.length && <tfoot><tr><td colSpan={(5) + (showBr ? 1 : 0)} className="r">มูลค่ายกมารวม (ไม่รวมที่ยกเลิก)</td><td className="r"><b><Money v={list.data.total} /></b></td><td /></tr></tfoot>}
        </table>
      </div>
      <KeyHints keys={[['Ins', 'เพิ่มล็อต'], ['คลิก/Enter', 'เปิดรายการ']]} />
    </div>
  );
}

interface Line { key: number; item_id: string | null; item_code: string; item_name: string; unit_code: string | null; warehouse_id: string | null; qty: string; value: string }
let seq = 0;
const blank = (wh: string | null = null): Line => ({ key: ++seq, item_id: null, item_code: '', item_name: '', unit_code: null, warehouse_id: wh, qty: '', value: '' });

export function StockOpeningFormPage() {
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(MENU);
  const denyWhy = useDenyText(MENU);
  const lk = useLookups('WH');
  const meta = useQuery({ enabled: !id, queryKey: ['stock-opening', 'meta'], queryFn: () => api.get<{ start_date: string | null }>('/api/v1/stock-opening', { limit: 1 }) });
  const cur = useQuery({ enabled: !!id, queryKey: ['stock-opening', 'one', id], staleTime: 0, queryFn: () => api.get<{ doc_no: string; doc_date: string; remark: string | null; doc_status: string; editable: boolean;
    lines: Array<{ item_id: string; item_code: string; item_name: string; unit_code: string | null; warehouse_id: string; qty: string; value: string }> }>(`/api/v1/stock-opening/${id}`) });
  const [h, setH] = useState<{ doc_no: string; doc_date: string; remark: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const br = useDocBranch(id, (cur.data as { branch_id?: string | null } | undefined)?.branch_id);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  if (!h && !id && meta.data) {
    const before = meta.data.start_date ? new Date(new Date(meta.data.start_date).getTime() - 86400000).toISOString().slice(0, 10) : '';
    setH({ doc_no: 'ยอดยกมา', doc_date: before, remark: '' }); setLines([blank(lk.data?.WH?.[0]?.id ?? null)]);
  }
  if (!h && id && cur.data) {
    const c = cur.data;
    setH({ doc_no: c.doc_no, doc_date: String(c.doc_date).slice(0, 10), remark: c.remark ?? '' });
    setLines([...c.lines.map((l) => ({ key: ++seq, item_id: l.item_id, item_code: l.item_code, item_name: l.item_name, unit_code: l.unit_code, warehouse_id: l.warehouse_id, qty: d(l.qty).toString(), value: d(l.value).toFixed(2) })),
      ...(c.editable && can('edit') && c.lines.length < 300 ? [blank(c.lines[c.lines.length - 1]?.warehouse_id ?? null)] : [])]);
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setLines([]); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); }, reset: clearForm });
  const ro = roBase || ed.locked;
  const cancelled = cur.data?.doc_status === 'C';
  const set = (p: Partial<NonNullable<typeof h>>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  const setLine = (key: number, p: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l))); setDirty(true); };
  const pickItem = (key: number, r: { id: string; code: string; name_th: string; base_unit_code?: string | null } | null) => {
    setLines((ls) => {
      const next = ls.map((l) => (l.key === key ? { ...l, item_id: r?.id ?? null, item_code: r?.code ?? '', item_name: r?.name_th ?? '', unit_code: r?.base_unit_code ?? null } : l));
      return next[next.length - 1]!.item_id ? [...next, blank(next[next.length - 1]!.warehouse_id)] : next;
    });
    setDirty(true);
  };
  const used = lines.filter((l) => l.item_id);
  const totQ = used.reduce((s, l) => s.plus(d(l.qty || 0)), d(0)), totV = used.reduce((s, l) => s.plus(d(l.value || 0)), d(0));
  const save = async (andNew = false) => {
    if (!h || busy || ro) return;
    // ช่องที่ต้องมีของบรรทัด (เจ้าของ 18/11/2569): แจ้งบรรทัดแล้วพาไปช่องนั้น
    const miss = requiredLineIssues(used.map((l) => ({ code: l.item_code, item_type: '0', unit_id: 'base', qty: l.qty, warehouse_id: l.warehouse_id })));
    if (miss.length) { setErr(new Error(miss[0]!.message)); const k = used[miss[0]!.line - 1]!.key, f = miss[0]!.field; setTimeout(() => (document.querySelector(`td[data-cell="${f}-${k}"] select, td[data-cell="${f}-${k}"] input`) as HTMLElement | null)?.focus(), 50); return; }
    setErr(null); setBusy(true);
    const body = { branch_id: br.body, doc_no: h.doc_no, doc_date: h.doc_date, remark: h.remark || null, lines: used.map((l) => ({ item_id: l.item_id, warehouse_id: l.warehouse_id, qty: l.qty || '0', value: l.value || '0' })) };
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string }>(`/api/v1/stock-opening/${id}`, body) : await api.post<{ id: string; doc_no: string }>('/api/v1/stock-opening', body);
      toast(`บันทึกล็อต ${r.doc_no} แล้ว`); setDirty(false); if (id) ed.lock(); await qc.invalidateQueries({ queryKey: ['stock-opening'] }); qc.invalidateQueries({ queryKey: ['stock'] });
      if (andNew) { clearForm(); ed.go(`${ROUTE}/new`); }
      // ใบใหม่: ไปที่ใบที่บันทึก — ล้างฟอร์มแล้วโหลดจาก server เมื่อเลขที่ในเส้นทางเปลี่ยน (HANDOFF 211)
      else if (!id) { going = true; ed.go(`${ROUTE}/${r.id}`); }
      else { await qc.refetchQueries({ queryKey: ['stock-opening', 'one', id] }); setH(null); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  // Enter ที่บรรทัดว่าง (มีรายการแล้ว) = ถามว่าจะทำอะไรต่อ ไม่ข้ามออกจากตารางเงียบ ๆ (เจ้าของ 18/11/2569)
  // บรรทัดว่างพอดีจอ ~5 บรรทัด (เจ้าของ 18/11/2569) — บรรทัดว่างไม่บันทึก
  const hOn = !!h;
  useEffect(() => {
    if (!hOn || ro) return;
    const want = fillRowCount(viewH());
    if (lines.length < want) setLines((ls) => [...ls, ...Array.from({ length: want - ls.length }, () => blank(ls.at(-1)?.warehouse_id ?? null))]);
  }, [hOn, ro, lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const le = useLineEnd({ onSave: () => void save(), hasLines: lines.some((l) => l.item_id) });
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/stock-opening/${id}/cancel`, { reason }); toast('ยกเลิกล็อตยกมาแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: ['stock-opening'] }); qc.invalidateQueries({ queryKey: ['stock'] }); nav(ROUTE); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), 'Alt+C': id && can('cancel') && !cancelled ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(ROUTE) }, [], { inFields: ['Escape'] });
  return (
    <div className={cx('page', 'doc-fit', cancelled && 'doc-cancelled')} data-tone="inventory">
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">สินค้า › ยอดยกมาสินค้า</p><h1>{id ? cur.data?.doc_no : 'ล็อตใหม่'}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">ยอดยกมา (ไม่ลงบัญชี)</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}</span></div>
      <div className="toolbar">
        {/* + ใหม่: หน้าจอว่างเริ่มคีย์ใหม่ทุกครั้ง (ข้อกำหนดเจ้าของ 01/11/2569 — แถบเครื่องมือมาตรฐาน) */}
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${ROUTE}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่ <kbd>Ctrl+Enter</kbd></button>
        <button disabled={!id || cancelled || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกล็อต <kbd>Alt+C</kbd></button>
        <DocDelete kind="doc" id={id} docNo={cur.data?.doc_no} cancelled={cancelled} cancelUrl={`/api/v1/stock-opening/${id}/cancel`} listPath={ROUTE} canDelete={can('delete')} canCancel={can('cancel')} />
        <CloseScreen dirty={dirty} />
        <button onClick={() => ed.back(ROUTE)}>รายการ <kbd>Esc</kbd></button>
      </div>
      </div>
      {ed.dialog}
      {le.dialog}
      <ErrorBox error={err ?? cur.error} />
      {h && <div className="doc-body" onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col">
            <Field label="เลขที่เอกสาร (ล็อต)" req hint="FIFO: เลขที่เอกสารรับเข้าเดิม เช่น RR0000002 · ไม่ทราบล็อต ใส่ “ยอดยกมา”"><input className="mono" value={h.doc_no} maxLength={30} disabled={ro} autoFocus={!id} onChange={(e) => set({ doc_no: e.target.value })} /></Field>
            <Field label="หมายเหตุ"><input value={h.remark} maxLength={200} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
          </div>
          <div className="col">
            <Field label="วันที่ของล็อต" req hint="ต้องก่อนวันเริ่มใช้โปรแกรม · FIFO ตัดล็อตเก่าก่อนตามวันที่"><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
          </div>
        </div>
        <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th style={{ width: 30 }}>#</th><th style={{ width: 150 }}>รหัสสินค้า</th><th>ชื่อสินค้า</th><th style={{ width: 80 }} title="คลัง (แสดงรหัส)">คลัง</th><th className="r" style={{ width: 100 }}>จำนวนยกมา</th><th style={{ width: 70 }}>หน่วย</th><th className="r" style={{ width: 150 }}>มูลค่ายกมา</th><th className="r" style={{ width: 110 }}>ทุน/หน่วย</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="muted">{i + 1}</td>
                  <td><SearchPick endpoint="/api/v1/item-search" params={{ module: 'AP', types: '0' }} value={l.item_id ? { id: l.item_id, code: l.item_code } : null} required={!lines.some((x) => x.item_id && x.key !== l.key)} onEmptyEnter={le.onEmptyEnter} onEmptyEscape={le.onEmptyEscape} disabled={ro} label={(r: { name_th: string }) => r.name_th}
                    onPick={(r: { id: string; code: string; name_th: string; base_unit_code?: string | null } | null) => pickItem(l.key, r)} aria-label={`รหัสสินค้า ${i + 1}`} /></td>
                  <td className="small" title={l.item_name || undefined}>{l.item_name}</td>
                  <td data-cell={`warehouse-${l.key}`} className={cx(!!l.item_id && !l.warehouse_id && !ro && 'cell-err')}><LkSelect byId table="21" rows={lk.data?.WH} value={l.warehouse_id} disabled={ro} onChange={(v) => setLine(l.key, { warehouse_id: v || null })} aria-label="คลัง" data-required={l.item_id ? 'คลัง' : undefined} /></td>
                  <td data-cell={`qty-${l.key}`} className={cx(!!l.item_id && !Number(l.qty || 0) && !ro && 'cell-err')}><NumInput value={l.qty} disabled={ro} title="คิดเป็นหน่วยนับย่อย" onChange={(v) => setLine(l.key, { qty: v })} aria-label="จำนวนยกมา" data-required={l.item_id ? 'จำนวน' : undefined} /></td>
                  <td>{l.unit_code}</td>
                  <td><MoneyInput value={l.value} disabled={ro} onChange={(v) => setLine(l.key, { value: v })} aria-label="มูลค่ายกมา" /></td>
                  <td className="r muted">{l.qty && d(l.qty).gt(0) && l.value ? fmt(d(l.value).div(d(l.qty)).toFixed(4), { places: 4 }) : ''}</td>
                  <td>{!ro && l.item_id && <button className="icon" title="ลบบรรทัด" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={4} className="r">รวม {used.length.toLocaleString()} รายการ</td><td className="r"><b>{fmt(totQ.toString(), { places: 2 })}</b></td><td /><td className="r"><b><Money v={totV.toFixed(2)} /></b></td><td colSpan={2} /></tr></tfoot>
          </table>
        </div>
      </div>}
      <KeyHints keys={[['Enter', 'ช่องถัดไป · ช่องรหัสว่าง = เลือกสินค้า'], ['Esc', 'ที่ช่องรหัสว่าง = บันทึก/ยกเลิก'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหาสินค้า'], ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิก'], ['Esc', 'กลับรายการ']]} />
      {askCancel && <Confirm danger title="ยกเลิกล็อตยกมา" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? ยอดสต๊อกยกมาของล็อตนี้จะหายไป (เปลี่ยนสถานะ ไม่ลบ)</>} okText="ยกเลิกล็อต" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}
