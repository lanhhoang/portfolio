import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LocaleHome from "../../src/pages/[locale]/index.astro";
import NotFound from "../../src/pages/404.astro";

test("the locale placeholder renders in the requested language", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(LocaleHome, { params: { locale: "vi" } });
  expect(html).toContain('<html lang="vi"');
  expect(html).toContain("Portfolio (Tiếng Việt)");
  expect(html).toContain('href="/fr"');
});

test("the not-found page renders", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(NotFound);
  expect(html).toContain("Page not found");
});
