import { resolve } from "node:path";
import { expect, test } from "vitest";
import { scratchDir } from "../../scripts/e2e-cloudflare.mjs";

test("scratch dirs must sit inside the repository tmp/", () => {
  expect(scratchDir("tmp/e2e-cf-state")).toBe(resolve("tmp/e2e-cf-state"));
  for (const bad of [".", "tmp", ".cloudflare/state", "/tmp/x", "tmp/../src", "tmpfoo/x"])
    expect(() => scratchDir(bad)).toThrow(/inside tmp\//);
});
