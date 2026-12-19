import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { databaseReady } from "../../src/lib/server/db/client";
import { createDb } from "../../src/lib/server/node/db";
import { createTestDb } from "../helpers/db";

const run = promisify(execFile);

describe("migrations", () => {
  test("migrate script creates the data folders and is safe to rerun", async () => {
    const dataDir = join(await mkdtemp(join(tmpdir(), "portfolio-migrate-")), "data");
    const env = { ...process.env, DATA_DIR: dataDir };
    const first = await run("node", ["scripts/migrate.mjs"], { env });
    expect(first.stdout).toContain("portfolio.db is up to date");
    await run("node", ["scripts/migrate.mjs"], { env });
    expect((await stat(join(dataDir, "uploads"))).isDirectory()).toBe(true);
    const db = createDb(`file:${join(dataDir, "portfolio.db")}`);
    expect(await databaseReady(db)).toBe(true);
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
    const applied = await db.get<{ n: number }>(
      sql`select count(*) as n from __drizzle_migrations`,
    );
    expect(applied.n).toBe(journal.entries.length);
  });

  test("databaseReady is false before migrations and true after", async () => {
    expect(await databaseReady(createDb(":memory:"))).toBe(false);
    expect(await databaseReady(await createTestDb())).toBe(true);
  });
});
