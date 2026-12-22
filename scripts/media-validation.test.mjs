import test from "node:test";
import assert from "node:assert/strict";
import { inspectMediaFile, parseMediaByteRange } from "../functions/_shared/media-validation.js";

test("accepts supported image signatures and rejects mismatches", () => {
  assert.equal(inspectMediaFile(Uint8Array.from([0xff,0xd8,0xff,0]), "image/jpeg").extension, "jpg");
  assert.equal(inspectMediaFile(Uint8Array.from([0,0,0,0,0x66,0x74,0x79,0x70,0x61,0x76,0x69,0x66]), "image/avif").kind, "image");
  assert.equal(inspectMediaFile(Uint8Array.from([0,0,0,0]), "image/png"), null);
  assert.equal(inspectMediaFile(new TextEncoder().encode("GIF89a"), "image/gif").extension, "gif");
  assert.equal(inspectMediaFile(new TextEncoder().encode("GIFBAD"), "image/gif"), null);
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


test("streams a raw upload through a byte-bounded validator and preserves every byte", async () => {
  const source=Uint8Array.from([0xff,0xd8,0xff,...new Array(20).fill(7)]);
  const stream=new ReadableStream({start(c){c.enqueue(source.slice(0,4));c.enqueue(source.slice(4));c.close()}});
  const prepared=await (await import("../functions/_shared/media-validation.js")).prepareBoundedMediaUploadStream(stream,"image/jpeg",64,16);
  assert.equal(prepared.inspected.kind,"image");
  assert.equal(prepared.size,source.length);
  assert.deepEqual(new Uint8Array(await new Response(prepared.body).arrayBuffer()),source);
});

test("rejects a streamed body that crosses the byte limit without Content-Length", async () => {
  let cancelled=false;
  const stream=new ReadableStream({
    start(c){c.enqueue(Uint8Array.from([0xff,0xd8,0xff,...new Array(13).fill(1)]));c.enqueue(new Uint8Array(20));},
    cancel(){cancelled=true;}
  });
  const {prepareBoundedMediaUploadStream}=await import("../functions/_shared/media-validation.js");
  const prepared=await prepareBoundedMediaUploadStream(stream,"image/jpeg",24,16);
  await assert.rejects(()=>new Response(prepared.body).arrayBuffer(),/MEDIA_UPLOAD_TOO_LARGE/);
  assert.equal(cancelled,true);
});

test("rejects oversized first chunks before creating an upload stream", async () => {
  const {prepareBoundedMediaUploadStream}=await import("../functions/_shared/media-validation.js");
  const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(40));}});
  const prepared=await prepareBoundedMediaUploadStream(stream,"image/jpeg",32,16);
  assert.equal(prepared.error,"too_large");
});
