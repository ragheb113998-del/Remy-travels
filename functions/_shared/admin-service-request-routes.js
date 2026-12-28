/**
 * Authenticated admin service-request handlers.
 * The dispatcher retains the session gate; database work and response contracts
 * live here so the route behavior can be tested without the Pages runtime.
 */

const ALLOWED_SERVICE_REQUEST_STATUSES = new Set(["new", "pending", "confirmed", "cancelled", "completed"]);

export async function listServiceRequests({ env, json }) {
  const rows = await env.DB.prepare(
    "SELECT * FROM service_requests ORDER BY created_at DESC LIMIT 500"
  ).all();
  return json({ requests: rows.results || [] });
}

export async function updateServiceRequestStatus({ request, env, json, body, requestId }) {
  const id = Number(requestId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return json({ error: "Invalid service request ID." }, 400);
  }
  const data = await body(request);
  if (!data || !ALLOWED_SERVICE_REQUEST_STATUSES.has(data.status)) {
    return json({ error: "Invalid request status." }, 400);
  }
  const result = await env.DB.prepare(
    "UPDATE service_requests SET status=?, updated_at=datetime('now') WHERE id=?"
  ).bind(data.status, id).run();
  if (!Number(result.meta?.changes || 0)) {
    return json({ error: "Service request not found." }, 404);
  }
  return json({ ok: true });
}
