import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/d1";
import { migrate } from "drizzle-orm/d1/migrator";
import { Miniflare } from "miniflare";
import type { Db } from "../../src/lib/server/db/client";
import * as schema from "../../src/lib/server/db/schema";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

function open(): Miniflare {
  return new Miniflare({
    resourcePersistencePath: undefined,
    enableDevRegistry: false,
    telemetry: { enabled: false },
    workers: [
      {
        config: {
          name: "portfolio",
          compatibilityDate: "2026-12-01",
          env: { DB: { type: "d1" } },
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
}

/** Whether Miniflare can start here; `reason` says why not. */
export async function probeMiniflare(): Promise<{ ok: true } | { ok: false; reason: string }> {
  const mf = open();
  try {
    await mf.ready;
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  } finally {
    await mf.dispose().catch(() => {});
  }
}

/** Fresh in-memory Miniflare D1 with every migration applied. */
export async function createD1Db(): Promise<{ db: Db; dispose(): Promise<void> }> {
  const mf = open();
  try {
    await mf.ready;
    const d1 = drizzle(await mf.getD1Database("DB"), { casing: "snake_case", schema });
    await migrate(d1, { migrationsFolder: MIGRATIONS });
    return { db: d1, dispose: () => mf.dispose() };
  } catch (error) {
    await mf.dispose().catch(() => {});
    throw error;
  }
}
