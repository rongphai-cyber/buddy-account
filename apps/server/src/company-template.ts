import { applyStarter } from './starter.js';
import { logActivity } from './audit.js';
import { composeChart, packsForStarter, type ChartPackKey, type StarterKey } from '@buddy/core';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sql, type Kysely } from 'kysely';
import type { DB } from './db.js';
import { REPO_ROOT } from './config.js';
import { addMonths, DOC_CLASSES, isoDate, LOOKUP_SEEDS, parseIso, STANDARD_DOC_TYPES } from '@buddy/core';

interface ChartTemplate {
  accounts: Array<{ no: string; th: string; en: string | null; parent: string | null; level: number; group: string; control: boolean; side: string; dept: boolean }>;
  default_roles: Record<string, string>;
  journal_books: Array<{ code: string; prefix: string; th: string; en: string | null }>;
}

/**
 * แม่แบบผังบัญชีเดิม (แฟ้ม db/seed) — ไม่ใช้สร้างบริษัทใหม่แล้ว เพราะมีข้อมูลของกิจการอื่น (เลขบัญชีธนาคาร ชื่อคน) (HANDOFF 347)
 * th_en ยังใช้เทียบบทบาทบัญชีเงินเดือนของบริษัทที่สร้างจากผังนี้ก่อนหน้า (เงินเดือน › เติมบัญชีเงินเดือน)
 */
export type ChartTemplateKey = 'express' | 'th_en';
export async function loadChartTemplate(key: ChartTemplateKey): Promise<ChartTemplate> {
  return JSON.parse(await readFile(resolve(REPO_ROOT, `db/seed/chart_template_${key}.json`), 'utf8'));
}

/** กฎการลงบัญชี + เส้นทางสมุดรายวัน (db/generated/seed_company_template.sql) สำหรับบริษัท */
export async function applyPostingTemplate(execScript: (s: string) => Promise<void>, companyId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(companyId)) throw new Error('company id ไม่ถูกต้อง');
  const text = await readFile(resolve(REPO_ROOT, 'db/generated/seed_company_template.sql'), 'utf8');
  await execScript(text.replace(/:'company_id'/g, `'${companyId}'`));
}

/** สร้างปีบัญชี 12 งวดรายเดือน (คู่มือบทที่ 6) */
export async function createFiscalYear(db: Kysely<DB>, companyId: string, startIso: string, userId?: string) {
  const { y, m, d } = parseIso(startIso);
  const start = isoDate(y, m, d);
  const end = addDays(addMonths(start, 12), -1);
  const code = String(parseIso(end).y + 543);
  const exists = await db.selectFrom('gl_fiscal_year').select('id').where('company_id', '=', companyId).where('start_date', '=', start).where('deleted_at', 'is', null).executeTakeFirst();
  if (exists) return exists.id;
  const fy = await db.insertInto('gl_fiscal_year').values({ company_id: companyId, code, start_date: start, end_date: end, status: 'O', created_by: userId ?? null }).returning('id').executeTakeFirstOrThrow();
  for (let i = 0; i < 12; i++) {
    const ps = addMonths(start, i);
    const pe = addDays(addMonths(start, i + 1), -1);
    await db.insertInto('gl_period').values({ company_id: companyId, fiscal_year_id: fy.id, period_no: i + 1, start_date: ps, end_date: pe, created_by: userId ?? null }).execute();
  }
  return fy.id;
}

function addDays(iso: string, n: number) {
  const { y, m, d } = parseIso(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return isoDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ (packs · HANDOFF 347) + บทบาทบัญชี + สมุดรายวัน 00–04 · packs = null → สมุดรายวันอย่างเดียว (สร้างผังเอง/คัดลอก) */
export async function seedChart(db: Kysely<DB>, companyId: string, opts: { packs: ChartPackKey[] | null; legacy?: ChartTemplateKey }) {
  // legacy = ผังเดิมในแฟ้ม db/seed ใช้เฉพาะชุดทดสอบอัตโนมัติ (ตัวเลขบัญชีที่ชุดทดสอบเดิมอ้างถึง) — ผู้ใช้เลือกไม่ได้
  const t = opts.legacy ? await loadChartTemplate(opts.legacy) : composeChart(opts.packs?.length ? opts.packs : ['TRADE']);
  for (const b of t.journal_books) {
    await db.insertInto('gl_journal_book').values({ company_id: companyId, code: b.code, prefix: b.prefix, name_th: b.th, name_en: b.en }).onConflict((oc) => oc.doNothing()).execute();
  }
  if (!opts.packs?.length && !opts.legacy) return;
  const ids = new Map<string, string>();
  for (const a of [...t.accounts].sort((x, y) => x.level - y.level || x.no.localeCompare(y.no))) {
    const r = await db.insertInto('gl_account').values({
      company_id: companyId, account_no: a.no, name_th: a.th, name_en: a.en, parent_id: a.parent ? ids.get(a.parent) ?? null : null,
      level: a.level, account_group: a.group, is_control: a.control, normal_side: a.side, use_department: false, // แม่แบบ: ไม่บังคับแผนก (ตั้งเองภายหลัง)
    }).returning('id').executeTakeFirstOrThrow();
    ids.set(a.no, r.id);
  }
  for (const [role, no] of Object.entries(t.default_roles)) {
    const id = ids.get(no);
    if (id) await db.insertInto('gl_default_account').values({ company_id: companyId, role, account_id: id }).execute();
  }
}

export async function companySettings(db: Kysely<DB>, companyId: string): Promise<Record<string, unknown>> {
  const defs = await db.selectFrom('sys_setting_def').select(['key', 'default_value']).execute();
  const vals = await db.selectFrom('sys_setting').select(['key', 'value']).where('company_id', '=', companyId).where('branch_id', 'is', null).where('deleted_at', 'is', null).execute();
  const out: Record<string, unknown> = {};
  for (const d of defs) out[d.key] = d.default_value;
  for (const v of vals) out[v.key] = v.value;
  return out;
}

export async function setSetting(db: Kysely<DB>, companyId: string, key: string, value: unknown, userId?: string) {
  const module = key.split('.')[0]!.toUpperCase().slice(0, 10);
  const json = JSON.stringify(value);
  const cur = await db.selectFrom('sys_setting').select('id').where('company_id', '=', companyId).where('branch_id', 'is', null).where('key', '=', key).where('deleted_at', 'is', null).executeTakeFirst();
  if (cur) await db.updateTable('sys_setting').set({ value: sql`${json}::jsonb`, updated_by: userId ?? null }).where('id', '=', cur.id).execute();
  else await db.insertInto('sys_setting').values({ company_id: companyId, branch_id: null, module, key, value: sql`${json}::jsonb`, created_by: userId ?? null }).execute();
}

/** รายการตั้งต้นของตารางข้อมูลที่เพิ่มเองได้ (คำนำหน้าชื่อ ตำแหน่ง เงื่อนไขการชำระ … — docs/18 ข้อ 12) */
export async function seedLookups(db: Kysely<DB>, companyId: string) {
  for (const [type, rows] of Object.entries(LOOKUP_SEEDS)) {
    if (!rows.length) continue;
    await db.insertInto('md_lookup').values(rows.map((r, i) => ({ company_id: companyId, type_code: type, code: String(i + 1).padStart(2, '0'), name_th: r.th, name_en: r.en, status: 'A' })))
      .onConflict((oc) => oc.doNothing()).execute();
  }
}

/** ประเภทเอกสารมาตรฐาน (คู่มือบทที่ 9) สำหรับบริษัทใหม่ — สมุดรายวันตามรหัส 00–04 ที่สร้างพร้อมบริษัท */
export async function seedDocTypes(db: Kysely<DB>, companyId: string) {
  const books = new Map((await db.selectFrom('gl_journal_book').select(['id', 'code']).where('company_id', '=', companyId).where('deleted_at', 'is', null).execute()).map((b) => [b.code, b.id]));
  for (const t of STANDARD_DOC_TYPES) {
    await db.insertInto('md_doc_type').values({ company_id: companyId, code: t.code, doc_class: t.cls, module: DOC_CLASSES[t.cls]?.module ?? 'GL', name_th: t.th, name_en: t.en,
      journal_book_id: t.book ? books.get(t.book) ?? null : null, is_tax_invoice: ['IV', 'HS', 'DR', 'CN', 'AI', 'RE'].includes(t.cls) }).onConflict((oc) => oc.doNothing()).execute();
  }
}

/**
 * บริษัทใหม่จากแม่แบบมาตรฐาน (HANDOFF 154 บริษัทแรกอัตโนมัติ): บริษัท + สำนักงานใหญ่ + ปีบัญชี 12 งวด + ผังบัญชีสำเร็จรูปตามต้นแบบธุรกิจ (HANDOFF 347)/สมุดรายวัน + ประเภทเอกสาร + ตารางข้อมูลตั้งต้น
 * เหมือนหน้า "กำหนดบริษัทใหม่" แบบผังมาตรฐาน — กฎการลงบัญชี (applyPostingTemplate) เรียกหลัง commit
 * รหัสบริษัทซ้ำ = ต่อท้าย -2, -3 …
 */
export async function createStandardCompany(tx: Kysely<DB>, x: { tenantId: string; code: string; name_th: string; tax_id: string | null; fiscal_start: string; actor: string | null; starter?: StarterKey }) {
  const base = (x.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'CO').slice(0, 16);
  let code = base;
  for (let i = 2; await tx.selectFrom('sys_company').select('id').where('code', '=', code).where('deleted_at', 'is', null).executeTakeFirst(); i++) code = `${base}-${i}`;
  const c = await tx.insertInto('sys_company').values({ tenant_id: x.tenantId, code, name_th: x.name_th, tax_id: x.tax_id, created_by: x.actor }).returning('id').executeTakeFirstOrThrow();
  await tx.insertInto('sys_branch').values({ company_id: c.id, code: '00000', name: 'สำนักงานใหญ่', tax_branch_no: '00000', is_head_office: true, created_by: x.actor }).execute();
  await createFiscalYear(tx, c.id, x.fiscal_start, x.actor ?? undefined);
  await seedChart(tx, c.id, { packs: packsForStarter(x.starter) });
  await seedDocTypes(tx, c.id);
  await seedLookups(tx, c.id);
  // ข้อมูลตั้งต้นตามประเภทธุรกิจ (HANDOFF 160) — หน่วยนับ คลัง ธนาคาร แผนก ตารางข้อมูล กลุ่มบัญชี วิธีรับ/จ่ายชำระ
  const st = await applyStarter(tx, c.id, x.starter ?? 'TRADE', x.actor);
  if (st.added) await logActivity(tx, { companyId: c.id, userId: x.actor }, { module: 'SYS', action: 'STARTER_DATA', table: 'sys_company', rowId: c.id, detail: { template: st.template, added: st.added } });
  return { id: c.id, code };
}
