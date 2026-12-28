import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const collect = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = join(dir, entry.name);
  return entry.isDirectory() ? collect(full) : entry.isFile() && entry.name.endsWith('.html') ? ['/' + relative(root, full).split(sep).join('/')] : [];
});
const pages = [...new Set(['/', '/admin.html', '/booking-tracking.html', ...collect(join(root, 'tours')), ...collect(join(root, 'guides'))])];
const browserNames = ['chromium'];
// Run the same route set at both desktop and phone widths; route-specific regressions
// otherwise remain invisible when only a tiny mobile subset is sampled.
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
    ...pages.map(path => ({ path, width: 390, profile: 'mobile' }))];
  for (const target of targets) {
    const context = await browser.newContext({ viewport: { width: target.width, height: 900 }, deviceScaleFactor: target.profile === 'mobile' ? 2 : 1 });
    const page = await context.newPage();
    let pageError = null;
    const failedRequests = [];
    const failedResponses = [];
    const responseMetadata = new Map();
    page.on('pageerror', error => { pageError ||= error.message; });
    page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText || 'request failed' }));
    await page.addInitScript(() => {
      const vitals = { lcpMs: null, cls: 0, layoutShiftCount: 0, shifts: [] };
      Object.defineProperty(window, '__remyAuditVitals', { value: vitals, configurable: false });
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (entry.startTime > 0) vitals.lcpMs = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {}
      const describeNode = node => {
        if (!(node instanceof Element)) return null;
        const parts = [];
        let current = node;
        while (current && current instanceof Element && parts.length < 4) {
          let part = current.tagName.toLowerCase();
          if (current.id) { part += '#' + CSS.escape(current.id); parts.unshift(part); break; }
          const classes = [...current.classList].slice(0, 2);
          if (classes.length) part += '.' + classes.map(value => CSS.escape(value)).join('.');
          const parent = current.parentElement;
          if (parent) {
            const siblings = [...parent.children].filter(item => item.tagName === current.tagName);
            if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(current) + 1) + ')';
          }
          parts.unshift(part);
          current = parent;
        }
        return parts.join(' > ');
      };
      const rect = value => value ? {
        x: Math.round(value.x), y: Math.round(value.y),
        width: Math.round(value.width), height: Math.round(value.height)
      } : null;
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput || !(entry.startTime >= 0)) continue;
            vitals.cls += entry.value;
            vitals.layoutShiftCount++;
            const sources = [];
            for (const source of (entry.sources || []).slice(0, 8)) {
              try {
                const node = source.node;
                sources.push({
                  selector: describeNode(node),
                  tag: node instanceof Element ? node.tagName.toLowerCase() : null,
                  id: node instanceof Element ? (node.id || null) : null,
                  className: node instanceof Element ? String(node.className?.baseVal ?? node.className ?? '').slice(0, 160) : null,
                  previousRect: rect(source.previousRect),
                  currentRect: rect(source.currentRect)
                });
              } catch { sources.push({ selector: null, unavailable: true }); }
            }
            vitals.shifts.push({
              value: Number(entry.value.toFixed(5)),
              startTime: Math.round(entry.startTime),
              sources
            });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    page.on('response', response => {
      if (response.status() >= 400) failedResponses.push({ url: response.url(), status: response.status() });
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
      // Trigger below-the-fold lazy media, allow fonts and image decodes to settle,
      // then return to the top before taking the final resource/vitals snapshot.
      // Capture page-load CLS before synthetic scrolling. The scroll pass below is
      // intentionally retained to exercise lazy media, but its reveal/scroll shifts
      // are reported separately so they cannot inflate the Core Web Vitals CLS value.
      const initialVitals = await page.evaluate(async () => {
        const bounded = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(resolve, ms))]);
        await bounded(document.fonts?.ready || Promise.resolve(), 1800);
        await new Promise(resolve => setTimeout(resolve, 180));
        const vitals = window.__remyAuditVitals || {};
        const cutoff = performance.now();
        const shifts = (vitals.shifts || []).filter(entry => entry.startTime <= cutoff);
        return {
          cutoff,
          cls: Number(shifts.reduce((total, entry) => total + entry.value, 0).toFixed(4)),
          layoutShiftCount: shifts.length,
          layoutShifts: shifts.sort((a, b) => b.value - a.value).slice(0, 12)
        };
      });
      await page.evaluate(async () => {
        const bounded = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(resolve, ms))]);
        const step = Math.max(400, Math.floor(innerHeight * 0.8));
        const maxY = Math.max(0, document.documentElement.scrollHeight - innerHeight);
        for (let y = 0; y <= maxY; y += step) {
          scrollTo(0, y);
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        scrollTo(0, maxY);
        await new Promise(resolve => setTimeout(resolve, 180));
        const images = [...document.images].filter(img => img.loading !== 'lazy' || img.getBoundingClientRect().top < innerHeight * 2);
        await bounded(Promise.all(images.map(img => img.decode?.().catch(() => {}) || Promise.resolve())), 2200);
        scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 180));
      });
      const metrics = await page.evaluate(initialVitals => {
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
          fcpMs: paint('first-contentful-paint'),
          lcpMs: window.__remyAuditVitals?.lcpMs ?? null,
          cls: initialVitals.cls,
          layoutShiftCount: initialVitals.layoutShiftCount,
          layoutShifts: initialVitals.layoutShifts,
          postScrollCls: Number(((window.__remyAuditVitals?.shifts ?? [])
            .filter(entry => entry.startTime > initialVitals.cutoff)
            .reduce((total, entry) => total + entry.value, 0)).toFixed(4)),
          postScrollLayoutShiftCount: (window.__remyAuditVitals?.shifts ?? [])
            .filter(entry => entry.startTime > initialVitals.cutoff).length,
          postScrollLayoutShifts: (window.__remyAuditVitals?.shifts ?? [])
            .filter(entry => entry.startTime > initialVitals.cutoff)
            .sort((a, b) => b.value - a.value).slice(0, 12),
          viewportHeight: innerHeight,
          documentHeight: document.documentElement.scrollHeight,
          imageCount: document.images.length,
          incompleteImageCount: [...document.images].filter(img => !img.complete || img.naturalWidth === 0).length,
          images: [...document.images].map(img => {
            const src = img.currentSrc || img.src || '';
            let origin = null;
            try { origin = new URL(src, location.href).origin; } catch {}
            const rect = img.getBoundingClientRect();
            return {
              src, origin, firstParty: origin === location.origin,
              complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight,
              loading: img.loading, alt: img.alt || null,
              rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
            };
          })
        };
      }, initialVitals);
      metrics.resources = metrics.resources.map(item => ({ ...item, ...responseMetadata.get(item.url) }));
      metrics.largestResources = [...metrics.resources].sort((a, b) => b.transferBytes - a.transferBytes).slice(0, 15);
      const imageFailures = metrics.images.filter(img => !img.complete || img.naturalWidth === 0).map(img => {
        const responseFailure = failedResponses.find(item => item.url === img.src);
        const requestFailure = failedRequests.find(item => item.url === img.src);
        return { ...img, failureReason: responseFailure ? 'http-' + responseFailure.status : requestFailure?.error || (img.complete ? 'image-decode-or-load-failed' : 'image-not-complete') };
      });
      const record = { browser: browserName, profile: target.profile, width: target.width, path: target.path, status: response?.status() ?? null, elapsedMs: Date.now() - started, ...metrics, imageFailures, failedResponses, budgetTransferBytes: metrics.firstPartyTransferBytes, pageError, failedRequests };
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
const summary = browserNames.flatMap(browser => ['desktop','mobile'].map(profile => {
  const rows = results.filter(x => x.browser === browser && x.profile === profile);
  const sorted = key => rows.map(x => x[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  const percentile = (values, p) => values.length ? values[Math.min(values.length-1, Math.ceil(values.length*p)-1)] : null;
  return { browser, profile, pagesTested: rows.length, p75DomContentLoadedMs: percentile(sorted('domContentLoadedMs'), .75), p75LoadMs: percentile(sorted('loadMs'), .75), p75FcpMs: percentile(sorted('fcpMs'), .75), p75LcpMs: percentile(sorted('lcpMs'), .75), p75Cls: percentile(sorted('cls'), .75), p75TransferBytes: percentile(sorted('transferBytes'), .75), incompleteImages: rows.reduce((n, row) => n + row.incompleteImageCount, 0) };
}));
const report = { measurementScope: includeExternal ? 'first-party and third-party resources' : 'first-party resources only', baseUrl: baseUrl.origin, firstPartyOrigin, includeExternal, budgets, pagesDiscovered: pages.length, summary, failures, results };
mkdirSync(join(root, 'artifacts', 'performance'), { recursive: true });
writeFileSync(join(root, 'artifacts', 'performance', 'performance-audit.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;
