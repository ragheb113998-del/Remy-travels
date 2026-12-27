/**
 * Shared request parsing and date validation for REMY Pages Functions.
 * Keep these helpers runtime-neutral so they can be covered by Node tests.
 */

export const MAX_JSON_BODY_BYTES = 256 * 1024;

export async function readJsonBody(request, maxBytes = MAX_JSON_BODY_BYTES) {
  const limit = Number(maxBytes);
  if (!Number.isSafeInteger(limit) || limit < 0) return null;

  try {
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > limit) return null;

    if (!request.body) return null;
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        await reader.cancel();
        return null;
      }
      totalBytes += value.byteLength;
      if (totalBytes > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function cairoCalendarDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export function validTravelDate(value, today = cairoCalendarDate()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  return value >= today;
}
