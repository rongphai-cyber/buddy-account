import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { findReport, flattenReport, fmt, formatDate, REPORT_TREE, todayIso, type ReportDef, type ReportFilter, type ReportNode, type ReportResult, type ReportRow, type ReportSubTable, type XlsxCell, type YearSystem } from '@buddy/core';
import { api } from '../../api';
import { downloadXlsx } from '../../components/ExcelExport';
import { useCan, useSession } from '../../session';
import { SearchPick } from '../../components/LkSelect';
import { useWorkYear } from '../../workRange';
import { Confirm, cx, DateInput, ErrorBox, Field, KeyHints, Modal, PageHead, toast, useHotkeys } from '../../ui';
import { RangePicks } from '../../RangePicks';

/** ศูนย์รายงาน (คู่มือบทที่ 17 S-RP-01..04) — ต้นไม้รายงานตามรหัส Express · ขอบเขต · แสดงผล พิมพ์ ส่งออก */
type Vals = Record<string, string | boolean>;
/** รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (S-RD-03/04): ขอบเขตที่บันทึกไว้ + คอลัมน์ที่ซ่อน + ชื่อรายงาน */
type CustomRpt = { id: string; code: string; base_code: string; name: string; params: Vals; hidden_cols: string[]; landscape: boolean | null };
const PICK: Partial<Record<string, { endpoint: string; params?: Record<string, string> }>> = {
  customer: { endpoint: '/api/v1/customers' }, supplier: { endpoint: '/api/v1/suppliers' }, item: { endpoint: '/api/v1/item-search', params: { module: 'AR' } },
};
const monthStart = (iso: string) => iso.slice(0, 8) + '01';
function defaults(def: ReportDef, work: string, range: { from: string; to: string }): Vals {
  const v: Vals = {};
  for (const f of def.filters) {
    // ช่วงวันที่ = ปีบัญชีที่ทำงาน (HANDOFF 174 — เดิมต้นเดือนของวันทำการ)
    if (f.kind === 'dateRange') { v[`${f.key}_from`] = range.from; v[`${f.key}_to`] = range.to; }
    else if (f.kind === 'asOf') v[f.key] = work;
    else if (f.kind === 'period') v[f.key] = work.slice(0, 7);
    else if (f.kind === 'dept') v[f.key] = '*';
    else if (f.kind === 'check') v[f.key] = !!f.default;
    else if (f.kind === 'select') v[f.key] = f.default ?? f.options[0]![0];
  }
  return v;
}

/** ไฮไลต์สั้น ๆ ให้เห็นว่าลิงก์พามาที่นี่ */
function flash(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  el.classList.remove('rpt-flash'); void el.offsetWidth; el.classList.add('rpt-flash');
  setTimeout(() => el.classList.remove('rpt-flash'), 1800);
}

function Tree({ nodes, sel, open, toggle, pick, avail }: { nodes: ReportNode[]; sel: string | null; open: Set<string>; toggle: (c: string) => void; pick: (d: ReportDef) => void; avail: Set<string> }) {
  return (
    <ul className="rpt-tree">
      {nodes.map((n) => (
        <li key={n.code}>
          {n.children ? <button type="button" className="rpt-node" data-code={n.code} onClick={() => toggle(n.code)}>{open.has(n.code) ? '⊟' : '⊞'} {n.code} {n.title}</button>
            : <button type="button" className={cx('rpt-leaf', sel === n.code && 'on', !avail.has(n.code) && 'muted')} disabled={!avail.has(n.code)} title={avail.has(n.code) ? '' : 'ยังไม่เปิดใช้ (อยู่ระหว่างพัฒนา P5)'} onClick={() => n.def && pick(n.def)}>{n.code} {n.title}</button>}
          {n.children && open.has(n.code) && <Tree nodes={n.children} sel={sel} open={open} toggle={toggle} pick={pick} avail={avail} />}
        </li>
      ))}
    </ul>
  );
}

function FilterField({ f, v, set, quick }: { f: ReportFilter; v: Vals; set: (p: Vals) => void; quick: (p: Vals) => void }) {
  const s = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');
  if (f.kind === 'dateRange') return <>
    <div className="rpt-f"><label>{f.label ?? 'วันที่'}</label><DateInput value={s(`${f.key}_from`)} onChange={(x) => set({ [`${f.key}_from`]: x })} /><span>ถึง</span><DateInput value={s(`${f.key}_to`)} onChange={(x) => set({ [`${f.key}_to`]: x })} /></div>
    <div className="rpt-f rpt-picks"><label aria-hidden="true" /><RangePicks from={s(`${f.key}_from`)} to={s(`${f.key}_to`)} onChange={(r) => quick({ [`${f.key}_from`]: r.from, [`${f.key}_to`]: r.to })} /></div>
  </>;
  if (f.kind === 'asOf') return <div className="rpt-f"><label>{f.label ?? 'ณ วันที่'}</label><DateInput value={s(f.key)} onChange={(x) => set({ [f.key]: x })} /></div>;
  if (f.kind === 'period') return <div className="rpt-f"><label>{f.label ?? 'สำหรับงวด (เดือน)'}</label><input type="month" value={s(f.key)} onChange={(e) => set({ [f.key]: e.target.value })} aria-label="งวด" /></div>;
  if (f.kind === 'dept') return <div className="rpt-f"><label>เลือกแผนก</label><input value={s(f.key)} maxLength={10} onChange={(e) => set({ [f.key]: e.target.value })} title="* = ทุกแผนก · A* = ขึ้นต้นด้วย A · ?A* = ตัวที่ 2 เป็น A" aria-label="แผนก" /></div>;
  // ติ๊ก/เลือกตัวเลือก = แสดงรายงานใหม่ทันที เหมือนปุ่มช่วงวันที่ (เจ้าของ 15/12/2569 "คลิกเปลี่ยนแบบไม่ละเอียด แต่รายงานไม่เปลี่ยนทันที")
  if (f.kind === 'check') return <div className="rpt-f"><label className="check"><input type="checkbox" checked={!!v[f.key]} onChange={(e) => quick({ [f.key]: e.target.checked })} /> {f.label}</label></div>;
  if (f.kind === 'select') return <div className="rpt-f"><label>{f.label}</label><select value={s(f.key)} onChange={(e) => quick({ [f.key]: e.target.value })} aria-label={f.label}>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>;
  const label = f.kind === 'docNo' ? 'เลขที่เอกสาร' : f.label;
  const pk = f.kind === 'range' ? PICK[f.entity] : undefined;
  const box = (k: string) => pk
    ? <SearchPick<{ id: string; code: string; name?: string; name_th?: string }> endpoint={pk.endpoint} params={pk.params} value={s(k) ? { id: s(k), code: s(k) } : null} placeholder="ว่าง = ทั้งหมด" codeOf={(r: { code: string }) => r.code} label={(r: { name?: string; name_th?: string }) => r.name ?? r.name_th ?? ''}
        onPick={(r: { code: string } | null) => set({ [k]: r?.code ?? '' })} aria-label={`${label} ${k.endsWith('_from') ? 'จาก' : 'ถึง'}`} />
    : <input className="mono" value={s(k)} maxLength={30} placeholder="ว่าง = ทั้งหมด" onChange={(e) => set({ [k]: e.target.value })} aria-label={`${label} ${k.endsWith('_from') ? 'จาก' : 'ถึง'}`} />;
  return <div className="rpt-f"><label>{label}จาก</label>{box(`${f.key}_from`)}<span>ถึง</span>{box(`${f.key}_to`)}</div>;
}

const cell = (kind: string | undefined, v: string | number | null | undefined, ys: YearSystem, zero = false) => {
  if (v === null || v === undefined || v === '') return '';
  // ข้อความในคอลัมน์ตัวเลข (เช่น ส่วนลด 10% ในบรรทัดรายละเอียด) แสดงตามที่เป็น
  if ((kind === 'money' || kind === 'qty' || kind === 'int') && Number.isNaN(Number(v))) return String(v);
  if (kind === 'money') return Number(v) === 0 && !zero ? '' : fmt(String(v));
  if (kind === 'qty') return fmt(String(v), { places: 2 });
  if (kind === 'int') return Number(v).toLocaleString();
  if (kind === 'date') return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? formatDate(String(v).slice(0, 10), ys) : String(v);
  return String(v);
};
/** ส่งออกแฟ้ม (S-RD-07): Excel (.xlsx) · CSV (UTF-8) · ข้อความคั่นด้วย Tab
 * ตารางย่อยใต้แถว (เช่น ใบเสร็จ: ตัดหนี้ / รับชำระโดย — HANDOFF 217) เป็นแถวแยก คอลัมน์แรก "ระดับ" (1 = แถวหลัก 2 = รายละเอียด) · ตัวเลขเป็นตัวเลข */
function download(r: ReportResult, kind: 'xls' | 'csv' | 'txt', company: string, ys: YearSystem) {
  const f = flattenReport(r, (k, v) => cell(k, v, ys));
  const lv = (n: number) => (f.leveled ? [n] : []);
  const head = [...(f.leveled ? ['ระดับ'] : []), ...f.head];
  let blob: Blob, ext: string;
  if (kind === 'xls') {
    // Excel .xlsx จริง (เจ้าของ 17/11/2569) — ตัวเลขเป็นตัวเลข · หัวคอลัมน์/ยอดรวมตัวหนา
    const num = (c: { kind?: string }) => c.kind === 'money' || c.kind === 'qty' || c.kind === 'int';
    const rows: XlsxCell[][] = [[{ v: company, bold: true }], [{ v: `${r.code} ${r.title}`, bold: true }], [r.subtitle ?? ''], [], head.map((x) => ({ v: x, bold: true })),
      ...f.rows.map((x) => [...lv(x.level).map((v) => ({ v, int: true })), ...x.cells].map((c) => ({ v: c.v, bold: !!x.bold, int: !!c.int })))];
    downloadXlsx(`รายงาน_${r.code}`, [{ name: `${r.code} ${r.title}`, rows, freeze: 5, widths: [...(f.leveled ? [7] : []), ...r.columns.map((c) => (num(c) ? 16 : Math.min(48, Math.max(10, c.label.length + 4))))] }]);
    return;
  } else {
    const sep = kind === 'csv' ? ',' : '\t';
    // \x22 = เครื่องหมายคำพูด (ไม่ใส่ตรง ๆ ใน regex — ตัวดึงข้อความแปล tools/i18n/extract.py อ่าน regex ไม่เป็น)
    const q = (x: string) => (kind === 'csv' && /[\x22,\n]/.test(x) ? `"${x.replace(/\x22/g, '""')}"` : x.replace(/\t/g, ' '));
    const txt = [head, ...f.rows.map((x) => [...lv(x.level), ...x.cells.map((c) => c.raw ?? c.v)].map(String))].map((l) => l.map(q).join(sep)).join('\r\n');
    blob = new Blob(['﻿' + txt], { type: kind === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' }); ext = kind;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `รายงาน_${r.code}.${ext}`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const NUM = ['money', 'qty', 'int'];
const rowCls = (row: ReportRow) => cx(row.t === 'group' && 'rpt-group', row.t === 'sub' && 'rpt-sub', row.t === 'total' && 'rpt-total', row.t === 'detail' && 'rpt-detail', row.t === 'cont' && 'rpt-cont', row.muted && 'cancelled', row.bad && 'rpt-bad', row.link && 'row-open');
/** ตารางย่อยใต้แถว (กว้างเต็มแถว) — ใบเสร็จ/ใบจ่าย: ตัดหนี้ · รับ/จ่ายชำระโดย · สรุปตามวิธีชำระ (HANDOFF 217) */
function SubTable({ s, ys, muted }: { s: ReportSubTable; ys: YearSystem; muted?: boolean }) {
  return (
    <div className={cx('rpt-subblock', muted && 'cancelled')}>
      <div className="rpt-subtitle">{s.title}</div>
      <table className="rpt-inner">
        <thead><tr>{s.columns.map((c) => <th key={c.key} className={cx(NUM.includes(c.kind ?? '') && 'r')} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>{s.rows.map((row, i) => <tr key={i} className={rowCls(row)}>{s.columns.map((c) => <td key={c.key} className={cx(NUM.includes(c.kind ?? '') && 'r num', c.kind === 'mono' && 'mono')}>{cell(c.kind, row.c[c.key], ys, c.zero)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function ReportCenterPage() {
  const { me } = useSession();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const loc = useLocation();
  const work = me?.work_date ?? todayIso();
  const wy = useWorkYear();
  const ys: YearSystem = me?.company?.year_system ?? 'B';
  const avail = useQuery({ queryKey: ['rpt-available'], queryFn: () => api.get<{ codes: string[] }>('/api/v1/rpt/available') });
  const codes = useMemo(() => new Set(avail.data?.codes ?? []), [avail.data]);
  // ?g=5 หรือ ?g=5,5.A (เปิดหลายกลุ่ม เช่น เมนูตรวจสอบข้อมูล)
  const [open, setOpen] = useState<Set<string>>(() => new Set((sp.get('g') ?? '1').split(',')));
  // ลิงก์ ?g= (จากเมนู/ผู้ช่วย) แม้กลุ่มเปิดอยู่แล้ว = เลื่อนไปกลุ่มนั้นและไฮไลต์ ให้เห็นว่าลิงก์ทำงาน (เจ้าของ 15/12/2569)
  useEffect(() => {
    const g = sp.get('g');
    if (!g) return;
    const gs = g.split(',');
    setOpen((o) => new Set([...o, ...gs]));
    const t = setTimeout(() => flash(document.querySelector<HTMLElement>(`.rpt-side .rpt-node[data-code="${CSS.escape(gs[0]!)}"]`)), 60);
    return () => clearTimeout(t);
  }, [sp, loc.key]);
  const [def, setDef] = useState<ReportDef | null>(null);
  const [vals, setVals] = useState<Vals>({});
  const [res, setRes] = useState<ReportResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const canCustom = useCan('RP.CUSTOM');
  const customs = useQuery({ queryKey: ['rpt-custom'], queryFn: () => api.get<CustomRpt[]>('/api/v1/rpt-custom') });
  const [custom, setCustom] = useState<CustomRpt | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [saveAs, setSaveAs] = useState<{ code: string; name: string; landscape: string } | null>(null);
  const [askDel, setAskDel] = useState(false);
  const pick = (x: ReportDef) => { setDef(x); setVals(defaults(x, work, wy)); setRes(null); setErr(null); setCustom(null); setHidden(new Set()); };
  const pickCustom = (c: CustomRpt) => {
    const base = findReport(c.base_code);
    if (!base) return toast(`ไม่พบรายงานต้นฉบับ ${c.base_code}`, 'bad');
    setDef(base); setVals({ ...defaults(base, work, wy), ...c.params }); setRes(null); setErr(null); setCustom(c); setHidden(new Set(c.hidden_cols));
  };
  const saveCustom = async (asNew: boolean) => {
    if (!def) return;
    const f = asNew && saveAs ? saveAs : { code: custom?.code ?? '', name: custom?.name ?? def.title, landscape: custom?.landscape == null ? '' : custom.landscape ? 'Y' : 'N' };
    const body = { code: f.code.toUpperCase(), base_code: def.code, name: f.name, params: valsRef.current, hidden_cols: [...hidden], landscape: f.landscape === '' ? null : f.landscape === 'Y' };
    try {
      const r = asNew || !custom ? await api.post<{ id: string }>('/api/v1/rpt-custom', body) : await api.put<{ id: string }>(`/api/v1/rpt-custom/${custom.id}`, body);
      toast(`บันทึกรายงาน ${body.code} ${body.name} แล้ว`); setSaveAs(null);
      await qc.invalidateQueries({ queryKey: ['rpt-custom'] });
      setCustom({ id: r.id, ...body }); setOpen((o) => new Set([...o, 'U']));
    } catch (e) { setErr(e); }
  };
  const delCustom = async () => {
    setAskDel(false);
    if (!custom) return;
    try { await api.del(`/api/v1/rpt-custom/${custom.id}`); toast(`ลบรายงาน ${custom.code} แล้ว`); setCustom(null); qc.invalidateQueries({ queryKey: ['rpt-custom'] }); } catch (e) { setErr(e); }
  };
  const valsRef = useRef(vals);
  valsRef.current = vals;
  // ลิงก์จากผู้ช่วยข้อมูลบริษัท (15/12/2569): ?r=รหัสรายงาน&ขอบเขต… = เปิดรายงานนั้นพร้อมขอบเขต แล้วดูให้ทันที
  // กดลิงก์เดิมซ้ำ = ดูใหม่ (ใช้ key ของการเปิดลิงก์ ไม่ใช่ข้อความ URL)
  const linked = useRef<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const code = sp.get('r');
    const x = code ? findReport(code) : null;
    if (!x || !codes.has(x.code) || linked.current === loc.key) return;
    linked.current = loc.key;
    const v = defaults(x, work, wy);
    for (const k of Object.keys(v)) { const s = sp.get(k); if (s !== null) v[k] = typeof v[k] === 'boolean' ? s === 'true' : s; }
    setDef(x); setVals(v); setRes(null); setErr(null); setCustom(null); setHidden(new Set());
    setOpen((o) => new Set([...o, ...x.code.split('.').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('.'))]));
    void exec(x.code, v);
    // จอแคบ (ต้นไม้อยู่บน รายงานอยู่ล่าง) = เลื่อนลงไปที่รายงาน
    setTimeout(() => { if (window.matchMedia('(max-width: 900px)').matches) mainRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); flash(mainRef.current?.querySelector<HTMLElement>('.rpt-scope h2') ?? null); }, 60);
  }, [sp, codes, work, wy, loc.key]);
  // กด F5 ขณะอยู่ในช่องวันที่: ออกจากช่องก่อนให้ค่าที่พิมพ์ถูกบันทึก แล้วจึงอ่านขอบเขตล่าสุด
  // ผลที่ได้ช้ากว่ารอบที่สั่งใหม่ = ทิ้ง (กดปุ่มช่วงวันที่ติด ๆ กัน)
  const runSeq = useRef(0);
  const exec = async (code: string, params: Vals) => {
    const n = ++runSeq.current;
    setBusy(true); setErr(null);
    try { const r = await api.post<ReportResult>(`/api/v1/rpt/${code}/run`, { params }); if (n === runSeq.current) setRes(r); }
    catch (e) { if (n === runSeq.current) setErr(e); }
    finally { if (n === runSeq.current) setBusy(false); }
  };
  const run = () => {
    if (!def || busy) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setTimeout(() => void exec(def.code, valsRef.current), 0);
  };
  // ปุ่มช่วงวันที่ด่วน = เปลี่ยนวันที่แล้วแสดงรายงานทันที (เจ้าของ 15/12/2569 "แสดงทันที")
  const quick = (p: Vals) => {
    if (!def) return;
    const v = { ...valsRef.current, ...p };
    valsRef.current = v; setVals(v);
    void exec(def.code, v);
  };
  // Ctrl+F2 = เลือกขอบเขตทั้งหมด (ล้างช่วงรหัส/เลขที่)
  const all = () => { if (!def) return; const v = { ...vals }; for (const f of def.filters) if (f.kind === 'range' || f.kind === 'docNo') { v[`${f.key}_from`] = ''; v[`${f.key}_to`] = ''; } setVals(v); toast('เลือกขอบเขตทั้งหมดแล้ว'); };
  // ผลที่แสดง/พิมพ์/ส่งออก: ตัดคอลัมน์ที่ซ่อน · ชื่อรายงานของผู้ใช้แทนชื่อต้นฉบับ
  const view = useMemo(() => res && { ...res, code: custom?.code ?? res.code, title: custom?.name ?? res.title, columns: res.columns.filter((c) => !hidden.has(c.key)), landscape: custom?.landscape ?? res.landscape }, [res, custom, hidden]);
  const print = () => {
    const st = document.createElement('style');
    st.textContent = `@page { size: A4 ${view?.landscape ? 'landscape' : 'portrait'}; margin: 10mm; }`;
    document.head.appendChild(st); window.print(); setTimeout(() => st.remove(), 500);
  };
  useHotkeys({ F5: run, 'Ctrl+F2': all, 'Ctrl+P': res ? print : undefined }, [def, vals, res]);
  return (
    <div className="page" data-tone="reports">
      <div className="no-print"><PageHead eyebrow="รายงาน" title="พิมพ์รายงาน" lead="เลือกรายงานจากต้นไม้ (พิมพ์รหัสรายงานได้ เช่น 1.4.1 = 141) → กรอกขอบเขต (ว่าง = ทั้งหมด, Ctrl+F2 เลือกทั้งหมด) → F5 แสดงรายงาน → พิมพ์/บันทึก PDF หรือส่งออก Excel" /></div>
      <div className="rpt-layout">
        <aside className="rpt-side no-print">
          <ErrorBox error={avail.error} />
          <Tree nodes={REPORT_TREE} sel={custom ? null : def?.code ?? null} open={open} toggle={(c) => setOpen((o) => { const n = new Set(o); if (n.has(c)) n.delete(c); else n.add(c); return n; })} pick={pick} avail={codes} />
          <ul className="rpt-tree">
            <li><button type="button" className="rpt-node" onClick={() => setOpen((o) => { const n = new Set(o); if (n.has('U')) n.delete('U'); else n.add('U'); return n; })}>{open.has('U') ? '⊟' : '⊞'} U รายงานที่สร้างเอง ({customs.data?.length ?? 0})</button>
              {open.has('U') && <ul className="rpt-tree">
                {customs.data?.map((c) => <li key={c.id}><button type="button" className={cx('rpt-leaf', custom?.id === c.id && 'on')} disabled={!codes.has(c.base_code)} onClick={() => pickCustom(c)} title={`จากรายงาน ${c.base_code}`}>{c.code} {c.name}</button></li>)}
                {!customs.data?.length && <li className="muted small" style={{ padding: '2px 8px' }}>เลือกรายงานต้นฉบับ กำหนดขอบเขต/คอลัมน์ แล้วกด "บันทึกเป็นรายงานของฉัน"</li>}
              </ul>}
            </li>
          </ul>
        </aside>
        <section className="rpt-main" ref={mainRef}>
          {!def && <p className="empty no-print">เลือกรายงานจากต้นไม้ด้านซ้าย</p>}
          {def && <div className="rpt-scope no-print">
            <h2>{custom ? <>{custom.code}. {custom.name} <span className="muted small">(จากรายงาน {def.code} {def.title})</span></> : <>{def.code}. {def.title}</>}</h2>
            <div className="rpt-filters">{def.filters.map((f) => <FilterField key={f.key} f={f} v={vals} set={(p) => setVals((x) => ({ ...x, ...p }))} quick={quick} />)}</div>
            <div className="toolbar"><button className="primary" disabled={busy} onClick={run}>{busy ? 'กำลังประมวลผล…' : 'แสดงรายงาน'} <kbd>F5</kbd></button><button onClick={all}>ขอบเขตทั้งหมด <kbd>Ctrl+F2</kbd></button>
              {canCustom('add') && <button onClick={() => setSaveAs({ code: '', name: custom?.name ?? def.title, landscape: '' })} title="บันทึกขอบเขตและคอลัมน์ที่เลือกเป็นรายงานใหม่ (S-RD-03/04)">💾 บันทึกเป็นรายงานของฉัน</button>}
              {custom && canCustom('edit') && <button onClick={() => saveCustom(false)} title="บันทึกขอบเขต/คอลัมน์ปัจจุบันทับรายงานนี้">บันทึกทับ {custom.code}</button>}
              {custom && canCustom('delete') && <button onClick={() => setAskDel(true)}>ลบรายงาน {custom.code}</button>}
              {res && <><button onClick={print}>🖨 พิมพ์ / PDF <kbd>Ctrl+P</kbd></button><button onClick={() => download(view!, 'xls', me?.company?.name_th ?? '', ys)} title="ส่งออกรายงานนี้เป็นแฟ้ม Excel (.xlsx)">📊 ส่งออก Excel</button><button onClick={() => download(view!, 'csv', me?.company?.name_th ?? '', ys)}>CSV</button><button onClick={() => download(view!, 'txt', me?.company?.name_th ?? '', ys)}>ข้อความ</button></>}</div>
          </div>}
          <ErrorBox error={err} />
          {view && <div className="rpt-out">
            {res && <details className="rpt-cols no-print"><summary>คอลัมน์ที่แสดง ({view.columns.length}/{res.columns.length})</summary>
              {res.columns.map((c) => <label key={c.key}><input type="checkbox" checked={!hidden.has(c.key)} onChange={(e) => setHidden((h) => { const n = new Set(h); if (e.target.checked) n.delete(c.key); else n.add(c.key); return n; })} /> {c.label}</label>)}</details>}
            <div className="rpt-head"><b>{me?.company?.name_th}</b><h3>{view.code}. {view.title}</h3>{view.subtitle && <p>{view.subtitle}</p>}<p className="small muted">พิมพ์วันที่ {formatDate(todayIso(), ys)}</p></div>
            {view.truncated && <p className="bad small no-print">ข้อมูลมาก แสดงบางส่วน — จำกัดขอบเขตให้แคบลง (รายละเอียดแสดงเมื่อไม่เกิน 5,000 เอกสาร)</p>}
            <div className="table-wrap">
              <table className={cx('grid report', view.columns.length > 16 && 'rpt-wide')}>
                <thead><tr>{view.columns.map((c) => <th key={c.key} className={cx(['money', 'qty', 'int'].includes(c.kind ?? '') && 'r', !c.width && 'rpt-flex')} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {view.rows.map((row, i) => row.sub ? (
                    <tr key={i} className="rpt-subrow"><td colSpan={view.columns.length}><SubTable s={row.sub} ys={ys} muted={row.muted} /></td></tr>
                  ) : (
                    <tr key={i} className={rowCls(row)}
                      onClick={() => row.link && nav(row.link)}>
                      {view.columns.map((c) => <td key={c.key} className={cx(['money', 'qty', 'int'].includes(c.kind ?? '') && 'r num', c.kind === 'mono' && 'mono', c.nowrap && 'rpt-nowrap')}>{cell(c.kind, row.c[c.key], ys, c.zero)}</td>)}
                    </tr>
                  ))}
                  {!view.rows.length && <tr><td colSpan={view.columns.length} className="empty">ไม่มีข้อมูลตามขอบเขตนี้</td></tr>}
                </tbody>
              </table>
            </div>
          </div>}
          <KeyHints keys={[['F5', 'แสดงรายงาน'], ['Ctrl+F2', 'ขอบเขตทั้งหมด'], ['Ctrl+P', 'พิมพ์'], ['คลิกแถว', 'เปิดเอกสาร']]} />
        </section>
      </div>
      {saveAs && <Modal title="บันทึกเป็นรายงานของฉัน" size="confirm" onClose={() => setSaveAs(null)} footer={<><button onClick={() => setSaveAs(null)}>ยกเลิก</button><button className="primary" onClick={() => saveCustom(true)}>บันทึก</button></>}>
        <p className="small muted">จากรายงาน {def?.code} {def?.title} — เก็บขอบเขตที่กรอกไว้ และคอลัมน์ที่ซ่อน</p>
        <div className="form-grid">
          <Field label="รหัสรายงาน" req hint="เช่น U01 (อังกฤษ/ตัวเลข ไม่เกิน 10)"><input className="mono" value={saveAs.code} maxLength={10} autoFocus onChange={(e) => setSaveAs({ ...saveAs, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="พิมพ์แนว"><select value={saveAs.landscape} onChange={(e) => setSaveAs({ ...saveAs, landscape: e.target.value })}><option value="">ตามต้นฉบับ</option><option value="N">แนวตั้ง</option><option value="Y">แนวนอน</option></select></Field>
          <Field label="ชื่อรายงาน (หัวรายงาน)" req wide><input value={saveAs.name} maxLength={120} onChange={(e) => setSaveAs({ ...saveAs, name: e.target.value })} /></Field>
        </div>
      </Modal>}
      {askDel && custom && <Confirm title="ลบรายงานของฉัน" danger text={`ลบรายงาน ${custom.code} ${custom.name}? (รายงานต้นฉบับ ${custom.base_code} ไม่กระทบ)`} okText="ลบ" onOk={delCustom} onClose={() => setAskDel(false)} />}
    </div>
  );
}
