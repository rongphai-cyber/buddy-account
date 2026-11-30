import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { EXPORT_CAP } from '@buddy/core';

/**
 * ส่งออก Excel จากหน้ารายการ (HANDOFF 215): POST /api/v1/list-export เรียก API รายการเดิมของหน้าจอซ้ำภายใน server (app.inject)
 * ด้วย session เดิมของผู้ใช้ → เงื่อนไข company_id/สาขา/สิทธิ์อ่าน/RLS/ผู้ให้บริการเห็นเฉพาะลูกค้าตัวอย่าง เหมือนหน้าจอทุกตัวอักษร
 * คำขอภายในติดรหัสลับที่สุ่มตอนเปิด server (หน้าจอไม่รู้ ส่งมาเองไม่ได้) — เฉพาะคำขอนี้ที่ขอได้ถึง EXPORT_CAP + 1 แถว
 */
export const EXPORT_HEADER = 'x-buddy-export';
export const EXPORT_SECRET = randomBytes(24).toString('hex');
export const isExportRequest = (req: FastifyRequest) => req.headers[EXPORT_HEADER] === EXPORT_SECRET;
/** จำนวนแถวของ API รายการ: ปกติไม่เกิน max · คำขอส่งออก (ภายใน server) ไม่เกิน EXPORT_CAP + 1 (เกิน = แจ้งให้ลดช่วง) */
export const listLimit = (req: FastifyRequest, max: number, dflt: number) => z.coerce.number().int().min(1).max(isExportRequest(req) ? EXPORT_CAP + 1 : max).default(dflt);
