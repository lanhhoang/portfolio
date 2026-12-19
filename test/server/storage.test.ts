import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fsStorage } from "../../src/lib/server/node/fs-storage";
import { contentTypeOf, memoryStorage, type Storage } from "../../src/lib/server/storage";

const bytes = Uint8Array.of(1, 2, 3);

async function roundTrip(storage: Storage, key: string, contentType: string) {
  expect(await storage.get(key)).toBeNull();
  await storage.put(key, bytes, contentType);
  expect(await storage.get(key)).toEqual({ body: bytes, contentType });
  await storage.delete(key);
  expect(await storage.get(key)).toBeNull();
  await storage.delete(key); // deleting a missing key is not an error
}

describe("storage", () => {
  test("memory storage puts, gets and deletes", async () => {
    await roundTrip(memoryStorage(), "a.png", "image/png");
  });

  test("fs storage puts, gets and deletes with type from the extension", async () => {
    const dir = await mkdtemp(join(tmpdir(), "portfolio-storage-"));
    const storage = fsStorage(join(dir, "uploads"));
    await roundTrip(storage, "0123456789abcdef0123456789abcdef.pdf", "application/pdf");
    await storage.put("x.webp", bytes, "ignored/type");
    expect((await storage.get("x.webp"))?.contentType).toBe("image/webp");
  });

  test("fs storage keeps keys inside its directory", async () => {
    const dir = await mkdtemp(join(tmpdir(), "portfolio-storage-"));
    const storage = fsStorage(join(dir, "uploads"));
    await storage.put("../escape.png", bytes, "image/png");
    expect(await readdir(dir)).toEqual(["uploads"]);
    expect(await readdir(join(dir, "uploads"))).toEqual(["escape.png"]);
  });
});

test("contentTypeOf maps known extensions case-insensitively, else octet-stream", () => {
  expect(contentTypeOf("a.JPG")).toBe("image/jpeg");
  expect(contentTypeOf("a.png")).toBe("image/png");
  expect(contentTypeOf("a.webp")).toBe("image/webp");
  expect(contentTypeOf("a.avif")).toBe("image/avif");
  expect(contentTypeOf("x.pdf")).toBe("application/pdf");
  expect(contentTypeOf("x.bin")).toBe("application/octet-stream");
  expect(contentTypeOf("noext")).toBe("application/octet-stream");
});
