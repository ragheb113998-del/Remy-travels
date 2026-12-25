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
  assert.equal((html.match(/class="destination-card"/g) || []).length, 10);
});
