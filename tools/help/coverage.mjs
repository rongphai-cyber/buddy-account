// ผู้ช่วย Buddy — นับหน้าที่มีคำแนะนำจริง เทียบเมนูทั้งหมด แล้วเขียน docs/help_coverage.md (ขั้น 2 เติมหน้าที่ยังไม่มี)
// ใช้: pnpm help:coverage
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenMenu } from '../../packages/core/src/menu.ts';
import { findHelp, HELP_TOPICS, helpCoverage } from '../../packages/core/src/help/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const c = helpCoverage();
// ทุกเมนูที่มีหน้าจอ (รวมเมนูผู้ให้บริการ/เมนูซ่อน) · เมนูที่มี ?query ต้องได้หัวข้อของ query นั้น
const missing = new Set(c.missing.map((m) => m.code));
const rows = flattenMenu().filter((m) => m.route).map((m) => {
  const [p, q] = m.route.split('?');
  const ids = HELP_TOPICS.filter((t) => t.route === p && (!q || t.query) && (!q || findHelp(p, '?' + q)?.id === t.id)).map((t) => t.id);
  return `| ${missing.has(m.code) ? '—' : '✅'} | ${m.code} | ${m.label} | \`${m.route}\` | ${ids.join(', ')} |`;
});
const md = [
  '# ผู้ช่วย Buddy — ความครอบคลุมของคำแนะนำ',
  '',
  '> สร้างอัตโนมัติด้วย `pnpm help:coverage` จาก `packages/core/src/help` และ `packages/core/src/menu.ts` — อย่าแก้ไฟล์นี้เอง',
  '',
  `**มีคำแนะนำจริง ${c.covered} / ${c.total} เมนู** (หัวข้อทั้งหมด ${HELP_TOPICS.length} หัวข้อ) · ต้องครบ 100% — ชุดทดสอบ packages/core/src/help/help.test.ts ล้มถ้าเมนูใหม่ไม่มีหัวข้อ`,
  '',
  '| มี | รหัสเมนู | เมนู | ที่อยู่ | หัวข้อ |',
  '|---|---|---|---|---|',
  ...rows,
  '',
].join('\n');
writeFileSync(join(root, 'docs/help_coverage.md'), md, 'utf8');
console.log(`ผู้ช่วย Buddy: มีคำแนะนำ ${c.covered}/${c.total} เมนู · ${HELP_TOPICS.length} หัวข้อ → docs/help_coverage.md`);
