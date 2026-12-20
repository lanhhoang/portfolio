// Applies drizzle/ migrations with Drizzle's D1 migrator: `--local` to the local D1 that
// `astro preview` uses, `--remote` to the configured remote D1 through `cf d1 raw --batch`.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/d1";
import { migrate } from "drizzle-orm/d1/migrator";
import * as schema from "../src/lib/server/db/schema.ts";
import { openLocalD1 } from "./local-d1.mjs";
import { assertAccount } from "./remote-config.mjs";
import { createRemoteD1, runCf } from "./remote-d1.mjs";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * @param {string[]} argv
 * @returns {"local" | "remote"}
 */
export function parseMode(argv) {
  if (argv.length === 1 && argv[0] === "--local") return "local";
  if (argv.length === 1 && argv[0] === "--remote") return "remote";
  throw new Error("usage: migrate-d1.mjs --local | --remote");
}

/** @param {{ open?: typeof openLocalD1 }} [options] */
export async function migrateLocal({ open = openLocalD1 } = {}) {
  const { binding, dispose } = await open();
  try {
    await migrate(drizzle(binding, { casing: "snake_case", schema }), { migrationsFolder });
  } finally {
    await dispose();
  }
}

/**
 * @param {{ run?: import("./remote-d1.mjs").Run, cwd?: string, env?: Record<string, string | undefined> }} [options]
 */
export async function migrateRemote({ run = runCf, cwd = process.cwd(), env = process.env } = {}) {
  const { databaseId } = assertAccount({ cwd, env });
  const binding = createRemoteD1({ databaseId, run });
  // @ts-expect-error the narrow adapter holds only what the D1 migrator calls.
  await migrate(drizzle(binding, { casing: "snake_case", schema }), { migrationsFolder });
}

if (import.meta.main) {
  try {
    if (parseMode(process.argv.slice(2)) === "remote") {
      await migrateRemote();
      console.log("migrate-d1: remote D1 is up to date");
    } else {
      await migrateLocal();
      console.log(
        `migrate-d1: local D1 in ${process.env.CF_STATE_DIR ?? ".cloudflare/state"} is up to date`,
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
