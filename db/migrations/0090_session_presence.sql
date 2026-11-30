-- 0090 ผู้ใช้ที่ออนไลน์อยู่ (HANDOFF 214 · เจ้าของ 30/11/2569 "Admin ระบบสามารถเช็คได้หรือไม่ว่าใครออนไลน์อยู่ (ใช้งานอยู่เมนูไหน)")
-- หน้าจอแจ้งเมนูที่เปิดอยู่ทุกครั้งที่เปลี่ยนหน้า + ทุกราว 1 นาทีขณะแท็บเปิดอยู่ → เขียนเฉพาะ session ของผู้แจ้งเอง (UPDATE แถวเดียว)
-- เก็บเฉพาะรหัสเมนูจาก menu.ts (ไม่เก็บที่อยู่หน้าจอ เลขที่เอกสาร หรือค่าในช่องใด) · ไม่ลงแฟ้มบันทึกเหตุการณ์ (log มีไว้สำหรับการแก้ข้อมูล)
-- แถวเดิมว่างทั้งสองช่อง = ไม่แสดงในรายการจนกว่าผู้ใช้จะเข้าระบบใหม่/เปิดหน้าจอ · sys_session ไม่อยู่ในแฟ้มสำรอง (ไม่ต้องมีขั้นนำกลับ)
ALTER TABLE sys_session ADD COLUMN last_seen_at timestamptz;
COMMENT ON COLUMN sys_session.last_seen_at IS 'ใช้งานล่าสุดเมื่อ (หน้าจอแจ้งทุกครั้งที่เปลี่ยนเมนู + ทุกราว 1 นาทีขณะเปิดแท็บอยู่ · HANDOFF 214)';
ALTER TABLE sys_session ADD COLUMN current_menu varchar(30);
COMMENT ON COLUMN sys_session.current_menu IS 'รหัสเมนูที่เปิดอยู่ (จาก menu.ts เท่านั้น ไม่เก็บที่อยู่/เลขที่เอกสาร · HANDOFF 214)';
CREATE INDEX ix_sys_session_last_seen_at ON sys_session (last_seen_at);
