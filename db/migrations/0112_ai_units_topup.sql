-- 0112 หน่วย AI + ชุดเติม (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่คุณแนะนำ แบบ ก." จากรายงาน docs/research/mcp-and-ai-pricing.md)
-- 1) sys_ai_usage.units: หน่วย AI ต่อครั้ง (งาน × รุ่น) คิดตอนบันทึก — ย้อนคิดให้ของเดิมด้วยกติกาเดียวกับ aiUnits (packages/core/src/ai-units.ts)
ALTER TABLE sys_ai_usage ADD COLUMN IF NOT EXISTS units numeric(18,4) DEFAULT 0 NOT NULL;
COMMENT ON COLUMN sys_ai_usage.units IS 'หน่วย AI ที่นับครั้งนี้ (HANDOFF 340 · aiUnits ใน packages/core/src/ai-units.ts: งาน × รุ่น · ไม่สำเร็จ/ถามวิธีใช้งาน = 0) — คิดตอนบันทึก กติกาเปลี่ยนภายหลังไม่ย้อนแก้ของเดิม';
UPDATE sys_ai_usage SET units =
  CASE WHEN status <> 'OK' THEN 0 ELSE
    (CASE purpose WHEN 'BILL' THEN 1 WHEN 'SUGGEST' THEN 0 WHEN 'HELP' THEN 0 WHEN 'MAP' THEN 0.2 WHEN 'ASK' THEN 0.2 WHEN 'EXCEL' THEN 2 ELSE 1 END)
    * (CASE WHEN model IS NULL OR model ILIKE '%haiku%' THEN 1 WHEN model ILIKE '%sonnet%' THEN 20 ELSE 40 END)
  END;

-- 2) ชุดเติมหน่วย AI (ผู้ให้บริการเติมให้ลูกค้า)
CREATE TABLE sys_ai_topup (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  pack_code varchar(20) NOT NULL,
  units integer NOT NULL CHECK (units > 0),
  price numeric(18,2) DEFAULT 0 NOT NULL,
  valid_from date NOT NULL,
  valid_to date NOT NULL,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','C')),
  ref_no varchar(60),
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
COMMENT ON TABLE sys_ai_topup IS 'ชุดเติมหน่วย AI ของลูกค้าผู้ใช้บริการ (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่แนะนำ แบบ ก.") — ผู้ให้บริการเติมให้หลังลูกค้าชำระ · ใช้หลังโควตาของเดือนหมด เรียงตามวันหมดอายุ · คงเหลือคำนวณสดจากการใช้รายเดือน (ไม่เก็บยอด) · ยกเลิก = สถานะ C ไม่ลบ · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_ai_topup.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_ai_topup.tenant_id IS 'ลูกค้าผู้ใช้บริการ';
COMMENT ON COLUMN sys_ai_topup.pack_code IS 'ชุดเติม (AI_TOPUP_PACKS เช่น U300 U1500 · OTHER = กำหนดเอง)';
COMMENT ON COLUMN sys_ai_topup.units IS 'จำนวนหน่วย AI ที่เติม';
COMMENT ON COLUMN sys_ai_topup.price IS 'ราคาที่เรียกเก็บ (บาท ไม่รวม VAT · 0 = แถมให้)';
COMMENT ON COLUMN sys_ai_topup.valid_from IS 'ใช้ได้ตั้งแต่ (เดือนที่เติม)';
COMMENT ON COLUMN sys_ai_topup.valid_to IS 'ใช้ได้ถึงวันที่ (ค่าเริ่มต้น 12 เดือนนับจากวันเติม)';
COMMENT ON COLUMN sys_ai_topup.status IS 'A=ใช้ได้ C=ยกเลิก (เติมผิด/คืนเงิน — ไม่ลบ)';
COMMENT ON COLUMN sys_ai_topup.ref_no IS 'เลขที่ใบเสร็จ/ใบแจ้งหนี้ที่ลูกค้าชำระ';
COMMENT ON COLUMN sys_ai_topup.remark IS 'หมายเหตุ / เหตุที่ยกเลิก';
COMMENT ON COLUMN sys_ai_topup.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_ai_topup.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_ai_topup.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_ai_topup.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_ai_topup.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_ai_topup.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_ai_topup.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_tenant_id ON sys_ai_topup (tenant_id);
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_created_by ON sys_ai_topup (created_by);
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_updated_by ON sys_ai_topup (updated_by);
CREATE TRIGGER trg_sys_ai_topup_ver BEFORE UPDATE ON sys_ai_topup FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON sys_ai_topup TO buddy_app;
END IF; END $$;

-- 3) แพ็กเกจนับเป็นหน่วย AI: โควตาเพิ่มตามรายงาน (50/100/300/1,000 บิล → 100/300/1,000/3,000 หน่วย) · ส่วนเกิน 2.00 บาท/บิล → 0.50 บาท/หน่วย
--    แก้เฉพาะแพ็กเกจตั้งต้นที่ยังเป็นค่าเดิม (ผู้ให้บริการแก้ไว้แล้ว = ไม่แตะ)
UPDATE sys_package SET ai_per_month = 100 WHERE code = 'START' AND ai_per_month = 50;
UPDATE sys_package SET ai_per_month = 300 WHERE code = 'STANDARD' AND ai_per_month = 100;
UPDATE sys_package SET ai_per_month = 1000 WHERE code = 'PRO' AND ai_per_month = 300;
UPDATE sys_package SET ai_per_month = 3000 WHERE code = 'OFFICE' AND ai_per_month = 1000;
UPDATE sys_package SET over_ai = 0.50 WHERE over_ai = 2.00;
COMMENT ON COLUMN sys_package.ai_per_month IS 'หน่วย AI ต่อเดือน (HANDOFF 340 · อ่านบิลรุ่นประหยัด 1 ใบ = 1 หน่วย · ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_package.over_ai IS 'ส่วนเกิน: บาทต่อหน่วย AI ที่เกิน (HANDOFF 340)';
COMMENT ON COLUMN sys_tenant.ai_per_month IS 'หน่วย AI ต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ · HANDOFF 340)';

-- 4) ลูกค้าใหม่ = WTS จ่ายค่า AI เป็นค่าเริ่มต้น (ลูกค้าเดิมไม่เปลี่ยน)
ALTER TABLE sys_tenant ALTER COLUMN ai_payer SET DEFAULT 'P';
COMMENT ON COLUMN sys_tenant.ai_payer IS 'ผู้จ่ายค่า AI (HANDOFF 190): C=ลูกค้าจ่ายเอง ใช้กุญแจ API ของบริษัท (ไม่นับหน่วย AI ของแพ็กเกจ ไม่คิดส่วนเกิน AI) · P=WTS จ่ายให้ (ค่าเริ่มต้นของลูกค้าใหม่ตั้งแต่ HANDOFF 340) ใช้กุญแจของผู้ให้บริการ เพดานต่อเดือนรวมทุกบริษัทของลูกค้า (นับหน่วย AI/ชุดเติม/ส่วนเกินตามแพ็กเกจ) — ผู้ให้บริการตั้งเท่านั้น';
