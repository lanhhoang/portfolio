import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { saveOpeningSoon } from "../../src/lib/server/content/admin/site";
import { getOpeningSoon } from "../../src/lib/server/content/site-settings";
import { adminDeps, form } from "./helpers";

test("the opening page is off until the owner turns it on, and can be turned off again", async () => {
  const deps = await adminDeps();
  expect(await getOpeningSoon(deps.db)).toBe(false);
  expect(await saveOpeningSoon(deps, form({ openingSoon: "on" }))).toEqual({ ok: true });
  expect(await getOpeningSoon(deps.db)).toBe(true);
  expect(await saveOpeningSoon(deps, form({}))).toEqual({ ok: true });
  expect(await getOpeningSoon(deps.db)).toBe(false);
});

test("a setting that cannot be read is an error, not 'off'", async () => {
  const { db } = await adminDeps();
  await db.run(sql`drop table site_settings`);
  await expect(getOpeningSoon(db)).rejects.toThrow();
});
