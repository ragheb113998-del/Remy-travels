import test from "node:test";
import assert from "node:assert/strict";
import { configurePagesPreview } from "./configure-pages-preview-isolation.mjs";

function productionConfig(overrides = {}) {
  return {
    name: "remy-travels",
    pages_build_output_dir: ".",
    compatibility_date: "2026-12-10",
    d1_databases: [{
      binding: "DB",
      database_name: "remy-db-8157",
      database_id: "11111111-2222-3333-4444-555555555555"
    }],
    r2_buckets: [
      { binding: "MEDIA", bucket_name: "remy-travels-media" },
      { binding: "FEATURED_MEDIA", bucket_name: "remy-featured-media" }
    ],
    vars: { PUBLIC_SITE_NAME: "REMY TRAVELS" },
    ai: { binding: "AI" },
    ...overrides
  };
}

test("maps DB, MEDIA and FEATURED_MEDIA to isolated Preview resources and preserves production", () => {
  const source = productionConfig();
  const result = configurePagesPreview(source);
  assert.equal(result.d1_databases[0].database_id, "11111111-2222-3333-4444-555555555555");
  assert.deepEqual(result.r2_buckets.map(item => item.bucket_name), ["remy-travels-media", "remy-featured-media"]);
  assert.equal(result.env.preview.d1_databases[0].database_id, "9abef412-0a80-4e32-9138-714330e3b214");
  assert.equal(result.env.preview.d1_databases[0].database_name, "remy-travels-staging");
  assert.deepEqual(result.env.preview.r2_buckets.map(item => item.binding).sort(), ["FEATURED_MEDIA", "MEDIA"]);
  assert.ok(result.env.preview.r2_buckets.every(item => item.bucket_name === "remy-travels-staging-media"));
  assert.deepEqual(result.env.preview.vars, source.vars);
  assert.deepEqual(result.env.preview.ai, source.ai);
  assert.equal(source.env, undefined, "the source config must not be mutated");
});

test("fails closed when production DB configuration is missing", () => {
  const config = productionConfig({ d1_databases: [] });
  assert.throws(() => configurePagesPreview(config), /missing the DB binding/);
});

test("fails closed when production storage already points to staging", () => {
  const config = productionConfig({
    r2_buckets: [{ binding: "MEDIA", bucket_name: "remy-travels-staging-media" }]
  });
  assert.throws(() => configurePagesPreview(config), /unexpectedly points to the staging bucket/);
});

test("fails closed when an unknown production resource binding needs isolation", () => {
  const config = productionConfig({ kv_namespaces: [{ binding: "CACHE", id: "production-kv-id" }] });
  assert.throws(() => configurePagesPreview(config), /explicit isolated preview mapping/);
});

test("fails closed when extra production D1 or R2 bindings are present", () => {
  const extraDatabase = productionConfig({
    d1_databases: [
      { binding: "DB", database_name: "remy-db-8157", database_id: "11111111-2222-3333-4444-555555555555" },
      { binding: "AUDIT_DB", database_name: "audit-prod", database_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }
    ]
  });
  assert.throws(() => configurePagesPreview(extraDatabase), /additional production D1 binding/);

  const extraBucket = productionConfig({
    r2_buckets: [
      { binding: "MEDIA", bucket_name: "remy-travels-media" },
      { binding: "PRIVATE_EXPORTS", bucket_name: "remy-private-exports" }
    ]
  });
  assert.throws(() => configurePagesPreview(extraBucket), /additional production R2 binding/);
});
