import { describe, expect, test } from "vitest";
import { getAdminPost, savePostTranslation } from "../../src/lib/server/content/admin/posts";
import {
  getAdminProject,
  saveProjectTranslation,
} from "../../src/lib/server/content/admin/projects";
import { days, makePost, makeProject, T0 } from "../helpers/db";
import { adminDeps, form } from "./helpers";

const postForm = (id: number, fields: Record<string, string>) =>
  form({ id: String(id), locale: "en", title: "Hello", intent: "draft", ...fields });

describe("the English-first rule holds after later edits", () => {
  test("saving an English unpublish is rejected while French is published", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Bonjour", state: "published", publishedAt: days(-1) },
      ],
    });
    const result = await savePostTranslation(deps, postForm(id, { intent: "unpublish" }));
    expect(result).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr" },
    });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.statuses.en).toBe("published");
  });

  test("rescheduling English after a scheduled French is rejected", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", state: "scheduled", scheduledAt: days(1) },
        { locale: "fr", title: "Bonjour", state: "scheduled", scheduledAt: days(2) },
      ],
    });
    const result = await savePostTranslation(
      deps,
      postForm(id, { intent: "schedule", scheduledAt: days(3).toISOString() }),
    );
    expect(result).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr" },
    });
  });

  test("a project's English unpublish is rejected the same way, and allowed once French is a draft", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [
        { locale: "en", title: "Site", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Site FR", state: "published", publishedAt: days(-1) },
        { locale: "vi", title: "Site VI", state: "scheduled", scheduledAt: days(4) },
      ],
    });
    const unpublishEnglish = form({
      id: String(id),
      locale: "en",
      title: "Site",
      intent: "unpublish",
    });
    expect(await saveProjectTranslation(deps, unpublishEnglish)).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr, vi" },
    });
    for (const locale of ["fr", "vi"]) {
      const draft = form({ id: String(id), locale, title: "Site", intent: "draft" });
      expect(await saveProjectTranslation(deps, draft)).toEqual({ ok: true });
    }
    expect(await saveProjectTranslation(deps, unpublishEnglish)).toEqual({ ok: true });
    expect((await getAdminProject(deps.db, id, T0))?.statuses).toMatchObject({ en: "draft" });
  });
});
