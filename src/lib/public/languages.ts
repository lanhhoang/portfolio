import { LOCALES, type Locale } from "../i18n/locales";

/** The languages visitors can see. All of them when Astro renders a page without the middleware. */
export async function publicLocalesOf(locals: Partial<App.Locals>): Promise<readonly Locale[]> {
  return locals.publicLocales ? locals.publicLocales() : LOCALES;
}
