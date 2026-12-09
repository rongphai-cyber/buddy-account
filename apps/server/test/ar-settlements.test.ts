/**
 * docs/23 ข้อ 9 C4 — GET /api/v1/ar-settlements: แจ้งโปรแกรมต้นทางว่าใบแจ้งหนี้ของตัวเองถูกตัดชำระ (ด้วยใบเสร็จที่ตัวเองไม่ได้ส่ง)
 * กุญแจเห็นเฉพาะใบของระบบตัวเอง · ใบเสร็จยกเลิก = ใบกลับมาค้าง · แบ่งหน้า · แยกบริษัท/ลูกค้า (CLAUDE.md 7, 7.1)
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';

async function call(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
async function keyCall(key: string, method: 'GET' | 'POST', url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method, url, payload: body as object, headers: { authorization: `Bearer ${key}`, ...headers } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_CHANGES_HOLDBACK_MS = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

type Item = { id: string; doc_no: string; source_ref: string; amount: string; outstanding: string; cancelled: boolean; settled_at: string | null;
  settlements: { doc_no: string; doc_date: string; source_system: string | null; source_ref: string | null; amount: string; status: string }[] };

describe('AR settlement feed for source programs (docs/23 C4)', () => {
  const ids: Record<string, string> = {};
  const keys: Record<string, string> = {};
  const cur: Record<string, string> = {};
  const feed = (key: string, q = '', h: Record<string, string> = {}) => keyCall(key, 'GET', `/api/v1/ar-settlements${q}`, undefined, h);
  const refs = (items: Item[]) => items.map((i) => i.source_ref).sort();

  /** ตั้งบริษัท + บริการ + ลูกค้า (ผู้ใช้ที่เข้าระบบอยู่) → คืนค่าที่ใช้ส่งใบแจ้งหนี้ */
  async function company(code: string) {
    const co = (await call('POST', '/api/v1/companies', { code, name_th: `บริษัท ${code} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' })).body.id as string;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co })).status).toBe(200);
    const rev = ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>).find((x) => x.account_no === '4100-11')!.id;
    expect((await call('PUT', '/api/v1/data-tables/20', { rows: [{ code: 'HR', short_th: null, short_en: null, name_th: 'ชั่วโมง', name_en: null, rate: '1', status: 'A' }] })).status).toBe(200);
    const unit = (await call('GET', '/api/v1/lookups?types=UNIT')).body.UNIT[0].id as string;
    const svc = await call('POST', '/api/v1/services', { code: '90-COWK-ROOM01', name_th: 'ค่าบริการพื้นที่', base_unit_id: unit, vat_code: '1', accounts: { revenue: rev } });
    expect([svc.status, svc.body?.error?.message]).toEqual([200, undefined]);
    const cus = (await call('POST', '/api/v1/customers/ensure', { phone: '0812345678', name: 'คุณสมชาย' })).body.id as string;
    const me = (await call('GET', '/api/v1/auth/me')).body.user.id as string;
    const key = async (name: string, extra: Record<string, unknown>) => {
      const r = await call('POST', '/api/v1/api-keys', { name, user_id: me, ...extra });
      expect([name, r.status, r.body?.error?.message]).toEqual([name, 200, undefined]);
      return r.body.key as string;
    };
    return { co, svc: svc.body.id as string, cus, ivType: (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id as string,
      reType: (await call('GET', '/api/v1/trade-defaults/RE')).body.types[0].id as string, key };
  }

  it('sets up a company, program keys and bills from three programs', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    const c = await company('ST1');
    Object.assign(ids, { co1: c.co, cus: c.cus, reType: c.reType });
    keys.pos = await c.key('เคาน์เตอร์ POS', { source_system: 'wts-pos', doc_scope: 'A' });
    keys.spa = await c.key('สปา', { source_system: 'wts-spa' });
    keys.liv = await c.key('อพาร์ตเมนต์', { source_system: 'wts-living' });
    keys.none = await c.key('ไม่ผูกระบบ', {});
    const iv = (key: string, sys: string, ref: string, price: number) => keyCall(key, 'POST', '/api/v1/sales-invoices',
      { doc_type_id: c.ivType, doc_date: '2026-12-09', party_id: c.cus, price_type: '1', vat_rate: 7, lines: [{ item_id: c.svc, qty: 1, unit_price: price }] },
      { 'x-source-system': sys, 'x-source-ref': ref });
    for (const [k, sys, ref, price] of [['spa', 'wts-spa', 'spa:BILL-1', 107], ['spa', 'wts-spa', 'spa:BILL-2', 214], ['pos', 'wts-pos', 'pos:DM3:2026-12-09:IV1', 107], ['liv', 'wts-living', 'lv:2026-12:R101', 535]] as const) {
      const r = await iv(keys[k]!, sys, ref, price);
      expect([ref, r.status, r.body?.error?.message]).toEqual([ref, 201, undefined]);
      ids[ref] = r.body.id;
    }
    // ครั้งแรก (ไม่ส่ง since): ยังไม่มีใบที่ถูกตัด → ว่าง + cursor
    const first = await feed(keys.spa!);
    expect([first.status, first.body.items, first.body.full, first.body.more]).toEqual([200, [], true, false]);
    expect(first.body.next_cursor).toMatch(/^\d+$/);
    cur.c0 = first.body.next_cursor;
  });

  it('who may call: a program key only; X-Source-System picks the program for an unbound key', async () => {
    const screen = await call('GET', '/api/v1/ar-settlements');
    expect([screen.status, screen.body.error.code]).toEqual([400, 'NO_SOURCE_SYSTEM']);
    const none = await feed(keys.none!);
    expect([none.status, none.body.error.code]).toEqual([400, 'NO_SOURCE_SYSTEM']);
    expect((await feed(keys.none!, '', { 'x-source-system': 'wts-spa' })).status).toBe(200);
    const mis = await feed(keys.spa!, '', { 'x-source-system': 'wts-pos' });
    expect([mis.status, mis.body.error.code]).toEqual([403, 'SOURCE_MISMATCH']);
    expect((await feed(keys.spa!, '', { 'x-source-system': 'WTS SPA' })).body.error.code).toBe('BAD_SOURCE');
    expect((await feed(keys.spa!, '?since=abc')).status).toBe(400);
  });

  it('a combined receipt sent by POS: each program sees only its own bills, paid / partly paid', async () => {
    const re = await keyCall(keys.pos!, 'POST', '/api/v1/ar-receipts', { doc_type_id: ids.reType, doc_date: '2026-12-09', party_id: ids.cus,
      settlements: [{ invoice_header_id: ids['spa:BILL-1'], amount: 107 }, { invoice_header_id: ids['spa:BILL-2'], amount: 100 }, { invoice_header_id: ids['pos:DM3:2026-12-09:IV1'], amount: 107 }] },
      { 'x-source-system': 'wts-pos', 'x-source-ref': 'pos:DM3:2026-12-09:RE1' });
    expect([re.status, re.body?.error?.message]).toEqual([201, undefined]);
    ids.re = re.body.id; ids.reNo = re.body.doc_no;

    const spa = (await feed(keys.spa!, `?since=${cur.c0}`)).body;
    expect([spa.full, spa.more, refs(spa.items)]).toEqual([false, false, ['spa:BILL-1', 'spa:BILL-2']]);
    const b1 = spa.items.find((i: Item) => i.source_ref === 'spa:BILL-1') as Item;
    const b2 = spa.items.find((i: Item) => i.source_ref === 'spa:BILL-2') as Item;
    expect(b1).toMatchObject({ amount: '107.00', outstanding: '0.00', cancelled: false, settled_at: '2026-12-09' });
    expect(b1.settlements).toEqual([{ doc_no: ids.reNo, doc_date: '2026-12-09', source_system: 'wts-pos', source_ref: 'pos:DM3:2026-12-09:RE1', amount: '107.00', status: 'active' }]);
    expect(b2).toMatchObject({ amount: '214.00', outstanding: '114.00', cancelled: false });
    expect(b2.settlements.map((s) => s.amount)).toEqual(['100.00']);
    cur.spa1 = spa.next_cursor;
    expect(BigInt(cur.spa1!) > BigInt(cur.c0!)).toBe(true);
    // POS เห็นใบของตัวเองเท่านั้น (แม้กุญแจขอบเขต A) · Living ไม่มีใบถูกตัด
    expect(refs((await feed(keys.pos!, `?since=${cur.c0}`)).body.items)).toEqual(['pos:DM3:2026-12-09:IV1']);
    expect((await feed(keys.liv!, `?since=${cur.c0}`)).body.items).toEqual([]);
    // ไม่มีอะไรเปลี่ยนต่อ → ว่าง cursor เดิม
    const again = (await feed(keys.spa!, `?since=${cur.spa1}`)).body;
    expect([again.items, again.next_cursor]).toEqual([[], cur.spa1]);
    // ครั้งแรกตอนนี้ = ทุกใบของระบบที่มีการตัดชำระ
    expect(refs((await feed(keys.spa!)).body.items)).toEqual(['spa:BILL-1', 'spa:BILL-2']);
  });

  it('paging: limit splits the log, every bill still arrives, cursor moves forward', async () => {
    const seen = new Set<string>();
    let since = cur.c0!, pages = 0, more = true;
    while (more) {
      const r = (await feed(keys.spa!, `?since=${since}&limit=1`)).body;
      expect(BigInt(r.next_cursor) > BigInt(since) || !r.more).toBe(true);
      for (const i of r.items as Item[]) seen.add(i.source_ref);
      since = r.next_cursor; more = r.more; pages++;
      expect(pages).toBeLessThan(100);
    }
    expect(pages).toBeGreaterThan(2);
    expect([...seen].sort()).toEqual(['spa:BILL-1', 'spa:BILL-2']);
    expect(since).toBe(cur.spa1);
    expect((await feed(keys.spa!, '?limit=0')).status).toBe(400);
  });

  it('cancelling the receipt: the bills are open again and the settlement shows cancelled', async () => {
    const c = await keyCall(keys.pos!, 'POST', `/api/v1/ar-receipts/${ids.re}/cancel`, { reason: 'ลูกค้าขอแยกจ่าย' }, { 'x-source-system': 'wts-pos', 'x-source-ref': 'pos:DM3:2026-12-09:RE1' });
    expect([c.status, c.body?.error?.message]).toEqual([200, undefined]);
    const spa = (await feed(keys.spa!, `?since=${cur.spa1}`)).body;
    expect(refs(spa.items)).toEqual(['spa:BILL-1', 'spa:BILL-2']);
    const b1 = spa.items.find((i: Item) => i.source_ref === 'spa:BILL-1') as Item;
    expect(b1).toMatchObject({ outstanding: '107.00', cancelled: false, settled_at: null });
    expect(b1.settlements.map((s) => [s.doc_no, s.status])).toEqual([[ids.reNo, 'cancelled']]);
    expect(spa.items.find((i: Item) => i.source_ref === 'spa:BILL-2').outstanding).toBe('214.00');
    expect(refs((await feed(keys.pos!, `?since=${cur.spa1}`)).body.items)).toEqual(['pos:DM3:2026-12-09:IV1']);
    // บิลเปิดอีกครั้ง → โปรแกรมต้นทางยกเลิกบิลของตัวเองได้
    const cancelIv = await keyCall(keys.spa!, 'POST', `/api/v1/sales-invoices/${ids['spa:BILL-2']}/cancel`, { reason: 'ยกเลิกบิล' }, { 'x-source-system': 'wts-spa', 'x-source-ref': 'spa:BILL-2' });
    expect([cancelIv.status, cancelIv.body?.error?.message]).toEqual([200, undefined]);
  });

  it('keeps companies separate: another company’s program key sees nothing of the first', async () => {
    const c = await company('ST2');
    const spa2 = await c.key('สปา บริษัทที่สอง', { source_system: 'wts-spa' });
    const full = (await feed(spa2)).body;
    expect(full.items).toEqual([]);
    expect((await feed(spa2, `?since=${cur.c0}`)).body.items).toEqual([]);
    expect((await feed(spa2, '?since=1')).body.items).toEqual([]);
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).toBe(200);
  });

  it('separates customer tenants: a key of tenant B sees nothing of tenant A', async () => {
    const platform = cookie;
    const tb = await call('POST', '/api/v1/tenants', { is_demo: true, code: 'STB', name: 'ลูกค้า B', admin_username: 'stb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' });
    expect([tb.status, tb.body?.error?.message]).toEqual([200, undefined]);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'stb.admin', password: 'passB1234' })).status).toBe(200);
    const c = await company('B-ST');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).not.toBe(200);
    const userB = (await call('GET', '/api/v1/auth/me')).body.user.id as string;
    // เมนูกุญแจ API เป็นของผู้ให้บริการ → ผู้ให้บริการออกกุญแจให้ผู้ใช้ของลูกค้า B (บริษัททดลอง)
    cookie = platform;
    expect((await call('POST', '/api/v1/auth/select', { company_id: c.co })).status).toBe(200);
    const k = await call('POST', '/api/v1/api-keys', { name: 'สปา ลูกค้า B', user_id: userB, source_system: 'wts-spa' });
    expect([k.status, k.body?.error?.message]).toEqual([200, undefined]);
    const spaB = k.body.key as string;
    expect((await feed(spaB)).body.items).toEqual([]);
    expect((await feed(spaB, '?since=1')).body.items).toEqual([]);
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).toBe(200);
    // ฝั่ง A ยังเห็นของตัวเอง
    expect(refs((await feed(keys.spa!)).body.items)).toEqual(['spa:BILL-1', 'spa:BILL-2']);
  });
});
