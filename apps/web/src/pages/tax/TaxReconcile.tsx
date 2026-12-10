import { Fragment, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { d, fmt, MONTH_TH, MONTH_TH_SHORT, todayIso, type TaxRecLine, type TaxRecReason } from '@buddy/core';
import { api } from '../../api';
import { useSession } from '../../session';
import { downloadXlsx } from '../../components/ExcelExport';
import { cx, DateText, ErrorBox, KeyHints, Modal, Money, PageHead, Pill, useHotkeys, useYearSystem } from '../../ui';

/**
 * เปรียบเทียบยอดยื่นภาษีกับแฟ้มภาษีและบัญชีแยกประเภท รายเดือน รายสาขา (เจ้าของ 10/12/2569)
 * "ภพ 30 ภาษีหัก ณ ที่จ่าย ยอดที่ยื่นสรรพากรแต่ละเดือน และที่ลงบัญชีแยกประเภท แต่ละสาขา ว่าตรงกันหรือไม่ หรือต่างกันเพราะอะไร"
 * 3 ยอดต่อแถว: ยื่นจริง (ติดตามการยื่นภาษี) · แฟ้มภาษีของระบบ · บัญชีแยกประเภท — ต่าง = คลิกดูสาเหตุรายเอกสาร
 */
type Unit = 'PP30_OUT' | 'PP30_IN' | 'PP30_NET' | 'PND3' | 'PND53' | 'WHT' | 'PND1' | 'PP36';
interface Changed { doc_no: string | null; date: string | null; link: string | null; desc: string | null; at: string; cancelled: boolean }
interface Row { month: string; branch_id: string | null; unit: Unit; filed: string | null; filings: Array<{ id: string; filing_no: number; filed_date: string }>; register: string; gl: string | null; paid: string | null;
  status: 'ok' | 'diff' | 'unfiled'; notes: string[]; lines: TaxRecLine[]; changed: Changed[] }
interface Res { from: string; to: string; branch: string; branches: Array<{ id: string; code: string; name: string; is_head_office: boolean }>; rows: Row[]; missing_accounts: string[]; summary: { rows: number; ok: number; diff: number; unfiled: number } }

const UNIT: Record<Unit, { th: string; gl: string }> = {
  PP30_OUT: { th: 'ภ.พ.30 ภาษีขาย', gl: 'บัญชีภาษีขาย' },
  PP30_IN: { th: 'ภ.พ.30 ภาษีซื้อ', gl: 'บัญชีภาษีซื้อ' },
  PP30_NET: { th: 'ภ.พ.30 ภาษีขาย − ภาษีซื้อ', gl: 'ใบสำคัญปิดภาษีประจำเดือน' },
  PND3: { th: 'ภ.ง.ด.3', gl: 'รวมกับ ภ.ง.ด.53 ในบัญชีภาษีหัก ณ ที่จ่ายค้างจ่าย' },
  PND53: { th: 'ภ.ง.ด.53', gl: 'รวมกับ ภ.ง.ด.3 ในบัญชีภาษีหัก ณ ที่จ่ายค้างจ่าย' },
  WHT: { th: 'ภ.ง.ด.3 + ภ.ง.ด.53', gl: 'บัญชีภาษีหัก ณ ที่จ่ายค้างจ่าย' },
  PND1: { th: 'ภ.ง.ด.1 (เงินเดือน)', gl: 'บัญชีภาษีเงินได้พนักงานค้างจ่าย' },
  PP36: { th: 'ภ.พ.36', gl: 'บัญชีภาษี ภ.พ.36 ค้างจ่าย' },
};
const REASON: Record<TaxRecReason, string> = {
  AMOUNT: 'ยอดในแฟ้มภาษีไม่เท่ากับที่ลงบัญชี (แก้ยอดภาษีในแฟ้มภาษีหรือในใบสำคัญอย่างใดอย่างหนึ่ง)',
  NONCLAIM: 'ย้ายเป็นภาษีซื้อขอคืนไม่ได้ในแฟ้มภาษี แต่บัญชียังอยู่ในบัญชีภาษีซื้อ (โอนเข้าค่าใช้จ่ายด้วยใบสำคัญ)',
  GL_OTHER_MONTH: 'ลงบัญชีในเดือนอื่น (งวดภาษีกับวันที่ใบสำคัญต่างเดือน — ปกติถ้ายื่นภาษีซื้อเดือนถัดไป)',
  NOT_POSTED: 'อยู่ในแฟ้มภาษีแต่ไม่ได้ลงบัญชีภาษี (เพิ่มเองในแฟ้มภาษี หรือใบสำคัญใช้บัญชีอื่น)',
  REG_OTHER_MONTH: 'อยู่ในแฟ้มภาษีของงวดอื่น (ยื่นเดือนอื่นหรือยื่นเพิ่มเติม)',
  NO_REGISTER: 'ลงบัญชีภาษีแต่ไม่มีในแฟ้มภาษี (ใบสำคัญทั่วไปที่ลงบัญชีภาษีตรง หรือเอกสารที่ลบรายการในแฟ้มภาษีออก)',
};
const noteText = (n: string) => {
  const [k, v] = n.split(':');
  switch (k) {
    case 'NOT_FILED': return 'ยังไม่ได้บันทึกการยื่น (บันทึกที่หน้าติดตามการยื่นภาษี)';
    case 'FILED_DIFF': return 'ยอดที่ยื่นไม่เท่ากับแฟ้มภาษีของระบบ — มีรายการเพิ่ม/แก้หลังยื่น ให้ยื่นเพิ่มเติม หรือคีย์ยอดที่ยื่นผิด';
    case 'NOT_PAID': return 'เลยกำหนดแล้วแต่ไม่พบการจ่ายชำระในบัญชีเดือนถัดไป (บันทึกใบสำคัญจ่ายชำระภาษี)';
    case 'PAID_DIFF': return `ยอดจ่ายชำระในบัญชีเดือนถัดไปไม่เท่ากับภาษีที่ยื่น${v ? ` (${fmt(v)})` : ''}`;
    case 'NO_CLOSING': return 'ยังไม่มีใบสำคัญปิดภาษีประจำเดือน (โอนภาษีขาย/ภาษีซื้อเข้าภาษีค้างจ่าย/ขอคืน)';
    case 'CLOSING_DIFF': return `ใบสำคัญปิดภาษีประจำเดือนไม่เท่ากับภาษีขาย − ภาษีซื้อในแฟ้มภาษี (ต่าง ${fmt(v ?? '0')} บาท) — ตรวจยอดในใบสำคัญปิดภาษี หรือมีรายการเพิ่ม/แก้หลังปิดภาษี`;
    case 'GL_DIFF': return `ยอดบัญชีต่างจากแฟ้มภาษี ${fmt(v ?? '0')} บาท — ตรวจใบสำคัญที่ลงบัญชีนี้ในเดือนนั้น`;
    case 'PP36_INCLUDED': return `ยอดบัญชีรวม ภ.พ.36 ของเดือนก่อน ${fmt(v ?? '0')} บาท ที่ใช้เป็นภาษีซื้อเดือนนี้`;
    default: return n;
  }
};
const ACC: Record<string, string> = { OUTPUT_VAT: 'ภาษีขาย', INPUT_VAT: 'ภาษีซื้อ', WHT_PAYABLE: 'ภาษีหัก ณ ที่จ่ายค้างจ่าย', PAY_WHT1_PAYABLE: 'ภาษีเงินได้พนักงานค้างจ่าย (ภ.ง.ด.1)' };
const ST: Record<Row['status'], { tone: 'm' | 'c' | 'd'; text: string }> = { ok: { tone: 'm', text: '✓ ตรงกัน' }, diff: { tone: 'c', text: 'ต่างกัน' }, unfiled: { tone: 'd', text: 'ยังไม่ยื่น' } };
const ym = (s: string | null, fb: string) => (s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : fb);

export function TaxReconcilePage() {
  const nav = useNavigate();
  const { me } = useSession();
  const ys = useYearSystem();
  const today = me?.work_date ?? todayIso();
  const [sp] = useSearchParams();
  const y = Number(today.slice(0, 4));
  const [from, setFrom] = useState(ym(sp.get('from'), `${y}-01`));
  const [to, setTo] = useState(ym(sp.get('to'), today.slice(0, 7)));
  const branches = me?.branches ?? [];
  const multi = branches.length > 1;
  const [branch, setBranch] = useState(multi ? 'split' : 'all');
  const [group, setGroup] = useState<'all' | 'PP30' | 'WHT' | 'PND1' | 'PP36'>('all');
  const [only, setOnly] = useState<'all' | 'issue'>('all');
  const [open, setOpen] = useState<Row | null>(null);
  const q = useQuery({ queryKey: ['tax-reconcile', from, to, branch, group], queryFn: () => api.get<Res>('/api/v1/tax/reconcile', { from, to, branch, group }), placeholderData: (p) => p, staleTime: 60_000 });
  const be = (n: number) => (ys === 'B' ? n + 543 : n);
  const monthText = (m: string) => `${MONTH_TH_SHORT[Number(m.slice(5, 7)) - 1]} ${be(Number(m.slice(0, 4)))}`;
  const bName = (id: string | null) => { if (!id) return q.data?.branch === 'all' ? 'ทุกสาขารวมกัน' : 'ยื่นรวมทุกสาขา'; const b = q.data?.branches.find((x) => x.id === id); return b ? `${b.code} ${b.name}` : ''; };
  const rows = (q.data?.rows ?? []).filter((r) => only === 'all' || r.status !== 'ok');
  const yearOpts = Array.from({ length: 6 }, (_, i) => y - 4 + i);
  const monthSel = (v: string, set: (v: string) => void, label: string) => <span className="inline">
    <select aria-label={`${label} เดือน`} value={Number(v.slice(5, 7))} onChange={(e) => set(`${v.slice(0, 4)}-${String(e.target.value).padStart(2, '0')}`)}>{MONTH_TH.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
    <select aria-label={`${label} ปี`} value={Number(v.slice(0, 4))} onChange={(e) => set(`${e.target.value}-${v.slice(5, 7)}`)}>{[...new Set([...yearOpts, Number(v.slice(0, 4))])].map((n) => <option key={n} value={n}>{be(n)}</option>)}</select></span>;
  const diffOf = (a: string | null, b: string | null) => (a === null || b === null ? null : d(a).minus(d(b)));
  useHotkeys({ F5: () => void q.refetch() }, []);
  const exportXlsx = () => {
    const head = ['เดือนภาษี', 'สาขา', 'แบบ', 'ยื่นจริง', 'แฟ้มภาษีของระบบ', 'บัญชีแยกประเภท', 'ยื่น − แฟ้ม', 'แฟ้ม − บัญชี', 'จ่ายชำระเดือนถัดไป', 'ผล', 'สาเหตุ'];
    const body = rows.map((r) => [monthText(r.month), bName(r.branch_id), UNIT[r.unit].th, r.filed === null ? '' : d(r.filed).toNumber(), d(r.register).toNumber(), r.gl === null ? '' : d(r.gl).toNumber(),
      diffOf(r.filed, r.register)?.toNumber() ?? '', diffOf(r.register, r.gl)?.toNumber() ?? '', r.paid === null ? '' : d(r.paid).toNumber(), ST[r.status].text, r.notes.map(noteText).join(' · ')]);
    const detail = rows.flatMap((r) => r.lines.map((l) => [monthText(r.month), bName(r.branch_id), UNIT[r.unit].th, l.doc_no ?? '', l.date ?? '', l.desc ?? '', d(l.register).toNumber(), d(l.gl).toNumber(), d(l.diff).toNumber(), REASON[l.reason], l.months.map(monthText).join(', ')]));
    downloadXlsx(`เปรียบเทียบยอดยื่นภาษีกับบัญชี ${monthText(from)}-${monthText(to)}`, [
      { name: 'สรุป', rows: [head, ...body], freeze: 1, widths: [12, 24, 22, 14, 14, 14, 12, 12, 14, 10, 60] },
      { name: 'สาเหตุรายเอกสาร', rows: [['เดือนภาษี', 'สาขา', 'แบบ', 'เอกสาร', 'วันที่', 'รายการ', 'แฟ้มภาษี', 'บัญชี', 'ผลต่าง', 'สาเหตุ', 'เดือนที่พบ'], ...detail], freeze: 1, widths: [12, 24, 22, 16, 12, 30, 12, 12, 12, 60, 16] },
    ]);
  };
  let lastKey = '';
  return (
    <div className="page" data-tone="tax">
      <PageHead eyebrow="ภาษี › รายงาน" title="เปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท"
        lead="ต่อเดือน ต่อสาขา: ยอดที่ยื่นกรมสรรพากรจริง · แฟ้มภาษีของระบบ · ยอดที่ลงบัญชีแยกประเภท — แถวที่ต่างกัน คลิกดูสาเหตุรายเอกสาร"
        actions={<>
          <button type="button" className="export-btn" onClick={exportXlsx} disabled={!rows.length} title="ส่งออกสรุปและสาเหตุรายเอกสารเป็น Excel"><span aria-hidden="true">⬇</span><span className="lbl"> ส่งออก Excel</span></button>
          <button onClick={() => nav('/tax/filings')}>📅 ติดตามการยื่นภาษี</button>
          <button className="primary" onClick={() => void q.refetch()} disabled={q.isFetching}>{q.isFetching ? 'กำลังคำนวณ…' : '🔄 ปรับปรุง'} <kbd>F5</kbd></button></>} />
      <div className="toolbar">
        <label>ตั้งแต่ {monthSel(from, setFrom, 'ตั้งแต่')}</label>
        <label>ถึง {monthSel(to, setTo, 'ถึง')}</label>
        {multi && <label>สาขา <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา">
          <option value="split">แยกทุกสาขา</option><option value="all">รวมทุกสาขา</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}</select></label>}
        <label>แบบ <select value={group} onChange={(e) => setGroup(e.target.value as 'all')} aria-label="แบบ">
          <option value="all">ทุกแบบ</option><option value="PP30">ภ.พ.30</option><option value="WHT">ภ.ง.ด.3 / ภ.ง.ด.53</option><option value="PND1">ภ.ง.ด.1</option><option value="PP36">ภ.พ.36</option></select></label>
        <label>แสดง <select value={only} onChange={(e) => setOnly(e.target.value as 'all')} aria-label="แสดง"><option value="all">ทุกแถว</option><option value="issue">เฉพาะที่ต่าง/ยังไม่ยื่น</option></select></label>
      </div>
      <ErrorBox error={q.error} />
      {!!q.data?.missing_accounts.length && <div className="notebox small">ยังไม่ได้กำหนดบัญชี {q.data.missing_accounts.map((a) => ACC[a] ?? a).join(', ')} — ตั้งที่ <Link to="/settings/gl-link">การเชื่อมต่อบัญชี</Link> แล้วกดปรับปรุง</div>}
      {q.data && <p className="small">ทั้งหมด {q.data.summary.rows} แถว · <Pill tone="m">ตรงกัน {q.data.summary.ok}</Pill> <Pill tone="c">ต่างกัน {q.data.summary.diff}</Pill> <Pill tone="d">ยังไม่ยื่น {q.data.summary.unfiled}</Pill>
        <span className="muted"> · ยอดภาษีซื้อเป็นยอดที่ขอคืนได้ · ใบลดหนี้เป็นยอดลบ · ภ.ง.ด.3 กับ ภ.ง.ด.53 ใช้บัญชีเดียวกัน จึงเทียบบัญชีที่แถวรวม</span></p>}
      {q.isLoading ? <p className="muted">กำลังคำนวณ…</p> : !rows.length ? <p className="muted">ไม่มีรายการในช่วงที่เลือก</p> : (
        <div className="table-wrap">
          <table className="grid" style={{ minWidth: 1080 }}>
            <thead><tr><th style={{ width: 90 }}>เดือนภาษี</th><th style={{ width: 200 }}>แบบ</th><th className="r">ยื่นจริง</th><th className="r">แฟ้มภาษีของระบบ</th><th className="r">บัญชีแยกประเภท</th>
              <th className="r">ยื่น − แฟ้ม</th><th className="r">แฟ้ม − บัญชี</th><th className="r">จ่ายชำระ (เดือนถัดไป)</th><th style={{ width: 100 }}>ผล</th><th style={{ minWidth: 220 }}>สาเหตุโดยย่อ</th></tr></thead>
            <tbody>{rows.map((r, i) => {
              const key = `${r.month}|${r.branch_id ?? ''}`;
              const head = multi && branch !== 'all' && key !== lastKey;
              lastKey = key;
              const df = diffOf(r.filed, r.register), dg = diffOf(r.register, r.gl);
              const why = [...r.notes.map(noteText), ...[...new Set(r.lines.map((l) => l.reason))].map((x) => `${REASON[x].split(' (')[0]} ${r.lines.filter((l) => l.reason === x).length} รายการ`)];
              return <Fragment key={i}>
                {head && <tr className="group-row"><td colSpan={10}><b>{monthText(r.month)} · {bName(r.branch_id)}</b></td></tr>}
                <tr className={cx('row-open', r.status !== 'ok' && 'bad-row')} tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                  <td>{monthText(r.month)}</td><td>{UNIT[r.unit].th}</td>
                  <td className="r">{r.filed === null ? <span className="muted">—</span> : <Money v={r.filed} />}</td>
                  <td className="r"><Money v={r.register} /></td>
                  <td className="r">{r.gl === null ? <span className="muted" title={UNIT[r.unit].gl}>—</span> : <Money v={r.gl} />}</td>
                  <td className={cx('r', df && !df.isZero() && 'bad')}>{df === null ? '' : <Money v={df.toFixed(2)} blankZero />}</td>
                  <td className={cx('r', dg && !dg.isZero() && 'bad')}>{dg === null ? '' : <Money v={dg.toFixed(2)} blankZero />}</td>
                  <td className="r">{r.paid === null ? '' : <Money v={r.paid} />}</td>
                  <td><Pill tone={ST[r.status].tone}>{ST[r.status].text}</Pill></td>
                  <td className="small">{why.slice(0, 2).join(' · ')}{why.length > 2 && ` · อีก ${why.length - 2}`}</td>
                </tr></Fragment>;
            })}</tbody>
          </table>
        </div>)}
      <KeyHints keys={[['F5', 'ปรับปรุง (คำนวณใหม่)'], ['Enter', 'ดูสาเหตุของแถวที่เลือก']]} />
      {open && <DetailModal r={open} title={`${UNIT[open.unit].th} ${monthText(open.month)} · ${bName(open.branch_id)}`} monthText={monthText} onClose={() => setOpen(null)} />}
    </div>
  );
}

function DetailModal({ r, title, monthText, onClose }: { r: Row; title: string; monthText: (m: string) => string; onClose: () => void }) {
  const sum = (k: 'register' | 'gl' | 'diff') => r.lines.reduce((s, l) => s.plus(d(l[k])), d(0)).toFixed(2);
  return (
    <Modal size="wide" title={title} onClose={onClose} footer={<button onClick={onClose}>ปิด <kbd>Esc</kbd></button>}>
      <div className="form-grid small">
        <div>ยื่นจริง: <b>{r.filed === null ? 'ยังไม่บันทึกการยื่น' : <Money v={r.filed} />}</b>{r.filings.map((f) => <div key={f.id} className="muted">{f.filing_no ? `เพิ่มเติมครั้งที่ ${f.filing_no}` : 'ยื่นปกติ'} วันที่ <DateText v={f.filed_date} /></div>)}</div>
        <div>แฟ้มภาษีของระบบ: <b><Money v={r.register} /></b></div>
        <div>{UNIT[r.unit].gl}: <b>{r.gl === null ? '—' : <Money v={r.gl} />}</b></div>
        {r.paid !== null && <div>จ่ายชำระในบัญชีเดือนถัดไป: <b><Money v={r.paid} /></b></div>}
      </div>
      {!!r.notes.length && <ul className="notebox small">{r.notes.map((n) => <li key={n}>{noteText(n)}</li>)}</ul>}
      {r.status === 'ok' && !r.notes.length && <p className="note-box small">✓ ยอดที่ยื่น แฟ้มภาษี และบัญชีแยกประเภท ตรงกัน</p>}
      {!!r.lines.length && <>
        <h4 className="sub-title">แฟ้มภาษีต่างจากบัญชีแยกประเภท — รายเอกสาร ({r.lines.length})</h4>
        <div className="table-wrap"><table className="grid">
          <thead><tr><th>เอกสาร</th><th>วันที่</th><th>รายการ</th><th className="r">แฟ้มภาษี</th><th className="r">บัญชี</th><th className="r">ผลต่าง</th><th style={{ minWidth: 260 }}>สาเหตุ</th></tr></thead>
          <tbody>{r.lines.map((l, i) => <tr key={i}>
            <td className="mono">{l.link ? <Link to={l.link} onClick={onClose}>{l.doc_no ?? 'เปิด'}</Link> : l.doc_no}</td><td><DateText v={l.date} /></td><td>{l.desc}</td>
            <td className="r"><Money v={l.register} blankZero /></td><td className="r"><Money v={l.gl} blankZero /></td><td className="r bad"><Money v={l.diff} /></td>
            <td className="small">{REASON[l.reason]}{!!l.months.length && <> — พบที่เดือน {l.months.map(monthText).join(', ')}</>}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={3}>รวม (= แฟ้มภาษี − บัญชี)</td><td className="r"><Money v={sum('register')} /></td><td className="r"><Money v={sum('gl')} /></td><td className="r"><Money v={sum('diff')} /></td><td /></tr></tfoot>
        </table></div></>}
      {!!r.changed.length && <>
        <h4 className="sub-title">รายการในแฟ้มภาษีที่เพิ่ม/แก้/ยกเลิกหลังวันที่ยื่น ({r.changed.length})</h4>
        <div className="table-wrap"><table className="grid">
          <thead><tr><th>เอกสาร</th><th>วันที่</th><th>รายการ</th><th>แก้ไขเมื่อ</th></tr></thead>
          <tbody>{r.changed.map((c, i) => <tr key={i} className={cx(c.cancelled && 'cancelled')}>
            <td className="mono">{c.link ? <Link to={c.link} onClick={onClose}>{c.doc_no ?? 'เปิด'}</Link> : c.doc_no}</td><td><DateText v={c.date} /></td><td>{c.desc}{c.cancelled && ' (ยกเลิก)'}</td>
            <td><DateText v={c.at.slice(0, 10)} /> {new Date(c.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</td></tr>)}</tbody>
        </table></div></>}
    </Modal>
  );
}
