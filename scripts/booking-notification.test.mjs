import test from "node:test";
import assert from "node:assert/strict";
import { buildWhatsAppConsentRecord, normalizeWhatsAppPhone, whatsappTemplateLocale, sendWhatsAppBookingTemplate } from "../functions/lib/booking-notifications.js";

test("normalizes international WhatsApp numbers without guessing a country code", () => {
  assert.equal(normalizeWhatsAppPhone("+20 155 418 5751"), "201554185751");
  assert.equal(normalizeWhatsAppPhone("0020-155-418-5751"), "201554185751");
  assert.equal(normalizeWhatsAppPhone("01554185751"), "");
  assert.equal(normalizeWhatsAppPhone("guest@example.com"), "");
});

test("maps the site Chinese locale to the WhatsApp locale format", () => {
  assert.equal(whatsappTemplateLocale("zh-CN"), "zh_CN");
  assert.equal(whatsappTemplateLocale("ar"), "ar");
  assert.equal(whatsappTemplateLocale("unknown"), "en");
});

test("does not send when WhatsApp credentials are not configured", async () => {
  let called = false;
  const result = await sendWhatsAppBookingTemplate({ env: {}, to: "+201554185751", fetchImpl: async () => { called = true; } });
  assert.equal(result.status, "not_configured");
  assert.equal(called, false);
});

test("sends a parameterized approved template using the guest locale", async () => {
  let request;
  const result = await sendWhatsAppBookingTemplate({
    env: { WHATSAPP_ACCESS_TOKEN: "test-token", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_BOOKING_TEMPLATE: "remy_booking_received" },
    to: "+20 155 418 5751",
    language: "ar",
    variables: ["Guest", "White Canyon", "2026-12-20", "2", "RT-ABC12345", "https://example.com/track"],
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ messages: [{ id: "wamid.test" }] }) };
    }
  });
  assert.equal(result.status, "accepted_by_meta");
  assert.match(request.url, /\/123\/messages$/);
  assert.equal(JSON.parse(request.options.body).template.language.code, "ar");
  assert.equal(JSON.parse(request.options.body).template.components[0].parameters.length, 6);
});

test("skips WhatsApp when the customer has not explicitly opted in", async () => {
  const result = await sendWhatsAppBookingTemplate({ env: { WHATSAPP_ACCESS_TOKEN: "token", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_BOOKING_TEMPLATE: "remy_booking_received" }, to: "", fetchImpl: async () => { throw new Error("must not send"); } });
  assert.equal(result.status, "skipped_no_whatsapp_number");
});
test("does not fall back to the customer template for an unconfigured owner alert", async () => {
  let called = false;
  const result = await sendWhatsAppBookingTemplate({
    env: { WHATSAPP_ACCESS_TOKEN: "token", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_BOOKING_TEMPLATE: "customer_template" },
    to: "+201554185751",
    templateName: null,
    fetchImpl: async () => { called = true; throw new Error("must not send"); }
  });
  assert.equal(result.status, "not_configured");
  assert.equal(called, false);
});

test("records affirmative WhatsApp consent with server-owned evidence", () => {
  assert.deepEqual(buildWhatsAppConsentRecord(true, "2026-12-10T12:00:00.000Z"), {
    whatsapp_opt_in: 1,
    consent_at: "2026-12-10T12:00:00.000Z",
    consent_source: "website_booking_form",
    consent_version: "whatsapp-booking-updates-v1"
  });
});

test("records no WhatsApp consent without creating consent evidence", () => {
  assert.deepEqual(buildWhatsAppConsentRecord(false, "2026-12-10T12:00:00.000Z"), {
    whatsapp_opt_in: 0,
    consent_at: null,
    consent_source: null,
    consent_version: null
  });
  assert.deepEqual(buildWhatsAppConsentRecord(undefined), {
    whatsapp_opt_in: 0,
    consent_at: null,
    consent_source: null,
    consent_version: null
  });
});

test("extracts only valid WhatsApp delivery status events", async () => {
  const { extractWhatsAppStatuses } = await import("../functions/lib/whatsapp-webhook.js");
  const events = extractWhatsAppStatuses({ entry: [{ changes: [{ value: { statuses: [
    { id: "wamid.1", status: "delivered", timestamp: "1796904000" },
    { id: "wamid.2", status: "read", timestamp: "1796904060" },
    { id: "wamid.3", status: "unknown", timestamp: "1796904060" },
    { status: "sent", timestamp: "1796904060" }
  ] } }] }] });
  assert.deepEqual(events, [
    { messageId: "wamid.1", status: "delivered", statusAt: new Date(1796904000 * 1000).toISOString() },
    { messageId: "wamid.2", status: "read", statusAt: new Date(1796904060 * 1000).toISOString() }
  ]);
});

test("verifies Meta webhook HMAC signatures and rejects invalid signatures", async () => {
  const { verifyWhatsAppSignature } = await import("../functions/lib/whatsapp-webhook.js");
  const raw = JSON.stringify({ object: "whatsapp_business_account" });
  const secret = "test-meta-app-secret";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifyWhatsAppSignature(raw, "sha256=" + hex, secret), true);
  assert.equal(await verifyWhatsAppSignature(raw, "sha256=" + "0".repeat(64), secret), false);
  assert.equal(await verifyWhatsAppSignature(raw, "sha256=" + hex, ""), false);
});
