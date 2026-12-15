/**
 * ปุ่มเลือกช่วงวันที่ด่วน (เจ้าของ 15/12/2569): วันนี้ · เดือนนี้ · เดือนก่อน · ไตรมาสนี้ · ไตรมาสก่อน · ปีนี้ · ปีก่อน · ช่วงเดือน ___ ถึง ___
 * วางคู่กับช่องวันที่ "ตั้งแต่–ถึง" เดิม (ยังพิมพ์/เลือกจากปฏิทินได้เหมือนเดิม) · ปุ่มที่ตรงกับช่วงปัจจุบันเป็นสีเข้ม
 * วันนี้ = วันทำการ · ปี/ไตรมาส = ปีบัญชีของวันทำการ (กติกาใน packages/core/src/range-presets.ts)
 * compact = ช่องเลือกช่องเดียว สำหรับแถบกรองของหน้ารายการที่มีที่น้อย
 */
import { matchPreset, monthChoices, monthLabel, monthSpan, presetRange, rangeMonths, RANGE_PRESETS, todayIso, type DateRange, type RangePresetId } from '@buddy/core';
import { useSession } from './session';
import { cx } from './ui';

export function RangePicks({ from, to, onChange, compact }: { from: string | null | undefined; to: string | null | undefined; onChange: (r: DateRange) => void; compact?: boolean }) {
  const { me } = useSession();
  const wd = me?.work_date ?? todayIso();
  const years = me?.fiscal_years ?? [];
  const ys = me?.company?.year_system ?? 'B';
  const range = { from: from ?? '', to: to ?? '' };
  const cur = range.from && range.to ? matchPreset(range, wd, years) : null;
  const pick = (id: RangePresetId) => onChange(presetRange(id, wd, years));
  if (compact) {
    return (
      <select className="range-picks-sel" value={cur ?? ''} onChange={(e) => { if (e.target.value) pick(e.target.value as RangePresetId); }}
        aria-label="เลือกช่วงวันที่ด่วน" title="เลือกช่วงวันที่ด่วน — แก้ช่องวันที่เองได้เหมือนเดิม">
        <option value="">ช่วงด่วน…</option>
        {RANGE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
    );
  }
  const mm = range.from && range.to ? rangeMonths(range) : null;
  const months = monthChoices(wd, years, range.from && range.to ? range : null);
  return (
    <div className="range-picks" role="group" aria-label="เลือกช่วงวันที่ด่วน">
      {RANGE_PRESETS.map((p) => <button key={p.id} type="button" className={cx('range-pick', cur === p.id && 'on')} aria-pressed={cur === p.id} onClick={() => pick(p.id)}>{p.label}</button>)}
      <span className="range-months">
        <span className="muted">ช่วงเดือน</span>
        <select value={mm?.from ?? ''} aria-label="ตั้งแต่เดือน" onChange={(e) => { const f = e.target.value; if (f) onChange(monthSpan(f, mm?.to && mm.to >= f ? mm.to : f)); }}>
          {!mm && <option value="">เดือน…</option>}
          {months.map((m) => <option key={m} value={m}>{monthLabel(m, ys)}</option>)}
        </select>
        <span>ถึง</span>
        <select value={mm?.to ?? ''} aria-label="ถึงเดือน" onChange={(e) => { const t = e.target.value; if (t) onChange(monthSpan(mm?.from && mm.from <= t ? mm.from : t, t)); }}>
          {!mm && <option value="">เดือน…</option>}
          {months.map((m) => <option key={m} value={m}>{monthLabel(m, ys)}</option>)}
        </select>
      </span>
    </div>
  );
}
