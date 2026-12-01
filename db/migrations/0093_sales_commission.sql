-- 0093 พนักงานขาย + แบบค่าคอมมิชชั่น + รอบค่าคอมฯ ตั้งค้างจ่าย (HANDOFF 230 · เจ้าของ 01/12/2569 "ขอเพิ่มรายชื่อพนักงานขาย และกำหนดค่าคอมมิชั่นหลายๆ แบบ และบันทึกค่าคอมฯ ค้างจ่าย")
-- md_salesperson: ประเภท (พนักงาน/ตัวแทนบุคคล/ตัวแทนนิติบุคคล) + ผูกพนักงานเงินเดือน/ผู้จำหน่าย + แบบค่าคอมฯ
-- แบบค่าคอมฯ (ฐาน ขั้นบันได อัตราพิเศษ) · รอบค่าคอมฯ = บันทึกแล้วลงบัญชีตั้งค้างจ่าย · รอบเงินเดือนดึงค่าคอมฯ ค้างจ่าย (pay_run_line.source COMMISSION)
-- ตารางใหม่/คอลัมน์ใหม่ทั้งหมด ไม่มีข้อมูลเดิมต้องย้าย · รอบค่าคอมฯ อยู่เฉพาะเซิร์ฟเวอร์ (ไม่ซิงก์เครื่องสาขา)

-- md_commission_scheme: แบบค่าคอมมิชชั่น (HANDOFF 230 · เจ้าของ 01/12/2569) — ฐาน × อัตรา · ขั้นบันไดตามยอด/% ของเป้า · อัตราพิเศษตามสินค้า/หมวด/ลูกค้า  [Express: (ใหม่ — Express มีเพียงอัตรา % ต่อพนักงานขาย OESLM.COMRATE)]
CREATE TABLE md_commission_scheme (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  name varchar(120) NOT NULL,
  basis char(1) DEFAULT 'C' NOT NULL CHECK (basis IN ('C','I')),
  measure char(1) DEFAULT 'S' NOT NULL CHECK (measure IN ('S','G','Q')),
  rate numeric(18,4) DEFAULT 0 NOT NULL,
  tier_mode char(1) DEFAULT 'N' NOT NULL CHECK (tier_mode IN ('N','W','M')),
  tier_unit char(1) DEFAULT 'A' NOT NULL CHECK (tier_unit IN ('A','T')),
  remark varchar(200),
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_commission_scheme IS 'แบบค่าคอมมิชชั่น (HANDOFF 230 · เจ้าของ 01/12/2569) — ฐาน × อัตรา · ขั้นบันไดตามยอด/% ของเป้า · อัตราพิเศษตามสินค้า/หมวด/ลูกค้า | Express: (ใหม่ — Express มีเพียงอัตรา % ต่อพนักงานขาย OESLM.COMRATE)';
COMMENT ON COLUMN md_commission_scheme.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_commission_scheme.company_id IS 'บริษัท';
COMMENT ON COLUMN md_commission_scheme.code IS 'รหัสแบบ';
COMMENT ON COLUMN md_commission_scheme.name IS 'ชื่อแบบ';
COMMENT ON COLUMN md_commission_scheme.basis IS 'คิดเมื่อ: C=เก็บเงินได้แล้ว (ตามสัดส่วนยอดรับชำระ) I=ออกบิล (ตามวันที่เอกสาร)';
COMMENT ON COLUMN md_commission_scheme.measure IS 'ฐาน: S=% ของยอดขายก่อน VAT G=% ของกำไรขั้นต้น Q=บาทต่อหน่วยสินค้า';
COMMENT ON COLUMN md_commission_scheme.rate IS 'อัตราพื้นฐาน (% หรือ บาท/หน่วย) — ใช้เมื่อยังไม่ถึงขั้นแรก/ไม่มีขั้นบันได';
COMMENT ON COLUMN md_commission_scheme.tier_mode IS 'ขั้นบันได: N=ไม่มี W=ทั้งยอดได้อัตราของขั้นที่ถึง M=คิดเฉพาะส่วนที่เกินแต่ละขั้น';
COMMENT ON COLUMN md_commission_scheme.tier_unit IS 'ขั้นบันไดวัดจาก: A=จำนวนเงินของฐานรวมในงวด T=% ของเป้าการขายของงวด';
COMMENT ON COLUMN md_commission_scheme.remark IS 'หมายเหตุ';
COMMENT ON COLUMN md_commission_scheme.status IS 'สถานะ';
COMMENT ON COLUMN md_commission_scheme.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_commission_scheme.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_commission_scheme.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_commission_scheme.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_commission_scheme.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_commission_scheme.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_commission_scheme.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_commission_scheme_company_code ON md_commission_scheme (company_id, code) WHERE deleted_at IS NULL;

-- md_commission_tier: ขั้นบันไดของแบบค่าคอมมิชชั่น  [Express: (ใหม่)]
CREATE TABLE md_commission_tier (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  scheme_id uuid NOT NULL,
  line_no smallint NOT NULL,
  from_value numeric(18,4) NOT NULL,
  rate numeric(18,4) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_commission_tier IS 'ขั้นบันไดของแบบค่าคอมมิชชั่น | Express: (ใหม่)';
COMMENT ON COLUMN md_commission_tier.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_commission_tier.company_id IS 'บริษัท';
COMMENT ON COLUMN md_commission_tier.scheme_id IS 'แบบค่าคอมมิชชั่น';
COMMENT ON COLUMN md_commission_tier.line_no IS 'ลำดับ';
COMMENT ON COLUMN md_commission_tier.from_value IS 'ตั้งแต่ (จำนวนเงิน หรือ % ของเป้า)';
COMMENT ON COLUMN md_commission_tier.rate IS 'อัตรา % ของขั้นนี้';
COMMENT ON COLUMN md_commission_tier.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_commission_tier.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_commission_tier.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_commission_tier.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_commission_tier.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_commission_tier.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_commission_tier.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_commission_tier_scheme_line_no ON md_commission_tier (scheme_id, line_no) WHERE deleted_at IS NULL;

-- md_commission_rate: อัตราพิเศษของแบบค่าคอมมิชชั่น — ลูกค้า+สินค้า > สินค้า > หมวดสินค้า > ลูกค้า > ขั้นบันได/อัตราพื้นฐาน  [Express: (ใหม่)]
CREATE TABLE md_commission_rate (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  scheme_id uuid NOT NULL,
  line_no smallint NOT NULL,
  customer_id uuid,
  item_id uuid,
  item_category_code varchar(10),
  rate numeric(18,4) NOT NULL,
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
COMMENT ON TABLE md_commission_rate IS 'อัตราพิเศษของแบบค่าคอมมิชชั่น — ลูกค้า+สินค้า > สินค้า > หมวดสินค้า > ลูกค้า > ขั้นบันได/อัตราพื้นฐาน | Express: (ใหม่)';
COMMENT ON COLUMN md_commission_rate.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_commission_rate.company_id IS 'บริษัท';
COMMENT ON COLUMN md_commission_rate.scheme_id IS 'แบบค่าคอมมิชชั่น';
COMMENT ON COLUMN md_commission_rate.line_no IS 'ลำดับ';
COMMENT ON COLUMN md_commission_rate.customer_id IS 'ลูกค้า (ว่าง = ทุกลูกค้า)';
COMMENT ON COLUMN md_commission_rate.item_id IS 'สินค้า (ว่าง = ทุกสินค้า)';
COMMENT ON COLUMN md_commission_rate.item_category_code IS 'หมวดสินค้า lookup 22 (เมื่อไม่ระบุสินค้า)';
COMMENT ON COLUMN md_commission_rate.rate IS 'อัตรา (% หรือ บาท/หน่วย ตามฐานของแบบ)';
COMMENT ON COLUMN md_commission_rate.remark IS 'หมายเหตุ';
COMMENT ON COLUMN md_commission_rate.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_commission_rate.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_commission_rate.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_commission_rate.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_commission_rate.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_commission_rate.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_commission_rate.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_commission_rate_scheme_line_no ON md_commission_rate (scheme_id, line_no) WHERE deleted_at IS NULL;

-- doc_commission_run: รอบค่าคอมมิชชั่น (HANDOFF 230) — บันทึก = ลงบัญชีตั้งค้างจ่ายทันที (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย แยกบรรทัดตามพนักงานขาย) · ยกเลิก = ใบสำคัญถูกยกเลิก รายการขายกลับไปคิดได้ใหม่  [Express: (ใหม่)]
CREATE TABLE doc_commission_run (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_no varchar(30) NOT NULL,
  date_from date NOT NULL,
  date_to date NOT NULL,
  accrual_date date NOT NULL,
  status char(1) DEFAULT 'N' NOT NULL CHECK (status IN ('N','C')),
  journal_id uuid,
  expense_account_id uuid,
  payable_account_id uuid,
  salesperson_count integer DEFAULT 0 NOT NULL,
  total_commission numeric(18,2) DEFAULT 0 NOT NULL,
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
COMMENT ON TABLE doc_commission_run IS 'รอบค่าคอมมิชชั่น (HANDOFF 230) — บันทึก = ลงบัญชีตั้งค้างจ่ายทันที (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย แยกบรรทัดตามพนักงานขาย) · ยกเลิก = ใบสำคัญถูกยกเลิก รายการขายกลับไปคิดได้ใหม่ | Express: (ใหม่)';
COMMENT ON COLUMN doc_commission_run.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_commission_run.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_commission_run.doc_no IS 'เลขที่ (CMปปดดนนนน)';
COMMENT ON COLUMN doc_commission_run.date_from IS 'งวดตั้งแต่';
COMMENT ON COLUMN doc_commission_run.date_to IS 'งวดถึง';
COMMENT ON COLUMN doc_commission_run.accrual_date IS 'วันที่ใบสำคัญตั้งค้างจ่าย';
COMMENT ON COLUMN doc_commission_run.status IS 'N=บันทึกแล้ว (ลงบัญชี) C=ยกเลิก';
COMMENT ON COLUMN doc_commission_run.journal_id IS 'ใบสำคัญตั้งค้างจ่าย';
COMMENT ON COLUMN doc_commission_run.expense_account_id IS 'บัญชีค่าคอมมิชชั่น (เดบิต)';
COMMENT ON COLUMN doc_commission_run.payable_account_id IS 'บัญชีค่าคอมมิชชั่นค้างจ่าย (เครดิต)';
COMMENT ON COLUMN doc_commission_run.salesperson_count IS 'จำนวนพนักงานขาย';
COMMENT ON COLUMN doc_commission_run.total_commission IS 'รวมค่าคอมฯ ตั้งค้างจ่าย';
COMMENT ON COLUMN doc_commission_run.note IS 'หมายเหตุ';
COMMENT ON COLUMN doc_commission_run.cancel_reason IS 'เหตุผลที่ยกเลิก';
COMMENT ON COLUMN doc_commission_run.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_commission_run.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_commission_run.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_commission_run.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_commission_run.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_commission_run.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_commission_run.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_doc_commission_run_company_date_to ON doc_commission_run (company_id, date_to);

-- doc_commission_run_person: ยอดค่าคอมมิชชั่นของพนักงานขายในรอบ  [Express: (ใหม่)]
CREATE TABLE doc_commission_run_person (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  salesperson_id uuid NOT NULL,
  scheme jsonb,
  target_amount numeric(18,2),
  base_total numeric(18,4) DEFAULT 0 NOT NULL,
  tier_rate numeric(18,4),
  commission numeric(18,2) DEFAULT 0 NOT NULL,
  carry_in numeric(18,2) DEFAULT 0 NOT NULL,
  accrued numeric(18,2) DEFAULT 0 NOT NULL,
  carry_out numeric(18,2) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_commission_run_person IS 'ยอดค่าคอมมิชชั่นของพนักงานขายในรอบ | Express: (ใหม่)';
COMMENT ON COLUMN doc_commission_run_person.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_commission_run_person.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_commission_run_person.run_id IS 'รอบค่าคอมมิชชั่น';
COMMENT ON COLUMN doc_commission_run_person.salesperson_id IS 'พนักงานขาย';
COMMENT ON COLUMN doc_commission_run_person.scheme IS 'แบบค่าคอมฯ ณ วันคำนวณ (รหัส ชื่อ ฐาน ขั้นบันได)';
COMMENT ON COLUMN doc_commission_run_person.target_amount IS 'เป้าการขายของงวด';
COMMENT ON COLUMN doc_commission_run_person.base_total IS 'ฐานรวม (ยอดขาย/กำไรขั้นต้น/จำนวน)';
COMMENT ON COLUMN doc_commission_run_person.tier_rate IS 'อัตราของขั้นที่ถึง (ขั้นบันได)';
COMMENT ON COLUMN doc_commission_run_person.commission IS 'ค่าคอมฯ ของงวด (รวมรายการ)';
COMMENT ON COLUMN doc_commission_run_person.carry_in IS 'ยอดติดลบยกมาจากรอบก่อน (ลดหนี้มากกว่าค่าคอมฯ)';
COMMENT ON COLUMN doc_commission_run_person.accrued IS 'ตั้งค้างจ่าย (ค่าคอมฯ + ยอดยกมา ถ้าไม่ติดลบ)';
COMMENT ON COLUMN doc_commission_run_person.carry_out IS 'ยอดติดลบยกไปรอบหน้า';
COMMENT ON COLUMN doc_commission_run_person.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_commission_run_person.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_commission_run_person.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_commission_run_person.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_commission_run_person.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_commission_run_person.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_commission_run_person.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_commission_run_person_run_salesperson ON doc_commission_run_person (run_id, salesperson_id) WHERE deleted_at IS NULL;

-- doc_commission_line: รายการที่คิดค่าคอมมิชชั่นในรอบ — รายการขาย/รับชำระที่อยู่ในรอบที่ยังไม่ยกเลิกไม่ถูกคิดซ้ำ  [Express: (ใหม่)]
CREATE TABLE doc_commission_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  run_person_id uuid NOT NULL,
  salesperson_id uuid NOT NULL,
  source_kind char(1) NOT NULL CHECK (source_kind IN ('I','S','D')),
  header_id uuid NOT NULL,
  doc_line_id uuid NOT NULL,
  settlement_id uuid,
  payment_header_id uuid,
  event_date date NOT NULL,
  customer_id uuid,
  item_id uuid,
  share numeric(18,4) DEFAULT 1 NOT NULL,
  qty numeric(18,4) DEFAULT 0 NOT NULL,
  sales_amount numeric(18,2) DEFAULT 0 NOT NULL,
  cost_amount numeric(18,2) DEFAULT 0 NOT NULL,
  base_amount numeric(18,4) DEFAULT 0 NOT NULL,
  rate numeric(18,4),
  rate_source varchar(60),
  commission numeric(18,2) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_commission_line IS 'รายการที่คิดค่าคอมมิชชั่นในรอบ — รายการขาย/รับชำระที่อยู่ในรอบที่ยังไม่ยกเลิกไม่ถูกคิดซ้ำ | Express: (ใหม่)';
COMMENT ON COLUMN doc_commission_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_commission_line.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_commission_line.run_id IS 'รอบค่าคอมมิชชั่น';
COMMENT ON COLUMN doc_commission_line.run_person_id IS 'พนักงานขายในรอบ';
COMMENT ON COLUMN doc_commission_line.salesperson_id IS 'พนักงานขาย';
COMMENT ON COLUMN doc_commission_line.source_kind IS 'I=บิล/ลดหนี้ ตามวันที่เอกสาร S=รับชำระ/ตัดหนี้ D=มัดจำที่หักในบิล';
COMMENT ON COLUMN doc_commission_line.header_id IS 'เอกสารขาย (IV HS DR CN)';
COMMENT ON COLUMN doc_commission_line.doc_line_id IS 'บรรทัดเอกสารขาย';
COMMENT ON COLUMN doc_commission_line.settlement_id IS 'การตัดชำระ (เกณฑ์เก็บเงินได้)';
COMMENT ON COLUMN doc_commission_line.payment_header_id IS 'ใบเสร็จ/เอกสารรับชำระ';
COMMENT ON COLUMN doc_commission_line.event_date IS 'วันที่ที่นับเข้างวด';
COMMENT ON COLUMN doc_commission_line.customer_id IS 'ลูกค้า';
COMMENT ON COLUMN doc_commission_line.item_id IS 'สินค้า';
COMMENT ON COLUMN doc_commission_line.share IS 'สัดส่วนของบรรทัดที่นับ (เกณฑ์เก็บเงินได้ = ยอดรับชำระ ÷ ยอดบิล)';
COMMENT ON COLUMN doc_commission_line.qty IS 'จำนวน (ติดลบ = ลดหนี้)';
COMMENT ON COLUMN doc_commission_line.sales_amount IS 'ยอดขายก่อน VAT (ติดลบ = ลดหนี้)';
COMMENT ON COLUMN doc_commission_line.cost_amount IS 'ต้นทุนขาย';
COMMENT ON COLUMN doc_commission_line.base_amount IS 'ฐานที่คิด';
COMMENT ON COLUMN doc_commission_line.rate IS 'อัตรา';
COMMENT ON COLUMN doc_commission_line.rate_source IS 'ที่มาของอัตรา (อัตราพื้นฐาน ขั้นที่ n สินค้า หมวด ลูกค้า)';
COMMENT ON COLUMN doc_commission_line.commission IS 'ค่าคอมฯ';
COMMENT ON COLUMN doc_commission_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_commission_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_commission_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_commission_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_commission_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_commission_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_commission_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_doc_commission_line_company_doc_line ON doc_commission_line (company_id, doc_line_id);
CREATE INDEX ix_doc_commission_line_company_header ON doc_commission_line (company_id, header_id);
CREATE INDEX ix_doc_commission_line_company_payment_header ON doc_commission_line (company_id, payment_header_id);
CREATE INDEX ix_doc_commission_line_run ON doc_commission_line (run_id);

ALTER TABLE md_salesperson ADD COLUMN salesperson_kind char(1) DEFAULT 'E' NOT NULL CHECK (salesperson_kind IN ('E','P','C'));
ALTER TABLE md_salesperson ADD COLUMN employee_id uuid;
ALTER TABLE md_salesperson ADD COLUMN supplier_id uuid;
ALTER TABLE md_salesperson ADD COLUMN commission_scheme_id uuid;
COMMENT ON COLUMN md_salesperson.salesperson_kind IS 'ค่าคอมมิชชั่น (HANDOFF 230): E=พนักงานของบริษัท (จ่ายผ่านรอบเงินเดือน ภ.ง.ด.1) P=ตัวแทนภายนอก บุคคลธรรมดา (ใบสำคัญจ่าย หักภาษีแบบ ภ.ง.ด.1) C=ตัวแทนภายนอก นิติบุคคล (ใบสำคัญจ่าย หัก 3% ภ.ง.ด.53)';
COMMENT ON COLUMN md_salesperson.employee_id IS 'พนักงานในทะเบียนเงินเดือน (ไม่บังคับ · พนักงาน 1 คนผูกพนักงานขายได้ 1 รหัส) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือน';
COMMENT ON COLUMN md_salesperson.supplier_id IS 'ผู้จำหน่ายของตัวแทนภายนอก (จ่ายค่าคอมฯ ด้วยใบสำคัญจ่าย · ผู้จำหน่าย 1 รายผูกพนักงานขายได้ 1 รหัส)';
COMMENT ON COLUMN md_salesperson.commission_scheme_id IS 'แบบค่าคอมมิชชั่น (ว่าง = อัตราค่าคอมฯ % ของยอดขายก่อน VAT เมื่อเก็บเงินได้แล้ว)';
ALTER TABLE pay_run_line ADD COLUMN salesperson_id uuid;
COMMENT ON COLUMN pay_run_line.source IS 'WAGE RECUR MANUAL IMPORT SYSTEM COMMISSION (ค่าคอมฯ ค้างจ่ายที่ดึงเข้ารอบ — ลงบัญชีตัดค่าคอมฯ ค้างจ่าย HANDOFF 230)';
COMMENT ON COLUMN pay_run_line.salesperson_id IS 'พนักงานขายของค่าคอมฯ ที่จ่ายในบรรทัดนี้ (source COMMISSION)';
ALTER TABLE pay_run_line DROP CONSTRAINT IF EXISTS pay_run_line_source_check;
ALTER TABLE pay_run_line ADD CONSTRAINT pay_run_line_source_check CHECK (source IN ('WAGE','RECUR','MANUAL','IMPORT','SYSTEM','COMMISSION'));

ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_employee_id ON md_salesperson (employee_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_supplier_id ON md_salesperson (supplier_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_commission_scheme_id FOREIGN KEY (commission_scheme_id) REFERENCES md_commission_scheme(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_commission_scheme_id ON md_salesperson (commission_scheme_id);
ALTER TABLE md_commission_scheme ADD CONSTRAINT fk_md_commission_scheme_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_scheme_company_id ON md_commission_scheme (company_id);
ALTER TABLE md_commission_scheme ADD CONSTRAINT fk_md_commission_scheme_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_scheme_created_by ON md_commission_scheme (created_by);
ALTER TABLE md_commission_scheme ADD CONSTRAINT fk_md_commission_scheme_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_scheme_updated_by ON md_commission_scheme (updated_by);
ALTER TABLE md_commission_tier ADD CONSTRAINT fk_md_commission_tier_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_tier_company_id ON md_commission_tier (company_id);
ALTER TABLE md_commission_tier ADD CONSTRAINT fk_md_commission_tier_scheme_id FOREIGN KEY (scheme_id) REFERENCES md_commission_scheme(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_tier_scheme_id ON md_commission_tier (scheme_id);
ALTER TABLE md_commission_tier ADD CONSTRAINT fk_md_commission_tier_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_tier_created_by ON md_commission_tier (created_by);
ALTER TABLE md_commission_tier ADD CONSTRAINT fk_md_commission_tier_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_tier_updated_by ON md_commission_tier (updated_by);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_company_id ON md_commission_rate (company_id);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_scheme_id FOREIGN KEY (scheme_id) REFERENCES md_commission_scheme(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_scheme_id ON md_commission_rate (scheme_id);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_customer_id ON md_commission_rate (customer_id);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_item_id ON md_commission_rate (item_id);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_created_by ON md_commission_rate (created_by);
ALTER TABLE md_commission_rate ADD CONSTRAINT fk_md_commission_rate_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_commission_rate_updated_by ON md_commission_rate (updated_by);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_salesperson_id ON pay_run_line (salesperson_id);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_company_id ON doc_commission_run (company_id);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_journal_id ON doc_commission_run (journal_id);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_expense_account_id FOREIGN KEY (expense_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_expense_account_id ON doc_commission_run (expense_account_id);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_payable_account_id FOREIGN KEY (payable_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_payable_account_id ON doc_commission_run (payable_account_id);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_created_by ON doc_commission_run (created_by);
ALTER TABLE doc_commission_run ADD CONSTRAINT fk_doc_commission_run_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_updated_by ON doc_commission_run (updated_by);
ALTER TABLE doc_commission_run_person ADD CONSTRAINT fk_doc_commission_run_person_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_person_company_id ON doc_commission_run_person (company_id);
ALTER TABLE doc_commission_run_person ADD CONSTRAINT fk_doc_commission_run_person_run_id FOREIGN KEY (run_id) REFERENCES doc_commission_run(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_person_run_id ON doc_commission_run_person (run_id);
ALTER TABLE doc_commission_run_person ADD CONSTRAINT fk_doc_commission_run_person_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_person_salesperson_id ON doc_commission_run_person (salesperson_id);
ALTER TABLE doc_commission_run_person ADD CONSTRAINT fk_doc_commission_run_person_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_person_created_by ON doc_commission_run_person (created_by);
ALTER TABLE doc_commission_run_person ADD CONSTRAINT fk_doc_commission_run_person_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_run_person_updated_by ON doc_commission_run_person (updated_by);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_company_id ON doc_commission_line (company_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_run_id FOREIGN KEY (run_id) REFERENCES doc_commission_run(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_run_id ON doc_commission_line (run_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_run_person_id FOREIGN KEY (run_person_id) REFERENCES doc_commission_run_person(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_run_person_id ON doc_commission_line (run_person_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_salesperson_id ON doc_commission_line (salesperson_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_header_id ON doc_commission_line (header_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_doc_line_id FOREIGN KEY (doc_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_doc_line_id ON doc_commission_line (doc_line_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_settlement_id FOREIGN KEY (settlement_id) REFERENCES doc_settlement(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_settlement_id ON doc_commission_line (settlement_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_payment_header_id FOREIGN KEY (payment_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_payment_header_id ON doc_commission_line (payment_header_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_customer_id ON doc_commission_line (customer_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_item_id ON doc_commission_line (item_id);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_created_by ON doc_commission_line (created_by);
ALTER TABLE doc_commission_line ADD CONSTRAINT fk_doc_commission_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_commission_line_updated_by ON doc_commission_line (updated_by);
CREATE TRIGGER trg_md_commission_scheme_ver BEFORE UPDATE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_tier_ver BEFORE UPDATE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_rate_ver BEFORE UPDATE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_run_ver BEFORE UPDATE ON doc_commission_run FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_run_person_ver BEFORE UPDATE ON doc_commission_run_person FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_line_ver BEFORE UPDATE ON doc_commission_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_scheme_log AFTER INSERT OR UPDATE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_tier_log AFTER INSERT OR UPDATE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_rate_log AFTER INSERT OR UPDATE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_scheme_del AFTER DELETE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_tier_del AFTER DELETE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_rate_del AFTER DELETE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_scheme_rid BEFORE INSERT ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_commission_tier_rid BEFORE INSERT ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_commission_rate_rid BEFORE INSERT ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_run_rid BEFORE INSERT ON doc_commission_run FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_run_person_rid BEFORE INSERT ON doc_commission_run_person FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_line_rid BEFORE INSERT ON doc_commission_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- ข้อมูลของบริษัท: เห็นเฉพาะบริษัทที่เลือก (แบบ 0007 / 0074 / 0088 / 0092)
ALTER TABLE md_commission_scheme ENABLE ROW LEVEL SECURITY;
ALTER TABLE md_commission_tier ENABLE ROW LEVEL SECURITY;
ALTER TABLE md_commission_rate ENABLE ROW LEVEL SECURITY;
ALTER TABLE doc_commission_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE doc_commission_run_person ENABLE ROW LEVEL SECURITY;
ALTER TABLE doc_commission_line ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON md_commission_scheme TO buddy_app;
  CREATE POLICY buddy_company ON md_commission_scheme TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON md_commission_tier TO buddy_app;
  CREATE POLICY buddy_company ON md_commission_tier TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON md_commission_rate TO buddy_app;
  CREATE POLICY buddy_company ON md_commission_rate TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON doc_commission_run TO buddy_app;
  CREATE POLICY buddy_company ON doc_commission_run TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON doc_commission_run_person TO buddy_app;
  CREATE POLICY buddy_company ON doc_commission_run_person TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON doc_commission_line TO buddy_app;
  CREATE POLICY buddy_company ON doc_commission_line TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
