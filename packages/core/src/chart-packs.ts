/**
 * ผังบัญชีสำเร็จรูปตามประเภทธุรกิจ (เจ้าของ 18/12/2569 HANDOFF 347)
 * ผังส่วนกลาง + ชุดธุรกิจ ติ๊กได้หลายชุด — ทุกชุดมาจากรายการเดียว (CHART_MASTER) เลขบัญชีจึงไม่ซ้ำกันเมื่อรวมหลายชุด
 * ไม่มีข้อมูลของกิจการใด (ไม่มีชื่อบริษัท ชื่อคน เลขบัญชีธนาคาร) — บัญชีเงินฝากใช้ชื่อกลาง "บัญชีหลัก" ผู้ใช้แก้เป็นธนาคารของตนเอง
 * เลขบัญชีตามโครงผังมาตรฐานเดิม (1111-00 เงินสด 1130-02 ลูกหนี้ 4100-11 ขาย 5110-00 ต้นทุนขาย …) — ข้อมูลตั้งต้นตามประเภทธุรกิจ (starter-data) ใช้เลขเดียวกัน
 */

export type ChartPackKey = 'TRADE' | 'SERVICE' | 'MFG' | 'NPO';
export const CHART_PACKS: Array<{ key: ChartPackKey; th: string; en: string; hint: string }> = [
  { key: 'TRADE', th: 'ซื้อมาขายไป', en: 'Trading', hint: 'สินค้าคงเหลือ ขายสินค้า รับคืน/ส่วนลด ซื้อสินค้า ต้นทุนขาย ฝากขาย' },
  { key: 'SERVICE', th: 'บริการ', en: 'Service', hint: 'รายได้ค่าบริการ ค่าที่ปรึกษา ค่านายหน้า ต้นทุนงานบริการ ค่าจ้างผู้รับเหมา วัสดุคงเหลือ' },
  { key: 'MFG', th: 'ผลิต และนำเข้า–ส่งออก', en: 'Manufacturing and import/export', hint: 'วัตถุดิบ งานระหว่างทำ ค่าแรงทางตรง โสหุ้ยการผลิต เครื่องจักร ขายส่งออก ลูกหนี้/เจ้าหนี้ต่างประเทศ อากรขาเข้า' },
  { key: 'NPO', th: 'ไม่หวังผลกำไร (มูลนิธิ สมาคม นิติบุคคลหมู่บ้าน/อาคารชุด)', en: 'Non-profit (foundation, association, housing juristic person)', hint: 'กองทุน ค่าส่วนกลาง ค่าบำรุงสมาชิก เงินบริจาค เงินอุดหนุน ค่าใช้จ่ายโครงการ/ทรัพย์สินส่วนกลาง' },
];
export const isChartPackKey = (v: unknown): v is ChartPackKey => CHART_PACKS.some((p) => p.key === v);

export interface ChartAccount { no: string; th: string; en: string | null; parent: string | null; level: number; group: string; control: boolean; side: string; dept: boolean }
export interface ComposedChart { packs: ChartPackKey[]; accounts: ChartAccount[]; default_roles: Record<string, string>; journal_books: Array<{ code: string; prefix: string; th: string; en: string | null }> }

/**
 * รายการหลัก: ระดับ|เลขที่|ชื่อไทย|ชื่ออังกฤษ|ชุด
 * ชุด: ว่าง = ส่วนกลาง (ทุกผัง) · T S M N = ซื้อมาขายไป บริการ ผลิต ไม่หวังผลกำไร (หลายตัว = อยู่ในชุดใดก็ได้)
 *      B = มีชุดธุรกิจ (T/S/M) อย่างน้อย 1 · N! = ไม่หวังผลกำไรอย่างเดียว (ไม่มี T/S/M)
 * เลขเดียวกันหลายบรรทัด = ชื่อตามชุด ใช้บรรทัดแรกที่ตรง · บัญชีคุมที่ไม่มีบัญชีย่อยเหลือในผังที่เลือก = ไม่ใส่
 * บัญชีคุม = บรรทัดถัดไปมีระดับมากกว่า (ในรายการหลัก)
 */
const CHART_MASTER = `
1|1000-00|สินทรัพย์|Assets|
2|1100-00|สินทรัพย์หมุนเวียน|Current Assets|
3|1110-00|เงินสดและเงินฝากธนาคาร|Cash on Hand and at Banks|
4|1111-00|เงินสด|Cash|
4|1111-50|เงินสดย่อย|Petty Cash|
4|1111-60|เงินรอเรียกเก็บจากบัตรเครดิต|Credit Card Receipts Receivable|
4|1112-00|เงินฝากกระแสรายวัน|Current Accounts|
5|1112-01|เงินฝากกระแสรายวัน-บัญชีหลัก|Current Account – Main|
4|1113-00|เงินฝากออมทรัพย์|Savings Accounts|
5|1113-01|เงินฝากออมทรัพย์-บัญชีหลัก|Savings Account – Main|
4|1114-00|เงินฝากประจำ|Fixed Deposits|
5|1114-01|เงินฝากประจำ-บัญชีหลัก|Fixed Deposit – Main|
4|1115-00|เงินโอนระหว่างทาง|Cash in Transit|
3|1120-00|เงินลงทุนระยะสั้น|Short-term Investments|
3|1130-00|ลูกหนี้การค้าและตั๋วเงินรับ|Trade and Notes Receivable|
4|1130-01|ลูกหนี้การค้า-ต่างประเทศ|Trade Receivables – Overseas|M
4|1130-02|ลูกหนี้การค้า|Trade Receivables|B
4|1130-02|ลูกหนี้|Receivables|N!
4|1130-03|เช็ครับลงวันที่ล่วงหน้า|Post-dated Cheques Received|
4|1130-04|ค่าเผื่อหนี้สงสัยจะสูญ|Allowance for Doubtful Accounts|
4|1130-05|ลูกหนี้อื่น ๆ|Other Receivables|
4|1130-06|ลูกหนี้พนักงาน|Employee Receivables|
4|1130-07|ลูกหนี้การค้าฝากขาย|Consignment Receivables|T
4|1130-08|ลูกหนี้ค่าส่วนกลางและค่าบำรุงสมาชิก|Common Fees and Membership Dues Receivable|N
3|1140-00|สินค้าคงเหลือ|Inventories|
4|1140-01|วัตถุดิบคงเหลือ|Raw Materials|M
4|1140-02|สินค้าคงเหลือ|Merchandise and Finished Goods|TM
4|1140-02|วัสดุคงเหลือ|Supplies on Hand|S
4|1140-03|งานระหว่างทำ|Work in Process|M
4|1140-04|สินค้าระหว่างทาง|Goods in Transit|TM
3|1150-00|สินทรัพย์หมุนเวียนอื่น ๆ|Other Current Assets|
4|1151-00|ค่าใช้จ่ายจ่ายล่วงหน้าและภาษีจ่ายล่วงหน้า|Prepaid Expenses and Prepaid Taxes|
5|1151-01|ภาษีเงินได้ถูกหัก ณ ที่จ่าย|Withholding Tax Deducted at Source|
5|1151-02|ภาษีเงินได้นิติบุคคลจ่ายล่วงหน้า (ภ.ง.ด.51)|Prepaid Corporate Income Tax (PND 51)|B
5|1151-03|ค่าเช่าจ่ายล่วงหน้า|Prepaid Rent|
5|1151-04|ค่าเบี้ยประกันภัยจ่ายล่วงหน้า|Prepaid Insurance|
5|1151-05|ภาษีหัก ณ ที่จ่ายรอเรียกคืน|Withholding Tax Recoverable|
5|1151-08|ค่าใช้จ่ายจ่ายล่วงหน้าอื่น ๆ|Other Prepaid Expenses|
4|1152-00|เงินทดรองจ่าย|Advances|
5|1152-01|เงินทดรองจ่าย-พนักงาน|Advances – Employees|
5|1152-05|เงินทดรองจ่ายอื่น ๆ|Other Advances|
4|1153-00|รายได้ค้างรับ|Accrued Income|
5|1153-01|ดอกเบี้ยค้างรับ|Accrued Interest Income|
5|1153-02|รายได้ค้างรับอื่น|Other Accrued Income|
4|1154-00|ภาษีมูลค่าเพิ่ม|Value Added Tax|
5|1154-01|ภาษีซื้อ|Input VAT|
5|1154-02|ภาษีซื้อ-ยังไม่ถึงกำหนด|Input VAT – Not Yet Due|
5|1154-03|ลูกหนี้กรมสรรพากร|Receivable – Revenue Department|
5|1154-04|ภาษีซื้อรอเครดิต (ภ.พ.36)|Input VAT – Pending Credit (PP 36)|
4|1155-00|เงินมัดจำจ่าย|Deposits Paid|
5|1155-01|เงินมัดจำจ่าย-ค่าสินค้าและบริการ|Deposits Paid – Goods and Services|
5|1155-02|เงินมัดจำจ่ายอื่น ๆ|Deposits Paid – Others|
2|1200-00|เงินให้กู้ยืมแก่กรรมการและลูกจ้าง|Loans to Directors and Employees|
3|1210-00|เงินให้กู้ยืมแก่กรรมการ|Loans to Directors|
3|1220-00|เงินให้กู้ยืมแก่ลูกจ้าง|Loans to Employees|
2|1300-00|เงินลงทุนระยะยาว|Long-term Investments|
3|1300-01|เงินลงทุนในบริษัทย่อยและบริษัทร่วม|Investments in Subsidiaries and Associates|B
3|1300-02|เงินลงทุนระยะยาวอื่น|Other Long-term Investments|
2|1400-00|ที่ดิน อาคารและอุปกรณ์สุทธิ|Property, Plant and Equipment – Net|
3|1410-00|ที่ดิน อาคารและอุปกรณ์|Property, Plant and Equipment|
4|1410-01|ที่ดิน|Land|
4|1410-02|อาคาร|Buildings|
4|1410-03|ส่วนปรับปรุงอาคาร|Building Improvements|
4|1410-04|เครื่องตกแต่งสำนักงาน|Furniture and Fixtures|
4|1410-05|ยานพาหนะ|Vehicles|
4|1410-06|เครื่องใช้สำนักงานและคอมพิวเตอร์|Office Equipment and Computers|
4|1410-07|เครื่องจักรและอุปกรณ์โรงงาน|Machinery and Factory Equipment|M
4|1410-08|งานระหว่างก่อสร้าง|Construction in Progress|
3|1420-00|ค่าเสื่อมราคาสะสม|Accumulated Depreciation|
4|1420-02|ค่าเสื่อมราคาสะสม-อาคาร|Accumulated Depreciation – Buildings|
4|1420-03|ค่าเสื่อมราคาสะสม-ส่วนปรับปรุงอาคาร|Accumulated Depreciation – Building Improvements|
4|1420-04|ค่าเสื่อมราคาสะสม-เครื่องตกแต่งสำนักงาน|Accumulated Depreciation – Furniture and Fixtures|
4|1420-05|ค่าเสื่อมราคาสะสม-ยานพาหนะ|Accumulated Depreciation – Vehicles|
4|1420-06|ค่าเสื่อมราคาสะสม-เครื่องใช้สำนักงานและคอมพิวเตอร์|Accumulated Depreciation – Office Equipment and Computers|
4|1420-08|ค่าเสื่อมราคาสะสม-เครื่องจักรและอุปกรณ์โรงงาน|Accumulated Depreciation – Machinery and Factory Equipment|M
2|1500-00|สินทรัพย์ไม่หมุนเวียนอื่น|Other Non-current Assets|
3|1500-01|เงินประกัน|Guarantee Deposits|
3|1500-02|เงินมัดจำการเช่า|Rental Deposits|
3|1500-03|ดอกเบี้ยรอตัดบัญชี|Deferred Interest|
3|1500-04|สินทรัพย์ไม่มีตัวตน (ลิขสิทธิ์ ซอฟต์แวร์)|Intangible Assets (Copyrights, Software)|
1|2000-00|หนี้สิน|Liabilities|
2|2100-00|หนี้สินหมุนเวียน|Current Liabilities|
3|2110-00|เงินเบิกเกินบัญชีและเงินกู้ยืมระยะสั้นจากธนาคาร|Bank Overdrafts and Short-term Bank Loans|
3|2120-00|เจ้าหนี้การค้าและตั๋วเงินจ่าย|Trade and Notes Payable|
4|2120-01|เจ้าหนี้การค้า|Trade Payables|B
4|2120-01|เจ้าหนี้|Payables|N!
4|2120-02|เจ้าหนี้การค้า-ต่างประเทศ|Trade Payables – Overseas|M
4|2120-03|เช็คจ่ายลงวันที่ล่วงหน้า|Post-dated Cheques Issued|
4|2120-04|เจ้าหนี้บัตรเครดิต|Credit Card Payable|
3|2130-00|หนี้สินหมุนเวียนอื่น|Other Current Liabilities|
4|2131-00|ค่าใช้จ่ายค้างจ่าย|Accrued Expenses|
5|2131-01|เงินเดือนค้างจ่าย|Accrued Salaries|
5|2131-02|โบนัสค้างจ่าย|Accrued Bonuses|
5|2131-03|ค่านายหน้าค้างจ่าย|Accrued Commissions|
5|2131-04|เงินประกันสังคมรอนำส่ง|Social Security Contributions Payable|
5|2131-05|ค่าโทรศัพท์และอินเทอร์เน็ตค้างจ่าย|Accrued Telephone and Internet|
5|2131-07|ค่าน้ำประปาค้างจ่าย|Accrued Water|
5|2131-08|ค่าไฟฟ้าค้างจ่าย|Accrued Electricity|
5|2131-09|ดอกเบี้ยค้างจ่าย|Accrued Interest|
5|2131-10|ค่าธรรมเนียมวิชาชีพค้างจ่าย|Accrued Professional Fees|
5|2131-12|เงินกองทุนสำรองเลี้ยงชีพรอนำส่ง|Provident Fund Contributions Payable|
5|2131-15|ค่าใช้จ่ายค้างจ่ายอื่น ๆ|Other Accrued Expenses|
4|2132-00|ภาษีค้างจ่าย|Taxes Payable|
5|2132-01|ภาษีหัก ณ ที่จ่ายค้างจ่าย ภ.ง.ด.1|Withholding Tax Payable – PND 1|
5|2132-02|ภาษีหัก ณ ที่จ่ายค้างจ่าย ภ.ง.ด.3/53|Withholding Tax Payable – PND 3/53|
5|2132-03|ภาษีหัก ณ ที่จ่ายค้างจ่าย ภ.ง.ด.54|Withholding Tax Payable – PND 54|
5|2132-04|ภาษีเงินได้นิติบุคคลค้างจ่าย|Corporate Income Tax Payable|B
5|2132-05|ภาษีหัก ณ ที่จ่ายค้างจ่าย ภ.ง.ด.2|Withholding Tax Payable – PND 2|
4|2133-00|รายได้รับล่วงหน้า|Deferred Revenue|
5|2133-01|รายได้รับล่วงหน้า|Deferred Revenue|
5|2133-02|ค่าส่วนกลางและค่าบำรุงรับล่วงหน้า|Common Fees and Dues Received in Advance|N
4|2134-00|เงินทดรองรับ|Advances Received|
4|2135-00|เงินมัดจำรับ|Deposits Received|
5|2135-02|เงินมัดจำรับ-ค่าสินค้าและบริการ|Deposits Received – Goods and Services|
5|2135-03|เงินประกันรับ|Guarantee Deposits Received|
4|2136-00|ภาษีมูลค่าเพิ่ม|Value Added Tax|
5|2136-01|ภาษีขาย|Output VAT|
5|2136-02|ภาษีขาย-ยังไม่ถึงกำหนด|Output VAT – Not Yet Due|
5|2136-03|เจ้าหนี้กรมสรรพากร|Payable – Revenue Department|
5|2136-04|ภาษีมูลค่าเพิ่มค้างจ่าย ภ.พ.36|VAT Payable – PP 36|
4|2140-00|เจ้าหนี้เงินสดย่อย|Petty Cash Payable|
4|2150-00|เจ้าหนี้อื่น|Other Payables|
2|2200-00|หนี้สินไม่หมุนเวียน|Non-current Liabilities|
3|2210-00|เงินกู้ยืมระยะยาวจากธนาคาร|Long-term Bank Loans|
3|2220-00|เงินกู้ยืมจากกรรมการ|Loans from Directors|B
3|2230-00|เจ้าหนี้สัญญาเช่าและเช่าซื้อ|Lease and Hire-purchase Liabilities|
2|2300-00|หนี้สินอื่น ๆ|Other Liabilities|
3|2300-01|เงินปันผลค้างจ่าย|Dividends Payable|B
3|2300-02|เงินประกันการทำงานพนักงาน|Employee Guarantee Deposits|
1|3000-00|ส่วนของผู้ถือหุ้น|Shareholders' Equity|B
1|3000-00|ส่วนของกองทุน|Fund Balance|N!
2|3100-00|ทุน|Share Capital|B
2|3150-00|สำรองตามกฎหมาย|Legal Reserve|B
2|3200-00|กำไร(ขาดทุน)สะสม|Retained Earnings|B
2|3200-00|รายได้สูง(ต่ำ)กว่าค่าใช้จ่ายสะสม|Accumulated Surplus (Deficit)|N!
2|3300-00|กำไร(ขาดทุน)สุทธิ|Net Profit (Loss)|B
2|3300-00|รายได้สูง(ต่ำ)กว่าค่าใช้จ่ายงวดนี้|Surplus (Deficit) for the Period|N!
2|3400-00|เงินปันผลจ่าย|Dividends|B
2|3500-00|กองทุน|Funds|N
3|3500-01|กองทุนทั่วไป|General Fund|N
3|3500-02|กองทุนสำรอง|Reserve Fund|N
3|3500-03|กองทุนเพื่อวัตถุประสงค์เฉพาะ|Restricted Fund|N
3|3500-04|เงินกองทุนแรกเข้า|Initial Fund Contributions|N
1|4000-00|รายได้|Revenue|
2|4100-00|รายได้จากการขาย-สุทธิ|Net Sales|
3|4100-10|รายได้จากการขาย|Sales|
4|4100-11|รายได้จากการขายสินค้า|Sales of Goods|TM
4|4100-12|รายได้จากการขายสินค้า-ส่งออก|Export Sales|M
4|4100-13|รายได้จากการขายสินค้าที่ผลิต|Sales of Manufactured Goods|M
4|4100-14|รายได้จากการขายสินค้าฝากขาย|Consignment Sales|T
3|4100-30|รับคืนสินค้า|Sales Returns|TM
3|4100-40|ส่วนลดจ่าย|Sales Discounts|TM
2|4200-00|รายได้จากการให้บริการ|Service Income|
3|4200-10|รายได้ค่าบริการ|Service Income|S
3|4200-20|รายได้ค่าบริการ-ต่างประเทศ|Service Income – Overseas|S
3|4200-30|รายได้ค่านายหน้า|Commission Income|S
3|4200-40|รายได้ค่าที่ปรึกษา|Consulting Fee Income|S
3|4200-90|ลดหนี้ค่าบริการ|Service Credit Notes|S
3|4200-91|ส่วนลดค่าบริการ|Service Discounts|S
2|4300-00|รายได้อื่น ๆ|Other Income|
3|4300-01|ดอกเบี้ยรับ|Interest Income|
3|4300-02|กำไร(ขาดทุน)จากการจำหน่ายทรัพย์สิน|Gain (Loss) on Disposal of Assets|
3|4300-03|กำไรจากอัตราแลกเปลี่ยน|Foreign Exchange Gain|
3|4300-04|รายได้จากการขายเศษวัสดุ|Scrap Sales|M
3|4300-05|รายได้บริการอื่น ๆ|Other Service Income|
3|4300-06|รายได้อื่น ๆ|Other Income|
3|4300-07|รายได้ค่าเช่า|Rental Income|
2|4400-00|รายได้จากสมาชิกและเงินบริจาค|Member Income and Donations|N
3|4400-01|ค่าส่วนกลาง|Common Area Fees|N
3|4400-02|ค่าบำรุงสมาชิก|Membership Dues|N
3|4400-03|ค่าสมาชิกแรกเข้า|Entrance Fees|N
3|4400-04|เงินบริจาค|Donations Received|N
3|4400-05|เงินอุดหนุนและเงินสนับสนุน|Grants and Sponsorships|N
3|4400-06|รายได้จากการจัดกิจกรรม|Activity and Event Income|N
3|4400-07|เงินเพิ่มจากการชำระล่าช้า|Late Payment Charges|N
3|4400-08|ส่วนลดและลดหนี้ค่าส่วนกลาง|Common Fee Discounts and Credit Notes|N
1|5000-00|ค่าใช้จ่าย|Expenses|
2|5100-00|ต้นทุนขายและต้นทุนบริการ|Cost of Sales and Services|
3|5110-00|ต้นทุนสินค้าที่ขาย|Cost of Goods Sold|TM
3|5130-00|ซื้อสุทธิ|Net Purchases|
4|5130-01|ซื้อสินค้าและวัตถุดิบ|Purchases|TM
4|5130-02|ส่วนลดรับ|Purchase Discounts|TM
4|5130-03|ส่งคืนสินค้า|Purchase Returns|TM
4|5130-04|ค่าขนส่งขาเข้า|Freight-in|TM
4|5130-05|ค่าใช้จ่ายในการนำเข้า|Import Expenses|M
4|5130-06|อากรขาเข้า|Import Duties|M
3|5140-00|ค่าแรงทางตรง|Direct Labour|M
3|5150-00|ค่าใช้จ่ายในการผลิต|Manufacturing Overhead|M
4|5150-01|ค่าจ้างผลิตภายนอก|Subcontracted Production|M
4|5150-02|ค่าแรงงาน-ฝ่ายผลิต|Production Wages|M
4|5150-03|วัสดุสิ้นเปลืองในการผลิต|Production Supplies|M
4|5150-04|ค่าบรรจุหีบห่อ|Packing Expenses|M
4|5150-05|ค่าซ่อมแซมบำรุงรักษา-โรงงาน|Factory Repairs and Maintenance|M
4|5150-06|ค่าไฟฟ้า-โรงงาน|Factory Electricity|M
4|5150-07|ค่าเช่าโรงงาน|Factory Rent|M
4|5150-08|ค่าใช้จ่ายการผลิตอื่น|Other Manufacturing Overhead|M
3|5160-00|ต้นทุนงานบริการ|Cost of Services|S
4|5160-01|ต้นทุนงานบริการ|Cost of Services|S
4|5160-02|ค่าจ้างผู้รับเหมาและค่าจ้างภายนอก|Subcontractor Fees|S
4|5160-03|วัสดุใช้ในงานบริการ|Service Materials|S
2|5200-00|ค่าใช้จ่ายในการขาย|Selling Expenses|
3|5200-01|เงินเดือน-ฝ่ายขายและการตลาด|Salaries – Sales and Marketing|B
3|5200-02|ค่านายหน้า|Commissions|B
3|5200-03|ค่าสินค้าตัวอย่าง|Product Samples|TM
3|5200-04|ค่าส่งเสริมการขาย|Sales Promotion|B
3|5200-05|ค่าโฆษณาและประชาสัมพันธ์|Advertising and Public Relations|B
3|5200-06|ค่าใช้จ่ายในการส่งออก|Export Expenses|M
3|5200-07|ค่าขนส่งขาออก|Freight-out|TM
2|5300-00|ค่าใช้จ่ายในการบริหาร|Administrative Expenses|
3|5310-00|ค่าใช้จ่ายเกี่ยวกับพนักงาน|Employee Expenses|
4|5310-01|เงินเดือนและค่าจ้าง|Salaries and Wages|
4|5310-02|ค่าล่วงเวลา|Overtime|
4|5310-03|ค่าตำแหน่งและเบี้ยเลี้ยง|Position and Daily Allowances|
4|5310-04|โบนัส|Bonuses|
4|5310-05|ค่าคอมมิชชั่นและเงินเพิ่มพิเศษ|Commissions and Incentives|
4|5310-06|ค่ารักษาพยาบาล|Medical Expenses|
4|5310-07|ค่าเครื่องแบบพนักงาน|Staff Uniforms|
4|5310-08|ค่าสัมมนาและฝึกอบรม|Seminars and Training|
4|5310-09|เงินสมทบกองทุนประกันสังคม|Social Security Contributions|
4|5310-10|เงินสมทบกองทุนเงินทดแทน|Workmen's Compensation Fund Contributions|
4|5310-11|ค่าสวัสดิการอื่น ๆ|Other Staff Welfare|
4|5310-12|ค่าจัดเลี้ยงและสันทนาการพนักงาน|Staff Parties and Recreation|
4|5310-13|ค่าอาหารและเครื่องดื่มพนักงาน|Staff Meals and Beverages|
4|5310-14|ค่าเบี้ยประกันชีวิตและอุบัติเหตุพนักงาน|Staff Life and Accident Insurance|
4|5310-15|เงินสมทบกองทุนสำรองเลี้ยงชีพ|Provident Fund Contributions|
4|5310-16|ภาษีเงินได้ที่ออกแทนพนักงาน|Income Tax Borne for Employees|
3|5320-00|ค่าใช้จ่ายสำนักงาน|Office Expenses|
4|5320-01|ค่าเครื่องเขียนและแบบพิมพ์|Stationery and Printing|
4|5320-02|ค่าซ่อมแซมและบำรุงรักษา|Repairs and Maintenance|
4|5320-03|วัสดุสิ้นเปลืองสำนักงาน|Office Supplies|
4|5320-04|ค่าวารสารและค่าสมาชิก|Subscriptions and Memberships|
4|5320-05|ค่าเช่า|Rent|
4|5320-06|ค่ารักษาความปลอดภัย|Security Services|
4|5320-07|ค่ารักษาความสะอาด|Cleaning Services|
4|5320-08|ค่าถ่ายเอกสาร|Photocopying|
4|5320-09|ค่าเครื่องใช้สำนักงานมูลค่าต่ำ|Low-value Office Equipment|
4|5320-10|ค่าน้ำมันเชื้อเพลิง|Fuel|
4|5320-11|ค่าเดินทาง|Travel|
4|5320-12|ค่าซ่อมบำรุงยานพาหนะ|Vehicle Repairs and Maintenance|
4|5320-13|ค่ารับรอง|Entertainment|
3|5330-00|ค่าสาธารณูปโภคและสื่อสาร|Utilities and Communication|
4|5330-01|ค่าโทรศัพท์|Telephone|
4|5330-02|ค่าไฟฟ้า|Electricity|
4|5330-03|ค่าน้ำประปา|Water|
4|5330-04|ค่าไปรษณีย์และขนส่งเอกสาร|Postage and Courier|
4|5330-05|ค่าอินเทอร์เน็ต|Internet|
4|5330-06|ค่าเว็บไซต์ โดเมน และอีเมล|Website, Domain and Email|
4|5330-07|ค่าบริการซอฟต์แวร์|Software Subscriptions|
3|5340-00|ค่าเสื่อมราคาและค่าตัดจำหน่าย|Depreciation and Amortisation|
4|5340-02|ค่าเสื่อมราคา-อาคาร|Depreciation – Buildings|
4|5340-03|ค่าเสื่อมราคา-ส่วนปรับปรุงอาคาร|Depreciation – Building Improvements|
4|5340-04|ค่าเสื่อมราคา-เครื่องตกแต่งสำนักงาน|Depreciation – Furniture and Fixtures|
4|5340-05|ค่าเสื่อมราคา-ยานพาหนะ|Depreciation – Vehicles|
4|5340-06|ค่าเสื่อมราคา-เครื่องใช้สำนักงานและคอมพิวเตอร์|Depreciation – Office Equipment and Computers|
4|5340-07|ค่าเสื่อมราคา-เครื่องจักรและอุปกรณ์โรงงาน|Depreciation – Machinery and Factory Equipment|M
4|5340-08|ค่าตัดจำหน่ายสินทรัพย์ไม่มีตัวตน|Amortisation of Intangible Assets|
3|5350-00|ค่าเบี้ยประกันภัย|Insurance Premiums|
4|5350-01|ค่าเบี้ยประกันภัย-อาคาร|Insurance – Buildings|
4|5350-02|ค่าเบี้ยประกันภัย-อุปกรณ์|Insurance – Equipment|
4|5350-03|ค่าเบี้ยประกันภัย-เครื่องตกแต่ง|Insurance – Furniture and Fixtures|
4|5350-04|ค่าเบี้ยประกันภัย-ยานพาหนะ|Insurance – Vehicles|
4|5350-05|ค่าเบี้ยประกันภัย-สินค้า|Insurance – Inventory|TM
3|5360-00|ค่าภาษีและค่าธรรมเนียม|Taxes and Fees|
4|5360-01|ภาษีที่ดินและสิ่งปลูกสร้าง|Land and Building Tax|
4|5360-02|ภาษียานพาหนะ|Vehicle Tax|
4|5360-03|ภาษีป้าย|Signboard Tax|
4|5360-04|ค่าธรรมเนียมธนาคาร|Bank Charges|
4|5360-05|ค่าธรรมเนียมอื่น ๆ|Other Fees|
4|5360-06|ค่าธรรมเนียมหนังสือค้ำประกัน|Letter of Guarantee Fees|
4|5360-07|อากรแสตมป์|Stamp Duty|
3|5370-00|ค่าธรรมเนียมวิชาชีพ|Professional Fees|
4|5370-01|ค่าบริการทำบัญชี|Bookkeeping Fees|
4|5370-02|ค่าสอบบัญชี|Audit Fees|
4|5370-03|ค่าที่ปรึกษา|Consulting Fees|
4|5370-04|ค่าที่ปรึกษากฎหมาย|Legal Fees|
4|5370-05|ค่าธรรมเนียมวิชาชีพอื่น|Other Professional Fees|
3|5380-00|ค่าใช้จ่ายอื่น ๆ|Other Expenses|
4|5380-01|ค่าบริจาค|Donations|
4|5380-02|กำไรขาดทุนจากอัตราแลกเปลี่ยน|Foreign Exchange Gain or Loss|
4|5380-03|ค่าใช้จ่ายก่อนดำเนินงานตัดจ่าย|Pre-operating Expenses Written Off|B
4|5380-04|ดอกเบี้ยจ่าย-เช่าซื้อ|Interest – Hire Purchase|
4|5380-05|ส่วนขาดและเกินจากการรับชำระ|Payment Differences|
4|5380-06|ค่าใช้จ่ายเบ็ดเตล็ด|Miscellaneous Expenses|
4|5380-07|ขาดทุนจากสินค้าสูญหายและเสียหาย|Loss on Missing and Damaged Inventory|TM
4|5380-08|เงินขาดเกินบัญชี|Cash Over and Short|
3|5390-00|ค่าใช้จ่ายต้องห้าม|Non-deductible Expenses|
4|5390-01|ภาษีซื้อขอคืนไม่ได้|Non-claimable Input VAT|
4|5390-02|หนี้สูญ|Bad Debts|
4|5390-03|เบี้ยปรับและเงินเพิ่ม|Tax Penalties and Surcharges|
4|5390-04|ภาษีเงินได้นิติบุคคลตัดจ่าย|Corporate Income Tax Written Off|B
4|5390-05|ภาษีหัก ณ ที่จ่ายออกแทน|Withholding Tax Borne|
4|5390-06|ภาษีขายออกแทน|Output VAT Borne|
4|5390-07|รายจ่ายต้องห้ามอื่น|Other Non-deductible Expenses|
2|5400-00|ค่าใช้จ่ายตามวัตถุประสงค์และทรัพย์สินส่วนกลาง|Program and Common Property Expenses|N
3|5400-01|ค่าใช้จ่ายโครงการและกิจกรรม|Program and Activity Expenses|N
3|5400-02|เงินช่วยเหลือและทุนการศึกษา|Grants and Scholarships Paid|N
3|5400-03|ค่าดูแลรักษาทรัพย์สินส่วนกลาง|Common Property Maintenance|N
3|5400-04|ค่าจ้างบริหารจัดการ|Management Fees|N
3|5400-05|ค่าไฟฟ้าส่วนกลาง|Common Area Electricity|N
3|5400-06|ค่าจัดเก็บขยะ|Waste Collection|N
3|5400-07|ค่าประชุมใหญ่และค่าประชุมกรรมการ|General and Committee Meeting Expenses|N
2|6000-00|ค่าใช้จ่ายทางการเงิน|Finance Costs|
3|6000-01|ดอกเบี้ยจ่าย-เงินกู้|Interest – Loans|
3|6000-02|ดอกเบี้ยจ่าย-เงินเบิกเกินบัญชี|Interest – Overdrafts|
3|6000-03|ดอกเบี้ยจ่ายอื่น|Other Interest|
2|7000-00|ภาษีเงินได้นิติบุคคล|Corporate Income Tax|B
2|9999-98|บัญชีพักยอดยกมา|Opening Balance Suspense|
2|9999-99|บัญชีพัก|Suspense|
`;

/** บัญชีเพื่อลงรายวัน: บทบาท → เลขบัญชีที่ใช้ได้ตามลำดับ (บัญชีแรกที่มีในผังที่เลือก) */
const ROLE_CANDIDATES: Record<string, string[]> = {
  RETAINED_EARNINGS: ['3200-00'], SUSPENSE: ['9999-99'], OPENING_BALANCE: ['9999-98'],
  CASH: ['1111-00'], PETTY_CASH: ['1111-50'], AR: ['1130-02'], CHEQUE_RECEIVED: ['1130-03'], INVENTORY: ['1140-02'],
  PREPAID_TAX: ['1151-01'], VAT_REFUND: ['1154-03'], INPUT_VAT: ['1154-01'], INPUT_VAT_PENDING: ['1154-02'], INPUT_VAT_PP36: ['1154-04'],
  WHT_RECOVERABLE: ['1151-05'], DEPOSIT_PAID: ['1155-01'], FIXED_ASSET: ['1410-00'],
  AP: ['2120-01'], CHEQUE_PAID: ['2120-03'], WHT_PAYABLE: ['2132-02'], PP36_PAYABLE: ['2136-04'], VAT_PAYABLE: ['2136-03'],
  OUTPUT_VAT: ['2136-01'], OUTPUT_VAT_PENDING: ['2136-02'], DEPOSIT_RECEIVED: ['2135-02'], COMMISSION_PAYABLE: ['2131-03'],
  CASH_SALES: ['4100-11', '4200-10', '4400-01', '4300-06'], CREDIT_SALES: ['4100-11', '4200-10', '4400-01', '4300-06'],
  SALES_RETURN: ['4100-30', '4200-90', '4400-08'], SALES_DISCOUNT: ['4100-40', '4200-91', '4400-08'],
  INTEREST_INCOME: ['4300-01'], BANK_INCOME: ['4300-01'], OTHER_INCOME: ['4300-06'], FX_GAIN_LOSS: ['5380-02'],
  COGS: ['5110-00', '5160-01'], PURCHASES: ['5130-01', '5160-03', '5400-01', '5380-06'], PURCHASE_RETURN: ['5130-03'], PURCHASE_DISCOUNT: ['5130-02'],
  INTEREST_EXPENSE: ['6000-01'], BANK_CHARGE: ['5360-04'], BAD_DEBT: ['5390-02'], OTHER_EXPENSE: ['5380-06'],
  COMMISSION_EXPENSE: ['5200-02', '5310-05'], INPUT_VAT_NONCLAIM: ['5390-01'], INPUT_VAT_UNCLAIMABLE: ['5390-01'],
  PAY_SALARY: ['5310-01'], PAY_OT: ['5310-02'], PAY_ALLOWANCE: ['5310-03'], PAY_BONUS: ['5310-04'], PAY_COMMISSION: ['5310-05'],
  PAY_BENEFIT: ['5310-11'], PAY_SSO_EXPENSE: ['5310-09'], PAY_PVD_EXPENSE: ['5310-15'], PAY_TAX_BORNE: ['5310-16'],
  PAY_ACCRUED: ['2131-01'], PAY_WHT1_PAYABLE: ['2132-01'], PAY_SSO_PAYABLE: ['2131-04'], PAY_PVD_PAYABLE: ['2131-12'],
  PAY_DEDUCTION_PAYABLE: ['2131-15'], PAY_EMPLOYEE_ADVANCE: ['1152-01'],
};

const JOURNAL_BOOKS = [
  { code: '00', prefix: 'JV', th: 'สมุดรายวันทั่วไป', en: 'General Journal' },
  { code: '01', prefix: 'PV', th: 'สมุดรายวันจ่าย', en: 'Payment Journal' },
  { code: '02', prefix: 'RV', th: 'สมุดรายวันรับ', en: 'Receive Journal' },
  { code: '03', prefix: 'SV', th: 'สมุดรายวันขาย', en: 'Sales Journal' },
  { code: '04', prefix: 'UV', th: 'สมุดรายวันซื้อ', en: 'Purchase Journal' },
];

interface MasterLine { level: number; no: string; th: string; en: string; tag: string; control: boolean; parent: string | null }
let master: MasterLine[] | null = null;
function masterLines(): MasterLine[] {
  if (master) return master;
  const rows = CHART_MASTER.trim().split('\n').map((l) => { const [lv, no, th, en, tag] = l.split('|'); return { level: Number(lv), no: no!, th: th!, en: en!, tag: (tag ?? '').trim() }; });
  // บัญชีคุม/บัญชีคุมของแต่ละเลข จากบรรทัดแรกของเลขนั้น (บรรทัดชื่อตามชุดของเลขเดียวกันใช้โครงเดียวกัน)
  const out: MasterLine[] = [];
  const stack: string[] = [];
  const uniq: typeof rows = [];
  for (const r of rows) if (!uniq.length || uniq[uniq.length - 1]!.no !== r.no) uniq.push(r);
  const ctl = new Map<string, boolean>();
  uniq.forEach((r, i) => ctl.set(r.no, (uniq[i + 1]?.level ?? 0) > r.level));
  for (const r of rows) {
    stack.length = r.level - 1;
    const parent = r.level > 1 ? stack[r.level - 2] ?? null : null;
    stack[r.level - 1] = r.no;
    out.push({ ...r, control: ctl.get(r.no)!, parent });
  }
  master = out;
  return out;
}

const tagFits = (tag: string, packs: ReadonlySet<ChartPackKey>) => {
  const business = packs.has('TRADE') || packs.has('SERVICE') || packs.has('MFG');
  if (!tag) return true;
  if (tag === 'B') return business;
  if (tag === 'N!') return packs.has('NPO') && !business;
  return [...tag].some((c) => (c === 'T' && packs.has('TRADE')) || (c === 'S' && packs.has('SERVICE')) || (c === 'M' && packs.has('MFG')) || (c === 'N' && packs.has('NPO')));
};

/** ผังบัญชีจากชุดที่เลือก (อย่างน้อย 1 ชุด) — บัญชีคุมที่ไม่มีบัญชีย่อยเหลือไม่ใส่ · บทบาทใช้บัญชีแรกที่มีในผัง */
export function composeChart(packsIn: readonly ChartPackKey[]): ComposedChart {
  const packs = new Set(packsIn.filter(isChartPackKey));
  if (!packs.size) throw new Error('เลือกประเภทธุรกิจอย่างน้อย 1 แบบ');
  const picked = new Map<string, MasterLine>();
  for (const l of masterLines()) if (!picked.has(l.no) && tagFits(l.tag, packs)) picked.set(l.no, l);
  // ตัดบัญชีคุมที่ไม่มีลูก (ทำซ้ำจนนิ่ง เพราะตัดลูกแล้วแม่อาจว่าง) — ระดับ 1 คงไว้ถ้ามีลูก
  for (let changed = true; changed;) {
    changed = false;
    const hasChild = new Set([...picked.values()].map((l) => l.parent).filter(Boolean) as string[]);
    for (const [no, l] of picked) if (l.control && !hasChild.has(no)) { picked.delete(no); changed = true; }
  }
  const accounts: ChartAccount[] = [...picked.values()].map((l) => {
    const g = l.no[0]!;
    const group = g === '1' || g === '2' || g === '3' || g === '4' ? g : '5';
    return { no: l.no, th: l.th, en: l.en, parent: l.parent, level: l.level, group, control: l.control, side: group === '1' || group === '5' ? 'D' : 'C', dept: false };
  });
  const have = new Map(accounts.map((a) => [a.no, a]));
  const default_roles: Record<string, string> = {};
  for (const [role, cands] of Object.entries(ROLE_CANDIDATES)) {
    // บทบาทส่วนใหญ่ต้องเป็นบัญชีย่อย · FIXED_ASSET เป็นบัญชีคุมได้
    const no = cands.find((c) => have.has(c) && (role === 'FIXED_ASSET' || !have.get(c)!.control));
    if (no) default_roles[role] = no;
  }
  return { packs: [...packs], accounts, default_roles, journal_books: JOURNAL_BOOKS };
}

/** ชุดตั้งต้นตามต้นแบบธุรกิจ (ข้อมูลตั้งต้น) — ใช้ตอนสมัครใช้งาน/บริษัทแรก */
export function packsForStarter(starter: string | null | undefined): ChartPackKey[] {
  return starter === 'SERVICE' ? ['SERVICE'] : starter === 'MFG' ? ['MFG'] : ['TRADE'];
}
/** ต้นแบบธุรกิจที่เข้ากับชุดที่เลือก (ผลิต > ซื้อมาขายไป > บริการ · ไม่หวังผลกำไรอย่างเดียว = บริการ) */
export function starterForPacks(packs: readonly ChartPackKey[]): 'TRADE' | 'SERVICE' | 'MFG' {
  return packs.includes('MFG') ? 'MFG' : packs.includes('TRADE') ? 'TRADE' : 'SERVICE';
}

/**
 * ชื่อบัญชีที่มีเลขบัญชีธนาคาร (หรือเลขยาวที่เป็นข้อมูลของกิจการ) — ไม่คัดลอกไปบริษัทอื่น
 * ตัวเลขตั้งแต่ 9 หลักขึ้นไป (มีขีด/ช่องว่างคั่นได้) เช่น 531-3-01174-3 · 840-300106-9 · 8401010019005116501
 */
export function hasBankNumber(name: string | null | undefined): boolean {
  if (!name) return false;
  for (const m of name.matchAll(/\d[\d\s-]*\d/g)) if (m[0].replace(/\D/g, '').length >= 9) return true;
  return false;
}
