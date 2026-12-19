import { createClient } from "@libsql/client";
import type { Page } from "@playwright/test";
import { parseTotpSecret, totpCode, totpStep } from "../src/lib/server/auth/totp";

export const ADMIN_EMAIL = "owner@example.test";
export const ADMIN_PASSWORD = "e2e-test-password";
/** `hashPassword("e2e-test-password")`, generated once with `pnpm admin:hash`. Committed on purpose: test-only. */
export const ADMIN_PASSWORD_HASH =
  "pbkdf2_sha256:100000:gQbjn1jgsdR7IqokVbYSvQ:JLMxzCTOoMT3OF4e4eRx_vLoZl9dvHrQihdLNrUVQIg";
/** 20 random bytes in Base32, generated once with `pnpm admin:totp`. Committed on purpose: test-only. */
export const ADMIN_TOTP_SECRET = "QQ5ODHW6HQAPX74LSPWT3JIXJZ4C637A";

/** The code the owner's authenticator app shows right now. */
export async function currentCode(): Promise<string> {
  return totpCode(parseTotpSecret(ADMIN_TOTP_SECRET) as Uint8Array, totpStep(new Date()));
}

/** The database the e2e server uses (playwright.config.ts sets DATA_DIR=tmp/e2e-data). */
export async function sql(statement: string, args: (string | number)[] = []) {
  const client = createClient({ url: "file:tmp/e2e-data/portfolio.db" });
  try {
    return (await client.execute({ sql: statement, args })).rows;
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
