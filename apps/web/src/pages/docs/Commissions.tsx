import { Fragment, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { COMMISSION_BASIS, COMMISSION_MEASURE, COMMISSION_TIER_MODE, COMMISSION_TIER_UNIT, d, fmt, SALESPERSON_KIND, todayIso, type CommissionBasis, type CommissionMeasure, type CommissionTierMode, type CommissionTierUnit } from '@buddy/core';
import { api } from '../../api';
import { useCan, useSession } from '../../session';
import { AccountCell } from '../../components/AccountCell';
import { DocLink } from '../../components/DocLink';
import { LkSelect, SearchPick, useLookups } from '../../components/LkSelect';
import { MasterBar, useRowSelect } from '../../components/MasterBar';
import { ReasonInput } from '../../components/ReasonInput';
import { Confirm, cx, DateInput, DateText, ErrorBox, Field, KeyHints, Money, MoneyInput, navKey, PageHead, Pill, Tabs, toast, toastError, useHotkeys } from '../../ui';
import { RecNav } from '../payroll/common';
import { MasterModal } from '../parties/Parties';

/**
 * ค่าคอมมิชชั่นพนักงานขาย (HANDOFF 230): แบบค่าคอมฯ · คำนวณรายงวด (ดูก่อน) → บันทึก = ลงบัญชีตั้งค้างจ่าย · ค้างจ่าย
 * ระบบไม่บันทึกเอง — ผู้ใช้ตรวจยอดและตัวอย่างการลงบัญชีแล้วกดบันทึก (F9)
 */
type Ref = { id: string; code: string; name?: string | null } | null;
interface Tier { from_value: string; rate: string }
interface Override { kind: 'item' | 'cat' | 'customer' | 'cusitem'; customer: Ref; item: Ref; item_category_code: string; rate: string; remark: string }
interface SchemeRow { id: string; code: string; name: string; basis: CommissionBasis; measure: CommissionMeasure; rate: string; tier_mode: CommissionTierMode; tier_unit: CommissionTierUnit; remark: string | null; status: string;
  tiers: Array<{ line_no: number; from_value: string; rate: string }>; salesperson_count: number;
  overrides: Array<{ line_no: number; customer_id: string | null; item_id: string | null; item_category_code: string | null; rate: string; remark: string | null; customer_code: string | null; customer_name: string | null; item_code: string | null; item_name: string | null }> }
const num = (v: string | null | undefined) => (v == null || v === '' ? '' : d(v).toString());
const rateText = (s: Pick<SchemeRow, 'measure' | 'rate'>) => (s.measure === 'Q' ? `${fmt(s.rate)} บาท/หน่วย` : `${num(s.rate)}%`);
const statusPill = (s: string) => (s === 'A' ? <Pill tone="n">ใช้งาน</Pill> : <Pill tone="x">เลิกใช้</Pill>);

/* ================================================================ แบบค่าคอมมิชชั่น */
export function CommissionSchemesPage() {
  const qc = useQueryClient();
  const can = useCan('SA.COMS');
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  const list = useQuery({ queryKey: ['commission-schemes'], queryFn: () => api.get<SchemeRow[]>('/api/v1/commission/schemes') });
  const rs = useRowSelect(list.data);
  const reload = () => qc.invalidateQueries({ queryKey: ['commission-schemes'] });
  return (
    <div className="page" data-tone="sales">
      <PageHead eyebrow="ขาย › แบบค่าคอมมิชชั่น" title="แบบค่าคอมมิชชั่น"
        lead="กำหนดวิธีคิดค่าคอมฯ: % ของยอดขาย/กำไรขั้นต้น หรือบาทต่อหน่วย · คิดเมื่อออกบิลหรือเมื่อเก็บเงินได้ · ขั้นบันไดตามยอดหรือ % ของเป้า · อัตราพิเศษตามสินค้า หมวดสินค้า ลูกค้า — แล้วเลือกแบบให้พนักงานขายที่ รายละเอียดพนักงานขาย" />
      <ErrorBox error={list.error} />
      <MasterBar rs={rs} word="แบบค่าคอมฯ" label={(r) => `${r.code} ${r.name}`} onAdd={() => setEdit('new')} onEdit={(r) => setEdit(r.id)} canAdd={can('add')} onDelete={(r) => api.del(`/api/v1/commission/schemes/${r.id}`).then(reload)} canDelete={can('delete')} />
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th style={{ width: 110 }}>รหัส</th><th>ชื่อแบบ</th><th className="hide-sm" style={{ width: 150 }}>คิดเมื่อ</th><th className="hide-sm" style={{ width: 170 }}>ฐาน</th><th className="r" style={{ width: 110 }}>อัตรา</th><th className="hide-sm">ขั้นบันได</th><th className="r hide-sm" style={{ width: 90 }}>อัตราพิเศษ</th><th className="r hide-sm" style={{ width: 90 }}>พนักงานขาย</th><th style={{ width: 80 }}>สถานะ</th></tr></thead>
          <tbody>
            {list.data?.map((r, i) => (
              <tr key={r.id} className={cx('row-open', rs.cls(i))} onMouseEnter={rs.hover(i)} tabIndex={0} onClick={() => setEdit(r.id)} onKeyDown={(e) => e.key === 'Enter' && setEdit(r.id)}>
                <td className="mono">{r.code}</td><td>{r.name}</td><td className="hide-sm">{COMMISSION_BASIS[r.basis]}</td><td className="hide-sm">{COMMISSION_MEASURE[r.measure]}</td><td className="r">{rateText(r)}</td>
                <td className="small hide-sm">{r.tier_mode === 'N' ? '—' : `${COMMISSION_TIER_MODE[r.tier_mode]}: ${r.tiers.map((t) => `${r.tier_unit === 'T' ? `${num(t.from_value)}% ของเป้า` : fmt(t.from_value)} → ${num(t.rate)}%`).join(' · ')}`}</td>
                <td className="r hide-sm">{r.overrides.length || ''}</td><td className="r hide-sm">{r.salesperson_count || ''}</td><td>{statusPill(r.status)}</td>
              </tr>
            ))}
            {list.data && !list.data.length && <tr><td colSpan={9} className="empty">ยังไม่มีแบบค่าคอมฯ — กด Ins เพื่อเพิ่ม (พนักงานขายที่ไม่ได้เลือกแบบ ใช้อัตรา % ของยอดขายเมื่อเก็บเงินได้แล้ว)</td></tr>}
          </tbody>
        </table>
      </div>
      <KeyHints keys={[['Ins', 'เพิ่มแบบ'], ['คลิก/Enter', 'แก้ไข'], ['F9', 'บันทึก'], ['Esc', 'ปิด']]} />
      {edit && <SchemeForm id={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

const OV_KIND: Record<Override['kind'], string> = { item: 'สินค้า', cat: 'หมวดสินค้า', customer: 'ลูกค้า', cusitem: 'ลูกค้า + สินค้า' };
function SchemeForm({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: () => void }) {
  const lk = useLookups('22');
  const cur = useQuery({ enabled: !!id, queryKey: ['commission-scheme', id], queryFn: () => api.get<SchemeRow & { salespersons: Array<{ code: string; name: string }> }>(`/api/v1/commission/schemes/${id}`), staleTime: 0 });
  type F = { code: string; name: string; basis: CommissionBasis; measure: CommissionMeasure; rate: string; tier_mode: CommissionTierMode; tier_unit: CommissionTierUnit; remark: string; status: string; tiers: Tier[]; overrides: Override[] };
  const [f, setF] = useState<F | null>(id ? null : { code: '', name: '', basis: 'C', measure: 'S', rate: '', tier_mode: 'N', tier_unit: 'A', remark: '', status: 'A', tiers: [], overrides: [] });
  const [tab, setTab] = useState('main');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (id && cur.data && !f) {
    const c = cur.data;
    setF({ code: c.code, name: c.name, basis: c.basis, measure: c.measure, rate: num(c.rate), tier_mode: c.tier_mode, tier_unit: c.tier_unit, remark: c.remark ?? '', status: c.status,
      tiers: c.tiers.map((t) => ({ from_value: num(t.from_value), rate: num(t.rate) })),
      overrides: c.overrides.map((o) => ({ kind: o.customer_id && o.item_id ? 'cusitem' : o.item_id ? 'item' : o.item_category_code ? 'cat' : 'customer', customer: o.customer_id ? { id: o.customer_id, code: o.customer_code ?? '', name: o.customer_name } : null,
        item: o.item_id ? { id: o.item_id, code: o.item_code ?? '', name: o.item_name } : null, item_category_code: o.item_category_code ?? '', rate: num(o.rate), remark: o.remark ?? '' })) });
  }
  const set = (p: Partial<F>) => setF((x) => ({ ...x!, ...p }));
  const pct = f?.measure !== 'Q';
  const save = async () => {
    if (!f || busy) return;
    setErr(null); setBusy(true);
    const body = { ...f, rate: f.rate || '0', remark: f.remark || null, tiers: f.tier_mode === 'N' ? [] : f.tiers.filter((t) => t.from_value || t.rate),
      overrides: f.overrides.map((o) => ({ customer_id: o.kind === 'customer' || o.kind === 'cusitem' ? o.customer?.id ?? null : null, item_id: o.kind === 'item' || o.kind === 'cusitem' ? o.item?.id ?? null : null,
        item_category_code: o.kind === 'cat' ? o.item_category_code || null : null, rate: o.rate || '0', remark: o.remark || null })) };
    try {
      if (id) await api.put(`/api/v1/commission/schemes/${id}`, body); else await api.post('/api/v1/commission/schemes', body);
      toast(`บันทึกแบบค่าคอมฯ ${f.code} แล้ว`);
      onSaved();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const remove = () => api.del(`/api/v1/commission/schemes/${id}`).then(() => { toast('ลบแบบค่าคอมฯ แล้ว'); onSaved(); });
  const setTier = (i: number, p: Partial<Tier>) => set({ tiers: f!.tiers.map((t, k) => (k === i ? { ...t, ...p } : t)) });
  const setOv = (i: number, p: Partial<Override>) => set({ overrides: f!.overrides.map((t, k) => (k === i ? { ...t, ...p } : t)) });
  return (
    <MasterModal title={id ? `แก้ไขแบบค่าคอมฯ ${f?.code ?? ''}` : 'เพิ่มแบบค่าคอมมิชชั่น'} menu="SA.COMS" isNew={!id} busy={busy} ready={!!f} err={err ?? cur.error} onClose={onClose} onSave={save} onDelete={remove}
      delText={`ลบแบบค่าคอมฯ ${f?.code ?? ''}? ลบได้เมื่อไม่มีพนักงานขายใช้แบบนี้ — รอบค่าคอมฯ ที่บันทึกแล้วเก็บแบบ ณ วันคำนวณไว้`}>
      {f && <>
        <div className="form-grid party-head">
          <Field label="รหัสแบบ" req><input autoFocus className="mono" value={f.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
          <Field label="ชื่อแบบ" req><input value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="สถานะ"><select value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="A">ใช้งาน</option><option value="I">เลิกใช้</option></select></Field>
        </div>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'main', label: 'วิธีคิด' }, { key: 'tier', label: 'ขั้นบันได', badge: f.tier_mode === 'N' ? undefined : f.tiers.length }, { key: 'ov', label: 'อัตราพิเศษ', badge: f.overrides.length || undefined }]} />
        {tab === 'main' && <div className="form-grid party-grid">
          <Field label="คิดเมื่อ" hint={f.basis === 'C' ? 'นับตามวันที่รับชำระ สัดส่วนยอดรับชำระ ÷ ยอดบิล · ขายสด = วันที่บิล · ลดหนี้ = เมื่อตัดในใบเสร็จ' : 'นับตามวันที่เอกสาร · ลดหนี้หักคืนในงวดที่ออกใบลดหนี้'}>
            <select value={f.basis} onChange={(e) => set({ basis: e.target.value as CommissionBasis })}>{(['C', 'I'] as const).map((k) => <option key={k} value={k}>{COMMISSION_BASIS[k]}</option>)}</select></Field>
          <Field label="ฐาน" hint={f.measure === 'G' ? 'ยอดขายก่อน VAT − ต้นทุนที่ตัดสต๊อก' : f.measure === 'Q' ? 'จำนวนตามหน่วยในเอกสาร' : 'ยอดขายก่อน VAT หลังส่วนลด'}>
            <select value={f.measure} onChange={(e) => set({ measure: e.target.value as CommissionMeasure, ...(e.target.value === 'Q' ? { tier_mode: 'N' as const } : {}) })}>{(['S', 'G', 'Q'] as const).map((k) => <option key={k} value={k}>{COMMISSION_MEASURE[k]}</option>)}</select></Field>
          <Field label={pct ? 'อัตราพื้นฐาน (%)' : 'อัตรา (บาทต่อหน่วย)'} hint={f.tier_mode === 'N' ? undefined : 'ใช้เมื่อยอดยังไม่ถึงขั้นแรก'}><MoneyInput value={f.rate} onChange={(v) => set({ rate: v })} /></Field>
          <Field label="หมายเหตุ" wide><input value={f.remark} maxLength={200} onChange={(e) => set({ remark: e.target.value })} /></Field>
          {id && !!cur.data?.salespersons.length && <p className="hint">ใช้กับพนักงานขาย: {cur.data.salespersons.map((s) => `${s.code} ${s.name}`).join(', ')}</p>}
        </div>}
        {tab === 'tier' && <div>
          <div className="form-grid">
            <Field label="ขั้นบันได"><select value={f.tier_mode} disabled={!pct} onChange={(e) => set({ tier_mode: e.target.value as CommissionTierMode, tiers: f.tiers.length || e.target.value === 'N' ? f.tiers : [{ from_value: '', rate: '' }] })}>
              {(['N', 'W', 'M'] as const).map((k) => <option key={k} value={k}>{COMMISSION_TIER_MODE[k]}</option>)}</select></Field>
            {f.tier_mode !== 'N' && <Field label="วัดจาก" hint={f.tier_unit === 'T' ? 'เป้ารายงวดที่ รายละเอียดพนักงานขาย › กำหนดเป้าการขาย' : 'ฐานรวมของงวด (รวมรายการที่มีอัตราพิเศษ)'}>
              <select value={f.tier_unit} onChange={(e) => set({ tier_unit: e.target.value as CommissionTierUnit })}>{(['A', 'T'] as const).map((k) => <option key={k} value={k}>{COMMISSION_TIER_UNIT[k]}</option>)}</select></Field>}
          </div>
          {!pct && <p className="hint">ฐานบาทต่อหน่วยไม่มีขั้นบันได</p>}
          {f.tier_mode !== 'N' && <>
            <table className="grid compact" style={{ maxWidth: 560 }}>
              <thead><tr><th style={{ width: 50 }}>ขั้น</th><th className="r">ตั้งแต่ {f.tier_unit === 'T' ? '(% ของเป้า)' : '(บาท)'}</th><th className="r">อัตรา %</th><th style={{ width: 30 }} /></tr></thead>
              <tbody>{f.tiers.map((t, i) => <tr key={i}><td className="muted">{i + 1}</td><td><MoneyInput value={t.from_value} onChange={(v) => setTier(i, { from_value: v })} aria-label={`ตั้งแต่ ขั้นที่ ${i + 1}`} /></td>
                <td><MoneyInput value={t.rate} onChange={(v) => setTier(i, { rate: v })} aria-label={`อัตรา ขั้นที่ ${i + 1}`} /></td>
                <td><button className="link" title="ลบขั้น" onClick={() => set({ tiers: f.tiers.filter((_, k) => k !== i) })}>✕</button></td></tr>)}</tbody>
            </table>
            <button onClick={() => set({ tiers: [...f.tiers, { from_value: '', rate: '' }] })}>+ เพิ่มขั้น</button>
            <p className="hint">{f.tier_mode === 'W' ? 'ตัวอย่าง: ตั้งแต่ 100,000 = 1% · 200,000 = 2% → ยอด 150,000 ได้ 1% ทั้งยอด = 1,500' : 'ตัวอย่าง: อัตราพื้นฐาน 0.5% · ตั้งแต่ 100,000 = 1% · 200,000 = 2% → ยอด 250,000 = 500 + 1,000 + 1,000 = 2,500'}</p>
          </>}
        </div>}
        {tab === 'ov' && <div>
          <table className="grid compact">
            <thead><tr><th style={{ width: 150 }}>ใช้กับ</th><th>ลูกค้า</th><th>สินค้า / หมวดสินค้า</th><th className="r" style={{ width: 120 }}>{pct ? 'อัตรา %' : 'บาท/หน่วย'}</th><th>หมายเหตุ</th><th style={{ width: 30 }} /></tr></thead>
            <tbody>{f.overrides.map((o, i) => <tr key={i}>
              <td><select value={o.kind} onChange={(e) => setOv(i, { kind: e.target.value as Override['kind'] })} aria-label="ใช้กับ">{(Object.keys(OV_KIND) as Array<Override['kind']>).map((k) => <option key={k} value={k}>{OV_KIND[k]}</option>)}</select></td>
              <td>{(o.kind === 'customer' || o.kind === 'cusitem') ? <SearchPick<{ id: string; code: string; name: string }> endpoint="/api/v1/customers" value={o.customer} label={(r: { name: string }) => r.name}
                onPick={(r: { id: string; code: string; name: string } | null) => setOv(i, { customer: r })} aria-label="ลูกค้า" /> : <span className="muted">ทุกลูกค้า</span>}</td>
              <td>{o.kind === 'cat' ? <LkSelect table="22" rows={lk.data?.['22']} value={o.item_category_code} onChange={(v) => setOv(i, { item_category_code: v ?? '' })} />
                : o.kind === 'customer' ? <span className="muted">ทุกสินค้า</span>
                  : <SearchPick endpoint="/api/v1/items" value={o.item} label={(r: { name_th: string }) => r.name_th} onPick={(r: { id: string; code: string; name_th: string } | null) => setOv(i, { item: r ? { id: r.id, code: r.code, name: r.name_th } : null })} aria-label="สินค้า" />}</td>
              <td><MoneyInput value={o.rate} onChange={(v) => setOv(i, { rate: v })} aria-label="อัตรา" /></td>
              <td><input value={o.remark} maxLength={200} onChange={(e) => setOv(i, { remark: e.target.value })} aria-label="หมายเหตุ" /></td>
              <td><button className="link" title="ลบบรรทัด" onClick={() => set({ overrides: f.overrides.filter((_, k) => k !== i) })}>✕</button></td></tr>)}
              {!f.overrides.length && <tr><td colSpan={6} className="empty">ไม่มีอัตราพิเศษ — ทุกรายการใช้อัตราพื้นฐาน/ขั้นบันได</td></tr>}</tbody>
          </table>
          <button onClick={() => set({ overrides: [...f.overrides, { kind: 'item', customer: null, item: null, item_category_code: '', rate: '', remark: '' }] })}>+ เพิ่มอัตราพิเศษ</button>
          <p className="hint">ลำดับ: ลูกค้า+สินค้า › สินค้า › หมวดสินค้า › ลูกค้า › ขั้นบันได/อัตราพื้นฐาน · รายการที่มีอัตราพิเศษยังนับรวมในยอดที่ใช้หาขั้นบันได</p>
        </div>}
      </>}
    </MasterModal>
  );
}

/* ================================================================ รอบค่าคอมฯ */
interface RunRow { id: string; doc_no: string; date_from: string; date_to: string; accrual_date: string; status: 'N' | 'C'; salesperson_count: number; total_commission: string; note: string | null; voucher_no: string | null }
interface CalcLine { source_kind: 'I' | 'S' | 'D'; header_id: string; doc_no: string; doc_class: string; payment_header_id: string | null; payment_no: string | null; event_date: string; customer_code: string | null; item_code: string | null; item_name: string | null;
  share: string; qty: string; sales: string; cost: string; base: string; rate: string | null; rate_source: string | null; commission: string }
interface CalcPerson { salesperson_id: string; code: string; name: string; kind: 'E' | 'P' | 'C'; scheme: { code: string | null; name: string; basis: CommissionBasis; measure: CommissionMeasure } | null; target_amount: string | null;
  sales_total?: string; base_total: string; tier_rate: string | null; tier_label?: string; commission: string; carry_in: string; accrued: string; carry_out: string; warnings?: string[]; lines: CalcLine[] }
const KIND_TH: Record<string, string> = { I: 'บิล', S: 'รับชำระ', D: 'มัดจำ' };
const ROUTE: Record<string, string> = { IV: '/sa/invoices', HS: '/sa/invoices', DR: '/fi/ar/debit-notes', CN: '/fi/ar/credit-notes' };
const useRuns = (year: number) => useQuery({ queryKey: ['commission-runs', year], queryFn: () => api.get<RunRow[]>('/api/v1/commission/runs', { year }) });

export function CommissionsPage() {
  const nav = useNavigate();
  const can = useCan('SA.COM');
  const [tab, setTab] = useState('runs');
  const [year, setYear] = useState(new Date().getFullYear());
  const list = useRuns(year);
  useHotkeys({ Insert: can('add') ? () => nav('/sa/commissions/new') : undefined }, []);
  const rows = list.data ?? [];
  return (
    <div className="page" data-tone="sales">
      <PageHead eyebrow="ขาย › คำนวณค่าคอมมิชชั่น" title="ค่าคอมมิชชั่น / ตั้งค้างจ่าย"
        lead="คำนวณค่าคอมฯ รายงวดตามแบบของพนักงานขาย → ตรวจรายการและตัวอย่างการลงบัญชี → บันทึก = ลงบัญชีตั้งค้างจ่าย (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย) · จ่าย: พนักงานผ่านรอบเงินเดือน · ตัวแทนด้วยใบสำคัญจ่าย"
        actions={<><button onClick={() => nav('/reports/center?g=7')} title="รายงาน 7.7 ค่าคอมมิชชั่นตามพนักงานขาย · 7.8 ค้างจ่าย">🖨 รายงาน</button>
          <button className="primary" disabled={!can('add')} onClick={() => nav('/sa/commissions/new')}>+ คำนวณงวดใหม่ <kbd>Ins</kbd></button></>} />
      <Tabs active={tab} onChange={setTab} tabs={[{ key: 'runs', label: 'รอบค่าคอมฯ', badge: rows.length || undefined }, { key: 'out', label: 'ค้างจ่าย' }]} />
      {tab === 'runs' && <>
        <div className="toolbar">
          <label>ปี <select value={year} onChange={(e) => setYear(Number(e.target.value))}>{[-2, -1, 0, 1].map((k) => { const y = new Date().getFullYear() + k; return <option key={y} value={y}>{y + 543}</option>; })}</select></label>
          <span className="muted small">{rows.length} รอบ</span>
        </div>
        <ErrorBox error={list.error} />
        <div className="table-wrap tall">
          <table className="grid">
            <thead><tr><th style={{ width: 120 }}>เลขที่</th><th>งวด</th><th className="hide-sm" style={{ width: 105 }}>วันที่ตั้งค้างจ่าย</th><th className="r hide-sm" style={{ width: 90 }}>พนักงานขาย</th><th className="r" style={{ width: 140 }}>ตั้งค้างจ่าย</th><th className="hide-sm" style={{ width: 130 }}>ใบสำคัญ</th><th style={{ width: 90 }}>สถานะ</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.id} className={cx('row-open', r.status === 'C' && 'cancelled')} tabIndex={0} onClick={() => nav(`/sa/commissions/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/sa/commissions/${r.id}`)}>
                <td className="mono">{r.doc_no}</td><td><DateText v={r.date_from} /> – <DateText v={r.date_to} />{r.note ? <span className="muted small"> · {r.note}</span> : null}</td><td className="hide-sm"><DateText v={r.accrual_date} /></td>
                <td className="r hide-sm">{r.salesperson_count}</td><td className="r"><Money v={r.total_commission} /></td><td className="mono hide-sm">{r.voucher_no}</td><td>{r.status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">บันทึกแล้ว</Pill>}</td></tr>)}
              {list.data && !rows.length && <tr><td colSpan={7} className="empty">ยังไม่มีรอบค่าคอมฯ ในปีนี้ — กด Ins เพื่อคำนวณงวดใหม่</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
      {tab === 'out' && <Outstanding />}
      <KeyHints keys={[['Ins', 'คำนวณงวดใหม่'], ['คลิก/Enter', 'เปิด']]} />
    </div>
  );
}

function Outstanding() {
  const { me } = useSession();
  const [asOf, setAsOf] = useState(me?.work_date ?? todayIso());
  const q = useQuery({ queryKey: ['commission-out', asOf], queryFn: () => api.get<{ rows: Array<{ id: string; code: string; name: string; salesperson_kind: 'E'; accrued: string; paid_payroll: string; paid_voucher: string; outstanding: string }>; total: string; gl: Array<{ account_no: string; name_th: string; bal: string }> }>('/api/v1/commission/outstanding', { as_of: asOf }) });
  const rows = q.data?.rows ?? [];
  const sum = (k: 'accrued' | 'paid_payroll' | 'paid_voucher') => rows.reduce((s, r) => s.plus(d(r[k])), d(0)).toFixed(2);
  return <>
    <div className="toolbar"><label>ณ วันที่ <DateInput value={asOf} onChange={setAsOf} /></label>
      <span className="hint">ตั้งค้างจ่าย − จ่ายผ่านรอบเงินเดือน (พนักงาน) − จ่ายให้ผู้จำหน่ายที่ผูกไว้ (เดบิตบัญชีค้างจ่าย) · คำนวณสด</span></div>
    <ErrorBox error={q.error} />
    <div className="table-wrap">
      <table className="grid">
        <thead><tr><th style={{ width: 90 }}>รหัส</th><th>พนักงานขาย</th><th className="hide-sm" style={{ width: 190 }}>ประเภท</th><th className="r hide-sm">ตั้งค้างจ่าย</th><th className="r hide-sm">จ่ายผ่านเงินเดือน</th><th className="r hide-sm">จ่ายด้วยใบสำคัญจ่าย</th><th className="r">ค้างจ่าย</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="mono">{r.code}</td><td>{r.name}</td><td className="small hide-sm">{SALESPERSON_KIND[r.salesperson_kind]}</td><td className="r hide-sm"><Money v={r.accrued} /></td>
          <td className="r hide-sm"><Money v={r.paid_payroll} blankZero /></td><td className="r hide-sm"><Money v={r.paid_voucher} blankZero /></td><td className={cx('r', d(r.outstanding).lt(0) && 'neg')}><b><Money v={r.outstanding} /></b></td></tr>)}
          {q.data && !rows.length && <tr><td colSpan={7} className="empty">ไม่มีค่าคอมฯ ค้างจ่าย</td></tr>}</tbody>
        {!!rows.length && <tfoot><tr><td colSpan={2}>รวม {rows.length} คน</td><td className="hide-sm" /><td className="r hide-sm"><Money v={sum('accrued')} /></td><td className="r hide-sm"><Money v={sum('paid_payroll')} /></td><td className="r hide-sm"><Money v={sum('paid_voucher')} /></td><td className="r"><b><Money v={q.data!.total} /></b></td></tr></tfoot>}
      </table>
    </div>
    {!!q.data?.gl.length && <p className="hint">ตรวจเทียบ: ยอดคงเหลือในบัญชี {q.data.gl.map((g) => `${g.account_no} ${g.name_th} ${fmt(g.bal)}`).join(' · ')}</p>}
  </>;
}

/** ตารางพนักงานขาย + รายการที่คิด (คลิกแถวดูรายการ) */
function PeopleTable({ people }: { people: CalcPerson[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const tot = (k: 'commission' | 'accrued') => people.reduce((s, p) => s.plus(d(p[k])), d(0)).toFixed(2);
  return (
    <div className="table-wrap tall">
      <table className="grid">
        <thead><tr><th style={{ width: 28 }} /><th style={{ width: 80 }}>รหัส</th><th>พนักงานขาย</th><th className="hide-sm">แบบค่าคอมฯ</th><th className="r hide-sm">ฐานรวม</th><th className="hide-sm" style={{ width: 150 }}>อัตรา / ขั้น</th><th className="r">ค่าคอมฯ งวดนี้</th><th className="r hide-sm">ยอดติดลบยกมา</th><th className="r">ตั้งค้างจ่าย</th><th className="r hide-sm">ยกไป</th></tr></thead>
        <tbody>{people.map((p) => <Fragment key={p.salesperson_id}>
          <tr className="row-open" tabIndex={0} onClick={() => setOpen(open === p.salesperson_id ? null : p.salesperson_id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(open === p.salesperson_id ? null : p.salesperson_id)}>
            <td className="c">{open === p.salesperson_id ? '▾' : '▸'}</td><td className="mono">{p.code}</td><td>{p.name}<div className="muted small">{SALESPERSON_KIND[p.kind]}</div></td>
            <td className="small hide-sm">{p.scheme?.code ? <span className="mono">{p.scheme.code} </span> : null}{p.scheme?.name}{p.scheme && <div className="muted">{COMMISSION_BASIS[p.scheme.basis]} · {COMMISSION_MEASURE[p.scheme.measure]}</div>}</td>
            <td className="r hide-sm">{p.scheme?.measure === 'Q' ? d(p.base_total).toString() : <Money v={d(p.base_total).toFixed(2)} />}{p.target_amount && <div className="muted small">เป้า {fmt(p.target_amount)}</div>}</td>
            <td className="small hide-sm">{p.tier_rate ? `${d(p.tier_rate).toString()}%` : ''} {p.tier_label ?? ''}</td>
            <td className={cx('r', d(p.commission).lt(0) && 'neg')}><Money v={p.commission} /></td><td className="r hide-sm"><Money v={p.carry_in} blankZero /></td><td className="r"><b><Money v={p.accrued} /></b></td><td className="r neg hide-sm"><Money v={p.carry_out} blankZero /></td>
          </tr>
          {!!p.warnings?.length && <tr><td /><td colSpan={9} className="small neg">⚠ {p.warnings.join(' · ')}</td></tr>}
          {open === p.salesperson_id && <tr><td /><td colSpan={9}>
            <table className="grid compact">
              <thead><tr><th style={{ width: 95 }}>วันที่</th><th className="hide-sm" style={{ width: 70 }}>นับจาก</th><th style={{ width: 120 }}>เอกสาร</th><th className="hide-sm" style={{ width: 90 }}>ลูกค้า</th><th className="hide-sm">สินค้า</th><th className="r hide-sm" style={{ width: 70 }}>สัดส่วน</th><th className="r hide-sm">ยอดขาย</th><th className="r">ฐาน</th><th className="hide-sm" style={{ width: 160 }}>อัตรา</th><th className="r">ค่าคอมฯ</th></tr></thead>
              <tbody>{p.lines.map((l, i) => <tr key={i}><td><DateText v={l.event_date} /></td><td className="hide-sm">{KIND_TH[l.source_kind]}</td>
                <td><DocLink id={l.header_id} no={l.doc_no} cls={l.doc_class} />{l.payment_no && <div className="small muted">{l.payment_no}</div>}</td><td className="mono small hide-sm">{l.customer_code}</td><td className="small hide-sm">{l.item_code} {l.item_name}</td>
                <td className="r small hide-sm">{d(l.share).eq(1) ? '' : `${d(l.share).times(100).toDecimalPlaces(2).toString()}%`}</td><td className="r hide-sm"><Money v={l.sales} /></td><td className="r">{p.scheme?.measure === 'Q' ? d(l.base).toDecimalPlaces(4).toString() : <Money v={d(l.base).toFixed(2)} />}</td>
                <td className="small hide-sm">{l.rate != null ? `${d(l.rate).toString()}${p.scheme?.measure === 'Q' ? '' : '%'} ` : ''}<span className="muted">{l.rate_source}</span></td><td className={cx('r', d(l.commission).lt(0) && 'neg')}><Money v={l.commission} /></td></tr>)}</tbody>
            </table>
          </td></tr>}
        </Fragment>)}
          {!people.length && <tr><td colSpan={10} className="empty">ไม่มีรายการขาย/รับชำระที่ยังไม่ได้คิดค่าคอมฯ ในงวดนี้</td></tr>}</tbody>
        {!!people.length && <tfoot><tr><td colSpan={3}>รวม {people.length} คน</td><td className="hide-sm" colSpan={3} /><td className="r"><Money v={tot('commission')} /></td><td className="hide-sm" /><td className="r"><b><Money v={tot('accrued')} /></b></td><td className="hide-sm" /></tr></tfoot>}
      </table>
    </div>
  );
}

function PostingPreview({ people, expense, payable }: { people: CalcPerson[]; expense: string; payable: string }) {
  const pos = people.filter((p) => d(p.accrued).gt(0));
  const total = pos.reduce((s, p) => s.plus(d(p.accrued)), d(0)).toFixed(2);
  return (
    <div>
      <p className="hint">ใบสำคัญ 1 ใบต่อรอบ · เครดิตแยกบรรทัดตามพนักงานขาย · ยอดติดลบไม่ตั้งค้างจ่าย (ยกไปหักรอบหน้า)</p>
      <table className="grid" style={{ maxWidth: 900 }}>
        <thead><tr><th style={{ width: 220 }}>บัญชี</th><th>คำอธิบาย</th><th className="r" style={{ width: 140 }}>เดบิต</th><th className="r" style={{ width: 140 }}>เครดิต</th></tr></thead>
        <tbody>
          {d(total).gt(0) && <tr><td>{expense}</td><td>ค่าคอมมิชชั่นของงวด</td><td className="r"><Money v={total} /></td><td /></tr>}
          {pos.map((p) => <tr key={p.salesperson_id}><td>{payable}</td><td>ค่าคอมฯ ค้างจ่าย {p.code} {p.name}</td><td /><td className="r"><Money v={p.accrued} /></td></tr>)}
          {!d(total).gt(0) && <tr><td colSpan={4} className="empty">ยอดตั้งค้างจ่ายเป็น 0 — บันทึกรอบได้โดยไม่มีใบสำคัญ (เก็บยอดติดลบยกไป)</td></tr>}
        </tbody>
        {d(total).gt(0) && <tfoot><tr><td colSpan={2}>รวม</td><td className="r"><Money v={total} /></td><td className="r"><Money v={total} /></td></tr></tfoot>}
      </table>
    </div>
  );
}

const lastDay = (iso: string) => { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10); };
const nextDay = (iso: string) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

/** คำนวณงวดใหม่: ดูก่อน (ไม่บันทึก) → บันทึก F9 */
export function CommissionNewPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan('SA.COM');
  const { me } = useSession();
  const setup = useQuery({ queryKey: ['commission-setup'], queryFn: () => api.get<{ expense_account: { id: string; account_no: string; name_th: string } | null; payable_account: { id: string; account_no: string; name_th: string } | null; expense_set: boolean; payable_set: boolean; last_date_to: string | null }>('/api/v1/commission/setup'), staleTime: 0 });
  const [f, setF] = useState<{ date_from: string; date_to: string; accrual_date: string; expense_account_id: string | null; payable_account_id: string | null; note: string } | null>(null);
  const [acc, setAcc] = useState<{ expense: string; payable: string }>({ expense: '', payable: '' });
  const [calc, setCalc] = useState<{ people: CalcPerson[]; total: string; earlier_from: string | null; key: string } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [tab, setTab] = useState('people');
  if (setup.data && !f) {
    const w = me?.work_date ?? todayIso();
    const from = setup.data.last_date_to ? nextDay(setup.data.last_date_to) : `${w.slice(0, 7)}-01`;
    const to = lastDay(from);
    setF({ date_from: from, date_to: to, accrual_date: to, expense_account_id: setup.data.expense_account?.id ?? null, payable_account_id: setup.data.payable_account?.id ?? null, note: '' });
    setAcc({ expense: setup.data.expense_account ? `${setup.data.expense_account.account_no} ${setup.data.expense_account.name_th}` : '', payable: setup.data.payable_account ? `${setup.data.payable_account.account_no} ${setup.data.payable_account.name_th}` : '' });
  }
  const key = f ? `${f.date_from}|${f.date_to}` : '';
  const run = async () => {
    if (!f || !f.date_from || !f.date_to) return;
    setBusy(true); setErr(null);
    try { const r = await api.get<{ people: CalcPerson[]; total: string; earlier_from: string | null }>('/api/v1/commission/preview', { date_from: f.date_from, date_to: f.date_to }); setCalc({ ...r, key }); }
    catch (e) { setErr(e); setCalc(null); } finally { setBusy(false); }
  };
  useEffect(() => { if (f) void run(); }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const stale = !!calc && calc.key !== key;
  const ready = !!f && !!calc && !stale && !!calc.people.some((p) => p.lines.length) && !!f.expense_account_id && !!f.payable_account_id && !!f.accrual_date;
  const save = async () => {
    if (!f || !calc || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ id: string; doc_no: string }>('/api/v1/commission/runs', { ...f, note: f.note || null, expected_total: calc.total });
      toast(`บันทึกรอบ ${r.doc_no} และลงบัญชีตั้งค้างจ่ายแล้ว`);
      qc.invalidateQueries({ queryKey: ['commission-runs'] }); qc.invalidateQueries({ queryKey: ['commission-out'] });
      nav(`/sa/commissions/${r.id}`, { replace: true });
    } catch (e) { setErr(e); } finally { setBusy(false); setAsk(false); }
  };
  const trySave = () => { if (ready && can('add')) setAsk(true); };
  const payCount = calc ? calc.people.filter((p) => d(p.accrued).gt(0)).length : 0;
  useHotkeys({ F9: trySave, 'Ctrl+S': trySave, F5: () => void run(), Escape: () => nav('/sa/commissions') }, [ready, f, calc]);
  return (
    <div className="page" data-tone="sales">
      <div className="doc-title"><p className="eyebrow">ขาย › คำนวณค่าคอมมิชชั่น</p><h1>คำนวณงวดใหม่</h1><span className="doc-state"><Pill tone="m">ยังไม่บันทึก</Pill></span></div>
      <div className="toolbar">
        <button className="primary" disabled={!ready || busy || !can('add')} onClick={trySave} title={ready ? 'ลงบัญชีตั้งค้างจ่าย' : 'คำนวณและเลือกบัญชีให้ครบก่อน'}>บันทึก (ลงบัญชี) <kbd>F9</kbd></button>
        <button disabled={busy || !f} onClick={() => void run()} title="คำนวณใหม่ตามเอกสารล่าสุด">↻ คำนวณใหม่ <kbd>F5</kbd></button>
        <button onClick={() => nav('/sa/commissions')}>รายการ <kbd>Esc</kbd></button>
      </div>
      <ErrorBox error={err ?? setup.error} />
      {f && <div className="form-grid" onKeyDown={(e) => navKey(e, trySave)}>
        <Field label="งวดตั้งแต่" req><DateInput autoFocus value={f.date_from} onChange={(v) => setF({ ...f, date_from: v, ...(v && v.slice(0, 7) === f.date_from.slice(0, 7) ? {} : v ? { date_to: lastDay(v), accrual_date: lastDay(v) } : {}) })} /></Field>
        <Field label="ถึง" req><DateInput value={f.date_to} onChange={(v) => setF({ ...f, date_to: v, accrual_date: v })} /></Field>
        <Field label="วันที่ใบสำคัญตั้งค้างจ่าย" req><DateInput value={f.accrual_date} onChange={(v) => setF({ ...f, accrual_date: v })} /></Field>
        <Field label="บัญชีค่าคอมมิชชั่น (เดบิต)" req hint={setup.data?.expense_set ? undefined : 'ยังไม่ได้กำหนดที่ การเชื่อมต่อบัญชี — บันทึกครั้งแรกจะจำบัญชีนี้ไว้'}>
          <AccountCell value={f.expense_account_id} required onChange={(a) => { setF({ ...f, expense_account_id: a?.id ?? null }); setAcc((x) => ({ ...x, expense: a ? `${a.account_no} ${a.name_th}` : '' })); }} /></Field>
        <Field label="บัญชีค่าคอมมิชชั่นค้างจ่าย (เครดิต)" req hint={setup.data?.payable_set ? undefined : 'ยังไม่ได้กำหนดที่ การเชื่อมต่อบัญชี — บันทึกครั้งแรกจะจำบัญชีนี้ไว้'}>
          <AccountCell value={f.payable_account_id} required onChange={(a) => { setF({ ...f, payable_account_id: a?.id ?? null }); setAcc((x) => ({ ...x, payable: a ? `${a.account_no} ${a.name_th}` : '' })); }} /></Field>
        <Field label="หมายเหตุ"><input value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>}
      {calc?.earlier_from && <div className="note-box">รวมรายการย้อนหลังที่ยังไม่ได้คิดตั้งแต่ <DateText v={calc.earlier_from} /> (เอกสารที่บันทึกหลังรอบก่อน)</div>}
      {stale && <div className="note-box warn">เปลี่ยนงวดแล้ว — กำลังคำนวณใหม่</div>}
      {calc && <>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'people', label: 'พนักงานขาย', badge: calc.people.length || undefined }, { key: 'gl', label: 'ตัวอย่างการลงบัญชี' }]} />
        {tab === 'people' && <PeopleTable people={calc.people} />}
        {tab === 'gl' && <PostingPreview people={calc.people} expense={acc.expense || '—'} payable={acc.payable || '—'} />}
      </>}
      <KeyHints keys={[['F5', 'คำนวณใหม่'], ['คลิก/Enter', 'ดูรายการที่คิด'], ['F9', 'บันทึก'], ['Esc', 'รายการ']]} />
      {ask && calc && <Confirm title="บันทึกรอบค่าคอมมิชชั่น" okText="บันทึก" onClose={() => setAsk(false)} onOk={save}
        text={<>ลงบัญชีตั้งค้างจ่าย {payCount} คน รวม <b>{fmt(calc.total)}</b> บาท ลงวันที่ <DateText v={f?.accrual_date} />?<br />
          <span className="small muted">รายการขาย/รับชำระในรอบนี้จะไม่ถูกคิดซ้ำ และแก้/ยกเลิกเอกสารเหล่านั้นไม่ได้จนกว่าจะยกเลิกรอบ</span></>} />}
    </div>
  );
}

interface RunDetail extends RunRow { journal_id: string | null; journal_status: string | null; cancel_reason: string | null; expense_account_no: string | null; expense_account_name: string | null; payable_account_no: string | null; payable_account_name: string | null;
  people: Array<CalcPerson & { scheme: CalcPerson['scheme'] }> }
export function CommissionRunPage() {
  const { id } = useParams() as { id: string };
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useCan('SA.COM');
  const q = useQuery({ queryKey: ['commission-run', id], queryFn: () => api.get<RunDetail>(`/api/v1/commission/runs/${id}`), staleTime: 0 });
  const r = q.data;
  const all = useRuns(r ? Number(r.date_to.slice(0, 4)) : new Date().getFullYear());
  const [tab, setTab] = useState('people');
  const [ask, setAsk] = useState<'cancel' | 'delete' | null>(null);
  const [reason, setReason] = useState('');
  const reload = () => { qc.invalidateQueries({ queryKey: ['commission-run', id] }); qc.invalidateQueries({ queryKey: ['commission-runs'] }); qc.invalidateQueries({ queryKey: ['commission-out'] }); };
  useHotkeys({ 'Alt+C': () => r?.status === 'N' && can('cancel') && setAsk('cancel'), Escape: () => nav('/sa/commissions') }, [r]);
  const people = (r?.people ?? []).map((p) => ({ ...p, scheme: p.scheme ? { ...p.scheme } : null })) as CalcPerson[];
  return (
    <div className="page" data-tone="sales">
      <div className="doc-title"><p className="eyebrow">ขาย › คำนวณค่าคอมมิชชั่น</p>
        <h1><span className="mono">{r?.doc_no}</span> {r && <>ค่าคอมฯ <DateText v={r.date_from} /> – <DateText v={r.date_to} /></>}</h1>
        <span className="doc-state">{r && (r.status === 'C' ? <Pill tone="x">ยกเลิก</Pill> : <Pill tone="n">บันทึกแล้ว</Pill>)}{r?.cancel_reason && <span className="muted small"> เหตุผล: {r.cancel_reason}</span>}</span></div>
      <div className="toolbar">
        <button disabled={!can('add')} onClick={() => nav('/sa/commissions/new')}>+ ใหม่</button>
        <button disabled={r?.status !== 'N' || !can('cancel')} onClick={() => setAsk('cancel')} title="ยกเลิกรอบและใบสำคัญตั้งค้างจ่าย — รายการขายกลับไปคิดได้ใหม่">ยกเลิก <kbd>Alt+C</kbd></button>
        <button className="danger-outline" disabled={r?.status !== 'C' || !can('delete')} onClick={() => setAsk('delete')}>ลบ</button>
        <button onClick={() => nav('/reports/center?g=7')} title="รายงาน 7.7 ค่าคอมมิชชั่นตามพนักงานขาย (แสดงรายการที่คิด)">🖨 พิมพ์</button>
        <RecNav ids={(all.data ?? []).map((x) => x.id)} cur={id} go={(to) => nav(`/sa/commissions/${to}`)} />
        <button onClick={() => nav('/sa/commissions')}>รายการ <kbd>Esc</kbd></button>
      </div>
      <ErrorBox error={q.error} />
      {r && <>
        <div className="form-grid">
          <Field label="วันที่ตั้งค้างจ่าย"><input readOnly tabIndex={-1} value={r.accrual_date.split('-').reverse().join('/').replace(/\/(\d{4})$/, (_, y) => `/${Number(y) + 543}`)} /></Field>
          <Field label="ตั้งค้างจ่าย"><input readOnly tabIndex={-1} className="r" value={fmt(r.total_commission)} /></Field>
          <Field label="ใบสำคัญ">{r.journal_id ? <span><DocLink id={r.journal_id} no={r.voucher_no} cls="GL" />{r.journal_status === 'C' && <span className="muted small"> (ยกเลิก)</span>}</span> : <span className="muted">ไม่มี (ยอด 0)</span>}</Field>
          {r.note && <Field label="หมายเหตุ"><input readOnly tabIndex={-1} value={r.note} /></Field>}
        </div>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'people', label: 'พนักงานขาย', badge: r.people.length }, { key: 'gl', label: 'การลงบัญชี' }]} />
        {tab === 'people' && <PeopleTable people={people} />}
        {tab === 'gl' && <PostingPreview people={people} expense={`${r.expense_account_no ?? ''} ${r.expense_account_name ?? ''}`} payable={`${r.payable_account_no ?? ''} ${r.payable_account_name ?? ''}`} />}
      </>}
      <KeyHints keys={[['คลิก/Enter', 'ดูรายการที่คิด'], ['Alt+C', 'ยกเลิก'], ['Esc', 'รายการ']]} />
      {ask === 'cancel' && <Confirm danger title="ยกเลิกรอบค่าคอมมิชชั่น" okText="ยกเลิกรอบ" onClose={() => { setAsk(null); setReason(''); }}
        text={<>รอบ {r?.doc_no} และใบสำคัญตั้งค้างจ่ายจะเป็นสถานะยกเลิก (ไม่ลบ) · รายการขาย/รับชำระกลับไปคิดในรอบใหม่ได้<Field label="เหตุผล" req><ReasonInput value={reason} onChange={setReason} /></Field></>}
        onOk={() => api.post(`/api/v1/commission/runs/${id}/cancel`, { reason }).then(() => { toast('ยกเลิกรอบแล้ว'); reload(); }).catch(toastError).finally(() => { setAsk(null); setReason(''); })} />}
      {ask === 'delete' && <Confirm danger title="ลบรอบค่าคอมมิชชั่น" okText="ลบ" onClose={() => setAsk(null)} text={`ลบรอบ ${r?.doc_no} ที่ยกเลิกแล้ว? เลขที่จะว่างให้ใช้ใหม่ (เก็บประวัติในบันทึกการทำงาน)`}
        onOk={() => api.del(`/api/v1/commission/runs/${id}`).then(() => { toast('ลบรอบแล้ว'); qc.invalidateQueries({ queryKey: ['commission-runs'] }); nav('/sa/commissions'); }).catch((e) => { setAsk(null); toastError(e); })} />}
    </div>
  );
}
