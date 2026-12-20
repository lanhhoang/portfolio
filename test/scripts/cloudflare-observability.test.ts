import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("benchmark deployment retains invocation CPU logs", () => {
  const config = readFileSync("cloudflare.config.ts", "utf8");
  expect(config).toMatch(/observability:\s*\{/);
  expect(config).toMatch(/headSamplingRate:\s*1\b/);
  expect(config).toMatch(/invocationLogs:\s*true\b/);
  expect(config).toMatch(/worker:\s*\{[\s\S]*observability:\s*\{\s*enabled:\s*true,/);
});
