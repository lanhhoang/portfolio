import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { expect, expectTypeOf, test } from "vitest";
import type { Db } from "../../src/lib/server/db/client";
import type * as schema from "../../src/lib/server/db/schema";
import { tags } from "../../src/lib/server/db/schema";
import { createDb } from "../../src/lib/server/node/db";

// Runs in a second process, as the backup script does: hold a read lock for half a second.
const READER = `import { createClient } from "@libsql/client";
const c = createClient({ url: "file:" + process.argv[1] });
const tx = await c.transaction("read");
await tx.execute("select count(*) from tags");
console.log("reading");
await new Promise((r) => setTimeout(r, 500));
await tx.commit();
c.close();`;

test("a write waits for another process's read instead of failing with SQLITE_BUSY", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "portfolio-busy-")), "portfolio.db");
  const setup = createClient({ url: `file:${file}` });
  await setup.execute(
    "create table tags (id integer primary key autoincrement, created_at integer not null)",
  );
  setup.close();
  const reader = spawn(process.execPath, ["--input-type=module", "-e", READER, file]);
  const exited = new Promise((resolve) => reader.on("exit", resolve));
  await new Promise<void>((resolve) =>
    reader.stdout.on("data", (d) => String(d).includes("reading") && resolve()),
  );
  const db = createDb(`file:${file}`);
  await expect(db.insert(tags).values({ createdAt: new Date() })).resolves.toBeDefined();
  await exited;
});

test("both drivers' databases fit the shared, driver-neutral Db type", () => {
  expectTypeOf<LibSQLDatabase<typeof schema>>().toExtend<Db>();
  expectTypeOf<DrizzleD1Database<typeof schema>>().toExtend<Db>();
  // Driver-neutral: run() results are not libsql's ResultSet. Fails to type-check on today's Db.
  expectTypeOf<Awaited<ReturnType<Db["run"]>>>().toBeUnknown();
});

const DRIVER = /["'](@libsql\/|drizzle-orm\/(libsql|d1)["'/])/;

/** True when a statement in `source` names a database driver without being `import type`/`export type`. */
function runtimeDriverImports(source: string): boolean {
  return source
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .some((statement) => DRIVER.test(statement) && !/^(import|export) type\b/.test(statement));
}

test.each([
  ['import { drizzle } from "drizzle-orm/libsql";'],
  ['import {\n  drizzle,\n} from "drizzle-orm/libsql";'],
  ['import "drizzle-orm/libsql";'],
  ['const m = await import("drizzle-orm/d1");'],
  ['import { createClient } from "@libsql/client/web";'],
  ["import { drizzle } from 'drizzle-orm/libsql';"],
  ['export { drizzle } from "drizzle-orm/d1";'],
])("the driver guard flags a runtime driver import: %s", (source) => {
  expect(runtimeDriverImports(source)).toBe(true);
});

test.each([
  ['import type { LibSQLDatabase } from "drizzle-orm/libsql";'],
  ['import type {\n  DrizzleD1Database,\n} from "drizzle-orm/d1";'],
  ['export type { ResultSet } from "@libsql/client";'],
  ['import type { BatchResponse } from "drizzle-orm/batch";'],
])("the driver guard allows type-only imports: %s", (source) => {
  expect(runtimeDriverImports(source)).toBe(false);
});

test("db/client.ts loads no database driver at runtime", async () => {
  const source = await readFile(
    new URL("../../src/lib/server/db/client.ts", import.meta.url),
    "utf8",
  );
  expect(runtimeDriverImports(source)).toBe(false);
  // Db is built from drizzle's shared types only, so no driver's typings shape it.
  expect(source).not.toMatch(DRIVER);
});
