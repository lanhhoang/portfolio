import { z } from "astro/zod";
import { inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { contentKey, type UploadKind, validateUpload } from "../../../content/uploads";
import { LOCALES, type Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { type PublicationState, tags } from "../../db/schema";
import type { Storage } from "../../storage";
import { displayState } from "../publishing";

/** Everything an admin write needs. Actions build it from the composition root; tests pass fakes. */
export interface AdminDeps {
  db: Db;
  storage: Storage;
  now: Date;
}

export type Failure = { ok: false; errors: Record<string, string>; values: Record<string, string> };

/** String fields of a form (Files skipped, first value wins), for re-rendering after an error. */
export function formValues(fd: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value === "string" && !(key in values)) values[key] = value;
  }
  return values;
}

/** Submitted tag ids as one comma-separated value (`formValues` keeps only the first of a repeated field). */
export function tagIdValues(fd: FormData): Record<string, string> {
  const ids = idList(fd, "tagIds");
  return ids.length > 0 ? { tagIds: ids.join(",") } : {};
}

/** `extra` adds values that `formValues` cannot carry, such as repeated rows serialized as JSON. */
export function fail(
  fd: FormData,
  errors: Record<string, string>,
  extra: Record<string, string> = {},
): Failure {
  return { ok: false, errors, values: { ...formValues(fd), ...extra } };
}

export const MISSING_RECORD = "This record no longer exists. Reload the page.";

export const idField = z.coerce
  .number({ error: "Missing record id." })
  .int("Missing record id.")
  .positive("Missing record id.");
export const localeField = z.enum(LOCALES, { error: "Choose a language." });
export const intentField = z.enum(["draft", "publish", "schedule", "unpublish"], {
  error: "Choose what to do with this translation.",
});
export const directionField = z.enum(["up", "down"], { error: "Choose a direction." });

export function requiredText(label: string, max: number) {
  return z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(1, `Enter ${label}.`)
    .max(max, `Keep this under ${max} characters.`);
}

export function optionalText(max: number) {
  return z.string().trim().max(max, `Keep this under ${max} characters.`).default("");
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** "" or an absolute http(s) URL. */
export const optionalUrl = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || isHttpUrl(v), "Enter a full URL starting with http:// or https://.");

/** Whether `end` is not before `start` (YYYY-MM or YYYY-MM-DD); a month-only end is its last day, a month-only start its first. */
export function endsOnOrAfter(end: string, start: string): boolean {
  return end.padEnd(10, "-99") >= start.padEnd(10, "-00");
}

const CALENDAR_DATE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
/** "" or YYYY-MM or YYYY-MM-DD (experience and project dates). */
export const optionalCalendarDate = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || CALENDAR_DATE.test(v), "Use YYYY-MM or YYYY-MM-DD.");
export const calendarDate = z
  .string({ error: "Enter a start date." })
  .trim()
  .refine((v) => CALENDAR_DATE.test(v), "Use YYYY-MM or YYYY-MM-DD.");

/** Checkbox: present ("on") → true. */
export const checkbox = z
  .string()
  .optional()
  .transform((v) => v !== undefined && v !== "");

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
const LOCAL_MINUTES = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/**
 * `scheduledAt` arrives as UTC ISO from ScheduleInput, or as a bare `datetime-local` value
 * (no JS) which the form labels UTC. "" → null; anything else → "invalid".
 */
export function parseScheduledAt(raw: string): Date | null | "invalid" {
  const value = raw.trim();
  if (value === "") return null;
  let date: Date | null = null;
  if (ISO_UTC.test(value)) date = new Date(value);
  else if (LOCAL_MINUTES.test(value)) date = new Date(`${value}:00Z`);
  return date === null || Number.isNaN(date.getTime()) ? "invalid" : date;
}

/** Optional upload field: no file or an empty file → key null; otherwise validated and stored. */
export async function storeUpload(
  storage: Storage,
  entry: FormDataEntryValue | null,
  kind: UploadKind,
): Promise<{ ok: true; key: string | null } | { ok: false; error: string }> {
  if (!(entry instanceof File) || entry.size === 0) return { ok: true, key: null };
  const check = await validateUpload(entry, kind);
  if (!check.ok) return check;
  const key = await contentKey(check.bytes, check.ext);
  await storage.put(key, check.bytes, check.contentType);
  return { ok: true, key };
}

/** Distinct positive integer ids from a multi-value field such as tag checkboxes. */
export function idList(fd: FormData, name: string): number[] {
  const ids = fd
    .getAll(name)
    .map((v) => (typeof v === "string" ? Number(v) : Number.NaN))
    .filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)];
}

/** Keeps only ids of tags that still exist (a tag deleted in another tab is dropped). */
export async function existingTagIds(db: Db, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: tags.id }).from(tags).where(inArray(tags.id, ids));
  return rows.map((r) => r.id);
}

export type TranslationStatus = "missing" | PublicationState;
export type PresenceStatus = "missing" | "saved";

/** Per-locale display state for projects and posts (scheduled and due shows as published). */
export function publishableStatuses(
  rows: {
    locale: Locale;
    state: PublicationState;
    scheduledAt: Date | null;
    publishedAt: Date | null;
  }[],
  now: Date,
): Record<Locale, TranslationStatus> {
  const statuses = { en: "missing", fr: "missing", vi: "missing" } as Record<
    Locale,
    TranslationStatus
  >;
  for (const row of rows) statuses[row.locale] = displayState(row, now);
  return statuses;
}

/** Per-locale presence for records without publication state. */
export function presenceStatuses(locales: Locale[]): Record<Locale, PresenceStatus> {
  const statuses = { en: "missing", fr: "missing", vi: "missing" } as Record<
    Locale,
    PresenceStatus
  >;
  for (const locale of locales) statuses[locale] = "saved";
  return statuses;
}

/** The row to swap with when moving `id` one step in `direction`; null at either end. */
export function neighbor<T extends { id: number; position: number }>(
  rows: T[],
  id: number,
  direction: "up" | "down",
): { current: T; other: T } | null {
  const sorted = [...rows].sort((a, b) => a.position - b.position || a.id - b.id);
  const index = sorted.findIndex((row) => row.id === id);
  if (index === -1) return null;
  const otherIndex = direction === "up" ? index - 1 : index + 1;
  const other = sorted[otherIndex];
  return other ? { current: sorted[index], other } : null;
}

export const LANGUAGE_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "French",
  vi: "Vietnamese",
};

/**
 * Swaps the two positions of a `neighbor` pair in one batch. When they tie (fixtures, seeds,
 * hand-inserted rows) a swap would change nothing, so the whole scope is renumbered 0..n in its
 * current order first and the pair is swapped within that numbering, in the same batch.
 */
export async function swapPositions<T extends { id: number; position: number }>(
  db: Db,
  pair: { current: T; other: T },
  write: (id: number, position: number) => BatchItem<"sqlite">,
  siblings: T[],
): Promise<void> {
  if (pair.current.position !== pair.other.position) {
    await db.batch([
      write(pair.current.id, pair.other.position),
      write(pair.other.id, pair.current.position),
    ]);
    return;
  }
  const order = [...siblings].sort((a, b) => a.position - b.position || a.id - b.id);
  const from = order.findIndex((row) => row.id === pair.current.id);
  const to = order.findIndex((row) => row.id === pair.other.id);
  [order[from], order[to]] = [order[to], order[from]];
  const [first, ...rest] = order.map((row, index) => write(row.id, index));
  await db.batch([first, ...rest]);
}

const moveSchema = z.object({ id: idField, direction: directionField });

/**
 * Moves the row named by `id` one step. `siblings` returns the ordered peers (including the row)
 * or an empty list when the row is gone; a move past either end is a no-op.
 */
export async function moveByPosition(
  db: Db,
  fd: FormData,
  a: {
    siblings: (id: number) => Promise<{ id: number; position: number }[]>;
    write: (id: number, position: number) => BatchItem<"sqlite">;
  },
): Promise<{ ok: true } | Failure> {
  const parsed = moveSchema.safeParse({ id: fd.get("id"), direction: fd.get("direction") });
  if (!parsed.success) return fail(fd, { form: parsed.error.issues[0]?.message ?? MISSING_RECORD });
  const { id, direction } = parsed.data;
  const siblings = await a.siblings(id);
  const pair = neighbor(siblings, id, direction);
  if (siblings.length === 0) return fail(fd, { form: MISSING_RECORD });
  if (pair !== null) await swapPositions(db, pair, a.write, siblings);
  return { ok: true };
}
