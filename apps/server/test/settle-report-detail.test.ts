/**
 * HANDOFF 217: รายงานรับชำระหนี้ 1.9 / จ่ายชำระหนี้ 2.9 แสดงรายละเอียด (เจ้าของ 30/11/2569
 * "ขอแสดงรายละเอียดการรับ หรือจ่ายชำระมากกว่านี้ ที่มีเช่น Invoice เดิม ตัดชำระไปเท่าไหร่ ชำระแบบไหนบ้าง คงค้างเท่าไหร่")
 * ตัวเลข (คำนวณมือ):
 *  ลูกหนี้: IV 10,000 + VAT 7% = 10,700 (1 มี.ค.)
 *   RE1 (5 มี.ค.) ตัด 6,000 = เงินสด 1,000 + โอน 5,000 → ชำระก่อนหน้า 0 · คงค้าง 4,700 · คงค้างรวมลูกค้า 4,700
 *   REX (7 มี.ค.) ตัด 2,000 เงินสด → ยกเลิก (ไม่นับเป็นชำระก่อนหน้า)
 *   RE2 (10 มี.ค.) ตัด 4,700 = เช็ค 4,559 + ภาษีถูกหัก 141 → ชำระก่อนหน้า 6,000 · คงค้าง 0 · คงค้างรวม 0
 *  เจ้าหนี้: RR 5,000 + VAT 7% = 5,350 (2 มี.ค.)
 *   PS1 (6 มี.ค.) จ่าย 3,000 โอน · PSX (8 มี.ค.) 1,000 เงินสด ยกเลิก · PS2 (12 มี.ค.) จ่าย 2,350 = เช็ค 2,300 + ภาษีหัก ณ ที่จ่าย 50 (ภ.ง.ด.53)
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { openDatabase, type Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { taxIdCheckDigit } from '@buddy/core';

const tid = (n: number) => { const b = `0105563${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const ok = (r: Res) => { expect([r.status, r.body?.error?.message]).toEqual([r.status < 300 ? r.status : 200, undefined]); return r.body; };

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

type Row = { t?: string; c: Record<string, string | number | null>; muted?: boolean; bad?: boolean; sub?: { title: string; columns: Array<{ key: string; label: string }>; rows: Row[] } };
type Rpt = { rows: Row[]; columns: Array<{ key: string; label: string }> };
const subOf = (r: Rpt, docNo: string | undefined, title: string) => {
  const i = r.rows.findIndex((x) => !x.t && x.c.no === docNo);
  expect(i).toBeGreaterThanOrEqual(0);
  for (let k = i + 1; k < r.rows.length && r.rows[k]!.t === 'detail'; k++) if (r.rows[k]!.sub?.title === title) return r.rows[k]!.sub!;
  throw new Error(`no ${title} under ${docNo}`);
};
const main = (r: Rpt, docNo: string | undefined) => r.rows.find((x) => !x.t && x.c.no === docNo)!;

describe('HANDOFF 217: receipt/payment registers show settled bills, earlier payments, outstanding and how it was paid', () => {
  const co: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const no: Record<string, string> = {};
  const select = (c: string) => call('POST', '/api/v1/auth/select', { company_id: co[c] });
  const typeOf = async (cls: string) => (await call('GET', `/api/v1/trade-defaults/${cls}`)).body.types[0].id as string;
  const run = async (code: string, params: Record<string, unknown>) => ok(await call('POST', `/api/v1/rpt/${code}/run`, { params })) as Rpt;

  it('sets up two companies; company A has a bank account and receipt/payment methods', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    for (const c of ['A', 'B']) co[c] = ok(await call('POST', '/api/v1/companies', { code: `SRD${c}`, name_th: `บริษัท ทดสอบรับชำระ ${c} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' })).id;
    for (const c of ['B', 'A']) {
      await select(c);
      const unit = ((await call('GET', '/api/v1/lookups?types=UNIT')).body.UNIT as Array<{ id: string }> | undefined)?.[0]?.id ?? ok(await call('POST', '/api/v1/data-tables/20/rows', { name_th: 'ครั้ง', rate: 1 })).id;
      const chart = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string }>;
      const acc = (n: string) => chart.find((x) => x.account_no === n)!.id;
      ids[`svc${c}`] = ok(await call('POST', '/api/v1/services', { base_unit_id: unit, code: `90-T217-00000${c === 'A' ? 1 : 2}`, name_th: 'ค่าบริการทดสอบ', vat_code: '1', accounts: { revenue: acc('4100-11') } })).id;
      ids[`cus${c}`] = ok(await call('POST', '/api/v1/customers', { code: `C217${c}`, name: `ลูกค้าทดสอบ ${c}`, tax_id: tid(c === 'A' ? 1 : 2) })).id;
      ids[`sup${c}`] = ok(await call('POST', '/api/v1/suppliers', { code: `S217${c}`, name: `ผู้จำหน่ายทดสอบ ${c}`, tax_id: tid(c === 'A' ? 3 : 4) })).id;
    }
    const leaf = ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean }>).filter((x) => !x.is_control && /^11/.test(x.account_no));
    const bank = (await sql<{ id: string }>`INSERT INTO md_bank (company_id, code, name_th, short_th) VALUES (${co.A}, 'TB', 'ธนาคารทดสอบ', 'ธ.ทดสอบ') RETURNING id`.execute(database.db)).rows[0]!.id;
    ids.bank = bank;
    const ba = ok(await call('POST', '/api/v1/bank-accounts', { code: 'S1', name: 'ออมทรัพย์ ธ.ทดสอบ', bank_id: bank, account_number: '111-2-33333', account_kind: 'S', gl_account_id: leaf[0]!.id, opening_balance: '0', opening_date: '2026-01-01' })).id;
    ok(await call('PUT', '/api/v1/payment-methods/R', { rows: [
      { seq: '01', code: 'QR', name_th: 'เช็ครับ', kind: 'CHEQUE', creates_cheque: true, gl_account_id: leaf[1]!.id },
      { seq: '02', code: 'TR', name_th: 'เงินโอนเข้าบัญชี', kind: 'TRANSFER', bank_account_id: ba },
    ] }));
    ok(await call('PUT', '/api/v1/payment-methods/P', { rows: [
      { seq: '01', code: 'QP', name_th: 'เช็คจ่าย', kind: 'CHEQUE', creates_cheque: true, bank_account_id: ba, gl_account_id: leaf[0]!.id },
      { seq: '02', code: 'TP', name_th: 'โอนจ่าย', kind: 'TRANSFER', bank_account_id: ba },
    ] }));
    const m = async (dir: string) => Object.fromEntries(((await call('GET', `/api/v1/payment-methods/${dir}`)).body as Array<{ code: string; id: string }>).map((x) => [x.code, x.id]));
    Object.assign(ids, Object.fromEntries(Object.entries({ ...(await m('R')), ...(await m('P')) }).map(([k, v]) => [`m${k}`, v])));
  });

  it('AR: one invoice paid by two receipts (cash + transfer, then cheque + WHT) with a cancelled receipt between', async () => {
    const iv = ok(await call('POST', '/api/v1/sales-invoices', { doc_type_id: await typeOf('IV'), doc_date: '2026-03-01', party_id: ids.cusA, price_type: '2', vat_rate: 7, credit_days: 30, lines: [{ item_id: ids.svcA, qty: 1, unit_price: 10000 }] }));
    expect(iv.net_amount).toBe('10700.00');
    ids.iv = iv.id; no.iv = iv.doc_no;
    const re = (date: string, amount: string, extra: Record<string, unknown>) => call('POST', '/api/v1/ar-receipts', { doc_type_id: ids.reType, doc_date: date, party_id: ids.cusA, settlements: [{ invoice_header_id: ids.iv, amount }], ...extra });
    ids.reType = await typeOf('RE');
    const r1 = ok(await re('2026-03-05', '6000', { cash_amount: '1000', payments: [{ payment_method_id: ids.mTR, amount: '5000', reference_no: 'TRF0305' }] }));
    const rx = ok(await re('2026-03-07', '2000', {}));
    ok(await call('POST', `/api/v1/ar-receipts/${rx.id}/cancel`, { reason: 'รับผิดใบ' }));
    const r2 = ok(await re('2026-03-10', '4700', { cash_amount: '0', wht_amount: '141', payments: [{ payment_method_id: ids.mQR, amount: '4559', reference_no: '7654321', cheque_date: '2026-03-15', bank_id: ids.bank }] }));
    ok(await call('PUT', `/api/v1/docs/doc/${r2.id}/wht-cert`, { cert_no: 'WHT-217-01', cert_date: '2026-03-10' }));
    Object.assign(no, { r1: r1.doc_no, rx: rx.doc_no, r2: r2.doc_no });

    const r = await run('1.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(r.columns.map((c) => c.key)).toContain('bal');
    expect(r.rows.filter((x) => !x.t).map((x) => x.c.no)).toEqual([no.r1, no.r2]);
    // คงค้างรวมของลูกค้าหลังแต่ละใบ (ตรง 1.A ณ วันที่เดียวกัน)
    expect([main(r, no.r1).c.bal, main(r, no.r2).c.bal]).toEqual(['4700.00', '0.00']);
    for (const [d, v] of [['2026-03-05', '4700.00'], ['2026-03-10', '0.00']] as const) {
      const a = await run('1.A.1', { as_of: d, customer_from: 'C217A', customer_to: 'C217A' });
      expect(a.rows.at(-1)!.c.out).toBe(v);
    }
    const cut1 = subOf(r, no.r1, 'ตัดหนี้'), cut2 = subOf(r, no.r2, 'ตัดหนี้');
    expect(cut1.columns.map((c) => c.label)).toEqual(['ประเภท', 'เลขที่', 'วันที่', 'ครบกำหนด', 'ยอดตามใบ', 'ชำระก่อนหน้า', 'ตัดชำระครั้งนี้', 'คงค้างหลังรับชำระ']);
    expect(cut1.rows[0]!.c).toMatchObject({ kind: 'ใบกำกับ', no: no.iv, date: '2026-03-01', due: '2026-03-31', total: '10700.00', prior: '0.00', this: '6000.00', after: '4700.00' });
    // ใบที่ยกเลิก (REX 2,000) ไม่นับเป็นชำระก่อนหน้า
    expect(cut2.rows[0]!.c).toMatchObject({ no: no.iv, total: '10700.00', prior: '6000.00', this: '4700.00', after: '0.00' });
    expect(cut2.rows.find((x) => x.t === 'sub')!.c.this).toBe('4700.00');
    const pay1 = subOf(r, no.r1, 'รับชำระโดย'), pay2 = subOf(r, no.r2, 'รับชำระโดย');
    expect(pay1.rows.map((x) => `${x.c.method}|${x.c.detail ?? ''}|${x.c.amount}`)).toEqual(['เงินสด||1000.00', 'เงินโอนเข้าบัญชี|บัญชี S1 ออมทรัพย์ ธ.ทดสอบ · อ้างอิง TRF0305|5000.00', 'รวม||6000.00']);
    expect(pay2.rows.map((x) => `${x.c.method}|${x.c.detail ?? ''}|${x.c.amount}`)).toEqual(['เช็ครับ|เช็คเลขที่ 7654321 · ธ.ทดสอบ · ลงวันที่ 15/03/2569|4559.00', 'ภาษีหัก ณ ที่จ่าย|หนังสือรับรองเลขที่ WHT-217-01|141.00', 'รวม||4700.00']);
    expect([...pay1.rows, ...pay2.rows].some((x) => x.bad)).toBe(false);
    // สรุปท้ายรายงาน: ตามวิธีชำระ + ยอดตัดหนี้
    const sum = r.rows.at(-1)!.sub!;
    expect(r.rows.at(-2)!.t).toBe('total');
    expect(sum.rows.map((x) => `${x.c.method}|${x.c.detail ?? ''}|${x.c.amount}`)).toEqual(['เงินสด||1000.00', 'เงินโอนเข้าบัญชี|S1 ออมทรัพย์ ธ.ทดสอบ|5000.00', 'เช็ค||4559.00', 'ภาษีหัก ณ ที่จ่าย||141.00',
      'รวมวิธีชำระ||10700.00', 'ตัดหนี้ใบกำกับ/ใบเพิ่มหนี้||10700.00', 'รวมตัดหนี้||10700.00']);

    // รวมเอกสารที่ยกเลิก: แสดงตัวจาง ไม่มีคงค้างรวม ไม่เข้ายอด/สรุป · ชำระก่อนหน้าของ RE2 ยังเป็น 6,000
    const rc = await run('1.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true, cancelled: true });
    expect(main(rc, no.rx)).toMatchObject({ muted: true, c: { bal: null } });
    expect(subOf(rc, no.rx, 'ตัดหนี้').rows[0]!.c).toMatchObject({ prior: '6000.00', this: '2000.00', after: '4700.00' });
    expect(subOf(rc, no.r2, 'ตัดหนี้').rows[0]!.c.prior).toBe('6000.00');
    expect(subOf(rc, no.rx, 'รับชำระโดย').rows.some((x) => x.bad)).toBe(false);
    expect(rc.rows.at(-1)!.sub!.rows.find((x) => x.c.method === 'รวมตัดหนี้')!.c.amount).toBe('10700.00');

    // ไม่ติ๊กรายละเอียด: ไม่มีตารางย่อยใต้ใบ แต่ยังมีคงค้างรวม + สรุปท้ายรายงาน
    const plain = await run('1.9.1', { date_from: '2026-03-01', date_to: '2026-03-31', detail: false });
    expect(plain.rows.filter((x) => x.sub).map((x) => x.sub!.title)).toEqual(['สรุปตามวิธีรับชำระ — ทั้งรายงาน']);
    expect(main(plain, no.r1).c.bal).toBe('4700.00');
    // แยกตามลูกค้า: สรุปท้ายกลุ่ม
    const g = await run('1.9.3', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(g.rows.filter((x) => x.sub?.title.startsWith('สรุปตามวิธีรับชำระ')).map((x) => x.sub!.title)).toEqual(['สรุปตามวิธีรับชำระ — C217A ลูกค้าทดสอบ A', 'สรุปตามวิธีรับชำระ — ทั้งรายงาน']);
  });

  it('a receipt whose methods do not add up shows the gap in red', async () => {
    const iv = ok(await call('POST', '/api/v1/sales-invoices', { doc_type_id: await typeOf('IV'), doc_date: '2026-04-01', party_id: ids.cusA, price_type: '0', vat_rate: 0, lines: [{ item_id: ids.svcA, qty: 1, unit_price: 500 }] }));
    const re = ok(await call('POST', '/api/v1/ar-receipts', { doc_type_id: ids.reType, doc_date: '2026-04-02', party_id: ids.cusA, settlements: [{ invoice_header_id: iv.id, amount: '500' }] }));
    // ข้อมูลเสีย (เช่น ย้ายมาไม่ครบ): เงินสดในหัวเอกสารเหลือ 400
    await sql`UPDATE doc_header SET cash_amount = 400 WHERE id = ${re.id}`.execute(database.db);
    const r = await run('1.9.1', { doc_no_from: re.doc_no, doc_no_to: re.doc_no, detail: true });
    const gap = subOf(r, re.doc_no, 'รับชำระโดย').rows.find((x) => x.bad)!;
    expect(gap.c).toMatchObject({ method: 'ผลต่าง', amount: '100.00' });
    expect(String(gap.c.detail)).toMatch(/ไม่ตรงยอดรับชำระ ผลต่าง 100\.00/);
    expect(r.rows.at(-1)!.sub!.rows.some((x) => x.bad)).toBe(true);
    await sql`UPDATE doc_header SET cash_amount = 500 WHERE id = ${re.id}`.execute(database.db);
    ok(await call('POST', `/api/v1/ar-receipts/${re.id}/cancel`, { reason: 'ล้างข้อมูลทดสอบ' }));
  });

  it('AP: the same for supplier payments (2.9.x) — transfer, then cheque + WHT certificate, cancelled one ignored', async () => {
    const rr = ok(await call('POST', '/api/v1/purchase-invoices', { doc_type_id: await typeOf('RR'), doc_date: '2026-03-02', party_id: ids.supA, price_type: '2', vat_rate: 7, credit_days: 30, lines: [{ item_id: ids.svcA, qty: 1, unit_price: 5000 }] }));
    expect(rr.net_amount).toBe('5350.00');
    const psType = await typeOf('PS');
    const ps = (date: string, amount: string, extra: Record<string, unknown>) => call('POST', '/api/v1/ap-payments', { doc_type_id: psType, doc_date: date, party_id: ids.supA, settlements: [{ invoice_header_id: rr.id, amount }], ...extra });
    const p1 = ok(await ps('2026-03-06', '3000', { cash_amount: '0', payments: [{ payment_method_id: ids.mTP, amount: '3000', reference_no: 'OUT0306' }] }));
    const px = ok(await ps('2026-03-08', '1000', {}));
    ok(await call('POST', `/api/v1/ap-payments/${px.id}/cancel`, { reason: 'จ่ายผิดใบ' }));
    const p2 = ok(await ps('2026-03-12', '2350', { cash_amount: '0', payments: [{ payment_method_id: ids.mQP, amount: '2300', reference_no: 'CQ-0001', cheque_date: '2026-03-12' }],
      wht: [{ form_type: 'S53', income_type: 'ค่าบริการ', rate: 1, paid_amount: 5000, tax_amount: 50, certificate_no: 'P53-217' }] }));
    const r = await run('2.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(r.rows.filter((x) => !x.t).map((x) => x.c.no)).toEqual([p1.doc_no, p2.doc_no]);
    expect(r.columns.find((c) => c.key === 'bal')!.label).toBe('คงค้างรวมหลังจ่ายชำระ');
    expect([main(r, p1.doc_no).c.bal, main(r, p2.doc_no).c.bal]).toEqual(['2350.00', '0.00']);
    expect((await run('2.A.1', { as_of: '2026-03-06', supplier_from: 'S217A', supplier_to: 'S217A' })).rows.at(-1)!.c.out).toBe('2350.00');
    const c1 = subOf(r, p1.doc_no, 'ตัดหนี้'), c2 = subOf(r, p2.doc_no, 'ตัดหนี้');
    expect(c1.columns.at(-1)!.label).toBe('คงค้างหลังจ่ายชำระ');
    expect(c1.rows[0]!.c).toMatchObject({ kind: 'ใบรับสินค้า', no: rr.doc_no, total: '5350.00', prior: '0.00', this: '3000.00', after: '2350.00' });
    expect(c2.rows[0]!.c).toMatchObject({ prior: '3000.00', this: '2350.00', after: '0.00' });
    const pay2 = subOf(r, p2.doc_no, 'จ่ายชำระโดย');
    expect(pay2.rows.map((x) => `${x.c.method}|${x.c.detail ?? ''}|${x.c.amount}`)).toEqual(['เช็คจ่าย|เช็คเลขที่ CQ-0001 · ลงวันที่ 12/03/2569 · บัญชี S1 ออมทรัพย์ ธ.ทดสอบ|2300.00', 'ภาษีหัก ณ ที่จ่าย|หนังสือรับรองเลขที่ P53-217|50.00', 'รวม||2350.00']);
    expect(subOf(r, p1.doc_no, 'จ่ายชำระโดย').rows[0]!.c).toMatchObject({ method: 'โอนจ่าย', amount: '3000.00' });
    expect(r.rows.at(-1)!.sub!.title).toBe('สรุปตามวิธีจ่ายชำระ — ทั้งรายงาน');
  });

  it('another company never sees these receipts/payments, and their bills do not change our balances', async () => {
    await select('B');
    const iv = ok(await call('POST', '/api/v1/sales-invoices', { doc_type_id: await typeOf('IV'), doc_date: '2026-03-01', party_id: ids.cusB, price_type: '0', vat_rate: 0, lines: [{ item_id: ids.svcB, qty: 1, unit_price: 999 }] }));
    const reB = ok(await call('POST', '/api/v1/ar-receipts', { doc_type_id: await typeOf('RE'), doc_date: '2026-03-05', party_id: ids.cusB, settlements: [{ invoice_header_id: iv.id, amount: '999' }] }));
    const rb = await run('1.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    const txt = JSON.stringify(rb);
    expect(txt).not.toContain('C217A');
    expect(txt).not.toContain('TRF0305');
    expect(rb.rows.filter((x) => !x.t).map((x) => x.c.party)).toEqual(['C217B ลูกค้าทดสอบ B']);
    expect(subOf(rb, reB.doc_no, 'ตัดหนี้').rows[0]!.c).toMatchObject({ total: '999.00', prior: '0.00', after: '0.00' });
    expect(JSON.stringify(await run('2.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true }))).not.toContain('S217A');
    await select('A');
    const ra = await run('1.9.2', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(JSON.stringify(ra)).not.toContain('C217B');
    expect(main(ra, no.r1).c.bal).toBe('4700.00');
  });
});
