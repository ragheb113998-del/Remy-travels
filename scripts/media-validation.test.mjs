import test from "node:test";
import assert from "node:assert/strict";
import { inspectMediaFile, parseMediaByteRange } from "../functions/_shared/media-validation.js";

test("accepts supported image signatures and rejects mismatches", () => {
  assert.equal(inspectMediaFile(Uint8Array.from([0xff,0xd8,0xff,0]), "image/jpeg").extension, "jpg");
  assert.equal(inspectMediaFile(Uint8Array.from([0,0,0,0,0x66,0x74,0x79,0x70,0x61,0x76,0x69,0x66]), "image/avif").kind, "image");
  assert.equal(inspectMediaFile(Uint8Array.from([0,0,0,0]), "image/png"), null);
});
test("accepts MP4 and WebM signatures only for matching video MIME types", () => {
  assert.equal(inspectMediaFile(Uint8Array.from([0,0,0,0,0x66,0x74,0x79,0x70]), "video/mp4").extension, "mp4");
  assert.equal(inspectMediaFile(Uint8Array.from([0x1a,0x45,0xdf,0xa3]), "video/webm").extension, "webm");
  assert.equal(inspectMediaFile(Uint8Array.from([0x1a,0x45,0xdf,0xa3]), "video/mp4"), null);
  assert.equal(inspectMediaFile(new Uint8Array([1]), "application/octet-stream"), null);
});
test("parses normal, open-ended and suffix byte ranges", () => {
  assert.deepEqual(parseMediaByteRange("bytes=2-5", 10), {offset:2,length:4,end:5,size:10});
  assert.deepEqual(parseMediaByteRange("bytes=7-", 10), {offset:7,length:3,end:9,size:10});
  assert.deepEqual(parseMediaByteRange("bytes=-4", 10), {offset:6,length:4,end:9,size:10});
  assert.deepEqual(parseMediaByteRange("bytes=-20", 10), {offset:0,length:10,end:9,size:10});
});
test("rejects malformed and unsatisfiable byte ranges", () => {
  for (const value of ["bytes=", "bytes=1-2,4-5", "items=1-2", "bytes=-0", "bytes=10-", "bytes=5-2", "bytes=abc-"]) {
    assert.equal(parseMediaByteRange(value, 10), null, value);
  }
  assert.equal(parseMediaByteRange("bytes=0-", 0), null);
});
