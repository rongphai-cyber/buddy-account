import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db.js';
import { badRequest, conflict, forbidden, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { dropStored } from './company-images.js';
import { fileKey, fileStore, offloadFiles } from '../storage/index.js';
import { fileHeaders, loadStored, MAX_ATTACH_BYTES, MAX_ATTACH_FILES, prepareUpload } from './attachments.js';
import { allowedFor } from './permissions.js';

/**
 * กล่องบิล (เจ้าของ 13/12/2569 "ถ่ายรูปจากมือถือ เพื่อถ่ายบิล ใบเสร็จต่างๆ แทนระบบสแกน โดยใครก็ได้ที่ login เพื่อถ่ายไว้ก่อนสะสมเข้า Folder แต่ละหมวด แต่ละเดือน เพื่อนำลงบัญชี โดย AI")
 * - ผู้ใช้ทุกคนของบริษัท (ไม่ต้องมีสิทธิ์เมนู · ผู้ใช้ดูอย่างเดียวก็ส่งได้): ส่งรูป/PDF เข้ากล่อง · เห็น/ลบเฉพาะบิลของตัวเองที่ยังรอลงบัญชี
 * - ฝ่ายบัญชี (สิทธิ์ สมุดรายวัน GL.JNL): ดูทุกบิลตามเดือน × หมวด · ย้ายหมวด/เดือน · ทำเป็น "ไม่ใช้" · ตั้งหมวด
 * - ลงบัญชี: หน้า AI อ่านบิล → นำเข้าใบสำคัญ — บิลที่ลงแล้วย้ายไฟล์ไปเป็นไฟล์แนบของใบสำคัญ (postBillToJournal ในทรานแซกชันเดียวกับการนำเข้า)
 * - ไม่เรียก AI ตอนส่ง (ไม่มีค่า AI) · รูปย่อในมือถือก่อนส่ง
 */
export const BILL_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const BILL_KIND_TEXT = 'รูป (JPG PNG WEBP) หรือ PDF';

/** หมวดตั้งต้นของบริษัทที่ยังไม่เคยตั้งหมวด (แก้/ลบ/เพิ่มได้ที่หน้ากล่องบิลของฝ่ายบัญชี) */
const DEFAULT_CATEGORIES: Array<[string, string, string, string]> = [
  ['C01', '⛽', 'ค่าน้ำมัน', 'Fuel'],
  ['C02', '🍽', 'ค่ารับรอง', 'Entertainment'],
  ['C03', '📦', 'วัสดุสำนักงาน', 'Office supplies'],
  ['C04', '💡', 'น้ำ-ไฟ-เน็ต', 'Utilities'],
  ['C05', '🚗', 'ค่าเดินทาง', 'Travel'],
  ['C06', '🛒', 'ซื้อสินค้า', 'Purchases'],
  ['C99', '➕', 'อื่นๆ', 'Other'],
];

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'เดือนไม่ถูกต้อง — ใช้รูปแบบ ปปปป-ดด');
const firstDay = (m: string) => `${m}-01`;
const idParam = z.object({ id: z.string().uuid() });
const mb = (n: number) => (n / 1024 / 1024).toFixed(1);

type Cat = { id: string; code: string; name_th: string; name_en: string | null; icon: string | null; journal_book_id: string | null; credit_account_id: string | null; sort: number };

async function categories(db: Db, companyId: string, userId: string): Promise<Cat[]> {
  const list = () => db.selectFrom('gl_bill_category').select(['id', 'code', 'name_th', 'name_en', 'icon', 'journal_book_id', 'credit_account_id', 'sort'])
    .where('company_id', '=', companyId).where('deleted_at', 'is', null).orderBy('sort').orderBy('code').execute();
  const rows = await list();
  if (rows.length) return rows;
  // ยังไม่เคยมีหมวดเลย (นับรวมที่ลบแล้ว) → ใส่หมวดตั้งต้น · ลบหมวดหมดแล้วไม่ใส่ซ้ำ
  const ever = await db.selectFrom('gl_bill_category').select(sql<number>`count(*)::int`.as('n')).where('company_id', '=', companyId).executeTakeFirstOrThrow();
  if (ever.n) return rows;
  await db.insertInto('gl_bill_category').values(DEFAULT_CATEGORIES.map(([code, icon, name_th, name_en], i) => ({ company_id: companyId, code, icon, name_th, name_en, sort: (i + 1) * 10, created_by: userId, updated_by: userId })))
    .onConflict((oc) => oc.doNothing()).execute();
  return list();
}

/** สถานะที่แสดง: ลงแล้ว = P และใบสำคัญยังใช้งาน (ยกเลิก/ลบใบสำคัญ = กลับเป็นรอลงบัญชี) */
const SHOWN = sql<string>`CASE WHEN b.status = 'P' AND b.journal_id IS NOT NULL AND (j.id IS NULL OR j.doc_status = 'C' OR j.deleted_at IS NOT NULL) THEN 'W' ELSE b.status END`;

export function billInboxRoutes(app: FastifyInstance, db: Db) {
  // ---------- ผู้ใช้ทุกคน (มือถือ) ----------
  app.get('/api/v1/bill-inbox/categories', async (req) => {
    const a = requireCompany(req);
    return { rows: await categories(db, a.companyId, a.userId) };
  });

  /** บิลของฉันในเดือนนั้น (ไม่ส่งเดือน = 2 เดือนล่าสุด) */
  app.get('/api/v1/bill-inbox/mine', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ month: month.optional() }), req.query);
    const rows = (await sql<{ id: string; category_id: string | null; category: string | null; icon: string | null; bill_month: string; amount: string | null; note: string | null; name: string; mime: string; bytes: number; created_at: string; status: string; voucher_no: string | null }>`
      SELECT b.id, b.category_id, c.name_th AS category, c.icon, to_char(b.bill_month, 'YYYY-MM-DD') AS bill_month, b.amount::text, b.note, b.name, b.mime, b.bytes, b.created_at,
        ${SHOWN} AS status, CASE WHEN j.doc_status <> 'C' AND j.deleted_at IS NULL THEN j.voucher_no END AS voucher_no
      FROM gl_bill_inbox b LEFT JOIN gl_bill_category c ON c.id = b.category_id LEFT JOIN gl_journal j ON j.id = b.journal_id
      WHERE b.company_id = ${a.companyId} AND b.created_by = ${a.userId} AND b.deleted_at IS NULL
        AND ${q.month ? sql`b.bill_month = ${firstDay(q.month)}::date` : sql`b.created_at >= now() - interval '62 days'`}
      ORDER BY b.created_at DESC LIMIT 500`.execute(db)).rows;
    return { rows, max_bytes: MAX_ATTACH_BYTES, types: BILL_TYPES };
  });

  app.post('/api/v1/bill-inbox', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({
      category_id: z.string().uuid().nullable().optional(),
      month: month.optional(),
      amount: z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, 'ยอดเงินไม่ถูกต้อง — ใส่ตัวเลข เช่น 1200.50').nullable().optional(),
      note: z.string().trim().max(200, 'หมายเหตุยาวเกิน 200 ตัวอักษร').nullable().optional(),
      name: z.string().trim().min(1, 'ไม่มีชื่อไฟล์').max(200),
      mime: z.string().trim().max(100),
      data: z.string().min(1, 'ไฟล์ว่าง').max(Math.ceil(MAX_ATTACH_BYTES * 4 / 3) + 16, `ไฟล์ใหญ่เกิน ${mb(MAX_ATTACH_BYTES)} MB — ถ่ายใหม่ หรือแบ่ง PDF`).regex(/^[A-Za-z0-9+/=]+$/, 'ข้อมูลไฟล์ไม่ถูกต้อง — ถ่าย/เลือกไฟล์ใหม่'),
      original_bytes: z.number().int().min(0).max(200 * 1024 * 1024).optional(),
    }), req.body);
    const { body, stored, encoding, mime } = prepareUpload(b, BILL_TYPES, BILL_KIND_TEXT);
    if (b.category_id) {
      const c = await db.selectFrom('gl_bill_category').select('id').where('id', '=', b.category_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!c) throw notFound('หมวดของกล่องบิล');
    }
    // เดือนของบิล: หน้ามือถือส่งเดือนที่ถ่าย (วันนี้) · ไม่ส่ง = เดือนปัจจุบัน (ไม่ใช้วันทำการของฝ่ายบัญชี)
    const m = b.month ?? new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
    let key: string | null = null;
    if (offloadFiles()) { key = fileKey(a.companyId, 'attachment', mime); await fileStore().put(key, stored, encoding ? 'application/gzip' : mime); }
    try {
      return await db.transaction().execute(async (tx) => {
        const r = await tx.insertInto('gl_bill_inbox').values({
          company_id: a.companyId, category_id: b.category_id ?? null, bill_month: firstDay(m), amount: b.amount || null, note: b.note || null, name: b.name, mime,
          original_bytes: Math.max(b.original_bytes ?? 0, body.length), bytes: stored.length, encoding, data: key ? '' : stored.toString('base64'), storage_key: key,
          status: 'W', created_by: a.userId, updated_by: a.userId,
        }).returning('id').executeTakeFirstOrThrow();
        await logActivity(tx, a, { module: 'GL', action: 'BILL_IN', docNo: null, table: 'gl_bill_inbox', rowId: r.id, detail: { name: b.name, bytes: stored.length, month: m } });
        return { id: r.id, bytes: stored.length, month: m };
      });
    } catch (e) {
      await dropStored(a.companyId, key);
      throw e;
    }
  });

  /** ลบบิลที่ส่งผิด: เจ้าของบิลเท่านั้น และยังไม่ได้ลงบัญชี */
  app.delete('/api/v1/bill-inbox/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(idParam, req.params);
    const key = await db.transaction().execute(async (tx) => {
      const r = await tx.selectFrom('gl_bill_inbox').select(['name', 'status', 'created_by', 'storage_key', 'attachment_id']).where('id', '=', p.id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!r) throw notFound('บิลในกล่องบิล');
      if (r.created_by !== a.userId) throw forbidden('ลบได้เฉพาะบิลที่คุณส่งเอง — บิลของคนอื่น ฝ่ายบัญชีทำเป็น "ไม่ใช้" ได้');
      if (r.status === 'P' || r.attachment_id) throw badRequest(`บิล ${r.name} ลงบัญชีแล้ว — ลบไม่ได้ (ไฟล์อยู่ในไฟล์แนบของใบสำคัญ)`);
      await tx.updateTable('gl_bill_inbox').set({ data: '', storage_key: null, deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', p.id).execute();
      await logActivity(tx, a, { module: 'GL', action: 'BILL_DELETE', docNo: null, table: 'gl_bill_inbox', rowId: p.id, detail: { name: r.name } });
      return r.storage_key;
    });
    await dropStored(a.companyId, key);
    return { ok: true };
  });

  /** เปิดรูป/PDF: ผู้ส่งเอง หรือผู้มีสิทธิ์ดูสมุดรายวัน · ลงแล้ว = อ่านจากไฟล์แนบของใบสำคัญ */
  app.get('/api/v1/bill-inbox/:id/file', async (req, reply) => {
    const a = requireCompany(req);
    const p = parse(idParam, req.params);
    const r = await db.selectFrom('gl_bill_inbox').select(['name', 'mime', 'encoding', 'data', 'storage_key', 'created_by', 'attachment_id'])
      .where('id', '=', p.id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!r) throw notFound('บิลในกล่องบิล');
    if (r.created_by !== a.userId && !(await allowedFor(db, a, 'GL.JNL', 'read')).allowed) throw forbidden('เปิดได้เฉพาะบิลที่คุณส่งเอง — ฝ่ายบัญชี (สิทธิ์ดูสมุดรายวัน) เปิดได้ทุกบิล');
    const src = r.attachment_id
      ? await db.selectFrom('doc_attachment').select(['name', 'mime', 'encoding', 'data', 'storage_key']).where('id', '=', r.attachment_id).where('company_id', '=', a.companyId).executeTakeFirst()
      : r;
    const body = src ? await loadStored(a.companyId, src) : null;
    if (!body?.length) throw notFound('ไฟล์ของบิล (ไฟล์แนบของใบสำคัญถูกลบแล้ว)');
    fileHeaders(reply, r, false);
    return body;
  });

  // ---------- ฝ่ายบัญชี (สิทธิ์สมุดรายวัน) ----------
  /** โฟลเดอร์: หมวด × สถานะ ของเดือน */
  app.get('/api/v1/bill-inbox/summary', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ month }), req.query);
    const cats = await categories(db, a.companyId, a.userId);
    const counts = (await sql<{ category_id: string | null; status: string; n: number; amount: string | null }>`
      SELECT b.category_id, ${SHOWN} AS status, count(*)::int AS n, sum(b.amount)::text AS amount
      FROM gl_bill_inbox b LEFT JOIN gl_journal j ON j.id = b.journal_id
      WHERE b.company_id = ${a.companyId} AND b.deleted_at IS NULL AND b.bill_month = ${firstDay(q.month)}::date GROUP BY 1, 2`.execute(db)).rows;
    // เดือนที่ยังมีบิลรอลงบัญชี (เตือนเดือนที่ค้าง)
    const pending = (await sql<{ m: string; n: number }>`SELECT to_char(b.bill_month, 'YYYY-MM') AS m, count(*)::int AS n FROM gl_bill_inbox b LEFT JOIN gl_journal j ON j.id = b.journal_id
      WHERE b.company_id = ${a.companyId} AND b.deleted_at IS NULL AND ${SHOWN} = 'W' GROUP BY 1 ORDER BY 1`.execute(db)).rows;
    return { categories: cats, counts, pending };
  });

  app.get('/api/v1/bill-inbox', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ month, category_id: z.string().optional(), status: z.enum(['W', 'P', 'X']).optional() }), req.query);
    const cat = q.category_id === 'none' ? sql`b.category_id IS NULL` : q.category_id ? sql`b.category_id = ${z.string().uuid().parse(q.category_id)}` : sql`true`;
    const rows = (await sql<{ id: string; category_id: string | null; bill_month: string; amount: string | null; note: string | null; name: string; mime: string; bytes: number; created_at: string; created_by_name: string | null; status: string; journal_id: string | null; voucher_no: string | null }>`
      SELECT * FROM (SELECT b.id, b.category_id, to_char(b.bill_month, 'YYYY-MM-DD') AS bill_month, b.amount::text, b.note, b.name, b.mime, b.bytes, b.created_at,
        coalesce(u.display_name, u.username) AS created_by_name, ${SHOWN} AS status,
        CASE WHEN j.doc_status <> 'C' AND j.deleted_at IS NULL THEN j.id END AS journal_id, CASE WHEN j.doc_status <> 'C' AND j.deleted_at IS NULL THEN j.voucher_no END AS voucher_no
      FROM gl_bill_inbox b LEFT JOIN sys_user u ON u.id = b.created_by LEFT JOIN gl_journal j ON j.id = b.journal_id
      WHERE b.company_id = ${a.companyId} AND b.deleted_at IS NULL AND b.bill_month = ${firstDay(q.month)}::date AND ${cat}) x
      WHERE ${q.status ? sql`x.status = ${q.status}` : sql`true`} ORDER BY x.created_at LIMIT 2000`.execute(db)).rows;
    return { rows };
  });

  /** ฝ่ายบัญชี: ย้ายหมวด/เดือน · ไม่ใช้ (X) / กลับมารอลงบัญชี (W) / ทำเป็นลงแล้ว (P · ลงบัญชีเองนอกกล่องบิล) */
  app.put('/api/v1/bill-inbox/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(idParam, req.params);
    const b = parse(z.object({ category_id: z.string().uuid().nullable().optional(), month: month.optional(), status: z.enum(['W', 'P', 'X']).optional(), note: z.string().trim().max(200).nullable().optional() }), req.body);
    return db.transaction().execute(async (tx) => {
      const r = (await sql<{ name: string; status: string; shown: string }>`SELECT b.name, b.status, ${SHOWN} AS shown FROM gl_bill_inbox b LEFT JOIN gl_journal j ON j.id = b.journal_id
        WHERE b.id = ${p.id} AND b.company_id = ${a.companyId} AND b.deleted_at IS NULL FOR UPDATE OF b`.execute(tx)).rows[0];
      if (!r) throw notFound('บิลในกล่องบิล');
      if (b.status && b.status !== r.shown && r.shown === 'P' && r.status === 'P') {
        const linked = await tx.selectFrom('gl_bill_inbox').select('journal_id').where('id', '=', p.id).executeTakeFirstOrThrow();
        if (linked.journal_id) throw badRequest(`บิล ${r.name} ลงบัญชีในใบสำคัญแล้ว — ยกเลิกใบสำคัญนั้นก่อน บิลจะกลับมารอลงบัญชีเอง`);
      }
      if (b.category_id) {
        const c = await tx.selectFrom('gl_bill_category').select('id').where('id', '=', b.category_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
        if (!c) throw notFound('หมวดของกล่องบิล');
      }
      const set: Record<string, unknown> = { updated_by: a.userId };
      if (b.category_id !== undefined) set.category_id = b.category_id;
      if (b.month) set.bill_month = firstDay(b.month);
      if (b.note !== undefined) set.note = b.note || null;
      if (b.status) { set.status = b.status; if (b.status === 'W' && r.status === 'P') set.journal_id = null; }
      await tx.updateTable('gl_bill_inbox').set(set as never).where('id', '=', p.id).execute();
      await logActivity(tx, a, { module: 'GL', action: 'BILL_EDIT', docNo: null, table: 'gl_bill_inbox', rowId: p.id, detail: { name: r.name, ...b } });
      return { ok: true };
    });
  });

  // ---------- หมวด (ฝ่ายบัญชี) ----------
  const catBody = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,10}$/, 'รหัสหมวด: ตัวอักษร/ตัวเลขไม่เกิน 10 ตัว').optional(),
    name_th: z.string().trim().min(1, 'ใส่ชื่อหมวด').max(100),
    name_en: z.string().trim().max(100).nullable().optional(),
    icon: z.string().trim().max(10).nullable().optional(),
    journal_book_id: z.string().uuid().nullable().optional(),
    credit_account_id: z.string().uuid().nullable().optional(),
    sort: z.number().int().min(0).max(9999).optional(),
  });
  const checkRefs = async (companyId: string, b: z.infer<typeof catBody>) => {
    if (b.journal_book_id && !(await db.selectFrom('gl_journal_book').select('id').where('id', '=', b.journal_book_id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst())) throw notFound('สมุดรายวัน');
    if (b.credit_account_id && !(await db.selectFrom('gl_account').select('id').where('id', '=', b.credit_account_id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst())) throw notFound('บัญชีที่จ่าย');
  };
  app.post('/api/v1/bill-inbox/categories', async (req) => {
    const a = requireCompany(req);
    const b = parse(catBody, req.body);
    await checkRefs(a.companyId, b);
    return db.transaction().execute(async (tx) => {
      const all = await tx.selectFrom('gl_bill_category').select(['code', 'sort']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      let code = b.code;
      if (!code) { let n = 1; while (all.some((x) => x.code === `C${String(n).padStart(2, '0')}`)) n++; code = `C${String(n).padStart(2, '0')}`; }
      if (all.some((x) => x.code === code)) throw conflict(`มีหมวดรหัส ${code} อยู่แล้ว — ใช้รหัสอื่น`);
      const r = await tx.insertInto('gl_bill_category').values({ company_id: a.companyId, code, name_th: b.name_th, name_en: b.name_en || null, icon: b.icon || null,
        journal_book_id: b.journal_book_id ?? null, credit_account_id: b.credit_account_id ?? null, sort: b.sort ?? Math.max(0, ...all.map((x) => x.sort)) + 10, created_by: a.userId, updated_by: a.userId }).returning('id').executeTakeFirstOrThrow();
      await logActivity(tx, a, { module: 'GL', action: 'ADD', docNo: code, table: 'gl_bill_category', rowId: r.id, detail: { name_th: b.name_th } });
      return { id: r.id, code };
    });
  });
  app.put('/api/v1/bill-inbox/categories/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(idParam, req.params);
    const b = parse(catBody, req.body);
    await checkRefs(a.companyId, b);
    return db.transaction().execute(async (tx) => {
      const c = await tx.selectFrom('gl_bill_category').select(['code']).where('id', '=', p.id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!c) throw notFound('หมวดของกล่องบิล');
      if (b.code && b.code !== c.code && await tx.selectFrom('gl_bill_category').select('id').where('company_id', '=', a.companyId).where('code', '=', b.code).where('deleted_at', 'is', null).executeTakeFirst()) throw conflict(`มีหมวดรหัส ${b.code} อยู่แล้ว — ใช้รหัสอื่น`);
      await tx.updateTable('gl_bill_category').set({ code: b.code ?? c.code, name_th: b.name_th, name_en: b.name_en || null, icon: b.icon || null, journal_book_id: b.journal_book_id ?? null,
        credit_account_id: b.credit_account_id ?? null, ...(b.sort !== undefined ? { sort: b.sort } : {}), updated_by: a.userId }).where('id', '=', p.id).execute();
      await logActivity(tx, a, { module: 'GL', action: 'EDIT', docNo: b.code ?? c.code, table: 'gl_bill_category', rowId: p.id, detail: b });
      return { ok: true };
    });
  });
  app.delete('/api/v1/bill-inbox/categories/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(idParam, req.params);
    return db.transaction().execute(async (tx) => {
      const c = await tx.selectFrom('gl_bill_category').select(['code', 'name_th']).where('id', '=', p.id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!c) throw notFound('หมวดของกล่องบิล');
      const w = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_bill_inbox b LEFT JOIN gl_journal j ON j.id = b.journal_id
        WHERE b.company_id = ${a.companyId} AND b.category_id = ${p.id} AND b.deleted_at IS NULL AND ${SHOWN} = 'W'`.execute(tx)).rows[0]!.n;
      if (w) throw badRequest(`หมวด ${c.name_th} ยังมีบิลรอลงบัญชี ${w} ใบ — ลงบัญชี ย้ายหมวด หรือทำเป็น "ไม่ใช้" ก่อน`);
      await tx.updateTable('gl_bill_category').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', p.id).execute();
      await logActivity(tx, a, { module: 'GL', action: 'DELETE', docNo: c.code, table: 'gl_bill_category', rowId: p.id, detail: { name_th: c.name_th } });
      return { ok: true };
    });
  });
}

/**
 * นำเข้าใบสำคัญจากหน้า AI อ่านบิล (journal-import commit): บิลในกล่อง → ลงแล้ว + ย้ายไฟล์ไปเป็นไฟล์แนบของใบสำคัญ (ไม่เก็บซ้ำ 2 ที่)
 * ทรานแซกชันเดียวกับการสร้างใบสำคัญ · บิลที่ลงอยู่แล้ว/ถูกลบ/ไม่ใช่ของบริษัทนี้ = ข้าม (ไม่ทำให้นำเข้าล้ม)
 * ใบสำคัญเดิมถูกยกเลิก/ลบ (บิลกลับมารอลงบัญชี) แล้วลงใหม่ = ย้ายไฟล์จากไฟล์แนบของใบเดิมมาใบใหม่
 */
export async function postBillToJournal(db: Db, a: { companyId: string; userId: string }, inboxId: string, journalId: string, voucherNo: string) {
  const r = (await sql<{ name: string; mime: string; original_bytes: number; bytes: number; encoding: string | null; data: string; storage_key: string | null; attachment_id: string | null; shown: string }>`
    SELECT b.name, b.mime, b.original_bytes, b.bytes, b.encoding, b.data, b.storage_key, b.attachment_id, ${SHOWN} AS shown
    FROM gl_bill_inbox b LEFT JOIN gl_journal j ON j.id = b.journal_id
    WHERE b.id = ${inboxId} AND b.company_id = ${a.companyId} AND b.deleted_at IS NULL FOR UPDATE OF b`.execute(db)).rows[0];
  if (!r || r.shown === 'P') return false;
  const old = r.attachment_id ? await db.selectFrom('doc_attachment').select(['name', 'mime', 'original_bytes', 'bytes', 'encoding', 'data', 'storage_key'])
    .where('id', '=', r.attachment_id).where('company_id', '=', a.companyId).executeTakeFirst() : null;
  const src = old ?? r;
  const cur = (await sql<{ n: number; last: number | null }>`SELECT count(*)::int AS n, max(line_no) AS last FROM doc_attachment WHERE company_id = ${a.companyId} AND journal_id = ${journalId} AND deleted_at IS NULL`.execute(db)).rows[0]!;
  let attachmentId: string | null = r.attachment_id;
  if (cur.n < MAX_ATTACH_FILES && (src.data || src.storage_key)) {
    attachmentId = (await sql<{ id: string }>`INSERT INTO doc_attachment (company_id, journal_id, line_no, name, mime, original_bytes, bytes, encoding, data, storage_key, created_by)
      VALUES (${a.companyId}, ${journalId}, ${(cur.last ?? 0) + 1}, ${src.name}, ${src.mime}, ${src.original_bytes}, ${src.bytes}, ${src.encoding}, ${src.data}, ${src.storage_key}, ${a.userId}) RETURNING id`.execute(db)).rows[0]!.id;
    // ไฟล์ย้ายแล้ว: ล้างจากที่เดิม (ไฟล์แนบของใบสำคัญที่ยกเลิก/ลบ หรือแถวในกล่องบิล) — ไม่มีไฟล์เดียวกัน 2 แถว
    if (old) await db.updateTable('doc_attachment').set({ data: '', storage_key: null, deleted_at: sql`coalesce(deleted_at, now())` as never, updated_by: a.userId }).where('id', '=', r.attachment_id!).execute();
  }
  const moved = attachmentId && attachmentId !== r.attachment_id;
  await db.updateTable('gl_bill_inbox').set({ status: 'P', journal_id: journalId, attachment_id: attachmentId, ...(moved && !old ? { data: '', storage_key: null } : {}), updated_by: a.userId })
    .where('id', '=', inboxId).execute();
  await logActivity(db, a, { module: 'GL', action: 'BILL_POST', docNo: voucherNo, table: 'gl_bill_inbox', rowId: inboxId, detail: { name: r.name, attachment_id: attachmentId } });
  return true;
}
