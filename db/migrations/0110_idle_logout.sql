-- 0110 ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (เจ้าของ 16/12/2569 "พนักงานลืมปิด หรือ logout โปรแกรม ... มีวิธีจัดการอย่างไร" → "ทำต่อเลย")
ALTER TABLE sys_tenant ADD COLUMN IF NOT EXISTS idle_logout_minutes integer DEFAULT 60 NOT NULL CHECK (idle_logout_minutes IN (0,15,30,60,120,240,480));
COMMENT ON COLUMN sys_tenant.idle_logout_minutes IS 'ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งานครบกี่นาที (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น 60 · 0 = ไม่ออกเอง ใช้ได้ครบอายุ session) — หน้าจอเตือนก่อน 1 นาที · เซิร์ฟเวอร์ปิด session ที่เกินเวลา + 2 นาที (เจ้าของ 16/12/2569)';
ALTER TABLE sys_session ADD COLUMN IF NOT EXISTS last_active_at timestamptz;
COMMENT ON COLUMN sys_session.last_active_at IS 'ผู้ใช้ใช้งานจริงล่าสุดเมื่อ (เข้าระบบ · เมาส์/แป้นพิมพ์/แตะจอ ที่หน้าจอแจ้งมา — ไม่นับตัวจับเวลา) ใช้ตัดสินออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · end_reason IDLE (16/12/2569)';
COMMENT ON COLUMN sys_session.end_reason IS 'เหตุที่สิ้นสุด: ว่าง = ออกจากระบบเอง · REPLACED = เข้าระบบจากเครื่องอื่น (1 รหัส 1 เครื่อง · HANDOFF 156) · IDLE = ไม่ได้ใช้งานครบเวลาที่ผู้ดูแลตั้ง (16/12/2569)';
