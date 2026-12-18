import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import NotFound from "../../src/pages/404.astro";

async function render(headers: Record<string, string>) {
  const container = await AstroContainer.create();
  return container.renderToString(NotFound, {
    request: new Request("http://localhost/nope", { headers }),
  });
}

test("the not-found page speaks the visitor's language", async () => {
  const vi = await render({ "accept-language": "vi-VN,vi;q=0.9" });
  expect(vi).toContain('<html lang="vi"');
  expect(vi).toContain("Không tìm thấy trang");
  expect(await render({ cookie: "locale=fr" })).toContain("Page introuvable");
  expect(await render({})).toContain("Page not found");
});
