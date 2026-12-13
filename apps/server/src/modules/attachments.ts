import type { FastifyInstance, FastifyReply } from 'fastify';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db.js';
import { badRequest, notFound, parse, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { dropStored } from './company-images.js';
import { fileKey, fileStore, offloadFiles, scopedStore } from '../storage/index.js';
import { taxFormTh } from '@buddy/core';

/**
 * ไฟล์แนบของเอกสาร/ใบสำคัญ (เจ้าของ 08/12/2569 "แนบไฟล์เอกสารเพื่อประกอบการบันทึกหรือเพื่อไว้เป็นหลักฐาน" — HANDOFF 272)
 * ทุกหน้าเอกสาร (doc_header) และใบสำคัญลงบัญชี (gl_journal) · แนบได้หลังบันทึกเอกสารแล้ว · บันทึกทันที (ไม่ต้องกด F9)
 * PDF รูป Excel Word CSV ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ · รูปย่อ/บีบอัดที่หน้าจอก่อนส่ง · ไฟล์ที่ยังบีบได้ เก็บแบบ gzip (คลายตอนเปิด)
 * FILES_DRIVER=r2 → ไฟล์อยู่ใน R2 (storage_key) · ไม่ใช่ → อยู่ในช่อง data (base64) เหมือนรูปสินค้า
 * เอกสารที่ยกเลิกแล้ว: เปิดดูได้ เพิ่ม/ลบไม่ได้ · ลบเอกสาร (deleteDocument/deleteJournal) = ไฟล์แนบถูกลบด้วย
 * สิทธิ์: ตามเมนูของเอกสาร (permissions.ts DOC) ดู = อ่าน · แนบ = เพิ่ม · ลบไฟล์ = แก้ไข
 */
export const MAX_ATTACH_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACH_FILES = 10;

/** ชนิดไฟล์ที่รับ + ตรวจไบต์แรกของไฟล์ (กันไฟล์อื่นปลอมชื่อ เช่น หน้าเว็บ) · zip = ไม่บีบซ้ำ */
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean; packed: boolean }> = {
  'application/pdf': { ext: 'pdf', magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-', packed: false },
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8, packed: true },
  'image/png': { ext: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), packed: true },
  'image/webp': { ext: 'webp', magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP', packed: true },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: 'xlsx', magic: (b) => b[0] === 0x50 && b[1] === 0x4b, packed: true },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', magic: (b) => b[0] === 0x50 && b[1] === 0x4b, packed: true },
  'application/vnd.ms-excel': { ext: 'xls', magic: (b) => b.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])), packed: false },
  'application/msword': { ext: 'doc', magic: (b) => b.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])), packed: false },
  'text/csv': { ext: 'csv', magic: (b) => !b.subarray(0, 4096).includes(0) && !/^\s*</.test(b.subarray(0, 64).toString('utf8')), packed: false },
};
export const ATTACH_TYPES = Object.keys(TYPES);
const KIND_TEXT = 'PDF รูป (JPG PNG WEBP) Excel Word หรือ CSV';
const INLINE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const mb = (n: number) => (n / 1024 / 1024).toFixed(1);

/**
 * ตรวจไฟล์ที่ส่งมา (ชนิด ขนาด ไบต์แรก) แล้วเตรียมเก็บ: ไฟล์ที่ยังบีบได้ (PDF ข้อความ Excel/Word รุ่นเก่า CSV) → gzip ถ้าเล็กลงอย่างน้อย 10%
 * ใช้ร่วมกับกล่องบิล (bill-inbox.ts) — allow = ชนิดที่รับ
 */
export function prepareUpload(b: { name: string; mime: string; data: string }, allow: string[] = ATTACH_TYPES, kindText = KIND_TEXT) {
  const mime = b.mime.toLowerCase();
  const t = allow.includes(mime) ? TYPES[mime] : undefined;
  if (!t) throw badRequest(`แนบได้เฉพาะ ${kindText}`);
  const body = Buffer.from(b.data, 'base64');
  if (!body.length) throw badRequest('ไฟล์ว่าง — เลือกไฟล์ใหม่');
  if (body.length > MAX_ATTACH_BYTES) throw badRequest(`ไฟล์ใหญ่เกิน ${mb(MAX_ATTACH_BYTES)} MB (ไฟล์นี้ ${mb(body.length)} MB) — ย่อหรือแบ่งไฟล์ก่อนแนบ`);
  if (!t.magic(body)) throw badRequest(`ไฟล์ "${b.name}" ไม่ใช่ ${t.ext.toUpperCase()} จริง — เปิดไฟล์ตรวจ แล้วบันทึกใหม่เป็น ${kindText}`);
  let stored = body, encoding: string | null = null;
  if (!t.packed) { const z9 = gzipSync(body, { level: 9 }); if (z9.length <= body.length * 0.9) { stored = z9; encoding = 'gzip'; } }
  return { body, stored, encoding, mime };
}

/** อ่านไฟล์ที่เก็บไว้ (R2 หรือช่อง data) แล้วคลาย gzip */
export async function loadStored(companyId: string, r: { encoding: string | null; data: string; storage_key: string | null }): Promise<Buffer | null> {
  let body: Buffer;
  if (r.storage_key) {
    const f = await scopedStore(fileStore(), companyId).get(r.storage_key);
    if (!f) return null;
    body = f.body;
  } else body = Buffer.from(r.data, 'base64');
  return r.encoding === 'gzip' ? gunzipSync(body) : body;
}

/** หัวข้อการส่งไฟล์ให้เบราว์เซอร์: PDF/รูป เปิดในเบราว์เซอร์ อื่น ๆ ดาวน์โหลด · รูปกันสคริปต์ทุกชนิด */
export function fileHeaders(reply: FastifyReply, r: { name: string; mime: string }, download: boolean) {
  const how = INLINE.has(r.mime) && !download ? 'inline' : 'attachment';
  const ascii = r.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  reply.header('content-type', r.mime)
    .header('content-disposition', `${how}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(r.name)}`)
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', 'private, max-age=300');
  // PDF: ใช้ตัวเปิด PDF ของเบราว์เซอร์ (sandbox ทำให้ Chrome ไม่แสดง PDF)
  if (r.mime.startsWith('image/')) reply.header('content-security-policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
}

const params = z.object({ kind: z.enum(['doc', 'journal', 'filing']), id: z.string().uuid() });
const fileParams = params.extend({ fileId: z.string().uuid() });
type Kind = 'doc' | 'journal' | 'filing';

export function attachmentRoutes(app: FastifyInstance, db: Db) {
  /** เอกสารเจ้าของไฟล์ — ต้องเป็นของบริษัทใน session */
  const parentOf = async (companyId: string, kind: Kind, id: string) => {
    if (kind === 'filing') {
      // การยื่นแบบภาษี (ติดตามการยื่นภาษี): แนบแบบที่ยื่น/ใบเสร็จกรมสรรพากร · ยกเลิกแล้ว = ดูได้อย่างเดียว
      const f = await db.selectFrom('tax_filing').select(['form', 'period', 'filing_no', 'status']).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!f) throw notFound('การยื่นแบบ');
      return { doc_no: `${taxFormTh(f.form)} ${String(f.period).slice(0, 7)}${f.filing_no ? ` เพิ่มเติม ${f.filing_no}` : ''}`, doc_status: f.status === 'C' ? 'C' : 'N' };
    }
    const r = kind === 'doc'
      ? await db.selectFrom('doc_header').select(['doc_no', 'doc_status']).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst()
      : await db.selectFrom('gl_journal').select(['voucher_no as doc_no', 'doc_status']).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!r) throw notFound(kind === 'doc' ? 'เอกสาร' : 'ใบสำคัญ');
    return r;
  };
  const col = (kind: Kind) => (kind === 'doc' ? sql.ref('header_id') : kind === 'filing' ? sql.ref('filing_id') : sql.ref('journal_id'));
  const editable = (p: { doc_no: string; doc_status: string }) => {
    if (p.doc_status === 'C') throw badRequest(`${p.doc_no} ยกเลิกแล้ว — เปิดดูไฟล์แนบได้ แต่เพิ่ม/ลบไม่ได้`);
  };

  app.get('/api/v1/attachments/:kind/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(params, req.params);
    const parent = await parentOf(a.companyId, p.kind, p.id);
    const rows = (await sql<{ id: string; line_no: number; name: string; mime: string; original_bytes: number; bytes: number; created_at: string; created_by_name: string | null }>`
      SELECT f.id, f.line_no, f.name, f.mime, f.original_bytes, f.bytes, f.created_at, coalesce(u.display_name, u.username) AS created_by_name
      FROM doc_attachment f LEFT JOIN sys_user u ON u.id = f.created_by
      WHERE f.company_id = ${a.companyId} AND ${col(p.kind)} = ${p.id} AND f.deleted_at IS NULL ORDER BY f.line_no`.execute(db)).rows;
    return { rows, doc_no: parent.doc_no, cancelled: parent.doc_status === 'C', max_files: MAX_ATTACH_FILES, max_bytes: MAX_ATTACH_BYTES, types: ATTACH_TYPES };
  });

  app.post('/api/v1/attachments/:kind/:id', async (req) => {
    const a = requireCompany(req);
    const p = parse(params, req.params);
    const b = parse(z.object({
      name: z.string().trim().min(1, 'ไม่มีชื่อไฟล์').max(200),
      mime: z.string().trim().max(100),
      data: z.string().min(1, 'ไฟล์ว่าง').max(Math.ceil(MAX_ATTACH_BYTES * 4 / 3) + 16, `ไฟล์ใหญ่เกิน ${mb(MAX_ATTACH_BYTES)} MB — ย่อหรือแบ่งไฟล์ก่อนแนบ`).regex(/^[A-Za-z0-9+/=]+$/, 'ข้อมูลไฟล์ไม่ถูกต้อง — เลือกไฟล์ใหม่'),
      original_bytes: z.number().int().min(0).max(200 * 1024 * 1024).optional(),
    }), req.body);
    const { body, stored, encoding, mime } = prepareUpload(b);
    const parent = await parentOf(a.companyId, p.kind, p.id);
    editable(parent);
    let key: string | null = null;
    if (offloadFiles()) { key = fileKey(a.companyId, 'attachment', mime); await fileStore().put(key, stored, encoding ? 'application/gzip' : mime); }
    try {
      return await db.transaction().execute(async (tx) => {
        const cur = (await sql<{ n: number; last: number | null }>`SELECT count(*)::int AS n, max(line_no) AS last FROM doc_attachment
            WHERE company_id = ${a.companyId} AND ${col(p.kind)} = ${p.id} AND deleted_at IS NULL`.execute(tx)).rows[0]!;
        if (cur.n >= MAX_ATTACH_FILES) throw badRequest(`${parent.doc_no} มีไฟล์แนบครบ ${MAX_ATTACH_FILES} ไฟล์แล้ว — ลบไฟล์เดิม หรือรวมหลายหน้าเป็น PDF ไฟล์เดียว`);
        const r = (await sql<{ id: string }>`INSERT INTO doc_attachment (company_id, header_id, journal_id, filing_id, line_no, name, mime, original_bytes, bytes, encoding, data, storage_key, created_by)
            VALUES (${a.companyId}, ${p.kind === 'doc' ? p.id : null}, ${p.kind === 'journal' ? p.id : null}, ${p.kind === 'filing' ? p.id : null}, ${(cur.last ?? 0) + 1}, ${b.name}, ${mime},
              ${Math.max(b.original_bytes ?? 0, body.length)}, ${stored.length}, ${encoding}, ${key ? '' : stored.toString('base64')}, ${key}, ${a.userId}) RETURNING id`.execute(tx)).rows[0]!;
        await logActivity(tx, a, { module: 'DOC', action: 'ATTACH', docNo: parent.doc_no, table: 'doc_attachment', rowId: r.id, detail: { name: b.name, bytes: stored.length } });
        return { id: r.id, bytes: stored.length };
      });
    } catch (e) {
      await dropStored(a.companyId, key);
      throw e;
    }
  });

  /** เปิด/ดาวน์โหลดไฟล์ — PDF/รูป เปิดในเบราว์เซอร์ อื่น ๆ ดาวน์โหลด · ส่งผ่านโปรแกรมเสมอ (ตรวจบริษัท + คลาย gzip + ชื่อไฟล์เดิม) */
  app.get('/api/v1/attachments/:kind/:id/:fileId', async (req, reply) => {
    const a = requireCompany(req);
    const p = parse(fileParams, req.params);
    const q = parse(z.object({ download: z.string().optional() }), req.query);
    await parentOf(a.companyId, p.kind, p.id);
    const r = (await sql<{ name: string; mime: string; encoding: string | null; data: string; storage_key: string | null }>`SELECT name, mime, encoding, data, storage_key FROM doc_attachment
        WHERE id = ${p.fileId} AND company_id = ${a.companyId} AND ${col(p.kind)} = ${p.id} AND deleted_at IS NULL`.execute(db)).rows[0];
    if (!r) throw notFound('ไฟล์แนบ');
    const body = await loadStored(a.companyId, r);
    if (!body) throw notFound('ไฟล์แนบ');
    fileHeaders(reply, r, q.download !== undefined);
    return body;
  });

  app.delete('/api/v1/attachments/:kind/:id/:fileId', async (req) => {
    const a = requireCompany(req);
    const p = parse(fileParams, req.params);
    const parent = await parentOf(a.companyId, p.kind, p.id);
    editable(parent);
    const key = await db.transaction().execute(async (tx) => {
      const r = (await sql<{ name: string; storage_key: string | null }>`SELECT name, storage_key FROM doc_attachment
          WHERE id = ${p.fileId} AND company_id = ${a.companyId} AND ${col(p.kind)} = ${p.id} AND deleted_at IS NULL FOR UPDATE`.execute(tx)).rows[0];
      if (!r) throw notFound('ไฟล์แนบ');
      await sql`UPDATE doc_attachment SET data = '', storage_key = NULL, deleted_at = now(), updated_by = ${a.userId} WHERE id = ${p.fileId}`.execute(tx);
      await logActivity(tx, a, { module: 'DOC', action: 'UNATTACH', docNo: parent.doc_no, table: 'doc_attachment', rowId: p.fileId, detail: { name: r.name } });
      return r.storage_key;
    });
    await dropStored(a.companyId, key);
    return { ok: true };
  });
}
