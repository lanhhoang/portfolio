import { expect, test } from "vitest";
import { loadPreview } from "../../src/lib/server/content/admin/preview";
import { days, makePost, makeProject, T0 } from "../helpers/db";
import { adminDeps } from "./helpers";

test("a preview returns the stored html whatever the state, and null for a missing translation", async () => {
  const { db } = await adminDeps();
  const postId = await makePost(db, {
    translations: [{ locale: "en", title: "Hidden", bodyMd: "secret", state: "draft" }],
  });
  const projectId = await makeProject(db, {
    translations: [
      { locale: "en", title: "Later", state: "scheduled", scheduledAt: days(2), summary: "Soon" },
    ],
  });
  expect(await loadPreview(db, { type: "post", id: postId, locale: "en", now: T0 })).toMatchObject({
    title: "Hidden",
    bodyHtml: "<p>secret</p>",
    status: "draft",
  });
  expect(
    await loadPreview(db, { type: "project", id: projectId, locale: "en", now: T0 }),
  ).toMatchObject({ lead: "Soon", status: "scheduled" });
  expect(await loadPreview(db, { type: "post", id: postId, locale: "fr", now: T0 })).toBeNull();
  expect(await loadPreview(db, { type: "post", id: 99, locale: "en", now: T0 })).toBeNull();
});
