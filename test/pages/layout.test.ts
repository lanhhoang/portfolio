import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LanguageSwitcher from "../../src/components/public/LanguageSwitcher.astro";
import MissingTranslation from "../../src/components/public/MissingTranslation.astro";
import { routes } from "../../src/lib/routes";

const path = (l: "en" | "fr" | "vi", slug?: string) =>
  slug ? `/${l}/blog/${slug}` : routes.home(l);

async function render(
  component: Parameters<AstroContainer["renderToString"]>[0],
  props: Record<string, unknown>,
) {
  const container = await AstroContainer.create();
  return container.renderToString(component, { props });
}

test("the language switcher links only the published translations", async () => {
  const html = await render(LanguageSwitcher, {
    locale: "en",
    alternates: [
      { locale: "en", slug: "hello" },
      { locale: "fr", slug: "bonjour" },
    ],
    path,
  });
  expect(html).toContain('href="/fr/blog/bonjour"');
  expect(html).not.toContain('href="/vi');
  expect(html).toContain('aria-current="true"');
  expect(html).toContain("not available in this language");
});

test("the language switcher shows short codes and names each language in full", async () => {
  const html = await render(LanguageSwitcher, { locale: "en", alternates: "all", path });
  // The visible code stays in the accessible name (WCAG 2.5.3), followed by the full name.
  expect(html).not.toMatch(/<(a|span)[^>]*aria-label=/);
  expect(html).toMatch(
    /<a[^>]*href="\/vi"[^>]*>\s*VI\s*<span class="sr-only"> Tiếng Việt<\/span>\s*<\/a>/,
  );
  expect(html).toMatch(/aria-current="true"[^>]*>\s*EN\s*<span class="sr-only"> English<\/span>/);
});

test("alternates all links every language and none links no other", async () => {
  const all = await render(LanguageSwitcher, { locale: "fr", alternates: "all", path });
  expect(all).toContain('href="/en"');
  expect(all).toContain('href="/vi"');
  const none = await render(LanguageSwitcher, { locale: "fr", alternates: "none", path });
  expect(none).not.toContain("href=");
});

test("the missing translation notice speaks the page language and links the English page", async () => {
  const html = await render(MissingTranslation, { locale: "vi", enPath: "/en/about" });
  expect(html).toContain("Trang này chưa có bản tiếng Việt.");
  expect(html).toContain('href="/en/about"');
});
