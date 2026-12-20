import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBody, validTravelDate } from "../functions/_shared/request-validation.js";

test("accepts a valid future ISO calendar date", () => {
  assert.equal(validTravelDate("2027-01-10", "2026-12-18"), true);
});

test("accepts today as a travel date", () => {
  assert.equal(validTravelDate("2026-12-18", "2026-12-18"), true);
});

test("rejects past, malformed, and impossible calendar dates", () => {
  for (const value of ["2026-12-17", "2027-1-10", "2027-02-29", "not-a-date", "", null, 20270110]) {
    assert.equal(validTravelDate(value, "2026-12-18"), false, String(value));
  }
});

test("reads valid JSON request bodies", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Guest" })
  });
  assert.deepEqual(await readJsonBody(request), { name: "Guest" });
});

test("returns null for malformed JSON request bodies", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid"
  });
  assert.equal(await readJsonBody(request), null);
});

test("rejects JSON bodies above the configured byte limit", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "x".repeat(40) })
  });
  assert.equal(await readJsonBody(request, 32), null);
});

test("rejects oversized declared content length before parsing", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": "9999" },
    body: JSON.stringify({ name: "Guest" })
  });
  assert.equal(await readJsonBody(request, 64), null);
});
