import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { runRestore } from "../../scripts/backup.mjs";
import { exportD1, probeMiniflare } from "../helpers/d1-export.mjs";
import { createTestDb } from "../helpers/db";
import { bytesFor } from "../helpers/pull-prod.mjs";
import { d1Fixture } from "../helpers/pulled-snapshot.mjs";

// Like test/d1/batch.test.ts, but never silently skipped in CI.
const probe = await probeMiniflare();
if (!probe.ok && process.env.CI) throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const run = promisify(execFile);

async function migrateNode(dataDir: string) {
  return run(process.execPath, ["scripts/migrate.mjs"], {
    env: { ...process.env, DATA_DIR: dataDir },
  });
}

describe.skipIf(!probe.ok)("pulled snapshot restore", () => {
  test("pulled D1 tracking restores and Node migration is a no-op", async () => {
    const f = await d1Fixture();
    await runRestore({
      dataDir: f.dataDir,
      backupDir: f.backupDir,
      name: f.snapshot.name,
    });
    const schemaBefore = await f.readSchema(f.dataDir);
    const reference = await createTestDb();
    const expectedTracking = await reference.all(
      sql`select hash, created_at from __drizzle_migrations order by created_at`,
    );
    expect(f.tracking).toEqual(expectedTracking);
    expect(await f.readTracking(f.dataDir)).toEqual(f.tracking);
    expect(await f.readRelations(f.dataDir)).toEqual({
      postTags: [{ post_id: 1, tag_id: 1 }],
      newline: f.dump.newlineText,
      loginAttemptsSeq: 3,
    });
    const media = join(f.dataDir, "uploads", f.dump.mediaKey);
    expect(new Uint8Array(readFileSync(media))).toEqual(bytesFor(f.dump.mediaKey));

    const r = await migrateNode(f.dataDir);
    expect(r.stdout).toContain("portfolio.db is up to date");
    expect(await f.readTracking(f.dataDir)).toEqual(f.tracking);
    expect(await f.readSchema(f.dataDir)).toEqual(schemaBefore);
    expect(await f.readTagCount(f.dataDir)).toBe(1);
    expect(await f.readRelations(f.dataDir)).toEqual({
      postTags: [{ post_id: 1, tag_id: 1 }],
      newline: f.dump.newlineText,
      loginAttemptsSeq: 3,
    });
    expect(new Uint8Array(readFileSync(media))).toEqual(bytesFor(f.dump.mediaKey));
  }, 60_000);

  describe("negative controls", () => {
    test("an export without migration tracking is rejected", async () => {
      const full = await exportD1();
      const tables = [...full.sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?["`](\w+)["`]/g)]
        .map((m) => m[1])
        .filter((t) => t !== "__drizzle_migrations");
      const untracked = await exportD1({ tables });
      expect(untracked.sql).not.toContain("__drizzle_migrations");
      expect(untracked.sql).toContain("CREATE TABLE `tags`");
      await expect(d1Fixture({ sql: untracked.sql })).rejects.toThrow(/__drizzle_migrations/);
    }, 60_000);

    test("truncated SQL is rejected", async () => {
      const full = await exportD1();
      await expect(
        d1Fixture({ sql: full.sql.slice(0, Math.floor(full.sql.length / 2)) }),
      ).rejects.toThrow(/import/);
      await expect(d1Fixture({ sql: `${full.sql}\nINSERT INTO nowhere VALUES (` })).rejects.toThrow(
        /import/,
      );
    }, 60_000);

    test("an orphan row is rejected", async () => {
      const full = await exportD1();
      await expect(
        d1Fixture({
          sql: `${full.sql}\nINSERT INTO "post_tags" ("post_id","tag_id") VALUES(99,99);`,
        }),
      ).rejects.toThrow(/foreign.key/i);
    }, 60_000);
  });
});
