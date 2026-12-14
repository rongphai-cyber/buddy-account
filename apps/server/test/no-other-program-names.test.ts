/**
 * HANDOFF 227 (เจ้าของ 30/11/2569): ห้ามเขียนชื่อโปรแกรมอื่นบนหน้าจอ/ข้อความ/เอกสารพิมพ์ — "จะเหมือนเรา copy โปรแกรมเค้ามา"
 * ยกเว้นส่วนนำเข้าข้อมูล (ต้องบอกว่านำเข้าจากโปรแกรมใด) · ดู docs/18_มาตรฐาน UX-UI ทุกโปรแกรม WTS.md
 * ตรวจข้อความในโค้ดของหน้าจอ (apps/web/src) แกนกลาง (packages/core/src) และ server (apps/server/src) — ไม่นับคำอธิบายในโค้ด (comment)
 * และชื่อตัวแปร/รหัส (เช่น express_rectype from_express importExpress IMPORT_EXPRESS)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELP_TOPICS } from '@buddy/core';

const ROOT = join(__dirname, '../../..');
const DIRS = ['apps/web/src', 'packages/core/src', 'apps/server/src'];
/** ส่วนนำเข้าข้อมูลจากโปรแกรมอื่น — ระบุชื่อโปรแกรมได้ (เจ้าของ 30/11/2569) + เครื่องมือภายในที่ผู้ใช้ไม่เห็น */
const ALLOW_FILES = [
  'apps/web/src/pages/settings/Import.tsx',          // หน้านำเข้าจากระบบบัญชีอื่น
  'packages/core/src/import-sources.ts',             // รายชื่อโปรแกรมต้นทางที่นำเข้าได้
  'apps/server/src/modules/express-import.ts',       // API นำเข้า (ขั้นตอน/ข้อความของหน้านำเข้า)
  'apps/server/src/import/',                         // ตัวนำเข้า (ความคืบหน้า/รายงานผลการนำเข้า)
  'apps/server/src/cli.ts',                          // คำสั่งบรรทัดคำสั่งของผู้ดูแล (import-express)
  'apps/server/src/data-fixes/',                     // แก้ข้อมูลครั้งเดียว (ข้อความภายใน)
];
/** ชื่อโปรแกรมอื่นที่ห้ามแสดง */
const NAMES = /(?<![A-Za-z_])(Express|EXPRESS)(?![A-Za-z_])/;
/** ชื่อที่ไม่ใช่โปรแกรม (บริษัทขนส่งในข้อมูลตั้งต้น) */
const NOT_PROGRAM = /(Kerry|Flash) Express/g;

const files = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  if (statSync(p).isDirectory()) return f === 'node_modules' ? [] : files(p);
  return /\.(tsx?)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts') ? [p] : [];
});

/** ลบคำอธิบายในโค้ด (block comment, // ที่ต้นบรรทัดหรือหลังช่องว่าง, -- ของ SQL) — คงจำนวนบรรทัดไว้ให้ชี้บรรทัดได้ถูก · ลบเกินได้ (ไม่ทำให้ผิดพลาดเกิน) */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((l) => l.replace(/(^|\s)\/\/.*$/, '$1').replace(/(^|\s)--\s.*$/, '$1'))
    .join('\n');
}

describe('HANDOFF 227: no other program names shown to users (except the data-import feature)', () => {
  it('stripComments keeps code and drops comments', () => {
    const out = stripComments("const a = 'x'; // Express\n/* Express\n */ <b>{/* Express */}ok</b>\nSELECT 1 -- Express\nhint: 'ย้ายมาจาก Express'");
    expect(out.split('\n').length).toBe(5);
    expect(out.split('\n').map((l) => l.replace(/\s+/g, ' ').trim())).toEqual(["const a = 'x';", '', '<b>{ }ok</b>', 'SELECT 1', "hint: 'ย้ายมาจาก Express'"]);
  });

  it('no "Express" in user-facing strings', () => {
    const hits: string[] = [];
    for (const dir of DIRS) {
      for (const p of files(join(ROOT, dir))) {
        const rel = relative(ROOT, p).split(sep).join('/');
        if (ALLOW_FILES.some((a) => (a.endsWith('/') ? rel.startsWith(a) : rel === a))) continue;
        stripComments(readFileSync(p, 'utf8')).split('\n').forEach((line, i) => {
          if (NAMES.test(line.replace(NOT_PROGRAM, ''))) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 160)}`);
        });
      }
    }
    expect(hits, 'ห้ามแสดงชื่อโปรแกรมอื่น — ใช้คำกลาง เช่น "ระบบเดิม" "ข้อมูลที่ย้ายมา" (ดู docs/18 · HANDOFF 227)').toEqual([]);
  });

  // เจ้าของ 15/12/2569: "การอ้างอิงไม่ควรจะระบุให้บุคคลอื่นเห็นว่าอ้างอิงมาจากไหน หรือตามคู่มือของโปรแกรมอื่น ๆ ... จะทำให้ดูเหมือนเรา copy ข้อมูลมา"
  it('no manual page/chapter references or source field names in user-facing strings', () => {
    const SOURCE = /คู่มือ\s*(หน้า|บทที่)|ค่าตามคู่มือ|บทที่\s*\d|ISINFO|สันนิษฐาน/;
    const hits: string[] = [];
    for (const dir of DIRS) {
      for (const p of files(join(ROOT, dir))) {
        const rel = relative(ROOT, p).split(sep).join('/');
        if (ALLOW_FILES.some((a) => (a.endsWith('/') ? rel.startsWith(a) : rel === a))) continue;
        stripComments(readFileSync(p, 'utf8')).split('\n').forEach((line, i) => {
          if (SOURCE.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 160)}`);
        });
      }
    }
    expect(hits, 'ห้ามแสดงที่มา (หน้า/บทของคู่มือ ชื่อฟิลด์ต้นทาง) บนหน้าจอ — เขียนคำอธิบายด้วยคำของเราเอง (ดู docs/18 ข้อ 5)').toEqual([]);
  });

  // ผู้ช่วย Buddy (เจ้าของ 15/12/2569): เนื้อหาคำแนะนำ (packages/core/src/help) อยู่ในชุดที่ตรวจ และตรวจตัวข้อความทุกหัวข้อตรง ๆ ด้วย
  it('help content (Buddy assistant) names no other program and cites no manual or source field', () => {
    const scanned = DIRS.flatMap((dir) => files(join(ROOT, dir))).map((p) => relative(ROOT, p).split(sep).join('/'));
    expect(scanned.filter((f) => f.startsWith('packages/core/src/help/')).length).toBeGreaterThanOrEqual(4);
    expect(HELP_TOPICS.length).toBeGreaterThan(10);
    const bad = HELP_TOPICS.flatMap((t) => {
      const text = JSON.stringify({ ...t, id: '', route: '', related: [] });
      return NAMES.test(text.replace(NOT_PROGRAM, '')) || /คู่มือ|บทที่\s*\d|ISINFO|สันนิษฐาน|S-[A-Z]{2,3}-\d/.test(text) ? [t.id] : [];
    });
    expect(bad, 'คำแนะนำต้องเขียนด้วยคำของเราเอง — ห้ามชื่อโปรแกรมอื่น คู่มือ บทที่ ชื่อฟิลด์/รหัสหน้าจอต้นทาง').toEqual([]);
  });
});
