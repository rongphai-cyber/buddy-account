import { sql, type RawBuilder } from 'kysely';

/**
 * กติกาเดียวของ "ยอดตัดหนี้ที่นับ" — ใช้ร่วมกันโดย 1.A/2.A ลูกหนี้/เจ้าหนี้คงค้าง ณ วันที่ (parties.ts) และ 1.9/2.9 รับ/จ่ายชำระหนี้ (settle-detail.ts, HANDOFF 217)
 * ตรงกับ v_ar_outstanding / v_ap_outstanding: รายการตัดไม่ถูกลบ · ใบรับ/จ่ายชำระ (หรือใบสำคัญ JV ที่ตัดหนี้ ข้อมูลจาก Express) ไม่ยกเลิก
 * วันที่ของการตัด = วันที่ใบรับ/จ่ายชำระ (ใบสำคัญ = วันที่ใบสำคัญ) · ลำดับในวันเดียวกัน = เลขที่ (COLLATE "C")
 * ชื่อแฝง: x = doc_settlement · pay = ใบรับ/จ่ายชำระ · j = ใบสำคัญ
 */
export const SETTLED_FROM = sql`doc_settlement x LEFT JOIN doc_header pay ON pay.id = x.payment_header_id LEFT JOIN gl_journal j ON j.id = x.payment_journal_id`;
export const SETTLED_LIVE = sql`x.deleted_at IS NULL AND coalesce(pay.doc_status, 'N') <> 'C' AND coalesce(j.doc_status, 'N') <> 'C'`;
export const SETTLED_DATE = sql`coalesce(pay.doc_date, j.voucher_date)`;
export const SETTLED_KEY = sql`(coalesce(pay.doc_no, j.voucher_no) COLLATE "C")`;

/** ยอดที่ตัดแล้วของบิลหนึ่งใบ ถึงวันที่ asOf (ยอดบวกตามรายการตัด — ผู้เรียกกลับเครื่องหมายใบลดหนี้เอง) */
export const settledAsOf = (invoiceId: RawBuilder<unknown>, asOf: string) =>
  sql`coalesce((SELECT sum(x.amount) FROM ${SETTLED_FROM} WHERE x.invoice_header_id = ${invoiceId} AND ${SETTLED_LIVE} AND ${SETTLED_DATE} <= ${asOf}), 0)`;

/** ยอดที่ตัดบิลนี้ก่อนเอกสาร (วันที่, เลขที่) — ใบที่ยกเลิกไม่นับ */
export const settledBefore = (invoiceId: RawBuilder<unknown>, date: RawBuilder<unknown>, docNo: RawBuilder<unknown>) =>
  sql`coalesce((SELECT sum(x.amount) FROM ${SETTLED_FROM} WHERE x.invoice_header_id = ${invoiceId} AND ${SETTLED_LIVE} AND (${SETTLED_DATE}, ${SETTLED_KEY}) < (${date}, (${docNo} COLLATE "C"))), 0)`;
