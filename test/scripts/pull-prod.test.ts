import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { describe, expect, test } from "vitest";
import { listSnapshots } from "../../scripts/backup.mjs";
import { readPullConfig } from "../../scripts/pull-prod-api.mjs";
import { MEDIA_KEY as PULL_MEDIA_KEY } from "../../scripts/pull-prod.mjs";
import { MEDIA_KEY } from "../../src/lib/content/uploads";
import { MEDIA_KEY_SEEDED, probeMiniflare } from "../helpers/d1-export.mjs";
import {
  ACCOUNT,
  BODY_SECRET,
  BUCKET,
  bytesFor,
  DATABASE,
  fixture,
  genuineDump,
  SIGNED_SECRET,
  TOKEN,
} from "../helpers/pull-prod.mjs";
import { configText, fixture as configFixture } from "./remote-fixtures";

// Like test/d1/batch.test.ts, but never silently skipped in CI.
const probe = await probeMiniflare();
if (!probe.ok && process.env.CI) throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const KEY_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
const KEY_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg";
const KEY_C = "cccccccccccccccccccccccccccccccc.pdf";
const ETAG = "0123456789abcdef0123456789abcdef";

async function rows(dbPath: string, sql: string) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    return (await client.execute(sql)).rows.map((r) => ({ ...r }));
  } finally {
    client.close();
  }
}

function leftovers(f: { names(): string[] }) {
  return f.names().filter((n) => n.startsWith(".partial-") || n === ".pull-prod.lock");
}

describe.skipIf(!probe.ok)("pull-prod", () => {
  describe("genuine dump", () => {
    test("is a real Miniflare export that needs enforcement off to import", async () => {
      const { sql } = await genuineDump();
      expect(sql).toContain("__drizzle_migrations");
      expect(sql).toMatch(/sqlite_sequence/);
      expect(sql).toContain("char(10)");
      expect(sql).not.toMatch(/_cf_/);
      expect(sql.indexOf('INSERT INTO "experience_translations"')).toBeGreaterThanOrEqual(0);
      expect(sql.indexOf('INSERT INTO "experience_translations"')).toBeLessThan(
        sql.indexOf("CREATE TABLE `experiences`"),
      );
      expect(sql.indexOf('INSERT INTO "post_tags"')).toBeLessThan(
        sql.indexOf("CREATE TABLE `posts`"),
      );
    });

    test("the full dump imports and round-trips types, relations, newlines and sequences", async () => {
      const f = await fixture();
      const r = await f.pull(19);
      const db = join(r.path, "portfolio.db");
      expect(await rows(db, "PRAGMA integrity_check")).toEqual([{ integrity_check: "ok" }]);
      expect(await rows(db, "PRAGMA foreign_key_check")).toEqual([]);
      expect(
        await rows(db, "select hash, created_at from __drizzle_migrations order by created_at"),
      ).toEqual(f.dump.tracking.map((t: object) => ({ ...t })));
      const summary = await rows(
        db,
        "select summary_md from experience_translations where locale = 'en'",
      );
      expect(summary[0].summary_md).toBe(f.dump.newlineText);
      expect(await rows(db, "select post_id, tag_id from post_tags")).toEqual([
        { post_id: 1, tag_id: 1 },
      ]);
      expect(
        await rows(db, "select seq from sqlite_sequence where name = 'login_attempts'"),
      ).toEqual([{ seq: 3 }]);
      expect(await rows(db, "select name from sqlite_schema where name glob '_cf_*'")).toEqual([]);
    });

    test("an orphan child row fails the post-import foreign-key check", async () => {
      const f = await fixture();
      await f.pull(18);
      f.setSql(`${f.dump.sql}\nINSERT INTO "post_tags" ("post_id","tag_id") VALUES(99,99);`);
      await expect(f.pull(19)).rejects.toThrow(/foreign.key/i);
      expect(leftovers(f)).toEqual([]);
    });
  });

  describe("layout and visibility", () => {
    test("publishes backup-compatible layout and manifest", async () => {
      const f = await fixture();
      const r = await f.pull(19);
      expect(r.name).toBe("2026-12-19T031500Z");
      expect((readdirSync(r.path) as string[]).sort()).toEqual([
        "manifest.json",
        "portfolio.db",
        "uploads",
      ]);
      expect(listSnapshots(f.backupDir)).toEqual([
        { name: r.name, dbBytes: expect.any(Number), uploads: 1, pulled: true },
      ]);
      const manifest = JSON.parse(readFileSync(join(r.path, "manifest.json"), "utf8"));
      expect(manifest).toMatchObject({ name: r.name, createdAt: "2026-12-19T03:15:00.000Z" });
      expect(manifest.source).toEqual(f.source);
      expect(manifest.media).toEqual([
        { key: MEDIA_KEY_SEEDED, etag: ETAG, size: bytesFor(MEDIA_KEY_SEEDED).length },
      ]);
      expect(readFileSync(join(r.path, "uploads", MEDIA_KEY_SEEDED))).toEqual(
        Buffer.from(bytesFor(MEDIA_KEY_SEEDED)),
      );
      expect(readdirSync(f.backupDir)).toEqual([r.name]);
    });

    test("failed export publishes nothing and never rotates", async () => {
      const f = await fixture();
      await f.pull(18);
      f.failExport();
      await expect(f.pull(19, 1)).rejects.toThrow();
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
    });

    test("the new snapshot stays hidden until its last media response completes", async () => {
      const f = await fixture({ media: {} });
      await f.pull(18);
      f.setMedia(KEY_A);
      const release = f.hold(KEY_A);
      const running = f.pull(19, 1);
      await f.waitFor((e: { path: string }) => e.path.endsWith(KEY_A));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(listSnapshots(f.backupDir).map((s) => s.name)).toEqual(["2026-12-18T031500Z"]);
      expect(f.names()).toContain(".partial-2026-12-19T031500Z");
      expect(existsSync(join(f.backupDir, ".partial-2026-12-19T031500Z", "portfolio.db"))).toBe(
        true,
      );
      expect(f.names()).not.toContain("2026-12-19T031500Z");
      release();
      const r = await running;
      expect(r.removed).toEqual(["2026-12-18T031500Z"]);
      expect(f.names()).toEqual(["2026-12-19T031500Z"]);
    });
  });

  describe("incremental media", () => {
    test("fetches only new keys and shares inodes; older snapshots can go", async () => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      const first = await f.pull(18);
      f.setMedia(KEY_B);
      f.state.log.length = 0;
      const second = await f.pull(19);
      expect(f.gets()).toEqual([KEY_B]);
      const a1 = statSync(join(first.path, "uploads", KEY_A));
      const a2 = statSync(join(second.path, "uploads", KEY_A));
      expect([a2.dev, a2.ino]).toEqual([a1.dev, a1.ino]);
      rmSync(first.path, { recursive: true });
      expect(readFileSync(join(second.path, "uploads", KEY_A))).toEqual(
        Buffer.from(bytesFor(KEY_A)),
      );
      expect(readFileSync(join(second.path, "uploads", KEY_B))).toEqual(
        Buffer.from(bytesFor(KEY_B)),
      );
    });

    test("a key that vanishes from the bucket is dropped from the new snapshot only", async () => {
      const f = await fixture({ media: { [KEY_A]: {}, [KEY_B]: {} } });
      const first = await f.pull(18);
      f.removeMedia(KEY_B);
      const second = await f.pull(19);
      expect(readdirSync(join(second.path, "uploads"))).toEqual([KEY_A]);
      expect((readdirSync(join(first.path, "uploads")) as string[]).sort()).toEqual([KEY_A, KEY_B]);
    });

    test.each([
      ["a plain etag", "0123456789abcdef0123456789abcdef"],
      ["a multipart etag", "0123456789abcdef-3"],
    ])("%s: stored exactly as listed, header quoted", async (_, etag) => {
      const f = await fixture({ media: { [KEY_A]: { etag } } });
      const r = await f.pull(19);
      expect(JSON.parse(readFileSync(join(r.path, "manifest.json"), "utf8")).media[0].etag).toBe(
        etag,
      );
      const again = await f.pull(20);
      f.state.log.length = 0;
      await f.pull(21);
      expect(f.gets()).toEqual([]);
      expect(again.name).toBe("2026-12-20T031500Z");
    });

    test.each([
      ["a different etag", `"fedcba9876543210fedcba9876543210"`],
      ["a weak etag", `W/"${ETAG}"`],
      ["an unquoted etag", ETAG],
      ["a missing etag", null],
    ])("rejects %s in the Get header", async (_, header) => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      f.state.getOverrides.set(KEY_A, { header });
      await expect(f.pull(19)).rejects.toThrow();
      expect(f.names()).toEqual([]);
    });

    test.each([
      [
        "a changed etag",
        (f: Awaited<ReturnType<typeof fixture>>) =>
          f.setMedia(KEY_A, { etag: "ffffffffffffffffffffffffffffffff", bytes: bytesFor("new") }),
      ],
      [
        "a changed size",
        (f: Awaited<ReturnType<typeof fixture>>) =>
          f.setMedia(KEY_A, { bytes: bytesFor(KEY_A, 80) }),
      ],
    ])("downloads again for %s", async (_, change) => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      await f.pull(18);
      change(f);
      f.state.log.length = 0;
      const r = await f.pull(19);
      expect(f.gets()).toEqual([KEY_A]);
      expect(readFileSync(join(r.path, "uploads", KEY_A)).length).toBe(
        f.state.objects.get(KEY_A).bytes.length,
      );
    });

    test.each([
      [
        "a manifest without media metadata",
        (p: string) => {
          const file = join(p, "manifest.json");
          const m = JSON.parse(readFileSync(file, "utf8"));
          delete m.media;
          delete m.source;
          writeFileSync(file, JSON.stringify(m));
        },
      ],
      [
        "a different bucket",
        (p: string) => {
          const file = join(p, "manifest.json");
          const m = JSON.parse(readFileSync(file, "utf8"));
          m.source.bucket = "other-bucket";
          writeFileSync(file, JSON.stringify(m));
        },
      ],
      [
        "a different account",
        (p: string) => {
          const file = join(p, "manifest.json");
          const m = JSON.parse(readFileSync(file, "utf8"));
          m.source.accountId = "ffffffffffffffffffffffffffffffff";
          writeFileSync(file, JSON.stringify(m));
        },
      ],
      [
        "a different database",
        (p: string) => {
          const file = join(p, "manifest.json");
          const m = JSON.parse(readFileSync(file, "utf8"));
          m.source.databaseId = "99999999-2222-4333-8444-555555555555";
          writeFileSync(file, JSON.stringify(m));
        },
      ],
      ["a missing file", (p: string) => unlinkSync(join(p, "uploads", KEY_A))],
      ["a wrong local size", (p: string) => truncateSync(join(p, "uploads", KEY_A), 3)],
      [
        "a symlink",
        (p: string) => {
          const file = join(p, "uploads", KEY_A);
          const target = join(p, "..", "target.bin");
          writeFileSync(target, bytesFor(KEY_A));
          unlinkSync(file);
          symlinkSync(target, file);
        },
      ],
      [
        "a symlinked snapshot directory",
        (p: string) => {
          const real = `${p}-real`;
          renameSync(p, real);
          symlinkSync(real, p);
        },
      ],
      [
        "a symlinked uploads directory",
        (p: string) => {
          const real = join(p, "..", "uploads-real");
          renameSync(join(p, "uploads"), real);
          symlinkSync(real, join(p, "uploads"));
        },
      ],
    ])("does not reuse a snapshot with %s", async (_, damage) => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      const first = await f.pull(18);
      damage(first.path);
      f.state.log.length = 0;
      const r = await f.pull(19);
      expect(f.gets()).toEqual([KEY_A]);
      const file = join(r.path, "uploads", KEY_A);
      expect(lstatSync(file).isFile()).toBe(true);
      expect(readFileSync(file)).toEqual(Buffer.from(bytesFor(KEY_A)));
    });

    test.each(["EXDEV", "EPERM", "EOPNOTSUPP"])(
      "copies exactly when hardlinking fails with %s",
      async (code) => {
        const f = await fixture({ media: { [KEY_A]: {} } });
        const first = await f.pull(18);
        const before = statSync(join(first.path, "uploads", KEY_A));
        const link = () => {
          throw Object.assign(new Error("nope"), { code });
        };
        f.state.log.length = 0;
        const r = await f.pull(19, 7, { link });
        expect(f.gets()).toEqual([]);
        const copy = statSync(join(r.path, "uploads", KEY_A));
        expect(copy.ino).not.toBe(before.ino);
        expect(readFileSync(join(r.path, "uploads", KEY_A))).toEqual(Buffer.from(bytesFor(KEY_A)));
        const after = statSync(join(first.path, "uploads", KEY_A));
        expect([after.ino, after.mtimeMs, after.size]).toEqual([
          before.ino,
          before.mtimeMs,
          before.size,
        ]);
      },
    );

    test("another hardlink error is a failure, not a silent copy", async () => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      await f.pull(18);
      const link = () => {
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      };
      await expect(f.pull(19, 7, { link })).rejects.toThrow();
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
    });
  });

  describe("failure safety", () => {
    const cases: [string, (f: Awaited<ReturnType<typeof fixture>>) => void | Promise<void>][] = [
      ["export failure", (f) => f.failExport()],
      ["malformed SQL", (f) => f.setSql("this is not sql;")],
      [
        "SQL without the tracking table",
        (f) => f.setSql('CREATE TABLE "t" (id integer primary key);'),
      ],
      [
        "an object that is missing",
        (f) => {
          f.state.listing = [{ key: KEY_C, etag: ETAG, size: 4 }];
        },
      ],
      [
        "an object with a size mismatch",
        (f) => f.state.getOverrides.set(KEY_A, { body: bytesFor("short", 5) }),
      ],
      ["an object returning 500", (f) => f.state.getOverrides.set(KEY_A, { status: 500 })],
      ["an interrupted download", (f) => f.state.getOverrides.set(KEY_A, { interrupt: true })],
      [
        "an etag mismatch",
        (f) => f.state.getOverrides.set(KEY_A, { header: '"ffffffffffffffffffffffffffffffff"' }),
      ],
    ];
    test.each(cases)("%s removes only this partial and keeps old snapshots", async (_, break_) => {
      const f = await fixture({ media: {} });
      await f.pull(17);
      await f.pull(18);
      f.setMedia(KEY_A);
      await break_(f);
      await expect(f.pull(19, 1)).rejects.toThrow();
      expect(f.names()).toEqual(["2026-12-17T031500Z", "2026-12-18T031500Z"]);
    });

    test("a page-two failure removes the partial", async () => {
      const f = await fixture({ media: { [KEY_A]: {}, [KEY_B]: {} }, pageSize: 1 });
      await f.pull(18);
      f.state.listFailPage = 1;
      await expect(f.pull(19, 1)).rejects.toThrow();
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
    });

    test("an export that never completes times out", async () => {
      const f = await fixture({ apiOptions: { deadlineMs: 120 } });
      await f.pull(18);
      f.state.exportMode = "active";
      await expect(f.pull(19, 1)).rejects.toThrow(/timed out|deadline/i);
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
    });

    test("diagnostics never carry the token, signed URL, SQL or response bodies", async () => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      const messages: string[] = [];
      const secrets = [TOKEN, SIGNED_SECRET, BODY_SECRET, "CREATE TABLE", "signed/dump.sql"];
      for (const break_ of [
        () => f.failExport(),
        () => {
          f.state.exportMode = "ok";
          f.state.exportPolls = 0;
          f.setSql("INSERT INTO nowhere VALUES (1);");
        },
        () => {
          f.setSql(f.dump.sql);
          f.state.getOverrides.set(KEY_A, { status: 500 });
        },
      ]) {
        break_();
        try {
          await f.pull(19);
        } catch (error) {
          messages.push(String((error as Error).stack ?? error));
        }
      }
      expect(messages).toHaveLength(3);
      for (const text of messages) for (const s of secrets) expect(text).not.toContain(s);
    });
  });

  describe("pagination and input safety", () => {
    test("accepts an empty bucket", async () => {
      const f = await fixture({ media: {} });
      const r = await f.pull(19);
      expect(readdirSync(join(r.path, "uploads"))).toEqual([]);
      expect(listSnapshots(f.backupDir)[0].uploads).toBe(0);
    });

    test("accepts an empty bucket listed without result_info, as live Cloudflare returns it", async () => {
      const f = await fixture({ media: {} });
      f.state.omitResultInfo = true;
      const r = await f.pull(19);
      expect(readdirSync(join(r.path, "uploads"))).toEqual([]);
    });

    test("treats a short page without result_info as the last page", async () => {
      const f = await fixture({ media: { [KEY_A]: {}, [KEY_B]: {} } });
      f.state.omitResultInfo = true;
      const r = await f.pull(19);
      expect((readdirSync(join(r.path, "uploads")) as string[]).sort()).toEqual([KEY_A, KEY_B]);
      expect(f.log.filter((e: { path: string }) => e.path.endsWith("/objects"))).toHaveLength(1);
    });

    test("rejects a full page without result_info rather than dropping media", async () => {
      const media = Object.fromEntries(
        Array.from({ length: 1000 }, (_, i) => [`${i.toString(16).padStart(32, "0")}.png`, {}]),
      );
      const f = await fixture({ media, pageSize: 1000 });
      f.state.omitResultInfo = true;
      await expect(f.pull(19)).rejects.toThrow("r2 list: full page without pagination info");
      expect(f.names()).toEqual([]);
    });

    test("follows every page", async () => {
      const f = await fixture({ media: { [KEY_A]: {}, [KEY_B]: {}, [KEY_C]: {} }, pageSize: 1 });
      const r = await f.pull(19);
      expect((readdirSync(join(r.path, "uploads")) as string[]).sort()).toEqual([
        KEY_A,
        KEY_B,
        KEY_C,
      ]);
      const lists = f.log.filter((e: { path: string }) => e.path.endsWith("/objects"));
      expect(lists).toHaveLength(3);
      expect(lists[0].query).toContain("per_page=1000");
      expect(lists[0].query).not.toContain("delimiter");
      expect(lists[1].query).toContain("cursor=1");
    });

    test("rejects a repeated cursor", async () => {
      const f = await fixture({ media: { [KEY_A]: {}, [KEY_B]: {}, [KEY_C]: {} }, pageSize: 1 });
      f.state.fixedCursor = "same";
      await expect(f.pull(19)).rejects.toThrow();
      expect(f.names()).toEqual([]);
    });

    test("rejects duplicate keys across pages", async () => {
      const f = await fixture({ media: { [KEY_A]: {} }, pageSize: 1 });
      f.state.listing = [
        { key: KEY_A, etag: ETAG, size: 64 },
        { key: KEY_A, etag: ETAG, size: 64 },
      ];
      await expect(f.pull(19)).rejects.toThrow();
      expect(f.names()).toEqual([]);
    });

    test.each([
      ["a non-string etag", { key: KEY_A, etag: 5, size: 64 }],
      ["a missing etag", { key: KEY_A, size: 64 }],
      ["a negative size", { key: KEY_A, etag: ETAG, size: -1 }],
      ["a fractional size", { key: KEY_A, etag: ETAG, size: 1.5 }],
      ["a string size", { key: KEY_A, etag: ETAG, size: "64" }],
      ["traversal", { key: "../aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png", etag: ETAG, size: 1 }],
      ["an absolute path", { key: "/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png", etag: ETAG, size: 1 }],
      ["a nested key", { key: `dir/${KEY_A}`, etag: ETAG, size: 1 }],
      ["an unexpected key", { key: "notes.txt", etag: ETAG, size: 1 }],
      ["an uppercase key", { key: KEY_A.toUpperCase(), etag: ETAG, size: 1 }],
    ])("rejects %s", async (_, entry) => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      f.state.listing = [entry];
      await expect(f.pull(19)).rejects.toThrow();
      expect(f.names()).toEqual([]);
      expect(f.gets()).toEqual([]);
    });

    test("the media key pattern matches the application's", () => {
      expect(PULL_MEDIA_KEY.source).toBe(MEDIA_KEY.source);
      expect(PULL_MEDIA_KEY.flags).toBe(MEDIA_KEY.flags);
    });
  });

  describe("the SQL download timeout", () => {
    // The body streams for ~600 ms: longer than timeoutMs (per request), shorter than downloadTimeoutMs.
    const slow = { chunks: 12, delayMs: 50 };

    test("a short downloadTimeoutMs cuts a slow body", async () => {
      const f = await fixture({ media: {}, apiOptions: { downloadTimeoutMs: 200 } });
      f.state.slowSql = slow;
      await expect(f.api.exportSql()).rejects.toThrow(/d1 download: interrupted/);
    });

    test("the per-request timeoutMs does not cut the download", async () => {
      const f = await fixture({ media: {}, apiOptions: { timeoutMs: 200 } });
      f.state.slowSql = slow;
      expect(await f.api.exportSql()).toContain("__drizzle_migrations");
    });
  });

  describe("rotation, collisions and locking", () => {
    test("keeps seven newest distinct days and only the newest snapshot per day", async () => {
      const f = await fixture({ media: {} });
      for (let day = 10; day <= 18; day++) await f.pull(day);
      await f.pull(18, 7, { second: 30 });
      expect(f.names()).toEqual([
        "2026-12-12T031500Z",
        "2026-12-13T031500Z",
        "2026-12-14T031500Z",
        "2026-12-15T031500Z",
        "2026-12-16T031500Z",
        "2026-12-17T031500Z",
        "2026-12-18T031530Z",
      ]);
      // Ten full pulls: a busy CI runner can need more than the default 5 s.
    }, 30_000);

    test("keeps foreign names and young partials, removes stale partials", async () => {
      const f = await fixture({ media: {} });
      f.mkdir("notes");
      f.mkdir(".partial-2026-12-19T031000Z");
      f.mkdir(".partial-2026-12-18T010000Z");
      await f.pull(19);
      expect(f.names()).toEqual([".partial-2026-12-19T031000Z", "2026-12-19T031500Z", "notes"]);
    });

    test.each([0, -1, 1.5, Number.NaN])(
      "rejects keep=%s before any I/O or network",
      async (keep) => {
        const f = await fixture();
        await expect(f.pull(19, keep)).rejects.toThrow(/keep/);
        expect(existsSync(f.backupDir)).toBe(false);
        expect(f.log).toEqual([]);
      },
    );

    test("a colliding snapshot name is refused without deleting anything", async () => {
      const f = await fixture({ media: {} });
      const first = await f.pull(19);
      const before = readFileSync(join(first.path, "manifest.json"), "utf8");
      await expect(f.pull(19)).rejects.toThrow(/already exists/);
      expect(readFileSync(join(first.path, "manifest.json"), "utf8")).toBe(before);
      expect(f.names()).toEqual(["2026-12-19T031500Z"]);
    });

    test("a held lock refuses the pull and is left alone", async () => {
      const f = await fixture({ media: {} });
      f.mkdir(".pull-prod.lock");
      await f.pull(18).then(
        () => {
          throw new Error("expected the pull to fail");
        },
        (error: Error) => expect(error.message).toMatch(/lock/i),
      );
      expect(f.names()).toEqual([".pull-prod.lock"]);
      expect(f.log).toEqual([]);
    });

    test("a held lock's error names the owner's pid and start time", async () => {
      const f = await fixture({ media: {} });
      f.mkdir(".pull-prod.lock");
      writeFileSync(
        join(f.backupDir, ".pull-prod.lock", "owner.json"),
        JSON.stringify({ pid: 4242, startedAt: "2026-12-19T03:00:00.000Z", host: "box" }),
      );
      await expect(f.pull(18)).rejects.toThrow(/pid 4242.*2026-12-19T03:00:00\.000Z/);
      expect(existsSync(join(f.backupDir, ".pull-prod.lock", "owner.json"))).toBe(true);
    });

    test("the lock records its owner while the pull runs and is removed with it", async () => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      const release = f.hold(KEY_A);
      const running = f.pull(18);
      await f.waitFor((e: { path: string }) => e.path.includes(KEY_A));
      const owner = JSON.parse(
        readFileSync(join(f.backupDir, ".pull-prod.lock", "owner.json"), "utf8"),
      );
      expect(owner).toEqual({
        pid: process.pid,
        startedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
        host: expect.any(String),
      });
      release();
      await running;
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
    });

    test("two concurrent pulls: one wins, the other leaves nothing behind", async () => {
      const f = await fixture({ media: {} });
      const results = await Promise.allSettled([f.pull(19), f.pull(20)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(f.names()).toHaveLength(1);
      expect(f.names()[0]).toMatch(/^2026-12-/);
    });

    test("the lock is released after success and after rotation failure", async () => {
      const f = await fixture({ media: {} });
      await f.pull(18);
      expect(f.names()).toEqual(["2026-12-18T031500Z"]);
      const stuck = join(f.backupDir, ".partial-2026-12-10T031500Z");
      mkdirSync(join(stuck, "inner"), { recursive: true });
      writeFileSync(join(stuck, "inner", "file"), "x");
      chmodSync(join(stuck, "inner"), 0o000);
      try {
        await expect(f.pull(19)).rejects.toThrow(/2026-12-19T031500Z/);
        expect(f.names()).toEqual([
          ".partial-2026-12-10T031500Z",
          "2026-12-18T031500Z",
          "2026-12-19T031500Z",
        ]);
      } finally {
        chmodSync(join(stuck, "inner"), 0o700);
      }
    });
  });

  describe("account and secret boundaries", () => {
    const base = {
      CF_ACCOUNT_ID: ACCOUNT,
      CF_D1_DATABASE_ID: DATABASE,
      CF_R2_BUCKET: "portfolio-media",
      CF_PULL_TOKEN: "fake-token",
    };

    test("reads the validated configuration", () => {
      expect(readPullConfig({ env: base, cwd: configFixture() })).toEqual({
        accountId: ACCOUNT,
        databaseId: DATABASE,
        bucket: "portfolio-media",
        token: "fake-token",
      });
    });

    test.each([
      ["a missing account", { CF_ACCOUNT_ID: undefined }],
      ["an empty account", { CF_ACCOUNT_ID: "" }],
      ["a mismatched account", { CF_ACCOUNT_ID: "ffffffffffffffffffffffffffffffff" }],
      ["a missing database", { CF_D1_DATABASE_ID: undefined }],
      ["a mismatched database", { CF_D1_DATABASE_ID: "99999999-2222-4333-8444-555555555555" }],
      ["a missing bucket", { CF_R2_BUCKET: undefined }],
      ["a mismatched bucket", { CF_R2_BUCKET: "other-bucket" }],
      ["the binding key as bucket", { CF_R2_BUCKET: "MEDIA" }],
      ["a missing token", { CF_PULL_TOKEN: undefined }],
      ["an empty token", { CF_PULL_TOKEN: "" }],
      [
        "a mismatched CLOUDFLARE_ACCOUNT_ID",
        { CLOUDFLARE_ACCOUNT_ID: "ffffffffffffffffffffffffffffffff" },
      ],
      ["an empty CLOUDFLARE_ACCOUNT_ID", { CLOUDFLARE_ACCOUNT_ID: "" }],
    ])("rejects %s before networking", (_, change) => {
      const env = { ...base, ...change };
      expect(() => readPullConfig({ env, cwd: configFixture() })).toThrow();
    });

    test("a deploy token is never an implicit pull token", () => {
      const env = { ...base, CF_PULL_TOKEN: undefined, CLOUDFLARE_API_TOKEN: "deploy-token" };
      expect(() => readPullConfig({ env, cwd: configFixture() })).toThrow(/CF_PULL_TOKEN/);
    });

    test.each([
      ["commented decoy only", configText().replace("accountId", "// accountId")],
      [
        "commented bucket only",
        configText().replace(
          /MEDIA: .*\n/,
          '// MEDIA: bindings.r2({ name: "portfolio-media" }),\n',
        ),
      ],
      ["duplicate DB binding", configText({ extra: `DB: bindings.d1({ id: "${DATABASE}" }),` })],
    ])("rejects an ambiguous config: %s", (_, config) => {
      expect(() => readPullConfig({ env: base, cwd: configFixture({ config }) })).toThrow();
    });

    test("only the bearer-authenticated API calls carry Authorization, never the signed URL", async () => {
      const f = await fixture({ media: { [KEY_A]: {} } });
      await f.pull(19);
      const signed = f.log.filter((e: { path: string }) => e.path.startsWith("/signed/"));
      expect(signed).toHaveLength(1);
      expect(signed[0].auth).toBe(false);
      const api = f.log.filter((e: { path: string }) => !e.path.startsWith("/signed/"));
      expect(api.length).toBeGreaterThan(3);
      expect(api.every((e: { auth: boolean }) => e.auth)).toBe(true);
      const exports = api.filter((e: { path: string }) => e.path.endsWith("/export"));
      expect(exports.every((e: { method: string }) => e.method === "POST")).toBe(true);
      expect(exports[0].json).toEqual({
        output_format: "polling",
        dump_options: { tables: [], no_schema: false, no_data: false },
      });
      expect(exports[1].json).toEqual({
        output_format: "polling",
        current_bookmark: "bookmark-1",
        dump_options: { tables: [], no_schema: false, no_data: false },
      });
      expect(api.every((e: { method: string }) => e.method === "GET" || e.method === "POST")).toBe(
        true,
      );
    });
  });

  describe("deadline", () => {
    test("deadline exceeded publishes nothing, leaves no partial and keeps earlier snapshots", async () => {
      const f = await fixture();
      await f.pull(18);
      const before = f.names();
      let t = 0;
      const api = {
        ...f.api,
        exportSql: async () => {
          const sql = await f.api.exportSql();
          t = 46 * 60 * 1000; // the export "took" 46 minutes
          return sql;
        },
      };
      await expect(f.pull(19, 7, { api, clock: () => t })).rejects.toThrow("deadline exceeded");
      expect(f.names()).toEqual(before);
      expect(leftovers(f)).toEqual([]);
      expect(listSnapshots(f.backupDir).map((s: { name: string }) => s.name)).toEqual([
        "2026-12-18T031500Z",
      ]);
    });
  });

  describe("entrypoints", () => {
    test("importing the pull modules performs no I/O", () => {
      const code = [
        "import('./scripts/pull-prod-api.mjs')",
        ".then(() => import('./scripts/pull-prod.mjs'))",
        ".then(() => { const h = process.getActiveResourcesInfo().filter((r) => !['TTYWrap', 'PipeWrap'].includes(r)); console.log(JSON.stringify(h)); })",
      ].join("");
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
        encoding: "utf8",
        env: { PATH: process.env.PATH },
      });
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout.trim())).toEqual([]);
    }, 30_000);

    test("the CLI fails with a redacted reason when unconfigured", () => {
      const result = spawnSync(process.execPath, [`${process.cwd()}/scripts/pull-prod.mjs`], {
        encoding: "utf8",
        env: { PATH: process.env.PATH, CF_PULL_TOKEN: "do-not-print-me" },
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/^pull-prod: /);
      expect(result.stderr).not.toContain("do-not-print-me");
    });
  });
});

test("keeps the bucket constant referenced", () => {
  expect(BUCKET).toBe("portfolio-media");
});
