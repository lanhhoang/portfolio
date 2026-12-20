import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("Quality covers both targets", () => {
  const yml = readFileSync(".github/workflows/quality.yml", "utf8");
  for (const text of [
    "e2e-cloudflare:",
    "pnpm e2e:cf",
    "check-bundle.mjs node",
    "check-bundle.mjs cloudflare",
  ])
    expect(yml).toContain(text);
});
test("no deploy, no continue-on-error, concurrency unchanged", () => {
  const yml = readFileSync(".github/workflows/quality.yml", "utf8");
  expect(yml).not.toMatch(/continue-on-error|deploy:|wrangler deploy|cf deploy/);
  expect(yml).toContain("cancel-in-progress: true");
});
