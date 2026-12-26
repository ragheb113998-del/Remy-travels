import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const baseUrl = process.env.REMY_LIVE_URL || 'https://remytravels.com';
const apiOrigin = process.env.REMY_API_ORIGIN || 'https://remytravels.com';
const outputDir = 'artifacts/responsive';
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
const captures = [];

for (const viewport of [
  { name: 'mobile-390', width: 390, height: 844, isMobile: true },
  { name: 'desktop-1440', width: 1440, height: 1000, isMobile: false }
]) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.isMobile ? 2 : 1,
    isMobile: viewport.isMobile,
    hasTouch: viewport.isMobile
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  // Exercise the exact source from this PR while reading the real, read-only
  // production gallery API and media. Fulfil locally to avoid browser CORS.
  await page.route('**/api/**', async (route) => {
    const requestUrl = new URL(route.request().url());
    const upstreamUrl = new URL(requestUrl.pathname + requestUrl.search, apiOrigin).toString();
    try {
      const upstream = await route.fetch({ url: upstreamUrl });
      await route.fulfill({ response: upstream });
    } catch (error) {
      console.error('Gallery API proxy failed:', upstreamUrl, error);
      await route.abort();
    }
  });

  try {
    const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (!response || response.status() >= 400) {
      throw new Error('Live homepage returned HTTP ' + (response?.status() ?? 'no response'));
    }

    const removedReviewGallery = await page.locator('[data-remy-gallery="review"]').count();
    if (removedReviewGallery) throw new Error('Review screenshot gallery should not be displayed on the public homepage');

    for (const category of ['memory']) {
      const section = page.locator('[data-remy-gallery="' + category + '"]');
      await section.waitFor({ state: 'attached' });
      await section.scrollIntoViewIfNeeded();
      await page.waitForFunction((name) => {
        const root = document.querySelector('[data-remy-gallery="' + name + '"]');
        return !!root && root.querySelectorAll('.remy-gallery-tile').length > 0;
      }, category, { timeout: 30000 });

      const tileCount = await section.locator('.remy-gallery-tile').count();
      const layout = await section.evaluate((root) => {
        const rect = root.getBoundingClientRect();
        const grid = root.querySelector('[data-gallery-grid]');
        const gridRect = grid.getBoundingClientRect();
        const tiles = [...root.querySelectorAll('.remy-gallery-tile')];
        const images = tiles.map((tile) => {
          const img = tile.querySelector('img');
          return {
            loaded: !!img && img.complete && img.naturalWidth > 0,
            width: img?.naturalWidth || 0,
            height: img?.naturalHeight || 0
          };
        });
        return {
          sectionWidth: rect.width,
          gridWidth: gridRect.width,
          scrollWidth: root.scrollWidth,
          clientWidth: root.clientWidth,
          columns: getComputedStyle(grid).gridTemplateColumns,
          tileCount: tiles.length,
          images
        };
      });

      if (!tileCount) throw new Error(category + ' gallery has no visible guest photos');
      const placeholderCount = await section.locator('.remy-gallery-loading').count();
      if (placeholderCount) throw new Error(category + ' gallery kept its loading placeholder after photos loaded');
      if (layout.scrollWidth > layout.clientWidth + 2) {
        throw new Error(category + ' gallery has horizontal overflow: ' + JSON.stringify(layout));
      }

      await section.locator('.remy-gallery-tile img').evaluateAll(async (images) => {
        images.forEach((img) => { img.loading = 'eager'; });
        await Promise.all(images.map((img) => img.decode().catch(() => null)));
        const failed = images.filter((img) => !img.complete || img.naturalWidth === 0);
        if (failed.length) throw new Error(failed.length + ' guest gallery images failed to load');
      });
      await page.waitForTimeout(350);

      const file = outputDir + '/guest-gallery-' + viewport.name + '-' + category + '.png';
      await section.screenshot({ path: file, animations: 'disabled' });

      // Exercise the real public lightbox without changing gallery data.
      const firstTile = section.locator('.remy-gallery-tile').first();
      await firstTile.click();
      const lightbox = section.locator('[data-gallery-lightbox]');
      await lightbox.waitFor({ state: 'visible' });
      const largeImage = lightbox.locator('[data-gallery-large]');
      await largeImage.evaluate(async (img) => {
        if (!img.complete || img.naturalWidth === 0) {
          await new Promise((resolve, reject) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', () => reject(new Error('Lightbox image failed to load')), { once: true });
          });
        }
        if (!img.naturalWidth) throw new Error('Lightbox image has no intrinsic dimensions');
      });
      const caption = lightbox.locator('[data-gallery-caption]');
      if (!(await caption.textContent()).includes('1 / ' + tileCount)) {
        throw new Error(category + ' lightbox initial caption is incorrect: ' + await caption.textContent());
      }
      if (tileCount > 1) {
        await lightbox.locator('[data-gallery-next]').click();
        if (!(await caption.textContent()).includes('2 / ' + tileCount)) {
          throw new Error(category + ' lightbox next control did not advance');
        }
        await page.keyboard.press('ArrowLeft');
        if (!(await caption.textContent()).includes('1 / ' + tileCount)) {
          throw new Error(category + ' lightbox keyboard navigation did not return to first photo');
        }
      }
      await page.keyboard.press('Escape');
      await lightbox.waitFor({ state: 'hidden' });
      await firstTile.evaluate((tile) => new Promise((resolve) => {
        const started = Date.now();
        const check = () => {
          if (document.activeElement === tile || Date.now() - started >= 2000) resolve();
          else window.setTimeout(check, 25);
        };
        check();
      }));
      const focusState = await firstTile.evaluate((tile) => ({
        restored: tile === document.activeElement,
        connected: tile.isConnected,
        activeTag: document.activeElement?.tagName || null,
        activeClass: document.activeElement?.className || null,
        tileTabIndex: tile.tabIndex,
        activeLabel: document.activeElement?.getAttribute('aria-label') || null
      }));
      if (!focusState.restored) {
        throw new Error(category + ' lightbox focus restoration failed: ' + JSON.stringify(focusState));
      }

      // If another page exists, verify that View more appends it; never mutate data.
      const more = section.locator('[data-gallery-more]');
      // The hidden attribute is the API's authoritative has_more signal.
      // CSS can override the browser's default [hidden] display rule, so
      // Playwright isVisible() alone may incorrectly treat a hidden button as available.
      const hasNextPage = await more.evaluate((button) => !button.hidden);
      if (hasNextPage) {
        const beforeMore = await section.locator('.remy-gallery-tile').count();
        await more.click();
        // Wait for the request handler to leave its loading state before
        // deciding whether the page was appended or the API returned an error.
        await page.waitForFunction((button) => {
          const element = document.querySelector(button);
          return !!element && element.textContent.trim() !== 'Loading…' && !element.disabled;
        }, '[data-remy-gallery="' + category + '"] [data-gallery-more]', { timeout: 30000 });
        const afterMore = await section.locator('.remy-gallery-tile').count();
        if (afterMore <= beforeMore) {
          throw new Error(category + ' View more did not append photos; button state: ' + await more.textContent());
        }
      }
      captures.push({ viewport: viewport.name, category, tileCount, file, columns: layout.columns, lightbox: 'passed', pagination: 'checked' });
    }
  } catch (error) {
    failures.push(viewport.name + ': ' + (error?.stack || error));
    await page.screenshot({
      path: outputDir + '/guest-gallery-' + viewport.name + '-failure.png',
      fullPage: true
    }).catch(() => {});
  } finally {
    await context.close();
  }
}

await browser.close();
console.log(JSON.stringify({ baseUrl, captures, failures }, null, 2));
if (failures.length) process.exit(1);
