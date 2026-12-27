import test from "node:test";
import assert from "node:assert/strict";
import { makeSession, validSession, sessionCookie } from "../functions/_shared/admin-auth.js";

function requestWithCookie(value) {
  return new Request("https://remytravels.com/api/me", {
    headers: value ? { Cookie: value } : {}
  });
}

test("creates a signed admin session accepted with the matching secret", async () => {
  const token = await makeSession("test-session-secret", { now: 1_000, ttlMs: 60_000 });
  const response = await validSession(requestWithCookie(sessionCookie(token)), "test-session-secret", { now: 2_000 });
  assert.equal(response, true);
});

test("rejects missing, malformed and tampered session cookies", async () => {
  assert.equal(await validSession(requestWithCookie(""), "test-session-secret"), false);
  assert.equal(await validSession(requestWithCookie("remy_admin_session=broken"), "test-session-secret"), false);
  const token = await makeSession("test-session-secret");
  assert.equal(await validSession(requestWithCookie(sessionCookie(token + "x")), "test-session-secret"), false);
});

test("rejects sessions signed with a different secret", async () => {
  const token = await makeSession("first-secret");
  assert.equal(await validSession(requestWithCookie(sessionCookie(token)), "second-secret"), false);
});

test("rejects expired sessions", async () => {
  const token = await makeSession("test-session-secret", { now: 1_000, ttlMs: 1_000 });
  assert.equal(await validSession(requestWithCookie(sessionCookie(token)), "test-session-secret", { now: 2_001 }), false);
});

test("sets secure HttpOnly SameSite=Lax cookie attributes and clears on logout", () => {
  const active = sessionCookie("signed.token");
  assert.match(active, /HttpOnly/);
  assert.match(active, /Secure/);
  assert.match(active, /SameSite=Lax/);
  assert.match(active, /Max-Age=28800/);
  const cleared = sessionCookie("", 0);
  assert.match(cleared, /Max-Age=0/);
});

test("rejects oversized cookies and oversized session tokens", async () => {
  const token = await makeSession("test-session-secret");
  assert.equal(await validSession(requestWithCookie("x=".padEnd(8193, "x") + "; " + sessionCookie(token)), "test-session-secret"), false);
  assert.equal(await validSession(requestWithCookie(sessionCookie("a".repeat(600) + "." + "b".repeat(43))), "test-session-secret"), false);
});

test("rejects non-canonical or malformed base64url payloads and signatures", async () => {
  for (const token of ["%%%." + "A".repeat(43), "A.".repeat(1) + "A".repeat(43), "A".repeat(20) + "." + "A".repeat(42)]) {
    assert.equal(await validSession(requestWithCookie(sessionCookie(token)), "test-session-secret"), false);
  }
});

test("caps newly issued session lifetime at 24 hours", async () => {
  await assert.rejects(() => makeSession("test-session-secret", { ttlMs: 24 * 60 * 60 * 1000 + 1 }), /24 hours/);
});
