import { describe, expect, test } from "vitest";
import { getSitemapData } from "../../src/lib/server/content/public";
import { robotsTxt, sitemapXml } from "../../src/lib/server/seo";
import {
  createTestDb,
  days,
  makePost,
  makeProfile,
  makeProject,
  makeResume,
  T0,
} from "../helpers/db";

const now = T0;
const site = new URL("https://example.test");

function locs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

describe("sitemap", () => {
  test("sitemap lists only public translations", async () => {
    const db = await createTestDb();
    await makeProfile(db, {
      translations: [
        { locale: "en", displayName: "Lan", headline: "Product engineer" },
        { locale: "fr", displayName: "Lan", headline: "Ingénieur produit" },
      ],
    });
    await makeResume(db, { translations: [{ locale: "en", title: "Résumé" }] });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Live", slug: "live", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Vivant", slug: "vivant", state: "scheduled", scheduledAt: now },
        { locale: "vi", title: "Song", slug: "song" },
      ],
    });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Soon", slug: "soon", state: "scheduled", scheduledAt: days(1) },
      ],
    });
    await makePost(db, {
      translations: [
        { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
        {
          locale: "fr",
          title: "Bonjour",
          slug: "bonjour",
          state: "scheduled",
          scheduledAt: days(3),
        },
        { locale: "vi", title: "Xin chao", slug: "xin-chao", state: "draft" },
      ],
    });
    await makePost(db, { translations: [{ locale: "en", title: "Draft", slug: "draft" }] });

    const xml = sitemapXml(await getSitemapData(db, now), site);

    expect(locs(xml)).toEqual([
      "https://example.test/en",
      "https://example.test/fr",
      "https://example.test/en/about",
      "https://example.test/fr/about",
      "https://example.test/en/resume",
      "https://example.test/en/projects",
      "https://example.test/fr/projects",
      "https://example.test/en/blog",
      "https://example.test/en/projects/live",
      "https://example.test/fr/projects/vivant",
      "https://example.test/en/blog/hello",
    ]);
    for (const hidden of [
      "song",
      "soon",
      "bonjour",
      "xin-chao",
      "/draft",
      "example.test/vi/",
      "example.test/vi<",
    ]) {
      expect(xml).not.toContain(hidden);
    }
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="fr" href="https://example.test/fr/projects/vivant"/>',
    );
    // A post public in one locale only has no alternates.
    expect(xml).not.toMatch(/blog\/hello<\/loc><lastmod>[^<]+<\/lastmod><xhtml:link/);

    // Once due, the scheduled translations join.
    const later = locs(sitemapXml(await getSitemapData(db, days(3)), site));
    expect(later).toContain("https://example.test/en/projects/soon");
    expect(later).toContain("https://example.test/fr/blog/bonjour");
    expect(later).not.toContain("https://example.test/vi/blog/xin-chao");
  });

  test("the sitemap leaves out turned-off languages, their dates included", async () => {
    const db = await createTestDb();
    const live = { state: "published", publishedAt: days(-2) } as const;
    await makeProfile(db, {
      translations: [
        { locale: "en", displayName: "Lan", headline: "Product engineer" },
        { locale: "fr", displayName: "Lan", headline: "Ingénieur produit" },
      ],
    });
    await makeResume(db, { translations: [{ locale: "fr", title: "CV" }] });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Live", slug: "live", ...live },
        // Due after the last edit, so this translation alone would move the date.
        {
          locale: "fr",
          title: "Vivant",
          slug: "vivant",
          state: "scheduled",
          scheduledAt: days(2),
        },
      ],
    });
    await makePost(db, { translations: [{ locale: "fr", title: "Seul", slug: "seul", ...live }] });

    const xml = sitemapXml(await getSitemapData(db, days(3), ["en"]), site);
    expect(locs(xml)).toEqual([
      "https://example.test/en",
      "https://example.test/en/about",
      "https://example.test/en/projects",
      "https://example.test/en/projects/live",
    ]);
    expect(xml).not.toContain("hreflang");
    expect(xml).toContain(`<lastmod>${T0.toISOString()}</lastmod>`);
  });

  test("robots allows the site, blocks admin and points at the sitemap", () => {
    expect(robotsTxt(site)).toBe(
      "User-agent: *\nDisallow: /admin\nAllow: /\n\nSitemap: https://example.test/sitemap.xml\n",
    );
  });
});
