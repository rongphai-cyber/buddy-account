-- 0100 ลูกค้าคนเดียวกันทุกโปรแกรม (docs/23 ข้อ 9 C1 · เจ้าของ "ใช้ค่าแนะนำ" 09/12/2569)
-- md_customer.phone_key = เบอร์โทรแบบตัวเลขล้วน (คำนวณด้วยทริกเกอร์จากช่อง phone ทุกทางที่เขียน) + ดัชนีค้นตามเบอร์
-- ไม่บังคับไม่ซ้ำ: ข้อมูลเดิมเบอร์เดียวกันอาจเป็นหลายรหัส (POS C<เบอร์> · Spa SPC… · Living LV…) — รหัสกลาง M<เบอร์> สร้างด้วย POST /api/v1/customers/ensure
ALTER TABLE md_customer ADD COLUMN IF NOT EXISTS phone_key varchar(20);
COMMENT ON COLUMN md_customer.phone_key IS 'เบอร์โทรแบบตัวเลขล้วน (ใหม่ — docs/23 C1) เบอร์แรกของช่องโทรศัพท์ +66→0 · ทริกเกอร์ md_customer_phone_key() คำนวณเองทุกครั้งที่บันทึก ห้ามเขียนเอง · ใช้ค้นลูกค้าด้วยเบอร์ ไม่บังคับไม่ซ้ำ (ข้อมูลเดิมเบอร์ซ้ำได้)';
CREATE INDEX IF NOT EXISTS ix_md_customer_company_phone_key ON md_customer (company_id, phone_key);

-- ต้องให้ผลตรงกับ phoneKey() ใน packages/core/src/party-identity.ts
CREATE OR REPLACE FUNCTION md_phone_key(p text) RETURNS varchar LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d ~ '^0[0-9]{8,9}$' THEN d WHEN d ~ '^66[1-9][0-9]{7,8}$' THEN '0' || substr(d, 3) END
    FROM (SELECT regexp_replace(regexp_replace(split_part(regexp_replace(COALESCE(p, ''), '[,;/]', ',', 'g'), ',', 1),
                 '(ต่อ|ext\.?|x)\s*[0-9]+\s*$', '', 'i'), '[^0-9]', '', 'g') AS d) s
$$;

CREATE OR REPLACE FUNCTION md_customer_phone_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.phone_key := md_phone_key(NEW.phone);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_md_customer_phone_key ON md_customer;
CREATE TRIGGER trg_md_customer_phone_key BEFORE INSERT OR UPDATE ON md_customer FOR EACH ROW EXECUTE FUNCTION md_customer_phone_key();

-- เติมให้ลูกค้าเดิมที่มีเบอร์ (แถวที่ได้ค่าเท่านั้น)
UPDATE md_customer SET phone_key = md_phone_key(phone) WHERE md_phone_key(phone) IS NOT NULL;
