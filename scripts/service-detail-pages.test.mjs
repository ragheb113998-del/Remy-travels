import { chromium } from 'playwright';

const base = process.env.REMY_BASE_URL || 'http://127.0.0.1:4173';
const cases = [
  { path: '/tours/hotel/', type: 'hotel', fields: { name: 'CI Hotel Guest', contact: '+201554185751', first: '2027-02-10', second: '2027-02-13', area: 'Dahab', guests: '2', notes: 'QA hotel request' }, expected: p => p.details?.checkIn === '2027-02-10' && p.details?.checkOut === '2027-02-13' && p.details?.preferredArea === 'Dahab' },
  { path: '/tours/airport/', type: 'airport', fields: { name: 'CI Airport Guest', contact: 'ci-airport@example.com', first: 'Sharm El Sheikh Airport', second: 'Dahab / MS123', date: '2027-02-10', guests: '2', notes: 'QA airport request' }, expected: p => p.details?.pickupOrRoute === 'Sharm El Sheikh Airport' && p.details?.destinationOrFlight === 'Dahab / MS123' },
  { path: '/services/limousine/', type: 'transfer', fields: { name: 'CI Transfer Guest', contact: 'ci-transfer@example.com', pickup: 'Dahab', destination: 'Sharm El Sheikh', date: '2027-02-10', guests: '3', notes: 'QA transfer request' }, expected: p => p.details?.pickup === 'Dahab' && p.details?.destination === 'Sharm El Sheikh' }
];
const errors = [];
const browser = await chromium.launch({ headless: true });
for (const width of [320, 390, 768, 1440]) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width <= 700, hasTouch: width <= 700 });
  const page = await context.newPage();
  let captured = null;
  await page.route('**/api/service-requests', async route => {
    if (route.request().method() === 'POST') captured = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, requestCode: 'RS-QA-SERVICE-REQUEST' }) });
  });
  for (const item of cases) {
    captured = null;
    try {
      const response = await page.goto(base + item.path, { waitUntil: 'domcontentloaded', timeout: 15000 });
      if (!response?.ok()) errors.push(width + 'px ' + item.path + ' returned HTTP ' + response?.status());
      const form = page.locator('[data-remy-service-form="' + item.type + '"], #limousine-request').first();
      await form.waitFor({ state: 'visible', timeout: 5000 });
      for (const [name, value] of Object.entries(item.fields)) await form.locator('[name="' + name + '"]').fill(value);
      const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth, formWidth: document.querySelector('[data-remy-service-form],#limousine-request')?.getBoundingClientRect().width }));
      if (layout.overflow) errors.push(width + 'px ' + item.path + ' has horizontal overflow');
      if (!layout.formWidth || layout.formWidth > width + 1) errors.push(width + 'px ' + item.path + ' form exceeds viewport: ' + JSON.stringify(layout));
      await form.locator('button[type="submit"]').click();
      await page.waitForFunction(() => /request has been received|request received|reference/i.test(document.querySelector('[role="status"]')?.textContent || ''), { timeout: 7000 }).catch(() => errors.push(width + 'px ' + item.path + ' did not show request confirmation'));
      if (!captured || captured.requestType !== item.type || captured.name !== item.fields.name || !item.expected(captured)) errors.push(width + 'px ' + item.path + ' request payload mismatch: ' + JSON.stringify(captured));
      const status = await form.locator('[role="status"]').textContent().catch(() => '');
      if (!status?.includes('RS-QA-SERVICE-REQUEST')) errors.push(width + 'px ' + item.path + ' confirmation reference missing: ' + status);
    } catch (error) { errors.push(width + 'px ' + item.path + ': ' + error.message); }
  }
  await context.close();
}
await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('Service detail pages passed at 320, 390, 768 and 1440px: hotel, airport transfer and limousine forms, payloads, confirmations and horizontal-overflow checks.');
