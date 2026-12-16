/**
 * ผู้ช่วย Buddy ขั้น 2 — "ถามผู้ช่วย" (เจ้าของ 15/12/2569)
 * AI ตอบจากเนื้อหาคำแนะนำของ Buddy เท่านั้น: หัวข้อของหน้าที่เปิดอยู่ก่อน + หัวข้อที่ใกล้คำถามที่สุด
 * ไม่ส่งข้อมูลธุรกิจของลูกค้า: ส่งเฉพาะคำถาม (ลบตัวเลข/เลขผู้เสียภาษี/อีเมล/เบอร์โทรออกก่อน) ที่อยู่หน้าจอ และข้อความคำแนะนำ
 */
import type { HelpTopic } from './types.js';
import { findHelp, helpScreen, HELP_TOPICS, routeLabel } from './index.js';

/** ความยาวคำถามสูงสุด (ตัวอักษร) */
export const HELP_ASK_MAX = 300;
/** จำนวนหัวข้อที่ส่งให้ AI ต่อคำถาม */
export const HELP_ASK_TOPICS = 6;

/**
 * ลบข้อมูลที่อาจเป็นข้อมูลธุรกิจออกจากคำถามก่อนส่ง AI: อีเมล · ตัวเลขยาว (เลขผู้เสียภาษี เบอร์โทร เลขบัญชี เลขที่เอกสาร) · จำนวนเงิน
 * ปุ่ม/รหัสสั้น (F9 Alt+E ข้อ 4 ปี 2569) ยังอยู่ — ใช้ถามวิธีใช้ได้
 */
export function scrubQuestion(q: string): string {
  return q.normalize('NFC')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[อีเมล]')
    .replace(/[A-Za-z]{0,4}\d[\d\s,.\-/]{4,}\d/g, '[ตัวเลข]')   // 0105537095903 · 081-234-5678 · 1,250,000.00 · IV2569/00012
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, HELP_ASK_MAX);
}

/** ข้อความของหัวข้อหนึ่ง (ฐานความรู้ที่ส่งให้ AI และใช้ค้น) */
export function helpDoc(t: HelpTopic): string {
  const lines = [`# ${t.title} (ที่อยู่ ${t.route}${t.sub ?? ''}${t.query ? '?' + new URLSearchParams(t.query).toString() : ''})`, `หน้านี้ใช้ทำอะไร: ${t.what}`];
  if (t.steps?.length) lines.push('ทำอย่างไร:', ...t.steps.map((s, i) => `${i + 1}. ${s}`));
  if (t.fields?.length) lines.push('ช่องสำคัญ:', ...t.fields.map((f) => `- ${f.name}: ${f.text}`));
  if (t.fixes?.length) lines.push('ปัญหาที่พบบ่อย:', ...t.fixes.map((f) => `- ${f.name}: ${f.text}`));
  if (t.related?.length) lines.push('เกี่ยวข้อง: ' + t.related.map((r) => `${routeLabel(r) ?? r} (${r})`).join(' · '));
  return lines.join('\n');
}

/** ชิ้นคำสำหรับค้น: คำภาษาอังกฤษ/ตัวเลขทั้งคำ + ภาษาไทยเป็นคู่อักษร (ภาษาไทยไม่เว้นวรรค) */
export function grams(s: string): Set<string> {
  const out = new Set<string>();
  const low = s.toLowerCase();
  for (const w of low.match(/[a-z0-9+]{2,}/g) ?? []) out.add(w);
  for (const run of low.match(/[฀-๿]+/g) ?? []) {
    const t = run.replace(/[ัิ-ฺ็-๎]/g, '');   // ตัดสระบน/ล่าง วรรณยุกต์ (สะกดต่างกันเล็กน้อยยังเจอ)
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  }
  return out;
}
const INDEX = new Map<string, Set<string>>();
const gramsOf = (t: HelpTopic) => { let g = INDEX.get(t.id); if (!g) { g = grams(`${t.title} ${t.title} ${t.what} ${(t.steps ?? []).join(' ')} ${(t.fields ?? []).map((f) => f.name + ' ' + f.text).join(' ')} ${(t.fixes ?? []).map((f) => f.name + ' ' + f.text).join(' ')}`); INDEX.set(t.id, g); } return g; };

/** หัวข้อที่ใกล้คำถามที่สุด (คะแนน = สัดส่วนชิ้นคำของคำถามที่พบในหัวข้อ · ชื่อหัวข้อนับสองเท่า) */
export function searchHelp(question: string, max = HELP_ASK_TOPICS): Array<{ topic: HelpTopic; score: number }> {
  const q = grams(question);
  if (!q.size) return [];
  return HELP_TOPICS.map((topic) => {
    const g = gramsOf(topic);
    let hit = 0;
    for (const x of q) if (g.has(x)) hit++;
    const title = grams(topic.title);
    let tHit = 0;
    for (const x of q) if (title.has(x)) tHit++;
    return { topic, score: (hit + tHit) / q.size };
  }).filter((x) => x.score > 0.15).sort((a, b) => b.score - a.score).slice(0, max);
}

/** หัวข้อที่ส่งให้ AI: หัวข้อของหน้าที่เปิดอยู่ก่อน แล้วหัวข้อที่ใกล้คำถาม (ไม่ซ้ำ) */
export function helpContext(question: string, pathname: string, search = ''): { screen: string | null; current: HelpTopic | null; topics: HelpTopic[] } {
  const current = findHelp(pathname, search);
  const screen = helpScreen(pathname, search)?.label ?? null;
  const topics = [...(current ? [current] : []), ...searchHelp(question).map((x) => x.topic).filter((t) => t.id !== current?.id)].slice(0, HELP_ASK_TOPICS);
  return { screen, current, topics };
}

/** ที่อยู่ของหัวข้อเป็นลิงก์เปิดหน้าจอ (ใส่ ?query · หน้าย่อย) */
export const topicLink = (t: HelpTopic) => `${t.route}${t.sub ?? ''}${t.query ? '?' + new URLSearchParams(t.query).toString() : ''}`;

export const HELP_ASK_SYSTEM = [
  'คุณคือ "ผู้ช่วย Buddy" ในโปรแกรมบัญชี Buddy Account ตอบคำถามวิธีใช้โปรแกรมให้พนักงานบัญชีและเจ้าของกิจการ',
  'กติกา:',
  '1. ตอบจาก "คำแนะนำของ Buddy" ที่ให้มาเท่านั้น ห้ามเดาความสามารถหรือเมนูที่ไม่มีในคำแนะนำ',
  '2. ถ้าคำแนะนำไม่มีคำตอบ ให้ found = false แล้วบอกตรง ๆ ว่ายังไม่มีคำแนะนำเรื่องนี้ พร้อมแนะนำหน้าจอที่ใกล้ที่สุดจากคำแนะนำ',
  '3. ไม่ให้ความเห็นทางกฎหมายหรือภาษีเป็นข้อยุติ — บอกว่าโปรแกรมทำอะไรและตั้งค่าที่หน้าไหน และแนะนำให้ตรวจกับผู้สอบบัญชีหรือกรมสรรพากรเมื่อเป็นเรื่องข้อกฎหมาย',
  '4. ตอบสั้น ชัด เป็นขั้นตอนเมื่อเหมาะ ใช้ชื่อปุ่ม/ช่องตามที่อยู่ในคำแนะนำ ไม่เกิน 8 บรรทัด',
  '5. ตอบเป็นภาษาเดียวกับคำถาม (ไทย หรือ อังกฤษ)',
  '6. links = ที่อยู่หน้าจอ (ขึ้นต้นด้วย /) จากคำแนะนำที่เกี่ยวข้องกับคำตอบ ไม่เกิน 4 ที่ ห้ามแต่งที่อยู่เอง',
  '7. ห้ามพูดถึงโปรแกรมบัญชีอื่น ห้ามอ้างคู่มือ',
].join('\n');

export const HELP_ASK_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'คำตอบ (ข้อความธรรมดา ขึ้นบรรทัดใหม่ได้)' },
    found: { type: 'boolean', description: 'true = คำแนะนำที่ให้มามีคำตอบ' },
    links: { type: 'array', items: { type: 'string' }, description: 'ที่อยู่หน้าจอที่เกี่ยวข้อง เช่น /gl/journals' },
  },
  required: ['answer', 'found', 'links'],
  additionalProperties: false,
} as const;

/** ข้อความที่ส่ง AI: หน้าจอที่เปิดอยู่ + คำแนะนำ + คำถาม (ผ่าน scrubQuestion แล้ว) */
export function helpAskPrompt(question: string, ctx: { screen: string | null; topics: HelpTopic[] }, lang: 'th' | 'en'): string {
  return [
    `หน้าจอที่ผู้ใช้เปิดอยู่: ${ctx.screen ?? '(ไม่ทราบ)'}`,
    `ภาษาหน้าจอ: ${lang === 'en' ? 'English' : 'ไทย'}`,
    '',
    '=== คำแนะนำของ Buddy ===',
    ctx.topics.length ? ctx.topics.map(helpDoc).join('\n\n') : '(ไม่พบหัวข้อที่เกี่ยวข้อง)',
    '=== จบคำแนะนำ ===',
    '',
    `คำถาม: ${question}`,
  ].join('\n');
}

/**
 * HANDOFF 339 (เจ้าของ 16/12/2569 "กล่องเล็กอ่านยาก"): คำตอบวิธีใช้งานอ่านง่าย — ขั้นตอน "1) … 2) …" ที่เขียนต่อกันบรรทัดเดียว
 * แยกเป็นบรรทัดละข้อ และ "หมายเหตุ:" ขึ้นบรรทัดใหม่ · คำตอบที่ขึ้นบรรทัดอยู่แล้วไม่แตะ
 * นับเป็นขั้นตอนเฉพาะเลขที่เรียง 1 2 3 … ต่อกัน (ไม่แยกเลขอื่น เช่น ภ.ง.ด. 3)
 */
export function helpAnswerLines(text: string): string {
  const s = text.trim();
  if (s.includes('\n')) return s;
  const re = /(^|\s)(\d{1,2})[).]\s/g;
  const cut: number[] = [];
  let want = 1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (Number(m[2]) !== want) continue;
    cut.push(m.index + m[1]!.length);
    want++;
  }
  let out = s;
  if (cut.length >= 2) for (const i of cut.reverse()) if (i > 0) out = out.slice(0, i).trimEnd() + '\n' + out.slice(i);
  return out.replace(/\s+(หมายเหตุ\s*[:：]|Note\s*:)/g, '\n$1');
}

/** คำถามแบบ "ทำอย่างไร / อยู่ที่ไหน" (ถามวิธีใช้) — ไม่ใช่คำถามตัวเลขของบริษัท (แผงวิธีใช้งานไม่เสนอปุ่มไปถามตัวเลข) */
export function askLooksHowTo(question: string): boolean {
  return /(ยังไง|ยังงัย|อย่างไร|ทำไง|ทำยังไง|วิธี|ทำไม|ได้ไหม|ได้มั้ย|ได้หรือไม่|ได้รึเปล่า|ตรงไหน|ที่ไหน|เมนูไหน|หน้าไหน|\bhow\b|\bwhere\b|\bwhy\b)/i.test(question);
}
