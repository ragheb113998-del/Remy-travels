import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const sitemap = read('sitemap.xml');
const tourDirs = readdirSync(new URL('tours/', root), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .filter(slug => {
    try { readFileSync(new URL(`tours/${slug}/index.html`, root)); return true; }
    catch { return false; }
  });

test('sitemap lists every public tour detail page exactly once on the canonical host', () => {
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(new Set(urls).size, urls.length, 'sitemap URLs must be unique');
  for (const slug of tourDirs) {
    const expected = `https://remytravels.com/tours/${slug}/`;
    assert.equal(urls.filter(url => url === expected).length, 1, `${slug} must appear once`);
  }
  assert.ok(urls.every(url => url.startsWith('https://remytravels.com/')), 'all sitemap URLs must use the canonical host');
});

test('all tour sitemap entries have valid last-modified dates', () => {
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?<loc>https:\/\/remytravels\.com\/tours\/[^<]+<\/loc>[\s\S]*?)<\/url>/g)];
  assert.equal(entries.length, tourDirs.length, 'every tour page must have a sitemap entry');
  for (const entry of entries) {
    const match = entry[1].match(/<lastmod>([^<]+)<\/lastmod>/);
    assert.ok(match, 'each tour URL must include lastmod');
    assert.match(match[1], /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('AI discovery compatibility files remain aligned', () => {
  assert.equal(read('.well-known/ai-catalog.json'), read('.well-known/ard.json'));
  assert.match(read('robots.txt'), /Agentmap: https:\/\/remytravels\.com\/\.well-known\/ai-catalog\.json/);
  const guide = read('llms.txt');
  assert.match(guide, /https:\/\/remytravels\.com\/\.well-known\/ai-catalog\.json/);
  assert.match(guide, /https:\/\/remytravels\.com\/\.well-known\/ard\.json/);
  const discovery = JSON.parse(read('.well-known/ai-catalog.json'));
  const urls = discovery.entries.map(entry => entry.url);
  assert.ok(urls.includes('https://remytravels.com/llms.txt'));
  assert.ok(urls.includes('https://remytravels.com/tour-catalog.json'));
  assert.ok(urls.includes('https://remytravels.com/destinations/'));
  assert.equal(new Set(discovery.entries.map(entry => entry.identifier)).size, discovery.entries.length, 'discovery identifiers must be unique');
  for (const slug of ['cairo', 'dahab', 'hurghada', 'jerusalem', 'jordan', 'lebanon', 'north-coast', 'sharm', 'st-catherine', 'tour-packages']) {
    assert.match(guide, new RegExp(`https://remytravels\\.com/destinations/${slug}/`), `${slug} destination must be discoverable in llms.txt`);
  }
});
