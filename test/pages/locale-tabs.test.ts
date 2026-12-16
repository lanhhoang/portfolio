import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LocaleTabs from "../../src/components/admin/LocaleTabs.astro";

test("locale tabs link to each language, show its state and mark the current one", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(LocaleTabs, {
    props: {
      path: "/admin/posts/4",
      current: "fr",
      statuses: { en: "published", fr: "draft", vi: "missing" },
    },
  });
  expect(html).toMatch(/href="\/admin\/posts\/4\?locale=en"[^>]*data-locale="en"/);
  expect(html).toMatch(/href="\/admin\/posts\/4\?locale=vi"[^>]*data-locale="vi"/);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-current="page"[^>]*data-locale="fr"/);
  for (const label of ["Published", "Draft", "Missing"]) expect(html).toContain(label);
});
