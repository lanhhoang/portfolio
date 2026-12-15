// Applies drizzle/ migrations to `${DATA_DIR}/portfolio.db` before the server
// starts (`pnpm start`). Creates DATA_DIR and DATA_DIR/uploads when missing.
// Plain ESM JavaScript so the runtime image needs no TypeScript tooling.
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

const dataDir = resolve(process.env.DATA_DIR || "./data");
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

await mkdir(resolve(dataDir, "uploads"), { recursive: true });
const client = createClient({
  url: `file:${resolve(dataDir, "portfolio.db")}`,
});
try {
  await migrate(drizzle(client), { migrationsFolder });
  console.log(`migrate: ${dataDir}/portfolio.db is up to date`);
} finally {
  client.close();
}
