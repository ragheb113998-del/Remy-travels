import { chromium } from 'playwright';

const base = process.env.REMY_PRODUCTION_URL || 'https://remy-travels.pages.dev';
const browser = await chromium.launch({ headless: true });
const failures = [];
const report = [];

async function checkPage(path, selector) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const consoleErrors = [];
  let fxResponse = null;
  page.on('pageerror', error => consoleErrors.push(error.message));
  page.on('console', message => {
    const text = message.text();
    // Chromium reports optional third-party/resource HTTP failures as console errors.
    // Critical currency failures are checked explicitly below via the exchange-rate
    // response, loaded script, rate value and rendered EGP labels.
    if (message.type() === 'error' && !text.includes('net::ERR') && !text.startsWith('Failed to load resource:')) {
      consoleErrors.push(text);
    }
  });
  page.on('response', async response => {
    if (new URL(response.url()).pathname === '/api/exchange-rate') {
      try { fxResponse = { status: response.status(), body: await response.json() }; }
      catch { fxResponse = { status: response.status(), body: null }; }
    }
  });
  const response = await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 30000 });
  if (!response || response.status() >= 400) failures.push(path + ': page HTTP ' + (response?.status() || 'no response'));
  await page.waitForFunction(() => window.REMY_EUR_EGP_RATE > 0 || document.querySelector('.remy-egp-equivalent'), { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const state = await page.evaluate((priceSelector) => {
    const prices = [...document.querySelectorAll(priceSelector)];
    return {
      title: document.title,
      currencyScript: [...document.scripts].some(s => (s.src || '').includes('/assets/remy-currency.js')) ||
        performance.getEntriesByType('resource').some(r => r.name.includes('/assets/remy-currency.js')),
      rate: window.REMY_EUR_EGP_RATE || null,
      equivalents: [...document.querySelectorAll('.remy-egp-equivalent')].map(el => ({
        text: el.textContent.trim(),
        visible: !!(el.getClientRects().length && getComputedStyle(el).display !== 'none' &&
          getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0)
      })),
      prices: prices.map(el => {
        const style = getComputedStyle(el);
        const visible = !!(el.getClientRects().length && style.display !== 'none' &&
          style.visibility !== 'hidden' && Number(style.opacity) > 0);
        const equivalent = el.querySelector('.remy-egp-equivalent');
        const equivalentStyle = equivalent ? getComputedStyle(equivalent) : null;
        const hasVisibleEgp = !!(equivalent && equivalent.getClientRects().length &&
          equivalentStyle.display !== 'none' && equivalentStyle.visibility !== 'hidden' &&
          Number(equivalentStyle.opacity) > 0);
        return { text: el.textContent.trim(), visible, hasEgp: !!equivalent, hasVisibleEgp };
      }),
      fxAttribution: !!document.querySelector('#remy-fx-attribution')
    };
  }, selector);
  // Hidden responsive/alternate card templates are not customer-facing prices.
  // Validate only rendered price elements and require their EGP equivalent to be visible.
  const euroPrices = state.prices.filter(p => p.visible && /€\s*\d|\d[\d,.]*\s*EUR/i.test(p.text));
  const converted = euroPrices.filter(p => p.hasVisibleEgp);
  if (!fxResponse || fxResponse.status !== 200 || !(Number(fxResponse.body?.rate) > 0)) failures.push(path + ': live /api/exchange-rate did not return a valid 200 response: ' + JSON.stringify(fxResponse));
  if (!state.currencyScript) failures.push(path + ': currency display script was not loaded');
  if (!state.rate) failures.push(path + ': window.REMY_EUR_EGP_RATE was not set');
  if (euroPrices.length && converted.length < euroPrices.length) failures.push(path + ': only ' + converted.length + '/' + euroPrices.length + ' visible EUR prices show a visible EGP equivalent');
  if (state.equivalents.some(x => x.visible && !/^≈?\s*EGP\s*[\d,.]+/.test(x.text))) failures.push(path + ': a visible EGP equivalent is malformed');
  if (consoleErrors.length) failures.push(path + ': browser console errors: ' + consoleErrors.join(' | '));
  report.push({ path, httpStatus: response?.status(), fxStatus: fxResponse?.status, fxRate: state.rate, euroPriceCount: euroPrices.length, convertedPriceCount: converted.length, equivalents: state.equivalents, attribution: state.fxAttribution, currencyScript: state.currencyScript, consoleErrors });
  await page.close();
}

await checkPage('/', '.card .price');
await checkPage('/tours/blue/', '.hero .price');
await checkPage('/tours/white/', '.hero .price');
await browser.close();
console.log(JSON.stringify({ base, report, failures }, null, 2));
if (failures.length) process.exit(1);
