import { type Client, createClient, type InValue } from "@libsql/client";
import { sql } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";
import { migrateRemote } from "../../scripts/migrate-d1.mjs";
import {
  createRemoteD1,
  MAX_BATCH_BYTES,
  MAX_STATEMENT_BYTES,
  runCf,
} from "../../scripts/remote-d1.mjs";
import type { Db } from "../../src/lib/server/db/client";
import { createD1Db, probeMiniflare } from "../helpers/d1";
import { createTestDb } from "../helpers/db";
import { ACCOUNT, DATABASE, fixture } from "./remote-fixtures";

const ok = (rows: unknown[][] = [], columns: string[] = []) => ({
  success: true,
  meta: {},
  results: { columns, rows },
});

describe("transport contract", () => {
  test("a batch is one cf call and results map to named rows", async () => {
    const run = vi.fn().mockResolvedValue(JSON.stringify([ok(), ok([["x", "y"]], ["b", "a"])]));
    const db = createRemoteD1({ databaseId: "test-uuid", run });
    const results = await db.batch([
      db.prepare("create table t (a)"),
      db.prepare("select ? as b, ? as a").bind("x", "y"),
    ]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(JSON.parse(run.mock.calls[0][0][4])).toEqual([
      { sql: "create table t (a)" },
      { sql: "select ? as b, ? as a", params: ["x", "y"] },
    ]);
    expect(Object.keys(results[1].results[0])).toEqual(["b", "a"]);
    expect(results[1].results).toEqual([{ b: "x", a: "y" }]);
  });

  test("empty rows are an empty array", async () => {
    const run = vi.fn().mockResolvedValue(JSON.stringify([ok([], ["a"])]));
    expect(await createRemoteD1({ databaseId: "u", run }).prepare("select 1").raw()).toEqual([]);
  });

  test.each([
    ["malformed JSON", "not json", /malformed JSON/],
    ["object instead of array", JSON.stringify(ok()), /results/],
    ["wrong result count", JSON.stringify([ok(), ok()]), /2 results/],
    ["unsuccessful inner result", JSON.stringify([{ ...ok(), success: false }]), /did not succeed/],
    ["missing rows", JSON.stringify([{ success: true, results: { columns: [] } }]), /shape/],
    [
      "object rows",
      JSON.stringify([{ success: true, results: { columns: ["a"], rows: [{ a: 1 }] } }]),
      /shape/,
    ],
  ])("%s fails", async (_, stdout, message) => {
    const run = vi.fn().mockResolvedValue(stdout);
    await expect(
      createRemoteD1({ databaseId: "u", run }).prepare("select 1").raw(),
    ).rejects.toThrow(message);
  });

  test("transport errors propagate", async () => {
    const run = vi.fn().mockRejectedValue(new Error("cf d1 raw timed out after 120 s"));
    await expect(
      createRemoteD1({ databaseId: "u", run }).prepare("select 1").run(),
    ).rejects.toThrow(/timed out/);
  });

  test.each([[1], [null], [true], [new Uint8Array([1])], [{ a: "1" }], [undefined]])(
    "parameter %o is rejected before run",
    async (value) => {
      const run = vi.fn();
      const db = createRemoteD1({ databaseId: "u", run });
      expect(() => db.prepare("select ?").bind(value)).toThrow(/string parameters only/);
      await expect(
        db.batch([{ sql: "select ?", params: [value as unknown as string] }]),
      ).rejects.toThrow(/string parameters only/);
      expect(run).not.toHaveBeenCalled();
    },
  );

  test("the batch cap fits one Linux argv string (MAX_ARG_STRLEN 131072)", () => {
    expect(MAX_BATCH_BYTES).toBeLessThan(131_072);
  });

  test("an over-large statement or batch fails closed without splitting", async () => {
    const run = vi.fn();
    const db = createRemoteD1({ databaseId: "u", run });
    await expect(db.prepare(`select '${"x".repeat(MAX_STATEMENT_BYTES)}'`).run()).rejects.toThrow(
      /exceeds/,
    );
    const chunk = db.prepare(`select '${"x".repeat(MAX_STATEMENT_BYTES - 100)}'`);
    const many = Array.from(
      { length: Math.ceil(MAX_BATCH_BYTES / MAX_STATEMENT_BYTES) + 1 },
      () => chunk,
    );
    await expect(db.batch(many)).rejects.toThrow(/refusing to split/);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("runCf", () => {
  const cwd = () => fixture();
  type Cb = (e: unknown, out: string, err: string) => void;
  const execWith = (error: unknown, stdout = "", stderr = "") =>
    vi.fn((_f: string, _a: string[], _o: unknown, cb: Cb) => cb(error, stdout, stderr));

  test("runs pnpm exec cf with an argument array, buffer and timeout", async () => {
    const exec = execWith(null, "[]");
    const dir = cwd();
    await expect(
      runCf(["d1", "raw", DATABASE], {
        cwd: dir,
        env: { CLOUDFLARE_ACCOUNT_ID: ACCOUNT },
        exec: exec as never,
      }),
    ).resolves.toBe("[]");
    const [file, args, options] = exec.mock.calls[0];
    expect(file).toBe("pnpm");
    expect(args).toEqual(["exec", "cf", "d1", "raw", DATABASE]);
    expect(options).toMatchObject({ cwd: dir, maxBuffer: 10 * 1024 * 1024, timeout: 120_000 });
    expect(options).not.toHaveProperty("shell");
  });

  test.each([
    ["truncation", { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" }, /truncated/],
    ["timeout", { killed: true, signal: "SIGTERM" }, /timed out/],
    ["nonzero exit", { code: 1 }, /exit 1\): boom/],
  ])("%s fails closed without echoing argv", async (_, error, message) => {
    const exec = execWith(
      Object.assign(new Error("Command failed: pnpm exec cf d1 raw secret-param"), error),
      "",
      "boom",
    );
    const failure = runCf(["d1", "raw", "secret-param"], {
      cwd: cwd(),
      env: {},
      exec: exec as never,
    });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(/secret-param/);
  });
});

/** A fake `cf d1 raw --batch` backed by libsql: one transaction per batch, rows as arrays. */
function libsqlRunner(client: Client, { failAt }: { failAt?: number } = {}) {
  const calls: { sql: string; params?: string[] }[][] = [];
  const run = async (args: string[]) => {
    expect(args.slice(0, 4)).toEqual(["d1", "raw", DATABASE, "--batch"]);
    const batch = JSON.parse(args[4]) as { sql: string; params?: string[] }[];
    calls.push(batch);
    const tx = await client.transaction("write");
    try {
      const out = [];
      for (const [i, s] of batch.entries()) {
        const sql = i === failAt ? "insert into no_such_table values (1)" : s.sql;
        const r = await tx.execute({ sql, args: (s.params ?? []) as InValue[] });
        out.push(
          ok(
            r.rows.map((row) => r.columns.map((_, c) => row[c])),
            r.columns,
          ),
        );
      }
      await tx.commit();
      return JSON.stringify(out);
    } catch (error) {
      await tx.rollback();
      throw error;
    } finally {
      tx.close();
    }
  };
  return { run, calls };
}

const probe = await probeMiniflare();
const TRACKING = "select hash, created_at from __drizzle_migrations order by created_at";
const SCHEMA = "select type, name, sql from sqlite_master order by name";

async function rows(client: Client, query: string) {
  return (await client.execute(query)).rows.map((r) => ({ ...r }));
}

async function tracking(db: Db) {
  const all = await db.all<{ hash: string; created_at: unknown }>(sql.raw(TRACKING));
  return all.map((r) => [r.hash, Number(r.created_at)]);
}

describe("parity through the real D1 migrator", () => {
  const clients: Client[] = [];
  afterEach(() => {
    for (const c of clients.splice(0)) c.close();
  });
  const env = { CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
  const fresh = () => {
    const c = createClient({ url: ":memory:" });
    clients.push(c);
    return c;
  };

  test("tracking matches libsql, applies in one batch and reruns as a no-op", async () => {
    const client = fresh();
    const cwd = fixture();
    const { run, calls } = libsqlRunner(client);
    await migrateRemote({ run, cwd, env });
    const pending = calls.filter((b) => b.length > 1);
    expect(pending).toHaveLength(1);

    const applied = await rows(client, TRACKING);
    const node = await createTestDb();
    expect(applied.map((r) => [r.hash, Number(r.created_at)])).toEqual(await tracking(node));
    expect(
      await rows(client, "select name from sqlite_master where name = 'd1_migrations'"),
    ).toEqual([]);

    const schemaBefore = await rows(client, SCHEMA);
    calls.length = 0;
    await migrateRemote({ run, cwd, env });
    expect(calls.filter((b) => b.length > 1)).toEqual([]);
    expect(await rows(client, TRACKING)).toEqual(applied);
    expect(await rows(client, SCHEMA)).toEqual(schemaBefore);
  });

  test("a failure mid-batch leaves no schema, data or tracking row", async () => {
    const client = fresh();
    const { run } = libsqlRunner(client, { failAt: 3 });
    await expect(migrateRemote({ run, cwd: fixture(), env })).rejects.toThrow();
    expect(
      await rows(
        client,
        "select name from sqlite_master where name not like 'sqlite_%' and name <> '__drizzle_migrations'",
      ),
    ).toEqual([]);
    expect(await rows(client, "select count(*) as n from __drizzle_migrations")).toEqual([
      { n: 0 },
    ]);
  });

  test("apostrophes and semicolons in bound strings survive, columns keep their order", async () => {
    const client = fresh();
    const { run } = libsqlRunner(client);
    const db = createRemoteD1({ databaseId: DATABASE, run });
    const value = "it's; drop table x; --";
    await db.batch([
      db.prepare("create table t (z text, a text)"),
      db.prepare("insert into t (z, a) values (?, ?)").bind(value, "a';"),
    ]);
    expect(await db.prepare("select z, a from t").raw()).toEqual([[value, "a';"]]);
    expect(await db.prepare("select a, z from t").raw()).toEqual([["a';", value]]);
  });

  test.skipIf(!probe.ok)("tracking matches local D1", async () => {
    const client = fresh();
    await migrateRemote({ run: libsqlRunner(client).run, cwd: fixture(), env });
    const { db, dispose } = await createD1Db();
    try {
      expect((await rows(client, TRACKING)).map((r) => [r.hash, Number(r.created_at)])).toEqual(
        await tracking(db),
      );
    } finally {
      await dispose();
    }
  });
});
