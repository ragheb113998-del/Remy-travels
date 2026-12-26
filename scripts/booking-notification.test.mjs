import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const api = await readFile(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");
const bookingRoutes = await readFile(new URL("../functions/_shared/booking-routes.js", import.meta.url), "utf8");
const homepage = await readFile(new URL("../index.html", import.meta.url), "utf8");
const admin = await readFile(new URL("../admin.html", import.meta.url), "utf8");
const docs = await readFile(new URL("../docs/WHATSAPP-BOOKING-NOTIFICATIONS.md", import.meta.url), "utf8");

test("booking API sends an owner-only best-effort Meta template after saving", () => {
  assert.match(bookingRoutes, /sendWhatsAppBookingTemplate/);
  assert.match(bookingRoutes, /WHATSAPP_BOOKING_ALERT_TO/);
  assert.match(bookingRoutes, /audience, message_id, status/);
  assert.ok(bookingRoutes.includes("return json({ ok: true, bookingCode: booking.reference, id: result.meta.last_row_id }, 201)"));
  assert.doesNotMatch(api, /WHATSAPP_ACCESS_TOKEN|WHATSAPP_PHONE_NUMBER_ID/);
});

test("booking form saves first and provides a customer-initiated WhatsApp link", () => {
  assert.match(homepage, /const endpoint=isCustom\?'\/api\/service-requests':'\/api\/bookings'/);
  assert.match(homepage, /await fetch\(endpoint/);
  assert.match(homepage, /bookingWhatsAppLink/);
  assert.match(homepage, /https:\/\/wa\.me\/201554185751\?text=/);
  assert.match(homepage, /يرجى تأكيد التوافر/);
  assert.match(homepage, /Please confirm availability/);
  assert.match(homepage, /encodeURIComponent\(bookingMessage\)/);
});

test("admin does not display automated WhatsApp delivery statuses", () => {
  assert.doesNotMatch(admin, /whatsapp_customer_status|whatsapp_owner_status|WhatsApp updates/);
  assert.match(admin, /Open tracking/);
});

test("documentation distinguishes automatic owner alerts from customer-initiated messages", () => {
  assert.match(docs, /owner-only automated alert/i);
  assert.match(docs, /customer must review the message and press Send themselves/i);
  assert.match(docs, /booking remains a request pending review/i);
  assert.match(docs, /WHATSAPP_BOOKING_ALERT_TO/);
  assert.match(docs, /browser does not call Meta or receive the access token/i);
});



test("unified tracking supports secure RT and RS references without exposing personal data", () => {
  const tracking = api.slice(api.indexOf('if (path === "booking-track"'), api.indexOf('if (path === "login"'));
  assert.ok(tracking.includes("if (/^RT-[A-F0-9]{32}$/.test(reference))"));
  assert.ok(tracking.includes("if (/^RS-[A-F0-9]{32}$/.test(reference))"));
  assert.ok(tracking.includes("json_extract(details, '$.requestReference')"));
  assert.doesNotMatch(tracking, /customer_name|contact|nationality|SELECT \*/);
  assert.ok(bookingRoutes.includes('crypto.randomUUID().replace(/-/g, "").toUpperCase()'));
});

test("customer tracking page accepts both new reference types", async () => {
  const trackingPage = await readFile(new URL("../booking-tracking.html", import.meta.url), "utf8");
  assert.ok(trackingPage.includes('pattern="(?:RT-[A-Fa-f0-9]{32}|RS-[A-Fa-f0-9]{32})"'));
});


test("service request confirmation displays its reference and unified tracking link", async () => {
  const homepage = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(homepage, /result\.requestCode/);
  assert.match(homepage, /service-request-confirmation/);
  assert.match(homepage, /booking-tracking\.html\?reference=/);
  assert.match(homepage, /not confirmed until our team issues official confirmation/i);
});


test("service request details stay valid JSON for reference lookup when oversized", () => {
  assert.match(bookingRoutes, /const serializedDetails = JSON\.stringify\(detailsData\)/);
  assert.match(bookingRoutes, /JSON\.stringify\(\{ requestReference: requestCode, note:/);
});
