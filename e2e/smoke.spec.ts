import { expect, test } from "@playwright/test";

test("root redirects by the locale cookie, the country, then Accept-Language", async ({
  request,
}) => {
  const french = await request.get("/", {
    headers: { "accept-language": "fr-CA,fr;q=0.9,en;q=0.8" },
    maxRedirects: 0,
  });
  expect(french.status()).toBe(302);
  expect(french.headers().location).toBe("/fr");

  const unknown = await request.get("/", {
    headers: { "accept-language": "de-DE" },
    maxRedirects: 0,
  });
  expect(unknown.headers().location).toBe("/en");

  const saved = await request.get("/", {
    headers: { "accept-language": "fr", cookie: "locale=vi" },
    maxRedirects: 0,
  });
  expect(saved.headers().location).toBe("/vi");

  const vietnam = await request.get("/", {
    headers: { "accept-language": "fr", "cf-ipcountry": "VN" },
    maxRedirects: 0,
  });
  expect(vietnam.headers().location).toBe("/vi");
});

test("a dead link keeps the language of its address", async ({ request }) => {
  for (const [path, lang] of [
    ["/en/nope", "en"],
    ["/en/blog/nope", "en"],
    ["/nope", "vi"],
  ]) {
    const response = await request.get(path, { headers: { "cf-ipcountry": "VN" } });
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).toContain(`<html lang="${lang}"`);
  }
});

test("visiting a locale saves it and the root then follows it", async ({ page, context }) => {
  await page.goto("/vi");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  const languages = page.getByRole("navigation", { name: "Ngôn ngữ" });
  await expect(languages.getByRole("link")).toContainText("VI");
  const cookie = (await context.cookies()).find((c) => c.name === "locale");
  expect(cookie?.value).toBe("vi");
  expect(cookie?.sameSite).toBe("Lax");

  await page.goto("/");
  await expect(page).toHaveURL(/\/vi$/);
});

test("an unknown locale is a 404 page", async ({ page }) => {
  const response = await page.goto("/zz");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  for (const path of ["/zz/anything", "/de/anything", "/EN"]) {
    const other = await page.request.get(path);
    expect(other.status(), path).toBe(404);
  }
});

test("healthz answers ok", async ({ request }) => {
  const response = await request.get("/healthz");
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("ok");
});

test("pages send a content security policy", async ({ request }) => {
  const response = await request.get("/en");
  expect(response.headers()["content-security-policy"]).toContain("script-src 'self'");
});

test("a cross-origin form post is rejected", async ({ request }) => {
  const response = await request.post("/en", {
    headers: { origin: "http://evil.example" },
    form: { x: "1" },
  });
  expect(response.status()).toBe(403);
});

test("a same-origin form post from the page is accepted", async ({ page }) => {
  await page.goto("/en");
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.evaluate(() => {
      const form = document.createElement("form");
      form.method = "post";
      form.action = "/en";
      document.body.append(form);
      form.submit();
    }),
  ]);
  expect(response.status()).toBe(200);
});

test("each page has one URL: a trailing slash redirects to the bare path", async ({ request }) => {
  for (const path of ["/en/", "/healthz/"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe(path.slice(0, -1));
  }
});
