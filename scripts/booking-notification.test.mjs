import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const api = await readFile(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");
const homepage = await readFile(new URL("../index.html", import.meta.url), "utf8");
const admin = await readFile(new URL("../admin.html", import.meta.url), "utf8");
const docs = await readFile(new URL("../docs/WHATSAPP-BOOKING-NOTIFICATIONS.md", import.meta.url), "utf8");

test("booking API stores requests without Meta WhatsApp delivery dependencies", () => {
  assert.doesNotMatch(api, /sendWhatsAppBookingTemplate|WHATSAPP_ACCESS_TOKEN|WHATSAPP_PHONE_NUMBER_ID|whatsapp-webhook|verifyWhatsAppSignature|buildWhatsAppConsentRecord|consent\.whatsapp/);
  assert.match(api, /return json\(\{ ok: true, bookingCode: booking\.reference, id: result\.meta\.last_row_id \}, 201\)/);
});

test("booking form saves first and provides a customer-initiated WhatsApp link", () => {
  assert.match(homepage, /const endpoint=isCustom\?'\/api\/service-requests':'\/api\/bookings'/);\n  assert.match(homepage, /await fetch\(endpoint/);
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

test("documentation makes clear that sending is optional and booking remains pending review", () => {
  assert.match(docs, /must press Send themselves/i);
  assert.match(docs, /booking remains a request pending review/i);
  assert.match(docs, /No Meta access token/i);
});
