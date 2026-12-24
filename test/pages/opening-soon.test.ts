import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeEach, expect, test, vi } from "vitest";
import { LOCALES, type Locale } from "../../src/lib/i18n/locales";
import Home from "../../src/pages/[locale]/index.astro";

const lists = vi.hoisted(() => ({ projects: vi.fn(), posts: vi.fn() }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => ({}),
  siteUrl: () => "https://example.test",
}));
vi.mock("../../src/lib/server/content/public", () => ({
  getProfile: async (_db: unknown, locale: string) => ({
    email: "ada@example.test",
    links: [{ label: "GitHub", url: "https://github.com/ada" }],
    portraitKey: null,
    translation:
      locale === "vi"
        ? null
        : {
            displayName: "Ada",
            headline: locale === "en" ? "Product engineer" : "Ingénieure produit",
            intro: "I ship.",
            bioHtml: "",
            availability: "Open to work",
          },
    locales: ["en", "fr"],
  }),
  listProjects: lists.projects,
  listPosts: lists.posts,
}));

beforeEach(() => {
  lists.projects.mockReset().mockResolvedValue([]);
  lists.posts.mockReset().mockResolvedValue([]);
});

async function render(locale: Locale, enabled: readonly Locale[] = LOCALES) {
  const container = await AstroContainer.create();
  return container.renderToString(Home, {
    params: { locale },
    request: new Request(`http://localhost/${locale}`),
    locals: {
      locale,
      publicLocales: async () => enabled,
      adminSessionId: null,
      openingSoon: true,
      openingSoonReminder: null,
    },
  });
}

/** The page without its head, where the title and description repeat the same words. */
const bodyOf = (html: string) => html.slice(html.indexOf("<body"));

test("the opening page shows the name, status, headline, note and the contact form link, in order", async () => {
  const body = bodyOf(await render("en"));
  expect(body).toMatch(/<h1[^>]*>\s*Ada\s*<\/h1>/);
  const at = [
    "Ada",
    "This site opens soon.",
    "Product engineer",
    "I am still preparing the work to show here.",
    "Get in touch",
  ].map((text) => body.indexOf(text));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(body).toMatch(/href="\/en\/contact"[^>]*>\s*Get in touch/);
  expect(body).not.toContain("mailto:");
});

test("the opening page keeps the skip link, the theme and language buttons, and has no way to the real site", async () => {
  const html = await render("en");
  expect(html).toContain('href="#main"');
  expect(html).toContain('id="main"');
  expect(html).toContain('data-language="fr"');
  expect(html).toMatch(/<button[^>]*data-theme-toggle/);
  expect(html).toMatch(/data-language="fr"[\s\S]*data-theme-toggle/);
  for (const gone of ["home-work", "home-journal", "/en/projects", "/en/blog", "/en/about"]) {
    expect(html, gone).not.toContain(gone);
  }
  expect(html).not.toContain("<header");
  expect(html).not.toContain("<footer");
  expect(lists.projects).not.toHaveBeenCalled();
  expect(lists.posts).not.toHaveBeenCalled();
});

test("the opening page is an indexable home page", async () => {
  const html = await render("en");
  expect(html).toContain('<link rel="canonical" href="https://example.test/en">');
  expect(html).toContain('hreflang="fr" href="https://example.test/fr"');
  expect(html).not.toContain("noindex");
  expect(html).toContain("<title>Ada — Product engineer</title>");
  expect(html).toContain(
    '<meta name="description" content="This site opens soon. Product engineer">',
  );
});

test("without profile text the opening page never borrows another language", async () => {
  const html = await render("vi");
  expect(html).toMatch(/<h1[^>]*>\s*Portfolio\s*<\/h1>/);
  expect(html).toContain("Trang web sắp ra mắt.");
  expect(html).toContain("Tôi vẫn đang chuẩn bị các dự án để giới thiệu tại đây.");
  expect(html).toContain("Liên hệ với tôi");
  expect(html).not.toContain("Product engineer");
  expect(html).not.toContain("Ingénieure produit");
  expect(html).toContain('content="noindex"');
});

test("the scene is hidden from screen readers and needs no inline styles", async () => {
  const body = bodyOf(await render("en"));
  for (const part of ["lamp", "beam", "door", "floor"]) {
    expect(body, part).toMatch(new RegExp(`<div class="${part}[ "][^>]*aria-hidden="true"`));
  }
  expect(body).not.toMatch(/\sstyle=/);
});

test("with only English public, the opening page keeps the theme button and drops the language one", async () => {
  const body = bodyOf(await render("en", ["en"]));
  expect(body).toMatch(/<button[^>]*data-theme-toggle/);
  expect(body).not.toContain('aria-label="Language"');
  expect(body).not.toContain("data-language");
});
