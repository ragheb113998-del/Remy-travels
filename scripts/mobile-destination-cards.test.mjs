import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('mobile destination cards keep every label visible above the image overlay', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /\.category-grid\.destination-grid>\.destination-card>span\{[\s\S]*?position:relative!important;z-index:1!important;display:block!important/);
  assert.match(html, /\.category-grid\.destination-grid>\.destination-card>img\{[\s\S]*?z-index:-2!important/);
  assert.match(html, /\.category-grid\.destination-grid>\.destination-card:after\{[\s\S]*?z-index:-1!important/);
  assert.match(html, /\.category-grid\.destination-grid \.destination-title\{[\s\S]*?visibility:visible!important|\.category-grid\.destination-grid \.destination-title\{[\s\S]*?color:#fff!important/);
  assert.match(html, /@media\(max-width:430px\)\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/);
  assert.equal((html.match(/class="destination-card"/g) || []).length, 10); // static fallback destinations; service cards are appended from saved settings.
  assert.match(html, /slice\(0,13\)/);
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
});
