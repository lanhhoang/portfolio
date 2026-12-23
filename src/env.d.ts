declare namespace App {
  interface Locals {
    /** Set by middleware for /:locale/** requests; null elsewhere. */
    locale: import("./lib/i18n/locales").Locale | null;
    /** Set by middleware: the languages visitors can see. Queries only when called, once per request. */
    publicLocales: () => Promise<readonly import("./lib/i18n/locales").Locale[]>;
    /** Set by middleware when the request carries a valid admin session; null otherwise. */
    adminSessionId: number | null;
    /** Set by middleware: this response shows a visitor the opening-soon state, not the real site. */
    openingSoon: boolean;
    /** Set by middleware on the signed-in owner's admin pages: "on", "unreadable", or null while off. */
    openingSoonReminder: "on" | "unreadable" | null;
  }
}
