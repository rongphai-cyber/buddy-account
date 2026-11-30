import { sql } from 'kysely';
import { formatDate, todayIso } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, notFound, type AuthContext } from '../../http.js';
import { logActivity } from '../../audit.js';

/**
 * HANDOFF 221: ปีบัญชีมีอะไรอยู่บ้าง และลบปีที่ว่างจริงได้
 * นับทุกแถวที่ชี้ปีบัญชีหรืองวดของปีนั้นผ่าน foreign key (หาเองจาก pg_constraint เหมือน data-tables usage()) ไม่นับแถวที่ลบแล้ว
 * + ใบสำคัญ/เอกสารที่ลงวันที่อยู่ในปีนั้น (แม้ไม่ได้ผูกงวด) — ลบปีแล้วรายการเหล่านี้จะไม่มีงวดรองรับ
 * ไม่นับเอกสารยอดยกมา (is_opening — HANDOFF 223): บิลค้าง/สินค้ายกมา ณ วันเริ่มใช้ไม่ใช่รายการของปีที่ลงวันที่ ลบปีนั้นได้
 * (ยอดยกมาที่ลงบัญชีมีใบสำคัญ → นับที่ใบสำคัญ)
 */
export type YearUsageItem = { key: string; label: string; count: number; first: string | null };

/** ชื่อไทยของตารางหลัก (ตารางอื่นใช้ "อื่น ๆ: ชื่อตารางจากโครงสร้าง") · ภาษีซื้อ/ขายแยกตามชนิด */
const LABELS: Record<string, string> = {
  gl_journal: 'ใบสำคัญ', doc_header: 'เอกสาร', vat_p: 'ภาษีซื้อ', vat_s: 'ภาษีขาย', tax_wht_entry: 'ภาษีหัก ณ ที่จ่าย',
  gl_balance: 'ยอดยกมา', gl_prior_year_balance: 'ยอดปีที่แล้ว', gl_budget: 'งบประมาณ', gl_inventory_balance: 'สินค้าคงเหลือปลายงวด',
  fa_depreciation: 'ค่าเสื่อมราคา', md_sales_target: 'เป้าการขาย',
};
const ORDER = ['gl_journal', 'doc_header', 'vat_p', 'vat_s', 'tax_wht_entry', 'gl_balance', 'gl_prior_year_balance', 'gl_budget', 'gl_inventory_balance', 'fa_depreciation', 'md_sales_target'];
/** วันที่ของรายการ (ใช้หาเดือนแรกที่มีรายการ เปิดแฟ้มภาษีตรงเดือน) */
const DATE_COL: Record<string, string> = { gl_journal: 'voucher_date', doc_header: 'doc_date' };
const plain = (desc: string | null, fallback: string) => (desc ?? '').split(' | ')[0]!.replace(/\s*\[.*$/, '').replace(/\s*\(.*$/, '').trim() || fallback;
const safe = (s: string) => /^[a-z_][a-z0-9_]*$/.test(s);

type Fk = { tbl: string; col: string; target: 'gl_period' | 'gl_fiscal_year'; soft: boolean; tdesc: string | null };
let fkCache: Fk[] | null = null;
async function referencingColumns(db: Db): Promise<Fk[]> {
  if (fkCache) return fkCache;
  const rows = (await sql<Fk>`SELECT c.conrelid::regclass::text AS tbl, a.attname AS col, c.confrelid::regclass::text AS target,
      EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.conrelid AND x.attname = 'deleted_at' AND NOT x.attisdropped) AS soft,
      obj_description(c.conrelid, 'pg_class') AS tdesc
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
   WHERE c.contype = 'f' AND c.confrelid IN ('gl_period'::regclass, 'gl_fiscal_year'::regclass)
   ORDER BY 1, 2`.execute(db)).rows;
  // งวดของปีเอง (gl_period.fiscal_year_id) ไม่นับ — ลบพร้อมปี
  fkCache = rows.filter((r) => safe(r.tbl) && safe(r.col) && !(r.tbl === 'gl_period' && r.col === 'fiscal_year_id'));
  return fkCache;
}

/** สิ่งที่อยู่ในแต่ละปีบัญชีของบริษัท — คิวรีเดียวต่อตารางที่ชี้มา (รวมทุกปี) */
export async function yearUsage(db: Db, companyId: string, yearId?: string): Promise<Map<string, YearUsageItem[]>> {
  const fks = await referencingColumns(db);
  const tables = [...new Set(fks.map((f) => f.tbl))];
  for (const t of Object.keys(DATE_COL)) if (!tables.includes(t)) tables.push(t);
  const out = new Map<string, Map<string, YearUsageItem>>();
  const yearFilter = yearId ? sql`AND y.id = ${yearId}::uuid` : sql``;
  for (const tbl of tables) {
    const cols = fks.filter((f) => f.tbl === tbl);
    const soft = cols[0]?.soft ?? true;
    const live = sql`${soft ? sql`AND t.deleted_at IS NULL` : sql``} ${tbl === 'doc_header' ? sql`AND NOT t.is_opening` : sql``}`;
    const key = tbl === 'tax_vat_entry' ? sql`CASE WHEN t.vat_kind = 'S' THEN 'vat_s' ELSE 'vat_p' END` : sql`${tbl}::text`;
    const parts = cols.map((f) => f.target === 'gl_period'
      ? sql`SELECT t.id, y.id AS fy, ${key} AS k, p.start_date AS d FROM ${sql.table(tbl)} t JOIN gl_period p ON p.id = t.${sql.ref(f.col)} JOIN gl_fiscal_year y ON y.id = p.fiscal_year_id
             WHERE y.company_id = ${companyId} AND y.deleted_at IS NULL ${yearFilter} ${live}`
      : sql`SELECT t.id, y.id AS fy, ${key} AS k, y.start_date AS d FROM ${sql.table(tbl)} t JOIN gl_fiscal_year y ON y.id = t.${sql.ref(f.col)}
             WHERE y.company_id = ${companyId} AND y.deleted_at IS NULL ${yearFilter} ${live}`);
    const dc = DATE_COL[tbl];
    if (dc) parts.push(sql`SELECT t.id, y.id AS fy, ${key} AS k, t.${sql.ref(dc)} AS d FROM ${sql.table(tbl)} t JOIN gl_fiscal_year y ON y.company_id = t.company_id AND t.${sql.ref(dc)} BETWEEN y.start_date AND y.end_date
             WHERE t.company_id = ${companyId} AND y.deleted_at IS NULL ${yearFilter} ${live}`);
    if (!parts.length) continue;
    const rows = (await sql<{ fy: string; k: string; n: string; first: string | null }>`SELECT fy, k, count(DISTINCT id)::text AS n, min(d)::text AS first
        FROM (${sql.join(parts, sql` UNION ALL `)}) x GROUP BY fy, k`.execute(db)).rows;
    for (const r of rows) {
      const m = out.get(r.fy) ?? new Map<string, YearUsageItem>();
      const label = LABELS[r.k] ?? `อื่น ๆ: ${plain(cols[0]?.tdesc ?? null, tbl)}`;
      m.set(r.k, { key: r.k, label, count: Number(r.n), first: r.first ? r.first.slice(0, 10) : null });
      out.set(r.fy, m);
    }
  }
  const rank = (k: string) => { const i = ORDER.indexOf(k); return i < 0 ? ORDER.length : i; };
  return new Map([...out].map(([fy, m]) => [fy, [...m.values()].filter((x) => x.count > 0).sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))]));
}

type Year = { id: string; code: string; start_date: string; end_date: string };
/** เหตุที่ลบปีนี้ไม่ได้ (null = ลบได้) — ใช้ทั้งหน้ารอบบัญชี (แสดงเป็นคำแนะนำ) และตอนลบจริง */
export function whyNotDeletable(y: Year, years: Year[], items: YearUsageItem[], workDate: string | null): string | null {
  if (years.length <= 1) return `ปีบัญชี ${y.code} เป็นปีเดียวของบริษัท — บริษัทต้องมีปีบัญชีอย่างน้อย 1 ปี (เพิ่มปีที่ถูกต้องก่อน แล้วจึงลบปีนี้)`;
  if (items.length) return `ปีบัญชี ${y.code} ยังมีรายการ: ${items.map((i) => `${i.label} ${i.count.toLocaleString('en-US')}`).join(' · ')} — ลบปีไม่ได้ ถ้าต้องการลบ ให้ยกเลิกและลบรายการเหล่านั้นก่อน (คลิกจำนวนที่หน้ารอบบัญชีเพื่อเปิดรายการ)`;
  const i = years.findIndex((x) => x.id === y.id);
  if (i > 0 && i < years.length - 1) return `ปีบัญชี ${y.code} อยู่ระหว่างปี ${years[i - 1]!.code} กับ ${years[i + 1]!.code} — ลบได้เฉพาะปีแรกสุดหรือปีล่าสุด (ลบปีกลางแล้วรอบบัญชีจะขาดช่วง)`;
  // วันทำการของ session (ไม่ได้เลือก = วันนี้ — เหมือนที่ทั้งโปรแกรมใช้)
  const day = workDate ?? todayIso();
  if (y.start_date <= day && day <= y.end_date) return `ปีบัญชี ${y.code} เป็นปีของวันทำการ ${formatDate(day)} — ลบไม่ได้ ถ้าต้องการลบ ให้เปลี่ยนวันทำการเป็นปีอื่นก่อน (คลิก "ทำงานปี …" ที่แถบบน)`;
  return null;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
export async function liveYears(db: Db, companyId: string): Promise<Year[]> {
  const rows = await db.selectFrom('gl_fiscal_year').select(['id', 'code', 'start_date', 'end_date']).where('company_id', '=', companyId).where('deleted_at', 'is', null).orderBy('start_date').execute();
  return rows.map((r) => ({ id: r.id, code: r.code, start_date: iso(r.start_date), end_date: iso(r.end_date) }));
}

/** ลบปีบัญชีที่ว่าง: ตั้ง deleted_at ที่ปีและ 12 งวด (ไม่ลบจริง) · เพิ่มปีเดิมกลับได้ภายหลัง (ดัชนีไม่ซ้ำนับเฉพาะแถวที่ยังไม่ลบ) */
export async function deleteFiscalYear(db: Db, a: AuthContext & { companyId: string }, id: string) {
  return db.transaction().execute(async (tx) => {
    // ล็อคปีของบริษัทนี้ไว้ระหว่างตรวจ (กันสองคนลบพร้อมกันจนเหลือ 0 ปี)
    await sql`SELECT id FROM gl_fiscal_year WHERE company_id = ${a.companyId} AND deleted_at IS NULL FOR UPDATE`.execute(tx);
    const years = await liveYears(tx, a.companyId);
    const y = years.find((x) => x.id === id);
    if (!y) throw notFound('ปีบัญชี');
    const why = whyNotDeletable(y, years, (await yearUsage(tx, a.companyId, id)).get(id) ?? [], a.workDate);
    if (why) throw badRequest(why);
    const periods = await tx.updateTable('gl_period').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('company_id', '=', a.companyId).where('fiscal_year_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    await tx.updateTable('gl_fiscal_year').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).where('company_id', '=', a.companyId).execute();
    await logActivity(tx, a, { module: 'GL', action: 'DELETE_YEAR', docNo: y.code, table: 'gl_fiscal_year', rowId: id, detail: { start_date: y.start_date, end_date: y.end_date, periods: Number(periods.numUpdatedRows) } });
    return { id, code: y.code };
  });
}

/** เอกสารในปีบัญชี (ผูกงวดของปี หรือลงวันที่ในปี) — หน้ารอบบัญชีเปิดดูเพื่อหาว่าอยู่ที่ไหน */
export async function yearDocuments(db: Db, companyId: string, id: string) {
  const y = (await liveYears(db, companyId)).find((x) => x.id === id);
  if (!y) throw notFound('ปีบัญชี');
  const rows = (await sql<{ id: string; doc_no: string; doc_date: string; doc_class: string; doc_status: string; is_opening: boolean }>`
    SELECT h.id, h.doc_no, h.doc_date::text AS doc_date, h.doc_class, h.doc_status, h.is_opening FROM doc_header h
     WHERE h.company_id = ${companyId} AND h.deleted_at IS NULL AND NOT h.is_opening
       AND (h.doc_date BETWEEN ${y.start_date}::date AND ${y.end_date}::date
            OR h.period_id IN (SELECT p.id FROM gl_period p WHERE p.fiscal_year_id = ${id}) OR h.vat_period_id IN (SELECT p.id FROM gl_period p WHERE p.fiscal_year_id = ${id}))
     ORDER BY h.doc_date, h.doc_no LIMIT 201`.execute(db)).rows;
  return { year: y, more: rows.length > 200, rows: rows.slice(0, 200) };
}
