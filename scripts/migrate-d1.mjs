// Applies drizzle/ migrations to the local D1 (the one `astro preview` uses). Phase 3 adds `--remote`.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/d1";
import { migrate } from "drizzle-orm/d1/migrator";
import * as schema from "../src/lib/server/db/schema.ts";
import { openLocalD1 } from "./local-d1.mjs";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * @param {string[]} argv
 * @returns {"local"}
 */
export function parseMode(argv) {
  if (argv.length === 1 && argv[0] === "--local") return "local";
  throw new Error("usage: migrate-d1.mjs --local");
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

if (import.meta.main) {
  try {
    parseMode(process.argv.slice(2));
    await migrateLocal();
    console.log(
      `migrate-d1: local D1 in ${process.env.CF_STATE_DIR ?? ".cloudflare/state"} is up to date`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
