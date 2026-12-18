import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

/** Every `@import "@fontsource…"` in global.css: the package directory and the stylesheet it loads. */
const imports = [
  ...css.matchAll(/@import\s+"(@fontsource(?:-variable)?\/[^"/]+)(\/[^"]+)?";/g),
].map((m) => ({
  dir: `node_modules/${m[1]}`,
  file: m[2] ? m[2].slice(1) : "index.css",
  name: m[1],
}));

test("the design uses self-hosted fontsource families only", () => {
  expect(imports.length).toBeGreaterThanOrEqual(1);
  expect(css).not.toMatch(/https?:\/\//);
  expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|typekit/i);
});

test("every imported font stylesheet ships a Vietnamese subset", () => {
  for (const { dir, file, name } of imports) {
    const faces = readFileSync(`${dir}/${file}`, "utf8");
    const vietnamese = /\/\* [a-z0-9-]+-vietnamese-[a-z-]+ \*\/\s*@font-face\s*{[^}]*}/.exec(
      faces,
    )?.[0];
    expect(vietnamese, `${name}/${file} has a vietnamese @font-face`).toBeDefined();
    expect(vietnamese, `${name}/${file} covers U+1EA0-1EF9`).toContain("U+1EA0-1EF9");
    const woff2 = /url\(\.\/(files\/[^)]+\.woff2)\)/.exec(vietnamese ?? "")?.[1];
    expect(woff2 && existsSync(`${dir}/${woff2}`), `${name} ${woff2} exists`).toBe(true);
  }
});
