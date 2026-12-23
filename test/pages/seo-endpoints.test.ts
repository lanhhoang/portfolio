import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Locale } from "../../src/lib/i18n/locales";
import { createTestDb, days, makePost, makeProfile } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import { GET as robots } from "../../src/pages/robots.txt";
import { GET as sitemap } from "../../src/pages/sitemap.xml";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const context = (openingSoon: boolean, enabled: Locale[] = ["en", "fr", "vi"]) =>
  ({ locals: { openingSoon, publicLocales: async () => enabled } }) as unknown as Parameters<
    typeof sitemap
  >[0];
const ctx = context(false);

test("the sitemap endpoint serves xml built from public data and SITE_URL", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
      { locale: "fr", title: "Bonjour", slug: "bonjour", state: "draft" },
    ],
  });
  const response = await sitemap(ctx);
  expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
  const xml = await response.text();
  expect(xml).toContain("<loc>https://example.test/en/blog/hello</loc>");
  expect(xml).not.toContain("bonjour");
  expect(response.headers.get("cache-control")).toBe("public, max-age=300");
});

test("while the opening page is on, the sitemap lists only home pages with profile text", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, {
    translations: [
      { locale: "en", displayName: "Ada", headline: "Product engineer" },
      { locale: "fr", displayName: "Ada", headline: "Ingénieure produit" },
    ],
  });
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
    ],
  });
  const response = await sitemap(context(true));
  expect(response.headers.get("cache-control")).toBe("no-store");
  const xml = await response.text();
  expect([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])).toEqual([
    "https://example.test/en",
    "https://example.test/fr",
  ]);
  expect(xml).toContain('hreflang="fr" href="https://example.test/fr"');

  const english = await (await sitemap(context(true, ["en", "vi"]))).text();
  expect(english).toContain("<loc>https://example.test/en</loc>");
  expect(english).not.toContain("example.test/fr");
});

test("the robots endpoint blocks admin and names the sitemap", async () => {
  const response = await robots(ctx);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  const body = await response.text();
  expect(body).toContain("Disallow: /admin");
  expect(body).toContain("Sitemap: https://example.test/sitemap.xml");
});

test("the sitemap endpoint follows the public languages", async () => {
  const db = await createTestDb();
  holder.db = db;
  const live = { state: "published", publishedAt: days(-1) } as const;
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", ...live },
      { locale: "fr", title: "Bonjour", slug: "bonjour", ...live },
    ],
  });
  const all = await (await sitemap(context(false))).text();
  expect(all).toContain("/fr/blog/bonjour");
  const xml = await (await sitemap(context(false, ["en", "vi"]))).text();
  expect(xml).toContain("/en/blog/hello");
  expect(xml).not.toContain("bonjour");
});
