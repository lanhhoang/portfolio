import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LanguageSwitcher from "../../src/components/public/LanguageSwitcher.astro";
import MissingTranslation from "../../src/components/public/MissingTranslation.astro";
import type { Locale } from "../../src/lib/i18n/locales";
import { routes } from "../../src/lib/routes";

const path = (l: "en" | "fr" | "vi", slug?: string) =>
  slug ? `/${l}/blog/${slug}` : routes.home(l);

async function render(
  component: Parameters<AstroContainer["renderToString"]>[0],
  props: Record<string, unknown>,
  enabled?: Locale[],
) {
  const container = await AstroContainer.create();
  const locals: Partial<App.Locals> = enabled ? { publicLocales: async () => enabled } : {};
  return container.renderToString(component, { props, locals: locals as App.Locals });
}

const all = "all" as const;
const slugs = (...locales: string[]) =>
  locales.map((locale) => ({ locale, slug: `${locale}-slug` }));

test.each([
  ["en", all, "fr", "/fr"],
  ["fr", all, "vi", "/vi"],
  ["vi", all, "en", "/en"],
  ["en", slugs("en", "vi"), "vi", "/vi/blog/vi-slug"],
])("the language button on %s (%j) opens %s", async (locale, alternates, next, href) => {
  const html = await render(LanguageSwitcher, { locale, alternates, path });
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).toContain(`href="${href}"`);
  expect(html).toContain(`hreflang="${next}"`);
  expect(html).toContain(`data-language="${next}"`);
});

test("the language button shows only the code, and names both languages", async () => {
  const html = await render(LanguageSwitcher, { locale: "en", alternates: all, path });
  const link = /<a\b[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";
  expect(link).not.toContain("<svg");
  expect(link).toContain("min-w-11");
  expect(link).toMatch(/>\s*EN\s*<\/span>/);
  // The visible code stays in the accessible name (WCAG 2.5.3), followed by both languages.
  expect(link).toMatch(/class="sr-only"[^>]*>\s*English, switch to Français\s*</);
  expect(link).toContain('title="English, switch to Français"');
  expect(link).not.toContain("aria-label");
});

test.each([
  ["en", slugs("en"), "EN", "English, no other language for this page"],
  ["fr", "none", "FR", "Français, aucune autre langue pour cette page"],
])(
  "the language button on %s (%j) is muted without another language",
  async (locale, alternates, code, notice) => {
    const html = await render(LanguageSwitcher, { locale, alternates, path });
    expect(html).not.toMatch(/<a\b|href=|data-language/);
    expect(html).toContain("text-muted");
    expect(html).not.toContain("<svg");
    expect(html).toContain("min-w-11");
    expect(html).toMatch(new RegExp(`>\\s*${code}\\s*</span>`));
    expect(html).toContain(`title="${notice}"`);
    expect(html).toMatch(new RegExp(`class="sr-only"[^>]*>\\s*${notice}\\s*<`));
  },
);

test.each<[Locale, string, string]>([
  ["en", "vi", "/vi"],
  ["vi", "en", "/en"],
  // A contact form left open in French shows its errors in French.
  ["fr", "vi", "/vi"],
])("with French off, the language button on %s opens %s", async (locale, next, href) => {
  const html = await render(LanguageSwitcher, { locale, alternates: all, path }, ["en", "vi"]);
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).toContain(`href="${href}"`);
  expect(html).toContain(`data-language="${next}"`);
});

test.each([
  ["en", slugs("en", "fr")],
  ["fr", "none"],
])("with French off, the language button on %s (%j) is muted", async (locale, alternates) => {
  const html = await render(LanguageSwitcher, { locale, alternates, path }, ["en", "vi"]);
  expect(html).not.toMatch(/<a\b|href=|data-language/);
  expect(html).toContain("text-muted");
});

test("with only English public there is no language button and no landmark", async () => {
  const html = await render(LanguageSwitcher, { locale: "en", alternates: all, path }, ["en"]);
  expect(html).not.toMatch(/<nav|<svg|<a\b|EN/);
});

test("the missing translation notice speaks the page language and links the English page", async () => {
  const html = await render(MissingTranslation, { locale: "vi", enPath: "/en/about" });
  expect(html).toContain("Trang này chưa có bản tiếng Việt.");
  expect(html).toContain('href="/en/about"');
});
