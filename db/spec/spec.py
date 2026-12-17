# -*- coding: utf-8 -*-
"""
Single source of truth for the new accounting database (PostgreSQL server + SQLite offline client).
Each table: name, Thai description, module, sync scope, Express source file(s), columns, keys.
Each column: name, logical type, flags, FK, default, Thai description, Express source field.
"""
from dataclasses import dataclass, field
from typing import List, Optional

@dataclass
class C:
    name: str
    type: str
    nn: bool = False
    fk: Optional[str] = None          # "table" (FK to table.id)
    d: Optional[str] = None           # default (SQL literal)
    th: str = ''                      # Thai description
    src: str = ''                     # Express source  e.g. "ARMAS.CUSCOD"
    chk: Optional[str] = None         # CHECK expression

@dataclass
class T:
    name: str
    th: str
    module: str
    sync: str = 'both'                # both | server | client
    express: str = ''
    cols: List[C] = field(default_factory=list)
    uniq: List[tuple] = field(default_factory=list)
    idx: List[tuple] = field(default_factory=list)
    common: bool = True               # add id/company/audit/sync columns
    company: bool = True
    note: str = ''

MODULES = {
 'sys': 'ระบบ ผู้ใช้ สิทธิ์ อุปกรณ์ และการตั้งค่า',
 'md':  'แฟ้มข้อมูลหลัก (Master data)',
 'doc': 'เอกสารประจำวัน (ขาย ซื้อ สินค้า การเงิน)',
 'fin': 'การเงิน เช็ค และธนาคาร',
 'inv': 'สินค้าคงคลังและต้นทุน',
 'gl':  'บัญชีแยกประเภทและการลงบัญชีอัตโนมัติ',
 'tax': 'ภาษีมูลค่าเพิ่มและภาษีหัก ณ ที่จ่าย',
 'fa':  'ทรัพย์สินถาวร',
 'pay': 'ระบบเงินเดือน',
 'sync':'การซิงก์ออนไลน์/ออฟไลน์',
}

def lk(name, table, th, src='', nn=False):
    return C(name, 'uuid', nn=nn, fk=table, th=th, src=src)

ST_ACTIVE = "status IN ('A','I')"

def ADDR(note=''):
    """ที่อยู่แยกช่อง (docs/18 ข้อ 12 · เจ้าของ 05/11/2569) — ประกอบเป็นข้อความที่อยู่เดิมให้อัตโนมัติ (เอกสารพิมพ์ยังใช้ข้อความ)"""
    n = f' {note}' if note else ''
    return [
      C('addr_no', 'str20', th='ที่อยู่แยกช่อง: เลขที่' + n),
      C('addr_moo', 'str20', th='ที่อยู่แยกช่อง: หมู่ที่'),
      C('addr_village', 'str100', th='ที่อยู่แยกช่อง: หมู่บ้าน'),
      C('addr_building', 'str40', th='ที่อยู่แยกช่อง: อาคาร'),
      C('addr_room', 'str20', th='ที่อยู่แยกช่อง: ห้องเลขที่'),
      C('addr_floor', 'str20', th='ที่อยู่แยกช่อง: ชั้นที่'),
      C('addr_soi', 'str100', th='ที่อยู่แยกช่อง: ซอย'),
      C('addr_road', 'str100', th='ที่อยู่แยกช่อง: ถนน'),
      C('addr_geo_code', 'code6', th='ตำบล/แขวง รหัส 6 หลักกรมการปกครอง (จังหวัด/อำเภอได้จากรหัส · packages/core geo-th)'),
    ]

TABLES: List[T] = []
def add(t): TABLES.append(t); return t

# =====================================================================
# SYS
# =====================================================================
add(T('sys_package', 'แพ็กเกจบริการ (HANDOFF 185 · เจ้าของ 25/11/2569 แบบ A เอกสาร+ไฟล์) — ราคาต่อปี ไม่รวม VAT · ขีดจำกัดบริษัท ผู้ใช้ เอกสาร/เดือน พื้นที่ไฟล์ AI/เดือน + อัตราส่วนเกิน · ผู้ให้บริการแก้/เพิ่มได้ · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  C('code', 'code20', nn=True, th='รหัสแพ็กเกจ'),
  C('name_th', 'str120', nn=True, th='ชื่อแพ็กเกจ'),
  C('price_year', 'money', nn=True, d='0', th='ราคาต่อปี (บาท ไม่รวม VAT)'),
  C('max_companies', 'int', th='จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด)'),
  C('max_users', 'int', th='จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด)'),
  C('docs_per_month', 'int', th='เอกสารต่อเดือน (ว่าง = ไม่จำกัด · เกินแล้วคิดส่วนเกิน ไม่หยุด)'),
  C('file_quota_mb', 'int', th='พื้นที่ไฟล์ (MB · ว่าง = ไม่จำกัด)'),
  C('ai_per_month', 'int', th='หน่วย AI ต่อเดือน (HANDOFF 340 · อ่านบิลรุ่นประหยัด 1 ใบ = 1 หน่วย · ว่าง = ไม่จำกัด)'),
  C('over_company_year', 'money', nn=True, d='0', th='ส่วนเกิน: บริษัทเพิ่ม บาทต่อปี'),
  C('over_user_year', 'money', nn=True, d='0', th='ส่วนเกิน: ผู้ใช้เพิ่ม บาทต่อปี'),
  C('over_doc', 'money', nn=True, d='0', th='ส่วนเกิน: บาทต่อเอกสาร'),
  C('over_file_gb_month', 'money', nn=True, d='0', th='ส่วนเกิน: บาทต่อ GB ต่อเดือน'),
  C('over_ai', 'money', nn=True, d='0', th='ส่วนเกิน: บาทต่อหน่วย AI ที่เกิน (HANDOFF 340)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้ได้ I=เลิกขาย (ลูกค้าเดิมยังใช้ต่อ)', chk="status IN ('A','I')"),
  C('sort_order', 'int', nn=True, d='0', th='ลำดับแสดง'),
  C('remark', 'str200', th='หมายเหตุ'),
], uniq=[('code',)]))

add(T('sys_tenant', 'ลูกค้าผู้ใช้บริการ (tenant) — หนึ่งรายมีได้หลายบริษัท ข้อมูลแต่ละรายแยกขาดจากกัน — Buddy Account', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  C('code', 'code20', nn=True, th='รหัสลูกค้าผู้ใช้บริการ'),
  C('name', 'str120', nn=True, th='ชื่อลูกค้าผู้ใช้บริการ (เจ้าของบัญชี)'),
  C('contact_email', 'str120', th='อีเมลผู้ติดต่อ'),
  C('contact_phone', 'str60', th='โทรศัพท์ผู้ติดต่อ'),
  C('plan', 'code20', nn=True, d="'standard'", th='แพ็กเกจ'),
  C('max_companies', 'int', th='จำนวนบริษัทสูงสุด (ว่าง = ไม่จำกัด)'),
  C('max_users', 'int', th='จำนวนผู้ใช้สูงสุด (ว่าง = ไม่จำกัด)'),
  C('expires_on', 'date', th='วันหมดอายุการใช้งาน'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน S=ระงับ I=เลิกใช้', chk="status IN ('A','S','I')"),
  C('suspend_reason', 'code10', th='เหตุที่ระงับ (สถานะ S): UNPAID=ค้างชำระ (นับ 30 วันแล้วลบข้อมูล) OTHER=เหตุอื่น เช่น ความปลอดภัย (ไม่นับ) · HANDOFF 186', chk="suspend_reason IN ('UNPAID','OTHER')"),
  C('dpa_signed_on', 'date', th='วันที่ลงนามข้อตกลงการประมวลผลข้อมูลส่วนบุคคล (DPA) กับผู้ให้บริการ (T0.17)'),
  C('terminated_on', 'date', th='วันที่เลิกใช้บริการ (ตั้งเมื่อเปลี่ยนสถานะเป็น I)'),
  C('purge_after', 'date', th='ลบข้อมูลได้ตั้งแต่วันนี้ (เลิกใช้บริการ หรือระงับเพราะค้างชำระ + 30 วัน · HANDOFF 186 — ระหว่างนี้ลูกค้าขอสำเนาข้อมูลได้ · ผู้ให้บริการลบเองพร้อมพิมพ์รหัสยืนยัน)'),
  C('purged_at', 'ts', th='ลบข้อมูลทั้งหมดของลูกค้าแล้วเมื่อ (เหลือเฉพาะรหัสและแฟ้มบันทึกเหตุการณ์)'),
  C('moved_to', 'str200', th='ย้ายไปใช้เซิร์ฟเวอร์/ฐานข้อมูลแยกแล้ว: ที่อยู่ใหม่ (T0.18) — ผู้ใช้เข้าระบบที่นี่ไม่ได้ ระบบบอกที่อยู่ใหม่'),
  C('idle_logout_minutes', 'int', nn=True, d='60', th='ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งานครบกี่นาที (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น 60 · 0 = ไม่ออกเอง ใช้ได้ครบอายุ session) — หน้าจอเตือนก่อน 1 นาที · เซิร์ฟเวอร์ปิด session ที่เกินเวลา + 2 นาที (เจ้าของ 16/12/2569)', chk='idle_logout_minutes IN (0,15,30,60,120,240,480)'),
  C('require_mfa', 'bool', nn=True, d='false', th='บังคับยืนยันตัวตนสองขั้นทุกผู้ใช้ของลูกค้านี้ (ผู้ดูแลระบบของลูกค้าตั้ง · ค่าเริ่มต้น ปิด — ผู้ดูแลระบบบังคับเสมอ · ไม่ใช้กับเจ้าหน้าที่ผู้ให้บริการ · HANDOFF 146)'),
  C('single_session', 'bool', nn=True, d='false', th='1 รหัสเข้าได้ทีละ 1 เครื่อง ทุกผู้ใช้ของลูกค้านี้ (ผู้ให้บริการตั้งที่หน้า ลูกค้าผู้ใช้บริการ · ค่าเริ่มต้น ปิด) — เข้าระบบจากเครื่องใหม่ = เครื่องเดิมออกจากระบบ · HANDOFF 156'),
  C('is_demo', 'bool', nn=True, d='false', th='ข้อมูลตัวอย่าง/ทดลอง (HANDOFF 204): เจ้าหน้าที่ผู้ให้บริการเข้าบริษัทของลูกค้านี้ได้ · ไม่ใช่ = ผู้ให้บริการเห็นเฉพาะข้อมูลภาพรวม (บริษัท ผู้ใช้ การใช้งาน) ไม่เห็น/ไม่แก้ข้อมูลบัญชี · ผู้ให้บริการตั้งที่ศูนย์ผู้ให้บริการเท่านั้น (บันทึกเหตุการณ์)'),
  C('contact_email_changed_at', 'ts', th='เวลาที่เปลี่ยนอีเมลผู้ติดต่อครั้งล่าสุด (HANDOFF 204): ลิงก์ตั้งรหัสผ่านที่ผู้ให้บริการสั่งส่งไปอีเมลนี้ไม่ได้ภายใน 7 วันหลังเปลี่ยน — กันเปลี่ยนเป็นอีเมลตัวเองแล้วยึดบัญชีลูกค้า'),
  lk('package_id', 'sys_package', 'แพ็กเกจบริการ (HANDOFF 185 · ว่าง = ไม่มีแพ็กเกจ ไม่จำกัด · max_companies/max_users ของลูกค้า = ค่าที่ทับแพ็กเกจ)'),
  C('docs_per_month', 'int', th='เอกสารต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ)'),
  C('file_quota_mb', 'int', th='พื้นที่ไฟล์ MB ของลูกค้านี้ (ว่าง = ตามแพ็กเกจ)'),
  C('ai_per_month', 'int', th='หน่วย AI ต่อเดือนของลูกค้านี้ (ว่าง = ตามแพ็กเกจ · HANDOFF 340)'),
  C('over_action', 'char1', nn=True, d="'W'", th='ไฟล์/AI ครบ 100%: W=เตือนและคิดเงินส่วนเกิน S=หยุด (เอกสารไม่หยุดเด็ดขาด)', chk="over_action IN ('W','S')"),
  C('ai_payer', 'char1', nn=True, d="'P'", th='ผู้จ่ายค่า AI (HANDOFF 190): C=ลูกค้าจ่ายเอง ใช้กุญแจ API ของบริษัท (ไม่นับหน่วย AI ของแพ็กเกจ ไม่คิดส่วนเกิน AI) · P=WTS จ่ายให้ (ค่าเริ่มต้นของลูกค้าใหม่ตั้งแต่ HANDOFF 340) ใช้กุญแจของผู้ให้บริการ เพดานต่อเดือนรวมทุกบริษัทของลูกค้า (นับหน่วย AI/ชุดเติม/ส่วนเกินตามแพ็กเกจ) — ผู้ให้บริการตั้งเท่านั้น', chk="ai_payer IN ('C','P')"),
  C('ai_limit_usd', 'money', d='20', th='เพดานค่า AI ต่อเดือน (ดอลลาร์สหรัฐ) เมื่อ WTS จ่ายให้ — รวมทุกบริษัทของลูกค้า · ค่าเริ่มต้น 20 · ว่าง = ไม่จำกัด (HANDOFF 190)'),
], uniq=[('code',)]))

add(T('sys_tenant_module', 'โมดูล/โปรแกรมที่ลูกค้าผู้ใช้บริการใช้ได้ (WTS Solutions: Buddy POS Living HR Hotel Spa) — Hub อ่านเพื่อแสดงไทล์ (docs/17 B0.6)', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการ', nn=True),
  C('module_key', 'code20', nn=True, th='โมดูล: buddy pos living hr hotel spa'),
  C('enabled', 'bool', nn=True, d='true', th='เปิดใช้'),
  C('valid_to', 'date', th='ใช้ได้ถึงวันที่ (ว่าง = ไม่หมดอายุ)'),
  C('seats', 'int', th='จำนวนผู้ใช้/เครื่องที่ซื้อ (ว่าง = ไม่จำกัด)'),
  C('remark', 'str200', th='หมายเหตุ (เลขที่สัญญา/ใบเสนอราคา)'),
  C('app_url', 'str200', th='ที่อยู่หน้าเว็บของโปรแกรมสำหรับลูกค้านี้ — Hub เปิดพร้อมบัตรผ่าน (docs/17 B6) เช่น https://wtspos.example.com/office/'),
], uniq=[('tenant_id','module_key')]))
add(T('sys_company_move_request', 'คำขอย้ายบริษัทข้ามลูกค้า (HANDOFF 204 C2) — ผู้ให้บริการขอ แล้วผู้ดูแลระบบ (ADMIN) ของลูกค้าเดิมยืนยันในบัญชีของตัวเองก่อนย้าย', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('source_tenant_id', 'sys_tenant', 'ลูกค้าเดิม (ผู้ยืนยัน)', nn=True),
  lk('target_tenant_id', 'sys_tenant', 'ลูกค้าปลายทาง', nn=True),
  C('company_ids', 'json', nn=True, th='บริษัทที่จะย้าย (รหัสแถว)'),
  C('company_codes', 'str200', nn=True, th='รหัสบริษัทที่จะย้าย (แสดงผล)'),
  C('status', 'char1', nn=True, d="'P'", th='P=รอผู้ดูแลของลูกค้าเดิมยืนยัน A=ยืนยันและย้ายแล้ว R=ลูกค้าปฏิเสธ X=ผู้ให้บริการยกเลิก', chk="status IN ('P','A','R','X')"),
  C('expires_at', 'ts', nn=True, th='หมดอายุคำขอ (ยังไม่ยืนยัน = ใช้ไม่ได้)'),
  lk('decided_by', 'sys_user', 'ผู้ยืนยัน/ปฏิเสธ (ผู้ดูแลของลูกค้าเดิม)'),
  C('decided_at', 'ts', th='เวลาที่ยืนยัน/ปฏิเสธ'),
  C('result', 'json', th='ผลการย้าย (จำนวนผู้ใช้ สิทธิ์ กุญแจ API ที่เปลี่ยน)'),
]))

add(T('sys_platform_setting', 'ค่าตั้งของผู้ให้บริการ (ทั้งระบบ ไม่ใช่ของบริษัท) เช่น อีเมลรับแจ้งเตือนใบสมัคร Reply-To ผู้ส่ง (HANDOFF 187) — เก็บในฐานข้อมูล ไม่อยู่ใน repo · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  C('key', 'code40', nn=True, th='ชื่อค่า เช่น mail.signup_notify'),
  C('value', 'json', nn=True, th='ค่า (JSON)'),
], uniq=[('key',)]))

add(T('sys_signup', 'ใบสมัครใช้งานจากหน้าสมัครเอง (ข้อกำหนดเจ้าของ 30/10/2569) — ผู้ให้บริการอนุมัติแล้วสร้างลูกค้าผู้ใช้บริการ + ผู้ดูแลคนแรก', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  C('business_name', 'str120', nn=True, th='ชื่อกิจการ/ร้านที่สมัคร'),
  C('contact_name', 'str120', nn=True, th='ชื่อผู้สมัคร (ผู้ติดต่อ)'),
  C('contact_email', 'str120', nn=True, th='อีเมลผู้ติดต่อ'),
  C('contact_phone', 'str60', nn=True, th='โทรศัพท์ผู้ติดต่อ'),
  C('tax_id', 'code13', th='เลขประจำตัวผู้เสียภาษีของกิจการ (ไม่บังคับ) — ใช้ตั้งบริษัทแรกเมื่ออนุมัติ (HANDOFF 154)'),
  C('business_template', 'code10', th='ประเภทธุรกิจที่เลือกตอนสมัคร (TRADE ซื้อมาขายไป · SERVICE บริการ · MFG ผลิต · BLANK ว่าง) — ข้อมูลตั้งต้นของบริษัทแรกเมื่ออนุมัติ (HANDOFF 160)'),
  C('username', 'code30', nn=True, th='รหัสผู้ใช้ที่ขอ (ผู้ดูแลคนแรกของลูกค้า)'),
  C('password_hash', 'str100', th='รหัสผ่านที่ตั้ง (bcrypt) — ล้างทิ้งเมื่ออนุมัติ/ไม่อนุมัติแล้ว'),
  C('accepted_terms_at', 'ts', nn=True, th='เวลาที่ยอมรับเงื่อนไขการใช้บริการและข้อตกลงข้อมูลส่วนบุคคล'),
  C('client_ip', 'str60', th='IP ที่ส่งใบสมัคร (กันสแปม)'),
  C('status', 'char1', nn=True, d="'P'", th='P=รออนุมัติ A=อนุมัติแล้ว R=ไม่อนุมัติ', chk="status IN ('P','A','R')"),
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการที่สร้างจากใบสมัครนี้'),
  lk('decided_by', 'sys_user', 'ผู้อนุมัติ/ไม่อนุมัติ (ว่าง = อนุมัติอัตโนมัติ)'),
  C('decided_at', 'ts', th='เวลาที่อนุมัติ/ไม่อนุมัติ'),
  C('reject_reason', 'str200', th='เหตุผลที่ไม่อนุมัติ'),
]))

add(T('sys_mail_log', 'อีเมลที่ระบบส่ง (HANDOFF 187): แจ้งผู้ให้บริการเมื่อมีใบสมัคร · แจ้งผู้สมัครว่าได้รับ/อนุมัติ/ไม่อนุมัติ — สถานะต่อใบสมัครและชนิด ส่งใหม่ได้ · ไม่เก็บเนื้อหา (สร้างใหม่จากใบสมัครตอนส่งซ้ำ) · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('signup_id', 'sys_signup', 'ใบสมัครที่เกี่ยวข้อง'),
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการ (เมื่ออนุมัติแล้ว)'),
  C('kind', 'code20', nn=True, th='ชนิด: SIGNUP_NOTIFY แจ้งผู้ให้บริการ · SIGNUP_RECEIVED ได้รับใบสมัคร · SIGNUP_APPROVED อนุมัติแล้ว · SIGNUP_REJECTED ไม่อนุมัติ'),
  C('recipients', 'str500', nn=True, th='ผู้รับ (คั่นด้วยจุลภาค)'),
  C('subject', 'str200', th='หัวเรื่อง'),
  C('status', 'char1', nn=True, th='S=ส่งแล้ว F=ส่งไม่สำเร็จ K=ไม่ได้ส่ง (ปิดการส่งอีเมล/ไม่มีผู้รับ)', chk="status IN ('S','F','K')"),
  C('message_id', 'str200', th='รหัสข้อความจากผู้ให้บริการส่งอีเมล'),
  C('error', 'str500', th='ข้อผิดพลาด (ไม่มีความลับ)'),
  C('attempts', 'int', nn=True, d='1', th='จำนวนครั้งที่ส่ง'),
  C('last_attempt_at', 'ts', nn=True, th='ส่งครั้งล่าสุดเมื่อ'),
], idx=[('signup_id','kind')]))

add(T('sys_company', 'บริษัท (หนึ่งฐานข้อมูลรองรับหลายบริษัท)', 'sys', express='ISINFO + ทะเบียนบริษัท (บทที่ 4)', company=False, cols=[
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการที่เป็นเจ้าของบริษัทนี้', nn=True),
  C('code', 'code20', nn=True, th='รหัสบริษัท (เดิมคือชื่อโฟลเดอร์ข้อมูล เช่น TESTRice)', src='DATA PATH'),
  C('name_th', 'str120', nn=True, th='ชื่อกิจการภาษาไทย', src='ISINFO.THINAM'),
  C('name_en', 'str120', th='ชื่อกิจการภาษาอังกฤษ', src='ISINFO.ENGNAM'),
  C('address_th', 'text', th='ที่อยู่ภาษาไทย', src='ISINFO.ADDR01+ADDR02'),
  C('address_en', 'text', th='ที่อยู่ภาษาอังกฤษ', src='ISINFO.ADDR01ENG+ADDR02ENG'),
  C('zip_code', 'code5', th='รหัสไปรษณีย์ (ใหม่ — แยกจากข้อความที่อยู่)'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์', src='ISINFO.TELNUM'),
  C('tax_id', 'code13', th='เลขประจำตัวผู้เสียภาษี 13 หลัก', src='ISINFO.TAXID'),
  C('trade_reg_no', 'code20', th='เลขทะเบียนการค้า/นิติบุคคล', src='ISINFO.TRDREG'),
  C('social_security_no', 'code20', th='เลขที่บัญชีนายจ้างประกันสังคม', src='ISINFO.SOCIALID'),
  C('base_currency', 'code3', nn=True, d="'THB'", th='สกุลเงินหลัก'),
  C('year_system', 'char1', nn=True, d="'B'", th='ระบบปี B=พ.ศ. C=ค.ศ.', src='ISINFO.YEARTHAI', chk="year_system IN ('B','C')"),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=เลิกใช้', chk=ST_ACTIVE),
  C('mcp_enabled', 'bool', nn=True, d='false', th='ให้ผู้ใช้เชื่อมแอป AI ภายนอก (MCP อ่านอย่างเดียว) กับบริษัทนี้ได้ — ผู้ดูแลระบบของลูกค้าเปิดเอง ค่าเริ่มต้นปิด (HANDOFF 344)'),
], uniq=[('code',)]))

add(T('sys_branch', 'สาขา / จุดทำงาน (สำนักงานใหญ่ สาขา โรงแรมแต่ละแห่ง)', 'sys', express='(ใหม่) — Express มีแค่ "สาขา#" ในเอกสาร', cols=[
  C('code', 'code10', nn=True, th='รหัสสาขา'),
  C('name', 'str120', nn=True, th='ชื่อสาขา'),
  C('tax_branch_no', 'code5', nn=True, d="'00000'", th='เลขที่สาขาตามกรมสรรพากร (00000 = สำนักงานใหญ่)'),
  C('address', 'text', th='ที่อยู่สาขา (พิมพ์บนใบกำกับภาษี)'),
  C('zip_code', 'code5', th='รหัสไปรษณีย์ของสาขา'),
  *ADDR(),
  C('is_head_office', 'bool', nn=True, d='false', th='เป็นสำนักงานใหญ่'),
  lk('default_warehouse_id', 'md_warehouse', 'คลังหลักของสาขา', 'ISINFO.MAINLOC'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('sys_address_history', 'ประวัติที่อยู่ของกิจการ (สำนักงานใหญ่/สาขา) ตามวันที่มีผล — เอกสารพิมพ์ที่อยู่ที่มีผล ณ วันที่เอกสาร (HANDOFF 180 · เจ้าของ 24/11/2569 "ปี 2567 ใช้ที่ 303 … ปี 2568 เป็น 340 … เอกสารแต่ละช่วงเวลาจะต้องออกให้ถูกต้อง")', 'sys', express='(ใหม่) — Express มีที่อยู่ชุดเดียวใน ISINFO', note='ที่อยู่ ณ วันที่ = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น (ก่อนแถวแรก = แถวแรก) · สาขาที่ไม่มีประวัติใช้ของสำนักงานใหญ่ · ช่องที่อยู่ใน sys_company/sys_branch = ที่อยู่ที่มีผลวันนี้ (แก้ที่หน้าจอเดิม = แก้แถวที่มีผลวันนี้)', cols=[
  lk('branch_id', 'sys_branch', 'สาขา (ว่าง = ที่อยู่ของบริษัท/สำนักงานใหญ่)'),
  C('effective_from', 'date', nn=True, th='มีผลตั้งแต่วันที่'),
  C('address_th', 'text', th='ที่อยู่ภาษาไทยที่พิมพ์ในเอกสาร (บรรทัด 1–2 คั่นด้วยขึ้นบรรทัดใหม่ · สาขา = ที่อยู่สาขา)'),
  C('address_en', 'text', th='ที่อยู่ภาษาอังกฤษที่พิมพ์ในเอกสาร (บรรทัด 1–2)'),
  C('zip_code', 'code5', th='รหัสไปรษณีย์'),
  *ADDR(),
  C('remark', 'str200', th='หมายเหตุ เช่น ย้ายสำนักงาน'),
], idx=[('company_id','branch_id','effective_from')]))

add(T('sys_vat_registration_history', 'ประวัติการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการตามวันที่มีผล — เอกสารซื้อ/ขายมี VAT เฉพาะวันที่ที่จดทะเบียนอยู่ (HANDOFF 209 · เจ้าของ 29/11/2569 "การออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT")', 'sys', express='(ใหม่) — Express มีค่าตั้งจด/ไม่จดชุดเดียว', note='สถานะ ณ วันที่ = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น · ก่อนแถวแรก = ไม่จด (ยังไม่ได้จดทะเบียน) · ไม่มีแถวเลย = ตามค่าตั้ง gen.vat_registered · gen.vat_registered = สถานะวันนี้ (ปรับให้ทุกครั้งที่แก้ประวัติ)', cols=[
  C('effective_from', 'date', nn=True, th='มีผลตั้งแต่วันที่ (วันที่จดทะเบียน หรือวันที่ยกเลิกจด)'),
  C('registered', 'bool', nn=True, d='true', th='true = จดทะเบียน VAT · false = ไม่จด/ยกเลิกจดทะเบียน'),
  C('pp20_no', 'str30', th='เลขที่ใบทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20)'),
  C('remark', 'str200', th='หมายเหตุ'),
], idx=[('company_id','effective_from')]))

add(T('sys_user','ผู้ใช้งาน', 'sys', express='SCUSER (ไฟล์ระบบรักษาความปลอดภัย บทที่ 23)', company=False, cols=[
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการที่ผู้ใช้สังกัด (ว่าง = เจ้าหน้าที่ผู้ให้บริการโปรแกรม)'),
  C('username', 'code30', nn=True, th='รหัสผู้ใช้ (USERID ใน Express ยาว 8)', src='USERID'),
  C('display_name', 'str120', nn=True, th='ชื่อผู้ใช้'),
  C('password_hash', 'text', th='รหัสผ่านแบบ hash (argon2/bcrypt) — เก็บใน client เพื่อเข้าระบบตอนออฟไลน์'),
  lk('user_group_id', 'sys_user_group', 'กลุ่มผู้ใช้'),
  C('approval_level', 'smallint', nn=True, d='0', th='ระดับอนุมัติ 0–9', chk='approval_level BETWEEN 0 AND 9'),
  C('check_rights', 'bool', nn=True, d='false', th='ตรวจสอบสิทธิ์ก่อนใช้งาน: true = จำกัดเพิ่มตามตารางสิทธิ์รายเมนู (sys_permission), false = ใช้สิทธิ์พื้นฐานตามระดับอนุมัติ (คู่มือบทที่ 23)'),
  C('app_access', 'json', th='โปรแกรมที่ผู้ใช้เปิดได้จาก Hub (เจ้าของ 09/11/2569) — ว่าง = ทุกโปรแกรมที่ลูกค้าเปิดใช้ · ["buddy","pos",…] = เฉพาะที่ระบุ · ไม่มี buddy = เห็นเฉพาะหน้าเปิดโปรแกรม (ผู้ดูแลระบบใช้ได้ทุกโปรแกรมเสมอ)'),
  C('menu_language', 'char2', nn=True, d="'th'", th='ภาษาเมนู th/en'),
  C('default_printer', 'str60', th='เครื่องพิมพ์ประจำ'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
  C('last_login_at', 'ts', th='เข้าระบบครั้งล่าสุด'),
  C('single_session', 'bool', nn=True, d='false', th='1 รหัสเข้าได้ทีละ 1 เครื่อง เฉพาะผู้ใช้นี้ (เข้มกว่าค่าของลูกค้าได้ ผ่อนไม่ได้ — ลูกค้าเปิดแล้วทุกคนถูกจำกัด) · HANDOFF 156'),
  C('email', 'str120', th='อีเมลของผู้ใช้ (ผู้ดูแลของลูกค้าใส่ให้ · เจ้าของ 16/12/2569): รับรหัส 6 หลักตอนเข้าระบบ (วิธี E) และตอนลืมรหัสผ่าน'),
  C('email_verified_at', 'ts', th='ยืนยันอีเมลแล้วเมื่อ (ใส่รหัสจากอีเมลถูกครั้งแรก) — เปลี่ยนอีเมล = ล้าง · ลืมรหัสผ่านส่งได้เฉพาะอีเมลที่ยืนยันแล้ว'),
  C('signin_method', 'char1', nn=True, d="'T'", th='วิธียืนยันตัวตนขั้นที่ 2: T = แอป Authenticator · E = รหัส 6 หลักทางอีเมล (เฉพาะพนักงาน — ผู้ดูแลระบบใช้ Authenticator เสมอ)', chk="signin_method IN ('T','E')"),
  C('ui_style', 'json', th='สไตล์หน้าจอของผู้ใช้คนนี้ (ปุ่ม 🎨 สไตล์ บนแถบบน · เจ้าของ 04/12/2569 HANDOFF 247): โทนสี แถบสี สีตัวหนังสือ สีหัวเรื่อง ขนาดตัวหนังสือ แบบอักษร รูปแบบปุ่ม — เลือกจากชุดพาสเทลที่กำหนด · ว่าง = ตามธีมของบริษัท'),
], uniq=[('username',)]))

add(T('sys_user_security', 'ความปลอดภัยการเข้าระบบของผู้ใช้ (T0.16): ยืนยันตัวตนสองขั้น TOTP + ล็อกเมื่อใส่รหัสผ่านผิด — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้', nn=True),
  C('totp_secret_enc', 'text', th='กุญแจ TOTP (เข้ารหัส AES-256-GCM ด้วยกุญแจหลักของเครื่องแม่ข่าย)'),
  C('totp_enabled', 'bool', nn=True, d='false', th='เปิดยืนยันตัวตนสองขั้นแล้ว (ยืนยันรหัสจากแอปสำเร็จ)'),
  C('totp_enabled_at', 'ts', th='เปิดยืนยันตัวตนสองขั้นเมื่อ'),
  C('totp_last_step', 'bigint', th='ช่วงเวลา (30 วินาที) ของรหัสที่ใช้ล่าสุด — กันใช้รหัสเดิมซ้ำ'),
  C('totp_recovery', 'json', th='รหัสสำรอง (SHA-256) ใช้ได้ครั้งละหนึ่งรหัสเมื่อไม่มีมือถือ'),
  C('failed_logins', 'smallint', nn=True, d='0', th='จำนวนครั้งที่ใส่รหัสผิดติดกัน'),
  C('locked_until', 'ts', th='ล็อกถึงเวลานี้ (ใส่รหัสผิด 5 ครั้ง = 15 นาที)'),
  C('password_changed_at', 'ts', th='เปลี่ยนรหัสผ่านล่าสุด'),
], uniq=[('user_id',)]))

add(T('sys_user_passkey', 'เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · WebAuthn · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย") — มือถือเก็บกุญแจลับ เซิร์ฟเวอร์เก็บเฉพาะกุญแจสาธารณะ · ต้องยืนยันตัวผู้ใช้ (นิ้ว/ใบหน้า/PIN ของเครื่อง) ทุกครั้ง = เทียบเท่ารหัสผ่าน + ยืนยันสองขั้น · ผู้ใช้ลบเองได้ ผู้ดูแลล้างได้ (มือถือหาย) — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้เจ้าของกุญแจ', nn=True),
  C('rp_id', 'str100', nn=True, th='ชื่อเว็บที่ผูกกุญแจ (เช่น app.worktruesolution.net) — กุญแจใช้ได้เฉพาะเว็บนี้'),
  C('credential_id', 'text', nn=True, th='รหัสกุญแจจากมือถือ (base64url)'),
  C('public_key', 'text', nn=True, th='กุญแจสาธารณะ SPKI DER (base64url) — ใช้ตรวจลายเซ็นตอนเข้าระบบ'),
  C('alg', 'int', nn=True, th='อัลกอริทึม COSE: -7 ES256 · -257 RS256 · -8 EdDSA'),
  C('sign_count', 'bigint', nn=True, d='0', th='ตัวนับลายเซ็นล่าสุดของกุญแจ (กันกุญแจถูกคัดลอก · มือถือที่ไม่นับส่ง 0)'),
  C('name', 'str100', nn=True, th='ชื่อเครื่องที่ผู้ใช้เห็น (เช่น Android · Chrome)'),
  C('last_used_at', 'ts', th='เข้าระบบด้วยกุญแจนี้ล่าสุด'),
], uniq=[('credential_id',)]))

add(T('sys_user_invite', 'ลิงก์เชิญผู้ใช้ตั้งรหัสผ่านเอง (HANDOFF 184 · เจ้าของ 24/11/2569) — ผู้ดูแลของลูกค้าสร้างลิงก์ส่งทาง LINE · ใช้ได้ครั้งเดียว มีวันหมดอายุ ยกเลิก/ออกใหม่ได้ · เก็บเฉพาะ hash ของ token · ผู้ดูแลไม่เห็นรหัสผ่าน — อยู่เฉพาะเซิร์ฟเวอร์ ไม่ซิงก์ลงเครื่องลูก', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้ที่ถูกเชิญ', nn=True),
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการของผู้ใช้ (ว่าง = เจ้าหน้าที่ผู้ให้บริการ)'),
  C('token_hash', 'str100', nn=True, th='SHA-256 ของ token ในลิงก์ (ไม่เก็บ token จริง)'),
  C('expires_at', 'ts', nn=True, th='ลิงก์หมดอายุ'),
  C('used_at', 'ts', th='ใช้ลิงก์ตั้งรหัสผ่านแล้วเมื่อ (ใช้ได้ครั้งเดียว)'),
  C('revoked_at', 'ts', th='ยกเลิกลิงก์เมื่อ (ผู้ดูแลยกเลิก หรือออกลิงก์ใหม่แทน)'),
  C('sent_to', 'str120', th='ส่งลิงก์ไปที่อีเมลนี้ (อีเมลของผู้ใช้ · เจ้าของ 16/12/2569 "Link ควรจะส่งเข้าทางอีเมล์") — เปิดลิงก์ที่ส่งทางอีเมลนี้ = ยืนยันอีเมลของผู้ใช้ · ว่าง = คัดลอกส่งเอง'),
], uniq=[('token_hash',)]))

add(T('sys_session', 'การเข้าระบบ (session) ของผู้ใช้ — Buddy Account', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้', nn=True),
  C('token_hash', 'str100', nn=True, th='SHA-256 ของ token ใน cookie (ไม่เก็บ token จริง)'),
  lk('current_company_id', 'sys_company', 'บริษัทที่เลือกอยู่'),
  lk('current_branch_id', 'sys_branch', 'สาขาที่เลือกอยู่'),
  C('work_date', 'date', th='วันที่ทำการ (Express: เปลี่ยนวันทำการ)'),
  C('expires_at', 'ts', nn=True, th='หมดอายุ'),
  C('ip_address', 'str60', th='IP ที่เข้าระบบ'),
  C('user_agent', 'str200', th='เบราว์เซอร์'),
  C('ended_at', 'ts', th='ออกจากระบบเมื่อ'),
  C('end_reason', 'code20', th='เหตุที่สิ้นสุด: ว่าง = ออกจากระบบเอง · REPLACED = เข้าระบบจากเครื่องอื่น (1 รหัส 1 เครื่อง · HANDOFF 156) · IDLE = ไม่ได้ใช้งานครบเวลาที่ผู้ดูแลตั้ง (16/12/2569)'),
  C('last_seen_at', 'ts', th='ใช้งานล่าสุดเมื่อ (หน้าจอแจ้งทุกครั้งที่เปลี่ยนเมนู + ทุกราว 1 นาทีขณะเปิดแท็บอยู่ · HANDOFF 214)'),
  C('current_menu', 'code30', th='รหัสเมนูที่เปิดอยู่ (จาก menu.ts เท่านั้น ไม่เก็บที่อยู่/เลขที่เอกสาร · HANDOFF 214)'),
  C('last_active_at', 'ts', th='ผู้ใช้ใช้งานจริงล่าสุดเมื่อ (เข้าระบบ · เมาส์/แป้นพิมพ์/แตะจอ ที่หน้าจอแจ้งมา — ไม่นับตัวจับเวลา) ใช้ตัดสินออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · end_reason IDLE (16/12/2569)'),
], uniq=[('token_hash',)], idx=[('last_seen_at',)]))

add(T('sys_user_group', 'กลุ่มผู้ใช้', 'sys', express='SCUSER (กลุ่ม)', company=False, cols=[
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการ (ว่าง = กลุ่มของผู้ให้บริการ)'),
  C('code', 'code20', nn=True, th='รหัสกลุ่ม'),
  C('name', 'str120', nn=True, th='ชื่อกลุ่ม'),
], uniq=[('tenant_id','code')]))

add(T('sys_user_company', 'ผู้ใช้ ↔ บริษัท/สาขาที่เข้าได้', 'sys', express='กลุ่มบริษัท (บทที่ 4)', cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้', nn=True),
  lk('branch_id', 'sys_branch', 'จำกัดเฉพาะสาขา (ว่าง = ทุกสาขา)'),
], uniq=[('company_id','user_id','branch_id')]))

add(T('sys_menu', 'รายการเมนู/ฟังก์ชันที่ใช้กำหนดสิทธิ์', 'sys', express='SCMENU', company=False, cols=[
  C('code', 'code30', nn=True, th='รหัสเมนู เช่น AR.IV, GL.JV'),
  C('name_th', 'str120', nn=True, th='ชื่อเมนู'),
  C('name_en', 'str120', th='ชื่อเมนูภาษาอังกฤษ'),
  lk('parent_id', 'sys_menu', 'เมนูแม่'),
  C('sort_order', 'int', nn=True, d='0', th='ลำดับ'),
], uniq=[('code',)]))

add(T('sys_permission', 'สิทธิ์ 7 ชนิดต่อ ผู้ใช้/กลุ่ม × บริษัท × เมนู — รายช่อง: ช่องว่างได้ค่าจากเมนูหลัก แล้วจากกลุ่มของผู้ใช้ (HANDOFF 197)', 'sys', express='SCACCLV (บทที่ 23)', cols=[
  C('subject_type', 'char1', nn=True, th='U=ผู้ใช้ G=กลุ่ม', chk="subject_type IN ('U','G')"),
  C('subject_id', 'uuid', nn=True, th='id ของผู้ใช้หรือกลุ่ม'),
  lk('menu_id', 'sys_menu', 'เมนู', nn=True),
  C('can_read', 'char1', th='อ่าน Y/L/N/S · ว่าง = ตามเมนูหลัก/กลุ่ม (HANDOFF 197)'),
  C('can_add', 'char1', th='เพิ่ม · ว่าง = ตามเมนูหลัก/กลุ่ม'),
  C('can_edit', 'char1', th='แก้ไข · ว่าง = ตามเมนูหลัก/กลุ่ม'),
  C('can_cancel', 'char1', th='ยกเลิกเอกสาร · ว่าง = ตามเมนูหลัก/กลุ่ม'),
  C('can_delete', 'char1', th='ลบ · ว่าง = ตามเมนูหลัก/กลุ่ม'),
  C('can_print', 'char1', th='พิมพ์ · ว่าง = ตามเมนูหลัก/กลุ่ม'),
  C('can_approve', 'char1', th='อนุมัติ · ว่าง = ตามเมนูหลัก/กลุ่ม'),
], uniq=[('company_id','subject_type','subject_id','menu_id')]))

add(T('sys_device', 'เครื่อง/อุปกรณ์ที่ลงทะเบียนใช้งานออฟไลน์', 'sync', express='(ใหม่)', cols=[
  lk('branch_id', 'sys_branch', 'สาขาที่เครื่องนี้ประจำ', nn=True),
  C('code', 'code10', nn=True, th='รหัสเครื่อง (ใช้ในเลขที่เอกสารออฟไลน์ เช่น POS1)'),
  C('name', 'str120', nn=True, th='ชื่อเครื่อง'),
  C('kind', 'code10', nn=True, d="'desktop'", th='server/desktop/pos/mobile'),
  C('public_key', 'text', th='กุญแจสาธารณะสำหรับยืนยันตัวเครื่องตอนซิงก์'),
  C('last_sync_at', 'ts', th='ซิงก์สำเร็จครั้งล่าสุด'),
  C('last_pull_seq', 'bigint', nn=True, d='0', th='ลำดับ change log ล่าสุดที่ดึงแล้ว'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=ระงับ (ระงับแล้วซิงก์ไม่ได้)', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('sys_setting', 'ค่าเริ่มต้นของระบบแบบ key–value (แทนฟิลด์ 244 ช่องใน ISINFO)', 'sys', express='ISINFO', cols=[
  lk('branch_id', 'sys_branch', 'ค่าเฉพาะสาขา (ว่าง = ทั้งบริษัท)'),
  C('module', 'code10', nn=True, th='ระบบ: GEN IC AR AP FN GL FA'),
  C('key', 'code40', nn=True, th='ชื่อค่า เช่น ic.posting_method'),
  C('value', 'json', nn=True, th='ค่า (JSON)'),
], uniq=[('company_id','branch_id','key')], note='รายการ key ทั้งหมดดู seed ใน sys_setting_def'))

add(T('sys_setting_def', 'นิยามค่าเริ่มต้นแต่ละตัว (ชนิด ค่า default และฟิลด์ต้นทางใน Express)', 'sys', express='ISINFO', company=False, cols=[
  C('key', 'code40', nn=True, th='ชื่อค่า'),
  C('module', 'code10', nn=True, th='ระบบ'),
  C('data_type', 'code10', nn=True, th='bool/int/decimal/text/code/account'),
  C('default_value', 'json', th='ค่าเริ่มต้น'),
  C('label_th', 'str200', nn=True, th='คำอธิบาย'),
  C('express_field', 'str60', th='ฟิลด์ใน ISINFO'),
], uniq=[('key',)]))

add(T('sys_activity_log', 'บันทึกการใช้งาน (Log file) — เพิ่มได้อย่างเดียว เก็บ ≥ 2 ปี', 'sys', sync='server', express='ISLOG (บทที่ 23)', common=False, cols=[
  C('seq', 'bigserial', nn=True, th='ลำดับ (PK)'),
  C('company_id', 'uuid', fk='sys_company', th='บริษัท'),
  C('occurred_at', 'ts', nn=True, d='now()', th='วันเวลา', src='ISLOG.TRNDATE+TRNTIME'),
  lk('user_id', 'sys_user', 'ผู้ทำรายการ', 'ISLOG.USERID'),
  lk('auth_user_id', 'sys_user', 'ผู้อนุมัติแทน (override)', 'ISLOG.AUTHID'),
  lk('device_id', 'sys_device', 'เครื่องที่ทำรายการ'),
  C('module', 'code10', th='ระบบ', src='ISLOG.MODULE'),
  C('action', 'code20', nn=True, th='รหัสเหตุการณ์ เช่น LOGIN ADD EDIT CANCEL DELETE PRINT APPROVE RESTORE', src='ISLOG.TRNCODE'),
  C('doc_no', 'code30', th='เลขที่เอกสาร', src='ISLOG.DOCNUM'),
  C('table_name', 'code40', th='ตารางที่เกี่ยวข้อง'),
  C('row_id', 'uuid', th='แถวที่เกี่ยวข้อง'),
  C('detail', 'json', th='รายละเอียด/ค่าเดิม-ค่าใหม่'),
]))

add(T('sys_print_form', 'แบบฟอร์มพิมพ์เอกสารที่ผู้ใช้กำหนด (ฟอร์ม 1–9 ต่อชนิดเอกสาร) — แทนภาษารายงานของ Express', 'sys', express='*.RPT / FORM*.RPT (บทที่ 25 S-RD-01/02)', cols=[
  C('scope', 'code10', nn=True, th='ชนิดเอกสาร (doc_class เช่น IV RE PS หรือ GL = ใบสำคัญ)'),
  C('slot', 'smallint', nn=True, th='หมายเลขฟอร์ม 1–9 (ตรงกับเมนูพิมพ์)', chk='slot BETWEEN 1 AND 9'),
  C('name', 'str120', nn=True, th='ชื่อแบบฟอร์ม'),
  C('base', 'code10', nn=True, d="'grid'", th='ต้นแบบ grid=มีเส้น plain=ไม่มีเส้น half=ครึ่งหน้า (A5) cont=ต่อเนื่อง 9.5 นิ้ว'),
  C('layout', 'json', nn=True, th='รายละเอียดแบบฟอร์ม (หัวเรื่อง คอลัมน์ ช่องลงชื่อ สำเนา ขนาดอักษร …)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=ไม่แสดงในเมนู', chk=ST_ACTIVE),
], uniq=[('company_id','scope','slot')]))

add(T('sys_company_image', 'รูปของบริษัทสำหรับพิมพ์เอกสาร: โลโก้ และลายเซ็นผู้มีอำนาจ (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB', 'sys', express='(ใหม่)', cols=[
  C('kind', 'code10', nn=True, th='LOGO=โลโก้บริษัท SIGN=ลายเซ็น PAYQR=รูป QR รับเงินของร้าน (เช่น K SHOP · มีได้รูปเดียว)', chk="kind IN ('LOGO','SIGN','PAYQR')"),
  C('name', 'str120', nn=True, th='ชื่อ เช่น ลายเซ็นกรรมการผู้จัดการ (โลโก้ = LOGO)'),
  C('mime', 'code30', nn=True, th='image/png หรือ image/jpeg'),
  C('data', 'text', nn=True, th='รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)'),
  C('bytes', 'int', nn=True, th='ขนาดแฟ้ม (ไบต์)'),
  C('storage_key', 'str200', th='ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/<kind>/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data'),
], uniq=[('company_id','kind','name')]))

add(T('sys_report_custom', 'รายงานที่ผู้ใช้สร้างจากรายงานต้นฉบับ (เงื่อนไข + คอลัมน์ที่แสดง)', 'sys', express='สร้างรายงานใหม่ (บทที่ 25 S-RD-03/04)', cols=[
  C('code', 'code10', nn=True, th='รหัสรายงานของผู้ใช้ เช่น U01'),
  C('base_code', 'code10', nn=True, th='รหัสรายงานต้นฉบับ เช่น 1.1.1'),
  C('name', 'str120', nn=True, th='ชื่อรายงาน (หัวรายงาน)'),
  C('params', 'json', nn=True, th='เงื่อนไขที่บันทึกไว้'),
  C('hidden_cols', 'json', th='คอลัมน์ที่ซ่อน'),
  C('landscape', 'bool', th='พิมพ์แนวนอน (ว่าง = ตามต้นฉบับ)'),
], uniq=[('company_id','code')]))

add(T('sys_api_key', 'กุญแจ API ให้ระบบอื่นเชื่อมต่อ (T7.5) — ทำงานในนามผู้ใช้ที่ผูกไว้ ในบริษัทนี้เท่านั้น สิทธิ์ตามผู้ใช้นั้น', 'sys', sync='server', express='(ใหม่)', cols=[
  lk('user_id', 'sys_user', 'ทำงานในนามผู้ใช้ (สิทธิ์ตามผู้ใช้นี้)', nn=True),
  C('name', 'str120', nn=True, th='ชื่อกุญแจ เช่น ระบบหน้าร้าน'),
  C('key_prefix', 'code20', nn=True, th='ส่วนต้นของกุญแจ (เปิดเผยได้ ใช้ค้นหา/แสดงในรายการ)'),
  C('key_hash', 'str100', nn=True, th='SHA-256 ของส่วนลับ (ไม่เก็บกุญแจจริง — แสดงครั้งเดียวตอนสร้าง)'),
  C('read_only', 'bool', nn=True, d='false', th='อ่านอย่างเดียว (GET เท่านั้น)'),
  C('expires_on', 'date', th='หมดอายุ (ว่าง = ไม่หมดอายุ)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=ยกเลิกแล้ว', chk=ST_ACTIVE),
  C('last_used_at', 'ts', th='ใช้ครั้งล่าสุด'),
  C('last_used_ip', 'str60', th='IP ที่ใช้ครั้งล่าสุด'),
  C('source_system', 'code30', th='ระบบที่ใช้กุญแจนี้ เช่น wts-living (HANDOFF ข้อ 87) — ตั้งแล้ว X-Source-System ต้องตรง · ว่าง = ตามที่คำขอส่งมา'),
  C('doc_scope', 'char1', nn=True, d="'S'", th='อ่าน/พิมพ์เอกสารผ่าน GET /api/v1/docs/:id/print: S=เฉพาะเอกสารที่ระบบเดียวกันส่งเข้ามา A=ทุกเอกสารของบริษัท (ตามสิทธิ์ผู้ใช้)', chk="doc_scope IN ('S','A')"),
], uniq=[('key_prefix',)]))

add(T('sys_mcp_client', 'แอป AI ภายนอกที่ลงทะเบียนเข้ามาเอง (MCP · OAuth Dynamic Client Registration RFC 7591 · HANDOFF 344) — เช่น Claude ChatGPT · ไม่ผูกบริษัท ไม่มีสิทธิ์อะไรจนกว่าผู้ใช้กดอนุญาต · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  C('client_id', 'code40', nn=True, th='รหัสแอปที่ออกให้ (เปิดเผยได้ — แอปส่งมาทุกครั้งที่ขออนุญาต)'),
  C('client_name', 'str120', nn=True, th='ชื่อแอปตามที่แอปแจ้งมาเอง (แสดงคู่กับชื่อเว็บปลายทางในหน้าขออนุญาต)'),
  C('redirect_uris', 'json', nn=True, th='ที่อยู่รับผลการอนุญาตที่แอปลงทะเบียน (https หรือเครื่องตัวเอง) — ที่อยู่อื่นไม่รับ'),
  C('created_ip', 'str60', th='IP ที่ลงทะเบียน'),
], uniq=[('client_id',)]))

add(T('sys_mcp_grant', 'การอนุญาตให้แอป AI ภายนอกอ่านข้อมูลบริษัทแทนผู้ใช้ (MCP อ่านอย่างเดียว · OAuth 2.1 · HANDOFF 344) — ผูก 1 ผู้ใช้ × 1 บริษัท × 1 แอป · สิทธิ์ไม่เกินสิทธิ์ของผู้ใช้ · เก็บเฉพาะ SHA-256 ของโทเคน · เพิกถอน = สถานะ I (ไม่ลบ) · ไม่อยู่ในแฟ้มสำรอง · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', cols=[
  lk('user_id', 'sys_user', 'ผู้ใช้ที่กดอนุญาต (แอปอ่านข้อมูลด้วยสิทธิ์ของผู้ใช้นี้)', nn=True),
  lk('client_ref', 'sys_mcp_client', 'แอปที่ได้รับอนุญาต', nn=True),
  C('client_name', 'str120', nn=True, th='ชื่อแอป ณ ตอนอนุญาต'),
  C('redirect_host', 'str200', nn=True, th='ชื่อเว็บที่รับผลการอนุญาต (เช่น claude.ai) — บอกว่าเป็นแอปของใครจริง'),
  C('scope', 'str100', nn=True, d="'buddy.read'", th='ขอบเขตที่อนุญาต (ระยะ 1 = buddy.read อ่านอย่างเดียว)'),
  C('resource', 'str200', nn=True, th='ที่อยู่ประตู MCP ที่โทเคนใช้ได้ (RFC 8707 — โทเคนใช้กับที่อื่นไม่ได้)'),
  C('access_hash', 'str100', th='SHA-256 ของโทเคนเข้าใช้ล่าสุด (อายุ 1 ชั่วโมง)'),
  C('access_expires', 'ts', th='โทเคนเข้าใช้หมดอายุ'),
  C('refresh_hash', 'str100', th='SHA-256 ของโทเคนต่ออายุล่าสุด (ใช้ได้ครั้งเดียว ได้ชุดใหม่ทุกครั้ง)'),
  C('refresh_expires', 'ts', th='โทเคนต่ออายุหมดอายุ (30 วันนับจากต่ออายุครั้งล่าสุด)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=เพิกถอนแล้ว', chk=ST_ACTIVE),
  C('revoked_at', 'ts', th='เพิกถอนเมื่อ'),
  lk('revoked_by', 'sys_user', 'ผู้เพิกถอน (ผู้ใช้เอง หรือผู้ดูแลระบบ)'),
  C('revoke_reason', 'str200', th='เหตุที่เพิกถอน'),
  C('last_used_at', 'ts', th='แอปเรียกครั้งล่าสุด'),
  C('last_used_ip', 'str60', th='IP ที่แอปเรียกครั้งล่าสุด'),
], uniq=[('access_hash',), ('refresh_hash',)], idx=[('company_id','user_id')]))

add(T('sys_pdpa_request', 'ทะเบียนคำขอของเจ้าของข้อมูลส่วนบุคคล (PDPA ม.30–36, บันทึกตาม ม.39) — ขอดู/ขอสำเนา ขอแก้ ขอลบ ขอคัดค้าน และผลการดำเนินการ (T0.17)', 'sys', sync='server', express='(ใหม่)', cols=[
  C('request_type', 'code10', nn=True, th='ACCESS=ขอดู/ขอรับสำเนา PORT=ขอโอนย้าย RECTIFY=ขอแก้ไข ERASE=ขอลบ/ทำให้ไม่ระบุตัวตน OBJECT=คัดค้าน/ระงับใช้', chk="request_type IN ('ACCESS','PORT','RECTIFY','ERASE','OBJECT')"),
  C('subject_type', 'code10', nn=True, th='CUSTOMER SUPPLIER SALESPERSON CONTACT EMPLOYEE', chk="subject_type IN ('CUSTOMER','SUPPLIER','SALESPERSON','CONTACT','EMPLOYEE')"),
  C('subject_id', 'uuid', th='id ของเจ้าของข้อมูล (ลูกค้า/ผู้จำหน่าย/พนักงานขาย/ผู้ติดต่อ)'),
  C('subject_code', 'code20', th='รหัสของเจ้าของข้อมูล (ไม่เก็บชื่อ — ทะเบียนนี้ต้องไม่เป็นที่เก็บข้อมูลส่วนบุคคลเสียเอง)'),
  C('received_on', 'date', nn=True, th='วันที่ได้รับคำขอ'),
  C('status', 'char1', nn=True, d="'D'", th='O=รอดำเนินการ D=ดำเนินการแล้ว R=ปฏิเสธ', chk="status IN ('O','D','R')"),
  C('erase_mode', 'code10', th='การลบที่ทำ: CONTACT=ลบข้อมูลติดต่อ FULL=ปิดบังทั้งหมด'),
  C('reason', 'str200', th='เหตุผล (เช่น เหตุที่ปฏิเสธ: ต้องเก็บเอกสารบัญชี/ภาษี 5 ปี)'),
  C('result', 'json', th='สิ่งที่ดำเนินการ (ชื่อช่อง/จำนวนแถว — ไม่เก็บค่าข้อมูล)'),
  C('completed_on', 'date', th='วันที่ดำเนินการเสร็จ/แจ้งผล'),
], idx=[('company_id','received_on')]))

add(T('sys_secret', 'ค่าลับของบริษัท (เข้ารหัส AES-256-GCM ด้วยกุญแจของเครื่องแม่ข่าย) เช่น กุญแจ API ของ Claude (T7.7) — ไม่ส่งกลับหน้าจอ ไม่อยู่ในแฟ้มสำรอง/คัดลอกบริษัท', 'sys', sync='server', express='(ใหม่)', cols=[
  C('code', 'code20', nn=True, th='ชนิดค่าลับ เช่น ANTHROPIC_KEY'),
  C('value_enc', 'text', nn=True, th='ค่าที่เข้ารหัสแล้ว (iv.tag.ciphertext แบบ base64)'),
  C('hint', 'str60', th='ส่วนท้ายสำหรับแสดง เช่น …abcd'),
], uniq=[('company_id','code')]))

add(T('sys_source_status', 'สถานะคิวส่งเอกสารของโปรแกรมอื่น (WTS-POS WTS-SOP …) ที่รายงานเข้ามาด้วยกุญแจ API — Hub แสดง SyncStatus รวม + ตัวเลขสำคัญต่อไทล์ (docs/17 B6.2) · แถวเดียวต่อบริษัทต่อระบบ เขียนทับทุกครั้ง', 'sys', sync='server', express='(ใหม่)', cols=[
  C('source_system', 'code30', nn=True, th='ระบบต้นทาง เช่น wts-pos wts-sop'),
  C('pending', 'int', nn=True, d='0', th='จำนวนรายการรอส่งเข้า Buddy'),
  C('failed', 'int', nn=True, d='0', th='จำนวนรายการส่งไม่ผ่าน (ต้องแก้ที่ต้นทาง)'),
  C('oldest_pending_at', 'ts', th='รายการรอส่งที่เก่าที่สุดเกิดเมื่อ'),
  C('last_sent_at', 'ts', th='ส่งเข้า Buddy สำเร็จล่าสุดเมื่อ'),
  C('message', 'str200', th='ข้อความจากต้นทาง เช่น เหตุที่ส่งไม่ผ่าน'),
  C('metric_label', 'str60', th='ชื่อตัวเลขสำคัญที่แสดงบนไทล์ เช่น ยอดขายวันนี้'),
  C('metric_value', 'str40', th='ตัวเลขสำคัญ (ข้อความทศนิยม/ข้อความ) เช่น 12345.00'),
  C('reported_at', 'ts', nn=True, d='now()', th='รายงานล่าสุดเมื่อ (เวลาเซิร์ฟเวอร์ Buddy)'),
], uniq=[('company_id','source_system')]))

add(T('sys_ai_usage', 'การเรียกใช้ AI อ่านบิล (T7.7) — จำนวนโทเคนและค่าใช้จ่าย ใช้คุมเพดานรายเดือน', 'sys', sync='server', express='(ใหม่)', cols=[
  lk('user_id', 'sys_user', 'ผู้เรียกใช้'),
  C('purpose', 'code20', nn=True, d="'BILL'", th='งานที่ใช้ BILL=อ่านบิล'),
  C('model', 'str60', th='รุ่นโมเดลที่ตอบจริง'),
  C('input_tokens', 'int', nn=True, d='0', th='โทเคนขาเข้า (ไม่รวมแคช)'),
  C('output_tokens', 'int', nn=True, d='0', th='โทเคนขาออก'),
  C('cache_read_tokens', 'int', nn=True, d='0', th='โทเคนที่อ่านจากแคช'),
  C('cache_write_tokens', 'int', nn=True, d='0', th='โทเคนที่เขียนแคช'),
  C('cost_usd', 'qty', nn=True, d='0', th='ค่าใช้จ่ายโดยประมาณ (ดอลลาร์สหรัฐ) ตามราคาต่อโทเคน'),
  C('units', 'qty', nn=True, d='0', th='หน่วย AI ที่นับครั้งนี้ (HANDOFF 340 · aiUnits ใน packages/core/src/ai-units.ts: งาน × รุ่น · ไม่สำเร็จ/ถามวิธีใช้งาน = 0) — คิดตอนบันทึก กติกาเปลี่ยนภายหลังไม่ย้อนแก้ของเดิม'),
  C('status', 'code10', nn=True, th='OK / ERROR / REFUSED'),
  C('file_name', 'str200', th='ชื่อแฟ้มที่อ่าน'),
  C('file_size', 'int', th='ขนาดแฟ้ม (ไบต์)'),
  C('message', 'str500', th='ข้อความผิดพลาด'),
]))

add(T('sys_ai_topup', 'ชุดเติมหน่วย AI ของลูกค้าผู้ใช้บริการ (HANDOFF 340 · เจ้าของ 17/12/2569 "ทำตามที่แนะนำ แบบ ก.") — ผู้ให้บริการเติมให้หลังลูกค้าชำระ · ใช้หลังโควตาของเดือนหมด เรียงตามวันหมดอายุ · คงเหลือคำนวณสดจากการใช้รายเดือน (ไม่เก็บยอด) · ยกเลิก = สถานะ C ไม่ลบ · อยู่เฉพาะเซิร์ฟเวอร์', 'sys', sync='server', express='(ใหม่)', company=False, cols=[
  lk('tenant_id', 'sys_tenant', 'ลูกค้าผู้ใช้บริการ', nn=True),
  C('pack_code', 'code20', nn=True, th='ชุดเติม (AI_TOPUP_PACKS เช่น U300 U1500 · OTHER = กำหนดเอง)'),
  C('units', 'int', nn=True, th='จำนวนหน่วย AI ที่เติม', chk='units > 0'),
  C('price', 'money', nn=True, d='0', th='ราคาที่เรียกเก็บ (บาท ไม่รวม VAT · 0 = แถมให้)'),
  C('valid_from', 'date', nn=True, th='ใช้ได้ตั้งแต่ (เดือนที่เติม)'),
  C('valid_to', 'date', nn=True, th='ใช้ได้ถึงวันที่ (ค่าเริ่มต้น 12 เดือนนับจากวันเติม)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้ได้ C=ยกเลิก (เติมผิด/คืนเงิน — ไม่ลบ)', chk="status IN ('A','C')"),
  C('ref_no', 'str60', th='เลขที่ใบเสร็จ/ใบแจ้งหนี้ที่ลูกค้าชำระ'),
  C('remark', 'str200', th='หมายเหตุ / เหตุที่ยกเลิก'),
]))

# =====================================================================
# GL setup (needed by md)
# =====================================================================
add(T('gl_fiscal_year', 'ปีบัญชี', 'gl', express='ISPRD', cols=[
  C('code', 'code10', nn=True, th='รหัสปี เช่น 2569'),
  C('start_date', 'date', nn=True, th='วันเริ่มปีบัญชี', src='ISPRD.BEG1'),
  C('end_date', 'date', nn=True, th='วันสิ้นปีบัญชี', src='ISPRD.END12'),
  C('status', 'char1', nn=True, d="'O'", th='O=เปิด C=ปิดบัญชีแล้ว', chk="status IN ('O','C')"),
  C('closed_at', 'ts', th='วันที่ประมวลผลสิ้นปี'),
], uniq=[('company_id','code')], note='Express เก็บ 24 งวด (ปีนี้ + ปีหน้า) ในแถวเดียว ระบบใหม่เก็บปีละแถว ไม่จำกัดจำนวนปี'))

add(T('gl_period', 'งวดบัญชี (เดือน) และสถานะปิดงวด', 'gl', express='ISPRD.BEGn/ENDn/LOCKn', cols=[
  lk('fiscal_year_id', 'gl_fiscal_year', 'ปีบัญชี', nn=True),
  C('period_no', 'smallint', nn=True, th='งวดที่ 1–12 (13 = งวดปรับปรุงปิดบัญชี)', chk='period_no BETWEEN 1 AND 13'),
  C('start_date', 'date', nn=True, th='วันเริ่มงวด', src='ISPRD.BEGn'),
  C('end_date', 'date', nn=True, th='วันสิ้นงวด', src='ISPRD.ENDn'),
  C('is_locked', 'bool', nn=True, d='false', th='ล็อกงวด ห้ามบันทึก/แก้ไข (ปลดล็อกได้ · งวดที่ปิดงวดแล้วล็อกเสมอ)', src='ISPRD.LOCKn'),
  lk('locked_by', 'sys_user', 'ผู้ล็อกงวด'),
  C('locked_at', 'ts', th='เวลาที่ล็อกงวด'),
  C('is_closed', 'bool', nn=True, d='false', th='ปิดงวด (ประมวลผล) แล้ว — เปิดกลับได้เฉพาะผู้มีสิทธิ์พร้อมเหตุผล (เจ้าของ 02/12/2569 HANDOFF 232)', chk='NOT is_closed OR is_locked'),
  lk('closed_by', 'sys_user', 'ผู้ปิดงวด (ประมวลผล)'),
  C('closed_at', 'ts', th='เวลาที่ปิดงวด (ประมวลผล)'),
], uniq=[('company_id','fiscal_year_id','period_no')]))

add(T('gl_account', 'ผังบัญชี', 'gl', express='GLACC', cols=[
  C('account_no', 'code20', nn=True, th='เลขที่บัญชี (ตาม mask เช่น 9999-99)', src='GLACC.ACCNUM'),
  C('name_th', 'str120', nn=True, th='ชื่อบัญชีภาษาไทย', src='GLACC.ACCNAM'),
  C('name_en', 'str120', th='ชื่อบัญชีภาษาอังกฤษ', src='GLACC.ACCNAM2'),
  lk('parent_id', 'gl_account', 'บัญชีคุม', 'GLACC.PARENT'),
  C('level', 'smallint', nn=True, d='1', th='ระดับบัญชี 1–9', src='GLACC.LEVEL'),
  C('account_group', 'char1', nn=True, th='หมวด 1=สินทรัพย์ 2=หนี้สิน 3=ทุน 4=รายได้ 5=ค่าใช้จ่าย', src='GLACC.GROUP', chk="account_group IN ('1','2','3','4','5')"),
  C('is_control', 'bool', nn=True, d='false', th='บัญชีคุม (ห้ามลงรายการโดยตรง)', src='GLACC.ACCTYP (1=คุม 0=ย่อย)'),
  C('normal_side', 'char1', nn=True, th='ยอดปกติ D=เดบิต C=เครดิต', src='GLACC.NATURE (0=D 1=C)', chk="normal_side IN ('D','C')"),
  C('use_department', 'bool', nn=True, d='false', th='ต้องระบุแผนกเมื่อลงบัญชี', src='GLACC.USEDEP'),
  C('use_project', 'bool', nn=True, d='false', th='ต้องระบุโครงการ/Job', src='GLACC.USEJOB'),
  C('consol_account', 'code20', th='บัญชีสำหรับรวมงบ', src='GLACC.CONSOL'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='GLACC.STATUS', chk=ST_ACTIVE),
], uniq=[('company_id','account_no')]))

add(T('gl_journal_book', 'สมุดรายวัน (00 ทั่วไป 01 จ่าย 02 รับ 03 ขาย 04 ซื้อ …)', 'gl', express="ISRUN (DOCTYP='GL') + ISTAB TABTYP 10", cols=[
  C('code', 'code10', nn=True, th='รหัสสมุด เช่น 00', src='ISRUN.DOCCOD'),
  C('prefix', 'code10', nn=True, th='prefix เลขที่ใบสำคัญ เช่น JV PV RV SV UV', src='ISRUN.PREFIX'),
  C('name_th', 'str120', nn=True, th='ชื่อสมุด', src='ISRUN.POSDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISRUN.POSDES2'),
  lk('template_id', 'gl_template', 'แม่แบบรายการบัญชีเริ่มต้น'),
  C('approve_level', 'smallint', nn=True, d='0', th='ระดับอนุมัติ'),
  C('approve_method', 'char1', th='วิธีการพิมพ์หรือรับรอง 1=พิมพ์ก่อนรับรอง 2=รับรองก่อนพิมพ์', src='ISRUN.APPROV_MET'),
  C('reprint_level', 'smallint', th='พิมพ์ใบสำคัญซ้ำ ต้องขออนุมัติระดับ', src='ISRUN.REPRN_LEV'),
], uniq=[('company_id','code')]))

add(T('gl_default_account', 'บัญชีมาตรฐานสำหรับลงบัญชีอัตโนมัติ (34 บทบาท) — ชั้นที่ 3 ของการหาบัญชี', 'gl', express='ISINFO.ACCNUM00–ACCNUM34 (เริ่มระบบ 5.2)', cols=[
  C('role', 'code30', nn=True, th='บทบาทบัญชี เช่น CASH AR INVENTORY OUTPUT_VAT (ดู seed)'),
  lk('account_id', 'gl_account', 'บัญชี', nn=True),
], uniq=[('company_id','role')]))

add(T('gl_account_rule', 'แนวทางลงบัญชีที่ผู้ใช้สอน (เจ้าของ 12/12/2569 "ให้ผู้ใช้สอนการลงบัญชีตัวอย่างไว้ให้ … ระบบจะได้เรียนรู้ของแต่ละบริษัท") — AI อ่านบิล: ผู้ขาย/คำในรายการ → เลขที่บัญชี ใช้ก่อนประวัติการลงบัญชีและ AI · แยกตามบริษัท', 'gl', sync='server', express='(ใหม่)', cols=[
  C('match_type', 'char1', nn=True, th='T=เลขผู้เสียภาษีผู้ขาย N=ชื่อผู้ขายมีคำนี้ K=รายการในบิลมีคำนี้', chk="match_type IN ('T','N','K')"),
  C('match_text', 'str120', nn=True, th='เลขผู้เสียภาษี 13 หลัก หรือคำที่ค้นหา (ไม่สนตัวพิมพ์เล็ก/ใหญ่)'),
  lk('account_id', 'gl_account', 'บัญชีที่ลง (เดบิต)', nn=True),
  C('note', 'str200', th='หมายเหตุ เช่น ชื่อผู้ขายตอนสอน'),
], uniq=[('company_id','match_type','match_text')]))

add(T('gl_bill_category', 'หมวดของกล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปบิลจากมือถือ … สะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชีโดย AI") — โฟลเดอร์ที่ผู้ถ่ายเลือก · สมุด/บัญชีที่จ่ายตั้งต้นเมื่อให้ AI ลงบัญชี', 'gl', sync='server', express='(ใหม่)', cols=[
  C('code', 'code10', nn=True, th='รหัสหมวด'),
  C('name_th', 'str100', nn=True, th='ชื่อหมวด เช่น ค่าน้ำมัน ค่ารับรอง'),
  C('name_en', 'str100', th='ชื่อภาษาอังกฤษ'),
  C('icon', 'str10', th='ไอคอน (อีโมจิ) บนปุ่มหมวดในมือถือ'),
  lk('journal_book_id', 'gl_journal_book', 'สมุดรายวันที่ลง (ตั้งต้นเมื่อให้ AI อ่าน)'),
  lk('credit_account_id', 'gl_account', 'บัญชีที่จ่าย (เครดิต) ตั้งต้น เช่น เงินสดย่อย'),
  C('sort', 'smallint', nn=True, d='0', th='ลำดับแสดง'),
], uniq=[('company_id','code')]))

add(T('gl_bill_inbox', 'กล่องบิล: รูป/PDF บิลที่ผู้ใช้ถ่ายจากมือถือรอลงบัญชี (เจ้าของ 13/12/2569) — ทุกคนที่เข้าระบบส่งได้ เห็นเฉพาะของตัวเอง · ฝ่ายบัญชีเห็นทั้งหมดตามเดือน×หมวด แล้วให้ AI อ่านลงสมุดรายวัน · ลงแล้วไฟล์ย้ายไปเป็นไฟล์แนบของใบสำคัญ (attachment_id)', 'gl', sync='server', express='(ใหม่)', cols=[
  lk('category_id', 'gl_bill_category', 'หมวด (โฟลเดอร์)'),
  C('bill_month', 'date', nn=True, th='เดือนของบิล (วันที่ 1 ของเดือน)'),
  C('amount', 'money', th='ยอดเงินที่ผู้ถ่ายใส่ (ไม่บังคับ)'),
  C('note', 'str200', th='หมายเหตุของผู้ถ่าย'),
  C('name', 'str200', nn=True, th='ชื่อไฟล์'),
  C('mime', 'str100', nn=True, th='ชนิดไฟล์ image/jpeg image/png image/webp application/pdf'),
  C('original_bytes', 'int', nn=True, th='ขนาดไฟล์ก่อนย่อ (ไบต์)'),
  C('bytes', 'int', nn=True, th='ขนาดที่เก็บ (ไบต์)'),
  C('encoding', 'code10', th='gzip = เก็บแบบบีบอัด · ว่าง = เก็บตามเดิม', chk="encoding IN ('gzip')"),
  C('data', 'text', nn=True, d="''", th='ไฟล์ (base64) — ว่างเมื่ออยู่ในที่เก็บไฟล์ หรือย้ายไปเป็นไฟล์แนบแล้ว'),
  C('storage_key', 'str200', th='ที่อยู่ไฟล์ใน R2 <company_id>/attachment/<uuid>.<ext> — ว่าง = อยู่ในช่อง data หรือย้ายไปไฟล์แนบแล้ว'),
  C('status', 'char1', nn=True, d="'W'", th='W=รอลงบัญชี P=ลงบัญชีแล้ว X=ไม่ใช้', chk="status IN ('W','P','X')"),
  lk('journal_id', 'gl_journal', 'ใบสำคัญที่ลงบัญชีบิลนี้'),
  lk('attachment_id', 'doc_attachment', 'ไฟล์แนบของใบสำคัญ (ไฟล์ย้ายไปแล้ว)'),
], idx=[('company_id','bill_month'), ('journal_id',)]))

add(T('gl_journal_route', 'ประเภทรายการ → สมุดรายวันที่ใช้ลงบัญชี', 'gl', express='ISINFO.*JNL (CRESALJNL, ARRCPJNL …)', cols=[
  C('txn_kind', 'code30', nn=True, th='ประเภทรายการ เช่น CREDIT_SALE AR_RECEIPT PASS_CHEQUE_RCV'),
  lk('journal_book_id', 'gl_journal_book', 'สมุดรายวัน', nn=True),
], uniq=[('company_id','txn_kind')]))

add(T('gl_posting_rule', 'กฎการลงบัญชีอัตโนมัติ: เอกสารแต่ละชนิดลง Dr/Cr บทบาทใด ด้วยยอดใด', 'gl', express='(ใหม่ — ทำให้ตรรกะที่ Express ฝังในโปรแกรมเป็นข้อมูล)', cols=[
  C('doc_class', 'code4', nn=True, th='หมวดเอกสาร (doc_header.doc_class) เช่น IV RE RR CN'),
  C('seq', 'smallint', nn=True, th='ลำดับบรรทัด'),
  C('condition', 'code40', th='เงื่อนไข เช่น PERPETUAL_ONLY, VAT_ACCRUAL, VAT_CASH, HAS_DEPOSIT'),
  C('side', 'char1', nn=True, th='D หรือ C', chk="side IN ('D','C')"),
  C('account_role', 'code30', nn=True, th='บทบาทบัญชีที่ต้องหา เช่น AR SALES OUTPUT_VAT'),
  C('amount_source', 'code40', nn=True, th='ยอดที่ใช้ เช่น H.net_amount H.vat_amount L.cost_amount P.amount'),
  C('per', 'char1', nn=True, d="'H'", th='H=ต่อเอกสาร L=ต่อบรรทัดรายการ P=ต่อบรรทัดวิธีชำระ S=ต่อรายการตัดหนี้', chk="per IN ('H','L','P','S')"),
  C('description', 'str200', th='คำอธิบาย'),
  C('is_assumed', 'bool', nn=True, d='false', th='คู่มือไม่ได้ระบุ ผู้ออกแบบอนุมาน — ต้องให้ผู้สอบบัญชียืนยัน'),
], uniq=[('company_id','doc_class','seq')]))

add(T('gl_template', 'แม่แบบรายการบัญชี', 'gl', express='GLTPL', cols=[
  C('code', 'code10', nn=True, th='รหัสแม่แบบ', src='GLTPL.TPLCOD'),
  C('name', 'str120', nn=True, th='คำอธิบาย', src='GLTPL.DESCRP'),
  C('name_en', 'str120', th='คำอธิบายภาษาอังกฤษ', src='GLTPL.DESCRP2'),
], uniq=[('company_id','code')]))
add(T('gl_template_line', 'บรรทัดของแม่แบบ', 'gl', express='GLTPLIT', cols=[
  lk('template_id', 'gl_template', 'แม่แบบ', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  lk('account_id', 'gl_account', 'บัญชี', 'GLTPLIT.ACCNUM'),
  lk('department_id', 'md_department', 'แผนก', 'GLTPLIT.DEPCOD'),
  C('description', 'str120', th='คำอธิบาย', src='GLTPLIT.DESCRP'),
  C('side', 'char1', nn=True, th='D/C', src='GLTPLIT.JNLTYP (0=D 1=C)', chk="side IN ('D','C')"),
  C('amount', 'money', th='จำนวนเงิน (ว่าง = ให้ป้อน)', src='GLTPLIT.AMOUNT'),
], uniq=[('template_id','line_no')]))

# =====================================================================
# MASTER DATA
# =====================================================================
add(T('md_lookup_type', 'ชนิดตารางอ้างอิง (TABTYP)', 'md', express='ISTAB.TABTYP', company=False, cols=[
  C('code', 'code4', nn=True, th='รหัสชนิด เช่น 22 หมวดสินค้า 40 เขตการขาย'),
  C('name_th', 'str120', nn=True, th='ชื่อชนิด'),
  C('has_rate', 'bool', nn=True, d='false', th='มีช่องอัตรา/ตัวเลข'),
], uniq=[('code',)]))

add(T('md_lookup', 'ตารางอ้างอิงทั่วไป (หมวดสินค้า เขตการขาย ขนส่งโดย เหตุผลยกเลิก ประเภทลูกค้า ฯลฯ)', 'md', express='ISTAB', cols=[
  C('type_code', 'code4', nn=True, th='ชนิด (md_lookup_type.code)', src='ISTAB.TABTYP'),
  C('code', 'code10', nn=True, th='รหัส', src='ISTAB.TYPCOD'),
  C('short_th', 'str30', th='ชื่อย่อไทย', src='ISTAB.SHORTNAM'),
  C('short_en', 'str30', th='ชื่อย่ออังกฤษ', src='ISTAB.SHORTNAM2'),
  C('name_th', 'str120', nn=True, th='ชื่อเต็มไทย', src='ISTAB.TYPDES'),
  C('name_en', 'str120', th='ชื่อเต็มอังกฤษ', src='ISTAB.TYPDES2'),
  C('rate', 'qty', th='อัตรา/ตัวเลขประกอบ', src='ISTAB.FLD02'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='ISTAB.STATUS', chk=ST_ACTIVE),
], uniq=[('company_id','type_code','code')]))

add(T('md_unit', 'หน่วยนับ', 'md', express="ISTAB TABTYP '20'", cols=[
  C('code', 'code10', nn=True, th='รหัสหน่วย เช่น PC MT', src='ISTAB.TYPCOD'),
  C('name_th', 'str60', nn=True, th='ชื่อหน่วย', src='ISTAB.TYPDES'),
  C('name_en', 'str60', th='ชื่อภาษาอังกฤษ', src='ISTAB.TYPDES2'),
  C('short_th', 'str30', th='ชื่อย่อไทย', src='ISTAB.SHORTNAM'),
  C('short_en', 'str30', th='ชื่อย่ออังกฤษ', src='ISTAB.SHORTNAM2'),
  C('rate', 'qty', th='อัตรา: ตัวคูณให้เป็นหน่วยย่อย เช่น โหล = 12 (คู่มือหน้า 87)', src='ISTAB.FLD02'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_warehouse', 'คลังสินค้า', 'md', express="ISTAB TABTYP '21'", cols=[
  C('code', 'code10', nn=True, th='รหัสคลัง เช่น HO SW', src='ISTAB.TYPCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อคลัง', src='ISTAB.TYPDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISTAB.TYPDES2'),
  C('short_th', 'str30', th='ชื่อย่อไทย', src='ISTAB.SHORTNAM'),
  C('short_en', 'str30', th='ชื่อย่ออังกฤษ', src='ISTAB.SHORTNAM2'),
  lk('branch_id', 'sys_branch', 'สาขาที่คลังสังกัด'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_department', 'แผนก / ศูนย์ต้นทุน', 'md', express="ISTAB TABTYP '50'", cols=[
  C('code', 'code10', nn=True, th='รหัสแผนก', src='ISTAB.TYPCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อเต็มไทย', src='ISTAB.TYPDES'),
  C('name_en', 'str120', th='ชื่อเต็มอังกฤษ', src='ISTAB.TYPDES2'),
  C('short_name_th', 'str30', th='ชื่อย่อไทย (คู่มือบทที่ 6 หน้า 90)', src='ISTAB.SHORTNAM'),
  C('short_name_en', 'str30', th='ชื่อย่ออังกฤษ', src='ISTAB.SHORTNAM2'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_bank', 'ธนาคาร', 'md', express="ISTAB TABTYP '01'", cols=[
  C('code', 'code10', nn=True, th='รหัสธนาคาร', src='ISTAB.TYPCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อธนาคาร', src='ISTAB.TYPDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISTAB.TYPDES2'),
  C('short_th', 'str30', th='ชื่อย่อไทย', src='ISTAB.SHORTNAM'),
  C('short_en', 'str30', th='ชื่อย่ออังกฤษ', src='ISTAB.SHORTNAM2'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_project', 'โครงการ / Job', 'md', express='JBMAS', cols=[
  C('code', 'code10', nn=True, th='รหัสโครงการ', src='JBMAS.JOBCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อโครงการ', src='JBMAS.JOBNAM'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='JBMAS.JOBNAM2'),
  lk('customer_id', 'md_customer', 'ลูกค้า', 'JBMAS.CUSCOD'),
  C('start_date', 'date', th='วันเริ่ม', src='JBMAS.BEGIN'),
  C('end_date', 'date', th='วันสิ้นสุด', src='JBMAS.END'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ A=กำลังทำ I=ปิดแล้ว (ปิดแล้วใช้ในเอกสารใหม่ไม่ได้ — เจ้าของ 17/11/2569)', src='JBMAS.STATUS', chk=ST_ACTIVE),
  C('ref_no', 'code30', th='เลขที่สัญญา/PO ของลูกค้า', src='JBMAS.PONUM'),
  C('manager', 'str60', th='ผู้รับผิดชอบ', src='JBMAS.MANAGER'),
  C('contract_amount', 'money', th='มูลค่าสัญญา (รายได้ที่คาด)'),
  C('note', 'text', th='หมายเหตุ'),
], uniq=[('company_id','code')]))
add(T('md_project_budget', 'งบประมาณโครงการ — รายบัญชี (เจ้าของ 17/11/2569) หรือแยกขั้นตอน/รหัสต้นทุนแบบ Express', 'md', express='JBLIST', cols=[
  lk('project_id', 'md_project', 'โครงการ', nn=True),
  lk('account_id', 'gl_account', 'บัญชีที่ตั้งงบ (งบรายบัญชี)'),
  C('phase', 'code10', th='ขั้นตอน', src='JBLIST.PHASE'),
  C('cost_code', 'code10', th='รหัสต้นทุน', src='JBLIST.COSCOD'),
  C('est_expense', 'money', th='ประมาณการค่าใช้จ่าย', src='JBLIST.ESTEXP'),
  C('est_revenue', 'money', th='ประมาณการรายได้', src='JBLIST.ESTREV'),
], uniq=[('project_id','phase','cost_code'),('project_id','account_id')]))

add(T('md_item_account_group', 'กลุ่มบัญชีสินค้า — ชั้นที่ 2 ของการหาบัญชีสำหรับสินค้า', 'md', express="ISACC (ACCTYP='S')", cols=[
  C('code', 'code10', nn=True, th='รหัสกลุ่ม', src='ISACC.ACCCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อกลุ่ม', src='ISACC.ACCDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISACC.ACCDES2'),
  C('cost_method', 'char1', th='F=FIFO A=ถัวเฉลี่ย (ว่าง=ตามค่าบริษัท)', src='ISACC.METHOD', chk="cost_method IS NULL OR cost_method IN ('F','A')"),
  C('item_specific', 'bool', nn=True, d='false', th='กลุ่มเฉพาะของสินค้าบริการ/รายได้อื่น/ค่าใช้จ่ายอื่น 1 รายการ (Express METHOD=\'-\') — ไม่แสดงในรายการกลุ่มบัญชี แก้ที่หน้าจอสินค้า', src="ISACC.METHOD='-'"),
  lk('inventory_account_id', 'gl_account', 'บัญชีสินค้า (ค่าใช้จ่าย สำหรับรหัสค่าใช้จ่ายอื่น)', 'ISACC.ACCNUM01'),
  lk('cogs_account_id', 'gl_account', 'บัญชีต้นทุนขาย', 'ISACC.ACCNUM02'),
  lk('sales_account_id', 'gl_account', 'บัญชีขาย', 'ISACC.ACCNUM03'),
  lk('sales_return_account_id', 'gl_account', 'บัญชีรับคืน', 'ISACC.ACCNUM04'),
  lk('purchase_account_id', 'gl_account', 'บัญชีซื้อ (Periodic)', 'ISACC.ACCNUM05'),
  lk('purchase_return_account_id', 'gl_account', 'บัญชีส่งคืน (Periodic)', 'ISACC.ACCNUM06'),
], uniq=[('company_id','code')]))

add(T('md_item', 'สินค้า / บริการ / รหัสค่าใช้จ่ายอื่น / รหัสรายได้อื่น', 'md', express='STMAS', cols=[
  C('code', 'code30', nn=True, th='รหัสสินค้า', src='STMAS.STKCOD'),
  C('item_type', 'char1', nn=True, d="'0'", th='0=สินค้า 1=สินค้าชุดธรรมดา 2=สินค้าชุดพิเศษ 3=สินค้าบริการ 4=รายได้อื่น 5=ค่าใช้จ่ายอื่น', src='STMAS.STKTYP', chk="item_type IN ('0','1','2','3','4','5')"),
  C('barcode', 'code30', th='บาร์โค้ด', src='STMAS.BARCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อสินค้า', src='STMAS.STKDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='STMAS.STKDES2'),
  C('item_level', 'code4', th='ระดับสินค้า (วัตถุดิบ/ประกอบ/สำเร็จรูป) lookup 23', src='STMAS.STKLEV'),
  C('category_code', 'code10', th='หมวดสินค้า lookup 22', src='STMAS.STKGRP'),
  lk('account_group_id', 'md_item_account_group', 'กลุ่มบัญชีสินค้า', 'STMAS.ACCCOD'),
  lk('base_unit_id', 'md_unit', 'หน่วยนับหลัก (หน่วยเล็ก)', 'STMAS.QUCOD'),
  lk('count_unit_id', 'md_unit', 'หน่วยนับสต๊อก/ตรวจนับ', 'STMAS.CQUCOD'),
  C('count_factor', 'qty', th='ตัวคูณหน่วยตรวจนับ', src='STMAS.CFACTOR'),
  lk('purchase_unit_id', 'md_unit', 'หน่วยซื้อ', 'STMAS.PQUCOD'),
  C('purchase_factor', 'qty', nn=True, d='1', th='ตัวคูณหน่วยซื้อ', src='STMAS.PFACTOR'),
  lk('sales_unit_id', 'md_unit', 'หน่วยขาย', 'STMAS.SQUCOD'),
  C('sales_factor', 'qty', nn=True, d='1', th='ตัวคูณหน่วยขาย', src='STMAS.SFACTOR'),
  C('std_cost', 'qty', th='ราคาทุนมาตรฐาน', src='STMAS.STNPR'),
  C('price_1', 'qty', th='ราคาขาย 1', src='STMAS.SELLPR1'),
  C('price_2', 'qty', th='ราคาขาย 2', src='STMAS.SELLPR2'),
  C('price_3', 'qty', th='ราคาขาย 3', src='STMAS.SELLPR3'),
  C('price_4', 'qty', th='ราคาขาย 4', src='STMAS.SELLPR4'),
  C('price_5', 'qty', th='ราคาขาย 5', src='STMAS.SELLPR5'),
  C('vat_code', 'char1', th='ประเภท VAT ของสินค้า (0=ยกเว้น 1=มี VAT 2=อัตรา 0% ว่าง=มี VAT)', src='STMAS.VATCOD'),
  C('allow_negative', 'char1', th='Y/N/A=ตามค่าบริษัท', src='STMAS.NEGALLOW'),
  lk('default_supplier_id', 'md_supplier', 'ผู้จำหน่ายหลัก', 'STMAS.SUPCOD'),
  lk('substitute_item_id', 'md_item', 'สินค้าทดแทน', 'STMAS.STKCODS'),
  C('packing', 'str30', th='บรรจุ/หีบห่อ', src='STMAS.PACKING'),
  C('udf_1', 'str30', th='ช่องกำหนดเอง 1 (ISINFO.ST_STR1)', src='STMAS.STR1'),
  C('udf_2', 'str30', th='ช่องกำหนดเอง 2', src='STMAS.STR2'),
  C('udf_3', 'str30', th='ช่องกำหนดเอง 3', src='STMAS.STR3'),
  C('udf_4', 'str30', th='ช่องกำหนดเอง 4', src='STMAS.STR4'),
  C('udf_date_1', 'date', th='วันที่กำหนดเอง (เช่น วันหมดอายุ)', src='STMAS.DAT1'),
  C('udf_date_2', 'date', th='วันที่กำหนดเอง 2', src='STMAS.DAT2'),
  C('udf_num_1', 'qty', th='ตัวเลขกำหนดเอง', src='STMAS.NUM1'),
  C('remark', 'text', th='หมายเหตุ', src='STMAS.REMARK'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='STMAS.STATUS', chk=ST_ACTIVE),
  C('inactive_date', 'date', th='วันที่เลิกใช้', src='STMAS.INACTDAT'),
], uniq=[('company_id','code')], idx=[('company_id','barcode'),('company_id','name_th')],
 note='ยอดคงเหลือ/ราคาซื้อขายล่าสุด (TOTBAL, LPURPR, LSELLPR …) ไม่เก็บในแฟ้มหลัก ย้ายไป inv_stock_balance ซึ่งคำนวณจากรายการ'))

add(T('md_item_bom', 'ส่วนประกอบสินค้าชุด', 'md', express='STBOM', cols=[
  lk('parent_item_id', 'md_item', 'สินค้าชุด', 'STBOM.PSTKCOD', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ', src='STBOM.SEQNUM'),
  lk('component_item_id', 'md_item', 'สินค้าประกอบ', 'STBOM.STKCOD', nn=True),
  C('qty', 'qty', nn=True, th='จำนวนต่อชุด', src='STBOM.BOMQTY'),
  C('std_cost', 'qty', th='ราคาทุน', src='STBOM.STNPR'),
  C('sell_price', 'qty', th='ราคาขาย', src='STBOM.SELLPR'),
  lk('warehouse_id', 'md_warehouse', 'คลังที่ตัดส่วนประกอบ', 'STBOM.LOCCOD'),
], uniq=[('parent_item_id','line_no')]))

add(T('md_item_price_break', 'ตารางราคาตามปริมาณ/ช่วงเวลา', 'md', express='STPRI', cols=[
  lk('item_id', 'md_item', 'สินค้า', 'STPRI.STKCOD', nn=True),
  lk('unit_id', 'md_unit', 'หน่วย', 'STPRI.QU'),
  C('factor', 'qty', th='ตัวคูณ', src='STPRI.FACTOR'),
  C('min_qty', 'qty', nn=True, th='ปริมาณขั้นต่ำ', src='STPRI.QTY'),
  C('is_percent', 'bool', nn=True, d='false', th='ราคาเป็น % ส่วนลด', src='STPRI.PERCENT'),
  C('price_1', 'qty', th='ราคา 1', src='STPRI.SELLPR1'),
  C('price_2', 'qty', th='ราคา 2', src='STPRI.SELLPR2'),
  C('price_3', 'qty', th='ราคา 3', src='STPRI.SELLPR3'),
  C('price_4', 'qty', th='ราคา 4', src='STPRI.SELLPR4'),
  C('price_5', 'qty', th='ราคา 5', src='STPRI.SELLPR5'),
  C('start_date', 'date', th='วันเริ่ม', src='STPRI.START'),
  C('end_date', 'date', th='วันสิ้นสุด', src='STPRI.END'),
]))

add(T('md_item_reorder', 'จุดสั่งซื้อแยกคลัง/ช่วงเวลา', 'md', express='STMIN', cols=[
  lk('item_id', 'md_item', 'สินค้า', 'STMIN.STKCOD', nn=True),
  lk('warehouse_id', 'md_warehouse', 'คลัง', 'STMIN.LOCCOD', nn=True),
  C('start_mmdd', 'code4', nn=True, th='เดือน/วันที่เริ่ม (MMDD)', src='STMIN.MMDD'),
  C('min_qty', 'qty', th='จุดสั่งซื้อ', src='STMIN.MINQTY'),
  C('max_qty', 'qty', th='จำนวนสูงสุด', src='STMIN.MAXQTY'),
  C('order_qty', 'qty', th='ซื้อครั้งละ', src='STMIN.REOQTY'),
  C('projected_sales', 'qty', th='ยอดขายโครงการ', src='STMIN.PRJSAL'),
], uniq=[('item_id','warehouse_id','start_mmdd')]))

add(T('md_item_image', 'รูปภาพสินค้า (ข้อกำหนดเจ้าของ 30/10/2569) — PNG/JPEG ไม่เกิน 300 KB ต่อรูป สูงสุด 8 รูปต่อรหัส · รูปหลักแสดงในรายการและหน้าค้นหา', 'md', express='(ใหม่)', cols=[
  lk('item_id', 'md_item', 'สินค้า', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับรูป'),
  C('is_main', 'bool', nn=True, d='false', th='รูปหลัก (แสดงในรายการสินค้าและหน้าค้นหา)'),
  C('name', 'str120', th='ชื่อแฟ้มรูปเดิม'),
  C('mime', 'code30', nn=True, th='image/png หรือ image/jpeg'),
  C('data', 'text', nn=True, th='รูป (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)'),
  C('thumb', 'text', nn=True, th='รูปย่อสำหรับรายการ (JPEG ด้านยาวไม่เกิน 160 px, base64) — อยู่ในฐานข้อมูลเสมอ'),
  C('bytes', 'int', nn=True, th='ขนาดแฟ้มรูป (ไบต์)'),
  C('storage_key', 'str200', th='ที่อยู่รูปเต็มในที่เก็บไฟล์ R2 <company_id>/item-image/<uuid>.<ext> (docs/20) — ว่าง = รูปอยู่ในช่อง data'),
]))

add(T('md_customer', 'ลูกค้า', 'md', express='ARMAS', cols=[
  C('code', 'code20', nn=True, th='รหัสลูกค้า', src='ARMAS.CUSCOD'),
  C('customer_type', 'code4', th='ประเภทลูกค้า lookup 45', src='ARMAS.CUSTYP'),
  C('title', 'str30', th='คำนำหน้า', src='ARMAS.PRENAM'),
  C('name', 'str120', nn=True, th='ชื่อลูกค้า', src='ARMAS.CUSNAM'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ARMAS.CUSNAM2'),
  C('doc_lang', 'char2', th='ภาษาเอกสารที่พิมพ์ให้ลูกค้ารายนี้ th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — เจ้าของ 29/11/2569 HANDOFF 210)', chk="doc_lang IN ('th','en')"),
  C('address_1', 'str100', th='ที่อยู่ 1', src='ARMAS.ADDR01'),
  C('address_2', 'str100', th='ที่อยู่ 2', src='ARMAS.ADDR02'),
  C('address_3', 'str100', th='ที่อยู่ 3', src='ARMAS.ADDR03'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์', src='ARMAS.ZIPCOD'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์', src='ARMAS.TELNUM'),
  C('phone_key', 'code20', th='เบอร์โทรแบบตัวเลขล้วน (ใหม่ — docs/23 C1) เบอร์แรกของช่องโทรศัพท์ +66→0 · ทริกเกอร์ md_customer_phone_key() คำนวณเองทุกครั้งที่บันทึก ห้ามเขียนเอง · ใช้ค้นลูกค้าด้วยเบอร์ ไม่บังคับไม่ซ้ำ (ข้อมูลเดิมเบอร์ซ้ำได้)'),
  C('email', 'str120', th='อีเมล (ใหม่)'),
  C('contact', 'str60', th='ผู้ติดต่อ', src='ARMAS.CONTACT'),
  C('tax_id', 'code13', th='เลขผู้เสียภาษี', src='ARMAS.TAXID'),
  C('tax_branch_no', 'code5', th='เลขที่สาขาของลูกค้า (00000 = สนญ.)'),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', 'ARMAS.SLMCOD'),
  C('sales_area_code', 'code10', th='เขตการขาย lookup 40', src='ARMAS.AREACOD'),
  C('ship_via_code', 'code10', th='ขนส่งโดย lookup 41', src='ARMAS.DLVBY'),
  C('credit_days', 'smallint', th='เครดิต (วัน)', src='ARMAS.PAYTRM'),
  C('payment_terms', 'str60', th='เงื่อนไขการชำระ', src='ARMAS.PAYCOND'),
  C('price_level', 'char1', th='ตารางราคาที่ใช้ 0–5', src='ARMAS.TABPR'),
  C('discount_text', 'str20', th='ส่วนลด (เช่น 5%+2)', src='ARMAS.DISC'),
  C('price_type', 'char1', th='ประเภทราคาเริ่มต้นในเอกสารขาย 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT (ใหม่ — คู่กับผู้จำหน่าย) ว่าง = ตามประเภทเอกสาร'),
  C('credit_limit', 'money', th='วงเงินอนุมัติ', src='ARMAS.CRLINE'),
  lk('ar_account_id', 'gl_account', 'บัญชีลูกหนี้ (ชั้นที่ 2)', 'ARMAS.ACCNUM'),
  lk('payer_id', 'md_customer', 'ผู้ชำระเงินแทน', 'ARMAS.PAYER'),
  C('wht_form', 'code4', th='แบบภาษีหัก ณ ที่จ่ายที่ลูกค้าหักเรา', src='ARMAS.TAXTYP'),
  C('wht_rate', 'rate', th='อัตราภาษีหัก ณ ที่จ่าย', src='ARMAS.TAXRAT'),
  C('wht_category', 'code4', th='หมวดภาษีหัก ณ ที่จ่าย (ตาราง 55) [สันนิษฐาน]', src='ARMAS.TAXGRP'),
  C('wht_condition', 'char1', th='เงื่อนไขการหักภาษี 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว', src='ARMAS.TAXCOND'),
  C('default_ship_to', 'code10', th='รหัสสถานที่ส่งของประจำ', src='ARMAS.SHIPTO'),
  C('track_sales', 'char1', th='ติดตามการขาย [สันนิษฐาน]', src='ARMAS.TRACKSAL'),
  C('on_hold', 'bool', nn=True, d='false', th='ระงับการขาย (ใหม่ — คู่กับระงับจ่ายของผู้จำหน่าย)'),
  C('on_hold_reason', 'str200', th='เหตุผลที่ระงับการขาย'),
  C('remark', 'text', th='หมายเหตุ', src='ARMAS.REMARK'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='ARMAS.STATUS', chk=ST_ACTIVE),
  C('inactive_date', 'date', th='วันที่เลิกใช้', src='ARMAS.INACTDAT'),
], uniq=[('company_id','code')], idx=[('company_id','name'),('company_id','phone_key')],
 note='BALANCE, CHQRCV, LASIVC และยอดรายงวดใน ARBAL เป็นค่าคำนวณ ระบบใหม่ได้จาก v_ar_outstanding / doc_header'))

add(T('md_customer_ship_to', 'สถานที่ส่งของของลูกค้า', 'md', express='ARSHIP', cols=[
  lk('customer_id', 'md_customer', 'ลูกค้า', 'ARSHIP.CUSCOD'),
  C('code', 'code10', nn=True, th='รหัสสถานที่ส่ง', src='ARSHIP.SHIPTO'),
  C('address_1', 'str100', th='ที่อยู่ 1', src='ARSHIP.ADDR01'),
  C('address_2', 'str100', th='ที่อยู่ 2', src='ARSHIP.ADDR02'),
  C('address_3', 'str100', th='ที่อยู่ 3', src='ARSHIP.ADDR03'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์', src='ARSHIP.ZIPCOD'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์', src='ARSHIP.TELNUM'),
  C('contact', 'str60', th='ผู้ติดต่อ', src='ARSHIP.CONTACT'),
  C('branch_no', 'code5', th='สาขาของลูกค้าที่สถานที่นี้สังกัด (ใหม่ — เจ้าของ 18/11/2569 · ว่าง = ใช้ได้ทุกสาขา)'),
], uniq=[('company_id','customer_id','code')], note="CUSCOD='@@@@@@@@@@' ใน Express = สถานที่ส่งใช้ร่วมทุกลูกค้า → customer_id ว่าง"))

add(T('md_customer_branch', 'สาขาของลูกค้า — Bill to ออกใบกำกับในนามสาขา (ใหม่ — เจ้าของ 18/11/2569: สำนักงานสั่งสินค้าให้สาขา ออกบิลถึงสาขานั้นโดยตรง)', 'md', cols=[
  lk('customer_id', 'md_customer', 'ลูกค้า (บริษัทเดียวกัน — ลูกหนี้ยังอยู่ที่รหัสลูกค้านี้)', nn=True),
  C('branch_no', 'code5', nn=True, th='เลขที่สาขาตามกรมสรรพากร 5 หลัก (สำนักงานใหญ่ 00000 = ที่อยู่ในแฟ้มลูกค้า)'),
  C('name', 'str120', nn=True, th='ชื่อสาขา เช่น สาขาเชียงใหม่'),
  C('address_1', 'str100', th='ที่อยู่ 1'),
  C('address_2', 'str100', th='ที่อยู่ 2'),
  C('address_3', 'str100', th='ที่อยู่ 3'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์'),
  C('contact', 'str60', th='ผู้ติดต่อ'),
], uniq=[('company_id','customer_id','branch_no')], note='ใบกำกับภาษี/รายงานภาษีขายใช้ชื่อลูกค้า + ที่อยู่และเลขที่สาขานี้ (snapshot ใน doc_header) · Express ไม่มีแฟ้มนี้ (Bill to ของ Express = รหัสลูกค้าอื่น)'))

add(T('md_supplier', 'ผู้จำหน่าย / เจ้าหนี้', 'md', express='APMAS', cols=[
  C('code', 'code20', nn=True, th='รหัสผู้จำหน่าย', src='APMAS.SUPCOD'),
  C('supplier_type', 'code4', th='ประเภท lookup 46', src='APMAS.SUPTYP'),
  C('title', 'str30', th='คำนำหน้า', src='APMAS.PRENAM'),
  C('name', 'str120', nn=True, th='ชื่อผู้จำหน่าย', src='APMAS.SUPNAM'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='APMAS.SUPNAM2'),
  C('doc_lang', 'char2', th='ภาษาเอกสารที่พิมพ์ให้ผู้จำหน่ายรายนี้ (ใบสั่งซื้อ ใบสำคัญจ่าย ฯลฯ) th=ไทย en=อังกฤษ · ว่าง = ตามแบบฟอร์ม/ภาษาหน้าจอ (ใหม่ — HANDOFF 210)', chk="doc_lang IN ('th','en')"),
  C('address_1', 'str100', th='ที่อยู่ 1', src='APMAS.ADDR01'),
  C('address_2', 'str100', th='ที่อยู่ 2', src='APMAS.ADDR02'),
  C('address_3', 'str100', th='ที่อยู่ 3', src='APMAS.ADDR03'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์', src='APMAS.ZIPCOD'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์', src='APMAS.TELNUM'),
  C('email', 'str120', th='อีเมล (ใหม่ — คู่กับลูกค้า)'),
  C('contact', 'str60', th='ผู้ติดต่อ', src='APMAS.CONTACT'),
  C('tax_id', 'code13', th='เลขผู้เสียภาษี', src='APMAS.TAXID'),
  C('tax_branch_no', 'code5', th='เลขที่สาขา'),
  C('price_type', 'char1', th='ประเภทราคา 0=ไม่มี VAT 1=รวม VAT 2=แยก VAT', src='APMAS.FLGVAT'),
  C('vat_rate', 'rate', th='อัตรา VAT', src='APMAS.VATRAT'),
  C('ship_via_code', 'code10', th='ขนส่งโดย', src='APMAS.DLVBY'),
  C('credit_days', 'smallint', th='เครดิต (วัน)', src='APMAS.PAYTRM'),
  C('payment_terms', 'str60', th='เงื่อนไขการชำระ', src='APMAS.PAYCOND'),
  C('discount_text', 'str20', th='ส่วนลด', src='APMAS.DISC'),
  C('credit_limit', 'money', th='วงเงิน', src='APMAS.CRLINE'),
  lk('ap_account_id', 'gl_account', 'บัญชีเจ้าหนี้ (ชั้นที่ 2)', 'APMAS.ACCNUM'),
  C('wht_form', 'code4', th='แบบ ภ.ง.ด. S03=ภ.ง.ด.3 S53=ภ.ง.ด.53', src='APMAS.TAXTYP'),
  C('wht_income_desc', 'str60', th='ประเภทเงินได้ที่จ่าย', src='APMAS.TAXDES'),
  C('wht_rate', 'rate', th='อัตราภาษีหัก ณ ที่จ่าย', src='APMAS.TAXRAT'),
  C('wht_condition', 'char1', th='เงื่อนไข 1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว', src='APMAS.TAXCOND'),
  C('on_hold', 'bool', nn=True, d='false', th='ระงับการจ่าย', src='APMAS.ONHOLD'),
  C('on_hold_reason', 'str200', th='เหตุผลที่ระงับจ่าย'),
  C('remark', 'text', th='หมายเหตุ', src='APMAS.REMARK'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='APMAS.STATUS', chk=ST_ACTIVE),
  C('inactive_date', 'date', th='วันที่เลิกใช้', src='APMAS.INACTDAT'),
], uniq=[('company_id','code')], idx=[('company_id','name')]))

add(T('md_supplier_branch', 'สาขาของผู้จำหน่าย — บิลที่ออกจากสาขา (ใหม่ — เจ้าของ 19/11/2569: เลขผู้เสียภาษีเดียวกันคนละสาขา ให้เพิ่มสาขาในเจ้าหนี้รายนั้น ไม่สร้างเจ้าหนี้ซ้ำ)', 'md', cols=[
  lk('supplier_id', 'md_supplier', 'ผู้จำหน่าย (บริษัทเดียวกัน — เจ้าหนี้ยังอยู่ที่รหัสผู้จำหน่ายนี้)', nn=True),
  C('branch_no', 'code5', nn=True, th='เลขที่สาขาตามกรมสรรพากร 5 หลัก (สาขาตามแฟ้มผู้จำหน่าย = ที่อยู่ในแฟ้มผู้จำหน่าย)'),
  C('name', 'str120', nn=True, th='ชื่อสาขา เช่น สาขาเชียงใหม่'),
  C('address_1', 'str100', th='ที่อยู่ 1'),
  C('address_2', 'str100', th='ที่อยู่ 2'),
  C('address_3', 'str100', th='ที่อยู่ 3'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์'),
  C('contact', 'str60', th='ผู้ติดต่อ'),
], uniq=[('company_id','supplier_id','branch_no')], note='เอกสารซื้อ/ค่าใช้จ่ายเก็บเลขที่สาขาและที่อยู่ของสาขาที่ออกบิล (snapshot ใน doc_header) → ภาษีซื้อใช้สาขานี้ · Express ไม่มีแฟ้มนี้'))

add(T('md_party_contact', 'ผู้ติดต่อของลูกค้า/ผู้จำหน่าย (ข้อเสนอ: หลายคน — Express มีช่องเดียว)', 'md', express='(ใหม่) ARMAS/APMAS.CONTACT', cols=[
  C('party_type', 'char1', nn=True, th='C=ลูกค้า S=ผู้จำหน่าย', chk="party_type IN ('C','S')"),
  C('party_id', 'uuid', nn=True, th='id ของลูกค้าหรือผู้จำหน่าย'),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  C('name', 'str120', nn=True, th='ชื่อผู้ติดต่อ'),
  C('position', 'str60', th='ตำแหน่ง/หน้าที่ เช่น จัดซื้อ บัญชี'),
  C('phone', 'str60', th='โทรศัพท์'),
  C('email', 'str120', th='อีเมล'),
  C('is_primary', 'bool', nn=True, d='false', th='ผู้ติดต่อหลัก (แสดงในเอกสาร)'),
], uniq=[('company_id','party_type','party_id','line_no')]))

add(T('md_supplier_bank', 'บัญชีธนาคารของผู้จำหน่าย (ข้อเสนอ: ใช้โอนจ่ายชำระหนี้)', 'md', express='(ใหม่)', cols=[
  lk('supplier_id', 'md_supplier', 'ผู้จำหน่าย', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  C('bank_code', 'code10', nn=True, th='ธนาคาร (ตารางธนาคาร)'),
  C('branch', 'str60', th='สาขา'),
  C('account_no', 'code20', nn=True, th='เลขที่บัญชี'),
  C('account_name', 'str120', th='ชื่อบัญชี'),
  C('is_default', 'bool', nn=True, d='false', th='บัญชีที่ใช้โอนเป็นประจำ'),
], uniq=[('company_id','supplier_id','line_no')]))

add(T('md_salesperson', 'พนักงานขาย', 'md', express='OESLM', cols=[
  C('code', 'code20', nn=True, th='รหัสพนักงานขาย', src='OESLM.SLMCOD'),
  C('name', 'str120', nn=True, th='ชื่อ', src='OESLM.SLMNAM'),
  C('position', 'str60', th='ตำแหน่ง', src='OESLM.POSITN'),
  C('salesperson_type', 'code4', th='ประเภท lookup 47', src='OESLM.SLMTYP'),
  C('sales_area_code', 'code10', th='เขตการขาย', src='OESLM.AREACOD'),
  C('commission_rate', 'rate', th='อัตราค่าคอมมิชชั่น %', src='OESLM.COMRATE'),
  C('address', 'text', th='ที่อยู่', src='OESLM.ADDR01-03'),
  C('zip_code', 'code10', th='รหัสไปรษณีย์', src='OESLM.ZIPCOD'),
  *ADDR(),
  C('phone', 'str60', th='โทรศัพท์', src='OESLM.TELNUM'),
  C('tax_id', 'code13', th='เลขผู้เสียภาษี', src='OESLM.TAXID'),
  C('social_security_no', 'code20', th='เลขประกันสังคม', src='OESLM.SOCIALID'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', src='OESLM.STATUS', chk=ST_ACTIVE),
  C('salesperson_kind', 'char1', nn=True, d="'E'", th='ค่าคอมมิชชั่น (HANDOFF 230): E=พนักงานของบริษัท (จ่ายผ่านรอบเงินเดือน ภ.ง.ด.1) P=ตัวแทนภายนอก บุคคลธรรมดา (ใบสำคัญจ่าย หักภาษีแบบ ภ.ง.ด.1) C=ตัวแทนภายนอก นิติบุคคล (ใบสำคัญจ่าย หัก 3% ภ.ง.ด.53)', chk="salesperson_kind IN ('E','P','C')"),
  lk('employee_id', 'pay_employee', 'พนักงานในทะเบียนเงินเดือน (ไม่บังคับ · พนักงาน 1 คนผูกพนักงานขายได้ 1 รหัส) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือน'),
  lk('supplier_id', 'md_supplier', 'ผู้จำหน่ายของตัวแทนภายนอก (จ่ายค่าคอมฯ ด้วยใบสำคัญจ่าย · ผู้จำหน่าย 1 รายผูกพนักงานขายได้ 1 รหัส)'),
  lk('commission_scheme_id', 'md_commission_scheme', 'แบบค่าคอมมิชชั่น (ว่าง = อัตราค่าคอมฯ % ของยอดขายก่อน VAT เมื่อเก็บเงินได้แล้ว)'),
  C('hr_employee_code', 'code20', th='รหัสพนักงานใน WTS-HR (HANDOFF 254 · บริษัทที่ทำเงินเดือนที่ WTS-HR) — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือนของ WTS-HR · รหัส 1 รหัสผูกพนักงานขายได้ 1 รหัส'),
], uniq=[('company_id','code'), ('company_id','hr_employee_code')]))
add(T('md_sales_target', 'เป้าการขายรายงวด', 'md', express='OESLM.TAR1–TAR12NY', cols=[
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', nn=True),
  lk('period_id', 'gl_period', 'งวด', nn=True),
  C('target_amount', 'money', nn=True, th='เป้าการขาย'),
], uniq=[('salesperson_id','period_id')]))
add(T('md_commission_scheme', 'แบบค่าคอมมิชชั่น (HANDOFF 230 · เจ้าของ 01/12/2569) — ฐาน × อัตรา · ขั้นบันไดตามยอด/% ของเป้า · อัตราพิเศษตามสินค้า/หมวด/ลูกค้า', 'md', express='(ใหม่ — Express มีเพียงอัตรา % ต่อพนักงานขาย OESLM.COMRATE)', cols=[
  C('code', 'code20', nn=True, th='รหัสแบบ'),
  C('name', 'str120', nn=True, th='ชื่อแบบ'),
  C('basis', 'char1', nn=True, d="'C'", th='คิดเมื่อ: C=เก็บเงินได้แล้ว (ตามสัดส่วนยอดรับชำระ) I=ออกบิล (ตามวันที่เอกสาร)', chk="basis IN ('C','I')"),
  C('measure', 'char1', nn=True, d="'S'", th='ฐาน: S=% ของยอดขายก่อน VAT G=% ของกำไรขั้นต้น Q=บาทต่อหน่วยสินค้า', chk="measure IN ('S','G','Q')"),
  C('rate', 'qty', nn=True, d='0', th='อัตราพื้นฐาน (% หรือ บาท/หน่วย) — ใช้เมื่อยังไม่ถึงขั้นแรก/ไม่มีขั้นบันได'),
  C('tier_mode', 'char1', nn=True, d="'N'", th='ขั้นบันได: N=ไม่มี W=ทั้งยอดได้อัตราของขั้นที่ถึง M=คิดเฉพาะส่วนที่เกินแต่ละขั้น', chk="tier_mode IN ('N','W','M')"),
  C('tier_unit', 'char1', nn=True, d="'A'", th='ขั้นบันไดวัดจาก: A=จำนวนเงินของฐานรวมในงวด T=% ของเป้าการขายของงวด', chk="tier_unit IN ('A','T')"),
  C('remark', 'str200', th='หมายเหตุ'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))
add(T('md_commission_tier', 'ขั้นบันไดของแบบค่าคอมมิชชั่น', 'md', express='(ใหม่)', cols=[
  lk('scheme_id', 'md_commission_scheme', 'แบบค่าคอมมิชชั่น', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  C('from_value', 'qty', nn=True, th='ตั้งแต่ (จำนวนเงิน หรือ % ของเป้า)'),
  C('rate', 'qty', nn=True, th='อัตรา % ของขั้นนี้'),
], uniq=[('scheme_id','line_no')]))
add(T('md_commission_rate', 'อัตราพิเศษของแบบค่าคอมมิชชั่น — ลูกค้า+สินค้า > สินค้า > หมวดสินค้า > ลูกค้า > ขั้นบันได/อัตราพื้นฐาน', 'md', express='(ใหม่)', cols=[
  lk('scheme_id', 'md_commission_scheme', 'แบบค่าคอมมิชชั่น', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  lk('customer_id', 'md_customer', 'ลูกค้า (ว่าง = ทุกลูกค้า)'),
  lk('item_id', 'md_item', 'สินค้า (ว่าง = ทุกสินค้า)'),
  C('item_category_code', 'code10', th='หมวดสินค้า lookup 22 (เมื่อไม่ระบุสินค้า)'),
  C('rate', 'qty', nn=True, th='อัตรา (% หรือ บาท/หน่วย ตามฐานของแบบ)'),
  C('remark', 'str200', th='หมายเหตุ'),
], uniq=[('scheme_id','line_no')]))

add(T('md_bank_account', 'บัญชีเงินฝากของกิจการ', 'md', express='BKMAS', cols=[
  C('code', 'code10', nn=True, th='รหัสบัญชีเงินฝาก เช่น C1 S1', src='BKMAS.BNKACC'),
  lk('bank_id', 'md_bank', 'ธนาคาร'),
  C('name', 'str120', nn=True, th='ชื่อบัญชี/ธนาคาร', src='BKMAS.BNKNAM'),
  C('branch', 'str60', th='สาขาธนาคาร', src='BKMAS.BRANCH'),
  C('short_name', 'str20', th='ชื่อย่อ', src='BKMAS.SHORTNAM'),
  C('account_number', 'code30', th='เลขที่บัญชีธนาคาร', src='BKMAS.BNKNUM'),
  C('account_kind', 'char1', th='C=กระแสรายวัน S=ออมทรัพย์ F=ฝากประจำ/ต่างประเทศ'),
  lk('gl_account_id', 'gl_account', 'บัญชีแยกประเภท', 'BKMAS.ACCNUM'),
  C('currency', 'code3', nn=True, d="'THB'", th='สกุลเงิน'),
  C('opening_balance', 'money', th='ยอดยกมา', src='BKMAS.BALFWD'),
  C('opening_date', 'date', th='วันที่ยอดยกมา', src='BKMAS.BALDAT'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_doc_type', 'ประเภทเอกสารและพฤติกรรม (prefix สมุดรายวัน อนุมัติ บัญชี)', 'md', express="ISRUN (DOCTYP <> 'ZR','ZP','GL')", cols=[
  C('code', 'code10', nn=True, th='prefix เอกสาร เช่น IV TI RR PS', src='ISRUN.PREFIX'),
  C('doc_class', 'code4', nn=True, th='หมวดเอกสาร (กำหนดตรรกะ) = ISRUN.DOCTYP เช่น IV=ขายเชื่อ CN=ลดหนี้/รับคืน RR=ซื้อเชื่อ DN=ลดหนี้/ส่งคืน OU=เบิกใช้ JU=ปรับปรุง/ตรวจนับ', src='ISRUN.DOCTYP'),
  C('module', 'code4', nn=True, th='ระบบ AR AP SO PO IC BK GL PC'),
  C('name_th', 'str120', nn=True, th='ชื่อเอกสาร', src='ISRUN.POSDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISRUN.POSDES2'),
  C('short_name', 'code10', th='ชื่อย่อ', src='ISRUN.SHORTNAM'),
  C('next_no', 'bigint', nn=True, d='1', th='เลขที่ถัดไป (ส่วนตัวเลข 7 หลักต่อท้าย prefix ไม่เริ่มใหม่ทุกปี — คู่มือบทที่ 9)', src='ISRUN.DOCNUM'),
  C('no_format', 'str40', th='รูปแบบเลขที่ต่อท้ายตัวนำหน้า: YYYY/YY ปี ค.ศ. BBBB/BB ปี พ.ศ. MM เดือน DD วัน xxx เลขลำดับ (เริ่มใหม่เมื่อส่วนวันที่เปลี่ยน) · ว่าง = ตัวนำหน้า+เลข 7 หลักต่อเนื่อง (เจ้าของ 08/12/2569)'),
  lk('journal_book_id', 'gl_journal_book', 'สมุดรายวันที่ลงบัญชี', 'ISRUN.JNLTYP'),
  C('journal_desc_template', 'str200', th='สูตรคำอธิบายรายการบัญชี เช่น "ขายเชื่อให้ {party.name}"', src='ISRUN.JNLEXP'),
  lk('department_id', 'md_department', 'แผนก default', 'ISRUN.DEPCOD'),
  lk('warehouse_id', 'md_warehouse', 'คลัง default', 'ISRUN.LOCCOD'),
  C('price_type', 'char1', th='ประเภทราคา default 0/1/2', src='ISRUN.FLGVAT'),
  C('vat_rate', 'rate', th='อัตรา VAT default', src='ISRUN.VATRAT'),
  C('vat_basis', 'char1', th='เกณฑ์ภาษีบริการ 1=เกณฑ์สิทธิ 2=เกณฑ์เงินสด', src='ISRUN.SRV_VATTYP'),
  C('vat_per_line', 'bool', nn=True, d='false', th='แยกประเภท VAT รายบรรทัด', src='ISRUN.VAT_INITEM'),
  C('approve_method', 'char1', th='วิธีอนุมัติ', src='ISRUN.APPROV_MET'),
  C('approve_level', 'smallint', th='ระดับอนุมัติ', src='ISRUN.APPROV_LEV'),
  C('reprint_level', 'smallint', th='ระดับที่พิมพ์ซ้ำได้', src='ISRUN.REPRN_LEV'),
  C('cancel_level', 'smallint', th='ระดับที่ยกเลิกได้', src='ISRUN.CANCEL_LEV'),
  C('delete_level', 'smallint', th='ระดับที่ลบได้', src='ISRUN.DELETE_LEV'),
  C('over_limit_level', 'smallint', th='ระดับอนุมัติเกินวงเงิน', src='ISRUN.OVRLIN_LEV'),
  C('auto_print', 'bool', nn=True, d='false', th='พิมพ์อัตโนมัติหลังบันทึก', src='ISRUN.AUTOPRN'),
  C('form_no', 'smallint', th='ฟอร์มที่ใช้พิมพ์ 1–9', src='ISRUN.WHICHFORM'),
  C('use_barcode', 'bool', nn=True, d='false', th='ป้อนรายการด้วยบาร์โค้ด', src='ISRUN.USEBARCOD'),
  C('is_tax_invoice', 'bool', nn=True, d='false', th='เป็นใบกำกับภาษี (ต้องเรียงเลขต่อเนื่องตามสาขา/เล่ม)'),
  lk('charge_supplier_id', 'md_supplier', 'ผู้ให้บริการ (แพลตฟอร์ม) ที่หักค่าบริการก่อนโอน — ใบเสร็จประเภทนี้ (ข้อกำหนดเจ้าของ 31/10/2569)'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('md_doc_type_account', 'บัญชีที่กำหนดไว้ที่ประเภทเอกสาร — ชั้นที่ 1 ของการหาบัญชี', 'md', express='ISRUN.ACCNUM01–ACCNUM12', cols=[
  lk('doc_type_id', 'md_doc_type', 'ประเภทเอกสาร', nn=True),
  C('slot', 'smallint', nn=True, th='ช่องที่ 1–12 ตาม Express', chk='slot BETWEEN 1 AND 12'),
  C('role', 'code30', th='บทบาทบัญชีของช่องนี้ (ตาม doc_class)'),
  lk('account_id', 'gl_account', 'บัญชี', nn=True),
], uniq=[('doc_type_id','slot')]))

add(T('md_doc_type_charge', 'รายการหักโดยแพลตฟอร์มของประเภทเอกสารใบเสร็จ (ค่า GP ค่าการตลาด ค่าโฆษณา ค่าธรรมเนียม) + บัญชีที่ลง — ข้อกำหนดเจ้าของ 31/10/2569', 'md', cols=[
  lk('doc_type_id', 'md_doc_type', 'ประเภทเอกสาร (หมวด RE)', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  C('name', 'str60', nn=True, th='ชื่อรายการหัก เช่น ค่า GP/คอมมิชชั่น ค่าการตลาด ค่าโฆษณา'),
  lk('account_id', 'gl_account', 'บัญชีค่าใช้จ่ายที่ลง', nn=True),
  C('vat_type', 'char1', nn=True, d="'1'", th='ค่าเริ่มต้น VAT: 0=ไม่มี 1=ภาษีซื้อ 7% 3=ภ.พ.36', chk="vat_type IN ('0','1','3')"),
  C('wht_income_type', 'str60', th='ประเภทเงินได้ของภาษีหัก ณ ที่จ่าย'),
  C('wht_rate', 'rate', nn=True, d='0', th='อัตราภาษีหัก ณ ที่จ่าย %'),
], uniq=[('doc_type_id','line_no')]))

add(T('md_payment_method', 'วิธีรับ/จ่ายเงิน (เงินสด เช็ค โอน หัก ณ ที่จ่าย ส่วนลด ฯลฯ)', 'md', express="ISRUN DOCTYP='ZR'(รับ)/'ZP'(จ่าย) + เริ่มระบบ 1.4.2/1.5.2", cols=[
  C('direction', 'char1', nn=True, th='R=รับ P=จ่าย', src='ISRUN.DOCTYP', chk="direction IN ('R','P')"),
  C('code', 'code10', nn=True, th='รหัส 2 ตัว (นำหน้าเลขที่ในรายการชำระ เช่น QR TR TS)', src='ISRUN.PREFIX'),
  C('seq', 'code4', th='ลำดับในจอ', src='ISRUN.DOCCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อวิธีชำระ', src='ISRUN.POSDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISRUN.POSDES2'),
  C('kind', 'code10', nn=True, d="'OTHER'", th='CASH CHEQUE TRANSFER CARD WHT DISCOUNT DEPOSIT FX OTHER'),
  lk('gl_account_id', 'gl_account', 'บัญชีที่ลง', 'ISRUN.ACCNUM01'),
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝากที่เกี่ยวข้อง (โอน/เช็ค)'),
  C('creates_cheque', 'bool', nn=True, d='false', th='สร้างรายการในทะเบียนเช็ค/โอน (fin_cheque)'),
  C('status', 'char1', nn=True, d="'A'", th='สถานะ', chk=ST_ACTIVE),
], uniq=[('company_id','direction','code')]))

add(T('md_doc_number_block', 'ช่วงเลขที่เอกสารที่จองให้แต่ละเครื่อง — ออกเลขได้ตอนออฟไลน์โดยไม่ซ้ำ', 'sync', express='ISRUN.DOCNUM (เลขถัดไป)', cols=[
  lk('doc_type_id', 'md_doc_type', 'ประเภทเอกสาร', nn=True),
  lk('branch_id', 'sys_branch', 'สาขา', nn=True),
  lk('device_id', 'sys_device', 'เครื่องที่ได้รับช่วงเลข (ว่าง = ใช้บนเซิร์ฟเวอร์)'),
  C('series', 'code20', nn=True, th='ชุด/เล่ม เช่น 2569 หรือ 2569-POS1'),
  C('format', 'str40', nn=True, d="'{prefix}{yy}{mm}-{seq:5}'", th='รูปแบบเลขที่'),
  C('range_start', 'bigint', nn=True, th='เลขเริ่มของช่วง'),
  C('range_end', 'bigint', nn=True, th='เลขสุดท้ายของช่วง'),
  C('next_no', 'bigint', nn=True, th='เลขถัดไปที่จะใช้'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน F=ใช้หมด X=คืน/ยกเลิก', chk="status IN ('A','F','X')"),
], uniq=[('doc_type_id','branch_id','series','range_start')]))

# =====================================================================
# DOCUMENTS
# =====================================================================
DOC_STATUS = "doc_status IN ('D','N','M','C')"
add(T('doc_header', 'หัวเอกสารทุกชนิด (ขาย ซื้อ สั่งขาย สั่งซื้อ สินค้า การเงิน เงินสดย่อย)', 'doc',
      express='ARTRN + APTRN + OESO + POPR + STTRN + ARBIL/APBIL + GLPTT + BKTRN(ส่วนเอกสาร)', cols=[
  lk('branch_id', 'sys_branch', 'สาขาที่ออกเอกสาร', nn=True),
  lk('doc_type_id', 'md_doc_type', 'ประเภทเอกสาร (prefix)', 'ISRUN', nn=True),
  C('doc_class', 'code4', nn=True, th='ชนิดเอกสาร = หมวดเอกสารของ Express (ISRUN.DOCTYP): ขาย QT SO AI IV HS DR CN(ลดหนี้) OI BS(วางบิล) RE RD(คืนเงินมัดจำ — Buddy เพิ่ม) | ซื้อ PO AE RR HP CP DN(ลดหนี้) OE BR PS | สินค้า OU RL JU CA | ธนาคาร BD BW BT BU BV BQ QP | เงินสดย่อย DP VR', src='ARTRN/APTRN.RECTYP, OESO.SORECTYP, STTRN.POSOPR'),
  C('module', 'code4', nn=True, th='AR AP SO PO IC BK PC'),
  C('express_rectype', 'char1', th='RECTYP เดิมของ Express (เก็บไว้ตรวจย้อน)', src='RECTYP'),
  C('doc_no', 'code30', nn=True, th='เลขที่เอกสาร', src='DOCNUM / SONUM / PONUM / BILNUM'),
  C('is_provisional_no', 'bool', nn=True, d='false', th='เลขชั่วคราว (ออฟไลน์ ยังไม่ได้เลขจริง) — ใช้เฉพาะเอกสารที่ไม่ใช่ใบกำกับภาษี'),
  C('doc_date', 'date', nn=True, th='วันที่เอกสาร', src='DOCDAT / SODAT / PODAT / BILDAT'),
  lk('period_id', 'gl_period', 'งวดบัญชีของเอกสาร'),
  lk('customer_id', 'md_customer', 'ลูกค้า', 'ARTRN.CUSCOD / OESO.CUSCOD / ARBIL.CUSCOD'),
  lk('supplier_id', 'md_supplier', 'ผู้จำหน่าย', 'APTRN.SUPCOD / POPR.SUPCOD / APBIL.SUPCOD'),
  lk('bill_to_customer_id', 'md_customer', 'Bill to (ชื่อบนใบกำกับ)'),
  lk('ship_to_id', 'md_customer_ship_to', 'สถานที่ส่งของ', 'SHIPTO'),
  C('party_tax_id', 'code13', th='เลขผู้เสียภาษีของคู่ค้า (snapshot ตอนออกเอกสาร)'),
  C('party_tax_branch_no', 'code5', th='สาขาของคู่ค้า (snapshot)'),
  C('party_name', 'str200', th='ชื่อคู่ค้า (snapshot ตอนออกใบกำกับ)'),
  C('party_address', 'text', th='ที่อยู่คู่ค้า (snapshot)'),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', 'SLMCOD'),
  lk('department_id', 'md_department', 'แผนก', 'DEPCOD'),
  lk('project_id', 'md_project', 'โครงการ'),
  C('sales_area_code', 'code10', th='เขตการขาย', src='AREACOD'),
  C('ship_via_code', 'code10', th='ขนส่งโดย', src='DLVBY'),
  lk('warehouse_id', 'md_warehouse', 'คลัง (เอกสารสินค้า)', 'STTRN.LOCCOD'),
  lk('to_warehouse_id', 'md_warehouse', 'คลังปลายทาง (โอนย้าย)', 'STTRN.PEOPLE'),
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก (เอกสารธนาคาร/นำฝาก)', 'BKTRN.BNKACC'),
  lk('to_bank_account_id', 'md_bank_account', 'โอนเข้าบัญชี (โอนเงินระหว่างบัญชี BT)'),
  C('your_ref', 'str60', th='อ้างอิง/เลขที่ PO ของลูกค้า', src='YOUREF'),
  C('ref_no', 'code30', th='เลขที่ใบกำกับ/บิลของผู้จำหน่าย', src='APTRN.REFNUM / STTRN.REFNUM'),
  C('ref_date', 'date', th='วันที่อ้างอิง', src='STTRN.REFDAT'),
  C('credit_days', 'smallint', th='เครดิต (วัน)', src='PAYTRM'),
  C('due_date', 'date', th='วันครบกำหนด', src='DUEDAT'),
  C('delivery_date', 'date', th='วันส่งของ/รับของ (SO/PO)', src='OESO.DLVDAT / POPR.RCVDAT'),
  C('delivery_date_per_line', 'bool', nn=True, d='false', th='กำหนดวันส่ง/รับรายบรรทัด', src='DLVDAT_IT / RCVDAT_IT'),
  C('price_type', 'char1', nn=True, d="'2'", th='0=ยกเว้น/ไม่มี VAT 1=ราคารวม VAT 2=ราคาแยก VAT', src='FLGVAT', chk="price_type IN ('0','1','2')"),
  C('currency', 'code3', nn=True, d="'THB'", th='สกุลเงิน'),
  C('exchange_rate', 'rate', nn=True, d='1', th='อัตราแลกเปลี่ยน'),
  C('amount', 'money', nn=True, d='0', th='รวมเงินก่อนหักส่วนลด', src='AMOUNT'),
  C('discount_text', 'str20', th='สูตรส่วนลดท้ายบิล เช่น 5%+100', src='DISC'),
  C('discount_amount', 'money', nn=True, d='0', th='ส่วนลดท้ายบิล', src='DISCAMT'),
  C('amount_after_discount', 'money', nn=True, d='0', th='หลังหักส่วนลด', src='AFTDISC'),
  C('deposit_amount', 'money', nn=True, d='0', th='หักเงินมัดจำ (บิล IV/HS/RR/HP · ใบเสร็จ RE = มัดจำที่หักแทนเงินรับ · RD = ยอดคืนเงินมัดจำ)', src='ADVAMT'),
  C('zero_rate_amount', 'money', nn=True, d='0', th='มูลค่าอัตรา 0%', src='AMTRAT0'),
  C('exempt_amount', 'money', nn=True, d='0', th='มูลค่าที่ได้รับยกเว้น VAT (รายการรหัส VAT 0 — ภ.พ.30 ข้อ 3)'),
  C('taxable_amount', 'money', nn=True, d='0', th='มูลค่าก่อน VAT', src='TOTAL / NETVAL'),
  C('vat_rate', 'rate', th='อัตรา VAT', src='VATRAT'),
  C('vat_amount', 'money', nn=True, d='0', th='ภาษีมูลค่าเพิ่ม', src='VATAMT'),
  C('net_amount', 'money', nn=True, d='0', th='ยอดสุทธิ (รวม VAT)', src='NETAMT'),
  C('wht_amount', 'money', nn=True, d='0', th='ภาษีหัก ณ ที่จ่าย', src='TAX'),
  C('wht_cert_no', 'str30', th='เลขที่หนังสือรับรอง 50 ทวิ ที่ผู้จ่ายเงินออกให้เรา (ภาษีถูกหัก — ทะเบียนรายงาน 6.8)'),
  C('wht_cert_date', 'date', th='วันที่ในหนังสือรับรอง 50 ทวิ ที่ได้รับ'),
  C('cash_amount', 'money', nn=True, d='0', th='รับ/จ่ายเป็นเงินสด', src='CSHRCV / CSHPAY'),
  C('cheque_amount', 'money', nn=True, d='0', th='รับ/จ่ายเป็นเช็ค/อื่น', src='CHQRCV / CHQPAY'),
  C('interest_amount', 'money', nn=True, d='0', th='ดอกเบี้ยรับ/จ่าย', src='INTRCV / INTPAY'),
  C('cash_discount_amount', 'money', nn=True, d='0', th='ส่วนลดเงินสด'),
  C('fx_amount', 'money', nn=True, d='0', th='กำไร(+)/ขาดทุน(−) จากอัตราแลกเปลี่ยน ในใบเสร็จ/ใบสำคัญจ่าย (บทที่ 26 — Express ใช้ช่องภาษีหัก ณ ที่จ่ายแทน)'),
  C('settled_amount', 'money', nn=True, d='0', th='ยอดที่ชำระ/ตัดแล้ว', src='RCVAMT / PAYAMT'),
  C('outstanding_amount', 'money', nn=True, d='0', th='ยอดคงค้าง', src='REMAMT'),
  C('commission_amount', 'money', nn=True, d='0', th='ค่าคอมมิชชั่น', src='COMAMT'),
  C('vat_basis', 'char1', th='เกณฑ์ภาษี 1=สิทธิ 2=เงินสด 3=ทั้งสอง', src='SRV_VATTYP'),
  C('vat_date', 'date', th='วันที่ใบกำกับภาษี (ยื่นภาษี)', src='VATDAT'),
  lk('vat_period_id', 'gl_period', 'งวดภาษีที่ยื่น', 'VATPRD'),
  C('vat_late', 'bool', nn=True, d='false', th='ยื่นเพิ่มเติม (ใบกำกับมาช้า)', src='VATLATE'),
  C('doc_status', 'char1', nn=True, d="'N'", th='D=ร่าง(ออฟไลน์) N=ปกติ M=ใช้ครบ/ปิดแล้ว C=ยกเลิก', src='DOCSTAT', chk=DOC_STATUS),
  C('status_code', 'code10', th='สถานะตามตารางข้อมูล: ใบเสนอราคา ตาราง 44 · ใบเบิก/จ่ายเงินสดย่อย ตาราง 53', src='QTSTAT / PCSTAT'),
  C('is_settled', 'bool', nn=True, d='false', th='ตัดชำระ/ส่งของครบแล้ว', src='CMPLAPP'),
  C('settled_date', 'date', th='วันที่ครบ', src='CMPLDAT'),
  C('appointment_date', 'date', th='วันนัดชำระ (ใบวางบิล)', src='ARBIL/APBIL.APPDAT'),
  C('payment_date', 'date', th='วันที่รับ/จ่ายเงินจริง (ใบเสร็จ RE / ใบสำคัญจ่าย PS) — ไม่จำเป็นต้องตรงวันที่เอกสาร'),
  C('is_opening', 'bool', nn=True, d='false', th='ลูกหนี้/เจ้าหนี้คงค้างยกมา (คู่มือ S-OB-03/04): ลงวันที่ก่อนเริ่มใช้ ไม่ลงบัญชี ไม่ตัดสต๊อก ไม่เข้าแฟ้มภาษี'),
  lk('opening_offset_account_id', 'gl_account', 'ยอดยกมาที่ลงบัญชี (ระบบอื่นส่งมา เช่น WTS-Living): บัญชีคู่ของลูกหนี้/มัดจำรับยกมา — ว่าง = ไม่ลงบัญชี (ยอดบัญชีอยู่ที่บันทึกยอดยกมา)'),
  C('payment_terms', 'str60', th='เงื่อนไขการชำระ', src='PAYCOND'),
  C('receipt_substitute', 'bool', nn=True, d='false', th='ใบรับรองแทนใบเสร็จรับเงิน (บ.ก.111) — บิลไม่มีชื่อผู้ขาย ใช้เจ้าหนี้กลาง: ไม่ใช่ใบกำกับภาษี ไม่มีภาษีซื้อ ไม่หัก ณ ที่จ่าย ยอดทั้งหมดเป็นค่าใช้จ่าย (ใหม่ — เจ้าของ 19/11/2569)'),
  lk('payer_employee_id', 'pay_employee', 'ผู้จ่ายเงิน (พนักงานบริษัท) ที่ลงชื่อในใบรับรองแทนใบเสร็จรับเงิน (ใหม่ — เจ้าของ 19/11/2569)'),
  C('remark', 'text', th='หมายเหตุสั้น', src='REMARK'),
  C('etax_purpose_code', 'code10', th='รหัสเหตุผลใบลดหนี้ e-Tax (ETDA CDNG01-05/99 CDNS01-04/99) ของใบคืนเงินมัดจำ (RD) ที่มี VAT — ผู้ใช้เลือก (docs/19 ข้อ 8 · HANDOFF ข้อ 90) · ว่าง = ค่าเริ่มต้น CDNS04 บอกเลิกสัญญาบริการ'),
  C('gl_posted', 'char1', nn=True, d="'N'", th='N=ยังไม่ลงบัญชี Y=ลงแล้ว P=รอเซิร์ฟเวอร์ลง', src='POSTGL'),
  lk('journal_id', 'gl_journal', 'ใบสำคัญที่เกิดจากเอกสารนี้'),
  lk('approved_by', 'sys_user', 'ผู้อนุมัติ', 'APPROVE'),
  C('approved_at', 'ts', th='เวลาอนุมัติ'),
  lk('auth_user_id', 'sys_user', 'ผู้อนุมัติแทน', 'AUTHID'),
  C('print_count', 'smallint', nn=True, d='0', th='จำนวนครั้งที่พิมพ์', src='PRNCNT'),
  lk('last_printed_by', 'sys_user', 'ผู้พิมพ์ล่าสุด', 'USERPRN'),
  C('last_printed_at', 'ts', th='วันเวลาพิมพ์ล่าสุด', src='PRNDAT+PRNTIM'),
  C('cancel_reason', 'str200', th='เหตุผลยกเลิก'),
  lk('device_id', 'sys_device', 'เครื่องที่สร้างเอกสาร (ออฟไลน์)'),
  C('source_system', 'code30', th='ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy'),
  C('source_ref', 'str100', th='เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ)'),
  C('source_version', 'int', th='รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ'),
], uniq=[('company_id','doc_type_id','doc_no'),('company_id','source_system','source_ref')],
 idx=[('company_id','doc_class','doc_date'),('company_id','customer_id','doc_date'),('company_id','supplier_id','doc_date'),('company_id','doc_no')],
 note='รวมเอกสารทุกระบบไว้ตารางเดียวตามแนว ARTRN/APTRN ของ Express — ทำให้การออกเลข การซิงก์ การลงบัญชี และ audit ใช้กลไกเดียวกัน'))

add(T('doc_line', 'บรรทัดรายการของเอกสาร (สินค้า บริการ ค่าใช้จ่าย บัญชี)', 'doc', express='STCRD + OESOIT + POPRIT + GLPTTIT + BKTRNIT', cols=[
  lk('header_id', 'doc_header', 'หัวเอกสาร', 'DOCNUM', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับบรรทัด', src='SEQNUM'),
  C('line_kind', 'char1', nn=True, d="'I'", th='I=สินค้า/บริการ G=บรรทัดบัญชี (ระบุบัญชีตรง) T=ข้อความ K=ส่วนประกอบสินค้าชุดที่ตัด/รับสต๊อก (อ้างบรรทัดชุดด้วย source_line_id)', chk="line_kind IN ('I','G','T','K')"),
  lk('item_id', 'md_item', 'สินค้า/บริการ/รหัสค่าใช้จ่าย', 'STCRD.STKCOD'),
  lk('account_id', 'gl_account', 'บัญชี (บรรทัดบัญชี เช่น เงินสดย่อย ค่าใช้จ่ายอื่น)', 'GLPTTIT.ACCNUM'),
  C('description', 'str200', th='รายละเอียด (แก้ชื่อสินค้าได้)', src='STCRD.STKDES'),
  lk('warehouse_id', 'md_warehouse', 'คลัง', 'STCRD.LOCCOD'),
  lk('department_id', 'md_department', 'แผนก', 'STCRD.DEPCOD'),
  lk('project_id', 'md_project', 'โครงการ', 'STCRD.JOBCOD'),
  C('project_phase', 'code10', th='ขั้นตอนโครงการ', src='STCRD.PHASE'),
  C('cost_code', 'code10', th='รหัสต้นทุน', src='STCRD.COSCOD'),
  C('qty', 'qty', nn=True, d='0', th='จำนวน (หน่วยที่ป้อน)', src='TRNQTY / ORDQTY'),
  lk('unit_id', 'md_unit', 'หน่วย', 'TQUCOD'),
  C('factor', 'qty', nn=True, d='1', th='ตัวคูณเป็นหน่วยหลัก', src='TFACTOR'),
  C('base_qty', 'qty', nn=True, d='0', th='จำนวนเป็นหน่วยหลัก = qty × factor', src='XTRNQTY'),
  C('unit_price', 'qty', nn=True, d='0', th='ราคาต่อหน่วย', src='UNITPR'),
  C('discount_text', 'str20', th='สูตรส่วนลดรายบรรทัด', src='DISC'),
  C('discount_amount', 'money', nn=True, d='0', th='ส่วนลดรายบรรทัด', src='DISCAMT'),
  C('line_amount', 'money', nn=True, d='0', th='จำนวนเงิน (ตามประเภทราคาของเอกสาร)', src='TRNVAL'),
  C('net_amount', 'money', nn=True, d='0', th='มูลค่าสุทธิก่อน VAT (หลังเฉลี่ยส่วนลดท้ายบิล)', src='NETVAL'),
  C('vat_code', 'char1', th='ประเภท VAT รายบรรทัด (0=ยกเว้น 1=มี VAT 2=อัตรา 0%)', src='VATCOD'),
  C('is_free', 'bool', nn=True, d='false', th='ของแถม', src='FREE'),
  C('line_note', 'text', th='หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569)', src='ARTRNRM (บรรทัด)'),
  C('line_note_print', 'bool', nn=True, d='false', th='พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร'),
  C('return_to_stock', 'bool', th='รับคืน/ส่งคืนแล้วเข้าสต๊อก (ใบลดหนี้)', src='RETSTK'),
  C('stock_effect', 'smallint', nn=True, d='0', th='ผลต่อสต๊อก +1 รับเข้า −1 จ่ายออก 0 ไม่กระทบ', chk='stock_effect IN (-1,0,1)'),
  C('movement_code', 'char1', th='รหัสการเคลื่อนไหวเดิม (POSOPR: 0 ซื้อ 1 รับ/ปรับเพิ่ม 2 รับคืน 3 โอนออก 4 โอนเข้า 5 ปรับต้นทุน 6 เบิกใช้ 7 ส่งคืน 8 ปรับปรุง 9 ขาย : ตรวจนับ = เพิ่มหนี้ > คชจ.อื่น)', src='STCRD.POSOPR'),
  C('cost_unit', 'qty', th='ต้นทุนต่อหน่วยหลัก (คำนวณตอน post)', src='XUNITPR'),
  C('cost_amount', 'money', th='มูลค่าต้นทุน (คำนวณตอน post)', src='XTRNVAL'),
  C('sales_value', 'money', th='มูลค่าขายสุทธิ (สำหรับรายงานกำไรขั้นต้น)', src='XSALVAL'),
  lk('source_line_id', 'doc_line', 'บรรทัดต้นทาง (บรรทัด SO/PO/IV ที่อ้างถึง)', 'STCRD.RDOCNUM'),
  lk('party_customer_id', 'md_customer', 'ลูกค้าของบรรทัด (denormalized จากหัว — ใช้ค้นสต๊อกการ์ดตามคู่ค้า)', 'STCRD.PEOPLE'),
  lk('party_supplier_id', 'md_supplier', 'ผู้จำหน่ายของบรรทัด', 'STCRD.PEOPLE'),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', 'STCRD.SLMCOD'),
  C('ordered_qty', 'qty', th='จำนวนสั่ง (SO/PO)', src='OESOIT/POPRIT.ORDQTY'),
  C('remaining_qty', 'qty', th='ค้างส่ง/ค้างรับ', src='REMQTY'),
  C('cancelled_qty', 'qty', th='จำนวนยกเลิก', src='CANCELQTY'),
  C('cancel_reason_code', 'code10', th='เหตุผลยกเลิก lookup 42/43', src='CANCELTYP'),
  C('cancel_date', 'date', th='วันที่ยกเลิก', src='CANCELDAT'),
  C('delivery_date', 'date', th='วันส่ง/รับของรายบรรทัด', src='DLVDAT / RCVDAT'),
  lk('gl_debit_account_id', 'gl_account', 'บัญชีเดบิตที่ระบุเอง (ทับกฎ)', 'STCRD.ACCNUMDR'),
  lk('gl_credit_account_id', 'gl_account', 'บัญชีเครดิตที่ระบุเอง (ทับกฎ)', 'STCRD.ACCNUMCR'),
  C('packing', 'str30', th='บรรจุ', src='PACKING'),
  C('reimburse_flag', 'char1', th='สถานะเบิกชดเชย (เงินสดย่อย)', src='STCRD.REIMBURSE'),
], uniq=[('header_id','line_no')], idx=[('item_id','warehouse_id'),('source_line_id',)],
 note='ฟิลด์ต้นทุนรายล็อตใน STCRD (MLOTNUM MREMBAL LOTBAL …) ย้ายไป inv_cost_layer / inv_stock_ledger'))

add(T('doc_note', 'หมายเหตุเพิ่มเติมของเอกสาร/บรรทัด (สูงสุด 10 บรรทัด)', 'doc', express='ARTRNRM', cols=[
  lk('header_id', 'doc_header', 'เอกสาร', 'ARTRNRM.DOCNUM', nn=True),
  lk('line_id', 'doc_line', 'บรรทัด (ว่าง = ระดับเอกสาร)', 'ARTRNRM.SEQNUM'),
  C('seq', 'smallint', nn=True, th='ลำดับหมายเหตุ'),
  C('text', 'str200', nn=True, th='ข้อความ', src='ARTRNRM.REMARK'),
], uniq=[('header_id','line_id','seq')], note="SEQNUM '@1' = หมายเหตุระดับเอกสาร ' 1' = หมายเหตุของบรรทัดที่ 1"))

add(T('md_note', 'หมายเหตุเพิ่มเติมของแฟ้มหลัก (สินค้า ลูกค้า ผู้จำหน่าย) สูงสุด 10 บรรทัด', 'md', express='ARTRNRM (DOCNUM = รหัสสินค้า/ผู้จำหน่าย)', cols=[
  C('entity_type', 'code10', nn=True, th='ITEM CUSTOMER SUPPLIER', chk="entity_type IN ('ITEM','CUSTOMER','SUPPLIER')"),
  C('entity_id', 'uuid', nn=True, th='id ของสินค้า/ลูกค้า/ผู้จำหน่าย'),
  C('seq', 'smallint', nn=True, th='ลำดับ'),
  C('text', 'str200', nn=True, th='ข้อความ', src='ARTRNRM.REMARK'),
], uniq=[('entity_type','entity_id','seq')], note='พบจากข้อมูลจริง: ARTRNRM ไม่ได้เก็บแค่หมายเหตุเอกสาร แต่เก็บหมายเหตุของสินค้า/ผู้จำหน่ายด้วย โดยใช้รหัสแทนเลขที่เอกสาร'))

add(T('doc_link', 'ความสัมพันธ์ระหว่างเอกสาร (อ้างถึง/แปลง/หักมัดจำ/ลดหนี้)', 'doc', express='ARTRN.SONUM/ADVNUM, APTRN.PONUM/ADVNUM', cols=[
  lk('from_header_id', 'doc_header', 'เอกสารต้นทาง (เช่น SO, PO, AI, AE, IV เดิม)', nn=True),
  lk('to_header_id', 'doc_header', 'เอกสารปลายทาง (IV, RR, SR …)', nn=True),
  C('link_type', 'code10', nn=True, th='FULFIL (SO→IV, PO→RR) CONVERT (QT→SO) DEPOSIT (AI→IV/HS/RE/RD, AE→RR) ADJUST (IV→DR/SR, RR→CP/GR)'),
  C('amount', 'money', th='จำนวนเงินที่หัก/อ้างถึง (เช่น ยอดหักมัดจำ)'),
  C('vat_amount', 'money', th='ภาษีขายที่ลดของยอดนี้ (ใบคืนเงินมัดจำ RD ที่คืนมัดจำมี VAT = ใบลดหนี้ · 0 = มัดจำไม่มี VAT · ว่าง = ลิงก์ชนิดอื่น)'),
], uniq=[('from_header_id','to_header_id','link_type')]))

add(T('doc_bill_item', 'รายการใบกำกับในใบวางบิล / ใบรับวางบิล', 'doc', express='ARTRN.BILNUM / APTRN.BILNUM (+ARBILIT/APBILIT)', cols=[
  lk('bill_header_id', 'doc_header', 'ใบวางบิล BI / ใบรับวางบิล BR', nn=True),
  lk('invoice_header_id', 'doc_header', 'ใบกำกับ/ใบเพิ่มหนี้/ลดหนี้ ที่วางบิล', nn=True),
  C('amount', 'money', nn=True, th='ยอดที่วางบิล'),
  C('vat_amount', 'money', th='ภาษี', src='ARBILIT.VATAMT'),
], uniq=[('bill_header_id','invoice_header_id')]))

add(T('doc_settlement', 'การตัดชำระหนี้ (ใบเสร็จ RE / ใบสำคัญจ่าย PS ตัดใบกำกับใด เท่าใด)', 'doc', express='ARRCPIT / APRCPIT', cols=[
  lk('payment_header_id', 'doc_header', 'ใบรับชำระ/จ่ายชำระ', 'RCPNUM'),
  lk('payment_journal_id', 'gl_journal', 'หรือ ใบสำคัญ JV ที่ใช้ตัดหนี้ (พบในข้อมูลจริง)', 'RCPNUM = GLJNL.VOUCHER'),
  lk('invoice_header_id', 'doc_header', 'เอกสารที่ถูกตัด (IV DR SR AI / RR CP GR AE)', 'DOCNUM', nn=True),
  C('express_rectype', 'char1', th='RECTYP ของเอกสารที่ถูกตัด', src='RECTYP'),
  C('amount', 'money', nn=True, th='ยอดที่ตัดชำระ', src='RCVAMT / PAYAMT'),
  C('vat_amount', 'money', nn=True, d='0', th='ภาษีที่ถึงกำหนด (เกณฑ์เงินสด)', src='VATAMT'),
  C('line_note', 'text', th='หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569)'),
  C('line_note_print', 'bool', nn=True, d='false', th='พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร'),
], uniq=[('payment_header_id','payment_journal_id','invoice_header_id')], idx=[('invoice_header_id',)],
 note='ต้องมี payment_header_id หรือ payment_journal_id อย่างใดอย่างหนึ่ง (CHECK)'))

add(T('doc_attachment', 'ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเป็นหลักฐาน") — PDF รูป Excel Word ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ต่อเอกสาร · รูปย่อ/บีบอัดก่อนส่ง', 'doc', express='(ใหม่)', cols=[
  lk('header_id', 'doc_header', 'เอกสาร (ขาย ซื้อ มัดจำ รับ/จ่ายชำระ ธนาคาร ฯลฯ)'),
  lk('journal_id', 'gl_journal', 'หรือ ใบสำคัญลงบัญชี'),
  lk('filing_id', 'tax_filing', 'หรือ การยื่นแบบภาษี (แบบที่ยื่น ใบเสร็จกรมสรรพากร)'),
  C('line_no', 'smallint', nn=True, th='ลำดับไฟล์'),
  C('name', 'str200', nn=True, th='ชื่อไฟล์เดิม'),
  C('mime', 'str100', nn=True, th='ชนิดไฟล์ เช่น application/pdf image/jpeg'),
  C('original_bytes', 'int', nn=True, th='ขนาดไฟล์ก่อนบีบอัด (ไบต์)'),
  C('bytes', 'int', nn=True, th='ขนาดที่เก็บจริงหลังบีบอัด (ไบต์)'),
  C('encoding', 'code10', th='gzip = เก็บแบบบีบอัด (คลายก่อนส่งให้ผู้ใช้) · ว่าง = เก็บตามเดิม', chk="encoding IN ('gzip')"),
  C('data', 'text', nn=True, d="''", th='ไฟล์ (base64) — ว่างเมื่อเก็บในที่เก็บไฟล์ (storage_key)'),
  C('storage_key', 'str200', th='ที่อยู่ไฟล์ในที่เก็บไฟล์ R2 <company_id>/attachment/<uuid>.<ext> (docs/20) — ว่าง = ไฟล์อยู่ในช่อง data'),
], idx=[('header_id',), ('journal_id',), ('filing_id',)],
 note='ต้องมี header_id journal_id หรือ filing_id อย่างใดอย่างหนึ่ง (CHECK) · ลบไฟล์ = ตั้ง deleted_at + ล้างข้อมูลไฟล์'))

add(T('doc_payment', 'วิธีรับ/จ่ายเงินของเอกสาร (เงินสด เช็ค โอน หัก ณ ที่จ่าย …)', 'doc', express='ARRCPCQ / APRCPCQ', cols=[
  lk('header_id', 'doc_header', 'เอกสาร (RE PS AI AE HS HP OI OE DP)', 'RCPNUM', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  lk('payment_method_id', 'md_payment_method', 'วิธีชำระ (2 ตัวแรกของ CHQNUM)', 'CHQNUM[1:2]', nn=True),
  C('reference_no', 'code30', th='เลขที่อ้างอิง (เลขเช็ค/เลขโอน)', src='CHQNUM[3:]'),
  C('amount', 'money', nn=True, th='จำนวนเงิน (บวก=รับ/จ่ายจริง ลบ=ส่วนหัก)', src='RCVAMT / PAYAMT'),
  lk('cheque_id', 'fin_cheque', 'รายการในทะเบียนเช็ค/โอน', 'BKTRN.CHQNUM'),
], uniq=[('header_id','line_no')]))

add(T('doc_abbr_invoice', 'ใบกำกับภาษีอย่างย่อจากเครื่อง POS ที่รวมอยู่ในขายสด (HS) รายวัน — รายงานภาษีขาย 1 บรรทัดต่อเครื่องต่อวัน (docs/17 B0.4)', 'doc', express='(ใหม่)', cols=[
  lk('header_id', 'doc_header', 'ขายสด HS ที่รวมยอด', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  C('pos_device_code', 'code20', nn=True, th='รหัสเครื่อง POS (เลขทะเบียนเครื่องตาม ภ.พ.06)'),
  C('inv_from', 'code20', nn=True, th='ใบกำกับภาษีอย่างย่อ เลขที่เริ่ม'),
  C('inv_to', 'code20', nn=True, th='ใบกำกับภาษีอย่างย่อ เลขที่สุดท้าย'),
  C('inv_count', 'int', nn=True, th='จำนวนใบ'),
  C('base_amount', 'money', nn=True, d='0', th='มูลค่าก่อน VAT (ไม่รวม VAT)'),
  C('vat_amount', 'money', nn=True, d='0', th='ภาษีมูลค่าเพิ่ม'),
  C('exempt_amount', 'money', nn=True, d='0', th='มูลค่าที่ได้รับยกเว้น VAT'),
], uniq=[('header_id','line_no')]))

add(T('doc_charge', 'รายการหักจากยอดรับชำระ: ค่า GP/คอมมิชชั่น ค่าธรรมเนียม ค่าโฆษณาที่แพลตฟอร์มออนไลน์หักก่อนโอน (Grab LINE MAN Agoda Booking.com Airbnb — ข้อกำหนดเจ้าของ 31/10/2569)', 'doc', cols=[
  lk('header_id', 'doc_header', 'ใบเสร็จรับเงิน (RE) ที่ถูกหัก', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ'),
  lk('supplier_id', 'md_supplier', 'ผู้ให้บริการ (แพลตฟอร์ม) — ผู้ขายในภาษีซื้อ / ผู้ถูกหักในภาษีหัก ณ ที่จ่าย', nn=True),
  lk('item_id', 'md_item', 'รหัสค่าใช้จ่าย (บัญชีค่าใช้จ่ายตามกลุ่มบัญชีของรหัส) — ว่างเมื่อใช้รายการหักที่ตั้งไว้ที่ประเภทเอกสาร'),
  lk('account_id', 'gl_account', 'บัญชีค่าใช้จ่ายจากรายการหักที่ตั้งไว้ที่ประเภทเอกสาร (มาก่อนรหัสค่าใช้จ่าย)'),
  C('description', 'str200', th='รายละเอียด'),
  C('amount', 'money', nn=True, th='ค่าบริการก่อนภาษีมูลค่าเพิ่ม (VAT 0 = ยอดที่ถูกหักทั้งหมด)'),
  C('vat_type', 'char1', nn=True, d="'1'", th='0=ไม่มี VAT/ขอคืนไม่ได้ 1=ภาษีซื้อ 7% (ใบกำกับภาษีในประเทศ) 3=ภ.พ.36 (ผู้ให้บริการต่างประเทศ นำส่งภาษีแทน)', chk="vat_type IN ('0','1','3')"),
  C('vat_amount', 'money', nn=True, d='0', th='ภาษีมูลค่าเพิ่ม'),
  C('tax_invoice_no', 'code30', th='เลขที่ใบกำกับภาษี/ใบแจ้งหนี้ของผู้ให้บริการ'),
  C('tax_invoice_date', 'date', th='วันที่ใบกำกับภาษี'),
  C('wht_form', 'code4', th='แบบภาษีหัก ณ ที่จ่ายที่เราหัก S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 (ว่าง = ไม่หัก)'),
  C('wht_income_type', 'str60', th='ประเภทเงินได้ (ค่าบริการ ค่านายหน้า ค่าโฆษณา)'),
  C('wht_rate', 'rate', nn=True, d='0', th='อัตราภาษีหัก ณ ที่จ่าย %'),
  C('wht_amount', 'money', nn=True, d='0', th='ภาษีหัก ณ ที่จ่าย'),
  C('wht_condition', 'char1', nn=True, d="'1'", th='1=หัก ณ ที่จ่าย (แพลตฟอร์มหักเต็มแล้ว → เรียกคืน) 3=ออกภาษีให้ครั้งเดียว (เป็นค่าใช้จ่าย)', chk="wht_condition IN ('1','3')"),
], uniq=[('header_id','line_no')]))

# =====================================================================
# FINANCE
# =====================================================================
add(T('fin_cheque', 'ทะเบียนเช็ครับ/เช็คจ่าย และรายการโอนผ่านธนาคาร', 'fin', express='BKTRN', cols=[
  lk('branch_id', 'sys_branch', 'สาขา'),
  C('direction', 'char1', nn=True, th='R=รับ P=จ่าย', src='BKTRN.BKTRNTYP', chk="direction IN ('R','P')"),
  C('instrument', 'code10', nn=True, th='CHEQUE TRANSFER CARD', src='BKTRN.BKTRNTYP (QR/QP=เช็ค bR/bP=โอน)'),
  C('cheque_no', 'code30', nn=True, th='เลขที่เช็ค/อ้างอิง', src='BKTRN.CHQNUM'),
  C('cheque_date', 'date', nn=True, th='วันที่หน้าเช็ค', src='BKTRN.CHQDAT'),
  lk('bank_id', 'md_bank', 'ธนาคารของเช็ค (เช็ครับ)', 'BKTRN.BNKCOD'),
  C('bank_branch', 'str60', th='สาขาธนาคาร', src='BKTRN.BRANCH'),
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝากของกิจการ (นำฝาก/สั่งจ่าย)', 'BKTRN.BNKACC'),
  lk('customer_id', 'md_customer', 'ลูกค้าผู้สั่งจ่าย', 'BKTRN.CUSCOD'),
  lk('supplier_id', 'md_supplier', 'ผู้รับเงิน', 'BKTRN.CUSCOD'),
  C('payee_name', 'str120', th='ชื่อบนเช็ค', src='BKTRN.NAME'),
  lk('department_id', 'md_department', 'แผนก', 'BKTRN.DEPCOD'),
  C('received_date', 'date', th='วันที่รับเช็ค', src='BKTRN.GETDAT'),
  C('deposit_date', 'date', th='วันที่นำฝาก', src='BKTRN.PAYINDAT'),
  C('pass_date', 'date', th='วันที่เช็คผ่าน', src='BKTRN.TRNDAT'),
  C('amount', 'money', nn=True, th='จำนวนเงินหน้าเช็ค', src='BKTRN.AMOUNT'),
  C('charge', 'money', nn=True, d='0', th='ค่าธรรมเนียม', src='BKTRN.CHARGE'),
  C('net_amount', 'money', nn=True, th='ยอดสุทธิเข้าบัญชี', src='BKTRN.NETAMT'),
  C('remaining_amount', 'money', nn=True, d='0', th='ยอดเช็คที่ยังไม่ได้ใช้ตัดหนี้', src='BKTRN.REMAMT'),
  C('written_off_amount', 'money', nn=True, d='0', th='ยอดคงเหลือในเช็คที่ตัดเป็นรายได้อื่น (S-BK-12)', src='BKTRN.REMCUT'),
  lk('writeoff_journal_id', 'gl_journal', 'ใบสำคัญตัดยอดคงเหลือเป็นรายได้'),
  C('status', 'code4', nn=True, th='สถานะเช็ค (ISTAB 02): 00 ในมือ 01 รอเรียกเก็บ 02 คืนยื่นใหม่ 05 คืน 10 ผ่าน 19 ผ่าน(โอน) …', src='BKTRN.CHQSTAT'),
  C('is_settled', 'bool', nn=True, d='false', th='ใช้ตัดหนี้ครบแล้ว', src='BKTRN.CMPLAPP'),
  lk('source_header_id', 'doc_header', 'เอกสารที่รับ/จ่ายเช็คนี้', 'BKTRN.VOUCHER'),
  lk('source_journal_id', 'gl_journal', 'ใบสำคัญที่ป้อนเช็คนี้ (บันทึกจากสมุดรายวัน S-GL-04)'),
  lk('deposit_header_id', 'doc_header', 'ใบนำฝากเช็ค BQ/SQ', 'BKTRNIT.DEPNUM'),
  lk('pass_journal_id', 'gl_journal', 'ใบสำคัญผ่านเช็ค'),
  C('remark', 'str200', th='หมายเหตุ', src='BKTRN.REMARK'),
], uniq=[('company_id','direction','cheque_no','bank_account_id')], idx=[('company_id','status','cheque_date')]))

add(T('fin_cheque_event', 'ประวัติสถานะเช็ค (นำฝาก ผ่าน คืน ยื่นใหม่ ขายลด)', 'fin', express='(Express เก็บเฉพาะสถานะล่าสุด)', cols=[
  lk('cheque_id', 'fin_cheque', 'เช็ค', nn=True),
  C('event_date', 'date', nn=True, th='วันที่'),
  C('from_status', 'code4', th='สถานะเดิม'),
  C('to_status', 'code4', nn=True, th='สถานะใหม่'),
  C('reason', 'str200', th='เหตุผล (เช่น เช็คคืนเพราะเงินไม่พอ)'),
  lk('header_id', 'doc_header', 'เอกสารที่ทำให้เปลี่ยนสถานะ'),
]))

add(T('fin_bank_ledger', 'สมุดบัญชีเงินฝาก (ทุกการเคลื่อนไหว ใช้กระทบยอดธนาคาร)', 'fin', sync='server', express='(คำนวณจาก BKTRN/เอกสาร)', cols=[
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('txn_date', 'date', nn=True, th='วันที่'),
  C('amount', 'money', nn=True, th='จำนวนเงิน (+ฝาก −ถอน)'),
  lk('header_id', 'doc_header', 'เอกสารต้นทาง'),
  lk('cheque_id', 'fin_cheque', 'เช็ค/โอน'),
  C('description', 'str200', th='คำอธิบาย'),
  C('statement_ref', 'code30', th='อ้างอิง Bank statement (กระทบยอด)'),
  C('reconciled_at', 'date', th='วันที่กระทบยอดแล้ว'),
], idx=[('bank_account_id','txn_date')]))

# =====================================================================
# INVENTORY (server-computed ledgers; cached on client)
# =====================================================================
add(T('inv_stock_ledger', 'บัญชีคุมสินค้า (สต๊อกการ์ด) — หนึ่งแถวต่อการเคลื่อนไหวที่ post แล้ว', 'inv', sync='server', express='STCRD (ส่วนที่ POSOPR ≠ ว่าง)', cols=[
  lk('item_id', 'md_item', 'สินค้า', 'STCRD.STKCOD', nn=True),
  lk('warehouse_id', 'md_warehouse', 'คลัง', 'STCRD.LOCCOD', nn=True),
  C('txn_date', 'date', nn=True, th='วันที่', src='STCRD.DOCDAT'),
  lk('line_id', 'doc_line', 'บรรทัดเอกสาร', 'STCRD', nn=True),
  C('movement_code', 'char1', nn=True, th='รหัสการเคลื่อนไหว (POSOPR)', src='STCRD.POSOPR'),
  C('qty', 'qty', nn=True, th='จำนวนหน่วยหลัก (+เข้า −ออก)', src='XTRNQTY'),
  C('unit_cost', 'qty', nn=True, th='ต้นทุนต่อหน่วย', src='XUNITPR'),
  C('value', 'money', nn=True, th='มูลค่า (+/−)', src='XTRNVAL'),
  C('balance_qty', 'qty', th='ยอดคงเหลือหลังรายการ (running)'),
  C('balance_value', 'money', th='มูลค่าคงเหลือหลังรายการ'),
], idx=[('item_id','warehouse_id','txn_date')]))

add(T('inv_cost_layer', 'ล็อตต้นทุน FIFO (รับเข้าแต่ละครั้ง และยอดคงเหลือของล็อต)', 'inv', sync='server', express='STCRD.MLOTNUM/MREMBAL/MREMVAL', cols=[
  lk('item_id', 'md_item', 'สินค้า', nn=True),
  lk('warehouse_id', 'md_warehouse', 'คลัง (ถ้าคิดต้นทุนแยกคลัง)'),
  lk('receipt_line_id', 'doc_line', 'บรรทัดที่รับเข้า (เกิดล็อต)', nn=True),
  C('lot_date', 'date', nn=True, th='วันที่ล็อต'),
  C('qty_in', 'qty', nn=True, th='จำนวนรับ'),
  C('value_in', 'money', nn=True, th='มูลค่ารับ'),
  C('qty_remaining', 'qty', nn=True, th='จำนวนคงเหลือในล็อต', src='MREMBAL'),
  C('value_remaining', 'money', nn=True, th='มูลค่าคงเหลือในล็อต', src='MREMVAL'),
], idx=[('item_id','warehouse_id','lot_date')]))

add(T('inv_cost_consumption', 'การตัดล็อต FIFO ของบรรทัดจ่ายออก', 'inv', sync='server', express='STCRD.MLOTNUM ของบรรทัดจ่ายออก', cols=[
  lk('issue_line_id', 'doc_line', 'บรรทัดจ่ายออก', nn=True),
  lk('layer_id', 'inv_cost_layer', 'ล็อตที่ถูกตัด', nn=True),
  C('qty', 'qty', nn=True, th='จำนวนที่ตัด'),
  C('value', 'money', nn=True, th='มูลค่าที่ตัด'),
]))

add(T('inv_stock_balance', 'ยอดคงเหลือปัจจุบันต่อสินค้า×คลัง (สรุปจาก ledger; client ใช้แบบอ่านอย่างเดียว)', 'inv', express='STLOC (+STMAS.TOTBAL)', cols=[
  lk('item_id', 'md_item', 'สินค้า', 'STLOC.STKCOD', nn=True),
  lk('warehouse_id', 'md_warehouse', 'คลัง', 'STLOC.LOCCOD', nn=True),
  C('qty_on_hand', 'qty', nn=True, d='0', th='ยอดคงเหลือ', src='STLOC.LOCBAL'),
  C('value_on_hand', 'money', nn=True, d='0', th='มูลค่าคงเหลือ', src='STLOC.LOCVAL'),
  C('avg_cost', 'qty', th='ต้นทุนเฉลี่ย/หน่วย', src='STLOC.UNITPR'),
  C('qty_on_order', 'qty', nn=True, d='0', th='ค้างรับจาก PO', src='STLOC.LOCREO'),
  C('qty_reserved', 'qty', nn=True, d='0', th='ค้างส่งตาม SO', src='STLOC.LOCRES'),
  C('qty_offline_pending', 'qty', nn=True, d='0', th='(client) ยอดที่ตัด/รับในเครื่องแต่ยังไม่ซิงก์'),
  C('last_purchase_date', 'date', th='ซื้อล่าสุด', src='STLOC.LPURDAT'),
  C('last_sale_date', 'date', th='ขายล่าสุด', src='STLOC.LSELDAT'),
  C('last_move_date', 'date', th='เคลื่อนไหวล่าสุด', src='STLOC.LMOVDAT'),
  C('last_count_date', 'date', th='ตรวจนับล่าสุด', src='STLOC.TAKDAT'),
  C('shelf', 'code10', th='ชั้นเก็บ', src='STLOC.AREA'),
], uniq=[('company_id','item_id','warehouse_id')],
 note='ยอดรายงวด QTY1–QTY12NY/VAL1–VAL12NY ใน STLOC ไม่เก็บ ใช้ view จาก inv_stock_ledger'))

add(T('inv_stock_count', 'ผลการตรวจนับสินค้า', 'inv', express='STTAK', cols=[
  lk('warehouse_id', 'md_warehouse', 'คลัง', 'STTAK.LOCCOD', nn=True),
  lk('item_id', 'md_item', 'สินค้า', 'STTAK.STKCOD', nn=True),
  C('count_date', 'date', nn=True, th='วันที่ตรวจนับ', src='STTAK.TAKDAT'),
  C('shelf', 'code10', th='พื้นที่/ชั้นเก็บ', src='STTAK.AREA'),
  C('counted_qty', 'qty', th='จำนวนที่นับได้ (หน่วยหลัก)', src='STTAK.PHYBAL'),
  C('counted_unit_qty', 'qty', th='จำนวนนับในหน่วยตรวจนับ', src='STTAK.XQUQTY'),
  C('system_qty', 'qty', th='ยอดตามระบบ ณ วันนับ'),
  C('diff_qty', 'qty', th='ผลต่าง', src='STTAK.DIFQTY'),
  C('flag', 'char1', nn=True, d="'1'", th='1=เตรียมนับ 3=บันทึกผลนับ 6=ปรับปรุงแล้ว', src='STTAK.TAKFLG'),
  lk('adjust_line_id', 'doc_line', 'บรรทัดใบปรับปรุง TK ที่สร้าง', 'STTAK.DOCNUM+SEQNUM'),
], uniq=[('company_id','warehouse_id','item_id','count_date')]))

add(T('md_serial', 'ทะเบียนหมายเลขเครื่อง/Serial และการรับประกัน', 'md', express='ISSN', cols=[
  C('serial_no', 'code40', nn=True, th='หมายเลขเครื่อง', src='ISSN.SERIAL'),
  C('machine_no', 'code40', th='Machine No.', src='ISSN.M_NO'),
  C('category_code', 'code10', th='หมวดสินค้า', src='ISSN.STKGRP'),
  lk('item_id', 'md_item', 'สินค้า'),
  lk('sale_line_id', 'doc_line', 'บรรทัดขาย', 'ISSN.IVCNUM'),
  C('sale_date', 'date', th='วันที่ขาย', src='ISSN.SAL_DATE'),
  C('warranty_end', 'date', th='สิ้นสุดประกัน', src='ISSN.EXP_DATE'),
  lk('customer_id', 'md_customer', 'ลูกค้า', 'ISSN.CUSCOD'),
  C('description', 'str200', th='รายละเอียด', src='ISSN.DESCRIP'),
  C('ref_code', 'code30', th='รหัสอ้างอิง (สื่อความหมาย เช่น CDROM ASUS 48X)', src='ISSN.M_INFO'),
  C('customer_name', 'str200', th='ชื่อลูกค้า (กรณีไม่มีรหัส)', src='ISSN.CUSNAM'),
  lk('salesperson_id', 'md_salesperson', 'ผู้ขาย', 'ISSN.SLMNAM'),
  C('print_count', 'int', nn=True, d='0', th='จำนวนครั้งที่พิมพ์บัตรรับประกัน', src='ISSN.PRNCNT'),
  C('last_printed_at', 'ts', th='พิมพ์บัตรรับประกันล่าสุด', src='ISSN.PRNDAT'),
], uniq=[('company_id','serial_no')]))
add(T('md_serial_service', 'ประวัติการซ่อม/บริการของ Serial', 'md', express='ISSNIT', cols=[
  lk('serial_id', 'md_serial', 'Serial', nn=True),
  C('service_date', 'date', nn=True, th='วันที่', src='ISSNIT.DATE'),
  C('service_by', 'str60', th='ผู้ให้บริการ', src='ISSNIT.SERVANT'),
  C('detail', 'text', th='รายละเอียด', src='ISSNIT.SERVDESC'),
]))

# =====================================================================
# GL transactions
# =====================================================================
add(T('gl_journal', 'ใบสำคัญ / รายการสมุดรายวัน (ทั้งบันทึกเองและที่ระบบอื่นส่งมา)', 'gl', express='GLJNL', cols=[
  lk('branch_id', 'sys_branch', 'สาขา'),
  lk('journal_book_id', 'gl_journal_book', 'สมุดรายวัน', 'GLJNL.JNLTYP', nn=True),
  C('voucher_no', 'code30', nn=True, th='เลขที่ใบสำคัญ (เอกสารจากระบบอื่นใช้เลขเดียวกับเอกสาร)', src='GLJNL.VOUCHER'),
  C('voucher_date', 'date', nn=True, th='วันที่', src='GLJNL.VOUDAT'),
  lk('period_id', 'gl_period', 'งวดบัญชี', nn=True),
  C('description', 'str200', th='คำอธิบาย', src='GLJNL.DESCRP'),
  C('reference', 'code30', th='อ้างอิง', src='GLJNL.REFNUM'),
  C('source_module', 'code4', th='ระบบต้นทาง (ว่าง = บันทึกเองใน GL)', src='GLJNL.SRCJNL'),
  lk('source_header_id', 'doc_header', 'เอกสารต้นทาง'),
  C('status', 'char1', nn=True, d="'U'", th='U=ยังไม่ผ่านรายการ P=ผ่านรายการแล้ว (Post)', src='GLJNL.TRNSTAT', chk="status IN ('U','P')"),
  C('doc_status', 'char1', nn=True, d="'N'", th='N=ปกติ C=ยกเลิก', src='GLJNL.DOCSTAT', chk="doc_status IN ('N','C')"),
  lk('reversal_of_id', 'gl_journal', 'กลับรายการของใบสำคัญใด', 'GLJNL.REVERSE'),
  lk('posted_by', 'sys_user', 'ผู้ผ่านรายการ', 'GLJNL.POSTID'),
  C('posted_at', 'ts', th='วันที่ผ่านรายการ', src='GLJNL.POSDAT'),
  C('total_debit', 'money', nn=True, d='0', th='รวมเดบิต'),
  C('total_credit', 'money', nn=True, d='0', th='รวมเครดิต'),
  C('print_count', 'smallint', nn=True, d='0', th='จำนวนครั้งที่พิมพ์', src='GLJNL.PRNCNT'),
  lk('approved_by', 'sys_user', 'ผู้อนุมัติ', 'GLJNL.APPROVE'),
  C('approved_at', 'ts', th='เวลารับรอง'),
  lk('last_printed_by', 'sys_user', 'ผู้พิมพ์ล่าสุด', 'GLJNL.USERPRN'),
  C('last_printed_at', 'ts', th='วันเวลาพิมพ์ล่าสุด', src='GLJNL.PRNDAT'),
  C('source_system', 'code30', th='ระบบต้นทางที่ส่งเอกสารผ่าน API (WTS Connect v1) เช่น wts-pos wts-living wts-sop — ว่าง = คีย์ใน Buddy'),
  C('source_ref', 'str100', th='เลขอ้างอิงของเอกสารที่ระบบต้นทาง (ส่งซ้ำด้วยเลขเดิม = ไม่สร้างซ้ำ)'),
  C('source_version', 'int', th='รุ่นของเอกสารต้นทาง: สูงกว่า = แก้เอกสารเดิม · ต่ำกว่า = ปฏิเสธ'),
  C('from_express', 'bool', nn=True, d='false', th='ย้ายมาจาก Express (GLJNL) — ไม่นับเป็นการใช้งานของแพ็กเกจ (HANDOFF 193)'),
], uniq=[('company_id','journal_book_id','voucher_no'),('company_id','source_system','source_ref')], idx=[('company_id','voucher_date'),('source_header_id',)]))

add(T('gl_journal_line', 'รายการเดบิต/เครดิตของใบสำคัญ', 'gl', express='GLJNLIT', cols=[
  lk('journal_id', 'gl_journal', 'ใบสำคัญ', 'GLJNLIT.VOUCHER', nn=True),
  C('line_no', 'smallint', nn=True, th='ลำดับ', src='GLJNLIT.SEQIT'),
  lk('account_id', 'gl_account', 'บัญชี', 'GLJNLIT.ACCNUM', nn=True),
  lk('department_id', 'md_department', 'แผนก', 'GLJNLIT.DEPCOD'),
  lk('project_id', 'md_project', 'โครงการ', 'GLJNLIT.JOBCOD'),
  C('project_phase', 'code10', th='ขั้นตอนโครงการ', src='GLJNLIT.PHASE'),
  C('cost_code', 'code10', th='รหัสต้นทุน', src='GLJNLIT.COSCOD'),
  C('description', 'str200', th='คำอธิบายรายการ', src='GLJNLIT.DESCRP'),
  C('line_note', 'text', th='หมายเหตุของรายการ (หลายบรรทัด คีย์ตอนคีย์รายการ — ข้อกำหนดเจ้าของ 30/10/2569)'),
  C('line_note_print', 'bool', nn=True, d='false', th='พิมพ์หมายเหตุรายการใต้บรรทัดนี้ในเอกสาร'),
  C('bank_cleared_date', 'date', th='กระทบยอดธนาคาร: วันที่รายการปรากฏใน Bank statement (เฉพาะบรรทัดบัญชีเงินฝาก)'),
  C('debit', 'money', nn=True, d='0', th='เดบิต', src="GLJNLIT.AMOUNT เมื่อ TRNTYP='0'"),
  C('credit', 'money', nn=True, d='0', th='เครดิต', src="GLJNLIT.AMOUNT เมื่อ TRNTYP='1'"),
  C('posting_role', 'code30', th='บทบาทที่กฎใช้หาบัญชี (ตรวจย้อนได้ว่าทำไมลงบัญชีนี้)'),
  C('resolved_from', 'char1', th='หาบัญชีได้จากชั้นใด 1=ประเภทเอกสาร 2=แฟ้มหลัก 3=บัญชีมาตรฐาน S=บัญชีพัก M=ป้อนเอง'),
  lk('changed_from_account_id', 'gl_account', 'บัญชีเดิมก่อนแก้', 'GLJNLIT.CHGACCFROM'),
], uniq=[('journal_id','line_no')], idx=[('account_id',)],
 note='CHECK: แต่ละบรรทัดมีได้แค่เดบิตหรือเครดิต; ผลรวมต่อใบสำคัญต้องเท่ากัน (ตรวจด้วย trigger ตอน post)'))

add(T('gl_journal_commission', 'ค่าคอมฯ ค้างจ่ายที่ระบบเงินเดือนภายนอก (WTS-HR) จ่ายในใบสำคัญนี้ (HANDOFF 254) — ลดยอดค้างจ่ายของพนักงานขาย · ใบสำคัญยกเลิก/ลบ = ไม่นับ', 'gl', sync='server', express='(ใหม่)', cols=[
  lk('journal_id', 'gl_journal', 'ใบสำคัญ', nn=True),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', nn=True),
  C('amount', 'money', nn=True, th='ค่าคอมฯ ที่จ่าย'),
], uniq=[('journal_id','salesperson_id')], idx=[('company_id','salesperson_id')]))

add(T('gl_balance', 'ยอดสะสมรายงวดต่อบัญชี×แผนก (สรุปจาก gl_journal_line)', 'gl', sync='server', express='GLBAL (DEBITn/CREDITn ×36 ช่อง)', cols=[
  lk('account_id', 'gl_account', 'บัญชี', 'GLBAL.ACCNUM', nn=True),
  lk('department_id', 'md_department', 'แผนก', 'GLBAL.DEPCOD'),
  lk('branch_id', 'sys_branch', 'สาขา (ว่าง = สำนักงานใหญ่ — ข้อกำหนดเจ้าของ 01/11/2569 งบรายสาขารวมยอดยกมา)'),
  lk('period_id', 'gl_period', 'งวด', nn=True),
  C('opening', 'money', nn=True, d='0', th='ยอดยกมาต้นงวด (เฉพาะงวดแรกของปี)', src='GLBAL.BEGLY'),
  C('debit', 'money', nn=True, d='0', th='รวมเดบิตในงวด', src='GLBAL.DEBITn'),
  C('credit', 'money', nn=True, d='0', th='รวมเครดิตในงวด', src='GLBAL.CREDITn'),
], uniq=[('company_id','account_id','department_id','branch_id','period_id')]))

add(T('gl_inventory_balance', 'บัญชีสินค้าคงเหลือ (Periodic) — ยอดคงเหลือปลายงวดที่ผู้ใช้ยืนยัน ใช้ในงบการเงินแทนยอดบัญชี', 'gl', express='GLINV', cols=[
  lk('fiscal_year_id', 'gl_fiscal_year', 'ปีบัญชี', nn=True),
  lk('account_id', 'gl_account', 'บัญชีสินค้าคงเหลือ', 'GLINV.ACCNUM', nn=True),
  lk('department_id', 'md_department', 'แผนก', 'GLINV.DEPCOD'),
  C('period_no', 'smallint', nn=True, th='งวด 1–12 (0 = ยอดยกมาปีปัจจุบัน)', src='GLINV.BEG/BAL1..12'),
  C('amount', 'money', nn=True, th='ยอดคงเหลือปลายงวด', src='GLINV.BAL1..12'),
  C('source', 'char1', nn=True, d="'M'", th='M=ป้อนเอง S=คำนวณจากระบบสินค้า (F5)', chk="source IN ('M','S')"),
], idx=[('company_id','fiscal_year_id','account_id')]))

add(T('fin_bank_statement', 'ยอดตามใบแจ้งยอดธนาคาร (Bank statement) สำหรับกระทบยอดเงินฝาก', 'fin', express='(ใหม่)', cols=[
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('statement_date', 'date', nn=True, th='วันที่ใบแจ้งยอด'),
  C('closing_balance', 'money', nn=True, th='ยอดคงเหลือตามใบแจ้งยอด'),
  C('remark', 'str200', th='หมายเหตุ'),
], uniq=[('company_id','bank_account_id','statement_date')]))

# HANDOFF 229 (เจ้าของ 01/12/2569): นำเข้า Bank statement + กระทบยอดอัตโนมัติ — ระยะ 1 Excel/CSV (ระยะ 2 PDF ตามแบบของแต่ละธนาคาร · ระยะ 3 AI อ่าน PDF สแกน)
# ทุกแหล่งแปลงเป็นบรรทัดมาตรฐาน fin_bank_statement_line · จับคู่กับบรรทัดบัญชีเงินฝากใน gl_journal_line ผ่าน fin_bank_match (ไม่แตะยอดในใบสำคัญ)
add(T('fin_bank_template', 'แบบคอลัมน์ของแฟ้ม Bank statement + ค่าการจับคู่ ต่อบัญชีเงินฝาก (ใช้ซ้ำอัตโนมัติเมื่อหัวตารางตรงกัน)', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('mapping', 'json', th='การจับคู่คอลัมน์ (StatementMapping ใน packages/core bank-statement.ts): แถวหัว แถวแรก วันที่ เวลา รายการ ถอน/ฝาก หรือยอดเดียว+DR/CR คงเหลือ อ้างอิง รูปแบบวันที่ พ.ศ./ค.ศ.'),
  C('header_signature', 'text', th='หัวตารางของแฟ้มที่ใช้แบบนี้ (แฟ้มครั้งต่อไปหัวตรงกัน = ใช้แบบนี้เลย)'),
  C('match_days', 'smallint', nn=True, d='3', th='จับคู่ได้เมื่อวันที่ห่างกันไม่เกินกี่วัน (ค่าเริ่มต้น ±3 วัน)'),
  C('auto_accept', 'bool', nn=True, d='true', th='ยืนยันคู่ที่ยอดตรง 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง ให้อัตโนมัติ (คู่อื่นผู้ใช้ติ๊กยืนยันเอง)'),
  C('match_daily_total', 'bool', nn=True, d='true', th='เทียบยอดรวมรายวัน: บัญชีลงยอดรวมของวัน ธนาคารมีหลายรายการ → รวมรายการธนาคารที่ยังไม่จับคู่ของวันเดียวกัน (เงินเข้าหรือเงินออก) เทียบกับยอดในบัญชี (เสนอให้ติ๊กยืนยัน · เจ้าของ 15/12/2569)'),
], uniq=[('company_id','bank_account_id')]))

add(T('fin_bank_statement_import', 'แฟ้ม Bank statement ที่นำเข้า (ชื่อแฟ้ม ช่วงวันที่ จำนวนแถว ยอดยกมา/คงเหลือ ผู้นำเข้า)', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('file_name', 'str200', nn=True, th='ชื่อแฟ้ม'),
  C('source', 'code10', nn=True, d="'EXCEL'", th='ที่มา: EXCEL (Excel/CSV) · PDF · AI (ระยะถัดไป)'),
  C('period_from', 'date', nn=True, th='ช่วงวันที่ของใบแจ้งยอด: ตั้งแต่'),
  C('period_to', 'date', nn=True, th='ช่วงวันที่ของใบแจ้งยอด: ถึง'),
  C('row_count', 'int', nn=True, d='0', th='จำนวนรายการในแฟ้ม'),
  C('imported_count', 'int', nn=True, d='0', th='จำนวนรายการที่นำเข้า'),
  C('duplicate_count', 'int', nn=True, d='0', th='จำนวนรายการซ้ำที่ข้าม (นำเข้าแล้วก่อนหน้า)'),
  C('balance_errors', 'int', nn=True, d='0', th='จำนวนแถวที่ยอดคงเหลือไม่ต่อเนื่อง (ยอดก่อนหน้า + ฝาก − ถอน ≠ คงเหลือ)'),
  C('opening_balance', 'money', th='ยอดยกมาตามแฟ้ม'),
  C('closing_balance', 'money', th='ยอดคงเหลือสุดท้ายตามแฟ้ม'),
  C('mapping', 'json', th='การจับคู่คอลัมน์ที่ใช้ตอนนำเข้า'),
  C('remark', 'str200', th='หมายเหตุ'),
], idx=[('company_id','bank_account_id','period_to')]))

add(T('fin_bank_statement_line', 'บรรทัดมาตรฐานของ Bank statement (ทุกแหล่งแปลงเป็นแบบนี้) — คำอธิบายเก็บตามธนาคารทุกตัวอักษร', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('import_id', 'fin_bank_statement_import', 'แฟ้มที่นำเข้า', nn=True),
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('line_no', 'int', nn=True, th='ลำดับในแฟ้ม (เรียงตามเวลา)'),
  C('file_row', 'int', th='แถวในแฟ้มต้นฉบับ'),
  C('txn_date', 'date', nn=True, th='วันที่รายการ'),
  C('txn_time', 'code10', th='เวลา (ถ้ามี) hh:mm[:ss]'),
  C('description', 'text', nn=True, d="''", th='รายการ/รายละเอียดตามธนาคาร (เก็บตามต้นฉบับ)'),
  C('txn_type', 'code20', nn=True, d="'OTHER'", th='ประเภทมาตรฐาน (BANK_TXN_TYPES): CASH_DEP CASH_WD TRF_SAME TRF_OTHER PROMPTPAY QR FX_IN CHQ_IN CHQ_OUT FEE INTEREST WHT_INT AUTO_DEBIT OWN_TRF OTHER'),
  C('type_source', 'char1', nn=True, d="'D'", th='ที่มาของประเภท: R = กฎของบริษัท · K = คำทั่วไป · O = เลขบัญชีของบริษัท · M = ผู้ใช้เลือก · D = ไม่รู้ (อื่น ๆ)', chk="type_source IN ('R','K','O','M','D')"),
  lk('rule_id', 'fin_bank_rule', 'กฎที่จัดประเภท'),
  C('group_daily', 'bool', nn=True, d='false', th='รวมยอดรายวันก่อนจับคู่ (QR/KShop/แม่มณี/wallet หรือกฎที่ติ๊ก)'),
  C('counterparty', 'str200', th='ผู้โอน/ผู้รับ (ถ้าแฟ้มมี)'),
  C('reference', 'str60', th='เลขที่อ้างอิง/เลขที่เช็ค'),
  C('withdrawal', 'money', nn=True, d='0', th='ถอน/เงินออก'),
  C('deposit', 'money', nn=True, d='0', th='ฝาก/เงินเข้า'),
  C('balance', 'money', th='ยอดคงเหลือตามธนาคาร'),
  C('line_hash', 'code64', nn=True, th='SHA-256 ของ วันที่|เวลา|รายการ|ถอน|ฝาก|คงเหลือ#ลำดับซ้ำในแฟ้ม — กันนำเข้าซ้ำ'),
], uniq=[('company_id','bank_account_id','line_hash')], idx=[('company_id','bank_account_id','txn_date')]))

add(T('fin_bank_rule', 'กฎจัดประเภทรายการธนาคารของบริษัท (ข้อความ ช่วงยอด เงินเข้า/ออก → ประเภท บัญชีที่เสนอ รวมยอดรายวัน)', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('bank_account_id', 'md_bank_account', 'ใช้กับบัญชีเงินฝากนี้ (ว่าง = ทุกบัญชี)'),
  C('seq', 'int', nn=True, d='100', th='ลำดับตรวจ (น้อยก่อน · ตัวแรกที่ตรงชนะ)'),
  C('contains', 'str200', th='คำอธิบายมีข้อความ (คั่นหลายคำด้วย | = คำใดก็ได้ · ไม่สนช่องว่าง/ตัวพิมพ์)'),
  C('direction', 'char1', th='D = เงินเข้า · W = เงินออก · ว่าง = ทั้งสองทาง', chk="direction IN ('D','W')"),
  C('amount_min', 'money', th='ยอดตั้งแต่'),
  C('amount_max', 'money', th='ยอดไม่เกิน'),
  C('txn_type', 'code20', nn=True, th='ประเภทมาตรฐาน'),
  lk('gl_account_id', 'gl_account', 'บัญชีที่เสนอในใบสำคัญ (ค่าธรรมเนียม ดอกเบี้ย ฯลฯ)'),
  C('group_daily', 'bool', nn=True, d='false', th='รวมยอดรายวันก่อนจับคู่'),
  C('status', 'char1', nn=True, d="'A'", th='A = ใช้ · I = เลิกใช้', chk=ST_ACTIVE),
  C('remark', 'str200', th='หมายเหตุ'),
], idx=[('company_id','seq')]))

add(T('fin_bank_match', 'การจับคู่ รายการธนาคาร ↔ บรรทัดบัญชีเงินฝาก (ยกเลิก = ลบแบบ soft · วันกระทบยอดของบรรทัดบัญชีกลับเป็นว่าง)', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('bank_account_id', 'md_bank_account', 'บัญชีเงินฝาก', nn=True),
  C('kind', 'code10', nn=True, th='exact = ยอดตรง 1:1 · cheque = เลขที่เช็ค · group = หลายรายการธนาคาร:1 · split = 1:หลายใบสำคัญ · manual = จับคู่เอง'),
  C('confidence', 'code10', th='high / medium / low (จับคู่เอง = ว่าง)'),
  C('auto', 'bool', nn=True, d='false', th='ระบบยืนยันให้อัตโนมัติ (คู่ 1:1 ไม่มีตัวเลือกอื่น/เลขที่เช็คตรง)'),
  C('cleared_date', 'date', nn=True, th='วันที่กระทบยอด = วันที่รายการธนาคารล่าสุดในคู่ (ตั้งเป็น gl_journal_line.bank_cleared_date)'),
  C('stmt_amount', 'money', nn=True, th='ยอดรวมฝั่งธนาคาร (+ เข้า − ออก)'),
  C('book_amount', 'money', nn=True, th='ยอดรวมฝั่งบัญชี (เดบิต − เครดิต)'),
  C('difference', 'money', nn=True, d='0', th='ผลต่าง (ธนาคาร − บัญชี) — ไม่เป็น 0 ได้เฉพาะจับคู่เองพร้อมเหตุผล'),
  C('reason', 'str200', th='เหตุผลเมื่อยอดสองฝั่งไม่เท่ากัน'),
], idx=[('company_id','bank_account_id','cleared_date')]))

add(T('fin_bank_match_line', 'บรรทัดในการจับคู่ (หนึ่งแถว = รายการธนาคารหนึ่งรายการ หรือบรรทัดบัญชีหนึ่งบรรทัด)', 'fin', sync='server', express='(ใหม่)', cols=[
  lk('match_id', 'fin_bank_match', 'การจับคู่', nn=True),
  lk('statement_line_id', 'fin_bank_statement_line', 'รายการธนาคาร'),
  lk('gl_line_id', 'gl_journal_line', 'บรรทัดบัญชีเงินฝากในใบสำคัญ'),
], uniq=[('company_id','statement_line_id'), ('company_id','gl_line_id')], idx=[('match_id',)]))

add(T('gl_budget', 'งบประมาณรายงวด', 'gl', express='GLBUD', cols=[
  lk('account_id', 'gl_account', 'บัญชี', 'GLBUD.ACCNUM', nn=True),
  lk('department_id', 'md_department', 'แผนก', 'GLBUD.DEPCOD'),
  lk('period_id', 'gl_period', 'งวด', nn=True),
  C('amount', 'money', nn=True, th='งบประมาณ', src='GLBUD.AMTn'),
], uniq=[('company_id','account_id','department_id','period_id')]))

add(T('gl_prior_year_balance', 'ยอดปีที่แล้วที่ป้อนเอง (คู่มือบทที่ 15 S-GL-16) — ใช้กับปีที่ไม่มีใบสำคัญในระบบ (เริ่มใช้กลางปี/ย้ายจากโปรแกรมอื่น) สำหรับงบเปรียบเทียบเท่านั้น ไม่ยกไปปีถัดไป', 'gl', express='GLBAL (BEGLY + DEBITn/CREDITn ของปีที่แล้ว)', cols=[
  lk('fiscal_year_id', 'gl_fiscal_year', 'ปีบัญชีที่ป้อนยอด', nn=True),
  lk('account_id', 'gl_account', 'บัญชี', 'GLBAL.ACCNUM', nn=True),
  lk('department_id', 'md_department', 'แผนก', 'GLBAL.DEPCOD'),
  C('period_no', 'smallint', nn=True, th='0 = ยอดยกมาต้นปี, 1–12 = งวด', chk='period_no BETWEEN 0 AND 12'),
  C('debit', 'money', nn=True, d='0', th='เดบิต', src='GLBAL.DEBITn / BEGLY'),
  C('credit', 'money', nn=True, d='0', th='เครดิต', src='GLBAL.CREDITn / BEGLY'),
]))

add(T('gl_fs_report', 'แบบงบการเงินที่ผู้ใช้สร้าง', 'gl', express='GLREP', cols=[
  C('code', 'code10', nn=True, th='รหัสงบ', src='GLREP.REPCOD'),
  C('name', 'str120', nn=True, th='ชื่องบ', src='GLREP.REPNAM'),
  C('header_lines', 'json', th='หัวรายงาน 4 บรรทัด', src='GLREP.HEAD_1–4'),
  C('columns', 'json', th='นิยามคอลัมน์ ≤18 (หัว สูตร BAL/PTD/BAL LY แผนก %)', src='GLREP.Cn_HD1/2, FLDn, DEPn, PCENTn, PRINTn'),
  C('line_set_code', 'code10', th='ชุดบรรทัด', src='GLREP.LINCOD'),
  C('number_format', 'str20', th='รูปแบบตัวเลข', src='GLREP.PICT_1'),
], uniq=[('company_id','code')]))
add(T('gl_fs_line', 'บรรทัดของงบการเงิน', 'gl', express='GLREPIT', cols=[
  C('line_set_code', 'code10', nn=True, th='ชุดบรรทัด', src='GLREPIT.REPCOD'),
  C('line_no', 'int', nn=True, th='เลขบรรทัด', src='GLREPIT.LINNUM'),
  C('data_type', 'code4', nn=True, th='A/C=บัญชี VAR=ตัวแปร ---=เส้น TXT=ข้อความ', src='GLREPIT.DATTYP'),
  C('source', 'str60', th='ช่วงบัญชี/ตัวแปร', src='GLREPIT.SRCDAT'),
  C('sign_filter', 'char1', th='+ เฉพาะยอดบวก − เฉพาะยอดลบ', src='GLREPIT.FILTER'),
  C('description_th', 'str120', th='คำอธิบาย', src='GLREPIT.DESCRP'),
  C('description_en', 'str120', th='คำอธิบายอังกฤษ', src='GLREPIT.DESCRP2'),
  C('print_condition', 'char1', th='Z=ไม่พิมพ์ถ้าศูนย์ N=ไม่พิมพ์', src='GLREPIT.PRNCON'),
  C('accumulate', 'json', th='สะสมเข้าตัวแปร A–E (+/−/0)', src='GLREPIT.VAR_A–VAR_E'),
  lk('department_id', 'md_department', 'แผนก', 'GLREPIT.DEPCOD'),
], uniq=[('company_id','line_set_code','line_no')]))

# =====================================================================
# TAX
# =====================================================================
add(T('tax_vat_entry', 'ทะเบียนภาษีซื้อ/ภาษีขาย (รายงานภาษี ภ.พ.30)', 'tax', express='ISVAT', cols=[
  C('vat_kind', 'char1', nn=True, th='P=ภาษีซื้อ S=ภาษีขาย R=ภ.พ.36 (ภาษีที่นำส่งแทนผู้ให้บริการต่างประเทศ — เครดิตเป็นภาษีซื้อเดือนถัดไป)', src='ISVAT.VATREC', chk="vat_kind IN ('P','S','R')"),
  lk('header_id', 'doc_header', 'เอกสารต้นทาง', 'ISVAT.DOCNUM'),
  lk('journal_id', 'gl_journal', 'ใบสำคัญต้นทาง (บันทึกผ่าน JV/เงินสดย่อย)'),
  lk('branch_id', 'sys_branch', 'สาขาที่ยื่น'),
  C('doc_no', 'code30', nn=True, th='เลขที่เอกสารภายใน', src='ISVAT.DOCNUM'),
  C('doc_date', 'date', nn=True, th='วันที่เอกสารภายใน', src='ISVAT.DOCDAT'),
  C('tax_invoice_no', 'code30', th='เลขที่ใบกำกับภาษี', src='ISVAT.REFNUM'),
  C('tax_invoice_date', 'date', nn=True, th='วันที่ใบกำกับภาษี', src='ISVAT.VATDAT'),
  lk('vat_period_id', 'gl_period', 'งวดภาษีที่ยื่น', 'ISVAT.VATPRD', nn=True),
  C('is_late', 'bool', nn=True, d='false', th='ยื่นเพิ่มเติม/ใบกำกับมาช้า', src='ISVAT.LATE'),
  lk('department_id', 'md_department', 'แผนก', 'ISVAT.DEPCOD'),
  C('description', 'str200', th='คำอธิบาย', src='ISVAT.DESCRP'),
  C('party_name', 'str200', th='ชื่อผู้ขาย/ผู้ซื้อ'),
  C('party_tax_id', 'code13', th='เลขผู้เสียภาษี'),
  C('party_tax_branch_no', 'code5', th='สาขา'),
  C('base_amount', 'money', nn=True, d='0', th='มูลค่าสินค้า/บริการ', src='ISVAT.AMT01'),
  C('vat_amount', 'money', nn=True, d='0', th='ภาษี', src='ISVAT.VAT01'),
  C('zero_rate_amount', 'money', nn=True, d='0', th='มูลค่าอัตรา 0% (ข้อมูลที่ย้ายจาก Express รวมยอดยกเว้น)', src='ISVAT.AMTRAT0'),
  C('exempt_amount', 'money', nn=True, d='0', th='มูลค่าที่ได้รับยกเว้น VAT (ภ.พ.30 ข้อ 3)'),
  C('nonclaim_base', 'money', nn=True, d='0', th='มูลค่าภาษีซื้อที่ขอคืนไม่ได้', src='ISVAT.AMT02'),
  C('nonclaim_vat', 'money', nn=True, d='0', th='ภาษีซื้อที่ขอคืนไม่ได้', src='ISVAT.VAT02'),
  C('is_manual', 'bool', nn=True, d='false', th='บันทึกเองในระบบภาษี', src='ISVAT.SELF_ADDED'),
  C('is_modified', 'bool', nn=True, d='false', th='ถูกแก้ไขในระบบภาษี', src='ISVAT.HAD_MODIFY'),
  C('doc_status', 'char1', nn=True, d="'N'", th='N=ปกติ C=ยกเลิก', src='ISVAT.DOCSTAT', chk="doc_status IN ('N','C')"),
  C('remark', 'str200', th='หมายเหตุ', src='ISVAT.REMARK'),
], idx=[('company_id','vat_kind','vat_period_id','tax_invoice_date')]))

add(T('tax_wht_entry', 'ทะเบียนภาษีหัก ณ ที่จ่าย / หนังสือรับรอง 50 ทวิ', 'tax', express='ISTAX', cols=[
  C('form_type', 'code4', nn=True, th='S03=ภ.ง.ด.3 S53=ภ.ง.ด.53 Z03/Z53=ถูกหัก', src='ISTAX.TAXTYP'),
  lk('header_id', 'doc_header', 'เอกสารต้นทาง (PS OE AE …)', 'ISTAX.REFNUM'),
  lk('branch_id', 'sys_branch', 'สาขาที่ยื่น'),
  C('certificate_no', 'code30', th='เลขที่หนังสือรับรอง', src='ISTAX.TAXNUM'),
  C('certificate_date', 'date', nn=True, th='วันที่หัก/ออกหนังสือ', src='ISTAX.TAXDAT'),
  lk('tax_period_id', 'gl_period', 'เดือนภาษีที่ยื่น', 'ISTAX.TAXPRD', nn=True),
  C('is_late', 'bool', nn=True, d='false', th='ยื่นเพิ่มเติม', src='ISTAX.LATE'),
  lk('supplier_id', 'md_supplier', 'ผู้ถูกหัก', 'ISTAX.PEOPLE'),
  lk('customer_id', 'md_customer', 'ผู้หัก (กรณีถูกหัก)', 'ISTAX.PEOPLE'),
  C('payee_name', 'str200', nn=True, th='ชื่อ (snapshot)', src='ISTAX.NAME'),
  C('payee_address', 'text', th='ที่อยู่ (snapshot)', src='ISTAX.ADDR'),
  C('payee_tax_id', 'code13', th='เลขผู้เสียภาษี', src='ISTAX.TAXID'),
  C('payee_tax_branch_no', 'code5', th='สาขา'),
  C('income_type', 'str60', th='ประเภทเงินได้', src='ISTAX.TAXDES'),
  C('paid_amount', 'money', nn=True, th='จำนวนเงินที่จ่าย', src='ISTAX.AMOUNT'),
  C('rate', 'rate', nn=True, th='อัตรา %', src='ISTAX.TAXRAT'),
  C('tax_amount', 'money', nn=True, th='ภาษีที่หัก', src='ISTAX.TAXAMT'),
  C('condition', 'char1', th='1=หัก ณ ที่จ่าย 2=ออกให้ตลอดไป 3=ออกให้ครั้งเดียว', src='ISTAX.TAXCOND'),
  C('social_security_amount', 'money', th='เงินสมทบประกันสังคม', src='ISTAX.SOCIALAMT'),
  C('provident_fund_amount', 'money', th='เงินสะสมกองทุนสำรองเลี้ยงชีพ', src='ISTAX.POVDNT'),
  lk('department_id', 'md_department', 'แผนก', 'ISTAX.DEPCOD'),
  C('print_count', 'smallint', nn=True, d='0', th='จำนวนครั้งที่พิมพ์', src='ISTAX.PRNCNT'),
  C('doc_status', 'char1', nn=True, d="'N'", th='N=ปกติ C=ยกเลิก', chk="doc_status IN ('N','C')"),
  lk('journal_id', 'gl_journal', 'ใบสำคัญที่ป้อนรายการนี้ (สมุดรายวัน แท็บภาษีหัก ณ ที่จ่าย)'),
], idx=[('company_id','form_type','tax_period_id')]))

add(T('tax_filing', 'ติดตามการยื่นภาษี (เจ้าของ 10/12/2569) — ยอดที่ยื่นกรมสรรพากรจริงของแต่ละเดือน/สาขา ภ.พ.30 ภ.พ.36 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53 · ไม่ลงบัญชี (ผู้ใช้บันทึกเอกสารจ่ายชำระเอง) · ใช้เทียบกับแฟ้มภาษีและบัญชีแยกประเภท', 'tax', sync='server', express='(ใหม่)', cols=[
  C('form', 'code10', nn=True, th='PP30 PP36 PND1 PND3 PND53', chk="form IN ('PP30','PP36','PND1','PND3','PND53')"),
  C('period', 'date', nn=True, th='เดือนภาษี (วันที่ 1)'),
  C('filing_no', 'smallint', nn=True, d='0', th='0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่', chk='filing_no BETWEEN 0 AND 9'),
  lk('branch_id', 'sys_branch', 'สาขาที่ยื่น (ว่าง = ยื่นรวมทุกสาขา)'),
  C('filed_date', 'date', nn=True, th='วันที่ยื่น'),
  C('channel', 'char1', nn=True, d="'I'", th='I=ยื่นทางอินเทอร์เน็ต O=ยื่นที่สำนักงาน', chk="channel IN ('I','O')"),
  C('base_amount', 'money', nn=True, d='0', th='ภ.พ.30 ยอดขาย (ข้อ 1) · ภ.พ.36 ค่าบริการ · ภ.ง.ด. เงินได้ที่จ่าย'),
  C('output_vat', 'money', nn=True, d='0', th='ภ.พ.30 ภาษีขาย (ข้อ 5)'),
  C('input_vat', 'money', nn=True, d='0', th='ภ.พ.30 ภาษีซื้อ (ข้อ 7)'),
  C('carry_amount', 'money', nn=True, d='0', th='ภ.พ.30 ภาษีชำระเกินยกมา (ข้อ 10)'),
  C('tax_amount', 'money', nn=True, d='0', th='ภาษีที่ต้องชำระ (ภ.พ.30 ติดลบ = ชำระเกิน)'),
  C('headcount', 'int', nn=True, d='0', th='จำนวนราย (ภ.ง.ด.)'),
  C('surcharge', 'money', nn=True, d='0', th='เงินเพิ่ม'),
  C('penalty', 'money', nn=True, d='0', th='เบี้ยปรับ'),
  C('paid_date', 'date', th='วันที่ชำระ'),
  C('filing_ref', 'str60', th='เลขอ้างอิงการยื่นแบบ'),
  C('receipt_no', 'str60', th='เลขที่ใบเสร็จรับเงินของกรมสรรพากร'),
  C('payment_ref', 'str60', th='เลขที่เอกสารจ่ายชำระในบัญชี (ผู้ใช้บันทึกเอง)'),
  C('system_tax', 'money', th='ภาษีตามแฟ้มภาษีของระบบ ณ วันที่บันทึก (หาสาเหตุเมื่อแฟ้มถูกแก้หลังยื่น)'),
  C('status', 'char1', nn=True, d="'A'", th='A=ยื่นแล้ว C=ยกเลิก', chk="status IN ('A','C')"),
  C('note', 'str200', th='หมายเหตุ'),
  C('cancel_reason', 'str200', th='เหตุผลที่ยกเลิก'),
], idx=[('company_id','form','period')]))

add(T('md_std_text', 'คำอธิบายมาตรฐาน (เจ้าของ 10/12/2569 "ควรจะมีให้คีย์เป็นข้อความคำอธิบายของแต่ละหน้าจอไว้ เพื่อเรียกใช้ก็พอ ถ้าไม่ได้กำหนดไว้ก็ไม่ต้องเก็บข้อมูล") — ผู้ใช้กำหนดเองต่อหน้าจอ แล้วเลือกใช้ในช่องคำอธิบาย · ไม่เก็บประวัติคำที่คีย์', 'md', sync='server', express='(คำอธิบายมาตรฐาน)', cols=[
  C('screen', 'code30', nn=True, th='หน้าจอที่ใช้ เช่น GL.JNL.01 = สมุดรายวันเล่ม 01'),
  C('text', 'str200', nn=True, th='ข้อความคำอธิบาย'),
], uniq=[('company_id','screen','text')]))

# =====================================================================
# FIXED ASSETS
# =====================================================================
add(T('md_asset_account_group', 'กลุ่มบัญชีทรัพย์สิน', 'fa', express="ISACC (ACCTYP='F')", cols=[
  C('code', 'code10', nn=True, th='รหัสกลุ่ม', src='ISACC.ACCCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อกลุ่ม', src='ISACC.ACCDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='ISACC.ACCDES2'),
  lk('asset_account_id', 'gl_account', 'บัญชีทรัพย์สิน', 'ISACC.ACCNUM01'),
  lk('depr_expense_account_id', 'gl_account', 'บัญชีค่าเสื่อมราคา', 'ISACC.ACCNUM02'),
  lk('accum_depr_account_id', 'gl_account', 'บัญชีค่าเสื่อมราคาสะสม', 'ISACC.ACCNUM03'),
], uniq=[('company_id','code')]))

add(T('fa_asset', 'ทะเบียนทรัพย์สินถาวร', 'fa', express='FAMAS', cols=[
  C('code', 'code30', nn=True, th='รหัสทรัพย์สิน', src='FAMAS.FASCOD'),
  C('name_th', 'str120', nn=True, th='ชื่อทรัพย์สิน', src='FAMAS.FASDES'),
  C('name_en', 'str120', th='ชื่อภาษาอังกฤษ', src='FAMAS.FASDES2'),
  C('category_code', 'code10', th='หมวดทรัพย์สิน lookup 52', src='FAMAS.FASGRP'),
  lk('account_group_id', 'md_asset_account_group', 'กลุ่มบัญชีทรัพย์สิน', 'FAMAS.ACCCOD', nn=True),
  C('is_depreciable', 'bool', nn=True, d='true', th='คิดค่าเสื่อม', src='FAMAS.FASTYP'),
  C('serial_no', 'code40', th='หมายเลขเครื่อง/ทะเบียน', src='FAMAS.SERIAL'),
  lk('department_id', 'md_department', 'แผนก', 'FAMAS.DEPCOD'),
  lk('branch_id', 'sys_branch', 'สาขาที่ตั้งทรัพย์สิน'),
  C('purchase_date', 'date', nn=True, th='วันที่ซื้อ', src='FAMAS.PURDAT'),
  C('cost', 'money', nn=True, th='ราคาทุน', src='FAMAS.COSVAL'),
  C('salvage_value', 'money', nn=True, d='1', th='ราคาซาก', src='FAMAS.SALVAG'),
  C('method', 'char1', nn=True, d="'1'", th='0=ไม่คิด 1=เส้นตรง 2=ยอดลดลง', src='FAMAS.METHOD', chk="method IN ('0','1','2')"),
  C('start_date', 'date', nn=True, th='วันเริ่มคิดค่าเสื่อม', src='FAMAS.STRDAT'),
  C('useful_life_years', 'smallint', th='อายุการใช้งาน (ปี)', src='FAMAS.LIFE'),
  C('rate', 'rate', th='อัตราค่าเสื่อม %', src='FAMAS.RATE'),
  C('end_date', 'date', th='วันที่คิดค่าเสื่อมครบ', src='FAMAS.ENDDAT'),
  C('depr_monthly', 'bool', nn=True, d='true', th='คิดรายเดือน (N=รายปี)', src='FAMAS.DPRMONLY'),
  C('accum_depr_bf', 'money', nn=True, d='0', th='ค่าเสื่อมสะสมยกมา', src='FAMAS.ACCMBF'),
  C('accum_bf_date', 'date', th='ค่าเสื่อมสะสมยกมา ณ วันที่ (ยอดยกมาครอบคลุมถึงก่อนวันนี้ · ว่าง = ยอดยกมาเป็นศูนย์ เริ่มคิดตั้งแต่วันเริ่มใช้)', src='ISPRD.BEG1'),
  C('manual_depr', 'money', nn=True, d='0', th='ค่าเสื่อมที่คำนวณเอง (ตั้งแต่ต้นปีถึงวันที่คำนวณเอง)', src='FAMAS.DPRAMT'),
  C('manual_depr_to', 'date', th='คำนวณเองถึงวันที่ — โปรแกรมคิดต่อจากวันถัดไป', src='FAMAS.LASCAL'),
  C('sold_date', 'date', th='วันที่ขาย/ตัดจำหน่าย', src='FAMAS.SALDAT'),
  C('sold_amount', 'money', th='ราคาขาย', src='FAMAS.SALAMT'),
  lk('sold_header_id', 'doc_header', 'เอกสารขายทรัพย์สิน'),
  lk('source_journal_id', 'gl_journal', 'ใบสำคัญที่ซื้อทรัพย์สิน — บันทึกจากหน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (เจ้าของ 14/12/2569) ใช้หารายการที่ยังไม่ลงทะเบียน'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน S=ขาย/ตัดจำหน่าย I=เลิกใช้', src='FAMAS.STATUS', chk="status IN ('A','S','I')"),
], uniq=[('company_id','code')]))

add(T('fa_depreciation', 'ค่าเสื่อมราคารายงวดของทรัพย์สิน', 'fa', express='FAMAS.DEPR1–DEPR12NY', cols=[
  lk('asset_id', 'fa_asset', 'ทรัพย์สิน', nn=True),
  lk('period_id', 'gl_period', 'งวด', nn=True),
  C('amount', 'money', nn=True, th='ค่าเสื่อมราคางวดนี้', src='FAMAS.DEPRn'),
  lk('journal_id', 'gl_journal', 'ใบสำคัญที่ลงค่าเสื่อม'),
], uniq=[('asset_id','period_id')]))

# =====================================================================
# PAYROLL — ระบบเงินเดือน (ใหม่ ไม่มีใน Express · แบบเดียวกับระบบเงินเดือนของ WTS-ERP)
# =====================================================================
ST_PAY_RUN = "status IN ('D','N','P','C')"
add(T('pay_item', 'รายการเงินได้/เงินหักของเงินเดือน — รายการของโปรแกรม (system_code) แก้รหัส/ลบ/เลิกใช้ไม่ได้', 'pay', express='(ใหม่)', cols=[
  C('code', 'code20', nn=True, th='รหัสรายการ เช่น IN001 ES001'),
  C('name_th', 'str120', nn=True, th='ชื่อไทย'),
  C('name_en', 'str120', th='ชื่ออังกฤษ'),
  C('kind', 'char1', nn=True, th='E=เงินได้ D=เงินหัก', chk="kind IN ('E','D')"),
  C('tax_bucket', 'char1', nn=True, d="'N'", th='R=เงินได้ประจำ S=เงินได้ไม่ประจำ N=ไม่คิดภาษี', chk="tax_bucket IN ('R','S','N')"),
  C('sso_base', 'bool', nn=True, d='false', th='นับเป็นค่าจ้างคิดเงินสมทบประกันสังคม'),
  C('pvd_base', 'bool', nn=True, d='false', th='นับเป็นค่าจ้างคิดกองทุนสำรองเลี้ยงชีพ'),
  C('calc', 'code10', nn=True, d="'AMOUNT'", th='AMOUNT WAGE HOURS DAYS MINUTES SYSTEM', chk="calc IN ('AMOUNT','WAGE','HOURS','DAYS','MINUTES','SYSTEM')"),
  C('multiplier', 'rate', th='ตัวคูณ (OT) พนักงานรายเดือน'),
  C('multiplier_daily', 'rate', th='ตัวคูณ (OT) พนักงานรายวัน/ชั่วโมง'),
  C('sign', 'smallint', nn=True, d='1', th='1 หรือ -1 (หักขาดงาน/มาสาย ลดค่าจ้าง)', chk='sign IN (1,-1)'),
  C('gl_role', 'code30', nn=True, th='บทบาทบัญชี (การเชื่อมต่อบัญชี) เมื่อไม่ได้กำหนดบัญชีเอง'),
  lk('account_id', 'gl_account', 'บัญชีที่ลง (ว่าง = ตามบทบาท)'),
  C('system_code', 'code20', th='WAGE OT HOLIDAY HOLIDAY_OT ABSENCE LATE TAX SSO PVD — รายการของโปรแกรม'),
  C('sort_order', 'int', nn=True, d='0', th='ลำดับแสดง'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=เลิกใช้', chk=ST_ACTIVE),
], uniq=[('company_id','code')]))

add(T('pay_employee', 'ทะเบียนพนักงาน (ระบบเงินเดือน)', 'pay', express='(ใหม่)', cols=[
  C('code', 'code20', nn=True, th='รหัสพนักงาน'),
  C('title', 'str30', th='คำนำหน้า'),
  C('first_name', 'str100', nn=True, th='ชื่อ'),
  C('last_name', 'str100', th='นามสกุล'),
  C('first_name_en', 'str100', th='ชื่ออังกฤษ'),
  C('last_name_en', 'str100', th='นามสกุลอังกฤษ'),
  C('nickname', 'str60', th='ชื่อเล่น'),
  C('tax_id', 'code20', th='เลขประจำตัวประชาชน 13 หลัก (= เลขผู้เสียภาษี/เลขประกันสังคม) หรือเลขหนังสือเดินทาง'),
  C('gender', 'char1', th='M=ชาย F=หญิง', chk="gender IN ('M','F')"),
  C('birth_date', 'date', th='วันเกิด'),
  C('nationality', 'str60', th='สัญชาติ'),
  C('reg_house_no', 'str30', th='ที่อยู่ตามทะเบียนบ้าน: เลขที่'),
  C('reg_moo', 'str10', th='หมู่ที่'),
  C('reg_village', 'str100', th='หมู่บ้าน'),
  C('reg_building', 'str100', th='อาคาร'),
  C('reg_soi', 'str100', th='ซอย'),
  C('reg_road', 'str100', th='ถนน'),
  C('reg_subdistrict', 'str100', th='ตำบล/แขวง'),
  C('reg_district', 'str100', th='อำเภอ/เขต'),
  C('reg_province', 'str100', th='จังหวัด'),
  C('reg_postcode', 'code5', th='รหัสไปรษณีย์'),
  C('reg_geo_code', 'code6', th='ตำบล/แขวง ตามทะเบียนบ้าน รหัส 6 หลักกรมการปกครอง (เลือกจากรายการ/รหัสไปรษณีย์ — ชื่อตำบล อำเภอ จังหวัดเติมให้)'),
  C('current_address', 'text', th='ที่อยู่ปัจจุบัน (ว่าง = ตามทะเบียนบ้าน)'),
  C('phone', 'str60', th='โทรศัพท์'),
  C('email', 'str120', th='อีเมล'),
  lk('department_id', 'md_department', 'แผนก (ลงบัญชีค่าใช้จ่ายตามแผนก)'),
  lk('branch_id', 'sys_branch', 'สาขาที่สังกัด (ว่าง = สำนักงานใหญ่)'),
  C('position', 'str100', th='ตำแหน่ง'),
  C('employee_type', 'str60', th='ประเภทพนักงาน เช่น ประจำ รายวัน ทดลองงาน'),
  C('hire_date', 'date', nn=True, th='วันเริ่มงาน'),
  C('end_date', 'date', th='วันที่ออก (วันทำงานวันสุดท้าย)'),
  C('end_reason', 'str120', th='สาเหตุที่ออก'),
  C('wage_type', 'char1', nn=True, d="'M'", th='M=รายเดือน D=รายวัน H=รายชั่วโมง (ตามประวัติค่าจ้างล่าสุด)', chk="wage_type IN ('M','D','H')"),
  C('pay_method', 'char1', nn=True, d="'B'", th='B=โอนเข้าบัญชี C=เงินสด', chk="pay_method IN ('B','C')"),
  lk('bank_id', 'md_bank', 'ธนาคารที่รับเงินเดือน'),
  C('bank_account_no', 'code20', th='เลขที่บัญชีธนาคาร'),
  C('bank_account_name', 'str120', th='ชื่อบัญชี'),
  C('tax_bearer', 'char1', nn=True, d="'W'", th='W=หัก ณ ที่จ่าย O=บริษัทออกให้ครั้งเดียว F=ออกให้ตลอดไป N=ไม่หักภาษี', chk="tax_bearer IN ('W','O','F','N')"),
  C('sso_insured', 'bool', nn=True, d='true', th='เป็นผู้ประกันตน ม.33'),
  C('sso_hospital', 'str120', th='สถานพยาบาลประกันสังคม'),
  C('pvd_member', 'bool', nn=True, d='false', th='เป็นสมาชิกกองทุนสำรองเลี้ยงชีพ'),
  C('pvd_join_date', 'date', th='วันที่เข้ากองทุน'),
  C('pvd_employee_rate', 'rate', nn=True, d='0', th='อัตราเงินสะสม (ลูกจ้าง) %'),
  C('pvd_employer_rate', 'rate', nn=True, d='0', th='อัตราเงินสมทบ (นายจ้าง) %'),
  C('note', 'text', th='หมายเหตุ'),
  C('status', 'char1', nn=True, d="'A'", th='A=ใช้งาน I=เลิกใช้', chk=ST_ACTIVE),
], uniq=[('company_id','code')], idx=[('company_id','tax_id')]))

add(T('pay_salary', 'ประวัติค่าจ้างของพนักงาน (อัตราที่มีผลตั้งแต่วันที่)', 'pay', express='(ใหม่)', cols=[
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  C('effective_from', 'date', nn=True, th='มีผลตั้งแต่'),
  C('wage_type', 'char1', nn=True, th='M=รายเดือน D=รายวัน H=รายชั่วโมง', chk="wage_type IN ('M','D','H')"),
  C('rate', 'money', nn=True, th='อัตราค่าจ้าง (บาทต่อเดือน/วัน/ชั่วโมง)'),
  C('reason', 'str200', th='เหตุผล เช่น เริ่มงาน ปรับประจำปี'),
], uniq=[('employee_id','effective_from')]))

add(T('pay_allowance', 'ค่าลดหย่อนภาษีของพนักงานรายปี', 'pay', express='(ใหม่)', cols=[
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  C('tax_year', 'smallint', nn=True, th='ปีภาษี (ค.ศ.)'),
  C('allowance_values', 'json', nn=True, d="'{}'::jsonb", th='รหัสค่าลดหย่อน → ติ๊ก/จำนวนคน/จำนวนเงิน (รหัสตาม PayrollTaxRules.allowances)'),
], uniq=[('employee_id','tax_year')]))

add(T('pay_recurring', 'รายการประจำของพนักงาน (เงินได้/เงินหักทุกงวด)', 'pay', express='(ใหม่)', cols=[
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  lk('item_id', 'pay_item', 'รายการ (เฉพาะแบบจำนวนเงิน)', nn=True),
  C('amount', 'money', nn=True, th='จำนวนเงินต่องวด'),
  C('from_month', 'date', nn=True, th='ตั้งแต่เดือน (วันที่ 1)'),
  C('to_month', 'date', th='ถึงเดือน (ว่าง = ไม่มีกำหนด)'),
  C('note', 'str200', th='หมายเหตุ'),
]))

add(T('pay_ytd_opening', 'ยอดสะสมยกมาต้นปีของพนักงาน (เริ่มใช้โปรแกรมกลางปี)', 'pay', express='(ใหม่)', cols=[
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  C('tax_year', 'smallint', nn=True, th='ปีภาษี (ค.ศ.)'),
  C('through_month', 'smallint', nn=True, th='ยอดถึงสิ้นเดือนที่ (1–12)', chk='through_month BETWEEN 1 AND 12'),
  C('regular', 'money', nn=True, d='0', th='เงินได้ประจำที่จ่ายแล้ว'),
  C('special', 'money', nn=True, d='0', th='เงินได้ไม่ประจำที่จ่ายแล้ว'),
  C('tax', 'money', nn=True, d='0', th='ภาษีที่หักแล้วทั้งหมด'),
  C('special_tax', 'money', nn=True, d='0', th='ภาษีของเงินได้ไม่ประจำ (ส่วนหนึ่งของภาษีที่หักแล้ว)'),
  C('sso', 'money', nn=True, d='0', th='เงินสมทบประกันสังคม (ลูกจ้าง)'),
  C('pvd', 'money', nn=True, d='0', th='เงินสะสมกองทุนสำรองเลี้ยงชีพ (ลูกจ้าง)'),
  C('note', 'str200', th='หมายเหตุ'),
], uniq=[('employee_id','tax_year')]))

add(T('pay_law', 'อัตราภาษีเงินได้/ประกันสังคมที่บริษัทกำหนดแทนค่าตามกฎหมายในโปรแกรม', 'pay', express='(ใหม่)', cols=[
  C('kind', 'code10', nn=True, th='TAX=ภาษีรายปี SSO=อัตราประกันสังคม', chk="kind IN ('TAX','SSO')"),
  C('effective_from', 'date', nn=True, th='TAX = 1 ม.ค. ของปีภาษี · SSO = วันที่มีผล'),
  C('rules', 'json', nn=True, th='กฎ (PayrollTaxRules หรือ SsoRate)'),
  C('note', 'str200', th='หมายเหตุ เช่น ประกาศที่อ้างอิง'),
], uniq=[('company_id','kind','effective_from')]))

add(T('pay_run', 'รอบเงินเดือน — บันทึก = ออกเลขที่และลงบัญชีตั้งค้างจ่ายทันที · จ่าย = ใบสำคัญจ่าย', 'pay', express='(ใหม่)', cols=[
  C('doc_no', 'code30', th='เลขที่ (PYปปดดนนนน — ออกตอนบันทึกครั้งแรก)'),
  C('run_type', 'char1', nn=True, d="'R'", th='R=รอบปกติ B=รอบเพิ่มเติม/โบนัส', chk="run_type IN ('R','B')"),
  lk('branch_id', 'sys_branch', 'สาขา (ว่าง = สำนักงานใหญ่) — พนักงานของสาขานี้'),
  C('period_from', 'date', nn=True, th='งวดตั้งแต่'),
  C('period_to', 'date', nn=True, th='งวดถึง'),
  C('pay_date', 'date', nn=True, th='วันที่จ่าย (= เดือนภาษี ภ.ง.ด.1 / ประกันสังคม)'),
  C('tax_month', 'date', nn=True, th='เดือนภาษี (วันที่ 1 ของเดือนที่จ่าย)'),
  C('status', 'char1', nn=True, d="'D'", th='D=ร่าง N=บันทึกแล้ว (ลงบัญชี) P=จ่ายแล้ว C=ยกเลิก', chk=ST_PAY_RUN),
  lk('journal_id', 'gl_journal', 'ใบสำคัญตั้งค้างจ่าย'),
  lk('pay_journal_id', 'gl_journal', 'ใบสำคัญจ่ายเงินเดือน'),
  lk('pay_account_id', 'gl_account', 'บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก)'),
  C('paid_date', 'date', th='วันที่จ่ายจริง'),
  C('headcount', 'int', nn=True, d='0', th='จำนวนพนักงาน'),
  C('total_gross', 'money', nn=True, d='0', th='รวมเงินได้'),
  C('total_tax', 'money', nn=True, d='0', th='รวมภาษี (รวมที่บริษัทออกให้)'),
  C('total_sso_ee', 'money', nn=True, d='0', th='ประกันสังคมลูกจ้าง'),
  C('total_sso_er', 'money', nn=True, d='0', th='ประกันสังคมนายจ้าง'),
  C('total_pvd_ee', 'money', nn=True, d='0', th='กองทุนสำรองฯ ลูกจ้าง'),
  C('total_pvd_er', 'money', nn=True, d='0', th='กองทุนสำรองฯ นายจ้าง'),
  C('total_deductions', 'money', nn=True, d='0', th='รวมเงินหักอื่น'),
  C('total_net', 'money', nn=True, d='0', th='รวมจ่ายสุทธิ'),
  C('calculated_at', 'ts', th='เวลาคำนวณล่าสุด'),
  C('note', 'str200', th='หมายเหตุ'),
  C('cancel_reason', 'str200', th='เหตุผลที่ยกเลิก'),
], idx=[('company_id','tax_month')]))

add(T('pay_run_employee', 'พนักงานในรอบเงินเดือน (ยอดที่คำนวณ)', 'pay', express='(ใหม่)', cols=[
  lk('run_id', 'pay_run', 'รอบเงินเดือน', nn=True),
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  lk('department_id', 'md_department', 'แผนก ณ วันคำนวณ'),
  C('wage_type', 'char1', nn=True, d="'M'", th='ประเภทค่าจ้าง ณ วันคำนวณ'),
  C('tax_bearer', 'char1', nn=True, d="'W'", th='ผู้รับภาระภาษี ณ วันคำนวณ'),
  C('work_days', 'qty', th='จำนวนวันทำงาน (รายวัน)'),
  C('work_hours', 'qty', th='จำนวนชั่วโมงทำงาน (รายชั่วโมง)'),
  C('salary_manual', 'money', th='เงินเดือนที่ป้อนเอง (ว่าง = ตามประวัติค่าจ้าง)'),
  C('salary_manual_reason', 'str200', th='เหตุผลที่ป้อนเงินเดือนเอง'),
  C('tax_manual', 'money', th='ภาษีที่ป้อนเอง (ว่าง = คำนวณ)'),
  C('regular', 'money', nn=True, d='0', th='เงินได้ประจำ'),
  C('special', 'money', nn=True, d='0', th='เงินได้ไม่ประจำ'),
  C('non_taxable', 'money', nn=True, d='0', th='เงินที่ไม่ต้องเสียภาษี'),
  C('gross', 'money', nn=True, d='0', th='รวมเงินได้'),
  C('sso_wage', 'money', nn=True, d='0', th='ค่าจ้างที่คิดประกันสังคม'),
  C('sso_ee', 'money', nn=True, d='0', th='ประกันสังคมลูกจ้าง'),
  C('sso_er', 'money', nn=True, d='0', th='ประกันสังคมนายจ้าง'),
  C('pvd_base', 'money', nn=True, d='0', th='ค่าจ้างที่คิดกองทุนสำรองฯ'),
  C('pvd_ee', 'money', nn=True, d='0', th='กองทุนสำรองฯ ลูกจ้าง'),
  C('pvd_er', 'money', nn=True, d='0', th='กองทุนสำรองฯ นายจ้าง'),
  C('tax', 'money', nn=True, d='0', th='ภาษีของรอบนี้ (รวมที่บริษัทออกให้)'),
  C('tax_special', 'money', nn=True, d='0', th='ภาษีส่วนของเงินได้ไม่ประจำ'),
  C('employer_paid_tax', 'money', nn=True, d='0', th='ภาษีที่บริษัทออกให้'),
  C('other_deductions', 'money', nn=True, d='0', th='เงินหักอื่น'),
  C('net_pay', 'money', nn=True, d='0', th='จ่ายสุทธิ'),
  C('tax_calc', 'json', th='ที่มาของภาษี (ภาษีคำนวณอย่างไร)'),
], uniq=[('run_id','employee_id')]))

add(T('pay_run_line', 'บรรทัดเงินได้/เงินหักของพนักงานในรอบเงินเดือน', 'pay', express='(ใหม่)', cols=[
  lk('run_id', 'pay_run', 'รอบเงินเดือน', nn=True),
  lk('run_employee_id', 'pay_run_employee', 'พนักงานในรอบ', nn=True),
  lk('item_id', 'pay_item', 'รายการ', nn=True),
  C('qty', 'qty', th='จำนวน (ชั่วโมง/วัน/นาที)'),
  C('rate', 'qty', th='อัตราต่อหน่วย'),
  C('multiplier', 'rate', th='ตัวคูณ'),
  C('amount', 'money', nn=True, th='จำนวนเงิน (บวกเสมอ — ทิศตามรายการ)'),
  C('source', 'code10', nn=True, th='WAGE RECUR MANUAL IMPORT SYSTEM COMMISSION (ค่าคอมฯ ค้างจ่ายที่ดึงเข้ารอบ — ลงบัญชีตัดค่าคอมฯ ค้างจ่าย HANDOFF 230)', chk="source IN ('WAGE','RECUR','MANUAL','IMPORT','SYSTEM','COMMISSION')"),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขายของค่าคอมฯ ที่จ่ายในบรรทัดนี้ (source COMMISSION)'),
  C('note', 'str200', th='ที่มา เช่น 16 วัน × 30000 ÷ 30'),
  C('sort_order', 'int', nn=True, d='0', th='ลำดับ'),
], idx=[('run_employee_id',)]))

add(T('pay_wht_cert', 'เลขที่หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) ประจำปีของพนักงาน — ออกครั้งเดียวเก็บถาวร (ยอดคำนวณสดจากรอบเงินเดือนที่บันทึกแล้ว)', 'pay', express='(ใหม่)', cols=[
  lk('employee_id', 'pay_employee', 'พนักงาน', nn=True),
  C('tax_year', 'smallint', nn=True, th='ปีภาษี (ค.ศ.)'),
  C('book_no', 'code20', nn=True, th='เล่มที่ (ปี พ.ศ. ที่ออก)'),
  C('run_no', 'int', nn=True, th='เลขที่ (ลำดับในเล่ม)'),
  C('issue_date', 'date', nn=True, th='วันที่ออก (31 ธ.ค. หรือวันที่ออกจากงาน)'),
  C('print_count', 'smallint', nn=True, d='0', th='จำนวนครั้งที่พิมพ์'),
  C('last_printed_at', 'ts', th='พิมพ์ล่าสุด'),
], uniq=[('employee_id','tax_year'), ('company_id','book_no','run_no')]))

add(T('pay_filing', 'การยื่นแบบ/นำส่งของระบบเงินเดือน (ภ.ง.ด.1 ภ.ง.ด.1ก ประกันสังคม กองทุนสำรองเลี้ยงชีพ) — นำส่งเงิน = ใบสำคัญจ่าย · ยื่น ภ.ง.ด.1/ประกันสังคมแล้วรอบเงินเดือนของเดือนนั้นแก้ไม่ได้', 'pay', express='(ใหม่)', cols=[
  C('form', 'code10', nn=True, th='PND1 PND1A SSO PVD', chk="form IN ('PND1','PND1A','SSO','PVD')"),
  C('period', 'date', nn=True, th='เดือนภาษี (วันที่ 1) · ภ.ง.ด.1ก = 1 ม.ค. ของปี'),
  C('filing_no', 'smallint', nn=True, d='0', th='0 = ยื่นปกติ · 1–9 = ยื่นเพิ่มเติมครั้งที่', chk='filing_no BETWEEN 0 AND 9'),
  lk('branch_id', 'sys_branch', 'สาขาที่ยื่น (ว่าง = รวมทุกสาขา)'),
  C('headcount', 'int', nn=True, d='0', th='จำนวนราย'),
  C('base_amount', 'money', nn=True, d='0', th='เงินได้/ค่าจ้างรวม'),
  C('amount', 'money', nn=True, d='0', th='ภาษี/เงินสมทบที่นำส่ง'),
  C('surcharge', 'money', nn=True, d='0', th='เงินเพิ่ม/ค่าปรับ'),
  C('filed_date', 'date', nn=True, th='วันที่ยื่น/นำส่ง'),
  C('receipt_no', 'str60', th='เลขที่ใบเสร็จ/เลขอ้างอิงการยื่น'),
  lk('pay_account_id', 'gl_account', 'บัญชีที่จ่ายเงิน (เงินสด/เงินฝาก)'),
  lk('surcharge_account_id', 'gl_account', 'บัญชีค่าใช้จ่ายเงินเพิ่ม/ค่าปรับ'),
  lk('journal_id', 'gl_journal', 'ใบสำคัญนำส่ง'),
  C('status', 'char1', nn=True, d="'A'", th='A=ยื่นแล้ว C=ยกเลิก', chk="status IN ('A','C')"),
  C('note', 'str200', th='หมายเหตุ'),
  C('cancel_reason', 'str200', th='เหตุผลที่ยกเลิก'),
], idx=[('company_id','form','period')]))

add(T('doc_commission_run', 'รอบค่าคอมมิชชั่น (HANDOFF 230) — บันทึก = ลงบัญชีตั้งค้างจ่ายทันที (Dr ค่าคอมมิชชั่น / Cr ค่าคอมมิชชั่นค้างจ่าย แยกบรรทัดตามพนักงานขาย) · ยกเลิก = ใบสำคัญถูกยกเลิก รายการขายกลับไปคิดได้ใหม่', 'doc', sync='server', express='(ใหม่)', cols=[
  C('doc_no', 'code30', nn=True, th='เลขที่ (CMปปดดนนนน)'),
  C('date_from', 'date', nn=True, th='งวดตั้งแต่'),
  C('date_to', 'date', nn=True, th='งวดถึง'),
  C('accrual_date', 'date', nn=True, th='วันที่ใบสำคัญตั้งค้างจ่าย'),
  C('status', 'char1', nn=True, d="'N'", th='N=บันทึกแล้ว (ลงบัญชี) C=ยกเลิก', chk="status IN ('N','C')"),
  lk('journal_id', 'gl_journal', 'ใบสำคัญตั้งค้างจ่าย'),
  lk('expense_account_id', 'gl_account', 'บัญชีค่าคอมมิชชั่น (เดบิต)'),
  lk('payable_account_id', 'gl_account', 'บัญชีค่าคอมมิชชั่นค้างจ่าย (เครดิต)'),
  C('salesperson_count', 'int', nn=True, d='0', th='จำนวนพนักงานขาย'),
  C('total_commission', 'money', nn=True, d='0', th='รวมค่าคอมฯ ตั้งค้างจ่าย'),
  C('note', 'str200', th='หมายเหตุ'),
  C('cancel_reason', 'str200', th='เหตุผลที่ยกเลิก'),
], idx=[('company_id','date_to')]))
add(T('doc_commission_run_person', 'ยอดค่าคอมมิชชั่นของพนักงานขายในรอบ', 'doc', sync='server', express='(ใหม่)', cols=[
  lk('run_id', 'doc_commission_run', 'รอบค่าคอมมิชชั่น', nn=True),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', nn=True),
  C('scheme', 'json', th='แบบค่าคอมฯ ณ วันคำนวณ (รหัส ชื่อ ฐาน ขั้นบันได)'),
  C('target_amount', 'money', th='เป้าการขายของงวด'),
  C('base_total', 'qty', nn=True, d='0', th='ฐานรวม (ยอดขาย/กำไรขั้นต้น/จำนวน)'),
  C('tier_rate', 'qty', th='อัตราของขั้นที่ถึง (ขั้นบันได)'),
  C('commission', 'money', nn=True, d='0', th='ค่าคอมฯ ของงวด (รวมรายการ)'),
  C('carry_in', 'money', nn=True, d='0', th='ยอดติดลบยกมาจากรอบก่อน (ลดหนี้มากกว่าค่าคอมฯ)'),
  C('accrued', 'money', nn=True, d='0', th='ตั้งค้างจ่าย (ค่าคอมฯ + ยอดยกมา ถ้าไม่ติดลบ)'),
  C('carry_out', 'money', nn=True, d='0', th='ยอดติดลบยกไปรอบหน้า'),
], uniq=[('run_id','salesperson_id')]))
add(T('doc_commission_line', 'รายการที่คิดค่าคอมมิชชั่นในรอบ — รายการขาย/รับชำระที่อยู่ในรอบที่ยังไม่ยกเลิกไม่ถูกคิดซ้ำ', 'doc', sync='server', express='(ใหม่)', cols=[
  lk('run_id', 'doc_commission_run', 'รอบค่าคอมมิชชั่น', nn=True),
  lk('run_person_id', 'doc_commission_run_person', 'พนักงานขายในรอบ', nn=True),
  lk('salesperson_id', 'md_salesperson', 'พนักงานขาย', nn=True),
  C('source_kind', 'char1', nn=True, th='I=บิล/ลดหนี้ ตามวันที่เอกสาร S=รับชำระ/ตัดหนี้ D=มัดจำที่หักในบิล', chk="source_kind IN ('I','S','D')"),
  lk('header_id', 'doc_header', 'เอกสารขาย (IV HS DR CN)', nn=True),
  lk('doc_line_id', 'doc_line', 'บรรทัดเอกสารขาย', nn=True),
  lk('settlement_id', 'doc_settlement', 'การตัดชำระ (เกณฑ์เก็บเงินได้)'),
  lk('payment_header_id', 'doc_header', 'ใบเสร็จ/เอกสารรับชำระ'),
  C('event_date', 'date', nn=True, th='วันที่ที่นับเข้างวด'),
  lk('customer_id', 'md_customer', 'ลูกค้า'),
  lk('item_id', 'md_item', 'สินค้า'),
  C('share', 'qty', nn=True, d='1', th='สัดส่วนของบรรทัดที่นับ (เกณฑ์เก็บเงินได้ = ยอดรับชำระ ÷ ยอดบิล)'),
  C('qty', 'qty', nn=True, d='0', th='จำนวน (ติดลบ = ลดหนี้)'),
  C('sales_amount', 'money', nn=True, d='0', th='ยอดขายก่อน VAT (ติดลบ = ลดหนี้)'),
  C('cost_amount', 'money', nn=True, d='0', th='ต้นทุนขาย'),
  C('base_amount', 'qty', nn=True, d='0', th='ฐานที่คิด'),
  C('rate', 'qty', th='อัตรา'),
  C('rate_source', 'str60', th='ที่มาของอัตรา (อัตราพื้นฐาน ขั้นที่ n สินค้า หมวด ลูกค้า)'),
  C('commission', 'money', nn=True, d='0', th='ค่าคอมฯ'),
], idx=[('company_id','doc_line_id'), ('company_id','header_id'), ('company_id','payment_header_id'), ('run_id',)]))

# =====================================================================
# SYNC infrastructure
# =====================================================================
add(T('sync_change_log', 'บันทึกการเปลี่ยนแปลงบนเซิร์ฟเวอร์ (ใช้ให้เครื่องลูกดึงเฉพาะส่วนที่เปลี่ยน)', 'sync', sync='server', common=False, express='(ใหม่)', cols=[
  C('seq', 'bigserial', nn=True, th='ลำดับเพิ่มขึ้นเรื่อยๆ (PK) — เครื่องลูกจำค่าล่าสุดที่ดึงแล้ว'),
  C('company_id', 'uuid', nn=True, fk='sys_company', th='บริษัท'),
  C('branch_id', 'uuid', th='สาขา (ใช้กรองว่าเครื่องไหนต้องได้รับ)'),
  C('table_name', 'code40', nn=True, th='ตาราง'),
  C('row_id', 'uuid', nn=True, th='แถว'),
  C('op', 'char1', nn=True, th='U=insert/update D=delete(soft)', chk="op IN ('U','D')"),
  C('row_version', 'bigint', nn=True, th='เวอร์ชันของแถว'),
  C('changed_at', 'ts', nn=True, d='now()', th='เวลา'),
  C('origin_device_id', 'uuid', th='เครื่องที่ส่งการเปลี่ยนแปลงมา (ไม่ต้องส่งกลับเครื่องเดิม)'),
], idx=[('company_id','seq'),('table_name','row_id')]))

add(T('sync_inbox', 'รายการที่เครื่องลูกส่งขึ้นมา (กันประมวลผลซ้ำด้วย idempotency key)', 'sync', sync='server', common=False, express='(ใหม่)', cols=[
  C('idempotency_key', 'uuid', nn=True, th='= sync_outbox.id ของเครื่องลูก (PK)'),
  C('company_id', 'uuid', nn=True, fk='sys_company', th='บริษัท'),
  C('device_id', 'uuid', nn=True, fk='sys_device', th='เครื่อง'),
  C('received_at', 'ts', nn=True, d='now()', th='เวลาที่รับ'),
  C('table_name', 'code40', nn=True, th='ตาราง'),
  C('row_id', 'uuid', nn=True, th='แถว'),
  C('result', 'code10', nn=True, th='APPLIED REJECTED CONFLICT'),
  C('message', 'text', th='เหตุผลถ้าไม่สำเร็จ'),
]))

add(T('sync_conflict', 'ความขัดแย้งที่ต้องให้คนตัดสิน', 'sync', sync='both', express='(ใหม่)', cols=[
  C('table_name', 'code40', nn=True, th='ตาราง'),
  C('row_id', 'uuid', nn=True, th='แถว'),
  lk('device_id', 'sys_device', 'เครื่องที่ส่งค่าที่ขัดแย้ง'),
  C('server_version', 'bigint', th='เวอร์ชันบนเซิร์ฟเวอร์'),
  C('client_version', 'bigint', th='เวอร์ชันที่เครื่องลูกแก้มาจาก'),
  C('client_payload', 'json', nn=True, th='ค่าที่เครื่องลูกส่งมา'),
  C('reason', 'code30', nn=True, th='VERSION_MISMATCH PERIOD_LOCKED NEGATIVE_STOCK CREDIT_LIMIT DUPLICATE_NO PERMISSION'),
  C('resolution', 'code20', th='KEEP_SERVER KEEP_CLIENT MERGED'),
  lk('resolved_by', 'sys_user', 'ผู้ตัดสิน'),
  C('resolved_at', 'ts', th='เวลาที่ตัดสิน'),
]))

add(T('sync_outbox', '(เครื่องลูก) คิวรายการที่บันทึกตอนออฟไลน์ รอส่งขึ้นเซิร์ฟเวอร์ตามลำดับ', 'sync', sync='client', common=False, express='(ใหม่)', cols=[
  C('id', 'uuid', nn=True, th='idempotency key (PK)'),
  C('seq', 'bigint', nn=True, th='ลำดับในเครื่อง (ส่งตามลำดับนี้)'),
  C('table_name', 'code40', nn=True, th='ตาราง'),
  C('row_id', 'uuid', nn=True, th='แถว'),
  C('op', 'char1', nn=True, th='U/D'),
  C('base_version', 'bigint', th='เวอร์ชันที่แก้มาจาก (ตรวจ conflict)'),
  C('payload', 'json', nn=True, th='ข้อมูลทั้งแถว'),
  C('tx_id', 'uuid', nn=True, th='กลุ่มรายการที่ต้องส่งพร้อมกัน (หัว+บรรทัดของเอกสารเดียว)'),
  C('created_at', 'ts', nn=True, th='เวลาที่บันทึก'),
  C('attempts', 'int', nn=True, d='0', th='จำนวนครั้งที่พยายามส่ง'),
  C('status', 'code10', nn=True, d="'PENDING'", th='PENDING SENT APPLIED REJECTED CONFLICT'),
  C('last_error', 'text', th='ข้อผิดพลาดล่าสุด'),
]))

add(T('sync_state', '(เครื่องลูก) สถานะการซิงก์ของเครื่องนี้', 'sync', sync='client', common=False, express='(ใหม่)', cols=[
  C('key', 'code40', nn=True, th='ชื่อค่า เช่น last_pull_seq device_id company_id (PK)'),
  C('value', 'text', th='ค่า'),
]))

# ---------------------------------------------------------------------
# ordering helper: tables in dependency-friendly order for docs
ORDER = [t.name for t in TABLES]
