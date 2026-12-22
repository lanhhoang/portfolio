// Plain ESM (runs under `node` directly): builds a pulled snapshot of synthetic data from the
// genuine Miniflare export, served by the loopback fake API to the real `runPull`.
//   node test/helpers/pulled-snapshot.mjs <absolute-output-root>   → prints only the snapshot path
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { fixture, runCleanups } from "./pull-prod.mjs";

async function rows(dbPath, query) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    return (await client.execute(query)).rows.map((r) => ({ ...r }));
  } finally {
    client.close();
  }
}

/**
 * A pulled snapshot (real `runPull` over the fake API) plus helpers on restored data dirs.
 * `sql` replaces the genuine dump (negative controls); a rejected import rejects here.
 * @param {{ sql?: string }} [options]
 */
export async function d1Fixture({ sql } = {}) {
  const f = await fixture({ sql });
  const snapshot = await f.pull(19);
  const dataDir = mkdtempSync(join(tmpdir(), "pulled-data-"));
  const tracking = await rows(
    join(snapshot.path, "portfolio.db"),
    "select hash, created_at from __drizzle_migrations order by created_at",
  );
  const db = (dir) => join(dir, "portfolio.db");
  return {
    ...f,
    dataDir,
    snapshot,
    tracking,
    readTracking: (dir) =>
      rows(db(dir), "select hash, created_at from __drizzle_migrations order by created_at"),
    readSchema: (dir) =>
      rows(
        db(dir),
        "select type, name, sql from sqlite_schema where name not glob 'sqlite_*' order by type, name",
      ),
    readTagCount: async (dir) =>
      Number((await rows(db(dir), "select count(*) as n from tags"))[0].n),
    readRelations: async (dir) => ({
      postTags: await rows(db(dir), "select post_id, tag_id from post_tags"),
      newline: (
        await rows(db(dir), "select summary_md from experience_translations where locale = 'en'")
      )[0].summary_md,
      loginAttemptsSeq: Number(
        (await rows(db(dir), "select seq from sqlite_sequence where name = 'login_attempts'"))[0]
          .seq,
      ),
    }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (process.argv.length !== 3 || !out || !isAbsolute(out))
    throw new Error("usage: node test/helpers/pulled-snapshot.mjs <absolute-output-root>");
  if (existsSync(out) && readdirSync(out).length > 0)
    throw new Error("output root must be empty or new");
  try {
    const f = await d1Fixture();
    mkdirSync(out, { recursive: true });
    const target = join(out, f.snapshot.name);
    cpSync(f.snapshot.path, target, { recursive: true });
    process.stdout.write(`${target}\n`);
  } finally {
    await runCleanups();
  }
}
