import { z } from "astro/zod";
import { asc, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { resume, resumeTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  localeField,
  optionalText,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
  storeUpload,
} from "./shared";

export interface AdminResumeTranslation {
  locale: Locale;
  title: string;
  description: string;
  pdfKey: string | null;
}

export interface AdminResume {
  translations: AdminResumeTranslation[];
  statuses: Record<Locale, PresenceStatus>;
}

export async function getAdminResume(db: Db): Promise<AdminResume> {
  const translations = await db
    .select({
      locale: resumeTranslations.locale,
      title: resumeTranslations.title,
      description: resumeTranslations.description,
      pdfKey: resumeTranslations.pdfKey,
    })
    .from(resumeTranslations)
    .where(eq(resumeTranslations.resumeId, 1))
    .orderBy(asc(resumeTranslations.id));
  return { translations, statuses: presenceStatuses(translations.map((t) => t.locale)) };
}

const translationSchema = z.object({
  locale: localeField,
  title: requiredText("a title", 120),
  description: optionalText(500),
});

/** Title, description and optional PDF for one locale. No new file keeps the current PDF. */
export async function saveResumeTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { locale, title, description } = parsed.data;
  const upload = await storeUpload(storage, fd.get("pdf"), "pdf");
  if (!upload.ok) return fail(fd, { pdf: upload.error });
  const set =
    upload.key === null ? { title, description } : { title, description, pdfKey: upload.key };
  await db.batch([
    db.insert(resume).values({ id: 1, updatedAt: now }).onConflictDoNothing(),
    db
      .insert(resumeTranslations)
      .values({ resumeId: 1, locale, title, description, pdfKey: upload.key })
      .onConflictDoUpdate({
        target: [resumeTranslations.resumeId, resumeTranslations.locale],
        set,
      }),
    db.update(resume).set({ updatedAt: now }).where(eq(resume.id, 1)),
  ]);
  return { ok: true };
}

const removePdfSchema = z.object({ locale: localeField });

/** Clears the locale's PDF link; the stored file stays (content-addressed keys may be shared). */
export async function removeResumePdf(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removePdfSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  await db.batch([
    db
      .update(resumeTranslations)
      .set({ pdfKey: null })
      .where(eq(resumeTranslations.locale, parsed.data.locale)),
    db.update(resume).set({ updatedAt: now }).where(eq(resume.id, 1)),
  ]);
  return { ok: true };
}
