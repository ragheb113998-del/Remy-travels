import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin photo optimization composites transparency onto the REMY linen background", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const canvas = html.indexOf("const context=canvas.getContext('2d',{alpha:false});");
  const fillStyle = html.indexOf("context.fillStyle='#F4F0E8';", canvas);
  const fillRect = html.indexOf("context.fillRect(0,0,canvas.width,canvas.height);", canvas);
  const drawImage = html.indexOf("context.drawImage(bitmap,0,0,canvas.width,canvas.height);", canvas);
  assert.ok(canvas >= 0 && fillStyle > canvas && fillRect > fillStyle && drawImage > fillRect,
    "transparent PNG/AVIF images must be flattened onto the warm linen background before WebP encoding");
});
