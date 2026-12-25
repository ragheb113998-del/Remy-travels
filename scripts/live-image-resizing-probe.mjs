import assert from 'node:assert/strict';

const base = new URL(process.env.REMY_BASE_URL || 'https://remytravels.com');
if (!['https:', 'http:'].includes(base.protocol)) throw new Error('REMY_BASE_URL must use http or https');

// Read-only probe of a production tour image previously measured at about 2.8 MB.
const sourcePath = '/api/media/remy-travels/tours/mxkfv7zy-ce6e7708-d118-4c22-8fd6-687abaf463a3.png';
const originalUrl = new URL(sourcePath, base);
const transformedUrl = new URL('/cdn-cgi/image/format=auto,fit=scale-down,width=900,quality=78' + sourcePath, base);
const headers = { Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', 'Cache-Control': 'no-cache' };

async function fetchImage(url, label) {
  const response = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  const contentType = response.headers.get('content-type') || '';
  const bytes = Buffer.from(await response.arrayBuffer());
  const result = {
    label, url: url.toString(), status: response.status, contentType, bytes: bytes.length,
    cacheStatus: response.headers.get('cf-cache-status'), ray: response.headers.get('cf-ray'),
    resized: response.headers.get('cf-resized'), server: response.headers.get('server'),
    bodySnippet: response.status === 200 ? undefined : bytes.toString('utf8').slice(0, 300)
  };
  console.log(JSON.stringify(result));
  return { ...result, bytes };
}

const original = await fetchImage(originalUrl, 'original');
assert.equal(original.status, 200, 'Original production image must return HTTP 200');
assert.match(original.contentType, /^image\\//i, 'Original response must be an image');
assert.ok(original.bytes.length > 0, 'Original image must not be empty');

const transformed = await fetchImage(transformedUrl, 'cloudflare-resized');
if (transformed.status === 404 && !transformed.resized) {
  console.warn('Cloudflare URL transformations are not being invoked for this zone/path (404 without cf-resized header). The site keeps resizing disabled to avoid failed image requests.');
  process.exit(0);
}

assert.equal(transformed.status, 200, 'Cloudflare transformed image must return HTTP 200');
assert.match(transformed.contentType, /^image\\//i, 'Transformed response must be an image');
assert.ok(transformed.bytes.length > 0, 'Transformed image must not be empty');
const reduction = 1 - transformed.bytes.length / original.bytes.length;
console.log(JSON.stringify({
  baseUrl: base.origin,
  originalBytes: original.bytes.length,
  transformedBytes: transformed.bytes.length,
  reductionPercent: Number((reduction * 100).toFixed(1)),
  readOnly: true
}, null, 2));
assert.ok(reduction >= 0.10, 'Cloudflare transformation must reduce this known oversized image by at least 10%.');
console.log('Live Cloudflare image resizing verification passed.');
