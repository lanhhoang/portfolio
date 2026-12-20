import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { localD1Sql, readDbBinding } from "../../scripts/local-d1.mjs";

function fakeOpen(all: () => Promise<{ results: Record<string, unknown>[] }>) {
  const bind = vi.fn(() => ({ all }));
  const prepare = vi.fn(() => ({ bind }));
  const dispose = vi.fn(async () => {});
  return { open: async () => ({ binding: { prepare }, dispose }), prepare, bind, dispose };
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

test("bound arguments reach bind and results are returned", async () => {
  const f = fakeOpen(async () => ({ results: [{ n: 1 }] }));
  const rows = await localD1Sql("select ? , ?", ["a", 2], { open: f.open });
  expect(f.prepare).toHaveBeenCalledWith("select ? , ?");
  expect(f.bind).toHaveBeenCalledWith("a", 2);
  expect(rows).toEqual([{ n: 1 }]);
  expect(f.dispose).toHaveBeenCalledTimes(1);
});

test("empty results are an empty array", async () => {
  const f = fakeOpen(async () => ({ results: [] }));
  expect(await localD1Sql("select 1", [], { open: f.open })).toEqual([]);
});

test("SQL errors propagate and dispose still runs", async () => {
  const f = fakeOpen(async () => {
    throw new Error("no such table");
  });
  await expect(localD1Sql("select * from nope", [], { open: f.open })).rejects.toThrow(
    "no such table",
  );
  expect(f.dispose).toHaveBeenCalledTimes(1);
});

test("readDbBinding returns env.DB including an id", () => {
  const dir = mkdtempSync(join(tmpdir(), "local-d1-"));
  dirs.push(dir);
  const path = join(dir, "worker.config.json");
  writeFileSync(path, JSON.stringify({ env: { DB: { type: "d1", id: "abc" } } }));
  expect(readDbBinding(path)).toEqual({ type: "d1", id: "abc" });
});

test("readDbBinding falls back to { type: d1 } when the file is absent", () => {
  expect(readDbBinding(join(tmpdir(), "does-not-exist-local-d1", "worker.config.json"))).toEqual({
    type: "d1",
  });
});

test("importing the entry scripts starts nothing", () => {
  const code = [
    "import('./scripts/local-d1.mjs')",
    ".then(() => import('./scripts/migrate-d1.mjs'))",
    ".then(() => import('./scripts/e2e-cloudflare.mjs'))",
    ".then(() => { const h = process.getActiveResourcesInfo().filter((r) => !['TTYWrap', 'PipeWrap'].includes(r)); console.log(JSON.stringify(h)); })",
  ].join("");
  const scratch = mkdtempSync(join(tmpdir(), "import-probe-"));
  dirs.push(scratch);
  const stateRoot = join(scratch, "state");
  const envRoot = join(scratch, "env");
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    env: { ...process.env, CF_STATE_DIR: stateRoot, CF_ENV_DIR: envRoot },
  });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout.trim())).toEqual([]);
  // No workerd process, socket or timer, and no state or scratch dir created as a side effect.
  for (const dir of [stateRoot, envRoot]) expect(existsSync(dir)).toBe(false);
}, 30_000);
