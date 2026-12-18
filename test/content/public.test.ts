import { describe, expect, test } from "vitest";
import {
  getPost,
  getProfile,
  getProject,
  getResume,
  likePattern,
  listExperience,
  listPosts,
  listProjects,
  listSkillGroups,
  listTags,
} from "../../src/lib/server/content/public";
import {
  createTestDb,
  days,
  makeExperience,
  makePost,
  makeProfile,
  makeProject,
  makeResume,
  makeSkillGroup,
  makeTag,
  T0,
} from "../helpers/db";

const now = T0;

describe("public queries", () => {
  test("public queries hide drafts and not-yet-due scheduled translations everywhere", async () => {
    const db = await createTestDb();
    const shown = await makeTag(db, [
      { locale: "en", name: "Shown" },
      { locale: "fr", name: "Visible" },
    ]);
    const hidden = await makeTag(db, [{ locale: "en", name: "Hidden" }]);
    // Public in en (published) and fr (scheduled, due now); draft in vi.
    await makeProject(db, {
      tagIds: [shown],
      translations: [
        {
          locale: "en",
          title: "Live",
          slug: "live",
          state: "published",
          publishedAt: days(-2),
          bodyMd: "needle",
        },
        {
          locale: "fr",
          title: "Vivant",
          slug: "vivant",
          state: "scheduled",
          scheduledAt: now,
          bodyMd: "needle",
        },
        { locale: "vi", title: "Song", slug: "song", bodyMd: "needle" },
      ],
    });
    // en scheduled for tomorrow; fr draft. Never public at `now`.
    await makeProject(db, {
      tagIds: [hidden],
      translations: [
        {
          locale: "en",
          title: "Soon",
          slug: "soon",
          state: "scheduled",
          scheduledAt: days(1),
          bodyMd: "needle",
        },
        { locale: "fr", title: "Bientot", slug: "bientot", bodyMd: "needle" },
      ],
    });
    await makePost(db, {
      tagIds: [shown],
      translations: [
        {
          locale: "en",
          title: "Post live",
          slug: "post-live",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "needle",
        },
        {
          locale: "fr",
          title: "Article futur",
          slug: "article-futur",
          state: "scheduled",
          scheduledAt: days(2),
          bodyMd: "needle",
        },
      ],
    });
    await makePost(db, {
      tagIds: [hidden],
      translations: [
        {
          locale: "en",
          title: "Post draft",
          slug: "post-draft",
          bodyMd: "needle",
        },
      ],
    });

    // Lists
    expect((await listProjects(db, { locale: "en", now })).map((p) => p.slug)).toEqual(["live"]);
    expect((await listProjects(db, { locale: "fr", now })).map((p) => p.slug)).toEqual(["vivant"]);
    expect(await listProjects(db, { locale: "vi", now })).toEqual([]);
    expect((await listPosts(db, { locale: "en", now })).map((p) => p.slug)).toEqual(["post-live"]);
    expect(await listPosts(db, { locale: "fr", now })).toEqual([]);

    // Search
    expect((await listProjects(db, { locale: "en", now, q: "needle" })).map((p) => p.slug)).toEqual(
      ["live"],
    );
    expect((await listPosts(db, { locale: "en", now, q: "needle" })).map((p) => p.slug)).toEqual([
      "post-live",
    ]);
    expect(await listProjects(db, { locale: "vi", now, q: "needle" })).toEqual([]);

    // Tag filter
    expect(await listProjects(db, { locale: "en", now, tag: "hidden" })).toEqual([]);
    expect(await listPosts(db, { locale: "en", now, tag: "hidden" })).toEqual([]);
    expect(
      (await listProjects(db, { locale: "fr", now, tag: "visible" })).map((p) => p.slug),
    ).toEqual(["vivant"]);

    // Tag lists
    expect(await listTags(db, { locale: "en", now, kind: "project" })).toEqual([
      { slug: "shown", name: "Shown" },
    ]);
    expect(await listTags(db, { locale: "en", now, kind: "post" })).toEqual([
      { slug: "shown", name: "Shown" },
    ]);
    expect(await listTags(db, { locale: "fr", now, kind: "post" })).toEqual([]);
    expect(await listTags(db, { locale: "vi", now, kind: "project" })).toEqual([]);

    // Details
    expect(await getProject(db, { locale: "en", slug: "soon", now })).toBeNull();
    expect(await getProject(db, { locale: "vi", slug: "song", now })).toBeNull();
    expect(await getPost(db, { locale: "en", slug: "post-draft", now })).toBeNull();
    expect(await getPost(db, { locale: "fr", slug: "article-futur", now })).toBeNull();

    // Alternates (hreflang)
    expect((await getProject(db, { locale: "en", slug: "live", now }))?.alternates).toEqual([
      { locale: "en", slug: "live" },
      { locale: "fr", slug: "vivant" },
    ]);
    expect((await getPost(db, { locale: "en", slug: "post-live", now }))?.alternates).toEqual([
      { locale: "en", slug: "post-live" },
    ]);

    // Becomes public once due.
    expect((await listProjects(db, { locale: "en", now: days(1) })).map((p) => p.slug)).toEqual([
      "soon",
      "live",
    ]);
  });

  test("lists never cross locales and slugs resolve only in their own locale", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Hello",
          slug: "hello",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "shared word",
        },
        {
          locale: "fr",
          title: "Bonjour",
          slug: "bonjour",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "mot",
        },
      ],
    });
    expect(await listPosts(db, { locale: "fr", now, q: "shared" })).toEqual([]);
    expect(await getPost(db, { locale: "fr", slug: "hello", now })).toBeNull();
    expect(await getPost(db, { locale: "vi", slug: "hello", now })).toBeNull();
  });

  test("project list puts featured first, then newest", async () => {
    const db = await createTestDb();
    const pub = (title: string, at: Date) => ({
      locale: "en" as const,
      title,
      state: "published" as const,
      publishedAt: at,
    });
    await makeProject(db, { translations: [pub("Old", days(-30))] });
    await makeProject(db, { translations: [pub("New", days(-1))] });
    await makeProject(db, {
      featuredPosition: 2,
      translations: [pub("Second", days(-20))],
    });
    await makeProject(db, {
      featuredPosition: 1,
      translations: [pub("First", days(-40))],
    });
    await makeProject(db, {
      translations: [
        {
          locale: "en",
          title: "Due",
          state: "scheduled",
          scheduledAt: days(-5),
        },
      ],
    });
    const list = await listProjects(db, { locale: "en", now });
    expect(list.map((p) => [p.title, p.featured])).toEqual([
      ["First", true],
      ["Second", true],
      ["New", false],
      ["Due", false],
      ["Old", false],
    ]);
    expect(list.find((p) => p.title === "Due")?.date).toEqual(days(-5));
    expect((await listProjects(db, { locale: "en", now, limit: 2 })).map((p) => p.title)).toEqual([
      "First",
      "Second",
    ]);
  });

  test("search escapes LIKE wildcards and matches title, summary or body", async () => {
    const db = await createTestDb();
    const pub = {
      locale: "en" as const,
      state: "published" as const,
      publishedAt: days(-1),
    };
    await makePost(db, {
      translations: [{ ...pub, title: "100% done", slug: "a" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "1000 done", slug: "b" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "snake_case", slug: "c" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "snakeXcase", slug: "d" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "back\\slash", slug: "e" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "Plain", slug: "f", excerpt: "in Excerpt" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "Body", slug: "g", bodyMd: "deep inside body" }],
    });
    const slugs = async (q: string) =>
      (await listPosts(db, { locale: "en", now, q })).map((p) => p.slug);
    expect(await slugs("100%")).toEqual(["a"]);
    expect(await slugs("snake_case")).toEqual(["c"]);
    expect(await slugs("back\\slash")).toEqual(["e"]);
    expect(await slugs("excerpt")).toEqual(["f"]);
    expect(await slugs("INSIDE")).toEqual(["g"]);
    expect(await slugs("   ")).toHaveLength(7);
    expect(likePattern(`  ${"x".repeat(150)}  `)).toBe(`%${"x".repeat(100)}%`);
    expect(likePattern("a%b_c\\d")).toBe("%a\\%b\\_c\\\\d%");
  });

  test("tag filter uses the localized slug and an unknown tag gives an empty list", async () => {
    const db = await createTestDb();
    const tag = await makeTag(db, [
      { locale: "en", name: "Design" },
      { locale: "fr", name: "Conception" },
    ]);
    const other = await makeTag(db, [{ locale: "en", name: "Astro" }]);
    await makePost(db, {
      tagIds: [tag, other],
      translations: [
        {
          locale: "en",
          title: "Tagged",
          state: "published",
          publishedAt: days(-1),
        },
        {
          locale: "fr",
          title: "Etiquete",
          state: "published",
          publishedAt: days(-1),
        },
      ],
    });
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Untagged",
          state: "published",
          publishedAt: days(-2),
        },
      ],
    });
    expect((await listPosts(db, { locale: "en", now, tag: "design" })).map((p) => p.title)).toEqual(
      ["Tagged"],
    );
    expect(await listPosts(db, { locale: "en", now, tag: "conception" })).toEqual([]);
    expect(await listPosts(db, { locale: "en", now, tag: "nope" })).toEqual([]);
    const [fr] = await listPosts(db, { locale: "fr", now, tag: "conception" });
    // The en-only tag has no fr translation and is omitted from fr cards.
    expect(fr.tags).toEqual([{ slug: "conception", name: "Conception" }]);
    expect((await listPosts(db, { locale: "en", now }))[0].tags).toEqual([
      { slug: "astro", name: "Astro" },
      { slug: "design", name: "Design" },
    ]);
  });

  test("project detail returns body, links and ordered images", async () => {
    const db = await createTestDb();
    await makeProject(db, {
      role: "Lead",
      liveUrl: "https://example.com",
      images: [{ key: "a.png", alt: "A" }, { key: "b.png" }],
      translations: [
        {
          locale: "en",
          title: "Site",
          slug: "site",
          state: "published",
          publishedAt: days(-1),
          bodyHtml: "<p>Hi</p>",
          summary: "Sum",
        },
      ],
    });
    expect(await getProject(db, { locale: "en", slug: "site", now })).toMatchObject({
      slug: "site",
      title: "Site",
      summary: "Sum",
      role: "Lead",
      bodyHtml: "<p>Hi</p>",
      liveUrl: "https://example.com",
      sourceUrl: null,
      featured: false,
      date: days(-1),
      images: [
        { key: "a.png", alt: "A" },
        { key: "b.png", alt: "" },
      ],
    });
  });

  test("profile links keep only http and https URLs when read", async () => {
    const db = await createTestDb();
    await makeProfile(db, {
      links: [
        { label: "GitHub", url: "https://github.com/me" },
        { label: "Bad", url: "javascript:alert(1)" },
        { label: "Data", url: "data:text/html,x" },
        { label: "Broken", url: "not a url" },
      ],
      translations: [{ locale: "en", displayName: "Me", headline: "Engineer" }],
    });
    expect((await getProfile(db, "en")).links).toEqual([
      { label: "GitHub", url: "https://github.com/me" },
    ]);
  });

  test("profile, experience, skills and résumé read only the requested locale", async () => {
    const db = await createTestDb();
    expect(await getProfile(db, "en")).toEqual({
      email: null,
      links: [],
      portraitKey: null,
      translation: null,
      locales: [],
    });
    await makeProfile(db, {
      email: "me@example.com",
      links: [{ label: "GitHub", url: "https://github.com/me" }],
      translations: [
        { locale: "en", displayName: "Me", headline: "Engineer" },
        { locale: "vi", displayName: "Tôi", headline: "Kỹ sư" },
      ],
    });
    expect(await getProfile(db, "fr")).toMatchObject({
      email: "me@example.com",
      links: [{ label: "GitHub", url: "https://github.com/me" }],
      translation: null,
      locales: ["en", "vi"],
    });
    expect((await getProfile(db, "vi")).translation?.displayName).toBe("Tôi");

    await makeExperience(db, {
      organization: "Old Co",
      position: 3,
      startedOn: "2019-01",
      endedOn: "2021-06",
      translations: [{ locale: "en", role: "Dev" }],
    });
    await makeExperience(db, {
      organization: "Now Co",
      position: 1,
      startedOn: "2023-02",
      translations: [
        { locale: "en", role: "Lead" },
        { locale: "fr", role: "Responsable" },
      ],
    });
    await makeExperience(db, {
      organization: "Mid Co",
      position: 2,
      startedOn: "2021-07",
      endedOn: "2023-01",
      translations: [{ locale: "en", role: "Senior" }],
    });
    expect((await listExperience(db, "en")).map((e) => e.organization)).toEqual([
      "Now Co",
      "Mid Co",
      "Old Co",
    ]);
    expect(await listExperience(db, "fr")).toEqual([
      {
        id: expect.any(Number),
        organization: "Now Co",
        organizationUrl: null,
        location: "",
        startedOn: "2023-02",
        endedOn: null,
        role: "Responsable",
        summaryHtml: "",
      },
    ]);

    await makeSkillGroup(db, {
      position: 2,
      translations: [{ locale: "en", name: "Tools" }],
      skills: ["Docker", "Git"],
    });
    await makeSkillGroup(db, {
      position: 1,
      translations: [
        { locale: "en", name: "Languages" },
        { locale: "fr", name: "Langages" },
      ],
      skills: ["TypeScript"],
    });
    expect(await listSkillGroups(db, "en")).toEqual([
      { id: expect.any(Number), name: "Languages", skills: ["TypeScript"] },
      { id: expect.any(Number), name: "Tools", skills: ["Docker", "Git"] },
    ]);
    expect((await listSkillGroups(db, "fr")).map((g) => g.name)).toEqual(["Langages"]);

    expect(await getResume(db, "en")).toBeNull();
    await makeResume(db, {
      translations: [
        {
          locale: "en",
          title: "Résumé",
          pdfKey: "0123456789abcdef0123456789abcdef.pdf",
        },
      ],
    });
    expect(await getResume(db, "en")).toEqual({
      title: "Résumé",
      description: "",
      pdfKey: "0123456789abcdef0123456789abcdef.pdf",
      updatedAt: T0,
    });
    expect(await getResume(db, "fr")).toBeNull();
  });
});
