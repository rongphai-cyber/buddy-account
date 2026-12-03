/**
 * แผนกรายบรรทัดเติมให้เอง (เจ้าของ 03/12/2569 · docs/18 ข้อ 3 "แผนกรายบรรทัดเติมให้เอง ไม่ต้องเลือกทุกบรรทัด")
 * "แผนกให้เลือกบันทึกทำให้คีย์ช้าเลย ขอเป็นตั้ง Default ไว้ที่ สำนักงานใหญ่ หรือสาขาไหนที่เลือกคีย์ไว้จากด้านบน"
 *
 * ลำดับการเติม: แผนกของสาขาที่เลือกด้านบนของเอกสาร → แผนกของบรรทัดก่อนหน้า → แผนกค่าเริ่มต้น (ของประเภทเอกสาร ถ้ามี)
 * ไม่ทับค่าที่ผู้ใช้เลือกเอง · เปลี่ยนสาขาด้านบน = บรรทัดที่ยังเป็นค่าเติมอัตโนมัติเปลี่ยนตาม
 *
 * สาขากับแผนกไม่มีช่องเชื่อมกันในฐานข้อมูล → จับคู่จาก รหัสเดียวกัน (สาขา HO ↔ แผนก HO) ก่อน แล้วชื่อเดียวกัน
 * (สาขา "สำนักงานใหญ่" ↔ แผนก "สำนักงานใหญ่") · สำนักงานใหญ่ที่ชื่อไม่ตรง: แผนกที่ชื่อมีคำว่า "สำนักงานใหญ่" หรือรหัส HO/HQ
 */
export interface DeptLite { id: string; code: string; name_th: string; status?: string }
export interface BranchLite { id: string; code: string; name: string; is_head_office?: boolean }

const norm = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** แผนกที่ตรงกับสาขา (เฉพาะแผนกที่ใช้งาน) — ไม่มี = null */
export function departmentForBranch(branch: BranchLite | null | undefined, depts: readonly DeptLite[] | null | undefined): string | null {
  if (!branch || !depts?.length) return null;
  const live = depts.filter((d) => (d.status ?? 'A') === 'A');
  const byCode = live.find((d) => norm(d.code) === norm(branch.code));
  if (byCode) return byCode.id;
  const byName = live.find((d) => norm(d.name_th) === norm(branch.name));
  if (byName) return byName.id;
  if (branch.is_head_office) {
    const ho = live.find((d) => /สำนักงานใหญ่/.test(d.name_th)) ?? live.find((d) => ['ho', 'hq'].includes(norm(d.code)));
    if (ho) return ho.id;
  }
  return null;
}

/**
 * บรรทัดที่ใช้กับตัวเติม:
 * - dept_auto === true  → ค่าเติมอัตโนมัติ (เปลี่ยนตามสาขาได้)
 * - dept_auto === false → ผู้ใช้เลือกเอง/ค่าที่บันทึกไว้/แม่แบบ (ห้ามทับ แม้เป็นค่าว่าง "ไม่ระบุ")
 * - dept_auto ไม่มี     → บรรทัดใหม่ที่ยังไม่ได้เติม
 */
export interface DeptLine { department_id: string | null; dept_auto?: boolean }

export interface FillOptions<L> {
  /** แผนกของสาขาที่เลือกด้านบน (departmentForBranch) */
  branchDept: string | null;
  /** แผนกค่าเริ่มต้น (ของประเภทเอกสาร) ถ้ามี */
  defaultDept?: string | null;
  /** บริษัทใช้แผนก (ตั้งค่า "ใช้แผนก") — ปิด = เติมเฉพาะบรรทัดที่บัญชีต้องระบุแผนก */
  companyUsesDept: boolean;
  /** บัญชีของบรรทัดนี้ต้องระบุแผนก */
  needsDept: (line: L) => boolean;
}

/** เติม/ตามสาขา — คืน array เดิมถ้าไม่มีอะไรเปลี่ยน (ใช้ใน setState ได้โดยไม่วน) */
export function fillLineDepartments<L extends DeptLine>(lines: readonly L[], o: FillOptions<L>): L[] {
  let changed = false;
  const out: L[] = [];
  for (const l of lines) {
    const prev = out.length ? out[out.length - 1]!.department_id : null;
    let next = l;
    if (l.dept_auto === true) {
      // ค่าเติมอัตโนมัติ: ตามแผนกของสาขาปัจจุบัน (สาขาที่ไม่มีแผนกคู่ = คงค่าเดิม)
      if (o.branchDept && l.department_id !== o.branchDept) next = { ...l, department_id: o.branchDept };
    } else if (l.dept_auto === undefined && !l.department_id && (o.companyUsesDept || o.needsDept(l))) {
      const v = o.branchDept ?? prev ?? o.defaultDept ?? null;
      if (v) next = { ...l, department_id: v, dept_auto: true };
    }
    if (next !== l) changed = true;
    out.push(next);
  }
  return changed ? out : (lines as L[]);
}

/** ผู้ใช้เลือกแผนกเองในช่อง (รวมเลือก "ไม่ระบุ") — ไม่ให้ตัวเติมแตะบรรทัดนี้อีก */
export const userPickedDept = (department_id: string | null): DeptLine => ({ department_id, dept_auto: false });
