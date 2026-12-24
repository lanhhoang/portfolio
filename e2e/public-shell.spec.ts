import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";

interface FirstPaint {
  theme: string | undefined;
  scheme: string;
  background: string;
}
type Probed = Window & { __firstPaint?: FirstPaint };

test("the theme button cycles, persists and does not flash", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en");

  await page.getByRole("button", { name: "Theme: system" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const dark = page.getByRole("button", { name: "Theme: dark" });
  await expect(dark).toHaveAttribute("title", "Theme: dark");
  await expect(dark.locator("svg:visible")).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");

  // On the next navigation, record how the very first rendered <body> looks.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const w = window as Probed;
      if (document.body && !w.__firstPaint) {
        w.__firstPaint = {
          theme: document.documentElement.dataset.theme,
          scheme: getComputedStyle(document.documentElement).colorScheme,
          background: getComputedStyle(document.body).backgroundColor,
        };
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto("/fr");
  const first = await page.evaluate(() => (window as Probed).__firstPaint);
  const settled = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(first?.theme).toBe("dark");
  expect(first?.scheme).toBe("dark");
  expect(first?.background).toBe(settled);
  expect(first?.background).not.toBe("rgba(0, 0, 0, 0)");

  // The saved theme continues in the same order: dark, light, then back to the device's.
  await page.getByRole("button", { name: "Thème : sombre" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("light");
  await page.getByRole("button", { name: "Thème : clair" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect(page.getByRole("button", { name: "Thème : système" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBeNull();
  expect(problems).toEqual([]);
});

test("the theme button still cycles when browser storage is blocked", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en");
  for (const theme of ["dark", "light", "system"]) {
    await page.getByRole("button", { name: /^Theme: / }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByRole("button", { name: `Theme: ${theme}` })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("the inline theme script is allowed by the content security policy", async ({ request }) => {
  const response = await request.get("/en");
  const csp = response.headers()["content-security-policy"];
  const html = await response.text();
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(inline.length).toBeGreaterThan(0);
  for (const body of inline) {
    const hash = `sha256-${createHash("sha256").update(body).digest("base64")}`;
    expect(csp, `hash for ${body.slice(0, 30)}`).toContain(hash);
  }
});

test("the language button cycles through the languages on home", async ({ page }) => {
  await page.goto("/en");
  for (const [label, code, next] of [
    ["Language", "EN", "fr"],
    ["Langue", "FR", "vi"],
    ["Ngôn ngữ", "VI", "en"],
  ]) {
    const link = page.getByRole("navigation", { name: label }).getByRole("link");
    await expect(link).toContainText(code);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/${next}$`));
    await expect(page.locator("html")).toHaveAttribute("lang", next);
  }
});

test("a clicked language is remembered at the front door", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.goto("/fr");
  await page.locator("a[data-language]").click();
  await expect(page).toHaveURL(/\/vi$/);
  await expect
    .poll(async () => (await context.cookies()).find((c) => c.name === "language"))
    .toMatchObject({ value: "vi", sameSite: "Lax", path: "/" });
  await page.goto("/");
  await expect(page).toHaveURL(/\/vi$/);
  expect(problems).toEqual([]);
});

test("the language button still opens the page when saving fails or scripts are off", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let blocked = 0;
  await page.route("**/language", (route) => {
    blocked++;
    return route.abort();
  });
  await page.goto("/en");
  await page.locator("a[data-language]").click();
  await expect(page).toHaveURL(/\/fr$/);
  expect(blocked).toBe(1);
  expect(errors).toEqual([]);

  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto("/en");
  await plain.locator("a[data-language]").click();
  await expect(plain).toHaveURL(/\/fr$/);
  await plain.context().close();
});

test("the language and theme buttons follow Contact on the same line at every width", async ({
  page,
}) => {
  for (const width of [320, 390, 430, 540, 639, 640, 768, 900, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const locale of ["en", "fr", "vi"]) {
      const at = `${locale} at ${width}px`;
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      const contact = await page.locator('header a[href$="/contact"]').boundingBox();
      const button = await page.locator("header [data-language]").boundingBox();
      const theme = await page.locator("header [data-theme-toggle]").boundingBox();
      if (!contact || !button || !theme) throw new Error(`${at}: Contact or a button is missing`);
      expect(button.y, `${at}: same line`).toBe(contact.y);
      expect(button.x, `${at}: no overlap`).toBeGreaterThanOrEqual(contact.x + contact.width);
      expect(Math.abs(theme.y - contact.y), `${at}: theme on the same line`).toBeLessThanOrEqual(1);
      expect(theme.x, `${at}: theme after language`).toBeGreaterThanOrEqual(
        button.x + button.width,
      );
      expect(button.width, `${at}: language target`).toBeGreaterThanOrEqual(44);
      expect(theme.width, `${at}: theme target`).toBeGreaterThanOrEqual(44);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
  }
});

test("the theme icon ends at the page margin on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/en");
  const icon = await page.locator("header [data-theme-toggle] svg:visible").boundingBox();
  const margin = await page
    .locator("header > div")
    .evaluate(
      (el) =>
        el.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(el).paddingRight),
    );
  if (!icon) throw new Error("the theme icon is missing");
  expect(Math.abs(icon.x + icon.width - margin)).toBeLessThanOrEqual(1);
});

test("the nav does not move when the theme button appears", async ({ page, browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  for (const width of [390, 1440]) {
    const boxes = [];
    for (const p of [page, plain]) {
      await p.setViewportSize({ width, height: 800 });
      await p.goto("/en");
      const theme = p.locator("header [data-theme-toggle]");
      if (p === page) await expect(theme).toBeVisible();
      else await expect(theme).toBeHidden();
      boxes.push(await p.locator("header a[data-language]").boundingBox());
    }
    expect(boxes[0], `${width}px`).not.toBeNull();
    expect(boxes[1], `${width}px`).toEqual(boxes[0]);
  }
  await context.close();
});

test("the skip link is the first tab stop and moves focus to main", async ({ page }) => {
  await page.goto("/fr");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Aller au contenu principal" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("main")).toBeFocused();
});

test("every locale fits 320 px wide and loads fonts from this origin only", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "").origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith("data:")) foreign.push(r.url());
  });
  await page.setViewportSize({ width: 320, height: 700 });
  for (const locale of ["en", "fr", "vi"]) {
    await page.goto(`/${locale}`);
    await page.evaluate(() => document.fonts.ready);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fits, `${locale} has no horizontal scroll at 320 px`).toBe(true);
  }
  await page.goto("/vi");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.unicodeRange),
  );
  expect(loaded.some((range) => range.includes("U+1EA0-1EF9"))).toBe(true);
  expect(foreign).toEqual([]);
});
