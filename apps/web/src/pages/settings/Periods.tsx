import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { addMonths, DOC_CLASSES, periodLabel, staleOpenYears } from '@buddy/core';
import { api, type FiscalYear, type YearUsage } from '../../api';
import { useCan, useSession } from '../../session';
import { DocLink } from '../../components/DocLink';
import { OpenYearsWarning } from '../../components/OpenYearsWarning';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, Modal, PageHead, Pill, toast, toastError } from '../../ui';

/** รอบบัญชี (บทที่ 6 S-SET-01) + ล็อกงวด / ปิดงวด (บทที่ 18 S-ME-02 · HANDOFF 232: แยกล็อกกับปิดงวด — เจ้าของ 02/12/2569) */
export function PeriodsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { me } = useSession();
  const ys = me?.company?.year_system ?? 'B';
  const years = useQuery({ queryKey: ['periods'], queryFn: () => api.get<FiscalYear[]>('/api/v1/gl/periods') });
  const can = useCan('SET.PRD');
  const canLock = useCan('OT.LOCK');
  const [pick, setPick] = useState<{ p: Period; y: FiscalYear; label: string } | null>(null);
  const [del, setDel] = useState<FiscalYear | null>(null);
  const [docs, setDocs] = useState<FiscalYear | null>(null);
  const [newYear, setNewYear] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // ปีที่มีรายการใด ๆ (ใบสำคัญ เอกสาร ภาษี …) แสดงเสมอ — ซ่อนเฉพาะปีปิดที่ว่างจริง (HANDOFF 221)
  const list = (years.data ?? []).filter((y) => showAll || journalsOf(y) > 0 || (y.usage?.length ?? 0) > 0 || y.status === 'O');
  const refresh = () => qc.invalidateQueries({ queryKey: ['periods'] });
  const last = years.data?.at(-1);
  // HANDOFF 221: ลบปีบัญชีที่ไม่มีรายการ — แล้วรีเฟรชหน้านี้และปีที่เลือกได้ที่แถบบน (me.fiscal_years) ไม่ต้อง F5
  const remove = (y: FiscalYear) => api.del<{ code: string }>(`/api/v1/gl/periods/years/${y.id}`)
    .then(() => { toast(`ลบปีบัญชี ${y.code} แล้ว`); qc.invalidateQueries({ queryKey: ['periods'] }); qc.invalidateQueries({ queryKey: ['me'] }); }).catch(toastError);
  const stale = staleOpenYears(years.data);
  return (
    <div className="page" data-tone="setup">
      <PageHead eyebrow="เริ่มระบบ › รอบบัญชี" title="รอบบัญชี ล็อกงวด และปิดงวด" lead="คลิกช่องเดือนเพื่อเลือก: 🔐 ล็อกงวด = ห้ามบันทึก/แก้เอกสารในงวดชั่วคราว ปลดล็อกได้ · 🔒 ปิดงวด = ตรวจแล้วปิด เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล · ยอดยกไปงวดถัดไปเอง (Message# 1021)"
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
              // ปีที่ประมวลผลสิ้นปีแล้ว: งวดที่ล็อก/ปิดอยู่เปลี่ยนไม่ได้ (ต้องเปิดปีกลับก่อน)
              const frozen = y.status === 'C' && p.is_locked;
              const label = `งวดที่ ${p.period_no} ${periodLabel(p.start_date, ys)}`;
              const state = frozen ? '🔒 ปิดปีแล้ว' : p.is_closed ? '🔒 ปิดงวดแล้ว' : p.is_locked ? '🔐 ล็อก' : 'เปิด';
              return (
                <button key={p.id} className={cx('period-cell', p.is_locked && 'locked', p.is_closed && 'closed', frozen && 'frozen')} aria-disabled={frozen || undefined} data-state={p.is_closed ? 'closed' : p.is_locked ? 'locked' : 'open'}
                  onClick={() => (frozen ? toast(`ปี ${y.code} ประมวลผลสิ้นปีแล้ว — เปลี่ยนสถานะงวดไม่ได้ ถ้าต้องแก้ไขให้เปิดปีกลับที่ อื่น ๆ › ประมวลผลสิ้นปี ก่อน`, 'bad') : setPick({ p, y, label }))}
                  title={frozen ? 'ปีนี้ประมวลผลสิ้นปีแล้ว — เปิดปีกลับก่อนจึงเปลี่ยนสถานะงวดได้' : p.is_closed ? `ปิดงวดโดย ${p.closed_by_name ?? ''} — คลิกเพื่อดู/เปิดงวดที่ปิดแล้ว` : p.is_locked ? `ล็อกโดย ${p.locked_by_name ?? ''} — คลิกเพื่อปลดล็อกหรือปิดงวด` : 'คลิกเพื่อล็อกหรือปิดงวดถึงงวดนี้'}>
                  <b>{p.period_no}</b><span>{periodLabel(p.start_date, ys)}</span><span className="small">{state}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {pick && <PeriodAction pick={pick} can={canLock} onClose={() => setPick(null)} onDone={() => { setPick(null); refresh(); }} />}
      {del && <Confirm danger title="ลบปีบัญชี" okText="ลบปีบัญชีนี้" text={`ลบปีบัญชี ${del.code} และงวดทั้ง 12 งวด? ปีนี้ไม่มีรายการ — ลบแล้วจะไม่แสดงในหน้านี้และในรายการเลือกปีที่ทำงาน (เพิ่มกลับได้ด้วย "+ เพิ่มปีบัญชี")`}
        onClose={() => setDel(null)} onOk={() => { remove(del); setDel(null); }} />}
      {docs && <YearDocs y={docs} onClose={() => setDocs(null)} />}
      {newYear && <NewYear suggested={last ? addMonths(last.start_date, 12) : (me?.work_date ?? '').slice(0, 4) + '-01-01'} onClose={() => setNewYear(false)} onDone={() => { setNewYear(false); qc.invalidateQueries({ queryKey: ['periods'] }); }} />}
    </div>
  );
}

/** จำนวนใบสำคัญของปี (ตามวันที่ หรือผูกงวดของปี) */
type Period = FiscalYear['periods'][number];
type CloseCheck = { period: string; from: string | null; to: string; periods: number; can_close: boolean; already_closed: boolean; checks: Array<{ key: string; label: string; ok: boolean; block: boolean; detail: string }> };

/** HANDOFF 232: คลิกช่องเดือน → เลือกทำ ล็อก / ปลดล็อก / ปิดงวด (ตรวจก่อน) / เปิดงวดที่ปิดแล้ว (ใส่เหตุผล) — ปุ่มแสดงตามสิทธิ์เมนูปิดงวด (แก้ไข · รับรอง · ยกเลิก) */
function PeriodAction({ pick, can, onClose, onDone }: { pick: { p: Period; y: FiscalYear; label: string }; can: (a: 'edit' | 'approve' | 'cancel') => boolean; onClose: () => void; onDone: () => void }) {
  const { p, label } = pick;
  const [mode, setMode] = useState<'menu' | 'close' | 'reopen'>('menu');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const check = useQuery({ queryKey: ['period-close-check', p.id], queryFn: () => api.get<CloseCheck>(`/api/v1/gl/periods/${p.id}/close-check`), enabled: mode === 'close' });
  const run = (f: () => Promise<{ changed: number }>, ok: (n: number) => string) => { setBusy(true); f().then((r) => { toast(ok(r.changed)); onDone(); }).catch(toastError).finally(() => setBusy(false)); };
  const lock = (locked: boolean) => run(() => api.post<{ changed: number }>(`/api/v1/gl/periods/${p.id}/lock`, { locked }), (n) => `${locked ? 'ล็อก' : 'ปลดล็อก'}งวดแล้ว ${n} งวด`);
  const close = () => run(() => api.post<{ changed: number }>(`/api/v1/gl/periods/${p.id}/close`, {}), (n) => `ปิดงวดแล้ว ${n} งวด`);
  const reopen = () => run(() => api.post<{ changed: number }>(`/api/v1/gl/periods/${p.id}/reopen`, { reason }), (n) => `เปิดงวดที่ปิดแล้ว ${n} งวด — สถานะกลับเป็นล็อก (ปลดล็อกได้ถ้าต้องแก้ไข)`);
  const state = p.is_closed ? 'ปิดงวดแล้ว' : p.is_locked ? 'ล็อกอยู่' : 'เปิดอยู่';
  if (mode === 'close') {
    const c = check.data;
    return (
      <Modal title={`ปิดงวดถึง${label}`} size="form" onClose={onClose}
        footer={<><button onClick={() => setMode('menu')}>กลับ</button><button className="primary" disabled={busy || !c?.can_close} onClick={close}>🔒 ปิดงวด</button></>}>
        <ErrorBox error={check.error} />
        {!c ? <p className="muted">กำลังตรวจ…</p> : <>
          <p>ปิดงวด {c.periods} งวด{c.from && <> (<DateText v={c.from} /> – <DateText v={c.to} />)</>} — งวดก่อนหน้าที่ยังไม่ปิดจะปิดด้วย หลังปิดแล้วบันทึกหรือแก้เอกสารในงวดเหล่านี้ไม่ได้ จนกว่าผู้มีสิทธิ์จะเปิดงวดที่ปิดแล้ว (ต้องใส่เหตุผล)</p>
          <ul className="checklist">
            {c.checks.map((k) => <li key={k.key} data-ok={k.ok}>{k.ok ? '✓' : k.block ? '✗' : '⚠'} {k.label}{k.detail && <span className="muted"> — {k.detail}</span>}</li>)}
          </ul>
          {!c.can_close ? <p className="notebox">มีข้อที่ต้องผ่านก่อน (✗) — แก้ให้ผ่านแล้วกลับมาปิดงวดอีกครั้ง</p>
            : c.checks.some((k) => !k.ok) && <p className="hint">ข้อ ⚠ เป็นคำเตือน — ปิดงวดได้ แต่ควรตรวจก่อน (ระบบบันทึกคำเตือนไว้ในประวัติการปิดงวด)</p>}
        </>}
      </Modal>
    );
  }
  if (mode === 'reopen')
    return (
      <Modal title={`เปิดงวดที่ปิดแล้ว — ${label}`} size="confirm" onClose={onClose}
        footer={<><button onClick={() => setMode('menu')}>กลับ</button><button className="danger" disabled={busy || reason.trim().length < 3} onClick={reopen}>เปิดงวดที่ปิดแล้ว</button></>}>
        <p>เปิด{label}และงวดหลังจากนั้นที่ปิดอยู่ — สถานะจะกลับเป็น 🔐 ล็อก (ยังแก้ไม่ได้จนกว่าจะปลดล็อก) · ระบบบันทึกผู้เปิดและเหตุผลไว้ในประวัติ</p>
        <Field label="เหตุผลที่เปิดงวด" req hint="เช่น พบเอกสารลงผิดงวด ต้องแก้ไข"><input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="เช่น พบใบกำกับลงผิดเดือน ต้องแก้ไข" /></Field>
      </Modal>
    );
  const none = !p.is_closed && !can('edit') && !can('approve');
  return (
    <Modal title={label} size="confirm" onClose={onClose} footer={<button onClick={onClose}>ปิดหน้าต่าง</button>}>
      <p>สถานะตอนนี้: <b>{state}</b>{p.is_closed && p.closed_by_name && <span className="muted"> (ปิดโดย {p.closed_by_name}{p.closed_at && <> · <DateText v={p.closed_at.slice(0, 10)} /></>})</span>}{!p.is_closed && p.is_locked && p.locked_by_name && <span className="muted"> (ล็อกโดย {p.locked_by_name})</span>}</p>
      <div className="stack-actions">
        {!p.is_locked && can('edit') && <button disabled={busy} onClick={() => lock(true)}>🔐 ล็อกงวดถึงงวดนี้<span className="small muted"> — ห้ามบันทึก/แก้ชั่วคราว (รวมงวดก่อนหน้า)</span></button>}
        {p.is_locked && !p.is_closed && can('edit') && <button disabled={busy} onClick={() => lock(false)}>🔓 ปลดล็อก<span className="small muted"> — งวดนี้และงวดหลังจากนั้นที่ล็อกอยู่</span></button>}
        {!p.is_closed && can('approve') && <button className="primary" disabled={busy} onClick={() => setMode('close')}>🔒 ปิดงวดถึงงวดนี้…<span className="small"> — ตรวจก่อนปิด แก้ไม่ได้จนกว่าจะเปิดงวดที่ปิดแล้ว</span></button>}
        {p.is_closed && can('cancel') && <button className="danger" disabled={busy} onClick={() => setMode('reopen')}>เปิดงวดที่ปิดแล้ว…<span className="small"> — ต้องใส่เหตุผล</span></button>}
      </div>
      {(none || (p.is_closed && !can('cancel'))) && <p className="hint">ท่านไม่มีสิทธิ์เปลี่ยนสถานะงวดนี้ — ติดต่อผู้ดูแลระบบ (สิทธิ์เมนู อื่น ๆ › ปิดงวด / ล็อกงวด)</p>}
    </Modal>
  );
}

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
