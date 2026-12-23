import { beforeAll, expect, test } from "vitest";
import { languageRedirect } from "../../src/lib/server/content/language-redirect";
import type { Db } from "../../src/lib/server/db/client";
import { createTestDb, days, makePost, makeProject, T0 } from "../helpers/db";

const live = { state: "published", publishedAt: days(-1) } as const;
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", ...live },
      { locale: "fr", title: "Bonjour", ...live },
    ],
  });
  await makePost(db, { translations: [{ locale: "fr", title: "Seul", ...live }] });
  await makePost(db, {
    translations: [
      { locale: "en", title: "Secret", ...live },
      { locale: "fr", title: "Brouillon" },
    ],
  });
  await makeProject(db, {
    translations: [
      { locale: "en", title: "Live", ...live },
      { locale: "fr", title: "Vivant", ...live },
    ],
  });
});

test.each<[string, string, string?]>([
  ["/fr", "/en"],
  ["/fr/about", "/en/about"],
  ["/fr/blog?tag=x&q=y", "/en/blog"],
  ["/fr/contact?sent=1", "/en/contact?sent=1"],
  ["/fr/contact?sent=2", "/en/contact"],
  ["/fr/about?sent=1", "/en/about"],
  ["/fr/resume.pdf", "/en/resume"],
  ["/fr/blog/bonjour", "/en/blog/hello", "bonjour"],
  ["/fr/blog/seul", "/en/blog", "seul"],
  ["/fr/blog/brouillon", "/en/blog", "brouillon"],
  ["/fr/projects/inconnu", "/en/projects", "inconnu"],
  ["/fr/projects/vivant", "/en/projects/live", "vivant"],
])("with French off, %s goes to %s", async (path, target, slug) => {
  const url = new URL(path, "http://localhost");
  expect(await languageRedirect(db, { url, slug, from: "fr", to: "en", now: T0 })).toBe(target);
});
