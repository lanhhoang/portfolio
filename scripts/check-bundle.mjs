// Target isolation check for build output (see docs/playbook/testing.md):
//   node scripts/check-bundle.mjs node         dist/server must not reference cloudflare:workers
//   node scripts/check-bundle.mjs cloudflare   Worker bundle: Option A allowlist and gzip size budget
// Env: CHECK_BUNDLE_ROOT overrides the repository root (tests only).
// Plain ESM JavaScript so it runs without TypeScript tooling.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { parse } from "es-module-lexer";

/**
 * Builtins the Worker bundle may import (Option A: no compatibility flag), with the reason.
 * Everything else that is a builtin, or any `node:` specifier, fails.
 */
export const ALLOWED_BUILTINS = new Map([
  // postcss, source-map-js and nanoid via sanitize-html. Only postcss source-map loadFile
  // touches fs, and it is unreachable because the sanitizer allows no style attribute.
  // The chunk runs only on admin save and preview.
  ["fs", "postcss/source-map-js via sanitize-html; unreachable loadFile"],
  ["path", "postcss/source-map-js via sanitize-html"],
  ["url", "postcss/source-map-js via sanitize-html"],
  // svelte render context: import("node:async_hooks") in render-context.js, dynamic only.
  ["node:async_hooks", "svelte render context"],
  // Only through svelte's obfuscated_import fallback, used when crypto.subtle is missing.
  ["node:crypto", "svelte obfuscated_import fallback"],
]);

const CLOUDFLARE_BUNDLE = ".cloudflare/output/v1/workers/default/bundle";
const NODE_SERVER = "dist/server";
const GZIP_LIMIT = 3_000_000;
const BUILTINS = new Set(builtinModules);
// svelte/src/internal/server/crypto.js, whitespace-tolerant.
const SVELTE_SHAPE =
  /var\s+obfuscated_import\s*=\s*\(\s*module_name\s*\)\s*=>\s*import\(\s*(?:\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/\s*)?module_name\s*,?\s*\)\s*;?/g;
const OBFUSCATED_CALL = /(?<![\w$.])obfuscated_import\s*\(\s*(["'])((?:(?!\1)[^\\\n])*)\1\s*\)/g;
// Every call except the declaration's own `obfuscated_import = (`: it must take a literal.
const OBFUSCATED_ANY = /(?<![\w$.])obfuscated_import\s*\(/g;
// Any identifier ending in `require`, bare or as a member: require, __require, globalThis.require.
const REQUIRE_CALL = /(?<![\w$])[\w$]*require\s*\(/g;
const REQUIRE_LITERAL = /(?<![\w$])[\w$]*require\s*\(\s*(["'])((?:(?!\1)[^\\\n])*)\1\s*\)/g;

/**
 * @param {string} source
 * @returns {{ specifiers: string[], variableImports: number, dynamicRequires: number, dynamicObfuscated: number }}
 */
function analyze(source) {
  /** @type {string[]} */
  const specifiers = [];
  let variableImports = 0;
  const [imports] = parse(source);
  for (const record of imports) {
    if (record.type === "import-meta") continue;
    if (record.type === "dynamic" && (record.specifier === undefined || record.glob)) {
      variableImports += 1;
    } else if (typeof record.specifier === "string") {
      specifiers.push(record.specifier);
    }
  }
  for (const m of source.matchAll(OBFUSCATED_CALL)) specifiers.push(m[2]);
  for (const m of source.matchAll(REQUIRE_LITERAL)) specifiers.push(m[2]);
  const dynamicRequires =
    [...source.matchAll(REQUIRE_CALL)].length - [...source.matchAll(REQUIRE_LITERAL)].length;
  const dynamicObfuscated =
    [...source.matchAll(OBFUSCATED_ANY)].length - [...source.matchAll(OBFUSCATED_CALL)].length;
  return { specifiers, variableImports, dynamicRequires, dynamicObfuscated };
}

/**
 * Static, re-export, literal dynamic, literal obfuscated_import and literal require specifiers.
 * @param {string} source
 * @returns {string[]}
 */
export function listSpecifiers(source) {
  return analyze(source).specifiers;
}

/**
 * @param {string} specifier
 * @returns {string | null} why it is denied, or null
 */
function denied(specifier) {
  if (
    specifier === "libsql" ||
    specifier === "@libsql/client" ||
    specifier.startsWith("@libsql/") ||
    specifier.startsWith("libsql/")
  )
    return "libsql is not available on Workers";
  if (/^(node:)?(fs|path)(\/|$)/.test(specifier) && !ALLOWED_BUILTINS.has(specifier))
    return "not in the Option A allowlist";
  if (specifier.startsWith("node:") || BUILTINS.has(specifier)) {
    return ALLOWED_BUILTINS.has(specifier) ? null : "builtin not in the Option A allowlist";
  }
  return null;
}

/**
 * Throws when `source` breaks the target's rules. The message names the specifier.
 * @param {"node" | "cloudflare"} target
 * @param {string} source
 * @returns {void}
 */
export function assertAllowed(target, source) {
  const { specifiers, variableImports, dynamicRequires, dynamicObfuscated } = analyze(source);
  if (target === "node") {
    if (specifiers.includes("cloudflare:workers")) {
      throw new Error('"cloudflare:workers" in Node output');
    }
    return;
  }
  for (const specifier of specifiers) {
    const reason = denied(specifier);
    if (reason) throw new Error(`"${specifier}": ${reason}`);
  }
  if (dynamicRequires > 0) throw new Error("require() with a non-literal argument");
  if (dynamicObfuscated > 0) throw new Error("obfuscated_import() with a non-literal argument");
  const svelteSites = [...source.matchAll(SVELTE_SHAPE)].length;
  if (svelteSites > 1) throw new Error(`svelte obfuscated_import found ${svelteSites} times`);
  if (variableImports > svelteSites) {
    throw new Error("dynamic import() with a non-literal argument");
  }
}

/**
 * @param {number} size total gzip bytes
 * @returns {void}
 */
export function assertCloudflareSize(size) {
  if (size >= GZIP_LIMIT) {
    throw new Error(`gzip total ${size} bytes reaches the ${GZIP_LIMIT} byte limit`);
  }
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function walk(dir) {
  /** @type {string[]} */
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile() && !entry.name.endsWith(".map")) files.push(path);
  }
  return files;
}

/**
 * @param {"node" | "cloudflare"} target
 * @param {string} root
 * @returns {string}
 */
function check(target, root) {
  const dir = join(root, target === "node" ? NODE_SERVER : CLOUDFLARE_BUNDLE);
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`missing build output: ${dir}`);
  }
  const files = walk(dir);
  if (files.length === 0) throw new Error(`empty build output: ${dir}`);
  if (target === "node" && !files.some((f) => f.endsWith("entry.mjs"))) {
    throw new Error(`missing ${join(dir, "entry.mjs")}`);
  }
  let gzipTotal = 0;
  for (const file of files) {
    const buffer = readFileSync(file);
    if (buffer.includes(0)) throw new Error(`${relative(root, file)}: NUL byte, not text`);
    try {
      assertAllowed(target, buffer.toString("utf8"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${relative(root, file)}: ${message}`);
    }
    if (target === "cloudflare") gzipTotal += gzipSync(buffer).length;
  }
  if (target === "node") return `ok: ${files.length} modules, no cloudflare:workers`;
  assertCloudflareSize(gzipTotal);
  return `ok: ${files.length} modules, gzip total ${gzipTotal} bytes`;
}

if (import.meta.main) {
  try {
    const target = process.argv[2];
    if (target !== "node" && target !== "cloudflare") {
      throw new Error(`unknown target "${target}" (expected node or cloudflare)`);
    }
    const root = process.env.CHECK_BUNDLE_ROOT ?? fileURLToPath(new URL("../", import.meta.url));
    console.log(check(target, root));
  } catch (error) {
    console.error(`check-bundle: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
