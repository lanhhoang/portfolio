// Replaces all application rows in production D1 with a frozen home-box snapshot and creates the
// media missing from R2 (cutover and fail-back, docs/operations.md). Dry-run unless --apply:
//   DATA_DIR=<snapshot> node --env-file=<private-env> scripts/push-to-cf.mjs [--apply]
// Env: DATA_DIR (a snapshot, required), CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_R2_BUCKET,
// CF_PUSH_R2_ACCESS_KEY_ID, CF_PUSH_R2_SECRET_ACCESS_KEY; D1 goes through your `cf` login.
// It never touches migration tracking, never overwrites or deletes in R2, and never retries.
// Output holds counts, sizes, table names and the bookmark, never rows, SQL or credentials.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contentTypeOf } from "../src/lib/server/storage.ts";
import { recordBookmark } from "./d1-bookmark.mjs";
import { MEDIA_KEY } from "./pull-prod.mjs";
import {
  applicationTables,
  assertExportable,
  assertIntact,
  buildReplacement,
  datasetPaths,
  mediaKeys,
  OBJECTS_SQL,
  packBatches,
  quoteId,
  readDataset,
  schemaObjects,
  TABLES_SQL,
  TRACKING_SQL,
  tableShape,
} from "./push-to-cf-sql.mjs";
import { createR2S3 } from "./r2-s3.mjs";
import { assertAccount, readMediaBucket } from "./remote-config.mjs";
import { createRemoteD1, encodeBatch, runCf } from "./remote-d1.mjs";

/** @typedef {{ accountId: string, databaseId: string, bucket: string }} Target */

/**
 * @param {string[]} argv
 * @returns {boolean} whether to apply
 */
export function parseArgs(argv) {
  if (argv.length === 0 || (argv.length === 1 && argv[0] === "--dry-run")) return false;
  if (argv.length === 1 && argv[0] === "--apply") return true;
  throw new Error("usage: push-to-cf.mjs [--dry-run | --apply]");
}

/**
 * Validated settings. Never log `keys`.
 * @param {{ env: Record<string, string | undefined>, cwd: string }} options
 * @returns {{ config: Target, keys: { accessKeyId: string, secretAccessKey: string } }}
 */
export function readPushConfig({ env, cwd }) {
  const { accountId, databaseId } = assertAccount({ cwd, env });
  const bucket = readMediaBucket({ cwd });
  for (const [name, value] of Object.entries({
    CF_ACCOUNT_ID: accountId,
    CF_D1_DATABASE_ID: databaseId,
    CF_R2_BUCKET: bucket,
  }))
    if (env[name] !== value) throw new Error(`${name} does not match cloudflare.config.ts`);
  const accessKeyId = env.CF_PUSH_R2_ACCESS_KEY_ID;
  const secretAccessKey = env.CF_PUSH_R2_SECRET_ACCESS_KEY;
  if (!accessKeyId) throw new Error("CF_PUSH_R2_ACCESS_KEY_ID is not set");
  if (!secretAccessKey) throw new Error("CF_PUSH_R2_SECRET_ACCESS_KEY is not set");
  return { config: { accountId, databaseId, bucket }, keys: { accessKeyId, secretAccessKey } };
}

/** The error without server text, which can quote SQL and therefore rows. @param {unknown} error */
function safeReason(error) {
  const message = error instanceof Error ? error.message : "";
  return /^cf [a-z0-9 -]+ failed \(exit [^)]*\)/.exec(message)?.[0] ?? message;
}

/**
 * @param {{
 *   dataDir: string,
 *   apply?: boolean,
 *   config: Target,
 *   run: import("./remote-d1.mjs").Run,
 *   s3: ReturnType<typeof createR2S3>,
 *   log: (line: string) => void,
 * }} options
 */
export async function runPush({ dataDir, apply = false, config, run, s3, log }) {
  const { db, uploads } = datasetPaths(dataDir);
  const source = await readDataset(db);
  assertExportable(source);
  const local = mediaKeys(uploads);
  assertIntact(uploads, local);
  const batches = packBatches(buildReplacement(source)).map((batch) =>
    batch.map((sql) => ({ sql, params: /** @type {string[]} */ ([]) })),
  );

  const remote = createRemoteD1({ databaseId: config.databaseId, run });
  /** @param {string[]} statements */
  const read = async (statements) => {
    try {
      return (await remote.batch(statements.map((sql) => ({ sql, params: [] })))).map(
        (r) => r.results,
      );
    } catch (error) {
      throw new Error(`reading remote D1: ${safeReason(error)}`);
    }
  };
  /** @param {Record<string, unknown>[]} rows */
  const assertSameMigrations = (rows) => {
    const tracking = rows.map((r) => `${r.hash} ${r.at}`);
    if (tracking.length === 0 || tracking.join() !== source.tracking.join())
      throw new Error("migration tracking differs between the home box and D1; nothing replaced");
  };

  const names = applicationTables();
  const [tracking, tables, objects, ...metadata] = await read([
    TRACKING_SQL,
    TABLES_SQL,
    OBJECTS_SQL,
    ...names.flatMap((name) => [
      `PRAGMA table_xinfo(${quoteId(name)})`,
      `PRAGMA foreign_key_list(${quoteId(name)})`,
    ]),
  ]);
  assertSameMigrations(tracking);
  if (tables.map((r) => r.name).join() !== names.join())
    throw new Error("remote D1: tables differ from src/lib/server/db/schema.ts");
  for (const [i, name] of names.entries())
    if (
      tableShape(metadata[2 * i], metadata[2 * i + 1]) !==
      source.tables.find((t) => t.name === name)?.shape
    )
      throw new Error(`remote D1: ${name} has different columns or foreign keys`);

  if (schemaObjects(objects).join("\n") !== source.objects.join("\n"))
    throw new Error("remote D1: table, index or trigger definitions differ from the snapshot");

  const present = new Map((await s3.list()).map(({ key, etag }) => [key, etag]));
  for (const key of present.keys())
    if (!MEDIA_KEY.test(key)) throw new Error("r2 list: unexpected object key");
  const missing = [];
  for (const key of local) {
    const etag = present.get(key);
    if (etag === undefined) {
      missing.push(key);
      continue;
    }
    // R2's ETag is the MD5 of a single-part upload; anything else is settled by the bytes.
    const body = readFileSync(join(uploads, key));
    if (createHash("md5").update(body).digest("hex") !== etag && !body.equals(await s3.get(key)))
      throw new Error("r2: an object has the same key as a local file but different bytes");
  }

  const sizes = batches.map((batch) => ({
    statements: batch.length,
    bytes: Buffer.byteLength(encodeBatch(batch)),
  }));
  const rows = source.tables.reduce((n, t) => n + t.rows.length, 0);
  const atomic = batches.length === 1;
  for (const t of source.tables) log(`  ${t.name}: ${t.rows.length} rows`);
  log(
    `D1: ${rows} rows in ${source.tables.length} tables, ${source.sequence.length} sequence marks; ` +
      `${sizes.reduce((n, s) => n + s.statements, 0)} statements in ${batches.length} batches, ` +
      `largest ${Math.max(...sizes.map((s) => s.bytes))} bytes`,
  );
  log(
    atomic
      ? "D1: one request, atomic"
      : `D1: ${batches.length} requests, NOT atomic: keep every alias fenced until it finishes`,
  );
  log(
    `R2: ${local.length} local files, ${present.size} in the bucket, ${missing.length} to create`,
  );
  const plan = { rows, batches: sizes, atomic, missingMedia: missing.length };
  if (!apply) {
    log("dry run: nothing written");
    return { mode: /** @type {const} */ ("dry-run"), ...plan };
  }

  let bookmark;
  try {
    bookmark = await recordBookmark({ databaseId: config.databaseId, run, log });
  } catch (error) {
    throw new Error(safeReason(error));
  }
  for (const key of missing) {
    const body = new Uint8Array(readFileSync(join(uploads, key)));
    if ((await s3.putIfAbsent(key, body, contentTypeOf(key))) === "created") continue;
    if (!Buffer.from(await s3.get(key)).equals(body))
      throw new Error("r2 put: a new object has the same key but different bytes; D1 unchanged");
  }
  assertSameMigrations((await read([TRACKING_SQL]))[0]);
  for (const [i, batch] of batches.entries()) {
    try {
      await remote.batch(batch);
    } catch (error) {
      throw new Error(
        `d1 batch ${i + 1} of ${batches.length}: ${safeReason(error)}. ` +
          `D1 may be partly replaced or empty. Keep the fence, then rerun the full push or restore bookmark ${bookmark}`,
      );
    }
  }
  log(`pushed: ${rows} rows, ${missing.length} media files`);
  return { mode: /** @type {const} */ ("apply"), bookmark, ...plan };
}

if (import.meta.main) {
  try {
    const apply = parseArgs(process.argv.slice(2));
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const { config, keys } = readPushConfig({ env: process.env, cwd });
    const dataDir = process.env.DATA_DIR;
    if (!dataDir) throw new Error("DATA_DIR is not set");
    // The `cf` child process gets no R2 key.
    const { CF_PUSH_R2_ACCESS_KEY_ID: _i, CF_PUSH_R2_SECRET_ACCESS_KEY: _s, ...env } = process.env;
    await runPush({
      dataDir,
      apply,
      config,
      run: (args) => runCf(args, { cwd, env }),
      s3: createR2S3({ ...config, ...keys }),
      log: console.log,
    });
  } catch (error) {
    console.error(`push-to-cf: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}
