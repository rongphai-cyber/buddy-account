-- 0094 แยก "ล็อกงวด" กับ "ปิดงวด (ประมวลผล)" (HANDOFF 232 · เจ้าของ 02/12/2569 "ก แยกล็อกกับปิดงวด")
-- ล็อกงวด (is_locked เดิม) = ห้ามบันทึก/แก้ไขชั่วคราว ปลดล็อกได้ · ปิดงวด (is_closed ใหม่) = ผ่านการตรวจแล้วปิด เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล
-- งวดที่ปิดงวดแล้วต้องล็อกเสมอ (ทริกเกอร์ gl_check_period_open ใช้ is_locked เหมือนเดิม) · งวดเดิมทั้งหมด = ยังไม่ปิดงวด (ล็อกคงเดิม)
ALTER TABLE gl_period ADD COLUMN is_closed boolean DEFAULT false NOT NULL CHECK (NOT is_closed OR is_locked);
ALTER TABLE gl_period ADD COLUMN closed_by uuid;
ALTER TABLE gl_period ADD COLUMN closed_at timestamptz;
COMMENT ON COLUMN gl_period.is_locked IS 'ล็อกงวด ห้ามบันทึก/แก้ไข (ปลดล็อกได้ · งวดที่ปิดงวดแล้วล็อกเสมอ) [Express: ISPRD.LOCKn]';
COMMENT ON COLUMN gl_period.locked_by IS 'ผู้ล็อกงวด';
COMMENT ON COLUMN gl_period.locked_at IS 'เวลาที่ล็อกงวด';
COMMENT ON COLUMN gl_period.is_closed IS 'ปิดงวด (ประมวลผล) แล้ว — เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล (เจ้าของ 02/12/2569 HANDOFF 232)';
COMMENT ON COLUMN gl_period.closed_by IS 'ผู้ปิดงวด (ประมวลผล)';
COMMENT ON COLUMN gl_period.closed_at IS 'เวลาที่ปิดงวด (ประมวลผล)';
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_closed_by FOREIGN KEY (closed_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_closed_by ON gl_period (closed_by);
