import { and, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { postTranslations, projectTranslations } from "../../db/schema";
import { displayState } from "../publishing";
import type { TranslationStatus } from "./shared";

export type PreviewType = "project" | "post";

export interface PreviewContent {
  type: PreviewType;
  id: number;
  locale: Locale;
  title: string;
  slug: string;
  lead: string;
  bodyHtml: string;
  status: TranslationStatus;
}

/** One translation regardless of its state, for the admin preview page. */
export async function loadPreview(
  db: Db,
  a: { type: PreviewType; id: number; locale: Locale; now: Date },
): Promise<PreviewContent | null> {
  if (a.type === "project") {
    const [row] = await db
      .select()
      .from(projectTranslations)
      .where(
        and(eq(projectTranslations.projectId, a.id), eq(projectTranslations.locale, a.locale)),
      );
    if (!row) return null;
    return {
      type: a.type,
      id: a.id,
      locale: a.locale,
      title: row.title,
      slug: row.slug,
      lead: row.summary,
      bodyHtml: row.bodyHtml,
      status: displayState(row, a.now),
    };
  }
  const [row] = await db
    .select()
    .from(postTranslations)
    .where(and(eq(postTranslations.postId, a.id), eq(postTranslations.locale, a.locale)));
  if (!row) return null;
  return {
    type: a.type,
    id: a.id,
    locale: a.locale,
    title: row.title,
    slug: row.slug,
    lead: row.excerpt,
    bodyHtml: row.bodyHtml,
    status: displayState(row, a.now),
  };
}
