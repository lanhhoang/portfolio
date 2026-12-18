import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");
const design = readFileSync("DESIGN.md", "utf8");

/** Every `"#rrggbb"` value in DESIGN.md's `colors:` frontmatter block (key names may change). */
function designColours(): Set<string> {
  const front = /^---\n([\s\S]*?)\n---/.exec(design)?.[1] ?? "";
  const block = /^colors:\n((?:[ \t]+.*\n?)+)/m.exec(front)?.[1] ?? "";
  return new Set([...block.matchAll(/"(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()));
}

/** Every colour inside a `light-dark(#aaaaaa, #bbbbbb)` token in global.css. */
function cssColours(): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/gi)) {
    out.add(m[1].toLowerCase());
    out.add(m[2].toLowerCase());
  }
  return out;
}

test("DESIGN.md colours and the global.css tokens are the same set of values", () => {
  const fromDesign = designColours();
  const fromCss = cssColours();
  expect(fromCss.size).toBeGreaterThanOrEqual(10);
  expect([...fromDesign].sort()).toEqual([...fromCss].sort());
});

test("DESIGN.md uses the canonical section order", () => {
  const headings = [...design.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  expect(headings).toEqual([
    "Overview",
    "Colors",
    "Typography",
    "Layout",
    "Elevation & Depth",
    "Shapes",
    "Components",
    "Do's and Don'ts",
  ]);
});
