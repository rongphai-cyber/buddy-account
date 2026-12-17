-- =====================================================================
-- Buddy Account — โครงสร้างฐานข้อมูล (ออกแบบตามโครงสร้างโปรแกรม Express)
-- สร้างอัตโนมัติจาก spec.py  — อย่าแก้ไฟล์นี้ด้วยมือ ให้แก้ spec แล้วสร้างใหม่
-- =====================================================================
-- ต้องใช้ PostgreSQL 13+ (gen_random_uuid มีในตัว) — ใช้ได้ทั้ง PostgreSQL และ PGlite

-- sys_package: แพ็กเกจบริการ (HANDOFF 185 · เจ้าของ 25/11/2569 แบบ A เอกสาร+ไฟล์) — ราคาต่อปี ไม่รวม VAT · ขีดจำกัดบริษัท ผู้ใช้ เอกสาร/เดือน พื้นที่ไฟล์ AI/เดือน + อัตราส่วนเกิน · ผู้ให้บริการแก้/เพิ่มได้ · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
CREATE TABLE sys_package (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code varchar(20) NOT NULL,
  name_th varchar(120) NOT NULL,
  price_year numeric(18,2) DEFAULT 0 NOT NULL,
  max_companies integer,
  max_users integer,
  docs_per_month integer,
  file_quota_mb integer,
  ai_per_month integer,
  over_company_year numeric(18,2) DEFAULT 0 NOT NULL,
  over_user_year numeric(18,2) DEFAULT 0 NOT NULL,
  over_doc numeric(18,2) DEFAULT 0 NOT NULL,
  over_file_gb_month numeric(18,2) DEFAULT 0 NOT NULL,
  over_ai numeric(18,2) DEFAULT 0 NOT NULL,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  sort_order integer DEFAULT 0 NOT NULL,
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
COMMENT ON TABLE sys_package IS 'แพ็กเกจบริการ (HANDOFF 185 · เจ้าของ 25/11/2569 แบบ A เอกสาร+ไฟล์) — ราคาต่อปี ไม่รวม VAT · ขีดจำกัดบริษัท ผู้ใช้ เอกสาร/เดือน พื้นที่ไฟล์ AI/เดือน + อัตราส่วนเกิน · ผู้ให้บริการแก้/เพิ่มได้ · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_package.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_package.code IS 'รหัสแพ็กเกจ';
COMMENT ON COLUMN sys_package.name_th IS 'ชื่อแพ็กเกจ';
COMMENT ON COLUMN sys_package.price_year IS 'ราคาต่อปี (บาท ไม่รวม VAT)';
COMMENT ON COLUMN sys_package.max_companies IS 'จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_package.max_users IS 'จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_package.docs_per_month IS 'เอกสารต่อเดือน (ว่าง = ไม่จำกัด · เกินแล้วคิดส่วนเกิน ไม่หยุด)';
COMMENT ON COLUMN sys_package.file_quota_mb IS 'พื้นที่ไฟล์ (MB · ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_package.ai_per_month IS 'หน่วย AI ต่อเดือน (HANDOFF 340 · อ่านบิลรุ่นประหยัด 1 ใบ = 1 หน่วย · ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_package.over_company_year IS 'ส่วนเกิน: บริษัทเพิ่ม บาทต่อปี';
COMMENT ON COLUMN sys_package.over_user_year IS 'ส่วนเกิน: ผู้ใช้เพิ่ม บาทต่อปี';
COMMENT ON COLUMN sys_package.over_doc IS 'ส่วนเกิน: บาทต่อเอกสาร';
COMMENT ON COLUMN sys_package.over_file_gb_month IS 'ส่วนเกิน: บาทต่อ GB ต่อเดือน';
COMMENT ON COLUMN sys_package.over_ai IS 'ส่วนเกิน: บาทต่อหน่วย AI ที่เกิน (HANDOFF 340)';
COMMENT ON COLUMN sys_package.status IS 'A=ใช้ได้ I=เลิกขาย (ลูกค้าเดิมยังใช้ต่อ)';
COMMENT ON COLUMN sys_package.sort_order IS 'ลำดับแสดง';
COMMENT ON COLUMN sys_package.remark IS 'หมายเหตุ';
COMMENT ON COLUMN sys_package.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_package.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_package.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_package.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_package.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_package.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_package.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_package_code ON sys_package (code) WHERE deleted_at IS NULL;

-- sys_tenant: ลูกค้าผู้ใช้บริการ (tenant) — หนึ่งรายมีได้หลายบริษัท ข้อมูลแต่ละรายแยกขาดจากกัน — Buddy Account  [Express: (ใหม่)]
CREATE TABLE sys_tenant (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code varchar(20) NOT NULL,
  name varchar(120) NOT NULL,
  contact_email varchar(120),
  contact_phone varchar(60),
  plan varchar(20) DEFAULT 'standard' NOT NULL,
  max_companies integer,
  max_users integer,
  expires_on date,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','S','I')),
  suspend_reason varchar(10) CHECK (suspend_reason IN ('UNPAID','OTHER')),
  dpa_signed_on date,
  terminated_on date,
  purge_after date,
  purged_at timestamptz,
  moved_to varchar(200),
  idle_logout_minutes integer DEFAULT 60 NOT NULL CHECK (idle_logout_minutes IN (0,15,30,60,120,240,480)),
  require_mfa boolean DEFAULT false NOT NULL,
  single_session boolean DEFAULT false NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  contact_email_changed_at timestamptz,
  package_id uuid,
  docs_per_month integer,
  file_quota_mb integer,
  ai_per_month integer,
  over_action char(1) DEFAULT 'W' NOT NULL CHECK (over_action IN ('W','S')),
  ai_payer char(1) DEFAULT 'P' NOT NULL CHECK (ai_payer IN ('C','P')),
  ai_limit_usd numeric(18,2) DEFAULT 20,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_tenant IS 'ลูกค้าผู้ใช้บริการ (tenant) — หนึ่งรายมีได้หลายบริษัท ข้อมูลแต่ละรายแยกขาดจากกัน — Buddy Account | Express: (ใหม่)';
COMMENT ON COLUMN sys_tenant.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_tenant.code IS 'รหัสลูกค้าผู้ใช้บริการ';
COMMENT ON COLUMN sys_tenant.name IS 'ชื่อลูกค้าผู้ใช้บริการ (เจ้าของบัญชี)';
COMMENT ON COLUMN sys_tenant.contact_email IS 'อีเมลผู้ติดต่อ';
COMMENT ON COLUMN sys_tenant.contact_phone IS 'โทรศัพท์ผู้ติดต่อ';
COMMENT ON COLUMN sys_tenant.plan IS 'แพ็กเกจ';
COMMENT ON COLUMN sys_tenant.max_companies IS 'จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_tenant.max_users IS 'จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_tenant.expires_on IS 'วันหมดอายุการใช้งาน';
COMMENT ON COLUMN sys_tenant.status IS 'A=ใช้งาน S=ระงับ I=เลิกใช้';
COMMENT ON COLUMN sys_tenant.suspend_reason IS 'เหตุที่ระงับ (สถานะ S): UNPAID=ค้างชำระ (นับ 30 วันแล้วลบข้อมูล) OTHER=เหตุอื่น เช่น ความปลอดภัย (ไม่นับ) · HANDOFF 186';
COMMENT ON COLUMN sys_tenant.dpa_signed_on IS 'วันที่ลงนามข้อตกลงการประมวลผลข้อมูลส่วนบุคคล (DPA) กับผู้ให้บริการ (T0.17)';
COMMENT ON COLUMN sys_tenant.terminated_on IS 'วันที่เลิกใช้บริการ (ตั้งเมื่อเปลี่ยนสถานะเป็น I)';
COMMENT ON COLUMN sys_tenant.purge_after IS 'ลบข้อมูลได้ตั้งแต่วันนี้ (เลิกใช้บริการ หรือระงับเพราะค้างชำระ + 30 วัน · HANDOFF 186 — ระหว่างนี้ลูกค้าขอสำเนาข้อมูลได้ · ผู้ให้บริการลบเองพร้อมพิมพ์รหัสยืนยัน)';
COMMENT ON COLUMN sys_tenant.purged_at IS 'ลบข้อมูลทั้งหมดของลูกค้าแล้วเมื่อ (เหลือเฉพาะรหัสและแฟ้มบันทึกเหตุการณ์)';
COMMENT ON COLUMN sys_tenant.moved_to IS 'ย้ายไปใช้เซิร์ฟเวอร์/ฐานข้อมูลแยกแล้ว: ที่อยู่ใหม่ (T0.18) — ผู้ใช้เข้าระบบที่นี่ไม่ได้ ระบบบอกที่อยู่ใหม่';
COMMENT ON COLUMN sys_tenant.idle_logout_minutes IS 'ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งานครบกี่นาที (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น 60 · 0 = ไม่ออกเอง ใช้ได้ครบอายุ session) — หน้าจอเตือนก่อน 1 นาที · เซิร์ฟเวอร์ปิด session ที่เกินเวลา + 2 นาที (เจ้าของ 16/12/2569)';
COMMENT ON COLUMN sys_tenant.require_mfa IS 'บังคับยืนยันตัวตนสองขั้นทุกผู้ใช้ของลูกค้านี้ (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น ปิด — ผู้ดูแลระบบบังคับเสมอ · ไม่ใช้กับเจ้าหน้าที่ผู้ให้บริการ · HANDOFF 146)';
COMMENT ON COLUMN sys_tenant.single_session IS '1 รหัสเข้าได้ทีละ 1 เครื่อง ทุกผู้ใช้ของลูกค้านี้ (ผู้ให้บริการตั้งที่หน้า ลูกค้าผู้ใช้บริการ · ค่าเริ่มต้น ปิด) — เข้าระบบจากเครื่องใหม่ = เครื่องเดิมออกจากระบบ · HANDOFF 156';
COMMENT ON COLUMN sys_tenant.is_demo IS 'ข้อมูลตัวอย่าง/ทดลอง (HANDOFF 204): เจ้าหน้าที่ผู้ให้บริการเข้าบริษัทของลูกค้านี้ได้ · ไม่ใช่ = ผู้ให้บริการเห็นเฉพาะข้อมูลภาพรวม (บริษัท ผู้ใช้ การใช้งาน) ไม่เห็น/ไม่แก้ข้อมูลบัญชี · ผู้ให้บริการตั้งที่ศูนย์ผู้ให้บริการเท่านั้น (บันทึกเหตุการณ์)';
COMMENT ON COLUMN sys_tenant.contact_email_changed_at IS 'เวลาที่เปลี่ยนอีเมลผู้ติดต่อครั้งล่าสุด (HANDOFF 204): ลิงก์ตั้งรหัสผ่านที่ผู้ให้บริการสั่งส่งไปอีเมลนี้ไม่ได้ภายใน 7 วันหลังเปลี่ยน — กันเปลี่ยนเป็นอีเมลตัวเองแล้วยึดบัญชีลูกค้า';
COMMENT ON COLUMN sys_tenant.package_id IS 'แพ็กเกจบริการ (HANDOFF 185 · ว่าง = ไม่มีแพ็กเกจ ไม่จำกัด · max_companies/max_users ของลูกค้า = ค่าที่ทับแพ็กเกจ)';
COMMENT ON COLUMN sys_tenant.docs_per_month IS 'เอกสารต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ)';
COMMENT ON COLUMN sys_tenant.file_quota_mb IS 'พื้นที่ไฟล์ MB ของลูกค้านี้ (ว่าง = ตามแพ็กเกจ)';
COMMENT ON COLUMN sys_tenant.ai_per_month IS 'หน่วย AI ต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ · HANDOFF 340)';
COMMENT ON COLUMN sys_tenant.over_action IS 'ไฟล์/AI ครบ 100%: W=เตือนและคิดเงินส่วนเกิน S=หยุด (เอกสารไม่หยุดเด็ดขาด)';
COMMENT ON COLUMN sys_tenant.ai_payer IS 'ผู้จ่ายค่า AI (HANDOFF 190): C=ลูกค้าจ่ายเอง ใช้กุญแจ API ของบริษัท (ไม่นับหน่วย AI ของแพ็กเกจ ไม่คิดส่วนเกิน AI) · P=WTS จ่ายให้ (ค่าเริ่มต้นของลูกค้าใหม่ตั้งแต่ HANDOFF 340) ใช้กุญแจของผู้ให้บริการ เพดานต่อเดือนรวมทุกบริษัทของลูกค้า (นับหน่วย AI/ชุดเติม/ส่วนเกินตามแพ็กเกจ) — ผู้ให้บริการตั้งเท่านั้น';
COMMENT ON COLUMN sys_tenant.ai_limit_usd IS 'เพดานค่า AI ต่อเดือน (ดอลลาร์สหรัฐ) เมื่อ WTS จ่ายให้ — รวมทุกบริษัทของลูกค้า · ค่าเริ่มต้น 20 · ว่าง = ไม่จำกัด (HANDOFF 190)';
COMMENT ON COLUMN sys_tenant.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_tenant.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_tenant.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_tenant.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_tenant.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_tenant.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_tenant.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_tenant_code ON sys_tenant (code) WHERE deleted_at IS NULL;

-- sys_tenant_module: โมดูล/โปรแกรมที่ลูกค้าผู้ใช้บริการใช้ได้ (WTS Solutions: Buddy POS Living HR Hotel Spa) — Hub อ่านเพื่อแสดงไทล์ (docs/17 B0.6)  [Express: (ใหม่)]
CREATE TABLE sys_tenant_module (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  module_key varchar(20) NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  valid_to date,
  seats integer,
  remark varchar(200),
  app_url varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_tenant_module IS 'โมดูล/โปรแกรมที่ลูกค้าผู้ใช้บริการใช้ได้ (WTS Solutions: Buddy POS Living HR Hotel Spa) — Hub อ่านเพื่อแสดงไทล์ (docs/17 B0.6) | Express: (ใหม่)';
COMMENT ON COLUMN sys_tenant_module.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_tenant_module.tenant_id IS 'ลูกค้าผู้ใช้บริการ';
COMMENT ON COLUMN sys_tenant_module.module_key IS 'โมดูล: buddy pos living hr hotel spa';
COMMENT ON COLUMN sys_tenant_module.enabled IS 'เปิดใช้';
COMMENT ON COLUMN sys_tenant_module.valid_to IS 'ใช้ได้ถึงวันที่ (ว่าง = ไม่หมดอายุ)';
COMMENT ON COLUMN sys_tenant_module.seats IS 'จำนวนผู้ใช้/เครื่องที่ซื้อ (ว่าง = ไม่จำกัด)';
COMMENT ON COLUMN sys_tenant_module.remark IS 'หมายเหตุ (เลขที่สัญญา/ใบเสนอราคา)';
COMMENT ON COLUMN sys_tenant_module.app_url IS 'ที่อยู่หน้าเว็บของโปรแกรมสำหรับลูกค้านี้ — Hub เปิดพร้อมบัตรผ่าน (docs/17 B6) เช่น https://wtspos.example.com/office/';
COMMENT ON COLUMN sys_tenant_module.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_tenant_module.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_tenant_module.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_tenant_module.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_tenant_module.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_tenant_module.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_tenant_module.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_tenant_module_tenant_module_key ON sys_tenant_module (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), module_key) WHERE deleted_at IS NULL;

-- sys_company_move_request: คำขอย้ายบริษัทข้ามลูกค้า (HANDOFF 204 C2) — ผู้ให้บริการขอ แล้วผู้ดูแลระบบ (ADMIN) ของลูกค้าเดิมยืนยันในบัญชีของตัวเองก่อนย้าย  [Express: (ใหม่)]
CREATE TABLE sys_company_move_request (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  source_tenant_id uuid NOT NULL,
  target_tenant_id uuid NOT NULL,
  company_ids jsonb NOT NULL,
  company_codes varchar(200) NOT NULL,
  status char(1) DEFAULT 'P' NOT NULL CHECK (status IN ('P','A','R','X')),
  expires_at timestamptz NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  result jsonb,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_company_move_request IS 'คำขอย้ายบริษัทข้ามลูกค้า (HANDOFF 204 C2) — ผู้ให้บริการขอ แล้วผู้ดูแลระบบ (ADMIN) ของลูกค้าเดิมยืนยันในบัญชีของตัวเองก่อนย้าย | Express: (ใหม่)';
COMMENT ON COLUMN sys_company_move_request.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_company_move_request.source_tenant_id IS 'ลูกค้าเดิม (ผู้ยืนยัน)';
COMMENT ON COLUMN sys_company_move_request.target_tenant_id IS 'ลูกค้าปลายทาง';
COMMENT ON COLUMN sys_company_move_request.company_ids IS 'บริษัทที่จะย้าย (รหัสแถว)';
COMMENT ON COLUMN sys_company_move_request.company_codes IS 'รหัสบริษัทที่จะย้าย (แสดงผล)';
COMMENT ON COLUMN sys_company_move_request.status IS 'P=รอผู้ดูแลของลูกค้าเดิมยืนยัน A=ยืนยันและย้ายแล้ว R=ลูกค้าปฏิเสธ X=ผู้ให้บริการยกเลิก';
COMMENT ON COLUMN sys_company_move_request.expires_at IS 'หมดอายุคำขอ (ยังไม่ยืนยัน = ใช้ไม่ได้)';
COMMENT ON COLUMN sys_company_move_request.decided_by IS 'ผู้ยืนยัน/ปฏิเสธ (ผู้ดูแลของลูกค้าเดิม)';
COMMENT ON COLUMN sys_company_move_request.decided_at IS 'เวลาที่ยืนยัน/ปฏิเสธ';
COMMENT ON COLUMN sys_company_move_request.result IS 'ผลการย้าย (จำนวนผู้ใช้ สิทธิ์ กุญแจ API ที่เปลี่ยน)';
COMMENT ON COLUMN sys_company_move_request.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_company_move_request.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_company_move_request.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_company_move_request.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_company_move_request.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_company_move_request.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_company_move_request.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- sys_platform_setting: ค่าตั้งของผู้ให้บริการ (ทั้งระบบ ไม่ใช่ของบริษัท) เช่น อีเมลรับแจ้งเตือนใบสมัคร Reply-To ผู้ส่ง (HANDOFF 187) — เก็บในฐานข้อมูล ไม่อยู่ใน repo · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
CREATE TABLE sys_platform_setting (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  key varchar(40) NOT NULL,
  value jsonb NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_platform_setting IS 'ค่าตั้งของผู้ให้บริการ (ทั้งระบบ ไม่ใช่ของบริษัท) เช่น อีเมลรับแจ้งเตือนใบสมัคร Reply-To ผู้ส่ง (HANDOFF 187) — เก็บในฐานข้อมูล ไม่อยู่ใน repo · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_platform_setting.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_platform_setting.key IS 'ชื่อค่า เช่น mail.signup_notify';
COMMENT ON COLUMN sys_platform_setting.value IS 'ค่า (JSON)';
COMMENT ON COLUMN sys_platform_setting.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_platform_setting.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_platform_setting.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_platform_setting.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_platform_setting.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_platform_setting.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_platform_setting.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_platform_setting_key ON sys_platform_setting (key) WHERE deleted_at IS NULL;

-- sys_signup: ใบสมัครใช้งานจากหน้าสมัครเอง (ข้อกำหนดเจ้าของ 30/10/2569) — ผู้ให้บริการอนุมัติแล้วสร้างลูกค้าผู้ใช้บริการ + ผู้ดูแลคนแรก  [Express: (ใหม่)]
CREATE TABLE sys_signup (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  business_name varchar(120) NOT NULL,
  contact_name varchar(120) NOT NULL,
  contact_email varchar(120) NOT NULL,
  contact_phone varchar(60) NOT NULL,
  tax_id varchar(13),
  business_template varchar(10),
  username varchar(30) NOT NULL,
  password_hash varchar(100),
  accepted_terms_at timestamptz NOT NULL,
  client_ip varchar(60),
  status char(1) DEFAULT 'P' NOT NULL CHECK (status IN ('P','A','R')),
  tenant_id uuid,
  decided_by uuid,
  decided_at timestamptz,
  reject_reason varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_signup IS 'ใบสมัครใช้งานจากหน้าสมัครเอง (ข้อกำหนดเจ้าของ 30/10/2569) — ผู้ให้บริการอนุมัติแล้วสร้างลูกค้าผู้ใช้บริการ + ผู้ดูแลคนแรก | Express: (ใหม่)';
COMMENT ON COLUMN sys_signup.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_signup.business_name IS 'ชื่อกิจการ/ร้านที่สมัคร';
COMMENT ON COLUMN sys_signup.contact_name IS 'ชื่อผู้สมัคร (ผู้ติดต่อ)';
COMMENT ON COLUMN sys_signup.contact_email IS 'อีเมลผู้ติดต่อ';
COMMENT ON COLUMN sys_signup.contact_phone IS 'โทรศัพท์ผู้ติดต่อ';
COMMENT ON COLUMN sys_signup.tax_id IS 'เลขประจำตัวผู้เสียภาษีของกิจการ (ไม่บังคับ) — ใช้ตั้งบริษัทแรกเมื่ออนุมัติ (HANDOFF 154)';
COMMENT ON COLUMN sys_signup.business_template IS 'ประเภทธุรกิจที่เลือกตอนสมัคร (TRADE ซื้อมาขายไป · SERVICE บริการ · MFG ผลิต · BLANK ว่าง) — ข้อมูลตั้งต้นของบริษัทแรกเมื่ออนุมัติ (HANDOFF 160)';
COMMENT ON COLUMN sys_signup.username IS 'รหัสผู้ใช้ที่ขอ (ผู้ดูแลคนแรกของลูกค้า)';
COMMENT ON COLUMN sys_signup.password_hash IS 'รหัสผ่านที่ตั้ง (bcrypt) — ล้างทิ้งเมื่ออนุมัติ/ไม่อนุมัติแล้ว';
COMMENT ON COLUMN sys_signup.accepted_terms_at IS 'เวลาที่ยอมรับเงื่อนไขการใช้บริการและข้อตกลงข้อมูลส่วนบุคคล';
COMMENT ON COLUMN sys_signup.client_ip IS 'IP ที่ส่งใบสมัคร (กันสแปม)';
COMMENT ON COLUMN sys_signup.status IS 'P=รออนุมัติ A=อนุมัติแล้ว R=ไม่อนุมัติ';
COMMENT ON COLUMN sys_signup.tenant_id IS 'ลูกค้าผู้ใช้บริการที่สร้างจากใบสมัครนี้';
COMMENT ON COLUMN sys_signup.decided_by IS 'ผู้อนุมัติ/ไม่อนุมัติ (ว่าง = อนุมัติอัตโนมัติ)';
COMMENT ON COLUMN sys_signup.decided_at IS 'เวลาที่อนุมัติ/ไม่อนุมัติ';
COMMENT ON COLUMN sys_signup.reject_reason IS 'เหตุผลที่ไม่อนุมัติ';
COMMENT ON COLUMN sys_signup.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_signup.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_signup.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_signup.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_signup.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_signup.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_signup.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- sys_mail_log: อีเมลที่ระบบส่ง (HANDOFF 187): แจ้งผู้ให้บริการเมื่อมีใบสมัคร · แจ้งผู้สมัครว่าได้รับ/อนุมัติ/ไม่อนุมัติ — สถานะต่อใบสมัครและชนิด ส่งใหม่ได้ · ไม่เก็บเนื้อหา (สร้างใหม่จากใบสมัครตอนส่งซ้ำ) · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
CREATE TABLE sys_mail_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  signup_id uuid,
  tenant_id uuid,
  kind varchar(20) NOT NULL,
  recipients varchar(500) NOT NULL,
  subject varchar(200),
  status char(1) NOT NULL CHECK (status IN ('S','F','K')),
  message_id varchar(200),
  error varchar(500),
  attempts integer DEFAULT 1 NOT NULL,
  last_attempt_at timestamptz NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_mail_log IS 'อีเมลที่ระบบส่ง (HANDOFF 187): แจ้งผู้ให้บริการเมื่อมีใบสมัคร · แจ้งผู้สมัครว่าได้รับ/อนุมัติ/ไม่อนุมัติ — สถานะต่อใบสมัครและชนิด ส่งใหม่ได้ · ไม่เก็บเนื้อหา (สร้างใหม่จากใบสมัครตอนส่งซ้ำ) · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_mail_log.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_mail_log.signup_id IS 'ใบสมัครที่เกี่ยวข้อง';
COMMENT ON COLUMN sys_mail_log.tenant_id IS 'ลูกค้าผู้ใช้บริการ (เมื่ออนุมัติแล้ว)';
COMMENT ON COLUMN sys_mail_log.kind IS 'ชนิด: SIGNUP_NOTIFY แจ้งผู้ให้บริการ · SIGNUP_RECEIVED ได้รับใบสมัคร · SIGNUP_APPROVED อนุมัติแล้ว · SIGNUP_REJECTED ไม่อนุมัติ';
COMMENT ON COLUMN sys_mail_log.recipients IS 'ผู้รับ (คั่นด้วยจุลภาค)';
COMMENT ON COLUMN sys_mail_log.subject IS 'หัวเรื่อง';
COMMENT ON COLUMN sys_mail_log.status IS 'S=ส่งแล้ว F=ส่งไม่สำเร็จ K=ไม่ได้ส่ง (ปิดการส่งอีเมล/ไม่มีผู้รับ)';
COMMENT ON COLUMN sys_mail_log.message_id IS 'รหัสข้อความจากผู้ให้บริการส่งอีเมล';
COMMENT ON COLUMN sys_mail_log.error IS 'ข้อผิดพลาด (ไม่มีความลับ)';
COMMENT ON COLUMN sys_mail_log.attempts IS 'จำนวนครั้งที่ส่ง';
COMMENT ON COLUMN sys_mail_log.last_attempt_at IS 'ส่งครั้งล่าสุดเมื่อ';
COMMENT ON COLUMN sys_mail_log.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_mail_log.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_mail_log.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_mail_log.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_mail_log.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_mail_log.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_mail_log.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_sys_mail_log_signup_kind ON sys_mail_log (signup_id, kind);

-- sys_company: บริษัท (หนึ่งฐานข้อมูลรองรับหลายบริษัท)  [Express: ISINFO + ทะเบียนบริษัท (บทที่ 4)]
CREATE TABLE sys_company (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  address_th text,
  address_en text,
  zip_code varchar(5),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  tax_id varchar(13),
  trade_reg_no varchar(20),
  social_security_no varchar(20),
  base_currency varchar(3) DEFAULT 'THB' NOT NULL,
  year_system char(1) DEFAULT 'B' NOT NULL CHECK (year_system IN ('B','C')),
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  mcp_enabled boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_company IS 'บริษัท (หนึ่งฐานข้อมูลรองรับหลายบริษัท) | Express: ISINFO + ทะเบียนบริษัท (บทที่ 4)';
COMMENT ON COLUMN sys_company.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_company.tenant_id IS 'ลูกค้าผู้ใช้บริการที่เป็นเจ้าของบริษัทนี้';
COMMENT ON COLUMN sys_company.code IS 'รหัสบริษัท (เดิมคือชื่อโฟลเดอร์ข้อมูล เช่น TESTRice) [Express: DATA PATH]';
COMMENT ON COLUMN sys_company.name_th IS 'ชื่อกิจการภาษาไทย [Express: ISINFO.THINAM]';
COMMENT ON COLUMN sys_company.name_en IS 'ชื่อกิจการภาษาอังกฤษ [Express: ISINFO.ENGNAM]';
COMMENT ON COLUMN sys_company.address_th IS 'ที่อยู่ภาษาไทย [Express: ISINFO.ADDR01+ADDR02]';
COMMENT ON COLUMN sys_company.address_en IS 'ที่อยู่ภาษาอังกฤษ [Express: ISINFO.ADDR01ENG+ADDR02ENG]';
COMMENT ON COLUMN sys_company.zip_code IS 'รหัสไปรษณีย์ (ใหม่ — แยกจากข้อความที่อยู่)';
COMMENT ON COLUMN sys_company.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN sys_company.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN sys_company.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN sys_company.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN sys_company.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN sys_company.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN sys_company.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN sys_company.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN sys_company.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN sys_company.phone IS 'โทรศัพท์ [Express: ISINFO.TELNUM]';
COMMENT ON COLUMN sys_company.tax_id IS 'เลขประจำตัวผู้เสียภาษี 13 หลัก [Express: ISINFO.TAXID]';
COMMENT ON COLUMN sys_company.trade_reg_no IS 'เลขทะเบียนการค้า/นิติบุคคล [Express: ISINFO.TRDREG]';
COMMENT ON COLUMN sys_company.social_security_no IS 'เลขที่บัญชีนายจ้างประกันสังคม [Express: ISINFO.SOCIALID]';
COMMENT ON COLUMN sys_company.base_currency IS 'สกุลเงินหลัก';
COMMENT ON COLUMN sys_company.year_system IS 'ระบบปี B=พ.ศ. C=ค.ศ. [Express: ISINFO.YEARTHAI]';
COMMENT ON COLUMN sys_company.status IS 'A=ใช้งาน I=เลิกใช้';
COMMENT ON COLUMN sys_company.mcp_enabled IS 'ให้ผู้ใช้เชื่อมแอป AI ภายนอก (MCP อ่านอย่างเดียว) กับบริษัทนี้ได้ — ผู้ดูแลระบบของลูกค้าเปิดเอง ค่าเริ่มต้นปิด (HANDOFF 344)';
COMMENT ON COLUMN sys_company.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_company.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_company.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_company.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_company.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_company.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_company.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_company_code ON sys_company (code) WHERE deleted_at IS NULL;

-- sys_branch: สาขา / จุดทำงาน (สำนักงานใหญ่ สาขา โรงแรมแต่ละแห่ง)  [Express: (ใหม่) — Express มีแค่ "สาขา#" ในเอกสาร]
CREATE TABLE sys_branch (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name varchar(120) NOT NULL,
  tax_branch_no varchar(5) DEFAULT '00000' NOT NULL,
  address text,
  zip_code varchar(5),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  is_head_office boolean DEFAULT false NOT NULL,
  default_warehouse_id uuid,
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
COMMENT ON TABLE sys_branch IS 'สาขา / จุดทำงาน (สำนักงานใหญ่ สาขา โรงแรมแต่ละแห่ง) | Express: (ใหม่) — Express มีแค่ "สาขา#" ในเอกสาร';
COMMENT ON COLUMN sys_branch.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_branch.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_branch.code IS 'รหัสสาขา';
COMMENT ON COLUMN sys_branch.name IS 'ชื่อสาขา';
COMMENT ON COLUMN sys_branch.tax_branch_no IS 'เลขที่สาขาตามกรมสรรพากร (00000 = สำนักงานใหญ่)';
COMMENT ON COLUMN sys_branch.address IS 'ที่อยู่สาขา (พิมพ์บนใบกำกับภาษี)';
COMMENT ON COLUMN sys_branch.zip_code IS 'รหัสไปรษณีย์ของสาขา';
COMMENT ON COLUMN sys_branch.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN sys_branch.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN sys_branch.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN sys_branch.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN sys_branch.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN sys_branch.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN sys_branch.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN sys_branch.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN sys_branch.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN sys_branch.is_head_office IS 'เป็นสำนักงานใหญ่';
COMMENT ON COLUMN sys_branch.default_warehouse_id IS 'คลังหลักของสาขา [Express: ISINFO.MAINLOC]';
COMMENT ON COLUMN sys_branch.status IS 'สถานะ';
COMMENT ON COLUMN sys_branch.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_branch.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_branch.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_branch.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_branch.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_branch.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_branch.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_branch_company_code ON sys_branch (company_id, code) WHERE deleted_at IS NULL;

-- sys_address_history: ประวัติที่อยู่ของกิจการ (สำนักงานใหญ่/สาขา) ตามวันที่มีผล — เอกสารพิมพ์ที่อยู่ที่มีผล ณ วันที่เอกสาร (HANDOFF 180 · เจ้าของ 24/11/2569 "ปี 2567 ใช้ที่ 303 … ปี 2568 เป็น 340 … เอกสารแต่ละช่วงเวลาจะต้องออกให้ถูกต้อง")  [Express: (ใหม่) — Express มีที่อยู่ชุดเดียวใน ISINFO]
CREATE TABLE sys_address_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  effective_from date NOT NULL,
  address_th text,
  address_en text,
  zip_code varchar(5),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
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
COMMENT ON TABLE sys_address_history IS 'ประวัติที่อยู่ของกิจการ (สำนักงานใหญ่/สาขา) ตามวันที่มีผล — เอกสารพิมพ์ที่อยู่ที่มีผล ณ วันที่เอกสาร (HANDOFF 180 · เจ้าของ 24/11/2569 "ปี 2567 ใช้ที่ 303 … ปี 2568 เป็น 340 … เอกสารแต่ละช่วงเวลาจะต้องออกให้ถูกต้อง") | Express: (ใหม่) — Express มีที่อยู่ชุดเดียวใน ISINFO | ที่อยู่ ณ วันที่ = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น (ก่อนแถวแรก = แถวแรก) · สาขาที่ไม่มีประวัติใช้ของสำนักงานใหญ่ · ช่องที่อยู่ใน sys_company/sys_branch = ที่อยู่ที่มีผลวันนี้ (แก้ที่หน้าจอเดิม = แก้แถวที่มีผลวันนี้)';
COMMENT ON COLUMN sys_address_history.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_address_history.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_address_history.branch_id IS 'สาขา (ว่าง = ที่อยู่ของบริษัท/สำนักงานใหญ่)';
COMMENT ON COLUMN sys_address_history.effective_from IS 'มีผลตั้งแต่วันที่';
COMMENT ON COLUMN sys_address_history.address_th IS 'ที่อยู่ภาษาไทยที่พิมพ์ในเอกสาร (บรรทัด 1–2 คั่นด้วยขึ้นบรรทัดใหม่ · สาขา = ที่อยู่สาขา)';
COMMENT ON COLUMN sys_address_history.address_en IS 'ที่อยู่ภาษาอังกฤษที่พิมพ์ในเอกสาร (บรรทัด 1–2)';
COMMENT ON COLUMN sys_address_history.zip_code IS 'รหัสไปรษณีย์';
COMMENT ON COLUMN sys_address_history.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN sys_address_history.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN sys_address_history.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN sys_address_history.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN sys_address_history.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN sys_address_history.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN sys_address_history.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN sys_address_history.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN sys_address_history.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN sys_address_history.remark IS 'หมายเหตุ เช่น ย้ายสำนักงาน';
COMMENT ON COLUMN sys_address_history.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_address_history.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_address_history.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_address_history.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_address_history.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_address_history.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_address_history.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_sys_address_history_company_branch_effective_from ON sys_address_history (company_id, branch_id, effective_from);

-- sys_vat_registration_history: ประวัติการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการตามวันที่มีผล — เอกสารซื้อ/ขายมี VAT เฉพาะวันที่ที่จดทะเบียนอยู่ (HANDOFF 209 · เจ้าของ 29/11/2569 "การออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT")  [Express: (ใหม่) — Express มีค่าตั้งจด/ไม่จดชุดเดียว]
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

-- sys_user: ผู้ใช้งาน  [Express: SCUSER (ไฟล์ระบบรักษาความปลอดภัย บทที่ 23)]
CREATE TABLE sys_user (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid,
  username varchar(30) NOT NULL,
  display_name varchar(120) NOT NULL,
  password_hash text,
  user_group_id uuid,
  approval_level smallint DEFAULT 0 NOT NULL CHECK (approval_level BETWEEN 0 AND 9),
  check_rights boolean DEFAULT false NOT NULL,
  app_access jsonb,
  menu_language char(2) DEFAULT 'th' NOT NULL,
  default_printer varchar(60),
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  last_login_at timestamptz,
  single_session boolean DEFAULT false NOT NULL,
  email varchar(120),
  email_verified_at timestamptz,
  signin_method char(1) DEFAULT 'T' NOT NULL CHECK (signin_method IN ('T','E')),
  ui_style jsonb,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user IS 'ผู้ใช้งาน | Express: SCUSER (ไฟล์ระบบรักษาความปลอดภัย บทที่ 23)';
COMMENT ON COLUMN sys_user.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user.tenant_id IS 'ลูกค้าผู้ใช้บริการที่ผู้ใช้สังกัด (ว่าง = เจ้าหน้าที่ผู้ให้บริการโปรแกรม)';
COMMENT ON COLUMN sys_user.username IS 'รหัสผู้ใช้ (USERID ใน Express ยาว 8) [Express: USERID]';
COMMENT ON COLUMN sys_user.display_name IS 'ชื่อผู้ใช้';
COMMENT ON COLUMN sys_user.password_hash IS 'รหัสผ่านแบบ hash (argon2/bcrypt) — เก็บใน client เพื่อเข้าระบบตอนออฟไลน์';
COMMENT ON COLUMN sys_user.user_group_id IS 'กลุ่มผู้ใช้';
COMMENT ON COLUMN sys_user.approval_level IS 'ระดับอนุมัติ 0–9';
COMMENT ON COLUMN sys_user.check_rights IS 'ตรวจสอบสิทธิ์ก่อนใช้งาน: true = จำกัดเพิ่มตามตารางสิทธิ์รายเมนู (sys_permission), false = ใช้สิทธิ์พื้นฐานตามระดับอนุมัติ (คู่มือบทที่ 23)';
COMMENT ON COLUMN sys_user.app_access IS 'โปรแกรมที่ผู้ใช้เปิดได้จาก Hub (เจ้าของ 09/11/2569) — ว่าง = ทุกโปรแกรมที่ลูกค้าเปิดใช้ · ["buddy","pos",…] = เฉพาะที่ระบุ · ไม่มี buddy = เห็นเฉพาะหน้าเปิดโปรแกรม (ผู้ดูแลระบบใช้ได้ทุกโปรแกรมเสมอ)';
COMMENT ON COLUMN sys_user.menu_language IS 'ภาษาเมนู th/en';
COMMENT ON COLUMN sys_user.default_printer IS 'เครื่องพิมพ์ประจำ';
COMMENT ON COLUMN sys_user.status IS 'สถานะ';
COMMENT ON COLUMN sys_user.last_login_at IS 'เข้าระบบครั้งล่าสุด';
COMMENT ON COLUMN sys_user.single_session IS '1 รหัสเข้าได้ทีละ 1 เครื่อง เฉพาะผู้ใช้นี้ (เข้มกว่าค่าของลูกค้าได้ ผ่อนไม่ได้ — ลูกค้าเปิดแล้วทุกคนถูกจำกัด) · HANDOFF 156';
COMMENT ON COLUMN sys_user.email IS 'อีเมลของผู้ใช้ (ผู้ดูแลของลูกค้าใส่ให้ · เจ้าของ 16/12/2569): รับรหัส 6 หลักตอนเข้าระบบ (วิธี E) และตอนลืมรหัสผ่าน';
COMMENT ON COLUMN sys_user.email_verified_at IS 'ยืนยันอีเมลแล้วเมื่อ (ใส่รหัสจากอีเมลถูกครั้งแรก) — เปลี่ยนอีเมล = ล้าง · ลืมรหัสผ่านส่งได้เฉพาะอีเมลที่ยืนยันแล้ว';
COMMENT ON COLUMN sys_user.signin_method IS 'วิธียืนยันตัวตนขั้นที่ 2: T = แอป Authenticator · E = รหัส 6 หลักทางอีเมล (เฉพาะพนักงาน — ผู้ดูแลระบบใช้ Authenticator เสมอ)';
COMMENT ON COLUMN sys_user.ui_style IS 'สไตล์หน้าจอของผู้ใช้คนนี้ (ปุ่ม 🎨 สไตล์ บนแถบบน · เจ้าของ 04/12/2569 HANDOFF 247): โทนสี แถบสี สีตัวหนังสือ สีหัวเรื่อง ขนาดตัวหนังสือ แบบอักษร รูปแบบปุ่ม — เลือกจากชุดพาสเทลที่กำหนด · ว่าง = ตามธีมของบริษัท';
COMMENT ON COLUMN sys_user.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_username ON sys_user (username) WHERE deleted_at IS NULL;

-- sys_user_security: ความปลอดภัยการเข้าระบบของผู้ใช้ (T0.16): ยืนยันตัวตนสองขั้น TOTP + ล็อกเมื่อใส่รหัสผ่านผิด — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก  [Express: (ใหม่)]
CREATE TABLE sys_user_security (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  totp_secret_enc text,
  totp_enabled boolean DEFAULT false NOT NULL,
  totp_enabled_at timestamptz,
  totp_last_step bigint,
  totp_recovery jsonb,
  failed_logins smallint DEFAULT 0 NOT NULL,
  locked_until timestamptz,
  password_changed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user_security IS 'ความปลอดภัยการเข้าระบบของผู้ใช้ (T0.16): ยืนยันตัวตนสองขั้น TOTP + ล็อกเมื่อใส่รหัสผ่านผิด — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก | Express: (ใหม่)';
COMMENT ON COLUMN sys_user_security.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user_security.user_id IS 'ผู้ใช้';
COMMENT ON COLUMN sys_user_security.totp_secret_enc IS 'กุญแจ TOTP (เข้ารหัส AES-256-GCM ด้วยกุญแจหลักของเครื่องแม่ข่าย)';
COMMENT ON COLUMN sys_user_security.totp_enabled IS 'เปิดยืนยันตัวตนสองขั้นแล้ว (ยืนยันรหัสจากแอปสำเร็จ)';
COMMENT ON COLUMN sys_user_security.totp_enabled_at IS 'เปิดยืนยันตัวตนสองขั้นเมื่อ';
COMMENT ON COLUMN sys_user_security.totp_last_step IS 'ช่วงเวลา (30 วินาที) ของรหัสที่ใช้ล่าสุด — กันใช้รหัสเดิมซ้ำ';
COMMENT ON COLUMN sys_user_security.totp_recovery IS 'รหัสสำรอง (SHA-256) ใช้ได้ครั้งละหนึ่งรหัสเมื่อไม่มีมือถือ';
COMMENT ON COLUMN sys_user_security.failed_logins IS 'จำนวนครั้งที่ใส่รหัสผิดติดกัน';
COMMENT ON COLUMN sys_user_security.locked_until IS 'ล็อกถึงเวลานี้ (ใส่รหัสผิด 5 ครั้ง = 15 นาที)';
COMMENT ON COLUMN sys_user_security.password_changed_at IS 'เปลี่ยนรหัสผ่านล่าสุด';
COMMENT ON COLUMN sys_user_security.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user_security.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user_security.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user_security.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user_security.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user_security.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user_security.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_security_user ON sys_user_security (user_id) WHERE deleted_at IS NULL;

-- sys_user_passkey: เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย") — มือถือเก็บกุญแจลับ เซิร์ฟเวอร์เก็บเฉพาะกุญแจสาธารณะ · ต้องยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN ของเครื่อง) ทุกครั้ง = เทียบเท่ารหัสผ่าน + ยืนยันสองขั้น · ผู้ใช้ลบเองได้ ผู้ดูแลล้างได้ (มือถือหาย) — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก  [Express: (ใหม่)]
CREATE TABLE sys_user_passkey (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  rp_id varchar(100) NOT NULL,
  credential_id text NOT NULL,
  public_key text NOT NULL,
  alg integer NOT NULL,
  sign_count bigint DEFAULT 0 NOT NULL,
  name varchar(100) NOT NULL,
  last_used_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user_passkey IS 'เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย") — มือถือเก็บกุญแจลับ เซิร์ฟเวอร์เก็บเฉพาะกุญแจสาธารณะ · ต้องยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN ของเครื่อง) ทุกครั้ง = เทียบเท่ารหัสผ่าน + ยืนยันสองขั้น · ผู้ใช้ลบเองได้ ผู้ดูแลล้างได้ (มือถือหาย) — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก | Express: (ใหม่)';
COMMENT ON COLUMN sys_user_passkey.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user_passkey.user_id IS 'ผู้ใช้เจ้าของกุญแจ';
COMMENT ON COLUMN sys_user_passkey.rp_id IS 'ชื่อเว็บที่ผูกกุญแจ (เช่น app.worktruesolution.net) — กุญแจใช้ได้เฉพาะเว็บนี้';
COMMENT ON COLUMN sys_user_passkey.credential_id IS 'รหัสกุญแจจากมือถือ (base64url)';
COMMENT ON COLUMN sys_user_passkey.public_key IS 'กุญแจสาธารณะ SPKI DER (base64url) — ใช้ตรวจลายเซ็นตอนเข้าระบบ';
COMMENT ON COLUMN sys_user_passkey.alg IS 'อัลกอริทึม COSE: -7 ES256 · -257 RS256 · -8 EdDSA';
COMMENT ON COLUMN sys_user_passkey.sign_count IS 'ตัวนับลายเซ็นล่าสุดของกุญแจ (กันกุญแจถูกคัดลอก · มือถือที่ไม่นับส่ง 0)';
COMMENT ON COLUMN sys_user_passkey.name IS 'ชื่อเครื่องที่ผู้ใช้เห็น (เช่น Android · Chrome)';
COMMENT ON COLUMN sys_user_passkey.last_used_at IS 'เข้าระบบด้วยกุญแจนี้ล่าสุด';
COMMENT ON COLUMN sys_user_passkey.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user_passkey.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user_passkey.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user_passkey.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user_passkey.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user_passkey.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user_passkey.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_passkey_credential ON sys_user_passkey (credential_id) WHERE deleted_at IS NULL;

-- sys_user_invite: ลิงก์เชิญผู้ใช้ตั้งรหัสผ่านเอง (HANDOFF 184 · เจ้าของ 24/11/2569) — ผู้ดูแลของลูกค้าสร้างลิงก์ส่งทาง LINE · ใช้ได้ครั้งเดียว มีวันหมดอายุ ยกเลิก/ออกใหม่ได้ · เก็บเฉพาะ hash ของ token · ผู้ดูแลไม่เห็นรหัสผ่าน — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก  [Express: (ใหม่)]
CREATE TABLE sys_user_invite (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  tenant_id uuid,
  token_hash varchar(100) NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  sent_to varchar(120),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user_invite IS 'ลิงก์เชิญผู้ใช้ตั้งรหัสผ่านเอง (HANDOFF 184 · เจ้าของ 24/11/2569) — ผู้ดูแลของลูกค้าสร้างลิงก์ส่งทาง LINE · ใช้ได้ครั้งเดียว มีวันหมดอายุ ยกเลิก/ออกใหม่ได้ · เก็บเฉพาะ hash ของ token · ผู้ดูแลไม่เห็นรหัสผ่าน — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก | Express: (ใหม่)';
COMMENT ON COLUMN sys_user_invite.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user_invite.user_id IS 'ผู้ใช้ที่ถูกเชิญ';
COMMENT ON COLUMN sys_user_invite.tenant_id IS 'ลูกค้าผู้ใช้บริการของผู้ใช้ (ว่าง = เจ้าหน้าที่ผู้ให้บริการ)';
COMMENT ON COLUMN sys_user_invite.token_hash IS 'SHA-256 ของ token ในลิงก์ (ไม่เก็บ token จริง)';
COMMENT ON COLUMN sys_user_invite.expires_at IS 'ลิงก์หมดอายุ';
COMMENT ON COLUMN sys_user_invite.used_at IS 'ใช้ลิงก์ตั้งรหัสผ่านแล้วเมื่อ (ใช้ได้ครั้งเดียว)';
COMMENT ON COLUMN sys_user_invite.revoked_at IS 'ยกเลิกลิงก์เมื่อ (ผู้ดูแลยกเลิก หรือออกลิงก์ใหม่แทน)';
COMMENT ON COLUMN sys_user_invite.sent_to IS 'ส่งลิงก์ไปที่อีเมลนี้ (อีเมลของผู้ใช้ · เจ้าของ 16/12/2569 "Link ควรจะส่งเข้าทางอีเมล์") — เปิดลิงก์ที่ส่งทางอีเมลนี้ = ยืนยันอีเมลของผู้ใช้ · ว่าง = คัดลอกส่งเอง';
COMMENT ON COLUMN sys_user_invite.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user_invite.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user_invite.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user_invite.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user_invite.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user_invite.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user_invite.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_invite_token_hash ON sys_user_invite (token_hash) WHERE deleted_at IS NULL;

-- sys_session: การเข้าระบบ (session) ของผู้ใช้ — Buddy Account  [Express: (ใหม่)]
CREATE TABLE sys_session (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  token_hash varchar(100) NOT NULL,
  current_company_id uuid,
  current_branch_id uuid,
  work_date date,
  expires_at timestamptz NOT NULL,
  ip_address varchar(60),
  user_agent varchar(200),
  ended_at timestamptz,
  end_reason varchar(20),
  last_seen_at timestamptz,
  current_menu varchar(30),
  last_active_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_session IS 'การเข้าระบบ (session) ของผู้ใช้ — Buddy Account | Express: (ใหม่)';
COMMENT ON COLUMN sys_session.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_session.user_id IS 'ผู้ใช้';
COMMENT ON COLUMN sys_session.token_hash IS 'SHA-256 ของ token ใน cookie (ไม่เก็บ token จริง)';
COMMENT ON COLUMN sys_session.current_company_id IS 'บริษัทที่เลือกอยู่';
COMMENT ON COLUMN sys_session.current_branch_id IS 'สาขาที่เลือกอยู่';
COMMENT ON COLUMN sys_session.work_date IS 'วันที่ทำการ (Express: เปลี่ยนวันทำการ)';
COMMENT ON COLUMN sys_session.expires_at IS 'หมดอายุ';
COMMENT ON COLUMN sys_session.ip_address IS 'IP ที่เข้าระบบ';
COMMENT ON COLUMN sys_session.user_agent IS 'เบราว์เซอร์';
COMMENT ON COLUMN sys_session.ended_at IS 'ออกจากระบบเมื่อ';
COMMENT ON COLUMN sys_session.end_reason IS 'เหตุที่สิ้นสุด: ว่าง = ออกจากระบบเอง · REPLACED = เข้าระบบจากเครื่องอื่น (1 รหัส 1 เครื่อง · HANDOFF 156) · IDLE = ไม่ได้ใช้งานครบเวลาที่ผู้ดูแลตั้ง (16/12/2569)';
COMMENT ON COLUMN sys_session.last_seen_at IS 'ใช้งานล่าสุดเมื่อ (หน้าจอแจ้งทุกครั้งที่เปลี่ยนเมนู + ทุกราว 1 นาทีขณะเปิดแท็บอยู่ · HANDOFF 214)';
COMMENT ON COLUMN sys_session.current_menu IS 'รหัสเมนูที่เปิดอยู่ (จาก menu.ts เท่านั้น ไม่เก็บที่อยู่/เลขที่เอกสาร · HANDOFF 214)';
COMMENT ON COLUMN sys_session.last_active_at IS 'ผู้ใช้ใช้งานจริงล่าสุดเมื่อ (เข้าระบบ · เมาส์/แป้นพิมพ์/แตะจอ ที่หน้าจอแจ้งมา — ไม่นับตัวจับเวลา) ใช้ตัดสินออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · end_reason IDLE (16/12/2569)';
COMMENT ON COLUMN sys_session.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_session.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_session.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_session.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_session.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_session.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_session.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_session_token_hash ON sys_session (token_hash) WHERE deleted_at IS NULL;
CREATE INDEX ix_sys_session_last_seen_at ON sys_session (last_seen_at);

-- sys_user_group: กลุ่มผู้ใช้  [Express: SCUSER (กลุ่ม)]
CREATE TABLE sys_user_group (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid,
  code varchar(20) NOT NULL,
  name varchar(120) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user_group IS 'กลุ่มผู้ใช้ | Express: SCUSER (กลุ่ม)';
COMMENT ON COLUMN sys_user_group.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user_group.tenant_id IS 'ลูกค้าผู้ใช้บริการ (ว่าง = กลุ่มของผู้ให้บริการ)';
COMMENT ON COLUMN sys_user_group.code IS 'รหัสกลุ่ม';
COMMENT ON COLUMN sys_user_group.name IS 'ชื่อกลุ่ม';
COMMENT ON COLUMN sys_user_group.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user_group.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user_group.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user_group.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user_group.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user_group.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user_group.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_group_tenant_code ON sys_user_group (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), code) WHERE deleted_at IS NULL;

-- sys_user_company: ผู้ใช้ ↔ บริษัท/สาขาที่เข้าได้  [Express: กลุ่มบริษัท (บทที่ 4)]
CREATE TABLE sys_user_company (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL,
  branch_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_user_company IS 'ผู้ใช้ ↔ บริษัท/สาขาที่เข้าได้ | Express: กลุ่มบริษัท (บทที่ 4)';
COMMENT ON COLUMN sys_user_company.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_user_company.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_user_company.user_id IS 'ผู้ใช้';
COMMENT ON COLUMN sys_user_company.branch_id IS 'จำกัดเฉพาะสาขา (ว่าง = ทุกสาขา)';
COMMENT ON COLUMN sys_user_company.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_user_company.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_user_company.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_user_company.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_user_company.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_user_company.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_user_company.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_user_company_company_user_branch ON sys_user_company (company_id, user_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE deleted_at IS NULL;

-- sys_menu: รายการเมนู/ฟังก์ชันที่ใช้กำหนดสิทธิ์  [Express: SCMENU]
CREATE TABLE sys_menu (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code varchar(30) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  parent_id uuid,
  sort_order integer DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_menu IS 'รายการเมนู/ฟังก์ชันที่ใช้กำหนดสิทธิ์ | Express: SCMENU';
COMMENT ON COLUMN sys_menu.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_menu.code IS 'รหัสเมนู เช่น AR.IV, GL.JV';
COMMENT ON COLUMN sys_menu.name_th IS 'ชื่อเมนู';
COMMENT ON COLUMN sys_menu.name_en IS 'ชื่อเมนูภาษาอังกฤษ';
COMMENT ON COLUMN sys_menu.parent_id IS 'เมนูแม่';
COMMENT ON COLUMN sys_menu.sort_order IS 'ลำดับ';
COMMENT ON COLUMN sys_menu.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_menu.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_menu.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_menu.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_menu.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_menu.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_menu.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_menu_code ON sys_menu (code) WHERE deleted_at IS NULL;

-- sys_permission: สิทธิ์ 7 ชนิดต่อ ผู้ใช้/กลุ่ม × บริษัท × เมนู — รายช่อง: ช่องว่างได้ค่าจากเมนูหลัก แล้วจากกลุ่มของผู้ใช้ (HANDOFF 197)  [Express: SCACCLV (บทที่ 23)]
CREATE TABLE sys_permission (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  subject_type char(1) NOT NULL CHECK (subject_type IN ('U','G')),
  subject_id uuid NOT NULL,
  menu_id uuid NOT NULL,
  can_read char(1),
  can_add char(1),
  can_edit char(1),
  can_cancel char(1),
  can_delete char(1),
  can_print char(1),
  can_approve char(1),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_permission IS 'สิทธิ์ 7 ชนิดต่อ ผู้ใช้/กลุ่ม × บริษัท × เมนู — รายช่อง: ช่องว่างได้ค่าจากเมนูหลัก แล้วจากกลุ่มของผู้ใช้ (HANDOFF 197) | Express: SCACCLV (บทที่ 23)';
COMMENT ON COLUMN sys_permission.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_permission.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_permission.subject_type IS 'U=ผู้ใช้ G=กลุ่ม';
COMMENT ON COLUMN sys_permission.subject_id IS 'id ของผู้ใช้หรือกลุ่ม';
COMMENT ON COLUMN sys_permission.menu_id IS 'เมนู';
COMMENT ON COLUMN sys_permission.can_read IS 'อ่าน Y/L/N/S · ว่าง = ตามเมนูหลัก/กลุ่ม (HANDOFF 197)';
COMMENT ON COLUMN sys_permission.can_add IS 'เพิ่ม · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.can_edit IS 'แก้ไข · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.can_cancel IS 'ยกเลิกเอกสาร · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.can_delete IS 'ลบ · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.can_print IS 'พิมพ์ · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.can_approve IS 'อนุมัติ · ว่าง = ตามเมนูหลัก/กลุ่ม';
COMMENT ON COLUMN sys_permission.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_permission.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_permission.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_permission.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_permission.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_permission.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_permission.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_permission_company_subject_type_subject_menu ON sys_permission (company_id, subject_type, subject_id, menu_id) WHERE deleted_at IS NULL;

-- sys_device: เครื่อง/อุปกรณ์ที่ลงทะเบียนใช้งานออฟไลน์  [Express: (ใหม่)]
CREATE TABLE sys_device (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name varchar(120) NOT NULL,
  kind varchar(10) DEFAULT 'desktop' NOT NULL,
  public_key text,
  last_sync_at timestamptz,
  last_pull_seq bigint DEFAULT 0 NOT NULL,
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
COMMENT ON TABLE sys_device IS 'เครื่อง/อุปกรณ์ที่ลงทะเบียนใช้งานออฟไลน์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_device.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_device.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_device.branch_id IS 'สาขาที่เครื่องนี้ประจำ';
COMMENT ON COLUMN sys_device.code IS 'รหัสเครื่อง (ใช้ในเลขที่เอกสารออฟไลน์ เช่น POS1)';
COMMENT ON COLUMN sys_device.name IS 'ชื่อเครื่อง';
COMMENT ON COLUMN sys_device.kind IS 'server/desktop/pos/mobile';
COMMENT ON COLUMN sys_device.public_key IS 'กุญแจสาธารณะสำหรับยืนยันตัวเครื่องตอนซิงก์';
COMMENT ON COLUMN sys_device.last_sync_at IS 'ซิงก์สำเร็จครั้งล่าสุด';
COMMENT ON COLUMN sys_device.last_pull_seq IS 'ลำดับ change log ล่าสุดที่ดึงแล้ว';
COMMENT ON COLUMN sys_device.status IS 'A=ใช้งาน I=ระงับ (ระงับแล้วซิงก์ไม่ได้)';
COMMENT ON COLUMN sys_device.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_device.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_device.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_device.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_device.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_device.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_device.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_device_company_code ON sys_device (company_id, code) WHERE deleted_at IS NULL;

-- sys_setting: ค่าเริ่มต้นของระบบแบบ key–value (แทนฟิลด์ 244 ช่องใน ISINFO)  [Express: ISINFO]
CREATE TABLE sys_setting (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  module varchar(10) NOT NULL,
  key varchar(40) NOT NULL,
  value jsonb NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_setting IS 'ค่าเริ่มต้นของระบบแบบ key–value (แทนฟิลด์ 244 ช่องใน ISINFO) | Express: ISINFO | รายการ key ทั้งหมดดู seed ใน sys_setting_def';
COMMENT ON COLUMN sys_setting.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_setting.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_setting.branch_id IS 'ค่าเฉพาะสาขา (ว่าง = ทั้งบริษัท)';
COMMENT ON COLUMN sys_setting.module IS 'ระบบ: GEN IC AR AP FN GL FA';
COMMENT ON COLUMN sys_setting.key IS 'ชื่อค่า เช่น ic.posting_method';
COMMENT ON COLUMN sys_setting.value IS 'ค่า (JSON)';
COMMENT ON COLUMN sys_setting.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_setting.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_setting.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_setting.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_setting.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_setting.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_setting.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_setting_company_branch_key ON sys_setting (company_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), key) WHERE deleted_at IS NULL;

-- sys_setting_def: นิยามค่าเริ่มต้นแต่ละตัว (ชนิด ค่า default และฟิลด์ต้นทางใน Express)  [Express: ISINFO]
CREATE TABLE sys_setting_def (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  key varchar(40) NOT NULL,
  module varchar(10) NOT NULL,
  data_type varchar(10) NOT NULL,
  default_value jsonb,
  label_th varchar(200) NOT NULL,
  express_field varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_setting_def IS 'นิยามค่าเริ่มต้นแต่ละตัว (ชนิด ค่า default และฟิลด์ต้นทางใน Express) | Express: ISINFO';
COMMENT ON COLUMN sys_setting_def.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_setting_def.key IS 'ชื่อค่า';
COMMENT ON COLUMN sys_setting_def.module IS 'ระบบ';
COMMENT ON COLUMN sys_setting_def.data_type IS 'bool/int/decimal/text/code/account';
COMMENT ON COLUMN sys_setting_def.default_value IS 'ค่าเริ่มต้น';
COMMENT ON COLUMN sys_setting_def.label_th IS 'คำอธิบาย';
COMMENT ON COLUMN sys_setting_def.express_field IS 'ฟิลด์ใน ISINFO';
COMMENT ON COLUMN sys_setting_def.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_setting_def.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_setting_def.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_setting_def.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_setting_def.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_setting_def.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_setting_def.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_setting_def_key ON sys_setting_def (key) WHERE deleted_at IS NULL;

-- sys_activity_log: บันทึกการใช้งาน (Log file) — เพิ่มได้อย่างเดียว เก็บ ≥ 2 ปี  [Express: ISLOG (บทที่ 23)]
CREATE TABLE sys_activity_log (
  seq bigserial NOT NULL,
  company_id uuid,
  occurred_at timestamptz DEFAULT now() NOT NULL,
  user_id uuid,
  auth_user_id uuid,
  device_id uuid,
  module varchar(10),
  action varchar(20) NOT NULL,
  doc_no varchar(30),
  table_name varchar(40),
  row_id uuid,
  detail jsonb,
  PRIMARY KEY (seq)
);
COMMENT ON TABLE sys_activity_log IS 'บันทึกการใช้งาน (Log file) — เพิ่มได้อย่างเดียว เก็บ ≥ 2 ปี | Express: ISLOG (บทที่ 23)';
COMMENT ON COLUMN sys_activity_log.seq IS 'ลำดับ (PK)';
COMMENT ON COLUMN sys_activity_log.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_activity_log.occurred_at IS 'วันเวลา [Express: ISLOG.TRNDATE+TRNTIME]';
COMMENT ON COLUMN sys_activity_log.user_id IS 'ผู้ทำรายการ [Express: ISLOG.USERID]';
COMMENT ON COLUMN sys_activity_log.auth_user_id IS 'ผู้อนุมัติแทน (override) [Express: ISLOG.AUTHID]';
COMMENT ON COLUMN sys_activity_log.device_id IS 'เครื่องที่ทำรายการ';
COMMENT ON COLUMN sys_activity_log.module IS 'ระบบ [Express: ISLOG.MODULE]';
COMMENT ON COLUMN sys_activity_log.action IS 'รหัสเหตุการณ์ เช่น LOGIN ADD EDIT CANCEL DELETE PRINT APPROVE RESTORE [Express: ISLOG.TRNCODE]';
COMMENT ON COLUMN sys_activity_log.doc_no IS 'เลขที่เอกสาร [Express: ISLOG.DOCNUM]';
COMMENT ON COLUMN sys_activity_log.table_name IS 'ตารางที่เกี่ยวข้อง';
COMMENT ON COLUMN sys_activity_log.row_id IS 'แถวที่เกี่ยวข้อง';
COMMENT ON COLUMN sys_activity_log.detail IS 'รายละเอียด/ค่าเดิม-ค่าใหม่';

-- sys_print_form: แบบฟอร์มพิมพ์เอกสารที่ผู้ใช้กำหนด (ฟอร์ม 1–9 ต่อชนิดเอกสาร) — แทนภาษารายงานของ Express  [Express: *.RPT / FORM*.RPT (บทที่ 25 S-RD-01/02)]
CREATE TABLE sys_print_form (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  scope varchar(10) NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 9),
  name varchar(120) NOT NULL,
  base varchar(10) DEFAULT 'grid' NOT NULL,
  layout jsonb NOT NULL,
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
COMMENT ON TABLE sys_print_form IS 'แบบฟอร์มพิมพ์เอกสารที่ผู้ใช้กำหนด (ฟอร์ม 1–9 ต่อชนิดเอกสาร) — แทนภาษารายงานของ Express | Express: *.RPT / FORM*.RPT (บทที่ 25 S-RD-01/02)';
COMMENT ON COLUMN sys_print_form.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_print_form.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_print_form.scope IS 'ชนิดเอกสาร (doc_class เช่น IV RE PS หรือ GL = ใบสำคัญ)';
COMMENT ON COLUMN sys_print_form.slot IS 'หมายเลขฟอร์ม 1–9 (ตรงกับเมนูพิมพ์)';
COMMENT ON COLUMN sys_print_form.name IS 'ชื่อแบบฟอร์ม';
COMMENT ON COLUMN sys_print_form.base IS 'ต้นแบบ grid=มีเส้น plain=ไม่มีเส้น half=ครึ่งหน้า (A5) cont=ต่อเนื่อง 9.5 นิ้ว';
COMMENT ON COLUMN sys_print_form.layout IS 'รายละเอียดแบบฟอร์ม (หัวเรื่อง คอลัมน์ ช่องลงชื่อ สำเนา ขนาดอักษร …)';
COMMENT ON COLUMN sys_print_form.status IS 'A=ใช้งาน I=ไม่แสดงในเมนู';
COMMENT ON COLUMN sys_print_form.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_print_form.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_print_form.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_print_form.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_print_form.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_print_form.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_print_form.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_print_form_company_scope_slot ON sys_print_form (company_id, scope, slot) WHERE deleted_at IS NULL;

-- sys_company_image: รูปของบริษัทสำหรับพิมพ์เอกสาร: โลโก้ และลายเซ็นผู้มีอำนาจ (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB  [Express: (ใหม่)]
CREATE TABLE sys_company_image (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  kind varchar(10) NOT NULL CHECK (kind IN ('LOGO','SIGN','PAYQR')),
  name varchar(120) NOT NULL,
  mime varchar(30) NOT NULL,
  data text NOT NULL,
  bytes integer NOT NULL,
  storage_key varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_company_image IS 'รูปของบริษัทสำหรับพิมพ์เอกสาร: โลโก้ และลายเซ็นผู้มีอำนาจ (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB | Express: (ใหม่)';
COMMENT ON COLUMN sys_company_image.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_company_image.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_company_image.kind IS 'LOGO=โลโก้บริษัท SIGN=ลายเซ็น PAYQR=รูป QR รับเงินของร้าน (เช่น K SHOP · มีได้รูปเดียว)';
COMMENT ON COLUMN sys_company_image.name IS 'ชื่อ เช่น ลายเซ็นกรรมการผู้จัดการ (โลโก้ = LOGO)';
COMMENT ON COLUMN sys_company_image.mime IS 'image/png หรือ image/jpeg';
COMMENT ON COLUMN sys_company_image.data IS 'รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)';
COMMENT ON COLUMN sys_company_image.bytes IS 'ขนาดแฟ้ม (ไบต์)';
COMMENT ON COLUMN sys_company_image.storage_key IS 'ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/<kind>/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data';
COMMENT ON COLUMN sys_company_image.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_company_image.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_company_image.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_company_image.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_company_image.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_company_image.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_company_image.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_company_image_company_kind_name ON sys_company_image (company_id, kind, name) WHERE deleted_at IS NULL;

-- sys_report_custom: รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (เงื่อนไข + คอลัมน์ที่แสดง)  [Express: สร้างรายงานใหม่ (บทที่ 25 S-RD-03/04)]
CREATE TABLE sys_report_custom (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  base_code varchar(10) NOT NULL,
  name varchar(120) NOT NULL,
  params jsonb NOT NULL,
  hidden_cols jsonb,
  landscape boolean,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_report_custom IS 'รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (เงื่อนไข + คอลัมน์ที่แสดง) | Express: สร้างรายงานใหม่ (บทที่ 25 S-RD-03/04)';
COMMENT ON COLUMN sys_report_custom.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_report_custom.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_report_custom.code IS 'รหัสรายงานของผู้ใช้ เช่น U01';
COMMENT ON COLUMN sys_report_custom.base_code IS 'รหัสรายงานต้นฉบับ เช่น 1.1.1';
COMMENT ON COLUMN sys_report_custom.name IS 'ชื่อรายงาน (หัวรายงาน)';
COMMENT ON COLUMN sys_report_custom.params IS 'เงื่อนไขที่บันทึกไว้';
COMMENT ON COLUMN sys_report_custom.hidden_cols IS 'คอลัมน์ที่ซ่อน';
COMMENT ON COLUMN sys_report_custom.landscape IS 'พิมพ์แนวนอน (ว่าง = ตามต้นฉบับ)';
COMMENT ON COLUMN sys_report_custom.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_report_custom.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_report_custom.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_report_custom.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_report_custom.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_report_custom.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_report_custom.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_report_custom_company_code ON sys_report_custom (company_id, code) WHERE deleted_at IS NULL;

-- sys_api_key: กุญแจ API ให้ระบบอื่นเชื่อมต่อ (T7.5) — ทำงานในนามผู้ใช้ที่ผูกไว้ ในบริษัทนี้เท่านั้น สิทธิ์ตามผู้ใช้นั้น  [Express: (ใหม่)]
CREATE TABLE sys_api_key (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL,
  name varchar(120) NOT NULL,
  key_prefix varchar(20) NOT NULL,
  key_hash varchar(100) NOT NULL,
  read_only boolean DEFAULT false NOT NULL,
  expires_on date,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  last_used_at timestamptz,
  last_used_ip varchar(60),
  source_system varchar(30),
  doc_scope char(1) DEFAULT 'S' NOT NULL CHECK (doc_scope IN ('S','A')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_api_key IS 'กุญแจ API ให้ระบบอื่นเชื่อมต่อ (T7.5) — ทำงานในนามผู้ใช้ที่ผูกไว้ ในบริษัทนี้เท่านั้น สิทธิ์ตามผู้ใช้นั้น | Express: (ใหม่)';
COMMENT ON COLUMN sys_api_key.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_api_key.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_api_key.user_id IS 'ทำงานในนามผู้ใช้ (สิทธิ์ตามผู้ใช้นี้)';
COMMENT ON COLUMN sys_api_key.name IS 'ชื่อกุญแจ เช่น ระบบหน้าร้าน';
COMMENT ON COLUMN sys_api_key.key_prefix IS 'ส่วนต้นของกุญแจ (เปิดเผยได้ ใช้ค้นหา/แสดงในรายการ)';
COMMENT ON COLUMN sys_api_key.key_hash IS 'SHA-256 ของส่วนลับ (ไม่เก็บกุญแจจริง — แสดงครั้งเดียวตอนสร้าง)';
COMMENT ON COLUMN sys_api_key.read_only IS 'อ่านอย่างเดียว (GET เท่านั้น)';
COMMENT ON COLUMN sys_api_key.expires_on IS 'หมดอายุ (ว่าง = ไม่หมดอายุ)';
COMMENT ON COLUMN sys_api_key.status IS 'A=ใช้งาน I=ยกเลิกแล้ว';
COMMENT ON COLUMN sys_api_key.last_used_at IS 'ใช้ครั้งล่าสุด';
COMMENT ON COLUMN sys_api_key.last_used_ip IS 'IP ที่ใช้ครั้งล่าสุด';
COMMENT ON COLUMN sys_api_key.source_system IS 'ระบบที่ใช้กุญแจนี้ เช่น wts-living (HANDOFF ข้อ 87) — ตั้งแล้ว X-Source-System ต้องตรง · ว่าง = ตามที่คำขอส่งมา';
COMMENT ON COLUMN sys_api_key.doc_scope IS 'อ่าน/พิมพ์เอกสารผ่าน GET /api/v1/docs/:id/print: S=เฉพาะเอกสารที่ระบบเดียวกันส่งเข้ามา A=ทุกเอกสารของบริษัท (ตามสิทธิ์ผู้ใช้)';
COMMENT ON COLUMN sys_api_key.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_api_key.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_api_key.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_api_key.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_api_key.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_api_key.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_api_key.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_api_key_key_prefix ON sys_api_key (key_prefix) WHERE deleted_at IS NULL;

-- sys_mcp_client: แอป AI ภายนอกที่ลงทะเบียนเข้ามาเอง (MCP · OAuth Dynamic Client Registration RFC 7591 · HANDOFF 344) — เช่น Claude ChatGPT · ไม่ผูกบริษัท ไม่มีสิทธิ์อะไรจนกว่าผู้ใช้กดอนุญาต · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
CREATE TABLE sys_mcp_client (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  client_id varchar(40) NOT NULL,
  client_name varchar(120) NOT NULL,
  redirect_uris jsonb NOT NULL,
  created_ip varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_mcp_client IS 'แอป AI ภายนอกที่ลงทะเบียนเข้ามาเอง (MCP · OAuth Dynamic Client Registration RFC 7591 · HANDOFF 344) — เช่น Claude ChatGPT · ไม่ผูกบริษัท ไม่มีสิทธิ์อะไรจนกว่าผู้ใช้กดอนุญาต · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_mcp_client.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_mcp_client.client_id IS 'รหัสแอปที่ออกให้ (เปิดเผยได้ — แอปส่งมาทุกครั้งที่ขออนุญาต)';
COMMENT ON COLUMN sys_mcp_client.client_name IS 'ชื่อแอปตามที่แอปแจ้งมาเอง (แสดงคู่กับชื่อเว็บปลายทางในหน้าขออนุญาต)';
COMMENT ON COLUMN sys_mcp_client.redirect_uris IS 'ที่อยู่รับผลการอนุญาตที่แอปลงทะเบียน (https หรือเครื่องตัวเอง) — ที่อยู่อื่นไม่รับ';
COMMENT ON COLUMN sys_mcp_client.created_ip IS 'IP ที่ลงทะเบียน';
COMMENT ON COLUMN sys_mcp_client.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_mcp_client.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_mcp_client.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_mcp_client.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_mcp_client.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_mcp_client.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_mcp_client.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_mcp_client_client ON sys_mcp_client (client_id) WHERE deleted_at IS NULL;

-- sys_mcp_grant: การอนุญาตให้แอป AI ภายนอกอ่านข้อมูลบริษัทแทนผู้ใช้ (MCP อ่านอย่างเดียว · OAuth 2.1 · HANDOFF 344) — ผูก 1 ผู้ใช้ × 1 บริษัท × 1 แอป · สิทธิ์ไม่เกินสิทธิ์ของผู้ใช้ · เก็บเฉพาะ SHA-256 ของโทเคน · เพิกถอน = สถานะ I (ไม่ลบ) · ไม่อยู่ในแฟ้มสำรอง · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
CREATE TABLE sys_mcp_grant (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL,
  client_ref uuid NOT NULL,
  client_name varchar(120) NOT NULL,
  redirect_host varchar(200) NOT NULL,
  scope varchar(100) DEFAULT 'buddy.read' NOT NULL,
  resource varchar(200) NOT NULL,
  access_hash varchar(100),
  access_expires timestamptz,
  refresh_hash varchar(100),
  refresh_expires timestamptz,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason varchar(200),
  last_used_at timestamptz,
  last_used_ip varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_mcp_grant IS 'การอนุญาตให้แอป AI ภายนอกอ่านข้อมูลบริษัทแทนผู้ใช้ (MCP อ่านอย่างเดียว · OAuth 2.1 · HANDOFF 344) — ผูก 1 ผู้ใช้ × 1 บริษัท × 1 แอป · สิทธิ์ไม่เกินสิทธิ์ของผู้ใช้ · เก็บเฉพาะ SHA-256 ของโทเคน · เพิกถอน = สถานะ I (ไม่ลบ) · ไม่อยู่ในแฟ้มสำรอง · อยู่เฉพาะเซิร์ฟเวอร์ | Express: (ใหม่)';
COMMENT ON COLUMN sys_mcp_grant.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_mcp_grant.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_mcp_grant.user_id IS 'ผู้ใช้ที่กดอนุญาต (แอปอ่านข้อมูลด้วยสิทธิ์ของผู้ใช้นี้)';
COMMENT ON COLUMN sys_mcp_grant.client_ref IS 'แอปที่ได้รับอนุญาต';
COMMENT ON COLUMN sys_mcp_grant.client_name IS 'ชื่อแอป ณ ตอนอนุญาต';
COMMENT ON COLUMN sys_mcp_grant.redirect_host IS 'ชื่อเว็บที่รับผลการอนุญาต (เช่น claude.ai) — บอกว่าเป็นแอปของใครจริง';
COMMENT ON COLUMN sys_mcp_grant.scope IS 'ขอบเขตที่อนุญาต (ระยะ 1 = buddy.read อ่านอย่างเดียว)';
COMMENT ON COLUMN sys_mcp_grant.resource IS 'ที่อยู่ประตู MCP ที่โทเคนใช้ได้ (RFC 8707 — โทเคนใช้กับที่อื่นไม่ได้)';
COMMENT ON COLUMN sys_mcp_grant.access_hash IS 'SHA-256 ของโทเคนเข้าใช้ล่าสุด (อายุ 1 ชั่วโมง)';
COMMENT ON COLUMN sys_mcp_grant.access_expires IS 'โทเคนเข้าใช้หมดอายุ';
COMMENT ON COLUMN sys_mcp_grant.refresh_hash IS 'SHA-256 ของโทเคนต่ออายุล่าสุด (ใช้ได้ครั้งเดียว ได้ชุดใหม่ทุกครั้ง)';
COMMENT ON COLUMN sys_mcp_grant.refresh_expires IS 'โทเคนต่ออายุหมดอายุ (30 วันนับจากต่ออายุครั้งล่าสุด)';
COMMENT ON COLUMN sys_mcp_grant.status IS 'A=ใช้งาน I=เพิกถอนแล้ว';
COMMENT ON COLUMN sys_mcp_grant.revoked_at IS 'เพิกถอนเมื่อ';
COMMENT ON COLUMN sys_mcp_grant.revoked_by IS 'ผู้เพิกถอน (ผู้ใช้เอง หรือผู้ดูแลระบบ)';
COMMENT ON COLUMN sys_mcp_grant.revoke_reason IS 'เหตุที่เพิกถอน';
COMMENT ON COLUMN sys_mcp_grant.last_used_at IS 'แอปเรียกครั้งล่าสุด';
COMMENT ON COLUMN sys_mcp_grant.last_used_ip IS 'IP ที่แอปเรียกครั้งล่าสุด';
COMMENT ON COLUMN sys_mcp_grant.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_mcp_grant.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_mcp_grant.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_mcp_grant.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_mcp_grant.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_mcp_grant.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_mcp_grant.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_mcp_grant_access_hash ON sys_mcp_grant (access_hash) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_sys_mcp_grant_refresh_hash ON sys_mcp_grant (refresh_hash) WHERE deleted_at IS NULL;
CREATE INDEX ix_sys_mcp_grant_company_user ON sys_mcp_grant (company_id, user_id);

-- sys_pdpa_request: ทะเบียนคำขอของเจ้าของข้อมูลส่วนบุคคล (PDPA ม.30–36, บันทึกตาม ม.39) — ขอดู/ขอสำเนา ขอแก้ ขอลบ ขอคัดค้าน และผลการดำเนินการ (T0.17)  [Express: (ใหม่)]
CREATE TABLE sys_pdpa_request (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  request_type varchar(10) NOT NULL CHECK (request_type IN ('ACCESS','PORT','RECTIFY','ERASE','OBJECT')),
  subject_type varchar(10) NOT NULL CHECK (subject_type IN ('CUSTOMER','SUPPLIER','SALESPERSON','CONTACT','EMPLOYEE')),
  subject_id uuid,
  subject_code varchar(20),
  received_on date NOT NULL,
  status char(1) DEFAULT 'D' NOT NULL CHECK (status IN ('O','D','R')),
  erase_mode varchar(10),
  reason varchar(200),
  result jsonb,
  completed_on date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_pdpa_request IS 'ทะเบียนคำขอของเจ้าของข้อมูลส่วนบุคคล (PDPA ม.30–36, บันทึกตาม ม.39) — ขอดู/ขอสำเนา ขอแก้ ขอลบ ขอคัดค้าน และผลการดำเนินการ (T0.17) | Express: (ใหม่)';
COMMENT ON COLUMN sys_pdpa_request.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_pdpa_request.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_pdpa_request.request_type IS 'ACCESS=ขอดู/ขอรับสำเนา PORT=ขอโอนย้าย RECTIFY=ขอแก้ไข ERASE=ขอลบ/ทำให้ไม่ระบุตัวตน OBJECT=คัดค้าน/ระงับใช้';
COMMENT ON COLUMN sys_pdpa_request.subject_type IS 'CUSTOMER SUPPLIER SALESPERSON CONTACT EMPLOYEE';
COMMENT ON COLUMN sys_pdpa_request.subject_id IS 'id ของเจ้าของข้อมูล (ลูกค้า/ผู้จำหน่าย/พนักงานขาย/ผู้ติดต่อ)';
COMMENT ON COLUMN sys_pdpa_request.subject_code IS 'รหัสของเจ้าของข้อมูล (ไม่เก็บชื่อ — ทะเบียนนี้ต้องไม่เป็นที่เก็บข้อมูลส่วนบุคคลเสียเอง)';
COMMENT ON COLUMN sys_pdpa_request.received_on IS 'วันที่ได้รับคำขอ';
COMMENT ON COLUMN sys_pdpa_request.status IS 'O=รอดำเนินการ D=ดำเนินการแล้ว R=ปฏิเสธ';
COMMENT ON COLUMN sys_pdpa_request.erase_mode IS 'การลบที่ทำ: CONTACT=ลบข้อมูลติดต่อ FULL=ปิดบังทั้งหมด';
COMMENT ON COLUMN sys_pdpa_request.reason IS 'เหตุผล (เช่น เหตุที่ปฏิเสธ: ต้องเก็บเอกสารบัญชี/ภาษี 5 ปี)';
COMMENT ON COLUMN sys_pdpa_request.result IS 'สิ่งที่ดำเนินการ (ชื่อช่อง/จำนวนแถว — ไม่เก็บค่าข้อมูล)';
COMMENT ON COLUMN sys_pdpa_request.completed_on IS 'วันที่ดำเนินการเสร็จ/แจ้งผล';
COMMENT ON COLUMN sys_pdpa_request.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_pdpa_request.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_pdpa_request.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_pdpa_request.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_pdpa_request.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_pdpa_request.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_pdpa_request.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_sys_pdpa_request_company_received_on ON sys_pdpa_request (company_id, received_on);

-- sys_secret: ค่าลับของบริษัท (เข้ารหัส AES-256-GCM ด้วยกุญแจของเครื่องแม่ข่าย) เช่น กุญแจ API ของ Claude (T7.7) — ไม่ส่งกลับหน้าจอ ไม่อยู่ในแฟ้มสำรอง/คัดลอกบริษัท  [Express: (ใหม่)]
CREATE TABLE sys_secret (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  value_enc text NOT NULL,
  hint varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_secret IS 'ค่าลับของบริษัท (เข้ารหัส AES-256-GCM ด้วยกุญแจของเครื่องแม่ข่าย) เช่น กุญแจ API ของ Claude (T7.7) — ไม่ส่งกลับหน้าจอ ไม่อยู่ในแฟ้มสำรอง/คัดลอกบริษัท | Express: (ใหม่)';
COMMENT ON COLUMN sys_secret.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_secret.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_secret.code IS 'ชนิดค่าลับ เช่น ANTHROPIC_KEY';
COMMENT ON COLUMN sys_secret.value_enc IS 'ค่าที่เข้ารหัสแล้ว (iv.tag.ciphertext แบบ base64)';
COMMENT ON COLUMN sys_secret.hint IS 'ส่วนท้ายสำหรับแสดง เช่น …abcd';
COMMENT ON COLUMN sys_secret.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_secret.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_secret.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_secret.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_secret.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_secret.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_secret.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_secret_company_code ON sys_secret (company_id, code) WHERE deleted_at IS NULL;

-- sys_source_status: สถานะคิวส่งเอกสารของโปรแกรมอื่น (WTS-POS WTS-SOP …) ที่รายงานเข้ามาด้วยกุญแจ API — Hub แสดง SyncStatus รวม + ตัวเลขสำคัญต่อไทล์ (docs/17 B6.2) · แถวเดียวต่อบริษัทต่อระบบ เขียนทับทุกครั้ง  [Express: (ใหม่)]
CREATE TABLE sys_source_status (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  source_system varchar(30) NOT NULL,
  pending integer DEFAULT 0 NOT NULL,
  failed integer DEFAULT 0 NOT NULL,
  oldest_pending_at timestamptz,
  last_sent_at timestamptz,
  message varchar(200),
  metric_label varchar(60),
  metric_value varchar(40),
  reported_at timestamptz DEFAULT now() NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_source_status IS 'สถานะคิวส่งเอกสารของโปรแกรมอื่น (WTS-POS WTS-SOP …) ที่รายงานเข้ามาด้วยกุญแจ API — Hub แสดง SyncStatus รวม + ตัวเลขสำคัญต่อไทล์ (docs/17 B6.2) · แถวเดียวต่อบริษัทต่อระบบ เขียนทับทุกครั้ง | Express: (ใหม่)';
COMMENT ON COLUMN sys_source_status.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_source_status.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_source_status.source_system IS 'ระบบต้นทาง เช่น wts-pos wts-sop';
COMMENT ON COLUMN sys_source_status.pending IS 'จำนวนรายการรอส่งเข้า Buddy';
COMMENT ON COLUMN sys_source_status.failed IS 'จำนวนรายการส่งไม่ผ่าน (ต้องแก้ที่ต้นทาง)';
COMMENT ON COLUMN sys_source_status.oldest_pending_at IS 'รายการรอส่งที่เก่าที่สุดเกิดเมื่อ';
COMMENT ON COLUMN sys_source_status.last_sent_at IS 'ส่งเข้า Buddy สำเร็จล่าสุดเมื่อ';
COMMENT ON COLUMN sys_source_status.message IS 'ข้อความจากต้นทาง เช่น เหตุที่ส่งไม่ผ่าน';
COMMENT ON COLUMN sys_source_status.metric_label IS 'ชื่อตัวเลขสำคัญที่แสดงบนไทล์ เช่น ยอดขายวันนี้';
COMMENT ON COLUMN sys_source_status.metric_value IS 'ตัวเลขสำคัญ (ข้อความทศนิยม/ข้อความ) เช่น 12345.00';
COMMENT ON COLUMN sys_source_status.reported_at IS 'รายงานล่าสุดเมื่อ (เวลาเซิร์ฟเวอร์ Buddy)';
COMMENT ON COLUMN sys_source_status.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_source_status.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_source_status.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_source_status.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_source_status.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_source_status.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_source_status.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_sys_source_status_company_source_system ON sys_source_status (company_id, source_system) WHERE deleted_at IS NULL;

-- sys_ai_usage: การเรียกใช้ AI อ่านบิล (T7.7) — จำนวนโทเคนและค่าใช้จ่าย ใช้คุมเพดานรายเดือน  [Express: (ใหม่)]
CREATE TABLE sys_ai_usage (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid,
  purpose varchar(20) DEFAULT 'BILL' NOT NULL,
  model varchar(60),
  input_tokens integer DEFAULT 0 NOT NULL,
  output_tokens integer DEFAULT 0 NOT NULL,
  cache_read_tokens integer DEFAULT 0 NOT NULL,
  cache_write_tokens integer DEFAULT 0 NOT NULL,
  cost_usd numeric(18,4) DEFAULT 0 NOT NULL,
  units numeric(18,4) DEFAULT 0 NOT NULL,
  status varchar(10) NOT NULL,
  file_name varchar(200),
  file_size integer,
  message varchar(500),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sys_ai_usage IS 'การเรียกใช้ AI อ่านบิล (T7.7) — จำนวนโทเคนและค่าใช้จ่าย ใช้คุมเพดานรายเดือน | Express: (ใหม่)';
COMMENT ON COLUMN sys_ai_usage.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sys_ai_usage.company_id IS 'บริษัท';
COMMENT ON COLUMN sys_ai_usage.user_id IS 'ผู้เรียกใช้';
COMMENT ON COLUMN sys_ai_usage.purpose IS 'งานที่ใช้ BILL=อ่านบิล';
COMMENT ON COLUMN sys_ai_usage.model IS 'รุ่นโมเดลที่ตอบจริง';
COMMENT ON COLUMN sys_ai_usage.input_tokens IS 'โทเคนขาเข้า (ไม่รวมแคช)';
COMMENT ON COLUMN sys_ai_usage.output_tokens IS 'โทเคนขาออก';
COMMENT ON COLUMN sys_ai_usage.cache_read_tokens IS 'โทเคนที่อ่านจากแคช';
COMMENT ON COLUMN sys_ai_usage.cache_write_tokens IS 'โทเคนที่เขียนแคช';
COMMENT ON COLUMN sys_ai_usage.cost_usd IS 'ค่าใช้จ่ายโดยประมาณ (ดอลลาร์สหรัฐ) ตามราคาต่อโทเคน';
COMMENT ON COLUMN sys_ai_usage.units IS 'หน่วย AI ที่นับครั้งนี้ (HANDOFF 340 · aiUnits ใน packages/core/src/ai-units.ts: งาน × รุ่น · ไม่สำเร็จ/ถามวิธีใช้งาน = 0) — คิดตอนบันทึก กติกาเปลี่ยนภายหลังไม่ย้อนแก้ของเดิม';
COMMENT ON COLUMN sys_ai_usage.status IS 'OK / ERROR / REFUSED';
COMMENT ON COLUMN sys_ai_usage.file_name IS 'ชื่อแฟ้มที่อ่าน';
COMMENT ON COLUMN sys_ai_usage.file_size IS 'ขนาดแฟ้ม (ไบต์)';
COMMENT ON COLUMN sys_ai_usage.message IS 'ข้อความผิดพลาด';
COMMENT ON COLUMN sys_ai_usage.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sys_ai_usage.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sys_ai_usage.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sys_ai_usage.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sys_ai_usage.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sys_ai_usage.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sys_ai_usage.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- sys_ai_topup: ชุดเติมหน่วย AI ของลูกค้าผู้ใช้บริการ (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่แนะนำ แบบ ก.") — ผู้ให้บริการเติมให้หลังลูกค้าชำระ · ใช้หลังโควตาของเดือนหมด เรียงตามวันหมดอายุ · คงเหลือคำนวณสดจากการใช้รายเดือน (ไม่เก็บยอด) · ยกเลิก = สถานะ C ไม่ลบ · อยู่เฉพาะเซิร์ฟเวอร์  [Express: (ใหม่)]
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

-- gl_fiscal_year: ปีบัญชี  [Express: ISPRD]
CREATE TABLE gl_fiscal_year (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status char(1) DEFAULT 'O' NOT NULL CHECK (status IN ('O','C')),
  closed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_fiscal_year IS 'ปีบัญชี | Express: ISPRD | Express เก็บ 24 งวด (ปีนี้ + ปีหน้า) ในแถวเดียว ระบบใหม่เก็บปีละแถว ไม่จำกัดจำนวนปี';
COMMENT ON COLUMN gl_fiscal_year.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_fiscal_year.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_fiscal_year.code IS 'รหัสปี เช่น 2569';
COMMENT ON COLUMN gl_fiscal_year.start_date IS 'วันเริ่มปีบัญชี [Express: ISPRD.BEG1]';
COMMENT ON COLUMN gl_fiscal_year.end_date IS 'วันสิ้นปีบัญชี [Express: ISPRD.END12]';
COMMENT ON COLUMN gl_fiscal_year.status IS 'O=เปิด C=ปิดบัญชีแล้ว';
COMMENT ON COLUMN gl_fiscal_year.closed_at IS 'วันที่ประมวลผลสิ้นปี';
COMMENT ON COLUMN gl_fiscal_year.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_fiscal_year.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_fiscal_year.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_fiscal_year.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_fiscal_year.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_fiscal_year.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_fiscal_year.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_fiscal_year_company_code ON gl_fiscal_year (company_id, code) WHERE deleted_at IS NULL;

-- gl_period: งวดบัญชี (เดือน) และสถานะปิดงวด  [Express: ISPRD.BEGn/ENDn/LOCKn]
CREATE TABLE gl_period (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  fiscal_year_id uuid NOT NULL,
  period_no smallint NOT NULL CHECK (period_no BETWEEN 1 AND 13),
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_locked boolean DEFAULT false NOT NULL,
  locked_by uuid,
  locked_at timestamptz,
  is_closed boolean DEFAULT false NOT NULL CHECK (NOT is_closed OR is_locked),
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_period IS 'งวดบัญชี (เดือน) และสถานะปิดงวด | Express: ISPRD.BEGn/ENDn/LOCKn';
COMMENT ON COLUMN gl_period.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_period.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_period.fiscal_year_id IS 'ปีบัญชี';
COMMENT ON COLUMN gl_period.period_no IS 'งวดที่ 1–12 (13 = งวดปรับปรุงปิดบัญชี)';
COMMENT ON COLUMN gl_period.start_date IS 'วันเริ่มงวด [Express: ISPRD.BEGn]';
COMMENT ON COLUMN gl_period.end_date IS 'วันสิ้นงวด [Express: ISPRD.ENDn]';
COMMENT ON COLUMN gl_period.is_locked IS 'ล็อกงวด ห้ามบันทึก/แก้ไข (ปลดล็อกได้ · งวดที่ปิดงวดแล้วล็อกเสมอ) [Express: ISPRD.LOCKn]';
COMMENT ON COLUMN gl_period.locked_by IS 'ผู้ล็อกงวด';
COMMENT ON COLUMN gl_period.locked_at IS 'เวลาที่ล็อกงวด';
COMMENT ON COLUMN gl_period.is_closed IS 'ปิดงวด (ประมวลผล) แล้ว — เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล (เจ้าของ 02/12/2569 HANDOFF 232)';
COMMENT ON COLUMN gl_period.closed_by IS 'ผู้ปิดงวด (ประมวลผล)';
COMMENT ON COLUMN gl_period.closed_at IS 'เวลาที่ปิดงวด (ประมวลผล)';
COMMENT ON COLUMN gl_period.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_period.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_period.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_period.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_period.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_period.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_period.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_period_company_fiscal_year_period_no ON gl_period (company_id, fiscal_year_id, period_no) WHERE deleted_at IS NULL;

-- gl_account: ผังบัญชี  [Express: GLACC]
CREATE TABLE gl_account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  account_no varchar(20) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  parent_id uuid,
  level smallint DEFAULT 1 NOT NULL,
  account_group char(1) NOT NULL CHECK (account_group IN ('1','2','3','4','5')),
  is_control boolean DEFAULT false NOT NULL,
  normal_side char(1) NOT NULL CHECK (normal_side IN ('D','C')),
  use_department boolean DEFAULT false NOT NULL,
  use_project boolean DEFAULT false NOT NULL,
  consol_account varchar(20),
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
COMMENT ON TABLE gl_account IS 'ผังบัญชี | Express: GLACC';
COMMENT ON COLUMN gl_account.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_account.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_account.account_no IS 'เลขที่บัญชี (ตาม mask เช่น 9999-99) [Express: GLACC.ACCNUM]';
COMMENT ON COLUMN gl_account.name_th IS 'ชื่อบัญชีภาษาไทย [Express: GLACC.ACCNAM]';
COMMENT ON COLUMN gl_account.name_en IS 'ชื่อบัญชีภาษาอังกฤษ [Express: GLACC.ACCNAM2]';
COMMENT ON COLUMN gl_account.parent_id IS 'บัญชีคุม [Express: GLACC.PARENT]';
COMMENT ON COLUMN gl_account.level IS 'ระดับบัญชี 1–9 [Express: GLACC.LEVEL]';
COMMENT ON COLUMN gl_account.account_group IS 'หมวด 1=สินทรัพย์ 2=หนี้สิน 3=ทุน 4=รายได้ 5=ค่าใช้จ่าย [Express: GLACC.GROUP]';
COMMENT ON COLUMN gl_account.is_control IS 'บัญชีคุม (ห้ามลงรายการโดยตรง) [Express: GLACC.ACCTYP (1=คุม 0=ย่อย)]';
COMMENT ON COLUMN gl_account.normal_side IS 'ยอดปกติ D=เดบิต C=เครดิต [Express: GLACC.NATURE (0=D 1=C)]';
COMMENT ON COLUMN gl_account.use_department IS 'ต้องระบุแผนกเมื่อลงบัญชี [Express: GLACC.USEDEP]';
COMMENT ON COLUMN gl_account.use_project IS 'ต้องระบุโครงการ/Job [Express: GLACC.USEJOB]';
COMMENT ON COLUMN gl_account.consol_account IS 'บัญชีสำหรับรวมงบ [Express: GLACC.CONSOL]';
COMMENT ON COLUMN gl_account.status IS 'สถานะ [Express: GLACC.STATUS]';
COMMENT ON COLUMN gl_account.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_account.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_account.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_account.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_account.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_account.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_account.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_account_company_account_no ON gl_account (company_id, account_no) WHERE deleted_at IS NULL;

-- gl_journal_book: สมุดรายวัน (00 ทั่วไป 01 จ่าย 02 รับ 03 ขาย 04 ซื้อ …)  [Express: ISRUN (DOCTYP='GL') + ISTAB TABTYP 10]
CREATE TABLE gl_journal_book (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  prefix varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  template_id uuid,
  approve_level smallint DEFAULT 0 NOT NULL,
  approve_method char(1),
  reprint_level smallint,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_journal_book IS 'สมุดรายวัน (00 ทั่วไป 01 จ่าย 02 รับ 03 ขาย 04 ซื้อ …) | Express: ISRUN (DOCTYP=''GL'') + ISTAB TABTYP 10';
COMMENT ON COLUMN gl_journal_book.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_journal_book.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_journal_book.code IS 'รหัสสมุด เช่น 00 [Express: ISRUN.DOCCOD]';
COMMENT ON COLUMN gl_journal_book.prefix IS 'prefix เลขที่ใบสำคัญ เช่น JV PV RV SV UV [Express: ISRUN.PREFIX]';
COMMENT ON COLUMN gl_journal_book.name_th IS 'ชื่อสมุด [Express: ISRUN.POSDES]';
COMMENT ON COLUMN gl_journal_book.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISRUN.POSDES2]';
COMMENT ON COLUMN gl_journal_book.template_id IS 'แม่แบบรายการบัญชีเริ่มต้น';
COMMENT ON COLUMN gl_journal_book.approve_level IS 'ระดับอนุมัติ';
COMMENT ON COLUMN gl_journal_book.approve_method IS 'วิธีการพิมพ์หรือรับรอง 1=พิมพ์ก่อนรับรอง 2=รับรองก่อนพิมพ์ [Express: ISRUN.APPROV_MET]';
COMMENT ON COLUMN gl_journal_book.reprint_level IS 'พิมพ์ใบสำคัญซ้ำ ต้องขออนุมัติระดับ [Express: ISRUN.REPRN_LEV]';
COMMENT ON COLUMN gl_journal_book.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_journal_book.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_journal_book.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_journal_book.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_journal_book.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_journal_book.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_journal_book.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_journal_book_company_code ON gl_journal_book (company_id, code) WHERE deleted_at IS NULL;

-- gl_default_account: บัญชีมาตรฐานสำหรับลงบัญชีอัตโนมัติ (34 บทบาท) — ชั้นที่ 3 ของการหาบัญชี  [Express: ISINFO.ACCNUM00–ACCNUM34 (เริ่มระบบ 5.2)]
CREATE TABLE gl_default_account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  role varchar(30) NOT NULL,
  account_id uuid NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_default_account IS 'บัญชีมาตรฐานสำหรับลงบัญชีอัตโนมัติ (34 บทบาท) — ชั้นที่ 3 ของการหาบัญชี | Express: ISINFO.ACCNUM00–ACCNUM34 (เริ่มระบบ 5.2)';
COMMENT ON COLUMN gl_default_account.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_default_account.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_default_account.role IS 'บทบาทบัญชี เช่น CASH AR INVENTORY OUTPUT_VAT (ดู seed)';
COMMENT ON COLUMN gl_default_account.account_id IS 'บัญชี';
COMMENT ON COLUMN gl_default_account.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_default_account.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_default_account.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_default_account.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_default_account.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_default_account.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_default_account.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_default_account_company_role ON gl_default_account (company_id, role) WHERE deleted_at IS NULL;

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

-- gl_journal_route: ประเภทรายการ → สมุดรายวันที่ใช้ลงบัญชี  [Express: ISINFO.*JNL (CRESALJNL, ARRCPJNL …)]
CREATE TABLE gl_journal_route (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  txn_kind varchar(30) NOT NULL,
  journal_book_id uuid NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_journal_route IS 'ประเภทรายการ → สมุดรายวันที่ใช้ลงบัญชี | Express: ISINFO.*JNL (CRESALJNL, ARRCPJNL …)';
COMMENT ON COLUMN gl_journal_route.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_journal_route.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_journal_route.txn_kind IS 'ประเภทรายการ เช่น CREDIT_SALE AR_RECEIPT PASS_CHEQUE_RCV';
COMMENT ON COLUMN gl_journal_route.journal_book_id IS 'สมุดรายวัน';
COMMENT ON COLUMN gl_journal_route.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_journal_route.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_journal_route.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_journal_route.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_journal_route.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_journal_route.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_journal_route.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_journal_route_company_txn_kind ON gl_journal_route (company_id, txn_kind) WHERE deleted_at IS NULL;

-- gl_posting_rule: กฎการลงบัญชีอัตโนมัติ: เอกสารแต่ละชนิดลง Dr/Cr บทบาทใด ด้วยยอดใด  [Express: (ใหม่ — ทำให้ตรรกะที่ Express ฝังในโปรแกรมเป็นข้อมูล)]
CREATE TABLE gl_posting_rule (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_class varchar(4) NOT NULL,
  seq smallint NOT NULL,
  condition varchar(40),
  side char(1) NOT NULL CHECK (side IN ('D','C')),
  account_role varchar(30) NOT NULL,
  amount_source varchar(40) NOT NULL,
  per char(1) DEFAULT 'H' NOT NULL CHECK (per IN ('H','L','P','S')),
  description varchar(200),
  is_assumed boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_posting_rule IS 'กฎการลงบัญชีอัตโนมัติ: เอกสารแต่ละชนิดลง Dr/Cr บทบาทใด ด้วยยอดใด | Express: (ใหม่ — ทำให้ตรรกะที่ Express ฝังในโปรแกรมเป็นข้อมูล)';
COMMENT ON COLUMN gl_posting_rule.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_posting_rule.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_posting_rule.doc_class IS 'หมวดเอกสาร (doc_header.doc_class) เช่น IV RE RR CN';
COMMENT ON COLUMN gl_posting_rule.seq IS 'ลำดับบรรทัด';
COMMENT ON COLUMN gl_posting_rule.condition IS 'เงื่อนไข เช่น PERPETUAL_ONLY, VAT_ACCRUAL, VAT_CASH, HAS_DEPOSIT';
COMMENT ON COLUMN gl_posting_rule.side IS 'D หรือ C';
COMMENT ON COLUMN gl_posting_rule.account_role IS 'บทบาทบัญชีที่ต้องหา เช่น AR SALES OUTPUT_VAT';
COMMENT ON COLUMN gl_posting_rule.amount_source IS 'ยอดที่ใช้ เช่น H.net_amount H.vat_amount L.cost_amount P.amount';
COMMENT ON COLUMN gl_posting_rule.per IS 'H=ต่อเอกสาร L=ต่อบรรทัดรายการ P=ต่อบรรทัดวิธีชำระ S=ต่อรายการตัดหนี้';
COMMENT ON COLUMN gl_posting_rule.description IS 'คำอธิบาย';
COMMENT ON COLUMN gl_posting_rule.is_assumed IS 'คู่มือไม่ได้ระบุ ผู้ออกแบบอนุมาน — ต้องให้ผู้สอบบัญชียืนยัน';
COMMENT ON COLUMN gl_posting_rule.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_posting_rule.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_posting_rule.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_posting_rule.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_posting_rule.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_posting_rule.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_posting_rule.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_posting_rule_company_doc_class_seq ON gl_posting_rule (company_id, doc_class, seq) WHERE deleted_at IS NULL;

-- gl_template: แม่แบบรายการบัญชี  [Express: GLTPL]
CREATE TABLE gl_template (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name varchar(120) NOT NULL,
  name_en varchar(120),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_template IS 'แม่แบบรายการบัญชี | Express: GLTPL';
COMMENT ON COLUMN gl_template.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_template.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_template.code IS 'รหัสแม่แบบ [Express: GLTPL.TPLCOD]';
COMMENT ON COLUMN gl_template.name IS 'คำอธิบาย [Express: GLTPL.DESCRP]';
COMMENT ON COLUMN gl_template.name_en IS 'คำอธิบายภาษาอังกฤษ [Express: GLTPL.DESCRP2]';
COMMENT ON COLUMN gl_template.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_template.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_template.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_template.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_template.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_template.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_template.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_template_company_code ON gl_template (company_id, code) WHERE deleted_at IS NULL;

-- gl_template_line: บรรทัดของแม่แบบ  [Express: GLTPLIT]
CREATE TABLE gl_template_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  template_id uuid NOT NULL,
  line_no smallint NOT NULL,
  account_id uuid,
  department_id uuid,
  description varchar(120),
  side char(1) NOT NULL CHECK (side IN ('D','C')),
  amount numeric(18,2),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_template_line IS 'บรรทัดของแม่แบบ | Express: GLTPLIT';
COMMENT ON COLUMN gl_template_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_template_line.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_template_line.template_id IS 'แม่แบบ';
COMMENT ON COLUMN gl_template_line.line_no IS 'ลำดับ';
COMMENT ON COLUMN gl_template_line.account_id IS 'บัญชี [Express: GLTPLIT.ACCNUM]';
COMMENT ON COLUMN gl_template_line.department_id IS 'แผนก [Express: GLTPLIT.DEPCOD]';
COMMENT ON COLUMN gl_template_line.description IS 'คำอธิบาย [Express: GLTPLIT.DESCRP]';
COMMENT ON COLUMN gl_template_line.side IS 'D/C [Express: GLTPLIT.JNLTYP (0=D 1=C)]';
COMMENT ON COLUMN gl_template_line.amount IS 'จำนวนเงิน (ว่าง = ให้ป้อน) [Express: GLTPLIT.AMOUNT]';
COMMENT ON COLUMN gl_template_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_template_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_template_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_template_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_template_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_template_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_template_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_template_line_template_line_no ON gl_template_line (template_id, line_no) WHERE deleted_at IS NULL;

-- md_lookup_type: ชนิดตารางอ้างอิง (TABTYP)  [Express: ISTAB.TABTYP]
CREATE TABLE md_lookup_type (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code varchar(4) NOT NULL,
  name_th varchar(120) NOT NULL,
  has_rate boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_lookup_type IS 'ชนิดตารางอ้างอิง (TABTYP) | Express: ISTAB.TABTYP';
COMMENT ON COLUMN md_lookup_type.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_lookup_type.code IS 'รหัสชนิด เช่น 22 หมวดสินค้า 40 เขตการขาย';
COMMENT ON COLUMN md_lookup_type.name_th IS 'ชื่อชนิด';
COMMENT ON COLUMN md_lookup_type.has_rate IS 'มีช่องอัตรา/ตัวเลข';
COMMENT ON COLUMN md_lookup_type.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_lookup_type.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_lookup_type.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_lookup_type.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_lookup_type.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_lookup_type.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_lookup_type.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_lookup_type_code ON md_lookup_type (code) WHERE deleted_at IS NULL;

-- md_lookup: ตารางอ้างอิงทั่วไป (หมวดสินค้า เขตการขาย ขนส่งโดย เหตุผลยกเลิก ประเภทลูกค้า ฯลฯ)  [Express: ISTAB]
CREATE TABLE md_lookup (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  type_code varchar(4) NOT NULL,
  code varchar(10) NOT NULL,
  short_th varchar(30),
  short_en varchar(30),
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  rate numeric(18,4),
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
COMMENT ON TABLE md_lookup IS 'ตารางอ้างอิงทั่วไป (หมวดสินค้า เขตการขาย ขนส่งโดย เหตุผลยกเลิก ประเภทลูกค้า ฯลฯ) | Express: ISTAB';
COMMENT ON COLUMN md_lookup.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_lookup.company_id IS 'บริษัท';
COMMENT ON COLUMN md_lookup.type_code IS 'ชนิด (md_lookup_type.code) [Express: ISTAB.TABTYP]';
COMMENT ON COLUMN md_lookup.code IS 'รหัส [Express: ISTAB.TYPCOD]';
COMMENT ON COLUMN md_lookup.short_th IS 'ชื่อย่อไทย [Express: ISTAB.SHORTNAM]';
COMMENT ON COLUMN md_lookup.short_en IS 'ชื่อย่ออังกฤษ [Express: ISTAB.SHORTNAM2]';
COMMENT ON COLUMN md_lookup.name_th IS 'ชื่อเต็มไทย [Express: ISTAB.TYPDES]';
COMMENT ON COLUMN md_lookup.name_en IS 'ชื่อเต็มอังกฤษ [Express: ISTAB.TYPDES2]';
COMMENT ON COLUMN md_lookup.rate IS 'อัตรา/ตัวเลขประกอบ [Express: ISTAB.FLD02]';
COMMENT ON COLUMN md_lookup.status IS 'สถานะ [Express: ISTAB.STATUS]';
COMMENT ON COLUMN md_lookup.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_lookup.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_lookup.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_lookup.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_lookup.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_lookup.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_lookup.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_lookup_company_type_code_code ON md_lookup (company_id, type_code, code) WHERE deleted_at IS NULL;

-- md_unit: หน่วยนับ  [Express: ISTAB TABTYP '20']
CREATE TABLE md_unit (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(60) NOT NULL,
  name_en varchar(60),
  short_th varchar(30),
  short_en varchar(30),
  rate numeric(18,4),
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
COMMENT ON TABLE md_unit IS 'หน่วยนับ | Express: ISTAB TABTYP ''20''';
COMMENT ON COLUMN md_unit.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_unit.company_id IS 'บริษัท';
COMMENT ON COLUMN md_unit.code IS 'รหัสหน่วย เช่น PC MT [Express: ISTAB.TYPCOD]';
COMMENT ON COLUMN md_unit.name_th IS 'ชื่อหน่วย [Express: ISTAB.TYPDES]';
COMMENT ON COLUMN md_unit.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISTAB.TYPDES2]';
COMMENT ON COLUMN md_unit.short_th IS 'ชื่อย่อไทย [Express: ISTAB.SHORTNAM]';
COMMENT ON COLUMN md_unit.short_en IS 'ชื่อย่ออังกฤษ [Express: ISTAB.SHORTNAM2]';
COMMENT ON COLUMN md_unit.rate IS 'อัตรา: ตัวคูณให้เป็นหน่วยย่อย เช่น โหล = 12 (คู่มือหน้า 87) [Express: ISTAB.FLD02]';
COMMENT ON COLUMN md_unit.status IS 'สถานะ';
COMMENT ON COLUMN md_unit.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_unit.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_unit.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_unit.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_unit.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_unit.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_unit.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_unit_company_code ON md_unit (company_id, code) WHERE deleted_at IS NULL;

-- md_warehouse: คลังสินค้า  [Express: ISTAB TABTYP '21']
CREATE TABLE md_warehouse (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  short_th varchar(30),
  short_en varchar(30),
  branch_id uuid,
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
COMMENT ON TABLE md_warehouse IS 'คลังสินค้า | Express: ISTAB TABTYP ''21''';
COMMENT ON COLUMN md_warehouse.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_warehouse.company_id IS 'บริษัท';
COMMENT ON COLUMN md_warehouse.code IS 'รหัสคลัง เช่น HO SW [Express: ISTAB.TYPCOD]';
COMMENT ON COLUMN md_warehouse.name_th IS 'ชื่อคลัง [Express: ISTAB.TYPDES]';
COMMENT ON COLUMN md_warehouse.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISTAB.TYPDES2]';
COMMENT ON COLUMN md_warehouse.short_th IS 'ชื่อย่อไทย [Express: ISTAB.SHORTNAM]';
COMMENT ON COLUMN md_warehouse.short_en IS 'ชื่อย่ออังกฤษ [Express: ISTAB.SHORTNAM2]';
COMMENT ON COLUMN md_warehouse.branch_id IS 'สาขาที่คลังสังกัด';
COMMENT ON COLUMN md_warehouse.status IS 'สถานะ';
COMMENT ON COLUMN md_warehouse.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_warehouse.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_warehouse.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_warehouse.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_warehouse.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_warehouse.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_warehouse.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_warehouse_company_code ON md_warehouse (company_id, code) WHERE deleted_at IS NULL;

-- md_department: แผนก / ศูนย์ต้นทุน  [Express: ISTAB TABTYP '50']
CREATE TABLE md_department (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  short_name_th varchar(30),
  short_name_en varchar(30),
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
COMMENT ON TABLE md_department IS 'แผนก / ศูนย์ต้นทุน | Express: ISTAB TABTYP ''50''';
COMMENT ON COLUMN md_department.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_department.company_id IS 'บริษัท';
COMMENT ON COLUMN md_department.code IS 'รหัสแผนก [Express: ISTAB.TYPCOD]';
COMMENT ON COLUMN md_department.name_th IS 'ชื่อเต็มไทย [Express: ISTAB.TYPDES]';
COMMENT ON COLUMN md_department.name_en IS 'ชื่อเต็มอังกฤษ [Express: ISTAB.TYPDES2]';
COMMENT ON COLUMN md_department.short_name_th IS 'ชื่อย่อไทย (คู่มือบทที่ 6 หน้า 90) [Express: ISTAB.SHORTNAM]';
COMMENT ON COLUMN md_department.short_name_en IS 'ชื่อย่ออังกฤษ [Express: ISTAB.SHORTNAM2]';
COMMENT ON COLUMN md_department.status IS 'สถานะ';
COMMENT ON COLUMN md_department.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_department.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_department.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_department.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_department.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_department.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_department.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_department_company_code ON md_department (company_id, code) WHERE deleted_at IS NULL;

-- md_bank: ธนาคาร  [Express: ISTAB TABTYP '01']
CREATE TABLE md_bank (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  short_th varchar(30),
  short_en varchar(30),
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
COMMENT ON TABLE md_bank IS 'ธนาคาร | Express: ISTAB TABTYP ''01''';
COMMENT ON COLUMN md_bank.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_bank.company_id IS 'บริษัท';
COMMENT ON COLUMN md_bank.code IS 'รหัสธนาคาร [Express: ISTAB.TYPCOD]';
COMMENT ON COLUMN md_bank.name_th IS 'ชื่อธนาคาร [Express: ISTAB.TYPDES]';
COMMENT ON COLUMN md_bank.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISTAB.TYPDES2]';
COMMENT ON COLUMN md_bank.short_th IS 'ชื่อย่อไทย [Express: ISTAB.SHORTNAM]';
COMMENT ON COLUMN md_bank.short_en IS 'ชื่อย่ออังกฤษ [Express: ISTAB.SHORTNAM2]';
COMMENT ON COLUMN md_bank.status IS 'สถานะ';
COMMENT ON COLUMN md_bank.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_bank.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_bank.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_bank.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_bank.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_bank.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_bank.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_bank_company_code ON md_bank (company_id, code) WHERE deleted_at IS NULL;

-- md_project: โครงการ / Job  [Express: JBMAS]
CREATE TABLE md_project (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  customer_id uuid,
  start_date date,
  end_date date,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  ref_no varchar(30),
  manager varchar(60),
  contract_amount numeric(18,2),
  note text,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_project IS 'โครงการ / Job | Express: JBMAS';
COMMENT ON COLUMN md_project.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_project.company_id IS 'บริษัท';
COMMENT ON COLUMN md_project.code IS 'รหัสโครงการ [Express: JBMAS.JOBCOD]';
COMMENT ON COLUMN md_project.name_th IS 'ชื่อโครงการ [Express: JBMAS.JOBNAM]';
COMMENT ON COLUMN md_project.name_en IS 'ชื่อภาษาอังกฤษ [Express: JBMAS.JOBNAM2]';
COMMENT ON COLUMN md_project.customer_id IS 'ลูกค้า [Express: JBMAS.CUSCOD]';
COMMENT ON COLUMN md_project.start_date IS 'วันเริ่ม [Express: JBMAS.BEGIN]';
COMMENT ON COLUMN md_project.end_date IS 'วันสิ้นสุด [Express: JBMAS.END]';
COMMENT ON COLUMN md_project.status IS 'สถานะ A=กำลังทำ I=ปิดแล้ว (ปิดแล้วใช้ในเอกสารใหม่ไม่ได้ — เจ้าของ 17/11/2569) [Express: JBMAS.STATUS]';
COMMENT ON COLUMN md_project.ref_no IS 'เลขที่สัญญา/PO ของลูกค้า [Express: JBMAS.PONUM]';
COMMENT ON COLUMN md_project.manager IS 'ผู้รับผิดชอบ [Express: JBMAS.MANAGER]';
COMMENT ON COLUMN md_project.contract_amount IS 'มูลค่าสัญญา (รายได้ที่คาด)';
COMMENT ON COLUMN md_project.note IS 'หมายเหตุ';
COMMENT ON COLUMN md_project.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_project.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_project.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_project.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_project.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_project.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_project.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_project_company_code ON md_project (company_id, code) WHERE deleted_at IS NULL;

-- md_project_budget: งบประมาณโครงการ — รายบัญชี (เจ้าของ 17/11/2569) หรือแยกขั้นตอน/รหัสต้นทุนแบบ Express  [Express: JBLIST]
CREATE TABLE md_project_budget (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  project_id uuid NOT NULL,
  account_id uuid,
  phase varchar(10),
  cost_code varchar(10),
  est_expense numeric(18,2),
  est_revenue numeric(18,2),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_project_budget IS 'งบประมาณโครงการ — รายบัญชี (เจ้าของ 17/11/2569) หรือแยกขั้นตอน/รหัสต้นทุนแบบ Express | Express: JBLIST';
COMMENT ON COLUMN md_project_budget.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_project_budget.company_id IS 'บริษัท';
COMMENT ON COLUMN md_project_budget.project_id IS 'โครงการ';
COMMENT ON COLUMN md_project_budget.account_id IS 'บัญชีที่ตั้งงบ (งบรายบัญชี)';
COMMENT ON COLUMN md_project_budget.phase IS 'ขั้นตอน [Express: JBLIST.PHASE]';
COMMENT ON COLUMN md_project_budget.cost_code IS 'รหัสต้นทุน [Express: JBLIST.COSCOD]';
COMMENT ON COLUMN md_project_budget.est_expense IS 'ประมาณการค่าใช้จ่าย [Express: JBLIST.ESTEXP]';
COMMENT ON COLUMN md_project_budget.est_revenue IS 'ประมาณการรายได้ [Express: JBLIST.ESTREV]';
COMMENT ON COLUMN md_project_budget.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_project_budget.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_project_budget.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_project_budget.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_project_budget.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_project_budget.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_project_budget.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_project_budget_project_phase_cost_code ON md_project_budget (project_id, phase, cost_code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_md_project_budget_project_account ON md_project_budget (project_id, account_id) WHERE deleted_at IS NULL;

-- md_item_account_group: กลุ่มบัญชีสินค้า — ชั้นที่ 2 ของการหาบัญชีสำหรับสินค้า  [Express: ISACC (ACCTYP='S')]
CREATE TABLE md_item_account_group (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  cost_method char(1) CHECK (cost_method IS NULL OR cost_method IN ('F','A')),
  item_specific boolean DEFAULT false NOT NULL,
  inventory_account_id uuid,
  cogs_account_id uuid,
  sales_account_id uuid,
  sales_return_account_id uuid,
  purchase_account_id uuid,
  purchase_return_account_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item_account_group IS 'กลุ่มบัญชีสินค้า — ชั้นที่ 2 ของการหาบัญชีสำหรับสินค้า | Express: ISACC (ACCTYP=''S'')';
COMMENT ON COLUMN md_item_account_group.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item_account_group.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item_account_group.code IS 'รหัสกลุ่ม [Express: ISACC.ACCCOD]';
COMMENT ON COLUMN md_item_account_group.name_th IS 'ชื่อกลุ่ม [Express: ISACC.ACCDES]';
COMMENT ON COLUMN md_item_account_group.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISACC.ACCDES2]';
COMMENT ON COLUMN md_item_account_group.cost_method IS 'F=FIFO A=ถัวเฉลี่ย (ว่าง=ตามค่าบริษัท) [Express: ISACC.METHOD]';
COMMENT ON COLUMN md_item_account_group.item_specific IS 'กลุ่มเฉพาะของสินค้าบริการ/รายได้อื่น/ค่าใช้จ่ายอื่น 1 รายการ (Express METHOD=''-'') — ไม่แสดงในรายการกลุ่มบัญชี แก้ที่หน้าจอสินค้า [Express: ISACC.METHOD=''-'']';
COMMENT ON COLUMN md_item_account_group.inventory_account_id IS 'บัญชีสินค้า (ค่าใช้จ่าย สำหรับรหัสค่าใช้จ่ายอื่น) [Express: ISACC.ACCNUM01]';
COMMENT ON COLUMN md_item_account_group.cogs_account_id IS 'บัญชีต้นทุนขาย [Express: ISACC.ACCNUM02]';
COMMENT ON COLUMN md_item_account_group.sales_account_id IS 'บัญชีขาย [Express: ISACC.ACCNUM03]';
COMMENT ON COLUMN md_item_account_group.sales_return_account_id IS 'บัญชีรับคืน [Express: ISACC.ACCNUM04]';
COMMENT ON COLUMN md_item_account_group.purchase_account_id IS 'บัญชีซื้อ (Periodic) [Express: ISACC.ACCNUM05]';
COMMENT ON COLUMN md_item_account_group.purchase_return_account_id IS 'บัญชีส่งคืน (Periodic) [Express: ISACC.ACCNUM06]';
COMMENT ON COLUMN md_item_account_group.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item_account_group.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item_account_group.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item_account_group.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item_account_group.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item_account_group.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item_account_group.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_item_account_group_company_code ON md_item_account_group (company_id, code) WHERE deleted_at IS NULL;

-- md_item: สินค้า / บริการ / รหัสค่าใช้จ่ายอื่น / รหัสรายได้อื่น  [Express: STMAS]
CREATE TABLE md_item (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(30) NOT NULL,
  item_type char(1) DEFAULT '0' NOT NULL CHECK (item_type IN ('0','1','2','3','4','5')),
  barcode varchar(30),
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  item_level varchar(4),
  category_code varchar(10),
  account_group_id uuid,
  base_unit_id uuid,
  count_unit_id uuid,
  count_factor numeric(18,4),
  purchase_unit_id uuid,
  purchase_factor numeric(18,4) DEFAULT 1 NOT NULL,
  sales_unit_id uuid,
  sales_factor numeric(18,4) DEFAULT 1 NOT NULL,
  std_cost numeric(18,4),
  price_1 numeric(18,4),
  price_2 numeric(18,4),
  price_3 numeric(18,4),
  price_4 numeric(18,4),
  price_5 numeric(18,4),
  vat_code char(1),
  allow_negative char(1),
  default_supplier_id uuid,
  substitute_item_id uuid,
  packing varchar(30),
  udf_1 varchar(30),
  udf_2 varchar(30),
  udf_3 varchar(30),
  udf_4 varchar(30),
  udf_date_1 date,
  udf_date_2 date,
  udf_num_1 numeric(18,4),
  remark text,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  inactive_date date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item IS 'สินค้า / บริการ / รหัสค่าใช้จ่ายอื่น / รหัสรายได้อื่น | Express: STMAS | ยอดคงเหลือ/ราคาซื้อขายล่าสุด (TOTBAL, LPURPR, LSELLPR …) ไม่เก็บในแฟ้มหลัก ย้ายไป inv_stock_balance ซึ่งคำนวณจากรายการ';
COMMENT ON COLUMN md_item.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item.code IS 'รหัสสินค้า [Express: STMAS.STKCOD]';
COMMENT ON COLUMN md_item.item_type IS '0=สินค้า 1=สินค้าชุดธรรมดา 2=สินค้าชุดพิเศษ 3=สินค้าบริการ 4=รายได้อื่น 5=ค่าใช้จ่ายอื่น [Express: STMAS.STKTYP]';
COMMENT ON COLUMN md_item.barcode IS 'บาร์โค้ด [Express: STMAS.BARCOD]';
COMMENT ON COLUMN md_item.name_th IS 'ชื่อสินค้า [Express: STMAS.STKDES]';
COMMENT ON COLUMN md_item.name_en IS 'ชื่อภาษาอังกฤษ [Express: STMAS.STKDES2]';
COMMENT ON COLUMN md_item.item_level IS 'ระดับสินค้า (วัตถุดิบ/ประกอบ/สำเร็จรูป) lookup 23 [Express: STMAS.STKLEV]';
COMMENT ON COLUMN md_item.category_code IS 'หมวดสินค้า lookup 22 [Express: STMAS.STKGRP]';
COMMENT ON COLUMN md_item.account_group_id IS 'กลุ่มบัญชีสินค้า [Express: STMAS.ACCCOD]';
COMMENT ON COLUMN md_item.base_unit_id IS 'หน่วยนับหลัก (หน่วยเล็ก) [Express: STMAS.QUCOD]';
COMMENT ON COLUMN md_item.count_unit_id IS 'หน่วยนับสต๊อก/ตรวจนับ [Express: STMAS.CQUCOD]';
COMMENT ON COLUMN md_item.count_factor IS 'ตัวคูณหน่วยตรวจนับ [Express: STMAS.CFACTOR]';
COMMENT ON COLUMN md_item.purchase_unit_id IS 'หน่วยซื้อ [Express: STMAS.PQUCOD]';
COMMENT ON COLUMN md_item.purchase_factor IS 'ตัวคูณหน่วยซื้อ [Express: STMAS.PFACTOR]';
COMMENT ON COLUMN md_item.sales_unit_id IS 'หน่วยขาย [Express: STMAS.SQUCOD]';
COMMENT ON COLUMN md_item.sales_factor IS 'ตัวคูณหน่วยขาย [Express: STMAS.SFACTOR]';
COMMENT ON COLUMN md_item.std_cost IS 'ราคาทุนมาตรฐาน [Express: STMAS.STNPR]';
COMMENT ON COLUMN md_item.price_1 IS 'ราคาขาย 1 [Express: STMAS.SELLPR1]';
COMMENT ON COLUMN md_item.price_2 IS 'ราคาขาย 2 [Express: STMAS.SELLPR2]';
COMMENT ON COLUMN md_item.price_3 IS 'ราคาขาย 3 [Express: STMAS.SELLPR3]';
COMMENT ON COLUMN md_item.price_4 IS 'ราคาขาย 4 [Express: STMAS.SELLPR4]';
COMMENT ON COLUMN md_item.price_5 IS 'ราคาขาย 5 [Express: STMAS.SELLPR5]';
COMMENT ON COLUMN md_item.vat_code IS 'ประเภท VAT ของสินค้า (0=ยกเว้น 1=มี VAT 2=อัตรา 0% ว่าง=มี VAT) [Express: STMAS.VATCOD]';
COMMENT ON COLUMN md_item.allow_negative IS 'Y/N/A=ตามค่าบริษัท [Express: STMAS.NEGALLOW]';
COMMENT ON COLUMN md_item.default_supplier_id IS 'ผู้จำหน่ายหลัก [Express: STMAS.SUPCOD]';
COMMENT ON COLUMN md_item.substitute_item_id IS 'สินค้าทดแทน [Express: STMAS.STKCODS]';
COMMENT ON COLUMN md_item.packing IS 'บรรจุ/หีบห่อ [Express: STMAS.PACKING]';
COMMENT ON COLUMN md_item.udf_1 IS 'ช่องกำหนดเอง 1 (ISINFO.ST_STR1) [Express: STMAS.STR1]';
COMMENT ON COLUMN md_item.udf_2 IS 'ช่องกำหนดเอง 2 [Express: STMAS.STR2]';
COMMENT ON COLUMN md_item.udf_3 IS 'ช่องกำหนดเอง 3 [Express: STMAS.STR3]';
COMMENT ON COLUMN md_item.udf_4 IS 'ช่องกำหนดเอง 4 [Express: STMAS.STR4]';
COMMENT ON COLUMN md_item.udf_date_1 IS 'วันที่กำหนดเอง (เช่น วันหมดอายุ) [Express: STMAS.DAT1]';
COMMENT ON COLUMN md_item.udf_date_2 IS 'วันที่กำหนดเอง 2 [Express: STMAS.DAT2]';
COMMENT ON COLUMN md_item.udf_num_1 IS 'ตัวเลขกำหนดเอง [Express: STMAS.NUM1]';
COMMENT ON COLUMN md_item.remark IS 'หมายเหตุ [Express: STMAS.REMARK]';
COMMENT ON COLUMN md_item.status IS 'สถานะ [Express: STMAS.STATUS]';
COMMENT ON COLUMN md_item.inactive_date IS 'วันที่เลิกใช้ [Express: STMAS.INACTDAT]';
COMMENT ON COLUMN md_item.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_item_company_code ON md_item (company_id, code) WHERE deleted_at IS NULL;
CREATE INDEX ix_md_item_company_barcode ON md_item (company_id, barcode);
CREATE INDEX ix_md_item_company_name_th ON md_item (company_id, name_th);

-- md_item_bom: ส่วนประกอบสินค้าชุด  [Express: STBOM]
CREATE TABLE md_item_bom (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  parent_item_id uuid NOT NULL,
  line_no smallint NOT NULL,
  component_item_id uuid NOT NULL,
  qty numeric(18,4) NOT NULL,
  std_cost numeric(18,4),
  sell_price numeric(18,4),
  warehouse_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item_bom IS 'ส่วนประกอบสินค้าชุด | Express: STBOM';
COMMENT ON COLUMN md_item_bom.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item_bom.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item_bom.parent_item_id IS 'สินค้าชุด [Express: STBOM.PSTKCOD]';
COMMENT ON COLUMN md_item_bom.line_no IS 'ลำดับ [Express: STBOM.SEQNUM]';
COMMENT ON COLUMN md_item_bom.component_item_id IS 'สินค้าประกอบ [Express: STBOM.STKCOD]';
COMMENT ON COLUMN md_item_bom.qty IS 'จำนวนต่อชุด [Express: STBOM.BOMQTY]';
COMMENT ON COLUMN md_item_bom.std_cost IS 'ราคาทุน [Express: STBOM.STNPR]';
COMMENT ON COLUMN md_item_bom.sell_price IS 'ราคาขาย [Express: STBOM.SELLPR]';
COMMENT ON COLUMN md_item_bom.warehouse_id IS 'คลังที่ตัดส่วนประกอบ [Express: STBOM.LOCCOD]';
COMMENT ON COLUMN md_item_bom.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item_bom.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item_bom.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item_bom.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item_bom.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item_bom.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item_bom.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_item_bom_parent_item_line_no ON md_item_bom (parent_item_id, line_no) WHERE deleted_at IS NULL;

-- md_item_price_break: ตารางราคาตามปริมาณ/ช่วงเวลา  [Express: STPRI]
CREATE TABLE md_item_price_break (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  unit_id uuid,
  factor numeric(18,4),
  min_qty numeric(18,4) NOT NULL,
  is_percent boolean DEFAULT false NOT NULL,
  price_1 numeric(18,4),
  price_2 numeric(18,4),
  price_3 numeric(18,4),
  price_4 numeric(18,4),
  price_5 numeric(18,4),
  start_date date,
  end_date date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item_price_break IS 'ตารางราคาตามปริมาณ/ช่วงเวลา | Express: STPRI';
COMMENT ON COLUMN md_item_price_break.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item_price_break.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item_price_break.item_id IS 'สินค้า [Express: STPRI.STKCOD]';
COMMENT ON COLUMN md_item_price_break.unit_id IS 'หน่วย [Express: STPRI.QU]';
COMMENT ON COLUMN md_item_price_break.factor IS 'ตัวคูณ [Express: STPRI.FACTOR]';
COMMENT ON COLUMN md_item_price_break.min_qty IS 'ปริมาณขั้นต่ำ [Express: STPRI.QTY]';
COMMENT ON COLUMN md_item_price_break.is_percent IS 'ราคาเป็น % ส่วนลด [Express: STPRI.PERCENT]';
COMMENT ON COLUMN md_item_price_break.price_1 IS 'ราคา 1 [Express: STPRI.SELLPR1]';
COMMENT ON COLUMN md_item_price_break.price_2 IS 'ราคา 2 [Express: STPRI.SELLPR2]';
COMMENT ON COLUMN md_item_price_break.price_3 IS 'ราคา 3 [Express: STPRI.SELLPR3]';
COMMENT ON COLUMN md_item_price_break.price_4 IS 'ราคา 4 [Express: STPRI.SELLPR4]';
COMMENT ON COLUMN md_item_price_break.price_5 IS 'ราคา 5 [Express: STPRI.SELLPR5]';
COMMENT ON COLUMN md_item_price_break.start_date IS 'วันเริ่ม [Express: STPRI.START]';
COMMENT ON COLUMN md_item_price_break.end_date IS 'วันสิ้นสุด [Express: STPRI.END]';
COMMENT ON COLUMN md_item_price_break.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item_price_break.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item_price_break.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item_price_break.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item_price_break.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item_price_break.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item_price_break.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- md_item_reorder: จุดสั่งซื้อแยกคลัง/ช่วงเวลา  [Express: STMIN]
CREATE TABLE md_item_reorder (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  start_mmdd varchar(4) NOT NULL,
  min_qty numeric(18,4),
  max_qty numeric(18,4),
  order_qty numeric(18,4),
  projected_sales numeric(18,4),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item_reorder IS 'จุดสั่งซื้อแยกคลัง/ช่วงเวลา | Express: STMIN';
COMMENT ON COLUMN md_item_reorder.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item_reorder.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item_reorder.item_id IS 'สินค้า [Express: STMIN.STKCOD]';
COMMENT ON COLUMN md_item_reorder.warehouse_id IS 'คลัง [Express: STMIN.LOCCOD]';
COMMENT ON COLUMN md_item_reorder.start_mmdd IS 'เดือน/วันที่เริ่ม (MMDD) [Express: STMIN.MMDD]';
COMMENT ON COLUMN md_item_reorder.min_qty IS 'จุดสั่งซื้อ [Express: STMIN.MINQTY]';
COMMENT ON COLUMN md_item_reorder.max_qty IS 'จำนวนสูงสุด [Express: STMIN.MAXQTY]';
COMMENT ON COLUMN md_item_reorder.order_qty IS 'ซื้อครั้งละ [Express: STMIN.REOQTY]';
COMMENT ON COLUMN md_item_reorder.projected_sales IS 'ยอดขายโครงการ [Express: STMIN.PRJSAL]';
COMMENT ON COLUMN md_item_reorder.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item_reorder.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item_reorder.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item_reorder.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item_reorder.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item_reorder.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item_reorder.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_item_reorder_item_warehouse_start_mmdd ON md_item_reorder (item_id, warehouse_id, start_mmdd) WHERE deleted_at IS NULL;

-- md_item_image: รูปภาพสินค้า (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB ต่อรูป สูงสุด 8 รูปต่อรหัส · รูปหลักแสดงในรายการและหน้าค้นหา  [Express: (ใหม่)]
CREATE TABLE md_item_image (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  line_no smallint NOT NULL,
  is_main boolean DEFAULT false NOT NULL,
  name varchar(120),
  mime varchar(30) NOT NULL,
  data text NOT NULL,
  thumb text NOT NULL,
  bytes integer NOT NULL,
  storage_key varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_item_image IS 'รูปภาพสินค้า (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB ต่อรูป สูงสุด 8 รูปต่อรหัส · รูปหลักแสดงในรายการและหน้าค้นหา | Express: (ใหม่)';
COMMENT ON COLUMN md_item_image.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_item_image.company_id IS 'บริษัท';
COMMENT ON COLUMN md_item_image.item_id IS 'สินค้า';
COMMENT ON COLUMN md_item_image.line_no IS 'ลำดับรูป';
COMMENT ON COLUMN md_item_image.is_main IS 'รูปหลัก (แสดงในรายการสินค้าและหน้าค้นหา)';
COMMENT ON COLUMN md_item_image.name IS 'ชื่อแฟ้มรูปเดิม';
COMMENT ON COLUMN md_item_image.mime IS 'image/png หรือ image/jpeg';
COMMENT ON COLUMN md_item_image.data IS 'รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)';
COMMENT ON COLUMN md_item_image.thumb IS 'รูปย่อสำหรับรายการ (JPEG ด้านยาวไม่เกิน 160 px, base64) — อยู่ในฐานข้อมูลเสมอ';
COMMENT ON COLUMN md_item_image.bytes IS 'ขนาดแฟ้มรูป (ไบต์)';
COMMENT ON COLUMN md_item_image.storage_key IS 'ที่อยู่รูปเต็มในที่เก็บไฟล์ R2 <company_id>/item-image/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data';
COMMENT ON COLUMN md_item_image.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_item_image.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_item_image.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_item_image.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_item_image.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_item_image.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_item_image.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- md_customer: ลูกค้า  [Express: ARMAS]
CREATE TABLE md_customer (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  customer_type varchar(4),
  title varchar(30),
  name varchar(120) NOT NULL,
  name_en varchar(120),
  doc_lang char(2) CHECK (doc_lang IN ('th','en')),
  address_1 varchar(100),
  address_2 varchar(100),
  address_3 varchar(100),
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  phone_key varchar(20),
  email varchar(120),
  contact varchar(60),
  tax_id varchar(13),
  tax_branch_no varchar(5),
  salesperson_id uuid,
  sales_area_code varchar(10),
  ship_via_code varchar(10),
  credit_days smallint,
  payment_terms varchar(60),
  price_level char(1),
  discount_text varchar(20),
  price_type char(1),
  credit_limit numeric(18,2),
  ar_account_id uuid,
  payer_id uuid,
  wht_form varchar(4),
  wht_rate numeric(9,4),
  wht_category varchar(4),
  wht_condition char(1),
  default_ship_to varchar(10),
  track_sales char(1),
  on_hold boolean DEFAULT false NOT NULL,
  on_hold_reason varchar(200),
  remark text,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  inactive_date date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_customer IS 'ลูกค้า | Express: ARMAS | BALANCE, CHQRCV, LASIVC และยอดรายงวดใน ARBAL เป็นค่าคำนวณ ระบบใหม่ได้จาก v_ar_outstanding / doc_header';
COMMENT ON COLUMN md_customer.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_customer.company_id IS 'บริษัท';
COMMENT ON COLUMN md_customer.code IS 'รหัสลูกค้า [Express: ARMAS.CUSCOD]';
COMMENT ON COLUMN md_customer.customer_type IS 'ประเภทลูกค้า lookup 45 [Express: ARMAS.CUSTYP]';
COMMENT ON COLUMN md_customer.title IS 'คำนำหน้า [Express: ARMAS.PRENAM]';
COMMENT ON COLUMN md_customer.name IS 'ชื่อลูกค้า [Express: ARMAS.CUSNAM]';
COMMENT ON COLUMN md_customer.name_en IS 'ชื่อภาษาอังกฤษ [Express: ARMAS.CUSNAM2]';
COMMENT ON COLUMN md_customer.doc_lang IS 'ภาษาเอกสารที่พิมพ์ให้ลูกค้ารายนี้ th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — เจ้าของ 29/11/2569 HANDOFF 210)';
COMMENT ON COLUMN md_customer.address_1 IS 'ที่อยู่ 1 [Express: ARMAS.ADDR01]';
COMMENT ON COLUMN md_customer.address_2 IS 'ที่อยู่ 2 [Express: ARMAS.ADDR02]';
COMMENT ON COLUMN md_customer.address_3 IS 'ที่อยู่ 3 [Express: ARMAS.ADDR03]';
COMMENT ON COLUMN md_customer.zip_code IS 'รหัสไปรษณีย์ [Express: ARMAS.ZIPCOD]';
COMMENT ON COLUMN md_customer.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_customer.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_customer.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_customer.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_customer.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_customer.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_customer.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_customer.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_customer.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_customer.phone IS 'โทรศัพท์ [Express: ARMAS.TELNUM]';
COMMENT ON COLUMN md_customer.phone_key IS 'เบอร์โทรแบบตัวเลขล้วน (ใหม่ — docs/23 C1) เบอร์แรกของช่องโทรศัพท์ +66→0 · ทริกเกอร์ md_customer_phone_key() คำนวณเองทุกครั้งที่บันทึก ห้ามเขียนเอง · ใช้ค้นลูกค้าด้วยเบอร์ ไม่บังคับไม่ซ้ำ (ข้อมูลเดิมเบอร์ซ้ำได้)';
COMMENT ON COLUMN md_customer.email IS 'อีเมล (ใหม่)';
COMMENT ON COLUMN md_customer.contact IS 'ผู้ติดต่อ [Express: ARMAS.CONTACT]';
COMMENT ON COLUMN md_customer.tax_id IS 'เลขผู้เสียภาษี [Express: ARMAS.TAXID]';
COMMENT ON COLUMN md_customer.tax_branch_no IS 'เลขที่สาขาของลูกค้า (00000 = สนญ.)';
COMMENT ON COLUMN md_customer.salesperson_id IS 'พนักงานขาย [Express: ARMAS.SLMCOD]';
COMMENT ON COLUMN md_customer.sales_area_code IS 'เขตการขาย lookup 40 [Express: ARMAS.AREACOD]';
COMMENT ON COLUMN md_customer.ship_via_code IS 'ขนส่งโดย lookup 41 [Express: ARMAS.DLVBY]';
COMMENT ON COLUMN md_customer.credit_days IS 'เครดิต (วัน) [Express: ARMAS.PAYTRM]';
COMMENT ON COLUMN md_customer.payment_terms IS 'เงื่อนไขการชำระ [Express: ARMAS.PAYCOND]';
COMMENT ON COLUMN md_customer.price_level IS 'ตารางราคาที่ใช้ 0–5 [Express: ARMAS.TABPR]';
COMMENT ON COLUMN md_customer.discount_text IS 'ส่วนลด (เช่น 5%+2) [Express: ARMAS.DISC]';
COMMENT ON COLUMN md_customer.price_type IS 'ประเภทราคาเริ่มต้นในเอกสารขาย 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT (ใหม่ — คู่กับผู้จำหน่าย) ว่าง = ตามประเภทเอกสาร';
COMMENT ON COLUMN md_customer.credit_limit IS 'วงเงินอนุมัติ [Express: ARMAS.CRLINE]';
COMMENT ON COLUMN md_customer.ar_account_id IS 'บัญชีลูกหนี้ (ชั้นที่ 2) [Express: ARMAS.ACCNUM]';
COMMENT ON COLUMN md_customer.payer_id IS 'ผู้ชำระเงินแทน [Express: ARMAS.PAYER]';
COMMENT ON COLUMN md_customer.wht_form IS 'แบบภาษีหัก ณ ที่จ่ายที่ลูกค้าหักเรา [Express: ARMAS.TAXTYP]';
COMMENT ON COLUMN md_customer.wht_rate IS 'อัตราภาษีหัก ณ ที่จ่าย [Express: ARMAS.TAXRAT]';
COMMENT ON COLUMN md_customer.wht_category IS 'หมวดภาษีหัก ณ ที่จ่าย (ตาราง 55) [สันนิษฐาน] [Express: ARMAS.TAXGRP]';
COMMENT ON COLUMN md_customer.wht_condition IS 'เงื่อนไขการหักภาษี 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว [Express: ARMAS.TAXCOND]';
COMMENT ON COLUMN md_customer.default_ship_to IS 'รหัสสถานที่ส่งของประจำ [Express: ARMAS.SHIPTO]';
COMMENT ON COLUMN md_customer.track_sales IS 'ติดตามการขาย [สันนิษฐาน] [Express: ARMAS.TRACKSAL]';
COMMENT ON COLUMN md_customer.on_hold IS 'ระงับการขาย (ใหม่ — คู่กับระงับจ่ายของผู้จำหน่าย)';
COMMENT ON COLUMN md_customer.on_hold_reason IS 'เหตุผลที่ระงับการขาย';
COMMENT ON COLUMN md_customer.remark IS 'หมายเหตุ [Express: ARMAS.REMARK]';
COMMENT ON COLUMN md_customer.status IS 'สถานะ [Express: ARMAS.STATUS]';
COMMENT ON COLUMN md_customer.inactive_date IS 'วันที่เลิกใช้ [Express: ARMAS.INACTDAT]';
COMMENT ON COLUMN md_customer.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_customer.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_customer.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_customer.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_customer.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_customer.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_customer.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_customer_company_code ON md_customer (company_id, code) WHERE deleted_at IS NULL;
CREATE INDEX ix_md_customer_company_name ON md_customer (company_id, name);
CREATE INDEX ix_md_customer_company_phone_key ON md_customer (company_id, phone_key);

-- md_customer_ship_to: สถานที่ส่งของของลูกค้า  [Express: ARSHIP]
CREATE TABLE md_customer_ship_to (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  customer_id uuid,
  code varchar(10) NOT NULL,
  address_1 varchar(100),
  address_2 varchar(100),
  address_3 varchar(100),
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  contact varchar(60),
  branch_no varchar(5),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_customer_ship_to IS 'สถานที่ส่งของของลูกค้า | Express: ARSHIP | CUSCOD=''@@@@@@@@@@'' ใน Express = สถานที่ส่งใช้ร่วมทุกลูกค้า → customer_id ว่าง';
COMMENT ON COLUMN md_customer_ship_to.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_customer_ship_to.company_id IS 'บริษัท';
COMMENT ON COLUMN md_customer_ship_to.customer_id IS 'ลูกค้า [Express: ARSHIP.CUSCOD]';
COMMENT ON COLUMN md_customer_ship_to.code IS 'รหัสสถานที่ส่ง [Express: ARSHIP.SHIPTO]';
COMMENT ON COLUMN md_customer_ship_to.address_1 IS 'ที่อยู่ 1 [Express: ARSHIP.ADDR01]';
COMMENT ON COLUMN md_customer_ship_to.address_2 IS 'ที่อยู่ 2 [Express: ARSHIP.ADDR02]';
COMMENT ON COLUMN md_customer_ship_to.address_3 IS 'ที่อยู่ 3 [Express: ARSHIP.ADDR03]';
COMMENT ON COLUMN md_customer_ship_to.zip_code IS 'รหัสไปรษณีย์ [Express: ARSHIP.ZIPCOD]';
COMMENT ON COLUMN md_customer_ship_to.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_customer_ship_to.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_customer_ship_to.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_customer_ship_to.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_customer_ship_to.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_customer_ship_to.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_customer_ship_to.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_customer_ship_to.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_customer_ship_to.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_customer_ship_to.phone IS 'โทรศัพท์ [Express: ARSHIP.TELNUM]';
COMMENT ON COLUMN md_customer_ship_to.contact IS 'ผู้ติดต่อ [Express: ARSHIP.CONTACT]';
COMMENT ON COLUMN md_customer_ship_to.branch_no IS 'สาขาของลูกค้าที่สถานที่นี้สังกัด (ใหม่ — เจ้าของ 18/11/2569 · ว่าง = ใช้ได้ทุกสาขา)';
COMMENT ON COLUMN md_customer_ship_to.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_customer_ship_to.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_customer_ship_to.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_customer_ship_to.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_customer_ship_to.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_customer_ship_to.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_customer_ship_to.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_customer_ship_to_company_customer_code ON md_customer_ship_to (company_id, COALESCE(customer_id, '00000000-0000-0000-0000-000000000000'::uuid), code) WHERE deleted_at IS NULL;

-- md_customer_branch: สาขาของลูกค้า — Bill to ออกใบกำกับในนามสาขา (ใหม่ — เจ้าของ 18/11/2569: สำนักงานสั่งสินค้าให้สาขา ออกบิลถึงสาขานั้นโดยตรง)
CREATE TABLE md_customer_branch (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  branch_no varchar(5) NOT NULL,
  name varchar(120) NOT NULL,
  address_1 varchar(100),
  address_2 varchar(100),
  address_3 varchar(100),
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  contact varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_customer_branch IS 'สาขาของลูกค้า — Bill to ออกใบกำกับในนามสาขา (ใหม่ — เจ้าของ 18/11/2569: สำนักงานสั่งสินค้าให้สาขา ออกบิลถึงสาขานั้นโดยตรง) | ใบกำกับภาษี/รายงานภาษีขายใช้ชื่อลูกค้า + ที่อยู่และเลขที่สาขานี้ (snapshot ใน doc_header) · Express ไม่มีแฟ้มนี้ (Bill to ของ Express = รหัสลูกค้าอื่น)';
COMMENT ON COLUMN md_customer_branch.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_customer_branch.company_id IS 'บริษัท';
COMMENT ON COLUMN md_customer_branch.customer_id IS 'ลูกค้า (บริษัทเดียวกัน — ลูกหนี้ยังอยู่ที่รหัสลูกค้านี้)';
COMMENT ON COLUMN md_customer_branch.branch_no IS 'เลขที่สาขาตามกรมสรรพากร 5 หลัก (สำนักงานใหญ่ 00000 = ที่อยู่ในแฟ้มลูกค้า)';
COMMENT ON COLUMN md_customer_branch.name IS 'ชื่อสาขา เช่น สาขาเชียงใหม่';
COMMENT ON COLUMN md_customer_branch.address_1 IS 'ที่อยู่ 1';
COMMENT ON COLUMN md_customer_branch.address_2 IS 'ที่อยู่ 2';
COMMENT ON COLUMN md_customer_branch.address_3 IS 'ที่อยู่ 3';
COMMENT ON COLUMN md_customer_branch.zip_code IS 'รหัสไปรษณีย์';
COMMENT ON COLUMN md_customer_branch.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_customer_branch.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_customer_branch.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_customer_branch.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_customer_branch.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_customer_branch.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_customer_branch.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_customer_branch.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_customer_branch.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_customer_branch.phone IS 'โทรศัพท์';
COMMENT ON COLUMN md_customer_branch.contact IS 'ผู้ติดต่อ';
COMMENT ON COLUMN md_customer_branch.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_customer_branch.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_customer_branch.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_customer_branch.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_customer_branch.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_customer_branch.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_customer_branch.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_customer_branch_company_customer_branch_no ON md_customer_branch (company_id, COALESCE(customer_id, '00000000-0000-0000-0000-000000000000'::uuid), branch_no) WHERE deleted_at IS NULL;

-- md_supplier: ผู้จำหน่าย / เจ้าหนี้  [Express: APMAS]
CREATE TABLE md_supplier (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  supplier_type varchar(4),
  title varchar(30),
  name varchar(120) NOT NULL,
  name_en varchar(120),
  doc_lang char(2) CHECK (doc_lang IN ('th','en')),
  address_1 varchar(100),
  address_2 varchar(100),
  address_3 varchar(100),
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  email varchar(120),
  contact varchar(60),
  tax_id varchar(13),
  tax_branch_no varchar(5),
  price_type char(1),
  vat_rate numeric(9,4),
  ship_via_code varchar(10),
  credit_days smallint,
  payment_terms varchar(60),
  discount_text varchar(20),
  credit_limit numeric(18,2),
  ap_account_id uuid,
  wht_form varchar(4),
  wht_income_desc varchar(60),
  wht_rate numeric(9,4),
  wht_condition char(1),
  on_hold boolean DEFAULT false NOT NULL,
  on_hold_reason varchar(200),
  remark text,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  inactive_date date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_supplier IS 'ผู้จำหน่าย / เจ้าหนี้ | Express: APMAS';
COMMENT ON COLUMN md_supplier.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_supplier.company_id IS 'บริษัท';
COMMENT ON COLUMN md_supplier.code IS 'รหัสผู้จำหน่าย [Express: APMAS.SUPCOD]';
COMMENT ON COLUMN md_supplier.supplier_type IS 'ประเภท lookup 46 [Express: APMAS.SUPTYP]';
COMMENT ON COLUMN md_supplier.title IS 'คำนำหน้า [Express: APMAS.PRENAM]';
COMMENT ON COLUMN md_supplier.name IS 'ชื่อผู้จำหน่าย [Express: APMAS.SUPNAM]';
COMMENT ON COLUMN md_supplier.name_en IS 'ชื่อภาษาอังกฤษ [Express: APMAS.SUPNAM2]';
COMMENT ON COLUMN md_supplier.doc_lang IS 'ภาษาเอกสารที่พิมพ์ให้ผู้จำหน่ายรายนี้ (ใบสั่งซื้อ ใบสำคัญจ่าย ฯลฯ) th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — HANDOFF 210)';
COMMENT ON COLUMN md_supplier.address_1 IS 'ที่อยู่ 1 [Express: APMAS.ADDR01]';
COMMENT ON COLUMN md_supplier.address_2 IS 'ที่อยู่ 2 [Express: APMAS.ADDR02]';
COMMENT ON COLUMN md_supplier.address_3 IS 'ที่อยู่ 3 [Express: APMAS.ADDR03]';
COMMENT ON COLUMN md_supplier.zip_code IS 'รหัสไปรษณีย์ [Express: APMAS.ZIPCOD]';
COMMENT ON COLUMN md_supplier.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_supplier.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_supplier.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_supplier.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_supplier.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_supplier.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_supplier.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_supplier.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_supplier.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_supplier.phone IS 'โทรศัพท์ [Express: APMAS.TELNUM]';
COMMENT ON COLUMN md_supplier.email IS 'อีเมล (ใหม่ — คู่กับลูกค้า)';
COMMENT ON COLUMN md_supplier.contact IS 'ผู้ติดต่อ [Express: APMAS.CONTACT]';
COMMENT ON COLUMN md_supplier.tax_id IS 'เลขผู้เสียภาษี [Express: APMAS.TAXID]';
COMMENT ON COLUMN md_supplier.tax_branch_no IS 'เลขที่สาขา';
COMMENT ON COLUMN md_supplier.price_type IS 'ประเภทราคา 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT [Express: APMAS.FLGVAT]';
COMMENT ON COLUMN md_supplier.vat_rate IS 'อัตรา VAT [Express: APMAS.VATRAT]';
COMMENT ON COLUMN md_supplier.ship_via_code IS 'ขนส่งโดย [Express: APMAS.DLVBY]';
COMMENT ON COLUMN md_supplier.credit_days IS 'เครดิต (วัน) [Express: APMAS.PAYTRM]';
COMMENT ON COLUMN md_supplier.payment_terms IS 'เงื่อนไขการชำระ [Express: APMAS.PAYCOND]';
COMMENT ON COLUMN md_supplier.discount_text IS 'ส่วนลด [Express: APMAS.DISC]';
COMMENT ON COLUMN md_supplier.credit_limit IS 'วงเงิน [Express: APMAS.CRLINE]';
COMMENT ON COLUMN md_supplier.ap_account_id IS 'บัญชีเจ้าหนี้ (ชั้นที่ 2) [Express: APMAS.ACCNUM]';
COMMENT ON COLUMN md_supplier.wht_form IS 'แบบ ภ.ง.ด. S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 [Express: APMAS.TAXTYP]';
COMMENT ON COLUMN md_supplier.wht_income_desc IS 'ประเภทเงินได้ที่จ่าย [Express: APMAS.TAXDES]';
COMMENT ON COLUMN md_supplier.wht_rate IS 'อัตราภาษีหัก ณ ที่จ่าย [Express: APMAS.TAXRAT]';
COMMENT ON COLUMN md_supplier.wht_condition IS 'เงื่อนไข 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว [Express: APMAS.TAXCOND]';
COMMENT ON COLUMN md_supplier.on_hold IS 'ระงับการจ่าย [Express: APMAS.ONHOLD]';
COMMENT ON COLUMN md_supplier.on_hold_reason IS 'เหตุผลที่ระงับจ่าย';
COMMENT ON COLUMN md_supplier.remark IS 'หมายเหตุ [Express: APMAS.REMARK]';
COMMENT ON COLUMN md_supplier.status IS 'สถานะ [Express: APMAS.STATUS]';
COMMENT ON COLUMN md_supplier.inactive_date IS 'วันที่เลิกใช้ [Express: APMAS.INACTDAT]';
COMMENT ON COLUMN md_supplier.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_supplier.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_supplier.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_supplier.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_supplier.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_supplier.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_supplier.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_supplier_company_code ON md_supplier (company_id, code) WHERE deleted_at IS NULL;
CREATE INDEX ix_md_supplier_company_name ON md_supplier (company_id, name);

-- md_supplier_branch: สาขาของผู้จำหน่าย — บิลที่ออกจากสาขา (ใหม่ — เจ้าของ 19/11/2569: เลขผู้เสียภาษีเดียวกันคนละสาขา ให้เพิ่มสาขาในเจ้าหนี้รายนั้น ไม่สร้างเจ้าหนี้ซ้ำ)
CREATE TABLE md_supplier_branch (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  branch_no varchar(5) NOT NULL,
  name varchar(120) NOT NULL,
  address_1 varchar(100),
  address_2 varchar(100),
  address_3 varchar(100),
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  contact varchar(60),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_supplier_branch IS 'สาขาของผู้จำหน่าย — บิลที่ออกจากสาขา (ใหม่ — เจ้าของ 19/11/2569: เลขผู้เสียภาษีเดียวกันคนละสาขา ให้เพิ่มสาขาในเจ้าหนี้รายนั้น ไม่สร้างเจ้าหนี้ซ้ำ) | เอกสารซื้อ/ค่าใช้จ่ายเก็บเลขที่สาขาและที่อยู่ของสาขาที่ออกบิล (snapshot ใน doc_header) → ภาษีซื้อใช้สาขานี้ · Express ไม่มีแฟ้มนี้';
COMMENT ON COLUMN md_supplier_branch.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_supplier_branch.company_id IS 'บริษัท';
COMMENT ON COLUMN md_supplier_branch.supplier_id IS 'ผู้จำหน่าย (บริษัทเดียวกัน — เจ้าหนี้ยังอยู่ที่รหัสผู้จำหน่ายนี้)';
COMMENT ON COLUMN md_supplier_branch.branch_no IS 'เลขที่สาขาตามกรมสรรพากร 5 หลัก (สาขาตามแฟ้มผู้จำหน่าย = ที่อยู่ในแฟ้มผู้จำหน่าย)';
COMMENT ON COLUMN md_supplier_branch.name IS 'ชื่อสาขา เช่น สาขาเชียงใหม่';
COMMENT ON COLUMN md_supplier_branch.address_1 IS 'ที่อยู่ 1';
COMMENT ON COLUMN md_supplier_branch.address_2 IS 'ที่อยู่ 2';
COMMENT ON COLUMN md_supplier_branch.address_3 IS 'ที่อยู่ 3';
COMMENT ON COLUMN md_supplier_branch.zip_code IS 'รหัสไปรษณีย์';
COMMENT ON COLUMN md_supplier_branch.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_supplier_branch.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_supplier_branch.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_supplier_branch.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_supplier_branch.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_supplier_branch.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_supplier_branch.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_supplier_branch.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_supplier_branch.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_supplier_branch.phone IS 'โทรศัพท์';
COMMENT ON COLUMN md_supplier_branch.contact IS 'ผู้ติดต่อ';
COMMENT ON COLUMN md_supplier_branch.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_supplier_branch.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_supplier_branch.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_supplier_branch.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_supplier_branch.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_supplier_branch.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_supplier_branch.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_supplier_branch_company_supplier_branch_no ON md_supplier_branch (company_id, supplier_id, branch_no) WHERE deleted_at IS NULL;

-- md_party_contact: ผู้ติดต่อของลูกค้า/ผู้จำหน่าย (ข้อเสนอ: หลายคน — Express มีช่องเดียว)  [Express: (ใหม่) ARMAS/APMAS.CONTACT]
CREATE TABLE md_party_contact (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  party_type char(1) NOT NULL CHECK (party_type IN ('C','S')),
  party_id uuid NOT NULL,
  line_no smallint NOT NULL,
  name varchar(120) NOT NULL,
  position varchar(60),
  phone varchar(60),
  email varchar(120),
  is_primary boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_party_contact IS 'ผู้ติดต่อของลูกค้า/ผู้จำหน่าย (ข้อเสนอ: หลายคน — Express มีช่องเดียว) | Express: (ใหม่) ARMAS/APMAS.CONTACT';
COMMENT ON COLUMN md_party_contact.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_party_contact.company_id IS 'บริษัท';
COMMENT ON COLUMN md_party_contact.party_type IS 'C=ลูกค้า S=ผู้จำหน่าย';
COMMENT ON COLUMN md_party_contact.party_id IS 'id ของลูกค้าหรือผู้จำหน่าย';
COMMENT ON COLUMN md_party_contact.line_no IS 'ลำดับ';
COMMENT ON COLUMN md_party_contact.name IS 'ชื่อผู้ติดต่อ';
COMMENT ON COLUMN md_party_contact.position IS 'ตำแหน่ง/หน้าที่ เช่น จัดซื้อ บัญชี';
COMMENT ON COLUMN md_party_contact.phone IS 'โทรศัพท์';
COMMENT ON COLUMN md_party_contact.email IS 'อีเมล';
COMMENT ON COLUMN md_party_contact.is_primary IS 'ผู้ติดต่อหลัก (แสดงในเอกสาร)';
COMMENT ON COLUMN md_party_contact.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_party_contact.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_party_contact.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_party_contact.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_party_contact.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_party_contact.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_party_contact.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_party_contact_company_party_type_party_line_no ON md_party_contact (company_id, party_type, party_id, line_no) WHERE deleted_at IS NULL;

-- md_supplier_bank: บัญชีธนาคารของผู้จำหน่าย (ข้อเสนอ: ใช้โอนจ่ายชำระหนี้)  [Express: (ใหม่)]
CREATE TABLE md_supplier_bank (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  line_no smallint NOT NULL,
  bank_code varchar(10) NOT NULL,
  branch varchar(60),
  account_no varchar(20) NOT NULL,
  account_name varchar(120),
  is_default boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_supplier_bank IS 'บัญชีธนาคารของผู้จำหน่าย (ข้อเสนอ: ใช้โอนจ่ายชำระหนี้) | Express: (ใหม่)';
COMMENT ON COLUMN md_supplier_bank.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_supplier_bank.company_id IS 'บริษัท';
COMMENT ON COLUMN md_supplier_bank.supplier_id IS 'ผู้จำหน่าย';
COMMENT ON COLUMN md_supplier_bank.line_no IS 'ลำดับ';
COMMENT ON COLUMN md_supplier_bank.bank_code IS 'ธนาคาร (ตารางธนาคาร)';
COMMENT ON COLUMN md_supplier_bank.branch IS 'สาขา';
COMMENT ON COLUMN md_supplier_bank.account_no IS 'เลขที่บัญชี';
COMMENT ON COLUMN md_supplier_bank.account_name IS 'ชื่อบัญชี';
COMMENT ON COLUMN md_supplier_bank.is_default IS 'บัญชีที่ใช้โอนเป็นประจำ';
COMMENT ON COLUMN md_supplier_bank.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_supplier_bank.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_supplier_bank.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_supplier_bank.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_supplier_bank.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_supplier_bank.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_supplier_bank.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_supplier_bank_company_supplier_line_no ON md_supplier_bank (company_id, supplier_id, line_no) WHERE deleted_at IS NULL;

-- md_salesperson: พนักงานขาย  [Express: OESLM]
CREATE TABLE md_salesperson (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  name varchar(120) NOT NULL,
  position varchar(60),
  salesperson_type varchar(4),
  sales_area_code varchar(10),
  commission_rate numeric(9,4),
  address text,
  zip_code varchar(10),
  addr_no varchar(20),
  addr_moo varchar(20),
  addr_village varchar(100),
  addr_building varchar(40),
  addr_room varchar(20),
  addr_floor varchar(20),
  addr_soi varchar(100),
  addr_road varchar(100),
  addr_geo_code varchar(6),
  phone varchar(60),
  tax_id varchar(13),
  social_security_no varchar(20),
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
  salesperson_kind char(1) DEFAULT 'E' NOT NULL CHECK (salesperson_kind IN ('E','P','C')),
  employee_id uuid,
  supplier_id uuid,
  commission_scheme_id uuid,
  hr_employee_code varchar(20),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_salesperson IS 'พนักงานขาย | Express: OESLM';
COMMENT ON COLUMN md_salesperson.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_salesperson.company_id IS 'บริษัท';
COMMENT ON COLUMN md_salesperson.code IS 'รหัสพนักงานขาย [Express: OESLM.SLMCOD]';
COMMENT ON COLUMN md_salesperson.name IS 'ชื่อ [Express: OESLM.SLMNAM]';
COMMENT ON COLUMN md_salesperson.position IS 'ตำแหน่ง [Express: OESLM.POSITN]';
COMMENT ON COLUMN md_salesperson.salesperson_type IS 'ประเภท lookup 47 [Express: OESLM.SLMTYP]';
COMMENT ON COLUMN md_salesperson.sales_area_code IS 'เขตการขาย [Express: OESLM.AREACOD]';
COMMENT ON COLUMN md_salesperson.commission_rate IS 'อัตราค่าคอมมิชชั่น % [Express: OESLM.COMRATE]';
COMMENT ON COLUMN md_salesperson.address IS 'ที่อยู่ [Express: OESLM.ADDR01-03]';
COMMENT ON COLUMN md_salesperson.zip_code IS 'รหัสไปรษณีย์ [Express: OESLM.ZIPCOD]';
COMMENT ON COLUMN md_salesperson.addr_no IS 'ที่อยู่แยกช่อง: เลขที่';
COMMENT ON COLUMN md_salesperson.addr_moo IS 'ที่อยู่แยกช่อง: หมู่ที่';
COMMENT ON COLUMN md_salesperson.addr_village IS 'ที่อยู่แยกช่อง: หมู่บ้าน';
COMMENT ON COLUMN md_salesperson.addr_building IS 'ที่อยู่แยกช่อง: อาคาร';
COMMENT ON COLUMN md_salesperson.addr_room IS 'ที่อยู่แยกช่อง: ห้องเลขที่';
COMMENT ON COLUMN md_salesperson.addr_floor IS 'ที่อยู่แยกช่อง: ชั้นที่';
COMMENT ON COLUMN md_salesperson.addr_soi IS 'ที่อยู่แยกช่อง: ซอย';
COMMENT ON COLUMN md_salesperson.addr_road IS 'ที่อยู่แยกช่อง: ถนน';
COMMENT ON COLUMN md_salesperson.addr_geo_code IS 'ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)';
COMMENT ON COLUMN md_salesperson.phone IS 'โทรศัพท์ [Express: OESLM.TELNUM]';
COMMENT ON COLUMN md_salesperson.tax_id IS 'เลขผู้เสียภาษี [Express: OESLM.TAXID]';
COMMENT ON COLUMN md_salesperson.social_security_no IS 'เลขประกันสังคม [Express: OESLM.SOCIALID]';
COMMENT ON COLUMN md_salesperson.status IS 'สถานะ [Express: OESLM.STATUS]';
COMMENT ON COLUMN md_salesperson.salesperson_kind IS 'ค่าคอมมิชชั่น (HANDOFF 230): E=พนักงานของบริษัท (จ่ายผ่านรอบเงินเดือน ภ.ง.ด.1) P=ตัวแทนภายนอก บุคคลธรรมดา (ใบสำคัญจ่าย หักภาษีแบบ ภ.ง.ด.1) C=ตัวแทนภายนอก นิติบุคคล (ใบสำคัญจ่าย หัก 3% ภ.ง.ด.53)';
COMMENT ON COLUMN md_salesperson.employee_id IS 'พนักงานในทะเบียนเงินเดือน (ไม่บังคับ · พนักงาน 1 คนผูกพนักงานขายได้ 1 รหัส) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือน';
COMMENT ON COLUMN md_salesperson.supplier_id IS 'ผู้จำหน่ายของตัวแทนภายนอก (จ่ายค่าคอมฯ ด้วยใบสำคัญจ่าย · ผู้จำหน่าย 1 รายผูกพนักงานขายได้ 1 รหัส)';
COMMENT ON COLUMN md_salesperson.commission_scheme_id IS 'แบบค่าคอมมิชชั่น (ว่าง = อัตราค่าคอมฯ % ของยอดขายก่อน VAT เมื่อเก็บเงินได้แล้ว)';
COMMENT ON COLUMN md_salesperson.hr_employee_code IS 'รหัสพนักงานใน WTS-HR (HANDOFF 254 · บริษัทที่ทำเงินเดือนที่ WTS-HR) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือนของ WTS-HR · รหัส 1 รหัสผูกพนักงานขายได้ 1 รหัส';
COMMENT ON COLUMN md_salesperson.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_salesperson.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_salesperson.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_salesperson.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_salesperson.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_salesperson.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_salesperson.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_salesperson_company_code ON md_salesperson (company_id, code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_md_salesperson_company_hr_employee_code ON md_salesperson (company_id, hr_employee_code) WHERE deleted_at IS NULL;

-- md_sales_target: เป้าการขายรายงวด  [Express: OESLM.TAR1–TAR12NY]
CREATE TABLE md_sales_target (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  salesperson_id uuid NOT NULL,
  period_id uuid NOT NULL,
  target_amount numeric(18,2) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_sales_target IS 'เป้าการขายรายงวด | Express: OESLM.TAR1–TAR12NY';
COMMENT ON COLUMN md_sales_target.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_sales_target.company_id IS 'บริษัท';
COMMENT ON COLUMN md_sales_target.salesperson_id IS 'พนักงานขาย';
COMMENT ON COLUMN md_sales_target.period_id IS 'งวด';
COMMENT ON COLUMN md_sales_target.target_amount IS 'เป้าการขาย';
COMMENT ON COLUMN md_sales_target.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_sales_target.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_sales_target.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_sales_target.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_sales_target.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_sales_target.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_sales_target.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_sales_target_salesperson_period ON md_sales_target (salesperson_id, period_id) WHERE deleted_at IS NULL;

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

-- md_bank_account: บัญชีเงินฝากของกิจการ  [Express: BKMAS]
CREATE TABLE md_bank_account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  bank_id uuid,
  name varchar(120) NOT NULL,
  branch varchar(60),
  short_name varchar(20),
  account_number varchar(30),
  account_kind char(1),
  gl_account_id uuid,
  currency varchar(3) DEFAULT 'THB' NOT NULL,
  opening_balance numeric(18,2),
  opening_date date,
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
COMMENT ON TABLE md_bank_account IS 'บัญชีเงินฝากของกิจการ | Express: BKMAS';
COMMENT ON COLUMN md_bank_account.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_bank_account.company_id IS 'บริษัท';
COMMENT ON COLUMN md_bank_account.code IS 'รหัสบัญชีเงินฝาก เช่น C1 S1 [Express: BKMAS.BNKACC]';
COMMENT ON COLUMN md_bank_account.bank_id IS 'ธนาคาร';
COMMENT ON COLUMN md_bank_account.name IS 'ชื่อบัญชี/ธนาคาร [Express: BKMAS.BNKNAM]';
COMMENT ON COLUMN md_bank_account.branch IS 'สาขาธนาคาร [Express: BKMAS.BRANCH]';
COMMENT ON COLUMN md_bank_account.short_name IS 'ชื่อย่อ [Express: BKMAS.SHORTNAM]';
COMMENT ON COLUMN md_bank_account.account_number IS 'เลขที่บัญชีธนาคาร [Express: BKMAS.BNKNUM]';
COMMENT ON COLUMN md_bank_account.account_kind IS 'C=กระแสรายวัน S=ออมทรัพย์ F=ฝากประจำ/ต่างประเทศ';
COMMENT ON COLUMN md_bank_account.gl_account_id IS 'บัญชีแยกประเภท [Express: BKMAS.ACCNUM]';
COMMENT ON COLUMN md_bank_account.currency IS 'สกุลเงิน';
COMMENT ON COLUMN md_bank_account.opening_balance IS 'ยอดยกมา [Express: BKMAS.BALFWD]';
COMMENT ON COLUMN md_bank_account.opening_date IS 'วันที่ยอดยกมา [Express: BKMAS.BALDAT]';
COMMENT ON COLUMN md_bank_account.status IS 'สถานะ';
COMMENT ON COLUMN md_bank_account.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_bank_account.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_bank_account.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_bank_account.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_bank_account.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_bank_account.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_bank_account.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_bank_account_company_code ON md_bank_account (company_id, code) WHERE deleted_at IS NULL;

-- md_doc_type: ประเภทเอกสารและพฤติกรรม (prefix สมุดรายวัน อนุมัติ บัญชี)  [Express: ISRUN (DOCTYP <> 'ZR','ZP','GL')]
CREATE TABLE md_doc_type (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  doc_class varchar(4) NOT NULL,
  module varchar(4) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  short_name varchar(10),
  next_no bigint DEFAULT 1 NOT NULL,
  no_format varchar(40),
  journal_book_id uuid,
  journal_desc_template varchar(200),
  department_id uuid,
  warehouse_id uuid,
  price_type char(1),
  vat_rate numeric(9,4),
  vat_basis char(1),
  vat_per_line boolean DEFAULT false NOT NULL,
  approve_method char(1),
  approve_level smallint,
  reprint_level smallint,
  cancel_level smallint,
  delete_level smallint,
  over_limit_level smallint,
  auto_print boolean DEFAULT false NOT NULL,
  form_no smallint,
  use_barcode boolean DEFAULT false NOT NULL,
  is_tax_invoice boolean DEFAULT false NOT NULL,
  charge_supplier_id uuid,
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
COMMENT ON TABLE md_doc_type IS 'ประเภทเอกสารและพฤติกรรม (prefix สมุดรายวัน อนุมัติ บัญชี) | Express: ISRUN (DOCTYP <> ''ZR'',''ZP'',''GL'')';
COMMENT ON COLUMN md_doc_type.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_doc_type.company_id IS 'บริษัท';
COMMENT ON COLUMN md_doc_type.code IS 'prefix เอกสาร เช่น IV TI RR PS [Express: ISRUN.PREFIX]';
COMMENT ON COLUMN md_doc_type.doc_class IS 'หมวดเอกสาร (กำหนดตรรกะ) = ISRUN.DOCTYP เช่น IV=ขายเชื่อ CN=ลดหนี้/รับคืน RR=ซื้อเชื่อ DN=ลดหนี้/ส่งคืน OU=เบิกใช้ JU=ปรับปรุง/ตรวจนับ [Express: ISRUN.DOCTYP]';
COMMENT ON COLUMN md_doc_type.module IS 'ระบบ AR AP SO PO IC BK GL PC';
COMMENT ON COLUMN md_doc_type.name_th IS 'ชื่อเอกสาร [Express: ISRUN.POSDES]';
COMMENT ON COLUMN md_doc_type.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISRUN.POSDES2]';
COMMENT ON COLUMN md_doc_type.short_name IS 'ชื่อย่อ [Express: ISRUN.SHORTNAM]';
COMMENT ON COLUMN md_doc_type.next_no IS 'เลขที่ถัดไป (ส่วนตัวเลข 7 หลักต่อท้าย prefix ไม่เริ่มใหม่ทุกปี — คู่มือบทที่ 9) [Express: ISRUN.DOCNUM]';
COMMENT ON COLUMN md_doc_type.no_format IS 'รูปแบบเลขที่ต่อท้ายตัวนำหน้า: YYYY/YY ปี ค.ศ. BBBB/BB ปี พ.ศ. MM เดือน DD วัน xxx เลขลำดับ (เริ่มใหม่เมื่อส่วนวันที่เปลี่ยน) · ว่าง = ตัวนำหน้า+เลข 7 หลักต่อเนื่อง (เจ้าของ 08/12/2569)';
COMMENT ON COLUMN md_doc_type.journal_book_id IS 'สมุดรายวันที่ลงบัญชี [Express: ISRUN.JNLTYP]';
COMMENT ON COLUMN md_doc_type.journal_desc_template IS 'สูตรคำอธิบายรายการบัญชี เช่น "ขายเชื่อให้ {party.name}" [Express: ISRUN.JNLEXP]';
COMMENT ON COLUMN md_doc_type.department_id IS 'แผนก default [Express: ISRUN.DEPCOD]';
COMMENT ON COLUMN md_doc_type.warehouse_id IS 'คลัง default [Express: ISRUN.LOCCOD]';
COMMENT ON COLUMN md_doc_type.price_type IS 'ประเภทราคา default 0/1/2 [Express: ISRUN.FLGVAT]';
COMMENT ON COLUMN md_doc_type.vat_rate IS 'อัตรา VAT default [Express: ISRUN.VATRAT]';
COMMENT ON COLUMN md_doc_type.vat_basis IS 'เกณฑ์ภาษีบริการ 1=เกณฑ์สิทธิ 2=เกณฑ์เงินสด [Express: ISRUN.SRV_VATTYP]';
COMMENT ON COLUMN md_doc_type.vat_per_line IS 'แยกประเภท VAT รายบรรทัด [Express: ISRUN.VAT_INITEM]';
COMMENT ON COLUMN md_doc_type.approve_method IS 'วิธีอนุมัติ [Express: ISRUN.APPROV_MET]';
COMMENT ON COLUMN md_doc_type.approve_level IS 'ระดับอนุมัติ [Express: ISRUN.APPROV_LEV]';
COMMENT ON COLUMN md_doc_type.reprint_level IS 'ระดับที่พิมพ์ซ้ำได้ [Express: ISRUN.REPRN_LEV]';
COMMENT ON COLUMN md_doc_type.cancel_level IS 'ระดับที่ยกเลิกได้ [Express: ISRUN.CANCEL_LEV]';
COMMENT ON COLUMN md_doc_type.delete_level IS 'ระดับที่ลบได้ [Express: ISRUN.DELETE_LEV]';
COMMENT ON COLUMN md_doc_type.over_limit_level IS 'ระดับอนุมัติเกินวงเงิน [Express: ISRUN.OVRLIN_LEV]';
COMMENT ON COLUMN md_doc_type.auto_print IS 'พิมพ์อัตโนมัติหลังบันทึก [Express: ISRUN.AUTOPRN]';
COMMENT ON COLUMN md_doc_type.form_no IS 'ฟอร์มที่ใช้พิมพ์ 1–9 [Express: ISRUN.WHICHFORM]';
COMMENT ON COLUMN md_doc_type.use_barcode IS 'ป้อนรายการด้วยบาร์โค้ด [Express: ISRUN.USEBARCOD]';
COMMENT ON COLUMN md_doc_type.is_tax_invoice IS 'เป็นใบกำกับภาษี (ต้องเรียงเลขต่อเนื่องตามสาขา/เล่ม)';
COMMENT ON COLUMN md_doc_type.charge_supplier_id IS 'ผู้ให้บริการ (แพลตฟอร์ม) ที่หักค่าบริการก่อนโอน — ใบเสร็จประเภทนี้ (ข้อกำหนดเจ้าของ 31/10/2569)';
COMMENT ON COLUMN md_doc_type.status IS 'สถานะ';
COMMENT ON COLUMN md_doc_type.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_doc_type.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_doc_type.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_doc_type.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_doc_type.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_doc_type.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_doc_type.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_doc_type_company_code ON md_doc_type (company_id, code) WHERE deleted_at IS NULL;

-- md_doc_type_account: บัญชีที่กำหนดไว้ที่ประเภทเอกสาร — ชั้นที่ 1 ของการหาบัญชี  [Express: ISRUN.ACCNUM01–ACCNUM12]
CREATE TABLE md_doc_type_account (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_type_id uuid NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 12),
  role varchar(30),
  account_id uuid NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_doc_type_account IS 'บัญชีที่กำหนดไว้ที่ประเภทเอกสาร — ชั้นที่ 1 ของการหาบัญชี | Express: ISRUN.ACCNUM01–ACCNUM12';
COMMENT ON COLUMN md_doc_type_account.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_doc_type_account.company_id IS 'บริษัท';
COMMENT ON COLUMN md_doc_type_account.doc_type_id IS 'ประเภทเอกสาร';
COMMENT ON COLUMN md_doc_type_account.slot IS 'ช่องที่ 1–12 ตาม Express';
COMMENT ON COLUMN md_doc_type_account.role IS 'บทบาทบัญชีของช่องนี้ (ตาม doc_class)';
COMMENT ON COLUMN md_doc_type_account.account_id IS 'บัญชี';
COMMENT ON COLUMN md_doc_type_account.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_doc_type_account.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_doc_type_account.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_doc_type_account.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_doc_type_account.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_doc_type_account.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_doc_type_account.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_doc_type_account_doc_type_slot ON md_doc_type_account (doc_type_id, slot) WHERE deleted_at IS NULL;

-- md_doc_type_charge: รายการหักโดยแพลตฟอร์มของประเภทเอกสารใบเสร็จ (ค่า GP ค่าการตลาด ค่าโฆษณา ค่าธรรมเนียม) + บัญชีที่ลง — ข้อกำหนดเจ้าของ 31/10/2569
CREATE TABLE md_doc_type_charge (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_type_id uuid NOT NULL,
  line_no smallint NOT NULL,
  name varchar(60) NOT NULL,
  account_id uuid NOT NULL,
  vat_type char(1) DEFAULT '1' NOT NULL CHECK (vat_type IN ('0','1','3')),
  wht_income_type varchar(60),
  wht_rate numeric(9,4) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_doc_type_charge IS 'รายการหักโดยแพลตฟอร์มของประเภทเอกสารใบเสร็จ (ค่า GP ค่าการตลาด ค่าโฆษณา ค่าธรรมเนียม) + บัญชีที่ลง — ข้อกำหนดเจ้าของ 31/10/2569';
COMMENT ON COLUMN md_doc_type_charge.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_doc_type_charge.company_id IS 'บริษัท';
COMMENT ON COLUMN md_doc_type_charge.doc_type_id IS 'ประเภทเอกสาร (หมวด RE)';
COMMENT ON COLUMN md_doc_type_charge.line_no IS 'ลำดับ';
COMMENT ON COLUMN md_doc_type_charge.name IS 'ชื่อรายการหัก เช่น ค่า GP/คอมมิชชั่น ค่าการตลาด ค่าโฆษณา';
COMMENT ON COLUMN md_doc_type_charge.account_id IS 'บัญชีค่าใช้จ่ายที่ลง';
COMMENT ON COLUMN md_doc_type_charge.vat_type IS 'ค่าเริ่มต้น VAT: 0=ไม่มี 1=ภาษีซื้อ 7% 3=ภ.พ.36';
COMMENT ON COLUMN md_doc_type_charge.wht_income_type IS 'ประเภทเงินได้ของภาษีหัก ณ ที่จ่าย';
COMMENT ON COLUMN md_doc_type_charge.wht_rate IS 'อัตราภาษีหัก ณ ที่จ่าย %';
COMMENT ON COLUMN md_doc_type_charge.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_doc_type_charge.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_doc_type_charge.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_doc_type_charge.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_doc_type_charge.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_doc_type_charge.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_doc_type_charge.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_doc_type_charge_doc_type_line_no ON md_doc_type_charge (doc_type_id, line_no) WHERE deleted_at IS NULL;

-- md_payment_method: วิธีรับ/จ่ายเงิน (เงินสด เช็ค โอน หัก ณ ที่จ่าย ส่วนลด ฯลฯ)  [Express: ISRUN DOCTYP='ZR'(รับ)/'ZP'(จ่าย) + เริ่มระบบ 1.4.2/1.5.2]
CREATE TABLE md_payment_method (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  direction char(1) NOT NULL CHECK (direction IN ('R','P')),
  code varchar(10) NOT NULL,
  seq varchar(4),
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  kind varchar(10) DEFAULT 'OTHER' NOT NULL,
  gl_account_id uuid,
  bank_account_id uuid,
  creates_cheque boolean DEFAULT false NOT NULL,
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
COMMENT ON TABLE md_payment_method IS 'วิธีรับ/จ่ายเงิน (เงินสด เช็ค โอน หัก ณ ที่จ่าย ส่วนลด ฯลฯ) | Express: ISRUN DOCTYP=''ZR''(รับ)/''ZP''(จ่าย) + เริ่มระบบ 1.4.2/1.5.2';
COMMENT ON COLUMN md_payment_method.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_payment_method.company_id IS 'บริษัท';
COMMENT ON COLUMN md_payment_method.direction IS 'R=รับ P=จ่าย [Express: ISRUN.DOCTYP]';
COMMENT ON COLUMN md_payment_method.code IS 'รหัส 2 ตัว (นำหน้าเลขที่ในรายการชำระ เช่น QR TR TS) [Express: ISRUN.PREFIX]';
COMMENT ON COLUMN md_payment_method.seq IS 'ลำดับในจอ [Express: ISRUN.DOCCOD]';
COMMENT ON COLUMN md_payment_method.name_th IS 'ชื่อวิธีชำระ [Express: ISRUN.POSDES]';
COMMENT ON COLUMN md_payment_method.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISRUN.POSDES2]';
COMMENT ON COLUMN md_payment_method.kind IS 'CASH CHEQUE TRANSFER CARD WHT DISCOUNT DEPOSIT FX OTHER';
COMMENT ON COLUMN md_payment_method.gl_account_id IS 'บัญชีที่ลง [Express: ISRUN.ACCNUM01]';
COMMENT ON COLUMN md_payment_method.bank_account_id IS 'บัญชีเงินฝากที่เกี่ยวข้อง (โอน/เช็ค)';
COMMENT ON COLUMN md_payment_method.creates_cheque IS 'สร้างรายการในทะเบียนเช็ค/โอน (fin_cheque)';
COMMENT ON COLUMN md_payment_method.status IS 'สถานะ';
COMMENT ON COLUMN md_payment_method.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_payment_method.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_payment_method.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_payment_method.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_payment_method.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_payment_method.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_payment_method.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_payment_method_company_direction_code ON md_payment_method (company_id, direction, code) WHERE deleted_at IS NULL;

-- md_doc_number_block: ช่วงเลขที่เอกสารที่จองให้แต่ละเครื่อง — ออกเลขได้ตอนออฟไลน์โดยไม่ซ้ำ  [Express: ISRUN.DOCNUM (เลขถัดไป)]
CREATE TABLE md_doc_number_block (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_type_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  device_id uuid,
  series varchar(20) NOT NULL,
  format varchar(40) DEFAULT '{prefix}{yy}{mm}-{seq:5}' NOT NULL,
  range_start bigint NOT NULL,
  range_end bigint NOT NULL,
  next_no bigint NOT NULL,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','F','X')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id),
  CHECK (range_start <= next_no AND next_no <= range_end + 1)
);
COMMENT ON TABLE md_doc_number_block IS 'ช่วงเลขที่เอกสารที่จองให้แต่ละเครื่อง — ออกเลขได้ตอนออฟไลน์โดยไม่ซ้ำ | Express: ISRUN.DOCNUM (เลขถัดไป)';
COMMENT ON COLUMN md_doc_number_block.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_doc_number_block.company_id IS 'บริษัท';
COMMENT ON COLUMN md_doc_number_block.doc_type_id IS 'ประเภทเอกสาร';
COMMENT ON COLUMN md_doc_number_block.branch_id IS 'สาขา';
COMMENT ON COLUMN md_doc_number_block.device_id IS 'เครื่องที่ได้รับช่วงเลข (ว่าง = ใช้บนเซิร์ฟเวอร์)';
COMMENT ON COLUMN md_doc_number_block.series IS 'ชุด/เล่ม เช่น 2569 หรือ 2569-POS1';
COMMENT ON COLUMN md_doc_number_block.format IS 'รูปแบบเลขที่';
COMMENT ON COLUMN md_doc_number_block.range_start IS 'เลขเริ่มของช่วง';
COMMENT ON COLUMN md_doc_number_block.range_end IS 'เลขสุดท้ายของช่วง';
COMMENT ON COLUMN md_doc_number_block.next_no IS 'เลขถัดไปที่จะใช้';
COMMENT ON COLUMN md_doc_number_block.status IS 'A=ใช้งาน F=ใช้หมด X=คืน/ยกเลิก';
COMMENT ON COLUMN md_doc_number_block.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_doc_number_block.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_doc_number_block.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_doc_number_block.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_doc_number_block.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_doc_number_block.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_doc_number_block.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_doc_number_block_doc_type_branch_series_range_start ON md_doc_number_block (doc_type_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), series, range_start) WHERE deleted_at IS NULL;

-- doc_header: หัวเอกสารทุกชนิด (ขาย ซื้อ สั่งขาย สั่งซื้อ สินค้า การเงิน เงินสดย่อย)  [Express: ARTRN + APTRN + OESO + POPR + STTRN + ARBIL/APBIL + GLPTT + BKTRN(ส่วนเอกสาร)]
CREATE TABLE doc_header (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  doc_type_id uuid NOT NULL,
  doc_class varchar(4) NOT NULL,
  module varchar(4) NOT NULL,
  express_rectype char(1),
  doc_no varchar(30) NOT NULL,
  is_provisional_no boolean DEFAULT false NOT NULL,
  doc_date date NOT NULL,
  period_id uuid,
  customer_id uuid,
  supplier_id uuid,
  bill_to_customer_id uuid,
  ship_to_id uuid,
  party_tax_id varchar(13),
  party_tax_branch_no varchar(5),
  party_name varchar(200),
  party_address text,
  salesperson_id uuid,
  department_id uuid,
  project_id uuid,
  sales_area_code varchar(10),
  ship_via_code varchar(10),
  warehouse_id uuid,
  to_warehouse_id uuid,
  bank_account_id uuid,
  to_bank_account_id uuid,
  your_ref varchar(60),
  ref_no varchar(30),
  ref_date date,
  credit_days smallint,
  due_date date,
  delivery_date date,
  delivery_date_per_line boolean DEFAULT false NOT NULL,
  price_type char(1) DEFAULT '2' NOT NULL CHECK (price_type IN ('0','1','2')),
  currency varchar(3) DEFAULT 'THB' NOT NULL,
  exchange_rate numeric(9,4) DEFAULT 1 NOT NULL,
  amount numeric(18,2) DEFAULT 0 NOT NULL,
  discount_text varchar(20),
  discount_amount numeric(18,2) DEFAULT 0 NOT NULL,
  amount_after_discount numeric(18,2) DEFAULT 0 NOT NULL,
  deposit_amount numeric(18,2) DEFAULT 0 NOT NULL,
  zero_rate_amount numeric(18,2) DEFAULT 0 NOT NULL,
  exempt_amount numeric(18,2) DEFAULT 0 NOT NULL,
  taxable_amount numeric(18,2) DEFAULT 0 NOT NULL,
  vat_rate numeric(9,4),
  vat_amount numeric(18,2) DEFAULT 0 NOT NULL,
  net_amount numeric(18,2) DEFAULT 0 NOT NULL,
  wht_amount numeric(18,2) DEFAULT 0 NOT NULL,
  wht_cert_no varchar(30),
  wht_cert_date date,
  cash_amount numeric(18,2) DEFAULT 0 NOT NULL,
  cheque_amount numeric(18,2) DEFAULT 0 NOT NULL,
  interest_amount numeric(18,2) DEFAULT 0 NOT NULL,
  cash_discount_amount numeric(18,2) DEFAULT 0 NOT NULL,
  fx_amount numeric(18,2) DEFAULT 0 NOT NULL,
  settled_amount numeric(18,2) DEFAULT 0 NOT NULL,
  outstanding_amount numeric(18,2) DEFAULT 0 NOT NULL,
  commission_amount numeric(18,2) DEFAULT 0 NOT NULL,
  vat_basis char(1),
  vat_date date,
  vat_period_id uuid,
  vat_late boolean DEFAULT false NOT NULL,
  doc_status char(1) DEFAULT 'N' NOT NULL CHECK (doc_status IN ('D','N','M','C')),
  status_code varchar(10),
  is_settled boolean DEFAULT false NOT NULL,
  settled_date date,
  appointment_date date,
  payment_date date,
  is_opening boolean DEFAULT false NOT NULL,
  opening_offset_account_id uuid,
  payment_terms varchar(60),
  receipt_substitute boolean DEFAULT false NOT NULL,
  payer_employee_id uuid,
  remark text,
  etax_purpose_code varchar(10),
  gl_posted char(1) DEFAULT 'N' NOT NULL,
  journal_id uuid,
  approved_by uuid,
  approved_at timestamptz,
  auth_user_id uuid,
  print_count smallint DEFAULT 0 NOT NULL,
  last_printed_by uuid,
  last_printed_at timestamptz,
  cancel_reason varchar(200),
  device_id uuid,
  source_system varchar(30),
  source_ref varchar(100),
  source_version integer,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_header IS 'หัวเอกสารทุกชนิด (ขาย ซื้อ สั่งขาย สั่งซื้อ สินค้า การเงิน เงินสดย่อย) | Express: ARTRN + APTRN + OESO + POPR + STTRN + ARBIL/APBIL + GLPTT + BKTRN(ส่วนเอกสาร) | รวมเอกสารทุกระบบไว้ตารางเดียวตามแนว ARTRN/APTRN ของ Express — ทำให้การออกเลข การซิงก์ การลงบัญชี และ audit ใช้กลไกเดียวกัน';
COMMENT ON COLUMN doc_header.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_header.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_header.branch_id IS 'สาขาที่ออกเอกสาร';
COMMENT ON COLUMN doc_header.doc_type_id IS 'ประเภทเอกสาร (prefix) [Express: ISRUN]';
COMMENT ON COLUMN doc_header.doc_class IS 'ชนิดเอกสาร = หมวดเอกสารของ Express (ISRUN.DOCTYP): ขาย QT SO AI IV HS DR CN(ลดหนี้) OI BS(วางบิล) RE RD(คืนเงินมัดจำ — Buddy เพิ่ม) | ซื้อ PO AE RR HP CP DN(ลดหนี้) OE BR PS | สินค้า OU RL JU CA | ธนาคาร BD BW BT BU BV BQ QP | เงินสดย่อย DP VR [Express: ARTRN/APTRN.RECTYP, OESO.SORECTYP, STTRN.POSOPR]';
COMMENT ON COLUMN doc_header.module IS 'AR AP SO PO IC BK PC';
COMMENT ON COLUMN doc_header.express_rectype IS 'RECTYP เดิมของ Express (เก็บไว้ตรวจย้อน) [Express: RECTYP]';
COMMENT ON COLUMN doc_header.doc_no IS 'เลขที่เอกสาร [Express: DOCNUM / SONUM / PONUM / BILNUM]';
COMMENT ON COLUMN doc_header.is_provisional_no IS 'เลขชั่วคราว (ออฟไลน์ ยังไม่ได้เลขจริง) — ใช้เฉพาะเอกสารที่ไม่ใช่ใบกำกับภาษี';
COMMENT ON COLUMN doc_header.doc_date IS 'วันที่เอกสาร [Express: DOCDAT / SODAT / PODAT / BILDAT]';
COMMENT ON COLUMN doc_header.period_id IS 'งวดบัญชีของเอกสาร';
COMMENT ON COLUMN doc_header.customer_id IS 'ลูกค้า [Express: ARTRN.CUSCOD / OESO.CUSCOD / ARBIL.CUSCOD]';
COMMENT ON COLUMN doc_header.supplier_id IS 'ผู้จำหน่าย [Express: APTRN.SUPCOD / POPR.SUPCOD / APBIL.SUPCOD]';
COMMENT ON COLUMN doc_header.bill_to_customer_id IS 'Bill to (ชื่อบนใบกำกับ)';
COMMENT ON COLUMN doc_header.ship_to_id IS 'สถานที่ส่งของ [Express: SHIPTO]';
COMMENT ON COLUMN doc_header.party_tax_id IS 'เลขผู้เสียภาษีของคู่ค้า (snapshot ตอนออกเอกสาร)';
COMMENT ON COLUMN doc_header.party_tax_branch_no IS 'สาขาของคู่ค้า (snapshot)';
COMMENT ON COLUMN doc_header.party_name IS 'ชื่อคู่ค้า (snapshot ตอนออกใบกำกับ)';
COMMENT ON COLUMN doc_header.party_address IS 'ที่อยู่คู่ค้า (snapshot)';
COMMENT ON COLUMN doc_header.salesperson_id IS 'พนักงานขาย [Express: SLMCOD]';
COMMENT ON COLUMN doc_header.department_id IS 'แผนก [Express: DEPCOD]';
COMMENT ON COLUMN doc_header.project_id IS 'โครงการ';
COMMENT ON COLUMN doc_header.sales_area_code IS 'เขตการขาย [Express: AREACOD]';
COMMENT ON COLUMN doc_header.ship_via_code IS 'ขนส่งโดย [Express: DLVBY]';
COMMENT ON COLUMN doc_header.warehouse_id IS 'คลัง (เอกสารสินค้า) [Express: STTRN.LOCCOD]';
COMMENT ON COLUMN doc_header.to_warehouse_id IS 'คลังปลายทาง (โอนย้าย) [Express: STTRN.PEOPLE]';
COMMENT ON COLUMN doc_header.bank_account_id IS 'บัญชีเงินฝาก (เอกสารธนาคาร/นำฝาก) [Express: BKTRN.BNKACC]';
COMMENT ON COLUMN doc_header.to_bank_account_id IS 'โอนเข้าบัญชี (โอนเงินระหว่างบัญชี BT)';
COMMENT ON COLUMN doc_header.your_ref IS 'อ้างอิง/เลขที่ PO ของลูกค้า [Express: YOUREF]';
COMMENT ON COLUMN doc_header.ref_no IS 'เลขที่ใบกำกับ/บิลของผู้จำหน่าย [Express: APTRN.REFNUM / STTRN.REFNUM]';
COMMENT ON COLUMN doc_header.ref_date IS 'วันที่อ้างอิง [Express: STTRN.REFDAT]';
COMMENT ON COLUMN doc_header.credit_days IS 'เครดิต (วัน) [Express: PAYTRM]';
COMMENT ON COLUMN doc_header.due_date IS 'วันครบกำหนด [Express: DUEDAT]';
COMMENT ON COLUMN doc_header.delivery_date IS 'วันส่งของ/รับของ (SO/PO) [Express: OESO.DLVDAT / POPR.RCVDAT]';
COMMENT ON COLUMN doc_header.delivery_date_per_line IS 'กำหนดวันส่ง/รับรายบรรทัด [Express: DLVDAT_IT / RCVDAT_IT]';
COMMENT ON COLUMN doc_header.price_type IS '0=ยกเว้น/ไม่มี VAT 1=ราคารวม VAT 2=ราคาแยก VAT [Express: FLGVAT]';
COMMENT ON COLUMN doc_header.currency IS 'สกุลเงิน';
COMMENT ON COLUMN doc_header.exchange_rate IS 'อัตราแลกเปลี่ยน';
COMMENT ON COLUMN doc_header.amount IS 'รวมเงินก่อนหักส่วนลด [Express: AMOUNT]';
COMMENT ON COLUMN doc_header.discount_text IS 'สูตรส่วนลดท้ายบิล เช่น 5%+100 [Express: DISC]';
COMMENT ON COLUMN doc_header.discount_amount IS 'ส่วนลดท้ายบิล [Express: DISCAMT]';
COMMENT ON COLUMN doc_header.amount_after_discount IS 'หลังหักส่วนลด [Express: AFTDISC]';
COMMENT ON COLUMN doc_header.deposit_amount IS 'หักเงินมัดจำ (บิล IV/HS/RR/HP · ใบเสร็จ RE = มัดจำที่หักแทนเงินรับ · RD = ยอดคืนเงินมัดจำ) [Express: ADVAMT]';
COMMENT ON COLUMN doc_header.zero_rate_amount IS 'มูลค่าอัตรา 0% [Express: AMTRAT0]';
COMMENT ON COLUMN doc_header.exempt_amount IS 'มูลค่าที่ได้รับยกเว้น VAT (รายการรหัส VAT 0 — ภ.พ.30 ข้อ 3)';
COMMENT ON COLUMN doc_header.taxable_amount IS 'มูลค่าก่อน VAT [Express: TOTAL / NETVAL]';
COMMENT ON COLUMN doc_header.vat_rate IS 'อัตรา VAT [Express: VATRAT]';
COMMENT ON COLUMN doc_header.vat_amount IS 'ภาษีมูลค่าเพิ่ม [Express: VATAMT]';
COMMENT ON COLUMN doc_header.net_amount IS 'ยอดสุทธิ (รวม VAT) [Express: NETAMT]';
COMMENT ON COLUMN doc_header.wht_amount IS 'ภาษีหัก ณ ที่จ่าย [Express: TAX]';
COMMENT ON COLUMN doc_header.wht_cert_no IS 'เลขที่หนังสือรับรอง 50 ทวิ ที่ผู้จ่ายเงินออกให้เรา (ภาษีถูกหัก — ทะเบียนรายงาน 6.8)';
COMMENT ON COLUMN doc_header.wht_cert_date IS 'วันที่ในหนังสือรับรอง 50 ทวิ ที่ได้รับ';
COMMENT ON COLUMN doc_header.cash_amount IS 'รับ/จ่ายเป็นเงินสด [Express: CSHRCV / CSHPAY]';
COMMENT ON COLUMN doc_header.cheque_amount IS 'รับ/จ่ายเป็นเช็ค/อื่น [Express: CHQRCV / CHQPAY]';
COMMENT ON COLUMN doc_header.interest_amount IS 'ดอกเบี้ยรับ/จ่าย [Express: INTRCV / INTPAY]';
COMMENT ON COLUMN doc_header.cash_discount_amount IS 'ส่วนลดเงินสด';
COMMENT ON COLUMN doc_header.fx_amount IS 'กำไร(+)/ขาดทุน(−) จากอัตราแลกเปลี่ยน ในใบเสร็จ/ใบสำคัญจ่าย (บทที่ 26 — Express ใช้ช่องภาษีหัก ณ ที่จ่ายแทน)';
COMMENT ON COLUMN doc_header.settled_amount IS 'ยอดที่ชำระ/ตัดแล้ว [Express: RCVAMT / PAYAMT]';
COMMENT ON COLUMN doc_header.outstanding_amount IS 'ยอดคงค้าง [Express: REMAMT]';
COMMENT ON COLUMN doc_header.commission_amount IS 'ค่าคอมมิชชั่น [Express: COMAMT]';
COMMENT ON COLUMN doc_header.vat_basis IS 'เกณฑ์ภาษี 1=สิทธิ 2=เงินสด 3=ทั้งสอง [Express: SRV_VATTYP]';
COMMENT ON COLUMN doc_header.vat_date IS 'วันที่ใบกำกับภาษี (ยื่นภาษี) [Express: VATDAT]';
COMMENT ON COLUMN doc_header.vat_period_id IS 'งวดภาษีที่ยื่น [Express: VATPRD]';
COMMENT ON COLUMN doc_header.vat_late IS 'ยื่นเพิ่มเติม (ใบกำกับมาช้า) [Express: VATLATE]';
COMMENT ON COLUMN doc_header.doc_status IS 'D=ร่าง(ออฟไลน์) N=ปกติ M=ใช้ครบ/ปิดแล้ว C=ยกเลิก [Express: DOCSTAT]';
COMMENT ON COLUMN doc_header.status_code IS 'สถานะตามตารางข้อมูล: ใบเสนอราคา ตาราง 44 · ใบเบิก/จ่ายเงินสดย่อย ตาราง 53 [Express: QTSTAT / PCSTAT]';
COMMENT ON COLUMN doc_header.is_settled IS 'ตัดชำระ/ส่งของครบแล้ว [Express: CMPLAPP]';
COMMENT ON COLUMN doc_header.settled_date IS 'วันที่ครบ [Express: CMPLDAT]';
COMMENT ON COLUMN doc_header.appointment_date IS 'วันนัดชำระ (ใบวางบิล) [Express: ARBIL/APBIL.APPDAT]';
COMMENT ON COLUMN doc_header.payment_date IS 'วันที่รับ/จ่ายเงินจริง (ใบเสร็จ RE / ใบสำคัญจ่าย PS) — ไม่จำเป็นต้องตรงวันที่เอกสาร';
COMMENT ON COLUMN doc_header.is_opening IS 'ลูกหนี้/เจ้าหนี้คงค้างยกมา (คู่มือ S-OB-03/04): ลงวันที่ก่อนเริ่มใช้ ไม่ลงบัญชี ไม่ตัดสต๊อก ไม่เข้าแฟ้มภาษี';
COMMENT ON COLUMN doc_header.opening_offset_account_id IS 'ยอดยกมาที่ลงบัญชี (ระบบอื่นส่งมา เช่น WTS-Living): บัญชีคู่ของลูกหนี้/มัดจำรับยกมา — ว่าง = ไม่ลงบัญชี (ยอดบัญชีอยู่ที่บันทึกยอดยกมา)';
COMMENT ON COLUMN doc_header.payment_terms IS 'เงื่อนไขการชำระ [Express: PAYCOND]';
COMMENT ON COLUMN doc_header.receipt_substitute IS 'ใบรับรองแทนใบเสร็จรับเงิน (บ.ก.111) — บิลไม่มีชื่อผู้ขาย ใช้เจ้าหนี้กลาง: ไม่ใช่ใบกำกับภาษี ไม่มีภาษีซื้อ ไม่หัก ณ ที่จ่าย ยอดทั้งหมดเป็นค่าใช้จ่าย (ใหม่ — เจ้าของ 19/11/2569)';
COMMENT ON COLUMN doc_header.payer_employee_id IS 'ผู้จ่ายเงิน (พนักงานบริษัท) ที่ลงชื่อในใบรับรองแทนใบเสร็จรับเงิน (ใหม่ — เจ้าของ 19/11/2569)';
COMMENT ON COLUMN doc_header.remark IS 'หมายเหตุสั้น [Express: REMARK]';
COMMENT ON COLUMN doc_header.etax_purpose_code IS 'รหัสเหตุผลใบลดหนี้ e-Tax (ETDA CDNG01-05/99 CDNS01-04/99) ของใบคืนเงินมัดจำ (RD) ที่มี VAT — ผู้ใช้เลือก (docs/19 ข้อ 8 · HANDOFF ข้อ 90) · ว่าง = ค่าเริ่มต้น CDNS04 บอกเลิกสัญญาบริการ';
COMMENT ON COLUMN doc_header.gl_posted IS 'N=ยังไม่ลงบัญชี Y=ลงแล้ว P=รอเซิร์ฟเวอร์ลง [Express: POSTGL]';
COMMENT ON COLUMN doc_header.journal_id IS 'ใบสำคัญที่เกิดจากเอกสารนี้';
COMMENT ON COLUMN doc_header.approved_by IS 'ผู้อนุมัติ [Express: APPROVE]';
COMMENT ON COLUMN doc_header.approved_at IS 'เวลาอนุมัติ';
COMMENT ON COLUMN doc_header.auth_user_id IS 'ผู้อนุมัติแทน [Express: AUTHID]';
COMMENT ON COLUMN doc_header.print_count IS 'จำนวนครั้งที่พิมพ์ [Express: PRNCNT]';
COMMENT ON COLUMN doc_header.last_printed_by IS 'ผู้พิมพ์ล่าสุด [Express: USERPRN]';
COMMENT ON COLUMN doc_header.last_printed_at IS 'วันเวลาพิมพ์ล่าสุด [Express: PRNDAT+PRNTIM]';
COMMENT ON COLUMN doc_header.cancel_reason IS 'เหตุผลยกเลิก';
COMMENT ON COLUMN doc_header.device_id IS 'เครื่องที่สร้างเอกสาร (ออฟไลน์)';
COMMENT ON COLUMN doc_header.source_system IS 'ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy';
COMMENT ON COLUMN doc_header.source_ref IS 'เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ)';
COMMENT ON COLUMN doc_header.source_version IS 'รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ';
COMMENT ON COLUMN doc_header.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_header.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_header.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_header.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_header.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_header.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_header.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_header_company_doc_type_doc_no ON doc_header (company_id, doc_type_id, doc_no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_doc_header_company_source_system_source_ref ON doc_header (company_id, source_system, source_ref) WHERE deleted_at IS NULL;
CREATE INDEX ix_doc_header_company_doc_class_doc_date ON doc_header (company_id, doc_class, doc_date);
CREATE INDEX ix_doc_header_company_customer_doc_date ON doc_header (company_id, customer_id, doc_date);
CREATE INDEX ix_doc_header_company_supplier_doc_date ON doc_header (company_id, supplier_id, doc_date);
CREATE INDEX ix_doc_header_company_doc_no ON doc_header (company_id, doc_no);

-- doc_line: บรรทัดรายการของเอกสาร (สินค้า บริการ ค่าใช้จ่าย บัญชี)  [Express: STCRD + OESOIT + POPRIT + GLPTTIT + BKTRNIT]
CREATE TABLE doc_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid NOT NULL,
  line_no smallint NOT NULL,
  line_kind char(1) DEFAULT 'I' NOT NULL CHECK (line_kind IN ('I','G','T','K')),
  item_id uuid,
  account_id uuid,
  description varchar(200),
  warehouse_id uuid,
  department_id uuid,
  project_id uuid,
  project_phase varchar(10),
  cost_code varchar(10),
  qty numeric(18,4) DEFAULT 0 NOT NULL,
  unit_id uuid,
  factor numeric(18,4) DEFAULT 1 NOT NULL,
  base_qty numeric(18,4) DEFAULT 0 NOT NULL,
  unit_price numeric(18,4) DEFAULT 0 NOT NULL,
  discount_text varchar(20),
  discount_amount numeric(18,2) DEFAULT 0 NOT NULL,
  line_amount numeric(18,2) DEFAULT 0 NOT NULL,
  net_amount numeric(18,2) DEFAULT 0 NOT NULL,
  vat_code char(1),
  is_free boolean DEFAULT false NOT NULL,
  line_note text,
  line_note_print boolean DEFAULT false NOT NULL,
  return_to_stock boolean,
  stock_effect smallint DEFAULT 0 NOT NULL CHECK (stock_effect IN (-1,0,1)),
  movement_code char(1),
  cost_unit numeric(18,4),
  cost_amount numeric(18,2),
  sales_value numeric(18,2),
  source_line_id uuid,
  party_customer_id uuid,
  party_supplier_id uuid,
  salesperson_id uuid,
  ordered_qty numeric(18,4),
  remaining_qty numeric(18,4),
  cancelled_qty numeric(18,4),
  cancel_reason_code varchar(10),
  cancel_date date,
  delivery_date date,
  gl_debit_account_id uuid,
  gl_credit_account_id uuid,
  packing varchar(30),
  reimburse_flag char(1),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_line IS 'บรรทัดรายการของเอกสาร (สินค้า บริการ ค่าใช้จ่าย บัญชี) | Express: STCRD + OESOIT + POPRIT + GLPTTIT + BKTRNIT | ฟิลด์ต้นทุนรายล็อตใน STCRD (MLOTNUM MREMBAL LOTBAL …) ย้ายไป inv_cost_layer / inv_stock_ledger';
COMMENT ON COLUMN doc_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_line.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_line.header_id IS 'หัวเอกสาร [Express: DOCNUM]';
COMMENT ON COLUMN doc_line.line_no IS 'ลำดับบรรทัด [Express: SEQNUM]';
COMMENT ON COLUMN doc_line.line_kind IS 'I=สินค้า/บริการ G=บรรทัดบัญชี (ระบุบัญชีตรง) T=ข้อความ K=ส่วนประกอบสินค้าชุดที่ตัด/รับสต๊อก (อ้างบรรทัดชุดด้วย source_line_id)';
COMMENT ON COLUMN doc_line.item_id IS 'สินค้า/บริการ/รหัสค่าใช้จ่าย [Express: STCRD.STKCOD]';
COMMENT ON COLUMN doc_line.account_id IS 'บัญชี (บรรทัดบัญชี เช่น เงินสดย่อย ค่าใช้จ่ายอื่น) [Express: GLPTTIT.ACCNUM]';
COMMENT ON COLUMN doc_line.description IS 'รายละเอียด (แก้ชื่อสินค้าได้) [Express: STCRD.STKDES]';
COMMENT ON COLUMN doc_line.warehouse_id IS 'คลัง [Express: STCRD.LOCCOD]';
COMMENT ON COLUMN doc_line.department_id IS 'แผนก [Express: STCRD.DEPCOD]';
COMMENT ON COLUMN doc_line.project_id IS 'โครงการ [Express: STCRD.JOBCOD]';
COMMENT ON COLUMN doc_line.project_phase IS 'ขั้นตอนโครงการ [Express: STCRD.PHASE]';
COMMENT ON COLUMN doc_line.cost_code IS 'รหัสต้นทุน [Express: STCRD.COSCOD]';
COMMENT ON COLUMN doc_line.qty IS 'จำนวน (หน่วยที่ป้อน) [Express: TRNQTY / ORDQTY]';
COMMENT ON COLUMN doc_line.unit_id IS 'หน่วย [Express: TQUCOD]';
COMMENT ON COLUMN doc_line.factor IS 'ตัวคูณเป็นหน่วยหลัก [Express: TFACTOR]';
COMMENT ON COLUMN doc_line.base_qty IS 'จำนวนเป็นหน่วยหลัก = qty × factor [Express: XTRNQTY]';
COMMENT ON COLUMN doc_line.unit_price IS 'ราคาต่อหน่วย [Express: UNITPR]';
COMMENT ON COLUMN doc_line.discount_text IS 'สูตรส่วนลดรายบรรทัด [Express: DISC]';
COMMENT ON COLUMN doc_line.discount_amount IS 'ส่วนลดรายบรรทัด [Express: DISCAMT]';
COMMENT ON COLUMN doc_line.line_amount IS 'จำนวนเงิน (ตามประเภทราคาของเอกสาร) [Express: TRNVAL]';
COMMENT ON COLUMN doc_line.net_amount IS 'มูลค่าสุทธิก่อน VAT (หลังเฉลี่ยส่วนลดท้ายบิล) [Express: NETVAL]';
COMMENT ON COLUMN doc_line.vat_code IS 'ประเภท VAT รายบรรทัด (0=ยกเว้น 1=มี VAT 2=อัตรา 0%) [Express: VATCOD]';
COMMENT ON COLUMN doc_line.is_free IS 'ของแถม [Express: FREE]';
COMMENT ON COLUMN doc_line.line_note IS 'หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569) [Express: ARTRNRM (บรรทัด)]';
COMMENT ON COLUMN doc_line.line_note_print IS 'พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร';
COMMENT ON COLUMN doc_line.return_to_stock IS 'รับคืน/ส่งคืนแล้วเข้าสต๊อก (ใบลดหนี้) [Express: RETSTK]';
COMMENT ON COLUMN doc_line.stock_effect IS 'ผลต่อสต๊อก +1 รับเข้า −1 จ่ายออก 0 ไม่กระทบ';
COMMENT ON COLUMN doc_line.movement_code IS 'รหัสการเคลื่อนไหวเดิม (POSOPR: 0 ซื้อ 1 รับ/ปรับเพิ่ม 2 รับคืน 3 โอนออก 4 โอนเข้า 5 ปรับต้นทุน 6 เบิกใช้ 7 ส่งคืน 8 ปรับปรุง 9 ขาย : ตรวจนับ = เพิ่มหนี้ > คชจ.อื่น) [Express: STCRD.POSOPR]';
COMMENT ON COLUMN doc_line.cost_unit IS 'ต้นทุนต่อหน่วยหลัก (คำนวณตอน post) [Express: XUNITPR]';
COMMENT ON COLUMN doc_line.cost_amount IS 'มูลค่าต้นทุน (คำนวณตอน post) [Express: XTRNVAL]';
COMMENT ON COLUMN doc_line.sales_value IS 'มูลค่าขายสุทธิ (สำหรับรายงานกำไรขั้นต้น) [Express: XSALVAL]';
COMMENT ON COLUMN doc_line.source_line_id IS 'บรรทัดต้นทาง (บรรทัด SO/PO/IV ที่อ้างถึง) [Express: STCRD.RDOCNUM]';
COMMENT ON COLUMN doc_line.party_customer_id IS 'ลูกค้าของบรรทัด (denormalized จากหัว — ใช้ค้นสต๊อกการ์ดตามคู่ค้า) [Express: STCRD.PEOPLE]';
COMMENT ON COLUMN doc_line.party_supplier_id IS 'ผู้จำหน่ายของบรรทัด [Express: STCRD.PEOPLE]';
COMMENT ON COLUMN doc_line.salesperson_id IS 'พนักงานขาย [Express: STCRD.SLMCOD]';
COMMENT ON COLUMN doc_line.ordered_qty IS 'จำนวนสั่ง (SO/PO) [Express: OESOIT/POPRIT.ORDQTY]';
COMMENT ON COLUMN doc_line.remaining_qty IS 'ค้างส่ง/ค้างรับ [Express: REMQTY]';
COMMENT ON COLUMN doc_line.cancelled_qty IS 'จำนวนยกเลิก [Express: CANCELQTY]';
COMMENT ON COLUMN doc_line.cancel_reason_code IS 'เหตุผลยกเลิก lookup 42/43 [Express: CANCELTYP]';
COMMENT ON COLUMN doc_line.cancel_date IS 'วันที่ยกเลิก [Express: CANCELDAT]';
COMMENT ON COLUMN doc_line.delivery_date IS 'วันส่ง/รับของรายบรรทัด [Express: DLVDAT / RCVDAT]';
COMMENT ON COLUMN doc_line.gl_debit_account_id IS 'บัญชีเดบิตที่ระบุเอง (ทับกฎ) [Express: STCRD.ACCNUMDR]';
COMMENT ON COLUMN doc_line.gl_credit_account_id IS 'บัญชีเครดิตที่ระบุเอง (ทับกฎ) [Express: STCRD.ACCNUMCR]';
COMMENT ON COLUMN doc_line.packing IS 'บรรจุ [Express: PACKING]';
COMMENT ON COLUMN doc_line.reimburse_flag IS 'สถานะเบิกชดเชย (เงินสดย่อย) [Express: STCRD.REIMBURSE]';
COMMENT ON COLUMN doc_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_line_header_line_no ON doc_line (header_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX ix_doc_line_item_warehouse ON doc_line (item_id, warehouse_id);
CREATE INDEX ix_doc_line_source_line ON doc_line (source_line_id);

-- doc_note: หมายเหตุเพิ่มเติมของเอกสาร/บรรทัด (สูงสุด 10 บรรทัด)  [Express: ARTRNRM]
CREATE TABLE doc_note (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid NOT NULL,
  line_id uuid,
  seq smallint NOT NULL,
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
COMMENT ON TABLE doc_note IS 'หมายเหตุเพิ่มเติมของเอกสาร/บรรทัด (สูงสุด 10 บรรทัด) | Express: ARTRNRM | SEQNUM ''@1'' = หมายเหตุระดับเอกสาร '' 1'' = หมายเหตุของบรรทัดที่ 1';
COMMENT ON COLUMN doc_note.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_note.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_note.header_id IS 'เอกสาร [Express: ARTRNRM.DOCNUM]';
COMMENT ON COLUMN doc_note.line_id IS 'บรรทัด (ว่าง = ระดับเอกสาร) [Express: ARTRNRM.SEQNUM]';
COMMENT ON COLUMN doc_note.seq IS 'ลำดับหมายเหตุ';
COMMENT ON COLUMN doc_note.text IS 'ข้อความ [Express: ARTRNRM.REMARK]';
COMMENT ON COLUMN doc_note.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_note.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_note.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_note.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_note.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_note.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_note.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_note_header_line_seq ON doc_note (header_id, COALESCE(line_id, '00000000-0000-0000-0000-000000000000'::uuid), seq) WHERE deleted_at IS NULL;

-- md_note: หมายเหตุเพิ่มเติมของแฟ้มหลัก (สินค้า ลูกค้า ผู้จำหน่าย) สูงสุด 10 บรรทัด  [Express: ARTRNRM (DOCNUM = รหัสสินค้า/ผู้จำหน่าย)]
CREATE TABLE md_note (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  entity_type varchar(10) NOT NULL CHECK (entity_type IN ('ITEM','CUSTOMER','SUPPLIER')),
  entity_id uuid NOT NULL,
  seq smallint NOT NULL,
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
COMMENT ON TABLE md_note IS 'หมายเหตุเพิ่มเติมของแฟ้มหลัก (สินค้า ลูกค้า ผู้จำหน่าย) สูงสุด 10 บรรทัด | Express: ARTRNRM (DOCNUM = รหัสสินค้า/ผู้จำหน่าย) | พบจากข้อมูลจริง: ARTRNRM ไม่ได้เก็บแค่หมายเหตุเอกสาร แต่เก็บหมายเหตุของสินค้า/ผู้จำหน่ายด้วย โดยใช้รหัสแทนเลขที่เอกสาร';
COMMENT ON COLUMN md_note.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_note.company_id IS 'บริษัท';
COMMENT ON COLUMN md_note.entity_type IS 'ITEM CUSTOMER SUPPLIER';
COMMENT ON COLUMN md_note.entity_id IS 'id ของสินค้า/ลูกค้า/ผู้จำหน่าย';
COMMENT ON COLUMN md_note.seq IS 'ลำดับ';
COMMENT ON COLUMN md_note.text IS 'ข้อความ [Express: ARTRNRM.REMARK]';
COMMENT ON COLUMN md_note.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_note.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_note.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_note.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_note.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_note.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_note.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_note_entity_type_entity_seq ON md_note (entity_type, entity_id, seq) WHERE deleted_at IS NULL;

-- doc_link: ความสัมพันธ์ระหว่างเอกสาร (อ้างถึง/แปลง/หักมัดจำ/ลดหนี้)  [Express: ARTRN.SONUM/ADVNUM, APTRN.PONUM/ADVNUM]
CREATE TABLE doc_link (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  from_header_id uuid NOT NULL,
  to_header_id uuid NOT NULL,
  link_type varchar(10) NOT NULL,
  amount numeric(18,2),
  vat_amount numeric(18,2),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_link IS 'ความสัมพันธ์ระหว่างเอกสาร (อ้างถึง/แปลง/หักมัดจำ/ลดหนี้) | Express: ARTRN.SONUM/ADVNUM, APTRN.PONUM/ADVNUM';
COMMENT ON COLUMN doc_link.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_link.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_link.from_header_id IS 'เอกสารต้นทาง (เช่น SO, PO, AI, AE, IV เดิม)';
COMMENT ON COLUMN doc_link.to_header_id IS 'เอกสารปลายทาง (IV, RR, SR …)';
COMMENT ON COLUMN doc_link.link_type IS 'FULFIL (SO→IV, PO→RR) CONVERT (QT→SO) DEPOSIT (AI→IV/HS/RE/RD, AE→RR) ADJUST (IV→DR/SR, RR→CP/GR)';
COMMENT ON COLUMN doc_link.amount IS 'จำนวนเงินที่หัก/อ้างถึง (เช่น ยอดหักมัดจำ)';
COMMENT ON COLUMN doc_link.vat_amount IS 'ภาษีขายที่ลดของยอดนี้ (ใบคืนเงินมัดจำ RD ที่คืนมัดจำมี VAT = ใบลดหนี้ · 0 = มัดจำไม่มี VAT · ว่าง = ลิงก์ชนิดอื่น)';
COMMENT ON COLUMN doc_link.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_link.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_link.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_link.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_link.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_link.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_link.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_link_from_header_to_header_link_type ON doc_link (from_header_id, to_header_id, link_type) WHERE deleted_at IS NULL;

-- doc_bill_item: รายการใบกำกับในใบวางบิล / ใบรับวางบิล  [Express: ARTRN.BILNUM / APTRN.BILNUM (+ARBILIT/APBILIT)]
CREATE TABLE doc_bill_item (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bill_header_id uuid NOT NULL,
  invoice_header_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL,
  vat_amount numeric(18,2),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_bill_item IS 'รายการใบกำกับในใบวางบิล / ใบรับวางบิล | Express: ARTRN.BILNUM / APTRN.BILNUM (+ARBILIT/APBILIT)';
COMMENT ON COLUMN doc_bill_item.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_bill_item.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_bill_item.bill_header_id IS 'ใบวางบิล BI / ใบรับวางบิล BR';
COMMENT ON COLUMN doc_bill_item.invoice_header_id IS 'ใบกำกับ/ใบเพิ่มหนี้/ลดหนี้ ที่วางบิล';
COMMENT ON COLUMN doc_bill_item.amount IS 'ยอดที่วางบิล';
COMMENT ON COLUMN doc_bill_item.vat_amount IS 'ภาษี [Express: ARBILIT.VATAMT]';
COMMENT ON COLUMN doc_bill_item.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_bill_item.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_bill_item.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_bill_item.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_bill_item.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_bill_item.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_bill_item.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_bill_item_bill_header_invoice_header ON doc_bill_item (bill_header_id, invoice_header_id) WHERE deleted_at IS NULL;

-- doc_settlement: การตัดชำระหนี้ (ใบเสร็จ RE / ใบสำคัญจ่าย PS ตัดใบกำกับใด เท่าใด)  [Express: ARRCPIT / APRCPIT]
CREATE TABLE doc_settlement (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  payment_header_id uuid,
  payment_journal_id uuid,
  invoice_header_id uuid NOT NULL,
  express_rectype char(1),
  amount numeric(18,2) NOT NULL,
  vat_amount numeric(18,2) DEFAULT 0 NOT NULL,
  line_note text,
  line_note_print boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id),
  CHECK ((payment_header_id IS NULL) <> (payment_journal_id IS NULL))
);
COMMENT ON TABLE doc_settlement IS 'การตัดชำระหนี้ (ใบเสร็จ RE / ใบสำคัญจ่าย PS ตัดใบกำกับใด เท่าใด) | Express: ARRCPIT / APRCPIT | ต้องมี payment_header_id หรือ payment_journal_id อย่างใดอย่างหนึ่ง (CHECK)';
COMMENT ON COLUMN doc_settlement.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_settlement.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_settlement.payment_header_id IS 'ใบรับชำระ/จ่ายชำระ [Express: RCPNUM]';
COMMENT ON COLUMN doc_settlement.payment_journal_id IS 'หรือ ใบสำคัญ JV ที่ใช้ตัดหนี้ (พบในข้อมูลจริง) [Express: RCPNUM = GLJNL.VOUCHER]';
COMMENT ON COLUMN doc_settlement.invoice_header_id IS 'เอกสารที่ถูกตัด (IV DR SR AI / RR CP GR AE) [Express: DOCNUM]';
COMMENT ON COLUMN doc_settlement.express_rectype IS 'RECTYP ของเอกสารที่ถูกตัด [Express: RECTYP]';
COMMENT ON COLUMN doc_settlement.amount IS 'ยอดที่ตัดชำระ [Express: RCVAMT / PAYAMT]';
COMMENT ON COLUMN doc_settlement.vat_amount IS 'ภาษีที่ถึงกำหนด (เกณฑ์เงินสด) [Express: VATAMT]';
COMMENT ON COLUMN doc_settlement.line_note IS 'หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569)';
COMMENT ON COLUMN doc_settlement.line_note_print IS 'พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร';
COMMENT ON COLUMN doc_settlement.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_settlement.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_settlement.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_settlement.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_settlement.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_settlement.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_settlement.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_settlement_payment_header_payment_journal_invoice_hea ON doc_settlement (COALESCE(payment_header_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(payment_journal_id, '00000000-0000-0000-0000-000000000000'::uuid), invoice_header_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_doc_settlement_invoice_header ON doc_settlement (invoice_header_id);

-- doc_attachment: ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง  [Express: (ใหม่)]
CREATE TABLE doc_attachment (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid,
  journal_id uuid,
  filing_id uuid,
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
  CONSTRAINT doc_attachment_check CHECK (num_nonnulls(header_id, journal_id, filing_id) = 1)
);
COMMENT ON TABLE doc_attachment IS 'ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง | Express: (ใหม่) | ต้องมี header_id journal_id หรือ filing_id อย่างใดอย่างหนึ่ง (CHECK) · ลบไฟล์ = ตั้ง deleted_at + ล้างข้อมูลไฟล์';
COMMENT ON COLUMN doc_attachment.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_attachment.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_attachment.header_id IS 'เอกสาร (ขาย ซื้อ มัดจำ รับ/จ่ายชำระ ธนาคาร ฯลฯ)';
COMMENT ON COLUMN doc_attachment.journal_id IS 'หรือ ใบสำคัญลงบัญชี';
COMMENT ON COLUMN doc_attachment.filing_id IS 'หรือ การยื่นแบบภาษี (แบบที่ยื่น ใบเสร็จกรมสรรพากร)';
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
CREATE INDEX ix_doc_attachment_filing ON doc_attachment (filing_id);

-- doc_payment: วิธีรับ/จ่ายเงินของเอกสาร (เงินสด เช็ค โอน หัก ณ ที่จ่าย …)  [Express: ARRCPCQ / APRCPCQ]
CREATE TABLE doc_payment (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid NOT NULL,
  line_no smallint NOT NULL,
  payment_method_id uuid NOT NULL,
  reference_no varchar(30),
  amount numeric(18,2) NOT NULL,
  cheque_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_payment IS 'วิธีรับ/จ่ายเงินของเอกสาร (เงินสด เช็ค โอน หัก ณ ที่จ่าย …) | Express: ARRCPCQ / APRCPCQ';
COMMENT ON COLUMN doc_payment.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_payment.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_payment.header_id IS 'เอกสาร (RE PS AI AE HS HP OI OE DP) [Express: RCPNUM]';
COMMENT ON COLUMN doc_payment.line_no IS 'ลำดับ';
COMMENT ON COLUMN doc_payment.payment_method_id IS 'วิธีชำระ (2 ตัวแรกของ CHQNUM) [Express: CHQNUM[1:2]]';
COMMENT ON COLUMN doc_payment.reference_no IS 'เลขที่อ้างอิง (เลขเช็ค/เลขโอน) [Express: CHQNUM[3:]]';
COMMENT ON COLUMN doc_payment.amount IS 'จำนวนเงิน (บวก=รับ/จ่ายจริง ลบ=ส่วนหัก) [Express: RCVAMT / PAYAMT]';
COMMENT ON COLUMN doc_payment.cheque_id IS 'รายการในทะเบียนเช็ค/โอน [Express: BKTRN.CHQNUM]';
COMMENT ON COLUMN doc_payment.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_payment.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_payment.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_payment.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_payment.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_payment.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_payment.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_payment_header_line_no ON doc_payment (header_id, line_no) WHERE deleted_at IS NULL;

-- doc_abbr_invoice: ใบกำกับภาษีอย่างย่อจากเครื่อง POS ที่รวมอยู่ในขายสด (HS) รายวัน — รายงานภาษีขาย 1 บรรทัดต่อเครื่องต่อวัน (docs/17 B0.4)  [Express: (ใหม่)]
CREATE TABLE doc_abbr_invoice (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid NOT NULL,
  line_no smallint NOT NULL,
  pos_device_code varchar(20) NOT NULL,
  inv_from varchar(20) NOT NULL,
  inv_to varchar(20) NOT NULL,
  inv_count integer NOT NULL,
  base_amount numeric(18,2) DEFAULT 0 NOT NULL,
  vat_amount numeric(18,2) DEFAULT 0 NOT NULL,
  exempt_amount numeric(18,2) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_abbr_invoice IS 'ใบกำกับภาษีอย่างย่อจากเครื่อง POS ที่รวมอยู่ในขายสด (HS) รายวัน — รายงานภาษีขาย 1 บรรทัดต่อเครื่องต่อวัน (docs/17 B0.4) | Express: (ใหม่)';
COMMENT ON COLUMN doc_abbr_invoice.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_abbr_invoice.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_abbr_invoice.header_id IS 'ขายสด HS ที่รวมยอด';
COMMENT ON COLUMN doc_abbr_invoice.line_no IS 'ลำดับ';
COMMENT ON COLUMN doc_abbr_invoice.pos_device_code IS 'รหัสเครื่อง POS (เลขทะเบียนเครื่องตาม ภ.พ.06)';
COMMENT ON COLUMN doc_abbr_invoice.inv_from IS 'ใบกำกับภาษีอย่างย่อ เลขที่เริ่ม';
COMMENT ON COLUMN doc_abbr_invoice.inv_to IS 'ใบกำกับภาษีอย่างย่อ เลขที่สุดท้าย';
COMMENT ON COLUMN doc_abbr_invoice.inv_count IS 'จำนวนใบ';
COMMENT ON COLUMN doc_abbr_invoice.base_amount IS 'มูลค่าก่อน VAT (ไม่รวม VAT)';
COMMENT ON COLUMN doc_abbr_invoice.vat_amount IS 'ภาษีมูลค่าเพิ่ม';
COMMENT ON COLUMN doc_abbr_invoice.exempt_amount IS 'มูลค่าที่ได้รับยกเว้น VAT';
COMMENT ON COLUMN doc_abbr_invoice.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_abbr_invoice.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_abbr_invoice.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_abbr_invoice.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_abbr_invoice.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_abbr_invoice.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_abbr_invoice.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_abbr_invoice_header_line_no ON doc_abbr_invoice (header_id, line_no) WHERE deleted_at IS NULL;

-- doc_charge: รายการหักจากยอดรับชำระ: ค่า GP/คอมมิชชั่น ค่าธรรมเนียม ค่าโฆษณาที่แพลตฟอร์มออนไลน์หักก่อนโอน (Grab LINE MAN Agoda Booking.com Airbnb — ข้อกำหนดเจ้าของ 31/10/2569)
CREATE TABLE doc_charge (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  header_id uuid NOT NULL,
  line_no smallint NOT NULL,
  supplier_id uuid NOT NULL,
  item_id uuid,
  account_id uuid,
  description varchar(200),
  amount numeric(18,2) NOT NULL,
  vat_type char(1) DEFAULT '1' NOT NULL CHECK (vat_type IN ('0','1','3')),
  vat_amount numeric(18,2) DEFAULT 0 NOT NULL,
  tax_invoice_no varchar(30),
  tax_invoice_date date,
  wht_form varchar(4),
  wht_income_type varchar(60),
  wht_rate numeric(9,4) DEFAULT 0 NOT NULL,
  wht_amount numeric(18,2) DEFAULT 0 NOT NULL,
  wht_condition char(1) DEFAULT '1' NOT NULL CHECK (wht_condition IN ('1','3')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE doc_charge IS 'รายการหักจากยอดรับชำระ: ค่า GP/คอมมิชชั่น ค่าธรรมเนียม ค่าโฆษณาที่แพลตฟอร์มออนไลน์หักก่อนโอน (Grab LINE MAN Agoda Booking.com Airbnb — ข้อกำหนดเจ้าของ 31/10/2569)';
COMMENT ON COLUMN doc_charge.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN doc_charge.company_id IS 'บริษัท';
COMMENT ON COLUMN doc_charge.header_id IS 'ใบเสร็จรับเงิน (RE) ที่ถูกหัก';
COMMENT ON COLUMN doc_charge.line_no IS 'ลำดับ';
COMMENT ON COLUMN doc_charge.supplier_id IS 'ผู้ให้บริการ (แพลตฟอร์ม) — ผู้ขายในภาษีซื้อ / ผู้ถูกหักในภาษีหัก ณ ที่จ่าย';
COMMENT ON COLUMN doc_charge.item_id IS 'รหัสค่าใช้จ่าย (บัญชีค่าใช้จ่ายตามกลุ่มบัญชีของรหัส) — ว่างเมื่อใช้รายการหักที่ตั้งไว้ที่ประเภทเอกสาร';
COMMENT ON COLUMN doc_charge.account_id IS 'บัญชีค่าใช้จ่ายจากรายการหักที่ตั้งไว้ที่ประเภทเอกสาร (มาก่อนรหัสค่าใช้จ่าย)';
COMMENT ON COLUMN doc_charge.description IS 'รายละเอียด';
COMMENT ON COLUMN doc_charge.amount IS 'ค่าบริการก่อนภาษีมูลค่าเพิ่ม (VAT 0 = ยอดที่ถูกหักทั้งหมด)';
COMMENT ON COLUMN doc_charge.vat_type IS '0=ไม่มี VAT/ขอคืนไม่ได้ 1=ภาษีซื้อ 7% (ใบกำกับภาษีในประเทศ) 3=ภ.พ.36 (ผู้ให้บริการต่างประเทศ นำส่งภาษีแทน)';
COMMENT ON COLUMN doc_charge.vat_amount IS 'ภาษีมูลค่าเพิ่ม';
COMMENT ON COLUMN doc_charge.tax_invoice_no IS 'เลขที่ใบกำกับภาษี/ใบแจ้งหนี้ของผู้ให้บริการ';
COMMENT ON COLUMN doc_charge.tax_invoice_date IS 'วันที่ใบกำกับภาษี';
COMMENT ON COLUMN doc_charge.wht_form IS 'แบบภาษีหัก ณ ที่จ่ายที่เราหัก S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 (ว่าง = ไม่หัก)';
COMMENT ON COLUMN doc_charge.wht_income_type IS 'ประเภทเงินได้ (ค่าบริการ ค่านายหน้า ค่าโฆษณา)';
COMMENT ON COLUMN doc_charge.wht_rate IS 'อัตราภาษีหัก ณ ที่จ่าย %';
COMMENT ON COLUMN doc_charge.wht_amount IS 'ภาษีหัก ณ ที่จ่าย';
COMMENT ON COLUMN doc_charge.wht_condition IS '1=หัก ณ ที่จ่าย (แพลตฟอร์มหักเต็มแล้ว → เรียกคืน) 3=ออกภาษีให้ครั้งเดียว (เป็นค่าใช้จ่าย)';
COMMENT ON COLUMN doc_charge.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN doc_charge.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN doc_charge.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN doc_charge.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN doc_charge.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN doc_charge.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN doc_charge.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_doc_charge_header_line_no ON doc_charge (header_id, line_no) WHERE deleted_at IS NULL;

-- fin_cheque: ทะเบียนเช็ครับ/เช็คจ่าย และรายการโอนผ่านธนาคาร  [Express: BKTRN]
CREATE TABLE fin_cheque (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  direction char(1) NOT NULL CHECK (direction IN ('R','P')),
  instrument varchar(10) NOT NULL,
  cheque_no varchar(30) NOT NULL,
  cheque_date date NOT NULL,
  bank_id uuid,
  bank_branch varchar(60),
  bank_account_id uuid,
  customer_id uuid,
  supplier_id uuid,
  payee_name varchar(120),
  department_id uuid,
  received_date date,
  deposit_date date,
  pass_date date,
  amount numeric(18,2) NOT NULL,
  charge numeric(18,2) DEFAULT 0 NOT NULL,
  net_amount numeric(18,2) NOT NULL,
  remaining_amount numeric(18,2) DEFAULT 0 NOT NULL,
  written_off_amount numeric(18,2) DEFAULT 0 NOT NULL,
  writeoff_journal_id uuid,
  status varchar(4) NOT NULL,
  is_settled boolean DEFAULT false NOT NULL,
  source_header_id uuid,
  source_journal_id uuid,
  deposit_header_id uuid,
  pass_journal_id uuid,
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
COMMENT ON TABLE fin_cheque IS 'ทะเบียนเช็ครับ/เช็คจ่าย และรายการโอนผ่านธนาคาร | Express: BKTRN';
COMMENT ON COLUMN fin_cheque.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_cheque.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_cheque.branch_id IS 'สาขา';
COMMENT ON COLUMN fin_cheque.direction IS 'R=รับ P=จ่าย [Express: BKTRN.BKTRNTYP]';
COMMENT ON COLUMN fin_cheque.instrument IS 'CHEQUE TRANSFER CARD [Express: BKTRN.BKTRNTYP (QR/QP=เช็ค bR/bP=โอน)]';
COMMENT ON COLUMN fin_cheque.cheque_no IS 'เลขที่เช็ค/อ้างอิง [Express: BKTRN.CHQNUM]';
COMMENT ON COLUMN fin_cheque.cheque_date IS 'วันที่หน้าเช็ค [Express: BKTRN.CHQDAT]';
COMMENT ON COLUMN fin_cheque.bank_id IS 'ธนาคารของเช็ค (เช็ครับ) [Express: BKTRN.BNKCOD]';
COMMENT ON COLUMN fin_cheque.bank_branch IS 'สาขาธนาคาร [Express: BKTRN.BRANCH]';
COMMENT ON COLUMN fin_cheque.bank_account_id IS 'บัญชีเงินฝากของกิจการ (นำฝาก/สั่งจ่าย) [Express: BKTRN.BNKACC]';
COMMENT ON COLUMN fin_cheque.customer_id IS 'ลูกค้าผู้สั่งจ่าย [Express: BKTRN.CUSCOD]';
COMMENT ON COLUMN fin_cheque.supplier_id IS 'ผู้รับเงิน [Express: BKTRN.CUSCOD]';
COMMENT ON COLUMN fin_cheque.payee_name IS 'ชื่อบนเช็ค [Express: BKTRN.NAME]';
COMMENT ON COLUMN fin_cheque.department_id IS 'แผนก [Express: BKTRN.DEPCOD]';
COMMENT ON COLUMN fin_cheque.received_date IS 'วันที่รับเช็ค [Express: BKTRN.GETDAT]';
COMMENT ON COLUMN fin_cheque.deposit_date IS 'วันที่นำฝาก [Express: BKTRN.PAYINDAT]';
COMMENT ON COLUMN fin_cheque.pass_date IS 'วันที่เช็คผ่าน [Express: BKTRN.TRNDAT]';
COMMENT ON COLUMN fin_cheque.amount IS 'จำนวนเงินหน้าเช็ค [Express: BKTRN.AMOUNT]';
COMMENT ON COLUMN fin_cheque.charge IS 'ค่าธรรมเนียม [Express: BKTRN.CHARGE]';
COMMENT ON COLUMN fin_cheque.net_amount IS 'ยอดสุทธิเข้าบัญชี [Express: BKTRN.NETAMT]';
COMMENT ON COLUMN fin_cheque.remaining_amount IS 'ยอดเช็คที่ยังไม่ได้ใช้ตัดหนี้ [Express: BKTRN.REMAMT]';
COMMENT ON COLUMN fin_cheque.written_off_amount IS 'ยอดคงเหลือในเช็คที่ตัดเป็นรายได้อื่น (S-BK-12) [Express: BKTRN.REMCUT]';
COMMENT ON COLUMN fin_cheque.writeoff_journal_id IS 'ใบสำคัญตัดยอดคงเหลือเป็นรายได้';
COMMENT ON COLUMN fin_cheque.status IS 'สถานะเช็ค (ISTAB 02): 00 ในมือ 01 รอเรียกเก็บ 02 คืนยื่นใหม่ 05 คืน 10 ผ่าน 19 ผ่าน(โอน) … [Express: BKTRN.CHQSTAT]';
COMMENT ON COLUMN fin_cheque.is_settled IS 'ใช้ตัดหนี้ครบแล้ว [Express: BKTRN.CMPLAPP]';
COMMENT ON COLUMN fin_cheque.source_header_id IS 'เอกสารที่รับ/จ่ายเช็คนี้ [Express: BKTRN.VOUCHER]';
COMMENT ON COLUMN fin_cheque.source_journal_id IS 'ใบสำคัญที่ป้อนเช็คนี้ (บันทึกจากสมุดรายวัน S-GL-04)';
COMMENT ON COLUMN fin_cheque.deposit_header_id IS 'ใบนำฝากเช็ค BQ/SQ [Express: BKTRNIT.DEPNUM]';
COMMENT ON COLUMN fin_cheque.pass_journal_id IS 'ใบสำคัญผ่านเช็ค';
COMMENT ON COLUMN fin_cheque.remark IS 'หมายเหตุ [Express: BKTRN.REMARK]';
COMMENT ON COLUMN fin_cheque.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_cheque.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_cheque.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_cheque.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_cheque.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_cheque.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_cheque.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fin_cheque_company_direction_cheque_no_bank_account ON fin_cheque (company_id, direction, cheque_no, COALESCE(bank_account_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE deleted_at IS NULL;
CREATE INDEX ix_fin_cheque_company_status_cheque_date ON fin_cheque (company_id, status, cheque_date);

-- fin_cheque_event: ประวัติสถานะเช็ค (นำฝาก ผ่าน คืน ยื่นใหม่ ขายลด)  [Express: (Express เก็บเฉพาะสถานะล่าสุด)]
CREATE TABLE fin_cheque_event (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  cheque_id uuid NOT NULL,
  event_date date NOT NULL,
  from_status varchar(4),
  to_status varchar(4) NOT NULL,
  reason varchar(200),
  header_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_cheque_event IS 'ประวัติสถานะเช็ค (นำฝาก ผ่าน คืน ยื่นใหม่ ขายลด) | Express: (Express เก็บเฉพาะสถานะล่าสุด)';
COMMENT ON COLUMN fin_cheque_event.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_cheque_event.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_cheque_event.cheque_id IS 'เช็ค';
COMMENT ON COLUMN fin_cheque_event.event_date IS 'วันที่';
COMMENT ON COLUMN fin_cheque_event.from_status IS 'สถานะเดิม';
COMMENT ON COLUMN fin_cheque_event.to_status IS 'สถานะใหม่';
COMMENT ON COLUMN fin_cheque_event.reason IS 'เหตุผล (เช่น เช็คคืนเพราะเงินไม่พอ)';
COMMENT ON COLUMN fin_cheque_event.header_id IS 'เอกสารที่ทำให้เปลี่ยนสถานะ';
COMMENT ON COLUMN fin_cheque_event.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_cheque_event.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_cheque_event.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_cheque_event.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_cheque_event.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_cheque_event.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_cheque_event.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- fin_bank_ledger: สมุดบัญชีเงินฝาก (ทุกการเคลื่อนไหว ใช้กระทบยอดธนาคาร)  [Express: (คำนวณจาก BKTRN/เอกสาร)]
CREATE TABLE fin_bank_ledger (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  txn_date date NOT NULL,
  amount numeric(18,2) NOT NULL,
  header_id uuid,
  cheque_id uuid,
  description varchar(200),
  statement_ref varchar(30),
  reconciled_at date,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_bank_ledger IS 'สมุดบัญชีเงินฝาก (ทุกการเคลื่อนไหว ใช้กระทบยอดธนาคาร) | Express: (คำนวณจาก BKTRN/เอกสาร)';
COMMENT ON COLUMN fin_bank_ledger.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_ledger.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_ledger.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_ledger.txn_date IS 'วันที่';
COMMENT ON COLUMN fin_bank_ledger.amount IS 'จำนวนเงิน (+ฝาก −ถอน)';
COMMENT ON COLUMN fin_bank_ledger.header_id IS 'เอกสารต้นทาง';
COMMENT ON COLUMN fin_bank_ledger.cheque_id IS 'เช็ค/โอน';
COMMENT ON COLUMN fin_bank_ledger.description IS 'คำอธิบาย';
COMMENT ON COLUMN fin_bank_ledger.statement_ref IS 'อ้างอิง Bank statement (กระทบยอด)';
COMMENT ON COLUMN fin_bank_ledger.reconciled_at IS 'วันที่กระทบยอดแล้ว';
COMMENT ON COLUMN fin_bank_ledger.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_ledger.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_ledger.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_ledger.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_ledger.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_ledger.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_ledger.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_fin_bank_ledger_bank_account_txn_date ON fin_bank_ledger (bank_account_id, txn_date);

-- inv_stock_ledger: บัญชีคุมสินค้า (สต๊อกการ์ด) — หนึ่งแถวต่อการเคลื่อนไหวที่ post แล้ว  [Express: STCRD (ส่วนที่ POSOPR ≠ ว่าง)]
CREATE TABLE inv_stock_ledger (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  txn_date date NOT NULL,
  line_id uuid NOT NULL,
  movement_code char(1) NOT NULL,
  qty numeric(18,4) NOT NULL,
  unit_cost numeric(18,4) NOT NULL,
  value numeric(18,2) NOT NULL,
  balance_qty numeric(18,4),
  balance_value numeric(18,2),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE inv_stock_ledger IS 'บัญชีคุมสินค้า (สต๊อกการ์ด) — หนึ่งแถวต่อการเคลื่อนไหวที่ post แล้ว | Express: STCRD (ส่วนที่ POSOPR ≠ ว่าง)';
COMMENT ON COLUMN inv_stock_ledger.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN inv_stock_ledger.company_id IS 'บริษัท';
COMMENT ON COLUMN inv_stock_ledger.item_id IS 'สินค้า [Express: STCRD.STKCOD]';
COMMENT ON COLUMN inv_stock_ledger.warehouse_id IS 'คลัง [Express: STCRD.LOCCOD]';
COMMENT ON COLUMN inv_stock_ledger.txn_date IS 'วันที่ [Express: STCRD.DOCDAT]';
COMMENT ON COLUMN inv_stock_ledger.line_id IS 'บรรทัดเอกสาร [Express: STCRD]';
COMMENT ON COLUMN inv_stock_ledger.movement_code IS 'รหัสการเคลื่อนไหว (POSOPR) [Express: STCRD.POSOPR]';
COMMENT ON COLUMN inv_stock_ledger.qty IS 'จำนวนหน่วยหลัก (+เข้า −ออก) [Express: XTRNQTY]';
COMMENT ON COLUMN inv_stock_ledger.unit_cost IS 'ต้นทุนต่อหน่วย [Express: XUNITPR]';
COMMENT ON COLUMN inv_stock_ledger.value IS 'มูลค่า (+/−) [Express: XTRNVAL]';
COMMENT ON COLUMN inv_stock_ledger.balance_qty IS 'ยอดคงเหลือหลังรายการ (running)';
COMMENT ON COLUMN inv_stock_ledger.balance_value IS 'มูลค่าคงเหลือหลังรายการ';
COMMENT ON COLUMN inv_stock_ledger.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN inv_stock_ledger.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN inv_stock_ledger.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN inv_stock_ledger.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN inv_stock_ledger.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN inv_stock_ledger.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN inv_stock_ledger.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_inv_stock_ledger_item_warehouse_txn_date ON inv_stock_ledger (item_id, warehouse_id, txn_date);

-- inv_cost_layer: ล็อตต้นทุน FIFO (รับเข้าแต่ละครั้ง และยอดคงเหลือของล็อต)  [Express: STCRD.MLOTNUM/MREMBAL/MREMVAL]
CREATE TABLE inv_cost_layer (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  warehouse_id uuid,
  receipt_line_id uuid NOT NULL,
  lot_date date NOT NULL,
  qty_in numeric(18,4) NOT NULL,
  value_in numeric(18,2) NOT NULL,
  qty_remaining numeric(18,4) NOT NULL,
  value_remaining numeric(18,2) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE inv_cost_layer IS 'ล็อตต้นทุน FIFO (รับเข้าแต่ละครั้ง และยอดคงเหลือของล็อต) | Express: STCRD.MLOTNUM/MREMBAL/MREMVAL';
COMMENT ON COLUMN inv_cost_layer.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN inv_cost_layer.company_id IS 'บริษัท';
COMMENT ON COLUMN inv_cost_layer.item_id IS 'สินค้า';
COMMENT ON COLUMN inv_cost_layer.warehouse_id IS 'คลัง (ถ้าคิดต้นทุนแยกคลัง)';
COMMENT ON COLUMN inv_cost_layer.receipt_line_id IS 'บรรทัดที่รับเข้า (เกิดล็อต)';
COMMENT ON COLUMN inv_cost_layer.lot_date IS 'วันที่ล็อต';
COMMENT ON COLUMN inv_cost_layer.qty_in IS 'จำนวนรับ';
COMMENT ON COLUMN inv_cost_layer.value_in IS 'มูลค่ารับ';
COMMENT ON COLUMN inv_cost_layer.qty_remaining IS 'จำนวนคงเหลือในล็อต [Express: MREMBAL]';
COMMENT ON COLUMN inv_cost_layer.value_remaining IS 'มูลค่าคงเหลือในล็อต [Express: MREMVAL]';
COMMENT ON COLUMN inv_cost_layer.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN inv_cost_layer.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN inv_cost_layer.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN inv_cost_layer.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN inv_cost_layer.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN inv_cost_layer.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN inv_cost_layer.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_inv_cost_layer_item_warehouse_lot_date ON inv_cost_layer (item_id, warehouse_id, lot_date);

-- inv_cost_consumption: การตัดล็อต FIFO ของบรรทัดจ่ายออก  [Express: STCRD.MLOTNUM ของบรรทัดจ่ายออก]
CREATE TABLE inv_cost_consumption (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  issue_line_id uuid NOT NULL,
  layer_id uuid NOT NULL,
  qty numeric(18,4) NOT NULL,
  value numeric(18,2) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE inv_cost_consumption IS 'การตัดล็อต FIFO ของบรรทัดจ่ายออก | Express: STCRD.MLOTNUM ของบรรทัดจ่ายออก';
COMMENT ON COLUMN inv_cost_consumption.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN inv_cost_consumption.company_id IS 'บริษัท';
COMMENT ON COLUMN inv_cost_consumption.issue_line_id IS 'บรรทัดจ่ายออก';
COMMENT ON COLUMN inv_cost_consumption.layer_id IS 'ล็อตที่ถูกตัด';
COMMENT ON COLUMN inv_cost_consumption.qty IS 'จำนวนที่ตัด';
COMMENT ON COLUMN inv_cost_consumption.value IS 'มูลค่าที่ตัด';
COMMENT ON COLUMN inv_cost_consumption.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN inv_cost_consumption.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN inv_cost_consumption.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN inv_cost_consumption.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN inv_cost_consumption.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN inv_cost_consumption.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN inv_cost_consumption.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- inv_stock_balance: ยอดคงเหลือปัจจุบันต่อสินค้า×คลัง (สรุปจาก ledger; client ใช้แบบอ่านอย่างเดียว)  [Express: STLOC (+STMAS.TOTBAL)]
CREATE TABLE inv_stock_balance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  qty_on_hand numeric(18,4) DEFAULT 0 NOT NULL,
  value_on_hand numeric(18,2) DEFAULT 0 NOT NULL,
  avg_cost numeric(18,4),
  qty_on_order numeric(18,4) DEFAULT 0 NOT NULL,
  qty_reserved numeric(18,4) DEFAULT 0 NOT NULL,
  qty_offline_pending numeric(18,4) DEFAULT 0 NOT NULL,
  last_purchase_date date,
  last_sale_date date,
  last_move_date date,
  last_count_date date,
  shelf varchar(10),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE inv_stock_balance IS 'ยอดคงเหลือปัจจุบันต่อสินค้า×คลัง (สรุปจาก ledger; client ใช้แบบอ่านอย่างเดียว) | Express: STLOC (+STMAS.TOTBAL) | ยอดรายงวด QTY1–QTY12NY/VAL1–VAL12NY ใน STLOC ไม่เก็บ ใช้ view จาก inv_stock_ledger';
COMMENT ON COLUMN inv_stock_balance.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN inv_stock_balance.company_id IS 'บริษัท';
COMMENT ON COLUMN inv_stock_balance.item_id IS 'สินค้า [Express: STLOC.STKCOD]';
COMMENT ON COLUMN inv_stock_balance.warehouse_id IS 'คลัง [Express: STLOC.LOCCOD]';
COMMENT ON COLUMN inv_stock_balance.qty_on_hand IS 'ยอดคงเหลือ [Express: STLOC.LOCBAL]';
COMMENT ON COLUMN inv_stock_balance.value_on_hand IS 'มูลค่าคงเหลือ [Express: STLOC.LOCVAL]';
COMMENT ON COLUMN inv_stock_balance.avg_cost IS 'ต้นทุนเฉลี่ย/หน่วย [Express: STLOC.UNITPR]';
COMMENT ON COLUMN inv_stock_balance.qty_on_order IS 'ค้างรับจาก PO [Express: STLOC.LOCREO]';
COMMENT ON COLUMN inv_stock_balance.qty_reserved IS 'ค้างส่งตาม SO [Express: STLOC.LOCRES]';
COMMENT ON COLUMN inv_stock_balance.qty_offline_pending IS '(client) ยอดที่ตัด/รับในเครื่องแต่ยังไม่ซิงก์';
COMMENT ON COLUMN inv_stock_balance.last_purchase_date IS 'ซื้อล่าสุด [Express: STLOC.LPURDAT]';
COMMENT ON COLUMN inv_stock_balance.last_sale_date IS 'ขายล่าสุด [Express: STLOC.LSELDAT]';
COMMENT ON COLUMN inv_stock_balance.last_move_date IS 'เคลื่อนไหวล่าสุด [Express: STLOC.LMOVDAT]';
COMMENT ON COLUMN inv_stock_balance.last_count_date IS 'ตรวจนับล่าสุด [Express: STLOC.TAKDAT]';
COMMENT ON COLUMN inv_stock_balance.shelf IS 'ชั้นเก็บ [Express: STLOC.AREA]';
COMMENT ON COLUMN inv_stock_balance.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN inv_stock_balance.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN inv_stock_balance.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN inv_stock_balance.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN inv_stock_balance.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN inv_stock_balance.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN inv_stock_balance.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_inv_stock_balance_company_item_warehouse ON inv_stock_balance (company_id, item_id, warehouse_id) WHERE deleted_at IS NULL;

-- inv_stock_count: ผลการตรวจนับสินค้า  [Express: STTAK]
CREATE TABLE inv_stock_count (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  item_id uuid NOT NULL,
  count_date date NOT NULL,
  shelf varchar(10),
  counted_qty numeric(18,4),
  counted_unit_qty numeric(18,4),
  system_qty numeric(18,4),
  diff_qty numeric(18,4),
  flag char(1) DEFAULT '1' NOT NULL,
  adjust_line_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE inv_stock_count IS 'ผลการตรวจนับสินค้า | Express: STTAK';
COMMENT ON COLUMN inv_stock_count.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN inv_stock_count.company_id IS 'บริษัท';
COMMENT ON COLUMN inv_stock_count.warehouse_id IS 'คลัง [Express: STTAK.LOCCOD]';
COMMENT ON COLUMN inv_stock_count.item_id IS 'สินค้า [Express: STTAK.STKCOD]';
COMMENT ON COLUMN inv_stock_count.count_date IS 'วันที่ตรวจนับ [Express: STTAK.TAKDAT]';
COMMENT ON COLUMN inv_stock_count.shelf IS 'พื้นที่/ชั้นเก็บ [Express: STTAK.AREA]';
COMMENT ON COLUMN inv_stock_count.counted_qty IS 'จำนวนที่นับได้ (หน่วยหลัก) [Express: STTAK.PHYBAL]';
COMMENT ON COLUMN inv_stock_count.counted_unit_qty IS 'จำนวนนับในหน่วยตรวจนับ [Express: STTAK.XQUQTY]';
COMMENT ON COLUMN inv_stock_count.system_qty IS 'ยอดตามระบบ ณ วันนับ';
COMMENT ON COLUMN inv_stock_count.diff_qty IS 'ผลต่าง [Express: STTAK.DIFQTY]';
COMMENT ON COLUMN inv_stock_count.flag IS '1=เตรียมนับ 3=บันทึกผลนับ 6=ปรับปรุงแล้ว [Express: STTAK.TAKFLG]';
COMMENT ON COLUMN inv_stock_count.adjust_line_id IS 'บรรทัดใบปรับปรุง TK ที่สร้าง [Express: STTAK.DOCNUM+SEQNUM]';
COMMENT ON COLUMN inv_stock_count.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN inv_stock_count.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN inv_stock_count.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN inv_stock_count.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN inv_stock_count.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN inv_stock_count.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN inv_stock_count.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_inv_stock_count_company_warehouse_item_count_date ON inv_stock_count (company_id, warehouse_id, item_id, count_date) WHERE deleted_at IS NULL;

-- md_serial: ทะเบียนหมายเลขเครื่อง/Serial และการรับประกัน  [Express: ISSN]
CREATE TABLE md_serial (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  serial_no varchar(40) NOT NULL,
  machine_no varchar(40),
  category_code varchar(10),
  item_id uuid,
  sale_line_id uuid,
  sale_date date,
  warranty_end date,
  customer_id uuid,
  description varchar(200),
  ref_code varchar(30),
  customer_name varchar(200),
  salesperson_id uuid,
  print_count integer DEFAULT 0 NOT NULL,
  last_printed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_serial IS 'ทะเบียนหมายเลขเครื่อง/Serial และการรับประกัน | Express: ISSN';
COMMENT ON COLUMN md_serial.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_serial.company_id IS 'บริษัท';
COMMENT ON COLUMN md_serial.serial_no IS 'หมายเลขเครื่อง [Express: ISSN.SERIAL]';
COMMENT ON COLUMN md_serial.machine_no IS 'Machine No. [Express: ISSN.M_NO]';
COMMENT ON COLUMN md_serial.category_code IS 'หมวดสินค้า [Express: ISSN.STKGRP]';
COMMENT ON COLUMN md_serial.item_id IS 'สินค้า';
COMMENT ON COLUMN md_serial.sale_line_id IS 'บรรทัดขาย [Express: ISSN.IVCNUM]';
COMMENT ON COLUMN md_serial.sale_date IS 'วันที่ขาย [Express: ISSN.SAL_DATE]';
COMMENT ON COLUMN md_serial.warranty_end IS 'สิ้นสุดประกัน [Express: ISSN.EXP_DATE]';
COMMENT ON COLUMN md_serial.customer_id IS 'ลูกค้า [Express: ISSN.CUSCOD]';
COMMENT ON COLUMN md_serial.description IS 'รายละเอียด [Express: ISSN.DESCRIP]';
COMMENT ON COLUMN md_serial.ref_code IS 'รหัสอ้างอิง (สื่อความหมาย เช่น CDROM ASUS 48X) [Express: ISSN.M_INFO]';
COMMENT ON COLUMN md_serial.customer_name IS 'ชื่อลูกค้า (กรณีไม่มีรหัส) [Express: ISSN.CUSNAM]';
COMMENT ON COLUMN md_serial.salesperson_id IS 'ผู้ขาย [Express: ISSN.SLMNAM]';
COMMENT ON COLUMN md_serial.print_count IS 'จำนวนครั้งที่พิมพ์บัตรรับประกัน [Express: ISSN.PRNCNT]';
COMMENT ON COLUMN md_serial.last_printed_at IS 'พิมพ์บัตรรับประกันล่าสุด [Express: ISSN.PRNDAT]';
COMMENT ON COLUMN md_serial.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_serial.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_serial.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_serial.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_serial.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_serial.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_serial.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_serial_company_serial_no ON md_serial (company_id, serial_no) WHERE deleted_at IS NULL;

-- md_serial_service: ประวัติการซ่อม/บริการของ Serial  [Express: ISSNIT]
CREATE TABLE md_serial_service (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  serial_id uuid NOT NULL,
  service_date date NOT NULL,
  service_by varchar(60),
  detail text,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_serial_service IS 'ประวัติการซ่อม/บริการของ Serial | Express: ISSNIT';
COMMENT ON COLUMN md_serial_service.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_serial_service.company_id IS 'บริษัท';
COMMENT ON COLUMN md_serial_service.serial_id IS 'Serial';
COMMENT ON COLUMN md_serial_service.service_date IS 'วันที่ [Express: ISSNIT.DATE]';
COMMENT ON COLUMN md_serial_service.service_by IS 'ผู้ให้บริการ [Express: ISSNIT.SERVANT]';
COMMENT ON COLUMN md_serial_service.detail IS 'รายละเอียด [Express: ISSNIT.SERVDESC]';
COMMENT ON COLUMN md_serial_service.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_serial_service.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_serial_service.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_serial_service.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_serial_service.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_serial_service.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_serial_service.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- gl_journal: ใบสำคัญ / รายการสมุดรายวัน (ทั้งบันทึกเองและที่ระบบอื่นส่งมา)  [Express: GLJNL]
CREATE TABLE gl_journal (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  journal_book_id uuid NOT NULL,
  voucher_no varchar(30) NOT NULL,
  voucher_date date NOT NULL,
  period_id uuid NOT NULL,
  description varchar(200),
  reference varchar(30),
  source_module varchar(4),
  source_header_id uuid,
  status char(1) DEFAULT 'U' NOT NULL CHECK (status IN ('U','P')),
  doc_status char(1) DEFAULT 'N' NOT NULL CHECK (doc_status IN ('N','C')),
  reversal_of_id uuid,
  posted_by uuid,
  posted_at timestamptz,
  total_debit numeric(18,2) DEFAULT 0 NOT NULL,
  total_credit numeric(18,2) DEFAULT 0 NOT NULL,
  print_count smallint DEFAULT 0 NOT NULL,
  approved_by uuid,
  approved_at timestamptz,
  last_printed_by uuid,
  last_printed_at timestamptz,
  source_system varchar(30),
  source_ref varchar(100),
  source_version integer,
  from_express boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_journal IS 'ใบสำคัญ / รายการสมุดรายวัน (ทั้งบันทึกเองและที่ระบบอื่นส่งมา) | Express: GLJNL';
COMMENT ON COLUMN gl_journal.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_journal.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_journal.branch_id IS 'สาขา';
COMMENT ON COLUMN gl_journal.journal_book_id IS 'สมุดรายวัน [Express: GLJNL.JNLTYP]';
COMMENT ON COLUMN gl_journal.voucher_no IS 'เลขที่ใบสำคัญ (เอกสารจากระบบอื่นใช้เลขเดียวกับเอกสาร) [Express: GLJNL.VOUCHER]';
COMMENT ON COLUMN gl_journal.voucher_date IS 'วันที่ [Express: GLJNL.VOUDAT]';
COMMENT ON COLUMN gl_journal.period_id IS 'งวดบัญชี';
COMMENT ON COLUMN gl_journal.description IS 'คำอธิบาย [Express: GLJNL.DESCRP]';
COMMENT ON COLUMN gl_journal.reference IS 'อ้างอิง [Express: GLJNL.REFNUM]';
COMMENT ON COLUMN gl_journal.source_module IS 'ระบบต้นทาง (ว่าง = บันทึกเองใน GL) [Express: GLJNL.SRCJNL]';
COMMENT ON COLUMN gl_journal.source_header_id IS 'เอกสารต้นทาง';
COMMENT ON COLUMN gl_journal.status IS 'U=ยังไม่ผ่านรายการ P=ผ่านรายการแล้ว (Post) [Express: GLJNL.TRNSTAT]';
COMMENT ON COLUMN gl_journal.doc_status IS 'N=ปกติ C=ยกเลิก [Express: GLJNL.DOCSTAT]';
COMMENT ON COLUMN gl_journal.reversal_of_id IS 'กลับรายการของใบสำคัญใด [Express: GLJNL.REVERSE]';
COMMENT ON COLUMN gl_journal.posted_by IS 'ผู้ผ่านรายการ [Express: GLJNL.POSTID]';
COMMENT ON COLUMN gl_journal.posted_at IS 'วันที่ผ่านรายการ [Express: GLJNL.POSDAT]';
COMMENT ON COLUMN gl_journal.total_debit IS 'รวมเดบิต';
COMMENT ON COLUMN gl_journal.total_credit IS 'รวมเครดิต';
COMMENT ON COLUMN gl_journal.print_count IS 'จำนวนครั้งที่พิมพ์ [Express: GLJNL.PRNCNT]';
COMMENT ON COLUMN gl_journal.approved_by IS 'ผู้อนุมัติ [Express: GLJNL.APPROVE]';
COMMENT ON COLUMN gl_journal.approved_at IS 'เวลารับรอง';
COMMENT ON COLUMN gl_journal.last_printed_by IS 'ผู้พิมพ์ล่าสุด [Express: GLJNL.USERPRN]';
COMMENT ON COLUMN gl_journal.last_printed_at IS 'วันเวลาพิมพ์ล่าสุด [Express: GLJNL.PRNDAT]';
COMMENT ON COLUMN gl_journal.source_system IS 'ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy';
COMMENT ON COLUMN gl_journal.source_ref IS 'เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ)';
COMMENT ON COLUMN gl_journal.source_version IS 'รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ';
COMMENT ON COLUMN gl_journal.from_express IS 'ย้ายมาจาก Express (GLJNL) — ไม่นับเป็นการใช้งานของแพ็กเกจ (HANDOFF 193)';
COMMENT ON COLUMN gl_journal.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_journal.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_journal.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_journal.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_journal.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_journal.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_journal.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_journal_company_journal_book_voucher_no ON gl_journal (company_id, journal_book_id, voucher_no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_gl_journal_company_source_system_source_ref ON gl_journal (company_id, source_system, source_ref) WHERE deleted_at IS NULL;
CREATE INDEX ix_gl_journal_company_voucher_date ON gl_journal (company_id, voucher_date);
CREATE INDEX ix_gl_journal_source_header ON gl_journal (source_header_id);

-- gl_journal_line: รายการเดบิต/เครดิตของใบสำคัญ  [Express: GLJNLIT]
CREATE TABLE gl_journal_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  journal_id uuid NOT NULL,
  line_no smallint NOT NULL,
  account_id uuid NOT NULL,
  department_id uuid,
  project_id uuid,
  project_phase varchar(10),
  cost_code varchar(10),
  description varchar(200),
  line_note text,
  line_note_print boolean DEFAULT false NOT NULL,
  bank_cleared_date date,
  debit numeric(18,2) DEFAULT 0 NOT NULL,
  credit numeric(18,2) DEFAULT 0 NOT NULL,
  posting_role varchar(30),
  resolved_from char(1),
  changed_from_account_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id),
  CHECK (debit >= 0 AND credit >= 0 AND (debit = 0 OR credit = 0))
);
COMMENT ON TABLE gl_journal_line IS 'รายการเดบิต/เครดิตของใบสำคัญ | Express: GLJNLIT | CHECK: แต่ละบรรทัดมีได้แค่เดบิตหรือเครดิต; ผลรวมต่อใบสำคัญต้องเท่ากัน (ตรวจด้วย trigger ตอน post)';
COMMENT ON COLUMN gl_journal_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_journal_line.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_journal_line.journal_id IS 'ใบสำคัญ [Express: GLJNLIT.VOUCHER]';
COMMENT ON COLUMN gl_journal_line.line_no IS 'ลำดับ [Express: GLJNLIT.SEQIT]';
COMMENT ON COLUMN gl_journal_line.account_id IS 'บัญชี [Express: GLJNLIT.ACCNUM]';
COMMENT ON COLUMN gl_journal_line.department_id IS 'แผนก [Express: GLJNLIT.DEPCOD]';
COMMENT ON COLUMN gl_journal_line.project_id IS 'โครงการ [Express: GLJNLIT.JOBCOD]';
COMMENT ON COLUMN gl_journal_line.project_phase IS 'ขั้นตอนโครงการ [Express: GLJNLIT.PHASE]';
COMMENT ON COLUMN gl_journal_line.cost_code IS 'รหัสต้นทุน [Express: GLJNLIT.COSCOD]';
COMMENT ON COLUMN gl_journal_line.description IS 'คำอธิบายรายการ [Express: GLJNLIT.DESCRP]';
COMMENT ON COLUMN gl_journal_line.line_note IS 'หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569)';
COMMENT ON COLUMN gl_journal_line.line_note_print IS 'พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร';
COMMENT ON COLUMN gl_journal_line.bank_cleared_date IS 'กระทบยอดธนาคาร: วันที่รายการปรากฏใน Bank statement (เฉพาะบรรทัดบัญชีเงินฝาก)';
COMMENT ON COLUMN gl_journal_line.debit IS 'เดบิต [Express: GLJNLIT.AMOUNT เมื่อ TRNTYP=''0'']';
COMMENT ON COLUMN gl_journal_line.credit IS 'เครดิต [Express: GLJNLIT.AMOUNT เมื่อ TRNTYP=''1'']';
COMMENT ON COLUMN gl_journal_line.posting_role IS 'บทบาทที่กฎใช้หาบัญชี (ตรวจย้อนได้ว่าทำไมลงบัญชีนี้)';
COMMENT ON COLUMN gl_journal_line.resolved_from IS 'หาบัญชีได้จากชั้นใด 1=ประเภทเอกสาร 2=แฟ้มหลัก 3=บัญชีมาตรฐาน S=บัญชีพัก M=ป้อนเอง';
COMMENT ON COLUMN gl_journal_line.changed_from_account_id IS 'บัญชีเดิมก่อนแก้ [Express: GLJNLIT.CHGACCFROM]';
COMMENT ON COLUMN gl_journal_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_journal_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_journal_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_journal_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_journal_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_journal_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_journal_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_journal_line_journal_line_no ON gl_journal_line (journal_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX ix_gl_journal_line_account ON gl_journal_line (account_id);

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

-- gl_balance: ยอดสะสมรายงวดต่อบัญชี×แผนก (สรุปจาก gl_journal_line)  [Express: GLBAL (DEBITn/CREDITn ×36 ช่อง)]
CREATE TABLE gl_balance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  department_id uuid,
  branch_id uuid,
  period_id uuid NOT NULL,
  opening numeric(18,2) DEFAULT 0 NOT NULL,
  debit numeric(18,2) DEFAULT 0 NOT NULL,
  credit numeric(18,2) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_balance IS 'ยอดสะสมรายงวดต่อบัญชี×แผนก (สรุปจาก gl_journal_line) | Express: GLBAL (DEBITn/CREDITn ×36 ช่อง)';
COMMENT ON COLUMN gl_balance.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_balance.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_balance.account_id IS 'บัญชี [Express: GLBAL.ACCNUM]';
COMMENT ON COLUMN gl_balance.department_id IS 'แผนก [Express: GLBAL.DEPCOD]';
COMMENT ON COLUMN gl_balance.branch_id IS 'สาขา (ว่าง = สำนักงานใหญ่ — ข้อกำหนดเจ้าของ 01/11/2569 งบรายสาขารวมยอดยกมา)';
COMMENT ON COLUMN gl_balance.period_id IS 'งวด';
COMMENT ON COLUMN gl_balance.opening IS 'ยอดยกมาต้นงวด (เฉพาะงวดแรกของปี) [Express: GLBAL.BEGLY]';
COMMENT ON COLUMN gl_balance.debit IS 'รวมเดบิตในงวด [Express: GLBAL.DEBITn]';
COMMENT ON COLUMN gl_balance.credit IS 'รวมเครดิตในงวด [Express: GLBAL.CREDITn]';
COMMENT ON COLUMN gl_balance.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_balance.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_balance.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_balance.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_balance.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_balance.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_balance.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_balance_company_account_department_branch_period ON gl_balance (company_id, account_id, COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), period_id) WHERE deleted_at IS NULL;

-- gl_inventory_balance: บัญชีสินค้าคงเหลือ (Periodic) — ยอดคงเหลือปลายงวดที่ผู้ใช้ยืนยัน ใช้ในงบการเงินแทนยอดบัญชี  [Express: GLINV]
CREATE TABLE gl_inventory_balance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  fiscal_year_id uuid NOT NULL,
  account_id uuid NOT NULL,
  department_id uuid,
  period_no smallint NOT NULL,
  amount numeric(18,2) NOT NULL,
  source char(1) DEFAULT 'M' NOT NULL CHECK (source IN ('M','S')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_inventory_balance IS 'บัญชีสินค้าคงเหลือ (Periodic) — ยอดคงเหลือปลายงวดที่ผู้ใช้ยืนยัน ใช้ในงบการเงินแทนยอดบัญชี | Express: GLINV';
COMMENT ON COLUMN gl_inventory_balance.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_inventory_balance.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_inventory_balance.fiscal_year_id IS 'ปีบัญชี';
COMMENT ON COLUMN gl_inventory_balance.account_id IS 'บัญชีสินค้าคงเหลือ [Express: GLINV.ACCNUM]';
COMMENT ON COLUMN gl_inventory_balance.department_id IS 'แผนก [Express: GLINV.DEPCOD]';
COMMENT ON COLUMN gl_inventory_balance.period_no IS 'งวด 1–12 (0 = ยอดยกมาปีปัจจุบัน) [Express: GLINV.BEG/BAL1..12]';
COMMENT ON COLUMN gl_inventory_balance.amount IS 'ยอดคงเหลือปลายงวด [Express: GLINV.BAL1..12]';
COMMENT ON COLUMN gl_inventory_balance.source IS 'M=ป้อนเอง S=คำนวณจากระบบสินค้า (F5)';
COMMENT ON COLUMN gl_inventory_balance.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_inventory_balance.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_inventory_balance.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_inventory_balance.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_inventory_balance.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_inventory_balance.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_inventory_balance.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_gl_inventory_balance_company_fiscal_year_account ON gl_inventory_balance (company_id, fiscal_year_id, account_id);

-- fin_bank_statement: ยอดตามใบแจ้งยอดธนาคาร (Bank statement) สำหรับกระทบยอดเงินฝาก  [Express: (ใหม่)]
CREATE TABLE fin_bank_statement (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  statement_date date NOT NULL,
  closing_balance numeric(18,2) NOT NULL,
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
COMMENT ON TABLE fin_bank_statement IS 'ยอดตามใบแจ้งยอดธนาคาร (Bank statement) สำหรับกระทบยอดเงินฝาก | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_statement.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_statement.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_statement.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_statement.statement_date IS 'วันที่ใบแจ้งยอด';
COMMENT ON COLUMN fin_bank_statement.closing_balance IS 'ยอดคงเหลือตามใบแจ้งยอด';
COMMENT ON COLUMN fin_bank_statement.remark IS 'หมายเหตุ';
COMMENT ON COLUMN fin_bank_statement.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_statement.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_statement.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_statement.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_statement.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_statement.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_statement.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fin_bank_statement_company_bank_account_statement_date ON fin_bank_statement (company_id, COALESCE(bank_account_id, '00000000-0000-0000-0000-000000000000'::uuid), statement_date) WHERE deleted_at IS NULL;

-- fin_bank_template: แบบคอลัมน์ของแฟ้ม Bank statement + ค่าการจับคู่ ต่อบัญชีเงินฝาก (ใช้ซ้ำอัตโนมัติเมื่อหัวตารางตรงกัน)  [Express: (ใหม่)]
CREATE TABLE fin_bank_template (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  mapping jsonb,
  header_signature text,
  match_days smallint DEFAULT 3 NOT NULL,
  auto_accept boolean DEFAULT true NOT NULL,
  match_daily_total boolean DEFAULT true NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_bank_template IS 'แบบคอลัมน์ของแฟ้ม Bank statement + ค่าการจับคู่ ต่อบัญชีเงินฝาก (ใช้ซ้ำอัตโนมัติเมื่อหัวตารางตรงกัน) | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_template.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_template.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_template.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_template.mapping IS 'การจับคู่คอลัมน์ (StatementMapping ใน packages/core bank-statement.ts): แถวหัว แถวแรก วันที่ เวลา รายการ ถอน/ฝาก หรือยอดเดียว+DR/CR คงเหลือ อ้างอิง รูปแบบวันที่ พ.ศ./ค.ศ.';
COMMENT ON COLUMN fin_bank_template.header_signature IS 'หัวตารางของแฟ้มที่ใช้แบบนี้ (แฟ้มครั้งต่อไปหัวตรงกัน = ใช้แบบนี้เลย)';
COMMENT ON COLUMN fin_bank_template.match_days IS 'จับคู่ได้เมื่อวันที่ห่างกันไม่เกินกี่วัน (ค่าเริ่มต้น ±3 วัน)';
COMMENT ON COLUMN fin_bank_template.auto_accept IS 'ยืนยันคู่ที่ยอดตรง 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง ให้อัตโนมัติ (คู่อื่นผู้ใช้ติ๊กยืนยันเอง)';
COMMENT ON COLUMN fin_bank_template.match_daily_total IS 'เทียบยอดรวมรายวัน: บัญชีลงยอดรวมของวัน ธนาคารมีหลายรายการ → รวมรายการธนาคารที่ยังไม่จับคู่ของวันเดียวกัน (เงินเข้าหรือเงินออก) เทียบกับยอดในบัญชี (เสนอให้ติ๊กยืนยัน · เจ้าของ 15/12/2569)';
COMMENT ON COLUMN fin_bank_template.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_template.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_template.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_template.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_template.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_template.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_template.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fin_bank_template_company_bank_account ON fin_bank_template (company_id, COALESCE(bank_account_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE deleted_at IS NULL;

-- fin_bank_statement_import: แฟ้ม Bank statement ที่นำเข้า (ชื่อแฟ้ม ช่วงวันที่ จำนวนแถว ยอดยกมา/คงเหลือ ผู้นำเข้า)  [Express: (ใหม่)]
CREATE TABLE fin_bank_statement_import (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  file_name varchar(200) NOT NULL,
  source varchar(10) DEFAULT 'EXCEL' NOT NULL,
  period_from date NOT NULL,
  period_to date NOT NULL,
  row_count integer DEFAULT 0 NOT NULL,
  imported_count integer DEFAULT 0 NOT NULL,
  duplicate_count integer DEFAULT 0 NOT NULL,
  balance_errors integer DEFAULT 0 NOT NULL,
  opening_balance numeric(18,2),
  closing_balance numeric(18,2),
  mapping jsonb,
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
COMMENT ON TABLE fin_bank_statement_import IS 'แฟ้ม Bank statement ที่นำเข้า (ชื่อแฟ้ม ช่วงวันที่ จำนวนแถว ยอดยกมา/คงเหลือ ผู้นำเข้า) | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_statement_import.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_statement_import.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_statement_import.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_statement_import.file_name IS 'ชื่อแฟ้ม';
COMMENT ON COLUMN fin_bank_statement_import.source IS 'ที่มา: EXCEL (Excel/CSV) · PDF · AI (ระยะถัดไป)';
COMMENT ON COLUMN fin_bank_statement_import.period_from IS 'ช่วงวันที่ของใบแจ้งยอด: ตั้งแต่';
COMMENT ON COLUMN fin_bank_statement_import.period_to IS 'ช่วงวันที่ของใบแจ้งยอด: ถึง';
COMMENT ON COLUMN fin_bank_statement_import.row_count IS 'จำนวนรายการในแฟ้ม';
COMMENT ON COLUMN fin_bank_statement_import.imported_count IS 'จำนวนรายการที่นำเข้า';
COMMENT ON COLUMN fin_bank_statement_import.duplicate_count IS 'จำนวนรายการซ้ำที่ข้าม (นำเข้าแล้วก่อนหน้า)';
COMMENT ON COLUMN fin_bank_statement_import.balance_errors IS 'จำนวนแถวที่ยอดคงเหลือไม่ต่อเนื่อง (ยอดก่อนหน้า + ฝาก − ถอน ≠ คงเหลือ)';
COMMENT ON COLUMN fin_bank_statement_import.opening_balance IS 'ยอดยกมาตามแฟ้ม';
COMMENT ON COLUMN fin_bank_statement_import.closing_balance IS 'ยอดคงเหลือสุดท้ายตามแฟ้ม';
COMMENT ON COLUMN fin_bank_statement_import.mapping IS 'การจับคู่คอลัมน์ที่ใช้ตอนนำเข้า';
COMMENT ON COLUMN fin_bank_statement_import.remark IS 'หมายเหตุ';
COMMENT ON COLUMN fin_bank_statement_import.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_statement_import.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_statement_import.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_statement_import.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_statement_import.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_statement_import.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_statement_import.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_fin_bank_statement_import_company_bank_account_period_to ON fin_bank_statement_import (company_id, bank_account_id, period_to);

-- fin_bank_statement_line: บรรทัดมาตรฐานของ Bank statement (ทุกแหล่งแปลงเป็นแบบนี้) — คำอธิบายเก็บตามธนาคารทุกตัวอักษร  [Express: (ใหม่)]
CREATE TABLE fin_bank_statement_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  import_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  line_no integer NOT NULL,
  file_row integer,
  txn_date date NOT NULL,
  txn_time varchar(10),
  description text DEFAULT '' NOT NULL,
  txn_type varchar(20) DEFAULT 'OTHER' NOT NULL,
  type_source char(1) DEFAULT 'D' NOT NULL CHECK (type_source IN ('R','K','O','M','D')),
  rule_id uuid,
  group_daily boolean DEFAULT false NOT NULL,
  counterparty varchar(200),
  reference varchar(60),
  withdrawal numeric(18,2) DEFAULT 0 NOT NULL,
  deposit numeric(18,2) DEFAULT 0 NOT NULL,
  balance numeric(18,2),
  line_hash varchar(64) NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_bank_statement_line IS 'บรรทัดมาตรฐานของ Bank statement (ทุกแหล่งแปลงเป็นแบบนี้) — คำอธิบายเก็บตามธนาคารทุกตัวอักษร | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_statement_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_statement_line.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_statement_line.import_id IS 'แฟ้มที่นำเข้า';
COMMENT ON COLUMN fin_bank_statement_line.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_statement_line.line_no IS 'ลำดับในแฟ้ม (เรียงตามเวลา)';
COMMENT ON COLUMN fin_bank_statement_line.file_row IS 'แถวในแฟ้มต้นฉบับ';
COMMENT ON COLUMN fin_bank_statement_line.txn_date IS 'วันที่รายการ';
COMMENT ON COLUMN fin_bank_statement_line.txn_time IS 'เวลา (ถ้ามี) hh:mm[:ss]';
COMMENT ON COLUMN fin_bank_statement_line.description IS 'รายการ/รายละเอียดตามธนาคาร (เก็บตามต้นฉบับ)';
COMMENT ON COLUMN fin_bank_statement_line.txn_type IS 'ประเภทมาตรฐาน (BANK_TXN_TYPES): CASH_DEP CASH_WD TRF_SAME TRF_OTHER PROMPTPAY QR FX_IN CHQ_IN CHQ_OUT FEE INTEREST WHT_INT AUTO_DEBIT OWN_TRF OTHER';
COMMENT ON COLUMN fin_bank_statement_line.type_source IS 'ที่มาของประเภท: R = กฎของบริษัท · K = คำทั่วไป · O = เลขบัญชีของบริษัท · M = ผู้ใช้เลือก · D = ไม่รู้ (อื่น ๆ)';
COMMENT ON COLUMN fin_bank_statement_line.rule_id IS 'กฎที่จัดประเภท';
COMMENT ON COLUMN fin_bank_statement_line.group_daily IS 'รวมยอดรายวันก่อนจับคู่ (QR/KShop/แม่มณี/wallet หรือกฎที่ติ๊ก)';
COMMENT ON COLUMN fin_bank_statement_line.counterparty IS 'ผู้โอน/ผู้รับ (ถ้าแฟ้มมี)';
COMMENT ON COLUMN fin_bank_statement_line.reference IS 'เลขที่อ้างอิง/เลขที่เช็ค';
COMMENT ON COLUMN fin_bank_statement_line.withdrawal IS 'ถอน/เงินออก';
COMMENT ON COLUMN fin_bank_statement_line.deposit IS 'ฝาก/เงินเข้า';
COMMENT ON COLUMN fin_bank_statement_line.balance IS 'ยอดคงเหลือตามธนาคาร';
COMMENT ON COLUMN fin_bank_statement_line.line_hash IS 'SHA-256 ของ วันที่|เวลา|รายการ|ถอน|ฝาก|คงเหลือ#ลำดับซ้ำในแฟ้ม — กันนำเข้าซ้ำ';
COMMENT ON COLUMN fin_bank_statement_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_statement_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_statement_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_statement_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_statement_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_statement_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_statement_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fin_bank_statement_line_company_bank_account_line_hash ON fin_bank_statement_line (company_id, COALESCE(bank_account_id, '00000000-0000-0000-0000-000000000000'::uuid), line_hash) WHERE deleted_at IS NULL;
CREATE INDEX ix_fin_bank_statement_line_company_bank_account_txn_date ON fin_bank_statement_line (company_id, bank_account_id, txn_date);

-- fin_bank_rule: กฎจัดประเภทรายการธนาคารของบริษัท (ข้อความ ช่วงยอด เงินเข้า/ออก → ประเภท บัญชีที่เสนอ รวมยอดรายวัน)  [Express: (ใหม่)]
CREATE TABLE fin_bank_rule (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid,
  seq integer DEFAULT 100 NOT NULL,
  contains varchar(200),
  direction char(1) CHECK (direction IN ('D','W')),
  amount_min numeric(18,2),
  amount_max numeric(18,2),
  txn_type varchar(20) NOT NULL,
  gl_account_id uuid,
  group_daily boolean DEFAULT false NOT NULL,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','I')),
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
COMMENT ON TABLE fin_bank_rule IS 'กฎจัดประเภทรายการธนาคารของบริษัท (ข้อความ ช่วงยอด เงินเข้า/ออก → ประเภท บัญชีที่เสนอ รวมยอดรายวัน) | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_rule.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_rule.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_rule.bank_account_id IS 'ใช้กับบัญชีเงินฝากนี้ (ว่าง = ทุกบัญชี)';
COMMENT ON COLUMN fin_bank_rule.seq IS 'ลำดับตรวจ (น้อยก่อน · ตัวแรกที่ตรงชนะ)';
COMMENT ON COLUMN fin_bank_rule.contains IS 'คำอธิบายมีข้อความ (คั่นหลายคำด้วย | = คำใดก็ได้ · ไม่สนช่องว่าง/ตัวพิมพ์)';
COMMENT ON COLUMN fin_bank_rule.direction IS 'D = เงินเข้า · W = เงินออก · ว่าง = ทั้งสองทาง';
COMMENT ON COLUMN fin_bank_rule.amount_min IS 'ยอดตั้งแต่';
COMMENT ON COLUMN fin_bank_rule.amount_max IS 'ยอดไม่เกิน';
COMMENT ON COLUMN fin_bank_rule.txn_type IS 'ประเภทมาตรฐาน';
COMMENT ON COLUMN fin_bank_rule.gl_account_id IS 'บัญชีที่เสนอในใบสำคัญ (ค่าธรรมเนียม ดอกเบี้ย ฯลฯ)';
COMMENT ON COLUMN fin_bank_rule.group_daily IS 'รวมยอดรายวันก่อนจับคู่';
COMMENT ON COLUMN fin_bank_rule.status IS 'A = ใช้ · I = เลิกใช้';
COMMENT ON COLUMN fin_bank_rule.remark IS 'หมายเหตุ';
COMMENT ON COLUMN fin_bank_rule.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_rule.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_rule.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_rule.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_rule.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_rule.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_rule.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_fin_bank_rule_company_seq ON fin_bank_rule (company_id, seq);

-- fin_bank_match: การจับคู่ รายการธนาคาร ↔ บรรทัดบัญชีเงินฝาก (ยกเลิก = ลบแบบ soft · วันกระทบยอดของบรรทัดบัญชีกลับเป็นว่าง)  [Express: (ใหม่)]
CREATE TABLE fin_bank_match (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  kind varchar(10) NOT NULL,
  confidence varchar(10),
  auto boolean DEFAULT false NOT NULL,
  cleared_date date NOT NULL,
  stmt_amount numeric(18,2) NOT NULL,
  book_amount numeric(18,2) NOT NULL,
  difference numeric(18,2) DEFAULT 0 NOT NULL,
  reason varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_bank_match IS 'การจับคู่ รายการธนาคาร ↔ บรรทัดบัญชีเงินฝาก (ยกเลิก = ลบแบบ soft · วันกระทบยอดของบรรทัดบัญชีกลับเป็นว่าง) | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_match.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_match.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_match.bank_account_id IS 'บัญชีเงินฝาก';
COMMENT ON COLUMN fin_bank_match.kind IS 'exact = ยอดตรง 1:1 · cheque = เลขที่เช็ค · group = หลายรายการธนาคาร:1 · split = 1:หลายใบสำคัญ · manual = จับคู่เอง';
COMMENT ON COLUMN fin_bank_match.confidence IS 'high / medium / low (จับคู่เอง = ว่าง)';
COMMENT ON COLUMN fin_bank_match.auto IS 'ระบบยืนยันให้อัตโนมัติ (คู่ 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง)';
COMMENT ON COLUMN fin_bank_match.cleared_date IS 'วันที่กระทบยอด = วันที่รายการธนาคารล่าสุดในคู่ (ตั้งเป็น gl_journal_line.bank_cleared_date)';
COMMENT ON COLUMN fin_bank_match.stmt_amount IS 'ยอดรวมฝั่งธนาคาร (+ เข้า − ออก)';
COMMENT ON COLUMN fin_bank_match.book_amount IS 'ยอดรวมฝั่งบัญชี (เดบิต − เครดิต)';
COMMENT ON COLUMN fin_bank_match.difference IS 'ผลต่าง (ธนาคาร − บัญชี) — ไม่เป็น 0 ได้เฉพาะจับคู่เองพร้อมเหตุผล';
COMMENT ON COLUMN fin_bank_match.reason IS 'เหตุผลเมื่อยอดสองฝั่งไม่เท่ากัน';
COMMENT ON COLUMN fin_bank_match.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_match.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_match.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_match.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_match.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_match.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_match.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_fin_bank_match_company_bank_account_cleared_date ON fin_bank_match (company_id, bank_account_id, cleared_date);

-- fin_bank_match_line: บรรทัดในการจับคู่ (หนึ่งแถว = รายการธนาคารหนึ่งรายการ หรือบรรทัดบัญชีหนึ่งบรรทัด)  [Express: (ใหม่)]
CREATE TABLE fin_bank_match_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  match_id uuid NOT NULL,
  statement_line_id uuid,
  gl_line_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fin_bank_match_line IS 'บรรทัดในการจับคู่ (หนึ่งแถว = รายการธนาคารหนึ่งรายการ หรือบรรทัดบัญชีหนึ่งบรรทัด) | Express: (ใหม่)';
COMMENT ON COLUMN fin_bank_match_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fin_bank_match_line.company_id IS 'บริษัท';
COMMENT ON COLUMN fin_bank_match_line.match_id IS 'การจับคู่';
COMMENT ON COLUMN fin_bank_match_line.statement_line_id IS 'รายการธนาคาร';
COMMENT ON COLUMN fin_bank_match_line.gl_line_id IS 'บรรทัดบัญชีเงินฝากในใบสำคัญ';
COMMENT ON COLUMN fin_bank_match_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fin_bank_match_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fin_bank_match_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fin_bank_match_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fin_bank_match_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fin_bank_match_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fin_bank_match_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fin_bank_match_line_company_statement_line ON fin_bank_match_line (company_id, statement_line_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_fin_bank_match_line_company_gl_line ON fin_bank_match_line (company_id, gl_line_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_fin_bank_match_line_match ON fin_bank_match_line (match_id);

-- gl_budget: งบประมาณรายงวด  [Express: GLBUD]
CREATE TABLE gl_budget (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  department_id uuid,
  period_id uuid NOT NULL,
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
COMMENT ON TABLE gl_budget IS 'งบประมาณรายงวด | Express: GLBUD';
COMMENT ON COLUMN gl_budget.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_budget.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_budget.account_id IS 'บัญชี [Express: GLBUD.ACCNUM]';
COMMENT ON COLUMN gl_budget.department_id IS 'แผนก [Express: GLBUD.DEPCOD]';
COMMENT ON COLUMN gl_budget.period_id IS 'งวด';
COMMENT ON COLUMN gl_budget.amount IS 'งบประมาณ [Express: GLBUD.AMTn]';
COMMENT ON COLUMN gl_budget.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_budget.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_budget.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_budget.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_budget.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_budget.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_budget.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_budget_company_account_department_period ON gl_budget (company_id, account_id, COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid), period_id) WHERE deleted_at IS NULL;

-- gl_prior_year_balance: ยอดปีที่แล้วที่ป้อนเอง (คู่มือบทที่ 15 S-GL-16) — ใช้กับปีที่ไม่มีใบสำคัญในระบบ (เริ่มใช้กลางปี/ย้ายจากโปรแกรมอื่น) สำหรับงบเปรียบเทียบเท่านั้น ไม่ยกไปปีถัดไป  [Express: GLBAL (BEGLY + DEBITn/CREDITn ของปีที่แล้ว)]
CREATE TABLE gl_prior_year_balance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  fiscal_year_id uuid NOT NULL,
  account_id uuid NOT NULL,
  department_id uuid,
  period_no smallint NOT NULL CHECK (period_no BETWEEN 0 AND 12),
  debit numeric(18,2) DEFAULT 0 NOT NULL,
  credit numeric(18,2) DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_prior_year_balance IS 'ยอดปีที่แล้วที่ป้อนเอง (คู่มือบทที่ 15 S-GL-16) — ใช้กับปีที่ไม่มีใบสำคัญในระบบ (เริ่มใช้กลางปี/ย้ายจากโปรแกรมอื่น) สำหรับงบเปรียบเทียบเท่านั้น ไม่ยกไปปีถัดไป | Express: GLBAL (BEGLY + DEBITn/CREDITn ของปีที่แล้ว)';
COMMENT ON COLUMN gl_prior_year_balance.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_prior_year_balance.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_prior_year_balance.fiscal_year_id IS 'ปีบัญชีที่ป้อนยอด';
COMMENT ON COLUMN gl_prior_year_balance.account_id IS 'บัญชี [Express: GLBAL.ACCNUM]';
COMMENT ON COLUMN gl_prior_year_balance.department_id IS 'แผนก [Express: GLBAL.DEPCOD]';
COMMENT ON COLUMN gl_prior_year_balance.period_no IS '0 = ยอดยกมาต้นปี, 1–12 = งวด';
COMMENT ON COLUMN gl_prior_year_balance.debit IS 'เดบิต [Express: GLBAL.DEBITn / BEGLY]';
COMMENT ON COLUMN gl_prior_year_balance.credit IS 'เครดิต [Express: GLBAL.CREDITn / BEGLY]';
COMMENT ON COLUMN gl_prior_year_balance.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_prior_year_balance.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_prior_year_balance.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_prior_year_balance.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_prior_year_balance.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_prior_year_balance.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_prior_year_balance.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- gl_fs_report: แบบงบการเงินที่ผู้ใช้สร้าง  [Express: GLREP]
CREATE TABLE gl_fs_report (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name varchar(120) NOT NULL,
  header_lines jsonb,
  columns jsonb,
  line_set_code varchar(10),
  number_format varchar(20),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_fs_report IS 'แบบงบการเงินที่ผู้ใช้สร้าง | Express: GLREP';
COMMENT ON COLUMN gl_fs_report.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_fs_report.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_fs_report.code IS 'รหัสงบ [Express: GLREP.REPCOD]';
COMMENT ON COLUMN gl_fs_report.name IS 'ชื่องบ [Express: GLREP.REPNAM]';
COMMENT ON COLUMN gl_fs_report.header_lines IS 'หัวรายงาน 4 บรรทัด [Express: GLREP.HEAD_1–4]';
COMMENT ON COLUMN gl_fs_report.columns IS 'นิยามคอลัมน์ ≤18 (หัว สูตร BAL/PTD/BAL LY แผนก %) [Express: GLREP.Cn_HD1/2, FLDn, DEPn, PCENTn, PRINTn]';
COMMENT ON COLUMN gl_fs_report.line_set_code IS 'ชุดบรรทัด [Express: GLREP.LINCOD]';
COMMENT ON COLUMN gl_fs_report.number_format IS 'รูปแบบตัวเลข [Express: GLREP.PICT_1]';
COMMENT ON COLUMN gl_fs_report.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_fs_report.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_fs_report.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_fs_report.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_fs_report.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_fs_report.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_fs_report.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_fs_report_company_code ON gl_fs_report (company_id, code) WHERE deleted_at IS NULL;

-- gl_fs_line: บรรทัดของงบการเงิน  [Express: GLREPIT]
CREATE TABLE gl_fs_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  line_set_code varchar(10) NOT NULL,
  line_no integer NOT NULL,
  data_type varchar(4) NOT NULL,
  source varchar(60),
  sign_filter char(1),
  description_th varchar(120),
  description_en varchar(120),
  print_condition char(1),
  accumulate jsonb,
  department_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE gl_fs_line IS 'บรรทัดของงบการเงิน | Express: GLREPIT';
COMMENT ON COLUMN gl_fs_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN gl_fs_line.company_id IS 'บริษัท';
COMMENT ON COLUMN gl_fs_line.line_set_code IS 'ชุดบรรทัด [Express: GLREPIT.REPCOD]';
COMMENT ON COLUMN gl_fs_line.line_no IS 'เลขบรรทัด [Express: GLREPIT.LINNUM]';
COMMENT ON COLUMN gl_fs_line.data_type IS 'A/C=บัญชี VAR=ตัวแปร ---=เส้น TXT=ข้อความ [Express: GLREPIT.DATTYP]';
COMMENT ON COLUMN gl_fs_line.source IS 'ช่วงบัญชี/ตัวแปร [Express: GLREPIT.SRCDAT]';
COMMENT ON COLUMN gl_fs_line.sign_filter IS '+ เฉพาะยอดบวก − เฉพาะยอดลบ [Express: GLREPIT.FILTER]';
COMMENT ON COLUMN gl_fs_line.description_th IS 'คำอธิบาย [Express: GLREPIT.DESCRP]';
COMMENT ON COLUMN gl_fs_line.description_en IS 'คำอธิบายอังกฤษ [Express: GLREPIT.DESCRP2]';
COMMENT ON COLUMN gl_fs_line.print_condition IS 'Z=ไม่พิมพ์ถ้าศูนย์ N=ไม่พิมพ์ [Express: GLREPIT.PRNCON]';
COMMENT ON COLUMN gl_fs_line.accumulate IS 'สะสมเข้าตัวแปร A–E (+/−/0) [Express: GLREPIT.VAR_A–VAR_E]';
COMMENT ON COLUMN gl_fs_line.department_id IS 'แผนก [Express: GLREPIT.DEPCOD]';
COMMENT ON COLUMN gl_fs_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN gl_fs_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN gl_fs_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN gl_fs_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN gl_fs_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN gl_fs_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN gl_fs_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_gl_fs_line_company_line_set_code_line_no ON gl_fs_line (company_id, line_set_code, line_no) WHERE deleted_at IS NULL;

-- tax_vat_entry: ทะเบียนภาษีซื้อ/ภาษีขาย (รายงานภาษี ภ.พ.30)  [Express: ISVAT]
CREATE TABLE tax_vat_entry (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  vat_kind char(1) NOT NULL CHECK (vat_kind IN ('P','S','R')),
  header_id uuid,
  journal_id uuid,
  branch_id uuid,
  doc_no varchar(30) NOT NULL,
  doc_date date NOT NULL,
  tax_invoice_no varchar(30),
  tax_invoice_date date NOT NULL,
  vat_period_id uuid NOT NULL,
  is_late boolean DEFAULT false NOT NULL,
  department_id uuid,
  description varchar(200),
  party_name varchar(200),
  party_tax_id varchar(13),
  party_tax_branch_no varchar(5),
  base_amount numeric(18,2) DEFAULT 0 NOT NULL,
  vat_amount numeric(18,2) DEFAULT 0 NOT NULL,
  zero_rate_amount numeric(18,2) DEFAULT 0 NOT NULL,
  exempt_amount numeric(18,2) DEFAULT 0 NOT NULL,
  nonclaim_base numeric(18,2) DEFAULT 0 NOT NULL,
  nonclaim_vat numeric(18,2) DEFAULT 0 NOT NULL,
  is_manual boolean DEFAULT false NOT NULL,
  is_modified boolean DEFAULT false NOT NULL,
  doc_status char(1) DEFAULT 'N' NOT NULL CHECK (doc_status IN ('N','C')),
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
COMMENT ON TABLE tax_vat_entry IS 'ทะเบียนภาษีซื้อ/ภาษีขาย (รายงานภาษี ภ.พ.30) | Express: ISVAT';
COMMENT ON COLUMN tax_vat_entry.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN tax_vat_entry.company_id IS 'บริษัท';
COMMENT ON COLUMN tax_vat_entry.vat_kind IS 'P=ภาษีซื้อ S=ภาษีขาย R=ภ.พ.36 (ภาษีที่นำส่งแทนผู้ให้บริการต่างประเทศ — เครดิตเป็นภาษีซื้อเดือนถัดไป) [Express: ISVAT.VATREC]';
COMMENT ON COLUMN tax_vat_entry.header_id IS 'เอกสารต้นทาง [Express: ISVAT.DOCNUM]';
COMMENT ON COLUMN tax_vat_entry.journal_id IS 'ใบสำคัญต้นทาง (บันทึกผ่าน JV/เงินสดย่อย)';
COMMENT ON COLUMN tax_vat_entry.branch_id IS 'สาขาที่ยื่น';
COMMENT ON COLUMN tax_vat_entry.doc_no IS 'เลขที่เอกสารภายใน [Express: ISVAT.DOCNUM]';
COMMENT ON COLUMN tax_vat_entry.doc_date IS 'วันที่เอกสารภายใน [Express: ISVAT.DOCDAT]';
COMMENT ON COLUMN tax_vat_entry.tax_invoice_no IS 'เลขที่ใบกำกับภาษี [Express: ISVAT.REFNUM]';
COMMENT ON COLUMN tax_vat_entry.tax_invoice_date IS 'วันที่ใบกำกับภาษี [Express: ISVAT.VATDAT]';
COMMENT ON COLUMN tax_vat_entry.vat_period_id IS 'งวดภาษีที่ยื่น [Express: ISVAT.VATPRD]';
COMMENT ON COLUMN tax_vat_entry.is_late IS 'ยื่นเพิ่มเติม/ใบกำกับมาช้า [Express: ISVAT.LATE]';
COMMENT ON COLUMN tax_vat_entry.department_id IS 'แผนก [Express: ISVAT.DEPCOD]';
COMMENT ON COLUMN tax_vat_entry.description IS 'คำอธิบาย [Express: ISVAT.DESCRP]';
COMMENT ON COLUMN tax_vat_entry.party_name IS 'ชื่อผู้ขาย/ผู้ซื้อ';
COMMENT ON COLUMN tax_vat_entry.party_tax_id IS 'เลขผู้เสียภาษี';
COMMENT ON COLUMN tax_vat_entry.party_tax_branch_no IS 'สาขา';
COMMENT ON COLUMN tax_vat_entry.base_amount IS 'มูลค่าสินค้า/บริการ [Express: ISVAT.AMT01]';
COMMENT ON COLUMN tax_vat_entry.vat_amount IS 'ภาษี [Express: ISVAT.VAT01]';
COMMENT ON COLUMN tax_vat_entry.zero_rate_amount IS 'มูลค่าอัตรา 0% (ข้อมูลที่ย้ายจาก Express รวมยอดยกเว้น) [Express: ISVAT.AMTRAT0]';
COMMENT ON COLUMN tax_vat_entry.exempt_amount IS 'มูลค่าที่ได้รับยกเว้น VAT (ภ.พ.30 ข้อ 3)';
COMMENT ON COLUMN tax_vat_entry.nonclaim_base IS 'มูลค่าภาษีซื้อที่ขอคืนไม่ได้ [Express: ISVAT.AMT02]';
COMMENT ON COLUMN tax_vat_entry.nonclaim_vat IS 'ภาษีซื้อที่ขอคืนไม่ได้ [Express: ISVAT.VAT02]';
COMMENT ON COLUMN tax_vat_entry.is_manual IS 'บันทึกเองในระบบภาษี [Express: ISVAT.SELF_ADDED]';
COMMENT ON COLUMN tax_vat_entry.is_modified IS 'ถูกแก้ไขในระบบภาษี [Express: ISVAT.HAD_MODIFY]';
COMMENT ON COLUMN tax_vat_entry.doc_status IS 'N=ปกติ C=ยกเลิก [Express: ISVAT.DOCSTAT]';
COMMENT ON COLUMN tax_vat_entry.remark IS 'หมายเหตุ [Express: ISVAT.REMARK]';
COMMENT ON COLUMN tax_vat_entry.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN tax_vat_entry.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN tax_vat_entry.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN tax_vat_entry.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN tax_vat_entry.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN tax_vat_entry.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN tax_vat_entry.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_tax_vat_entry_company_vat_kind_vat_period_tax_invoice_dat ON tax_vat_entry (company_id, vat_kind, vat_period_id, tax_invoice_date);

-- tax_wht_entry: ทะเบียนภาษีหัก ณ ที่จ่าย / หนังสือรับรอง 50 ทวิ  [Express: ISTAX]
CREATE TABLE tax_wht_entry (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  form_type varchar(4) NOT NULL,
  header_id uuid,
  branch_id uuid,
  certificate_no varchar(30),
  certificate_date date NOT NULL,
  tax_period_id uuid NOT NULL,
  is_late boolean DEFAULT false NOT NULL,
  supplier_id uuid,
  customer_id uuid,
  payee_name varchar(200) NOT NULL,
  payee_address text,
  payee_tax_id varchar(13),
  payee_tax_branch_no varchar(5),
  income_type varchar(60),
  paid_amount numeric(18,2) NOT NULL,
  rate numeric(9,4) NOT NULL,
  tax_amount numeric(18,2) NOT NULL,
  condition char(1),
  social_security_amount numeric(18,2),
  provident_fund_amount numeric(18,2),
  department_id uuid,
  print_count smallint DEFAULT 0 NOT NULL,
  doc_status char(1) DEFAULT 'N' NOT NULL CHECK (doc_status IN ('N','C')),
  journal_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE tax_wht_entry IS 'ทะเบียนภาษีหัก ณ ที่จ่าย / หนังสือรับรอง 50 ทวิ | Express: ISTAX';
COMMENT ON COLUMN tax_wht_entry.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN tax_wht_entry.company_id IS 'บริษัท';
COMMENT ON COLUMN tax_wht_entry.form_type IS 'S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 Z03/Z53=ถูกหัก [Express: ISTAX.TAXTYP]';
COMMENT ON COLUMN tax_wht_entry.header_id IS 'เอกสารต้นทาง (PS OE AE …) [Express: ISTAX.REFNUM]';
COMMENT ON COLUMN tax_wht_entry.branch_id IS 'สาขาที่ยื่น';
COMMENT ON COLUMN tax_wht_entry.certificate_no IS 'เลขที่หนังสือรับรอง [Express: ISTAX.TAXNUM]';
COMMENT ON COLUMN tax_wht_entry.certificate_date IS 'วันที่หัก/ออกหนังสือ [Express: ISTAX.TAXDAT]';
COMMENT ON COLUMN tax_wht_entry.tax_period_id IS 'เดือนภาษีที่ยื่น [Express: ISTAX.TAXPRD]';
COMMENT ON COLUMN tax_wht_entry.is_late IS 'ยื่นเพิ่มเติม [Express: ISTAX.LATE]';
COMMENT ON COLUMN tax_wht_entry.supplier_id IS 'ผู้ถูกหัก [Express: ISTAX.PEOPLE]';
COMMENT ON COLUMN tax_wht_entry.customer_id IS 'ผู้หัก (กรณีถูกหัก) [Express: ISTAX.PEOPLE]';
COMMENT ON COLUMN tax_wht_entry.payee_name IS 'ชื่อ (snapshot) [Express: ISTAX.NAME]';
COMMENT ON COLUMN tax_wht_entry.payee_address IS 'ที่อยู่ (snapshot) [Express: ISTAX.ADDR]';
COMMENT ON COLUMN tax_wht_entry.payee_tax_id IS 'เลขผู้เสียภาษี [Express: ISTAX.TAXID]';
COMMENT ON COLUMN tax_wht_entry.payee_tax_branch_no IS 'สาขา';
COMMENT ON COLUMN tax_wht_entry.income_type IS 'ประเภทเงินได้ [Express: ISTAX.TAXDES]';
COMMENT ON COLUMN tax_wht_entry.paid_amount IS 'จำนวนเงินที่จ่าย [Express: ISTAX.AMOUNT]';
COMMENT ON COLUMN tax_wht_entry.rate IS 'อัตรา % [Express: ISTAX.TAXRAT]';
COMMENT ON COLUMN tax_wht_entry.tax_amount IS 'ภาษีที่หัก [Express: ISTAX.TAXAMT]';
COMMENT ON COLUMN tax_wht_entry.condition IS '1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว [Express: ISTAX.TAXCOND]';
COMMENT ON COLUMN tax_wht_entry.social_security_amount IS 'เงินสมทบประกันสังคม [Express: ISTAX.SOCIALAMT]';
COMMENT ON COLUMN tax_wht_entry.provident_fund_amount IS 'เงินสะสมกองทุนสำรองเลี้ยงชีพ [Express: ISTAX.POVDNT]';
COMMENT ON COLUMN tax_wht_entry.department_id IS 'แผนก [Express: ISTAX.DEPCOD]';
COMMENT ON COLUMN tax_wht_entry.print_count IS 'จำนวนครั้งที่พิมพ์ [Express: ISTAX.PRNCNT]';
COMMENT ON COLUMN tax_wht_entry.doc_status IS 'N=ปกติ C=ยกเลิก';
COMMENT ON COLUMN tax_wht_entry.journal_id IS 'ใบสำคัญที่ป้อนรายการนี้ (สมุดรายวัน แท็บภาษีหัก ณ ที่จ่าย)';
COMMENT ON COLUMN tax_wht_entry.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN tax_wht_entry.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN tax_wht_entry.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN tax_wht_entry.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN tax_wht_entry.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN tax_wht_entry.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN tax_wht_entry.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_tax_wht_entry_company_form_type_tax_period ON tax_wht_entry (company_id, form_type, tax_period_id);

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

-- md_asset_account_group: กลุ่มบัญชีทรัพย์สิน  [Express: ISACC (ACCTYP='F')]
CREATE TABLE md_asset_account_group (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(10) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  asset_account_id uuid,
  depr_expense_account_id uuid,
  accum_depr_account_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE md_asset_account_group IS 'กลุ่มบัญชีทรัพย์สิน | Express: ISACC (ACCTYP=''F'')';
COMMENT ON COLUMN md_asset_account_group.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN md_asset_account_group.company_id IS 'บริษัท';
COMMENT ON COLUMN md_asset_account_group.code IS 'รหัสกลุ่ม [Express: ISACC.ACCCOD]';
COMMENT ON COLUMN md_asset_account_group.name_th IS 'ชื่อกลุ่ม [Express: ISACC.ACCDES]';
COMMENT ON COLUMN md_asset_account_group.name_en IS 'ชื่อภาษาอังกฤษ [Express: ISACC.ACCDES2]';
COMMENT ON COLUMN md_asset_account_group.asset_account_id IS 'บัญชีทรัพย์สิน [Express: ISACC.ACCNUM01]';
COMMENT ON COLUMN md_asset_account_group.depr_expense_account_id IS 'บัญชีค่าเสื่อมราคา [Express: ISACC.ACCNUM02]';
COMMENT ON COLUMN md_asset_account_group.accum_depr_account_id IS 'บัญชีค่าเสื่อมราคาสะสม [Express: ISACC.ACCNUM03]';
COMMENT ON COLUMN md_asset_account_group.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN md_asset_account_group.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN md_asset_account_group.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN md_asset_account_group.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN md_asset_account_group.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN md_asset_account_group.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN md_asset_account_group.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_md_asset_account_group_company_code ON md_asset_account_group (company_id, code) WHERE deleted_at IS NULL;

-- fa_asset: ทะเบียนทรัพย์สินถาวร  [Express: FAMAS]
CREATE TABLE fa_asset (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(30) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  category_code varchar(10),
  account_group_id uuid NOT NULL,
  is_depreciable boolean DEFAULT true NOT NULL,
  serial_no varchar(40),
  department_id uuid,
  branch_id uuid,
  purchase_date date NOT NULL,
  cost numeric(18,2) NOT NULL,
  salvage_value numeric(18,2) DEFAULT 1 NOT NULL,
  method char(1) DEFAULT '1' NOT NULL CHECK (method IN ('0','1','2')),
  start_date date NOT NULL,
  useful_life_years smallint,
  rate numeric(9,4),
  end_date date,
  depr_monthly boolean DEFAULT true NOT NULL,
  accum_depr_bf numeric(18,2) DEFAULT 0 NOT NULL,
  accum_bf_date date,
  manual_depr numeric(18,2) DEFAULT 0 NOT NULL,
  manual_depr_to date,
  sold_date date,
  sold_amount numeric(18,2),
  sold_header_id uuid,
  source_journal_id uuid,
  status char(1) DEFAULT 'A' NOT NULL CHECK (status IN ('A','S','I')),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fa_asset IS 'ทะเบียนทรัพย์สินถาวร | Express: FAMAS';
COMMENT ON COLUMN fa_asset.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fa_asset.company_id IS 'บริษัท';
COMMENT ON COLUMN fa_asset.code IS 'รหัสทรัพย์สิน [Express: FAMAS.FASCOD]';
COMMENT ON COLUMN fa_asset.name_th IS 'ชื่อทรัพย์สิน [Express: FAMAS.FASDES]';
COMMENT ON COLUMN fa_asset.name_en IS 'ชื่อภาษาอังกฤษ [Express: FAMAS.FASDES2]';
COMMENT ON COLUMN fa_asset.category_code IS 'หมวดทรัพย์สิน lookup 52 [Express: FAMAS.FASGRP]';
COMMENT ON COLUMN fa_asset.account_group_id IS 'กลุ่มบัญชีทรัพย์สิน [Express: FAMAS.ACCCOD]';
COMMENT ON COLUMN fa_asset.is_depreciable IS 'คิดค่าเสื่อม [Express: FAMAS.FASTYP]';
COMMENT ON COLUMN fa_asset.serial_no IS 'หมายเลขเครื่อง/ทะเบียน [Express: FAMAS.SERIAL]';
COMMENT ON COLUMN fa_asset.department_id IS 'แผนก [Express: FAMAS.DEPCOD]';
COMMENT ON COLUMN fa_asset.branch_id IS 'สาขาที่ตั้งทรัพย์สิน';
COMMENT ON COLUMN fa_asset.purchase_date IS 'วันที่ซื้อ [Express: FAMAS.PURDAT]';
COMMENT ON COLUMN fa_asset.cost IS 'ราคาทุน [Express: FAMAS.COSVAL]';
COMMENT ON COLUMN fa_asset.salvage_value IS 'ราคาซาก [Express: FAMAS.SALVAG]';
COMMENT ON COLUMN fa_asset.method IS '0=ไม่คิด 1=เส้นตรง 2=ยอดลดลง [Express: FAMAS.METHOD]';
COMMENT ON COLUMN fa_asset.start_date IS 'วันเริ่มคิดค่าเสื่อม [Express: FAMAS.STRDAT]';
COMMENT ON COLUMN fa_asset.useful_life_years IS 'อายุการใช้งาน (ปี) [Express: FAMAS.LIFE]';
COMMENT ON COLUMN fa_asset.rate IS 'อัตราค่าเสื่อม % [Express: FAMAS.RATE]';
COMMENT ON COLUMN fa_asset.end_date IS 'วันที่คิดค่าเสื่อมครบ [Express: FAMAS.ENDDAT]';
COMMENT ON COLUMN fa_asset.depr_monthly IS 'คิดรายเดือน (N=รายปี) [Express: FAMAS.DPRMONLY]';
COMMENT ON COLUMN fa_asset.accum_depr_bf IS 'ค่าเสื่อมสะสมยกมา [Express: FAMAS.ACCMBF]';
COMMENT ON COLUMN fa_asset.accum_bf_date IS 'ค่าเสื่อมสะสมยกมา ณ วันที่ (ยอดยกมาครอบคลุมถึงก่อนวันนี้ · ว่าง = ยอดยกมาเป็นศูนย์ เริ่มคิดตั้งแต่วันเริ่มใช้) [Express: ISPRD.BEG1]';
COMMENT ON COLUMN fa_asset.manual_depr IS 'ค่าเสื่อมที่คำนวณเอง (ตั้งแต่ต้นปีถึงวันที่คำนวณเอง) [Express: FAMAS.DPRAMT]';
COMMENT ON COLUMN fa_asset.manual_depr_to IS 'คำนวณเองถึงวันที่ — โปรแกรมคิดต่อจากวันถัดไป [Express: FAMAS.LASCAL]';
COMMENT ON COLUMN fa_asset.sold_date IS 'วันที่ขาย/ตัดจำหน่าย [Express: FAMAS.SALDAT]';
COMMENT ON COLUMN fa_asset.sold_amount IS 'ราคาขาย [Express: FAMAS.SALAMT]';
COMMENT ON COLUMN fa_asset.sold_header_id IS 'เอกสารขายทรัพย์สิน';
COMMENT ON COLUMN fa_asset.source_journal_id IS 'ใบสำคัญที่ซื้อทรัพย์สิน — บันทึกจากหน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569) ใช้หารายการที่ยังไม่ลงทะเบียน';
COMMENT ON COLUMN fa_asset.status IS 'A=ใช้งาน S=ขาย/ตัดจำหน่าย I=เลิกใช้ [Express: FAMAS.STATUS]';
COMMENT ON COLUMN fa_asset.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fa_asset.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fa_asset.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fa_asset.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fa_asset.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fa_asset.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fa_asset.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fa_asset_company_code ON fa_asset (company_id, code) WHERE deleted_at IS NULL;

-- fa_depreciation: ค่าเสื่อมราคารายงวดของทรัพย์สิน  [Express: FAMAS.DEPR1–DEPR12NY]
CREATE TABLE fa_depreciation (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  period_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL,
  journal_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE fa_depreciation IS 'ค่าเสื่อมราคารายงวดของทรัพย์สิน | Express: FAMAS.DEPR1–DEPR12NY';
COMMENT ON COLUMN fa_depreciation.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN fa_depreciation.company_id IS 'บริษัท';
COMMENT ON COLUMN fa_depreciation.asset_id IS 'ทรัพย์สิน';
COMMENT ON COLUMN fa_depreciation.period_id IS 'งวด';
COMMENT ON COLUMN fa_depreciation.amount IS 'ค่าเสื่อมราคางวดนี้ [Express: FAMAS.DEPRn]';
COMMENT ON COLUMN fa_depreciation.journal_id IS 'ใบสำคัญที่ลงค่าเสื่อม';
COMMENT ON COLUMN fa_depreciation.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN fa_depreciation.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN fa_depreciation.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN fa_depreciation.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN fa_depreciation.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN fa_depreciation.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN fa_depreciation.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_fa_depreciation_asset_period ON fa_depreciation (asset_id, period_id) WHERE deleted_at IS NULL;

-- pay_item: รายการเงินได้/เงินหักของเงินเดือน — รายการของโปรแกรม (system_code) แก้รหัส/ลบ/เลิกใช้ไม่ได้  [Express: (ใหม่)]
CREATE TABLE pay_item (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  name_th varchar(120) NOT NULL,
  name_en varchar(120),
  kind char(1) NOT NULL CHECK (kind IN ('E','D')),
  tax_bucket char(1) DEFAULT 'N' NOT NULL CHECK (tax_bucket IN ('R','S','N')),
  sso_base boolean DEFAULT false NOT NULL,
  pvd_base boolean DEFAULT false NOT NULL,
  calc varchar(10) DEFAULT 'AMOUNT' NOT NULL CHECK (calc IN ('AMOUNT','WAGE','HOURS','DAYS','MINUTES','SYSTEM')),
  multiplier numeric(9,4),
  multiplier_daily numeric(9,4),
  sign smallint DEFAULT 1 NOT NULL CHECK (sign IN (1,-1)),
  gl_role varchar(30) NOT NULL,
  account_id uuid,
  system_code varchar(20),
  sort_order integer DEFAULT 0 NOT NULL,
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
COMMENT ON TABLE pay_item IS 'รายการเงินได้/เงินหักของเงินเดือน — รายการของโปรแกรม (system_code) แก้รหัส/ลบ/เลิกใช้ไม่ได้ | Express: (ใหม่)';
COMMENT ON COLUMN pay_item.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_item.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_item.code IS 'รหัสรายการ เช่น IN001 ES001';
COMMENT ON COLUMN pay_item.name_th IS 'ชื่อไทย';
COMMENT ON COLUMN pay_item.name_en IS 'ชื่ออังกฤษ';
COMMENT ON COLUMN pay_item.kind IS 'E=เงินได้ D=เงินหัก';
COMMENT ON COLUMN pay_item.tax_bucket IS 'R=เงินได้ประจำ S=เงินได้ไม่ประจำ N=ไม่คิดภาษี';
COMMENT ON COLUMN pay_item.sso_base IS 'นับเป็นค่าจ้างคิดเงินสมทบประกันสังคม';
COMMENT ON COLUMN pay_item.pvd_base IS 'นับเป็นค่าจ้างคิดกองทุนสำรองเลี้ยงชีพ';
COMMENT ON COLUMN pay_item.calc IS 'AMOUNT WAGE HOURS DAYS MINUTES SYSTEM';
COMMENT ON COLUMN pay_item.multiplier IS 'ตัวคูณ (OT) พนักงานรายเดือน';
COMMENT ON COLUMN pay_item.multiplier_daily IS 'ตัวคูณ (OT) พนักงานรายวัน/ชั่วโมง';
COMMENT ON COLUMN pay_item.sign IS '1 หรือ -1 (หักขาดงาน/มาสาย ลดค่าจ้าง)';
COMMENT ON COLUMN pay_item.gl_role IS 'บทบาทบัญชี (การเชื่อมต่อบัญชี) เมื่อไม่ได้กำหนดบัญชีเอง';
COMMENT ON COLUMN pay_item.account_id IS 'บัญชีที่ลง (ว่าง = ตามบทบาท)';
COMMENT ON COLUMN pay_item.system_code IS 'WAGE OT HOLIDAY HOLIDAY_OT ABSENCE LATE TAX SSO PVD — รายการของโปรแกรม';
COMMENT ON COLUMN pay_item.sort_order IS 'ลำดับแสดง';
COMMENT ON COLUMN pay_item.status IS 'A=ใช้งาน I=เลิกใช้';
COMMENT ON COLUMN pay_item.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_item.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_item.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_item.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_item.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_item.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_item.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_item_company_code ON pay_item (company_id, code) WHERE deleted_at IS NULL;

-- pay_employee: ทะเบียนพนักงาน (ระบบเงินเดือน)  [Express: (ใหม่)]
CREATE TABLE pay_employee (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  code varchar(20) NOT NULL,
  title varchar(30),
  first_name varchar(100) NOT NULL,
  last_name varchar(100),
  first_name_en varchar(100),
  last_name_en varchar(100),
  nickname varchar(60),
  tax_id varchar(20),
  gender char(1) CHECK (gender IN ('M','F')),
  birth_date date,
  nationality varchar(60),
  reg_house_no varchar(30),
  reg_moo varchar(10),
  reg_village varchar(100),
  reg_building varchar(100),
  reg_soi varchar(100),
  reg_road varchar(100),
  reg_subdistrict varchar(100),
  reg_district varchar(100),
  reg_province varchar(100),
  reg_postcode varchar(5),
  reg_geo_code varchar(6),
  current_address text,
  phone varchar(60),
  email varchar(120),
  department_id uuid,
  branch_id uuid,
  position varchar(100),
  employee_type varchar(60),
  hire_date date NOT NULL,
  end_date date,
  end_reason varchar(120),
  wage_type char(1) DEFAULT 'M' NOT NULL CHECK (wage_type IN ('M','D','H')),
  pay_method char(1) DEFAULT 'B' NOT NULL CHECK (pay_method IN ('B','C')),
  bank_id uuid,
  bank_account_no varchar(20),
  bank_account_name varchar(120),
  tax_bearer char(1) DEFAULT 'W' NOT NULL CHECK (tax_bearer IN ('W','O','F','N')),
  sso_insured boolean DEFAULT true NOT NULL,
  sso_hospital varchar(120),
  pvd_member boolean DEFAULT false NOT NULL,
  pvd_join_date date,
  pvd_employee_rate numeric(9,4) DEFAULT 0 NOT NULL,
  pvd_employer_rate numeric(9,4) DEFAULT 0 NOT NULL,
  note text,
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
COMMENT ON TABLE pay_employee IS 'ทะเบียนพนักงาน (ระบบเงินเดือน) | Express: (ใหม่)';
COMMENT ON COLUMN pay_employee.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_employee.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_employee.code IS 'รหัสพนักงาน';
COMMENT ON COLUMN pay_employee.title IS 'คำนำหน้า';
COMMENT ON COLUMN pay_employee.first_name IS 'ชื่อ';
COMMENT ON COLUMN pay_employee.last_name IS 'นามสกุล';
COMMENT ON COLUMN pay_employee.first_name_en IS 'ชื่ออังกฤษ';
COMMENT ON COLUMN pay_employee.last_name_en IS 'นามสกุลอังกฤษ';
COMMENT ON COLUMN pay_employee.nickname IS 'ชื่อเล่น';
COMMENT ON COLUMN pay_employee.tax_id IS 'เลขประจำตัวประชาชน 13 หลัก (= เลขผู้เสียภาษี/เลขประกันสังคม) หรือเลขหนังสือเดินทาง';
COMMENT ON COLUMN pay_employee.gender IS 'M=ชาย F=หญิง';
COMMENT ON COLUMN pay_employee.birth_date IS 'วันเกิด';
COMMENT ON COLUMN pay_employee.nationality IS 'สัญชาติ';
COMMENT ON COLUMN pay_employee.reg_house_no IS 'ที่อยู่ตามทะเบียนบ้าน: เลขที่';
COMMENT ON COLUMN pay_employee.reg_moo IS 'หมู่ที่';
COMMENT ON COLUMN pay_employee.reg_village IS 'หมู่บ้าน';
COMMENT ON COLUMN pay_employee.reg_building IS 'อาคาร';
COMMENT ON COLUMN pay_employee.reg_soi IS 'ซอย';
COMMENT ON COLUMN pay_employee.reg_road IS 'ถนน';
COMMENT ON COLUMN pay_employee.reg_subdistrict IS 'ตำบล/แขวง';
COMMENT ON COLUMN pay_employee.reg_district IS 'อำเภอ/เขต';
COMMENT ON COLUMN pay_employee.reg_province IS 'จังหวัด';
COMMENT ON COLUMN pay_employee.reg_postcode IS 'รหัสไปรษณีย์';
COMMENT ON COLUMN pay_employee.reg_geo_code IS 'ตำบล/แขวง ตามทะเบียนบ้าน รหัส 6 หลักกรมการปกครอง (เลือกจากรายการ/รหัสไปรษณีย์ — ชื่อตำบล อำเภอ จังหวัดเติมให้)';
COMMENT ON COLUMN pay_employee.current_address IS 'ที่อยู่ปัจจุบัน (ว่าง = ตามทะเบียนบ้าน)';
COMMENT ON COLUMN pay_employee.phone IS 'โทรศัพท์';
COMMENT ON COLUMN pay_employee.email IS 'อีเมล';
COMMENT ON COLUMN pay_employee.department_id IS 'แผนก (ลงบัญชีค่าใช้จ่ายตามแผนก)';
COMMENT ON COLUMN pay_employee.branch_id IS 'สาขาที่สังกัด (ว่าง = สำนักงานใหญ่)';
COMMENT ON COLUMN pay_employee.position IS 'ตำแหน่ง';
COMMENT ON COLUMN pay_employee.employee_type IS 'ประเภทพนักงาน เช่น ประจำ รายวัน ทดลองงาน';
COMMENT ON COLUMN pay_employee.hire_date IS 'วันเริ่มงาน';
COMMENT ON COLUMN pay_employee.end_date IS 'วันที่ออก (วันทำงานวันสุดท้าย)';
COMMENT ON COLUMN pay_employee.end_reason IS 'สาเหตุที่ออก';
COMMENT ON COLUMN pay_employee.wage_type IS 'M=รายเดือน D=รายวัน H=รายชั่วโมง (ตามประวัติค่าจ้างล่าสุด)';
COMMENT ON COLUMN pay_employee.pay_method IS 'B=โอนเข้าบัญชี C=เงินสด';
COMMENT ON COLUMN pay_employee.bank_id IS 'ธนาคารที่รับเงินเดือน';
COMMENT ON COLUMN pay_employee.bank_account_no IS 'เลขที่บัญชีธนาคาร';
COMMENT ON COLUMN pay_employee.bank_account_name IS 'ชื่อบัญชี';
COMMENT ON COLUMN pay_employee.tax_bearer IS 'W=หัก ณ ที่จ่าย O=บริษัทออกให้ครั้งเดียว F=ออกให้ตลอดไป N=ไม่หักภาษี';
COMMENT ON COLUMN pay_employee.sso_insured IS 'เป็นผู้ประกันตน ม.33';
COMMENT ON COLUMN pay_employee.sso_hospital IS 'สถานพยาบาลประกันสังคม';
COMMENT ON COLUMN pay_employee.pvd_member IS 'เป็นสมาชิกกองทุนสำรองเลี้ยงชีพ';
COMMENT ON COLUMN pay_employee.pvd_join_date IS 'วันที่เข้ากองทุน';
COMMENT ON COLUMN pay_employee.pvd_employee_rate IS 'อัตราเงินสะสม (ลูกจ้าง) %';
COMMENT ON COLUMN pay_employee.pvd_employer_rate IS 'อัตราเงินสมทบ (นายจ้าง) %';
COMMENT ON COLUMN pay_employee.note IS 'หมายเหตุ';
COMMENT ON COLUMN pay_employee.status IS 'A=ใช้งาน I=เลิกใช้';
COMMENT ON COLUMN pay_employee.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_employee.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_employee.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_employee.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_employee.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_employee.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_employee.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_employee_company_code ON pay_employee (company_id, code) WHERE deleted_at IS NULL;
CREATE INDEX ix_pay_employee_company_tax ON pay_employee (company_id, tax_id);

-- pay_salary: ประวัติค่าจ้างของพนักงาน (อัตราที่มีผลตั้งแต่วันที่)  [Express: (ใหม่)]
CREATE TABLE pay_salary (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  effective_from date NOT NULL,
  wage_type char(1) NOT NULL CHECK (wage_type IN ('M','D','H')),
  rate numeric(18,2) NOT NULL,
  reason varchar(200),
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE pay_salary IS 'ประวัติค่าจ้างของพนักงาน (อัตราที่มีผลตั้งแต่วันที่) | Express: (ใหม่)';
COMMENT ON COLUMN pay_salary.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_salary.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_salary.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_salary.effective_from IS 'มีผลตั้งแต่';
COMMENT ON COLUMN pay_salary.wage_type IS 'M=รายเดือน D=รายวัน H=รายชั่วโมง';
COMMENT ON COLUMN pay_salary.rate IS 'อัตราค่าจ้าง (บาทต่อเดือน/วัน/ชั่วโมง)';
COMMENT ON COLUMN pay_salary.reason IS 'เหตุผล เช่น เริ่มงาน ปรับประจำปี';
COMMENT ON COLUMN pay_salary.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_salary.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_salary.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_salary.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_salary.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_salary.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_salary.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_salary_employee_effective_from ON pay_salary (employee_id, effective_from) WHERE deleted_at IS NULL;

-- pay_allowance: ค่าลดหย่อนภาษีของพนักงานรายปี  [Express: (ใหม่)]
CREATE TABLE pay_allowance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  tax_year smallint NOT NULL,
  allowance_values jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE pay_allowance IS 'ค่าลดหย่อนภาษีของพนักงานรายปี | Express: (ใหม่)';
COMMENT ON COLUMN pay_allowance.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_allowance.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_allowance.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_allowance.tax_year IS 'ปีภาษี (ค.ศ.)';
COMMENT ON COLUMN pay_allowance.allowance_values IS 'รหัสค่าลดหย่อน → ติ๊ก/จำนวนคน/จำนวนเงิน (รหัสตาม PayrollTaxRules.allowances)';
COMMENT ON COLUMN pay_allowance.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_allowance.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_allowance.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_allowance.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_allowance.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_allowance.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_allowance.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_allowance_employee_tax_year ON pay_allowance (employee_id, tax_year) WHERE deleted_at IS NULL;

-- pay_recurring: รายการประจำของพนักงาน (เงินได้/เงินหักทุกงวด)  [Express: (ใหม่)]
CREATE TABLE pay_recurring (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  item_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL,
  from_month date NOT NULL,
  to_month date,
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
COMMENT ON TABLE pay_recurring IS 'รายการประจำของพนักงาน (เงินได้/เงินหักทุกงวด) | Express: (ใหม่)';
COMMENT ON COLUMN pay_recurring.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_recurring.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_recurring.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_recurring.item_id IS 'รายการ (เฉพาะแบบจำนวนเงิน)';
COMMENT ON COLUMN pay_recurring.amount IS 'จำนวนเงินต่องวด';
COMMENT ON COLUMN pay_recurring.from_month IS 'ตั้งแต่เดือน (วันที่ 1)';
COMMENT ON COLUMN pay_recurring.to_month IS 'ถึงเดือน (ว่าง = ไม่มีกำหนด)';
COMMENT ON COLUMN pay_recurring.note IS 'หมายเหตุ';
COMMENT ON COLUMN pay_recurring.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_recurring.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_recurring.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_recurring.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_recurring.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_recurring.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_recurring.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- pay_ytd_opening: ยอดสะสมยกมาต้นปีของพนักงาน (เริ่มใช้โปรแกรมกลางปี)  [Express: (ใหม่)]
CREATE TABLE pay_ytd_opening (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  tax_year smallint NOT NULL,
  through_month smallint NOT NULL CHECK (through_month BETWEEN 1 AND 12),
  regular numeric(18,2) DEFAULT 0 NOT NULL,
  special numeric(18,2) DEFAULT 0 NOT NULL,
  tax numeric(18,2) DEFAULT 0 NOT NULL,
  special_tax numeric(18,2) DEFAULT 0 NOT NULL,
  sso numeric(18,2) DEFAULT 0 NOT NULL,
  pvd numeric(18,2) DEFAULT 0 NOT NULL,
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
COMMENT ON TABLE pay_ytd_opening IS 'ยอดสะสมยกมาต้นปีของพนักงาน (เริ่มใช้โปรแกรมกลางปี) | Express: (ใหม่)';
COMMENT ON COLUMN pay_ytd_opening.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_ytd_opening.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_ytd_opening.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_ytd_opening.tax_year IS 'ปีภาษี (ค.ศ.)';
COMMENT ON COLUMN pay_ytd_opening.through_month IS 'ยอดถึงสิ้นเดือนที่ (1–12)';
COMMENT ON COLUMN pay_ytd_opening.regular IS 'เงินได้ประจำที่จ่ายแล้ว';
COMMENT ON COLUMN pay_ytd_opening.special IS 'เงินได้ไม่ประจำที่จ่ายแล้ว';
COMMENT ON COLUMN pay_ytd_opening.tax IS 'ภาษีที่หักแล้วทั้งหมด';
COMMENT ON COLUMN pay_ytd_opening.special_tax IS 'ภาษีของเงินได้ไม่ประจำ (ส่วนหนึ่งของภาษีที่หักแล้ว)';
COMMENT ON COLUMN pay_ytd_opening.sso IS 'เงินสมทบประกันสังคม (ลูกจ้าง)';
COMMENT ON COLUMN pay_ytd_opening.pvd IS 'เงินสะสมกองทุนสำรองเลี้ยงชีพ (ลูกจ้าง)';
COMMENT ON COLUMN pay_ytd_opening.note IS 'หมายเหตุ';
COMMENT ON COLUMN pay_ytd_opening.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_ytd_opening.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_ytd_opening.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_ytd_opening.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_ytd_opening.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_ytd_opening.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_ytd_opening.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_ytd_opening_employee_tax_year ON pay_ytd_opening (employee_id, tax_year) WHERE deleted_at IS NULL;

-- pay_law: อัตราภาษีเงินได้/ประกันสังคมที่บริษัทกำหนดแทนค่าตามกฎหมายในโปรแกรม  [Express: (ใหม่)]
CREATE TABLE pay_law (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  kind varchar(10) NOT NULL CHECK (kind IN ('TAX','SSO')),
  effective_from date NOT NULL,
  rules jsonb NOT NULL,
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
COMMENT ON TABLE pay_law IS 'อัตราภาษีเงินได้/ประกันสังคมที่บริษัทกำหนดแทนค่าตามกฎหมายในโปรแกรม | Express: (ใหม่)';
COMMENT ON COLUMN pay_law.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_law.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_law.kind IS 'TAX=ภาษีรายปี SSO=อัตราประกันสังคม';
COMMENT ON COLUMN pay_law.effective_from IS 'TAX = 1 ม.ค. ของปีภาษี · SSO = วันที่มีผล';
COMMENT ON COLUMN pay_law.rules IS 'กฎ (PayrollTaxRules หรือ SsoRate)';
COMMENT ON COLUMN pay_law.note IS 'หมายเหตุ เช่น ประกาศที่อ้างอิง';
COMMENT ON COLUMN pay_law.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_law.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_law.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_law.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_law.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_law.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_law.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_law_company_kind_effective_from ON pay_law (company_id, kind, effective_from) WHERE deleted_at IS NULL;

-- pay_run: รอบเงินเดือน — บันทึก = ออกเลขที่และลงบัญชีตั้งค้างจ่ายทันที · จ่าย = ใบสำคัญจ่าย  [Express: (ใหม่)]
CREATE TABLE pay_run (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  doc_no varchar(30),
  run_type char(1) DEFAULT 'R' NOT NULL CHECK (run_type IN ('R','B')),
  branch_id uuid,
  period_from date NOT NULL,
  period_to date NOT NULL,
  pay_date date NOT NULL,
  tax_month date NOT NULL,
  status char(1) DEFAULT 'D' NOT NULL CHECK (status IN ('D','N','P','C')),
  journal_id uuid,
  pay_journal_id uuid,
  pay_account_id uuid,
  paid_date date,
  headcount integer DEFAULT 0 NOT NULL,
  total_gross numeric(18,2) DEFAULT 0 NOT NULL,
  total_tax numeric(18,2) DEFAULT 0 NOT NULL,
  total_sso_ee numeric(18,2) DEFAULT 0 NOT NULL,
  total_sso_er numeric(18,2) DEFAULT 0 NOT NULL,
  total_pvd_ee numeric(18,2) DEFAULT 0 NOT NULL,
  total_pvd_er numeric(18,2) DEFAULT 0 NOT NULL,
  total_deductions numeric(18,2) DEFAULT 0 NOT NULL,
  total_net numeric(18,2) DEFAULT 0 NOT NULL,
  calculated_at timestamptz,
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
COMMENT ON TABLE pay_run IS 'รอบเงินเดือน — บันทึก = ออกเลขที่และลงบัญชีตั้งค้างจ่ายทันที · จ่าย = ใบสำคัญจ่าย | Express: (ใหม่)';
COMMENT ON COLUMN pay_run.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_run.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_run.doc_no IS 'เลขที่ (PYปปดดนนนน — ออกตอนบันทึกครั้งแรก)';
COMMENT ON COLUMN pay_run.run_type IS 'R=รอบปกติ B=รอบเพิ่มเติม/โบนัส';
COMMENT ON COLUMN pay_run.branch_id IS 'สาขา (ว่าง = สำนักงานใหญ่) — พนักงานของสาขานี้';
COMMENT ON COLUMN pay_run.period_from IS 'งวดตั้งแต่';
COMMENT ON COLUMN pay_run.period_to IS 'งวดถึง';
COMMENT ON COLUMN pay_run.pay_date IS 'วันที่จ่าย (= เดือนภาษี ภ.ง.ด.1 / ประกันสังคม)';
COMMENT ON COLUMN pay_run.tax_month IS 'เดือนภาษี (วันที่ 1 ของเดือนที่จ่าย)';
COMMENT ON COLUMN pay_run.status IS 'D=ร่าง N=บันทึกแล้ว (ลงบัญชี) P=จ่ายแล้ว C=ยกเลิก';
COMMENT ON COLUMN pay_run.journal_id IS 'ใบสำคัญตั้งค้างจ่าย';
COMMENT ON COLUMN pay_run.pay_journal_id IS 'ใบสำคัญจ่ายเงินเดือน';
COMMENT ON COLUMN pay_run.pay_account_id IS 'บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก)';
COMMENT ON COLUMN pay_run.paid_date IS 'วันที่จ่ายจริง';
COMMENT ON COLUMN pay_run.headcount IS 'จำนวนพนักงาน';
COMMENT ON COLUMN pay_run.total_gross IS 'รวมเงินได้';
COMMENT ON COLUMN pay_run.total_tax IS 'รวมภาษี (รวมที่บริษัทออกให้)';
COMMENT ON COLUMN pay_run.total_sso_ee IS 'ประกันสังคมลูกจ้าง';
COMMENT ON COLUMN pay_run.total_sso_er IS 'ประกันสังคมนายจ้าง';
COMMENT ON COLUMN pay_run.total_pvd_ee IS 'กองทุนสำรองฯ ลูกจ้าง';
COMMENT ON COLUMN pay_run.total_pvd_er IS 'กองทุนสำรองฯ นายจ้าง';
COMMENT ON COLUMN pay_run.total_deductions IS 'รวมเงินหักอื่น';
COMMENT ON COLUMN pay_run.total_net IS 'รวมจ่ายสุทธิ';
COMMENT ON COLUMN pay_run.calculated_at IS 'เวลาคำนวณล่าสุด';
COMMENT ON COLUMN pay_run.note IS 'หมายเหตุ';
COMMENT ON COLUMN pay_run.cancel_reason IS 'เหตุผลที่ยกเลิก';
COMMENT ON COLUMN pay_run.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_run.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_run.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_run.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_run.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_run.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_run.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_pay_run_company_tax_month ON pay_run (company_id, tax_month);

-- pay_run_employee: พนักงานในรอบเงินเดือน (ยอดที่คำนวณ)  [Express: (ใหม่)]
CREATE TABLE pay_run_employee (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  department_id uuid,
  wage_type char(1) DEFAULT 'M' NOT NULL,
  tax_bearer char(1) DEFAULT 'W' NOT NULL,
  work_days numeric(18,4),
  work_hours numeric(18,4),
  salary_manual numeric(18,2),
  salary_manual_reason varchar(200),
  tax_manual numeric(18,2),
  regular numeric(18,2) DEFAULT 0 NOT NULL,
  special numeric(18,2) DEFAULT 0 NOT NULL,
  non_taxable numeric(18,2) DEFAULT 0 NOT NULL,
  gross numeric(18,2) DEFAULT 0 NOT NULL,
  sso_wage numeric(18,2) DEFAULT 0 NOT NULL,
  sso_ee numeric(18,2) DEFAULT 0 NOT NULL,
  sso_er numeric(18,2) DEFAULT 0 NOT NULL,
  pvd_base numeric(18,2) DEFAULT 0 NOT NULL,
  pvd_ee numeric(18,2) DEFAULT 0 NOT NULL,
  pvd_er numeric(18,2) DEFAULT 0 NOT NULL,
  tax numeric(18,2) DEFAULT 0 NOT NULL,
  tax_special numeric(18,2) DEFAULT 0 NOT NULL,
  employer_paid_tax numeric(18,2) DEFAULT 0 NOT NULL,
  other_deductions numeric(18,2) DEFAULT 0 NOT NULL,
  net_pay numeric(18,2) DEFAULT 0 NOT NULL,
  tax_calc jsonb,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE pay_run_employee IS 'พนักงานในรอบเงินเดือน (ยอดที่คำนวณ) | Express: (ใหม่)';
COMMENT ON COLUMN pay_run_employee.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_run_employee.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_run_employee.run_id IS 'รอบเงินเดือน';
COMMENT ON COLUMN pay_run_employee.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_run_employee.department_id IS 'แผนก ณ วันคำนวณ';
COMMENT ON COLUMN pay_run_employee.wage_type IS 'ประเภทค่าจ้าง ณ วันคำนวณ';
COMMENT ON COLUMN pay_run_employee.tax_bearer IS 'ผู้รับภาระภาษี ณ วันคำนวณ';
COMMENT ON COLUMN pay_run_employee.work_days IS 'จำนวนวันทำงาน (รายวัน)';
COMMENT ON COLUMN pay_run_employee.work_hours IS 'จำนวนชั่วโมงทำงาน (รายชั่วโมง)';
COMMENT ON COLUMN pay_run_employee.salary_manual IS 'เงินเดือนที่ป้อนเอง (ว่าง = ตามประวัติค่าจ้าง)';
COMMENT ON COLUMN pay_run_employee.salary_manual_reason IS 'เหตุผลที่ป้อนเงินเดือนเอง';
COMMENT ON COLUMN pay_run_employee.tax_manual IS 'ภาษีที่ป้อนเอง (ว่าง = คำนวณ)';
COMMENT ON COLUMN pay_run_employee.regular IS 'เงินได้ประจำ';
COMMENT ON COLUMN pay_run_employee.special IS 'เงินได้ไม่ประจำ';
COMMENT ON COLUMN pay_run_employee.non_taxable IS 'เงินที่ไม่ต้องเสียภาษี';
COMMENT ON COLUMN pay_run_employee.gross IS 'รวมเงินได้';
COMMENT ON COLUMN pay_run_employee.sso_wage IS 'ค่าจ้างที่คิดประกันสังคม';
COMMENT ON COLUMN pay_run_employee.sso_ee IS 'ประกันสังคมลูกจ้าง';
COMMENT ON COLUMN pay_run_employee.sso_er IS 'ประกันสังคมนายจ้าง';
COMMENT ON COLUMN pay_run_employee.pvd_base IS 'ค่าจ้างที่คิดกองทุนสำรองฯ';
COMMENT ON COLUMN pay_run_employee.pvd_ee IS 'กองทุนสำรองฯ ลูกจ้าง';
COMMENT ON COLUMN pay_run_employee.pvd_er IS 'กองทุนสำรองฯ นายจ้าง';
COMMENT ON COLUMN pay_run_employee.tax IS 'ภาษีของรอบนี้ (รวมที่บริษัทออกให้)';
COMMENT ON COLUMN pay_run_employee.tax_special IS 'ภาษีส่วนของเงินได้ไม่ประจำ';
COMMENT ON COLUMN pay_run_employee.employer_paid_tax IS 'ภาษีที่บริษัทออกให้';
COMMENT ON COLUMN pay_run_employee.other_deductions IS 'เงินหักอื่น';
COMMENT ON COLUMN pay_run_employee.net_pay IS 'จ่ายสุทธิ';
COMMENT ON COLUMN pay_run_employee.tax_calc IS 'ที่มาของภาษี (ภาษีคำนวณอย่างไร)';
COMMENT ON COLUMN pay_run_employee.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_run_employee.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_run_employee.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_run_employee.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_run_employee.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_run_employee.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_run_employee.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_run_employee_run_employee ON pay_run_employee (run_id, employee_id) WHERE deleted_at IS NULL;

-- pay_run_line: บรรทัดเงินได้/เงินหักของพนักงานในรอบเงินเดือน  [Express: (ใหม่)]
CREATE TABLE pay_run_line (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  run_employee_id uuid NOT NULL,
  item_id uuid NOT NULL,
  qty numeric(18,4),
  rate numeric(18,4),
  multiplier numeric(9,4),
  amount numeric(18,2) NOT NULL,
  source varchar(10) NOT NULL CHECK (source IN ('WAGE','RECUR','MANUAL','IMPORT','SYSTEM','COMMISSION')),
  salesperson_id uuid,
  note varchar(200),
  sort_order integer DEFAULT 0 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE pay_run_line IS 'บรรทัดเงินได้/เงินหักของพนักงานในรอบเงินเดือน | Express: (ใหม่)';
COMMENT ON COLUMN pay_run_line.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_run_line.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_run_line.run_id IS 'รอบเงินเดือน';
COMMENT ON COLUMN pay_run_line.run_employee_id IS 'พนักงานในรอบ';
COMMENT ON COLUMN pay_run_line.item_id IS 'รายการ';
COMMENT ON COLUMN pay_run_line.qty IS 'จำนวน (ชั่วโมง/วัน/นาที)';
COMMENT ON COLUMN pay_run_line.rate IS 'อัตราต่อหน่วย';
COMMENT ON COLUMN pay_run_line.multiplier IS 'ตัวคูณ';
COMMENT ON COLUMN pay_run_line.amount IS 'จำนวนเงิน (บวกเสมอ — ทิศตามรายการ)';
COMMENT ON COLUMN pay_run_line.source IS 'WAGE RECUR MANUAL IMPORT SYSTEM COMMISSION (ค่าคอมฯ ค้างจ่ายที่ดึงเข้ารอบ — ลงบัญชีตัดค่าคอมฯ ค้างจ่าย HANDOFF 230)';
COMMENT ON COLUMN pay_run_line.salesperson_id IS 'พนักงานขายของค่าคอมฯ ที่จ่ายในบรรทัดนี้ (source COMMISSION)';
COMMENT ON COLUMN pay_run_line.note IS 'ที่มา เช่น 16 วัน × 30000 ÷ 30';
COMMENT ON COLUMN pay_run_line.sort_order IS 'ลำดับ';
COMMENT ON COLUMN pay_run_line.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_run_line.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_run_line.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_run_line.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_run_line.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_run_line.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_run_line.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_pay_run_line_run_employee ON pay_run_line (run_employee_id);

-- pay_wht_cert: เลขที่หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) ประจำปีของพนักงาน — ออกครั้งเดียวเก็บถาวร (ยอดคำนวณสดจากรอบเงินเดือนที่บันทึกแล้ว)  [Express: (ใหม่)]
CREATE TABLE pay_wht_cert (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  tax_year smallint NOT NULL,
  book_no varchar(20) NOT NULL,
  run_no integer NOT NULL,
  issue_date date NOT NULL,
  print_count smallint DEFAULT 0 NOT NULL,
  last_printed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE pay_wht_cert IS 'เลขที่หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) ประจำปีของพนักงาน — ออกครั้งเดียวเก็บถาวร (ยอดคำนวณสดจากรอบเงินเดือนที่บันทึกแล้ว) | Express: (ใหม่)';
COMMENT ON COLUMN pay_wht_cert.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_wht_cert.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_wht_cert.employee_id IS 'พนักงาน';
COMMENT ON COLUMN pay_wht_cert.tax_year IS 'ปีภาษี (ค.ศ.)';
COMMENT ON COLUMN pay_wht_cert.book_no IS 'เล่มที่ (ปี พ.ศ. ที่ออก)';
COMMENT ON COLUMN pay_wht_cert.run_no IS 'เลขที่ (ลำดับในเล่ม)';
COMMENT ON COLUMN pay_wht_cert.issue_date IS 'วันที่ออก (31 ธ.ค. หรือวันที่ออกจากงาน)';
COMMENT ON COLUMN pay_wht_cert.print_count IS 'จำนวนครั้งที่พิมพ์';
COMMENT ON COLUMN pay_wht_cert.last_printed_at IS 'พิมพ์ล่าสุด';
COMMENT ON COLUMN pay_wht_cert.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_wht_cert.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_wht_cert.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_wht_cert.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_wht_cert.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_wht_cert.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_wht_cert.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE UNIQUE INDEX uq_pay_wht_cert_employee_tax_year ON pay_wht_cert (employee_id, tax_year) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_pay_wht_cert_company_book_no_run_no ON pay_wht_cert (company_id, book_no, run_no) WHERE deleted_at IS NULL;

-- pay_filing: การยื่นแบบ/นำส่งของระบบเงินเดือน (ภ.ง.ด.1 ภ.ง.ด.1ก ประกันสังคม กองทุนสำรองเลี้ยงชีพ) — นำส่งเงิน = ใบสำคัญจ่าย · ยื่น ภ.ง.ด.1/ประกันสังคมแล้วรอบเงินเดือนของเดือนนั้นแก้ไม่ได้  [Express: (ใหม่)]
CREATE TABLE pay_filing (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  form varchar(10) NOT NULL CHECK (form IN ('PND1','PND1A','SSO','PVD')),
  period date NOT NULL,
  filing_no smallint DEFAULT 0 NOT NULL CHECK (filing_no BETWEEN 0 AND 9),
  branch_id uuid,
  headcount integer DEFAULT 0 NOT NULL,
  base_amount numeric(18,2) DEFAULT 0 NOT NULL,
  amount numeric(18,2) DEFAULT 0 NOT NULL,
  surcharge numeric(18,2) DEFAULT 0 NOT NULL,
  filed_date date NOT NULL,
  receipt_no varchar(60),
  pay_account_id uuid,
  surcharge_account_id uuid,
  journal_id uuid,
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
COMMENT ON TABLE pay_filing IS 'การยื่นแบบ/นำส่งของระบบเงินเดือน (ภ.ง.ด.1 ภ.ง.ด.1ก ประกันสังคม กองทุนสำรองเลี้ยงชีพ) — นำส่งเงิน = ใบสำคัญจ่าย · ยื่น ภ.ง.ด.1/ประกันสังคมแล้วรอบเงินเดือนของเดือนนั้นแก้ไม่ได้ | Express: (ใหม่)';
COMMENT ON COLUMN pay_filing.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN pay_filing.company_id IS 'บริษัท';
COMMENT ON COLUMN pay_filing.form IS 'PND1 PND1A SSO PVD';
COMMENT ON COLUMN pay_filing.period IS 'เดือนภาษี (วันที่ 1) · ภ.ง.ด.1ก = 1 ม.ค. ของปี';
COMMENT ON COLUMN pay_filing.filing_no IS '0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่';
COMMENT ON COLUMN pay_filing.branch_id IS 'สาขาที่ยื่น (ว่าง = รวมทุกสาขา)';
COMMENT ON COLUMN pay_filing.headcount IS 'จำนวนราย';
COMMENT ON COLUMN pay_filing.base_amount IS 'เงินได้/ค่าจ้างรวม';
COMMENT ON COLUMN pay_filing.amount IS 'ภาษี/เงินสมทบที่นำส่ง';
COMMENT ON COLUMN pay_filing.surcharge IS 'เงินเพิ่ม/ค่าปรับ';
COMMENT ON COLUMN pay_filing.filed_date IS 'วันที่ยื่น/นำส่ง';
COMMENT ON COLUMN pay_filing.receipt_no IS 'เลขที่ใบเสร็จ/เลขอ้างอิงการยื่น';
COMMENT ON COLUMN pay_filing.pay_account_id IS 'บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก)';
COMMENT ON COLUMN pay_filing.surcharge_account_id IS 'บัญชีค่าใช้จ่ายเงินเพิ่ม/ค่าปรับ';
COMMENT ON COLUMN pay_filing.journal_id IS 'ใบสำคัญนำส่ง';
COMMENT ON COLUMN pay_filing.status IS 'A=ยื่นแล้ว C=ยกเลิก';
COMMENT ON COLUMN pay_filing.note IS 'หมายเหตุ';
COMMENT ON COLUMN pay_filing.cancel_reason IS 'เหตุผลที่ยกเลิก';
COMMENT ON COLUMN pay_filing.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN pay_filing.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN pay_filing.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN pay_filing.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN pay_filing.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN pay_filing.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN pay_filing.origin_device_id IS 'เครื่องที่สร้างแถวนี้';
CREATE INDEX ix_pay_filing_company_form_period ON pay_filing (company_id, form, period);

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

-- sync_change_log: บันทึกการเปลี่ยนแปลงบนเซิร์ฟเวอร์ (ใช้ให้เครื่องลูกดึงเฉพาะส่วนที่เปลี่ยน)  [Express: (ใหม่)]
CREATE TABLE sync_change_log (
  seq bigserial NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  table_name varchar(40) NOT NULL,
  row_id uuid NOT NULL,
  op char(1) NOT NULL CHECK (op IN ('U','D')),
  row_version bigint NOT NULL,
  changed_at timestamptz DEFAULT now() NOT NULL,
  origin_device_id uuid,
  PRIMARY KEY (seq)
);
COMMENT ON TABLE sync_change_log IS 'บันทึกการเปลี่ยนแปลงบนเซิร์ฟเวอร์ (ใช้ให้เครื่องลูกดึงเฉพาะส่วนที่เปลี่ยน) | Express: (ใหม่)';
COMMENT ON COLUMN sync_change_log.seq IS 'ลำดับเพิ่มขึ้นเรื่อยๆ (PK) — เครื่องลูกจำค่าล่าสุดที่ดึงแล้ว';
COMMENT ON COLUMN sync_change_log.company_id IS 'บริษัท';
COMMENT ON COLUMN sync_change_log.branch_id IS 'สาขา (ใช้กรองว่าเครื่องไหนต้องได้รับ)';
COMMENT ON COLUMN sync_change_log.table_name IS 'ตาราง';
COMMENT ON COLUMN sync_change_log.row_id IS 'แถว';
COMMENT ON COLUMN sync_change_log.op IS 'U=insert/update D=delete(soft)';
COMMENT ON COLUMN sync_change_log.row_version IS 'เวอร์ชันของแถว';
COMMENT ON COLUMN sync_change_log.changed_at IS 'เวลา';
COMMENT ON COLUMN sync_change_log.origin_device_id IS 'เครื่องที่ส่งการเปลี่ยนแปลงมา (ไม่ต้องส่งกลับเครื่องเดิม)';
CREATE INDEX ix_sync_change_log_company_seq ON sync_change_log (company_id, seq);
CREATE INDEX ix_sync_change_log_table_name_row ON sync_change_log (table_name, row_id);

-- sync_inbox: รายการที่เครื่องลูกส่งขึ้นมา (กันประมวลผลซ้ำด้วย idempotency key)  [Express: (ใหม่)]
CREATE TABLE sync_inbox (
  idempotency_key uuid NOT NULL,
  company_id uuid NOT NULL,
  device_id uuid NOT NULL,
  received_at timestamptz DEFAULT now() NOT NULL,
  table_name varchar(40) NOT NULL,
  row_id uuid NOT NULL,
  result varchar(10) NOT NULL,
  message text,
  PRIMARY KEY (idempotency_key)
);
COMMENT ON TABLE sync_inbox IS 'รายการที่เครื่องลูกส่งขึ้นมา (กันประมวลผลซ้ำด้วย idempotency key) | Express: (ใหม่)';
COMMENT ON COLUMN sync_inbox.idempotency_key IS '= sync_outbox.id ของเครื่องลูก (PK)';
COMMENT ON COLUMN sync_inbox.company_id IS 'บริษัท';
COMMENT ON COLUMN sync_inbox.device_id IS 'เครื่อง';
COMMENT ON COLUMN sync_inbox.received_at IS 'เวลาที่รับ';
COMMENT ON COLUMN sync_inbox.table_name IS 'ตาราง';
COMMENT ON COLUMN sync_inbox.row_id IS 'แถว';
COMMENT ON COLUMN sync_inbox.result IS 'APPLIED REJECTED CONFLICT';
COMMENT ON COLUMN sync_inbox.message IS 'เหตุผลถ้าไม่สำเร็จ';

-- sync_conflict: ความขัดแย้งที่ต้องให้คนตัดสิน  [Express: (ใหม่)]
CREATE TABLE sync_conflict (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  table_name varchar(40) NOT NULL,
  row_id uuid NOT NULL,
  device_id uuid,
  server_version bigint,
  client_version bigint,
  client_payload jsonb NOT NULL,
  reason varchar(30) NOT NULL,
  resolution varchar(20),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by uuid,
  updated_at timestamptz DEFAULT now() NOT NULL,
  updated_by uuid,
  row_version bigint DEFAULT 1 NOT NULL,
  deleted_at timestamptz,
  origin_device_id uuid,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sync_conflict IS 'ความขัดแย้งที่ต้องให้คนตัดสิน | Express: (ใหม่)';
COMMENT ON COLUMN sync_conflict.id IS 'รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน)';
COMMENT ON COLUMN sync_conflict.company_id IS 'บริษัท';
COMMENT ON COLUMN sync_conflict.table_name IS 'ตาราง';
COMMENT ON COLUMN sync_conflict.row_id IS 'แถว';
COMMENT ON COLUMN sync_conflict.device_id IS 'เครื่องที่ส่งค่าที่ขัดแย้ง';
COMMENT ON COLUMN sync_conflict.server_version IS 'เวอร์ชันบนเซิร์ฟเวอร์';
COMMENT ON COLUMN sync_conflict.client_version IS 'เวอร์ชันที่เครื่องลูกแก้มาจาก';
COMMENT ON COLUMN sync_conflict.client_payload IS 'ค่าที่เครื่องลูกส่งมา';
COMMENT ON COLUMN sync_conflict.reason IS 'VERSION_MISMATCH PERIOD_LOCKED NEGATIVE_STOCK CREDIT_LIMIT DUPLICATE_NO PERMISSION';
COMMENT ON COLUMN sync_conflict.resolution IS 'KEEP_SERVER KEEP_CLIENT MERGED';
COMMENT ON COLUMN sync_conflict.resolved_by IS 'ผู้ตัดสิน';
COMMENT ON COLUMN sync_conflict.resolved_at IS 'เวลาที่ตัดสิน';
COMMENT ON COLUMN sync_conflict.created_at IS 'เวลาสร้าง';
COMMENT ON COLUMN sync_conflict.created_by IS 'ผู้สร้าง [Express: CREBY]';
COMMENT ON COLUMN sync_conflict.updated_at IS 'เวลาแก้ไขล่าสุด [Express: CHGDAT]';
COMMENT ON COLUMN sync_conflict.updated_by IS 'ผู้แก้ไขล่าสุด [Express: USERID]';
COMMENT ON COLUMN sync_conflict.row_version IS 'เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict)';
COMMENT ON COLUMN sync_conflict.deleted_at IS 'ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ)';
COMMENT ON COLUMN sync_conflict.origin_device_id IS 'เครื่องที่สร้างแถวนี้';

-- sync_outbox: (เครื่องลูก) คิวรายการที่บันทึกตอนออฟไลน์ รอส่งขึ้นเซิร์ฟเวอร์ตามลำดับ  [Express: (ใหม่)]
CREATE TABLE sync_outbox (
  id uuid NOT NULL,
  seq bigint NOT NULL,
  table_name varchar(40) NOT NULL,
  row_id uuid NOT NULL,
  op char(1) NOT NULL,
  base_version bigint,
  payload jsonb NOT NULL,
  tx_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  status varchar(10) DEFAULT 'PENDING' NOT NULL,
  last_error text,
  PRIMARY KEY (id)
);
COMMENT ON TABLE sync_outbox IS '(เครื่องลูก) คิวรายการที่บันทึกตอนออฟไลน์ รอส่งขึ้นเซิร์ฟเวอร์ตามลำดับ | Express: (ใหม่)';
COMMENT ON COLUMN sync_outbox.id IS 'idempotency key (PK)';
COMMENT ON COLUMN sync_outbox.seq IS 'ลำดับในเครื่อง (ส่งตามลำดับนี้)';
COMMENT ON COLUMN sync_outbox.table_name IS 'ตาราง';
COMMENT ON COLUMN sync_outbox.row_id IS 'แถว';
COMMENT ON COLUMN sync_outbox.op IS 'U/D';
COMMENT ON COLUMN sync_outbox.base_version IS 'เวอร์ชันที่แก้มาจาก (ตรวจ conflict)';
COMMENT ON COLUMN sync_outbox.payload IS 'ข้อมูลทั้งแถว';
COMMENT ON COLUMN sync_outbox.tx_id IS 'กลุ่มรายการที่ต้องส่งพร้อมกัน (หัว+บรรทัดของเอกสารเดียว)';
COMMENT ON COLUMN sync_outbox.created_at IS 'เวลาที่บันทึก';
COMMENT ON COLUMN sync_outbox.attempts IS 'จำนวนครั้งที่พยายามส่ง';
COMMENT ON COLUMN sync_outbox.status IS 'PENDING SENT APPLIED REJECTED CONFLICT';
COMMENT ON COLUMN sync_outbox.last_error IS 'ข้อผิดพลาดล่าสุด';

-- sync_state: (เครื่องลูก) สถานะการซิงก์ของเครื่องนี้  [Express: (ใหม่)]
CREATE TABLE sync_state (
  key varchar(40) NOT NULL,
  value text,
  PRIMARY KEY (key)
);
COMMENT ON TABLE sync_state IS '(เครื่องลูก) สถานะการซิงก์ของเครื่องนี้ | Express: (ใหม่)';
COMMENT ON COLUMN sync_state.key IS 'ชื่อค่า เช่น last_pull_seq device_id company_id (PK)';
COMMENT ON COLUMN sync_state.value IS 'ค่า';

-- ---------------------------------------------------------------- Foreign keys
-- DEFERRABLE INITIALLY DEFERRED: ให้รับข้อมูลซิงก์หลายตารางในทรานแซกชันเดียวโดยไม่ต้องเรียงลำดับ
ALTER TABLE sys_package ADD CONSTRAINT fk_sys_package_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_package_created_by ON sys_package (created_by);
ALTER TABLE sys_package ADD CONSTRAINT fk_sys_package_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_package_updated_by ON sys_package (updated_by);
ALTER TABLE sys_tenant ADD CONSTRAINT fk_sys_tenant_package_id FOREIGN KEY (package_id) REFERENCES sys_package(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_package_id ON sys_tenant (package_id);
ALTER TABLE sys_tenant ADD CONSTRAINT fk_sys_tenant_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_created_by ON sys_tenant (created_by);
ALTER TABLE sys_tenant ADD CONSTRAINT fk_sys_tenant_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_updated_by ON sys_tenant (updated_by);
ALTER TABLE sys_tenant_module ADD CONSTRAINT fk_sys_tenant_module_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_module_tenant_id ON sys_tenant_module (tenant_id);
ALTER TABLE sys_tenant_module ADD CONSTRAINT fk_sys_tenant_module_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_module_created_by ON sys_tenant_module (created_by);
ALTER TABLE sys_tenant_module ADD CONSTRAINT fk_sys_tenant_module_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_tenant_module_updated_by ON sys_tenant_module (updated_by);
ALTER TABLE sys_company_move_request ADD CONSTRAINT fk_sys_company_move_request_source_tenant_id FOREIGN KEY (source_tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_move_request_source_tenant_id ON sys_company_move_request (source_tenant_id);
ALTER TABLE sys_company_move_request ADD CONSTRAINT fk_sys_company_move_request_target_tenant_id FOREIGN KEY (target_tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_move_request_target_tenant_id ON sys_company_move_request (target_tenant_id);
ALTER TABLE sys_company_move_request ADD CONSTRAINT fk_sys_company_move_request_decided_by FOREIGN KEY (decided_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_move_request_decided_by ON sys_company_move_request (decided_by);
ALTER TABLE sys_company_move_request ADD CONSTRAINT fk_sys_company_move_request_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_move_request_created_by ON sys_company_move_request (created_by);
ALTER TABLE sys_company_move_request ADD CONSTRAINT fk_sys_company_move_request_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_move_request_updated_by ON sys_company_move_request (updated_by);
ALTER TABLE sys_platform_setting ADD CONSTRAINT fk_sys_platform_setting_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_platform_setting_created_by ON sys_platform_setting (created_by);
ALTER TABLE sys_platform_setting ADD CONSTRAINT fk_sys_platform_setting_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_platform_setting_updated_by ON sys_platform_setting (updated_by);
ALTER TABLE sys_signup ADD CONSTRAINT fk_sys_signup_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_signup_tenant_id ON sys_signup (tenant_id);
ALTER TABLE sys_signup ADD CONSTRAINT fk_sys_signup_decided_by FOREIGN KEY (decided_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_signup_decided_by ON sys_signup (decided_by);
ALTER TABLE sys_signup ADD CONSTRAINT fk_sys_signup_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_signup_created_by ON sys_signup (created_by);
ALTER TABLE sys_signup ADD CONSTRAINT fk_sys_signup_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_signup_updated_by ON sys_signup (updated_by);
ALTER TABLE sys_mail_log ADD CONSTRAINT fk_sys_mail_log_signup_id FOREIGN KEY (signup_id) REFERENCES sys_signup(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mail_log_signup_id ON sys_mail_log (signup_id);
ALTER TABLE sys_mail_log ADD CONSTRAINT fk_sys_mail_log_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mail_log_tenant_id ON sys_mail_log (tenant_id);
ALTER TABLE sys_mail_log ADD CONSTRAINT fk_sys_mail_log_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mail_log_created_by ON sys_mail_log (created_by);
ALTER TABLE sys_mail_log ADD CONSTRAINT fk_sys_mail_log_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mail_log_updated_by ON sys_mail_log (updated_by);
ALTER TABLE sys_company ADD CONSTRAINT fk_sys_company_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_tenant_id ON sys_company (tenant_id);
ALTER TABLE sys_company ADD CONSTRAINT fk_sys_company_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_created_by ON sys_company (created_by);
ALTER TABLE sys_company ADD CONSTRAINT fk_sys_company_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_updated_by ON sys_company (updated_by);
ALTER TABLE sys_branch ADD CONSTRAINT fk_sys_branch_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_branch_company_id ON sys_branch (company_id);
ALTER TABLE sys_branch ADD CONSTRAINT fk_sys_branch_default_warehouse_id FOREIGN KEY (default_warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_branch_default_warehouse_id ON sys_branch (default_warehouse_id);
ALTER TABLE sys_branch ADD CONSTRAINT fk_sys_branch_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_branch_created_by ON sys_branch (created_by);
ALTER TABLE sys_branch ADD CONSTRAINT fk_sys_branch_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_branch_updated_by ON sys_branch (updated_by);
ALTER TABLE sys_address_history ADD CONSTRAINT fk_sys_address_history_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_address_history_company_id ON sys_address_history (company_id);
ALTER TABLE sys_address_history ADD CONSTRAINT fk_sys_address_history_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_address_history_branch_id ON sys_address_history (branch_id);
ALTER TABLE sys_address_history ADD CONSTRAINT fk_sys_address_history_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_address_history_created_by ON sys_address_history (created_by);
ALTER TABLE sys_address_history ADD CONSTRAINT fk_sys_address_history_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_address_history_updated_by ON sys_address_history (updated_by);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_company_id ON sys_vat_registration_history (company_id);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_created_by ON sys_vat_registration_history (created_by);
ALTER TABLE sys_vat_registration_history ADD CONSTRAINT fk_sys_vat_registration_history_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_vat_registration_history_updated_by ON sys_vat_registration_history (updated_by);
ALTER TABLE sys_user ADD CONSTRAINT fk_sys_user_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_tenant_id ON sys_user (tenant_id);
ALTER TABLE sys_user ADD CONSTRAINT fk_sys_user_user_group_id FOREIGN KEY (user_group_id) REFERENCES sys_user_group(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_user_group_id ON sys_user (user_group_id);
ALTER TABLE sys_user ADD CONSTRAINT fk_sys_user_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_created_by ON sys_user (created_by);
ALTER TABLE sys_user ADD CONSTRAINT fk_sys_user_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_updated_by ON sys_user (updated_by);
ALTER TABLE sys_user_security ADD CONSTRAINT fk_sys_user_security_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_security_user_id ON sys_user_security (user_id);
ALTER TABLE sys_user_security ADD CONSTRAINT fk_sys_user_security_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_security_created_by ON sys_user_security (created_by);
ALTER TABLE sys_user_security ADD CONSTRAINT fk_sys_user_security_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_security_updated_by ON sys_user_security (updated_by);
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_user_id ON sys_user_passkey (user_id);
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_created_by ON sys_user_passkey (created_by);
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_updated_by ON sys_user_passkey (updated_by);
ALTER TABLE sys_user_invite ADD CONSTRAINT fk_sys_user_invite_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_invite_user_id ON sys_user_invite (user_id);
ALTER TABLE sys_user_invite ADD CONSTRAINT fk_sys_user_invite_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_invite_tenant_id ON sys_user_invite (tenant_id);
ALTER TABLE sys_user_invite ADD CONSTRAINT fk_sys_user_invite_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_invite_created_by ON sys_user_invite (created_by);
ALTER TABLE sys_user_invite ADD CONSTRAINT fk_sys_user_invite_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_invite_updated_by ON sys_user_invite (updated_by);
ALTER TABLE sys_session ADD CONSTRAINT fk_sys_session_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_session_user_id ON sys_session (user_id);
ALTER TABLE sys_session ADD CONSTRAINT fk_sys_session_current_company_id FOREIGN KEY (current_company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_session_current_company_id ON sys_session (current_company_id);
ALTER TABLE sys_session ADD CONSTRAINT fk_sys_session_current_branch_id FOREIGN KEY (current_branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_session_current_branch_id ON sys_session (current_branch_id);
ALTER TABLE sys_session ADD CONSTRAINT fk_sys_session_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_session_created_by ON sys_session (created_by);
ALTER TABLE sys_session ADD CONSTRAINT fk_sys_session_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_session_updated_by ON sys_session (updated_by);
ALTER TABLE sys_user_group ADD CONSTRAINT fk_sys_user_group_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_group_tenant_id ON sys_user_group (tenant_id);
ALTER TABLE sys_user_group ADD CONSTRAINT fk_sys_user_group_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_group_created_by ON sys_user_group (created_by);
ALTER TABLE sys_user_group ADD CONSTRAINT fk_sys_user_group_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_group_updated_by ON sys_user_group (updated_by);
ALTER TABLE sys_user_company ADD CONSTRAINT fk_sys_user_company_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_company_company_id ON sys_user_company (company_id);
ALTER TABLE sys_user_company ADD CONSTRAINT fk_sys_user_company_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_company_user_id ON sys_user_company (user_id);
ALTER TABLE sys_user_company ADD CONSTRAINT fk_sys_user_company_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_company_branch_id ON sys_user_company (branch_id);
ALTER TABLE sys_user_company ADD CONSTRAINT fk_sys_user_company_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_company_created_by ON sys_user_company (created_by);
ALTER TABLE sys_user_company ADD CONSTRAINT fk_sys_user_company_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_company_updated_by ON sys_user_company (updated_by);
ALTER TABLE sys_menu ADD CONSTRAINT fk_sys_menu_parent_id FOREIGN KEY (parent_id) REFERENCES sys_menu(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_menu_parent_id ON sys_menu (parent_id);
ALTER TABLE sys_menu ADD CONSTRAINT fk_sys_menu_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_menu_created_by ON sys_menu (created_by);
ALTER TABLE sys_menu ADD CONSTRAINT fk_sys_menu_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_menu_updated_by ON sys_menu (updated_by);
ALTER TABLE sys_permission ADD CONSTRAINT fk_sys_permission_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_permission_company_id ON sys_permission (company_id);
ALTER TABLE sys_permission ADD CONSTRAINT fk_sys_permission_menu_id FOREIGN KEY (menu_id) REFERENCES sys_menu(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_permission_menu_id ON sys_permission (menu_id);
ALTER TABLE sys_permission ADD CONSTRAINT fk_sys_permission_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_permission_created_by ON sys_permission (created_by);
ALTER TABLE sys_permission ADD CONSTRAINT fk_sys_permission_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_permission_updated_by ON sys_permission (updated_by);
ALTER TABLE sys_device ADD CONSTRAINT fk_sys_device_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_device_company_id ON sys_device (company_id);
ALTER TABLE sys_device ADD CONSTRAINT fk_sys_device_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_device_branch_id ON sys_device (branch_id);
ALTER TABLE sys_device ADD CONSTRAINT fk_sys_device_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_device_created_by ON sys_device (created_by);
ALTER TABLE sys_device ADD CONSTRAINT fk_sys_device_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_device_updated_by ON sys_device (updated_by);
ALTER TABLE sys_setting ADD CONSTRAINT fk_sys_setting_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_company_id ON sys_setting (company_id);
ALTER TABLE sys_setting ADD CONSTRAINT fk_sys_setting_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_branch_id ON sys_setting (branch_id);
ALTER TABLE sys_setting ADD CONSTRAINT fk_sys_setting_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_created_by ON sys_setting (created_by);
ALTER TABLE sys_setting ADD CONSTRAINT fk_sys_setting_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_updated_by ON sys_setting (updated_by);
ALTER TABLE sys_setting_def ADD CONSTRAINT fk_sys_setting_def_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_def_created_by ON sys_setting_def (created_by);
ALTER TABLE sys_setting_def ADD CONSTRAINT fk_sys_setting_def_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_setting_def_updated_by ON sys_setting_def (updated_by);
ALTER TABLE sys_activity_log ADD CONSTRAINT fk_sys_activity_log_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_activity_log_company_id ON sys_activity_log (company_id);
ALTER TABLE sys_activity_log ADD CONSTRAINT fk_sys_activity_log_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_activity_log_user_id ON sys_activity_log (user_id);
ALTER TABLE sys_activity_log ADD CONSTRAINT fk_sys_activity_log_auth_user_id FOREIGN KEY (auth_user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_activity_log_auth_user_id ON sys_activity_log (auth_user_id);
ALTER TABLE sys_activity_log ADD CONSTRAINT fk_sys_activity_log_device_id FOREIGN KEY (device_id) REFERENCES sys_device(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_activity_log_device_id ON sys_activity_log (device_id);
ALTER TABLE sys_print_form ADD CONSTRAINT fk_sys_print_form_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_print_form_company_id ON sys_print_form (company_id);
ALTER TABLE sys_print_form ADD CONSTRAINT fk_sys_print_form_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_print_form_created_by ON sys_print_form (created_by);
ALTER TABLE sys_print_form ADD CONSTRAINT fk_sys_print_form_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_print_form_updated_by ON sys_print_form (updated_by);
ALTER TABLE sys_company_image ADD CONSTRAINT fk_sys_company_image_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_image_company_id ON sys_company_image (company_id);
ALTER TABLE sys_company_image ADD CONSTRAINT fk_sys_company_image_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_image_created_by ON sys_company_image (created_by);
ALTER TABLE sys_company_image ADD CONSTRAINT fk_sys_company_image_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_company_image_updated_by ON sys_company_image (updated_by);
ALTER TABLE sys_report_custom ADD CONSTRAINT fk_sys_report_custom_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_report_custom_company_id ON sys_report_custom (company_id);
ALTER TABLE sys_report_custom ADD CONSTRAINT fk_sys_report_custom_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_report_custom_created_by ON sys_report_custom (created_by);
ALTER TABLE sys_report_custom ADD CONSTRAINT fk_sys_report_custom_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_report_custom_updated_by ON sys_report_custom (updated_by);
ALTER TABLE sys_api_key ADD CONSTRAINT fk_sys_api_key_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_api_key_company_id ON sys_api_key (company_id);
ALTER TABLE sys_api_key ADD CONSTRAINT fk_sys_api_key_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_api_key_user_id ON sys_api_key (user_id);
ALTER TABLE sys_api_key ADD CONSTRAINT fk_sys_api_key_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_api_key_created_by ON sys_api_key (created_by);
ALTER TABLE sys_api_key ADD CONSTRAINT fk_sys_api_key_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_api_key_updated_by ON sys_api_key (updated_by);
ALTER TABLE sys_mcp_client ADD CONSTRAINT fk_sys_mcp_client_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_client_created_by ON sys_mcp_client (created_by);
ALTER TABLE sys_mcp_client ADD CONSTRAINT fk_sys_mcp_client_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_client_updated_by ON sys_mcp_client (updated_by);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_company_id ON sys_mcp_grant (company_id);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_user_id ON sys_mcp_grant (user_id);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_client_ref FOREIGN KEY (client_ref) REFERENCES sys_mcp_client(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_client_ref ON sys_mcp_grant (client_ref);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_revoked_by FOREIGN KEY (revoked_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_revoked_by ON sys_mcp_grant (revoked_by);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_created_by ON sys_mcp_grant (created_by);
ALTER TABLE sys_mcp_grant ADD CONSTRAINT fk_sys_mcp_grant_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_mcp_grant_updated_by ON sys_mcp_grant (updated_by);
ALTER TABLE sys_pdpa_request ADD CONSTRAINT fk_sys_pdpa_request_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_pdpa_request_company_id ON sys_pdpa_request (company_id);
ALTER TABLE sys_pdpa_request ADD CONSTRAINT fk_sys_pdpa_request_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_pdpa_request_created_by ON sys_pdpa_request (created_by);
ALTER TABLE sys_pdpa_request ADD CONSTRAINT fk_sys_pdpa_request_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_pdpa_request_updated_by ON sys_pdpa_request (updated_by);
ALTER TABLE sys_secret ADD CONSTRAINT fk_sys_secret_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_secret_company_id ON sys_secret (company_id);
ALTER TABLE sys_secret ADD CONSTRAINT fk_sys_secret_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_secret_created_by ON sys_secret (created_by);
ALTER TABLE sys_secret ADD CONSTRAINT fk_sys_secret_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_secret_updated_by ON sys_secret (updated_by);
ALTER TABLE sys_source_status ADD CONSTRAINT fk_sys_source_status_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_source_status_company_id ON sys_source_status (company_id);
ALTER TABLE sys_source_status ADD CONSTRAINT fk_sys_source_status_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_source_status_created_by ON sys_source_status (created_by);
ALTER TABLE sys_source_status ADD CONSTRAINT fk_sys_source_status_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_source_status_updated_by ON sys_source_status (updated_by);
ALTER TABLE sys_ai_usage ADD CONSTRAINT fk_sys_ai_usage_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_usage_company_id ON sys_ai_usage (company_id);
ALTER TABLE sys_ai_usage ADD CONSTRAINT fk_sys_ai_usage_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_usage_user_id ON sys_ai_usage (user_id);
ALTER TABLE sys_ai_usage ADD CONSTRAINT fk_sys_ai_usage_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_usage_created_by ON sys_ai_usage (created_by);
ALTER TABLE sys_ai_usage ADD CONSTRAINT fk_sys_ai_usage_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_usage_updated_by ON sys_ai_usage (updated_by);
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_tenant_id FOREIGN KEY (tenant_id) REFERENCES sys_tenant(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_tenant_id ON sys_ai_topup (tenant_id);
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_created_by ON sys_ai_topup (created_by);
ALTER TABLE sys_ai_topup ADD CONSTRAINT fk_sys_ai_topup_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_ai_topup_updated_by ON sys_ai_topup (updated_by);
ALTER TABLE gl_fiscal_year ADD CONSTRAINT fk_gl_fiscal_year_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fiscal_year_company_id ON gl_fiscal_year (company_id);
ALTER TABLE gl_fiscal_year ADD CONSTRAINT fk_gl_fiscal_year_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fiscal_year_created_by ON gl_fiscal_year (created_by);
ALTER TABLE gl_fiscal_year ADD CONSTRAINT fk_gl_fiscal_year_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fiscal_year_updated_by ON gl_fiscal_year (updated_by);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_company_id ON gl_period (company_id);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_fiscal_year_id FOREIGN KEY (fiscal_year_id) REFERENCES gl_fiscal_year(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_fiscal_year_id ON gl_period (fiscal_year_id);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_locked_by FOREIGN KEY (locked_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_locked_by ON gl_period (locked_by);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_closed_by FOREIGN KEY (closed_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_closed_by ON gl_period (closed_by);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_created_by ON gl_period (created_by);
ALTER TABLE gl_period ADD CONSTRAINT fk_gl_period_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_period_updated_by ON gl_period (updated_by);
ALTER TABLE gl_account ADD CONSTRAINT fk_gl_account_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_company_id ON gl_account (company_id);
ALTER TABLE gl_account ADD CONSTRAINT fk_gl_account_parent_id FOREIGN KEY (parent_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_parent_id ON gl_account (parent_id);
ALTER TABLE gl_account ADD CONSTRAINT fk_gl_account_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_created_by ON gl_account (created_by);
ALTER TABLE gl_account ADD CONSTRAINT fk_gl_account_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_updated_by ON gl_account (updated_by);
ALTER TABLE gl_journal_book ADD CONSTRAINT fk_gl_journal_book_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_book_company_id ON gl_journal_book (company_id);
ALTER TABLE gl_journal_book ADD CONSTRAINT fk_gl_journal_book_template_id FOREIGN KEY (template_id) REFERENCES gl_template(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_book_template_id ON gl_journal_book (template_id);
ALTER TABLE gl_journal_book ADD CONSTRAINT fk_gl_journal_book_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_book_created_by ON gl_journal_book (created_by);
ALTER TABLE gl_journal_book ADD CONSTRAINT fk_gl_journal_book_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_book_updated_by ON gl_journal_book (updated_by);
ALTER TABLE gl_default_account ADD CONSTRAINT fk_gl_default_account_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_default_account_company_id ON gl_default_account (company_id);
ALTER TABLE gl_default_account ADD CONSTRAINT fk_gl_default_account_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_default_account_account_id ON gl_default_account (account_id);
ALTER TABLE gl_default_account ADD CONSTRAINT fk_gl_default_account_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_default_account_created_by ON gl_default_account (created_by);
ALTER TABLE gl_default_account ADD CONSTRAINT fk_gl_default_account_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_default_account_updated_by ON gl_default_account (updated_by);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_company_id ON gl_account_rule (company_id);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_account_id ON gl_account_rule (account_id);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_created_by ON gl_account_rule (created_by);
ALTER TABLE gl_account_rule ADD CONSTRAINT fk_gl_account_rule_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_account_rule_updated_by ON gl_account_rule (updated_by);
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
ALTER TABLE gl_journal_route ADD CONSTRAINT fk_gl_journal_route_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_route_company_id ON gl_journal_route (company_id);
ALTER TABLE gl_journal_route ADD CONSTRAINT fk_gl_journal_route_journal_book_id FOREIGN KEY (journal_book_id) REFERENCES gl_journal_book(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_route_journal_book_id ON gl_journal_route (journal_book_id);
ALTER TABLE gl_journal_route ADD CONSTRAINT fk_gl_journal_route_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_route_created_by ON gl_journal_route (created_by);
ALTER TABLE gl_journal_route ADD CONSTRAINT fk_gl_journal_route_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_route_updated_by ON gl_journal_route (updated_by);
ALTER TABLE gl_posting_rule ADD CONSTRAINT fk_gl_posting_rule_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_posting_rule_company_id ON gl_posting_rule (company_id);
ALTER TABLE gl_posting_rule ADD CONSTRAINT fk_gl_posting_rule_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_posting_rule_created_by ON gl_posting_rule (created_by);
ALTER TABLE gl_posting_rule ADD CONSTRAINT fk_gl_posting_rule_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_posting_rule_updated_by ON gl_posting_rule (updated_by);
ALTER TABLE gl_template ADD CONSTRAINT fk_gl_template_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_company_id ON gl_template (company_id);
ALTER TABLE gl_template ADD CONSTRAINT fk_gl_template_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_created_by ON gl_template (created_by);
ALTER TABLE gl_template ADD CONSTRAINT fk_gl_template_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_updated_by ON gl_template (updated_by);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_company_id ON gl_template_line (company_id);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_template_id FOREIGN KEY (template_id) REFERENCES gl_template(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_template_id ON gl_template_line (template_id);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_account_id ON gl_template_line (account_id);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_department_id ON gl_template_line (department_id);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_created_by ON gl_template_line (created_by);
ALTER TABLE gl_template_line ADD CONSTRAINT fk_gl_template_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_template_line_updated_by ON gl_template_line (updated_by);
ALTER TABLE md_lookup_type ADD CONSTRAINT fk_md_lookup_type_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_lookup_type_created_by ON md_lookup_type (created_by);
ALTER TABLE md_lookup_type ADD CONSTRAINT fk_md_lookup_type_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_lookup_type_updated_by ON md_lookup_type (updated_by);
ALTER TABLE md_lookup ADD CONSTRAINT fk_md_lookup_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_lookup_company_id ON md_lookup (company_id);
ALTER TABLE md_lookup ADD CONSTRAINT fk_md_lookup_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_lookup_created_by ON md_lookup (created_by);
ALTER TABLE md_lookup ADD CONSTRAINT fk_md_lookup_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_lookup_updated_by ON md_lookup (updated_by);
ALTER TABLE md_unit ADD CONSTRAINT fk_md_unit_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_unit_company_id ON md_unit (company_id);
ALTER TABLE md_unit ADD CONSTRAINT fk_md_unit_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_unit_created_by ON md_unit (created_by);
ALTER TABLE md_unit ADD CONSTRAINT fk_md_unit_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_unit_updated_by ON md_unit (updated_by);
ALTER TABLE md_warehouse ADD CONSTRAINT fk_md_warehouse_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_warehouse_company_id ON md_warehouse (company_id);
ALTER TABLE md_warehouse ADD CONSTRAINT fk_md_warehouse_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_warehouse_branch_id ON md_warehouse (branch_id);
ALTER TABLE md_warehouse ADD CONSTRAINT fk_md_warehouse_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_warehouse_created_by ON md_warehouse (created_by);
ALTER TABLE md_warehouse ADD CONSTRAINT fk_md_warehouse_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_warehouse_updated_by ON md_warehouse (updated_by);
ALTER TABLE md_department ADD CONSTRAINT fk_md_department_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_department_company_id ON md_department (company_id);
ALTER TABLE md_department ADD CONSTRAINT fk_md_department_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_department_created_by ON md_department (created_by);
ALTER TABLE md_department ADD CONSTRAINT fk_md_department_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_department_updated_by ON md_department (updated_by);
ALTER TABLE md_bank ADD CONSTRAINT fk_md_bank_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_company_id ON md_bank (company_id);
ALTER TABLE md_bank ADD CONSTRAINT fk_md_bank_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_created_by ON md_bank (created_by);
ALTER TABLE md_bank ADD CONSTRAINT fk_md_bank_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_updated_by ON md_bank (updated_by);
ALTER TABLE md_project ADD CONSTRAINT fk_md_project_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_company_id ON md_project (company_id);
ALTER TABLE md_project ADD CONSTRAINT fk_md_project_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_customer_id ON md_project (customer_id);
ALTER TABLE md_project ADD CONSTRAINT fk_md_project_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_created_by ON md_project (created_by);
ALTER TABLE md_project ADD CONSTRAINT fk_md_project_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_updated_by ON md_project (updated_by);
ALTER TABLE md_project_budget ADD CONSTRAINT fk_md_project_budget_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_budget_company_id ON md_project_budget (company_id);
ALTER TABLE md_project_budget ADD CONSTRAINT fk_md_project_budget_project_id FOREIGN KEY (project_id) REFERENCES md_project(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_budget_project_id ON md_project_budget (project_id);
ALTER TABLE md_project_budget ADD CONSTRAINT fk_md_project_budget_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_budget_account_id ON md_project_budget (account_id);
ALTER TABLE md_project_budget ADD CONSTRAINT fk_md_project_budget_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_budget_created_by ON md_project_budget (created_by);
ALTER TABLE md_project_budget ADD CONSTRAINT fk_md_project_budget_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_project_budget_updated_by ON md_project_budget (updated_by);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_company_id ON md_item_account_group (company_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_inventory_account_id FOREIGN KEY (inventory_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_inventory_account_id ON md_item_account_group (inventory_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_cogs_account_id FOREIGN KEY (cogs_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_cogs_account_id ON md_item_account_group (cogs_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_sales_account_id FOREIGN KEY (sales_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_sales_account_id ON md_item_account_group (sales_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_sales_return_account_id FOREIGN KEY (sales_return_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_sales_return_account_id ON md_item_account_group (sales_return_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_purchase_account_id FOREIGN KEY (purchase_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_purchase_account_id ON md_item_account_group (purchase_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_purchase_return_account_id FOREIGN KEY (purchase_return_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_purchase_return_account_id ON md_item_account_group (purchase_return_account_id);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_created_by ON md_item_account_group (created_by);
ALTER TABLE md_item_account_group ADD CONSTRAINT fk_md_item_account_group_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_updated_by ON md_item_account_group (updated_by);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_company_id ON md_item (company_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_account_group_id FOREIGN KEY (account_group_id) REFERENCES md_item_account_group(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_account_group_id ON md_item (account_group_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_base_unit_id ON md_item (base_unit_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_count_unit_id FOREIGN KEY (count_unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_count_unit_id ON md_item (count_unit_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_purchase_unit_id FOREIGN KEY (purchase_unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_purchase_unit_id ON md_item (purchase_unit_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_sales_unit_id FOREIGN KEY (sales_unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_sales_unit_id ON md_item (sales_unit_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_default_supplier_id FOREIGN KEY (default_supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_default_supplier_id ON md_item (default_supplier_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_substitute_item_id FOREIGN KEY (substitute_item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_substitute_item_id ON md_item (substitute_item_id);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_created_by ON md_item (created_by);
ALTER TABLE md_item ADD CONSTRAINT fk_md_item_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_updated_by ON md_item (updated_by);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_company_id ON md_item_bom (company_id);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_parent_item_id FOREIGN KEY (parent_item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_parent_item_id ON md_item_bom (parent_item_id);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_component_item_id FOREIGN KEY (component_item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_component_item_id ON md_item_bom (component_item_id);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_warehouse_id ON md_item_bom (warehouse_id);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_created_by ON md_item_bom (created_by);
ALTER TABLE md_item_bom ADD CONSTRAINT fk_md_item_bom_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_bom_updated_by ON md_item_bom (updated_by);
ALTER TABLE md_item_price_break ADD CONSTRAINT fk_md_item_price_break_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_price_break_company_id ON md_item_price_break (company_id);
ALTER TABLE md_item_price_break ADD CONSTRAINT fk_md_item_price_break_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_price_break_item_id ON md_item_price_break (item_id);
ALTER TABLE md_item_price_break ADD CONSTRAINT fk_md_item_price_break_unit_id FOREIGN KEY (unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_price_break_unit_id ON md_item_price_break (unit_id);
ALTER TABLE md_item_price_break ADD CONSTRAINT fk_md_item_price_break_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_price_break_created_by ON md_item_price_break (created_by);
ALTER TABLE md_item_price_break ADD CONSTRAINT fk_md_item_price_break_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_price_break_updated_by ON md_item_price_break (updated_by);
ALTER TABLE md_item_reorder ADD CONSTRAINT fk_md_item_reorder_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_reorder_company_id ON md_item_reorder (company_id);
ALTER TABLE md_item_reorder ADD CONSTRAINT fk_md_item_reorder_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_reorder_item_id ON md_item_reorder (item_id);
ALTER TABLE md_item_reorder ADD CONSTRAINT fk_md_item_reorder_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_reorder_warehouse_id ON md_item_reorder (warehouse_id);
ALTER TABLE md_item_reorder ADD CONSTRAINT fk_md_item_reorder_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_reorder_created_by ON md_item_reorder (created_by);
ALTER TABLE md_item_reorder ADD CONSTRAINT fk_md_item_reorder_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_reorder_updated_by ON md_item_reorder (updated_by);
ALTER TABLE md_item_image ADD CONSTRAINT fk_md_item_image_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_image_company_id ON md_item_image (company_id);
ALTER TABLE md_item_image ADD CONSTRAINT fk_md_item_image_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_image_item_id ON md_item_image (item_id);
ALTER TABLE md_item_image ADD CONSTRAINT fk_md_item_image_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_image_created_by ON md_item_image (created_by);
ALTER TABLE md_item_image ADD CONSTRAINT fk_md_item_image_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_item_image_updated_by ON md_item_image (updated_by);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_company_id ON md_customer (company_id);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_salesperson_id ON md_customer (salesperson_id);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_ar_account_id FOREIGN KEY (ar_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_ar_account_id ON md_customer (ar_account_id);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_payer_id FOREIGN KEY (payer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_payer_id ON md_customer (payer_id);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_created_by ON md_customer (created_by);
ALTER TABLE md_customer ADD CONSTRAINT fk_md_customer_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_updated_by ON md_customer (updated_by);
ALTER TABLE md_customer_ship_to ADD CONSTRAINT fk_md_customer_ship_to_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_ship_to_company_id ON md_customer_ship_to (company_id);
ALTER TABLE md_customer_ship_to ADD CONSTRAINT fk_md_customer_ship_to_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_ship_to_customer_id ON md_customer_ship_to (customer_id);
ALTER TABLE md_customer_ship_to ADD CONSTRAINT fk_md_customer_ship_to_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_ship_to_created_by ON md_customer_ship_to (created_by);
ALTER TABLE md_customer_ship_to ADD CONSTRAINT fk_md_customer_ship_to_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_ship_to_updated_by ON md_customer_ship_to (updated_by);
ALTER TABLE md_customer_branch ADD CONSTRAINT fk_md_customer_branch_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_branch_company_id ON md_customer_branch (company_id);
ALTER TABLE md_customer_branch ADD CONSTRAINT fk_md_customer_branch_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_branch_customer_id ON md_customer_branch (customer_id);
ALTER TABLE md_customer_branch ADD CONSTRAINT fk_md_customer_branch_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_branch_created_by ON md_customer_branch (created_by);
ALTER TABLE md_customer_branch ADD CONSTRAINT fk_md_customer_branch_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_customer_branch_updated_by ON md_customer_branch (updated_by);
ALTER TABLE md_supplier ADD CONSTRAINT fk_md_supplier_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_company_id ON md_supplier (company_id);
ALTER TABLE md_supplier ADD CONSTRAINT fk_md_supplier_ap_account_id FOREIGN KEY (ap_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_ap_account_id ON md_supplier (ap_account_id);
ALTER TABLE md_supplier ADD CONSTRAINT fk_md_supplier_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_created_by ON md_supplier (created_by);
ALTER TABLE md_supplier ADD CONSTRAINT fk_md_supplier_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_updated_by ON md_supplier (updated_by);
ALTER TABLE md_supplier_branch ADD CONSTRAINT fk_md_supplier_branch_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_branch_company_id ON md_supplier_branch (company_id);
ALTER TABLE md_supplier_branch ADD CONSTRAINT fk_md_supplier_branch_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_branch_supplier_id ON md_supplier_branch (supplier_id);
ALTER TABLE md_supplier_branch ADD CONSTRAINT fk_md_supplier_branch_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_branch_created_by ON md_supplier_branch (created_by);
ALTER TABLE md_supplier_branch ADD CONSTRAINT fk_md_supplier_branch_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_branch_updated_by ON md_supplier_branch (updated_by);
ALTER TABLE md_party_contact ADD CONSTRAINT fk_md_party_contact_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_party_contact_company_id ON md_party_contact (company_id);
ALTER TABLE md_party_contact ADD CONSTRAINT fk_md_party_contact_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_party_contact_created_by ON md_party_contact (created_by);
ALTER TABLE md_party_contact ADD CONSTRAINT fk_md_party_contact_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_party_contact_updated_by ON md_party_contact (updated_by);
ALTER TABLE md_supplier_bank ADD CONSTRAINT fk_md_supplier_bank_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_bank_company_id ON md_supplier_bank (company_id);
ALTER TABLE md_supplier_bank ADD CONSTRAINT fk_md_supplier_bank_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_bank_supplier_id ON md_supplier_bank (supplier_id);
ALTER TABLE md_supplier_bank ADD CONSTRAINT fk_md_supplier_bank_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_bank_created_by ON md_supplier_bank (created_by);
ALTER TABLE md_supplier_bank ADD CONSTRAINT fk_md_supplier_bank_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_supplier_bank_updated_by ON md_supplier_bank (updated_by);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_company_id ON md_salesperson (company_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_employee_id ON md_salesperson (employee_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_supplier_id ON md_salesperson (supplier_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_commission_scheme_id FOREIGN KEY (commission_scheme_id) REFERENCES md_commission_scheme(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_commission_scheme_id ON md_salesperson (commission_scheme_id);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_created_by ON md_salesperson (created_by);
ALTER TABLE md_salesperson ADD CONSTRAINT fk_md_salesperson_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_salesperson_updated_by ON md_salesperson (updated_by);
ALTER TABLE md_sales_target ADD CONSTRAINT fk_md_sales_target_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_sales_target_company_id ON md_sales_target (company_id);
ALTER TABLE md_sales_target ADD CONSTRAINT fk_md_sales_target_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_sales_target_salesperson_id ON md_sales_target (salesperson_id);
ALTER TABLE md_sales_target ADD CONSTRAINT fk_md_sales_target_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_sales_target_period_id ON md_sales_target (period_id);
ALTER TABLE md_sales_target ADD CONSTRAINT fk_md_sales_target_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_sales_target_created_by ON md_sales_target (created_by);
ALTER TABLE md_sales_target ADD CONSTRAINT fk_md_sales_target_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_sales_target_updated_by ON md_sales_target (updated_by);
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
ALTER TABLE md_bank_account ADD CONSTRAINT fk_md_bank_account_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_account_company_id ON md_bank_account (company_id);
ALTER TABLE md_bank_account ADD CONSTRAINT fk_md_bank_account_bank_id FOREIGN KEY (bank_id) REFERENCES md_bank(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_account_bank_id ON md_bank_account (bank_id);
ALTER TABLE md_bank_account ADD CONSTRAINT fk_md_bank_account_gl_account_id FOREIGN KEY (gl_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_account_gl_account_id ON md_bank_account (gl_account_id);
ALTER TABLE md_bank_account ADD CONSTRAINT fk_md_bank_account_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_account_created_by ON md_bank_account (created_by);
ALTER TABLE md_bank_account ADD CONSTRAINT fk_md_bank_account_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_bank_account_updated_by ON md_bank_account (updated_by);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_company_id ON md_doc_type (company_id);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_journal_book_id FOREIGN KEY (journal_book_id) REFERENCES gl_journal_book(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_journal_book_id ON md_doc_type (journal_book_id);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_department_id ON md_doc_type (department_id);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_warehouse_id ON md_doc_type (warehouse_id);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_charge_supplier_id FOREIGN KEY (charge_supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_supplier_id ON md_doc_type (charge_supplier_id);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_created_by ON md_doc_type (created_by);
ALTER TABLE md_doc_type ADD CONSTRAINT fk_md_doc_type_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_updated_by ON md_doc_type (updated_by);
ALTER TABLE md_doc_type_account ADD CONSTRAINT fk_md_doc_type_account_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_account_company_id ON md_doc_type_account (company_id);
ALTER TABLE md_doc_type_account ADD CONSTRAINT fk_md_doc_type_account_doc_type_id FOREIGN KEY (doc_type_id) REFERENCES md_doc_type(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_account_doc_type_id ON md_doc_type_account (doc_type_id);
ALTER TABLE md_doc_type_account ADD CONSTRAINT fk_md_doc_type_account_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_account_account_id ON md_doc_type_account (account_id);
ALTER TABLE md_doc_type_account ADD CONSTRAINT fk_md_doc_type_account_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_account_created_by ON md_doc_type_account (created_by);
ALTER TABLE md_doc_type_account ADD CONSTRAINT fk_md_doc_type_account_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_account_updated_by ON md_doc_type_account (updated_by);
ALTER TABLE md_doc_type_charge ADD CONSTRAINT fk_md_doc_type_charge_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_company_id ON md_doc_type_charge (company_id);
ALTER TABLE md_doc_type_charge ADD CONSTRAINT fk_md_doc_type_charge_doc_type_id FOREIGN KEY (doc_type_id) REFERENCES md_doc_type(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_doc_type_id ON md_doc_type_charge (doc_type_id);
ALTER TABLE md_doc_type_charge ADD CONSTRAINT fk_md_doc_type_charge_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_account_id ON md_doc_type_charge (account_id);
ALTER TABLE md_doc_type_charge ADD CONSTRAINT fk_md_doc_type_charge_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_created_by ON md_doc_type_charge (created_by);
ALTER TABLE md_doc_type_charge ADD CONSTRAINT fk_md_doc_type_charge_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_type_charge_updated_by ON md_doc_type_charge (updated_by);
ALTER TABLE md_payment_method ADD CONSTRAINT fk_md_payment_method_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_payment_method_company_id ON md_payment_method (company_id);
ALTER TABLE md_payment_method ADD CONSTRAINT fk_md_payment_method_gl_account_id FOREIGN KEY (gl_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_payment_method_gl_account_id ON md_payment_method (gl_account_id);
ALTER TABLE md_payment_method ADD CONSTRAINT fk_md_payment_method_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_payment_method_bank_account_id ON md_payment_method (bank_account_id);
ALTER TABLE md_payment_method ADD CONSTRAINT fk_md_payment_method_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_payment_method_created_by ON md_payment_method (created_by);
ALTER TABLE md_payment_method ADD CONSTRAINT fk_md_payment_method_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_payment_method_updated_by ON md_payment_method (updated_by);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_company_id ON md_doc_number_block (company_id);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_doc_type_id FOREIGN KEY (doc_type_id) REFERENCES md_doc_type(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_doc_type_id ON md_doc_number_block (doc_type_id);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_branch_id ON md_doc_number_block (branch_id);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_device_id FOREIGN KEY (device_id) REFERENCES sys_device(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_device_id ON md_doc_number_block (device_id);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_created_by ON md_doc_number_block (created_by);
ALTER TABLE md_doc_number_block ADD CONSTRAINT fk_md_doc_number_block_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_doc_number_block_updated_by ON md_doc_number_block (updated_by);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_company_id ON doc_header (company_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_branch_id ON doc_header (branch_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_doc_type_id FOREIGN KEY (doc_type_id) REFERENCES md_doc_type(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_doc_type_id ON doc_header (doc_type_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_period_id ON doc_header (period_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_customer_id ON doc_header (customer_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_supplier_id ON doc_header (supplier_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_bill_to_customer_id FOREIGN KEY (bill_to_customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_bill_to_customer_id ON doc_header (bill_to_customer_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_ship_to_id FOREIGN KEY (ship_to_id) REFERENCES md_customer_ship_to(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_ship_to_id ON doc_header (ship_to_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_salesperson_id ON doc_header (salesperson_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_department_id ON doc_header (department_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_project_id FOREIGN KEY (project_id) REFERENCES md_project(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_project_id ON doc_header (project_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_warehouse_id ON doc_header (warehouse_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_to_warehouse_id FOREIGN KEY (to_warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_to_warehouse_id ON doc_header (to_warehouse_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_bank_account_id ON doc_header (bank_account_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_to_bank_account_id FOREIGN KEY (to_bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_to_bank_account_id ON doc_header (to_bank_account_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_vat_period_id FOREIGN KEY (vat_period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_vat_period_id ON doc_header (vat_period_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_opening_offset_account_id FOREIGN KEY (opening_offset_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_opening_offset_account_id ON doc_header (opening_offset_account_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_payer_employee_id FOREIGN KEY (payer_employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_payer_employee_id ON doc_header (payer_employee_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_journal_id ON doc_header (journal_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_approved_by FOREIGN KEY (approved_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_approved_by ON doc_header (approved_by);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_auth_user_id FOREIGN KEY (auth_user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_auth_user_id ON doc_header (auth_user_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_last_printed_by FOREIGN KEY (last_printed_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_last_printed_by ON doc_header (last_printed_by);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_device_id FOREIGN KEY (device_id) REFERENCES sys_device(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_device_id ON doc_header (device_id);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_created_by ON doc_header (created_by);
ALTER TABLE doc_header ADD CONSTRAINT fk_doc_header_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_header_updated_by ON doc_header (updated_by);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_company_id ON doc_line (company_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_header_id ON doc_line (header_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_item_id ON doc_line (item_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_account_id ON doc_line (account_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_warehouse_id ON doc_line (warehouse_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_department_id ON doc_line (department_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_project_id FOREIGN KEY (project_id) REFERENCES md_project(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_project_id ON doc_line (project_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_unit_id FOREIGN KEY (unit_id) REFERENCES md_unit(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_unit_id ON doc_line (unit_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_source_line_id FOREIGN KEY (source_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_source_line_id ON doc_line (source_line_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_party_customer_id FOREIGN KEY (party_customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_party_customer_id ON doc_line (party_customer_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_party_supplier_id FOREIGN KEY (party_supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_party_supplier_id ON doc_line (party_supplier_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_salesperson_id ON doc_line (salesperson_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_gl_debit_account_id FOREIGN KEY (gl_debit_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_gl_debit_account_id ON doc_line (gl_debit_account_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_gl_credit_account_id FOREIGN KEY (gl_credit_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_gl_credit_account_id ON doc_line (gl_credit_account_id);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_created_by ON doc_line (created_by);
ALTER TABLE doc_line ADD CONSTRAINT fk_doc_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_line_updated_by ON doc_line (updated_by);
ALTER TABLE doc_note ADD CONSTRAINT fk_doc_note_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_note_company_id ON doc_note (company_id);
ALTER TABLE doc_note ADD CONSTRAINT fk_doc_note_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_note_header_id ON doc_note (header_id);
ALTER TABLE doc_note ADD CONSTRAINT fk_doc_note_line_id FOREIGN KEY (line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_note_line_id ON doc_note (line_id);
ALTER TABLE doc_note ADD CONSTRAINT fk_doc_note_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_note_created_by ON doc_note (created_by);
ALTER TABLE doc_note ADD CONSTRAINT fk_doc_note_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_note_updated_by ON doc_note (updated_by);
ALTER TABLE md_note ADD CONSTRAINT fk_md_note_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_note_company_id ON md_note (company_id);
ALTER TABLE md_note ADD CONSTRAINT fk_md_note_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_note_created_by ON md_note (created_by);
ALTER TABLE md_note ADD CONSTRAINT fk_md_note_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_note_updated_by ON md_note (updated_by);
ALTER TABLE doc_link ADD CONSTRAINT fk_doc_link_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_link_company_id ON doc_link (company_id);
ALTER TABLE doc_link ADD CONSTRAINT fk_doc_link_from_header_id FOREIGN KEY (from_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_link_from_header_id ON doc_link (from_header_id);
ALTER TABLE doc_link ADD CONSTRAINT fk_doc_link_to_header_id FOREIGN KEY (to_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_link_to_header_id ON doc_link (to_header_id);
ALTER TABLE doc_link ADD CONSTRAINT fk_doc_link_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_link_created_by ON doc_link (created_by);
ALTER TABLE doc_link ADD CONSTRAINT fk_doc_link_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_link_updated_by ON doc_link (updated_by);
ALTER TABLE doc_bill_item ADD CONSTRAINT fk_doc_bill_item_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_bill_item_company_id ON doc_bill_item (company_id);
ALTER TABLE doc_bill_item ADD CONSTRAINT fk_doc_bill_item_bill_header_id FOREIGN KEY (bill_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_bill_item_bill_header_id ON doc_bill_item (bill_header_id);
ALTER TABLE doc_bill_item ADD CONSTRAINT fk_doc_bill_item_invoice_header_id FOREIGN KEY (invoice_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_bill_item_invoice_header_id ON doc_bill_item (invoice_header_id);
ALTER TABLE doc_bill_item ADD CONSTRAINT fk_doc_bill_item_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_bill_item_created_by ON doc_bill_item (created_by);
ALTER TABLE doc_bill_item ADD CONSTRAINT fk_doc_bill_item_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_bill_item_updated_by ON doc_bill_item (updated_by);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_company_id ON doc_settlement (company_id);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_payment_header_id FOREIGN KEY (payment_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_payment_header_id ON doc_settlement (payment_header_id);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_payment_journal_id FOREIGN KEY (payment_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_payment_journal_id ON doc_settlement (payment_journal_id);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_invoice_header_id FOREIGN KEY (invoice_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_invoice_header_id ON doc_settlement (invoice_header_id);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_created_by ON doc_settlement (created_by);
ALTER TABLE doc_settlement ADD CONSTRAINT fk_doc_settlement_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_settlement_updated_by ON doc_settlement (updated_by);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_company_id ON doc_attachment (company_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_header_id ON doc_attachment (header_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_journal_id ON doc_attachment (journal_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_filing_id FOREIGN KEY (filing_id) REFERENCES tax_filing(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_filing_id ON doc_attachment (filing_id);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_created_by ON doc_attachment (created_by);
ALTER TABLE doc_attachment ADD CONSTRAINT fk_doc_attachment_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_attachment_updated_by ON doc_attachment (updated_by);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_company_id ON doc_payment (company_id);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_header_id ON doc_payment (header_id);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_payment_method_id FOREIGN KEY (payment_method_id) REFERENCES md_payment_method(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_payment_method_id ON doc_payment (payment_method_id);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_cheque_id FOREIGN KEY (cheque_id) REFERENCES fin_cheque(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_cheque_id ON doc_payment (cheque_id);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_created_by ON doc_payment (created_by);
ALTER TABLE doc_payment ADD CONSTRAINT fk_doc_payment_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_payment_updated_by ON doc_payment (updated_by);
ALTER TABLE doc_abbr_invoice ADD CONSTRAINT fk_doc_abbr_invoice_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_abbr_invoice_company_id ON doc_abbr_invoice (company_id);
ALTER TABLE doc_abbr_invoice ADD CONSTRAINT fk_doc_abbr_invoice_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_abbr_invoice_header_id ON doc_abbr_invoice (header_id);
ALTER TABLE doc_abbr_invoice ADD CONSTRAINT fk_doc_abbr_invoice_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_abbr_invoice_created_by ON doc_abbr_invoice (created_by);
ALTER TABLE doc_abbr_invoice ADD CONSTRAINT fk_doc_abbr_invoice_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_abbr_invoice_updated_by ON doc_abbr_invoice (updated_by);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_company_id ON doc_charge (company_id);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_header_id ON doc_charge (header_id);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_supplier_id ON doc_charge (supplier_id);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_item_id ON doc_charge (item_id);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_account_id ON doc_charge (account_id);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_created_by ON doc_charge (created_by);
ALTER TABLE doc_charge ADD CONSTRAINT fk_doc_charge_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_doc_charge_updated_by ON doc_charge (updated_by);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_company_id ON fin_cheque (company_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_branch_id ON fin_cheque (branch_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_bank_id FOREIGN KEY (bank_id) REFERENCES md_bank(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_bank_id ON fin_cheque (bank_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_bank_account_id ON fin_cheque (bank_account_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_customer_id ON fin_cheque (customer_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_supplier_id ON fin_cheque (supplier_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_department_id ON fin_cheque (department_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_writeoff_journal_id FOREIGN KEY (writeoff_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_writeoff_journal_id ON fin_cheque (writeoff_journal_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_source_header_id FOREIGN KEY (source_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_source_header_id ON fin_cheque (source_header_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_source_journal_id FOREIGN KEY (source_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_source_journal_id ON fin_cheque (source_journal_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_deposit_header_id FOREIGN KEY (deposit_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_deposit_header_id ON fin_cheque (deposit_header_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_pass_journal_id FOREIGN KEY (pass_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_pass_journal_id ON fin_cheque (pass_journal_id);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_created_by ON fin_cheque (created_by);
ALTER TABLE fin_cheque ADD CONSTRAINT fk_fin_cheque_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_updated_by ON fin_cheque (updated_by);
ALTER TABLE fin_cheque_event ADD CONSTRAINT fk_fin_cheque_event_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_event_company_id ON fin_cheque_event (company_id);
ALTER TABLE fin_cheque_event ADD CONSTRAINT fk_fin_cheque_event_cheque_id FOREIGN KEY (cheque_id) REFERENCES fin_cheque(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_event_cheque_id ON fin_cheque_event (cheque_id);
ALTER TABLE fin_cheque_event ADD CONSTRAINT fk_fin_cheque_event_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_event_header_id ON fin_cheque_event (header_id);
ALTER TABLE fin_cheque_event ADD CONSTRAINT fk_fin_cheque_event_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_event_created_by ON fin_cheque_event (created_by);
ALTER TABLE fin_cheque_event ADD CONSTRAINT fk_fin_cheque_event_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_cheque_event_updated_by ON fin_cheque_event (updated_by);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_company_id ON fin_bank_ledger (company_id);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_bank_account_id ON fin_bank_ledger (bank_account_id);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_header_id ON fin_bank_ledger (header_id);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_cheque_id FOREIGN KEY (cheque_id) REFERENCES fin_cheque(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_cheque_id ON fin_bank_ledger (cheque_id);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_created_by ON fin_bank_ledger (created_by);
ALTER TABLE fin_bank_ledger ADD CONSTRAINT fk_fin_bank_ledger_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_ledger_updated_by ON fin_bank_ledger (updated_by);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_company_id ON inv_stock_ledger (company_id);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_item_id ON inv_stock_ledger (item_id);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_warehouse_id ON inv_stock_ledger (warehouse_id);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_line_id FOREIGN KEY (line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_line_id ON inv_stock_ledger (line_id);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_created_by ON inv_stock_ledger (created_by);
ALTER TABLE inv_stock_ledger ADD CONSTRAINT fk_inv_stock_ledger_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_ledger_updated_by ON inv_stock_ledger (updated_by);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_company_id ON inv_cost_layer (company_id);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_item_id ON inv_cost_layer (item_id);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_warehouse_id ON inv_cost_layer (warehouse_id);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_receipt_line_id FOREIGN KEY (receipt_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_receipt_line_id ON inv_cost_layer (receipt_line_id);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_created_by ON inv_cost_layer (created_by);
ALTER TABLE inv_cost_layer ADD CONSTRAINT fk_inv_cost_layer_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_layer_updated_by ON inv_cost_layer (updated_by);
ALTER TABLE inv_cost_consumption ADD CONSTRAINT fk_inv_cost_consumption_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_consumption_company_id ON inv_cost_consumption (company_id);
ALTER TABLE inv_cost_consumption ADD CONSTRAINT fk_inv_cost_consumption_issue_line_id FOREIGN KEY (issue_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_consumption_issue_line_id ON inv_cost_consumption (issue_line_id);
ALTER TABLE inv_cost_consumption ADD CONSTRAINT fk_inv_cost_consumption_layer_id FOREIGN KEY (layer_id) REFERENCES inv_cost_layer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_consumption_layer_id ON inv_cost_consumption (layer_id);
ALTER TABLE inv_cost_consumption ADD CONSTRAINT fk_inv_cost_consumption_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_consumption_created_by ON inv_cost_consumption (created_by);
ALTER TABLE inv_cost_consumption ADD CONSTRAINT fk_inv_cost_consumption_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_cost_consumption_updated_by ON inv_cost_consumption (updated_by);
ALTER TABLE inv_stock_balance ADD CONSTRAINT fk_inv_stock_balance_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_balance_company_id ON inv_stock_balance (company_id);
ALTER TABLE inv_stock_balance ADD CONSTRAINT fk_inv_stock_balance_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_balance_item_id ON inv_stock_balance (item_id);
ALTER TABLE inv_stock_balance ADD CONSTRAINT fk_inv_stock_balance_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_balance_warehouse_id ON inv_stock_balance (warehouse_id);
ALTER TABLE inv_stock_balance ADD CONSTRAINT fk_inv_stock_balance_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_balance_created_by ON inv_stock_balance (created_by);
ALTER TABLE inv_stock_balance ADD CONSTRAINT fk_inv_stock_balance_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_balance_updated_by ON inv_stock_balance (updated_by);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_company_id ON inv_stock_count (company_id);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES md_warehouse(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_warehouse_id ON inv_stock_count (warehouse_id);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_item_id ON inv_stock_count (item_id);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_adjust_line_id FOREIGN KEY (adjust_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_adjust_line_id ON inv_stock_count (adjust_line_id);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_created_by ON inv_stock_count (created_by);
ALTER TABLE inv_stock_count ADD CONSTRAINT fk_inv_stock_count_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_inv_stock_count_updated_by ON inv_stock_count (updated_by);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_company_id ON md_serial (company_id);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_item_id FOREIGN KEY (item_id) REFERENCES md_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_item_id ON md_serial (item_id);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_sale_line_id FOREIGN KEY (sale_line_id) REFERENCES doc_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_sale_line_id ON md_serial (sale_line_id);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_customer_id ON md_serial (customer_id);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_salesperson_id ON md_serial (salesperson_id);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_created_by ON md_serial (created_by);
ALTER TABLE md_serial ADD CONSTRAINT fk_md_serial_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_updated_by ON md_serial (updated_by);
ALTER TABLE md_serial_service ADD CONSTRAINT fk_md_serial_service_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_service_company_id ON md_serial_service (company_id);
ALTER TABLE md_serial_service ADD CONSTRAINT fk_md_serial_service_serial_id FOREIGN KEY (serial_id) REFERENCES md_serial(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_service_serial_id ON md_serial_service (serial_id);
ALTER TABLE md_serial_service ADD CONSTRAINT fk_md_serial_service_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_service_created_by ON md_serial_service (created_by);
ALTER TABLE md_serial_service ADD CONSTRAINT fk_md_serial_service_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_serial_service_updated_by ON md_serial_service (updated_by);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_company_id ON gl_journal (company_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_branch_id ON gl_journal (branch_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_journal_book_id FOREIGN KEY (journal_book_id) REFERENCES gl_journal_book(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_journal_book_id ON gl_journal (journal_book_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_period_id ON gl_journal (period_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_source_header_id FOREIGN KEY (source_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_source_header_id ON gl_journal (source_header_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_reversal_of_id FOREIGN KEY (reversal_of_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_reversal_of_id ON gl_journal (reversal_of_id);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_posted_by FOREIGN KEY (posted_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_posted_by ON gl_journal (posted_by);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_approved_by FOREIGN KEY (approved_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_approved_by ON gl_journal (approved_by);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_last_printed_by FOREIGN KEY (last_printed_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_last_printed_by ON gl_journal (last_printed_by);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_created_by ON gl_journal (created_by);
ALTER TABLE gl_journal ADD CONSTRAINT fk_gl_journal_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_updated_by ON gl_journal (updated_by);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_company_id ON gl_journal_line (company_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_journal_id ON gl_journal_line (journal_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_account_id ON gl_journal_line (account_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_department_id ON gl_journal_line (department_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_project_id FOREIGN KEY (project_id) REFERENCES md_project(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_project_id ON gl_journal_line (project_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_changed_from_account_id FOREIGN KEY (changed_from_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_changed_from_account_id ON gl_journal_line (changed_from_account_id);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_created_by ON gl_journal_line (created_by);
ALTER TABLE gl_journal_line ADD CONSTRAINT fk_gl_journal_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_journal_line_updated_by ON gl_journal_line (updated_by);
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
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_company_id ON gl_balance (company_id);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_account_id ON gl_balance (account_id);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_department_id ON gl_balance (department_id);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_branch_id ON gl_balance (branch_id);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_period_id ON gl_balance (period_id);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_created_by ON gl_balance (created_by);
ALTER TABLE gl_balance ADD CONSTRAINT fk_gl_balance_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_balance_updated_by ON gl_balance (updated_by);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_company_id ON gl_inventory_balance (company_id);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_fiscal_year_id FOREIGN KEY (fiscal_year_id) REFERENCES gl_fiscal_year(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_fiscal_year_id ON gl_inventory_balance (fiscal_year_id);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_account_id ON gl_inventory_balance (account_id);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_department_id ON gl_inventory_balance (department_id);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_created_by ON gl_inventory_balance (created_by);
ALTER TABLE gl_inventory_balance ADD CONSTRAINT fk_gl_inventory_balance_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_inventory_balance_updated_by ON gl_inventory_balance (updated_by);
ALTER TABLE fin_bank_statement ADD CONSTRAINT fk_fin_bank_statement_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_company_id ON fin_bank_statement (company_id);
ALTER TABLE fin_bank_statement ADD CONSTRAINT fk_fin_bank_statement_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_bank_account_id ON fin_bank_statement (bank_account_id);
ALTER TABLE fin_bank_statement ADD CONSTRAINT fk_fin_bank_statement_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_created_by ON fin_bank_statement (created_by);
ALTER TABLE fin_bank_statement ADD CONSTRAINT fk_fin_bank_statement_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_updated_by ON fin_bank_statement (updated_by);
ALTER TABLE fin_bank_template ADD CONSTRAINT fk_fin_bank_template_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_template_company_id ON fin_bank_template (company_id);
ALTER TABLE fin_bank_template ADD CONSTRAINT fk_fin_bank_template_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_template_bank_account_id ON fin_bank_template (bank_account_id);
ALTER TABLE fin_bank_template ADD CONSTRAINT fk_fin_bank_template_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_template_created_by ON fin_bank_template (created_by);
ALTER TABLE fin_bank_template ADD CONSTRAINT fk_fin_bank_template_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_template_updated_by ON fin_bank_template (updated_by);
ALTER TABLE fin_bank_statement_import ADD CONSTRAINT fk_fin_bank_statement_import_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_import_company_id ON fin_bank_statement_import (company_id);
ALTER TABLE fin_bank_statement_import ADD CONSTRAINT fk_fin_bank_statement_import_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_import_bank_account_id ON fin_bank_statement_import (bank_account_id);
ALTER TABLE fin_bank_statement_import ADD CONSTRAINT fk_fin_bank_statement_import_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_import_created_by ON fin_bank_statement_import (created_by);
ALTER TABLE fin_bank_statement_import ADD CONSTRAINT fk_fin_bank_statement_import_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_import_updated_by ON fin_bank_statement_import (updated_by);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_company_id ON fin_bank_statement_line (company_id);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_import_id FOREIGN KEY (import_id) REFERENCES fin_bank_statement_import(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_import_id ON fin_bank_statement_line (import_id);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_bank_account_id ON fin_bank_statement_line (bank_account_id);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_rule_id FOREIGN KEY (rule_id) REFERENCES fin_bank_rule(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_rule_id ON fin_bank_statement_line (rule_id);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_created_by ON fin_bank_statement_line (created_by);
ALTER TABLE fin_bank_statement_line ADD CONSTRAINT fk_fin_bank_statement_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_statement_line_updated_by ON fin_bank_statement_line (updated_by);
ALTER TABLE fin_bank_rule ADD CONSTRAINT fk_fin_bank_rule_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_rule_company_id ON fin_bank_rule (company_id);
ALTER TABLE fin_bank_rule ADD CONSTRAINT fk_fin_bank_rule_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_rule_bank_account_id ON fin_bank_rule (bank_account_id);
ALTER TABLE fin_bank_rule ADD CONSTRAINT fk_fin_bank_rule_gl_account_id FOREIGN KEY (gl_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_rule_gl_account_id ON fin_bank_rule (gl_account_id);
ALTER TABLE fin_bank_rule ADD CONSTRAINT fk_fin_bank_rule_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_rule_created_by ON fin_bank_rule (created_by);
ALTER TABLE fin_bank_rule ADD CONSTRAINT fk_fin_bank_rule_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_rule_updated_by ON fin_bank_rule (updated_by);
ALTER TABLE fin_bank_match ADD CONSTRAINT fk_fin_bank_match_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_company_id ON fin_bank_match (company_id);
ALTER TABLE fin_bank_match ADD CONSTRAINT fk_fin_bank_match_bank_account_id FOREIGN KEY (bank_account_id) REFERENCES md_bank_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_bank_account_id ON fin_bank_match (bank_account_id);
ALTER TABLE fin_bank_match ADD CONSTRAINT fk_fin_bank_match_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_created_by ON fin_bank_match (created_by);
ALTER TABLE fin_bank_match ADD CONSTRAINT fk_fin_bank_match_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_updated_by ON fin_bank_match (updated_by);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_company_id ON fin_bank_match_line (company_id);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_match_id FOREIGN KEY (match_id) REFERENCES fin_bank_match(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_match_id ON fin_bank_match_line (match_id);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_statement_line_id FOREIGN KEY (statement_line_id) REFERENCES fin_bank_statement_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_statement_line_id ON fin_bank_match_line (statement_line_id);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_gl_line_id FOREIGN KEY (gl_line_id) REFERENCES gl_journal_line(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_gl_line_id ON fin_bank_match_line (gl_line_id);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_created_by ON fin_bank_match_line (created_by);
ALTER TABLE fin_bank_match_line ADD CONSTRAINT fk_fin_bank_match_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fin_bank_match_line_updated_by ON fin_bank_match_line (updated_by);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_company_id ON gl_budget (company_id);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_account_id ON gl_budget (account_id);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_department_id ON gl_budget (department_id);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_period_id ON gl_budget (period_id);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_created_by ON gl_budget (created_by);
ALTER TABLE gl_budget ADD CONSTRAINT fk_gl_budget_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_budget_updated_by ON gl_budget (updated_by);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_company_id ON gl_prior_year_balance (company_id);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_fiscal_year_id FOREIGN KEY (fiscal_year_id) REFERENCES gl_fiscal_year(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_fiscal_year_id ON gl_prior_year_balance (fiscal_year_id);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_account_id ON gl_prior_year_balance (account_id);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_department_id ON gl_prior_year_balance (department_id);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_created_by ON gl_prior_year_balance (created_by);
ALTER TABLE gl_prior_year_balance ADD CONSTRAINT fk_gl_prior_year_balance_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_prior_year_balance_updated_by ON gl_prior_year_balance (updated_by);
ALTER TABLE gl_fs_report ADD CONSTRAINT fk_gl_fs_report_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_report_company_id ON gl_fs_report (company_id);
ALTER TABLE gl_fs_report ADD CONSTRAINT fk_gl_fs_report_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_report_created_by ON gl_fs_report (created_by);
ALTER TABLE gl_fs_report ADD CONSTRAINT fk_gl_fs_report_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_report_updated_by ON gl_fs_report (updated_by);
ALTER TABLE gl_fs_line ADD CONSTRAINT fk_gl_fs_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_line_company_id ON gl_fs_line (company_id);
ALTER TABLE gl_fs_line ADD CONSTRAINT fk_gl_fs_line_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_line_department_id ON gl_fs_line (department_id);
ALTER TABLE gl_fs_line ADD CONSTRAINT fk_gl_fs_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_line_created_by ON gl_fs_line (created_by);
ALTER TABLE gl_fs_line ADD CONSTRAINT fk_gl_fs_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_gl_fs_line_updated_by ON gl_fs_line (updated_by);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_company_id ON tax_vat_entry (company_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_header_id ON tax_vat_entry (header_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_journal_id ON tax_vat_entry (journal_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_branch_id ON tax_vat_entry (branch_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_vat_period_id FOREIGN KEY (vat_period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_vat_period_id ON tax_vat_entry (vat_period_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_department_id ON tax_vat_entry (department_id);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_created_by ON tax_vat_entry (created_by);
ALTER TABLE tax_vat_entry ADD CONSTRAINT fk_tax_vat_entry_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_vat_entry_updated_by ON tax_vat_entry (updated_by);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_company_id ON tax_wht_entry (company_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_header_id FOREIGN KEY (header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_header_id ON tax_wht_entry (header_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_branch_id ON tax_wht_entry (branch_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_tax_period_id FOREIGN KEY (tax_period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_tax_period_id ON tax_wht_entry (tax_period_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_supplier_id FOREIGN KEY (supplier_id) REFERENCES md_supplier(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_supplier_id ON tax_wht_entry (supplier_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_customer_id FOREIGN KEY (customer_id) REFERENCES md_customer(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_customer_id ON tax_wht_entry (customer_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_department_id ON tax_wht_entry (department_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_journal_id ON tax_wht_entry (journal_id);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_created_by ON tax_wht_entry (created_by);
ALTER TABLE tax_wht_entry ADD CONSTRAINT fk_tax_wht_entry_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_wht_entry_updated_by ON tax_wht_entry (updated_by);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_company_id ON tax_filing (company_id);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_branch_id ON tax_filing (branch_id);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_created_by ON tax_filing (created_by);
ALTER TABLE tax_filing ADD CONSTRAINT fk_tax_filing_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_tax_filing_updated_by ON tax_filing (updated_by);
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_company_id ON md_std_text (company_id);
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_created_by ON md_std_text (created_by);
ALTER TABLE md_std_text ADD CONSTRAINT fk_md_std_text_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_std_text_updated_by ON md_std_text (updated_by);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_company_id ON md_asset_account_group (company_id);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_asset_account_id FOREIGN KEY (asset_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_asset_account_id ON md_asset_account_group (asset_account_id);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_depr_expense_account_id FOREIGN KEY (depr_expense_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_depr_expense_account_id ON md_asset_account_group (depr_expense_account_id);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_accum_depr_account_id FOREIGN KEY (accum_depr_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_accum_depr_account_id ON md_asset_account_group (accum_depr_account_id);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_created_by ON md_asset_account_group (created_by);
ALTER TABLE md_asset_account_group ADD CONSTRAINT fk_md_asset_account_group_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_md_asset_account_group_updated_by ON md_asset_account_group (updated_by);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_company_id ON fa_asset (company_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_account_group_id FOREIGN KEY (account_group_id) REFERENCES md_asset_account_group(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_account_group_id ON fa_asset (account_group_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_department_id ON fa_asset (department_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_branch_id ON fa_asset (branch_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_sold_header_id FOREIGN KEY (sold_header_id) REFERENCES doc_header(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_sold_header_id ON fa_asset (sold_header_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_source_journal_id FOREIGN KEY (source_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_source_journal_id ON fa_asset (source_journal_id);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_created_by ON fa_asset (created_by);
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_updated_by ON fa_asset (updated_by);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_company_id ON fa_depreciation (company_id);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_asset_id FOREIGN KEY (asset_id) REFERENCES fa_asset(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_asset_id ON fa_depreciation (asset_id);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_period_id FOREIGN KEY (period_id) REFERENCES gl_period(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_period_id ON fa_depreciation (period_id);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_journal_id ON fa_depreciation (journal_id);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_created_by ON fa_depreciation (created_by);
ALTER TABLE fa_depreciation ADD CONSTRAINT fk_fa_depreciation_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_depreciation_updated_by ON fa_depreciation (updated_by);
ALTER TABLE pay_item ADD CONSTRAINT fk_pay_item_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_item_company_id ON pay_item (company_id);
ALTER TABLE pay_item ADD CONSTRAINT fk_pay_item_account_id FOREIGN KEY (account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_item_account_id ON pay_item (account_id);
ALTER TABLE pay_item ADD CONSTRAINT fk_pay_item_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_item_created_by ON pay_item (created_by);
ALTER TABLE pay_item ADD CONSTRAINT fk_pay_item_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_item_updated_by ON pay_item (updated_by);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_company_id ON pay_employee (company_id);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_department_id ON pay_employee (department_id);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_branch_id ON pay_employee (branch_id);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_bank_id FOREIGN KEY (bank_id) REFERENCES md_bank(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_bank_id ON pay_employee (bank_id);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_created_by ON pay_employee (created_by);
ALTER TABLE pay_employee ADD CONSTRAINT fk_pay_employee_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_employee_updated_by ON pay_employee (updated_by);
ALTER TABLE pay_salary ADD CONSTRAINT fk_pay_salary_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_salary_company_id ON pay_salary (company_id);
ALTER TABLE pay_salary ADD CONSTRAINT fk_pay_salary_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_salary_employee_id ON pay_salary (employee_id);
ALTER TABLE pay_salary ADD CONSTRAINT fk_pay_salary_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_salary_created_by ON pay_salary (created_by);
ALTER TABLE pay_salary ADD CONSTRAINT fk_pay_salary_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_salary_updated_by ON pay_salary (updated_by);
ALTER TABLE pay_allowance ADD CONSTRAINT fk_pay_allowance_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_allowance_company_id ON pay_allowance (company_id);
ALTER TABLE pay_allowance ADD CONSTRAINT fk_pay_allowance_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_allowance_employee_id ON pay_allowance (employee_id);
ALTER TABLE pay_allowance ADD CONSTRAINT fk_pay_allowance_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_allowance_created_by ON pay_allowance (created_by);
ALTER TABLE pay_allowance ADD CONSTRAINT fk_pay_allowance_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_allowance_updated_by ON pay_allowance (updated_by);
ALTER TABLE pay_recurring ADD CONSTRAINT fk_pay_recurring_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_recurring_company_id ON pay_recurring (company_id);
ALTER TABLE pay_recurring ADD CONSTRAINT fk_pay_recurring_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_recurring_employee_id ON pay_recurring (employee_id);
ALTER TABLE pay_recurring ADD CONSTRAINT fk_pay_recurring_item_id FOREIGN KEY (item_id) REFERENCES pay_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_recurring_item_id ON pay_recurring (item_id);
ALTER TABLE pay_recurring ADD CONSTRAINT fk_pay_recurring_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_recurring_created_by ON pay_recurring (created_by);
ALTER TABLE pay_recurring ADD CONSTRAINT fk_pay_recurring_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_recurring_updated_by ON pay_recurring (updated_by);
ALTER TABLE pay_ytd_opening ADD CONSTRAINT fk_pay_ytd_opening_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_ytd_opening_company_id ON pay_ytd_opening (company_id);
ALTER TABLE pay_ytd_opening ADD CONSTRAINT fk_pay_ytd_opening_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_ytd_opening_employee_id ON pay_ytd_opening (employee_id);
ALTER TABLE pay_ytd_opening ADD CONSTRAINT fk_pay_ytd_opening_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_ytd_opening_created_by ON pay_ytd_opening (created_by);
ALTER TABLE pay_ytd_opening ADD CONSTRAINT fk_pay_ytd_opening_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_ytd_opening_updated_by ON pay_ytd_opening (updated_by);
ALTER TABLE pay_law ADD CONSTRAINT fk_pay_law_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_law_company_id ON pay_law (company_id);
ALTER TABLE pay_law ADD CONSTRAINT fk_pay_law_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_law_created_by ON pay_law (created_by);
ALTER TABLE pay_law ADD CONSTRAINT fk_pay_law_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_law_updated_by ON pay_law (updated_by);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_company_id ON pay_run (company_id);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_branch_id ON pay_run (branch_id);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_journal_id ON pay_run (journal_id);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_pay_journal_id FOREIGN KEY (pay_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_pay_journal_id ON pay_run (pay_journal_id);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_pay_account_id FOREIGN KEY (pay_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_pay_account_id ON pay_run (pay_account_id);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_created_by ON pay_run (created_by);
ALTER TABLE pay_run ADD CONSTRAINT fk_pay_run_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_updated_by ON pay_run (updated_by);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_company_id ON pay_run_employee (company_id);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_run_id FOREIGN KEY (run_id) REFERENCES pay_run(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_run_id ON pay_run_employee (run_id);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_employee_id ON pay_run_employee (employee_id);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_department_id FOREIGN KEY (department_id) REFERENCES md_department(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_department_id ON pay_run_employee (department_id);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_created_by ON pay_run_employee (created_by);
ALTER TABLE pay_run_employee ADD CONSTRAINT fk_pay_run_employee_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_employee_updated_by ON pay_run_employee (updated_by);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_company_id ON pay_run_line (company_id);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_run_id FOREIGN KEY (run_id) REFERENCES pay_run(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_run_id ON pay_run_line (run_id);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_run_employee_id FOREIGN KEY (run_employee_id) REFERENCES pay_run_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_run_employee_id ON pay_run_line (run_employee_id);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_item_id FOREIGN KEY (item_id) REFERENCES pay_item(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_item_id ON pay_run_line (item_id);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_salesperson_id FOREIGN KEY (salesperson_id) REFERENCES md_salesperson(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_salesperson_id ON pay_run_line (salesperson_id);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_created_by ON pay_run_line (created_by);
ALTER TABLE pay_run_line ADD CONSTRAINT fk_pay_run_line_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_run_line_updated_by ON pay_run_line (updated_by);
ALTER TABLE pay_wht_cert ADD CONSTRAINT fk_pay_wht_cert_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_wht_cert_company_id ON pay_wht_cert (company_id);
ALTER TABLE pay_wht_cert ADD CONSTRAINT fk_pay_wht_cert_employee_id FOREIGN KEY (employee_id) REFERENCES pay_employee(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_wht_cert_employee_id ON pay_wht_cert (employee_id);
ALTER TABLE pay_wht_cert ADD CONSTRAINT fk_pay_wht_cert_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_wht_cert_created_by ON pay_wht_cert (created_by);
ALTER TABLE pay_wht_cert ADD CONSTRAINT fk_pay_wht_cert_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_wht_cert_updated_by ON pay_wht_cert (updated_by);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_company_id ON pay_filing (company_id);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_branch_id FOREIGN KEY (branch_id) REFERENCES sys_branch(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_branch_id ON pay_filing (branch_id);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_pay_account_id FOREIGN KEY (pay_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_pay_account_id ON pay_filing (pay_account_id);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_surcharge_account_id FOREIGN KEY (surcharge_account_id) REFERENCES gl_account(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_surcharge_account_id ON pay_filing (surcharge_account_id);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_journal_id FOREIGN KEY (journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_journal_id ON pay_filing (journal_id);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_created_by ON pay_filing (created_by);
ALTER TABLE pay_filing ADD CONSTRAINT fk_pay_filing_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_pay_filing_updated_by ON pay_filing (updated_by);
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
ALTER TABLE sync_change_log ADD CONSTRAINT fk_sync_change_log_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_change_log_company_id ON sync_change_log (company_id);
ALTER TABLE sync_inbox ADD CONSTRAINT fk_sync_inbox_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_inbox_company_id ON sync_inbox (company_id);
ALTER TABLE sync_inbox ADD CONSTRAINT fk_sync_inbox_device_id FOREIGN KEY (device_id) REFERENCES sys_device(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_inbox_device_id ON sync_inbox (device_id);
ALTER TABLE sync_conflict ADD CONSTRAINT fk_sync_conflict_company_id FOREIGN KEY (company_id) REFERENCES sys_company(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_conflict_company_id ON sync_conflict (company_id);
ALTER TABLE sync_conflict ADD CONSTRAINT fk_sync_conflict_device_id FOREIGN KEY (device_id) REFERENCES sys_device(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_conflict_device_id ON sync_conflict (device_id);
ALTER TABLE sync_conflict ADD CONSTRAINT fk_sync_conflict_resolved_by FOREIGN KEY (resolved_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_conflict_resolved_by ON sync_conflict (resolved_by);
ALTER TABLE sync_conflict ADD CONSTRAINT fk_sync_conflict_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_conflict_created_by ON sync_conflict (created_by);
ALTER TABLE sync_conflict ADD CONSTRAINT fk_sync_conflict_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sync_conflict_updated_by ON sync_conflict (updated_by);


-- ---------------------------------------------------------------- Functions
-- เพิ่ม row_version และ updated_at ทุกครั้งที่แก้ไข — ไม่นับการนับครั้งที่พิมพ์ (HANDOFF 163: ล็อกแก้พร้อมกันไม่เตือนเพราะมีคนพิมพ์เอกสาร)
CREATE OR REPLACE FUNCTION sys_bump_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    IF TG_TABLE_NAME IN ('doc_header', 'gl_journal', 'tax_wht_entry', 'md_serial')
       AND (to_jsonb(NEW) - 'print_count' - 'last_printed_by' - 'last_printed_at' - 'updated_at' - 'updated_by')
           IS NOT DISTINCT FROM (to_jsonb(OLD) - 'print_count' - 'last_printed_by' - 'last_printed_at' - 'updated_at' - 'updated_by') THEN
      RETURN NEW;
    END IF;
    NEW.row_version := OLD.row_version + 1;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;

-- บันทึกการเปลี่ยนแปลงลง sync_change_log ให้เครื่องลูกดึงไป
CREATE OR REPLACE FUNCTION sync_log_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_company uuid; v_branch uuid; j jsonb;
BEGIN
  j := to_jsonb(NEW);
  v_company := COALESCE((j->>'company_id')::uuid, CASE WHEN TG_TABLE_NAME='sys_company' THEN NEW.id END);
  v_branch  := (j->>'branch_id')::uuid;
  IF v_company IS NULL THEN RETURN NEW; END IF;   -- ตารางระดับระบบ (ผู้ใช้/เมนู) ส่งทุกบริษัทผ่าน endpoint แยก
  INSERT INTO sync_change_log(company_id, branch_id, table_name, row_id, op, row_version, origin_device_id)
  VALUES (v_company, v_branch, TG_TABLE_NAME, NEW.id,
          CASE WHEN NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END,
          NEW.row_version, NULLIF(current_setting('app.device_id', true), '')::uuid);
  RETURN NEW;
END $$;

-- T7.8 ออฟไลน์สาขา: ลบแถวจริง (เช่น บรรทัดใบสำคัญตอนแก้ไข) ต้องบอกเครื่องสาขาด้วย — op D + แถวไม่มีแล้ว = เครื่องสาขาลบตาม
-- app.no_sync_log = on (ลบข้อมูลทั้งลูกค้าตาม PDPA) ไม่ต้องบันทึก
CREATE OR REPLACE FUNCTION sync_log_delete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_company uuid; j jsonb;
BEGIN
  IF current_setting('app.no_sync_log', true) = 'on' THEN RETURN OLD; END IF;
  j := to_jsonb(OLD);
  v_company := COALESCE((j->>'company_id')::uuid, CASE WHEN TG_TABLE_NAME='sys_company' THEN OLD.id END);
  IF v_company IS NULL THEN RETURN OLD; END IF;
  INSERT INTO sync_change_log(company_id, branch_id, table_name, row_id, op, row_version, origin_device_id)
  VALUES (v_company, (j->>'branch_id')::uuid, TG_TABLE_NAME, OLD.id, 'D', OLD.row_version, NULLIF(current_setting('app.device_id', true), '')::uuid);
  RETURN OLD;
END $$;

-- T7.8 ออฟไลน์สาขา: รหัสแถวของเอกสารที่ส่งจากเครื่องสาขา
--   app.force_ids = {"ตาราง": ["รหัส", …]} (สำนักงานใหญ่ตอนรับเอกสาร) → ใช้รหัสเดิมของเครื่องสาขาตามลำดับ ถ้าลำดับ/จำนวนไม่ตรง = ยกเลิกทั้งเอกสาร
--   app.capture = on (เครื่องสาขาตอนบันทึก) → จดตาราง:รหัสที่สร้างไว้ใน app.cap เพื่อส่งขึ้นไปพร้อมคำขอ
CREATE OR REPLACE FUNCTION sync_row_id() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f text; arr jsonb; p int; k text;
BEGIN
  f := current_setting('app.force_ids', true);
  IF f IS NOT NULL AND f <> '' THEN
    arr := f::jsonb -> TG_TABLE_NAME;
    k := 'app.fp_' || TG_TABLE_NAME;
    p := COALESCE(NULLIF(current_setting(k, true), ''), '0')::int;
    IF arr IS NULL OR p >= jsonb_array_length(arr) THEN
      RAISE EXCEPTION 'SYNC_REPLAY_MISMATCH %', TG_TABLE_NAME USING ERRCODE = 'P0002';
    END IF;
    NEW.id := (arr ->> p)::uuid;
    PERFORM set_config(k, (p + 1)::text, true);
  ELSIF current_setting('app.capture', true) = 'on' THEN
    PERFORM set_config('app.cap', COALESCE(current_setting('app.cap', true), '') || TG_TABLE_NAME || ':' || NEW.id::text || ',', true);
  END IF;
  RETURN NEW;
END $$;

-- ห้ามแก้/ลบ log (กรมสรรพากรกำหนดให้เก็บ ≥ 2 ปี)
CREATE OR REPLACE FUNCTION sys_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'sys_activity_log is append-only'; END $$;

-- ใบสำคัญที่ผ่านรายการ (status = P) ต้องเดบิต = เครดิต
CREATE OR REPLACE FUNCTION gl_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d numeric; c numeric;
BEGIN
  IF NEW.status = 'P' AND NEW.doc_status = 'N' THEN
    SELECT COALESCE(sum(debit),0), COALESCE(sum(credit),0) INTO d, c
      FROM gl_journal_line WHERE journal_id = NEW.id AND deleted_at IS NULL;
    IF d <> c THEN
      RAISE EXCEPTION 'Journal % not balanced: debit % <> credit %', NEW.voucher_no, d, c;
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ห้ามบันทึก/แก้ไขเอกสารในงวดที่ปิดแล้ว (Express: ISPRD.LOCKn)
CREATE OR REPLACE FUNCTION gl_check_period_open() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_locked boolean; v_date date; j jsonb;
BEGIN
  j := to_jsonb(NEW);
  v_date := COALESCE((j->>'voucher_date')::date, (j->>'doc_date')::date);
  SELECT p.is_locked INTO v_locked FROM gl_period p
   WHERE p.company_id = NEW.company_id AND v_date BETWEEN p.start_date AND p.end_date AND p.deleted_at IS NULL
   ORDER BY p.period_no LIMIT 1;
  IF COALESCE(v_locked, false) AND current_setting('app.allow_locked_period', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Period is locked for date %', v_date USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- เบอร์โทรแบบตัวเลขล้วน (docs/23 C1): เบอร์แรก (คั่น , ; /) ตัดเบอร์ต่อ เหลือตัวเลข +66/66→0 ต้องเป็น 0 + 8–9 หลัก ไม่งั้น NULL
-- ต้องให้ผลตรงกับ phoneKey() ใน packages/core/src/party-identity.ts (ทดสอบ API เทียบทั้งสองที่)
CREATE OR REPLACE FUNCTION md_phone_key(p text) RETURNS varchar LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d ~ '^0[0-9]{8,9}$' THEN d WHEN d ~ '^66[1-9][0-9]{7,8}$' THEN '0' || substr(d, 3) END
    FROM (SELECT regexp_replace(regexp_replace(split_part(regexp_replace(COALESCE(p, ''), '[,;/]', ',', 'g'), ',', 1),
                 '(ต่อ|ext\.?|x)\s*[0-9]+\s*$', '', 'i'), '[^0-9]', '', 'g') AS d) s
$$;

-- md_customer.phone_key คำนวณจาก phone เสมอ (ทุกทางที่เขียน: หน้าจอ API นำเข้า คัดลอก/นำกลับบริษัท ซิงก์)
CREATE OR REPLACE FUNCTION md_customer_phone_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.phone_key := md_phone_key(NEW.phone);
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- Attach triggers
CREATE TRIGGER trg_sys_company_ver BEFORE UPDATE ON sys_company FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_branch_ver BEFORE UPDATE ON sys_branch FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_address_history_ver BEFORE UPDATE ON sys_address_history FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_vat_registration_history_ver BEFORE UPDATE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_ver BEFORE UPDATE ON sys_user FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_group_ver BEFORE UPDATE ON sys_user_group FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_company_ver BEFORE UPDATE ON sys_user_company FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_menu_ver BEFORE UPDATE ON sys_menu FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_permission_ver BEFORE UPDATE ON sys_permission FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_device_ver BEFORE UPDATE ON sys_device FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_setting_ver BEFORE UPDATE ON sys_setting FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_setting_def_ver BEFORE UPDATE ON sys_setting_def FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_print_form_ver BEFORE UPDATE ON sys_print_form FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_company_image_ver BEFORE UPDATE ON sys_company_image FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_report_custom_ver BEFORE UPDATE ON sys_report_custom FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_fiscal_year_ver BEFORE UPDATE ON gl_fiscal_year FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_period_ver BEFORE UPDATE ON gl_period FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_account_ver BEFORE UPDATE ON gl_account FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_book_ver BEFORE UPDATE ON gl_journal_book FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_default_account_ver BEFORE UPDATE ON gl_default_account FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_route_ver BEFORE UPDATE ON gl_journal_route FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_posting_rule_ver BEFORE UPDATE ON gl_posting_rule FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_template_ver BEFORE UPDATE ON gl_template FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_template_line_ver BEFORE UPDATE ON gl_template_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_lookup_type_ver BEFORE UPDATE ON md_lookup_type FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_lookup_ver BEFORE UPDATE ON md_lookup FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_unit_ver BEFORE UPDATE ON md_unit FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_warehouse_ver BEFORE UPDATE ON md_warehouse FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_department_ver BEFORE UPDATE ON md_department FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_bank_ver BEFORE UPDATE ON md_bank FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_project_ver BEFORE UPDATE ON md_project FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_project_budget_ver BEFORE UPDATE ON md_project_budget FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_account_group_ver BEFORE UPDATE ON md_item_account_group FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_ver BEFORE UPDATE ON md_item FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_bom_ver BEFORE UPDATE ON md_item_bom FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_price_break_ver BEFORE UPDATE ON md_item_price_break FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_reorder_ver BEFORE UPDATE ON md_item_reorder FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_item_image_ver BEFORE UPDATE ON md_item_image FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_customer_ver BEFORE UPDATE ON md_customer FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_customer_ship_to_ver BEFORE UPDATE ON md_customer_ship_to FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_customer_branch_ver BEFORE UPDATE ON md_customer_branch FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_supplier_ver BEFORE UPDATE ON md_supplier FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_supplier_branch_ver BEFORE UPDATE ON md_supplier_branch FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_party_contact_ver BEFORE UPDATE ON md_party_contact FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_supplier_bank_ver BEFORE UPDATE ON md_supplier_bank FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_salesperson_ver BEFORE UPDATE ON md_salesperson FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_sales_target_ver BEFORE UPDATE ON md_sales_target FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_scheme_ver BEFORE UPDATE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_tier_ver BEFORE UPDATE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_commission_rate_ver BEFORE UPDATE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_bank_account_ver BEFORE UPDATE ON md_bank_account FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_doc_type_ver BEFORE UPDATE ON md_doc_type FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_doc_type_account_ver BEFORE UPDATE ON md_doc_type_account FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_doc_type_charge_ver BEFORE UPDATE ON md_doc_type_charge FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_payment_method_ver BEFORE UPDATE ON md_payment_method FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_doc_number_block_ver BEFORE UPDATE ON md_doc_number_block FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_header_ver BEFORE UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_line_ver BEFORE UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_note_ver BEFORE UPDATE ON doc_note FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_note_ver BEFORE UPDATE ON md_note FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_link_ver BEFORE UPDATE ON doc_link FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_bill_item_ver BEFORE UPDATE ON doc_bill_item FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_settlement_ver BEFORE UPDATE ON doc_settlement FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_attachment_ver BEFORE UPDATE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_payment_ver BEFORE UPDATE ON doc_payment FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_abbr_invoice_ver BEFORE UPDATE ON doc_abbr_invoice FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_charge_ver BEFORE UPDATE ON doc_charge FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_cheque_ver BEFORE UPDATE ON fin_cheque FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_cheque_event_ver BEFORE UPDATE ON fin_cheque_event FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_inv_stock_balance_ver BEFORE UPDATE ON inv_stock_balance FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_inv_stock_count_ver BEFORE UPDATE ON inv_stock_count FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_serial_ver BEFORE UPDATE ON md_serial FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_serial_service_ver BEFORE UPDATE ON md_serial_service FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_ver BEFORE UPDATE ON gl_journal FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_line_ver BEFORE UPDATE ON gl_journal_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_inventory_balance_ver BEFORE UPDATE ON gl_inventory_balance FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_statement_ver BEFORE UPDATE ON fin_bank_statement FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_budget_ver BEFORE UPDATE ON gl_budget FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_prior_year_balance_ver BEFORE UPDATE ON gl_prior_year_balance FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_fs_report_ver BEFORE UPDATE ON gl_fs_report FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_fs_line_ver BEFORE UPDATE ON gl_fs_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_tax_vat_entry_ver BEFORE UPDATE ON tax_vat_entry FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_tax_wht_entry_ver BEFORE UPDATE ON tax_wht_entry FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_asset_account_group_ver BEFORE UPDATE ON md_asset_account_group FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fa_asset_ver BEFORE UPDATE ON fa_asset FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fa_depreciation_ver BEFORE UPDATE ON fa_depreciation FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_item_ver BEFORE UPDATE ON pay_item FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_employee_ver BEFORE UPDATE ON pay_employee FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_salary_ver BEFORE UPDATE ON pay_salary FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_allowance_ver BEFORE UPDATE ON pay_allowance FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_recurring_ver BEFORE UPDATE ON pay_recurring FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_ytd_opening_ver BEFORE UPDATE ON pay_ytd_opening FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_law_ver BEFORE UPDATE ON pay_law FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_run_ver BEFORE UPDATE ON pay_run FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_run_employee_ver BEFORE UPDATE ON pay_run_employee FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_run_line_ver BEFORE UPDATE ON pay_run_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_wht_cert_ver BEFORE UPDATE ON pay_wht_cert FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_pay_filing_ver BEFORE UPDATE ON pay_filing FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sync_conflict_ver BEFORE UPDATE ON sync_conflict FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_package_ver BEFORE UPDATE ON sys_package FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_tenant_ver BEFORE UPDATE ON sys_tenant FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_tenant_module_ver BEFORE UPDATE ON sys_tenant_module FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_company_move_request_ver BEFORE UPDATE ON sys_company_move_request FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_platform_setting_ver BEFORE UPDATE ON sys_platform_setting FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_signup_ver BEFORE UPDATE ON sys_signup FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_mail_log_ver BEFORE UPDATE ON sys_mail_log FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_security_ver BEFORE UPDATE ON sys_user_security FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_passkey_ver BEFORE UPDATE ON sys_user_passkey FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_user_invite_ver BEFORE UPDATE ON sys_user_invite FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_session_ver BEFORE UPDATE ON sys_session FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_api_key_ver BEFORE UPDATE ON sys_api_key FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_mcp_client_ver BEFORE UPDATE ON sys_mcp_client FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_mcp_grant_ver BEFORE UPDATE ON sys_mcp_grant FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_pdpa_request_ver BEFORE UPDATE ON sys_pdpa_request FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_secret_ver BEFORE UPDATE ON sys_secret FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_source_status_ver BEFORE UPDATE ON sys_source_status FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_ai_usage_ver BEFORE UPDATE ON sys_ai_usage FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_ai_topup_ver BEFORE UPDATE ON sys_ai_topup FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_account_rule_ver BEFORE UPDATE ON gl_account_rule FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_bill_category_ver BEFORE UPDATE ON gl_bill_category FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_bill_inbox_ver BEFORE UPDATE ON gl_bill_inbox FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_ledger_ver BEFORE UPDATE ON fin_bank_ledger FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_inv_stock_ledger_ver BEFORE UPDATE ON inv_stock_ledger FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_inv_cost_layer_ver BEFORE UPDATE ON inv_cost_layer FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_inv_cost_consumption_ver BEFORE UPDATE ON inv_cost_consumption FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_journal_commission_ver BEFORE UPDATE ON gl_journal_commission FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_gl_balance_ver BEFORE UPDATE ON gl_balance FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_template_ver BEFORE UPDATE ON fin_bank_template FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_statement_import_ver BEFORE UPDATE ON fin_bank_statement_import FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_statement_line_ver BEFORE UPDATE ON fin_bank_statement_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_rule_ver BEFORE UPDATE ON fin_bank_rule FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_match_ver BEFORE UPDATE ON fin_bank_match FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_match_line_ver BEFORE UPDATE ON fin_bank_match_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_tax_filing_ver BEFORE UPDATE ON tax_filing FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_md_std_text_ver BEFORE UPDATE ON md_std_text FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_run_ver BEFORE UPDATE ON doc_commission_run FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_run_person_ver BEFORE UPDATE ON doc_commission_run_person FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_doc_commission_line_ver BEFORE UPDATE ON doc_commission_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_company_log AFTER INSERT OR UPDATE ON sys_company FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_branch_log AFTER INSERT OR UPDATE ON sys_branch FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_address_history_log AFTER INSERT OR UPDATE ON sys_address_history FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_vat_registration_history_log AFTER INSERT OR UPDATE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_user_log AFTER INSERT OR UPDATE ON sys_user FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_user_group_log AFTER INSERT OR UPDATE ON sys_user_group FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_user_company_log AFTER INSERT OR UPDATE ON sys_user_company FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_menu_log AFTER INSERT OR UPDATE ON sys_menu FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_permission_log AFTER INSERT OR UPDATE ON sys_permission FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_device_log AFTER INSERT OR UPDATE ON sys_device FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_setting_log AFTER INSERT OR UPDATE ON sys_setting FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_setting_def_log AFTER INSERT OR UPDATE ON sys_setting_def FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_print_form_log AFTER INSERT OR UPDATE ON sys_print_form FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_company_image_log AFTER INSERT OR UPDATE ON sys_company_image FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_report_custom_log AFTER INSERT OR UPDATE ON sys_report_custom FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_fiscal_year_log AFTER INSERT OR UPDATE ON gl_fiscal_year FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_period_log AFTER INSERT OR UPDATE ON gl_period FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_account_log AFTER INSERT OR UPDATE ON gl_account FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_journal_book_log AFTER INSERT OR UPDATE ON gl_journal_book FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_default_account_log AFTER INSERT OR UPDATE ON gl_default_account FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_journal_route_log AFTER INSERT OR UPDATE ON gl_journal_route FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_posting_rule_log AFTER INSERT OR UPDATE ON gl_posting_rule FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_template_log AFTER INSERT OR UPDATE ON gl_template FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_template_line_log AFTER INSERT OR UPDATE ON gl_template_line FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_lookup_type_log AFTER INSERT OR UPDATE ON md_lookup_type FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_lookup_log AFTER INSERT OR UPDATE ON md_lookup FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_unit_log AFTER INSERT OR UPDATE ON md_unit FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_warehouse_log AFTER INSERT OR UPDATE ON md_warehouse FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_department_log AFTER INSERT OR UPDATE ON md_department FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_bank_log AFTER INSERT OR UPDATE ON md_bank FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_project_log AFTER INSERT OR UPDATE ON md_project FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_project_budget_log AFTER INSERT OR UPDATE ON md_project_budget FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_account_group_log AFTER INSERT OR UPDATE ON md_item_account_group FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_log AFTER INSERT OR UPDATE ON md_item FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_bom_log AFTER INSERT OR UPDATE ON md_item_bom FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_price_break_log AFTER INSERT OR UPDATE ON md_item_price_break FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_reorder_log AFTER INSERT OR UPDATE ON md_item_reorder FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_item_image_log AFTER INSERT OR UPDATE ON md_item_image FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_customer_log AFTER INSERT OR UPDATE ON md_customer FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_customer_ship_to_log AFTER INSERT OR UPDATE ON md_customer_ship_to FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_customer_branch_log AFTER INSERT OR UPDATE ON md_customer_branch FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_supplier_log AFTER INSERT OR UPDATE ON md_supplier FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_supplier_branch_log AFTER INSERT OR UPDATE ON md_supplier_branch FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_party_contact_log AFTER INSERT OR UPDATE ON md_party_contact FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_supplier_bank_log AFTER INSERT OR UPDATE ON md_supplier_bank FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_salesperson_log AFTER INSERT OR UPDATE ON md_salesperson FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_sales_target_log AFTER INSERT OR UPDATE ON md_sales_target FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_scheme_log AFTER INSERT OR UPDATE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_tier_log AFTER INSERT OR UPDATE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_commission_rate_log AFTER INSERT OR UPDATE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_bank_account_log AFTER INSERT OR UPDATE ON md_bank_account FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_doc_type_log AFTER INSERT OR UPDATE ON md_doc_type FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_doc_type_account_log AFTER INSERT OR UPDATE ON md_doc_type_account FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_doc_type_charge_log AFTER INSERT OR UPDATE ON md_doc_type_charge FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_payment_method_log AFTER INSERT OR UPDATE ON md_payment_method FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_doc_number_block_log AFTER INSERT OR UPDATE ON md_doc_number_block FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_header_log AFTER INSERT OR UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_line_log AFTER INSERT OR UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_note_log AFTER INSERT OR UPDATE ON doc_note FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_note_log AFTER INSERT OR UPDATE ON md_note FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_link_log AFTER INSERT OR UPDATE ON doc_link FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_bill_item_log AFTER INSERT OR UPDATE ON doc_bill_item FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_settlement_log AFTER INSERT OR UPDATE ON doc_settlement FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_attachment_log AFTER INSERT OR UPDATE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_payment_log AFTER INSERT OR UPDATE ON doc_payment FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_abbr_invoice_log AFTER INSERT OR UPDATE ON doc_abbr_invoice FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_doc_charge_log AFTER INSERT OR UPDATE ON doc_charge FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_fin_cheque_log AFTER INSERT OR UPDATE ON fin_cheque FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_fin_cheque_event_log AFTER INSERT OR UPDATE ON fin_cheque_event FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_inv_stock_balance_log AFTER INSERT OR UPDATE ON inv_stock_balance FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_inv_stock_count_log AFTER INSERT OR UPDATE ON inv_stock_count FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_serial_log AFTER INSERT OR UPDATE ON md_serial FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_serial_service_log AFTER INSERT OR UPDATE ON md_serial_service FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_journal_log AFTER INSERT OR UPDATE ON gl_journal FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_journal_line_log AFTER INSERT OR UPDATE ON gl_journal_line FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_inventory_balance_log AFTER INSERT OR UPDATE ON gl_inventory_balance FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_fin_bank_statement_log AFTER INSERT OR UPDATE ON fin_bank_statement FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_budget_log AFTER INSERT OR UPDATE ON gl_budget FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_prior_year_balance_log AFTER INSERT OR UPDATE ON gl_prior_year_balance FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_fs_report_log AFTER INSERT OR UPDATE ON gl_fs_report FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_gl_fs_line_log AFTER INSERT OR UPDATE ON gl_fs_line FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_tax_vat_entry_log AFTER INSERT OR UPDATE ON tax_vat_entry FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_tax_wht_entry_log AFTER INSERT OR UPDATE ON tax_wht_entry FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_md_asset_account_group_log AFTER INSERT OR UPDATE ON md_asset_account_group FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_fa_asset_log AFTER INSERT OR UPDATE ON fa_asset FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_fa_depreciation_log AFTER INSERT OR UPDATE ON fa_depreciation FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_item_log AFTER INSERT OR UPDATE ON pay_item FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_employee_log AFTER INSERT OR UPDATE ON pay_employee FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_salary_log AFTER INSERT OR UPDATE ON pay_salary FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_allowance_log AFTER INSERT OR UPDATE ON pay_allowance FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_recurring_log AFTER INSERT OR UPDATE ON pay_recurring FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_ytd_opening_log AFTER INSERT OR UPDATE ON pay_ytd_opening FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_law_log AFTER INSERT OR UPDATE ON pay_law FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_run_log AFTER INSERT OR UPDATE ON pay_run FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_run_employee_log AFTER INSERT OR UPDATE ON pay_run_employee FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_run_line_log AFTER INSERT OR UPDATE ON pay_run_line FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_wht_cert_log AFTER INSERT OR UPDATE ON pay_wht_cert FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_pay_filing_log AFTER INSERT OR UPDATE ON pay_filing FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sync_conflict_log AFTER INSERT OR UPDATE ON sync_conflict FOR EACH ROW EXECUTE FUNCTION sync_log_change();
CREATE TRIGGER trg_sys_company_del AFTER DELETE ON sys_company FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_branch_del AFTER DELETE ON sys_branch FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_address_history_del AFTER DELETE ON sys_address_history FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_vat_registration_history_del AFTER DELETE ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_user_del AFTER DELETE ON sys_user FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_user_group_del AFTER DELETE ON sys_user_group FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_user_company_del AFTER DELETE ON sys_user_company FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_menu_del AFTER DELETE ON sys_menu FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_permission_del AFTER DELETE ON sys_permission FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_device_del AFTER DELETE ON sys_device FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_setting_del AFTER DELETE ON sys_setting FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_setting_def_del AFTER DELETE ON sys_setting_def FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_print_form_del AFTER DELETE ON sys_print_form FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_company_image_del AFTER DELETE ON sys_company_image FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_report_custom_del AFTER DELETE ON sys_report_custom FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_fiscal_year_del AFTER DELETE ON gl_fiscal_year FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_period_del AFTER DELETE ON gl_period FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_account_del AFTER DELETE ON gl_account FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_journal_book_del AFTER DELETE ON gl_journal_book FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_default_account_del AFTER DELETE ON gl_default_account FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_journal_route_del AFTER DELETE ON gl_journal_route FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_posting_rule_del AFTER DELETE ON gl_posting_rule FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_template_del AFTER DELETE ON gl_template FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_template_line_del AFTER DELETE ON gl_template_line FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_lookup_type_del AFTER DELETE ON md_lookup_type FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_lookup_del AFTER DELETE ON md_lookup FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_unit_del AFTER DELETE ON md_unit FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_warehouse_del AFTER DELETE ON md_warehouse FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_department_del AFTER DELETE ON md_department FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_bank_del AFTER DELETE ON md_bank FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_project_del AFTER DELETE ON md_project FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_project_budget_del AFTER DELETE ON md_project_budget FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_account_group_del AFTER DELETE ON md_item_account_group FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_del AFTER DELETE ON md_item FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_bom_del AFTER DELETE ON md_item_bom FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_price_break_del AFTER DELETE ON md_item_price_break FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_reorder_del AFTER DELETE ON md_item_reorder FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_item_image_del AFTER DELETE ON md_item_image FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_customer_del AFTER DELETE ON md_customer FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_customer_ship_to_del AFTER DELETE ON md_customer_ship_to FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_customer_branch_del AFTER DELETE ON md_customer_branch FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_supplier_del AFTER DELETE ON md_supplier FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_supplier_branch_del AFTER DELETE ON md_supplier_branch FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_party_contact_del AFTER DELETE ON md_party_contact FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_supplier_bank_del AFTER DELETE ON md_supplier_bank FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_salesperson_del AFTER DELETE ON md_salesperson FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_sales_target_del AFTER DELETE ON md_sales_target FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_scheme_del AFTER DELETE ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_tier_del AFTER DELETE ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_commission_rate_del AFTER DELETE ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_bank_account_del AFTER DELETE ON md_bank_account FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_doc_type_del AFTER DELETE ON md_doc_type FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_doc_type_account_del AFTER DELETE ON md_doc_type_account FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_doc_type_charge_del AFTER DELETE ON md_doc_type_charge FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_payment_method_del AFTER DELETE ON md_payment_method FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_doc_number_block_del AFTER DELETE ON md_doc_number_block FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_header_del AFTER DELETE ON doc_header FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_line_del AFTER DELETE ON doc_line FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_note_del AFTER DELETE ON doc_note FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_note_del AFTER DELETE ON md_note FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_link_del AFTER DELETE ON doc_link FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_bill_item_del AFTER DELETE ON doc_bill_item FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_settlement_del AFTER DELETE ON doc_settlement FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_attachment_del AFTER DELETE ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_payment_del AFTER DELETE ON doc_payment FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_abbr_invoice_del AFTER DELETE ON doc_abbr_invoice FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_doc_charge_del AFTER DELETE ON doc_charge FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_fin_cheque_del AFTER DELETE ON fin_cheque FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_fin_cheque_event_del AFTER DELETE ON fin_cheque_event FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_inv_stock_balance_del AFTER DELETE ON inv_stock_balance FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_inv_stock_count_del AFTER DELETE ON inv_stock_count FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_serial_del AFTER DELETE ON md_serial FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_serial_service_del AFTER DELETE ON md_serial_service FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_journal_del AFTER DELETE ON gl_journal FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_journal_line_del AFTER DELETE ON gl_journal_line FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_inventory_balance_del AFTER DELETE ON gl_inventory_balance FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_fin_bank_statement_del AFTER DELETE ON fin_bank_statement FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_budget_del AFTER DELETE ON gl_budget FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_prior_year_balance_del AFTER DELETE ON gl_prior_year_balance FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_fs_report_del AFTER DELETE ON gl_fs_report FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_gl_fs_line_del AFTER DELETE ON gl_fs_line FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_tax_vat_entry_del AFTER DELETE ON tax_vat_entry FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_tax_wht_entry_del AFTER DELETE ON tax_wht_entry FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_md_asset_account_group_del AFTER DELETE ON md_asset_account_group FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_fa_asset_del AFTER DELETE ON fa_asset FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_fa_depreciation_del AFTER DELETE ON fa_depreciation FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_item_del AFTER DELETE ON pay_item FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_employee_del AFTER DELETE ON pay_employee FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_salary_del AFTER DELETE ON pay_salary FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_allowance_del AFTER DELETE ON pay_allowance FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_recurring_del AFTER DELETE ON pay_recurring FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_ytd_opening_del AFTER DELETE ON pay_ytd_opening FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_law_del AFTER DELETE ON pay_law FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_run_del AFTER DELETE ON pay_run FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_run_employee_del AFTER DELETE ON pay_run_employee FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_run_line_del AFTER DELETE ON pay_run_line FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_wht_cert_del AFTER DELETE ON pay_wht_cert FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_pay_filing_del AFTER DELETE ON pay_filing FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sync_conflict_del AFTER DELETE ON sync_conflict FOR EACH ROW EXECUTE FUNCTION sync_log_delete();
CREATE TRIGGER trg_sys_branch_rid BEFORE INSERT ON sys_branch FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_address_history_rid BEFORE INSERT ON sys_address_history FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_vat_registration_history_rid BEFORE INSERT ON sys_vat_registration_history FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_user_company_rid BEFORE INSERT ON sys_user_company FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_permission_rid BEFORE INSERT ON sys_permission FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_device_rid BEFORE INSERT ON sys_device FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_setting_rid BEFORE INSERT ON sys_setting FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_print_form_rid BEFORE INSERT ON sys_print_form FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_company_image_rid BEFORE INSERT ON sys_company_image FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_report_custom_rid BEFORE INSERT ON sys_report_custom FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_api_key_rid BEFORE INSERT ON sys_api_key FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_mcp_grant_rid BEFORE INSERT ON sys_mcp_grant FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_pdpa_request_rid BEFORE INSERT ON sys_pdpa_request FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_secret_rid BEFORE INSERT ON sys_secret FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_source_status_rid BEFORE INSERT ON sys_source_status FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sys_ai_usage_rid BEFORE INSERT ON sys_ai_usage FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_fiscal_year_rid BEFORE INSERT ON gl_fiscal_year FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_period_rid BEFORE INSERT ON gl_period FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_account_rid BEFORE INSERT ON gl_account FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_journal_book_rid BEFORE INSERT ON gl_journal_book FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_default_account_rid BEFORE INSERT ON gl_default_account FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_account_rule_rid BEFORE INSERT ON gl_account_rule FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_bill_category_rid BEFORE INSERT ON gl_bill_category FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_bill_inbox_rid BEFORE INSERT ON gl_bill_inbox FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_journal_route_rid BEFORE INSERT ON gl_journal_route FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_posting_rule_rid BEFORE INSERT ON gl_posting_rule FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_template_rid BEFORE INSERT ON gl_template FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_template_line_rid BEFORE INSERT ON gl_template_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_lookup_rid BEFORE INSERT ON md_lookup FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_unit_rid BEFORE INSERT ON md_unit FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_warehouse_rid BEFORE INSERT ON md_warehouse FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_department_rid BEFORE INSERT ON md_department FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_bank_rid BEFORE INSERT ON md_bank FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_project_rid BEFORE INSERT ON md_project FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_project_budget_rid BEFORE INSERT ON md_project_budget FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_account_group_rid BEFORE INSERT ON md_item_account_group FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_rid BEFORE INSERT ON md_item FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_bom_rid BEFORE INSERT ON md_item_bom FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_price_break_rid BEFORE INSERT ON md_item_price_break FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_reorder_rid BEFORE INSERT ON md_item_reorder FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_item_image_rid BEFORE INSERT ON md_item_image FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_customer_rid BEFORE INSERT ON md_customer FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_customer_ship_to_rid BEFORE INSERT ON md_customer_ship_to FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_customer_branch_rid BEFORE INSERT ON md_customer_branch FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_supplier_rid BEFORE INSERT ON md_supplier FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_supplier_branch_rid BEFORE INSERT ON md_supplier_branch FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_party_contact_rid BEFORE INSERT ON md_party_contact FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_supplier_bank_rid BEFORE INSERT ON md_supplier_bank FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_salesperson_rid BEFORE INSERT ON md_salesperson FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_sales_target_rid BEFORE INSERT ON md_sales_target FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_commission_scheme_rid BEFORE INSERT ON md_commission_scheme FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_commission_tier_rid BEFORE INSERT ON md_commission_tier FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_commission_rate_rid BEFORE INSERT ON md_commission_rate FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_bank_account_rid BEFORE INSERT ON md_bank_account FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_doc_type_rid BEFORE INSERT ON md_doc_type FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_doc_type_account_rid BEFORE INSERT ON md_doc_type_account FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_doc_type_charge_rid BEFORE INSERT ON md_doc_type_charge FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_payment_method_rid BEFORE INSERT ON md_payment_method FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_doc_number_block_rid BEFORE INSERT ON md_doc_number_block FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_header_rid BEFORE INSERT ON doc_header FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_line_rid BEFORE INSERT ON doc_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_note_rid BEFORE INSERT ON doc_note FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_note_rid BEFORE INSERT ON md_note FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_link_rid BEFORE INSERT ON doc_link FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_bill_item_rid BEFORE INSERT ON doc_bill_item FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_settlement_rid BEFORE INSERT ON doc_settlement FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_attachment_rid BEFORE INSERT ON doc_attachment FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_payment_rid BEFORE INSERT ON doc_payment FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_abbr_invoice_rid BEFORE INSERT ON doc_abbr_invoice FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_charge_rid BEFORE INSERT ON doc_charge FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_cheque_rid BEFORE INSERT ON fin_cheque FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_cheque_event_rid BEFORE INSERT ON fin_cheque_event FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_ledger_rid BEFORE INSERT ON fin_bank_ledger FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_inv_stock_ledger_rid BEFORE INSERT ON inv_stock_ledger FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_inv_cost_layer_rid BEFORE INSERT ON inv_cost_layer FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_inv_cost_consumption_rid BEFORE INSERT ON inv_cost_consumption FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_inv_stock_balance_rid BEFORE INSERT ON inv_stock_balance FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_inv_stock_count_rid BEFORE INSERT ON inv_stock_count FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_serial_rid BEFORE INSERT ON md_serial FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_serial_service_rid BEFORE INSERT ON md_serial_service FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_journal_rid BEFORE INSERT ON gl_journal FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_journal_line_rid BEFORE INSERT ON gl_journal_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_journal_commission_rid BEFORE INSERT ON gl_journal_commission FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_balance_rid BEFORE INSERT ON gl_balance FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_inventory_balance_rid BEFORE INSERT ON gl_inventory_balance FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_statement_rid BEFORE INSERT ON fin_bank_statement FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_template_rid BEFORE INSERT ON fin_bank_template FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_statement_import_rid BEFORE INSERT ON fin_bank_statement_import FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_statement_line_rid BEFORE INSERT ON fin_bank_statement_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_rule_rid BEFORE INSERT ON fin_bank_rule FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_match_rid BEFORE INSERT ON fin_bank_match FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_match_line_rid BEFORE INSERT ON fin_bank_match_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_budget_rid BEFORE INSERT ON gl_budget FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_prior_year_balance_rid BEFORE INSERT ON gl_prior_year_balance FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_fs_report_rid BEFORE INSERT ON gl_fs_report FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_gl_fs_line_rid BEFORE INSERT ON gl_fs_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_tax_vat_entry_rid BEFORE INSERT ON tax_vat_entry FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_tax_wht_entry_rid BEFORE INSERT ON tax_wht_entry FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_tax_filing_rid BEFORE INSERT ON tax_filing FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_std_text_rid BEFORE INSERT ON md_std_text FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_md_asset_account_group_rid BEFORE INSERT ON md_asset_account_group FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fa_asset_rid BEFORE INSERT ON fa_asset FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fa_depreciation_rid BEFORE INSERT ON fa_depreciation FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_item_rid BEFORE INSERT ON pay_item FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_employee_rid BEFORE INSERT ON pay_employee FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_salary_rid BEFORE INSERT ON pay_salary FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_allowance_rid BEFORE INSERT ON pay_allowance FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_recurring_rid BEFORE INSERT ON pay_recurring FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_ytd_opening_rid BEFORE INSERT ON pay_ytd_opening FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_law_rid BEFORE INSERT ON pay_law FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_run_rid BEFORE INSERT ON pay_run FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_run_employee_rid BEFORE INSERT ON pay_run_employee FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_run_line_rid BEFORE INSERT ON pay_run_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_wht_cert_rid BEFORE INSERT ON pay_wht_cert FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_pay_filing_rid BEFORE INSERT ON pay_filing FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_run_rid BEFORE INSERT ON doc_commission_run FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_run_person_rid BEFORE INSERT ON doc_commission_run_person FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_doc_commission_line_rid BEFORE INSERT ON doc_commission_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_sync_conflict_rid BEFORE INSERT ON sync_conflict FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE CONSTRAINT TRIGGER trg_gl_journal_balanced AFTER INSERT OR UPDATE ON gl_journal DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gl_check_balanced();
CREATE TRIGGER trg_gl_journal_period BEFORE INSERT OR UPDATE ON gl_journal FOR EACH ROW EXECUTE FUNCTION gl_check_period_open();
CREATE TRIGGER trg_doc_header_period BEFORE INSERT OR UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION gl_check_period_open();
CREATE TRIGGER trg_activity_log_ro BEFORE UPDATE OR DELETE ON sys_activity_log FOR EACH ROW EXECUTE FUNCTION sys_append_only();
CREATE TRIGGER trg_md_customer_phone_key BEFORE INSERT OR UPDATE ON md_customer FOR EACH ROW EXECUTE FUNCTION md_customer_phone_key();


-- ---------------------------------------------------------------- Views (แทนยอดสะสมที่ Express เก็บในแฟ้มหลัก)
-- ลูกหนี้คงค้างรายใบ (แทน ARMAS.BALANCE / ARTRN.REMAMT) · ยอดตัด (settled) เป็นบวกเสมอ ใบลดหนี้คงค้าง = −(ยอด − ที่ตัดแล้ว) · ไม่นับใบเสร็จ/ใบสำคัญที่ยกเลิก
CREATE OR REPLACE VIEW v_ar_outstanding AS
SELECT h.company_id, h.customer_id, h.id AS header_id, h.doc_class, h.doc_no, h.doc_date, h.due_date,
       CASE WHEN h.doc_class = 'CN' THEN -h.net_amount ELSE h.net_amount END AS amount,
       COALESCE(s.settled, 0) AS settled,
       CASE WHEN h.doc_class = 'CN' THEN -(h.net_amount - COALESCE(s.settled, 0)) ELSE h.net_amount - COALESCE(s.settled, 0) END AS outstanding
FROM doc_header h
LEFT JOIN (SELECT s.invoice_header_id, sum(s.amount) settled FROM doc_settlement s
             LEFT JOIN doc_header p ON p.id = s.payment_header_id LEFT JOIN gl_journal j ON j.id = s.payment_journal_id
            WHERE s.deleted_at IS NULL AND COALESCE(p.doc_status, 'N') <> 'C' AND COALESCE(j.doc_status, 'N') <> 'C' GROUP BY 1) s
       ON s.invoice_header_id = h.id
WHERE h.module = 'AR' AND h.doc_class IN ('IV','DR','CN') AND h.doc_status <> 'C' AND h.deleted_at IS NULL;

-- เจ้าหนี้คงค้างรายใบ
CREATE OR REPLACE VIEW v_ap_outstanding AS
SELECT h.company_id, h.supplier_id, h.id AS header_id, h.doc_class, h.doc_no, h.doc_date, h.due_date,
       CASE WHEN h.doc_class = 'DN' THEN -h.net_amount ELSE h.net_amount END AS amount,
       COALESCE(s.settled, 0) AS settled,
       CASE WHEN h.doc_class = 'DN' THEN -(h.net_amount - COALESCE(s.settled, 0)) ELSE h.net_amount - COALESCE(s.settled, 0) END AS outstanding
FROM doc_header h
LEFT JOIN (SELECT s.invoice_header_id, sum(s.amount) settled FROM doc_settlement s
             LEFT JOIN doc_header p ON p.id = s.payment_header_id LEFT JOIN gl_journal j ON j.id = s.payment_journal_id
            WHERE s.deleted_at IS NULL AND COALESCE(p.doc_status, 'N') <> 'C' AND COALESCE(j.doc_status, 'N') <> 'C' GROUP BY 1) s
       ON s.invoice_header_id = h.id
WHERE h.module = 'AP' AND h.doc_class IN ('RR','CP','DN') AND h.doc_status <> 'C' AND h.deleted_at IS NULL;

-- มัดจำคงเหลือรายใบ (AI/AE) = ยอดมัดจำ (ตามประเภทราคาของใบมัดจำ) − ที่หักในบิลแล้ว (doc_link DEPOSIT ไปเอกสารที่ไม่ยกเลิก)
CREATE OR REPLACE VIEW v_deposit_outstanding AS
SELECT h.company_id, h.module, h.customer_id, h.supplier_id, h.id AS header_id, h.doc_class, h.doc_no, h.doc_date, h.due_date, h.price_type,
       h.amount, COALESCE(u.used, 0) AS used, h.amount - COALESCE(u.used, 0) AS outstanding
FROM doc_header h
LEFT JOIN (SELECT l.from_header_id, sum(l.amount) used FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id
            WHERE l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL AND t.doc_status <> 'C' AND t.deleted_at IS NULL GROUP BY 1) u
       ON u.from_header_id = h.id
WHERE h.doc_class IN ('AI','AE') AND h.doc_status <> 'C' AND h.deleted_at IS NULL;

-- ใบสั่งขาย/ใบสั่งซื้อรายบรรทัด: ยอดค้างส่ง/ค้างรับ = สั่ง − ยกเลิก − ส่งแล้ว (บรรทัดบิลที่อ้าง source_line_id ในเอกสารที่ไม่ยกเลิก)
-- บรรทัดที่ย้ายจาก Express มี remaining_qty (REMQTY ณ วันย้าย) เป็นยอดตั้งต้น
CREATE OR REPLACE VIEW v_order_line AS
SELECT l.company_id, h.id AS header_id, h.doc_class, h.doc_no, h.doc_date, h.customer_id, h.supplier_id, h.price_type,
       l.id AS line_id, l.line_no, l.item_id, l.description, l.warehouse_id, l.unit_id, l.factor, l.unit_price, l.discount_text, l.is_free, l.delivery_date,
       COALESCE(l.ordered_qty, l.qty) AS ordered_qty, COALESCE(l.cancelled_qty, 0) AS cancelled_qty, COALESCE(dl.delivered, 0) AS delivered_qty,
       CASE WHEN l.remaining_qty IS NOT NULL THEN l.remaining_qty - COALESCE(dl.delivered, 0)
            ELSE COALESCE(l.ordered_qty, l.qty) - COALESCE(l.cancelled_qty, 0) - COALESCE(dl.delivered, 0) END AS remaining_qty
FROM doc_line l JOIN doc_header h ON h.id = l.header_id
LEFT JOIN (SELECT s.source_line_id, sum(s.qty) delivered FROM doc_line s JOIN doc_header t ON t.id = s.header_id
            WHERE s.source_line_id IS NOT NULL AND s.deleted_at IS NULL AND t.doc_status <> 'C' AND t.deleted_at IS NULL GROUP BY 1) dl
       ON dl.source_line_id = l.id
WHERE h.doc_class IN ('SO','PO') AND h.doc_status <> 'C' AND h.deleted_at IS NULL AND l.deleted_at IS NULL;

-- ความเคลื่อนไหวสินค้า (สต๊อกการ์ด) จากบรรทัดเอกสาร: จำนวนหน่วยหลัก + มูลค่าต้นทุน (+เข้า −ออก) — movement 8 มูลค่าตามเครื่องหมาย
CREATE OR REPLACE VIEW v_stock_move AS
SELECT h.company_id, l.item_id, l.warehouse_id, h.doc_date, h.id AS header_id, h.doc_class, h.doc_no, l.id AS line_id, l.line_no, l.movement_code,
       l.base_qty * l.stock_effect AS qty,
       CASE WHEN l.movement_code = '8' THEN COALESCE(l.cost_amount, 0) ELSE COALESCE(l.cost_amount, 0) * l.stock_effect END AS value
FROM doc_line l JOIN doc_header h ON h.id = l.header_id
WHERE h.doc_status <> 'C' AND h.deleted_at IS NULL AND l.deleted_at IS NULL AND l.stock_effect <> 0 AND l.item_id IS NOT NULL AND l.warehouse_id IS NOT NULL;

-- ยอดสต๊อกคงเหลือต่อสินค้า×คลัง (แทน STLOC — กติกาข้อ 8 ไม่เก็บยอดสะสม)
CREATE OR REPLACE VIEW v_stock_balance AS
SELECT company_id, item_id, warehouse_id, sum(qty) AS qty, sum(value) AS value, max(doc_date) AS last_move_date
FROM v_stock_move GROUP BY 1, 2, 3;

-- งบทดลองรายงวด (แทน GLBAL)
CREATE OR REPLACE VIEW v_trial_balance AS
SELECT j.company_id, j.period_id, l.account_id, l.department_id,
       sum(l.debit) AS debit, sum(l.credit) AS credit, sum(l.debit - l.credit) AS net
FROM gl_journal j JOIN gl_journal_line l ON l.journal_id = j.id AND l.deleted_at IS NULL
WHERE j.doc_status = 'N' AND j.deleted_at IS NULL
GROUP BY 1,2,3,4;

-- ยอดคงเหลือสินค้าจากบัญชีคุมสินค้า (ตรวจกับ inv_stock_balance)
CREATE OR REPLACE VIEW v_stock_from_ledger AS
SELECT company_id, item_id, warehouse_id, sum(qty) AS qty, sum(value) AS value
FROM inv_stock_ledger WHERE deleted_at IS NULL GROUP BY 1,2,3;

