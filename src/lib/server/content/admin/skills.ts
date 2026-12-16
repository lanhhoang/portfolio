import { z } from "astro/zod";
import { asc, eq, max, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { skillGroups, skillGroupTranslations, skills } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  idField,
  localeField,
  MISSING_RECORD,
  moveByPosition,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminSkillGroup {
  id: number;
  position: number;
  names: Partial<Record<Locale, string>>;
  statuses: Record<Locale, PresenceStatus>;
  skills: { id: number; name: string; position: number }[];
}

/** Every group in position order with its per-locale names and its skills. */
export async function listAdminSkillGroups(db: Db): Promise<AdminSkillGroup[]> {
  const groups = await db
    .select()
    .from(skillGroups)
    .orderBy(asc(skillGroups.position), asc(skillGroups.id));
  const names = await db.select().from(skillGroupTranslations);
  const items = await db.select().from(skills).orderBy(asc(skills.position), asc(skills.id));
  return groups.map((group) => {
    const own = names.filter((n) => n.skillGroupId === group.id);
    return {
      id: group.id,
      position: group.position,
      names: Object.fromEntries(own.map((n) => [n.locale, n.name])),
      statuses: presenceStatuses(own.map((n) => n.locale)),
      skills: items
        .filter((s) => s.skillGroupId === group.id)
        .map((s) => ({ id: s.id, name: s.name, position: s.position })),
    };
  });
}

const createGroupSchema = z.object({ name: requiredText("a group name", 80) });

/** New group at the end, named in English. */
export async function createSkillGroup(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(createGroupSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [last] = await db.select({ position: max(skillGroups.position) }).from(skillGroups);
  await db.batch([
    db.insert(skillGroups).values({ position: (last?.position ?? -1) + 1 }),
    db.insert(skillGroupTranslations).values({
      skillGroupId: sql`last_insert_rowid()`,
      locale: "en",
      name: parsed.data.name,
    }),
  ]);
  return { ok: true };
}

const groupTranslationSchema = z.object({
  id: idField,
  locale: localeField,
  name: requiredText("a group name", 80),
});

/** Sets the group's name in one locale (creating that translation when missing). */
export async function saveSkillGroupTranslation(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult> {
  const parsed = parseForm(groupTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, name } = parsed.data;
  const [group] = await db
    .select({ id: skillGroups.id })
    .from(skillGroups)
    .where(eq(skillGroups.id, id));
  if (!group) return fail(fd, { form: MISSING_RECORD });
  await db
    .insert(skillGroupTranslations)
    .values({ skillGroupId: id, locale, name })
    .onConflictDoUpdate({
      target: [skillGroupTranslations.skillGroupId, skillGroupTranslations.locale],
      set: { name },
    });
  return { ok: true };
}

export function moveSkillGroup(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(skillGroups).where(eq(skillGroups.id, id));
      return row
        ? db.select({ id: skillGroups.id, position: skillGroups.position }).from(skillGroups)
        : [];
    },
    write: (id, position) => db.update(skillGroups).set({ position }).where(eq(skillGroups.id, id)),
  });
}

const removeSchema = z.object({ id: idField });

/** Deletes the group with its names and skills (cascade). */
export async function removeSkillGroup(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(skillGroups).where(eq(skillGroups.id, parsed.data.id));
  return { ok: true };
}

const addSkillSchema = z.object({ id: idField, name: requiredText("a skill", 60) });

/** Appends a skill to a group. Skill names are not translated. */
export async function addSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(addSkillSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, name } = parsed.data;
  const [group] = await db
    .select({ id: skillGroups.id })
    .from(skillGroups)
    .where(eq(skillGroups.id, id));
  if (!group) return fail(fd, { form: MISSING_RECORD });
  const [last] = await db
    .select({ position: max(skills.position) })
    .from(skills)
    .where(eq(skills.skillGroupId, id));
  await db.insert(skills).values({ skillGroupId: id, name, position: (last?.position ?? -1) + 1 });
  return { ok: true };
}

const saveSkillSchema = z.object({ id: idField, name: requiredText("a skill", 60) });

export async function saveSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSkillSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const updated = await deps.db
    .update(skills)
    .set({ name: parsed.data.name })
    .where(eq(skills.id, parsed.data.id))
    .returning({ id: skills.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

/** Moves a skill within its group. */
export function moveSkill(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(skills).where(eq(skills.id, id));
      return row
        ? db
            .select({ id: skills.id, position: skills.position })
            .from(skills)
            .where(eq(skills.skillGroupId, row.skillGroupId))
        : [];
    },
    write: (id, position) => db.update(skills).set({ position }).where(eq(skills.id, id)),
  });
}

export async function removeSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(skills).where(eq(skills.id, parsed.data.id));
  return { ok: true };
}
