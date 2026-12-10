const VALID_STATUSES = new Set(["sent", "delivered", "read", "failed"]);

export function extractWhatsAppStatuses(payload) {
  const events = [];
  for (const entry of Array.isArray(payload?.entry) ? payload.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      const statuses = change?.value?.statuses;
      for (const item of Array.isArray(statuses) ? statuses : []) {
        const messageId = String(item?.id || "").trim();
        const status = String(item?.status || "").trim().toLowerCase();
        const timestamp = Number(item?.timestamp);
        if (!messageId || messageId.length > 512 || !VALID_STATUSES.has(status) || !Number.isFinite(timestamp) || timestamp <= 0) continue;
        const date = new Date(timestamp * 1000);
        if (!Number.isFinite(date.getTime())) continue;
        events.push({ messageId, status, statusAt: date.toISOString() });
      }
    }
  }
  return events;
}

export async function verifyWhatsAppSignature(rawBody, signatureHeader, appSecret) {
  const secret = String(appSecret || "");
  const match = /^sha256=([a-f0-9]{64})$/i.exec(String(signatureHeader || ""));
  if (!secret || !match || typeof crypto?.subtle?.verify !== "function") return false;
  const signature = new Uint8Array(match[1].match(/.{2}/g).map(byte => parseInt(byte, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(String(rawBody)));
}
