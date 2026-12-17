import { randomBytes } from 'node:crypto';
import { forbidden, type AuthContext } from '../http.js';

/**
 * ข้อจำกัดของคำขอที่มาจากแอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344)
 * เครื่องมือของประตู /mcp เรียก API เดิมของโปรแกรมภายในเครื่อง (app.inject) ด้วยบริบทผู้ใช้ที่ได้รับอนุญาต
 * ด่านนี้อยู่ในตัวตรวจสิทธิ์ (permissions.ts authorize) — แม้โค้ดเครื่องมือผิดพลาด ก็เรียก API เขียนข้อมูลไม่ได้
 */

/** API ที่เครื่องมือ MCP เรียกได้ทั้งหมด — นอกรายการนี้ = 403 (อ่านอย่างเดียวทุกเส้น) */
export const MCP_ROUTES: ReadonlySet<string> = new Set([
  'GET /api/v1/company',
  'GET /api/v1/gl/accounts',
  'GET /api/v1/reports/trial-balance',
  'GET /api/v1/reports/ledgers',
  'GET /api/v1/fs/run',
  'GET /api/v1/dashboard',
  'GET /api/v1/customers',
  'GET /api/v1/suppliers',
  'GET /api/v1/item-search',
  'GET /api/v1/gl/journals',
  'GET /api/v1/gl/journals/:id',
  'GET /api/v1/print/:kind/:id',
  // รายงานรับเงื่อนไขทาง body แต่ไม่เขียนข้อมูล (อยู่ใน VIEWER_OWN_ACCOUNT_ROUTES เหตุผลเดียวกัน)
  'POST /api/v1/rpt/:code/run',
]);

/** เมนูที่แอป AI ภายนอกอ่านไม่ได้แม้ผู้ใช้มีสิทธิ์: ระบบความปลอดภัย เงินเดือน (ข้อมูลส่วนบุคคล) สำรองข้อมูล แฟ้มบันทึกเหตุการณ์ รายงานที่สร้างเอง */
export const MCP_BLOCKED: ReadonlySet<string> = new Set(['SET.SEC', 'SET.COS', 'SET.TENANT', 'SET.API', 'SET.AI', 'SET.MCP', 'SET.PDPA', 'SET.DEVICE', 'SET.PVLOG', 'SET.NEWCO',
  'RP.CUSTOM', 'RP.FORM', 'OT.LOG', 'OT.BACKUP', 'OT.IMPORT',
  'PAY', 'PAY.RUN', 'PAY.EMP', 'PAY.ITEM', 'PAY.LAW', 'PAY.CALC', 'PAY.SET', 'PAY.TAX', 'PAY.RPT']);

/** ตรวจก่อนตรวจตารางสิทธิ์: คำขอของ MCP ต้องเป็น API ในรายการ และไม่ใช่เมนูต้องห้าม */
export function checkMcpRule(a: AuthContext | undefined, method: string, route: string, menu: string | null) {
  if (!a?.mcp) return;
  if (!MCP_ROUTES.has(`${method} ${route}`)) throw forbidden('แอป AI ภายนอกอ่านข้อมูลได้อย่างเดียว — เพิ่ม แก้ ยกเลิก หรือลบข้อมูลต้องทำในโปรแกรม');
  if (menu && MCP_BLOCKED.has(menu)) throw forbidden('แอป AI ภายนอกอ่านข้อมูลเงินเดือน ระบบความปลอดภัย หรือแฟ้มบันทึกเหตุการณ์ไม่ได้ — เปิดดูในโปรแกรม');
}

/**
 * บริบทของการเรียกภายในหนึ่งครั้ง (เครื่องมือ MCP → API เดิม): รหัสสุ่มใน header x-buddy-mcp ใช้ได้เฉพาะระหว่างเครื่องมือทำงาน
 * ไม่เคยส่งออกนอกเครื่อง — คำขอจากภายนอกที่ใส่ header นี้มา = 401
 */
const calls = new Map<string, AuthContext>();
export const MCP_INTERNAL_HEADER = 'x-buddy-mcp';
export function mcpInternalAuth(key: string): AuthContext | undefined {
  return calls.get(key);
}
export async function withMcpInternal<T>(ctx: AuthContext, fn: (key: string) => Promise<T>): Promise<T> {
  const key = randomBytes(32).toString('base64url');
  calls.set(key, ctx);
  try { return await fn(key); } finally { calls.delete(key); }
}
