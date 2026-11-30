/**
 * HANDOFF 215 (เจ้าของ 30/11/2569 "การส่งออกเป็น Excel ทุกหน้าจอของรายการถ้ามี และสามารถเลือกได้ตามช่วงเวลา หรือเดือน ปี หรือตามเงื่อนไขที่เหลือ เช่นตามลูกค้า หรืออื่นๆ")
 * POST /api/v1/list-export: เรียก API รายการเดิมซ้ำด้วย session เดิม → ได้ทุกแถวที่ตรงเงื่อนไขของบริษัทใน session เท่านั้น
 * ลูกค้า 2 ราย (ผู้ดูแลของแต่ละรายเปิดจากลิงก์เชิญ) — ลูกค้าแต่ละรายมีบริษัท ลูกค้า สินค้า และขายเงินเชื่อของตัวเอง
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { EXPORT_CAP, taxIdCheckDigit } from '@buddy/core';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { memoryMail, setMailDriver } from '../src/mail/index.js';
import { EXPORT_HEADER } from '../src/list-export.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any; raw: string };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: { ...headers, ...(cookie ? { cookie } : {}) } });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body && r.headers['content-type']?.toString().includes('json') ? JSON.parse(r.body) : null, raw: r.body };
}
const as = async (u: string, p: string) => { cookie = ''; const r = await call('POST', '/api/v1/auth/login', { username: u, password: p }); expect(r.status, r.raw).toBe(200); return cookie; };
const linkIn = (text: string) => /\/invite\/([A-Za-z0-9_-]{20,100})/.exec(text)?.[1];
const tid = (n: number) => { const b = `0105564${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
const exp = (body: Record<string, unknown>) => call('POST', '/api/v1/list-export', body);
const logs = async (companyId: string) => (await sql<{ action: string; module: string; detail: string | null }>`
  SELECT action, module, detail::text AS detail FROM sys_activity_log WHERE company_id = ${companyId} AND action = 'EXPORT_EXCEL' ORDER BY seq`.execute(database.db)).rows;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
  setMailDriver(memoryMail.driver);
}, 120_000);
afterAll(async () => { setMailDriver(null); await app?.close(); await database?.close(); });

describe('HANDOFF 215: export list to Excel', () => {
  const S: Record<string, string> = {};     // session ของผู้ดูแลแต่ละลูกค้า
  const id: Record<string, string> = {};

  it('setup: two customers (tenants), each company has customers and credit sales (one cancelled)', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแลผู้ให้บริการ', password: 'secret123' })).status).toBe(200);
    const provider = cookie;
    for (const [k, code, user, n] of [['A', 'EXA', 'exa.admin', 1], ['B', 'EXB', 'exb.admin', 2]] as const) {
      cookie = provider;
      memoryMail.outbox = [];
      const t = await call('POST', '/api/v1/tenants', { code, name: `ลูกค้า ${code}`, admin_username: user, admin_name: `ผู้ดูแล ${code}`, contact_email: `${code.toLowerCase()}@example.test` });
      expect(t.status, t.raw).toBe(200);
      cookie = '';
      expect((await call('POST', `/api/v1/invite/${linkIn(memoryMail.outbox.at(-1)!.text)!}/accept`, { password: 'passExp1234' })).status).toBe(200);
      await as(user, 'passExp1234');
      const co = await call('POST', '/api/v1/companies', { code: `EX${k}CO`, name_th: `บริษัท ส่งออก ${k}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(co.status, co.raw).toBe(200);
      id[`co${k}`] = co.body.id;
      await call('POST', '/api/v1/auth/select', { company_id: co.body.id });
      S[k] = cookie;
      for (const [c, i] of [['C001', 0], ['C002', 1]] as const) {
        const cu = await call('POST', '/api/v1/customers', { code: c, name: `ลูกค้า ${k}${c}`, tax_id: tid(n * 10 + i) });
        expect(cu.status, cu.raw).toBe(200);
        id[`${k}${c}`] = cu.body.id;
      }
      const u = await call('POST', '/api/v1/data-tables/20/rows', { code: 'PC', name_th: 'ชิ้น', rate: '1' });
      expect(u.status, u.raw).toBe(201);
      const wh = (await call('GET', '/api/v1/lookups?types=WH')).body.WH[0]?.id ?? (await call('POST', '/api/v1/data-tables/21/rows', { code: 'W1', name_th: 'คลังหลัก' })).body.id;
      const item = await call('POST', '/api/v1/services', { code: `${k === 'A' ? '11' : '12'}-SERV-000001`, name_th: `บริการ ${k}`, base_unit_id: u.body.id,
        accounts: { revenue: ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_group: string; is_control: boolean; status: string }>).find((x) => x.account_group === '4' && !x.is_control && x.status === 'A')!.id } });
      expect(item.status, item.raw).toBe(200);
      const type = (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id as string;
      const iv = (date: string, party: string, price: string, qty = '1') => call('POST', '/api/v1/sales-invoices', { doc_type_id: type, doc_date: date, party_id: party, price_type: '2', vat_rate: 7, your_ref: `PO-${k}-${date}`,
        lines: [{ item_id: item.body.id, warehouse_id: wh, qty, unit_id: u.body.id, unit_price: price }, { item_id: item.body.id, warehouse_id: wh, qty: '2', unit_id: u.body.id, unit_price: '0.25' }] });
      for (const [key, date, party, price] of [['n1', '2026-11-05', `${k}C001`, '1000'], ['n2', '2026-11-20', `${k}C002`, '12345678.91'], ['oct', '2026-10-15', `${k}C001`, '50'], ['x', '2026-11-25', `${k}C001`, '9']] as const) {
        const r = await iv(date, id[party]!, price);
        expect(r.status, r.raw).toBe(200);
        id[`${k}${key}`] = r.body.id;
      }
      expect((await call('POST', `/api/v1/sales-invoices/${id[`${k}x`]}/cancel`, { reason: 'ทดสอบส่งออก' })).status).toBe(200);
    }
  });

  it('exports all matching rows of the session company only — filters apply, cancelled excluded by default, header fields filled, money as decimal strings', async () => {
    cookie = S.A!;
    const r = await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, screen: 'ขายเงินเชื่อ' });
    expect(r.status, r.raw).toBe(200);
    const rows = r.body.rows as Array<Record<string, string>>;
    expect(rows.map((x) => x.id).sort()).toEqual([id.An1, id.An2].sort());
    const big = rows.find((x) => x.id === id.An2)!;
    // 12,345,678.91 + 0.50 = 12,345,679.41 · VAT 7% = 864,197.56 · รวม 13,209,876.97 (ตรงทุกหลัก ไม่ผ่าน float)
    expect([big.party_code, big.party_name, big.taxable_amount, big.vat_amount, big.net_amount, big.outstanding, big.your_ref, big.type_code]).toEqual(['C002', 'ลูกค้า AC002', '12345679.41', '864197.56', '13209876.97', '13209876.97', 'PO-A-2026-11-20', 'IV']);
    expect(big.party_tax_id).toBe(tid(11));
    // รวมที่ยกเลิก · เฉพาะลูกค้า · เดือนก่อน · คำค้น
    expect((await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'all' } })).body.rows).toHaveLength(3);
    expect((await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'C' } })).body.rows.map((x: { id: string }) => x.id)).toEqual([id.Ax]);
    expect((await exp({ api: '/api/v1/sales-invoices', params: { status: 'N', party_id: id.AC001 } })).body.rows.map((x: { id: string }) => x.id).sort()).toEqual([id.An1, id.Aoct].sort());
    expect((await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-10-01', to: '2026-10-31', status: 'N' } })).body.rows.map((x: { id: string }) => x.id)).toEqual([id.Aoct]);
    expect((await exp({ api: '/api/v1/sales-invoices', params: { status: 'N', q: 'C002' } })).body.rows.map((x: { id: string }) => x.id)).toEqual([id.An2]);
    // นับก่อนส่งออก
    expect((await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, count_only: true })).body).toEqual({ count: 2, too_many: false });
  });

  it('header + lines: one row per line of the session company documents', async () => {
    cookie = S.A!;
    const r = await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, lines: true });
    expect(r.status, r.raw).toBe(200);
    const lines = r.body.lines as Array<Record<string, string | number>>;
    expect(lines).toHaveLength(4);
    expect(new Set(lines.map((l) => l.header_id))).toEqual(new Set([id.An1, id.An2]));
    const l1 = lines.find((l) => l.header_id === id.An2 && l.line_no === 1)!;
    expect([l1.item_code, l1.unit_code, l1.line_amount, l1.description]).toEqual(['11-SERV-000001', 'PC', '12345678.91', 'บริการ A']);
    expect(Number(l1.qty)).toBe(1);
    expect((await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, lines: true, count_only: true })).body).toEqual({ count: 2, lines: 4, too_many: false });
  });

  it('cross-tenant: other customer sees only its own rows · company_id/party of the other company in params do nothing · inner secret not accepted from outside', async () => {
    cookie = S.B!;
    const all = (await exp({ api: '/api/v1/sales-invoices', params: { status: 'all', company_id: id.coA, tenant_id: 'x' } })).body.rows as Array<{ id: string; party_name: string }>;
    expect(all).toHaveLength(4);
    expect(all.every((x) => [id.Bn1, id.Bn2, id.Boct, id.Bx].includes(x.id))).toBe(true);
    expect(all.some((x) => x.party_name.includes('ลูกค้า A'))).toBe(false);
    // ลูกค้าของบริษัท A ใน session บริษัท B = ไม่มีแถว (ไม่ใช่ข้อมูลของ A)
    expect((await exp({ api: '/api/v1/sales-invoices', params: { party_id: id.AC001, status: 'all' } })).body.rows).toEqual([]);
    expect((await exp({ api: '/api/v1/customers', params: { q: 'ลูกค้า A' } })).body.rows).toEqual([]);
    // บรรทัดรายการ: เฉพาะเอกสารของบริษัทใน session
    const ln = (await exp({ api: '/api/v1/sales-invoices', params: { status: 'all' }, lines: true })).body.lines as Array<{ header_id: string }>;
    expect(ln.every((l) => [id.Bn1, id.Bn2, id.Boct, id.Bx].includes(l.header_id))).toBe(true);
    // ส่ง header ภายในเองจากภายนอก = ไม่มีผล (ยังจำกัด 1000 แถวตามเดิม)
    const lim = await call('GET', `/api/v1/sales-invoices?limit=${EXPORT_CAP}`, undefined, { [EXPORT_HEADER]: 'guess' });
    expect(lim.status).toBe(400);
    // ไม่เข้าระบบ = 401 · ไม่ได้เลือกบริษัท/เส้นทางอื่น = ปฏิเสธ
    cookie = '';
    expect((await exp({ api: '/api/v1/sales-invoices', params: {} })).status).toBe(401);
    cookie = S.B!;
    expect((await exp({ api: '/api/v1/backup', params: {} })).status).toBe(400);
    expect((await exp({ api: '/api/v1/cheques', params: {} })).status).toBe(400);
  });

  it('print right of the screen menu is required (N = refused, S = screen only refused) · reading the list alone is not enough', async () => {
    cookie = S.A!;
    const u = await call('POST', '/api/v1/users', { username: 'exa.clerk', display_name: 'พนักงานขาย A', password: 'clerkExp1234', companies: [id.coA] });
    expect(u.status, u.raw).toBe(200);
    const R = (menu_code: string, v: Partial<Record<string, string>>) => ({ menu_code, can_read: '', can_add: '', can_edit: '', can_cancel: '', can_delete: '', can_print: '', can_approve: '', ...v });
    expect((await call('PUT', '/api/v1/permissions', { subject_type: 'U', subject_id: u.body.id, rows: [R('SA.IV', { can_read: 'Y', can_print: 'N' })] })).status).toBe(200);
    await as('exa.clerk', 'clerkExp1234');
    await call('POST', '/api/v1/auth/select', { company_id: id.coA });
    expect((await call('GET', '/api/v1/sales-invoices')).status).toBe(200);
    const no = await exp({ api: '/api/v1/sales-invoices', params: {} });
    expect([no.status, no.body.error.message]).toEqual([403, expect.stringMatching(/ไม่มีสิทธิ์พิมพ์\/ส่งออก Excel ในเมนู "ขายเงินเชื่อ \/ ขายเงินสด"/)]);
    cookie = S.A!;
    expect((await call('PUT', '/api/v1/permissions', { subject_type: 'U', subject_id: u.body.id, rows: [R('SA.IV', { can_read: 'Y', can_print: 'S' })] })).status).toBe(200);
    await as('exa.clerk', 'clerkExp1234');
    await call('POST', '/api/v1/auth/select', { company_id: id.coA });
    expect((await exp({ api: '/api/v1/sales-invoices', params: {} })).body.error.message).toMatch(/เฉพาะแสดงทางจอภาพ/);
    cookie = S.A!;
    expect((await call('PUT', '/api/v1/permissions', { subject_type: 'U', subject_id: u.body.id, rows: [R('SA.IV', { can_read: 'Y', can_print: 'Y' })] })).status).toBe(200);
    await as('exa.clerk', 'clerkExp1234');
    await call('POST', '/api/v1/auth/select', { company_id: id.coA });
    expect((await exp({ api: '/api/v1/sales-invoices', params: { status: 'N' } })).body.rows).toHaveLength(3);
  });

  it('every export writes one EXPORT_EXCEL log (screen, filters, row count — no data); counting writes none', async () => {
    const before = (await logs(id.coB!)).length;
    cookie = S.B!;
    await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, count_only: true });
    expect((await logs(id.coB!)).length).toBe(before);
    await exp({ api: '/api/v1/sales-invoices', params: { from: '2026-11-01', to: '2026-11-30', status: 'N', party_id: id.BC002 }, lines: true, screen: 'ขายเงินเชื่อ' });
    const all = await logs(id.coB!);
    expect(all.length).toBe(before + 1);
    const last = all.at(-1)!;
    expect(last.module).toBe('SA.IV');
    const det = JSON.parse(last.detail!);
    expect(det).toEqual({ screen: 'ขายเงินเชื่อ', api: '/api/v1/sales-invoices', filters: { from: '2026-11-01', to: '2026-11-30', status: 'N', party_id: id.BC002 }, rows: 1, lines: 2, format: 'lines' });
    expect(last.detail).not.toMatch(/ลูกค้า B|12345678/);
    // ข้อมูลหลัก · ทะเบียน · สมุดรายวัน ส่งออกได้ (สิทธิ์ของเมนูนั้น)
    expect((await exp({ api: '/api/v1/customers', params: { status: 'all' } })).body.rows.map((x: { code: string }) => x.code)).toEqual(['C001', 'C002']);
    const vat = await exp({ api: '/api/v1/vat/S', params: { from: '2026-10-01', to: '2026-11-30', status: 'N' } });
    expect([vat.status, vat.body.rows.length]).toEqual([200, 3]);
    expect((await exp({ api: '/api/v1/vat/S', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' } })).body.rows).toHaveLength(2);
    const jv = await exp({ api: '/api/v1/gl/journals', params: { from: '2026-11-01', to: '2026-11-30', status: 'N' }, lines: true });
    expect([jv.status, jv.body.rows.length > 0, jv.body.lines.every((l: { debit: string; credit: string }) => typeof l.debit === 'string')]).toEqual([200, true, true]);
  });

  it(`more than ${EXPORT_CAP.toLocaleString()} rows: count says too many with a Thai message; export refused (narrow the period)`, async () => {
    // 50,001 ลูกค้าในบริษัท B (เพิ่มตรงในฐานข้อมูล)
    await sql`INSERT INTO md_customer (company_id, code, name, status) SELECT ${id.coB}::uuid, 'X' || lpad(g::text, 6, '0'), 'ลูกค้าทดสอบจำนวนมาก', 'A' FROM generate_series(1, ${EXPORT_CAP + 1}) g`.execute(database.raw);
    cookie = S.B!;
    const c = await exp({ api: '/api/v1/customers', params: { status: 'all' }, count_only: true });
    expect([c.status, c.body.too_many, c.body.count]).toEqual([200, true, EXPORT_CAP + 3]);
    expect(c.body.message).toMatch(/เกิน 50,000 รายการ.*ช่วงเวลาให้สั้นลง/);
    const e = await exp({ api: '/api/v1/customers', params: { status: 'all' } });
    expect([e.status, e.body.error.code, e.body.error.message]).toEqual([400, 'EXPORT_TOO_MANY', expect.stringMatching(/50,003.*เกิน 50,000/)]);
    // เงื่อนไขแคบลง = ส่งออกได้ · บริษัท A ไม่เห็นลูกค้าทดสอบของ B
    expect((await exp({ api: '/api/v1/customers', params: { status: 'all', q: 'X00001' } })).body.rows).toHaveLength(10);
    cookie = S.A!;
    expect((await exp({ api: '/api/v1/customers', params: { status: 'all' }, count_only: true })).body).toEqual({ count: 2, too_many: false });
  }, 120_000);
});
