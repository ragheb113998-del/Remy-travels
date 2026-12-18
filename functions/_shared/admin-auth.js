/**
 * Admin session primitives shared by the Pages API dispatcher.
 * Keep cookie policy and signed-token validation in one testable module.
 */
const cookieName = "remy_admin_session";
const encoder = new TextEncoder();

function cookieValue(request, name) {
  const header = request.headers.get("Cookie") || "";
  const part = header.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
  if (!part) return "";
  try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(value) {
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base + "=".repeat((4 - base.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

export async function makeSession(secret, { now = Date.now(), ttlMs = 8 * 60 * 60 * 1000 } = {}) {
  if (typeof secret !== "string" || !secret) throw new TypeError("A session secret is required.");
  if (!Number.isFinite(now) || !Number.isFinite(ttlMs) || ttlMs <= 0) throw new TypeError("Session timing must be valid.");
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp: now + ttlMs })));
  return payload + "." + await sign(payload, secret);
}

export async function validSession(request, secret, { now = Date.now() } = {}) {
  if (typeof secret !== "string" || !secret || !Number.isFinite(now)) return false;
  const token = cookieValue(request, cookieName);
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;
  try {
    if ((await sign(payload, secret)) !== signature) return false;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return Number.isFinite(data.exp) && data.exp > now;
  } catch {
    return false;
  }
}

export function sessionCookie(value, maxAge = 28800) {
  const safeValue = String(value || "");
  const age = Number.isFinite(Number(maxAge)) ? Math.max(0, Math.floor(Number(maxAge))) : 0;
  return `${cookieName}=${encodeURIComponent(safeValue)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
}
