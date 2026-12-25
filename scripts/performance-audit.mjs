import { chromium, firefox, webkit } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const collect = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = join(dir, entry.name);
  return entry.isDirectory() ? collect(full) : entry.isFile() && entry.name.endsWith('.html') ? ['/' + relative(root, full).split(sep).join('/')] : [];
});
const pages = [...new Set(['/', '/admin.html', '/booking-tracking.html', ...collect(join(root, 'tours')), ...collect(join(root, 'guides'))])];
const browserNames = ['chromium'];
const mobileCritical = new Set(['/', '/guides/', '/guides/blue-hole-abu-galum/', '/tours/blue/', '/booking-tracking.html', '/admin.html']);
const results = [], failures = [];
const budgets = { domContentLoadedMs: 8000, loadMs: 15000, fcpMs: 3000, lcpMs: 5000, transferBytes: 12 * 1024 * 1024, cls: 0.25 };

for (const browserName of browserNames) {
  const type = { chromium, firefox, webkit }[browserName];
  const browser = await type.launch({ headless: true });
  const targets = [...pages.map(path => ({ path, width: 1440, profile: 'desktop' })),
    ...pages.filter(path => mobileCritical.has(path)).map(path => ({ path, width: 390, profile: 'mobile' }))];
  for (const target of targets) {
    const context = await browser.newContext({ viewport: { width: target.width, height: 900 }, deviceScaleFactor: target.profile === 'mobile' ? 2 : 1 });
    const page = await context.newPage();
    let pageError = null;
    page.on('pageerror', error => { pageError ||= error.message; });
    await page.addInitScript(() => {
      window.__REMY_WEB_VITALS = { lcpMs: null, cls: 0 };
      try {
        new PerformanceObserver(list => {
          const entries = list.getEntries();
          if (entries.length) window.__REMY_WEB_VITALS.lcpMs = Math.round(entries[entries.length - 1].startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {}
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__REMY_WEB_VITALS.cls += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    // Measure the deployed site's own static assets consistently; abort third-party requests
    // so external image/font/CDN availability cannot stall the local performance audit.
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
      return route.continue();
    });
    const started = Date.now();
    try {
      const response = await page.goto('http://127.0.0.1:4173' + target.path, { waitUntil: 'load', timeout: 12000 });
      // Give lazy same-origin images and delayed layout changes time to settle before sampling LCP/CLS.
      await page.waitForTimeout(1200);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource');
        const paint = name => performance.getEntriesByName(name).find(x => x.entryType === 'paint')?.startTime ?? null;
        return {
          domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd || 0),
          loadMs: Math.round(nav?.loadEventEnd || 0),
          responseMs: Math.round(nav?.responseEnd || 0),
          transferBytes: resources.reduce((sum, item) => sum + (item.transferSize || 0), nav?.transferSize || 0),
          resourceCount: resources.length,
          fcpMs: paint('first-contentful-paint'),
          lcpMs: window.__REMY_WEB_VITALS?.lcpMs ?? null,
          cls: Number((window.__REMY_WEB_VITALS?.cls ?? 0).toFixed(4))
        };
      });
      const record = { browser: browserName, profile: target.profile, width: target.width, path: target.path, status: response?.status() ?? null, elapsedMs: Date.now() - started, ...metrics, pageError };
      results.push(record);
      if (!response || response.status() >= 400) failures.push({ ...record, issue: 'http-status' });
      if (pageError) failures.push({ ...record, issue: 'page-error' });
      for (const key of ['domContentLoadedMs', 'loadMs', 'fcpMs', 'lcpMs', 'transferBytes', 'cls']) {
        if (Number.isFinite(record[key]) && record[key] > budgets[key]) failures.push({ ...record, issue: 'performance-budget-' + key });
      }
    } catch (error) {
      failures.push({ browser: browserName, profile: target.profile, path: target.path, issue: 'navigation-timeout-or-error', detail: error.message });
    } finally { await context.close(); }
  }
  await browser.close();
}
const summary = [...new Set(results.map(x => x.browser + ':' + x.profile))].map(group => {
  const [browser, profile] = group.split(':');
  const rows = results.filter(x => x.browser === browser && x.profile === profile);
  const sorted = key => rows.map(x => x[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  const percentile = (values, p) => values.length ? values[Math.min(values.length-1, Math.ceil(values.length*p)-1)] : null;
  return { browser, profile, pagesTested: rows.length, p75DomContentLoadedMs: percentile(sorted('domContentLoadedMs'), .75), p75LoadMs: percentile(sorted('loadMs'), .75), p75FcpMs: percentile(sorted('fcpMs'), .75), p75LcpMs: percentile(sorted('lcpMs'), .75), p75Cls: percentile(sorted('cls'), .75), p75TransferBytes: percentile(sorted('transferBytes'), .75) };
});
console.log(JSON.stringify({ measurementScope: 'same-origin site assets only; third-party requests are intentionally excluded', budgets, pagesDiscovered: pages.length, summary, failures, results }, null, 2));
if (failures.length) process.exitCode = 1;
