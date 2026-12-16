import { renderMarkdown } from "../../../content/markdown";
import { slugify, uniqueSlug } from "../../../content/slug";
import type { Locale } from "../../../i18n/locales";
import type { PublicationState } from "../../db/schema";
import {
  applyIntent,
  checkPublishOrder,
  displayState,
  type Intent,
  type TranslationTiming,
} from "../publishing";
import { LANGUAGE_NAMES, parseScheduledAt } from "./shared";

export const ENGLISH_BLOCKED = "Unpublish or reschedule these translations first:";
export const OTHER_BLOCKED = "Publish English first, or schedule this translation after English";

export type PublicationPlan =
  | { ok: true; state: PublicationState; scheduledAt: Date | null; publishedAt: Date | null }
  | { ok: false; error: string };

/**
 * Applies `intent` to `locale` and checks the English-first rule against every other translation.
 * English changes are rejected while another locale would be public or scheduled earlier.
 */
export function planPublication(
  all: TranslationTiming[],
  locale: Locale,
  intent: Intent,
  scheduledAt: Date | null,
  now: Date,
): PublicationPlan {
  const current = all.find((t) => t.locale === locale) ?? {
    locale,
    state: "draft" as const,
    scheduledAt: null,
    publishedAt: null,
  };
  const next = applyIntent(current, intent, scheduledAt, now);
  if (!next.ok) return next;
  const after = [
    ...all.filter((t) => t.locale !== locale),
    { locale, state: next.state, scheduledAt: next.scheduledAt, publishedAt: next.publishedAt },
  ];
  const order = checkPublishOrder(after);
  if (!order.ok) {
    if (locale === "en")
      return { ok: false, error: `${ENGLISH_BLOCKED} ${order.blocking.join(", ")}` };
    if (order.blocking.includes(locale)) return { ok: false, error: OTHER_BLOCKED };
  }
  return next;
}

/**
 * Slug for a translation save. Blank input → from the title (kept when the translation already has
 * one), made unique with -2, -3…; typed input → slugified and must be free in this locale.
 */
export async function resolveSlug(a: {
  input: string;
  title: string;
  existing: string | null;
  locale: Locale;
  isTaken: (slug: string) => Promise<boolean>;
  noun: string;
}): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  if (a.input.trim() === "") {
    if (a.existing !== null) return { ok: true, slug: a.existing };
    return { ok: true, slug: await uniqueSlug(slugify(a.title), a.isTaken) };
  }
  const slug = slugify(a.input);
  if (slug !== a.existing && (await a.isTaken(slug))) {
    return {
      ok: false,
      error: `Another ${a.noun} in ${LANGUAGE_NAMES[a.locale]} already uses this slug.`,
    };
  }
  return { ok: true, slug };
}

export const SLUG_CHANGE_WARNING =
  "This translation is published. Changing the slug breaks links to it; tick “Change the published slug” to confirm.";

export interface ExistingTranslation extends TranslationTiming {
  slug: string;
}

export interface TranslationInput {
  locale: Locale;
  title: string;
  slug: string;
  bodyMd: string;
  intent: Intent;
  scheduledAt: string;
  confirmSlugChange: boolean;
}

/**
 * Shared save path for project and post translations: slug, English-first publication plan and
 * markdown. Returns the columns to write, or field errors keyed like the form.
 */
export async function prepareTranslation(a: {
  existing: ExistingTranslation[];
  input: TranslationInput;
  isTaken: (slug: string) => Promise<boolean>;
  noun: string;
  now: Date;
}): Promise<
  | {
      ok: true;
      slug: string;
      state: PublicationState;
      scheduledAt: Date | null;
      publishedAt: Date | null;
      bodyHtml: string;
    }
  | { ok: false; errors: Record<string, string> }
> {
  const { input, now } = a;
  const scheduledAt = parseScheduledAt(input.scheduledAt);
  if (scheduledAt === "invalid") {
    return { ok: false, errors: { scheduledAt: "Enter a valid date and time." } };
  }
  const current = a.existing.find((t) => t.locale === input.locale) ?? null;
  const slug = await resolveSlug({
    input: input.slug,
    title: input.title,
    existing: current?.slug ?? null,
    locale: input.locale,
    isTaken: a.isTaken,
    noun: a.noun,
  });
  if (!slug.ok) return { ok: false, errors: { slug: slug.error } };
  if (
    current !== null &&
    slug.slug !== current.slug &&
    displayState(current, now) === "published" &&
    !input.confirmSlugChange
  ) {
    return { ok: false, errors: { slug: SLUG_CHANGE_WARNING } };
  }
  const plan = planPublication(a.existing, input.locale, input.intent, scheduledAt, now);
  if (!plan.ok) {
    const field = input.intent === "schedule" && scheduledAt === null ? "scheduledAt" : "form";
    return { ok: false, errors: { [field]: plan.error } };
  }
  return {
    ok: true,
    slug: slug.slug,
    state: plan.state,
    scheduledAt: plan.scheduledAt,
    publishedAt: plan.publishedAt,
    bodyHtml: renderMarkdown(input.bodyMd),
  };
}
