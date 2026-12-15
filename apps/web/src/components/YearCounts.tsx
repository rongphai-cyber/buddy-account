import { useState } from 'react';
import { formatDate } from '@buddy/core';

/** จำนวนเอกสาร/ใบสำคัญของบริษัทหนึ่งปีบัญชี (server: modules/year-counts.ts) */
export interface YearCount { year: string; start: string; end: string; in_fiscal_year: boolean; docs: number; vouchers: number }

/** แสดงกี่ปีล่าสุดก่อนมีปุ่มดูทั้งหมด */
const YEAR_PEEK = 3;
const n = (v: number) => v.toLocaleString('en-US');

/**
 * เอกสาร/ใบสำคัญแยกตามปีบัญชี (พ.ศ.) ของบริษัทหนึ่ง — ตารางเล็กในช่องของรายการบริษัท (เจ้าของ 15/12/2569)
 * ใช้ที่ ศูนย์ผู้ให้บริการ › ลูกค้า › บริษัท และ เริ่มระบบ › บริษัททั้งหมด · ตัวเลขนับรวมเท่านั้น ไม่มีลิงก์ไปเอกสาร
 * ปีล่าสุดก่อน · เกิน 3 ปี = พับ (ปุ่มดูอีก) · ปีที่บริษัทยังไม่เปิดปีบัญชี = ปีปฏิทิน มีเครื่องหมาย *
 */
export function YearCountsCell({ years }: { years: YearCount[] | undefined }) {
  const [open, setOpen] = useState(false);
  if (!years?.length) return <span className="muted">ยังไม่มีเอกสาร</span>;
  const fold = years.length > YEAR_PEEK + 1;
  const shown = fold && !open ? years.slice(0, YEAR_PEEK) : years;
  const sum = (k: 'docs' | 'vouchers') => years.reduce((s, y) => s + y[k], 0);
  return (
    <div className="year-counts">
      <table>
        <thead><tr><th>ปี (พ.ศ.)</th><th className="r">เอกสาร</th><th className="r">ใบสำคัญ</th></tr></thead>
        <tbody>{shown.map((y) => (
          <tr key={y.start}>
            <td title={y.in_fiscal_year ? `ปีบัญชี ${formatDate(y.start, 'B')} – ${formatDate(y.end, 'B')}` : 'บริษัทยังไม่ได้เปิดปีบัญชีนี้ — นับตามปีปฏิทิน'}>
              {y.year}{!y.in_fiscal_year && <span className="muted">*</span>}</td>
            <td className="r num">{n(y.docs)}</td><td className="r num">{n(y.vouchers)}</td>
          </tr>))}
        </tbody>
        {years.length > 1 && <tfoot><tr><td>รวม {years.length} ปี</td><td className="r num">{n(sum('docs'))}</td><td className="r num">{n(sum('vouchers'))}</td></tr></tfoot>}
      </table>
      {fold && <button type="button" className="linklike year-more" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
        {open ? '▴ ย่อ' : `▾ ดูอีก ${years.length - YEAR_PEEK} ปี`}</button>}
    </div>
  );
}

/** หมายเหตุใต้ตาราง: นับอะไร ไม่นับอะไร */
export const YEAR_COUNTS_NOTE = 'เอกสาร/ใบสำคัญแยกตามปีบัญชีของวันที่เอกสาร (พ.ศ.) — นับจำนวนอย่างเดียว รวมข้อมูลที่ย้ายมาจากโปรแกรมเดิม ไม่นับที่ยกเลิกและที่ลบแล้ว · ใบสำคัญ = รายการที่ลงบัญชีแล้ว (ทั้งจากเอกสารและบันทึกเอง) · * = บริษัทยังไม่ได้เปิดปีบัญชีนั้น นับตามปีปฏิทิน';
