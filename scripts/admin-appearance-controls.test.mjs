import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin Appearance controls can override the dashboard accent tokens", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const root = html.match(/:root\s*\{[^}]*--green:[^;]+;[^}]*--gold:[^;]+;[^}]*\}/s);
  assert.ok(root, "dashboard root color tokens should be declared");
  assert.doesNotMatch(root[0].match(/--green:[^;]+;/)[0], /!important/,
    "--green must remain adjustable by the Appearance controls");
  assert.doesNotMatch(root[0].match(/--gold:[^;]+;/)[0], /!important/,
    "--gold must remain adjustable by the Appearance controls");
  assert.match(html, /style\.setProperty\('--green',primary\)/);
  assert.match(html, /style\.setProperty\('--gold',accent\)/);
  assert.match(html, /localStorage\.setItem\('remy-studio-colors'/);
});
