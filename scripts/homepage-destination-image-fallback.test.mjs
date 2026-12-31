import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.REMY_BASE_URL || 'http://127.0.0.1:4173';

test('destination image fallback hides failures both before and after settings initialize', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let releaseSettings;
    const settingsGate = new Promise(resolve => { releaseSettings = resolve; });
    const destinations = [
      { slug: 'cairo', name: 'Cairo', description: 'Pyramids and historic landmarks.', imageUrl: '', active: true, sortOrder: 1 },
      { slug: 'sharm', name: 'Sharm El Sheikh', description: 'Red Sea escapes and coastal adventures.', imageUrl: '', active: true, sortOrder: 2 },
      { slug: 'dahab', name: 'Dahab', description: 'Sea, mountains and desert experiences.', imageUrl: '', active: true, sortOrder: 3 }
    ];
    await page.route('**/api/site-settings/public', async route => {
      await settingsGate;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ settings: { destinations } }) });
    });
    await page.route('**/forced-destination-image-failure.png', route => route.abort());
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

    const earlyFailure = page.locator('.destination-card img[data-image-fallback="hide"]').nth(0);
    await earlyFailure.evaluate(image => {
      image.removeAttribute('srcset');
      image.loading = 'eager';
      image.src = '/forced-destination-image-failure.png';
    });
    await page.waitForFunction(() => {
      const image = document.querySelector('.destination-card img[data-image-fallback="hide"]');
      return image?.getAttribute('src')?.includes('forced-destination-image-failure.png') && image.complete && image.naturalWidth === 0;
    }, null, { timeout: 10000 });
    assert.equal(await earlyFailure.evaluate(image => image.hidden), false, 'the controlled failure must occur before settings release');

    releaseSettings();
    await page.waitForFunction(() => document.documentElement.dataset.destinationImageFallbackBound === 'true', { timeout: 10000 });
    await page.waitForFunction(() => {
      const image = document.querySelector('.destination-card img[data-image-fallback="hide"]');
      return image?.hidden === true;
    }, { timeout: 10000 });
    assert.equal(await earlyFailure.evaluate(image => image.hidden), true, 'a failure that happened before listener binding must be reconciled');

    const lateFailure = page.locator('.destination-card img[data-image-fallback="hide"]').nth(1);
    await lateFailure.evaluate(image => {
      image.removeAttribute('srcset');
      image.loading = 'eager';
      image.src = '/forced-destination-image-failure.png?late=1';
    });
    await page.waitForFunction(() => {
      const image = document.querySelectorAll('.destination-card img[data-image-fallback="hide"]')[1];
      return image?.complete && image.naturalWidth === 0 && image.hidden;
    }, null, { timeout: 10000 });
    assert.equal(await lateFailure.evaluate(image => image.hidden), true, 'future image errors must continue to be hidden');
  } finally {
    await browser.close();
  }
});
