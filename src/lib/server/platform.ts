import type { Db } from "./db/client";
import type { Storage } from "./storage";

export interface PlatformConfig {
  /** From DATA_DIR; ignored on Cloudflare. */
  dataDir: string;
}

/** What each build target's `#platform` module provides (`package.json` `imports`). */
export interface Platform {
  openDb(config: PlatformConfig): Db;
  openStorage(config: PlatformConfig): Storage;
}
