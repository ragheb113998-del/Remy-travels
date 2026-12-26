import test from "node:test";
import assert from "node:assert/strict";
import {
  getPublicSiteSettings,
  getManagedSiteSettings,
  saveManagedSiteSettings
} from "../functions/_shared/site-settings-routes.js";

function json(data, status = 200, headers = {}) { return { data, status, headers }; }

function mockDb({ rows = [], fail = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return {
            all: async () => {
              if (fail) throw fail;
              return { results: rows };
            },
            run: async () => {
              if (fail) throw fail;
              return { success: true };
            }
          };
        },
        all: async () => {
          calls.push({ sql, values: [] });
          if (fail) throw fail;
          return { results: rows };
        }
      };
    }
  };
}

test("public settings expose only the allowlisted keys and force English", async () => {
  const DB = mockDb({ rows: [
    { setting_key: "siteTitle", setting_value: '"REMY"' },
    { setting_key: "homeVideoEnabled", setting_value: "true" },
    { setting_key: "privateInternal", setting_value: '"secret"' }
  ] });
  const result = await getPublicSiteSettings({ env: { DB }, json, prepareCmsStorage: async () => null });
  assert.match(DB.calls[0].sql, /setting_key IN/);
  assert.equal(DB.calls[0].values.includes("privateInternal"), false);
  assert.deepEqual(result.data.settings, { siteTitle: "REMY", homeVideoEnabled: true, defaultLanguage: "en" });
  assert.equal(result.headers["Cache-Control"], "no-store");
});

test("public settings append missing booking service cards without overwriting saved destinations", async () => {
  const saved = [
    { slug: "cairo", name: "My Cairo title", imageUrl: "/api/media/cairo.webp", active: false, sortOrder: 4 },
    { slug: "dahab", name: "Dahab", imageUrl: "/api/media/dahab.webp", active: true, sortOrder: 2 },
    { slug: "hotel-booking", name: "Custom hotel title", imageUrl: "/api/media/hotel.webp", active: false, sortOrder: 20 }
  ];
  const DB = mockDb({ rows: [
    { setting_key: "destinations", setting_value: JSON.stringify(saved) }
  ] });
  const result = await getPublicSiteSettings({ env: { DB }, json, prepareCmsStorage: async () => null });
  const cards = result.data.settings.destinations;
  assert.equal(cards.length, 5);
  assert.deepEqual(cards[0], saved[0]);
  assert.deepEqual(cards[1], saved[1]);
  assert.deepEqual(cards[2], saved[2]);
  assert.deepEqual(cards.slice(3).map(item => item.slug), ["intercity-transfers", "airport-transfers"]);
  assert.deepEqual(cards.slice(3).map(item => item.kind), ["service", "service"]);
  assert.equal(cards.some(item => item.slug === "hotel-booking" && item.name === "Hotel & Accommodation Booking"), false);
});

test("public settings return CMS initialization errors without querying settings", async () => {
  const DB = mockDb();
  const error = { status: 503, data: { error: "CMS unavailable" } };
  const result = await getPublicSiteSettings({ env: { DB }, json, prepareCmsStorage: async () => error });
  assert.equal(result, error);
  assert.equal(DB.calls.length, 0);
});

test("admin settings list all stored values and tolerate legacy plain text", async () => {
  const DB = mockDb({ rows: [
    { setting_key: "siteTitle", setting_value: '"REMY"' },
    { setting_key: "legacy", setting_value: "plain text" }
  ] });
  const result = await getManagedSiteSettings({ env: { DB }, json, prepareCmsStorage: async () => null });
  assert.deepEqual(result.data.settings, { siteTitle: "REMY", legacy: "plain text" });
  assert.equal(DB.calls[0].sql, "SELECT setting_key, setting_value FROM site_settings");
});

test("admin settings save rejects invalid payloads before writing", async () => {
  const DB = mockDb();
  const result = await saveManagedSiteSettings({
    request: { payload: { settings: [] } }, env: { DB }, json,
    body: async request => request.payload, prepareCmsStorage: async () => null
  });
  assert.equal(result.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("admin settings save preserves the allowlist, forces English and bounds text values", async () => {
  const DB = mockDb();
  const result = await saveManagedSiteSettings({
    request: { payload: { settings: {
      defaultLanguage: "de", siteTitle: "R".repeat(4000), homeVideoTitle: "V".repeat(200),
      ignoredSecret: "must-not-save", homeVideoEnabled: true
    } } },
    env: { DB }, json, body: async request => request.payload, prepareCmsStorage: async () => null
  });
  assert.equal(result.data.ok, true);
  assert.deepEqual(DB.calls.map(call => call.values), [
    ["siteTitle", JSON.stringify("R".repeat(3000))],
    ["defaultLanguage", JSON.stringify("en")],
    ["homeVideoTitle", JSON.stringify("V".repeat(160))],
    ["homeVideoEnabled", JSON.stringify(true)]
  ]);
  assert.equal(DB.calls.some(call => call.values[0] === "ignoredSecret"), false);
});

test("admin settings save rejects invalid video flags and unsafe media URLs", async () => {
  const DB = mockDb();
  const common = {
    env: { DB }, json, body: async request => request.payload,
    prepareCmsStorage: async () => null
  };
  const invalidFlag = await saveManagedSiteSettings({
    ...common, request: { payload: { settings: { homeVideoEnabled: "yes" } } }
  });
  assert.equal(invalidFlag.status, 400);
  const unsafeUrl = await saveManagedSiteSettings({
    ...common, request: { payload: { settings: { homeVideoUrl: "https://example.com/video.mp4" } } }
  });
  assert.equal(unsafeUrl.status, 400);
  const traversal = await saveManagedSiteSettings({
    ...common, request: { payload: { settings: { homeHeroImageUrl: "/api/media/../private.jpg" } } }
  });
  assert.equal(traversal.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("admin settings save accepts 13 destination and booking service cards and preserves service kind", async () => {
  const DB = mockDb();
  const cards = Array.from({length:10},(_,i)=>({slug:"destination-"+i,name:"Destination "+i,sortOrder:i+1}));
  cards.push({slug:"hotel-booking",name:"Hotel & Accommodation Booking",kind:"service",sortOrder:11});
  cards.push({slug:"intercity-transfers",name:"Intercity Transfers & Limousine",kind:"service",sortOrder:12});
  cards.push({slug:"airport-transfers",name:"Airport Transfers",kind:"service",sortOrder:13});
  const result = await saveManagedSiteSettings({request:{payload:{settings:{destinations:cards}}},env:{DB},json,body:async request=>request.payload,prepareCmsStorage:async()=>null});
  assert.equal(result.data.ok,true);
  const saved=JSON.parse(DB.calls[0].values[1]);
  assert.equal(saved.length,13);
  assert.deepEqual(saved.slice(-3).map(item=>item.kind),["service","service","service"]);
});

test("admin settings save rejects more than 13 destination and service cards", async () => {
  const DB = mockDb();
  const cards = Array.from({length:14},(_,i)=>({slug:"destination-"+i,name:"Destination "+i}));
  const result = await saveManagedSiteSettings({request:{payload:{settings:{destinations:cards}}},env:{DB},json,body:async request=>request.payload,prepareCmsStorage:async()=>null});
  assert.equal(result.status,400);
  assert.equal(DB.calls.length,0);
});

test("admin settings save accepts first-party media paths and stores normalized JSON", async () => {
  const DB = mockDb();
  const result = await saveManagedSiteSettings({
    request: { payload: { settings: {
      homeHeroImageUrl: "  /api/media/hero-image  ",
      homeVideoUrl: "/api/media/featured-video",
      announcement: "  Summer in Sinai  "
    } } },
    env: { DB }, json, body: async request => request.payload, prepareCmsStorage: async () => null
  });
  assert.equal(result.data.ok, true);
  assert.deepEqual(DB.calls.map(call => call.values), [
    ["announcement", JSON.stringify("  Summer in Sinai  ")],
    ["homeHeroImageUrl", JSON.stringify("/api/media/hero-image")],
    ["homeVideoUrl", JSON.stringify("/api/media/featured-video")]
  ]);
});
