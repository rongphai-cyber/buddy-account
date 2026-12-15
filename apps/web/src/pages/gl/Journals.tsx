import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { addMonths, todayIso, type ExportCol } from '@buddy/core';
import { api, type Book } from '../../api';
import { bookColor, bookStyle } from '../../bookColor';
import { useSession } from '../../session';
import { DocLink } from '../../components/DocLink';
import { cx, DateInput, DateText, ErrorBox, KeyHints, Money, PageHead, Pill, revealSelectedRow, Tabs, useHotkeys } from '../../ui';
import { useWorkYear } from '../../workRange';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton } from '../../components/ListExport';
import { RangePicks } from '../../RangePicks';

/** ส่งออก Excel (HANDOFF 215): 1 แถวต่อใบสำคัญ */
const JOURNAL_HEAD_COLS: ExportCol[] = [
  { key: 'branch_code', label: 'สาขา', optional: true }, { key: 'voucher_date', label: 'วันที่', type: 'date' }, { key: 'voucher_no', label: 'เลขที่ใบสำคัญ' }, { key: 'book_code', label: 'สมุด' },
  { key: 'description', label: 'คำอธิบาย' }, { key: 'reference', label: 'อ้างอิง', optional: true }, { key: 'source_doc_no', label: 'เอกสารต้นทาง', optional: true, get: (r) => (r.source_doc_no ? `${r.source_doc_class ?? ''} ${r.source_doc_no}`.trim() : null) },
  { key: 'total_debit', label: 'จำนวนเงิน', type: 'money' }, { key: 'doc_status', label: 'สถานะ', get: (r) => (r.doc_status === 'C' ? 'ยกเลิก' : r.source_header_id ? 'จากระบบอื่น' : 'ปกติ') },
];

interface Row { id: string; voucher_no: string; voucher_date: string; description: string | null; reference: string | null; total_debit: string; doc_status: string; source_module: string | null; source_header_id: string | null; book_code: string; source_doc_no: string | null; source_doc_class: string | null }

/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: Row) { return r.doc_status === 'C' ? 'ยกเลิก' : r.source_header_id ? 'จากระบบอื่น' : 'ปกติ'; }
/** ลงประจำวัน — รายการใบสำคัญ (คู่มือบทที่ 15: เลือกสมุด → รายการที่บันทึกแล้ว) */
export function JournalsPage() {
  const { me } = useSession();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const wd = me?.work_date ?? todayIso();
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (HANDOFF 174 — เดิม 2 เดือนก่อนวันทำการ) · ช่วงใน URL ใช้ก่อน · เปลี่ยนปีที่ทำงานแล้วตามปีใหม่
  const w = useWorkYear();
  const [f, setF] = useState({ book_id: sp.get('book') ?? '', from: sp.get('from') ?? w.from, to: sp.get('to') ?? w.to, q: sp.get('q') ?? '', source: 'all', status: 'all' });
  const wKey = useRef(`${w.from}|${w.to}`);
  useEffect(() => { const k = `${w.from}|${w.to}`; if (wKey.current !== k) { wKey.current = k; setF((x) => ({ ...x, from: w.from, to: w.to })); setSp((p) => { const n = new URLSearchParams(p); n.set('from', w.from); n.set('to', w.to); return n; }, { replace: true }); } }, [w.from, w.to, setSp]);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(0);
  // เรียงตามคอลัมน์ที่คลิก (HANDOFF 195 — มาตรฐานเดียวกับทุกรายการเอกสาร): ▲ → ▼ → ลำดับเดิม (วันที่ล่าสุดก่อน) · เซิร์ฟเวอร์เรียงทั้งชุดก่อนแบ่งหน้า
  const st = useListSort<Row>('list:gl-journals', [
    { key: 'branch', type: 'text', get: (r) => (r as { branch_code?: string | null }).branch_code }, { key: 'date', type: 'date', get: (r) => r.voucher_date }, { key: 'no', type: 'docno', get: (r) => r.voucher_no },
    { key: 'book', type: 'docno', get: (r) => r.book_code }, { key: 'desc', type: 'text', get: (r) => r.description }, { key: 'ref', type: 'docno', get: (r) => r.source_doc_no ?? r.reference },
    { key: 'amount', type: 'money', get: (r) => r.total_debit }, { key: 'status', type: 'label', get: statusText },
  ] satisfies SortCol<Row>[], () => { setPage(0); setSel(0); });
  const th = (k: string, label: string, cls?: string) => st.th(k, label, { className: cls });
  const books = useQuery({ queryKey: ['books'], queryFn: () => api.get<Book[]>('/api/v1/gl/books') });
  const params = { ...f, ...st.params, limit: 200, offset: page * 200 };
  const list = useQuery({ queryKey: ['journals', params], queryFn: () => api.get<{ total: number; rows: Row[] }>('/api/v1/gl/journals', params) });
  const rows = useMemo(() => st.sorted(list.data?.rows), [list.data, st.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<typeof f>) => { const n = { ...f, ...p }; setF(n); setPage(0); setSel(0); setSp({ book: n.book_id, from: n.from, to: n.to }, { replace: true }); };
  const newUrl = `/gl/journals/new${f.book_id ? `?book=${f.book_id}` : ''}`;
  const curBook = books.data?.find((b) => b.id === f.book_id);
  useHotkeys({ Insert: () => nav(newUrl), 'Alt+A': () => nav(newUrl), ArrowDown: () => { setSel((s) => Math.min(s + 1, rows.length - 1)); revealSelectedRow(); }, ArrowUp: () => { setSel((s) => Math.max(0, s - 1)); revealSelectedRow(); }, Enter: () => rows[sel] && nav(`/gl/journals/${rows[sel]!.id}`) }, [rows, sel, newUrl]);
  const total = useMemo(() => rows.filter((r) => r.doc_status === 'N').reduce((s, r) => s + Number(r.total_debit), 0), [rows]);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › ลงประจำวัน" title="สมุดรายวัน" lead="ใบสำคัญที่บันทึกเองและที่ลงบัญชีอัตโนมัติจากระบบอื่น — คลิกแถวเพื่อเปิด"
        actions={<><ListExportButton api="/api/v1/gl/journals" title="สมุดรายวัน" q={f.q} range={{ from: f.from, to: f.to }} status={docStatus(f.status)} params={st.params}
          selects={[{ param: 'book_id', label: 'สมุดรายวัน', value: f.book_id, options: [['', 'ทุกสมุดรายวัน'], ...(books.data ?? []).map((b): [string, string] => [b.id, `${b.prefix} ${b.name_th}`])] },
            { param: 'source', label: 'แหล่งที่มา', value: f.source, options: [['all', 'ทุกแหล่ง'], ['gl', 'บันทึกเองใน GL'], ['other', 'จากระบบอื่น']] }]}
          cols={JOURNAL_HEAD_COLS} />
          <button onClick={() => nav('/gl/journals/bills')} title="กล่องบิล: บิลที่ทุกคนถ่ายส่งจากมือถือ แยกโฟลเดอร์ เดือน × หมวด แล้วให้ AI ลงบัญชี">📥 กล่องบิล</button><button onClick={() => nav(`/gl/journals/ai-read${curBook ? `?book=${curBook.id}` : ''}`)} title="ให้ AI อ่านบิลหลายใบหรือทั้งโฟลเดอร์ แล้วลงบัญชีในสมุดรายวันโดยตรง (ตรวจใน Excel ก่อนนำเข้าได้)">📷 AI อ่านบิล</button><button onClick={() => nav('/gl/journals/import')} title="นำเข้าใบสำคัญจากแฟ้ม Excel (สมุดรายวันทุกเล่ม)">⬆ นำเข้า Excel</button><button className={cx('primary', curBook && 'book-btn')} style={bookStyle(bookColor(curBook))} onClick={() => nav(newUrl)} title={curBook ? `บันทึกใบสำคัญใน${curBook.name_th}` : 'บันทึกใบสำคัญ — เลือกสมุดรายวันในหน้าถัดไป'}>+ บันทึกใบสำคัญ{curBook ? ` ${curBook.prefix}` : ''} <kbd>Ins</kbd></button></>} />
      {/* สมุดรายวันเป็นแถบ: เลือกสมุดก่อน แล้ว "บันทึกใบสำคัญ" ลงสมุดนั้น */}
      <Tabs active={f.book_id} onChange={(k) => set({ book_id: k })} tabs={[{ key: '', label: 'ทุกสมุดรายวัน' }, ...(books.data ?? []).map((b) => ({ key: b.id, label: `${b.prefix} ${b.name_th}`, color: bookColor(b) }))]} />
      <div className="filters">
        <span className="inline">ตั้งแต่ <DateInput value={f.from} onChange={(v) => set({ from: v })} /></span>
        <span className="inline">ถึง <DateInput value={f.to} onChange={(v) => set({ to: v })} /></span> <RangePicks compact from={f.from} to={f.to} onChange={(r) => set({ from: r.from, to: r.to })} />
        <input className="search" placeholder="ค้นหาเลขที่ คำอธิบาย อ้างอิง" value={f.q} onChange={(e) => set({ q: e.target.value })} data-noenter />
        <select value={f.source} onChange={(e) => set({ source: e.target.value })}><option value="all">ทุกแหล่ง</option><option value="gl">บันทึกเองใน GL</option><option value="other">จากระบบอื่น</option></select>
        <select value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="all">ทุกสถานะ</option><option value="N">ปกติ</option><option value="C">ยกเลิก</option></select>
      </div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap tall">
        <table className="grid">
          <thead><tr>{showBr && th('branch', 'สาขา')}{th('date', 'วันที่')}{th('no', 'เลขที่ใบสำคัญ')}{th('book', 'สมุด')}{th('desc', 'คำอธิบาย')}{th('ref', 'อ้างอิง / เอกสารต้นทาง')}{th('amount', 'จำนวนเงิน', 'r')}{th('status', 'สถานะ')}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={cx('row-open', i === sel && 'sel', r.doc_status === 'C' && 'void')} onClick={() => nav(`/gl/journals/${r.id}`)} onMouseEnter={() => setSel(i)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono"><DateText v={r.voucher_date} /></td><td className="mono">{r.voucher_no}</td><td className="mono">{r.book_code}</td>
                <td>{r.description}</td>
                <td className="small">{r.source_doc_no ? <span>{r.source_doc_class} <DocLink id={r.source_header_id} no={r.source_doc_no} cls={r.source_doc_class} /></span> : r.reference}</td>
                <td className="r"><Money v={r.total_debit} /></td>
                <td>{r.doc_status === 'C' ? <Pill tone="c">ยกเลิก</Pill> : r.source_header_id ? <Pill tone="x">จากระบบอื่น</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {!rows.length && !list.isLoading && <tr><td colSpan={(7) + (showBr ? 1 : 0)} className="empty">ไม่มีใบสำคัญในช่วงนี้ — กด <kbd>Ins</kbd> เพื่อบันทึกใหม่</td></tr>}
          </tbody>
          {rows.length > 0 && <tfoot><tr><td colSpan={(5) + (showBr ? 1 : 0)}>รวม {list.data?.total.toLocaleString()} ใบ (หน้านี้ {rows.length})</td><td className="r"><Money v={total} /></td><td /></tr></tfoot>}
        </table>
      </div>
      {(list.data?.total ?? 0) > 200 && (
        <div className="actions"><button disabled={page === 0} onClick={() => setPage(page - 1)}>‹ ก่อนหน้า</button><span className="summary">หน้า {page + 1} / {Math.ceil((list.data?.total ?? 0) / 200)}</span><button disabled={(page + 1) * 200 >= (list.data?.total ?? 0)} onClick={() => setPage(page + 1)}>ถัดไป ›</button></div>
      )}
      <KeyHints keys={[['Ins', 'บันทึกใหม่'], ['↑↓', 'เลือก'], ['Enter', 'เปิด'], ['Alt+1–8', 'เมนูหลัก']]} />
    </div>
  );
}
