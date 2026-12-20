import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");

test("gallery management routes are behind the global admin session gate", () => {
  const authGate = source.indexOf('if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET)))');
  const managedGalleryRead = source.indexOf('if (path === "gallery/manage" && method === "GET")');
  const managedGalleryCreate = source.indexOf('if (path === "gallery/manage" && method === "POST")');
  const managedGalleryDelete = source.indexOf('if (galleryDeleteMatch && method === "DELETE")');

  assert.notEqual(authGate, -1, "global admin session gate must exist");
  for (const route of [managedGalleryRead, managedGalleryCreate, managedGalleryDelete]) {
    assert.notEqual(route, -1, "all gallery management handlers must exist");
    assert.ok(route > authGate, "gallery management handlers must execute only after admin authentication");
  }
});

test("public gallery remains available before the admin session gate", () => {
  const authGate = source.indexOf('if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET)))');
  const publicGallery = source.indexOf('if (path === "gallery" && method === "GET")');
  assert.notEqual(publicGallery, -1);
  assert.ok(publicGallery < authGate, "public gallery read must remain public");
});
