import { chromium } from 'playwright';
import { readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const collect = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = join(dir, entry.name);
  if (entry.isDirectory()) return collect(full);
  return entry.isFile() && entry.name === 'index.html' ? [ '/' + relative(root, full).split(sep).join('/').replace(/index\.html$/, '') ] : [];
});
const pages = [
  '/',
  '/admin.html',
  '/booking-tracking.html',
  ...collect(join(root, 'tours')),
  ...collect(join(root, 'guides')),
].filter((value, index, all) => all.indexOf(value) === index);
const viewports = [320, 390, 768, 1024, 1440];
const browser = await chromium.launch({ headless: true });
const failures = [];
const totals = { pages: pages.length, viewports: viewports.length, checks: 0, horizontalOverflow: 0, offscreenControls: 0, missingHeadings: 0, missingTitles: 0, missingIdentityStyles: 0 };
const samples = [];

for (const width of viewports) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width <= 700, hasTouch: width <= 700 });
  page.on('pageerror', (error) => failures.push({ width, page: page.url(), issue: 'pageerror', detail: error.message }));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      const status = url.pathname === '/api/me' ? 401 : 200;
      const body = status === 401 ? { error: 'Authentication required' } : {};
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      return;
    }
    if (url.origin !== 'http://127.0.0.1:4173') {
      await route.abort();
      return;
    }
    await route.continue();
  });

  for (const path of pages) {
    totals.checks++;
    try {
      const response = await page.goto('http://127.0.0.1:4173' + path, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(100);
      const state = await page.evaluate(() => {
        const visible = (element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) !== 0 && rect.width > 0 && rect.height > 0;
        };
        const controls = [...document.querySelectorAll('a[href],button,[role="button"],input,select,textarea')].filter(visible).map((element) => {
          const rect = element.getBoundingClientRect();
          return { tag: element.tagName, text: (element.innerText || element.getAttribute('aria-label') || '').trim().slice(0, 55), left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width), height: Math.round(rect.height) };
        });
        const cardElements = [...document.querySelectorAll('.card[data-tour-slug],.tour-card,.guide-card')].filter(visible);
        const cards = cardElements.map((element) => {
          const rect = element.getBoundingClientRect();
          return { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width), height: Math.round(rect.height) };
        });
        return {
          title: document.title.trim(),
          h1: [...document.querySelectorAll('h1')].some(visible),
          lang: document.documentElement.lang,
          width: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          identity: [...document.styleSheets].some((sheet) => (sheet.href || '').includes('remy-identity.css')),
          controls: controls.filter((item) => item.left < -2 || item.right > innerWidth + 2),
          cardCount: cards.length,
          overlappingCards: cardElements.filter((element, index) => cardElements.slice(index + 1).some((other) => {
            if (element.parentElement !== other.parentElement) return false;
            const a = element.getBoundingClientRect();
            const b = other.getBoundingClientRect();
            return a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
          })).length,
        };
      });
      const issue = (name, detail) => failures.push({ width, page: path, issue: name, detail });
      if (!response || response.status() >= 400) issue('http', response?.status() ?? 'no response');
      if (!state.title) { totals.missingTitles++; issue('missing-title', 'Document title is empty'); }
      if (path !== '/admin.html' && !state.h1) { totals.missingHeadings++; issue('missing-h1', 'No visible H1'); }
      if (!state.identity) { totals.missingIdentityStyles++; issue('identity-css', 'REMY identity stylesheet was not detected'); }
      const overflow = Math.max(state.scrollWidth, state.bodyWidth) - width;
      if (overflow > 2) { totals.horizontalOverflow++; issue('horizontal-overflow', overflow + 'px'); }
      if (state.controls.length) { totals.offscreenControls++; issue('offscreen-controls', JSON.stringify(state.controls.slice(0, 4))); }
      if (state.overlappingCards) issue('overlapping-cards', state.overlappingCards + ' card intersections');
      if (samples.length < 24 && (width === 320 || width === 1440)) samples.push({ path, width, overflow, cards: state.cardCount, controlsOutside: state.controls.length });
    } catch (error) {
      issue('navigation-or-evaluation', error.message);
    }
  }
  await page.close();
}
await browser.close();
console.log(JSON.stringify({ totals, pages, viewports, failures, samples }, null, 2));
if (failures.length) process.exit(1);
