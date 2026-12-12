import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { accountHints, normalizeRuleText, type AccountRuleType } from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';

/**
 * แนวทางลงบัญชีของบริษัท + แนะนำเลขที่บัญชีให้บิลที่ AI อ่าน (เจ้าของ 12/12/2569)
 * กฎ (gl_account_rule) ผู้ใช้สอนเอง: เลขผู้เสียภาษีผู้ขาย / ชื่อผู้ขายมีคำ / รายการในบิลมีคำ → เลขที่บัญชี — สอนซ้ำ = เปลี่ยนบัญชีของกฎเดิม
 * ประวัติ: บรรทัดเดบิตของใบสำคัญที่ลงแล้ว (3 ปี) ของบริษัทนี้ — รวมที่แก้บัญชีใน Excel แล้วนำเข้า (เรียนรู้จากสิ่งที่ลงจริง)
 */
const TYPE = z.enum(['T', 'N', 'K'], { message: 'เลือกชนิดของแนวทาง' });
const TAX_ROLES = ['INPUT_VAT', 'OUTPUT_VAT', 'WHT_PAYABLE', 'INPUT_VAT_PENDING', 'OUTPUT_VAT_PENDING'];

async function rulesOf(db: Db, companyId: string) {
  return db.selectFrom('gl_account_rule as r').innerJoin('gl_account as g', 'g.id', 'r.account_id')
    .select(['r.id', 'r.match_type', 'r.match_text', 'r.account_id', 'r.note', 'r.updated_at', 'g.account_no', 'g.name_th as account_name'])
    .where('r.company_id', '=', companyId).where('r.deleted_at', 'is', null).orderBy('r.match_type').orderBy('r.match_text').execute();
}

export function accountRuleRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/gl/account-rules', async (req) => ({ rows: await rulesOf(db, requireCompany(req).companyId) }));

  /** เพิ่มแนวทาง — มีแนวทางเดิม (ชนิด + ข้อความเดียวกัน) = เปลี่ยนบัญชีของแนวทางนั้น */
  app.post('/api/v1/gl/account-rules', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ match_type: TYPE, match_text: z.string().trim().min(1, 'ใส่เลขผู้เสียภาษีหรือคำที่ต้องการให้ระบบจำ').max(120, 'ข้อความยาวเกิน 120 ตัวอักษร'),
      account_id: z.string().uuid('เลือกเลขที่บัญชี'), note: z.string().trim().max(200).nullable().optional() }), req.body);
    const text = normalizeRuleText(b.match_type as AccountRuleType, b.match_text);
    if (b.match_type === 'T' && text.length !== 13) throw badRequest('เลขผู้เสียภาษีผู้ขายต้องมี 13 หลัก — หรือเลือกชนิด "ชื่อผู้ขายมีคำ" แทน');
    if (b.match_type !== 'T' && text.length < 2) throw badRequest('คำที่ให้จำต้องยาวอย่างน้อย 2 ตัวอักษร');
    const acc = await db.selectFrom('gl_account').select(['id', 'account_no', 'is_control', 'status']).where('id', '=', b.account_id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!acc) throw badRequest('ไม่พบเลขที่บัญชีนี้ในผังบัญชีของบริษัท');
    if (acc.is_control) throw badRequest(`บัญชี ${acc.account_no} เป็นบัญชีคุม ลงรายการไม่ได้ — เลือกบัญชีย่อย`);
    if (acc.status !== 'A') throw badRequest(`บัญชี ${acc.account_no} ไม่ได้ใช้งาน — เลือกบัญชีอื่น`);
    return db.transaction().execute(async (tx) => {
      const cur = await tx.selectFrom('gl_account_rule').select(['id', 'account_id']).where('company_id', '=', a.companyId).where('match_type', '=', b.match_type)
        .where('match_text', '=', text).where('deleted_at', 'is', null).executeTakeFirst();
      if (cur) {
        await tx.updateTable('gl_account_rule').set({ account_id: acc.id, note: b.note ?? undefined, updated_by: a.userId, updated_at: sql`now()` as never }).where('id', '=', cur.id).execute();
        await logActivity(tx, a, { module: 'GL', action: 'EDIT', docNo: text, table: 'gl_account_rule', rowId: cur.id, detail: { match_type: b.match_type, account: acc.account_no } });
        return { id: cur.id, updated: true, match_text: text };
      }
      const r = await tx.insertInto('gl_account_rule').values({ company_id: a.companyId, match_type: b.match_type, match_text: text, account_id: acc.id, note: b.note ?? null, created_by: a.userId, updated_by: a.userId })
        .returning('id').executeTakeFirstOrThrow();
      await logActivity(tx, a, { module: 'GL', action: 'ADD', docNo: text, table: 'gl_account_rule', rowId: r.id, detail: { match_type: b.match_type, account: acc.account_no } });
      return { id: r.id, updated: false, match_text: text };
    });
  });

  app.delete('/api/v1/gl/account-rules/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    return db.transaction().execute(async (tx) => {
      const r = await tx.updateTable('gl_account_rule').set({ deleted_at: sql`now()` as never, updated_by: a.userId })
        .where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).returning(['match_type', 'match_text']).executeTakeFirst();
      if (!r) throw notFound('ไม่พบแนวทางนี้ (อาจถูกลบไปแล้ว) — ปิดหน้าต่างแล้วเปิดใหม่');
      await logActivity(tx, a, { module: 'GL', action: 'DELETE', docNo: r.match_text, table: 'gl_account_rule', rowId: id, detail: { match_type: r.match_type } });
      return { ok: true };
    });
  });

  /** แนะนำบัญชีให้หลายบิลพร้อมกัน (บิลละ: ผู้ขาย + คำอธิบายรายการ) — อ่านกฎและประวัติครั้งเดียว */
  app.post('/api/v1/gl/account-hints', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ bills: z.array(z.object({ supplier: z.object({ name: z.string().max(300).nullable(), tax_id: z.string().max(30).nullable() }), lines: z.array(z.string().max(500)).max(200) })).max(500) }), req.body);
    const rules = await rulesOf(db, a.companyId);
    const history = (await sql<{ description: string | null; head: string | null; party_tax_id: string | null; account_no: string; account_name: string }>`
      SELECT l.description, j.description AS head, v.party_tax_id, g.account_no, g.name_th AS account_name
        FROM gl_journal_line l JOIN gl_journal j ON j.id = l.journal_id JOIN gl_account g ON g.id = l.account_id
        LEFT JOIN LATERAL (SELECT e.party_tax_id FROM tax_vat_entry e WHERE e.journal_id = j.id AND e.company_id = j.company_id AND e.deleted_at IS NULL AND e.party_tax_id IS NOT NULL LIMIT 1) v ON true
       WHERE j.company_id = ${a.companyId} AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND j.doc_status <> 'C' AND l.debit > 0
         AND j.voucher_date >= current_date - 1095 AND g.is_control = false AND g.status = 'A'
         AND l.account_id NOT IN (SELECT x.account_id FROM gl_default_account x WHERE x.company_id = ${a.companyId} AND x.deleted_at IS NULL AND x.role = ANY(${TAX_ROLES}::text[]))
       ORDER BY j.voucher_date DESC LIMIT 6000`.execute(db)).rows;
    const R = rules.map((r) => ({ match_type: r.match_type as AccountRuleType, match_text: r.match_text, account_no: r.account_no, account_name: r.account_name }));
    return { bills: b.bills.map((x) => accountHints(x.supplier, x.lines, R, history)) };
  });
}
