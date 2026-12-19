import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { expect, test } from "vitest";
import { createDb } from "../../src/lib/server/db/client";
import { tags } from "../../src/lib/server/db/schema";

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
