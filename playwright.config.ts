import { defineConfig, devices } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "./e2e/fixtures";

const PORT = 4399;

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
  },
  webServer: {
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
