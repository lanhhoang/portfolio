import { and, asc, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { LOCALES, type Locale } from "../../i18n/locales";
import type { Db } from "../db/client";
import {
  experiences,
  experienceTranslations,
  posts,
  postTags,
  postTranslations,
  profile,
  profileTranslations,
  projectImages,
  projects,
  projectTags,
  projectTranslations,
  resume,
  resumeTranslations,
  skillGroups,
  skillGroupTranslations,
  skills,
  tagTranslations,
} from "../db/schema";
import { effectiveDate, publicWhere } from "./publishing";

export interface Alternate {
  locale: Locale;
  slug: string;
}
export interface TagRef {
  slug: string;
  name: string;
}
export interface ProjectCard {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverKey: string | null;
  role: string | null;
  startedOn: string | null;
  endedOn: string | null;
  featured: boolean;
  date: Date;
  tags: TagRef[];
}
export interface ProjectDetail extends ProjectCard {
  bodyHtml: string;
  liveUrl: string | null;
  sourceUrl: string | null;
  images: { key: string; alt: string }[];
  alternates: Alternate[];
}
export interface PostCard {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverKey: string | null;
  date: Date;
  tags: TagRef[];
}
export interface PostDetail extends PostCard {
  bodyHtml: string;
  updatedAt: Date;
  alternates: Alternate[];
}
export interface ListFilter {
  locale: Locale;
  now: Date;
  q?: string;
  tag?: string;
  limit?: number;
}

const SEARCH_MAX = 100;

/** `%term%` with LIKE wildcards and the escape character escaped; null for a blank query. */
export function likePattern(q: string | undefined): string | null {
  const term = (q ?? "").trim().slice(0, SEARCH_MAX);
  if (term === "") return null;
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function searchWhere(pattern: string, columns: AnySQLiteColumn[]): SQL {
  return or(...columns.map((column) => sql`${column} like ${pattern} escape '\\'`)) as SQL;
}

function byLocaleOrder(a: Alternate, b: Alternate): number {
  return LOCALES.indexOf(a.locale) - LOCALES.indexOf(b.locale);
}

function dateOf(row: {
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
}): Date {
  // Rows reaching here passed publicWhere, so they have an effective date.
  return effectiveDate(row) as Date;
}

// Projects

const effectiveProjectDate = sql`coalesce(${projectTranslations.publishedAt}, ${projectTranslations.scheduledAt})`;

async function projectTagsFor(
  db: Db,
  locale: Locale,
  ids: number[],
): Promise<Map<number, TagRef[]>> {
  const map = new Map<number, TagRef[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      id: projectTags.projectId,
      slug: tagTranslations.slug,
      name: tagTranslations.name,
    })
    .from(projectTags)
    .innerJoin(
      tagTranslations,
      and(eq(tagTranslations.tagId, projectTags.tagId), eq(tagTranslations.locale, locale)),
    )
    .where(inArray(projectTags.projectId, ids))
    .orderBy(asc(tagTranslations.name));
  for (const { id, slug, name } of rows) map.set(id, [...(map.get(id) ?? []), { slug, name }]);
  return map;
}

function tagFilter(
  tag: string | undefined,
  locale: Locale,
  joinTable: typeof projectTags | typeof postTags,
  owner: SQL,
): SQL | undefined {
  if (tag === undefined || tag === "") return undefined;
  // Raw `exists (...)`: drizzle's exists() does not parenthesize a sql`` fragment.
  return sql`exists (select 1 from ${joinTable} inner join ${tagTranslations} on ${tagTranslations.tagId} = ${joinTable.tagId} where ${owner} and ${tagTranslations.locale} = ${locale} and ${tagTranslations.slug} = ${tag})`;
}

export async function listProjects(db: Db, f: ListFilter): Promise<ProjectCard[]> {
  const pattern = likePattern(f.q);
  const query = db
    .select({
      id: projects.id,
      slug: projectTranslations.slug,
      title: projectTranslations.title,
      summary: projectTranslations.summary,
      coverKey: projects.coverKey,
      role: projects.role,
      startedOn: projects.startedOn,
      endedOn: projects.endedOn,
      featuredPosition: projects.featuredPosition,
      state: projectTranslations.state,
      scheduledAt: projectTranslations.scheduledAt,
      publishedAt: projectTranslations.publishedAt,
    })
    .from(projectTranslations)
    .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
    .where(
      and(
        eq(projectTranslations.locale, f.locale),
        publicWhere(projectTranslations, f.now),
        pattern === null
          ? undefined
          : searchWhere(pattern, [
              projectTranslations.title,
              projectTranslations.summary,
              projectTranslations.bodyMd,
            ]),
        tagFilter(f.tag, f.locale, projectTags, sql`${projectTags.projectId} = ${projects.id}`),
      ),
    )
    .orderBy(
      sql`${projects.featuredPosition} is null`,
      asc(projects.featuredPosition),
      desc(effectiveProjectDate),
      desc(projects.id),
    );
  const rows = await (f.limit === undefined ? query : query.limit(f.limit));
  const tagMap = await projectTagsFor(
    db,
    f.locale,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    summary: r.summary,
    coverKey: r.coverKey,
    role: r.role,
    startedOn: r.startedOn,
    endedOn: r.endedOn,
    featured: r.featuredPosition !== null,
    date: dateOf(r),
    tags: tagMap.get(r.id) ?? [],
  }));
}

export async function getProject(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<ProjectDetail | null> {
  const [row] = await db
    .select({ project: projects, translation: projectTranslations })
    .from(projectTranslations)
    .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
    .where(
      and(
        eq(projectTranslations.locale, a.locale),
        eq(projectTranslations.slug, a.slug),
        publicWhere(projectTranslations, a.now),
      ),
    );
  if (!row) return null;
  const { project: p, translation: t } = row;
  const [tagMap, images, alternates] = await Promise.all([
    projectTagsFor(db, a.locale, [p.id]),
    db
      .select({ key: projectImages.key, alt: projectImages.alt })
      .from(projectImages)
      .where(eq(projectImages.projectId, p.id))
      .orderBy(asc(projectImages.position), asc(projectImages.id)),
    db
      .select({
        locale: projectTranslations.locale,
        slug: projectTranslations.slug,
      })
      .from(projectTranslations)
      .where(and(eq(projectTranslations.projectId, p.id), publicWhere(projectTranslations, a.now))),
  ]);
  return {
    id: p.id,
    slug: t.slug,
    title: t.title,
    summary: t.summary,
    coverKey: p.coverKey,
    role: p.role,
    startedOn: p.startedOn,
    endedOn: p.endedOn,
    featured: p.featuredPosition !== null,
    date: dateOf(t),
    tags: tagMap.get(p.id) ?? [],
    bodyHtml: t.bodyHtml,
    liveUrl: p.liveUrl && isWebUrl(p.liveUrl) ? p.liveUrl : null,
    sourceUrl: p.sourceUrl && isWebUrl(p.sourceUrl) ? p.sourceUrl : null,
    images,
    alternates: alternates.sort(byLocaleOrder),
  };
}

// Posts

const effectivePostDate = sql`coalesce(${postTranslations.publishedAt}, ${postTranslations.scheduledAt})`;

async function postTagsFor(db: Db, locale: Locale, ids: number[]): Promise<Map<number, TagRef[]>> {
  const map = new Map<number, TagRef[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      id: postTags.postId,
      slug: tagTranslations.slug,
      name: tagTranslations.name,
    })
    .from(postTags)
    .innerJoin(
      tagTranslations,
      and(eq(tagTranslations.tagId, postTags.tagId), eq(tagTranslations.locale, locale)),
    )
    .where(inArray(postTags.postId, ids))
    .orderBy(asc(tagTranslations.name));
  for (const { id, slug, name } of rows) map.set(id, [...(map.get(id) ?? []), { slug, name }]);
  return map;
}

export async function listPosts(db: Db, f: ListFilter): Promise<PostCard[]> {
  const pattern = likePattern(f.q);
  const query = db
    .select({
      id: posts.id,
      slug: postTranslations.slug,
      title: postTranslations.title,
      excerpt: postTranslations.excerpt,
      coverKey: posts.coverKey,
      state: postTranslations.state,
      scheduledAt: postTranslations.scheduledAt,
      publishedAt: postTranslations.publishedAt,
    })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(
      and(
        eq(postTranslations.locale, f.locale),
        publicWhere(postTranslations, f.now),
        pattern === null
          ? undefined
          : searchWhere(pattern, [
              postTranslations.title,
              postTranslations.excerpt,
              postTranslations.bodyMd,
            ]),
        tagFilter(f.tag, f.locale, postTags, sql`${postTags.postId} = ${posts.id}`),
      ),
    )
    .orderBy(desc(effectivePostDate), desc(posts.id));
  const rows = await (f.limit === undefined ? query : query.limit(f.limit));
  const tagMap = await postTagsFor(
    db,
    f.locale,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    coverKey: r.coverKey,
    date: dateOf(r),
    tags: tagMap.get(r.id) ?? [],
  }));
}

export async function getPost(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<PostDetail | null> {
  const [row] = await db
    .select({ post: posts, translation: postTranslations })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(
      and(
        eq(postTranslations.locale, a.locale),
        eq(postTranslations.slug, a.slug),
        publicWhere(postTranslations, a.now),
      ),
    );
  if (!row) return null;
  const { post: p, translation: t } = row;
  const [tagMap, alternates] = await Promise.all([
    postTagsFor(db, a.locale, [p.id]),
    db
      .select({ locale: postTranslations.locale, slug: postTranslations.slug })
      .from(postTranslations)
      .where(and(eq(postTranslations.postId, p.id), publicWhere(postTranslations, a.now))),
  ]);
  return {
    id: p.id,
    slug: t.slug,
    title: t.title,
    excerpt: t.excerpt,
    coverKey: p.coverKey,
    date: dateOf(t),
    tags: tagMap.get(p.id) ?? [],
    bodyHtml: t.bodyHtml,
    updatedAt: t.updatedAt,
    alternates: alternates.sort(byLocaleOrder),
  };
}

// Tags

export async function listTags(
  db: Db,
  a: { locale: Locale; now: Date; kind: "project" | "post" },
): Promise<TagRef[]> {
  const columns = { slug: tagTranslations.slug, name: tagTranslations.name };
  const rows =
    a.kind === "project"
      ? await db
          .selectDistinct(columns)
          .from(tagTranslations)
          .innerJoin(projectTags, eq(projectTags.tagId, tagTranslations.tagId))
          .innerJoin(
            projectTranslations,
            and(
              eq(projectTranslations.projectId, projectTags.projectId),
              eq(projectTranslations.locale, a.locale),
            ),
          )
          .where(and(eq(tagTranslations.locale, a.locale), publicWhere(projectTranslations, a.now)))
          .orderBy(asc(tagTranslations.name))
      : await db
          .selectDistinct(columns)
          .from(tagTranslations)
          .innerJoin(postTags, eq(postTags.tagId, tagTranslations.tagId))
          .innerJoin(
            postTranslations,
            and(
              eq(postTranslations.postId, postTags.postId),
              eq(postTranslations.locale, a.locale),
            ),
          )
          .where(and(eq(tagTranslations.locale, a.locale), publicWhere(postTranslations, a.now)))
          .orderBy(asc(tagTranslations.name));
  return rows;
}

// Profile, experience, skills, résumé

/** True for http(s) URLs only; stored links are rechecked with it on read. */
export function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function parseLinks(json: string): { label: string; url: string }[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    // Admin checks links on save; reading checks again so a bad row never becomes a public href.
    return value.filter(
      (l): l is { label: string; url: string } =>
        typeof l?.label === "string" && typeof l?.url === "string" && isWebUrl(l.url),
    );
  } catch {
    return [];
  }
}

export async function getProfile(
  db: Db,
  locale: Locale,
): Promise<{
  email: string | null;
  links: { label: string; url: string }[];
  portraitKey: string | null;
  translation: {
    displayName: string;
    headline: string;
    intro: string;
    bioHtml: string;
    availability: string;
  } | null;
  locales: Locale[];
}> {
  const [[row], translations] = await Promise.all([
    db.select().from(profile).where(eq(profile.id, 1)),
    db.select().from(profileTranslations).where(eq(profileTranslations.profileId, 1)),
  ]);
  const current = translations.find((t) => t.locale === locale);
  return {
    email: row?.email ?? null,
    links: row ? parseLinks(row.links) : [],
    portraitKey: row?.portraitKey ?? null,
    translation: current
      ? {
          displayName: current.displayName,
          headline: current.headline,
          intro: current.intro,
          bioHtml: current.bioHtml,
          availability: current.availability,
        }
      : null,
    locales: LOCALES.filter((l) => translations.some((t) => t.locale === l)),
  };
}

export async function listExperience(
  db: Db,
  locale: Locale,
): Promise<
  {
    id: number;
    organization: string;
    organizationUrl: string | null;
    location: string;
    startedOn: string;
    endedOn: string | null;
    role: string;
    summaryHtml: string;
  }[]
> {
  const rows = await db
    .select({
      id: experiences.id,
      organization: experiences.organization,
      organizationUrl: experiences.organizationUrl,
      location: experiences.location,
      startedOn: experiences.startedOn,
      endedOn: experiences.endedOn,
      role: experienceTranslations.role,
      summaryHtml: experienceTranslations.summaryHtml,
    })
    .from(experiences)
    .innerJoin(
      experienceTranslations,
      and(
        eq(experienceTranslations.experienceId, experiences.id),
        eq(experienceTranslations.locale, locale),
      ),
    )
    .orderBy(asc(experiences.position), asc(experiences.id));
  return rows.map((r) => ({
    ...r,
    organizationUrl: r.organizationUrl && isWebUrl(r.organizationUrl) ? r.organizationUrl : null,
  }));
}

export async function listSkillGroups(
  db: Db,
  locale: Locale,
): Promise<{ id: number; name: string; skills: string[] }[]> {
  const groups = await db
    .select({ id: skillGroups.id, name: skillGroupTranslations.name })
    .from(skillGroups)
    .innerJoin(
      skillGroupTranslations,
      and(
        eq(skillGroupTranslations.skillGroupId, skillGroups.id),
        eq(skillGroupTranslations.locale, locale),
      ),
    )
    .orderBy(asc(skillGroups.position), asc(skillGroups.id));
  if (groups.length === 0) return [];
  const rows = await db
    .select({ groupId: skills.skillGroupId, name: skills.name })
    .from(skills)
    .where(
      inArray(
        skills.skillGroupId,
        groups.map((g) => g.id),
      ),
    )
    .orderBy(asc(skills.position), asc(skills.id));
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    skills: rows.filter((s) => s.groupId === g.id).map((s) => s.name),
  }));
}

export async function getResume(
  db: Db,
  locale: Locale,
): Promise<{
  title: string;
  description: string;
  pdfKey: string | null;
  updatedAt: Date;
} | null> {
  const [row] = await db
    .select({
      title: resumeTranslations.title,
      description: resumeTranslations.description,
      pdfKey: resumeTranslations.pdfKey,
      updatedAt: resume.updatedAt,
    })
    .from(resume)
    .innerJoin(
      resumeTranslations,
      and(eq(resumeTranslations.resumeId, resume.id), eq(resumeTranslations.locale, locale)),
    )
    .where(eq(resume.id, 1));
  return row ?? null;
}

export type PublicKind = "project" | "post";

/** Locales with at least one public project (or post) translation, in LOCALES order. */
export async function listPublicLocales(
  db: Db,
  a: { now: Date; kind: PublicKind },
): Promise<Locale[]> {
  const table = a.kind === "project" ? projectTranslations : postTranslations;
  const rows = await db
    .selectDistinct({ locale: table.locale })
    .from(table)
    .where(publicWhere(table, a.now));
  return LOCALES.filter((l) => rows.some((r) => r.locale === l));
}

export interface PublicDocument {
  id: number;
  alternates: Alternate[]; // public translations only, LOCALES order
  updatedAt: Date; // newest change among the public translations, never before it became public
}

/** One entry per project (or post) with at least one public translation in an `enabled` language. */
export async function listPublicDocuments(
  db: Db,
  a: { now: Date; kind: PublicKind; enabled?: readonly Locale[] },
): Promise<PublicDocument[]> {
  const enabled = a.enabled ?? LOCALES;
  const rows =
    a.kind === "project"
      ? await db
          .select({
            id: projectTranslations.projectId,
            locale: projectTranslations.locale,
            slug: projectTranslations.slug,
            updatedAt: projectTranslations.updatedAt,
            state: projectTranslations.state,
            scheduledAt: projectTranslations.scheduledAt,
            publishedAt: projectTranslations.publishedAt,
          })
          .from(projectTranslations)
          .where(
            and(
              inArray(projectTranslations.locale, enabled),
              publicWhere(projectTranslations, a.now),
            ),
          )
          .orderBy(asc(projectTranslations.projectId))
      : await db
          .select({
            id: postTranslations.postId,
            locale: postTranslations.locale,
            slug: postTranslations.slug,
            updatedAt: postTranslations.updatedAt,
            state: postTranslations.state,
            scheduledAt: postTranslations.scheduledAt,
            publishedAt: postTranslations.publishedAt,
          })
          .from(postTranslations)
          .where(
            and(inArray(postTranslations.locale, enabled), publicWhere(postTranslations, a.now)),
          )
          .orderBy(asc(postTranslations.postId));
  const byId = new Map<number, PublicDocument>();
  for (const r of rows) {
    // A scheduled item saved before it was due changed, for a reader, when it became public.
    const published = effectiveDate(r);
    const changed = published && published > r.updatedAt ? published : r.updatedAt;
    const doc = byId.get(r.id) ?? { id: r.id, alternates: [], updatedAt: changed };
    doc.alternates.push({ locale: r.locale, slug: r.slug });
    if (changed > doc.updatedAt) doc.updatedAt = changed;
    byId.set(r.id, doc);
  }
  return [...byId.values()].map((d) => ({ ...d, alternates: d.alternates.sort(byLocaleOrder) }));
}

/** Locales with a résumé translation, in LOCALES order. */
export async function listResumeLocales(db: Db): Promise<Locale[]> {
  const rows = await db
    .select({ locale: resumeTranslations.locale })
    .from(resumeTranslations)
    .where(eq(resumeTranslations.resumeId, 1));
  return LOCALES.filter((l) => rows.some((r) => r.locale === l));
}

export interface SitemapData {
  profileLocales: Locale[];
  resumeLocales: Locale[];
  projectLocales: Locale[];
  postLocales: Locale[];
  projects: PublicDocument[];
  posts: PublicDocument[];
}

/** Everything the sitemap needs in the `enabled` languages, read through the public predicate. */
export async function getSitemapData(
  db: Db,
  now: Date,
  enabled: readonly Locale[] = LOCALES,
): Promise<SitemapData> {
  const [profileRow, resumeLocales, projectLocales, postLocales, projectDocs, postDocs] =
    await Promise.all([
      getProfile(db, "en"),
      listResumeLocales(db),
      listPublicLocales(db, { now, kind: "project" }),
      listPublicLocales(db, { now, kind: "post" }),
      listPublicDocuments(db, { now, kind: "project", enabled }),
      listPublicDocuments(db, { now, kind: "post", enabled }),
    ]);
  const isEnabled = (l: Locale) => enabled.includes(l);
  return {
    profileLocales: profileRow.locales.filter(isEnabled),
    resumeLocales: resumeLocales.filter(isEnabled),
    projectLocales: projectLocales.filter(isEnabled),
    postLocales: postLocales.filter(isEnabled),
    projects: projectDocs,
    posts: postDocs,
  };
}
