import { expect, test } from "vitest";
import { r2Storage, type MediaBucket } from "../../src/lib/server/cloudflare/r2-storage";

interface Stored {
  bytes: ArrayBuffer;
  contentType?: string;
}

function fakeBucket(): MediaBucket & { seed(key: string, bytes: Uint8Array): void } {
  const objects = new Map<string, Stored>();
  const copy = (value: Uint8Array): ArrayBuffer => value.slice().buffer as ArrayBuffer;
  return {
    async put(key, value, opts) {
      objects.set(key, { bytes: copy(value), contentType: opts?.httpMetadata?.contentType });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        arrayBuffer: async () => object.bytes,
        httpMetadata: object.contentType ? { contentType: object.contentType } : undefined,
      };
    },
    async delete(key) {
      objects.delete(key);
    },
    seed(key, bytes) {
      objects.set(key, { bytes: copy(bytes) });
    },
  };
}

const key = "0123456789abcdef0123456789abcdef.png";
test("roundtrip bytes and supplied MIME", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/custom");
  expect(await s.get(key)).toEqual({
    body: Uint8Array.of(1),
    contentType: "image/custom",
  });
});
test("metadata fallback to contentTypeOf", async () => {
  const b = fakeBucket();
  b.seed(key, Uint8Array.of(1));
  expect((await r2Storage(b).get(key))?.contentType).toBe("image/png");
});
test("missing returns null", async () => {
  expect(await r2Storage(fakeBucket()).get(key)).toBeNull();
});
test("delete removes", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/png");
  await s.delete(key);
  expect(await s.get(key)).toBeNull();
});
test("read bytes are copies", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/png");
  const first = await s.get(key);
  if (!first) throw new Error("missing");
  first.body[0] = 9;
  expect((await s.get(key))?.body[0]).toBe(1);
});
