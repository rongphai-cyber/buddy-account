import { useEffect, useState } from 'react';
import { useDenyText } from '../../readonly';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, descriptionAfterPick, fillRowCount, fmt, requiredLineIssues, STOCK_KINDS, todayIso, type StockKind, docHeadCols } from '@buddy/core';
import { api } from '../../api';
import { useCan, useSession } from '../../session';
import { focusAfterTable, LkSelect, SearchPick, useLookups } from '../../components/LkSelect';
import { useLineEnd } from '../../components/LineEndPrompt';
import { NumInput, Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Modal, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, useHotkeys } from '../../ui';
import { BranchScope, useShowBranchCol } from '../../components/BranchCol';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { useDocEdit } from '../../components/DocEdit';
import { useDocNo } from '../../components/DocNo';
import { DocActions } from '../../components/DocPrint';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { PostingTab } from './PostingTab';
import { DocLink } from '../../components/DocLink';
import { DocTypeTabs, initialType, NO_TYPE_MSG, TypeNotice, useTypeTabs } from '../../components/DocTypeTabs';
import { bookStyle, typeColorIn } from '../../bookColor';
import { ReasonInput } from '../../components/ReasonInput';
import { AddWrap } from '../../components/AddWrap';
import { ImportExcelButton } from '../../components/ImportExcelButton';
import { AiBillButton, type AiBillResult } from '../../components/AiBill';
import { JobSelect, followHeadJob, showJob, useJobs } from '../../components/JobSelect';
import { useWorkRangeState } from '../../workRange';
import { confirmLeave } from '../../unsaved';
import { useListSort, type SortCol } from '../../components/SortHeader';
import { docStatus, ListExportButton, typeOpts } from '../../components/ListExport';
import { viewH } from '../../zoom';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { RangePicks } from '../../RangePicks';

/** รายการประจำวันสินค้า (คู่มือบทที่ 14 S-IC-06/08/10 + เพิ่ม/ลดต้นทุน) — สต๊อกคำนวณสดจากเอกสาร */
const MENU = 'IC.TRN';
const kindOf = (cls: string) => STOCK_KINDS.find((k) => k.cls === cls)!;
const LEAD: Record<StockKind['cls'], string> = {
  OU: 'จ่ายสินค้าออกจากคลังเพื่อใช้ภายใน (ไม่ใช่การขาย) ตัดสต๊อกด้วยต้นทุนตามวิธีของกลุ่มบัญชีสินค้า · ลงบัญชีตามประเภทเอกสาร (Dr ค่าใช้จ่าย / Cr สินค้า)',
  RL: 'ย้ายสินค้าจากคลังหนึ่งไปอีกคลัง จำนวนและต้นทุนเท่ากันทั้งสองฝั่ง ไม่ลงบัญชี',
  JU: 'ปรับยอดสินค้าเพิ่ม (จำนวนบวก) หรือลด (จำนวนลบ) เช่น ของแถม ของเสีย ผลตรวจนับ · เพิ่มใช้ทุนต่อหน่วยที่ป้อน (ว่าง = ต้นทุนเฉลี่ย)',
  CA: 'เพิ่ม (+) หรือลด (−) มูลค่าต้นทุนโดยไม่เปลี่ยนจำนวน เช่น ค่าขนส่งที่มาภายหลัง · สินค้า FIFO ต้องเลือกล็อตรับเข้าที่ปรับ',
};

interface Row { id: string; doc_no: string; doc_date: string; remark: string | null; net_amount: string; doc_status: string; warehouse_code: string | null; to_warehouse_code: string | null; type_code: string | null; lines: number }
/** ข้อความสถานะที่แสดง — ใช้เรียงคอลัมน์สถานะ (HANDOFF 195) */
function statusText(r: Row) { return r.doc_status === 'C' ? 'ยกเลิก' : 'ปกติ'; }
export function StockDocListPage({ cls }: { cls: StockKind['cls'] }) {
  const K = kindOf(cls);
  const nav = useNavigate();
  const can = useCan(MENU);
  const [q, setQ] = useState('');
  const tt = useTypeTabs(cls);
  const st = useListSort<Row>(`list:${K.path}`, [
    { key: 'branch_code', type: 'text' }, { key: 'doc_no', type: 'docno' }, { key: 'doc_date', type: 'date' }, { key: 'warehouse_code', type: 'docno' }, { key: 'remark', type: 'text' }, { key: 'lines', type: 'num' }, { key: 'net_amount', type: 'money' },
    { key: 'doc_status', type: 'label', get: statusText },
  ] satisfies SortCol<Row>[]);
  const list = useQuery({ queryKey: [K.path, q, tt.tab, st.params], queryFn: () => api.get<{ rows: Row[] }>(`/api/v1/${K.path}`, { q, type_id: tt.tab || undefined, ...st.params }), placeholderData: (p) => p });
  const rows = st.sorted(list.data?.rows);
  useHotkeys({ Insert: can('add') ? () => nav(tt.newUrl(`${K.route}/new`)) : undefined }, [tt.tab, K.route]);
  const showBr = useShowBranchCol();
  return (
    <div className="page" data-tone="inventory">
      <PageHead eyebrow="สินค้า › รายการประจำวันสินค้า" title={K.label} lead={LEAD[cls]}
        actions={<><ListExportButton api={`/api/v1/${K.path}`} title={K.label} q={q} range={{}} status={docStatus('all')} types={typeOpts(tt)} params={st.params}
          cols={docHeadCols(null, [{ key: 'warehouse_code', label: 'คลัง', optional: true }, { key: 'to_warehouse_code', label: 'ไปคลัง', optional: true }, { key: 'lines', label: 'จำนวนรายการ', type: 'int', optional: true }])} />
          {can('add') && <button className={cx('primary', tt.color && 'book-btn')} style={bookStyle(tt.color)} onClick={() => nav(tt.newUrl(`${K.route}/new`))}>+ เพิ่มเอกสาร {tt.cur ? `${tt.cur.code} ` : ''}<kbd>Ins</kbd></button>}</>} />
      <Tabs active={cls} onChange={(c) => nav(kindOf(c).route)} tabs={STOCK_KINDS.map((k) => ({ key: k.cls, label: k.label }))} />
      {tt.tabs()}
      <div className="toolbar"><input type="search" autoFocus placeholder="ค้นหาเลขที่ หรือหมายเหตุ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" /></div>
      <ErrorBox error={list.error} />
      <BranchScope /><div className="table-wrap">
        <table className="grid">
          <thead><tr>{showBr && st.th('branch_code', 'สาขา', { style: { width: 70 } })}{st.th('doc_no', 'เลขที่', { style: { width: 140 } })}{st.th('doc_date', 'วันที่', { style: { width: 110 } })}{cls === 'RL' && st.th('warehouse_code', 'จากคลัง → คลัง', { style: { width: 150 } })}{st.th('remark', 'หมายเหตุ')}{st.th('lines', 'รายการ', { className: 'r', style: { width: 80 } })}{st.th('net_amount', 'มูลค่าต้นทุน', { className: 'r', style: { width: 140 } })}{st.th('doc_status', 'สถานะ', { style: { width: 90 } })}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('row-open', r.doc_status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`${K.route}/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`${K.route}/${r.id}`)}>
                {showBr && <td className="mono small">{(r as { branch_code?: string | null }).branch_code}</td>}<td className="mono" title={r.type_code ? `ประเภทเอกสาร ${r.type_code}` : undefined}>{r.doc_no}</td><td><DateText v={r.doc_date} /></td>{cls === 'RL' && <td className="mono">{r.warehouse_code} → {r.to_warehouse_code}</td>}<td>{r.remark}</td>
                <td className="r">{r.lines}</td><td className="r"><Money v={r.net_amount} /></td><td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">ปกติ</Pill>}</td>
              </tr>
            ))}
            {list.data && !list.data.rows.length && <tr><td colSpan={(7) + (showBr ? 1 : 0)} className="empty">ยังไม่มีเอกสาร — กด Ins เพื่อเพิ่ม</td></tr>}
          </tbody>
        </table>
      </div>
      <KeyHints keys={[['Ins', 'เพิ่มเอกสาร'], ['คลิก/Enter', 'เปิดเอกสาร']]} />
    </div>
  );
}

interface ItemHit { id: string; code: string; name_th: string; base_unit_id: string | null; std_cost: string | null; cost_method?: string | null }
interface Line { key: number; /** เบิกใช้: Job/โครงการของบรรทัด */ project_id?: string | null; item_id: string | null; item_code: string; /** ชื่อของรหัสที่เลือกอยู่ (ดู descriptionAfterPick) */ item_name?: string | null; description: string; line_note?: string; line_note_print?: boolean; warehouse_id: string | null; qty: string; unit_id: string | null; factor: string; unit_cost: string; amount: string; source_line_id: string | null; cost_amount: string | null; cost_unit: string | null }
interface Head { doc_type_id: string; doc_date: string; department_id: string; project_id?: string; remark: string; your_ref: string; warehouse_id: string | null; to_warehouse_id: string | null }
let seq = 0;
const blank = (job?: string | null): Line => ({ key: ++seq, project_id: job || null, item_id: null, item_code: '', description: '', warehouse_id: null, qty: '', unit_id: null, factor: '1', unit_cost: '', amount: '', source_line_id: null, cost_amount: null, cost_unit: null });

/** ล็อตรับเข้าของสินค้า (FIFO) สำหรับปรับต้นทุน */
function LotSelect({ itemId, warehouseId, value, disabled, onChange }: { itemId: string; warehouseId: string | null; value: string | null; disabled?: boolean; onChange: (v: string | null) => void }) {
  const lots = useQuery({ queryKey: ['stock-lots', itemId, warehouseId], queryFn: () => api.get<{ rows: Array<{ line_id: string; doc_no: string; doc_date: string; qty: string; value: string; warehouse_code: string }> }>('/api/v1/stock/lots', { item_id: itemId, ...(warehouseId ? { warehouse_id: warehouseId } : {}) }) });
  return (
    <select value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} aria-label="ล็อตรับเข้า">
      <option value="">— ไม่อ้างล็อต (ถัวเฉลี่ย) —</option>
      {lots.data?.rows.map((l) => <option key={l.line_id} value={l.line_id}>{l.doc_no} {String(l.doc_date).slice(0, 10)} {l.warehouse_code} รับ {fmt(l.qty, { places: 2 })} มูลค่า {fmt(l.value)}</option>)}
    </select>
  );
}

export function StockDocFormPage({ cls }: { cls: StockKind['cls'] }) {
  const K = kindOf(cls);
  const { id: routeId } = useParams();
  const id = routeId && routeId !== 'new' ? routeId : null;
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan(MENU);
  const denyWhy = useDenyText(MENU);
  const { me } = useSession();
  const lk = useLookups('UNIT,WH');
  const defs = useQuery({ queryKey: ['trade-defaults', cls], queryFn: () => api.get<{ types: Array<{ id: string; code: string; name_th: string; warehouse_id: string | null; department_id: string | null }> }>(`/api/v1/trade-defaults/${cls}`) });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; status: string }>>('/api/v1/departments') });
  const cur = useQuery({ enabled: !!id, queryKey: [K.path, 'one', id], staleTime: 0, queryFn: () => api.get<Record<string, string | null> & { editable: boolean; from_count?: boolean; lines: Array<Record<string, string | number | null>> }>(`/api/v1/${K.path}/${id}`) });
  const br = useDocBranch(id, cur.data?.branch_id);
  const [h, setH] = useState<Head | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [tab, setTab] = useState('lines');
  const fileTab = useAttachTab('doc', id);
  useLineNoteHotkey();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [prodCost, setProdCost] = useState(false);
  if (!h && !id && defs.data) {
    const t = initialType(defs.data.types);
    setH({ doc_type_id: t?.id ?? '', doc_date: me?.work_date ?? todayIso(), department_id: t?.department_id ?? '', remark: '', your_ref: '', warehouse_id: t?.warehouse_id ?? null, to_warehouse_id: null });
    setLines([blank()]);
  }
  if (!h && id && cur.data) {
    const c = cur.data;
    setH({ doc_type_id: c.doc_type_id!, doc_date: String(c.doc_date).slice(0, 10), department_id: c.department_id ?? '', project_id: c.project_id ?? '', remark: c.remark ?? '', your_ref: c.your_ref ?? '', warehouse_id: c.warehouse_id ?? null, to_warehouse_id: c.to_warehouse_id ?? null });
    setLines(c.lines.map((l): Line => {
      const eff = Number(l.stock_effect), qty = d(String(l.qty ?? 0)).times(cls === 'JU' ? eff : 1);
      return { key: ++seq, project_id: (l.project_id as string | null) ?? null, item_id: String(l.item_id), item_code: String(l.item_code ?? ''), item_name: (l.item_name as string | null) ?? null, description: String(l.description ?? ''), line_note: String(l.line_note ?? ''), line_note_print: !!l.line_note_print, warehouse_id: (l.warehouse_id as string) ?? null, qty: qty.toString(), unit_id: (l.unit_id as string) ?? null, factor: d(String(l.factor ?? 1)).toString(),
        unit_cost: cls === 'JU' && eff > 0 ? d(String(l.cost_unit ?? 0)).toString() : '', amount: cls === 'CA' ? d(String(l.cost_amount ?? 0)).toString() : '', source_line_id: (l.source_line_id as string) ?? null, cost_amount: (l.cost_amount as string) ?? null, cost_unit: (l.cost_unit as string) ?? null };
    }).concat(c.editable && can('edit') ? [blank(c.project_id)] : []));
  }
  const roBase = !!id && (!cur.data?.editable || !can('edit'));
  /** ล้างฟอร์มทั้งหมด (ใบใหม่ถัดไป · เลขที่ในเส้นทางเปลี่ยน — แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ · HANDOFF 211) */
  const clearForm = () => { setH(null); setLines([]); setReason(''); setErr(null); setDirty(false); setBusy(false); };
  const ed = useDocEdit({ id: id ?? undefined, allowed: !!id && !roBase, dirty, onSave: (n) => void save(!!n), onDiscard: () => { setH(null); setDirty(false); } , reset: clearForm });
  const ro = roBase || ed.locked;
  const cancelled = cur.data?.doc_status === 'C';
  const jobs = useJobs();
  /** Job เฉพาะเบิกใช้ภายใน (OU) — เจ้าของ 17/11/2569 */
  const jobOn = cls === 'OU' && showJob(jobs.enabled, h?.project_id, ...lines.map((l) => l.project_id));
  const set = (p: Partial<Head>) => { setH((x) => ({ ...x!, ...p })); setDirty(true); };
  /** ใบเบิก/ใบโอนย้าย/ใบตรวจนับ → ร่าง (HANDOFF 171): วันที่ อ้างอิง · บรรทัดสินค้า (รหัสที่แนะนำจากประวัติ/ชื่อสินค้าที่มีสต๊อก) จำนวน · ปรับต้นทุน = จำนวนเงิน */
  const applyBill = (r: AiBillResult) => {
    set({ ...(r.bill.doc_date ? { doc_date: r.bill.doc_date } : {}), ...(r.bill.doc_no ? { your_ref: r.bill.doc_no.slice(0, 60) } : {}) });
    setLines((ls) => [...ls.filter((l) => l.item_id), ...r.lines.map((l): Line => ({ ...blank(h?.project_id), item_id: l.item?.id ?? null, item_code: l.item?.code ?? '', item_name: l.item?.name_th ?? null, description: l.description,
      unit_id: l.item?.base_unit_id ?? null, qty: K.cls === 'CA' ? '' : l.qty, amount: K.cls === 'CA' ? l.amount : '' }))]);
    setDirty(true);
    const missing = r.lines.filter((l) => !l.item).length;
    return void toast(`เติมจากเอกสารแล้ว${missing ? ` — เลือกรหัสสินค้าอีก ${missing} บรรทัด` : ''} · ตรวจจำนวน/คลังก่อนบันทึก`);
  };
  const setLine = (key: number, p: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p, cost_amount: null, cost_unit: null } : l))); setDirty(true); };
  const pickItem = (key: number, r: ItemHit | null) => {
    if (!r) return setLine(key, { item_id: null, item_code: '', description: '' });
    setLines((ls) => {
      const next = ls.map((l) => (l.key === key ? { ...l, item_id: r.id, item_code: r.code, item_name: r.name_th, description: descriptionAfterPick(l.description, l.item_name, r.name_th), unit_id: r.base_unit_id, factor: '1', cost_amount: null, cost_unit: null } : l));
      return next[next.length - 1]!.item_id ? [...next, blank(h?.project_id)] : next;
    });
    setDirty(true);
  };
  const used = lines.filter((l) => l.item_id);
  const total = used.reduce((s, l) => s.plus(d(l.cost_amount ?? 0).abs()), d(0));
  /** เลือกประเภทจากแถบ (ใบใหม่) — ค่าเริ่มต้นตามประเภทนั้น */
  const pickType = (v: string) => { const t = defs.data?.types.find((x) => x.id === v); set({ doc_type_id: v, ...(t?.department_id ? { department_id: t.department_id } : {}), ...(t?.warehouse_id ? { warehouse_id: t.warehouse_id } : {}) }); };
  const tColor = typeColorIn(defs.data?.types, h?.doc_type_id);
  const tCur = defs.data?.types.find((x) => x.id === h?.doc_type_id);
  const dn = useDocNo(tCur, id ? cur.data?.doc_no : undefined, { disabled: ro, resetKey: h ? 'on' : 'off', date: h?.doc_date });
  /** เนื้อหาที่ส่งบันทึก — ใช้ทั้งปุ่มบันทึกและตัวอย่างการลงบัญชี (แท็บใบสำคัญ) */
  const bodyOf0 = () => {
    if (!h) return null;
    return { doc_type_id: h.doc_type_id, doc_no: dn.value, doc_date: h.doc_date, department_id: h.department_id || null, project_id: jobOn ? h.project_id || null : null, remark: h.remark || null, your_ref: h.your_ref || null, warehouse_id: h.warehouse_id, to_warehouse_id: cls === 'RL' ? h.to_warehouse_id : null,
        lines: used.map((l) => ({ item_id: l.item_id, description: l.description || null, line_note: l.line_note || null, line_note_print: !!l.line_note_print, warehouse_id: cls === 'RL' ? null : l.warehouse_id, qty: l.qty || '0', unit_id: l.unit_id, factor: l.factor || '1',
          unit_cost: cls === 'JU' && l.unit_cost !== '' ? l.unit_cost : null, amount: cls === 'CA' ? l.amount || '0' : null, source_line_id: cls === 'CA' ? l.source_line_id : null, project_id: jobOn ? l.project_id ?? null : null })) };
  };
  const bodyOf = () => { const x = bodyOf0(); return x && { ...x, branch_id: br.body }; };
  const save = async (andNew = false) => {
    if (h && !h.doc_type_id) { setErr(new Error(NO_TYPE_MSG)); return; }
    if (!h || busy || ro) return;
    // ช่องที่ต้องมีของบรรทัด (เจ้าของ 18/11/2569): แจ้งบรรทัดแล้วพาไปช่องนั้น
    const miss = requiredLineIssues(cls === 'CA' ? [] : used.map((l) => ({ code: l.item_code, unit_id: l.unit_id ?? 'base', qty: l.qty })));
    if (miss.length) { setErr(new Error(miss[0]!.message)); const k = used[miss[0]!.line - 1]!.key, f = miss[0]!.field; setTimeout(() => (document.querySelector(`td[data-cell="${f}-${k}"] select, td[data-cell="${f}-${k}"] input`) as HTMLElement | null)?.focus(), 50); return; }
    setErr(null); setBusy(true);
    const body = bodyOf()!;
    /** ใบใหม่ที่บันทึกแล้ว: ปุ่มบันทึกค้างเป็น "กำลังทำ" จนหน้าจอเปลี่ยนเป็นใบที่บันทึก (กันกด F9 ซ้ำแล้วได้เอกสารซ้ำ) */
    let going = false;
    try {
      const r = id ? await api.put<{ id: string; doc_no: string }>(`/api/v1/${K.path}/${id}`, body) : await api.post<{ id: string; doc_no: string }>(`/api/v1/${K.path}`, body);
      toast(`บันทึก ${r.doc_no} แล้ว`); setDirty(false); if (id) ed.lock();
      await qc.invalidateQueries({ queryKey: [K.path] }); qc.invalidateQueries({ queryKey: ['stock'] }); qc.invalidateQueries({ queryKey: ['doc-journal'] });
      if (andNew) { clearForm(); ed.go(`${K.route}/new`); }
      // โหลดเอกสารที่บันทึกใหม่ (ต้นทุนที่คำนวณได้)
      else if (!id) { going = true; ed.go(`${K.route}/${r.id}`); }
      else { await qc.refetchQueries({ queryKey: [K.path, 'one', id] }); setH(null); }
    } catch (e) { setErr(e); } finally { if (!going) setBusy(false); }
  };
  // Enter ที่บรรทัดว่าง (มีรายการแล้ว) = ถามว่าจะทำอะไรต่อ ไม่ข้ามออกจากตารางเงียบ ๆ (เจ้าของ 18/11/2569)
  // บรรทัดว่างพอดีจอ ~5 บรรทัด (เจ้าของ 18/11/2569) — บรรทัดว่างไม่บันทึก
  const hOn = !!h;
  useEffect(() => {
    if (!hOn || ro) return;
    const want = fillRowCount(viewH());
    if (lines.length < want) setLines((ls) => [...ls, ...Array.from({ length: want - ls.length }, () => blank(h?.project_id))]);
  }, [hOn, ro, lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const le = useLineEnd({ onSave: () => void save(), hasLines: lines.some((l) => l.item_id) });
  const cancelDoc = async () => {
    try { await api.post(`/api/v1/${K.path}/${id}/cancel`, { reason }); toast('ยกเลิกเอกสารแล้ว'); setAskCancel(false); qc.invalidateQueries({ queryKey: [K.path] }); qc.invalidateQueries({ queryKey: ['stock'] }); nav(K.route); }
    catch (e) { setAskCancel(false); setErr(e); }
  };
  useHotkeys({ F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), 'Alt+C': id && can('cancel') && !cancelled && (cur.data?.editable || cur.data?.from_count || cur.data?.doc_no?.startsWith('MIG-')) ? () => setAskCancel(true) : undefined,
    Escape: () => ed.back(K.route) }, [], { inFields: ['Escape'] });
  const whRows = lk.data?.WH;
  return (
    <div className={cx('page', 'doc-fit', tColor && 'book-colored', cancelled && 'doc-cancelled')} data-tone="inventory" style={bookStyle(tColor)}>
      <div className="doc-sticky">
      <div className="doc-title"><p className="eyebrow">สินค้า › {K.label}</p><h1>{id ? cur.data?.doc_no : 'เอกสารใหม่'}</h1><CancelStamp show={cancelled} reason={(cur.data as { cancel_reason?: string | null } | undefined)?.cancel_reason} /><SourceStamp doc={cur.data as Parameters<typeof SourceStamp>[0]['doc']} />{tCur && <span className="book-pill" title="ประเภทเอกสาร">{!id ? 'กำลังบันทึก: ' : ''}{tCur.code} {tCur.name_th}</span>}
        <span className="doc-state"><DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={ro} /> {cancelled ? <Pill tone="x">ยกเลิก</Pill> : id ? <Pill tone="n">บันทึกแล้ว</Pill> : <Pill tone="m">ใหม่ — ยังไม่บันทึก</Pill>}{dirty && <Pill tone="c">มีการแก้ไขที่ยังไม่บันทึก</Pill>}{ed.locked && !roBase && <Pill tone="n">ดูอย่างเดียว — กด แก้ไข (Alt+E)</Pill>}{!cancelled && cur.data?.doc_no?.startsWith('MIG-') && <Pill tone="d">ปรับยอดตอนย้ายข้อมูล — แก้ไขไม่ได้ (ยกเลิก/ลบได้)</Pill>}{!cancelled && cur.data?.from_count && <Pill tone="d">สร้างจากการตรวจนับ — แก้ที่หน้ารายการตรวจนับ</Pill>}</span></div>
      <div className="toolbar">
        {/* + ใหม่: หน้าจอว่างเริ่มคีย์ใหม่ทุกครั้ง (ข้อกำหนดเจ้าของ 01/11/2569 — แถบเครื่องมือมาตรฐาน) */}
        <button onClick={() => { void confirmLeave().then((ok) => { if (ok) { clearForm(); nav(`${K.route}/new`); } }) }}>+ ใหม่</button>
        <button className="primary" disabled={busy || ro} onClick={() => save()}>บันทึก <kbd>F9</kbd></button>
        {ed.editButton}
        <button disabled={busy || ro} onClick={() => save(true)}>บันทึก+ใหม่ <kbd>Ctrl+Enter</kbd></button>
        <button disabled={!id || cancelled || !(cur.data?.editable || cur.data?.from_count || cur.data?.doc_no?.startsWith('MIG-')) || !can('cancel')} title={denyWhy('cancel')} onClick={() => setAskCancel(true)}>ยกเลิกเอกสาร <kbd>Alt+C</kbd></button>
        <DocActions kind="doc" id={id} dirty={dirty} menu={MENU} del={{ cancelled, cancelUrl: `/api/v1/${K.path}/${id}/cancel`, listPath: K.route }} />
        {cls === 'JU' && !ro && <button disabled={!used.some((l) => d(l.qty || 0).gt(0))} onClick={() => setProdCost(true)} title="รวมต้นทุนจากการเบิกวัตถุดิบและค่าแรง/โสหุ้ย แล้วกระจายเป็นทุนต่อหน่วยของสินค้าที่รับเข้า">🏭 ต้นทุนการผลิต</button>}
        {!ro && h && <AiBillButton target={K.path} party="none" onApply={applyBill} />}
        <button onClick={() => ed.back(K.route)}>รายการ <kbd>Esc</kbd></button>
        <ImportExcelButton cls={K.cls} menu={'IC.TRN'} label={K.label} />
      </div>
      <div className="type-row"><DocTypeTabs types={defs.data?.types} value={h?.doc_type_id ?? ''} locked={!!id} onChange={pickType} /><TypeNotice show={!id && !!h && !h.doc_type_id} /></div>
      </div>
      {ed.dialog}
      {le.dialog}
      <ErrorBox error={err ?? cur.error ?? defs.error} />
      {defs.data && !defs.data.types.length && <p className="bad">ยังไม่มีประเภทเอกสารของ{K.label} — เพิ่มที่ ตั้งค่า › ประเภทเอกสาร</p>}
      {h && <div className="doc-body" onKeyDown={(e) => navKey(e, ed.end)}>
        <div className="head-grid trade-head">
          <div className="col">
            {cls === 'RL' ? <>
              <Field label="จากคลัง" req><LkSelect byId table="21" rows={whRows} value={h.warehouse_id} disabled={ro} autoFocus={!id} onChange={(v) => set({ warehouse_id: v || null })} aria-label="จากคลัง" /></Field>
              <Field label="ไปคลัง" req><LkSelect byId table="21" rows={whRows} value={h.to_warehouse_id} disabled={ro} onChange={(v) => set({ to_warehouse_id: v || null })} aria-label="ไปคลัง" /></Field>
            </> : <Field label="คลังเริ่มต้น" hint="ใช้กับบรรทัดที่ไม่ได้เลือกคลัง (ว่าง = คลังหลักที่ค่าเริ่มต้นระบบสินค้า)"><LkSelect byId table="21" rows={whRows} value={h.warehouse_id} disabled={ro} onChange={(v) => set({ warehouse_id: v || null })} aria-label="คลังเริ่มต้น" /></Field>}
            <Field label="หมายเหตุ"><input value={h.remark} maxLength={200} disabled={ro} onChange={(e) => set({ remark: e.target.value })} /></Field>
          </div>
          <div className="col">
            
            {dn.field}
            
            <Field label="วันที่" req><DateInput value={h.doc_date} disabled={ro} onChange={(v) => set({ doc_date: v })} /></Field>
            <Field label="แผนก"><AddWrap kind="dept"><select value={h.department_id} disabled={ro} onChange={(e) => set({ department_id: e.target.value })}><option value="">—</option>{depts.data?.filter((x) => x.status === 'A' || x.id === h.department_id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}</select></AddWrap></Field>
            {jobOn && <Field label="Job/โครงการ" hint="ค่าเริ่มต้นของทุกบรรทัด — ต้นทุน Job เกิดตอนเบิก"><AddWrap kind="job"><JobSelect value={h.project_id} disabled={ro} onChange={(v) => { setLines((ls) => followHeadJob(ls, h.project_id, v)); set({ project_id: v ?? '' }); }} /></AddWrap></Field>}
            <Field label="เลขที่อ้างอิง"><input value={h.your_ref} maxLength={60} disabled={ro} onChange={(e) => set({ your_ref: e.target.value })} /></Field>
          </div>
        </div>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: 'รายการสินค้า', badge: used.length || undefined }, ...(cls !== 'RL' ? [{ key: 'gl', label: id && ro ? 'ใบสำคัญที่ลงบัญชี' : 'ตัวอย่างการลงบัญชี' }] : []), fileTab]} />
        {tab === 'files' ? <AttachmentsTab kind="doc" id={id} /> : tab === 'gl' ? <PostingTab id={id} path={K.path} editing={!ro} bodyOf={bodyOf} /> : <div className="table-wrap lines">
          <table className="grid">
            <thead><tr><th style={{ width: 30 }}>#</th><th style={{ width: 150 }}>รหัสสินค้า</th><th style={{ minWidth: jobOn ? 160 : undefined }}>รายละเอียด</th>{cls !== 'RL' && <th style={{ width: 72 }} title="คลัง (แสดงรหัส)">คลัง</th>}
              {cls === 'CA' ? <><th style={{ width: 280 }}>ล็อตรับเข้า (FIFO)</th><th className="r" style={{ width: 150 }}>เพิ่ม(+)/ลด(−) ต้นทุน</th></>
                : <><th className="r" style={{ width: 84 }}>{cls === 'JU' ? 'จำนวน (+/−)' : 'จำนวน'}</th><th style={{ width: 72 }}>หน่วย</th><th className="r" style={{ width: 56 }} title="ตัวคูณเป็นหน่วยย่อย (S-IC-05)">ตัวคูณ</th>{jobOn && <th style={{ width: 84 }} title="Job/โครงการ (ไม่บังคับ) — ต้นทุนของ Job เกิดตอนเบิก">Job</th>}<th className="r" style={{ width: 120 }}>{cls === 'JU' ? 'ทุน/หน่วย (เพิ่ม)' : 'ทุน/หน่วย'}</th><th className="r" style={{ width: 130 }}>มูลค่าต้นทุน</th></>}
              <th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="muted">{i + 1}</td>
                  <td><SearchPick endpoint="/api/v1/item-search" params={{ module: 'AP', types: '0' }} value={l.item_id ? { id: l.item_id, code: l.item_code } : null} required={!lines.some((x) => x.item_id && x.key !== l.key)} onEmptyEnter={le.onEmptyEnter} onEmptyEscape={le.onEmptyEscape} disabled={ro} label={(r: ItemHit) => r.name_th} onPick={(r: ItemHit | null) => pickItem(l.key, r)} aria-label={`รหัสสินค้า ${i + 1}`} /></td>
                  <td><div className="desc-cell"><input value={l.description} title={l.description || undefined} maxLength={200} disabled={ro} onChange={(e) => setLine(l.key, { description: e.target.value })} aria-label="รายละเอียด" /><LineNoteButton note={l.line_note} print={l.line_note_print} disabled={ro} label={l.item_code} onChange={(v) => setLine(l.key, v)} /></div><LineNotePreview note={l.line_note} print={l.line_note_print} /></td>
                  {cls !== 'RL' && <td><LkSelect byId table="21" rows={whRows} value={l.warehouse_id} disabled={ro} onChange={(v) => setLine(l.key, { warehouse_id: v || null })} aria-label="คลัง" /></td>}
                  {cls === 'CA' ? <>
                    <td>{l.item_id && <LotSelect itemId={l.item_id} warehouseId={l.warehouse_id ?? h.warehouse_id} value={l.source_line_id} disabled={ro} onChange={(v) => setLine(l.key, { source_line_id: v })} />}</td>
                    <td><MoneyInput value={l.amount} disabled={ro} onChange={(v) => setLine(l.key, { amount: v })} aria-label="จำนวนเงิน" data-required={l.item_id ? 'จำนวนเงิน' : undefined} /></td>
                  </> : <>
                    <td data-cell={`qty-${l.key}`} className={cx(!!l.item_id && !Number(l.qty || 0) && !ro && 'cell-err')}><NumInput neg={cls === 'JU'} value={l.qty} disabled={ro} onChange={(v) => setLine(l.key, { qty: v })} aria-label="จำนวน" data-required={l.item_id ? 'จำนวน' : undefined} /></td>
                    <td data-cell={`unit-${l.key}`}><LkSelect byId table="20" rows={lk.data?.UNIT} value={l.unit_id} disabled={ro} onChange={(v) => setLine(l.key, { unit_id: v || null })} aria-label="หน่วย" /></td>
                    <td><input className="r" inputMode="decimal" value={l.factor} disabled={ro} onChange={(e) => setLine(l.key, { factor: e.target.value.replace(/[^\d.]/g, '') })} aria-label="ตัวคูณ" /></td>
                    {jobOn && <td><JobSelect value={l.project_id} disabled={ro} label={`Job บรรทัด ${i + 1}`} onChange={(v) => setLine(l.key, { project_id: v })} /></td>}
                    {cls === 'JU' && d(l.qty || 0).gt(0) ? <td><NumInput places={2} value={l.unit_cost} disabled={ro} placeholder="เฉลี่ย" onChange={(v) => setLine(l.key, { unit_cost: v })} aria-label="ทุนต่อหน่วย" /></td>
                      : <td className="r muted">{l.cost_unit !== null ? fmt(l.cost_unit, { places: 4 }) : ''}</td>}
                    <td className="r muted">{l.cost_amount !== null ? <Money v={l.cost_amount} /> : l.item_id ? <span className="small">คำนวณเมื่อบันทึก</span> : ''}</td>
                  </>}
                  <td>{!ro && l.item_id && <button className="icon" title="ลบบรรทัด" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>✕</button>}</td>
                </tr>
              ))}
            </tbody>
            {cls !== 'CA' && id && <tfoot><tr><td colSpan={(cls === 'RL' ? 7 : 8) + (jobOn ? 1 : 0)} className="r">รวมมูลค่าต้นทุน</td><td className="r"><b><Money v={total.toFixed(2)} /></b></td><td /></tr></tfoot>}
          </table>
        </div>}
      </div>}
      <KeyHints keys={[['Enter', 'ช่องถัดไป · ช่องรหัสว่าง = เลือกสินค้า'], ['Esc', 'ที่ช่องรหัสว่าง = บันทึก/ยกเลิก'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหาสินค้า'], ['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Alt+C', 'ยกเลิก'], ['Esc', 'กลับรายการ']]} />
      {prodCost && h && <ProductionCost date={h.doc_date} departmentId={h.department_id} lines={used} onClose={() => setProdCost(false)}
        onApply={(costs, note) => { setLines((ls) => ls.map((l) => (costs[l.key] !== undefined ? { ...l, unit_cost: costs[l.key]!, cost_amount: null, cost_unit: null } : l))); if (!h.remark) set({ remark: note.slice(0, 200) }); setDirty(true); setProdCost(false); }} />}
      {askCancel && <Confirm danger title="ยกเลิกเอกสาร" text={<>ยกเลิก <b>{cur.data?.doc_no}</b>? สต๊อกและใบสำคัญจะกลับคืน (เปลี่ยนสถานะ ไม่ลบ)</>} okText="ยกเลิกเอกสาร" onClose={() => setAskCancel(false)} onOk={cancelDoc}>
        <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={reason} onChange={setReason} /></Field>
      </Confirm>}
    </div>
  );
}

type CostDoc = { id: string; doc_no: string; doc_date: string; type_code: string | null; party_name?: string | null; remark: string | null; department_code: string | null; amount: string };
/**
 * ต้นทุนการผลิต (บทที่ 26 S-AP-06 "ปรับต้นทุนโดยโปรแกรม"): รวมเบิกวัตถุดิบ (OU) + ค่าแรง/โสหุ้ย (OE ไม่รวม VAT) ที่เลือก
 * แล้วกระจายเป็นทุนต่อหน่วยตามจำนวนหน่วยย่อยของบรรทัดรับเข้า (จำนวน × ตัวคูณ) — ผู้ใช้ตรวจ/แก้ทุนต่อหน่วยได้ก่อนบันทึก
 */
function ProductionCost({ date, departmentId, lines, onClose, onApply }: { date: string; departmentId: string; lines: Line[]; onClose: () => void; onApply: (costs: Record<number, string>, note: string) => void }) {
  // ช่วงวันที่ค่าเริ่มต้น = ปีบัญชีที่ทำงาน (วันทำการ — HANDOFF 174)
  const { from, setFrom, to, setTo } = useWorkRangeState();
  const [dept, setDept] = useState(!!departmentId);
  const q = useQuery({ queryKey: ['production-costs', from, to, dept && departmentId], queryFn: () => api.get<{ issues: CostDoc[]; expenses: CostDoc[] }>('/api/v1/stock/production-costs', { from, to, department_id: dept && departmentId ? departmentId : undefined }), staleTime: 0 });
  const [off, setOff] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState('');
  const all = [...(q.data?.issues ?? []), ...(q.data?.expenses ?? [])];
  const sum = (xs: CostDoc[]) => xs.filter((x) => !off.has(x.id)).reduce((s, x) => s.plus(x.amount), d(0));
  const mat = sum(q.data?.issues ?? []), oh = sum(q.data?.expenses ?? []);
  const total = mat.plus(oh).plus(d(extra || 0));
  const recv = lines.filter((l) => d(l.qty || 0).gt(0));
  const units = recv.reduce((s, l) => s.plus(d(l.qty).times(d(l.factor || 1))), d(0));
  const perBase = units.gt(0) ? total.div(units) : d(0);
  const costs = Object.fromEntries(recv.map((l) => [l.key, perBase.times(d(l.factor || 1)).toDecimalPlaces(4).toString()]));
  const applied = recv.reduce((s, l) => s.plus(d(l.qty).times(costs[l.key]!).toDecimalPlaces(2)), d(0));
  const toggle = (id: string) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const table = (title: string, xs: CostDoc[], party: boolean) => <>
    <h3 className="small">{title} ({xs.length})</h3>
    <table className="grid"><thead><tr><th style={{ width: 30 }} /><th>เลขที่</th><th>วันที่</th><th>แผนก</th><th>{party ? 'ผู้จำหน่าย / คำอธิบาย' : 'หมายเหตุ'}</th><th className="r">จำนวนเงิน</th></tr></thead>
      <tbody>{xs.map((x) => <tr key={x.id} className={cx('row-open', off.has(x.id) && 'cancelled')} onClick={() => toggle(x.id)}>
        <td><input type="checkbox" checked={!off.has(x.id)} onChange={() => toggle(x.id)} onClick={(e) => e.stopPropagation()} aria-label={`เลือก ${x.doc_no}`} /></td>
        <td><DocLink id={x.id} no={x.doc_no} keep /></td><td><DateText v={x.doc_date} /></td><td>{x.department_code}</td><td>{[x.party_name, x.remark].filter(Boolean).join(' · ')}</td><td className="r"><Money v={x.amount} /></td></tr>)}
        {q.data && !xs.length && <tr><td colSpan={6} className="empty">ไม่มีเอกสารในช่วงนี้</td></tr>}</tbody></table>
  </>;
  return (
    <Modal title="ต้นทุนการผลิต — กระจายเป็นทุนต่อหน่วย" size="wide" onClose={onClose} footer={<><button onClick={onClose}>ปิด</button>
      <button className="primary" disabled={!units.gt(0) || !total.gt(0)} onClick={() => onApply(costs, `ต้นทุนผลิต ${fmt(total.toFixed(2))} จาก ${all.filter((x) => !off.has(x.id)).map((x) => x.doc_no).join(', ')}`)}>ใช้ทุนต่อหน่วยนี้</button></>}>
      <div className="toolbar">
        <label>ตั้งแต่ <DateInput value={from} onChange={setFrom} /></label><label>ถึง <DateInput value={to} onChange={setTo} /></label> <RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
        {departmentId && <label className="check"><input type="checkbox" checked={dept} onChange={(e) => setDept(e.target.checked)} /> เฉพาะแผนกของเอกสารนี้</label>}
      </div>
      <ErrorBox error={q.error} />
      {table('เบิกวัตถุดิบเพื่อผลิต (จ่ายสินค้าใช้ภายใน) — มูลค่าตามต้นทุนที่ตัดสต๊อก', q.data?.issues ?? [], false)}
      {table('ค่าแรง/โสหุ้ยการผลิต (บันทึกค่าใช้จ่ายอื่น ๆ) — ไม่รวม VAT', q.data?.expenses ?? [], true)}
      <table className="totals-table" style={{ marginTop: 8 }}><tbody>
        <tr><td>วัตถุดิบ</td><td className="r"><Money v={mat.toFixed(2)} /></td></tr>
        <tr><td>ค่าแรง/โสหุ้ย</td><td className="r"><Money v={oh.toFixed(2)} /></td></tr>
        <tr><td>ต้นทุนอื่น (+)/ปรับลด (−)</td><td><MoneyInput value={extra} onChange={setExtra} aria-label="ต้นทุนอื่น" /></td></tr>
        <tr className="grand"><td>รวมต้นทุนการผลิต</td><td className="r"><Money v={total.toFixed(2)} /></td></tr>
        <tr><td>จำนวนรับเข้า (หน่วยย่อย)</td><td className="r">{units.toString()}</td></tr>
        <tr><td>ทุนต่อหน่วยย่อย</td><td className="r">{fmt(perBase.toFixed(4), { places: 4 })}</td></tr>
        {!applied.minus(total).isZero() && units.gt(0) && <tr><td className="muted">ผลต่างจากปัดเศษ</td><td className="r muted"><Money v={applied.minus(total).toFixed(2)} /></td></tr>}
      </tbody></table>
      <p className="hint">เลือก/ไม่เลือกเอกสารโดยคลิกแถว · ทุนต่อหน่วยกระจายตามจำนวนหน่วยย่อยของบรรทัดที่รับเข้า (จำนวนบวก) — แก้รายบรรทัดได้หลังกด "ใช้"</p>
    </Modal>
  );
}
