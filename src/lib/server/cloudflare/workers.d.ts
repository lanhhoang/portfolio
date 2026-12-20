declare module "cloudflare:workers" {
  import type { AnyD1Database } from "drizzle-orm/d1";
  import type { MediaBucket } from "./r2-storage";
  export const env: { DB: AnyD1Database; MEDIA: MediaBucket };
}
