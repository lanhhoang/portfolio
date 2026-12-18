import type { Locale } from "../../src/lib/i18n/locales";
import { describe, expect, test } from "vitest";
import {
  blogPostingJsonLd,
  buildHead,
  expandAlternates,
  jsonLdText,
  personJsonLd,
} from "../../src/lib/server/seo";

const site = new URL("https://example.test");
const paths = {
  post: (l: Locale, slug?: string) => `/${l}/blog/${slug ?? ""}`,
  about: (l: Locale) => `/${l}/about`,
  projects: (l: Locale) => `/${l}/projects`,
};

describe("head", () => {
  test("hreflang lists only the public translations of a detail page", () => {
    const head = buildHead({
      site,
      pathname: "/fr/blog/bonjour",
      locale: "fr",
      title: "Bonjour",
      description: "d",
      alternates: [
        { locale: "fr", slug: "bonjour" },
        { locale: "en", slug: "hello" },
      ],
      path: paths.post,
    });
    expect(head.canonical).toBe("https://example.test/fr/blog/bonjour");
    expect(head.robots).toBeNull();
    expect(head.hreflang).toEqual([
      { hreflang: "en", href: "https://example.test/en/blog/hello" },
      { hreflang: "fr", href: "https://example.test/fr/blog/bonjour" },
      { hreflang: "x-default", href: "https://example.test/en/blog/hello" },
    ]);
    expect(head.og).toContainEqual({ property: "og:locale", content: "fr_FR" });
    expect(head.og).toContainEqual({ property: "og:locale:alternate", content: "en_US" });
    expect(head.og.some((m) => m.content === "vi_VN")).toBe(false);
  });

  test("a page public in one locale has a canonical and no hreflang links", () => {
    const head = buildHead({
      site,
      pathname: "/en/blog/hello",
      locale: "en",
      title: "Hello",
      description: "d",
      alternates: [{ locale: "en", slug: "hello" }],
      path: paths.post,
    });
    expect(head.canonical).toBe("https://example.test/en/blog/hello");
    expect(head.hreflang).toEqual([]);
    expect(head.og.some((m) => m.property === "og:locale:alternate")).toBe(false);
  });

  test("noindex pages have no canonical and no hreflang", () => {
    const head = buildHead({
      site,
      pathname: "/vi/about",
      locale: "vi",
      title: "About",
      description: "d",
      alternates: [{ locale: "en", slug: "" }],
      path: paths.about,
      noindex: true,
    });
    expect(head).toMatchObject({ canonical: null, robots: "noindex", hreflang: [] });
  });

  test("canonical drops the query string", () => {
    const head = buildHead({
      site,
      pathname: "/en/projects",
      locale: "en",
      title: "Work",
      description: "d",
      alternates: "all",
      path: paths.projects,
    });
    expect(head.canonical).toBe("https://example.test/en/projects");
    expect(head.hreflang.map((l) => l.hreflang)).toEqual(["en", "fr", "vi", "x-default"]);
  });

  test("expandAlternates orders by locale and handles all and none", () => {
    expect(expandAlternates("none")).toEqual([]);
    expect(expandAlternates("all").map((a) => a.locale)).toEqual(["en", "fr", "vi"]);
    expect(
      expandAlternates([
        { locale: "vi", slug: "b" },
        { locale: "en", slug: "a" },
      ]),
    ).toEqual([
      { locale: "en", slug: "a" },
      { locale: "vi", slug: "b" },
    ]);
  });

  test("json-ld escapes angle brackets and builds Person and BlogPosting", () => {
    expect(jsonLdText({ name: "</script><script>x" })).toBe(
      '{"name":"\\u003c/script>\\u003cscript>x"}',
    );
    expect(
      personJsonLd({
        site,
        locale: "en",
        name: "Lan",
        jobTitle: "Product engineer",
        url: "/en/about",
        email: "me@example.test",
        portraitKey: null,
        sameAs: ["https://github.com/lan"],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Lan",
      jobTitle: "Product engineer",
      url: "https://example.test/en/about",
      email: "mailto:me@example.test",
      sameAs: ["https://github.com/lan"],
    });
    expect(
      blogPostingJsonLd({
        site,
        locale: "fr",
        url: "/fr/blog/bonjour",
        headline: "Bonjour",
        description: "Extrait",
        datePublished: new Date("2026-06-01T12:00:00Z"),
        dateModified: new Date("2026-06-02T12:00:00Z"),
        coverKey: `${"a".repeat(32)}.webp`,
        authorName: "Lan",
        tags: ["Astro"],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: "Bonjour",
      description: "Extrait",
      inLanguage: "fr",
      url: "https://example.test/fr/blog/bonjour",
      mainEntityOfPage: "https://example.test/fr/blog/bonjour",
      datePublished: "2026-06-01T12:00:00.000Z",
      dateModified: "2026-06-02T12:00:00.000Z",
      image: `https://example.test/media/${"a".repeat(32)}.webp`,
      author: { "@type": "Person", name: "Lan" },
      keywords: "Astro",
    });
  });

  test("dateModified is never earlier than datePublished", () => {
    // A scheduled post is saved (updatedAt) before its publish date arrives.
    const ld = blogPostingJsonLd({
      site,
      locale: "en",
      url: "/en/blog/hello",
      headline: "Hello",
      description: "d",
      datePublished: new Date("2026-06-10T12:00:00Z"),
      dateModified: new Date("2026-06-01T12:00:00Z"),
      coverKey: null,
      authorName: null,
      tags: [],
    }) as { datePublished: string; dateModified: string };
    expect(ld.dateModified).toBe(ld.datePublished);
  });
});
