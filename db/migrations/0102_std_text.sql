-- 0102 คำอธิบายมาตรฐานต่อหน้าจอ (เจ้าของ 10/12/2569 · แทนการแนะนำคำที่เคยคีย์ทั้งหมด)
-- md_std_text: คำอธิบายมาตรฐาน (เจ้าของ 10/12/2569 "ควรจะมีให้คีย์เป็นข้อความคำอธิบายของแต่ละหน้าจอไว้ เพื่อเรียกใช้ก็พอ ถ้าไม่ได้กำหนดไว้ก็ไม่ต้องเก็บข้อมูล") — ผู้ใช้กำหนดเองต่อหน้าจอ แล้วเลือกใช้ในช่องคำอธิบาย · ไม่เก็บประวัติคำที่คีย์  [Express: (คำอธิบายมาตรฐาน)]
CREATE TABLE md_std_text (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  screen varchar(30) NOT NULL,
  text varchar(200) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_std_text IS 'คำอธิบายมาตรฐาน (เจ้าของ 10/12/2569 "ควรจะมีให้คีย์เป็นข้อความคำอธิบายของแต่ละหน้าจอไว้ เพื่อเรียกใช้ก็พอ ถ้าไม่ได้กำหนดไว้ก็ไม่ต้องเก็บข้อมูล") — ผู้ใช้กำหนดเองต่อหน้าจอ แล้วเลือกใช้ในช่องคำอธิบาย · ไม่เก็บประวัติคำที่คีย์ | Express: (คำอธิบายมาตรฐาน)';
COMMENT ON COLUMN md_std_text.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_std_text.company_id IS 'บริษัท';
COMMENT ON COLUMN md_std_text.screen IS 'หน้าจอที่ใช้ เช่น GL.JNL.01 = สมุดรายวันเล่ม 01';
COMMENT ON COLUMN md_std_text.text IS 'ข้อความคำอธิบาย';
COMMENT ON COLUMN md_std_text.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_std_text.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_std_text.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_std_text.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_std_text.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_std_text.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_std_text.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_std_text_company_screen_text ON md_std_text (company_id, screen, text) WHERE deleted_at IS NULL;
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_company_id ON md_std_text (company_id);
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_created_by ON md_std_text (created_by);
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_updated_by ON md_std_text (updated_by);
CREATE TRIGGER trg_md_std_text_ver BEFORE UPDATE ON md_std_text FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_std_text_rid BEFORE INSERT ON md_std_text FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- company data: visible only to the selected company (as 0101)
ALTER TABLE md_std_text ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON md_std_text TO buddy_app;
  CREATE POLICY buddy_company ON md_std_text TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
