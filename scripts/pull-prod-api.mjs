// Cloudflare transport for `pull:prod`: the D1 export REST API and the R2 REST object API, both
// through plain `fetch` with one bearer token. This module never writes to Cloudflare; the token
// itself can (D1 Edit).
// Errors carry a stage and a status, never a token, signed URL, SQL or response body.
import { assertAccount, readMediaBucket } from "./remote-config.mjs";

export const API_BASE = "https://api.cloudflare.com/client/v4";
const REQUEST_TIMEOUT_MS = 30_000;
/** The SQL download streams the whole dump; bounded under the 45-minute pull deadline. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const POLL_MS = 1_000;
const DEADLINE_MS = 30 * 60 * 1000;
/** Largest SQL dump held in memory. */
export const MAX_SQL_BYTES = 256 * 1024 * 1024;
const PER_PAGE = 1000;

/**
 * Validated pull settings. Never log or serialize the result: it holds the token.
 * @param {{ env: Record<string, string | undefined>, cwd: string }} options
 * @returns {{ accountId: string, databaseId: string, bucket: string, token: string }}
 */
export function readPullConfig({ env, cwd }) {
  const config = assertAccount({ cwd, env });
  const bucket = readMediaBucket({ cwd });
  if (env.CF_ACCOUNT_ID !== config.accountId)
    throw new Error("CF_ACCOUNT_ID does not match accountId in cloudflare.config.ts");
  if (env.CF_D1_DATABASE_ID !== config.databaseId)
    throw new Error("CF_D1_DATABASE_ID does not match the DB id in cloudflare.config.ts");
  if (env.CF_R2_BUCKET !== bucket)
    throw new Error("CF_R2_BUCKET does not match the MEDIA bucket name in cloudflare.config.ts");
  if (!env.CF_PULL_TOKEN) throw new Error("CF_PULL_TOKEN is not set");
  return {
    accountId: config.accountId,
    databaseId: config.databaseId,
    bucket,
    token: env.CF_PULL_TOKEN,
  };
}

/** @param {unknown} value */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {{
 *   config: { accountId: string, databaseId: string, bucket: string, token: string },
 *   fetch: typeof fetch,
 *   apiBase?: string,
 *   pollMs?: number,
 *   deadlineMs?: number,
 *   timeoutMs?: number,
 *   downloadTimeoutMs?: number,
 * }} options
 */
export function createPullApi({
  config,
  fetch: doFetch,
  apiBase = API_BASE,
  pollMs = POLL_MS,
  deadlineMs = DEADLINE_MS,
  timeoutMs = REQUEST_TIMEOUT_MS,
  downloadTimeoutMs = DOWNLOAD_TIMEOUT_MS,
}) {
  const account = `${apiBase}/accounts/${config.accountId}`;
  const auth = { authorization: `Bearer ${config.token}` };

  /**
   * @param {string} stage
   * @param {string} url
   * @param {RequestInit} init
   * @param {number} [limitMs] covers the headers and, for a streamed body, the body too
   */
  async function request(stage, url, init, limitMs = timeoutMs) {
    try {
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(limitMs) });
    } catch {
      throw new Error(`${stage}: request failed or timed out`);
    }
  }

  /**
   * @param {string} stage
   * @param {Response} response
   * @param {number[]} statuses
   */
  async function envelope(stage, response, statuses) {
    if (!statuses.includes(response.status)) throw new Error(`${stage}: HTTP ${response.status}`);
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error(`${stage}: response is not JSON`);
    }
    if (
      !isObject(body) ||
      body.success !== true ||
      typeof body.result !== "object" ||
      body.result === null
    )
      throw new Error(`${stage}: unexpected response shape`);
    return body;
  }

  /** @returns {Promise<string>} */
  async function exportSql() {
    const url = `${account}/d1/database/${config.databaseId}/export`;
    const started = Date.now();
    let bookmark;
    for (;;) {
      if (Date.now() - started > deadlineMs) throw new Error("d1 export: deadline exceeded");
      const response = await request("d1 export", url, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({
          output_format: "polling",
          ...(bookmark === undefined ? {} : { current_bookmark: bookmark }),
          dump_options: { tables: [], no_schema: false, no_data: false },
        }),
      });
      const { result } = await envelope("d1 export", response, [200, 202]);
      if (!isObject(result)) throw new Error("d1 export: unexpected response shape");
      if (result.status === "complete") {
        const signed = isObject(result.result) ? result.result.signed_url : undefined;
        if (typeof signed !== "string" || signed === "")
          throw new Error("d1 export: completed without a download URL");
        return download(signed);
      }
      if (result.status !== "active") throw new Error("d1 export: unexpected export status");
      if (typeof result.at_bookmark !== "string" || result.at_bookmark === "")
        throw new Error("d1 export: missing bookmark");
      bookmark = result.at_bookmark;
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  /** @param {string} signed */
  async function download(signed) {
    let parsed;
    try {
      parsed = new URL(signed);
    } catch {
      throw new Error("d1 export: invalid download URL");
    }
    // Only an injected test base may use plain HTTP; production downloads are HTTPS.
    if (parsed.protocol !== "https:" && apiBase === API_BASE)
      throw new Error("d1 export: download URL is not HTTPS");
    // No bearer header: the signed URL is its own credential and goes to another host.
    const response = await request("d1 download", signed, { redirect: "error" }, downloadTimeoutMs);
    if (response.status !== 200 || !response.body)
      throw new Error(`d1 download: HTTP ${response.status}`);
    const chunks = [];
    let total = 0;
    try {
      for await (const chunk of response.body) {
        total += chunk.byteLength;
        if (total > MAX_SQL_BYTES) {
          throw new Error("d1 download: dump exceeds the in-memory limit");
        }
        chunks.push(chunk);
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("in-memory limit")) throw error;
      throw new Error("d1 download: interrupted");
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  /** @param {string | undefined} [cursor] */
  async function listObjects(cursor) {
    const query = new URLSearchParams({ per_page: String(PER_PAGE) });
    if (cursor) query.set("cursor", cursor);
    const response = await request(
      "r2 list",
      `${account}/r2/buckets/${config.bucket}/objects?${query}`,
      { headers: auth },
    );
    const body = await envelope("r2 list", response, [200]);
    // Live Cloudflare omits result_info when the listing is not truncated (seen on an empty bucket).
    if (!Array.isArray(body.result) || ("result_info" in body && !isObject(body.result_info)))
      throw new Error("r2 list: unexpected response shape");
    const objects = body.result.map((entry) => {
      if (
        !isObject(entry) ||
        typeof entry.key !== "string" ||
        typeof entry.etag !== "string" ||
        entry.etag === "" ||
        !Number.isSafeInteger(entry.size) ||
        entry.size < 0
      )
        throw new Error("r2 list: malformed object entry");
      return { key: entry.key, etag: entry.etag, size: entry.size };
    });
    if (!("result_info" in body)) {
      // Without pagination info, only a short page can safely be the last one.
      if (objects.length >= PER_PAGE) throw new Error("r2 list: full page without pagination info");
      return { objects };
    }
    if (typeof body.result_info.is_truncated !== "boolean")
      throw new Error("r2 list: malformed result_info");
    if (!body.result_info.is_truncated) return { objects };
    const next = body.result_info.cursor;
    if (typeof next !== "string" || next === "") throw new Error("r2 list: missing next cursor");
    return { objects, cursor: next };
  }

  /** @param {{ key: string, etag: string, size: number }} object */
  async function getObject({ key, etag, size }) {
    const response = await request(
      "r2 get",
      `${account}/r2/buckets/${config.bucket}/objects/${encodeURIComponent(key)}`,
      { headers: auth },
    );
    if (response.status !== 200) throw new Error(`r2 get: HTTP ${response.status}`);
    const header = response.headers.get("etag");
    const quoted = header === null ? null : /^"([^"]*)"$/.exec(header);
    if (!quoted) throw new Error("r2 get: ETag header is missing, weak or unquoted");
    if (quoted[1] !== etag) throw new Error("r2 get: ETag differs from the listed ETag");
    let bytes;
    try {
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      throw new Error("r2 get: download interrupted");
    }
    if (bytes.byteLength !== size) throw new Error("r2 get: size differs from the listed size");
    return bytes;
  }

  return { exportSql, listObjects, getObject };
}
