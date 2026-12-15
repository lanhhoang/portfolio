import { describe, expect, test } from "vitest";
import { contentKey, MEDIA_KEY, validateUpload } from "../../src/lib/content/uploads";

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const pad = (head: number[], size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const SAMPLES = {
  jpg: pad([0xff, 0xd8, 0xff, 0xe0]),
  png: pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  webp: pad([...ascii("RIFF"), 0x24, 0, 0, 0, ...ascii("WEBPVP8 ")]),
  avif: pad([0, 0, 0, 0x1c, ...ascii("ftypavif")]),
  pdf: pad(ascii("%PDF-1.7\n")),
};
// The client-supplied MIME type and name are deliberately wrong: only bytes count.
const file = (bytes: Uint8Array, name = "upload.bin", type = "text/plain") =>
  new File([bytes as BlobPart], name, { type });

describe("validateUpload", () => {
  test("accepts images by magic bytes, not by client MIME", async () => {
    for (const [ext, contentType] of [
      ["jpg", "image/jpeg"],
      ["png", "image/png"],
      ["webp", "image/webp"],
      ["avif", "image/avif"],
    ] as const) {
      const result = await validateUpload(file(SAMPLES[ext]), "image");
      expect(result).toMatchObject({ ok: true, ext, contentType });
    }
  });

  test("accepts a PDF only as a pdf upload", async () => {
    expect(await validateUpload(file(SAMPLES.pdf), "pdf")).toMatchObject({
      ok: true,
      ext: "pdf",
      contentType: "application/pdf",
    });
    expect(await validateUpload(file(SAMPLES.pdf), "image")).toEqual({
      ok: false,
      error: "File must be JPEG, PNG, WebP or AVIF.",
    });
    expect(await validateUpload(file(SAMPLES.png), "pdf")).toEqual({
      ok: false,
      error: "File must be PDF.",
    });
  });

  test("rejects disguised, empty and oversized files", async () => {
    const svg = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(await validateUpload(file(svg, "x.png", "image/png"), "image")).toEqual({
      ok: false,
      error: "File must be JPEG, PNG, WebP or AVIF.",
    });
    expect(await validateUpload(file(new Uint8Array(0)), "image")).toEqual({
      ok: false,
      error: "Choose a file to upload.",
    });
    const big = pad([0xff, 0xd8, 0xff], 5 * 1024 * 1024 + 1);
    expect(await validateUpload(file(big), "image")).toEqual({
      ok: false,
      error: "File is larger than 5 MB.",
    });
    const fiveMb = pad([0xff, 0xd8, 0xff], 5 * 1024 * 1024);
    expect((await validateUpload(file(fiveMb), "image")).ok).toBe(true);
    const bigPdf = pad(ascii("%PDF-"), 10 * 1024 * 1024 + 1);
    expect(await validateUpload(file(bigPdf), "pdf")).toEqual({
      ok: false,
      error: "File is larger than 10 MB.",
    });
  });
});

describe("contentKey", () => {
  test("is the first 32 hex chars of SHA-256 plus the extension", async () => {
    const key = await contentKey(new TextEncoder().encode("abc"), "png");
    expect(key).toBe("ba7816bf8f01cfea414140de5dae2223.png");
    expect(MEDIA_KEY.test(key)).toBe(true);
    expect(MEDIA_KEY.test("../etc/passwd")).toBe(false);
    expect(MEDIA_KEY.test("ba7816bf8f01cfea414140de5dae2223.svg")).toBe(false);
  });
});
