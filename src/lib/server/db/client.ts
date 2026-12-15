import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

export function createDb(url: string): Db {
  return drizzle(createClient({ url }), { casing: "snake_case", schema });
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
