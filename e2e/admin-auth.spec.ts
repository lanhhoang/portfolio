import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, currentCode, login, resetAuthState, sql } from "./fixtures";

const FAILED = "Email, password or code is incorrect.";

test.beforeEach(async () => {
  await resetAuthState();
});

test("anonymous admin action is rejected on a public path", async ({ request }) => {
  // Form post to a public page: Astro runs the named action there, so middleware must stop it.
  const form = await request.post("/en?_action=admin.ping", {
    form: { x: "1" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(form.status()).toBe(401);
  expect(await form.text()).not.toContain('"ok"');

  // The RPC endpoint.
  const rpc = await request.post("/_actions/admin.ping", {
    data: {},
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(rpc.status()).toBe(401);
  expect(await rpc.json()).toMatchObject({ code: "UNAUTHORIZED" });

  // A path that matches no route never runs the action at all (404, no action result).
  const stray = await request.post("/nope?_action=admin.ping", {
    form: { x: "1" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(stray.status()).toBe(404);

  // A public action is not blocked by the guard.
  const open = await request.post("/_actions/auth.login", {
    form: { email: "", password: "" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(open.status()).not.toBe(401);
});

test("anonymous admin pages redirect to login and remember where you were going", async ({
  request,
}) => {
  const response = await request.get("/admin/posts?locale=fr", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe("/admin/login?next=%2Fadmin%2Fposts%3Flocale%3Dfr");
  expect(response.headers()["cache-control"]).toBe("no-store");
});

test("signing in with the right password opens the dashboard and next is honoured", async ({
  page,
}) => {
  await login(page, "/admin/tags");
  await expect(page).toHaveURL(/\/admin\/tags$/);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  for (const name of [
    "Projects",
    "Posts",
    "Tags",
    "Profile",
    "Experience",
    "Skills",
    "Résumé",
    "Messages",
  ]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  const response = await page.request.get("/admin");
  const headers = response.headers();
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
});

test("login ignores a next that leaves the admin area", async ({ page }) => {
  for (const next of ["https://evil.test/admin", "//evil.test/admin", "/en", "/admin/login"]) {
    await login(page, next);
    await expect(page).toHaveURL(/\/admin$/);
    await page.request.post("/admin/logout", { headers: { "sec-fetch-site": "same-origin" } });
    await page.context().clearCookies();
  }
});

test("wrong credentials show one generic error and keep the email", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("someone@example.test");
  await page.getByLabel("Password").fill("not the password");
  await page.getByLabel("Authentication code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(FAILED);
  await expect(page.getByLabel("Email")).toHaveValue("someone@example.test");
  // The code is never echoed back.
  await expect(page.getByLabel("Authentication code")).toHaveValue("");

  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("not the password");
  await page.getByLabel("Authentication code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(FAILED);
});

test("the right password with a wrong code is refused", async ({ page }) => {
  const right = await currentCode();
  const wrong = right.slice(0, 5) + String((Number(right.at(-1)) + 5) % 10);
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByLabel("Authentication code").fill(wrong);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(FAILED);
  await expect(page).toHaveURL(/\/admin\/login/);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 0 }]);
});

test("five failures block even the right password", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password").fill(`wrong ${i}`);
    await page.getByLabel("Authentication code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText(FAILED);
  }
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByLabel("Authentication code").fill(await currentCode());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Too many attempts. Try again in 15 minutes.");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("an expired session sends you back to login", async ({ page }) => {
  await login(page);
  await sql("update admin_sessions set expires_at = ?", [Date.now() - 1000]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin$/);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 0 }]);
  // The stale cookie is deleted, not sent on every later request.
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "portfolio_session")).toBeUndefined();
});

test("a session last seen over an hour ago slides its expiry", async ({ page }) => {
  await login(page);
  const hourAgo = Date.now() - 61 * 60 * 1000;
  const soon = Date.now() + 60 * 60 * 1000;
  await sql("update admin_sessions set last_seen_at = ?, expires_at = ?", [hourAgo, soon]);
  // Shorten the browser cookie too, so only a renewed Set-Cookie can push it back to 14 days.
  const [session] = (await page.context().cookies()).filter((c) => c.name === "portfolio_session");
  await page.context().addCookies([{ ...session, expires: Math.floor(soon / 1000) }]);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const [row] = await sql("select expires_at as e from admin_sessions");
  expect(Number(row.e)).toBeGreaterThan(Date.now() + 13 * 24 * 60 * 60 * 1000);
  const renewed = (await page.context().cookies()).find((c) => c.name === "portfolio_session");
  expect(renewed?.expires).toBeGreaterThan(Date.now() / 1000 + 13 * 24 * 60 * 60);
  expect(renewed).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
});

test("signing out deletes the session and logout by GET is refused", async ({ page }) => {
  await login(page);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 1 }]);
  const get = await page.request.get("/admin/logout", { maxRedirects: 0 });
  expect(get.status()).toBe(405);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 1 }]);

  await page.goto("/admin");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 0 }]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("logout without a session still reaches the endpoint", async ({ request }) => {
  const get = await request.get("/admin/logout", { maxRedirects: 0 });
  expect(get.status()).toBe(405);
  const post = await request.post("/admin/logout", {
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(post.status()).toBe(303);
  expect(post.headers().location).toBe("/admin/login");
});

test("signing in again while signed in replaces the old session", async ({ page }) => {
  await login(page);
  const [before] = await sql("select id from admin_sessions");
  // The code from login() is spent; clear the replay state so the same window's code works again.
  await sql("delete from admin_totp_state");
  const again = await page.request.post("/admin/login?_action=auth.login", {
    form: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, code: await currentCode(), next: "" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(again.status()).toBeLessThan(400);
  const rows = await sql("select id from admin_sessions");
  expect(rows).toHaveLength(1);
  expect(rows[0].id).not.toBe(before.id);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin$/);
});

test("a cross-site admin action is rejected before it reaches the guard", async ({ request }) => {
  const response = await request.post("/en?_action=admin.ping", {
    form: { x: "1" },
    headers: { origin: "http://evil.example" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
});
