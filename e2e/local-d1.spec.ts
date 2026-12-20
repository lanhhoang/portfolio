import { expect, test } from "@playwright/test";
import { hashIp } from "../src/lib/server/crypto";
import { ADMIN_EMAIL, resetAuthState, sql } from "./fixtures";

test.skip(process.env.E2E_TARGET !== "cloudflare", "Local D1 sharing applies only to Cloudflare");

test.beforeEach(async () => {
  await resetAuthState();
});

async function failLogin(page: import("@playwright/test").Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByLabel("Authentication code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("preview and the runner share one local D1", async ({ page }) => {
  try {
    await failLogin(page);
    await expect(page.getByRole("alert")).toBeVisible();
    const rows = await sql("select ip_hash from login_attempts");
    expect(rows).toHaveLength(1);
    const ipHash = String(rows[0].ip_hash);
    for (let i = 0; i < 4; i++)
      await sql("insert into login_attempts (ip_hash, created_at) values (?, ?)", [
        ipHash,
        Date.now(),
      ]);
    await failLogin(page);
    await expect(page.getByRole("alert")).toHaveText("Too many attempts. Try again in 15 minutes.");
  } finally {
    await resetAuthState();
  }
});

test("two browser contexts share the hashed loopback address", async ({ browser }) => {
  const contexts = [await browser.newContext(), await browser.newContext()];
  try {
    const hashes: string[] = [];
    for (const context of contexts) {
      const page = await context.newPage();
      await failLogin(page);
      await expect(page.getByRole("alert")).toBeVisible();
      const rows = await sql("select ip_hash from login_attempts order by id");
      hashes.push(String(rows[rows.length - 1].ip_hash));
      expect(rows.length).toBe(hashes.length);
    }
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[0]).toBe(await hashIp("127.0.0.1"));
  } finally {
    for (const context of contexts) await context.close();
    await resetAuthState();
  }
});
