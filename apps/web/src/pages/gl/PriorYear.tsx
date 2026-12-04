import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, fmt } from '@buddy/core';
import { api, type Department } from '../../api';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { cx, DateText, ErrorBox, Field, KeyHints, Modal, Money, MoneyInput, PageHead, Pill, toast, useHotkeys } from '../../ui';
import { useCan } from '../../session';
import { download, readBase64 } from '../tools/TradeImport';

interface Year { id: string | null; code: string; start_date: string; end_date: string }
interface Summary {
  current: Year; prior: Year; voucher_count: number; back: number; choices: Array<{ back: number; code: string; start_date: string; end_date: string; voucher_count: number }>; years: Array<{ id: string; code: string; start_date: string; end_date: string }>;
  rows: Array<{ account_id: string; account_no: string; name_th: string; department_id: string | null; department_code: string | null; opening: string; debit: string; credit: string; closing: string }>;
  closing_debit: string; closing_credit: string;
}
interface Entry {
  read_only: boolean; is_pl: boolean; current_opening: string; opening: { debit: string; credit: string };
  periods: Array<{ period_no: number; start_date: string; end_date: string; debit: string; credit: string }>;
}
const blank = (v: string) => (d(v).isZero() ? '' : v);

/** ยอดปีที่แล้ว — คู่มือบทที่ 15 S-GL-16 (บัญชี › 3.2 ยอดปีที่แล้ว) สำหรับงบเปรียบเทียบ */
export function PriorYearPage() {
  const [fyId, setFyId] = useState('');
  // ปีที่ป้อน: 1 = ปีที่แล้ว · 2 = สองปีก่อน (งบเปรียบเทียบ 3 ปี — HANDOFF 176)
  const [back, setBack] = useState(1);
  const q = useQuery({ queryKey: ['prior-year', fyId, back], queryFn: () => api.get<Summary>('/api/v1/gl/prior-year', { fiscal_year_id: fyId || undefined, back }) });
  const [edit, setEdit] = useState<{ account_id: string | null; department_id: string | null } | null>(null);
  useHotkeys({ Insert: () => setEdit({ account_id: null, department_id: null }) }, []);
  const s = q.data;
  const diff = s ? d(s.closing_debit).minus(d(s.closing_credit)) : d(0);
  // นำเข้า Excel (เจ้าของ 04/12/2569 · HANDOFF 247): แบบฟอร์ม = ผังบัญชีย่อย + ยอดที่ป้อนไว้ · เลือกแฟ้ม → ตรวจ (ไม่บันทึก) → นำเข้า
  const can = useCan('GL.LY');
  const [imp, setImp] = useState<{ name: string; data: string } | null>(null);
  const [impErr, setImpErr] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const yearArgs = { fiscal_year_id: fyId || s?.current.id || undefined, back };
  const tplUrl = `/api/v1/gl/prior-year/import-template?back=${back}${yearArgs.fiscal_year_id ? `&fiscal_year_id=${yearArgs.fiscal_year_id}` : ''}`;
  const pick = async (f?: File) => { if (!f) return; setImpErr(null); try { setImp({ name: f.name, data: await readBase64(f) }); } catch (x) { setImpErr(x); } };
  const canImport = !!s && !s.voucher_count && can('edit');
  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › ยอดยกมา/ยอดปีที่แล้ว" title="ยอดปีที่แล้ว"
        lead="ใช้ทำงบการเงินเปรียบเทียบ (คอลัมน์ปีที่แล้ว / 2 ปีก่อน สำหรับงบเปรียบเทียบ 3 ปี) — ป้อนเมื่อปีนั้นไม่มีใบสำคัญในโปรแกรม เช่น เริ่มใช้กลางปีหรือย้ายมาจากโปรแกรมอื่น · ไม่กระทบยอดปีปัจจุบัน (ยอดยกมาปีนี้ป้อนที่หน้าบันทึกยอดยกมา)"
        actions={s && <>
          {!s.voucher_count && <button type="button" title={`แบบฟอร์ม Excel ยอดปี ${s.prior.code}: บัญชีย่อยทุกบัญชี พร้อมยอดที่ป้อนไว้แล้ว (แก้แล้วนำเข้าซ้ำได้)`}
            onClick={() => { setImpErr(null); download(tplUrl, `prior-year-${s.prior.code}.xlsx`).then((n) => toast(`ดาวน์โหลด ${n} แล้ว`)).catch(setImpErr); }}>⬇ ดาวน์โหลดแบบฟอร์ม</button>}
          {canImport && <button type="button" title={`นำเข้ายอดยกมาและยอดทั้งปีของปี ${s.prior.code} จากแฟ้ม Excel (.xlsx / .csv) — ตรวจก่อนบันทึก`} onClick={() => fileRef.current?.click()}>⬆ นำเข้า Excel</button>}
          <input ref={fileRef} type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="primary" onClick={() => setEdit({ account_id: null, department_id: null })}>{s.voucher_count ? 'ดูยอดบัญชี' : '+ ป้อนยอดบัญชี'} <kbd>Ins</kbd></button>
        </>} />
      <div className="filters">
        <label className="inline">ปีปัจจุบัน{' '}
          <select value={fyId || s?.current.id || ''} onChange={(e) => setFyId(e.target.value)}>
            {s?.years.map((y) => <option key={y.id} value={y.id}>ปี {y.code}</option>)}
          </select>
        </label>
        <label className="inline">ปีที่ป้อน{' '}
          <select value={back} onChange={(e) => setBack(Number(e.target.value))}>
            {(s?.choices ?? [{ back: 1, code: '' }, { back: 2, code: '' }]).map((c) => <option key={c.back} value={c.back}>{c.back === 1 ? 'ปีที่แล้ว' : '2 ปีก่อน'}{c.code ? ` (ปี ${c.code})` : ''}</option>)}
          </select>
        </label>
        {s && <span><b>ปี {s.prior.code}</b> (<DateText v={s.prior.start_date} /> – <DateText v={s.prior.end_date} />){!s.prior.id && <span className="muted"> · ยังไม่มีในรอบบัญชี จะสร้างให้เมื่อบันทึก (ปิดปีไว้)</span>}</span>}
      </div>
      <ErrorBox error={q.error ?? impErr} />
      {s && !s.voucher_count && (
        <p className="notebox prior-tb-hint">💡 ใช้ยอดจาก<b>งบทดลองหลังปรับปรุง ก่อนปิดบัญชี</b> ของปี {s.prior.code} — สินค้าคงเหลือ (สินค้าสำเร็จรูป วัตถุดิบ วัสดุสิ้นเปลือง) เป็นยอดปลายปีแล้ว ต้นทุนขายปรับแล้ว
          · กำไรสะสมยังไม่รวมกำไรปีนั้น (ระบบคำนวณกำไรปีนั้นจากรายได้ − ค่าใช้จ่ายให้ในงบดุลเปรียบเทียบ) · อย่าใช้งบทดลองหลังปิดบัญชี (งบกำไรขาดทุนปีที่แล้วจะว่าง)
          · มีแต่งบทดลองก่อนปรับปรุง: แก้บัญชีสินค้าเป็นยอดปลายปี และปรับต้นทุนขายด้วยผลต่างก่อนใส่ · ยอดรวมคงเหลือสิ้นปีเดบิตต้องเท่ากับเครดิต</p>
      )}
      {s && s.voucher_count > 0 && (
        <p className="notebox">ปี {s.prior.code} มีใบสำคัญในโปรแกรม {s.voucher_count.toLocaleString()} ใบ — ยอดปีที่แล้วคำนวณจากใบสำคัญให้อัตโนมัติ ไม่ต้องป้อน (กด "ดูยอดบัญชี" เพื่อดูยอดรายงวด)</p>
      )}
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th style={{ width: 130 }}>เลขที่บัญชี</th><th>ชื่อบัญชี</th><th style={{ width: 90 }}>แผนก</th><th className="r">ยอดยกมา</th><th className="r">เดบิต</th><th className="r">เครดิต</th><th className="r">คงเหลือสิ้นปี</th></tr></thead>
          <tbody>
            {s?.rows.map((r) => (
              <tr key={r.account_id + (r.department_id ?? '')} className="row-open" onClick={() => setEdit({ account_id: r.account_id, department_id: r.department_id })}>
                <td className="mono">{r.account_no}</td><td>{r.name_th}</td><td className="mono">{r.department_code}</td>
                <td className="r"><Money v={r.opening} blankZero paren /></td><td className="r"><Money v={r.debit} blankZero /></td><td className="r"><Money v={r.credit} blankZero /></td><td className="r"><Money v={r.closing} paren /></td>
              </tr>
            ))}
            {s && !s.rows.length && <tr><td colSpan={7} className="empty">{s.voucher_count ? 'ปีที่แล้วใช้ยอดจากใบสำคัญ' : <>ยังไม่ได้ป้อนยอดปีที่แล้ว — กด <kbd>Ins</kbd> เพื่อป้อนทีละบัญชี หรือ "⬇ ดาวน์โหลดแบบฟอร์ม" กรอกใน Excel แล้ว "⬆ นำเข้า Excel" ทั้งปีทีเดียว</>}</td></tr>}
          </tbody>
          {s && s.rows.length > 0 && (
            <tfoot><tr><td colSpan={3}>รวม {s.rows.length} รายการ · คงเหลือสิ้นปีเดบิต {fmt(s.closing_debit)} เครดิต {fmt(s.closing_credit)}</td>
              <td colSpan={4} className={cx('r', !diff.isZero() && 'bad')}>{diff.isZero() ? 'ดุล ✓' : `ยังไม่ดุล ต่างกัน ${fmt(diff.abs())}`}</td></tr></tfoot>
          )}
        </table>
      </div>
      <KeyHints keys={[['Ins', 'ป้อนยอดบัญชี'], ['คลิก/Enter', 'แก้ไข'], ['F9', 'บันทึก'], ['Esc', 'ปิด']]} />
      {imp && s && <ImportDialog s={s} file={imp} args={yearArgs} onPick={() => fileRef.current?.click()} onClose={() => setImp(null)} />}
      {edit && s && <EntryForm s={s} fyId={fyId || s.current.id!} back={back} init={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function EntryForm({ s, fyId, back, init, onClose }: { s: Summary; fyId: string; back: number; init: { account_id: string | null; department_id: string | null }; onClose: () => void }) {
  const qc = useQueryClient();
  const accts = useAccounts();
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/v1/departments') });
  const [acc, setAcc] = useState(init.account_id);
  const [dept, setDept] = useState(init.department_id);
  const e = useQuery({ enabled: !!acc, queryKey: ['prior-year-entry', fyId, back, acc, dept], queryFn: () => api.get<Entry>('/api/v1/gl/prior-year/entry', { fiscal_year_id: fyId, back, account_id: acc, department_id: dept }), staleTime: 0 });
  const [op, setOp] = useState({ debit: '', credit: '' });
  const [rows, setRows] = useState<Array<{ debit: string; credit: string }>>(Array.from({ length: 12 }, () => ({ debit: '', credit: '' })));
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!e.data) return;
    setOp({ debit: blank(e.data.opening.debit), credit: blank(e.data.opening.credit) });
    setRows(e.data.periods.map((p) => ({ debit: blank(p.debit), credit: blank(p.credit) })));
  }, [e.data]);
  const ro = !!e.data?.read_only || !!s.voucher_count;
  const tot = useMemo(() => {
    const dr = rows.reduce((x, r) => x.plus(d(r.debit)), d(0));
    const cr = rows.reduce((x, r) => x.plus(d(r.credit)), d(0));
    const opening = d(op.debit).minus(d(op.credit));
    return { dr, cr, opening, closing: opening.plus(dr).minus(cr) };
  }, [rows, op]);
  const cur = d(e.data?.current_opening ?? '0');
  const gap = e.data && !e.data.is_pl ? tot.closing.minus(cur) : d(0);
  const save = async () => {
    if (!acc || ro || busy) return;
    setErr(null); setBusy(true);
    try {
      await api.put('/api/v1/gl/prior-year/entry', { fiscal_year_id: fyId, back, account_id: acc, department_id: dept, opening: { debit: op.debit || '0', credit: op.credit || '0' }, periods: rows.map((r, i) => ({ period_no: i + 1, debit: r.debit || '0', credit: r.credit || '0' })) });
      toast(`บันทึกยอดปี ${s.prior.code} เรียบร้อย`);
      qc.invalidateQueries({ queryKey: ['prior-year'] }); qc.invalidateQueries({ queryKey: ['prior-year-entry'] }); qc.invalidateQueries({ queryKey: ['periods'] });
      onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  useHotkeys({ F9: save, 'Ctrl+S': save }, [acc, dept, op, rows, ro, busy, back]);
  // ปีที่ต่อจากปีที่ป้อน (ป้อนปีที่แล้ว → ปีปัจจุบัน · ป้อน 2 ปีก่อน → ปีที่แล้ว) ไว้เทียบยอดคงเหลือสิ้นปี
  const nextCode = back === 2 ? s.choices.find((c) => c.back === 1)?.code ?? '' : s.current.code;
  const a = accts.data?.find((x) => x.id === acc);
  const setRow = (i: number, p: Partial<{ debit: string; credit: string }>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <Modal title={`${back === 2 ? 'ยอด 2 ปีก่อน' : 'ยอดปีที่แล้ว'} — ปี ${s.prior.code}`} size="wide" onClose={onClose}
      footer={<><button onClick={onClose}>{ro ? 'ปิด' : 'ยกเลิก'} <kbd>Esc</kbd></button>{!ro && <button className="primary" disabled={!acc || busy} onClick={save}>บันทึก <kbd>F9</kbd></button>}</>}>
      <ErrorBox error={err ?? e.error} />
      <div className="form-grid">
        <Field label="เลขที่บัญชี" req hint={a ? a.name_th : 'บัญชีย่อยเท่านั้น · F4 ค้นหา'}><AccountCell value={acc} autoFocus={!acc} onChange={(x) => setAcc(x?.id ?? null)} /></Field>
        <Field label="แผนก" hint="ว่าง = ไม่แยกแผนก">
          <select value={dept ?? ''} onChange={(x) => setDept(x.target.value || null)}>
            <option value="">—</option>
            {depts.data?.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}
          </select>
        </Field>
      </div>
      {ro && <p className="notebox">ปีนี้มีใบสำคัญในโปรแกรม — ยอดด้านล่างคำนวณจากใบสำคัญ ดูได้อย่างเดียว</p>}
      {acc && (
        <fieldset disabled={ro} className="table-wrap lines">
          <table className="grid">
            <thead><tr><th style={{ width: 90 }}>งวด</th><th>ช่วงวันที่</th><th className="r" style={{ width: 170 }}>เดบิต</th><th className="r" style={{ width: 170 }}>เครดิต</th></tr></thead>
            <tbody>
              <tr>
                <td><b>ยกมา</b></td><td className="muted small">{e.data?.is_pl ? 'บัญชีรายได้/ค่าใช้จ่ายไม่มียอดยกมา' : <>ยอดยกมาต้นปี {s.prior.code} ณ <DateText v={s.prior.start_date} /></>}</td>
                <td><MoneyInput value={op.debit} disabled={e.data?.is_pl} onChange={(v) => setOp({ debit: v, credit: v ? '' : op.credit })} /></td>
                <td><MoneyInput value={op.credit} disabled={e.data?.is_pl} onChange={(v) => setOp({ credit: v, debit: v ? '' : op.debit })} /></td>
              </tr>
              {e.data?.periods.map((p, i) => (
                <tr key={p.period_no}>
                  <td>{p.period_no}</td><td className="small"><DateText v={p.start_date} /> – <DateText v={p.end_date} /></td>
                  <td><MoneyInput value={rows[i]?.debit} onChange={(v) => setRow(i, { debit: v })} /></td>
                  <td><MoneyInput value={rows[i]?.credit} onChange={(v) => setRow(i, { credit: v })} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={2}>รวมเคลื่อนไหวทั้งปี</td><td className="r num">{fmt(tot.dr)}</td><td className="r num">{fmt(tot.cr)}</td></tr>
              <tr><td colSpan={2}>คงเหลือสิ้นปี {s.prior.code}</td><td colSpan={2} className="r num"><b>{fmt(tot.closing, { paren: true })}</b> {tot.closing.isNegative() ? 'เครดิต' : tot.closing.isZero() ? '' : 'เดบิต'}</td></tr>
              {e.data && !e.data.is_pl && (
                <tr><td colSpan={2}>ยอดยกมาปี {nextCode}{dept ? '' : ' (ทุกแผนก)'}</td>
                  <td colSpan={2} className={cx('r num', !gap.isZero() && 'bad')}>{fmt(cur, { paren: true })}{!gap.isZero() && <> · ต่างจากคงเหลือสิ้นปี {s.prior.code} {fmt(gap.abs())}</>}</td></tr>
              )}
            </tfoot>
          </table>
        </fieldset>
      )}
    </Modal>
  );
}

type ImpRow = { row: number; account_no: string; name_th: string | null; department_code: string | null; opening: string; debit: string; credit: string; closing: string; source: 'full' | 'closing' | 'empty' | null;
  status: 'new' | 'replace' | 'clear' | 'error'; message: string | null };
type ImpResult = { ok: boolean; committed: boolean; rows: ImpRow[]; errors: Array<{ row: number; message: string }>; skipped: number; replace_all: boolean;
  others: Array<{ account_no: string; name_th: string; department_code: string | null; closing: string }>;
  totals: { opening_debit: string; opening_credit: string; debit: string; credit: string; closing_debit: string; closing_credit: string };
  after: { closing_debit: string; closing_credit: string }; balanced: boolean; import_count: number; clear_count: number };
const IMP_STATUS: Record<ImpRow['status'], [string, 'n' | 'm' | 'c' | 'd' | 'x']> = { new: ['เพิ่มใหม่', 'n'], replace: ['แทนยอดเดิม', 'm'], clear: ['ล้างยอดเดิม', 'd'], error: ['ต้องแก้', 'c'] };

/** หน้าต่างนำเข้า: ตรวจแฟ้มทันที (ไม่บันทึก) แสดงทุกแถว + ข้อผิดพลาดรายแถว → นำเข้า (F9) บันทึกทั้งแฟ้มหรือไม่บันทึกเลย */
function ImportDialog({ s, file, args, onPick, onClose }: { s: Summary; file: { name: string; data: string }; args: { fiscal_year_id?: string; back: number }; onPick: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const [replaceAll, setReplaceAll] = useState(false);
  // ไม่ดุล: ต้องติ๊กยืนยันก่อนนำเข้า (นำเข้าทีละส่วน) · ตรวจใหม่ = ล้างการยืนยัน (HANDOFF 249)
  const [allowUnbal, setAllowUnbal] = useState(false);
  const [res, setRes] = useState<ImpResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (commit: boolean, all = replaceAll) => {
    setErr(null); setBusy(true);
    if (!commit) setAllowUnbal(false);
    try {
      const r = await api.post<ImpResult>('/api/v1/gl/prior-year/import', { ...args, file_name: file.name, data: file.data, commit, replace_all: all, allow_unbalanced: commit && allowUnbal });
      setRes(r);
      if (r.committed) {
        toast(`นำเข้ายอดปี ${s.prior.code} แล้ว ${r.import_count.toLocaleString()} บัญชี${r.clear_count ? ` · ล้างยอดเดิม ${r.clear_count.toLocaleString()} บัญชี` : ''}`);
        qc.invalidateQueries({ queryKey: ['prior-year'] }); qc.invalidateQueries({ queryKey: ['prior-year-entry'] }); qc.invalidateQueries({ queryKey: ['periods'] });
        onClose();
      }
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void run(false); }, [file]);
  const after = res ? d(res.after.closing_debit).minus(d(res.after.closing_credit)) : d(0);
  const ready = !!res && res.ok && !busy && (after.isZero() || allowUnbal);
  const save = () => { if (ready) void run(true); };
  useHotkeys({ F9: save, 'Ctrl+S': save }, [ready, replaceAll, allowUnbal, file]);
  const T = res?.totals;
  return (
    <Modal title={`นำเข้ายอด${s.back === 2 ? ' 2 ปีก่อน' : 'ปีที่แล้ว'} — ปี ${s.prior.code}`} size="wide" onClose={onClose}
      footer={<>
        <button type="button" onClick={onPick} disabled={busy}>⬆ เลือกแฟ้มใหม่</button>
        <button type="button" onClick={onClose}>ยกเลิก <kbd>Esc</kbd></button>
        <button type="button" className="primary" disabled={!ready} onClick={save}>{busy ? 'กำลังทำงาน…' : `นำเข้า ${res?.import_count ?? 0} บัญชี`} <kbd>F9</kbd></button>
      </>}>
      <p className="muted small">แฟ้ม <b>{file.name}</b> · ปี {s.prior.code} (<DateText v={s.prior.start_date} /> – <DateText v={s.prior.end_date} />)
        {!s.prior.id && ' · ยังไม่มีในรอบบัญชี จะสร้างให้แบบปิดปีไว้เมื่อนำเข้า'} · ไม่กระทบยอดยกมาปี {s.current.code}</p>
      <ErrorBox error={err} />
      {busy && !res && <p className="muted">กำลังตรวจแฟ้ม…</p>}
      {res && <>
        <div className="ti-summary">
          {res.ok ? <Pill tone="n">พร้อมนำเข้า {res.import_count.toLocaleString()} บัญชี</Pill> : <Pill tone="c">ต้องแก้ {res.errors.length.toLocaleString()} รายการ</Pill>}
          {T && <span>ยกมา เดบิต <b><Money v={T.opening_debit} /></b> เครดิต <b><Money v={T.opening_credit} /></b></span>}
          {T && <span>ทั้งปี เดบิต <b><Money v={T.debit} /></b> เครดิต <b><Money v={T.credit} /></b></span>}
          <span className={cx(!after.isZero() && 'warn-text')}>คงเหลือสิ้นปีหลังนำเข้า เดบิต <b><Money v={res.after.closing_debit} /></b> เครดิต <b><Money v={res.after.closing_credit} /></b>
            {after.isZero() ? ' · ดุล ✓' : res.ok ? ' · ยังไม่ดุล (ดูด้านล่าง)' : ` · ยังไม่ดุล ต่างกัน ${fmt(after.abs())}`}</span>
          {!res.ok && <span className="muted small">ยังไม่มีอะไรถูกบันทึก — แก้ในแฟ้มแล้ว "เลือกแฟ้มใหม่"</span>}
        </div>
        {res.ok && !after.isZero() && (
          <div className="notebox warn prior-unbal" role="alert">
            <b>⚠ ยอดรวมคงเหลือสิ้นปียังไม่ดุล</b> — เดบิต {fmt(res.after.closing_debit)} เครดิต {fmt(res.after.closing_credit)} ต่างกัน <b>{fmt(after.abs())}</b> ({after.isPositive() ? 'เดบิตมากกว่า' : 'เครดิตมากกว่า'})
            <br />ถ้านำเข้าแบบนี้ งบดุลช่องปีที่แล้วจะไม่ดุล · วิธีแก้: เทียบตัวเลขในแฟ้มกับงบทดลองหลังปรับปรุง ก่อนปิดบัญชี (บัญชีที่ตกหล่น ใส่ผิดด้าน หรือพิมพ์ผิด) แล้ว "เลือกแฟ้มใหม่"
            <label className="check"><input type="checkbox" checked={allowUnbal} disabled={busy} onChange={(e) => setAllowUnbal(e.target.checked)} />{' '}
              นำเข้าทั้งที่ยังไม่ดุล (จะนำเข้าส่วนที่เหลือภายหลัง)</label>
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={replaceAll} disabled={busy} onChange={(e) => { setReplaceAll(e.target.checked); void run(false, e.target.checked); }} />{' '}
          แทนที่ยอดทั้งปีด้วยแฟ้มนี้ (ล้างยอดเดิมของบัญชีที่ไม่อยู่ในแฟ้ม)
        </label>
        {res.others.length > 0 && <p className={cx('small', replaceAll ? 'warn-text' : 'muted')}>
          บัญชีที่มียอดเดิมแต่ไม่อยู่ในแฟ้ม {res.others.length.toLocaleString()} บัญชี{replaceAll ? ' — จะถูกล้าง' : ' — คงยอดเดิมไว้'}: {res.others.slice(0, 8).map((x) => `${x.account_no}${x.department_code ? `/${x.department_code}` : ''}`).join(', ')}{res.others.length > 8 ? ' …' : ''}</p>}
        {res.errors.length > 0 && <div className="table-wrap ti-errors">
          <table className="grid">
            <thead><tr><th style={{ width: 70 }}>แถวที่</th><th>ต้องแก้</th></tr></thead>
            <tbody>{res.errors.map((e, i) => <tr key={i}><td className="r num">{e.row}</td><td>{e.message}</td></tr>)}</tbody>
          </table>
        </div>}
        {res.rows.length > 0 && <div className="table-wrap">
          <table className="grid">
            <thead><tr><th style={{ width: 55 }}>แถว</th><th style={{ width: 110 }}>เลขที่บัญชี</th><th style={{ minWidth: 220 }}>ชื่อบัญชี</th><th style={{ width: 70 }}>แผนก</th>
              <th className="r">ยอดยกมา</th><th className="r">เดบิต</th><th className="r">เครดิต</th><th className="r">คงเหลือสิ้นปี</th><th style={{ width: 120 }}>สถานะ</th></tr></thead>
            <tbody>{res.rows.map((r) => (
              <tr key={r.row} className={cx(r.status === 'error' && 'bad')} title={r.message ?? (r.source === 'closing' ? 'มีแต่คงเหลือสิ้นปี: บัญชีงบดุลเก็บเป็นยอดยกมา · รายได้/ค่าใช้จ่ายเก็บเป็นยอดทั้งปีที่งวด 12' : undefined)}>
                <td className="r num">{r.row}</td><td className="mono">{r.account_no}</td><td>{r.name_th}{r.source === 'closing' && <span className="muted small"> · จากคงเหลือสิ้นปี</span>}</td><td className="mono">{r.department_code}</td>
                <td className="r"><Money v={r.opening} blankZero paren /></td><td className="r"><Money v={r.debit} blankZero /></td><td className="r"><Money v={r.credit} blankZero /></td><td className="r"><Money v={r.closing} paren /></td>
                <td><Pill tone={IMP_STATUS[r.status][1]}>{IMP_STATUS[r.status][0]}</Pill></td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
        {res.skipped > 0 && <p className="muted small">แถวที่ไม่มียอด {res.skipped.toLocaleString()} แถว — ข้าม (ไม่มียอดเดิมให้ล้าง)</p>}
      </>}
    </Modal>
  );
}
