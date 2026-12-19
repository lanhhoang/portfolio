import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../db/schema";

/** Busy timeout: wait for a lock another process holds (a backup's VACUUM INTO) instead of failing. */
const LOCK_WAIT_MS = 5_000;

export function createDb(url: string): LibSQLDatabase<typeof schema> {
  return drizzle(createClient({ url, timeout: LOCK_WAIT_MS }), {
    casing: "snake_case",
    schema,
  });
}
