import { sql } from 'kysely';
import { d } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, notFound } from '../../http.js';
import { logActivity } from '../../audit.js';
import { companySettings } from '../../company-template.js';

/**
 * HANDOFF 232 (เจ้าของ 02/12/2569 "ก แยกล็อกกับปิดงวด"): งวดบัญชีมี 3 สถานะ
 *   เปิด → 🔐 ล็อกงวด (is_locked: ห้ามบันทึก/แก้ชั่วคราว ปลดล็อกได้ · สิทธิ์ OT.LOCK แก้ไข)
 *        → 🔒 ปิดงวด (is_closed: ผ่านการตรวจแล้วปิด · สิทธิ์ OT.LOCK รับรอง · เปิดกลับ = สิทธิ์ OT.LOCK ยกเลิก + เหตุผล → กลับเป็นล็อก)
 * ปิดงวดนับเฉพาะปีที่ยังไม่ประมวลผลสิ้นปี (ปีที่ปิดแล้วคงสถานะเดิม) · ยอดยกไปงวดถัดไปเอง (ยอดคำนวณสดจากใบสำคัญ — กติกาข้อ 8) · ปิดงวดใด = ปิดงวดก่อนหน้าที่ยังไม่ปิดด้วย · เปิดกลับงวดใด = เปิดงวดหลังจากนั้นที่ปิดอยู่ด้วย
 * ปีที่ประมวลผลสิ้นปีแล้ว: ปลดล็อก/เปิดงวดที่ปิดแล้วไม่ได้ (ต้องเปิดปีกลับก่อน — HANDOFF 176)
 */
type Ctx = { companyId: string; userId: string };
type PeriodRow = { id: string; period_no: number; start_date: string; end_date: string; is_locked: boolean; is_closed: boolean; year_code: string };
export type CloseCheck = { key: string; label: string; ok: boolean; block: boolean; detail: string };

const ymd = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const labelOf = (p: Pick<PeriodRow, 'period_no' | 'year_code'>) => `งวดที่ ${p.period_no} ปี ${p.year_code}`;

async function periodOf(db: Db, companyId: string, id: string): Promise<PeriodRow> {
  const p = (await sql<PeriodRow>`SELECT p.id, p.period_no, p.start_date::text AS start_date, p.end_date::text AS end_date, p.is_locked, p.is_closed, y.code AS year_code
      FROM gl_period p JOIN gl_fiscal_year y ON y.id = p.fiscal_year_id
      WHERE p.id = ${id} AND p.company_id = ${companyId} AND p.deleted_at IS NULL AND y.deleted_at IS NULL`.execute(db)).rows[0];
  if (!p) throw notFound('งวดบัญชี');
  return { ...p, start_date: ymd(p.start_date), end_date: ymd(p.end_date) };
}

/** ปีที่ประมวลผลสิ้นปีแล้วที่มีงวดตั้งแต่ start ไป (ที่เข้าเงื่อนไข) — ใช้ห้ามปลดล็อก/เปิดงวดกลับ */
async function closedYearsFrom(db: Db, companyId: string, start: string, onlyClosedPeriods: boolean) {
  return (await sql<{ code: string }>`SELECT DISTINCT y.code FROM gl_period gp JOIN gl_fiscal_year y ON y.id = gp.fiscal_year_id
      WHERE gp.company_id = ${companyId} AND gp.deleted_at IS NULL AND y.deleted_at IS NULL AND y.status = 'C' AND gp.start_date >= ${start}
        AND ${onlyClosedPeriods ? sql`gp.is_closed` : sql`gp.is_locked`} ORDER BY y.code`.execute(db)).rows.map((r) => r.code);
}
const yearClosedMsg = (codes: string[], what: string) =>
  `ปี ${codes.join(', ')} ประมวลผลสิ้นปีแล้ว — ${what}ในปีนั้นไม่ได้ ถ้าต้องแก้ไขให้เปิดปีกลับก่อนที่ อื่น ๆ › ประมวลผลสิ้นปี (เปิดปีกลับย้อนจากปีล่าสุด)`;

/** ปลดล็อกได้ไหม — งวดที่ปิดงวดแล้วต้องเปิดงวดกลับก่อน (ใช้ใน POST /gl/periods/:id/lock เมื่อ locked=false) */
export async function assertUnlockable(db: Db, companyId: string, start: string) {
  const years = await closedYearsFrom(db, companyId, start, false);
  if (years.length) throw badRequest(`${yearClosedMsg(years, 'ปลดล็อกงวด')} แล้วจึงปลดล็อก`);
  const closed = (await sql<{ period_no: number; year_code: string }>`SELECT p.period_no, y.code AS year_code FROM gl_period p JOIN gl_fiscal_year y ON y.id = p.fiscal_year_id
      WHERE p.company_id = ${companyId} AND p.deleted_at IS NULL AND p.is_closed AND p.start_date >= ${start} ORDER BY p.start_date`.execute(db)).rows;
  if (closed.length)
    throw badRequest(`${closed.map(labelOf).join(', ')} ปิดงวดแล้ว — ปลดล็อกไม่ได้ ต้องกด "เปิดงวดที่ปิดแล้ว" (ผู้มีสิทธิ์ยกเลิกของเมนูปิดงวด พร้อมเหตุผล) ก่อน แล้วจึงปลดล็อก`);
}

/** ตรวจก่อนปิดงวดถึงงวดนี้ — ช่วง = ตั้งแต่งวดแรกที่ยังไม่ปิด ถึงสิ้นงวดนี้ */
export async function closeCheck(db: Db, a: Ctx, id: string) {
  const p = await periodOf(db, a.companyId, id);
  const first = (await sql<{ start: string }>`SELECT min(start_date)::text AS start FROM gl_period WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND NOT is_closed AND end_date <= ${p.end_date} AND fiscal_year_id IN (SELECT id FROM gl_fiscal_year WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND status = 'O')`.execute(db)).rows[0]?.start;
  if (!first) return { period: labelOf(p), from: null, to: p.end_date, periods: 0, checks: [] as CloseCheck[], can_close: false, already_closed: true };
  const from = ymd(first), to = p.end_date;
  const periods = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_period WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND NOT is_closed AND end_date <= ${to} AND fiscal_year_id IN (SELECT id FROM gl_fiscal_year WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND status = 'O')`.execute(db)).rows[0]!.n;
  const settings = await companySettings(db, a.companyId);
  const periodic = settings['ic.posting_method'] === 'PERIODIC';
  const tb = (await sql<{ dr: string; cr: string; bad: number }>`SELECT coalesce(sum(total_debit), 0) AS dr, coalesce(sum(total_credit), 0) AS cr, count(*) FILTER (WHERE total_debit <> total_credit)::int AS bad
      FROM gl_journal WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND doc_status = 'N' AND voucher_date BETWEEN ${from} AND ${to}`.execute(db)).rows[0]!;
  // เกณฑ์เดียวกับประมวลผลสิ้นปี (yearend.ts): เอกสารที่ควรมีใบสำคัญแต่ไม่มี
  const unposted = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_header h WHERE h.company_id = ${a.companyId} AND h.deleted_at IS NULL AND h.doc_status <> 'C' AND NOT h.is_opening
      AND h.doc_class NOT IN ('QT', 'SO', 'PO', 'BS', 'BR', 'RL', 'DP') ${periodic ? sql`AND h.module <> 'IC'` : sql``} AND h.doc_date BETWEEN ${from} AND ${to}
      AND NOT EXISTS (SELECT 1 FROM gl_journal j WHERE j.source_header_id = h.id AND j.doc_status = 'N' AND j.deleted_at IS NULL)`.execute(db)).rows[0]!.n;
  const assets = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM fa_asset WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND is_depreciable AND method <> '0' AND start_date <= ${to} AND (sold_date IS NULL OR sold_date >= ${from})`.execute(db)).rows[0]!.n;
  const faMissing = assets ? (await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_period p WHERE p.company_id = ${a.companyId} AND p.deleted_at IS NULL AND p.period_no BETWEEN 1 AND 12 AND p.start_date >= ${from} AND p.end_date <= ${to}
      AND NOT EXISTS (SELECT 1 FROM gl_journal j WHERE j.period_id = p.id AND j.source_module = 'FA' AND j.doc_status = 'N' AND j.deleted_at IS NULL)`.execute(db)).rows[0]!.n : 0;
  const checks: CloseCheck[] = [
    { key: 'tb', label: 'ใบสำคัญในช่วงที่จะปิด เดบิตเท่ากับเครดิต', ok: d(tb.dr).eq(tb.cr) && tb.bad === 0, block: true, detail: `เดบิต ${d(tb.dr).toFixed(2)} · เครดิต ${d(tb.cr).toFixed(2)}${tb.bad ? ` · ใบที่ไม่ดุล ${tb.bad} ใบ (รายงาน 5.A.2)` : ''}` },
    { key: 'docs', label: 'เอกสารลงบัญชีครบ', ok: unposted === 0, block: false, detail: unposted ? `เอกสาร ${unposted.toLocaleString()} ใบยังไม่ลงบัญชี (ตรวจที่รายงาน 1.H / 2.G)` : '' },
    ...(assets ? [{ key: 'fa', label: 'คิดค่าเสื่อม-ลงบัญชีครบทุกงวดที่จะปิด', ok: faMissing === 0, block: false, detail: faMissing ? `${faMissing} งวดยังไม่มีใบสำคัญค่าเสื่อม (บัญชี › คิดค่าเสื่อม-ลงบัญชี)` : '' }] : []),
  ];
  return { period: labelOf(p), from, to, periods, checks, can_close: checks.every((c) => c.ok || !c.block), already_closed: false };
}

/** ปิดงวด (ประมวลผล) ถึงงวดนี้ — ข้อที่ต้องผ่าน (block) ไม่ผ่าน = ปิดไม่ได้ · ข้อเตือนผู้ใช้เห็นก่อนยืนยันแล้ว (บันทึกไว้ในประวัติ) */
export async function closePeriods(db: Db, a: Ctx, id: string) {
  const c = await closeCheck(db, a, id);
  if (c.already_closed) throw badRequest(`${c.period} และงวดก่อนหน้าปิดงวดแล้ว`);
  const failed = c.checks.filter((x) => x.block && !x.ok);
  if (failed.length) throw badRequest(`ปิดงวดไม่ได้: ${failed.map((x) => `${x.label} (${x.detail})`).join(' · ')} — แก้ให้ผ่านก่อนแล้วปิดงวดอีกครั้ง`);
  const r = await db.updateTable('gl_period')
    .set({ is_closed: true, closed_by: a.userId, closed_at: sql`now()` as never, is_locked: true,
      locked_by: sql`coalesce(locked_by, ${a.userId}::uuid)` as never, locked_at: sql`coalesce(locked_at, now())` as never })
    .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('is_closed', '=', false).where('end_date', '<=', c.to).where('start_date', '>=', c.from!)
    .where('fiscal_year_id', 'in', db.selectFrom('gl_fiscal_year').select('id').where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('status', '=', 'O')).executeTakeFirst();
  await logActivity(db, a, { module: 'GL', action: 'PERIOD_CLOSE', table: 'gl_period', rowId: id,
    detail: { from: c.from, until: c.to, warnings: c.checks.filter((x) => !x.ok).map((x) => `${x.label}: ${x.detail}`) } });
  return { changed: Number(r.numUpdatedRows) };
}

/** เปิดงวดที่ปิดแล้ว (งวดนี้และงวดหลังจากนั้นที่ปิดอยู่) — ต้องมีเหตุผล · กลับเป็น "ล็อก" (ปลดล็อกเป็นอีกขั้น) */
export async function reopenPeriods(db: Db, a: Ctx, id: string, reason: string) {
  const p = await periodOf(db, a.companyId, id);
  const years = await closedYearsFrom(db, a.companyId, p.start_date, true);
  if (years.length) throw badRequest(`${yearClosedMsg(years, 'เปิดงวดที่ปิดแล้ว')} แล้วจึงเปิดงวด`);
  const r = await db.updateTable('gl_period').set({ is_closed: false, closed_by: null, closed_at: null })
    .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('is_closed', '=', true).where('start_date', '>=', p.start_date).executeTakeFirst();
  if (!Number(r.numUpdatedRows)) throw badRequest(`${labelOf(p)} ยังไม่ได้ปิดงวด`);
  await logActivity(db, a, { module: 'GL', action: 'PERIOD_REOPEN', table: 'gl_period', rowId: id, detail: { from: p.start_date, reason } });
  return { changed: Number(r.numUpdatedRows) };
}
