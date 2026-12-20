import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { assertBuiltSiteUrl, scratchDir } from "../../scripts/e2e-cloudflare.mjs";

test("scratch dirs must sit inside the repository tmp/", () => {
  expect(scratchDir("tmp/e2e-cf-state")).toBe(resolve("tmp/e2e-cf-state"));
  for (const bad of [".", "tmp", ".cloudflare/state", "/tmp/x", "tmp/../src", "tmpfoo/x"])
    expect(() => scratchDir(bad)).toThrow(/inside tmp\//);
});

test("the build must bake the e2e SITE_URL", () => {
  const dir = mkdtempSync(join(tmpdir(), "e2e-cf-"));
  try {
    const file = join(dir, "worker.config.json");
    writeFileSync(
      file,
      JSON.stringify({ env: { SITE_URL: { type: "text", value: "http://127.0.0.1:4322" } } }),
    );
    expect(() => assertBuiltSiteUrl(file, "http://127.0.0.1:4399")).toThrow(/4322.*pnpm build:cf/);
    expect(() => assertBuiltSiteUrl(file, "http://127.0.0.1:4322")).not.toThrow();
    expect(() => assertBuiltSiteUrl(join(dir, "missing.json"), "x")).toThrow(/pnpm build:cf/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
