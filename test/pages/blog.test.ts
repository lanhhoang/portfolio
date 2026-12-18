import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makePost, makeProfile, makeTag } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Detail from "../../src/pages/[locale]/blog/[slug].astro";
import List from "../../src/pages/[locale]/blog/index.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const published = { state: "published" as const, publishedAt: days(-3) };

async function html(
  component: Parameters<AstroContainer["renderToString"]>[0],
  locale: string,
  path: string,
  slug?: string,
) {
  const container = await AstroContainer.create();
  const params = slug ? { locale, slug } : { locale };
  return container.renderToString(component, {
    params,
    request: new Request(`http://localhost${path}`),
  });
}

test("journal search and tag filter stay inside the page locale and hide unpublished rows", async () => {
  const db = await createTestDb();
  holder.db = db;
  const astro = await makeTag(db, [
    { locale: "en", name: "Astro", slug: "astro" },
    { locale: "fr", name: "Astro", slug: "astro-fr" },
  ]);
  await makePost(db, {
    tagIds: [astro],
    translations: [
      { locale: "en", title: "Hello world", slug: "hello", bodyMd: "deploy notes", ...published },
      {
        locale: "fr",
        title: "Bonjour le monde",
        slug: "bonjour",
        bodyMd: "deploy notes",
        ...published,
      },
      { locale: "vi", title: "Xin chào", slug: "xin-chao", state: "draft", bodyMd: "deploy notes" },
    ],
  });
  await makePost(db, {
    tagIds: [astro],
    translations: [
      {
        locale: "en",
        title: "Later deploy",
        slug: "later",
        state: "scheduled",
        scheduledAt: days(9),
        bodyMd: "deploy",
      },
    ],
  });

  const en = await html(List, "en", "/en/blog?q=deploy&tag=astro");
  expect(en).toContain('href="/en/blog/hello"');
  expect(en).toContain('<h2 class="sr-only">Posts</h2>');
  expect(en).not.toContain("/blog/later");
  expect(en).not.toContain("bonjour");

  const fr = await html(List, "fr", "/fr/blog?q=deploy&tag=astro-fr");
  expect(fr).toContain('href="/fr/blog/bonjour"');
  expect(fr).not.toContain("/en/blog/");

  const wrongLocaleTag = await html(List, "fr", "/fr/blog?tag=astro");
  expect(wrongLocaleTag).toContain("Aucun article ne correspond");
  expect(wrongLocaleTag).not.toContain("bonjour");

  // The draft Vietnamese post is invisible: empty state, no tag chips, no English text.
  const viHtml = await html(List, "vi", "/vi/blog?q=deploy");
  expect(viHtml).toContain("Không có bài viết nào khớp");
  expect(viHtml).not.toContain("Hello");
  expect(viHtml).not.toContain("xin-chao");
});

test("a post detail page has BlogPosting JSON-LD, article meta and only public alternates", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, {
    translations: [{ locale: "en", displayName: "Lan", headline: "Engineer" }],
  });
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", bodyMd: "Hi", ...published },
      { locale: "fr", title: "Bonjour", slug: "bonjour", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const page = await html(Detail, "en", "/en/blog/hello", "hello");
  expect(page).toContain('"@type":"BlogPosting"');
  expect(page).toContain('"url":"https://example.test/en/blog/hello"');
  expect(page).toContain('"author":{"@type":"Person","name":"Lan"}');
  expect(page).toContain('property="og:type" content="article"');
  expect(page).not.toContain("bonjour");
  expect(page).not.toContain('<link rel="alternate" hreflang="fr"');
  expect(page).toContain('<link rel="canonical" href="https://example.test/en/blog/hello">');
});

test("a scheduled post that is now due shows no Updated line and dateModified equals datePublished", async () => {
  const db = await createTestDb();
  holder.db = db;
  // Saved at T0 (updatedAt), scheduled for T0 + 3 days; the page is rendered at T0 + 5 days.
  await makePost(db, {
    translations: [
      {
        locale: "en",
        title: "Due now",
        slug: "due-now",
        bodyMd: "Hi",
        state: "scheduled",
        scheduledAt: days(3),
      },
    ],
  });
  const page = await html(Detail, "en", "/en/blog/due-now", "due-now");
  expect(page).toContain('datetime="2026-06-04"');
  expect(page).not.toContain("Updated");
  const ld = JSON.parse(
    /<script type="application\/ld\+json"[^>]*>([^<]+)<\/script>/.exec(page)?.[1] ?? "{}",
  );
  expect(ld.datePublished).toBe(days(3).toISOString());
  expect(ld.dateModified).toBe(ld.datePublished);
});

test("a draft or scheduled detail page is a 404", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makePost(db, {
    translations: [
      { locale: "en", title: "D", slug: "d", state: "draft" },
      { locale: "fr", title: "S", slug: "s", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const container = await AstroContainer.create();
  for (const [locale, slug] of [
    ["en", "d"],
    ["fr", "s"],
    ["en", "s"],
  ]) {
    const response = await container.renderToResponse(Detail, {
      params: { locale, slug },
      request: new Request(`http://localhost/${locale}/blog/${slug}`),
    });
    expect(response.status, `${locale}/${slug}`).toBe(404);
  }
});
