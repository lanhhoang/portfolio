declare namespace App {
  interface Locals {
    /** Set by middleware for /:locale/** requests; null elsewhere. */
    locale: import("./lib/i18n/locales").Locale | null;
    /** Set by middleware when the request carries a valid admin session; null otherwise. */
    adminSessionId: number | null;
  }
}
