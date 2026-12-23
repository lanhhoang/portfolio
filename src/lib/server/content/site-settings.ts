import { eq } from "drizzle-orm";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "../../i18n/locales";
import type { Db } from "../db/client";
import { siteSettings } from "../db/schema";

/**
 * Whether visitors see only the opening page. No row means off. A failed query throws: the caller
 * must not mistake "cannot be read" for "off", or an error would publish the site.
 */
export async function getOpeningSoon(db: Db): Promise<boolean> {
  const [row] = await db
    .select({ openingSoon: siteSettings.openingSoon })
    .from(siteSettings)
    .where(eq(siteSettings.id, 1));
  return row?.openingSoon ?? false;
}

/**
 * The languages visitors can see, in site order: always English, and all of them without a usable
 * stored value. A failed query throws; public pages catch it in the middleware.
 */
export async function getPublicLocales(db: Db): Promise<Locale[]> {
  const [row] = await db
    .select({ publicLocales: siteSettings.publicLocales })
    .from(siteSettings)
    .where(eq(siteSettings.id, 1));
  const stored = parseList(row?.publicLocales ?? null);
  return LOCALES.filter((l) => l === DEFAULT_LOCALE || stored === null || stored.includes(l));
}

/** The stored JSON array, or null when it is missing or not an array. */
function parseList(json: string | null): unknown[] | null {
  if (json === null) return null;
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
