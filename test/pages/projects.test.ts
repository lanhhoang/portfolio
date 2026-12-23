import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makeProject, makeTag } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Detail from "../../src/pages/[locale]/projects/[slug].astro";
import List from "../../src/pages/[locale]/projects/index.astro";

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
    request: new Request(`http://192.168.1.20:4321${path}`),
  });
}

test("projects search and tag filter stay inside the page locale and hide unpublished rows", async () => {
  const db = await createTestDb();
  holder.db = db;
  const web = await makeTag(db, [
    { locale: "en", name: "Web", slug: "web" },
    { locale: "fr", name: "Toile", slug: "toile" },
  ]);
  const hidden = await makeTag(db, [{ locale: "en", name: "Secret", slug: "secret" }]);
  await makeProject(db, {
    tagIds: [web],
    translations: [
      { locale: "en", title: "Rocket", slug: "rocket", bodyMd: "launch pad", ...published },
      { locale: "fr", title: "Fusée", slug: "fusee", bodyMd: "launch pad", ...published },
    ],
  });
  await makeProject(db, {
    tagIds: [web, hidden],
    translations: [
      { locale: "en", title: "Draft rocket", slug: "draft-rocket", state: "draft" },
      { locale: "fr", title: "Bientôt", slug: "bientot", state: "scheduled", scheduledAt: days(9) },
    ],
  });

  const en = await html(List, "en", "/en/projects?q=rocket&tag=web");
  expect(en).toContain('href="/en/projects/rocket"');
  expect(en).toContain('<h2 class="sr-only">Projects</h2>');
  expect(en).toContain("md:grid-cols-3");
  expect(en).not.toContain("draft-rocket");
  expect(en).not.toContain("fusee");
  // The tag list offers only tags of public items in this locale.
  expect(en).toContain(">Web<");
  expect(en).not.toContain("Secret");
  expect(en).toContain('content="noindex"');

  const fr = await html(List, "fr", "/fr/projects?q=launch");
  expect(fr).toContain('href="/fr/projects/fusee"');
  expect(fr).not.toContain("/en/projects/rocket");
  expect(fr).not.toContain("bientot");

  // A tag slug from another locale matches nothing here.
  const crossed = await html(List, "fr", "/fr/projects?tag=web");
  expect(crossed).toContain('data-testid="empty"');
  expect(crossed).toContain("Aucun projet ne correspond");
  expect(crossed).not.toContain("fusee");

  // Vietnamese has no public project: localized empty state, no English text, no canonical.
  const viHtml = await html(List, "vi", "/vi/projects");
  expect(viHtml).toContain("Chưa có dự án nào bằng tiếng Việt.");
  expect(viHtml).not.toContain("Rocket");
  expect(viHtml).not.toContain('rel="canonical"');
});

test("a project detail page links only its public translations and has an absolute canonical", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProject(db, {
    liveUrl: "https://live.example",
    sourceUrl: "javascript:alert(1)",
    translations: [
      {
        locale: "en",
        title: "Rocket",
        slug: "rocket",
        bodyMd: "Body **bold**",
        summary: "S",
        ...published,
      },
      { locale: "fr", title: "Fusée", slug: "fusee", ...published },
      { locale: "vi", title: "Tên lửa", slug: "ten-lua", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const page = await html(Detail, "en", "/en/projects/rocket?utm=1", "rocket");
  expect(page).toContain('<link rel="canonical" href="https://example.test/en/projects/rocket">');
  expect(page).toContain(
    '<link rel="alternate" hreflang="fr" href="https://example.test/fr/projects/fusee"',
  );
  expect(page).toContain('hreflang="x-default" href="https://example.test/en/projects/rocket"');
  expect(page).not.toContain("ten-lua");
  expect(page).not.toContain('<link rel="alternate" hreflang="vi"');
  // The language button opens French and never the scheduled Vietnamese page.
  expect(page).toContain('href="/fr/projects/fusee"');
  expect(page).not.toContain('href="/vi');
  expect(page).toContain('data-language="fr"');
  expect(page).toContain('data-testid="article-body"');
  expect(page).toContain("<p>Body **bold**</p>");
  expect(page).toContain('href="https://live.example"');
  // A stored non-http(s) link never becomes an href (the query re-checks it).
  expect(page).not.toContain("javascript:");
  expect(page).not.toContain("192.168");
});

test("a draft or scheduled detail page is a 404", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProject(db, {
    translations: [
      { locale: "en", title: "D", slug: "d", state: "draft" },
      { locale: "fr", title: "S", slug: "s", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const container = await AstroContainer.create();
  for (const [locale, slug] of [
    ["en", "d"],
    ["fr", "s"],
    ["en", "nope"],
  ]) {
    const response = await container.renderToResponse(Detail, {
      params: { locale, slug },
      request: new Request(`http://localhost/${locale}/projects/${slug}`),
    });
    expect(response.status, `${locale}/${slug}`).toBe(404);
  }
  // The French slug does not resolve under English either.
  const cross = await container.renderToResponse(Detail, {
    params: { locale: "en", slug: "s" },
    request: new Request("http://localhost/en/projects/s"),
  });
  expect(cross.status).toBe(404);
});
