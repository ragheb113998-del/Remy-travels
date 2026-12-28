import test from "node:test";
import assert from "node:assert/strict";
import { configurePagesPreview, cloudflareProjectToWranglerConfig } from "./configure-pages-preview-isolation.mjs";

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

test("maps default and Preview resources exclusively to the isolated staging D1 and R2", () => {
  const source = productionConfig();
  const result = configurePagesPreview(source);
  assert.equal(result.name, "remy-travels-staging");
  assert.equal(result.d1_databases[0].database_id, "9abef412-0a80-4e32-9138-714330e3b214");
  assert.equal(result.d1_databases[0].database_name, "remy-travels-staging");
  assert.deepEqual(result.r2_buckets.map(item => item.bucket_name), ["remy-travels-staging-media", "remy-travels-staging-media"]);
  assert.ok(!JSON.stringify(result).includes("11111111-2222-3333-4444-555555555555"));
  assert.ok(!JSON.stringify(result).includes("remy-travels-media"));
  assert.ok(!JSON.stringify(result).includes("remy-featured-media"));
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

test("fails closed when extra production D1 bindings are present", () => {
  const extraDatabase = productionConfig({
    d1_databases: [
      { binding: "DB", database_name: "remy-db-8157", database_id: "11111111-2222-3333-4444-555555555555" },
      { binding: "AUDIT_DB", database_name: "audit-prod", database_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }
    ]
  });
  assert.throws(() => configurePagesPreview(extraDatabase), /additional production D1 binding/);

});

test("maps every production R2 binding name to the single isolated staging bucket", () => {
  const source = productionConfig({
    r2_buckets: [
      { binding: "MEDIA", bucket_name: "remy-travels-media" },
      { binding: "FEATURED_MEDIA", bucket_name: "remy-featured-media" },
      { binding: "PRIVATE_EXPORTS", bucket_name: "remy-private-exports" }
    ]
  });
  const result = configurePagesPreview(source);
  assert.deepEqual(
    result.env.preview.r2_buckets.map(item => item.binding).sort(),
    ["FEATURED_MEDIA", "MEDIA", "PRIVATE_EXPORTS"]
  );
  assert.ok(result.env.preview.r2_buckets.every(item =>
    item.bucket_name === "remy-travels-staging-media" &&
    item.preview_bucket_name === "remy-travels-staging-media"
  ));
  assert.deepEqual(result.r2_buckets.map(item => item.bucket_name), [
    "remy-travels-staging-media", "remy-travels-staging-media", "remy-travels-staging-media"
  ]);
});

test("builds the production Wrangler config from the authoritative Cloudflare Pages and D1 APIs", () => {
  const project = {
    name: "remy-travels",
    deployment_configs: {
      production: {
        compatibility_date: "2026-12-10",
        compatibility_flags: ["nodejs_compat"],
        d1_databases: { DB: { id: "11111111-2222-3333-4444-555555555555" } },
        r2_buckets: {
          MEDIA: { name: "remy-travels-media" },
          FEATURED_MEDIA: { name: "remy-featured-media" },
          PRIVATE_EXPORTS: { name: "remy-private-exports" }
        },
        env_vars: {
          PUBLIC_SITE_NAME: { type: "plain_text", value: "REMY TRAVELS" },
          ADMIN_PASSWORD: { type: "secret_text", value: "must-not-be-copied" }
        },
        ai_bindings: { AI: { project_id: "ai-project" } }
      }
    }
  };
  const database = { uuid: "11111111-2222-3333-4444-555555555555", name: "remy-db-8157" };
  const config = cloudflareProjectToWranglerConfig(project, database);
  assert.equal(config.d1_databases[0].database_name, "remy-db-8157");
  assert.equal(config.d1_databases[0].database_id, database.uuid);
  assert.deepEqual(config.r2_buckets.map(item => item.bucket_name), ["remy-travels-media", "remy-featured-media", "remy-private-exports"]);
  assert.deepEqual(config.vars, { PUBLIC_SITE_NAME: "REMY TRAVELS" });
  assert.deepEqual(config.ai, { binding: "AI" });
  assert.equal(JSON.stringify(config).includes("must-not-be-copied"), false);
  const isolated = configurePagesPreview(config);
  assert.equal(isolated.env.preview.d1_databases[0].database_id, "9abef412-0a80-4e32-9138-714330e3b214");
});

test("fails closed if the Cloudflare API database does not match the Pages production DB binding", () => {
  const project = {
    name: "remy-travels",
    deployment_configs: {
      production: {
        compatibility_date: "2026-12-10",
        d1_databases: { DB: { id: "11111111-2222-3333-4444-555555555555" } },
        r2_buckets: { MEDIA: { name: "remy-travels-media" }, FEATURED_MEDIA: { name: "remy-featured-media" } }
      }
    }
  };
  assert.throws(
    () => cloudflareProjectToWranglerConfig(project, { uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", name: "remy-db-8157" }),
    /could not be matched/
  );
});

test("fails closed when the production D1 database name is not the known REMY database", () => {
  const project = {
    name: "remy-travels",
    deployment_configs: {
      production: {
        compatibility_date: "2026-12-10",
        d1_databases: { DB: { id: "11111111-2222-3333-4444-555555555555" } },
        r2_buckets: { MEDIA: { name: "remy-travels-media" }, FEATURED_MEDIA: { name: "remy-featured-media" } }
      }
    }
  };
  assert.throws(
    () => cloudflareProjectToWranglerConfig(project, { uuid: "11111111-2222-3333-4444-555555555555", name: "unexpected-database" }),
    /expected production D1 database/
  );
});
