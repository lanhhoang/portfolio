import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import {
  getAdminProfile,
  saveProfile,
  saveProfileTranslation,
} from "../../src/lib/server/content/admin/profile";
import { getProfile } from "../../src/lib/server/content/public";
import { profile, profileTranslations } from "../../src/lib/server/db/schema";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

describe("admin profile", () => {
  test("the first save creates the singleton with links, email and portrait", async () => {
    const deps = await adminDeps();
    const result = await saveProfile(
      deps,
      form({
        email: "me@example.com",
        linkLabel: ["GitHub", "", "LinkedIn"],
        linkUrl: ["https://github.com/me", "", "https://linkedin.com/in/me"],
        portrait: pngFile("me.png"),
      }),
    );
    expect(result).toEqual({ ok: true });
    const saved = await getAdminProfile(deps.db);
    expect(saved.email).toBe("me@example.com");
    expect(saved.links).toEqual([
      { label: "GitHub", url: "https://github.com/me" },
      { label: "LinkedIn", url: "https://linkedin.com/in/me" },
    ]);
    expect(saved.portraitKey).toMatch(/^[a-f0-9]{32}\.png$/);
    expect(await deps.storage.get(saved.portraitKey as string)).not.toBeNull();
  });

  test("a bad link names the row, keeps every row and saves nothing", async () => {
    const deps = await adminDeps();
    const result = await saveProfile(
      deps,
      form({
        email: "me@example.com",
        linkLabel: ["GitHub", "Site"],
        linkUrl: ["https://github.com/me", "javascript:alert(1)"],
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      errors: { links: "Link 2: enter a full URL starting with http:// or https://." },
    });
    if (!result.ok) {
      expect(JSON.parse(result.values.links)).toHaveLength(2);
      expect(result.values.email).toBe("me@example.com");
    }
    expect(await deps.db.select().from(profile)).toHaveLength(0);
  });

  test("a bad email, a PDF portrait and a label without a URL are field errors", async () => {
    const deps = await adminDeps();
    expect(await saveProfile(deps, form({ email: "nope" }))).toMatchObject({
      ok: false,
      errors: { email: "Enter a valid email address." },
    });
    expect(await saveProfile(deps, form({ email: "", portrait: pdfFile() }))).toMatchObject({
      ok: false,
      errors: { portrait: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect(
      await saveProfile(deps, form({ email: "", linkLabel: ["Only label"], linkUrl: [""] })),
    ).toMatchObject({ ok: false, errors: { links: "Link 1: enter both a label and a URL." } });
  });

  test("saving again keeps the portrait unless removal is ticked", async () => {
    const deps = await adminDeps();
    await saveProfile(deps, form({ email: "", portrait: pngFile() }));
    await saveProfile(deps, form({ email: "a@b.co" }));
    expect((await getAdminProfile(deps.db)).portraitKey).not.toBeNull();
    await saveProfile(deps, form({ email: "a@b.co", removePortrait: "on" }));
    expect((await getAdminProfile(deps.db)).portraitKey).toBeNull();
  });

  test("a translation renders the biography and shows up publicly", async () => {
    const deps = await adminDeps();
    const result = await saveProfileTranslation(
      deps,
      form({
        locale: "fr",
        displayName: "Lanh",
        headline: "Ingénieur produit",
        bioMd: "Bonjour **tout le monde** <script>x</script>",
      }),
    );
    expect(result).toEqual({ ok: true });
    const [row] = await deps.db
      .select()
      .from(profileTranslations)
      .where(eq(profileTranslations.locale, "fr"));
    expect(row.bioHtml).toContain("<strong>tout le monde</strong>");
    expect(row.bioHtml).not.toContain("script");
    expect((await getAdminProfile(deps.db)).statuses).toEqual({
      en: "missing",
      fr: "saved",
      vi: "missing",
    });
    const publicProfile = await getProfile(deps.db, "fr");
    expect(publicProfile.translation?.displayName).toBe("Lanh");
  });

  test("a translation without a display name keeps the input", async () => {
    const deps = await adminDeps();
    expect(
      await saveProfileTranslation(deps, form({ locale: "vi", displayName: " ", headline: "x" })),
    ).toEqual({
      ok: false,
      errors: { displayName: "Enter a display name." },
      values: { locale: "vi", displayName: " ", headline: "x" },
    });
  });
});
