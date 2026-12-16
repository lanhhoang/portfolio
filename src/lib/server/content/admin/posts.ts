import { z } from "astro/zod";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { posts, postTags, postTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { prepareTranslation } from "./publishable";
import {
  type AdminDeps,
  checkbox,
  existingTagIds,
  fail,
  idField,
  idList,
  intentField,
  localeField,
  MISSING_RECORD,
  optionalText,
  publishableStatuses,
  requiredText,
  storeUpload,
  type TranslationStatus,
  tagIdValues,
} from "./shared";

export interface AdminPostRow {
  id: number;
  title: string;
  statuses: Record<Locale, TranslationStatus>;
  updatedAt: Date;
}

export interface AdminPostTranslation {
  locale: Locale;
  title: string;
  slug: string;
  excerpt: string;
  bodyMd: string;
  bodyHtml: string;
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface AdminPost {
  id: number;
  coverKey: string | null;
  tagIds: number[];
  translations: AdminPostTranslation[];
  statuses: Record<Locale, TranslationStatus>;
}

const translationColumns = {
  locale: postTranslations.locale,
  title: postTranslations.title,
  slug: postTranslations.slug,
  excerpt: postTranslations.excerpt,
  bodyMd: postTranslations.bodyMd,
  bodyHtml: postTranslations.bodyHtml,
  state: postTranslations.state,
  scheduledAt: postTranslations.scheduledAt,
  publishedAt: postTranslations.publishedAt,
  updatedAt: postTranslations.updatedAt,
};

/** Every post, most recently changed first, titled by its English translation. */
export async function listAdminPosts(db: Db, now: Date): Promise<AdminPostRow[]> {
  const rows = await db.select().from(posts).orderBy(desc(posts.updatedAt), desc(posts.id));
  const translations = await db
    .select({ postId: postTranslations.postId, ...translationColumns })
    .from(postTranslations);
  return rows.map((post) => {
    const own = translations.filter((t) => t.postId === post.id);
    return {
      id: post.id,
      title: own.find((t) => t.locale === "en")?.title ?? "(untitled)",
      statuses: publishableStatuses(own, now),
      updatedAt: post.updatedAt,
    };
  });
}

export async function getAdminPost(db: Db, id: number, now: Date): Promise<AdminPost | null> {
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  if (!post) return null;
  const translations = await db
    .select(translationColumns)
    .from(postTranslations)
    .where(eq(postTranslations.postId, id))
    .orderBy(asc(postTranslations.id));
  const tagRows = await db
    .select({ tagId: postTags.tagId })
    .from(postTags)
    .where(eq(postTags.postId, id));
  return {
    id: post.id,
    coverKey: post.coverKey,
    tagIds: tagRows.map((r) => r.tagId),
    translations,
    statuses: publishableStatuses(translations, now),
  };
}

function slugTaken(db: Db, locale: Locale, exceptPostId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(postTranslations.locale, locale),
      eq(postTranslations.slug, slug),
      exceptPostId === null ? undefined : ne(postTranslations.postId, exceptPostId),
    );
    const rows = await db.select({ id: postTranslations.id }).from(postTranslations).where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ title: requiredText("a title", 200) });

/** New post with an English draft; the slug comes from the title. */
export async function createPost(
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
    noun: "post",
    now,
  });
  if (!translation.ok) return fail(fd, translation.errors);
  const [created] = await db.batch([
    db.insert(posts).values({ createdAt: now, updatedAt: now }).returning({ id: posts.id }),
    db.insert(postTranslations).values({
      postId: sql`last_insert_rowid()`,
      locale: "en",
      title: parsed.data.title,
      slug: translation.slug,
      state: "draft",
      updatedAt: now,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const saveSchema = z.object({ id: idField, removeCover: checkbox });

/** Shared fields: cover image (upload or remove) and tags. */
export async function savePost(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { id, removeCover } = parsed.data;
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  if (!post) return fail(fd, { form: MISSING_RECORD });
  const upload = await storeUpload(storage, fd.get("cover"), "image");
  if (!upload.ok) return fail(fd, { cover: upload.error }, tagIdValues(fd));
  const coverKey = upload.key ?? (removeCover ? null : post.coverKey);
  const tagIds = await existingTagIds(db, idList(fd, "tagIds"));
  await db.batch([
    db.update(posts).set({ coverKey, updatedAt: now }).where(eq(posts.id, id)),
    db.delete(postTags).where(eq(postTags.postId, id)),
    ...tagIds.map((tagId) => db.insert(postTags).values({ postId: id, tagId })),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  title: requiredText("a title", 200),
  slug: optionalText(120),
  excerpt: optionalText(500),
  bodyMd: optionalText(200_000),
  intent: intentField,
  scheduledAt: optionalText(40),
  confirmSlugChange: checkbox,
});

/** Creates or updates one translation, applying the intent and the English-first rule. */
export async function savePostTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const input = parsed.data;
  const [post] = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, input.id));
  if (!post) return fail(fd, { form: MISSING_RECORD });
  const existing = await db
    .select(translationColumns)
    .from(postTranslations)
    .where(eq(postTranslations.postId, input.id));
  const prepared = await prepareTranslation({
    existing,
    input,
    isTaken: slugTaken(db, input.locale, input.id),
    noun: "post",
    now,
  });
  if (!prepared.ok) return fail(fd, prepared.errors);
  const columns = {
    title: input.title,
    slug: prepared.slug,
    excerpt: input.excerpt,
    bodyMd: input.bodyMd,
    bodyHtml: prepared.bodyHtml,
    state: prepared.state,
    scheduledAt: prepared.scheduledAt,
    publishedAt: prepared.publishedAt,
    updatedAt: now,
  };
  await db.batch([
    db
      .insert(postTranslations)
      .values({ postId: input.id, locale: input.locale, ...columns })
      .onConflictDoUpdate({
        target: [postTranslations.postId, postTranslations.locale],
        set: columns,
      }),
    db.update(posts).set({ updatedAt: now }).where(eq(posts.id, input.id)),
  ]);
  return { ok: true };
}

const removeTranslationSchema = z.object({ id: idField, locale: localeField });

/** Deletes a French or Vietnamese translation. English goes only with the whole post. */
export async function removePostTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, locale } = parsed.data;
  if (locale === "en") {
    return fail(fd, { form: "English is required. Delete the whole post instead." });
  }
  await deps.db.batch([
    deps.db
      .delete(postTranslations)
      .where(and(eq(postTranslations.postId, id), eq(postTranslations.locale, locale))),
    deps.db.update(posts).set({ updatedAt: deps.now }).where(eq(posts.id, id)),
  ]);
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the post, its translations and tag links (cascade). Uploaded files stay in storage. */
export async function removePost(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(posts).where(eq(posts.id, parsed.data.id));
  return { ok: true };
}
