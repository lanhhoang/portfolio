import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

test("public motion rules stay off the admin shell, which shares global.css", () => {
  // @view-transition cannot be scoped by selector, so it lives in PublicLayout only.
  expect(css).not.toContain("@view-transition");
  expect(readFileSync("src/layouts/PublicLayout.astro", "utf8")).toContain("@view-transition");
  for (const m of css.matchAll(/^\s*([^{}@/\n][^{}]*)\{\s*transition/gm)) {
    expect(m[1].trim(), "transition rule selector").toMatch(/^:root\[data-theme\]/);
  }
});
