-- 0096 พนักงานขายผูกรหัสพนักงาน WTS-HR + ค่าคอมฯ ที่ WTS-HR จ่ายในใบสำคัญ (HANDOFF 254 ระยะ 2 · เจ้าของ 05/12/2569 "ทำตามที่เสนอ")
-- คอลัมน์ใหม่ว่าง + ตารางใหม่ว่าง · ไม่มีข้อมูลเดิมต้องย้าย
ALTER TABLE md_salesperson ADD COLUMN hr_employee_code varchar(20);
COMMENT ON COLUMN md_salesperson.hr_employee_code IS 'รหัสพนักงานใน WTS-HR (HANDOFF 254 · บริษัทที่ทำเงินเดือนที่ WTS-HR) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือนของ WTS-HR · รหัส 1 รหัสผูกพนักงานขายได้ 1 รหัส';
CREATE UNIQUE INDEX uq_md_salesperson_company_hr_employee_code ON md_salesperson (company_id, hr_employee_code) WHERE deleted_at IS NULL;
-- gl_journal_commission: ค่าคอมฯ ค้างจ่ายที่ระบบเงินเดือนภายนอก (WTS-HR) จ่ายในใบสำคัญนี้ (HANDOFF 254) — ลดยอดค้างจ่ายของพนักงานขาย · ใบสำคัญยกเลิก/ลบ = ไม่นับ  [Express: (ใหม่)]
CREATE TABLE gl_journal_commission (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  journal_id uuid NOT NULL,
  salesperson_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_journal_commission IS 'ค่าคอมฯ ค้างจ่ายที่ระบบเงินเดือนภายนอก (WTS-HR) จ่ายในใบสำคัญนี้ (HANDOFF 254) — ลดยอดค้างจ่ายของพนักงานขาย · ใบสำคัญยกเลิก/ลบ = ไม่นับ | Express: (ใหม่)';
COMMENT ON COLUMN gl_journal_commission.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_journal_commission.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_journal_commission.journal_id IS 'ใบสำคัญ';
COMMENT ON COLUMN gl_journal_commission.salesperson_id IS 'พนักงานขาย';
COMMENT ON COLUMN gl_journal_commission.amount IS 'ค่าคอมฯ ที่จ่าย';
COMMENT ON COLUMN gl_journal_commission.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_journal_commission.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_journal_commission.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_journal_commission.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_journal_commission.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_journal_commission.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_journal_commission.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_journal_commission_journal_salesperson ON gl_journal_commission (journal_id, salesperson_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_gl_journal_commission_company_salesperson ON gl_journal_commission (company_id, salesperson_id);

ALTER TABLE gl_journal_commission ADD CONSTRAINT fk_gl_journal_commission_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_commission_company_id ON gl_journal_commission (company_id);
ALTER TABLE gl_journal_commission ADD CONSTRAINT fk_gl_journal_commission_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_commission_journal_id ON gl_journal_commission (journal_id);
ALTER TABLE gl_journal_commission ADD CONSTRAINT fk_gl_journal_commission_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_commission_salesperson_id ON gl_journal_commission (salesperson_id);
ALTER TABLE gl_journal_commission ADD CONSTRAINT fk_gl_journal_commission_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_commission_created_by ON gl_journal_commission (created_by);
ALTER TABLE gl_journal_commission ADD CONSTRAINT fk_gl_journal_commission_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_commission_updated_by ON gl_journal_commission (updated_by);
CREATE TRIGGER trg_gl_journal_commission_ver BEFORE UPDATE ON gl_journal_commission FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_commission_rid BEFORE INSERT ON gl_journal_commission FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- ข้อมูลของบริษัท: เห็นเฉพาะบริษัทที่เลือก (แบบ 0093)
ALTER TABLE gl_journal_commission ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON gl_journal_commission TO buddy_app;
  CREATE POLICY buddy_company ON gl_journal_commission TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
