/**
 * ผู้ช่วย Buddy ขั้น 2 — ถามผู้ช่วย (เจ้าของ 15/12/2569)
 * - ส่งให้ AI เฉพาะคำถาม (ลบตัวเลข/เลขผู้เสียภาษี/อีเมล) ชื่อหน้าจอ และคำแนะนำ — ไม่มีชื่อบริษัท/คู่ค้า ยอดเงิน เลขผู้เสียภาษี
 * - AI ยังไม่ตั้ง / ครบเพดาน = ตอบหัวข้อที่ใกล้ที่สุด (ไม่ error) · บันทึกการใช้ไม่เก็บคำถาม
 * - HANDOFF 338 (เจ้าของ 16/12/2569 "ก. WTS จ่าย"): ใช้กุญแจของผู้ให้บริการเสมอ ไม่ใช้กุญแจ/เพดานของลูกค้า · ไม่นับรวมยอด AI ของลูกค้า · โควตาต่อบริษัทต่อเดือน
 * - ลิงก์คำตอบเฉพาะที่อยู่หน้าจอจริง · ผู้ใช้ทุกคนในบริษัทถามได้ · ข้ามลูกค้า/บริษัทไม่ได้ (ค่า AI ตามบริษัทที่เลือกใน session)
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import type { Database } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { setAiClientFactory } from '../src/modules/ai.js';
import { HELP_ASK_SYSTEM } from '@buddy/core';
import { openTestDatabase } from './test-db.js';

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
const as = async (u: string, p: string, company?: string) => {
  cookie = '';
  expect((await call('POST', '/api/v1/auth/login', { username: u, password: p })).status).toBe(200);
  if (company) expect((await call('POST', '/api/v1/auth/select', { company_id: company })).status).toBe(200);
};
const KEY = 'sk-ant-api03-HELPKEY_' + 'x'.repeat(30) + 'cd34';
const PKEY = 'sk-ant-api03-WTSPLAT_' + 'y'.repeat(30) + 'wt55';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sent: Array<Record<string, any>> = [];
let reply: unknown = { answer: 'กด + ใหม่ แล้วเลือกสมุดรายวัน ใส่บรรทัดเดบิต/เครดิต กด F9 บันทึก', found: true, links: ['/gl/journals', '/not/a/screen', '/settings/defaults?s=GL'] };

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
    return { model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 150 }, parsed_output: reply };
  } } } }) as never);
}, 120_000);
afterAll(async () => { await app?.close(); await database?.close(); });

describe('ถามผู้ช่วย (AI ตอบจากคำแนะนำเท่านั้น)', () => {
  const ids: Record<string, string> = {};
  const ask = (question: string, extra: Record<string, unknown> = {}) => call('POST', '/api/v1/help/ask', { question, path: '/gl/journals/new', search: '', lang: 'th', ...extra });

  it('AI ยังไม่ตั้ง = ตอบหัวข้อที่ใกล้ที่สุด ไม่เรียก AI · ผู้ใช้ทั่วไปถามได้', async () => {
    expect((await call('POST', '/api/v1/setup', { username: 'admin', display_name: 'ผู้ดูแล', password: 'secret123' })).status).toBe(200);
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'HLA', name: 'ลูกค้า ผู้ช่วย', admin_username: 'hla.admin', admin_name: 'ผู้ดูแล A', admin_password: 'passA1234', ai_payer: 'C' })).status).toBe(200);
    await as('hla.admin', 'passA1234');
    ids.co = (await call('POST', '/api/v1/companies', { code: 'HL1', name_th: 'บริษัท ความลับทางการค้า จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).toBe(200);
    // ผู้ใช้ทั่วไป (ไม่ได้ให้สิทธิ์เมนูใดเป็นพิเศษ)
    expect((await call('POST', '/api/v1/users', { username: 'hla.clerk', display_name: 'พนักงาน', password: 'clerk1234', companies: [ids.co] })).status).toBe(200);
    await as('hla.clerk', 'clerk1234', ids.co);
    const r = await ask('บันทึกใบสำคัญยังไง');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: false, code: 'AI_OFF' });
    expect(r.body.message).toMatch(/ยังไม่พร้อม/);
    expect(r.body.links[0]).toMatchObject({ route: '/gl/journals' });
    const routes = r.body.links.map((l: { route: string }) => l.route);
    expect(new Set(routes).size, 'ลิงก์ซ้ำ').toBe(routes.length);
    expect(sent).toHaveLength(0);
    expect((await call('POST', '/api/v1/help/ask', { question: '' })).status).toBe(400);
    cookie = '';
    expect((await ask('บันทึกใบสำคัญยังไง')).status).toBe(401);
  });

  it('ส่งเฉพาะคำถาม (ลบข้อมูลธุรกิจ) หน้าจอ และคำแนะนำ · ลิงก์เฉพาะหน้าจอจริง · บันทึกการใช้ไม่เก็บคำถาม', async () => {
    await as('hla.admin', 'passA1234', ids.co);
    expect((await call('PUT', '/api/v1/ai/config', { api_key: KEY, monthly_limit_usd: 20 })).status).toBe(200);
    // กุญแจของกิจการอย่างเดียว (ผู้ให้บริการยังไม่ตั้ง) = ถามวิธีใช้งานด้วย AI ไม่ได้ — ไม่ใช้กุญแจของลูกค้า
    expect((await ask('บันทึกใบสำคัญยังไง')).body).toMatchObject({ ok: false, code: 'AI_OFF' });
    expect(sent).toHaveLength(0);
    await as('admin', 'secret123');
    expect((await call('PUT', '/api/v1/platform/ai-key', { api_key: PKEY })).status).toBe(200);
    await as('hla.admin', 'passA1234', ids.co);
    const cus = await call('POST', '/api/v1/customers', { code: 'C-SECRET', name: 'ห้างลูกค้าลับเฉพาะ', tax_id: '0105537095903', tax_branch_no: '0' });
    expect(cus.status).toBe(200);
    await as('hla.clerk', 'clerk1234', ids.co);
    const r = await ask('ออกใบกำกับให้ 0105537095903 ยอด 1,250,000.00 บาท อีเมล boss@secret.co.th ต้องทำยังไง', { company_id: '00000000-0000-0000-0000-000000000000' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, found: true });
    expect(r.body.answer).toMatch(/F9/);
    // ลิงก์ที่ AI แต่งเอง (/not/a/screen) ถูกตัด · ลิงก์มีชื่อเมนู
    expect(r.body.links.map((l: { route: string }) => l.route)).toEqual(['/gl/journals', '/settings/defaults?s=GL']);
    expect(r.body.links[0].label).toBeTruthy();
    expect(sent).toHaveLength(1);
    const req = sent[0]!;
    expect(req.apiKey, 'WTS จ่าย = กุญแจผู้ให้บริการ').toBe(PKEY);
    expect(req.model).toBe('claude-haiku-5-5');
    expect(req.system).toBe(HELP_ASK_SYSTEM);
    const body = JSON.stringify(req.messages);
    // ไม่มีข้อมูลธุรกิจ: เลขผู้เสียภาษี ยอดเงิน อีเมล ชื่อบริษัท ชื่อ/รหัสลูกค้า
    for (const secret of ['0105537095903', '1,250,000', 'boss@secret', 'ความลับทางการค้า', 'ห้างลูกค้าลับเฉพาะ', 'C-SECRET', 'HL1']) expect(body.includes(secret), secret).toBe(false);
    expect(body).toContain('[ตัวเลข]');
    expect(body).toContain('[อีเมล]');
    // มีคำแนะนำของหน้าที่เปิดอยู่ (ใบสำคัญ) เป็นหัวข้อแรก
    expect(body).toContain('หน้าจอที่ผู้ใช้เปิดอยู่');
    expect(body.indexOf('ใบสำคัญ')).toBeGreaterThan(-1);
    const use = (await sql<{ purpose: string; file_name: string; message: string | null; company_id: string; cost_usd: string }>`SELECT purpose, file_name, message, company_id, cost_usd::text FROM sys_ai_usage WHERE purpose = 'HELP'`.execute(database.raw)).rows;
    expect(use).toHaveLength(1);
    expect(use[0]).toMatchObject({ purpose: 'HELP', file_name: 'help:/gl/journals/new', message: null, company_id: ids.co });
    expect(Number(use[0]!.cost_usd)).toBeGreaterThan(0);
    // ไม่นับรวมยอด AI ของกิจการ · หน้าการใช้งานบอกว่า WTS จ่าย
    await as('hla.admin', 'passA1234', ids.co);
    expect((await call('GET', '/api/v1/ai/config')).body.month_cost_usd).toBe('0.0000');
    expect((await call('GET', '/api/v1/ai/usage')).body.find((u: { purpose: string }) => u.purpose === 'HELP')).toBeTruthy();
    await as('admin', 'secret123');
    const pv = (await call('GET', '/api/v1/platform/ai-key')).body;
    expect(pv).toMatchObject({ help_month_count: 1, help_limit_per_company_usd: '0.50' });
    expect(Number(pv.help_month_cost_usd)).toBeGreaterThan(0);
    await as('hla.clerk', 'clerk1234', ids.co);
  });

  it('เพดานของลูกค้าเต็ม = ยังถามวิธีใช้งานได้ (WTS จ่าย) · โควตาวิธีใช้งานของบริษัทเต็ม = ไม่เรียก AI · AI ตอบว่าไม่มีในคำแนะนำ = found false', async () => {
    reply = { answer: 'ยังไม่มีคำแนะนำเรื่องนี้ ลองดูหน้าผังบัญชี', found: false, links: ['/gl/accounts'] };
    const r1 = await ask('โปรแกรมจองโรงแรมได้ไหม');
    expect(r1.body).toMatchObject({ ok: true, found: false });
    expect(r1.body.links[0].route).toBe('/gl/accounts');
    await sql`INSERT INTO sys_ai_usage (company_id, purpose, cost_usd, status, file_name) VALUES (${ids.co}, 'BILL', 25, 'OK', 'x.jpg')`.execute(database.raw);
    expect((await ask('ปิดงวดยังไง', { path: '/settings/periods' })).body).toMatchObject({ ok: true });
    await sql`INSERT INTO sys_ai_usage (company_id, purpose, cost_usd, status, file_name) VALUES (${ids.co}, 'HELP', 0.5, 'OK', 'help:/x')`.execute(database.raw);
    const n = sent.length;
    const r2 = await ask('ปิดงวดยังไง', { path: '/settings/periods' });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ ok: false, code: 'AI_OFF' });
    expect(r2.body.message).toMatch(/ครบโควตา/);
    expect(r2.body.links.length).toBeGreaterThan(0);
    expect(sent.length).toBe(n);
  });

  it('ข้ามลูกค้าไม่ได้: ลูกค้าอื่นถามได้ด้วยกุญแจ WTS (ไม่ต้องตั้ง AI เอง) โควตาแยกบริษัท · เลือกบริษัทของลูกค้าอื่นไม่ได้', async () => {
    await as('admin', 'secret123');
    expect((await call('POST', '/api/v1/tenants', { is_demo: true, code: 'HLB', name: 'ลูกค้า B', admin_username: 'hlb.admin', admin_name: 'ผู้ดูแล B', admin_password: 'passB1234', ai_payer: 'C' })).status).toBe(200);
    await as('hlb.admin', 'passB1234');
    expect((await call('POST', '/api/v1/auth/select', { company_id: ids.co })).status).not.toBe(200);
    const co = (await call('POST', '/api/v1/companies', { code: 'HLB1', name_th: 'บริษัท บี จำกัด', fiscal_start: '2026-01-01', chart: 'express' })).body.id;
    expect((await call('POST', '/api/v1/auth/select', { company_id: co })).status).toBe(200);
    const n = sent.length;
    const r = await ask('บันทึกใบสำคัญยังไง');
    expect(r.body).toMatchObject({ ok: true });
    expect(sent.length).toBe(n + 1);
    expect(sent.at(-1)!.apiKey).toBe(PKEY);
    const other = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM sys_ai_usage WHERE company_id = ${co} AND purpose = 'HELP'`.execute(database.raw)).rows[0]!.n;
    expect(other).toBe(1);
    // ยอด AI ของลูกค้า B ยังเป็นศูนย์ (ไม่นับถามวิธีใช้งาน) · ฟังก์ชันยอดรวมของลูกค้าไม่รวม HELP
    expect((await call('GET', '/api/v1/ai/config')).body.month_cost_usd).toBe('0.0000');
    expect((await sql<{ v: string }>`SELECT sys_tenant_ai_month_cost(${co}::uuid)::text AS v`.execute(database.raw)).rows[0]!.v).toMatch(/^0(\.0+)?$/);
  });
});
