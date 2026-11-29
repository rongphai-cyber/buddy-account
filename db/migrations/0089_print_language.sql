-- 0089 ภาษาเอกสารพิมพ์ตามหน้าจอ + ลูกค้า (HANDOFF 210 · เจ้าของ 29/11/2569 "ก ตามหน้าจอ+ลูกค้า")
-- ลำดับเลือกภาษาตอนพิมพ์ (core resolvePrintLang): เลือกตอนพิมพ์ > ภาษาเอกสารของลูกค้า/ผู้จำหน่าย > ภาษาของแบบฟอร์ม (ถ้าไม่ใช่ตามหน้าจอ) > ภาษาหน้าจอ
-- 1) ภาษาเอกสารในแฟ้มลูกค้า/ผู้จำหน่าย — ว่าง = ตามแบบฟอร์ม (แถวเดิมว่างทั้งหมด = พิมพ์เหมือนเดิม)
ALTER TABLE md_customer ADD COLUMN doc_lang char(2) CHECK (doc_lang IN ('th','en'));
COMMENT ON COLUMN md_customer.doc_lang IS 'ภาษาเอกสารที่พิมพ์ให้ลูกค้ารายนี้ th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — เจ้าของ 29/11/2569 HANDOFF 210)';
ALTER TABLE md_supplier ADD COLUMN doc_lang char(2) CHECK (doc_lang IN ('th','en'));
COMMENT ON COLUMN md_supplier.doc_lang IS 'ภาษาเอกสารที่พิมพ์ให้ผู้จำหน่ายรายนี้ (ใบสั่งซื้อ ใบสำคัญจ่าย ฯลฯ) th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — HANDOFF 210)';
-- 2) แบบฟอร์มที่บริษัทบันทึกไว้เป็นภาษาไทย (ค่าเริ่มต้นเดิม — แยกไม่ออกว่าตั้งใจเลือกหรือไม่) = "ตามภาษาหน้าจอ" (auto)
--    แบบฟอร์มที่ตั้งภาษาอังกฤษไว้ (ตั้งใจเลือก เพราะค่าเริ่มต้นเดิมคือไทย) คงเป็นอังกฤษ · ฟอร์มต้นแบบในโปรแกรมไม่ได้เก็บในตารางนี้ (โปรแกรมให้ค่า auto เอง)
--    layout บางแถวอาจเป็นสตริง JSON (โปรแกรมอ่านได้ทั้งสองแบบ) → แปลงเป็น object ก่อน
UPDATE sys_print_form SET layout = jsonb_set(CASE WHEN jsonb_typeof(layout) = 'string' THEN (layout #>> '{}')::jsonb ELSE layout END, '{lang}', '"auto"'::jsonb)
 WHERE jsonb_typeof(CASE WHEN jsonb_typeof(layout) = 'string' THEN (layout #>> '{}')::jsonb ELSE layout END) = 'object'
   AND coalesce(CASE WHEN jsonb_typeof(layout) = 'string' THEN (layout #>> '{}')::jsonb ELSE layout END ->> 'lang', 'th') <> 'en';
