import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/[[path]].js";
import { makeSession } from "../functions/_shared/admin-auth.js";

const SECRET = "isolated-test-session-secret";

function mockDb() {
  const calls = { reads: 0, writes: 0 };
  return {
    calls,
    prepare() {
      const statement = {
        bind() { return statement; },
        async all() { calls.reads++; return { results: [] }; },
        async first() { calls.reads++; return null; },
        async run() { calls.writes++; return { success: true, meta: { changes: 0, last_row_id: 0 } }; }
      };
      return statement;
    },
    async exec() { calls.writes++; return { success: true }; }
  };
}

function mockBucket(calls = { lists: 0 }) {
  return {
    calls,
    async list() { calls.lists++; return { objects: [], truncated: false }; },
    async get() { return null; },
    async head() { return null; }
  };
}

function makeRequest(path, method = "GET", { payload, cookie, origin } = {}) {
  const headers = new Headers();
  if (payload !== undefined) headers.set("Content-Type", "application/json");
  if (cookie) headers.set("Cookie", cookie);
  if (origin) headers.set("Origin", origin);
  return new Request("https://remy-staging.test/api/" + path, {
    method, headers,
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
}

async function invoke(path, method = "GET", options = {}) {
  const DB = mockDb();
  const bucket = mockBucket();
  const response = await onRequest({
    request: makeRequest(path, method, options),
    env: { DB, SESSION_SECRET: SECRET, FEATURED_MEDIA: bucket }
  });
  return { response, DB, bucket };
}

const protectedCases = [
  ["me", "GET"],
  ["site-settings", "GET"],
  ["site-settings", "PUT", { settings: [] }],
  ["pages/manage", "GET"],
  ["pages/manage", "PUT", {}],
  ["tours/manage", "GET"],
  ["tours", "POST", {}],
  ["tours/1", "PATCH", { name: "" }],
  ["tours/1/visibility", "PATCH", { active: false }],
  ["tours/999999999", "DELETE"],
  ["tours/import", "POST", { tours: [] }],
  ["media/inventory", "GET"],
  ["media/imagekit-check", "GET"],
  ["media/imagekit-auth", "GET"],
  ["media/upload", "POST"],
  ["gallery/manage", "GET"],
  ["gallery/manage", "POST", { url: "/api/media/test.jpg", category: "memory" }],
  ["gallery/manage/order", "PATCH", { category: "memory", ids: [] }],
  ["gallery/manage/00000000-0000-4000-8000-000000000001", "DELETE"],
  ["translations/tour", "POST", {}],
  ["bookings", "GET"],
  ["bookings/1", "PATCH", { status: "confirmed" }],
  ["service-requests", "GET"],
  ["service-requests/1", "PATCH", { status: "confirmed" }],
  ["hotels/see-breeze/media", "POST", { url: "/api/media/test.jpg" }],
  ["hotels/see-breeze/media/order", "PATCH", { ids: [] }],
  ["hotels/see-breeze/media/00000000-0000-4000-8000-000000000001", "PATCH", { url: "/api/media/test.jpg" }],
  ["hotels/see-breeze/media/00000000-0000-4000-8000-000000000001", "DELETE"]
];

test("all admin-only API reads and mutations reject anonymous requests before storage access", async t => {
  for (const [path, method, payload] of protectedCases) {
    await t.test(method + " " + path, async () => {
      const { response, DB, bucket } = await invoke(path, method, { payload });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal(DB.calls.reads, 0, "unauthorized request must not read D1");
      assert.equal(DB.calls.writes, 0, "unauthorized request must not write D1");
      assert.equal(bucket.calls.lists, 0, "unauthorized request must not list R2");
    });
  }
});

test("missing, malformed, invalid and expired sessions are rejected", async t => {
  const expired = await makeSession(SECRET, { now: Date.now() - 10_000, ttlMs: 1 });
  for (const cookie of [undefined, "remy_admin_session=not-a-token", "remy_admin_session=bad.signature", "remy_admin_session=" + expired]) {
    const { response, DB } = await invoke("me", "GET", { cookie });
    assert.equal(response.status, 401);
    assert.equal(DB.calls.reads, 0);
    assert.equal(DB.calls.writes, 0);
  }
});

test("valid signed session can bootstrap the admin UI", async () => {
  const token = await makeSession(SECRET);
  const { response } = await invoke("me", "GET", { cookie: "remy_admin_session=" + encodeURIComponent(token) });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { ok: true });
});

test("documented public endpoints remain outside the admin gate", async t => {
  const cases = [
    ["tours", "GET", 200],
    ["gallery", "GET", 200],
    ["media/public-test.jpg", "GET", 404],
    ["media/d1/00000000-0000-4000-8000-000000000001", "GET", 404],
    ["logout", "POST", 200],
    ["bookings", "POST", 400],
    ["service-requests", "POST", 400]
  ];
  for (const [path, method, expected] of cases) {
    await t.test(method + " " + path, async () => {
      const { response } = await invoke(path, method);
      assert.equal(response.status, expected, "public route should reach its own handler, not return an auth error");
    });
  }
});

test("cross-origin state changes are rejected before authentication or storage", async () => {
  const DB = mockDb();
  const response = await onRequest({
    request: makeRequest("tours", "POST", { payload: {}, origin: "https://attacker.invalid" }),
    env: { DB, SESSION_SECRET: SECRET, FEATURED_MEDIA: mockBucket() }
  });
  assert.equal(response.status, 403);
  assert.equal(DB.calls.reads, 0);
  assert.equal(DB.calls.writes, 0);
});
