import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = "remy-travels";
const STAGING_DATABASE = "remy-travels-staging";
const STAGING_DATABASE_ID = "9abef412-0a80-4e32-9138-714330e3b214";
const STAGING_BUCKET = "remy-travels-staging-media";

export function configurePagesPreview(config) {
  const result = structuredClone(config);
  if (result.name !== PROJECT) {
    throw new Error("Downloaded Pages config does not identify the existing production project remy-travels.");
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
  if (productionBuckets.some(binding => !["MEDIA", "FEATURED_MEDIA"].includes(binding.binding))) {
    throw new Error("Unexpected additional production R2 binding found; preview isolation needs an explicit mapping.");
  }
  if (productionBuckets.some(binding => binding.bucket_name === STAGING_BUCKET)) {
    throw new Error("Production media binding unexpectedly points to the staging bucket.");
  }

  // This application only consumes DB, MEDIA, FEATURED_MEDIA and AI bindings.
  // Fail closed if another production resource needs a separate preview-safe mapping.
  for (const key of ["durable_objects", "hyperdrive", "kv_namespaces", "queues", "vectorize", "services", "analytics_engine_datasets"]) {
    if (result[key] !== undefined) {
      throw new Error("Additional production binding '" + key + "' requires an explicit isolated preview mapping.");
    }
  }

  result.env ??= {};
  result.env.preview ??= {};
  // Pages Wrangler treats non-inheritable bindings as an environment-level set.
  // Keep application variables and AI, but replace every storage binding.
  if (result.vars !== undefined) result.env.preview.vars = structuredClone(result.vars);
  if (result.ai !== undefined) result.env.preview.ai = structuredClone(result.ai);
  result.env.preview.d1_databases = [{
    binding: "DB",
    database_name: STAGING_DATABASE,
    database_id: STAGING_DATABASE_ID
  }];
  const previewBucketNames = new Set(["MEDIA", "FEATURED_MEDIA"]);
  for (const binding of productionBuckets) previewBucketNames.add(binding.binding);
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
      !["MEDIA", "FEATURED_MEDIA"].every(binding => previewBuckets.some(item => item.binding === binding && item.bucket_name === STAGING_BUCKET)) ||
      productionDbAfter?.database_id !== productionDb.database_id ||
      productionBucketNames.includes(STAGING_BUCKET)) {
    throw new Error("Post-write Pages configuration isolation verification failed.");
  }
  return result;
}

async function main() {
  const { parse, stringify } = await import("@iarna/toml");
  const file = process.env.REMY_WRANGLER_CONFIG || "wrangler.toml";
  const config = parse(fs.readFileSync(file, "utf8"));
  const isolated = configurePagesPreview(config);
  const output = stringify(isolated);
  const verified = parse(output);
  const previewDb = verified.env?.preview?.d1_databases?.find(binding => binding.binding === "DB");
  const previewBuckets = verified.env?.preview?.r2_buckets || [];
  if (verified.name !== PROJECT ||
      previewDb?.database_id !== STAGING_DATABASE_ID ||
      !["MEDIA", "FEATURED_MEDIA"].every(binding => previewBuckets.some(item => item.binding === binding && item.bucket_name === STAGING_BUCKET))) {
    throw new Error("Serialized Pages Preview config did not preserve the verified staging bindings.");
  }
  fs.writeFileSync(file, output);
  console.log(JSON.stringify({
    project: PROJECT,
    productionDatabase: verified.d1_databases.find(binding => binding.binding === "DB").database_name,
    previewDatabase: STAGING_DATABASE,
    productionMediaBindings: (verified.r2_buckets || []).map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
    previewMediaBindings: previewBuckets.map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
    previewBindingsIsolated: true
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
