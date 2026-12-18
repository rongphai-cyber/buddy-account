// ทดสอบหน้าจอหลักแบบ end-to-end ด้วย Playwright
// ใช้: BASE=http://localhost:4100 USER=admin PASS=... OUT=/tmp/shots node apps/web/e2e/smoke.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4100';
const OUT = process.env.OUT || '/tmp/buddy-shots';
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts.googleapis|ERR_|401|400/.test(m.text())) errors.push('console: ' + m.text()); });
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: false });
  const step = async (name, fn) => { try { await fn(); console.log('✓', name); } catch (e) { console.log('✗', name, e.message.split('\n')[0]); errors.push(name + ': ' + e.message.split('\n')[0]); await shot('fail-' + name.replace(/\W+/g, '_')); } };
  // ใบสำคัญใหม่ในสมุดรายวันทั่วไป (เลือกสมุดจากแถบ — ไม่มีสมุดเริ่มต้นให้เองแล้ว)
  const jvNew = async () => { const bs = await (await page.request.get(BASE + '/api/v1/gl/books')).json(); return BASE + '/gl/journals/new?book=' + (bs.find((b) => b.code === '00') ?? bs[0]).id; };

  await step('login', async () => {
    await page.goto(BASE + '/');
    await page.fill('input[autocomplete=username]', process.env.USER_NAME || 'admin');
    await page.fill('input[type=password]', process.env.PASS || 'buddy1234');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.kpis, .landing', { timeout: 15000 });
    // เปิดได้ ≥ 2 โปรแกรม → หลังเข้าระบบไปหน้าเปิดโปรแกรม (HANDOFF 99) → กดการ์ด Buddy Account กลับหน้าแรก
    await page.waitForURL(/\/hub$/, { timeout: 4000 }).catch(() => undefined);   // ใช้ Buddy อย่างเดียว = อยู่หน้าแรก
    if (page.url().endsWith('/hub')) {
      await page.waitForSelector('.landing-card[data-app=buddy]', { timeout: 15000 });
      await shot('00-landing');
      await page.click('.landing-card[data-app=buddy]');
    }
    await page.waitForSelector('.kpis', { timeout: 15000 });
    // เข้าระบบใหม่ได้สาขาเดิมของรอบก่อน (เช่นเจ้าของเลือกสาขาบางนาค้างไว้) → รายการว่าง; ตรวจที่ "ทุกสาขา" เสมอ
    if (await page.evaluate(async () => (await (await fetch('/api/v1/auth/me')).json()).branch)) {
      await page.evaluate(() => fetch('/api/v1/auth/select', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ branch_id: null }) }));
      await page.reload(); await page.waitForSelector('.kpis', { timeout: 15000 });
    }
    await page.waitForFunction(() => !document.querySelector('.kpi b')?.textContent?.includes('…'), null, { timeout: 15000 });
    await shot('01-home');
  });
  await step('accounts', async () => {
    await page.goto(BASE + '/gl/accounts');
    await page.waitForSelector('table.grid tbody tr.row-open', { timeout: 15000 });
    const n = await page.locator('table.grid tbody tr.row-open').count();
    if (n < 200) throw new Error('accounts rows ' + n);
    await shot('02-accounts');
    await page.locator('table.grid tbody tr.row-open').nth(3).click();
    await page.waitForSelector('.modal');
    await shot('03-account-form');
    await page.keyboard.press('Escape');
  });
  await step('ready-made chart by business type (HANDOFF 347, view only): one Excel button, packs ticked, replace refused with reason', async () => {
    await page.goto(BASE + '/gl/accounts');
    await page.getByRole('button', { name: 'ผังบัญชีสำเร็จรูป' }).click();
    await page.waitForSelector('.modal table.grid tbody tr', { timeout: 15000 });
    if ((await page.getByRole('button', { name: /ส่งออก Excel/ }).count()) > 1) throw new Error('ปุ่มส่งออก Excel ซ้ำ');
    await page.locator('.modal .pack-picker label.pack').nth(1).click();
    await page.waitForSelector('.modal .pack-picker label.pack.on >> nth=1', { timeout: 5000 });
    if (!(await page.locator('.modal button', { hasText: 'เปลี่ยนผังทั้งชุด' }).isDisabled())) throw new Error('บริษัทที่มีรายการแล้วต้องเปลี่ยนผังทั้งชุดไม่ได้');
    await shot('02b-chart-template');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
  });
  await step('journals list', async () => {
    await page.goto(BASE + '/gl/journals?from=2026-09-01&to=2026-09-30');
    await page.waitForSelector('table.grid tbody tr.row-open', { timeout: 15000 });
    await shot('04-journals');
    await page.locator('table.grid tbody tr.row-open').first().click();
    await page.waitForSelector('.doc-title h1');
    await page.waitForSelector('.lines tbody tr');
    await shot('05-journal-view');
  });
  await step('new voucher from "all books": choose the book first, form locked until then (owner 03/12/2569)', async () => {
    const bs = await (await page.request.get(BASE + '/api/v1/gl/books')).json();
    if (bs.length < 2) return;
    const want = bs[1];
    await page.goto(BASE + '/gl/journals');
    await page.waitForSelector('table.grid');
    await page.keyboard.press('Insert');
    await page.waitForSelector('.modal .book-chooser button.book-pick', { timeout: 10000 });
    const locked = await page.evaluate(() => { const f = document.querySelector('.jv-head')?.closest('fieldset'); const l = document.querySelector('.lines')?.closest('fieldset'); return !!f?.disabled && !!l?.disabled; });
    if (!locked) throw new Error('form not locked while no book is chosen');
    await page.keyboard.press('F9'); await page.waitForTimeout(200);
    if (await page.locator('.errbox').count()) throw new Error('F9 reached the form behind the chooser');
    await shot('07a-book-chooser');
    for (const ch of want.prefix) await page.keyboard.press(ch);
    const focused = await page.evaluate(() => document.activeElement?.querySelector('b')?.textContent);
    if (focused !== want.prefix) throw new Error(`typing ${want.prefix} focused ${focused}`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.modal .book-chooser', { state: 'detached', timeout: 5000 });
    await page.waitForFunction((p) => document.querySelector('.doc-title h1')?.textContent?.startsWith(p), want.prefix, { timeout: 10000 });
    await page.waitForFunction(() => document.activeElement?.closest('.date-in') && !document.activeElement.disabled, null, { timeout: 5000 });
    if (await page.locator('.notebox').count()) throw new Error('choose-a-book hint still shown');
    await shot('07b-book-chosen');
    // Esc on the chooser = back to the list (nothing keyed)
    await page.goto(BASE + '/gl/journals/new');
    await page.waitForSelector('.modal .book-chooser button.book-pick', { timeout: 10000 });
    await page.keyboard.press('Escape');
    await page.waitForURL(/\/gl\/journals(\?.*)?$/, { timeout: 5000 });
  });
  let newNo = '';
  await step('new journal (keyboard)', async () => {
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    const date = page.locator('.head-grid .date-in input');
    await date.fill('15/10/2569'); await date.press('Enter');
    await page.locator('.head-grid input').nth(2).fill('ทดสอบ');
    await page.locator('.head-grid input').nth(3).fill('ปรับปรุงค่าใช้จ่ายค้างจ่าย (ทดสอบ)');
    const acc = page.locator('.lines tbody tr').nth(0).locator('.lk-in input');
    await acc.fill('5470-08'); await acc.press('Enter');
    const row0 = page.locator('.lines tbody tr').nth(0);
    await row0.locator('select').selectOption({ index: 1 });
    await row0.locator('input.num').nth(0).fill('1,250.50');
    const acc2 = page.locator('.lines tbody tr').nth(1).locator('.lk-in input');
    await acc2.click(); await acc2.fill('2131-06'); await acc2.press('F4');
    await page.waitForSelector('.modal .lk-table tr.row-open');
    await shot('06-lookup');
    await page.locator('.modal .lk-table tr.row-open').first().click();
    const row1 = page.locator('.lines tbody tr').nth(1);
    await row1.locator('input.num').nth(1).fill('1250.50');
    await row1.locator('input.num').nth(1).press('Tab');
    await page.waitForTimeout(200);
    const bal = await page.locator('.totals').textContent();
    if (!bal.includes('ดุล ✓')) throw new Error('not balanced: ' + bal);
    await shot('07-journal-new');
    await page.keyboard.press('F9');
    await page.waitForURL(/\/gl\/journals\/[0-9a-f-]{36}$/, { timeout: 10000 });
    await page.waitForFunction(() => /^JV/.test(document.querySelector('.doc-title h1')?.textContent ?? ''), null, { timeout: 10000 });
    newNo = (await page.locator('.doc-title h1').textContent()).trim();
    if (!/^JV691015\d{3}$/.test(newNo)) throw new Error('voucher no ' + newNo);
    await shot('08-journal-saved');
  });
  await step('cancel journal (Alt+C)', async () => {
    await page.keyboard.press('Alt+C');
    await page.waitForSelector('.modal');
    await page.locator('.modal input').fill('ทดสอบระบบ');
    // ใช้แป้นพิมพ์อย่างเดียว: Enter ที่ช่องเหตุผล → ไปปุ่มยืนยัน (สีแดง) · Enter อีกครั้ง = ยกเลิก (แก้ 06/11/2569)
    await page.locator('.modal input').press('Enter');
    const onDanger = await page.evaluate(() => document.activeElement?.matches('.modal-foot button.danger') ?? false);
    if (!onDanger) throw new Error('Enter in the reason box did not move to the confirm button');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pill.st-c', { timeout: 8000 });
    await shot('08b-journal-cancelled');
  });
  await step('validation error shown', async () => {
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    await page.waitForLoadState('networkidle');   // รอผังบัญชีโหลดก่อนพิมพ์เลขที่บัญชี (ไม่งั้นหน้าต่างค้นหาเปิด)
    const acc = page.locator('.lines tbody tr').nth(0).locator('.lk-in input');
    await acc.fill('5470-08'); await acc.press('Enter');
    await page.locator('.lines tbody tr').nth(0).locator('input.num').nth(0).fill('100');
    await page.locator('.lines tbody tr').nth(0).locator('input.num').nth(0).press('Tab');
    await page.keyboard.press('F9');
    await page.waitForSelector('.errbox', { timeout: 5000 });
    await shot('09-journal-error');
  });
  await step('WHT dialog: choosing a vendor fills name, tax id/branch, address, form, income type, rate, condition (owner 03/12/2569, not saved)', async () => {
    const sups = (await (await page.request.get(BASE + '/api/v1/suppliers?limit=100')).json()).rows;
    let v = null;
    for (const s of sups) { const x = await (await page.request.get(BASE + '/api/v1/suppliers/' + s.id)).json(); if (x.wht_income_desc && x.address_1) { v = x; break; } }
    if (!v) return;   // no vendor with WHT defaults in this database
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    await page.locator('.tabs button, [role=tab]', { hasText: 'ภาษีหัก ณ ที่จ่าย' }).first().click();
    await page.locator('button', { hasText: '+ ป้อนภาษีหัก ณ ที่จ่าย' }).click();
    await page.waitForSelector('.modal .form-grid');
    await page.locator('.modal input[aria-label="จ่าย"]').fill('2000');
    try {
    const box = page.locator('.modal .field', { hasText: 'เลือกผู้จำหน่ายจากทะเบียน' }).locator('input').first();
    await box.click(); await box.fill(v.code); await page.waitForTimeout(700); await box.press('Enter');
    await page.waitForFunction((n) => [...document.querySelectorAll('.modal .field')].find((x) => x.querySelector('.lbl')?.textContent?.includes('ชื่อผู้ถูกหักภาษี'))?.querySelector('input')?.value.includes(n), v.name, { timeout: 5000 });
    const got = await page.evaluate(() => { const m = document.querySelector('.modal'); const f = (t, i = 0) => [...m.querySelectorAll('.field')].find((x) => x.querySelector('.lbl')?.textContent?.includes(t))?.querySelectorAll('input, select')[i]?.value;
      return { income: f('ประเภทเงินได้'), address: f('ที่อยู่'), tax: f('เลขประจำตัวผู้เสียภาษี'), branch: f('เลขประจำตัวผู้เสียภาษี', 1), paid: m.querySelector('input[aria-label="จ่าย"]').value, rate: m.querySelector('input[aria-label="อัตรา"]').value, cond: f('เงื่อนไข') }; });
    if (got.income !== v.wht_income_desc) throw new Error(`income ${got.income} ≠ ${v.wht_income_desc}`);
    if (!got.address || !got.address.includes(v.address_1)) throw new Error('address not filled: ' + got.address);
    if (got.tax !== (v.tax_id ?? '') || got.branch !== (v.tax_branch_no ?? '')) throw new Error(`tax id ${got.tax}/${got.branch}`);
    if (v.wht_rate && Number(v.wht_rate) && Number(got.rate) !== Number(v.wht_rate)) throw new Error(`rate ${got.rate} ≠ ${v.wht_rate}`);
    if (v.wht_condition && got.cond !== v.wht_condition) throw new Error(`condition ${got.cond} ≠ ${v.wht_condition}`);
    if (got.paid !== '2000') throw new Error('amount paid was overwritten: ' + got.paid);
    await shot('08a-wht-vendor-filled');
    } finally { await page.locator('.modal .modal-foot button', { hasText: 'ยกเลิก' }).click().catch(() => undefined); }
  });
  await step('WHT dialog: amount derived from the voucher WHT line — a new rate keeps the tax, keyed amount is never rescaled (owner option ก, not saved)', async () => {
    const roles = await (await page.request.get(BASE + '/api/v1/gl/default-accounts')).json();
    const whtAcc = roles.find((r) => r.role === 'WHT_PAYABLE')?.account_id;
    const accts = await (await page.request.get(BASE + '/api/v1/gl/accounts')).json();
    const accNo = (Array.isArray(accts) ? accts : accts.rows ?? []).find((a) => a.id === whtAcc)?.account_no;
    const sups = (await (await page.request.get(BASE + '/api/v1/suppliers?limit=100')).json()).rows;
    let v = null;
    for (const s of sups) { const x = await (await page.request.get(BASE + '/api/v1/suppliers/' + s.id)).json(); if (x.wht_rate && Number(x.wht_rate) !== 3 && Number(x.wht_rate) > 0) { v = x; break; } }
    if (!accNo || !v) return;   // no WHT payable account or no vendor with a non-3% rate in this database
    const rate = Number(v.wht_rate);
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    const acc = page.locator('.lines tbody tr').nth(0).locator('.lk-in input');
    await acc.click(); await acc.fill(accNo); await acc.press('Enter'); await page.waitForTimeout(300);
    const cr = page.locator('.lines tbody tr').nth(0).locator('input.num').nth(1);
    await cr.fill('1579'); await cr.press('Tab'); await page.waitForTimeout(300);
    await page.locator('.tabs button, [role=tab]', { hasText: 'ภาษีหัก ณ ที่จ่าย' }).first().click();
    await page.locator('button', { hasText: '+ ป้อนภาษีหัก ณ ที่จ่าย' }).click();
    await page.waitForSelector('.modal .form-grid');
    const amounts = () => page.evaluate(() => { const m = document.querySelector('.modal'); const v = (l) => m.querySelector(`input[aria-label="${l}"]`)?.value; return { paid: v('จ่าย'), rate: v('อัตรา'), tax: v('ภาษี') }; });
    try {
      const a0 = await amounts();
      if (a0.tax !== '1579.00' || a0.paid !== '52633.33') throw new Error('opening amounts ' + JSON.stringify(a0));
      const box = page.locator('.modal .field', { hasText: 'เลือกผู้จำหน่ายจากทะเบียน' }).locator('input').first();
      await box.click(); await box.fill(v.code); await page.waitForTimeout(700); await box.press('Enter');
      await page.waitForFunction((r) => Number(document.querySelector('.modal input[aria-label="อัตรา"]')?.value) === r, rate, { timeout: 5000 });
      const a1 = await amounts();
      const want = (1579 * 100 / rate).toFixed(2);
      if (a1.tax !== '1579.00' || a1.paid !== want) throw new Error(`after vendor ${v.code} (${rate}%): ${JSON.stringify(a1)}, want paid ${want} tax 1579.00`);
      await shot('08b-wht-derived-amount');
      // the user keys the amount: from now on a rate change recomputes the tax, the amount stays
      await page.locator('.modal input[aria-label="จ่าย"]').fill('2000');
      await page.locator('.modal input[aria-label="อัตรา"]').fill('3');
      const a2 = await amounts();
      if (a2.paid !== '2000' || a2.tax !== '60.00') throw new Error('keyed amount was rescaled: ' + JSON.stringify(a2));
    } finally { await page.locator('.modal .modal-foot button', { hasText: 'ยกเลิก' }).click().catch(() => undefined); }
  });
  await step('trial balance', async () => {
    await page.goto(BASE + '/reports/trial-balance?from=2026-01-01&to=2026-12-31');
    await page.waitForSelector('table.report tfoot', { timeout: 20000 });
    const foot = await page.locator('table.report tfoot').textContent();
    if (!(await page.locator('.pill.st-m', { hasText: 'ดุล' }).count())) throw new Error('TB not balanced: ' + foot);
    await shot('10-tb');
    await page.locator('table.report tbody tr.row-open').nth(5).click();
    await page.waitForSelector('table.report tbody tr.opening', { timeout: 15000 });   // แถวยอดยกมาของบัญชีแยกประเภท (เปิดจากงบทดลอง = แสดงทันที)
    await shot('11-ledger');
  });
  await step('statements chart BS', async () => {
    await page.goto(BASE + '/fs/statements?kind=BS');
    await page.waitForSelector('.paper.statement tr.total', { timeout: 20000 });
    await shot('12-bs');
  });
  await step('executive dashboard (RP.DASH): drill a month', async () => {
    await page.goto(BASE + '/reports/dashboard?p=year');
    await page.waitForFunction(() => { const b = document.querySelector('.dash-kpis .kpi b'); return b && !b.textContent.includes('…'); }, null, { timeout: 20000 });
    await page.locator('.dash-panel.wide').first().locator('g.hit').nth(7).click();
    await page.waitForSelector('.dash-scope .chip', { timeout: 10000 });
    await shot('12b-dashboard');
    await page.locator('.dash-scope .chip').click();
    await page.waitForSelector('.dash-scope .chip', { state: 'detached', timeout: 5000 });
  });
  await step('statements express layout', async () => {
    await page.goto(BASE + '/fs/layouts');
    await page.waitForSelector('table.grid tbody tr.row-open');
    await shot('13-layouts');
    await page.locator('table.grid tbody tr.row-open').first().locator('button', { hasText: 'พิมพ์งบ' }).click();
    await page.waitForSelector('.paper.statement tr.total', { timeout: 20000 });
    await shot('14-incs');
    await page.goto(BASE + '/fs/layouts');
    await page.waitForSelector('table.grid tbody tr.row-open');
    await page.locator('table.grid tbody tr.row-open').first().click();
    await page.waitForSelector('.fs-lines tbody tr');
    await shot('15-layout-editor');
    await page.keyboard.press('Escape');
  });
  await step('journal templates (S-GL-01/05)', async () => {
    await page.goto(BASE + '/gl/templates');
    await page.waitForSelector('table.grid tbody tr.row-open', { timeout: 15000 });
    await shot('15b-templates');
    // ใบสำคัญใหม่: 🔍 ที่ช่องเลขที่ → เลือกต้นแบบแรก → บรรทัดต้องเติมจากต้นแบบ (ไม่บันทึก)
    // ต้นแบบตัวอย่างของ TESTRice อ้างบัญชีที่ไม่มีในผัง จึงตรวจคำอธิบายรายการแทนเลขที่บัญชี
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    await page.locator('button[title^="เลือกต้นแบบวิธีการบันทึก"]').click();
    await page.waitForSelector('.modal tbody tr.row-open');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => [...document.querySelectorAll('.lines tbody tr')].filter((tr) => tr.querySelector('td:nth-child(5) input')?.value).length >= 2, null, { timeout: 15000 });
    await shot('15c-journal-from-template');
  });
  await step('copy from another voucher (Ctrl+F6, S-GL-06)', async () => {
    await page.goto(await jvNew());
    await page.waitForSelector('.lines tbody tr');
    await page.keyboard.press('Control+F6');
    await page.waitForSelector('.modal tbody tr.row-open', { timeout: 15000 });
    const no = (await page.locator('.modal tbody tr.sel td').first().textContent()).trim();
    await shot('15d-copy-picker');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => [...document.querySelectorAll('.lines tbody .lk-in input')].filter((i) => i.value).length >= 2, null, { timeout: 15000 });
    const toastText = await page.locator('.toast').last().textContent();
    if (!toastText.includes(no)) throw new Error('toast ' + toastText);
    await shot('15e-journal-copied');
  });
  await step('prior-year balances (S-GL-16)', async () => {
    // DEMO: ปี 2568 มีใบสำคัญ → แสดงยอดรายงวดจากใบสำคัญ ดูอย่างเดียว (ไม่บันทึก)
    await page.goto(BASE + '/gl/prior-year');
    await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
    await shot('15f-prior-year');
    // นำเข้า Excel (HANDOFF 247): ปีที่ไม่มีใบสำคัญมีปุ่มแบบฟอร์ม + นำเข้า · ปีที่มีใบสำคัญไม่มี
    const vc = await page.evaluate(async () => (await (await fetch('/api/v1/gl/prior-year')).json()).voucher_count);
    const btns = await page.locator('button', { hasText: /ดาวน์โหลดแบบฟอร์ม|นำเข้า Excel/ }).count();
    if ((vc > 0) !== (btns === 0)) throw new Error(`prior-year import buttons ${btns} with ${vc} vouchers`);
    await page.keyboard.press('Insert');
    await page.waitForSelector('.modal');
    await page.waitForTimeout(500);
    await page.keyboard.type('1111-00'); await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    if (await page.locator('.modal .lk-table').count()) await page.keyboard.press('Enter');
    await page.waitForSelector('.modal tbody tr:nth-child(13)', { timeout: 15000 });
    await shot('15g-prior-year-entry');
    await page.keyboard.press('Escape');
  });
  await step('budget (S-GL-17)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: เปิดหน้าต่างป้อนงบประมาณของเงินสด ต้องเห็น 12 งวดพร้อมยอดจริง
    await page.goto(BASE + '/gl/budget');
    await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
    await page.keyboard.press('Insert');
    await page.waitForSelector('.modal');
    await page.waitForTimeout(500);
    await page.keyboard.type('1111-00'); await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    if (await page.locator('.modal .lk-table').count()) await page.keyboard.press('Enter');
    await page.waitForSelector('.modal tbody tr:nth-child(12)', { timeout: 15000 });
    await shot('15h-budget-entry');
    await page.keyboard.press('Escape');
  });
  await step('account detail report (R-GL-01)', async () => {
    await page.goto(BASE + '/reports/account-detail');
    const acc = page.locator('.filters .lk-in input');
    await acc.waitFor();
    await page.waitForTimeout(800);
    await acc.fill('1000-00'); await acc.press('Enter');
    await page.waitForTimeout(800);
    if (await page.locator('.modal .lk-table').count()) await page.keyboard.press('Enter');
    await page.waitForSelector('table.grid tbody tr.row-open', { timeout: 15000 });
    const n = await page.locator('table.grid tbody tr.row-open').count();
    if (n < 20) throw new Error('detail rows ' + n);
    await shot('15i-account-detail');
    await page.locator('table.grid tbody tr.row-open').nth(3).click();
    await page.waitForURL(/\/reports\/ledger\?account_id=/, { timeout: 15000 });
  });
  await step('menu permissions (S-SEC-01/02/03)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: เลือกกลุ่ม/ผู้ใช้แรก ต้องเห็นตารางสิทธิ์ทุกเมนู และมุมมองตามเมนู
    await page.goto(BASE + '/settings/permissions');
    const sel = page.locator('.filters select').first();
    await sel.waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const first = (await sel.locator('option').count()) > 1 ? await sel.locator('option').nth(1).getAttribute('value') : null;
    if (first) {
      await sel.selectOption(first);
      await page.waitForSelector('table.grid tbody tr:nth-child(40)', { timeout: 15000 });
    } else await page.waitForSelector('.notebox', { timeout: 15000 });   // ยังไม่มีกลุ่ม/ผู้ใช้อื่นนอกจากผู้ดูแล
    await shot('15j-permissions');
    // HANDOFF 200 ส่วนที่ 2: แท็บ "ใครใช้เมนูนี้ได้" — ทุกกลุ่ม/ผู้ใช้ของกิจการ
    await page.getByRole('tab', { name: 'ใครใช้เมนูนี้ได้ (ดูอย่างเดียว)' }).click();
    await page.waitForSelector('.perm-bymenu tbody tr.row-open', { timeout: 15000 });
  });
  await step('system defaults (S-SET-02…11)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: เปิดทุกหมวด ต้องเห็นรายการค่าเริ่มต้นตามคู่มือบทที่ 5
    await page.goto(BASE + '/settings/defaults');
    await page.waitForSelector('.set-row', { timeout: 15000 });
    for (const t of ['ระบบสินค้าคงเหลือ', 'ระบบขายและลูกหนี้', 'ระบบซื้อและเจ้าหนี้', 'ระบบการเงินและเงินฝากธนาคาร', 'ระบบบัญชี', 'ระบบทรัพย์สินถาวร']) {
      await page.locator('.settings-nav button', { hasText: t }).click();
      await page.waitForFunction((x) => document.querySelector('h1')?.textContent?.includes(x), t, { timeout: 15000 });
    }
    await page.locator('.settings-nav button', { hasText: 'ระบบสินค้าคงเหลือ' }).click();
    await page.waitForSelector('.set-row', { timeout: 15000 });
    await shot('15k-defaults');
  });
  await step('Buddy assistant: F1 opens the help panel for this page, ⓘ opens on click, Esc closes the panel and stays on the page (owner 15/12/2569)', async () => {
    await page.goto(BASE + '/settings/defaults?s=FA');
    await page.waitForSelector('.set-row', { timeout: 15000 });
    await page.locator('h1').click();
    await page.keyboard.press('F1');
    await page.waitForSelector('.help-panel[data-topic="settings.defaults.FA"]', { timeout: 5000 });
    if (!(await page.locator('.help-panel').innerText()).includes('ทำอย่างไร')) throw new Error('panel has no steps');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.help-panel', { state: 'detached', timeout: 5000 });
    if (!page.url().includes('/settings/defaults')) throw new Error('Esc left the page: ' + page.url());
    // คำอธิบายยาวซ่อนหลัง ⓘ — คลิกแล้วเห็นข้อความเต็ม
    const tip = page.locator('.set-row .info-tip-btn').first();
    await tip.click();
    await page.waitForSelector('.set-row .info-tip-pop', { timeout: 5000 });
  });
  await step('Buddy assistant step 2: every screen has its own help (3 random screens) · ask box answers or falls back politely (owner 15/12/2569)', async () => {
    // ขั้น 2: ทุกเมนูมีคำแนะนำของตัวเอง — สุ่ม 3 หน้าจากคนละระบบ แผงต้องไม่ใช่แผงทั่วไป
    const pool = [['/sa/quotations', '/sa/orders', '/fi/ar/bills', '/ar/customers'], ['/pu/orders', '/fi/ap/bills', '/ap/suppliers'], ['/fi/bank/deposits', '/fi/cheques/received', '/fi/petty-cash'],
      ['/tax/vat/P', '/tax/wht', '/tax/filings'], ['/ic/items', '/ic/issues', '/ic/counts'], ['/reports/trial-balance', '/reports/ledger', '/gl/budget', '/gl/opening'], ['/settings/periods', '/settings/users', '/settings/doc-types']];
    const picks = pool.sort(() => Math.random() - 0.5).slice(0, 3).map((g) => g[Math.floor(Math.random() * g.length)]);
    for (const url of picks) {
      await page.goto(BASE + url);
      await page.waitForSelector('.page h1', { timeout: 15000 });
      await page.locator('.help-btn').click();
      await page.waitForSelector('.help-panel', { timeout: 5000 });
      const topic = await page.locator('.help-panel').getAttribute('data-topic');
      if (!topic) throw new Error('generic help panel on ' + url);
      if (!(await page.locator('.help-panel').innerText()).includes('หน้านี้ใช้ทำอะไร')) throw new Error('help panel empty on ' + url);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.help-panel', { state: 'detached', timeout: 5000 });
    }
    console.log('  help on', picks.join(' '));
    // ถามวิธีใช้งาน (HANDOFF 338: WTS จ่ายค่า AI ด้วยกุญแจผู้ให้บริการ) — ตอบแทนด้วยคำตอบปลอมเสมอ ไม่เรียก AI จริง
    await page.route('**/api/v1/help/ask', (r) => r.fulfill({ json: { ok: false, code: 'AI_OFF', message: 'AI ตอบวิธีใช้งานยังไม่พร้อม (ทดสอบ)', links: [{ route: '/gl/journals', label: 'ใบสำคัญ' }] } }));
    await page.goto(BASE + '/gl/journals');
    await page.waitForSelector('.page h1', { timeout: 15000 });
    await page.keyboard.press('F1');
    await page.waitForSelector('.help-ask input', { timeout: 5000 });
    await page.locator('.help-ask input').fill('ยกเลิกใบสำคัญยังไง');
    await page.locator('.help-ask input').press('Enter');
    await page.waitForSelector('.help-qa .qa.off .qa-links a', { timeout: 15000 });
    const ans = await page.locator('.help-qa .qa.off').first().innerText();
    if (!/AI/.test(ans)) throw new Error('ask fallback text missing: ' + ans);
    await shot('15m-help-ask-fallback');
    await page.locator('.help-qa .qa-links a').first().click();
    await page.waitForURL(/\/gl\/journals/, { timeout: 10000 });
    await page.unroute('**/api/v1/help/ask');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.help-panel', { state: 'detached', timeout: 5000 });
  });
  await step('customers / suppliers / salespersons (S-AR-01 / S-AP-01 / S-SO-01)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: รายการ → เปิดรายแรก → ทุกแท็บ → Esc
    for (const [url, tabs] of [['/ar/customers', ['ผู้ติดต่อ', 'บิลที่ค้างชำระ', 'เช็คที่ยังไม่ผ่านบัญชี', 'ยอดรายงวด', 'สถานที่ส่งสินค้า', 'การขายและเครดิต', 'ภาษีและบัญชี', 'ที่อยู่/ติดต่อ']], ['/ap/suppliers', ['ผู้ติดต่อ', 'บัญชีธนาคาร', 'บิลที่ค้างชำระ', 'เช็คจ่ายที่ยังไม่ผ่านบัญชี', 'ยอดรายงวด', 'การซื้อและเครดิต', 'ภาษีและบัญชี', 'ที่อยู่/ติดต่อ']], ['/ar/salespersons', ['กำหนดเป้าการขาย', 'รายละเอียดทั่วไป']]]) {
      await page.goto(BASE + url);
      const row = page.locator('table.grid tbody tr.row-open').first();
      if (!(await row.count()) && !(await row.waitFor({ timeout: 8000 }).then(() => true).catch(() => false))) { await page.waitForSelector('td.empty', { timeout: 15000 }); continue; }
      await row.click();
      await page.waitForSelector('.modal .party-head input', { timeout: 15000 });
      for (const t of tabs) await page.getByRole('tab', { name: t }).click();
      await shot('15l-' + url.split('/').pop());
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    }
    await page.goto(BASE + '/ar/customers');
    await page.locator('input[type=search]').fill('zzz-ไม่มี');
    await page.waitForSelector('td.empty', { timeout: 15000 });
  });
  await step('item master (S-IC-01/03/05/06/07, S-SO-02, S-AP-02, S-SET-04)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: ทุกชนิดรหัส เปิดรายการแรก ทุกแท็บ แล้ว Esc
    for (const url of ['/ic/items', '/ic/kits', '/ic/services', '/ar/other-incomes', '/ap/other-expenses', '/settings/item-account-groups']) {
      await page.goto(BASE + url);
      const row = page.locator('table.grid tbody tr.row-open').first();
      if (!(await row.waitFor({ timeout: 10000 }).then(() => true).catch(() => false))) { await page.waitForSelector('td.empty', { timeout: 10000 }); continue; }
      await row.click();
      await page.waitForSelector('.modal .form-grid input', { timeout: 15000 });
      for (const t of await page.locator('.modal [role=tab]').all()) await t.click();
      await shot('15n-' + url.split('/').pop());
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    }
    await page.goto(BASE + '/ic/items');
    await page.locator('input[type=search]').fill('zzz-ไม่มี');
    await page.waitForSelector('td.empty', { timeout: 15000 });
    for (const url of ['/ic/prices', '/ic/reorder']) {
      await page.goto(BASE + url);
      const pick = page.locator('.toolbar .pick input');
      await pick.fill('A');
      await page.locator('.pick-list li[role=option]').first().click({ timeout: 15000 });
      await page.waitForSelector(url === '/ic/prices' ? 'fieldset.box' : 'table.grid', { timeout: 15000 });
      await shot('15o-' + url.split('/').pop());
    }
  });
  await step('bank accounts + receipt/payment methods (S-CQ-01, S-SET-06/08, view only)', async () => {
    await page.goto(BASE + '/fi/bank-accounts');
    await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
    await page.waitForSelector('.modal .form-grid input', { timeout: 15000 });
    await shot('15p-bank-account');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    await page.goto(BASE + '/settings/payment-methods');
    await page.waitForSelector('.lines tbody tr input', { timeout: 15000 });
    await page.getByRole('tab', { name: /วิธีการจ่ายชำระหนี้/ }).click();
    await page.waitForFunction(() => document.querySelector('h1')?.textContent?.includes('จ่ายชำระ'), null, { timeout: 15000 });
    await page.waitForSelector('.lines tbody tr input', { timeout: 15000 });
    await shot('15p-payment-methods');
  });
  await step('document numbers + GL link (S-DN-01/02, S-GL-01/02, view only)', async () => {
    await page.goto(BASE + '/settings/doc-types');
    await page.locator('table.grid tbody tr.row-open').filter({ hasText: 'PO' }).first().click({ timeout: 15000 });
    await page.waitForSelector('.modal fieldset.box input', { timeout: 15000 });
    await shot('15q-doc-type');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    await page.goto(BASE + '/settings/gl-link');
    await page.waitForSelector('fieldset.box select', { timeout: 15000 });
    await page.getByRole('tab', { name: /บัญชีเพื่อลงรายวัน/ }).click();
    await page.waitForSelector('fieldset.box .lk-in input, fieldset.box input', { timeout: 15000 });
    await shot('15q-gl-link');
  });
  await step('data tables (S-TBL-00/01, view only)', async () => {
    await page.goto(BASE + '/settings/data-tables');
    await page.waitForSelector('.lines tbody tr input', { timeout: 15000 });
    await page.locator('.tbl-nav button', { hasText: 'หมวดสินค้า' }).click();
    await page.waitForFunction(() => document.querySelector('.tbl-title')?.textContent?.includes('หมวดสินค้า'), null, { timeout: 15000 });
    await page.waitForSelector('.lines tbody tr input', { timeout: 15000 });
    await shot('15r-data-tables');
  });
  await step('sales/purchase documents (S-IV-01, S-PU-03, view only)', async () => {
    for (const url of ['/sa/invoices', '/pu/invoices']) {
      await page.goto(BASE + url);
      await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
      const from = page.locator('.toolbar .date-in input').first();
      await from.fill('01/01/2569'); await from.press('Enter');
      await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
      await page.waitForSelector('.trade-head', { timeout: 15000 });
      await page.getByRole('tab', { name: 'ใบสำคัญที่ลงบัญชี' }).click();
      await page.waitForSelector('div.box table, .muted', { timeout: 15000 });
      await shot('15s-' + url.split('/')[1] + '-doc');
    }
  });
  await step('receipts/payments + WHT register (S-RE-01, S-PU-07, S-TX-10, view only)', async () => {
    for (const url of ['/fi/ar/receipts', '/fi/ap/payments']) {
      await page.goto(BASE + url);
      await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
      const from = page.locator('.toolbar .date-in input').first();
      await from.fill('01/01/2550'); await from.press('Enter');
      await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
      await page.waitForSelector('.trade-head', { timeout: 15000 });
      await page.waitForSelector('.lines tbody tr.picked, .lines .empty', { timeout: 15000 });   // บิลที่ใบนี้ตัดแสดงเป็นแถวที่เลือก
      await page.getByRole('tab', { name: 'ใบสำคัญที่ลงบัญชี' }).click();
      await page.waitForSelector('div.box table, .muted', { timeout: 15000 });
      await shot('15t-' + url.split('/')[3] + '-doc');
    }
    await page.goto(BASE + '/tax/wht');
    await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
    await shot('15u-wht-register');
  });
  await step('tax filing tracker + filed vs GL comparison (เจ้าของ 10/12/2569, view only)', async () => {
    await page.goto(BASE + '/tax/filings');
    await page.waitForSelector('table.tax-track tbody td.tax-cell', { timeout: 20000 });
    await shot('15u2-tax-filings');
    await page.goto(BASE + '/tax/reconcile');
    await page.waitForSelector('table.grid tbody tr, p.muted', { timeout: 60000 });
    await page.waitForFunction(() => !document.body.innerText.includes('กำลังคำนวณ…'), null, { timeout: 60000 });
    await shot('15u3-tax-reconcile');
  });
  await step('deposits + other income/expense (S-AI-01, S-PU-02, S-OI-01, S-PU-08, view only)', async () => {
    for (const url of ['/pu/deposits', '/pu/other-expense', '/sa/deposits']) {
      await page.goto(BASE + url);
      await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
      const from = page.locator('.toolbar .date-in input').first();
      await from.fill('01/01/2550'); await from.press('Enter');
      await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
      await page.waitForSelector('.trade-head', { timeout: 15000 });
      await page.getByRole('tab', { name: 'ใบสำคัญที่ลงบัญชี' }).click();
      await page.waitForSelector('div.box table, .muted', { timeout: 15000 });
      await shot('15v-' + url.split('/')[2] + '-doc');
    }
    await page.goto(BASE + '/sa/other-income/new');
    await page.waitForSelector('.trade-head', { timeout: 15000 });
  });
  await step('quotations / sales & purchase orders (S-QT-01, S-SO-01, S-PU-01, view only)', async () => {
    for (const url of ['/sa/orders', '/pu/orders']) {
      await page.goto(BASE + url);
      await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
      const from = page.locator('.toolbar .date-in input').first();
      await from.fill('01/01/2550'); await from.press('Enter');
      await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
      await page.waitForSelector('.trade-head', { timeout: 15000 });
      await page.waitForSelector('.lines tbody tr', { timeout: 15000 });
      await shot('15w-' + url.split('/')[1] + '-order');
    }
    await page.goto(BASE + '/sa/quotations/new');
    await page.waitForSelector('.trade-head', { timeout: 15000 });
  });
  await step('billing notes + appointments (S-BI-01, S-BI-02, S-PU-06, view only)', async () => {
    for (const url of ['/fi/ar/bills', '/fi/ap/bills']) {
      await page.goto(BASE + url);
      await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
      const from = page.locator('.toolbar .date-in input').first();
      await from.fill('01/01/2550'); await from.press('Enter');
      await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
      await page.waitForSelector('.trade-head', { timeout: 15000 });
      await shot('15x-' + url.split('/')[2] + '-bill');
    }
    await page.goto(BASE + '/fi/ar/bill-appointments');
    await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
  });
  await step('petty cash DP/VR (S-GL-11, S-GL-13, view only)', async () => {
    await page.goto(BASE + '/fi/petty-cash/vr');
    await page.waitForSelector('.toolbar input[type=search]', { timeout: 15000 });
    const from = page.locator('.toolbar .date-in input').first();
    await from.fill('01/01/2550'); await from.press('Enter');
    await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
    await page.waitForSelector('.trade-head', { timeout: 15000 });
    await page.getByRole('tab', { name: 'ใบสำคัญที่ลงบัญชี' }).click();
    await page.waitForSelector('div.box table, .muted', { timeout: 15000 });
    await shot('15y-petty-vr');
    await page.goto(BASE + '/fi/petty-cash/dp/new');
    await page.waitForSelector('.trade-head', { timeout: 15000 });
  });
  await step('VAT registers (S-TX-02, S-TX-06, view only)', async () => {
    for (const k of ['P', 'S']) {
      await page.goto(BASE + '/tax/vat/' + k);
      await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
      if (await page.locator('table.grid tbody tr.row-open').count()) {
        await page.locator('table.grid tbody tr.row-open').first().click();
        await page.waitForSelector('.modal', { timeout: 10000 });
        await page.keyboard.press('Escape');
      }
      await shot('15z-vat-' + k);
    }
  });
  await step('month-end VAT closing fill (S-ME-01, not saved)', async () => {
    await page.goto(await jvNew());
    // ปุ่มอยู่บนแถบเครื่องมือ เฉพาะสมุดรายวันทั่วไป + บริษัทจด VAT (เจ้าของ 10/12/2569 · เดิมปุ่ม % ข้างเลขที่)
    await page.locator('.toolbar button:has-text("ปรับปรุง VAT ประจำเดือน")').click({ timeout: 15000 });
    await page.waitForSelector('.modal', { timeout: 10000 });
    await page.getByRole('button', { name: 'เติมรายการ' }).click();
    // เดือนที่ปิดภาษีแล้วไม่มียอดคงเหลือ → ระบบแจ้งเตือนแทนการเติมรายการ
    await page.waitForFunction(() => document.querySelectorAll('.modal').length === 0 || /ไม่มียอดภาษีขาย/.test(document.body.textContent ?? ''), null, { timeout: 10000 });
    await shot('15zz-vat-closing');
  });
  await step('opening AR/AP lists (S-OB-03/04, view only)', async () => {
    for (const url of ['/fi/ar/opening', '/fi/ap/opening']) {
      await page.goto(BASE + url);
      await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
    }
    await page.goto(BASE + '/fi/ar/opening/new');
    await page.waitForSelector('.trade-head', { timeout: 15000 });
  });
  await step('HANDOFF 223: ลูกหนี้/เจ้าหนี้คงค้าง-ยกมา บอกจำนวนบิลก่อนวันเริ่มใช้ที่ย้ายได้ · แถวยกมาจากปีที่ปิดแล้วเปิดเอกสารเดิม · ใบ MIG-ADJ ไม่ขึ้น Required (ไม่ย้ายจริง)', async () => {
    for (const api of ['ar-opening', 'ap-opening']) {
      const l = await (await page.request.get(`${BASE}/api/v1/${api}`)).json();
      if (typeof l.movable !== 'number' || typeof l.carried_total !== 'string') throw new Error(`${api}: missing movable/carried_total`);
      const c = await (await page.request.get(`${BASE}/api/v1/${api}/move-candidates`)).json();
      if (c.rows.length !== l.movable) throw new Error(`${api}: movable ${l.movable} ≠ candidates ${c.rows.length}`);
    }
    await page.goto(BASE + '/fi/ar/opening');
    await page.waitForSelector('table.grid tbody tr', { timeout: 15000 });
    const move = page.getByRole('button', { name: /ย้ายบิลก่อนวันเริ่มใช้มาเป็นยอดยกมา/ });
    if (await move.count()) {
      await move.click();
      await page.waitForSelector('.modal table.grid tbody tr', { timeout: 15000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    }
    const carried = page.locator('table.grid tbody tr', { hasText: 'ยกมาจากปีที่ปิดแล้ว' });
    if (await carried.count()) {
      await carried.first().click();
      await page.waitForFunction(() => !location.pathname.startsWith('/fi/ar/opening'), null, { timeout: 15000 });
    }
    const mig = (await (await page.request.get(`${BASE}/api/v1/ar-receipts?q=MIG-ADJ`)).json()).rows.find((r) => r.doc_no === 'MIG-ADJ-AR');
    if (mig) {
      await page.goto(`${BASE}/fi/ar/receipts/${mig.id}`);
      await page.waitForSelector('.notebox', { timeout: 15000 });
      if (/Required/.test(await page.locator('.page').innerText())) throw new Error('MIG-ADJ-AR shows Required');
    }
  });
  await step('HANDOFF 224: ใบ MIG-ADJ มีปุ่มยกเลิกเอกสาร/ลบ · บิลยกมามีแท็บรายการรับชำระ (ดูอย่างเดียว เปิด/ปิดหน้าต่างไม่ลบจริง)', async () => {
    const mig = (await (await page.request.get(`${BASE}/api/v1/ar-receipts?q=MIG-ADJ`)).json()).rows.find((r) => r.doc_no === 'MIG-ADJ-AR' && r.doc_status !== 'C');
    if (mig) {
      await page.goto(`${BASE}/fi/ar/receipts/${mig.id}`);
      await page.waitForSelector('.notebox', { timeout: 15000 });
      if (!(await page.getByRole('button', { name: /ยกเลิกเอกสาร/ }).count())) throw new Error('MIG-ADJ-AR: no cancel button');
      const del = page.getByRole('button', { name: /🗑 ลบ/ }).first();
      if (await del.isEnabled()) {
        await del.click();
        await page.waitForSelector('.modal', { timeout: 5000 });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
      }
    }
    const l = await (await page.request.get(`${BASE}/api/v1/ar-opening`)).json();
    const ob = l.rows.find((r) => !r.carried && r.doc_status !== 'C');
    if (ob) {
      await page.goto(`${BASE}/fi/ar/opening/${ob.id}`);
      await page.waitForSelector('#ob-settle table.grid', { timeout: 15000 });
      if (!/รายการรับชำระ/.test(await page.locator('#ob-settle').innerText())) throw new Error('opening bill: no settlement tab');
    }
  });
  await step('HANDOFF 283: ใบรับชำระที่บันทึกแล้ว — แก้ไข เพิ่มวิธีชำระ 1.00 → เงินสดลดเหลือยอดคงเหลือทันที (ไม่บันทึก)', async () => {
    const rows = (await (await page.request.get(`${BASE}/api/v1/ar-receipts?limit=200`)).json()).rows ?? [];
    const r = rows.find((x) => x.doc_status !== 'C' && Number(x.cash_amount) > 1 && !Number(x.cheque_amount) && !/^MIG/.test(x.doc_no));
    if (!r) { console.log('  (no cash-only receipt in copy — skipped)'); return; }
    await page.goto(`${BASE}/fi/ar/receipts/${r.id}`);
    const edit = page.getByRole('button', { name: /^แก้ไข/ }).first();
    await edit.waitFor({ timeout: 15000 });
    if (!(await edit.isEnabled())) { console.log('  (receipt not editable — skipped)'); return; }
    await edit.click();
    const cash = page.getByLabel('เงินสด', { exact: true });
    await page.waitForFunction(() => { const e = document.querySelector('input[aria-label="เงินสด"]'); return e && !e.disabled; }, null, { timeout: 10000 });
    await page.getByRole('tab', { name: /ชำระโดยอื่น|จ่ายโดยอื่น/ }).click();
    await page.getByRole('button', { name: '+ เพิ่มวิธีชำระ' }).click();
    const sel = page.locator('select[aria-label="วิธีชำระ"]').last();
    const v = await sel.locator('option').nth(1).getAttribute('value');
    await sel.selectOption(v);
    const amt = page.locator('input[aria-label="จำนวนเงิน"]').last();
    await amt.fill('1.00'); await amt.press('Tab');
    const want = (Number(r.cash_amount) - 1).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    await page.waitForFunction((w) => { const e = document.querySelector('input[aria-label="เงินสด"]'); return e && e.value === '' && e.placeholder === w; }, want, { timeout: 5000 })
      .catch(async () => { throw new Error(`cash did not follow: value=${await cash.inputValue()} placeholder=${await cash.getAttribute('placeholder')} want ${want}`); });
    if (/ไม่เท่ากับยอดชำระจริง/.test(await page.locator('.page').innerText())) throw new Error('still shows mismatch after adding a payment method');
    await shot('15y2-283-receipt-cash-follows');
    await page.getByRole('button', { name: /^เลิกแก้ไข/ }).first().click();
    const no = page.locator('.modal').getByRole('button', { name: /ไม่บันทึก/ });
    if (await no.count()) await no.first().click();
  });
  await step('HANDOFF 227: ไม่มีชื่อโปรแกรมอื่นบนหน้าจอ — ตารางราคาของลูกค้า 1–5 (0 ที่ย้ายมา = ราคาขายที่ 1) · ใบ MIG-ADJ (ดูอย่างเดียว)', async () => {
    await page.goto(BASE + '/ar/customers'); await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
    await page.getByRole('tab', { name: 'การขายและเครดิต' }).click({ timeout: 15000 });
    const sel = page.locator('.modal label.field', { hasText: 'ตารางราคา' }).locator('select');
    const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value + ':' + o.textContent).join('|'));
    if (opts !== ':—|1:ราคาขายที่ 1|2:ราคาขายที่ 2|3:ราคาขายที่ 3|4:ราคาขายที่ 4|5:ราคาขายที่ 5') throw new Error('price level options ' + opts);
    if (/Express/i.test(await page.locator('.modal').innerText())) throw new Error('customer form names another program');
    await page.keyboard.press('Escape');
    const mig = (await (await page.request.get(`${BASE}/api/v1/ar-receipts?q=MIG-ADJ`)).json()).rows.find((r) => r.doc_no === 'MIG-ADJ-AR');
    if (mig) {
      await page.goto(`${BASE}/fi/ar/receipts/${mig.id}`);
      await page.waitForSelector('.notebox', { timeout: 15000 });
      if (/Express/i.test(await page.locator('.notebox').first().innerText())) throw new Error('MIG-ADJ note names another program');
    }
  });
  await step('stock balances + stock card (T4.1, view only)', async () => {
    await page.goto(BASE + '/ic/stock');
    await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 20000 });
    await page.waitForSelector('.modal table.grid tbody tr', { timeout: 15000 });
    await shot('16a-stock-card');
    await page.keyboard.press('Escape');
  });
  await step('HANDOFF 226: แท็บการเคลื่อนไหวของสินค้า · รายการเคลื่อนไหวของลูกค้า/ผู้จำหน่าย — ยอดสะสมจบที่ยอดคงเหลือ/ยอดค้าง (ดูอย่างเดียว)', async () => {
    const get = async (u) => (await page.request.get(BASE + u)).json();
    const all = 'from=2000-01-01&to=2099-12-31';
    const bal = (await get('/api/v1/stock/balances?limit=1')).rows[0];
    if (bal) {
      const it = await get(`/api/v1/items/${bal.item_id}`);
      const mv = await get(`/api/v1/items/${bal.item_id}/movements?${all}`);
      if (Number(mv.closing.qty) !== Number(it.totals.qty)) throw new Error(`item ${bal.item_code}: movements end ${mv.closing.qty} ≠ on-hand ${it.totals.qty}`);
      await page.goto(BASE + '/ic/items');
      await page.locator('input[type=search]').fill(bal.item_code);
      await page.locator('table.grid tbody tr.row-open', { hasText: bal.item_code }).first().click({ timeout: 15000 });
      await page.getByRole('tab', { name: 'การเคลื่อนไหว', exact: true }).click();
      await page.waitForSelector('.modal .move-tab tbody tr.opening', { timeout: 15000 });
      await shot('16b-item-movements');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    }
    for (const [list, url, kind] of [['/api/v1/customers?open=1&limit=5', '/ar/customers', 'customers'], ['/api/v1/suppliers?open=1&limit=5', '/ap/suppliers', 'suppliers']]) {
      const p = (await get(list)).rows[0];
      if (!p) continue;
      const one = await get(`/api/v1/${kind}/${p.id}`);
      const mv = await get(`/api/v1/${kind}/${p.id}/movements?${all}`);
      if (mv.closing !== one.balance) throw new Error(`${kind} ${p.code}: movements end ${mv.closing} ≠ outstanding ${one.balance}`);
      await page.goto(BASE + url);
      await page.locator('input[type=search]').fill(p.code);
      await page.locator('table.grid tbody tr.row-open', { hasText: p.code }).first().click({ timeout: 15000 });
      await page.waitForSelector('.modal .party-head input', { timeout: 15000 });
      await page.getByRole('tab', { name: 'รายการเคลื่อนไหว', exact: true }).click();
      await page.waitForSelector('.modal .move-tab tbody tr.opening', { timeout: 15000 });
      await shot('16c-' + kind + '-movements');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    }
  });
  await step('WHT certificate 50 ทวิ (ภ.ง.ด.3/53)', async () => {
    // ดูอย่างเดียว ไม่บันทึก: ภาพแบบฟอร์มโหลดได้ ป้อนชื่อ/จำนวนเงิน แล้วข้อความลงช่องถูกต้อง
    await page.goto(BASE + '/tax/wht50');
    await page.waitForFunction(() => { const i = document.querySelector('.w50-preview img'); return i && i.complete && i.naturalWidth > 2000; }, null, { timeout: 15000 });
    await page.locator('.w50-editor fieldset').nth(1).locator('input').nth(1).fill('นายทดสอบ ระบบ');
    const amt = page.locator('.w50-editor tbody tr').first().locator('input').nth(1);
    await amt.fill('1000'); await amt.press('Tab');
    await page.waitForFunction(() => document.querySelector('.w50-preview [data-key="tax.total.baht"]')?.textContent === '30', null, { timeout: 5000 });
    if ((await page.locator('.w50-print .w50-sheet').count()) !== 2) throw new Error('ต้องมีฉบับที่ 1 และ 2');
    await shot('15m-wht50');
  });
  await step('PDPA personal data (T0.17, view only)', async () => {
    // ดูอย่างเดียว ไม่ส่งออก/ไม่ลบ: ทะเบียนข้อมูล → ค้นหาลูกค้า → เปิดรายงานข้อมูลที่เก็บ → ระยะเก็บเอกสาร
    await page.goto(BASE + '/settings/pdpa');
    await page.getByRole('tab', { name: 'ทะเบียนข้อมูลส่วนบุคคล' }).click();
    await page.waitForFunction(() => document.querySelectorAll('table.grid tbody tr').length >= 20, null, { timeout: 15000 });
    await page.getByRole('tab', { name: 'ทะเบียนคำขอ' }).click();
    await page.getByRole('tab', { name: 'เจ้าของข้อมูล' }).click();
    await page.locator('.toolbar input').fill('จำกัด');
    await page.keyboard.press('Enter');
    await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
    await page.waitForSelector('.modal table.kv tbody tr', { timeout: 15000 });
    await page.waitForFunction(() => /เก็บถึง|พ้นระยะเก็บ|ยังไม่มีเอกสาร|ผู้ติดต่อไม่อยู่/.test(document.querySelector('.modal .notebox')?.textContent ?? ''), null, { timeout: 15000 });
    await shot('15n-pdpa');
    await page.keyboard.press('Escape');
  });
  await step('jobs file + job cost report (HANDOFF 129, view only)', async () => {
    await page.goto(BASE + '/gl/jobs'); await page.waitForSelector('.master-bar'); await shot('15j-jobs');
    await page.goto(BASE + '/reports/jobs'); await page.waitForSelector('table.report, .empty', { timeout: 15000 }); await shot('15k-job-report');
  });
  await step('quick-add keeps the cursor moving (HANDOFF 162): IV header customer + line 2 item', async () => {
    // ค้นหาไม่พบ → Enter เปิดหน้าต่างเพิ่ม → บันทึก → ช่องถัดไป (ไม่ค้างที่ body) · ใบขายไม่บันทึก (ทิ้งเมื่อเปลี่ยนหน้า) — ลูกค้า/สินค้าใหม่อยู่ในสำเนาที่ทดสอบ
    const N = String(Date.now() % 1000000).padStart(6, '0');
    const act = () => page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return 'BODY'; const tr = a.closest('tr'); return `${a.getAttribute('aria-label') ?? ''}|${tr ? [...tr.parentElement.children].indexOf(tr) + 1 : 0}|${a.closest('.head-grid') ? 'head' : ''}`; });
    await page.goto(BASE + '/sa/invoices/new'); await page.waitForSelector('.head-grid .pick input');
    await page.locator('.head-grid .pick input').first().focus(); await page.keyboard.type(`QC${N}`); await page.waitForTimeout(1500); await page.keyboard.press('Enter');
    await page.waitForSelector('.modal label.field'); await page.locator('.modal').last().locator('label.field:has-text("ชื่อ") input').first().fill('ลูกค้าทดสอบโฟกัส');
    await page.keyboard.press('F9'); await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 }); await page.waitForTimeout(800);
    const h = await act(); if (h === 'BODY' || !h.endsWith('head') || h.startsWith('รหัสลูกค้า')) throw new Error('header: focus after quick-add = ' + h);
    const firstCode = await page.evaluate(async () => (await (await fetch('/api/v1/item-search?module=AR&q=&limit=1')).json()).rows[0].code);
    await page.locator('input[aria-label="รหัสสินค้า 1"]').focus(); await page.keyboard.type(firstCode); await page.locator('li[role=option]').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    await page.locator('input[aria-label="รหัสสินค้า 2"]').focus(); await page.keyboard.type(`01-QFOC-${N}`); await page.waitForTimeout(1500); await page.keyboard.press('Enter');
    const m = page.locator('.modal').last(); await m.locator('label.field:has-text("ชื่อไทย") input').first().fill('สินค้าทดสอบโฟกัส', { timeout: 15000 });
    const u = m.locator('label.field:has-text("หน่วยนับย่อย") select').first(); await u.locator('option:nth-child(2)').waitFor({ state: 'attached', timeout: 15000 }); await u.selectOption((await u.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean)))[0]);
    await page.keyboard.press('F9'); await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 }); await page.waitForTimeout(800);
    const l = await act(); if (l !== 'รายละเอียด|2|') throw new Error('line 2: focus after quick-add = ' + l);
    await shot('15q-quick-add-focus');
  });
  await step('HANDOFF 211: F9 on a new IV/AI shows the saved doc · Esc back to the list · buttons grey on a new doc', async () => {
    // ใบที่บันทึกในขั้นนี้ยกเลิกท้ายขั้น (ยอดไม่เปลี่ยน — สำเนาที่ทดสอบ) · ลูกค้า/สินค้าเลือกจากข้อมูลที่มี
    const st = () => page.evaluate(() => {
      const btn = (t) => { const b = [...document.querySelectorAll('.doc-sticky .toolbar button')].find((x) => x.textContent.trim().startsWith(t)); return b ? (b.disabled ? 'off' : 'on') : 'none'; };
      return { url: location.pathname, pills: [...document.querySelectorAll('.doc-state .pill')].map((p) => p.textContent).join('|'), party: document.querySelector('.head-grid .pick input')?.value ?? '',
        line1: document.querySelector('input[aria-label="รหัสสินค้า 1"]')?.value ?? '', lines: [...document.querySelectorAll('.table-wrap.lines tbody tr input')].map((x) => x.value).join('|'),
        edit: btn('แก้ไข'), cancel: btn('ยกเลิก'), del: btn('🗑'), navOn: [...document.querySelectorAll('.doc-nav button')].filter((b) => !b.disabled).length, nav: document.querySelectorAll('.doc-nav button').length,
        modal: document.querySelector('.modal')?.textContent ?? '' };
    });
    const api = (u) => page.evaluate(async (x) => (await fetch(x)).json(), u);
    const cust = (await api('/api/v1/customers?q=&limit=50')).rows.find((c) => c.status === 'A' && !c.on_hold);
    const items = (await api('/api/v1/item-search?module=AR&q=&limit=50')).rows.filter((r) => r.sales_unit_id || r.base_unit_id);
    const item = items.find((r) => r.item_type === '3') ?? items[0];
    if (!cust || !item) throw new Error('no active customer / item with a unit');
    const pickParty = async () => {
      await page.locator('.head-grid .pick input').first().click(); await page.keyboard.type(cust.code); await page.locator('li[role=option]').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(300); await page.keyboard.press('Enter');
      await page.waitForTimeout(3000);
      if (await page.locator('.modal').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(800); }   // มีเงินมัดจำคงเหลือ → ไม่หัก
    };
    const cancelDoc = async () => {
      await page.keyboard.press('Alt+C'); await page.waitForSelector('.modal input');
      await page.locator('.modal input').first().fill('ทดสอบระบบ'); await page.locator('.modal .modal-foot button.danger').click();
      await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 });
    };
    // ใบใหม่: แก้ไข / ยกเลิกเอกสาร / ลบ / ⏮◀▶⏭ เป็นสีเทา · ไม่ได้คีย์อะไร Esc = กลับรายการทันที
    await page.goto(BASE + '/sa/invoices/new'); await page.waitForSelector('.head-grid .pick input'); await page.waitForTimeout(800);
    let s = await st();
    if (s.edit !== 'off' || s.cancel !== 'off' || s.del !== 'off' || s.nav !== 4 || s.navOn !== 0) throw new Error('new IV buttons ' + JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForURL(/\/sa\/invoices$/, { timeout: 5000 });
    // คีย์ลูกค้า + 1 บรรทัด → F9 → ใบที่บันทึกแสดงลูกค้าและรายการ (เดิม: ฟอร์มว่าง + ป้ายลงบัญชีแล้ว)
    await page.goto(BASE + '/sa/invoices/new'); await page.waitForSelector('.head-grid .pick input'); await page.waitForTimeout(800);
    await pickParty();
    await page.locator('input[aria-label="รหัสสินค้า 1"]').click(); await page.keyboard.type(item.code); await page.locator('li[role=option]').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    if (await page.locator('.modal').count()) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }   // ภาระภาษี (บริการ)
    await page.locator('input[aria-label="ราคาต่อหน่วย"]').first().fill('100');
    await page.keyboard.press('F9');
    await page.waitForURL(/\/sa\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="รหัสสินค้า 1"]')?.value, null, { timeout: 15000 });
    s = await st();
    if (!s.party.startsWith(cust.code) || !s.line1.startsWith(item.code) || !/ลงบัญชีแล้ว/.test(s.pills) || s.edit !== 'on') throw new Error('saved IV ' + JSON.stringify(s));
    await shot('15r-211-saved-iv');
    const ivUrl = s.url;
    await cancelDoc();
    await page.goto(BASE + ivUrl); await page.waitForFunction(() => !!document.querySelector('input[aria-label="รหัสสินค้า 1"]')?.value, null, { timeout: 15000 });
    await page.keyboard.press('Escape'); await page.waitForURL(/\/sa\/invoices$/, { timeout: 5000 });
    // รับเงินมัดจำ (หน้าจออีกแบบ) — F9 แล้วเห็นลูกค้าและรายการ
    await page.goto(BASE + '/sa/deposits/new'); await page.waitForSelector('.head-grid .pick input'); await page.waitForTimeout(800);
    await pickParty();
    await page.locator('.table-wrap.lines tbody tr').first().locator('input').first().click(); await page.keyboard.type('มัดจำทดสอบ 211');
    await page.locator('.table-wrap.lines tbody tr').first().locator('input.num, input[inputmode=decimal]').first().click(); await page.keyboard.type('100'); await page.keyboard.press('Tab');
    await page.keyboard.press('F9'); await page.waitForTimeout(1200);
    if (await page.locator('.modal').count()) await page.keyboard.press('Enter');   // วิธีรับเงิน: เงินสดทั้งจำนวน
    await page.waitForURL(/\/sa\/deposits\/[0-9a-f-]{36}$/, { timeout: 15000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.table-wrap.lines tbody tr input')].some((x) => x.value === 'มัดจำทดสอบ 211'), null, { timeout: 15000 });
    s = await st();
    if (!s.party.startsWith(cust.code)) throw new Error('saved AI ' + JSON.stringify(s));
    await cancelDoc();
    // ใบใหม่ที่คีย์แล้ว: Esc ถามครั้งเดียว (ค่าเริ่มต้น = กลับไปป้อนต่อ) → ยกเลิกเอกสารนี้ → รายการ
    await page.goto(BASE + '/sa/invoices/new'); await page.waitForSelector('.head-grid .pick input'); await page.waitForTimeout(800);
    await pickParty();
    await page.keyboard.press('Escape'); await page.waitForSelector('.modal:has-text("ยกเลิกเอกสารใหม่ที่ยังไม่บันทึก")', { timeout: 5000 });
    if (!/กลับไปป้อนต่อ/.test(await page.evaluate(() => document.activeElement?.textContent ?? ''))) throw new Error('Esc dialog default button');
    await shot('15s-211-esc-new');
    await page.locator('.modal button:has-text("ยกเลิกเอกสารนี้")').click(); await page.waitForURL(/\/sa\/invoices$/, { timeout: 5000 });
  });
  await step('HANDOFF 210: form left on auto prints English on an English screen · ไทย/English at print time · customer document language', async () => {
    // ดูทางจอภาพอย่างเดียว (ไม่นับครั้งที่พิมพ์ ไม่แก้ข้อมูล) · คืนหน้าจอเป็นภาษาไทยท้ายขั้น
    const iv = (await page.evaluate(async () => (await (await fetch('/api/v1/sales-invoices?limit=5')).json()).rows))?.[0];
    if (!iv) throw new Error('no IV to preview');
    const sheet = () => page.evaluate(() => { const s = document.querySelector('.modal .doc-sheet'); return { lang: s?.getAttribute('lang') ?? '', meta: [...(s?.querySelectorAll('.ds-meta th') ?? [])].map((x) => x.textContent).join('|'),
      pressed: [...document.querySelectorAll('.modal [data-testid=print-lang] .seg button')].map((b) => b.getAttribute('aria-pressed')).join('|') }; });
    try {
      await page.evaluate(() => localStorage.setItem('buddy.lang', 'en'));
      await page.goto(BASE + '/sa/invoices/' + iv.id); await page.waitForSelector('button.caret[aria-haspopup=menu]:not([disabled])', { timeout: 15000 });
      await page.click('button.caret[aria-haspopup=menu]'); await page.waitForSelector('.pop-menu [data-testid=print-lang]');
      const menuPressed = await page.evaluate(() => [...document.querySelectorAll('.pop-menu [data-testid=print-lang] .seg button')].map((b) => b.getAttribute('aria-pressed')).join('|'));
      if (menuPressed !== 'false|true') throw new Error('print menu default on an English screen = ' + menuPressed);
      await page.locator('.pop-menu li').nth(1).locator('.icon-btn').click(); await page.waitForSelector('.modal .doc-sheet', { timeout: 15000 });
      let s = await sheet();
      if (s.lang !== 'en' || !/^No\.\|Date/.test(s.meta) || s.pressed !== 'false|true') throw new Error('auto form on English screen ' + JSON.stringify(s));
      await shot('15t-210-preview-en');
      await page.locator('.modal [data-testid=print-lang] .seg button').first().click(); await page.waitForTimeout(300);
      s = await sheet();
      if (s.lang === 'en' || !/^เลขที่\|วันที่/.test(s.meta) || s.pressed !== 'true|false') throw new Error('pick Thai at print time ' + JSON.stringify(s));
      await page.keyboard.press('Escape');
    } finally {
      await page.evaluate(() => localStorage.setItem('buddy.lang', 'th'));
    }
    await page.goto(BASE + '/ar/customers'); await page.locator('table.grid tbody tr.row-open').first().click({ timeout: 15000 });
    await page.waitForSelector('.modal select[aria-label="ภาษาเอกสาร"]', { timeout: 15000 });
    const opts = await page.locator('.modal select[aria-label="ภาษาเอกสาร"] option').evaluateAll((os) => os.map((o) => o.value).join('|'));
    if (opts !== '|th|en') throw new Error('customer document language options ' + opts);
    await shot('15u-210-customer-lang');
    await page.keyboard.press('Escape');
  });
  await step('Payment box + PromptPay QR left of the signature · English sheet uses English item/unit names (owner 07/12/2569)', async () => {
    // set the company payment details for this step only, then put the old values back (preview only — print count untouched)
    const before = await page.evaluate(async () => (await (await fetch('/api/v1/settings')).json()).values);
    const put = (values) => page.evaluate(async (v) => (await fetch('/api/v1/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ values: v }) })).status, values);
    const bank = (await page.evaluate(async () => (await (await fetch('/api/v1/bank-accounts')).json())))?.find((b) => b.status === 'A' && b.account_number);
    try {
      if ((await put({ 'fn.promptpay_id': '12345' })) !== 400) throw new Error('bad PromptPay accepted');
      if ((await put({ 'fn.promptpay_id': '0000000000', 'fn.payment_bank': bank?.code ?? '' })) !== 200) throw new Error('save payment details');
      const iv = (await page.evaluate(async () => (await (await fetch('/api/v1/sales-invoices?limit=5')).json()).rows))?.[0];
      if (!iv) throw new Error('no IV to preview');
      await page.goto(BASE + '/sa/invoices/' + iv.id); await page.waitForSelector('button.caret[aria-haspopup=menu]:not([disabled])', { timeout: 15000 });
      await page.click('button.caret[aria-haspopup=menu]'); await page.waitForSelector('.pop-menu [data-testid=print-lang]');
      await page.locator('.pop-menu li').nth(1).locator('.icon-btn').click(); await page.waitForSelector('.modal .doc-sheet', { timeout: 15000 });
      await page.locator('.modal [data-testid=print-lang] .seg button').nth(1).click(); await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const s = document.querySelector('.modal .doc-sheet');
        const head = [...(s?.querySelectorAll('table.ds-lines thead th') ?? [])].map((x) => x.textContent);
        const ui = head.indexOf('Unit');
        const units = [...(s?.querySelectorAll('table.ds-lines tbody tr:not(.ds-line-note):not(.ds-fill)') ?? [])].map((tr) => tr.children[ui]?.textContent ?? '').filter(Boolean);
        const box = s?.querySelector('.ds-sign [data-testid=pay-box]');
        const nx = box?.nextElementSibling; const mm = (s?.getBoundingClientRect().width ?? 1) / 210;
        const gap = box && nx ? (nx.getBoundingClientRect().left - box.getBoundingClientRect().right) / mm : -1;
        return { lang: s?.getAttribute('lang'), units, box: !!box, first: box?.parentElement?.firstElementChild === box, qr: !!box?.querySelector('svg.ds-qr path'), amt: !!box?.querySelector('.ds-pay-amt'), gap, qrmm: Math.round((box?.querySelector('svg.ds-qr')?.getBoundingClientRect().width ?? 0) / mm), text: box?.textContent ?? '' };
      });
      if (r.lang !== 'en' || !r.box || !r.first || !r.qr || r.amt || r.gap < 0 || r.gap > 8 || !/Payment Details/.test(r.text) || !/PromptPay 000-000-0000/.test(r.text)) throw new Error('pay box ' + JSON.stringify(r));
      if (!r.units.length || r.units.some((u) => /[฀-๿]/.test(u))) throw new Error('English units ' + JSON.stringify(r.units));
      if (Math.abs(r.qrmm - 34) > 1) throw new Error('QR should print 34 mm wide by default (owner 09/12/2569 could not scan) — got ' + r.qrmm);
      await shot('15v-paybox-en');
      await page.locator('.modal [data-testid=print-lang] .seg button').first().click(); await page.waitForTimeout(300);
      const th = await page.evaluate(() => document.querySelector('.modal .doc-sheet [data-testid=pay-box]')?.textContent ?? '');
      if (!/รายละเอียดการชำระเงิน/.test(th) || !/สแกนจ่ายด้วยพร้อมเพย์/.test(th)) throw new Error('Thai pay box ' + th);
      await page.keyboard.press('Escape');
    } finally {
      await put({ 'fn.promptpay_id': before?.['fn.promptpay_id'] ?? '', 'fn.payment_bank': before?.['fn.payment_bank'] ?? '' });
    }
  });
  await step('Receipt at 16 pt stays inside the paper · reference date may wrap · signature right-aligned without frame (owner 07/12/2569)', async () => {
    const save = (extra) => page.evaluate(async (extra) => {
      const f = await (await fetch('/api/v1/print-forms?scope=RE')).json();
      const m = f.menu.find((x) => x.slot === 1);
      return (await fetch('/api/v1/print-forms/RE/1', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: m.name, base: m.base, layout: { ...m.layout, ...extra } }) })).status;
    }, extra);
    try {
      if ((await save({ font_pt: 16, signatures: ['ผู้รับเงิน'], sign_pos: 'right', sign_frame: false, footer: 'ใบเสร็จฉบับนี้สมบูรณ์เมื่อมีลายเซ็นผู้รับเงิน', footer_en: 'Valid only when signed by the collector', settle_detail: 'items', show_item_code: false })) !== 200) throw new Error('save RE form');
      await page.goto(BASE + '/settings/print-forms?scope=RE&slot=1');
      await page.waitForSelector('.pf-preview .doc-sheet [data-testid=sign-row]', { timeout: 20000 });
      await page.click('button:has-text("ลายเซ็นและท้ายเอกสาร")');
      if ((await page.locator('[data-testid=sign-pos]').inputValue()) !== 'right' || (await page.locator('[data-testid=sign-frame]').isChecked())) throw new Error('sign settings not shown');
      await page.click('button:has-text("ส่วนที่พิมพ์")');
      if (!(await page.locator('label:has-text("หมายเหตุของบิล") input').isChecked())) throw new Error('bill-notes tick missing or off by default');
      await page.click('button:has-text("ลายเซ็นและท้ายเอกสาร")');
      const r = await page.evaluate(() => {
        const all = [...document.querySelectorAll('.pf-preview .doc-sheet')].filter((x) => x.getBoundingClientRect().width > 0); const s = all[all.length - 1]; const b = s.getBoundingClientRect(); const mm = b.width / 210;
        const over = all.flatMap((x) => { const xr = x.getBoundingClientRect(); return [...x.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > xr.right + 1); }).map((e) => e.className || e.tagName).slice(0, 5);
        const cell = s.querySelector('[data-testid=sign-row] .ds-sign-cell'); const c = cell.getBoundingClientRect();
        return { over, gap: (b.right - c.right) / mm, border: getComputedStyle(cell).borderTopWidth, signDate: cell.querySelector('[data-testid=sign-date]')?.textContent ?? '', foot: [...s.querySelectorAll('[data-testid=doc-footer] > div')].map((d) => d.textContent), thVa: getComputedStyle(s.querySelector('table.ds-lines thead th')).verticalAlign, heads: [...all[0].querySelectorAll('table.ds-lines thead th')].map((x) => x.textContent), payNoBreak: [...s.querySelectorAll('[data-testid=pay-lines] td.ds-pay-m')].every((d) => !/\d-\d/.test(d.textContent)) };
      });
      // receipt prints the actual payment date under the signature (owner 07/12/2569), not the blank dotted date
      if (r.over.length || r.gap > 14 || r.border !== '0px' || !/\d{2}\/\d{2}\/\d{4}/.test(r.signDate) || /\.\.\./.test(r.signDate) || r.foot.length !== 2 || !/^Valid/.test(r.foot[1] ?? '') || r.thVa !== 'middle' || !r.heads.includes('รายละเอียด') || r.heads.includes('รหัสสินค้า') || !r.payNoBreak) throw new Error('RE 16pt ' + JSON.stringify(r));
      await shot('15w-re-16pt-sign-right');
    } finally {
      await page.evaluate(async () => fetch('/api/v1/print-forms/RE/1', { method: 'DELETE' }));
    }
  });
  await step('Cash-sale form 1: item code can be hidden from ส่วนที่พิมพ์ · description takes its width (owner 08/12/2569)', async () => {
    await page.goto(BASE + '/settings/print-forms?scope=HS&slot=1');
    await page.waitForSelector('.pf-preview .doc-sheet table.ds-lines thead th', { timeout: 20000 });
    await page.click('button:has-text("ส่วนที่พิมพ์")');
    const box = page.locator('[data-testid=item-code-col]');
    if (!(await box.isChecked())) throw new Error('item code not shown by default');
    const cols = () => page.evaluate(() => { const s = [...document.querySelectorAll('.pf-preview .doc-sheet')].find((x) => x.getBoundingClientRect().width > 0);
      return [...s.querySelectorAll('table.ds-lines thead th')].map((x) => [x.textContent.trim(), Math.round(x.getBoundingClientRect().width)]); });
    const before = await cols();
    await box.uncheck();
    await page.waitForFunction(() => ![...document.querySelectorAll('.pf-preview .doc-sheet table.ds-lines thead th')].some((x) => x.textContent.includes('รหัสสินค้า')), null, { timeout: 10000 });
    const after = await cols();
    const w = (a, t) => (a.find((x) => x[0] === t) ?? [t, 0])[1];
    if (!before.some((x) => x[0] === 'รหัสสินค้า') || w(after, 'รายละเอียด') <= w(before, 'รายละเอียด') + 20) throw new Error('HS code column ' + JSON.stringify({ before, after }));
    await page.click('button:has-text("คอลัมน์ตาราง")');
    if (await page.locator('[aria-label="แสดง รหัสสินค้า"]').isChecked()) throw new Error('column tab not in step');
    await shot('15w-hs-no-item-code');
  });
  await step('Doc number pattern on the document type: sample follows the pattern, bad pattern explains how to fix (owner 08/12/2569)', async () => {
    await page.goto(BASE + '/settings/doc-types');
    await page.locator('tr.row-open', { hasText: 'รับชำระหนี้' }).first().click();
    const box = page.locator('[data-testid=no-format]');
    await box.waitFor({ timeout: 15000 });
    await box.fill('-yyyymmxxx');
    const y = new Date().getFullYear(), m = String(new Date().getMonth() + 1).padStart(2, '0');
    const sample = await page.locator('[data-testid=no-sample]').inputValue();
    if (!new RegExp(`^RE-${y}${m}001$`).test(sample)) throw new Error('sample ' + sample);
    await box.fill('YYYYMM');
    if (!(await page.locator('.modal').innerText()).includes('xxx')) throw new Error('no hint for missing running number');
    await shot('15w-doc-no-format');
    await page.keyboard.press('Escape');
  });
  await step('Automatic number follows the document date, not today — back-dated receipt shows last month (owner 08/12/2569)', async () => {
    await page.goto(BASE + '/settings/doc-types');
    await page.locator('tr.row-open', { hasText: 'รับชำระหนี้' }).first().click();
    const box = page.locator('[data-testid=no-format]');
    await box.waitFor({ timeout: 15000 });
    await box.fill('-YYYYMMxxx');
    await page.keyboard.press('F9');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 10000 });
    const now = new Date(), p = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const ym = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}`;
    await page.goto(BASE + '/fi/ar/receipts/new');
    const hint = () => page.evaluate(() => document.querySelector('input[aria-label="เลขที่เอกสาร"]')?.closest('label.field')?.textContent ?? '');
    await page.waitForFunction(() => /เลขอัตโนมัติ RE-\d{9}/.test(document.querySelector('input[aria-label="เลขที่เอกสาร"]')?.closest('label.field')?.textContent ?? ''), null, { timeout: 15000 });
    if (!(await hint()).includes(`RE-${ym(now)}001`)) throw new Error('today hint ' + (await hint()));
    const date = page.locator('label.field:has-text("วันที่ใบเสร็จ") input').first();
    await date.fill(`15/${String(p.getMonth() + 1).padStart(2, '0')}/${p.getFullYear() + 543}`); await date.press('Tab');
    await page.waitForFunction((t) => (document.querySelector('input[aria-label="เลขที่เอกสาร"]')?.closest('label.field')?.textContent ?? '').includes(t), `RE-${ym(p)}001`, { timeout: 10000 });
    await shot('15w-doc-no-by-date');
  });
  await step('Typed doc number that already exists: warned when leaving the field, before saving (owner 08/12/2569)', async () => {
    const used = await page.evaluate(async () => ((await (await fetch('/api/v1/ar-receipts?limit=50')).json()).rows ?? []).find((r) => r.doc_no)?.doc_no);
    if (!used) throw new Error('no receipt to reuse');
    await page.goto(BASE + '/fi/ar/receipts/new');
    const no = page.locator('input[aria-label="เลขที่เอกสาร"]').first();
    await no.waitFor({ timeout: 15000 });
    await no.click();
    await no.fill(used);
    await page.keyboard.press('Enter');
    await page.waitForFunction((u) => document.body.innerText.includes(`เลขที่ ${u} มีอยู่แล้ว`), used, { timeout: 10000 });
    // เจ้าของ 08/12/2569: เลขซ้ำ = Enter/Tab ไม่ผ่านไปช่องอื่น จนกว่าจะแก้
    const stays = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'เลขที่เอกสาร');
    if (!(await stays())) throw new Error('Enter moved on from a duplicate number');
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    if (!(await stays())) throw new Error('second Enter moved on from a duplicate number');
    await page.keyboard.press('Tab'); await page.waitForTimeout(300);
    if (!(await stays())) throw new Error('Tab moved on from a duplicate number');
    await shot('15w-doc-no-duplicate');
    // แก้เลขให้ไม่ซ้ำ → Enter ไปช่องถัดไปได้
    await no.fill(used + 'Z9');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') !== 'เลขที่เอกสาร', null, { timeout: 10000 });
  });
  await step('Sale line for a service: warehouse filled with the main warehouse, warehouse and unit cannot be left empty (owner 08/12/2569)', async () => {
    const { custCode, svcCode } = await page.evaluate(async () => {
      const c = ((await (await fetch('/api/v1/customers?limit=5')).json()).rows ?? [])[0]?.code;
      const r = await (await fetch('/api/v1/item-search?module=AR&q=SERV')).json();
      return { custCode: c, svcCode: (r.rows ?? r).find((x) => x.item_type === '3')?.code };
    });
    if (!custCode || !svcCode) throw new Error('no customer / service item');
    await page.goto(BASE + '/sa/invoices/new'); await page.waitForSelector('.head-grid .pick input'); await page.waitForTimeout(800);
    await page.locator('.head-grid .pick input').first().click(); await page.keyboard.type(custCode); await page.locator('li[role=option]').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(300); await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    if (await page.locator('.modal').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(800); }
    await page.locator('input[aria-label="รหัสสินค้า 1"]').click(); await page.keyboard.type(svcCode); await page.locator('li[role=option]').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    if (await page.locator('.modal').count()) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }   // ภาระภาษี (บริการ)
    const wh = page.locator('select[aria-label="คลัง"]').first();
    if (!(await wh.inputValue())) throw new Error('service line got no default warehouse');
    const at = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await wh.selectOption(''); await wh.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    if ((await at()) !== 'คลัง') throw new Error('Enter left an empty warehouse: ' + (await at()));
    const unit = page.locator('select[aria-label="หน่วย"]').first();
    await unit.selectOption(''); await unit.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    if ((await at()) !== 'หน่วย') throw new Error('Enter left an empty unit: ' + (await at()));
    await shot('15x-line-warehouse-unit-required');
    await unit.selectOption({ index: 1 }); await page.locator('input[aria-label="รายละเอียด"]').first().focus();
    await page.keyboard.press('F9'); await page.waitForTimeout(800);
    if (!/ยังไม่ได้ระบุคลัง/.test(await page.evaluate(() => document.body.innerText))) throw new Error('save did not name the missing warehouse');
  });
  await step('Edit a saved invoice, F9, print preview at once shows the edited text — no page refresh (owner 08/12/2569)', async () => {
    const iv = await page.evaluate(async () => ((await (await fetch('/api/v1/sales-invoices?limit=50')).json()).rows ?? []).find((r) => r.doc_status !== 'C'));
    await page.goto(BASE + '/sa/invoices/' + iv.id);
    const desc = page.locator('input[aria-label="รายละเอียด"]').first();
    await desc.waitFor({ timeout: 15000 });
    await page.waitForFunction(() => !!document.querySelector('.split-btn button:not([disabled])'), null, { timeout: 15000 });   // ข้อมูลพิมพ์โหลดแล้ว (ค่าเดิม)
    await page.keyboard.press('Alt+E'); await page.waitForTimeout(500);
    const mark = 'แก้แล้วพิมพ์ทันที ' + Date.now().toString().slice(-5);
    await desc.fill(mark);
    // ส่วนลดเป็นจำนวนเงินยาว — ช่องส่วนลดในหน้าพิมพ์ต้องกว้างพอ ไม่ตัดตัวเลข (เจ้าของ 08/12/2569 "18,000.0C")
    const disc = page.locator('input[aria-label="ส่วนลด"]').first();
    await disc.fill('18000'); await disc.press('Tab');
    // ยังไม่บันทึก กดพิมพ์ (Alt+P) → เตือนให้ F9 ก่อน ไม่พิมพ์ข้อมูลเก่า (HANDOFF 278)
    await page.keyboard.press('Alt+P');
    await page.waitForFunction(() => document.body.innerText.includes('กด F9 บันทึกก่อน แล้วจึงพิมพ์'), null, { timeout: 5000 })
      .catch(() => { throw new Error('printing with unsaved edits gave no warning'); });
    await shot('15y0-278-print-unsaved-warns');
    await page.keyboard.press('F9');
    await page.waitForFunction(() => !document.body.innerText.includes('มีการแก้ไขที่ยังไม่บันทึก'), null, { timeout: 15000 });
    await page.waitForTimeout(800);
    await page.click('.split-btn button.caret');
    await page.locator('.pop-menu button[title^="ดูทางจอภาพ"]').first().click();
    await page.waitForFunction((m) => [...document.querySelectorAll('.modal')].some((x) => x.textContent.includes(m)), mark, { timeout: 15000 });
    const cell = await page.evaluate(() => { const td = [...document.querySelectorAll('.modal table.ds-lines td')].find((x) => x.textContent.trim() === '18,000.00'); return td ? { need: td.scrollWidth, have: td.clientWidth } : null; });
    if (!cell) throw new Error('discount 18,000.00 not printed');
    if (cell.need > cell.have + 1) throw new Error('discount cut off: ' + JSON.stringify(cell));
    await shot('15y-print-after-edit');
    await page.keyboard.press('Escape');
  });
  await step('Attachments tab: attach PDF + photo (photo shrunk), open, delete · unsaved doc asks to save first (owner 08/12/2569)', async () => {
    const iv = await page.evaluate(async () => ((await (await fetch('/api/v1/sales-invoices?limit=50')).json()).rows ?? []).find((r) => r.doc_status !== 'C'));
    await page.goto(BASE + '/sa/invoices/' + iv.id);
    await page.click('[role=tab]:has-text("ไฟล์แนบ")');
    await page.waitForSelector('[data-testid=attach-add]', { timeout: 15000 });
    const before = await page.locator('[data-testid=attachments] tbody tr').count();
    const pdf = Buffer.from('%PDF-1.4\n' + 'smoke test attachment '.repeat(200) + '\n%%EOF');
    // รูปใหญ่ 2400x1600 → ย่อเหลือด้านยาว 2000
    const png = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const g = c.getContext('2d'); for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i},70%,60%)`; g.fillRect(Math.random() * 2400, Math.random() * 1600, 300, 200); }
      const b = await new Promise((ok) => c.toBlob(ok, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; });
    await page.setInputFiles('[data-testid=attach-input]', [{ name: 'smoke-bill.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'smoke-photo.png', mimeType: 'image/png', buffer: Buffer.from(png) }]);
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid=attachments] tbody tr').length === n + 2, before, { timeout: 30000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid=attachments] tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
    const photo = rows.find((r) => r[1].includes('smoke-photo.jpg'));
    if (!photo || !rows.some((r) => r[1].includes('smoke-bill.pdf'))) throw new Error('rows ' + JSON.stringify(rows));
    const got = await page.evaluate(async (id) => { const l = await (await fetch(`/api/v1/attachments/doc/${id}`)).json(); const f = l.rows.find((r) => r.name === 'smoke-bill.pdf'); const r = await fetch(`/api/v1/attachments/doc/${id}/${f.id}`); return [r.status, r.headers.get('content-type'), (await r.text()).slice(0, 5)]; }, iv.id);
    if (got.join('|') !== '200|application/pdf|%PDF-') throw new Error('open ' + got.join('|'));
    await shot('15w-attachments');
    for (const name of ['smoke-bill.pdf', 'smoke-photo.jpg']) {
      await page.click(`[aria-label="ลบ ${name}"]`);
      await page.click('.modal button.danger');
      await page.waitForFunction((nm) => ![...document.querySelectorAll('[data-testid=attachments] tbody tr')].some((tr) => tr.textContent.includes(nm)), name, { timeout: 15000 });
    }
    await page.goto(BASE + '/sa/invoices/new');
    await page.click('[role=tab]:has-text("ไฟล์แนบ")');
    await page.waitForSelector('[data-testid=attach-unsaved]', { timeout: 15000 });
  });
  await step('Bill → receive/pay now: new receipt/payment opens with the same party and this bill ticked (owner 08/12/2569)', async () => {
    for (const k of [{ api: 'sales-invoices', route: '/sa/invoices', to: '/fi/ar/receipts/new', btn: 'รับชำระบิลนี้', tab: 'รายการรับชำระ' }, { api: 'purchase-invoices', route: '/pu/invoices', to: '/fi/ap/payments/new', btn: 'จ่ายชำระบิลนี้', tab: 'รายการจ่ายชำระ' }]) {
      const b = await page.evaluate(async (api) => ((await (await fetch(`/api/v1/${api}?limit=200`)).json()).rows ?? []).find((r) => r.doc_status !== 'C' && Number(r.outstanding) > 0), k.api);
      if (!b) throw new Error('no open bill in ' + k.api);
      await page.goto(BASE + `${k.route}/${b.id}`);
      await page.click(`[role=tab]:has-text("${k.tab}"), button:has-text("${k.tab}")`);
      await page.locator('[data-testid=settle-now]').click();
      await page.waitForURL((u) => u.pathname === k.to, { timeout: 15000 });
      await page.waitForFunction((no) => [...document.querySelectorAll('tr.picked')].some((tr) => tr.textContent.includes(no)), b.doc_no, { timeout: 15000 });
      const n = await page.locator('tr.picked').count();
      if (n !== 1) throw new Error(`${k.to} ticked ${n} bills`);
      await shot(`15w-settle-now-${k.api}`);
    }
  });
  await step('HANDOFF 348: แผงควบคุม — admin work in its own group (users, companies, keys, PDPA, provider actions, import); not under เริ่มระบบ / อื่น ๆ', async () => {
    const ADM = ['/settings/users', '/settings/companies', '/companies/new', '/admin/import', '/settings/api-keys', '/settings/pdpa', '/settings/provider-actions'];
    await page.goto(BASE + '/'); await page.waitForSelector('#menu-ADM .menu-head', { timeout: 15000 });
    const head = (await page.locator('#menu-ADM .menu-head .lbl').innerText()).trim();
    if (head !== 'แผงควบคุม') throw new Error('group name ' + JSON.stringify(head));
    await page.click('#menu-ADM .menu-head');
    await page.waitForSelector('#menu-ADM .sub a', { timeout: 10000 });
    const hrefs = await page.locator('#menu-ADM .sub a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    const stray = hrefs.filter((h) => !ADM.includes(h));
    if (stray.length) throw new Error('not admin work in แผงควบคุม: ' + stray.join(' '));
    for (const h of ['/settings/users', '/settings/companies', '/companies/new', '/settings/provider-actions']) if (!hrefs.includes(h)) throw new Error('missing ' + h + ' in ' + hrefs.join(' '));
    await shot('15u-348-admin-group');
    for (const g of ['SET', 'OT']) {
      await page.click(`#menu-${g} .menu-head`);
      await page.waitForSelector(`#menu-${g} .sub a`, { timeout: 10000 });
      const left = await page.locator(`#menu-${g} .sub a`).evaluateAll((as, adm) => as.map((a) => a.getAttribute('href')).filter((h) => adm.includes(h)), ADM);
      if (left.length) throw new Error(`still under ${g}: ${left.join(' ')}`);
    }
  });
  await step('HANDOFF 212: แผงควบคุม › นำเข้าจากระบบบัญชีอื่น — menu names no program · choose the source program · Express shows its steps (nothing uploaded)', async () => {
    await page.goto(BASE + '/'); await page.waitForSelector('#menu-ADM .menu-head', { timeout: 15000 });
    await page.click('#menu-ADM .menu-head');
    const link = page.locator('#menu-ADM .sub a[href="/admin/import"]');
    await link.waitFor({ timeout: 10000 });
    const label = (await link.innerText()).trim();
    if (label !== 'นำเข้าจากระบบบัญชีอื่น') throw new Error('menu label ' + JSON.stringify(label));
    await shot('15v-212-menu');
    await link.click(); await page.waitForSelector('[role=radiogroup][aria-label="นำเข้าจากโปรแกรม"]', { timeout: 15000 });
    const radios = await page.locator('[role=radiogroup] [role=radio]').evaluateAll((bs) => bs.map((b) => `${b.querySelector('b')?.textContent}:${b.getAttribute('aria-checked')}`).join('|'));
    if (radios !== 'Express (เอ็กซ์เพรส):false') throw new Error('source choices ' + radios);
    if (await page.locator('text=1. เลือกโฟลเดอร์ข้อมูลบริษัทของ Express').count()) throw new Error('Express steps shown before choosing');
    await shot('15w-212-choose');
    await page.locator('[role=radiogroup] [role=radio]').first().click();
    await page.waitForSelector('text=1. เลือกโฟลเดอร์ข้อมูลบริษัทของ Express', { timeout: 10000 });
    if (!/[?&]from=express\b/.test(page.url())) throw new Error('choice not kept in the address ' + page.url());
    await shot('15x-212-express');
  });
  await step('HANDOFF 214: ศูนย์ผู้ให้บริการ › ผู้ใช้ที่ออนไลน์อยู่ — own session listed with the menu name (no address), row opens a read-only detail', async () => {
    await page.goto(BASE + '/provider/online');
    await page.waitForSelector('.online-grid tbody tr.row-open', { timeout: 15000 });
    await page.getByRole('button', { name: /รีเฟรช/ }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.online-grid tbody tr.row-open td:nth-child(3)')].some((td) => td.textContent?.includes('ผู้ใช้ที่ออนไลน์อยู่')), null, { timeout: 15000 });
    const txt = await page.locator('.online-grid').innerText();
    if (/\/provider\/online|\/api\//.test(txt)) throw new Error('address shown instead of the menu name');
    if (!/\d+/.test(await page.locator('.online-num').innerText())) throw new Error('online count missing');
    await shot('15y-214-online');
    await page.locator('.online-grid tbody tr.row-open').first().click();
    await page.waitForSelector('.modal dl.kv', { timeout: 5000 });
    if (await page.locator('.modal input:not([type=hidden]), .modal select, .modal textarea').count()) throw new Error('detail is not read-only');
    await shot('15z-214-online-detail');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
  });
  await step('HANDOFF 215: ขายเงินเชื่อ › ⬇ ส่งออก Excel — button before + เพิ่ม · dialog · เดือนนี้ · F9 downloads a .xlsx', async () => {
    await page.goto(BASE + '/sa/invoices');
    await page.waitForSelector('.page-head .export-btn', { timeout: 15000 });
    const first = (await page.locator('.page-head .actions > button').first().innerText()).trim();
    if (!/ส่งออก Excel/.test(first)) throw new Error('export button is not first in the header: ' + first);
    await page.click('.page-head .export-btn');
    await page.waitForSelector('.modal[aria-label="ส่งออก Excel"]', { timeout: 5000 });
    const counted = () => page.waitForFunction(() => /พบ [\d,]+ ใบ/.test(document.querySelector('.modal .export-count')?.textContent ?? ''), null, { timeout: 15000 });
    await page.selectOption('.modal select[aria-label="ช่วงเวลา"]', 'this_month');
    await counted();
    await shot('15za-215-export');
    // ฐานทดลองที่ไม่มีขายเงินเชื่อเดือนนี้ → ทุกวันที่
    if (/พบ 0 ใบ/.test(await page.locator('.modal .export-count').innerText())) { await page.selectOption('.modal select[aria-label="ช่วงเวลา"]', 'all'); await counted(); }
    if (/พบ 0 ใบ/.test(await page.locator('.modal .export-count').innerText())) throw new Error('no credit sales to export');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('F9')]);
    const name = dl.suggestedFilename();
    if (!/_ขายเงินเชื่อ_.+\.xlsx$/.test(name)) throw new Error('file name ' + name);
    const buf = require('fs').readFileSync(await dl.path());
    if (buf.length < 200 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('download is not an .xlsx (zip)');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
  });
  await step('HANDOFF 217/218: รายงาน 1.9.2 การรับชำระหนี้ แบบ Express — ช่องเงินตามวิธีชำระ + รับชำระโดย/ลงวันที่ · พิมพ์รายละเอียด = บรรทัดบิลใต้ใบเสร็จ · สรุปตามวิธีรับชำระ', async () => {
    await page.goto(BASE + '/reports/center?g=1,1.9');
    await page.getByRole('button', { name: '1.9.2 เรียงตามวันที่' }).click();
    const chk = page.getByLabel('พิมพ์รายละเอียด');
    if (!(await chk.isChecked())) await chk.check();
    await page.getByRole('button', { name: /แสดงรายงาน/ }).click();
    await page.waitForSelector('table.report tbody tr.row-open', { timeout: 30000 });
    const heads = await page.locator('table.report > thead th').allInnerTexts();
    for (const h of ['ตัดมัดจำ', 'ยอดตามใบกำกับ', 'เงินสด', 'เงินโอน/บัตร', 'เช็ครับ', 'ส่วนลด', 'ภาษีถูกหัก ณ ที่จ่าย', 'อื่นๆ', 'รับชำระโดย', 'ลงวันที่', 'ยอดเต็มของบิล', 'ชำระก่อนหน้า'])
      if (!heads.some((x) => x.replace(/\s+/g, ' ').trim() === h)) throw new Error(`column ${h} missing (${heads.join(' | ')})`);
    if (!heads.some((x) => x.includes('คงค้างหลังรับชำระ'))) throw new Error('balance column missing');
    if (!(await page.locator('table.report tbody tr.rpt-detail').count())) throw new Error('no settled bill lines under receipts');
    const titles = await page.locator('table.report .rpt-subtitle').allInnerTexts();
    if (!titles.some((t) => t.startsWith('สรุปตามวิธีรับชำระ'))) throw new Error('method summary missing');
    if (titles.includes('รับชำระโดย') || titles.includes('ตัดหนี้')) throw new Error('old HANDOFF 217 sub-tables still shown');
    await shot('15za-218-receipts-detail');
    await chk.uncheck();
    await page.getByRole('button', { name: /แสดงรายงาน/ }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('table.report > thead th')].some((th) => th.textContent.includes('คงค้างรวมหลังรับชำระ')), null, { timeout: 30000 });
    if (await page.locator('table.report tbody tr.rpt-detail').count()) throw new Error('summary layout shows bill lines');
    await shot('15zb-218-receipts-summary');
  });
  await step('HANDOFF 220: หน้าต่างซ้อน — บัญชีเงินฝาก › เพิ่ม › ➕ ชื่อธนาคาร · Tab ไปช่องถัดไปของหน้าต่างลูก (ไม่เด้งไป ✕ ของหน้าต่างแม่) · Esc ปิดเฉพาะหน้าต่างลูก', async () => {
    await page.goto(BASE + '/fi/bank-accounts');
    await page.getByRole('button', { name: /เพิ่มบัญชีเงินฝาก/ }).first().click();
    await page.waitForSelector('.modal[aria-label="เพิ่มบัญชีเงินฝาก"]');
    await page.click('button[aria-label="เพิ่มชื่อธนาคารใหม่"]');
    await page.waitForSelector('.modal[aria-label="เพิ่มชื่อธนาคาร"]');
    const at = () => page.evaluate(() => { const a = document.activeElement; return (a?.closest('.modal')?.getAttribute('aria-label') ?? '') + ' › ' + (a?.closest('label.field')?.querySelector('.lbl')?.firstChild?.textContent?.trim() ?? a?.getAttribute('aria-label') ?? a?.tagName); });
    await page.keyboard.press('Tab');
    const one = await at();
    if (one !== 'เพิ่มชื่อธนาคาร › ชื่อภาษาอังกฤษ') throw new Error('Tab went to ' + one);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    const cyc = await at();
    if (!cyc.startsWith('เพิ่มชื่อธนาคาร ›')) throw new Error('Tab left the inner popup: ' + cyc);
    await shot('15zc-220-nested-tab');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal[aria-label="เพิ่มชื่อธนาคาร"]', { state: 'detached' });
    if (!(await page.locator('.modal[aria-label="เพิ่มบัญชีเงินฝาก"]').count())) throw new Error('Esc closed the parent popup too');
    await page.keyboard.press('Escape');
  });
  await step('HANDOFF 229: กระทบยอดเงินฝาก › จับคู่กับ Bank statement — แท็บ ยังไม่จับคู่ (ธนาคาร | บัญชี) · คู่ที่ระบบเสนอ · รายงานกระทบยอด · หน้าต่างนำเข้าเปิด/ปิด (อ่านอย่างเดียว ไม่นำเข้า)', async () => {
    await page.goto(BASE + '/fi/bank/reconcile');
    await page.getByRole('tab', { name: /จับคู่กับ Bank statement/ }).waitFor();
    await page.waitForSelector('.bsr-two');
    for (const t of ['มีในธนาคารแต่ไม่มีในบัญชี', 'มีในบัญชีแต่ไม่มีในธนาคาร']) if (!(await page.getByRole('heading', { name: new RegExp(t) }).count())) throw new Error('missing list ' + t);
    await page.getByRole('tab', { name: /คู่ที่ระบบเสนอ/ }).click();
    await page.getByRole('tab', { name: /รายงานกระทบยอด/ }).click();
    await page.waitForSelector('.bsr-report table');
    if (!(await page.getByText('ยอดตามธนาคารที่ควรเป็น').count())) throw new Error('report rows missing');
    // เจ้าของ 15/12/2569: แท็บรายการจากธนาคาร (แฟ้ม) — ข้อมูลตามแฟ้มที่นำเข้า ไม่ใช่ GL · ส่งออก Excel ได้
    await page.getByRole('tab', { name: /รายการจากธนาคาร \(แฟ้ม\)/ }).click();
    await page.getByText('ข้อมูลตามแฟ้มธนาคารที่นำเข้า — ไม่ใช่บัญชี (GL)').waitFor();
    await page.getByRole('tab', { name: /แฟ้มที่นำเข้า/ }).click();
    await page.keyboard.press('Insert');
    await page.waitForSelector('.modal[aria-label="นำเข้า Bank statement (Excel / CSV / PDF)"]');
    await shot('15zd-229-bank-statement');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal[aria-label="นำเข้า Bank statement (Excel / CSV / PDF)"]', { state: 'detached' });
    await page.getByRole('tab', { name: /ติ๊กเอง/ }).click();
    await page.waitForSelector('.head-grid');
  });
  await step('HANDOFF 230: ค่าคอมมิชชั่น — แบบค่าคอมฯ · รายการรอบ/ค้างจ่าย · คำนวณงวดใหม่ (ดูก่อน ไม่บันทึก) · แท็บค่าคอมมิชชั่นของพนักงานขาย (อ่านอย่างเดียว)', async () => {
    await page.goto(BASE + '/sa/commission-schemes');
    await page.getByRole('heading', { name: 'แบบค่าคอมมิชชั่น' }).waitFor();
    await page.waitForSelector('table.grid');
    await page.goto(BASE + '/sa/commissions');
    await page.getByRole('tab', { name: /รอบค่าคอมฯ/ }).waitFor();
    await page.getByRole('tab', { name: /ค้างจ่าย/ }).click();
    await page.waitForSelector('table.grid thead th:has-text("ค้างจ่าย")');
    await page.goto(BASE + '/sa/commissions/new');
    await page.getByRole('heading', { name: 'คำนวณงวดใหม่' }).waitFor();
    await page.waitForSelector('[role="tab"]:has-text("ตัวอย่างการลงบัญชี")');
    await shot('15ze-230-commission-new');
    await page.getByRole('tab', { name: /ตัวอย่างการลงบัญชี/ }).click();
    await page.keyboard.press('Escape');
    await page.waitForURL(/\/sa\/commissions$/);
    await page.goto(BASE + '/ar/salespersons');
    await page.waitForSelector('table.grid tbody tr');
    const first = page.locator('table.grid tbody tr.row-open').first();
    if (await first.count()) {
      await first.click();
      await page.getByRole('tab', { name: 'ค่าคอมมิชชั่น' }).click();
      await page.getByLabel('แบบค่าคอมมิชชั่น').waitFor();
      await page.keyboard.press('Escape');
    }
  });
  await step('periods', async () => { await page.goto(BASE + '/settings/periods'); await page.waitForSelector('.period-cell'); await shot('16-periods'); });
  await step('HANDOFF 221: รอบบัญชี — ติ๊ก "แสดงปีที่ไม่มีรายการ" แสดงสิ่งที่อยู่ในแต่ละปี · ปีที่มีใบสำคัญไม่มีปุ่มลบปี (ไม่ลบจริง — สำเนา DEMO)', async () => {
    await page.getByLabel('แสดงปีที่ไม่มีรายการ').check();
    await page.waitForSelector('section[data-year] .year-head');
    const ys = await page.$$eval('section[data-year]', (els) => els.map((s) => ({ code: s.getAttribute('data-year'), jn: Number(s.getAttribute('data-journals')),
      text: s.querySelector('.year-head .muted')?.textContent ?? '', del: !!Array.from(s.querySelectorAll('.year-head button')).find((b) => b.textContent?.includes('ลบปีบัญชีนี้')) })));
    if (!ys.length) throw new Error('no fiscal years shown');
    for (const y of ys) {
      if (!/ใบสำคัญ|ไม่มีรายการ|เอกสาร|ภาษี|ยอด|อื่น/.test(y.text)) throw new Error(`year ${y.code} shows no contents: ${y.text}`);
      if (y.jn > 0 && y.del) throw new Error(`year ${y.code} has ${y.jn} vouchers but shows the delete button`);
    }
    if (!ys.some((y) => y.jn > 0 && y.text.includes('ใบสำคัญ'))) throw new Error('no year shows its voucher count');
    await shot('16b-221-periods-contents');
  });
  // เจ้าของ 10/12/2569: ชี้เมาส์แถวในรายการเลขที่เอกสาร (แบ่งกลุ่ม) → แถบเทาแถวเดียว และ "เลือก:" ตรงกับแถวที่ชี้
  await step('doc-types hover 1012: one grey row across groups, "เลือก:" names the hovered row', async () => {
    await page.goto(BASE + '/settings/doc-types');
    await page.waitForSelector('tr.row-open');
    const rows = page.locator('tbody').nth(1).locator('tr.row-open');
    const target = (await rows.count()) > 3 ? rows.nth(3) : rows.last();
    await target.hover();
    await page.waitForTimeout(150);
    const sel = await page.locator('tr.row-open.sel').count();
    if (sel !== 1) throw new Error(`expected 1 highlighted row, got ${sel}`);
    const name = (await target.locator('td').nth(1).innerText()).split(' · ')[0].trim();
    const picked = await page.locator('.hint b').first().innerText();
    if (!picked.includes(name)) throw new Error(`hovered "${name}" but bar says "${picked}"`);
  });
  // เจ้าของ 10/12/2569: งบทดลอง › บัญชีแยกประเภททั้งปี › เปิดใบสำคัญ › ลบ → กลับบัญชีแยกประเภทช่วงเดิม (ไม่ใช่หน้ารายการสมุดรายวัน)
  await step('delete from ledger 1012: delete a voucher opened from the ledger → back to the same ledger, same date range', async () => {
    const me = await (await page.request.get(BASE + '/api/v1/auth/me')).json();
    const wd = me.work_date ?? new Date().toISOString().slice(0, 10);
    const from = `${wd.slice(0, 4)}-01-01`;
    const bs = await (await page.request.get(BASE + '/api/v1/gl/books')).json();
    const accts = await (await page.request.get(BASE + '/api/v1/gl/accounts')).json();
    const post = accts.filter((a) => !a.is_control && a.status === 'A');
    const a1 = post.find((a) => a.account_no.startsWith('111')) ?? post[0], a2 = post.find((a) => a !== a1 && a.account_no.startsWith('3')) ?? post.find((a) => a !== a1);
    if (!a1 || !a2) throw new Error('demo chart has no postable accounts');
    const desc = 'smoke ลบแล้วกลับแยกประเภท ' + Date.now();
    const r = await page.request.post(BASE + '/api/v1/gl/journals', { data: { journal_book_id: (bs.find((b) => b.code === '00') ?? bs[0]).id, voucher_date: wd, description: desc,
      lines: [{ account_id: a1.id, debit: '1.00', description: desc }, { account_id: a2.id, credit: '1.00', description: desc }] } });
    if (!r.ok()) throw new Error('create voucher ' + r.status() + ' ' + (await r.text()).slice(0, 200));
    const ledger = `/reports/ledger?account_id=${a1.id}&from=${from}&to=${wd}`;
    await page.goto(BASE + ledger);
    const row = page.locator('tr.row-open', { hasText: desc });
    await row.first().waitFor({ timeout: 15000 });
    await row.first().click();
    await page.waitForURL(/\/gl\/journals\/[0-9a-f-]{36}$/);
    await page.getByRole('button', { name: /ลบ/ }).filter({ hasText: 'Alt+D' }).click();
    await page.locator('.modal input:visible').last().fill('ทดสอบ smoke');
    await page.getByRole('button', { name: 'ยกเลิกและลบเอกสาร' }).click();
    await page.waitForURL((u) => u.pathname === '/reports/ledger', { timeout: 10000 });
    const u = new URL(page.url());
    if (u.searchParams.get('from') !== from || u.searchParams.get('to') !== wd) throw new Error('ledger range changed: ' + u.search);
    // หน้าแยกประเภทโหลดใหม่ทันที — ไม่มีแถวของใบที่ลบแม้แวบเดียว (ไม่ใช้ข้อมูลเก่าในเครื่อง)
    let seen = 0;
    for (let k = 0; k < 40; k++) { if (await page.locator('tr.row-open', { hasText: desc }).count()) seen++; if (await page.locator('tr.row-open').count()) break; await page.waitForTimeout(50); }
    await page.waitForSelector('tr.row-open');
    if (seen || await page.locator('tr.row-open', { hasText: desc }).count()) throw new Error('deleted voucher still listed in the ledger');
    await shot('16c-delete-back-to-ledger');
  });
  await step('company', async () => { await page.goto(BASE + '/settings/company'); await page.waitForSelector('.card .field input'); await shot('17-company'); });
  // แท็บย่อยตามหัวข้อ (เจ้าของ 10/12/2569 · docs/18 ข้อ 6): ช่องในแท็บอื่นซ่อนอยู่ ต้องกดแท็บก่อน · จำแท็บล่าสุด
  await step('tabs 1012: AI settings — guidance field is reached via its tab, save button on top, last tab remembered', async () => {
    await page.evaluate(() => localStorage.removeItem('buddy.tab.ai-settings'));
    await page.goto(BASE + '/settings/ai');
    await page.getByRole('tab', { name: /การใช้งานเดือนนี้/ }).waitFor();
    if (await page.getByLabel('แนวทางการลงบัญชีของบริษัท').isVisible().catch(() => false)) throw new Error('guidance field shown before its tab is chosen');
    await page.getByRole('tab', { name: 'แนวทางการลงบัญชี', exact: true }).click();
    await page.getByLabel('แนวทางการลงบัญชีของบริษัท').waitFor();
    if (!(await page.locator('.page-head .actions button.primary', { hasText: 'บันทึก' }).count())) throw new Error('save button is not in the page head');
    await page.reload();
    await page.getByLabel('แนวทางการลงบัญชีของบริษัท').waitFor({ timeout: 10000 });
    await page.getByRole('tab', { name: /การใช้งานเดือนนี้/ }).click();
    await page.waitForSelector('[role=tabpanel]:not([hidden]) table.grid');
  });
  await step('tabs 1012: backup — users backup is reached via its tab', async () => {
    await page.goto(BASE + '/tools/backup');
    await page.getByRole('tab', { name: 'สำรองข้อมูล', exact: true }).click();
    await page.waitForSelector('#backup-now:visible');
    await page.getByRole('tab', { name: 'ทดสอบ / นำข้อมูลสำรองมาใช้', exact: true }).click();
    await page.getByLabel('แฟ้มข้อมูลสำรอง').waitFor();
    if (await page.locator('#backup-now').isVisible()) throw new Error('backup step still shown on the restore tab');
    if (await page.getByRole('tab', { name: 'ข้อมูลผู้ใช้งาน', exact: true }).count()) { await page.getByRole('tab', { name: 'ข้อมูลผู้ใช้งาน', exact: true }).click(); await page.getByLabel('แฟ้มสำรองผู้ใช้งาน').waitFor(); }
  });
  await step('tabs 1012: provider tenants — new tenant: empty required field on another tab → save jumps there (red dot)', async () => {
    const me = await (await page.request.get(BASE + '/api/v1/auth/me')).json();
    if (!me.user?.is_platform) return;
    await page.goto(BASE + '/admin/tenants');
    await page.getByRole('button', { name: /เพิ่มลูกค้า/ }).click();
    await page.waitForSelector('.modal [role=tablist]');
    await page.getByRole('tab', { name: /ข้อมูลลูกค้า/ }).click();
    await page.getByLabel('รหัสลูกค้า').fill('TABX'); await page.getByLabel('ชื่อลูกค้า').fill('ทดสอบแท็บ');
    await page.getByLabel('ลูกค้าข้อมูลตัวอย่าง (ทดลองใช้)').check();
    if (!(await page.locator('.modal [role=tab]:has(.tab-dot)', { hasText: 'ผู้ดูแลคนแรก' }).count())) throw new Error('no red dot on the first-admin tab');
    await page.keyboard.press('F9');
    await page.getByLabel('รหัสผู้ใช้').waitFor({ timeout: 5000 });   // พาไปแท็บผู้ดูแลคนแรก
    if ((await page.getByRole('tab', { name: /ผู้ดูแลคนแรก/ }).getAttribute('aria-selected')) !== 'true') throw new Error('save did not open the tab with the empty field');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const leave = page.getByRole('button', { name: /ไม่บันทึก — ทิ้งการแก้ไข/ }); if (await leave.count()) await leave.first().click();
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
  });
  // ---- เปลี่ยนรหัสลูกค้า (เจ้าของ 10/12/2569 · party-code-rename-1012) — บล็อกของงานนี้ ----
  await step('party code rename 1012: change a customer code from the edit dialog → documents show the new code · duplicate refused · rename back', async () => {
    const api = (u) => page.evaluate(async (x) => (await fetch(x)).json(), u);
    const linked = (c) => /^(M0\d{9}|C0\d{9}|SPC\d{9,10}|SPA-WALKIN|PF-.*|LV.+)$/i.test(c);
    const list = (await api('/api/v1/customers?open=1&limit=200')).rows.filter((c) => !linked(c.code));
    let cust = null, bill = null;
    for (const c of list) { const full = await api('/api/v1/customers/' + c.id); bill = (full.outstanding_bills ?? []).find((b) => b.doc_class === 'IV'); if (bill) { cust = c; break; } }
    if (!cust) throw new Error('no customer with an open sales invoice in the demo copy');
    const other = (await api('/api/v1/customers?limit=50')).rows.find((c) => c.id !== cust.id);
    const OLD = cust.code, NEW = ('RN' + Date.now().toString(36)).toUpperCase().slice(0, 20);
    const open = async (code) => {
      await page.goto(BASE + '/ar/customers');
      await page.locator('input[type=search]').fill(code);
      await page.locator('table.grid tbody tr.row-open', { hasText: code }).first().click({ timeout: 15000 });
      await page.waitForSelector('.modal .party-head input', { timeout: 15000 });
    };
    const rename = async (from, to) => {
      await open(from);
      await page.getByLabel('รหัสลูกค้า').fill(to);
      await page.locator('.modal .party-head', { hasText: `จะเปลี่ยนรหัส ${from} → ${to}` }).waitFor({ timeout: 5000 });
      if (!(await page.locator('.modal h2, .modal .modal-title, .modal header', { hasText: `แก้ไขลูกค้า ${from}` }).count())) throw new Error('dialog title should keep the old code ' + from);
      await page.keyboard.press('F9');
      await page.getByRole('button', { name: 'เปลี่ยนรหัสและบันทึก' }).click({ timeout: 5000 });
    };
    await rename(OLD, NEW);
    await page.waitForSelector('.modal', { state: 'detached', timeout: 10000 });
    if ((await api('/api/v1/customers/' + cust.id)).code !== NEW) throw new Error('code not changed');
    const doc = await api('/api/v1/sales-invoices/' + bill.header_id);
    if (doc.party_code !== NEW || doc.doc_no !== bill.doc_no) throw new Error(`invoice ${bill.doc_no} shows ${doc.party_code}, expected ${NEW}`);
    const bills2 = (await api('/api/v1/customers/' + cust.id)).outstanding_bills ?? [];
    if (!bills2.some((b) => b.header_id === bill.header_id && b.outstanding === bill.outstanding)) throw new Error('open bill changed after rename');
    await shot('party-code-rename-done');
    // รหัสซ้ำกับลูกค้ารายอื่น = ไม่ให้ บอกชื่อรายนั้น
    if (other) {
      const n0 = errors.length;   // 409 ที่ตั้งใจให้เกิด (รหัสซ้ำ) ไม่นับเป็นข้อผิดพลาดของหน้า
      await rename(NEW, other.code);
      await page.locator('.modal', { hasText: `ใช้กับลูกค้า` }).first().waitFor({ timeout: 8000 });
      await shot('party-code-rename-duplicate');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      const leave = page.getByRole('button', { name: /ไม่บันทึก — ทิ้งการแก้ไข/ }); if (await leave.count()) await leave.first().click();
      await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
      if ((await api('/api/v1/customers/' + cust.id)).code !== NEW) throw new Error('duplicate code was saved');
      for (let i = errors.length - 1; i >= n0; i--) if (/status of 409/.test(errors[i])) errors.splice(i, 1);
    }
    // คืนรหัสเดิม
    await rename(NEW, OLD);
    await page.waitForSelector('.modal', { state: 'detached', timeout: 10000 });
    if ((await api('/api/v1/sales-invoices/' + bill.header_id)).party_code !== OLD) throw new Error('rename back failed');
  });
  await step('planned menu', async () => { await page.goto(BASE + '/planned/SA.IV'); await page.waitForSelector('.notebox'); await shot('18-planned'); });
  await step('mobile', async () => { await page.setViewportSize({ width: 390, height: 844 }); await page.goto(await jvNew()); await page.waitForSelector('.lines'); await shot('19-mobile');
    const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 400) throw new Error('horizontal overflow ' + w); });
  console.log('new voucher', newNo);
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
