import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  EXCEL_JOURNAL_BATCH, EXCEL_JOURNAL_SCHEMA, EXCEL_JOURNAL_SYSTEM, excelJournalDraft, excelJournalPrompt, excelJournalSlice, mapJournalImport, todayIso,
  type ExcelJournalAccount, type YearSystem,
} from '@buddy/core';
import type { Db } from '../db.js';
import { badRequest, forbidden, parse, requireCompany } from '../http.js';
import { rateLimit } from '../botguard.js';
import { aiStructured } from './ai.js';
import { allowedFor } from './permissions.js';
import { requireDemoForProvider } from './auth.js';
import { readTable } from './trade-import.js';

/**
 * ผู้ช่วยงานบัญชี ระยะ 2 (HANDOFF 336): ลงบัญชีจากแฟ้ม Excel ที่ผู้ใช้แนบ
 * - ส่งให้ AI เฉพาะ: แถวในแฟ้มที่แนบ (ทีละ 60 แถว) + ผังบัญชีที่ลงบัญชีได้ + แนวทางที่ผู้ใช้สอน — ไม่ส่งยอดบัญชี/ข้อมูลอื่นของกิจการ
 * - AI ร่างเท่านั้น: ไม่บันทึก ไม่มีคำสั่งแก้/ลบ · ผลกลับไปเป็นแถวแบบฟอร์มนำเข้าใบสำคัญ ผู้ใช้ตรวจ/แก้ แล้วนำเข้าทางหน้าเดิม
 * - สิทธิ์: เพิ่มใบสำคัญ (GL.JNL) · บริษัทจาก session เท่านั้น
 * - แฟ้มตรงแบบฟอร์มนำเข้าใบสำคัญอยู่แล้ว = ไม่เรียก AI (บอกให้นำเข้าตรง)
 */
const MAX_FILE = 10 * 1024 * 1024;
const body = z.object({
  file_name: z.string().trim().min(1, 'เลือกแฟ้ม').max(200),
  data: z.string().min(1, 'เลือกแฟ้ม').max(Math.ceil(MAX_FILE * 1.4) + 200, 'แฟ้มใหญ่เกิน 10 MB — แบ่งเป็นหลายแฟ้ม'),
  offset: z.number().int().min(0).max(100_000).default(0),
  book: z.string().trim().min(1, 'เลือกสมุดรายวัน').max(20),
  first_group: z.number().int().min(1).max(100_000).default(1),
  prev_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  instruction: z.string().trim().max(500).nullish(),
});

export function aiDeskRoutes(app: FastifyInstance, db: Db) {
  app.post('/api/v1/ai/excel-journal', async (req, reply) => {
    const a = requireCompany(req);
    if (a.isPlatform) await requireDemoForProvider(db, a, (await db.selectFrom('sys_company').select('tenant_id').where('id', '=', a.companyId).executeTakeFirst())?.tenant_id ?? null);
    if (!(await allowedFor(db, a, 'GL.JNL', 'add')).allowed) throw forbidden('ไม่มีสิทธิ์เพิ่มใบสำคัญ — ให้ AI ร่างใบสำคัญไม่ได้');
    const b = parse(body, req.body);
    const ys = ((await db.selectFrom('sys_company').select('year_system').where('id', '=', a.companyId).executeTakeFirst())?.year_system ?? 'B') as YearSystem;
    const table = readTable(b.file_name, Buffer.from(b.data.replace(/^data:[^,]*,/, ''), 'base64'));
    if (!table.length) throw badRequest('แฟ้มนี้ไม่มีข้อมูล — ตรวจว่าข้อมูลอยู่ในแผ่นแรกของแฟ้ม');
    if (b.offset === 0) {
      const t = mapJournalImport(table, ys);
      if (t.vouchers.length) return { template: true, vouchers: t.vouchers.length, message: 'แฟ้มนี้ตรงแบบฟอร์มนำเข้าใบสำคัญอยู่แล้ว — นำเข้าได้เลย ไม่ต้องใช้ AI' };
    }
    const slice = excelJournalSlice(table, b.offset, EXCEL_JOURNAL_BATCH);
    if (!slice.body.length) return { template: false, done: true, next_offset: null, total_rows: slice.total, rows: [], vouchers: [], skipped: [], notes: '', last_date: b.prev_date ?? null };
    rateLimit('excel-user', a.userId, reply);
    const accounts = (await sql<ExcelJournalAccount>`SELECT account_no, name_th AS name FROM gl_account WHERE company_id = ${a.companyId} AND deleted_at IS NULL AND status = 'A' AND NOT is_control ORDER BY account_no`.execute(db)).rows;
    if (!accounts.length) throw badRequest('ยังไม่มีผังบัญชีที่ลงบัญชีได้ — ตั้งผังบัญชีก่อน');
    const rules = (await sql<{ match: string; account_no: string }>`SELECT r.match_text AS match, g.account_no FROM gl_account_rule r JOIN gl_account g ON g.id = r.account_id
        WHERE r.company_id = ${a.companyId} AND r.deleted_at IS NULL AND r.match_type IN ('N', 'K') ORDER BY r.match_text LIMIT 200`.execute(db)).rows;
    const prompt = excelJournalPrompt({ file_name: b.file_name, header: slice.header, body: slice.body, accounts, rules, today: todayIso(), instruction: b.instruction, prev: b.prev_date });
    const res = await aiStructured(db, a, { purpose: 'EXCEL', file_name: b.file_name.slice(0, 120), file_size: prompt.length, system: EXCEL_JOURNAL_SYSTEM, prompt, schema: EXCEL_JOURNAL_SCHEMA, effort: 'medium', max_tokens: 16000 });
    if (!res.ok) return { template: false, ok: false, code: res.code, message: res.message, ...('usage' in res ? { usage: res.usage } : {}), next_offset: b.offset };
    const draft = excelJournalDraft(res.parsed, { book: b.book, yearSystem: ys, accounts, firstGroup: b.first_group, prevDate: b.prev_date, rowRange: [slice.start + 1, slice.end] });
    return { template: false, ok: true, ...draft, usage: res.usage, total_rows: slice.total, read_to: slice.end, next_offset: slice.more ? slice.end : null, truncated: slice.truncated };
  });
}
