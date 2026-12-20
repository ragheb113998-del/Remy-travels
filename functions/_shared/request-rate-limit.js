// Each Cloudflare Worker isolate performs rate-limit row cleanup at most once
// per ten-minute bucket, rather than issuing the same DELETE for every request.
let lastCleanupBucket = -1;

export function shouldCleanupRequestLimits(bucket) {
  const value = Number(bucket);
  if (!Number.isSafeInteger(value) || value < 0 || value % 10 !== 0 || value === lastCleanupBucket) {
    return false;
  }
  lastCleanupBucket = value;
  return true;
}
