import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { addMonths, DOC_CLASSES, periodLabel, staleOpenYears } from '@buddy/core';
import { api, type FiscalYear, type YearUsage } from '../../api';
import { useCan, useSession } from '../../session';
import { DocLink } from '../../components/DocLink';
import { OpenYearsWarning } from '../../components/OpenYearsWarning';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, Modal, PageHead, Pill, toast, toastError } from '../../ui';

/** รอบบัญชี (บทที่ 6 S-SET-01) + ล็อคงวด (บทที่ 18 S-ME-02) */
export function PeriodsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { me } = useSession();
  const ys = me?.company?.year_system ?? 'B';
  const years = useQuery({ queryKey: ['periods'], queryFn: () => api.get<FiscalYear[]>('/api/v1/gl/periods') });
  const can = useCan('SET.PRD');
  const [ask, setAsk] = useState<{ id: string; label: string; locked: boolean } | null>(null);
  const [del, setDel] = useState<FiscalYear | null>(null);
  const [docs, setDocs] = useState<FiscalYear | null>(null);
  const [newYear, setNewYear] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // ปีที่มีรายการใด ๆ (ใบสำคัญ เอกสาร ภาษี …) แสดงเสมอ — ซ่อนเฉพาะปีปิดที่ว่างจริง (HANDOFF 221)
  const list = (years.data ?? []).filter((y) => showAll || journalsOf(y) > 0 || (y.usage?.length ?? 0) > 0 || y.status === 'O');
  const lock = (id: string, locked: boolean) => api.post<{ changed: number }>(`/api/v1/gl/periods/${id}/lock`, { locked }).then((r) => { toast(`${locked ? 'ปิด' : 'เปิด'}งวดแล้ว ${r.changed} งวด`); qc.invalidateQueries({ queryKey: ['periods'] }); }).catch(toastError);
  const last = years.data?.at(-1);
  // HANDOFF 221: ลบปีบัญชีที่ไม่มีรายการ — แล้วรีเฟรชหน้านี้และปีที่เลือกได้ที่แถบบน (me.fiscal_years) ไม่ต้อง F5
  const remove = (y: FiscalYear) => api.del<{ code: string }>(`/api/v1/gl/periods/years/${y.id}`)
    .then(() => { toast(`ลบปีบัญชี ${y.code} แล้ว`); qc.invalidateQueries({ queryKey: ['periods'] }); qc.invalidateQueries({ queryKey: ['me'] }); }).catch(toastError);
  const stale = staleOpenYears(years.data);
  return (
    <div className="page" data-tone="setup">
      <PageHead eyebrow="เริ่มระบบ › รอบบัญชี" title="รอบบัญชีและการปิดงวด" lead="ปิดงวดแล้วจะบันทึกหรือแก้ไขเอกสารที่ลงวันที่ในงวดนั้นไม่ได้ (Message# 1021) — ปิดงวดใดจะปิดงวดก่อนหน้าทั้งหมดด้วย"
        actions={<><label className="inline chk"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> แสดงปีที่ไม่มีรายการ</label><button className="primary" onClick={() => setNewYear(true)}>+ เพิ่มปีบัญชี</button></>} />
      <ErrorBox error={years.error} />
      {stale.length > 0 && <OpenYearsWarning codes={stale.map((y) => y.code)} />}
      {list.map((y) => (
        <section key={y.id} className="card" data-year={y.code} data-journals={journalsOf(y)}>
          <div className="row year-head"><h2>ปีบัญชี {y.code}</h2><span className="muted"><DateText v={y.start_date} /> – <DateText v={y.end_date} /> · <YearContents y={y} onDocs={() => setDocs(y)} /></span>{y.status === 'C' && <Pill tone="x">🔒 ประมวลผลสิ้นปีแล้ว</Pill>}
            {can('delete') && !y.delete_block && <button className="danger" onClick={() => setDel(y)}>ลบปีบัญชีนี้</button>}</div>
          {can('delete') && y.delete_block && !journalsOf(y) && <p className="hint">{y.delete_block}</p>}
          {y.status === 'C' && <p className="hint">ปีนี้ประมวลผลสิ้นปีแล้ว — เปิดงวดไม่ได้ (ยอดยกมาปีถัดไปต้องต่อเนื่อง) · ถ้าต้องแก้ไข ให้ <button className="linklike" onClick={() => nav('/gl/year-end')}>เปิดปีกลับที่ อื่น ๆ › ประมวลผลสิ้นปี</button> (เปิดย้อนจากปีล่าสุด) แล้วจึงเปิดงวด</p>}
          <div className="periods">
            {y.periods.map((p) => {
              // ปีที่ประมวลผลสิ้นปีแล้ว: งวดที่ปิดอยู่เปิดไม่ได้ (ต้องเปิดปีกลับก่อน)
              const frozen = y.status === 'C' && p.is_locked;
              return (
                <button key={p.id} className={cx('period-cell', p.is_locked && 'locked', frozen && 'frozen')} aria-disabled={frozen || undefined}
                  onClick={() => (frozen ? toast(`ปี ${y.code} ประมวลผลสิ้นปีแล้ว — เปิดงวดไม่ได้ ถ้าต้องแก้ไขให้เปิดปีกลับที่ อื่น ๆ › ประมวลผลสิ้นปี ก่อน`, 'bad') : setAsk({ id: p.id, label: `งวดที่ ${p.period_no} ${periodLabel(p.start_date, ys)}`, locked: !p.is_locked }))}
                  title={frozen ? 'ปีนี้ประมวลผลสิ้นปีแล้ว — เปิดปีกลับก่อนจึงเปิดงวดได้' : p.is_locked ? `ปิดโดย ${p.locked_by_name ?? ''} — คลิกเพื่อเปิดงวด` : 'คลิกเพื่อปิดงวดถึงงวดนี้'}>
                  <b>{p.period_no}</b><span>{periodLabel(p.start_date, ys)}</span><span className="small">{frozen ? '🔒 ปิดปีแล้ว' : p.is_locked ? '🔒 ปิดแล้ว' : 'เปิด'}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {ask && <Confirm title={ask.locked ? 'ปิดงวด' : 'เปิดงวด'} text={ask.locked ? `ปิดงวดถึง ${ask.label} (รวมงวดก่อนหน้าที่ยังเปิด)?` : `เปิด ${ask.label} และงวดหลังจากนั้นที่ปิดอยู่?`} onClose={() => setAsk(null)} onOk={() => { lock(ask.id, ask.locked); setAsk(null); }} />}
      {del && <Confirm danger title="ลบปีบัญชี" okText="ลบปีบัญชีนี้" text={`ลบปีบัญชี ${del.code} และงวดทั้ง 12 งวด? ปีนี้ไม่มีรายการ — ลบแล้วจะไม่แสดงในหน้านี้และในรายการเลือกปีที่ทำงาน (เพิ่มกลับได้ด้วย "+ เพิ่มปีบัญชี")`}
        onClose={() => setDel(null)} onOk={() => { remove(del); setDel(null); }} />}
      {docs && <YearDocs y={docs} onClose={() => setDocs(null)} />}
      {newYear && <NewYear suggested={last ? addMonths(last.start_date, 12) : (me?.work_date ?? '').slice(0, 4) + '-01-01'} onClose={() => setNewYear(false)} onDone={() => { setNewYear(false); qc.invalidateQueries({ queryKey: ['periods'] }); }} />}
    </div>
  );
}

/** จำนวนใบสำคัญของปี (ตามวันที่ หรือผูกงวดของปี) */
const journalsOf = (y: FiscalYear) => Math.max(Number(y.journal_count), y.usage?.find((u) => u.key === 'gl_journal')?.count ?? 0);
/** หน้าจอรายการของแต่ละชนิด (คลิกจำนวนแล้วเปิดตรงปี/เดือนแรกที่มีรายการ) — ไม่มีหน้ารายการ = แสดงตัวเลขอย่างเดียว */
function usageLink(y: FiscalYear, u: YearUsage): string | null {
  const month = (u.first ?? y.start_date).slice(0, 7);
  switch (u.key) {
    case 'vat_p': return `/tax/vat/P?month=${month}`;
    case 'vat_s': return `/tax/vat/S?month=${month}`;
    case 'tax_wht_entry': return `/tax/wht?month=${month}&form=all`;
    case 'gl_balance': return '/gl/opening';
    case 'gl_prior_year_balance': return '/gl/prior-year';
    case 'gl_budget': return '/gl/budget';
    case 'gl_inventory_balance': return '/gl/inventory';
    case 'fa_depreciation': return '/fa/depreciation';
    default: return null;
  }
}

/** สิ่งที่อยู่ในปีบัญชี: "12 ใบสำคัญ · เอกสาร 3 · ภาษีซื้อ 2" (ไม่แสดงที่เป็นศูนย์) · ไม่มีเลย = "ไม่มีรายการ" */
function YearContents({ y, onDocs }: { y: FiscalYear; onDocs: () => void }) {
  const nav = useNavigate();
  const jn = journalsOf(y);
  const rest = (y.usage ?? []).filter((u) => u.key !== 'gl_journal');
  if (!jn && !rest.length) return <b className="year-empty">ไม่มีรายการ</b>;
  const parts: ReactNode[] = [];
  if (jn) parts.push(<button key="j" className="linklike" title="เปิดสมุดรายวันช่วงวันที่ของปีนี้" onClick={() => nav(`/gl/journals?from=${y.start_date.slice(0, 10)}&to=${y.end_date.slice(0, 10)}`)}>{jn.toLocaleString()} ใบสำคัญ</button>);
  for (const u of rest) {
    // ชื่อกับจำนวนแยกกัน — ชื่อแปลเป็นอังกฤษได้ตรงคำ
    const text = <>{u.label} {u.count.toLocaleString()}</>;
    const to = usageLink(y, u);
    parts.push(u.key === 'doc_header' ? <button key={u.key} className="linklike" title="ดูรายการเอกสารในปีนี้" onClick={onDocs}>{text}</button>
      : to ? <button key={u.key} className="linklike" title="เปิดรายการ" onClick={() => nav(to)}>{text}</button> : <span key={u.key}>{text}</span>);
  }
  return <>{parts.map((p, i) => <span key={i}>{i > 0 && ' · '}{p}</span>)}</>;
}

/** เอกสารในปีบัญชี (คลิกจำนวนเอกสาร) — คลิกเลขที่เปิดเอกสาร เพื่อยกเลิก/ลบก่อนลบปี */
function YearDocs({ y, onClose }: { y: FiscalYear; onClose: () => void }) {
  const q = useQuery({ queryKey: ['year-docs', y.id], queryFn: () => api.get<{ more: boolean; rows: Array<{ id: string; doc_no: string; doc_date: string; doc_class: string; doc_status: string; is_opening: boolean }> }>(`/api/v1/gl/periods/years/${y.id}/documents`) });
  return (
    <Modal title={`เอกสารในปีบัญชี ${y.code}`} size="wide" onClose={onClose} footer={<button onClick={onClose}>ปิด</button>}>
      <ErrorBox error={q.error} />
      <p className="hint">เอกสารที่ลงวันที่ในปีนี้ หรือผูกงวดบัญชี/งวดภาษีของปีนี้ — คลิกเลขที่เพื่อเปิดเอกสาร ถ้าต้องการลบปี ให้ยกเลิกแล้วลบเอกสารเหล่านี้ก่อน</p>
      <div className="table-wrap"><table className="grid">
        <thead><tr><th>วันที่</th><th>เลขที่</th><th>ประเภท</th><th>สถานะ</th></tr></thead>
        <tbody>{(q.data?.rows ?? []).map((r) => <tr key={r.id}><td><DateText v={r.doc_date} /></td><td><DocLink id={r.id} no={r.doc_no} cls={r.doc_class} opening={r.is_opening} /></td>
          <td>{DOC_CLASSES[r.doc_class]?.label ?? r.doc_class}{r.is_opening ? ' (ยกมา)' : ''}</td><td>{r.doc_status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <span>ปกติ</span>}</td></tr>)}</tbody>
      </table></div>
      {q.data?.more && <p className="hint">แสดง 200 รายการแรก</p>}
    </Modal>
  );
}

function NewYear({ suggested, onClose, onDone }: { suggested: string; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(suggested);
  const [err, setErr] = useState<unknown>(null);
  return (
    <Modal title="เพิ่มปีบัญชี" size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" onClick={() => api.post('/api/v1/gl/periods/years', { start_date: v }).then(() => { toast('เพิ่มปีบัญชีแล้ว 12 งวด'); onDone(); }).catch(setErr)}>ตกลง</button></>}>
      <ErrorBox error={err} />
      <Field label="วันที่เริ่มรอบบัญชี" hint="วันเริ่มรอบบัญชีที่ยื่นภาษี (ไม่ใช่วันเริ่มใช้โปรแกรม) — ระบบสร้างงวดรายเดือน 12 งวด"><DateInput value={v} onChange={setV} autoFocus /></Field>
    </Modal>
  );
}
