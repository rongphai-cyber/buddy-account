import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { addDays, todayIso, vatDateTaken, vatOffPeriods, vatStatusAt, type VatStatus } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { companySettings, setSetting } from '../company-template.js';

/**
 * ประวัติการจดทะเบียนภาษีมูลค่าเพิ่ม (HANDOFF 209 · เจ้าของ 29/11/2569
 * "เพื่อตรวจสอบการออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT ให้เห็นในหน้าจอเอกสารชื้อ ขาย")
 * จด/ไม่จด ณ วันที่เอกสาร (sys_vat_registration_history) — ไม่มีประวัติ = ตามค่าตั้ง gen.vat_registered (ค่าเริ่มต้น จด)
 * ค่าตั้ง gen.vat_registered = สถานะวันนี้ (ปรับทุกครั้งที่แก้ประวัติ) · ทุกที่ที่ตัดสิน VAT ของเอกสารใช้ vatStatusOn ตามวันที่เอกสาร
 */
export type VatRow = { id: string; effective_from: string; registered: boolean; pp20_no: string | null; remark: string | null };

export async function vatRows(db: Db, companyId: string): Promise<VatRow[]> {
  return (await sql<VatRow>`SELECT id, effective_from::text AS effective_from, registered, pp20_no, remark FROM sys_vat_registration_history
      WHERE company_id = ${companyId} AND deleted_at IS NULL ORDER BY effective_from`.execute(db)).rows;
}
const fallbackOf = async (db: Db, companyId: string) => (await companySettings(db, companyId))['gen.vat_registered'] !== false;

/** จด/ไม่จด VAT ณ วันที่ (ไม่ระบุ = วันนี้) */
export async function vatStatusOn(db: Db, companyId: string, date?: string | null): Promise<VatStatus<VatRow>> {
  const rows = await vatRows(db, companyId);
  return vatStatusAt(rows, String(date || todayIso()).slice(0, 10), rows.length ? true : await fallbackOf(db, companyId));
}

/** ค่าตอบของหน้าจอเอกสาร (วันที่เอกสาร → มี VAT หรือไม่ และเพราะอะไร) */
export const vatView = (date: string, s: VatStatus<VatRow>) => ({ date, registered: s.registered, reason: s.reason, since: s.since, next_registered_from: s.next_registered_from, pp20_no: s.row?.pp20_no ?? null });

/** ค่าตั้ง gen.vat_registered = สถานะวันนี้ (หน้าจอ/ระบบอื่นที่อ่านค่าตั้งยังได้ค่าปัจจุบัน) */
async function syncSetting(db: Db, companyId: string, userId: string | null) {
  const rows = await vatRows(db, companyId);
  if (rows.length) await setSetting(db, companyId, 'gen.vat_registered', vatStatusAt(rows, todayIso()).registered, userId ?? undefined);
}

/** ชนิดเอกสารที่ตรวจ: ขาย/ลูกหนี้ + ซื้อ/เจ้าหนี้ ที่เป็นเอกสารภาษี (ไม่รวมใบเสนอราคา/ใบสั่ง) */
const CHECK_CLASSES = ['IV', 'HS', 'DR', 'CN', 'AI', 'OI', 'RR', 'HP', 'CP', 'DN', 'AE', 'OE'];
export type VatOffDoc = { id: string; doc_no: string; doc_date: string; doc_class: string; module: string; party_name: string | null; vat_amount: string };
/** เอกสารที่มี VAT แต่ลงวันที่ในช่วงที่ไม่จดทะเบียน (ไม่รวมเอกสารยกเลิก/ยอดยกมา) — ให้เจ้าของตรวจเอกสารเก่า (ระบบไม่แก้ให้เอง) */
export async function vatOffDocs(db: Db, companyId: string, limit = 200): Promise<{ count: number; docs: VatOffDoc[] }> {
  const rows = await vatRows(db, companyId);
  const periods = vatOffPeriods(rows, rows.length ? true : await fallbackOf(db, companyId));
  if (!periods.length) return { count: 0, docs: [] };
  const inPeriod = sql.join(periods.map((p) => sql`(${p.from ? sql`h.doc_date >= ${p.from}::date` : sql`true`} AND ${p.to ? sql`h.doc_date <= ${p.to}::date` : sql`true`})`), sql` OR `);
  const where = sql`h.company_id = ${companyId} AND h.deleted_at IS NULL AND h.doc_status <> 'C' AND NOT h.is_opening AND h.vat_amount <> 0
      AND h.doc_class IN (${sql.join(CHECK_CLASSES)}) AND (${inPeriod})`;
  const count = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_header h WHERE ${where}`.execute(db)).rows[0]?.n ?? 0;
  const docs = (await sql<VatOffDoc>`SELECT h.id, h.doc_no, h.doc_date::text AS doc_date, h.doc_class, h.module, h.party_name, h.vat_amount::text AS vat_amount
      FROM doc_header h WHERE ${where} ORDER BY h.doc_date, h.doc_no LIMIT ${limit}`.execute(db)).rows;
  return { count, docs };
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'รูปแบบวันที่ไม่ถูกต้อง');
const uuid = z.string().uuid();
const body = z.object({
  effective_from: isoDate,
  registered: z.boolean({ required_error: 'เลือก จดทะเบียน หรือ ยกเลิกจดทะเบียน', invalid_type_error: 'เลือก จดทะเบียน หรือ ยกเลิกจดทะเบียน' }),
  pp20_no: z.string().trim().max(30, 'เลขที่ ภ.พ.20 ยาวไม่เกิน 30 ตัวอักษร').nullable().optional().transform((v) => v || null),
  remark: z.string().trim().max(200).nullable().optional().transform((v) => v || null),
});

export function companyVatRoutes(app: FastifyInstance, db: Db) {
  const view = (r: VatRow, rows: VatRow[], today: string) => {
    const next = rows.find((x) => x.effective_from > r.effective_from);
    return { ...r, effective_to: next ? addDays(next.effective_from, -1) : null, in_effect: vatStatusAt(rows, today).row?.id === r.id, future: r.effective_from > today };
  };
  const byId = async (companyId: string, id: string) => {
    const r = (await vatRows(db, companyId)).find((x) => x.id === id);
    if (!r) throw notFound('ประวัติการจดทะเบียน VAT');
    return r;
  };
  const taken = async (companyId: string, date: string, except?: string) => {
    if (vatDateTaken(await vatRows(db, companyId), date, except)) throw badRequest(`มีรายการที่มีผลวันที่ ${date} อยู่แล้ว — แก้รายการนั้นแทน หรือเลือกวันที่อื่น`, [{ field: 'effective_from', message: 'วันที่ซ้ำ' }]);
  };

  /** ประวัติ + สถานะวันนี้ + เอกสารที่มี VAT ในช่วงไม่จด */
  app.get('/api/v1/company/vat-history', async (req) => {
    const a = requireCompany(req);
    const rows = await vatRows(db, a.companyId);
    const today = todayIso();
    return { today, now: vatView(today, await vatStatusOn(db, a.companyId, today)), rows: rows.map((r) => view(r, rows, today)).reverse(), check: await vatOffDocs(db, a.companyId) };
  });

  /** จด/ไม่จด ณ วันที่เอกสาร (หน้าจอเอกสารซื้อ/ขาย) */
  app.get('/api/v1/company/vat-at', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ date: isoDate.optional() }), req.query);
    const date = q.date ?? todayIso();
    return vatView(date, await vatStatusOn(db, a.companyId, date));
  });

  app.post('/api/v1/company/vat-history', async (req) => {
    const a = requireCompany(req);
    const b = parse(body, req.body);
    await taken(a.companyId, b.effective_from);
    return db.transaction().execute(async (tx) => {
      const r = await tx.insertInto('sys_vat_registration_history').values({ company_id: a.companyId, effective_from: b.effective_from, registered: b.registered, pp20_no: b.pp20_no, remark: b.remark, created_by: a.userId } as never).returning('id').executeTakeFirstOrThrow();
      await syncSetting(tx, a.companyId, a.userId);
      await logActivity(tx, a, { module: 'SYS', action: 'ADD', table: 'sys_vat_registration_history', rowId: r.id, detail: { effective_from: b.effective_from, registered: b.registered, pp20_no: b.pp20_no } });
      return { id: r.id };
    });
  });

  app.put('/api/v1/company/vat-history/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(body, req.body);
    const cur = await byId(a.companyId, id);
    await taken(a.companyId, b.effective_from, id);
    return db.transaction().execute(async (tx) => {
      await tx.updateTable('sys_vat_registration_history').set({ effective_from: b.effective_from, registered: b.registered, pp20_no: b.pp20_no, remark: b.remark, updated_by: a.userId } as never)
        .where('id', '=', id).where('company_id', '=', a.companyId).execute();
      await syncSetting(tx, a.companyId, a.userId);
      await logActivity(tx, a, { module: 'SYS', action: 'EDIT', table: 'sys_vat_registration_history', rowId: id, detail: { before: { effective_from: cur.effective_from, registered: cur.registered, pp20_no: cur.pp20_no }, after: { effective_from: b.effective_from, registered: b.registered, pp20_no: b.pp20_no } } });
      return { id };
    });
  });

  app.delete('/api/v1/company/vat-history/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const cur = await byId(a.companyId, id);
    if ((await vatRows(db, a.companyId)).length <= 1) throw badRequest('ต้องมีประวัติการจดทะเบียน VAT อย่างน้อย 1 รายการ — แก้รายการนี้แทนการลบ');
    return db.transaction().execute(async (tx) => {
      await tx.updateTable('sys_vat_registration_history').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', id).where('company_id', '=', a.companyId).execute();
      await syncSetting(tx, a.companyId, a.userId);
      await logActivity(tx, a, { module: 'SYS', action: 'DELETE', table: 'sys_vat_registration_history', rowId: id, detail: { effective_from: cur.effective_from, registered: cur.registered, pp20_no: cur.pp20_no } });
      return { ok: true };
    });
  });
}
