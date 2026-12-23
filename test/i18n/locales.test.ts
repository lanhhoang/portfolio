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
  test("a saved language wins over Accept-Language", () => {
    expect(pickLocale({ saved: "vi", acceptLanguage: "fr-FR,fr;q=0.9", enabled: LOCALES })).toBe(
      "vi",
    );
  });

  test("an invalid saved language is ignored", () => {
    expect(pickLocale({ saved: "de", acceptLanguage: "fr-FR,fr;q=0.9", enabled: LOCALES })).toBe(
      "fr",
    );
    expect(pickLocale({ saved: "", acceptLanguage: "vi", enabled: LOCALES })).toBe("vi");
  });

  test("the highest-q supported language wins, matched on the primary subtag", () => {
    expect(
      pickLocale({ acceptLanguage: "de-DE,de;q=0.9,vi;q=0.8,fr;q=0.7", enabled: LOCALES }),
    ).toBe("vi");
    expect(pickLocale({ acceptLanguage: "fr;q=0.5, vi-VN;q=0.9", enabled: LOCALES })).toBe("vi");
    expect(pickLocale({ acceptLanguage: "FR-ca", enabled: LOCALES })).toBe("fr");
  });

  test("equal q-values keep header order", () => {
    expect(pickLocale({ acceptLanguage: "fr, vi", enabled: LOCALES })).toBe("fr");
    expect(pickLocale({ acceptLanguage: "vi;q=0.8, fr;q=0.8", enabled: LOCALES })).toBe("vi");
  });

  test("q=0 and malformed entries are skipped", () => {
    expect(pickLocale({ acceptLanguage: "fr;q=0, vi;q=0.1", enabled: LOCALES })).toBe("vi");
    expect(pickLocale({ acceptLanguage: "fr;q=abc, vi;q=0.1", enabled: LOCALES })).toBe("vi");
    expect(pickLocale({ acceptLanguage: "fr;q=2, vi;q=0.1", enabled: LOCALES })).toBe("vi");
    expect(pickLocale({ acceptLanguage: ";;, ,vi", enabled: LOCALES })).toBe("vi");
  });

  test("the q parameter name is case-insensitive and may have spaces", () => {
    expect(pickLocale({ acceptLanguage: "fr;Q=0.5, vi;q=0.6", enabled: LOCALES })).toBe("vi");
    expect(pickLocale({ acceptLanguage: "fr;q = 0.5, vi;q=0.6", enabled: LOCALES })).toBe("vi");
  });

  test("falls back to en without a supported language", () => {
    expect(pickLocale({ acceptLanguage: null, enabled: LOCALES })).toBe("en");
    expect(pickLocale({ acceptLanguage: "", enabled: LOCALES })).toBe("en");
    expect(pickLocale({ acceptLanguage: "de-DE,ja;q=0.8,*;q=0.5", enabled: LOCALES })).toBe("en");
  });

  test("a click beats the country, which beats the browser", () => {
    const acceptLanguage = "fr";
    const enabled = LOCALES;
    expect(pickLocale({ saved: "en", country: "VN", acceptLanguage, enabled })).toBe("en");
    expect(pickLocale({ country: "VN", acceptLanguage, enabled })).toBe("vi");
    expect(pickLocale({ country: "FR", acceptLanguage: "vi", enabled })).toBe("fr");
    expect(pickLocale({ country: "MC", acceptLanguage: "vi", enabled })).toBe("fr");
  });

  test.each(["BE", "CA", "CH", "XX", "T1", "constructor", null])(
    "country %s decides nothing",
    (country) => {
      expect(pickLocale({ country, acceptLanguage: "vi", enabled: LOCALES })).toBe("vi");
    },
  );

  test("a language that is off is skipped at every step", () => {
    const enabled = ["en", "fr"] as const;
    const off = { saved: "vi", country: "VN", enabled };
    expect(pickLocale({ ...off, acceptLanguage: "vi, fr;q=0.5" })).toBe("fr");
    expect(pickLocale({ ...off, acceptLanguage: "vi" })).toBe("en");
  });
});
