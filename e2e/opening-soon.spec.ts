import { type Browser, expect, type Page, test } from "@playwright/test";
import { login, resetAuthState, sql } from "./fixtures";

const HEADLINES = {
  en: "Full-stack engineer building AI-powered products",
  fr: "Ingénieur full-stack, créateur de produits propulsés par l’IA",
  vi: "Kỹ sư full-stack xây dựng các sản phẩm ứng dụng AI",
};

// The switch and the profile are global: a failed test must not leave them behind for other specs.
async function clean() {
  await sql("delete from site_settings");
  await sql("delete from contact_messages");
  await sql("delete from profile_translations");
  await sql("delete from profile");
}

async function seedProfile(name: string) {
  await sql("delete from profile_translations");
  await sql("insert or ignore into profile (id, updated_at) values (1, 1)");
  for (const [locale, headline] of Object.entries(HEADLINES)) {
    await sql(
      "insert into profile_translations (profile_id, locale, display_name, headline) values (1, ?, ?, ?)",
      [locale, name, headline],
    );
  }
}

const switchOn = () =>
  sql("insert or replace into site_settings (id, opening_soon, updated_at) values (1, 1, 1)");

/** Someone else's browser: no session, no saved language. */
async function visitorPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

test.beforeEach(async () => {
  await resetAuthState();
  await clean();
  await seedProfile("Anthony Hoang");
});
test.afterEach(clean);

test("the owner closes the site to visitors, still sees it, gets their message and reopens it", async ({
  page,
  browser,
}) => {
  await login(page);
  await page.goto("/admin/site");
  const box = page.getByLabel("Opening soon page", { exact: true });
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(box).toBeChecked();
  await expect(page.getByRole("link", { name: "Opening soon page is on" })).toBeVisible();
  await page.goto("/en/projects");
  await expect(page).toHaveURL(/\/en\/projects$/);

  const visitor = await visitorPage(browser);
  await visitor.goto("/en/projects");
  await expect(visitor).toHaveURL(/\/en$/);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Anthony Hoang");
  await expect(visitor.getByText("This site opens soon.")).toBeVisible();
  await visitor.locator("a[data-language]").click();
  await expect(visitor).toHaveURL(/\/fr$/);
  await visitor.getByRole("link", { name: "Me contacter" }).click();
  await expect(visitor).toHaveURL(/\/fr\/contact$/);
  await expect(visitor.locator('header a[href="/fr/projects"]')).toHaveCount(0);
  await visitor.getByLabel("Nom", { exact: true }).fill("Ada Lovelace");
  await visitor.getByLabel("E-mail", { exact: true }).fill("ada@example.com");
  await visitor.getByLabel("Objet", { exact: true }).fill("Avant l’ouverture");
  await visitor.getByLabel("Message", { exact: true }).fill("Bonjour !");
  await visitor.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(visitor.getByTestId("contact-sent")).toBeVisible();
  const missing = await visitor.goto("/nope");
  expect(missing?.status()).toBe(404);
  // The language clicked on the opening page was remembered.
  await expect(visitor.locator("html")).toHaveAttribute("lang", "fr");
  await expect(visitor.locator('header a[href="/fr/projects"]')).toHaveCount(0);

  await page.goto("/admin/messages");
  await expect(page.getByTestId("message-row")).toContainText("Avant l’ouverture");
  await page.goto("/admin/site");
  await box.uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Opening soon page is on" })).toHaveCount(0);

  await visitor.goto("/en/projects");
  await expect(visitor).toHaveURL(/\/en\/projects$/);
  await visitor.context().close();
});

/** How far the worst text line is inside the open light (negative: outside), in pixels. */
function lightMargin(page: Page): Promise<number> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const find = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`${selector} is missing`);
      return element;
    };
    const lamp = find(".lamp").getBoundingClientRect();
    const slope = Number(getComputedStyle(find(".scene")).getPropertyValue("--slope"));
    if (!(slope > 0)) throw new Error("--slope is missing");
    const texts = document.createTreeWalker(find(".copy"), NodeFilter.SHOW_TEXT);
    let worst = Number.POSITIVE_INFINITY;
    while (texts.nextNode()) {
      if (!texts.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const line of range.getClientRects()) {
        // The light widens by `slope` on each side for every pixel below the lamp.
        const spread = slope * (line.top - lamp.bottom);
        worst = Math.min(worst, line.left - (lamp.left - spread), lamp.right + spread - line.right);
      }
    }
    return worst;
  });
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("all text sits inside the light, without sideways scroll, at every width and language", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await switchOn();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const { name, widths } of [
    { name: "Anthony Hoang", widths: [320, 390, 768, 1024, 1280, 1440, 1920] },
    { name: "Maximiliano Wolfeschlegelstein", widths: [320, 1440] },
  ]) {
    await seedProfile(name);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      for (const locale of ["en", "fr", "vi"]) {
        await page.goto(`/${locale}`);
        const label = `${name}, ${locale}, ${width} px`;
        expect(await lightMargin(page), label).toBeGreaterThanOrEqual(0);
        expect(await overflowX(page), label).toBeLessThanOrEqual(0);
      }
    }
  }
});

test("the scene fills the window from its top left corner", async ({ page }) => {
  await switchOn();
  for (const width of [320, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/en");
    const box = await page.locator(".scene").boundingBox();
    expect(box, `${width} px`).toMatchObject({ x: 0, y: 0, width });
    expect(box?.height, `${width} px`).toBeGreaterThanOrEqual(800);
  }
});

// The build's minifier can drop the animation, so only a built page proves that it runs.
test("the lamp, the door and the floor light share one moment, and reduced motion skips it", async ({
  page,
}) => {
  await switchOn();
  await page.goto("/en");
  const timing = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const style = getComputedStyle(element);
      return [
        style.animationDelay,
        style.animationDuration,
        style.animationTimingFunction,
        style.animationIterationCount,
      ];
    });
  for (const selector of [".beam", ".leaf", ".spill"]) {
    expect(await timing(selector), selector).toEqual([
      "0.5s",
      "2.6s",
      "cubic-bezier(0.16, 1, 0.3, 1)",
      "1",
    ]);
  }
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(3);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("the theme button changes the scene, is remembered and stays clear of the rest", async ({
  page,
}) => {
  await switchOn();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/en");
  const wall = () => page.locator(".scene").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await wall()).toBe("rgb(220, 220, 216)");
  const button = page.getByRole("button", { name: "Theme: system" });
  const [theme, language, lamp] = await Promise.all(
    [button, page.locator("a[data-language]"), page.locator(".lamp")].map((l) => l.boundingBox()),
  );
  if (!theme || !language || !lamp)
    throw new Error("the theme button, language or lamp is missing");
  expect(theme.width).toBeGreaterThanOrEqual(44);
  expect(theme.height).toBeGreaterThanOrEqual(44);
  expect(language.x).toBeGreaterThanOrEqual(lamp.x + lamp.width);
  expect(language.x + language.width).toBeLessThanOrEqual(theme.x);
  const icon = await button.locator("svg:visible").boundingBox();
  expect(icon && icon.x + icon.width, "the icon ends at the 20px margin").toBeCloseTo(300, 0);
  await button.click();
  await expect(page.getByRole("button", { name: "Theme: dark" })).toBeVisible();
  expect(await wall()).toBe("rgb(18, 20, 19)");
  await page.locator("a[data-language]").click();
  await expect(page).toHaveURL(/\/fr$/);
  expect(await wall()).toBe("rgb(18, 20, 19)");
});

test("the reduced header fits the name, language and theme on a phone", async ({ page }) => {
  await switchOn();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/en/contact");
  await page.evaluate(() => document.fonts.ready);
  const [name, language, theme] = await Promise.all(
    ['a[href="/en"]', "a[data-language]", "[data-theme-toggle]"].map((s) =>
      page.locator(`header ${s}`).boundingBox(),
    ),
  );
  if (!name || !language || !theme) throw new Error("the name or a button is missing");
  expect(name.x + name.width).toBeLessThanOrEqual(language.x);
  expect(language.x + language.width).toBeLessThanOrEqual(theme.x);
  expect(Math.abs(theme.y - language.y)).toBeLessThanOrEqual(1);
  const icon = await page.locator("header [data-theme-toggle] svg:visible").boundingBox();
  expect(icon && icon.x + icon.width, "the icon ends at the 20px margin").toBeCloseTo(300, 0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
