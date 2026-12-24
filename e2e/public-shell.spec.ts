import { createHash } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { sql } from "./fixtures";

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

const overflowOf = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Boxes of the header's name, links and buttons, with each link's text edges and font size. */
const headerOf = (page: Page) =>
  page.locator("header").evaluate((header) => {
    const box = (el: Element | null) => {
      if (!el) throw new Error("a header element is missing");
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { left, right, top, bottom, width, height, middle: (top + bottom) / 2 };
    };
    const links = [...header.querySelectorAll("li a")];
    return {
      name: box(header.querySelector("a")),
      language: box(header.querySelector("[data-language]")),
      theme: box(header.querySelector("[data-theme-toggle]")),
      links: links.map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        const text = range.getBoundingClientRect();
        return {
          ...box(link),
          textLeft: text.left,
          textRight: text.right,
          size: getComputedStyle(link).fontSize,
        };
      }),
    };
  });

test.describe("with a profile", () => {
  const clean = async () => {
    await sql("delete from profile_translations");
    await sql("delete from profile");
  };
  const seed = async (name: string) => {
    await sql("insert into profile (id, updated_at) values (1, 1)");
    for (const locale of ["en", "fr", "vi"]) {
      await sql(
        "insert into profile_translations (profile_id, locale, display_name, headline) values (1, ?, ?, 'Dev')",
        [locale, name],
      );
    }
  };
  test.beforeEach(clean);
  test.afterEach(clean);

  test("the header is two rows on phones and one from 768px", async ({ page }) => {
    await seed("Anthony Hoang");
    for (const width of [320, 360, 375, 390, 430, 640, 767, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const locale of ["en", "fr", "vi"]) {
        const at = `${locale} at ${width}px`;
        await page.goto(`/${locale}`);
        await page.evaluate(() => document.fonts.ready);
        const { name, language, theme, links } = await headerOf(page);
        expect(links, at).toHaveLength(5);
        expect(name.height, `${at}: the name on one line`).toBeLessThanOrEqual(45);
        if (width < 768) {
          const start = Math.abs(links[0].textLeft - name.left);
          expect(start, `${at}: links start at the margin`).toBeLessThanOrEqual(1);
        }
        if (width === 640 || width === 767) {
          expect(links[4].right, `${at}: links stay left`).toBeLessThan(width - 100);
        }
        for (const button of [language, theme]) {
          expect(Math.abs(button.middle - name.middle), `${at}: first row`).toBeLessThanOrEqual(1);
        }
        expect(name.right, `${at}: name, language`).toBeLessThanOrEqual(language.left);
        expect(language.right, `${at}: language, theme`).toBeLessThanOrEqual(theme.left);
        for (const target of [language, theme, ...links]) {
          expect(target.width, `${at}: target width`).toBeGreaterThanOrEqual(44);
          expect(target.height, `${at}: target height`).toBeGreaterThanOrEqual(44);
        }
        for (const link of links) {
          expect(link.size, `${at}: link size`).toBe(width < 768 ? "16px" : "17px");
          if (width < 768) {
            expect(link.top, `${at}: links below`).toBeGreaterThanOrEqual(name.bottom);
          } else {
            expect(Math.abs(link.middle - name.middle), `${at}: one row`).toBeLessThanOrEqual(1);
            expect(link.left, `${at}: after the name`).toBeGreaterThanOrEqual(name.right);
            expect(link.right, `${at}: before the buttons`).toBeLessThanOrEqual(language.left);
          }
        }
        if (width >= 360) {
          for (const [i, link] of links.slice(1).entries()) {
            expect(link.top, `${at}: links on one row`).toBe(links[i].top);
            expect(link.textLeft - links[i].textRight, `${at}: link gap`).toBeGreaterThanOrEqual(8);
          }
        }
        expect(await overflowOf(page), `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("the tab order is name, links, language, theme on a phone", async ({ page }) => {
    await seed("Anthony Hoang");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/en");
    await page.locator("header a").first().focus();
    const stops = ["Work", "Journal", "About", "Résumé", "Contact"].map((name) =>
      page.locator("header").getByRole("link", { name, exact: true }),
    );
    stops.push(page.locator("header a[data-language]"), page.locator("[data-theme-toggle]"));
    for (const stop of stops) {
      await page.keyboard.press("Tab");
      await expect(stop).toBeFocused();
    }
  });

  test("a long owner name wraps and leaves the buttons at the top right", async ({ page }) => {
    await seed("Alexandra Konstantinopoulou-Nguyen");
    for (const [width, margin] of [
      [320, 20],
      [390, 20],
      [768, 40],
    ]) {
      await page.setViewportSize({ width, height: 800 });
      // Not the home page: its display-size name overflows by itself with a word this long.
      await page.goto("/fr/about");
      await page.evaluate(() => document.fonts.ready);
      const at = `${width}px`;
      const { name, language, theme, links } = await headerOf(page);
      for (const button of [language, theme]) {
        expect(Math.abs(button.middle - name.middle), `${at}: first row`).toBeLessThanOrEqual(1);
      }
      const nameText = await page
        .locator("header a")
        .first()
        .evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect().right;
        });
      expect(nameText, `${at}: the name stays clear`).toBeLessThanOrEqual(
        width < 768 ? language.left : links[0].left,
      );
      const icon = await page.locator("header [data-theme-toggle] svg:visible").boundingBox();
      if (!icon) throw new Error(`${at}: the theme icon is missing`);
      expect(Math.abs(icon.x + icon.width - (width - margin)), `${at}: margin`).toBeLessThanOrEqual(
        1,
      );
      expect(await overflowOf(page), `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
  });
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
