import { sql } from 'kysely';
import type { Db } from '../db.js';
import { logActivity } from '../audit.js';

/**
 * HANDOFF 233 (เจ้าของ 02/12/2569 "ถ้าติ๊กที่สามารถเข้าบริษัทไหนได้แล้วควรจะใช้สิทธิที่เหมือนกันได้เลย และเข้าไปแก้ไขเฉพาะบริษัทเองได้อีกระดับ"):
 * บันทึกผู้ใช้แล้ว บริษัทที่ผู้ใช้เข้าได้ ที่กลุ่มของผู้ใช้ (หรือสิทธิ์เพิ่มเติมของผู้ใช้) ยังไม่มีแถวสิทธิ์เลย = คัดลอกจากบริษัทต้นแบบให้เอง
 *   ต้นแบบ = บริษัทที่กำลังทำงานอยู่ (ถ้ามีสิทธิ์ของกลุ่ม/ผู้ใช้นั้น) ไม่งั้นบริษัทแรก (ตามรหัส) ในรายการที่มีสิทธิ์นั้น
 *   ไม่ทับบริษัทที่เคยตั้งสิทธิ์ไว้แล้ว (แก้เฉพาะบริษัทได้ตามเดิมที่หน้าสิทธิ์รายเมนู) · กลุ่ม ADMIN ใช้ได้ทุกอย่างอยู่แล้ว = ข้าม
 *   ทำในทรานแซกชันเดียวกับการบันทึกผู้ใช้ · บันทึก sys_activity_log PERMISSION_COPY (auto) ทั้งบริษัทปลายทางและบริษัทที่ทำงาน
 */
export type SeededRights = Array<{ company: string; from: string; subject: string }>;

export async function seedRightsForCompanies(
  tx: Db,
  who: { companyId: string | null; userId: string },
  user: { id: string; groupId: string | null },
  companies: string[],
): Promise<SeededRights> {
  if (!companies.length) return [];
  const out: SeededRights = [];
  const subjects: Array<{ type: 'G' | 'U'; id: string; label: string }> = [];
  if (user.groupId) {
    const g = await tx.selectFrom('sys_user_group').select(['code']).where('id', '=', user.groupId).where('deleted_at', 'is', null).executeTakeFirst();
    if (g && g.code !== 'ADMIN') subjects.push({ type: 'G', id: user.groupId, label: `กลุ่ม ${g.code}` });
  }
  subjects.push({ type: 'U', id: user.id, label: 'สิทธิ์เพิ่มเติมของผู้ใช้' });
  const codes = new Map((await tx.selectFrom('sys_company').select(['id', 'code']).where('id', 'in', companies).execute()).map((c) => [c.id, c.code]));
  for (const s of subjects) {
    const have = (await sql<{ company_id: string; n: number }>`SELECT company_id, count(*)::int AS n FROM sys_permission
        WHERE subject_type = ${s.type} AND subject_id = ${s.id}::uuid AND deleted_at IS NULL AND company_id = ANY(${companies}::uuid[]) GROUP BY company_id`.execute(tx)).rows;
    const with_ = new Set(have.map((r) => r.company_id));
    const missing = companies.filter((c) => !with_.has(c));
    if (!with_.size || !missing.length) continue;
    const source = who.companyId && with_.has(who.companyId) ? who.companyId : [...with_].sort((x, y) => (codes.get(x) ?? '').localeCompare(codes.get(y) ?? ''))[0]!;
    for (const t of missing) {
      const r = await sql`INSERT INTO sys_permission (company_id, subject_type, subject_id, menu_id, can_read, can_add, can_edit, can_cancel, can_delete, can_print, can_approve, created_by)
          SELECT ${t}::uuid, subject_type, subject_id, menu_id, can_read, can_add, can_edit, can_cancel, can_delete, can_print, can_approve, ${who.userId}::uuid
          FROM sys_permission WHERE company_id = ${source}::uuid AND subject_type = ${s.type} AND subject_id = ${s.id}::uuid AND deleted_at IS NULL`.execute(tx);
      const rows = Number(r.numAffectedRows ?? 0);
      out.push({ company: codes.get(t) ?? t, from: codes.get(source) ?? source, subject: s.label });
      const detail = { auto: true, from_company: source, from_code: codes.get(source), subject: `${s.type}:${s.label}`, user_id: user.id, rows };
      await logActivity(tx, { companyId: t, userId: who.userId }, { module: 'SEC', action: 'PERMISSION_COPY', docNo: codes.get(source) ?? null, table: 'sys_permission', detail });
    }
  }
  return out;
}
