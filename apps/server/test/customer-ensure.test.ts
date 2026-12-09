/**
 * docs/23 ข้อ 9 (Coworking: บิลรวมจ่ายหรือแยกจ่าย) — API ของ Buddy สำหรับ C1 / C3
 * - POST /api/v1/customers/ensure: ลูกค้ารหัสกลาง M<เบอร์> / T<เลขผู้เสียภาษี><สาขา> หาหรือสร้าง กันสร้างซ้ำพร้อมกัน ชื่อคล้าย (เบอร์ 4 ตัวท้าย)
 *   แยกบริษัท/ลูกค้า (CLAUDE.md 7, 7.1) · log
 * - GET /api/v1/ar-receipts/open-items: คืนระบบต้นทาง อ้างอิง หมายเหตุ เกณฑ์ภาษี สาขา · บิลของโปรแกรมอื่นให้กุญแจขอบเขต A เท่านั้น
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';
import { phoneKey, taxIdCheckDigit } from '@buddy/core';

const tid = (n: number) => { const b = `0105562${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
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
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('Coworking APIs (docs/23 C1/C3)', () => {
  const ids: Record<string, string> = {};
  const keys: Record<string, string> = {};
  const ensure = (body: unknown) => call('POST', '/api/v1/customers/ensure', body);

  it('sets up a company, keys and a service', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co1 = (await call('POST', '/api/v1/companies', { code: 'CW1', name_th: 'บริษัท โคเวิร์กกิ้ง ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    ids.co2 = (await call('POST', '/api/v1/companies', { code: 'CW2', name_th: 'บริษัท อื่น จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).toBe(200);
    const me = (await call('GET', '/api/v1/auth/me')).body.user.id as string;
    const mk = async (name: string, extra: Record<string, unknown>) => {
      const r = await call('POST', '/api/v1/api-keys', { name, user_id: me, ...extra });
      expect([name, r.status, r.body?.error?.message]).toEqual([name, 200, undefined]);
      return r.body.key as string;
    };
    keys.S = await mk('ขอบเขต S ไม่ผูกระบบ', {});
    keys.A = await mk('เคาน์เตอร์ ขอบเขต A', { source_system: 'wts-pos', doc_scope: 'A' });
    keys.spa = await mk('สปา ขอบเขต S', { source_system: 'wts-spa' });
    keys.ro = await mk('อ่านอย่างเดียว', { read_only: true });
    const rev = ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>).find((x) => x.account_no === '4100-11')!.id;
    expect((await call('PUT', '/api/v1/data-tables/20', { rows: [{ code: 'HR', short_th: null, short_en: null, name_th: 'ชั่วโมง', name_en: null, rate: '1', status: 'A' }] })).status).toBe(200);
    const unit = (await call('GET', '/api/v1/lookups?types=UNIT')).body.UNIT[0].id as string;
    const s = await call('POST', '/api/v1/services', { code: '90-COWK-ROOM01', name_th: 'ค่าบริการพื้นที่', base_unit_id: unit, vat_code: '1', accounts: { revenue: rev } });
    expect([s.status, s.body?.error?.message]).toEqual([200, undefined]);
    ids.service = s.body.id;
    ids.ivType = (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id;
  });

  it('phone_key: the SQL trigger normalises exactly like core phoneKey()', async () => {
    const cases = ['081-234-5678', '+66 81 234 5678', '66812345678', '(081) 234 5678', '02-123-4567', '02-123-4567 ต่อ 12', '02-123-4567 ext. 5', '02-123-4567 X9',
      '081-234-5678, 02-111-2222', '081-234-5678 / 089-999-0000', '081-234-5678; 02', '1234', '', '0812345678901', 'โทร 0812345678'];
    for (const c of cases) {
      const r = (await sql<{ k: string | null }>`SELECT md_phone_key(${c}) AS k`.execute(database.db)).rows[0]!.k;
      expect([c, r]).toEqual([c, phoneKey(c)]);
    }
    // ทุกทางที่เขียนลูกค้า (เช่น หน้าจอ) ได้ phone_key จากทริกเกอร์ · แก้เบอร์แล้วตามไปด้วย
    const c = await call('POST', '/api/v1/customers', { code: 'C0812345678', name: 'สมชาย ใจดี', phone: '081-234-5678 ต่อ 9', tax_id: tid(1) });
    expect([c.status, c.body?.error?.message]).toEqual([200, undefined]);
    ids.legacy = c.body.id;
    const pk = async (id: string) => (await sql<{ k: string | null }>`SELECT phone_key AS k FROM md_customer WHERE id = ${id}`.execute(database.db)).rows[0]!.k;
    expect(await pk(ids.legacy!)).toBe('0812345678');
    expect((await call('PUT', `/api/v1/customers/${ids.legacy}`, { code: 'C0812345678', name: 'สมชาย ใจดี', phone: '+66 89 000 1111', tax_id: tid(1) })).status).toBe(200);
    expect(await pk(ids.legacy!)).toBe('0890001111');
    expect((await call('PUT', `/api/v1/customers/${ids.legacy}`, { code: 'C0812345678', name: 'สมชาย ใจดี', phone: '081 234 5678', tax_id: tid(1) })).status).toBe(200);
    expect(await pk(ids.legacy!)).toBe('0812345678');
  });

  it('ensure by mobile: creates M<phone> once, then returns it; shows same phone and similar names with 4 digits only', async () => {
    const r1 = await ensure({ phone: '+66 81 234 5678', name: 'คุณสมชาย', company_id: ids.co2 });   // company_id ในคำขอไม่มีผล
    expect([r1.status, r1.body?.error?.message]).toEqual([201, undefined]);
    expect(r1.body).toMatchObject({ code: 'M0812345678', name: 'คุณสมชาย', status: 'A', created: true, matched_by: null });
    ids.m1 = r1.body.id;
    expect(r1.body.same_phone).toEqual([{ id: ids.legacy, code: 'C0812345678', name: 'สมชาย ใจดี' }]);
    expect(r1.body.similar_names).toEqual([{ id: ids.legacy, name: 'สมชาย ใจดี', phone_last4: '5678' }]);
    const row = (await sql<{ company_id: string; phone: string; phone_key: string; tax_id: string | null }>`SELECT company_id, phone, phone_key, tax_id FROM md_customer WHERE id = ${ids.m1}`.execute(database.db)).rows[0]!;
    expect(row).toEqual({ company_id: ids.co1, phone: '0812345678', phone_key: '0812345678', tax_id: null });

    const r2 = await ensure({ phone: '081-234-5678', name: 'Somchai' });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ id: ids.m1, code: 'M0812345678', name: 'คุณสมชาย', created: false, matched_by: 'code' });   // ไม่แก้ชื่อเดิม

    // ชื่อซ้ำ/คล้าย เบอร์ต่าง = เตือน (เบอร์ 4 ตัวท้ายเท่านั้น) ไม่รวมตัวเอง
    const r3 = await ensure({ phone: '086-111-2222', name: 'สมชาย' });
    expect(r3.status).toBe(201);
    expect(r3.body.code).toBe('M0861112222');
    expect(r3.body.same_phone).toEqual([]);
    expect(r3.body.similar_names.map((x: { name: string; phone_last4: string }) => `${x.name}:${x.phone_last4}`).sort()).toEqual(['คุณสมชาย:5678', 'สมชาย ใจดี:5678']);
    expect(JSON.stringify(r3.body.similar_names)).not.toMatch(/081|0812345678|M08/);
    expect(Object.keys(r3.body.similar_names[0]).sort()).toEqual(['id', 'name', 'phone_last4']);
    // ไม่สนช่องว่าง: "สมชายใจดี" ตรงกับ "สมชาย ใจดี" · ชื่อสั้นที่อยู่ในชื่อนี้ ("สมชาย") ก็นับว่าคล้าย
    const r4 = await ensure({ phone: '086-222-3333', name: 'สมชายใจดี' });
    expect(r4.body.similar_names.map((x: { name: string; phone_last4: string }) => `${x.name}:${x.phone_last4}`).sort()).toEqual(['สมชาย ใจดี:5678', 'สมชาย:2222']);

    // บันทึก log ครั้งเดียวต่อการสร้าง
    const logs = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_activity_log WHERE company_id = ${ids.co1} AND table_name = 'md_customer' AND action = 'ADD' AND doc_no = 'M0812345678'`.execute(database.db)).rows[0]!.n;
    expect(logs).toBe(1);
  });

  it('ensure is race-safe: many calls at once for one phone make exactly one customer', async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => keyCall(keys.A!, 'POST', '/api/v1/customers/ensure', { phone: i % 2 ? '089 999 0000' : '+66899990000', name: `ลูกค้า ${i}` })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
    expect(new Set(rs.map((r) => r.body.id)).size).toBe(1);
    expect(rs.filter((r) => r.body.created)).toHaveLength(1);
    const n = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM md_customer WHERE company_id = ${ids.co1} AND code = 'M0899990000' AND deleted_at IS NULL`.execute(database.db)).rows[0]!.n;
    expect(n).toBe(1);
  });

  it('ensure by tax id + branch: T<tax13><branch5>, existing same tax+branch is reused, bad input says how to fix', async () => {
    const t = await ensure({ tax_id: tid(2), tax_branch_no: '1', name: 'บริษัท ลูกค้าเช่า จำกัด', phone: '081 000 0002' });
    expect([t.status, t.body?.error?.message]).toEqual([201, undefined]);
    expect(t.body.code).toBe(`T${tid(2)}00001`);
    const row = (await sql<{ tax_id: string; tax_branch_no: string; phone_key: string }>`SELECT tax_id, tax_branch_no, phone_key FROM md_customer WHERE id = ${t.body.id}`.execute(database.db)).rows[0]!;
    expect(row).toEqual({ tax_id: tid(2), tax_branch_no: '00001', phone_key: '0810000002' });
    expect((await ensure({ tax_id: tid(2).replace(/^(\d)(\d{4})/, '$1-$2-'), tax_branch_no: '00001', name: 'ชื่ออื่น' })).body).toMatchObject({ id: t.body.id, created: false, matched_by: 'code' });
    // สาขาต่าง = คนละราย
    expect((await ensure({ tax_id: tid(2), name: 'บริษัท ลูกค้าเช่า จำกัด (สนญ.)' })).body.code).toBe(`T${tid(2)}00000`);
    // มีลูกค้าเลข+สาขานี้อยู่แล้ว (รหัสเดิม) → ใช้รายนั้น ไม่สร้าง T… ซ้ำ
    const old = (await call('POST', '/api/v1/customers', { code: 'CORP-3', name: 'บริษัท เก่า จำกัด', tax_id: tid(3) })).body.id;
    expect((await ensure({ tax_id: tid(3), name: 'บริษัท เก่า' })).body).toMatchObject({ id: old, code: 'CORP-3', created: false, matched_by: 'tax_id' });

    const bad = async (b: unknown, re: RegExp) => { const r = await ensure(b); expect([r.status, r.body?.error?.message]).toEqual([400, expect.stringMatching(re)]); };
    await bad({ name: 'ไม่มีตัวตน' }, /ส่งเบอร์มือถือ.*หรือเลขผู้เสียภาษี 13 หลัก/);
    await bad({ phone: '02-123-4567', name: 'เบอร์บ้าน' }, /ไม่ใช่เบอร์มือถือ.*06 08 หรือ 09/);
    await bad({ phone: '12345', name: 'สั้น' }, /เบอร์มือถือไทย 10 หลัก เช่น 081-234-5678/);
    await bad({ phone: '0812345678' }, /ป้อนชื่อลูกค้า/);
    await bad({ tax_id: '0105562000011', name: 'เลขผิด' }, /หลักตรวจสอบไม่ตรง.*ตรวจเลขผู้เสียภาษี/);
    await bad({ tax_id: tid(4), tax_branch_no: 'AB', name: 'สาขาผิด' }, /สาขาเป็นตัวเลขไม่เกิน 5 หลัก/);
  });

  it('ensure through API keys: needs a key that can add, X-Source-* is refused (not a document)', async () => {
    expect((await keyCall(keys.ro!, 'POST', '/api/v1/customers/ensure', { phone: '0811111111', name: 'อ่านอย่างเดียว' })).status).toBe(403);
    const src = await keyCall(keys.spa!, 'POST', '/api/v1/customers/ensure', { phone: '0811111111', name: 'ส่งหัวเอกสาร' }, { 'x-source-system': 'wts-spa', 'x-source-ref': 'spa:1' });
    expect([src.status, src.body.error.code]).toEqual([400, 'BAD_SOURCE']);
    expect((await sql<{ n: number }>`SELECT count(*)::int AS n FROM md_customer WHERE code = 'M0811111111'`.execute(database.db)).rows[0]!.n).toBe(0);   // ทั้งคำขอย้อนกลับ
    expect((await keyCall(keys.spa!, 'POST', '/api/v1/customers/ensure', { phone: '0811111111', name: 'จากสปา' })).status).toBe(201);
  });

  it('open-items returns source/ref/remark/VAT basis/branch; other programs’ bills only for doc_scope A keys', async () => {
    const iv = (extra: Record<string, unknown>) => ({ doc_type_id: ids.ivType, doc_date: '2026-12-09', party_id: ids.m1, price_type: '1', vat_rate: 7, lines: [{ item_id: ids.service, qty: 1, unit_price: 107 }], ...extra });
    const own = await call('POST', '/api/v1/sales-invoices', iv({ your_ref: 'ห้องประชุม A', remark: 'คีย์ใน Buddy' }));
    expect([own.status, own.body?.error?.message]).toEqual([200, undefined]);
    const send = (sys: string, ref: string, extra: Record<string, unknown>) => keyCall(keys.A!, 'POST', '/api/v1/sales-invoices', iv(extra), { 'x-source-system': sys, 'x-source-ref': ref });
    const spa = await send('wts-spa', 'spa:BILL-1', { your_ref: 'SPA-0001', remark: 'ซาวน่า 2 ชม.' });
    const liv = await send('wts-living', 'lv:2026-12:R101', { your_ref: 'R101', remark: 'ค่าเช่า ธ.ค.' });
    expect([spa.status, liv.status]).toEqual([201, 201]);

    const url = `/api/v1/ar-receipts/open-items?party_id=${ids.m1}`;
    type Row = { doc_no: string; source_system: string | null; source_ref: string | null; your_ref: string | null; remark: string | null; vat_basis: string | null; branch_code: string | null; outstanding: string };
    const docs = (rows: Row[]) => rows.map((r) => r.source_system ?? 'buddy').sort();
    // หน้าจอ Buddy: ทุกใบเหมือนเดิม + ช่องใหม่
    const screen = (await call('GET', url)).body.rows as Row[];
    expect(docs(screen)).toEqual(['buddy', 'wts-living', 'wts-spa']);
    const s = screen.find((r) => r.source_system === 'wts-spa')!;
    expect(s).toMatchObject({ source_ref: 'spa:BILL-1', your_ref: 'SPA-0001', remark: 'ซาวน่า 2 ชม.', branch_code: '00000', outstanding: '107.00' });
    expect('vat_basis' in s).toBe(true);
    expect(screen.find((r) => !r.source_system)).toMatchObject({ source_ref: null, your_ref: 'ห้องประชุม A', remark: 'คีย์ใน Buddy' });
    // กุญแจขอบเขต A (เคาน์เตอร์รวมจ่าย): ทุกโปรแกรม
    expect(docs((await keyCall(keys.A!, 'GET', url)).body.rows)).toEqual(['buddy', 'wts-living', 'wts-spa']);
    // กุญแจขอบเขต S: เฉพาะที่คีย์ใน Buddy + ของระบบตัวเอง
    expect(docs((await keyCall(keys.S!, 'GET', url)).body.rows)).toEqual(['buddy']);
    expect(docs((await keyCall(keys.S!, 'GET', url, undefined, { 'x-source-system': 'wts-spa' })).body.rows)).toEqual(['buddy', 'wts-spa']);
    expect(docs((await keyCall(keys.spa!, 'GET', url)).body.rows)).toEqual(['buddy', 'wts-spa']);
    const mis = await keyCall(keys.spa!, 'GET', url, undefined, { 'x-source-system': 'wts-living' });
    expect([mis.status, mis.body.error.code]).toEqual([403, 'SOURCE_MISMATCH']);
    expect((await keyCall(keys.S!, 'GET', url, undefined, { 'x-source-system': 'WTS POS' })).body.error.code).toBe('BAD_SOURCE');
  });

  it('keeps companies separate: another company makes its own M<phone>, sees nothing of the first', async () => {
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co2 })).status).toBe(200);
    const r = await ensure({ phone: '081-234-5678', name: 'คุณสมชาย' });
    expect([r.status, r.body.code, r.body.created]).toEqual([201, 'M0812345678', true]);
    expect(r.body.id).not.toBe(ids.m1);
    expect(r.body.same_phone).toEqual([]);
    expect(r.body.similar_names).toEqual([]);
    expect((await call('GET', `/api/v1/customers/${ids.m1}`)).status).toBe(404);
    expect((await call('GET', `/api/v1/ar-receipts/open-items?party_id=${ids.m1}`)).status).toBe(404);
    ids.co2m = r.body.id;
    // กุญแจของบริษัทแรกไม่เห็นลูกค้าของบริษัทที่สอง
    expect((await keyCall(keys.A!, 'GET', `/api/v1/customers/${ids.co2m}`)).status).toBe(404);
    expect((await keyCall(keys.A!, 'GET', `/api/v1/ar-receipts/open-items?party_id=${ids.co2m}`)).status).toBe(404);
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).toBe(200);
  });

  it('separates customer tenants: tenant B cannot see or reach tenant A customers', async () => {
    const platform = cookie;
    const tb = await call('POST', '/api/v1/tenants', { is_demo: true, code: 'CWB', name: 'ลูกค้า B', admin_username: 'cwb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' });
    expect([tb.status, tb.body?.error?.message]).toEqual([200, undefined]);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'cwb.admin', password: 'passB1234' })).status).toBe(200);
    expect((await call('GET', '/api/v1/auth/me')).body.companies).toHaveLength(0);
    const cb = (await call('POST', '/api/v1/companies', { code: 'B-CW', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: cb })).status).toBe(200);
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co1 })).status).not.toBe(200);   // บริษัทของลูกค้าอื่นเลือกไม่ได้
    const r = await ensure({ phone: '081-234-5678', name: 'คุณสมชาย', company_id: ids.co1 });
    expect([r.status, r.body.code, r.body.created]).toEqual([201, 'M0812345678', true]);
    expect([ids.m1, ids.co2m]).not.toContain(r.body.id);
    expect(r.body.similar_names).toEqual([]);
    expect(r.body.same_phone).toEqual([]);
    expect((await sql<{ c: string }>`SELECT company_id AS c FROM md_customer WHERE id = ${r.body.id}`.execute(database.db)).rows[0]!.c).toBe(cb);
    expect((await call('GET', `/api/v1/customers/${ids.m1}`)).status).toBe(404);
    expect((await call('GET', `/api/v1/ar-receipts/open-items?party_id=${ids.m1}`)).status).toBe(404);
    // กุญแจของลูกค้า A ไม่เห็นลูกค้าของลูกค้า B
    expect((await keyCall(keys.A!, 'GET', `/api/v1/customers/${r.body.id}`)).status).toBe(404);
    expect((await keyCall(keys.A!, 'GET', `/api/v1/ar-receipts/open-items?party_id=${r.body.id}`)).status).toBe(404);
    // ฝั่ง A ยังมีของตัวเองครบ ไม่เห็นของ B ในชื่อคล้าย
    const a = await keyCall(keys.A!, 'POST', '/api/v1/customers/ensure', { phone: '0812345678', name: 'คุณสมชาย' });
    expect([a.status, a.body.id]).toEqual([200, ids.m1]);
    expect(a.body.similar_names.map((x: { id: string }) => x.id)).not.toContain(r.body.id);
    cookie = platform;
  });
});
