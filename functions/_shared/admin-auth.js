/**
 * Admin session primitives shared by the Pages API dispatcher.
 * Keep cookie policy and signed-token validation in one testable module.
 */
const cookieName = "remy_admin_session";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const maxCookieHeaderLength = 8192;
const maxPayloadLength = 512;
const signatureLength = 43; // 32-byte HMAC-SHA256 encoded as unpadded base64url.

function cookieValue(request, name) {
  const header = request.headers.get("Cookie") || "";
  if (header.length > maxCookieHeaderLength) return "";
  const part = header.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
  if (!part) return "";
  try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}

function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new TypeError("Invalid base64url value.");
  }
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base + "=".repeat((4 - base.length % 4) % 4));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  if (toBase64Url(bytes) !== value) throw new TypeError("Non-canonical base64url value.");
  return bytes;
}

async function hmacKey(secret, usages) {
  return crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usages
  );
}

async function sign(value, secret) {
  const key = await hmacKey(secret, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

export async function makeSession(secret, { now = Date.now(), ttlMs = 8 * 60 * 60 * 1000 } = {}) {
  if (typeof secret !== "string" || !secret) throw new TypeError("A session secret is required.");
  if (!Number.isFinite(now) || !Number.isFinite(ttlMs) || ttlMs <= 0 || ttlMs > 24 * 60 * 60 * 1000) {
    throw new TypeError("Session timing must be valid and no longer than 24 hours.");
  }
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp: now + ttlMs })));
  return payload + "." + await sign(payload, secret);
}

export async function validSession(request, secret, { now = Date.now() } = {}) {
  if (typeof secret !== "string" || !secret || !Number.isFinite(now)) return false;
  const token = cookieValue(request, cookieName);
  if (token.length > maxPayloadLength + 1 + signatureLength) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || payload.length > maxPayloadLength || !/^[A-Za-z0-9_-]+$/.test(payload) ||
      signature.length !== signatureLength || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  try {
    const signatureBytes = fromBase64Url(signature);
    if (signatureBytes.length !== 32) return false;
    const key = await hmacKey(secret, ["verify"]);
    const authentic = await crypto.subtle.verify("HMAC", key, signatureBytes, encoder.encode(payload));
    if (!authentic) return false;
    const data = JSON.parse(decoder.decode(fromBase64Url(payload)));
    return !!data && typeof data === "object" && !Array.isArray(data) &&
      Number.isSafeInteger(data.exp) && data.exp > now && data.exp - now <= 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function sessionCookie(value, maxAge = 28800) {
  const safeValue = String(value || "");
  const age = Number.isFinite(Number(maxAge)) ? Math.max(0, Math.floor(Number(maxAge))) : 0;
  return `${cookieName}=${encodeURIComponent(safeValue)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
}
