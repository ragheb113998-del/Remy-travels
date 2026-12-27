import fs from "node:fs";
import { parse, stringify } from "@iarna/toml";

const file = process.env.REMY_WRANGLER_CONFIG || "wrangler.toml";
const project = "remy-travels";
const stagingDatabase = "remy-travels-staging";
const stagingDatabaseId = "9abef412-0a80-4e32-9138-714330e3b214";
const stagingBucket = "remy-travels-staging-media";

const config = parse(fs.readFileSync(file, "utf8"));
if (config.name !== project) {
  throw new Error("Downloaded Pages config does not identify the existing production project remy-travels.");
}
const productionDatabases = config.d1_databases || [];
const productionDb = productionDatabases.find(binding => binding.binding === "DB");
if (!productionDb?.database_id || !productionDb?.database_name) {
  throw new Error("Downloaded production config is missing the DB binding; refusing to deploy an incomplete Pages config.");
}
if (productionDatabases.some(binding => binding.binding !== "DB")) {
  throw new Error("Unexpected additional production D1 binding found; preview isolation needs an explicit mapping.");
}
if (productionDb.database_id === stagingDatabaseId || productionDb.database_name === stagingDatabase) {
  throw new Error("Production DB binding unexpectedly points to the staging database.");
}

const productionBuckets = config.r2_buckets || [];
if (!productionBuckets.some(binding => ["MEDIA", "FEATURED_MEDIA"].includes(binding.binding))) {
  throw new Error("Downloaded production config is missing the media R2 bindings.");
}
if (productionBuckets.some(binding => !["MEDIA", "FEATURED_MEDIA"].includes(binding.binding))) {
  throw new Error("Unexpected additional production R2 binding found; preview isolation needs an explicit mapping.");
}
if (productionBuckets.some(binding => binding.bucket_name === stagingBucket)) {
  throw new Error("Production media binding unexpectedly points to the staging bucket.");
}

// This application only consumes DB, MEDIA, FEATURED_MEDIA and AI bindings.
// Fail closed if the downloaded production config contains another non-inheritable
// resource binding that would need its own preview-safe mapping.
for (const key of ["durable_objects", "hyperdrive", "kv_namespaces", "queues", "vectorize", "services", "analytics_engine_datasets"]) {
  if (config[key] !== undefined) throw new Error("Additional production binding '" + key + "' requires an explicit isolated preview mapping.");
}

config.env ??= {};
config.env.preview ??={};
// Pages Wrangler treats non-inheritable bindings as an environment-level set.
// Keep the harmless application variables and AI capability, but replace all
// storage bindings with the dedicated staging resources.
if (config.vars !== undefined) config.env.preview.vars = structuredClone(config.vars);
if (config.ai !== undefined) config.env.preview.ai = structuredClone(config.ai);
config.env.preview.d1_databases = [{
  binding: "DB",
  database_name: stagingDatabase,
  database_id: stagingDatabaseId
}];
const previewBucketNames = new Set(["MEDIA", "FEATURED_MEDIA"]);
for (const binding of productionBuckets) previewBucketNames.add(binding.binding);
config.env.preview.r2_buckets = [...previewBucketNames].map(binding => ({
  binding,
  bucket_name: stagingBucket,
  preview_bucket_name: stagingBucket
}));

const output = stringify(config);
const verified = parse(output);
const previewDb = verified.env?.preview?.d1_databases?.find(binding => binding.binding === "DB");
const previewBuckets = verified.env?.preview?.r2_buckets || [];
const productionDbAfter = (verified.d1_databases || []).find(binding => binding.binding === "DB");
const productionBucketNames = (verified.r2_buckets || []).map(binding => binding.bucket_name);
if (verified.name !== project ||
    previewDb?.database_id !== stagingDatabaseId ||
    previewDb?.database_name !== stagingDatabase ||
    !["MEDIA", "FEATURED_MEDIA"].every(binding => previewBuckets.some(item => item.binding === binding && item.bucket_name === stagingBucket)) ||
    productionDbAfter?.database_id !== productionDb.database_id ||
    productionBucketNames.includes(stagingBucket)) {
  throw new Error("Post-write Pages configuration isolation verification failed.");
}
fs.writeFileSync(file, output);
console.log(JSON.stringify({
  project,
  productionDatabase: productionDb.database_name,
  previewDatabase: stagingDatabase,
  productionMediaBindings: productionBuckets.map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
  previewMediaBindings: previewBuckets.map(binding => ({ binding: binding.binding, bucket: binding.bucket_name })),
  previewBindingsIsolated: true
}));
