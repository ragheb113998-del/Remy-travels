import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bodyClose = html.indexOf('</body>');
const htmlClose = html.indexOf('</html>');

test('homepage closes the document once and has no trailing markup', () => {
  assert.notEqual(bodyClose, -1);
  assert.notEqual(htmlClose, -1);
  assert.equal(bodyClose, html.lastIndexOf('</body>'));
  assert.equal(htmlClose, html.lastIndexOf('</html>'));
  assert.ok(html.trimEnd().endsWith('</body></html>'));
});

test('late responsive styles remain before the document closing tags', () => {
  for (const id of ['remy-mobile-booking-safe-area', 'remy-mobile-booking-scroll-visibility', 'remy-tablet-destination-layout']) {
    const start = html.indexOf('<style id="' + id + '">');
    assert.notEqual(start, -1, 'missing ' + id);
    const end = html.indexOf('</style>', start);
    assert.ok(end > start, 'unclosed ' + id);
    assert.ok(end < bodyClose, id + ' must not appear after </body>');
  }
  assert.ok(html.indexOf('/* Tablet destination bento grid') > html.indexOf('<style id="remy-tablet-destination-layout">'));
  assert.equal(html.includes('remy-final-mobile-destination-layout'), false);
  assert.equal(html.includes('remy-mobile-destination-card-visibility'), false);
});

test('booking dock CSS has real line breaks and mobile guard is linked once', () => {
  const start = html.indexOf('<style id="remy-mobile-booking-submit-dock">');
  const end = html.indexOf('</style>', start);
  assert.ok(start >= 0 && end > start);
  assert.equal(html.slice(start, end).includes('\\n'), false);
  assert.equal((html.match(/remy-mobile-card-visibility-fix\.css/g) || []).length, 1);
});

test('homepage Blue Hole tour fallback uses the published €55 price', () => {
  assert.match(html, /\['blue',[\s\S]*?'Blue Hole, Abu Galum & Blue Lagoon'[\s\S]*?'€55'/);
  assert.doesNotMatch(html, /\['blue',[\s\S]*?'Blue Hole, Abu Galum & Blue Lagoon'[\s\S]*?'€32'/);
});

test('homepage destination settings reconcile existing cards without replacing their image nodes', () => {
  assert.match(html, /const existingBySlug=new Map\(existingCards\.map/);
  assert.match(html, /destinationGrid\.appendChild\(card\)/);
  assert.match(html, /if\(image\.getAttribute\('src'\)!==imageUrl\)\{image\.hidden=false;image\.setAttribute\('src',imageUrl\);\}/);
  assert.doesNotMatch(html, /destinationGrid\.innerHTML\s*=/);
  assert.match(html, /existingBySlug\.forEach\(\(card,slug\)=>\{if\(!desiredSlugs\.has\(slug\)\)card\.remove\(\);\}\);/);
});
