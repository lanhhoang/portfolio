import { expect, test } from "@playwright/test";
import { sql } from "./fixtures";

// Rows use explicit ids from 9001 up so they cannot collide with rows other specs create.
// Explicit ids raise SQLite's AUTOINCREMENT sequence, so a post another spec creates later gets
// id 9003 or more: never assert on post ids.
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

test.beforeAll(async () => {
  await cleanup();
  // /en/resume.pdf must be 404 whatever other specs stored (admin-records uploads an FR PDF only).
  await sql("update resume_translations set pdf_key = null where locale = 'en'");
  await sql("insert into posts (id, created_at, updated_at) values (9001, ?, ?), (9002, ?, ?)", [
    NOW,
    NOW,
    NOW,
    NOW,
  ]);
  await sql(
    `insert into post_translations
       (post_id, locale, title, slug, excerpt, body_md, body_html, state, published_at, scheduled_at, updated_at)
     values
       (9001, 'en', 'Hello e2e', 'e2e-hello', 'English excerpt', '', '<p>English body</p>', 'published', ?, null, ?),
       (9001, 'fr', 'Bonjour e2e', 'e2e-bonjour', 'Extrait français', '', '<p>Corps français</p>', 'published', ?, null, ?),
       (9001, 'vi', 'Xin chào e2e', 'e2e-xin-chao', '', '', '<p>nháp</p>', 'draft', null, null, ?),
       (9002, 'en', 'Not yet e2e', 'e2e-not-yet', '', '', '<p>later</p>', 'scheduled', null, ?, ?)`,
    [NOW - 2 * DAY, NOW, NOW - DAY, NOW, NOW, NOW + 30 * DAY, NOW],
  );
});

test.afterAll(cleanup);

async function cleanup() {
  await sql("delete from posts where id in (9001, 9002)");
}

test("visitor switches language on a detail page", async ({ page, baseURL }) => {
  await page.goto("/en/blog/e2e-hello");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello e2e");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  const switcher = page.getByRole("navigation", { name: "Language" });
  await switcher.getByRole("link", { name: "Français" }).click();
  await expect(page).toHaveURL(/\/fr\/blog\/e2e-bonjour$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bonjour e2e");
  await expect(page.getByTestId("article-body")).toContainText("Corps français");
  // The head says so too: canonical and alternates are absolute and list only public translations.
  const head = await page.locator("head").innerHTML();
  expect(head).toContain(`rel="canonical" href="${baseURL}/fr/blog/e2e-bonjour"`);
  expect(head).toContain('hreflang="en"');
  expect(head).not.toContain('hreflang="vi"');

  // Vietnamese comes next in the order but is a draft, so the button goes back to English.
  await page.getByRole("navigation", { name: "Langue" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/en\/blog\/e2e-hello$/);
});

test("a French list never shows English or hidden posts, and search stays in the language", async ({
  page,
}) => {
  await page.goto("/fr/blog");
  await expect(page.getByRole("link", { name: "Bonjour e2e" })).toBeVisible();
  await expect(page.getByText("Hello e2e")).toHaveCount(0);
  await page.goto("/vi/blog");
  await expect(page.getByText("Chưa có bài viết nào bằng tiếng Việt.")).toBeVisible();
  await expect(page.getByText("Xin chào e2e")).toHaveCount(0);
  await page.goto("/en/blog");
  await page.getByRole("searchbox", { name: "Search" }).fill("excerpt");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/en\/blog\?q=excerpt/);
  await expect(page.getByRole("link", { name: "Hello e2e" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Not yet e2e" })).toHaveCount(0);
});

test("scheduled and draft translations are not reachable", async ({ page }) => {
  expect((await page.request.get("/en/blog/e2e-not-yet")).status()).toBe(404);
  expect((await page.request.get("/vi/blog/e2e-xin-chao")).status()).toBe(404);
});

test("sitemap and robots describe only the public site", async ({ page }) => {
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toContain("application/xml");
  const xml = await sitemap.text();
  expect(xml).toContain("/en/blog/e2e-hello</loc>");
  expect(xml).toContain("/fr/blog/e2e-bonjour</loc>");
  expect(xml).not.toContain("e2e-xin-chao");
  expect(xml).not.toContain("e2e-not-yet");
  const robots = await (await page.request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("/sitemap.xml");
});

test("the résumé PDF is 404 without a stored file and an untranslated About is noindex", async ({
  page,
}) => {
  expect((await page.request.get("/en/resume.pdf")).status()).toBe(404);
  await page.goto("/vi/about");
  await expect(page.locator("[data-missing-translation]")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});

test.describe("with a profile", () => {
  const clean = async () => {
    await sql("delete from profile_translations");
    await sql("delete from profile");
  };
  test.beforeEach(async () => {
    await clean();
    await sql("insert into profile (id, updated_at) values (1, 1)");
    for (const locale of ["fr", "vi"]) {
      await sql(
        "insert into profile_translations (profile_id, locale, display_name, headline) values (1, ?, 'Ada', 'Dev')",
        [locale],
      );
    }
  });
  test.afterEach(clean);

  test("on a phone, the home headings share a line with their links", async ({ page }) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const locale of ["fr", "vi"]) {
        await page.goto(`/${locale}`);
        await page.evaluate(() => document.fonts.ready);
        for (const id of ["work", "journal"]) {
          const at = `${locale} #${id} at ${width}px`;
          const heading = await page.locator(`h2#${id}`).boundingBox();
          const link = await page.locator(`h2#${id} + a`).boundingBox();
          if (!heading || !link) throw new Error(`${at}: the heading or its link is missing`);
          expect(link.y, at).toBeLessThan(heading.y + heading.height);
        }
      }
    }
  });
});
