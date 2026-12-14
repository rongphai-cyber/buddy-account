// ผู้ช่วย Buddy — นับหน้าที่มีคำแนะนำจริง เทียบเมนูทั้งหมด แล้วเขียน docs/help_coverage.md (ขั้น 2 เติมหน้าที่ยังไม่มี)
// ใช้: pnpm help:coverage
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenMenu, PLATFORM_MENUS } from '../../packages/core/src/menu.ts';
import { HELP_TOPICS, helpCoverage } from '../../packages/core/src/help/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const c = helpCoverage();
const byRoute = new Map();
for (const t of HELP_TOPICS) byRoute.set(t.route, [...(byRoute.get(t.route) ?? []), t.id]);
const rows = flattenMenu().filter((m) => m.route && m.nav !== false && !PLATFORM_MENUS.has(m.code)).map((m) => {
  const r = m.route.split('?')[0];
  const ids = byRoute.get(r) ?? [];
  return `| ${ids.length ? '✅' : '—'} | ${m.code} | ${m.label} | \`${m.route}\` | ${ids.join(', ')} |`;
});
const md = [
  '# ผู้ช่วย Buddy — ความครอบคลุมของคำแนะนำ',
  '',
  '> สร้างอัตโนมัติด้วย `pnpm help:coverage` จาก `packages/core/src/help` และ `packages/core/src/menu.ts` — อย่าแก้ไฟล์นี้เอง',
  '',
  `**มีคำแนะนำจริง ${c.covered} / ${c.total} เมนู** (หัวข้อทั้งหมด ${HELP_TOPICS.length} หัวข้อ) · เมนูที่ยังไม่มีแสดงแผงทั่วไป: ชื่อหน้า ปุ่มลัด และเมนูในกลุ่มเดียวกัน`,
  '',
  '| มี | รหัสเมนู | เมนู | ที่อยู่ | หัวข้อ |',
  '|---|---|---|---|---|',
  ...rows,
  '',
].join('\n');
writeFileSync(join(root, 'docs/help_coverage.md'), md, 'utf8');
console.log(`ผู้ช่วย Buddy: มีคำแนะนำ ${c.covered}/${c.total} เมนู · ${HELP_TOPICS.length} หัวข้อ → docs/help_coverage.md`);
