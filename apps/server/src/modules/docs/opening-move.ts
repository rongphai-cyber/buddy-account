import { sql } from 'kysely';
import type { Db } from '../../db.js';
import type { AuthContext } from '../../http.js';
import { logActivity } from '../../audit.js';
import { partyNameSql } from './party-name.js';

/**
 * HANDOFF 223: บิลค้างที่ลงวันที่ก่อนวันเริ่มใช้โปรแกรมเป็น "ลูกหนี้/เจ้าหนี้คงค้าง-ยกมา" ไม่ใช่เอกสารขาย/ซื้อของปีเก่า
 * (เจ้าของ 30/11/2569: ลูกหนี้/เจ้าหนี้ที่ยกมาจากปีบัญชีอื่น ควรอยู่ที่ ลูกหนี้/เจ้าหนี้คงค้าง-ยกมา ไม่ควรอยู่ในเอกสารขายหรือซื้อ)
 *
 * ย้ายได้เฉพาะบิลที่ "มีแต่ยอดเงิน" แบบที่ Express เก็บบิลยกมา: ไม่มีใบสำคัญที่ยังใช้งาน ไม่มีรายการภาษีซื้อ/ขาย/หัก ณ ที่จ่าย ไม่มีบรรทัดรายการ
 * — ย้ายแล้วงบ แฟ้มภาษี สต๊อกของปีเก่าไม่เปลี่ยน · การรับ/จ่ายชำระที่ตัดบิลไว้ (รวม MIG-ADJ) ติดไปกับบิลและยังนับยอดเหมือนเดิม
 * ใช้ทั้งตัวย้ายข้อมูลจาก Express (ตอนนำเข้า) และปุ่มย้ายที่หน้าจอคงค้าง-ยกมา (บริษัทที่นำเข้าไปแล้ว)
 */
export const MOVABLE = {
  IV: { module: 'AR', partyCol: 'customer_id', partyTbl: 'md_customer', view: 'v_ar_outstanding' },
  RR: { module: 'AP', partyCol: 'supplier_id', partyTbl: 'md_supplier', view: 'v_ap_outstanding' },
} as const;
export type MovableClass = keyof typeof MOVABLE;

/** วันเริ่มใช้โปรแกรม = วันเริ่มปีบัญชีแรกที่ยังไม่ปิด */
export async function startDate(db: Db, companyId: string) {
  const y = await db.selectFrom('gl_fiscal_year').select('start_date').where('company_id', '=', companyId).where('deleted_at', 'is', null).where('status', '<>', 'C').orderBy('start_date').executeTakeFirst();
  return y ? String(y.start_date).slice(0, 10) : null;
}

/** เอกสาร (alias) ไม่มีอะไรผูกกับบัญชี ภาษี หรือสต๊อก — มีแต่ยอดเงิน */
export function amountOnlySql(alias = 'h') {
  const h = sql.raw(alias);
  return sql`NOT EXISTS (SELECT 1 FROM gl_journal j WHERE (j.source_header_id = ${h}.id OR j.id = ${h}.journal_id) AND j.doc_status <> 'C' AND j.deleted_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM tax_vat_entry v WHERE v.header_id = ${h}.id AND v.deleted_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM tax_wht_entry w WHERE w.header_id = ${h}.id AND w.deleted_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM doc_line l WHERE l.header_id = ${h}.id AND l.deleted_at IS NULL)`;
}

export type MoveRow = { id: string; doc_no: string; doc_date: string; party_code: string | null; party_name: string | null; net_amount: string; outstanding: string; period_id: string | null; vat_period_id: string | null };

/** บิลที่ย้ายเป็นยอดยกมาได้ (บริษัทจาก session · สาขาของ session ถ้าเลือกไว้) — ids = จำกัดเฉพาะที่ระบุ */
export async function moveCandidates(db: Db, companyId: string, cls: MovableClass, branchId: string | null, ids?: string[]): Promise<{ start_date: string | null; rows: MoveRow[] }> {
  const start = await startDate(db, companyId);
  if (!start) return { start_date: null, rows: [] };
  const M = MOVABLE[cls];
  const rows = (await sql<MoveRow>`
    SELECT h.id, h.doc_no, h.doc_date::text AS doc_date, p.code AS party_code, ${partyNameSql('h', 'p')} AS party_name, h.net_amount,
           coalesce(o.outstanding, 0) AS outstanding, h.period_id, h.vat_period_id
      FROM doc_header h JOIN ${sql.table(M.partyTbl)} p ON p.id = h.${sql.ref(M.partyCol)} LEFT JOIN ${sql.table(M.view)} o ON o.header_id = h.id
     WHERE h.company_id = ${companyId} AND h.doc_class = ${cls} AND h.module = ${M.module} AND NOT h.is_opening AND h.doc_status <> 'C' AND h.deleted_at IS NULL
       AND h.doc_date < ${start}::date AND ${amountOnlySql('h')}
       ${branchId ? sql`AND h.branch_id = ${branchId}` : sql``} ${ids ? sql`AND h.id = ANY(${ids}::uuid[])` : sql``}
     ORDER BY h.doc_date, h.doc_no`.execute(db)).rows;
  return { start_date: start, rows };
}

/**
 * ย้ายบิลเป็นยอดยกมา (ทรานแซกชันเดียว): is_opening = true · ไม่ผูกงวดบัญชี/งวดภาษี (เหมือนบิลที่คีย์ที่หน้าจอคงค้าง-ยกมา)
 * ตรวจเงื่อนไขใหม่ทุกใบตอนย้าย — ใบที่ไม่เข้าเงื่อนไขแล้ว (ย้ายไปแล้ว ยกเลิก มีใบสำคัญ …) ข้าม · ทำซ้ำได้ (ครั้งที่สอง = 0 ใบ)
 * บันทึก sys_activity_log TO_OPENING รายใบ (ค่าเดิมของงวดอยู่ใน detail)
 */
export async function moveToOpening(db: Db, a: AuthContext & { companyId: string }, cls: MovableClass, ids: string[]) {
  return db.transaction().execute(async (tx) => {
    // ล็อคแถวก่อนตรวจ (กันสองคนกดพร้อมกัน / มีคนรับชำระหรือแก้บิลระหว่างย้าย)
    await sql`SELECT id FROM doc_header WHERE company_id = ${a.companyId} AND id = ANY(${ids}::uuid[]) FOR UPDATE`.execute(tx);
    const { start_date, rows } = await moveCandidates(tx, a.companyId, cls, a.branchId ?? null, ids);
    if (!rows.length) return { moved: 0, start_date, rows };
    // บิลลงวันที่ในปีที่ปิดงวดแล้ว — การย้ายไม่กระทบงบหรือภาษีของงวดนั้น (ตรวจแล้วว่ามีแต่ยอดเงิน)
    await sql`SELECT set_config('app.allow_locked_period', 'on', true)`.execute(tx);
    await tx.updateTable('doc_header').set({ is_opening: true, period_id: null, vat_period_id: null, updated_by: a.userId })
      .where('company_id', '=', a.companyId).where('id', 'in', rows.map((r) => r.id)).execute();
    for (const r of rows) {
      await logActivity(tx, a, { module: MOVABLE[cls].module, action: 'TO_OPENING', docNo: r.doc_no, table: 'doc_header', rowId: r.id,
        detail: { doc_date: r.doc_date, start_date, net_amount: r.net_amount, outstanding: r.outstanding, period_id: r.period_id, vat_period_id: r.vat_period_id } });
    }
    return { moved: rows.length, start_date, rows };
  });
}
