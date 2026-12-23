import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { compareData } from "../../scripts/compare-cf-data.mjs";
import { runPush } from "../../scripts/push-to-cf.mjs";
import { openD1, probeMiniflare } from "../helpers/d1-export.mjs";
import { fixture as pullFixture } from "../helpers/pull-prod.mjs";
import {
  CONFIG,
  DEFAULT_MEDIA,
  dataDirectory,
  execute,
  fakeBucket,
  keyOf,
  parseCf,
  REMOTE_SEED,
  SENTINEL,
  writeManifest,
} from "../helpers/push-to-cf.mjs";

const probe = await probeMiniflare();
if (!probe.ok && process.env.CI) throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const REMOTE_ONLY = keyOf("9");
const summary = (r: Awaited<ReturnType<typeof compareData>>) => ({
  ok: r.ok,
  failed: r.checks.filter((c) => !c.ok).map((c) => c.name),
});

describe.skipIf(!probe.ok)("home box to D1 and back", () => {
  test("a push followed by a real pull matches the source, and Node migration is a no-op", async () => {
    const source = await dataDirectory({ media: DEFAULT_MEDIA });
    const d1 = await openD1();
    try {
      await d1.migrate();
      for (const sql of REMOTE_SEED) await d1.binding.prepare(sql).run();
      const run = async (args: string[]) => {
        const command = parseCf(args);
        if (command.bookmark) return '{"bookmark":"bm"}';
        const results = await d1.binding.batch(
          command.statements.map((s: string) => d1.binding.prepare(s)),
        );
        return JSON.stringify(
          results.map((r) => {
            const found = r.results as Record<string, unknown>[];
            const columns = Object.keys(found[0] ?? {});
            const rows = found.map((row) => columns.map((c) => row[c]));
            return { success: true, meta: {}, results: { columns, rows } };
          }),
        );
      };
      const bucket = fakeBucket({ objects: { [REMOTE_ONLY]: Buffer.from("remote") } });
      const pull = await pullFixture({ sql: await d1.exportSql(), media: {} });
      const sync = async () => {
        pull.setSql(await d1.exportSql());
        for (const [key, { body }] of bucket.state)
          pull.setMedia(key, { bytes: new Uint8Array(body) });
      };
      await sync();
      const before = await pull.pull(18);

      const options = { dataDir: source, config: CONFIG, run, s3: bucket.s3, log: () => {} };
      await runPush({ ...options, apply: true });
      await sync();
      const after = await pull.pull(19);
      // The runbook compares two pulls of unchanged data by the checksum of the database file.
      const again = await pull.pull(20);
      expect(readFileSync(join(again.path, "portfolio.db"))).toEqual(
        readFileSync(join(after.path, "portfolio.db")),
      );

      const result = await compareData({ source, post: after.path, pre: before.path });
      expect(summary(result)).toEqual({ ok: true, failed: [] });
      expect(result.checks).toHaveLength(23 + 4);

      // The pulled snapshot boots on the Node target without changing anything.
      const booted = mkdtempSync(join(tmpdir(), "push-boot-"));
      dirs.push(booted);
      cpSync(after.path, booted, { recursive: true });
      const migrated = spawnSync(process.execPath, ["scripts/migrate.mjs"], {
        encoding: "utf8",
        env: { ...process.env, DATA_DIR: booted },
      });
      expect(migrated.status).toBe(0);
      expect(summary(await compareData({ source, post: booted, pre: before.path })).ok).toBe(true);

      // A failed statement in the middle of one request rolls the whole request back.
      await expect(
        run([
          "d1",
          "raw",
          CONFIG.databaseId,
          "--batch",
          JSON.stringify([{ sql: "DELETE FROM skills" }, { sql: "DELETE FROM nowhere" }]),
        ]),
      ).rejects.toThrow();
      expect(await d1.binding.prepare("select count(*) from skills").raw()).toEqual([[1]]);

      await d1.binding
        .prepare("insert into login_attempts (ip_hash, created_at) values ('n', 1)")
        .run();
      expect(await d1.binding.prepare("select max(id) from login_attempts").raw()).toEqual([[901]]);
    } finally {
      await d1.dispose();
    }
  }, 60_000);
});

/** Drops the counts, so `writeManifest` measures them again. */
const keepPull = (key: string, value: unknown) =>
  key === "dbBytes" || key === "uploads" ? undefined : value;

describe("comparator", () => {
  async function trio(postSql: string[] = [], change: (uploads: string) => void = () => {}) {
    const source = await dataDirectory({ media: DEFAULT_MEDIA });
    const post = await dataDirectory({
      manifest: { source: CONFIG, createdAt: "2026-12-19T00:00:00.000Z" },
      sql: postSql,
      media: { ...DEFAULT_MEDIA, [REMOTE_ONLY]: Buffer.from("remote") },
    });
    const pre = await dataDirectory({
      manifest: { source: CONFIG, createdAt: "2026-12-18T00:00:00.000Z" },
      seed: [],
      media: { [REMOTE_ONLY]: Buffer.from("remote") },
    });
    change(join(post, "uploads"));
    writeManifest(post, JSON.parse(readFileSync(join(post, "manifest.json"), "utf8"), keepPull));
    return { source, post, pre };
  }

  test("equal data passes, whatever the row order on disk", async () => {
    const t = await trio([
      "insert into project_tags select project_id, 6 from project_tags where false",
      "create table swap as select * from post_tags",
      "delete from post_tags",
      "insert into post_tags select * from swap",
      "drop table swap",
    ]);
    expect(summary(await compareData(t))).toEqual({ ok: true, failed: [] });
  });

  test.each([
    ["changed cell, same count", ["update posts set updated_at = 3"], ["posts"]],
    ["NULL instead of empty text", ["update profile set email = ''"], ["profile"]],
    ["missing row", ["delete from skills"], ["skills"]],
    [
      "sequence",
      ["update sqlite_sequence set seq = 1000 where name = 'tags'"],
      ["sqlite_sequence"],
    ],
    [
      "tracking",
      ["update __drizzle_migrations set created_at = created_at + 1"],
      ["__drizzle_migrations"],
    ],
  ])("%s fails", async (_, sql, failed) => {
    expect(summary(await compareData(await trio(sql)))).toEqual({ ok: false, failed });
  });

  test.each([
    ["missing key", (d: string) => rmSync(join(d, keyOf("a")))],
    ["missing remote-only key", (d: string) => rmSync(join(d, REMOTE_ONLY))],
    ["extra key", (d: string) => writeFileSync(join(d, keyOf("8")), "x")],
    ["changed bytes", (d: string) => writeFileSync(join(d, keyOf("a")), "image-X")],
    ["changed remote-only bytes", (d: string) => writeFileSync(join(d, REMOTE_ONLY), "remotX")],
  ])("media: %s fails", async (_, change) => {
    expect(summary(await compareData(await trio([], change)))).toEqual({
      ok: false,
      failed: ["uploads"],
    });
  });

  test("a table that lost AUTOINCREMENT fails", async () => {
    const t = await trio([
      "create table copy as select * from skills",
      "drop table skills",
      "create table skills (id integer primary key not null, skill_group_id integer not null, name text not null, position integer not null, foreign key (skill_group_id) references skill_groups(id) on update no action on delete cascade)",
      "insert into skills select * from copy",
      "drop table copy",
      "create index skills_group on skills (skill_group_id, position)",
    ]);
    const { ok, failed } = summary(await compareData(t));
    expect(ok).toBe(false);
    expect(failed).toContain("schema definitions");
  });

  test("the wrong directories are refused, not compared", async () => {
    const t = await trio();
    await expect(compareData({ ...t, post: t.source })).rejects.toThrow(/different directories/);
    await expect(compareData({ ...t, pre: `${t.post}/` })).rejects.toThrow(/different directories/);
    const copy = await dataDirectory({ media: DEFAULT_MEDIA });
    await expect(compareData({ ...t, post: copy })).rejects.toThrow(/not a pull/);
    await expect(compareData({ ...t, post: t.pre, pre: t.post })).rejects.toThrow(/older/);
    // The source is itself a pull, and "post" is a copy of it: nothing was pushed.
    const pull = { source: CONFIG, createdAt: "2026-12-19T00:00:00.000Z" };
    const same = await dataDirectory({ media: DEFAULT_MEDIA, manifest: pull });
    await expect(compareData({ ...t, source: same })).rejects.toThrow(/older/);
    writeManifest(t.pre, {
      source: { ...CONFIG, databaseId: "99999999-2222-4333-8444-555555555555" },
      createdAt: "2026-12-18T00:00:00.000Z",
    });
    await expect(compareData(t)).rejects.toThrow(/same database and bucket/);
    writeManifest(t.pre, { source: CONFIG, createdAt: "2026-12-18T00:00:00.000Z" });
    writeFileSync(join(t.source, "uploads", keyOf("a")), "damaged");
    await expect(compareData(t)).rejects.toThrow(/damaged/);
    writeFileSync(join(t.source, "uploads", keyOf("a")), DEFAULT_MEDIA[keyOf("a")]);
    rmSync(join(t.post, "uploads", keyOf("a")));
    await expect(compareData(t)).rejects.toThrow(/incomplete/);
  });

  test("a dropped index fails", async () => {
    const t = await trio(["drop index post_translations_post_locale"]);
    expect(summary(await compareData(t))).toEqual({ ok: false, failed: ["schema definitions"] });
  });

  test("a key whose earlier bucket bytes differ from the source fails", async () => {
    const t = await trio([], (uploads) => writeFileSync(join(uploads, keyOf("a")), "older"));
    writeFileSync(join(t.pre, "uploads", keyOf("a")), "older");
    writeManifest(t.pre, { source: CONFIG, createdAt: "2026-12-18T00:00:00.000Z" });
    expect(summary(await compareData(t))).toEqual({ ok: false, failed: ["uploads"] });
  });

  test("the command prints counts only and exits 1 on a mismatch, 1 on bad usage", async () => {
    const t = await trio();
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ["scripts/compare-cf-data.mjs", ...args], { encoding: "utf8" });
    const good = run(t.source, t.post, t.pre);
    expect(good.status).toBe(0);
    expect(good.stdout).toMatch(/^posts\s+1\s+1\s+ok$/m);
    expect(good.stdout).toMatch(/compare-cf-data: OK/);
    await execute(join(t.post, "portfolio.db"), ["update contact_messages set body = 'changed'"]);
    const bad = run(t.source, t.post, t.pre);
    expect(bad.status).toBe(1);
    expect(bad.stdout).toMatch(/^contact_messages\s+1\s+1\s+MISMATCH$/m);
    expect(good.stdout + good.stderr + bad.stdout + bad.stderr).not.toContain(SENTINEL);
    expect(run(t.source, t.post).status).toBe(1);
  }, 30_000);
});
