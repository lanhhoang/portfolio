import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("Cloudflare build sets target on cf itself", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  expect(pkg.scripts["build:cf"]).toBe("DEPLOY_TARGET=cloudflare cf build");
});

function loadConfig(target: string | undefined) {
  const env = { ...process.env };
  if (target === undefined) delete env.DEPLOY_TARGET;
  else env.DEPLOY_TARGET = target;
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "await import('./astro.config.mjs')"],
    { env, encoding: "utf8", cwd: process.cwd() },
  );
}

test("unknown or empty DEPLOY_TARGET fails at config load", () => {
  for (const bad of ["bogus", ""]) {
    const result = loadConfig(bad);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("DEPLOY_TARGET must be node or cloudflare");
  }
}, 30_000); // each spawn loads the Astro config (~1 s alone, far longer under a parallel suite)

test("unset and node DEPLOY_TARGET load the Node config", () => {
  expect(loadConfig(undefined).status).toBe(0);
  expect(loadConfig("node").status).toBe(0);
}, 30_000);

// Q1 regression. Proved 2026-12-19 with no credentials:
//   pnpm build && node scripts/check-bundle.mjs node        → ok: 101 modules, no cloudflare:workers
//   pnpm build:cf && node scripts/check-bundle.mjs cloudflare → ok: 101 modules, gzip total 575281 bytes
//   grep -l cloudflare:workers .cloudflare/output/v1/workers/default/bundle/entry.mjs → found
//   grep -rl D1PreparedQuery .cloudflare/output/v1/workers/default/bundle/ → chunks/context_*.mjs
test("Cloudflare builds alias #platform; Node keeps the package import", () => {
  const config = readFileSync("astro.config.mjs", "utf8");
  expect(config).toMatch(
    /"#platform":\s*fileURLToPath\(\s*new URL\("\.\/src\/lib\/server\/cloudflare\/platform\.ts", import\.meta\.url\)/,
  );
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  expect(pkg.imports["#platform"]).toBe("./src/lib/server/node/platform.ts");
});
