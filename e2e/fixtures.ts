import { createClient } from "@libsql/client";
import type { Page } from "@playwright/test";

export const ADMIN_EMAIL = "owner@example.test";
export const ADMIN_PASSWORD = "e2e-test-password";
/** `hashPassword("e2e-test-password")`, generated once with `pnpm admin:hash`. Committed on purpose: test-only. */
export const ADMIN_PASSWORD_HASH =
  "pbkdf2_sha256:100000:gQbjn1jgsdR7IqokVbYSvQ:JLMxzCTOoMT3OF4e4eRx_vLoZl9dvHrQihdLNrUVQIg";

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
}

export async function login(page: Page, next?: string): Promise<void> {
  await page.goto(next ? `/admin/login?next=${encodeURIComponent(next)}` : "/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/admin/login"));
}
