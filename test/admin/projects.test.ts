import { describe, expect, test } from "vitest";
import {
  addProjectImage,
  createProject,
  getAdminProject,
  listAdminProjects,
  moveProjectImage,
  removeProject,
  removeProjectImage,
  removeProjectTranslation,
  saveProject,
  saveProjectImage,
  saveProjectTranslation,
} from "../../src/lib/server/content/admin/projects";
import { projectImages } from "../../src/lib/server/db/schema";
import { days, makeProject, makeTag, T0 } from "../helpers/db";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

const shared = (id: number, fields: Record<string, string | string[] | File> = {}) =>
  form({ id: String(id), ...fields });

describe("admin projects", () => {
  test("create makes an English draft with a slug from the title", async () => {
    const deps = await adminDeps();
    expect(await createProject(deps, form({ title: "Hệ thống đặt vé" }))).toEqual({
      ok: true,
      data: { id: 1 },
    });
    const project = await getAdminProject(deps.db, 1, T0);
    expect(project?.translations).toMatchObject([
      { locale: "en", slug: "he-thong-dat-ve", state: "draft" },
    ]);
  });

  test("save validates links, dates and featured position and keeps the input", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    const result = await saveProject(
      deps,
      shared(id, {
        liveUrl: "javascript:alert(1)",
        startedOn: "2024-13",
        featuredPosition: "first",
        role: "Lead",
      }),
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        liveUrl: "Enter a full URL starting with http:// or https://.",
        startedOn: "Use YYYY-MM or YYYY-MM-DD.",
        featuredPosition: "Use a whole number, or leave blank.",
      },
      values: {
        id: String(id),
        liveUrl: "javascript:alert(1)",
        startedOn: "2024-13",
        featuredPosition: "first",
        role: "Lead",
      },
    });
  });

  test("an end date before the start date is rejected", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(
      await saveProject(deps, shared(id, { startedOn: "2025-05", endedOn: "2024-01" })),
    ).toMatchObject({ ok: false, errors: { endedOn: "End date must be after the start date." } });
  });

  test("an end date in YYYY-MM form is compared by month against a full start date", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(
      await saveProject(deps, shared(id, { startedOn: "2024-05-15", endedOn: "2024-05" })),
    ).toEqual({ ok: true });
  });

  test("a failed save carries the submitted tag ids and remove-cover choice", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "Svelte" }]);
    const other = await makeTag(deps.db, [{ locale: "en", name: "Other" }]);
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    const result = await saveProject(
      deps,
      shared(id, {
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

  test("save stores fields, cover, featured position and tags", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "Svelte" }]);
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    const result = await saveProject(
      deps,
      shared(id, {
        role: "Lead engineer",
        startedOn: "2024-02",
        endedOn: "",
        liveUrl: "https://example.com",
        sourceUrl: "",
        featuredPosition: "1",
        cover: pngFile(),
        tagIds: [String(tag)],
      }),
    );
    expect(result).toEqual({ ok: true });
    expect(await getAdminProject(deps.db, id, T0)).toMatchObject({
      role: "Lead engineer",
      startedOn: "2024-02",
      endedOn: null,
      liveUrl: "https://example.com",
      sourceUrl: null,
      featuredPosition: 1,
      coverKey: expect.stringMatching(/^[a-f0-9]{32}\.png$/),
      tagIds: [tag],
    });
  });

  test("featured projects list first", async () => {
    const deps = await adminDeps();
    await makeProject(deps.db, { translations: [{ locale: "en", title: "Plain" }] });
    await makeProject(deps.db, {
      featuredPosition: 2,
      translations: [{ locale: "en", title: "Second" }],
    });
    await makeProject(deps.db, {
      featuredPosition: 1,
      translations: [{ locale: "en", title: "First" }],
    });
    expect((await listAdminProjects(deps.db, T0)).map((p) => p.title)).toEqual([
      "First",
      "Second",
      "Plain",
    ]);
  });

  test("translations follow the English-first rule", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [
        { locale: "en", title: "P", state: "published", publishedAt: days(-3) },
        { locale: "vi", title: "Dự án", state: "published", publishedAt: days(-1) },
      ],
    });
    expect(
      await saveProjectTranslation(
        deps,
        form({ id: String(id), locale: "en", title: "P", intent: "unpublish" }),
      ),
    ).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: vi" },
    });
    expect(
      await saveProjectTranslation(
        deps,
        form({
          id: String(id),
          locale: "fr",
          title: "Projet",
          summary: "Résumé",
          intent: "publish",
        }),
      ),
    ).toEqual({ ok: true });
    expect((await getAdminProject(deps.db, id, T0))?.statuses).toEqual({
      en: "published",
      fr: "published",
      vi: "published",
    });
  });

  test("English cannot be removed alone", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(
      await removeProjectTranslation(deps, form({ id: String(id), locale: "en" })),
    ).toMatchObject({
      ok: false,
      errors: { form: "English is required. Delete the whole project instead." },
    });
  });

  test("gallery images append, reorder, change alt text and remove", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    await addProjectImage(deps, shared(id, { image: pngFile("a.png", 1), alt: "First" }));
    await addProjectImage(deps, shared(id, { image: pngFile("b.png", 2), alt: "Second" }));
    let images = (await getAdminProject(deps.db, id, T0))?.images ?? [];
    expect(images.map((i) => [i.alt, i.position])).toEqual([
      ["First", 0],
      ["Second", 1],
    ]);
    expect(images[0].key).not.toBe(images[1].key);

    await moveProjectImage(deps, form({ imageId: String(images[1].id), direction: "up" }));
    await moveProjectImage(deps, form({ imageId: String(images[1].id), direction: "up" }));
    await saveProjectImage(deps, form({ imageId: String(images[0].id), alt: "Renamed" }));
    images = (await getAdminProject(deps.db, id, T0))?.images ?? [];
    expect(images.map((i) => i.alt)).toEqual(["Second", "Renamed"]);

    await removeProjectImage(deps, form({ imageId: String(images[0].id) }));
    expect((await getAdminProject(deps.db, id, T0))?.images.map((i) => i.alt)).toEqual(["Renamed"]);
  });

  test("a gallery upload without a file, or with a PDF, is a field error", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(await addProjectImage(deps, shared(id, { alt: "x" }))).toMatchObject({
      ok: false,
      errors: { image: "Choose a file to upload." },
      values: { alt: "x" },
    });
    expect(await addProjectImage(deps, shared(id, { image: pdfFile() }))).toMatchObject({
      ok: false,
      errors: { image: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect(await deps.db.select().from(projectImages)).toEqual([]);
  });

  test("remove deletes the project and its images", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [{ locale: "en", title: "P" }],
      images: [{ key: `${"b".repeat(32)}.png` }],
    });
    expect(await removeProject(deps, form({ id: String(id) }))).toEqual({ ok: true });
    expect(await getAdminProject(deps.db, id, T0)).toBeNull();
    expect(await deps.db.select().from(projectImages)).toEqual([]);
  });
});
