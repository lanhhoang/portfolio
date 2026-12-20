import { createClient } from "@libsql/client";
import type { Page } from "@playwright/test";
import { localD1Sql, openLocalD1 } from "../scripts/local-d1.mjs";
import { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "./constants";
import { parseTotpSecret, totpCode, totpStep } from "../src/lib/server/auth/totp";

export { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET };

/** The code the owner's authenticator app shows right now. */
export async function currentCode(): Promise<string> {
  return totpCode(parseTotpSecret(ADMIN_TOTP_SECRET) as Uint8Array, totpStep(new Date()));
}

let shared: Promise<{ binding: unknown; dispose: () => Promise<void> }> | undefined;

/** One Miniflare for the whole runner process: `login()` calls `sql()` on every test. */
function sharedD1() {
  if (!shared) {
    shared = openLocalD1();
  }
  return shared;
}

/** Closes the shared local D1 (Playwright `globalTeardown`). */
export async function closeSharedD1(): Promise<void> {
  const open = shared;
  shared = undefined;
  if (open) await (await open).dispose();
}

/** The database the e2e server uses: D1 on the Cloudflare target, else tmp/e2e-data (playwright.config.ts). */
export async function sql(
  statement: string,
  args: (string | number)[] = [],
): Promise<Record<string, unknown>[]> {
  if (process.env.E2E_TARGET === "cloudflare") {
    const open = await sharedD1();
    return localD1Sql(statement, args, {
      open: async () => ({ ...open, dispose: async () => {} }),
    });
  }
  const client = createClient({ url: "file:tmp/e2e-data/portfolio.db" });
  try {
    return (await client.execute({ sql: statement, args })).rows as unknown as Record<
      string,
      unknown
    >[];
  } finally {
    client.close();
  }
}

/** Every test shares one database and one client address, so auth tests start from a clean slate. */
export async function resetAuthState(): Promise<void> {
  await sql("delete from login_attempts");
  await sql("delete from admin_sessions");
  await sql("delete from admin_totp_state");
}

export async function login(page: Page, next?: string): Promise<void> {
  // A code works once; clearing the replay state lets tests sign in twice within one 30 s window.
  await sql("delete from admin_totp_state");
  await page.goto(next ? `/admin/login?next=${encodeURIComponent(next)}` : "/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByLabel("Authentication code").fill(await currentCode());
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/admin/login"));
}
