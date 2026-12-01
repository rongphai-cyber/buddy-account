-- 0092 นำเข้า Bank statement + กระทบยอดอัตโนมัติ ระยะที่ 1 (HANDOFF 229 · เจ้าของ 01/12/2569 "อยากมีเมนูให้ upload Bank Statement แล้วโปรแกรมช่วย reconcile bank")
-- ทุกแหล่ง (Excel/CSV ตอนนี้ · PDF ตามแบบของแต่ละธนาคาร · AI อ่าน PDF สแกน ระยะถัดไป) แปลงเป็นบรรทัดมาตรฐาน fin_bank_statement_line
-- จับคู่กับบรรทัดบัญชีเงินฝาก (gl_journal_line) ผ่าน fin_bank_match / fin_bank_match_line — ตั้ง/ล้าง gl_journal_line.bank_cleared_date ให้หน้ากระทบยอดเดิมเห็นตรงกัน
-- ไม่แตะยอดในใบสำคัญ · ระบบไม่สร้างใบสำคัญเอง (เสนอให้ผู้ใช้บันทึกเอง) · ตารางใหม่ทั้งหมด ไม่มีข้อมูลเดิมต้องย้าย · อยู่เฉพาะเซิร์ฟเวอร์ (ไม่ซิงก์เครื่องสาขา)

-- fin_bank_template: แบบคอลัมน์ของแฟ้ม Bank statement + ค่าการจับคู่ ต่อบัญชีเงินฝาก (ใช้ซ้ำอัตโนมัติเมื่อหัวตารางตรงกัน)  [Express: (ใหม่)]
CREATE TABLE fin_bank_template (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  mapping jsonb,
  header_signature text,
  match_days smallint DEFAULT 3 NOT NULL,
  auto_accept boolean DEFAULT true NOT NULL,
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
CREATE TRIGGER trg_fin_bank_template_ver BEFORE UPDATE ON fin_bank_template FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_statement_import_ver BEFORE UPDATE ON fin_bank_statement_import FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_statement_line_ver BEFORE UPDATE ON fin_bank_statement_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_rule_ver BEFORE UPDATE ON fin_bank_rule FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_match_ver BEFORE UPDATE ON fin_bank_match FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_match_line_ver BEFORE UPDATE ON fin_bank_match_line FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_fin_bank_template_rid BEFORE INSERT ON fin_bank_template FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_statement_import_rid BEFORE INSERT ON fin_bank_statement_import FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_statement_line_rid BEFORE INSERT ON fin_bank_statement_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_rule_rid BEFORE INSERT ON fin_bank_rule FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_match_rid BEFORE INSERT ON fin_bank_match FOR EACH ROW EXECUTE FUNCTION sync_row_id();
CREATE TRIGGER trg_fin_bank_match_line_rid BEFORE INSERT ON fin_bank_match_line FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- ข้อมูลของบริษัท: เห็นเฉพาะบริษัทที่เลือก (แบบ 0007 / 0074 / 0088)
ALTER TABLE fin_bank_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE fin_bank_statement_import ENABLE ROW LEVEL SECURITY;
ALTER TABLE fin_bank_statement_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE fin_bank_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE fin_bank_match ENABLE ROW LEVEL SECURITY;
ALTER TABLE fin_bank_match_line ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_template TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_template TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_statement_import TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_statement_import TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_statement_line TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_statement_line TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_rule TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_rule TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_match TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_match TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
  GRANT SELECT, INSERT, UPDATE, DELETE ON fin_bank_match_line TO buddy_app;
  CREATE POLICY buddy_company ON fin_bank_match_line TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
