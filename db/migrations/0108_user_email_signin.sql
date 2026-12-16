-- 0108 ผู้ใช้: อีเมล + วิธียืนยันตัวตนขั้นที่ 2 (เจ้าของ 16/12/2569 "ใช้รหัส Password and Send OTP แทน Google, MS Authen … Admin ของลูกค้ายังคงต้องเข้าแบบเดิม")
-- พนักงาน: รหัสผ่าน + รหัส 6 หลักทางอีเมล (signin_method E) · ผู้ดูแลระบบใช้ Authenticator เสมอ · ลืมรหัสผ่าน = รหัสทางอีเมลที่ยืนยันแล้ว
ALTER TABLE sys_user ADD COLUMN IF NOT EXISTS email varchar(120);
ALTER TABLE sys_user ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE sys_user ADD COLUMN IF NOT EXISTS signin_method char(1) DEFAULT 'T' NOT NULL CHECK (signin_method IN ('T','E'));
COMMENT ON COLUMN sys_user.email IS 'อีเมลของผู้ใช้ (ผู้ดูแลของลูกค้าใส่ให้ · เจ้าของ 16/12/2569): รับรหัส 6 หลักตอนเข้าระบบ (วิธี E) และตอนลืมรหัสผ่าน';
COMMENT ON COLUMN sys_user.email_verified_at IS 'ยืนยันอีเมลแล้วเมื่อ (ใส่รหัสจากอีเมลถูกครั้งแรก) — เปลี่ยนอีเมล = ล้าง · ลืมรหัสผ่านส่งได้เฉพาะอีเมลที่ยืนยันแล้ว';
COMMENT ON COLUMN sys_user.signin_method IS 'วิธียืนยันตัวตนขั้นที่ 2: T = แอป Authenticator · E = รหัส 6 หลักทางอีเมล (เฉพาะพนักงาน — ผู้ดูแลระบบใช้ Authenticator เสมอ)';
