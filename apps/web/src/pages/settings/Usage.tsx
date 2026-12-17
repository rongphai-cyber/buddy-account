import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { AI_FACTOR_RULE, AI_PAYER_TH, AI_TOPUP_PACKS, AI_TOPUP_VALID_MONTHS, AI_UNIT_RULES, aiTopupPackText, d, fmt, periodLabel, QUOTA_LABEL, RETENTION_TERMS, thisMonthTh, type QuotaKey } from '@buddy/core';
import { api } from '../../api';
import { useSession } from '../../session';
import { cx, DateText, ErrorBox, Field, PageHead, Pill, toast, useYearSystem } from '../../ui';
import { gbText } from '../../components/PackageFields';

/** รายงานการใช้งานของลูกค้าหนึ่งราย (GET /api/v1/usage · /api/v1/admin/usage/:id) — HANDOFF 185 */
export interface UsageRow { key: QuotaKey; used: number; limit: number | null; pct: number | null; level: 'none' | 'ok' | 'warn' | 'over' }
export interface UsageReport {
  month: string; tenant: { id: string; code: string; name: string; status: string }; package: { id: string; code: string; name_th: string; price_year: string; status: string } | null;
  over_action: 'W' | 'S'; limits: { companies: number | null; users: number | null; docs: number | null; file_mb: number | null; ai: number | null };
  usage: { companies: number; users: number; docs: number; file_bytes: number; ai: number }; rows: UsageRow[]; level: UsageRow['level'];
  companies: Array<{ id: string; code: string; name_th: string; docs: number; vouchers: number; file_bytes: number; ai: number; db_bytes?: number }>; docs_definition: string;
  /** ผู้จ่ายค่า AI (HANDOFF 190) · เพดานดอลลาร์ (เฉพาะ WTS จ่ายให้) · ค่า AI ของเดือน (ดอลลาร์) */
  ai_payer: 'C' | 'P'; ai_limit_usd: string | null; ai_cost_usd: string;
  /** หน่วย AI (HANDOFF 340): โควตาของแพ็กเกจ (ไม่รวมชุดเติม) · ชุดเติมของเดือน · รายการชุดเติมทั้งหมด (ยกเลิกแล้วด้วย) */
  ai_quota?: number | null; ai_topup?: { available: string; used: string; left: string }; ai_topups?: AiTopup[];
  overage?: { lines: Array<{ key: QuotaKey; label: string; over: string; unit: string; rate: string; amount: string; note: string }>; total: string };
}
export interface AiTopup { id: string; pack_code: string; units: number; price: string; valid_from: string; valid_to: string; status: 'A' | 'C'; ref_no: string | null; remark: string | null; created_at: string }
export const mbText = (bytes: number) => `${(bytes / 1048576).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB`;
const UNIT: Record<QuotaKey, string> = { companies: 'บริษัท', users: 'คน', docs: 'ใบ', files: 'MB', ai: 'หน่วย' };
export const LEVEL: Record<UsageRow['level'], [string, 'n' | 'm' | 'd' | 'x' | 'c']> = { none: ['ไม่จำกัด', 'x'], ok: ['ปกติ', 'n'], warn: ['ใกล้ครบ', 'd'], over: ['ครบ/เกิน', 'c'] };
const limitText = (r: UsageRow) => (r.limit === null ? 'ไม่จำกัด' : r.key === 'files' ? gbText(r.limit) : r.limit.toLocaleString());
const usedText = (r: UsageRow) => (r.key === 'files' ? `${r.used.toLocaleString('en-US', { maximumFractionDigits: 1 })} MB` : r.used.toLocaleString('en-US', { maximumFractionDigits: 2 }));
/** หน่วย AI มีทศนิยม (ถามข้อมูล 0.2 หน่วย) */
export const unitText = (n: number | string) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** 12 เดือนล่าสุด (เวลาไทย) */
export function useMonths() {
  const ys = useYearSystem();
  const cur = thisMonthTh();
  const [y, m] = cur.split('-').map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => { const t = y * 12 + (m - 1) - i; const k = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; return { key: k, label: periodLabel(`${k}-01`, ys) }; });
}
export function MonthSelect({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  const months = useMonths();
  return <label className="inline">เดือน <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="เดือน">{months.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>;
}

/** แถบเตือน 80% / 100% */
export function UsageBanner({ r }: { r: Pick<UsageReport, 'rows' | 'level' | 'over_action'> }) {
  const hot = r.rows.filter((x) => x.level === 'warn' || x.level === 'over');
  if (!hot.length) return null;
  const list = hot.map((x) => `${QUOTA_LABEL[x.key]} ${x.pct}%`).join(' · ');
  const stop = r.over_action === 'S';
  return r.level === 'over'
    ? <div className="errbox" role="alert"><b>ใช้งานครบ/เกินขีดจำกัดแล้ว:</b> {list} — เอกสารยังออกได้ตามปกติ (คิดส่วนเกิน){stop ? ' · อัปโหลดไฟล์/ใช้ AI ที่ครบแล้วจะใช้ไม่ได้จนกว่าจะเพิ่มแพ็กเกจหรือเติมหน่วย AI' : ' · ไฟล์/AI ใช้ต่อได้ คิดส่วนเกิน'} · ติดต่อผู้ให้บริการเพื่อเปลี่ยนแพ็กเกจ</div>
    : <div className="notebox warn" role="status"><b>ใกล้ครบขีดจำกัด (80% ขึ้นไป):</b> {list} — วางแผนเปลี่ยนแพ็กเกจ หรือลบไฟล์ที่ไม่ใช้</div>;
}

/** ภาพรวมการใช้งาน: แพ็กเกจ แถบการใช้งาน แยกตามบริษัท (provider = เพิ่มขนาดข้อมูลโดยประมาณ) */
export function UsageView({ r, provider }: { r: UsageReport; provider?: boolean }) {
  return (
    <>
      <UsageBanner r={r} />
      <div className="usage-head">
        <div><span className="muted small">แพ็กเกจ</span><b>{r.package ? `${r.package.name_th} (${r.package.code})` : 'ไม่มีแพ็กเกจ — ไม่จำกัด'}</b>{r.package && <span className="small">{fmt(r.package.price_year)} บาท/ปี (ไม่รวม VAT)</span>}</div>
        <div><span className="muted small">เมื่อไฟล์/AI ครบ 100%</span><b>{r.over_action === 'S' ? 'หยุด' : 'เตือนและคิดเงินส่วนเกิน'}</b><span className="small">เอกสารไม่หยุดเด็ดขาด</span></div>
        <div className="usage-ai"><span className="muted small">ค่า AI</span><b>{AI_PAYER_TH[r.ai_payer ?? 'C']}</b>
          <span className="small">{r.ai_payer === 'P'
            ? `ใช้ไป $${d(r.ai_cost_usd ?? '0').toFixed(2)} ${r.ai_limit_usd !== null ? `จากเพดาน $${d(r.ai_limit_usd).toFixed(2)}` : '(ไม่จำกัด)'} ต่อเดือน รวมทุกบริษัท · นับหน่วย AI ตามแพ็กเกจ`
            : 'ใช้กุญแจ API ของกิจการเอง (เรียกเก็บกับบัญชี Anthropic ของกิจการ) · ไม่นับหน่วย ไม่คิดส่วนเกิน AI'}</span></div>
      </div>
      <div className="usage-bars">
        {r.rows.map((x) => {
          // ลูกค้าจ่ายค่า AI เอง (HANDOFF 190): แสดงจำนวนที่อ่าน ไม่มีขีดจำกัด/ระดับเตือน
          const own = x.key === 'ai' && r.ai_payer !== 'P';
          return (
          <div key={x.key} className={cx('usage-bar', `lv-${x.level}`)}>
            <div className="usage-bar-top"><b>{QUOTA_LABEL[x.key]}</b><span className="num">{own ? `${usedText(x)} ${UNIT.ai}` : <>{usedText(x)} / {limitText(x)}{x.limit !== null && x.key !== 'files' ? ` ${UNIT[x.key]}` : ''}</>}</span>{own ? <Pill tone="x">{AI_PAYER_TH.C}</Pill> : <Pill tone={LEVEL[x.level][1]}>{x.pct !== null ? `${x.pct}% · ` : ''}{LEVEL[x.level][0]}</Pill>}</div>
            <div className="usage-track" role="progressbar" aria-label={QUOTA_LABEL[x.key]} aria-valuenow={x.pct ?? 0} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.min(100, x.pct ?? 0)}%` }} /></div>
          </div>
          );
        })}
      </div>
      {r.ai_payer === 'P' && <AiUnitsBox r={r} provider={provider} />}
      <p className="small muted">นับเอกสาร: {r.docs_definition} · เอกสารและ AI = ของเดือนที่เลือก · ไฟล์ บริษัท ผู้ใช้ = ณ ตอนนี้</p>
      <h3>แยกตามบริษัท</h3>
      <div className="table-wrap"><table className="grid">
        <thead><tr><th>รหัส</th><th>บริษัท</th><th className="r">เอกสาร</th><th className="r">(ใบสำคัญที่บันทึกเอง)</th><th className="r">ไฟล์</th><th className="r">หน่วย AI</th>{provider && <th className="r" title="ประมาณจากตารางที่ใหญ่ที่สุด — ใช้ดูต้นทุน ไม่ใช้คิดเงิน">ขนาดข้อมูล (ประมาณ)</th>}</tr></thead>
        <tbody>
          {r.companies.map((c) => <tr key={c.id}><td className="mono">{c.code}</td><td>{c.name_th}</td><td className="r num">{c.docs.toLocaleString()}</td><td className="r num muted">{c.vouchers.toLocaleString()}</td><td className="r num">{mbText(c.file_bytes)}</td><td className="r num">{unitText(c.ai)}</td>{provider && <td className="r num">{mbText(c.db_bytes ?? 0)}</td>}</tr>)}
          {!r.companies.length && <tr><td colSpan={provider ? 7 : 6} className="empty">ยังไม่มีบริษัท</td></tr>}
        </tbody>
        <tfoot><tr><td colSpan={2}>รวม</td><td className="r num">{r.usage.docs.toLocaleString()}</td><td className="r num muted">{r.companies.reduce((s, c) => s + c.vouchers, 0).toLocaleString()}</td><td className="r num">{mbText(r.usage.file_bytes)}</td><td className="r num">{unitText(r.usage.ai)}</td>{provider && <td className="r num">{mbText(r.companies.reduce((s, c) => s + (c.db_bytes ?? 0), 0))}</td>}</tr></tfoot>
      </table></div>
    </>
  );
}

/**
 * หน่วย AI (HANDOFF 340): โควตาเดือนนี้ + ชุดเติม (คงเหลือคำนวณสด) + ตารางวิธีนับหน่วย
 * ผู้ให้บริการ: เติมชุด (ระยะแรกเติมให้หลังลูกค้าชำระ) / ยกเลิกชุดที่เติมผิด (ต้องมีเหตุผล · ไม่ลบ)
 */
function AiUnitsBox({ r, provider }: { r: UsageReport; provider?: boolean }) {
  const qc = useQueryClient();
  const [pack, setPack] = useState<string>(AI_TOPUP_PACKS[0].code);
  const [units, setUnits] = useState('');
  const [price, setPrice] = useState('');
  const [ref, setRef] = useState('');
  const [remark, setRemark] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const t = r.ai_topup ?? { available: '0', used: '0', left: '0' };
  const done = (msg: string) => { toast(msg); void qc.invalidateQueries({ queryKey: ['admin-usage'] }); void qc.invalidateQueries({ queryKey: ['admin-usage-one'] }); };
  const add = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      await api.post('/api/v1/admin/ai-topups', { tenant_id: r.tenant.id, pack_code: pack, ...(pack === 'OTHER' ? { units: Number(units || 0), price: price || '0' } : {}), ref_no: ref.trim() || null, remark: remark.trim() || null });
      setUnits(''); setPrice(''); setRef(''); setRemark('');
      done('เติมหน่วย AI แล้ว');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const cancel = async (x: AiTopup) => {
    const reason = window.prompt(`ยกเลิกชุดเติม ${unitText(x.units)} หน่วย? ใส่เหตุผล`);
    if (!reason?.trim()) return;
    try { await api.post(`/api/v1/admin/ai-topups/${x.id}/cancel`, { reason: reason.trim() }); done('ยกเลิกชุดเติมแล้ว'); } catch (e) { setErr(e); }
  };
  return (
    <fieldset className="box ai-units" data-testid="ai-units">
      <legend>หน่วย AI เดือนนี้</legend>
      <p>โควตาแพ็กเกจ <b>{r.ai_quota === null || r.ai_quota === undefined ? 'ไม่จำกัด' : `${unitText(r.ai_quota)} หน่วย`}</b>
        {d(t.available).gt(0) && <> · ชุดเติมใช้ได้ <b>{unitText(t.available)}</b> ใช้ไป {unitText(t.used)} <b>คงเหลือ {unitText(t.left)} หน่วย</b></>}
        {' '}· รวมใช้ไป <b>{unitText(r.usage.ai)} หน่วย</b></p>
      <div className="table-wrap"><table className="grid compact">
        <thead><tr><th>งานที่ใช้ AI</th><th className="r">หน่วย (รุ่นประหยัด)</th></tr></thead>
        <tbody>{AI_UNIT_RULES.map(([k, v]) => <tr key={k}><td>{k}</td><td className="r num">{v}</td></tr>)}</tbody>
      </table></div>
      <p className="small muted">{AI_FACTOR_RULE} · ไม่สำเร็จ = 0 หน่วย</p>
      <p className="small">ชุดเติม (ไม่รวม VAT · ใช้ได้ {AI_TOPUP_VALID_MONTHS} เดือนนับจากวันเติม · ใช้หลังโควตาเดือนนั้นหมด): {AI_TOPUP_PACKS.map((p) => aiTopupPackText(p)).join(' · ')}{provider ? '' : ' — ติดต่อผู้ให้บริการเพื่อเติม'}</p>
      {!!r.ai_topups?.length && <div className="table-wrap"><table className="grid compact">
        <thead><tr><th>วันที่เติม</th><th>ใช้ได้ถึง</th><th>ชุด</th><th className="r">หน่วย</th><th className="r">ราคา</th><th>เลขที่อ้างอิง</th><th>หมายเหตุ</th><th>สถานะ</th>{provider && <th />}</tr></thead>
        <tbody>{r.ai_topups.map((x) => <tr key={x.id} className={cx(x.status === 'C' && 'muted')}>
          <td><DateText v={x.valid_from} /></td><td><DateText v={x.valid_to} /></td><td className="mono">{x.pack_code}</td><td className="r num">{unitText(x.units)}</td><td className="r num">{fmt(x.price)}</td>
          <td>{x.ref_no}</td><td className="small">{x.remark}</td><td>{x.status === 'A' ? <Pill tone="n">ใช้ได้</Pill> : <Pill tone="x">ยกเลิก</Pill>}</td>
          {provider && <td>{x.status === 'A' && <button type="button" className="linklike" onClick={() => void cancel(x)}>ยกเลิก</button>}</td>}
        </tr>)}</tbody>
      </table></div>}
      {provider && (r.ai_quota === null || r.ai_quota === undefined) && <p className="notebox" data-testid="ai-topup-unlimited">หน่วย AI ของลูกค้ารายนี้ไม่จำกัด — เติมหน่วยไม่ได้ (ชุดเติมใช้หลังโควตาเดือนนั้นหมด) · เลือกแพ็กเกจหรือใส่ "หน่วย AI ต่อเดือน" ที่ ลูกค้าผู้ใช้บริการ › แก้ไขลูกค้า › แพ็กเกจและโควตา ก่อน</p>}
      {provider && r.ai_quota !== null && r.ai_quota !== undefined && <div className="ai-topup-form">
        <ErrorBox error={err} />
        <div className="form-grid">
          <Field label="ชุดเติม"><select value={pack} onChange={(e) => setPack(e.target.value)} aria-label="ชุดเติม">
            {AI_TOPUP_PACKS.map((p) => <option key={p.code} value={p.code}>{aiTopupPackText(p)}</option>)}<option value="OTHER">กำหนดเอง</option>
          </select></Field>
          {pack === 'OTHER' && <Field label="จำนวนหน่วย" req><input className="num" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value.replace(/\D/g, ''))} /></Field>}
          {pack === 'OTHER' && <Field label="ราคา (บาท ไม่รวม VAT)" hint="0 = แถมให้"><input className="num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} /></Field>}
          <Field label="เลขที่อ้างอิง" hint="เช่น เลขที่ใบเสร็จ"><input maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          <Field label="หมายเหตุ"><input maxLength={200} value={remark} onChange={(e) => setRemark(e.target.value)} /></Field>
        </div>
        <div className="toolbar"><button className="primary" disabled={busy} onClick={() => void add()} data-testid="ai-topup-add">+ เติมหน่วย AI</button></div>
      </div>}
    </fieldset>
  );
}

/** เริ่มระบบ › การใช้งานและแพ็กเกจ (ผู้ดูแลระบบของกิจการ · อ่านอย่างเดียว) */
export function UsagePage() {
  const { me } = useSession();
  const [month, setMonth] = useState(thisMonthTh());
  const ok = !!me?.user.is_admin && !!me.user.tenant_id;
  const q = useQuery({ enabled: ok, queryKey: ['usage', month], queryFn: () => api.get<UsageReport>(`/api/v1/usage?month=${month}`) });
  // HANDOFF 205: เจ้าหน้าที่ผู้ให้บริการไม่มีการใช้งานของตัวเอง — ไปหน้าแพ็กเกจและการใช้งานลูกค้า (ดูรายลูกค้า รวมลูกค้าข้อมูลตัวอย่าง)
  if (me?.user.is_platform) return <Navigate to="/admin/packages" replace />;
  return (
    <div className="page" data-tone="setup">
      <PageHead eyebrow="เริ่มระบบ" title="การใช้งานและแพ็กเกจ" lead="แพ็กเกจบริการและการใช้งานของกิจการ (ทุกบริษัทรวมกัน) — ราคาต่อปีไม่รวม VAT · ต้องการเปลี่ยนแพ็กเกจ ติดต่อผู้ให้บริการ"
        actions={<MonthSelect value={month} onChange={setMonth} />} />
      {!ok && <div className="notebox">เฉพาะผู้ดูแลระบบของกิจการ</div>}
      <ErrorBox error={q.error} />
      {q.data && <UsageView r={q.data} />}
      {ok && <fieldset className="box retention-terms"><legend>การเก็บข้อมูลเมื่อค้างชำระหรือเลิกใช้บริการ</legend>
        <ul>{RETENTION_TERMS.map((x) => <li key={x}>{x}</li>)}</ul>
      </fieldset>}
    </div>
  );
}

/**
 * แถบเตือนในโปรแกรม (ทุกหน้า) สำหรับผู้ดูแลของลูกค้า เมื่อใช้งาน 80% ขึ้นไป
 * HANDOFF 199: หน้าการใช้งานและแพ็กเกจเป็นของผู้ให้บริการแล้ว — แถบเตือนคงไว้ (ไฟล์/AI หยุดได้เมื่อครบ) แต่ไม่มีลิงก์ไปหน้านั้น บอกให้ติดต่อผู้ให้บริการ
 */
export function UsageAlert() {
  const { me } = useSession();
  const on = !!me?.user.is_admin && !!me.user.tenant_id;
  const q = useQuery({ enabled: on, queryKey: ['usage-alert'], queryFn: () => api.get<{ level: UsageRow['level']; rows: UsageRow[]; over_action?: 'W' | 'S' }>('/api/v1/usage/alert'), staleTime: 10 * 60_000, retry: false });
  const [hide, setHide] = useState(false);
  if (!on || hide || !q.data || (q.data.level !== 'warn' && q.data.level !== 'over')) return null;
  const list = q.data.rows.map((x) => `${QUOTA_LABEL[x.key]} ${x.pct}%`).join(' · ');
  return (
    <div className={cx('usage-alert no-print', q.data.level === 'over' ? 'bad' : 'warn')} role="status">
      <span>{q.data.level === 'over' ? 'ใช้งานครบขีดจำกัดของแพ็กเกจแล้ว' : 'ใช้งานใกล้ครบขีดจำกัดของแพ็กเกจ'}: {list}</span>
      <span className="muted">ติดต่อผู้ให้บริการเพื่อเปลี่ยนแพ็กเกจ</span>
      <button type="button" className="linklike" aria-label="ซ่อน" onClick={() => setHide(true)}>✕</button>
    </div>
  );
}
