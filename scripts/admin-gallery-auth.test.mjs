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
    assert.ok(route > authGate, "gallery management handlers must execute only after admin authentication");
  }
});

test("public gallery remains explicitly allowlisted", () => {
  const policy = source.slice(source.indexOf("function isPublicApiRequest"), source.indexOf("async function loadEurEgpRate"));
  const publicGallery = source.indexOf('if (path === "gallery" && method === "GET")');
  const authGate = source.indexOf("if (!isPublicApiRequest(path, method) &&");

  assert.ok(policy.includes('"gallery"'), "public gallery GET must be included in the exact public-read allow-list");
  assert.ok(publicGallery > -1 && publicGallery < authGate, "public gallery handler must remain before protected routes");
});
