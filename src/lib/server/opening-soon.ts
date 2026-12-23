import type { Locale } from "../i18n/locales";
import { routes } from "../routes";

/** "unreadable" is its own state so that a failed read can never be taken for "off". */
export type OpeningSoonState = "on" | "off" | "unreadable";

/**
 * What a visitor (no valid admin session) gets for a public address, whatever the HTTP method:
 * the page itself, a redirect to the opening page, or a 503. Never call it for the signed-in owner.
 */
export function openingSoonDecision(a: {
  pathname: string;
  locale: Locale | null;
  state: OpeningSoonState;
}): "pass" | "home" | "unavailable" {
  if (a.state === "off") return "pass";
  if (a.state === "unreadable") {
    return a.locale !== null || a.pathname === "/sitemap.xml" ? "unavailable" : "pass";
  }
  if (a.locale === null) return "pass";
  const open = [routes.home(a.locale), routes.contact(a.locale)];
  return open.includes(a.pathname) ? "pass" : "home";
}
