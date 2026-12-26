/**
 * Booking and service-request route handlers.
 * These functions preserve the existing API response contracts and D1 queries.
 * Runtime dependencies are injected by the Pages API dispatcher for easy testing.
 */
import { sendWhatsAppBookingTemplate } from "../lib/booking-notifications.js";

export async function createBooking({ request, env, json, body, allowRequest, validTravelDate, fetchImpl = fetch }) {
  if (!(await allowRequest(env.DB, request, "booking", 8))) {
    return json({ error: "Too many requests. Please wait one minute and try again." }, 429, { "Retry-After": "60" });
  }
  const data = await body(request);
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !String(data.name || "").trim() || !String(data.contact || "").trim() ||
      !String(data.service || "").trim() || !String(data.nationality || "").trim() ||
      !validTravelDate(data.date)) {
    return json({ error: "Enter a valid future travel date and provide name, contact, nationality and requested service." }, 400);
  }
  if (String(data.name).trim().length > 120 || String(data.contact).trim().length > 160 ||
      String(data.service).trim().length > 180 || String(data.nationality).trim().length > 80) {
    return json({ error: "One or more booking fields exceed the allowed length." }, 400);
  }
  const guests = Number(data.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    return json({ error: "Choose between 1 and 20 travellers." }, 400);
  }
  const nationality = String(data.nationality).trim().slice(0, 80);
  const supportedLanguages = new Set(["en", "ar", "ru", "pl", "fr", "es", "de"]);
  const language = supportedLanguages.has(String(data.language || "")) ? String(data.language) : "en";
  const booking = {
    name: String(data.name).trim().slice(0, 120),
    contact: String(data.contact).trim().slice(0, 160),
    service: String(data.service).trim().slice(0, 180),
    date: String(data.date || "").slice(0, 20),
    guests,
    reference: "RT-" + crypto.randomUUID().replace(/-/g, "").toUpperCase(),
    language
  };
  const result = await env.DB.prepare(`INSERT INTO bookings
    (booking_code, customer_name, contact, nationality, language, service_type, service_name, travel_date, guests, pickup_location, duration, budget, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(booking.reference, booking.name, booking.contact, nationality, language,
      String(data.serviceType || "tour").slice(0, 40), booking.service,
      booking.date, guests,
      String(data.pickup || "").slice(0, 160), String(data.duration || "").slice(0, 80),
      String(data.budget || "").slice(0, 80), String(data.notes || "").slice(0, 2000))
    .run();

  // Owner alerts are best-effort: Meta/API or status-log failures must never undo a saved booking.
  try {
    const alert = await sendWhatsAppBookingTemplate({
      env,
      to: env.WHATSAPP_BOOKING_ALERT_TO,
      language: "en",
      variables: [booking.reference, booking.name, booking.service, booking.date, String(guests), nationality],
      fetchImpl
    });
    const status = alert.status === "skipped_no_whatsapp_number" ? "not_requested" : alert.status;
    await env.DB.prepare(`INSERT INTO whatsapp_message_statuses
      (booking_id, audience, message_id, status, status_timestamp)
      VALUES (?, 'owner', ?, ?, datetime('now'))`)
      .bind(result.meta.last_row_id, alert.messageId || null, status)
      .run();
  } catch (error) {
    console.error("REMY booking owner notification could not be recorded:", error?.message || "unknown error");
  }

  return json({ ok: true, bookingCode: booking.reference, id: result.meta.last_row_id }, 201);
}

export async function createServiceRequest({ request, env, json, body, allowRequest }) {
  if (!(await allowRequest(env.DB, request, "service", 8))) {
    return json({ error: "Too many requests. Please wait one minute and try again." }, 429, { "Retry-After": "60" });
  }
  const data = await body(request);
  const allowedTypes = ["hotel", "transfer", "airport", "custom_trip"];
  const requestType = String(data?.requestType || "custom_trip");
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !allowedTypes.includes(requestType) || !String(data.name || "").trim() ||
      !String(data.contact || "").trim()) {
    return json({ error: "A valid request type, name and contact are required." }, 400);
  }
  if (String(data.name).trim().length > 120 || String(data.contact).trim().length > 160) {
    return json({ error: "Name or contact exceeds the allowed length." }, 400);
  }
  if (data.details !== undefined && (data.details === null || typeof data.details !== "object" || Array.isArray(data.details))) {
    return json({ error: "Request details must be an object." }, 400);
  }
  const normalizedContact = String(data.contact || "").replace(/[\s().-]/g, "");
  if (requestType === "hotel" && !/^\+[1-9]\d{7,14}$/.test(normalizedContact)) {
    return json({ error: "Please enter a WhatsApp number in international format, including the + country code." }, 400);
  }
  // Random 128-bit public reference; legacy timestamp-based RS references remain admin-only.
  const requestCode = "RS-" + crypto.randomUUID().replace(/-/g, "").toUpperCase();
  const detailsData = { requestReference: requestCode, ...(data.details && typeof data.details === "object" ? data.details : {}) };
  detailsData.requestReference = requestCode;
  const serializedDetails = JSON.stringify(detailsData);
  const details = serializedDetails.length <= 5000
    ? serializedDetails
    : JSON.stringify({ requestReference: requestCode, note: "Additional details omitted because the request exceeded the storage limit." });
  const result = await env.DB.prepare("INSERT INTO service_requests (request_type, customer_name, contact, details) VALUES (?, ?, ?, ?)")
    .bind(requestType, String(data.name).trim().slice(0, 120), (requestType === "hotel" ? normalizedContact : String(data.contact).trim()).slice(0, 160), details.slice(0, 5000))
    .run();
  return json({ ok: true, requestCode, id: result.meta.last_row_id }, 201);
}

export async function listBookings({ env, json }) {
  const rows = await env.DB.prepare(`SELECT b.*,
    (SELECT status FROM whatsapp_message_statuses WHERE booking_id=b.id AND audience='customer' ORDER BY id DESC LIMIT 1) AS whatsapp_customer_status,
    (SELECT status FROM whatsapp_message_statuses WHERE booking_id=b.id AND audience='owner' ORDER BY id DESC LIMIT 1) AS whatsapp_owner_status
    FROM bookings b ORDER BY b.created_at DESC LIMIT 500`).all();
  const bookings = rows.results || [];
  return json({ bookings }, 200, { "Cache-Control": "no-store" });
}

export async function updateBookingStatus({ request, env, json, body, bookingId }) {
  const data = await body(request);
  const allowed = ["new", "pending", "confirmed", "cancelled", "completed"];
  if (!data || !allowed.includes(data.status)) return json({ error: "Invalid booking status." }, 400);
  const result = await env.DB.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(data.status, Number(bookingId)).run();
  if (!Number(result.meta?.changes || 0)) return json({ error: "Booking not found." }, 404);
  return json({ ok: true });
}
