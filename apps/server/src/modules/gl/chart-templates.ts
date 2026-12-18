import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sql } from 'kysely';
import { CHART_PACKS, composeChart, isChartPackKey, type ChartPackKey } from '@buddy/core';
import type { Db } from '../../db.js';
import { badRequest, parse, requireCompany } from '../../http.js';
import { logActivity } from '../../audit.js';
import { companySettings } from '../../company-template.js';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
export const maskRe = (mask: string) => new RegExp('^' + mask.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/9/g, '\\d').replace(/!/g, '.').replace(/X/gi, '[A-Za-z0-9]') + '$');
const packsQuery = z.string().default('').transform((v) => [...new Set(v.split(',').map((x) => x.trim().toUpperCase()).filter(isChartPackKey))] as ChartPackKey[]);
const packsBody = z.array(z.enum(CHART_PACKS.map((p) => p.key) as [ChartPackKey, ...ChartPackKey[]])).min(1, 'เลือกประเภทธุรกิจอย่างน้อย 1 แบบ');
const mustPacks = (p: ChartPackKey[]) => { if (!p.length) throw badRequest('เลือกประเภทธุรกิจอย่างน้อย 1 แบบ'); return p; };

/**
 * เปลี่ยนผังทั้งชุดได้เมื่อยังไม่เริ่มใช้งานจริงเท่านั้น (HANDOFF 347) — คืนเหตุผลที่ทำไม่ได้ (ว่าง = ทำได้)
 * ไม่มีรายการบันทึกบัญชี เอกสาร ยอดยกมา ยอดปีที่แล้ว งบประมาณ ยอดสินค้ายกมา
 */
export async function chartReplaceBlockers(db: Db, companyId: string): Promise<string[]> {
  const r = await sql<{ jl: string; doc: string; ob: string; py: string; bud: string; inv: string }>`SELECT
      (SELECT count(*) FROM gl_journal_line WHERE company_id = ${companyId} AND deleted_at IS NULL) AS jl,
      (SELECT count(*) FROM doc_header WHERE company_id = ${companyId} AND deleted_at IS NULL) AS doc,
      (SELECT count(*) FROM gl_balance WHERE company_id = ${companyId} AND deleted_at IS NULL AND opening <> 0) AS ob,
      (SELECT count(*) FROM gl_prior_year_balance WHERE company_id = ${companyId} AND deleted_at IS NULL) AS py,
      (SELECT count(*) FROM gl_budget WHERE company_id = ${companyId} AND deleted_at IS NULL) AS bud,
      (SELECT count(*) FROM gl_inventory_balance WHERE company_id = ${companyId} AND deleted_at IS NULL) AS inv`.execute(db);
  const n = r.rows[0]!;
  const out: string[] = [];
  if (Number(n.jl)) out.push(`มีรายการบันทึกบัญชีแล้ว ${Number(n.jl).toLocaleString('th-TH')} บรรทัด`);
  if (Number(n.doc)) out.push(`มีเอกสารแล้ว ${Number(n.doc).toLocaleString('th-TH')} ใบ`);
  if (Number(n.ob)) out.push('มียอดยกมาแล้ว');
  if (Number(n.py)) out.push('มียอดปีที่แล้ว');
  if (Number(n.bud)) out.push('มีงบประมาณแล้ว');
  if (Number(n.inv)) out.push('มียอดสินค้าคงเหลือยกมาแล้ว');
  return out;
}

/**
 * ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ (HANDOFF 347) — หน้าผังบัญชี:
 * 1 เพิ่มชุดบัญชี: เทียบกับผังของบริษัท · เพิ่มบัญชีที่ยังไม่มี · เติมชื่อภาษาอังกฤษจากชื่อไทยที่ตรงกัน (ใช้ได้ตลอด)
 * 2 เปลี่ยนผังทั้งชุด: เฉพาะบริษัทที่ยังไม่เริ่มใช้งาน (chartReplaceBlockers ว่าง)
 * ผังของบริษัทยังเพิ่ม/แก้/เปลี่ยนเลขได้ตามปกติที่หน้าผังบัญชี
 */
export function chartTemplateRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/v1/gl/chart-packs/preview', async (req) => {
    const a = requireCompany(req);
    const packs = mustPacks(parse(z.object({ packs: packsQuery }), req.query).packs);
    const t = composeChart(packs);
    const mine = await db.selectFrom('gl_account').select(['account_no', 'name_th', 'name_en']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
    const byNo = new Map(mine.map((m) => [m.account_no, m]));
    const enByTh = englishByThai(t.accounts);
    const mask = (await companySettings(db, a.companyId))['gl.account_mask'] as string | undefined;
    const re = mask ? maskRe(mask) : null;
    const blockers = await chartReplaceBlockers(db, a.companyId);
    return {
      packs, mask: mask ?? null, current_count: mine.length,
      accounts: t.accounts.map((x) => ({ ...x, exists: byNo.has(x.no), same_name: norm(byNo.get(x.no)?.name_th) === norm(x.th), fits_mask: !re || re.test(x.no) })),
      english_fillable: mine.filter((m) => !norm(m.name_en) && enByTh.has(norm(m.name_th))).length,
      replace: { allowed: !blockers.length, reasons: blockers, remove: mine.filter((m) => !t.accounts.some((x) => x.no === m.account_no)).length },
    };
  });

  app.post('/api/v1/gl/chart-packs/add', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ packs: packsBody, add: z.array(z.string()).max(1000).default([]), fill_english: z.boolean().default(false), overwrite_english: z.boolean().default(false) }), req.body);
    const t = composeChart(b.packs);
    const tpl = new Map(t.accounts.map((x) => [x.no, x]));
    const mask = (await companySettings(db, a.companyId))['gl.account_mask'] as string | undefined;
    const re = mask ? maskRe(mask) : null;
    return db.transaction().execute(async (tx) => {
      const mine = await tx.selectFrom('gl_account').select(['id', 'account_no', 'name_th', 'name_en', 'level', 'account_group', 'is_control']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      const byNo = new Map(mine.map((m) => [m.account_no, m]));
      const added: string[] = [];
      // เพิ่มบัญชีที่เลือก (บัญชีคุมที่ยังไม่มีเพิ่มให้ด้วย ตามลำดับจากบนลงล่าง)
      const need = new Set<string>();
      const walk = (no: string) => { const x = tpl.get(no); if (!x) throw badRequest(`ไม่มีบัญชี ${no} ในผังสำเร็จรูปที่เลือก`); if (byNo.has(no)) return; if (x.parent) walk(x.parent); need.add(no); };
      for (const no of b.add) walk(no);
      for (const no of [...need].sort((p, q) => tpl.get(p)!.level - tpl.get(q)!.level || p.localeCompare(q))) {
        const x = tpl.get(no)!;
        if (re && !re.test(no)) throw badRequest(`เลขบัญชี ${no} ไม่ตรงรูปแบบเลขบัญชีของบริษัท (${mask}) — เปลี่ยนรูปแบบที่ รายละเอียดกิจการ หรือเพิ่มเองที่หน้าผังบัญชี`);
        const parent = x.parent ? byNo.get(x.parent) : undefined;
        if (parent && !parent.is_control) throw badRequest(`บัญชีคุม ${parent.account_no} ในผังของบริษัทเป็นบัญชีย่อย — เพิ่ม ${no} ใต้บัญชีนี้ไม่ได้`);
        if (parent && parent.account_group !== x.group) throw badRequest(`หมวดบัญชีของ ${no} ไม่ตรงกับบัญชีคุม ${parent.account_no} ในผังของบริษัท`);
        const row = await tx.insertInto('gl_account').values({
          company_id: a.companyId, account_no: no, name_th: x.th, name_en: x.en, parent_id: parent?.id ?? null, level: parent ? parent.level + 1 : 1,
          account_group: x.group, is_control: x.control, normal_side: x.side, use_department: false, created_by: a.userId,
        }).returning(['id', 'account_no', 'name_th', 'name_en', 'level', 'account_group', 'is_control']).executeTakeFirstOrThrow();
        byNo.set(no, row); added.push(no);
      }
      // เติมชื่อภาษาอังกฤษ: ชื่อไทยตรงกันกับผังสำเร็จรูป (ไม่ทับชื่อที่มีอยู่ ถ้าไม่สั่ง)
      let filled = 0;
      if (b.fill_english) {
        const enByTh = englishByThai(t.accounts);
        for (const m of byNo.values()) {
          const en = enByTh.get(norm(m.name_th));
          if (!en || (norm(m.name_en) && !b.overwrite_english) || norm(m.name_en) === en) continue;
          await tx.updateTable('gl_account').set({ name_en: en, updated_by: a.userId }).where('id', '=', m.id).execute();
          filled++;
        }
      }
      await logActivity(tx, a, { module: 'GL', action: 'CHART_TEMPLATE', table: 'gl_account', detail: { packs: b.packs, added, filled } });
      return { added, filled };
    });
  });

  /**
   * เปลี่ยนผังทั้งชุดเป็นผังสำเร็จรูป (ก่อนเริ่มใช้งานจริง) — เลขเดิมที่มีในผังใหม่ = แก้ชื่อ/โครงในแถวเดิม (ที่อ้างถึงยังใช้ได้)
   * บัญชีเดิมที่ไม่มีในผังใหม่ = ลบ · ข้อมูลหลักที่อ้างบัญชีนั้น (กลุ่มบัญชีสินค้า วิธีรับ/จ่ายชำระ …) ย้ายไปบัญชีที่ทำหน้าที่เดียวกัน
   * (บทบาทบัญชีเดียวกัน หรือชื่อไทยเดียวกัน) · หาไม่ได้ = ว่าง (ช่องที่ว่างไม่ได้ → ไม่เปลี่ยน แจ้งที่ต้องแก้ก่อน)
   */
  app.post('/api/v1/gl/chart-packs/replace', async (req) => {
    const a = requireCompany(req);
    const b = parse(z.object({ packs: packsBody }), req.body);
    const t = composeChart(b.packs);
    return db.transaction().execute(async (tx) => {
      const blockers = await chartReplaceBlockers(tx, a.companyId);
      if (blockers.length) throw badRequest(`เปลี่ยนผังทั้งชุดไม่ได้: ${blockers.join(' · ')} — เปลี่ยนได้เฉพาะก่อนเริ่มบันทึกรายการ (ใช้ "เพิ่มชุดบัญชี" หรือแก้ทีละบัญชีแทน)`);
      const old = await tx.selectFrom('gl_account').select(['id', 'account_no', 'name_th']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      const oldByNo = new Map(old.map((o) => [o.account_no, o]));
      const idOf = new Map<string, string>();
      let updated = 0;
      const added: string[] = [];
      for (const x of [...t.accounts].sort((p, q) => p.level - q.level || p.no.localeCompare(q.no))) {
        const parent_id = x.parent ? idOf.get(x.parent) ?? null : null;
        const vals = { name_th: x.th, name_en: x.en, parent_id, level: x.level, account_group: x.group, is_control: x.control, normal_side: x.side, status: 'A' };
        const o = oldByNo.get(x.no);
        if (o) {
          await tx.updateTable('gl_account').set({ ...vals, updated_by: a.userId }).where('id', '=', o.id).execute();
          idOf.set(x.no, o.id); updated++;
        } else {
          const r = await tx.insertInto('gl_account').values({ company_id: a.companyId, account_no: x.no, ...vals, use_department: false, created_by: a.userId }).returning('id').executeTakeFirstOrThrow();
          idOf.set(x.no, r.id); added.push(x.no);
        }
      }
      const removed = old.filter((o) => !idOf.has(o.account_no));
      // บัญชีใหม่ที่ทำหน้าที่เดียวกัน: บทบาทเดิม → บทบาทเดียวกันในผังใหม่ · ไม่มีบทบาท → ชื่อไทยเดียวกัน (บัญชีย่อย)
      const roles = await tx.selectFrom('gl_default_account').select(['id', 'role', 'account_id']).where('company_id', '=', a.companyId).where('deleted_at', 'is', null).execute();
      const leafByName = new Map(t.accounts.filter((x) => !x.control).map((x) => [norm(x.th), idOf.get(x.no)!]));
      const target = new Map<string, string | null>();
      for (const o of removed) {
        const role = roles.find((r) => r.account_id === o.id && t.default_roles[r.role]);
        target.set(o.id, role ? idOf.get(t.default_roles[role.role]!)! : leafByName.get(norm(o.name_th)) ?? null);
      }
      // ทุกตารางที่อ้างบัญชี (จาก foreign key) ยกเว้นโครงผัง/บทบาท ที่จัดการเอง
      const remapped: Array<{ table: string; column: string; from: string; to: string | null }> = [];
      if (removed.length) {
        const fks = await sql<{ tbl: string; col: string; notnull: boolean }>`SELECT cl.relname AS tbl, at.attname AS col, at.attnotnull AS notnull
          FROM pg_constraint c JOIN pg_class cl ON cl.oid = c.conrelid JOIN pg_attribute at ON at.attrelid = c.conrelid AND at.attnum = ANY (c.conkey)
          WHERE c.contype = 'f' AND c.confrelid = 'gl_account'::regclass`.execute(tx);
        const ids = removed.map((o) => o.id);
        const noOf = new Map(removed.map((o) => [o.id, o.account_no]));
        const newNo = new Map([...idOf].map(([no, id]) => [id, no]));
        const stuck: string[] = [];
        for (const fk of fks.rows) {
          if (!/^[a-z_0-9]+$/.test(fk.tbl) || !/^[a-z_0-9]+$/.test(fk.col)) continue;
          if ((fk.tbl === 'gl_account' && fk.col === 'parent_id') || fk.tbl === 'gl_default_account') continue;
          const used = await sql<{ v: string }>`SELECT DISTINCT ${sql.ref(fk.col)}::text AS v FROM ${sql.table(fk.tbl)} WHERE ${sql.ref(fk.col)} IN (${sql.join(ids)})`.execute(tx);
          for (const u of used.rows) {
            const to = target.get(u.v) ?? null;
            if (!to && fk.notnull) { stuck.push(`${noOf.get(u.v)} (${fk.tbl})`); continue; }
            await sql`UPDATE ${sql.table(fk.tbl)} SET ${sql.ref(fk.col)} = ${to} WHERE ${sql.ref(fk.col)} = ${u.v}`.execute(tx);
            remapped.push({ table: fk.tbl, column: fk.col, from: noOf.get(u.v)!, to: to ? newNo.get(to) ?? null : null });
          }
        }
        if (stuck.length) throw badRequest(`บัญชีเดิมถูกใช้อยู่และหาบัญชีแทนในผังใหม่ไม่ได้: ${stuck.slice(0, 5).join(', ')}${stuck.length > 5 ? ` และอีก ${stuck.length - 5}` : ''} — แก้ข้อมูลที่ใช้บัญชีนั้นก่อน แล้วเปลี่ยนผังอีกครั้ง`);
        await tx.updateTable('gl_account').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', 'in', ids).execute();
      }
      // บัญชีเพื่อลงรายวัน: ตามผังใหม่ · บทบาทที่ผังใหม่ไม่มีแต่บัญชีเดิมยังอยู่ = คงไว้
      for (const r of roles) {
        const no = t.default_roles[r.role];
        if (no) await tx.updateTable('gl_default_account').set({ account_id: idOf.get(no)!, updated_by: a.userId }).where('id', '=', r.id).execute();
        else if (removed.some((o) => o.id === r.account_id)) await tx.updateTable('gl_default_account').set({ deleted_at: sql`now()` as never, updated_by: a.userId }).where('id', '=', r.id).execute();
      }
      const haveRole = new Set(roles.map((r) => r.role));
      for (const [role, no] of Object.entries(t.default_roles)) if (!haveRole.has(role)) await tx.insertInto('gl_default_account').values({ company_id: a.companyId, role, account_id: idOf.get(no)!, created_by: a.userId }).execute();
      const removedNos = removed.map((o) => o.account_no);
      await logActivity(tx, a, { module: 'GL', action: 'CHART_REPLACE', table: 'gl_account', detail: { packs: b.packs, accounts: t.accounts.length, added: added.length, updated, removed: removedNos, remapped } });
      return { accounts: t.accounts.length, added: added.length, updated, removed: removedNos.length, remapped: remapped.length };
    });
  });
}

/** ชื่อไทย → ชื่ออังกฤษ (ชื่อไทยที่มีหลายคำแปลไม่ใช้ เพื่อไม่เดา) */
function englishByThai(accounts: Array<{ th: string; en: string | null }>) {
  const m = new Map<string, Set<string>>();
  for (const x of accounts) if (x.en) { const k = norm(x.th); if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(norm(x.en)); }
  return new Map([...m].filter(([, v]) => v.size === 1).map(([k, v]) => [k, [...v][0]!]));
}
