import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { Locale } from "../../src/lib/i18n/locales";
import type { Db } from "../../src/lib/server/db/client";
import { createDb } from "../../src/lib/server/node/db";
import {
  experiences,
  experienceTranslations,
  type PublicationState,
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
  tags,
  tagTranslations,
} from "../../src/lib/server/db/schema";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Fixed clock for fixtures: 2026-06-01T12:00:00Z. */
export const T0 = new Date("2026-06-01T12:00:00Z");
/** T0 shifted by whole days (negative = earlier). */
export function days(n: number, from: Date = T0): Date {
  return new Date(from.getTime() + n * 24 * 60 * 60 * 1000);
}

/** Fresh in-memory database with every migration applied. */
export async function createTestDb(): Promise<Db> {
  const db = createDb(":memory:");
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

export interface TranslationFixture {
  locale: Locale;
  title: string;
  slug?: string; // default: title lowercased, non [a-z0-9] runs → "-"
  state?: PublicationState; // default "draft"
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  bodyMd?: string;
  bodyHtml?: string; // default `<p>${bodyMd}</p>` when bodyMd is set, else ""
}
export interface ProjectFixture {
  role?: string | null;
  startedOn?: string | null;
  endedOn?: string | null;
  liveUrl?: string | null;
  sourceUrl?: string | null;
  featuredPosition?: number | null;
  coverKey?: string | null;
  translations: (TranslationFixture & { summary?: string })[];
  tagIds?: number[];
  images?: { key: string; alt?: string }[];
}
export interface PostFixture {
  coverKey?: string | null;
  translations: (TranslationFixture & { excerpt?: string })[];
  tagIds?: number[];
}

function slugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
function translationValues(t: TranslationFixture) {
  return {
    locale: t.locale,
    title: t.title,
    slug: t.slug ?? slugOf(t.title),
    state: t.state ?? "draft",
    scheduledAt: t.scheduledAt ?? null,
    publishedAt: t.publishedAt ?? null,
    bodyMd: t.bodyMd ?? "",
    bodyHtml: t.bodyHtml ?? (t.bodyMd ? `<p>${t.bodyMd}</p>` : ""),
    updatedAt: T0,
  };
}

/** Inserts a project with its translations, tags and images; returns the project id. */
export async function makeProject(db: Db, f: ProjectFixture): Promise<number> {
  const [row] = await db
    .insert(projects)
    .values({
      role: f.role ?? null,
      startedOn: f.startedOn ?? null,
      endedOn: f.endedOn ?? null,
      liveUrl: f.liveUrl ?? null,
      sourceUrl: f.sourceUrl ?? null,
      featuredPosition: f.featuredPosition ?? null,
      coverKey: f.coverKey ?? null,
      createdAt: T0,
      updatedAt: T0,
    })
    .returning({ id: projects.id });
  for (const t of f.translations) {
    await db.insert(projectTranslations).values({
      projectId: row.id,
      summary: t.summary ?? "",
      ...translationValues(t),
    });
  }
  for (const tagId of f.tagIds ?? []) {
    await db.insert(projectTags).values({ projectId: row.id, tagId });
  }
  for (const [position, image] of (f.images ?? []).entries()) {
    await db.insert(projectImages).values({
      projectId: row.id,
      key: image.key,
      alt: image.alt ?? "",
      position,
    });
  }
  return row.id;
}

/** Inserts a post with its translations and tags; returns the post id. */
export async function makePost(db: Db, f: PostFixture): Promise<number> {
  const [row] = await db
    .insert(posts)
    .values({ coverKey: f.coverKey ?? null, createdAt: T0, updatedAt: T0 })
    .returning({ id: posts.id });
  for (const t of f.translations) {
    await db.insert(postTranslations).values({
      postId: row.id,
      excerpt: t.excerpt ?? "",
      ...translationValues(t),
    });
  }
  for (const tagId of f.tagIds ?? []) {
    await db.insert(postTags).values({ postId: row.id, tagId });
  }
  return row.id;
}

/** Inserts a tag with one translation per entry; slug defaults from name. Returns the tag id. */
export async function makeTag(
  db: Db,
  translations: { locale: Locale; name: string; slug?: string }[],
): Promise<number> {
  const [row] = await db.insert(tags).values({ createdAt: T0 }).returning({ id: tags.id });
  for (const t of translations) {
    await db.insert(tagTranslations).values({
      tagId: row.id,
      locale: t.locale,
      name: t.name,
      slug: t.slug ?? slugOf(t.name),
    });
  }
  return row.id;
}

export interface ProfileFixture {
  email?: string | null;
  links?: { label: string; url: string }[];
  portraitKey?: string | null;
  translations: {
    locale: Locale;
    displayName: string;
    headline: string;
    intro?: string;
    bioHtml?: string;
    availability?: string;
  }[];
}
/** Inserts the singleton profile row (id 1) and its translations; call once per test db. */
export async function makeProfile(db: Db, f: ProfileFixture): Promise<void> {
  await db.insert(profile).values({
    id: 1,
    email: f.email ?? null,
    links: JSON.stringify(f.links ?? []),
    portraitKey: f.portraitKey ?? null,
    updatedAt: T0,
  });
  for (const t of f.translations) {
    await db.insert(profileTranslations).values({
      profileId: 1,
      locale: t.locale,
      displayName: t.displayName,
      headline: t.headline,
      intro: t.intro ?? "",
      bioMd: "",
      bioHtml: t.bioHtml ?? "",
      availability: t.availability ?? "",
    });
  }
}

export interface ExperienceFixture {
  organization: string;
  organizationUrl?: string | null;
  location?: string;
  startedOn: string;
  endedOn?: string | null;
  position?: number; // default 0
  translations: { locale: Locale; role: string; summaryHtml?: string }[];
}
/** Inserts an experience with its translations; returns the experience id. */
export async function makeExperience(db: Db, f: ExperienceFixture): Promise<number> {
  const [row] = await db
    .insert(experiences)
    .values({
      organization: f.organization,
      organizationUrl: f.organizationUrl ?? null,
      location: f.location ?? "",
      startedOn: f.startedOn,
      endedOn: f.endedOn ?? null,
      position: f.position ?? 0,
    })
    .returning({ id: experiences.id });
  for (const t of f.translations) {
    await db.insert(experienceTranslations).values({
      experienceId: row.id,
      locale: t.locale,
      role: t.role,
      summaryMd: "",
      summaryHtml: t.summaryHtml ?? "",
    });
  }
  return row.id;
}

export interface SkillGroupFixture {
  position: number;
  translations: { locale: Locale; name: string }[];
  skills: string[]; // stored with position = index
}
/** Inserts a skill group, its translations and skills; returns the group id. */
export async function makeSkillGroup(db: Db, f: SkillGroupFixture): Promise<number> {
  const [row] = await db
    .insert(skillGroups)
    .values({ position: f.position })
    .returning({ id: skillGroups.id });
  for (const t of f.translations) {
    await db
      .insert(skillGroupTranslations)
      .values({ skillGroupId: row.id, locale: t.locale, name: t.name });
  }
  for (const [position, name] of f.skills.entries()) {
    await db.insert(skills).values({ skillGroupId: row.id, name, position });
  }
  return row.id;
}

export interface ResumeFixture {
  updatedAt?: Date; // default T0
  translations: {
    locale: Locale;
    title: string;
    description?: string;
    pdfKey?: string | null;
  }[];
}
/** Inserts the singleton résumé row (id 1) and its translations. */
export async function makeResume(db: Db, f: ResumeFixture): Promise<void> {
  await db.insert(resume).values({ id: 1, updatedAt: f.updatedAt ?? T0 });
  for (const t of f.translations) {
    await db.insert(resumeTranslations).values({
      resumeId: 1,
      locale: t.locale,
      title: t.title,
      description: t.description ?? "",
      pdfKey: t.pdfKey ?? null,
    });
  }
}
