import { DEFAULT_LOCALE, LOCALES, type Locale } from "../i18n/locales";
import type { Alternate, SitemapData } from "./content/public";

/** Builds a public URL path for a locale; `slug` is used only by detail pages. */
export type PathFn = (locale: Locale, slug?: string) => string;

export type AlternatesProp = Alternate[] | "all" | "none";

export const OG_LOCALES: Record<Locale, string> = { en: "en_US", fr: "fr_FR", vi: "vi_VN" };

/** Absolute URL for a site-relative path, without query or hash. */
export function absoluteUrl(site: URL, path: string): string {
  const url = new URL(path, site);
  url.search = "";
  url.hash = "";
  return url.href;
}

/** Expands the layout's `alternates` prop to concrete locale/slug pairs in LOCALES order. */
export function expandAlternates(alternates: AlternatesProp): Alternate[] {
  if (alternates === "none") return [];
  if (alternates === "all") return LOCALES.map((locale) => ({ locale, slug: "" }));
  return [...alternates].sort((a, b) => LOCALES.indexOf(a.locale) - LOCALES.indexOf(b.locale));
}

export interface HeadLink {
  hreflang: string;
  href: string;
}

export interface HeadData {
  canonical: string | null;
  robots: string | null;
  hreflang: HeadLink[];
  og: { property: string; content: string }[];
}

export interface HeadInput {
  site: URL;
  pathname: string;
  locale: Locale;
  title: string;
  description: string;
  alternates: AlternatesProp;
  path: PathFn;
  noindex?: boolean;
  ogType?: "website" | "article";
  ogImage?: string | null;
}

/**
 * Canonical, robots, hreflang and Open Graph for one page.
 * noindex pages get no canonical and no hreflang. hreflang lists only the given alternates
 * (public translations) plus x-default → English when English is among them, and only when
 * there is more than one of them and the current locale is among them. A page with a single
 * public translation emits none, like the sitemap.
 */
export function buildHead(input: HeadInput): HeadData {
  const noindex = input.noindex === true;
  const alternates = expandAlternates(input.alternates);
  const listed = alternates.length > 1 && alternates.some((a) => a.locale === input.locale);
  const canonical = noindex ? null : absoluteUrl(input.site, input.pathname);
  const hreflang: HeadLink[] =
    noindex || !listed
      ? []
      : alternates.map((a) => ({
          hreflang: a.locale,
          href: absoluteUrl(input.site, input.path(a.locale, a.slug || undefined)),
        }));
  const english = hreflang.find((l) => l.hreflang === DEFAULT_LOCALE);
  if (english) hreflang.push({ hreflang: "x-default", href: english.href });
  const og = [
    { property: "og:type", content: input.ogType ?? "website" },
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:url", content: absoluteUrl(input.site, input.pathname) },
    { property: "og:locale", content: OG_LOCALES[input.locale] },
    ...hreflang
      .filter((l) => l.hreflang !== input.locale && l.hreflang !== "x-default")
      .map((l) => ({ property: "og:locale:alternate", content: OG_LOCALES[l.hreflang as Locale] })),
  ];
  if (input.ogImage)
    og.push({ property: "og:image", content: absoluteUrl(input.site, input.ogImage) });
  return { canonical, robots: noindex ? "noindex" : null, hreflang, og };
}

/** JSON for a `<script type="application/ld+json">`; `<` is escaped so stored text cannot close the tag. */
export function jsonLdText(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export interface PersonInput {
  site: URL;
  locale: Locale;
  name: string;
  jobTitle: string;
  url: string; // site-relative
  email: string | null;
  portraitKey: string | null;
  sameAs: string[];
}

export function personJsonLd(p: PersonInput): object {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: p.name,
    jobTitle: p.jobTitle,
    url: absoluteUrl(p.site, p.url),
    ...(p.email ? { email: `mailto:${p.email}` } : {}),
    ...(p.portraitKey ? { image: absoluteUrl(p.site, `/media/${p.portraitKey}`) } : {}),
    ...(p.sameAs.length > 0 ? { sameAs: p.sameAs } : {}),
  };
}

export interface BlogPostingInput {
  site: URL;
  locale: Locale;
  url: string; // site-relative
  headline: string;
  description: string;
  datePublished: Date;
  dateModified: Date;
  coverKey: string | null;
  authorName: string | null;
  tags: string[];
}

export function blogPostingJsonLd(p: BlogPostingInput): object {
  const url = absoluteUrl(p.site, p.url);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.headline,
    description: p.description,
    inLanguage: p.locale,
    url,
    mainEntityOfPage: url,
    datePublished: p.datePublished.toISOString(),
    // A scheduled post is saved before it is due, so updatedAt can precede the publish date.
    dateModified: new Date(
      Math.max(p.dateModified.getTime(), p.datePublished.getTime()),
    ).toISOString(),
    ...(p.coverKey ? { image: absoluteUrl(p.site, `/media/${p.coverKey}`) } : {}),
    ...(p.authorName ? { author: { "@type": "Person", name: p.authorName } } : {}),
    ...(p.tags.length > 0 ? { keywords: p.tags.join(", ") } : {}),
  };
}

function escapeXml(text: string): string {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface SitemapEntry {
  loc: string;
  lastmod: Date | null;
  alternates: HeadLink[];
}

function group(site: URL, locales: Locale[], path: (l: Locale) => string): SitemapEntry[] {
  const links = locales.map((l) => ({ hreflang: l, href: absoluteUrl(site, path(l)) }));
  return links.map((l) => ({
    loc: l.href,
    lastmod: null,
    alternates: locales.length > 1 ? links : [],
  }));
}

/** The sitemap while the opening page is on: the home page of each language with profile text. */
export function homeSitemapXml(profileLocales: Locale[], site: URL): string {
  return entriesXml(group(site, profileLocales, (l) => `/${l}`));
}

/** sitemap.xml with xhtml:link alternates; every URL comes from public data only. */
export function sitemapXml(data: SitemapData, site: URL): string {
  const entries: SitemapEntry[] = [
    ...group(site, data.profileLocales, (l) => `/${l}`),
    ...group(site, data.profileLocales, (l) => `/${l}/about`),
    ...group(site, data.resumeLocales, (l) => `/${l}/resume`),
    ...group(site, data.projectLocales, (l) => `/${l}/projects`),
    ...group(site, data.postLocales, (l) => `/${l}/blog`),
  ];
  for (const [docs, segment] of [
    [data.projects, "projects"],
    [data.posts, "blog"],
  ] as const) {
    for (const doc of docs) {
      const links = doc.alternates.map((a) => ({
        hreflang: a.locale,
        href: absoluteUrl(site, `/${a.locale}/${segment}/${a.slug}`),
      }));
      for (const link of links) {
        entries.push({
          loc: link.href,
          lastmod: doc.updatedAt,
          alternates: links.length > 1 ? links : [],
        });
      }
    }
  }
  return entriesXml(entries);
}

function entriesXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((e) => {
      const lastmod = e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : "";
      const alts = e.alternates
        .map(
          (a) =>
            `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${escapeXml(a.href)}"/>`,
        )
        .join("");
      return `<url><loc>${escapeXml(e.loc)}</loc>${lastmod}${alts}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}

export function robotsTxt(site: URL): string {
  return `User-agent: *\nDisallow: /admin\nAllow: /\n\nSitemap: ${absoluteUrl(site, "/sitemap.xml")}\n`;
}
