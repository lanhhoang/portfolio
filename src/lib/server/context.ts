import { DATA_DIR, SITE_URL } from "astro:env/server";
import { createDb, type Db } from "./db/client";
import { fsStorage } from "./node/fs-storage";
import type { Storage } from "./storage";

// Composition root: the only module that reads astro:env and picks adapter implementations.
// The Workers phase swaps these bodies for D1/R2 bindings; callers do not change.

let db: Db | undefined;
let storage: Storage | undefined;

export function getDb(): Db {
  db ??= createDb(`file:${DATA_DIR}/portfolio.db`);
  return db;
}

export function getStorage(): Storage {
  storage ??= fsStorage(`${DATA_DIR}/uploads`);
  return storage;
}

export function siteUrl(): URL {
  return new URL(SITE_URL);
}
