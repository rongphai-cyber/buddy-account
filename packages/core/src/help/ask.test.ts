import { describe, expect, it } from 'vitest';
import { HELP_ASK_SYSTEM, helpAskPrompt, helpContext, helpDoc, scrubQuestion, searchHelp, topicLink } from './ask.js';
import { helpTopic } from './index.js';

describe('ผู้ช่วย Buddy ขั้น 2 — ถามผู้ช่วย (ฐานความรู้ = คำแนะนำของ Buddy เท่านั้น)', () => {
  it('ลบข้อมูลธุรกิจออกจากคำถามก่อนส่ง AI: เลขผู้เสียภาษี ยอดเงิน เบอร์โทร อีเมล เลขที่เอกสาร · ปุ่ม/ข้อสั้น ๆ ยังอยู่', () => {
    const q = scrubQuestion('ลูกค้า 0105537095903 โทร 081-234-5678 ยอด 1,250,000.00 ใบ IV2569/00012 ส่งที่ a.b@x.co.th กด F9 ข้อ 4 ไม่ได้');
    for (const s of ['0105537095903', '081-234-5678', '1,250,000', 'IV2569/00012', 'a.b@x.co.th']) expect(q).not.toContain(s);
    expect(q).toContain('[ตัวเลข]');
    expect(q).toContain('[อีเมล]');
    expect(q).toContain('F9');
    expect(q).toContain('ข้อ 4');
    expect(scrubQuestion('ก'.repeat(400)).length).toBe(300);
  });

  it('ค้นหัวข้อที่ใกล้คำถาม (ภาษาไทยไม่เว้นวรรค) · หัวข้อของหน้าที่เปิดอยู่มาก่อน', () => {
    expect(searchHelp('ยกเลิกใบสำคัญยังไง').map((x) => x.topic.route)).toContain('/gl/journals');
    expect(searchHelp('กระทบยอดเงินฝากธนาคาร')[0]?.topic.route).toBe('/fi/bank/reconcile');
    expect(searchHelp('???')).toEqual([]);
    const c = helpContext('วิธีตั้งรูปแบบรหัสสินค้า', '/fa/assets/new');
    expect(c.current?.id).toBe('fa.assets.form');
    expect(c.topics[0]?.id).toBe('fa.assets.form');
    expect(c.topics.length).toBeLessThanOrEqual(6);
    expect(new Set(c.topics.map((t) => t.id)).size).toBe(c.topics.length);
    expect(c.screen).toBeTruthy();
  });

  it('ข้อความที่ส่ง AI = หน้าจอ + คำแนะนำ + คำถาม · ลิงก์ของหัวข้อเปิดหน้าจอได้', () => {
    const t = helpTopic('settings.defaults.FA')!;
    expect(topicLink(t)).toBe('/settings/defaults?s=FA');
    expect(helpDoc(t)).toContain(t.what);
    const p = helpAskPrompt('ถามทดสอบ', { screen: 'ค่าเริ่มต้นแต่ละระบบ', topics: [t] }, 'en');
    expect(p).toContain('หน้าจอที่ผู้ใช้เปิดอยู่: ค่าเริ่มต้นแต่ละระบบ');
    expect(p).toContain('English');
    expect(p.trim().endsWith('คำถาม: ถามทดสอบ')).toBe(true);
    expect(HELP_ASK_SYSTEM).toMatch(/ตอบจาก "คำแนะนำของ Buddy" ที่ให้มาเท่านั้น/);
    expect(HELP_ASK_SYSTEM).toMatch(/ไม่ให้ความเห็นทางกฎหมายหรือภาษีเป็นข้อยุติ/);
  });
});
