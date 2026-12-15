// ตรวจไฟล์คำแนะนำหนึ่งไฟล์ (ผู้ช่วย Buddy ขั้น 2) ก่อนรวมเข้า HELP_TOPICS
// ใช้: pnpm --filter @buddy/server exec tsx ../../tools/help/check-file.mjs ../../packages/core/src/help/<file>.ts
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { flattenMenu } from '../../packages/core/src/menu.ts';
import { ALIAS_ROUTES, HELP_TOPICS, routeLabel } from '../../packages/core/src/help/index.ts';

const file = resolve(process.argv[2]);
const mod = await import(pathToFileURL(file).href);
const topics = Object.values(mod).find((v) => Array.isArray(v));
if (!topics) { console.error('ไม่พบ export ที่เป็น HelpTopic[]'); process.exit(1); }
const routes = new Set([...flattenMenu().filter((m) => m.route).map((m) => m.route.split('?')[0]), ...ALIAS_ROUTES.map((a) => a.route)]);
const existing = new Set(HELP_TOPICS.map((t) => t.id));
const BAD = /express|คู่มือ|บทที่\s*\d|ISINFO|สันนิษฐาน|S-[A-Z]{2,3}-\d|Message#|ตามโปรแกรม|โปรแกรมเดิม/i;
const errs = [];
const ids = new Set();
for (const t of topics) {
  const at = `[${t.id}]`;
  if (!t.id || !t.route || !t.title || !t.what || typeof t.v !== 'number') errs.push(`${at} ต้องมี id route title what v`);
  if (ids.has(t.id) || existing.has(t.id)) errs.push(`${at} id ซ้ำ`);
  ids.add(t.id);
  if (!routes.has(t.route)) errs.push(`${at} route ${t.route} ไม่มีใน menu.ts`);
  if (t.route.includes('?')) errs.push(`${at} route ห้ามมี ? — ใช้ query`);
  if (t.what.length > 160) errs.push(`${at} what ยาว ${t.what.length} > 160`);
  for (const r of t.related ?? []) if (!routeLabel(r)) errs.push(`${at} related ${r} ไม่ใช่เมนู`);
  const text = JSON.stringify({ ...t, id: '', route: '', related: [] });
  if (BAD.test(text)) errs.push(`${at} มีคำต้องห้าม: ${text.match(BAD)[0]}`);
}
console.log(`${topics.length} หัวข้อ · ${errs.length ? errs.length + ' ปัญหา' : 'ผ่าน'}`);
for (const e of errs) console.log('  ✗', e);
process.exit(errs.length ? 1 : 0);
