import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { d, fmt, paidFromTax, refillFromParty, whtWithRate, type PartyWhtFill } from '@buddy/core';
import { api } from '../../api';
import { AddCheque, ChequeDetail } from '../docs/Cheques';
import { VatEditor, type VatRow } from '../tax/VatRegister';
import { WhtEntryModal } from '../tax/WhtRegister';
import { SearchPick } from '../../components/LkSelect';
import { fetchPartyWht, WHT_DEFAULTS, whtTaxOf } from '../../components/partyWht';
import { DateInput, DateText, ErrorBox, Field, Modal, navKey, Pill, toast } from '../../ui';

/** คู่ค้าที่เลือกจากทะเบียนเพื่อเติมชื่อ/เลขผู้เสียภาษี/ที่อยู่ */
type Party = { id: string; code: string; name: string; tax_id?: string | null; tax_branch_no?: string | null; address_1?: string | null; address_2?: string | null; address_3?: string | null; zip_code?: string | null };

type Vat = { id: string; tax_invoice_no: string; tax_invoice_date: string; month: string; is_late: boolean; party_name: string | null; base_amount: string; vat_amount: string; nonclaim_vat: string; doc_status: string };
/** รายละเอียดภาษีที่ป้อนในใบสำคัญใหม่ (ยังไม่บันทึก) — ส่งไปพร้อมใบสำคัญ บันทึกในทรานแซกชันเดียวกัน */
export type VatDraft = ReturnType<typeof blankVat> & { kind: 'P' | 'S' };
export type WhtDraft = ReturnType<typeof blankWht>;
type Link = { id: string | null; no: string; date: string };
const blankVat = (date: string, vat: string) => ({ tax_invoice_no: '', tax_invoice_date: date, month: date.slice(0, 7), is_late: false, party_name: '', party_tax_id: '', party_tax_branch_no: '', description: '',
  base_amount: vat ? d(vat).div('0.07').toDecimalPlaces(2).toFixed(2) : '', vat_amount: vat, nonclaim_base: '0', nonclaim_vat: '0', zero_rate_amount: '0', remark: '' });
const blankWht = (date: string, tax: string) => ({ form_type: 'S53', certificate_no: '', certificate_date: date, supplier_id: '', payee_name: '', payee_tax_id: '', payee_tax_branch_no: '', payee_address: '', income_type: 'ค่าบริการ', condition: '1',
  // ยอดภาษีจากบรรทัดใบสำคัญ → จำนวนเงินที่จ่าย = ภาษี ÷ อัตรา (derived) · เปลี่ยนอัตรา (เลือกผู้จำหน่าย/คีย์) = ภาษีคงเดิม คิดจำนวนเงินใหม่
  // จนกว่าผู้ใช้คีย์จำนวนเงินหรือภาษีเอง (เจ้าของ 03/12/2569 ข้อ ก · packages/core party-wht whtWithRate)
  paid_amount: paidFromTax(tax, '3'), rate: '3', tax_amount: tax, derived: !!tax });
const nulls = <T extends Record<string, unknown>>(o: T, keys: Array<keyof T>) => ({ ...o, ...Object.fromEntries(keys.map((k) => [k, o[k] || null])) });
export const vatPayload = (v: VatDraft) => nulls(v, ['party_name', 'party_tax_id', 'party_tax_branch_no', 'description', 'remark']);
export const whtPayload = ({ derived: _derived, ...w }: WhtDraft) => nulls(w, ['certificate_no', 'supplier_id', 'payee_tax_id', 'payee_tax_branch_no', 'payee_address']);
/** ค่าเริ่มต้นของหน้าต่าง — เลือกผู้จำหน่ายใหม่แล้วค่าที่รายเดิมเติมไว้ (ที่รายใหม่ไม่มี) กลับเป็นค่านี้ */
const WHT_BLANK: Partial<WhtDraft> = { form_type: 'S53', income_type: WHT_DEFAULTS.income_type, rate: WHT_DEFAULTS.rate, condition: WHT_DEFAULTS.condition, payee_tax_branch_no: '', payee_address: '', payee_tax_id: '' };

/**
 * รายละเอียดภาษีซื้อ/ภาษีขายของใบสำคัญ (คู่มือ S-GL-03) — ป้อนเข้าแฟ้มภาษีจากสมุดรายวัน
 * ใบสำคัญที่บันทึกแล้ว: บันทึกเข้าแฟ้มทันที · ใบสำคัญใหม่ (link.id = null): เก็บไว้กับหน้าจอ บันทึกพร้อมใบสำคัญ
 * ยอดเริ่มต้น = ยอดบรรทัดบัญชีภาษีที่ยังไม่ได้ป้อน · ยกเลิกใบสำคัญแล้วรายการภาษียกเลิกตาม
 */
export function JvVatTab({ kind, journal, lineVat, editable, doc, drafts, onDrafts, autoOpen, onSkip, onCancel }: {
  kind: 'P' | 'S'; journal: Link | { id: string; voucher_no: string; date: string }; lineVat: string; editable: boolean; doc?: boolean; drafts?: VatDraft[]; onDrafts?: (x: VatDraft[]) => void;
  /** เปลี่ยนค่า = เปิดหน้าต่างป้อนรายละเอียดทันที (กดบันทึกใบสำคัญแล้วยังไม่ได้ป้อน — ข้อกำหนดเจ้าของ 01/11/2569) */ autoOpen?: number; onSkip?: () => void; onCancel?: () => void;
}) {
  const link: Link = 'no' in journal ? journal : { id: journal.id, no: journal.voucher_no, date: journal.date };
  const qc = useQueryClient();
  const key = doc ? 'header_id' : 'journal_id';
  const q = useQuery({ enabled: !!link.id, queryKey: ['jv-vat', kind, link.id], queryFn: () => api.get<{ rows: Vat[] }>(`/api/v1/vat/${kind}`, { [key]: link.id!, status: 'all' }) });
  const [add, setAdd] = useState(false);
  const [open, setOpen] = useState<VatRow | null>(null);   // คลิกแถว = เปิดรายการในแฟ้มภาษี (เจ้าของ 17/11/2569)
  useEffect(() => { if (autoOpen && editable) setAdd(true); }, [autoOpen]);   // eslint-disable-line react-hooks/exhaustive-deps
  const mine = (drafts ?? []).filter((x) => x.kind === kind);
  const rows: Array<Vat & { draft?: number }> = link.id ? (q.data?.rows ?? []) : mine.map((x, i) => ({ id: String(i), tax_invoice_no: x.tax_invoice_no, tax_invoice_date: x.tax_invoice_date, month: x.month, is_late: x.is_late,
    party_name: x.party_name, base_amount: x.base_amount || '0', vat_amount: x.vat_amount || '0', nonclaim_vat: x.nonclaim_vat || '0', doc_status: 'N', draft: (drafts ?? []).indexOf(x) }));
  const entered = rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(r.vat_amount).plus(r.nonclaim_vat), d(0));
  const left = d(lineVat).minus(entered);
  const word = kind === 'P' ? 'ภาษีซื้อ' : 'ภาษีขาย';
  return (
    <div>
      <p className="hint">{doc ? 'ใบกำกับภาษีที่ได้รับพร้อมการจ่ายเงินสดย่อย —' : `ยอด${word}ในใบสำคัญ ${fmt(lineVat)} ·`} ป้อนในแฟ้มภาษีแล้ว {fmt(entered.toFixed(2))}{!doc && !left.isZero() && <b className="bad"> · ยังไม่ได้ป้อน {fmt(left.toFixed(2))}</b>}
        {!link.id && <> · <i>บันทึกเข้าแฟ้มภาษีพร้อมใบสำคัญ</i></>}</p>
      <ErrorBox error={q.error} />
      <table className="grid" style={{ maxWidth: 900 }}>
        <thead><tr><th>เลขที่ใบกำกับ</th><th>วันที่</th><th>งวดภาษี</th><th>{kind === 'P' ? 'ผู้ขาย' : 'ผู้ซื้อ'}</th><th className="r">มูลค่า</th><th className="r">ภาษี</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.id} className={r.doc_status === 'C' ? 'cancelled' : r.draft === undefined ? 'row-open' : ''} {...(r.draft === undefined ? { tabIndex: 0, title: `เปิดรายการในแฟ้ม${word}`, onClick: () => setOpen(r as unknown as VatRow), onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && setOpen(r as unknown as VatRow) } : {})}><td className="mono">{r.tax_invoice_no}</td><td><DateText v={r.tax_invoice_date} /></td><td>{r.month}{r.is_late ? ' (เพิ่มเติม)' : ''}</td>
            <td>{r.party_name}</td><td className="r num">{fmt(r.base_amount)}</td><td className="r num">{fmt(d(r.vat_amount).plus(r.nonclaim_vat).toFixed(2))}</td>
            <td>{r.doc_status === 'C' && <Pill tone="x">ยกเลิก</Pill>}{r.draft !== undefined && editable && <button type="button" className="icon-btn" title="ลบรายการนี้" onClick={() => onDrafts?.((drafts ?? []).filter((_, i) => i !== r.draft))}>✕</button>}</td></tr>)}
          {(link.id ? q.data : true) && !rows.length && <tr><td colSpan={7} className="empty">ยังไม่มีรายการ{word}ของใบสำคัญนี้</td></tr>}
        </tbody>
      </table>
      {editable && <div className="toolbar"><button className="primary" onClick={() => setAdd(true)}>+ ป้อนรายละเอียด{word}</button></div>}
      {add && <VatEntryModal kind={kind} link={link} doc={doc} vat={left.gt(0) ? left.toFixed(2) : ''} onClose={() => { setAdd(false); onCancel?.(); }} onSkip={onSkip ? () => { setAdd(false); onSkip(); } : undefined}
        onDraft={link.id ? undefined : (v) => { onDrafts?.([...(drafts ?? []), { ...v, kind }]); setAdd(false); }} />}
      {open && <VatEditor kind={kind} row={open} defaultMonth={open.month} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); qc.invalidateQueries({ queryKey: ['jv-vat', kind] }); qc.invalidateQueries({ queryKey: ['vat', kind] }); }} />}
    </div>
  );
}

function VatEntryModal({ kind, link, vat, onClose, doc, onDraft, onSkip }: { kind: 'P' | 'S'; link: Link; vat: string; onClose: () => void; doc?: boolean; onDraft?: (v: ReturnType<typeof blankVat>) => void; onSkip?: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(blankVat(link.date, vat));
  const [err, setErr] = useState<unknown>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const ok = async () => {
    setErr(null);
    if (!f.tax_invoice_no.trim()) { setErr(new Error('ป้อนเลขที่ใบกำกับภาษี')); return; }
    if (!d(f.vat_amount || 0).plus(d(f.nonclaim_vat || 0)).gt(0) && !d(f.zero_rate_amount || 0).gt(0)) { setErr(new Error('ป้อนจำนวนภาษี')); return; }
    if (onDraft) { onDraft(f); return; }
    try {
      await api.post(`/api/v1/vat/${kind}`, { ...vatPayload({ ...f, kind }), kind: undefined, [doc ? 'header_id' : 'journal_id']: link.id });
      toast('บันทึกรายการภาษีแล้ว'); qc.invalidateQueries({ queryKey: ['jv-vat', kind, link.id] }); onClose();
    } catch (e) { setErr(e); }
  };
  const money = (k: keyof typeof f) => <input className="r" inputMode="decimal" value={String(f[k])} onChange={(e) => set({ [k]: e.target.value.replace(/[^\d.]/g, '') } as Partial<typeof f>)} />;
  return (
    <Modal title={`ป้อนรายละเอียดรายการ${kind === 'P' ? 'ภาษีซื้อ' : 'ภาษีขาย'} — ${link.no || 'ใบสำคัญใหม่'}`} onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก <kbd>Esc</kbd></button>{onSkip && <button onClick={onSkip} title="บันทึกใบสำคัญโดยไม่ป้อนรายละเอียดเข้าแฟ้มภาษี (ป้อนภายหลังได้ที่แท็บนี้)">บันทึกโดยไม่เข้าแฟ้มภาษี</button>}<button className="primary" onClick={ok}>ตกลง</button></>}>
      <ErrorBox error={err} />
      <div className="form-grid" onKeyDown={navKey}>
        <Field label="เลขที่ใบกำกับภาษี" req><input className="mono" autoFocus value={f.tax_invoice_no} maxLength={30} onChange={(e) => set({ tax_invoice_no: e.target.value })} /></Field>
        <Field label="วันที่ใบกำกับภาษี" req><DateInput value={f.tax_invoice_date} onChange={(v) => set({ tax_invoice_date: v, month: v.slice(0, 7) })} /></Field>
        <Field label="ยื่นภาษีรวมในงวด" hint="ได้รับใบกำกับล่าช้า เลือกงวดถัดไปได้"><input type="month" value={f.month} onChange={(e) => set({ month: e.target.value })} /></Field>
        <Field label="ยื่นเพิ่มเติม"><label className="check"><input type="checkbox" checked={f.is_late} onChange={(e) => set({ is_late: e.target.checked })} /> พิมพ์แยกเป็นรายงานเพิ่มเติม</label></Field>
        <Field label={`เลือก${kind === 'P' ? 'ผู้จำหน่าย' : 'ลูกค้า'}จากทะเบียน`} hint="เติมชื่อและเลขผู้เสียภาษีให้ — หรือพิมพ์เองด้านล่าง" wide>
          <SearchPick<Party> endpoint={kind === 'P' ? '/api/v1/suppliers' : '/api/v1/customers'} value={null} label={(r) => r.name} describe={(r) => r.tax_id ?? ''}
            onPick={(r) => r && set({ party_name: r.name, party_tax_id: r.tax_id ?? '', party_tax_branch_no: r.tax_branch_no ?? '' })} /></Field>
        <Field label={kind === 'P' ? 'ชื่อผู้ขาย/ผู้ให้บริการ' : 'ชื่อผู้ซื้อ'} wide><input value={f.party_name} maxLength={200} onChange={(e) => set({ party_name: e.target.value })} /></Field>
        <Field label="เลขประจำตัวผู้เสียภาษี / สาขา"><div className="pair"><input className="mono" value={f.party_tax_id} maxLength={13} onChange={(e) => set({ party_tax_id: e.target.value.replace(/\D/g, '') })} aria-label="เลขประจำตัวผู้เสียภาษี" />
          <input className="mono" value={f.party_tax_branch_no} maxLength={5} placeholder="00000" onChange={(e) => set({ party_tax_branch_no: e.target.value.replace(/\D/g, '') })} aria-label="สาขา" /></div></Field>
        <Field label={kind === 'P' ? 'มูลค่า / ภาษีซื้อที่ขอคืนได้' : 'มูลค่า / ภาษีขาย'}><div className="pair">{money('base_amount')}{money('vat_amount')}</div></Field>
        {kind === 'P' && <Field label="มูลค่า / ภาษีซื้อที่ขอคืนไม่ได้"><div className="pair">{money('nonclaim_base')}{money('nonclaim_vat')}</div></Field>}
        <Field label="มูลค่าอัตราศูนย์">{money('zero_rate_amount')}</Field>
        <Field label="หมายเหตุ" wide><input value={f.remark} maxLength={200} onChange={(e) => set({ remark: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

type Chq = { id: string; cheque_no: string; cheque_date: string; amount: string; status: string; party_name: string | null; bank_code: string | null; account_code: string | null };
/** รายละเอียดเช็คจ่าย/เช็ครับของใบสำคัญ (คู่มือ S-GL-04) — เช็คเข้าทะเบียนเช็คผูกกับใบสำคัญนี้ (ใบสำคัญต้องบันทึกก่อน) */
/** sourceHeaderId = ใบสำคัญที่มาจากเอกสาร: แสดงเช็ค/โอนของเอกสารต้นทาง (ป้อน/แก้ที่เอกสารต้นทาง) */
export function JvChequeTab({ direction, journal, lineAmount, editable, sourceHeaderId }: { direction: 'P' | 'R'; journal: { id: string | null; voucher_no: string; date: string }; lineAmount: string; editable: boolean; sourceHeaderId?: string | null }) {
  const q = useQuery({ enabled: !!journal.id || !!sourceHeaderId, queryKey: ['jv-cheques', direction, journal.id, sourceHeaderId], queryFn: () => api.get<{ rows: Chq[] }>('/api/v1/cheques', { direction, ...(sourceHeaderId ? { header_id: sourceHeaderId } : { journal_id: journal.id! }), instrument: 'all' }) });
  const [add, setAdd] = useState(false);
  const [open, setOpen] = useState<string | null>(null);   // คลิกแถว = รายละเอียดในทะเบียนเช็ค (เจ้าของ 17/11/2569)
  const entered = (q.data?.rows ?? []).reduce((s, r) => s.plus(r.amount), d(0));
  const left = d(lineAmount).minus(entered);
  const word = direction === 'P' ? 'เช็คจ่าย' : 'เช็ครับ';
  if (!journal.id) return <p className="hint">ยอด{word}ล่วงหน้าในใบสำคัญ {fmt(lineAmount)} — บันทึกใบสำคัญก่อน (F9) แล้วป้อนรายละเอียด{word}ที่แท็บนี้ (เลขที่เช็ค ธนาคาร วันที่) เข้าทะเบียนเช็ค</p>;
  return (
    <div>
      <p className="hint">ยอด{word}ล่วงหน้าในใบสำคัญ {fmt(lineAmount)} · เข้าทะเบียนเช็คแล้ว {fmt(entered.toFixed(2))}{!left.isZero() && <b className="bad"> · ยังไม่ได้ป้อน {fmt(left.toFixed(2))}</b>}</p>
      <ErrorBox error={q.error} />
      <table className="grid" style={{ maxWidth: 900 }}>
        <thead><tr><th>เลขที่เช็ค</th><th>ลงวันที่</th><th>{direction === 'P' ? 'บัญชีสั่งจ่าย' : 'ธนาคาร'}</th><th>{direction === 'P' ? 'จ่ายให้' : 'ผู้สั่งจ่าย'}</th><th className="r">จำนวนเงิน</th><th>สถานะ</th></tr></thead>
        <tbody>
          {q.data?.rows.map((r) => <tr key={r.id} className="row-open" tabIndex={0} title={`เปิดรายละเอียดในทะเบียน${word}`} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.id)}><td className="mono">{r.cheque_no}</td><td><DateText v={r.cheque_date} /></td><td>{direction === 'P' ? r.account_code : r.bank_code}</td><td>{r.party_name}</td><td className="r num">{fmt(r.amount)}</td><td>{r.status}</td></tr>)}
          {q.data && !q.data.rows.length && <tr><td colSpan={6} className="empty">ยังไม่มีเช็คของใบสำคัญนี้</td></tr>}
        </tbody>
      </table>
      {editable && <div className="toolbar"><button className="primary" onClick={() => setAdd(true)}>+ ป้อนรายละเอียด{word}</button></div>}
      {open && <ChequeDetail id={open} onClose={() => setOpen(null)} />}
      {add && <AddCheque direction={direction} journal={{ id: journal.id, voucher_no: journal.voucher_no, date: journal.date, amount: left.gt(0) ? left.toFixed(2) : '' }} onClose={() => setAdd(false)} />}
    </div>
  );
}

type Wht = { id: string; form_type: string; certificate_no: string | null; certificate_date: string; payee_name: string; income_type: string; paid_amount: string; rate: string; tax_amount: string; doc_status: string };
/**
 * ภาษีหัก ณ ที่จ่าย — เข้าแฟ้ม ภ.ง.ด.3/53 · ยกเลิกเอกสาร/ใบสำคัญแล้วยกเลิกตาม
 * ใช้ทั้งใบจ่ายเงินสดย่อย (S-GL-11, field header_id) และสมุดรายวัน (field journal_id) · ใบสำคัญใหม่: เก็บไว้กับหน้าจอ บันทึกพร้อมใบสำคัญ
 */
export function WhtTab({ field, link, editable, lineTax, drafts, onDrafts, autoOpen, onSkip, onCancel }: { field: 'header_id' | 'journal_id'; link: Link; editable: boolean; lineTax?: string; drafts?: WhtDraft[]; onDrafts?: (x: WhtDraft[]) => void; autoOpen?: number; onSkip?: () => void; onCancel?: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ enabled: !!link.id, queryKey: ['doc-wht', link.id], queryFn: () => api.get<{ rows: Wht[] }>('/api/v1/wht', { [field]: link.id!, status: 'all' }) });
  const rows: Array<Wht & { draft?: number }> = link.id ? (q.data?.rows ?? []) : (drafts ?? []).map((x, i) => ({ id: String(i), form_type: x.form_type, certificate_no: x.certificate_no, certificate_date: x.certificate_date,
    payee_name: x.payee_name, income_type: x.income_type, paid_amount: x.paid_amount || '0', rate: x.rate || '0', tax_amount: x.tax_amount || '0', doc_status: 'N', draft: i }));
  const entered = rows.filter((r) => r.doc_status !== 'C').reduce((s, r) => s.plus(r.tax_amount), d(0));
  const left = lineTax ? d(lineTax).minus(entered) : d(0);
  const [f, setF] = useState<WhtDraft | null>(null);
  const [open, setOpen] = useState<string | null>(null);   // คลิกแถว = รายการในแฟ้มภาษีหัก ณ ที่จ่าย (พิมพ์ 50 ทวิ ได้)
  const [err, setErr] = useState<unknown>(null);
  // ผู้จำหน่ายที่เลือกจากทะเบียน + ค่าที่เติมจากทะเบียนครั้งล่าสุด (เลือกรายใหม่ = เติมทับค่าที่มาจากรายเดิม — เจ้าของ 03/12/2569)
  const [party, setParty] = useState<Party | null>(null);
  const reg = useRef<Partial<WhtDraft> | null>(null);
  const openNew = () => { setParty(null); reg.current = null; setErr(null); setF(blankWht(link.date, left.gt(0) ? left.toFixed(2) : '')); };
  useEffect(() => { if (autoOpen && editable) openNew(); }, [autoOpen]);   // eslint-disable-line react-hooks/exhaustive-deps
  // คีย์จำนวนเงินที่จ่าย/ภาษีเอง = derived false (ไม่ปรับจำนวนเงินตามอัตราอีก) · เปลี่ยนอัตรา = whtWithRate
  const set = (p: Partial<WhtDraft>) => setF((x) => {
    if ('rate' in p) return whtWithRate({ ...x!, ...p }, p.rate ?? '');
    const n = { ...x!, ...p };
    if ('paid_amount' in p) { n.derived = false; n.tax_amount = whtTaxOf(n.paid_amount, n.rate) || '0.00'; }
    if ('tax_amount' in p) n.derived = false;
    return n;
  });
  /** เลือกผู้จำหน่าย (รายการค้นหา 🔍 / F4) → เติมทุกช่องที่ทะเบียนมี · จำนวนเงินที่คีย์เองไม่แตะ · อัตราเปลี่ยน = whtWithRate */
  const pickParty = async (r: Party | null) => {
    setParty(r);
    if (!r) { setF((x) => x && { ...x, supplier_id: '' }); reg.current = null; return; }
    try {
      const fill: PartyWhtFill = await fetchPartyWht('supplier', r.id);
      const next: Partial<WhtDraft> = { ...fill, supplier_id: r.id };
      setF((cur) => {
        if (!cur) return cur;
        const n = refillFromParty(cur, reg.current, next, WHT_BLANK);
        return n.rate !== cur.rate ? whtWithRate(n, n.rate) : n;
      });
      reg.current = next;
    } catch (e) { setErr(e); }
  };
  const ok = async () => {
    if (!f) return;
    setErr(null);
    if (!f.payee_name.trim()) { setErr(new Error('ป้อนชื่อผู้ถูกหักภาษี (หรือเลือกผู้จำหน่ายจากทะเบียน)')); return; }
    if (!d(f.paid_amount || 0).gt(0)) { setErr(new Error('ป้อนจำนวนเงินที่จ่าย')); return; }
    if (!link.id) { onDrafts?.([...(drafts ?? []), f]); setF(null); return; }
    try { await api.post('/api/v1/wht', { ...whtPayload(f), [field]: link.id }); toast('บันทึกรายการภาษีหัก ณ ที่จ่ายแล้ว'); setF(null); qc.invalidateQueries({ queryKey: ['doc-wht', link.id] }); }
    catch (e) { setErr(e); }
  };
  return (
    <div>
      {lineTax !== undefined && <p className="hint">ยอดภาษีหัก ณ ที่จ่ายในใบสำคัญ {fmt(lineTax)} · ป้อนในแฟ้มแล้ว {fmt(entered.toFixed(2))}{!left.isZero() && <b className="bad"> · ยังไม่ได้ป้อน {fmt(left.toFixed(2))}</b>}
        {!link.id && <> · <i>บันทึกเข้าแฟ้ม ภ.ง.ด. พร้อมใบสำคัญ</i></>}</p>}
      <ErrorBox error={q.error} />
      <table className="grid" style={{ maxWidth: 900 }}>
        <thead><tr><th>แบบ</th><th>เลขที่หนังสือรับรอง</th><th>วันที่</th><th>ผู้ถูกหัก</th><th>ประเภทเงินได้</th><th className="r">จ่าย</th><th className="r">อัตรา</th><th className="r">ภาษี</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.id} className={r.doc_status === 'C' ? 'cancelled' : r.draft === undefined ? 'row-open' : ''} {...(r.draft === undefined ? { tabIndex: 0, title: 'เปิดรายการในแฟ้มภาษีหัก ณ ที่จ่าย', onClick: () => setOpen(r.id), onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && setOpen(r.id) } : {})}><td>{r.form_type === 'S03' ? 'ภ.ง.ด.3' : 'ภ.ง.ด.53'}</td><td className="mono">{r.certificate_no}</td><td><DateText v={r.certificate_date} /></td><td>{r.payee_name}</td><td>{r.income_type}</td>
            <td className="r num">{fmt(r.paid_amount)}</td><td className="r">{d(r.rate).toString()}%</td><td className="r num">{fmt(r.tax_amount)}</td>
            <td>{r.doc_status === 'C' && <Pill tone="x">ยกเลิก</Pill>}{r.draft !== undefined && editable && <button type="button" className="icon-btn" title="ลบรายการนี้" onClick={() => onDrafts?.((drafts ?? []).filter((_, i) => i !== r.draft))}>✕</button>}</td></tr>)}
          {(link.id ? q.data : true) && !rows.length && <tr><td colSpan={9} className="empty">ยังไม่มีรายการภาษีหัก ณ ที่จ่าย</td></tr>}
        </tbody>
      </table>
      {editable && <div className="toolbar"><button className="primary" onClick={openNew}>+ ป้อนภาษีหัก ณ ที่จ่าย</button></div>}
      {open && <WhtEntryModal id={open} onClose={() => setOpen(null)} />}
      {f && <Modal title={`ภาษีหัก ณ ที่จ่าย — ${link.no || 'ใบสำคัญใหม่'}`} onClose={() => { setF(null); onCancel?.(); }} footer={<><button onClick={() => { setF(null); onCancel?.(); }}>ยกเลิก <kbd>Esc</kbd></button>{onSkip && <button onClick={() => { setF(null); onSkip(); }} title="บันทึกใบสำคัญโดยไม่ป้อนรายละเอียดเข้าแฟ้มภาษี (ป้อนภายหลังได้ที่แท็บนี้)">บันทึกโดยไม่เข้าแฟ้มภาษี</button>}<button className="primary" onClick={ok}>ตกลง</button></>}>
        <ErrorBox error={err} />
        <div className="form-grid" onKeyDown={navKey}>
          <Field label="แบบ" req><select value={f.form_type} onChange={(e) => set({ form_type: e.target.value })}><option value="S53">ภ.ง.ด.53 (นิติบุคคล)</option><option value="S03">ภ.ง.ด.3 (บุคคลธรรมดา)</option></select></Field>
          <Field label="เลขที่ / วันที่หนังสือรับรอง"><div className="pair"><input className="mono" value={f.certificate_no} maxLength={30} onChange={(e) => set({ certificate_no: e.target.value })} aria-label="เลขที่" /><DateInput value={f.certificate_date} onChange={(v) => set({ certificate_date: v })} /></div></Field>
          <Field label="เลือกผู้จำหน่ายจากทะเบียน" hint="เติมชื่อ เลขผู้เสียภาษี ที่อยู่ แบบ ประเภทเงินได้ อัตรา เงื่อนไข จากทะเบียน — แก้ได้ในใบนี้ (ไม่แก้ทะเบียน)" wide>
            <SearchPick<Party> endpoint="/api/v1/suppliers" value={party} label={(r) => r.name} describe={(r) => r.tax_id ?? ''} onPick={(r) => void pickParty(r)} aria-label="ผู้จำหน่าย" /></Field>
          <Field label="ชื่อผู้ถูกหักภาษี" req wide><input autoFocus value={f.payee_name} maxLength={200} onChange={(e) => set({ payee_name: e.target.value })} /></Field>
          <Field label="เลขประจำตัวผู้เสียภาษี / สาขา"><div className="pair"><input className="mono" value={f.payee_tax_id} maxLength={13} onChange={(e) => set({ payee_tax_id: e.target.value.replace(/\D/g, '') })} aria-label="เลขประจำตัวผู้เสียภาษี" />
            <input className="mono" value={f.payee_tax_branch_no} maxLength={5} placeholder="00000" onChange={(e) => set({ payee_tax_branch_no: e.target.value.replace(/\D/g, '') })} aria-label="สาขา" /></div></Field>
          <Field label="ประเภทเงินได้" req><input value={f.income_type} maxLength={60} onChange={(e) => set({ income_type: e.target.value })} /></Field>
          <Field label="ที่อยู่" wide><input value={f.payee_address} maxLength={500} onChange={(e) => set({ payee_address: e.target.value })} /></Field>
          <Field label="จำนวนเงินที่จ่าย / อัตรา (%) / ภาษี"><div className="pair three"><input className="r" inputMode="decimal" value={f.paid_amount} onChange={(e) => set({ paid_amount: e.target.value.replace(/[^\d.]/g, '') })} aria-label="จ่าย" />
            <input className="r" inputMode="decimal" value={f.rate} onChange={(e) => set({ rate: e.target.value.replace(/[^\d.]/g, '') })} aria-label="อัตรา" /><input className="r" inputMode="decimal" value={f.tax_amount} onChange={(e) => set({ tax_amount: e.target.value.replace(/[^\d.]/g, '') })} aria-label="ภาษี" /></div></Field>
          <Field label="เงื่อนไข"><select value={f.condition} onChange={(e) => set({ condition: e.target.value })}><option value="1">1 หัก ณ ที่จ่าย</option><option value="2">2 ออกให้ตลอดไป</option><option value="3">3 ออกให้ครั้งเดียว</option></select></Field>
        </div>
      </Modal>}
    </div>
  );
}

/** ภาษีหัก ณ ที่จ่ายของใบจ่ายเงินสดย่อย (S-GL-11 แท็บภาษีหัก ณ ที่จ่าย) */
export function DocWhtTab({ doc, editable, lineTax, autoOpen }: { doc: { id: string; doc_no: string; date: string }; editable: boolean; lineTax?: string; autoOpen?: number }) {
  return <WhtTab field="header_id" link={{ id: doc.id, no: doc.doc_no, date: doc.date }} editable={editable} lineTax={lineTax} autoOpen={autoOpen} />;
}
