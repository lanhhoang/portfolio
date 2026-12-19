import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

/** Busy timeout: wait for a lock another process holds (a backup's VACUUM INTO) instead of failing. */
const LOCK_WAIT_MS = 5_000;

export function createDb(url: string): Db {
  return drizzle(createClient({ url, timeout: LOCK_WAIT_MS }), {
    casing: "snake_case",
    schema,
  });
}

/** True when the database answers a query against the migrated schema. */
export async function databaseReady(db: Db): Promise<boolean> {
  try {
    await db.select({ id: schema.profile.id }).from(schema.profile).limit(1);
    return true;
  } catch {
    return false;
  }
}
