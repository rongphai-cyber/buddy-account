import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DOC_LINE_COLS, docKeyCols, EXPORT_LISTS, exportFileName, exportHasLines, exportLineRows, exportMenuOf, exportRows, exportWorkbook, formatDate, JOURNAL_KEY_COLS, JOURNAL_LINE_COLS,
  MONTH_TH, PERIOD_LABELS, periodRange, periodText, todayIso, usedCols, yearToCe, type ExportCol, type PeriodKind, type XlsxCell, type XlsxOutSheet,
} from '@buddy/core';
import { api } from '../api';
import { useCan, useSession } from '../session';
import { trUi } from '../i18n';
import { DateInput, ErrorBox, Field, Modal, navKey, toast, useHotkeys, useYearSystem } from '../ui';
import { SearchPick } from './LkSelect';
import { downloadXlsx } from './ExcelExport';
import { RangePicks } from '../RangePicks';

/**
 * ปุ่ม "⬇ ส่งออก Excel" + หน้าต่างเลือกเงื่อนไข — ใช้ร่วมทุกหน้ารายการ (HANDOFF 215 · เจ้าของ 30/11/2569)
 * วางที่หัวหน้า (PageHead actions) ก่อนปุ่ม "+ เพิ่ม…" · มือถือเหลือรูป ⬇ (มีคำอธิบายเมื่อชี้/กดค้าง)
 * หน้าต่างเริ่มจากเงื่อนไขบนจอ: ช่วงเวลา · ลูกค้า/ผู้จำหน่าย · สถานะ (ค่าเริ่มต้น ไม่รวมที่ยกเลิก) · ประเภทเอกสาร · ตัวกรองอื่นของหน้าจอ · คำค้นหา · รูปแบบ
 * Enter = ช่องถัดไป (ช่องสุดท้าย = ส่งออก) · F9 = ส่งออก · Esc = ปิด · ก่อนส่งออกแสดงจำนวนที่ตรงเงื่อนไข
 * ข้อมูลทั้งหมดที่ตรงเงื่อนไขมาจาก server (POST /api/v1/list-export — ไม่ใช่เฉพาะแถวที่เห็นบนจอ) แล้วสร้างแฟ้ม .xlsx ในเครื่อง
 */
type Opt = [string, string];
export interface ExportSelect { param: string; label: string; value: string; options: Opt[] }
export interface ListExportProps {
  /** API รายการของหน้าจอ (ต้องอยู่ใน EXPORT_LISTS) */
  api: string;
  /** ชื่อหน้าจอ = ชื่อแฟ้ม/แผ่นงาน */
  title: string;
  /** เงื่อนไขอื่นที่ส่งต่อ API ตามเดิม (เช่น การเรียง สมุด direction) */
  params?: Record<string, string | number | boolean | null | undefined>;
  /** คำค้นหาบนจอ (undefined = หน้าจอนี้ไม่มีช่องค้นหา) */
  q?: string;
  /** ช่วงวันที่บนจอ (ว่างทั้งคู่ = ทุกวันที่) · ไม่ส่ง = หน้าจอนี้ไม่มีวันที่ */
  range?: { from?: string | null; to?: string | null };
  /** ชื่อช่องช่วงเวลา (ค่าเริ่มต้น "ช่วงเวลา (วันที่เอกสาร)") */
  dateLabel?: string;
  party?: 'customer' | 'supplier';
  status?: { value: string; options: Opt[] };
  types?: { value: string; options: Opt[] };
  selects?: ExportSelect[];
  /** คอลัมน์ 1 แถวต่อรายการ */
  cols: ExportCol[];
  /** คำนับ เช่น ใบ ราย รายการ */
  word?: string;
}

/** สถานะของเอกสาร: ค่าเริ่มต้นไม่รวมที่ยกเลิก — หน้าจอเลือก "ยกเลิก" ไว้ = เฉพาะที่ยกเลิก */
export const DOC_STATUS_OPTS: Opt[] = [['N', 'ไม่รวมที่ยกเลิก'], ['all', 'รวมเอกสารที่ยกเลิก'], ['C', 'เฉพาะที่ยกเลิก']];
export const docStatus = (screen: string | undefined) => ({ value: screen === 'C' ? 'C' : 'N', options: DOC_STATUS_OPTS });
/** สถานะของข้อมูลหลัก (A ใช้งาน · I เลิกใช้) */
export const masterStatus = (screen: string) => ({ value: screen, options: [['A', 'เฉพาะที่ใช้งาน'], ['I', 'เฉพาะที่เลิกใช้'], ['all', 'ทั้งหมด']] as Opt[] });
/** แถบประเภทเอกสาร (useTypeTabs) → ตัวเลือกประเภท */
export const typeOpts = (tt: { tab: string; types?: Array<{ id: string; code: string; name_th: string }> }) =>
  (tt.types?.length ?? 0) > 1 ? { value: tt.tab, options: [['', 'ทุกประเภท'], ...tt.types!.map((t): Opt => [t.id, `${t.code} ${t.name_th}`])] as Opt[] } : undefined;
const PARTY_WORD = { customer: 'ลูกค้า', supplier: 'ผู้จำหน่าย' } as const;
type Row = Record<string, unknown> & { id: string };
type Line = Record<string, unknown> & { header_id: string };

export function ListExportButton(p: ListExportProps) {
  const [open, setOpen] = useState(false);
  const menu = exportMenuOf(p.api, p.params ?? {});
  const can = useCan(menu ?? 'ALL');
  const ok = !!menu && can('print');
  const why = ok ? 'ส่งออกรายการนี้เป็นแฟ้ม Excel (.xlsx) — เลือกช่วงเวลา/ลูกค้า/สถานะได้' : 'ไม่มีสิทธิ์พิมพ์/ส่งออกในเมนูนี้ — ติดต่อผู้ดูแลระบบ';
  return <>
    <button type="button" className="export-btn" disabled={!ok} title={why} aria-label="ส่งออก Excel" onClick={() => setOpen(true)}><span aria-hidden="true">⬇</span><span className="lbl"> ส่งออก Excel</span></button>
    {open && <ExportDialog {...p} onClose={() => setOpen(false)} />}
  </>;
}

function useDebounced<T>(v: T, ms = 350) {
  const [x, setX] = useState(v);
  const key = JSON.stringify(v);
  useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return x;
}

function ExportDialog(p: ListExportProps & { onClose: () => void }) {
  const { me } = useSession();
  const ys = useYearSystem();
  const today = me?.work_date ?? todayIso();
  const spec = EXPORT_LISTS[p.api];
  const hasLines = exportHasLines(spec);
  const hasDate = !!p.range;
  const word = p.word ?? (spec?.src ? 'ใบ' : 'รายการ');
  const sysYear = (ce: number) => String(ys === 'B' ? ce + 543 : ce);
  const [kind, setKind] = useState<PeriodKind>(p.range && !p.range.from && !p.range.to ? 'all' : 'custom');
  const [from, setFrom] = useState(p.range?.from ?? '');
  const [to, setTo] = useState(p.range?.to ?? '');
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [year, setYear] = useState(sysYear(Number(today.slice(0, 4))));
  const [party, setParty] = useState<{ id: string; code: string; name?: string | null } | null>(null);
  const [status, setStatus] = useState(p.status?.value ?? '');
  const [type, setType] = useState(p.types?.value ?? '');
  const [sel, setSel] = useState<Record<string, string>>(Object.fromEntries((p.selects ?? []).map((s) => [s.param, s.value])));
  const [q, setQ] = useState(p.q ?? '');
  const [format, setFormat] = useState<'head' | 'lines'>('head');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  const yearCe = /^\d{2,4}$/.test(year.trim()) ? yearToCe(Number(year.trim()), ys) : 0;
  const range = hasDate ? periodRange(kind, { today, fiscalYears: me?.fiscal_years, month, year: yearCe, from, to }) : null;
  const badRange = hasDate && !range;
  const params = useMemo(() => {
    const o: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(p.params ?? {})) if (v !== undefined && v !== null && v !== '') o[k] = v;
    if (p.q !== undefined && q.trim()) o.q = q.trim();
    if (hasDate) { delete o.from; delete o.to; if (range?.from) o.from = range.from; if (range?.to) o.to = range.to; }
    if (p.party && party) o.party_id = party.id;
    if (p.status && status) o.status = status;
    if (p.types && type) o.type_id = type;
    for (const s of p.selects ?? []) if (sel[s.param]) o[s.param] = sel[s.param]!; else delete o[s.param];
    return o;
  }, [p.params, p.q, q, hasDate, range?.from, range?.to, p.party, party, p.status, status, p.types, type, p.selects, sel]);
  const lines = hasLines && format === 'lines';
  const countKey = useDebounced({ params, lines, badRange });
  const count = useQuery({
    queryKey: ['list-export-count', p.api, countKey], enabled: !countKey.badRange,
    queryFn: () => api.post<{ count: number; lines?: number; too_many?: boolean; message?: string }>('/api/v1/list-export', { api: p.api, params: countKey.params, lines: countKey.lines, count_only: true, screen: p.title }),
  });
  const tooMany = !!count.data?.too_many;

  const conditions = (): Array<[string, string]> => {
    const out: Array<[string, string]> = [];
    if (hasDate) out.push([p.dateLabel ?? 'ช่วงเวลา (วันที่เอกสาร)', periodText(range, ys)]);
    if (p.party) out.push([PARTY_WORD[p.party], party ? `${party.code} ${party.name ?? ''}`.trim() : 'ทุกราย']);
    if (p.status) out.push(['สถานะ', p.status.options.find(([v]) => v === status)?.[1] ?? status]);
    if (p.types) out.push(['ประเภทเอกสาร', p.types.options.find(([v]) => v === type)?.[1] ?? 'ทุกประเภท']);
    for (const s of p.selects ?? []) out.push([s.label, s.options.find(([v]) => v === (sel[s.param] ?? ''))?.[1] ?? '']);
    if (p.q !== undefined && q.trim()) out.push(['ค้นหา', q.trim()]);
    if ((me?.branches.length ?? 0) > 1) out.push(['สาขา', me?.branch ? `${me.branch.code} ${me.branch.name}` : 'ทุกสาขา']);
    if (hasLines) out.push(['รูปแบบ', lines ? 'หัวเอกสาร + รายการ (1 แถวต่อบรรทัด)' : 'หัวเอกสาร (1 แถวต่อใบ)']);
    return out;
  };

  const run = async () => {
    if (busy) return;
    if (badRange) { toast(kind === 'custom' ? 'วันที่ตั้งแต่ต้องไม่หลังวันที่ถึง — แก้ช่วงวันที่ก่อน' : 'เลือกเดือน/ปีให้ครบก่อน (ปีตามระบบปีของบริษัท เช่น 2569)', 'warn'); return; }
    if (tooMany) { toast(count.data?.message ?? 'ข้อมูลมากเกินไป — เลือกช่วงเวลาให้สั้นลง', 'warn'); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ count: number; rows: Row[]; lines?: Line[] }>('/api/v1/list-export', { api: p.api, params, lines, screen: p.title });
      if (!r.rows.length) { toast('ไม่มีข้อมูลตามเงื่อนไขนี้ — เปลี่ยนช่วงเวลา/เงื่อนไขแล้วลองใหม่', 'warn'); return; }
      // บริษัทสาขาเดียว: ไม่ส่งออกคอลัมน์สาขา (บนจอก็ไม่แสดง) · หัวคอลัมน์ตามภาษาหน้าจอ
      const multiBranch = (me?.branches.length ?? 0) > 1;
      const tl = <R,>(cs: Array<ExportCol<R>>): Array<ExportCol<R>> => cs.filter((c) => multiBranch || c.key !== 'branch_code').map((c) => ({ ...c, label: trUi(c.label) }));
      const partyWord = p.party ? PARTY_WORD[p.party] : null;
      let sheetRows: XlsxCell[][];
      if (lines) {
        const keyCols = spec?.src === 'journal' ? JOURNAL_KEY_COLS : docKeyCols(partyWord);
        const lineCols = spec?.src === 'journal' ? JOURNAL_LINE_COLS : DOC_LINE_COLS;
        sheetRows = exportLineRows(tl(usedCols(keyCols, r.rows)), tl(usedCols(lineCols, r.lines ?? [])), r.rows, r.lines ?? [], ys);
      } else sheetRows = exportRows(tl(usedCols(p.cols, r.rows)), r.rows, ys);
      const n = `${r.rows.length.toLocaleString()} ${word}${lines ? ` · ${(r.lines?.length ?? 0).toLocaleString()} บรรทัด` : ''}`;
      const now = new Date();
      const sheets: XlsxOutSheet[] = exportWorkbook({
        title: p.title, company: `${me?.company?.code ?? ''} ${me?.company?.name_th ?? ''}`.trim(), rows: sheetRows, conditions: conditions(), count: n,
        exportedAt: `${formatDate(today, ys)} ${now.toTimeString().slice(0, 5)}`, exportedBy: `${me?.user.username ?? ''} ${me?.user.display_name ?? ''}`.trim(),
      }).map((s, i) => ({ ...s, name: trUi(s.name), rows: i === 0 ? s.rows : s.rows.map((row) => row.map((c) => (c && typeof c === 'object' && c.bold && typeof c.v === 'string' ? { ...c, v: trUi(c.v) } : c))) }));
      const file = exportFileName(me?.company?.code ?? '', p.title, range, ys);
      downloadXlsx(file, sheets);
      toast(`ส่งออก ${n} แล้ว — แฟ้ม ${file}.xlsx`);
      p.onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: () => void run(), 'Ctrl+S': () => void run() }, [run]);

  // เงื่อนไขเพิ่งเปลี่ยน (รอหน่วงเวลา/กำลังนับ) = ยังไม่แสดงจำนวนเดิม
  const pending = JSON.stringify(countKey) !== JSON.stringify({ params, lines, badRange }) || count.isFetching;
  const countText = badRange ? 'ช่วงวันที่ไม่ถูกต้อง' : pending ? 'กำลังนับ…' : count.error ? '' : count.data
    ? tooMany ? count.data.message ?? '' : `พบ ${count.data.count.toLocaleString()} ${word}${lines && count.data.lines !== undefined ? ` · ${count.data.lines.toLocaleString()} บรรทัด` : ''}` : '';
  return (
    <Modal title="ส่งออก Excel" onClose={p.onClose}
      footer={<><button type="button" onClick={p.onClose}>ปิด <kbd>Esc</kbd></button><button type="button" className="primary" disabled={busy || badRange || tooMany || count.data?.count === 0} onClick={() => void run()}>{busy ? 'กำลังส่งออก…' : '⬇ ส่งออก Excel'} <kbd>F9</kbd></button></>}>
      <p className="hint">{p.title} — ส่งออกทุกรายการที่ตรงเงื่อนไข (ไม่ใช่เฉพาะที่เห็นบนจอ) ไม่เกิน 50,000 รายการต่อแฟ้ม</p>
      <ErrorBox error={err ?? count.error} />
      <div className="form-grid export-form" onKeyDown={(e) => navKey(e, () => void run())}>
        {hasDate && <>
          <Field label={p.dateLabel ?? 'ช่วงเวลา (วันที่เอกสาร)'} wide>
            <select value={kind} autoFocus onChange={(e) => setKind(e.target.value as PeriodKind)} aria-label="ช่วงเวลา">
              {PERIOD_LABELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          {kind === 'month' && <Field label="เดือน"><select value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="เดือน">{MONTH_TH.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>}
          {(kind === 'month' || kind === 'year') && <Field label={`ปี (${ys === 'B' ? 'พ.ศ.' : 'ค.ศ.'})`} hint={ys === 'B' ? 'เช่น 2569' : 'เช่น 2026'}><input value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} aria-label="ปี" /></Field>}
          {kind === 'custom' && <>
            <Field label="ตั้งแต่"><DateInput value={from} onChange={setFrom} invalid={badRange} /></Field>
            <Field label="ถึง"><DateInput value={to} onChange={setTo} invalid={badRange} /></Field>
            <Field label="ช่วงด่วน"><RangePicks compact from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} /></Field>
          </>}
          <p className="muted small wide-row" data-testid="export-range">{badRange ? <span className="bad">{kind === 'custom' ? 'วันที่ตั้งแต่ต้องไม่หลังวันที่ถึง' : 'เลือกเดือน/ปีให้ครบ'}</span> : `ช่วงที่ส่งออก: ${periodText(range, ys)}`}</p>
        </>}
        {p.party && <Field label={`${PARTY_WORD[p.party]} (ว่าง = ทุกราย)`} wide>
          <SearchPick<{ id: string; code: string; name: string }> endpoint={p.party === 'customer' ? '/api/v1/customers' : '/api/v1/suppliers'} value={party} addNew={false} autoFocus={!hasDate}
            label={(r: { name: string }) => r.name} placeholder={`พิมพ์รหัส/ชื่อ${PARTY_WORD[p.party]} หรือ F4 · ว่าง = ทุกราย`} onPick={(r: { id: string; code: string; name: string } | null) => setParty(r ? { id: r.id, code: r.code, name: r.name } : null)} aria-label={PARTY_WORD[p.party]} />
        </Field>}
        {p.status && <Field label="สถานะ"><select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="สถานะ">{p.status.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
        {p.types && <Field label="ประเภทเอกสาร"><select value={type} onChange={(e) => setType(e.target.value)} aria-label="ประเภทเอกสาร">{p.types.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
        {(p.selects ?? []).map((s) => <Field key={s.param} label={s.label}><select value={sel[s.param] ?? ''} onChange={(e) => setSel((m) => ({ ...m, [s.param]: e.target.value }))} aria-label={s.label}>{s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>)}
        {p.q !== undefined && <Field label="ค้นหา (ว่าง = ทั้งหมด)" wide><input value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} aria-label="ค้นหา" /></Field>}
        {hasLines && <Field label="รูปแบบ" wide>
          <select value={format} onChange={(e) => setFormat(e.target.value as 'head')} aria-label="รูปแบบ">
            <option value="head">หัวเอกสาร — 1 แถวต่อใบ</option>
            <option value="lines">หัวเอกสาร + รายการ — 1 แถวต่อบรรทัด</option>
          </select>
        </Field>}
      </div>
      <p className="export-count" role="status" aria-live="polite"><b>{countText}</b></p>
    </Modal>
  );
}
