import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { d, ZERO, mapPriorYearImport, priorYearAmounts, priorYearImportHeader, PRIOR_YEAR_IMPORT_COLUMNS, PRIOR_YEAR_PERIOD_COLUMNS, PRIOR_YEAR_PERIOD_SHEET,
  type Decimal, type ImportIssue, type PriorYearAmounts } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, parse, requireCompany, type AuthContext } from '../../http.js';
import { logActivity } from '../../audit.js';
import { buildXlsx } from '../../xlsx.js';
import { readSheets } from '../trade-import.js';
import { isPL } from './balances.js';
import { assertPriorEditable, openPriorYear, priorYears } from './prior-year.js';

/**
 * นำเข้ายอดปีที่แล้วจาก Excel (เจ้าของ 04/12/2569 · HANDOFF 247) — บริษัทที่ไม่ได้ทำบัญชีปีนั้นในโปรแกรม
 * แบบฟอร์ม: ผังบัญชีย่อยทุกบัญชี + ยอดที่ป้อนไว้แล้ว (แก้แล้วนำเข้าซ้ำได้) · ตรวจ (commit=false) ไม่บันทึก · บันทึก (commit=true) ทั้งแฟ้มในทรานแซกชันเดียว ผิดแถวเดียวไม่บันทึกเลย
 * กติกาเดียวกับหน้าป้อนทีละบัญชี: ป้อนได้เฉพาะปีที่ไม่มีใบสำคัญ · ไม่มีปีบัญชี = สร้างให้แบบปิดแล้ว · ไม่กระทบยอดยกมาปีปัจจุบัน · ยอดเดิมทำเครื่องหมายลบ (ไม่ลบจริง)
 * ทุก query กรอง company_id จาก session
 */
type Ctx = AuthContext & { companyId: string };
const GROUP_TH: Record<string, string> = { 1: 'สินทรัพย์', 2: 'หนี้สิน', 3: 'ทุน', 4: 'รายได้', 5: 'ค่าใช้จ่าย' };
const back = z.coerce.number().int().min(1).max(2).default(1);
const comboKey = (accountId: string, deptId: string | null) => `${accountId}|${deptId ?? ''}`;

type Existing = { account_id: string; department_id: string | null; account_no: string; name_th: string; department_code: string | null; opening: string; debit: string; credit: string; months: number };
/** ยอดที่ป้อนไว้แล้วของปีนั้น ต่อบัญชี/แผนก (ยกมา = งวด 0 · เคลื่อนไหวรวมงวด 1–12) */
async function existingOf(db: Db, companyId: string, fyId: string | null): Promise<Existing[]> {
  if (!fyId) return [];
  return db.selectFrom('gl_prior_year_balance as b').innerJoin('gl_account as g', 'g.id', 'b.account_id').leftJoin('md_department as dp', 'dp.id', 'b.department_id')
    .select(['b.account_id', 'b.department_id', 'g.account_no', 'g.name_th', 'dp.code as department_code',
      sql<string>`sum(CASE WHEN b.period_no = 0 THEN b.debit - b.credit ELSE 0 END)`.as('opening'),
      sql<string>`sum(CASE WHEN b.period_no > 0 THEN b.debit ELSE 0 END)`.as('debit'),
      sql<string>`sum(CASE WHEN b.period_no > 0 THEN b.credit ELSE 0 END)`.as('credit'),
      sql<number>`count(*) FILTER (WHERE b.period_no BETWEEN 1 AND 11)::int`.as('months')])
    .where('b.company_id', '=', companyId).where('b.fiscal_year_id', '=', fyId).where('b.deleted_at', 'is', null)
    .groupBy(['b.account_id', 'b.department_id', 'g.account_no', 'g.name_th', 'dp.code']).orderBy('g.account_no').orderBy('dp.code').execute();
}

export type PriorYearImportResultRow = {
  row: number; account_no: string; name_th: string | null; department_code: string | null;
  opening: string; debit: string; credit: string; closing: string; source: PriorYearAmounts['source'] | null;
  /** new = เพิ่มใหม่ · replace = แทนยอดเดิม · clear = ล้างยอดเดิม (แถวว่าง) · skip = แถวว่างที่ไม่มียอดเดิม · error = ต้องแก้ */
  status: 'new' | 'replace' | 'clear' | 'skip' | 'error'; message: string | null;
};

export async function importPriorYear(db: Db, a: Ctx, input: { fiscal_year_id?: string; back: number; file_name: string; buf: Buffer; commit: boolean; replace_all: boolean; allow_unbalanced?: boolean }) {
  const y = await priorYears(db, a, input.fiscal_year_id, input.back);
  assertPriorEditable(y);
  const sheets = readSheets(input.file_name, input.buf);
  const periodSheet = sheets.slice(1).find((s) => s.name.includes(PRIOR_YEAR_PERIOD_SHEET) || /period/i.test(s.name))?.rows ?? [];
  const parsed = mapPriorYearImport(sheets[0]?.rows ?? [], periodSheet);
  const errors: ImportIssue[] = [...parsed.errors];

  // หาบัญชี/แผนกของบริษัทนี้ (เลขที่บัญชีที่ Excel ทำขีดหาย: เทียบเฉพาะตัวเลขเมื่อตรงบัญชีเดียว)
  const accts = await db.selectFrom('gl_account').select(['id', 'account_no', 'name_th', 'account_group', 'is_control', 'use_department'])
    .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
  const digits = (s: string) => s.replace(/\D/g, '');
  const accBy = new Map(accts.map((x) => [x.account_no.toUpperCase(), x]));
  const accOf = (no: string) => accBy.get(no.toUpperCase()) ?? (() => { const hit = digits(no).length >= 3 ? accts.filter((x) => digits(x.account_no) === digits(no)) : []; return hit.length === 1 ? hit[0] : undefined; })();
  const depts = await db.selectFrom('md_department').select(['id', 'code']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
  const deptBy = new Map(depts.map((x) => [x.code.toUpperCase(), x]));
  const existing = await existingOf(db, a.companyId, y.prior.id);
  const exBy = new Map(existing.map((x) => [comboKey(x.account_id, x.department_id), x]));

  type Op = { accountId: string; deptId: string | null; amounts: PriorYearAmounts };
  const ops: Op[] = [];
  const rows: PriorYearImportResultRow[] = [];
  const seen = new Map<string, number>();
  for (const r of parsed.rows) {
    const acc = accOf(r.account), dp = r.department ? deptBy.get(r.department.toUpperCase()) : undefined;
    const out: PriorYearImportResultRow = { row: r.row, account_no: acc?.account_no ?? r.account, name_th: acc?.name_th ?? null, department_code: dp?.code ?? r.department,
      opening: '0.00', debit: '0.00', credit: '0.00', closing: '0.00', source: null, status: 'error', message: null };
    rows.push(out);
    const bad = (m: string) => { out.message = m; errors.push({ row: r.row, message: m }); };
    if (!acc) { bad(`ไม่พบบัญชี ${r.account} ในผังบัญชี — ตรวจเลขที่บัญชี หรือเพิ่มบัญชีที่ บัญชี › ผังบัญชี ก่อน`); continue; }
    if (r.department && !dp) { bad(`ไม่พบแผนก ${r.department} — ตรวจรหัสแผนก หรือเพิ่มแผนกก่อน (ว่าง = ไม่แยกแผนก)`); continue; }
    const amt = priorYearAmounts(r, isPL(acc.account_group));
    if ('error' in amt) { bad(`บัญชี ${acc.account_no}: ${amt.error}`); continue; }
    Object.assign(out, { opening: d(amt.opening.debit).minus(d(amt.opening.credit)).toFixed(2), debit: amt.debit, credit: amt.credit, closing: amt.closing, source: amt.source });
    if (amt.source !== 'empty') {
      if (acc.is_control) { bad(`บัญชี ${acc.account_no} เป็นบัญชีคุม ใส่ยอดไม่ได้ — ใส่ที่บัญชีย่อยแทน`); continue; }
      if (acc.use_department && !dp) { bad(`บัญชี ${acc.account_no} ตั้งให้ต้องระบุแผนก — ใส่รหัสแผนกในคอลัมน์ "แผนก" (หลายแผนก = หลายแถว)`); continue; }
    }
    const k = comboKey(acc.id, dp?.id ?? null);
    const first = seen.get(k);
    if (first) { bad(`บัญชี ${acc.account_no}${dp ? ` แผนก ${dp.code}` : ''} ซ้ำกับแถว ${first} — รวมเป็นแถวเดียว`); continue; }
    seen.set(k, r.row);
    const had = exBy.has(k);
    out.status = amt.source === 'empty' ? (had ? 'clear' : 'skip') : had ? 'replace' : 'new';
    if (out.status !== 'skip') ops.push({ accountId: acc.id, deptId: dp?.id ?? null, amounts: amt });
  }
  // บัญชีที่มียอดเดิมแต่ไม่อยู่ในแฟ้ม: ล้างเมื่อเลือก "แทนที่ยอดทั้งปีด้วยแฟ้มนี้" · ไม่เลือก = คงไว้
  const others = existing.filter((x) => !seen.has(comboKey(x.account_id, x.department_id)));
  const closingOf = (x: { opening: string; debit: string; credit: string }) => d(x.opening).plus(d(x.debit)).minus(d(x.credit));

  // ยอดรวมของแฟ้ม และคงเหลือสิ้นปีทั้งปีหลังนำเข้า (ไว้ดูว่าดุลหรือไม่ — ไม่ดุลไม่ห้าม เพราะนำเข้าทีละส่วนได้)
  const put = rows.filter((x) => x.status === 'new' || x.status === 'replace');
  let opDr = ZERO, opCr = ZERO, mvDr = ZERO, mvCr = ZERO, clDr = ZERO, clCr = ZERO;
  for (const x of put) {
    const o = d(x.opening), c = d(x.closing);
    if (o.isPositive()) opDr = opDr.plus(o); else opCr = opCr.minus(o);
    mvDr = mvDr.plus(d(x.debit)); mvCr = mvCr.plus(d(x.credit));
    if (c.isPositive()) clDr = clDr.plus(c); else clCr = clCr.minus(c);
  }
  let afDr = clDr, afCr = clCr;
  if (!input.replace_all) for (const x of others) { const c = closingOf(x); if (c.isPositive()) afDr = afDr.plus(c); else afCr = afCr.minus(c); }
  const f = (v: Decimal) => v.toFixed(2);
  errors.sort((x, y) => x.row - y.row);   // เรียงตามแถวในแฟ้ม (ข้อผิดพลาดรูปแบบ + หาบัญชี/แผนก)
  const ok = errors.length === 0 && (ops.length > 0 || (input.replace_all && others.length > 0));
  if (!ok && errors.length === 0) errors.push({ row: 1, message: 'แฟ้มไม่มียอดให้นำเข้า — ใส่ยอดอย่างน้อยหนึ่งบัญชี (ยกมา เคลื่อนไหวทั้งปี หรือคงเหลือสิ้นปี)' });
  const result = {
    ok, committed: false, prior: y.prior, current: y.current, back: y.back,
    rows: rows.filter((x) => x.status !== 'skip'), errors, skipped: rows.filter((x) => x.status === 'skip').length,
    others: others.map((x) => ({ account_no: x.account_no, name_th: x.name_th, department_code: x.department_code, closing: f(closingOf(x)) })), replace_all: input.replace_all,
    totals: { opening_debit: f(opDr), opening_credit: f(opCr), debit: f(mvDr), credit: f(mvCr), closing_debit: f(clDr), closing_credit: f(clCr) },
    after: { closing_debit: f(afDr), closing_credit: f(afCr) }, balanced: afDr.eq(afCr),
    import_count: put.length, clear_count: rows.filter((x) => x.status === 'clear').length + (input.replace_all ? others.length : 0),
  };
  if (!input.commit || !ok) return result;
  // ไม่ดุล = งบดุลช่องปีที่แล้วจะไม่ดุล → ต้องยืนยันก่อน (นำเข้าทีละส่วน ติ๊ก "นำเข้าทั้งที่ยังไม่ดุล") · เจ้าของ 04/12/2569 HANDOFF 249
  if (!result.balanced && !input.allow_unbalanced)
    throw badRequest(`คงเหลือสิ้นปีหลังนำเข้ายังไม่ดุล (เดบิต ${f(afDr)} เครดิต ${f(afCr)} ต่างกัน ${f(afDr.minus(afCr).abs())}) — ตรวจตัวเลขในแฟ้มกับงบทดลองหลังปรับปรุง ก่อนปิดบัญชี หรือติ๊ก "นำเข้าทั้งที่ยังไม่ดุล" ถ้าจะนำเข้าส่วนที่เหลือภายหลัง`);

  const fyId = await db.transaction().execute(async (tx) => {
    const fy = await openPriorYear(tx, a, y);
    const touched = [...ops.map((o) => ({ accountId: o.accountId, deptId: o.deptId })), ...(input.replace_all ? others.map((x) => ({ accountId: x.account_id, deptId: x.department_id })) : [])];
    // ชุดเดิมของบัญชี/แผนกที่แฟ้มแตะ (และที่เหลือทั้งหมดเมื่อแทนที่ทั้งปี) ทำเครื่องหมายลบ (ไม่ลบจริง) แล้วเขียนชุดใหม่
    for (const t of touched)
      await tx.updateTable('gl_prior_year_balance').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('company_id', '=', a.companyId).where('fiscal_year_id', '=', fy)
        .where('account_id', '=', t.accountId).where(sql<boolean>`department_id IS NOT DISTINCT FROM ${t.deptId}::uuid`).where('deleted_at', 'is', null).execute();
    const ins = ops.flatMap((o) => [{ period_no: 0, ...o.amounts.opening }, ...o.amounts.periods]
      .filter((p) => !d(p.debit).isZero() || !d(p.credit).isZero())
      .map((p) => ({ company_id: a.companyId, fiscal_year_id: fy, account_id: o.accountId, department_id: o.deptId, period_no: p.period_no, debit: p.debit, credit: p.credit, created_by: a.userId })));
    for (let i = 0; i < ins.length; i += 500) await tx.insertInto('gl_prior_year_balance').values(ins.slice(i, i + 500)).execute();
    await logActivity(tx, a, { module: 'GL', action: 'PRIOR_YEAR_IMPORT', docNo: y.prior.code, table: 'gl_prior_year_balance', rowId: fy, detail: {
      file: input.file_name, fiscal_year: y.prior.code, back: y.back, created_year: !y.prior.id, replace_all: input.replace_all,
      imported: put.length, cleared: result.clear_count, rows: ins.length,
      before: existing.filter((x) => touched.some((t) => t.accountId === x.account_id && t.deptId === x.department_id))
        .map((x) => ({ account_no: x.account_no, department: x.department_code, opening: d(x.opening).toFixed(2), debit: d(x.debit).toFixed(2), credit: d(x.credit).toFixed(2) })) } });
    return fy;
  });
  return { ...result, committed: true, fiscal_year_id: fyId };
}

const importBody = z.object({
  fiscal_year_id: z.string().uuid().optional(), back,
  file_name: z.string().min(1).max(200), data: z.string().min(1),
  commit: z.boolean().default(false), replace_all: z.boolean().default(false), allow_unbalanced: z.boolean().default(false),
});

export function priorYearImportRoutes(app: FastifyInstance, db: Db) {
  /** แบบฟอร์ม: แผ่น "นำเข้า" = บัญชีย่อยทุกบัญชี (+ ยอดที่ป้อนไว้แล้ว) · แผ่น "รายงวด" · แผ่น "คำอธิบาย" */
  app.get('/api/v1/gl/prior-year/import-template', async (req, reply) => {
    const a = requireCompany(req);
    const q = parse(z.object({ fiscal_year_id: z.string().uuid().optional(), back }), req.query);
    const y = await priorYears(db, a, q.fiscal_year_id, q.back);
    const accts = await db.selectFrom('gl_account').select(['id', 'account_no', 'name_th', 'account_group', 'use_department'])
      .where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('is_control', '=', false).where('status', '=', 'A').orderBy('account_no').execute();
    const existing = await existingOf(db, a.companyId, y.prior.id);
    const months = y.prior.id && existing.some((x) => x.months > 0)
      ? await db.selectFrom('gl_prior_year_balance as b').innerJoin('gl_account as g', 'g.id', 'b.account_id').leftJoin('md_department as dp', 'dp.id', 'b.department_id')
        .select(['g.account_no', 'dp.code as department_code', 'b.period_no', 'b.debit', 'b.credit'])
        .where('b.company_id', '=', a.companyId).where('b.fiscal_year_id', '=', y.prior.id).where('b.deleted_at', 'is', null).where('b.period_no', '>', 0)
        .orderBy('g.account_no').orderBy('dp.code').orderBy('b.period_no').execute()
      : [];
    const withMonths = new Set(existing.filter((x) => x.months > 0).map((x) => `${x.account_no}|${x.department_code ?? ''}`));
    const amt = (v: Decimal) => (v.isZero() ? '' : v.toFixed(2));
    const cols = PRIOR_YEAR_IMPORT_COLUMNS;
    const line = (no: string, name: string, grp: string, dept: string | null, e?: Existing) => {
      const o = d(e?.opening ?? 0);
      const v: Record<string, string> = { account: no, account_name: name, group: GROUP_TH[grp] ?? '', department: dept ?? '',
        opening_debit: o.isPositive() ? amt(o) : '', opening_credit: o.isNegative() ? amt(o.neg()) : '', debit: amt(d(e?.debit ?? 0)), credit: amt(d(e?.credit ?? 0)) };
      return cols.map((c) => v[c.key] ?? '');
    };
    // บัญชีที่มียอดเดิมแยกแผนก = แถวละแผนก · บัญชีอื่น = แถวเดียวไม่ระบุแผนก
    const main: string[][] = [];
    for (const g of accts) {
      const ex = existing.filter((x) => x.account_id === g.id);
      if (!ex.length) main.push(line(g.account_no, g.name_th, g.account_group, null));
      for (const e of ex) main.push(line(g.account_no, g.name_th, g.account_group, e.department_code, e));
    }
    // ยอดเดิมของบัญชีที่ปิดใช้แล้ว ยังอยู่ในแฟ้ม (นำเข้าซ้ำไม่หาย)
    for (const e of existing.filter((x) => !accts.some((g) => g.id === x.account_id))) main.push(line(e.account_no, e.name_th, '', e.department_code, e));
    const period = months.filter((m) => withMonths.has(`${m.account_no}|${m.department_code ?? ''}`)).map((m) => [m.account_no, m.department_code ?? '', String(m.period_no), amt(d(m.debit)), amt(d(m.credit))]);
    const text = cols.map((c, i) => (c.key === 'account' || c.key === 'department' ? i : -1)).filter((i) => i >= 0);
    const nums = cols.map((c, i) => (c.number ? i : -1)).filter((i) => i >= 0);
    const headKinds = Object.fromEntries(cols.map((c, i) => [i, c.need === 'req' ? 'req' : c.need === 'cond' ? 'cond' : null] as const).filter((x) => x[1])) as Record<number, 'req' | 'cond'>;
    const deptAccts = accts.filter((g) => g.use_department).map((g) => g.account_no);
    const help = [['คอลัมน์', 'คำอธิบาย'], ...cols.map((c) => [priorYearImportHeader(c), c.hint]), ['', ''],
      ['ปีที่นำเข้า', `ปี ${y.prior.code} (${y.prior.start_date} ถึง ${y.prior.end_date})${y.prior.id ? '' : ' — ยังไม่มีในรอบบัญชี ระบบสร้างให้แบบปิดปีไว้เมื่อนำเข้า'}`],
      ['ใช้ทำอะไร', 'ยอดปีที่แล้วใช้ทำงบการเงินเปรียบเทียบ (คอลัมน์ปีที่แล้ว) สำหรับปีที่ไม่ได้ทำบัญชีในโปรแกรม — ไม่กระทบยอดยกมาของปีปัจจุบัน (ป้อนที่หน้าบันทึกยอดยกมา)'],
      ['ใช้งบทดลองไหน', 'งบทดลองหลังปรับปรุง ก่อนปิดบัญชี ของปีนั้น — สินค้าคงเหลือ (สินค้าสำเร็จรูป วัตถุดิบ งานระหว่างทำ วัสดุสิ้นเปลือง) เป็นยอดปลายปีแล้ว ต้นทุนขายปรับแล้ว · กำไรสะสมยังไม่รวมกำไรของปีนั้น (ระบบคำนวณ "กำไร (ขาดทุน) ปีปัจจุบัน" จากรายได้ − ค่าใช้จ่ายให้ในงบดุลเปรียบเทียบ) · อย่าใช้งบทดลองหลังปิดบัญชี (รายได้/ค่าใช้จ่ายเป็นศูนย์ งบกำไรขาดทุนปีที่แล้วจะว่าง) · มีแต่งบทดลองก่อนปรับปรุง: แก้บัญชีสินค้าเป็นยอดปลายปี และปรับต้นทุนขายด้วยผลต่างก่อนนำเข้า'],
      ['หนึ่งแถว','หนึ่งบัญชีย่อย (+ แผนก) · แถวที่ไม่ใส่ยอดเลย ระบบข้าม (ถ้าบัญชีนั้นเคยมียอด = ล้างยอดเดิม) · ลบแถวที่ไม่ใช้ได้'],
      ['ยอดยกมา', 'เฉพาะบัญชีสินทรัพย์ หนี้สิน ทุน — ใส่ด้านเดียว (เดบิตหรือเครดิต) · บัญชีรายได้/ค่าใช้จ่ายไม่มียอดยกมา'],
      ['ยอดทั้งปี', 'ยอดเคลื่อนไหวเดบิต/เครดิตทั้งปี ระบบเก็บไว้ที่งวด 12 · ถ้ามียอดรายเดือน ใส่แผ่น "รายงวด" (เลขที่บัญชี แผนก งวด 1–12 เดบิต เครดิต) แทน — ใส่ทั้งสองที่ต้องตรงกัน'],
      ['มีแต่งบทดลองสิ้นปี', 'ใส่ "คงเหลือสิ้นปี" อย่างเดียวได้: บัญชีงบดุลเก็บเป็นยอดยกมา (ไม่มีเคลื่อนไหว) · บัญชีรายได้/ค่าใช้จ่ายเก็บเป็นยอดทั้งปีที่งวด 12'],
      ['แผนก', deptAccts.length ? `บัญชีที่ต้องระบุแผนก: ${deptAccts.join(' ')} · แผนกของบริษัท: ${(await db.selectFrom('md_department').select('code').where('company_id', '=', a.companyId).where('deleted_at', 'is', null).orderBy('code').execute()).map((x) => x.code).join(' ')}` : 'ว่าง = ไม่แยกแผนก · บัญชีเดียวกันหลายแผนก = หลายแถว'],
      ['นำเข้าซ้ำ', 'แฟ้มนี้มียอดที่ป้อนไว้แล้ว แก้แล้วนำเข้าซ้ำได้ — แทนยอดเดิมของบัญชี/แผนกที่อยู่ในแฟ้ม · ติ๊ก "แทนที่ยอดทั้งปี" = ล้างยอดบัญชีที่ไม่อยู่ในแฟ้มด้วย'],
      ['ขั้นตอน', 'เลือกแฟ้มแล้วระบบตรวจก่อน (ยังไม่บันทึก) แสดงข้อผิดพลาดรายแถว → กด "นำเข้า" บันทึกทั้งแฟ้มพร้อมกัน ผิดแถวเดียวไม่บันทึกเลย'],
      ['ดุล', 'คงเหลือสิ้นปีรวมเดบิตต้องเท่ากับเครดิต — ไม่ดุล หน้าจอเตือนพร้อมยอดต่าง และต้องติ๊ก "นำเข้าทั้งที่ยังไม่ดุล" ก่อน (ใช้เมื่อนำเข้าทีละส่วน) · งบดุลช่องปีที่แล้วจะไม่ดุลจนกว่าจะแก้'],
      ['รูปแบบช่อง', 'หัวสีชมพูมี * = ต้องใส่ · สีเหลือง = ใส่เมื่อจำเป็น · ช่องเลขที่บัญชี/แผนกเป็นข้อความ (เลข 0 ข้างหน้าไม่หาย) · ช่องเงินเป็นตัวเลข #,##0.00 — จุลภาค เลขไทย ขีด (-) แทนศูนย์ รับได้ · บันทึกเป็น .xlsx หรือ .csv']];
    const name = `prior-year-${y.prior.code}.xlsx`;
    reply.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', `attachment; filename="${name}"`);
    return buildXlsx([
      { name: 'นำเข้า', rows: [cols.map(priorYearImportHeader), ...main], textCols: text, numCols: nums, headKinds, widths: cols.map((c) => (c.key === 'account_name' ? 34 : c.key === 'group' ? 11 : 14)) },
      { name: PRIOR_YEAR_PERIOD_SHEET, rows: [PRIOR_YEAR_PERIOD_COLUMNS.map(priorYearImportHeader), ...period], textCols: [0, 1], numCols: [3, 4], headKinds: { 0: 'req', 2: 'req' }, widths: [14, 10, 8, 16, 16] },
      { name: 'คำอธิบาย', rows: help, widths: [26, 120] },
    ]);
  });

  app.post('/api/v1/gl/prior-year/import', async (req) => {
    const a = requireCompany(req);
    const b = parse(importBody, req.body);
    return importPriorYear(db, a, { fiscal_year_id: b.fiscal_year_id, back: b.back, file_name: b.file_name, buf: Buffer.from(b.data.replace(/^data:[^,]*,/, ''), 'base64'), commit: b.commit, replace_all: b.replace_all, allow_unbalanced: b.allow_unbalanced });
  });
}
