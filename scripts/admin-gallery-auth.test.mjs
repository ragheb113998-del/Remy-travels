import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");

test("gallery management routes are covered by the early default-deny session gate", () => {
  const authGate = source.indexOf("if (!isPublicApiRequest(path, method) &&");
  const managedGalleryRead = source.indexOf('if (path === "gallery/manage" && method === "GET")');
  const managedGalleryCreate = source.indexOf('if (path === "gallery/manage" && method === "POST")');
  const managedGalleryDelete = source.indexOf('if (galleryDeleteMatch && method === "DELETE")');

  assert.notEqual(authGate, -1, "early default-deny admin session gate must exist");
  for (const route of [managedGalleryRead, managedGalleryCreate, managedGalleryDelete]) {
    assert.notEqual(route, -1, "all gallery management handlers must exist");
    assert.ok(route > authGate, "gallery management handlers must execute only after the early gate has authorized the request");
  }
});

test("public gallery GET is explicitly allowlisted while management routes stay protected", () => {
  const policyStart = source.indexOf("function isPublicApiRequest");
  const policyEnd = source.indexOf("async function loadEurEgpRate");
  const policy = source.slice(policyStart, policyEnd);
  const authGate = source.indexOf("if (!isPublicApiRequest(path, method) &&");
  const publicGallery = source.indexOf('if (path === "gallery" && method === "GET")');
  const managedGallery = source.indexOf('if (path === "gallery/manage" && method === "GET")');

  assert.ok(policy.includes('"gallery"'), "public gallery GET must be in the exact public-read allow-list");
  assert.ok(publicGallery > -1 && publicGallery > authGate, "public gallery handler should be reached after the gate's allow-list decision");
  assert.ok(managedGallery > authGate, "gallery management handler must remain behind the gate");
});
