import { describe, expect, test } from "vitest";
import { slugify, uniqueSlug } from "../../src/lib/content/slug";

describe("slugify", () => {
  test("strips French and Vietnamese diacritics", () => {
    expect(slugify("Élève à l'école")).toBe("eleve-a-l-ecole");
    expect(slugify("Tiếng Việt đẹp")).toBe("tieng-viet-dep");
    expect(slugify("ĐÀ NẴNG")).toBe("da-nang");
    expect(slugify("Cœur et Æther")).toBe("coeur-et-aether");
  });

  test("collapses punctuation and trims dashes", () => {
    expect(slugify("  Hello,   World!  ")).toBe("hello-world");
    expect(slugify("C++ & Rust: 2026")).toBe("c-rust-2026");
  });

  test("caps length at 80 without a trailing dash", () => {
    const slug = slugify(`${"a".repeat(79)} bcd`);
    expect(slug).toBe("a".repeat(79));
    expect(slugify("word ".repeat(40)).length).toBeLessThanOrEqual(80);
    expect(slugify("word ".repeat(40))).not.toMatch(/-$/);
  });

  test("falls back to untitled", () => {
    expect(slugify("")).toBe("untitled");
    expect(slugify("!!!")).toBe("untitled");
    expect(slugify("日本語")).toBe("untitled");
  });
});

describe("uniqueSlug", () => {
  test("appends the first free number", async () => {
    const taken = new Set(["hello", "hello-2"]);
    const isTaken = async (slug: string) => taken.has(slug);
    expect(await uniqueSlug("hello", isTaken)).toBe("hello-3");
    expect(await uniqueSlug("fresh", isTaken)).toBe("fresh");
  });
});
