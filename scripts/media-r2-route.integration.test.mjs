import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/[[path]].js";
import { makeSession, sessionCookie } from "../functions/_shared/admin-auth.js";

const secret = "isolated-r2-test-secret";
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(24).fill(0x2a)]);

function mockDb() {
  return {
    prepare() {
      const statement = {
        bind() { return statement; },
        async run() { return { success: true, meta: { changes: 1 } }; },
        async first() { return { hits: 1 }; },
      };
      return statement;
    },
  };
}

function mockR2() {
  const objects = new Map();
  const calls = { put: 0, get: 0, head: 0 };
  return {
    objects,
    calls,
    async put(key, stream, options) {
      calls.put++;
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType || "application/octet-stream" });
    },
    async head(key) {
      calls.head++;
      const item = objects.get(key);
      return item ? { size: item.bytes.byteLength } : null;
    },
    async get(key, options = {}) {
      calls.get++;
      const item = objects.get(key);
      if (!item) return null;
      const start = options.range?.offset ?? 0;
      const end = options.range ? start + options.range.length : item.bytes.byteLength;
      const bytes = item.bytes.slice(start, end);
      return {
        body: new Blob([bytes]).stream(),
        size: bytes.byteLength,
        httpEtag: '"mock-etag"',
        writeHttpMetadata(headers) { headers.set("Content-Type", item.contentType); },
      };
    },
  };
}

async function authenticatedRequest(url, init = {}) {
  const token = await makeSession(secret);
  const headers = new Headers(init.headers || {});
  headers.set("Cookie", sessionCookie(token).split(";")[0]);
  return new Request(url, { ...init, headers });
}

test("media upload route stores raw bytes in an isolated R2 mock and serves them back", async () => {
  const bucket = mockR2();
  const env = { DB: mockDb(), MEDIA: bucket, SESSION_SECRET: secret };
  const request = await authenticatedRequest("https://remy.test/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: jpeg,
  });

  const uploaded = await onRequest({ request, env });
  assert.equal(uploaded.status, 201);
  const result = await uploaded.json();
  assert.equal(result.provider, "cloudflare-r2");
  assert.equal(result.bytes, jpeg.byteLength);
  assert.equal(bucket.calls.put, 1);
  assert.equal(bucket.objects.get(result.key).contentType, "image/jpeg");
  assert.deepEqual(bucket.objects.get(result.key).bytes, jpeg);

  const served = await onRequest({
    request: new Request(result.url),
    env,
  });
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), jpeg);

  const partial = await onRequest({
    request: new Request(result.url, { headers: { Range: "bytes=2-7" } }),
    env,
  });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("Content-Range"), `bytes 2-7/${jpeg.byteLength}`);
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), jpeg.slice(2, 8));
  assert.equal(bucket.calls.head, 1);
});

test("media upload route rejects invalid signatures without writing to R2", async () => {
  const bucket = mockR2();
  const env = { DB: mockDb(), MEDIA: bucket, SESSION_SECRET: secret };
  const request = await authenticatedRequest("https://remy.test/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: new TextEncoder().encode("this is not a jpeg file"),
  });
  const response = await onRequest({ request, env });
  assert.equal(response.status, 415);
  assert.equal(bucket.calls.put, 0);
});

test("media upload route requires an admin session and never writes unauthenticated data", async () => {
  const bucket = mockR2();
  const request = new Request("https://remy.test/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: jpeg,
  });
  const response = await onRequest({
    request,
    env: { DB: mockDb(), MEDIA: bucket, SESSION_SECRET: secret },
  });
  assert.equal(response.status, 401);
  assert.equal(bucket.calls.put, 0);
});

test("video upload is administrator-only and streams MP4 into R2 for range playback", async () => {
  const bucket = mockR2();
  const env = { DB: mockDb(), MEDIA: bucket, SESSION_SECRET: secret };
  const denied = await onRequest({
    request: new Request("https://remy.test/api/media/upload", {
      method: "POST",
      headers: { "Content-Type": "video/mp4" },
      body: new Uint8Array(1024),
    }),
    env,
  });
  assert.equal(denied.status, 401);
  assert.equal(bucket.calls.put, 0);

  const mp4 = new Uint8Array(1024);
  mp4.set([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const request = await authenticatedRequest("https://remy.test/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "video/mp4" },
    body: mp4,
  });
  const uploaded = await onRequest({ request, env });
  assert.equal(uploaded.status, 201);
  const result = await uploaded.json();
  assert.equal(result.resource_type, "video");
  assert.equal(result.bytes, mp4.byteLength);
  assert.equal(bucket.objects.get(result.key).contentType, "video/mp4");

  const partial = await onRequest({
    request: new Request(result.url, { headers: { Range: "bytes=10-31" } }),
    env,
  });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("Content-Range"), `bytes 10-31/${mp4.byteLength}`);
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), mp4.slice(10, 32));
});
