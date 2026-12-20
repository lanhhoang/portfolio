import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import type { Db } from "../db/client";
import type { Platform, PlatformConfig } from "../platform";
import type { Storage } from "../storage";
import { r2Storage } from "./r2-storage";

export function openDb(_config: PlatformConfig): Db {
  return drizzle(env.DB, { casing: "snake_case", schema });
}
export function openStorage(_config: PlatformConfig): Storage {
  return r2Storage(env.MEDIA);
}
({ openDb, openStorage }) satisfies Platform;
