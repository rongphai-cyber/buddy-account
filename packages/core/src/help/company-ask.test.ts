import { describe, expect, it } from 'vitest';
import { ASK_QUESTIONS, ASK_SCHEMA, ASK_SYSTEM, answerFromDashboard, answerFromList, answerFromRegisters, answerFromVat, askAllZero, askFromAi, askOtherPeriods, askPrompt, askRangeFor, matchAskQuestions, readAskPeriod, scrubAskQuestion, type AskDashboard } from './company-ask.js';
import type { ReportResult } from '../reports.js';

const FY = { start: '2026-01-01', end: '2026-12-31' };
const TODAY = '2026-12-15';

describe('ผู้ช่วยข้อมูลบริษัท (แบบ ข): AI เข้าใจคำถามเท่านั้น ตัวเลขคำนวณในโปรแกรม', () => {
  it('ลบข้อมูลธุรกิจก่อนส่ง AI: เลขผู้เสียภาษี เบอร์โทร ยอดเงิน อีเมล เลขที่เอกสาร — วันที่ ปี และเลขสั้นยังอยู่', () => {
    const q = scrubAskQuestion('ลูกค้า 0105537095903 โทร 081-234-5678 ค้าง 1,250,000.00 ใบ IV2569/00012 อีเมล a.b@x.co.th ช่วง 1/3/2569 ถึง 31/3/2569 ปี 2569 5 อันดับ');
    for (const s of ['0105537095903', '081-234-5678', '1,250,000', 'IV2569/00012', 'a.b@x.co.th']) expect(q).not.toContain(s);
    for (const s of ['1/3/2569', '31/3/2569', 'ปี 2569', '5 อันดับ', '[ตัวเลข]', '[อีเมล]']) expect(q).toContain(s);
    expect(scrubAskQuestion('ก'.repeat(500)).length).toBe(300);
  });

  it('จับคำถามได้โดยไม่ใช้ AI (คำสำคัญ)', () => {
    const first = (t: string) => matchAskQuestions(t)[0]?.question.id;
    expect(first('เดือนนี้คีย์ขายไปกี่ใบ')).toBe('sales_docs');
    expect(first('ยอดขายเดือนที่แล้วเท่าไร')).toBe('sales');
    expect(first('ลูกหนี้ค้างเท่าไหร่')).toBe('ar');
    expect(first('เจ้าหนี้ค้างจ่าย')).toBe('ap');
    expect(first('ปีนี้กำไรเท่าไร')).toBe('profit');
    expect(first('เงินในธนาคารเหลือเท่าไร')).toBe('bank');
    expect(first('สินค้าขายดีเดือนนี้')).toBe('top_items');
    expect(first('VAT เดือนที่แล้ว')).toBe('vat');
    expect(first('สินค้าไหนใกล้หมด')).toBe('low_stock');
    expect(first('มีเช็ครับในมือเท่าไร')).toBe('cheques');
    expect(matchAskQuestions('สวัสดี')).toEqual([]);
    // ตัวอย่างของทุกคำถามจับได้ตรงข้อของตัวเอง
    for (const q of ASK_QUESTIONS) expect(first(q.example), q.example).toBe(q.id);
  });

  it('อ่านช่วงวันที่จากคำถาม: คำบอกเวลา ชื่อเดือน ปี พ.ศ. และวันที่', () => {
    const r = (t: string) => readAskPeriod(t, TODAY, FY);
    expect(r('เดือนนี้')).toEqual({ from: '2026-12-01', to: TODAY });
    expect(r('เดือนที่แล้ว')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(r('ปีนี้')).toEqual({ from: '2026-01-01', to: TODAY });
    expect(r('ปีที่แล้ว')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(r('ไตรมาสที่แล้ว')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(r('ไตรมาสนี้')).toEqual({ from: '2026-10-01', to: TODAY });
    expect(r('วันนี้')).toEqual({ from: TODAY, to: TODAY });
    expect(r('เมื่อวาน')).toEqual({ from: '2026-12-14', to: '2026-12-14' });
    expect(r('มีนาคม 2569')).toEqual({ from: '2026-03-01', to: '2026-03-31' });
    expect(r('ยอดขาย มี.ค.')).toEqual({ from: '2026-03-01', to: '2026-03-31' });
    expect(readAskPeriod('ยอดขาย ธ.ค.', '2026-06-10', FY)).toEqual({ from: '2025-12-01', to: '2025-12-31' });   // ไม่ระบุปี = เดือนนั้นล่าสุด
    expect(r('ทั้งปี 2568')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(r('1/3/2569 ถึง 31/3/2569')).toEqual({ from: '2026-03-01', to: '2026-03-31' });
    expect(r('ณ 30/11/2026')).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(r('ยอดขาย')).toBeNull();
    // ปีบัญชีไม่ตรงปีปฏิทิน (เริ่ม ต.ค.)
    const fy2 = { start: '2026-10-01', end: '2027-09-30' };
    expect(readAskPeriod('ปีที่แล้ว', TODAY, fy2)).toEqual({ from: '2025-10-01', to: '2026-09-30' });
    expect(readAskPeriod('ปีนี้', TODAY, fy2)).toEqual({ from: '2026-10-01', to: TODAY });
  });

  it('ช่วงที่ใช้จริงตามชนิดคำถาม + ค่าเริ่มต้น', () => {
    expect(askRangeFor('range', null, TODAY)).toEqual({ from: '2026-12-01', to: TODAY });
    expect(askRangeFor('asof', null, TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(askRangeFor('asof', { from: '2026-01-01', to: '2026-06-30' }, TODAY)).toEqual({ from: '2026-06-30', to: '2026-06-30' });
    expect(askRangeFor('month', null, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(askRangeFor('month', { from: '2026-11-01', to: '2026-11-30' }, TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(askRangeFor('range', { from: '2010-01-01', to: '2026-12-15' }, TODAY)).toEqual({ from: '2023-12-16', to: '2026-12-15' });
  });

  it('ข้อความถึง AI มีแค่คำถาม วันนี้ ปีบัญชี และรายการคำถาม · ผล AI ตรวจรูปแบบก่อนใช้', () => {
    const p = askPrompt('ยอดขายเดือนที่แล้ว', TODAY, FY);
    expect(p).toContain('วันนี้: 2026-12-15');
    expect(p).toContain('sales_docs:');
    expect(ASK_SYSTEM).toMatch(/คุณไม่เห็นข้อมูลบัญชี/);
    expect(ASK_SCHEMA.properties.question_id.enum).toContain('none');
    expect(askFromAi({ question_id: 'sales', from: '2026-11-01', to: '2026-11-30', as_of: '' }, 'x', TODAY, FY)).toMatchObject({ question: { id: 'sales' }, range: { from: '2026-11-01', to: '2026-11-30' } });
    // วันที่ผิดรูป/กลับด้าน = ใช้ที่อ่านเองจากข้อความ
    expect(askFromAi({ question_id: 'sales', from: '2569-11-01', to: 'x', as_of: '' }, 'เดือนที่แล้ว', TODAY, FY).range).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(askFromAi({ question_id: 'ar', from: '', to: '', as_of: '2026-06-30' }, '', TODAY, FY).range).toEqual({ from: '2026-06-30', to: '2026-06-30' });
    expect(askFromAi({ question_id: 'none', from: '', to: '', as_of: '' }, '', TODAY, FY).question).toBeNull();
    expect(askFromAi({ question_id: 'drop_table', from: '', to: '', as_of: '' }, '', TODAY, FY).question).toBeNull();
  });

  it('คำตอบจากแดชบอร์ด: ยอดขาย อายุหนี้ กำไร อันดับ', () => {
    const D: AskDashboard = {
      kpis: { current: { sales: '1000.50', purchases: '400.00', ar: '900.00', ap: '50.00', revenue: '1000.50', expense: '1200.00', profit: '-199.50', margin: '-19.94', cash_in: '10.00', cash_out: '20.00', cash_net: '-10.00', cash_vouchers: 3 } },
      trend: [{ docs: 2 }, { docs: 3 }],
      aging: { buckets: ['ยังไม่ถึงกำหนด', '1–30 วัน', '31–60 วัน', '61–90 วัน', 'เกิน 90 วัน'], ar: ['100.00', '200.10', '0.00', '0.00', '599.90'], ap: ['50.00', '0.00', '0.00', '0.00', '0.00'] },
      top_customers: [{ code: 'C1', name: 'ก', amount: '700.00' }], top_suppliers: [], top_items: [{ code: 'P1', name: 'สินค้า', qty: '3', amount: '10.00' }],
    };
    expect(answerFromDashboard('sales', D).figures.map((f) => f.value)).toEqual(['1000.50', '5']);
    const ar = answerFromDashboard('ar', D);
    expect(ar.figures[1]).toMatchObject({ value: '800.00', warn: true });
    expect(ar.lists[0]!.rows[4]).toMatchObject({ value: '599.90', warn: true });
    expect(answerFromDashboard('ap', D).figures[1]).toMatchObject({ value: '0.00' });
    expect(answerFromDashboard('profit', D).figures[2]).toMatchObject({ value: '-199.50', warn: true });
    expect(answerFromDashboard('top_customers', D).lists[0]!.rows[0]).toMatchObject({ label: '1. C1 ก', value: '700.00' });
    expect(answerFromDashboard('top_suppliers', D).lists).toEqual([]);
  });

  it('คำตอบจากรายงาน: นับเอกสารไม่นับที่ยกเลิก · VAT · รายการ', () => {
    const reg = (n: number, net: string): Pick<ReportResult, 'rows'> => ({ rows: [
      ...Array.from({ length: n }, () => ({ c: { no: 'x', net: '1.00' } })), { c: { no: 'c' }, muted: true }, { t: 'cont' as const, c: {} }, { t: 'total' as const, c: { party: `รวมทั้งสิ้น ${n} ใบ`, net } }] });
    const a = answerFromRegisters([{ label: 'ขายเงินเชื่อ', result: reg(3, '300.00') }, { label: 'ขายเงินสด', result: reg(2, '20.00') }]);
    expect(a.figures[0]!.value).toBe('5');
    expect(a.lists[0]!.rows).toEqual([{ label: 'ขายเงินเชื่อ 3 ใบ', value: '300.00', kind: 'money' }, { label: 'ขายเงินสด 2 ใบ', value: '20.00', kind: 'money' }]);
    const vat = answerFromVat({ rows: [{ t: 'group', c: { item: 'ภาษีขาย' } }, { c: { item: 'มูลค่าขายที่ต้องเสียภาษี', base: '1000.00', vat: '70.00', n: 2 } }, { c: { item: 'ขอคืนได้', base: '500.00', vat: '35.00', n: 1 } }, { t: 'total', c: { item: 'ภาษีที่ต้องชำระ', vat: '35.00' } }] });
    expect(vat.figures.map((f) => f.value)).toEqual(['70.00', '1000.00', '35.00', '35.00']);
    expect(vat.figures[3]).toMatchObject({ label: 'ภาษีที่ต้องชำระ', warn: true });
    const list = answerFromList('เช็ครับในมือ', { columns: [{ key: 'no', label: 'เลขที่', kind: 'mono' }, { key: 'party', label: 'ลูกค้า' }, { key: 'amount', label: 'จำนวนเงิน', kind: 'money' }],
      rows: [{ c: { no: 'CH1', party: 'ก', amount: '10.10' } }, { c: { no: 'CH2', party: 'ข', amount: '20.20' } }] }, null);
    expect(list).toMatchObject({ count: 2, total: '30.30' });
    expect(list.rows[0]).toMatchObject({ label: 'CH1 ก', value: '10.10' });
  });
  it('ดูช่วงอื่น: ไม่ซ้ำช่วงที่ตอบไปแล้ว · ณ วันที่ไม่มี · คำตอบเป็นศูนย์ทั้งหมดรู้ได้', () => {
    const sales = ASK_QUESTIONS.find((q) => q.id === 'sales')!;
    const p = askOtherPeriods(sales, { from: '2026-12-01', to: TODAY }, TODAY, FY);
    expect(p.map((x) => x.label)).toEqual(['เดือนที่แล้ว', 'ปีนี้', 'ปีที่แล้ว']);
    expect(p[1]).toEqual({ id: 'sales', label: 'ปีนี้', example: 'ยอดขาย ปีนี้' });
    expect(readAskPeriod(p[1]!.example, TODAY, FY)).toEqual({ from: '2026-01-01', to: TODAY });
    expect(askOtherPeriods(ASK_QUESTIONS.find((q) => q.id === 'vat')!, { from: '2026-12-01', to: '2026-12-31' }, TODAY, FY).map((x) => x.label)).toEqual(['เดือนที่แล้ว']);
    expect(askOtherPeriods(ASK_QUESTIONS.find((q) => q.id === 'ar')!, { from: TODAY, to: TODAY }, TODAY, FY)).toEqual([]);
    expect(askAllZero({ figures: [{ label: 'ยอดขาย', value: '0.00', kind: 'money' }, { label: 'ใบ', value: '0', kind: 'int' }], lists: [] })).toBe(true);
    expect(askAllZero({ figures: [{ label: 'ยอดขาย', value: null, kind: 'money' }, { label: 'ใบ', value: '1', kind: 'int' }], lists: [] })).toBe(false);
    expect(askAllZero({ figures: [], lists: [] })).toBe(false);
  });
});
