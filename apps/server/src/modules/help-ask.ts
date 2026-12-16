import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { HELP_ASK_MAX, HELP_ASK_SCHEMA, HELP_ASK_SYSTEM, helpAskPrompt, helpContext, routeLabel, scrubQuestion, topicLink } from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, parse, requireCompany } from '../http.js';
import { rateLimit } from '../botguard.js';
import { aiStructured } from './ai.js';

/**
 * ผู้ช่วย Buddy ขั้น 2 — "ถามผู้ช่วย" (เจ้าของ 15/12/2569)
 * - ส่งให้ AI เฉพาะ: คำถาม (ลบตัวเลข/เลขผู้เสียภาษี/อีเมลแล้ว) ชื่อหน้าจอ และข้อความคำแนะนำของ Buddy — ไม่มีข้อมูลธุรกิจ ชื่อคู่ค้า ยอดเงิน
 * - กุญแจ ผู้จ่าย (ลูกค้าจ่ายเอง / WTS จ่ายให้) รุ่น และเพดานรายเดือน = ชุดเดียวกับ AI อ่านบิล (aiStructured) · บันทึกการใช้เฉพาะจำนวน/ค่าใช้จ่าย (ไม่เก็บคำถาม)
 * - AI ใช้ไม่ได้ (ยังไม่ตั้ง / ครบเพดาน / ขัดข้อง) = ตอบ ok:false พร้อมข้อความเป็นมิตร + หัวข้อคำแนะนำที่ใกล้ที่สุด (แผงผู้ช่วยยังใช้ได้)
 */
const askBody = z.object({
  question: z.string().trim().min(2, 'พิมพ์คำถามก่อน').max(HELP_ASK_MAX, `คำถามยาวเกิน ${HELP_ASK_MAX} ตัวอักษร`),
  path: z.string().max(200).regex(/^\/[\w\-/]*$/, 'ที่อยู่หน้าจอไม่ถูกต้อง').default('/'),
  search: z.string().max(200).default(''),
  lang: z.enum(['th', 'en']).default('th'),
});

type Link = { route: string; label: string };
const linkOf = (route: string): Link | null => { const label = routeLabel(route); return label ? { route, label } : null; };

export function helpAskRoutes(app: FastifyInstance, db: Db) {
  app.post('/api/v1/help/ask', async (req, reply: FastifyReply) => {
    const a = requireCompany(req);
    rateLimit('help-user', a.userId, reply);
    const b = parse(askBody, req.body);
    const question = scrubQuestion(b.question);
    const ctx = helpContext(question, b.path, b.search);
    // หัวข้อรายการ/ฟอร์มของหน้าเดียวกันชี้ที่อยู่เดียวกัน = แสดงลิงก์เดียว
    const suggest = [...new Map(ctx.topics.map((t) => linkOf(topicLink(t)) ?? { route: topicLink(t), label: t.title }).map((l) => [l.route, l] as const)).values()].slice(0, 4);
    let res: Awaited<ReturnType<typeof aiStructured>>;
    try {
      res = await aiStructured(db, a, {
        purpose: 'HELP', file_name: `help:${b.path}`.slice(0, 200), file_size: question.length,
        system: HELP_ASK_SYSTEM, prompt: helpAskPrompt(question, ctx, b.lang), schema: HELP_ASK_SCHEMA, effort: 'low', max_tokens: 1500,
      });
    } catch (e) {
      // ยังไม่ตั้ง AI / ครบเพดาน (ตรวจก่อนเรียก) — ไม่ใช่ข้อผิดพลาดของผู้ใช้: ตอบหัวข้อที่ใกล้ที่สุดแทน
      if (e instanceof AppError && e.status === 400) return { ok: false, code: 'AI_OFF', message: aiOffMessage(e.message), links: suggest };
      throw e;
    }
    if (!res.ok) return { ok: false, code: res.code, message: `ผู้ช่วยตอบไม่ได้ตอนนี้ — ${res.message}`, links: suggest };
    const out = res.parsed as { answer?: string; found?: boolean; links?: string[] };
    const links = [...new Set((out.links ?? []).filter((r) => typeof r === 'string' && r.startsWith('/')))].map(linkOf).filter((x): x is Link => !!x).slice(0, 4);
    return { ok: true, answer: String(out.answer ?? '').slice(0, 3000), found: out.found !== false, links: links.length ? links : suggest, usage: { cost_usd: res.usage.cost_usd } };
  });
}

/** ข้อความเมื่อ AI ใช้ไม่ได้ — บอกสาเหตุสั้น ๆ และว่าแผงคำแนะนำยังใช้ได้ */
function aiOffMessage(why: string) {
  // HANDOFF 338: WTS จ่ายค่าถามวิธีใช้งาน — สาเหตุมาจากฝั่งผู้ให้บริการ (ยังไม่ตั้งกุญแจ) หรือโควตาต่อบริษัทของเดือนนี้
  const reason = /โควตา/.test(why) ? 'ถามวิธีใช้งานด้วย AI ครบโควตาของเดือนนี้แล้ว' : /ยังไม่พร้อม/.test(why) ? 'AI ตอบวิธีใช้งานยังไม่พร้อม' : 'AI ใช้ไม่ได้ชั่วคราว';
  return `${reason} — อ่านคำแนะนำของหน้านี้ด้านบน หรือเปิดหัวข้อที่เกี่ยวข้องด้านล่าง`;
}
