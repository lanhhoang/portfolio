import { describe, expect, test } from "vitest";
import {
  getAdminResume,
  removeResumePdf,
  saveResumeTranslation,
} from "../../src/lib/server/content/admin/resume";
import { getResume } from "../../src/lib/server/content/public";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

describe("admin résumé", () => {
  test("a locale gets a title, description and PDF; saving without a file keeps the PDF", async () => {
    const deps = await adminDeps();
    await saveResumeTranslation(
      deps,
      form({ locale: "en", title: "Résumé", description: "One page", pdf: pdfFile() }),
    );
    const first = (await getAdminResume(deps.db)).translations[0];
    expect(first.pdfKey).toMatch(/^[a-f0-9]{32}\.pdf$/);
    expect(await deps.storage.get(first.pdfKey as string)).toMatchObject({
      contentType: "application/pdf",
    });
    await saveResumeTranslation(deps, form({ locale: "en", title: "CV", description: "" }));
    const second = (await getAdminResume(deps.db)).translations[0];
    expect(second).toMatchObject({ title: "CV", pdfKey: first.pdfKey });
    expect(await getResume(deps.db, "en")).toMatchObject({ title: "CV", pdfKey: first.pdfKey });
  });

  test("a non-PDF is a field error and nothing is saved", async () => {
    const deps = await adminDeps();
    expect(
      await saveResumeTranslation(deps, form({ locale: "fr", title: "CV", pdf: pngFile() })),
    ).toMatchObject({ ok: false, errors: { pdf: "File must be PDF." } });
    expect((await getAdminResume(deps.db)).translations).toEqual([]);
  });

  test("removing the PDF clears the link for that locale only", async () => {
    const deps = await adminDeps();
    await saveResumeTranslation(deps, form({ locale: "en", title: "A", pdf: pdfFile("a.pdf") }));
    await saveResumeTranslation(deps, form({ locale: "fr", title: "B", pdf: pdfFile("b.pdf") }));
    await removeResumePdf(deps, form({ locale: "fr" }));
    const { translations, statuses } = await getAdminResume(deps.db);
    expect(translations.find((t) => t.locale === "en")?.pdfKey).not.toBeNull();
    expect(translations.find((t) => t.locale === "fr")?.pdfKey).toBeNull();
    expect(statuses).toEqual({ en: "saved", fr: "saved", vi: "missing" });
  });
});
