import test from "node:test";
import assert from "node:assert/strict";
import { shouldCleanupRequestLimits } from "../functions/_shared/request-rate-limit.js";

test("rate-limit cleanup runs once per ten-minute bucket per isolate", () => {
  assert.equal(shouldCleanupRequestLimits(10), true);
  assert.equal(shouldCleanupRequestLimits(10), false);
  assert.equal(shouldCleanupRequestLimits(11), false);
  assert.equal(shouldCleanupRequestLimits(20), true);
  assert.equal(shouldCleanupRequestLimits(20), false);
});

test("invalid and non-cleanup buckets never trigger cleanup", () => {
  assert.equal(shouldCleanupRequestLimits(-10), false);
  assert.equal(shouldCleanupRequestLimits(9), false);
  assert.equal(shouldCleanupRequestLimits(10.5), false);
  assert.equal(shouldCleanupRequestLimits(Number.NaN), false);
});
