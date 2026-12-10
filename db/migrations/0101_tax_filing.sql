-- 0101 ติดตามการยื่นภาษี (เจ้าของ 10/12/2569 "ขอทำติดตามการยื่นภาษี แต่ไม่ต้องลงบัญชีให้" + รายงานเปรียบเทียบยอดยื่นกับบัญชีแยกประเภท)
-- tax_filing: ยอดที่ยื่นกรมสรรพากรจริงต่อแบบ/เดือน/สาขา · doc_attachment.filing_id: แนบแบบที่ยื่น/ใบเสร็จกรมสรรพากร
-- tax_filing: ติดตามการยื่นภาษี (เจ้าของ 10/12/2569) — ยอดที่ยื่นกรมสรรพากรจริงของแต่ละเดือน/สาขา ภ.พ.30 ภ.พ.36 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53 · ไม่ลงบัญชี (ผู้ใช้บันทึกเอกสารจ่ายชำระเอง) · ใช้เทียบกับแฟ้มภาษีและบัญชีแยกประเภท  [Express: (ใหม่)]
CREATE TABLE tax_filing (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  form varchar(10) NOT NULL CHECK (form IN ('PP30','PP36','PND1','PND3','PND53')),
  period date NOT NULL,
  filing_no smallint DEFAULT 0 NOT NULL CHECK (filing_no BETWEEN 0 AND 9),
  branch_id uuid,
  filed_date date NOT NULL,
  channel char(1) DEFAULT 'I' NOT NULL CHECK (channel IN ('I','O')),
  base_amount numeric(18,2) DEFAULT 0 NOT NULL,
  output_vat numeric(18,2) DEFAULT 0 NOT NULL,
  input_vat numeric(18,2) DEFAULT 0 NOT NULL,
  carry_amount numeric(18,2) DEFAULT 0 NOT NULL,
  tax_amount numeric(18,2) DEFAULT 0 NOT NULL,
  headcount integer DEFAULT 0 NOT NULL,
  surcharge numeric(18,2) DEFAULT 0 NOT NULL,
  penalty numeric(18,2) DEFAULT 0 NOT NULL,
  paid_date date,
  filing_ref varchar(60),
  receipt_no varchar(60),
  payment_ref varchar(60),
  system_tax numeric(18,2),
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','C')),
  note varchar(200),
  cancel_reason varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE tax_filing IS 'ติดตามการยื่นภาษี (เจ้าของ 10/12/2569) — ยอดที่ยื่นกรมสรรพากรจริงของแต่ละเดือน/สาขา ภ.พ.30 ภ.พ.36 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53 · ไม่ลงบัญชี (ผู้ใช้บันทึกเอกสารจ่ายชำระเอง) · ใช้เทียบกับแฟ้มภาษีและบัญชีแยกประเภท | Express: (ใหม่)';
COMMENT ON COLUMN tax_filing.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN tax_filing.company_id IS 'บริษัท';
COMMENT ON COLUMN tax_filing.form IS 'PP30 PP36 PND1 PND3 PND53';
COMMENT ON COLUMN tax_filing.period IS 'เดือนภาษี (วันที่ 1)';
COMMENT ON COLUMN tax_filing.filing_no IS '0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่';
COMMENT ON COLUMN tax_filing.branch_id IS 'สาขาที่ยื่น (ว่าง = ยื่นรวมทุกสาขา)';
COMMENT ON COLUMN tax_filing.filed_date IS 'วันที่ยื่น';
COMMENT ON COLUMN tax_filing.channel IS 'I=ยื่นทางอินเทอร์เน็ต O=ยื่นที่สำนักงาน';
COMMENT ON COLUMN tax_filing.base_amount IS 'ภ.พ.30 ยอดขาย (ข้อ 1) · ภ.พ.36 ค่าบริการ · ภ.ง.ด. เงินได้ที่จ่าย';
COMMENT ON COLUMN tax_filing.output_vat IS 'ภ.พ.30 ภาษีขาย (ข้อ 5)';
COMMENT ON COLUMN tax_filing.input_vat IS 'ภ.พ.30 ภาษีซื้อ (ข้อ 7)';
COMMENT ON COLUMN tax_filing.carry_amount IS 'ภ.พ.30 ภาษีชำระเกินยกมา (ข้อ 10)';
COMMENT ON COLUMN tax_filing.tax_amount IS 'ภาษีที่ต้องชำระ (ภ.พ.30 ติดลบ = ชำระเกิน)';
COMMENT ON COLUMN tax_filing.headcount IS 'จำนวนราย (ภ.ง.ด.)';
COMMENT ON COLUMN tax_filing.surcharge IS 'เงินเพิ่ม';
COMMENT ON COLUMN tax_filing.penalty IS 'เบี้ยปรับ';
COMMENT ON COLUMN tax_filing.paid_date IS 'วันที่ชำระ';
COMMENT ON COLUMN tax_filing.filing_ref IS 'เลขอ้างอิงการยื่นแบบ';
COMMENT ON COLUMN tax_filing.receipt_no IS 'เลขที่ใบเสร็จรับเงินของกรมสรรพากร';
COMMENT ON COLUMN tax_filing.payment_ref IS 'เลขที่เอกสารจ่ายชำระในบัญชี (ผู้ใช้บันทึกเอง)';
COMMENT ON COLUMN tax_filing.system_tax IS 'ภาษีตามแฟ้มภาษีของระบบ ณ วันที่บันทึก (หาสาเหตุเมื่อแฟ้มถูกแก้หลังยื่น)';
COMMENT ON COLUMN tax_filing.status IS 'A=ยื่นแล้ว C=ยกเลิก';
COMMENT ON COLUMN tax_filing.note IS 'หมายเหตุ';
COMMENT ON COLUMN tax_filing.cancel_reason IS 'เหตุผลที่ยกเลิก';
COMMENT ON COLUMN tax_filing.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN tax_filing.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN tax_filing.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN tax_filing.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN tax_filing.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN tax_filing.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN tax_filing.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_tax_filing_company_form_period ON tax_filing (company_id, form, period);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_company_id ON tax_filing (company_id);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_branch_id ON tax_filing (branch_id);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_created_by ON tax_filing (created_by);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_updated_by ON tax_filing (updated_by);
CREATE TRIGGER trg_tax_filing_ver BEFORE UPDATE ON tax_filing FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_tax_filing_rid BEFORE INSERT ON tax_filing FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- ไฟล์แนบของการยื่นแบบ
ALTER TABLE doc_attachment ADD COLUMN filing_id uuid;
COMMENT ON TABLE doc_attachment IS 'ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง | Express: (ใหม่) | ต้องมี header_id journal_id หรือ filing_id อย่างใดอย่างหนึ่ง (CHECK) · ลบไฟล์ = ตั้ง deleted_at + ล้างข้อมูลไฟล์';
COMMENT ON COLUMN doc_attachment.filing_id IS 'หรือ การยื่นแบบภาษี (แบบที่ยื่น ใบเสร็จกรมสรรพากร)';
ALTER TABLE doc_attachment DROP CONSTRAINT IF EXISTS doc_attachment_check;
ALTER TABLE doc_attachment ADD CONSTRAINT doc_attachment_check CHECK (num_nonnulls(header_id, journal_id, filing_id) = 1);
CREATE INDEX ix_doc_attachment_filing ON doc_attachment (filing_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_filing_id FOREIGN KEY (filing_id) REFERENCES tax_filing(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_filing_id ON doc_attachment (filing_id);

-- company data: visible only to the selected company (as 0099)
ALTER TABLE tax_filing ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON tax_filing TO buddy_app;
  CREATE POLICY buddy_company ON tax_filing TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
