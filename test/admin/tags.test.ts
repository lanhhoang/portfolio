import { describe, expect, test } from "vitest";
import {
  createTag,
  listAdminTags,
  listTagChoices,
  removeTag,
  saveTagTranslation,
} from "../../src/lib/server/content/admin/tags";
import { makePost } from "../helpers/db";
import { adminDeps, form } from "./helpers";

describe("admin tags", () => {
  test("create makes an English tag; names that slugify the same get numbered slugs, listed A to Z", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Design" }));
    await createTag(deps, form({ name: "design" }));
    const tags = await listAdminTags(deps.db);
    expect(tags).toHaveLength(2);
    expect(await listTagChoices(deps.db)).toEqual([
      { id: 2, name: "design" },
      { id: 1, name: "Design" },
    ]);
  });

  test("a translation sets the name and slug for that locale; a clash is rejected", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Web" }));
    await createTag(deps, form({ name: "Mobile" }));
    expect(
      await saveTagTranslation(deps, form({ id: "1", locale: "vi", name: "Nền tảng web" })),
    ).toEqual({ ok: true });
    expect(
      await saveTagTranslation(deps, form({ id: "2", locale: "vi", name: "nền tảng WEB" })),
    ).toMatchObject({
      ok: false,
      errors: { name: "Another tag in Vietnamese already uses this name." },
    });
    const web = (await listAdminTags(deps.db)).find((t) => t.id === 1);
    expect(web?.names).toEqual({ en: "Web", vi: "Nền tảng web" });
  });

  test("saving an unchanged English name keeps the stored slug", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Design" }));
    await createTag(deps, form({ name: "Design" }));
    expect(await saveTagTranslation(deps, form({ id: "2", locale: "en", name: "Design" }))).toEqual(
      { ok: true },
    );
    expect((await listAdminTags(deps.db)).find((t) => t.id === 2)?.names.en).toBe("Design");
    expect(
      await saveTagTranslation(deps, form({ id: "2", locale: "en", name: "Design 2" })),
    ).toEqual({ ok: true });
  });

  test("an empty name keeps the input", async () => {
    const deps = await adminDeps();
    expect(await createTag(deps, form({ name: "" }))).toEqual({
      ok: false,
      errors: { name: "Enter a tag name." },
      values: { name: "" },
    });
  });

  test("the list counts usage and delete removes the links", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Web" }));
    await makePost(deps.db, { translations: [{ locale: "en", title: "P" }], tagIds: [1] });
    expect((await listAdminTags(deps.db))[0]).toMatchObject({ postCount: 1, projectCount: 0 });
    await removeTag(deps, form({ id: "1" }));
    expect(await listAdminTags(deps.db)).toEqual([]);
  });
});
