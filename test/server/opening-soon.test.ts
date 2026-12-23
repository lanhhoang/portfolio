import { expect, test } from "vitest";
import type { Locale } from "../../src/lib/i18n/locales";
import { openingSoonDecision } from "../../src/lib/server/opening-soon";

type Decision = ReturnType<typeof openingSoonDecision>;

/** [path, locale, while on, while unreadable]; everything passes while off. */
const CASES: [string, Locale | null, Decision, Decision][] = [
  ["/en", "en", "pass", "unavailable"],
  ["/fr/contact", "fr", "pass", "unavailable"],
  ["/en/about", "en", "home", "unavailable"],
  ["/en/blog/x", "en", "home", "unavailable"],
  ["/en/contact/x", "en", "home", "unavailable"],
  ["/en/resume.pdf", "en", "home", "unavailable"],
  ["/sitemap.xml", null, "pass", "unavailable"],
  ["/", null, "pass", "pass"],
  ["/robots.txt", null, "pass", "pass"],
];

for (const [pathname, locale, on, unreadable] of CASES) {
  test(`${pathname}: pass while off, ${on} while on, ${unreadable} while unreadable`, () => {
    expect(openingSoonDecision({ pathname, locale, state: "off" })).toBe("pass");
    expect(openingSoonDecision({ pathname, locale, state: "on" })).toBe(on);
    expect(openingSoonDecision({ pathname, locale, state: "unreadable" })).toBe(unreadable);
  });
}
