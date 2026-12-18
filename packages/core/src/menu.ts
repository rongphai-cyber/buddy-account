/**
 * เมนูหลักของ Buddy Account — เรียงตามเมนูโปรแกรม Express (คู่มือบทที่ 3 หน้า 27)
 * code ใช้กำหนดสิทธิ์ (sys_menu.code) · route = หน้าจอบนเว็บ (ว่าง = ยังไม่ได้ทำ ดูเฟส)
 * screens = รหัสหน้าจอในคู่มือที่เมนูนี้ครอบคลุม (ดู docs/04_ความครอบคลุมหน้าจอ.md)
 */
export interface MenuItem {
  code: string;
  label: string;
  route?: string;
  phase: 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8';
  screens?: string[];
  children?: MenuItem[];
  /** false = มีรหัสไว้กำหนดสิทธิ์ แต่ไม่แสดงในแถบเมนู/ค้นหาเมนู (เช่น หน้าเลือกโปรแกรม — เปิดจากปุ่ม ▦ WTS บนแถบบน) */
  nav?: false;
}

const m = (code: string, label: string, phase: MenuItem['phase'], route?: string, screens?: string[]): MenuItem => ({ code, label, phase, route, screens });
const g = (code: string, label: string, phase: MenuItem['phase'], children: MenuItem[]): MenuItem => ({ code, label, phase, children });

export const MENU: MenuItem[] = [
  g('PU', 'ซื้อ', 'P3', [
    m('PU.AE', 'จ่ายเงินมัดจำ', 'P3', '/pu/deposits', ['ch11:S-PU-02']),
    m('PU.PO', 'ใบสั่งซื้อ', 'P3', '/pu/orders', ['ch11:S-PU-01']),
    m('PU.RR', 'ซื้อเงินเชื่อ / ซื้อเงินสด', 'P3', '/pu/invoices', ['ch11:S-PU-03', 'ch26:S-AP-03']),
    m('PU.OE', 'บันทึกค่าใช้จ่ายอื่น ๆ', 'P3', '/pu/other-expense', ['ch11:S-PU-08', 'ch26:S-AP-05']),
    m('PU.SUP', 'รายละเอียดผู้จำหน่าย', 'P2', '/ap/suppliers', ['ch07:S-AP-01', 'ch26:S-AP-08']),
    m('PU.EXP', 'รายละเอียดค่าใช้จ่ายอื่น ๆ', 'P2', '/ap/other-expenses', ['ch07:S-AP-02', 'ch26:S-AP-02']),
  ]),
  g('SA', 'ขาย', 'P3', [
    m('SA.QT', 'ใบเสนอราคา', 'P3', '/sa/quotations', ['ch12:S-QT-01']),
    m('SA.AI', 'รับเงินมัดจำ', 'P3', '/sa/deposits', ['ch12:S-AI-01']),
    m('SA.RD', 'คืนเงินมัดจำ', 'P3', '/sa/deposit-refunds'),
    m('SA.SO', 'ใบสั่งขาย', 'P3', '/sa/orders', ['ch12:S-SO-01']),
    m('SA.IV', 'ขายเงินเชื่อ / ขายเงินสด', 'P3', '/sa/invoices', ['ch12:S-IV-01', 'ch12:S-CS-01']),
    m('SA.OI', 'บันทึกรายได้อื่น ๆ', 'P3', '/sa/other-income', ['ch12:S-OI-01']),
    m('SA.CUS', 'รายละเอียดลูกค้า', 'P2', '/ar/customers', ['ch07:S-AR-01']),
    m('SA.INC', 'รายละเอียดรายได้อื่น ๆ', 'P2', '/ar/other-incomes', ['ch07:S-SO-02']),
    m('SA.SLM', 'รายละเอียดพนักงานขาย', 'P2', '/ar/salespersons', ['ch07:S-SO-01']),
    // ค่าคอมมิชชั่น (HANDOFF 230 — Express มีเพียงอัตรา % ต่อพนักงานขาย)
    m('SA.COMS', 'แบบค่าคอมมิชชั่น', 'P3', '/sa/commission-schemes'),
    m('SA.COM', 'คำนวณค่าคอมมิชชั่น / ตั้งค้างจ่าย', 'P3', '/sa/commissions'),
  ]),
  g('FI', 'การเงิน', 'P3', [
    g('FI.AR', 'ลูกหนี้', 'P3', [
      m('FI.AR.BI', 'ใบวางบิล', 'P3', '/fi/ar/bills', ['ch12:S-BI-01']),
      m('FI.AR.BD', 'บันทึกวันนัดรับชำระเงิน', 'P3', '/fi/ar/bill-appointments', ['ch12:S-BI-02']),
      m('FI.AR.DR', 'ใบเพิ่มหนี้', 'P3', '/fi/ar/debit-notes', ['ch12:S-DR-01']),
      m('FI.AR.SR', 'ลดหนี้ / รับคืนสินค้า', 'P3', '/fi/ar/credit-notes', ['ch12:S-SR-01']),
      m('FI.AR.RE', 'รับชำระหนี้', 'P3', '/fi/ar/receipts', ['ch12:S-RE-01', 'ch12:S-PM-01']),
      m('FI.AR.OB', 'บันทึกรายการลูกหนี้คงค้าง-ยกมา', 'P3', '/fi/ar/opening', ['ch08:S-OB-04']),
      // เงินมัดจำยกมา (HANDOFF ข้อ 86 91 — Express ไม่มี): ใบมัดจำรับ AI ยกมาที่ WTS-Living ส่ง หรือคีย์ที่ Buddy
      m('FI.AR.DOB', 'บันทึกเงินมัดจำยกมา', 'P3', '/fi/ar/deposit-opening'),
    ]),
    g('FI.AP', 'เจ้าหนี้', 'P3', [
      m('FI.AP.BR', 'ใบรับวางบิล', 'P3', '/fi/ap/bills', ['ch11:S-PU-06']),
      m('FI.AP.BD', 'บันทึกวันนัดจ่ายชำระเงิน', 'P3', '/fi/ap/bill-appointments'),
      m('FI.AP.CP', 'ใบเพิ่มหนี้', 'P3', '/fi/ap/debit-notes', ['ch11:S-PU-04']),
      m('FI.AP.GR', 'ลดหนี้ / ส่งคืนสินค้า', 'P3', '/fi/ap/credit-notes', ['ch11:S-PU-05']),
      m('FI.AP.PS', 'จ่ายชำระหนี้', 'P3', '/fi/ap/payments', ['ch11:S-PU-07', 'ch26:S-AP-13', 'ch11:S-PU-C4', 'ch11:S-PU-C5', 'ch11:S-PU-C6']),
      m('FI.AP.OB', 'บันทึกรายการเจ้าหนี้คงค้าง-ยกมา', 'P3', '/fi/ap/opening', ['ch08:S-OB-03']),
    ]),
    // เงินสดย่อย (ข้อกำหนดเจ้าของ 31/10/2569: ย้ายจากเมนูบัญชีมาการเงิน) — สิทธิ์กำหนดที่ GL.PC ใช้กับทั้ง DP และ VR
    g('GL.PC', 'เงินสดย่อย', 'P3', [
      m('GL.PC.DP', 'จ่ายค่าใช้จ่ายจากเงินสดย่อย (DP)', 'P3', '/fi/petty-cash', ['ch15:S-GL-11', 'ch15:S-GL-12']),
      m('GL.PC.VR', 'เบิกชดเชยเงินสดย่อย (VR)', 'P3', '/fi/petty-cash/vr', ['ch15:S-GL-13']),
    ]),
  ]),
  g('FI.BK', 'ธนาคาร', 'P4', [
    m('FI.BK.DQ', 'บันทึกเช็คนำฝาก', 'P4', '/fi/cheques/slips', ['ch13:S-BK-05', 'ch13:S-BK-07']),
    m('FI.BK.CL', 'บันทึกเช็คผ่าน', 'P4', '/fi/cheques/pass', ['ch13:S-BK-08']),
    m('FI.BK.CR', 'ทะเบียนเช็ครับ', 'P4', '/fi/cheques/received', ['ch13:S-BK-04']),
    m('FI.BK.PC', 'ผ่านเช็คจ่าย', 'P4', '/fi/cheques/pass-paid', ['ch13:S-BK-09']),
    m('FI.BK.CP', 'ทะเบียนเช็คจ่าย', 'P4', '/fi/cheques/paid', ['ch13:S-BK-12']),
    m('FI.BK.TX', 'ฝาก / ถอน / โอนเงิน', 'P4', '/fi/bank/deposits', ['ch13:S-BK-02', 'ch13:S-BK-03']),
    m('FI.BK.BOOK', 'สมุดเงินฝาก', 'P4', '/fi/bank/book'),
    m('FI.BK.REC', 'กระทบยอดเงินฝากธนาคาร', 'P4', '/fi/bank/reconcile'),
    m('FI.BK.ACC', 'รายละเอียดบัญชีเงินฝาก', 'P2', '/fi/bank-accounts', ['ch07:S-CQ-01', 'ch13:S-BK-01']),
  ]),
  g('TX', 'ภาษี', 'P3', [
    g('FI.VAT', 'ภาษีมูลค่าเพิ่ม', 'P3', [
      m('FI.VAT.IN', 'แฟ้มภาษีซื้อ', 'P3', '/tax/vat/P', ['ch16:S-TX-01', 'ch16:S-TX-02', 'ch16:S-TX-03', 'ch16:S-TX-04', 'ch16:S-TX-05']),
      m('FI.VAT.OUT', 'แฟ้มภาษีขาย', 'P3', '/tax/vat/S', ['ch16:S-TX-06', 'ch16:S-TX-07', 'ch16:S-TX-08']),
      m('FI.VAT.ETAX', 'ส่งออก e-Tax Invoice (XML)', 'P7', '/tax/etax'),
    ]),
    g('TX.WHT', 'ภาษีหัก ณ ที่จ่าย', 'P3', [
      m('FI.WHT', 'แฟ้มภาษีหัก ณ ที่จ่าย', 'P3', '/tax/wht', ['ch16:S-TX-09', 'ch16:S-TX-10']),
      m('FI.WHT.CERT', 'พิมพ์หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ)', 'P3', '/tax/wht50'),
    ]),
    // เจ้าของ 10/12/2569: ติดตามการยื่นภาษี (ไม่ลงบัญชี) + เปรียบเทียบยอดยื่นกับแฟ้มภาษีและบัญชีแยกประเภทรายเดือน/สาขา
    m('FI.TAX.FILE', 'ติดตามการยื่นภาษี', 'P3', '/tax/filings'),
    m('FI.TAX.REC', 'เปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท', 'P3', '/tax/reconcile'),
  ]),
  g('IC', 'สินค้า', 'P4', [
    m('IC.STOCK', 'ยอดคงเหลือ / สต๊อกการ์ด', 'P4', '/ic/stock'),
    m('IC.TRN', 'รายการประจำวันสินค้า', 'P4', '/ic/issues', ['ch14:S-IC-01', 'ch14:S-IC-06', 'ch14:S-IC-08', 'ch14:S-IC-10', 'ch26:S-AP-04', 'ch26:S-AP-06', 'ch26:S-AP-11']),
    m('IC.ITEM', 'รายละเอียดสินค้า', 'P2', '/ic/items', ['ch07:S-IC-01', 'ch26:S-AP-01']),
    m('IC.KIT', 'รายละเอียดสินค้าชุด', 'P2', '/ic/kits', ['ch07:S-IC-03']),
    m('IC.SRV', 'รายละเอียดสินค้าบริการ', 'P2', '/ic/services', ['ch07:S-IC-05', 'ch26:S-AP-09']),
    m('IC.PRICE', 'ตารางราคาขาย', 'P2', '/ic/prices', ['ch07:S-IC-06']),
    m('IC.OB', 'ยอดยกมาสินค้า', 'P4', '/ic/opening', ['ch08:S-OB-01', 'ch08:S-OB-02']),
    m('IC.COUNT', 'รายการตรวจนับสินค้า', 'P4', '/ic/counts', ['ch14:S-IC-15', 'ch14:S-IC-17', 'ch14:S-IC-20']),
    m('IC.SERIAL', 'ทะเบียนหมายเลขสินค้า', 'P4', '/ic/serials', ['ch14:S-IC-12']),
    m('IC.REORDER', 'กำหนดจุดสั่งซื้อ', 'P2', '/ic/reorder', ['ch07:S-IC-07']),
  ]),
  g('GL', 'บัญชี', 'P1', [
    m('GL.JNL', 'ลงประจำวัน (สมุดรายวัน)', 'P1', '/gl/journals', ['ch15:S-GL-02', 'ch15:S-GL-05', 'ch15:S-GL-06', 'ch26:S-AP-12']),
    m('GL.ACC', 'ผังบัญชี', 'P1', '/gl/accounts', ['ch07:S-GL-01', 'ch26:S-AP-07']),
    m('GL.OB', 'บันทึกยอดยกมา', 'P1', '/gl/opening', ['ch08:S-OB-06']),
    m('GL.LY', 'ยอดปีที่แล้ว', 'P1', '/gl/prior-year', ['ch15:S-GL-16']),
    m('GL.BUD', 'งบประมาณ', 'P1', '/gl/budget', ['ch15:S-GL-17']),
    m('GL.JOB', 'Job / โครงการ', 'P1', '/gl/jobs'),
    m('GL.INV', 'บัญชีสินค้าคงเหลือ', 'P4', '/gl/inventory', ['ch15:S-GL-14', 'ch15:S-GL-15']),
    m('GL.TPL', 'ต้นแบบวิธีการบันทึก', 'P1', '/gl/templates', ['ch15:S-GL-01']),
    m('GL.BOOK', 'สร้างสมุดรายวัน', 'P1', '/gl/books', ['ch15:S-GL-09']),
    m('GL.FS', 'สร้างงบการเงิน', 'P1', '/fs/layouts', ['ch24:S-FS-01', 'ch24:S-FS-03']),
    m('FA.ASSET', 'รายการทรัพย์สิน', 'P6', '/fa/assets', ['ch19:S-FA-01', 'ch19:S-FA-02', 'ch19:S-FA-03']),
    m('FA.DEPR', 'คิดค่าเสื่อม-ลงบัญชี', 'P6', '/fa/depreciation', ['ch19:S-FA-04']),
  ]),
  g('PAY', 'เงินเดือน', 'P8', [
    m('PAY.RUN', 'บันทึกเงินเดือน', 'P8', '/pay/runs'),
    m('PAY.EMP', 'ทะเบียนพนักงาน', 'P8', '/pay/employees'),
    m('PAY.TAX', 'ภาษีและประกันสังคม (ภ.ง.ด.1 50 ทวิ สปส.1-10)', 'P8', '/pay/tax'),
    m('PAY.RPT', 'รายงานเงินเดือน', 'P8', '/pay/reports'),
    m('PAY.ITEM', 'รายการเงินได้/เงินหัก', 'P8', '/pay/items'),
    m('PAY.LAW', 'อัตราภาษีและประกันสังคม', 'P8', '/pay/law'),
    m('PAY.CALC', 'ทดลองคำนวณภาษี', 'P8', '/pay/tax-calculator'),
    m('PAY.SET', 'ตั้งค่าระบบเงินเดือน', 'P8', '/settings/defaults?s=PAY'),
  ]),
  g('RP', 'รายงาน', 'P1', [
    m('RP.DASH', 'แดชบอร์ดผู้บริหาร', 'P7', '/reports/dashboard'),
    m('RP.TB', 'งบทดลอง', 'P1', '/reports/trial-balance', ['ch08:S-OB-07']),
    m('RP.LEDGER', 'บัญชีแยกประเภท', 'P1', '/reports/ledger'),
    m('RP.JOB', 'ต้นทุน/กำไรตาม Job', 'P1', '/reports/jobs'),
    m('RP.JNL', 'รายงานสมุดรายวัน', 'P1', '/reports/journal-book'),
    m('RP.FS', 'งบการเงิน', 'P1', '/fs/statements', ['ch24:S-FS-04']),
    m('RP.DETAIL', 'รายละเอียดประกอบ', 'P1', '/reports/account-detail', ['ch07:R-GL-01']),
    m('RP.CENTER', 'ศูนย์รายงาน (พิมพ์รายงาน)', 'P5', '/reports/center', ['ch17:S-RP-01', 'ch17:S-RP-02', 'ch17:S-RP-03', 'ch17:S-RP-04']),
    m('RP.PU', 'รายงานระบบซื้อและเจ้าหนี้', 'P5', '/reports/center?g=2'),
    m('RP.SA', 'รายงานระบบขายและลูกหนี้', 'P5', '/reports/center?g=1'),
    m('RP.IC', 'รายงานสินค้าคงคลัง', 'P5', '/reports/center?g=4'),
    m('RP.CHQ', 'รายงานเกี่ยวกับเช็ค', 'P5', '/reports/center?g=3'),
    m('RP.GL', 'รายงานบัญชี (อื่น ๆ)', 'P5', '/reports/center?g=5'),
    m('RP.TAX', 'รายงานภาษี', 'P5', '/reports/center?g=6'),
    m('RP.CUSTOM', 'สร้างรายงานเอง', 'P5', '/reports/center?g=U', ['ch25:S-RD-03', 'ch25:S-RD-04']),
    m('RP.FORM', 'แบบฟอร์มพิมพ์เอกสาร', 'P5', '/settings/print-forms', ['ch25:S-RD-01', 'ch25:S-RD-02', 'ch03:S-UI-08', 'ch03:S-UI-10']),
  ]),
  g('SET', 'เริ่มระบบ', 'P0', [
    m('SET.CO', 'รายละเอียดกิจการ', 'P0', '/settings/company', ['ch05:S-SET-01']),
    m('SET.DEF', 'ค่าเริ่มต้นแต่ละระบบ', 'P2', '/settings/defaults', ['ch05:S-SET-02', 'ch05:S-SET-03', 'ch05:S-SET-05', 'ch05:S-SET-07', 'ch05:S-SET-09', 'ch05:S-SET-10', 'ch05:S-SET-11']),
    m('SET.IAG', 'กลุ่มบัญชีสินค้า', 'P2', '/settings/item-account-groups', ['ch05:S-SET-04']),
    m('SET.FAG', 'กลุ่มบัญชีทรัพย์สิน', 'P6', '/settings/asset-account-groups', ['ch05:S-SET-12']),
    m('SET.PAYM', 'วิธีรับ/จ่ายชำระหนี้', 'P2', '/settings/payment-methods', ['ch05:S-SET-06', 'ch05:S-SET-08']),
    m('SET.PRD', 'รอบบัญชี', 'P1', '/settings/periods', ['ch06:S-SET-01']),
    m('SET.TBL', 'ตารางข้อมูล', 'P2', '/settings/data-tables', ['ch06:S-TBL-01']),
    m('SET.DEPT', 'แผนก', 'P1', '/settings/departments', ['ch06:S-SET-03']),
    m('SET.BRANCH', 'สาขา', 'P0', '/settings/branches'),
    m('SET.DOCNO', 'เลขที่เอกสาร', 'P2', '/settings/doc-types', ['ch09:S-DN-01', 'ch26:S-AP-10']),
    m('SET.LINK', 'การเชื่อมต่อบัญชี', 'P2', '/settings/gl-link', ['ch10:S-GL-01', 'ch10:S-GL-02']),
    m('SET.DEVICE', 'เครื่องสาขา (ออฟไลน์)', 'P7', '/settings/devices'),
    // HANDOFF 183: แก้วันที่ที่พิมพ์ปี พ.ศ. ในบริษัท ค.ศ. ก่อนรุ่น 182 (เก็บเป็นปี 2400 ขึ้นไป) — เฉพาะผู้ดูแลระบบ
    m('SET.YEARFIX', 'ตรวจวันที่ปีผิดระบบ (พ.ศ./ค.ศ.)', 'P0', '/settings/year-fix'),
    // HANDOFF 185: แพ็กเกจบริการ + การใช้งาน — ลูกค้า (ผู้ดูแลของกิจการ อ่านอย่างเดียว) · ผู้ให้บริการ (แค็ตตาล็อก ทุกลูกค้า ส่วนเกินรายเดือน)
  ]),
  // HANDOFF 337 (เจ้าของ 16/12/2569): รวมงาน AI ไว้กลุ่มเดียว ต่อจากเริ่มระบบ — งาน AI ใหม่ใส่ที่นี่
  // รหัสเมนูคงเดิม (RP.AI SET.AI) — สิทธิ์ที่ตั้งไว้ แฟ้มบันทึกเหตุการณ์ และกฎ API ใช้ต่อได้ · ย้ายกลุ่มแล้ว syncMenus คัดลอกสิทธิ์ของกลุ่มเดิมให้ทีละเมนู
  g('AI', 'AI ช่วยงาน', 'P7', [
    // HANDOFF 336: ถามข้อมูล + ลงบัญชีจากแฟ้ม (AI ร่าง ผู้ใช้บันทึกเอง)
    m('RP.AI', 'ผู้ช่วยงานบัญชี (AI)', 'P7', '/ai/desk'),
    m('SET.AI', 'AI อ่านบิล (Claude)', 'P7', '/settings/ai'),
    // HANDOFF 344: ลูกค้าต่อแอป AI ของตัวเอง (Claude / ChatGPT) อ่านข้อมูลบริษัท — อ่านอย่างเดียว · ผู้ดูแลเปิดเอง · ใช้ได้เฉพาะกลุ่ม/ผู้ใช้ที่ติ๊กสิทธิ์ที่เมนูนี้โดยตรง
    m('SET.MCP', 'เชื่อมแอป AI ภายนอก (MCP)', 'P7', '/ai/connector'),
  ]),
  g('OT', 'อื่น ๆ', 'P1', [
    // ไม่อยู่ในแถบเมนู (เจ้าของ 10/11/2569) — กลับหน้าเลือกโปรแกรมด้วยปุ่ม ▦ WTS บนแถบบน · รหัสยังใช้กำหนดสิทธิ์
    { ...m('OT.HUB', 'เลือกโปรแกรม (WTS Solutions)', 'P0', '/hub'), nav: false },
    m('OT.LOCK', 'ปิดงวด / ล็อคงวด', 'P1', '/settings/periods', ['ch18:S-ME-02']),
    m('OT.YE', 'ประมวลผลสิ้นปี', 'P6', '/gl/year-end', ['ch22:S-YE-01', 'ch22:S-YE-02', 'ch22:S-YE-03']),
    m('OT.BACKUP', 'สำรองข้อมูล / นำข้อมูลสำรองมาใช้', 'P6', '/tools/backup', ['ch20:S-DM-02', 'ch20:S-DM-03', 'ch20:S-DM-04', 'ch23:S-SEC-07', 'ch23:S-SEC-08']),
    m('OT.CHECK', 'ตรวจสอบข้อมูล', 'P6', '/reports/center?g=5,5.A', ['ch21:S-CK-04']),
    m('OT.LOG', 'แฟ้มบันทึกเหตุการณ์ทำงาน', 'P6', '/tools/activity-log', ['ch23:S-SEC-04', 'ch23:S-SEC-04a']),
    m('OT.PASS', 'รหัสผ่านและยืนยันตัวตน', 'P0', '/account/password', ['ch23:S-SEC-05']),
    m('OT.IMPTRADE', 'นำเข้ารายการขาย/ซื้อจาก Excel', 'P7', '/tools/trade-import'),
    m('OT.IMPJNL', 'นำเข้าใบสำคัญ (สมุดรายวัน) จาก Excel', 'P7', '/gl/journals/import'),
  ]),
  // HANDOFF 348 (เจ้าของ 18/12/2569): งานของผู้ดูแลระบบของลูกค้า (บริษัท ผู้ใช้ สิทธิ์ กุญแจ) รวมไว้ที่เดียว แยกจากเมนูทำบัญชีประจำวัน
  // ชื่อ "แผงควบคุม" ไม่ใช่ "ผู้ดูแลระบบ" (ชื่อบทบาทที่มุมขวาบน + คำของศูนย์ผู้ให้บริการ) · รหัสเมนูและที่อยู่คงเดิม — สิทธิ์ที่ตั้งไว้ใช้ต่อได้
  // ย้ายกลุ่มแล้ว syncMenus คัดลอกสิทธิ์ของกลุ่มเดิม (เริ่มระบบ อื่น ๆ) ให้ทีละเมนู · เห็นกลุ่มเมื่อเห็นเมนูข้างในอย่างน้อยหนึ่งเมนู
  g('ADM', 'แผงควบคุม', 'P0', [
    m('SET.SEC', 'ผู้ใช้งานและสิทธิ์', 'P0', '/settings/users', ['ch23:S-SEC-01', 'ch23:S-SEC-02', 'ch23:S-SEC-03']),
    // HANDOFF 201 (เจ้าของ 26/11/2569): แยกจากรายละเอียดกิจการ — เฉพาะผู้ดูแลระบบ (ADMIN_MENUS) ไม่ได้ผ่านสิทธิ์รวม (ALL/เริ่มระบบ/กลุ่ม/ระดับ)
    m('SET.COS', 'บริษัททั้งหมด / ลบบริษัท', 'P0', '/settings/companies', ['ch04:S-CO-07']),
    m('SET.NEWCO', 'กำหนดบริษัทใหม่', 'P0', '/companies/new', ['ch04:S-CO-03']),
    // HANDOFF 212 (เจ้าของ 29/11/2569): ชื่อไม่ระบุโปรแกรม — หน้าจอให้เลือกโปรแกรมต้นทาง (IMPORT_SOURCES) · ผู้ดูแลระบบของลูกค้าใช้เอง (ADMIN_MENUS)
    // HANDOFF 213 (เจ้าของ 30/11/2569): + ผู้ให้บริการเปิดให้รายลูกค้า (TENANT_FEATURES express_import · ปกติปิด)
    m('OT.IMPORT', 'นำเข้าจากระบบบัญชีอื่น', 'P0', '/admin/import'),
    m('SET.API', 'กุญแจ API (เชื่อมต่อระบบอื่น)', 'P7', '/settings/api-keys'),
    m('SET.PDPA', 'ข้อมูลส่วนบุคคล (PDPA)', 'P0', '/settings/pdpa'),
    // HANDOFF 207: ลูกค้าตรวจได้ว่าเจ้าหน้าที่ผู้ให้บริการทำอะไรกับบัญชีบ้าง (อ่านอย่างเดียว) — เฉพาะผู้ดูแลระบบของกิจการ
    m('SET.PVLOG', 'สิ่งที่ผู้ให้บริการทำกับบัญชีของท่าน', 'P0', '/settings/provider-actions'),
  ]),
  // HANDOFF 204 (เจ้าของ 27/11/2569): ศูนย์ผู้ให้บริการ — เฉพาะเจ้าหน้าที่ผู้ให้บริการ ใช้ได้โดยไม่ต้องเลือกบริษัท
  // ดูแลลูกค้าเป็นรายลูกค้า (บริษัท ผู้ใช้ แพ็กเกจ การใช้งาน เมนูที่เปิด DPA กุญแจ API) — ไม่เห็น/ไม่แก้ข้อมูลบัญชีของลูกค้า (ยกเว้นลูกค้าข้อมูลตัวอย่าง)
  g('PV', 'ศูนย์ผู้ให้บริการ', 'P0', [
    m('PV.CUS', 'ลูกค้าทั้งหมด (ภาพรวม)', 'P0', '/provider'),
    m('SET.TENANT', 'ใบสมัคร / เพิ่ม-แก้ไขลูกค้า', 'P0', '/admin/tenants'),
    m('SET.PKG', 'แพ็กเกจและการใช้งานลูกค้า', 'P0', '/admin/packages'),
    // HANDOFF 207: สิ่งที่เจ้าหน้าที่ทำกับบัญชีลูกค้า (อ่านจากแฟ้มบันทึกเหตุการณ์) + การแจ้งเตือนการใช้งานผิดปกติ
    m('PV.ACT', 'สิ่งที่เจ้าหน้าที่ทำกับบัญชีลูกค้า', 'P0', '/provider/actions'),
    // HANDOFF 208: ผู้ใช้ของผู้ให้บริการ (ไม่สังกัดลูกค้า) — หน้าผู้ใช้งานระบบของบริษัทแสดงเฉพาะผู้ใช้ของลูกค้า (เหมือนที่ผู้ดูแลของลูกค้าเห็น)
    m('PV.STAFF', 'เจ้าหน้าที่ผู้ให้บริการ', 'P0', '/provider/staff'),
    // HANDOFF 214 (เจ้าของ 30/11/2569): ใครออนไลน์อยู่ ใช้เมนูไหน — ช่วยแก้ปัญหาให้ลูกค้า · เห็นเฉพาะการใช้งาน (ผู้ใช้ บริษัท ชื่อเมนู เวลา อุปกรณ์) ไม่เห็นข้อมูลบัญชี
    m('PV.ONLINE', 'ผู้ใช้ที่ออนไลน์อยู่', 'P0', '/provider/online'),
    // HANDOFF 205: หน้าการใช้งานของกิจการ (มุมลูกค้า) — ผู้ให้บริการดูการใช้งานรายลูกค้าที่ แพ็กเกจและการใช้งานลูกค้า แทน
    // ไม่อยู่ในแถบเมนู/ค้นหาเมนู (ลูกค้าไม่เห็นอยู่แล้วตั้งแต่ HANDOFF 199) · รหัสคงไว้ (ตารางสิทธิ์ API) · เปิดที่อยู่ตรง = ชี้ไปหน้าของผู้ให้บริการ
    { ...m('SET.USAGE', 'การใช้งานและแพ็กเกจ', 'P0', '/settings/usage'), nav: false },
  ]),
];

export function flattenMenu(items: MenuItem[] = MENU, parent?: string): Array<MenuItem & { parent?: string }> {
  const out: Array<MenuItem & { parent?: string }> = [];
  for (const it of items) {
    out.push({ ...it, parent });
    if (it.children) out.push(...flattenMenu(it.children, it.code));
  }
  return out;
}

/**
 * ผู้ใช้ดูอย่างเดียว (HANDOFF 157 · เจ้าของ 20/11/2569 "ดูได้อย่างเดียว ขอตรวจเช็คทุกเมนู"):
 * เมนูที่มีไว้ "ทำ" อย่างเดียว (สร้าง/นำเข้า/ปิดงวด/ประมวลผล/สำรอง) — ไม่มีสิทธิ์เพิ่มและแก้ไข = ไม่แสดงในแถบเมนูและค้นหาเมนู
 */
/**
 * เมนูของเจ้าหน้าที่ผู้ให้บริการเท่านั้น (ADMIN ที่ไม่สังกัดลูกค้า) — ผู้ดูแลของลูกค้าไม่เห็นในแถบเมนู/ค้นหาเมนู และสิทธิ์ทุกชนิด = ไม่ได้ (HANDOFF 159.1)
 * ลูกค้าผู้ใช้บริการ: ใบสมัคร · โปรแกรมของลูกค้า · ย้ายลูกค้า · ผู้ใช้ดูอย่างเดียว · กลุ่มตั้งต้น อยู่ในหน้านี้ทั้งหมด
 * HANDOFF 199 (เจ้าของ 26/11/2569 "ลูกค้าไม่ควรเห็น หรือเปิดข้อมูลเหล่านี้ได้ที่ admin ระบบจะต้องเห็นเท่านั้น … ต้องไม่แสดงให้เห็นในตารางสิทธิ"):
 * + กุญแจ API · การใช้งานและแพ็กเกจ — ไม่อยู่ในตารางสิทธิ์ทุกแบบ (กลุ่ม รายผู้ใช้ ตามเมนู สรุปกลุ่ม) แถบเมนู หน้าแรก ค้นหาเมนู · API ตอบ 403 · เปิดที่อยู่ตรง = บอกว่าเฉพาะผู้ให้บริการ
 * ที่เดียวที่กำหนด — หน้าจอและ server ใช้ชุดนี้ (providerOnly)
 * HANDOFF 204: ย้ายไปกลุ่ม ศูนย์ผู้ให้บริการ (PV) · กุญแจ API (SET.API) ออกจากชุดนี้ — ผู้ให้บริการเปิดให้รายลูกค้า แล้วผู้ดูแลของลูกค้าสร้างกุญแจเอง (tenant-modules)
 */
export const PLATFORM_MENUS: ReadonlySet<string> = new Set(['PV', 'PV.CUS', 'PV.ACT', 'PV.STAFF', 'PV.ONLINE', 'SET.TENANT', 'SET.USAGE', 'SET.PKG']);
/** หน้าของศูนย์ผู้ให้บริการ (ใช้ได้โดยไม่ต้องเลือกบริษัท) */
export const PROVIDER_ROUTES: readonly string[] = ['/provider', '/provider/actions', '/provider/staff', '/provider/online', '/admin/tenants', '/admin/packages', '/settings/usage'];
/**
 * เมนูเฉพาะผู้ดูแลระบบ (กลุ่ม ADMIN ของลูกค้า · เจ้าหน้าที่ผู้ให้บริการ) — ตั้งให้ผ่านตารางสิทธิ์/สิทธิ์รวม (ALL · เมนูหลัก · กลุ่ม · ระดับ 9) ไม่ได้
 * ที่เดียวที่กำหนด (server: decide → 'admin' · หน้าจอ: แถวคงที่ในตารางสิทธิ์ · เปิดที่อยู่ตรง)
 * fade = ผู้อื่นเห็นจางพร้อมเหตุผล (ตรวจวันที่ปีผิดระบบ HANDOFF 198) · hide = ผู้อื่นไม่เห็นเลย (บริษัททั้งหมด/ลบบริษัท HANDOFF 201 "ไม่รวมให้พนักงานเห็น")
 * HANDOFF 212: นำเข้าจากระบบบัญชีอื่น (สร้างบริษัทใหม่ทั้งบริษัท — API ให้เฉพาะผู้ดูแลระบบ) = hide พนักงานไม่เห็น
 *   HANDOFF 213: และต้องเป็นลูกค้าที่ผู้ให้บริการเปิดให้แล้ว (TENANT_FEATURES) — ต้องผ่านทั้งสองข้อ
 */
export const ADMIN_MENUS: Readonly<Record<string, 'fade' | 'hide'>> = { 'SET.YEARFIX': 'fade', 'SET.COS': 'hide', 'SET.PVLOG': 'hide', 'OT.IMPORT': 'hide' };
export const adminOnlyMenu = (code: string): 'fade' | 'hide' | null => ADMIN_MENUS[code] ?? null;
/** เมนูนี้เฉพาะเจ้าหน้าที่ผู้ให้บริการ (HANDOFF 199) */
export const providerOnly = (code: string) => PLATFORM_MENUS.has(code);
export const ACTION_MENUS: ReadonlySet<string> = new Set(['SET.NEWCO', 'SET.LINK', 'OT.LOCK', 'OT.YE', 'OT.BACKUP', 'OT.IMPORT', 'OT.IMPTRADE', 'OT.IMPJNL', 'FA.DEPR']);
/** เมนูที่เป็นการอ่านอยู่แล้ว (รายงาน แฟ้มบันทึกเหตุการณ์ บัญชีของตัวเอง) — ไม่เข้าโหมดดูอย่างเดียว ช่องเงื่อนไขใช้ได้ตามปกติ */
export const readOnlyExempt = (code: string) => code === 'RP' || code.startsWith('RP.') || ['OT.CHECK', 'OT.LOG', 'OT.PASS', 'OT.HUB'].includes(code);
const ROUTES = flattenMenu().filter((m) => m.route).map((m) => ({ code: m.code, path: m.route!.split('?')[0]! })).sort((a, b) => b.path.length - a.path.length);
/** เมนูของหน้าจอจากที่อยู่ (ตรงยาวที่สุด เช่น /sa/invoices/123 → SA.IV) · ไม่ใช่หน้าของเมนูใด = null */
export function menuForPath(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, '') || '/';
  return ROUTES.find((r) => p === r.path || p.startsWith(r.path + '/'))?.code ?? null;
}

/**
 * ตารางข้อมูล (เริ่มระบบ › 2 ตารางข้อมูล — คู่มือบทที่ 6 S-TBL-00/01)
 * table: เก็บในตารางของตัวเอง (อ้างด้วย id) หรือ md_lookup (อ้างด้วยรหัส) · refs = ช่องที่อ้างรหัสนี้ (ใช้แล้วห้ามลบ/แก้รหัส)
 */
export const DATA_TABLES: Array<{ code: string; label: string; table: 'md_bank' | 'md_unit' | 'md_warehouse' | 'md_lookup'; rate?: boolean; refs?: Array<[string, string]>; hint?: string }> = [
  { code: '01', label: 'ชื่อธนาคาร', table: 'md_bank', refs: [['md_supplier_bank', 'bank_code']] },
  { code: '02', label: 'สถานะเช็ค', table: 'md_lookup' },
  { code: '20', label: 'หน่วยนับ', table: 'md_unit', rate: true, hint: 'อัตรา = ตัวคูณให้เป็นหน่วยย่อย เช่น โหล 12.0 — ใช้กับสินค้าที่หน่วยเป็นโหล โปรแกรมคูณ 12 ก่อนเก็บเป็นหน่วยย่อย' },
  { code: '21', label: 'คลังสินค้า', table: 'md_warehouse' },
  { code: '22', label: 'หมวดสินค้า', table: 'md_lookup', refs: [['md_item', 'category_code']] },
  { code: '23', label: 'ระดับสินค้า', table: 'md_lookup', refs: [['md_item', 'item_level']], hint: 'สินค้าชุดที่ประกอบจากสินค้าทั่วไป = ระดับ 1 · ชุดซ้อนชุดต้องใช้ระดับต่างกัน' },
  { code: '40', label: 'เขตการขาย', table: 'md_lookup', refs: [['md_customer', 'sales_area_code'], ['md_salesperson', 'sales_area_code']] },
  { code: '41', label: 'ขนส่งโดย', table: 'md_lookup', refs: [['md_customer', 'ship_via_code'], ['md_supplier', 'ship_via_code']] },
  { code: '42', label: 'เหตุผลการยกเลิกยอดสั่งขาย', table: 'md_lookup' },
  { code: '43', label: 'เหตุผลการยกเลิกยอดสั่งซื้อ', table: 'md_lookup' },
  { code: '44', label: 'สถานะใบเสนอราคา', table: 'md_lookup', refs: [['doc_header', 'status_code']] },
  { code: '45', label: 'ประเภทลูกค้า', table: 'md_lookup', refs: [['md_customer', 'customer_type']] },
  { code: '46', label: 'ประเภทผู้จำหน่าย', table: 'md_lookup', refs: [['md_supplier', 'supplier_type']] },
  { code: '47', label: 'ประเภทพนักงานขาย', table: 'md_lookup', refs: [['md_salesperson', 'salesperson_type']] },
  { code: '51', label: 'ข้อความสำเร็จรูป (หมายเหตุ)', table: 'md_lookup', hint: 'ข้อความอธิบายสำเร็จรูป เช่น วิธีติดสติ๊กเกอร์ — ใช้เลือกในบรรทัดหมายเหตุของเอกสาร' },
  { code: '52', label: 'ประเภททรัพย์สิน', table: 'md_lookup', hint: 'แบ่งตามชนิด (รถ คอมพิวเตอร์ เฟอร์นิเจอร์) หรือตามสถานที่ก็ได้' },
  { code: '53', label: 'สถานะใบเบิกเงินสดย่อย', table: 'md_lookup', refs: [['doc_header', 'status_code']] },
  { code: '55', label: 'หมวดภาษีหัก ณ ที่จ่าย', table: 'md_lookup', refs: [['md_supplier', 'wht_form'], ['md_customer', 'wht_category']], hint: 'S03 ภ.ง.ด.3 (บุคคลธรรมดา) · S53 ภ.ง.ด.53 (นิติบุคคล) · Z03/Z53 ถูกหัก (ไม่ยื่น)' },
  { code: '60', label: 'เฟส / Collection', table: 'md_lookup' },
  { code: '61', label: 'รหัสต้นทุน', table: 'md_lookup' },
  // ข้อมูลหลักที่เพิ่มเองได้ (docs/18 ข้อ 12 · เจ้าของ 05/11/2569) — เดิมเป็นช่องพิมพ์อิสระ/รายการตายตัวในโปรแกรม · ช่องที่ใช้เก็บชื่อ (พิมพ์ในเอกสารได้ตรงตัว)
  { code: '70', label: 'คำนำหน้าชื่อ', table: 'md_lookup', hint: 'คำนำหน้าชื่อลูกค้า ผู้จำหน่าย พนักงาน — เลือกในช่องคำนำหน้าชื่อ' },
  { code: '71', label: 'ตำแหน่ง', table: 'md_lookup', hint: 'ตำแหน่งผู้ติดต่อ พนักงานขาย พนักงาน' },
  { code: '72', label: 'เงื่อนไขการชำระเงิน', table: 'md_lookup', hint: 'แสดงในเอกสาร ไม่คำนวณ — วันครบกำหนดคิดจากเครดิต (วัน)' },
  { code: '73', label: 'ประเภทพนักงาน', table: 'md_lookup' },
  { code: '74', label: 'สาเหตุที่พ้นสภาพพนักงาน', table: 'md_lookup' },
  { code: '75', label: 'เหตุผลการยกเลิก/ลบเอกสาร', table: 'md_lookup', hint: 'ปุ่มเลือกเร็วในหน้าต่างยกเลิก/ลบเอกสาร (พิมพ์รายละเอียดต่อได้)' },
  { code: '76', label: 'สัญชาติ', table: 'md_lookup' },
];
/** รายการตั้งต้นของตารางข้อมูลใหม่ (บริษัทใหม่ + migration 0053 สำหรับบริษัทเดิม) — รหัส 01, 02 … ตามลำดับ */
export const LOOKUP_SEEDS: Record<string, Array<{ th: string; en: string }>> = {"70": [{"th": "บริษัท", "en": "Company"}, {"th": "บริษัทมหาชน", "en": "Public Company"}, {"th": "ห้างหุ้นส่วนจำกัด", "en": "Limited Partnership"}, {"th": "ห้างหุ้นส่วนสามัญ", "en": "Ordinary Partnership"}, {"th": "ร้าน", "en": "Shop"}, {"th": "คุณ", "en": "Khun"}, {"th": "นาย", "en": "Mr."}, {"th": "นาง", "en": "Mrs."}, {"th": "นางสาว", "en": "Miss"}, {"th": "มูลนิธิ", "en": "Foundation"}, {"th": "สมาคม", "en": "Association"}], "71": [{"th": "กรรมการผู้จัดการ", "en": "Managing Director"}, {"th": "ผู้จัดการ", "en": "Manager"}, {"th": "ฝ่ายบัญชี", "en": "Accounting"}, {"th": "ฝ่ายการเงิน", "en": "Finance"}, {"th": "ฝ่ายจัดซื้อ", "en": "Purchasing"}, {"th": "ฝ่ายขาย", "en": "Sales"}, {"th": "พนักงานขาย", "en": "Salesperson"}, {"th": "พนักงาน", "en": "Staff"}], "72": [{"th": "เงินสด", "en": "Cash"}, {"th": "โอนเงิน", "en": "Bank transfer"}, {"th": "เช็ค", "en": "Cheque"}, {"th": "เครดิต 30 วัน", "en": "Credit 30 days"}, {"th": "เครดิต 60 วัน", "en": "Credit 60 days"}, {"th": "2/10, n/30", "en": "2/10, n/30"}], "73": [{"th": "ประจำ", "en": "Permanent"}, {"th": "รายวัน", "en": "Daily"}, {"th": "ทดลองงาน", "en": "Probation"}, {"th": "ชั่วคราว", "en": "Temporary"}, {"th": "กรรมการ", "en": "Director"}], "74": [{"th": "ลาออก", "en": "Resigned"}, {"th": "เลิกจ้าง", "en": "Dismissed"}, {"th": "สิ้นสุดสัญญา", "en": "End of contract"}, {"th": "เกษียณ", "en": "Retired"}, {"th": "เสียชีวิต", "en": "Deceased"}], "75": [{"th": "คีย์ข้อมูลผิด", "en": "Keyed in error"}, {"th": "ออกเอกสารซ้ำ", "en": "Duplicate document"}, {"th": "ลูกค้า/ผู้จำหน่ายยกเลิก", "en": "Cancelled by customer/supplier"}, {"th": "เปลี่ยนแปลงราคาหรือจำนวน", "en": "Price or quantity changed"}, {"th": "ออกเอกสารใหม่แทน", "en": "Replaced by a new document"}], "76": [{"th": "ไทย", "en": "Thai"}, {"th": "เมียนมา", "en": "Myanmar"}, {"th": "ลาว", "en": "Lao"}, {"th": "กัมพูชา", "en": "Cambodian"}, {"th": "เวียดนาม", "en": "Vietnamese"}, {"th": "จีน", "en": "Chinese"}, {"th": "ญี่ปุ่น", "en": "Japanese"}]};

/**
 * ระบบที่ปิดได้ทั้งบริษัท (ข้อกำหนดเจ้าของ 30/10/2569: "ปิดบางระบบไม่ให้เห็น/ใช้")
 * ปิดแล้ว = ทุกคนในบริษัท (รวมผู้ดูแล) ไม่เห็นเมนู และ API ของเมนูเหล่านั้นปฏิเสธ — ข้อมูลเดิมไม่ถูกลบ เปิดกลับได้
 * menus = รหัสเมนูหรือกลุ่ม (กลุ่ม = ทุกเมนูข้างใต้) · บัญชี เริ่มระบบ และรายการสินค้า/บริการ ปิดไม่ได้ (ระบบอื่นต้องใช้)
 */
export interface ModuleSwitch { key: string; label: string; menus: string[]; hint: string }
export const MODULE_SWITCHES: ModuleSwitch[] = [
  { key: 'PU', label: 'ระบบซื้อและเจ้าหนี้', menus: ['PU', 'FI.AP', 'RP.PU'], hint: 'ซื้อ ใบสั่งซื้อ จ่ายมัดจำ ค่าใช้จ่ายอื่น เจ้าหนี้ จ่ายชำระ รายงานซื้อ' },
  { key: 'SA', label: 'ระบบขายและลูกหนี้', menus: ['SA', 'FI.AR', 'RP.SA'], hint: 'ขาย ใบเสนอราคา ใบสั่งขาย รับมัดจำ รายได้อื่น ลูกหนี้ รับชำระ รายงานขาย' },
  { key: 'ORDER', label: 'ใบเสนอราคา / ใบสั่งขาย / ใบสั่งซื้อ', menus: ['SA.QT', 'SA.SO', 'PU.PO'], hint: 'กิจการที่เปิดบิลทันทีโดยไม่มีใบสั่ง' },
  { key: 'DEPOSIT', label: 'เงินมัดจำ (รับ/จ่าย)', menus: ['SA.AI', 'SA.RD', 'PU.AE'], hint: 'รับเงินมัดจำ คืนเงินมัดจำ จ่ายเงินมัดจำ' },
  { key: 'BILLING', label: 'ใบวางบิล / ใบรับวางบิล', menus: ['FI.AR.BI', 'FI.AR.BD', 'FI.AP.BR', 'FI.AP.BD'], hint: 'วางบิล นัดรับชำระ รับวางบิล นัดจ่ายชำระ' },
  { key: 'BANK', label: 'ระบบธนาคารและเช็ค', menus: ['FI.BK', 'RP.CHQ'], hint: 'เช็ครับ/จ่าย นำฝาก ผ่านเช็ค ฝาก/ถอน/โอน สมุดเงินฝาก กระทบยอด' },
  { key: 'STOCK', label: 'ระบบสินค้าคงคลัง (สต๊อก)', menus: ['IC.STOCK', 'IC.TRN', 'IC.OB', 'IC.COUNT', 'IC.SERIAL', 'IC.REORDER', 'GL.INV', 'RP.IC'], hint: 'ยอดคงเหลือ รายการประจำวันสินค้า ตรวจนับ ยอดยกมา — รายละเอียดสินค้า/บริการยังใช้ได้' },
  { key: 'FA', label: 'ทรัพย์สินถาวร', menus: ['FA.ASSET', 'FA.DEPR'], hint: 'ทะเบียนทรัพย์สิน คิดค่าเสื่อม' },
  { key: 'PETTY', label: 'เงินสดย่อย', menus: ['GL.PC'], hint: '' },
  { key: 'BUDGET', label: 'งบประมาณ', menus: ['GL.BUD'], hint: '' },
  { key: 'ETAX', label: 'ส่งออก e-Tax Invoice', menus: ['FI.VAT.ETAX'], hint: '' },
  { key: 'PAY', label: 'ระบบเงินเดือน', menus: ['PAY'], hint: 'ทะเบียนพนักงาน บันทึกเงินเดือน ภาษี ภ.ง.ด.1 ประกันสังคม' },
];
const MENU_PARENT = new Map(flattenMenu().map((m) => [m.code, m.parent ?? null]));
/** รหัสระบบที่ปิด → ชุดรหัสเมนู/กลุ่มที่ปิด (รหัสที่ไม่รู้จักข้าม) */
export function offMenus(keys: unknown): Set<string> {
  const ks = Array.isArray(keys) ? keys.map(String) : [];
  return new Set(MODULE_SWITCHES.filter((m) => ks.includes(m.key)).flatMap((m) => m.menus));
}
/** เมนูนี้อยู่ในระบบที่ปิดหรือไม่ (ตัวเองหรือกลุ่มแม่) — คืนชื่อระบบที่ปิด */
export function menuOffBy(menu: string, keys: unknown): ModuleSwitch | null {
  const ks = Array.isArray(keys) ? keys.map(String) : [];
  const chain: string[] = [];
  for (let c: string | null | undefined = menu; c; c = MENU_PARENT.get(c)) chain.push(c);
  return MODULE_SWITCHES.find((m) => ks.includes(m.key) && m.menus.some((x) => chain.includes(x))) ?? null;
}

/**
 * เมนูที่แยกออกมาจากเมนูเดิม (HANDOFF ข้อ 91): สิทธิ์ของเมนูใหม่ = สิทธิ์ของเมนูเดิม เพื่อไม่ให้ใครเสียสิทธิ์ตอนอัปเกรด
 * ฐานข้อมูลเดิมคัดลอกด้วย migration 0060 · ข้อมูลสิทธิ์ที่มาจากเครื่อง/แฟ้มรุ่นก่อน (ย้ายลูกค้า · เครื่องสาขา) ใช้ inheritMenuRows
 */
export const MENU_INHERITS: Readonly<Record<string, string>> = { 'FI.AR.DOB': 'FI.AR.OB' };
/** แถวสิทธิ์ (มี _menu_code) ที่ยังไม่มีแถวของเมนูใหม่เลย → เพิ่มแถวเมนูใหม่ค่าเดียวกับแถวเมนูเดิม (ชุดที่มีแถวเมนูใหม่แล้วไม่แตะ) */
export function inheritMenuRows<T extends { _menu_code?: unknown; id?: unknown }>(rows: T[], newId: () => string): T[] {
  const out = [...rows];
  for (const [to, from] of Object.entries(MENU_INHERITS)) {
    if (rows.some((r) => String(r._menu_code) === to)) continue;
    for (const r of rows) if (String(r._menu_code) === from) out.push({ ...r, id: newId(), _menu_code: to });
  }
  return out;
}
