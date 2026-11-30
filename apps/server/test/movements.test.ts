/**
 * HANDOFF 226: แท็บการเคลื่อนไหวของสินค้า (GET /api/v1/items/:id/movements) และรายการเคลื่อนไหวของลูกค้า/ผู้จำหน่าย (GET /api/v1/{customers,suppliers}/:id/movements)
 *
 * บริษัท A (ปีบัญชี 2568–2569):
 *   ลูกค้า C001: บิลยกมา 1,000 (25/12/2568) · มัดจำรับ 700 · ขายเชื่อ 2,000 · ลดหนี้ 300 · ขายสด 500 · รับชำระ (ตัดขายเชื่อ 1,500 + ลดหนี้ 300)
 *                MIG-ADJ-AR ไม่มีลูกค้าที่หัว (ตัดบิลยกมา 400) · ใบสำคัญ GL ตัดขายเชื่อ 100 · ขายเชื่อที่ยกเลิก 999 · ใบเสร็จที่ยกเลิก (ตัด 50) → ค้าง 1,000
 *   ผู้จำหน่าย S001: ซื้อเชื่อ 800 · ลดหนี้ 100 · จ่ายชำระ 500 → ค้าง 200
 *   สินค้า P001: ยอดยกมา 10 (W1) · ซื้อ 5 (W2) · ขาย 12 (W1) · ขายที่ยกเลิก 3 → คงเหลือ 3 (W1 −2 · W2 5)
 * บริษัท B: 404 ทุกเส้น · รายการของ A ไม่ปนมา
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
type Line = { kind: string; doc_no: string; doc_class: string; doc_date: string; increase: string | null; decrease: string | null; balance: string; amount: string; migration: boolean; is_opening: boolean; outstanding: string | null; deposit_left: string | null };
type Card = { doc_no: string; qty: string; balance_qty: string; warehouse_code: string; type_name: string | null; party_name: string | null };

describe('HANDOFF 226: movement tabs of the item, customer and supplier screens', () => {
  it('setup: documents of one customer, one supplier and one stock item (incl. cancelled ones and a no-party MIG-ADJ)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `MV${c}`, name_th: `บริษัททดสอบการเคลื่อนไหว ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    await select('A');
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2025-01-01' })).status).toBe(200);
    const A = co.A!;
    const br = (await q1(sql<{ id: string }>`SELECT id FROM sys_branch WHERE company_id = ${A} ORDER BY code LIMIT 1`)).id;
    const dt = async (cls: string) => (await q1(sql<{ id: string }>`SELECT id FROM md_doc_type WHERE company_id = ${A} AND doc_class = ${cls} ORDER BY code LIMIT 1`)).id;
    const per = async (dd: string) => (await q1(sql<{ id: string }>`SELECT id FROM gl_period WHERE company_id = ${A} AND ${dd}::date BETWEEN start_date AND end_date AND deleted_at IS NULL`)).id;
    ids.c1 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C001', 'ลูกค้าหนึ่ง') RETURNING id`)).id;
    ids.c2 = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${A}, 'C002', 'ลูกค้าสอง') RETURNING id`)).id;
    ids.s1 = (await q1(sql<{ id: string }>`INSERT INTO md_supplier (company_id, code, name) VALUES (${A}, 'S001', 'ผู้จำหน่ายหนึ่ง') RETURNING id`)).id;
    const doc = async (cls: string, mod: string, no: string, date: string, net: number, party: { customer?: string; supplier?: string }, extra: { opening?: boolean; status?: string } = {}) =>
      (await q1(sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, is_opening, doc_status, price_type, net_amount, amount, amount_after_discount, customer_id, supplier_id, party_name)
          VALUES (${A}, ${br}, ${await dt(cls)}, ${cls}, ${mod}, ${no}, ${date}, ${extra.opening ? null : await per(date)}, ${!!extra.opening}, ${extra.status ?? 'N'}, '0', ${net}, ${net}, ${net},
                  ${party.customer ?? null}, ${party.supplier ?? null}, ${party.customer ? 'ลูกค้าหนึ่ง' : party.supplier ? 'ผู้จำหน่ายหนึ่ง' : null}) RETURNING id`)).id;
    const settle = (pay: string, inv: string, amt: number) => sql`INSERT INTO doc_settlement (company_id, payment_header_id, invoice_header_id, amount) VALUES (${A}, ${pay}, ${inv}, ${amt})`.execute(database.db);
    const c = { customer: ids.c1 };
    ids.ob = await doc('IV', 'AR', 'OB-IV-001', '2025-12-25', 1000, c, { opening: true });
    ids.ai = await doc('AI', 'AR', 'AI6901001', '2026-01-05', 700, c);
    ids.iv = await doc('IV', 'AR', 'IV6902001', '2026-02-01', 2000, c);
    ids.cn = await doc('CN', 'AR', 'CN6902001', '2026-02-10', 300, c);
    ids.hs = await doc('HS', 'AR', 'HS6902001', '2026-02-15', 500, c);
    ids.re = await doc('RE', 'AR', 'RE6903001', '2026-03-01', 1200, c);
    await settle(ids.re, ids.iv, 1500); await settle(ids.re, ids.cn, 300);
    ids.mig = await doc('RE', 'AR', 'MIG-ADJ-AR', '2026-03-05', 400, {});
    await settle(ids.mig, ids.ob, 400);
    const book = (await q1(sql<{ id: string }>`SELECT id FROM gl_journal_book WHERE company_id = ${A} ORDER BY code LIMIT 1`)).id;
    ids.jv = (await q1(sql<{ id: string }>`INSERT INTO gl_journal (company_id, branch_id, journal_book_id, voucher_no, voucher_date, period_id) VALUES (${A}, ${br}, ${book}, 'JV6904001', '2026-04-01', ${await per('2026-04-01')}) RETURNING id`)).id;
    await sql`INSERT INTO doc_settlement (company_id, payment_journal_id, invoice_header_id, amount) VALUES (${A}, ${ids.jv}, ${ids.iv}, 100)`.execute(database.db);
    ids.ivx = await doc('IV', 'AR', 'IV6904002', '2026-04-10', 999, c, { status: 'C' });
    ids.rex = await doc('RE', 'AR', 'RE6904003', '2026-04-12', 50, c, { status: 'C' });
    await settle(ids.rex, ids.iv, 50);
    // ลูกค้าอื่นในบริษัทเดียวกัน — ไม่ปนมา
    await doc('IV', 'AR', 'IV6902099', '2026-02-02', 5555, { customer: ids.c2 });
    const s = { supplier: ids.s1 };
    ids.rr = await doc('RR', 'AP', 'RR6902001', '2026-02-01', 800, s);
    ids.dn = await doc('DN', 'AP', 'DN6902001', '2026-02-20', 100, s);
    ids.ps = await doc('PS', 'AP', 'PS6903001', '2026-03-10', 500, s);
    await settle(ids.ps, ids.rr, 500);
    // สินค้า: ยกมา 10 @50 (W1) · ซื้อ 5 @60 (W2) · ขาย 12 (W1) · ขายที่ยกเลิก 3
    ids.w1 = (await q1(sql<{ id: string }>`INSERT INTO md_warehouse (company_id, code, name_th) VALUES (${A}, 'W1', 'คลังหนึ่ง') RETURNING id`)).id;
    ids.w2 = (await q1(sql<{ id: string }>`INSERT INTO md_warehouse (company_id, code, name_th) VALUES (${A}, 'W2', 'คลังสอง') RETURNING id`)).id;
    ids.item = (await q1(sql<{ id: string }>`INSERT INTO md_item (company_id, code, name_th) VALUES (${A}, 'P001', 'สินค้าทดสอบ') RETURNING id`)).id;
    ids.svc = (await q1(sql<{ id: string }>`INSERT INTO md_item (company_id, code, name_th, item_type) VALUES (${A}, 'SV01', 'บริการ', '3') RETURNING id`)).id;
    const line = (h: string, wh: string, qty: number, eff: number, cost: number) => sql`INSERT INTO doc_line (company_id, header_id, line_no, item_id, warehouse_id, qty, base_qty, stock_effect, movement_code, cost_amount)
        VALUES (${A}, ${h}, 1, ${ids.item!}, ${wh}, ${qty}, ${qty}, ${eff}, ${eff > 0 ? '1' : '6'}, ${cost})`.execute(database.db);
    ids.os = await doc('JU', 'IC', 'JU6812001', '2025-12-31', 0, {});
    await line(ids.os, ids.w1, 10, 1, 500);
    await line(ids.rr, ids.w2, 5, 1, 300);
    await line(ids.iv, ids.w1, 12, -1, 600);
    await line(ids.ivx, ids.w1, 3, -1, 150);
    // ยอดที่ย้ายมาจาก Express (ไม่เปลี่ยนตามเอกสาร) — หน้าสินค้าต้องไม่ใช้ยอดนี้แล้ว
    await sql`INSERT INTO inv_stock_balance (company_id, item_id, warehouse_id, qty_on_hand, value_on_hand, shelf) VALUES (${A}, ${ids.item!}, ${ids.w1!}, -5, -250, 'A1')`.execute(database.db);
  });

  it('customer: every live document in date order, opening-balance row, running outstanding = v_ar_outstanding = the outstanding-bills tab', async () => {
    const r = await call('GET', `/api/v1/customers/${ids.c1}/movements?from=2026-01-01&to=2026-12-31`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const lines = r.body.lines as Line[];
    expect(r.body.opening).toBe('1000.00');   // บิลยกมาก่อนช่วง
    expect(lines.map((l) => [l.doc_no, l.kind, l.increase, l.decrease, l.balance])).toEqual([
      ['AI6901001', 'info', null, null, '1000.00'],
      ['IV6902001', 'bill', '2000.00', null, '3000.00'],
      ['CN6902001', 'bill', null, '300.00', '2700.00'],
      ['HS6902001', 'info', null, null, '2700.00'],
      ['RE6903001', 'pay', null, '1200.00', '1500.00'],
      ['MIG-ADJ-AR', 'pay', null, '400.00', '1100.00'],
      ['JV6904001', 'pay', null, '100.00', '1000.00'],
    ]);
    expect(lines.find((l) => l.doc_no === 'MIG-ADJ-AR')!.migration).toBe(true);
    expect(lines.find((l) => l.doc_no === 'JV6904001')!.doc_class).toBe('GL');
    expect(lines.find((l) => l.doc_no === 'AI6901001')!.deposit_left).toBe('700.00');
    expect(lines.find((l) => l.doc_no === 'IV6902001')!.outstanding).toBe('400.00');
    expect([r.body.increase, r.body.decrease, r.body.closing, r.body.current, r.body.after_to]).toEqual(['2000.00', '2000.00', '1000.00', '1000.00', 0]);
    // ยกเลิกแล้วไม่แสดง · ลูกค้าอื่นไม่ปน
    expect(lines.some((l) => ['IV6904002', 'RE6904003', 'IV6902099'].includes(l.doc_no))).toBe(false);
    const view = (await q1(sql<{ v: string }>`SELECT coalesce(sum(outstanding), 0)::numeric(18,2)::text AS v FROM v_ar_outstanding WHERE company_id = ${co.A!} AND customer_id = ${ids.c1!}`)).v;
    const tab = (await call('GET', `/api/v1/customers/${ids.c1}`)).body as { balance: string };
    expect([r.body.closing, tab.balance]).toEqual([view, view]);
    // ช่วงทั้งหมด: ยอดยกมา 0 และบิลยกมาอยู่ในรายการ (เปิดหน้ายอดยกมา)
    const all = (await call('GET', `/api/v1/customers/${ids.c1}/movements?from=2000-01-01&to=2099-12-31`)).body;
    expect([all.opening, all.lines[0].doc_no, all.lines[0].is_opening, all.closing]).toEqual(['0.00', 'OB-IV-001', true, view]);
  });

  it('customer: a narrower range carries earlier movements into the opening row and counts documents after the range', async () => {
    const r = (await call('GET', `/api/v1/customers/${ids.c1}/movements?from=2026-03-01&to=2026-03-31`)).body;
    expect(r.opening).toBe('2700.00');
    expect((r.lines as Line[]).map((l) => l.doc_no)).toEqual(['RE6903001', 'MIG-ADJ-AR']);
    expect([r.closing, r.current, r.after_to]).toEqual(['1100.00', '1000.00', 1]);
  });

  it('supplier: purchases, credit note and payment with running payable = v_ap_outstanding', async () => {
    const r = await call('GET', `/api/v1/suppliers/${ids.s1}/movements?from=2026-01-01&to=2026-12-31`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((r.body.lines as Line[]).map((l) => [l.doc_no, l.increase, l.decrease, l.balance])).toEqual([
      ['RR6902001', '800.00', null, '800.00'], ['DN6902001', null, '100.00', '700.00'], ['PS6903001', null, '500.00', '200.00']]);
    const view = (await q1(sql<{ v: string }>`SELECT coalesce(sum(outstanding), 0)::numeric(18,2)::text AS v FROM v_ap_outstanding WHERE company_id = ${co.A!} AND supplier_id = ${ids.s1!}`)).v;
    expect([r.body.opening, r.body.closing, (await call('GET', `/api/v1/suppliers/${ids.s1}`)).body.balance]).toEqual(['0.00', view, view]);
  });

  it('item: stock card with opening row, running balance ending at the on-hand shown on the item screen, warehouse filter, cancelled excluded', async () => {
    const r = await call('GET', `/api/v1/items/${ids.item}/movements?from=2026-01-01&to=2026-12-31`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.opening).toEqual({ qty: '10', value: '500.00' });
    expect((r.body.lines as Card[]).map((l) => [l.doc_no, l.warehouse_code, Number(l.qty), l.balance_qty])).toEqual([['RR6902001', 'W2', 5, '15'], ['IV6902001', 'W1', -12, '3']]);
    expect((r.body.lines as Card[])[1]!.party_name).toBe('ลูกค้าหนึ่ง');
    expect((r.body.lines as Card[])[1]!.type_name).toBeTruthy();
    expect([r.body.closing.qty, r.body.current.qty, r.body.after_to]).toEqual(['3', '3', 0]);
    expect((r.body.warehouses as Array<{ code: string }>).map((w) => w.code)).toEqual(['W1', 'W2']);
    // หน้ารายละเอียดสินค้า/รายการสินค้า: ยอดคงเหลือสดจากเอกสาร ไม่ใช่ยอดที่ย้ายมาจาก Express (−5)
    const it2 = (await call('GET', `/api/v1/items/${ids.item}`)).body as { totals: { qty: string; value: string }; warehouses: Array<{ warehouse_code: string; qty_on_hand: string; shelf: string | null }> };
    expect(it2.totals.qty).toBe(r.body.current.qty);
    expect(it2.totals.value).toBe(r.body.current.value);
    expect(it2.warehouses.map((w) => [w.warehouse_code, String(Number(w.qty_on_hand)), w.shelf])).toEqual([['W1', '-2', 'A1'], ['W2', '5', null]]);
    const list = (await call('GET', '/api/v1/items?q=P001')).body as { rows: Array<{ code: string; qty: string }> };
    expect(Number(list.rows.find((x) => x.code === 'P001')!.qty)).toBe(3);
    // เฉพาะคลัง W1: ยกมา 10 → ขาย 12 → −2
    const w1 = (await call('GET', `/api/v1/items/${ids.item}/movements?from=2026-01-01&to=2026-12-31&warehouse_id=${ids.w1}`)).body;
    expect([w1.opening.qty, (w1.lines as Card[]).map((l) => l.doc_no), w1.closing.qty]).toEqual(['10', ['IV6902001'], '-2']);
    // ช่วงก่อนหน้า: เอกสารหลังวันสิ้นสุดนับไว้
    const early = (await call('GET', `/api/v1/items/${ids.item}/movements?from=2025-01-01&to=2025-12-31`)).body;
    expect([early.closing.qty, early.current.qty, early.after_to]).toEqual(['10', '3', 2]);
    // สินค้าบริการไม่มีแท็บนี้
    expect((await call('GET', `/api/v1/items/${ids.svc}/movements?from=2026-01-01&to=2026-12-31`)).status).toBe(404);
  });

  it('company B: 404 for A\'s item, customer and supplier; A\'s documents never appear', async () => {
    await select('B');
    for (const u of [`/api/v1/items/${ids.item}/movements`, `/api/v1/customers/${ids.c1}/movements`, `/api/v1/suppliers/${ids.s1}/movements`]) {
      expect((await call('GET', `${u}?from=2026-01-01&to=2026-12-31`)).status, u).toBe(404);
    }
    const B = co.B!;
    const cb = (await q1(sql<{ id: string }>`INSERT INTO md_customer (company_id, code, name) VALUES (${B}, 'C001', 'ลูกค้าของบี') RETURNING id`)).id;
    const r = (await call('GET', `/api/v1/customers/${cb}/movements?from=2000-01-01&to=2099-12-31`)).body;
    expect([r.lines, r.closing]).toEqual([[], '0.00']);
    // วันที่ผิดรูปแบบ = 400
    expect((await call('GET', `/api/v1/customers/${cb}/movements?from=2026-1-1&to=2026-12-31`)).status).toBe(400);
    await select('A');
  });
});
