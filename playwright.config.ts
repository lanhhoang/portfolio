import { defineConfig, devices } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "./e2e/fixtures";

const PORT = 4399;
const target = process.env.E2E_TARGET ?? "node";
if (target !== "node" && target !== "cloudflare")
  throw new Error("E2E_TARGET must be node or cloudflare");
const cloudflare = target === "cloudflare";
// The runner's `sql()` reads the same state the preview writes.
process.env.CF_STATE_DIR ??= "tmp/e2e-cf-state";
const CF_STATE_DIR = process.env.CF_STATE_DIR;
const CF_ENV_DIR = process.env.CF_ENV_DIR ?? "tmp/e2e-cf-env";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // One worker: the auth specs share one database and one client address (throttling is per address).
  workers: 1,
  // Phone viewport and touch on Chromium: Playwright has no WebKit build for every host OS.
  use: {
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    baseURL: `http://127.0.0.1:${PORT}`,
    // An unknown country: the local Worker would otherwise see the developer's real one.
    extraHTTPHeaders: { "cf-ipcountry": "XX" },
  },
  webServer: cloudflare
    ? {
        command: "node scripts/e2e-cloudflare.mjs",
        url: `http://127.0.0.1:${PORT}/healthz`,
        timeout: 120_000,
        reuseExistingServer: false,
        gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
        env: {
          CF_STATE_DIR,
          CF_ENV_DIR,
          SITE_URL: `http://127.0.0.1:${PORT}`,
        },
      }
    : {
        command: "rm -rf tmp/e2e-data && node scripts/migrate.mjs && node dist/server/entry.mjs",
        url: `http://127.0.0.1:${PORT}/healthz`,
        timeout: 120_000,
        reuseExistingServer: false,
        env: {
          PORT: String(PORT),
          HOST: "127.0.0.1",
          DATA_DIR: "tmp/e2e-data",
          SITE_URL: `http://127.0.0.1:${PORT}`,
          ADMIN_EMAIL,
          CONTACT_TO: "owner@example.test",
          ADMIN_PASSWORD_HASH,
          ADMIN_TOTP_SECRET,
        },
      },
});
