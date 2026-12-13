-- 0104 กล่องบิล: ถ่ายรูปบิลจากมือถือเก็บเข้าโฟลเดอร์ เดือน×หมวด แล้วให้ AI ลงบัญชี (เจ้าของ 13/12/2569)
-- gl_bill_category: หมวดของกล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปบิลจากมือถือ … สะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชีโดย AI") — โฟลเดอร์ที่ผู้ถ่ายเลือก · สมุด/บัญชีที่จ่ายตั้งต้นเมื่อให้ AI ลงบัญชี  [Express: (ใหม่)]
CREATE TABLE gl_bill_category (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(100) NOT NULL,
  name_en varchar(100),
  icon varchar(10),
  journal_book_id uuid,
  credit_account_id uuid,
  sort smallint DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_bill_category IS 'หมวดของกล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปบิลจากมือถือ … สะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชีโดย AI") — โฟลเดอร์ที่ผู้ถ่ายเลือก · สมุด/บัญชีที่จ่ายตั้งต้นเมื่อให้ AI ลงบัญชี | Express: (ใหม่)';
COMMENT ON COLUMN gl_bill_category.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_bill_category.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_bill_category.code IS 'รหัสหมวด';
COMMENT ON COLUMN gl_bill_category.name_th IS 'ชื่อหมวด เช่น ค่าน้ำมัน ค่ารับรอง';
COMMENT ON COLUMN gl_bill_category.name_en IS 'ชื่อภาษาอังกฤษ';
COMMENT ON COLUMN gl_bill_category.icon IS 'ไอคอน (อีโมจิ) บนปุ่มหมวดในมือถือ';
COMMENT ON COLUMN gl_bill_category.journal_book_id IS 'สมุดรายวันที่ลง (ตั้งต้นเมื่อให้ AI อ่าน)';
COMMENT ON COLUMN gl_bill_category.credit_account_id IS 'บัญชีที่จ่าย (เครดิต) ตั้งต้น เช่น เงินสดย่อย';
COMMENT ON COLUMN gl_bill_category.sort IS 'ลำดับแสดง';
COMMENT ON COLUMN gl_bill_category.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_bill_category.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_bill_category.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_bill_category.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_bill_category.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_bill_category.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_bill_category.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_bill_category_company_code ON gl_bill_category (company_id, code) WHERE deleted_at IS NULL;
-- gl_bill_inbox: กล่องบิล: รูป/PDF บิลที่ผู้ใช้ถ่ายจากมือถือรอลงบัญชี (เจ้าของ 13/12/2569) — ทุกคนที่เข้าระบบส่งได้ เห็นเฉพาะของตัวเอง · ฝ่ายบัญชีเห็นทั้งหมดตามเดือน×หมวด แล้วให้ AI อ่านลงสมุดรายวัน · ลงแล้วไฟล์ย้ายไปเป็นไฟล์แนบของใบสำคัญ (attachment_id)  [Express: (ใหม่)]
CREATE TABLE gl_bill_inbox (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  category_id uuid,
  bill_month date NOT NULL,
  amount numeric(18,2),
  note varchar(200),
  name varchar(200) NOT NULL,
  mime varchar(100) NOT NULL,
  original_bytes integer NOT NULL,
  bytes integer NOT NULL,
  encoding varchar(10) CHECK (encoding IN ('gzip')),
  data text DEFAULT '' NOT NULL,
  storage_key varchar(200),
  status char(1) DEFAULT 'W' NOT NULL CHECK (status IN ('W','P','X')),
  journal_id uuid,
  attachment_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_bill_inbox IS 'กล่องบิล: รูป/PDF บิลที่ผู้ใช้ถ่ายจากมือถือรอลงบัญชี (เจ้าของ 13/12/2569) — ทุกคนที่เข้าระบบส่งได้ เห็นเฉพาะของตัวเอง · ฝ่ายบัญชีเห็นทั้งหมดตามเดือน×หมวด แล้วให้ AI อ่านลงสมุดรายวัน · ลงแล้วไฟล์ย้ายไปเป็นไฟล์แนบของใบสำคัญ (attachment_id) | Express: (ใหม่)';
COMMENT ON COLUMN gl_bill_inbox.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_bill_inbox.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_bill_inbox.category_id IS 'หมวด (โฟลเดอร์)';
COMMENT ON COLUMN gl_bill_inbox.bill_month IS 'เดือนของบิล (วันที่ 1 ของเดือน)';
COMMENT ON COLUMN gl_bill_inbox.amount IS 'ยอดเงินที่ผู้ถ่ายใส่ (ไม่บังคับ)';
COMMENT ON COLUMN gl_bill_inbox.note IS 'หมายเหตุของผู้ถ่าย';
COMMENT ON COLUMN gl_bill_inbox.name IS 'ชื่อไฟล์';
COMMENT ON COLUMN gl_bill_inbox.mime IS 'ชนิดไฟล์ image/jpeg image/png image/webp application/pdf';
COMMENT ON COLUMN gl_bill_inbox.original_bytes IS 'ขนาดไฟล์ก่อนย่อ (ไบต์)';
COMMENT ON COLUMN gl_bill_inbox.bytes IS 'ขนาดที่เก็บ (ไบต์)';
COMMENT ON COLUMN gl_bill_inbox.encoding IS 'gzip = เก็บแบบบีบอัด · ว่าง = เก็บตามเดิม';
COMMENT ON COLUMN gl_bill_inbox.data IS 'ไฟล์ (base64) — ว่างเมื่ออยู่ในที่เก็บไฟล์ หรือย้ายไปเป็นไฟล์แนบแล้ว';
COMMENT ON COLUMN gl_bill_inbox.storage_key IS 'ที่อยู่ไฟล์ใน R2 <company_id>/attachment/<uuid>.<ext> — ว่าง = อยู่ในช่อง data หรือย้ายไปไฟล์แนบแล้ว';
COMMENT ON COLUMN gl_bill_inbox.status IS 'W=รอลงบัญชี P=ลงบัญชีแล้ว X=ไม่ใช้';
COMMENT ON COLUMN gl_bill_inbox.journal_id IS 'ใบสำคัญที่ลงบัญชีบิลนี้';
COMMENT ON COLUMN gl_bill_inbox.attachment_id IS 'ไฟล์แนบของใบสำคัญ (ไฟล์ย้ายไปแล้ว)';
COMMENT ON COLUMN gl_bill_inbox.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_bill_inbox.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_bill_inbox.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_bill_inbox.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_bill_inbox.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_bill_inbox.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_bill_inbox.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_gl_bill_inbox_company_bill_month ON gl_bill_inbox (company_id, bill_month);
CREATE INDEX ix_gl_bill_inbox_journal ON gl_bill_inbox (journal_id);
ALTER TABLE gl_bill_category ADD CONSTRAINT fk_gl_bill_category_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_category_company_id ON gl_bill_category (company_id);
ALTER TABLE gl_bill_category ADD CONSTRAINT fk_gl_bill_category_journal_book_id FOREIGN KEY (journal_book_id) REFERENCES gl_journal_book(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_category_journal_book_id ON gl_bill_category (journal_book_id);
ALTER TABLE gl_bill_category ADD CONSTRAINT fk_gl_bill_category_credit_account_id FOREIGN KEY (credit_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_category_credit_account_id ON gl_bill_category (credit_account_id);
ALTER TABLE gl_bill_category ADD CONSTRAINT fk_gl_bill_category_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_category_created_by ON gl_bill_category (created_by);
ALTER TABLE gl_bill_category ADD CONSTRAINT fk_gl_bill_category_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_category_updated_by ON gl_bill_category (updated_by);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_company_id ON gl_bill_inbox (company_id);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_category_id FOREIGN KEY (category_id) REFERENCES gl_bill_category(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_category_id ON gl_bill_inbox (category_id);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_journal_id ON gl_bill_inbox (journal_id);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_attachment_id FOREIGN KEY (attachment_id) REFERENCES doc_attachment(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_attachment_id ON gl_bill_inbox (attachment_id);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_created_by ON gl_bill_inbox (created_by);
ALTER TABLE gl_bill_inbox ADD CONSTRAINT fk_gl_bill_inbox_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_bill_inbox_updated_by ON gl_bill_inbox (updated_by);
CREATE TRIGGER trg_gl_bill_category_ver BEFORE UPDATE ON gl_bill_category FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_bill_inbox_ver BEFORE UPDATE ON gl_bill_inbox FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_bill_category_rid BEFORE INSERT ON gl_bill_category FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_bill_inbox_rid BEFORE INSERT ON gl_bill_inbox FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- company data: visible only to the selected company (as 0103)
ALTER TABLE gl_bill_category ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON gl_bill_category TO buddy_app;
  CREATE POLICY buddy_company ON gl_bill_category TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
ALTER TABLE gl_bill_inbox ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON gl_bill_inbox TO buddy_app;
  CREATE POLICY buddy_company ON gl_bill_inbox TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
