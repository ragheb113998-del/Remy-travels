import test from "node:test";
import assert from "node:assert/strict";
import {
  createBooking,
  createServiceRequest,
  listBookings,
  updateBookingStatus
} from "../functions/_shared/booking-routes.js";

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json", ...extra }
});
const body = async request => {
  try { return await request.json(); } catch { return null; }
};
const allowRequest = async () => true;
const validTravelDate = value => value === "2027-01-10";

function mockDb({ changes = 1, rows = [] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return {
            async run() { return { meta: { last_row_id: 42, changes } }; },
            async all() { return { results: rows }; }
          };
        },
        async all() { calls.push({ sql, values: [] }); return { results: rows }; }
      };
    }
  };
}
function postRequest(payload) {
  return new Request("https://remytravels.com/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

test("creates a booking and preserves the RT reference response contract", async () => {
  const DB = mockDb();
  const response = await createBooking({
    request: postRequest({
      name: "Guest", contact: "guest@example.com", service: "White Canyon",
      nationality: "British", date: "2027-01-10", guests: 2, language: "en"
    }),
    env: { DB }, json, body, allowRequest, validTravelDate
  });
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.ok, true);
  assert.match(payload.bookingCode, /^RT-[A-F0-9]{32}$/);
  assert.equal(payload.id, 42);
  assert.equal(DB.calls.length, 2);
  assert.match(DB.calls[0].sql, /INSERT INTO bookings/);
  assert.equal(DB.calls[0].values[3], "British");
  assert.match(DB.calls[1].sql, /INSERT INTO whatsapp_message_statuses/);
  assert.equal(DB.calls[1].values[0], 42);
  assert.equal(DB.calls[1].values[2], "not_requested");
});

test("rejects invalid booking dates before writing to D1", async () => {
  const DB = mockDb();
  const response = await createBooking({
    request: postRequest({
      name: "Guest", contact: "guest@example.com", service: "White Canyon",
      nationality: "British", date: "2020-01-01", guests: 2
    }),
    env: { DB }, json, body, allowRequest, validTravelDate
  });
  assert.equal(response.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("creates a hotel service request with normalized international contact", async () => {
  const DB = mockDb();
  const request = new Request("https://remytravels.com/api/service-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestType: "hotel", name: "Guest", contact: "+20 155 418 5751", details: { hotel: "See Breeze" } })
  });
  const response = await createServiceRequest({ request, env: { DB }, json, body, allowRequest });
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.match(payload.requestCode, /^RS-[A-F0-9]{32}$/);
  assert.equal(DB.calls[0].values[2], "+201554185751");
  assert.match(DB.calls[0].sql, /INSERT INTO service_requests/);
});

test("rejects malformed hotel contact without writing to D1", async () => {
  const DB = mockDb();
  const request = new Request("https://remytravels.com/api/service-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestType: "hotel", name: "Guest", contact: "1554185751" })
  });
  const response = await createServiceRequest({ request, env: { DB }, json, body, allowRequest });
  assert.equal(response.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("lists bookings with the existing response envelope", async () => {
  const DB = mockDb({ rows: [{ id: 7, status: "new" }] });
  const response = await listBookings({ env: { DB }, json });
  assert.deepEqual(await response.json(), { bookings: [{ id: 7, status: "new" }] });
  assert.match(DB.calls[0].sql, /whatsapp_customer_status/);
});

test("updates only allowed booking statuses and returns 404 for missing rows", async () => {
  const DB = mockDb({ changes: 0 });
  const request = new Request("https://remytravels.com/api/bookings/999", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "confirmed" })
  });
  const response = await updateBookingStatus({ request, env: { DB }, json, body, bookingId: "999" });
  assert.equal(response.status, 404);
  assert.match(DB.calls[0].sql, /UPDATE bookings SET status/);
});

test("rejects unsupported booking status without writing to D1", async () => {
  const DB = mockDb();
  const request = new Request("https://remytravels.com/api/bookings/7", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "archived" })
  });
  const response = await updateBookingStatus({ request, env: { DB }, json, body, bookingId: "7" });
  assert.equal(response.status, 400);
  assert.equal(DB.calls.length, 0);
});


test("sends an owner alert to the configured WhatsApp destination after the booking is saved", async () => {
  const DB = mockDb();
  let sentBody;
  const response = await createBooking({
    request: postRequest({
      name: "Guest", contact: "guest@example.com", service: "White Canyon",
      nationality: "British", date: "2027-01-10", guests: 2, language: "en"
    }),
    env: {
      DB,
      WHATSAPP_BOOKING_ALERT_TO: "+201280988388",
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "test-phone-id",
      WHATSAPP_BOOKING_TEMPLATE: "remy_new_booking"
    },
    json, body, allowRequest, validTravelDate,
    fetchImpl: async (url, options) => {
      sentBody = JSON.parse(options.body);
      return { ok: true, json: async () => ({ messages: [{ id: "wamid.test" }] }) };
    }
  });
  assert.equal(response.status, 201);
  assert.equal(sentBody.to, "201280988388");
  assert.equal(sentBody.template.name, "remy_new_booking");
  assert.equal(sentBody.template.components[0].parameters.length, 6);
  assert.equal(DB.calls[1].values[1], "wamid.test");
  assert.equal(DB.calls[1].values[2], "accepted_by_meta");
});

test("a WhatsApp provider failure never prevents a booking from being saved", async () => {
  const DB = mockDb();
  const response = await createBooking({
    request: postRequest({
      name: "Guest", contact: "guest@example.com", service: "White Canyon",
      nationality: "British", date: "2027-01-10", guests: 2
    }),
    env: {
      DB,
      WHATSAPP_BOOKING_ALERT_TO: "+201280988388",
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "test-phone-id",
      WHATSAPP_BOOKING_TEMPLATE: "remy_new_booking"
    },
    json, body, allowRequest, validTravelDate,
    fetchImpl: async () => ({ ok: false, status: 500, text: async () => "provider error" })
  });
  assert.equal(response.status, 201);
  assert.equal(DB.calls.length, 2);
  assert.equal(DB.calls[1].values[2], "failed");
});
