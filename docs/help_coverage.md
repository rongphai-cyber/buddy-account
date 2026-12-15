# ผู้ช่วย Buddy — ความครอบคลุมของคำแนะนำ

> สร้างอัตโนมัติด้วย `pnpm help:coverage` จาก `packages/core/src/help` และ `packages/core/src/menu.ts` — อย่าแก้ไฟล์นี้เอง

**มีคำแนะนำจริง 131 / 131 เมนู** (หัวข้อทั้งหมด 175 หัวข้อ) · ต้องครบ 100% — ชุดทดสอบ packages/core/src/help/help.test.ts ล้มถ้าเมนูใหม่ไม่มีหัวข้อ

| มี | รหัสเมนู | เมนู | ที่อยู่ | หัวข้อ |
|---|---|---|---|---|
| ✅ | PU.AE | จ่ายเงินมัดจำ | `/pu/deposits` | pu.deposits.list, pu.deposits.form |
| ✅ | PU.PO | ใบสั่งซื้อ | `/pu/orders` | pu.orders.list, pu.orders.form |
| ✅ | PU.RR | ซื้อเงินเชื่อ / ซื้อเงินสด | `/pu/invoices` | pu.invoices.list, pu.invoices.form |
| ✅ | PU.OE | บันทึกค่าใช้จ่ายอื่น ๆ | `/pu/other-expense` | pu.other-expense.list, pu.other-expense.form |
| ✅ | PU.SUP | รายละเอียดผู้จำหน่าย | `/ap/suppliers` | ap.suppliers |
| ✅ | PU.EXP | รายละเอียดค่าใช้จ่ายอื่น ๆ | `/ap/other-expenses` | ap.other-expenses |
| ✅ | SA.QT | ใบเสนอราคา | `/sa/quotations` | sa.quotations.list, sa.quotations.form |
| ✅ | SA.AI | รับเงินมัดจำ | `/sa/deposits` | sa.deposits.list, sa.deposits.form |
| ✅ | SA.RD | คืนเงินมัดจำ | `/sa/deposit-refunds` | sa.deposit-refunds.list, sa.deposit-refunds.form |
| ✅ | SA.SO | ใบสั่งขาย | `/sa/orders` | sa.orders.list, sa.orders.form |
| ✅ | SA.IV | ขายเงินเชื่อ / ขายเงินสด | `/sa/invoices` | sa.invoices.list, sa.invoices.form, popup.deposit-pick |
| ✅ | SA.OI | บันทึกรายได้อื่น ๆ | `/sa/other-income` | sa.other-income.list, sa.other-income.form |
| ✅ | SA.CUS | รายละเอียดลูกค้า | `/ar/customers` | ar.customers |
| ✅ | SA.INC | รายละเอียดรายได้อื่น ๆ | `/ar/other-incomes` | ar.other-incomes |
| ✅ | SA.SLM | รายละเอียดพนักงานขาย | `/ar/salespersons` | ar.salespersons |
| ✅ | SA.COMS | แบบค่าคอมมิชชั่น | `/sa/commission-schemes` | sa.commission-schemes |
| ✅ | SA.COM | คำนวณค่าคอมมิชชั่น / ตั้งค้างจ่าย | `/sa/commissions` | sa.commissions.list, sa.commissions.form |
| ✅ | FI.AR.BI | ใบวางบิล | `/fi/ar/bills` | fi.ar.bills.list, fi.ar.bills.form |
| ✅ | FI.AR.BD | บันทึกวันนัดรับชำระเงิน | `/fi/ar/bill-appointments` | fi.ar.bill-appointments |
| ✅ | FI.AR.DR | ใบเพิ่มหนี้ | `/fi/ar/debit-notes` | fi.ar.debit-notes.list, fi.ar.debit-notes.form |
| ✅ | FI.AR.SR | ลดหนี้ / รับคืนสินค้า | `/fi/ar/credit-notes` | fi.ar.credit-notes.list, fi.ar.credit-notes.form |
| ✅ | FI.AR.RE | รับชำระหนี้ | `/fi/ar/receipts` | fi.ar.receipts |
| ✅ | FI.AR.OB | บันทึกรายการลูกหนี้คงค้าง-ยกมา | `/fi/ar/opening` | fi.ar.opening.list, fi.ar.opening.form |
| ✅ | FI.AR.DOB | บันทึกเงินมัดจำยกมา | `/fi/ar/deposit-opening` | fi.ar.deposit-opening.list, fi.ar.deposit-opening.form |
| ✅ | FI.AP.BR | ใบรับวางบิล | `/fi/ap/bills` | fi.ap.bills.list, fi.ap.bills.form |
| ✅ | FI.AP.BD | บันทึกวันนัดจ่ายชำระเงิน | `/fi/ap/bill-appointments` | fi.ap.bill-appointments |
| ✅ | FI.AP.CP | ใบเพิ่มหนี้ | `/fi/ap/debit-notes` | fi.ap.debit-notes.list, fi.ap.debit-notes.form |
| ✅ | FI.AP.GR | ลดหนี้ / ส่งคืนสินค้า | `/fi/ap/credit-notes` | fi.ap.credit-notes.list, fi.ap.credit-notes.form |
| ✅ | FI.AP.PS | จ่ายชำระหนี้ | `/fi/ap/payments` | fi.ap.payments |
| ✅ | FI.AP.OB | บันทึกรายการเจ้าหนี้คงค้าง-ยกมา | `/fi/ap/opening` | fi.ap.opening.list, fi.ap.opening.form |
| ✅ | GL.PC.DP | จ่ายค่าใช้จ่ายจากเงินสดย่อย (DP) | `/fi/petty-cash` | bank.petty.dp.list, bank.petty.dp.form |
| ✅ | GL.PC.VR | เบิกชดเชยเงินสดย่อย (VR) | `/fi/petty-cash/vr` | bank.petty.vr.list, bank.petty.vr.form |
| ✅ | FI.BK.DQ | บันทึกเช็คนำฝาก | `/fi/cheques/slips` | bank.cheques.slips.list, bank.cheques.slips.form |
| ✅ | FI.BK.CL | บันทึกเช็คผ่าน | `/fi/cheques/pass` | bank.cheques.pass |
| ✅ | FI.BK.CR | ทะเบียนเช็ครับ | `/fi/cheques/received` | bank.cheques.received |
| ✅ | FI.BK.PC | ผ่านเช็คจ่าย | `/fi/cheques/pass-paid` | bank.cheques.pass-paid |
| ✅ | FI.BK.CP | ทะเบียนเช็คจ่าย | `/fi/cheques/paid` | bank.cheques.paid |
| ✅ | FI.BK.TX | ฝาก / ถอน / โอนเงิน | `/fi/bank/deposits` | bank.tx.list, bank.tx.form |
| ✅ | FI.BK.BOOK | สมุดเงินฝาก | `/fi/bank/book` | bank.book |
| ✅ | FI.BK.REC | กระทบยอดเงินฝากธนาคาร | `/fi/bank/reconcile` | bank.reconcile |
| ✅ | FI.BK.ACC | รายละเอียดบัญชีเงินฝาก | `/fi/bank-accounts` | bank.accounts |
| ✅ | FI.VAT.IN | แฟ้มภาษีซื้อ | `/tax/vat/P` | tax.vat.in |
| ✅ | FI.VAT.OUT | แฟ้มภาษีขาย | `/tax/vat/S` | tax.vat.out |
| ✅ | FI.VAT.ETAX | ส่งออก e-Tax Invoice (XML) | `/tax/etax` | tax.etax |
| ✅ | FI.WHT | แฟ้มภาษีหัก ณ ที่จ่าย | `/tax/wht` | tax.wht |
| ✅ | FI.WHT.CERT | พิมพ์หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) | `/tax/wht50` | tax.wht50 |
| ✅ | FI.TAX.FILE | ติดตามการยื่นภาษี | `/tax/filings` | tax.filings |
| ✅ | FI.TAX.REC | เปรียบเทียบยอดยื่นภาษีกับบัญชีแยกประเภท | `/tax/reconcile` | tax.reconcile |
| ✅ | IC.STOCK | ยอดคงเหลือ / สต๊อกการ์ด | `/ic/stock` | ic.stock |
| ✅ | IC.TRN | รายการประจำวันสินค้า | `/ic/issues` | ic.trn.list, ic.trn.form |
| ✅ | IC.ITEM | รายละเอียดสินค้า | `/ic/items` | ic.items |
| ✅ | IC.KIT | รายละเอียดสินค้าชุด | `/ic/kits` | ic.kits |
| ✅ | IC.SRV | รายละเอียดสินค้าบริการ | `/ic/services` | ic.services |
| ✅ | IC.PRICE | ตารางราคาขาย | `/ic/prices` | ic.prices |
| ✅ | IC.OB | ยอดยกมาสินค้า | `/ic/opening` | ic.opening.list, ic.opening.form |
| ✅ | IC.COUNT | รายการตรวจนับสินค้า | `/ic/counts` | ic.counts |
| ✅ | IC.SERIAL | ทะเบียนหมายเลขสินค้า | `/ic/serials` | ic.serials |
| ✅ | IC.REORDER | กำหนดจุดสั่งซื้อ | `/ic/reorder` | ic.reorder |
| ✅ | GL.JNL | ลงประจำวัน (สมุดรายวัน) | `/gl/journals` | gl.journals.list, gl.journals.form, gl.journals.bills, gl.journals.ai-read, popup.ai-bill |
| ✅ | GL.ACC | ผังบัญชี | `/gl/accounts` | gl.accounts |
| ✅ | GL.OB | บันทึกยอดยกมา | `/gl/opening` | gl.opening |
| ✅ | GL.LY | ยอดปีที่แล้ว | `/gl/prior-year` | gl.prior-year |
| ✅ | GL.BUD | งบประมาณ | `/gl/budget` | gl.budget |
| ✅ | GL.JOB | Job / โครงการ | `/gl/jobs` | gl.jobs |
| ✅ | GL.INV | บัญชีสินค้าคงเหลือ | `/gl/inventory` | gl.inventory |
| ✅ | GL.TPL | ต้นแบบวิธีการบันทึก | `/gl/templates` | gl.templates |
| ✅ | GL.BOOK | สร้างสมุดรายวัน | `/gl/books` | gl.books |
| ✅ | GL.FS | สร้างงบการเงิน | `/fs/layouts` | fs.layouts |
| ✅ | FA.ASSET | รายการทรัพย์สิน | `/fa/assets` | fa.assets.list, fa.assets.form, fa.register-popup |
| ✅ | FA.DEPR | คิดค่าเสื่อม-ลงบัญชี | `/fa/depreciation` | fa.depreciation |
| ✅ | PAY.RUN | บันทึกเงินเดือน | `/pay/runs` | pay.runs.list, pay.runs.form |
| ✅ | PAY.EMP | ทะเบียนพนักงาน | `/pay/employees` | pay.employees.list, pay.employees.form |
| ✅ | PAY.TAX | ภาษีและประกันสังคม (ภ.ง.ด.1 50 ทวิ สปส.1-10) | `/pay/tax` | pay.tax |
| ✅ | PAY.RPT | รายงานเงินเดือน | `/pay/reports` | pay.reports |
| ✅ | PAY.ITEM | รายการเงินได้/เงินหัก | `/pay/items` | pay.items |
| ✅ | PAY.LAW | อัตราภาษีและประกันสังคม | `/pay/law` | pay.law |
| ✅ | PAY.CALC | ทดลองคำนวณภาษี | `/pay/tax-calculator` | pay.calc |
| ✅ | PAY.SET | ตั้งค่าระบบเงินเดือน | `/settings/defaults?s=PAY` | settings.defaults.PAY |
| ✅ | RP.DASH | แดชบอร์ดผู้บริหาร | `/reports/dashboard` | rp.dashboard |
| ✅ | RP.TB | งบทดลอง | `/reports/trial-balance` | rp.trial-balance |
| ✅ | RP.LEDGER | บัญชีแยกประเภท | `/reports/ledger` | rp.ledger |
| ✅ | RP.JOB | ต้นทุน/กำไรตาม Job | `/reports/jobs` | rp.jobs |
| ✅ | RP.JNL | รายงานสมุดรายวัน | `/reports/journal-book` | rp.journal-book |
| ✅ | RP.FS | งบการเงิน | `/fs/statements` | rp.fs-statements |
| ✅ | RP.DETAIL | รายละเอียดประกอบ | `/reports/account-detail` | rp.account-detail |
| ✅ | RP.CENTER | ศูนย์รายงาน (พิมพ์รายงาน) | `/reports/center` | rp.center, rp.center.sa, rp.center.pu, rp.center.chq, rp.center.ic, rp.center.gl, rp.center.tax, rp.center.custom, ot.check |
| ✅ | RP.PU | รายงานระบบซื้อและเจ้าหนี้ | `/reports/center?g=2` | rp.center.pu |
| ✅ | RP.SA | รายงานระบบขายและลูกหนี้ | `/reports/center?g=1` | rp.center.sa |
| ✅ | RP.IC | รายงานสินค้าคงคลัง | `/reports/center?g=4` | rp.center.ic |
| ✅ | RP.CHQ | รายงานเกี่ยวกับเช็ค | `/reports/center?g=3` | rp.center.chq |
| ✅ | RP.GL | รายงานบัญชี (อื่น ๆ) | `/reports/center?g=5` | rp.center.gl |
| ✅ | RP.TAX | รายงานภาษี | `/reports/center?g=6` | rp.center.tax |
| ✅ | RP.CUSTOM | สร้างรายงานเอง | `/reports/center?g=U` | rp.center.custom |
| ✅ | RP.FORM | แบบฟอร์มพิมพ์เอกสาร | `/settings/print-forms` | rp.print-forms |
| ✅ | SET.CO | รายละเอียดกิจการ | `/settings/company` | settings.company |
| ✅ | SET.DEF | ค่าเริ่มต้นแต่ละระบบ | `/settings/defaults` | settings.defaults.GEN, settings.defaults.IC, settings.defaults.AR, settings.defaults.AP, settings.defaults.FN, settings.defaults.GL, settings.defaults.FA, settings.defaults.PAY |
| ✅ | SET.IAG | กลุ่มบัญชีสินค้า | `/settings/item-account-groups` | settings.item-account-groups |
| ✅ | SET.FAG | กลุ่มบัญชีทรัพย์สิน | `/settings/asset-account-groups` | settings.asset-account-groups |
| ✅ | SET.PAYM | วิธีรับ/จ่ายชำระหนี้ | `/settings/payment-methods` | settings.payment-methods |
| ✅ | SET.PRD | รอบบัญชี | `/settings/periods` | settings.periods |
| ✅ | SET.TBL | ตารางข้อมูล | `/settings/data-tables` | settings.data-tables |
| ✅ | SET.DEPT | แผนก | `/settings/departments` | settings.departments |
| ✅ | SET.BRANCH | สาขา | `/settings/branches` | settings.branches |
| ✅ | SET.DOCNO | เลขที่เอกสาร | `/settings/doc-types` | settings.doctypes, settings.doctypes.form |
| ✅ | SET.LINK | การเชื่อมต่อบัญชี | `/settings/gl-link` | settings.gl-link |
| ✅ | SET.SEC | ผู้ใช้งานและสิทธิ์ | `/settings/users` | settings.users |
| ✅ | SET.API | กุญแจ API (เชื่อมต่อระบบอื่น) | `/settings/api-keys` | settings.api-keys |
| ✅ | SET.AI | AI อ่านบิล (Claude) | `/settings/ai` | settings.ai |
| ✅ | SET.PDPA | ข้อมูลส่วนบุคคล (PDPA) | `/settings/pdpa` | settings.pdpa |
| ✅ | SET.DEVICE | เครื่องสาขา (ออฟไลน์) | `/settings/devices` | settings.devices |
| ✅ | SET.YEARFIX | ตรวจวันที่ปีผิดระบบ (พ.ศ./ค.ศ.) | `/settings/year-fix` | settings.year-fix |
| ✅ | SET.NEWCO | กำหนดบริษัทใหม่ | `/companies/new` | settings.new-company |
| ✅ | SET.COS | บริษัททั้งหมด / ลบบริษัท | `/settings/companies` | settings.companies |
| ✅ | SET.PVLOG | สิ่งที่ผู้ให้บริการทำกับบัญชีของท่าน | `/settings/provider-actions` | settings.provider-actions |
| ✅ | OT.HUB | เลือกโปรแกรม (WTS Solutions) | `/hub` | ot.hub |
| ✅ | OT.LOCK | ปิดงวด / ล็อคงวด | `/settings/periods` | settings.periods |
| ✅ | OT.YE | ประมวลผลสิ้นปี | `/gl/year-end` | ot.year-end |
| ✅ | OT.BACKUP | สำรองข้อมูล / นำข้อมูลสำรองมาใช้ | `/tools/backup` | ot.backup |
| ✅ | OT.CHECK | ตรวจสอบข้อมูล | `/reports/center?g=5,5.A` | ot.check |
| ✅ | OT.LOG | แฟ้มบันทึกเหตุการณ์ทำงาน | `/tools/activity-log` | ot.activity-log |
| ✅ | OT.PASS | รหัสผ่านและยืนยันตัวตน | `/account/password` | ot.password |
| ✅ | OT.IMPORT | นำเข้าจากระบบบัญชีอื่น | `/admin/import` | ot.import |
| ✅ | OT.IMPTRADE | นำเข้ารายการขาย/ซื้อจาก Excel | `/tools/trade-import` | ot.trade-import |
| ✅ | OT.IMPJNL | นำเข้าใบสำคัญ (สมุดรายวัน) จาก Excel | `/gl/journals/import` | ot.journal-import |
| ✅ | PV.CUS | ลูกค้าทั้งหมด (ภาพรวม) | `/provider` | pv.customers.list, pv.customers.form |
| ✅ | SET.TENANT | ใบสมัคร / เพิ่ม-แก้ไขลูกค้า | `/admin/tenants` | pv.tenants |
| ✅ | SET.PKG | แพ็กเกจและการใช้งานลูกค้า | `/admin/packages` | pv.packages |
| ✅ | PV.ACT | สิ่งที่เจ้าหน้าที่ทำกับบัญชีลูกค้า | `/provider/actions` | pv.actions |
| ✅ | PV.STAFF | เจ้าหน้าที่ผู้ให้บริการ | `/provider/staff` | pv.staff |
| ✅ | PV.ONLINE | ผู้ใช้ที่ออนไลน์อยู่ | `/provider/online` | pv.online |
| ✅ | SET.USAGE | การใช้งานและแพ็กเกจ | `/settings/usage` | set.usage |
