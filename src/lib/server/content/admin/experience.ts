import { z } from "astro/zod";
import { asc, eq, max, sql } from "drizzle-orm";
import { renderMarkdown } from "../../../content/markdown";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { experiences, experienceTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  calendarDate,
  fail,
  idField,
  localeField,
  MISSING_RECORD,
  moveByPosition,
  optionalCalendarDate,
  optionalText,
  optionalUrl,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminExperienceRow {
  id: number;
  organization: string;
  role: string | null;
  startedOn: string;
  endedOn: string | null;
  statuses: Record<Locale, PresenceStatus>;
}

export interface AdminExperience {
  id: number;
  organization: string;
  organizationUrl: string | null;
  location: string;
  startedOn: string;
  endedOn: string | null;
  translations: { locale: Locale; role: string; summaryMd: string }[];
  statuses: Record<Locale, PresenceStatus>;
}

/** In position order, titled by the English role. */
export async function listAdminExperience(db: Db): Promise<AdminExperienceRow[]> {
  const rows = await db
    .select()
    .from(experiences)
    .orderBy(asc(experiences.position), asc(experiences.id));
  const translations = await db
    .select({
      experienceId: experienceTranslations.experienceId,
      locale: experienceTranslations.locale,
      role: experienceTranslations.role,
    })
    .from(experienceTranslations);
  return rows.map((row) => {
    const own = translations.filter((t) => t.experienceId === row.id);
    return {
      id: row.id,
      organization: row.organization,
      role: own.find((t) => t.locale === "en")?.role ?? null,
      startedOn: row.startedOn,
      endedOn: row.endedOn,
      statuses: presenceStatuses(own.map((t) => t.locale)),
    };
  });
}

export async function getAdminExperience(db: Db, id: number): Promise<AdminExperience | null> {
  const [row] = await db.select().from(experiences).where(eq(experiences.id, id));
  if (!row) return null;
  const translations = await db
    .select({
      locale: experienceTranslations.locale,
      role: experienceTranslations.role,
      summaryMd: experienceTranslations.summaryMd,
    })
    .from(experienceTranslations)
    .where(eq(experienceTranslations.experienceId, id))
    .orderBy(asc(experienceTranslations.id));
  return {
    id: row.id,
    organization: row.organization,
    organizationUrl: row.organizationUrl,
    location: row.location,
    startedOn: row.startedOn,
    endedOn: row.endedOn,
    translations,
    statuses: presenceStatuses(translations.map((t) => t.locale)),
  };
}

const createSchema = z.object({
  organization: requiredText("an organization", 160),
  role: requiredText("a role", 160),
  startedOn: calendarDate,
});

/** New experience at the end of the list, with its English role. */
export async function createExperience(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ id: number }>> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [last] = await db.select({ position: max(experiences.position) }).from(experiences);
  const [created] = await db.batch([
    db
      .insert(experiences)
      .values({
        organization: parsed.data.organization,
        startedOn: parsed.data.startedOn,
        position: (last?.position ?? -1) + 1,
      })
      .returning({ id: experiences.id }),
    db.insert(experienceTranslations).values({
      experienceId: sql`last_insert_rowid()`,
      locale: "en",
      role: parsed.data.role,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const saveSchema = z
  .object({
    id: idField,
    organization: requiredText("an organization", 160),
    organizationUrl: optionalUrl,
    location: optionalText(120),
    startedOn: calendarDate,
    endedOn: optionalCalendarDate,
  })
  .refine((v) => v.endedOn === "" || v.endedOn.padEnd(10, "-99") >= v.startedOn.padEnd(10, "-00"), {
    path: ["endedOn"],
    message: "End date must be after the start date.",
  });

/** Shared fields. A blank end date means the role is current. */
export async function saveExperience(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, ...input } = parsed.data;
  const updated = await deps.db
    .update(experiences)
    .set({
      organization: input.organization,
      organizationUrl: input.organizationUrl || null,
      location: input.location,
      startedOn: input.startedOn,
      endedOn: input.endedOn || null,
    })
    .where(eq(experiences.id, id))
    .returning({ id: experiences.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  role: requiredText("a role", 160),
  summaryMd: optionalText(20_000),
});

export async function saveExperienceTranslation(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, role, summaryMd } = parsed.data;
  const [row] = await db
    .select({ id: experiences.id })
    .from(experiences)
    .where(eq(experiences.id, id));
  if (!row) return fail(fd, { form: MISSING_RECORD });
  const columns = { role, summaryMd, summaryHtml: renderMarkdown(summaryMd) };
  await db
    .insert(experienceTranslations)
    .values({ experienceId: id, locale, ...columns })
    .onConflictDoUpdate({
      target: [experienceTranslations.experienceId, experienceTranslations.locale],
      set: columns,
    });
  return { ok: true };
}

export function moveExperience(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(experiences).where(eq(experiences.id, id));
      return row
        ? db.select({ id: experiences.id, position: experiences.position }).from(experiences)
        : [];
    },
    write: (id, position) => db.update(experiences).set({ position }).where(eq(experiences.id, id)),
  });
}

const removeSchema = z.object({ id: idField });

/** Deletes the experience with its translations (cascade). */
export async function removeExperience(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(experiences).where(eq(experiences.id, parsed.data.id));
  return { ok: true };
}
