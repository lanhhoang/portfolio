import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import {
  createPost,
  getAdminPost,
  listAdminPosts,
  removePost,
  removePostTranslation,
  savePost,
  savePostTranslation,
} from "../../src/lib/server/content/admin/posts";
import { postTags, postTranslations } from "../../src/lib/server/db/schema";
import { days, makePost, makeTag, T0 } from "../helpers/db";
import { adminDeps, form, pngFile } from "./helpers";

const translation = (id: number, fields: Record<string, string>) =>
  form({ id: String(id), locale: "en", title: "Hello", intent: "draft", ...fields });

describe("admin posts", () => {
  test("create makes an English draft with a slug from the title", async () => {
    const deps = await adminDeps();
    const result = await createPost(deps, form({ title: "Đà Lạt notes" }));
    expect(result).toEqual({ ok: true, data: { id: 1 } });
    const post = await getAdminPost(deps.db, 1, T0);
    expect(post?.translations).toMatchObject([
      { locale: "en", title: "Đà Lạt notes", slug: "da-lat-notes", state: "draft" },
    ]);
    expect(post?.statuses).toEqual({ en: "draft", fr: "missing", vi: "missing" });
  });

  test("create without a title keeps the input and names the field", async () => {
    const deps = await adminDeps();
    expect(await createPost(deps, form({ title: "  " }))).toEqual({
      ok: false,
      errors: { title: "Enter a title." },
      values: { title: "  " },
    });
  });

  test("a second post with the same title gets a numbered slug", async () => {
    const deps = await adminDeps();
    await createPost(deps, form({ title: "Notes" }));
    await createPost(deps, form({ title: "Notes" }));
    const post = await getAdminPost(deps.db, 2, T0);
    expect(post?.translations[0].slug).toBe("notes-2");
  });

  test("a typed slug already used in the same locale is rejected", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, { translations: [{ locale: "en", title: "Taken", slug: "taken" }] });
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Other" }] });
    const result = await savePostTranslation(deps, translation(id, { slug: "Taken" }));
    expect(result).toMatchObject({
      ok: false,
      errors: { slug: "Another post in English already uses this slug." },
      values: { slug: "Taken" },
    });
  });

  test("the same slug in another locale is fine", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, {
      translations: [{ locale: "fr", title: "Taken", slug: "taken", state: "draft" }],
    });
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Other" }] });
    expect(await savePostTranslation(deps, translation(id, { slug: "taken" }))).toEqual({
      ok: true,
    });
  });

  test("saving renders markdown and stores sanitized html", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    await savePostTranslation(
      deps,
      translation(id, { bodyMd: "**hi** <script>x()</script> [a](javascript:alert(1))" }),
    );
    const [row] = await deps.db
      .select()
      .from(postTranslations)
      .where(eq(postTranslations.postId, id));
    expect(row.bodyHtml).toContain("<strong>hi</strong>");
    expect(row.bodyHtml).not.toContain("<script");
    expect(row.bodyHtml).not.toContain("javascript:");
  });

  test("publish then add French and publish it", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    expect(await savePostTranslation(deps, translation(id, { intent: "publish" }))).toEqual({
      ok: true,
    });
    const fr = form({ id: String(id), locale: "fr", title: "Bonjour à tous", intent: "publish" });
    expect(await savePostTranslation(deps, fr)).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.statuses).toEqual({ en: "published", fr: "published", vi: "missing" });
    expect(post?.translations.find((t) => t.locale === "fr")).toMatchObject({
      slug: "bonjour-a-tous",
      publishedAt: T0,
    });
  });

  test("publishing French before English is rejected", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    const fr = form({ id: String(id), locale: "fr", title: "Bonjour", intent: "publish" });
    expect(await savePostTranslation(deps, fr)).toMatchObject({
      ok: false,
      errors: { form: "Publish English first, or schedule this translation after English" },
      values: { title: "Bonjour", intent: "publish" },
    });
  });

  test("schedule takes UTC ISO and the no-JS datetime-local value as UTC", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    await savePostTranslation(
      deps,
      translation(id, { intent: "schedule", scheduledAt: "2026-06-03T09:30" }),
    );
    let post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0]).toMatchObject({
      state: "scheduled",
      scheduledAt: new Date("2026-06-03T09:30:00Z"),
    });
    await savePostTranslation(
      deps,
      translation(id, { intent: "schedule", scheduledAt: "2026-06-04T01:15:00.000Z" }),
    );
    post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0].scheduledAt).toEqual(new Date("2026-06-04T01:15:00Z"));
    expect(post?.statuses.en).toBe("scheduled");
    expect((await getAdminPost(deps.db, id, days(5)))?.statuses.en).toBe("published");
  });

  test("schedule without a time or with garbage names the scheduledAt field", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    expect(await savePostTranslation(deps, translation(id, { intent: "schedule" }))).toMatchObject({
      ok: false,
      errors: { scheduledAt: "Choose a date and time to schedule." },
    });
    expect(
      await savePostTranslation(deps, translation(id, { intent: "schedule", scheduledAt: "soon" })),
    ).toMatchObject({ ok: false, errors: { scheduledAt: "Enter a valid date and time." } });
  });

  test("changing a published slug needs confirmation", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
      ],
    });
    const change = { intent: "publish", slug: "hello-world" };
    expect(await savePostTranslation(deps, translation(id, change))).toMatchObject({
      ok: false,
      errors: { slug: expect.stringContaining("Changing the slug breaks links") },
    });
    expect(
      await savePostTranslation(deps, translation(id, { ...change, confirmSlugChange: "on" })),
    ).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0]).toMatchObject({ slug: "hello-world", publishedAt: days(-1) });
  });

  test("a blank slug keeps the existing one", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello", slug: "kept" }],
    });
    await savePostTranslation(deps, translation(id, { title: "New title", slug: "" }));
    expect((await getAdminPost(deps.db, id, T0))?.translations[0].slug).toBe("kept");
  });

  test("save stores a validated cover and replaces tags", async () => {
    const deps = await adminDeps();
    const keep = await makeTag(deps.db, [{ locale: "en", name: "Keep" }]);
    const drop = await makeTag(deps.db, [{ locale: "en", name: "Drop" }]);
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello" }],
      tagIds: [drop],
    });
    const result = await savePost(
      deps,
      form({ id: String(id), cover: pngFile(), tagIds: [String(keep), "999"] }),
    );
    expect(result).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.coverKey).toMatch(/^[a-f0-9]{32}\.png$/);
    expect(await deps.storage.get(post?.coverKey ?? "")).toMatchObject({
      contentType: "image/png",
    });
    expect(post?.tagIds).toEqual([keep]);
  });

  test("a failed save carries the submitted tag ids and remove-cover choice", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "Keep" }]);
    const other = await makeTag(deps.db, [{ locale: "en", name: "Other" }]);
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    const result = await savePost(
      deps,
      form({
        id: String(id),
        cover: new File(["not an image"], "cover.png", { type: "image/png" }),
        removeCover: "on",
        tagIds: [String(tag), String(other)],
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      values: { tagIds: `${tag},${other}`, removeCover: "on" },
    });
  });

  test("a disguised cover is rejected and nothing changes", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      coverKey: `${"a".repeat(32)}.png`,
      translations: [{ locale: "en", title: "Hello" }],
    });
    const svg = new File(["<svg onload=alert(1)>"], "x.png", { type: "image/png" });
    expect(await savePost(deps, form({ id: String(id), cover: svg }))).toMatchObject({
      ok: false,
      errors: { cover: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect((await getAdminPost(deps.db, id, T0))?.coverKey).toBe(`${"a".repeat(32)}.png`);
  });

  test("remove cover clears the key", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      coverKey: `${"a".repeat(32)}.png`,
      translations: [{ locale: "en", title: "Hello" }],
    });
    await savePost(deps, form({ id: String(id), removeCover: "on" }));
    expect((await getAdminPost(deps.db, id, T0))?.coverKey).toBeNull();
  });

  test("English cannot be removed alone; French can", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello" },
        { locale: "fr", title: "Bonjour" },
      ],
    });
    expect(await removePostTranslation(deps, form({ id: String(id), locale: "en" }))).toMatchObject(
      { ok: false, errors: { form: "English is required. Delete the whole post instead." } },
    );
    expect(await removePostTranslation(deps, form({ id: String(id), locale: "fr" }))).toEqual({
      ok: true,
    });
    expect((await getAdminPost(deps.db, id, T0))?.statuses).toEqual({
      en: "draft",
      fr: "missing",
      vi: "missing",
    });
  });

  test("remove deletes the post with its translations and tags", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "T" }]);
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello" }],
      tagIds: [tag],
    });
    expect(await removePost(deps, form({ id: String(id) }))).toEqual({ ok: true });
    expect(await getAdminPost(deps.db, id, T0)).toBeNull();
    expect(await deps.db.select().from(postTranslations)).toEqual([]);
    expect(await deps.db.select().from(postTags)).toEqual([]);
  });

  test("the list shows every post with per-locale states, newest change first", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, { translations: [{ locale: "en", title: "Old" }] });
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "New", state: "scheduled", scheduledAt: days(1) },
        { locale: "vi", title: "Mới", state: "scheduled", scheduledAt: days(2) },
      ],
    });
    await savePostTranslation(deps, translation(id, { intent: "publish", title: "New" }));
    expect(await listAdminPosts(deps.db, T0)).toEqual([
      {
        id,
        title: "New",
        statuses: { en: "published", fr: "missing", vi: "scheduled" },
        updatedAt: T0,
      },
      {
        id: 1,
        title: "Old",
        statuses: { en: "draft", fr: "missing", vi: "missing" },
        updatedAt: T0,
      },
    ]);
  });

  test("a save against a deleted post says so", async () => {
    const deps = await adminDeps();
    expect(await savePostTranslation(deps, translation(42, {}))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });
});
