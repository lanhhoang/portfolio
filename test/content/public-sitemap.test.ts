import { expect, test } from "vitest";
import {
  getProject,
  getSitemapData,
  listExperience,
  listPublicDocuments,
  listPublicLocales,
  listResumeLocales,
} from "../../src/lib/server/content/public";
import {
  createTestDb,
  days,
  makeExperience,
  makePost,
  makeProfile,
  makeProject,
  makeResume,
  T0,
} from "../helpers/db";

const now = T0;

test("public documents and locales follow the public predicate", async () => {
  const db = await createTestDb();
  const id = await makePost(db, {
    translations: [
      { locale: "en", title: "A", slug: "a", state: "published", publishedAt: days(-1) },
      { locale: "vi", title: "B", slug: "b", state: "scheduled", scheduledAt: days(-1) },
      { locale: "fr", title: "C", slug: "c" },
    ],
  });
  await makePost(db, {
    translations: [
      { locale: "fr", title: "Later", slug: "later", state: "scheduled", scheduledAt: days(2) },
    ],
  });
  expect(await listPublicLocales(db, { now, kind: "post" })).toEqual(["en", "vi"]);
  expect(await listPublicLocales(db, { now, kind: "project" })).toEqual([]);
  expect(await listPublicDocuments(db, { now, kind: "post" })).toEqual([
    {
      id,
      alternates: [
        { locale: "en", slug: "a" },
        { locale: "vi", slug: "b" },
      ],
      updatedAt: T0,
    },
  ]);
});

test("profile and résumé locales come from their translations", async () => {
  const db = await createTestDb();
  expect(await listResumeLocales(db)).toEqual([]);
  await makeProfile(db, {
    translations: [
      { locale: "en", displayName: "Lan", headline: "Engineer" },
      { locale: "fr", displayName: "Lan", headline: "Ingénieur" },
    ],
  });
  await makeResume(db, {
    translations: [
      { locale: "vi", title: "Hồ sơ" },
      { locale: "en", title: "Résumé" },
    ],
  });
  expect(await listResumeLocales(db)).toEqual(["en", "vi"]);
  const data = await getSitemapData(db, now);
  expect(data.profileLocales).toEqual(["en", "fr"]);
  expect(data.resumeLocales).toEqual(["en", "vi"]);
  expect(data.projects).toEqual([]);
});

test("project and organization links are rechecked as http(s) when read", async () => {
  const db = await createTestDb();
  await makeProject(db, {
    liveUrl: "javascript:alert(1)",
    sourceUrl: "https://github.com/lan/site",
    translations: [
      { locale: "en", title: "Site", slug: "site", state: "published", publishedAt: days(-1) },
    ],
  });
  const project = await getProject(db, { locale: "en", slug: "site", now });
  expect(project?.liveUrl).toBeNull();
  expect(project?.sourceUrl).toBe("https://github.com/lan/site");

  await makeExperience(db, {
    organization: "Bad",
    organizationUrl: "javascript:alert(1)",
    startedOn: "2020-01",
    position: 0,
    translations: [{ locale: "en", role: "Engineer" }],
  });
  await makeExperience(db, {
    organization: "Good",
    organizationUrl: "https://acme.example",
    startedOn: "2021-01",
    position: 1,
    translations: [{ locale: "en", role: "Lead" }],
  });
  expect((await listExperience(db, "en")).map((e) => e.organizationUrl)).toEqual([
    null,
    "https://acme.example",
  ]);
});

test("a document's updatedAt is never earlier than the moment it became public", async () => {
  const db = await createTestDb();
  // Saved at T0, scheduled for two days later, read once due: lastmod is the publish moment.
  await makePost(db, {
    translations: [
      { locale: "en", title: "Due", slug: "due", state: "scheduled", scheduledAt: days(2) },
    ],
  });
  const [doc] = await listPublicDocuments(db, { now: days(5), kind: "post" });
  expect(doc?.updatedAt).toEqual(days(2));
});
