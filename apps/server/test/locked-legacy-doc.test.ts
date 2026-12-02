/**
 * HANDOFF 222: เอกสารเก่าที่ย้ายจาก Express ลงวันที่ในปีที่ปิดแล้ว ยกเลิก/ลบได้ ถ้าไม่กระทบงวดที่ปิด
 * (เจ้าของ 30/11/2569: ใบขายเงินเชื่อ 3 ใบปี 2564 ไม่มีอยู่จริงแล้ว ขอลบ — เดิมติด "งวดที่ปิดแล้ว (Message# 1021)")
 *
 * บริษัท A ปี 2568 (ค.ศ. 2025) ปิดงวดหมด:
 *   IV6800001 = ยอดเงินอย่างเดียว (ไม่มีบรรทัด ใบสำคัญ ภาษี — แบบที่ย้ายจาก Express) → ยกเลิก + ลบได้
 *   IV6800002 = มีรายการภาษีขาย → ยกเลิกไม่ได้ (งวดปิด)
 *   IV6800003 = มีใบสำคัญ → ยกเลิกไม่ได้
 * บริษัท B เรียกเอกสารของ A ไม่ได้ (404)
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

async function call(method: 'GET' | 'POST', url: string, body?: unknown) {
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

describe('HANDOFF 222: old Express documents in a closed year can be cancelled and deleted when they touch nothing there', () => {
  it('setup: closed year 2568 with an amount-only invoice, one with a VAT entry, one with a voucher', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) {
      const r = await call('POST', '/api/v1/companies', { code: `LG${c}`, name_th: `บริษัททดสอบเอกสารเก่า ${c}`, fiscal_start: '2026-01-01', chart: 'express' });
      expect(r.status).toBe(200);
      co[c] = r.body.id;
    }
    await select('A');
    expect((await call('POST', '/api/v1/gl/periods/years', { start_date: '2025-01-01' })).status).toBe(200);
    const mar = (await sql<{ id: string }>`SELECT p.id FROM gl_period p JOIN gl_fiscal_year y ON y.id = p.fiscal_year_id WHERE y.company_id = ${co.A!} AND p.start_date = '2025-03-01'`.execute(database.db)).rows[0]!.id;
    const t = (await sql<{ id: string; branch: string }>`SELECT t.id, (SELECT b.id FROM sys_branch b WHERE b.company_id = t.company_id ORDER BY b.code LIMIT 1) AS branch
        FROM md_doc_type t WHERE t.company_id = ${co.A!} AND t.doc_class = 'IV' ORDER BY t.code LIMIT 1`.execute(database.db)).rows[0]!;
    for (const n of ['1', '2', '3']) {
      ids[n] = (await sql<{ id: string }>`INSERT INTO doc_header (company_id, branch_id, doc_type_id, doc_class, module, doc_no, doc_date, period_id, net_amount, amount_after_discount)
          VALUES (${co.A!}, ${t.branch}, ${t.id}, 'IV', 'AR', ${'IV680000' + n}, '2025-03-15', ${mar}, 10700, 10000) RETURNING id`.execute(database.db)).rows[0]!.id;
    }
    await sql`INSERT INTO tax_vat_entry (company_id, vat_kind, doc_no, doc_date, tax_invoice_date, vat_period_id, header_id) VALUES (${co.A!}, 'S', 'IV6800002', '2025-03-15', '2025-03-15', ${mar}, ${ids['2']!})`.execute(database.db);
    const book = (await call('GET', '/api/v1/gl/books')).body.find((b: { code: string }) => b.code === '03').id as string;
    await sql`INSERT INTO gl_journal (company_id, journal_book_id, voucher_no, voucher_date, period_id, source_header_id) VALUES (${co.A!}, ${book}, 'SV6800003', '2025-03-15', ${mar}, ${ids['3']!})`.execute(database.db);
    await sql`UPDATE gl_fiscal_year SET status = 'C' WHERE company_id = ${co.A!} AND code = '2568'`.execute(database.db);
    await sql`UPDATE gl_period p SET is_locked = true FROM gl_fiscal_year y WHERE y.id = p.fiscal_year_id AND y.company_id = ${co.A!} AND y.code = '2568'`.execute(database.db);
  });

  it('amount-only invoice in a closed period: cancel, then delete', async () => {
    const c = await call('POST', `/api/v1/sales-invoices/${ids['1']}/cancel`, { reason: 'ยกมาจาก Express ไม่มีอยู่จริง' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const del = await call('POST', `/api/v1/docs/doc/${ids['1']}/delete`, { reason: 'ยกมาจาก Express ไม่มีอยู่จริง' });
    expect(del.status, JSON.stringify(del.body)).toBe(200);
    const h = (await sql<{ doc_status: string; deleted: boolean }>`SELECT doc_status, deleted_at IS NOT NULL AS deleted FROM doc_header WHERE id = ${ids['1']!}`.execute(database.db)).rows[0]!;
    expect(h).toEqual({ doc_status: 'C', deleted: true });
    const log = (await sql<{ action: string }>`SELECT action FROM sys_activity_log WHERE row_id = ${ids['1']!} ORDER BY seq`.execute(database.db)).rows.map((r) => r.action);
    expect(log).toEqual(['CANCEL', 'DELETE']);
  });

  it('a document with a VAT entry or a voucher in a closed period still cannot be cancelled', async () => {
    for (const n of ['2', '3']) {
      const r = await call('POST', `/api/v1/sales-invoices/${ids[n]}/cancel`, { reason: 'ทดสอบ' });
      expect(r.status).toBe(400);
      expect(r.body.error.message).toMatch(/งวดที่ล็อกหรือปิดงวดแล้ว \(Message# 1021\)/);
    }
  });

  it("another company cannot cancel or delete company A's document", async () => {
    await select('B');
    expect((await call('POST', `/api/v1/sales-invoices/${ids['2']}/cancel`, { reason: 'ข้ามบริษัท' })).status).toBe(404);
    expect((await call('POST', `/api/v1/docs/doc/${ids['2']}/delete`, { reason: 'ข้ามบริษัท' })).status).toBe(404);
  });
});
