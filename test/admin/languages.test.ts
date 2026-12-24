import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { savePublicLocales } from "../../src/lib/server/content/admin/languages";
import { saveOpeningSoon } from "../../src/lib/server/content/admin/site";
import { getOpeningSoon, getPublicLocales } from "../../src/lib/server/content/site-settings";
import type { Db } from "../../src/lib/server/db/client";
import { siteSettings } from "../../src/lib/server/db/schema";
import { T0 } from "../helpers/db";
import { adminDeps, form } from "./helpers";

const store = (db: Db, publicLocales: string) =>
  db.insert(siteSettings).values({ id: 1, publicLocales, updatedAt: T0 });

test("every language is public until the owner saves", async () => {
  const { db } = await adminDeps();
  expect(await getPublicLocales(db)).toEqual(["en", "fr", "vi"]);
});

test("saving keeps English, site order and only known languages", async () => {
  const deps = await adminDeps();
  expect(await savePublicLocales(deps, form({ language: ["vi", "de"] }))).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "vi"]);
  expect(await savePublicLocales(deps, form({ language: ["vi", "fr"] }))).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "fr", "vi"]);
  expect(await savePublicLocales(deps, form({}))).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en"]);
});

test.each([
  ["not json", ["en", "fr", "vi"]],
  ['{"fr":true}', ["en", "fr", "vi"]],
  ['["fr","xx"]', ["en", "fr"]],
])("a stored value of %s cannot take the site down", async (stored, expected) => {
  const { db } = await adminDeps();
  await store(db, stored);
  expect(await getPublicLocales(db)).toEqual(expected);
});

test("the languages and the opening page never overwrite each other", async () => {
  const deps = await adminDeps();
  await saveOpeningSoon(deps, form({ openingSoon: "on" }));
  expect(await getPublicLocales(deps.db)).toEqual(["en", "fr", "vi"]);
  await savePublicLocales(deps, form({ language: "vi" }));
  expect(await getOpeningSoon(deps.db)).toBe(true);
  await saveOpeningSoon(deps, form({}));
  expect(await getPublicLocales(deps.db)).toEqual(["en", "vi"]);
});

test("languages that cannot be read are an error, not 'all'", async () => {
  const { db } = await adminDeps();
  await db.run(sql`drop table site_settings`);
  await expect(getPublicLocales(db)).rejects.toThrow();
});
