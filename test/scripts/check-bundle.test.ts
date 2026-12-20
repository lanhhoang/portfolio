import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  assertAllowed,
  assertCloudflareSize,
  listSpecifiers,
} from "../../scripts/check-bundle.mjs";

const SVELTE_SHAPE = `var obfuscated_import = (module_name) => import(\n\t/* @vite-ignore */\n\tmodule_name\n);`;

test("Node output rejects cloudflare:workers", () => {
  expect(() => assertAllowed("node", 'import { env } from "cloudflare:workers";')).toThrow();
});
test("Worker output denies libsql and node:fs/path variants", () => {
  for (const name of [
    "@libsql/client",
    "libsql",
    "@libsql/web",
    "node:fs",
    "node:fs/promises",
    "node:path",
  ])
    expect(() => assertAllowed("cloudflare", `import x from "${name}";`)).toThrow();
});
test("Worker output allows the Option A builtins", () => {
  for (const name of ["fs", "path", "url", "node:async_hooks", "node:crypto"])
    expect(() => assertAllowed("cloudflare", `import * as m from "${name}";`)).not.toThrow();
});
test("unlisted builtins fail, bare and prefixed, including any node: specifier", () => {
  for (const name of [
    "net",
    "node:net",
    "fs/promises",
    "child_process",
    "node:os",
    "node:anything-new",
  ])
    expect(() => assertAllowed("cloudflare", `import "${name}";`)).toThrow();
});
test("static, dynamic, re-export and require specifiers are parsed", () => {
  expect(() => assertAllowed("cloudflare", 'await import("@libsql/client");')).toThrow();
  expect(() => assertAllowed("cloudflare", 'require("node:fs");')).toThrow();
  expect(() => assertAllowed("cloudflare", 'export * from "node:path";')).toThrow();
});
test("a variable-argument dynamic import fails closed", () => {
  expect(() => assertAllowed("cloudflare", "await import(name);")).toThrow();
});
test("the svelte obfuscated_import shape is allowed exactly once", () => {
  expect(() => assertAllowed("cloudflare", `${SVELTE_SHAPE}\nexport {};`)).not.toThrow();
  expect(() => assertAllowed("cloudflare", `${SVELTE_SHAPE}\n${SVELTE_SHAPE}`)).toThrow();
  expect(() => assertAllowed("cloudflare", `${SVELTE_SHAPE}\nawait import(other);`)).toThrow();
});
test("literal obfuscated_import arguments are checked as specifiers", () => {
  expect(() =>
    assertAllowed("cloudflare", `${SVELTE_SHAPE}\nawait obfuscated_import("node:crypto");`),
  ).not.toThrow();
  expect(() =>
    assertAllowed("cloudflare", `${SVELTE_SHAPE}\nawait obfuscated_import("@libsql/client");`),
  ).toThrow();
});
test("benign relative and package specifiers pass", () => {
  expect(() =>
    assertAllowed("cloudflare", 'import "./chunks/a.mjs"; import "svelte";'),
  ).not.toThrow();
});
test("the word libsql in a comment is not a specifier", () => {
  expect(listSpecifiers("// node_modules/@libsql/client/x\nexport {};")).toEqual([]);
});
test("gzip boundary", () => {
  expect(() => assertCloudflareSize(3_000_000)).toThrow();
  expect(() => assertCloudflareSize(2_999_999)).not.toThrow();
});

let roots: string[] = [];
afterEach(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
  roots = [];
});
function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "check-bundle-"));
  roots.push(root);
  return root;
}
test("unknown target and missing output fail closed", () => {
  const checker = join(process.cwd(), "scripts/check-bundle.mjs");
  expect(spawnSync(process.execPath, [checker, "bogus"], { encoding: "utf8" }).status).not.toBe(0);
  const empty = fixtureRoot();
  const missing = spawnSync(process.execPath, [checker, "node"], {
    encoding: "utf8",
    env: { ...process.env, CHECK_BUNDLE_ROOT: empty },
  });
  expect(missing.status).not.toBe(0);
});
test("the CLI names the file and specifier it rejects", () => {
  const root = fixtureRoot();
  const bundle = join(root, ".cloudflare/output/v1/workers/default/bundle");
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, "entry.mjs"), 'import "@libsql/client";\n');
  const result = spawnSync(
    process.execPath,
    [join(process.cwd(), "scripts/check-bundle.mjs"), "cloudflare"],
    {
      encoding: "utf8",
      env: { ...process.env, CHECK_BUNDLE_ROOT: root },
    },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("entry.mjs");
  expect(result.stderr).toContain("@libsql/client");
});

test("prefixed and member require calls are checked", () => {
  for (const call of [
    '__require("node:fs");',
    'globalThis.require("node:fs");',
    'import.meta.require("node:fs");',
  ])
    expect(() => assertAllowed("cloudflare", call)).toThrow();
  expect(() => assertAllowed("cloudflare", "__require(name);")).toThrow();
  expect(() => assertAllowed("cloudflare", '__require("svelte");')).not.toThrow();
});

test("obfuscated_import accepts only literal arguments", () => {
  expect(() => assertAllowed("cloudflare", `${SVELTE_SHAPE}\nobfuscated_import(x);`)).toThrow();
});

test("the CLI walks nested chunks", () => {
  const root = fixtureRoot();
  const chunks = join(root, ".cloudflare/output/v1/workers/default/bundle/chunks");
  mkdirSync(chunks, { recursive: true });
  writeFileSync(join(chunks, "..", "entry.mjs"), 'import "./chunks/a.mjs";\n');
  writeFileSync(join(chunks, "a.mjs"), 'import "node:fs";\n');
  const result = spawnSync(
    process.execPath,
    [join(process.cwd(), "scripts/check-bundle.mjs"), "cloudflare"],
    { encoding: "utf8", env: { ...process.env, CHECK_BUNDLE_ROOT: root } },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("chunks/a.mjs");
  expect(result.stderr).toContain("node:fs");
});
