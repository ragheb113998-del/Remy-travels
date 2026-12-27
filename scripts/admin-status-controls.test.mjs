import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("booking and service status controls are identifiable and recover from failed updates", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  assert.match(html, /Booking status for '\\+esc\(b\.booking_code/);
  assert.match(html, /Update status for service request '\\+esc\(v\.requestReference/);
  assert.match(html, /data-current-status=/);
  assert.match(html, /window\.setStatus=async\(id,status,control\)/);
  assert.match(html, /window\.setServiceStatus=async\(id,status,control\)/);
  assert.equal((html.match(/const allowed=\['new','pending','confirmed','cancelled','completed'\]/g) || []).length, 2);
  assert.equal((html.match(/control\.disabled=true/g) || []).length, 2);
  assert.equal((html.match(/control\.value=previous/g) || []).length, 2);
  assert.equal((html.match(/finally\{if\(control\?\.isConnected\)control\.disabled=false\}/g) || []).length, 2);
  assert.equal((html.match(/Status saved, but the list could not refresh/g) || []).length, 2);
});
