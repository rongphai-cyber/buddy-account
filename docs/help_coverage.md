# ผู้ช่วย Buddy — ความครอบคลุมของคำแนะนำ

> สร้างอัตโนมัติด้วย `pnpm help:coverage` จาก `packages/core/src/help` และ `packages/core/src/menu.ts` — อย่าแก้ไฟล์นี้เอง

**มีคำแนะนำจริง 11 / 123 เมนู** (หัวข้อทั้งหมด 24 หัวข้อ) · เมนูที่ยังไม่มีแสดงแผงทั่วไป: ชื่อหน้า ปุ่มลัด และเมนูในกลุ่มเดียวกัน

| มี | รหัสเมนู | เมนู | ที่อยู่ | หัวข้อ |
|---|---|---|---|---|
| — | PU.AE | จ่ายเงินมัดจำ | `/pu/deposits` |  |
| — | PU.PO | ใบสั่งซื้อ | `/pu/orders` |  |
| ✅ | PU.RR | ซื้อเงินเชื่อ / ซื้อเงินสด | `/pu/invoices` | pu.invoices.list, pu.invoices.form |
| — | PU.OE | บันทึกค่าใช้จ่ายอื่น ๆ | `/pu/other-expense` |  |
| — | PU.SUP | รายละเอียดผู้จำหน่าย | `/ap/suppliers` |  |
| — | PU.EXP | รายละเอียดค่าใช้จ่ายอื่น ๆ | `/ap/other-expenses` |  |
| — | SA.QT | ใบเสนอราคา | `/sa/quotations` |  |
| — | SA.AI | รับเงินมัดจำ | `/sa/deposits` |  |
| — | SA.RD | คืนเงินมัดจำ | `/sa/deposit-refunds` |  |
| — | SA.SO | ใบสั่งขาย | `/sa/orders` |  |
| ✅ | SA.IV | ขายเงินเชื่อ / ขายเงินสด | `/sa/invoices` | sa.invoices.list, sa.invoices.form |
| — | SA.OI | บันทึกรายได้อื่น ๆ | `/sa/other-income` |  |
| — | SA.CUS | รายละเอียดลูกค้า | `/ar/customers` |  |
| — | SA.INC | รายละเอียดรายได้อื่น ๆ | `/ar/other-incomes` |  |
| — | SA.SLM | รายละเอียดพนักงานขาย | `/ar/salespersons` |  |
| — | SA.COMS | แบบค่าคอมมิชชั่น | `/sa/commission-schemes` |  |
| — | SA.COM | คำนวณค่าคอมมิชชั่น / ตั้งค้างจ่าย | `/sa/commissions` |  |
| — | FI.AR.BI | ใบวางบิล | `/fi/ar/bills` |  |
| — | FI.AR.BD | บันทึกวันนัดรับชำระเงิน | `/fi/ar/bill-appointments` |  |
| — | FI.AR.DR | ใบเพิ่มหนี้ | `/fi/ar/debit-notes` |  |
| — | FI.AR.SR | ลดหนี้ / รับคืนสินค้า | `/fi/ar/credit-notes` |  |
| ✅ | FI.AR.RE | รับชำระหนี้ | `/fi/ar/receipts` | fi.ar.receipts |
| — | FI.AR.OB | บันทึกรายการลูกหนี้คงค้าง-ยกมา | `/fi/ar/opening` |  |
| — | FI.AR.DOB | บันทึกเงินมัดจำยกมา | `/fi/ar/deposit-opening` |  |
| — | FI.AP.BR | ใบรับวางบิล | `/fi/ap/bills` |  |
| — | FI.AP.BD | บันทึกวันนัดจ่ายชำระเงิน | `/fi/ap/bill-appointments` |  |
| — | FI.AP.CP | ใบเพิ่มหนี้ | `/fi/ap/debit-notes` |  |
| — | FI.AP.GR | ลดหนี้ / ส่งคืนสินค้า | `/fi/ap/credit-notes` |  |
| ✅ | FI.AP.PS | จ่ายชำระหนี้ | `/fi/ap/payments` | fi.ap.payments |
| — | FI.AP.OB | บันทึกรายการเจ้าหนี้คงค้าง-ยกมา | `/fi/ap/opening` |  |
| — | GL.PC.DP | จ่ายค่าใช้จ่ายจากเงินสดย่อย (DP) | `/fi/petty-cash` |  |
| — | GL.PC.VR | เบิกชดเชยเงินสดย่อย (VR) | `/fi/petty-cash/vr` |  |
| — | FI.BK.DQ | บันทึกเช็คนำฝาก | `/fi/cheques/slips` |  |
| — | FI.BK.CL | บันทึกเช็คผ่าน | `/fi/cheques/pass` |  |
| — | FI.BK.CR | ทะเบียนเช็ครับ | `/fi/cheques/received` |  |
| — | FI.BK.PC | ผ่านเช็คจ่าย | `/fi/cheques/pass-paid` |  |
| — | FI.BK.CP | ทะเบียนเช็คจ่าย | `/fi/cheques/paid` |  |
| — | FI.BK.TX | ฝาก / ถอน / โอนเงิน | `/fi/bank/deposits` |  |
| — | FI.BK.BOOK | สมุดเงินฝาก | `/fi/bank/book` |  |
| — | FI.BK.REC | กระทบยอดเงินฝากธนาคาร | `/fi/bank/reconcile` |  |
| — | FI.BK.ACC | รายละเอียดบัญชีเงินฝาก | `/fi/bank-accounts` |  |
| — | FI.VAT.IN | แฟ้มภาษีซื้อ | `/tax/vat/P` |  |
| — | FI.VAT.OUT | แฟ้มภาษีขาย | `/tax/vat/S` |  |
| — | FI.VAT.ETAX | ส่งออก e-Tax Invoice (XML) | `/tax/etax` |  |
| — | FI.WHT | แฟ้มภาษีหัก ณ ที่จ่าย | `/tax/wht` |  |
| — | FI.WHT.CERT | พิมพ์หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) | `/tax/wht50` |  |
| — | FI.TAX.FILE | ติดตามการยื่นภาษี | `/tax/filings` |  |
| — | FI.TAX.REC | เปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท | `/tax/reconcile` |  |
| — | IC.STOCK | ยอดคงเหลือ / สต๊อกการ์ด | `/ic/stock` |  |
| — | IC.TRN | รายการประจำวันสินค้า | `/ic/issues` |  |
| — | IC.ITEM | รายละเอียดสินค้า | `/ic/items` |  |
| — | IC.KIT | รายละเอียดสินค้าชุด | `/ic/kits` |  |
| — | IC.SRV | รายละเอียดสินค้าบริการ | `/ic/services` |  |
| — | IC.PRICE | ตารางราคาขาย | `/ic/prices` |  |
| — | IC.OB | ยอดยกมาสินค้า | `/ic/opening` |  |
| — | IC.COUNT | รายการตรวจนับสินค้า | `/ic/counts` |  |
| — | IC.SERIAL | ทะเบียนหมายเลขสินค้า | `/ic/serials` |  |
| — | IC.REORDER | กำหนดจุดสั่งซื้อ | `/ic/reorder` |  |
| ✅ | GL.JNL | ลงประจำวัน (สมุดรายวัน) | `/gl/journals` | gl.journals.list, gl.journals.form |
| ✅ | GL.ACC | ผังบัญชี | `/gl/accounts` | gl.accounts |
| — | GL.OB | บันทึกยอดยกมา | `/gl/opening` |  |
| — | GL.LY | ยอดปีที่แล้ว | `/gl/prior-year` |  |
| — | GL.BUD | งบประมาณ | `/gl/budget` |  |
| — | GL.JOB | Job / โครงการ | `/gl/jobs` |  |
| — | GL.INV | บัญชีสินค้าคงเหลือ | `/gl/inventory` |  |
| — | GL.TPL | ต้นแบบวิธีการบันทึก | `/gl/templates` |  |
| — | GL.BOOK | สร้างสมุดรายวัน | `/gl/books` |  |
| — | GL.FS | สร้างงบการเงิน | `/fs/layouts` |  |
| ✅ | FA.ASSET | รายการทรัพย์สิน | `/fa/assets` | fa.assets.list, fa.assets.form, fa.register-popup |
| — | FA.DEPR | คิดค่าเสื่อม-ลงบัญชี | `/fa/depreciation` |  |
| — | PAY.RUN | บันทึกเงินเดือน | `/pay/runs` |  |
| — | PAY.EMP | ทะเบียนพนักงาน | `/pay/employees` |  |
| — | PAY.TAX | ภาษีและประกันสังคม (ภ.ง.ด.1 50 ทวิ สปส.1-10) | `/pay/tax` |  |
| — | PAY.RPT | รายงานเงินเดือน | `/pay/reports` |  |
| — | PAY.ITEM | รายการเงินได้/เงินหัก | `/pay/items` |  |
| — | PAY.LAW | อัตราภาษีและประกันสังคม | `/pay/law` |  |
| — | PAY.CALC | ทดลองคำนวณภาษี | `/pay/tax-calculator` |  |
| ✅ | PAY.SET | ตั้งค่าระบบเงินเดือน | `/settings/defaults?s=PAY` | settings.defaults.GEN, settings.defaults.IC, settings.defaults.AR, settings.defaults.AP, settings.defaults.FN, settings.defaults.GL, settings.defaults.FA, settings.defaults.PAY |
| — | RP.DASH | แดชบอร์ดผู้บริหาร | `/reports/dashboard` |  |
| — | RP.TB | งบทดลอง | `/reports/trial-balance` |  |
| — | RP.LEDGER | บัญชีแยกประเภท | `/reports/ledger` |  |
| — | RP.JOB | ต้นทุน/กำไรตาม Job | `/reports/jobs` |  |
| — | RP.JNL | รายงานสมุดรายวัน | `/reports/journal-book` |  |
| — | RP.FS | งบการเงิน | `/fs/statements` |  |
| — | RP.DETAIL | รายละเอียดประกอบ | `/reports/account-detail` |  |
| — | RP.CENTER | ศูนย์รายงาน (พิมพ์รายงาน) | `/reports/center` |  |
| — | RP.PU | รายงานระบบซื้อและเจ้าหนี้ | `/reports/center?g=2` |  |
| — | RP.SA | รายงานระบบขายและลูกหนี้ | `/reports/center?g=1` |  |
| — | RP.IC | รายงานสินค้าคงคลัง | `/reports/center?g=4` |  |
| — | RP.CHQ | รายงานเกี่ยวกับเช็ค | `/reports/center?g=3` |  |
| — | RP.GL | รายงานบัญชี (อื่น ๆ) | `/reports/center?g=5` |  |
| — | RP.TAX | รายงานภาษี | `/reports/center?g=6` |  |
| — | RP.CUSTOM | สร้างรายงานเอง | `/reports/center?g=U` |  |
| — | RP.FORM | แบบฟอร์มพิมพ์เอกสาร | `/settings/print-forms` |  |
| ✅ | SET.CO | รายละเอียดกิจการ | `/settings/company` | settings.company |
| ✅ | SET.DEF | ค่าเริ่มต้นแต่ละระบบ | `/settings/defaults` | settings.defaults.GEN, settings.defaults.IC, settings.defaults.AR, settings.defaults.AP, settings.defaults.FN, settings.defaults.GL, settings.defaults.FA, settings.defaults.PAY |
| — | SET.IAG | กลุ่มบัญชีสินค้า | `/settings/item-account-groups` |  |
| — | SET.FAG | กลุ่มบัญชีทรัพย์สิน | `/settings/asset-account-groups` |  |
| — | SET.PAYM | วิธีรับ/จ่ายชำระหนี้ | `/settings/payment-methods` |  |
| — | SET.PRD | รอบบัญชี | `/settings/periods` |  |
| — | SET.TBL | ตารางข้อมูล | `/settings/data-tables` |  |
| — | SET.DEPT | แผนก | `/settings/departments` |  |
| — | SET.BRANCH | สาขา | `/settings/branches` |  |
| — | SET.DOCNO | เลขที่เอกสาร | `/settings/doc-types` |  |
| ✅ | SET.LINK | การเชื่อมต่อบัญชี | `/settings/gl-link` | settings.gl-link |
| — | SET.SEC | ผู้ใช้งานและสิทธิ์ | `/settings/users` |  |
| — | SET.API | กุญแจ API (เชื่อมต่อระบบอื่น) | `/settings/api-keys` |  |
| — | SET.AI | AI อ่านบิล (Claude) | `/settings/ai` |  |
| — | SET.PDPA | ข้อมูลส่วนบุคคล (PDPA) | `/settings/pdpa` |  |
| — | SET.DEVICE | เครื่องสาขา (ออฟไลน์) | `/settings/devices` |  |
| — | SET.YEARFIX | ตรวจวันที่ปีผิดระบบ (พ.ศ./ค.ศ.) | `/settings/year-fix` |  |
| — | SET.NEWCO | กำหนดบริษัทใหม่ | `/companies/new` |  |
| — | SET.COS | บริษัททั้งหมด / ลบบริษัท | `/settings/companies` |  |
| — | SET.PVLOG | สิ่งที่ผู้ให้บริการทำกับบัญชีของท่าน | `/settings/provider-actions` |  |
| — | OT.LOCK | ปิดงวด / ล็อคงวด | `/settings/periods` |  |
| — | OT.YE | ประมวลผลสิ้นปี | `/gl/year-end` |  |
| — | OT.BACKUP | สำรองข้อมูล / นำข้อมูลสำรองมาใช้ | `/tools/backup` |  |
| — | OT.CHECK | ตรวจสอบข้อมูล | `/reports/center?g=5,5.A` |  |
| — | OT.LOG | แฟ้มบันทึกเหตุการณ์ทำงาน | `/tools/activity-log` |  |
| — | OT.PASS | รหัสผ่านและยืนยันตัวตน | `/account/password` |  |
| — | OT.IMPORT | นำเข้าจากระบบบัญชีอื่น | `/admin/import` |  |
| — | OT.IMPTRADE | นำเข้ารายการขาย/ซื้อจาก Excel | `/tools/trade-import` |  |
| — | OT.IMPJNL | นำเข้าใบสำคัญ (สมุดรายวัน) จาก Excel | `/gl/journals/import` |  |
