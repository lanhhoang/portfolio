// Proves a push: compares the frozen source with a pull taken after it, cell by cell. Read-only.
//   node scripts/compare-cf-data.mjs <frozen-source> <post-push-pull> <pre-push-pull>
// Pulled media must be exactly the pre-push bucket plus the source uploads. Prints table names,
// counts and ok/MISMATCH, never rows or checksums. Exits 1 on any mismatch.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { assertIntact, datasetPaths, mediaKeys, readDataset } from "./push-to-cf-sql.mjs";

/** @typedef {import("./push-to-cf-sql.mjs").Cell} Cell */

/** @param {string | Buffer} data */
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Type tag, byte length and exact bytes, so no two different cells share an encoding. @param {Cell} cell */
function encodeCell(cell) {
  const bytes =
    cell.type === "null"
      ? ""
      : cell.type === "blob"
        ? cell.hex
        : cell.type === "text"
          ? Buffer.from(cell.value).toString("hex")
          : String(cell.value);
  return `${cell.type}:${bytes.length}:${bytes}`;
}

/** @param {import("./push-to-cf-sql.mjs").Table | undefined} table */
function digest(table) {
  if (!table) return "absent";
  const rows = table.rows.map((row) => sha256(row.map(encodeCell).join("|"))).sort();
  return sha256(table.shape + rows.join());
}

/** @param {string} uploads */
const mediaDigests = (uploads) =>
  mediaKeys(uploads).map((key) => `${key} ${sha256(readFileSync(join(uploads, key)))}`);

/**
 * @param {{ source: string, post: string, pre: string }} directories
 * @returns {Promise<{ ok: boolean, checks: { name: string, expected: number, actual: number, ok: boolean }[] }>}
 */
export async function compareData({ source, post, pre }) {
  const [from, to, before] = [source, post, pre].map(datasetPaths);
  // Comparing the source with itself would pass and prove nothing.
  if (new Set([source, post, pre].map((dir) => realpathSync(dir))).size !== 3)
    throw new Error("the source and the two pulls must be three different directories");
  for (const [name, { manifest }] of Object.entries({ "post-push": to, "pre-push": before }))
    if (!manifest.source) throw new Error(`the ${name} directory is not a pull`);
  for (const field of ["accountId", "databaseId", "bucket"])
    if (before.manifest.source[field] !== to.manifest.source[field])
      throw new Error("the two pulls are not from the same database and bucket");
  for (const [name, { manifest }] of Object.entries({ source: from, "pre-push pull": before }))
    if (!(Date.parse(manifest.createdAt) < Date.parse(to.manifest.createdAt)))
      throw new Error(`the ${name} must be older than the post-push pull`);
  assertIntact(from.uploads, mediaKeys(from.uploads));
  const a = await readDataset(from.db);
  const b = await readDataset(to.db);
  const checks = a.tables.map((table) => {
    const other = b.tables.find((t) => t.name === table.name);
    return {
      name: table.name,
      expected: table.rows.length,
      actual: other?.rows.length ?? 0,
      ok: digest(table) === digest(other),
    };
  });
  /** @param {string} name @param {string[]} x @param {string[]} y */
  const list = (name, x, y) =>
    checks.push({ name, expected: x.length, actual: y.length, ok: x.join("\n") === y.join("\n") });
  list("__drizzle_migrations", a.tracking, b.tracking);
  list("schema definitions", a.objects, b.objects);
  const marks = (/** @type {typeof a} */ d) => d.sequence.map((s) => `${s.name} ${s.seq}`);
  list("sqlite_sequence", marks(a), marks(b));
  // A key with different bytes on the two sides stays twice in the union, so it can never match.
  const union = new Set([...mediaDigests(from.uploads), ...mediaDigests(before.uploads)]);
  list("uploads", [...union].sort(), mediaDigests(to.uploads).sort());
  return { ok: checks.every((c) => c.ok), checks };
}

if (import.meta.main) {
  try {
    const [source, post, pre, ...rest] = process.argv.slice(2);
    if (!source || !post || !pre || rest.length > 0)
      throw new Error("usage: compare-cf-data.mjs <source> <post-push-pull> <pre-push-pull>");
    const { ok, checks } = await compareData({ source, post, pre });
    for (const c of checks)
      console.log(
        `${c.name.padEnd(28)}${String(c.expected).padStart(7)}${String(c.actual).padStart(7)}  ${c.ok ? "ok" : "MISMATCH"}`,
      );
    console.log(`compare-cf-data: ${ok ? "OK" : "MISMATCH"}`);
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(`compare-cf-data: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}
