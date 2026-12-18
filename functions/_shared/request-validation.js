/**
 * Shared request parsing and date validation for REMY Pages Functions.
 * Keep these helpers runtime-neutral so they can be covered by Node tests.
 */

export async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function validTravelDate(value, today = new Date().toISOString().slice(0, 10)) {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  return value >= today;
}
