import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parseArgs, readPushConfig, runPush } from "../../scripts/push-to-cf.mjs";
import { applicationTables, readDataset } from "../../scripts/push-to-cf-sql.mjs";
import { readRemoteConfig } from "../../scripts/remote-config.mjs";
import { contentTypeOf } from "../../src/lib/server/storage";
import {
  dataDirectory,
  execute,
  keyOf,
  pushFixture,
  SENTINEL,
  writeManifest,
} from "../helpers/push-to-cf.mjs";
import { ACCOUNT, DATABASE, fixture as project } from "./remote-fixtures";

/** Runs the push, expects a refusal, and proves nothing remote changed and nothing private leaked. */
async function refuses(
  f: Awaited<ReturnType<typeof pushFixture>>,
  message: RegExp,
  { bookmark = false } = {},
) {
  const error = await runPush({ ...f.options, apply: true }).then(
    () => null,
    (e: Error) => e,
  );
  expect(error?.message).toMatch(message);
  expect(f.events.includes("bookmark")).toBe(bookmark);
  expect(f.writes).toEqual([]);
  expect(`${error?.message}${f.lines.join()}`).not.toContain(SENTINEL);
}

const FK = ", foreign key (skill_group_id) references skill_groups(id) on delete cascade";
const SKILLS = `create table skills (id integer primary key autoincrement not null, skill_group_id integer not null, name text not null, position integer not null${FK})`;
/** The remote with one table rebuilt from other SQL, its index included. */
const rebuilt = (name: string, sql: string) => ({
  remoteSql: [
    `drop table ${name}`,
    sql,
    "create index skills_group on skills (skill_group_id, position)",
  ],
});

describe("dry-run", () => {
  test("is the default, reads a plan and writes nothing", async () => {
    const f = await pushFixture({ extraRemoteRows: true });
    const result = await runPush(f.options);
    expect(result).toMatchObject({ mode: "dry-run", missingMedia: 1, atomic: true });
    expect(result.rows).toBeGreaterThan(20);
    expect(result.batches[0].bytes).toBeGreaterThan(0);
    expect(f.events).not.toContain("bookmark");
    expect(f.writes).toEqual([]);
    expect(await f.localFilesUnchanged()).toBe(true);
    expect(f.lines.join("\n")).not.toContain(SENTINEL);
    expect(JSON.stringify(result)).not.toContain(SENTINEL);
  });
});

describe("apply", () => {
  test("bookmarks, uploads, then replaces; a rerun is idempotent", async () => {
    const f = await pushFixture({ extraRemoteRows: true, existingRemoteMedia: true });
    const result = await runPush({ ...f.options, apply: true });
    expect(result).toMatchObject({ mode: "apply", bookmark: "bm-1" });
    expect(f.events.filter((e) => ["bookmark", "put", "d1-write"].includes(e))).toEqual([
      "bookmark",
      "put",
      "d1-write",
    ]);
    // Migrations are checked again between the uploads and the replacement.
    expect(f.events.slice(f.events.indexOf("put"))).toEqual(["put", "d1-read", "d1-write"]);
    expect(await f.sameApplicationData()).toBe(true);
    expect(await f.trackingUnchanged()).toBe(true);
    expect(await f.localFilesUnchanged()).toBe(true);
    expect(f.bucket.get(keyOf("f"))?.type).toBe("seed");
    expect(f.bucket.get(keyOf("e"))?.type).toBe("seed");
    expect(f.lines.join("\n")).not.toContain(SENTINEL);

    const puts = f.putCount();
    expect(puts).toBe(1);
    await runPush({ ...f.options, apply: true });
    expect(f.putCount()).toBe(puts);
    expect(await f.sameApplicationData()).toBe(true);
  });

  test("every table is replaced, and an empty source table empties the remote one", async () => {
    const f = await pushFixture({
      extraRemoteRows: true,
      sourceSql: [
        "delete from login_attempts",
        "delete from sqlite_sequence where name = 'login_attempts'",
      ],
    });
    await runPush({ ...f.options, apply: true });
    const remote = await f.readRemote();
    expect(remote.tables.map((t) => t.name).sort()).toEqual(applicationTables());
    expect(remote.tables.filter((t) => t.rows.length === 0).map((t) => t.name)).toEqual([
      "login_attempts",
    ]);
    expect(remote.sequence.map((s) => s.name)).not.toContain("login_attempts");
  });

  test("a deleted high id is not handed out again", async () => {
    const f = await pushFixture();
    await runPush({ ...f.options, apply: true });
    await execute(f.remoteDb, ["insert into login_attempts (ip_hash, created_at) values ('n', 1)"]);
    const table = (await f.readRemote()).tables.find((t) => t.name === "login_attempts");
    expect(table?.rows.map((r) => r[0])).toContainEqual({ type: "integer", value: 901n });
  });

  test("uploads carry the storage content type", async () => {
    const f = await pushFixture({ localOnlyMedia: 3 });
    await runPush({ ...f.options, apply: true });
    const types = [...f.bucket].map(([key, o]) => [key, o.type]);
    expect(types).toHaveLength(3);
    for (const [key, type] of types) expect(type).toBe(contentTypeOf(key));
  });

  test("control characters, which JSON makes six times longer, never block a push", async () => {
    const f = await pushFixture({
      sourceSql: Array.from(
        { length: 6 },
        () =>
          `insert into contact_messages (name, email, subject, body, locale, ip_hash, created_at) values ('n', 'e', 's', '${"\u0001".repeat(5000)}', 'en', 'h', 1)`,
      ),
    });
    await runPush({ ...f.options, apply: true });
    expect(await f.sameApplicationData()).toBe(true);
  });

  test("a large replacement spans ordered batches and says it is not atomic", async () => {
    const f = await pushFixture({
      extraRemoteRows: true,
      sourceSql: Array.from(
        { length: 5 },
        (_, i) =>
          `insert into post_translations (post_id, locale, title, slug, body_md, updated_at) values (7, 'x${i}', 't', 's', '${"é\n".repeat(9000)}', 1)`,
      ),
    });
    const result = await runPush({ ...f.options, apply: true });
    expect(result.atomic).toBe(false);
    expect(f.events.filter((e) => e === "d1-write")).toHaveLength(result.batches.length);
    expect(f.lines.join("\n")).toMatch(/NOT atomic/);
    expect(await f.sameApplicationData()).toBe(true);
  });

  test("media stored with a non-MD5 ETag is compared by its bytes", async () => {
    const f = await pushFixture({ remoteMedia: { [keyOf("a")]: Buffer.from("image-a") } });
    Object.assign(f.bucket.get(keyOf("a")) ?? {}, { etag: `${"0".repeat(32)}-2` });
    await runPush({ ...f.options, apply: true });
    expect(f.events).toContain("get");
    expect(f.putCount()).toBe(0);
  });

  test("losing an upload race to the same bytes keeps the winner", async () => {
    const f = await pushFixture({ race: { [keyOf("a")]: Buffer.from("image-a") } });
    await runPush({ ...f.options, apply: true });
    expect(f.bucket.get(keyOf("a"))?.type).toBe("racer");
    expect(await f.sameApplicationData()).toBe(true);
  });
});

describe("refusals before any write", () => {
  test("migration mismatch", async () => {
    await refuses(await pushFixture({ migrationMismatch: true }), /migration/);
  });

  test.each([
    ["empty remote tracking", { remoteSql: ["delete from __drizzle_migrations"] }, /migration/],
    [
      "missing remote tracking",
      { remoteSql: ["drop table __drizzle_migrations"] },
      /reading remote D1/,
    ],
    [
      "empty tracking on both sides",
      {
        remoteSql: ["delete from __drizzle_migrations"],
        sourceSql: ["delete from __drizzle_migrations"],
      },
      /migration/,
    ],
    ["unknown remote table", { remoteSql: ["create table extra(id integer)"] }, /tables differ/],
    ["unknown source table", { sourceSql: ["create table extra(id integer)"] }, /tables differ/],
    ["remote column drift", { remoteSql: ["alter table posts add extra text"] }, /posts/],
    [
      "a remote index that lost its uniqueness",
      {
        remoteSql: [
          "drop index post_translations_post_locale",
          "create index post_translations_post_locale on post_translations (post_id, locale)",
        ],
      },
      /definitions differ/,
    ],
    ["a remote table without its foreign key", rebuilt("skills", SKILLS.replace(FK, "")), /skills/],
    [
      "a remote column without NOT NULL",
      rebuilt("skills", SKILLS.replace("name text not null", "name text")),
      /skills/,
    ],
    [
      "a remote table without AUTOINCREMENT",
      rebuilt("skills", SKILLS.replace(" autoincrement", "")),
      /definitions differ/,
    ],
    [
      "a corrupt source index",
      {
        sourceSql: [
          "pragma writable_schema=on",
          "update sqlite_schema set rootpage = (select rootpage from sqlite_schema where name = 'posts') where name = 'tags'",
        ],
      },
      /integrity_check failed/,
    ],
    [
      "a missing remote index",
      { remoteSql: ["drop index post_translations_post_locale"] },
      /definitions differ/,
    ],
    [
      "an extra remote trigger",
      { remoteSql: ["create trigger t after delete on tags begin delete from skills; end"] },
      /definitions differ/,
    ],
    [
      "sequence mark beyond 2^53",
      { sourceSql: ["update sqlite_sequence set seq = 9007199254740993 where name = 'tags'"] },
      /sqlite_sequence of tags.*2\^53/,
    ],
    [
      "media already in R2 with other bytes",
      { remoteMedia: { [keyOf("a")]: Buffer.from("other") } },
      /different bytes/,
    ],
    [
      "NUL text",
      { sourceSql: ["update posts set cover_key = 'a'||char(0)||'b'"] },
      /posts\.cover_key.*NUL/,
    ],
    [
      "integer beyond 2^53",
      { sourceSql: ["update posts set created_at = 9007199254740993"] },
      /posts\.created_at.*2\^53/,
    ],
    [
      "stored BLOB",
      { sourceSql: ["update posts set cover_key = x'00'"] },
      /posts\.cover_key.*blob/,
    ],
    [
      "stored REAL",
      { sourceSql: ["update posts set created_at = 1.5"] },
      /posts\.created_at.*real/,
    ],
    [
      "invalid UTF-8",
      { sourceSql: ["update posts set cover_key = cast(x'ff' as text)"] },
      /posts\.cover_key.*UTF-8/,
    ],
    [
      "orphan row",
      { sourceSql: ["pragma foreign_keys=off", "insert into post_tags values (99, 99)"] },
      /foreign_key_check/,
    ],
    [
      "stale sequence",
      { sourceSql: ["update sqlite_sequence set seq = 1 where name = 'posts'"] },
      /sqlite_sequence of posts/,
    ],
    [
      "oversized row",
      { sourceSql: [`update post_translations set body_md = '${"x".repeat(100_000)}'`] },
      /post_translations: a row statement of \d+ bytes exceeds/,
    ],
    ["foreign remote key", { remoteMedia: { "../x.png": Buffer.from("x") } }, /object key/],
  ])("%s", async (_, options, message) => {
    await refuses(await pushFixture(options), message);
  });

  test("uploads that are symlinks, folders or badly named", async () => {
    for (const add of [
      (dir: string) => symlinkSync("/etc/hosts", join(dir, keyOf("d"))),
      (dir: string) => mkdirSync(join(dir, keyOf("d"))),
      (dir: string) => writeFileSync(join(dir, "notes.txt"), "x"),
    ]) {
      const f = await pushFixture();
      add(join(f.dataDir, "uploads"));
      await refuses(f, /uploads/);
    }
  });

  test("a missing database or uploads folder", async () => {
    for (const name of ["portfolio.db", "uploads"]) {
      const f = await pushFixture();
      rmSync(join(f.dataDir, name), { recursive: true });
      await refuses(f, new RegExp(name));
      expect(f.events).toEqual([]);
    }
  });

  test("an incomplete copy of a snapshot", async () => {
    const media = await pushFixture({ localOnlyMedia: 3 });
    rmSync(join(media.dataDir, "uploads", keyOf("a")));
    await refuses(media, /incomplete.*2 of 3 uploads/);
    const database = await pushFixture();
    writeManifest(database.dataDir, { dbBytes: 1 });
    await refuses(database, /incomplete.*portfolio\.db/);
    const unreadable = await pushFixture();
    writeFileSync(join(unreadable.dataDir, "manifest.json"), "{");
    await refuses(unreadable, /manifest\.json/);
  });

  test("an upload whose bytes do not match its name", async () => {
    const f = await pushFixture();
    writeFileSync(join(f.dataDir, "uploads", keyOf("a")), "");
    await refuses(f, /uploads: 1 file.*damaged/);
    expect(f.events).toEqual([]);
  });

  test("a failed remote read, without its server text", async () => {
    const f = await pushFixture({ readError: `cf d1 raw failed (exit 1): near "${SENTINEL}"` });
    await refuses(f, /^reading remote D1: cf d1 raw failed \(exit 1\)$/);
  });

  test("a data directory without a snapshot manifest", async () => {
    const f = await pushFixture();
    rmSync(join(f.dataDir, "manifest.json"));
    await refuses(f, /not a snapshot/);
    expect(f.events).toEqual([]);
  });

  test("a failed bookmark command, without its server text", async () => {
    const f = await pushFixture({
      bookmarkError: `cf d1 time-travel failed (exit 1): ${SENTINEL}`,
    });
    await refuses(f, /cf d1 time-travel failed \(exit 1\)$/, { bookmark: true });
  });

  test("a live or WAL database, without creating side files", async () => {
    const wal = await pushFixture();
    await execute(join(wal.dataDir, "portfolio.db"), ["pragma journal_mode=wal"]);
    await refuses(wal, /snapshot/);
    const busy = await pushFixture();
    writeFileSync(join(busy.dataDir, "portfolio.db-journal"), "");
    await refuses(busy, /snapshot/);
  });

  test.each([
    ["malformed", "nope"],
    ["empty", "{}"],
  ])("a %s bookmark", async (_, bookmark) => {
    await refuses(await pushFixture({ bookmark }), /d1-bookmark/, { bookmark: true });
  });
});

describe("failures after the bookmark", () => {
  test("a failed upload leaves D1 untouched", async () => {
    const f = await pushFixture({ putFails: true });
    await expect(runPush({ ...f.options, apply: true })).rejects.toThrow(/r2 put/);
    expect(f.events).not.toContain("d1-write");
    expect(f.lines.join()).toContain("bm-1");
  });

  test("a race lost to different bytes stops before D1", async () => {
    const f = await pushFixture({ race: { [keyOf("a")]: Buffer.from("other") } });
    await expect(runPush({ ...f.options, apply: true })).rejects.toThrow(/different bytes/);
    expect(f.events).not.toContain("d1-write");
    expect(f.bucket.get(keyOf("a"))?.type).toBe("racer");
  });

  test("migrations that change during the uploads stop before D1", async () => {
    const f = await pushFixture({ driftAfterPut: true });
    await expect(runPush({ ...f.options, apply: true })).rejects.toThrow(/migration/);
    expect(f.events).not.toContain("d1-write");
  });

  test("a failed batch stops at once, keeps the bookmark and hides the server text", async () => {
    const f = await pushFixture({
      failWrite: 2,
      sourceSql: Array.from(
        { length: 5 },
        (_, i) =>
          `insert into post_translations (post_id, locale, title, slug, body_md, updated_at) values (7, 'x${i}', 't', 's', '${"x".repeat(30_000)}', 1)`,
      ),
    });
    const error = await runPush({ ...f.options, apply: true }).catch((e: Error) => e);
    expect((error as Error).message).toMatch(/batch 2 of \d+.*bm-1/s);
    expect((error as Error).message).toMatch(/exit 1/);
    expect(`${(error as Error).message}${f.lines.join()}`).not.toContain(SENTINEL);
    expect(f.events.filter((e) => e === "d1-write")).toHaveLength(2);
    expect(f.events.at(-1)).toBe("d1-write");
  });
});

describe("command line", () => {
  test("the cf child process never receives the R2 keys", async () => {
    const dir = await dataDirectory();
    const out = join(dir, "child-env");
    writeFileSync(join(dir, "pnpm"), `#!/bin/sh\nenv > "${out}"\nexit 1\n`, { mode: 0o755 });
    const { accountId, databaseId } = readRemoteConfig({ cwd: process.cwd() });
    const run = spawnSync(process.execPath, ["scripts/push-to-cf.mjs"], {
      encoding: "utf8",
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        DATA_DIR: dir,
        CF_ACCOUNT_ID: accountId,
        CF_D1_DATABASE_ID: databaseId,
        CF_R2_BUCKET: "portfolio-media",
        CF_PUSH_R2_ACCESS_KEY_ID: "KEY-ID-SENTINEL",
        CF_PUSH_R2_SECRET_ACCESS_KEY: "SECRET-SENTINEL",
      },
    });
    expect(run.stderr).toBe("push-to-cf: reading remote D1: cf d1 raw failed (exit 1)\n");
    const child = readFileSync(out, "utf8");
    expect(child).toContain(`CF_ACCOUNT_ID=${accountId}`);
    expect(child).not.toContain("SENTINEL");
  }, 30_000);

  test("only one known flag is accepted", () => {
    expect(parseArgs([])).toBe(false);
    expect(parseArgs(["--dry-run"])).toBe(false);
    expect(parseArgs(["--apply"])).toBe(true);
    for (const argv of [
      ["--apply", "--dry-run"],
      ["--apply", "--apply"],
      ["--force"],
      ["--apply=true"],
      ["apply"],
      [""],
    ])
      expect(() => parseArgs(argv)).toThrow(/usage/);
  });

  test("settings must match the config and the push keys must be present", () => {
    const cwd = project();
    const env = {
      CF_ACCOUNT_ID: ACCOUNT,
      CF_D1_DATABASE_ID: DATABASE,
      CF_R2_BUCKET: "portfolio-media",
      CF_PUSH_R2_ACCESS_KEY_ID: "id",
      CF_PUSH_R2_SECRET_ACCESS_KEY: "secret",
    };
    expect(readPushConfig({ env, cwd })).toEqual({
      config: { accountId: ACCOUNT, databaseId: DATABASE, bucket: "portfolio-media" },
      keys: { accessKeyId: "id", secretAccessKey: "secret" },
    });
    for (const name of Object.keys(env)) {
      expect(() => readPushConfig({ env: { ...env, [name]: "" }, cwd })).toThrow(name);
      expect(() => readPushConfig({ env: { ...env, [name]: undefined }, cwd })).toThrow(name);
    }
    expect(() =>
      readPushConfig({ env: { ...env, CLOUDFLARE_ACCOUNT_ID: "f".repeat(32) }, cwd }),
    ).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
  });

  test("the entrypoint fails without settings, and imports start nothing", () => {
    const env = { PATH: process.env.PATH };
    const run = spawnSync(process.execPath, ["scripts/push-to-cf.mjs", "--apply"], {
      encoding: "utf8",
      env,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/^push-to-cf: CF_ACCOUNT_ID/m);
    const { accountId, databaseId } = readRemoteConfig({ cwd: process.cwd() });
    const noData = spawnSync(process.execPath, ["scripts/push-to-cf.mjs"], {
      encoding: "utf8",
      env: {
        ...env,
        CF_ACCOUNT_ID: accountId,
        CF_D1_DATABASE_ID: databaseId,
        CF_R2_BUCKET: "portfolio-media",
        CF_PUSH_R2_ACCESS_KEY_ID: "id",
        CF_PUSH_R2_SECRET_ACCESS_KEY: "secret",
      },
    });
    expect(noData.status).toBe(1);
    expect(noData.stderr).toBe("push-to-cf: DATA_DIR is not set\n");
    const code =
      "await import('./scripts/push-to-cf.mjs'); await import('./scripts/compare-cf-data.mjs'); console.log('idle')";
    const imported = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
      encoding: "utf8",
      env,
    });
    expect(imported.stdout).toBe("idle\n");
    expect(imported.status).toBe(0);
  }, 30_000);
});

test("reading a dataset keeps int64, NUL, a byte-order mark and trailing bytes exact", async () => {
  const dir = await dataDirectory({
    sql: [
      "update posts set created_at = -9223372036854775808, cover_key = char(65279)||'a'||char(0)||'b'",
    ],
  });
  const posts = (await readDataset(join(dir, "portfolio.db"))).tables.find(
    (t) => t.name === "posts",
  );
  expect(posts?.rows[0].slice(1, 3)).toEqual([
    { type: "text", value: "\ufeffa\0b" },
    { type: "integer", value: -(2n ** 63n) },
  ]);
});
