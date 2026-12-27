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

function serviceRequest(payload) {
  return new Request("https://remytravels.com/api/service-requests", {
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
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0].sql, /INSERT INTO bookings/);
  assert.equal(DB.calls[0].values[3], "British");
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

test("accepts airport, transfer and custom-trip enquiry types with structured details", async () => {
  for (const requestType of ["airport", "transfer", "custom_trip"]) {
    const DB = mockDb();
    const details = {
      interest: requestType === "airport" ? "Airport transfer" : requestType === "transfer" ? "Intercity transfer / limousine" : "Custom combination",
      date: "2027-01-10",
      travellers: "5+",
      notes: "Staging contract test"
    };
    const response = await createServiceRequest({
      request: serviceRequest({ requestType, name: "Guest", contact: "guest@example.invalid", details }),
      env: { DB }, json, body, allowRequest
    });
    const payload = await response.json();
    assert.equal(response.status, 201);
    assert.match(payload.requestCode, /^RS-[A-F0-9]{32}$/);
    assert.equal(DB.calls[0].values[0], requestType);
    assert.equal(DB.calls[0].values[1], "Guest");
    assert.deepEqual(JSON.parse(DB.calls[0].values[3]).interest, details.interest);
    assert.deepEqual(JSON.parse(DB.calls[0].values[3]).date, details.date);
    assert.deepEqual(JSON.parse(DB.calls[0].values[3]).travellers, details.travellers);
  }
});

test("rejects unknown service request types and non-object details without writing to D1", async () => {
  for (const payload of [
    { requestType: "unknown", name: "Guest", contact: "guest@example.invalid" },
    { requestType: "transfer", name: "Guest", contact: "guest@example.invalid", details: ["not", "an", "object"] }
  ]) {
    const DB = mockDb();
    const response = await createServiceRequest({
      request: serviceRequest(payload), env: { DB }, json, body, allowRequest
    });
    assert.equal(response.status, 400);
    assert.equal(DB.calls.length, 0);
  }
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

test("rejects malformed or unsafe booking IDs before writing to D1", async () => {
  for (const bookingId of ["0", "-1", "1.5", "abc", "9007199254740992"]) {
    const DB = mockDb();
    const request = new Request("https://remytravels.com/api/bookings/" + encodeURIComponent(bookingId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "confirmed" })
    });
    const response = await updateBookingStatus({ request, env: { DB }, json, body, bookingId });
    assert.equal(response.status, 400, bookingId);
    assert.equal(DB.calls.length, 0, bookingId);
  }
});;
