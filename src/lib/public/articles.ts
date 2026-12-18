import type { TagRef } from "../server/content/public";

/** What a project article needs. Public pages pass a ProjectDetail; the admin preview passes less. */
export interface ProjectArticleData {
  title: string;
  summary: string;
  bodyHtml: string;
  role?: string | null;
  startedOn?: string | null;
  endedOn?: string | null;
  liveUrl?: string | null;
  sourceUrl?: string | null;
  coverKey?: string | null;
  images?: { key: string; alt: string }[];
  tags?: TagRef[];
}

/** What a post article needs. A draft previewed in admin has no date yet. */
export interface PostArticleData {
  title: string;
  excerpt: string;
  bodyHtml: string;
  date?: Date | null;
  updatedAt?: Date | null;
  coverKey?: string | null;
  tags?: TagRef[];
}
