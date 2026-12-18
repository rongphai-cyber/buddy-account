import { sql } from 'kysely';
import { fiscalYearBe } from '@buddy/core';
import type { Db } from '../db.js';

/**
 * จำนวนเอกสาร/ใบสำคัญแยกตามปีบัญชีของแต่ละบริษัท (เจ้าของ 15/12/2569: "ข้อมูลเอกสาร ขอฐานข้อมูลแต่ละปี … ผู้ดูแลระบบของแต่ลูกค้าก็น่าจะมีข้อมูลนี้เหมือนกัน
 * เพื่อจะได้ดูว่าบริษัทฯ ที่รับผิดชอบมีกี่รายการเอกสาร ที่ลงบัญชีไป")
 * ใช้ที่ ศูนย์ผู้ให้บริการ › ลูกค้า › บริษัท และ แผงควบคุม › บริษัททั้งหมด (ผู้ดูแลของลูกค้า) — ผู้เรียกส่งเฉพาะรหัสบริษัทที่ผ่านการตรวจลูกค้าแล้ว
 * นับจำนวนอย่างเดียว (HANDOFF 204): ไม่อ่านเลขที่ ยอดเงิน คู่ค้า · รวมข้อมูลที่ย้ายมาจากโปรแกรมเดิม · ไม่นับที่ยกเลิก (C) ร่าง (D) และที่ลบแล้ว
 * ปี = ปีบัญชีของบริษัทที่ครอบวันที่เอกสาร/วันที่ใบสำคัญ · ไม่มีปีบัญชีครอบ (ยังไม่เปิดปี) = ปีปฏิทิน (in_fiscal_year false) · ชื่อปีเป็น พ.ศ. เสมอ
 */
export interface YearCount { year: string; start: string; end: string; in_fiscal_year: boolean; docs: number; vouchers: number }

export async function companyYearCounts(db: Db, companyIds: string[]): Promise<Map<string, YearCount[]>> {
  const out = new Map<string, YearCount[]>();
  if (!companyIds.length) return out;
  const rows = (await sql<{ c: string; code: string | null; s: string; e: string; fy: boolean; docs: number; vouchers: number }>`
    WITH d AS (
      SELECT company_id, doc_date AS dt, count(*)::int AS docs, 0 AS vouchers FROM doc_header
       WHERE company_id = ANY(${companyIds}::uuid[]) AND deleted_at IS NULL AND doc_status NOT IN ('C', 'D') GROUP BY company_id, doc_date
      UNION ALL
      SELECT company_id, voucher_date, 0, count(*)::int FROM gl_journal
       WHERE company_id = ANY(${companyIds}::uuid[]) AND deleted_at IS NULL AND doc_status <> 'C' GROUP BY company_id, voucher_date)
    SELECT d.company_id::text AS c, y.code,
           to_char(coalesce(y.start_date, make_date(extract(year FROM d.dt)::int, 1, 1)), 'YYYY-MM-DD') AS s,
           to_char(coalesce(y.end_date, make_date(extract(year FROM d.dt)::int, 12, 31)), 'YYYY-MM-DD') AS e,
           (y.id IS NOT NULL) AS fy, sum(d.docs)::int AS docs, sum(d.vouchers)::int AS vouchers
      FROM d LEFT JOIN LATERAL (
        SELECT f.id, f.code, f.start_date, f.end_date FROM gl_fiscal_year f
         WHERE f.company_id = d.company_id AND f.deleted_at IS NULL AND d.dt BETWEEN f.start_date AND f.end_date ORDER BY f.start_date LIMIT 1) y ON true
     GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 3 DESC`.execute(db)).rows;
  for (const r of rows) {
    const list = out.get(r.c) ?? [];
    list.push({ year: fiscalYearBe({ code: r.fy ? r.code ?? undefined : undefined, end_date: r.e }), start: r.s, end: r.e, in_fiscal_year: !!r.fy, docs: Number(r.docs), vouchers: Number(r.vouchers) });
    out.set(r.c, list);
  }
  return out;
}
