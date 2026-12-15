import { DATA_DIR, SITE_URL } from "astro:env/server";
import { createDb, type Db } from "./db/client";

// Composition root: the only module that reads astro:env and picks adapter implementations.
// The Workers phase swaps these bodies for D1/R2 bindings; callers do not change.

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(`file:${DATA_DIR}/portfolio.db`);
  return db;
}

export function siteUrl(): URL {
  return new URL(SITE_URL);
}
