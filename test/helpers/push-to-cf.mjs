// Fakes for push-to-cf tests: a migrated libsql file standing in for D1 behind the exact `cf`
// argument shapes, and an in-memory bucket. They record events; the push algorithm is the real one.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach } from "vitest";
import { readDataset } from "../../scripts/push-to-cf-sql.mjs";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));
export const SENTINEL = "PRIVATE-SENTINEL";
export const CONFIG = {
  accountId: "0123456789abcdef0123456789abcdef",
  databaseId: "11111111-2222-4333-8444-555555555555",
  bucket: "portfolio-media",
};
/** What each named test file holds; any other name holds itself. */
const CONTENT = {
  a: "image-a",
  b: "image-b",
  c: "%PDF-c",
  e: "local-too",
  f: "remote-only",
  9: "remote",
};
/** The real key of a named test file: like the app, a prefix of its contents' SHA-256. */
export const keyOf = (char, ext = "png") =>
  `${createHash("sha256")
    .update(CONTENT[char] ?? char)
    .digest("hex")
    .slice(0, 32)}.${ext}`;

const cleanups = [];
afterEach(() => {
  for (const clean of cleanups.splice(0).reverse()) clean();
});

/** Rows in all 23 tables, with a deleted high id, Unicode, quotes, line breaks and SQL-like text. */
export const SEED = [
  `insert into admin_sessions values (1, 'token-${SENTINEL}', 1, 2, 3)`,
  "insert into admin_totp_state values (1, 58000000)",
  `insert into site_settings (id, opening_soon, public_locales, updated_at) values (1, 1, '["en","vi"]', 1)`,
  `insert into contact_messages (id, name, email, subject, body, locale, ip_hash, created_at) values (4, 'O''Brien', 'a@b.test', 'Việt 🇻🇳', '${SENTINEL}'||char(13)||char(10)||'''); DROP TABLE posts;--', 'vi', 'h', 5)`,
  "insert into experiences (id, organization, started_on, position) values (2, 'Acme', '2020-01', 0)",
  "insert into experience_translations (id, experience_id, locale, role, summary_md) values (3, 2, 'en', 'Dev', 'one'||char(10)||'two')",
  "insert into login_attempts values (1, 'a', 1), (900, 'high', 2)",
  "delete from login_attempts where id = 900",
  `insert into posts values (7, '${keyOf("a")}', 1, 2)`,
  "insert into tags values (5, 1)",
  "insert into tag_translations values (1, 5, 'en', 'Tag', 'tag')",
  "insert into post_tags values (7, 5)",
  "insert into post_translations (id, post_id, locale, title, slug, body_md, body_html, updated_at) values (1, 7, 'en', 'T', 't', '# T', '<h1>T</h1>', 1)",
  "insert into profile (id, email, updated_at) values (1, null, 1)",
  "insert into profile_translations (id, profile_id, locale, display_name, headline) values (1, 1, 'en', 'L', '')",
  "insert into projects (id, created_at, updated_at) values (1, 1, 1)",
  `insert into project_images values (1, 1, '${keyOf("b", "webp")}', '', 0)`,
  "insert into project_tags values (1, 5)",
  "insert into project_translations (id, project_id, locale, title, slug, updated_at) values (1, 1, 'en', 'P', 'p', 1)",
  "insert into resume values (1, 1)",
  `insert into resume_translations values (1, 1, 'en', 'CV', '', '${keyOf("c", "pdf")}')`,
  "insert into skill_groups values (1, 0)",
  "insert into skill_group_translations values (1, 1, 'en', 'G')",
  "insert into skills values (1, 1, 'TS', 0)",
];

export const REMOTE_SEED = [
  "insert into posts values (7, null, 9, 9), (70, null, 9, 9)",
  "insert into tags values (50, 9)",
  "insert into post_tags values (70, 50)",
  "insert into login_attempts values (5000, 'remote', 9)",
];

let template;
/** An empty migrated database file, built once. */
async function migrated(target) {
  if (!template) {
    template = join(mkdtempSync(join(tmpdir(), "push-template-")), "portfolio.db");
    const client = createClient({ url: `file:${template}` });
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
    client.close();
  }
  copyFileSync(template, target);
}

export async function execute(dbPath, statements) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    for (const sql of statements) await client.execute(sql);
  } finally {
    client.close();
  }
}

/**
 * Writes the manifest `backup.mjs` would write for the current contents, plus `extra`.
 * @param {string} dir
 * @param {Record<string, unknown>} [extra] e.g. a pull's `source` and `createdAt`
 */
export function writeManifest(dir, extra = {}) {
  const manifest = {
    dbBytes: statSync(join(dir, "portfolio.db")).size,
    uploads: readdirSync(join(dir, "uploads")).length,
    createdAt: "2026-12-17T00:00:00.000Z",
    ...extra,
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
}

/**
 * A snapshot: seeded database, the given media and a matching manifest.
 * @param {{ seed?: string[], sql?: string[], media?: Record<string, Uint8Array>, manifest?: Record<string, unknown> }} [options]
 */
export async function dataDirectory({ seed = SEED, sql = [], media = {}, manifest = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "push-source-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "uploads"));
  await migrated(join(dir, "portfolio.db"));
  await execute(join(dir, "portfolio.db"), [...seed, ...sql]);
  for (const [key, bytes] of Object.entries(media)) writeFileSync(join(dir, "uploads", key), bytes);
  writeManifest(dir, manifest);
  return dir;
}

export const DEFAULT_MEDIA = {
  [keyOf("a")]: Buffer.from("image-a"),
  [keyOf("b", "webp")]: Buffer.from("image-b"),
  [keyOf("c", "pdf")]: Buffer.from("%PDF-c"),
};

/** In-memory bucket with the client's three methods. `race` maps a key to bytes that win the race. */
export function fakeBucket({
  objects = {},
  race = {},
  fail = false,
  events = [],
  writes = [],
} = {}) {
  const state = new Map(Object.entries(objects).map(([k, body]) => [k, { body, type: "seed" }]));
  return {
    state,
    s3: {
      async list() {
        events.push("list");
        return [...state].map(([key, { body, etag }]) => ({
          key,
          etag: etag ?? createHash("md5").update(body).digest("hex"),
        }));
      },
      async get(key) {
        events.push("get");
        return new Uint8Array(state.get(key).body);
      },
      async putIfAbsent(key, body, contentType) {
        events.push("put");
        if (fail) throw new Error("r2 put: HTTP 500");
        if (race[key]) state.set(key, { body: race[key], type: "racer" });
        if (state.has(key)) return "exists";
        state.set(key, { body: Buffer.from(body), type: contentType });
        writes.push(`put ${key}`);
        return "created";
      },
    },
  };
}

/** Parses the only `cf` command shapes the push may use. */
export function parseCf(args) {
  const [a, b, c, d, e, ...rest] = args;
  if (a === "d1" && b === "time-travel" && c === "get-bookmark" && d === CONFIG.databaseId && !e)
    return { bookmark: true };
  if (a !== "d1" || b !== "raw" || c !== CONFIG.databaseId || d !== "--batch" || rest.length > 0)
    throw new Error("unexpected cf command");
  const statements = JSON.parse(e);
  for (const s of statements)
    if (Object.keys(s).join() !== "sql") throw new Error("unexpected statement shape");
  const write = statements.some(({ sql }) => !/^(select|pragma)\b/i.test(sql));
  return { statements: statements.map((s) => s.sql), write };
}

/**
 * @param {{
 *   migrationMismatch?: boolean, remoteSql?: string[], sourceSql?: string[],
 *   extraRemoteRows?: boolean, existingRemoteMedia?: boolean, localOnlyMedia?: number,
 *   remoteMedia?: Record<string, Buffer>, race?: Record<string, Buffer>, putFails?: boolean,
 *   bookmark?: string, bookmarkError?: string, failWrite?: number, driftAfterPut?: boolean, readError?: string,
 * }} [options]
 */
export async function pushFixture({
  migrationMismatch = false,
  remoteSql = [],
  sourceSql = [],
  extraRemoteRows = false,
  existingRemoteMedia = false,
  localOnlyMedia = 1,
  remoteMedia = {},
  race = {},
  putFails = false,
  bookmark = '{"bookmark":"bm-1"}',
  bookmarkError = "",
  failWrite = 0,
  driftAfterPut = false,
  readError = "",
} = {}) {
  const media = Object.fromEntries(Object.entries(DEFAULT_MEDIA).slice(0, localOnlyMedia));
  const existing = existingRemoteMedia
    ? { [keyOf("e")]: Buffer.from("local-too"), [keyOf("f")]: Buffer.from("remote-only") }
    : {};
  if (existingRemoteMedia) media[keyOf("e")] = existing[keyOf("e")];
  const dataDir = await dataDirectory({ sql: sourceSql, media });

  const remoteDir = await dataDirectory({
    seed: extraRemoteRows ? REMOTE_SEED : [],
    sql: remoteSql,
  });
  const remoteDb = join(remoteDir, "portfolio.db");
  if (migrationMismatch)
    await execute(remoteDb, [
      "delete from __drizzle_migrations where created_at = (select max(created_at) from __drizzle_migrations)",
    ]);
  const trackingBefore = (await readTracking(remoteDb).catch(() => [])).join();

  const events = [];
  const writes = [];
  const lines = [];
  const bucket = fakeBucket({
    objects: { ...existing, ...remoteMedia },
    race,
    fail: putFails,
    events,
    writes,
  });
  let writeCount = 0;
  const run = async (args) => {
    const command = parseCf(args);
    if (command.bookmark) {
      events.push("bookmark");
      if (bookmarkError) throw new Error(bookmarkError);
      return bookmark;
    }
    events.push(command.write ? "d1-write" : "d1-read");
    if (readError && !command.write) throw new Error(readError);
    if (driftAfterPut && !command.write && events.includes("put"))
      await execute(remoteDb, ["delete from __drizzle_migrations"]);
    if (command.write) {
      writeCount++;
      if (writeCount === failWrite)
        throw new Error(`cf d1 raw failed (exit 1): near "${SENTINEL}": syntax error`);
      writes.push("d1");
    }
    const client = createClient({ url: `file:${remoteDb}` });
    try {
      const results = await client.batch(command.statements, command.write ? "write" : "read");
      return JSON.stringify(
        results.map((r) => ({
          success: true,
          meta: {},
          results: {
            columns: r.columns,
            rows: r.rows.map((row) => r.columns.map((_, i) => row[i])),
          },
        })),
      );
    } finally {
      client.close();
    }
  };

  const sourceDb = join(dataDir, "portfolio.db");
  const fingerprint = () =>
    [dataDir, join(dataDir, "uploads")]
      .flatMap((dir) =>
        readdirSync(dir, { withFileTypes: true }).map((e) =>
          e.isFile()
            ? `${e.name} ${createHash("sha256")
                .update(readFileSync(join(dir, e.name)))
                .digest("hex")}`
            : e.name,
        ),
      )
      .join("\n");
  const before = fingerprint();
  return {
    dataDir,
    remoteDb,
    events,
    writes,
    lines,
    bucket: bucket.state,
    options: { dataDir, config: CONFIG, run, s3: bucket.s3, log: (line) => lines.push(line) },
    putCount: () => events.filter((e) => e === "put").length,
    localFilesUnchanged: async () => fingerprint() === before,
    trackingUnchanged: async () => (await readTracking(remoteDb)).join() === trackingBefore,
    async sameApplicationData() {
      const [a, b] = await Promise.all([readDataset(sourceDb), readDataset(remoteDb)]);
      const plain = (d) =>
        JSON.stringify([d.tables, d.sequence], (_, v) => (typeof v === "bigint" ? `${v}n` : v));
      return plain(a) === plain(b);
    },
    readRemote: () => readDataset(remoteDb),
  };
}

async function readTracking(dbPath) {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    const sql = "select id, hash, created_at from __drizzle_migrations order by id";
    return (await client.execute(sql)).rows.map((r) => `${r.id} ${r.hash} ${r.created_at}`);
  } finally {
    client.close();
  }
}
