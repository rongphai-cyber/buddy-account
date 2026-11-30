/**
 * HANDOFF 223: บิลค้างก่อนวันเริ่มใช้อยู่ที่ "ลูกหนี้/เจ้าหนี้คงค้าง-ยกมา" ไม่ใช่เอกสารขาย/ซื้อของปีเก่า
 *
 * บริษัท A ปีบัญชี 2569 (ค.ศ. 2026 — วันเริ่มใช้) + ปีเก่าที่ปิดแล้ว 2564 (2021) และ 2565 (2022) แบบที่ตัวย้ายข้อมูล Express สร้าง:
 *   IV2111001 30/11/2564 ยอดเงินอย่างเดียว ตัดชำระบางส่วนด้วยใบปรับปรุง MIG-ADJ-AR (ไม่มีลูกค้าที่หัว)  → ย้ายได้
 *   IV2112001 14/12/2564 ยอดเงินอย่างเดียว ลูกค้าอีกราย                                                → ย้ายได้
 *   IV2205001 15/05/2565 มีรายการภาษีขาย                                                              → ย้ายไม่ได้ (คงเป็นเอกสาร แสดงเป็น "ยกมาจากปีที่ปิดแล้ว")
 *   RR2112001 20/12/2564 ซื้อเงินเชื่อ ยอดเงินอย่างเดียว                                                → ย้ายได้ที่เจ้าหนี้คงค้าง-ยกมา
 * บริษัท B มองไม่เห็น/ย้ายเอกสารของ A ไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';

async function call(method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown) {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_CHANGES_HOLDBACK_MS = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

const co: Record<string, string> = {};
const ids: Record<string, string> = {};
const select = (c: string, work = '2026-06-15') => call('POST', '/api/v1/auth/select', { company_id: co[c], work_date: work });
type Row = { id: string; doc_no: string; outstanding: string | null; carried: boolean; doc_class: string; doc_status: string };
type Year = { id: string; code: string; usage: Array<{ key: string; count: number }>; delete_block: string | null };
const q1 = async <T,>(s: { execute: (db: Database['db']) => Promise<{ rows: T[] }> }) => (await s.execute(database.db)).rows[0]!;

describe('HANDOFF 223: pre-start bills belong to the opening AR/AP screens', () => {
  it('setup: closed years 2564/2565 with amount-only bills, a VAT-bearing bill, a supplier bill and a MIG-ADJ-AR receipt', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `OM${c}`, name_th: `บริษัททดสอบยอดยกมา ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    await select('A');
    for (const s of ['2021-01-01', '2022-01-01']) expect((await call('POST', '/api/v1/gl/periods/years', { start_date: s })).status).toBe(200);
    const A = co.A!;
    const br = (await q1(sql<{ id: string }>`SELECT id FROM sys_branch WHERE company_id = ${A} ORDER BY code LIMIT 1`)).id;
    const dt = async (cls: string) => (await q1(sql<{ id: string }>`SELECT id FROM md_doc_type WHERE company_id = ${A} AND doc_class = ${cls} ORDER BY code LIMIT 1`)).id;
    const per = async (d: string) => (await q1(sql<{ id: string }>`SELECT id FROM gl_period WHERE company_id = ${A} AND ${d}::date BETWEEN start_date AND end_date AND deleted_at IS NULL`)).id;
    ids.c1 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C001', 'ลูกค้าหนึ่ง') RETURNING id`)).id;
    ids.c2 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C002', 'ลูกค้าสอง') RETURNING id`)).id;
    ids.s1 = (await q1(sql<{ id: string }>`INSERT INTO md_supplier (company_id, code, name) VALUES (${A}, 'S001', 'ผู้จำหน่ายหนึ่ง') RETURNING id`)).id;
    const doc = async (cls: string, module: string, no: string, date: string, net: number, party: Record<string, string | null>) =>
      (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, vat_period_id, net_amount, amount, amount_after_discount, customer_id, supplier_id)
          VALUES (${A}, ${br}, ${await dt(cls)}, ${cls}, ${module}, ${no}, ${date}, ${await per(date)}, ${await per(date)}, ${net}, ${net}, ${net}, ${party.c ?? null}, ${party.s ?? null}) RETURNING id`)).id;
    ids.iv1 = await doc('IV', 'AR', 'IV2111001', '2021-11-30', 10700, { c: ids.c1 });
    ids.iv2 = await doc('IV', 'AR', 'IV2112001', '2021-12-14', 5350, { c: ids.c2 });
    ids.iv3 = await doc('IV', 'AR', 'IV2205001', '2022-05-15', 2140, { c: ids.c1 });
    ids.rr1 = await doc('RR', 'AP', 'RR2112001', '2021-12-20', 3210, { s: ids.s1 });
    await sql`INSERT INTO tax_vat_entry (company_id, vat_kind, doc_no, doc_date, tax_invoice_date, vat_period_id, header_id, base_amount, vat_amount) VALUES (${A}, 'S', 'IV2205001', '2022-05-15', '2022-05-15', ${await per('2022-05-15')}, ${ids.iv3}, 2000, 140)`.execute(database.db);
    // ใบปรับปรุงการย้ายข้อมูล (แบบ migrate.ts): ใบเสร็จไม่มีลูกค้าที่หัว ตัดบิลหลายราย
    ids.mig = (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, net_amount, remark)
        VALUES (${A}, ${br}, ${await dt('RE')}, 'RE', 'AR', 'MIG-ADJ-AR', '2026-01-31', ${await per('2026-01-31')}, 1700, '[ย้ายข้อมูล] ปรับยอดตัดชำระ/มัดจำคงเหลือให้ตรงกับ Express (ชำระนอกใบเสร็จ/ใบสำคัญจ่าย)') RETURNING id`)).id;
    await sql`INSERT INTO doc_settlement (company_id, payment_header_id, invoice_header_id, amount) VALUES (${A}, ${ids.mig}, ${ids.iv1}, 700), (${A}, ${ids.mig}, ${ids.iv3}, 1000)`.execute(database.db);
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${A} AND code IN ('2564', '2565')`.execute(database.db);
    await sql`UPDATE gl_period p SET is_locked = true FROM gl_fiscal_year y WHERE y.id = p.fiscal_year_id AND y.company_id = ${A} AND y.code IN ('2564', '2565')`.execute(database.db);
  });

  it('before moving: the opening AR screen lists the closed-year bills as carried rows (read-only, in the total) and offers to move the 2 amount-only ones', async () => {
    const r = await call('GET', '/api/v1/ar-opening');
    expect(r.status).toBe(200);
    expect(r.body.start_date).toBe('2026-01-01');
    expect(r.body.movable).toBe(2);
    expect((r.body.rows as Row[]).map((x) => [x.doc_no, x.carried, x.doc_class, x.outstanding])).toEqual([
      ['IV2111001', true, 'IV', '10000.00'], ['IV2205001', true, 'IV', '1140.00'], ['IV2112001', true, 'IV', '5350.00']]);
    expect(r.body.total).toBe('16490.00');
    expect(r.body.carried_total).toBe('16490.00');
    const m = await call('GET', '/api/v1/ar-opening/move-candidates');
    expect(m.body.rows.map((x: { doc_no: string; party_code: string; outstanding: string }) => [x.doc_no, x.party_code, x.outstanding])).toEqual([['IV2111001', 'C001', '10000.00'], ['IV2112001', 'C002', '5350.00']]);
    expect((await call('GET', '/api/v1/ap-opening/move-candidates')).body.rows.map((x: { doc_no: string }) => x.doc_no)).toEqual(['RR2112001']);
    // ปีที่มีบิลอยู่ยังลบไม่ได้
    const y = ((await call('GET', '/api/v1/gl/periods')).body as Year[]).find((x) => x.code === '2564')!;
    expect(y.usage.find((u) => u.key === 'doc_header')?.count).toBe(3);
    expect(y.delete_block).toMatch(/ยังมีรายการ/);
  });

  it('company B sees none of A\'s bills and cannot move them (404-free no-op, A unchanged)', async () => {
    await select('B');
    expect((await call('GET', '/api/v1/ar-opening/move-candidates')).body.rows).toEqual([]);
    const l = await call('GET', '/api/v1/ar-opening');
    expect([l.body.rows, l.body.movable]).toEqual([[], 0]);
    const mv = await call('POST', '/api/v1/ar-opening/move-to-opening', { ids: [ids.iv1, ids.iv2] });
    expect([mv.status, mv.body.moved]).toEqual([200, 0]);
    const h = await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_header WHERE id IN (${ids.iv1!}, ${ids.iv2!}) AND is_opening`);
    expect(h.n).toBe(0);
    await select('A');
  });

  it('moves only eligible bills in one go: is_opening, no period, activity log TO_OPENING, settlements still count; repeat = 0', async () => {
    const mv = await call('POST', '/api/v1/ar-opening/move-to-opening', { ids: [ids.iv1, ids.iv2, ids.iv3, ids.rr1] });
    expect(mv.status, JSON.stringify(mv.body)).toBe(200);
    expect([mv.body.moved, mv.body.rows.map((x: { doc_no: string }) => x.doc_no)]).toEqual([2, ['IV2111001', 'IV2112001']]);   // ภาษีขาย / ใบซื้อ (คนละหน้าจอ) ไม่ย้าย
    const hs = (await sql<{ doc_no: string; is_opening: boolean; period_id: string | null; vat_period_id: string | null }>`SELECT doc_no, is_opening, period_id, vat_period_id FROM doc_header WHERE id IN (${ids.iv1!}, ${ids.iv2!}, ${ids.iv3!}, ${ids.rr1!}) ORDER BY doc_no`.execute(database.db)).rows;
    expect(hs.map((h) => [h.doc_no, h.is_opening, h.period_id === null, h.vat_period_id === null])).toEqual([
      ['IV2111001', true, true, true], ['IV2112001', true, true, true], ['IV2205001', false, false, false], ['RR2112001', false, false, false]]);
    const log = (await sql<{ action: string; doc_no: string; module: string }>`SELECT action, doc_no, module FROM sys_activity_log WHERE action = 'TO_OPENING' ORDER BY doc_no`.execute(database.db)).rows;
    expect(log).toEqual([{ action: 'TO_OPENING', doc_no: 'IV2111001', module: 'AR' }, { action: 'TO_OPENING', doc_no: 'IV2112001', module: 'AR' }]);
    // ยอดที่ MIG-ADJ ตัดไว้ยังนับ (บิลค้าง 10,000 ไม่ใช่ 10,700)
    const out = await q1(sql<{ v: string }>`SELECT outstanding::text AS v FROM v_ar_outstanding WHERE header_id = ${ids.iv1!}`);
    expect(out.v).toBe('10000.00');
    const r = await call('GET', '/api/v1/ar-opening');
    expect((r.body.rows as Row[]).map((x) => [x.doc_no, x.carried, x.outstanding])).toEqual([['IV2111001', false, '10000.00'], ['IV2112001', false, '5350.00'], ['IV2205001', true, '1140.00']]);
    expect([r.body.total, r.body.carried_total, r.body.movable]).toEqual(['16490.00', '1140.00', 0]);
    const one = await call('GET', `/api/v1/ar-opening/${ids.iv1}`);
    expect([one.status, one.body.outstanding, one.body.settlements.map((s: { doc_no: string }) => s.doc_no)]).toEqual([200, '10000.00', ['MIG-ADJ-AR']]);
    // ทำซ้ำ = ไม่ย้ายอะไร ไม่บันทึกซ้ำ
    expect((await call('POST', '/api/v1/ar-opening/move-to-opening', { ids: [ids.iv1, ids.iv2] })).body.moved).toBe(0);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_activity_log WHERE action = 'TO_OPENING'`)).n).toBe(2);
    // เจ้าหนี้: หน้าจอเจ้าหนี้คงค้าง-ยกมา
    const ap = await call('POST', '/api/v1/ap-opening/move-to-opening', { ids: [ids.rr1] });
    expect(ap.body.moved).toBe(1);
    expect((await call('GET', '/api/v1/ap-opening')).body.rows.map((x: Row) => [x.doc_no, x.carried])).toEqual([['RR2112001', false]]);
  });

  it('year 2564 is now empty (opening bills do not count) and can be deleted; the year picker no longer lists it', async () => {
    const ys = (await call('GET', '/api/v1/gl/periods')).body as Year[];
    const y = ys.find((x) => x.code === '2564')!;
    expect([y.usage, y.delete_block]).toEqual([[], null]);
    expect(ys.find((x) => x.code === '2565')!.usage.find((u) => u.key === 'doc_header')?.count).toBe(1);
    const docs = await call('GET', `/api/v1/gl/periods/years/${y.id}/documents`);
    expect(docs.body.rows).toEqual([]);
    const del = await call('DELETE', `/api/v1/gl/periods/years/${y.id}`);
    expect(del.status, JSON.stringify(del.body)).toBe(200);
    const me = (await call('GET', '/api/v1/auth/me')).body;
    expect(me.fiscal_years.map((x: { code: string }) => x.code)).toEqual(['2565', '2569']);
    // บิลยกมายังอยู่และรับชำระได้ตามเดิม
    expect((await call('GET', '/api/v1/ar-opening')).body.total).toBe('16490.00');
  });

  it('after closing 2569 in Buddy: its unpaid bills appear in 2570\'s opening list as carried rows; paid ones do not; no double count with the AR view', async () => {
    const A = co.A!;
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2027-01-01' })).status).toBe(200);
    const br = (await q1(sql<{ id: string }>`SELECT id FROM sys_branch WHERE company_id = ${A} ORDER BY code LIMIT 1`)).id;
    const dt = (await q1(sql<{ id: string }>`SELECT id FROM md_doc_type WHERE company_id = ${A} AND doc_class = 'IV' ORDER BY code LIMIT 1`)).id;
    const mk = async (no: string, net: number) => (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, net_amount, customer_id)
        VALUES (${A}, ${br}, ${dt}, 'IV', 'AR', ${no}, '2026-05-01', ${net}, ${ids.c2!}) RETURNING id`)).id;
    const unpaid = await mk('IV6905001', 500);
    const paid = await mk('IV6905002', 300);
    await sql`INSERT INTO doc_settlement (company_id, payment_header_id, invoice_header_id, amount) VALUES (${A}, ${ids.mig!}, ${paid}, 300)`.execute(database.db);
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${A} AND code = '2569'`.execute(database.db);
    await select('A', '2027-02-01');
    const r = await call('GET', '/api/v1/ar-opening');
    expect(r.body.start_date).toBe('2027-01-01');
    const carried = (r.body.rows as Row[]).filter((x) => x.carried).map((x) => [x.doc_no, x.outstanding]);
    expect(carried).toEqual([['IV2205001', '1140.00'], ['IV6905001', '500.00']]);
    expect((r.body.rows as Row[]).find((x) => x.id === paid)).toBeUndefined();
    expect((r.body.rows as Row[]).find((x) => x.id === unpaid)?.carried).toBe(true);
    // ยอดรวมของหน้านี้ = ลูกหนี้คงค้างทั้งหมดก่อนวันเริ่มใช้ (ไม่ซ้ำกับรายงานลูกหนี้ที่อ่าน v_ar_outstanding)
    const all = await q1(sql<{ v: string }>`SELECT sum(outstanding)::text AS v FROM v_ar_outstanding WHERE company_id = ${A}`);
    expect(r.body.total).toBe(all.v);
    // ตัวเลือกย้าย = ยอดเงินอย่างเดียว (ใบที่มีภาษีขายไม่ใช่) · ชำระครบแล้วก็ย้ายได้ (ให้ปีเก่าว่าง ลบได้)
    expect((await call('GET', '/api/v1/ar-opening/move-candidates')).body.rows.map((x: { doc_no: string }) => x.doc_no)).toEqual(['IV6905001', 'IV6905002']);
    await sql`UPDATE gl_fiscal_year SET status = 'O' WHERE company_id = ${A} AND code = '2569'`.execute(database.db);
    await select('A');
  });

  it('MIG-ADJ-AR receipt: read-only detail lists every bill it settles with customer, no party required', async () => {
    const r = await call('GET', `/api/v1/ar-receipts/${ids.mig}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect([r.body.migration, r.body.editable, r.body.customer_id]).toEqual([true, false, null]);
    expect(r.body.settlements.map((s: { doc_no: string; party_code: string; party_name: string; amount: string; is_opening: boolean }) => [s.party_code, s.party_name, s.doc_no, s.amount, s.is_opening])).toEqual([
      ['C001', 'ลูกค้าหนึ่ง', 'IV2111001', '700.00', true], ['C001', 'ลูกค้าหนึ่ง', 'IV2205001', '1000.00', false], ['C002', 'ลูกค้าสอง', 'IV6905002', '300.00', false]]);
    // ใบเสร็จปกติยังเป็นแบบเดิม (migration = false)
    await select('B');
    expect((await call('GET', `/api/v1/ar-receipts/${ids.mig}`)).status).toBe(404);
    await select('A');
  });
});
