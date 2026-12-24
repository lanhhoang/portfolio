import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import type { Locale } from "../../src/lib/i18n/locales";
import NotFound from "../../src/pages/404.astro";

async function render(headers: Record<string, string>, path = "/nope") {
  const container = await AstroContainer.create();
  return container.renderToString(NotFound, {
    request: new Request(`http://localhost${path}`, { headers }),
  });
}

test("the not-found page speaks the visitor's language", async () => {
  const vi = await render({ "accept-language": "vi-VN,vi;q=0.9" });
  expect(vi).toContain('<html lang="vi"');
  expect(vi).toContain("Không tìm thấy trang");
  expect(await render({ cookie: "language=fr" })).toContain("Page introuvable");
  expect(await render({})).toContain("Page not found");
  expect(await render({ "cf-ipcountry": "VN" })).toContain('<html lang="vi"');
});

test("a dead link keeps the language of its address, whatever the visitor's own", async () => {
  const headers = { "cf-ipcountry": "VN", "accept-language": "vi" };
  expect(await render(headers, "/en/nope")).toContain('<html lang="en"');
});

test("a dead link in a turned-off language opens in the visitor's own", async () => {
  const enabled: Locale[] = ["en", "vi"];
  const locals: Partial<App.Locals> = { publicLocales: async () => enabled };
  const container = await AstroContainer.create();
  const html = await container.renderToString(NotFound, {
    request: new Request("http://localhost/fr/nope", { headers: { "cf-ipcountry": "VN" } }),
    locals: locals as App.Locals,
  });
  expect(html).toContain('<html lang="vi"');
});

test("the not-found page links to other sections only when the site is known to be open", async () => {
  const page = async (locals: Partial<App.Locals>) => {
    const container = await AstroContainer.create();
    return container.renderToString(NotFound, {
      request: new Request("http://localhost/nope"),
      locals: locals as App.Locals,
    });
  };
  expect(await page({ openingSoon: false })).toContain('href="/en/projects"');
  expect(await page({ openingSoon: true })).not.toContain('href="/en/projects"');
  // Astro renders this page without the middleware when the middleware itself fails.
  expect(await page({})).not.toContain('href="/en/projects"');
});
