import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { d, docPath, DOC_CLASSES, fmt, formatDate, type XlsxCell } from '@buddy/core';
import { api } from '../api';
import { useCan, useSession } from '../session';
import { useWorkRangeState } from '../workRange';
import { cx, DateInput, DateText, ErrorBox, Money, Pill, toast, useYearSystem } from '../ui';
import { DocLink } from './DocLink';
import { downloadXlsx, tableToRows } from './ExcelExport';
import { RangePicks } from '../RangePicks';

/**
 * แท็บการเคลื่อนไหวในหน้ารายละเอียดสินค้า / ลูกค้า / ผู้จำหน่าย (HANDOFF 226 — เจ้าของ 30/11/2569)
 * ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน · แถวยอดยกมาก่อนช่วง · ยอดสะสมทุกแถว · คลิกแถว/เลขที่เปิดเอกสารนั้น · ส่งออก Excel
 */

/** ส่งออกตารางในหน้าต่างเป็น Excel (ExcelButton ของหน้ารายงานข้ามตารางในหน้าต่าง) */
function TableExcel({ table, name, cond }: { table: React.RefObject<HTMLTableElement>; name: string; cond: string }) {
  const { me } = useSession();
  const run = () => {
    const t = table.current;
    if (!t || !t.rows.length) { toast('ยังไม่มีข้อมูล', 'warn'); return; }
    const rows: XlsxCell[][] = [[{ v: me?.company?.name_th ?? '', bold: true }], [{ v: name, bold: true }], [cond], []];
    const head = rows.length + 1;
    rows.push(...tableToRows(t));
    const ncol = Math.max(...rows.map((r) => r.reduce<number>((s, c) => s + (c && typeof c === 'object' ? c.span ?? 1 : 1), 0)));
    const widths = Array.from({ length: ncol }, (_, i) => Math.min(50, Math.max(10, ...rows.slice(4).map((r) => { const c = r[i]; const v = c && typeof c === 'object' ? c.v : c; return typeof v === 'number' ? 14 : String(v ?? '').length + 2; }))));
    downloadXlsx(name, [{ name: name.slice(0, 31), rows, widths, freeze: head }]);
  };
  return <button type="button" className="export-btn" aria-label="ส่งออก Excel" onClick={run} title="ส่งออกตารางนี้เป็นแฟ้ม Excel (.xlsx)"><span aria-hidden="true">⬇</span><span className="lbl"> ส่งออก Excel</span></button>;
}

/** ชื่อประเภทเอกสาร: ประเภทเอกสารของบริษัท → ชื่อหมวด · ใบสำคัญ GL · ใบปรับปรุงการย้ายข้อมูล · ยอดยกมา */
function typeLabel(r: { doc_class: string; type_name: string | null; is_opening: boolean; migration?: boolean }) {
  if (r.migration) return 'ใบปรับปรุงการย้ายข้อมูล';
  if (r.doc_class === 'GL') return 'ใบสำคัญ (บัญชี)';
  const base = r.type_name ?? DOC_CLASSES[r.doc_class]?.label ?? r.doc_class;
  return r.is_opening ? `${base} (ยอดยกมา)` : base;
}

function RangeBar({ from, to, setFrom, setTo, children }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void; children?: React.ReactNode }) {
  return (
    <div className="toolbar move-bar">
      <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label>
      <label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------- สินค้า */
interface CardLine { doc_date: string; doc_class: string; doc_no: string; header_id: string; line_no: number; warehouse_code: string; party_name: string | null; is_opening: boolean; type_name: string | null; qty: string; value: string; balance_qty: string; balance_value: string }
interface CardResp { opening: { qty: string; value: string }; closing: { qty: string; value: string }; current: { qty: string; value: string }; in: { qty: string; value: string }; out: { qty: string; value: string };
  lines: CardLine[]; after_to: number; warehouses: Array<{ id: string; code: string; name_th: string }> }
const q2 = (v: string) => fmt(v, { places: 2 });

export function ItemMovementsTab({ itemId, code, name }: { itemId: string; code: string; name: string }) {
  const nav = useNavigate();
  const ys = useYearSystem();
  const canStock = useCan('IC.STOCK')('read');
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const [wh, setWh] = useState('');
  const table = useRef<HTMLTableElement>(null);
  const q = useQuery({ queryKey: ['item-moves', itemId, wh, from, to], placeholderData: (p) => p,
    queryFn: () => api.get<CardResp>(`/api/v1/items/${itemId}/movements`, { from, to, ...(wh ? { warehouse_id: wh } : {}) }) });
  const c = q.data;
  const whName = c?.warehouses.find((w) => w.id === wh);
  const open = (l: CardLine) => { const p = docPath(l.doc_class, l.header_id, l.is_opening); if (p) nav(p); };
  return (
    <div className="move-tab">
      <RangeBar from={from} to={to} setFrom={setFrom} setTo={setTo}>
        <label>คลัง <select value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
          <option value="">ทุกคลัง</option>{c?.warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} {w.name_th}</option>)}</select></label>
        <TableExcel table={table} name={`การเคลื่อนไหวสินค้า ${code}`} cond={`${code} ${name} · ${formatDate(from, ys)} – ${formatDate(to, ys)} · ${whName ? `คลัง ${whName.code}` : 'ทุกคลัง'}`} />
        {canStock && <button type="button" onClick={() => nav(`/ic/stock?item=${itemId}&q=${encodeURIComponent(code)}`)} title="เปิดหน้ายอดคงเหลือ / สต๊อกการ์ด เฉพาะสินค้านี้">📦 เปิดสต๊อกการ์ด</button>}
      </RangeBar>
      <ErrorBox error={q.error} />
      <div className="table-wrap" style={{ maxHeight: 'calc(52vh / var(--ui-zoom, 1))' }}>
        <table className="grid" ref={table}>
          <thead><tr><th style={{ width: 96 }}>วันที่</th><th style={{ width: 130 }}>เลขที่</th><th>ประเภทเอกสาร / ลูกค้า-ผู้จำหน่าย</th><th style={{ width: 60 }}>คลัง</th>
            <th className="r" style={{ width: 90 }}>รับเข้า (+)</th><th className="r" style={{ width: 90 }}>จ่ายออก (−)</th><th className="r" style={{ width: 100 }}>คงเหลือ</th><th className="r" style={{ width: 110 }}>มูลค่า</th><th className="r" style={{ width: 120 }}>มูลค่าคงเหลือ</th></tr></thead>
          <tbody>
            {c && <tr className="opening muted"><td colSpan={6}>{`ยอดยกมา (ก่อน ${formatDate(from, ys)})`}</td><td className="r">{q2(c.opening.qty)}</td><td /><td className="r"><Money v={c.opening.value} /></td></tr>}
            {c?.lines.map((l, i) => (
              <tr key={`${l.header_id}-${l.line_no}-${i}`} className={cx(docPath(l.doc_class, l.header_id, l.is_opening) && 'row-open')} tabIndex={0} onClick={() => open(l)} onKeyDown={(e) => e.key === 'Enter' && open(l)}>
                <td><DateText v={l.doc_date} /></td><td><DocLink id={l.header_id} no={l.doc_no} cls={l.doc_class} opening={l.is_opening} /></td><td className="small">{typeLabel(l)}{l.party_name && <div className="muted">{l.party_name}</div>}</td>
                <td className="mono">{l.warehouse_code}</td>
                <td className="r">{d(l.qty).gt(0) ? q2(l.qty) : ''}</td><td className="r">{d(l.qty).lt(0) ? q2(d(l.qty).neg().toString()) : ''}</td>
                <td className={cx('r', d(l.balance_qty).lt(0) && 'bad')}>{q2(l.balance_qty)}</td><td className="r"><Money v={l.value} /></td><td className="r"><Money v={l.balance_value} /></td>
              </tr>
            ))}
            {c && !c.lines.length && <tr><td colSpan={9} className="empty">ไม่มีการเคลื่อนไหวในช่วงนี้</td></tr>}
          </tbody>
          {c && <tfoot><tr><td colSpan={4} className="r">รวมในช่วง · คงเหลือ ณ วันที่ถึง</td><td className="r"><b>{q2(c.in.qty)}</b></td><td className="r"><b>{q2(c.out.qty)}</b></td>
            <td className={cx('r', d(c.closing.qty).lt(0) && 'bad')}><b>{q2(c.closing.qty)}</b></td><td /><td className="r"><b><Money v={c.closing.value} /></b></td></tr></tfoot>}
        </table>
      </div>
      {c && <p className="hint">
        <span>{whName ? `ยอดคงเหลือปัจจุบัน (คลัง ${whName.code})` : 'ยอดคงเหลือปัจจุบัน'}</span>{' '}<b>{q2(c.current.qty)}</b>{' '}<span>มูลค่า</span>{' '}<b><Money v={c.current.value} /></b>{' '}
        <span>{c.after_to ? `· มีอีก ${c.after_to} รายการหลังวันที่ถึง — เลื่อนวันที่ถึงเพื่อดู` : '— ตรงกับยอดคงเหลือในแท็บรายละเอียด'}</span>{' '}
        <span>· จำนวนเป็นหน่วยนับย่อย · ไม่แสดงเอกสารที่ยกเลิก · คลิกแถวเพื่อเปิดเอกสาร</span>
      </p>}
    </div>
  );
}

/* ---------------------------------------------------------------- ลูกค้า / ผู้จำหน่าย */
interface PartyLine { kind: 'bill' | 'pay' | 'info'; id: string; doc_class: string; doc_no: string; doc_date: string; is_opening: boolean; migration: boolean; type_name: string | null;
  amount: string; increase: string | null; decrease: string | null; balance: string; outstanding: string | null; deposit_left: string | null }
interface PartyResp { opening: string; closing: string; current: string; increase: string; decrease: string; after_to: number; lines: PartyLine[] }

export function PartyMovementsTab({ mod, id, code }: { mod: 'AR' | 'AP'; id: string; code: string }) {
  const nav = useNavigate();
  const ys = useYearSystem();
  const ar = mod === 'AR';
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const table = useRef<HTMLTableElement>(null);
  const q = useQuery({ queryKey: ['party-moves', mod, id, from, to], placeholderData: (p) => p,
    queryFn: () => api.get<PartyResp>(`/api/v1/${ar ? 'customers' : 'suppliers'}/${id}/movements`, { from, to }) });
  const c = q.data;
  const open = (l: PartyLine) => { const p = docPath(l.doc_class, l.id, l.is_opening); if (p) nav(p); else nav(`/doc/${l.id}`); };
  const status = (l: PartyLine) => {
    if (l.kind === 'bill') return l.outstanding !== null && d(l.outstanding).isZero() ? <Pill tone="n">ชำระครบ</Pill> : <span className="small">ค้าง <Money v={l.outstanding} /></span>;
    if (l.kind === 'info') return <span className="small muted">{l.deposit_left !== null && <><span>มัดจำคงเหลือ</span> <Money v={l.deposit_left} /> · </>}<span>ไม่กระทบยอดค้าง</span></span>;
    return null;
  };
  return (
    <div className="move-tab">
      <RangeBar from={from} to={to} setFrom={setFrom} setTo={setTo}>
        <TableExcel table={table} name={`รายการเคลื่อนไหว${ar ? 'ลูกค้า' : 'ผู้จำหน่าย'} ${code}`} cond={`${code} · ${formatDate(from, ys)} – ${formatDate(to, ys)}`} />
      </RangeBar>
      <ErrorBox error={q.error} />
      <div className="table-wrap" style={{ maxHeight: 'calc(52vh / var(--ui-zoom, 1))' }}>
        <table className="grid" ref={table}>
          <thead><tr><th style={{ width: 96 }}>วันที่</th><th style={{ width: 140 }}>เลขที่</th><th>ประเภทเอกสาร</th><th className="r" style={{ width: 120 }}>จำนวนเงิน</th>
            <th className="r" style={{ width: 120 }}>{ar ? 'เพิ่มยอดค้าง (เดบิต)' : 'เพิ่มยอดค้าง (เครดิต)'}</th><th className="r" style={{ width: 120 }}>{ar ? 'ลดยอดค้าง (เครดิต)' : 'ลดยอดค้าง (เดบิต)'}</th>
            <th className="r" style={{ width: 130 }}>ยอดค้างสะสม</th><th style={{ width: 170 }}>สถานะ</th></tr></thead>
          <tbody>
            {c && <tr className="opening muted"><td colSpan={6}>{`ยอดยกมา (ก่อน ${formatDate(from, ys)})`}</td><td className="r"><Money v={c.opening} /></td><td /></tr>}
            {c?.lines.map((l, i) => (
              <tr key={`${l.id}-${i}`} className={cx('row-open', l.kind === 'info' && 'muted')} tabIndex={0} onClick={() => open(l)} onKeyDown={(e) => e.key === 'Enter' && open(l)}>
                <td><DateText v={l.doc_date} /></td><td><DocLink id={l.id} no={l.doc_no} cls={l.doc_class} opening={l.is_opening} /></td><td className="small">{typeLabel(l)}</td>
                <td className="r"><Money v={l.amount} /></td><td className="r"><Money v={l.increase} /></td><td className="r"><Money v={l.decrease} /></td>
                <td className={cx('r', d(l.balance).lt(0) && 'bad')}><Money v={l.balance} /></td><td>{status(l)}</td>
              </tr>
            ))}
            {c && !c.lines.length && <tr><td colSpan={8} className="empty">ไม่มีรายการเคลื่อนไหวในช่วงนี้</td></tr>}
          </tbody>
          {c && <tfoot><tr><td colSpan={4} className="r">รวมในช่วง · ยอดค้าง ณ วันที่ถึง</td><td className="r"><b><Money v={c.increase} /></b></td><td className="r"><b><Money v={c.decrease} /></b></td><td className="r"><b><Money v={c.closing} /></b></td><td /></tr></tfoot>}
        </table>
      </div>
      {c && <p className="hint">
        <span>ยอดค้างปัจจุบัน</span>{' '}<b><Money v={c.current} /></b>{' '}
        <span>{c.after_to ? `· มีอีก ${c.after_to} รายการหลังวันที่ถึง — เลื่อนวันที่ถึงเพื่อดู` : '— ตรงกับยอดรวมในแท็บบิลที่ค้างชำระ'}</span>{' '}
        <span>{ar ? '· ขายสด มัดจำ ใบวางบิล แสดงจำนวนเงินแต่ไม่กระทบยอดค้าง' : '· ซื้อสด มัดจำ ใบรับวางบิล แสดงจำนวนเงินแต่ไม่กระทบยอดค้าง'}</span>{' '}
        <span>· ไม่แสดงเอกสารที่ยกเลิก · คลิกแถวเพื่อเปิดเอกสาร</span>
      </p>}
    </div>
  );
}
