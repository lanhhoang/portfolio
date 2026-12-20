// Opens the local D1 that `astro preview` uses (`<state>/v3`, worker "portfolio", binding DB)
// through a separate Miniflare, so scripts and e2e can read and write the same database.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";

const WORKER_CONFIG = fileURLToPath(
  new URL("../.cloudflare/output/v1/workers/default/worker.config.json", import.meta.url),
);

/**
 * The D1 binding options preview uses: `env.DB` from the built worker config, else `{ type: "d1" }`.
 * @param {string} configPath
 * @returns {Record<string, unknown>}
 */
export function readDbBinding(configPath) {
  try {
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    return config?.env?.DB ?? { type: "d1" };
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") return { type: "d1" };
    throw error;
  }
}

/**
 * @param {{ stateDir?: string }} [options]
 * @returns {Promise<{ binding: any, dispose: () => Promise<void> }>}
 */
export async function openLocalD1({ stateDir } = {}) {
  const root = resolve(stateDir ?? process.env.CF_STATE_DIR ?? ".cloudflare/state", "v3");
  const mf = new Miniflare({
    resourcePersistencePath: root,
    enableDevRegistry: false,
    telemetry: { enabled: false },
    workers: [
      {
        config: {
          name: "portfolio",
          compatibilityDate: "2026-12-01",
          env: { DB: /** @type {any} */ (readDbBinding(WORKER_CONFIG)) },
          manifest: {
            mainModule: "m.mjs",
            modules: {
              "m.mjs": {
                type: "esm",
                contents: "export default { fetch() { return new Response('ok') } }",
              },
            },
          },
        },
      },
    ],
  });
  try {
    await mf.ready;
    return { binding: await mf.getD1Database("DB"), dispose: () => mf.dispose() };
  } catch (error) {
    await mf.dispose().catch(() => {});
    throw error;
  }
}

/**
 * Runs one parameter-bound statement against the local D1.
 * @param {string} statement
 * @param {(string | number)[]} [args]
 * @param {{ open?: typeof openLocalD1 }} [options]
 * @returns {Promise<Record<string, unknown>[]>}
 */
export async function localD1Sql(statement, args = [], { open = openLocalD1 } = {}) {
  const { binding, dispose } = await open();
  try {
    const result = await binding
      .prepare(statement)
      .bind(...args)
      .all();
    return result.results;
  } finally {
    await dispose();
  }
}
