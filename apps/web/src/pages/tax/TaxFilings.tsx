import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, fmt, MONTH_TH, TAX_FILING_FORMS, taxDueDate, taxFormTh, todayIso, type TaxFilingForm, type TaxFilingState } from '@buddy/core';
import { api } from '../../api';
import { useCan, useSession } from '../../session';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';
import { downloadXlsx } from '../../components/ExcelExport';
import { ReasonInput } from '../../components/ReasonInput';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Modal, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, toastError, useHotkeys, useYearSystem } from '../../ui';

/**
 * ติดตามการยื่นภาษี (เจ้าของ 10/12/2569 "ขอทำติดตามการยื่นภาษี แต่ไม่ต้องลงบัญชีให้ เพราะต้องทำเอกสารการจ่ายชำระเองก่อน")
 * ตาราง 12 เดือน × ภ.พ.30 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53 ภ.พ.36: ครบกำหนด · เลยกำหนด · ยื่นแล้ว (ยอด + ไฟล์แนบ) — คลิกช่องเพื่อบันทึก/เปิดดู
 */
interface Filing { id: string; form: TaxFilingForm; period: string; filing_no: number; branch_id: string | null; branch_code: string | null; filed_date: string; channel: string; tax_amount: string; surcharge: string; penalty: string; receipt_no: string | null; paid_date: string | null; status: string; system_tax: string | null; files: number }
interface PayFiling { id: string; period: string; filing_no: number; filed_date: string; amount: string; surcharge: string; receipt_no: string | null; status: string }
interface Cell { due: string; system_tax: string; system_count: number; required: boolean; state: TaxFilingState; filings: Filing[]; payroll: PayFiling[] }
interface Grid { year: number; branch_id: string | null; today: string; rows: Array<{ month: string; vat_registered: boolean; cells: Record<TaxFilingForm, Cell> }> }
interface FilingFull { id: string; form: TaxFilingForm; period: string; filing_no: number; branch_id: string | null; filed_date: string; channel: 'I' | 'O'; base_amount: string; output_vat: string; input_vat: string; carry_amount: string; tax_amount: string;
  headcount: number; surcharge: string; penalty: string; paid_date: string | null; filing_ref: string | null; receipt_no: string | null; payment_ref: string | null; note: string | null; status: string; cancel_reason: string | null; system_tax: string | null; due: string }
interface Sys { base_amount: string; output_vat: string; input_vat: string; carry_amount: string; tax_amount: string; headcount: number }

const FORMS = TAX_FILING_FORMS.map((f) => f.code);
const STATE: Record<TaxFilingState, { tone?: 'm' | 'c' | 'd' | 'x'; text: string }> = {
  filed: { tone: 'm', text: '✓ ยื่นแล้ว' }, late: { tone: 'c', text: 'เลยกำหนด' }, soon: { tone: 'd', text: 'ใกล้ครบกำหนด' }, open: { tone: 'x', text: 'ยังไม่ถึงกำหนด' }, none: { text: '—' },
};

export function TaxFilingsPage() {
  const nav = useNavigate();
  const { me } = useSession();
  const ys = useYearSystem();
  const can = useCan('FI.TAX.FILE');
  const qc = useQueryClient();
  const today = me?.work_date ?? todayIso();
  const branches = me?.branches ?? [];
  const multi = branches.length > 1;
  const hq = branches.find((b) => b.is_head_office) ?? branches[0];
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  // หลายสาขา: ค่าเริ่มต้น = สาขาที่เลือกอยู่ (ภ.พ.30 ยื่นแยกสาขา) · สาขาเดียว = สำนักงานใหญ่
  const [branch, setBranch] = useState<string>(me?.branch?.id ?? hq?.id ?? '');
  const grid = useQuery({ queryKey: ['tax-filings', year, branch], queryFn: () => api.get<Grid>('/api/v1/tax/filings', { year, branch_id: branch }), placeholderData: (p) => p });
  const [cell, setCell] = useState<{ month: string; form: TaxFilingForm } | null>(null);
  const [form, setForm] = useState<{ id: string | null; form: TaxFilingForm; month: string; filing_no: number } | null>(null);
  const be = (y: number) => (ys === 'B' ? y + 543 : y);
  const monthText = (m: string) => `${MONTH_TH[Number(m.slice(5, 7)) - 1]} ${be(Number(m.slice(0, 4)))}`;
  const years = [...new Set([...Array.from({ length: 6 }, (_, i) => Number(today.slice(0, 4)) - 4 + i), year])].sort((a, b) => a - b);
  const reload = () => qc.invalidateQueries({ queryKey: ['tax-filings'] });
  const rows = grid.data?.rows ?? [];
  const alerts = useMemo(() => rows.flatMap((r) => FORMS.map((f) => ({ month: r.month, form: f, c: r.cells[f] }))).filter((x) => x.c.state === 'late' || x.c.state === 'soon'), [rows]);
  const open = (month: string, f: TaxFilingForm) => {
    const c = rows.find((r) => r.month === month)?.cells[f];
    if (c && !c.filings.length && !c.payroll.length) { if (can('add')) setForm({ id: null, form: f, month, filing_no: 0 }); else toast('ไม่มีสิทธิ์บันทึกการยื่น — ติดต่อผู้ดูแลระบบ', 'bad'); return; }
    setCell({ month, form: f });
  };
  const newOne = () => {
    // เดือนล่าสุดที่ถึงกำหนดแล้วแต่ยังไม่ยื่น (ภ.พ.30 ก่อน) — ไม่มี = เดือนก่อนของวันทำงาน
    const due = rows.flatMap((r) => FORMS.map((f) => ({ month: r.month, f, c: r.cells[f] }))).find((x) => x.c.state === 'late' || x.c.state === 'soon');
    const prev = (() => { const [y, m] = today.split('-').map(Number) as [number, number]; return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();
    setForm({ id: null, form: due?.f ?? 'PP30', month: due?.month ?? prev, filing_no: 0 });
  };
  useHotkeys({ Insert: can('add') && !form && !cell ? newOne : undefined }, [rows, form, cell]);
  const exportXlsx = () => {
    const head = ['เดือนภาษี', ...FORMS.flatMap((f) => [`${taxFormTh(f)} สถานะ`, `${taxFormTh(f)} ครบกำหนด`, `${taxFormTh(f)} วันที่ยื่น`, `${taxFormTh(f)} ภาษีที่ยื่น`, `${taxFormTh(f)} ตามแฟ้มภาษี`])];
    const body = rows.map((r) => [monthText(r.month), ...FORMS.flatMap((f) => {
      const c = r.cells[f]; const fs = c.filings.filter((x) => x.status === 'A'); const ps = c.payroll.filter((x) => x.status === 'A');
      const filedDate = fs[0]?.filed_date ?? ps[0]?.filed_date ?? '';
      const tax = fs.length ? fs.reduce((s, x) => s.plus(d(x.tax_amount)), d(0)).toNumber() : ps.length ? ps.reduce((s, x) => s.plus(d(x.amount)), d(0)).toNumber() : '';
      return [STATE[c.state].text, c.due, filedDate, tax, d(c.system_tax).toNumber()];
    })]);
    downloadXlsx(`ติดตามการยื่นภาษี ${be(year)}`, [{ name: 'ติดตามการยื่นภาษี', rows: [head, ...body], freeze: 1, widths: [16, ...FORMS.flatMap(() => [14, 12, 12, 14, 14])] }]);
  };
  return (
    <div className="page" data-tone="tax">
      <PageHead eyebrow="ภาษี" title="ติดตามการยื่นภาษี"
        lead="บันทึกยอดที่ยื่นกรมสรรพากรจริง แนบแบบที่ยื่นและใบเสร็จ — หน้านี้ไม่ลงบัญชี (บันทึกการจ่ายชำระเองที่ใบสำคัญจ่าย/สมุดรายวัน) · คลิกช่องเพื่อบันทึกหรือเปิดดู"
        actions={<>
          <button type="button" className="export-btn" onClick={exportXlsx} disabled={!rows.length} title="ส่งออกตารางติดตามของปีนี้เป็น Excel"><span aria-hidden="true">⬇</span><span className="lbl"> ส่งออก Excel</span></button>
          <button onClick={() => nav(`/tax/reconcile?from=${year}-01&to=${year}-12`)}>📊 เปรียบเทียบกับบัญชี</button>
          {can('add') && <button className="primary" onClick={newOne}>+ บันทึกการยื่น <kbd>Ins</kbd></button>}
        </>} />
      <div className="toolbar">
        <label>ปีภาษี <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="ปีภาษี">{years.map((y) => <option key={y} value={y}>{be(y)}</option>)}</select></label>
        {multi && <label>สาขาที่ยื่น <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขาที่ยื่น">
          {branches.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}{b.is_head_office ? ' (สำนักงานใหญ่)' : ''}</option>)}
          <option value="">ยื่นรวมทุกสาขา (ได้รับอนุมัติให้ยื่นรวม)</option></select></label>}
        <span className="hint">ครบกำหนดตามยื่นทางอินเทอร์เน็ต (ภ.พ.30 วันที่ 23 · ภ.ง.ด./ภ.พ.36 วันที่ 15 ของเดือนถัดไป) ตรงเสาร์–อาทิตย์เลื่อนเป็นวันจันทร์ — วันหยุดราชการอื่นตรวจเอง</span>
      </div>
      <ErrorBox error={grid.error} />
      {!!alerts.length && <details className="notebox" role="status" open={alerts.length <= 4}>
        <summary>ต้องยื่น {alerts.length} รายการ{alerts.some((x) => x.c.state === 'late') && ` (เลยกำหนด ${alerts.filter((x) => x.c.state === 'late').length})`}</summary>
        <ul className="small">{alerts.slice(0, 24).map((x) => <li key={x.month + x.form}>
          <button className="link" onClick={() => open(x.month, x.form)}>{taxFormTh(x.form)} {monthText(x.month)}</button> — {x.c.state === 'late' ? 'เลยกำหนด' : 'ครบกำหนด'} <DateText v={x.c.due} />{!d(x.c.system_tax).isZero() && <> · ตามแฟ้มภาษี {fmt(x.c.system_tax)} บาท</>}
        </li>)}</ul></details>}
      {grid.isLoading ? <p className="muted">กำลังโหลด…</p> : (
        <div className="table-wrap">
          <table className="grid tax-track" style={{ minWidth: 980 }}>
            <thead><tr><th style={{ width: 120 }}>เดือนภาษี</th>{TAX_FILING_FORMS.map((f) => <th key={f.code} title={f.desc}>{f.th}<div className="muted small">{f.desc}</div></th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.month}>
                <td><b>{monthText(r.month)}</b>{!r.vat_registered && <div className="muted small">ไม่ได้จด VAT</div>}</td>
                {FORMS.map((f) => { const c = r.cells[f]; const fs = c.filings.filter((x) => x.status === 'A'); const ps = c.payroll.filter((x) => x.status === 'A'); const s = STATE[c.state];
                  const tax = fs.reduce((t, x) => t.plus(d(x.tax_amount)), d(0)).plus(ps.reduce((t, x) => t.plus(d(x.amount)), d(0)));
                  const files = fs.reduce((t, x) => t + x.files, 0);
                  return (
                    <td key={f} className={cx('row-open', 'tax-cell', `st-${c.state}`)} tabIndex={0} role="button" aria-label={`${taxFormTh(f)} ${monthText(r.month)} ${s.text}`}
                      onClick={() => open(r.month, f)} onKeyDown={(e) => e.key === 'Enter' && open(r.month, f)}>
                      {c.state === 'none' ? <span className="muted">—</span> : <Pill tone={s.tone}>{s.text}</Pill>}
                      {c.state === 'filed'
                        ? <div className="small">ยื่น <DateText v={fs[0]?.filed_date ?? ps[0]?.filed_date} />{fs.length + ps.length > 1 && ` (+เพิ่มเติม ${fs.length + ps.length - 1})`} · <Money v={tax.toFixed(2)} />{files > 0 && <span title={`ไฟล์แนบ ${files} ไฟล์`}> 📎{files}</span>}{ps.length > 0 && <div className="muted">จากระบบเงินเดือน</div>}</div>
                        : c.state !== 'none' && <div className="small">ครบ <DateText v={c.due} />{!d(c.system_tax).isZero() && <> · <Money v={c.system_tax} /></>}</div>}
                    </td>);
                })}
              </tr>))}</tbody>
          </table>
        </div>)}
      <KeyHints keys={[['Ins', 'บันทึกการยื่น'], ['Enter', 'เปิดช่องที่เลือก']]} />
      {cell && <CellModal month={cell.month} form={cell.form} c={rows.find((r) => r.month === cell.month)!.cells[cell.form]} title={`${taxFormTh(cell.form)} ${monthText(cell.month)}`} canAdd={can('add')}
        onClose={() => setCell(null)}
        onOpen={(id) => { setCell(null); setForm({ id, form: cell.form, month: cell.month, filing_no: 0 }); }}
        onAdd={(no) => { setCell(null); setForm({ id: null, form: cell.form, month: cell.month, filing_no: no }); }} />}
      {form && <FilingForm key={form.id ?? 'new'} init={form} branch={branch || null} multi={multi} monthText={monthText}
        onClose={() => setForm(null)} onSaved={(id) => { setForm((f) => (f ? { ...f, id } : f)); void reload(); }} onCancelled={() => { setForm(null); void reload(); }} />}
    </div>
  );
}

/** ช่องที่มีการยื่นแล้ว: รายการยื่นปกติ/เพิ่มเติม (รวมที่ยกเลิก) + ยื่นเพิ่มเติมครั้งถัดไป */
function CellModal({ month, form, c, title, canAdd, onClose, onOpen, onAdd }: { month: string; form: TaxFilingForm; c: Cell; title: string; canAdd: boolean; onClose: () => void; onOpen: (id: string) => void; onAdd: (filingNo: number) => void }) {
  const active = c.filings.filter((x) => x.status === 'A').map((x) => x.filing_no).concat(c.payroll.filter((x) => x.status === 'A').map((x) => x.filing_no));
  const next = active.length ? Math.max(...active) + 1 : 0;
  return (
    <Modal size="wide" title={`การยื่น ${title}`} onClose={onClose} footer={<><button onClick={onClose}>ปิด <kbd>Esc</kbd></button>
      {canAdd && next <= 9 && <button className="primary" onClick={() => onAdd(next)}>+ {next ? `ยื่นเพิ่มเติมครั้งที่ ${next}` : 'บันทึกการยื่น'}</button>}</>}>
      <p className="small">ครบกำหนด <DateText v={c.due} /> (ยื่นทางอินเทอร์เน็ต) · ยื่นที่สำนักงาน <DateText v={taxDueDate(form, month, 'O')} /> · ตามแฟ้มภาษีของระบบ <Money v={c.system_tax} /> บาท ({c.system_count} รายการ)</p>
      <div className="table-wrap"><table className="grid">
        <thead><tr><th>การยื่น</th><th>สาขา</th><th>วันที่ยื่น</th><th className="r">ภาษีที่ยื่น</th><th className="r">เงินเพิ่ม/เบี้ยปรับ</th><th>เลขที่ใบเสร็จ</th><th>ไฟล์</th><th>สถานะ</th></tr></thead>
        <tbody>
          {c.filings.map((f) => <tr key={f.id} className={cx('row-open', f.status === 'C' && 'cancelled')} tabIndex={0} onClick={() => onOpen(f.id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(f.id)}>
            <td>{f.filing_no ? `เพิ่มเติมครั้งที่ ${f.filing_no}` : 'ยื่นปกติ'}</td><td className="mono">{f.branch_code ?? 'รวมทุกสาขา'}</td><td><DateText v={f.filed_date} /></td><td className="r"><Money v={f.tax_amount} /></td>
            <td className="r"><Money v={d(f.surcharge).plus(d(f.penalty)).toFixed(2)} blankZero /></td><td>{f.receipt_no}</td><td>{f.files ? `📎 ${f.files}` : ''}</td><td>{f.status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="m">ยื่นแล้ว</Pill>}</td></tr>)}
          {c.payroll.map((f) => <tr key={f.id} className={cx(f.status === 'C' && 'cancelled')}>
            <td>{f.filing_no ? `เพิ่มเติมครั้งที่ ${f.filing_no}` : 'ยื่นปกติ'}</td><td>—</td><td><DateText v={f.filed_date} /></td><td className="r"><Money v={f.amount} /></td><td className="r"><Money v={f.surcharge} blankZero /></td><td>{f.receipt_no}</td><td />
            <td><Link to="/pay/tax">บันทึกที่ระบบเงินเดือน ›</Link></td></tr>)}
        </tbody></table></div>
    </Modal>
  );
}

const blank = (init: { form: TaxFilingForm; month: string; filing_no: number }, branch: string | null) => ({
  form: init.form, month: init.month, branch_id: branch ?? '', filing_no: String(init.filing_no), filed_date: '', channel: 'I' as 'I' | 'O',
  base_amount: '', output_vat: '', input_vat: '', carry_amount: '', tax_amount: '', headcount: '', surcharge: '', penalty: '',
  paid_date: '', filing_ref: '', receipt_no: '', payment_ref: '', note: '',
});

/** บันทึก/แก้การยื่น 1 ครั้ง — แท็บรายละเอียด + ไฟล์แนบ (หลังบันทึก) · ไม่ลงบัญชี */
function FilingForm({ init, branch, multi, monthText, onClose, onSaved, onCancelled }: {
  init: { id: string | null; form: TaxFilingForm; month: string; filing_no: number }; branch: string | null; multi: boolean; monthText: (m: string) => string;
  onClose: () => void; onSaved: (id: string) => void; onCancelled: () => void;
}) {
  const { me } = useSession();
  const can = useCan('FI.TAX.FILE');
  const ys = useYearSystem();
  const [id, setId] = useState(init.id);
  const [f, setF] = useState(() => blank(init, branch));
  const [tab, setTab] = useState('main');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [reason, setReason] = useState('');
  const fileTab = useAttachTab('filing', id);
  const cur = useQuery({ enabled: !!id, queryKey: ['tax-filing', id], queryFn: () => api.get<FilingFull>(`/api/v1/tax/filings/${id}`) });
  const cancelled = cur.data?.status === 'C';
  const ro = cancelled || (id ? !can('edit') : !can('add'));
  useEffect(() => {
    const x = cur.data;
    if (!x) return;
    const s = (v: string | null | undefined) => v ?? '';
    const m = (v: string) => (d(v).isZero() ? '' : v);
    setF({ form: x.form, month: x.period, branch_id: x.branch_id ?? '', filing_no: String(x.filing_no), filed_date: x.filed_date, channel: x.channel, base_amount: m(x.base_amount), output_vat: m(x.output_vat), input_vat: m(x.input_vat),
      carry_amount: m(x.carry_amount), tax_amount: m(x.tax_amount), headcount: x.headcount ? String(x.headcount) : '', surcharge: m(x.surcharge), penalty: m(x.penalty), paid_date: s(x.paid_date), filing_ref: s(x.filing_ref), receipt_no: s(x.receipt_no), payment_ref: s(x.payment_ref), note: s(x.note) });
  }, [cur.data]);
  const sys = useQuery({ queryKey: ['tax-filing-system', f.form, f.month, f.branch_id, f.filing_no], queryFn: () => api.get<Sys>('/api/v1/tax/filings/system', { form: f.form, month: f.month, branch_id: f.branch_id, filing_no: f.filing_no }), enabled: /^\d{4}-\d{2}$/.test(f.month) });
  const fill = (s: Sys) => setF((x) => ({ ...x, base_amount: s.base_amount, output_vat: s.output_vat, input_vat: s.input_vat, carry_amount: s.carry_amount, tax_amount: x.form === 'PP30' ? x.tax_amount : s.tax_amount, headcount: s.headcount ? String(s.headcount) : '' }));
  // ใบใหม่: เติมยอดตามระบบให้เมื่อยังไม่ได้คีย์
  useEffect(() => { if (!id && sys.data && !f.output_vat && !f.tax_amount && !f.base_amount) fill(sys.data); }, [sys.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pp30 = f.form === 'PP30';
  const n = (v: string) => d(v || 0);
  const tax = pp30 ? n(f.output_vat).minus(n(f.input_vat)).minus(n(f.carry_amount)) : n(f.tax_amount);
  const total = (tax.gt(0) ? tax : d(0)).plus(n(f.surcharge)).plus(n(f.penalty));
  const sysTax = sys.data ? d(sys.data.tax_amount) : null;
  const due = /^\d{4}-\d{2}$/.test(f.month) ? taxDueDate(f.form, f.month, f.channel) : null;
  const late = !!(due && f.filed_date && f.filed_date > due);
  const save = async () => {
    if (ro || busy) return;
    setBusy(true); setErr(null);
    try {
      const body = { form: f.form, month: f.month, branch_id: f.branch_id || null, filing_no: Number(f.filing_no), filed_date: f.filed_date, channel: f.channel,
        base_amount: f.base_amount || '0', output_vat: f.output_vat || '0', input_vat: f.input_vat || '0', carry_amount: f.carry_amount || '0', tax_amount: pp30 ? tax.toFixed(2) : f.tax_amount || '0',
        headcount: Number(f.headcount || 0), surcharge: f.surcharge || '0', penalty: f.penalty || '0', paid_date: f.paid_date || null, filing_ref: f.filing_ref || null, receipt_no: f.receipt_no || null, payment_ref: f.payment_ref || null, note: f.note || null };
      const r = id ? await api.put<{ id: string }>(`/api/v1/tax/filings/${id}`, body) : await api.post<{ id: string }>('/api/v1/tax/filings', body);
      toast(id ? 'แก้ไขการยื่นแล้ว' : 'บันทึกการยื่นแล้ว — แนบแบบที่ยื่น/ใบเสร็จได้ที่แท็บไฟล์แนบ');
      setId(r.id); onSaved(r.id);
      await cur.refetch();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: save, 'Ctrl+S': save, 'Alt+C': id && !cancelled && can('cancel') ? () => setCancelAsk(true) : undefined }, [f, id, busy, ro]);
  const set = (k: keyof ReturnType<typeof blank>) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const title = `${id ? (cancelled ? 'การยื่น (ยกเลิกแล้ว)' : 'การยื่น') : 'บันทึกการยื่น'} ${taxFormTh(f.form)} ${/^\d{4}-\d{2}$/.test(f.month) ? monthText(f.month) : ''}${Number(f.filing_no) ? ` · เพิ่มเติมครั้งที่ ${f.filing_no}` : ''}`;
  const years = Array.from({ length: 6 }, (_, i) => Number((me?.work_date ?? todayIso()).slice(0, 4)) - 4 + i);
  return (
    <Modal size="wide" title={title} onClose={onClose} footer={<>
      {id && !cancelled && can('cancel') && <button className="danger" onClick={() => setCancelAsk(true)}>ยกเลิกการยื่น <kbd>Alt+C</kbd></button>}
      <button onClick={onClose}>ปิด <kbd>Esc</kbd></button>
      {!ro && <button className="primary" disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึก'} <kbd>F9</kbd></button>}</>}>
      <Tabs tabs={[{ key: 'main', label: 'รายละเอียดการยื่น' }, ...(id ? [fileTab] : [])]} active={tab} onChange={setTab} />
      {tab === 'files' && id ? <AttachmentsTab kind="filing" id={id} /> : <>
        <ErrorBox error={err} />
        {cancelled && <div className="notebox">ยกเลิกแล้ว: {cur.data?.cancel_reason} — ดูได้อย่างเดียว บันทึกการยื่นใหม่แทน</div>}
        <div className="note-box small">บันทึกนี้<b>ไม่ลงบัญชี</b> — บันทึกการจ่ายชำระภาษีเองที่ใบสำคัญจ่าย/สมุดรายวัน แล้วใส่เลขที่ไว้ที่ช่อง "เอกสารจ่ายชำระในบัญชี" · ตรวจยอดกับบัญชีได้ที่หน้าเปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท</div>
        <fieldset disabled={ro} className="plain">
          <div className="form-grid" onKeyDown={(e) => navKey(e, save)}>
            <Field label="แบบที่ยื่น" req><select autoFocus={!id} value={f.form} disabled={!!id} onChange={(e) => setF({ ...blank({ form: e.target.value as TaxFilingForm, month: f.month, filing_no: Number(f.filing_no) }, f.branch_id || null), filed_date: f.filed_date })}>
              {TAX_FILING_FORMS.map((x) => <option key={x.code} value={x.code}>{x.th} — {x.desc}</option>)}</select></Field>
            <Field label="เดือนภาษี" req><div className="inline">
              <select value={Number(f.month.slice(5, 7))} disabled={!!id} aria-label="เดือน" onChange={(e) => set('month')(`${f.month.slice(0, 4)}-${String(e.target.value).padStart(2, '0')}`)}>{MONTH_TH.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              <select value={Number(f.month.slice(0, 4))} disabled={!!id} aria-label="ปี" onChange={(e) => set('month')(`${e.target.value}-${f.month.slice(5, 7)}`)}>{[...new Set([...years, Number(f.month.slice(0, 4))])].map((y) => <option key={y} value={y}>{ys === 'B' ? y + 543 : y}</option>)}</select></div></Field>
            {multi && <Field label="สาขาที่ยื่น"><select value={f.branch_id} onChange={(e) => set('branch_id')(e.target.value)}>
              {(me?.branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}<option value="">ยื่นรวมทุกสาขา</option></select></Field>}
            <Field label="การยื่น"><select value={f.filing_no} onChange={(e) => set('filing_no')(e.target.value)}><option value="0">ยื่นปกติ</option>{Array.from({ length: 9 }, (_, i) => <option key={i} value={i + 1}>ยื่นเพิ่มเติมครั้งที่ {i + 1}</option>)}</select></Field>
            <Field label="วันที่ยื่น" req hint={due ? <>ครบกำหนด <DateText v={due} />{late && <b className="bad"> · ยื่นเกินกำหนด — ใส่เงินเพิ่ม/เบี้ยปรับ</b>}</> : undefined}><DateInput autoFocus={!!id} value={f.filed_date} onChange={set('filed_date')} /></Field>
            <Field label="ช่องทาง"><select value={f.channel} onChange={(e) => set('channel')(e.target.value)}><option value="I">ยื่นทางอินเทอร์เน็ต</option><option value="O">ยื่นที่สำนักงาน</option></select></Field>
          </div>
          <h4 className="sub-title">ยอดที่ยื่น {sys.data && !ro && <button type="button" className="link" onClick={() => fill(sys.data!)}>↺ ใช้ยอดตามแฟ้มภาษีของระบบ</button>}</h4>
          <div className="form-grid" onKeyDown={(e) => navKey(e, save)}>
            {pp30 ? <>
              <Field label="ยอดขาย (ข้อ 1)" hint={sys.data ? `ตามระบบ ${fmt(sys.data.base_amount)}` : undefined}><MoneyInput value={f.base_amount} onChange={set('base_amount')} /></Field>
              <Field label="ภาษีขาย (ข้อ 5)" hint={sys.data ? `ตามระบบ ${fmt(sys.data.output_vat)}` : undefined}><MoneyInput value={f.output_vat} onChange={set('output_vat')} /></Field>
              <Field label="ภาษีซื้อ (ข้อ 7)" hint={sys.data ? `ตามระบบ ${fmt(sys.data.input_vat)}` : undefined}><MoneyInput value={f.input_vat} onChange={set('input_vat')} /></Field>
              <Field label="ภาษีชำระเกินยกมา (ข้อ 10)" hint={sys.data ? `ตามระบบ ${fmt(sys.data.carry_amount)}` : undefined}><MoneyInput value={f.carry_amount} onChange={set('carry_amount')} /></Field>
              <Field label={tax.gte(0) ? 'ภาษีที่ต้องชำระ (ข้อ 11)' : 'ภาษีที่ชำระเกิน (ข้อ 12)'} hint="คำนวณให้: ภาษีขาย − ภาษีซื้อ − ชำระเกินยกมา"><input readOnly className="r" value={fmt(tax.abs().toFixed(2))} /></Field>
            </> : <>
              <Field label="จำนวนราย" hint={sys.data ? `ตามระบบ ${sys.data.headcount}` : undefined}><input inputMode="numeric" value={f.headcount} onChange={(e) => set('headcount')(e.target.value.replace(/\D/g, ''))} /></Field>
              <Field label={f.form === 'PP36' ? 'ค่าบริการที่จ่าย' : 'เงินได้ที่จ่าย'} hint={sys.data ? `ตามระบบ ${fmt(sys.data.base_amount)}` : undefined}><MoneyInput value={f.base_amount} onChange={set('base_amount')} /></Field>
              <Field label="ภาษีที่นำส่ง" req hint={sys.data ? `ตามระบบ ${fmt(sys.data.tax_amount)}` : undefined}><MoneyInput value={f.tax_amount} onChange={set('tax_amount')} /></Field>
            </>}
            <Field label="เงินเพิ่ม"><MoneyInput value={f.surcharge} onChange={set('surcharge')} /></Field>
            <Field label="เบี้ยปรับ"><MoneyInput value={f.penalty} onChange={set('penalty')} /></Field>
            <Field label="รวมชำระ"><input readOnly className="r" value={fmt(total.toFixed(2))} /></Field>
          </div>
          {sysTax && !tax.eq(sysTax) && !!(f.output_vat || f.tax_amount) && <div className="notebox small">ภาษีที่ยื่น {fmt(tax.toFixed(2))} ต่างจากแฟ้มภาษีของระบบ {fmt(sysTax.toFixed(2))} ({fmt(tax.minus(sysTax).toFixed(2))} บาท) — ตรวจสาเหตุที่หน้าเปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท</div>}
          <h4 className="sub-title">หลักฐานการยื่นและชำระ</h4>
          <div className="form-grid" onKeyDown={(e) => navKey(e, save)}>
            <Field label="วันที่ชำระ"><DateInput value={f.paid_date} onChange={set('paid_date')} /></Field>
            <Field label="เลขอ้างอิงการยื่นแบบ"><input value={f.filing_ref} maxLength={60} onChange={(e) => set('filing_ref')(e.target.value)} /></Field>
            <Field label="เลขที่ใบเสร็จรับเงิน (กรมสรรพากร)"><input value={f.receipt_no} maxLength={60} onChange={(e) => set('receipt_no')(e.target.value)} /></Field>
            <Field label="เอกสารจ่ายชำระในบัญชี" hint="เลขที่ใบสำคัญจ่ายที่บันทึกเอง"><input value={f.payment_ref} maxLength={60} onChange={(e) => set('payment_ref')(e.target.value)} /></Field>
            <Field label="หมายเหตุ" wide><input value={f.note} maxLength={200} onChange={(e) => set('note')(e.target.value)} /></Field>
          </div>
        </fieldset>
      </>}
      {cancelAsk && id && <Confirm danger title="ยกเลิกการยื่น" okText="ยกเลิกการยื่น" text={<>ยกเลิกรายการ{title.replace('การยื่น', '')}? (ไม่มีผลกับบัญชี · ไฟล์แนบยังเปิดดูได้)
        <Field label="เหตุผล" req><ReasonInput value={reason} onChange={setReason} /></Field></>}
        onClose={() => { setCancelAsk(false); setReason(''); }}
        onOk={() => api.post(`/api/v1/tax/filings/${id}/cancel`, { reason }).then(() => { toast('ยกเลิกการยื่นแล้ว'); setCancelAsk(false); setReason(''); onCancelled(); }).catch(toastError)} />}
    </Modal>
  );
}
