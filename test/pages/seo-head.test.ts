import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test, vi } from "vitest";

vi.mock("../../src/lib/server/context", () => ({ siteUrl: () => new URL("https://example.test") }));

import SeoHead from "../../src/components/public/SeoHead.astro";

const path = (l: "en" | "fr" | "vi", slug?: string) => `/${l}/blog/${slug ?? ""}`;

async function render(props: Record<string, unknown>, url: string) {
  const container = await AstroContainer.create();
  return container.renderToString(SeoHead, { props, request: new Request(url) });
}

test("the head tags use absolute urls from SITE_URL, not the request origin", async () => {
  const html = await render(
    {
      locale: "fr",
      title: "Bonjour",
      description: "Salut",
      alternates: [
        { locale: "en", slug: "hello" },
        { locale: "fr", slug: "bonjour" },
      ],
      path,
      ogType: "article",
      ogImage: "/media/cover.webp",
    },
    "http://192.168.1.20:4321/fr/blog/bonjour?utm=x",
  );
  expect(html).toContain('<link rel="canonical" href="https://example.test/fr/blog/bonjour">');
  expect(html).toContain('hreflang="en" href="https://example.test/en/blog/hello"');
  expect(html).toContain('hreflang="x-default" href="https://example.test/en/blog/hello"');
  expect(html).not.toContain('hreflang="vi"');
  expect(html).toContain('property="og:image" content="https://example.test/media/cover.webp"');
  expect(html).toContain('property="og:type" content="article"');
  expect(html).not.toContain("192.168");
});

test("a noindex page has no canonical and no hreflang", async () => {
  const html = await render(
    { locale: "vi", title: "T", description: "D", alternates: "all", path, noindex: true },
    "http://localhost/vi/about",
  );
  expect(html).not.toContain("canonical");
  expect(html).not.toContain("hreflang");
});
