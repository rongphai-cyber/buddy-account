// ตั้งบัญชีพักโอนบิลป้าย + วิธีรับชำระ "โอนเข้าบิลป้าย" ให้บริษัทที่มีอยู่แล้ว (docs/23 C0 · docs/07 "บิลป้าย") — เพิ่มอย่างเดียว รันซ้ำได้
// ใช้กับบริษัทตัวอย่าง DEMO ที่สร้างก่อนมีบิลป้าย (seed-year.mjs รุ่นใหม่ใส่ให้แล้ว) หรือบริษัทจริงตอนเปิดใช้บิลป้าย
//
//   $env:BUDDY_URL = "https://app.worktruesolution.net"; $env:BUDDY_KEY = "bk_..."      (พิมพ์กุญแจในแท็บ terminal — ห้ามวางในแชท)
//   node tools/demo-check/tag-tab-setup.mjs [--dry-run] [--account=1159-00] [--parent=1150-00] [--code=TG]
//
// - ทำงานผ่าน API ด้วยกุญแจของบริษัทนั้น (บริษัท = บริษัทของกุญแจ) · ผู้ใช้ของกุญแจต้องมีสิทธิ์ "เพิ่ม" ผังบัญชี (GL.ACC) และวิธีรับ-จ่ายชำระ (SET.PAYM)
// - บัญชี: มีเลขนี้แล้ว (ไม่ใช่บัญชีคุม) = ใช้เลย · ไม่มี = สร้างใต้บัญชีคุม --parent (ค่าเริ่มต้น 1150-00 สินทรัพย์หมุนเวียนอื่น ของผังตัวอย่างไทย–อังกฤษ)
// - วิธีรับชำระ: มีรหัสนี้แล้วและผูกบัญชีเดียวกัน = ใช้เลย · ผูกบัญชีอื่น = หยุด (ไม่แก้ของเดิม) ให้เลือกรหัสใหม่ด้วย --code
// - ไม่พิมพ์กุญแจ/ที่อยู่ภายใน · ไม่แก้/ลบข้อมูลเดิม
const arg = (n, d) => { const x = process.argv.find((a) => a.startsWith(`--${n}=`)); return x ? x.slice(n.length + 3) : d; };
const DRY = process.argv.includes('--dry-run');
const BASE = (process.env.BUDDY_URL ?? '').replace(/\/+$/, '');
const KEY = process.env.BUDDY_KEY ?? '';
const ACC_NO = arg('account', '1159-00'), PARENT_NO = arg('parent', '1150-00'), CODE = arg('code', 'TG').toUpperCase();
const NAME_TH = 'พักโอนบิลป้าย', NAME_EN = 'Tag-tab transfers clearing';
const PM_TH = 'โอนเข้าบิลป้าย', PM_EN = 'Transfer to tag tab';

const stop = (m) => { console.error(`✗ ${m}`); process.exit(1); };
if (!BASE || !/^https?:\/\//.test(BASE)) stop('ตั้ง BUDDY_URL ก่อน เช่น $env:BUDDY_URL = "https://app.worktruesolution.net"');
if (!/^bk_[0-9a-f]{12}_/.test(KEY)) stop('ตั้ง BUDDY_KEY (กุญแจ API ของบริษัท ขึ้นต้น bk_) ในแท็บ terminal ก่อน — ขอกุญแจจากผู้ให้บริการที่หน้า กุญแจ API');
if (!/^[A-Z0-9]{2}$/.test(CODE)) stop('--code ต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 2 ตัว เช่น TG');

async function api(method, path, body) {
  const r = await fetch(`${BASE}${path}`, { method, headers: { authorization: `Bearer ${KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) stop(`${method} ${path} → ${r.status} ${j?.error?.message ?? ''}`);
  return j;
}

const me = await api('GET', '/api/v1/auth/me');
const co = me.company;
if (!co) stop('กุญแจนี้ไม่ได้ผูกบริษัทที่ใช้งานได้ — ตรวจกุญแจที่หน้า กุญแจ API');
console.log(`บริษัท ${co?.code ?? ''} ${co?.name_th ?? ''}${DRY ? ' (ดูอย่างเดียว ไม่บันทึก)' : ''}`);

// 1. บัญชีพักโอนบิลป้าย
const accounts = await api('GET', '/api/v1/gl/accounts');
let acc = accounts.find((a) => a.account_no === ACC_NO);
if (acc) {
  if (acc.is_control) stop(`บัญชี ${ACC_NO} ${acc.name_th} เป็นบัญชีคุม ลงรายการไม่ได้ — ใช้เลขอื่นด้วย --account=…`);
  console.log(`• บัญชี ${ACC_NO} ${acc.name_th} มีอยู่แล้ว — ใช้บัญชีนี้${acc.name_th === NAME_TH ? '' : ' (ชื่อไม่ใช่ "พักโอนบิลป้าย" ตรวจว่าเป็นบัญชีที่ตั้งใจ)'}`);
} else {
  const p = accounts.find((a) => a.account_no === PARENT_NO);
  if (!p) stop(`ไม่พบบัญชีคุม ${PARENT_NO} ในผังบัญชีของบริษัทนี้ — ระบุบัญชีคุมในหมวดสินทรัพย์หมุนเวียนด้วย --parent=… (และเลขบัญชีใหม่ด้วย --account=…)`);
  if (!p.is_control) stop(`บัญชี ${PARENT_NO} ไม่ใช่บัญชีคุม — ระบุบัญชีคุมในหมวดสินทรัพย์หมุนเวียนด้วย --parent=…`);
  if (String(p.account_group) !== '1') stop(`บัญชี ${PARENT_NO} ไม่อยู่หมวดสินทรัพย์ (1) — บัญชีพักต้องเป็นสินทรัพย์หมุนเวียน ระบุ --parent=… ใหม่`);
  console.log(`• สร้างบัญชี ${ACC_NO} ${NAME_TH} ใต้ ${PARENT_NO} ${p.name_th}`);
  if (!DRY) acc = { id: (await api('POST', '/api/v1/gl/accounts', { account_no: ACC_NO, name_th: NAME_TH, name_en: NAME_EN, parent_id: p.id, level: p.level + 1, account_group: p.account_group, is_control: false })).id };
}

// 2. วิธีรับชำระ "โอนเข้าบิลป้าย" ผูกบัญชีพัก
const methods = await api('GET', '/api/v1/payment-methods/R');
const pm = methods.find((m) => m.code === CODE);
if (pm) {
  if (acc && pm.gl_account_id === acc.id) console.log(`• วิธีรับชำระ ${CODE} ${pm.name_th} ผูกบัญชี ${ACC_NO} อยู่แล้ว — ไม่ต้องทำอะไร`);
  else stop(`รหัสวิธีรับชำระ ${CODE} (${pm.name_th}) ใช้กับบัญชีอื่นอยู่แล้ว — ไม่แก้ของเดิม ใช้รหัสใหม่ด้วย --code=… เช่น --code=BT`);
} else {
  console.log(`• สร้างวิธีรับชำระ ${CODE} ${PM_TH} (ชนิด อื่น ๆ) ผูกบัญชี ${ACC_NO}`);
  if (!DRY) await api('POST', '/api/v1/payment-methods/R', { code: CODE, name_th: PM_TH, name_en: PM_EN, kind: 'OTHER', gl_account_id: acc.id });
}
console.log(DRY ? 'ดูอย่างเดียว — ยังไม่ได้บันทึก (ลบ --dry-run เพื่อบันทึก)' : `เสร็จ — ต่อไปที่ WTS-POS: ดึงข้อมูลจาก Buddy ใหม่ › หลังร้าน › ตั้งค่าร้าน › ช่องทางขายและรับเงิน › ช่องทางรับเงิน ชนิด "โอนเข้าบิลป้าย" เลือกวิธีรับชำระ ${CODE}`);
