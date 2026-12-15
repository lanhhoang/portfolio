import { and, eq, lte, or, type SQL } from "drizzle-orm";
import type { Locale } from "../../i18n/locales";
import type { PublicationState, postTranslations, projectTranslations } from "../db/schema";

type PublishableTable = typeof projectTranslations | typeof postTranslations;

/** state = 'published' OR (state = 'scheduled' AND scheduled_at <= now) */
export function publicWhere(table: PublishableTable, now: Date): SQL {
  return or(
    eq(table.state, "published"),
    and(eq(table.state, "scheduled"), lte(table.scheduledAt, now)),
  ) as SQL;
}

interface Timing {
  state: PublicationState;
  scheduledAt: Date | null;
  publishedAt: Date | null;
}

/** published → publishedAt; scheduled → scheduledAt; draft → null */
export function effectiveDate(t: Timing): Date | null {
  if (t.state === "published") return t.publishedAt;
  if (t.state === "scheduled") return t.scheduledAt;
  return null;
}

/** Display state: scheduled and due counts as published. */
export function displayState(t: Timing, now: Date): PublicationState {
  if (t.state === "scheduled" && t.scheduledAt !== null && t.scheduledAt <= now) {
    return "published";
  }
  return t.state;
}

export interface TranslationTiming {
  locale: Locale;
  state: PublicationState;
  scheduledAt: Date | null;
  publishedAt: Date | null;
}

/** For every non-en translation with an effective date, en must have an effective date <= it.
 *  Returns the non-en locales that break the rule. */
export function checkPublishOrder(
  all: TranslationTiming[],
): { ok: true } | { ok: false; blocking: Locale[] } {
  const en = all.find((t) => t.locale === "en");
  const enDate = en ? effectiveDate(en) : null;
  const blocking = all
    .filter((t) => t.locale !== "en")
    .filter((t) => {
      const date = effectiveDate(t);
      return date !== null && (enDate === null || enDate > date);
    })
    .map((t) => t.locale);
  return blocking.length === 0 ? { ok: true } : { ok: false, blocking };
}

export type Intent = "draft" | "publish" | "schedule" | "unpublish";

/** Next state fields for an intent. publish keeps an existing publishedAt; schedule requires scheduledAt;
 *  unpublish/draft → draft, clears scheduledAt, keeps publishedAt null. */
export function applyIntent(
  current: TranslationTiming,
  intent: Intent,
  scheduledAt: Date | null,
  now: Date,
):
  | {
      ok: true;
      state: PublicationState;
      scheduledAt: Date | null;
      publishedAt: Date | null;
    }
  | { ok: false; error: string } {
  switch (intent) {
    case "publish": {
      // A due schedule becomes the publish date, so publishing it does not move it later.
      const due =
        current.state === "scheduled" && current.scheduledAt !== null && current.scheduledAt <= now
          ? current.scheduledAt
          : null;
      return {
        ok: true,
        state: "published",
        scheduledAt: null,
        publishedAt: current.publishedAt ?? due ?? now,
      };
    }
    case "schedule":
      if (scheduledAt === null) return { ok: false, error: "Choose a date and time to schedule." };
      if (scheduledAt <= now) return { ok: false, error: "Schedule a time in the future." };
      return { ok: true, state: "scheduled", scheduledAt, publishedAt: null };
    case "draft":
    case "unpublish":
      return { ok: true, state: "draft", scheduledAt: null, publishedAt: null };
  }
}
