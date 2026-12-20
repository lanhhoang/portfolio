// A narrow stand-in for a D1 binding over `cf d1 raw --batch`, holding exactly what Drizzle's D1
// migrator calls: prepare, bind, run, raw and batch. String parameters only; one batch is one
// `cf` call, so the batch stays atomic. It is not a general D1 binding.
import { execFile } from "node:child_process";
import { assertAccount } from "./remote-config.mjs";

/** D1's maximum SQL statement length, in bytes. */
export const MAX_STATEMENT_BYTES = 100_000;
/**
 * Largest `--batch` argument sent; above this the command fails rather than being split. Linux caps
 * one argv string at 131,072 bytes (MAX_ARG_STRLEN), so CI and laptops fail the same way.
 */
export const MAX_BATCH_BYTES = 120_000;

/** @typedef {(args: string[]) => Promise<string>} Run */
/** @typedef {{ sql: string, params: string[] }} Statement */

/**
 * @param {unknown[]} params
 * @returns {string[]}
 */
function stringParams(params) {
  for (const p of params)
    if (typeof p !== "string")
      throw new TypeError(
        `remote D1 accepts string parameters only, got ${p === null ? "null" : typeof p}`,
      );
  return /** @type {string[]} */ (params);
}

/**
 * Validates the statements again, encodes them and enforces the size limits before any command.
 * @param {Statement[]} statements
 * @returns {string}
 */
export function encodeBatch(statements) {
  const body = statements.map(({ sql, params }) => {
    if (typeof sql !== "string" || sql.trim() === "") throw new TypeError("empty SQL statement");
    if (Buffer.byteLength(sql) > MAX_STATEMENT_BYTES)
      throw new Error(`SQL statement exceeds ${MAX_STATEMENT_BYTES} bytes`);
    stringParams(params);
    return params.length > 0 ? { sql, params } : { sql };
  });
  const json = JSON.stringify(body);
  if (Buffer.byteLength(json) > MAX_BATCH_BYTES)
    throw new Error(`remote D1 batch exceeds ${MAX_BATCH_BYTES} bytes; refusing to split it`);
  return json;
}

/**
 * @param {string} stdout
 * @param {number} count
 * @returns {{ columns: string[], rows: unknown[][], meta: unknown }[]}
 */
export function decodeBatch(stdout, count) {
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("cf d1 raw returned malformed JSON");
  }
  if (!Array.isArray(parsed) || parsed.length !== count)
    throw new Error(`cf d1 raw returned ${Array.isArray(parsed) ? parsed.length : "no"} results`);
  return parsed.map((item, i) => {
    const r = item?.results;
    if (item?.success !== true) throw new Error(`cf d1 raw statement ${i + 1} did not succeed`);
    if (
      !Array.isArray(r?.columns) ||
      !Array.isArray(r?.rows) ||
      !r.rows.every((/** @type {unknown} */ row) => Array.isArray(row))
    )
      throw new Error(`cf d1 raw statement ${i + 1} returned an unexpected result shape`);
    return { columns: r.columns, rows: r.rows, meta: item.meta ?? {} };
  });
}

/**
 * @param {{ databaseId: string, run: Run }} options
 */
export function createRemoteD1({ databaseId, run }) {
  /**
   * @param {Statement[]} statements
   */
  async function send(statements) {
    const batch = encodeBatch(statements);
    return decodeBatch(await run(["d1", "raw", databaseId, "--batch", batch]), statements.length);
  }

  /**
   * @param {string} sql
   * @param {string[]} params
   */
  function statement(sql, params) {
    return {
      sql,
      params,
      /** @param {unknown[]} values */
      bind: (...values) => statement(sql, [...stringParams(values)]),
      run: async () => {
        const [r] = await send([{ sql, params }]);
        return { success: true, meta: r.meta, results: [] };
      },
      raw: async () => (await send([{ sql, params }]))[0].rows,
    };
  }

  return {
    /** @param {string} sql */
    prepare: (sql) => statement(sql, []),
    /** @param {{ sql: string, params: string[] }[]} statements */
    batch: async (statements) =>
      (await send(statements.map(({ sql, params }) => ({ sql, params })))).map((r) => ({
        success: true,
        meta: r.meta,
        results: r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]]))),
      })),
  };
}

/**
 * Runs the installed `cf` with an argument array (never a shell) after the account check.
 * @param {string[]} args
 * @param {{ cwd?: string, env?: Record<string, string | undefined>, exec?: typeof execFile }} [options]
 * @returns {Promise<string>}
 */
export function runCf(args, { cwd = process.cwd(), env = process.env, exec = execFile } = {}) {
  assertAccount({ cwd, env });
  return new Promise((resolve, reject) => {
    exec(
      "pnpm",
      ["exec", "cf", ...args],
      { cwd, env, maxBuffer: 10 * 1024 * 1024, timeout: 120_000, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (!error) return resolve(String(stdout));
        const name = `cf ${args.slice(0, 2).join(" ")}`;
        const err = /** @type {NodeJS.ErrnoException & { killed?: boolean }} */ (error);
        if (err.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
          return reject(new Error(`${name}: output exceeded the buffer and was truncated`));
        if (err.killed) return reject(new Error(`${name}: timed out after 120 s`));
        // Never echo `error.message`: it carries the full argv, including SQL parameters.
        const detail = String(stderr ?? "")
          .trim()
          .slice(-2000);
        reject(
          new Error(`${name} failed (exit ${err.code ?? "unknown"})${detail ? `: ${detail}` : ""}`),
        );
      },
    );
  });
}
