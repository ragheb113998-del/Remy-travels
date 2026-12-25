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
// External requests remain excluded in CI by default. Set REMY_INCLUDE_EXTERNAL=1 for an opt-in live measurement.
const includeExternal = process.env.REMY_INCLUDE_EXTERNAL === '1';
const baseUrl = new URL(process.env.REMY_BASE_URL || 'http://127.0.0.1:4173');
if (!['http:', 'https:'].includes(baseUrl.protocol)) throw new Error('REMY_BASE_URL must use http or https');
const firstPartyOrigin = baseUrl.origin;
const budgets = { domContentLoadedMs: 8000, loadMs: 15000, transferBytes: 12 * 1024 * 1024 };

for (const browserName of browserNames) {
  const type = { chromium, firefox, webkit }[browserName];
  const browser = await type.launch({ headless: true });
  const targets = [...pages.map(path => ({ path, width: 1440, profile: 'desktop' })),
    ...pages.filter(path => mobileCritical.has(path)).map(path => ({ path, width: 390, profile: 'mobile' }))];
  for (const target of targets) {
    const context = await browser.newContext({ viewport: { width: target.width, height: 900 }, deviceScaleFactor: target.profile === 'mobile' ? 2 : 1 });
    const page = await context.newPage();
    let pageError = null;
    const responseMetadata = new Map();
    page.on('pageerror', error => { pageError ||= error.message; });
    page.on('response', response => {
      const headers = response.headers();
      responseMetadata.set(response.url(), {
        cacheControl: headers['cache-control'] || null,
        contentType: headers['content-type'] || null,
        contentLength: Number(headers['content-length']) || null
      });
    });
    // Keep deterministic first-party CI measurements by default. External requests are
    // opt-in so a live run can include CDN/image/video costs without making CI flaky.
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== firstPartyOrigin && !includeExternal) return route.abort();
      if (route.request().method() !== 'GET' && route.request().method() !== 'HEAD') return route.abort();
      return route.continue();
    });
    const started = Date.now();
    try {
      const targetUrl = new URL(target.path, baseUrl).toString();
      const response = await page.goto(targetUrl, { waitUntil: 'load', timeout: 20000 });
      await page.waitForTimeout(500);
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource');
        const paint = name => performance.getEntriesByName(name).find(x => x.entryType === 'paint')?.startTime ?? null;
        const rows = resources.map(item => ({
          url: item.name,
          origin: new URL(item.name).origin,
          type: item.initiatorType,
          durationMs: Math.round(item.duration),
          transferBytes: item.transferSize || 0,
          decodedBodyBytes: item.decodedBodySize || 0
        }));
        const sum = predicate => rows.filter(predicate).reduce((total, item) => total + item.transferBytes, 0);
        const firstParty = item => item.origin === location.origin;
        const image = item => item.type === 'img' || /\.(?:avif|gif|jpe?g|png|svg|webp)(?:$|[?#])/i.test(item.url);
        const video = item => item.type === 'video' || /\.(?:mp4|m4v|mov|webm)(?:$|[?#])/i.test(item.url);
        return {
          domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd || 0),
          loadMs: Math.round(nav?.loadEventEnd || 0),
          responseMs: Math.round(nav?.responseEnd || 0),
          transferBytes: rows.reduce((total, item) => total + item.transferBytes, nav?.transferSize || 0),
          firstPartyTransferBytes: sum(firstParty) + (nav?.transferSize || 0),
          thirdPartyTransferBytes: sum(item => !firstParty(item)),
          imageTransferBytes: sum(image),
          imageRequestCount: rows.filter(image).length,
          videoTransferBytes: sum(video),
          videoRequestCount: rows.filter(video).length,
          resourceCount: rows.length,
          resources: rows,
          fcpMs: paint('first-contentful-paint')
        };
      });
      metrics.resources = metrics.resources.map(item => ({ ...item, ...responseMetadata.get(item.url) }));
      metrics.largestResources = [...metrics.resources].sort((a, b) => b.transferBytes - a.transferBytes).slice(0, 15);
      const record = { browser: browserName, profile: target.profile, width: target.width, path: target.path, status: response?.status() ?? null, elapsedMs: Date.now() - started, ...metrics, budgetTransferBytes: metrics.firstPartyTransferBytes, pageError };
      results.push(record);
      if (!response || response.status() >= 400) failures.push({ ...record, issue: 'http-status' });
      if (pageError) failures.push({ ...record, issue: 'page-error' });
      for (const key of ['domContentLoadedMs', 'loadMs']) if (record[key] > budgets[key]) failures.push({ ...record, issue: 'performance-budget-' + key });
      if (record.budgetTransferBytes > budgets.transferBytes) failures.push({ ...record, issue: 'performance-budget-firstPartyTransferBytes' });
    } catch (error) {
      failures.push({ browser: browserName, profile: target.profile, path: target.path, issue: 'navigation-timeout-or-error', detail: error.message });
    } finally { await context.close(); }
  }
  await browser.close();
}
const summary = browserNames.map(browser => {
  const rows = results.filter(x => x.browser === browser);
  const sorted = key => rows.map(x => x[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  const percentile = (values, p) => values.length ? values[Math.min(values.length-1, Math.ceil(values.length*p)-1)] : null;
  return { browser, pagesTested: rows.length, p75DomContentLoadedMs: percentile(sorted('domContentLoadedMs'), .75), p75LoadMs: percentile(sorted('loadMs'), .75), p75TransferBytes: percentile(sorted('transferBytes'), .75) };
});
console.log(JSON.stringify({ measurementScope: includeExternal ? 'first-party and third-party resources' : 'first-party resources only', baseUrl: baseUrl.origin, firstPartyOrigin, includeExternal, budgets, pagesDiscovered: pages.length, summary, failures, results }, null, 2));
if (failures.length) process.exitCode = 1;
