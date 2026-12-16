import { describe, expect, it } from 'vitest';
import { ASK_QUESTIONS, ASK_SCHEMA, ASK_SYSTEM, answerFromDashboard, answerFromList, answerFromRegisters, answerFromVat, askAllZero, askFromAi, askOtherPeriods, askPrompt, askRangeFor, matchAskQuestions, readAskPeriod, scrubAskQuestion, type AskDashboard,
  answerItemSales, answerOutstanding, answerPartyItems, answerPartyProfit, answerPartyTotals, askCodeTokens, askEntityText } from './company-ask.js';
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
  it('HANDOFF 336 ถามเจาะรายตัว: รหัส/เลขที่ในคำถาม · ชื่อจากคำถาม (ไม่ใช้ AI) · AI ตอบ entity', () => {
    expect(askCodeTokens('ค้นหาเอกสาร IV6912001 ของ C-0012 วันที่ 1/3/2569')).toEqual(['IV6912001', 'C-0012']);
    expect(askCodeTokens('ยอดขายให้ร้านสมใจ ปีนี้ 2569 ยอด 1,070.54')).toEqual([]);
    expect(askCodeTokens('ค้นหาสินค้า 11-SERV-000001 ราคา')).toEqual(['11-SERV-000001']);
    expect(askEntityText('ยอดขายให้ร้านสมใจ ปีนี้')).toBe('ร้านสมใจ');
    expect(askEntityText('ลูกค้า บริษัท ทองดี จำกัด ค้างชำระเท่าไร')).toBe('บริษัท ทองดี จำกัด');
    expect(askEntityText('ขายอะไรให้เขาบ้าง')).toBeNull();   // สรรพนาม = เรื่องที่คุยอยู่
    expect(askEntityText('แล้วกำไรล่ะ')).toBeNull();
    expect(askEntityText('ร้านนี้ค้างชำระเท่าไร')).toBeNull();
    // ไม่มี AI: ถามต่อเรื่องลูกค้า — มีคำถามเจาะรายตัวของลูกค้าในรายการที่จับได้ (server เลือกตามเรื่องที่คุย)
    for (const [t, id] of [['แล้วกำไรล่ะ', 'customer_profit'], ['ขายอะไรให้เขาบ้าง', 'customer_items'], ['ค้างชำระเท่าไร', 'customer_ar']] as const)
      expect(matchAskQuestions(t, 8).map((x) => x.question.id), t).toContain(id);
    expect(askEntityText('สินค้าขายได้เท่าไร เดือนนี้')).toBeNull();
    const ai = askFromAi({ question_id: 'customer_items', from: '', to: '', as_of: '', entity: 'ร้านสมใจ' }, 'ขายอะไรให้ร้านสมใจ', TODAY, FY);
    expect(ai.question?.id).toBe('customer_items');
    expect(ai.entity).toBe('ร้านสมใจ');
    expect(askFromAi({ question_id: 'customer_profit', from: '', to: '', as_of: '', entity: '' }, 'แล้วกำไรล่ะ', TODAY, FY).entity).toBeNull();
    expect(askFromAi({ question_id: 'sales', from: '', to: '', as_of: '', entity: 'ร้านสมใจ' }, 'ยอดขาย', TODAY, FY).entity).toBeNull();   // คำถามไม่ต้องมีตัวตน
    expect(askFromAi({ question_id: 'find_doc', from: '', to: '', as_of: '', entity: '[ตัวเลข]' }, 'หา IV6912001', TODAY, FY).entity).toBeNull();
    expect(ASK_SCHEMA.required).toContain('entity');
    const p = askPrompt('แล้วกำไรล่ะ', TODAY, FY, { topics: ['customer'], prev: 'ยอดขายให้ร้านสมใจ ปีนี้' });
    expect(p).toContain('กำลังคุยเรื่อง: ลูกค้ารายหนึ่ง');
    expect(p).toContain('คำถามก่อนหน้า: ยอดขายให้ร้านสมใจ ปีนี้');
    expect(askRangeFor('any', null, TODAY)).toEqual({ from: '', to: '' });
    expect(askOtherPeriods(ASK_QUESTIONS.find((q) => q.id === 'find_doc')!, { from: '', to: '' }, TODAY, FY)).toEqual([]);
  });
  type R = Pick<ReportResult, 'rows'>;
  it('HANDOFF 336 คำตอบจากรายงานเดิม: ยอดคู่ค้ารายเดือน สินค้าที่ขาย กำไรขั้นต้น ยอดสินค้า บิลค้าง', () => {
    const month: R = { rows: [{ c: { code: '11/2569', docs: 2, net: '100.00', gp: '30.00' } }, { c: { code: '12/2569', docs: 1, net: '50.00', gp: '-5.00' } }, { t: 'total' as const, c: { net: '150.00', cost: '125.00', gp: '25.00', pct: '16.67' } }] };
    const t = answerPartyTotals(month, true);
    expect(t.figures.map((f) => f.value)).toEqual(['150.00', '3', '25.00']);
    expect(t.lists[0]!.rows.map((r) => r.label)).toEqual(['11/2569', '12/2569']);
    expect(answerPartyTotals(month, false).figures).toHaveLength(2);
    const items: R = { rows: [{ c: { code: 'A', name: 'ข้าว', qty: '2', net: '20.00', gp: '5.00' } }, { c: { code: 'B', name: 'น้ำ', qty: '1.5000', net: '80.00', gp: '1.00' } }, { t: 'total' as const, c: { net: '100.00' } }] };
    const it = answerPartyItems(items);
    expect(it.figures.map((f) => f.value)).toEqual(['100.00', '2']);
    expect(it.lists[0]!.rows[0]).toMatchObject({ label: 'B น้ำ · จำนวน 1.5', value: '80.00' });
    const pr = answerPartyProfit(month, items);
    expect(pr.figures.map((f) => f.value)).toEqual(['150.00', '125.00', '25.00', '16.67']);
    expect(pr.lists[0]!.rows[0]!.label).toBe('A ข้าว');
    const is = answerItemSales(<R>{ rows: [{ c: { code: 'A', name: 'ข้าว', docs: 3, qty: '7', net: '70.00' } }, { t: 'total' as const, c: { net: '70.00', gp: '-1.00' } }] }, <R>{ rows: [{ c: { code: 'C1', name: 'ร้าน ก', net: '10.00' } }, { c: { code: 'C2', name: 'ร้าน ข', net: '60.00' } }] });
    expect(is.figures.map((f) => f.value)).toEqual(['70.00', '7', '3', '-1.00']);
    expect(is.figures[3]!.warn).toBe(true);
    expect(is.lists[0]!.rows[0]!.label).toBe('C2 ร้าน ข');
    const out = answerOutstanding(<R>{ rows: [{ t: 'group' as const, c: { no: 'C1' } }, { c: { no: 'IV2', date: '2026-12-01', due: '2026-12-31', out: '40.00', days: null }, link: '/sa/invoices/2' },
      { c: { no: 'IV1', date: '2026-10-01', due: '2026-10-31', out: '60.00', days: 46 }, link: '/sa/invoices/1' }, { t: 'total' as const, c: { out: '100.00' } }] }, 'B');
    expect(out.figures.map((f) => f.value)).toEqual(['100.00', '2', '60.00']);
    expect(out.figures[2]).toMatchObject({ label: 'เกินกำหนดแล้ว 1 ใบ', warn: true });
    expect(out.lists[0]!.rows[0]).toMatchObject({ label: 'IV1 ลงวันที่ 01/10/2569 · เกินกำหนด 46 วัน', value: '60.00', link: '/sa/invoices/1', warn: true });
  });
});
