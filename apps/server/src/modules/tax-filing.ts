import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { d, docPath, reconcileTaxItems, taxDueDate, taxFilingState, taxFormTh, TAX_FILING_FORMS, type Decimal, type TaxFilingForm, type TaxRecItem, type TaxRecLine, type ReportRow } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, conflict, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { runReportFor, type Ctx } from './reports/index.js';
import { pnd1Due } from './payroll/files.js';
import { vatStatusOn } from './company-vat.js';
import { hqBranch } from './gl/balances.js';

/**
 * ติดตามการยื่นภาษี + เปรียบเทียบยอดยื่นกับแฟ้มภาษีและบัญชีแยกประเภท (เจ้าของ 10/12/2569)
 * - บันทึกยอดที่ยื่นกรมสรรพากรจริง (ภ.พ.30 ภ.พ.36 ภ.ง.ด.1 ภ.ง.ด.3 ภ.ง.ด.53) ต่อเดือน/สาขา + แนบแบบที่ยื่น/ใบเสร็จ — **ไม่ลงบัญชี** (ผู้ใช้บันทึกเอกสารจ่ายชำระเอง)
 * - เปรียบเทียบ: ยื่นสรรพากร ↔ แฟ้มภาษีของระบบ ↔ บัญชีแยกประเภท รายเอกสาร พร้อมสาเหตุที่ต่าง (packages/core reconcileTaxItems)
 */
const FORMS = TAX_FILING_FORMS.map((f) => f.code) as [TaxFilingForm, ...TaxFilingForm[]];
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ไม่ถูกต้อง');
const money = z.union([z.number(), z.string()]).transform((v) => String(v === '' || v === null ? 0 : v).replace(/,/g, '')).refine((v) => !Number.isNaN(Number(v)), 'ต้องเป็นตัวเลข');
const str = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const nextMonth = (m: string) => { const [y, mm] = m.split('-').map(Number) as [number, number]; return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; };
const prevMonth = (m: string) => { const [y, mm] = m.split('-').map(Number) as [number, number]; return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; };
const monthsBetween = (from: string, to: string) => { const out: string[] = []; for (let m = from; m <= to && out.length < 36; m = nextMonth(m)) out.push(m); return out; };
const endOf = (m: string) => { const [y, mm] = m.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); };
const todayIso = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);   // เวลาไทย

export const filingBody = z.object({
  form: z.enum(FORMS, { errorMap: () => ({ message: 'เลือกแบบที่ยื่น' }) }),
  month: z.string().regex(monthRe, 'เลือกเดือนภาษี'),
  branch_id: z.string().uuid().nullable().optional().transform((v) => v ?? null),
  filing_no: z.number().int().min(0).max(9).default(0),
  filed_date: isoDate,
  channel: z.enum(['I', 'O']).default('I'),
  base_amount: money.default('0'), output_vat: money.default('0'), input_vat: money.default('0'), carry_amount: money.default('0'), tax_amount: money.default('0'),
  headcount: z.number().int().min(0).max(1_000_000).default(0),
  surcharge: money.default('0'), penalty: money.default('0'),
  paid_date: isoDate.nullable().optional().transform((v) => v ?? null),
  filing_ref: str(60), receipt_no: str(60), payment_ref: str(60), note: str(200),
});
type FilingBody = z.infer<typeof filingBody>;

/** ยอดตามระบบของแบบ/เดือน/สาขา (ยื่นปกติ หรือ ยื่นเพิ่มเติม = เฉพาะรายการที่ติ๊กยื่นเพิ่มเติม) — คำนวณแบบเดียวกับรายงาน ภ.พ.30 / ใบแนบ ภ.ง.ด. */
export async function systemAmounts(db: Db, a: Ctx, form: TaxFilingForm, month: string, branchId: string | null, late: boolean) {
  const z0 = { base_amount: '0.00', output_vat: '0.00', input_vat: '0.00', carry_amount: '0.00', tax_amount: '0.00', headcount: 0 };
  const num = (v: unknown) => d(String(v ?? '').replace(/,/g, '') || 0);
  const total = (rows: ReportRow[]) => rows.find((r) => r.t === 'total')?.c ?? {};
  const filing = late ? 'late' : 'normal';
  if (form === 'PP30') {
    const r = await runReportFor(db, a, '6.4', { period: month, filing, carry: late ? 'none' : 'auto' }, branchId);
    const v = (no: string) => num(r.rows.find((x) => x.c.no === no)?.c.amount);
    const tax = v('11').gt(0) ? v('11') : v('12').neg();
    return { ...z0, base_amount: v('1').toFixed(2), output_vat: v('5').toFixed(2), input_vat: v('7').toFixed(2), carry_amount: v('10').toFixed(2), tax_amount: tax.toFixed(2) };
  }
  if (form === 'PND3' || form === 'PND53') {
    const r = await runReportFor(db, a, form === 'PND3' ? '6.5' : '6.6', { period: month, filing }, branchId);
    const t = total(r.rows);
    return { ...z0, base_amount: num(t.paid).toFixed(2), tax_amount: num(t.wht).toFixed(2), headcount: r.rows.filter((x) => typeof x.c.seq === 'number').length };
  }
  if (form === 'PP36') {
    if (late) return z0;
    const r = await runReportFor(db, a, '6.7', { period: month }, branchId);
    const t = total(r.rows);
    return { ...z0, base_amount: num(t.base).toFixed(2), tax_amount: num(t.vat).toFixed(2), headcount: r.rows.filter((x) => typeof x.c.seq === 'number').length };
  }
  if (late) return z0;
  const p = await pnd1Due(db, a.companyId, `${month}-01`, branchId ?? undefined);
  return { ...z0, base_amount: d(p.base).toFixed(2), tax_amount: d(p.amount).toFixed(2), headcount: p.headcount };
}

async function checkBranch(db: Db, companyId: string, id: string | null) {
  if (!id) return;
  const b = await db.selectFrom('sys_branch').select('id').where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  if (!b) throw badRequest('ไม่พบสาขานี้ — เลือกสาขาใหม่', [{ field: 'branch_id', message: 'เลือกสาขา' }]);
}

/** ตรวจ + จัดยอดก่อนบันทึก: ภ.พ.30 ภาษีที่ต้องชำระ = ภาษีขาย − ภาษีซื้อ − ชำระเกินยกมา · แบบอื่นไม่มีช่องภาษีขาย/ซื้อ */
function normalize(b: FilingBody) {
  const nextFirst = `${nextMonth(b.month)}-01`;
  if (b.filed_date < nextFirst) throw badRequest(`วันที่ยื่นต้องไม่ก่อนสิ้นเดือนภาษี — ยื่นได้ตั้งแต่ ${nextFirst.split('-').reverse().join('/')} (ค.ศ.)`, [{ field: 'filed_date', message: 'วันที่ยื่นก่อนสิ้นเดือนภาษี' }]);
  const m = (v: string) => d(v);
  for (const [k, v] of [['base_amount', b.base_amount], ['surcharge', b.surcharge], ['penalty', b.penalty], ['output_vat', b.output_vat], ['input_vat', b.input_vat], ['carry_amount', b.carry_amount]] as const)
    if (m(v).lt(0)) throw badRequest('จำนวนเงินต้องไม่ติดลบ', [{ field: k, message: 'ติดลบไม่ได้' }]);
  if (b.form === 'PP30') {
    const tax = m(b.output_vat).minus(m(b.input_vat)).minus(m(b.carry_amount));
    return { ...b, tax_amount: tax.toFixed(2), headcount: 0 };
  }
  if (m(b.tax_amount).lt(0)) throw badRequest('ภาษีที่นำส่งต้องไม่ติดลบ', [{ field: 'tax_amount', message: 'ติดลบไม่ได้' }]);
  return { ...b, output_vat: '0', input_vat: '0', carry_amount: '0' };
}

const filingLabel = (f: { form: string; period: unknown; filing_no: number }) => `${taxFormTh(f.form)} ${String(f.period).slice(0, 7)}${f.filing_no ? ` เพิ่มเติม ${f.filing_no}` : ''}`;

export function taxFilingRoutes(app: FastifyInstance, db: Db) {
  /** ตารางติดตามของปี (ปฏิทิน) — 12 เดือน × 5 แบบ: วันครบกำหนด สถานะ ยอดตามแฟ้มภาษี การยื่นที่บันทึกไว้ */
  app.get('/api/v1/tax/filings', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ year: z.coerce.number().int().min(2000).max(2100), branch_id: z.string().uuid().optional().or(z.literal('').transform(() => undefined)) }), req.query);
    const branch = q.branch_id ?? null;
    await checkBranch(db, a.companyId, branch);
    const from = `${q.year}-01`, to = `${q.year}-12`;
    const months = monthsBetween(from, to);
    const hq = hqBranch(a.companyId);
    const brSql = (col: ReturnType<typeof sql.ref>) => (branch ? sql`AND coalesce(${col}, ${hq}) = ${branch}::uuid` : sql``);
    // ยอดตามแฟ้มภาษี (ยื่นปกติ + เพิ่มเติม) ต่อเดือน
    const vat = (await sql<{ m: string; kind: string; vat: string; n: number }>`SELECT to_char(gp.start_date, 'YYYY-MM') AS m, v.vat_kind AS kind,
        coalesce(sum(CASE WHEN h.doc_class IN ('CN','DN','RD') THEN -v.vat_amount ELSE v.vat_amount END), 0) AS vat, count(*)::int AS n
        FROM tax_vat_entry v JOIN gl_period gp ON gp.id = v.vat_period_id LEFT JOIN doc_header h ON h.id = v.header_id
       WHERE v.company_id = ${a.companyId} AND v.deleted_at IS NULL AND v.doc_status <> 'C' AND to_char(gp.start_date, 'YYYY-MM') BETWEEN ${prevMonth(from)} AND ${to} ${brSql(sql.ref('v.branch_id'))}
       GROUP BY 1, 2`.execute(db)).rows;
    const wht = (await sql<{ m: string; form: string; tax: string; n: number }>`SELECT to_char(gp.start_date, 'YYYY-MM') AS m, w.form_type AS form, coalesce(sum(w.tax_amount), 0) AS tax, count(*)::int AS n
        FROM tax_wht_entry w JOIN gl_period gp ON gp.id = w.tax_period_id
       WHERE w.company_id = ${a.companyId} AND w.deleted_at IS NULL AND w.doc_status <> 'C' AND w.form_type IN ('S03','S53') AND to_char(gp.start_date, 'YYYY-MM') BETWEEN ${from} AND ${to} ${brSql(sql.ref('w.branch_id'))}
       GROUP BY 1, 2`.execute(db)).rows;
    const pay = (await sql<{ m: string; tax: string; n: number }>`SELECT to_char(r.tax_month, 'YYYY-MM') AS m, coalesce(sum(r.total_tax), 0) AS tax, count(*)::int AS n FROM pay_run r
       WHERE r.company_id = ${a.companyId} AND r.deleted_at IS NULL AND r.status IN ('N','P') AND to_char(r.tax_month, 'YYYY-MM') BETWEEN ${from} AND ${to} ${brSql(sql.ref('r.branch_id'))}
       GROUP BY 1`.execute(db)).rows;
    const vatOf = (m: string, k: string) => vat.find((x) => x.m === m && x.kind === k);
    const isHqOrAll = !branch || (await db.selectFrom('sys_branch').select('is_head_office').where('id', '=', branch).executeTakeFirst())?.is_head_office === true;
    const system = (form: TaxFilingForm, m: string): { tax: string; n: number } => {
      if (form === 'PP30') {
        const s = vatOf(m, 'S'), p = vatOf(m, 'P'), r36 = isHqOrAll ? vatOf(prevMonth(m), 'R') : undefined;
        return { tax: d(s?.vat ?? 0).minus(d(p?.vat ?? 0)).minus(d(r36?.vat ?? 0)).toFixed(2), n: (s?.n ?? 0) + (p?.n ?? 0) + (r36?.n ?? 0) };
      }
      if (form === 'PP36') { const r = vatOf(m, 'R'); return { tax: d(r?.vat ?? 0).toFixed(2), n: r?.n ?? 0 }; }
      if (form === 'PND1') { const r = pay.find((x) => x.m === m); return { tax: d(r?.tax ?? 0).toFixed(2), n: r?.n ?? 0 }; }
      const r = wht.find((x) => x.m === m && x.form === (form === 'PND3' ? 'S03' : 'S53'));
      return { tax: d(r?.tax ?? 0).toFixed(2), n: r?.n ?? 0 };
    };
    let fq = db.selectFrom('tax_filing as f').leftJoin('sys_branch as b', 'b.id', 'f.branch_id')
      .select(['f.id', 'f.form', 'f.period', 'f.filing_no', 'f.branch_id', 'b.code as branch_code', 'f.filed_date', 'f.channel', 'f.tax_amount', 'f.surcharge', 'f.penalty', 'f.receipt_no', 'f.paid_date', 'f.status', 'f.system_tax',
        sql<number>`(SELECT count(*)::int FROM doc_attachment x WHERE x.filing_id = f.id AND x.deleted_at IS NULL)`.as('files')])
      .where('f.company_id', '=', a.companyId).where('f.deleted_at', 'is', null).where('f.period', '>=', `${from}-01`).where('f.period', '<=', `${to}-01`);
    fq = branch ? fq.where('f.branch_id', '=', branch) : fq.where('f.branch_id', 'is', null);
    const filings = (await fq.orderBy('f.period').orderBy('f.filing_no').execute()).map((f) => ({ ...f, period: String(f.period).slice(0, 7), filed_date: String(f.filed_date).slice(0, 10), paid_date: f.paid_date ? String(f.paid_date).slice(0, 10) : null }));
    // ภ.ง.ด.1 ที่บันทึกการยื่นในระบบเงินเดือนแล้ว (ใบสำคัญนำส่งสร้างที่นั่น) — แสดงว่ายื่นแล้ว
    let pq = db.selectFrom('pay_filing').select(['id', 'period', 'filing_no', 'filed_date', 'amount', 'surcharge', 'receipt_no', 'status'])
      .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('form', '=', 'PND1').where('period', '>=', `${from}-01`).where('period', '<=', `${to}-01`);
    pq = branch ? pq.where('branch_id', '=', branch) : pq.where('branch_id', 'is', null);
    const payroll = (await pq.execute()).map((f) => ({ ...f, period: String(f.period).slice(0, 7), filed_date: String(f.filed_date).slice(0, 10) }));
    const today = todayIso();
    const reg = new Map<string, boolean>();
    for (const m of months) reg.set(m, (await vatStatusOn(db, a.companyId, endOf(m))).registered);
    const rows = months.map((m) => ({
      month: m, vat_registered: reg.get(m)!,
      cells: Object.fromEntries(TAX_FILING_FORMS.map(({ code }) => {
        const sys = system(code, m);
        const fs = filings.filter((f) => f.form === code && f.period === m);
        const ps = code === 'PND1' ? payroll.filter((f) => f.period === m) : [];
        const filed = fs.some((f) => f.status === 'A') || ps.some((f) => f.status === 'A');
        const required = (code === 'PP30' && reg.get(m)!) || sys.n > 0;
        const due = taxDueDate(code, m, 'I');
        return [code, { due, system_tax: sys.tax, system_count: sys.n, required, state: taxFilingState({ due, today, filed, required, month: m }), filings: fs, payroll: ps }];
      })),
    }));
    return { year: q.year, branch_id: branch, today, rows };
  });

  /** ยอดตามระบบสำหรับเติมในหน้าบันทึกการยื่น */
  app.get('/api/v1/tax/filings/system', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ form: z.enum(FORMS), month: z.string().regex(monthRe, 'เลือกเดือนภาษี'), branch_id: z.string().uuid().optional().or(z.literal('').transform(() => undefined)), filing_no: z.coerce.number().int().min(0).max(9).default(0) }), req.query);
    await checkBranch(db, a.companyId, q.branch_id ?? null);
    return systemAmounts(db, a, q.form, q.month, q.branch_id ?? null, q.filing_no > 0);
  });

  app.get('/api/v1/tax/filings/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const f = await db.selectFrom('tax_filing as f').leftJoin('sys_branch as b', 'b.id', 'f.branch_id').selectAll('f').select(['b.code as branch_code', 'b.name as branch_name'])
      .where('f.id', '=', id).where('f.company_id', '=', a.companyId).where('f.deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('การยื่นแบบ');
    return { ...f, period: String(f.period).slice(0, 7), filed_date: String(f.filed_date).slice(0, 10), paid_date: f.paid_date ? String(f.paid_date).slice(0, 10) : null, due: taxDueDate(f.form as TaxFilingForm, String(f.period).slice(0, 7), f.channel === 'O' ? 'O' : 'I') };
  });

  const save = async (a: ReturnType<typeof requireCompany>, id: string | null, raw: FilingBody) => {
    const b = normalize(raw);
    await checkBranch(db, a.companyId, b.branch_id);
    const period = `${b.month}-01`;
    const sys = await systemAmounts(db, a, b.form, b.month, b.branch_id, b.filing_no > 0);
    return db.transaction().execute(async (tx) => {
      let dupQ = tx.selectFrom('tax_filing').select('id').where('company_id', '=', a.companyId).where('form', '=', b.form).where('period', '=', period).where('filing_no', '=', b.filing_no).where('status', '=', 'A').where('deleted_at', 'is', null);
      dupQ = b.branch_id ? dupQ.where('branch_id', '=', b.branch_id) : dupQ.where('branch_id', 'is', null);
      if (id) dupQ = dupQ.where('id', '<>', id);
      if (await dupQ.executeTakeFirst()) throw conflict(`บันทึกการยื่น ${taxFormTh(b.form)}${b.filing_no ? ` เพิ่มเติมครั้งที่ ${b.filing_no}` : ' ปกติ'} ของเดือนนี้ไว้แล้ว — เปิดรายการเดิมเพื่อแก้ หรือเลือกยื่นเพิ่มเติมครั้งถัดไป`);
      if (b.form === 'PND1') {
        let pq = tx.selectFrom('pay_filing').select('id').where('company_id', '=', a.companyId).where('form', '=', 'PND1').where('period', '=', period).where('filing_no', '=', b.filing_no).where('status', '=', 'A').where('deleted_at', 'is', null);
        pq = b.branch_id ? pq.where('branch_id', '=', b.branch_id) : pq.where('branch_id', 'is', null);
        if (await pq.executeTakeFirst()) throw conflict('บันทึกการยื่น ภ.ง.ด.1 ของเดือนนี้ไว้แล้วที่ระบบเงินเดือน (เงินเดือน › ภาษีและประกันสังคม) — ดู/แก้ที่หน้านั้น');
      }
      const vals = {
        form: b.form, period, filing_no: b.filing_no, branch_id: b.branch_id, filed_date: b.filed_date, channel: b.channel,
        base_amount: d(b.base_amount).toFixed(2), output_vat: d(b.output_vat).toFixed(2), input_vat: d(b.input_vat).toFixed(2), carry_amount: d(b.carry_amount).toFixed(2), tax_amount: d(b.tax_amount).toFixed(2),
        headcount: b.headcount, surcharge: d(b.surcharge).toFixed(2), penalty: d(b.penalty).toFixed(2), paid_date: b.paid_date, filing_ref: b.filing_ref, receipt_no: b.receipt_no, payment_ref: b.payment_ref, note: b.note,
        system_tax: sys.tax_amount, updated_by: a.userId,
      };
      let rowId = id;
      if (id) {
        const cur = await tx.selectFrom('tax_filing').select(['status']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!cur) throw notFound('การยื่นแบบ');
        if (cur.status === 'C') throw badRequest('รายการนี้ยกเลิกแล้ว — แก้ไม่ได้ บันทึกการยื่นใหม่แทน');
        await tx.updateTable('tax_filing').set(vals).where('id', '=', id).execute();
      } else {
        rowId = (await tx.insertInto('tax_filing').values({ ...vals, company_id: a.companyId, status: 'A', created_by: a.userId }).returning('id').executeTakeFirstOrThrow()).id;
      }
      await logActivity(tx, a, { module: 'TAX', action: id ? 'EDIT' : 'ADD', docNo: filingLabel({ form: b.form, period, filing_no: b.filing_no }), table: 'tax_filing', rowId: rowId!, detail: { tax: vals.tax_amount, filed_date: b.filed_date } });
      return { id: rowId!, system_tax: sys.tax_amount };
    });
  };
  app.post('/api/v1/tax/filings', async (req) => save(requireCompany(req), null, parse(filingBody, req.body)));
  app.put('/api/v1/tax/filings/:id', async (req) => save(requireCompany(req), parse(z.object({ id: z.string().uuid() }), req.params).id, parse(filingBody, req.body)));
  app.post('/api/v1/tax/filings/:id/cancel', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const b = parse(z.object({ reason: z.string().trim().min(1, 'ป้อนเหตุผลที่ยกเลิก').max(200) }), req.body);
    return db.transaction().execute(async (tx) => {
      const f = await tx.selectFrom('tax_filing').select(['form', 'period', 'filing_no', 'status']).where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!f) throw notFound('การยื่นแบบ');
      if (f.status === 'C') throw badRequest('รายการนี้ถูกยกเลิกแล้ว');
      await tx.updateTable('tax_filing').set({ status: 'C', cancel_reason: b.reason, updated_by: a.userId }).where('id', '=', id).execute();
      await logActivity(tx, a, { module: 'TAX', action: 'CANCEL', docNo: filingLabel(f), table: 'tax_filing', rowId: id, detail: { reason: b.reason } });
      return { ok: true };
    });
  });

  /** เปรียบเทียบยอดยื่นสรรพากร ↔ แฟ้มภาษี ↔ บัญชีแยกประเภท รายเดือน/สาขา */
  app.get('/api/v1/tax/reconcile', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({
      from: z.string().regex(monthRe, 'เลือกเดือนเริ่มต้น'), to: z.string().regex(monthRe, 'เลือกเดือนสุดท้าย'),
      branch: z.union([z.literal('split'), z.literal('all'), z.string().uuid()]).default('split'),
      group: z.enum(['all', 'PP30', 'WHT', 'PND1', 'PP36']).default('all'),
    }), req.query);
    if (q.from > q.to) throw badRequest('เดือนเริ่มต้นต้องไม่หลังเดือนสุดท้าย');
    if (monthsBetween(q.from, q.to).length > 24) throw badRequest('เลือกได้ไม่เกิน 24 เดือนต่อครั้ง');
    if (q.branch !== 'split' && q.branch !== 'all') await checkBranch(db, a.companyId, q.branch);
    return reconcile(db, a, q.from, q.to, q.branch, q.group);
  });
}

// ---------------------------------------------------------------- เปรียบเทียบ
type Item = TaxRecItem & { month: string; branch: string };
type RegItem = Item & { status: string; changed_at: string; form?: string };
export type RecUnit = 'PP30_OUT' | 'PP30_IN' | 'PP30_NET' | 'PND3' | 'PND53' | 'WHT' | 'PND1' | 'PP36';
export interface RecRow {
  month: string; branch_id: string | null; unit: RecUnit;
  filed: string | null; filings: Array<{ id: string; filing_no: number; filed_date: string; created_at: string }>;
  register: string; gl: string | null; paid: string | null; status: 'ok' | 'diff' | 'unfiled';
  notes: string[]; lines: TaxRecLine[]; changed: Array<{ doc_no: string | null; date: string | null; link: string | null; desc: string | null; at: string; cancelled: boolean }>;
}

const csv = (xs: Iterable<string>) => [...xs].join(',');
const linkOf = (r: { doc_class: string | null; header_id: string | null; journal_id: string | null; is_opening: boolean | null }) =>
  (r.header_id ? docPath(r.doc_class, r.header_id, !!r.is_opening) : r.journal_id ? `/gl/journals/${r.journal_id}` : null);

async function accountsOf(db: Db, companyId: string, roles: string[], postingRole: string | null, opts: { creditOnly?: boolean; exceptRoles?: string[] } = {}) {
  const ids = new Set((await db.selectFrom('gl_default_account').select('account_id').where('company_id', '=', companyId).where('deleted_at', 'is', null).where('role', 'in', roles).execute()).map((r) => r.account_id).filter((x): x is string => !!x));
  if (postingRole) {
    const rs = (await sql<{ id: string }>`SELECT DISTINCT l.account_id::text AS id FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id
        WHERE j.company_id = ${companyId} AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND l.posting_role = ${postingRole} ${opts.creditOnly ? sql`AND l.credit > 0` : sql``}`.execute(db)).rows;
    for (const r of rs) ids.add(r.id);
  }
  if (opts.exceptRoles?.length) {
    const ex = (await db.selectFrom('gl_default_account').select('account_id').where('company_id', '=', companyId).where('deleted_at', 'is', null).where('role', 'in', opts.exceptRoles).execute()).map((r) => r.account_id);
    for (const x of ex) if (x) ids.delete(x);
  }
  return [...ids];
}

/** รายการในบัญชีแยกประเภทของกลุ่มบัญชี — หนึ่งแถวต่อใบสำคัญ (ยอดเครดิต − เดบิต) · ช่วงวันที่ หรือ กุญแจที่ระบุ */
async function glItems(db: Db, companyId: string, accounts: string[], w: { from?: string; to?: string; keys?: string[] }) {
  if (!accounts.length) return [];
  if (w.keys && !w.keys.length) return [];
  const rows = (await sql<{ journal_id: string; key: string; month: string; date: string; voucher_no: string; branch: string; doc_no: string | null; doc_class: string | null; is_opening: boolean | null; header_id: string | null; party: string | null; description: string | null; amount: string }>`
    SELECT j.id::text AS journal_id, coalesce(j.source_header_id, j.id)::text AS key, to_char(j.voucher_date, 'YYYY-MM') AS month, j.voucher_date::text AS date, j.voucher_no,
           coalesce(j.branch_id, ${hqBranch(companyId)})::text AS branch, h.doc_no, h.doc_class, h.is_opening, h.id::text AS header_id, h.party_name AS party, j.description,
           sum(l.credit - l.debit) AS amount
      FROM gl_journal j JOIN gl_journal_line l ON l.journal_id = j.id AND l.deleted_at IS NULL LEFT JOIN doc_header h ON h.id = j.source_header_id
     WHERE j.company_id = ${companyId} AND j.doc_status = 'N' AND j.deleted_at IS NULL AND l.account_id = ANY(string_to_array(${csv(accounts)}, ',')::uuid[])
       ${w.from ? sql`AND j.voucher_date >= ${w.from}::date` : sql``} ${w.to ? sql`AND j.voucher_date <= ${w.to}::date` : sql``}
       ${w.keys ? sql`AND (j.source_header_id = ANY(string_to_array(${csv(w.keys)}, ',')::uuid[]) OR j.id = ANY(string_to_array(${csv(w.keys)}, ',')::uuid[]))` : sql``}
     GROUP BY j.id, h.id`.execute(db)).rows;
  return rows.map((r) => ({ key: r.key, journal_id: r.journal_id, month: r.month, branch: r.branch, amount: d(r.amount).toFixed(2), doc_no: r.doc_no ?? r.voucher_no, date: r.date.slice(0, 10),
    link: r.header_id ? docPath(r.doc_class, r.header_id, !!r.is_opening) : `/gl/journals/${r.journal_id}`, desc: r.party ?? r.description }));
}

async function reconcile(db: Db, a: Ctx, from: string, to: string, branchMode: string, group: string) {
  const companyId = a.companyId;
  const hq = (await db.selectFrom('sys_branch').select('id').where('company_id', '=', companyId).where('is_head_office', '=', true).where('deleted_at', 'is', null).orderBy('code').executeTakeFirst())?.id ?? '';
  const branches = await db.selectFrom('sys_branch').select(['id', 'code', 'name', 'tax_branch_no', 'is_head_office']).where('company_id', '=', companyId).where('deleted_at', 'is', null).orderBy('code').execute();
  const months = monthsBetween(from, to);
  const dFrom = `${from}-01`, dTo = endOf(to), dPayTo = endOf(nextMonth(to));
  const want = (g: string) => group === 'all' || group === g;

  const filings = (await db.selectFrom('tax_filing').select(['id', 'form', 'period', 'filing_no', 'branch_id', 'filed_date', 'created_at', 'updated_at', 'output_vat', 'input_vat', 'tax_amount'])
    .where('company_id', '=', companyId).where('deleted_at', 'is', null).where('status', '=', 'A').where('period', '>=', dFrom).where('period', '<=', `${to}-01`).execute())
    .map((f) => ({ ...f, month: String(f.period).slice(0, 7), filed_date: String(f.filed_date).slice(0, 10), at: new Date(f.updated_at as unknown as string).toISOString() }));
  const payFilings = (await db.selectFrom('pay_filing').select(['id', 'period', 'filing_no', 'branch_id', 'filed_date', 'created_at', 'updated_at', 'amount'])
    .where('company_id', '=', companyId).where('deleted_at', 'is', null).where('status', '=', 'A').where('form', '=', 'PND1').where('period', '>=', dFrom).where('period', '<=', `${to}-01`).execute())
    .map((f) => ({ id: f.id, form: 'PND1', period: f.period, filing_no: f.filing_no, branch_id: f.branch_id, filed_date: String(f.filed_date).slice(0, 10), created_at: f.created_at, updated_at: f.updated_at, output_vat: '0', input_vat: '0', tax_amount: f.amount, month: String(f.period).slice(0, 7), at: new Date(f.updated_at as unknown as string).toISOString() }));
  const allFilings = [...filings, ...payFilings];

  // ---- แฟ้มภาษี
  const vatReg = (await sql<{ id: string; kind: string; month: string; branch: string; key: string; amount: string; nonclaim: string; doc_no: string; date: string; doc_class: string | null; is_opening: boolean | null; header_id: string | null; journal_id: string | null; party: string | null; is_manual: boolean; status: string; changed_at: string }>`
    SELECT v.id::text, v.vat_kind AS kind, to_char(gp.start_date, 'YYYY-MM') AS month, coalesce(v.branch_id, ${hqBranch(companyId)})::text AS branch, coalesce(v.header_id, v.journal_id, v.id)::text AS key,
           (CASE WHEN h.doc_class IN ('CN','DN','RD') THEN -1 ELSE 1 END) * v.vat_amount AS amount, (CASE WHEN h.doc_class IN ('CN','DN','RD') THEN -1 ELSE 1 END) * v.nonclaim_vat AS nonclaim,
           v.doc_no, v.doc_date::text AS date, h.doc_class, h.is_opening, v.header_id::text, v.journal_id::text, v.party_name AS party, v.is_manual, v.doc_status AS status, to_char(greatest(v.created_at, v.updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS changed_at
      FROM tax_vat_entry v JOIN gl_period gp ON gp.id = v.vat_period_id LEFT JOIN doc_header h ON h.id = v.header_id
     WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL AND gp.start_date >= ${`${prevMonth(from)}-01`}::date AND gp.start_date <= ${`${to}-01`}::date`.execute(db)).rows;
  const toItem = (r: typeof vatReg[number]): RegItem => ({ key: r.key, month: r.month, branch: r.branch, amount: d(r.amount).toFixed(2), nonclaim: d(r.nonclaim).toFixed(2), doc_no: r.doc_no, date: r.date.slice(0, 10),
    link: linkOf(r), desc: r.is_manual && !r.header_id && !r.journal_id ? `${r.party ?? ''} (เพิ่มเองในแฟ้มภาษี)`.trim() : r.party, status: r.status, changed_at: r.changed_at });
  const whtReg = (await sql<{ form: string; month: string; branch: string; key: string; amount: string; doc_no: string | null; date: string; doc_class: string | null; is_opening: boolean | null; header_id: string | null; journal_id: string | null; party: string; status: string; changed_at: string }>`
    SELECT w.form_type AS form, to_char(gp.start_date, 'YYYY-MM') AS month, coalesce(w.branch_id, ${hqBranch(companyId)})::text AS branch, coalesce(w.header_id, w.journal_id, w.id)::text AS key, w.tax_amount AS amount,
           coalesce(h.doc_no, w.certificate_no) AS doc_no, w.certificate_date::text AS date, h.doc_class, h.is_opening, w.header_id::text, w.journal_id::text, w.payee_name AS party, w.doc_status AS status, to_char(greatest(w.created_at, w.updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS changed_at
      FROM tax_wht_entry w JOIN gl_period gp ON gp.id = w.tax_period_id LEFT JOIN doc_header h ON h.id = w.header_id
     WHERE w.company_id = ${companyId} AND w.deleted_at IS NULL AND w.form_type IN ('S03','S53') AND gp.start_date >= ${dFrom}::date AND gp.start_date <= ${`${to}-01`}::date`.execute(db)).rows
    .map((r): RegItem => ({ key: r.key, month: r.month, branch: r.branch, amount: d(r.amount).toFixed(2), doc_no: r.doc_no, date: r.date.slice(0, 10), link: linkOf(r), desc: r.party, status: r.status, changed_at: r.changed_at, form: r.form === 'S03' ? 'PND3' : 'PND53' }));
  const payReg = (await sql<{ id: string; month: string; branch: string; journal_id: string | null; amount: string; doc_no: string | null; date: string; changed_at: string }>`
    SELECT r.id::text, to_char(r.tax_month, 'YYYY-MM') AS month, coalesce(r.branch_id, ${hqBranch(companyId)})::text AS branch, r.journal_id::text, r.total_tax AS amount, r.doc_no, r.pay_date::text AS date, to_char(r.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS changed_at
      FROM pay_run r WHERE r.company_id = ${companyId} AND r.deleted_at IS NULL AND r.status IN ('N','P') AND r.tax_month >= ${dFrom}::date AND r.tax_month <= ${`${to}-01`}::date`.execute(db)).rows
    .map((r): RegItem => ({ key: r.journal_id ?? r.id, month: r.month, branch: r.branch, amount: d(r.amount).toFixed(2), doc_no: r.doc_no, date: r.date.slice(0, 10), link: `/pay/runs/${r.id}`, desc: 'รอบเงินเดือน', status: 'N', changed_at: r.changed_at }));

  // ---- บัญชีแยกประเภท
  const accOut = await accountsOf(db, companyId, ['OUTPUT_VAT'], 'OUTPUT_VAT', { exceptRoles: ['OUTPUT_VAT_PENDING'] });
  const accIn = await accountsOf(db, companyId, ['INPUT_VAT'], 'INPUT_VAT', { exceptRoles: ['INPUT_VAT_PENDING', 'INPUT_VAT_PP36'] });
  const accClose = await accountsOf(db, companyId, ['VAT_PAYABLE', 'VAT_REFUND'], null);
  const accWht = await accountsOf(db, companyId, ['WHT_PAYABLE'], 'WHT', { creditOnly: true, exceptRoles: ['PREPAID_TAX', 'WHT_RECOVERABLE'] });
  const accPnd1 = await accountsOf(db, companyId, ['PAY_WHT1_PAYABLE'], 'PAY_WHT1_PAYABLE');
  const accPp36 = await accountsOf(db, companyId, ['PP36_PAYABLE'], 'PP36_PAYABLE');
  // ใบสำคัญปิดภาษีประจำเดือน (Dr ภาษีขาย / Cr ภาษีซื้อ / Cr เจ้าหนี้กรมสรรพากร) — ไม่นับเป็นรายการภาษีขาย/ซื้อ
  const closeRows = accClose.length && (accOut.length || accIn.length) ? (await sql<{ id: string; month: string; branch: string; net: string }>`
    SELECT j.id::text, to_char(j.voucher_date, 'YYYY-MM') AS month, coalesce(j.branch_id, ${hqBranch(companyId)})::text AS branch,
           sum(CASE WHEN l.account_id = ANY(string_to_array(${csv(accClose)}, ',')::uuid[]) THEN l.credit - l.debit ELSE 0 END) AS net
      FROM gl_journal j JOIN gl_journal_line l ON l.journal_id = j.id AND l.deleted_at IS NULL
     WHERE j.company_id = ${companyId} AND j.doc_status = 'N' AND j.deleted_at IS NULL AND j.source_header_id IS NULL AND j.voucher_date >= ${dFrom}::date AND j.voucher_date <= ${dTo}::date
     GROUP BY j.id HAVING bool_or(l.account_id = ANY(string_to_array(${csv(accClose)}, ',')::uuid[]))
        AND bool_or(l.account_id = ANY(string_to_array(${csv([...accOut, ...accIn])}, ',')::uuid[]))`.execute(db)).rows : [];
  const closing = new Set(closeRows.map((r) => r.id));
  const notClosing = <T extends { journal_id: string }>(xs: T[]) => xs.filter((x) => !closing.has(x.journal_id));
  const flip = <T extends { amount: string }>(xs: T[]) => xs.map((x) => ({ ...x, amount: d(x.amount).neg().toFixed(2) }));   // ภาษีซื้อ = เดบิต − เครดิต
  const glOut = want('PP30') ? notClosing(await glItems(db, companyId, accOut, { from: dFrom, to: dTo })) : [];
  const glIn = want('PP30') ? flip(notClosing(await glItems(db, companyId, accIn, { from: dFrom, to: dTo }))) : [];
  const glVatPay = want('PP30') ? notClosing(await glItems(db, companyId, accClose, { from: `${nextMonth(from)}-01`, to: dPayTo })) : [];
  const payrollKeys = new Set(payReg.map((r) => r.key));
  const whtKeys = new Set(whtReg.map((r) => r.key));
  const glWht = want('WHT') ? (await glItems(db, companyId, accWht, { from: dFrom, to: dPayTo })).filter((x) => !payrollKeys.has(x.key)) : [];
  const glPnd1 = want('PND1') ? (await glItems(db, companyId, accPnd1, { from: dFrom, to: dPayTo })).filter((x) => !whtKeys.has(x.key)) : [];
  const glPp36 = want('PP36') ? await glItems(db, companyId, accPp36, { from: dFrom, to: dPayTo }) : [];

  /** เดือนอื่นที่กุญแจไปอยู่ (ทั้งช่วงที่ดึงมาแล้ว + ค้นเพิ่มนอกช่วง) */
  const monthsOf = (xs: Array<{ key: string; month: string }>) => { const m = new Map<string, Set<string>>(); for (const x of xs) { const s = m.get(x.key) ?? new Set(); s.add(x.month); m.set(x.key, s); } return m; };
  const glElsewhere = async (reg: RegItem[], gl: Item[], accounts: string[]) => {
    const m = monthsOf(gl);
    const missing = [...new Set(reg.map((r) => r.key))].filter((k) => !m.has(k) && /^[0-9a-f-]{36}$/.test(k)).slice(0, 2000);
    for (const x of await glItems(db, companyId, accounts, { keys: missing })) { const s = m.get(x.key) ?? new Set(); s.add(x.month); m.set(x.key, s); }
    return m;
  };
  const regElsewhere = async (gl: Item[], reg: RegItem[], kind: 'vat' | 'wht', vatKind?: string) => {
    const m = monthsOf(reg.filter((r) => r.status !== 'C'));
    const missing = [...new Set(gl.map((r) => r.key))].filter((k) => !m.has(k)).slice(0, 2000);
    if (missing.length) {
      const rows = kind === 'vat'
        ? (await sql<{ key: string; month: string }>`SELECT coalesce(v.header_id, v.journal_id)::text AS key, to_char(gp.start_date, 'YYYY-MM') AS month FROM tax_vat_entry v JOIN gl_period gp ON gp.id = v.vat_period_id
             WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL AND v.doc_status <> 'C' AND v.vat_kind = ${vatKind!} AND (v.header_id = ANY(string_to_array(${csv(missing)}, ',')::uuid[]) OR v.journal_id = ANY(string_to_array(${csv(missing)}, ',')::uuid[]))`.execute(db)).rows
        : (await sql<{ key: string; month: string }>`SELECT coalesce(w.header_id, w.journal_id)::text AS key, to_char(gp.start_date, 'YYYY-MM') AS month FROM tax_wht_entry w JOIN gl_period gp ON gp.id = w.tax_period_id
             WHERE w.company_id = ${companyId} AND w.deleted_at IS NULL AND w.doc_status <> 'C' AND w.form_type IN ('S03','S53') AND (w.header_id = ANY(string_to_array(${csv(missing)}, ',')::uuid[]) OR w.journal_id = ANY(string_to_array(${csv(missing)}, ',')::uuid[]))`.execute(db)).rows;
      for (const r of rows) { const s = m.get(r.key) ?? new Set(); s.add(r.month); m.set(r.key, s); }
    }
    return m;
  };
  const except = (m: Map<string, Set<string>>, month: string) => new Map([...m].map(([k, s]) => [k, [...s].filter((x) => x !== month).sort()] as [string, string[]]).filter(([, s]) => s.length));

  const rows: RecRow[] = [];
  const inScope = (b: string | null) => (x: { branch: string }) => b === null || x.branch === b;
  const filingsIn = (forms: string[], month: string, b: string | null) => allFilings.filter((f) => forms.includes(f.form) && f.month === month && (b === null || f.branch_id === b || (!f.branch_id && b === hq && branches.length <= 1)));
  /** สาขาที่ต้องแสดงของกลุ่มแบบ/เดือน: ยื่นรวม (สาขาว่าง) หรือเลือก "รวมทุกสาขา" = แถวเดียว · แยกสาขา = สาขาที่มีรายการหรือมีการยื่น */
  const scopes = (forms: string[], month: string, sets: Array<Array<{ branch: string; month: string }>>) => {
    if (branchMode === 'all') return [null];
    if (branchMode !== 'split') return [branchMode];
    const fs = allFilings.filter((f) => forms.includes(f.form) && f.month === month);
    if (fs.some((f) => !f.branch_id) && branches.length > 1) return [null];
    const s = new Set<string>(fs.map((f) => f.branch_id ?? hq));
    for (const xs of sets) for (const x of xs) if (x.month === month) s.add(x.branch);
    return branches.map((b) => b.id).filter((id) => s.has(id));
  };
  const sum = (xs: Array<{ amount: string }>) => xs.reduce((t, x) => t.plus(d(x.amount)), d(0));
  /** รายการแฟ้มภาษีที่เพิ่ม/แก้/ยกเลิกหลังวันที่ยื่นครั้งล่าสุด (หลังเที่ยงคืนเวลาไทยของวันที่ยื่น) */
  const changedAfter = (reg: RegItem[], fs: Array<{ filed_date: string }>) => {
    if (!fs.length) return [];
    const last = fs.map((f) => f.filed_date).sort().at(-1)!;
    const cut = new Date(Date.parse(`${last}T00:00:00Z`) + 17 * 3600_000).toISOString().slice(0, 19) + 'Z';
    return reg.filter((r) => r.changed_at > cut).slice(0, 200)
      .map((r) => ({ doc_no: r.doc_no ?? null, date: r.date ?? null, link: r.link ?? null, desc: r.desc ?? null, at: r.changed_at, cancelled: r.status === 'C' }));
  };
  const push = (r: Omit<RecRow, 'status' | 'notes'> & { notes?: string[]; needFiling?: boolean; paidCheck?: { due: string } }) => {
    const notes = [...(r.notes ?? [])];
    const filedOk = r.filed === null ? true : d(r.filed).eq(d(r.register));
    const glOk = r.gl === null || d(r.gl).eq(d(r.register));
    if (r.filed === null && r.needFiling) notes.unshift('NOT_FILED');
    if (r.filed !== null && !filedOk) notes.unshift('FILED_DIFF');
    // ยอดบัญชีต่างจากแฟ้มภาษีแต่ไม่มีรายเอกสารอธิบาย (เช่นใบสำคัญปิดภาษีคีย์ยอดไม่ตรง) — บอกผลต่างไว้
    if (!glOk && !r.lines.length) notes.push(`${r.unit === 'PP30_NET' ? 'CLOSING_DIFF' : 'GL_DIFF'}:${d(r.register).minus(d(r.gl!)).toFixed(2)}`);
    if (r.paidCheck && r.filed !== null && d(r.filed).gt(0)) {
      if (r.paid === null || d(r.paid).isZero()) { if (todayIso() > r.paidCheck.due) notes.push('NOT_PAID'); }
      else if (!d(r.paid).eq(d(r.filed))) notes.push('PAID_DIFF');
    }
    const status: RecRow['status'] = r.filed === null && r.needFiling ? 'unfiled' : filedOk && glOk && !notes.some((n) => /^(PAID_DIFF|NOT_PAID|NO_CLOSING)/.test(n)) ? 'ok' : 'diff';
    const { needFiling: _n, paidCheck: _p, ...rest } = r;
    rows.push({ ...rest, status, notes });
  };
  const fsum = (fs: typeof allFilings, k: 'output_vat' | 'input_vat' | 'tax_amount') => fs.reduce((t, f) => t.plus(d(f[k] as string)), d(0));
  const meta = (fs: typeof allFilings) => fs.map((f) => ({ id: f.id, filing_no: f.filing_no, filed_date: f.filed_date, created_at: f.at }));
  const isEmpty = (...xs: Array<Decimal | null>) => xs.every((x) => x === null || x.isZero());

  // ---- ภ.พ.30
  if (want('PP30')) {
    const sReg = vatReg.filter((r) => r.kind === 'S').map(toItem), pReg = vatReg.filter((r) => r.kind === 'P').map(toItem), rReg = vatReg.filter((r) => r.kind === 'R').map(toItem);
    const [eOutGl, eInGl] = [await glElsewhere(sReg, glOut, accOut), await glElsewhere(pReg, glIn, accIn)];
    const [eOutReg, eInReg] = [await regElsewhere(glOut, sReg, 'vat', 'S'), await regElsewhere(glIn, pReg, 'vat', 'P')];
    for (const m of months) {
      for (const b of scopes(['PP30'], m, [sReg, pReg, glOut, glIn])) {
        const sc = inScope(b);
        const fs = filingsIn(['PP30'], m, b);
        const regS = sReg.filter((x) => x.month === m && sc(x)), regP = pReg.filter((x) => x.month === m && sc(x));
        const okS = regS.filter((x) => x.status !== 'C'), okP = regP.filter((x) => x.status !== 'C');
        const gS = glOut.filter((x) => x.month === m && sc(x)), gP = glIn.filter((x) => x.month === m && sc(x));
        // ภ.พ.36 เดือนก่อน = ภาษีซื้อเดือนนี้ (ในนามสำนักงานใหญ่)
        const pp36 = b === null || b === hq ? sum(rReg.filter((x) => x.month === prevMonth(m) && x.status !== 'C')) : d(0);
        const out = reconcileTaxItems(okS, gS, { gl: except(eOutGl, m), register: except(eOutReg, m) });
        const inp = reconcileTaxItems(okP, gP, { gl: except(eInGl, m), register: except(eInReg, m) });
        const regIn = d(inp.register).plus(pp36);
        const regOut = d(out.register);
        const filedOut = fs.length ? fsum(fs, 'output_vat') : null, filedIn = fs.length ? fsum(fs, 'input_vat') : null;
        if (isEmpty(regOut, regIn, d(out.gl), d(inp.gl)) && !fs.length) continue;
        const registered = (await vatStatusOn(db, companyId, endOf(m))).registered;
        push({ month: m, branch_id: b, unit: 'PP30_OUT', filed: filedOut?.toFixed(2) ?? null, filings: meta(fs), register: regOut.toFixed(2), gl: out.gl, paid: null, lines: out.lines, changed: changedAfter(regS, fs), needFiling: registered });
        // ภ.พ.36 เดือนก่อนอยู่ในบัญชีภาษีซื้อรอเครดิต (โอนตอนปิดภาษีประจำเดือน) — นับเป็นยอดบัญชีด้วย แจ้งไว้ในหมายเหตุ
        push({ month: m, branch_id: b, unit: 'PP30_IN', filed: filedIn?.toFixed(2) ?? null, filings: meta(fs), register: regIn.toFixed(2), gl: d(inp.gl).plus(pp36).toFixed(2), paid: null, lines: inp.lines, changed: changedAfter(regP, fs),
          notes: pp36.isZero() ? [] : [`PP36_INCLUDED:${pp36.toFixed(2)}`], needFiling: registered });
        // ภาษีสุทธิ (ข้อ 8/9) เทียบใบสำคัญปิดภาษีประจำเดือน + เงินที่จ่ายกรมสรรพากรในเดือนถัดไป
        const closeNet = sum(closeRows.filter((x) => x.month === m && sc(x)).map((x) => ({ amount: x.net })));
        const hasClose = closeRows.some((x) => x.month === m && sc(x));
        const paidNext = sum(glVatPay.filter((x) => x.month === nextMonth(m) && sc(x) && d(x.amount).lt(0))).neg();
        const filedNet = fs.length ? fsum(fs, 'output_vat').minus(fsum(fs, 'input_vat')) : null;
        const notes = !hasClose && !regOut.minus(regIn).isZero() ? ['NO_CLOSING'] : [];
        // ภาษีที่ต้องชำระตามที่ยื่น (หลังหักชำระเกินยกมา) เทียบเงินที่จ่ายกรมสรรพากรในบัญชีเดือนถัดไป — ชำระเกินไม่ต้องจ่าย
        const pay = fsum(fs, 'tax_amount');
        if (fs.length && pay.gt(0)) { if (paidNext.isZero()) { if (todayIso() > taxDueDate('PP30', m, 'I')) notes.push('NOT_PAID'); } else if (!paidNext.eq(pay)) notes.push(`PAID_DIFF:${pay.toFixed(2)}`); }
        push({ month: m, branch_id: b, unit: 'PP30_NET', filed: filedNet?.toFixed(2) ?? null, filings: meta(fs), register: regOut.minus(regIn).toFixed(2), gl: hasClose ? closeNet.toFixed(2) : null, paid: paidNext.isZero() ? null : paidNext.toFixed(2),
          lines: [], changed: [], notes, needFiling: false });
      }
    }
  }

  // ---- ภ.ง.ด.3 / ภ.ง.ด.53 (แฟ้มแยกแบบ · บัญชีภาษีหัก ณ ที่จ่ายค้างจ่ายรวมกัน)
  if (want('WHT')) {
    const regOk = whtReg.filter((x) => x.status !== 'C');
    const eGl = await glElsewhere(regOk, glWht, accWht);
    const eReg = await regElsewhere(glWht, whtReg, 'wht');
    // จ่ายชำระกรมสรรพากร = ใบสำคัญที่เดบิตบัญชีภาษีค้างจ่าย และไม่มีรายการในแฟ้มภาษี
    const isPay = (x: Item) => d(x.amount).lt(0) && !eReg.has(x.key);
    for (const m of months) {
      for (const b of scopes(['PND3', 'PND53'], m, [whtReg, glWht.filter((x) => !isPay(x))])) {
        const sc = inScope(b);
        const reg = whtReg.filter((x) => x.month === m && sc(x));
        const g = glWht.filter((x) => x.month === m && sc(x) && !isPay(x));
        for (const form of ['PND3', 'PND53'] as const) {
          const fr = reg.filter((x) => x.form === form);
          const fs = filingsIn([form], m, b);
          const r = sum(fr.filter((x) => x.status !== 'C'));
          if (r.isZero() && !fs.length) continue;
          push({ month: m, branch_id: b, unit: form, filed: fs.length ? fsum(fs, 'tax_amount').toFixed(2) : null, filings: meta(fs), register: r.toFixed(2), gl: null, paid: null, lines: [], changed: changedAfter(fr, fs), needFiling: true });
        }
        const fs = filingsIn(['PND3', 'PND53'], m, b);
        const rec = reconcileTaxItems(reg.filter((x) => x.status !== 'C'), g, { gl: except(eGl, m), register: except(eReg, m) });
        const paid = sum(glWht.filter((x) => x.month === nextMonth(m) && sc(x) && isPay(x))).neg();
        if (isEmpty(d(rec.register), d(rec.gl)) && !fs.length) continue;
        push({ month: m, branch_id: b, unit: 'WHT', filed: fs.length ? fsum(fs, 'tax_amount').toFixed(2) : null, filings: meta(fs), register: rec.register, gl: rec.gl, paid: paid.isZero() ? null : paid.toFixed(2), lines: rec.lines, changed: [],
          needFiling: false, paidCheck: { due: taxDueDate('PND53', m, 'I') } });
      }
    }
  }

  // ---- ภ.ง.ด.1 (รอบเงินเดือน ↔ บัญชีภาษีหัก ณ ที่จ่าย ภ.ง.ด.1 ค้างจ่าย)
  if (want('PND1')) {
    const regKeys = monthsOf(payReg);
    const isPay = (x: Item) => d(x.amount).lt(0) && !regKeys.has(x.key);
    const eGl = monthsOf(glPnd1.filter((x) => !isPay(x)));
    for (const m of months) {
      for (const b of scopes(['PND1'], m, [payReg, glPnd1.filter((x) => !isPay(x))])) {
        const sc = inScope(b);
        const reg = payReg.filter((x) => x.month === m && sc(x));
        const g = glPnd1.filter((x) => x.month === m && sc(x) && !isPay(x));
        const fs = filingsIn(['PND1'], m, b);
        const rec = reconcileTaxItems(reg, g, { gl: except(eGl, m), register: except(regKeys, m) });
        const paid = sum(glPnd1.filter((x) => x.month === nextMonth(m) && sc(x) && isPay(x))).neg();
        if (isEmpty(d(rec.register), d(rec.gl)) && !fs.length) continue;
        push({ month: m, branch_id: b, unit: 'PND1', filed: fs.length ? fsum(fs, 'tax_amount').toFixed(2) : null, filings: meta(fs), register: rec.register, gl: rec.gl, paid: paid.isZero() ? null : paid.toFixed(2), lines: rec.lines,
          changed: changedAfter(reg, fs), needFiling: !d(rec.register).isZero(), paidCheck: { due: taxDueDate('PND1', m, 'I') } });
      }
    }
  }

  // ---- ภ.พ.36
  if (want('PP36')) {
    const reg36 = vatReg.filter((r) => r.kind === 'R').map(toItem).filter((x) => x.month >= from);
    const eReg = await regElsewhere(glPp36, reg36, 'vat', 'R');
    const isPay = (x: Item) => d(x.amount).lt(0) && !eReg.has(x.key);
    const eGl = await glElsewhere(reg36.filter((x) => x.status !== 'C'), glPp36.filter((x) => !isPay(x)), accPp36);
    for (const m of months) {
      for (const b of scopes(['PP36'], m, [reg36, glPp36.filter((x) => !isPay(x))])) {
        const sc = inScope(b);
        const reg = reg36.filter((x) => x.month === m && sc(x));
        const g = glPp36.filter((x) => x.month === m && sc(x) && !isPay(x));
        const fs = filingsIn(['PP36'], m, b);
        const rec = reconcileTaxItems(reg.filter((x) => x.status !== 'C'), g, { gl: except(eGl, m), register: except(eReg, m) });
        const paid = sum(glPp36.filter((x) => x.month === nextMonth(m) && sc(x) && isPay(x))).neg();
        if (isEmpty(d(rec.register), d(rec.gl)) && !fs.length) continue;
        push({ month: m, branch_id: b, unit: 'PP36', filed: fs.length ? fsum(fs, 'tax_amount').toFixed(2) : null, filings: meta(fs), register: rec.register, gl: accPp36.length ? rec.gl : null, paid: paid.isZero() ? null : paid.toFixed(2), lines: rec.lines,
          changed: changedAfter(reg, fs), needFiling: !d(rec.register).isZero(), paidCheck: { due: taxDueDate('PP36', m, 'I') } });
      }
    }
  }

  const order: RecUnit[] = ['PP30_OUT', 'PP30_IN', 'PP30_NET', 'PND3', 'PND53', 'WHT', 'PND1', 'PP36'];
  const bOrder = new Map(branches.map((b, i) => [b.id, i]));
  rows.sort((x, y) => x.month.localeCompare(y.month) || (bOrder.get(x.branch_id ?? '') ?? -1) - (bOrder.get(y.branch_id ?? '') ?? -1) || order.indexOf(x.unit) - order.indexOf(y.unit));
  const missing = [
    ...(want('PP30') && !accOut.length ? ['OUTPUT_VAT'] : []), ...(want('PP30') && !accIn.length ? ['INPUT_VAT'] : []),
    ...(want('WHT') && !accWht.length ? ['WHT_PAYABLE'] : []), ...(want('PND1') && !accPnd1.length && payReg.length ? ['PAY_WHT1_PAYABLE'] : []),
  ];
  return { from, to, branch: branchMode, branches: branches.map((b) => ({ id: b.id, code: b.code, name: b.name, is_head_office: b.is_head_office })), rows, missing_accounts: missing,
    summary: { rows: rows.length, ok: rows.filter((r) => r.status === 'ok').length, diff: rows.filter((r) => r.status === 'diff').length, unfiled: rows.filter((r) => r.status === 'unfiled').length } };
}
