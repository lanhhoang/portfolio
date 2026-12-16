import { and, count, eq, ne } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { contactMessages, postTranslations, projectTranslations } from "../../db/schema";
import { displayState } from "../publishing";

export interface DashboardItem {
  kind: "project" | "post";
  id: number;
  locale: Locale;
  title: string;
  at: Date | null;
}

export interface Dashboard {
  drafts: DashboardItem[];
  scheduled: DashboardItem[];
  unreadMessages: number;
  failedDeliveries: number;
}

/**
 * Drafts (any locale), translations scheduled for later (due ones count as published), and the
 * two message counters. Failed deliveries ignore archived messages.
 */
export async function loadDashboard(db: Db, now: Date): Promise<Dashboard> {
  const projectRows = await db
    .select({
      id: projectTranslations.projectId,
      locale: projectTranslations.locale,
      title: projectTranslations.title,
      state: projectTranslations.state,
      scheduledAt: projectTranslations.scheduledAt,
      publishedAt: projectTranslations.publishedAt,
      updatedAt: projectTranslations.updatedAt,
    })
    .from(projectTranslations)
    .where(ne(projectTranslations.state, "published"));
  const postRows = await db
    .select({
      id: postTranslations.postId,
      locale: postTranslations.locale,
      title: postTranslations.title,
      state: postTranslations.state,
      scheduledAt: postTranslations.scheduledAt,
      publishedAt: postTranslations.publishedAt,
      updatedAt: postTranslations.updatedAt,
    })
    .from(postTranslations)
    .where(ne(postTranslations.state, "published"));
  const all = [
    ...projectRows.map((r) => ({ kind: "project" as const, ...r })),
    ...postRows.map((r) => ({ kind: "post" as const, ...r })),
  ];
  const drafts: DashboardItem[] = [];
  const scheduled: DashboardItem[] = [];
  for (const row of all.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())) {
    const item = {
      kind: row.kind,
      id: row.id,
      locale: row.locale,
      title: row.title,
      at: row.scheduledAt,
    };
    const state = displayState(row, now);
    if (state === "draft") drafts.push({ ...item, at: null });
    else if (state === "scheduled") scheduled.push(item);
  }
  scheduled.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  const [unread] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.readState, "unread"));
  const [failed] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(
      and(eq(contactMessages.deliveryState, "failed"), ne(contactMessages.readState, "archived")),
    );
  return {
    drafts,
    scheduled,
    unreadMessages: unread?.n ?? 0,
    failedDeliveries: failed?.n ?? 0,
  };
}
