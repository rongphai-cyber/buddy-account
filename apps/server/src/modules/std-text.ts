import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db.js';
import { conflict, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';

/**
 * คำอธิบายมาตรฐานต่อหน้าจอ (เจ้าของ 10/12/2569) — ผู้ใช้กำหนดเอง แล้วเรียกใช้ในช่องคำอธิบาย
 * "ถ้าไม่ได้กำหนดข้อความคำอธิบายไว้ก็ไม่ต้องเก็บข้อมูลไว้" → ไม่เก็บประวัติคำที่คีย์ · หน้าจอ = รหัส เช่น GL.JNL.01 (สมุดรายวันเล่ม 01)
 */
const screen = z.string().trim().regex(/^[A-Z0-9._-]{2,30}$/, 'รหัสหน้าจอไม่ถูกต้อง');

export function stdTextRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/std-texts', async (req) => {
    const a = requireCompany(req);
    const q = parse(z.object({ screen }), req.query);
    const rows = await db.selectFrom('md_std_text').select(['id', 'text'])
      .where('company_id', '=', a.companyId).where('screen', '=', q.screen).where('deleted_at', 'is', null)
      .orderBy('text').execute();
    return { rows };
  });

  app.post('/api/v1/std-texts', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ screen, text: z.string().trim().min(1, 'คีย์ข้อความคำอธิบายก่อน').max(200, 'ข้อความยาวเกิน 200 ตัวอักษร — ตัดให้สั้นลง') }), req.body);
    return db.transaction().execute(async (tx) => {
      const dup = await tx.selectFrom('md_std_text').select('id').where('company_id', '=', a.companyId).where('screen', '=', b.screen)
        .where('text', '=', b.text).where('deleted_at', 'is', null).executeTakeFirst();
      if (dup) throw conflict(`มีคำอธิบาย "${b.text}" อยู่แล้ว — เลือกใช้จากรายการได้เลย`);
      const r = await tx.insertInto('md_std_text').values({ company_id: a.companyId, screen: b.screen, text: b.text, created_by: a.userId, updated_by: a.userId })
        .returning('id').executeTakeFirstOrThrow();
      await logActivity(tx, a, { module: 'MD', action: 'ADD', docNo: b.screen, table: 'md_std_text', rowId: r.id, detail: { text: b.text } });
      return { id: r.id, text: b.text };
    });
  });

  app.delete('/api/v1/std-texts/:id', async (req) => {
    const a = requireCompany(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    return db.transaction().execute(async (tx) => {
      const r = await tx.updateTable('md_std_text').set({ deleted_at: sql`now()` as never, updated_by: a.userId })
        .where('id', '=', id).where('company_id', '=', a.companyId).where('deleted_at', 'is', null)
        .returning(['screen', 'text']).executeTakeFirst();
      if (!r) throw notFound('ไม่พบคำอธิบายนี้ (อาจถูกลบไปแล้ว) — ปิดหน้าต่างแล้วเปิดใหม่');
      await logActivity(tx, a, { module: 'MD', action: 'DELETE', docNo: r.screen, table: 'md_std_text', rowId: id, detail: { text: r.text } });
      return { ok: true };
    });
  });
}
