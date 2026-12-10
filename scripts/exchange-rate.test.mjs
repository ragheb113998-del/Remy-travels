import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/[[path]].js';

const originalFetch = globalThis.fetch;
const request = () => new Request('https://remy.test/api/exchange-rate');

test('EUR/EGP endpoint returns the daily reference rate when no commercial key is configured', async () => {
  let requested = '';
  globalThis.fetch = async (url, init) => {
    requested = String(url);
    assert.equal(init.cf.cacheTtl, 3600);
    return new Response(JSON.stringify({ date: '2026-12-10', base: 'EUR', quote: 'EGP', rate: 58.93 }), { status: 200 });
  };
  try {
    const response = await onRequest({ request: request(), env: {} });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(requested, 'https://api.frankfurter.dev/v2/rate/eur/egp');
    assert.equal(data.rate, 58.93);
    assert.equal(data.source, 'Frankfurter (daily reference)');
    assert.equal(data.updatedAt, '2026-12-10');
    assert.match(response.headers.get('Cache-Control'), /max-age=300/);
  } finally { globalThis.fetch = originalFetch; }
});

test('EUR/EGP endpoint uses the private CurrencyAPI secret without exposing it', async () => {
  let requestHeaders;
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.currencyapi\.com\/v3\/latest/);
    requestHeaders = new Headers(init.headers);
    return new Response(JSON.stringify({ meta: { last_updated_at: '2026-12-10T10:00:00Z' }, data: { EGP: { code: 'EGP', value: 59.12 } } }), { status: 200 });
  };
  try {
    const response = await onRequest({ request: request(), env: { CURRENCY_API_KEY: 'test-secret-key' } });
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.equal(requestHeaders.get('apikey'), 'test-secret-key');
    assert.match(body, /59\.12/);
    assert.match(body, /CurrencyAPI/);
    assert.doesNotMatch(body, /test-secret-key/);
  } finally { globalThis.fetch = originalFetch; }
});

test('provider failure falls back to the daily reference rate', async () => {
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (String(url).includes('currencyapi.com')) return new Response('quota', { status: 403 });
    return new Response(JSON.stringify({ date: '2026-12-10', rate: 58.8 }), { status: 200 });
  };
  try {
    const response = await onRequest({ request: request(), env: { CURRENCY_API_KEY: 'invalid-key' } });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(calls, 2);
    assert.equal(data.rate, 58.8);
    assert.equal(data.source, 'Frankfurter (daily reference)');
  } finally { globalThis.fetch = originalFetch; }
});

test('endpoint returns a safe 503 when no valid reference rate is available', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ date: '2026-12-10', rate: 0 }), { status: 200 });
  try {
    const response = await onRequest({ request: request(), env: {} });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Exchange-rate data is temporarily unavailable.' });
  } finally { globalThis.fetch = originalFetch; }
});
