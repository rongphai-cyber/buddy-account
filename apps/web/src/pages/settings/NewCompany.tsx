import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { composeChart, starterForPacks, type ChartPackKey } from '@buddy/core';
import { api } from '../../api';
import { useSession } from '../../session';
import { cx, DateInput, ErrorBox, Field, GROUP_TH, navKey, PageHead, toast } from '../../ui';
import { StarterSelect, starterHint } from '../../components/StarterFill';
import { ALL_COPY_GROUPS, CopyGroupsPicker, type CopyGroup } from '../../components/CopyChoices';
import { ChartPacksPicker } from '../gl/ChartTemplate';

/**
 * กำหนดบริษัทใหม่ — คู่มือบทที่ 4 S-CO-03 / เลือกแหล่งข้อมูล S-CO-04
 * ผังบัญชี (HANDOFF 347): ผังสำเร็จรูปตามประเภทธุรกิจ ติ๊กได้หลายแบบ (เลขไม่ซ้ำ) + ดูบัญชีก่อนสร้าง ·
 * คัดลอกจากบริษัทที่ตนเข้าได้ (เฉพาะผัง: ไม่เอาบัญชีที่ชื่อมีเลขบัญชีธนาคาร แสดงรายการที่ไม่คัดลอกก่อนสร้าง)
 */
export function NewCompanyPage() {
  const { me, select } = useSession();
  const nav = useNavigate();
  const [f, setF] = useState({ code: '', name_th: '', tax_id: '', fiscal_start: `${new Date().getFullYear()}-01-01`, chart: 'packs', copy_from_company_id: '', copy_scope: 'new', starter: 'TRADE' });
  const [packs, setPacks] = useState<ChartPackKey[]>(['TRADE']);
  const [show, setShow] = useState(false);
  // คัดลอกจากบริษัทที่มีอยู่: ทางเดียวกับ "คัดลอกบริษัท" (HANDOFF 181) — เปิดแฟ้มข้อมูลใหม่เลือกข้อมูลหลักได้ · ทั้งหมด = รวมเอกสาร/ใบสำคัญ
  const [groups, setGroups] = useState<CopyGroup[]>([...ALL_COPY_GROUPS]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const chart = useMemo(() => (packs.length ? composeChart(packs) : null), [packs]);
  const leafCount = chart ? chart.accounts.filter((a) => !a.control).length : 0;
  const copyChart = f.chart === 'copy' && f.copy_scope === 'chart' && !!f.copy_from_company_id;
  const copyPv = useQuery({ enabled: copyChart, queryKey: ['chart-copy-preview', f.copy_from_company_id], queryFn: () => api.get<{ accounts: number; excluded: Array<{ no: string; name: string }> }>(`/api/v1/companies/${f.copy_from_company_id}/chart-copy-preview`) });
  const setPacksAndStarter = (v: ChartPackKey[]) => { setPacks(v); if (v.length) setF((x) => ({ ...x, starter: starterForPacks(v) })); };
  const go = async () => {
    if (f.chart === 'packs' && !packs.length) { setErr(new Error('เลือกประเภทธุรกิจของผังบัญชีอย่างน้อย 1 แบบ')); return; }
    setErr(null); setBusy(true);
    try {
      const r = await api.post<{ id: string; excluded?: Array<{ no: string }> }>('/api/v1/companies', { ...f, tax_id: f.tax_id || undefined, copy_from_company_id: f.copy_from_company_id || undefined, starter: f.chart === 'copy' || f.chart === 'none' ? 'BLANK' : f.starter,
        packs: f.chart === 'packs' ? packs : undefined,
        copy_groups: f.chart === 'copy' && f.copy_scope === 'new' ? groups : undefined, fiscal_start: f.chart === 'copy' && f.copy_scope === 'full' ? undefined : f.fiscal_start });
      await select({ company_id: r.id });
      toast(r.excluded?.length ? `สร้างบริษัทใหม่แล้ว (ไม่คัดลอกบัญชีที่มีเลขบัญชีธนาคาร ${r.excluded.length} บัญชี)` : 'สร้างบริษัทใหม่แล้ว');
      nav('/settings/company');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="page narrow" data-tone="setup">
      <PageHead eyebrow="แผงควบคุม › กำหนดบริษัทใหม่" title="กำหนดบริษัทใหม่" lead="ระบบจะสร้างสำนักงานใหญ่ รอบบัญชี 12 งวด สมุดรายวัน 00–04 และกฎการลงบัญชีอัตโนมัติให้" />
      <ErrorBox error={err} />
      <div className="card form-grid" onKeyDown={navKey}>
        <Field label="รหัสบริษัท" req hint="ตัวอักษรอังกฤษ/ตัวเลข ห้ามซ้ำ"><input autoFocus value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        <Field label="เลขประจำตัวผู้เสียภาษี"><input value={f.tax_id} onChange={(e) => setF({ ...f, tax_id: e.target.value })} /></Field>
        <Field label="ชื่อบริษัท" req wide><input value={f.name_th} onChange={(e) => setF({ ...f, name_th: e.target.value })} /></Field>
        <Field label="วันที่เริ่มรอบบัญชี" req><DateInput value={f.fiscal_start} onChange={(v) => setF({ ...f, fiscal_start: v })} /></Field>
        <Field label="ผังบัญชีเริ่มต้น" req>
          <select value={f.chart} onChange={(e) => setF({ ...f, chart: e.target.value })}>
            <option value="packs">ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ</option>
            <option value="copy">คัดลอกจากบริษัทที่มีอยู่</option>
            <option value="none">ไม่มี (สร้างเอง)</option>
          </select>
        </Field>
        {f.chart === 'packs' && <div className="wide">
          <div className="field-label">ประเภทธุรกิจ <span className="muted">(ติ๊กได้หลายแบบ — เลขบัญชีไม่ซ้ำกัน · เพิ่มแบบอื่นภายหลังได้ที่หน้าผังบัญชี)</span></div>
          <ChartPacksPicker value={packs} onChange={setPacksAndStarter} disabled={busy} />
          {!packs.length && <p className="err-msg">เลือกประเภทธุรกิจอย่างน้อย 1 แบบ</p>}
          {chart && <p className="hint">ผังนี้มี {chart.accounts.length} บัญชี (บัญชีย่อย {leafCount}) · ไม่มีข้อมูลของกิจการใด — บัญชีเงินฝากใช้ชื่อ "บัญชีหลัก" แก้เป็นธนาคารของท่านภายหลัง{' '}
            <button type="button" className="link" onClick={() => setShow(!show)}>{show ? 'ซ่อนรายการบัญชี' : 'ดูรายการบัญชี'}</button></p>}
          {chart && show && <div className="table-wrap" style={{ maxHeight: 360 }}>
            <table className="grid">
              <thead><tr><th style={{ width: 100 }}>เลขที่บัญชี</th><th>ชื่อบัญชี (ไทย)</th><th>Account Name (English)</th><th style={{ width: 90 }}>หมวด</th></tr></thead>
              <tbody>{chart.accounts.map((a) => <tr key={a.no} className={cx(a.control && 'ctl')}><td className="mono">{a.no}</td><td style={{ paddingLeft: 8 + (a.level - 1) * 14 }}>{a.control ? <b>{a.th}</b> : a.th}</td><td className="muted">{a.en}</td><td>{GROUP_TH[a.group]}</td></tr>)}</tbody>
            </table>
          </div>}
        </div>}
        {f.chart === 'packs' && <Field label="ต้นแบบธุรกิจ (ข้อมูลตั้งต้น)" hint={`${starterHint(f.starter)} · แก้ไข/ลบเองได้ภายหลัง`}>
          <StarterSelect value={f.starter} onChange={(v) => setF({ ...f, starter: v })} />
        </Field>}
        {f.chart === 'copy' && <Field label="บริษัทต้นแบบ" req wide hint="เฉพาะบริษัทที่ท่านมีสิทธิ์เข้าใช้"><select value={f.copy_from_company_id} onChange={(e) => setF({ ...f, copy_from_company_id: e.target.value })}><option value="">— เลือก —</option>{me?.companies.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name_th}</option>)}</select></Field>}
        {f.chart === 'copy' && <Field label="ข้อมูลที่คัดลอก" req wide hint={f.copy_scope === 'full' ? 'รวมเอกสาร ใบสำคัญ ยอดยกมา ปีบัญชีของบริษัทต้นแบบ (วันเริ่มรอบบัญชีด้านบนไม่ใช้) · ตรวจยอดให้เท่าเดิม ไม่เท่า = ยกเลิก' : f.copy_scope === 'chart' ? 'ไม่คัดลอกบัญชีที่ชื่อมีเลขบัญชีธนาคาร (เป็นข้อมูลของบริษัทต้นแบบ)' : 'ไม่คัดลอกรายการประจำวัน ยอดยกมา และสิทธิ์ผู้ใช้ — เริ่มบันทึกได้ทันที'}><select value={f.copy_scope} onChange={(e) => setF({ ...f, copy_scope: e.target.value })}>
          <option value="chart">เฉพาะผังบัญชีและบัญชีเพื่อลงรายวัน</option>
          <option value="new">เปิดแฟ้มข้อมูลใหม่: ค่าตั้งระบบ + ข้อมูลหลักที่เลือก</option>
          <option value="full">ทั้งหมด (รวมเอกสาร ใบสำคัญ ยอดยกมา)</option></select></Field>}
        {copyChart && <div className="wide">
          <ErrorBox error={copyPv.error} />
          {copyPv.data && <p className="hint">คัดลอก {copyPv.data.accounts} บัญชี{copyPv.data.excluded.length ? ` · ไม่คัดลอก ${copyPv.data.excluded.length} บัญชี (ชื่อมีเลขบัญชีธนาคาร หรืออยู่ใต้บัญชีนั้น) — เพิ่มบัญชีธนาคารของบริษัทใหม่เองภายหลัง:` : ' · ไม่มีบัญชีที่ต้องตัดออก'}</p>}
          {!!copyPv.data?.excluded.length && <ul className="plain-list">{copyPv.data.excluded.map((x) => <li key={x.no}><span className="mono">{x.no}</span> {x.name}</li>)}</ul>}
        </div>}
        {f.chart === 'copy' && f.copy_scope === 'new' && <div className="wide"><CopyGroupsPicker value={groups} onChange={setGroups} /></div>}
      </div>
      <div className="actions"><button className="primary" disabled={busy || (f.chart === 'packs' && !packs.length)} onClick={go}>{busy ? 'กำลังสร้าง…' : 'สร้างบริษัท'}</button><button onClick={() => nav(-1)}>ยกเลิก</button></div>
    </div>
  );
}
