declare namespace App {
  interface Locals {
    /** Set by middleware for /:locale/** requests; null elsewhere. */
    locale: import("./lib/i18n/locales").Locale | null;
    /** Set by middleware when the request carries a valid admin session; null otherwise. */
    adminSessionId: number | null;
    /** Set by middleware: this response shows a visitor the opening-soon state, not the real site. */
    openingSoon: boolean;
    /** Set by middleware on admin pages: the owner is signed in and the opening page is on. */
    openingSoonReminder: boolean;
  }
}
