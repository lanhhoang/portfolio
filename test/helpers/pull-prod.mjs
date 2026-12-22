// Loopback Cloudflare API for pull-prod tests: it only supplies responses and records requests.
// The snapshot algorithm under test is the real `runPull` with the real `createPullApi`.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPullApi } from "../../scripts/pull-prod-api.mjs";
import { runPull } from "../../scripts/pull-prod.mjs";
import { exportD1, MEDIA_KEY_SEEDED } from "./d1-export.mjs";

export const ACCOUNT = "0123456789abcdef0123456789abcdef";
export const DATABASE = "11111111-2222-4333-8444-555555555555";
export const BUCKET = "portfolio-media";
export const TOKEN = "test-token-SECRET-0123";
export const SIGNED_SECRET = "signed-query-SECRET-9876";
export const BODY_SECRET = "response-body-SECRET-5555";

let dumpPromise;
/** The genuine Miniflare export, computed once per test file. */
export function genuineDump() {
  dumpPromise ??= exportD1();
  return dumpPromise;
}

const cleanups = [];
/** Runs and clears the registered cleanups; Vitest does it after each test, plain `node` callers call it. */
export async function runCleanups() {
  for (const c of cleanups.splice(0).reverse()) await c();
}
// Loaded only under Vitest so this file also runs directly with `node` (test/helpers/pulled-snapshot.mjs).
if (process.env.VITEST) (await import("vitest")).afterEach(runCleanups);

/** Deterministic bytes (a PNG-looking blob) so each key has distinct content. */
export function bytesFor(seed, length = 64) {
  return Uint8Array.from({ length }, (_, i) => (seed.charCodeAt(i % seed.length) + i) % 256);
}

/**
 * @param {{ sql?: string, media?: Record<string, { bytes?: Uint8Array, etag?: string }>, pageSize?: number, apiOptions?: object }} [options]
 */
export async function fixture({ sql, media, pageSize = 1000, apiOptions = {} } = {}) {
  const dump = await genuineDump();
  const root = mkdtempSync(join(tmpdir(), "pull-prod-"));
  const backupDir = join(root, "backups");
  /** @type {any} */
  const state = {
    sql: sql ?? dump.sql,
    objects: new Map(), // key -> { bytes, etag }
    listing: null, // raw list entries overriding `objects`
    pageSize,
    fixedCursor: null,
    omitResultInfo: false, // live Cloudflare omits result_info on an untruncated listing
    exportMode: "ok", // ok | fail | active
    exportPolls: 0,
    slowSql: null, // { chunks, delayMs }: stream the dump slowly instead of at once
    listFailPage: null,
    getOverrides: new Map(), // key -> { status?, header?, body?, interrupt? }
    holds: new Map(),
    log: [],
  };
  for (const [key, value] of Object.entries(
    media ?? { [MEDIA_KEY_SEEDED]: { etag: "0123456789abcdef0123456789abcdef" } },
  )) {
    state.objects.set(key, {
      bytes: value.bytes ?? bytesFor(key),
      etag: value.etag ?? "0123456789abcdef0123456789abcdef",
    });
  }

  const sockets = new Set();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://loopback");
    let body = "";
    for await (const chunk of req) body += chunk;
    const entry = {
      method: req.method,
      path: url.pathname.replace(/^\/client\/v4/, ""),
      query: url.search,
      auth: req.headers.authorization !== undefined,
      json: undefined,
    };
    if (body) {
      try {
        entry.json = JSON.parse(body);
      } catch {}
    }
    state.log.push(entry);
    const json = (status, value) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(value));
    };
    const base = `/accounts/${ACCOUNT}`;
    if (entry.path === `${base}/d1/database/${DATABASE}/export`) {
      if (state.exportMode === "fail")
        return json(400, {
          success: false,
          errors: [{ code: 7400, message: BODY_SECRET }],
          result: null,
        });
      state.exportPolls++;
      if (state.exportMode === "active" || state.exportPolls === 1)
        return json(202, {
          success: true,
          errors: [],
          result: { status: "active", at_bookmark: "bookmark-1", messages: [BODY_SECRET] },
        });
      return json(200, {
        success: true,
        errors: [],
        result: {
          status: "complete",
          at_bookmark: "bookmark-1",
          result: {
            filename: "export.sql",
            signed_url: `http://127.0.0.1:${server.address().port}/signed/dump.sql?sig=${SIGNED_SECRET}`,
          },
        },
      });
    }
    if (entry.path === "/signed/dump.sql") {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      if (state.slowSql) {
        const { chunks, delayMs } = state.slowSql;
        for (let i = 0; i < chunks; i++) {
          res.write(" ");
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
      return res.end(state.sql);
    }
    const objects = `${base}/r2/buckets/${BUCKET}/objects`;
    if (entry.path === objects) {
      const listing =
        state.listing ??
        [...state.objects].map(([key, o]) => ({
          key,
          etag: o.etag,
          size: o.bytes.length,
          last_modified: "2026-12-01T00:00:00.000Z",
        }));
      const cursorParam = url.searchParams.get("cursor");
      const offset =
        cursorParam === null
          ? 0
          : cursorParam === state.fixedCursor
            ? state.pageSize
            : Number(cursorParam);
      if (state.listFailPage !== null && offset >= state.listFailPage * state.pageSize)
        return json(500, { success: false, errors: [{ message: BODY_SECRET }] });
      const page = listing.slice(offset, offset + state.pageSize);
      const more = offset + state.pageSize < listing.length;
      return json(200, {
        success: true,
        errors: [],
        result: page,
        ...(state.omitResultInfo
          ? {}
          : {
              result_info: {
                per_page: state.pageSize,
                is_truncated: more,
                ...(more ? { cursor: state.fixedCursor ?? String(offset + state.pageSize) } : {}),
              },
            }),
      });
    }
    if (entry.path.startsWith(`${objects}/`)) {
      const key = decodeURIComponent(entry.path.slice(objects.length + 1));
      const hold = state.holds.get(key);
      if (hold) await hold;
      const override = state.getOverrides.get(key);
      const object = state.objects.get(key);
      if (override?.status && override.status !== 200)
        return json(override.status, { success: false, errors: [{ message: BODY_SECRET }] });
      if (!object) return json(404, { success: false, errors: [{ message: BODY_SECRET }] });
      const bytes = override?.body ?? object.bytes;
      const header = override && "header" in override ? override.header : `"${object.etag}"`;
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": bytes.length,
        ...(header === null ? {} : { etag: header }),
      });
      if (override?.interrupt) {
        res.write(bytes.subarray(0, Math.floor(bytes.length / 2)));
        return setTimeout(() => req.socket.destroy(), 10);
      }
      return res.end(bytes);
    }
    json(404, { success: false, errors: [] });
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const apiBase = `http://127.0.0.1:${server.address().port}/client/v4`;
  cleanups.push(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });

  const source = { accountId: ACCOUNT, databaseId: DATABASE, bucket: BUCKET };
  const config = { ...source, token: TOKEN };
  const api = createPullApi({
    config,
    fetch: (...args) => fetch(...args),
    apiBase,
    pollMs: 5,
    ...apiOptions,
  });

  const f = {
    root,
    backupDir,
    source,
    config,
    api,
    apiBase,
    dump,
    log: state.log,
    state,
    /** Runs the real pull at 03:15:<second> UTC on the given December 2026 day. */
    pull(day, keep = 7, extra = {}) {
      const { second = 0, ...rest } = extra;
      return runPull({
        backupDir,
        keep,
        now: new Date(Date.UTC(2026, 11, day, 3, 15, second)),
        source,
        api,
        ...rest,
      });
    },
    names() {
      try {
        return readdirSyncSorted(backupDir);
      } catch {
        return [];
      }
    },
    mkdir(...parts) {
      mkdirSync(join(backupDir, ...parts), { recursive: true });
    },
    failExport() {
      state.exportMode = "fail";
    },
    setSql(value) {
      state.sql = value;
    },
    setMedia(key, { bytes, etag } = {}) {
      state.objects.set(key, {
        bytes: bytes ?? bytesFor(key),
        etag: etag ?? "0123456789abcdef0123456789abcdef",
      });
    },
    removeMedia(key) {
      state.objects.delete(key);
    },
    /** Hold the object response for `key` until the returned release() is called. */
    hold(key) {
      let release;
      state.holds.set(key, new Promise((resolve) => (release = resolve)));
      return () => {
        state.holds.delete(key);
        release();
      };
    },
    gets() {
      return state.log
        .filter((e) => e.path.includes("/objects/"))
        .map((e) => e.path.split("/").pop());
    },
    async waitFor(predicate, ms = 5000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (state.log.some(predicate)) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error("timed out waiting for a request");
    },
  };
  return f;
}

import { readdirSync } from "node:fs";
function readdirSyncSorted(dir) {
  return readdirSync(dir).sort();
}
