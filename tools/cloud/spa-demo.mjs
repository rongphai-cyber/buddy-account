// ใส่ข้อมูลตัวอย่าง (สำหรับทดสอบและนำเสนอลูกค้า) ให้บริษัทหนึ่งใน WTS-Spa บนคลาวด์ — เจ้าของสั่ง 02/12/2569 · HANDOFF 231 · docs/18 ข้อ 15 · เจ้าของรันเอง (ผู้ช่วยไม่เขียนฐานจริง)
//
//   node tools/cloud/spa-demo.mjs "บริษัท WTS Spa จำกัด"             ใส่ข้อมูลตัวอย่างในฐาน wtsspa ของโปรเจกต์ wts-prod (อ่าน .data/cloud-prod.env)
//   node tools/cloud/spa-demo.mjs "บริษัท WTS Spa จำกัด" --dry-run   ดูอย่างเดียวว่าจะเพิ่มอะไร (ไม่บันทึก) · --days=60 เปลี่ยนจำนวนวันย้อนหลัง
//   node tools/local-pg/pg.mjs run -- node tools/cloud/spa-demo.mjs "<บริษัท>" --local <ฐาน>
//                                                                   ซ้อมกับ PostgreSQL ในเครื่อง (ฐานซ้อมที่ระบุ) — ไม่แตะคลาวด์
//
// - โปรแกรมใส่ข้อมูลเป็นของ WTS-Spa (E:/WTS-Spa หรือ WTSSPA_ROOT · apps/server/src/demo/present-cli.ts · WTS-Spa HANDOFF "ข้อมูลตัวอย่างสำหรับทดสอบและนำเสนอลูกค้า"):
//   เพิ่มอย่างเดียว · รันซ้ำได้ · เฉพาะบริษัทที่ระบุ · บันทึกผ่านโค้ดเดียวกับหน้าจอในนามเจ้าของบริษัท (RLS + ประวัติ "ระบบ") · ข้อมูลสมมุติทั้งหมด ·
//   ไม่สร้างรายการที่จะส่งเข้า Buddy (ปิดวันย้อนหลังเฉพาะเมื่อปลายทางของบริษัท = ไม่ส่ง)
// - ส่ง WTSSPA_SECRET_KEY จาก .data/cloud-prod.env ให้โปรแกรมย่อยทางตัวแปรแวดล้อม (ข้อมูลสุขภาพสมมุติ 2 คน เข้ารหัสด้วยกุญแจของคลาวด์) · ซ้อมในเครื่อง = ไม่ส่ง
// - ไม่พิมพ์ URL / รหัสผ่าน / ชื่อเครื่อง / กุญแจ (ปิดบังทุกบรรทัดของโปรแกรมย่อย) · รายงาน .data/spa-demo-report.md
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SPA = resolve(process.env.WTSSPA_ROOT ?? 'E:/WTS-Spa');
const CLI = join(SPA, 'apps/server/src/demo/present-cli.ts');
const TSX = join(SPA, 'apps/server/node_modules/tsx/dist/cli.mjs');
const ENV_FILE = join(ROOT, '.data/cloud-prod.env');
const REPORT = join(ROOT, '.data/spa-demo-report.md');

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const localDb = opt('--local');
// ชื่อบริษัทมีเว้นวรรค — บาง shell (เช่น ผ่าน pg.mjs run บน Windows) แยกเป็นหลายคำ → รวมคำที่ไม่ใช่ตัวเลือกกลับเป็นชื่อเดียว
const company = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--local').join(' ').trim() || undefined;
const DRY = argv.includes('--dry-run');
const days = argv.find((a) => /^--days=\d+$/.test(a));

const secrets = new Set();
function addSecrets(u) {
  secrets.add(u);
  try {
    const x = new URL(u);
    for (const s of [x.password, x.hostname, x.host, decodeURIComponent(x.username)]) if (s && s.length >= 3 && s !== 'postgres') secrets.add(s);
    const ref = decodeURIComponent(x.username).split('.')[1];
    if (ref && ref.length >= 6) secrets.add(ref);
  } catch { /* */ }
}
const mask = (text) => {
  let t = String(text ?? '').replace(/postgres(?:ql)?:\/\/[^\s'"`)]+/gi, 'postgres://***');
  for (const s of [...secrets].sort((a, b) => b.length - a.length)) t = t.split(s).join('***');
  return t;
};
const log = [];
const out = (l = '') => { const m = mask(l); log.push(m); console.log(m); };
const finish = (ok) => {
  try { writeFileSync(REPORT, `${log.join('\n')}\n\n${ok ? '✓ เสร็จ' : '✗ ไม่เสร็จ'} — ${new Date().toISOString()}\n`, 'utf8'); } catch { /* */ }
  console.log(ok ? '\n✓ เสร็จ' : '\n✗ ไม่เสร็จ (ดูด้านบน)');
  process.exit(ok ? 0 : 1);
};
const fail = (m) => { out(`✗ ${m}`); finish(false); };

const withDb = (url, db) => { const u = new URL(url); u.pathname = `/${db}`; return u.toString(); };
function envValue(key) {
  if (!existsSync(ENV_FILE)) fail('ไม่พบ .data/cloud-prod.env');
  for (const raw of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const l = raw.trim();
    if (l.startsWith(`${key}=`)) {
      const v = l.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
      if (v && !v.includes('<') && !v.includes('YOUR-')) return v;
    }
  }
  return null;
}

out(`# ใส่ข้อมูลตัวอย่าง WTS-Spa — ${new Date().toISOString()}`);
if (!company) fail('ระบุชื่อหรือรหัสบริษัท เช่น node tools/cloud/spa-demo.mjs "บริษัท WTS Spa จำกัด"');
if (!existsSync(CLI)) fail(`ไม่พบ ${CLI} — WTS-Spa ในเครื่องนี้ยังไม่มีโปรแกรมใส่ข้อมูลตัวอย่าง (git pull ใน ${SPA})`);
if (!existsSync(TSX)) fail(`ไม่พบ ${TSX} — รัน pnpm install ใน ${SPA}`);

let url;
let key = null;
if (localDb) {
  if (!process.env.DATABASE_URL) fail('--local ต้องรันผ่าน node tools/local-pg/pg.mjs run -- ...');
  if (/^(buddy|wtspos|wtsliving|wtsspa|wtshr|postgres)$/.test(localDb)) fail(`--local ใช้ชื่อฐาน ${localDb} ไม่ได้ — ใช้ฐานซ้อม`);
  url = withDb(process.env.DATABASE_URL, localDb);
  out(`โหมดซ้อม: PostgreSQL ในเครื่อง ฐาน ${localDb} (ไม่ส่งกุญแจคลาวด์ — ข้ามข้อมูลสุขภาพสมมุติ)`);
} else {
  const project = envValue('SUPABASE_PROJECT_URL');
  if (!project) fail('ไม่พบ SUPABASE_PROJECT_URL ใน .data/cloud-prod.env');
  url = withDb(project, 'wtsspa');
  key = envValue('WTSSPA_SECRET_KEY');
  if (key) secrets.add(key);
  out('ปลายทาง: ฐาน wtsspa ในโปรเจกต์ wts-prod');
  if (!key) out('ไม่พบ WTSSPA_SECRET_KEY ใน .data/cloud-prod.env — ข้ามข้อมูลสุขภาพสมมุติ (ส่วนอื่นใส่ตามปกติ)');
}
addSecrets(url);
out(`บริษัท: ${company}`);
out(DRY ? 'โหมดดูอย่างเดียว (--dry-run) — ไม่บันทึก' : 'โหมดใส่ข้อมูล (เพิ่มอย่างเดียว · รันซ้ำได้)');

const env = { ...process.env, DATABASE_URL: url, PRESENT_COMPANY: company, NO_COLOR: '1' };
for (const k of ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'WTSSPA_DATA_DIR', 'WTSSPA_SECRET_KEY']) delete env[k];
if (key) env.WTSSPA_SECRET_KEY = key;
const code = await new Promise((done) => {
  const ch = spawn(process.execPath, [TSX, CLI, ...(DRY ? ['--dry-run'] : []), ...(days ? [days] : [])], { cwd: join(SPA, 'apps/server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const pipe = (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) out(`  ${l}`); };
  ch.stdout.on('data', pipe);
  ch.stderr.on('data', pipe);
  ch.on('close', (c) => done(c));
  ch.on('error', (e) => { out(`  ${e}`); done(-1); });
});
finish(code === 0);
