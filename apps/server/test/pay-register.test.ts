/**
 * เจ้าของ 15/12/2569 (ภาพรายงาน 1.2.2 ขายเงินสด): "รายงานขายสด ควรต้องแสดงรายละเอียดการรับชำระด้วยว่า ชำระเป็นเงินสด หรือโอน หรือวิธีอื่น"
 * ทะเบียนเอกสารที่รับ/จ่ายเงินในตัว (ขาย/ซื้อเงินสด มัดจำ รายได้/ค่าใช้จ่ายอื่น) มีช่องเงินตามวิธีชำระ + รับชำระโดย + สรุปตามวิธีชำระท้ายรายงาน
 * ตัวเลข (คำนวณมือ):
 *  HS1 (2 มี.ค.) 640 รวม VAT = เงินสด 575 + โอน 65 (อ้างอิง TRF1)
 *  HS2 (3 มี.ค.) 300 รวม VAT = โอน 300
 *  HS3 (4 มี.ค.) 100 เงินสด → ยกเลิก (ไม่เข้ายอด)
 *  HS4 (5 มี.ค.) 1,000 = เงินสด 500 + เช็ค 500 → ช่องเช็คขึ้นเฉพาะช่วงที่มีเช็ค
 *  รวม (ไม่นับใบยกเลิก): 1,940 = เงินสด 1,075 + โอน 365 + เช็ค 500
 *  HP1 (2 มี.ค.) ซื้อเงินสด 535 = โอนจ่าย 535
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

type Row = { t?: string; c: Record<string, string | number | null>; muted?: boolean; bad?: boolean; sub?: { title: string; rows: Row[] } };
type Rpt = { rows: Row[]; columns: Array<{ key: string; label: string }> };
const main = (r: Rpt, docNo: string | undefined) => r.rows.find((x) => !x.t && x.c.no === docNo)!;

describe('cash sale / cash purchase registers show how each document was paid', () => {
  const ids: Record<string, string> = {};
  const no: Record<string, string> = {};
  const typeOf = async (cls: string) => (await call('GET', `/api/v1/trade-defaults/${cls}`)).body.types[0].id as string;
  const run = async (code: string, params: Record<string, unknown>) => ok(await call('POST', `/api/v1/rpt/${code}/run`, { params })) as Rpt;

  it('sets up a company with cash, transfer and cheque receipt methods', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    const co = ok(await call('POST', '/api/v1/companies', { code: 'PAYREG', name_th: 'บริษัท ทดสอบทะเบียนรับเงิน จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).id;
    ok(await call('POST', '/api/v1/auth/select', { company_id: co }));
    const unit = ((await call('GET', '/api/v1/lookups?types=UNIT')).body.UNIT as Array<{ id: string }> | undefined)?.[0]?.id ?? ok(await call('POST', '/api/v1/data-tables/20/rows', { name_th: 'ครั้ง', rate: 1 })).id;
    const chart = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_no: string; is_control: boolean }>;
    const acc = (n: string) => chart.find((x) => x.account_no === n)!.id;
    ids.svc = ok(await call('POST', '/api/v1/services', { base_unit_id: unit, code: '90-PAYR-000001', name_th: 'อาหารและเครื่องดื่ม', vat_code: '1', accounts: { revenue: acc('4100-11') } })).id;
    ids.cus = ok(await call('POST', '/api/v1/customers', { code: 'CASH', name: 'ลูกค้าทั่วไป (เงินสด)', tax_id: tid(11) })).id;
    ids.sup = ok(await call('POST', '/api/v1/suppliers', { code: 'S-PAY', name: 'ร้านวัตถุดิบ', tax_id: tid(12) })).id;
    const leaf = chart.filter((x) => !x.is_control && /^11/.test(x.account_no));
    const bank = (await sql<{ id: string }>`INSERT INTO md_bank (company_id, code, name_th, short_th) VALUES (${co}, 'TB', 'ธนาคารทดสอบ', 'ธ.ทดสอบ') RETURNING id`.execute(database.db)).rows[0]!.id;
    ids.bank = bank;
    const ba = ok(await call('POST', '/api/v1/bank-accounts', { code: 'KB', name: 'ออมทรัพย์ ธ.ทดสอบ', bank_id: bank, account_number: '111-2-33333', account_kind: 'S', gl_account_id: leaf[0]!.id, opening_balance: '0', opening_date: '2026-01-01' })).id;
    ok(await call('PUT', '/api/v1/payment-methods/R', { rows: [
      { seq: '01', code: '03', name_th: 'เงินสดในมือ', kind: 'CASH', gl_account_id: leaf[1]!.id },
      { seq: '02', code: 'KB', name_th: 'บัญชีธนาคารทดสอบ', kind: 'TRANSFER', bank_account_id: ba },
      { seq: '03', code: 'QR', name_th: 'เช็ครับ', kind: 'CHEQUE', creates_cheque: true, gl_account_id: leaf[2]!.id },
    ] }));
    ok(await call('PUT', '/api/v1/payment-methods/P', { rows: [{ seq: '01', code: 'TP', name_th: 'โอนจ่าย', kind: 'TRANSFER', bank_account_id: ba }] }));
    const m = async (dir: string) => Object.fromEntries(((await call('GET', `/api/v1/payment-methods/${dir}`)).body as Array<{ code: string; id: string }>).map((x) => [x.code, x.id]));
    Object.assign(ids, Object.fromEntries(Object.entries(await m('R')).map(([k, v]) => [`m${k}`, v])), { mTP: (await m('P')).TP! });
  });

  it('1.2 cash sales: cash and transfer columns, paid-by reference, totals and a summary by method', async () => {
    const hsType = await typeOf('HS');
    const hs = async (date: string, amount: string, payments: Array<{ payment_method_id: string; amount: string; reference_no?: string; cheque_date?: string; bank_id?: string }>) =>
      ok(await call('POST', '/api/v1/cash-sales', { doc_type_id: hsType, doc_date: date, party_id: ids.cus, price_type: '1', vat_rate: 7, lines: [{ item_id: ids.svc, qty: 1, unit_price: amount }], payments }));
    const h1 = await hs('2026-03-02', '640', [{ payment_method_id: ids.m03!, amount: '575' }, { payment_method_id: ids.mKB!, amount: '65', reference_no: 'TRF1' }]);
    const h2 = await hs('2026-03-03', '300', [{ payment_method_id: ids.mKB!, amount: '300' }]);
    const h3 = await hs('2026-03-04', '100', [{ payment_method_id: ids.m03!, amount: '100' }]);
    ok(await call('POST', `/api/v1/cash-sales/${h3.id}/cancel`, { reason: 'คีย์ผิด' }));
    Object.assign(no, { h1: h1.doc_no, h2: h2.doc_no, h3: h3.doc_no });

    // มีนาคมต้นเดือน (ไม่มีเช็ค): ช่องเงินสด + เงินโอน/บัตร + รับชำระโดย ต่อท้าย
    const r = await run('1.2.2', { date_from: '2026-03-01', date_to: '2026-03-04', detail: false });
    expect(r.columns.map((c) => c.label)).toEqual(['เลขที่', 'วันที่', 'ลูกค้า', 'พนักงานขาย', 'V', 'ส่วนลด', 'มูลค่าสินค้า', 'VAT.', 'รวมทั้งสิ้น', 'เงินสด', 'เงินโอน/บัตร', 'รับชำระโดย']);
    expect(main(r, no.h1).c).toMatchObject({ net: '640.00', p_cash: '575.00', p_trf: '65.00', p_by: 'โอน KB TRF1' });
    expect(main(r, no.h2).c).toMatchObject({ net: '300.00', p_cash: '0.00', p_trf: '300.00', p_by: 'โอน KB' });
    expect(main(r, no.h3)).toBeUndefined();
    const total = r.rows.find((x) => x.t === 'total')!;
    expect(total.c).toMatchObject({ party: 'รวมทั้งสิ้น 2 ใบ', net: '940.00', p_cash: '575.00', p_trf: '365.00' });
    // สรุปท้ายรายงาน: เงินสด / โอนแยกบัญชี · รวมวิธีชำระ = รวมยอดเอกสาร (ไม่มีผลต่าง)
    const sum = r.rows.at(-1)!.sub!;
    expect(sum.title).toBe('สรุปตามวิธีรับชำระ — ทั้งรายงาน');
    expect(sum.rows.map((x) => `${x.c.method}|${x.c.detail ?? ''}|${x.c.n ?? ''}|${x.c.amount}`)).toEqual([
      'เงินสดในมือ||1|575.00', 'บัญชีธนาคารทดสอบ|KB ออมทรัพย์ ธ.ทดสอบ|2|365.00', 'รวมวิธีชำระ|||940.00', 'รวมยอดเอกสาร||2|940.00']);

    // รวมเอกสารที่ยกเลิก: แถวจาง ไม่เข้ายอด
    const rc = await run('1.2.2', { date_from: '2026-03-01', date_to: '2026-03-04', cancelled: true });
    expect(main(rc, no.h3)).toMatchObject({ muted: true });
    expect(rc.rows.find((x) => x.t === 'total')!.c).toMatchObject({ net: '940.00', p_cash: '575.00', p_trf: '365.00' });

    // ช่องเช็คขึ้นเมื่อช่วงนั้นมีเช็ค
    const h4 = await hs('2026-03-05', '1000', [{ payment_method_id: ids.m03!, amount: '500' }, { payment_method_id: ids.mQR!, amount: '500', reference_no: '1234567', cheque_date: '2026-03-10', bank_id: ids.bank! }]);
    no.h4 = h4.doc_no;
    const r2 = await run('1.2.1', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(r2.columns.map((c) => c.label).slice(9)).toEqual(['เงินสด', 'เงินโอน/บัตร', 'เช็ครับ', 'รับชำระโดย']);
    expect(main(r2, no.h4).c).toMatchObject({ p_cash: '500.00', p_trf: '0.00', p_chq: '500.00', p_by: 'เช็ค 1234567' });
    expect(r2.rows.find((x) => x.t === 'total')!.c).toMatchObject({ net: '1940.00', p_cash: '1075.00', p_trf: '365.00', p_chq: '500.00' });
    expect(r2.rows.some((x) => x.bad)).toBe(false);

    // แยกตามลูกค้า + พิมพ์รายละเอียด: ยอดกลุ่มมีช่องเงิน และสรุปตามวิธีชำระของกลุ่ม
    const r3 = await run('1.2.3', { date_from: '2026-03-01', date_to: '2026-03-31', detail: true });
    expect(r3.rows.find((x) => x.t === 'sub')!.c).toMatchObject({ net: '1940.00', p_cash: '1075.00', p_trf: '365.00', p_chq: '500.00' });
    expect(r3.rows.filter((x) => x.sub).map((x) => x.sub!.title)).toEqual(['สรุปตามวิธีรับชำระ — CASH ลูกค้าทั่วไป (เงินสด)', 'สรุปตามวิธีรับชำระ — ทั้งรายงาน']);
  });

  it('2.2 cash purchases: paid-by columns use the payment side wording', async () => {
    const hp = ok(await call('POST', '/api/v1/cash-purchases', { doc_type_id: await typeOf('HP'), doc_date: '2026-03-02', party_id: ids.sup, price_type: '2', vat_rate: 7, lines: [{ item_id: ids.svc, qty: 1, unit_price: '500' }],
      payments: [{ payment_method_id: ids.mTP, amount: '535', reference_no: 'OUT1' }] }));
    const r = await run('2.2.1', { date_from: '2026-03-01', date_to: '2026-03-31' });
    expect(r.columns.map((c) => c.label).slice(-3)).toEqual(['เงินสด', 'เงินโอน/บัตร', 'จ่ายชำระโดย']);
    expect(main(r, hp.doc_no).c).toMatchObject({ net: '535.00', p_cash: '0.00', p_trf: '535.00', p_by: 'โอน KB OUT1' });
    expect(r.rows.at(-1)!.sub!.title).toBe('สรุปตามวิธีจ่ายชำระ — ทั้งรายงาน');
  });

  it('other registers keep their columns (sales orders have no payments)', async () => {
    const r = await run('1.3.1', { date_from: '2026-03-01', date_to: '2026-03-31' });
    expect(r.columns.some((c) => c.key.startsWith('p_'))).toBe(false);
  });
});
