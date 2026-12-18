import { expect, test } from "vitest";
import { LOCALES } from "../../src/lib/i18n/locales";
import { dictionary } from "../../src/lib/i18n/t";

type Leaf = string | ((...args: string[]) => string);
interface Tree {
  [key: string]: Leaf | Tree;
}

function flatten(node: Tree, prefix = ""): Map<string, Leaf> {
  const out = new Map<string, Leaf>();
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string" || typeof value === "function") out.set(path, value);
    else for (const [p, v] of flatten(value, path)) out.set(p, v);
  }
  return out;
}

const SAMPLES = ["2026", "Ada Lovelace"];
/** Calls an interpolating string with one sample per declared parameter. */
const text = (leaf: Leaf): string =>
  typeof leaf === "function" ? leaf(...SAMPLES.slice(0, leaf.length)) : leaf;

test("every public UI string key exists in all three locales", () => {
  const maps = Object.fromEntries(
    LOCALES.map((l) => [l, flatten(dictionary(l) as unknown as Tree)]),
  );
  const expected = [...maps.en.keys()].sort();
  expect(expected.length).toBeGreaterThan(20);
  for (const locale of LOCALES) {
    expect([...maps[locale].keys()].sort(), `keys of ${locale}`).toEqual(expected);
  }
});

test("no public UI string is empty and interpolating functions keep their arguments", () => {
  for (const locale of LOCALES) {
    for (const [path, leaf] of flatten(dictionary(locale) as unknown as Tree)) {
      expect(text(leaf).trim(), `${locale}.${path}`).not.toBe("");
      if (typeof leaf === "function") {
        for (const sample of SAMPLES.slice(0, leaf.length)) {
          expect(text(leaf), `${locale}.${path} uses every argument`).toContain(sample);
        }
      }
    }
  }
});
