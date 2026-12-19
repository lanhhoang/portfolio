import type { BatchItem, BatchResponse } from "drizzle-orm/batch";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

/** Driver-neutral database: fits libsql (Node) and D1 (Workers). `run()` results are `unknown`. */
export type Db = BaseSQLiteDatabase<"async", unknown, typeof schema> & {
  /** Same signature on libsql and D1. */
  batch<U extends BatchItem<"sqlite">, T extends Readonly<[U, ...U[]]>>(
    batch: T,
  ): Promise<BatchResponse<T>>;
};

/** True when the database answers a query against the migrated schema. */
export async function databaseReady(db: Db): Promise<boolean> {
  try {
    await db.select({ id: schema.profile.id }).from(schema.profile).limit(1);
    return true;
  } catch {
    return false;
  }
}
