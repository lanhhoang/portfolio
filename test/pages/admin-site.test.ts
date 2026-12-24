import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import { LOCALES } from "../../src/lib/i18n/locales";
import Site from "../../src/pages/admin/site.astro";

async function render(openingSoonReminder: App.Locals["openingSoonReminder"]) {
  const container = await AstroContainer.create();
  return container.renderToString(Site, {
    request: new Request("http://localhost/admin/site"),
    locals: {
      adminSessionId: 1,
      locale: null,
      publicLocales: async () => LOCALES,
      openingSoon: false,
      openingSoonReminder,
    },
  });
}

const box = (html: string) => /<input[^>]*name="openingSoon"[^>]*>/.exec(html)?.[0];

test("the switch shows whether the opening page is on", async () => {
  expect(box(await render("on"))).toMatch(/\schecked/);
  const off = box(await render(null));
  expect(off).toBeDefined();
  expect(off).not.toMatch(/\schecked/);
});

test("a setting that cannot be read is explained, not shown as an unticked box", async () => {
  const html = await render("unreadable");
  expect(html).toContain("The opening soon setting could not be read");
  expect(box(html)).toBeUndefined();
  expect(html).not.toContain(">Save<");
});
