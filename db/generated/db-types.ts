// สร้างอัตโนมัติจาก db/spec/spec.py ด้วย `pnpm db:gen` — ห้ามแก้ไฟล์นี้ด้วยมือ
import type { ColumnType } from 'kysely';
type Gen<T> = ColumnType<T, T | undefined, T>;
/** แพ็กเกจบริการ (HANDOFF 185 · เจ้าของ 25/11/2569 แบบ A เอกสาร+ไฟล์) — ราคาต่อปี ไม่รวม VAT · ขีดจำกัดบริษัท ผู้ใช้ เอกสาร/เดือน พื้นที่ไฟล์ AI/เดือน + อัตราส่วนเกิน · ผู้ให้บริการแก้/เพิ่มได้ · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysPackageTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** รหัสแพ็กเกจ */
  code: string;
  /** ชื่อแพ็กเกจ */
  name_th: string;
  /** ราคาต่อปี (บาท ไม่รวม VAT) */
  price_year: Gen<string>;
  /** จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด) */
  max_companies: Gen<number | null>;
  /** จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด) */
  max_users: Gen<number | null>;
  /** เอกสารต่อเดือน (ว่าง = ไม่จำกัด · เกินแล้วคิดส่วนเกิน ไม่หยุด) */
  docs_per_month: Gen<number | null>;
  /** พื้นที่ไฟล์ (MB · ว่าง = ไม่จำกัด) */
  file_quota_mb: Gen<number | null>;
  /** หน่วย AI ต่อเดือน (HANDOFF 340 · อ่านบิลรุ่นประหยัด 1 ใบ = 1 หน่วย · ว่าง = ไม่จำกัด) */
  ai_per_month: Gen<number | null>;
  /** ส่วนเกิน: บริษัทเพิ่ม บาทต่อปี */
  over_company_year: Gen<string>;
  /** ส่วนเกิน: ผู้ใช้เพิ่ม บาทต่อปี */
  over_user_year: Gen<string>;
  /** ส่วนเกิน: บาทต่อเอกสาร */
  over_doc: Gen<string>;
  /** ส่วนเกิน: บาทต่อ GB ต่อเดือน */
  over_file_gb_month: Gen<string>;
  /** ส่วนเกิน: บาทต่อหน่วย AI ที่เกิน (HANDOFF 340) */
  over_ai: Gen<string>;
  /** A=ใช้ได้ I=เลิกขาย (ลูกค้าเดิมยังใช้ต่อ) */
  status: Gen<string>;
  /** ลำดับแสดง */
  sort_order: Gen<number>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ลูกค้าผู้ใช้บริการ (tenant) — หนึ่งรายมีได้หลายบริษัท ข้อมูลแต่ละรายแยกขาดจากกัน — Buddy Account */
export interface SysTenantTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** รหัสลูกค้าผู้ใช้บริการ */
  code: string;
  /** ชื่อลูกค้าผู้ใช้บริการ (เจ้าของบัญชี) */
  name: string;
  /** อีเมลผู้ติดต่อ */
  contact_email: Gen<string | null>;
  /** โทรศัพท์ผู้ติดต่อ */
  contact_phone: Gen<string | null>;
  /** แพ็กเกจ */
  plan: Gen<string>;
  /** จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด) */
  max_companies: Gen<number | null>;
  /** จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด) */
  max_users: Gen<number | null>;
  /** วันหมดอายุการใช้งาน */
  expires_on: Gen<string | null>;
  /** A=ใช้งาน S=ระงับ I=เลิกใช้ */
  status: Gen<string>;
  /** เหตุที่ระงับ (สถานะ S): UNPAID=ค้างชำระ (นับ 30 วันแล้วลบข้อมูล) OTHER=เหตุอื่น เช่น ความปลอดภัย (ไม่นับ) · HANDOFF 186 */
  suspend_reason: Gen<string | null>;
  /** วันที่ลงนามข้อตกลงการประมวลผลข้อมูลส่วนบุคคล (DPA) กับผู้ให้บริการ (T0.17) */
  dpa_signed_on: Gen<string | null>;
  /** วันที่เลิกใช้บริการ (ตั้งเมื่อเปลี่ยนสถานะเป็น I) */
  terminated_on: Gen<string | null>;
  /** ลบข้อมูลได้ตั้งแต่วันนี้ (เลิกใช้บริการ หรือระงับเพราะค้างชำระ + 30 วัน · HANDOFF 186 — ระหว่างนี้ลูกค้าขอสำเนาข้อมูลได้ · ผู้ให้บริการลบเองพร้อมพิมพ์รหัสยืนยัน) */
  purge_after: Gen<string | null>;
  /** ลบข้อมูลทั้งหมดของลูกค้าแล้วเมื่อ (เหลือเฉพาะรหัสและแฟ้มบันทึกเหตุการณ์) */
  purged_at: Gen<string | null>;
  /** ย้ายไปใช้เซิร์ฟเวอร์/ฐานข้อมูลแยกแล้ว: ที่อยู่ใหม่ (T0.18) — ผู้ใช้เข้าระบบที่นี่ไม่ได้ ระบบบอกที่อยู่ใหม่ */
  moved_to: Gen<string | null>;
  /** ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งานครบกี่นาที (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น 60 · 0 = ไม่ออกเอง ใช้ได้ครบอายุ session) — หน้าจอเตือนก่อน 1 นาที · เซิร์ฟเวอร์ปิด session ที่เกินเวลา + 2 นาที (เจ้าของ 16/12/2569) */
  idle_logout_minutes: Gen<number>;
  /** บังคับยืนยันตัวตนสองขั้นทุกผู้ใช้ของลูกค้านี้ (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น ปิด — ผู้ดูแลระบบบังคับเสมอ · ไม่ใช้กับเจ้าหน้าที่ผู้ให้บริการ · HANDOFF 146) */
  require_mfa: Gen<boolean>;
  /** 1 รหัสเข้าได้ทีละ 1 เครื่อง ทุกผู้ใช้ของลูกค้านี้ (ผู้ให้บริการตั้งที่หน้า ลูกค้าผู้ใช้บริการ · ค่าเริ่มต้น ปิด) — เข้าระบบจากเครื่องใหม่ = เครื่องเดิมออกจากระบบ · HANDOFF 156 */
  single_session: Gen<boolean>;
  /** ข้อมูลตัวอย่าง/ทดลอง (HANDOFF 204): เจ้าหน้าที่ผู้ให้บริการเข้าบริษัทของลูกค้านี้ได้ · ไม่ใช่ = ผู้ให้บริการเห็นเฉพาะข้อมูลภาพรวม (บริษัท ผู้ใช้ การใช้งาน) ไม่เห็น/ไม่แก้ข้อมูลบัญชี · ผู้ให้บริการตั้งที่ศูนย์ผู้ให้บริการเท่านั้น (บันทึกเหตุการณ์) */
  is_demo: Gen<boolean>;
  /** เวลาที่เปลี่ยนอีเมลผู้ติดต่อครั้งล่าสุด (HANDOFF 204): ลิงก์ตั้งรหัสผ่านที่ผู้ให้บริการสั่งส่งไปอีเมลนี้ไม่ได้ภายใน 7 วันหลังเปลี่ยน — กันเปลี่ยนเป็นอีเมลตัวเองแล้วยึดบัญชีลูกค้า */
  contact_email_changed_at: Gen<string | null>;
  /** แพ็กเกจบริการ (HANDOFF 185 · ว่าง = ไม่มีแพ็กเกจ ไม่จำกัด · max_companies/max_users ของลูกค้า = ค่าที่ทับแพ็กเกจ) */
  package_id: Gen<string | null>;
  /** เอกสารต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ) */
  docs_per_month: Gen<number | null>;
  /** พื้นที่ไฟล์ MB ของลูกค้านี้ (ว่าง = ตามแพ็กเกจ) */
  file_quota_mb: Gen<number | null>;
  /** หน่วย AI ต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ · HANDOFF 340) */
  ai_per_month: Gen<number | null>;
  /** ไฟล์/AI ครบ 100%: W=เตือนและคิดเงินส่วนเกิน S=หยุด (เอกสารไม่หยุดเด็ดขาด) */
  over_action: Gen<string>;
  /** ผู้จ่ายค่า AI (HANDOFF 190): C=ลูกค้าจ่ายเอง ใช้กุญแจ API ของบริษัท (ไม่นับหน่วย AI ของแพ็กเกจ ไม่คิดส่วนเกิน AI) · P=WTS จ่ายให้ (ค่าเริ่มต้นของลูกค้าใหม่ตั้งแต่ HANDOFF 340) ใช้กุญแจของผู้ให้บริการ เพดานต่อเดือนรวมทุกบริษัทของลูกค้า (นับหน่วย AI/ชุดเติม/ส่วนเกินตามแพ็กเกจ) — ผู้ให้บริการตั้งเท่านั้น */
  ai_payer: Gen<string>;
  /** เพดานค่า AI ต่อเดือน (ดอลลาร์สหรัฐ) เมื่อ WTS จ่ายให้ — รวมทุกบริษัทของลูกค้า · ค่าเริ่มต้น 20 · ว่าง = ไม่จำกัด (HANDOFF 190) */
  ai_limit_usd: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** โมดูล/โปรแกรมที่ลูกค้าผู้ใช้บริการใช้ได้ (WTS Solutions: Buddy POS Living HR Hotel Spa) — Hub อ่านเพื่อแสดงไทล์ (docs/17 B0.6) */
export interface SysTenantModuleTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าผู้ใช้บริการ */
  tenant_id: string;
  /** โมดูล: buddy pos living hr hotel spa */
  module_key: string;
  /** เปิดใช้ */
  enabled: Gen<boolean>;
  /** ใช้ได้ถึงวันที่ (ว่าง = ไม่หมดอายุ) */
  valid_to: Gen<string | null>;
  /** จำนวนผู้ใช้/เครื่องที่ซื้อ (ว่าง = ไม่จำกัด) */
  seats: Gen<number | null>;
  /** หมายเหตุ (เลขที่สัญญา/ใบเสนอราคา) */
  remark: Gen<string | null>;
  /** ที่อยู่หน้าเว็บของโปรแกรมสำหรับลูกค้านี้ — Hub เปิดพร้อมบัตรผ่าน (docs/17 B6) เช่น https://wtspos.example.com/office/ */
  app_url: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** คำขอย้ายบริษัทข้ามลูกค้า (HANDOFF 204 C2) — ผู้ให้บริการขอ แล้วผู้ดูแลระบบ (ADMIN) ของลูกค้าเดิมยืนยันในบัญชีของตัวเองก่อนย้าย */
export interface SysCompanyMoveRequestTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าเดิม (ผู้ยืนยัน) */
  source_tenant_id: string;
  /** ลูกค้าปลายทาง */
  target_tenant_id: string;
  /** บริษัทที่จะย้าย (รหัสแถว) */
  company_ids: unknown;
  /** รหัสบริษัทที่จะย้าย (แสดงผล) */
  company_codes: string;
  /** P=รอผู้ดูแลของลูกค้าเดิมยืนยัน A=ยืนยันและย้ายแล้ว R=ลูกค้าปฏิเสธ X=ผู้ให้บริการยกเลิก */
  status: Gen<string>;
  /** หมดอายุคำขอ (ยังไม่ยืนยัน = ใช้ไม่ได้) */
  expires_at: string;
  /** ผู้ยืนยัน/ปฏิเสธ (ผู้ดูแลของลูกค้าเดิม) */
  decided_by: Gen<string | null>;
  /** เวลาที่ยืนยัน/ปฏิเสธ */
  decided_at: Gen<string | null>;
  /** ผลการย้าย (จำนวนผู้ใช้ สิทธิ์ กุญแจ API ที่เปลี่ยน) */
  result: Gen<unknown | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าตั้งของผู้ให้บริการ (ทั้งระบบ ไม่ใช่ของบริษัท) เช่น อีเมลรับแจ้งเตือนใบสมัคร Reply-To ผู้ส่ง (HANDOFF 187) — เก็บในฐานข้อมูล ไม่อยู่ใน repo · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysPlatformSettingTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ชื่อค่า เช่น mail.signup_notify */
  key: string;
  /** ค่า (JSON) */
  value: unknown;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ใบสมัครใช้งานจากหน้าสมัครเอง (ข้อกำหนดเจ้าของ 30/10/2569) — ผู้ให้บริการอนุมัติแล้วสร้างลูกค้าผู้ใช้บริการ + ผู้ดูแลคนแรก */
export interface SysSignupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ชื่อกิจการ/ร้านที่สมัคร */
  business_name: string;
  /** ชื่อผู้สมัคร (ผู้ติดต่อ) */
  contact_name: string;
  /** อีเมลผู้ติดต่อ */
  contact_email: string;
  /** โทรศัพท์ผู้ติดต่อ */
  contact_phone: string;
  /** เลขประจำตัวผู้เสียภาษีของกิจการ (ไม่บังคับ) — ใช้ตั้งบริษัทแรกเมื่ออนุมัติ (HANDOFF 154) */
  tax_id: Gen<string | null>;
  /** ประเภทธุรกิจที่เลือกตอนสมัคร (TRADE ซื้อมาขายไป · SERVICE บริการ · MFG ผลิต · BLANK ว่าง) — ข้อมูลตั้งต้นของบริษัทแรกเมื่ออนุมัติ (HANDOFF 160) */
  business_template: Gen<string | null>;
  /** รหัสผู้ใช้ที่ขอ (ผู้ดูแลคนแรกของลูกค้า) */
  username: string;
  /** รหัสผ่านที่ตั้ง (bcrypt) — ล้างทิ้งเมื่ออนุมัติ/ไม่อนุมัติแล้ว */
  password_hash: Gen<string | null>;
  /** เวลาที่ยอมรับเงื่อนไขการใช้บริการและข้อตกลงข้อมูลส่วนบุคคล */
  accepted_terms_at: string;
  /** IP ที่ส่งใบสมัคร (กันสแปม) */
  client_ip: Gen<string | null>;
  /** P=รออนุมัติ A=อนุมัติแล้ว R=ไม่อนุมัติ */
  status: Gen<string>;
  /** ลูกค้าผู้ใช้บริการที่สร้างจากใบสมัครนี้ */
  tenant_id: Gen<string | null>;
  /** ผู้อนุมัติ/ไม่อนุมัติ (ว่าง = อนุมัติอัตโนมัติ) */
  decided_by: Gen<string | null>;
  /** เวลาที่อนุมัติ/ไม่อนุมัติ */
  decided_at: Gen<string | null>;
  /** เหตุผลที่ไม่อนุมัติ */
  reject_reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** อีเมลที่ระบบส่ง (HANDOFF 187): แจ้งผู้ให้บริการเมื่อมีใบสมัคร · แจ้งผู้สมัครว่าได้รับ/อนุมัติ/ไม่อนุมัติ — สถานะต่อใบสมัครและชนิด ส่งใหม่ได้ · ไม่เก็บเนื้อหา (สร้างใหม่จากใบสมัครตอนส่งซ้ำ) · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysMailLogTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ใบสมัครที่เกี่ยวข้อง */
  signup_id: Gen<string | null>;
  /** ลูกค้าผู้ใช้บริการ (เมื่ออนุมัติแล้ว) */
  tenant_id: Gen<string | null>;
  /** ชนิด: SIGNUP_NOTIFY แจ้งผู้ให้บริการ · SIGNUP_RECEIVED ได้รับใบสมัคร · SIGNUP_APPROVED อนุมัติแล้ว · SIGNUP_REJECTED ไม่อนุมัติ */
  kind: string;
  /** ผู้รับ (คั่นด้วยจุลภาค) */
  recipients: string;
  /** หัวเรื่อง */
  subject: Gen<string | null>;
  /** S=ส่งแล้ว F=ส่งไม่สำเร็จ K=ไม่ได้ส่ง (ปิดการส่งอีเมล/ไม่มีผู้รับ) */
  status: string;
  /** รหัสข้อความจากผู้ให้บริการส่งอีเมล */
  message_id: Gen<string | null>;
  /** ข้อผิดพลาด (ไม่มีความลับ) */
  error: Gen<string | null>;
  /** จำนวนครั้งที่ส่ง */
  attempts: Gen<number>;
  /** ส่งครั้งล่าสุดเมื่อ */
  last_attempt_at: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บริษัท (หนึ่งฐานข้อมูลรองรับหลายบริษัท) */
export interface SysCompanyTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าผู้ใช้บริการที่เป็นเจ้าของบริษัทนี้ */
  tenant_id: string;
  /** รหัสบริษัท (เดิมคือชื่อโฟลเดอร์ข้อมูล เช่น TESTRice) */
  code: string;
  /** ชื่อกิจการภาษาไทย */
  name_th: string;
  /** ชื่อกิจการภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ที่อยู่ภาษาไทย */
  address_th: Gen<string | null>;
  /** ที่อยู่ภาษาอังกฤษ */
  address_en: Gen<string | null>;
  /** รหัสไปรษณีย์ (ใหม่ — แยกจากข้อความที่อยู่) */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** เลขประจำตัวผู้เสียภาษี 13 หลัก */
  tax_id: Gen<string | null>;
  /** เลขทะเบียนการค้า/นิติบุคคล */
  trade_reg_no: Gen<string | null>;
  /** เลขที่บัญชีนายจ้างประกันสังคม */
  social_security_no: Gen<string | null>;
  /** สกุลเงินหลัก */
  base_currency: Gen<string>;
  /** ระบบปี B=พ.ศ. C=ค.ศ. */
  year_system: Gen<string>;
  /** A=ใช้งาน I=เลิกใช้ */
  status: Gen<string>;
  /** ให้ผู้ใช้เชื่อมแอป AI ภายนอก (MCP อ่านอย่างเดียว) กับบริษัทนี้ได้ — ผู้ดูแลระบบของลูกค้าเปิดเอง ค่าเริ่มต้นปิด (HANDOFF 344) */
  mcp_enabled: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สาขา / จุดทำงาน (สำนักงานใหญ่ สาขา โรงแรมแต่ละแห่ง) */
export interface SysBranchTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสสาขา */
  code: string;
  /** ชื่อสาขา */
  name: string;
  /** เลขที่สาขาตามกรมสรรพากร (00000 = สำนักงานใหญ่) */
  tax_branch_no: Gen<string>;
  /** ที่อยู่สาขา (พิมพ์บนใบกำกับภาษี) */
  address: Gen<string | null>;
  /** รหัสไปรษณีย์ของสาขา */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** เป็นสำนักงานใหญ่ */
  is_head_office: Gen<boolean>;
  /** คลังหลักของสาขา */
  default_warehouse_id: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประวัติที่อยู่ของกิจการ (สำนักงานใหญ่/สาขา) ตามวันที่มีผล — เอกสารพิมพ์ที่อยู่ที่มีผล ณ วันที่เอกสาร (HANDOFF 180 · เจ้าของ 24/11/2569 "ปี 2567 ใช้ที่ 303 … ปี 2568 เป็น 340 … เอกสารแต่ละช่วงเวลาจะต้องออกให้ถูกต้อง") */
export interface SysAddressHistoryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สาขา (ว่าง = ที่อยู่ของบริษัท/สำนักงานใหญ่) */
  branch_id: Gen<string | null>;
  /** มีผลตั้งแต่วันที่ */
  effective_from: string;
  /** ที่อยู่ภาษาไทยที่พิมพ์ในเอกสาร (บรรทัด 1–2 คั่นด้วยขึ้นบรรทัดใหม่ · สาขา = ที่อยู่สาขา) */
  address_th: Gen<string | null>;
  /** ที่อยู่ภาษาอังกฤษที่พิมพ์ในเอกสาร (บรรทัด 1–2) */
  address_en: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** หมายเหตุ เช่น ย้ายสำนักงาน */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประวัติการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการตามวันที่มีผล — เอกสารซื้อ/ขายมี VAT เฉพาะวันที่ที่จดทะเบียนอยู่ (HANDOFF 209 · เจ้าของ 29/11/2569 "การออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT") */
export interface SysVatRegistrationHistoryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** มีผลตั้งแต่วันที่ (วันที่จดทะเบียน หรือวันที่ยกเลิกจด) */
  effective_from: string;
  /** true = จดทะเบียน VAT · false = ไม่จด/ยกเลิกจดทะเบียน */
  registered: Gen<boolean>;
  /** เลขที่ใบทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20) */
  pp20_no: Gen<string | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผู้ใช้งาน */
export interface SysUserTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าผู้ใช้บริการที่ผู้ใช้สังกัด (ว่าง = เจ้าหน้าที่ผู้ให้บริการโปรแกรม) */
  tenant_id: Gen<string | null>;
  /** รหัสผู้ใช้ (USERID ใน Express ยาว 8) */
  username: string;
  /** ชื่อผู้ใช้ */
  display_name: string;
  /** รหัสผ่านแบบ hash (argon2/bcrypt) — เก็บใน client เพื่อเข้าระบบตอนออฟไลน์ */
  password_hash: Gen<string | null>;
  /** กลุ่มผู้ใช้ */
  user_group_id: Gen<string | null>;
  /** ระดับอนุมัติ 0–9 */
  approval_level: Gen<number>;
  /** ตรวจสอบสิทธิ์ก่อนใช้งาน: true = จำกัดเพิ่มตามตารางสิทธิ์รายเมนู (sys_permission), false = ใช้สิทธิ์พื้นฐานตามระดับอนุมัติ (คู่มือบทที่ 23) */
  check_rights: Gen<boolean>;
  /** โปรแกรมที่ผู้ใช้เปิดได้จาก Hub (เจ้าของ 09/11/2569) — ว่าง = ทุกโปรแกรมที่ลูกค้าเปิดใช้ · ["buddy","pos",…] = เฉพาะที่ระบุ · ไม่มี buddy = เห็นเฉพาะหน้าเปิดโปรแกรม (ผู้ดูแลระบบใช้ได้ทุกโปรแกรมเสมอ) */
  app_access: Gen<unknown | null>;
  /** ภาษาเมนู th/en */
  menu_language: Gen<string>;
  /** เครื่องพิมพ์ประจำ */
  default_printer: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เข้าระบบครั้งล่าสุด */
  last_login_at: Gen<string | null>;
  /** 1 รหัสเข้าได้ทีละ 1 เครื่อง เฉพาะผู้ใช้นี้ (เข้มกว่าค่าของลูกค้าได้ ผ่อนไม่ได้ — ลูกค้าเปิดแล้วทุกคนถูกจำกัด) · HANDOFF 156 */
  single_session: Gen<boolean>;
  /** อีเมลของผู้ใช้ (ผู้ดูแลของลูกค้าใส่ให้ · เจ้าของ 16/12/2569): รับรหัส 6 หลักตอนเข้าระบบ (วิธี E) และตอนลืมรหัสผ่าน */
  email: Gen<string | null>;
  /** ยืนยันอีเมลแล้วเมื่อ (ใส่รหัสจากอีเมลถูกครั้งแรก) — เปลี่ยนอีเมล = ล้าง · ลืมรหัสผ่านส่งได้เฉพาะอีเมลที่ยืนยันแล้ว */
  email_verified_at: Gen<string | null>;
  /** วิธียืนยันตัวตนขั้นที่ 2: T = แอป Authenticator · E = รหัส 6 หลักทางอีเมล (เฉพาะพนักงาน — ผู้ดูแลระบบใช้ Authenticator เสมอ) */
  signin_method: Gen<string>;
  /** สไตล์หน้าจอของผู้ใช้คนนี้ (ปุ่ม 🎨 สไตล์ บนแถบบน · เจ้าของ 04/12/2569 HANDOFF 247): โทนสี แถบสี สีตัวหนังสือ สีหัวเรื่อง ขนาดตัวหนังสือ แบบอักษร รูปแบบปุ่ม — เลือกจากชุดพาสเทลที่กำหนด · ว่าง = ตามธีมของบริษัท */
  ui_style: Gen<unknown | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ความปลอดภัยการเข้าระบบของผู้ใช้ (T0.16): ยืนยันตัวตนสองขั้น TOTP + ล็อกเมื่อใส่รหัสผ่านผิด — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก */
export interface SysUserSecurityTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ผู้ใช้ */
  user_id: string;
  /** กุญแจ TOTP (เข้ารหัส AES-256-GCM ด้วยกุญแจหลักของเครื่องแม่ข่าย) */
  totp_secret_enc: Gen<string | null>;
  /** เปิดยืนยันตัวตนสองขั้นแล้ว (ยืนยันรหัสจากแอปสำเร็จ) */
  totp_enabled: Gen<boolean>;
  /** เปิดยืนยันตัวตนสองขั้นเมื่อ */
  totp_enabled_at: Gen<string | null>;
  /** ช่วงเวลา (30 วินาที) ของรหัสที่ใช้ล่าสุด — กันใช้รหัสเดิมซ้ำ */
  totp_last_step: Gen<number | null>;
  /** รหัสสำรอง (SHA-256) ใช้ได้ครั้งละหนึ่งรหัสเมื่อไม่มีมือถือ */
  totp_recovery: Gen<unknown | null>;
  /** จำนวนครั้งที่ใส่รหัสผิดติดกัน */
  failed_logins: Gen<number>;
  /** ล็อกถึงเวลานี้ (ใส่รหัสผิด 5 ครั้ง = 15 นาที) */
  locked_until: Gen<string | null>;
  /** เปลี่ยนรหัสผ่านล่าสุด */
  password_changed_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย") — มือถือเก็บกุญแจลับ เซิร์ฟเวอร์เก็บเฉพาะกุญแจสาธารณะ · ต้องยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN ของเครื่อง) ทุกครั้ง = เทียบเท่ารหัสผ่าน + ยืนยันสองขั้น · ผู้ใช้ลบเองได้ ผู้ดูแลล้างได้ (มือถือหาย) — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก */
export interface SysUserPasskeyTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ผู้ใช้เจ้าของกุญแจ */
  user_id: string;
  /** ชื่อเว็บที่ผูกกุญแจ (เช่น app.worktruesolution.net) — กุญแจใช้ได้เฉพาะเว็บนี้ */
  rp_id: string;
  /** รหัสกุญแจจากมือถือ (base64url) */
  credential_id: string;
  /** กุญแจสาธารณะ SPKI DER (base64url) — ใช้ตรวจลายเซ็นตอนเข้าระบบ */
  public_key: string;
  /** อัลกอริทึม COSE: -7 ES256 · -257 RS256 · -8 EdDSA */
  alg: number;
  /** ตัวนับลายเซ็นล่าสุดของกุญแจ (กันกุญแจถูกคัดลอก · มือถือที่ไม่นับส่ง 0) */
  sign_count: Gen<number>;
  /** ชื่อเครื่องที่ผู้ใช้เห็น (เช่น Android · Chrome) */
  name: string;
  /** เข้าระบบด้วยกุญแจนี้ล่าสุด */
  last_used_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ลิงก์เชิญผู้ใช้ตั้งรหัสผ่านเอง (HANDOFF 184 · เจ้าของ 24/11/2569) — ผู้ดูแลของลูกค้าสร้างลิงก์ส่งทาง LINE · ใช้ได้ครั้งเดียว มีวันหมดอายุ ยกเลิก/ออกใหม่ได้ · เก็บเฉพาะ hash ของ token · ผู้ดูแลไม่เห็นรหัสผ่าน — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก */
export interface SysUserInviteTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ผู้ใช้ที่ถูกเชิญ */
  user_id: string;
  /** ลูกค้าผู้ใช้บริการของผู้ใช้ (ว่าง = เจ้าหน้าที่ผู้ให้บริการ) */
  tenant_id: Gen<string | null>;
  /** SHA-256 ของ token ในลิงก์ (ไม่เก็บ token จริง) */
  token_hash: string;
  /** ลิงก์หมดอายุ */
  expires_at: string;
  /** ใช้ลิงก์ตั้งรหัสผ่านแล้วเมื่อ (ใช้ได้ครั้งเดียว) */
  used_at: Gen<string | null>;
  /** ยกเลิกลิงก์เมื่อ (ผู้ดูแลยกเลิก หรือออกลิงก์ใหม่แทน) */
  revoked_at: Gen<string | null>;
  /** ส่งลิงก์ไปที่อีเมลนี้ (อีเมลของผู้ใช้ · เจ้าของ 16/12/2569 "Link ควรจะส่งเข้าทางอีเมล์") — เปิดลิงก์ที่ส่งทางอีเมลนี้ = ยืนยันอีเมลของผู้ใช้ · ว่าง = คัดลอกส่งเอง */
  sent_to: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การเข้าระบบ (session) ของผู้ใช้ — Buddy Account */
export interface SysSessionTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ผู้ใช้ */
  user_id: string;
  /** SHA-256 ของ token ใน cookie (ไม่เก็บ token จริง) */
  token_hash: string;
  /** บริษัทที่เลือกอยู่ */
  current_company_id: Gen<string | null>;
  /** สาขาที่เลือกอยู่ */
  current_branch_id: Gen<string | null>;
  /** วันที่ทำการ (Express: เปลี่ยนวันทำการ) */
  work_date: Gen<string | null>;
  /** หมดอายุ */
  expires_at: string;
  /** IP ที่เข้าระบบ */
  ip_address: Gen<string | null>;
  /** เบราว์เซอร์ */
  user_agent: Gen<string | null>;
  /** ออกจากระบบเมื่อ */
  ended_at: Gen<string | null>;
  /** เหตุที่สิ้นสุด: ว่าง = ออกจากระบบเอง · REPLACED = เข้าระบบจากเครื่องอื่น (1 รหัส 1 เครื่อง · HANDOFF 156) · IDLE = ไม่ได้ใช้งานครบเวลาที่ผู้ดูแลตั้ง (16/12/2569) */
  end_reason: Gen<string | null>;
  /** ใช้งานล่าสุดเมื่อ (หน้าจอแจ้งทุกครั้งที่เปลี่ยนเมนู + ทุกราว 1 นาทีขณะเปิดแท็บอยู่ · HANDOFF 214) */
  last_seen_at: Gen<string | null>;
  /** รหัสเมนูที่เปิดอยู่ (จาก menu.ts เท่านั้น ไม่เก็บที่อยู่/เลขที่เอกสาร · HANDOFF 214) */
  current_menu: Gen<string | null>;
  /** ผู้ใช้ใช้งานจริงล่าสุดเมื่อ (เข้าระบบ · เมาส์/แป้นพิมพ์/แตะจอ ที่หน้าจอแจ้งมา — ไม่นับตัวจับเวลา) ใช้ตัดสินออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · end_reason IDLE (16/12/2569) */
  last_active_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กลุ่มผู้ใช้ */
export interface SysUserGroupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าผู้ใช้บริการ (ว่าง = กลุ่มของผู้ให้บริการ) */
  tenant_id: Gen<string | null>;
  /** รหัสกลุ่ม */
  code: string;
  /** ชื่อกลุ่ม */
  name: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผู้ใช้ ↔ บริษัท/สาขาที่เข้าได้ */
export interface SysUserCompanyTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ผู้ใช้ */
  user_id: string;
  /** จำกัดเฉพาะสาขา (ว่าง = ทุกสาขา) */
  branch_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการเมนู/ฟังก์ชันที่ใช้กำหนดสิทธิ์ */
export interface SysMenuTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** รหัสเมนู เช่น AR.IV, GL.JV */
  code: string;
  /** ชื่อเมนู */
  name_th: string;
  /** ชื่อเมนูภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** เมนูแม่ */
  parent_id: Gen<string | null>;
  /** ลำดับ */
  sort_order: Gen<number>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สิทธิ์ 7 ชนิดต่อ ผู้ใช้/กลุ่ม × บริษัท × เมนู — รายช่อง: ช่องว่างได้ค่าจากเมนูหลัก แล้วจากกลุ่มของผู้ใช้ (HANDOFF 197) */
export interface SysPermissionTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** U=ผู้ใช้ G=กลุ่ม */
  subject_type: string;
  /** id ของผู้ใช้หรือกลุ่ม */
  subject_id: string;
  /** เมนู */
  menu_id: string;
  /** อ่าน Y/L/N/S · ว่าง = ตามเมนูหลัก/กลุ่ม (HANDOFF 197) */
  can_read: Gen<string | null>;
  /** เพิ่ม · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_add: Gen<string | null>;
  /** แก้ไข · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_edit: Gen<string | null>;
  /** ยกเลิกเอกสาร · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_cancel: Gen<string | null>;
  /** ลบ · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_delete: Gen<string | null>;
  /** พิมพ์ · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_print: Gen<string | null>;
  /** อนุมัติ · ว่าง = ตามเมนูหลัก/กลุ่ม */
  can_approve: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** เครื่อง/อุปกรณ์ที่ลงทะเบียนใช้งานออฟไลน์ */
export interface SysDeviceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สาขาที่เครื่องนี้ประจำ */
  branch_id: string;
  /** รหัสเครื่อง (ใช้ในเลขที่เอกสารออฟไลน์ เช่น POS1) */
  code: string;
  /** ชื่อเครื่อง */
  name: string;
  /** server/desktop/pos/mobile */
  kind: Gen<string>;
  /** กุญแจสาธารณะสำหรับยืนยันตัวเครื่องตอนซิงก์ */
  public_key: Gen<string | null>;
  /** ซิงก์สำเร็จครั้งล่าสุด */
  last_sync_at: Gen<string | null>;
  /** ลำดับ change log ล่าสุดที่ดึงแล้ว */
  last_pull_seq: Gen<number>;
  /** A=ใช้งาน I=ระงับ (ระงับแล้วซิงก์ไม่ได้) */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าเริ่มต้นของระบบแบบ key–value (แทนฟิลด์ 244 ช่องใน ISINFO) */
export interface SysSettingTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ค่าเฉพาะสาขา (ว่าง = ทั้งบริษัท) */
  branch_id: Gen<string | null>;
  /** ระบบ: GEN IC AR AP FN GL FA */
  module: string;
  /** ชื่อค่า เช่น ic.posting_method */
  key: string;
  /** ค่า (JSON) */
  value: unknown;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** นิยามค่าเริ่มต้นแต่ละตัว (ชนิด ค่า default และฟิลด์ต้นทางใน Express) */
export interface SysSettingDefTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ชื่อค่า */
  key: string;
  /** ระบบ */
  module: string;
  /** bool/int/decimal/text/code/account */
  data_type: string;
  /** ค่าเริ่มต้น */
  default_value: Gen<unknown | null>;
  /** คำอธิบาย */
  label_th: string;
  /** ฟิลด์ใน ISINFO */
  express_field: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บันทึกการใช้งาน (Log file) — เพิ่มได้อย่างเดียว เก็บ ≥ 2 ปี */
export interface SysActivityLogTable {
  /** ลำดับ (PK) */
  seq: Gen<number>;
  /** บริษัท */
  company_id: Gen<string | null>;
  /** วันเวลา */
  occurred_at: Gen<string>;
  /** ผู้ทำรายการ */
  user_id: Gen<string | null>;
  /** ผู้อนุมัติแทน (override) */
  auth_user_id: Gen<string | null>;
  /** เครื่องที่ทำรายการ */
  device_id: Gen<string | null>;
  /** ระบบ */
  module: Gen<string | null>;
  /** รหัสเหตุการณ์ เช่น LOGIN ADD EDIT CANCEL DELETE PRINT APPROVE RESTORE */
  action: string;
  /** เลขที่เอกสาร */
  doc_no: Gen<string | null>;
  /** ตารางที่เกี่ยวข้อง */
  table_name: Gen<string | null>;
  /** แถวที่เกี่ยวข้อง */
  row_id: Gen<string | null>;
  /** รายละเอียด/ค่าเดิม-ค่าใหม่ */
  detail: Gen<unknown | null>;
}
/** แบบฟอร์มพิมพ์เอกสารที่ผู้ใช้กำหนด (ฟอร์ม 1–9 ต่อชนิดเอกสาร) — แทนภาษารายงานของ Express */
export interface SysPrintFormTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ชนิดเอกสาร (doc_class เช่น IV RE PS หรือ GL = ใบสำคัญ) */
  scope: string;
  /** หมายเลขฟอร์ม 1–9 (ตรงกับเมนูพิมพ์) */
  slot: number;
  /** ชื่อแบบฟอร์ม */
  name: string;
  /** ต้นแบบ grid=มีเส้น plain=ไม่มีเส้น half=ครึ่งหน้า (A5) cont=ต่อเนื่อง 9.5 นิ้ว */
  base: Gen<string>;
  /** รายละเอียดแบบฟอร์ม (หัวเรื่อง คอลัมน์ ช่องลงชื่อ สำเนา ขนาดอักษร …) */
  layout: unknown;
  /** A=ใช้งาน I=ไม่แสดงในเมนู */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รูปของบริษัทสำหรับพิมพ์เอกสาร: โลโก้ และลายเซ็นผู้มีอำนาจ (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB */
export interface SysCompanyImageTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** LOGO=โลโก้บริษัท SIGN=ลายเซ็น PAYQR=รูป QR รับเงินของร้าน (เช่น K SHOP · มีได้รูปเดียว) */
  kind: string;
  /** ชื่อ เช่น ลายเซ็นกรรมการผู้จัดการ (โลโก้ = LOGO) */
  name: string;
  /** image/png หรือ image/jpeg */
  mime: string;
  /** รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key) */
  data: string;
  /** ขนาดแฟ้ม (ไบต์) */
  bytes: number;
  /** ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/<kind>/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data */
  storage_key: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (เงื่อนไข + คอลัมน์ที่แสดง) */
export interface SysReportCustomTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสรายงานของผู้ใช้ เช่น U01 */
  code: string;
  /** รหัสรายงานต้นฉบับ เช่น 1.1.1 */
  base_code: string;
  /** ชื่อรายงาน (หัวรายงาน) */
  name: string;
  /** เงื่อนไขที่บันทึกไว้ */
  params: unknown;
  /** คอลัมน์ที่ซ่อน */
  hidden_cols: Gen<unknown | null>;
  /** พิมพ์แนวนอน (ว่าง = ตามต้นฉบับ) */
  landscape: Gen<boolean | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กุญแจ API ให้ระบบอื่นเชื่อมต่อ (T7.5) — ทำงานในนามผู้ใช้ที่ผูกไว้ ในบริษัทนี้เท่านั้น สิทธิ์ตามผู้ใช้นั้น */
export interface SysApiKeyTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ทำงานในนามผู้ใช้ (สิทธิ์ตามผู้ใช้นี้) */
  user_id: string;
  /** ชื่อกุญแจ เช่น ระบบหน้าร้าน */
  name: string;
  /** ส่วนต้นของกุญแจ (เปิดเผยได้ ใช้ค้นหา/แสดงในรายการ) */
  key_prefix: string;
  /** SHA-256 ของส่วนลับ (ไม่เก็บกุญแจจริง — แสดงครั้งเดียวตอนสร้าง) */
  key_hash: string;
  /** อ่านอย่างเดียว (GET เท่านั้น) */
  read_only: Gen<boolean>;
  /** หมดอายุ (ว่าง = ไม่หมดอายุ) */
  expires_on: Gen<string | null>;
  /** A=ใช้งาน I=ยกเลิกแล้ว */
  status: Gen<string>;
  /** ใช้ครั้งล่าสุด */
  last_used_at: Gen<string | null>;
  /** IP ที่ใช้ครั้งล่าสุด */
  last_used_ip: Gen<string | null>;
  /** ระบบที่ใช้กุญแจนี้ เช่น wts-living (HANDOFF ข้อ 87) — ตั้งแล้ว X-Source-System ต้องตรง · ว่าง = ตามที่คำขอส่งมา */
  source_system: Gen<string | null>;
  /** อ่าน/พิมพ์เอกสารผ่าน GET /api/v1/docs/:id/print: S=เฉพาะเอกสารที่ระบบเดียวกันส่งเข้ามา A=ทุกเอกสารของบริษัท (ตามสิทธิ์ผู้ใช้) */
  doc_scope: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แอป AI ภายนอกที่ลงทะเบียนเข้ามาเอง (MCP · OAuth Dynamic Client Registration RFC 7591 · HANDOFF 344) — เช่น Claude ChatGPT · ไม่ผูกบริษัท ไม่มีสิทธิ์อะไรจนกว่าผู้ใช้กดอนุญาต · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysMcpClientTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** รหัสแอปที่ออกให้ (เปิดเผยได้ — แอปส่งมาทุกครั้งที่ขออนุญาต) */
  client_id: string;
  /** ชื่อแอปตามที่แอปแจ้งมาเอง (แสดงคู่กับชื่อเว็บปลายทางในหน้าขออนุญาต) */
  client_name: string;
  /** ที่อยู่รับผลการอนุญาตที่แอปลงทะเบียน (https หรือเครื่องตัวเอง) — ที่อยู่อื่นไม่รับ */
  redirect_uris: unknown;
  /** IP ที่ลงทะเบียน */
  created_ip: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การอนุญาตให้แอป AI ภายนอกอ่านข้อมูลบริษัทแทนผู้ใช้ (MCP อ่านอย่างเดียว · OAuth 2.1 · HANDOFF 344) — ผูก 1 ผู้ใช้ × 1 บริษัท × 1 แอป · สิทธิ์ไม่เกินสิทธิ์ของผู้ใช้ · เก็บเฉพาะ SHA-256 ของโทเคน · เพิกถอน = สถานะ I (ไม่ลบ) · ไม่อยู่ในแฟ้มสำรอง · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysMcpGrantTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ผู้ใช้ที่กดอนุญาต (แอปอ่านข้อมูลด้วยสิทธิ์ของผู้ใช้นี้) */
  user_id: string;
  /** แอปที่ได้รับอนุญาต */
  client_ref: string;
  /** ชื่อแอป ณ ตอนอนุญาต */
  client_name: string;
  /** ชื่อเว็บที่รับผลการอนุญาต (เช่น claude.ai) — บอกว่าเป็นแอปของใครจริง */
  redirect_host: string;
  /** ขอบเขตที่อนุญาต (ระยะ 1 = buddy.read อ่านอย่างเดียว) */
  scope: Gen<string>;
  /** ที่อยู่ประตู MCP ที่โทเคนใช้ได้ (RFC 8707 — โทเคนใช้กับที่อื่นไม่ได้) */
  resource: string;
  /** SHA-256 ของโทเคนเข้าใช้ล่าสุด (อายุ 1 ชั่วโมง) */
  access_hash: Gen<string | null>;
  /** โทเคนเข้าใช้หมดอายุ */
  access_expires: Gen<string | null>;
  /** SHA-256 ของโทเคนต่ออายุล่าสุด (ใช้ได้ครั้งเดียว ได้ชุดใหม่ทุกครั้ง) */
  refresh_hash: Gen<string | null>;
  /** โทเคนต่ออายุหมดอายุ (30 วันนับจากต่ออายุครั้งล่าสุด) */
  refresh_expires: Gen<string | null>;
  /** A=ใช้งาน I=เพิกถอนแล้ว */
  status: Gen<string>;
  /** เพิกถอนเมื่อ */
  revoked_at: Gen<string | null>;
  /** ผู้เพิกถอน (ผู้ใช้เอง หรือผู้ดูแลระบบ) */
  revoked_by: Gen<string | null>;
  /** เหตุที่เพิกถอน */
  revoke_reason: Gen<string | null>;
  /** แอปเรียกครั้งล่าสุด */
  last_used_at: Gen<string | null>;
  /** IP ที่แอปเรียกครั้งล่าสุด */
  last_used_ip: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนคำขอของเจ้าของข้อมูลส่วนบุคคล (PDPA ม.30–36, บันทึกตาม ม.39) — ขอดู/ขอสำเนา ขอแก้ ขอลบ ขอคัดค้าน และผลการดำเนินการ (T0.17) */
export interface SysPdpaRequestTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ACCESS=ขอดู/ขอรับสำเนา PORT=ขอโอนย้าย RECTIFY=ขอแก้ไข ERASE=ขอลบ/ทำให้ไม่ระบุตัวตน OBJECT=คัดค้าน/ระงับใช้ */
  request_type: string;
  /** CUSTOMER SUPPLIER SALESPERSON CONTACT EMPLOYEE */
  subject_type: string;
  /** id ของเจ้าของข้อมูล (ลูกค้า/ผู้จำหน่าย/พนักงานขาย/ผู้ติดต่อ) */
  subject_id: Gen<string | null>;
  /** รหัสของเจ้าของข้อมูล (ไม่เก็บชื่อ — ทะเบียนนี้ต้องไม่เป็นที่เก็บข้อมูลส่วนบุคคลเสียเอง) */
  subject_code: Gen<string | null>;
  /** วันที่ได้รับคำขอ */
  received_on: string;
  /** O=รอดำเนินการ D=ดำเนินการแล้ว R=ปฏิเสธ */
  status: Gen<string>;
  /** การลบที่ทำ: CONTACT=ลบข้อมูลติดต่อ FULL=ปิดบังทั้งหมด */
  erase_mode: Gen<string | null>;
  /** เหตุผล (เช่น เหตุที่ปฏิเสธ: ต้องเก็บเอกสารบัญชี/ภาษี 5 ปี) */
  reason: Gen<string | null>;
  /** สิ่งที่ดำเนินการ (ชื่อช่อง/จำนวนแถว — ไม่เก็บค่าข้อมูล) */
  result: Gen<unknown | null>;
  /** วันที่ดำเนินการเสร็จ/แจ้งผล */
  completed_on: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าลับของบริษัท (เข้ารหัส AES-256-GCM ด้วยกุญแจของเครื่องแม่ข่าย) เช่น กุญแจ API ของ Claude (T7.7) — ไม่ส่งกลับหน้าจอ ไม่อยู่ในแฟ้มสำรอง/คัดลอกบริษัท */
export interface SysSecretTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ชนิดค่าลับ เช่น ANTHROPIC_KEY */
  code: string;
  /** ค่าที่เข้ารหัสแล้ว (iv.tag.ciphertext แบบ base64) */
  value_enc: string;
  /** ส่วนท้ายสำหรับแสดง เช่น …abcd */
  hint: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สถานะคิวส่งเอกสารของโปรแกรมอื่น (WTS-POS WTS-SOP …) ที่รายงานเข้ามาด้วยกุญแจ API — Hub แสดง SyncStatus รวม + ตัวเลขสำคัญต่อไทล์ (docs/17 B6.2) · แถวเดียวต่อบริษัทต่อระบบ เขียนทับทุกครั้ง */
export interface SysSourceStatusTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ระบบต้นทาง เช่น wts-pos wts-sop */
  source_system: string;
  /** จำนวนรายการรอส่งเข้า Buddy */
  pending: Gen<number>;
  /** จำนวนรายการส่งไม่ผ่าน (ต้องแก้ที่ต้นทาง) */
  failed: Gen<number>;
  /** รายการรอส่งที่เก่าที่สุดเกิดเมื่อ */
  oldest_pending_at: Gen<string | null>;
  /** ส่งเข้า Buddy สำเร็จล่าสุดเมื่อ */
  last_sent_at: Gen<string | null>;
  /** ข้อความจากต้นทาง เช่น เหตุที่ส่งไม่ผ่าน */
  message: Gen<string | null>;
  /** ชื่อตัวเลขสำคัญที่แสดงบนไทล์ เช่น ยอดขายวันนี้ */
  metric_label: Gen<string | null>;
  /** ตัวเลขสำคัญ (ข้อความทศนิยม/ข้อความ) เช่น 12345.00 */
  metric_value: Gen<string | null>;
  /** รายงานล่าสุดเมื่อ (เวลาเซิร์ฟเวอร์ Buddy) */
  reported_at: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การเรียกใช้ AI อ่านบิล (T7.7) — จำนวนโทเคนและค่าใช้จ่าย ใช้คุมเพดานรายเดือน */
export interface SysAiUsageTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ผู้เรียกใช้ */
  user_id: Gen<string | null>;
  /** งานที่ใช้ BILL=อ่านบิล */
  purpose: Gen<string>;
  /** รุ่นโมเดลที่ตอบจริง */
  model: Gen<string | null>;
  /** โทเคนขาเข้า (ไม่รวมแคช) */
  input_tokens: Gen<number>;
  /** โทเคนขาออก */
  output_tokens: Gen<number>;
  /** โทเคนที่อ่านจากแคช */
  cache_read_tokens: Gen<number>;
  /** โทเคนที่เขียนแคช */
  cache_write_tokens: Gen<number>;
  /** ค่าใช้จ่ายโดยประมาณ (ดอลลาร์สหรัฐ) ตามราคาต่อโทเคน */
  cost_usd: Gen<string>;
  /** หน่วย AI ที่นับครั้งนี้ (HANDOFF 340 · aiUnits ใน packages/core/src/ai-units.ts: งาน × รุ่น · ไม่สำเร็จ/ถามวิธีใช้งาน = 0) — คิดตอนบันทึก กติกาเปลี่ยนภายหลังไม่ย้อนแก้ของเดิม */
  units: Gen<string>;
  /** OK / ERROR / REFUSED */
  status: string;
  /** ชื่อแฟ้มที่อ่าน */
  file_name: Gen<string | null>;
  /** ขนาดแฟ้ม (ไบต์) */
  file_size: Gen<number | null>;
  /** ข้อความผิดพลาด */
  message: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ชุดเติมหน่วย AI ของลูกค้าผู้ใช้บริการ (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่แนะนำ แบบ ก.") — ผู้ให้บริการเติมให้หลังลูกค้าชำระ · ใช้หลังโควตาของเดือนหมด เรียงตามวันหมดอายุ · คงเหลือคำนวณสดจากการใช้รายเดือน (ไม่เก็บยอด) · ยกเลิก = สถานะ C ไม่ลบ · อยู่เฉพาะเซิร์ฟเวอร์ */
export interface SysAiTopupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** ลูกค้าผู้ใช้บริการ */
  tenant_id: string;
  /** ชุดเติม (AI_TOPUP_PACKS เช่น U300 U1500 · OTHER = กำหนดเอง) */
  pack_code: string;
  /** จำนวนหน่วย AI ที่เติม */
  units: number;
  /** ราคาที่เรียกเก็บ (บาท ไม่รวม VAT · 0 = แถมให้) */
  price: Gen<string>;
  /** ใช้ได้ตั้งแต่ (เดือนที่เติม) */
  valid_from: string;
  /** ใช้ได้ถึงวันที่ (ค่าเริ่มต้น 12 เดือนนับจากวันเติม) */
  valid_to: string;
  /** A=ใช้ได้ C=ยกเลิก (เติมผิด/คืนเงิน — ไม่ลบ) */
  status: Gen<string>;
  /** เลขที่ใบเสร็จ/ใบแจ้งหนี้ที่ลูกค้าชำระ */
  ref_no: Gen<string | null>;
  /** หมายเหตุ / เหตุที่ยกเลิก */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ปีบัญชี */
export interface GlFiscalYearTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสปี เช่น 2569 */
  code: string;
  /** วันเริ่มปีบัญชี */
  start_date: string;
  /** วันสิ้นปีบัญชี */
  end_date: string;
  /** O=เปิด C=ปิดบัญชีแล้ว */
  status: Gen<string>;
  /** วันที่ประมวลผลสิ้นปี */
  closed_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** งวดบัญชี (เดือน) และสถานะปิดงวด */
export interface GlPeriodTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ปีบัญชี */
  fiscal_year_id: string;
  /** งวดที่ 1–12 (13 = งวดปรับปรุงปิดบัญชี) */
  period_no: number;
  /** วันเริ่มงวด */
  start_date: string;
  /** วันสิ้นงวด */
  end_date: string;
  /** ล็อกงวด ห้ามบันทึก/แก้ไข (ปลดล็อกได้ · งวดที่ปิดงวดแล้วล็อกเสมอ) */
  is_locked: Gen<boolean>;
  /** ผู้ล็อกงวด */
  locked_by: Gen<string | null>;
  /** เวลาที่ล็อกงวด */
  locked_at: Gen<string | null>;
  /** ปิดงวด (ประมวลผล) แล้ว — เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล (เจ้าของ 02/12/2569 HANDOFF 232) */
  is_closed: Gen<boolean>;
  /** ผู้ปิดงวด (ประมวลผล) */
  closed_by: Gen<string | null>;
  /** เวลาที่ปิดงวด (ประมวลผล) */
  closed_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผังบัญชี */
export interface GlAccountTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เลขที่บัญชี (ตาม mask เช่น 9999-99) */
  account_no: string;
  /** ชื่อบัญชีภาษาไทย */
  name_th: string;
  /** ชื่อบัญชีภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** บัญชีคุม */
  parent_id: Gen<string | null>;
  /** ระดับบัญชี 1–9 */
  level: Gen<number>;
  /** หมวด 1=สินทรัพย์ 2=หนี้สิน 3=ทุน 4=รายได้ 5=ค่าใช้จ่าย */
  account_group: string;
  /** บัญชีคุม (ห้ามลงรายการโดยตรง) */
  is_control: Gen<boolean>;
  /** ยอดปกติ D=เดบิต C=เครดิต */
  normal_side: string;
  /** ต้องระบุแผนกเมื่อลงบัญชี */
  use_department: Gen<boolean>;
  /** ต้องระบุโครงการ/Job */
  use_project: Gen<boolean>;
  /** บัญชีสำหรับรวมงบ */
  consol_account: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สมุดรายวัน (00 ทั่วไป 01 จ่าย 02 รับ 03 ขาย 04 ซื้อ …) */
export interface GlJournalBookTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสสมุด เช่น 00 */
  code: string;
  /** prefix เลขที่ใบสำคัญ เช่น JV PV RV SV UV */
  prefix: string;
  /** ชื่อสมุด */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** แม่แบบรายการบัญชีเริ่มต้น */
  template_id: Gen<string | null>;
  /** ระดับอนุมัติ */
  approve_level: Gen<number>;
  /** วิธีการพิมพ์หรือรับรอง 1=พิมพ์ก่อนรับรอง 2=รับรองก่อนพิมพ์ */
  approve_method: Gen<string | null>;
  /** พิมพ์ใบสำคัญซ้ำ ต้องขออนุมัติระดับ */
  reprint_level: Gen<number | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีมาตรฐานสำหรับลงบัญชีอัตโนมัติ (34 บทบาท) — ชั้นที่ 3 ของการหาบัญชี */
export interface GlDefaultAccountTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บทบาทบัญชี เช่น CASH AR INVENTORY OUTPUT_VAT (ดู seed) */
  role: string;
  /** บัญชี */
  account_id: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แนวทางลงบัญชีที่ผู้ใช้สอน (เจ้าของ 12/12/2569 "ให้ผู้ใช้สอนการลงบัญชีตัวอย่างไว้ให้ … ระบบจะได้เรียนรู้ของแต่ละบริษัท") — AI อ่านบิล: ผู้ขาย/คำในรายการ → เลขที่บัญชี ใช้ก่อนประวัติการลงบัญชีและ AI · แยกตามบริษัท */
export interface GlAccountRuleTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** T=เลขผู้เสียภาษีผู้ขาย N=ชื่อผู้ขายมีคำนี้ K=รายการในบิลมีคำนี้ */
  match_type: string;
  /** เลขผู้เสียภาษี 13 หลัก หรือคำที่ค้นหา (ไม่สนตัวพิมพ์เล็ก/ใหญ่) */
  match_text: string;
  /** บัญชีที่ลง (เดบิต) */
  account_id: string;
  /** หมายเหตุ เช่น ชื่อผู้ขายตอนสอน */
  note: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** หมวดของกล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปบิลจากมือถือ … สะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชีโดย AI") — โฟลเดอร์ที่ผู้ถ่ายเลือก · สมุด/บัญชีที่จ่ายตั้งต้นเมื่อให้ AI ลงบัญชี */
export interface GlBillCategoryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสหมวด */
  code: string;
  /** ชื่อหมวด เช่น ค่าน้ำมัน ค่ารับรอง */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ไอคอน (อีโมจิ) บนปุ่มหมวดในมือถือ */
  icon: Gen<string | null>;
  /** สมุดรายวันที่ลง (ตั้งต้นเมื่อให้ AI อ่าน) */
  journal_book_id: Gen<string | null>;
  /** บัญชีที่จ่าย (เครดิต) ตั้งต้น เช่น เงินสดย่อย */
  credit_account_id: Gen<string | null>;
  /** ลำดับแสดง */
  sort: Gen<number>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กล่องบิล: รูป/PDF บิลที่ผู้ใช้ถ่ายจากมือถือรอลงบัญชี (เจ้าของ 13/12/2569) — ทุกคนที่เข้าระบบส่งได้ เห็นเฉพาะของตัวเอง · ฝ่ายบัญชีเห็นทั้งหมดตามเดือน×หมวด แล้วให้ AI อ่านลงสมุดรายวัน · ลงแล้วไฟล์ย้ายไปเป็นไฟล์แนบของใบสำคัญ (attachment_id) */
export interface GlBillInboxTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** หมวด (โฟลเดอร์) */
  category_id: Gen<string | null>;
  /** เดือนของบิล (วันที่ 1 ของเดือน) */
  bill_month: string;
  /** ยอดเงินที่ผู้ถ่ายใส่ (ไม่บังคับ) */
  amount: Gen<string | null>;
  /** หมายเหตุของผู้ถ่าย */
  note: Gen<string | null>;
  /** ชื่อไฟล์ */
  name: string;
  /** ชนิดไฟล์ image/jpeg image/png image/webp application/pdf */
  mime: string;
  /** ขนาดไฟล์ก่อนย่อ (ไบต์) */
  original_bytes: number;
  /** ขนาดที่เก็บ (ไบต์) */
  bytes: number;
  /** gzip = เก็บแบบบีบอัด · ว่าง = เก็บตามเดิม */
  encoding: Gen<string | null>;
  /** ไฟล์ (base64) — ว่างเมื่ออยู่ในที่เก็บไฟล์ หรือย้ายไปเป็นไฟล์แนบแล้ว */
  data: Gen<string>;
  /** ที่อยู่ไฟล์ใน R2 <company_id>/attachment/<uuid>.<ext> — ว่าง = อยู่ในช่อง data หรือย้ายไปไฟล์แนบแล้ว */
  storage_key: Gen<string | null>;
  /** W=รอลงบัญชี P=ลงบัญชีแล้ว X=ไม่ใช้ */
  status: Gen<string>;
  /** ใบสำคัญที่ลงบัญชีบิลนี้ */
  journal_id: Gen<string | null>;
  /** ไฟล์แนบของใบสำคัญ (ไฟล์ย้ายไปแล้ว) */
  attachment_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประเภทรายการ → สมุดรายวันที่ใช้ลงบัญชี */
export interface GlJournalRouteTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ประเภทรายการ เช่น CREDIT_SALE AR_RECEIPT PASS_CHEQUE_RCV */
  txn_kind: string;
  /** สมุดรายวัน */
  journal_book_id: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กฎการลงบัญชีอัตโนมัติ: เอกสารแต่ละชนิดลง Dr/Cr บทบาทใด ด้วยยอดใด */
export interface GlPostingRuleTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** หมวดเอกสาร (doc_header.doc_class) เช่น IV RE RR CN */
  doc_class: string;
  /** ลำดับบรรทัด */
  seq: number;
  /** เงื่อนไข เช่น PERPETUAL_ONLY, VAT_ACCRUAL, VAT_CASH, HAS_DEPOSIT */
  condition: Gen<string | null>;
  /** D หรือ C */
  side: string;
  /** บทบาทบัญชีที่ต้องหา เช่น AR SALES OUTPUT_VAT */
  account_role: string;
  /** ยอดที่ใช้ เช่น H.net_amount H.vat_amount L.cost_amount P.amount */
  amount_source: string;
  /** H=ต่อเอกสาร L=ต่อบรรทัดรายการ P=ต่อบรรทัดวิธีชำระ S=ต่อรายการตัดหนี้ */
  per: Gen<string>;
  /** คำอธิบาย */
  description: Gen<string | null>;
  /** คู่มือไม่ได้ระบุ ผู้ออกแบบอนุมาน — ต้องให้ผู้สอบบัญชียืนยัน */
  is_assumed: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แม่แบบรายการบัญชี */
export interface GlTemplateTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสแม่แบบ */
  code: string;
  /** คำอธิบาย */
  name: string;
  /** คำอธิบายภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดของแม่แบบ */
export interface GlTemplateLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** แม่แบบ */
  template_id: string;
  /** ลำดับ */
  line_no: number;
  /** บัญชี */
  account_id: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** คำอธิบาย */
  description: Gen<string | null>;
  /** D/C */
  side: string;
  /** จำนวนเงิน (ว่าง = ให้ป้อน) */
  amount: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ชนิดตารางอ้างอิง (TABTYP) */
export interface MdLookupTypeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** รหัสชนิด เช่น 22 หมวดสินค้า 40 เขตการขาย */
  code: string;
  /** ชื่อชนิด */
  name_th: string;
  /** มีช่องอัตรา/ตัวเลข */
  has_rate: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ตารางอ้างอิงทั่วไป (หมวดสินค้า เขตการขาย ขนส่งโดย เหตุผลยกเลิก ประเภทลูกค้า ฯลฯ) */
export interface MdLookupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ชนิด (md_lookup_type.code) */
  type_code: string;
  /** รหัส */
  code: string;
  /** ชื่อย่อไทย */
  short_th: Gen<string | null>;
  /** ชื่อย่ออังกฤษ */
  short_en: Gen<string | null>;
  /** ชื่อเต็มไทย */
  name_th: string;
  /** ชื่อเต็มอังกฤษ */
  name_en: Gen<string | null>;
  /** อัตรา/ตัวเลขประกอบ */
  rate: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** หน่วยนับ */
export interface MdUnitTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสหน่วย เช่น PC MT */
  code: string;
  /** ชื่อหน่วย */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ชื่อย่อไทย */
  short_th: Gen<string | null>;
  /** ชื่อย่ออังกฤษ */
  short_en: Gen<string | null>;
  /** อัตรา: ตัวคูณให้เป็นหน่วยย่อย เช่น โหล = 12 (คู่มือหน้า 87) */
  rate: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** คลังสินค้า */
export interface MdWarehouseTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสคลัง เช่น HO SW */
  code: string;
  /** ชื่อคลัง */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ชื่อย่อไทย */
  short_th: Gen<string | null>;
  /** ชื่อย่ออังกฤษ */
  short_en: Gen<string | null>;
  /** สาขาที่คลังสังกัด */
  branch_id: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แผนก / ศูนย์ต้นทุน */
export interface MdDepartmentTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสแผนก */
  code: string;
  /** ชื่อเต็มไทย */
  name_th: string;
  /** ชื่อเต็มอังกฤษ */
  name_en: Gen<string | null>;
  /** ชื่อย่อไทย (คู่มือบทที่ 6 หน้า 90) */
  short_name_th: Gen<string | null>;
  /** ชื่อย่ออังกฤษ */
  short_name_en: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ธนาคาร */
export interface MdBankTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสธนาคาร */
  code: string;
  /** ชื่อธนาคาร */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ชื่อย่อไทย */
  short_th: Gen<string | null>;
  /** ชื่อย่ออังกฤษ */
  short_en: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** โครงการ / Job */
export interface MdProjectTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสโครงการ */
  code: string;
  /** ชื่อโครงการ */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ลูกค้า */
  customer_id: Gen<string | null>;
  /** วันเริ่ม */
  start_date: Gen<string | null>;
  /** วันสิ้นสุด */
  end_date: Gen<string | null>;
  /** สถานะ A=กำลังทำ I=ปิดแล้ว (ปิดแล้วใช้ในเอกสารใหม่ไม่ได้ — เจ้าของ 17/11/2569) */
  status: Gen<string>;
  /** เลขที่สัญญา/PO ของลูกค้า */
  ref_no: Gen<string | null>;
  /** ผู้รับผิดชอบ */
  manager: Gen<string | null>;
  /** มูลค่าสัญญา (รายได้ที่คาด) */
  contract_amount: Gen<string | null>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** งบประมาณโครงการ — รายบัญชี (เจ้าของ 17/11/2569) หรือแยกขั้นตอน/รหัสต้นทุนแบบ Express */
export interface MdProjectBudgetTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** โครงการ */
  project_id: string;
  /** บัญชีที่ตั้งงบ (งบรายบัญชี) */
  account_id: Gen<string | null>;
  /** ขั้นตอน */
  phase: Gen<string | null>;
  /** รหัสต้นทุน */
  cost_code: Gen<string | null>;
  /** ประมาณการค่าใช้จ่าย */
  est_expense: Gen<string | null>;
  /** ประมาณการรายได้ */
  est_revenue: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กลุ่มบัญชีสินค้า — ชั้นที่ 2 ของการหาบัญชีสำหรับสินค้า */
export interface MdItemAccountGroupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสกลุ่ม */
  code: string;
  /** ชื่อกลุ่ม */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** F=FIFO A=ถัวเฉลี่ย (ว่าง=ตามค่าบริษัท) */
  cost_method: Gen<string | null>;
  /** กลุ่มเฉพาะของสินค้าบริการ/รายได้อื่น/ค่าใช้จ่ายอื่น 1 รายการ (Express METHOD='-') — ไม่แสดงในรายการกลุ่มบัญชี แก้ที่หน้าจอสินค้า */
  item_specific: Gen<boolean>;
  /** บัญชีสินค้า (ค่าใช้จ่าย สำหรับรหัสค่าใช้จ่ายอื่น) */
  inventory_account_id: Gen<string | null>;
  /** บัญชีต้นทุนขาย */
  cogs_account_id: Gen<string | null>;
  /** บัญชีขาย */
  sales_account_id: Gen<string | null>;
  /** บัญชีรับคืน */
  sales_return_account_id: Gen<string | null>;
  /** บัญชีซื้อ (Periodic) */
  purchase_account_id: Gen<string | null>;
  /** บัญชีส่งคืน (Periodic) */
  purchase_return_account_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สินค้า / บริการ / รหัสค่าใช้จ่ายอื่น / รหัสรายได้อื่น */
export interface MdItemTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสสินค้า */
  code: string;
  /** 0=สินค้า 1=สินค้าชุดธรรมดา 2=สินค้าชุดพิเศษ 3=สินค้าบริการ 4=รายได้อื่น 5=ค่าใช้จ่ายอื่น */
  item_type: Gen<string>;
  /** บาร์โค้ด */
  barcode: Gen<string | null>;
  /** ชื่อสินค้า */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ระดับสินค้า (วัตถุดิบ/ประกอบ/สำเร็จรูป) lookup 23 */
  item_level: Gen<string | null>;
  /** หมวดสินค้า lookup 22 */
  category_code: Gen<string | null>;
  /** กลุ่มบัญชีสินค้า */
  account_group_id: Gen<string | null>;
  /** หน่วยนับหลัก (หน่วยเล็ก) */
  base_unit_id: Gen<string | null>;
  /** หน่วยนับสต๊อก/ตรวจนับ */
  count_unit_id: Gen<string | null>;
  /** ตัวคูณหน่วยตรวจนับ */
  count_factor: Gen<string | null>;
  /** หน่วยซื้อ */
  purchase_unit_id: Gen<string | null>;
  /** ตัวคูณหน่วยซื้อ */
  purchase_factor: Gen<string>;
  /** หน่วยขาย */
  sales_unit_id: Gen<string | null>;
  /** ตัวคูณหน่วยขาย */
  sales_factor: Gen<string>;
  /** ราคาทุนมาตรฐาน */
  std_cost: Gen<string | null>;
  /** ราคาขาย 1 */
  price_1: Gen<string | null>;
  /** ราคาขาย 2 */
  price_2: Gen<string | null>;
  /** ราคาขาย 3 */
  price_3: Gen<string | null>;
  /** ราคาขาย 4 */
  price_4: Gen<string | null>;
  /** ราคาขาย 5 */
  price_5: Gen<string | null>;
  /** ประเภท VAT ของสินค้า (0=ยกเว้น 1=มี VAT 2=อัตรา 0% ว่าง=มี VAT) */
  vat_code: Gen<string | null>;
  /** Y/N/A=ตามค่าบริษัท */
  allow_negative: Gen<string | null>;
  /** ผู้จำหน่ายหลัก */
  default_supplier_id: Gen<string | null>;
  /** สินค้าทดแทน */
  substitute_item_id: Gen<string | null>;
  /** บรรจุ/หีบห่อ */
  packing: Gen<string | null>;
  /** ช่องกำหนดเอง 1 (ISINFO.ST_STR1) */
  udf_1: Gen<string | null>;
  /** ช่องกำหนดเอง 2 */
  udf_2: Gen<string | null>;
  /** ช่องกำหนดเอง 3 */
  udf_3: Gen<string | null>;
  /** ช่องกำหนดเอง 4 */
  udf_4: Gen<string | null>;
  /** วันที่กำหนดเอง (เช่น วันหมดอายุ) */
  udf_date_1: Gen<string | null>;
  /** วันที่กำหนดเอง 2 */
  udf_date_2: Gen<string | null>;
  /** ตัวเลขกำหนดเอง */
  udf_num_1: Gen<string | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** วันที่เลิกใช้ */
  inactive_date: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ส่วนประกอบสินค้าชุด */
export interface MdItemBomTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้าชุด */
  parent_item_id: string;
  /** ลำดับ */
  line_no: number;
  /** สินค้าประกอบ */
  component_item_id: string;
  /** จำนวนต่อชุด */
  qty: string;
  /** ราคาทุน */
  std_cost: Gen<string | null>;
  /** ราคาขาย */
  sell_price: Gen<string | null>;
  /** คลังที่ตัดส่วนประกอบ */
  warehouse_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ตารางราคาตามปริมาณ/ช่วงเวลา */
export interface MdItemPriceBreakTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** หน่วย */
  unit_id: Gen<string | null>;
  /** ตัวคูณ */
  factor: Gen<string | null>;
  /** ปริมาณขั้นต่ำ */
  min_qty: string;
  /** ราคาเป็น % ส่วนลด */
  is_percent: Gen<boolean>;
  /** ราคา 1 */
  price_1: Gen<string | null>;
  /** ราคา 2 */
  price_2: Gen<string | null>;
  /** ราคา 3 */
  price_3: Gen<string | null>;
  /** ราคา 4 */
  price_4: Gen<string | null>;
  /** ราคา 5 */
  price_5: Gen<string | null>;
  /** วันเริ่ม */
  start_date: Gen<string | null>;
  /** วันสิ้นสุด */
  end_date: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** จุดสั่งซื้อแยกคลัง/ช่วงเวลา */
export interface MdItemReorderTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** คลัง */
  warehouse_id: string;
  /** เดือน/วันที่เริ่ม (MMDD) */
  start_mmdd: string;
  /** จุดสั่งซื้อ */
  min_qty: Gen<string | null>;
  /** จำนวนสูงสุด */
  max_qty: Gen<string | null>;
  /** ซื้อครั้งละ */
  order_qty: Gen<string | null>;
  /** ยอดขายโครงการ */
  projected_sales: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รูปภาพสินค้า (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB ต่อรูป สูงสุด 8 รูปต่อรหัส · รูปหลักแสดงในรายการและหน้าค้นหา */
export interface MdItemImageTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** ลำดับรูป */
  line_no: number;
  /** รูปหลัก (แสดงในรายการสินค้าและหน้าค้นหา) */
  is_main: Gen<boolean>;
  /** ชื่อแฟ้มรูปเดิม */
  name: Gen<string | null>;
  /** image/png หรือ image/jpeg */
  mime: string;
  /** รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key) */
  data: string;
  /** รูปย่อสำหรับรายการ (JPEG ด้านยาวไม่เกิน 160 px, base64) — อยู่ในฐานข้อมูลเสมอ */
  thumb: string;
  /** ขนาดแฟ้มรูป (ไบต์) */
  bytes: number;
  /** ที่อยู่รูปเต็มในที่เก็บไฟล์ R2 <company_id>/item-image/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data */
  storage_key: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ลูกค้า */
export interface MdCustomerTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสลูกค้า */
  code: string;
  /** ประเภทลูกค้า lookup 45 */
  customer_type: Gen<string | null>;
  /** คำนำหน้า */
  title: Gen<string | null>;
  /** ชื่อลูกค้า */
  name: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ภาษาเอกสารที่พิมพ์ให้ลูกค้ารายนี้ th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — เจ้าของ 29/11/2569 HANDOFF 210) */
  doc_lang: Gen<string | null>;
  /** ที่อยู่ 1 */
  address_1: Gen<string | null>;
  /** ที่อยู่ 2 */
  address_2: Gen<string | null>;
  /** ที่อยู่ 3 */
  address_3: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** เบอร์โทรแบบตัวเลขล้วน (ใหม่ — docs/23 C1) เบอร์แรกของช่องโทรศัพท์ +66→0 · ทริกเกอร์ md_customer_phone_key() คำนวณเองทุกครั้งที่บันทึก ห้ามเขียนเอง · ใช้ค้นลูกค้าด้วยเบอร์ ไม่บังคับไม่ซ้ำ (ข้อมูลเดิมเบอร์ซ้ำได้) */
  phone_key: Gen<string | null>;
  /** อีเมล (ใหม่) */
  email: Gen<string | null>;
  /** ผู้ติดต่อ */
  contact: Gen<string | null>;
  /** เลขผู้เสียภาษี */
  tax_id: Gen<string | null>;
  /** เลขที่สาขาของลูกค้า (00000 = สนญ.) */
  tax_branch_no: Gen<string | null>;
  /** พนักงานขาย */
  salesperson_id: Gen<string | null>;
  /** เขตการขาย lookup 40 */
  sales_area_code: Gen<string | null>;
  /** ขนส่งโดย lookup 41 */
  ship_via_code: Gen<string | null>;
  /** เครดิต (วัน) */
  credit_days: Gen<number | null>;
  /** เงื่อนไขการชำระ */
  payment_terms: Gen<string | null>;
  /** ตารางราคาที่ใช้ 0–5 */
  price_level: Gen<string | null>;
  /** ส่วนลด (เช่น 5%+2) */
  discount_text: Gen<string | null>;
  /** ประเภทราคาเริ่มต้นในเอกสารขาย 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT (ใหม่ — คู่กับผู้จำหน่าย) ว่าง = ตามประเภทเอกสาร */
  price_type: Gen<string | null>;
  /** วงเงินอนุมัติ */
  credit_limit: Gen<string | null>;
  /** บัญชีลูกหนี้ (ชั้นที่ 2) */
  ar_account_id: Gen<string | null>;
  /** ผู้ชำระเงินแทน */
  payer_id: Gen<string | null>;
  /** แบบภาษีหัก ณ ที่จ่ายที่ลูกค้าหักเรา */
  wht_form: Gen<string | null>;
  /** อัตราภาษีหัก ณ ที่จ่าย */
  wht_rate: Gen<string | null>;
  /** หมวดภาษีหัก ณ ที่จ่าย (ตาราง 55) [สันนิษฐาน] */
  wht_category: Gen<string | null>;
  /** เงื่อนไขการหักภาษี 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว */
  wht_condition: Gen<string | null>;
  /** รหัสสถานที่ส่งของประจำ */
  default_ship_to: Gen<string | null>;
  /** ติดตามการขาย [สันนิษฐาน] */
  track_sales: Gen<string | null>;
  /** ระงับการขาย (ใหม่ — คู่กับระงับจ่ายของผู้จำหน่าย) */
  on_hold: Gen<boolean>;
  /** เหตุผลที่ระงับการขาย */
  on_hold_reason: Gen<string | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** วันที่เลิกใช้ */
  inactive_date: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สถานที่ส่งของของลูกค้า */
export interface MdCustomerShipToTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ลูกค้า */
  customer_id: Gen<string | null>;
  /** รหัสสถานที่ส่ง */
  code: string;
  /** ที่อยู่ 1 */
  address_1: Gen<string | null>;
  /** ที่อยู่ 2 */
  address_2: Gen<string | null>;
  /** ที่อยู่ 3 */
  address_3: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** ผู้ติดต่อ */
  contact: Gen<string | null>;
  /** สาขาของลูกค้าที่สถานที่นี้สังกัด (ใหม่ — เจ้าของ 18/11/2569 · ว่าง = ใช้ได้ทุกสาขา) */
  branch_no: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สาขาของลูกค้า — Bill to ออกใบกำกับในนามสาขา (ใหม่ — เจ้าของ 18/11/2569: สำนักงานสั่งสินค้าให้สาขา ออกบิลถึงสาขานั้นโดยตรง) */
export interface MdCustomerBranchTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ลูกค้า (บริษัทเดียวกัน — ลูกหนี้ยังอยู่ที่รหัสลูกค้านี้) */
  customer_id: string;
  /** เลขที่สาขาตามกรมสรรพากร 5 หลัก (สำนักงานใหญ่ 00000 = ที่อยู่ในแฟ้มลูกค้า) */
  branch_no: string;
  /** ชื่อสาขา เช่น สาขาเชียงใหม่ */
  name: string;
  /** ที่อยู่ 1 */
  address_1: Gen<string | null>;
  /** ที่อยู่ 2 */
  address_2: Gen<string | null>;
  /** ที่อยู่ 3 */
  address_3: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** ผู้ติดต่อ */
  contact: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผู้จำหน่าย / เจ้าหนี้ */
export interface MdSupplierTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสผู้จำหน่าย */
  code: string;
  /** ประเภท lookup 46 */
  supplier_type: Gen<string | null>;
  /** คำนำหน้า */
  title: Gen<string | null>;
  /** ชื่อผู้จำหน่าย */
  name: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ภาษาเอกสารที่พิมพ์ให้ผู้จำหน่ายรายนี้ (ใบสั่งซื้อ ใบสำคัญจ่าย ฯลฯ) th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — HANDOFF 210) */
  doc_lang: Gen<string | null>;
  /** ที่อยู่ 1 */
  address_1: Gen<string | null>;
  /** ที่อยู่ 2 */
  address_2: Gen<string | null>;
  /** ที่อยู่ 3 */
  address_3: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** อีเมล (ใหม่ — คู่กับลูกค้า) */
  email: Gen<string | null>;
  /** ผู้ติดต่อ */
  contact: Gen<string | null>;
  /** เลขผู้เสียภาษี */
  tax_id: Gen<string | null>;
  /** เลขที่สาขา */
  tax_branch_no: Gen<string | null>;
  /** ประเภทราคา 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT */
  price_type: Gen<string | null>;
  /** อัตรา VAT */
  vat_rate: Gen<string | null>;
  /** ขนส่งโดย */
  ship_via_code: Gen<string | null>;
  /** เครดิต (วัน) */
  credit_days: Gen<number | null>;
  /** เงื่อนไขการชำระ */
  payment_terms: Gen<string | null>;
  /** ส่วนลด */
  discount_text: Gen<string | null>;
  /** วงเงิน */
  credit_limit: Gen<string | null>;
  /** บัญชีเจ้าหนี้ (ชั้นที่ 2) */
  ap_account_id: Gen<string | null>;
  /** แบบ ภ.ง.ด. S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 */
  wht_form: Gen<string | null>;
  /** ประเภทเงินได้ที่จ่าย */
  wht_income_desc: Gen<string | null>;
  /** อัตราภาษีหัก ณ ที่จ่าย */
  wht_rate: Gen<string | null>;
  /** เงื่อนไข 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว */
  wht_condition: Gen<string | null>;
  /** ระงับการจ่าย */
  on_hold: Gen<boolean>;
  /** เหตุผลที่ระงับจ่าย */
  on_hold_reason: Gen<string | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** วันที่เลิกใช้ */
  inactive_date: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สาขาของผู้จำหน่าย — บิลที่ออกจากสาขา (ใหม่ — เจ้าของ 19/11/2569: เลขผู้เสียภาษีเดียวกันคนละสาขา ให้เพิ่มสาขาในเจ้าหนี้รายนั้น ไม่สร้างเจ้าหนี้ซ้ำ) */
export interface MdSupplierBranchTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ผู้จำหน่าย (บริษัทเดียวกัน — เจ้าหนี้ยังอยู่ที่รหัสผู้จำหน่ายนี้) */
  supplier_id: string;
  /** เลขที่สาขาตามกรมสรรพากร 5 หลัก (สาขาตามแฟ้มผู้จำหน่าย = ที่อยู่ในแฟ้มผู้จำหน่าย) */
  branch_no: string;
  /** ชื่อสาขา เช่น สาขาเชียงใหม่ */
  name: string;
  /** ที่อยู่ 1 */
  address_1: Gen<string | null>;
  /** ที่อยู่ 2 */
  address_2: Gen<string | null>;
  /** ที่อยู่ 3 */
  address_3: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** ผู้ติดต่อ */
  contact: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผู้ติดต่อของลูกค้า/ผู้จำหน่าย (ข้อเสนอ: หลายคน — Express มีช่องเดียว) */
export interface MdPartyContactTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** C=ลูกค้า S=ผู้จำหน่าย */
  party_type: string;
  /** id ของลูกค้าหรือผู้จำหน่าย */
  party_id: string;
  /** ลำดับ */
  line_no: number;
  /** ชื่อผู้ติดต่อ */
  name: string;
  /** ตำแหน่ง/หน้าที่ เช่น จัดซื้อ บัญชี */
  position: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** อีเมล */
  email: Gen<string | null>;
  /** ผู้ติดต่อหลัก (แสดงในเอกสาร) */
  is_primary: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีธนาคารของผู้จำหน่าย (ข้อเสนอ: ใช้โอนจ่ายชำระหนี้) */
export interface MdSupplierBankTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ผู้จำหน่าย */
  supplier_id: string;
  /** ลำดับ */
  line_no: number;
  /** ธนาคาร (ตารางธนาคาร) */
  bank_code: string;
  /** สาขา */
  branch: Gen<string | null>;
  /** เลขที่บัญชี */
  account_no: string;
  /** ชื่อบัญชี */
  account_name: Gen<string | null>;
  /** บัญชีที่ใช้โอนเป็นประจำ */
  is_default: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** พนักงานขาย */
export interface MdSalespersonTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสพนักงานขาย */
  code: string;
  /** ชื่อ */
  name: string;
  /** ตำแหน่ง */
  position: Gen<string | null>;
  /** ประเภท lookup 47 */
  salesperson_type: Gen<string | null>;
  /** เขตการขาย */
  sales_area_code: Gen<string | null>;
  /** อัตราค่าคอมมิชชั่น % */
  commission_rate: Gen<string | null>;
  /** ที่อยู่ */
  address: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  zip_code: Gen<string | null>;
  /** ที่อยู่แยกช่อง: เลขที่ */
  addr_no: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่ที่ */
  addr_moo: Gen<string | null>;
  /** ที่อยู่แยกช่อง: หมู่บ้าน */
  addr_village: Gen<string | null>;
  /** ที่อยู่แยกช่อง: อาคาร */
  addr_building: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ห้องเลขที่ */
  addr_room: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ชั้นที่ */
  addr_floor: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ซอย */
  addr_soi: Gen<string | null>;
  /** ที่อยู่แยกช่อง: ถนน */
  addr_road: Gen<string | null>;
  /** ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th) */
  addr_geo_code: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** เลขผู้เสียภาษี */
  tax_id: Gen<string | null>;
  /** เลขประกันสังคม */
  social_security_no: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** ค่าคอมมิชชั่น (HANDOFF 230): E=พนักงานของบริษัท (จ่ายผ่านรอบเงินเดือน ภ.ง.ด.1) P=ตัวแทนภายนอก บุคคลธรรมดา (ใบสำคัญจ่าย หักภาษีแบบ ภ.ง.ด.1) C=ตัวแทนภายนอก นิติบุคคล (ใบสำคัญจ่าย หัก 3% ภ.ง.ด.53) */
  salesperson_kind: Gen<string>;
  /** พนักงานในทะเบียนเงินเดือน (ไม่บังคับ · พนักงาน 1 คนผูกพนักงานขายได้ 1 รหัส) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือน */
  employee_id: Gen<string | null>;
  /** ผู้จำหน่ายของตัวแทนภายนอก (จ่ายค่าคอมฯ ด้วยใบสำคัญจ่าย · ผู้จำหน่าย 1 รายผูกพนักงานขายได้ 1 รหัส) */
  supplier_id: Gen<string | null>;
  /** แบบค่าคอมมิชชั่น (ว่าง = อัตราค่าคอมฯ % ของยอดขายก่อน VAT เมื่อเก็บเงินได้แล้ว) */
  commission_scheme_id: Gen<string | null>;
  /** รหัสพนักงานใน WTS-HR (HANDOFF 254 · บริษัทที่ทำเงินเดือนที่ WTS-HR) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือนของ WTS-HR · รหัส 1 รหัสผูกพนักงานขายได้ 1 รหัส */
  hr_employee_code: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** เป้าการขายรายงวด */
export interface MdSalesTargetTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงานขาย */
  salesperson_id: string;
  /** งวด */
  period_id: string;
  /** เป้าการขาย */
  target_amount: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แบบค่าคอมมิชชั่น (HANDOFF 230 · เจ้าของ 01/12/2569) — ฐาน × อัตรา · ขั้นบันไดตามยอด/% ของเป้า · อัตราพิเศษตามสินค้า/หมวด/ลูกค้า */
export interface MdCommissionSchemeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสแบบ */
  code: string;
  /** ชื่อแบบ */
  name: string;
  /** คิดเมื่อ: C=เก็บเงินได้แล้ว (ตามสัดส่วนยอดรับชำระ) I=ออกบิล (ตามวันที่เอกสาร) */
  basis: Gen<string>;
  /** ฐาน: S=% ของยอดขายก่อน VAT G=% ของกำไรขั้นต้น Q=บาทต่อหน่วยสินค้า */
  measure: Gen<string>;
  /** อัตราพื้นฐาน (% หรือ บาท/หน่วย) — ใช้เมื่อยังไม่ถึงขั้นแรก/ไม่มีขั้นบันได */
  rate: Gen<string>;
  /** ขั้นบันได: N=ไม่มี W=ทั้งยอดได้อัตราของขั้นที่ถึง M=คิดเฉพาะส่วนที่เกินแต่ละขั้น */
  tier_mode: Gen<string>;
  /** ขั้นบันไดวัดจาก: A=จำนวนเงินของฐานรวมในงวด T=% ของเป้าการขายของงวด */
  tier_unit: Gen<string>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ขั้นบันไดของแบบค่าคอมมิชชั่น */
export interface MdCommissionTierTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** แบบค่าคอมมิชชั่น */
  scheme_id: string;
  /** ลำดับ */
  line_no: number;
  /** ตั้งแต่ (จำนวนเงิน หรือ % ของเป้า) */
  from_value: string;
  /** อัตรา % ของขั้นนี้ */
  rate: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** อัตราพิเศษของแบบค่าคอมมิชชั่น — ลูกค้า+สินค้า > สินค้า > หมวดสินค้า > ลูกค้า > ขั้นบันได/อัตราพื้นฐาน */
export interface MdCommissionRateTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** แบบค่าคอมมิชชั่น */
  scheme_id: string;
  /** ลำดับ */
  line_no: number;
  /** ลูกค้า (ว่าง = ทุกลูกค้า) */
  customer_id: Gen<string | null>;
  /** สินค้า (ว่าง = ทุกสินค้า) */
  item_id: Gen<string | null>;
  /** หมวดสินค้า lookup 22 (เมื่อไม่ระบุสินค้า) */
  item_category_code: Gen<string | null>;
  /** อัตรา (% หรือ บาท/หน่วย ตามฐานของแบบ) */
  rate: string;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีเงินฝากของกิจการ */
export interface MdBankAccountTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสบัญชีเงินฝาก เช่น C1 S1 */
  code: string;
  /** ธนาคาร */
  bank_id: Gen<string | null>;
  /** ชื่อบัญชี/ธนาคาร */
  name: string;
  /** สาขาธนาคาร */
  branch: Gen<string | null>;
  /** ชื่อย่อ */
  short_name: Gen<string | null>;
  /** เลขที่บัญชีธนาคาร */
  account_number: Gen<string | null>;
  /** C=กระแสรายวัน S=ออมทรัพย์ F=ฝากประจำ/ต่างประเทศ */
  account_kind: Gen<string | null>;
  /** บัญชีแยกประเภท */
  gl_account_id: Gen<string | null>;
  /** สกุลเงิน */
  currency: Gen<string>;
  /** ยอดยกมา */
  opening_balance: Gen<string | null>;
  /** วันที่ยอดยกมา */
  opening_date: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประเภทเอกสารและพฤติกรรม (prefix สมุดรายวัน อนุมัติ บัญชี) */
export interface MdDocTypeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** prefix เอกสาร เช่น IV TI RR PS */
  code: string;
  /** หมวดเอกสาร (กำหนดตรรกะ) = ISRUN.DOCTYP เช่น IV=ขายเชื่อ CN=ลดหนี้/รับคืน RR=ซื้อเชื่อ DN=ลดหนี้/ส่งคืน OU=เบิกใช้ JU=ปรับปรุง/ตรวจนับ */
  doc_class: string;
  /** ระบบ AR AP SO PO IC BK GL PC */
  module: string;
  /** ชื่อเอกสาร */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** ชื่อย่อ */
  short_name: Gen<string | null>;
  /** เลขที่ถัดไป (ส่วนตัวเลข 7 หลักต่อท้าย prefix ไม่เริ่มใหม่ทุกปี — คู่มือบทที่ 9) */
  next_no: Gen<number>;
  /** รูปแบบเลขที่ต่อท้ายตัวนำหน้า: YYYY/YY ปี ค.ศ. BBBB/BB ปี พ.ศ. MM เดือน DD วัน xxx เลขลำดับ (เริ่มใหม่เมื่อส่วนวันที่เปลี่ยน) · ว่าง = ตัวนำหน้า+เลข 7 หลักต่อเนื่อง (เจ้าของ 08/12/2569) */
  no_format: Gen<string | null>;
  /** สมุดรายวันที่ลงบัญชี */
  journal_book_id: Gen<string | null>;
  /** สูตรคำอธิบายรายการบัญชี เช่น "ขายเชื่อให้ {party.name}" */
  journal_desc_template: Gen<string | null>;
  /** แผนก default */
  department_id: Gen<string | null>;
  /** คลัง default */
  warehouse_id: Gen<string | null>;
  /** ประเภทราคา default 0/1/2 */
  price_type: Gen<string | null>;
  /** อัตรา VAT default */
  vat_rate: Gen<string | null>;
  /** เกณฑ์ภาษีบริการ 1=เกณฑ์สิทธิ 2=เกณฑ์เงินสด */
  vat_basis: Gen<string | null>;
  /** แยกประเภท VAT รายบรรทัด */
  vat_per_line: Gen<boolean>;
  /** วิธีอนุมัติ */
  approve_method: Gen<string | null>;
  /** ระดับอนุมัติ */
  approve_level: Gen<number | null>;
  /** ระดับที่พิมพ์ซ้ำได้ */
  reprint_level: Gen<number | null>;
  /** ระดับที่ยกเลิกได้ */
  cancel_level: Gen<number | null>;
  /** ระดับที่ลบได้ */
  delete_level: Gen<number | null>;
  /** ระดับอนุมัติเกินวงเงิน */
  over_limit_level: Gen<number | null>;
  /** พิมพ์อัตโนมัติหลังบันทึก */
  auto_print: Gen<boolean>;
  /** ฟอร์มที่ใช้พิมพ์ 1–9 */
  form_no: Gen<number | null>;
  /** ป้อนรายการด้วยบาร์โค้ด */
  use_barcode: Gen<boolean>;
  /** เป็นใบกำกับภาษี (ต้องเรียงเลขต่อเนื่องตามสาขา/เล่ม) */
  is_tax_invoice: Gen<boolean>;
  /** ผู้ให้บริการ (แพลตฟอร์ม) ที่หักค่าบริการก่อนโอน — ใบเสร็จประเภทนี้ (ข้อกำหนดเจ้าของ 31/10/2569) */
  charge_supplier_id: Gen<string | null>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีที่กำหนดไว้ที่ประเภทเอกสาร — ชั้นที่ 1 ของการหาบัญชี */
export interface MdDocTypeAccountTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ประเภทเอกสาร */
  doc_type_id: string;
  /** ช่องที่ 1–12 ตาม Express */
  slot: number;
  /** บทบาทบัญชีของช่องนี้ (ตาม doc_class) */
  role: Gen<string | null>;
  /** บัญชี */
  account_id: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการหักโดยแพลตฟอร์มของประเภทเอกสารใบเสร็จ (ค่า GP ค่าการตลาด ค่าโฆษณา ค่าธรรมเนียม) + บัญชีที่ลง — ข้อกำหนดเจ้าของ 31/10/2569 */
export interface MdDocTypeChargeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ประเภทเอกสาร (หมวด RE) */
  doc_type_id: string;
  /** ลำดับ */
  line_no: number;
  /** ชื่อรายการหัก เช่น ค่า GP/คอมมิชชั่น ค่าการตลาด ค่าโฆษณา */
  name: string;
  /** บัญชีค่าใช้จ่ายที่ลง */
  account_id: string;
  /** ค่าเริ่มต้น VAT: 0=ไม่มี 1=ภาษีซื้อ 7% 3=ภ.พ.36 */
  vat_type: Gen<string>;
  /** ประเภทเงินได้ของภาษีหัก ณ ที่จ่าย */
  wht_income_type: Gen<string | null>;
  /** อัตราภาษีหัก ณ ที่จ่าย % */
  wht_rate: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** วิธีรับ/จ่ายเงิน (เงินสด เช็ค โอน หัก ณ ที่จ่าย ส่วนลด ฯลฯ) */
export interface MdPaymentMethodTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** R=รับ P=จ่าย */
  direction: string;
  /** รหัส 2 ตัว (นำหน้าเลขที่ในรายการชำระ เช่น QR TR TS) */
  code: string;
  /** ลำดับในจอ */
  seq: Gen<string | null>;
  /** ชื่อวิธีชำระ */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** CASH CHEQUE TRANSFER CARD WHT DISCOUNT DEPOSIT FX OTHER */
  kind: Gen<string>;
  /** บัญชีที่ลง */
  gl_account_id: Gen<string | null>;
  /** บัญชีเงินฝากที่เกี่ยวข้อง (โอน/เช็ค) */
  bank_account_id: Gen<string | null>;
  /** สร้างรายการในทะเบียนเช็ค/โอน (fin_cheque) */
  creates_cheque: Gen<boolean>;
  /** สถานะ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ช่วงเลขที่เอกสารที่จองให้แต่ละเครื่อง — ออกเลขได้ตอนออฟไลน์โดยไม่ซ้ำ */
export interface MdDocNumberBlockTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ประเภทเอกสาร */
  doc_type_id: string;
  /** สาขา */
  branch_id: string;
  /** เครื่องที่ได้รับช่วงเลข (ว่าง = ใช้บนเซิร์ฟเวอร์) */
  device_id: Gen<string | null>;
  /** ชุด/เล่ม เช่น 2569 หรือ 2569-POS1 */
  series: string;
  /** รูปแบบเลขที่ */
  format: Gen<string>;
  /** เลขเริ่มของช่วง */
  range_start: number;
  /** เลขสุดท้ายของช่วง */
  range_end: number;
  /** เลขถัดไปที่จะใช้ */
  next_no: number;
  /** A=ใช้งาน F=ใช้หมด X=คืน/ยกเลิก */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** หัวเอกสารทุกชนิด (ขาย ซื้อ สั่งขาย สั่งซื้อ สินค้า การเงิน เงินสดย่อย) */
export interface DocHeaderTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สาขาที่ออกเอกสาร */
  branch_id: string;
  /** ประเภทเอกสาร (prefix) */
  doc_type_id: string;
  /** ชนิดเอกสาร = หมวดเอกสารของ Express (ISRUN.DOCTYP): ขาย QT SO AI IV HS DR CN(ลดหนี้) OI BS(วางบิล) RE RD(คืนเงินมัดจำ — Buddy เพิ่ม) | ซื้อ PO AE RR HP CP DN(ลดหนี้) OE BR PS | สินค้า OU RL JU CA | ธนาคาร BD BW BT BU BV BQ QP | เงินสดย่อย DP VR */
  doc_class: string;
  /** AR AP SO PO IC BK PC */
  module: string;
  /** RECTYP เดิมของ Express (เก็บไว้ตรวจย้อน) */
  express_rectype: Gen<string | null>;
  /** เลขที่เอกสาร */
  doc_no: string;
  /** เลขชั่วคราว (ออฟไลน์ ยังไม่ได้เลขจริง) — ใช้เฉพาะเอกสารที่ไม่ใช่ใบกำกับภาษี */
  is_provisional_no: Gen<boolean>;
  /** วันที่เอกสาร */
  doc_date: string;
  /** งวดบัญชีของเอกสาร */
  period_id: Gen<string | null>;
  /** ลูกค้า */
  customer_id: Gen<string | null>;
  /** ผู้จำหน่าย */
  supplier_id: Gen<string | null>;
  /** Bill to (ชื่อบนใบกำกับ) */
  bill_to_customer_id: Gen<string | null>;
  /** สถานที่ส่งของ */
  ship_to_id: Gen<string | null>;
  /** เลขผู้เสียภาษีของคู่ค้า (snapshot ตอนออกเอกสาร) */
  party_tax_id: Gen<string | null>;
  /** สาขาของคู่ค้า (snapshot) */
  party_tax_branch_no: Gen<string | null>;
  /** ชื่อคู่ค้า (snapshot ตอนออกใบกำกับ) */
  party_name: Gen<string | null>;
  /** ที่อยู่คู่ค้า (snapshot) */
  party_address: Gen<string | null>;
  /** พนักงานขาย */
  salesperson_id: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** โครงการ */
  project_id: Gen<string | null>;
  /** เขตการขาย */
  sales_area_code: Gen<string | null>;
  /** ขนส่งโดย */
  ship_via_code: Gen<string | null>;
  /** คลัง (เอกสารสินค้า) */
  warehouse_id: Gen<string | null>;
  /** คลังปลายทาง (โอนย้าย) */
  to_warehouse_id: Gen<string | null>;
  /** บัญชีเงินฝาก (เอกสารธนาคาร/นำฝาก) */
  bank_account_id: Gen<string | null>;
  /** โอนเข้าบัญชี (โอนเงินระหว่างบัญชี BT) */
  to_bank_account_id: Gen<string | null>;
  /** อ้างอิง/เลขที่ PO ของลูกค้า */
  your_ref: Gen<string | null>;
  /** เลขที่ใบกำกับ/บิลของผู้จำหน่าย */
  ref_no: Gen<string | null>;
  /** วันที่อ้างอิง */
  ref_date: Gen<string | null>;
  /** เครดิต (วัน) */
  credit_days: Gen<number | null>;
  /** วันครบกำหนด */
  due_date: Gen<string | null>;
  /** วันส่งของ/รับของ (SO/PO) */
  delivery_date: Gen<string | null>;
  /** กำหนดวันส่ง/รับรายบรรทัด */
  delivery_date_per_line: Gen<boolean>;
  /** 0=ยกเว้น/ไม่มี VAT 1=ราคารวม VAT 2=ราคาแยก VAT */
  price_type: Gen<string>;
  /** สกุลเงิน */
  currency: Gen<string>;
  /** อัตราแลกเปลี่ยน */
  exchange_rate: Gen<string>;
  /** รวมเงินก่อนหักส่วนลด */
  amount: Gen<string>;
  /** สูตรส่วนลดท้ายบิล เช่น 5%+100 */
  discount_text: Gen<string | null>;
  /** ส่วนลดท้ายบิล */
  discount_amount: Gen<string>;
  /** หลังหักส่วนลด */
  amount_after_discount: Gen<string>;
  /** หักเงินมัดจำ (บิล IV/HS/RR/HP · ใบเสร็จ RE = มัดจำที่หักแทนเงินรับ · RD = ยอดคืนเงินมัดจำ) */
  deposit_amount: Gen<string>;
  /** มูลค่าอัตรา 0% */
  zero_rate_amount: Gen<string>;
  /** มูลค่าที่ได้รับยกเว้น VAT (รายการรหัส VAT 0 — ภ.พ.30 ข้อ 3) */
  exempt_amount: Gen<string>;
  /** มูลค่าก่อน VAT */
  taxable_amount: Gen<string>;
  /** อัตรา VAT */
  vat_rate: Gen<string | null>;
  /** ภาษีมูลค่าเพิ่ม */
  vat_amount: Gen<string>;
  /** ยอดสุทธิ (รวม VAT) */
  net_amount: Gen<string>;
  /** ภาษีหัก ณ ที่จ่าย */
  wht_amount: Gen<string>;
  /** เลขที่หนังสือรับรอง 50 ทวิ ที่ผู้จ่ายเงินออกให้เรา (ภาษีถูกหัก — ทะเบียนรายงาน 6.8) */
  wht_cert_no: Gen<string | null>;
  /** วันที่ในหนังสือรับรอง 50 ทวิ ที่ได้รับ */
  wht_cert_date: Gen<string | null>;
  /** รับ/จ่ายเป็นเงินสด */
  cash_amount: Gen<string>;
  /** รับ/จ่ายเป็นเช็ค/อื่น */
  cheque_amount: Gen<string>;
  /** ดอกเบี้ยรับ/จ่าย */
  interest_amount: Gen<string>;
  /** ส่วนลดเงินสด */
  cash_discount_amount: Gen<string>;
  /** กำไร(+)/ขาดทุน(−) จากอัตราแลกเปลี่ยน ในใบเสร็จ/ใบสำคัญจ่าย (บทที่ 26 — Express ใช้ช่องภาษีหัก ณ ที่จ่ายแทน) */
  fx_amount: Gen<string>;
  /** ยอดที่ชำระ/ตัดแล้ว */
  settled_amount: Gen<string>;
  /** ยอดคงค้าง */
  outstanding_amount: Gen<string>;
  /** ค่าคอมมิชชั่น */
  commission_amount: Gen<string>;
  /** เกณฑ์ภาษี 1=สิทธิ 2=เงินสด 3=ทั้งสอง */
  vat_basis: Gen<string | null>;
  /** วันที่ใบกำกับภาษี (ยื่นภาษี) */
  vat_date: Gen<string | null>;
  /** งวดภาษีที่ยื่น */
  vat_period_id: Gen<string | null>;
  /** ยื่นเพิ่มเติม (ใบกำกับมาช้า) */
  vat_late: Gen<boolean>;
  /** D=ร่าง(ออฟไลน์) N=ปกติ M=ใช้ครบ/ปิดแล้ว C=ยกเลิก */
  doc_status: Gen<string>;
  /** สถานะตามตารางข้อมูล: ใบเสนอราคา ตาราง 44 · ใบเบิก/จ่ายเงินสดย่อย ตาราง 53 */
  status_code: Gen<string | null>;
  /** ตัดชำระ/ส่งของครบแล้ว */
  is_settled: Gen<boolean>;
  /** วันที่ครบ */
  settled_date: Gen<string | null>;
  /** วันนัดชำระ (ใบวางบิล) */
  appointment_date: Gen<string | null>;
  /** วันที่รับ/จ่ายเงินจริง (ใบเสร็จ RE / ใบสำคัญจ่าย PS) — ไม่จำเป็นต้องตรงวันที่เอกสาร */
  payment_date: Gen<string | null>;
  /** ลูกหนี้/เจ้าหนี้คงค้างยกมา (คู่มือ S-OB-03/04): ลงวันที่ก่อนเริ่มใช้ ไม่ลงบัญชี ไม่ตัดสต๊อก ไม่เข้าแฟ้มภาษี */
  is_opening: Gen<boolean>;
  /** ยอดยกมาที่ลงบัญชี (ระบบอื่นส่งมา เช่น WTS-Living): บัญชีคู่ของลูกหนี้/มัดจำรับยกมา — ว่าง = ไม่ลงบัญชี (ยอดบัญชีอยู่ที่บันทึกยอดยกมา) */
  opening_offset_account_id: Gen<string | null>;
  /** เงื่อนไขการชำระ */
  payment_terms: Gen<string | null>;
  /** ใบรับรองแทนใบเสร็จรับเงิน (บ.ก.111) — บิลไม่มีชื่อผู้ขาย ใช้เจ้าหนี้กลาง: ไม่ใช่ใบกำกับภาษี ไม่มีภาษีซื้อ ไม่หัก ณ ที่จ่าย ยอดทั้งหมดเป็นค่าใช้จ่าย (ใหม่ — เจ้าของ 19/11/2569) */
  receipt_substitute: Gen<boolean>;
  /** ผู้จ่ายเงิน (พนักงานบริษัท) ที่ลงชื่อในใบรับรองแทนใบเสร็จรับเงิน (ใหม่ — เจ้าของ 19/11/2569) */
  payer_employee_id: Gen<string | null>;
  /** หมายเหตุสั้น */
  remark: Gen<string | null>;
  /** รหัสเหตุผลใบลดหนี้ e-Tax (ETDA CDNG01-05/99 CDNS01-04/99) ของใบคืนเงินมัดจำ (RD) ที่มี VAT — ผู้ใช้เลือก (docs/19 ข้อ 8 · HANDOFF ข้อ 90) · ว่าง = ค่าเริ่มต้น CDNS04 บอกเลิกสัญญาบริการ */
  etax_purpose_code: Gen<string | null>;
  /** N=ยังไม่ลงบัญชี Y=ลงแล้ว P=รอเซิร์ฟเวอร์ลง */
  gl_posted: Gen<string>;
  /** ใบสำคัญที่เกิดจากเอกสารนี้ */
  journal_id: Gen<string | null>;
  /** ผู้อนุมัติ */
  approved_by: Gen<string | null>;
  /** เวลาอนุมัติ */
  approved_at: Gen<string | null>;
  /** ผู้อนุมัติแทน */
  auth_user_id: Gen<string | null>;
  /** จำนวนครั้งที่พิมพ์ */
  print_count: Gen<number>;
  /** ผู้พิมพ์ล่าสุด */
  last_printed_by: Gen<string | null>;
  /** วันเวลาพิมพ์ล่าสุด */
  last_printed_at: Gen<string | null>;
  /** เหตุผลยกเลิก */
  cancel_reason: Gen<string | null>;
  /** เครื่องที่สร้างเอกสาร (ออฟไลน์) */
  device_id: Gen<string | null>;
  /** ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy */
  source_system: Gen<string | null>;
  /** เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ) */
  source_ref: Gen<string | null>;
  /** รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ */
  source_version: Gen<number | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดรายการของเอกสาร (สินค้า บริการ ค่าใช้จ่าย บัญชี) */
export interface DocLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** หัวเอกสาร */
  header_id: string;
  /** ลำดับบรรทัด */
  line_no: number;
  /** I=สินค้า/บริการ G=บรรทัดบัญชี (ระบุบัญชีตรง) T=ข้อความ K=ส่วนประกอบสินค้าชุดที่ตัด/รับสต๊อก (อ้างบรรทัดชุดด้วย source_line_id) */
  line_kind: Gen<string>;
  /** สินค้า/บริการ/รหัสค่าใช้จ่าย */
  item_id: Gen<string | null>;
  /** บัญชี (บรรทัดบัญชี เช่น เงินสดย่อย ค่าใช้จ่ายอื่น) */
  account_id: Gen<string | null>;
  /** รายละเอียด (แก้ชื่อสินค้าได้) */
  description: Gen<string | null>;
  /** คลัง */
  warehouse_id: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** โครงการ */
  project_id: Gen<string | null>;
  /** ขั้นตอนโครงการ */
  project_phase: Gen<string | null>;
  /** รหัสต้นทุน */
  cost_code: Gen<string | null>;
  /** จำนวน (หน่วยที่ป้อน) */
  qty: Gen<string>;
  /** หน่วย */
  unit_id: Gen<string | null>;
  /** ตัวคูณเป็นหน่วยหลัก */
  factor: Gen<string>;
  /** จำนวนเป็นหน่วยหลัก = qty × factor */
  base_qty: Gen<string>;
  /** ราคาต่อหน่วย */
  unit_price: Gen<string>;
  /** สูตรส่วนลดรายบรรทัด */
  discount_text: Gen<string | null>;
  /** ส่วนลดรายบรรทัด */
  discount_amount: Gen<string>;
  /** จำนวนเงิน (ตามประเภทราคาของเอกสาร) */
  line_amount: Gen<string>;
  /** มูลค่าสุทธิก่อน VAT (หลังเฉลี่ยส่วนลดท้ายบิล) */
  net_amount: Gen<string>;
  /** ประเภท VAT รายบรรทัด (0=ยกเว้น 1=มี VAT 2=อัตรา 0%) */
  vat_code: Gen<string | null>;
  /** ของแถม */
  is_free: Gen<boolean>;
  /** หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569) */
  line_note: Gen<string | null>;
  /** พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร */
  line_note_print: Gen<boolean>;
  /** รับคืน/ส่งคืนแล้วเข้าสต๊อก (ใบลดหนี้) */
  return_to_stock: Gen<boolean | null>;
  /** ผลต่อสต๊อก +1 รับเข้า −1 จ่ายออก 0 ไม่กระทบ */
  stock_effect: Gen<number>;
  /** รหัสการเคลื่อนไหวเดิม (POSOPR: 0 ซื้อ 1 รับ/ปรับเพิ่ม 2 รับคืน 3 โอนออก 4 โอนเข้า 5 ปรับต้นทุน 6 เบิกใช้ 7 ส่งคืน 8 ปรับปรุง 9 ขาย : ตรวจนับ = เพิ่มหนี้ > คชจ.อื่น) */
  movement_code: Gen<string | null>;
  /** ต้นทุนต่อหน่วยหลัก (คำนวณตอน post) */
  cost_unit: Gen<string | null>;
  /** มูลค่าต้นทุน (คำนวณตอน post) */
  cost_amount: Gen<string | null>;
  /** มูลค่าขายสุทธิ (สำหรับรายงานกำไรขั้นต้น) */
  sales_value: Gen<string | null>;
  /** บรรทัดต้นทาง (บรรทัด SO/PO/IV ที่อ้างถึง) */
  source_line_id: Gen<string | null>;
  /** ลูกค้าของบรรทัด (denormalized จากหัว — ใช้ค้นสต๊อกการ์ดตามคู่ค้า) */
  party_customer_id: Gen<string | null>;
  /** ผู้จำหน่ายของบรรทัด */
  party_supplier_id: Gen<string | null>;
  /** พนักงานขาย */
  salesperson_id: Gen<string | null>;
  /** จำนวนสั่ง (SO/PO) */
  ordered_qty: Gen<string | null>;
  /** ค้างส่ง/ค้างรับ */
  remaining_qty: Gen<string | null>;
  /** จำนวนยกเลิก */
  cancelled_qty: Gen<string | null>;
  /** เหตุผลยกเลิก lookup 42/43 */
  cancel_reason_code: Gen<string | null>;
  /** วันที่ยกเลิก */
  cancel_date: Gen<string | null>;
  /** วันส่ง/รับของรายบรรทัด */
  delivery_date: Gen<string | null>;
  /** บัญชีเดบิตที่ระบุเอง (ทับกฎ) */
  gl_debit_account_id: Gen<string | null>;
  /** บัญชีเครดิตที่ระบุเอง (ทับกฎ) */
  gl_credit_account_id: Gen<string | null>;
  /** บรรจุ */
  packing: Gen<string | null>;
  /** สถานะเบิกชดเชย (เงินสดย่อย) */
  reimburse_flag: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** หมายเหตุเพิ่มเติมของเอกสาร/บรรทัด (สูงสุด 10 บรรทัด) */
export interface DocNoteTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เอกสาร */
  header_id: string;
  /** บรรทัด (ว่าง = ระดับเอกสาร) */
  line_id: Gen<string | null>;
  /** ลำดับหมายเหตุ */
  seq: number;
  /** ข้อความ */
  text: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** หมายเหตุเพิ่มเติมของแฟ้มหลัก (สินค้า ลูกค้า ผู้จำหน่าย) สูงสุด 10 บรรทัด */
export interface MdNoteTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ITEM CUSTOMER SUPPLIER */
  entity_type: string;
  /** id ของสินค้า/ลูกค้า/ผู้จำหน่าย */
  entity_id: string;
  /** ลำดับ */
  seq: number;
  /** ข้อความ */
  text: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ความสัมพันธ์ระหว่างเอกสาร (อ้างถึง/แปลง/หักมัดจำ/ลดหนี้) */
export interface DocLinkTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เอกสารต้นทาง (เช่น SO, PO, AI, AE, IV เดิม) */
  from_header_id: string;
  /** เอกสารปลายทาง (IV, RR, SR …) */
  to_header_id: string;
  /** FULFIL (SO→IV, PO→RR) CONVERT (QT→SO) DEPOSIT (AI→IV/HS/RE/RD, AE→RR) ADJUST (IV→DR/SR, RR→CP/GR) */
  link_type: string;
  /** จำนวนเงินที่หัก/อ้างถึง (เช่น ยอดหักมัดจำ) */
  amount: Gen<string | null>;
  /** ภาษีขายที่ลดของยอดนี้ (ใบคืนเงินมัดจำ RD ที่คืนมัดจำมี VAT = ใบลดหนี้ · 0 = มัดจำไม่มี VAT · ว่าง = ลิงก์ชนิดอื่น) */
  vat_amount: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการใบกำกับในใบวางบิล / ใบรับวางบิล */
export interface DocBillItemTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใบวางบิล BI / ใบรับวางบิล BR */
  bill_header_id: string;
  /** ใบกำกับ/ใบเพิ่มหนี้/ลดหนี้ ที่วางบิล */
  invoice_header_id: string;
  /** ยอดที่วางบิล */
  amount: string;
  /** ภาษี */
  vat_amount: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การตัดชำระหนี้ (ใบเสร็จ RE / ใบสำคัญจ่าย PS ตัดใบกำกับใด เท่าใด) */
export interface DocSettlementTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใบรับชำระ/จ่ายชำระ */
  payment_header_id: Gen<string | null>;
  /** หรือ ใบสำคัญ JV ที่ใช้ตัดหนี้ (พบในข้อมูลจริง) */
  payment_journal_id: Gen<string | null>;
  /** เอกสารที่ถูกตัด (IV DR SR AI / RR CP GR AE) */
  invoice_header_id: string;
  /** RECTYP ของเอกสารที่ถูกตัด */
  express_rectype: Gen<string | null>;
  /** ยอดที่ตัดชำระ */
  amount: string;
  /** ภาษีที่ถึงกำหนด (เกณฑ์เงินสด) */
  vat_amount: Gen<string>;
  /** หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569) */
  line_note: Gen<string | null>;
  /** พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร */
  line_note_print: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง */
export interface DocAttachmentTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เอกสาร (ขาย ซื้อ มัดจำ รับ/จ่ายชำระ ธนาคาร ฯลฯ) */
  header_id: Gen<string | null>;
  /** หรือ ใบสำคัญลงบัญชี */
  journal_id: Gen<string | null>;
  /** หรือ การยื่นแบบภาษี (แบบที่ยื่น ใบเสร็จกรมสรรพากร) */
  filing_id: Gen<string | null>;
  /** ลำดับไฟล์ */
  line_no: number;
  /** ชื่อไฟล์เดิม */
  name: string;
  /** ชนิดไฟล์ เช่น application/pdf image/jpeg */
  mime: string;
  /** ขนาดไฟล์ก่อนบีบอัด (ไบต์) */
  original_bytes: number;
  /** ขนาดที่เก็บจริงหลังบีบอัด (ไบต์) */
  bytes: number;
  /** gzip = เก็บแบบบีบอัด (คลายก่อนส่งให้ผู้ใช้) · ว่าง = เก็บตามเดิม */
  encoding: Gen<string | null>;
  /** ไฟล์ (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key) */
  data: Gen<string>;
  /** ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/attachment/<uuid>.<ext> (docs/20) — ว่าง = ไฟล์อยู่ในช่อง data */
  storage_key: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** วิธีรับ/จ่ายเงินของเอกสาร (เงินสด เช็ค โอน หัก ณ ที่จ่าย …) */
export interface DocPaymentTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เอกสาร (RE PS AI AE HS HP OI OE DP) */
  header_id: string;
  /** ลำดับ */
  line_no: number;
  /** วิธีชำระ (2 ตัวแรกของ CHQNUM) */
  payment_method_id: string;
  /** เลขที่อ้างอิง (เลขเช็ค/เลขโอน) */
  reference_no: Gen<string | null>;
  /** จำนวนเงิน (บวก=รับ/จ่ายจริง ลบ=ส่วนหัก) */
  amount: string;
  /** รายการในทะเบียนเช็ค/โอน */
  cheque_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ใบกำกับภาษีอย่างย่อจากเครื่อง POS ที่รวมอยู่ในขายสด (HS) รายวัน — รายงานภาษีขาย 1 บรรทัดต่อเครื่องต่อวัน (docs/17 B0.4) */
export interface DocAbbrInvoiceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ขายสด HS ที่รวมยอด */
  header_id: string;
  /** ลำดับ */
  line_no: number;
  /** รหัสเครื่อง POS (เลขทะเบียนเครื่องตาม ภ.พ.06) */
  pos_device_code: string;
  /** ใบกำกับภาษีอย่างย่อ เลขที่เริ่ม */
  inv_from: string;
  /** ใบกำกับภาษีอย่างย่อ เลขที่สุดท้าย */
  inv_to: string;
  /** จำนวนใบ */
  inv_count: number;
  /** มูลค่าก่อน VAT (ไม่รวม VAT) */
  base_amount: Gen<string>;
  /** ภาษีมูลค่าเพิ่ม */
  vat_amount: Gen<string>;
  /** มูลค่าที่ได้รับยกเว้น VAT */
  exempt_amount: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการหักจากยอดรับชำระ: ค่า GP/คอมมิชชั่น ค่าธรรมเนียม ค่าโฆษณาที่แพลตฟอร์มออนไลน์หักก่อนโอน (Grab LINE MAN Agoda Booking.com Airbnb — ข้อกำหนดเจ้าของ 31/10/2569) */
export interface DocChargeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใบเสร็จรับเงิน (RE) ที่ถูกหัก */
  header_id: string;
  /** ลำดับ */
  line_no: number;
  /** ผู้ให้บริการ (แพลตฟอร์ม) — ผู้ขายในภาษีซื้อ / ผู้ถูกหักในภาษีหัก ณ ที่จ่าย */
  supplier_id: string;
  /** รหัสค่าใช้จ่าย (บัญชีค่าใช้จ่ายตามกลุ่มบัญชีของรหัส) — ว่างเมื่อใช้รายการหักที่ตั้งไว้ที่ประเภทเอกสาร */
  item_id: Gen<string | null>;
  /** บัญชีค่าใช้จ่ายจากรายการหักที่ตั้งไว้ที่ประเภทเอกสาร (มาก่อนรหัสค่าใช้จ่าย) */
  account_id: Gen<string | null>;
  /** รายละเอียด */
  description: Gen<string | null>;
  /** ค่าบริการก่อนภาษีมูลค่าเพิ่ม (VAT 0 = ยอดที่ถูกหักทั้งหมด) */
  amount: string;
  /** 0=ไม่มี VAT/ขอคืนไม่ได้ 1=ภาษีซื้อ 7% (ใบกำกับภาษีในประเทศ) 3=ภ.พ.36 (ผู้ให้บริการต่างประเทศ นำส่งภาษีแทน) */
  vat_type: Gen<string>;
  /** ภาษีมูลค่าเพิ่ม */
  vat_amount: Gen<string>;
  /** เลขที่ใบกำกับภาษี/ใบแจ้งหนี้ของผู้ให้บริการ */
  tax_invoice_no: Gen<string | null>;
  /** วันที่ใบกำกับภาษี */
  tax_invoice_date: Gen<string | null>;
  /** แบบภาษีหัก ณ ที่จ่ายที่เราหัก S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 (ว่าง = ไม่หัก) */
  wht_form: Gen<string | null>;
  /** ประเภทเงินได้ (ค่าบริการ ค่านายหน้า ค่าโฆษณา) */
  wht_income_type: Gen<string | null>;
  /** อัตราภาษีหัก ณ ที่จ่าย % */
  wht_rate: Gen<string>;
  /** ภาษีหัก ณ ที่จ่าย */
  wht_amount: Gen<string>;
  /** 1=หัก ณ ที่จ่าย (แพลตฟอร์มหักเต็มแล้ว → เรียกคืน) 3=ออกภาษีให้ครั้งเดียว (เป็นค่าใช้จ่าย) */
  wht_condition: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนเช็ครับ/เช็คจ่าย และรายการโอนผ่านธนาคาร */
export interface FinChequeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สาขา */
  branch_id: Gen<string | null>;
  /** R=รับ P=จ่าย */
  direction: string;
  /** CHEQUE TRANSFER CARD */
  instrument: string;
  /** เลขที่เช็ค/อ้างอิง */
  cheque_no: string;
  /** วันที่หน้าเช็ค */
  cheque_date: string;
  /** ธนาคารของเช็ค (เช็ครับ) */
  bank_id: Gen<string | null>;
  /** สาขาธนาคาร */
  bank_branch: Gen<string | null>;
  /** บัญชีเงินฝากของกิจการ (นำฝาก/สั่งจ่าย) */
  bank_account_id: Gen<string | null>;
  /** ลูกค้าผู้สั่งจ่าย */
  customer_id: Gen<string | null>;
  /** ผู้รับเงิน */
  supplier_id: Gen<string | null>;
  /** ชื่อบนเช็ค */
  payee_name: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** วันที่รับเช็ค */
  received_date: Gen<string | null>;
  /** วันที่นำฝาก */
  deposit_date: Gen<string | null>;
  /** วันที่เช็คผ่าน */
  pass_date: Gen<string | null>;
  /** จำนวนเงินหน้าเช็ค */
  amount: string;
  /** ค่าธรรมเนียม */
  charge: Gen<string>;
  /** ยอดสุทธิเข้าบัญชี */
  net_amount: string;
  /** ยอดเช็คที่ยังไม่ได้ใช้ตัดหนี้ */
  remaining_amount: Gen<string>;
  /** ยอดคงเหลือในเช็คที่ตัดเป็นรายได้อื่น (S-BK-12) */
  written_off_amount: Gen<string>;
  /** ใบสำคัญตัดยอดคงเหลือเป็นรายได้ */
  writeoff_journal_id: Gen<string | null>;
  /** สถานะเช็ค (ISTAB 02): 00 ในมือ 01 รอเรียกเก็บ 02 คืนยื่นใหม่ 05 คืน 10 ผ่าน 19 ผ่าน(โอน) … */
  status: string;
  /** ใช้ตัดหนี้ครบแล้ว */
  is_settled: Gen<boolean>;
  /** เอกสารที่รับ/จ่ายเช็คนี้ */
  source_header_id: Gen<string | null>;
  /** ใบสำคัญที่ป้อนเช็คนี้ (บันทึกจากสมุดรายวัน S-GL-04) */
  source_journal_id: Gen<string | null>;
  /** ใบนำฝากเช็ค BQ/SQ */
  deposit_header_id: Gen<string | null>;
  /** ใบสำคัญผ่านเช็ค */
  pass_journal_id: Gen<string | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประวัติสถานะเช็ค (นำฝาก ผ่าน คืน ยื่นใหม่ ขายลด) */
export interface FinChequeEventTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เช็ค */
  cheque_id: string;
  /** วันที่ */
  event_date: string;
  /** สถานะเดิม */
  from_status: Gen<string | null>;
  /** สถานะใหม่ */
  to_status: string;
  /** เหตุผล (เช่น เช็คคืนเพราะเงินไม่พอ) */
  reason: Gen<string | null>;
  /** เอกสารที่ทำให้เปลี่ยนสถานะ */
  header_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** สมุดบัญชีเงินฝาก (ทุกการเคลื่อนไหว ใช้กระทบยอดธนาคาร) */
export interface FinBankLedgerTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** วันที่ */
  txn_date: string;
  /** จำนวนเงิน (+ฝาก −ถอน) */
  amount: string;
  /** เอกสารต้นทาง */
  header_id: Gen<string | null>;
  /** เช็ค/โอน */
  cheque_id: Gen<string | null>;
  /** คำอธิบาย */
  description: Gen<string | null>;
  /** อ้างอิง Bank statement (กระทบยอด) */
  statement_ref: Gen<string | null>;
  /** วันที่กระทบยอดแล้ว */
  reconciled_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีคุมสินค้า (สต๊อกการ์ด) — หนึ่งแถวต่อการเคลื่อนไหวที่ post แล้ว */
export interface InvStockLedgerTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** คลัง */
  warehouse_id: string;
  /** วันที่ */
  txn_date: string;
  /** บรรทัดเอกสาร */
  line_id: string;
  /** รหัสการเคลื่อนไหว (POSOPR) */
  movement_code: string;
  /** จำนวนหน่วยหลัก (+เข้า −ออก) */
  qty: string;
  /** ต้นทุนต่อหน่วย */
  unit_cost: string;
  /** มูลค่า (+/−) */
  value: string;
  /** ยอดคงเหลือหลังรายการ (running) */
  balance_qty: Gen<string | null>;
  /** มูลค่าคงเหลือหลังรายการ */
  balance_value: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ล็อตต้นทุน FIFO (รับเข้าแต่ละครั้ง และยอดคงเหลือของล็อต) */
export interface InvCostLayerTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** คลัง (ถ้าคิดต้นทุนแยกคลัง) */
  warehouse_id: Gen<string | null>;
  /** บรรทัดที่รับเข้า (เกิดล็อต) */
  receipt_line_id: string;
  /** วันที่ล็อต */
  lot_date: string;
  /** จำนวนรับ */
  qty_in: string;
  /** มูลค่ารับ */
  value_in: string;
  /** จำนวนคงเหลือในล็อต */
  qty_remaining: string;
  /** มูลค่าคงเหลือในล็อต */
  value_remaining: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การตัดล็อต FIFO ของบรรทัดจ่ายออก */
export interface InvCostConsumptionTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บรรทัดจ่ายออก */
  issue_line_id: string;
  /** ล็อตที่ถูกตัด */
  layer_id: string;
  /** จำนวนที่ตัด */
  qty: string;
  /** มูลค่าที่ตัด */
  value: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดคงเหลือปัจจุบันต่อสินค้า×คลัง (สรุปจาก ledger; client ใช้แบบอ่านอย่างเดียว) */
export interface InvStockBalanceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สินค้า */
  item_id: string;
  /** คลัง */
  warehouse_id: string;
  /** ยอดคงเหลือ */
  qty_on_hand: Gen<string>;
  /** มูลค่าคงเหลือ */
  value_on_hand: Gen<string>;
  /** ต้นทุนเฉลี่ย/หน่วย */
  avg_cost: Gen<string | null>;
  /** ค้างรับจาก PO */
  qty_on_order: Gen<string>;
  /** ค้างส่งตาม SO */
  qty_reserved: Gen<string>;
  /** (client) ยอดที่ตัด/รับในเครื่องแต่ยังไม่ซิงก์ */
  qty_offline_pending: Gen<string>;
  /** ซื้อล่าสุด */
  last_purchase_date: Gen<string | null>;
  /** ขายล่าสุด */
  last_sale_date: Gen<string | null>;
  /** เคลื่อนไหวล่าสุด */
  last_move_date: Gen<string | null>;
  /** ตรวจนับล่าสุด */
  last_count_date: Gen<string | null>;
  /** ชั้นเก็บ */
  shelf: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ผลการตรวจนับสินค้า */
export interface InvStockCountTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** คลัง */
  warehouse_id: string;
  /** สินค้า */
  item_id: string;
  /** วันที่ตรวจนับ */
  count_date: string;
  /** พื้นที่/ชั้นเก็บ */
  shelf: Gen<string | null>;
  /** จำนวนที่นับได้ (หน่วยหลัก) */
  counted_qty: Gen<string | null>;
  /** จำนวนนับในหน่วยตรวจนับ */
  counted_unit_qty: Gen<string | null>;
  /** ยอดตามระบบ ณ วันนับ */
  system_qty: Gen<string | null>;
  /** ผลต่าง */
  diff_qty: Gen<string | null>;
  /** 1=เตรียมนับ 3=บันทึกผลนับ 6=ปรับปรุงแล้ว */
  flag: Gen<string>;
  /** บรรทัดใบปรับปรุง TK ที่สร้าง */
  adjust_line_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนหมายเลขเครื่อง/Serial และการรับประกัน */
export interface MdSerialTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** หมายเลขเครื่อง */
  serial_no: string;
  /** Machine No. */
  machine_no: Gen<string | null>;
  /** หมวดสินค้า */
  category_code: Gen<string | null>;
  /** สินค้า */
  item_id: Gen<string | null>;
  /** บรรทัดขาย */
  sale_line_id: Gen<string | null>;
  /** วันที่ขาย */
  sale_date: Gen<string | null>;
  /** สิ้นสุดประกัน */
  warranty_end: Gen<string | null>;
  /** ลูกค้า */
  customer_id: Gen<string | null>;
  /** รายละเอียด */
  description: Gen<string | null>;
  /** รหัสอ้างอิง (สื่อความหมาย เช่น CDROM ASUS 48X) */
  ref_code: Gen<string | null>;
  /** ชื่อลูกค้า (กรณีไม่มีรหัส) */
  customer_name: Gen<string | null>;
  /** ผู้ขาย */
  salesperson_id: Gen<string | null>;
  /** จำนวนครั้งที่พิมพ์บัตรรับประกัน */
  print_count: Gen<number>;
  /** พิมพ์บัตรรับประกันล่าสุด */
  last_printed_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประวัติการซ่อม/บริการของ Serial */
export interface MdSerialServiceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** Serial */
  serial_id: string;
  /** วันที่ */
  service_date: string;
  /** ผู้ให้บริการ */
  service_by: Gen<string | null>;
  /** รายละเอียด */
  detail: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ใบสำคัญ / รายการสมุดรายวัน (ทั้งบันทึกเองและที่ระบบอื่นส่งมา) */
export interface GlJournalTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** สาขา */
  branch_id: Gen<string | null>;
  /** สมุดรายวัน */
  journal_book_id: string;
  /** เลขที่ใบสำคัญ (เอกสารจากระบบอื่นใช้เลขเดียวกับเอกสาร) */
  voucher_no: string;
  /** วันที่ */
  voucher_date: string;
  /** งวดบัญชี */
  period_id: string;
  /** คำอธิบาย */
  description: Gen<string | null>;
  /** อ้างอิง */
  reference: Gen<string | null>;
  /** ระบบต้นทาง (ว่าง = บันทึกเองใน GL) */
  source_module: Gen<string | null>;
  /** เอกสารต้นทาง */
  source_header_id: Gen<string | null>;
  /** U=ยังไม่ผ่านรายการ P=ผ่านรายการแล้ว (Post) */
  status: Gen<string>;
  /** N=ปกติ C=ยกเลิก */
  doc_status: Gen<string>;
  /** กลับรายการของใบสำคัญใด */
  reversal_of_id: Gen<string | null>;
  /** ผู้ผ่านรายการ */
  posted_by: Gen<string | null>;
  /** วันที่ผ่านรายการ */
  posted_at: Gen<string | null>;
  /** รวมเดบิต */
  total_debit: Gen<string>;
  /** รวมเครดิต */
  total_credit: Gen<string>;
  /** จำนวนครั้งที่พิมพ์ */
  print_count: Gen<number>;
  /** ผู้อนุมัติ */
  approved_by: Gen<string | null>;
  /** เวลารับรอง */
  approved_at: Gen<string | null>;
  /** ผู้พิมพ์ล่าสุด */
  last_printed_by: Gen<string | null>;
  /** วันเวลาพิมพ์ล่าสุด */
  last_printed_at: Gen<string | null>;
  /** ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy */
  source_system: Gen<string | null>;
  /** เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ) */
  source_ref: Gen<string | null>;
  /** รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ */
  source_version: Gen<number | null>;
  /** ย้ายมาจาก Express (GLJNL) — ไม่นับเป็นการใช้งานของแพ็กเกจ (HANDOFF 193) */
  from_express: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการเดบิต/เครดิตของใบสำคัญ */
export interface GlJournalLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใบสำคัญ */
  journal_id: string;
  /** ลำดับ */
  line_no: number;
  /** บัญชี */
  account_id: string;
  /** แผนก */
  department_id: Gen<string | null>;
  /** โครงการ */
  project_id: Gen<string | null>;
  /** ขั้นตอนโครงการ */
  project_phase: Gen<string | null>;
  /** รหัสต้นทุน */
  cost_code: Gen<string | null>;
  /** คำอธิบายรายการ */
  description: Gen<string | null>;
  /** หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569) */
  line_note: Gen<string | null>;
  /** พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร */
  line_note_print: Gen<boolean>;
  /** กระทบยอดธนาคาร: วันที่รายการปรากฏใน Bank statement (เฉพาะบรรทัดบัญชีเงินฝาก) */
  bank_cleared_date: Gen<string | null>;
  /** เดบิต */
  debit: Gen<string>;
  /** เครดิต */
  credit: Gen<string>;
  /** บทบาทที่กฎใช้หาบัญชี (ตรวจย้อนได้ว่าทำไมลงบัญชีนี้) */
  posting_role: Gen<string | null>;
  /** หาบัญชีได้จากชั้นใด 1=ประเภทเอกสาร 2=แฟ้มหลัก 3=บัญชีมาตรฐาน S=บัญชีพัก M=ป้อนเอง */
  resolved_from: Gen<string | null>;
  /** บัญชีเดิมก่อนแก้ */
  changed_from_account_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าคอมฯ ค้างจ่ายที่ระบบเงินเดือนภายนอก (WTS-HR) จ่ายในใบสำคัญนี้ (HANDOFF 254) — ลดยอดค้างจ่ายของพนักงานขาย · ใบสำคัญยกเลิก/ลบ = ไม่นับ */
export interface GlJournalCommissionTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใบสำคัญ */
  journal_id: string;
  /** พนักงานขาย */
  salesperson_id: string;
  /** ค่าคอมฯ ที่จ่าย */
  amount: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดสะสมรายงวดต่อบัญชี×แผนก (สรุปจาก gl_journal_line) */
export interface GlBalanceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชี */
  account_id: string;
  /** แผนก */
  department_id: Gen<string | null>;
  /** สาขา (ว่าง = สำนักงานใหญ่ — ข้อกำหนดเจ้าของ 01/11/2569 งบรายสาขารวมยอดยกมา) */
  branch_id: Gen<string | null>;
  /** งวด */
  period_id: string;
  /** ยอดยกมาต้นงวด (เฉพาะงวดแรกของปี) */
  opening: Gen<string>;
  /** รวมเดบิตในงวด */
  debit: Gen<string>;
  /** รวมเครดิตในงวด */
  credit: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บัญชีสินค้าคงเหลือ (Periodic) — ยอดคงเหลือปลายงวดที่ผู้ใช้ยืนยัน ใช้ในงบการเงินแทนยอดบัญชี */
export interface GlInventoryBalanceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ปีบัญชี */
  fiscal_year_id: string;
  /** บัญชีสินค้าคงเหลือ */
  account_id: string;
  /** แผนก */
  department_id: Gen<string | null>;
  /** งวด 1–12 (0 = ยอดยกมาปีปัจจุบัน) */
  period_no: number;
  /** ยอดคงเหลือปลายงวด */
  amount: string;
  /** M=ป้อนเอง S=คำนวณจากระบบสินค้า (F5) */
  source: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดตามใบแจ้งยอดธนาคาร (Bank statement) สำหรับกระทบยอดเงินฝาก */
export interface FinBankStatementTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** วันที่ใบแจ้งยอด */
  statement_date: string;
  /** ยอดคงเหลือตามใบแจ้งยอด */
  closing_balance: string;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แบบคอลัมน์ของแฟ้ม Bank statement + ค่าการจับคู่ ต่อบัญชีเงินฝาก (ใช้ซ้ำอัตโนมัติเมื่อหัวตารางตรงกัน) */
export interface FinBankTemplateTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** การจับคู่คอลัมน์ (StatementMapping ใน packages/core bank-statement.ts): แถวหัว แถวแรก วันที่ เวลา รายการ ถอน/ฝาก หรือยอดเดียว+DR/CR คงเหลือ อ้างอิง รูปแบบวันที่ พ.ศ./ค.ศ. */
  mapping: Gen<unknown | null>;
  /** หัวตารางของแฟ้มที่ใช้แบบนี้ (แฟ้มครั้งต่อไปหัวตรงกัน = ใช้แบบนี้เลย) */
  header_signature: Gen<string | null>;
  /** จับคู่ได้เมื่อวันที่ห่างกันไม่เกินกี่วัน (ค่าเริ่มต้น ±3 วัน) */
  match_days: Gen<number>;
  /** ยืนยันคู่ที่ยอดตรง 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง ให้อัตโนมัติ (คู่อื่นผู้ใช้ติ๊กยืนยันเอง) */
  auto_accept: Gen<boolean>;
  /** เทียบยอดรวมรายวัน: บัญชีลงยอดรวมของวัน ธนาคารมีหลายรายการ → รวมรายการธนาคารที่ยังไม่จับคู่ของวันเดียวกัน (เงินเข้าหรือเงินออก) เทียบกับยอดในบัญชี (เสนอให้ติ๊กยืนยัน · เจ้าของ 15/12/2569) */
  match_daily_total: Gen<boolean>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แฟ้ม Bank statement ที่นำเข้า (ชื่อแฟ้ม ช่วงวันที่ จำนวนแถว ยอดยกมา/คงเหลือ ผู้นำเข้า) */
export interface FinBankStatementImportTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** ชื่อแฟ้ม */
  file_name: string;
  /** ที่มา: EXCEL (Excel/CSV) · PDF · AI (ระยะถัดไป) */
  source: Gen<string>;
  /** ช่วงวันที่ของใบแจ้งยอด: ตั้งแต่ */
  period_from: string;
  /** ช่วงวันที่ของใบแจ้งยอด: ถึง */
  period_to: string;
  /** จำนวนรายการในแฟ้ม */
  row_count: Gen<number>;
  /** จำนวนรายการที่นำเข้า */
  imported_count: Gen<number>;
  /** จำนวนรายการซ้ำที่ข้าม (นำเข้าแล้วก่อนหน้า) */
  duplicate_count: Gen<number>;
  /** จำนวนแถวที่ยอดคงเหลือไม่ต่อเนื่อง (ยอดก่อนหน้า + ฝาก − ถอน ≠ คงเหลือ) */
  balance_errors: Gen<number>;
  /** ยอดยกมาตามแฟ้ม */
  opening_balance: Gen<string | null>;
  /** ยอดคงเหลือสุดท้ายตามแฟ้ม */
  closing_balance: Gen<string | null>;
  /** การจับคู่คอลัมน์ที่ใช้ตอนนำเข้า */
  mapping: Gen<unknown | null>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดมาตรฐานของ Bank statement (ทุกแหล่งแปลงเป็นแบบนี้) — คำอธิบายเก็บตามธนาคารทุกตัวอักษร */
export interface FinBankStatementLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** แฟ้มที่นำเข้า */
  import_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** ลำดับในแฟ้ม (เรียงตามเวลา) */
  line_no: number;
  /** แถวในแฟ้มต้นฉบับ */
  file_row: Gen<number | null>;
  /** วันที่รายการ */
  txn_date: string;
  /** เวลา (ถ้ามี) hh:mm[:ss] */
  txn_time: Gen<string | null>;
  /** รายการ/รายละเอียดตามธนาคาร (เก็บตามต้นฉบับ) */
  description: Gen<string>;
  /** ประเภทมาตรฐาน (BANK_TXN_TYPES): CASH_DEP CASH_WD TRF_SAME TRF_OTHER PROMPTPAY QR FX_IN CHQ_IN CHQ_OUT FEE INTEREST WHT_INT AUTO_DEBIT OWN_TRF OTHER */
  txn_type: Gen<string>;
  /** ที่มาของประเภท: R = กฎของบริษัท · K = คำทั่วไป · O = เลขบัญชีของบริษัท · M = ผู้ใช้เลือก · D = ไม่รู้ (อื่น ๆ) */
  type_source: Gen<string>;
  /** กฎที่จัดประเภท */
  rule_id: Gen<string | null>;
  /** รวมยอดรายวันก่อนจับคู่ (QR/KShop/แม่มณี/wallet หรือกฎที่ติ๊ก) */
  group_daily: Gen<boolean>;
  /** ผู้โอน/ผู้รับ (ถ้าแฟ้มมี) */
  counterparty: Gen<string | null>;
  /** เลขที่อ้างอิง/เลขที่เช็ค */
  reference: Gen<string | null>;
  /** ถอน/เงินออก */
  withdrawal: Gen<string>;
  /** ฝาก/เงินเข้า */
  deposit: Gen<string>;
  /** ยอดคงเหลือตามธนาคาร */
  balance: Gen<string | null>;
  /** SHA-256 ของ วันที่|เวลา|รายการ|ถอน|ฝาก|คงเหลือ#ลำดับซ้ำในแฟ้ม — กันนำเข้าซ้ำ */
  line_hash: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กฎจัดประเภทรายการธนาคารของบริษัท (ข้อความ ช่วงยอด เงินเข้า/ออก → ประเภท บัญชีที่เสนอ รวมยอดรายวัน) */
export interface FinBankRuleTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ใช้กับบัญชีเงินฝากนี้ (ว่าง = ทุกบัญชี) */
  bank_account_id: Gen<string | null>;
  /** ลำดับตรวจ (น้อยก่อน · ตัวแรกที่ตรงชนะ) */
  seq: Gen<number>;
  /** คำอธิบายมีข้อความ (คั่นหลายคำด้วย | = คำใดก็ได้ · ไม่สนช่องว่าง/ตัวพิมพ์) */
  contains: Gen<string | null>;
  /** D = เงินเข้า · W = เงินออก · ว่าง = ทั้งสองทาง */
  direction: Gen<string | null>;
  /** ยอดตั้งแต่ */
  amount_min: Gen<string | null>;
  /** ยอดไม่เกิน */
  amount_max: Gen<string | null>;
  /** ประเภทมาตรฐาน */
  txn_type: string;
  /** บัญชีที่เสนอในใบสำคัญ (ค่าธรรมเนียม ดอกเบี้ย ฯลฯ) */
  gl_account_id: Gen<string | null>;
  /** รวมยอดรายวันก่อนจับคู่ */
  group_daily: Gen<boolean>;
  /** A = ใช้ · I = เลิกใช้ */
  status: Gen<string>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การจับคู่ รายการธนาคาร ↔ บรรทัดบัญชีเงินฝาก (ยกเลิก = ลบแบบ soft · วันกระทบยอดของบรรทัดบัญชีกลับเป็นว่าง) */
export interface FinBankMatchTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชีเงินฝาก */
  bank_account_id: string;
  /** exact = ยอดตรง 1:1 · cheque = เลขที่เช็ค · group = หลายรายการธนาคาร:1 · split = 1:หลายใบสำคัญ · manual = จับคู่เอง */
  kind: string;
  /** high / medium / low (จับคู่เอง = ว่าง) */
  confidence: Gen<string | null>;
  /** ระบบยืนยันให้อัตโนมัติ (คู่ 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง) */
  auto: Gen<boolean>;
  /** วันที่กระทบยอด = วันที่รายการธนาคารล่าสุดในคู่ (ตั้งเป็น gl_journal_line.bank_cleared_date) */
  cleared_date: string;
  /** ยอดรวมฝั่งธนาคาร (+ เข้า − ออก) */
  stmt_amount: string;
  /** ยอดรวมฝั่งบัญชี (เดบิต − เครดิต) */
  book_amount: string;
  /** ผลต่าง (ธนาคาร − บัญชี) — ไม่เป็น 0 ได้เฉพาะจับคู่เองพร้อมเหตุผล */
  difference: Gen<string>;
  /** เหตุผลเมื่อยอดสองฝั่งไม่เท่ากัน */
  reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดในการจับคู่ (หนึ่งแถว = รายการธนาคารหนึ่งรายการ หรือบรรทัดบัญชีหนึ่งบรรทัด) */
export interface FinBankMatchLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** การจับคู่ */
  match_id: string;
  /** รายการธนาคาร */
  statement_line_id: Gen<string | null>;
  /** บรรทัดบัญชีเงินฝากในใบสำคัญ */
  gl_line_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** งบประมาณรายงวด */
export interface GlBudgetTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** บัญชี */
  account_id: string;
  /** แผนก */
  department_id: Gen<string | null>;
  /** งวด */
  period_id: string;
  /** งบประมาณ */
  amount: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดปีที่แล้วที่ป้อนเอง (คู่มือบทที่ 15 S-GL-16) — ใช้กับปีที่ไม่มีใบสำคัญในระบบ (เริ่มใช้กลางปี/ย้ายจากโปรแกรมอื่น) สำหรับงบเปรียบเทียบเท่านั้น ไม่ยกไปปีถัดไป */
export interface GlPriorYearBalanceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ปีบัญชีที่ป้อนยอด */
  fiscal_year_id: string;
  /** บัญชี */
  account_id: string;
  /** แผนก */
  department_id: Gen<string | null>;
  /** 0 = ยอดยกมาต้นปี, 1–12 = งวด */
  period_no: number;
  /** เดบิต */
  debit: Gen<string>;
  /** เครดิต */
  credit: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** แบบงบการเงินที่ผู้ใช้สร้าง */
export interface GlFsReportTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสงบ */
  code: string;
  /** ชื่องบ */
  name: string;
  /** หัวรายงาน 4 บรรทัด */
  header_lines: Gen<unknown | null>;
  /** นิยามคอลัมน์ ≤18 (หัว สูตร BAL/PTD/BAL LY แผนก %) */
  columns: Gen<unknown | null>;
  /** ชุดบรรทัด */
  line_set_code: Gen<string | null>;
  /** รูปแบบตัวเลข */
  number_format: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดของงบการเงิน */
export interface GlFsLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ชุดบรรทัด */
  line_set_code: string;
  /** เลขบรรทัด */
  line_no: number;
  /** A/C=บัญชี VAR=ตัวแปร ---=เส้น TXT=ข้อความ */
  data_type: string;
  /** ช่วงบัญชี/ตัวแปร */
  source: Gen<string | null>;
  /** + เฉพาะยอดบวก − เฉพาะยอดลบ */
  sign_filter: Gen<string | null>;
  /** คำอธิบาย */
  description_th: Gen<string | null>;
  /** คำอธิบายอังกฤษ */
  description_en: Gen<string | null>;
  /** Z=ไม่พิมพ์ถ้าศูนย์ N=ไม่พิมพ์ */
  print_condition: Gen<string | null>;
  /** สะสมเข้าตัวแปร A–E (+/−/0) */
  accumulate: Gen<unknown | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนภาษีซื้อ/ภาษีขาย (รายงานภาษี ภ.พ.30) */
export interface TaxVatEntryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** P=ภาษีซื้อ S=ภาษีขาย R=ภ.พ.36 (ภาษีที่นำส่งแทนผู้ให้บริการต่างประเทศ — เครดิตเป็นภาษีซื้อเดือนถัดไป) */
  vat_kind: string;
  /** เอกสารต้นทาง */
  header_id: Gen<string | null>;
  /** ใบสำคัญต้นทาง (บันทึกผ่าน JV/เงินสดย่อย) */
  journal_id: Gen<string | null>;
  /** สาขาที่ยื่น */
  branch_id: Gen<string | null>;
  /** เลขที่เอกสารภายใน */
  doc_no: string;
  /** วันที่เอกสารภายใน */
  doc_date: string;
  /** เลขที่ใบกำกับภาษี */
  tax_invoice_no: Gen<string | null>;
  /** วันที่ใบกำกับภาษี */
  tax_invoice_date: string;
  /** งวดภาษีที่ยื่น */
  vat_period_id: string;
  /** ยื่นเพิ่มเติม/ใบกำกับมาช้า */
  is_late: Gen<boolean>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** คำอธิบาย */
  description: Gen<string | null>;
  /** ชื่อผู้ขาย/ผู้ซื้อ */
  party_name: Gen<string | null>;
  /** เลขผู้เสียภาษี */
  party_tax_id: Gen<string | null>;
  /** สาขา */
  party_tax_branch_no: Gen<string | null>;
  /** มูลค่าสินค้า/บริการ */
  base_amount: Gen<string>;
  /** ภาษี */
  vat_amount: Gen<string>;
  /** มูลค่าอัตรา 0% (ข้อมูลที่ย้ายจาก Express รวมยอดยกเว้น) */
  zero_rate_amount: Gen<string>;
  /** มูลค่าที่ได้รับยกเว้น VAT (ภ.พ.30 ข้อ 3) */
  exempt_amount: Gen<string>;
  /** มูลค่าภาษีซื้อที่ขอคืนไม่ได้ */
  nonclaim_base: Gen<string>;
  /** ภาษีซื้อที่ขอคืนไม่ได้ */
  nonclaim_vat: Gen<string>;
  /** บันทึกเองในระบบภาษี */
  is_manual: Gen<boolean>;
  /** ถูกแก้ไขในระบบภาษี */
  is_modified: Gen<boolean>;
  /** N=ปกติ C=ยกเลิก */
  doc_status: Gen<string>;
  /** หมายเหตุ */
  remark: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนภาษีหัก ณ ที่จ่าย / หนังสือรับรอง 50 ทวิ */
export interface TaxWhtEntryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 Z03/Z53=ถูกหัก */
  form_type: string;
  /** เอกสารต้นทาง (PS OE AE …) */
  header_id: Gen<string | null>;
  /** สาขาที่ยื่น */
  branch_id: Gen<string | null>;
  /** เลขที่หนังสือรับรอง */
  certificate_no: Gen<string | null>;
  /** วันที่หัก/ออกหนังสือ */
  certificate_date: string;
  /** เดือนภาษีที่ยื่น */
  tax_period_id: string;
  /** ยื่นเพิ่มเติม */
  is_late: Gen<boolean>;
  /** ผู้ถูกหัก */
  supplier_id: Gen<string | null>;
  /** ผู้หัก (กรณีถูกหัก) */
  customer_id: Gen<string | null>;
  /** ชื่อ (snapshot) */
  payee_name: string;
  /** ที่อยู่ (snapshot) */
  payee_address: Gen<string | null>;
  /** เลขผู้เสียภาษี */
  payee_tax_id: Gen<string | null>;
  /** สาขา */
  payee_tax_branch_no: Gen<string | null>;
  /** ประเภทเงินได้ */
  income_type: Gen<string | null>;
  /** จำนวนเงินที่จ่าย */
  paid_amount: string;
  /** อัตรา % */
  rate: string;
  /** ภาษีที่หัก */
  tax_amount: string;
  /** 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว */
  condition: Gen<string | null>;
  /** เงินสมทบประกันสังคม */
  social_security_amount: Gen<string | null>;
  /** เงินสะสมกองทุนสำรองเลี้ยงชีพ */
  provident_fund_amount: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** จำนวนครั้งที่พิมพ์ */
  print_count: Gen<number>;
  /** N=ปกติ C=ยกเลิก */
  doc_status: Gen<string>;
  /** ใบสำคัญที่ป้อนรายการนี้ (สมุดรายวัน แท็บภาษีหัก ณ ที่จ่าย) */
  journal_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ติดตามการยื่นภาษี (เจ้าของ 10/12/2569) — ยอดที่ยื่นกรมสรรพากรจริงของแต่ละเดือน/สาขา ภ.พ.30 ภ.พ.36 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53 · ไม่ลงบัญชี (ผู้ใช้บันทึกเอกสารจ่ายชำระเอง) · ใช้เทียบกับแฟ้มภาษีและบัญชีแยกประเภท */
export interface TaxFilingTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** PP30 PP36 PND1 PND3 PND53 */
  form: string;
  /** เดือนภาษี (วันที่ 1) */
  period: string;
  /** 0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่ */
  filing_no: Gen<number>;
  /** สาขาที่ยื่น (ว่าง = ยื่นรวมทุกสาขา) */
  branch_id: Gen<string | null>;
  /** วันที่ยื่น */
  filed_date: string;
  /** I=ยื่นทางอินเทอร์เน็ต O=ยื่นที่สำนักงาน */
  channel: Gen<string>;
  /** ภ.พ.30 ยอดขาย (ข้อ 1) · ภ.พ.36 ค่าบริการ · ภ.ง.ด. เงินได้ที่จ่าย */
  base_amount: Gen<string>;
  /** ภ.พ.30 ภาษีขาย (ข้อ 5) */
  output_vat: Gen<string>;
  /** ภ.พ.30 ภาษีซื้อ (ข้อ 7) */
  input_vat: Gen<string>;
  /** ภ.พ.30 ภาษีชำระเกินยกมา (ข้อ 10) */
  carry_amount: Gen<string>;
  /** ภาษีที่ต้องชำระ (ภ.พ.30 ติดลบ = ชำระเกิน) */
  tax_amount: Gen<string>;
  /** จำนวนราย (ภ.ง.ด.) */
  headcount: Gen<number>;
  /** เงินเพิ่ม */
  surcharge: Gen<string>;
  /** เบี้ยปรับ */
  penalty: Gen<string>;
  /** วันที่ชำระ */
  paid_date: Gen<string | null>;
  /** เลขอ้างอิงการยื่นแบบ */
  filing_ref: Gen<string | null>;
  /** เลขที่ใบเสร็จรับเงินของกรมสรรพากร */
  receipt_no: Gen<string | null>;
  /** เลขที่เอกสารจ่ายชำระในบัญชี (ผู้ใช้บันทึกเอง) */
  payment_ref: Gen<string | null>;
  /** ภาษีตามแฟ้มภาษีของระบบ ณ วันที่บันทึก (หาสาเหตุเมื่อแฟ้มถูกแก้หลังยื่น) */
  system_tax: Gen<string | null>;
  /** A=ยื่นแล้ว C=ยกเลิก */
  status: Gen<string>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เหตุผลที่ยกเลิก */
  cancel_reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** คำอธิบายมาตรฐาน (เจ้าของ 10/12/2569 "ควรจะมีให้คีย์เป็นข้อความคำอธิบายของแต่ละหน้าจอไว้ เพื่อเรียกใช้ก็พอ ถ้าไม่ได้กำหนดไว้ก็ไม่ต้องเก็บข้อมูล") — ผู้ใช้กำหนดเองต่อหน้าจอ แล้วเลือกใช้ในช่องคำอธิบาย · ไม่เก็บประวัติคำที่คีย์ */
export interface MdStdTextTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** หน้าจอที่ใช้ เช่น GL.JNL.01 = สมุดรายวันเล่ม 01 */
  screen: string;
  /** ข้อความคำอธิบาย */
  text: string;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** กลุ่มบัญชีทรัพย์สิน */
export interface MdAssetAccountGroupTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสกลุ่ม */
  code: string;
  /** ชื่อกลุ่ม */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** บัญชีทรัพย์สิน */
  asset_account_id: Gen<string | null>;
  /** บัญชีค่าเสื่อมราคา */
  depr_expense_account_id: Gen<string | null>;
  /** บัญชีค่าเสื่อมราคาสะสม */
  accum_depr_account_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนทรัพย์สินถาวร */
export interface FaAssetTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสทรัพย์สิน */
  code: string;
  /** ชื่อทรัพย์สิน */
  name_th: string;
  /** ชื่อภาษาอังกฤษ */
  name_en: Gen<string | null>;
  /** หมวดทรัพย์สิน lookup 52 */
  category_code: Gen<string | null>;
  /** กลุ่มบัญชีทรัพย์สิน */
  account_group_id: string;
  /** คิดค่าเสื่อม */
  is_depreciable: Gen<boolean>;
  /** หมายเลขเครื่อง/ทะเบียน */
  serial_no: Gen<string | null>;
  /** แผนก */
  department_id: Gen<string | null>;
  /** สาขาที่ตั้งทรัพย์สิน */
  branch_id: Gen<string | null>;
  /** วันที่ซื้อ */
  purchase_date: string;
  /** ราคาทุน */
  cost: string;
  /** ราคาซาก */
  salvage_value: Gen<string>;
  /** 0=ไม่คิด 1=เส้นตรง 2=ยอดลดลง */
  method: Gen<string>;
  /** วันเริ่มคิดค่าเสื่อม */
  start_date: string;
  /** อายุการใช้งาน (ปี) */
  useful_life_years: Gen<number | null>;
  /** อัตราค่าเสื่อม % */
  rate: Gen<string | null>;
  /** วันที่คิดค่าเสื่อมครบ */
  end_date: Gen<string | null>;
  /** คิดรายเดือน (N=รายปี) */
  depr_monthly: Gen<boolean>;
  /** ค่าเสื่อมสะสมยกมา */
  accum_depr_bf: Gen<string>;
  /** ค่าเสื่อมสะสมยกมา ณ วันที่ (ยอดยกมาครอบคลุมถึงก่อนวันนี้ · ว่าง = ยอดยกมาเป็นศูนย์ เริ่มคิดตั้งแต่วันเริ่มใช้) */
  accum_bf_date: Gen<string | null>;
  /** ค่าเสื่อมที่คำนวณเอง (ตั้งแต่ต้นปีถึงวันที่คำนวณเอง) */
  manual_depr: Gen<string>;
  /** คำนวณเองถึงวันที่ — โปรแกรมคิดต่อจากวันถัดไป */
  manual_depr_to: Gen<string | null>;
  /** วันที่ขาย/ตัดจำหน่าย */
  sold_date: Gen<string | null>;
  /** ราคาขาย */
  sold_amount: Gen<string | null>;
  /** เอกสารขายทรัพย์สิน */
  sold_header_id: Gen<string | null>;
  /** ใบสำคัญที่ซื้อทรัพย์สิน — บันทึกจากหน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569) ใช้หารายการที่ยังไม่ลงทะเบียน */
  source_journal_id: Gen<string | null>;
  /** A=ใช้งาน S=ขาย/ตัดจำหน่าย I=เลิกใช้ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าเสื่อมราคารายงวดของทรัพย์สิน */
export interface FaDepreciationTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ทรัพย์สิน */
  asset_id: string;
  /** งวด */
  period_id: string;
  /** ค่าเสื่อมราคางวดนี้ */
  amount: string;
  /** ใบสำคัญที่ลงค่าเสื่อม */
  journal_id: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการเงินได้/เงินหักของเงินเดือน — รายการของโปรแกรม (system_code) แก้รหัส/ลบ/เลิกใช้ไม่ได้ */
export interface PayItemTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสรายการ เช่น IN001 ES001 */
  code: string;
  /** ชื่อไทย */
  name_th: string;
  /** ชื่ออังกฤษ */
  name_en: Gen<string | null>;
  /** E=เงินได้ D=เงินหัก */
  kind: string;
  /** R=เงินได้ประจำ S=เงินได้ไม่ประจำ N=ไม่คิดภาษี */
  tax_bucket: Gen<string>;
  /** นับเป็นค่าจ้างคิดเงินสมทบประกันสังคม */
  sso_base: Gen<boolean>;
  /** นับเป็นค่าจ้างคิดกองทุนสำรองเลี้ยงชีพ */
  pvd_base: Gen<boolean>;
  /** AMOUNT WAGE HOURS DAYS MINUTES SYSTEM */
  calc: Gen<string>;
  /** ตัวคูณ (OT) พนักงานรายเดือน */
  multiplier: Gen<string | null>;
  /** ตัวคูณ (OT) พนักงานรายวัน/ชั่วโมง */
  multiplier_daily: Gen<string | null>;
  /** 1 หรือ -1 (หักขาดงาน/มาสาย ลดค่าจ้าง) */
  sign: Gen<number>;
  /** บทบาทบัญชี (การเชื่อมต่อบัญชี) เมื่อไม่ได้กำหนดบัญชีเอง */
  gl_role: string;
  /** บัญชีที่ลง (ว่าง = ตามบทบาท) */
  account_id: Gen<string | null>;
  /** WAGE OT HOLIDAY HOLIDAY_OT ABSENCE LATE TAX SSO PVD — รายการของโปรแกรม */
  system_code: Gen<string | null>;
  /** ลำดับแสดง */
  sort_order: Gen<number>;
  /** A=ใช้งาน I=เลิกใช้ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ทะเบียนพนักงาน (ระบบเงินเดือน) */
export interface PayEmployeeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รหัสพนักงาน */
  code: string;
  /** คำนำหน้า */
  title: Gen<string | null>;
  /** ชื่อ */
  first_name: string;
  /** นามสกุล */
  last_name: Gen<string | null>;
  /** ชื่ออังกฤษ */
  first_name_en: Gen<string | null>;
  /** นามสกุลอังกฤษ */
  last_name_en: Gen<string | null>;
  /** ชื่อเล่น */
  nickname: Gen<string | null>;
  /** เลขประจำตัวประชาชน 13 หลัก (= เลขผู้เสียภาษี/เลขประกันสังคม) หรือเลขหนังสือเดินทาง */
  tax_id: Gen<string | null>;
  /** M=ชาย F=หญิง */
  gender: Gen<string | null>;
  /** วันเกิด */
  birth_date: Gen<string | null>;
  /** สัญชาติ */
  nationality: Gen<string | null>;
  /** ที่อยู่ตามทะเบียนบ้าน: เลขที่ */
  reg_house_no: Gen<string | null>;
  /** หมู่ที่ */
  reg_moo: Gen<string | null>;
  /** หมู่บ้าน */
  reg_village: Gen<string | null>;
  /** อาคาร */
  reg_building: Gen<string | null>;
  /** ซอย */
  reg_soi: Gen<string | null>;
  /** ถนน */
  reg_road: Gen<string | null>;
  /** ตำบล/แขวง */
  reg_subdistrict: Gen<string | null>;
  /** อำเภอ/เขต */
  reg_district: Gen<string | null>;
  /** จังหวัด */
  reg_province: Gen<string | null>;
  /** รหัสไปรษณีย์ */
  reg_postcode: Gen<string | null>;
  /** ตำบล/แขวง ตามทะเบียนบ้าน รหัส 6 หลักกรมการปกครอง (เลือกจากรายการ/รหัสไปรษณีย์ — ชื่อตำบล อำเภอ จังหวัดเติมให้) */
  reg_geo_code: Gen<string | null>;
  /** ที่อยู่ปัจจุบัน (ว่าง = ตามทะเบียนบ้าน) */
  current_address: Gen<string | null>;
  /** โทรศัพท์ */
  phone: Gen<string | null>;
  /** อีเมล */
  email: Gen<string | null>;
  /** แผนก (ลงบัญชีค่าใช้จ่ายตามแผนก) */
  department_id: Gen<string | null>;
  /** สาขาที่สังกัด (ว่าง = สำนักงานใหญ่) */
  branch_id: Gen<string | null>;
  /** ตำแหน่ง */
  position: Gen<string | null>;
  /** ประเภทพนักงาน เช่น ประจำ รายวัน ทดลองงาน */
  employee_type: Gen<string | null>;
  /** วันเริ่มงาน */
  hire_date: string;
  /** วันที่ออก (วันทำงานวันสุดท้าย) */
  end_date: Gen<string | null>;
  /** สาเหตุที่ออก */
  end_reason: Gen<string | null>;
  /** M=รายเดือน D=รายวัน H=รายชั่วโมง (ตามประวัติค่าจ้างล่าสุด) */
  wage_type: Gen<string>;
  /** B=โอนเข้าบัญชี C=เงินสด */
  pay_method: Gen<string>;
  /** ธนาคารที่รับเงินเดือน */
  bank_id: Gen<string | null>;
  /** เลขที่บัญชีธนาคาร */
  bank_account_no: Gen<string | null>;
  /** ชื่อบัญชี */
  bank_account_name: Gen<string | null>;
  /** W=หัก ณ ที่จ่าย O=บริษัทออกให้ครั้งเดียว F=ออกให้ตลอดไป N=ไม่หักภาษี */
  tax_bearer: Gen<string>;
  /** เป็นผู้ประกันตน ม.33 */
  sso_insured: Gen<boolean>;
  /** สถานพยาบาลประกันสังคม */
  sso_hospital: Gen<string | null>;
  /** เป็นสมาชิกกองทุนสำรองเลี้ยงชีพ */
  pvd_member: Gen<boolean>;
  /** วันที่เข้ากองทุน */
  pvd_join_date: Gen<string | null>;
  /** อัตราเงินสะสม (ลูกจ้าง) % */
  pvd_employee_rate: Gen<string>;
  /** อัตราเงินสมทบ (นายจ้าง) % */
  pvd_employer_rate: Gen<string>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** A=ใช้งาน I=เลิกใช้ */
  status: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ประวัติค่าจ้างของพนักงาน (อัตราที่มีผลตั้งแต่วันที่) */
export interface PaySalaryTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงาน */
  employee_id: string;
  /** มีผลตั้งแต่ */
  effective_from: string;
  /** M=รายเดือน D=รายวัน H=รายชั่วโมง */
  wage_type: string;
  /** อัตราค่าจ้าง (บาทต่อเดือน/วัน/ชั่วโมง) */
  rate: string;
  /** เหตุผล เช่น เริ่มงาน ปรับประจำปี */
  reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ค่าลดหย่อนภาษีของพนักงานรายปี */
export interface PayAllowanceTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงาน */
  employee_id: string;
  /** ปีภาษี (ค.ศ.) */
  tax_year: number;
  /** รหัสค่าลดหย่อน → ติ๊ก/จำนวนคน/จำนวนเงิน (รหัสตาม PayrollTaxRules.allowances) */
  allowance_values: Gen<unknown>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการประจำของพนักงาน (เงินได้/เงินหักทุกงวด) */
export interface PayRecurringTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงาน */
  employee_id: string;
  /** รายการ (เฉพาะแบบจำนวนเงิน) */
  item_id: string;
  /** จำนวนเงินต่องวด */
  amount: string;
  /** ตั้งแต่เดือน (วันที่ 1) */
  from_month: string;
  /** ถึงเดือน (ว่าง = ไม่มีกำหนด) */
  to_month: Gen<string | null>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดสะสมยกมาต้นปีของพนักงาน (เริ่มใช้โปรแกรมกลางปี) */
export interface PayYtdOpeningTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงาน */
  employee_id: string;
  /** ปีภาษี (ค.ศ.) */
  tax_year: number;
  /** ยอดถึงสิ้นเดือนที่ (1–12) */
  through_month: number;
  /** เงินได้ประจำที่จ่ายแล้ว */
  regular: Gen<string>;
  /** เงินได้ไม่ประจำที่จ่ายแล้ว */
  special: Gen<string>;
  /** ภาษีที่หักแล้วทั้งหมด */
  tax: Gen<string>;
  /** ภาษีของเงินได้ไม่ประจำ (ส่วนหนึ่งของภาษีที่หักแล้ว) */
  special_tax: Gen<string>;
  /** เงินสมทบประกันสังคม (ลูกจ้าง) */
  sso: Gen<string>;
  /** เงินสะสมกองทุนสำรองเลี้ยงชีพ (ลูกจ้าง) */
  pvd: Gen<string>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** อัตราภาษีเงินได้/ประกันสังคมที่บริษัทกำหนดแทนค่าตามกฎหมายในโปรแกรม */
export interface PayLawTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** TAX=ภาษีรายปี SSO=อัตราประกันสังคม */
  kind: string;
  /** TAX = 1 ม.ค. ของปีภาษี · SSO = วันที่มีผล */
  effective_from: string;
  /** กฎ (PayrollTaxRules หรือ SsoRate) */
  rules: unknown;
  /** หมายเหตุ เช่น ประกาศที่อ้างอิง */
  note: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รอบเงินเดือน — บันทึก = ออกเลขที่และลงบัญชีตั้งค้างจ่ายทันที · จ่าย = ใบสำคัญจ่าย */
export interface PayRunTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เลขที่ (PYปปดดนนนน — ออกตอนบันทึกครั้งแรก) */
  doc_no: Gen<string | null>;
  /** R=รอบปกติ B=รอบเพิ่มเติม/โบนัส */
  run_type: Gen<string>;
  /** สาขา (ว่าง = สำนักงานใหญ่) — พนักงานของสาขานี้ */
  branch_id: Gen<string | null>;
  /** งวดตั้งแต่ */
  period_from: string;
  /** งวดถึง */
  period_to: string;
  /** วันที่จ่าย (= เดือนภาษี ภ.ง.ด.1 / ประกันสังคม) */
  pay_date: string;
  /** เดือนภาษี (วันที่ 1 ของเดือนที่จ่าย) */
  tax_month: string;
  /** D=ร่าง N=บันทึกแล้ว (ลงบัญชี) P=จ่ายแล้ว C=ยกเลิก */
  status: Gen<string>;
  /** ใบสำคัญตั้งค้างจ่าย */
  journal_id: Gen<string | null>;
  /** ใบสำคัญจ่ายเงินเดือน */
  pay_journal_id: Gen<string | null>;
  /** บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก) */
  pay_account_id: Gen<string | null>;
  /** วันที่จ่ายจริง */
  paid_date: Gen<string | null>;
  /** จำนวนพนักงาน */
  headcount: Gen<number>;
  /** รวมเงินได้ */
  total_gross: Gen<string>;
  /** รวมภาษี (รวมที่บริษัทออกให้) */
  total_tax: Gen<string>;
  /** ประกันสังคมลูกจ้าง */
  total_sso_ee: Gen<string>;
  /** ประกันสังคมนายจ้าง */
  total_sso_er: Gen<string>;
  /** กองทุนสำรองฯ ลูกจ้าง */
  total_pvd_ee: Gen<string>;
  /** กองทุนสำรองฯ นายจ้าง */
  total_pvd_er: Gen<string>;
  /** รวมเงินหักอื่น */
  total_deductions: Gen<string>;
  /** รวมจ่ายสุทธิ */
  total_net: Gen<string>;
  /** เวลาคำนวณล่าสุด */
  calculated_at: Gen<string | null>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เหตุผลที่ยกเลิก */
  cancel_reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** พนักงานในรอบเงินเดือน (ยอดที่คำนวณ) */
export interface PayRunEmployeeTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รอบเงินเดือน */
  run_id: string;
  /** พนักงาน */
  employee_id: string;
  /** แผนก ณ วันคำนวณ */
  department_id: Gen<string | null>;
  /** ประเภทค่าจ้าง ณ วันคำนวณ */
  wage_type: Gen<string>;
  /** ผู้รับภาระภาษี ณ วันคำนวณ */
  tax_bearer: Gen<string>;
  /** จำนวนวันทำงาน (รายวัน) */
  work_days: Gen<string | null>;
  /** จำนวนชั่วโมงทำงาน (รายชั่วโมง) */
  work_hours: Gen<string | null>;
  /** เงินเดือนที่ป้อนเอง (ว่าง = ตามประวัติค่าจ้าง) */
  salary_manual: Gen<string | null>;
  /** เหตุผลที่ป้อนเงินเดือนเอง */
  salary_manual_reason: Gen<string | null>;
  /** ภาษีที่ป้อนเอง (ว่าง = คำนวณ) */
  tax_manual: Gen<string | null>;
  /** เงินได้ประจำ */
  regular: Gen<string>;
  /** เงินได้ไม่ประจำ */
  special: Gen<string>;
  /** เงินที่ไม่ต้องเสียภาษี */
  non_taxable: Gen<string>;
  /** รวมเงินได้ */
  gross: Gen<string>;
  /** ค่าจ้างที่คิดประกันสังคม */
  sso_wage: Gen<string>;
  /** ประกันสังคมลูกจ้าง */
  sso_ee: Gen<string>;
  /** ประกันสังคมนายจ้าง */
  sso_er: Gen<string>;
  /** ค่าจ้างที่คิดกองทุนสำรองฯ */
  pvd_base: Gen<string>;
  /** กองทุนสำรองฯ ลูกจ้าง */
  pvd_ee: Gen<string>;
  /** กองทุนสำรองฯ นายจ้าง */
  pvd_er: Gen<string>;
  /** ภาษีของรอบนี้ (รวมที่บริษัทออกให้) */
  tax: Gen<string>;
  /** ภาษีส่วนของเงินได้ไม่ประจำ */
  tax_special: Gen<string>;
  /** ภาษีที่บริษัทออกให้ */
  employer_paid_tax: Gen<string>;
  /** เงินหักอื่น */
  other_deductions: Gen<string>;
  /** จ่ายสุทธิ */
  net_pay: Gen<string>;
  /** ที่มาของภาษี (ภาษีคำนวณอย่างไร) */
  tax_calc: Gen<unknown | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บรรทัดเงินได้/เงินหักของพนักงานในรอบเงินเดือน */
export interface PayRunLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รอบเงินเดือน */
  run_id: string;
  /** พนักงานในรอบ */
  run_employee_id: string;
  /** รายการ */
  item_id: string;
  /** จำนวน (ชั่วโมง/วัน/นาที) */
  qty: Gen<string | null>;
  /** อัตราต่อหน่วย */
  rate: Gen<string | null>;
  /** ตัวคูณ */
  multiplier: Gen<string | null>;
  /** จำนวนเงิน (บวกเสมอ — ทิศตามรายการ) */
  amount: string;
  /** WAGE RECUR MANUAL IMPORT SYSTEM COMMISSION (ค่าคอมฯ ค้างจ่ายที่ดึงเข้ารอบ — ลงบัญชีตัดค่าคอมฯ ค้างจ่าย HANDOFF 230) */
  source: string;
  /** พนักงานขายของค่าคอมฯ ที่จ่ายในบรรทัดนี้ (source COMMISSION) */
  salesperson_id: Gen<string | null>;
  /** ที่มา เช่น 16 วัน × 30000 ÷ 30 */
  note: Gen<string | null>;
  /** ลำดับ */
  sort_order: Gen<number>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** เลขที่หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) ประจำปีของพนักงาน — ออกครั้งเดียวเก็บถาวร (ยอดคำนวณสดจากรอบเงินเดือนที่บันทึกแล้ว) */
export interface PayWhtCertTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** พนักงาน */
  employee_id: string;
  /** ปีภาษี (ค.ศ.) */
  tax_year: number;
  /** เล่มที่ (ปี พ.ศ. ที่ออก) */
  book_no: string;
  /** เลขที่ (ลำดับในเล่ม) */
  run_no: number;
  /** วันที่ออก (31 ธ.ค. หรือวันที่ออกจากงาน) */
  issue_date: string;
  /** จำนวนครั้งที่พิมพ์ */
  print_count: Gen<number>;
  /** พิมพ์ล่าสุด */
  last_printed_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** การยื่นแบบ/นำส่งของระบบเงินเดือน (ภ.ง.ด.1 ภ.ง.ด.1ก ประกันสังคม กองทุนสำรองเลี้ยงชีพ) — นำส่งเงิน = ใบสำคัญจ่าย · ยื่น ภ.ง.ด.1/ประกันสังคมแล้วรอบเงินเดือนของเดือนนั้นแก้ไม่ได้ */
export interface PayFilingTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** PND1 PND1A SSO PVD */
  form: string;
  /** เดือนภาษี (วันที่ 1) · ภ.ง.ด.1ก = 1 ม.ค. ของปี */
  period: string;
  /** 0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่ */
  filing_no: Gen<number>;
  /** สาขาที่ยื่น (ว่าง = รวมทุกสาขา) */
  branch_id: Gen<string | null>;
  /** จำนวนราย */
  headcount: Gen<number>;
  /** เงินได้/ค่าจ้างรวม */
  base_amount: Gen<string>;
  /** ภาษี/เงินสมทบที่นำส่ง */
  amount: Gen<string>;
  /** เงินเพิ่ม/ค่าปรับ */
  surcharge: Gen<string>;
  /** วันที่ยื่น/นำส่ง */
  filed_date: string;
  /** เลขที่ใบเสร็จ/เลขอ้างอิงการยื่น */
  receipt_no: Gen<string | null>;
  /** บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก) */
  pay_account_id: Gen<string | null>;
  /** บัญชีค่าใช้จ่ายเงินเพิ่ม/ค่าปรับ */
  surcharge_account_id: Gen<string | null>;
  /** ใบสำคัญนำส่ง */
  journal_id: Gen<string | null>;
  /** A=ยื่นแล้ว C=ยกเลิก */
  status: Gen<string>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เหตุผลที่ยกเลิก */
  cancel_reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รอบค่าคอมมิชชั่น (HANDOFF 230) — บันทึก = ลงบัญชีตั้งค้างจ่ายทันที (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย แยกบรรทัดตามพนักงานขาย) · ยกเลิก = ใบสำคัญถูกยกเลิก รายการขายกลับไปคิดได้ใหม่ */
export interface DocCommissionRunTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** เลขที่ (CMปปดดนนนน) */
  doc_no: string;
  /** งวดตั้งแต่ */
  date_from: string;
  /** งวดถึง */
  date_to: string;
  /** วันที่ใบสำคัญตั้งค้างจ่าย */
  accrual_date: string;
  /** N=บันทึกแล้ว (ลงบัญชี) C=ยกเลิก */
  status: Gen<string>;
  /** ใบสำคัญตั้งค้างจ่าย */
  journal_id: Gen<string | null>;
  /** บัญชีค่าคอมมิชชั่น (เดบิต) */
  expense_account_id: Gen<string | null>;
  /** บัญชีค่าคอมมิชชั่นค้างจ่าย (เครดิต) */
  payable_account_id: Gen<string | null>;
  /** จำนวนพนักงานขาย */
  salesperson_count: Gen<number>;
  /** รวมค่าคอมฯ ตั้งค้างจ่าย */
  total_commission: Gen<string>;
  /** หมายเหตุ */
  note: Gen<string | null>;
  /** เหตุผลที่ยกเลิก */
  cancel_reason: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** ยอดค่าคอมมิชชั่นของพนักงานขายในรอบ */
export interface DocCommissionRunPersonTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รอบค่าคอมมิชชั่น */
  run_id: string;
  /** พนักงานขาย */
  salesperson_id: string;
  /** แบบค่าคอมฯ ณ วันคำนวณ (รหัส ชื่อ ฐาน ขั้นบันได) */
  scheme: Gen<unknown | null>;
  /** เป้าการขายของงวด */
  target_amount: Gen<string | null>;
  /** ฐานรวม (ยอดขาย/กำไรขั้นต้น/จำนวน) */
  base_total: Gen<string>;
  /** อัตราของขั้นที่ถึง (ขั้นบันได) */
  tier_rate: Gen<string | null>;
  /** ค่าคอมฯ ของงวด (รวมรายการ) */
  commission: Gen<string>;
  /** ยอดติดลบยกมาจากรอบก่อน (ลดหนี้มากกว่าค่าคอมฯ) */
  carry_in: Gen<string>;
  /** ตั้งค้างจ่าย (ค่าคอมฯ + ยอดยกมา ถ้าไม่ติดลบ) */
  accrued: Gen<string>;
  /** ยอดติดลบยกไปรอบหน้า */
  carry_out: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** รายการที่คิดค่าคอมมิชชั่นในรอบ — รายการขาย/รับชำระที่อยู่ในรอบที่ยังไม่ยกเลิกไม่ถูกคิดซ้ำ */
export interface DocCommissionLineTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** รอบค่าคอมมิชชั่น */
  run_id: string;
  /** พนักงานขายในรอบ */
  run_person_id: string;
  /** พนักงานขาย */
  salesperson_id: string;
  /** I=บิล/ลดหนี้ ตามวันที่เอกสาร S=รับชำระ/ตัดหนี้ D=มัดจำที่หักในบิล */
  source_kind: string;
  /** เอกสารขาย (IV HS DR CN) */
  header_id: string;
  /** บรรทัดเอกสารขาย */
  doc_line_id: string;
  /** การตัดชำระ (เกณฑ์เก็บเงินได้) */
  settlement_id: Gen<string | null>;
  /** ใบเสร็จ/เอกสารรับชำระ */
  payment_header_id: Gen<string | null>;
  /** วันที่ที่นับเข้างวด */
  event_date: string;
  /** ลูกค้า */
  customer_id: Gen<string | null>;
  /** สินค้า */
  item_id: Gen<string | null>;
  /** สัดส่วนของบรรทัดที่นับ (เกณฑ์เก็บเงินได้ = ยอดรับชำระ ÷ ยอดบิล) */
  share: Gen<string>;
  /** จำนวน (ติดลบ = ลดหนี้) */
  qty: Gen<string>;
  /** ยอดขายก่อน VAT (ติดลบ = ลดหนี้) */
  sales_amount: Gen<string>;
  /** ต้นทุนขาย */
  cost_amount: Gen<string>;
  /** ฐานที่คิด */
  base_amount: Gen<string>;
  /** อัตรา */
  rate: Gen<string | null>;
  /** ที่มาของอัตรา (อัตราพื้นฐาน ขั้นที่ n สินค้า หมวด ลูกค้า) */
  rate_source: Gen<string | null>;
  /** ค่าคอมฯ */
  commission: Gen<string>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
/** บันทึกการเปลี่ยนแปลงบนเซิร์ฟเวอร์ (ใช้ให้เครื่องลูกดึงเฉพาะส่วนที่เปลี่ยน) */
export interface SyncChangeLogTable {
  /** ลำดับเพิ่มขึ้นเรื่อยๆ (PK) — เครื่องลูกจำค่าล่าสุดที่ดึงแล้ว */
  seq: Gen<number>;
  /** บริษัท */
  company_id: string;
  /** สาขา (ใช้กรองว่าเครื่องไหนต้องได้รับ) */
  branch_id: Gen<string | null>;
  /** ตาราง */
  table_name: string;
  /** แถว */
  row_id: string;
  /** U=insert/update D=delete(soft) */
  op: string;
  /** เวอร์ชันของแถว */
  row_version: number;
  /** เวลา */
  changed_at: Gen<string>;
  /** เครื่องที่ส่งการเปลี่ยนแปลงมา (ไม่ต้องส่งกลับเครื่องเดิม) */
  origin_device_id: Gen<string | null>;
}
/** รายการที่เครื่องลูกส่งขึ้นมา (กันประมวลผลซ้ำด้วย idempotency key) */
export interface SyncInboxTable {
  /** = sync_outbox.id ของเครื่องลูก (PK) */
  idempotency_key: string;
  /** บริษัท */
  company_id: string;
  /** เครื่อง */
  device_id: string;
  /** เวลาที่รับ */
  received_at: Gen<string>;
  /** ตาราง */
  table_name: string;
  /** แถว */
  row_id: string;
  /** APPLIED REJECTED CONFLICT */
  result: string;
  /** เหตุผลถ้าไม่สำเร็จ */
  message: Gen<string | null>;
}
/** ความขัดแย้งที่ต้องให้คนตัดสิน */
export interface SyncConflictTable {
  /** รหัสแถว UUIDv7 (สร้างได้ทั้งบนเซิร์ฟเวอร์และเครื่องลูกโดยไม่ชนกัน) */
  id: Gen<string>;
  /** บริษัท */
  company_id: string;
  /** ตาราง */
  table_name: string;
  /** แถว */
  row_id: string;
  /** เครื่องที่ส่งค่าที่ขัดแย้ง */
  device_id: Gen<string | null>;
  /** เวอร์ชันบนเซิร์ฟเวอร์ */
  server_version: Gen<number | null>;
  /** เวอร์ชันที่เครื่องลูกแก้มาจาก */
  client_version: Gen<number | null>;
  /** ค่าที่เครื่องลูกส่งมา */
  client_payload: unknown;
  /** VERSION_MISMATCH PERIOD_LOCKED NEGATIVE_STOCK CREDIT_LIMIT DUPLICATE_NO PERMISSION */
  reason: string;
  /** KEEP_SERVER KEEP_CLIENT MERGED */
  resolution: Gen<string | null>;
  /** ผู้ตัดสิน */
  resolved_by: Gen<string | null>;
  /** เวลาที่ตัดสิน */
  resolved_at: Gen<string | null>;
  /** เวลาสร้าง */
  created_at: Gen<string>;
  /** ผู้สร้าง */
  created_by: Gen<string | null>;
  /** เวลาแก้ไขล่าสุด */
  updated_at: Gen<string>;
  /** ผู้แก้ไขล่าสุด */
  updated_by: Gen<string | null>;
  /** เวอร์ชันของแถว (เพิ่มทุกครั้งที่แก้ ใช้ตรวจ conflict) */
  row_version: Gen<number>;
  /** ลบแบบ soft delete (Express ใช้เครื่องหมาย * ลบ) */
  deleted_at: Gen<string | null>;
  /** เครื่องที่สร้างแถวนี้ */
  origin_device_id: Gen<string | null>;
}
export interface DB {
  sys_package: SysPackageTable;
  sys_tenant: SysTenantTable;
  sys_tenant_module: SysTenantModuleTable;
  sys_company_move_request: SysCompanyMoveRequestTable;
  sys_platform_setting: SysPlatformSettingTable;
  sys_signup: SysSignupTable;
  sys_mail_log: SysMailLogTable;
  sys_company: SysCompanyTable;
  sys_branch: SysBranchTable;
  sys_address_history: SysAddressHistoryTable;
  sys_vat_registration_history: SysVatRegistrationHistoryTable;
  sys_user: SysUserTable;
  sys_user_security: SysUserSecurityTable;
  sys_user_passkey: SysUserPasskeyTable;
  sys_user_invite: SysUserInviteTable;
  sys_session: SysSessionTable;
  sys_user_group: SysUserGroupTable;
  sys_user_company: SysUserCompanyTable;
  sys_menu: SysMenuTable;
  sys_permission: SysPermissionTable;
  sys_device: SysDeviceTable;
  sys_setting: SysSettingTable;
  sys_setting_def: SysSettingDefTable;
  sys_activity_log: SysActivityLogTable;
  sys_print_form: SysPrintFormTable;
  sys_company_image: SysCompanyImageTable;
  sys_report_custom: SysReportCustomTable;
  sys_api_key: SysApiKeyTable;
  sys_mcp_client: SysMcpClientTable;
  sys_mcp_grant: SysMcpGrantTable;
  sys_pdpa_request: SysPdpaRequestTable;
  sys_secret: SysSecretTable;
  sys_source_status: SysSourceStatusTable;
  sys_ai_usage: SysAiUsageTable;
  sys_ai_topup: SysAiTopupTable;
  gl_fiscal_year: GlFiscalYearTable;
  gl_period: GlPeriodTable;
  gl_account: GlAccountTable;
  gl_journal_book: GlJournalBookTable;
  gl_default_account: GlDefaultAccountTable;
  gl_account_rule: GlAccountRuleTable;
  gl_bill_category: GlBillCategoryTable;
  gl_bill_inbox: GlBillInboxTable;
  gl_journal_route: GlJournalRouteTable;
  gl_posting_rule: GlPostingRuleTable;
  gl_template: GlTemplateTable;
  gl_template_line: GlTemplateLineTable;
  md_lookup_type: MdLookupTypeTable;
  md_lookup: MdLookupTable;
  md_unit: MdUnitTable;
  md_warehouse: MdWarehouseTable;
  md_department: MdDepartmentTable;
  md_bank: MdBankTable;
  md_project: MdProjectTable;
  md_project_budget: MdProjectBudgetTable;
  md_item_account_group: MdItemAccountGroupTable;
  md_item: MdItemTable;
  md_item_bom: MdItemBomTable;
  md_item_price_break: MdItemPriceBreakTable;
  md_item_reorder: MdItemReorderTable;
  md_item_image: MdItemImageTable;
  md_customer: MdCustomerTable;
  md_customer_ship_to: MdCustomerShipToTable;
  md_customer_branch: MdCustomerBranchTable;
  md_supplier: MdSupplierTable;
  md_supplier_branch: MdSupplierBranchTable;
  md_party_contact: MdPartyContactTable;
  md_supplier_bank: MdSupplierBankTable;
  md_salesperson: MdSalespersonTable;
  md_sales_target: MdSalesTargetTable;
  md_commission_scheme: MdCommissionSchemeTable;
  md_commission_tier: MdCommissionTierTable;
  md_commission_rate: MdCommissionRateTable;
  md_bank_account: MdBankAccountTable;
  md_doc_type: MdDocTypeTable;
  md_doc_type_account: MdDocTypeAccountTable;
  md_doc_type_charge: MdDocTypeChargeTable;
  md_payment_method: MdPaymentMethodTable;
  md_doc_number_block: MdDocNumberBlockTable;
  doc_header: DocHeaderTable;
  doc_line: DocLineTable;
  doc_note: DocNoteTable;
  md_note: MdNoteTable;
  doc_link: DocLinkTable;
  doc_bill_item: DocBillItemTable;
  doc_settlement: DocSettlementTable;
  doc_attachment: DocAttachmentTable;
  doc_payment: DocPaymentTable;
  doc_abbr_invoice: DocAbbrInvoiceTable;
  doc_charge: DocChargeTable;
  fin_cheque: FinChequeTable;
  fin_cheque_event: FinChequeEventTable;
  fin_bank_ledger: FinBankLedgerTable;
  inv_stock_ledger: InvStockLedgerTable;
  inv_cost_layer: InvCostLayerTable;
  inv_cost_consumption: InvCostConsumptionTable;
  inv_stock_balance: InvStockBalanceTable;
  inv_stock_count: InvStockCountTable;
  md_serial: MdSerialTable;
  md_serial_service: MdSerialServiceTable;
  gl_journal: GlJournalTable;
  gl_journal_line: GlJournalLineTable;
  gl_journal_commission: GlJournalCommissionTable;
  gl_balance: GlBalanceTable;
  gl_inventory_balance: GlInventoryBalanceTable;
  fin_bank_statement: FinBankStatementTable;
  fin_bank_template: FinBankTemplateTable;
  fin_bank_statement_import: FinBankStatementImportTable;
  fin_bank_statement_line: FinBankStatementLineTable;
  fin_bank_rule: FinBankRuleTable;
  fin_bank_match: FinBankMatchTable;
  fin_bank_match_line: FinBankMatchLineTable;
  gl_budget: GlBudgetTable;
  gl_prior_year_balance: GlPriorYearBalanceTable;
  gl_fs_report: GlFsReportTable;
  gl_fs_line: GlFsLineTable;
  tax_vat_entry: TaxVatEntryTable;
  tax_wht_entry: TaxWhtEntryTable;
  tax_filing: TaxFilingTable;
  md_std_text: MdStdTextTable;
  md_asset_account_group: MdAssetAccountGroupTable;
  fa_asset: FaAssetTable;
  fa_depreciation: FaDepreciationTable;
  pay_item: PayItemTable;
  pay_employee: PayEmployeeTable;
  pay_salary: PaySalaryTable;
  pay_allowance: PayAllowanceTable;
  pay_recurring: PayRecurringTable;
  pay_ytd_opening: PayYtdOpeningTable;
  pay_law: PayLawTable;
  pay_run: PayRunTable;
  pay_run_employee: PayRunEmployeeTable;
  pay_run_line: PayRunLineTable;
  pay_wht_cert: PayWhtCertTable;
  pay_filing: PayFilingTable;
  doc_commission_run: DocCommissionRunTable;
  doc_commission_run_person: DocCommissionRunPersonTable;
  doc_commission_line: DocCommissionLineTable;
  sync_change_log: SyncChangeLogTable;
  sync_inbox: SyncInboxTable;
  sync_conflict: SyncConflictTable;
}
