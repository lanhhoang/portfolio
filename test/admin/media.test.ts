import { describe, expect, test } from "vitest";
import { previewMarkdown, uploadMedia } from "../../src/lib/server/content/admin/media";
import { serveMedia } from "../../src/lib/server/media";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

describe("admin media", () => {
  test("an upload stores the file under a content key and returns it", async () => {
    const deps = await adminDeps();
    const result = await uploadMedia(deps, form({ file: pngFile() }));
    expect(result).toMatchObject({
      ok: true,
      data: { key: expect.stringMatching(/^[a-f0-9]{32}\.png$/) },
    });
    if (result.ok) expect(await deps.storage.get(result.data?.key ?? "")).not.toBeNull();
  });

  test("a missing, disguised or wrong-kind file is a field error and stores nothing", async () => {
    const deps = await adminDeps();
    expect(await uploadMedia(deps, form({}))).toMatchObject({
      ok: false,
      errors: { file: "Choose a file to upload." },
    });
    const text = new File(["<svg/>"], "x.png", { type: "image/png" });
    expect(await uploadMedia(deps, form({ file: text }))).toMatchObject({
      ok: false,
      errors: { file: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect(await uploadMedia(deps, form({ file: pngFile(), kind: "pdf" }))).toMatchObject({
      ok: false,
      errors: { file: "File must be PDF." },
    });
  });

  test("the markdown preview uses the save pipeline", () => {
    const result = previewMarkdown(form({ md: "**hi** <script>x</script> [a](javascript:x)" }));
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(result.html).toContain("<strong>hi</strong>");
      expect(result.html).not.toContain("script");
      expect(result.html).not.toContain("javascript:");
    }
    expect(previewMarkdown(form({ md: "x".repeat(200_001) }))).toEqual({
      ok: false,
      error: "Keep this under 200,000 characters.",
    });
  });

  test("/media serves stored files with long cache headers and 404s everything else", async () => {
    const deps = await adminDeps();
    const image = await uploadMedia(deps, form({ file: pngFile() }));
    const pdf = await uploadMedia(deps, form({ file: pdfFile(), kind: "pdf" }));
    if (!image.ok || !pdf.ok) throw new Error("upload failed");
    const png = await serveMedia(deps.storage, image.data?.key ?? "");
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(png.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(png.headers.get("x-content-type-options")).toBe("nosniff");
    expect(png.headers.get("content-disposition")).toBeNull();
    const doc = await serveMedia(deps.storage, pdf.data?.key ?? "");
    expect(doc.headers.get("content-disposition")).toBe("inline");
    expect((await serveMedia(deps.storage, `${"0".repeat(32)}.png`)).status).toBe(404);
    expect((await serveMedia(deps.storage, "../secret.png")).status).toBe(404);
    expect((await serveMedia(deps.storage, "index.html")).status).toBe(404);
  });
});
