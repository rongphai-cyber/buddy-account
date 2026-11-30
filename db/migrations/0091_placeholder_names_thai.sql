-- 0091 ชื่อ placeholder ของการย้ายข้อมูลเป็นภาษาไทย (HANDOFF 228 · เจ้าของ 30/11/2569 เห็นประเภทเอกสาร "[MISSING] MI" ในแท็บการเคลื่อนไหว)
-- 1) ประเภทเอกสารที่ตัวย้ายข้อมูลสร้างให้ใบปรับปรุงการย้ายข้อมูล (MIG-ADJ-AR/AP/IC — เลขที่ขึ้นต้น "MI" จึงได้ "[MISSING] MI")
--    ใช้เฉพาะกับเอกสาร MIG-… เท่านั้น → ชื่อ "ใบปรับปรุงการย้ายข้อมูล"
-- 2) รหัสอื่นที่ข้อมูลเดิมอ้างถึงแต่ไม่มีในแฟ้มหลัก: "[MISSING] รหัส" → "[ไม่พบชื่อ] รหัส" (ผู้ใช้แก้ชื่อเองได้ที่แฟ้มนั้น)
-- แก้เฉพาะชื่อที่ตัวย้ายข้อมูลตั้ง (ขึ้นต้น "[MISSING] ") · ไม่แตะยอดเงิน/เอกสาร · รันซ้ำ = 0 แถว · แฟ้มสำรองรุ่นก่อน: ขั้นนำกลับ n:91 ใน backup.ts
UPDATE md_doc_type t SET name_th = 'ใบปรับปรุงการย้ายข้อมูล', name_en = coalesce(nullif(t.name_en, ''), 'Data migration adjustment')
 WHERE t.name_th LIKE '[MISSING] %'
   AND EXISTS (SELECT 1 FROM doc_header h WHERE h.doc_type_id = t.id AND h.doc_no LIKE 'MIG-%')
   AND NOT EXISTS (SELECT 1 FROM doc_header h WHERE h.doc_type_id = t.id AND h.doc_no NOT LIKE 'MIG-%');
UPDATE md_doc_type SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_unit SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_warehouse SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_department SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_item_account_group SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_item SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_asset_account_group SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_bank SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE gl_account SET name_th = '[ไม่พบชื่อ] ' || substr(name_th, 11) WHERE name_th LIKE '[MISSING] %';
UPDATE md_customer SET name = '[ไม่พบชื่อ] ' || substr(name, 11) WHERE name LIKE '[MISSING] %';
UPDATE md_supplier SET name = '[ไม่พบชื่อ] ' || substr(name, 11) WHERE name LIKE '[MISSING] %';
UPDATE md_salesperson SET name = '[ไม่พบชื่อ] ' || substr(name, 11) WHERE name LIKE '[MISSING] %';
