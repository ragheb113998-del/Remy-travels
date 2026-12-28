import test from "node:test";
import assert from "node:assert/strict";
import { cairoCalendarDate, readJsonBody, validTravelDate } from "../functions/_shared/request-validation.js";

test("uses the Cairo calendar date when UTC is still on the previous day", () => {
  const instant = new Date("2026-12-17T22:30:00.000Z");
  assert.equal(instant.toISOString().slice(0, 10), "2026-12-17");
  assert.equal(cairoCalendarDate(instant), "2026-12-18");
  assert.equal(validTravelDate("2026-12-18", cairoCalendarDate(instant)), true);
});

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

test("reads UTF-8 JSON split across stream chunks", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ name: "رحّالة" }));
  const split = 9;
  const request = new Request("https://example.test/api", {
    method: "POST",
    duplex: "half",
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      }
    })
  });
  assert.deepEqual(await readJsonBody(request), { name: "رحّالة" });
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

test("stops reading an oversized streamed body without Content-Length", async () => {
  let cancelled = false;
  const request = new Request("https://example.test/api", {
    method: "POST",
    duplex: "half",
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"name":"' + "x".repeat(40)));
      },
      cancel() {
        cancelled = true;
      }
    })
  });
  assert.equal(await readJsonBody(request, 32), null);
  assert.equal(cancelled, true);
});

test("rejects oversized declared content length before parsing", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": "9999" },
    body: JSON.stringify({ name: "Guest" })
  });
  assert.equal(await readJsonBody(request, 64), null);
});

test("rejects invalid byte limits", async () => {
  const request = new Request("https://example.test/api", {
    method: "POST",
    body: "{}"
  });
  assert.equal(await readJsonBody(request, -1), null);
  assert.equal(await readJsonBody(request, 1.5), null);
});
