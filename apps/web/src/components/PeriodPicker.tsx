import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDate } from '@buddy/core';
import { api, type FiscalYear } from '../api';
import { useSession } from '../session';

export function useYears() {
  return useQuery({ queryKey: ['periods'], queryFn: () => api.get<FiscalYear[]>('/api/v1/gl/periods') });
}

/** ปีบัญชีที่ควรเปิดเป็นค่าเริ่มต้น: ปีของวันทำการ (ปีที่เลือกทำงาน — แม้ยังไม่มีใบสำคัญ · เจ้าของ 02/12/2569 HANDOFF 232) ·
 *  วันทำการไม่อยู่ในปีบัญชีใด = ปีล่าสุดที่มีรายการ */
export function defaultYear(years: FiscalYear[] | undefined, workDate?: string | null) {
  if (!years?.length) return undefined;
  const wd = workDate ?? new Date().toISOString().slice(0, 10);
  const cur = years.find((y) => y.start_date <= wd && y.end_date >= wd);
  return cur ?? years.filter((y) => y.journal_count > 0).at(-1) ?? years.at(-1);
}

/** HANDOFF 232: หน้ารายงานเริ่มใหม่ที่ปีบัญชีที่ทำงานเมื่อเปลี่ยนปีทำงาน (แถบบน) — ล้างช่วงวันที่ใน URL ของปีเดิม แล้วสร้างหน้าใหม่ (รายงานอ่านอย่างเดียว ไม่มีข้อมูลค้าง) */
export function WorkYearScope({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const wd = me?.work_date ?? '';
  const key = me?.fiscal_years?.find((y) => y.start_date <= wd && y.end_date >= wd)?.id ?? wd.slice(0, 4);
  const last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    const q = new URLSearchParams(loc.search);
    let dropped = false;
    for (const k of ['from', 'to', 'as_of', 'end', 'year']) if (q.has(k)) { q.delete(k); dropped = true; }
    if (dropped) nav({ pathname: loc.pathname, search: q.toString() ? `?${q}` : '' }, { replace: true });
  }, [key, loc.pathname, loc.search, nav]);
  return <Fragment key={key}>{children}</Fragment>;
}

/** เลือกปีบัญชี + งวดเริ่ม–สิ้นสุด (แบบหน้าจอเลือกขอบเขตรายงานของ Express S-RP-01)
 *  เจ้าของ 11/12/2569: ช่องงวดแสดงเป็นวันที่ — เริ่ม = วันแรกของงวด ถึง = วันสุดท้ายของงวด (เดิม "12. ธ.ค. 2025" อ่านเป็นวันที่ 12) */
export function PeriodRange({ value, onChange, single }: { value: { from: string; to: string }; onChange: (v: { from: string; to: string }) => void; single?: boolean }) {
  const years = useYears();
  const { me } = useSession();
  const ys = me?.company?.year_system ?? 'B';
  const year = years.data?.find((y) => y.start_date <= value.to && y.end_date >= value.to) ?? defaultYear(years.data, me?.work_date);
  useEffect(() => {
    if (!value.from && year) onChange({ from: year.start_date, to: year.end_date });
  }, [year, value.from, onChange]);
  if (!years.data) return null;
  const visible = years.data.filter((y) => y.journal_count > 0 || y.status === 'O');
  return (
    <span className="inline period-range">
      ปี
      <select value={year?.id ?? ''} onChange={(e) => { const y = years.data!.find((x) => x.id === e.target.value)!; onChange({ from: single ? y.start_date : y.start_date, to: y.end_date }); }}>
        {visible.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
      </select>
      {!single && <>
        งวด
        <select value={value.from} onChange={(e) => onChange({ from: e.target.value, to: value.to < e.target.value ? e.target.value : value.to })}>
          {year?.periods.map((p) => <option key={p.id} value={p.start_date}>{`${formatDate(p.start_date, ys)} (งวด ${p.period_no})`}</option>)}
        </select>
        ถึง
      </>}
      <select value={value.to} onChange={(e) => onChange({ from: value.from > e.target.value ? (year?.periods.find((p) => p.end_date === e.target.value)?.start_date ?? value.from) : value.from, to: e.target.value })}>
        {year?.periods.map((p) => <option key={p.id} value={p.end_date}>{single ? `${formatDate(p.end_date, ys)} (สิ้นงวด ${p.period_no})` : `${formatDate(p.end_date, ys)} (งวด ${p.period_no})`}</option>)}
      </select>
    </span>
  );
}
