-- 0103 แนวทางลงบัญชีที่ผู้ใช้สอน สำหรับ AI อ่านบิล (เจ้าของ 12/12/2569)
-- gl_account_rule: แนวทางลงบัญชีที่ผู้ใช้สอน (เจ้าของ 12/12/2569 "ให้ผู้ใช้สอนการลงบัญชีตัวอย่างไว้ให้ … ระบบจะได้เรียนรู้ของแต่ละบริษัท") — AI อ่านบิล: ผู้ขาย/คำในรายการ → เลขที่บัญชี ใช้ก่อนประวัติการลงบัญชีและ AI · แยกตามบริษัท  [Express: (ใหม่)]
CREATE TABLE gl_account_rule (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  match_type char(1) NOT NULL CHECK (match_type IN ('T','N','K')),
  match_text varchar(120) NOT NULL,
  account_id uuid NOT NULL,
  note varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_account_rule IS 'แนวทางลงบัญชีที่ผู้ใช้สอน (เจ้าของ 12/12/2569 "ให้ผู้ใช้สอนการลงบัญชีตัวอย่างไว้ให้ … ระบบจะได้เรียนรู้ของแต่ละบริษัท") — AI อ่านบิล: ผู้ขาย/คำในรายการ → เลขที่บัญชี ใช้ก่อนประวัติการลงบัญชีและ AI · แยกตามบริษัท | Express: (ใหม่)';
COMMENT ON COLUMN gl_account_rule.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_account_rule.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_account_rule.match_type IS 'T=เลขผู้เสียภาษีผู้ขาย N=ชื่อผู้ขายมีคำนี้ K=รายการในบิลมีคำนี้';
COMMENT ON COLUMN gl_account_rule.match_text IS 'เลขผู้เสียภาษี 13 หลัก หรือคำที่ค้นหา (ไม่สนตัวพิมพ์เล็ก/ใหญ่)';
COMMENT ON COLUMN gl_account_rule.account_id IS 'บัญชีที่ลง (เดบิต)';
COMMENT ON COLUMN gl_account_rule.note IS 'หมายเหตุ เช่น ชื่อผู้ขายตอนสอน';
COMMENT ON COLUMN gl_account_rule.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_account_rule.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_account_rule.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_account_rule.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_account_rule.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_account_rule.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_account_rule.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_account_rule_company_match_type_match_text ON gl_account_rule (company_id, match_type, match_text) WHERE deleted_at IS NULL;

ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_company_id ON gl_account_rule (company_id);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_account_id ON gl_account_rule (account_id);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_created_by ON gl_account_rule (created_by);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_updated_by ON gl_account_rule (updated_by);
CREATE TRIGGER trg_gl_account_rule_ver BEFORE UPDATE ON gl_account_rule FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_account_rule_rid BEFORE INSERT ON gl_account_rule FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- company data: visible only to the selected company (as 0102)
ALTER TABLE gl_account_rule ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON gl_account_rule TO buddy_app;
  CREATE POLICY buddy_company ON gl_account_rule TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
