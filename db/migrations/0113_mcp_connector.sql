-- 0113 MCP read-only connector (HANDOFF 344): customer connects own AI app (Claude / ChatGPT) to read own books
-- 1) sys_company.mcp_enabled: off by default, customer admin turns it on
ALTER TABLE sys_company ADD COLUMN IF NOT EXISTS mcp_enabled boolean DEFAULT false NOT NULL;
COMMENT ON COLUMN sys_company.mcp_enabled IS 'ให้ผู้ใช้เชื่อมแอป AI ภายนอก (MCP อ่านอย่างเดียว) กับบริษัทนี้ได้ — ผู้ดูแลระบบของลูกค้าเปิดเอง ค่าเริ่มต้นปิด (HANDOFF 344)';

-- 2) registered AI apps (Dynamic Client Registration) + per-user/company grants (OAuth 2.1 tokens stored as SHA-256 only)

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
CREATE TRIGGER trg_sys_mcp_client_ver BEFORE UPDATE ON sys_mcp_client FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_mcp_grant_ver BEFORE UPDATE ON sys_mcp_grant FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
CREATE TRIGGER trg_sys_mcp_grant_rid BEFORE INSERT ON sys_mcp_grant FOR EACH ROW EXECUTE FUNCTION sync_row_id();

-- company data: visible only to the selected company (as 0104); clients are not company data
ALTER TABLE sys_mcp_grant ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'buddy_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON sys_mcp_client TO buddy_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON sys_mcp_grant TO buddy_app;
  CREATE POLICY buddy_company ON sys_mcp_grant TO buddy_app USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
END IF; END $$;
