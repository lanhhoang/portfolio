// Copies production (D1 + R2) into an ordinary, restorable snapshot in BACKUP_DIR, the same layout
// `backup.mjs` writes, so `backup.mjs list|restore` work on it unchanged:
//   node --env-file=<private-env> scripts/pull-prod.mjs
// Env: BACKUP_DIR (required), BACKUP_KEEP (default 7), CF_ACCOUNT_ID, CF_D1_DATABASE_ID,
// CF_R2_BUCKET, CF_PULL_TOKEN. It never migrates, restores or writes to Cloudflare.
// Plain ESM JavaScript so the runtime image needs no TypeScript tooling.
import {
  copyFileSync,
  constants,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hostname } from "node:os";
import { createClient } from "@libsql/client";
import {
  backupsToDelete,
  DB_FILE,
  DEFAULT_KEEP,
  PARTIAL_PREFIX,
  parseSnapshotName,
  snapshotName,
  UPLOADS_DIR,
} from "./backup.mjs";
import { createPullApi, readPullConfig } from "./pull-prod-api.mjs";

/** Same pattern as `MEDIA_KEY` in src/lib/content/uploads.ts (a test pins the parity). */
export const MEDIA_KEY = /^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/;
const LOCK = ".pull-prod.lock";
/** Total bound for one pull, under the one-hour stale-partial threshold of `backupsToDelete`. */
const DEFAULT_DEADLINE_MS = 45 * 60 * 1000;
const LINK_FALLBACK = new Set(["EXDEV", "EPERM", "EOPNOTSUPP"]);

/**
 * Imports the whole dump into a fresh database file and validates it.
 * @param {string} dbPath
 * @param {string} sql
 */
async function importDump(dbPath, sql) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    // Outside any transaction, on this client, before the dump: the dump's own
    // `defer_foreign_keys` cannot cope with child INSERTs before their parent CREATE TABLE.
    await client.execute("PRAGMA foreign_keys=OFF");
    if (Number((await client.execute("PRAGMA foreign_keys")).rows[0]?.foreign_keys) !== 0)
      throw new Error("import: could not disable foreign key enforcement");
    try {
      await client.executeMultiple(sql);
    } catch {
      // libsql's message can quote SQL; keep the dump out of diagnostics.
      throw new Error("import: libsql rejected the SQL dump");
    }
    const integrity = String(
      (await client.execute("PRAGMA integrity_check")).rows[0]?.integrity_check,
    );
    if (integrity !== "ok") throw new Error("import: integrity_check failed");
    if ((await client.execute("PRAGMA foreign_key_check")).rows.length > 0)
      throw new Error("import: foreign_key_check found violations");
    const tracking = await client.execute(
      "select count(*) as n from sqlite_schema where type = 'table' and name = '__drizzle_migrations'",
    );
    if (Number(tracking.rows[0]?.n) !== 1)
      throw new Error("import: __drizzle_migrations is missing");
  } finally {
    client.close();
  }
  for (const extra of ["-wal", "-shm", "-journal"])
    if (existsSync(dbPath + extra)) throw new Error("import: database has external journal files");
}

/**
 * Media of the newest usable pulled snapshot. A snapshot directory or `uploads/` that is a symlink
 * or not a directory is never trusted.
 * @param {string} root
 * @param {{ accountId: string, databaseId: string, bucket: string }} source
 * @returns {Map<string, { etag: string, size: number }> & { dir?: string }}
 */
function trustedMedia(root, source) {
  const trusted = new Map();
  const names = readdirSync(root)
    .filter((n) => parseSnapshotName(n) !== null)
    .sort()
    .reverse();
  for (const name of names) {
    try {
      const snapshot = lstatSync(join(root, name));
      const uploads = lstatSync(join(root, name, UPLOADS_DIR));
      if (!snapshot.isDirectory() || !uploads.isDirectory()) continue;
    } catch {
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(join(root, name, "manifest.json"), "utf8"));
    } catch {
      continue;
    }
    const s = manifest?.source;
    if (
      s?.accountId !== source.accountId ||
      s?.databaseId !== source.databaseId ||
      s?.bucket !== source.bucket ||
      !Array.isArray(manifest.media)
    )
      continue;
    for (const m of manifest.media)
      if (typeof m?.key === "string" && typeof m.etag === "string" && Number.isSafeInteger(m.size))
        trusted.set(m.key, { etag: m.etag, size: m.size, dir: join(root, name, UPLOADS_DIR) });
    return trusted;
  }
  return trusted;
}

/**
 * Pull production into BACKUP_DIR/<name>/ (portfolio.db, uploads/, manifest.json), then rotate.
 * `api` is an injected data source, not an authorization decision.
 * @param {{
 *   backupDir: string,
 *   keep?: number,
 *   now?: Date,
 *   source: { accountId: string, databaseId: string, bucket: string },
 *   api: {
 *     exportSql(): Promise<string>,
 *     listObjects(cursor?: string): Promise<{ objects: { key: string, etag: string, size: number }[], cursor?: string }>,
 *     getObject(object: { key: string, etag: string, size: number }): Promise<Uint8Array>,
 *   },
 *   link?: (existing: string, target: string) => void,
 *   deadlineMs?: number,
 *   clock?: () => number,
 * }} options
 * @returns {Promise<{ name: string, path: string, removed: string[] }>}
 */
export async function runPull({
  backupDir,
  keep = DEFAULT_KEEP,
  now = new Date(),
  source,
  api,
  link = linkSync,
  deadlineMs = DEFAULT_DEADLINE_MS,
  clock = Date.now,
}) {
  const started = clock();
  const checkDeadline = () => {
    if (clock() - started > deadlineMs) throw new Error("deadline exceeded");
  };
  backupsToDelete([], keep, now); // rejects an invalid keep before any I/O
  const root = resolve(backupDir);
  mkdirSync(root, { recursive: true });
  const lock = join(root, LOCK);
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error?.code === "EEXIST") {
      let owner = "";
      try {
        const o = JSON.parse(readFileSync(join(lock, "owner.json"), "utf8"));
        if (Number.isSafeInteger(o?.pid) && typeof o.startedAt === "string")
          owner = ` (pid ${o.pid}, started ${o.startedAt})`;
      } catch {}
      throw new Error(
        `another pull holds ${LOCK}${owner}; remove it only after confirming nothing runs`,
      );
    }
    throw error;
  }
  // The lock directory is ours from here on: every exit below removes it.
  try {
    writeFileSync(
      join(lock, "owner.json"),
      `${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), host: hostname() })}\n`,
    );
    const name = snapshotName(now);
    const target = join(root, name);
    const partial = join(root, PARTIAL_PREFIX + name);
    if (existsSync(target)) throw new Error(`snapshot ${name} already exists`);
    if (existsSync(partial)) throw new Error(`partial snapshot ${name} already exists`);
    mkdirSync(partial);
    try {
      const dbPath = join(partial, DB_FILE);
      await importDump(dbPath, await api.exportSql());

      // R2 after D1: every key the rows reference already exists (keys are immutable).
      const listed = [];
      const seen = new Set();
      const cursors = new Set();
      let cursor;
      do {
        const page = await api.listObjects(cursor);
        for (const object of page.objects) {
          if (!MEDIA_KEY.test(object.key)) throw new Error("r2 list: unexpected object key");
          if (seen.has(object.key)) throw new Error("r2 list: duplicate object key");
          seen.add(object.key);
          listed.push(object);
        }
        cursor = page.cursor;
        if (cursor !== undefined) {
          if (cursors.has(cursor)) throw new Error("r2 list: repeated cursor");
          cursors.add(cursor);
        }
      } while (cursor !== undefined);
      listed.sort((a, b) => (a.key < b.key ? -1 : 1));

      const trusted = trustedMedia(root, source);
      const uploads = join(partial, UPLOADS_DIR);
      mkdirSync(uploads);
      for (const object of listed) {
        checkDeadline();
        const out = join(uploads, object.key);
        const old = trusted.get(object.key);
        let reused = false;
        if (old && old.etag === object.etag && old.size === object.size) {
          const existing = join(old.dir, object.key);
          let stat = null;
          try {
            stat = lstatSync(existing);
          } catch {}
          if (stat?.isFile() && !stat.isSymbolicLink() && stat.size === object.size) {
            try {
              link(existing, out);
              reused = true;
            } catch (error) {
              if (!LINK_FALLBACK.has(error?.code)) throw error;
              copyFileSync(existing, out, constants.COPYFILE_EXCL);
              reused = true;
            }
          }
        }
        if (!reused) writeFileSync(out, await api.getObject(object), { flag: "wx" });
      }

      const manifest = {
        name,
        createdAt: now.toISOString(),
        dbBytes: statSync(dbPath).size,
        uploads: readdirSync(uploads).length,
        source: {
          accountId: source.accountId,
          databaseId: source.databaseId,
          bucket: source.bucket,
        },
        media: listed.map(({ key, etag, size }) => ({ key, etag, size })),
      };
      writeFileSync(join(partial, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
      checkDeadline();
      renameSync(partial, target);
    } catch (error) {
      rmSync(partial, { recursive: true, force: true });
      throw error;
    }
    const remove = backupsToDelete(readdirSync(root), keep, now);
    try {
      for (const old of remove) rmSync(join(root, old), { recursive: true, force: true });
    } catch {
      throw new Error(`published ${name}, but pruning old snapshots failed`);
    }
    return { name, path: target, removed: remove };
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

async function main() {
  const backupDir = process.env.BACKUP_DIR;
  if (!backupDir) throw new Error("BACKUP_DIR is not set");
  const keep = Number(process.env.BACKUP_KEEP || DEFAULT_KEEP);
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const config = readPullConfig({ env: process.env, cwd });
  const api = createPullApi({ config, fetch });
  const { token: _token, ...source } = config;
  const r = await runPull({ backupDir, keep, source, api });
  const removed = r.removed.length > 0 ? r.removed.join(", ") : "nothing";
  console.log(`pull-prod: ${r.name} written; removed ${removed}`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(`pull-prod: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}
