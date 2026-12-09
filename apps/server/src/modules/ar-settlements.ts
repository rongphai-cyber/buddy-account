import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db.js';
import { AppError, parse, requireCompany } from '../http.js';
import { HOLDBACK_MS } from './changes.js';

/**
 * docs/23 ข้อ 9 C4 — ฟีดสถานะรับชำระของใบแจ้งหนี้ที่โปรแกรมต้นทางส่งเข้ามา (WTS-POS / WTS-Spa / WTS-Living)
 *   GET /api/v1/ar-settlements?since=<cursor>&limit=<n>
 * หลังรวมบิลจ่ายที่เคาน์เตอร์ (C3) ใบแจ้งหนี้ของโปรแกรมหนึ่งถูกตัดด้วยใบเสร็จของอีกโปรแกรม → โปรแกรมต้นทางต้องรู้
 * (ไม่อย่างนั้นแก้/ยกเลิกใบนั้นไม่ได้ หรือเก็บเงินซ้ำ)
 * - ใบที่ตอบ = IV/DR ฝั่งลูกหนี้ที่ source_system = ระบบของกุญแจ (X-Source-System หรือระบบที่ผูกกับกุญแจ) เท่านั้น — ใบที่คีย์ใน Buddy/ของโปรแกรมอื่นไม่มา
 * - ไม่ส่ง since (หรือ 0) = ทุกใบของระบบนี้ที่มีการตัดชำระอยู่ (ครั้งแรก) + next_cursor
 * - since = next_cursor ครั้งก่อน → ใบที่การตัดชำระเปลี่ยน (ตัดเพิ่ม/ตัดบางส่วน/ใบเสร็จหรือใบสำคัญที่ตัดถูกยกเลิก/ออกใบใหม่แทน)
 *   อ่านจาก sync_change_log (doc_settlement · doc_header ของใบเสร็จ · gl_journal ของใบสำคัญที่ตัดหนี้) กติกา holdback/cursor เดียวกับ /api/v1/changes
 * - ค่าที่ตอบ = สถานะปัจจุบันทั้งใบ (ไม่ใช่ส่วนต่าง) → รับซ้ำได้ ไม่ต้องสนลำดับ
 */
const query = z.object({
  since: z.string().regex(/^\d{1,18}$/, 'since ต้องเป็นค่า next_cursor ที่ได้ครั้งก่อน (ตัวเลข)').optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});
const SYS_RE = /^[a-z][a-z0-9-]{1,29}$/;

/** ระบบต้นทางของผู้เรียก: X-Source-System หรือระบบที่ผูกกับกุญแจ (ต้องใช้กุญแจ API) */
async function callerSystem(db: Db, req: FastifyRequest, companyId: string) {
  const a = req.auth!;
  if (!a.apiKeyId) throw new AppError(400, 'NO_SOURCE_SYSTEM', 'ฟีดนี้สำหรับโปรแกรมที่ส่งใบแจ้งหนี้เข้ามา — เรียกด้วยกุญแจ API ของโปรแกรมนั้น (หน้าจอ Buddy ดูได้ที่ รับชำระหนี้)');
  const key = await db.selectFrom('sys_api_key').select('source_system').where('id', '=', a.apiKeyId).where('company_id', '=', companyId).executeTakeFirstOrThrow();
  const h = req.headers['x-source-system'];
  const sys = (Array.isArray(h) ? h[0] : h)?.trim() || null;
  if (sys !== null && !SYS_RE.test(sys)) throw new AppError(400, 'BAD_SOURCE', 'X-Source-System ต้องเป็นตัวพิมพ์เล็ก a-z ตัวเลข และ - ยาว 2–30 ตัว เช่น wts-pos');
  if (sys && key.source_system && sys !== key.source_system) throw new AppError(403, 'SOURCE_MISMATCH', `กุญแจ API นี้ผูกกับระบบ ${key.source_system} — ใช้กุญแจของระบบ ${sys} หรือแก้ "ระบบที่ใช้กุญแจ" ที่หน้ากุญแจ API`);
  const own = sys ?? key.source_system;
  if (!own) throw new AppError(400, 'NO_SOURCE_SYSTEM', 'ไม่รู้ว่าเป็นโปรแกรมใด — ส่ง X-Source-System (เช่น wts-pos) หรือตั้ง "ระบบที่ใช้กุญแจ" ที่หน้ากุญแจ API');
  return own;
}

type Settlement = { invoice_id: string; doc_no: string | null; doc_date: string | null; source_system: string | null; source_ref: string | null; amount: string; status: 'active' | 'cancelled' };
type Invoice = { id: string; doc_class: string; doc_no: string; doc_date: string; source_ref: string | null; amount: string; outstanding: string; cancelled: boolean; settled_at: string | null };

/** สถานะปัจจุบันของใบแจ้งหนี้ (ids = null → ทุกใบของระบบนี้ที่มีการตัดชำระที่ยังไม่ถูกลบ) */
async function invoices(db: Db, companyId: string, own: string, ids: string[] | null) {
  if (ids && !ids.length) return [];
  const filter = ids ? sql`AND h.id = ANY(${ids}::uuid[])` : sql`AND EXISTS (SELECT 1 FROM doc_settlement s WHERE s.invoice_header_id = h.id AND s.deleted_at IS NULL)`;
  const heads = (await sql<Omit<Invoice, 'outstanding' | 'settled_at'> & { net: string }>`
    SELECT h.id, h.doc_class, h.doc_no, to_char(h.doc_date, 'YYYY-MM-DD') AS doc_date, h.source_ref, h.net_amount::text AS amount, h.net_amount::text AS net,
           (h.doc_status = 'C' OR h.deleted_at IS NOT NULL) AS cancelled
      FROM doc_header h
     WHERE h.company_id = ${companyId} AND h.module = 'AR' AND h.doc_class IN ('IV', 'DR') AND h.source_system = ${own} ${filter}
     ORDER BY h.doc_date, h.doc_no, h.id`.execute(db)).rows;
  if (!heads.length) return [];
  // การตัดชำระที่ยังไม่ถูกลบ (ใบเสร็จออกใบใหม่แทน = แถวเดิมถูกลบ → ไม่มา) · ใบเสร็จ/ใบสำคัญยกเลิกหรือลบ = cancelled ไม่นับในยอดคงค้าง
  const rows = (await sql<Settlement>`
    SELECT s.invoice_header_id AS invoice_id, coalesce(p.doc_no, j.voucher_no) AS doc_no, to_char(coalesce(p.doc_date, j.voucher_date), 'YYYY-MM-DD') AS doc_date,
           coalesce(p.source_system, j.source_system) AS source_system, coalesce(p.source_ref, j.source_ref) AS source_ref, s.amount::text AS amount,
           CASE WHEN coalesce(p.doc_status, j.doc_status) = 'C' OR coalesce(p.deleted_at, j.deleted_at) IS NOT NULL THEN 'cancelled' ELSE 'active' END AS status
      FROM doc_settlement s
      LEFT JOIN doc_header p ON p.id = s.payment_header_id
      LEFT JOIN gl_journal j ON j.id = s.payment_journal_id
     WHERE s.company_id = ${companyId} AND s.deleted_at IS NULL AND s.invoice_header_id = ANY(${heads.map((h) => h.id)}::uuid[])
     ORDER BY s.invoice_header_id, coalesce(p.doc_date, j.voucher_date), coalesce(p.doc_no, j.voucher_no), s.id`.execute(db)).rows;
  // ยอดคงค้าง = ยอดใบ − ที่ตัดด้วยเอกสารที่ไม่ยกเลิก (คำนวณใน SQL numeric · ข้อความทศนิยม)
  const sums = new Map((await sql<{ id: string; outstanding: string; settled_at: string | null }>`
    SELECT h.id, (h.net_amount - coalesce(sum(s.amount) FILTER (WHERE s.id IS NOT NULL AND coalesce(p.doc_status, j.doc_status) <> 'C' AND coalesce(p.deleted_at, j.deleted_at) IS NULL), 0))::text AS outstanding,
           to_char(max(coalesce(p.doc_date, j.voucher_date)) FILTER (WHERE s.id IS NOT NULL AND coalesce(p.doc_status, j.doc_status) <> 'C' AND coalesce(p.deleted_at, j.deleted_at) IS NULL), 'YYYY-MM-DD') AS settled_at
      FROM doc_header h
      LEFT JOIN doc_settlement s ON s.invoice_header_id = h.id AND s.deleted_at IS NULL
      LEFT JOIN doc_header p ON p.id = s.payment_header_id
      LEFT JOIN gl_journal j ON j.id = s.payment_journal_id
     WHERE h.company_id = ${companyId} AND h.id = ANY(${heads.map((h) => h.id)}::uuid[])
     GROUP BY h.id, h.net_amount`.execute(db)).rows.map((r) => [r.id, r]));
  const by = new Map<string, Omit<Settlement, 'invoice_id'>[]>();
  for (const { invoice_id, ...s } of rows) by.set(invoice_id, [...(by.get(invoice_id) ?? []), s]);
  return heads.map(({ net: _net, ...h }) => ({ ...h, outstanding: sums.get(h.id)!.outstanding, settled_at: sums.get(h.id)!.settled_at, settlements: by.get(h.id) ?? [] }));
}

export function arSettlementRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/ar-settlements', async (req) => {
    const a = requireCompany(req);
    const q = parse(query, req.query);
    const own = await callerSystem(db, req, a.companyId);
    const settled = sql`changed_at <= now() - make_interval(secs => ${HOLDBACK_MS() / 1000}::double precision)`;
    const upto = (await sql<{ s: string | null }>`SELECT max(seq)::text AS s FROM sync_change_log WHERE company_id = ${a.companyId} AND ${settled}`.execute(db)).rows[0]?.s ?? '0';
    const since = q.since && q.since !== '0' ? q.since : null;
    if (!since) return { items: await invoices(db, a.companyId, own, null), next_cursor: upto, more: false, full: true };
    const log = (await sql<{ seq: string; table_name: string; row_id: string }>`SELECT seq::text AS seq, table_name, row_id FROM sync_change_log
        WHERE company_id = ${a.companyId} AND seq > ${since}::bigint AND seq <= ${upto}::bigint AND table_name IN ('doc_settlement', 'doc_header', 'gl_journal')
        ORDER BY seq LIMIT ${q.limit}`.execute(db)).rows;
    const pick = (t: string) => [...new Set(log.filter((l) => l.table_name === t).map((l) => l.row_id))];
    const [sIds, hIds, jIds] = [pick('doc_settlement'), pick('doc_header'), pick('gl_journal')];
    // แถวที่เปลี่ยน → ใบแจ้งหนี้ที่เกี่ยว: แถวตัดชำระเอง · ใบเสร็จ (สถานะเปลี่ยน เช่น ยกเลิก) · ใบสำคัญที่ใช้ตัดหนี้
    const inv = sIds.length || hIds.length || jIds.length ? (await sql<{ id: string }>`
      SELECT DISTINCT s.invoice_header_id AS id FROM doc_settlement s
       WHERE s.company_id = ${a.companyId}
         AND (s.id = ANY(${sIds}::uuid[]) OR s.payment_header_id = ANY(${hIds}::uuid[]) OR s.payment_journal_id = ANY(${jIds}::uuid[]))`.execute(db)).rows.map((r) => r.id) : [];
    const more = log.length === q.limit;
    const next = more ? log.at(-1)!.seq : BigInt(upto) > BigInt(since) ? upto : since;
    return { items: await invoices(db, a.companyId, own, inv), next_cursor: next, more, full: false };
  });
}
