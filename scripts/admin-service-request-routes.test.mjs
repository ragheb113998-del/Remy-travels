import test from "node:test";
import assert from "node:assert/strict";
import {
  listServiceRequests,
  updateServiceRequestStatus
} from "../functions/_shared/admin-service-request-routes.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json" }
});
const body = async request => {
  try { return await request.json(); } catch { return null; }
};

function mockDb({ rows = [], changes = 1 } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async all() {
          calls.push({ sql, values: [] });
          return { results: rows };
        },
        bind(...values) {
          calls.push({ sql, values });
          return { async run() { return { meta: { changes } }; } };
        }
      };
    }
  };
}

function patchRequest(status) {
  return new Request("https://remytravels.com/api/service-requests/42", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
}

test("lists service requests using the existing response envelope and limit", async () => {
  const DB = mockDb({ rows: [{ id: 42, request_type: "hotel", status: "new" }] });
  const response = await listServiceRequests({ env: { DB }, json });
  assert.deepEqual(await response.json(), { requests: [{ id: 42, request_type: "hotel", status: "new" }] });
  assert.match(DB.calls[0].sql, /ORDER BY created_at DESC LIMIT 500/);
});

test("updates a service request to an allowed status", async () => {
  const DB = mockDb();
  const response = await updateServiceRequestStatus({
    request: patchRequest("confirmed"), env: { DB }, json, body, requestId: "42"
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(DB.calls[0].values, ["confirmed", 42]);
  assert.match(DB.calls[0].sql, /UPDATE service_requests SET status/);
});

test("rejects an unsupported service-request status without writing to D1", async () => {
  const DB = mockDb();
  const response = await updateServiceRequestStatus({
    request: patchRequest("archived"), env: { DB }, json, body, requestId: "42"
  });
  assert.equal(response.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("returns not found when the service request does not exist", async () => {
  const DB = mockDb({ changes: 0 });
  const response = await updateServiceRequestStatus({
    request: patchRequest("completed"), env: { DB }, json, body, requestId: "999"
  });
  assert.equal(response.status, 404);
});

test("rejects malformed or unsafe service request IDs before writing to D1", async () => {
  for (const requestId of ["0", "-1", "1.5", "abc", "9007199254740992"]) {
    const DB = mockDb();
    const response = await updateServiceRequestStatus({
      request: patchRequest("confirmed"), env: { DB }, json, body, requestId
    });
    assert.equal(response.status, 400, requestId);
    assert.equal(DB.calls.length, 0, requestId);
  }
});;
