import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/[[path]].js";

// These mocks are deliberately in-memory. This suite never contacts Cloudflare,
// production D1, production R2, or a deployed website.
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
function mockBucket() {
  return { async list() { return { objects: [], truncated: false, cursor: undefined }; } };
}
function request(path, method = "GET", payload) {
  return new Request("https://remy-staging.test/api/" + path, {
    method,
    headers: payload === undefined ? {} : { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
}
async function invoke(path, method = "GET", payload) {
  const DB = mockDb();
  const response = await onRequest({
    request: request(path, method, payload),
    env: { DB, SESSION_SECRET: "isolated-test-session-secret", FEATURED_MEDIA: mockBucket() }
  });
  return { response, DB };
}

test("admin management read routes reject anonymous requests before reading storage", async t => {
  const routes = [
    "/api/me",
    "site-settings",
    "pages/manage",
    "tours/manage",
    "media/inventory"
  ];
  for (const path of routes) {
    await t.test(path, async () => {
      const { response, DB } = await invoke(path);
      assert.equal(response.status, 401, "anonymous admin reads must be unauthorized");
      assert.equal(DB.calls.reads, 0, "unauthorized requests must not read D1");
      assert.equal(DB.calls.writes, 0, "unauthorized requests must not write D1");
    });
  }
});

test("admin management mutations reject anonymous requests before writing", async t => {
  const cases = [
    ["site-settings", "PUT", { settings: [] }],
    ["pages/manage", "PUT", {}],
    ["tours", "POST", {}],
    ["tours/1", "PATCH", { name: "" }],
    ["tours/1/visibility", "PATCH", { active: "not-a-boolean" }],
    ["tours/import", "POST", { tours: [] }],
    ["tours/999999999", "DELETE", undefined]
  ];
  for (const [path, method, payload] of cases) {
    await t.test(method + " " + path, async () => {
      const { response, DB } = await invoke(path, method, payload);
      assert.equal(response.status, 401, "anonymous admin mutations must be unauthorized");
      assert.equal(DB.calls.writes, 0, "unauthorized requests must not write D1");
    });
  }
});

test("cross-origin state changes remain rejected before route execution", async t => {
  const cases = [
    ["site-settings", "PUT", { settings: [] }],
    ["pages/manage", "PUT", {}],
    ["tours", "POST", {}],
    ["tours/1", "PATCH", { name: "" }],
    ["tours/1/visibility", "PATCH", { active: "not-a-boolean" }],
    ["tours/import", "POST", { tours: [] }],
    ["tours/999999999", "DELETE", undefined]
  ];
  for (const [path, method, payload] of cases) {
    await t.test(method + " " + path, async () => {
      const DB = mockDb();
      const init = {
        method,
        headers: { Origin: "https://attacker.invalid" },
        ...(payload === undefined ? {} : {
          headers: { Origin: "https://attacker.invalid", "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
      };
      const response = await onRequest({
        request: new Request("https://remy-staging.test/api/" + path, init),
        env: { DB, SESSION_SECRET: "isolated-test-session-secret", FEATURED_MEDIA: mockBucket() }
      });
      assert.equal(response.status, 403);
      assert.equal(DB.calls.writes, 0);
    });
  }
});
