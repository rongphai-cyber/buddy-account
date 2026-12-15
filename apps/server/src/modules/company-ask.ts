import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  ASK_MAX, ASK_QUESTIONS, ASK_SCHEMA, ASK_SYSTEM, REGISTER_GROUPS, answerFromDashboard, answerFromList, answerFromRegisters, answerFromVat, askAllZero, askFromAi, askOtherPeriods, askPrompt, askQuestion, askRangeFor,
  d, findReport, matchAskQuestions, REPORT_TREE, readAskPeriod, scrubAskQuestion, ZERO,
  type AskAnswer, type AskDashboard, type AskQuestion, type AskRange, type FiscalYear, type ReportNode, type ReportResult,
} from '@buddy/core';
import type { Db } from '../db.js';
import { AppError, badRequest, parse, requireCompany, type AuthContext } from '../http.js';
import { rateLimit } from '../botguard.js';
import { aiStructured } from './ai.js';
import { requireDemoForProvider } from './auth.js';

/**
 * ผู้ช่วยข้อมูลบริษัท — แบบ ข (เจ้าของเลือก 15/12/2569 "เลือกแบบ ข")
 * POST /api/v1/company-ask { question } หรือ { question_id, from?, to? } (กดคำถามสำเร็จรูป)
 * 1. AI ช่วยเข้าใจคำถามเท่านั้น: ส่งเฉพาะคำถาม (scrubAskQuestion ลบเลขยาว/ยอดเงิน/อีเมล) วันนี้ ปีบัญชี และรายการคำถามสำเร็จรูป
 *    AI ตอบแค่รหัสคำถาม + ช่วงวันที่ · กุญแจ/ผู้จ่าย/รุ่น/เพดาน = ชุดเดียวกับ AI อ่านบิล (aiStructured) · บันทึกการใช้ไม่เก็บคำถาม
 * 2. AI ใช้ไม่ได้ (ยังไม่ตั้ง / ครบเพดาน / ขัดข้อง) = จับคำถามด้วยคำสำคัญ + อ่านช่วงวันที่เอง (ไม่ error)
 * 3. ตัวเลขมาจาก API รายงานเดิมของโปรแกรม เรียกภายใน server ด้วย session เดิมของผู้ใช้ (แบบส่งออก Excel — HANDOFF 215)
 *    → บริษัทใน session · สิทธิ์อ่านเมนูของผู้ใช้ · สาขาที่เลือก · RLS · ผู้ให้บริการเห็นเฉพาะลูกค้าข้อมูลตัวอย่าง = เหมือนเปิดรายงานเอง
 *    ไม่มีสิทธิ์รายงานนั้น = ตอบว่าไม่มีสิทธิ์ (ไม่ใช่ error) · ไม่ส่งข้อมูลบัญชีให้ AI
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ต้องเป็น ปปปป-ดด-วว');
const body = z.object({
  question: z.string().trim().max(ASK_MAX, `คำถามยาวเกิน ${ASK_MAX} ตัวอักษร`).default(''),
  question_id: z.string().max(40).optional(),
  from: isoDate.optional(), to: isoDate.optional(),
});
type Link = { route: string; label: string };
type Ctx = AuthContext & { companyId: string };
/** วันนี้ตามเวลาประเทศไทย (ผู้ใช้ไม่ได้ตั้งวันทำการ) */
const bangkokToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

export function companyAskRoutes(app: FastifyInstance, db: Db) {
  app.post('/api/v1/company-ask', async (req, reply: FastifyReply) => {
    const a = requireCompany(req);
    // HANDOFF 204: เจ้าหน้าที่ผู้ให้บริการถามได้เฉพาะบริษัทของลูกค้าข้อมูลตัวอย่าง (ตรวจก่อนเรียก AI)
    if (a.isPlatform) await requireDemoForProvider(db, a, (await db.selectFrom('sys_company').select('tenant_id').where('id', '=', a.companyId).executeTakeFirst())?.tenant_id ?? null);
    rateLimit('ask-user', a.userId, reply);
    const b = parse(body, req.body);
    if (!b.question_id && b.question.length < 2) throw badRequest('พิมพ์คำถามก่อน เช่น เดือนนี้คีย์ขายไปกี่ใบ');
    const today = a.workDate ?? bangkokToday();
    const fy = await fiscalYearOf(db, a.companyId, today);

    let q: AskQuestion | null = null;
    let range: AskRange | null = null;
    let via: 'pick' | 'ai' | 'words' = 'pick';
    let note: string | null = null;
    let cost: string | null = null;
    if (b.question_id) {
      q = askQuestion(b.question_id);
      if (!q) throw badRequest('ไม่รู้จักคำถามนี้ — เลือกจากคำถามตัวอย่าง');
      range = b.from && b.to && b.from <= b.to ? { from: b.from, to: b.to } : readAskPeriod(b.question, today, fy);
    } else {
      try {
        const text = scrubAskQuestion(b.question);
        const res = await aiStructured(db, a, { purpose: 'ASK', file_name: 'company-ask', file_size: text.length, system: ASK_SYSTEM, prompt: askPrompt(text, today, fy), schema: ASK_SCHEMA, effort: 'low', max_tokens: 300 });
        if (res.ok) {
          ({ question: q, range } = askFromAi(res.parsed, b.question, today, fy));
          via = 'ai';
          cost = res.usage.cost_usd;
          if (!q) return notUnderstood(b.question, 'ai', null);
        } else note = `AI ตอบไม่ได้ตอนนี้ (${res.message}) — ตอบจากคำสำคัญแทน`;
      } catch (e) {
        // ยังไม่ตั้ง AI / ครบเพดาน (ตรวจก่อนเรียก) — ไม่ใช่ข้อผิดพลาดของผู้ใช้: จับคำถามด้วยคำสำคัญ
        if (!(e instanceof AppError && e.status === 400)) throw e;
        note = /เพดาน/.test(e.message) ? 'ใช้ AI ครบเพดานเดือนนี้แล้ว — ตอบจากคำสำคัญ (พิมพ์ให้ตรงตัวอย่างจะแม่นขึ้น)' : 'กิจการยังไม่ได้เปิดใช้ AI — ตอบจากคำสำคัญ (พิมพ์ให้ตรงตัวอย่างจะแม่นขึ้น)';
      }
      if (via !== 'ai') {
        via = 'words';
        q = matchAskQuestions(b.question)[0]?.question ?? null;
        range = readAskPeriod(b.question, today, fy);
        if (!q) return notUnderstood(b.question, 'words', note);
      }
    }
    const r = askRangeFor(q!.kind, range, today);
    const head = { id: q!.id, title: q!.title, kind: q!.kind, from: r.from, to: r.to, via, note, ...(cost ? { usage: { cost_usd: cost } } : {}) };
    try {
      const out = await compute(app, req, a, q!, r);
      // ช่วงนี้ไม่มีรายการ = บอกตรง ๆ แล้วให้กดดูช่วงอื่น (เจ้าของ 15/12/2569)
      const empty = q!.kind !== 'asof' && askAllZero(out) ? 'ช่วงนี้ยังไม่มีรายการ (ไม่นับเอกสารที่ยกเลิก) — กดดูช่วงอื่นด้านล่าง' : null;
      const notes = [note, out.note, empty].filter(Boolean).join(' · ') || null;
      return { ok: true, ...head, ...out, note: notes, periods: askOtherPeriods(q!, r, today, fy) };
    } catch (e) {
      // ไม่มีสิทธิ์รายงาน / ยังไม่ได้ตั้งค่า = บอกเหตุผล (ข้อความเดียวกับตอนเปิดรายงานเอง)
      if (e instanceof AppError && e.status < 500) return { ok: false, ...head, code: e.code, message: e.message, figures: [], lists: [], links: [] };
      throw e;
    }
  });
}

function notUnderstood(text: string, via: 'ai' | 'words', note: string | null) {
  const near = matchAskQuestions(text, 4).map((x) => x.question);
  const list = near.length ? near : ASK_QUESTIONS.slice(0, 6);
  return { ok: false, code: 'NOT_UNDERSTOOD', via, note, message: 'ผู้ช่วยตอบได้เฉพาะคำถามข้อมูลบริษัทตามตัวอย่างด้านล่าง — เลือกคำถาม หรือพิมพ์ใหม่ (ถามวิธีใช้ เลือกแท็บ "วิธีใช้โปรแกรม")',
    suggestions: list.map((x) => ({ id: x.id, title: x.title, example: x.example })), figures: [], lists: [], links: [] };
}

async function fiscalYearOf(db: Db, companyId: string, today: string): Promise<FiscalYear | null> {
  const r = (await sql<{ start: string; end: string }>`SELECT start_date::text AS start, end_date::text AS end FROM gl_fiscal_year
      WHERE company_id = ${companyId} AND deleted_at IS NULL AND start_date <= ${today} AND end_date >= ${today} ORDER BY start_date DESC LIMIT 1`.execute(db)).rows[0];
  return r ?? null;
}

/** ลิงก์รายงานในศูนย์รายงาน พร้อมขอบเขต (หน้าศูนย์รายงานเปิดรายงานนั้นแล้วกดดูให้) */
const rptLink = (code: string, params: Record<string, string>, label?: string): Link => {
  const qs = new URLSearchParams({ r: code, ...params });
  return { route: `/reports/center?${qs}`, label: label ?? reportName(code) };
};
/** ชื่อรายงานที่อ่านรู้เรื่อง: ชื่อกลุ่ม · ชื่อรายงาน (เช่น วิเคราะห์อายุหนี้ (บิลค้างรับ) · แบบสรุป) */
function reportName(code: string): string {
  const parent = (nodes: ReportNode[], up: string | null): string | null => {
    for (const n of nodes) {
      if (n.def && n.code === code) return up ? `${up} · ${n.title}` : n.title;
      if (n.children) { const f = parent(n.children, n.title); if (f) return f; }
    }
    return null;
  };
  return parent(REPORT_TREE, null) ?? findReport(code)?.title ?? code;
}
const dashLink = (r: AskRange): Link => ({ route: `/reports/dashboard?${new URLSearchParams({ from: r.from, to: r.to })}`, label: 'แดชบอร์ดผู้บริหาร' });

/** คำนวณคำตอบจาก API รายงานเดิม (session เดิมของผู้ใช้) */
async function compute(app: FastifyInstance, req: FastifyRequest, a: Ctx, q: AskQuestion, r: AskRange): Promise<AskAnswer & { links: Link[] }> {
  const headers: Record<string, string> = {};
  for (const h of ['cookie', 'authorization', 'user-agent', 'x-buddy-device'] as const) { const v = req.headers[h]; if (typeof v === 'string') headers[h] = v; }
  const call = async <T>(method: 'GET' | 'POST', url: string, payload?: object): Promise<T> => {
    const res = await app.inject({ method, url, headers, ...(payload ? { payload } : {}), remoteAddress: req.ip });
    let data: unknown = null;
    try { data = res.body ? JSON.parse(res.body) : null; } catch { /* ไม่ใช่ JSON */ }
    if (res.statusCode !== 200) {
      const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
      throw new AppError(res.statusCode >= 500 ? 500 : res.statusCode, e?.code ?? 'ASK_FAILED', e?.message ?? 'อ่านข้อมูลไม่ได้ — ลองใหม่อีกครั้ง');
    }
    return data as T;
  };
  const report = (code: string, params: Record<string, string | boolean>) => call<ReportResult>('POST', `/api/v1/rpt/${code}/run`, { params });
  const dash = () => call<AskDashboard>('GET', `/api/v1/dashboard?${new URLSearchParams({ from: r.from, to: r.to, grain: 'month', ...(a.branchId ? { branch_id: a.branchId } : {}) })}`);
  const dates = { date_from: r.from, date_to: r.to };
  const registers = async (codes: string[]) => {
    const parts = [];
    for (const code of codes) parts.push({ label: REGISTER_GROUPS[code.slice(0, 3)]!.title, result: await report(code, { ...dates, detail: false }) });
    return { ...answerFromRegisters(parts), links: codes.map((c) => rptLink(c, dates, `ทะเบียน${REGISTER_GROUPS[c.slice(0, 3)]!.title}`)) };
  };

  switch (q.id) {
    case 'sales': return { ...answerFromDashboard(q.id, await dash()), links: [dashLink(r), rptLink('7.6', { ...dates, by: 'customer' }, `${reportName('7.6')} (แยกตามลูกค้า)`), rptLink('7.6', { ...dates, by: 'item' }, `${reportName('7.6')} (แยกตามสินค้า)`)] };
    case 'purchases': return { ...answerFromDashboard(q.id, await dash()), links: [dashLink(r), rptLink('8.2', { ...dates, by: 'supplier' })] };
    case 'profit': return { ...answerFromDashboard(q.id, await dash()), links: [dashLink(r), { route: '/fs/statements', label: 'งบการเงิน' }] };
    case 'cash': return { ...answerFromDashboard(q.id, await dash()), links: [dashLink(r)] };
    case 'ar': return { ...answerFromDashboard(q.id, await dash()), links: [rptLink('1.C.1', { as_of: r.to }), rptLink('1.A.1', { as_of: r.to })] };
    case 'ap': return { ...answerFromDashboard(q.id, await dash()), links: [rptLink('2.C.1', { as_of: r.to }), rptLink('2.A.1', { as_of: r.to })] };
    case 'top_customers': return { ...answerFromDashboard(q.id, await dash()), links: [rptLink('7.6', { ...dates, by: 'customer' }), dashLink(r)] };
    case 'top_items': return { ...answerFromDashboard(q.id, await dash()), links: [rptLink('7.6', { ...dates, by: 'item' }), dashLink(r)] };
    case 'top_suppliers': return { ...answerFromDashboard(q.id, await dash()), links: [rptLink('8.2', { ...dates, by: 'supplier' }), dashLink(r)] };
    case 'sales_docs': return registers(['1.4.1', '1.2.1', '1.7.1', '1.8.1']);
    case 'purchase_docs': return registers(['2.4.1', '2.2.1', '2.5.1', '2.7.1', '2.8.1']);
    case 'receipts': return registers(['1.9.1']);
    case 'payments': return registers(['2.9.1']);
    case 'vat': {
      const period = r.from.slice(0, 7);
      return { ...answerFromVat(await report('6.1', { period })), links: [rptLink('6.1', { period }), rptLink('6.4', { period })] };
    }
    case 'low_stock': {
      const l = answerFromList('สินค้าต่ำกว่าจุดสั่งซื้อ (5 รายการแรก)', await report('4.3', { as_of: r.to }), null);
      return { figures: [{ label: 'จำนวนสินค้าที่ต่ำกว่าจุดสั่งซื้อ', value: String(l.count), kind: 'int', ...(l.count ? { warn: true } : {}) }], lists: l.rows.length ? [{ title: l.title, rows: l.rows.map((x) => ({ ...x, value: null, kind: 'text' as const })) }] : [], links: [rptLink('4.3', { as_of: r.to })] };
    }
    case 'cheques': {
      const rec = answerFromList('เช็ครับในมือ (5 ใบแรก)', await report('3.1', { as_of: r.to }), null);
      const pay = answerFromList('เช็คจ่ายยังไม่ผ่าน (5 ใบแรก)', await report('3.6', { as_of: r.to }), null);
      return {
        figures: [{ label: `เช็ครับในมือ ${rec.count} ใบ`, value: rec.total, kind: 'money' }, { label: `เช็คจ่ายยังไม่ผ่าน ${pay.count} ใบ`, value: pay.total, kind: 'money' }],
        lists: [rec, pay].filter((x) => x.rows.length).map((x) => ({ title: x.title, rows: x.rows })), links: [rptLink('3.1', { as_of: r.to }), rptLink('3.6', { as_of: r.to })],
      };
    }
    case 'bank': {
      const accounts = (await call<Array<{ id: string; code: string; name: string; account_number: string | null; gl_account_id: string | null; status: string | null }>>('GET', '/api/v1/bank-accounts'))
        .filter((x) => x.gl_account_id && x.status !== 'I').slice(0, 20);
      const rows = [];
      let total = ZERO;
      for (const x of accounts) {
        const b = await call<{ closing: string }>('GET', `/api/v1/bank-book?${new URLSearchParams({ bank_account_id: x.id, from: r.to, to: r.to })}`);
        total = total.plus(d(b.closing));
        rows.push({ label: `${x.code} ${x.name}`, value: b.closing, kind: 'money' as const, ...(d(b.closing).isNegative() ? { warn: true } : {}) });
      }
      return { figures: [{ label: `ยอดเงินฝากรวม ${accounts.length} บัญชี (ตามบัญชี)`, value: total.toFixed(2), kind: 'money' }], lists: rows.length ? [{ title: 'แยกตามบัญชีเงินฝาก', rows }] : [],
        ...(accounts.length ? {} : { note: 'ยังไม่มีบัญชีเงินฝากที่ผูกเลขที่บัญชี' }), links: [{ route: '/fi/bank/book', label: 'สมุดเงินฝาก' }] };
    }
    default: throw badRequest('ไม่รู้จักคำถามนี้');
  }
}
