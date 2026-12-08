-- 0099 ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 — HANDOFF 272): ทุกหน้าเอกสารแนบ PDF/รูป/Excel/Word ไว้ที่เซิร์ฟเวอร์
-- doc_attachment: ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง  [Express: (ใหม่)]
CREATE TABLE doc_attachment (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid,
  journal_id uuid,
  line_no smallint NOT NULL,
  name varchar(200) NOT NULL,
  mime varchar(100) NOT NULL,
  original_bytes integer NOT NULL,
  bytes integer NOT NULL,
  encoding varchar(10) CHECK (encoding IN ('gzip')),
  data text DEFAULT '' NOT NULL,
  storage_key varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id),
  CHECK ((header_id IS NULL) <> (journal_id IS NULL))
);
COMMENT ON TABLE doc_attachment IS 'ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง | Express: (ใหม่) | ต้องมี header_id หรือ journal_id อย่างใดอย่างหนึ่ง (CHECK) · ลบไฟล์ = ตั้ง deleted_at + ล้างข้อมูลไฟล์';
COMMENT ON COLUMN doc_attachment.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_attachment.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_attachment.header_id IS 'เอกสาร (ขาย ซื้อ มัดจำ รับ/จ่ายชำระ ธนาคาร ฯลฯ)';
COMMENT ON COLUMN doc_attachment.journal_id IS 'หรือ ใบสำคัญลงบัญชี';
COMMENT ON COLUMN doc_attachment.line_no IS 'ลำดับไฟล์';
COMMENT ON COLUMN doc_attachment.name IS 'ชื่อไฟล์เดิม';
COMMENT ON COLUMN doc_attachment.mime IS 'ชนิดไฟล์ เช่น application/pdf image/jpeg';
COMMENT ON COLUMN doc_attachment.original_bytes IS 'ขนาดไฟล์ก่อนบีบอัด (ไบต์)';
COMMENT ON COLUMN doc_attachment.bytes IS 'ขนาดที่เก็บจริงหลังบีบอัด (ไบต์)';
COMMENT ON COLUMN doc_attachment.encoding IS 'gzip = เก็บแบบบีบอัด (คลายก่อนส่งให้ผู้ใช้) · ว่าง = เก็บตามเดิม';
COMMENT ON COLUMN doc_attachment.data IS 'ไฟล์ (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)';
COMMENT ON COLUMN doc_attachment.storage_key IS 'ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/attachment/<uuid>.<ext> (docs/20) — ว่าง = ไฟล์อยู่ในช่อง data';
COMMENT ON COLUMN doc_attachment.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_attachment.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_attachment.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_attachment.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_attachment.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_attachment.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_attachment.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_doc_attachment_header ON doc_attachment (header_id);
CREATE INDEX ix_doc_attachment_journal ON doc_attachment (journal_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_company_id ON doc_attachment (company_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_header_id ON doc_attachment (header_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_journal_id ON doc_attachment (journal_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_created_by ON doc_attachment (created_by);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_updated_by ON doc_attachment (updated_by);
CREATE TRIGGER trg_doc_attachment_ver BEFORE UPDATE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_attachment_log AFTER INSERT OR UPDATE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_attachment_del AFTER DELETE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_attachment_rid BEFORE INSERT ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- company data: visible only to the selected company (as 0093)
ALTER TABLE doc_attachment ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON doc_attachment TO buddy_app;
  CREATE POLICY buddy_company ON doc_attachment TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
