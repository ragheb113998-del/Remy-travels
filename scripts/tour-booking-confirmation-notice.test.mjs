import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const toursRoot = new URL('../tours/', import.meta.url);
const tourDirs = readdirSync(toursRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name);
const pages = tourDirs
  .map(slug => ({ slug, path: new URL(`../tours/${slug}/index.html`, import.meta.url) }))
  .filter(page => {
    try { readFileSync(page.path, 'utf8'); return true; }
    catch { return false; }
  });

test('every tour detail page explains that requests require written confirmation', () => {
  assert.ok(pages.length >= 50, `Expected at least 50 tour pages, found ${pages.length}`);
  for (const page of pages) {
    const html = readFileSync(page.path, 'utf8');
    assert.match(html, /remy-hybrid-identity\.css\?v=5/, `${page.slug} must load the shared booking notice styles`);
    const matches = html.match(/class="remy-booking-confirmation-note"/g) || [];
    assert.equal(matches.length, 1, `${page.slug} must contain exactly one booking confirmation notice`);
    const heroEnd = html.indexOf('</section>', html.indexOf('class="hero"'));
    const noteStart = html.indexOf('class="remy-booking-confirmation-note"');
    const contentStart = html.search(/<section\b[^>]*class=["'][^"']*\bcontent\b/i);
    assert.ok(heroEnd >= 0 && noteStart > heroEnd && contentStart > noteStart, `${page.slug} notice must sit between hero and content`);
    const note = html.slice(noteStart, html.indexOf('</aside>', noteStart));
    assert.match(note, /Written confirmation before commitment/);
    assert.match(note, /does not confirm a booking/);
  }
});
