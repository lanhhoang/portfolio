import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, openStorage } from "#platform";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, test } from "vitest";
import { databaseReady } from "../../src/lib/server/db/client";

test("#platform is the Node platform: libsql file and uploads folder under dataDir", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "portfolio-platform-"));
  const db = openDb({ dataDir });
  await migrate(db, { migrationsFolder: "drizzle" });
  expect(await databaseReady(db)).toBe(true);
  expect((await stat(join(dataDir, "portfolio.db"))).isFile()).toBe(true);
  const storage = openStorage({ dataDir });
  await storage.put("0123456789abcdef0123456789abcdef.png", Uint8Array.of(1), "image/png");
  expect(await readdir(join(dataDir, "uploads"))).toEqual(["0123456789abcdef0123456789abcdef.png"]);
});
