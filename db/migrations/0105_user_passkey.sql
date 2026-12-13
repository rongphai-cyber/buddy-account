-- เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · เจ้าของ 13/12/2569) — ข้อมูลเฉพาะเซิร์ฟเวอร์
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
-- sys_user_passkey: เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย") — มือถือเก็บกุญแจลับ เซิร์ฟเวอร์เก็บเฉพาะกุญแจสาธารณะ · ต้องยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN ของเครื่อง) ทุกครั้ง = เทียบเท่ารหัสผ่าน + ยืนยันสองขั้น · ผู้ใช้ลบเองได้ ผู้ดูแลล้างได้ (มือถือหาย) — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก  [Express: (ใหม่)]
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
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_user_id FOREIGN KEY (user_id) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_user_id ON sys_user_passkey (user_id);
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_created_by FOREIGN KEY (created_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_created_by ON sys_user_passkey (created_by);
ALTER TABLE sys_user_passkey ADD CONSTRAINT fk_sys_user_passkey_updated_by FOREIGN KEY (updated_by) REFERENCES sys_user(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_sys_user_passkey_updated_by ON sys_user_passkey (updated_by);
CREATE TRIGGER trg_sys_user_passkey_ver BEFORE UPDATE ON sys_user_passkey FOR EACH ROW EXECUTE FUNCTION sys_bump_version();
