import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { checkTaxId, customerCodeByPhone, customerCodeByTax, nameKey, phoneLast4, thaiMobile } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';

/**
 * ลูกค้าคนเดียวกันทุกโปรแกรม (docs/23 ข้อ 9 C1 · เจ้าของ "ใช้ค่าแนะนำ" 09/12/2569)
 * POST /api/v1/customers/ensure — หา หรือสร้าง ลูกค้ารหัสกลางของบริษัทที่เข้าระบบอยู่ (บริษัทจาก session/กุญแจ ไม่รับจากคำขอ)
 * - เบอร์มือถือ → M<เบอร์ 10 หลัก> · เลขผู้เสียภาษี 13 หลัก + สาขา 5 หลัก → T<เลข13><สาขา5> (ส่งทั้งสองอย่าง = ใช้เลขผู้เสียภาษี)
 * - กันสร้างซ้ำพร้อมกัน: ล็อกของทรานแซกชันตาม (บริษัท, รหัส) แล้ว INSERT … ON CONFLICT (company_id, code) DO NOTHING
 * - เลขผู้เสียภาษี + สาขาเดียวกันมีลูกค้าที่ใช้อยู่แล้ว (รหัสเดิม) → คืนรายนั้น ไม่สร้าง T… ซ้ำ (กติกาเจ้าของ 30/10/2569 ห้ามเลข+สาขาซ้ำ)
 * - พบแล้วไม่แก้ชื่อ/ข้อมูลเดิม · สร้างใหม่บันทึก sys_activity_log (ADD)
 * - similar_names = ลูกค้ารายอื่นชื่อเดียวกัน/คล้ายกัน แสดงเฉพาะเบอร์ 4 ตัวท้าย (ให้พนักงานเลือก — ชื่อไม่ใช่ตัวตัดสิน)
 * - same_phone = ลูกค้ารหัสอื่นที่เบอร์เดียวกัน (ข้อมูลเดิมของแต่ละโปรแกรม รอย้ายรหัส)
 */
const body = z.object({
  phone: z.string().trim().max(60).nullable().optional().transform((v) => v || null),
  tax_id: z.string().trim().max(20).nullable().optional().transform((v) => v || null),
  tax_branch_no: z.string().trim().max(5).nullable().optional().transform((v) => v || null),
  name: z.string({ required_error: 'ป้อนชื่อลูกค้า (ชื่อเล่นก็ได้) เช่น คุณสมชาย' }).trim().min(1, 'ป้อนชื่อลูกค้า (ชื่อเล่นก็ได้) เช่น คุณสมชาย').max(120, 'ชื่อลูกค้ายาวไม่เกิน 120 ตัวอักษร'),
  title: z.string().trim().max(30).nullable().optional().transform((v) => v || null),
});

type Ident = { code: string; by: 'phone' | 'tax_id'; phone: string | null; tax_id: string | null; tax_branch_no: string | null };

function identOf(b: z.infer<typeof body>): Ident {
  if (b.tax_id) {
    const t = checkTaxId(b.tax_id);
    if (!t.ok || t.kind !== 'TAX13') throw badRequest(`${t.ok ? 'เลขผู้เสียภาษีต้องมี 13 หลัก' : t.error} — ตรวจเลขผู้เสียภาษีของลูกค้าอีกครั้ง หรือส่งเบอร์มือถือแทน (ลูกค้าบุคคล)`, [{ field: 'tax_id', message: t.ok ? '13 หลัก' : t.error }]);
    const br = b.tax_branch_no ?? '00000';
    if (!/^\d{1,5}$/.test(br)) throw badRequest('สาขาเป็นตัวเลขไม่เกิน 5 หลัก (สำนักงานใหญ่ = 00000)', [{ field: 'tax_branch_no', message: 'ตัวเลข 5 หลัก' }]);
    const branch = br.padStart(5, '0');
    let phone: string | null = null;
    if (b.phone) { const m = thaiMobile(b.phone); phone = m.ok ? m.key : b.phone; }
    return { code: customerCodeByTax(t.normalized, branch), by: 'tax_id', phone, tax_id: t.normalized, tax_branch_no: branch };
  }
  if (!b.phone) throw badRequest('ส่งเบอร์มือถือ (phone) ของลูกค้าบุคคล หรือเลขผู้เสียภาษี 13 หลัก (tax_id) + สาขา (tax_branch_no) ของลูกค้าบริษัท', [{ field: 'phone', message: 'ต้องมีเบอร์มือถือหรือเลขผู้เสียภาษี' }]);
  const m = thaiMobile(b.phone);
  if (!m.ok) throw badRequest(m.error, [{ field: 'phone', message: m.error }]);
  return { code: customerCodeByPhone(m.key), by: 'phone', phone: m.key, tax_id: null, tax_branch_no: null };
}

type Found = { id: string; code: string; name: string; status: string };

export function customerEnsureRoutes(app: FastifyInstance, db: Db) {
  app.post('/api/v1/customers/ensure', async (req, reply) => {
    const a = requireCompany(req);
    const b = parse(body, req.body);
    const k = identOf(b);
    const res = await db.transaction().execute(async (tx) => {
      // ล็อกเฉพาะ (บริษัท, รหัส) — คำขอเดียวกันพร้อมกันรอกัน คำขอรหัสอื่นไม่รอ (ปล่อยเมื่อจบทรานแซกชัน)
      await sql`SELECT pg_advisory_xact_lock(hashtext(${`customers/ensure|${a.companyId}|${k.code}`}))`.execute(tx);
      const byCode = () => tx.selectFrom('md_customer').select(['id', 'code', 'name', 'status']).where('company_id', '=', a.companyId).where('code', '=', k.code).where('deleted_at', 'is', null).executeTakeFirst();
      let found: Found | undefined = await byCode();
      let matched: 'code' | 'tax_id' | null = found ? 'code' : null;
      if (!found && k.tax_id) {
        found = await tx.selectFrom('md_customer').select(['id', 'code', 'name', 'status']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).where('status', '<>', 'I')
          .where('tax_id', '=', k.tax_id).where(sql<boolean>`coalesce(tax_branch_no, '00000') = ${k.tax_branch_no}`).orderBy('code').executeTakeFirst();
        if (found) matched = 'tax_id';
      }
      let created = false;
      if (!found) {
        const ins = await tx.insertInto('md_customer').values({ company_id: a.companyId, code: k.code, name: b.name, title: b.title, phone: k.phone, tax_id: k.tax_id, tax_branch_no: k.tax_branch_no, status: 'A', created_by: a.userId, updated_by: a.userId })
          .onConflict((oc) => oc.columns(['company_id', 'code']).where('deleted_at', 'is', null).doNothing())
          .returning(['id', 'code', 'name', 'status']).executeTakeFirst();
        if (ins) {
          created = true;
          found = ins;
          await logActivity(tx, a, { module: 'AR', action: 'ADD', docNo: k.code, table: 'md_customer', rowId: ins.id, detail: { via: 'customers/ensure', by: k.by } });
        } else {
          found = await byCode();   // อีกคำขอสร้างไปก่อน (ไม่ควรเกิดเพราะล็อกไว้ — กันไว้อีกชั้น)
          matched = 'code';
        }
      }
      if (!found) throw badRequest(`สร้างลูกค้า ${k.code} ไม่สำเร็จ — ลองส่งใหม่อีกครั้ง`);
      return { found, created, matched };
    });
    const { found, created, matched } = res;
    // ชื่อเดียวกัน/คล้ายกัน (ตัดคำนำหน้า ช่องว่าง ตัวพิมพ์) — ไม่รวมรายที่ได้
    const key = nameKey(b.name);
    const norm = sql`lower(regexp_replace(c.name, '[[:space:]]', '', 'g'))`;
    const similar = key ? (await sql<{ id: string; name: string; phone: string | null }>`
      SELECT c.id, c.name, c.phone FROM md_customer c
       WHERE c.company_id = ${a.companyId} AND c.deleted_at IS NULL AND c.id <> ${found.id}
         AND (position(${key} in ${norm}) > 0 OR (char_length(${norm}) >= 3 AND position(${norm} in ${key}) > 0))
       ORDER BY c.name, c.code LIMIT 10`.execute(db)).rows : [];
    const samePhone = k.phone && k.by === 'phone' ? await db.selectFrom('md_customer').select(['id', 'code', 'name']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null)
      .where('phone_key', '=', k.phone).where('id', '<>', found.id).orderBy('code').limit(20).execute() : [];
    reply.code(created ? 201 : 200);
    return {
      id: found.id, code: found.code, name: found.name, status: found.status, created, matched_by: matched,
      similar_names: similar.map((s) => ({ id: s.id, name: s.name, phone_last4: phoneLast4(s.phone) })),
      same_phone: samePhone,
    };
  });
}
