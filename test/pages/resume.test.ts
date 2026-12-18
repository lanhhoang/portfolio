import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memoryStorage } from "../../src/lib/server/storage";
import { createTestDb, days, makeExperience, makeProfile, makeResume } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown, storage: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  getStorage: () => holder.storage,
  siteUrl: () => new URL("https://example.test"),
}));

import Resume from "../../src/pages/[locale]/resume.astro";
import { GET as pdf } from "../../src/pages/[locale]/resume.pdf";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const KEY = `${"a".repeat(32)}.pdf`;
const call = (locale: string) =>
  pdf({ params: { locale } } as unknown as Parameters<typeof pdf>[0]);

test("resume pdf streams the stored file and is 404 when there is none", async () => {
  const db = await createTestDb();
  const storage = memoryStorage();
  holder.db = db;
  holder.storage = storage;
  await storage.put(KEY, new Uint8Array([37, 80, 68, 70, 45]), "application/pdf");
  await makeResume(db, {
    translations: [
      { locale: "en", title: "Résumé", pdfKey: KEY },
      { locale: "fr", title: "CV" },
      { locale: "vi", title: "Hồ sơ", pdfKey: `${"b".repeat(32)}.pdf` },
    ],
  });

  const ok = await call("en");
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("application/pdf");
  expect(ok.headers.get("content-disposition")).toBe("inline");
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
  expect([...new Uint8Array(await ok.arrayBuffer())]).toEqual([37, 80, 68, 70, 45]);

  expect((await call("fr")).status).toBe(404); // translation without a PDF
  expect((await call("vi")).status).toBe(404); // key not in storage
  expect((await call("zz")).status).toBe(404); // not a locale
});

test("resume pdf refuses a stored key that is not a pdf", async () => {
  const db = await createTestDb();
  const storage = memoryStorage();
  holder.db = db;
  holder.storage = storage;
  // MEDIA_KEY also accepts image keys; an image must never be served as application/pdf.
  const image = `${"c".repeat(32)}.png`;
  await storage.put(image, new Uint8Array([137, 80, 78, 71]), "image/png");
  await makeResume(db, { translations: [{ locale: "en", title: "Résumé", pdfKey: image }] });
  expect((await call("en")).status).toBe(404);
});

test("resume page links the pdf only when one is stored and speaks the page language", async () => {
  const db = await createTestDb();
  holder.db = db;
  holder.storage = memoryStorage();
  await makeResume(db, {
    translations: [
      { locale: "en", title: "Résumé", description: "My CV", pdfKey: KEY },
      { locale: "fr", title: "CV" },
    ],
  });
  await makeProfile(db, {
    translations: [{ locale: "en", displayName: "Lan", headline: "Engineer" }],
  });
  await makeExperience(db, {
    organization: "Acme",
    startedOn: "2022-03",
    translations: [{ locale: "en", role: "Lead engineer" }],
  });
  const container = await AstroContainer.create();
  const render = (locale: string) =>
    container.renderToString(Resume, {
      params: { locale },
      request: new Request(`http://localhost/${locale}/resume`),
    });

  const en = await render("en");
  expect(en).toContain('href="/en/resume.pdf"');
  expect(en).toContain("Lead engineer");
  expect(en).toContain('<link rel="canonical" href="https://example.test/en/resume">');
  expect(en).toContain("<title>Résumé — Lan</title>");
  expect(en).not.toContain("Updated");

  const fr = await render("fr");
  expect(fr).not.toContain("resume.pdf");
  expect(fr).toContain("Aucun PDF n’est disponible dans cette langue.");
  expect(fr).not.toContain("Lead engineer");

  const viHtml = await render("vi");
  expect(viHtml).toContain("data-missing-translation");
  expect(viHtml).toContain('content="noindex"');
});

test("resume page does not link a stored key the pdf route would refuse", async () => {
  const db = await createTestDb();
  holder.db = db;
  holder.storage = memoryStorage();
  await makeResume(db, {
    translations: [{ locale: "en", title: "Résumé", pdfKey: `${"c".repeat(32)}.png` }],
  });
  const container = await AstroContainer.create();
  const en = await container.renderToString(Resume, {
    params: { locale: "en" },
    request: new Request("http://localhost/en/resume"),
  });
  expect(en).not.toContain("resume.pdf");
});
