/**
 * HANDOFF 224: ใบปรับปรุงการย้ายข้อมูล (MIG-ADJ-AR) ยกเลิก/ลบได้ · บิลยกมาที่ไม่มีอยู่จริงลบได้หลังยกเลิกใบที่ตัดบิล · แท็บรายการรับชำระของบิลยกมา
 *
 * บริษัท A (วันเริ่มใช้ 01/01/2569 · ปี 2564 ปิดแล้ว) ข้อมูลแบบที่ย้ายมาจาก Express แล้วกดย้ายเป็นยอดยกมา (HANDOFF 223):
 *   IV202111001 ลูกหนี้ยกมา 1,500.00 — MIG-ADJ-AR ตัด 1,399.23 (ค้าง 100.77)
 *   IV202112001 ลูกหนี้ยกมา 800.00 ไม่มีการรับชำระ (source_system ตั้งไว้)
 *   IV6901001  ใบขายเงินเชื่อปีนี้ 2,000.00 — MIG-ADJ-AR ตัด 500.00
 *   AI6901001  มัดจำรับ 1,000.00 — MIG-ADJ-AR ปรับยอดที่ใช้แล้ว 300.00
 *   MIG-ADJ-AR ใบเสร็จไม่มีลูกค้าที่หัว (แบบ migrate.ts)
 * บริษัท B มองไม่เห็น/ยกเลิก/ลบเอกสารของ A ไม่ได้ (404)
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

async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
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
const select = (c: string) => call('POST', '/api/v1/auth/select', { company_id: co[c], work_date: '2026-06-15' });
const q1 = async <T,>(s: { execute: (db: Database['db']) => Promise<{ rows: T[] }> }) => (await s.execute(database.db)).rows[0]!;
const outstanding = async (id: string | undefined) => (await q1(sql<{ v: string | null }>`SELECT (SELECT outstanding::text FROM v_ar_outstanding WHERE header_id = ${id}) AS v`)).v;
const logOf = async (docNo: string) => (await sql<{ action: string }>`SELECT action FROM sys_activity_log WHERE doc_no = ${docNo} AND company_id = ${co.A!} AND action <> 'SOURCE_OVERRIDE' ORDER BY seq`.execute(database.db)).rows.map((r) => r.action);
type Settled = { doc_no: string; doc_class: string; amount: string; doc_status: string; migration: boolean };

describe('HANDOFF 224: cancel/delete the Express adjustment receipt (MIG-ADJ) and the carried-forward bills it settles', () => {
  it('setup: opening bills settled by a no-party MIG-ADJ-AR receipt (+ a current-year bill and a deposit adjustment)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `MA${c}`, name_th: `บริษัททดสอบใบปรับปรุง ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    await select('A');
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2021-01-01' })).status).toBe(200);
    const A = co.A!;
    const br = (await q1(sql<{ id: string }>`SELECT id FROM sys_branch WHERE company_id = ${A} ORDER BY code LIMIT 1`)).id;
    const dt = async (cls: string) => (await q1(sql<{ id: string }>`SELECT id FROM md_doc_type WHERE company_id = ${A} AND doc_class = ${cls} ORDER BY code LIMIT 1`)).id;
    const per = async (d: string) => (await q1(sql<{ id: string }>`SELECT id FROM gl_period WHERE company_id = ${A} AND ${d}::date BETWEEN start_date AND end_date AND deleted_at IS NULL`)).id;
    ids.c1 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C001', 'ลูกค้าหนึ่ง') RETURNING id`)).id;
    ids.c2 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C002', 'ลูกค้าสอง') RETURNING id`)).id;
    const opening = async (no: string, date: string, net: number, cust: string, source: string | null) =>
      (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, is_opening, net_amount, amount, amount_after_discount, customer_id, party_name, source_system)
          VALUES (${A}, ${br}, ${await dt('IV')}, 'IV', 'AR', ${no}, ${date}, true, ${net}, ${net}, ${net}, ${cust}, 'ลูกค้า', ${source}) RETURNING id`)).id;
    ids.ob1 = await opening('IV202111001', '2021-11-30', 1500, ids.c1, null);
    ids.ob2 = await opening('IV202112001', '2021-12-14', 800, ids.c2, 'express');
    ids.iv = (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, net_amount, amount, amount_after_discount, customer_id)
        VALUES (${A}, ${br}, ${await dt('IV')}, 'IV', 'AR', 'IV6901001', '2026-01-10', ${await per('2026-01-10')}, 2000, 2000, 2000, ${ids.c2}) RETURNING id`)).id;
    ids.ai = (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, price_type, net_amount, amount, amount_after_discount, customer_id)
        VALUES (${A}, ${br}, ${await dt('AI')}, 'AI', 'AR', 'AI6901001', '2026-01-05', ${await per('2026-01-05')}, '0', 1000, 1000, 1000, ${ids.c1}) RETURNING id`)).id;
    ids.mig = (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, net_amount, remark)
        VALUES (${A}, ${br}, ${await dt('RE')}, 'RE', 'AR', 'MIG-ADJ-AR', '2026-01-31', ${await per('2026-01-31')}, 1899.23, '[ย้ายข้อมูล] ปรับยอดตัดชำระ/มัดจำคงเหลือให้ตรงกับ Express (ชำระนอกใบเสร็จ/ใบสำคัญจ่าย)') RETURNING id`)).id;
    await sql`INSERT INTO doc_settlement (company_id, payment_header_id, invoice_header_id, amount, express_rectype) VALUES (${A}, ${ids.mig}, ${ids.ob1}, 1399.23, '3'), (${A}, ${ids.mig}, ${ids.iv}, 500, '3')`.execute(database.db);
    await sql`INSERT INTO doc_link (company_id, from_header_id, to_header_id, link_type, amount) VALUES (${A}, ${ids.ai}, ${ids.mig}, 'DEPOSIT', 300)`.execute(database.db);
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${A} AND code = '2564'`.execute(database.db);
    await sql`UPDATE gl_period p SET is_locked = true FROM gl_fiscal_year y WHERE y.id = p.fiscal_year_id AND y.company_id = ${A} AND y.code = '2564'`.execute(database.db);
    expect([await outstanding(ids.ob1), await outstanding(ids.iv)]).toEqual(['100.77', '1500.00']);
  });

  it('opening bill form lists its settlements (MIG-ADJ marked as migration) with the outstanding', async () => {
    const r = await call('GET', `/api/v1/ar-opening/${ids.ob1}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((r.body.settlements as Settled[]).map((s) => [s.doc_no, s.doc_class, s.amount, s.doc_status, s.migration])).toEqual([['MIG-ADJ-AR', 'RE', '1399.23', 'N', true]]);
    expect(r.body.outstanding).toBe('100.77');
    expect(r.body.editable).toBe(false);
  });

  it('while MIG-ADJ-AR is live: the opening bill cannot be cancelled or deleted — the message names MIG-ADJ-AR and says to cancel it first', async () => {
    const c = await call('POST', `/api/v1/ar-opening/${ids.ob1}/cancel`, { reason: 'บิลไม่มีอยู่จริง' });
    expect(c.status).toBe(400);
    expect(c.body.error.message).toMatch(/MIG-ADJ-AR/);
    expect(c.body.error.message).toMatch(/รับ\/จ่ายชำระแล้ว/);
    expect(c.body.error.message).toMatch(/ยกเลิก MIG-ADJ-AR ก่อน/);
    const del = await call('POST', `/api/v1/docs/doc/${ids.ob1}/delete`, { reason: 'บิลไม่มีอยู่จริง' });
    expect(del.status).toBe(400);
    expect(del.body.error.message).toMatch(/MIG-ADJ-AR/);
    expect(await outstanding(ids.ob1)).toBe('100.77');
    // แก้ไขใบปรับปรุงไม่ได้ (ยกเลิก/ลบทั้งใบเท่านั้น)
    const put = await call('PUT', `/api/v1/ar-receipts/${ids.mig}`, { doc_type_id: (await q1(sql<{ doc_type_id: string }>`SELECT doc_type_id FROM doc_header WHERE id = ${ids.mig!}`)).doc_type_id,
      doc_date: '2026-06-15', party_id: ids.c1, settlements: [{ invoice_header_id: ids.ob1, amount: '1' }] });
    expect(put.status).toBe(400);
    expect(put.body.error.message).toMatch(/แก้ไขไม่ได้/);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_settlement WHERE payment_header_id = ${ids.mig!} AND deleted_at IS NULL`)).n).toBe(2);
  });

  it('company B gets 404 on the MIG-ADJ receipt and the opening bill (read, cancel, delete)', async () => {
    await select('B');
    expect((await call('GET', `/api/v1/ar-receipts/${ids.mig}`)).status).toBe(404);
    expect((await call('POST', `/api/v1/ar-receipts/${ids.mig}/cancel`, { reason: 'x' })).status).toBe(404);
    expect((await call('POST', `/api/v1/docs/doc/${ids.mig}/delete`, { reason: 'x' })).status).toBe(404);
    expect((await call('GET', `/api/v1/ar-opening/${ids.ob1}`)).status).toBe(404);
    expect((await call('POST', `/api/v1/ar-opening/${ids.ob1}/cancel`, { reason: 'x' })).status).toBe(404);
    expect((await call('POST', `/api/v1/docs/doc/${ids.ob1}/delete`, { reason: 'x' })).status).toBe(404);
    expect((await q1(sql<{ s: string }>`SELECT doc_status AS s FROM doc_header WHERE id = ${ids.mig!}`)).s).toBe('N');
    await select('A');
  });

  it('cancel MIG-ADJ-AR (no party): 200, settlements and the deposit adjustment stop counting, activity log CANCEL', async () => {
    const c = await call('POST', `/api/v1/ar-receipts/${ids.mig}/cancel`, { reason: 'ข้อมูล Express ผิด' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect([await outstanding(ids.ob1), await outstanding(ids.iv)]).toEqual(['1500.00', '2000.00']);
    expect((await q1(sql<{ v: string }>`SELECT outstanding::text AS v FROM v_deposit_outstanding WHERE header_id = ${ids.ai!}`)).v).toBe('1000.00');
    expect(await logOf('MIG-ADJ-AR')).toEqual(['CANCEL']);
    const g = await call('GET', `/api/v1/ar-receipts/${ids.mig}`);
    expect([g.body.doc_status, g.body.migration, g.body.editable]).toEqual(['C', true, false]);
    // แท็บรายการรับชำระของบิลยกมา: ใบที่ยกเลิกยังแสดง (สถานะ C) ยอดค้างกลับเต็ม
    const o = await call('GET', `/api/v1/ar-opening/${ids.ob1}`);
    expect([(o.body.settlements as Settled[]).map((s) => [s.doc_no, s.doc_status]), o.body.outstanding]).toEqual([[['MIG-ADJ-AR', 'C']], '1500.00']);
  });

  it('delete MIG-ADJ-AR: 200, hidden everywhere, its settlement/deposit rows gone, activity log DELETE', async () => {
    const del = await call('POST', `/api/v1/docs/doc/${ids.mig}/delete`, { reason: 'ข้อมูล Express ผิด' });
    expect(del.status, JSON.stringify(del.body)).toBe(200);
    expect(del.body.doc_no).toBe('MIG-ADJ-AR');
    expect(await logOf('MIG-ADJ-AR')).toEqual(['CANCEL', 'DELETE']);
    expect((await call('GET', `/api/v1/ar-receipts/${ids.mig}`)).status).toBe(404);
    expect((await call('GET', '/api/v1/ar-receipts?q=MIG-ADJ')).body.rows).toEqual([]);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_settlement WHERE payment_header_id = ${ids.mig!} AND deleted_at IS NULL`)).n).toBe(0);
    expect((await q1(sql<{ n: number }>`SELECT count(*)::int AS n FROM doc_link WHERE to_header_id = ${ids.mig!} AND deleted_at IS NULL`)).n).toBe(0);
    expect((await call('GET', `/api/v1/ar-opening/${ids.ob1}`)).body.settlements).toEqual([]);
    expect([await outstanding(ids.ob1), await outstanding(ids.iv)]).toEqual(['1500.00', '2000.00']);
  });

  it('now the opening bills cancel + delete (one step on screen): 200, activity log, document number free again', async () => {
    for (const [id, no] of [[ids.ob1!, 'IV202111001'], [ids.ob2!, 'IV202112001']] as const) {
      const c = await call('POST', `/api/v1/ar-opening/${id}/cancel`, { reason: 'บิลไม่มีอยู่จริง (ข้อมูล Express ผิด)' });
      expect(c.status, JSON.stringify(c.body)).toBe(200);
      const del = await call('POST', `/api/v1/docs/doc/${id}/delete`, { reason: 'บิลไม่มีอยู่จริง (ข้อมูล Express ผิด)' });
      expect(del.status, JSON.stringify(del.body)).toBe(200);
      expect(await logOf(no)).toEqual(['CANCEL', 'DELETE']);
      expect((await call('GET', `/api/v1/ar-opening/${id}`)).status).toBe(404);
    }
    // บิลที่มาจากระบบอื่น (source_system) — ผู้ใช้ระดับอนุมัติ 9 ยกเลิก/ลบได้ บันทึก SOURCE_OVERRIDE
    expect((await sql<{ action: string }>`SELECT action FROM sys_activity_log WHERE doc_no = 'IV202112001' AND action = 'SOURCE_OVERRIDE'`.execute(database.db)).rows.length).toBe(2);
    const list = await call('GET', '/api/v1/ar-opening');
    expect([list.body.rows, list.body.total]).toEqual([[], '0.00']);
    // เลขที่ว่างให้ใช้ใหม่ได้
    const again = await call('POST', '/api/v1/ar-opening', { party_id: ids.c1, doc_no: 'IV202111001', doc_date: '2021-11-30', price_type: '0', amount: '10', vat_rate: '0' });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
  });
});
