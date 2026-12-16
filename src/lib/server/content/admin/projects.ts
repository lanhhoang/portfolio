import { z } from "astro/zod";
import { and, asc, desc, eq, max, ne, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { projectImages, projects, projectTags, projectTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { prepareTranslation } from "./publishable";
import {
  type AdminDeps,
  checkbox,
  directionField,
  endsOnOrAfter,
  existingTagIds,
  fail,
  idField,
  idList,
  intentField,
  localeField,
  MISSING_RECORD,
  neighbor,
  optionalCalendarDate,
  optionalText,
  optionalUrl,
  publishableStatuses,
  requiredText,
  storeUpload,
  swapPositions,
  type TranslationStatus,
  tagIdValues,
} from "./shared";

export interface AdminProjectRow {
  id: number;
  title: string;
  featuredPosition: number | null;
  statuses: Record<Locale, TranslationStatus>;
  updatedAt: Date;
}

export interface AdminProjectTranslation {
  locale: Locale;
  title: string;
  slug: string;
  summary: string;
  bodyMd: string;
  bodyHtml: string;
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface AdminProject {
  id: number;
  role: string | null;
  startedOn: string | null;
  endedOn: string | null;
  liveUrl: string | null;
  sourceUrl: string | null;
  featuredPosition: number | null;
  coverKey: string | null;
  tagIds: number[];
  images: { id: number; key: string; alt: string; position: number }[];
  translations: AdminProjectTranslation[];
  statuses: Record<Locale, TranslationStatus>;
}

const translationColumns = {
  locale: projectTranslations.locale,
  title: projectTranslations.title,
  slug: projectTranslations.slug,
  summary: projectTranslations.summary,
  bodyMd: projectTranslations.bodyMd,
  bodyHtml: projectTranslations.bodyHtml,
  state: projectTranslations.state,
  scheduledAt: projectTranslations.scheduledAt,
  publishedAt: projectTranslations.publishedAt,
  updatedAt: projectTranslations.updatedAt,
};

/** Featured first (by position), then most recently changed. */
export async function listAdminProjects(db: Db, now: Date): Promise<AdminProjectRow[]> {
  const rows = await db
    .select()
    .from(projects)
    .orderBy(
      sql`${projects.featuredPosition} is null`,
      asc(projects.featuredPosition),
      desc(projects.updatedAt),
      desc(projects.id),
    );
  const translations = await db
    .select({ projectId: projectTranslations.projectId, ...translationColumns })
    .from(projectTranslations);
  return rows.map((project) => {
    const own = translations.filter((t) => t.projectId === project.id);
    return {
      id: project.id,
      title: own.find((t) => t.locale === "en")?.title ?? "(untitled)",
      featuredPosition: project.featuredPosition,
      statuses: publishableStatuses(own, now),
      updatedAt: project.updatedAt,
    };
  });
}

export async function getAdminProject(db: Db, id: number, now: Date): Promise<AdminProject | null> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) return null;
  const translations = await db
    .select(translationColumns)
    .from(projectTranslations)
    .where(eq(projectTranslations.projectId, id))
    .orderBy(asc(projectTranslations.id));
  const tagRows = await db
    .select({ tagId: projectTags.tagId })
    .from(projectTags)
    .where(eq(projectTags.projectId, id));
  const images = await db
    .select({
      id: projectImages.id,
      key: projectImages.key,
      alt: projectImages.alt,
      position: projectImages.position,
    })
    .from(projectImages)
    .where(eq(projectImages.projectId, id))
    .orderBy(asc(projectImages.position), asc(projectImages.id));
  return {
    id: project.id,
    role: project.role,
    startedOn: project.startedOn,
    endedOn: project.endedOn,
    liveUrl: project.liveUrl,
    sourceUrl: project.sourceUrl,
    featuredPosition: project.featuredPosition,
    coverKey: project.coverKey,
    tagIds: tagRows.map((r) => r.tagId),
    images,
    translations,
    statuses: publishableStatuses(translations, now),
  };
}

function slugTaken(db: Db, locale: Locale, exceptProjectId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(projectTranslations.locale, locale),
      eq(projectTranslations.slug, slug),
      exceptProjectId === null ? undefined : ne(projectTranslations.projectId, exceptProjectId),
    );
    const rows = await db
      .select({ id: projectTranslations.id })
      .from(projectTranslations)
      .where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ title: requiredText("a title", 200) });

/** New project with an English draft; the slug comes from the title. */
export async function createProject(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ id: number }>> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const translation = await prepareTranslation({
    existing: [],
    input: {
      locale: "en",
      title: parsed.data.title,
      slug: "",
      bodyMd: "",
      intent: "draft",
      scheduledAt: "",
      confirmSlugChange: false,
    },
    isTaken: slugTaken(db, "en", null),
    noun: "project",
    now,
  });
  if (!translation.ok) return fail(fd, translation.errors);
  const [created] = await db.batch([
    db.insert(projects).values({ createdAt: now, updatedAt: now }).returning({ id: projects.id }),
    db.insert(projectTranslations).values({
      projectId: sql`last_insert_rowid()`,
      locale: "en",
      title: parsed.data.title,
      slug: translation.slug,
      state: "draft",
      updatedAt: now,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const featuredField = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || /^\d{1,3}$/.test(v), "Use a whole number, or leave blank.")
  .transform((v) => (v === "" ? null : Number(v)));

const saveSchema = z
  .object({
    id: idField,
    role: optionalText(120),
    startedOn: optionalCalendarDate,
    endedOn: optionalCalendarDate,
    liveUrl: optionalUrl,
    sourceUrl: optionalUrl,
    featuredPosition: featuredField,
    removeCover: checkbox,
  })
  .refine((v) => v.endedOn === "" || v.startedOn === "" || endsOnOrAfter(v.endedOn, v.startedOn), {
    path: ["endedOn"],
    message: "End date must be after the start date.",
  });

/** Shared fields: role, dates, links, featured position, cover and tags. */
export async function saveProject(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return fail(fd, parsed.errors, tagIdValues(fd));
  const { db, storage, now } = deps;
  const input = parsed.data;
  const [project] = await db.select().from(projects).where(eq(projects.id, input.id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const upload = await storeUpload(storage, fd.get("cover"), "image");
  if (!upload.ok) return fail(fd, { cover: upload.error }, tagIdValues(fd));
  const tagIds = await existingTagIds(db, idList(fd, "tagIds"));
  await db.batch([
    db
      .update(projects)
      .set({
        role: input.role || null,
        startedOn: input.startedOn || null,
        endedOn: input.endedOn || null,
        liveUrl: input.liveUrl || null,
        sourceUrl: input.sourceUrl || null,
        featuredPosition: input.featuredPosition,
        coverKey: upload.key ?? (input.removeCover ? null : project.coverKey),
        updatedAt: now,
      })
      .where(eq(projects.id, input.id)),
    db.delete(projectTags).where(eq(projectTags.projectId, input.id)),
    ...tagIds.map((tagId) => db.insert(projectTags).values({ projectId: input.id, tagId })),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  title: requiredText("a title", 200),
  slug: optionalText(120),
  summary: optionalText(500),
  bodyMd: optionalText(200_000),
  intent: intentField,
  scheduledAt: optionalText(40),
  confirmSlugChange: checkbox,
});

/** Creates or updates one translation, applying the intent and the English-first rule. */
export async function saveProjectTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const input = parsed.data;
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, input.id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const existing = await db
    .select(translationColumns)
    .from(projectTranslations)
    .where(eq(projectTranslations.projectId, input.id));
  const prepared = await prepareTranslation({
    existing,
    input,
    isTaken: slugTaken(db, input.locale, input.id),
    noun: "project",
    now,
  });
  if (!prepared.ok) return fail(fd, prepared.errors);
  const columns = {
    title: input.title,
    slug: prepared.slug,
    summary: input.summary,
    bodyMd: input.bodyMd,
    bodyHtml: prepared.bodyHtml,
    state: prepared.state,
    scheduledAt: prepared.scheduledAt,
    publishedAt: prepared.publishedAt,
    updatedAt: now,
  };
  await db.batch([
    db
      .insert(projectTranslations)
      .values({ projectId: input.id, locale: input.locale, ...columns })
      .onConflictDoUpdate({
        target: [projectTranslations.projectId, projectTranslations.locale],
        set: columns,
      }),
    db.update(projects).set({ updatedAt: now }).where(eq(projects.id, input.id)),
  ]);
  return { ok: true };
}

const removeTranslationSchema = z.object({ id: idField, locale: localeField });

/** Deletes a French or Vietnamese translation. English goes only with the whole project. */
export async function removeProjectTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, locale } = parsed.data;
  if (locale === "en") {
    return fail(fd, { form: "English is required. Delete the whole project instead." });
  }
  await deps.db.batch([
    deps.db
      .delete(projectTranslations)
      .where(and(eq(projectTranslations.projectId, id), eq(projectTranslations.locale, locale))),
    deps.db.update(projects).set({ updatedAt: deps.now }).where(eq(projects.id, id)),
  ]);
  return { ok: true };
}

const addImageSchema = z.object({ id: idField, alt: optionalText(300) });

/** Appends a gallery image (validated upload) at the end. */
export async function addProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(addImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { id, alt } = parsed.data;
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const entry = fd.get("image");
  if (!(entry instanceof File) || entry.size === 0) {
    return fail(fd, { image: "Choose a file to upload." });
  }
  const upload = await storeUpload(storage, entry, "image");
  if (!upload.ok) return fail(fd, { image: upload.error });
  const [last] = await db
    .select({ position: max(projectImages.position) })
    .from(projectImages)
    .where(eq(projectImages.projectId, id));
  await db.batch([
    db.insert(projectImages).values({
      projectId: id,
      key: upload.key ?? "",
      alt,
      position: (last?.position ?? -1) + 1,
    }),
    db.update(projects).set({ updatedAt: now }).where(eq(projects.id, id)),
  ]);
  return { ok: true };
}

const saveImageSchema = z.object({ imageId: idField, alt: optionalText(300) });

export async function saveProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const updated = await deps.db
    .update(projectImages)
    .set({ alt: parsed.data.alt })
    .where(eq(projectImages.id, parsed.data.imageId))
    .returning({ id: projectImages.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

const moveImageSchema = z.object({ imageId: idField, direction: directionField });

/** Swaps the image with its neighbour; a move past either end is a no-op. */
export async function moveProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(moveImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [image] = await db
    .select()
    .from(projectImages)
    .where(eq(projectImages.id, parsed.data.imageId));
  if (!image) return fail(fd, { form: MISSING_RECORD });
  const siblings = await db
    .select({ id: projectImages.id, position: projectImages.position })
    .from(projectImages)
    .where(eq(projectImages.projectId, image.projectId));
  const pair = neighbor(siblings, image.id, parsed.data.direction);
  if (pair === null) return { ok: true };
  await swapPositions(
    db,
    pair,
    (imageId, position) =>
      db.update(projectImages).set({ position }).where(eq(projectImages.id, imageId)),
    siblings,
  );
  return { ok: true };
}

const removeImageSchema = z.object({ imageId: idField });

/** Removes the gallery row. The stored file stays (keys are content-addressed and may be shared). */
export async function removeProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(projectImages).where(eq(projectImages.id, parsed.data.imageId));
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the project with its translations, images and tag links (cascade). */
export async function removeProject(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(projects).where(eq(projects.id, parsed.data.id));
  return { ok: true };
}
