import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

/** Reads `--name: light-dark(#aaaaaa, #bbbbbb);` from :root into { light, dark }. */
function token(name: string): { light: string; dark: string } {
  const match = new RegExp(
    `--${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`,
    "i",
  ).exec(css);
  if (!match) throw new Error(`token --${name} not found as light-dark(#hex, #hex)`);
  return { light: match[1], dark: match[2] };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum ratio]: 4.5 for text, 3 for UI boundaries and large text. */
const PAIRS: [string, string, number][] = [
  ["ink", "canvas", 4.5],
  ["ink", "surface", 4.5],
  ["muted", "canvas", 4.5],
  ["muted", "surface", 4.5],
  ["accent", "canvas", 4.5],
  ["accent", "surface", 4.5],
  ["accent-ink", "accent", 4.5],
  ["line-strong", "canvas", 3],
  ["line-strong", "surface", 3],
  ["ink", "scene-wall", 4.5],
  ["muted", "scene-wall", 4.5],
  ["accent", "scene-wall", 4.5],
  ["ink", "scene-light", 4.5],
  ["muted", "scene-light", 4.5],
  ["accent", "scene-light", 4.5],
];

test("text and control colours meet WCAG AA in both themes", () => {
  for (const [fg, bg, min] of PAIRS) {
    for (const theme of ["light", "dark"] as const) {
      const ratio = contrast(token(fg)[theme], token(bg)[theme]);
      expect(ratio, `${fg} on ${bg} (${theme}) = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
    }
  }
});
