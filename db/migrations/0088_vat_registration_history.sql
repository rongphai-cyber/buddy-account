-- 0088 ประวัติการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการตามวันที่มีผล (HANDOFF 209 · เจ้าของ 29/11/2569)
-- "เพื่อตรวจสอบการออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT ให้เห็นในหน้าจอเอกสารชื้อ ขาย"
-- สถานะ ณ วันที่เอกสาร = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น · ก่อนแถวแรก = ไม่จด · ไม่มีแถว = ตามค่าตั้ง gen.vat_registered
-- แถวแรกของทุกบริษัท = ค่าตั้ง gen.vat_registered ปัจจุบัน มีผลตั้งแต่ต้นปีบัญชีแรก (หรือวันที่ของเอกสารเก่าสุดถ้าเก่ากว่า) — เอกสารเดิมทำงานเหมือนเดิม
CREATE TABLE sys_vat_registration_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  effective_from date NOT NULL,
  registered boolean DEFAULT true NOT NULL,
  pp20_no varchar(30),
  remark varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_vat_registration_history IS 'ประวัติการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการตามวันที่มีผล — เอกสารซื้อ/ขายมี VAT เฉพาะวันที่ที่จดทะเบียนอยู่ (HANDOFF 209 · เจ้าของ 29/11/2569 "การออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT") | Express: (ใหม่) — Express มีค่าตั้งจด/ไม่จดชุดเดียว | สถานะ ณ วันที่ = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น · ก่อนแถวแรก = ไม่จด (ยังไม่ได้จดทะเบียน) · ไม่มีแถวเลย = ตามค่าตั้ง gen.vat_registered · gen.vat_registered = สถานะวันนี้ (ปรับให้ทุกครั้งที่แก้ประวัติ)';
COMMENT ON COLUMN sys_vat_registration_history.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_vat_registration_history.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_vat_registration_history.effective_from IS 'มีผลตั้งแต่วันที่ (วันที่จดทะเบียน หรือวันที่ยกเลิกจด)';
COMMENT ON COLUMN sys_vat_registration_history.registered IS 'true = จดทะเบียน VAT · false = ไม่จด/ยกเลิกจดทะเบียน';
COMMENT ON COLUMN sys_vat_registration_history.pp20_no IS 'เลขที่ใบทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20)';
COMMENT ON COLUMN sys_vat_registration_history.remark IS 'หมายเหตุ';
COMMENT ON COLUMN sys_vat_registration_history.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_vat_registration_history.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_vat_registration_history.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_vat_registration_history.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_vat_registration_history.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_vat_registration_history.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_vat_registration_history.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_sys_vat_registration_history_company_effective_from ON sys_vat_registration_history (company_id, effective_from);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_company_id ON sys_vat_registration_history (company_id);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_created_by ON sys_vat_registration_history (created_by);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_updated_by ON sys_vat_registration_history (updated_by);
CREATE TRIGGER trg_sys_vat_registration_history_ver BEFORE UPDATE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_vat_registration_history_log AFTER INSERT OR UPDATE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_vat_registration_history_del AFTER DELETE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_vat_registration_history_rid BEFORE INSERT ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- ข้อมูลของบริษัท: เห็นเฉพาะบริษัทที่เลือก (แบบ 0007 / 0074)
ALTER TABLE sys_vat_registration_history ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON sys_vat_registration_history TO buddy_app;
  CREATE POLICY buddy_company ON sys_vat_registration_history TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;

-- แถวแรก: ค่าตั้ง gen.vat_registered ปัจจุบัน (ไม่มีค่าตั้ง = จด) มีผลตั้งแต่ต้นปีบัญชีแรก หรือวันที่ของเอกสารเก่าสุดถ้าเก่ากว่า (ไม่มีทั้งสอง = วันที่สร้างบริษัท)
INSERT INTO sys_vat_registration_history (company_id, effective_from, registered, remark)
SELECT c.id,
       coalesce(least((SELECT min(y.start_date) FROM gl_fiscal_year y WHERE y.company_id = c.id AND y.deleted_at IS NULL),
                      (SELECT min(h.doc_date) FROM doc_header h WHERE h.company_id = c.id AND h.deleted_at IS NULL)), c.created_at::date),
       NOT EXISTS (SELECT 1 FROM sys_setting s WHERE s.company_id = c.id AND s.branch_id IS NULL AND s.key = 'gen.vat_registered' AND s.deleted_at IS NULL AND s.value = 'false'::jsonb),
       'ค่าตั้งเดิม (ย้ายเข้าประวัติอัตโนมัติ)'
  FROM sys_company c WHERE c.deleted_at IS NULL;
