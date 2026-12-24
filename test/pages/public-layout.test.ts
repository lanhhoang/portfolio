import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import PublicLayout from "../../src/layouts/PublicLayout.astro";
import { LOCALES, type Locale } from "../../src/lib/i18n/locales";
import { routes } from "../../src/lib/routes";

async function render(
  locale: Locale,
  url: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(PublicLayout, {
    props: {
      locale,
      title: "T",
      description: "D",
      alternates: "all",
      path: (l: Locale) => routes.home(l),
      ...extra,
    },
    slots: { default: "<p>body</p>" },
    request: new Request(url),
  });
}

test("the layout puts the skip link first, then the header, a labelled main and the footer", async () => {
  const html = await render("fr", "http://localhost/fr");
  expect(html).toContain('<html lang="fr"');
  expect(html).toContain('data-theme="system"');
  const skip = html.indexOf('href="#main"');
  expect(skip).toBeGreaterThan(-1);
  expect(skip).toBeLessThan(html.indexOf("<header"));
  expect(html).toContain("Aller au contenu principal");
  expect(html).toContain('id="main"');
  expect(html.indexOf("<main")).toBeLessThan(html.indexOf("<footer"));
});

test("the header nav lists Work, Journal, About, Résumé and Contact in the page language", async () => {
  const html = await render("vi", "http://localhost/vi/blog/bai-viet");
  for (const href of ["/vi/projects", "/vi/blog", "/vi/about", "/vi/resume", "/vi/contact"]) {
    expect(html).toContain(`href="${href}"`);
  }
  expect(html).toContain("Dự án");
  expect(html).toContain("Hồ sơ");
  // Only the current section is marked, and it matches by subtree.
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/href="\/vi\/blog"[^>]*aria-current="page"/);
});

test("the language button comes after the section links, in its own landmark", async () => {
  const html = await render("en", "http://localhost/en");
  const switcher = html.indexOf('<nav aria-label="Language"');
  expect(switcher).toBeGreaterThan(html.indexOf('href="/en/contact"'));
  expect(html.slice(0, switcher)).toMatch(/<\/nav>[^/]*$/);
});

test("noindex and JSON-LD are opt-in and JSON-LD cannot close its script element", async () => {
  const plain = await render("en", "http://localhost/en");
  expect(plain).not.toContain('name="robots"');
  expect(plain).not.toContain("ld+json");
  const html = await render("en", "http://localhost/en", {
    noindex: true,
    jsonLd: [{ "@type": "Person", name: "</script><script>alert(1)</script>" }],
  });
  expect(html).toContain('content="noindex"');
  expect(html).toContain("\\u003c/script>");
  expect(html).not.toContain("</script><script>alert(1)");
});

test("the theme button is hidden until the script runs, so it never appears without working", async () => {
  const html = await render("en", "http://localhost/en");
  // One button per page, in the header after the language button.
  expect(html.match(/<button[^>]*data-theme-toggle/g)).toHaveLength(1);
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  expect(header.indexOf("data-theme-toggle")).toBeGreaterThan(
    header.indexOf('aria-label="Language"'),
  );
  const button = /<button[^>]*data-theme-toggle[\s\S]*?<\/button>/.exec(header)?.[0] ?? "";
  expect(button).toMatch(/^<button[^>]*\shidden/);
  expect(button).not.toContain("aria-pressed");
  expect(button.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(3);
  expect(button).toContain('data-label-system="Theme: system"');
  expect(button).toContain('data-label-light="Theme: light"');
  expect(button).toContain('data-label-dark="Theme: dark"');
});

test("pages can add head tags through the head slot", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(PublicLayout, {
    props: {
      locale: "en",
      title: "T",
      description: "D",
      alternates: "all",
      path: (l: Locale) => routes.home(l),
    },
    slots: { default: "<p>body</p>", head: '<link rel="canonical" href="https://x.test/en">' },
    request: new Request("http://localhost/en"),
  });
  expect(html.indexOf('rel="canonical"')).toBeGreaterThan(html.indexOf("<head"));
  expect(html.indexOf('rel="canonical"')).toBeLessThan(html.indexOf("</head>"));
});

test("while visitors see the opening page, the header keeps only the name, the language and the theme", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(PublicLayout, {
    props: {
      locale: "en",
      title: "T",
      description: "D",
      alternates: "all",
      path: (l: Locale) => routes.contact(l),
    },
    slots: { default: "<p>body</p>" },
    request: new Request("http://localhost/en/contact"),
    locals: {
      locale: "en",
      publicLocales: async () => LOCALES,
      adminSessionId: null,
      openingSoon: true,
      openingSoonReminder: null,
    },
  });
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  expect(header).toContain("Portfolio");
  expect(header).toMatch(/data-language="fr"[\s\S]*data-theme-toggle/);
  for (const href of ["/en/projects", "/en/blog", "/en/about", "/en/resume", "/en/contact"]) {
    expect(header, href).not.toContain(`href="${href}"`);
  }
  expect(html).toContain("<footer");
  expect(html).toContain('href="#main"');
});

test("with only English public, the header has no language button and reserves room for the theme button only", async () => {
  const header = async (enabled: Locale[]) => {
    const container = await AstroContainer.create();
    const locals: Partial<App.Locals> = {
      openingSoon: false,
      publicLocales: async () => enabled,
    };
    const html = await container.renderToString(PublicLayout, {
      props: {
        locale: "en",
        title: "T",
        description: "D",
        alternates: "all",
        path: (l: Locale) => routes.home(l),
      },
      slots: { default: "<p>body</p>" },
      request: new Request("http://localhost/en"),
      locals: locals as App.Locals,
    });
    return html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  };
  const two = await header(["en", "vi"]);
  expect(two).toContain('aria-label="Language"');
  expect(two).toContain("last:pr-25 sm:last:pr-28");
  expect(two).toContain("-ml-25 sm:-ml-28");
  const one = await header(["en"]);
  expect(one).toContain('href="/en/contact"');
  expect(one).not.toContain('aria-label="Language"');
  expect(one).toContain("last:pr-14 sm:last:pr-17");
  expect(one).toContain("-ml-14 sm:-ml-17");
  expect(one).toContain("data-theme-toggle");
});
