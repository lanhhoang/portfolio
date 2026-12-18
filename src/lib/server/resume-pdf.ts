import type { Locale } from "../i18n/locales";
import { MEDIA_KEY } from "../content/uploads";
import { getResume } from "./content/public";
import type { Db } from "./db/client";
import type { Storage } from "./storage";

/** MEDIA_KEY also matches image keys; only a .pdf key is ever served (or linked) as a PDF. */
export function isPdfKey(key: string): boolean {
  return MEDIA_KEY.test(key) && key.endsWith(".pdf");
}

/** Streams the stored résumé PDF for a locale; 404 when there is none (no translation, no PDF, a key that is not a `.pdf` `MEDIA_KEY`, missing file). */
export async function resumePdfResponse(
  db: Db,
  storage: Storage,
  locale: Locale,
): Promise<Response> {
  const resume = await getResume(db, locale);
  const key = resume?.pdfKey;
  if (!key || !isPdfKey(key)) return new Response(null, { status: 404 });
  const file = await storage.get(key);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    },
  });
}
