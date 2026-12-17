/**
 * แอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344) — ลูกค้าต่อแอป AI ของตัวเอง (Claude / ChatGPT) ให้อ่านข้อมูลบริษัท
 * ที่เดียวที่กำหนดรายการเครื่องมือ (server ใช้ตอบ tools/list และเรียก API เดิม · หน้าจอใช้แสดงในหน้าอนุญาต/หน้าตั้งค่า)
 * - ทุกเครื่องมืออ่านอย่างเดียว (readOnlyHint) — ไม่มีเครื่องมือเพิ่ม/แก้/ยกเลิก/ลบ/บันทึกเลย
 * - ไม่มีช่องบริษัท/ลูกค้าในพารามิเตอร์: บริษัทมาจากการอนุญาต (โทเคน) เท่านั้น
 * - menus = เมนูที่ต้องมีสิทธิ์อ่านอย่างน้อยหนึ่งเมนู (ว่าง = ทุกคนที่ได้รับอนุญาต) — API เดิมที่เครื่องมือเรียกตรวจสิทธิ์ซ้ำอีกชั้น
 */
import { findReport, REPORT_TREE, type ReportFilter, type ReportNode } from './reports.js';

export const MCP_MENU = 'SET.MCP';
/** ขอบเขตเดียวของระยะ 1 */
export const MCP_SCOPE = 'buddy.read';
/** รุ่นโปรโตคอล MCP ที่รองรับ (ใหม่สุดก่อน) */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;
/** แถวสูงสุดที่ส่งกลับต่อครั้ง (กันคำตอบใหญ่เกิน — บอกให้แบ่งช่วง) */
export const MCP_MAX_ROWS = 300;

type Schema = Record<string, unknown>;
export interface McpToolDef {
  name: string;
  /** ชื่อไทย (หน้าอนุญาต/หน้าตั้งค่า) */
  title_th: string;
  /** ชื่อสั้นภาษาอังกฤษ (แอป AI แสดง) */
  title: string;
  /** คำอธิบายให้ AI (อังกฤษ — แอป AI ทุกเจ้าเข้าใจ) */
  description: string;
  menus: string[];
  input: Schema;
}

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Date YYYY-MM-DD (Gregorian year; a Thai Buddhist year such as 2569 is also accepted).' };
const obj = (props: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = (description: string, extra: Schema = {}): Schema => ({ type: 'string', description, ...extra });

/** รายงานในศูนย์รายงานที่เครื่องมือ run_report เรียกได้ (ทุกตัวในแค็ตตาล็อก ยกเว้นรายงานที่สร้างเอง/แบบฟอร์ม) */
const REPORT_HINT = 'Use list_reports first to see report codes and their parameter names.';

export const MCP_TOOLS: McpToolDef[] = [
  { name: 'company_info', title: 'Company info', title_th: 'ข้อมูลบริษัท ปีบัญชี และเครื่องมือที่ใช้ได้', menus: [],
    description: 'Company name, tax ID, year system (Thai Buddhist or Gregorian), fiscal years, today\'s date, the signed-in user and which Buddy Account tools this user may use. Call this first.',
    input: obj({}) },
  { name: 'chart_of_accounts', title: 'Chart of accounts', title_th: 'ผังบัญชี', menus: ['GL.ACC'],
    description: 'List the chart of accounts (account number, Thai/English name, group 1-5, level, control/posting). Optional search by number or name.',
    input: obj({ search: str('Part of an account number or name.', { maxLength: 60 }) }) },
  { name: 'trial_balance', title: 'Trial balance', title_th: 'งบทดลอง', menus: ['RP.TB'],
    description: 'Trial balance for a date range inside one fiscal year: opening, debit, credit and closing per account, computed live from posted vouchers. Amounts are decimal strings; positive closing = debit balance.',
    input: obj({ from: DATE, to: DATE, level: { type: 'integer', minimum: 0, maximum: 9, description: '0 = posting accounts only (default); 1-9 = roll up control accounts to that level.' },
      account_from: str('First account number (optional).', { maxLength: 30 }), account_to: str('Last account number (optional, includes its sub-accounts).', { maxLength: 30 }),
      include_zero: { type: 'boolean', description: 'Include accounts with no balance or movement.' } }, ['from', 'to']) },
  { name: 'account_ledger', title: 'Account ledger', title_th: 'บัญชีแยกประเภท (รายบัญชี)', menus: ['RP.LEDGER'],
    description: 'General ledger lines of one account (or a range of account numbers) for a period: date, voucher number, description, debit, credit, running balance.',
    input: obj({ account_no: str('Account number, e.g. 1111-01. Use chart_of_accounts to find it.', { maxLength: 30 }), account_to: str('Optional last account number for a range.', { maxLength: 30 }), from: DATE, to: DATE }, ['account_no', 'from', 'to']) },
  { name: 'financial_statement', title: 'Financial statement', title_th: 'งบการเงิน (งบแสดงฐานะการเงิน / กำไรขาดทุน)', menus: ['RP.FS'],
    description: 'Balance sheet (BS) or profit and loss statement (PL) from the chart of accounts as of an end date, with comparison year(s).',
    input: obj({ kind: { type: 'string', enum: ['BS', 'PL'], description: 'BS = balance sheet, PL = profit and loss.' }, end: DATE }, ['kind', 'end']) },
  { name: 'business_overview', title: 'Business overview', title_th: 'ภาพรวมธุรกิจ (แดชบอร์ดผู้บริหาร)', menus: ['RP.DASH'],
    description: 'Executive dashboard for a period: sales, purchases, gross profit, expenses, cash and bank, receivables, payables, top customers/items/suppliers and monthly trend, with comparison periods.',
    input: obj({ from: DATE, to: DATE }, ['from', 'to']) },
  { name: 'find_party', title: 'Find customer / supplier / item', title_th: 'ค้นหาลูกค้า ผู้จำหน่าย สินค้า', menus: ['SA.CUS', 'PU.SUP', 'IC.ITEM'],
    description: 'Search customers, suppliers or items (products/services) by code or part of the name. Returns codes to use in other tools.',
    input: obj({ type: { type: 'string', enum: ['customer', 'supplier', 'item'] }, query: str('Code or part of the name.', { minLength: 1, maxLength: 60 }),
      limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Default 20.' } }, ['type', 'query']) },
  { name: 'sales_summary', title: 'Sales summary', title_th: 'สรุปยอดขาย (ตามเดือน ลูกค้า สินค้า)', menus: ['RP.SA'],
    description: 'Sales summary for a period grouped by month, customer, item or salesperson, with quantity, amount, cost and gross profit. Optionally only one customer or one item (use codes from find_party). Cancelled documents excluded.',
    input: obj({ from: DATE, to: DATE, by: { type: 'string', enum: ['month', 'customer', 'item', 'salesperson'], description: 'Default month.' },
      customer_code: str('Only this customer code.', { maxLength: 30 }), item_code: str('Only this item code.', { maxLength: 30 }) }, ['from', 'to']) },
  { name: 'purchase_summary', title: 'Purchase summary', title_th: 'สรุปยอดซื้อ (ตามเดือน ผู้จำหน่าย สินค้า)', menus: ['RP.PU'],
    description: 'Purchase summary for a period grouped by month, supplier or item. Optionally only one supplier or one item.',
    input: obj({ from: DATE, to: DATE, by: { type: 'string', enum: ['month', 'supplier', 'item'], description: 'Default month.' },
      supplier_code: str('Only this supplier code.', { maxLength: 30 }), item_code: str('Only this item code.', { maxLength: 30 }) }, ['from', 'to']) },
  { name: 'receivables', title: 'Accounts receivable', title_th: 'ลูกหนี้คงค้าง / อายุหนี้', menus: ['RP.SA'],
    description: 'Amounts customers still owe as of a date: summary per customer, detail per bill, or aging buckets. Optionally one customer.',
    input: obj({ as_of: DATE, view: { type: 'string', enum: ['summary', 'detail', 'aging', 'aging_detail'], description: 'Default summary.' }, customer_code: str('Only this customer code.', { maxLength: 30 }) }, ['as_of']) },
  { name: 'payables', title: 'Accounts payable', title_th: 'เจ้าหนี้คงค้าง / อายุหนี้', menus: ['RP.PU'],
    description: 'Amounts still owed to suppliers as of a date: summary per supplier, detail per bill, or aging buckets. Optionally one supplier.',
    input: obj({ as_of: DATE, view: { type: 'string', enum: ['summary', 'detail', 'aging', 'aging_detail'], description: 'Default summary.' }, supplier_code: str('Only this supplier code.', { maxLength: 30 }) }, ['as_of']) },
  { name: 'stock_balance', title: 'Stock on hand', title_th: 'สินค้าคงเหลือ', menus: ['RP.IC'],
    description: 'Quantity and value of stock on hand (all warehouses) as of a date. Optionally one item or a code range.',
    input: obj({ as_of: DATE, item_code: str('Only this item code (or first code of a range).', { maxLength: 30 }), item_to: str('Last item code of a range.', { maxLength: 30 }),
      include_zero: { type: 'boolean', description: 'Include items with zero quantity.' } }, ['as_of']) },
  { name: 'vat_report', title: 'VAT summary', title_th: 'สรุปภาษีซื้อ-ภาษีขาย (ภ.พ.30)', menus: ['RP.TAX'],
    description: 'Monthly VAT summary (input VAT, output VAT, net payable or refundable) for one tax month.',
    input: obj({ period: str('Tax month YYYY-MM (Gregorian; Thai year accepted).', { pattern: '^\\d{4}-\\d{2}$' }) }, ['period']) },
  { name: 'search_documents', title: 'Search documents', title_th: 'ค้นหาเอกสารและใบสำคัญ', menus: ['GL.JNL'],
    description: 'Find documents and journal vouchers by number, description, reference or document number, optionally within a date range. Newest first. Use get_document with the returned id for details.',
    input: obj({ query: str('Document/voucher number, part of the description or reference.', { minLength: 1, maxLength: 60 }), from: DATE, to: DATE,
      limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Default 20.' } }, ['query']) },
  { name: 'get_document', title: 'Read a document', title_th: 'ดูรายละเอียดเอกสาร', menus: ['GL.JNL'],
    description: 'Header, lines, totals and journal entry of one document or voucher, by the id returned from search_documents.',
    input: obj({ id: str('Id from search_documents.', { format: 'uuid' }) }, ['id']) },
  { name: 'list_reports', title: 'List reports', title_th: 'รายการรายงานที่เปิดได้', menus: ['RP.SA', 'RP.PU', 'RP.IC', 'RP.CHQ', 'RP.GL', 'RP.TAX', 'RP.CENTER'],
    description: 'Report catalog this user may open (report code, Thai title, parameter names). ' + REPORT_HINT,
    input: obj({ search: str('Optional words in the report title or a code prefix such as 1.A or 7.', { maxLength: 60 }) }) },
  { name: 'run_report', title: 'Run a report', title_th: 'เปิดรายงานในศูนย์รายงาน', menus: ['RP.SA', 'RP.PU', 'RP.IC', 'RP.CHQ', 'RP.GL', 'RP.TAX', 'RP.CENTER'],
    description: 'Run one report from the report center with its parameters, exactly as the user would see it on screen. ' + REPORT_HINT,
    input: obj({ code: str('Report code from list_reports, e.g. 1.C.1.', { pattern: '^[0-9A-Z.]{1,12}$' }),
      params: { type: 'object', description: 'Parameter values by name from list_reports: dates YYYY-MM-DD, period YYYY-MM, code ranges <key>_from/<key>_to, true/false options.',
        additionalProperties: { type: ['string', 'boolean'] } } }, ['code']) },
];
export const mcpTool = (name: string) => MCP_TOOLS.find((t) => t.name === name) ?? null;

/** รายงานที่ไม่ให้ผ่านแอป AI ภายนอก (สร้างเอง/แบบฟอร์ม — ไม่ใช่รายงานข้อมูล) */
const NO_REPORT_MENUS = new Set(['RP.CUSTOM', 'RP.FORM']);
export interface McpReportInfo { code: string; title: string; menu: string; params: string[] }
/** ชื่อพารามิเตอร์ของรายงานตามชนิดขอบเขต (ชุดเดียวกับศูนย์รายงาน · reports/index.ts P) */
export function reportParamNames(filters: ReportFilter[]): string[] {
  const out: string[] = [];
  for (const f of filters) {
    switch (f.kind) {
      case 'dateRange': out.push(`${f.key}_from (YYYY-MM-DD)`, `${f.key}_to (YYYY-MM-DD)`); break;
      case 'asOf': out.push('as_of (YYYY-MM-DD)'); break;
      case 'period': out.push('period (YYYY-MM)'); break;
      case 'dept': out.push('dept (department code pattern, * = all)'); break;
      case 'docNo': case 'range': out.push(`${f.key}_from`, `${f.key}_to`); break;
      case 'check': out.push(`${f.key} (true/false${f.default ? ', default true' : ''})`); break;
      case 'select': out.push(`${f.key} (${f.options.map((o) => o[0]).join('|')}${f.default ? `, default ${f.default}` : ''})`); break;
    }
  }
  return out;
}
/** รายงานทั้งหมดที่เครื่องมือ list_reports / run_report ใช้ได้ (ก่อนกรองสิทธิ์ของผู้ใช้) */
export function mcpReports(nodes: ReportNode[] = REPORT_TREE, path: string[] = []): McpReportInfo[] {
  const out: McpReportInfo[] = [];
  for (const n of nodes) {
    const here = [...path, n.title];
    if (n.def && !NO_REPORT_MENUS.has(n.def.menu)) out.push({ code: n.def.code, title: here.join(' › '), menu: n.def.menu, params: reportParamNames(n.def.filters) });
    if (n.children) out.push(...mcpReports(n.children, here));
  }
  return out;
}
export const mcpReportAllowed = (code: string) => { const d = findReport(code); return !!d && !NO_REPORT_MENUS.has(d.menu); };

/**
 * วันที่ที่แอป AI ส่งมา → ISO (ปี ค.ศ.) · ปี 2400 ขึ้นไป = พ.ศ. (ลบ 543) · รูปแบบผิด/วันที่ไม่มีจริง = null
 * รับ YYYY-MM-DD หรือ YYYY-MM (เดือนภาษี)
 */
export function mcpDate(s: unknown, kind: 'day' | 'month' = 'day'): string | null {
  if (typeof s !== 'string') return null;
  const m = (kind === 'day' ? /^(\d{4})-(\d{2})-(\d{2})$/ : /^(\d{4})-(\d{2})$/).exec(s.trim());
  if (!m) return null;
  let y = Number(m[1]);
  if (y >= 2400) y -= 543;
  if (y < 1900 || y > 2200) return null;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  const ym = `${y}-${m[2]}`;
  if (kind === 'month') return ym;
  const iso = `${ym}-${m[3]}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * ที่อยู่รับผลการอนุญาตที่แอปลงทะเบียนได้ (OAuth 2.1): https ทุกเว็บ · http เฉพาะเครื่องตัวเอง (localhost/127.0.0.1/[::1]) · ห้ามมี # · ยาวไม่เกิน 500
 * คืนข้อความบอกเหตุ (ภาษาไทย) หรือ null เมื่อใช้ได้
 */
export function mcpRedirectProblem(uri: string): string | null {
  if (uri.length > 500) return 'ที่อยู่รับผลยาวเกิน 500 ตัวอักษร';
  let u: URL;
  try { u = new URL(uri); } catch { return 'ที่อยู่รับผลไม่ถูกต้อง'; }
  if (u.hash) return 'ที่อยู่รับผลต้องไม่มี #';
  if (u.username || u.password) return 'ที่อยู่รับผลต้องไม่มีชื่อผู้ใช้/รหัสผ่าน';
  if (u.protocol === 'https:') return null;
  if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return null;
  return 'ที่อยู่รับผลต้องเป็น https (หรือ http เฉพาะเครื่องตัวเอง)';
}
