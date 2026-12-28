import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin CSV exports use JavaScript CRLF escapes and UTF-8 BOM markers", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const separators = html.match(/\.join\('\\r\\n'\)/g) || [];
  const bomMarkers = html.match(/\\u[fF][eE][fF][fF]/g) || [];
  assert.equal(separators.length, 3, "booking, service-request and tour exports should use CRLF separators");
  assert.equal(bomMarkers.length, 3, "all CSV exports should include a UTF-8 BOM");
  assert.doesNotMatch(html, /\\\\r\\\\n/, "CSV separators must not contain doubled backslash sequences");
  assert.ok(html.includes("const csvCell=csvEscapeCell;"), "tour exports must reuse the formula-safe CSV cell formatter");
  assert.ok(html.includes(String.raw`const safe=/^\s*[=+\-@]/.test(text)`), "CSV cells must neutralize spreadsheet formulas");
});
