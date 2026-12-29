import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.REMY_BASE_URL || 'http://127.0.0.1:4173';

test('homepage destination settings preserve existing card and image nodes', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let releaseSettings;
    const settingsGate = new Promise(resolve => { releaseSettings = resolve; });
    const destinations = [
      { slug: 'cairo', name: 'Cairo', description: 'Pyramids, museums and the capital’s historic landmarks.', imageUrl: '/assets/remy-sinai-hero.webp', active: true, sortOrder: 2 },
      { slug: 'sharm', name: 'Sharm El Sheikh', description: 'Red Sea escapes, boat trips and coastal adventures.', imageUrl: '', active: true, sortOrder: 1 },
      { slug: 'dahab', name: 'Dahab', description: 'Sea, mountains, desert safaris and local experiences.', imageUrl: '', active: true, sortOrder: 3 },
      { slug: 'hurghada', name: 'Hurghada', description: 'Red Sea islands, snorkeling and seaside experiences.', imageUrl: '', active: true, sortOrder: 4 },
      { slug: 'st-catherine', name: 'St. Catherine', description: 'Mount Sinai, historic sites and mountain journeys.', imageUrl: '', active: true, sortOrder: 5 },
      { slug: 'north-coast', name: 'North Coast', description: 'Mediterranean beaches and summer escapes.', imageUrl: '', active: true, sortOrder: 6 },
      { slug: 'jordan', name: 'Jordan', description: 'Petra, Wadi Rum and journeys across Jordan.', imageUrl: '', active: true, sortOrder: 7 },
      { slug: 'jerusalem', name: 'Jerusalem', description: 'Historic and cultural journeys, subject to travel requirements.', imageUrl: '', active: true, sortOrder: 8 },
      { slug: 'lebanon', name: 'Lebanon', description: 'Discover Lebanon’s cities, coast and mountain landscapes.', imageUrl: '', active: true, sortOrder: 9 },
      { slug: 'tour-packages', name: 'Tour Packages', description: 'Curated multi-day and combined travel packages across destinations.', imageUrl: '', active: true, sortOrder: 10 }
    ];
    await page.route('**/api/site-settings/public', async route => {
      await settingsGate;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ settings: { destinations } }) });
    });
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.category-hub .category-grid > .destination-card'));
      window.__remyDestinationBefore = cards.map(card => {
        const path = new URL(card.href).pathname;
        const slug = card.dataset.destination || path.match(/^\/destinations\/([^/]+)\/?$/)?.[1] || '';
        const image = card.querySelector('img');
        return { slug, card, image, src: image?.getAttribute('src') || '' };
      });
    });
    releaseSettings();
    await page.waitForFunction(() => {
      const grid = document.querySelector('.category-hub .category-grid');
      return grid?.querySelectorAll(':scope > .destination-card[data-service-interest]').length === 3;
    }, { timeout: 10000 });
    const result = await page.evaluate(() => {
      const grid = document.querySelector('.category-hub .category-grid');
      const before = window.__remyDestinationBefore;
      const cards = Array.from(grid.querySelectorAll(':scope > .destination-card'));
      const after = new Map(cards.map(card => [card.dataset.destination, card]));
      return {
        count: cards.length,
        order: cards.slice(0, 2).map(card => card.dataset.destination),
        services: cards.filter(card => card.hasAttribute('data-service-interest')).length,
        preserved: before.map(entry => {
          const card = after.get(entry.slug);
          const image = card?.querySelector('img');
          return {
            slug: entry.slug,
            cardSame: card === entry.card,
            imageSame: image === entry.image,
            connected: entry.card.isConnected && entry.image?.isConnected,
            srcBefore: entry.src,
            srcAfter: image?.getAttribute('src') || ''
          };
        })
      };
    });
    assert.equal(result.count, 13, 'all ten destinations and three service cards should be present');
    assert.equal(result.services, 3, 'the three service cards should be added without rebuilding destination cards');
    assert.deepEqual(result.order, ['sharm', 'cairo'], 'admin sort order should be applied');
    assert.ok(result.preserved.every(entry => entry.cardSame && entry.imageSame && entry.connected), 'existing destination card and image nodes should be retained');
    for (const entry of result.preserved) {
      if (entry.slug === 'cairo') assert.equal(entry.srcAfter, '/assets/remy-sinai-hero.webp', 'admin image override should update the existing image');
      else assert.equal(entry.srcAfter, entry.srcBefore, entry.slug + ' fallback image should not be requested again');
    }
  } finally {
    await browser.close();
  }
});
