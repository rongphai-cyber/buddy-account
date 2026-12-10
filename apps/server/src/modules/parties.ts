import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { checkTaxId, d, ZERO, addMonths, nextCode, linkedCustomerCode } from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, badRequest, conflict, notFound, parse, requireCompany, type AuthContext } from '../http.js';
import { logActivity } from '../audit.js';
import { registerMasterSaver } from './master-registry.js';
import { companySettings } from '../company-template.js';
import { fiscalYearOf } from './gl/balances.js';
import { addrShape, ADDR_COLS } from '../address.js';
import { listLimit } from '../list-export.js';
import { checkOwned } from '../owned.js';

const uuid = z.string().uuid();
/** รหัสอ้างอิงที่ไม่บังคับ: '' (ช่องว่างจากฟอร์ม) = null */
const optId = z.preprocess((v) => (v === '' ? null : v), uuid.nullable().optional());
const str = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
/** แท็บสาขาของลูกค้า/ผู้จำหน่าย (เลขที่สาขา 5 หลัก ชื่อ ที่อยู่ โทรศัพท์ ผู้ติดต่อ) */
const branchRow = z.object({ branch_no: z.string().trim().regex(/^\d{5}$/, 'เลขที่สาขา 5 หลัก เช่น 00001'), name: z.string().trim().min(1, 'ป้อนชื่อสาขา').max(120), address_1: str(100), address_2: str(100), address_3: str(100), zip_code: str(10), ...addrShape, phone: str(60), contact: str(60) });
const branchRows = z.array(branchRow).max(500).default([]);
/** สาขาในแท็บต้องไม่ซ้ำกันและไม่ซ้ำกับสาขาตามแฟ้ม (ที่อยู่ในแฟ้ม = สาขานั้นอยู่แล้ว) */
function checkBranchRows(master: string | null, rows: Array<{ branch_no: string }>, who: string) {
  const m = master || '00000', seen = new Set<string>([m]);
  for (const r of rows) {
    if (r.branch_no === m) throw badRequest(`สาขา ${r.branch_no} คือที่อยู่ในแฟ้ม${who}นี้อยู่แล้ว (สาขาตามแฟ้ม) — ลบแถวนี้ หรือเปลี่ยนเลขที่สาขา`, [{ field: 'branches', message: 'ซ้ำกับสาขาตามแฟ้ม' }]);
    if (seen.has(r.branch_no)) throw badRequest(`เลขที่สาขา ${r.branch_no} ซ้ำ`, [{ field: 'branches', message: 'ซ้ำ' }]);
    seen.add(r.branch_no);
  }
}
const num = z.union([z.number(), z.string()]).nullable().optional().transform((v) => (v === '' || v === null || v === undefined ? null : Number(v)));

/** ตารางอ้างอิงที่หน้าจอลูกค้า/ผู้จำหน่าย/พนักงานขายใช้ (คู่มือบทที่ 6 ตารางข้อมูล): 40 เขตการขาย 41 ขนส่งโดย 45 ประเภทลูกค้า 46 ประเภทผู้จำหน่าย 47 ประเภทพนักงานขาย 55 หมวดภาษีหัก ณ ที่จ่าย */
/** สาขาของคู่ค้าให้เลือกบนเอกสาร (ข้อกำหนดเจ้าของ): สำนักงานใหญ่ + สาขาในแฟ้มคู่ค้า + สาขาที่เคยใช้ในเอกสาร */
async function taxBranchesOf(db: Db, companyId: string, col: 'customer_id' | 'supplier_id', id: string, master: string | null) {
  const used = await db.selectFrom('doc_header').select('party_tax_branch_no as no').distinct().where('company_id', '=', companyId).where(col, '=', id).where('deleted_at', 'is', null).where('party_tax_branch_no', 'is not', null).execute();
  return [...new Set(['00000', master ?? '', ...used.map((u) => u.no ?? '')])].filter((x) => /^\d{5}$/.test(x)).sort();
}

export function lookupRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/lookups', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ types: z.string().regex(/^[A-Z0-9,]+$/i, 'ระบุชนิดตาราง เช่น 40,41') }), req.query);
    const SPECIAL = ['BANK', 'UNIT', 'WH', 'IAG'];
    const types = q.types.split(',');
    const rows = await db.selectFrom('md_lookup').select(['type_code', 'code', 'name_th', 'short_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null)
      .where('status', '=', 'A').where('type_code', 'in', [...types.filter((t) => !SPECIAL.includes(t)), '__']).orderBy('type_code').orderBy('code').execute();
    const out: Record<string, Array<{ id?: string; code: string; name: string }>> = Object.fromEntries(types.map((t) => [t, []]));
    for (const r of rows) out[r.type_code]!.push({ code: r.code, name: r.name_th });
    // หน่วยนับ คลังสินค้า กลุ่มบัญชีสินค้า (แฟ้มสินค้า บทที่ 7) — มี id สำหรับอ้างอิง
    if (types.includes('UNIT')) out.UNIT = (await db.selectFrom('md_unit').select(['id', 'code', 'name_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).orderBy('code').execute()).map((u) => ({ id: u.id, code: u.code, name: u.name_th }));
    if (types.includes('WH')) out.WH = (await db.selectFrom('md_warehouse').select(['id', 'code', 'name_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('status', '=', 'A').orderBy('code').execute()).map((u) => ({ id: u.id, code: u.code, name: u.name_th }));
    if (types.includes('IAG')) out.IAG = (await db.selectFrom('md_item_account_group').select(['id', 'code', 'name_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('item_specific', '=', false).orderBy('code').execute()).map((u) => ({ id: u.id, code: u.code, name: u.name_th }));
    if (types.includes('BANK')) out.BANK = (await db.selectFrom('md_bank').select(['id', 'code', 'name_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).orderBy('code').execute()).map((b) => ({ id: b.id, code: b.code, name: b.name_th }));
    return out;
  });
}

/**
 * ตรวจเลขผู้เสียภาษี (บังคับป้อนเมื่อค่าเริ่มต้น "ยอมให้ว่างได้" ไม่ติ๊ก — คู่มือบทที่ 5 ข้อ 5.3) และเลขสาขา 5 หลัก
 * บังคับเฉพาะรายใหม่ และรายเดิมที่เคยมีเลขแล้ว — รายที่ย้ายมาจาก Express โดยไม่มีเลข (เช่น ต่างประเทศ) ยังแก้ไขได้
 */
async function checkTax(db: Db, companyId: string, taxId: string | null, branch: string | null, prevTaxId?: string | null) {
  const issues: Array<{ field: string; message: string }> = [];
  if (taxId) { const c = checkTaxId(taxId); if (!c.ok) issues.push({ field: 'tax_id', message: c.error! }); }
  else if (prevTaxId !== null && (await companySettings(db, companyId))['gen.allow_blank_party_tax_id'] === false)
    issues.push({ field: 'tax_id', message: 'ป้อนเลขประจำตัวผู้เสียภาษี — ถ้าคู่ค้าไม่มีเลข (เช่น ต่างประเทศ) ให้ติ๊ก "ยอมให้เลขผู้เสียภาษีว่างได้" ที่ เริ่มระบบ › ค่าเริ่มต้นแต่ละระบบ › เรื่องทั่วไป' });
  if (branch && !/^\d{1,5}$/.test(branch)) issues.push({ field: 'tax_branch_no', message: 'สาขา# เป็นตัวเลขไม่เกิน 5 หลัก (สำนักงานใหญ่ = 00000)' });
  if (issues.length) throw badRequest(issues[0]!.message, issues);
  return { tax_id: taxId ? taxId.replace(/[\s-]/g, '') : null, tax_branch_no: branch ? branch.padStart(5, '0') : null };
}

/**
 * เลขผู้เสียภาษีซ้ำ (ข้อกำหนดเจ้าของ 30/10/2569): เลข + สาขาเดียวกันในลูกค้า (หรือผู้จำหน่าย) ที่ยังใช้อยู่ = ห้าม
 * กรณีอื่นแค่เตือน — เลขเดียวกันคนละสาขา, ซ้ำกับรายการที่เลิกใช้แล้ว, คู่ค้าที่เป็นทั้งลูกค้าและผู้จำหน่าย
 * ตรวจเฉพาะตอนเพิ่มใหม่หรือเปลี่ยนเลข/สาขา — ข้อมูลเดิมที่ซ้ำอยู่แล้ว (เช่น ย้ายจาก Express) ยังแก้ช่องอื่นได้
 */
async function checkTaxDup(db: Db, companyId: string, kind: 'C' | 'S', id: string | null, tax: { tax_id: string | null; tax_branch_no: string | null },
  prev?: { tax_id: string | null; tax_branch_no: string | null }): Promise<string[]> {
  if (!tax.tax_id) return [];
  const br = tax.tax_branch_no ?? '00000';
  if (prev && prev.tax_id === tax.tax_id && (prev.tax_branch_no ?? '00000') === br) return [];
  const [tbl, other, who, otherWho] = kind === 'C' ? ['md_customer', 'md_supplier', 'ลูกค้า', 'ผู้จำหน่าย'] as const : ['md_supplier', 'md_customer', 'ผู้จำหน่าย', 'ลูกค้า'] as const;
  const same = await db.selectFrom(tbl).select(['id', 'code', 'name', 'status', 'tax_branch_no']).where('company_id', '=', companyId).where('deleted_at', 'is', null)
    .where('tax_id', '=', tax.tax_id).where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').orderBy('code').execute();
  const brOf = (x: { tax_branch_no: string | null }) => x.tax_branch_no ?? '00000';
  const hit = same.find((x) => brOf(x) === br && x.status !== 'I');
  if (hit) throw conflict(`เลขผู้เสียภาษี ${tax.tax_id} สาขา ${br} ใช้กับ${who} ${hit.code} ${hit.name} แล้ว — ถ้าเป็นรายเดียวกันให้ใช้รหัสเดิม ถ้าเป็นคนละสาขาให้ใส่เลขสาขาให้ถูกต้อง (สำนักงานใหญ่ = 00000)`);
  const warn: string[] = [];
  const off = same.filter((x) => brOf(x) === br);
  if (off.length) warn.push(`เลขผู้เสียภาษีและสาขาเดียวกับ${who}ที่เลิกใช้แล้ว: ${off.map((x) => x.code).join(', ')}`);
  const oth = same.filter((x) => brOf(x) !== br);
  if (oth.length) warn.push(`เลขผู้เสียภาษีเดียวกันมีอยู่ที่สาขาอื่น: ${oth.map((x) => `${x.code} (สาขา ${brOf(x)})`).join(', ')} — ตรวจว่าเลขสาขาถูกต้อง`);
  const cross = await db.selectFrom(other).select(['code']).where('company_id', '=', companyId).where('deleted_at', 'is', null).where('tax_id', '=', tax.tax_id).orderBy('code').limit(5).execute();
  if (cross.length) warn.push(`เลขผู้เสียภาษีนี้เป็น${otherWho}ด้วย: ${cross.map((x) => x.code).join(', ')} (ใช้ได้ ถ้าเป็นคู่ค้าที่ทั้งซื้อและขาย)`);
  return warn;
}

/** บัญชีลูกหนี้/เจ้าหนี้ต้องเป็นบัญชีย่อยของบริษัทนี้ */
export async function checkAccount(db: Db, companyId: string, id: string | null | undefined, field: string) {
  if (!id) return null;
  const acc = await db.selectFrom('gl_account').select(['account_no', 'is_control']).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!acc) throw badRequest('ไม่พบบัญชีนี้ในผังบัญชี', [{ field, message: 'ไม่พบบัญชี' }]);
  if (acc.is_control) throw badRequest(`บัญชี ${acc.account_no} เป็นบัญชีคุม ให้ใช้บัญชีย่อย`, [{ field, message: 'ต้องเป็นบัญชีย่อย' }]);
  return id;
}

/** บิลค้างชำระจาก v_ar_outstanding / v_ap_outstanding (view ไม่อยู่ในชนิดของ Kysely จึงใช้ SQL ตรง) */
interface Bill { header_id: string; doc_class: string; doc_no: string; doc_date: string; due_date: string | null; amount: string; outstanding: string }
async function outstandingBills(db: Db, side: 'AR' | 'AP', companyId: string, partyId: string) {
  const q = side === 'AR'
    ? sql<Bill>`SELECT header_id, doc_class, doc_no, doc_date, due_date, amount, outstanding FROM v_ar_outstanding WHERE company_id = ${companyId} AND customer_id = ${partyId} AND outstanding <> 0 ORDER BY due_date, doc_no`
    : sql<Bill>`SELECT header_id, doc_class, doc_no, doc_date, due_date, amount, outstanding FROM v_ap_outstanding WHERE company_id = ${companyId} AND supplier_id = ${partyId} AND outstanding <> 0 ORDER BY due_date, doc_no`;
  return (await q.execute(db)).rows;
}

const contactBody = z.object({ name: z.string().trim().min(1, 'ป้อนชื่อผู้ติดต่อ').max(120), position: str(60), phone: str(60), email: str(120), is_primary: z.boolean().default(false) });
async function saveContacts(db: Db, a: AuthContext & { companyId: string }, type: 'C' | 'S', partyId: string, rows: z.infer<typeof contactBody>[]) {
  await db.updateTable('md_party_contact').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('party_type', '=', type).where('party_id', '=', partyId).where('deleted_at', 'is', null).execute();
  if (rows.length) await db.insertInto('md_party_contact').values(rows.map((r, i) => ({ company_id: a.companyId, party_type: type, party_id: partyId, line_no: i + 1, ...r, created_by: a.userId }))).execute();
}
const contactsOf = (db: Db, companyId: string, type: 'C' | 'S', id: string) =>
  db.selectFrom('md_party_contact').select(['name', 'position', 'phone', 'email', 'is_primary']).where('company_id', '=', companyId).where('party_type', '=', type).where('party_id', '=', id).where('deleted_at', 'is', null).orderBy('line_no').execute();

/**
 * ภาษาเอกสารที่พิมพ์ให้คู่ค้ารายนี้ (HANDOFF 210): th / en · '' หรือ null = ตามแบบฟอร์ม
 * ไม่ส่งช่องนี้ (เช่น นำเข้า Excel ที่ไม่มีคอลัมน์นี้) = คงค่าเดิม
 */
const docLang = z.enum(['', 'th', 'en'], { errorMap: () => ({ message: 'ภาษาเอกสารเลือก ภาษาไทย / English / ตามแบบฟอร์ม' }) }).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
/** ลูกค้า (S-AR-01) และผู้จำหน่าย (S-AP-01) — คู่มือบทที่ 7 */
export function partyRoutes(app: FastifyInstance, db: Db) {
  /* ---------------------------------------------------------------- ลูกค้า */
  const customerBody = z.object({
    code: z.string().trim().min(1, 'ป้อนรหัสลูกค้า').max(20), title: str(30), name: z.string().trim().min(1, 'ป้อนชื่อลูกค้า').max(120), name_en: str(120), doc_lang: docLang,
    address_1: str(100), address_2: str(100), address_3: str(100), zip_code: str(10), ...addrShape, phone: str(60), email: str(120), contact: str(60), remark: str(2000),
    status: z.enum(['A', 'I']).default('A'), on_hold: z.boolean().default(false), on_hold_reason: str(200), tax_id: str(20), tax_branch_no: str(5), customer_type: str(4), ar_account_id: uuid.nullable().optional(),
    salesperson_id: uuid.nullable().optional(), sales_area_code: str(10), ship_via_code: str(10), credit_days: num, payment_terms: str(60),
    price_level: z.enum(['', '0', '1', '2', '3', '4', '5']).nullable().optional().transform((v) => v || null), price_type: z.enum(['', '0', '1', '2']).nullable().optional().transform((v) => v || null), discount_text: str(20), credit_limit: num,
    wht_form: str(4), wht_rate: num, wht_category: str(4), wht_condition: z.enum(['', '1', '2', '3']).nullable().optional().transform((v) => v || null), default_ship_to: str(10),
    ship_tos: z.array(z.object({ code: z.string().trim().min(1, 'ป้อนรหัสสถานที่ส่ง').max(10), address_1: str(100), address_2: str(100), address_3: str(100), zip_code: str(10), ...addrShape, phone: str(60), contact: str(60), branch_no: str(5) })).max(200).default([]),
    // สาขาของลูกค้า (เจ้าของ 18/11/2569) — Bill to ออกใบกำกับในนามสาขา · สำนักงานใหญ่/สาขาตามแฟ้มลูกค้า = ที่อยู่ในแฟ้มลูกค้า
    branches: branchRows,
    contacts: z.array(contactBody).max(50).default([]),
  });

  app.get('/api/v1/customers', async (req) => {
    const a = requireCompany(req);
    // open=1: เฉพาะรายที่มีบิลค้างชำระ (หน้าจอรับชำระหนี้/ใบวางบิล — ข้อกำหนดเจ้าของ 31/10/2569) + จำนวนบิลค้าง
    const q = parse(z.object({ q: z.string().optional(), open: z.enum(['1']).optional(), status: z.enum(['A', 'I', 'all']).default('A'), limit: listLimit(req, 1000, 200), offset: z.coerce.number().int().min(0).default(0) }), req.query);
    let s = db.selectFrom('md_customer as c').leftJoin('md_salesperson as sp', 'sp.id', 'c.salesperson_id')
      .select(['c.id', 'c.code', 'c.title', 'c.name', 'c.tax_id', 'c.tax_branch_no', 'c.phone', 'c.contact', 'c.credit_days', 'c.credit_limit', 'c.status', 'c.on_hold', 'c.on_hold_reason', 'sp.code as salesperson_code',
        sql<string>`(SELECT coalesce(sum(o.outstanding), 0) FROM v_ar_outstanding o WHERE o.customer_id = c.id)`.as('balance'),
        sql<number>`(SELECT count(*) FROM v_ar_outstanding o WHERE o.customer_id = c.id AND o.outstanding <> 0)::int`.as('open_count')])
      .where('c.company_id', '=', a.companyId).where('c.deleted_at', 'is', null);
    if (q.open) s = s.where(sql<boolean>`EXISTS (SELECT 1 FROM v_ar_outstanding o WHERE o.customer_id = c.id AND o.outstanding <> 0)`);
    if (q.status !== 'all') s = s.where('c.status', '=', q.status);
    if (q.q?.trim()) { const like = `%${q.q.trim()}%`; s = s.where((eb) => eb.or([eb('c.code', 'ilike', like), eb('c.name', 'ilike', like), eb('c.tax_id', 'ilike', like.replace(/-/g, '')), eb('c.phone', 'ilike', like), eb('c.contact', 'ilike', like)])); }
    const total = await s.clearSelect().select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow();
    return { total: Number(total.n), rows: await s.orderBy('c.code').limit(q.limit).offset(q.offset).execute() };
  });

  /**
   * ตารางสะสมยอดเงินรายงวด (คู่มือ S-AR-01/S-AP-01 แท็บงวด 1–24) — คำนวณสดจากเอกสาร ยอดรวม VAT
   * + ยอดต้นปี (ลูกหนี้/เจ้าหนี้ยกมา) + เช็คที่ยังไม่ผ่านบัญชี
   */
  /** ที่อยู่สำหรับพิมพ์จ่าหน้าซอง/สติ๊กเกอร์ (S-MF-03) ตามคำค้นและสถานะเดียวกับหน้ารายการ */
  for (const [path, tbl] of [['customers', 'md_customer'], ['suppliers', 'md_supplier']] as const) {
    app.get(`/api/v1/${path}-labels`, async (req) => {
      const a = requireCompany(req);
      const q = parse(z.object({ q: z.string().optional(), status: z.enum(['A', 'I', 'all']).default('A'), ids: z.string().optional() }), req.query);
      const like = q.q?.trim() ? `%${q.q.trim()}%` : null;
      const ids = q.ids?.split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x));
      return (await sql`SELECT id, code, title, name, address_1, address_2, address_3, zip_code, phone, contact FROM ${sql.table(tbl)}
          WHERE company_id = ${a.companyId} AND deleted_at IS NULL ${q.status !== 'all' ? sql`AND status = ${q.status}` : sql``}
            ${like ? sql`AND (code ILIKE ${like} OR name ILIKE ${like} OR contact ILIKE ${like} OR phone ILIKE ${like})` : sql``} ${ids?.length ? sql`AND id IN (${sql.join(ids)})` : sql``}
          ORDER BY code LIMIT 2000`.execute(db)).rows;
    });
  }

  for (const [path, mod] of [['customers', 'AR'], ['suppliers', 'AP']] as const) {
    app.get(`/api/v1/${path}/:id/activity`, async (req) => {
      const a = requireCompany(req);
      const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
      const q = parse(z.object({ fiscal_year_id: z.string().uuid().optional() }), req.query);
      const tbl = mod === 'AR' ? 'md_customer' : 'md_supplier';
      const party = await db.selectFrom(tbl).select('id').where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!party) throw notFound(mod === 'AR' ? 'ลูกค้า' : 'ผู้จำหน่าย');
      const years = await db.selectFrom('gl_fiscal_year').select(['id', 'code', 'start_date', 'end_date', 'status']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).orderBy('start_date', 'desc').execute();
      const today = new Date().toISOString().slice(0, 10);
      const fy = years.find((y) => y.id === q.fiscal_year_id) ?? years.find((y) => String(y.start_date).slice(0, 10) <= today && String(y.end_date).slice(0, 10) >= today) ?? years.find((y) => y.status !== 'C') ?? years[0];
      const col = mod === 'AR' ? 'customer_id' : 'supplier_id';
      // คอลัมน์: AR ขายสด ขายเชื่อ เพิ่มหนี้ ลดหนี้ รับชำระ · AP ซื้อสด ซื้อเชื่อ เพิ่มหนี้ ลดหนี้ จ่ายชำระ
      const [cash, credit, dn, cn, pay] = mod === 'AR' ? ['HS', 'IV', 'DR', 'CN', 'RE'] : ['HP', 'RR', 'CP', 'DN', 'PS'];
      const periods = fy ? (await sql<{ period_no: number; start_date: string; end_date: string; cash: string; credit: string; debit_note: string; credit_note: string; settled: string }>`
        SELECT p.period_no, p.start_date, p.end_date,
               coalesce(sum(h.net_amount) FILTER (WHERE h.doc_class = ${cash}), 0) AS cash, coalesce(sum(h.net_amount) FILTER (WHERE h.doc_class = ${credit}), 0) AS credit,
               coalesce(sum(h.net_amount) FILTER (WHERE h.doc_class = ${dn}), 0) AS debit_note, coalesce(sum(h.net_amount) FILTER (WHERE h.doc_class = ${cn}), 0) AS credit_note,
               coalesce(sum(h.net_amount) FILTER (WHERE h.doc_class = ${pay}), 0) AS settled
          FROM gl_period p LEFT JOIN doc_header h ON h.company_id = p.company_id AND h.${sql.ref(col)} = ${id} AND h.doc_status <> 'C' AND h.deleted_at IS NULL AND NOT h.is_opening
               AND h.doc_class IN (${cash}, ${credit}, ${dn}, ${cn}, ${pay}) AND h.doc_date BETWEEN p.start_date AND p.end_date
         WHERE p.fiscal_year_id = ${fy.id} AND p.deleted_at IS NULL GROUP BY p.period_no, p.start_date, p.end_date ORDER BY p.period_no`.execute(db)).rows : [];
      const opening = (await sql<{ v: string }>`SELECT coalesce(sum(o.outstanding), 0) AS v FROM ${sql.table(mod === 'AR' ? 'v_ar_outstanding' : 'v_ap_outstanding')} o JOIN doc_header h ON h.id = o.header_id
          WHERE o.company_id = ${a.companyId} AND o.${sql.ref(col)} = ${id} AND h.is_opening`.execute(db)).rows[0]!.v;
      const openingTotal = (await sql<{ v: string }>`SELECT coalesce(sum(net_amount), 0) AS v FROM doc_header WHERE company_id = ${a.companyId} AND ${sql.ref(col)} = ${id} AND is_opening AND doc_status <> 'C' AND deleted_at IS NULL`.execute(db)).rows[0]!.v;
      const cheques = await db.selectFrom('fin_cheque as c').leftJoin('md_bank as b', 'b.id', 'c.bank_id')
        .select(['c.id', 'c.cheque_date', 'c.cheque_no', 'b.code as bank_code', 'b.short_th as bank_name', 'c.amount', 'c.remaining_amount', 'c.status', 'c.instrument'])
        .where('c.company_id', '=', a.companyId).where(`c.${col}`, '=', id).where('c.deleted_at', 'is', null).where('c.pass_date', 'is', null).where('c.status', '=', '00')
        .orderBy('c.cheque_date').execute();
      return { fiscal_years: years.map((y) => ({ id: y.id, code: y.code, start_date: y.start_date })), fiscal_year_id: fy?.id ?? null, periods, opening_total: openingTotal, opening_outstanding: opening,
        cheques, cheque_total: cheques.reduce((t, c) => t.plus(d(c.amount)), ZERO).toFixed(2) };
    });
  }

  app.get('/api/v1/customers/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const c = await db.selectFrom('md_customer').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!c) throw notFound('ลูกค้า');
    const ship_tos = await db.selectFrom('md_customer_ship_to').select(['id', 'code', 'address_1', 'address_2', 'address_3', 'zip_code', ...ADDR_COLS, 'phone', 'contact', 'branch_no']).where('company_id', '=', a.companyId).where('customer_id', '=', id).where('deleted_at', 'is', null).orderBy('code').execute();
    const bills = await outstandingBills(db, 'AR', a.companyId, id);
    const last = await db.selectFrom('doc_header').select(sql<string | null>`max(doc_date)`.as('d')).where('company_id', '=', a.companyId).where('customer_id', '=', id).where('doc_class', '=', 'IV').where('doc_status', '<>', 'C').where('deleted_at', 'is', null).executeTakeFirst();
    const branches = await db.selectFrom('md_customer_branch').select(['branch_no', 'name', 'address_1', 'address_2', 'address_3', 'zip_code', ...ADDR_COLS, 'phone', 'contact']).where('company_id', '=', a.companyId).where('customer_id', '=', id).where('deleted_at', 'is', null).orderBy('branch_no').execute();
    return { ...c, tax_branches: await taxBranchesOf(db, a.companyId, 'customer_id', id, c.tax_branch_no), ship_tos, branches, contacts: await contactsOf(db, a.companyId, 'C', id), outstanding_bills: bills, balance: bills.reduce((t, b) => t.plus(d(b.outstanding)), ZERO).toFixed(2), last_invoice_date: last?.d ?? null };
  });

  /**
   * เปลี่ยนรหัสลูกค้า/ผู้จำหน่าย (เจ้าของ 10/12/2569 "แก้ไขรหัสลูกค้า หรือเจ้าหนี้ได้ … ให้แก้เอกสารอื่นๆด้วย แต่ต้องไม่ไปทับกับที่มีอยู่เดิม")
   * เอกสาร ใบสำคัญ เช็ค ภาษี ยอดค้าง รายงาน และโปรแกรมที่เชื่อม อ้างคู่ค้าด้วย id ทั้งหมด (ตรวจ 10/12/2569 — ไม่มีตารางใดเก็บสำเนารหัส
   * มีแต่ชื่อ/ที่อยู่/เลขผู้เสียภาษีแบบ snapshot) → แก้แถวเดียวในทะเบียน เอกสารเดิมทุกใบแสดงรหัสใหม่ทันที ไม่ต้องลบแล้วคีย์ใหม่
   * กติกา: รหัสใหม่ห้ามซ้ำกับรายอื่นที่ยังไม่ถูกลบ (unique index ไม่รวมแถวที่ลบแล้ว) · รหัสที่โปรแกรมที่เชื่อมค้นด้วยรหัส (linkedCustomerCode) เปลี่ยนไม่ได้
   * บันทึก sys_activity_log: EDIT + detail.code_from / code_to
   */
  function codeChange(kind: 'C' | 'S', from: string | undefined, to: string): { code_from: string; code_to: string } | Record<string, never> {
    if (from === undefined || from === to) return {};
    const why = kind === 'C' ? linkedCustomerCode(from) : null;
    if (why) throw badRequest(`รหัส ${from} เป็น${why} — ถ้าเปลี่ยน โปรแกรมนั้นจะหาลูกค้ารายนี้ไม่เจอแล้วสร้างลูกค้าซ้ำ จึงเปลี่ยนรหัสนี้ไม่ได้ · ใส่รหัสเดิม ${from} กลับ แล้วแก้ชื่อ ที่อยู่ หรือช่องอื่นได้ตามปกติ`, [{ field: 'code', message: `ใช้รหัสเดิม ${from}` }]);
    return { code_from: from, code_to: to };
  }
  async function checkCodeFree(companyId: string, kind: 'C' | 'S', id: string | null, code: string, prevCode: string | undefined) {
    const tbl = kind === 'C' ? 'md_customer' : 'md_supplier', who = kind === 'C' ? 'ลูกค้า' : 'ผู้จำหน่าย';
    const dup = await db.selectFrom(tbl).select(['id', 'name', 'status']).where('company_id', '=', companyId).where('code', '=', code).where('deleted_at', 'is', null).executeTakeFirst();
    if (!dup || dup.id === id) return;
    const keep = prevCode !== undefined ? ` (รหัสเดิม ${prevCode} ยังไม่เปลี่ยน)` : '';
    throw new AppError(409, 'CONFLICT', `รหัส${who} ${code} ใช้กับ${who} ${dup.name}${dup.status === 'I' ? ' (เลิกใช้อยู่)' : ''} อยู่แล้ว — ใส่รหัสอื่นที่ยังไม่มีในทะเบียน${who}${keep}`, [{ field: 'code', message: 'รหัสนี้มีอยู่แล้ว' }]);
  }

  async function saveCustomer(a: AuthContext & { companyId: string }, id: string | null, b: z.infer<typeof customerBody>) {
    const prev = id ? await db.selectFrom('md_customer').select(['code', 'tax_id', 'tax_branch_no']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const recode = codeChange('C', prev?.code, b.code);
    await checkCodeFree(a.companyId, 'C', id, b.code, prev?.code);
    const tax = await checkTax(db, a.companyId, b.tax_id, b.tax_branch_no, prev ? prev.tax_id : undefined);
    const warnings = await checkTaxDup(db, a.companyId, 'C', id, tax, prev);
    await checkAccount(db, a.companyId, b.ar_account_id, 'ar_account_id');
    if (b.salesperson_id && !(await db.selectFrom('md_salesperson').select('id').where('id', '=', b.salesperson_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst())) throw badRequest('ไม่พบพนักงานขายนี้');
    if (b.wht_rate !== null && (b.wht_rate < 0 || b.wht_rate > 100)) throw badRequest('อัตราภาษีที่หักต้องอยู่ระหว่าง 0–100%', [{ field: 'wht_rate', message: '0–100' }]);
    const codes = new Set<string>();
    for (const s of b.ship_tos) { if (codes.has(s.code)) throw badRequest(`รหัสสถานที่ส่ง ${s.code} ซ้ำ`); codes.add(s.code); }
    if (b.default_ship_to && !codes.has(b.default_ship_to)) throw badRequest(`สถานที่ส่งประจำ ${b.default_ship_to} ไม่อยู่ในรายการสถานที่ส่งสินค้า`);
    const master = b.tax_branch_no || '00000', brs = new Set<string>([master]);
    for (const r of b.branches) {
      if (r.branch_no === master) throw badRequest(`สาขา ${r.branch_no} คือที่อยู่ในแฟ้มลูกค้านี้อยู่แล้ว (สาขาตามแฟ้มลูกค้า) — ลบแถวนี้ หรือเปลี่ยนเลขที่สาขา`, [{ field: 'branches', message: 'สาขาซ้ำกับแฟ้มลูกค้า' }]);
      if (brs.has(r.branch_no)) throw badRequest(`เลขที่สาขา ${r.branch_no} ซ้ำ`, [{ field: 'branches', message: 'ซ้ำ' }]);
      brs.add(r.branch_no);
    }
    for (const s of b.ship_tos) if (s.branch_no && !brs.has(s.branch_no)) throw badRequest(`สถานที่ส่ง ${s.code}: ไม่มีสาขา ${s.branch_no} ในแท็บสาขา — เพิ่มสาขาก่อน หรือเว้นว่าง (ใช้ได้ทุกสาขา)`, [{ field: 'ship_tos', message: 'ไม่มีสาขานี้' }]);
    const { ship_tos, contacts, branches, ...h } = b;
    const row = { ...h, ...tax, ar_account_id: b.ar_account_id ?? null, salesperson_id: b.salesperson_id ?? null, credit_limit: b.credit_limit === null ? null : d(b.credit_limit).toFixed(2), wht_rate: b.wht_rate === null ? null : String(b.wht_rate), inactive_date: b.status === 'I' ? sql`COALESCE(inactive_date, CURRENT_DATE)` as never : null };
    return db.transaction().execute(async (tx) => {
      let cid = id;
      let before: unknown = null;
      if (id) {
        before = await tx.selectFrom('md_customer').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!before) throw notFound('ลูกค้า');
        await tx.updateTable('md_customer').set({ ...row, updated_by: a.userId }).where('id', '=', id).execute();
      } else {
        cid = (await tx.insertInto('md_customer').values({ ...row, inactive_date: b.status === 'I' ? sql`CURRENT_DATE` as never : null, company_id: a.companyId, created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
      }
      await tx.updateTable('md_customer_ship_to').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('customer_id', '=', cid!).where('deleted_at', 'is', null).execute();
      if (ship_tos.length) await tx.insertInto('md_customer_ship_to').values(ship_tos.map((s) => ({ ...s, company_id: a.companyId, customer_id: cid!, created_by: a.userId }))).execute();
      await tx.updateTable('md_customer_branch').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('customer_id', '=', cid!).where('deleted_at', 'is', null).execute();
      if (branches.length) await tx.insertInto('md_customer_branch').values(branches.map((r) => ({ ...r, company_id: a.companyId, customer_id: cid!, created_by: a.userId }))).execute();
      await saveContacts(tx, a, 'C', cid!, contacts);
      await logActivity(tx, a, { module: 'AR', action: id ? 'EDIT' : 'ADD', docNo: b.code, table: 'md_customer', rowId: cid, detail: id ? { before, ...recode } : undefined });
      return { id: cid, warnings, ...recode };
    });
  }
  registerMasterSaver(app, 'customer', { body: customerBody, save: saveCustomer as never });   // นำเข้า Excel (HANDOFF 173)
  app.post('/api/v1/customers', async (req) => saveCustomer(requireCompany(req), null, parse(customerBody, req.body)));
  app.put('/api/v1/customers/:id', async (req) => saveCustomer(requireCompany(req), parse(z.object({ id: uuid }), req.params).id, parse(customerBody, req.body)));
  app.delete('/api/v1/customers/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const c = await db.selectFrom('md_customer').select(['code']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!c) throw notFound('ลูกค้า');
    const used = await db.selectFrom('doc_header').select('id').where('company_id', '=', a.companyId).where('customer_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (used) throw badRequest(`ลูกค้า ${c.code} มีเอกสารแล้ว ลบไม่ได้ — เปลี่ยนสถานะเป็นเลิกใช้แทน`);
    await db.updateTable('md_customer').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
    await logActivity(db, a, { module: 'AR', action: 'DELETE', docNo: c.code, table: 'md_customer', rowId: id });
    return { ok: true };
  });

  /* ---------------------------------------------------------------- ผู้จำหน่าย */
  const supplierBody = z.object({
    code: z.string().trim().min(1, 'ป้อนรหัสผู้จำหน่าย').max(20), title: str(30), name: z.string().trim().min(1, 'ป้อนชื่อผู้จำหน่าย').max(120), name_en: str(120), doc_lang: docLang,
    address_1: str(100), address_2: str(100), address_3: str(100), zip_code: str(10), ...addrShape, phone: str(60), email: str(120), contact: str(60), remark: str(2000),
    status: z.enum(['A', 'I']).default('A'), on_hold: z.boolean().default(false), on_hold_reason: str(200), tax_id: str(20), tax_branch_no: str(5), supplier_type: str(4), ap_account_id: uuid.nullable().optional(),
    price_type: z.enum(['', '0', '1', '2']).nullable().optional().transform((v) => v || null), vat_rate: num, ship_via_code: str(10), credit_days: num, payment_terms: str(60), discount_text: str(20), credit_limit: num,
    wht_form: str(4), wht_income_desc: str(60), wht_rate: num, wht_condition: z.enum(['', '1', '2', '3']).nullable().optional().transform((v) => v || null),
    banks: z.array(z.object({ bank_code: z.string().trim().min(1, 'เลือกธนาคาร').max(10), branch: str(60), account_no: z.string().trim().min(1, 'ป้อนเลขที่บัญชี').max(20), account_name: str(120), is_default: z.boolean().default(false) })).max(20).default([]),
    contacts: z.array(contactBody).max(50).default([]),
    /** สาขาของผู้จำหน่าย (เจ้าของ 19/11/2569) — เลขผู้เสียภาษีเดียวกันคนละสาขาอยู่ในเจ้าหนี้รายเดียว */
    branches: branchRows,
    /** เพิ่มจากหน้าต่างอ่านบิลด้วย AI (เจ้าของ 19/11/2569) — ห้ามซ้ำเข้มกว่าปกติ: เลข+สาขาเดียวกับผู้จำหน่ายที่เลิกใช้ก็ไม่ให้เพิ่ม (ให้เปิดใช้รหัสเดิม) */
    from_bill: z.boolean().optional(),
  });

  /** รหัสผู้จำหน่ายถัดไปตามแบบที่บริษัทใช้มากที่สุด (เช่น S015 → S016) — ค่าเริ่มต้นของแบบฟอร์ม แก้ได้ */
  app.get('/api/v1/suppliers/next-code', async (req) => {
    const a = requireCompany(req);
    const rows = await db.selectFrom('md_supplier').select('code').where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
    return { code: nextCode(rows.map((r) => r.code), 'S001') };
  });

  app.get('/api/v1/suppliers', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ q: z.string().optional(), open: z.enum(['1']).optional(), status: z.enum(['A', 'I', 'all']).default('A'), limit: listLimit(req, 1000, 200), offset: z.coerce.number().int().min(0).default(0) }), req.query);
    let s = db.selectFrom('md_supplier as s')
      .select(['s.id', 's.code', 's.title', 's.name', 's.tax_id', 's.tax_branch_no', 's.phone', 's.contact', 's.credit_days', 's.credit_limit', 's.status', 's.on_hold', 's.on_hold_reason', 's.wht_form',
        sql<string>`(SELECT coalesce(sum(o.outstanding), 0) FROM v_ap_outstanding o WHERE o.supplier_id = s.id)`.as('balance'),
        sql<number>`(SELECT count(*) FROM v_ap_outstanding o WHERE o.supplier_id = s.id AND o.outstanding <> 0)::int`.as('open_count')])
      .where('s.company_id', '=', a.companyId).where('s.deleted_at', 'is', null);
    if (q.open) s = s.where(sql<boolean>`EXISTS (SELECT 1 FROM v_ap_outstanding o WHERE o.supplier_id = s.id AND o.outstanding <> 0)`);
    if (q.status !== 'all') s = s.where('s.status', '=', q.status);
    if (q.q?.trim()) { const like = `%${q.q.trim()}%`; s = s.where((eb) => eb.or([eb('s.code', 'ilike', like), eb('s.name', 'ilike', like), eb('s.tax_id', 'ilike', like.replace(/-/g, '')), eb('s.phone', 'ilike', like), eb('s.contact', 'ilike', like)])); }
    const total = await s.clearSelect().select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow();
    return { total: Number(total.n), rows: await s.orderBy('s.code').limit(q.limit).offset(q.offset).execute() };
  });

  app.get('/api/v1/suppliers/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const s = await db.selectFrom('md_supplier').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s) throw notFound('ผู้จำหน่าย');
    const banks = await db.selectFrom('md_supplier_bank').select(['bank_code', 'branch', 'account_no', 'account_name', 'is_default']).where('company_id', '=', a.companyId).where('supplier_id', '=', id).where('deleted_at', 'is', null).orderBy('line_no').execute();
    const bills = await outstandingBills(db, 'AP', a.companyId, id);
    const last = await db.selectFrom('doc_header').select(sql<string | null>`max(doc_date)`.as('d')).where('company_id', '=', a.companyId).where('supplier_id', '=', id).where('doc_class', '=', 'RR').where('doc_status', '<>', 'C').where('deleted_at', 'is', null).executeTakeFirst();
    const branches = await db.selectFrom('md_supplier_branch').select(['branch_no', 'name', 'address_1', 'address_2', 'address_3', 'zip_code', ...ADDR_COLS, 'phone', 'contact']).where('company_id', '=', a.companyId).where('supplier_id', '=', id).where('deleted_at', 'is', null).orderBy('branch_no').execute();
    return { ...s, tax_branches: [...new Set([...(await taxBranchesOf(db, a.companyId, 'supplier_id', id, s.tax_branch_no)), ...branches.map((x) => x.branch_no)])].sort(), branches, banks, contacts: await contactsOf(db, a.companyId, 'S', id), outstanding_bills: bills, balance: bills.reduce((t, b) => t.plus(d(b.outstanding)), ZERO).toFixed(2), last_bill_date: last?.d ?? null };
  });

  async function saveSupplier(a: AuthContext & { companyId: string }, id: string | null, b: z.infer<typeof supplierBody>) {
    const prev = id ? await db.selectFrom('md_supplier').select(['code', 'tax_id', 'tax_branch_no']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const recode = codeChange('S', prev?.code, b.code);
    await checkCodeFree(a.companyId, 'S', id, b.code, prev?.code);
    const tax = await checkTax(db, a.companyId, b.tax_id, b.tax_branch_no, prev ? prev.tax_id : undefined);
    // เลขผู้เสียภาษี = กุญแจของเจ้าหนี้ (เจ้าของ 19/11/2569): เพิ่มใหม่/เปลี่ยนเลขแล้วซ้ำกับผู้จำหน่ายรายอื่น (ทุกสาขา ทุกสถานะ) = ไม่ให้ — สาขาอื่นเพิ่มที่แท็บสาขาของรายเดิม
    // ข้อมูลเดิมที่ซ้ำอยู่แล้ว (ย้ายจากระบบเดิม) ยังแก้ช่องอื่นได้ · ไม่ใช้ unique index ในฐานข้อมูล (ดู HANDOFF 144)
    if (tax.tax_id && (!prev || prev.tax_id !== tax.tax_id)) {
      const owner = await db.selectFrom('md_supplier').select(['code', 'name', 'status', 'tax_branch_no']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('tax_id', '=', tax.tax_id)
        .where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').orderBy('code').executeTakeFirst();
      if (owner) throw conflict(`เลขผู้เสียภาษี ${tax.tax_id} เป็นของผู้จำหน่าย ${owner.code} ${owner.name}${owner.status === 'I' ? ' (เลิกใช้อยู่ — เปิดใช้รหัสเดิม)' : ''} แล้ว — ถ้าเป็นสาขาอื่นของรายเดียวกัน ให้เพิ่มสาขาที่แท็บ สาขา ของ ${owner.code} (ไม่สร้างเจ้าหนี้ซ้ำ)`);
    }
    checkBranchRows(tax.tax_branch_no, b.branches, 'ผู้จำหน่าย');
    const warnings = await checkTaxDup(db, a.companyId, 'S', id, tax, prev);
    await checkAccount(db, a.companyId, b.ap_account_id, 'ap_account_id');
    if (b.wht_rate !== null && (b.wht_rate < 0 || b.wht_rate > 100)) throw badRequest('อัตราภาษีที่หักต้องอยู่ระหว่าง 0–100%', [{ field: 'wht_rate', message: '0–100' }]);
    if (b.banks.filter((x) => x.is_default).length > 1) throw badRequest('บัญชีที่ใช้โอนเป็นประจำเลือกได้บัญชีเดียว');
    const { banks, contacts, branches, from_bill: fromBill, ...h } = b;
    const row = { ...h, ...tax, ap_account_id: b.ap_account_id ?? null, credit_limit: b.credit_limit === null ? null : d(b.credit_limit).toFixed(2), wht_rate: b.wht_rate === null ? null : String(b.wht_rate), vat_rate: b.vat_rate === null ? null : String(b.vat_rate), inactive_date: b.status === 'I' ? sql`COALESCE(inactive_date, CURRENT_DATE)` as never : null };
    return db.transaction().execute(async (tx) => {
      let sid = id;
      let before: unknown = null;
      if (id) {
        before = await tx.selectFrom('md_supplier').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!before) throw notFound('ผู้จำหน่าย');
        await tx.updateTable('md_supplier').set({ ...row, updated_by: a.userId }).where('id', '=', id).execute();
      } else {
        sid = (await tx.insertInto('md_supplier').values({ ...row, inactive_date: b.status === 'I' ? sql`CURRENT_DATE` as never : null, company_id: a.companyId, created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
      }
      await tx.updateTable('md_supplier_bank').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('supplier_id', '=', sid!).where('deleted_at', 'is', null).execute();
      if (banks.length) await tx.insertInto('md_supplier_bank').values(banks.map((x, i) => ({ ...x, line_no: i + 1, company_id: a.companyId, supplier_id: sid!, created_by: a.userId }))).execute();
      await saveContacts(tx, a, 'S', sid!, contacts);
      await tx.updateTable('md_supplier_branch').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('supplier_id', '=', sid!).where('deleted_at', 'is', null).execute();
      if (branches.length) await tx.insertInto('md_supplier_branch').values(branches.map((r) => ({ ...r, company_id: a.companyId, supplier_id: sid!, created_by: a.userId }))).execute();
      await logActivity(tx, a, { module: 'AP', action: id ? 'EDIT' : 'ADD', docNo: b.code, table: 'md_supplier', rowId: sid, detail: id ? { before, ...recode } : fromBill ? { from: 'AI_BILL', tax_id: tax.tax_id, tax_branch_no: tax.tax_branch_no } : undefined });
      return { id: sid, warnings, ...recode };
    });
  }
  registerMasterSaver(app, 'supplier', { body: supplierBody, save: saveSupplier as never });
  app.post('/api/v1/suppliers', async (req) => saveSupplier(requireCompany(req), null, parse(supplierBody, req.body)));
  /** เพิ่มสาขาให้ผู้จำหน่ายรายเดิม (หน้าต่างอ่านบิล: เลขผู้เสียภาษีเดียวกันคนละสาขา — เจ้าของ 19/11/2569) */
  app.post('/api/v1/suppliers/:id/branches', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const r = parse(branchRow, req.body);
    const s = await db.selectFrom('md_supplier').select(['code', 'tax_branch_no']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s) throw notFound('ผู้จำหน่าย');
    const have = await db.selectFrom('md_supplier_branch').select('branch_no').where('company_id', '=', a.companyId).where('supplier_id', '=', id).where('deleted_at', 'is', null).execute();
    if (have.some((x) => x.branch_no === r.branch_no) || (s.tax_branch_no || '00000') === r.branch_no) throw conflict(`ผู้จำหน่าย ${s.code} มีสาขา ${r.branch_no} อยู่แล้ว — ใช้สาขาเดิม`);
    return db.transaction().execute(async (tx) => {
      await tx.insertInto('md_supplier_branch').values({ ...r, company_id: a.companyId, supplier_id: id, created_by: a.userId }).execute();
      await logActivity(tx, a, { module: 'AP', action: 'EDIT', docNo: s.code, table: 'md_supplier', rowId: id, detail: { branch_added: r.branch_no, name: r.name } });
      return { ok: true, branch_no: r.branch_no };
    });
  });
  app.put('/api/v1/suppliers/:id', async (req) => saveSupplier(requireCompany(req), parse(z.object({ id: uuid }), req.params).id, parse(supplierBody, req.body)));
  app.delete('/api/v1/suppliers/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const s = await db.selectFrom('md_supplier').select(['code']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s) throw notFound('ผู้จำหน่าย');
    const used = await db.selectFrom('doc_header').select('id').where('company_id', '=', a.companyId).where('supplier_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (used) throw badRequest(`ผู้จำหน่าย ${s.code} มีเอกสารแล้ว ลบไม่ได้ — เปลี่ยนสถานะเป็นเลิกใช้แทน`);
    await db.updateTable('md_supplier').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
    await logActivity(db, a, { module: 'AP', action: 'DELETE', docNo: s.code, table: 'md_supplier', rowId: id });
    return { ok: true };
  });

  /* ---------------------------------------------------------------- พนักงานขาย (S-SO-01) */
  const slmBody = z.object({
    code: z.string().trim().min(1, 'ป้อนรหัสพนักงานขาย').max(20), name: z.string().trim().min(1, 'ป้อนชื่อพนักงานขาย').max(120), position: str(60), salesperson_type: str(4),
    sales_area_code: str(10), commission_rate: num, address: str(500), zip_code: str(10), ...addrShape, phone: str(60), tax_id: str(20), social_security_no: str(20), status: z.enum(['A', 'I']).default('A'),
    // ค่าคอมมิชชั่น (HANDOFF 230) · หน้าจอส่งช่องที่ไม่ได้เลือกเป็น '' (toForm) = ไม่ผูก — เดิมได้ "Invalid uuid" แก้พนักงานขายที่ไม่ได้ผูกพนักงาน/ผู้จำหน่ายไม่ได้
    salesperson_kind: z.enum(['E', 'P', 'C']).default('E'), employee_id: optId, supplier_id: optId, commission_scheme_id: optId,
    // บริษัทที่ทำเงินเดือนที่ WTS-HR (HANDOFF 254): รหัสพนักงานใน WTS-HR — ค่าคอมฯ ค้างจ่ายดึงเข้ารอบเงินเดือนของ WTS-HR
    hr_employee_code: z.string().trim().toUpperCase().max(20).nullable().optional(),
    fiscal_year_id: uuid.optional(), targets: z.array(z.object({ period_id: uuid, amount: num })).max(24).default([]),
  });
  /** เป้าการขาย 24 งวด นับจากต้นปีบัญชี (ปีที่เลือกหรือตามวันทำการ) */
  async function targetPeriods(a: AuthContext & { companyId: string }, fyId?: string) {
    const fy = fyId ? await db.selectFrom('gl_fiscal_year').select(['id', 'code', 'start_date']).where('id', '=', fyId).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst()
      : await fiscalYearOf(db, a.companyId, a.workDate ?? new Date().toISOString().slice(0, 10));
    if (!fy) return { fy: null, periods: [] };
    const periods = await db.selectFrom('gl_period').select(['id', 'period_no', 'start_date', 'end_date']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null)
      .where('start_date', '>=', fy.start_date).where('start_date', '<', addMonths(fy.start_date, 24)).orderBy('start_date').execute();
    return { fy, periods };
  }
  app.get('/api/v1/salespersons', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ status: z.enum(['A', 'I', 'all']).default('all') }), req.query);
    let s = db.selectFrom('md_salesperson as s').leftJoin('md_commission_scheme as cs', 'cs.id', 's.commission_scheme_id').select(['s.id', 's.code', 's.name', 's.position', 's.salesperson_type', 's.sales_area_code', 's.commission_rate', 's.phone', 's.status',
      's.salesperson_kind', 's.employee_id', 's.supplier_id', 's.commission_scheme_id', 's.hr_employee_code', 'cs.code as scheme_code', 'cs.name as scheme_name',
      sql<number>`(SELECT count(*) FROM md_customer c WHERE c.salesperson_id = s.id AND c.deleted_at IS NULL)`.as('customer_count')])
      .where('s.company_id', '=', a.companyId).where('s.deleted_at', 'is', null);
    if (q.status !== 'all') s = s.where('s.status', '=', q.status);
    return s.orderBy('s.code').execute();
  });
  app.get('/api/v1/salespersons/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const q = parse(z.object({ fiscal_year_id: uuid.optional() }), req.query);
    const s = await db.selectFrom('md_salesperson').selectAll().where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s) throw notFound('พนักงานขาย');
    const { fy, periods } = await targetPeriods(a, q.fiscal_year_id);
    const t = periods.length ? await db.selectFrom('md_sales_target').select(['period_id', 'target_amount']).where('company_id', '=', a.companyId).where('salesperson_id', '=', id).where('deleted_at', 'is', null).where('period_id', 'in', periods.map((p) => p.id)).execute() : [];
    const m = new Map(t.map((x) => [x.period_id, x.target_amount]));
    // ค่าคอมมิชชั่น (HANDOFF 230): พนักงาน/ผู้จำหน่ายที่ผูกไว้ (แสดงชื่อในช่องค้นหา)
    const emp = s.employee_id ? await db.selectFrom('pay_employee').select(['id', 'code', 'title', 'first_name', 'last_name']).where('id', '=', s.employee_id).where('company_id', '=', a.companyId).executeTakeFirst() : null;
    const sup = s.supplier_id ? await db.selectFrom('md_supplier').select(['id', 'code', 'name']).where('id', '=', s.supplier_id).where('company_id', '=', a.companyId).executeTakeFirst() : null;
    return { ...s, employee: emp ? { id: emp.id, code: emp.code, name: [emp.title, emp.first_name, emp.last_name].filter(Boolean).join(' ') } : null, supplier: sup ?? null,
      fiscal_year: fy, targets: periods.map((p, i) => ({ seq: i + 1, period_id: p.id, start_date: p.start_date, end_date: p.end_date, amount: d(m.get(p.id) ?? 0).toFixed(2) })) };
  });
  async function saveSlm(a: AuthContext & { companyId: string }, id: string | null, b: z.infer<typeof slmBody>) {
    const dup = await db.selectFrom('md_salesperson').select('id').where('company_id', '=', a.companyId).where('code', '=', b.code).where('deleted_at', 'is', null).executeTakeFirst();
    if (dup && dup.id !== id) throw conflict(`รหัสพนักงานขาย ${b.code} มีอยู่แล้ว`);
    if (b.tax_id) { const c = checkTaxId(b.tax_id); if (!c.ok) throw badRequest(c.error!, [{ field: 'tax_id', message: c.error! }]); }
    if (b.commission_rate !== null && (b.commission_rate < 0 || b.commission_rate > 100)) throw badRequest('อัตราค่าคอมฯ ต้องอยู่ระหว่าง 0–100%');
    await checkOwned(db, a.companyId, [{ table: 'pay_employee', id: b.employee_id, field: 'employee_id' }, { table: 'md_supplier', id: b.supplier_id, field: 'supplier_id' }, { table: 'md_commission_scheme', id: b.commission_scheme_id, field: 'commission_scheme_id' }]);
    // พนักงาน 1 คน / ผู้จำหน่าย 1 ราย ผูกพนักงานขายได้ 1 รหัส (ค่าคอมฯ ค้างจ่ายแยกตามคนได้ชัด)
    for (const [col, label] of [['employee_id', 'พนักงาน'], ['supplier_id', 'ผู้จำหน่าย']] as const) {
      const v = b[col];
      if (!v) continue;
      const other = await db.selectFrom('md_salesperson').select('code').where('company_id', '=', a.companyId).where(col, '=', v).where('deleted_at', 'is', null).where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').executeTakeFirst();
      if (other) throw badRequest(`${label}นี้ผูกกับพนักงานขาย ${other.code} อยู่แล้ว — เลือก${label}อื่น หรือเอาออกจาก ${other.code} ก่อน`, [{ field: col, message: `เลือก${label}อื่น` }]);
    }
    const hrCode = b.salesperson_kind === 'E' ? b.hr_employee_code || null : null;
    if (hrCode) {
      const other = await db.selectFrom('md_salesperson').select('code').where('company_id', '=', a.companyId).where('hr_employee_code', '=', hrCode).where('deleted_at', 'is', null).where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').executeTakeFirst();
      if (other) throw badRequest(`รหัสพนักงาน WTS-HR ${hrCode} ผูกกับพนักงานขาย ${other.code} อยู่แล้ว — ใช้รหัสอื่น หรือเอาออกจาก ${other.code} ก่อน`, [{ field: 'hr_employee_code', message: 'ใช้รหัสอื่น' }]);
    }
    const { periods } = await targetPeriods(a, b.fiscal_year_id);
    const allowed = new Set(periods.map((p) => p.id));
    if (b.targets.some((t) => !allowed.has(t.period_id))) throw badRequest('งวดของเป้าการขายไม่อยู่ใน 24 งวดของปีที่เลือก');
    const { targets, fiscal_year_id: _fy, ...h } = b;
    const row = { ...h, tax_id: b.tax_id ? b.tax_id.replace(/[\s-]/g, '') : null, commission_rate: b.commission_rate === null ? null : String(b.commission_rate),
      employee_id: b.employee_id || null, supplier_id: b.supplier_id || null, commission_scheme_id: b.commission_scheme_id || null, hr_employee_code: hrCode };
    return db.transaction().execute(async (tx) => {
      let sid = id;
      if (id) {
        const r = await tx.updateTable('md_salesperson').set({ ...row, updated_by: a.userId }).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw notFound('พนักงานขาย');
      } else sid = (await tx.insertInto('md_salesperson').values({ ...row, company_id: a.companyId, created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
      if (periods.length) {
        await tx.updateTable('md_sales_target').set({ deleted_at: sql`now()` as never }).where('company_id', '=', a.companyId).where('salesperson_id', '=', sid!).where('period_id', 'in', periods.map((p) => p.id)).where('deleted_at', 'is', null).execute();
        const rows = targets.filter((t) => t.amount && t.amount > 0).map((t) => ({ company_id: a.companyId, salesperson_id: sid!, period_id: t.period_id, target_amount: d(t.amount).toFixed(2), created_by: a.userId }));
        if (rows.length) await tx.insertInto('md_sales_target').values(rows).execute();
      }
      await logActivity(tx, a, { module: 'SO', action: id ? 'EDIT' : 'ADD', docNo: b.code, table: 'md_salesperson', rowId: sid });
      return { id: sid };
    });
  }
  app.post('/api/v1/salespersons', async (req) => saveSlm(requireCompany(req), null, parse(slmBody, req.body)));
  app.put('/api/v1/salespersons/:id', async (req) => saveSlm(requireCompany(req), parse(z.object({ id: uuid }), req.params).id, parse(slmBody, req.body)));
  app.delete('/api/v1/salespersons/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const s = await db.selectFrom('md_salesperson').select(['code']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!s) throw notFound('พนักงานขาย');
    const used = await sql<{ n: number }>`SELECT (SELECT count(*) FROM doc_header WHERE salesperson_id = ${id} AND deleted_at IS NULL) + (SELECT count(*) FROM md_customer WHERE salesperson_id = ${id} AND deleted_at IS NULL) AS n`.execute(db);
    if (Number(used.rows[0]?.n ?? 0) > 0) throw badRequest(`พนักงานขาย ${s.code} มีลูกค้าหรือเอกสารแล้ว ลบไม่ได้ — เปลี่ยนสถานะเป็นเลิกใช้แทน`);
    await db.updateTable('md_salesperson').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).execute();
    await logActivity(db, a, { module: 'SO', action: 'DELETE', docNo: s.code, table: 'md_salesperson', rowId: id });
    return { ok: true };
  });
}
