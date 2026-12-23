import { expect, type Page, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

const PUBLIC_PATHS = [
  "/en",
  "/fr",
  "/vi",
  "/en/projects",
  "/en/blog",
  "/en/about",
  "/en/resume",
  "/en/contact",
];
const ADMIN_PATHS = [
  "/admin",
  "/admin/profile",
  "/admin/experience",
  "/admin/skills",
  "/admin/resume",
  "/admin/tags",
  "/admin/projects",
  "/admin/posts",
  "/admin/messages",
  "/admin/languages",
  "/admin/site",
];
const VIEWPORTS = [
  { label: "a 320 px phone", width: 320, height: 640 },
  { label: "200% zoom on a 1280 px desktop", width: 640, height: 400 },
  { label: "400% zoom (reflow)", width: 320, height: 256 },
];

/** Pixels the page is wider than the window; anything above 0 scrolls sideways. */
function overflowX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

for (const viewport of VIEWPORTS) {
  test(`public pages do not scroll sideways at ${viewport.label}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const path of PUBLIC_PATHS) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(await overflowX(page), path).toBeLessThanOrEqual(0);
    }
  });

  test(`admin pages do not scroll sideways at ${viewport.label}`, async ({ page }) => {
    await resetAuthState();
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await login(page);
    for (const path of ADMIN_PATHS) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(await overflowX(page), path).toBeLessThanOrEqual(0);
    }
  });
}

/** Tabs through the page; every focused control must show a focus ring. */
async function expectVisibleFocus(page: Page, path: string, maxStops: number) {
  await page.goto(path);
  let stops = 0;
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
      const shadow = style.boxShadow !== "none";
      return {
        label: `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`,
        ring: outline || shadow,
      };
    });
    if (!focused) break;
    stops++;
    expect(focused.ring, `${path}: ${focused.label} has no visible focus ring`).toBe(true);
  }
  // /admin/login has five stops: the skip link, email, password, authentication code, Sign in.
  expect(stops, `${path}: fewer than three focusable controls`).toBeGreaterThanOrEqual(3);
}

test("keyboard focus is visible on public pages and the login form", async ({ page }) => {
  await expectVisibleFocus(page, "/en", 30);
  await expectVisibleFocus(page, "/en/contact", 30);
  await expectVisibleFocus(page, "/admin/login", 6);
});

test("keyboard focus is visible on the admin dashboard and a form page", async ({ page }) => {
  await resetAuthState();
  await login(page);
  await expectVisibleFocus(page, "/admin", 30);
  await expectVisibleFocus(page, "/admin/profile", 40);
});

test("the saved dark theme is applied before the first paint", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("theme", "dark");
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-paint") {
          Object.assign(window, { themeAtFirstPaint: document.documentElement.dataset.theme });
        }
      }
    }).observe({ type: "paint", buffered: true });
  });
  for (const path of ["/en", "/fr/blog"]) {
    await page.goto(path);
    await expect
      .poll(
        () => page.evaluate(() => (window as { themeAtFirstPaint?: string }).themeAtFirstPaint),
        {
          message: path,
        },
      )
      .toBe("dark");
  }
});

test("reduced motion removes public transitions, animations and smooth scrolling", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/en", "/en/projects", "/en/contact"]) {
    await page.goto(path);
    const longestMs = await page.evaluate(() => {
      const toMs = (v: string) =>
        v.endsWith("ms") ? Number.parseFloat(v) : Number.parseFloat(v) * 1000;
      let longest = 0;
      for (const el of document.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        for (const value of [
          ...style.transitionDuration.split(","),
          ...style.animationDuration.split(","),
        ]) {
          longest = Math.max(longest, toMs(value.trim()));
        }
      }
      return longest;
    });
    expect(longestMs, `${path}: a transition or animation still runs`).toBe(0);
    const scroll = await page.evaluate(
      () => getComputedStyle(document.documentElement).scrollBehavior,
    );
    expect(scroll, path).not.toBe("smooth");
  }
});
