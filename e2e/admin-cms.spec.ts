import { expect, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

test.beforeEach(async () => {
  await resetAuthState();
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(56),
]);

test("owner creates an English post, adds French, publishes both and previews them", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Shipping v5");
  await page.getByRole("button", { name: "Create post" }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/\d+$/);
  const postUrl = new URL(page.url()).pathname;

  // English: body, then publish.
  await page.getByLabel("Excerpt").fill("How v5 shipped");
  await page.getByLabel("Body (Markdown)").fill("Hello **world** <script>alert(1)</script>");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="en"]')).toContainText(
    "Published",
  );
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Missing",
  );

  // A published translation offers Save changes and Unpublish, never Save as draft.
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unpublish" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as draft" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Schedule" })).toHaveCount(0);

  // French: a different slug, published.
  await page.locator('nav[aria-label="Language"] a[data-locale="fr"]').click();
  await expect(page).toHaveURL(/locale=fr/);
  await page.getByLabel("Title (Français)").fill("Livrer la v5");
  await page.getByLabel("Body (Markdown)").fill("Bonjour **le monde**");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Published",
  );

  // English can no longer be unpublished.
  await page.locator('nav[aria-label="Language"] a[data-locale="en"]').click();
  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Unpublish or reschedule these translations first: fr",
  );

  // The list shows both states.
  await page.goto("/admin/posts");
  const row = page.getByRole("listitem").filter({ hasText: "Shipping v5" }).first();
  await expect(row.locator('[data-locale="en"]')).toContainText("Published");
  await expect(row.locator('[data-locale="fr"]')).toContainText("Published");
  await expect(row.locator('[data-locale="vi"]')).toContainText("Missing");

  // Previews render the public article components over stored, sanitized HTML.
  const id = postUrl.split("/").pop();
  await page.goto(`/admin/preview/post/${id}/en`);
  await expect(page.getByTestId("article-title")).toHaveText("Shipping v5");
  await expect(page.getByTestId("article-body").locator("strong")).toHaveText("world");
  expect(await page.getByTestId("article-body").innerHTML()).not.toContain("script");
  await page.goto(`/admin/preview/post/${id}/fr`);
  await expect(page.getByTestId("article-title")).toHaveText("Livrer la v5");
  expect((await page.request.get(`/admin/preview/post/${id}/vi`)).status()).toBe(404);
  await test.step("the French post is visible under /fr/blog and absent under /vi/blog", async () => {
    await page.goto("/fr/blog");
    await expect(page.getByRole("link", { name: "Livrer la v5" })).toBeVisible();
    await expect(page.getByText("Shipping v5")).toHaveCount(0);
    await page.getByRole("link", { name: "Livrer la v5" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Livrer la v5");
    await expect(page.getByTestId("article-body").locator("strong")).toHaveText("le monde");
    await page.goto("/vi/blog");
    await expect(page.getByText("Chưa có bài viết nào bằng tiếng Việt.")).toBeVisible();
    await expect(page.getByText("Livrer la v5")).toHaveCount(0);
    await expect(page.getByText("Shipping v5")).toHaveCount(0);
    // The English post is public too, and its switcher offers French but not Vietnamese.
    await page.goto("/en/blog/shipping-v5");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shipping v5");
    const switcher = page.getByRole("navigation", { name: "Language" });
    await expect(switcher.getByRole("link", { name: "Français" })).toHaveAttribute(
      "href",
      "/fr/blog/livrer-la-v5",
    );
    await expect(switcher.getByRole("link", { name: "Tiếng Việt" })).toHaveCount(0);
  });
});

test("a post can be scheduled from the local-time input", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Coming later");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Publish at (your local time)").fill("2099-01-02T10:30");
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="en"]')).toContainText(
    "Scheduled",
  );
  await expect(page.getByRole("button", { name: "Publish now" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as draft" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Scheduled" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Coming later" })).toBeVisible();
  await page.goto("/admin/posts");
});

test("a 3 MB portrait is accepted (the action body limit covers the 5 MB image cap)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/profile");
  await page.locator('input[name="portrait"]').setInputFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024, 7)]),
  });
  await page.getByRole("button", { name: "Save email, links and portrait" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});

test("the markdown editor previews through the action", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Preview me");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Body (Markdown)").fill("# Title\n\n[x](javascript:alert(1))");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("md-preview").locator("h1")).toHaveText("Title");
  expect(await page.getByTestId("md-preview").innerHTML()).not.toContain("javascript:");
});

test("a profile portrait uploads through a multipart form and is served from /media", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/profile");
  await page.getByLabel("Public email").fill("me@example.test");
  await page
    .locator('input[name="portrait"]')
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Save email, links and portrait" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const src = await page.locator("img").first().getAttribute("src");
  expect(src).toMatch(/^\/media\/[a-f0-9]{32}\.png$/);
  const response = await page.request.get(src as string);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  // page.request carries the signed-in cookie: /media must still be cacheable (middleware skips the session).
  expect(response.headers()["cache-control"]).toContain("immutable");
  expect((await page.request.get("/media/not-a-key.png")).status()).toBe(404);
});
