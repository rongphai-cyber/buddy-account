-- 0106 หน้าต่างกรอกทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569)
-- fa_asset.source_journal_id: ทรัพย์สินที่บันทึกจากหน้าต่างนี้ผูกกับใบสำคัญที่ซื้อ — ใช้หารายการที่ยังไม่ลงทะเบียน
ALTER TABLE fa_asset ADD COLUMN IF NOT EXISTS source_journal_id uuid;
COMMENT ON COLUMN fa_asset.source_journal_id IS 'ใบสำคัญที่ซื้อทรัพย์สิน — บันทึกจากหน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569) ใช้หารายการที่ยังไม่ลงทะเบียน';
ALTER TABLE fa_asset ADD CONSTRAINT fk_fa_asset_source_journal_id FOREIGN KEY (source_journal_id) REFERENCES gl_journal(id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX IF NOT EXISTS ix_fk_fa_asset_source_journal_id ON fa_asset (source_journal_id);

-- บัญชีเพื่อลงรายวัน "ที่ดิน อาคารและอุปกรณ์" (FIXED_ASSET) ของบริษัทเดิม: บัญชีคุมหมวดสินทรัพย์ที่ชื่อมี "ที่ดิน" และ "อาคาร"
-- เลือกบัญชีราคาทุน (ไม่ใช่ "...สุทธิ") ระดับลึกที่สุดก่อน เช่น 1410-00 ที่ดิน อาคาร และอุปกรณ์ · ไม่พบ = ว่าง (ใช้บัญชีทรัพย์สินของกลุ่มบัญชีทรัพย์สินแทน)
-- เปลี่ยนได้ที่ เริ่มระบบ › การเชื่อมต่อบัญชี › บัญชีเพื่อลงรายวัน
INSERT INTO gl_default_account (company_id, role, account_id)
SELECT DISTINCT ON (g.company_id) g.company_id, 'FIXED_ASSET', g.id
  FROM gl_account g
 WHERE g.deleted_at IS NULL AND g.status = 'A' AND g.account_group = '1' AND g.is_control
   AND g.name_th LIKE '%ที่ดิน%' AND g.name_th LIKE '%อาคาร%' AND g.name_th NOT LIKE '%ค่าเสื่อม%'
   AND NOT EXISTS (SELECT 1 FROM gl_default_account x WHERE x.company_id = g.company_id AND x.role = 'FIXED_ASSET' AND x.deleted_at IS NULL)
 ORDER BY g.company_id, (g.name_th LIKE '%สุทธิ%'), g.level DESC, g.account_no;

-- รายการรอลงทะเบียน (บัญชี › รายการทรัพย์สิน) นับเฉพาะใบสำคัญที่บันทึกหลังติดตั้งหน้าต่างนี้ — ทรัพย์สินเดิมลงทะเบียนเองโดยไม่ได้ผูกใบสำคัญ ไม่ให้ขึ้นค้างทั้งหมด
-- (ค่าภายใน ไม่อยู่ในหน้าค่าเริ่มต้นระบบ · บริษัทใหม่ไม่มีค่านี้ = นับทุกใบ)
INSERT INTO sys_setting (company_id, module, key, value)
SELECT c.id, 'FA', 'fa.register_since', to_jsonb(now())
  FROM sys_company c
 WHERE NOT EXISTS (SELECT 1 FROM sys_setting s WHERE s.company_id = c.id AND s.key = 'fa.register_since' AND s.branch_id IS NULL AND s.deleted_at IS NULL);
