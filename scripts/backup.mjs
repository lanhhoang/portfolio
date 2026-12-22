// Online backup and restore of DATA_DIR (portfolio.db + uploads/), run on the
// home box (see docs/operations.md):
//   docker compose exec -T app node scripts/backup.mjs           snapshot + rotate
//   docker compose exec -T app node scripts/backup.mjs list      snapshots, newest first
//   docker compose run --rm --no-deps app node scripts/backup.mjs restore <name>   (app stopped)
// Env: DATA_DIR (default ./data), BACKUP_DIR (required), BACKUP_KEEP (default 7).
// Plain ESM JavaScript so the runtime image needs no TypeScript tooling.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";

export const DB_FILE = "portfolio.db";
export const UPLOADS_DIR = "uploads";
export const DEFAULT_KEEP = 7;
export const PARTIAL_PREFIX = ".partial-";
/** A partial younger than this may belong to a backup that is still running. */
const STALE_PARTIAL_MS = 60 * 60 * 1000;
const NAME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

/**
 * UTC, sortable, no colons: 2026-12-14T03:15:09.123Z → "2026-12-14T031509Z".
 * @param {Date} now
 * @returns {string}
 */
export function snapshotName(now) {
  return now
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replaceAll(":", "");
}

/**
 * The snapshot's UTC time, or null when `name` is not a valid snapshot name.
 * @param {string} name
 * @returns {Date | null}
 */
export function parseSnapshotName(name) {
  const m = NAME.exec(name);
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  return snapshotName(date) === name ? date : null;
}

/** @param {number} keep */
function assertKeep(keep) {
  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error(`keep must be a whole number of days, at least 1 (got ${keep})`);
  }
}

/**
 * Names to delete from BACKUP_DIR: every snapshot except the newest one of each of the `keep`
 * most recent UTC days that have one, plus every partial snapshot started more than an hour
 * before `now` (a younger one may be another run still writing). Other names are never listed.
 * @param {string[]} names entries of BACKUP_DIR
 * @param {number} keep
 * @param {Date} [now]
 * @returns {string[]}
 */
export function backupsToDelete(names, keep, now = new Date()) {
  assertKeep(keep);
  const snapshots = names
    .filter((n) => parseSnapshotName(n) !== null)
    .sort()
    .reverse();
  const days = new Set();
  const remove = [];
  for (const name of snapshots) {
    const day = name.slice(0, 10);
    if (!days.has(day) && days.size < keep) days.add(day);
    else remove.push(name);
  }
  for (const name of names) {
    if (!name.startsWith(PARTIAL_PREFIX)) continue;
    const started = parseSnapshotName(name.slice(PARTIAL_PREFIX.length));
    if (started && now.getTime() - started.getTime() > STALE_PARTIAL_MS) remove.push(name);
  }
  return remove;
}

/** @param {string} dbPath */
async function integrityCheck(dbPath) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    const result = await client.execute("PRAGMA integrity_check");
    return String(result.rows[0]?.integrity_check ?? "no result");
  } finally {
    client.close();
  }
}

/**
 * Snapshot DATA_DIR into BACKUP_DIR/<name>/ (portfolio.db via VACUUM INTO, uploads/ copied,
 * manifest.json), then rotate. Works while the app is running.
 * @param {{ dataDir: string; backupDir: string; now?: Date; keep?: number }} options
 * @returns {Promise<{ name: string; path: string; removed: string[] }>}
 */
export async function runBackup({ dataDir, backupDir, now = new Date(), keep = DEFAULT_KEEP }) {
  assertKeep(keep);
  const dbPath = resolve(dataDir, DB_FILE);
  if (!existsSync(dbPath)) throw new Error(`no database at ${dbPath}`);
  const root = resolve(backupDir);
  mkdirSync(root, { recursive: true });
  const name = snapshotName(now);
  const target = join(root, name);
  if (existsSync(target)) throw new Error(`snapshot ${name} already exists`);
  const partial = join(root, PARTIAL_PREFIX + name);
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial);
  try {
    // timeout: wait for a moment of lock contention instead of failing at once.
    const source = createClient({ url: `file:${dbPath}`, timeout: 10_000 });
    try {
      await source.execute({ sql: "VACUUM INTO ?", args: [join(partial, DB_FILE)] });
    } finally {
      source.close();
    }
    const check = await integrityCheck(join(partial, DB_FILE));
    if (check !== "ok") throw new Error(`snapshot integrity_check: ${check}`);
    // After the database: every file the snapshot references already exists (keys are immutable).
    const uploads = resolve(dataDir, UPLOADS_DIR);
    const uploadsCopy = join(partial, UPLOADS_DIR);
    if (existsSync(uploads)) cpSync(uploads, uploadsCopy, { recursive: true });
    else mkdirSync(uploadsCopy);
    const manifest = {
      name,
      createdAt: now.toISOString(),
      dbBytes: statSync(join(partial, DB_FILE)).size,
      uploads: readdirSync(uploadsCopy).length,
    };
    writeFileSync(join(partial, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { recursive: true, force: true });
    throw error;
  }
  const remove = backupsToDelete(readdirSync(root), keep, now);
  for (const old of remove) rmSync(join(root, old), { recursive: true, force: true });
  return { name, path: target, removed: remove };
}

/**
 * @param {string} backupDir
 * @returns {{ name: string; dbBytes: number | null; uploads: number | null; pulled: boolean }[]} newest first
 */
export function listSnapshots(backupDir) {
  const root = resolve(backupDir);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((n) => parseSnapshotName(n) !== null)
    .sort()
    .reverse()
    .map((name) => {
      const file = join(root, name, "manifest.json");
      const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
      return {
        name,
        dbBytes: manifest?.dbBytes ?? null,
        uploads: manifest?.uploads ?? null,
        pulled: manifest?.source !== undefined,
      };
    });
}

/**
 * Replace DATA_DIR's database and uploads with a snapshot. The app must be stopped.
 * The current files are moved to DATA_DIR/pre-restore-<stamp>/, never deleted.
 * @param {{ dataDir: string; backupDir: string; name: string; now?: Date }} options
 * @returns {Promise<{ name: string; movedAside: string | null }>}
 */
export async function runRestore({ dataDir, backupDir, name, now = new Date() }) {
  if (parseSnapshotName(name) === null) throw new Error(`not a snapshot name: ${name}`);
  const snapshot = join(resolve(backupDir), name);
  const snapshotDb = join(snapshot, DB_FILE);
  if (!existsSync(snapshotDb)) throw new Error(`no snapshot database at ${snapshotDb}`);
  const check = await integrityCheck(snapshotDb);
  if (check !== "ok") throw new Error(`snapshot integrity_check: ${check}`);
  const data = resolve(dataDir);
  mkdirSync(data, { recursive: true });
  const current = [
    DB_FILE,
    `${DB_FILE}-wal`,
    `${DB_FILE}-shm`,
    `${DB_FILE}-journal`,
    UPLOADS_DIR,
  ].filter((f) => existsSync(join(data, f)));
  let movedAside = null;
  if (current.length > 0) {
    movedAside = join(data, `pre-restore-${snapshotName(now)}`);
    mkdirSync(movedAside);
    for (const f of current) renameSync(join(data, f), join(movedAside, f));
  }
  cpSync(snapshotDb, join(data, DB_FILE));
  const snapshotUploads = join(snapshot, UPLOADS_DIR);
  if (existsSync(snapshotUploads)) {
    cpSync(snapshotUploads, join(data, UPLOADS_DIR), { recursive: true });
  } else {
    mkdirSync(join(data, UPLOADS_DIR));
  }
  return { name, movedAside };
}

/**
 * Refuse to restore under a running app, which would keep writing to the moved files. Probes this
 * machine (`docker compose exec` into the live container) and the compose service name `app`
 * (a `docker compose run` one-off shares the project network with the running service).
 * @param {number} port
 * @param {string[]} [hosts]
 */
export async function assertAppStopped(port, hosts = ["127.0.0.1", "app"]) {
  const answers = await Promise.all(
    hosts.map((host) =>
      fetch(`http://${host}:${port}/healthz`, { signal: AbortSignal.timeout(2_000) }).then(
        () => true,
        () => false,
      ),
    ),
  );
  if (answers.includes(true)) {
    throw new Error(
      `the app answers on port ${port}: stop the app first (docker compose stop app), then restore with docker compose run`,
    );
  }
}

/** @param {string[]} argv */
async function main(argv) {
  const dataDir = process.env.DATA_DIR || "./data";
  const backupDir = process.env.BACKUP_DIR;
  if (!backupDir) throw new Error("BACKUP_DIR is not set");
  const keep = Number(process.env.BACKUP_KEEP || DEFAULT_KEEP);
  const [command = "create", name] = argv;
  if (command === "create") {
    const r = await runBackup({ dataDir, backupDir, keep });
    const removed = r.removed.length > 0 ? r.removed.join(", ") : "nothing";
    console.log(`backup: ${r.name} written; removed ${removed}`);
  } else if (command === "list") {
    for (const s of listSnapshots(backupDir)) {
      const pulled = s.pulled ? " (pulled)" : "";
      console.log(`${s.name}  db ${s.dbBytes ?? "?"} bytes  ${s.uploads ?? "?"} uploads${pulled}`);
    }
  } else if (command === "restore" && name) {
    await assertAppStopped(Number(process.env.PORT || 4321));
    const r = await runRestore({ dataDir, backupDir, name });
    const before = r.movedAside ? `moved to ${r.movedAside}` : "was empty";
    console.log(`backup: restored ${r.name}; previous data ${before}`);
  } else {
    throw new Error("usage: node scripts/backup.mjs [create | list | restore <name>]");
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(`backup: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
