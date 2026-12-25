import assert from 'node:assert/strict';

const base = new URL(process.env.REMY_BASE_URL || 'https://remytravels.com');
if (!['https:', 'http:'].includes(base.protocol)) throw new Error('REMY_BASE_URL must use http or https');

// A production tour image measured at ~2.8 MB before the safe resizing change.
// This probe is read-only: it only downloads the source and its Cloudflare-transformed variant.
const sourcePath = '/api/media/remy-travels/tours/mxkfv7zy-ce6e7708-d118-4c22-8fd6-687abaf463a3.png';
const originalUrl = new URL(sourcePath, base);
const transformedUrl = new URL('/cdn-cgi/image/format=auto,fit=scale-down,width=900,quality=78' + sourcePath, base);
const headers = { Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', 'Cache-Control': 'no-cache' };

async function readImage(url, label) {
  const response = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  const contentType = response.headers.get('content-type') || '';
  const bytes = Buffer.from(await response.arrayBuffer());
  const result = {
    label,
    url: url.toString(),
    status: response.status,
    contentType,
    bytes: bytes.length,
    cacheStatus: response.headers.get('cf-cache-status'),
    ray: response.headers.get('cf-ray'),
    polished: response.headers.get('cf-polished'),
    resized: response.headers.get('cf-resized'),
    server: response.headers.get('server'),
    bodySnippet: response.status === 200 ? undefined : bytes.toString('utf8').slice(0, 500)
  };
  console.log(JSON.stringify(result));
  assert.equal(response.status, 200, label + ' image request must return HTTP 200');
  assert.match(contentType, /^image\//i, label + ' response must be an image, not HTML or an error page');
  assert.ok(bytes.length > 0, label + ' response must not be empty');
  return result;
}

const original = await readImage(originalUrl, 'original');
const transformed = await readImage(transformedUrl, 'cloudflare-resized');
const reduction = 1 - transformed.bytes / original.bytes;
const report = {
  baseUrl: base.origin,
  original,
  transformed,
  reductionPercent: Number((reduction * 100).toFixed(1)),
  readOnly: true
};
console.log(JSON.stringify(report, null, 2));

// A 10% minimum reduction avoids claiming success when the transformation URL
// merely returns the original object unchanged.
assert.ok(reduction >= 0.10, 'Cloudflare transformation must reduce this known oversized image by at least 10%.');
console.log('Live Cloudflare image resizing verification passed.');
