import { useRef, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, fmt, normalizeDrCr } from '@buddy/core';
import { api, type Department, type FiscalYear } from '../../api';
import { useBalanceFill } from '../../components/BalanceFill';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { cx, DateText, ErrorBox, KeyHints, MoneyInput, navKey, PageHead, toast, useHotkeys } from '../../ui';
import { useSession } from '../../session';
import { AddWrap } from '../../components/AddWrap';
import { useUnsaved } from '../../unsaved';

interface Row { key: number; account_id: string | null; department_id: string | null; branch_id: string | null; debit: string; credit: string }
let k = 0;
const BR_NOTE = 'แต่ละสาขาควรดุลในตัว (ใช้บัญชีระหว่างสำนักงานใหญ่/สาขา) งบทดลองรายสาขาจึงจะดุล';

/** บันทึกยอดยกมา GL — คู่มือบทที่ 8 S-OB-06 (ตรวจด้วยงบทดลองแบบเต็ม S-OB-07) */
export function OpeningPage() {
  const qc = useQueryClient();
  const accts = useAccounts();
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/v1/departments') });
  const years = useQuery({ queryKey: ['periods'], queryFn: () => api.get<FiscalYear[]>('/api/v1/gl/periods') });
  const cur = useQuery({ queryKey: ['opening'], queryFn: () => api.get<{ as_of_period_start: string | null; rows: Array<{ account_id: string; department_id: string | null; branch_id: string | null; opening: string; start_date: string }>; net: string }>('/api/v1/gl/opening') });
  // ยอดยกมาแยกสาขา (ข้อกำหนดเจ้าของ 01/11/2569) — ว่าง = สำนักงานใหญ่ · งบทดลอง/งบการเงินรายสาขารวมยอดนี้
  const { me } = useSession();
  const branches = me?.branches ?? [];
  const multi = branches.length > 1;
  const [rows, setRows] = useState<Row[]>([]);
  const [start, setStart] = useState('');
  const [touched, setTouched] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    if (!cur.data) return;
    setRows([...cur.data.rows.map((r) => ({ key: ++k, account_id: r.account_id, department_id: r.department_id, branch_id: r.branch_id, debit: d(r.opening).isPositive() ? r.opening : '', credit: d(r.opening).isNegative() ? d(r.opening).neg().toFixed(2) : '' })), { key: ++k, account_id: null, department_id: null, branch_id: null, debit: '', credit: '' }]);
    setStart(cur.data.as_of_period_start ?? years.data?.[0]?.start_date ?? '');
    setTouched(false);
  }, [cur.data, years.data]);
  // minus sign = wrong side (owner 04/12/2569): totals/F2/save read the moved amount; the cell moves when the cursor leaves it
  const eff = useMemo(() => rows.map(normalizeDrCr), [rows]);
  const tot = useMemo(() => eff.reduce((s, r) => ({ dr: s.dr.plus(d(r.debit)), cr: s.cr.plus(d(r.credit)) }), { dr: d(0), cr: d(0) }), [eff]);
  const set = (key: number, p: Partial<Row>) => { setTouched(true); setRows((rs) => { const n = rs.map((r) => (r.key === key ? { ...r, ...p } : r)); if (n.at(-1)!.account_id) n.push({ key: ++k, account_id: null, department_id: null, branch_id: n.at(-1)!.branch_id, debit: '', credit: '' }); return n; }); };
  const save = () => api.put('/api/v1/gl/opening', { period_start: start, rows: eff.filter((r) => r.account_id).map((r) => ({ account_id: r.account_id, department_id: r.department_id, branch_id: r.branch_id, debit: r.debit || '0', credit: r.credit || '0' })) })
    .then((r) => { setTouched(false); toast('บันทึกยอดยกมาแล้ว'); for (const w of (r as { warnings?: string[] }).warnings ?? []) toast(w, 'warn'); qc.invalidateQueries(); }).catch(setErr);
  useHotkeys({ F9: save, 'Ctrl+S': save }, [eff, start]);
  const flip = (key: number) => setRows((rs) => rs.map((r) => (r.key === key ? normalizeDrCr(r) : r)));
  // F2 = balancing amount on the row under the cursor (owner 03/12/2569, docs/18 sec 3) — no auto-fill (owner 04/12/2569)
  const gridRef = useRef<HTMLDivElement>(null);
  useBalanceFill({ gridRef, rows: eff, enabled: true,
    apply: (key, side, amt) => set(Number(key), side === 'debit' ? { debit: amt, credit: '' } : { credit: amt, debit: '' }) });
  // ถามก่อนออกจากหน้าเมื่อยังไม่บันทึก (HANDOFF 149)
  useUnsaved(touched, { word: 'ยอดยกมา', save: () => void save() });
  const name = (id: string | null) => accts.data?.find((a) => a.id === id)?.name_th ?? '';
  const diff = tot.dr.minus(tot.cr);
  const brTot = multi ? branches.map((x) => ({ x, v: eff.filter((r) => r.account_id && (r.branch_id ?? '') === (x.is_head_office ? '' : x.id)).reduce((t, r) => t.plus(d(r.debit || 0)).minus(d(r.credit || 0)), d(0)) })) : [];
  return (
    <div className="page" data-tone="gl">
      <PageHead eyebrow="บัญชี › บันทึกยอดยกมา" title="ยอดยกมาบัญชีแยกประเภท" lead={<>ยอดยกมา ณ ต้นงวดแรกของรอบบัญชี <b><DateText v={start} /></b> — เดบิตรวมต้องเท่ากับเครดิตรวม แล้วตรวจด้วยงบทดลอง</>}
        actions={<button className="primary" onClick={save}>บันทึก <kbd>F9</kbd></button>} />
      <label className="inline">งวดที่เริ่มใช้ <select value={start} onChange={(e) => { setStart(e.target.value); setTouched(true); }}>{years.data?.flatMap((y) => y.periods.slice(0, 1).map((p) => <option key={p.id} value={p.start_date}>ปี {y.code} (เริ่ม {p.start_date})</option>))}</select></label>
      <ErrorBox error={err} />
      <div className="table-wrap lines tall" ref={gridRef} onKeyDown={navKey}>
        <table className="grid">
          <thead><tr><th style={{ width: 180 }}>เลขที่บัญชี</th><th>ชื่อบัญชี</th><th style={{ width: 120 }}>แผนก</th>{multi && <th style={{ width: 170 }}>สาขา</th>}<th className="r" style={{ width: 160 }}>เดบิต</th><th className="r" style={{ width: 160 }}>เครดิต</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} data-k={r.key}>
                <td><AccountCell value={r.account_id} onChange={(a) => set(r.key, { account_id: a?.id ?? null })} /></td>
                <td className="small">{name(r.account_id)}</td>
                <td><AddWrap kind="dept"><select value={r.department_id ?? ''} onChange={(e) => set(r.key, { department_id: e.target.value || null })}><option value="">—</option>{depts.data?.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></AddWrap></td>
                {multi && <td><select value={r.branch_id ?? ''} aria-label="สาขา" onChange={(e) => set(r.key, { branch_id: e.target.value || null })}>{branches.map((x) => <option key={x.id} value={x.is_head_office ? '' : x.id}>{x.code} {x.name}</option>)}</select></td>}
                <td><MoneyInput value={r.debit} onChange={(v) => set(r.key, { debit: v, credit: v ? '' : r.credit })} onNegative={() => flip(r.key)} data-side="debit" /></td>
                <td><MoneyInput value={r.credit} onChange={(v) => set(r.key, { credit: v, debit: v ? '' : r.debit })} onNegative={() => flip(r.key)} data-side="credit" /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={multi ? 4 : 3}>รวม {rows.filter((r) => r.account_id).length} บัญชี · <span className={cx(!diff.isZero() && 'bad')}>{diff.isZero() ? 'ดุล ✓' : `ต่างกัน ${fmt(diff.abs())}`}</span>{!diff.isZero() && <> <span className="bal-hint" title="วางเคอร์เซอร์ที่บรรทัดที่ต้องการ แล้วกด F2 — ใส่ยอดส่วนต่างฝั่งที่ทำให้ดุล"><kbd>F2</kbd> ใส่ยอดให้ดุล</span></>}</td><td className="r num">{fmt(tot.dr)}</td><td className="r num">{fmt(tot.cr)}</td></tr></tfoot>
        </table>
      </div>
      {multi && <p className="hint">ยอดยกมาแยกสาขา: {brTot.map(({ x, v }) => <span key={x.id} className={cx(!v.isZero() && 'bad')}>{x.code} {v.isZero() ? 'ดุล ✓' : `ต่าง ${fmt(v.abs())}`} · </span>)}{BR_NOTE}</p>}
      <KeyHints keys={[['Enter', 'ช่องถัดไป'], ['F4', 'ค้นหาบัญชี'], ['F2', 'ใส่ยอดให้ดุล (บรรทัดที่เคอร์เซอร์อยู่)'], ['-', 'คีย์ผิดฝั่ง: ใส่ - หน้าตัวเลข = ย้ายไปอีกฝั่ง'], ['F9', 'บันทึก']]} />
    </div>
  );
}
