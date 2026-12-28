import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = "remy-travels";
const STAGING_PROJECT = "remy-travels-staging";
const PRODUCTION_DATABASE_NAME = "remy-db-8157";
const STAGING_DATABASE = "remy-travels-staging";
const STAGING_DATABASE_ID = "9abef412-0a80-4e32-9138-714330e3b214";
const STAGING_BUCKET = "remy-travels-staging-media";

export function cloudflareProjectToWranglerConfig(project, database) {
  const production = project?.deployment_configs?.production;
  if (project?.name !== PROJECT || !production) {
    throw new Error("Cloudflare Pages API did not return the expected remy-travels production project configuration.");
  }

  const d1Entries = Object.entries(production.d1_databases || {});
  const db = d1Entries.find(([binding]) => binding === "DB");
  if (!db?.[1]?.id || !database?.uuid || !database?.name ||
      db[1].id !== database.uuid || database.name !== PRODUCTION_DATABASE_NAME) {
    throw new Error("Cloudflare Pages DB binding could not be matched to the expected production D1 database; refusing to build a deploy config.");
  }
  if (d1Entries.length !== 1) {
    throw new Error("Additional production D1 bindings require an explicit isolated Preview mapping.");
  }

  const r2Entries = Object.entries(production.r2_buckets || {});
  if (!r2Entries.some(([binding, value]) => ["MEDIA", "FEATURED_MEDIA"].includes(binding) && value?.name)) {
    throw new Error("Cloudflare Pages production config is missing the expected media R2 bindings.");
  }

  const config = {
    name: STAGING_PROJECT,
    pages_build_output_dir: ".",
    compatibility_date: production.compatibility_date,
    d1_databases: [{
      binding: "DB",
      database_name: database.name,
      database_id: database.uuid
    }],
    r2_buckets: r2Entries.map(([binding, value]) => ({
      binding,
      bucket_name: value.name
    }))
  };
  if (!config.compatibility_date) {
    throw new Error("Cloudflare Pages production compatibility date is missing.");
  }
  if (Array.isArray(production.compatibility_flags) && production.compatibility_flags.length) {
    config.compatibility_flags = [...production.compatibility_flags];
  }

  const vars = {};
  for (const [key, item] of Object.entries(production.env_vars || {})) {
    if (item?.type === "plain_text") vars[key] = item.value;
  }
  if (Object.keys(vars).length) config.vars = vars;

  const aiEntries = Object.entries(production.ai_bindings || {});
  if (aiEntries.length > 1) {
    throw new Error("Additional production AI bindings require an explicit isolated Preview mapping.");
  }
  if (aiEntries.length === 1) config.ai = { binding: aiEntries[0][0] };

  // Preserve all other production resource declarations so the isolation gate
  // below can reject anything that has not received an explicit Preview mapping.
  const unsupported = [
    ["durable_object_namespaces", "durable_objects"],
    ["hyperdrive_bindings", "hyperdrive"],
    ["kv_namespaces", "kv_namespaces"],
    ["queue_producers", "queues"],
    ["vectorize_bindings", "vectorize"],
    ["services", "services"],
    ["analytics_engine_datasets", "analytics_engine_datasets"],
    ["browsers", "browsers"],
    ["mtls_certificates", "mtls_certificates"]
  ];
  for (const [apiKey, configKey] of unsupported) {
    if (production[apiKey] !== undefined && Object.keys(production[apiKey] || {}).length) {
      config[configKey] = production[apiKey];
    }
  }
  return config;
}

export function configurePagesPreview(config) {
  const result = structuredClone(config);
  if (result.name !== STAGING_PROJECT) {
    throw new Error("Downloaded Pages config does not identify the isolated staging project remy-travels-staging.");
  }
  const productionDatabases = result.d1_databases || [];
  const productionDb = productionDatabases.find(binding => binding.binding === "DB");
  if (!productionDb?.database_id || !productionDb?.database_name) {
    throw new Error("Downloaded production config is missing the DB binding; refusing to deploy an incomplete Pages config.");
  }
  if (productionDatabases.some(binding => binding.binding !== "DB")) {
    throw new Error("Unexpected additional production D1 binding found; preview isolation needs an explicit mapping.");
  }
  if (productionDb.database_id === STAGING_DATABASE_ID || productionDb.database_name === STAGING_DATABASE) {
    throw new Error("Production DB binding unexpectedly points to the staging database.");
  }

  const productionBuckets = result.r2_buckets || [];
  if (!productionBuckets.some(binding => ["MEDIA", "FEATURED_MEDIA"].includes(binding.binding))) {
    throw new Error("Downloaded production config is missing the media R2 bindings.");
  }
  if (productionBuckets.some(binding => binding.bucket_name === STAGING_BUCKET)) {
    throw new Error("Production media binding unexpectedly points to the staging bucket.");
  }

  for (const key of ["durable_objects", "hyperdrive", "kv_namespaces", "queues", "vectorize", "services", "analytics_engine_datasets", "browsers", "mtls_certificates"]) {
    if (result[key] !== undefined) {
      throw new Error("Additional production binding '" + key + "' requires an explicit isolated preview mapping.");
    }
  }

  // This is a separate Pages project with no production traffic or custom
  // domain. Both its default and Preview environments point exclusively to
  // staging resources; production D1/R2 identifiers are never copied over.
  result.name = STAGING_PROJECT;
  result.d1_databases = [{
    binding: "DB",
    database_name: STAGING_DATABASE,
    database_id: STAGING_DATABASE_ID
  }];
  result.r2_buckets = productionBuckets.map(({ binding }) => ({
    binding,
    bucket_name: STAGING_BUCKET
  }));

  result.env ??= {};
  result.env.preview ??= {};
  if (result.vars !== undefined) result.env.preview.vars = structuredClone(result.vars);
  if (result.ai !== undefined) result.env.preview.ai = structuredClone(result.ai);
  result.env.preview.d1_databases = [{
    binding: "DB",
    database_name: STAGING_DATABASE,
    database_id: STAGING_DATABASE_ID
  }];
  // Keep the same binding names while routing every Preview media binding
  // to the dedicated staging bucket.
  const previewBucketNames = new Set(["MEDIA", "FEATURED_MEDIA", ...productionBuckets.map(binding => binding.binding)]);
  result.env.preview.r2_buckets = [...previewBucketNames].map(binding => ({
    binding,
    bucket_name: STAGING_BUCKET,
    preview_bucket_name: STAGING_BUCKET
  }));

  const previewDb = result.env.preview.d1_databases.find(binding => binding.binding === "DB");
  const previewBuckets = result.env.preview.r2_buckets;
  const productionDbAfter = (result.d1_databases || []).find(binding => binding.binding === "DB");
  const productionBucketNames = (result.r2_buckets || []).map(binding => binding.bucket_name);
  if (previewDb?.database_id !== STAGING_DATABASE_ID ||
      previewDb?.database_name !== STAGING_DATABASE ||
      !productionBuckets.every(binding => previewBuckets.some(item => item.binding === binding.binding && item.bucket_name === STAGING_BUCKET)) ||
      !["MEDIA", "FEATURED_MEDIA"].every(binding => previewBuckets.some(item => item.binding === binding && item.bucket_name === STAGING_BUCKET)) ||
      productionDbAfter?.database_id !== STAGING_DATABASE_ID ||
      productionDbAfter?.database_name !== STAGING_DATABASE ||
      !productionBuckets.every(binding => (result.r2_buckets || []).some(item => item.binding === binding.binding && item.bucket_name === STAGING_BUCKET)) ||
      !productionBucketNames.every(name => name === STAGING_BUCKET)) {
    throw new Error("Post-write Pages configuration isolation verification failed.");
  }
  return result;
}

async function cloudflareGet(pathname) {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !accountId) throw new Error("Cloudflare API credentials are missing.");
  const response = await fetch("https://api.cloudflare.com/client/v4" + pathname, {
    headers: { Authorization: "Bearer " + token }
  });
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error("Cloudflare API returned a non-JSON response (HTTP " + response.status + ")."); }
  if (!response.ok || payload.success !== true) {
    const errors = Array.isArray(payload.errors) ? payload.errors.map(({ code, message }) => ({ code, message })) : [];
    throw new Error("Cloudflare API request failed (HTTP " + response.status + "): " + JSON.stringify(errors));
  }
  return payload.result;
}

async function main() {
  const { stringify, parse } = await import("@iarna/toml");
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const project = await cloudflareGet("/accounts/" + accountId + "/pages/projects/" + PROJECT);
  const productionDbBinding = project?.deployment_configs?.production?.d1_databases?.DB;
  if (!productionDbBinding?.id) {
    throw new Error("Cloudflare Pages API production config has no DB binding; no deploy will be attempted.");
  }
  const database = await cloudflareGet("/accounts/" + accountId + "/d1/database/" + productionDbBinding.id);
  const source = cloudflareProjectToWranglerConfig(project, database);
  const isolated = configurePagesPreview(source);
  const output = stringify(isolated);
  const verified = parse(output);
  const previewDb = verified.env?.preview?.d1_databases?.find(binding => binding.binding === "DB");
  const previewBuckets = verified.env?.preview?.r2_buckets || [];
  if (verified.name !== STAGING_PROJECT ||
      verified.d1_databases?.find(binding => binding.binding === "DB")?.database_id !== STAGING_DATABASE_ID ||
      !(verified.r2_buckets || []).every(binding => binding.bucket_name === STAGING_BUCKET) ||
      previewDb?.database_id !== STAGING_DATABASE_ID ||
      !["MEDIA", "FEATURED_MEDIA"].every(binding => previewBuckets.some(item => item.binding === binding && item.bucket_name === STAGING_BUCKET)) ||
      !(verified.r2_buckets || []).every(binding => previewBuckets.some(item => item.binding === binding.binding && item.bucket_name === STAGING_BUCKET))) {
    throw new Error("Serialized Pages Preview config did not preserve the verified staging bindings.");
  }
  fs.writeFileSync("wrangler.toml", output, { mode: 0o600 });
  console.log(JSON.stringify({
    sourceProject: PROJECT,
    stagingProject: STAGING_PROJECT,
    productionDatabaseVerified: database.name === PRODUCTION_DATABASE_NAME,
    stagingDatabase: STAGING_DATABASE,
    stagingMediaBindings: (verified.r2_buckets || []).map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
    previewMediaBindings: previewBuckets.map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
    // Log variable NAMES only; values may contain sensitive configuration and are never emitted.
    previewPlainTextVariableNames: Object.keys(verified.env?.preview?.vars || {}).sort(),
    previewBindingsIsolated: true
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
