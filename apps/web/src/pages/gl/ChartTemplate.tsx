import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';
import { useCan } from '../../session';
import { CHART_PACKS, type ChartPackKey } from '@buddy/core';
import { cx, ErrorBox, GROUP_TH, Modal, Pill, toast, useHotkeys } from '../../ui';

export type PackKey = ChartPackKey;
interface TplAccount { no: string; th: string; en: string | null; parent: string | null; level: number; group: string; control: boolean; exists: boolean; same_name: boolean; fits_mask: boolean }
interface Tpl { packs: PackKey[]; mask: string | null; current_count: number; accounts: TplAccount[]; english_fillable: number; replace: { allowed: boolean; reasons: string[]; remove: number } }

/** ติ๊กประเภทธุรกิจของผังบัญชีสำเร็จรูป (ติ๊กได้หลายแบบ · เลขบัญชีไม่ซ้ำกัน — HANDOFF 347) */
export function ChartPacksPicker({ value, onChange, disabled }: { value: PackKey[]; onChange: (v: PackKey[]) => void; disabled?: boolean }) {
  const flip = (k: PackKey, on: boolean) => onChange(CHART_PACKS.map((p) => p.key).filter((x) => (x === k ? on : value.includes(x))));
  return (
    <div className="pack-picker" role="group" aria-label="ประเภทธุรกิจของผังบัญชี">
      {CHART_PACKS.map((p) => (
        <label key={p.key} className={cx('pack', value.includes(p.key) && 'on')}>
          <input type="checkbox" checked={value.includes(p.key)} disabled={disabled} onChange={(e) => flip(p.key, e.target.checked)} />
          <span><b>{p.th}</b><small>{p.hint}</small></span>
        </label>
      ))}
    </div>
  );
}

/**
 * ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ (หน้าผังบัญชี · HANDOFF 347)
 * เพิ่มชุดบัญชี: เลือกบัญชีที่ยังไม่มีเพิ่มเข้าผังของบริษัท + เติมชื่อภาษาอังกฤษจากชื่อไทยที่ตรงกัน (ใช้ได้ตลอด)
 * เปลี่ยนผังทั้งชุด: เฉพาะบริษัทที่ยังไม่มีรายการบันทึก เอกสาร หรือยอดยกมา
 */
export function ChartTemplateDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const can = useCan('GL.ACC');
  const [packs, setPacks] = useState<PackKey[]>(['TRADE']);
  const key = [...packs].sort().join(',');
  const tpl = useQuery({ queryKey: ['chart-pack-preview', key], queryFn: () => api.get<Tpl>(`/api/v1/gl/chart-packs/preview?packs=${key}`), enabled: packs.length > 0, staleTime: 0 });
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [q, setQ] = useState('');
  const [fill, setFill] = useState(true);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (tpl.data?.accounts ?? []).filter((a) => (!onlyMissing || !a.exists) && (!s || a.no.includes(s) || a.th.toLowerCase().includes(s) || (a.en ?? '').toLowerCase().includes(s)));
  }, [tpl.data, onlyMissing, q]);
  const toggle = (no: string, on: boolean) => setPick((p) => { const n = new Set(p); if (on) n.add(no); else n.delete(no); return n; });
  const missingNos = (tpl.data?.accounts ?? []).filter((a) => !a.exists && !a.control && a.fits_mask).map((a) => a.no);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['accounts'] }); qc.invalidateQueries({ queryKey: ['chart-pack-preview'] }); qc.invalidateQueries({ queryKey: ['default-accounts'] }); };
  const apply = async () => {
    if (busy || !can('add') || !packs.length || (!pick.size && !fill)) return;
    setErr(null); setBusy(true);
    try {
      const r = await api.post<{ added: string[]; filled: number }>('/api/v1/gl/chart-packs/add', { packs, add: [...pick], fill_english: fill });
      toast(`เพิ่ม ${r.added.length} บัญชี · เติมชื่อภาษาอังกฤษ ${r.filled} บัญชี`);
      refresh(); setPick(new Set());
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const replace = async () => {
    if (busy || !can('delete') || !packs.length) return;
    setErr(null); setBusy(true);
    try {
      const r = await api.post<{ accounts: number; added: number; updated: number; removed: number; remapped: number }>('/api/v1/gl/chart-packs/replace', { packs });
      toast(`เปลี่ยนผังบัญชีทั้งชุดแล้ว — ${r.accounts} บัญชี (เพิ่ม ${r.added} · ปรับชื่อ ${r.updated} · ลบ ${r.removed})`);
      refresh(); setAsk(false); onClose();
    } catch (e) { setErr(e); setAsk(false); } finally { setBusy(false); }
  };
  useHotkeys({ F9: apply }, []);
  const missing = tpl.data?.accounts.filter((a) => !a.exists).length ?? 0;
  const rep = tpl.data?.replace;
  const names = (p: PackKey[]) => p.map((k) => CHART_PACKS.find((x) => x.key === k)?.th ?? k).join(' + ');
  return (
    <Modal title="ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ" size="wide" onClose={onClose}
      footer={ask ? <>
        <span className="warn-text" style={{ marginRight: 'auto' }}>เปลี่ยนผังทั้งชุดเป็น <b>{names(packs)}</b> ({tpl.data?.accounts.length} บัญชี) — บัญชีเดิมที่ไม่มีในผังใหม่ {rep?.remove ?? 0} บัญชีจะถูกลบ · ข้อมูลที่ใช้บัญชีนั้นย้ายไปบัญชีที่ทำหน้าที่เดียวกัน</span>
        <button onClick={() => setAsk(false)}>ไม่เปลี่ยน</button>
        <button className="danger" disabled={busy} onClick={replace}>ยืนยันเปลี่ยนผังทั้งชุด</button>
      </> : <>
        <label className="check" style={{ marginRight: 'auto' }}><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> เติมชื่อภาษาอังกฤษให้บัญชีที่ชื่อไทยตรงกันและยังไม่มีชื่ออังกฤษ ({tpl.data?.english_fillable ?? 0} บัญชี)</label>
        <button onClick={onClose}>ปิด <kbd>Esc</kbd></button>
        <button disabled={busy || !can('delete') || !rep?.allowed || !packs.length} title={rep && !rep.allowed ? `เปลี่ยนทั้งชุดไม่ได้: ${rep.reasons.join(' · ')}` : 'แทนผังบัญชีของบริษัทด้วยผังสำเร็จรูปที่ติ๊ก (ก่อนเริ่มใช้งานจริง)'} onClick={() => setAsk(true)}>เปลี่ยนผังทั้งชุด…</button>
        <button className="primary" disabled={busy || !can('add') || !packs.length || (!pick.size && !(fill && tpl.data?.english_fillable))} onClick={apply}>เพิ่ม {pick.size} บัญชีที่เลือก{fill ? ' + เติมชื่ออังกฤษ' : ''} <kbd>F9</kbd></button>
      </>}>
      <ErrorBox error={err ?? tpl.error} />
      <ChartPacksPicker value={packs} onChange={(v) => { setPacks(v); setPick(new Set()); }} disabled={busy} />
      {!packs.length && <p className="err-msg">เลือกประเภทธุรกิจอย่างน้อย 1 แบบ</p>}
      {rep && (rep.allowed
        ? <p className="hint">บริษัทนี้ยังไม่มีรายการบันทึก — เลือก <b>เปลี่ยนผังทั้งชุด</b> เพื่อใช้ผังสำเร็จรูปแทนผังเดิม ({tpl.data?.current_count} บัญชี) ได้ หรือเลือกเพิ่มบางบัญชีด้านล่าง</p>
        : <p className="hint">เปลี่ยนผังทั้งชุดไม่ได้ เพราะ{rep.reasons.join(' · ')} — เพิ่มบัญชีจากชุดที่ติ๊กได้ด้านล่าง หรือแก้ทีละบัญชีที่หน้าผังบัญชี</p>)}
      <div className="toolbar">
        <input type="search" placeholder="ค้นหาเลขที่ ชื่อไทย หรือชื่ออังกฤษ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาบัญชีในผังสำเร็จรูป" />
        <label><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} style={{ width: 'auto' }} /> เฉพาะที่ยังไม่มีในผังของบริษัท ({missing})</label>
        {!!missingNos.length && <button className="link" onClick={() => setPick(pick.size === missingNos.length ? new Set() : new Set(missingNos))}>{pick.size === missingNos.length ? 'ไม่เลือกทั้งหมด' : `เลือกทั้งหมดที่ยังไม่มี (${missingNos.length})`}</button>}
      </div>
      <p className="hint">เลือกบัญชีย่อยที่ต้องการ บัญชีคุมที่ยังไม่มีจะเพิ่มให้อัตโนมัติ · ผังสำเร็จรูปไม่มีข้อมูลของกิจการใด — บัญชีเงินฝากใช้ชื่อ "บัญชีหลัก" แก้เป็นธนาคารของท่านได้ที่หน้าผังบัญชี{tpl.data?.mask ? ` · รูปแบบเลขบัญชีของบริษัท ${tpl.data.mask}` : ''}</p>
      <div className="table-wrap tall">
        <table className="grid">
          <thead><tr><th style={{ width: 36 }} /><th style={{ width: 100 }}>เลขที่บัญชี</th><th>ชื่อบัญชี (ไทย)</th><th>Account Name (English)</th><th style={{ width: 90 }}>หมวด</th><th style={{ width: 70 }}>ประเภท</th><th style={{ width: 120 }}>ในผังบริษัท</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.no} className={cx(a.control && 'ctl')}>
                <td className="c">{!a.exists && <input type="checkbox" style={{ width: 'auto' }} disabled={!a.fits_mask} checked={pick.has(a.no)} onChange={(e) => toggle(a.no, e.target.checked)} aria-label={`เลือก ${a.no}`} />}</td>
                <td className="mono">{a.no}</td>
                <td style={{ paddingLeft: 8 + (a.level - 1) * 14 }}>{a.control ? <b>{a.th}</b> : a.th}</td>
                <td className="muted">{a.en}</td>
                <td>{GROUP_TH[a.group]}</td><td>{a.control ? 'คุม' : 'ย่อย'}</td>
                <td>{a.exists ? (a.same_name ? <Pill tone="n">มีแล้ว</Pill> : <Pill tone="c">เลขนี้ใช้ชื่ออื่น</Pill>) : !a.fits_mask ? <Pill tone="x">ไม่ตรงรูปแบบ</Pill> : ''}</td>
              </tr>
            ))}
            {tpl.data && !rows.length && <tr><td colSpan={7} className="empty">{onlyMissing ? 'ผังของบริษัทมีบัญชีครบตามผังสำเร็จรูปที่ติ๊กแล้ว' : 'ไม่พบ'}</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
