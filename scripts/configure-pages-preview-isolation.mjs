import fs from "node:fs";
import { parse, stringify } from "@iarna/toml";

const file = process.env.REMY_WRANGLER_CONFIG || "wrangler.toml";
const project = "remy-travels";
const stagingDatabase = "remy-travels-staging";
const stagingDatabaseId = "9abef412-0a80-4e32-9138-714330e3b214";
const stagingBucket = "remy-travels-staging-media";

const source = fs.readFileSync(file, "utf8");
const config = parse(source);
if (config.name !== project) {
  throw new Error("Downloaded Pages config does not identify the existing production project remy-travels.");
}
const productionDb = (config.d1_databases || []).find(binding => binding.binding === "DB");
const productionMedia = (config.r2_buckets || []).find(binding => binding.binding === "MEDIA");
if (!productionDb?.database_id || !productionDb?.database_name) {
  throw new Error("Downloaded production config is missing the DB binding; refusing to deploy an incomplete Pages config.");
}
if (productionDb.database_id === stagingDatabaseId || productionDb.database_name === stagingDatabase) {
  throw new Error("Production DB binding unexpectedly points to the staging database.");
}
if (!productionMedia?.bucket_name || productionMedia.bucket_name === stagingBucket) {
  throw new Error("Downloaded production config is missing a distinct MEDIA R2 binding; refusing to risk production media isolation.");
}

config.env ??= {};
config.env.preview ??= {};
config.env.preview.d1_databases = [{
  binding: "DB",
  database_name: stagingDatabase,
  database_id: stagingDatabaseId
}];
config.env.preview.r2_buckets = [{
  binding: "MEDIA",
  bucket_name: stagingBucket,
  preview_bucket_name: stagingBucket
}];

const output = stringify(config);
const verified = parse(output);
const previewDb = verified.env?.preview?.d1_databases?.find(binding => binding.binding === "DB");
const previewMedia = verified.env?.preview?.r2_buckets?.find(binding => binding.binding === "MEDIA");
if (verified.name !== project ||
    previewDb?.database_id !== stagingDatabaseId ||
    previewDb?.database_name !== stagingDatabase ||
    previewMedia?.bucket_name !== stagingBucket ||
    verified.d1_databases.find(binding => binding.binding === "DB").database_id !== productionDb.database_id ||
    verified.r2_buckets.find(binding => binding.binding === "MEDIA").bucket_name !== productionMedia.bucket_name) {
  throw new Error("Post-write Pages configuration isolation verification failed.");
}
fs.writeFileSync(file, output);
console.log(JSON.stringify({
  project,
  productionDatabase: productionDb.database_name,
  previewDatabase: stagingDatabase,
  productionMediaBucket: productionMedia.bucket_name,
  previewMediaBucket: stagingBucket,
  previewBindingsIsolated: true
}));
