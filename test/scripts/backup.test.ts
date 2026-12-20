import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { describe, expect, test } from "vitest";
import {
  assertAppStopped,
  backupsToDelete,
  listSnapshots,
  parseSnapshotName,
  runBackup,
  runRestore,
  snapshotName,
} from "../../scripts/backup.mjs";

const nightly = (day: number) => `2026-12-${String(day).padStart(2, "0")}T031500Z`;
const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, "0")}T03:15:00Z`);

describe("snapshot names", () => {
  test("snapshot names are sortable UTC stamps and parse back", () => {
    expect(snapshotName(new Date("2026-12-14T03:15:09.123Z"))).toBe("2026-12-14T031509Z");
    expect(parseSnapshotName("2026-12-14T031509Z")?.toISOString()).toBe("2026-12-14T03:15:09.000Z");
    for (const bad of [
      "2026-13-40T031509Z",
      "2026-12-14T03:15:09Z",
      "../etc",
      ".partial-2026-12-14T031509Z",
      "notes.txt",
    ]) {
      expect(parseSnapshotName(bad)).toBeNull();
    }
  });
});

describe("backupsToDelete", () => {
  test("rotation keeps the newest snapshot of each of the seven latest days", () => {
    const names = [...Array.from({ length: 9 }, (_, i) => nightly(10 + i)), "2026-12-18T120000Z"];
    expect(backupsToDelete(names, 7).sort()).toEqual([nightly(10), nightly(11), nightly(18)]);
  });

  test("rotation ignores foreign names and clears leftover partial snapshots", () => {
    const names = [nightly(14), ".partial-2026-12-15T031500Z", "notes.txt", "lost+found"];
    expect(backupsToDelete(names, 7, at(16))).toEqual([".partial-2026-12-15T031500Z"]);
  });

  test("rotation leaves a partial snapshot that another run may still be writing", () => {
    const running = ".partial-2026-12-16T031000Z"; // started five minutes before this run
    const names = [nightly(16), running, ".partial-notes", ".partial-../etc"];
    expect(backupsToDelete(names, 7, at(16))).toEqual([]);
  });

  test("rotation rejects a keep count below one", () => {
    expect(() => backupsToDelete([nightly(14)], 0)).toThrow("at least 1");
    expect(() => backupsToDelete([nightly(14)], Number.NaN)).toThrow("at least 1");
  });
});

async function liveData() {
  const root = await mkdtemp(join(tmpdir(), "portfolio-backup-"));
  const dataDir = join(root, "data");
  mkdirSync(join(dataDir, "uploads"), { recursive: true });
  writeFileSync(join(dataDir, "uploads", "a.png"), "png bytes");
  const app = createClient({ url: `file:${join(dataDir, "portfolio.db")}` });
  await app.execute("PRAGMA journal_mode = WAL");
  await app.execute("CREATE TABLE notes (body TEXT)");
  await app.execute("INSERT INTO notes VALUES ('one')");
  return { dataDir, backupDir: join(root, "backups"), app };
}

async function count(dbFile: string): Promise<number> {
  const client = createClient({ url: `file:${dbFile}` });
  try {
    return Number((await client.execute("SELECT count(*) AS n FROM notes")).rows[0].n);
  } finally {
    client.close();
  }
}

describe("runBackup and runRestore", () => {
  test("backup snapshots a live WAL database and its uploads", async () => {
    const { dataDir, backupDir, app } = await liveData();
    const result = await runBackup({ dataDir, backupDir, now: at(14) });
    await app.execute("INSERT INTO notes VALUES ('two')");
    expect(result).toEqual({ name: nightly(14), path: join(backupDir, nightly(14)), removed: [] });
    expect(await count(join(result.path, "portfolio.db"))).toBe(1);
    expect(readFileSync(join(result.path, "uploads", "a.png"), "utf8")).toBe("png bytes");
    expect(listSnapshots(backupDir)).toEqual([
      { name: nightly(14), dbBytes: expect.any(Number), uploads: 1, pulled: false },
    ]);
  });

  test("nine nightly backups leave seven snapshots", async () => {
    const { dataDir, backupDir } = await liveData();
    for (let day = 10; day <= 18; day++) await runBackup({ dataDir, backupDir, now: at(day) });
    expect(readdirSync(backupDir).sort()).toEqual(
      Array.from({ length: 7 }, (_, i) => nightly(12 + i)),
    );
  });

  test("a failed backup leaves no snapshot and removes nothing", async () => {
    const { dataDir, backupDir, app } = await liveData();
    for (let day = 10; day <= 16; day++) await runBackup({ dataDir, backupDir, now: at(day) });
    app.close();
    // A WAL file can hold page 1, so drop it before damaging the main file.
    for (const f of ["portfolio.db-wal", "portfolio.db-shm"])
      rmSync(join(dataDir, f), { force: true });
    writeFileSync(join(dataDir, "portfolio.db"), "not a database ".repeat(100));
    await expect(runBackup({ dataDir, backupDir, now: at(17) })).rejects.toThrow();
    expect(readdirSync(backupDir).sort()).toEqual(
      Array.from({ length: 7 }, (_, i) => nightly(10 + i)),
    );
  });

  test("a bad keep count fails before any snapshot is written", async () => {
    const { dataDir, backupDir } = await liveData();
    await expect(
      runBackup({ dataDir, backupDir, now: at(14), keep: Number("seven") }),
    ).rejects.toThrow("at least 1");
    expect(existsSync(backupDir) ? readdirSync(backupDir) : []).toEqual([]);
  });

  test("restore moves the current data aside and brings the snapshot back", async () => {
    const { dataDir, backupDir, app } = await liveData();
    await runBackup({ dataDir, backupDir, now: at(14) });
    await app.execute("INSERT INTO notes VALUES ('two')");
    writeFileSync(join(dataDir, "uploads", "b.png"), "later");
    app.close();
    const result = await runRestore({ dataDir, backupDir, name: nightly(14), now: at(15) });
    const aside = join(dataDir, "pre-restore-2026-12-15T031500Z");
    expect(result).toEqual({ name: nightly(14), movedAside: aside });
    expect(await count(join(dataDir, "portfolio.db"))).toBe(1);
    expect(await count(join(aside, "portfolio.db"))).toBe(2);
    expect(readdirSync(join(dataDir, "uploads"))).toEqual(["a.png"]);
    expect(existsSync(join(aside, "uploads", "b.png"))).toBe(true);
  });

  test("restore refuses a name that is not a snapshot", async () => {
    const { dataDir, backupDir } = await liveData();
    await expect(runRestore({ dataDir, backupDir, name: "../data" })).rejects.toThrow(
      "not a snapshot name",
    );
    await expect(runRestore({ dataDir, backupDir, name: nightly(1) })).rejects.toThrow(
      "no snapshot database",
    );
    expect(await count(join(dataDir, "portfolio.db"))).toBe(1);
  });

  test("restore refuses while the app answers on this machine", async () => {
    const server = createServer((_, res) => res.end("ok"));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    try {
      await expect(assertAppStopped(port)).rejects.toThrow("stop the app first");
    } finally {
      await new Promise((done) => server.close(done));
    }
    await expect(assertAppStopped(port)).resolves.toBeUndefined();
  });
});

describe("backup.mjs list", () => {
  test("marks pulled snapshots (manifest has a source) and only those", async () => {
    const { dataDir, backupDir } = await liveData();
    await runBackup({ dataDir, backupDir, now: at(14) });
    await runBackup({ dataDir, backupDir, now: at(15) });
    const manifest = join(backupDir, nightly(15), "manifest.json");
    const parsed = JSON.parse(readFileSync(manifest, "utf8"));
    parsed.source = { accountId: "a", databaseId: "d", bucket: "b" };
    writeFileSync(manifest, JSON.stringify(parsed));
    const result = spawnSync(process.execPath, ["scripts/backup.mjs", "list"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { PATH: process.env.PATH, BACKUP_DIR: backupDir },
    });
    expect(result.status).toBe(0);
    const [pulled, local] = result.stdout.trimEnd().split("\n");
    expect(pulled).toMatch(new RegExp(`^${nightly(15)}  db \\d+ bytes  1 uploads \\(pulled\\)$`));
    expect(local).toMatch(new RegExp(`^${nightly(14)}  db \\d+ bytes  1 uploads$`));
  });
});
