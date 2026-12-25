import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { videoEnabledPatchValue, shouldShowTourVideo } from "../functions/_shared/tour-video-state.js";

test("video PATCH false explicitly disables the video", () => {
  assert.equal(videoEnabledPatchValue({ video_enabled: false }), 0);
});

test("video PATCH true explicitly enables the video", () => {
  assert.equal(videoEnabledPatchValue({ video_enabled: true }), 1);
});

test("video PATCH without the field preserves the stored database value", () => {
  assert.equal(videoEnabledPatchValue({ name: "Updated tour" }), null);
  assert.equal(videoEnabledPatchValue({}), null);
});

test("public rendering requires a URL and an enabled flag", () => {
  assert.equal(shouldShowTourVideo({ video_url: "/api/media/video.mp4", video_enabled: 0 }), false);
  assert.equal(shouldShowTourVideo({ video_url: "/api/media/video.mp4", video_enabled: 1 }), true);
  assert.equal(shouldShowTourVideo({ video_url: "", video_enabled: 1 }), false);
  assert.equal(shouldShowTourVideo({ video_url: "/api/media/video.mp4" }), true);
});

test("native tour videos do not fetch media metadata before visitors choose to play", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /<video controls playsinline preload="none" src=/);
  assert.doesNotMatch(html, /<video controls playsinline preload="metadata" src=/);
});
