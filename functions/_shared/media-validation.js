const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/x-m4v"]);

function ascii(bytes, start, end) {
  return String.fromCharCode(...bytes.subarray(start, end));
}

export function inspectMediaFile(bytes, type) {
  if (!(bytes instanceof Uint8Array)) return null;
  if (IMAGE_TYPES.has(type)) {
    const valid = type === "image/jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : type === "image/png" ? bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG"
      : type === "image/gif" ? (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")
      : type === "image/webp" ? ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP"
      : ascii(bytes, 4, 8) === "ftyp" && /avif|avis/.test(ascii(bytes, 8, 16));
    if (!valid) return null;
    return { kind: "image", extension: ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" })[type] };
  }
  if (VIDEO_TYPES.has(type)) {
    const webm = type === "video/webm";
    const valid = webm
      ? bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
      : ascii(bytes, 4, 8) === "ftyp";
    if (!valid) return null;
    return { kind: "video", extension: webm ? "webm" : "mp4", contentType: webm ? "video/webm" : "video/mp4" };
  }
  return null;
}

// Parse a single RFC 7233 byte range. Returns null for malformed or unsatisfiable ranges.
export function parseMediaByteRange(header, size) {
  if (typeof header !== "string" || !Number.isSafeInteger(size) || size < 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return null;
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return null;
    end = Math.min(end, size - 1);
  }
  return { offset: start, length: end - start + 1, end, size };
}


// Validate and forward a raw request-body stream with a strict byte ceiling.
// Initial source chunks are retained only until signature validation, then replayed to storage without copying the full file.
export async function prepareBoundedMediaUploadStream(stream, type, maxBytes, minBytes = 16) {
  if (!stream || typeof stream.getReader !== "function" ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isSafeInteger(minBytes) || minBytes < 16 || minBytes > maxBytes) {
    return { error: "invalid_limits" };
  }
  const reader = stream.getReader();
  const initialChunks = [];
  let totalBytes = 0;
  let prefixLength = 0;
  let doneReading = false;
  try {
    while (prefixLength < minBytes) {
      const part = await reader.read();
      if (part.done) {
        doneReading = true;
        break;
      }
      if (!(part.value instanceof Uint8Array)) {
        await reader.cancel();
        return { error: "invalid_stream" };
      }
      totalBytes += part.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { error: "too_large" };
      }
      initialChunks.push(part.value);
      prefixLength += part.value.byteLength;
    }
    if (prefixLength < minBytes) {
      await reader.cancel();
      return { error: "too_small" };
    }
    const prefix = new Uint8Array(Math.min(prefixLength, 16));
    let offset = 0;
    for (const chunk of initialChunks) {
      const take = Math.min(chunk.byteLength, prefix.byteLength - offset);
      if (take > 0) prefix.set(chunk.subarray(0, take), offset);
      offset += take;
      if (offset >= prefix.byteLength) break;
    }
    const inspected = inspectMediaFile(prefix, type);
    if (!inspected) {
      await reader.cancel();
      return { error: "invalid_signature" };
    }
    let chunkIndex = 0;
    let finished = doneReading;
    let exceeded = false;
    const body = new ReadableStream({
      async pull(controller) {
        if (chunkIndex < initialChunks.length) {
          controller.enqueue(initialChunks[chunkIndex++]);
          return;
        }
        if (finished) {
          controller.close();
          return;
        }
        try {
          const part = await reader.read();
          if (part.done) {
            finished = true;
            controller.close();
            return;
          }
          if (!(part.value instanceof Uint8Array)) {
            await reader.cancel();
            controller.error(new TypeError("Invalid upload stream chunk."));
            return;
          }
          totalBytes += part.value.byteLength;
          if (totalBytes > maxBytes) {
            finished = true;
            exceeded = true;
            await reader.cancel();
            controller.error(new RangeError("MEDIA_UPLOAD_TOO_LARGE"));
            return;
          }
          controller.enqueue(part.value);
        } catch (error) {
          finished = true;
          controller.error(error);
        }
      },
      async cancel(reason) {
        finished = true;
        await reader.cancel(reason);
      }
    });
    return { inspected, body, get size() { return totalBytes; }, get exceeded() { return exceeded; } };
  } catch {
    try { await reader.cancel(); } catch {}
    return { error: "stream_read_failed" };
  }
}
