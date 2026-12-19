import type { LibSQLDatabase } from "drizzle-orm/libsql";
import type * as schema from "../db/schema";
import type { Platform, PlatformConfig } from "../platform";
import type { Storage } from "../storage";
import { createDb } from "./db";
import { fsStorage } from "./fs-storage";

/** libsql database file under dataDir. */
export function openDb({ dataDir }: PlatformConfig): LibSQLDatabase<typeof schema> {
  return createDb(`file:${dataDir}/portfolio.db`);
}

/** Uploads folder under dataDir. */
export function openStorage({ dataDir }: PlatformConfig): Storage {
  return fsStorage(`${dataDir}/uploads`);
}

({ openDb, openStorage }) satisfies Platform;
