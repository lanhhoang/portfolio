import { z } from "astro/zod";
import { asc, eq } from "drizzle-orm";
import { renderMarkdown } from "../../../content/markdown";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { profile, profileTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  checkbox,
  fail,
  isHttpUrl,
  localeField,
  optionalText,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
  storeUpload,
} from "./shared";

export interface ProfileLink {
  label: string;
  url: string;
}

export interface AdminProfileTranslation {
  locale: Locale;
  displayName: string;
  headline: string;
  intro: string;
  bioMd: string;
  availability: string;
}

export interface AdminProfile {
  email: string | null;
  links: ProfileLink[];
  portraitKey: string | null;
  translations: AdminProfileTranslation[];
  statuses: Record<Locale, PresenceStatus>;
}

export const MAX_LINKS = 8;

/** Stored links JSON → rows; anything malformed becomes an empty list. */
export function parseStoredLinks(json: string): ProfileLink[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.flatMap((row) =>
      row && typeof row.label === "string" && typeof row.url === "string"
        ? [{ label: row.label, url: row.url }]
        : [],
    );
  } catch {
    return [];
  }
}

/** The singleton profile; an empty one before the first save. */
export async function getAdminProfile(db: Db): Promise<AdminProfile> {
  const [row] = await db.select().from(profile).where(eq(profile.id, 1));
  const translations = await db
    .select({
      locale: profileTranslations.locale,
      displayName: profileTranslations.displayName,
      headline: profileTranslations.headline,
      intro: profileTranslations.intro,
      bioMd: profileTranslations.bioMd,
      availability: profileTranslations.availability,
    })
    .from(profileTranslations)
    .where(eq(profileTranslations.profileId, 1))
    .orderBy(asc(profileTranslations.id));
  return {
    email: row?.email ?? null,
    links: parseStoredLinks(row?.links ?? "[]"),
    portraitKey: row?.portraitKey ?? null,
    translations,
    statuses: presenceStatuses(translations.map((t) => t.locale)),
  };
}

/** Pairs the repeated `linkLabel` / `linkUrl` fields row by row. Blank rows are dropped later. */
export function readLinkRows(fd: FormData): ProfileLink[] {
  const labels = fd.getAll("linkLabel").map(String);
  const urls = fd.getAll("linkUrl").map(String);
  const count = Math.max(labels.length, urls.length);
  return Array.from({ length: count }, (_, i) => ({
    label: (labels[i] ?? "").trim(),
    url: (urls[i] ?? "").trim(),
  }));
}

function checkLinks(rows: ProfileLink[]): { links: ProfileLink[]; error: string | null } {
  const links = rows.filter((r) => r.label !== "" || r.url !== "");
  if (links.length > MAX_LINKS) return { links, error: `Keep at most ${MAX_LINKS} links.` };
  for (const [i, row] of links.entries()) {
    if (row.label === "" || row.url === "") {
      return { links, error: `Link ${i + 1}: enter both a label and a URL.` };
    }
    if (row.label.length > 40) return { links, error: `Link ${i + 1}: keep the label short.` };
    if (!isHttpUrl(row.url)) {
      return { links, error: `Link ${i + 1}: enter a full URL starting with http:// or https://.` };
    }
  }
  return { links, error: null };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const saveSchema = z.object({
  email: z
    .string()
    .trim()
    .max(200, "Keep this under 200 characters.")
    .default("")
    .refine((v) => v === "" || EMAIL.test(v), "Enter a valid email address."),
  removePortrait: checkbox,
});

/** Shared fields: public email, social links and portrait. */
export async function saveProfile(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  const rows = readLinkRows(fd);
  const extra = { links: JSON.stringify(rows) };
  const checked = checkLinks(rows);
  if (!parsed.success || checked.error) {
    const errors = { ...(parsed.success ? {} : parsed.errors) };
    if (checked.error) errors.links = checked.error;
    return fail(fd, errors, extra);
  }
  const { db, storage, now } = deps;
  const upload = await storeUpload(storage, fd.get("portrait"), "image");
  if (!upload.ok) return fail(fd, { portrait: upload.error }, extra);
  const [current] = await db.select().from(profile).where(eq(profile.id, 1));
  const portraitKey =
    upload.key ?? (parsed.data.removePortrait ? null : (current?.portraitKey ?? null));
  const values = {
    email: parsed.data.email || null,
    links: JSON.stringify(checked.links),
    portraitKey,
    updatedAt: now,
  };
  await db
    .insert(profile)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: profile.id, set: values });
  return { ok: true };
}

const translationSchema = z.object({
  locale: localeField,
  displayName: requiredText("a display name", 120),
  headline: requiredText("a headline", 200),
  intro: optionalText(500),
  bioMd: optionalText(50_000),
  availability: optionalText(120),
});

/** Creates or updates the profile text for one locale; the biography is rendered here. */
export async function saveProfileTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const { locale, ...text } = parsed.data;
  const columns = { ...text, bioHtml: renderMarkdown(text.bioMd) };
  await db.batch([
    db.insert(profile).values({ id: 1, updatedAt: now }).onConflictDoNothing(),
    db
      .insert(profileTranslations)
      .values({ profileId: 1, locale, ...columns })
      .onConflictDoUpdate({
        target: [profileTranslations.profileId, profileTranslations.locale],
        set: columns,
      }),
    db.update(profile).set({ updatedAt: now }).where(eq(profile.id, 1)),
  ]);
  return { ok: true };
}
