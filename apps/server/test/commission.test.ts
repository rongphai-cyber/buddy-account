/**
 * HANDOFF 230: พนักงานขาย + แบบค่าคอมมิชชั่น + รอบค่าคอมฯ ตั้งค้างจ่าย
 *
 * บริษัท A (ผังบัญชีไทย–อังกฤษ ปี 2569):
 *   S1 พนักงานของบริษัท (ผูกพนักงานเงินเดือน E1) ไม่มีแบบ อัตรา 2% → เก็บเงินได้แล้ว
 *   S2 ตัวแทนนิติบุคคล (ผู้จำหน่าย SUP1) แบบ SCH-I: ออกบิล · 1% · ขั้นบันได ทั้งยอด ≥ 50,000 = 3% · สินค้า SV2 = 10%
 *   IV1 05/11 ลูกค้า C1 (S1) 10,000 + VAT 700 · RE1 20/11 รับ 5,350 (ครึ่งหนึ่ง) → S1 = 5,000 × 2% = 100.00
 *   IV2 10/11 ลูกค้า C2 (S2) SV1 60,000 + SV2 1,000 · CN1 25/11 ลดหนี้ SV1 2,000 → ฐานรวม 59,000 ถึงขั้น 3%
 *     → (60,000 − 2,000) × 3% + 1,000 × 10% = 1,740 + 100 = 1,840.00
 *   รอบ พ.ย. ตั้งค้างจ่าย 1,940.00 (Dr ค่านายหน้า / Cr ค่านายหน้าค้างจ่าย 100 + 1,840)
 *   RE2 05/12 รับส่วนที่เหลือ → รอบ ธ.ค. S1 = 100.00 · รอบเงินเดือน ธ.ค. ดึงค่าคอมฯ 100 (เดบิตค้างจ่าย) · OE จ่าย SUP1 1,000 (เดบิตค้างจ่าย)
 * บริษัท B / ลูกค้าอื่น: มองไม่เห็น/แก้ไม่ได้
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { d, taxIdCheckDigit } from '@buddy/core';

const tid = (n: number) => { const b = `0105564${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
const pid = (n: number) => { const b = `110170024${String(n).padStart(3, '0')}`; return b + taxIdCheckDigit(b); };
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
const ok = (r: Res) => { expect([r.status < 300 ? 200 : r.status, r.body?.error?.message]).toEqual([200, undefined]); return r.body; };

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const cfg = { ...loadConfig({}), databaseUrl: undefined, dataDir: 'memory://' };
  database = await openDatabase(cfg);
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('HANDOFF 230: salespersons, commission schemes, accrued commission', () => {
  const co: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const select = (c: string) => call('POST', '/api/v1/auth/select', { company_id: co[c], work_date: '2026-12-31' });
  const typeOf = async (cls: string) => (await call('GET', `/api/v1/trade-defaults/${cls}`)).body.types[0].id as string;
  const preview = async (from: string, to: string) => ok(await call('GET', `/api/v1/commission/preview?date_from=${from}&date_to=${to}`));
  const person = (p: { people: Array<{ code: string }> }, code: string) => p.people.find((x) => x.code === code) as Record<string, any> | undefined;   // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpt = async (code: string, params: Record<string, unknown>) => ok(await call('POST', `/api/v1/rpt/${code}/run`, { params }));

  it('setup: two companies; salesperson kinds link to employee/supplier and a scheme', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) co[c] = ok(await call('POST', '/api/v1/companies', { code: `CM${c}`, name_th: `บริษัท ทดสอบค่าคอม ${c} จำกัด`, fiscal_start: '2026-01-01', chart: 'th_en' })).id;
    expect((await select('A')).status).toBe(200);
    const chart = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
    const acc = (n: string) => chart.find((x) => x.account_no === n)!.id;
    ids.exp = acc('5300-01'); ids.pay = acc('2131-03');
    const unit = ok(await call('POST', '/api/v1/data-tables/20/rows', { name_th: 'ครั้ง', rate: 1 })).id;
    ids.sv1 = ok(await call('POST', '/api/v1/services', { base_unit_id: unit, code: '90-T230-000001', name_th: 'ค่าบริการติดตั้ง', vat_code: '1', accounts: { revenue: acc('4100-01') } })).id;
    ids.sv2 = ok(await call('POST', '/api/v1/services', { base_unit_id: unit, code: '90-T230-000002', name_th: 'ค่าบริการพิเศษ', vat_code: '1', accounts: { revenue: acc('4100-01') } })).id;
    ids.sup = ok(await call('POST', '/api/v1/suppliers', { code: 'SUP1', name: 'บริษัท ตัวแทนขาย จำกัด', tax_id: tid(1) })).id;
    expect((await call('GET', '/api/v1/pay/items')).status).toBe(200);
    ids.emp = ok(await call('POST', '/api/v1/pay/employees', { code: 'E1', title: 'นาย', first_name: 'ขาย', last_name: 'เก่ง', tax_id: pid(1), hire_date: '2025-01-01', wage_type: 'M', rate: '20000', sso_insured: true, tax_bearer: 'W', pay_method: 'C' })).id;
    // แบบค่าคอมฯ: ตรวจก่อนบันทึก
    const sch = { code: 'SCH-I', name: 'ตัวแทน ออกบิล ขั้นบันได', basis: 'I', measure: 'S', rate: '1', tier_mode: 'W', tier_unit: 'A', tiers: [{ from_value: '50000', rate: '3' }], overrides: [{ item_id: ids.sv2, rate: '10' }] };
    expect((await call('POST', '/api/v1/commission/schemes', { ...sch, tiers: [] })).body.error.message).toMatch(/อย่างน้อย 1 ขั้น/);
    expect((await call('POST', '/api/v1/commission/schemes', { ...sch, overrides: [{ rate: '1' }] })).body.error.message).toMatch(/ลูกค้า สินค้า หรือหมวดสินค้า/);
    ids.sch = ok(await call('POST', '/api/v1/commission/schemes', sch)).id;
    expect((await call('POST', '/api/v1/commission/schemes', sch)).status).toBe(409);
    expect(ok(await call('GET', `/api/v1/commission/schemes/${ids.sch}`))).toMatchObject({ code: 'SCH-I', tiers: [{ line_no: 1 }], overrides: [{ item_code: '90-T230-000002', rate: '10.0000' }] });
    // พนักงานขาย
    ids.s1 = ok(await call('POST', '/api/v1/salespersons', { code: 'S1', name: 'สมชาย พนักงาน', commission_rate: 2, salesperson_kind: 'E', employee_id: ids.emp })).id;
    expect((await call('POST', '/api/v1/salespersons', { code: 'S9', name: 'ซ้ำ', employee_id: ids.emp })).body.error.message).toMatch(/ผูกกับพนักงานขาย S1/);
    ids.s2 = ok(await call('POST', '/api/v1/salespersons', { code: 'S2', name: 'ตัวแทน บริษัท', salesperson_kind: 'C', supplier_id: ids.sup, commission_scheme_id: ids.sch })).id;
    const list = (await call('GET', '/api/v1/salespersons')).body as Array<Record<string, unknown>>;
    expect(list.find((x) => x.code === 'S2')).toMatchObject({ salesperson_kind: 'C', scheme_code: 'SCH-I' });
    expect((await call('DELETE', `/api/v1/commission/schemes/${ids.sch}`)).body.error.message).toMatch(/ใช้อยู่กับพนักงานขาย S2/);
    // หน้าจอแก้ไขส่งช่องที่ไม่ได้ผูกเป็น '' (toForm) — ต้องบันทึกได้ (= ไม่ผูก) ไม่ใช่ "Invalid uuid"
    const s3 = ok(await call('POST', '/api/v1/salespersons', { code: 'S3', name: 'ยังไม่ผูก' })).id;
    ok(await call('PUT', `/api/v1/salespersons/${s3}`, { code: 'S3', name: 'ยังไม่ผูก', salesperson_kind: 'E', employee_id: '', supplier_id: '', commission_scheme_id: '' }));
    expect(ok(await call('GET', `/api/v1/salespersons/${s3}`))).toMatchObject({ employee_id: null, supplier_id: null, commission_scheme_id: null });
    ok(await call('DELETE', `/api/v1/salespersons/${s3}`));
    ids.c1 = ok(await call('POST', '/api/v1/customers', { code: 'C1', name: 'ลูกค้าหนึ่ง', tax_id: tid(2), salesperson_id: ids.s1 })).id;
    ids.c2 = ok(await call('POST', '/api/v1/customers', { code: 'C2', name: 'ลูกค้าสอง', tax_id: tid(3), salesperson_id: ids.s2 })).id;
    // บริษัท B
    await select('B');
    ids.bSlm = ok(await call('POST', '/api/v1/salespersons', { code: 'S1', name: 'พนักงานบริษัท B' })).id;
    expect((await call('PUT', `/api/v1/salespersons/${ids.bSlm}`, { code: 'S1', name: 'พนักงานบริษัท B', commission_scheme_id: ids.sch })).body.error.message).toMatch(/ไม่พบแบบค่าคอมมิชชั่นนี้/);
    await select('A');
  });

  it('November: collected basis (half paid) and invoiced basis with tier, item override and credit note', async () => {
    const iv = (date: string, party: string, slm: string, lines: unknown[]) => call('POST', '/api/v1/sales-invoices', { doc_type_id: ids.ivType, doc_date: date, party_id: party, salesperson_id: slm, price_type: '2', vat_rate: 7, credit_days: 30, lines });
    ids.ivType = await typeOf('IV'); ids.reType = await typeOf('RE');
    const i1 = ok(await iv('2026-11-05', ids.c1!, ids.s1!, [{ item_id: ids.sv1, qty: 1, unit_price: 10000 }]));
    expect(i1.net_amount).toBe('10700.00');
    ids.iv1 = i1.id;
    ids.re1 = ok(await call('POST', '/api/v1/ar-receipts', { doc_type_id: ids.reType, doc_date: '2026-11-20', party_id: ids.c1, settlements: [{ invoice_header_id: ids.iv1, amount: '5350' }] })).id;
    ids.iv2 = ok(await iv('2026-11-10', ids.c2!, ids.s2!, [{ item_id: ids.sv1, qty: 1, unit_price: 60000 }, { item_id: ids.sv2, qty: 1, unit_price: 1000 }])).id;
    ids.cn1 = ok(await call('POST', '/api/v1/ar-credit-notes', { doc_type_id: await typeOf('CN'), doc_date: '2026-11-25', party_id: ids.c2, salesperson_id: ids.s2, ref_header_id: ids.iv2, price_type: '2', vat_rate: 7, lines: [{ item_id: ids.sv1, qty: 1, unit_price: 2000 }] })).id;
    const p = await preview('2026-11-01', '2026-11-30');
    const s1 = person(p, 'S1')!, s2 = person(p, 'S2')!;
    expect(s1).toMatchObject({ sales_total: '5000.00', commission: '100.00', accrued: '100.00' });
    expect(s1.lines).toHaveLength(1);
    expect(s1.lines[0]).toMatchObject({ source_kind: 'S', share: '0.5', rate: '2', commission: '100.00' });
    expect(s2).toMatchObject({ base_total: '59000.0000', tier_rate: '3', tier_label: 'ขั้นที่ 1', commission: '1840.00', accrued: '1840.00' });
    expect(s2.lines.map((l: { commission: string; rate_source: string }) => `${l.commission}|${l.rate_source}`)).toEqual(['1800.00|ขั้นที่ 1', '100.00|สินค้า 90-T230-000002', '-60.00|ขั้นที่ 1']);
    expect(p.total).toBe('1940.00');
  });

  it('save run = accrual voucher in one transaction; counted lines are not counted again; documents are locked', async () => {
    const setup = ok(await call('GET', '/api/v1/commission/setup'));
    expect([setup.expense_account?.account_no, setup.payable_account?.account_no, setup.expense_set, setup.payable_set]).toEqual(['5300-01', '2131-03', true, true]);
    const body = { date_from: '2026-11-01', date_to: '2026-11-30', accrual_date: '2026-11-30', expense_account_id: ids.exp, payable_account_id: ids.pay, expected_total: '1940.00' };
    expect((await call('POST', '/api/v1/commission/runs', { ...body, expected_total: '1.00' })).body.error.message).toMatch(/กดคำนวณใหม่/);
    const r = ok(await call('POST', '/api/v1/commission/runs', body));
    expect(r).toMatchObject({ doc_no: 'CM69110001', total: '1940.00' });
    ids.run1 = r.id;
    const j = ok(await call('GET', `/api/v1/gl/journals/${r.journal_id}`));
    expect([j.voucher_no, j.doc_status, j.editable]).toEqual(['CM69110001', 'N', false]);
    expect(j.lines.map((l: { account_no: string; debit: string; credit: string }) => `${l.account_no}:${l.debit}:${l.credit}`)).toEqual(['5300-01:1940.00:0.00', '2131-03:0.00:100.00', '2131-03:0.00:1840.00']);
    const det = ok(await call('GET', `/api/v1/commission/runs/${r.id}`));
    expect(det.people.map((x: { code: string; accrued: string; lines: unknown[] }) => `${x.code}:${x.accrued}:${x.lines.length}`)).toEqual(['S1:100.00:1', 'S2:1840.00:3']);
    expect((await preview('2026-11-01', '2026-11-30')).people).toEqual([]);
    expect((await call('POST', '/api/v1/commission/runs', body)).body.error.message).toMatch(/ไม่มีรายการ/);
    // เอกสารที่รอบใช้อยู่: แก้/ยกเลิกไม่ได้
    expect((await call('POST', `/api/v1/ar-credit-notes/${ids.cn1}/cancel`, { reason: 'x' })).body.error.message).toMatch(/รอบค่าคอมมิชชั่น CM69110001/);
    expect((await call('POST', `/api/v1/ar-receipts/${ids.re1}/cancel`, { reason: 'x' })).body.error.message).toMatch(/รอบค่าคอมมิชชั่น CM69110001/);
    expect((await call('PUT', `/api/v1/ar-credit-notes/${ids.cn1}`, { doc_type_id: await typeOf('CN'), doc_date: '2026-11-25', party_id: ids.c2, salesperson_id: ids.s2, ref_header_id: ids.iv2, price_type: '2', vat_rate: 7, lines: [{ item_id: ids.sv1, qty: 1, unit_price: 1000 }] })).body.error.message).toMatch(/ยกเลิกรอบ CM69110001 ก่อน/);
    const log = (await sql<{ action: string }>`SELECT action FROM sys_activity_log WHERE table_name = 'doc_commission_run' AND row_id = ${r.id}`.execute(database.db)).rows;
    expect(log.map((x) => x.action)).toEqual(['ADD']);
  });

  it('December: rest of IV1 collected; payroll pulls outstanding commission (debit payable); voucher to agent reduces payable', async () => {
    ok(await call('POST', '/api/v1/ar-receipts', { doc_type_id: ids.reType, doc_date: '2026-12-05', party_id: ids.c1, settlements: [{ invoice_header_id: ids.iv1, amount: '5350' }] }));
    const p = await preview('2026-12-01', '2026-12-31');
    expect(p.people.map((x: { code: string; accrued: string }) => `${x.code}:${x.accrued}`)).toEqual(['S1:100.00']);
    ids.run2 = ok(await call('POST', '/api/v1/commission/runs', { date_from: '2026-12-01', date_to: '2026-12-31', accrual_date: '2026-12-31', expense_account_id: ids.exp, payable_account_id: ids.pay })).id;
    let o = ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31'));
    expect(o.rows.map((x: { code: string; outstanding: string }) => `${x.code}:${x.outstanding}`)).toEqual(['S1:200.00', 'S2:1840.00']);
    expect(o.gl).toEqual([expect.objectContaining({ account_no: '2131-03', bal: '2040.00' })]);
    // รอบเงินเดือน ธ.ค.: ดึงค่าคอมฯ ค้างจ่าย 200 ของ S1
    const run = ok(await call('POST', '/api/v1/pay/runs', { month: '2026-12' })).id;
    const det = ok(await call('GET', `/api/v1/pay/runs/${run}`));
    const e1 = det.employees.find((e: { code: string }) => e.code === 'E1');
    expect(e1.lines.find((l: { code: string }) => l.code === 'IN007')).toMatchObject({ amount: '200.00', source: 'COMMISSION', note: 'ค่าคอมฯ ค้างจ่าย S1' });
    const pv = ok(await call('GET', `/api/v1/pay/runs/${run}/posting-preview`));
    expect(pv.lines.find((l: { role: string }) => l.role === 'COMMISSION_PAYABLE')).toMatchObject({ debit: '200.00', account_no: '2131-03' });
    expect(pv.lines.some((l: { role: string }) => l.role === 'PAY_COMMISSION')).toBe(false);
    ok(await call('POST', `/api/v1/pay/runs/${run}/post`));
    // ค่าใช้จ่ายรอบเงินเดือนของ S1 ถูกนับว่าจ่ายแล้ว · คำนวณรอบเงินเดือนซ้ำไม่ดึงซ้ำ
    o = ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31'));
    expect(o.rows.map((x: { code: string; paid_payroll: string; outstanding: string }) => `${x.code}:${x.paid_payroll}:${x.outstanding}`)).toEqual(['S1:200.00:0.00', 'S2:0.00:1840.00']);
    // ตัวแทนนิติบุคคล: ใบบันทึกค่าใช้จ่ายของผู้จำหน่าย SUP1 เดบิตค่านายหน้าค้างจ่าย 1,000 หัก 3%
    const code = ok(await call('POST', '/api/v1/other-expenses', { code: '95-2131-03', name_th: 'จ่ายค่านายหน้าค้างจ่าย', accounts: { expense: ids.pay } })).id;
    ok(await call('POST', '/api/v1/other-expense-docs', { doc_type_id: await typeOf('OE'), doc_date: '2026-12-20', party_id: ids.sup, price_type: '0', vat_rate: 0, lines: [{ item_id: code, amount: 1000 }],
      wht: [{ form_type: 'S53', income_type: 'ค่านายหน้า', rate: 3, paid_amount: 1000, tax_amount: 30 }] }));
    o = ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31'));
    expect(o.rows.find((x: { code: string }) => x.code === 'S2')).toMatchObject({ paid_voucher: '1000.00', outstanding: '840.00' });
    expect(o.total).toBe('840.00');
    // รายงาน 7.8 ค้างจ่าย · 7.7 ตามพนักงานขาย
    const r78 = await rpt('7.8', { as_of: '2026-12-31' });
    expect(r78.rows.at(-1).c).toMatchObject({ accrued: '2040.00', paid_payroll: '200.00', paid_voucher: '1000.00', outstanding: '840.00' });
    const r77 = await rpt('7.7', { date_from: '2026-11-01', date_to: '2026-12-31', detail: true });
    expect(r77.rows.at(-1).c).toMatchObject({ commission: '2040.00', accrued: '2040.00' });
    expect(r77.rows.filter((x: { t?: string }) => x.t === 'detail')).toHaveLength(5);
    // ยกเลิกรอบ: รอบที่ทำหลังต้องยกเลิกก่อน · ค่าคอมฯ ที่จ่ายผ่านเงินเดือนแล้วยกเลิกไม่ได้
    expect((await call('POST', `/api/v1/commission/runs/${ids.run1}/cancel`, { reason: 'ทดสอบ' })).body.error.message).toMatch(/ยกเลิกรอบ CM69120001 ที่ทำหลังรอบนี้ก่อน/);
    expect((await call('POST', `/api/v1/commission/runs/${ids.run2}/cancel`, { reason: 'ทดสอบ' })).body.error.message).toMatch(/จ่ายค่าคอมฯ ของ S1 ไปแล้ว/);
    ok(await call('POST', `/api/v1/pay/runs/${run}/cancel`, { reason: 'ทดสอบยกเลิกค่าคอม' }));
    expect((await call('DELETE', `/api/v1/commission/runs/${ids.run2}`, { reason: 'x' })).body.error.message).toMatch(/ยกเลิกรอบ CM69120001 ก่อน/);
    ok(await call('POST', `/api/v1/commission/runs/${ids.run2}/cancel`, { reason: 'ทดสอบ' }));
    const j2 = ok(await call('GET', `/api/v1/commission/runs/${ids.run2}`));
    expect(j2.status).toBe('C');
    expect((await preview('2026-12-01', '2026-12-31')).people.map((x: { code: string }) => x.code)).toEqual(['S1']);
    ok(await call('DELETE', `/api/v1/commission/runs/${ids.run2}`, { reason: 'ลบรอบทดสอบ' }));
    expect((await call('GET', `/api/v1/commission/runs/${ids.run2}`)).status).toBe(404);
  });

  it('HANDOFF 254 phase 2: salesperson linked to a WTS-HR employee code; WTS-HR pulls outstanding commission and its payroll journal clears it', async () => {
    // S1 ค้างจ่าย 100 (รอบ พ.ย.) · S2 ตัวแทน 840
    const s1 = { code: 'S1', name: 'สมชาย พนักงาน', commission_rate: 2, salesperson_kind: 'E', employee_id: ids.emp };
    ok(await call('PUT', `/api/v1/salespersons/${ids.s1}`, { ...s1, hr_employee_code: ' hr01 ' }));
    expect(ok(await call('GET', `/api/v1/salespersons/${ids.s1}`)).hr_employee_code).toBe('HR01');
    expect((await call('POST', '/api/v1/salespersons', { code: 'S3', name: 'ซ้ำรหัส HR', hr_employee_code: 'HR01' })).body.error.message).toMatch(/รหัสพนักงาน WTS-HR HR01 ผูกกับพนักงานขาย S1/);
    // ตัวแทนภายนอกไม่เก็บรหัส WTS-HR
    ok(await call('PUT', `/api/v1/salespersons/${ids.s2}`, { code: 'S2', name: 'ตัวแทน บริษัท', salesperson_kind: 'C', supplier_id: ids.sup, commission_scheme_id: ids.sch, hr_employee_code: 'HR02' }));
    expect(ok(await call('GET', `/api/v1/salespersons/${ids.s2}`)).hr_employee_code).toBeNull();
    ok(await call('PUT', '/api/v1/company/payroll-source', { source: 'wts-sop' }));
    const me = (await call('GET', '/api/v1/auth/me')).body;
    const key = (await call('POST', '/api/v1/api-keys', { name: 'WTS-HR', user_id: me.user.id })).body.key as string;
    const H = (ref: string, version = '1') => ({ authorization: `Bearer ${key}`, 'x-source-system': 'wts-sop', 'x-source-ref': ref, 'x-source-version': version });
    const pull = async (q: string) => { const r = await app.inject({ method: 'GET', url: `/api/v1/hr/commission?${q}`, headers: { authorization: `Bearer ${key}` } }); return { status: r.statusCode, body: JSON.parse(r.body) }; };
    const send = async (body: unknown, ref: string, version = '1') => { const r = await app.inject({ method: 'POST', url: '/api/v1/gl/journals', payload: body as object, headers: H(ref, version) }); return { status: r.statusCode, body: JSON.parse(r.body) }; };
    let p = await pull('as_of=2026-12-31');
    expect(p.status).toBe(200);
    expect(p.body).toEqual({ as_of: '2026-12-31', payable_account_no: '2131-03', payable_account_name: expect.any(String), rows: [{ hr_employee_code: 'HR01', salesperson_code: 'S1', name: 'สมชาย พนักงาน', outstanding: '100.00' }] });
    const book = (await call('GET', '/api/v1/gl/books')).body[0].id;
    const chart = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
    const acc = (n: string) => chart.find((x) => x.account_no === n)!.id;
    const jv = (com: string, sent: unknown) => ({ journal_book_id: book, voucher_date: '2026-12-31', description: 'เงินเดือนจาก WTS-HR', commission: sent,
      lines: [{ account_id: acc('5300-01'), debit: '1000.00' }, { account_id: ids.pay, debit: com }, { account_id: acc('1111-01'), credit: d(com).plus(1000).toFixed(2) }] });
    const REF = 'sop:CMA:2026-12';
    // ผิด: รหัสที่ไม่ได้ผูก · เกินยอดค้างจ่าย · ยอดไม่เท่าเดบิตบัญชีค้างจ่าย — ไม่มีอะไรถูกบันทึก
    expect((await send(jv('100.00', [{ hr_employee_code: 'HR09', amount: '100.00' }]), REF)).body.error.message).toMatch(/รหัสพนักงาน HR09 ยังไม่ได้ผูกกับพนักงานขาย/);
    expect((await send(jv('150.00', [{ hr_employee_code: 'HR01', amount: '150.00' }]), REF)).body.error.message).toMatch(/เกินยอดค้างจ่ายใน Buddy ณ 31\/12\/2569 ซึ่งเหลือ 100\.00/);
    expect((await send(jv('60.00', [{ hr_employee_code: 'hr01', amount: '40.00' }]), REF)).body.error.message).toMatch(/รวม 40\.00 ไม่เท่ากับยอดเดบิตบัญชีค่าคอมมิชชั่นค้างจ่ายในใบสำคัญ 60\.00/);
    expect((await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal WHERE source_ref = ${REF}`.execute(database.db)).rows[0]!.n).toBe(0);
    // ถูก: จ่าย 60 → ค้าง 40 · ดึงซ้ำโดยไม่นับใบสำคัญเดือนนี้ = เห็น 100 เท่าเดิม
    const r1 = await send(jv('60.00', [{ hr_employee_code: 'hr01', amount: '60.00' }]), REF);
    expect(r1.status).toBe(201);
    p = await pull('as_of=2026-12-31');
    expect(p.body.rows).toEqual([expect.objectContaining({ hr_employee_code: 'HR01', outstanding: '40.00' })]);
    expect((await pull(`as_of=2026-12-31&exclude_ref=${REF}`)).body.rows).toEqual([expect.objectContaining({ outstanding: '100.00' })]);
    let o = ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31'));
    expect(o.rows.find((x: { code: string }) => x.code === 'S1')).toMatchObject({ paid_payroll: '60.00', outstanding: '40.00' });
    // ส่งซ้ำรุ่นเดิม = ไม่ลงซ้ำ · รุ่นใหม่จ่ายครบ 100 = แทนของเดิม
    expect((await send(jv('60.00', [{ hr_employee_code: 'HR01', amount: '60.00' }]), REF)).body.duplicate).toBe(true);
    expect((await send(jv('100.00', [{ hr_employee_code: 'HR01', amount: '100.00' }]), REF, '2')).status).toBe(200);
    expect((await pull('as_of=2026-12-31')).body.rows).toEqual([]);
    // รอบค่าคอมฯ ที่ WTS-HR จ่ายแล้วยกเลิกไม่ได้ · ยกเลิกใบสำคัญเงินเดือน = กลับมาค้างจ่าย
    expect((await call('POST', `/api/v1/commission/runs/${ids.run1}/cancel`, { reason: 'ทดสอบ' })).body.error.message).toMatch(/จ่ายค่าคอมฯ ของ S1 ไปแล้ว/);
    // ยกเลิกจากหน้าจอ Buddy ไม่ได้ (WTS-HR จะไม่รู้แล้วจ่ายซ้ำ) — ยกเลิกได้เฉพาะคำขอจาก WTS-HR
    const ui = await call('POST', `/api/v1/gl/journals/${r1.body.id}/cancel`, { reason: 'ทดสอบ' });
    expect([ui.status, ui.body.error.message]).toEqual([409, expect.stringMatching(/ใบสำคัญเงินเดือนนี้จ่ายค่าคอมฯ ของ S1 แล้ว .*แก้ที่ WTS-HR/)]);
    const c = await app.inject({ method: 'POST', url: `/api/v1/gl/journals/${r1.body.id}/cancel`, payload: { reason: 'ทดสอบ' }, headers: H(REF) });
    expect(c.statusCode).toBe(200);
    o = ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31'));
    expect(o.rows.find((x: { code: string }) => x.code === 'S1')).toMatchObject({ paid_payroll: '0.00', outstanding: '100.00' });
    ok(await call('PUT', '/api/v1/company/payroll-source', { source: 'buddy' }));
  });

  it('other company and other customer cannot see or change anything', async () => {
    const tryAll = async () => [
      (await call('GET', `/api/v1/commission/runs/${ids.run1}`)).status,
      (await call('POST', `/api/v1/commission/runs/${ids.run1}/cancel`, { reason: 'x' })).status,
      (await call('DELETE', `/api/v1/commission/runs/${ids.run1}`, { reason: 'x' })).status,
      (await call('GET', `/api/v1/commission/schemes/${ids.sch}`)).status,
      (await call('PUT', `/api/v1/commission/schemes/${ids.sch}`, { code: 'X', name: 'X' })).status,
      (await call('DELETE', `/api/v1/commission/schemes/${ids.sch}`)).status,
    ];
    await select('B');
    expect(await tryAll()).toEqual(Array(6).fill(404));
    expect(ok(await call('GET', '/api/v1/commission/runs'))).toEqual([]);
    expect(ok(await call('GET', '/api/v1/commission/schemes'))).toEqual([]);
    // WTS-HR (HANDOFF 254): บริษัท B ไม่เห็นค่าคอมฯ ค้างจ่ายของ A
    expect(ok(await call('GET', '/api/v1/hr/commission?as_of=2026-12-31')).rows).toEqual([]);
    expect((await preview('2026-01-01', '2026-12-31')).people).toEqual([]);
    expect(ok(await call('GET', '/api/v1/commission/outstanding?as_of=2026-12-31')).rows).toEqual([]);
    const platform = cookie;
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'CUSTC', name: 'ลูกค้า C', admin_username: 'c.admin', admin_name: 'ผู้ดูแล C', admin_password: 'passC1234' })).status).toBe(200);
    cookie = '';
    expect((await call('POST', '/api/v1/auth/login', { username: 'c.admin', password: 'passC1234' })).status).toBe(200);
    const cx = ok(await call('POST', '/api/v1/companies', { code: 'CX-1', name_th: 'บริษัท ซี จำกัด', fiscal_start: '2026-01-01', chart: 'th_en' })).id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co.A })).status).not.toBe(200);
    expect((await call('POST', '/api/v1/auth/select', { company_id: cx, work_date: '2026-12-31' })).status).toBe(200);
    expect(await tryAll()).toEqual(Array(6).fill(404));
    expect(ok(await call('GET', '/api/v1/commission/runs'))).toEqual([]);
    cookie = platform;
    await select('A');
    expect(ok(await call('GET', `/api/v1/commission/runs/${ids.run1}`)).status).toBe('N');
  });
});
