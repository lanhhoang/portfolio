import { describe, expect, test } from "vitest";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_LABELS,
  LOCALES,
  pickLocale,
} from "../../src/lib/i18n/locales";

describe("isLocale", () => {
  test("accepts the three supported locales only", () => {
    for (const locale of LOCALES) expect(isLocale(locale)).toBe(true);
    for (const value of ["", "EN", "de", "en-US", "zz", undefined, null, 1]) {
      expect(isLocale(value)).toBe(false);
    }
  });
});

test("every locale has a native label", () => {
  expect(LOCALE_LABELS).toEqual({ en: "English", fr: "Français", vi: "Tiếng Việt" });
  expect(DEFAULT_LOCALE).toBe("en");
});

describe("pickLocale", () => {
  test("a valid locale cookie wins over Accept-Language", () => {
    expect(pickLocale("vi", "fr-FR,fr;q=0.9")).toBe("vi");
  });

  test("an invalid cookie is ignored", () => {
    expect(pickLocale("de", "fr-FR,fr;q=0.9")).toBe("fr");
    expect(pickLocale("", "vi")).toBe("vi");
  });

  test("the highest-q supported language wins, matched on the primary subtag", () => {
    expect(pickLocale(undefined, "de-DE,de;q=0.9,vi;q=0.8,fr;q=0.7")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=0.5, vi-VN;q=0.9")).toBe("vi");
    expect(pickLocale(undefined, "FR-ca")).toBe("fr");
  });

  test("equal q-values keep header order", () => {
    expect(pickLocale(undefined, "fr, vi")).toBe("fr");
    expect(pickLocale(undefined, "vi;q=0.8, fr;q=0.8")).toBe("vi");
  });

  test("q=0 and malformed entries are skipped", () => {
    expect(pickLocale(undefined, "fr;q=0, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=abc, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=2, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, ";;, ,vi")).toBe("vi");
  });

  test("the q parameter name is case-insensitive and may have spaces", () => {
    expect(pickLocale(undefined, "fr;Q=0.5, vi;q=0.6")).toBe("vi");
    expect(pickLocale(undefined, "fr;q = 0.5, vi;q=0.6")).toBe("vi");
  });

  test("falls back to en without a supported language", () => {
    expect(pickLocale(undefined, null)).toBe("en");
    expect(pickLocale(undefined, "")).toBe("en");
    expect(pickLocale(undefined, "de-DE,ja;q=0.8,*;q=0.5")).toBe("en");
  });
});
