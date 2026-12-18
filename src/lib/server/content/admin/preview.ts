import { and, asc, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { PostArticleData, ProjectArticleData } from "../../../public/articles";
import type { Db } from "../../db/client";
import {
  postTags,
  postTranslations,
  posts,
  projectImages,
  projectTags,
  projectTranslations,
  projects,
  tagTranslations,
} from "../../db/schema";
import { isWebUrl } from "../public";
import { displayState, effectiveDate } from "../publishing";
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
  /** What the public article component renders; exactly one of these is set. */
  project: ProjectArticleData | null;
  post: PostArticleData | null;
}

/** One translation regardless of its state, for the admin preview page. */
export async function loadPreview(
  db: Db,
  a: { type: PreviewType; id: number; locale: Locale; now: Date },
): Promise<PreviewContent | null> {
  if (a.type === "project") {
    const [row] = await db
      .select({ project: projects, translation: projectTranslations })
      .from(projectTranslations)
      .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
      .where(
        and(eq(projectTranslations.projectId, a.id), eq(projectTranslations.locale, a.locale)),
      );
    if (!row) return null;
    const { project: p, translation: t } = row;
    const [images, tags] = await Promise.all([
      db
        .select({ key: projectImages.key, alt: projectImages.alt })
        .from(projectImages)
        .where(eq(projectImages.projectId, p.id))
        .orderBy(asc(projectImages.position), asc(projectImages.id)),
      db
        .select({ slug: tagTranslations.slug, name: tagTranslations.name })
        .from(projectTags)
        .innerJoin(
          tagTranslations,
          and(eq(tagTranslations.tagId, projectTags.tagId), eq(tagTranslations.locale, a.locale)),
        )
        .where(eq(projectTags.projectId, p.id))
        .orderBy(asc(tagTranslations.name)),
    ]);
    return {
      type: a.type,
      id: a.id,
      locale: a.locale,
      title: t.title,
      slug: t.slug,
      lead: t.summary,
      bodyHtml: t.bodyHtml,
      status: displayState(t, a.now),
      project: {
        title: t.title,
        summary: t.summary,
        bodyHtml: t.bodyHtml,
        role: p.role,
        startedOn: p.startedOn,
        endedOn: p.endedOn,
        liveUrl: p.liveUrl && isWebUrl(p.liveUrl) ? p.liveUrl : null,
        sourceUrl: p.sourceUrl && isWebUrl(p.sourceUrl) ? p.sourceUrl : null,
        coverKey: p.coverKey,
        images,
        tags,
      },
      post: null,
    };
  }
  const [row] = await db
    .select({ post: posts, translation: postTranslations })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(and(eq(postTranslations.postId, a.id), eq(postTranslations.locale, a.locale)));
  if (!row) return null;
  const { post: p, translation: t } = row;
  const tags = await db
    .select({ slug: tagTranslations.slug, name: tagTranslations.name })
    .from(postTags)
    .innerJoin(
      tagTranslations,
      and(eq(tagTranslations.tagId, postTags.tagId), eq(tagTranslations.locale, a.locale)),
    )
    .where(eq(postTags.postId, p.id))
    .orderBy(asc(tagTranslations.name));
  return {
    type: a.type,
    id: a.id,
    locale: a.locale,
    title: t.title,
    slug: t.slug,
    lead: t.excerpt,
    bodyHtml: t.bodyHtml,
    status: displayState(t, a.now),
    project: null,
    post: {
      title: t.title,
      excerpt: t.excerpt,
      bodyHtml: t.bodyHtml,
      date: effectiveDate(t),
      updatedAt: t.updatedAt,
      coverKey: p.coverKey,
      tags,
    },
  };
}
