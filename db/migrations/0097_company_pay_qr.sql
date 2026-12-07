-- 0097 รูป QR รับเงินของร้าน (เจ้าของ 07/12/2569 "ขอเพิ่มใส่ QR จาก Kshop หรือ อื่นๆ เองได้")
-- sys_company_image.kind เพิ่ม PAYQR (มีได้รูปเดียวต่อบริษัท เหมือนโลโก้) — พิมพ์ในกล่องรายละเอียดการชำระเงินแทน QR พร้อมเพย์ที่ระบบสร้าง
ALTER TABLE sys_company_image DROP CONSTRAINT IF EXISTS sys_company_image_kind_check;
ALTER TABLE sys_company_image ADD CONSTRAINT sys_company_image_kind_check CHECK (kind IN ('LOGO','SIGN','PAYQR'));
COMMENT ON COLUMN sys_company_image.kind IS 'LOGO=โลโก้บริษัท SIGN=ลายเซ็น PAYQR=รูป QR รับเงินของร้าน (เช่น K SHOP · มีได้รูปเดียว)';
