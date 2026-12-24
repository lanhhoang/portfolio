import { DEFAULT_LOCALE, LOCALES } from "../../../i18n/locales";
import { siteSettings } from "../../db/schema";
import type { FormResult } from "../../forms";
import type { AdminDeps } from "./shared";

/** Makes English and the ticked languages public; any other setting in the row is left alone. */
export async function savePublicLocales(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const ticked = fd.getAll("language");
  const locales = LOCALES.filter((l) => l === DEFAULT_LOCALE || ticked.includes(l));
  const values = { publicLocales: JSON.stringify(locales), updatedAt: deps.now };
  await deps.db
    .insert(siteSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: siteSettings.id, set: values });
  return { ok: true };
}
