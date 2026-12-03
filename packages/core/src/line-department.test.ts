import { describe, expect, it } from 'vitest';
import { departmentForBranch, fillLineDepartments, userPickedDept, type DeptLine } from './line-department.js';

const DEPTS = [
  { id: 'd00', code: '00', name_th: 'สำนักงานใหญ่', status: 'A' },
  { id: 'd01', code: '01', name_th: 'ฝ่ายบริหาร', status: 'A' },
  { id: 'dHO', code: 'HO', name_th: 'Head office', status: 'A' },
  { id: 'dBN', code: 'BN', name_th: 'สาขาบางนา', status: 'I' },
];
const HO = { id: 'b1', code: '00000', name: 'สำนักงานใหญ่', is_head_office: true };
const BN = { id: 'b2', code: 'BN', name: 'สาขาบางนา', is_head_office: false };

describe('แผนกรายบรรทัดเติมให้เอง (เจ้าของ 03/12/2569)', () => {
  it('maps a branch to a department: same code first, then same name, then the head-office department; inactive ignored', () => {
    expect(departmentForBranch({ id: 'x', code: 'HO', name: 'สำนักงานใหญ่', is_head_office: true }, DEPTS)).toBe('dHO');   // รหัสตรงก่อนชื่อ
    expect(departmentForBranch(HO, DEPTS)).toBe('d00');                                                                    // ชื่อตรง
    expect(departmentForBranch({ ...HO, name: 'สำนักงานใหญ่ (กรุงเทพ)', code: '00000' }, DEPTS.filter((d) => d.id !== 'dHO'))).toBe('d00');   // สนญ. ชื่อไม่ตรง
    expect(departmentForBranch({ ...HO, name: 'Main', code: 'M1' }, [{ id: 'h', code: 'hq', name_th: 'Main office' }])).toBe('h');
    expect(departmentForBranch(BN, DEPTS)).toBeNull();                                                                     // แผนก BN ไม่ใช้งาน
    expect(departmentForBranch(null, DEPTS)).toBeNull();
    expect(departmentForBranch(HO, [])).toBeNull();
  });

  type L = DeptLine & { acc?: boolean };
  const opt = (branchDept: string | null, extra: Partial<{ defaultDept: string | null; companyUsesDept: boolean }> = {}) =>
    ({ branchDept, companyUsesDept: true, needsDept: (l: L) => !!l.acc, ...extra });

  it('new lines: branch department → previous line → default', () => {
    const ls: L[] = [{ department_id: null }, { department_id: null }];
    expect(fillLineDepartments(ls, opt('d00'))).toEqual([{ department_id: 'd00', dept_auto: true }, { department_id: 'd00', dept_auto: true }]);
    // สาขาไม่มีแผนกคู่ → บรรทัดก่อนหน้า
    expect(fillLineDepartments([{ department_id: 'd01', dept_auto: false }, { department_id: null }] as L[], opt(null)))
      .toEqual([{ department_id: 'd01', dept_auto: false }, { department_id: 'd01', dept_auto: true }]);
    // ไม่มีทั้งสองอย่าง → ค่าเริ่มต้นของประเภทเอกสาร
    expect(fillLineDepartments([{ department_id: null }] as L[], opt(null, { defaultDept: 'd01' }))).toEqual([{ department_id: 'd01', dept_auto: true }]);
    // ไม่มีอะไรเลย → ว่างไว้ (ยังเป็นบรรทัดใหม่ เติมได้ภายหลัง)
    const none = [{ department_id: null }] as L[];
    expect(fillLineDepartments(none, opt(null))).toBe(none);
  });

  it('never overwrites what the user picked (incl. "not specified"), saved lines, or template values', () => {
    const ls: L[] = [{ department_id: 'd01', dept_auto: false }, { ...userPickedDept(null) }, { department_id: 'd01' }];
    expect(fillLineDepartments(ls, opt('d00'))).toBe(ls);
  });

  it('branch change: auto-filled lines follow, user-picked lines stay; a branch without a department keeps the value', () => {
    const ls: L[] = [{ department_id: 'd00', dept_auto: true }, { department_id: 'd01', dept_auto: false }, { department_id: 'd00', dept_auto: true }];
    expect(fillLineDepartments(ls, opt('dHO')).map((l) => l.department_id)).toEqual(['dHO', 'd01', 'dHO']);
    expect(fillLineDepartments(ls, opt(null))).toBe(ls);
  });

  it('company not using departments: fill only lines whose account needs one', () => {
    const ls: L[] = [{ department_id: null }, { department_id: null, acc: true }];
    expect(fillLineDepartments(ls, opt('d00', { companyUsesDept: false }))).toEqual([{ department_id: null }, { department_id: 'd00', dept_auto: true, acc: true }]);
  });

  it('returns the same array when nothing changes (safe inside setState)', () => {
    const ls: L[] = [{ department_id: 'd00', dept_auto: true }];
    expect(fillLineDepartments(ls, opt('d00'))).toBe(ls);
  });
});
