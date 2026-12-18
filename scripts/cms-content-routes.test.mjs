import test from "node:test";
import assert from "node:assert/strict";
import { getPublishedPage, listManagedPages, saveManagedPage } from "../functions/_shared/cms-content-routes.js";

function json(data, status = 200, headers = {}) { return { data, status, headers }; }

test("public page lookup validates the slug and returns published English content only", async () => {
  let bound;
  const env = { DB: { prepare(sql) { assert.match(sql, /status='published'/); return { bind(...args) { bound = args; return { first: async () => ({ page_key: "home", language: "en", status: "published" }) }; } }; } } };
  const result = await getPublishedPage({ request: new Request("https://example.test/api/pages?slug=home"), env, json, prepareCmsStorage: async () => null, validPageKey: value => value === "home" });
  assert.deepEqual(bound, ["home", "en"]);
  assert.equal(result.data.page.status, "published");
  assert.equal(result.headers["Cache-Control"].includes("public"), true);
});

test("public page lookup rejects unknown page keys before querying D1", async () => {
  let queried = false;
  const result = await getPublishedPage({ request: new Request("https://example.test/api/pages?slug=unknown"), env: { DB: { prepare() { queried = true; } } }, json, prepareCmsStorage: async () => null, validPageKey: () => false });
  assert.equal(result.status, 400);
  assert.equal(queried, false);
});

test("admin page save enforces English-only content and a complete body before publishing", async () => {
  let writes = 0;
  const env = { DB: { prepare() { return { bind() { return { run: async () => { writes++; } }; } }; } } };
  const common = { env, json, body: async request => request.payload, prepareCmsStorage: async () => null, validPageKey: value => value === "home" };
  const wrongLanguage = await saveManagedPage({ ...common, request: { payload: { page_key: "home", language: "ar", title: "T", description: "D", intro: "I", body: "B" } } });
  assert.equal(wrongLanguage.status, 400);
  const missingBody = await saveManagedPage({ ...common, request: { payload: { page_key: "home", language: "en", status: "published", title: "T", description: "D", intro: "I", body: "" } } });
  assert.equal(missingBody.status, 400);
  assert.equal(writes, 0);
});

test("admin page save trims and bounds fields before the D1 upsert", async () => {
  let values;
  const env = { DB: { prepare(sql) { assert.match(sql, /ON CONFLICT\(page_key,language\)/); return { bind(...args) { values = args; return { run: async () => ({ success: true }) }; } }; } } };
  const result = await saveManagedPage({
    request: { payload: { page_key: "home", language: "en", status: "draft", title: "  Title  ", description: " Description ", intro: " Intro ", body: " Body " } },
    env, json, body: async request => request.payload, prepareCmsStorage: async () => null, validPageKey: value => value === "home"
  });
  assert.deepEqual(values, ["home", "en", "Title", "Description", "Intro", "Body", "draft"]);
  assert.deepEqual(result.data, { ok: true, page_key: "home", language: "en", status: "draft" });
});

test("admin page listing tolerates missing optional translation metadata", async () => {
  const env = { DB: { prepare(sql) {
    if (sql.includes("FROM page_content")) return { all: async () => ({ results: [{ page_key: "home", language: "en", status: "published", title: "Home", description: "D", intro: "I", body: "B" }] }) };
    return { all: async () => { throw new Error("no such table: tour_translation_meta"); } };
  } } };
  const result = await listManagedPages({ env, json, prepareCmsStorage: async () => null, ensureTourTranslationMeta: async () => { throw new Error("optional"); } });
  assert.equal(result.data.pages.length, 1);
  assert.equal(result.data.pages[0].translation_origin, "published");
});
