import { z } from "astro/zod";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { slugify, uniqueSlug } from "../../../content/slug";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { postTags, projectTags, tags, tagTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  idField,
  LANGUAGE_NAMES,
  localeField,
  MISSING_RECORD,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminTag {
  id: number;
  names: Partial<Record<Locale, string>>;
  statuses: Record<Locale, PresenceStatus>;
  projectCount: number;
  postCount: number;
}

/** Every tag, ordered by English name, with how many projects and posts use it. */
export async function listAdminTags(db: Db): Promise<AdminTag[]> {
  const rows = await db.select().from(tags).orderBy(asc(tags.id));
  const names = await db.select().from(tagTranslations);
  const projectUse = await db
    .select({ tagId: projectTags.tagId, n: sql<number>`count(*)` })
    .from(projectTags)
    .groupBy(projectTags.tagId);
  const postUse = await db
    .select({ tagId: postTags.tagId, n: sql<number>`count(*)` })
    .from(postTags)
    .groupBy(postTags.tagId);
  const list = rows.map((tag) => {
    const own = names.filter((n) => n.tagId === tag.id);
    return {
      id: tag.id,
      names: Object.fromEntries(own.map((n) => [n.locale, n.name])) as Partial<
        Record<Locale, string>
      >,
      statuses: presenceStatuses(own.map((n) => n.locale)),
      projectCount: projectUse.find((u) => u.tagId === tag.id)?.n ?? 0,
      postCount: postUse.find((u) => u.tagId === tag.id)?.n ?? 0,
    };
  });
  return list.sort((a, b) => (a.names.en ?? "").localeCompare(b.names.en ?? ""));
}

/** Tags for pickers: id plus the English name (every tag has one). */
export async function listTagChoices(db: Db): Promise<{ id: number; name: string }[]> {
  const rows = await listAdminTags(db);
  return rows.map((t) => ({ id: t.id, name: t.names.en ?? `Tag ${t.id}` }));
}

function slugTaken(db: Db, locale: Locale, exceptTagId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(tagTranslations.locale, locale),
      eq(tagTranslations.slug, slug),
      exceptTagId === null ? undefined : ne(tagTranslations.tagId, exceptTagId),
    );
    const rows = await db.select({ id: tagTranslations.id }).from(tagTranslations).where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ name: requiredText("a tag name", 40) });

/** New tag named in English; the slug comes from the name. */
export async function createTag(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const slug = await uniqueSlug(slugify(parsed.data.name), slugTaken(db, "en", null));
  await db.batch([
    db.insert(tags).values({ createdAt: now }),
    db.insert(tagTranslations).values({
      tagId: sql`last_insert_rowid()`,
      locale: "en",
      name: parsed.data.name,
      slug,
    }),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  name: requiredText("a tag name", 40),
});

/** Names the tag in one locale. The slug follows the name; a clash in that locale is an error. */
export async function saveTagTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, name } = parsed.data;
  const [tag] = await db.select({ id: tags.id }).from(tags).where(eq(tags.id, id));
  if (!tag) return fail(fd, { form: MISSING_RECORD });
  const [stored] = await db
    .select({ name: tagTranslations.name, slug: tagTranslations.slug })
    .from(tagTranslations)
    .where(and(eq(tagTranslations.tagId, id), eq(tagTranslations.locale, locale)));
  // Re-saving an unchanged name keeps its slug (an auto-numbered "design-2" would otherwise clash).
  const unchanged = stored !== undefined && stored.name === name;
  const slug = unchanged ? stored.slug : slugify(name);
  if (!unchanged && (await slugTaken(db, locale, id)(slug))) {
    return fail(fd, {
      name: `Another tag in ${LANGUAGE_NAMES[locale]} already uses this name.`,
    });
  }
  await db
    .insert(tagTranslations)
    .values({ tagId: id, locale, name, slug })
    .onConflictDoUpdate({
      target: [tagTranslations.tagId, tagTranslations.locale],
      set: { name, slug },
    });
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the tag; links from projects and posts go with it (cascade). */
export async function removeTag(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(tags).where(eq(tags.id, parsed.data.id));
  return { ok: true };
}
