import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fmt, formatDate, todayIso, type YearSystem } from '@buddy/core';
import { api } from '../api';
import { useCan } from '../session';
import { Confirm, DateInput, DateText, ErrorBox, Field, Modal, Pill, toast, useHotkeys, useYearSystem } from '../ui';
import { DocLink } from './DocLink';

/** จด/ไม่จด VAT ณ วันที่ (GET /api/v1/company/vat-at) */
export interface VatAt { date: string; registered: boolean; reason: 'NO_HISTORY' | 'REGISTERED' | 'BEFORE_REGISTRATION' | 'CANCELLED' | 'NOT_REGISTERED'; since: string | null; next_registered_from: string | null; pp20_no: string | null }
interface VatRow { id: string; effective_from: string; effective_to: string | null; registered: boolean; pp20_no: string | null; remark: string | null; in_effect: boolean; future: boolean }
interface OffDoc { id: string; doc_no: string; doc_date: string; doc_class: string; module: string; party_name: string | null; vat_amount: string }
type Resp = { today: string; now: VatAt; rows: VatRow[]; check: { count: number; docs: OffDoc[] } };

const isIso = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** หน้าจอเอกสารซื้อ/ขาย: จด VAT ณ วันที่เอกสารหรือไม่ (เปลี่ยนวันที่ = ถามใหม่) */
export function useVatAt(date: string | null | undefined) {
  return useQuery({ queryKey: ['vat-at', date], enabled: isIso(date), staleTime: 60_000, placeholderData: (p) => p, queryFn: () => api.get<VatAt>('/api/v1/company/vat-at', { date: date! }) });
}

/**
 * ข้อความสั้นใต้ประเภทราคาเมื่อวันที่เอกสารไม่จด VAT (HANDOFF 209 · เจ้าของ 29/11/2569)
 * ซื้อ = VAT รวมเป็นค่าใช้จ่าย · ขาย = ไม่มี VAT
 */
export function vatOffNote(v: VatAt | undefined, module: 'AR' | 'AP', ys: YearSystem): string | null {
  if (!v || v.registered) return null;
  const tail = module === 'AP' ? 'ไม่มีภาษีซื้อ VAT รวมเป็นค่าใช้จ่าย (ใส่ราคารวม VAT)' : 'ไม่มี VAT';
  if (v.reason === 'BEFORE_REGISTRATION' && v.next_registered_from) return `วันที่เอกสารอยู่ก่อนวันจดทะเบียน VAT (${formatDate(v.next_registered_from, ys)}) — ${tail}`;
  if (v.reason === 'CANCELLED' && v.since) return `บริษัทยกเลิกจดทะเบียน VAT ตั้งแต่ ${formatDate(v.since, ys)} — ${tail}`;
  if (v.next_registered_from) return `วันที่เอกสารอยู่ก่อนวันจดทะเบียน VAT (${formatDate(v.next_registered_from, ys)}) — ${tail}`;
  return `บริษัทไม่ได้จดทะเบียน VAT — ${tail}`;
}

/**
 * ประวัติการจดทะเบียน VAT (HANDOFF 209 · เจ้าของ 29/11/2569 "เพื่อตรวจสอบการออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้น
 * ก่อนหน้าจะไม่มีแสดง VAT ให้เห็นในหน้าจอเอกสารชื้อ ขาย") — รายละเอียดกิจการ › ภาษีและทะเบียน
 */
export function VatHistory() {
  const qc = useQueryClient();
  const can = useCan('SET.CO');
  const ys = useYearSystem();
  const q = useQuery({ queryKey: ['vat-history'], queryFn: () => api.get<Resp>('/api/v1/company/vat-history') });
  const [edit, setEdit] = useState<VatRow | 'new' | null>(null);
  const [showDocs, setShowDocs] = useState(false);
  const done = () => {
    setEdit(null);
    qc.invalidateQueries({ queryKey: ['vat-history'] }); qc.invalidateQueries({ queryKey: ['vat-at'] }); qc.invalidateQueries({ queryKey: ['trade-defaults'] }); qc.invalidateQueries({ queryKey: ['company'] });
  };
  const now = q.data?.now;
  const chk = q.data?.check;
  return (
    <section className="card vat-hist" aria-label="ประวัติการจดทะเบียน VAT">
      <div className="row"><h3 style={{ margin: 0 }}>ประวัติการจดทะเบียน VAT</h3>
        <button type="button" className="primary" disabled={!can('edit')} onClick={() => setEdit('new')}>+ เพิ่มรายการ</button></div>
      <p className="hint">เอกสารซื้อ/ขายมี VAT เฉพาะวันที่ที่บริษัทจดทะเบียนอยู่ — ก่อนวันจดทะเบียน หรือหลังยกเลิกจด เอกสารขายไม่มี VAT และเอกสารซื้อรวม VAT เป็นค่าใช้จ่าย · เอกสารที่บันทึกแล้วไม่ถูกแก้อัตโนมัติ</p>
      {now && <p className={now.registered ? 'notebox ok' : 'notebox'}>วันนี้: {now.registered ? <><b>จดทะเบียน VAT</b>{now.since && <> (ตั้งแต่ <DateText v={now.since} />)</>}{now.pp20_no && <> · ภ.พ.20 <span data-no-i18n>{now.pp20_no}</span></>}</> : <b>ไม่ได้จดทะเบียน VAT</b>}
        {now.reason === 'NO_HISTORY' && <> — ยังไม่มีประวัติ ใช้ค่านี้กับเอกสารทุกวันที่</>}</p>}
      <ErrorBox error={q.error} />
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th style={{ width: 120 }}>มีผลตั้งแต่</th><th style={{ width: 120 }}>ถึง</th><th>สถานะ VAT</th><th style={{ width: 140 }}>เลขที่ ภ.พ.20</th><th style={{ width: 180 }}>หมายเหตุ</th><th style={{ width: 90 }}>ใช้</th></tr></thead>
          <tbody>
            {q.data?.rows.map((r) => (
              <tr key={r.id} className="row-open" onClick={() => can('edit') && setEdit(r)}>
                <td><DateText v={r.effective_from} /></td><td>{r.effective_to ? <DateText v={r.effective_to} /> : r.future ? '' : <span className="muted">ปัจจุบัน</span>}</td>
                <td>{r.registered ? 'จดทะเบียน VAT' : 'ไม่จด / ยกเลิกจดทะเบียน'}</td>
                <td className="mono" data-no-i18n>{r.pp20_no}</td>
                <td className="small" data-no-i18n>{r.remark}</td>
                <td>{r.in_effect ? <Pill tone="m">ใช้อยู่</Pill> : r.future ? <Pill tone="d">ล่วงหน้า</Pill> : <Pill tone="x">เดิม</Pill>}</td>
              </tr>
            ))}
            {q.data && !q.data.rows.length && <tr><td colSpan={6} className="empty">ยังไม่มีประวัติ — กด "+ เพิ่มรายการ" ใส่วันที่จดทะเบียน VAT (ภ.พ.20) · เอกสารก่อนวันนั้นจะไม่มี VAT</td></tr>}
          </tbody>
        </table>
      </div>
      {chk && (chk.count === 0
        ? <p className="hint">ตรวจแล้ว: ไม่มีเอกสารซื้อ/ขายที่มี VAT ลงวันที่ในช่วงที่ไม่ได้จดทะเบียน</p>
        : <div className="notebox warn">
            <b>{`มีเอกสาร ${chk.count} ใบที่มี VAT แต่ลงวันที่ในช่วงที่ไม่ได้จดทะเบียน VAT`}</b> — ตรวจและแก้ไขเอง (ระบบไม่แก้เอกสารเดิมให้) <button type="button" className="link" onClick={() => setShowDocs((x) => !x)}>{showDocs ? 'ซ่อนรายการ' : 'ดูรายการ'}</button>
            {showDocs && <div className="table-wrap"><table className="grid">
              <thead><tr><th style={{ width: 110 }}>วันที่</th><th style={{ width: 140 }}>เลขที่</th><th style={{ width: 70 }}>ระบบ</th><th>ชื่อ</th><th className="num" style={{ width: 110 }}>VAT</th></tr></thead>
              <tbody>{chk.docs.map((x) => <tr key={x.id}><td><DateText v={x.doc_date} /></td><td><DocLink id={x.id} no={x.doc_no} cls={x.doc_class} /></td><td>{x.module === 'AR' ? 'ขาย' : 'ซื้อ'}</td><td data-no-i18n>{x.party_name}</td><td className="num">{fmt(x.vat_amount)}</td></tr>)}</tbody>
            </table>{chk.count > chk.docs.length && <p className="hint">{`แสดง ${chk.docs.length} ใบแรกจาก ${chk.count} ใบ`}</p>}</div>}
          </div>)}
      {edit && <VatDialog row={edit === 'new' ? null : edit} first={!q.data?.rows.length} canDelete={can('edit') && (q.data?.rows.length ?? 0) > 1} ys={ys} onClose={() => setEdit(null)} onDone={done} />}
    </section>
  );
}

function VatDialog({ row, first, canDelete, ys, onClose, onDone }: { row: VatRow | null; first: boolean; canDelete: boolean; ys: YearSystem; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState(() => row ? { effective_from: row.effective_from, registered: row.registered, pp20_no: row.pp20_no ?? '', remark: row.remark ?? '' } : { effective_from: todayIso(), registered: true, pp20_no: '', remark: '' });
  const [err, setErr] = useState<unknown>(null);
  const [askDel, setAskDel] = useState(false);
  const save = async () => {
    setErr(null);
    try {
      if (row) await api.put(`/api/v1/company/vat-history/${row.id}`, f); else await api.post('/api/v1/company/vat-history', f);
      toast(row ? 'แก้ไขประวัติการจดทะเบียน VAT แล้ว' : 'เพิ่มประวัติการจดทะเบียน VAT แล้ว — เอกสารตั้งแต่วันที่มีผลใช้สถานะนี้');
      onDone();
    } catch (e) { setErr(e); }
  };
  const del = () => api.del(`/api/v1/company/vat-history/${row!.id}`).then(() => { toast('ลบรายการแล้ว'); onDone(); }).catch((e) => { setAskDel(false); setErr(e); });
  useHotkeys({ F9: save, 'Ctrl+S': save }, [f]);
  return (
    <Modal title={row ? 'แก้ไขประวัติการจดทะเบียน VAT' : 'เพิ่มประวัติการจดทะเบียน VAT'} onClose={onClose}
      footer={<>{row && canDelete && <button className="danger" onClick={() => setAskDel(true)}>ลบ</button>}<button onClick={onClose}>ยกเลิก</button><button className="primary" onClick={save}>บันทึก <kbd>F9</kbd></button></>}>
      <ErrorBox error={err} />
      <div className="form-grid">
        <Field label="มีผลตั้งแต่วันที่" req hint={f.registered ? 'วันที่จดทะเบียนตาม ภ.พ.20 — เอกสารก่อนวันนี้ไม่มี VAT' : 'วันที่ยกเลิกจด — เอกสารตั้งแต่วันนี้ไม่มี VAT (จนถึงรายการจดทะเบียนถัดไป)'}>
          <DateInput value={f.effective_from} onChange={(d) => setF({ ...f, effective_from: d })} autoFocus /></Field>
        <Field label="สถานะ" req><select value={f.registered ? '1' : '0'} onChange={(e) => setF({ ...f, registered: e.target.value === '1' })}><option value="1">จดทะเบียน VAT</option><option value="0">ไม่จด / ยกเลิกจดทะเบียน</option></select></Field>
        <Field label="เลขที่ ภ.พ.20" hint="เลขที่ใบทะเบียนภาษีมูลค่าเพิ่ม (ไม่บังคับ)"><input value={f.pp20_no} maxLength={30} disabled={!f.registered} onChange={(e) => setF({ ...f, pp20_no: e.target.value })} /></Field>
        <Field label="หมายเหตุ" wide><input value={f.remark} maxLength={200} onChange={(e) => setF({ ...f, remark: e.target.value })} /></Field>
      </div>
      {first && f.registered && <p className="notebox">{`รายการแรก: เอกสารซื้อ/ขายที่ลงวันที่ก่อน ${formatDate(f.effective_from, ys)} จะไม่มี VAT (ตรวจรายการเอกสารเดิมได้ที่หน้านี้หลังบันทึก)`}</p>}
      {askDel && <Confirm title="ลบประวัติการจดทะเบียน VAT" danger text={`ลบรายการที่มีผลตั้งแต่ ${formatDate(f.effective_from, ys)}? เอกสารช่วงนั้นจะใช้สถานะของรายการก่อนหน้าแทน`} onClose={() => setAskDel(false)} onOk={del} />}
    </Modal>
  );
}
