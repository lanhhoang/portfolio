import type { Locale } from "../../i18n/locales";
import { routes } from "../../routes";
import type { Db } from "../db/client";
import { getPost, getProject } from "./public";

/**
 * Where a page of the turned-off language `from` sends its visitor: the same page in `to`. An article
 * goes to its public translation there, or to the list when there is none. The query is dropped,
 * because tags differ per language, except on the contact form's thank-you page.
 */
export async function languageRedirect(
  db: Db,
  a: { url: URL; slug?: string; from: Locale; to: Locale; now: Date },
): Promise<string> {
  const { from, to, slug, now } = a;
  const { pathname, searchParams } = a.url;
  if (slug !== undefined) {
    const query = { locale: from, slug, now };
    if (pathname.startsWith(`${routes.journal(from)}/`)) {
      const match = (await getPost(db, query))?.alternates.find((t) => t.locale === to);
      return match ? routes.post(to, match.slug) : routes.journal(to);
    }
    const match = (await getProject(db, query))?.alternates.find((t) => t.locale === to);
    return match ? routes.project(to, match.slug) : routes.work(to);
  }
  if (pathname === routes.resumePdf(from)) return routes.resume(to);
  if (pathname === routes.contact(from) && searchParams.get("sent") === "1") {
    return `${routes.contact(to)}?sent=1`;
  }
  return routes.home(to) + pathname.slice(routes.home(from).length);
}
