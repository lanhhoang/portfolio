import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeEach, expect, test, vi } from "vitest";
import Home from "../../src/pages/[locale]/index.astro";

const profile = vi.hoisted(() => ({ byLocale: {} as Record<string, unknown> }));
const lists = vi.hoisted(() => ({ projects: [] as unknown[], posts: [] as unknown[] }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => ({}),
  siteUrl: () => "https://example.test",
}));
vi.mock("../../src/lib/server/content/public", () => ({
  getProfile: async (_db: unknown, locale: string) => profile.byLocale[locale],
  listProjects: async () => lists.projects,
  listPosts: async () => lists.posts,
}));

const ada = {
  email: "ada@example.test",
  links: [{ label: "GitHub", url: "https://github.com/ada" }],
  portraitKey: null,
  translation: {
    displayName: "Ada",
    headline: "Product engineer",
    intro: "I ship.",
    bioHtml: "",
    availability: "Open to work",
  },
  locales: ["en", "fr"],
};

const withTranslation = (headline: string | null) => ({
  ...ada,
  translation: headline === null ? null : { ...ada.translation, headline },
});

beforeEach(() => {
  profile.byLocale = {
    en: withTranslation("Product engineer"),
    fr: withTranslation("Ingénieure produit"),
    vi: withTranslation(null),
  };
  lists.projects = [];
  lists.posts = [];
});

async function render(locale: string) {
  const container = await AstroContainer.create();
  return container.renderToString(Home, {
    params: { locale },
    request: new Request(`http://192.168.1.20:4321/${locale}?utm=x`),
  });
}

test("home shows the owner, featured work and the latest posts", async () => {
  lists.projects = [
    {
      id: 1,
      slug: "alpha",
      title: "Alpha",
      summary: "S",
      coverKey: null,
      role: "Lead",
      startedOn: "2024-01",
      endedOn: null,
      featured: false,
      date: new Date(),
      tags: [],
    },
    {
      id: 2,
      slug: "beta",
      title: "Beta",
      summary: "S",
      coverKey: "cover.webp",
      role: null,
      startedOn: null,
      endedOn: null,
      featured: true,
      date: new Date(),
      tags: [],
    },
  ];
  lists.posts = [
    {
      id: 1,
      slug: "p",
      title: "Post",
      excerpt: "E",
      coverKey: null,
      date: new Date("2026-05-01T00:00:00Z"),
      tags: [],
    },
  ];
  const html = await render("en");
  expect(html).toContain("<h1");
  expect(html).toContain("Ada");
  expect(html).toContain('href="/en/projects/beta"');
  expect(html).not.toContain('href="/en/projects/alpha"');
  expect(html).toContain('src="/media/cover.webp"');
  expect(html).toContain('href="/en/blog/p"');
  expect(html).toContain("May 1, 2026");
});

test("the wall label captions the headline in the other translated languages only", async () => {
  const html = await render("en");
  expect(html).toMatch(/<p lang="fr"[^>]*>[\s\S]*?Ingénieure produit<\/p>/);
  expect(html).not.toMatch(/<p[^>]*lang="vi"/);
  expect(html).toContain('href="mailto:ada@example.test"');
});

test("the wall label tags its own language too and leaves the intro to the page description", async () => {
  const html = await render("en");
  expect(html).toMatch(/class="wall-label[\s\S]*?>en<\/span>[\s\S]*?Product engineer/);
  const label = /class="wall-label[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  expect(label).not.toContain("I ship.");
  expect(html).toContain('<meta name="description" content="I ship."');
});

test("without a public email the label's action goes to the contact page", async () => {
  profile.byLocale.en = { ...withTranslation("Product engineer"), email: null };
  const html = await render("en");
  expect(html).toMatch(/class="wall-label[\s\S]*?href="\/en\/contact"/);
  expect(html).not.toContain("mailto:");
});

test("headlines keep their hyphens as typed so long ones can still wrap", async () => {
  profile.byLocale.en = withTranslation("AI-powered full-stack engineer");
  const html = await render("en");
  // Each hyphenated word stays whole (a nowrap span), so the label never breaks "AI- / powered",
  // and the spaces between words still wrap at 320 px.
  expect(html).not.toContain("\u2011");
  expect(html).toContain(
    '<span class="whitespace-nowrap">AI-powered</span> <span class="whitespace-nowrap">full-stack</span> engineer',
  );
});

test("home without a translated profile shows the notice, noindex and no English content", async () => {
  const html = await render("vi");
  expect(html).toMatch(/data-missing-translation[\s\S]*?href="\/en"/);
  expect(html).toContain('content="noindex"');
  expect(html).not.toContain("Product engineer");
  expect(html).not.toContain("Ingénieure produit");
});

test("home carries an absolute canonical, hreflang for its translated profiles and Open Graph tags", async () => {
  const html = await render("en");
  expect(html).toContain('<link rel="canonical" href="https://example.test/en">');
  expect(html).toContain('hreflang="fr" href="https://example.test/fr"');
  expect(html).toContain('hreflang="x-default" href="https://example.test/en"');
  expect(html).not.toContain('rel="alternate" hreflang="vi"');
  expect(html).toContain('property="og:url" content="https://example.test/en"');
  expect(html).not.toContain("192.168.1.20");
});
