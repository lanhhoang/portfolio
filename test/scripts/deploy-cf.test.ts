import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { ACCOUNT, fixture } from "./remote-fixtures";

// Each test starts many processes: during a full run they can need more than the default 5 s.
vi.setConfig({ testTimeout: 30_000 });

const SCRIPT: string = JSON.parse(readFileSync("package.json", "utf8")).scripts["deploy:cf"];
const PREFLIGHT = resolve("scripts/cf-preflight.mjs");

const STEPS = [
  ["node", "scripts/deploy-guard.mjs"],
  ["pnpm", "install --frozen-lockfile"],
  ["pnpm", "build:cf:prod"],
  ["node", "scripts/check-bundle.mjs cloudflare"],
  ["node", "scripts/cf-preflight.mjs"],
  ["node", "scripts/d1-bookmark.mjs"],
  ["pnpm", "db:migrate:cf --remote"],
  ["pnpm", "exec cf deploy --prebuilt --no-provision --message stub-sha"],
] as const;

test("deploy:cf runs guard, frozen install, production build, checks, bookmark, migration, deploy in order", () => {
  const order = STEPS.map(([, args]) => SCRIPT.indexOf(args.split(" ")[0]));
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(SCRIPT.split(" && ")).toHaveLength(STEPS.length);
  expect(SCRIPT).not.toMatch(/--secrets-file|--force|\|\||;/);
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/**
 * Runs the real `deploy:cf` command line under `sh` with recording stubs for pnpm, node, cf and git
 * first on PATH. `fail` names the step (`"<tool> <args>"` prefix) whose stub exits 1. When
 * `realPreflight` is set, the node stub runs the real preflight in `cwd`.
 */
function harness({
  fail,
  realPreflight = false,
  cwd,
  env = {},
}: {
  fail?: string;
  realPreflight?: boolean;
  cwd?: string;
  env?: Record<string, string>;
}) {
  const bin = mkdtempSync(join(tmpdir(), "deploy-cf-bin-"));
  dirs.push(bin);
  const log = join(bin, "calls.log");
  for (const tool of ["pnpm", "node", "cf", "git"]) {
    const stub = join(bin, tool);
    writeFileSync(
      stub,
      `#!/bin/sh
call="${tool} $*"
if [ "${tool}" = git ]; then echo stub-sha; exit 0; fi
printf '%s\\n' "$call" >> "${log}"
if [ "${tool}" = node ] && [ "$1" = scripts/cf-preflight.mjs ] && [ -n "$REAL_PREFLIGHT" ]; then
  exec "$REAL_NODE" "${PREFLIGHT}"
fi
case "$call" in "$FAIL_AT"*) exit 1;; esac
exit 0
`,
    );
    chmodSync(stub, 0o755);
  }
  const result = spawnSync("/bin/sh", ["-c", SCRIPT], {
    cwd: cwd ?? bin,
    encoding: "utf8",
    env: {
      PATH: `${bin}:/usr/bin:/bin`,
      FAIL_AT: fail ?? "__never__",
      REAL_NODE: process.execPath,
      ...(realPreflight ? { REAL_PREFLIGHT: "1" } : {}),
      ...env,
    },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { status: result.status, calls };
}

test("with no failure every step runs once, in order, without CI variables", () => {
  const { status, calls } = harness({});
  expect(status).toBe(0);
  expect(calls).toEqual(STEPS.map(([tool, args]) => `${tool} ${args}`));
});

test.each(STEPS.slice(0, -1).map(([tool, args], i) => [`${tool} ${args}`, i] as const))(
  "a failure at %s stops every later step",
  (step, i) => {
    const { status, calls } = harness({ fail: step });
    expect(status).not.toBe(0);
    expect(calls).toEqual(STEPS.slice(0, i + 1).map(([tool, args]) => `${tool} ${args}`));
  },
);

test.each([
  ["match", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, true],
  ["absent", {}, true],
  ["empty", { CLOUDFLARE_ACCOUNT_ID: "" }, false],
  ["mismatch", { CLOUDFLARE_ACCOUNT_ID: "ffffffffffffffffffffffffffffffff" }, false],
] as const)("the real preflight with account %s", (_, env, ok) => {
  const { status, calls } = harness({ realPreflight: true, cwd: fixture(), env });
  const deploy = calls.some((c) => c.startsWith("pnpm exec cf deploy"));
  const bookmark = calls.includes("node scripts/d1-bookmark.mjs");
  if (ok) {
    expect(status).toBe(0);
    expect(deploy).toBe(true);
  } else {
    expect(status).not.toBe(0);
    expect(bookmark).toBe(false);
    expect(deploy).toBe(false);
  }
});

test("the real preflight refuses a local-origin build before the bookmark", () => {
  const cwd = fixture({ builtSiteUrl: "http://127.0.0.1:4322" });
  const { status, calls } = harness({ realPreflight: true, cwd });
  expect(status).not.toBe(0);
  expect(calls.at(-1)).toBe("node scripts/cf-preflight.mjs");
});
