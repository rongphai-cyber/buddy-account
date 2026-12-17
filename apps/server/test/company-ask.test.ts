/**
 * ผู้ช่วยข้อมูลบริษัท — แบบ ข (เจ้าของเลือก 15/12/2569)
 * - AI ยังไม่ตั้ง = จับคำถามด้วยคำสำคัญ ตอบตัวเลขได้ (ไม่ error)
 * - AI ได้รับเฉพาะคำถาม (ลบเลขยาว/ยอดเงิน/อีเมล) วันนี้ ปีบัญชี และรายการคำถาม — ไม่มีข้อมูลบัญชีของบริษัท · บันทึกการใช้ไม่เก็บคำถาม
 * - ตัวเลขมาจากรายงานเดิมด้วยสิทธิ์ของผู้ใช้: ไม่มีสิทธิ์ = ตอบว่าไม่มีสิทธิ์ · นับเฉพาะบริษัทใน session · ข้ามลูกค้าไม่ได้
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { ASK_QUESTIONS, ASK_SYSTEM, taxIdCheckDigit } from '@buddy/core';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { setAiClientFactory } from '../src/modules/ai.js';
import { openTestDatabase } from './test-db.js';

let database: Database;
let app: FastifyInstance;
let cookie = '';
type Res = { status: number; body: any; raw: string };   // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<Res> {
  const r = await app.inject({ method, url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = r.headers['set-cookie'];
  if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!;
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, raw: r.body };
}
const as = async (u: string, p: string, company?: string) => {
  cookie = '';
  expect((await call('POST', '/api/v1/auth/login', { username: u, password: p })).status).toBe(200);
  if (company) expect((await call('POST', '/api/v1/auth/select', { company_id: company })).status).toBe(200);
};
const ask = (b: Record<string, unknown>) => call('POST', '/api/v1/company-ask', b);
const tid = (n: number) => { const b = `0105564${String(n).padStart(5, '0')}`; return b + taxIdCheckDigit(b); };
const KEY = 'sk-ant-api03-ASKKEY_' + 'x'.repeat(30) + 'ab12';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sent: Array<Record<string, any>> = [];
let reply: unknown = { question_id: 'ar', from: '', to: '', as_of: '2026-11-30' };

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.BUDDY_REQUIRE_ADMIN_2FA = '0';
  process.env.BUDDY_SECRET_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const { cfg, database: d } = await openTestDatabase();
  database = d;
  await migrate(database, cfg.migrationsDir, () => {});
  app = await buildApp(database, cfg);
  setAiClientFactory((apiKey) => ({ beta: { messages: { parse: async (params: Record<string, unknown>) => {
    sent.push({ ...params, apiKey });
    return { model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 40 }, parsed_output: reply };
  } } } }) as never);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

/** บริษัททดลองของลูกค้า 1 ราย: ลูกค้า 1 ราย บริการ 1 ตัว ใบกำกับ พ.ย. 2 ใบ (ยกเลิก 1) + ต.ค. 1 ใบ */
async function company(k: 'A' | 'B', n: number) {
  await as('admin', 'secret123');
  const t = await call('POST', '/api/v1/tenants', { is_demo: true, code: `AS${k}`, name: `ลูกค้า ถาม ${k}`, admin_username: `as${k.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${k}`, admin_password: 'passAsk1234', ai_payer: 'C' });
  expect(t.status, t.raw).toBe(200);
  await as(`as${k.toLowerCase()}.admin`, 'passAsk1234');
  const co = await call('POST', '/api/v1/companies', { code: `AS${k}CO`, name_th: `บริษัท ความลับ ${k} จำกัด`, fiscal_start: '2026-01-01', chart: 'express' });
  expect(co.status, co.raw).toBe(200);
  expect((await call('POST', '/api/v1/auth/select', { company_id: co.body.id })).status).toBe(200);
  const cu = await call('POST', '/api/v1/customers', { code: `CSECRET${k}`, name: `ห้างลูกค้าลับ ${k}`, tax_id: tid(n) });
  expect(cu.status, cu.raw).toBe(200);
  const u = await call('POST', '/api/v1/data-tables/20/rows', { code: 'PC', name_th: 'ชิ้น', rate: '1' });
  const wh = (await call('GET', '/api/v1/lookups?types=WH')).body.WH[0]?.id ?? (await call('POST', '/api/v1/data-tables/21/rows', { code: 'W1', name_th: 'คลังหลัก' })).body.id;
  const item = await call('POST', '/api/v1/services', { code: `${10 + n}-SERV-000001`, name_th: `บริการ ${k}`, base_unit_id: u.body.id,
    accounts: { revenue: ((await call('GET', '/api/v1/gl/accounts')).body as Array<{ id: string; account_group: string; is_control: boolean; status: string }>).find((x) => x.account_group === '4' && !x.is_control && x.status === 'A')!.id } });
  expect(item.status, item.raw).toBe(200);
  const type = (await call('GET', '/api/v1/trade-defaults/IV')).body.types[0].id as string;
  const ids: string[] = [];
  for (const [date, price] of [['2026-11-05', '1000'], ['2026-11-25', '9'], ['2026-10-15', '50']] as const) {
    const r = await call('POST', '/api/v1/sales-invoices', { doc_type_id: type, doc_date: date, party_id: cu.body.id, price_type: '2', vat_rate: 7,
      lines: [{ item_id: item.body.id, warehouse_id: wh, qty: '1', unit_id: u.body.id, unit_price: price }, { item_id: item.body.id, warehouse_id: wh, qty: '2', unit_id: u.body.id, unit_price: '0.25' }] });
    expect(r.status, r.raw).toBe(200);
    ids.push(r.body.id);
  }
  expect((await call('POST', `/api/v1/sales-invoices/${ids[1]}/cancel`, { reason: 'ทดสอบผู้ช่วย' })).status).toBe(200);
  return co.body.id as string;
}

describe('ผู้ช่วยข้อมูลบริษัท (แบบ ข)', () => {
  const S: Record<string, string> = {};

  it('AI ยังไม่ตั้ง = จับคำถามด้วยคำสำคัญ · นับเอกสารขายไม่นับที่ยกเลิก · ยอดขายก่อน VAT · ลิงก์รายงานพร้อมช่วงวันที่', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    S.coA = await company('A', 1);
    const r = await ask({ question: 'เดือนพฤศจิกายน 2569 คีย์ขายไปกี่ใบ' });
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ ok: true, id: 'sales_docs', via: 'words', from: '2026-11-01', to: '2026-11-30' });
    expect(r.body.note).toMatch(/ยังไม่ได้เปิดใช้ AI/);
    expect(r.body.figures[0]).toMatchObject({ value: '1', kind: 'int' });
    expect(r.body.lists[0].rows[0]).toMatchObject({ label: 'ขายเงินเชื่อ (ใบกำกับสินค้า) 1 ใบ' });
    expect(r.body.links[0].route).toBe('/reports/center?r=1.4.1&date_from=2026-11-01&date_to=2026-11-30');
    expect(sent).toHaveLength(0);
    // กดคำถามสำเร็จรูปพร้อมช่วงวันที่
    const s = await ask({ question_id: 'sales', from: '2026-10-01', to: '2026-11-30' });
    expect(s.body).toMatchObject({ ok: true, id: 'sales', via: 'pick', from: '2026-10-01', to: '2026-11-30' });
    expect(s.body.figures.map((f: { value: string }) => f.value)).toEqual(['1051.00', '2']);   // 1,000.50 + 50.50 (ไม่นับใบที่ยกเลิก)
    expect(s.body.links[0].route).toBe('/reports/dashboard?from=2026-10-01&to=2026-11-30');
    // ไม่รู้จักคำถาม / คำถามว่าง
    const x = await ask({ question: 'สวัสดีครับ' });
    expect(x.body).toMatchObject({ ok: false, code: 'NOT_UNDERSTOOD' });
    expect(x.body.suggestions.length).toBeGreaterThan(0);
    expect((await ask({ question: '' })).status).toBe(400);
    expect((await ask({ question_id: 'drop' })).status).toBe(400);
    cookie = '';
    expect((await ask({ question: 'ยอดขาย' })).status).toBe(401);
  });

  it('เปิด AI: ส่งเฉพาะคำถาม (ลบข้อมูลแล้ว) วันนี้ ปีบัญชี รายการคำถาม · ไม่มีข้อมูลบัญชี · ตัวเลขคำนวณในโปรแกรม · บันทึกการใช้ไม่เก็บคำถาม', async () => {
    await as('asa.admin', 'passAsk1234', S.coA);
    expect((await call('PUT', '/api/v1/ai/config', { api_key: KEY, monthly_limit_usd: 20 })).status).toBe(200);
    const r = await ask({ question: 'ลูกค้า 0105564000017 ค้าง 1,070.54 บาท อีเมล boss@secret.co.th ณ 30/11/2569 ลูกหนี้ค้างเท่าไร' });
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ ok: true, id: 'ar', via: 'ai', from: '2026-11-30', to: '2026-11-30' });
    const dash = (await call('GET', '/api/v1/dashboard?from=2026-11-30&to=2026-11-30')).body;
    expect(r.body.figures[0].value).toBe(dash.kpis.current.ar);
    expect(Number(r.body.figures[0].value)).toBeGreaterThan(1000);
    expect(r.body.lists[0].rows).toHaveLength(5);
    expect(r.body.links[0].route).toBe('/reports/center?r=1.C.1&as_of=2026-11-30');
    expect(sent).toHaveLength(1);
    const req = sent[0]!;
    expect(req.apiKey).toBe(KEY);
    expect(req.system).toBe(ASK_SYSTEM);
    const body = JSON.stringify(req.messages);
    for (const secret of ['0105564000017', '1,070.54', 'boss@secret', 'ความลับ', 'ห้างลูกค้าลับ', 'CSECRET', 'ASACO', '1000.50', '1051.00']) expect(body.includes(secret), secret).toBe(false);
    for (const keep of ['30/11/2569', '[ตัวเลข]', '[อีเมล]', 'วันนี้:', 'ปีบัญชีปัจจุบัน: 2026-01-01 ถึง 2026-12-31', 'sales_docs:']) expect(body.includes(keep), keep).toBe(true);
    const use = (await sql<{ purpose: string; file_name: string; message: string | null }>`SELECT purpose, file_name, message FROM sys_ai_usage WHERE purpose = 'ASK'`.execute(database.raw)).rows;
    expect(use).toEqual([{ purpose: 'ASK', file_name: 'company-ask', message: null }]);
    // AI บอกว่าไม่ใช่คำถามข้อมูลบริษัท
    reply = { question_id: 'none', from: '', to: '', as_of: '' };
    const n = await ask({ question: 'ยกเลิกใบกำกับยังไง' });
    expect(n.body).toMatchObject({ ok: false, code: 'NOT_UNDERSTOOD', via: 'ai' });
    // AI ตอบวันที่ผิดรูป = ใช้ช่วงที่อ่านเองจากคำถาม
    reply = { question_id: 'sales', from: '2569-11-01', to: 'x', as_of: '' };
    const s = await ask({ question: 'ยอดขายเดือนตุลาคม 2569' });
    expect(s.body).toMatchObject({ ok: true, id: 'sales', via: 'ai', from: '2026-10-01', to: '2026-10-31' });
    expect(s.body.figures[0].value).toBe('50.50');
  });

  it('ทุกคำถามสำเร็จรูปตอบได้ (รายงาน/ขอบเขตถูกต้อง)', async () => {
    await as('asa.admin', 'passAsk1234', S.coA);
    for (const q of ASK_QUESTIONS.filter((x) => !x.entity)) {
      const r = await ask({ question_id: q.id, from: '2026-11-01', to: '2026-11-30' });
      expect(r.status, `${q.id} ${r.raw}`).toBe(200);
      expect(r.body.ok, `${q.id} ${r.raw}`).toBe(true);
      expect(r.body.figures.length, q.id).toBeGreaterThan(0);
      expect(r.body.links.length, q.id).toBeGreaterThan(0);
    }
    const vat = await ask({ question_id: 'vat', from: '2026-11-01', to: '2026-11-30' });
    expect(vat.body.figures[1].value).toBe('1000.50');
    expect(vat.body.links[0].route).toBe('/reports/center?r=6.1&period=2026-11');
    // ช่วงที่ไม่มีรายการ = บอกตรง ๆ + ปุ่มดูช่วงอื่น (ไม่เรียก AI)
    const none = await ask({ question_id: 'sales', from: '2025-03-01', to: '2025-03-31' });
    expect(String(none.body.note), JSON.stringify(none.body)).toMatch(/ช่วงนี้ยังไม่มีรายการ/);
    expect(none.body.periods.map((p: { label: string }) => p.label)).toContain('ปีนี้');
    expect(none.body.links.map((l: { label: string }) => l.label).join('|')).toMatch(/แยกตามสินค้า/);
  });

  it('HANDOFF 336 ถามเจาะรายตัว: ลูกค้า/สินค้า/เอกสาร · ถามต่อจากเรื่องที่คุย · พบหลายรายให้เลือก · AI ไม่เห็นรหัส/ตัวเลข', async () => {
    await as('asa.admin', 'passAsk1234', S.coA);
    const cus = (await sql<{ id: string }>`SELECT id FROM md_customer WHERE code = 'CSECRETA'`.execute(database.raw)).rows[0]!.id;
    S.cusA = cus;
    reply = { question_id: 'customer_sales', from: '2026-01-01', to: '2026-12-31', as_of: '', entity: 'ห้างลูกค้าลับ' };
    const a1 = await ask({ question: 'ยอดขายให้ห้างลูกค้าลับ ปีนี้' });
    expect(a1.body, a1.raw).toMatchObject({ ok: true, id: 'customer_sales', via: 'ai', entity: { type: 'customer', id: cus, code: 'CSECRETA' } });
    expect(a1.body.figures.map((f: { value: string }) => f.value)).toEqual(['1051.00', '2', '1051.00']);   // บริการไม่มีต้นทุน = กำไรขั้นต้นเท่ายอดขาย
    expect(a1.body.links[0].route).toContain('customer_from=CSECRETA');
    // ถามต่อ "เขา" = รายเดิม (ส่งให้ AI แค่ว่ากำลังคุยเรื่องลูกค้ารายหนึ่ง)
    reply = { question_id: 'customer_items', from: '', to: '', as_of: '', entity: '' };
    const a2 = await ask({ question: 'ขายอะไรให้เขาบ้าง', context: { customer_id: cus }, prev: 'ยอดขายให้ห้างลูกค้าลับ ปีนี้' });
    expect(a2.body, a2.raw).toMatchObject({ ok: true, id: 'customer_items', from: '2026-01-01', entity: { id: cus } });
    expect(a2.body.lists[0].rows[0].label).toMatch(/บริการ A/);
    const last = JSON.stringify(sent.at(-1)!.messages);
    expect(last).toContain('กำลังคุยเรื่อง: ลูกค้ารายหนึ่ง');
    expect(last).toContain('คำถามก่อนหน้า: ยอดขายให้ห้างลูกค้าลับ ปีนี้');
    for (const secret of ['CSECRETA', cus, '1051', 'ความลับ']) expect(last.includes(secret), secret).toBe(false);
    // กดคำถามสำเร็จรูป + เรื่องที่คุยอยู่ (ไม่เรียก AI)
    const n0 = sent.length;
    const a3 = await ask({ question_id: 'customer_profit', question: 'กำไรขั้นต้นจากลูกค้า', context: { customer_id: cus } });
    expect(a3.body, a3.raw).toMatchObject({ ok: true, id: 'customer_profit' });
    expect(a3.body.figures[2].value).toBe('1051.00');
    const a4 = await ask({ question_id: 'customer_ar', question: 'ค้างชำระ ณ 30/11/2569', context: { customer_id: cus } });
    expect(a4.body, a4.raw).toMatchObject({ ok: true, id: 'customer_ar', to: '2026-11-30' });
    expect(a4.body.figures[1].value).toBe('2');
    expect(a4.body.lists[0].rows[0].link).toMatch(/^\/sa\/invoices\//);
    expect(sent.length).toBe(n0);
    // ไม่ระบุตัวตนและไม่มีเรื่องที่คุย = บอกให้พิมพ์ชื่อ/รหัส
    const need = await ask({ question_id: 'customer_sales', question: 'ยอดขายให้ลูกค้า (ชื่อหรือรหัส) ปีนี้' });
    expect(need.body).toMatchObject({ ok: false, code: 'NEED_ENTITY' });
    // พบหลายราย = ให้เลือก แล้วส่งรายที่เลือกกลับมา
    expect((await call('POST', '/api/v1/customers', { code: 'CSECRETA2', name: 'ห้างลูกค้าลับ สาขาสอง', tax_id: tid(9) })).status).toBe(200);
    reply = { question_id: 'customer_sales', from: '2026-01-01', to: '2026-12-31', as_of: '', entity: 'ห้างลูกค้าลับ' };
    const pick = await ask({ question: 'ยอดขายให้ห้างลูกค้าลับ ปีนี้' });
    expect(pick.body).toMatchObject({ ok: false, code: 'PICK_ENTITY' });
    expect(pick.body.choices.map((c: { code: string }) => c.code)).toEqual(['CSECRETA', 'CSECRETA2']);
    const chosen = await ask({ question_id: 'customer_sales', question: 'ยอดขายให้ห้างลูกค้าลับ ปีนี้', from: '2026-01-01', to: '2026-12-31', entity_type: 'customer', entity_id: pick.body.choices[1].id });
    expect(chosen.body).toMatchObject({ ok: true, entity: { code: 'CSECRETA2' } });
    expect(chosen.body.figures[0].value).toBe('0.00');
    // สินค้า: ชื่อ · รหัสที่พิมพ์ (โปรแกรมค้นเอง ไม่ส่ง AI)
    reply = { question_id: 'item_sales', from: '2026-01-01', to: '2026-12-31', as_of: '', entity: 'บริการ A' };
    const it1 = await ask({ question: 'บริการ A ขายได้เท่าไร ปีนี้' });
    expect(it1.body, it1.raw).toMatchObject({ ok: true, id: 'item_sales', entity: { type: 'item', code: '11-SERV-000001' } });
    expect(it1.body.figures[0].value).toBe('1051.00');
    expect(it1.body.lists[0].rows[0].label).toMatch(/CSECRETA/);
    reply = { question_id: 'item_info', from: '', to: '', as_of: '', entity: '[ตัวเลข]' };
    const it2 = await ask({ question: 'ค้นหาสินค้า 11-SERV-000001 ราคาและคงเหลือ' });
    expect(it2.body, it2.raw).toMatchObject({ ok: true, id: 'item_info', entity: { code: '11-SERV-000001' } });
    expect(JSON.stringify(sent.at(-1)!.messages).includes('11-SERV-000001')).toBe(false);
    // ค้นเอกสารด้วยเลขที่ → คลิกเปิดเอกสาร
    const j = (await call('GET', '/api/v1/gl/journals?source=other&limit=1')).body.rows[0] as { source_doc_no: string; source_header_id: string };
    reply = { question_id: 'find_doc', from: '', to: '', as_of: '', entity: '[ตัวเลข]' };
    const f = await ask({ question: `หาเอกสาร ${j.source_doc_no}` });
    expect(f.body, f.raw).toMatchObject({ ok: true, id: 'find_doc' });
    expect(f.body.figures[0].value).toBe('1');
    expect(f.body.lists[0].rows[0].link).toContain(j.source_header_id);
  });

  it('HANDOFF 336 ระยะ 2: AI ร่างใบสำคัญจาก Excel — ส่งเฉพาะแถวที่แนบ+ผัง · ตรวจบัญชี/ดุล · แบบฟอร์มเดิมไม่เรียก AI · ไม่บันทึกเอง', async () => {
    await as('asa.admin', 'passAsk1234', S.coA);
    const acc = (await call('GET', '/api/v1/gl/accounts')).body as Array<{ account_no: string; account_group: string; is_control: boolean; status: string }>;
    const post = acc.filter((x) => !x.is_control && x.status === 'A');
    const cash = post.find((x) => x.account_group === '1')!.account_no, exp = post.find((x) => x.account_group === '5')!.account_no;
    const csv = (rows: string[]) => ({ file_name: 'ค่าใช้จ่าย.csv', data: Buffer.from(rows.join('\r\n'), 'utf8').toString('base64') });
    const file = csv(['วันที่,รายการ,จำนวนเงิน', '01/12/2569,ค่าน้ำมัน ร้านลับมาก,500', '02/12/2569,ค่าทางด่วน,60', 'รวม,,560']);
    const before = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal WHERE company_id = ${S.coA}`.execute(database.raw)).rows[0]!.n;
    reply = { vouchers: [
      { rows: '2', date: '2026-12-01', ref: '', description: 'ค่าน้ำมัน', note: '', lines: [{ account: exp, description: 'น้ำมัน', debit: '500', credit: '' }, { account: cash, description: '', debit: '', credit: '500.00' }] },
      { rows: '3', date: '2026-12-02', ref: '', description: 'ทางด่วน', note: 'ไม่แน่ใจบัญชี', lines: [{ account: 'ZZZ-99', description: '', debit: '60', credit: '' }, { account: cash, description: '', debit: '', credit: '60' }] },
    ], skipped: [{ rows: '4', reason: 'แถวยอดรวม' }], notes: '' };
    const n0 = sent.length;
    const r = await call('POST', '/api/v1/ai/excel-journal', { ...file, book: 'JV', first_group: 1 });
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ template: false, ok: true, next_offset: null, total_rows: 4, read_to: 4 });
    expect(r.body.vouchers[0]).toMatchObject({ group: '1', debit: '500.00', credit: '500.00', problems: [] });
    expect(r.body.vouchers[1].problems.join(' ')).toMatch(/ZZZ-99 ไม่มีในผัง/);
    expect(r.body.rows[0]).toMatchObject({ book: 'JV', group: '1', date: '01/12/2569', account: exp, debit: '500.00' });
    expect(r.body.usage.cost_usd).toBeTruthy();
    expect(sent.length).toBe(n0 + 1);
    const msg = JSON.stringify(sent.at(-1)!.messages);
    for (const keep of ['ค่าน้ำมัน ร้านลับมาก', `${exp} `, '2| 01/12/2569']) expect(msg.includes(keep), keep).toBe(true);
    for (const secret of ['1051', 'CSECRETA', 'ห้างลูกค้าลับ', 'ความลับ']) expect(msg.includes(secret), secret).toBe(false);
    expect((await sql<{ n: number }>`SELECT count(*)::int AS n FROM gl_journal WHERE company_id = ${S.coA}`.execute(database.raw)).rows[0]!.n).toBe(before);
    expect((await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_ai_usage WHERE purpose = 'EXCEL' AND company_id = ${S.coA}`.execute(database.raw)).rows[0]!.n).toBe(1);
    // แฟ้มตรงแบบฟอร์มนำเข้าใบสำคัญ = ไม่เรียก AI
    const tpl = csv(['สมุด,เลขที่กลุ่ม,วันที่,เลขที่บัญชี,เดบิต,เครดิต', `JV,1,01/12/2569,${exp},10,`, `JV,1,01/12/2569,${cash},,10`]);
    const t = await call('POST', '/api/v1/ai/excel-journal', { ...tpl, book: 'JV' });
    expect(t.body, t.raw).toMatchObject({ template: true, vouchers: 1 });
    expect(sent.length).toBe(n0 + 1);
    // ไม่มีสิทธิ์เพิ่มใบสำคัญ = ห้าม
    await as('asa.admin', 'passAsk1234', S.coA);
    expect((await call('POST', '/api/v1/users', { username: 'asa.viewer', display_name: 'ดูอย่างเดียว', password: 'viewer1234', companies: [S.coA], check_rights: true })).status).toBe(200);
    await as('asa.viewer', 'viewer1234', S.coA);
    expect((await call('POST', '/api/v1/ai/excel-journal', { ...file, book: 'JV' })).status).toBe(403);
  });

  it('ตัวเลขตามสิทธิ์ของผู้ใช้: ไม่มีสิทธิ์รายงาน = ตอบว่าไม่มีสิทธิ์ (ไม่ใช่ error)', async () => {
    await as('asa.admin', 'passAsk1234', S.coA);
    expect((await call('POST', '/api/v1/users', { username: 'asa.clerk', display_name: 'พนักงาน', password: 'clerk1234', companies: [S.coA], check_rights: true })).status).toBe(200);
    await as('asa.clerk', 'clerk1234', S.coA);
    const r = await ask({ question_id: 'sales_docs', from: '2026-11-01', to: '2026-11-30' });
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ ok: false, id: 'sales_docs' });
    expect(r.body.message).toMatch(/ไม่มีสิทธิ์/);
    expect(r.body.figures).toEqual([]);
  });

  it('ข้ามลูกค้าไม่ได้: บริษัทของลูกค้าอื่นนับเฉพาะของตัวเอง · ใช้กุญแจ AI ของตัวเอง (ยังไม่ตั้ง = ไม่เรียก AI)', async () => {
    const coB = await company('B', 2);
    // ผู้ดูแลลูกค้า B เลือกบริษัทของลูกค้า A ไม่ได้
    expect((await call('POST', '/api/v1/auth/select', { company_id: S.coA })).status).not.toBe(200);
    expect((await call('POST', '/api/v1/auth/select', { company_id: coB })).status).toBe(200);
    const n = sent.length;
    reply = { question_id: 'sales_docs', from: '2026-01-01', to: '2026-12-31', as_of: '' };
    const r = await ask({ question: 'ปีนี้คีย์ขายไปกี่ใบ', company_id: S.coA });
    expect(r.body).toMatchObject({ ok: true, id: 'sales_docs', via: 'words' });
    expect(r.body.figures[0].value).toBe('2');   // ของบริษัท B เอง: พ.ย. 1 ใบ (อีกใบยกเลิก) + ต.ค. 1 ใบ
    expect(sent.length).toBe(n);
    expect((await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_ai_usage WHERE company_id = ${coB}`.execute(database.raw)).rows[0]!.n).toBe(0);
    // HANDOFF 336: ลูกค้าของบริษัทอื่น (ส่ง id มาเอง / เรื่องที่คุย) = ไม่พบ ไม่บอกชื่อ
    const x = await ask({ question_id: 'customer_sales', question: 'ยอดขาย', entity_type: 'customer', entity_id: S.cusA, context: { customer_id: S.cusA } });
    expect(x.body).toMatchObject({ ok: false, code: 'NEED_ENTITY' });
    expect(x.raw.includes('CSECRETA')).toBe(false);
    const y = await ask({ question: 'ยอดขายให้ CSECRETA ปีนี้' });
    expect(y.raw.includes('ห้างลูกค้าลับ A')).toBe(false);
    // ไม่มี AI (คำสำคัญ): ถามเจาะรายตัว แล้วถามต่อด้วยสรรพนาม = รายเดิม
    const w1 = await ask({ question: 'ยอดขายให้ห้างลูกค้าลับ B ปีนี้' });
    expect(w1.body, w1.raw).toMatchObject({ ok: true, id: 'customer_sales', via: 'words', entity: { code: 'CSECRETB' } });
    const w2 = await ask({ question: 'ขายอะไรให้เขาบ้าง', context: { customer_id: w1.body.entity.id } });
    expect(w2.body, w2.raw).toMatchObject({ ok: true, id: 'customer_items', via: 'words', entity: { code: 'CSECRETB' } });
    const w3 = await ask({ question: 'แล้วกำไรล่ะ', context: { customer_id: w1.body.entity.id } });
    expect(w3.body, w3.raw).toMatchObject({ ok: true, id: 'customer_profit', entity: { code: 'CSECRETB' } });
    expect(sent.length).toBe(n);
  });
});
