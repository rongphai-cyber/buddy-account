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
  const t = await call('POST', '/api/v1/tenants', { is_demo: true, code: `AS${k}`, name: `ลูกค้า ถาม ${k}`, admin_username: `as${k.toLowerCase()}.admin`, admin_name: `ผู้ดูแล ${k}`, admin_password: 'passAsk1234' });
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
    for (const q of ASK_QUESTIONS) {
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
  });
});
