import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('mobile destination cards keep every label visible above the image overlay', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('assets/remy-final-identity.css', 'utf8');
  assert.match(css, /\.category-hub \.destination-card\{[\s\S]*?position:relative!important;[\s\S]*?isolation:isolate!important/);
  assert.match(css, /\.category-hub \.destination-card>img\{[\s\S]*?z-index:0!important/);
  assert.match(css, /\.category-hub \.destination-card:after\{[\s\S]*?z-index:1!important/);
  assert.match(css, /\.category-hub \.destination-card>span\{[\s\S]*?z-index:2!important/);
  assert.match(css, /\.category-hub \.destination-card:nth-child\(6\)[\s\S]*?linear-gradient/);
  assert.match(css, /\.category-hub \.destination-card:nth-child\(7\)[\s\S]*?linear-gradient/);
  assert.match(html, /@media\(max-width:430px\)\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/);
  assert.equal((html.match(/class="destination-card"/g) || []).length, 10); // static fallback destinations; service cards are appended from saved settings.
  assert.match(html, /slice\(0,13\)/);
  assert.match(html, /pathname\.match\(\/\^\\\/destinations\\\/\(\[\^\/\]\+\)\\\/?\$\/\)/);
  for (const slug of ['hotel-booking','intercity-transfers','airport-transfers']) assert.match(html, new RegExp("slug:'"+slug+"'"));
  assert.match(html, /if\(destinationGrid&&!destinationGrid\.dataset\.serviceCardHandler\)/);
  assert.match(html, /data-service-interest/);
  assert.match(html, /Hotel &amp; accommodation booking/);
  assert.match(html, /Intercity transfer \/ limousine/);
  assert.match(html, /Airport transfer/);
  assert.match(fs.readFileSync('admin.html', 'utf8'), /destinations\.filter\(d=>d\.kind!==\'service\'\)/);
  assert.match(fs.readFileSync('admin.html', 'utf8'), /Manage up to 13 cards/);
  assert.match(html, /For accommodation requests, please enter a WhatsApp number in international format/);
  assert.match(html, /flight number, arrival \/ departure time and destination/);

  const destinationMarkup = html.match(/<div class="destination-grid category-grid"[\\s\\S]*?<\\/div>/)?.[0] || '';
  assert.ok(destinationMarkup, 'homepage destination grid exists');
  assert.equal((destinationMarkup.match(/class="destination-card"/g) || []).length, 10);
  assert.equal((destinationMarkup.match(/<img\\b/g) || []).length, 9, 'all photo-led destination cards have explicit image sources');
  assert.doesNotMatch(destinationMarkup, /Special:FilePath/);
  for (const slug of ['north-coast','jordan','jerusalem','lebanon']) {
    const card = destinationMarkup.match(new RegExp('<a class="destination-card" href="/destinations/' + slug + '/">[\\s\\S]*?<\\/a>'))?.[0] || '';
    assert.match(card, /<img[^>]+src="https:\\/\\/images\\.pexels\\.com\\//, slug + ' has a direct photo source');
    assert.match(card, /alt="[^"]+"/, slug + ' image has descriptive alt text');
  }
});
