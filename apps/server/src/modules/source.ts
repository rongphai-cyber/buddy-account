import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { compareSourceTotals, d, parseSourceTotals, sourceSystemLabel, type SourceTotalField } from '@buddy/core';
import type { Database, Db } from '../db.js';
import { AppError, requireCompany } from '../http.js';
import { logActivity } from '../audit.js';
import { periodFor } from './gl/journals.js';
import { branchStateOf } from './sync/branch.js';
import { payrollSource } from './wts.js';

/**
 * WTS Connect v1 (docs/17 ข้อ 3.1 · B0.1): เอกสารที่ระบบอื่น (WTS-POS WTS-Living WTS-HR) ส่งเข้าผ่านกุญแจ API
 * header  X-Source-System (เช่น wts-pos) · X-Source-Ref (≤ 100 ตัว) · X-Source-Version (จำนวนเต็ม ค่าเริ่มต้น 1)
 *  - ยังไม่มีเอกสารเลขอ้างอิงนี้ → สร้าง ตอบ 201
 *  - มีแล้วรุ่นเท่ากัน → ตอบ 200 เอกสารเดิม (ไม่สร้างซ้ำ) · รุ่นสูงกว่า → แก้เอกสารเดิม (ใบสำคัญถูกแทน) · รุ่นต่ำกว่า → 409 STALE_VERSION
 *  - เอกสารที่มาจากระบบอื่น แก้/ยกเลิกที่หน้าจอ Buddy ไม่ได้ (ทำที่ต้นทาง) ยกเว้นผู้ใช้ระดับอนุมัติ 9 ยกเลิก/ลบได้พร้อมเหตุผล (บันทึก log)
 */
export type Source = { system: string; ref: string; version: number };
type Handler = (req: FastifyRequest, reply: FastifyReply) => unknown;

const H = { system: 'x-source-system', ref: 'x-source-ref', version: 'x-source-version' } as const;

/** ชื่อระบบที่แสดง: wts-pos → WTS-POS */
export const sourceLabel = (s: string) => sourceSystemLabel(s);

const bad = (m: string) => new AppError(400, 'BAD_SOURCE', m);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

/**
 * ขอบเขตเอกสารของกุญแจ API สำหรับ API อ่านรายการ (docs/07 "ขอบเขตของกุญแจ" · docs/23 C3):
 * null = เห็นทุกเอกสาร (หน้าจอ Buddy หรือกุญแจขอบเขต A) · { own } = กุญแจขอบเขต S เห็นเอกสารที่คีย์ใน Buddy + ที่ระบบ own ส่งเข้ามา
 * own = X-Source-System ของคำขอ หรือระบบที่ผูกกับกุญแจ (ไม่มีทั้งสอง = ไม่เห็นเอกสารของโปรแกรมอื่นเลย)
 */
export async function keyDocScope(db: Db, req: FastifyRequest): Promise<{ own: string | null } | null> {
  const a = req.auth;
  if (!a?.apiKeyId || !a.companyId) return null;
  const key = await db.selectFrom('sys_api_key').select(['source_system', 'doc_scope']).where('id', '=', a.apiKeyId).where('company_id', '=', a.companyId).executeTakeFirstOrThrow();
  const sys = one(req.headers[H.system]) || null;
  if (sys !== null && !/^[a-z][a-z0-9-]{1,29}$/.test(sys)) throw bad('X-Source-System ต้องเป็นตัวพิมพ์เล็ก a-z ตัวเลข และ - ยาว 2–30 ตัว เช่น wts-pos');
  if (sys && key.source_system && sys !== key.source_system) throw new AppError(403, 'SOURCE_MISMATCH', `กุญแจ API นี้ผูกกับระบบ ${key.source_system} — ใช้กุญแจของระบบ ${sys} หรือแก้ "ระบบที่ใช้กุญแจ" ที่หน้ากุญแจ API`);
  if (key.doc_scope === 'A') return null;
  return { own: sys ?? key.source_system ?? null };
}

export function sourceOf(req: FastifyRequest): Source | null {
  const sys = one(req.headers[H.system]), ref = one(req.headers[H.ref]), ver = one(req.headers[H.version]);
  if (!sys && !ref && !ver) return null;
  if (!req.auth?.apiKeyId) throw bad('ส่ง X-Source-* ได้เฉพาะคำขอที่ใช้กุญแจ API (docs/07) — หน้าจอ Buddy ไม่ต้องส่ง');
  if (!sys || !/^[a-z][a-z0-9-]{1,29}$/.test(sys)) throw bad('X-Source-System ต้องเป็นตัวพิมพ์เล็ก a-z ตัวเลข และ - ยาว 2–30 ตัว เช่น wts-pos');
  if (!ref || ref.length > 100) throw bad('X-Source-Ref ต้องมีค่าและยาวไม่เกิน 100 ตัวอักษร เช่น pos:BK01:2026-10-15:HS');
  const version = ver === undefined || ver === '' ? 1 : Number(ver);
  if (!Number.isInteger(version) || version < 1 || version > 2147483647) throw bad('X-Source-Version ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
  return { system: sys, ref, version };
}

type Found = { table: 'doc_header' | 'gl_journal'; id: string; no: string; date: string; status: string; version: number; system: string; ref: string; cancel_reason: string | null };

async function findById(database: Database, companyId: string, id: string): Promise<Found | null> {
  const db = database.db;
  const h = await db.selectFrom('doc_header').select(['id', 'doc_no as no', 'doc_date as date', 'doc_status as status', 'source_system', 'source_ref', 'source_version', 'cancel_reason'])
    .where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  const j = h ? null : await db.selectFrom('gl_journal').select(['id', 'voucher_no as no', 'voucher_date as date', 'doc_status as status', 'source_system', 'source_ref', 'source_version', sql<string | null>`NULL`.as('cancel_reason')])
    .where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
  const r = h ?? j;
  if (!r?.source_system) return null;
  return { table: h ? 'doc_header' : 'gl_journal', id: r.id, no: r.no, date: String(r.date).slice(0, 10), status: r.status, version: r.source_version ?? 1, system: r.source_system, ref: r.source_ref ?? '', cancel_reason: r.cancel_reason ?? null };
}

async function findBySource(database: Database, companyId: string, s: Source): Promise<Found | null> {
  const db = database.db;
  const h = await db.selectFrom('doc_header').select(['id', 'doc_no as no', 'doc_date as date', 'doc_status as status', 'source_version', 'cancel_reason'])
    .where('company_id', '=', companyId).where('source_system', '=', s.system).where('source_ref', '=', s.ref).where('deleted_at', 'is', null).executeTakeFirst();
  const j = h ? null : await db.selectFrom('gl_journal').select(['id', 'voucher_no as no', 'voucher_date as date', 'doc_status as status', 'source_version', sql<string | null>`NULL`.as('cancel_reason')])
    .where('company_id', '=', companyId).where('source_system', '=', s.system).where('source_ref', '=', s.ref).where('deleted_at', 'is', null).executeTakeFirst();
  const r = h ?? j;
  if (!r) return null;
  return { table: h ? 'doc_header' : 'gl_journal', id: r.id, no: r.no, date: String(r.date).slice(0, 10), status: r.status, version: r.source_version ?? 1, system: s.system, ref: s.ref, cancel_reason: r.cancel_reason ?? null };
}

async function stamp(database: Database, companyId: string, table: 'doc_header' | 'gl_journal', id: string, s: Source) {
  const set = { source_system: s.system, source_ref: s.ref, source_version: s.version };
  try {
    const r = table === 'doc_header'
      ? await database.db.updateTable('doc_header').set(set).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst()
      : await database.db.updateTable('gl_journal').set(set).where('id', '=', id).where('company_id', '=', companyId).where('deleted_at', 'is', null).executeTakeFirst();
    return Number(r.numUpdatedRows) > 0;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new AppError(409, 'DUPLICATE_SOURCE', `เลขอ้างอิง ${s.ref} ถูกส่งเข้ามาพร้อมกันสองครั้ง — ส่งใหม่อีกครั้ง (ระบบจะตอบเอกสารเดิม)`);
    throw e;
  }
}

/**
 * B0.2 ตรวจยอดต้นทาง (docs/17 ข้อ 3.2): `source_totals` ในเนื้อคำขอ = ยอดที่ระบบต้นทางคำนวณ
 * เทียบกับเอกสารที่ Buddy เพิ่งบันทึก (ในทรานแซกชันเดียวกัน) — ต่างแม้ 0.01 → 422 AMOUNT_MISMATCH และไม่บันทึกอะไรเลย
 */
function totalsOf(req: FastifyRequest) {
  const p = parseSourceTotals((req.body as { source_totals?: unknown } | null | undefined)?.source_totals);
  if (p?.errors.length) throw new AppError(400, 'BAD_SOURCE', p.errors.join(' · '), p.errors.map((m) => ({ field: 'source_totals', message: m })));
  return p?.totals ?? null;
}
async function checkTotals(database: Database, companyId: string, table: 'doc_header' | 'gl_journal', id: string, want: Partial<Record<SourceTotalField, string>> | null) {
  if (!want) return;
  let have: Partial<Record<SourceTotalField, string | null>>;
  if (table === 'doc_header') {
    // ใบสำคัญของเอกสารรวมต้นทุนขาย/ภาษี จึงไม่มี "ยอดรวม" เดียวให้เทียบ — เอกสารเทียบยอดหัวเอกสาร
    if (want.total !== undefined) throw new AppError(400, 'BAD_SOURCE', 'source_totals.total ใช้กับใบสำคัญเท่านั้น — เอกสารให้ส่ง net_amount taxable_amount vat_amount wht_amount');
    const h = await database.db.selectFrom('doc_header').select(['net_amount', 'vat_amount', 'wht_amount']).where('id', '=', id).where('company_id', '=', companyId).executeTakeFirstOrThrow();
    // มูลค่าก่อน VAT = ยอดสุทธิ − VAT (taxable_amount ของราคารวม VAT เก็บยอดรวม VAT ตาม Express จึงใช้เทียบตรงไม่ได้)
    have = { net_amount: h.net_amount, taxable_amount: d(h.net_amount).minus(d(h.vat_amount)).toFixed(2), vat_amount: h.vat_amount, wht_amount: h.wht_amount };
  } else {
    const bad = (Object.keys(want) as SourceTotalField[]).filter((k) => k !== 'total');
    if (bad.length) throw new AppError(400, 'BAD_SOURCE', `ใบสำคัญเทียบได้เฉพาะ source_totals.total (ยอดรวมเดบิต = เครดิต) — ไม่รับ ${bad.join(' ')}`);
    const j = await database.db.selectFrom('gl_journal').select('total_debit').where('id', '=', id).where('company_id', '=', companyId).executeTakeFirstOrThrow();
    have = { total: j.total_debit };
  }
  const diff = compareSourceTotals(want, have);
  if (diff.length) throw new AppError(422, 'AMOUNT_MISMATCH', `ยอดไม่ตรงกับระบบต้นทาง ไม่บันทึก: ${diff.map((x) => `${x.label} ต้นทาง ${x.source} · Buddy ${x.buddy} (ต่าง ${x.diff})`).join(' · ')} — ตรวจการปัดเศษ/อัตราภาษี/ราคารวมหรือแยก VAT ที่ต้นทาง`,
    diff.map((x) => ({ field: `source_totals.${x.field}`, message: `ต้นทาง ${x.source} · Buddy ${x.buddy} · ต่าง ${x.diff}` })));
}

/**
 * ทำเงินเดือนที่เดียว (สำนักงานบัญชี: บางกิจการทำที่ WTS-HR บางกิจการที่ Buddy): ใบสำคัญจาก WTS-HR (X-Source-System wts-sop)
 * รับเฉพาะบริษัทที่ตั้ง "ทำเงินเดือนที่" = WTS-HR (ค่าตั้ง pay.source) — ใช้กับการสร้างใบใหม่และการส่งรุ่นใหม่ (แก้ใบเดิม)
 * ส่งซ้ำรุ่นเดิมของเลขอ้างอิงที่รับไว้แล้ว ยังตอบใบเดิมตามปกติ (ไม่ถูกด่านนี้)
 */
async function guardPayrollSource(database: Database, companyId: string, url: string, s: Source) {
  if (s.system !== 'wts-sop' || url !== '/api/v1/gl/journals') return;
  if ((await payrollSource(database.db, companyId)) === 'wts-sop') {
    // ทางกลับ: เดือนนี้บันทึกรอบเงินเดือนใน Buddy ไปแล้ว (ก่อนเปลี่ยนมาทำที่ WTS-HR) → ไม่รับซ้ำ · เดือน = YYYY-MM ในเลขอ้างอิง sop:<รหัส>:<YYYY-MM>[:ADJn]
    const ym = /^sop:.+:(\d{4}-\d{2})(?::ADJ\d+)?$/.exec(s.ref)?.[1];
    if (!ym) return;
    const run = (await sql<{ doc_no: string | null }>`SELECT doc_no FROM pay_run WHERE company_id = ${companyId} AND status IN ('N','P')
      AND deleted_at IS NULL AND to_char(tax_month, 'YYYY-MM') = ${ym} ORDER BY doc_no LIMIT 1`.execute(database.db)).rows[0];
    if (run) throw new AppError(409, 'PAYROLL_MONTH_IN_BUDDY', `เดือน ${ym.slice(5)}/${Number(ym.slice(0, 4)) + 543} บันทึกรอบเงินเดือนใน Buddy แล้ว (${run.doc_no ?? '-'}) จึงรับใบสำคัญเงินเดือนจาก ${sourceLabel(s.system)} (อ้างอิง ${s.ref}) ไม่ได้ — 1 บริษัททำเงินเดือนได้ที่เดียว · ถ้าจะใช้ยอดจาก ${sourceLabel(s.system)}: ยกเลิกรอบเงินเดือนนั้นใน Buddy (เงินเดือน › รอบเงินเดือน) ก่อน แล้วส่งใหม่`);
    return;
  }
  throw new AppError(409, 'PAYROLL_SOURCE_BUDDY', `บริษัทนี้ตั้งให้ทำเงินเดือนที่ Buddy (เมนูเงินเดือน) จึงรับใบสำคัญเงินเดือนจาก ${sourceLabel(s.system)} ไม่ได้ (อ้างอิง ${s.ref}) — 1 บริษัททำเงินเดือนได้ที่เดียว · ถ้าจะทำเงินเดือนของบริษัทนี้ที่ ${sourceLabel(s.system)}: ผู้ดูแลระบบเข้า Buddy › เริ่มระบบ › รายละเอียดกิจการ › แท็บ ระบบที่ใช้งาน › "ทำเงินเดือนที่" เลือก WTS-HR แล้วส่งใหม่`);
}

const periodClosed = (s: Source) => new AppError(409, 'PERIOD_CLOSED', `เอกสารอ้างอิง ${s.ref} อยู่ในงวดที่ปิดแล้ว แก้ย้อนหลังไม่ได้ — ส่งเป็นเอกสารปรับปรุงด้วยเลขอ้างอิงใหม่ในงวดที่เปิดอยู่`);

/** API ที่แก้เนื้อหา/ยอดไม่ได้ แต่ทำกับเอกสารจากระบบอื่นได้ (พิมพ์ · หนังสือรับรองที่ได้รับ · ลงบัญชีใหม่ตามค่าตั้ง · คัดลอกเป็นใบใหม่) */
const FREE = /\/(printed|wht-cert|repost|copy|posting-preview)$/;
const CANCEL = /\/cancel$|^POST \/api\/v1\/docs\/:kind\/:id\/delete$/;

/** เอกสารจากระบบอื่น: หน้าจอ/ระบบอื่นแก้ ยกเลิก ลบ ไม่ได้ — ต้องทำที่ระบบต้นทาง (ส่ง X-Source-System เดียวกัน) */
async function guardLocked(database: Database, req: FastifyRequest, routeKey: string, src: Source | null) {
  const id = (req.params as { id?: unknown } | undefined)?.id;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || FREE.test(routeKey)) return;
  const a = requireCompany(req);
  const f = await findById(database, a.companyId, id);
  if (!f || src?.system === f.system) return;
  if (CANCEL.test(routeKey) && a.approvalLevel >= 9) {
    await logActivity(database.db, a, { module: 'SOURCE', action: 'SOURCE_OVERRIDE', docNo: f.no, table: f.table, rowId: f.id, detail: { route: routeKey, source_system: f.system, source_ref: f.ref, reason: (req.body as { reason?: unknown } | undefined)?.reason ?? null } });
    return;
  }
  throw new AppError(403, 'SOURCE_LOCKED', `เอกสาร ${f.no} มาจาก ${sourceLabel(f.system)} (อ้างอิง ${f.ref}) — แก้หรือยกเลิกที่โปรแกรม ${sourceLabel(f.system)} · ผู้ใช้ระดับอนุมัติ 9 ยกเลิกได้โดยระบุเหตุผล`);
}

/**
 * ครอบตัวจัดการ API ข้อมูลบริษัท (ในทรานแซกชันของคำขอ — permissions.ts): ตรวจเอกสารจากระบบอื่น + ส่งซ้ำไม่ลงซ้ำ
 * handlers = ตัวจัดการเดิมของทุก API (ใช้เรียก PUT …/:id ตอนรุ่นสูงกว่า) · authorize = ตรวจสิทธิ์ของ API นั้น
 */
export async function withSource(database: Database, req: FastifyRequest, reply: FastifyReply, routeKey: string, call: () => unknown,
  handlers: Map<string, { handler: Handler; self: unknown }>, authorize: (req: FastifyRequest, method: string, url: string) => Promise<void>) {
  const [method, url] = routeKey.split(' ') as [string, string];
  if (method === 'GET' || method === 'HEAD') return call();
  const src = sourceOf(req);
  if (src && branchStateOf(database)) throw bad('เครื่องสาขาไม่รับเอกสารจากระบบอื่น — ส่งเข้าเครื่องสำนักงานใหญ่');
  await guardLocked(database, req, routeKey, src);
  if (!src || method !== 'POST' || url.includes(':')) return call();

  const a = requireCompany(req);
  const want = totalsOf(req);
  const ex = await findBySource(database, a.companyId, src);
  if (ex) {
    const res = { id: ex.id, [ex.table === 'doc_header' ? 'doc_no' : 'voucher_no']: ex.no, source_system: src.system, source_ref: src.ref };
    if (ex.status === 'C') throw new AppError(409, 'SOURCE_CANCELLED', `เอกสาร ${ex.no} (อ้างอิง ${src.ref}) ถูกยกเลิกใน Buddy แล้ว${ex.cancel_reason ? ` — ${ex.cancel_reason}` : ''} · ให้ผู้ดูแลลบเอกสารที่ยกเลิกใน Buddy ก่อน หรือส่งด้วยเลขอ้างอิงใหม่`);
    if (src.version === ex.version) { reply.code(200); return { ...res, source_version: ex.version, duplicate: true }; }
    if (src.version < ex.version) throw new AppError(409, 'STALE_VERSION', `เอกสาร ${ex.no} (อ้างอิง ${src.ref}) เป็นรุ่น ${ex.version} แล้ว — รุ่น ${src.version} ที่ส่งมาเก่ากว่า ไม่บันทึก`);
    await guardPayrollSource(database, a.companyId, url, src);
    // รุ่นสูงกว่า → แก้เอกสารเดิมด้วย API แก้ไขของเอกสารชนิดนั้น (ใบสำคัญถูกแทนตามปกติ)
    const putKey = `PUT ${url}/:id`;
    const put = handlers.get(putKey);
    if (!put) throw new AppError(409, 'SOURCE_NO_EDIT', `เอกสารชนิดนี้แก้ผ่าน API ไม่ได้ — ยกเลิกเอกสาร ${ex.no} ที่ต้นทางแล้วส่งด้วยเลขอ้างอิงใหม่`);
    await authorize(req, 'PUT', `${url}/:id`);
    // ยอดยกมาที่ลงวันที่ก่อนเริ่มใช้ไม่มีงวด (NO_PERIOD) — API แก้ไขของเอกสารชนิดนั้นตรวจวันที่เอง
    try { await periodFor(database.db, a.companyId, ex.date); } catch (e) { if ((e as AppError).code === 'PERIOD_LOCKED') throw periodClosed(src); if ((e as AppError).code !== 'NO_PERIOD') throw e; }
    (req as { params: unknown }).params = { id: ex.id };
    let out: unknown;
    try { out = await put.handler.call(put.self, req, reply); } catch (e) { if ((e as AppError).code === 'PERIOD_LOCKED') throw periodClosed(src); throw e; }
    await stamp(database, a.companyId, ex.table, ex.id, src);
    await checkTotals(database, a.companyId, ex.table, ex.id, want);
    reply.code(200);
    return { ...(out as object), ...res, source_version: src.version, updated: true };
  }
  await guardPayrollSource(database, a.companyId, url, src);
  const out = await call() as { id?: unknown } | null;
  const id = typeof out?.id === 'string' ? out.id : null;
  const table = !id ? null : (await stamp(database, a.companyId, 'doc_header', id, src)) ? 'doc_header' : (await stamp(database, a.companyId, 'gl_journal', id, src)) ? 'gl_journal' : null;
  if (!id || !table) throw bad(`API ${url} ไม่ได้สร้างเอกสารหรือใบสำคัญ จึงรับ X-Source-* ไม่ได้ — ส่งเฉพาะ API สร้างเอกสาร/ใบสำคัญ`);
  await checkTotals(database, a.companyId, table, id, want);
  reply.code(201);
  return { ...out, source_system: src.system, source_ref: src.ref, source_version: src.version };
}
