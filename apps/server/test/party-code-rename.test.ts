/**
 * เปลี่ยนรหัสลูกค้า/ผู้จำหน่าย (เจ้าของ 10/12/2569 "แก้ไขรหัสลูกค้า หรือเจ้าหนี้ได้ … ให้แก้เอกสารอื่นๆด้วย แต่ต้องไม่ไปทับกับที่มีอยู่เดิม")
 * - เอกสาร/ยอดค้าง/การเคลื่อนไหว อ้างด้วย id → เปลี่ยนรหัสแล้วทุกที่แสดงรหัสใหม่ โดยไม่ต้องลบเอกสาร
 * - รหัสซ้ำกับรายอื่นที่ใช้อยู่ = ไม่ให้ (บอกชื่อรายที่ใช้รหัสนั้น) · รหัสของรายที่ถูกลบแล้วใช้ซ้ำได้ (unique index ไม่รวมแถวที่ลบ)
 * - รหัสที่โปรแกรมที่เชื่อมค้นด้วยรหัส (M<เบอร์> ฯลฯ) เปลี่ยนไม่ได้ · log EDIT + code_from/code_to · สิทธิ์ แก้ไข · ข้ามลูกค้า (tenant) ไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { openTestDatabase } from './test-db.js';
import { taxIdCheckDigit } from '@buddy/core';

const tid = (n: number) => { const b = `0105563${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, JSON.stringify(r.body)).toBe(200); };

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

describe('เปลี่ยนรหัสลูกค้า/ผู้จำหน่าย', () => {
  const ids: Record<string, string> = {};
  const full = async (kind: 'customers' | 'suppliers', id: string) => (await call('GET', `/api/v1/${kind}/${id}`)).body;
  /** แบบฟอร์มเดียวกับหน้าจอ: อ่านทั้งแถวแล้วส่งกลับ (เปลี่ยนเฉพาะช่องที่ระบุ) */
  const put = async (kind: 'customers' | 'suppliers', id: string, patch: Record<string, unknown>) => {
    const { id: _i, company_id: _c, created_at: _ca, updated_at: _ua, created_by: _cb, updated_by: _ub, deleted_at: _d, row_version: _rv, inactive_date: _in, phone_key: _pk,
      tax_branches: _tb, outstanding_bills: _ob, balance: _b, last_invoice_date: _li, last_bill_date: _lb, ...rest } = await full(kind, id);
    for (const k of Object.keys(rest)) if (rest[k] === null) delete rest[k];
    return call('PUT', `/api/v1/${kind}/${id}`, { ...rest, ...patch });
  };

  it('ตั้งบริษัท ลูกค้า ผู้จำหน่าย และเอกสารที่อ้างถึง', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    ids.co = (await call('POST', '/api/v1/companies', { code: 'RC1', name_th: 'บริษัท เปลี่ยนรหัส ทดสอบ จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    let n = 0;
    const mk = async (kind: 'customers' | 'suppliers', code: string, name: string) => {
      const r = await call('POST', `/api/v1/${kind}`, { code, name, tax_id: tid(++n) });
      expect([code, r.status, r.body?.error?.message]).toEqual([code, 200, undefined]);
      return r.body.id as string;
    };
    ids.c = await mk('customers', 'C-020', 'Living with The Spirit Co.,Ltd.');
    ids.c2 = await mk('customers', 'C-021', 'ลูกค้ารายอื่น');
    ids.gone = await mk('customers', 'C-099', 'ลูกค้าที่ลบแล้ว');
    expect((await call('DELETE', `/api/v1/customers/${ids.gone}`)).status).toBe(200);
    ids.m = await mk('customers', 'M0812345678', 'ลูกค้าหน้าร้าน');
    ids.s = await mk('suppliers', 'S-020', 'ผู้จำหน่ายทดสอบ');
    ids.s2 = await mk('suppliers', 'S-021', 'ผู้จำหน่ายรายอื่น');

    const rev = ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>).find((x) => x.account_no === '4100-11')!.id;
    expect((await call('PUT', '/api/v1/data-tables/20', { rows: [{ code: 'HR', short_th: null, short_en: null, name_th: 'ชั่วโมง', name_en: null, rate: '1', status: 'A' }] })).status).toBe(200);
    const unit = (await call('GET', '/api/v1/lookups?types=UNIT')).body.UNIT[0].id as string;
    const svc = await call('POST', '/api/v1/services', { code: '90-RENM-SVC001', name_th: 'ค่าบริการ', base_unit_id: unit, vat_code: '1', accounts: { revenue: rev } });
    expect([svc.status, svc.body?.error?.message]).toEqual([200, undefined]);
    const ivType = (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id;
    const iv = await call('POST', '/api/v1/sales-invoices', { doc_type_id: ivType, doc_date: '2026-12-09', party_id: ids.c, price_type: '1', vat_rate: 7, lines: [{ item_id: svc.body.id, qty: 1, unit_price: 107 }] });
    expect([iv.status, iv.body?.error?.message]).toEqual([200, undefined]);
    ids.iv = iv.body.id;
    const rrType = (await call('GET', '/api/v1/trade-defaults/RR')).body.types[0].id;
    const rr = await call('POST', '/api/v1/purchase-invoices', { doc_type_id: rrType, doc_date: '2026-12-09', party_id: ids.s, price_type: '2', vat_rate: 7, ref_no: 'INV-9', lines: [{ item_id: svc.body.id, qty: 1, unit_price: 500 }] });
    expect([rr.status, rr.body?.error?.message]).toEqual([200, undefined]);
    ids.rr = rr.body.id;
  });

  it('รหัสซ้ำกับรายอื่นที่ใช้อยู่ = ไม่ให้ บอกชื่อรายนั้นและวิธีแก้ · รหัสเดิมไม่เปลี่ยน', async () => {
    const r = await put('customers', ids.c!, { code: 'C-021' });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/รหัสลูกค้า C-021 ใช้กับลูกค้า ลูกค้ารายอื่น อยู่แล้ว — ใส่รหัสอื่น.*รหัสเดิม C-020 ยังไม่เปลี่ยน/);
    expect((await full('customers', ids.c!)).code).toBe('C-020');
    const s = await put('suppliers', ids.s!, { code: 'S-021' });
    expect([s.status, s.body.error.message]).toEqual([409, expect.stringMatching(/รหัสผู้จำหน่าย S-021 ใช้กับผู้จำหน่าย ผู้จำหน่ายรายอื่น อยู่แล้ว/)]);
    // เพิ่มใหม่ด้วยรหัสที่มีอยู่ก็ข้อความเดียวกัน (ไม่มีส่วน "รหัสเดิม")
    const n = await call('POST', '/api/v1/customers', { code: 'C-021', name: 'ซ้ำ', tax_id: tid(90) });
    expect([n.status, n.body.error.message]).toEqual([409, expect.not.stringMatching(/รหัสเดิม/)]);
  });

  it('รหัสที่โปรแกรมที่เชื่อมค้นด้วยรหัส (M<เบอร์มือถือ>) เปลี่ยนไม่ได้ — แก้ช่องอื่นได้', async () => {
    const r = await put('customers', ids.m!, { code: 'C-500' });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/รหัส M0812345678 เป็นรหัสลูกค้าจากเบอร์มือถือ.*สร้างลูกค้าซ้ำ/);
    expect(r.body.error.message).not.toMatch(/POS|Spa|Living|Express/i);
    expect((await put('customers', ids.m!, { name: 'ลูกค้าหน้าร้าน (แก้ชื่อ)' })).status).toBe(200);
  });

  it('เปลี่ยนรหัสลูกค้า: เอกสาร ยอดค้าง การเคลื่อนไหว แสดงรหัสใหม่ · ไม่สร้างเอกสารใหม่ · log เดิม→ใหม่', async () => {
    const before = (await call('GET', '/api/v1/customers?q=Living')).body.rows[0];
    const r = await put('customers', ids.c!, { code: 'LWS-001' });
    expect([r.status, r.body?.error?.message]).toEqual([200, undefined]);
    expect(r.body).toMatchObject({ id: ids.c, code_from: 'C-020', code_to: 'LWS-001' });
    expect((await full('customers', ids.c!)).code).toBe('LWS-001');
    // รายการลูกค้า: รหัสใหม่ ยอดค้างเท่าเดิม
    const after = (await call('GET', '/api/v1/customers?q=Living')).body.rows[0];
    expect([after.id, after.code, after.balance]).toEqual([ids.c, 'LWS-001', before.balance]);
    expect(before.balance).toBe('107.00');
    // ใบกำกับเดิม (รายการ + เปิดดู) แสดงรหัสใหม่
    const list = (await call('GET', '/api/v1/sales-invoices?limit=50')).body;
    const rows = (Array.isArray(list) ? list : list.rows) as Array<{ id: string; party_code: string }>;
    expect(rows.find((x) => x.id === ids.iv)!.party_code).toBe('LWS-001');
    const doc = (await call('GET', `/api/v1/sales-invoices/${ids.iv}`)).body;
    expect([doc.party_code, doc.customer_id, doc.doc_status]).toEqual(['LWS-001', ids.c, 'N']);
    // การเคลื่อนไหวของลูกค้า ยังเห็นใบกำกับเดิม
    const mv = (await call('GET', `/api/v1/customers/${ids.c}/movements?from=2026-01-01&to=2026-12-31`)).body;
    expect(JSON.stringify(mv)).toContain(doc.doc_no);
    // ไม่มีเอกสารใหม่/ถูกลบ
    const n = await database.db.selectFrom('doc_header').select(({ fn }) => fn.countAll<number>().as('n')).where('company_id', '=', ids.co!).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    expect(Number(n.n)).toBe(2);
    // log
    const log = await database.db.selectFrom('sys_activity_log').select(['action', 'doc_no', 'detail']).where('company_id', '=', ids.co!).where('row_id', '=', ids.c!).where('action', '=', 'EDIT').execute();
    expect(log.map((x) => [x.doc_no, (x.detail as { code_from?: string }).code_from, (x.detail as { code_to?: string }).code_to])).toContainEqual(['LWS-001', 'C-020', 'LWS-001']);
    // รหัสเดิมว่างแล้ว ใช้กับลูกค้ารายอื่นได้ · รหัสของรายที่ลบแล้วใช้ได้
    expect((await put('customers', ids.c2!, { code: 'C-020' })).status).toBe(200);
    expect((await put('customers', ids.c2!, { code: 'C-099' })).status).toBe(200);
    // แก้ช่องอื่นโดยไม่เปลี่ยนรหัส = ไม่มี code_from
    const same = await put('customers', ids.c!, { phone: '02-111-2222' });
    expect([same.status, same.body.code_from]).toEqual([200, undefined]);
  });

  it('เปลี่ยนรหัสผู้จำหน่าย: ใบรับสินค้า/ตั้งหนี้เดิมแสดงรหัสใหม่ ยอดค้างเท่าเดิม', async () => {
    const r = await put('suppliers', ids.s!, { code: 'SUP-NEW' });
    expect([r.status, r.body?.error?.message, r.body?.code_from]).toEqual([200, undefined, 'S-020']);
    const doc = (await call('GET', `/api/v1/purchase-invoices/${ids.rr}`)).body;
    expect([doc.party_code, doc.supplier_id]).toEqual(['SUP-NEW', ids.s]);
    const s = (await call('GET', '/api/v1/suppliers?q=SUP-NEW')).body.rows[0];
    expect([s.id, s.balance]).toEqual([ids.s, '535.00']);
    const log = await database.db.selectFrom('sys_activity_log').select(['detail']).where('company_id', '=', ids.co!).where('row_id', '=', ids.s!).where('action', '=', 'EDIT').execute();
    expect(log.map((x) => (x.detail as { code_to?: string }).code_to)).toContain('SUP-NEW');
  });

  it('สิทธิ์: กุญแจอ่านอย่างเดียวเปลี่ยนรหัสไม่ได้', async () => {
    const me = (await call('GET', '/api/v1/auth/me')).body.user.id as string;
    const key = (await call('POST', '/api/v1/api-keys', { name: 'อ่านอย่างเดียว', user_id: me, read_only: true })).body.key as string;
    const body = { code: 'X-1', name: 'x', tax_id: tid(91) };
    const r = await app.inject({ method: 'PUT', url: `/api/v1/customers/${ids.c}`, payload: body, headers: { authorization: `Bearer ${key}` } });
    expect(r.statusCode).toBe(403);
    expect((await full('customers', ids.c!)).code).toBe('LWS-001');
  });

  it('ข้ามลูกค้าไม่ได้: ผู้ดูแลของลูกค้าอื่นเปลี่ยนรหัส/เปิดดูลูกค้าและผู้จำหน่ายของบริษัทนี้ไม่ได้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'RCB', name: 'ลูกค้า B', admin_username: 'b.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234' })).status).toBe(200);
    await as('b.admin', 'passB1234');
    const co = await call('POST', '/api/v1/companies', { code: 'RCB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' });
    expect([co.status, co.body?.error?.message]).toEqual([200, undefined]);
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
    // เลือกบริษัทของลูกค้าอื่นไม่ได้
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).not.toBe(200);
    expect((await call('PUT', `/api/v1/customers/${ids.c}`, { code: 'HACK', name: 'x', tax_id: tid(92) })).status).toBe(404);
    expect((await call('PUT', `/api/v1/suppliers/${ids.s}`, { code: 'HACK', name: 'x', tax_id: tid(92) })).status).toBe(404);
    expect((await call('GET', `/api/v1/customers/${ids.c}`)).status).toBe(404);
    expect(((await call('GET', '/api/v1/customers?status=all')).body.rows as Array<{ id: string }>).map((x) => x.id)).not.toContain(ids.c);
    // รหัสแยกตามบริษัท: บริษัท B ใช้รหัส LWS-001 ได้ และเปลี่ยนรหัสของตัวเองได้
    const own = await call('POST', '/api/v1/customers', { code: 'LWS-001', name: 'ลูกค้าของ B', tax_id: tid(1) });
    expect(own.status).toBe(200);
    const ch = await call('PUT', `/api/v1/customers/${own.body.id}`, { code: 'C-020', name: 'ลูกค้าของ B', tax_id: tid(1) });
    expect([ch.status, ch.body.code_from]).toEqual([200, 'LWS-001']);
    // ข้อมูลของบริษัทแรกไม่เปลี่ยน
    const a = await database.db.selectFrom('md_customer').select('code').where('id', '=', ids.c!).executeTakeFirstOrThrow();
    expect(a.code).toBe('LWS-001');
  });
});
