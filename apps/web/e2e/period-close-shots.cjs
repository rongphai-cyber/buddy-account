// HANDOFF 232: ลองหน้ารอบบัญชี (ล็อกงวด / ปิดงวด / เปิดงวดที่ปิดแล้ว) ในเบราว์เซอร์จริง + ถ่ายภาพ 1440 / 390 — ใช้กับสำเนา DEMO เท่านั้น (เปลี่ยนสถานะงวด)
// ใช้: BASE=http://127.0.0.1:4100 USER_NAME=admin PASS=... OUT=<โฟลเดอร์ภาพ> node apps/web/e2e/period-close-shots.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4100';
const OUT = process.env.OUT || '/tmp/buddy-shots';
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
  const step = async (name, fn) => { try { await fn(); console.log('✓', name); } catch (e) { console.log('✗', name, e.message.split('\n')[0]); errors.push(name + ': ' + e.message.split('\n')[0]); } };
  const year = () => page.locator('section[data-year="2569"]');
  const cell = (n) => year().locator('.period-cell').nth(n - 1);
  const states = () => year().locator('.period-cell').evaluateAll((els) => els.slice(0, 12).map((e) => ({ open: 'O', locked: 'L', closed: 'C' })[e.getAttribute('data-state')]).join(''));

  await step('เข้าสู่ระบบ', async () => {
    await page.goto(BASE + '/');
    await page.fill('input[autocomplete=username]', process.env.USER_NAME || 'admin');
    await page.fill('input[type=password]', process.env.PASS || '');
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !/login/.test(String(u)), { timeout: 30000 });
    await page.waitForTimeout(1500);
  });
  await step('หน้ารอบบัญชี แสดงสถานะ', async () => {
    await page.goto(BASE + '/settings/periods');
    await year().waitFor();
    console.log('  สถานะ 2569 ก่อน:', await states());
    await shot('01-periods-before');
  });
  await step('คลิกเดือนที่ล็อก → หน้าต่างเลือกทำ', async () => {
    await cell(8).click();
    await page.getByRole('dialog').waitFor();
    await shot('02-locked-month-menu');
  });
  await step('ปิดงวดถึง ส.ค. → หน้าตรวจก่อนปิด', async () => {
    await page.getByRole('button', { name: /ปิดงวดถึงงวดนี้/ }).click();
    await page.locator('.checklist li').first().waitFor();
    await shot('03-close-check');
    await page.getByRole('dialog').getByRole('button', { name: '🔒 ปิดงวด', exact: true }).click();
    await page.waitForTimeout(1200);
    const s = await states();
    console.log('  สถานะหลังปิดงวดถึง ส.ค.:', s);
    if (!s.startsWith('CCCCCCCCL')) throw new Error('สถานะไม่ตรง ' + s);
    await shot('04-after-close');
  });
  await step('เดือนที่ปิดงวดแล้ว → ปลดล็อกไม่มีให้กด มีแต่เปิดงวดที่ปิดแล้ว (ใส่เหตุผล)', async () => {
    await cell(7).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    if (await dlg.getByRole('button', { name: /ปลดล็อก/ }).count()) throw new Error('มีปุ่มปลดล็อกในเดือนที่ปิดงวดแล้ว');
    await dlg.getByRole('button', { name: /เปิดงวดที่ปิดแล้ว/ }).click();
    const ok = page.getByRole('dialog').getByRole('button', { name: 'เปิดงวดที่ปิดแล้ว', exact: true });
    if (!(await ok.isDisabled())) throw new Error('ยังไม่ใส่เหตุผลแต่กดได้');
    await page.getByRole('dialog').locator('input').fill('ทดสอบ: พบใบกำกับลงผิดเดือน');
    await shot('05-reopen-reason');
    await ok.click();
    await page.waitForTimeout(1200);
    const s = await states();
    console.log('  สถานะหลังเปิดงวด ก.ค. กลับ:', s);
    if (!s.startsWith('CCCCCCLLL')) throw new Error('สถานะไม่ตรง ' + s);
    await shot('06-after-reopen');
  });
  await step('ปลดล็อก ก.ค. → ก.ค.–ก.ย. เปิด', async () => {
    await cell(7).click();
    await page.getByRole('dialog').getByRole('button', { name: /ปลดล็อก/ }).click();
    await page.waitForTimeout(1200);
    const s = await states();
    console.log('  สถานะหลังปลดล็อก ก.ค.:', s);
    if (!s.startsWith('CCCCCCOOO')) throw new Error('สถานะไม่ตรง ' + s);
  });
  await step('มือถือ 390', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/settings/periods');
    await year().waitFor();
    await year().scrollIntoViewIfNeeded();
    await shot('07-periods-phone');
    await cell(3).click();
    await page.getByRole('dialog').waitFor();
    await shot('08-closed-menu-phone');
  });
  await browser.close();
  console.log(errors.length ? `\n✗ ${errors.length} ข้อผิดพลาด\n${errors.join('\n')}` : '\n✓ ผ่านทุกขั้น');
  process.exit(errors.length ? 1 : 0);
})();
