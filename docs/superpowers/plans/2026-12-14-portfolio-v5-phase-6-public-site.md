# Portfolio v5 Phase 6: Public Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build every remaining public page on Phase 5's layout: Work (list, search, tag chips, detail), Journal (list, search, tag chips, detail), About, Résumé (page and stored PDF), plus SEO (canonical, `hreflang` for public translations only, Open Graph, JSON-LD, `sitemap.xml`, `robots.txt`). The admin preview pages render the same detail components the public sees.

**Usable result:** A visitor opens `/en/projects`, filters by tag or searches, reads a project, switches to French on a page that has a French translation and lands on the French slug; `/fr/blog` lists only French posts and `/vi/blog` none of them. `/vi/about` without a Vietnamese profile shows the localized chrome, the missing-translation notice and `noindex`. `/en/resume` shows the résumé and links `/en/resume.pdf`, which streams the stored PDF (404 when none). `/sitemap.xml` lists only public translations with `xhtml:link` alternates, `/robots.txt` blocks `/admin`. Every page carries an absolute canonical URL built from `SITE_URL`.

**Architecture:** Pages read only through Phase 2's `public.ts` queries (which apply `publicWhere`) plus four small read helpers added here for the sitemap. `src/lib/server/seo.ts` holds pure builders (canonical, `hreflang`, Open Graph, JSON-LD, sitemap XML, robots) that take the site URL as an argument; one `SeoHead.astro` component renders them into Phase 5's `head` slot of `PublicLayout`. Detail bodies render through `ProjectArticle.astro` / `PostArticle.astro`, shared by the public pages and the admin preview. Page tests render the real `.astro` pages with `experimental_AstroContainer` over an in-memory database (only `src/lib/server/context` is mocked), so search/tag/locale behaviour is tested at page level, not just in queries.

**Tech Stack:** Astro 7.5, Tailwind CSS 4, Drizzle + `@libsql/client` (tests: `:memory:`), Vitest 5, Playwright 1.66, Biome 2.6.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§6 missing content and navigation, §7 search and filtering, §9 public experience, §10 SEO, §13 tests)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts (Public queries, Public UI, Storage). The parent wins on conflict; edit both in one commit. Differences are listed under "Parent plan changes needed".

**Branch:** `YYYYMMDD-v5-public-site` (`date +%Y%m%d` at creation), from `master` after Phase 5 (`-v5-design-direction`) merges. One phase, one PR.

**Depends on (earlier phases, by contract name):**

- Phase 1: `src/lib/i18n/locales.ts` (`LOCALES`, `DEFAULT_LOCALE`, `Locale`, `isLocale`, `LOCALE_LABELS`), middleware (non-`en|fr|vi` first segment → 404; sets the `locale` cookie), `astro.config.mjs` `security.csp`, `playwright.config.ts`, `vitest.config.ts`, `biome.json`.
- Phase 2: `getDb()`, `getStorage()`, `siteUrl()` (`src/lib/server/context.ts`); `Storage`, `memoryStorage()`; `publicWhere`; public queries `listProjects`, `getProject`, `listPosts`, `getPost`, `listTags`, `getProfile`, `listExperience`, `listSkillGroups`, `getResume`, `likePattern` and the types `Alternate`, `TagRef`, `ProjectCard`, `ProjectDetail`, `PostCard`, `PostDetail`, `ListFilter` (`src/lib/server/content/public.ts`); `MEDIA_KEY`; `createTestDb`, `T0`, `days`, `makeProject`, `makePost`, `makeTag`, `makeProfile`, `makeExperience`, `makeSkillGroup`, `makeResume` (`test/helpers/db.ts`).
- Phase 3: `e2e/fixtures.ts` (`login`, `resetAuthState`, `sql`).
- Phase 4: the preview route `src/pages/admin/preview/[type]/[id]/[locale].astro` (singular `project|post`), `loadPreview` in `src/lib/server/content/admin/preview.ts`, `e2e/admin-cms.spec.ts`, `/media/[key].ts`.
- Phase 5: `src/layouts/PublicLayout.astro` (props `locale, title, description, alternates, path, noindex?, jsonLd?, owner?`, named slot `head`; it already renders `<meta name="robots" content="noindex">` and the JSON-LD scripts), `src/components/public/{LanguageSwitcher,MissingTranslation,ProjectCard,PostCard}.astro`, `src/lib/routes.ts` (`routes`), `src/lib/public/owner.ts` (`ownerFrom`), `src/lib/i18n/dictionaries/{en,fr,vi}.ts` + `t.ts` (`dictionary`), the token utilities (`text-title`, `text-lede`, `bg-surface`, `border-line`, `text-muted`, …) and `test/i18n/dictionaries.test.ts`.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders.
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `npx --yes prettier@3 --check <file>`.

Phase 6 additions:

- **Absolute URLs come from `siteUrl()`** (parent fact 20), never from `Astro.url.origin`: canonical, `hreflang`, Open Graph, JSON-LD and the sitemap. Redirects and in-page links stay site-relative paths from `routes`.
- **`hreflang`, the language switcher and the sitemap list only translations that pass `publicWhere`.** Alternates always come from the query that applied the predicate (`ProjectDetail.alternates`, `PostDetail.alternates`, `listPublicDocuments`), never from a table scan in a page.
- **Search and tag filters run only inside the active locale** and never reach a page as raw SQL: pages pass `q` and `tag` to `ListFilter`; the Phase 2 queries own `LIKE`, escaping and the locale join.
- **No client JavaScript is added by this phase.** Search is a `GET` form, tag chips are links, the résumé PDF is a link.
- **Markdown bodies are stored HTML** (`bodyHtml`, `bioHtml`, `summaryHtml`) rendered with `set:html`; the pages never import `src/lib/content/markdown.ts`.
- **New dictionary keys go into `en.ts`, `fr.ts` and `vi.ts` in the same commit** as the page that uses them (Task 6.3 adds all of this phase's keys at once so each later task compiles).

## Review Focus

Parent item 1 plus phase-local items, each pinned to a named test that exists verbatim below.

1. **Not-yet-due scheduled or draft content leaking** through list, detail, search, tag filter, tag list, sitemap or `hreflang` alternates. Phase 6 test `"sitemap lists only public translations"` (Task 6.2); the list/detail page tests in Tasks 6.4–6.5 repeat the draft and scheduled cases at page level.
2. **Search and tag filters never cross locales or expose unpublished rows, at page level.** Tests `"projects search and tag filter stay inside the page locale and hide unpublished rows"` (Task 6.4) and `"journal search and tag filter stay inside the page locale and hide unpublished rows"` (Task 6.5).
3. **`hreflang` and the language switcher list only public translations; canonical and OG URLs are absolute from `SITE_URL`.** Tests `"hreflang lists only the public translations of a detail page"` (Task 6.2), `"a project detail page links only its public translations and has an absolute canonical"` (Task 6.4), e2e `"visitor switches language on a detail page"` (Task 6.10).
4. **Missing translations and missing files never render as something else.** Tests `"about without a translated profile shows the notice and noindex and no English content"` (Task 6.6), `"resume pdf streams the stored file and is 404 when there is none"` (Task 6.7), `"a draft or scheduled detail page is a 404"` (Tasks 6.4, 6.5) and e2e `"the French post is visible under /fr/blog and absent under /vi/blog"` (Task 6.10, extends Phase 4's `admin-cms` flow).

## File map (this phase)

| File                                                                                                                                                                                                            | Responsibility                                                                    | Task |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---- |
| `src/lib/server/content/public.ts` (modify), `test/content/public-sitemap.test.ts`                                                                                                                              | `listPublicLocales`, `listPublicDocuments`, `listResumeLocales`, `getSitemapData` | 6.1  |
| `src/lib/server/seo.ts`, `test/seo/head.test.ts`, `test/seo/sitemap.test.ts`                                                                                                                                    | Canonical, `hreflang`, OG, JSON-LD, sitemap XML, robots                           | 6.2  |
| `src/lib/i18n/dictionaries/{en,fr,vi}.ts` (modify), `src/lib/i18n/format.ts`, `src/styles/global.css` (prose rules), `src/components/public/{SeoHead,SearchForm,TagChips}.astro`, `test/pages/seo-head.test.ts` | This phase's strings, date formatting, head tags, search and tag UI               | 6.3  |
| `src/lib/public/articles.ts`, `src/components/public/ProjectArticle.astro`, `src/pages/[locale]/projects/index.astro`, `src/pages/[locale]/projects/[slug].astro`, `test/pages/projects.test.ts`                | Work list and detail                                                              | 6.4  |
| `src/components/public/PostArticle.astro`, `src/pages/[locale]/blog/index.astro`, `src/pages/[locale]/blog/[slug].astro`, `test/pages/blog.test.ts`                                                             | Journal list and detail                                                           | 6.5  |
| `src/components/public/{ExperienceList,SkillList}.astro`, `src/pages/[locale]/about.astro`, `test/pages/about.test.ts`                                                                                          | About                                                                             | 6.6  |
| `src/lib/routes.ts` (modify), `src/pages/[locale]/resume.astro`, `src/pages/[locale]/resume.pdf.ts`, `src/lib/server/resume-pdf.ts`, `test/pages/resume.test.ts`                                                | Résumé page and PDF stream                                                        | 6.7  |
| `src/pages/sitemap.xml.ts`, `src/pages/robots.txt.ts`, `test/pages/seo-endpoints.test.ts`                                                                                                                       | Sitemap and robots endpoints                                                      | 6.8  |
| `src/lib/server/content/admin/preview.ts` (modify), `src/pages/admin/preview/[type]/[id]/[locale].astro` (modify), `test/admin/preview-article.test.ts`                                                         | Preview renders the public article components                                     | 6.9  |
| `e2e/public-site.spec.ts`, `e2e/admin-cms.spec.ts` (modify)                                                                                                                                                     | Browser flows                                                                     | 6.10 |
| `README.md`                                                                                                                                                                                                     | What works                                                                        | 6.11 |

## Builder calls made in this plan

- **Two alternates lists per page.** `PublicLayout`'s `alternates` drives the language switcher; `SeoHead`'s `alternates` drives `<link rel="alternate" hreflang>`. Detail pages pass the same query-provided list to both (public translations only). Index, About and Résumé pages exist in all three languages (localized chrome plus an empty state or notice), so the switcher gets `"all"` (Phase 5 semantics, same as home), while `hreflang` gets only the locales that have public content (`listPublicLocales`, `profile.locales`, `listResumeLocales`). A page whose own locale has no content is `noindex` and so has no canonical and no `hreflang` (spec §6).
- **Filtered lists are `noindex`.** A page with `?q=` is `noindex`; a `?tag=` page is indexable and its canonical drops the query (so it points at the unfiltered list). Search results are not content worth indexing; tag pages are harmless duplicates that canonicalise.
- **Search is a plain `GET` form** (`role="search"`, `maxlength="100"`); tag chips are links that keep the current `q`. No JavaScript. Unknown tag → the empty state (the query returns `[]`), not a 404.
- **`SeoHead.astro` goes in `PublicLayout`'s `head` slot** and does not emit `robots` or JSON-LD: Phase 5's layout already renders `noindex` and `jsonLd`. It builds absolute URLs through `buildHead` with `siteUrl()` (fact 20); a test renders it on a `192.168.x.y` request URL and asserts no LAN address leaks.
- **JSON-LD:** `Person` on About (only when the profile is translated), `BlogPosting` on post details. Home keeps Phase 5's markup (no JSON-LD there); adding `Person` to home is a one-line follow-up the owner can ask for. `BlogPosting.author` is the profile's display name in the page locale, omitted when not translated.
- **Sitemap content:** home and About for locales with a profile translation, Résumé for locales with a résumé translation, `/projects` and `/blog` for locales with at least one public item, and every detail translation that passes `publicWhere`, each with `xhtml:link` alternates only when the item has more than one public translation. No `/contact` (Phase 7 adds it). `lastmod` is the newest `updatedAt` among the item's public translations. The sitemap reads through `getSitemapData`, which uses `publicWhere` and `getProfile`.
- **No cover images in lists** (Phase 5 decision stands); detail pages show the cover above the body and use it for `og:image`. Images carry no `width`/`height` because the schema does not store dimensions (accepted layout shift, `max-w-full h-auto`).
- **Markdown styling** is one `.prose-body` rule set in `global.css`, scoped to `:root[data-theme]`; code highlighting uses weight and italic only (no new colours), so the AA contrast test needs no new token.
- **`/:locale/resume.pdf`** answers through `resumePdfResponse(db, storage, locale)`: 404 when there is no translation, no `pdfKey`, a key that fails `MEDIA_KEY`, or a missing file. It sends `Content-Type: application/pdf`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff` and `Cache-Control: no-cache` (not the immutable header of `/media/<key>`, because the URL stays the same when the PDF is replaced).
- **Admin preview uses `PublicLayout` plus the public article components**, so the owner sees the real chrome, type and prose. The test ids change from Phase 4's `preview-title`/`preview-body` to `article-title`/`article-body` (the components own them); Task 6.9 updates Phase 4's e2e. The preview is `noindex`, has `alternates="none"` and sits under `/admin`, so the middleware's `Cache-Control: no-store` and guard apply.
- **Test technique.** Page tests render the real `.astro` page with `experimental_AstroContainer` over `createTestDb()`, mock only `src/lib/server/context` (`getDb`, `getStorage`, `siteUrl`) and freeze `Date` with `vi.useFakeTimers({ toFake: ["Date"] })` (pages call `new Date()`). `renderToResponse` gives the 404 status for a page that returns `new Response(null, { status: 404 })`.
- **e2e data** is inserted with Phase 3's `sql()` fixture into the shared `tmp/e2e-data` database using ids from 9001 up (explicit ids; each `sql()` call opens its own connection, so `last_insert_rowid()` is not usable).
- **Unverified (verify during execution):** (a) `<SeoHead slot="head" … />` placing tags in the layout's `head` slot (the Phase 5 test uses a string slot; the Task 6.4 page tests assert it); (b) the French and Vietnamese strings are drafts for the owner to review; (c) Playwright flows were not run (the spike has no Chromium on this host; run `pnpm e2e:docker` in Task 6.11); (d) the admin preview swap needs Phase 4's files and was not built in the spike.

## Checked (spike, 2026-12-15, `/tmp/v5spike/p6` and `/tmp/v5spike/p6b`)

- `seo.ts` builders, the sitemap XML and `robots` text, and the four read helpers in `public.ts` against `createTestDb()`: the `"sitemap lists only public translations"` test (including the "once due, scheduled translations join" step), the head tests and the `SeoHead` container test passed (11 tests in `p6b`; 16 with the Phase 2 public tests in `p6`).
- A page rendered with `AstroContainer.renderToString` over an in-memory database, with `src/lib/server/context` mocked and `Date` frozen: query string `?q=&tag=` reaches `Astro.url.searchParams`, the French render does not contain the English rows or the English-only tag, and `renderToResponse` returns status 404 for a scheduled-not-due slug.
- `SeoHead` rendered for a request URL on `http://192.168.1.20:4321` produced only `https://example.test/...` URLs.

---

## Phase 6: Public site

### Task 6.1: Sitemap read helpers in `public.ts`

**Files:**

- Modify: `src/lib/server/content/public.ts`
- Test: `test/content/public-sitemap.test.ts`

**Interfaces:**

- Consumes: `publicWhere`, the Phase 2 tables, `getProfile`, `byLocaleOrder` (private in `public.ts`).
- Produces: `PublicKind`, `listPublicLocales(db, { now, kind })`, `PublicDocument`, `listPublicDocuments(db, { now, kind })`, `listResumeLocales(db)`, `SitemapData`, `getSitemapData(db, now)`. These are additions to the parent's Public queries contract (see Parent plan changes needed).

- [ ] **Step 1: Write the failing test.**

`test/content/public-sitemap.test.ts`:

<!-- prettier-ignore -->
````ts
import { expect, test } from "vitest";
import {
  getSitemapData,
  listPublicDocuments,
  listPublicLocales,
  listResumeLocales,
} from "../../src/lib/server/content/public";
import { createTestDb, days, makePost, makeProfile, makeResume, T0 } from "../helpers/db";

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
    translations: [{ locale: "fr", title: "Later", slug: "later", state: "scheduled", scheduledAt: days(2) }],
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
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/content/public-sitemap.test.ts`
Expected: FAIL, `listPublicLocales is not a function` (the imports are missing from `public.ts`).

- [ ] **Step 3: Implement.** Append to `src/lib/server/content/public.ts` (the imports of `asc`, `eq`, `LOCALES`, the tables and `publicWhere` already exist from Phase 2; add `resumeTranslations` to the schema import only if Phase 2's file does not already import it, it does for `getResume`):

<!-- prettier-ignore -->
````ts

export type PublicKind = "project" | "post";

/** Locales with at least one public project (or post) translation, in LOCALES order. */
export async function listPublicLocales(
  db: Db,
  a: { now: Date; kind: PublicKind },
): Promise<Locale[]> {
  const table = a.kind === "project" ? projectTranslations : postTranslations;
  const rows = await db
    .selectDistinct({ locale: table.locale })
    .from(table)
    .where(publicWhere(table, a.now));
  return LOCALES.filter((l) => rows.some((r) => r.locale === l));
}

export interface PublicDocument {
  id: number;
  alternates: Alternate[]; // public translations only, LOCALES order
  updatedAt: Date; // newest updatedAt among the public translations
}

/** One entry per project (or post) with at least one public translation. */
export async function listPublicDocuments(
  db: Db,
  a: { now: Date; kind: PublicKind },
): Promise<PublicDocument[]> {
  const rows =
    a.kind === "project"
      ? await db
          .select({
            id: projectTranslations.projectId,
            locale: projectTranslations.locale,
            slug: projectTranslations.slug,
            updatedAt: projectTranslations.updatedAt,
          })
          .from(projectTranslations)
          .where(publicWhere(projectTranslations, a.now))
          .orderBy(asc(projectTranslations.projectId))
      : await db
          .select({
            id: postTranslations.postId,
            locale: postTranslations.locale,
            slug: postTranslations.slug,
            updatedAt: postTranslations.updatedAt,
          })
          .from(postTranslations)
          .where(publicWhere(postTranslations, a.now))
          .orderBy(asc(postTranslations.postId));
  const byId = new Map<number, PublicDocument>();
  for (const r of rows) {
    const doc = byId.get(r.id) ?? { id: r.id, alternates: [], updatedAt: r.updatedAt };
    doc.alternates.push({ locale: r.locale, slug: r.slug });
    if (r.updatedAt > doc.updatedAt) doc.updatedAt = r.updatedAt;
    byId.set(r.id, doc);
  }
  return [...byId.values()].map((d) => ({ ...d, alternates: d.alternates.sort(byLocaleOrder) }));
}

/** Locales with a résumé translation, in LOCALES order. */
export async function listResumeLocales(db: Db): Promise<Locale[]> {
  const rows = await db
    .select({ locale: resumeTranslations.locale })
    .from(resumeTranslations)
    .where(eq(resumeTranslations.resumeId, 1));
  return LOCALES.filter((l) => rows.some((r) => r.locale === l));
}

export interface SitemapData {
  profileLocales: Locale[];
  resumeLocales: Locale[];
  projectLocales: Locale[];
  postLocales: Locale[];
  projects: PublicDocument[];
  posts: PublicDocument[];
}

/** Everything the sitemap needs, read through the public predicate. */
export async function getSitemapData(db: Db, now: Date): Promise<SitemapData> {
  const [profileRow, resumeLocales, projectLocales, postLocales, projectDocs, postDocs] =
    await Promise.all([
      getProfile(db, "en"),
      listResumeLocales(db),
      listPublicLocales(db, { now, kind: "project" }),
      listPublicLocales(db, { now, kind: "post" }),
      listPublicDocuments(db, { now, kind: "project" }),
      listPublicDocuments(db, { now, kind: "post" }),
    ]);
  return {
    profileLocales: profileRow.locales,
    resumeLocales,
    projectLocales,
    postLocales,
    projects: projectDocs,
    posts: postDocs,
  };
}
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/content/public-sitemap.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  2 passed (2)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/content/public.ts test/content/public-sitemap.test.ts
git commit -m "feat(content): sitemap read helpers behind the public predicate"
```

### Task 6.2: SEO builders, sitemap XML and robots

**Files:**

- Create: `src/lib/server/seo.ts`
- Test: `test/seo/head.test.ts`, `test/seo/sitemap.test.ts`

**Interfaces:**

- Consumes: `Alternate`, `SitemapData` (Task 6.1), `LOCALES`, `DEFAULT_LOCALE`, `Locale`.
- Produces: `PathFn`, `AlternatesProp` (`Alternate[] | "all" | "none"`, the layout's `alternates` type), `OG_LOCALES`, `absoluteUrl(site, path)`, `expandAlternates`, `HeadData`, `buildHead(input)`, `jsonLdText`, `personJsonLd`, `blogPostingJsonLd`, `sitemapXml(data, site)`, `robotsTxt(site)`. All pure; the site URL is always an argument.

- [ ] **Step 1: Write the failing tests.**

`test/seo/head.test.ts`:

<!-- prettier-ignore -->
````ts
import type { Locale } from "../../src/lib/i18n/locales";
import { describe, expect, test } from "vitest";
import {
  blogPostingJsonLd,
  buildHead,
  expandAlternates,
  jsonLdText,
  personJsonLd,
} from "../../src/lib/server/seo";

const site = new URL("https://example.test");
const paths = {
  post: (l: Locale, slug?: string) => `/${l}/blog/${slug ?? ""}`,
  about: (l: Locale) => `/${l}/about`,
  projects: (l: Locale) => `/${l}/projects`,
};

describe("head", () => {
  test("hreflang lists only the public translations of a detail page", () => {
    const head = buildHead({
      site,
      pathname: "/fr/blog/bonjour",
      locale: "fr",
      title: "Bonjour",
      description: "d",
      alternates: [
        { locale: "fr", slug: "bonjour" },
        { locale: "en", slug: "hello" },
      ],
      path: paths.post,
    });
    expect(head.canonical).toBe("https://example.test/fr/blog/bonjour");
    expect(head.robots).toBeNull();
    expect(head.hreflang).toEqual([
      { hreflang: "en", href: "https://example.test/en/blog/hello" },
      { hreflang: "fr", href: "https://example.test/fr/blog/bonjour" },
      { hreflang: "x-default", href: "https://example.test/en/blog/hello" },
    ]);
    expect(head.og).toContainEqual({ property: "og:locale", content: "fr_FR" });
    expect(head.og).toContainEqual({ property: "og:locale:alternate", content: "en_US" });
    expect(head.og.some((m) => m.content === "vi_VN")).toBe(false);
  });

  test("a page public in one locale has a canonical and no hreflang alternates", () => {
    const head = buildHead({
      site,
      pathname: "/en/blog/hello",
      locale: "en",
      title: "Hello",
      description: "d",
      alternates: [{ locale: "en", slug: "hello" }],
      path: paths.post,
    });
    expect(head.canonical).toBe("https://example.test/en/blog/hello");
    expect(head.hreflang).toEqual([{ hreflang: "en", href: "https://example.test/en/blog/hello" }]);
  });

  test("noindex pages have no canonical and no hreflang", () => {
    const head = buildHead({
      site,
      pathname: "/vi/about",
      locale: "vi",
      title: "About",
      description: "d",
      alternates: [{ locale: "en", slug: "" }],
      path: paths.about,
      noindex: true,
    });
    expect(head).toMatchObject({ canonical: null, robots: "noindex", hreflang: [] });
  });

  test("canonical drops the query string", () => {
    const head = buildHead({
      site,
      pathname: "/en/projects",
      locale: "en",
      title: "Work",
      description: "d",
      alternates: "all",
      path: paths.projects,
    });
    expect(head.canonical).toBe("https://example.test/en/projects");
    expect(head.hreflang.map((l) => l.hreflang)).toEqual(["en", "fr", "vi", "x-default"]);
  });

  test("expandAlternates orders by locale and handles all and none", () => {
    expect(expandAlternates("none")).toEqual([]);
    expect(expandAlternates("all").map((a) => a.locale)).toEqual(["en", "fr", "vi"]);
    expect(
      expandAlternates([
        { locale: "vi", slug: "b" },
        { locale: "en", slug: "a" },
      ]),
    ).toEqual([
      { locale: "en", slug: "a" },
      { locale: "vi", slug: "b" },
    ]);
  });

  test("json-ld escapes angle brackets and builds Person and BlogPosting", () => {
    expect(jsonLdText({ name: "</script><script>x" })).toBe('{"name":"\\u003c/script>\\u003cscript>x"}');
    expect(
      personJsonLd({
        site,
        locale: "en",
        name: "Lan",
        jobTitle: "Product engineer",
        url: "/en/about",
        email: "me@example.test",
        portraitKey: null,
        sameAs: ["https://github.com/lan"],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Lan",
      jobTitle: "Product engineer",
      url: "https://example.test/en/about",
      email: "mailto:me@example.test",
      sameAs: ["https://github.com/lan"],
    });
    expect(
      blogPostingJsonLd({
        site,
        locale: "fr",
        url: "/fr/blog/bonjour",
        headline: "Bonjour",
        description: "Extrait",
        datePublished: new Date("2026-06-01T12:00:00Z"),
        dateModified: new Date("2026-06-02T12:00:00Z"),
        coverKey: `${"a".repeat(32)}.webp`,
        authorName: "Lan",
        tags: ["Astro"],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: "Bonjour",
      description: "Extrait",
      inLanguage: "fr",
      url: "https://example.test/fr/blog/bonjour",
      mainEntityOfPage: "https://example.test/fr/blog/bonjour",
      datePublished: "2026-06-01T12:00:00.000Z",
      dateModified: "2026-06-02T12:00:00.000Z",
      image: `https://example.test/media/${"a".repeat(32)}.webp`,
      author: { "@type": "Person", name: "Lan" },
      keywords: "Astro",
    });
  });
});
````

`test/seo/sitemap.test.ts`:

<!-- prettier-ignore -->
````ts
import { describe, expect, test } from "vitest";
import { getSitemapData } from "../../src/lib/server/content/public";
import { robotsTxt, sitemapXml } from "../../src/lib/server/seo";
import { createTestDb, days, makePost, makeProfile, makeProject, makeResume, T0 } from "../helpers/db";

const now = T0;
const site = new URL("https://example.test");

function locs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

describe("sitemap", () => {
  test("sitemap lists only public translations", async () => {
    const db = await createTestDb();
    await makeProfile(db, {
      translations: [
        { locale: "en", displayName: "Lan", headline: "Product engineer" },
        { locale: "fr", displayName: "Lan", headline: "Ingénieur produit" },
      ],
    });
    await makeResume(db, { translations: [{ locale: "en", title: "Résumé" }] });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Live", slug: "live", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Vivant", slug: "vivant", state: "scheduled", scheduledAt: now },
        { locale: "vi", title: "Song", slug: "song" },
      ],
    });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Soon", slug: "soon", state: "scheduled", scheduledAt: days(1) },
      ],
    });
    await makePost(db, {
      translations: [
        { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
        { locale: "fr", title: "Bonjour", slug: "bonjour", state: "scheduled", scheduledAt: days(3) },
        { locale: "vi", title: "Xin chao", slug: "xin-chao", state: "draft" },
      ],
    });
    await makePost(db, { translations: [{ locale: "en", title: "Draft", slug: "draft" }] });

    const xml = sitemapXml(await getSitemapData(db, now), site);

    expect(locs(xml)).toEqual([
      "https://example.test/en",
      "https://example.test/fr",
      "https://example.test/en/about",
      "https://example.test/fr/about",
      "https://example.test/en/resume",
      "https://example.test/en/projects",
      "https://example.test/fr/projects",
      "https://example.test/en/blog",
      "https://example.test/en/projects/live",
      "https://example.test/fr/projects/vivant",
      "https://example.test/en/blog/hello",
    ]);
    for (const hidden of ["song", "soon", "bonjour", "xin-chao", "/draft", "example.test/vi/", "example.test/vi<"]) {
      expect(xml).not.toContain(hidden);
    }
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="fr" href="https://example.test/fr/projects/vivant"/>',
    );
    // A post public in one locale only has no alternates.
    expect(xml).not.toMatch(/blog\/hello<\/loc><lastmod>[^<]+<\/lastmod><xhtml:link/);

    // Once due, the scheduled translations join.
    const later = locs(sitemapXml(await getSitemapData(db, days(3)), site));
    expect(later).toContain("https://example.test/en/projects/soon");
    expect(later).toContain("https://example.test/fr/blog/bonjour");
    expect(later).not.toContain("https://example.test/vi/blog/xin-chao");
  });

  test("robots allows the site, blocks admin and points at the sitemap", () => {
    expect(robotsTxt(site)).toBe(
      "User-agent: *\nDisallow: /admin\nAllow: /\n\nSitemap: https://example.test/sitemap.xml\n",
    );
  });
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/seo`
Expected: FAIL, `Cannot find module '../../src/lib/server/seo'`.

- [ ] **Step 3: Implement `src/lib/server/seo.ts`.** `buildHead` rules: a `noindex` page has no canonical and no `hreflang`; `hreflang` lists exactly the given alternates (public translations) when the current locale is among them, plus `x-default` pointing at the English entry when English is listed and there is more than one entry; the canonical drops query and hash. `sitemapXml` takes `SitemapData` (already filtered by `publicWhere`) and never queries.

`src/lib/server/seo.ts`:

<!-- prettier-ignore -->
````ts
import { DEFAULT_LOCALE, LOCALES, type Locale } from "../i18n/locales";
import type { Alternate, SitemapData } from "./content/public";

/** Builds a public URL path for a locale; `slug` is used only by detail pages. */
export type PathFn = (locale: Locale, slug?: string) => string;

export type AlternatesProp = Alternate[] | "all" | "none";

export const OG_LOCALES: Record<Locale, string> = { en: "en_US", fr: "fr_FR", vi: "vi_VN" };

/** Absolute URL for a site-relative path, without query or hash. */
export function absoluteUrl(site: URL, path: string): string {
  const url = new URL(path, site);
  url.search = "";
  url.hash = "";
  return url.href;
}

/** Expands the layout's `alternates` prop to concrete locale/slug pairs in LOCALES order. */
export function expandAlternates(alternates: AlternatesProp): Alternate[] {
  if (alternates === "none") return [];
  if (alternates === "all") return LOCALES.map((locale) => ({ locale, slug: "" }));
  return [...alternates].sort((a, b) => LOCALES.indexOf(a.locale) - LOCALES.indexOf(b.locale));
}

export interface HeadLink {
  hreflang: string;
  href: string;
}

export interface HeadData {
  canonical: string | null;
  robots: string | null;
  hreflang: HeadLink[];
  og: { property: string; content: string }[];
}

export interface HeadInput {
  site: URL;
  pathname: string;
  locale: Locale;
  title: string;
  description: string;
  alternates: AlternatesProp;
  path: PathFn;
  noindex?: boolean;
  ogType?: "website" | "article";
  ogImage?: string | null;
}

/**
 * Canonical, robots, hreflang and Open Graph for one page.
 * noindex pages get no canonical and no hreflang. hreflang lists only the given alternates
 * (public translations) plus x-default → English when English is among them, and only when
 * the current locale is among them too.
 */
export function buildHead(input: HeadInput): HeadData {
  const noindex = input.noindex === true;
  const alternates = expandAlternates(input.alternates);
  const listed = alternates.some((a) => a.locale === input.locale);
  const canonical = noindex ? null : absoluteUrl(input.site, input.pathname);
  const hreflang: HeadLink[] =
    noindex || !listed
      ? []
      : alternates.map((a) => ({
          hreflang: a.locale,
          href: absoluteUrl(input.site, input.path(a.locale, a.slug || undefined)),
        }));
  const english = hreflang.find((l) => l.hreflang === DEFAULT_LOCALE);
  if (english && hreflang.length > 1) hreflang.push({ hreflang: "x-default", href: english.href });
  const og = [
    { property: "og:type", content: input.ogType ?? "website" },
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:url", content: absoluteUrl(input.site, input.pathname) },
    { property: "og:locale", content: OG_LOCALES[input.locale] },
    ...hreflang
      .filter((l) => l.hreflang !== input.locale && l.hreflang !== "x-default")
      .map((l) => ({ property: "og:locale:alternate", content: OG_LOCALES[l.hreflang as Locale] })),
  ];
  if (input.ogImage) og.push({ property: "og:image", content: absoluteUrl(input.site, input.ogImage) });
  return { canonical, robots: noindex ? "noindex" : null, hreflang, og };
}

/** JSON for a `<script type="application/ld+json">`; `<` is escaped so stored text cannot close the tag. */
export function jsonLdText(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export interface PersonInput {
  site: URL;
  locale: Locale;
  name: string;
  jobTitle: string;
  url: string; // site-relative
  email: string | null;
  portraitKey: string | null;
  sameAs: string[];
}

export function personJsonLd(p: PersonInput): object {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: p.name,
    jobTitle: p.jobTitle,
    url: absoluteUrl(p.site, p.url),
    ...(p.email ? { email: `mailto:${p.email}` } : {}),
    ...(p.portraitKey ? { image: absoluteUrl(p.site, `/media/${p.portraitKey}`) } : {}),
    ...(p.sameAs.length > 0 ? { sameAs: p.sameAs } : {}),
  };
}

export interface BlogPostingInput {
  site: URL;
  locale: Locale;
  url: string; // site-relative
  headline: string;
  description: string;
  datePublished: Date;
  dateModified: Date;
  coverKey: string | null;
  authorName: string | null;
  tags: string[];
}

export function blogPostingJsonLd(p: BlogPostingInput): object {
  const url = absoluteUrl(p.site, p.url);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.headline,
    description: p.description,
    inLanguage: p.locale,
    url,
    mainEntityOfPage: url,
    datePublished: p.datePublished.toISOString(),
    dateModified: p.dateModified.toISOString(),
    ...(p.coverKey ? { image: absoluteUrl(p.site, `/media/${p.coverKey}`) } : {}),
    ...(p.authorName ? { author: { "@type": "Person", name: p.authorName } } : {}),
    ...(p.tags.length > 0 ? { keywords: p.tags.join(", ") } : {}),
  };
}

function escapeXml(text: string): string {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface SitemapEntry {
  loc: string;
  lastmod: Date | null;
  alternates: HeadLink[];
}

function group(site: URL, locales: Locale[], path: (l: Locale) => string): SitemapEntry[] {
  const links = locales.map((l) => ({ hreflang: l, href: absoluteUrl(site, path(l)) }));
  return links.map((l) => ({ loc: l.href, lastmod: null, alternates: locales.length > 1 ? links : [] }));
}

/** sitemap.xml with xhtml:link alternates; every URL comes from public data only. */
export function sitemapXml(data: SitemapData, site: URL): string {
  const entries: SitemapEntry[] = [
    ...group(site, data.profileLocales, (l) => `/${l}`),
    ...group(site, data.profileLocales, (l) => `/${l}/about`),
    ...group(site, data.resumeLocales, (l) => `/${l}/resume`),
    ...group(site, data.projectLocales, (l) => `/${l}/projects`),
    ...group(site, data.postLocales, (l) => `/${l}/blog`),
  ];
  for (const [docs, segment] of [
    [data.projects, "projects"],
    [data.posts, "blog"],
  ] as const) {
    for (const doc of docs) {
      const links = doc.alternates.map((a) => ({
        hreflang: a.locale,
        href: absoluteUrl(site, `/${a.locale}/${segment}/${a.slug}`),
      }));
      for (const link of links) {
        entries.push({
          loc: link.href,
          lastmod: doc.updatedAt,
          alternates: links.length > 1 ? links : [],
        });
      }
    }
  }
  const body = entries
    .map((e) => {
      const lastmod = e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : "";
      const alts = e.alternates
        .map((a) => `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${escapeXml(a.href)}"/>`)
        .join("");
      return `<url><loc>${escapeXml(e.loc)}</loc>${lastmod}${alts}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}

export function robotsTxt(site: URL): string {
  return `User-agent: *\nDisallow: /admin\nAllow: /\n\nSitemap: ${absoluteUrl(site, "/sitemap.xml")}\n`;
}
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/seo && pnpm check; echo EXIT=$?`
Expected: `Tests  8 passed (8)` across the two files (head 6, sitemap 2), `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/seo.ts test/seo
git commit -m "feat(seo): canonical, hreflang, Open Graph, JSON-LD, sitemap and robots builders"
```

### Task 6.3: Dictionary keys, date formatting, head tags, search form, tag chips and prose styles

**Files:**

- Create: `src/lib/i18n/format.ts`, `src/lib/public/articles.ts`, `src/components/public/SeoHead.astro`, `SearchForm.astro`, `TagChips.astro`
- Modify: `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `src/styles/global.css`
- Test: `test/i18n/format.test.ts`, `test/pages/seo-head.test.ts` (plus Phase 5's `test/i18n/dictionaries.test.ts`, unchanged)

**Interfaces:**

- Consumes: `buildHead`, `AlternatesProp`, `PathFn` (Task 6.2), `siteUrl()`, `dictionary`, `TagRef`.
- Produces: `formatDate`, `formatYearMonth`, `formatPeriod`, `isoDate`; `ProjectArticleData`, `PostArticleData`; `SeoHead` props `{ locale, title, description, alternates, path, noindex?, ogType?, ogImage? }`; `SearchForm` `{ locale, action, q?, tag? }`; `TagChips` `{ locale, base, tags, active?, q? }`; dictionary groups `work`, `journal`, `search`, `about`, `resume`; the `.prose-body` rules.

- [ ] **Step 1: Write the failing tests.**

`test/i18n/format.test.ts`:

<!-- prettier-ignore -->
````ts
import { expect, test } from "vitest";
import { formatDate, formatPeriod, formatYearMonth, isoDate } from "../../src/lib/i18n/format";

test("dates are formatted in UTC in the page language", () => {
  const date = new Date("2026-06-01T23:30:00Z");
  expect(formatDate(date, "en")).toBe("June 1, 2026");
  expect(formatDate(date, "fr")).toBe("1 juin 2026");
  expect(formatDate(date, "vi")).toBe("1 tháng 6, 2026");
  expect(isoDate(date)).toBe("2026-06-01");
});

test("calendar months and periods keep the open end as the localized word for present", () => {
  expect(formatYearMonth("2024-03", "en")).toBe("Mar 2024");
  expect(formatYearMonth("2024-03-15", "en")).toBe("Mar 2024");
  expect(formatPeriod("2022-03", null, "en", "present")).toBe("Mar 2022 – present");
  expect(formatPeriod("2019-01", "2021-12", "en", "present")).toBe("Jan 2019 – Dec 2021");
  expect(formatPeriod(null, null, "en", "present")).toBe("");
});
````

`test/pages/seo-head.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test, vi } from "vitest";

vi.mock("../../src/lib/server/context", () => ({ siteUrl: () => new URL("https://example.test") }));

import SeoHead from "../../src/components/public/SeoHead.astro";

const path = (l: "en" | "fr" | "vi", slug?: string) => `/${l}/blog/${slug ?? ""}`;

async function render(props: Record<string, unknown>, url: string) {
  const container = await AstroContainer.create();
  return container.renderToString(SeoHead, { props, request: new Request(url) });
}

test("the head tags use absolute urls from SITE_URL, not the request origin", async () => {
  const html = await render(
    {
      locale: "fr",
      title: "Bonjour",
      description: "Salut",
      alternates: [
        { locale: "en", slug: "hello" },
        { locale: "fr", slug: "bonjour" },
      ],
      path,
      ogType: "article",
      ogImage: "/media/cover.webp",
    },
    "http://192.168.1.20:4321/fr/blog/bonjour?utm=x",
  );
  expect(html).toContain('<link rel="canonical" href="https://example.test/fr/blog/bonjour">');
  expect(html).toContain('hreflang="en" href="https://example.test/en/blog/hello"');
  expect(html).toContain('hreflang="x-default" href="https://example.test/en/blog/hello"');
  expect(html).not.toContain('hreflang="vi"');
  expect(html).toContain('property="og:image" content="https://example.test/media/cover.webp"');
  expect(html).toContain('property="og:type" content="article"');
  expect(html).not.toContain("192.168");
});

test("a noindex page has no canonical and no hreflang", async () => {
  const html = await render(
    { locale: "vi", title: "T", description: "D", alternates: "all", path, noindex: true },
    "http://localhost/vi/about",
  );
  expect(html).not.toContain("canonical");
  expect(html).not.toContain("hreflang");
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/i18n/format.test.ts test/pages/seo-head.test.ts`
Expected: FAIL, `Cannot find module '../../src/lib/i18n/format'` and `'../../src/components/public/SeoHead.astro'`.

- [ ] **Step 3: Add this phase's strings to all three dictionaries.** Phase 5's `test/i18n/dictionaries.test.ts` fails if any locale lacks a key, and `astro check` fails on a missing key. The French and Vietnamese strings are drafts for the owner to review in the PR.

`src/lib/i18n/dictionaries/en.ts (insert before `cards: {`)`:

<!-- prettier-ignore -->
````ts
  work: {
    title: "Work",
    description: "Projects I have built, with the role I played and what shipped.",
    empty: "No projects published in English yet.",
    noMatch: "No projects match your search.",
    live: "Live site",
    source: "Source code",
    role: "Role",
    back: "All work",
  },
  journal: {
    title: "Journal",
    description: "Notes on building products and software.",
    empty: "No posts published in English yet.",
    noMatch: "No posts match your search.",
    published: "Published",
    updated: (date: string) => `Updated ${date}`,
    back: "All posts",
  },
  search: {
    label: "Search",
    button: "Search",
    clear: "Clear filters",
    tags: "Filter by tag",
    allTags: "All",
  },
  about: {
    title: "About",
    experience: "Experience",
    skills: "Skills",
    contact: "Get in touch",
  },
  resume: {
    title: "Résumé",
    description: "Experience and skills, with a PDF to download.",
    download: "Download the PDF",
    updated: (date: string) => `Updated ${date}`,
    experience: "Experience",
    skills: "Skills",
    noPdf: "No PDF is available in this language.",
  },
````

`src/lib/i18n/dictionaries/fr.ts (insert before `cards: {`)`:

<!-- prettier-ignore -->
````ts
  work: {
    title: "Réalisations",
    description: "Les projets que j’ai conçus, avec mon rôle et ce qui a été livré.",
    empty: "Aucun projet publié en français pour l’instant.",
    noMatch: "Aucun projet ne correspond à votre recherche.",
    live: "Site en ligne",
    source: "Code source",
    role: "Rôle",
    back: "Toutes les réalisations",
  },
  journal: {
    title: "Journal",
    description: "Notes sur la conception de produits et de logiciels.",
    empty: "Aucun article publié en français pour l’instant.",
    noMatch: "Aucun article ne correspond à votre recherche.",
    published: "Publié le",
    updated: (date: string) => `Mis à jour le ${date}`,
    back: "Tous les articles",
  },
  search: {
    label: "Rechercher",
    button: "Rechercher",
    clear: "Effacer les filtres",
    tags: "Filtrer par étiquette",
    allTags: "Toutes",
  },
  about: {
    title: "À propos",
    experience: "Expérience",
    skills: "Compétences",
    contact: "Me contacter",
  },
  resume: {
    title: "CV",
    description: "Expérience et compétences, avec un PDF à télécharger.",
    download: "Télécharger le PDF",
    updated: (date: string) => `Mis à jour le ${date}`,
    experience: "Expérience",
    skills: "Compétences",
    noPdf: "Aucun PDF n’est disponible dans cette langue.",
  },
````

`src/lib/i18n/dictionaries/vi.ts (insert before `cards: {`)`:

<!-- prettier-ignore -->
````ts
  work: {
    title: "Dự án",
    description: "Các dự án tôi đã xây dựng, vai trò của tôi và kết quả bàn giao.",
    empty: "Chưa có dự án nào bằng tiếng Việt.",
    noMatch: "Không có dự án nào khớp với tìm kiếm.",
    live: "Trang đang chạy",
    source: "Mã nguồn",
    role: "Vai trò",
    back: "Tất cả dự án",
  },
  journal: {
    title: "Bài viết",
    description: "Ghi chép về việc xây dựng sản phẩm và phần mềm.",
    empty: "Chưa có bài viết nào bằng tiếng Việt.",
    noMatch: "Không có bài viết nào khớp với tìm kiếm.",
    published: "Đăng ngày",
    updated: (date: string) => `Cập nhật ${date}`,
    back: "Tất cả bài viết",
  },
  search: {
    label: "Tìm kiếm",
    button: "Tìm",
    clear: "Xóa bộ lọc",
    tags: "Lọc theo thẻ",
    allTags: "Tất cả",
  },
  about: {
    title: "Giới thiệu",
    experience: "Kinh nghiệm",
    skills: "Kỹ năng",
    contact: "Liên hệ",
  },
  resume: {
    title: "Hồ sơ",
    description: "Kinh nghiệm và kỹ năng, kèm bản PDF để tải về.",
    download: "Tải bản PDF",
    updated: (date: string) => `Cập nhật ${date}`,
    experience: "Kinh nghiệm",
    skills: "Kỹ năng",
    noPdf: "Chưa có bản PDF bằng ngôn ngữ này.",
  },
````

- [ ] **Step 4: Implement formatting and the article data types.** `formatDate` and `formatYearMonth` format in UTC so a date never moves a day with the server's time zone.

`src/lib/i18n/format.ts`:

<!-- prettier-ignore -->
````ts
import type { Locale } from "./locales";

/** Long date in UTC, e.g. "June 1, 2026", "1 juin 2026", "1 tháng 6, 2026". */
export function formatDate(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/** "YYYY-MM" or "YYYY-MM-DD" as a short month and year, e.g. "Mar 2024", "mars 2024", "thg 3 2024". */
export function formatYearMonth(value: string, locale: Locale): string {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/** "Mar 2024 – Present"; null start → "". */
export function formatPeriod(
  start: string | null,
  end: string | null,
  locale: Locale,
  present: string,
): string {
  if (start === null) return end === null ? "" : formatYearMonth(end, locale);
  return `${formatYearMonth(start, locale)} – ${end === null ? present : formatYearMonth(end, locale)}`;
}

/** ISO date for <time datetime>. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
````

`src/lib/public/articles.ts`:

<!-- prettier-ignore -->
````ts
import type { TagRef } from "../server/content/public";

/** What a project article needs. Public pages pass a ProjectDetail; the admin preview passes less. */
export interface ProjectArticleData {
  title: string;
  summary: string;
  bodyHtml: string;
  role?: string | null;
  startedOn?: string | null;
  endedOn?: string | null;
  liveUrl?: string | null;
  sourceUrl?: string | null;
  coverKey?: string | null;
  images?: { key: string; alt: string }[];
  tags?: TagRef[];
}

/** What a post article needs. A draft previewed in admin has no date yet. */
export interface PostArticleData {
  title: string;
  excerpt: string;
  bodyHtml: string;
  date?: Date | null;
  updatedAt?: Date | null;
  coverKey?: string | null;
  tags?: TagRef[];
}
````

- [ ] **Step 5: Implement the head, search and tag components.** `SeoHead` goes into `PublicLayout`'s `head` slot (`<SeoHead slot="head" … />`). It does not print `robots` or JSON-LD (the layout does) and takes absolute URLs from `siteUrl()`.

`src/components/public/SeoHead.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { type AlternatesProp, buildHead, type PathFn } from "../../lib/server/seo";
import { siteUrl } from "../../lib/server/context";

interface Props {
  locale: Locale;
  title: string;
  description: string;
  /** Only the translations that are public; "all" for pages whose content exists in every locale. */
  alternates: AlternatesProp;
  path: PathFn;
  noindex?: boolean;
  ogType?: "website" | "article";
  /** Site-relative image path such as `/media/<key>`. */
  ogImage?: string | null;
}

const { locale, title, description, alternates, path, noindex, ogType, ogImage } = Astro.props;
// Absolute URLs come from SITE_URL (parent fact 20), never from Astro.url.origin.
const head = buildHead({
  site: siteUrl(),
  pathname: Astro.url.pathname,
  locale,
  title,
  description,
  alternates,
  path,
  noindex,
  ogType,
  ogImage,
});
---

{head.canonical && <link rel="canonical" href={head.canonical}>}
{head.hreflang.map((l) => <link rel="alternate" hreflang={l.hreflang} href={l.href}>)}
{head.og.map((m) => <meta property={m.property} content={m.content}>)}
<meta name="twitter:card" content={ogImage ? "summary_large_image" : "summary"}>
````

`src/components/public/SearchForm.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";

interface Props {
  locale: Locale;
  /** The list page the form submits to (GET). */
  action: string;
  q?: string;
  tag?: string;
}

const { locale, action, q = "", tag } = Astro.props;
const t = dictionary(locale);
---

<form method="get" action={action} role="search" class="flex flex-wrap items-center gap-3">
  <label for="q" class="sr-only">{t.search.label}</label>
  <input
    id="q"
    name="q"
    type="search"
    value={q}
    maxlength="100"
    autocomplete="off"
    class="min-h-11 w-full max-w-sm rounded-lg border border-line-strong bg-canvas px-3 sm:w-auto sm:flex-1"
  >
  {tag && <input type="hidden" name="tag" value={tag}>}
  <button
    type="submit"
    class="inline-flex min-h-11 items-center rounded-lg border-2 border-ink px-5 font-semibold hover:bg-surface"
  >
    {t.search.button}
  </button>
  {(q || tag) && (
    <a href={action} class="inline-flex min-h-11 items-center underline underline-offset-4">
      {t.search.clear}
    </a>
  )}
</form>
````

`src/components/public/TagChips.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import type { TagRef } from "../../lib/server/content/public";

interface Props {
  locale: Locale;
  /** The list page the chips link to. */
  base: string;
  tags: TagRef[];
  active?: string;
  /** Kept when a chip is chosen, so a search survives a tag change. */
  q?: string;
}

const { locale, base, tags, active, q } = Astro.props;
const t = dictionary(locale);
const hrefFor = (tag?: string) => {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (tag) params.set("tag", tag);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
};
const chip =
  "inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 hover:bg-surface aria-[current=true]:border-ink aria-[current=true]:font-semibold";
---

{tags.length > 0 && (
  <nav aria-label={t.search.tags}>
    <ul class="flex flex-wrap gap-2">
      <li>
        <a href={hrefFor()} aria-current={active ? undefined : "true"} class={chip}>
          {t.search.allTags}
        </a>
      </li>
      {tags.map((tag) => (
        <li>
          <a href={hrefFor(tag.slug)} aria-current={active === tag.slug ? "true" : undefined} class={chip}>
            {tag.name}
          </a>
        </li>
      ))}
    </ul>
  </nav>
)}
````

- [ ] **Step 6: Add the prose rules.** Append to `src/styles/global.css` (after Phase 5's rules; every selector is scoped to `:root[data-theme]`, so admin pages are unaffected).

`src/styles/global.css (append)`:

<!-- prettier-ignore -->
````css
/* Stored markdown HTML (already sanitized at save time). Scoped like every public rule. */
:root[data-theme] .prose-body {
  max-width: 65ch;
}
:root[data-theme] .prose-body > * + * {
  margin-top: 1.25em;
}
:root[data-theme] .prose-body :is(h2, h3, h4) {
  margin-top: 2em;
  font-weight: 650;
}
:root[data-theme] .prose-body h2 {
  font-size: 1.6rem;
}
:root[data-theme] .prose-body h3 {
  font-size: 1.3rem;
}
:root[data-theme] .prose-body a {
  text-decoration: underline;
  text-decoration-color: var(--accent);
  text-underline-offset: 0.2em;
}
:root[data-theme] .prose-body :is(ul, ol) {
  padding-left: 1.5em;
}
:root[data-theme] .prose-body ul {
  list-style: disc;
}
:root[data-theme] .prose-body ol {
  list-style: decimal;
}
:root[data-theme] .prose-body li + li {
  margin-top: 0.4em;
}
:root[data-theme] .prose-body blockquote {
  border-left: 3px solid var(--line-strong);
  padding-left: 1em;
  color: var(--muted);
}
:root[data-theme] .prose-body img {
  height: auto;
  max-width: 100%;
  border-radius: 0.5rem;
}
:root[data-theme] .prose-body :not(pre) > code {
  background: var(--surface);
  border-radius: 0.25rem;
  padding: 0.1em 0.35em;
  font-size: 0.9em;
}
:root[data-theme] .prose-body pre {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 0.5rem;
  padding: 1em;
  overflow-x: auto;
  font-size: 0.9em;
  line-height: 1.5;
}
/* Highlighting by weight and style only, so no colour needs its own contrast check. */
:root[data-theme] .prose-body :is(.hljs-keyword, .hljs-built_in, .hljs-title, .hljs-attr) {
  font-weight: 700;
}
:root[data-theme] .prose-body :is(.hljs-comment, .hljs-string, .hljs-quote) {
  font-style: italic;
}
````

- [ ] **Step 7: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/i18n test/pages/seo-head.test.ts test/design && pnpm check; echo EXIT=$?`
Expected: all pass (format 2, seo-head 2, Phase 5's dictionary and design tests unchanged), `EXIT=0`. `pnpm format` may rewrap long class strings; commit what it writes.

- [ ] **Step 8: Commit.**

```bash
git add src/lib/i18n src/lib/public/articles.ts src/components/public src/styles/global.css test/i18n test/pages/seo-head.test.ts
git commit -m "feat(public): dictionary keys, date formatting, head tags, search form, tag chips and prose styles"
```

### Task 6.4: Work: list with search and tag chips, and the project page

**Files:**

- Create: `src/components/public/ProjectArticle.astro`, `src/pages/[locale]/projects/index.astro`, `src/pages/[locale]/projects/[slug].astro`
- Test: `test/pages/projects.test.ts`

**Interfaces:**

- Consumes: `listProjects`, `listTags`, `getProject`, `getProfile`, `listPublicLocales` (6.1), `PublicLayout`, `ProjectCard`, `SearchForm`, `TagChips`, `SeoHead`, `routes`, `ownerFrom`.
- Produces: `/:locale/projects` (`?q=`, `?tag=`), `/:locale/projects/:slug` (404 unless public in that locale), `ProjectArticle` `{ locale, project: ProjectArticleData }` with `data-testid` `article-title`, `article-body` (shared with the admin preview in 6.9).

- [ ] **Step 1: Write the failing tests.** The test renders the real pages over an in-memory database; only `context` is mocked and `Date` is frozen at `days(5)` (pages call `new Date()`). The request URL uses a LAN address to prove nothing absolute is built from it.

`test/pages/projects.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makeProject, makeTag } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Detail from "../../src/pages/[locale]/projects/[slug].astro";
import List from "../../src/pages/[locale]/projects/index.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const published = { state: "published" as const, publishedAt: days(-3) };

async function html(component: Parameters<AstroContainer["renderToString"]>[0], locale: string, path: string, slug?: string) {
  const container = await AstroContainer.create();
  const params = slug ? { locale, slug } : { locale };
  return container.renderToString(component, { params, request: new Request(`http://192.168.1.20:4321${path}`) });
}

test("projects search and tag filter stay inside the page locale and hide unpublished rows", async () => {
  const db = await createTestDb();
  holder.db = db;
  const web = await makeTag(db, [
    { locale: "en", name: "Web", slug: "web" },
    { locale: "fr", name: "Toile", slug: "toile" },
  ]);
  const hidden = await makeTag(db, [{ locale: "en", name: "Secret", slug: "secret" }]);
  await makeProject(db, {
    tagIds: [web],
    translations: [
      { locale: "en", title: "Rocket", slug: "rocket", bodyMd: "launch pad", ...published },
      { locale: "fr", title: "Fusée", slug: "fusee", bodyMd: "launch pad", ...published },
    ],
  });
  await makeProject(db, {
    tagIds: [web, hidden],
    translations: [
      { locale: "en", title: "Draft rocket", slug: "draft-rocket", state: "draft" },
      { locale: "fr", title: "Bientôt", slug: "bientot", state: "scheduled", scheduledAt: days(9) },
    ],
  });

  const en = await html(List, "en", "/en/projects?q=rocket&tag=web");
  expect(en).toContain('href="/en/projects/rocket"');
  expect(en).not.toContain("draft-rocket");
  expect(en).not.toContain("fusee");
  // The tag list offers only tags of public items in this locale.
  expect(en).toContain(">Web<");
  expect(en).not.toContain("Secret");
  expect(en).toContain('content="noindex"');

  const fr = await html(List, "fr", "/fr/projects?q=launch");
  expect(fr).toContain('href="/fr/projects/fusee"');
  expect(fr).not.toContain("/en/projects/rocket");
  expect(fr).not.toContain("bientot");

  // A tag slug from another locale matches nothing here.
  const crossed = await html(List, "fr", "/fr/projects?tag=web");
  expect(crossed).toContain('data-testid="empty"');
  expect(crossed).toContain("Aucun projet ne correspond");
  expect(crossed).not.toContain("fusee");

  // Vietnamese has no public project: localized empty state, no English text, no canonical.
  const vi = await html(List, "vi", "/vi/projects");
  expect(vi).toContain("Chưa có dự án nào bằng tiếng Việt.");
  expect(vi).not.toContain("Rocket");
  expect(vi).not.toContain('rel="canonical"');
});

test("a project detail page links only its public translations and has an absolute canonical", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProject(db, {
    liveUrl: "https://live.example",
    translations: [
      { locale: "en", title: "Rocket", slug: "rocket", bodyMd: "Body **bold**", summary: "S", ...published },
      { locale: "fr", title: "Fusée", slug: "fusee", ...published },
      { locale: "vi", title: "Tên lửa", slug: "ten-lua", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const page = await html(Detail, "en", "/en/projects/rocket?utm=1", "rocket");
  expect(page).toContain('<link rel="canonical" href="https://example.test/en/projects/rocket">');
  expect(page).toContain('<link rel="alternate" hreflang="fr" href="https://example.test/fr/projects/fusee"');
  expect(page).toContain('hreflang="x-default" href="https://example.test/en/projects/rocket"');
  expect(page).not.toContain("ten-lua");
  expect(page).not.toContain('<link rel="alternate" hreflang="vi"');
  // The switcher links French and marks Vietnamese unavailable.
  expect(page).toContain('href="/fr/projects/fusee"');
  expect(page).not.toContain('href="/vi');
  expect(page).toContain("not available in this language");
  expect(page).toContain('data-testid="article-body"');
  expect(page).toContain("<p>Body **bold**</p>");
  expect(page).toContain('href="https://live.example"');
  expect(page).not.toContain("192.168");
});

test("a draft or scheduled detail page is a 404", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProject(db, {
    translations: [
      { locale: "en", title: "D", slug: "d", state: "draft" },
      { locale: "fr", title: "S", slug: "s", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const container = await AstroContainer.create();
  for (const [locale, slug] of [["en", "d"], ["fr", "s"], ["en", "nope"]]) {
    const response = await container.renderToResponse(Detail, {
      params: { locale, slug },
      request: new Request(`http://localhost/${locale}/projects/${slug}`),
    });
    expect(response.status, `${locale}/${slug}`).toBe(404);
  }
  // The French slug does not resolve under English either.
  const cross = await container.renderToResponse(Detail, {
    params: { locale: "en", slug: "s" },
    request: new Request("http://localhost/en/projects/s"),
  });
  expect(cross.status).toBe(404);
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/projects.test.ts`
Expected: FAIL, `Failed to resolve import "../../src/pages/[locale]/projects/[slug].astro"`.

- [ ] **Step 3: Implement.** Detail pages pass the query's `alternates` (public translations only) to both the layout switcher and `SeoHead`. The list page gives the switcher `"all"` (the chrome exists in every language) and `SeoHead` only the locales with public projects; it is `noindex` for a search or an empty locale.

`src/components/public/ProjectArticle.astro`:

<!-- prettier-ignore -->
````astro
---
import { formatPeriod } from "../../lib/i18n/format";
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import type { ProjectArticleData } from "../../lib/public/articles";

interface Props {
  locale: Locale;
  project: ProjectArticleData;
}

const { locale, project } = Astro.props;
const t = dictionary(locale);
const period = formatPeriod(project.startedOn ?? null, project.endedOn ?? null, locale, t.cards.present);
const facts = [project.role ? `${t.work.role}: ${project.role}` : null, period || null].filter(Boolean);
---

<article lang={locale} class="max-w-prose">
  <h1 class="text-title" data-testid="article-title">{project.title}</h1>
  {project.summary && <p class="text-lede mt-4">{project.summary}</p>}
  {facts.length > 0 && <p class="mt-4 text-muted">{facts.join(" · ")}</p>}
  {(project.liveUrl || project.sourceUrl) && (
    <p class="mt-4 flex flex-wrap gap-x-6">
      {project.liveUrl && (
        <a href={project.liveUrl} rel="noopener" class="inline-flex min-h-11 items-center underline underline-offset-4">
          {t.work.live}
        </a>
      )}
      {project.sourceUrl && (
        <a href={project.sourceUrl} rel="noopener" class="inline-flex min-h-11 items-center underline underline-offset-4">
          {t.work.source}
        </a>
      )}
    </p>
  )}
  {project.coverKey && (
    <img src={`/media/${project.coverKey}`} alt="" class="mt-8 h-auto max-w-full rounded-lg">
  )}
  <div class="prose-body mt-8" data-testid="article-body" set:html={project.bodyHtml} />
  {project.images && project.images.length > 0 && (
    <ul class="mt-10 grid gap-6">
      {project.images.map((image) => (
        <li>
          <img src={`/media/${image.key}`} alt={image.alt} class="h-auto max-w-full rounded-lg">
        </li>
      ))}
    </ul>
  )}
  {project.tags && project.tags.length > 0 && (
    <ul class="mt-10 flex flex-wrap gap-2 text-muted">
      {project.tags.map((tag) => <li>#{tag.name}</li>)}
    </ul>
  )}
</article>
````

`src/pages/[locale]/projects/index.astro`:

<!-- prettier-ignore -->
````astro
---
import ProjectCard from "../../../components/public/ProjectCard.astro";
import SearchForm from "../../../components/public/SearchForm.astro";
import SeoHead from "../../../components/public/SeoHead.astro";
import TagChips from "../../../components/public/TagChips.astro";
import PublicLayout from "../../../layouts/PublicLayout.astro";
import { isLocale } from "../../../lib/i18n/locales";
import { dictionary } from "../../../lib/i18n/t";
import { ownerFrom } from "../../../lib/public/owner";
import { routes } from "../../../lib/routes";
import { getDb } from "../../../lib/server/context";
import {
  getProfile,
  listProjects,
  listPublicLocales,
  listTags,
} from "../../../lib/server/content/public";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const t = dictionary(locale);
const db = getDb();
const now = new Date();
const q = Astro.url.searchParams.get("q")?.trim() || undefined;
const tag = Astro.url.searchParams.get("tag") || undefined;
const [projects, tags, profile, locales] = await Promise.all([
  listProjects(db, { locale, now, q, tag }),
  listTags(db, { locale, now, kind: "project" }),
  getProfile(db, locale),
  listPublicLocales(db, { now, kind: "project" }),
]);
const filtered = Boolean(q || tag);
// hreflang only for languages that have public projects; a search result page is not indexed.
const alternates = locales.map((l) => ({ locale: l, slug: "" }));
const noindex = Boolean(q) || !locales.includes(locale);
---

<PublicLayout
  locale={locale}
  title={t.work.title}
  description={t.work.description}
  alternates="all"
  path={(l) => routes.work(l)}
  noindex={noindex}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={t.work.title}
    description={t.work.description}
    alternates={alternates}
    path={(l) => routes.work(l)}
    noindex={noindex}
  />
  <h1 class="text-title">{t.work.title}</h1>
  <p class="text-lede mt-4 max-w-prose">{t.work.description}</p>
  <div class="mt-8 grid gap-4">
    <SearchForm locale={locale} action={routes.work(locale)} q={q} tag={tag} />
    <TagChips locale={locale} base={routes.work(locale)} tags={tags} active={tag} q={q} />
  </div>
  <div class="mt-8" data-testid="project-list">
    {projects.length > 0 ? (
      projects.map((project) => <ProjectCard locale={locale} project={project} />)
    ) : (
      <p class="text-muted" data-testid="empty">{filtered ? t.work.noMatch : t.work.empty}</p>
    )}
  </div>
</PublicLayout>
````

`src/pages/[locale]/projects/[slug].astro`:

<!-- prettier-ignore -->
````astro
---
import ProjectArticle from "../../../components/public/ProjectArticle.astro";
import SeoHead from "../../../components/public/SeoHead.astro";
import PublicLayout from "../../../layouts/PublicLayout.astro";
import { isLocale } from "../../../lib/i18n/locales";
import { dictionary } from "../../../lib/i18n/t";
import { ownerFrom } from "../../../lib/public/owner";
import { routes } from "../../../lib/routes";
import { getDb } from "../../../lib/server/context";
import { getProfile, getProject } from "../../../lib/server/content/public";

const { locale, slug } = Astro.params;
if (!isLocale(locale) || !slug) return new Response(null, { status: 404 });

const db = getDb();
const project = await getProject(db, { locale, slug, now: new Date() });
if (!project) return new Response(null, { status: 404 });
const profile = await getProfile(db, locale);
const t = dictionary(locale);
const description = project.summary || project.title;
const path = (l: typeof locale, s?: string) => (s ? routes.project(l, s) : routes.work(l));
---

<PublicLayout
  locale={locale}
  title={project.title}
  description={description}
  alternates={project.alternates}
  path={path}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={project.title}
    description={description}
    alternates={project.alternates}
    path={path}
    ogType="article"
    ogImage={project.coverKey ? `/media/${project.coverKey}` : null}
  />
  <ProjectArticle locale={locale} project={project} />
  <p class="mt-12">
    <a href={routes.work(locale)} class="inline-flex min-h-11 items-center underline underline-offset-4">
      {t.work.back}
    </a>
  </p>
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/projects.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  3 passed (3)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/components/public/ProjectArticle.astro src/pages/[locale]/projects test/pages/projects.test.ts
git commit -m "feat(public): work list with search and tag filter, and the project page"
```

### Task 6.5: Journal: list with search and tag chips, and the post page

**Files:**

- Create: `src/components/public/PostArticle.astro`, `src/pages/[locale]/blog/index.astro`, `src/pages/[locale]/blog/[slug].astro`
- Test: `test/pages/blog.test.ts`

**Interfaces:**

- Consumes: as Task 6.4 with `listPosts`, `getPost`, `blogPostingJsonLd`.
- Produces: `/:locale/blog` (`?q=`, `?tag=`), `/:locale/blog/:slug` (404 unless public in that locale; `BlogPosting` JSON-LD, `og:type=article`), `PostArticle` `{ locale, post: PostArticleData }`.

- [ ] **Step 1: Write the failing tests.**

`test/pages/blog.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makePost, makeProfile, makeTag } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Detail from "../../src/pages/[locale]/blog/[slug].astro";
import List from "../../src/pages/[locale]/blog/index.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const published = { state: "published" as const, publishedAt: days(-3) };

async function html(component: Parameters<AstroContainer["renderToString"]>[0], locale: string, path: string, slug?: string) {
  const container = await AstroContainer.create();
  const params = slug ? { locale, slug } : { locale };
  return container.renderToString(component, { params, request: new Request(`http://localhost${path}`) });
}

test("journal search and tag filter stay inside the page locale and hide unpublished rows", async () => {
  const db = await createTestDb();
  holder.db = db;
  const astro = await makeTag(db, [
    { locale: "en", name: "Astro", slug: "astro" },
    { locale: "fr", name: "Astro", slug: "astro-fr" },
  ]);
  await makePost(db, {
    tagIds: [astro],
    translations: [
      { locale: "en", title: "Hello world", slug: "hello", bodyMd: "deploy notes", ...published },
      { locale: "fr", title: "Bonjour le monde", slug: "bonjour", bodyMd: "deploy notes", ...published },
      { locale: "vi", title: "Xin chào", slug: "xin-chao", state: "draft", bodyMd: "deploy notes" },
    ],
  });
  await makePost(db, {
    tagIds: [astro],
    translations: [
      { locale: "en", title: "Later deploy", slug: "later", state: "scheduled", scheduledAt: days(9), bodyMd: "deploy" },
    ],
  });

  const en = await html(List, "en", "/en/blog?q=deploy&tag=astro");
  expect(en).toContain('href="/en/blog/hello"');
  expect(en).not.toContain("/blog/later");
  expect(en).not.toContain("bonjour");

  const fr = await html(List, "fr", "/fr/blog?q=deploy&tag=astro-fr");
  expect(fr).toContain('href="/fr/blog/bonjour"');
  expect(fr).not.toContain("/en/blog/");

  const wrongLocaleTag = await html(List, "fr", "/fr/blog?tag=astro");
  expect(wrongLocaleTag).toContain("Aucun article ne correspond");
  expect(wrongLocaleTag).not.toContain("bonjour");

  // The draft Vietnamese post is invisible: empty state, no tag chips, no English text.
  const vi = await html(List, "vi", "/vi/blog?q=deploy");
  expect(vi).toContain("Không có bài viết nào khớp");
  expect(vi).not.toContain("Hello");
  expect(vi).not.toContain("xin-chao");
});

test("a post detail page has BlogPosting JSON-LD, article meta and only public alternates", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, { translations: [{ locale: "en", displayName: "Lan", headline: "Engineer" }] });
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", bodyMd: "Hi", ...published },
      { locale: "fr", title: "Bonjour", slug: "bonjour", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const page = await html(Detail, "en", "/en/blog/hello", "hello");
  expect(page).toContain('"@type":"BlogPosting"');
  expect(page).toContain('"url":"https://example.test/en/blog/hello"');
  expect(page).toContain('"author":{"@type":"Person","name":"Lan"}');
  expect(page).toContain('property="og:type" content="article"');
  expect(page).not.toContain("bonjour");
  expect(page).not.toContain('<link rel="alternate" hreflang="fr"');
  expect(page).toContain('<link rel="canonical" href="https://example.test/en/blog/hello">');
});

test("a draft or scheduled detail page is a 404", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makePost(db, {
    translations: [
      { locale: "en", title: "D", slug: "d", state: "draft" },
      { locale: "fr", title: "S", slug: "s", state: "scheduled", scheduledAt: days(9) },
    ],
  });
  const container = await AstroContainer.create();
  for (const [locale, slug] of [["en", "d"], ["fr", "s"], ["en", "s"]]) {
    const response = await container.renderToResponse(Detail, {
      params: { locale, slug },
      request: new Request(`http://localhost/${locale}/blog/${slug}`),
    });
    expect(response.status, `${locale}/${slug}`).toBe(404);
  }
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/blog.test.ts`
Expected: FAIL, `Failed to resolve import "../../src/pages/[locale]/blog/[slug].astro"`.

- [ ] **Step 3: Implement.** Phase 1's placeholder test and Phase 5 do not touch `/blog`; there is no existing page to replace.

`src/components/public/PostArticle.astro`:

<!-- prettier-ignore -->
````astro
---
import { formatDate, isoDate } from "../../lib/i18n/format";
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import type { PostArticleData } from "../../lib/public/articles";

interface Props {
  locale: Locale;
  post: PostArticleData;
}

const { locale, post } = Astro.props;
const t = dictionary(locale);
const edited =
  post.date && post.updatedAt && isoDate(post.updatedAt) !== isoDate(post.date) ? post.updatedAt : null;
---

<article lang={locale} class="max-w-prose">
  {post.date && (
    <p class="text-muted">
      <time datetime={isoDate(post.date)}>{formatDate(post.date, locale)}</time>
      {edited && <span> · {t.journal.updated(formatDate(edited, locale))}</span>}
    </p>
  )}
  <h1 class="text-title mt-2" data-testid="article-title">{post.title}</h1>
  {post.excerpt && <p class="text-lede mt-4">{post.excerpt}</p>}
  {post.coverKey && (
    <img src={`/media/${post.coverKey}`} alt="" class="mt-8 h-auto max-w-full rounded-lg">
  )}
  <div class="prose-body mt-8" data-testid="article-body" set:html={post.bodyHtml} />
  {post.tags && post.tags.length > 0 && (
    <ul class="mt-10 flex flex-wrap gap-2 text-muted">
      {post.tags.map((tag) => <li>#{tag.name}</li>)}
    </ul>
  )}
</article>
````

`src/pages/[locale]/blog/index.astro`:

<!-- prettier-ignore -->
````astro
---
import PostCard from "../../../components/public/PostCard.astro";
import SearchForm from "../../../components/public/SearchForm.astro";
import SeoHead from "../../../components/public/SeoHead.astro";
import TagChips from "../../../components/public/TagChips.astro";
import PublicLayout from "../../../layouts/PublicLayout.astro";
import { isLocale } from "../../../lib/i18n/locales";
import { dictionary } from "../../../lib/i18n/t";
import { ownerFrom } from "../../../lib/public/owner";
import { routes } from "../../../lib/routes";
import { getDb } from "../../../lib/server/context";
import {
  getProfile,
  listPosts,
  listPublicLocales,
  listTags,
} from "../../../lib/server/content/public";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const t = dictionary(locale);
const db = getDb();
const now = new Date();
const q = Astro.url.searchParams.get("q")?.trim() || undefined;
const tag = Astro.url.searchParams.get("tag") || undefined;
const [posts, tags, profile, locales] = await Promise.all([
  listPosts(db, { locale, now, q, tag }),
  listTags(db, { locale, now, kind: "post" }),
  getProfile(db, locale),
  listPublicLocales(db, { now, kind: "post" }),
]);
const filtered = Boolean(q || tag);
// hreflang only for languages that have public posts; a search result page is not indexed.
const alternates = locales.map((l) => ({ locale: l, slug: "" }));
const noindex = Boolean(q) || !locales.includes(locale);
---

<PublicLayout
  locale={locale}
  title={t.journal.title}
  description={t.journal.description}
  alternates="all"
  path={(l) => routes.journal(l)}
  noindex={noindex}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={t.journal.title}
    description={t.journal.description}
    alternates={alternates}
    path={(l) => routes.journal(l)}
    noindex={noindex}
  />
  <h1 class="text-title">{t.journal.title}</h1>
  <p class="text-lede mt-4 max-w-prose">{t.journal.description}</p>
  <div class="mt-8 grid gap-4">
    <SearchForm locale={locale} action={routes.journal(locale)} q={q} tag={tag} />
    <TagChips locale={locale} base={routes.journal(locale)} tags={tags} active={tag} q={q} />
  </div>
  <div class="mt-8" data-testid="post-list">
    {posts.length > 0 ? (
      posts.map((post) => <PostCard locale={locale} post={post} />)
    ) : (
      <p class="text-muted" data-testid="empty">{filtered ? t.journal.noMatch : t.journal.empty}</p>
    )}
  </div>
</PublicLayout>
````

`src/pages/[locale]/blog/[slug].astro`:

<!-- prettier-ignore -->
````astro
---
import PostArticle from "../../../components/public/PostArticle.astro";
import SeoHead from "../../../components/public/SeoHead.astro";
import PublicLayout from "../../../layouts/PublicLayout.astro";
import { isLocale } from "../../../lib/i18n/locales";
import { dictionary } from "../../../lib/i18n/t";
import { ownerFrom } from "../../../lib/public/owner";
import { routes } from "../../../lib/routes";
import { getDb } from "../../../lib/server/context";
import { getPost, getProfile } from "../../../lib/server/content/public";
import { blogPostingJsonLd } from "../../../lib/server/seo";
import { siteUrl } from "../../../lib/server/context";

const { locale, slug } = Astro.params;
if (!isLocale(locale) || !slug) return new Response(null, { status: 404 });

const db = getDb();
const post = await getPost(db, { locale, slug, now: new Date() });
if (!post) return new Response(null, { status: 404 });
const profile = await getProfile(db, locale);
const t = dictionary(locale);
const description = post.excerpt || post.title;
const path = (l: typeof locale, s?: string) => (s ? routes.post(l, s) : routes.journal(l));
const jsonLd = [
  blogPostingJsonLd({
    site: siteUrl(),
    locale,
    url: routes.post(locale, post.slug),
    headline: post.title,
    description,
    datePublished: post.date,
    dateModified: post.updatedAt,
    coverKey: post.coverKey,
    authorName: profile.translation?.displayName ?? null,
    tags: post.tags.map((tag) => tag.name),
  }),
];
---

<PublicLayout
  locale={locale}
  title={post.title}
  description={description}
  alternates={post.alternates}
  path={path}
  jsonLd={jsonLd}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={post.title}
    description={description}
    alternates={post.alternates}
    path={path}
    ogType="article"
    ogImage={post.coverKey ? `/media/${post.coverKey}` : null}
  />
  <PostArticle locale={locale} post={post} />
  <p class="mt-12">
    <a href={routes.journal(locale)} class="inline-flex min-h-11 items-center underline underline-offset-4">
      {t.journal.back}
    </a>
  </p>
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/blog.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  3 passed (3)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/components/public/PostArticle.astro src/pages/[locale]/blog test/pages/blog.test.ts
git commit -m "feat(public): journal list with search and tag filter, and the post page"
```

### Task 6.6: About: bio, experience, skills and the missing-translation notice

**Files:**

- Create: `src/components/public/ExperienceList.astro`, `src/components/public/SkillList.astro`, `src/pages/[locale]/about.astro`
- Test: `test/pages/about.test.ts`

**Interfaces:**

- Consumes: `getProfile`, `listExperience`, `listSkillGroups`, `personJsonLd`, `MissingTranslation`, `PublicLayout`, `formatPeriod`.
- Produces: `/:locale/about`; `ExperienceList` `{ locale, items }` and `SkillList` `{ groups }` (reused by Task 6.7).

- [ ] **Step 1: Write the failing tests.**

`test/pages/about.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makeExperience, makeProfile, makeSkillGroup } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import About from "../../src/pages/[locale]/about.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

async function html(locale: string) {
  const container = await AstroContainer.create();
  return container.renderToString(About, {
    params: { locale },
    request: new Request(`http://localhost/${locale}/about`),
  });
}

async function seed() {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, {
    email: "lan@example.test",
    links: [{ label: "GitHub", url: "https://github.com/lan" }],
    translations: [
      { locale: "en", displayName: "Lan", headline: "Product engineer", bioHtml: "<p>English bio</p>" },
      { locale: "fr", displayName: "Lan", headline: "Ingénieur produit", bioHtml: "<p>Bio française</p>" },
    ],
  });
  await makeExperience(db, {
    organization: "Acme",
    startedOn: "2022-03",
    translations: [
      { locale: "en", role: "Lead engineer", summaryHtml: "<p>Built things</p>" },
      { locale: "fr", role: "Ingénieur principal" },
    ],
  });
  await makeExperience(db, {
    organization: "Only English Ltd",
    startedOn: "2019-01",
    endedOn: "2021-12",
    translations: [{ locale: "en", role: "Engineer" }],
  });
  await makeSkillGroup(db, {
    position: 0,
    skills: ["Astro", "SQLite"],
    translations: [{ locale: "en", name: "Web" }],
  });
}

test("about shows bio, experience and skills in the page language with Person JSON-LD", async () => {
  await seed();
  const en = await html("en");
  expect(en).toContain("English bio");
  expect(en).toContain("Lead engineer");
  expect(en).toContain("Only English Ltd");
  expect(en).toContain("Astro · SQLite");
  expect(en).toContain("Mar 2022 – present");
  expect(en).toContain('"@type":"Person"');
  expect(en).toContain('"sameAs":["https://github.com/lan"]');
  expect(en).toContain('<link rel="canonical" href="https://example.test/en/about">');
  expect(en).toContain('<link rel="alternate" hreflang="fr" href="https://example.test/fr/about"');
  expect(en).not.toContain('<link rel="alternate" hreflang="vi"');

  // French: experience rows without a French translation are omitted, so is the English-only skill group.
  const fr = await html("fr");
  expect(fr).toContain("Bio française");
  expect(fr).toContain("Ingénieur principal");
  expect(fr).not.toContain("Only English Ltd");
  expect(fr).not.toContain("English bio");
  expect(fr).not.toContain('data-testid="skills"');
});

test("about without a translated profile shows the notice and noindex and no English content", async () => {
  await seed();
  const vi = await html("vi");
  expect(vi).toContain("data-missing-translation");
  expect(vi).toContain('href="/en/about"');
  expect(vi).toContain('content="noindex"');
  expect(vi).not.toContain("rel=\"canonical\"");
  expect(vi).not.toContain('<link rel="alternate" hreflang="vi"');
  expect(vi).not.toContain("English bio");
  expect(vi).not.toContain("Product engineer");
  expect(vi).not.toContain("Lead engineer");
  expect(vi).not.toContain("ld+json");
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/about.test.ts`
Expected: FAIL, `Failed to resolve import "../../src/pages/[locale]/about.astro"`.

- [ ] **Step 3: Implement.** Without a profile translation the page shows only the localized chrome and the notice (English gets a plain "nothing published yet"), is `noindex`, emits no JSON-LD and no canonical.

`src/components/public/ExperienceList.astro`:

<!-- prettier-ignore -->
````astro
---
import { formatPeriod } from "../../lib/i18n/format";
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import type { listExperience } from "../../lib/server/content/public";

interface Props {
  locale: Locale;
  items: Awaited<ReturnType<typeof listExperience>>;
}

const { locale, items } = Astro.props;
const t = dictionary(locale);
---

<ol class="grid gap-8" data-testid="experience">
  {items.map((item) => (
    <li class="border-t border-line-strong pt-6">
      <h3 class="text-2xl font-semibold">{item.role}</h3>
      <p class="mt-1">
        {item.organizationUrl ? (
          <a href={item.organizationUrl} rel="noopener" class="underline underline-offset-4">{item.organization}</a>
        ) : (
          item.organization
        )}
        {item.location && <span class="text-muted"> · {item.location}</span>}
      </p>
      <p class="mt-1 text-muted">{formatPeriod(item.startedOn, item.endedOn, locale, t.cards.present)}</p>
      {item.summaryHtml && <div class="prose-body mt-4" set:html={item.summaryHtml} />}
    </li>
  ))}
</ol>
````

`src/components/public/SkillList.astro`:

<!-- prettier-ignore -->
````astro
---
import type { listSkillGroups } from "../../lib/server/content/public";

interface Props {
  groups: Awaited<ReturnType<typeof listSkillGroups>>;
}

const { groups } = Astro.props;
---

<dl class="grid gap-6" data-testid="skills">
  {groups.map((group) => (
    <div>
      <dt class="font-semibold">{group.name}</dt>
      <dd class="mt-1 text-muted">{group.skills.join(" · ")}</dd>
    </div>
  ))}
</dl>
````

`src/pages/[locale]/about.astro`:

<!-- prettier-ignore -->
````astro
---
import ExperienceList from "../../components/public/ExperienceList.astro";
import MissingTranslation from "../../components/public/MissingTranslation.astro";
import SeoHead from "../../components/public/SeoHead.astro";
import SkillList from "../../components/public/SkillList.astro";
import PublicLayout from "../../layouts/PublicLayout.astro";
import { isLocale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { ownerFrom } from "../../lib/public/owner";
import { routes } from "../../lib/routes";
import { getDb, siteUrl } from "../../lib/server/context";
import { getProfile, listExperience, listSkillGroups } from "../../lib/server/content/public";
import { personJsonLd } from "../../lib/server/seo";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const t = dictionary(locale);
const db = getDb();
const [profile, experience, skillGroups] = await Promise.all([
  getProfile(db, locale),
  listExperience(db, locale),
  listSkillGroups(db, locale),
]);
const me = profile.translation;
const title = me ? `${t.about.title} — ${me.displayName}` : t.about.title;
const description = me?.headline || t.about.title;
// hreflang lists only the languages that have a profile translation.
const alternates = profile.locales.map((l) => ({ locale: l, slug: "" }));
const jsonLd = me
  ? [
      personJsonLd({
        site: siteUrl(),
        locale,
        name: me.displayName,
        jobTitle: me.headline,
        url: routes.about(locale),
        email: profile.email,
        portraitKey: profile.portraitKey,
        sameAs: profile.links.map((link) => link.url),
      }),
    ]
  : [];
---

<PublicLayout
  locale={locale}
  title={title}
  description={description}
  alternates="all"
  path={(l) => routes.about(l)}
  noindex={!me}
  jsonLd={jsonLd}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={title}
    description={description}
    alternates={alternates}
    path={(l) => routes.about(l)}
    noindex={!me}
  />
  <h1 class="text-title">{t.about.title}</h1>
  {me ? (
    <>
      <p class="text-lede mt-4 max-w-prose font-medium">{me.headline}</p>
      <div class="mt-8 grid gap-10 md:grid-cols-[1fr_auto]">
        <div class="prose-body" data-testid="bio" set:html={me.bioHtml} />
        {profile.portraitKey && (
          <img
            src={`/media/${profile.portraitKey}`}
            alt={t.home.portraitAlt(me.displayName)}
            width="320"
            height="400"
            class="aspect-[4/5] w-full max-w-xs rounded-lg object-cover md:w-72"
          >
        )}
      </div>
      {experience.length > 0 && (
        <section aria-labelledby="experience" class="mt-16">
          <h2 id="experience" class="text-title">{t.about.experience}</h2>
          <div class="mt-8"><ExperienceList locale={locale} items={experience} /></div>
        </section>
      )}
      {skillGroups.length > 0 && (
        <section aria-labelledby="skills" class="mt-16">
          <h2 id="skills" class="text-title">{t.about.skills}</h2>
          <div class="mt-8"><SkillList groups={skillGroups} /></div>
        </section>
      )}
      <p class="mt-16">
        <a href={routes.contact(locale)} class="inline-flex min-h-12 items-center rounded-lg bg-accent px-6 font-semibold text-accent-ink hover:brightness-110">
          {t.about.contact}
        </a>
      </p>
    </>
  ) : (
    <div class="mt-6 max-w-prose">
      {locale === "en" ? (
        <p class="text-muted">{t.home.empty}</p>
      ) : (
        <MissingTranslation locale={locale} enPath={routes.about("en")} />
      )}
    </div>
  )}
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/about.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  2 passed (2)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/components/public/ExperienceList.astro src/components/public/SkillList.astro src/pages/[locale]/about.astro test/pages/about.test.ts
git commit -m "feat(public): about page with bio, experience and skills"
```

### Task 6.7: Résumé page and the stored PDF

**Files:**

- Create: `src/lib/server/resume-pdf.ts`, `src/pages/[locale]/resume.astro`, `src/pages/[locale]/resume.pdf.ts`
- Modify: `src/lib/routes.ts` (add `resumePdf`)
- Test: `test/pages/resume.test.ts`

**Interfaces:**

- Consumes: `getResume`, `Storage`, `getStorage()`, `MEDIA_KEY`, `ExperienceList`, `SkillList`, `memoryStorage()`.
- Produces: `resumePdfResponse(db, storage, locale): Promise<Response>`, `routes.resumePdf(l)`, `/:locale/resume`, `/:locale/resume.pdf`.

- [ ] **Step 1: Write the failing tests.**

`test/pages/resume.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memoryStorage } from "../../src/lib/server/storage";
import { createTestDb, days, makeExperience, makeResume } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown, storage: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  getStorage: () => holder.storage,
  siteUrl: () => new URL("https://example.test"),
}));

import { GET as pdf } from "../../src/pages/[locale]/resume.pdf";
import Resume from "../../src/pages/[locale]/resume.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const KEY = `${"a".repeat(32)}.pdf`;
const call = (locale: string) => pdf({ params: { locale } } as unknown as Parameters<typeof pdf>[0]);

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
  await makeExperience(db, {
    organization: "Acme",
    startedOn: "2022-03",
    translations: [{ locale: "en", role: "Lead engineer" }],
  });
  const container = await AstroContainer.create();
  const render = (locale: string) =>
    container.renderToString(Resume, { params: { locale }, request: new Request(`http://localhost/${locale}/resume`) });

  const en = await render("en");
  expect(en).toContain('href="/en/resume.pdf"');
  expect(en).toContain("Lead engineer");
  expect(en).toContain('<link rel="canonical" href="https://example.test/en/resume">');

  const fr = await render("fr");
  expect(fr).not.toContain("resume.pdf");
  expect(fr).toContain("Aucun PDF n’est disponible dans cette langue.");
  expect(fr).not.toContain("Lead engineer");

  const vi = await render("vi");
  expect(vi).toContain("data-missing-translation");
  expect(vi).toContain('content="noindex"');
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/resume.test.ts`
Expected: FAIL, `Failed to resolve import "../../src/pages/[locale]/resume.pdf"`.

- [ ] **Step 3: Implement.** In `src/lib/routes.ts` add `resumePdf: (l: Locale) => `/${l}/resume.pdf`,` after `resume`. Then:

`src/lib/server/resume-pdf.ts`:

<!-- prettier-ignore -->
````ts
import type { Locale } from "../i18n/locales";
import { MEDIA_KEY } from "../content/uploads";
import { getResume } from "./content/public";
import type { Db } from "./db/client";
import type { Storage } from "./storage";

/** Streams the stored résumé PDF for a locale; 404 when there is none (no translation, no PDF, bad key, missing file). */
export async function resumePdfResponse(db: Db, storage: Storage, locale: Locale): Promise<Response> {
  const resume = await getResume(db, locale);
  const key = resume?.pdfKey;
  if (!key || !MEDIA_KEY.test(key)) return new Response(null, { status: 404 });
  const file = await storage.get(key);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    },
  });
}
````

`src/pages/[locale]/resume.pdf.ts`:

<!-- prettier-ignore -->
````ts
import type { APIRoute } from "astro";
import { isLocale } from "../../lib/i18n/locales";
import { getDb, getStorage } from "../../lib/server/context";
import { resumePdfResponse } from "../../lib/server/resume-pdf";

export const GET: APIRoute = ({ params }) => {
  const { locale } = params;
  if (!isLocale(locale)) return new Response(null, { status: 404 });
  return resumePdfResponse(getDb(), getStorage(), locale);
};
````

`src/pages/[locale]/resume.astro`:

<!-- prettier-ignore -->
````astro
---
import ExperienceList from "../../components/public/ExperienceList.astro";
import MissingTranslation from "../../components/public/MissingTranslation.astro";
import SeoHead from "../../components/public/SeoHead.astro";
import SkillList from "../../components/public/SkillList.astro";
import PublicLayout from "../../layouts/PublicLayout.astro";
import { formatDate } from "../../lib/i18n/format";
import { isLocale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { ownerFrom } from "../../lib/public/owner";
import { routes } from "../../lib/routes";
import { getDb } from "../../lib/server/context";
import {
  getProfile,
  getResume,
  listExperience,
  listResumeLocales,
  listSkillGroups,
} from "../../lib/server/content/public";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const t = dictionary(locale);
const db = getDb();
const [resume, profile, experience, skillGroups, locales] = await Promise.all([
  getResume(db, locale),
  getProfile(db, locale),
  listExperience(db, locale),
  listSkillGroups(db, locale),
  listResumeLocales(db),
]);
const title = resume?.title ?? t.resume.title;
const description = resume?.description || t.resume.description;
const alternates = locales.map((l) => ({ locale: l, slug: "" }));
---

<PublicLayout
  locale={locale}
  title={title}
  description={description}
  alternates="all"
  path={(l) => routes.resume(l)}
  noindex={!resume}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={title}
    description={description}
    alternates={alternates}
    path={(l) => routes.resume(l)}
    noindex={!resume}
  />
  <h1 class="text-title">{title}</h1>
  {resume ? (
    <>
      {resume.description && <p class="text-lede mt-4 max-w-prose">{resume.description}</p>}
      <p class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        {resume.pdfKey ? (
          <a
            href={routes.resumePdf(locale)}
            class="inline-flex min-h-12 items-center rounded-lg bg-accent px-6 font-semibold text-accent-ink hover:brightness-110"
          >
            {t.resume.download}
          </a>
        ) : (
          <span class="text-muted">{t.resume.noPdf}</span>
        )}
        <span class="text-muted">{t.resume.updated(formatDate(resume.updatedAt, locale))}</span>
      </p>
      {experience.length > 0 && (
        <section aria-labelledby="experience" class="mt-16">
          <h2 id="experience" class="text-title">{t.resume.experience}</h2>
          <div class="mt-8"><ExperienceList locale={locale} items={experience} /></div>
        </section>
      )}
      {skillGroups.length > 0 && (
        <section aria-labelledby="skills" class="mt-16">
          <h2 id="skills" class="text-title">{t.resume.skills}</h2>
          <div class="mt-8"><SkillList groups={skillGroups} /></div>
        </section>
      )}
    </>
  ) : (
    <div class="mt-6 max-w-prose">
      {locale === "en" ? (
        <p class="text-muted">{t.home.empty}</p>
      ) : (
        <MissingTranslation locale={locale} enPath={routes.resume("en")} />
      )}
    </div>
  )}
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/resume.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  2 passed (2)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/routes.ts src/lib/server/resume-pdf.ts src/pages/[locale]/resume.astro src/pages/[locale]/resume.pdf.ts test/pages/resume.test.ts
git commit -m "feat(public): resume page and stored PDF"
```

### Task 6.8: Sitemap and robots endpoints

**Files:**

- Create: `src/pages/sitemap.xml.ts`, `src/pages/robots.txt.ts`
- Test: `test/pages/seo-endpoints.test.ts`

**Interfaces:**

- Consumes: `getSitemapData`, `sitemapXml`, `robotsTxt`, `siteUrl()`.
- Produces: `GET /sitemap.xml` (`application/xml`), `GET /robots.txt` (`text/plain`). Both public (not under `/admin`, no session).

- [ ] **Step 1: Write the failing test.**

`test/pages/seo-endpoints.test.ts`:

<!-- prettier-ignore -->
````ts
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makePost } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import { GET as robots } from "../../src/pages/robots.txt";
import { GET as sitemap } from "../../src/pages/sitemap.xml";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

const ctx = {} as Parameters<typeof sitemap>[0];

test("the sitemap endpoint serves xml built from public data and SITE_URL", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makePost(db, {
    translations: [
      { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
      { locale: "fr", title: "Bonjour", slug: "bonjour", state: "draft" },
    ],
  });
  const response = await sitemap(ctx);
  expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
  const xml = await response.text();
  expect(xml).toContain("<loc>https://example.test/en/blog/hello</loc>");
  expect(xml).not.toContain("bonjour");
});

test("the robots endpoint blocks admin and names the sitemap", async () => {
  const response = await robots(ctx);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  const body = await response.text();
  expect(body).toContain("Disallow: /admin");
  expect(body).toContain("Sitemap: https://example.test/sitemap.xml");
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/seo-endpoints.test.ts`
Expected: FAIL, `Failed to resolve import "../../src/pages/robots.txt"`.

- [ ] **Step 3: Implement.**

`src/pages/sitemap.xml.ts`:

<!-- prettier-ignore -->
````ts
import type { APIRoute } from "astro";
import { getDb, siteUrl } from "../lib/server/context";
import { getSitemapData } from "../lib/server/content/public";
import { sitemapXml } from "../lib/server/seo";

export const GET: APIRoute = async () => {
  const xml = sitemapXml(await getSitemapData(getDb(), new Date()), siteUrl());
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
};
````

`src/pages/robots.txt.ts`:

<!-- prettier-ignore -->
````ts
import type { APIRoute } from "astro";
import { siteUrl } from "../lib/server/context";
import { robotsTxt } from "../lib/server/seo";

export const GET: APIRoute = () =>
  new Response(robotsTxt(siteUrl()), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/seo-endpoints.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  2 passed (2)`, `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/pages/sitemap.xml.ts src/pages/robots.txt.ts test/pages/seo-endpoints.test.ts
git commit -m "feat(seo): sitemap.xml and robots.txt endpoints"
```

### Task 6.9: Admin preview renders the public article components

**Files:**

- Modify: `src/lib/server/content/admin/preview.ts`, `src/pages/admin/preview/[type]/[id]/[locale].astro`, `test/admin/preview.test.ts` (unchanged expectations; verify it still passes), `e2e/admin-cms.spec.ts` (Task 6.10 updates the test ids)
- Test: `test/pages/preview-article.test.ts`

**Interfaces:**

- Consumes: Phase 4's `loadPreview`, `PreviewContent`, `TranslationStatus` (`shared.ts`); `PostArticle`, `ProjectArticle`, `PublicLayout`.
- Produces: `PreviewContent` gains `project: ProjectArticleData | null` and `post: PostArticleData | null` (existing fields unchanged, so Phase 4's `test/admin/preview.test.ts` still passes); the preview page renders the same article components as the public pages.

- [ ] **Step 1: Write the failing test.**

`test/pages/preview-article.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test, vi } from "vitest";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Preview from "../../src/pages/admin/preview/[type]/[id]/[locale].astro";
import { loadPreview } from "../../src/lib/server/content/admin/preview";
import { createTestDb, days, makePost, makeProject, makeTag, T0 } from "../helpers/db";

test("a preview carries what the public article components render, whatever the state", async () => {
  const db = await createTestDb();
  const tag = await makeTag(db, [
    { locale: "en", name: "Web" },
    { locale: "fr", name: "Toile" },
  ]);
  const projectId = await makeProject(db, {
    role: "Lead",
    startedOn: "2024-01",
    liveUrl: "https://live.example",
    tagIds: [tag],
    images: [{ key: `${"a".repeat(32)}.png`, alt: "Shot" }],
    translations: [
      { locale: "en", title: "Hidden", summary: "S", bodyMd: "body", state: "draft" },
    ],
  });
  const postId = await makePost(db, {
    coverKey: `${"b".repeat(32)}.webp`,
    translations: [
      { locale: "fr", title: "Plus tard", state: "scheduled", scheduledAt: days(3) },
    ],
  });

  const project = await loadPreview(db, { type: "project", id: projectId, locale: "en", now: T0 });
  expect(project?.status).toBe("draft");
  expect(project?.project).toMatchObject({
    title: "Hidden",
    summary: "S",
    bodyHtml: "<p>body</p>",
    role: "Lead",
    liveUrl: "https://live.example",
    images: [{ key: `${"a".repeat(32)}.png`, alt: "Shot" }],
    tags: [{ slug: "web", name: "Web" }],
  });
  expect(project?.post).toBeNull();

  const post = await loadPreview(db, { type: "post", id: postId, locale: "fr", now: T0 });
  expect(post?.status).toBe("scheduled");
  expect(post?.post).toMatchObject({ title: "Plus tard", date: days(3), coverKey: `${"b".repeat(32)}.webp` });
  expect(post?.project).toBeNull();
  expect(await loadPreview(db, { type: "post", id: postId, locale: "en", now: T0 })).toBeNull();
});

test("the preview page renders the public article inside the public layout, noindex, for a draft", async () => {
  const db = await createTestDb();
  holder.db = db;
  const id = await makePost(db, {
    translations: [{ locale: "en", title: "Secret draft", bodyMd: "Hi **there**", state: "draft" }],
  });
  const container = await AstroContainer.create();
  const render = (type: string, locale: string, pid: number) =>
    container.renderToResponse(Preview, {
      params: { type, id: String(pid), locale },
      request: new Request(`http://localhost/admin/preview/${type}/${pid}/${locale}`),
    });

  const ok = await render("post", "en", id);
  expect(ok.status).toBe(200);
  const html = await ok.text();
  expect(html).toContain('data-testid="article-title"');
  expect(html).toContain("Secret draft");
  expect(html).toContain('<p>Hi **there**</p>');
  expect(html).toContain('data-testid="preview-status">draft<');
  expect(html).toContain('content="noindex"');
  expect(html).toContain(`href="/admin/posts/${id}?locale=en"`);
  expect(html).not.toContain("canonical");

  expect((await render("post", "fr", id)).status).toBe(404);
  expect((await render("page", "en", id)).status).toBe(404);
  expect((await render("post", "zz", id)).status).toBe(404);
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/preview-article.test.ts`
Expected: FAIL, `expected undefined to be ...` / `Cannot read properties of undefined` on `project?.project` (the loader does not return article data yet).

- [ ] **Step 3: Implement.** `preview.ts` replaces Phase 4's version (same exports plus the two new fields; it reads the extra project columns, gallery and tag names in the previewed locale). The page keeps the admin guard (path under `/admin`) and adds a banner above the public article. Admin chrome is not used, so the owner sees the real typography; the banner links back to the editor.

`src/lib/server/content/admin/preview.ts`:

<!-- prettier-ignore -->
````ts
import { and, asc, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { PostArticleData, ProjectArticleData } from "../../../public/articles";
import type { Db } from "../../db/client";
import {
  postTags,
  postTranslations,
  posts,
  projectImages,
  projectTags,
  projectTranslations,
  projects,
  tagTranslations,
} from "../../db/schema";
import { displayState, effectiveDate } from "../publishing";
import type { TranslationStatus } from "./shared";

export type PreviewType = "project" | "post";

export interface PreviewContent {
  type: PreviewType;
  id: number;
  locale: Locale;
  title: string;
  slug: string;
  lead: string;
  bodyHtml: string;
  status: TranslationStatus;
  /** What the public article component renders; exactly one of these is set. */
  project: ProjectArticleData | null;
  post: PostArticleData | null;
}

/** One translation regardless of its state, for the admin preview page. */
export async function loadPreview(
  db: Db,
  a: { type: PreviewType; id: number; locale: Locale; now: Date },
): Promise<PreviewContent | null> {
  if (a.type === "project") {
    const [row] = await db
      .select({ project: projects, translation: projectTranslations })
      .from(projectTranslations)
      .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
      .where(
        and(eq(projectTranslations.projectId, a.id), eq(projectTranslations.locale, a.locale)),
      );
    if (!row) return null;
    const { project: p, translation: t } = row;
    const [images, tags] = await Promise.all([
      db
        .select({ key: projectImages.key, alt: projectImages.alt })
        .from(projectImages)
        .where(eq(projectImages.projectId, p.id))
        .orderBy(asc(projectImages.position), asc(projectImages.id)),
      db
        .select({ slug: tagTranslations.slug, name: tagTranslations.name })
        .from(projectTags)
        .innerJoin(
          tagTranslations,
          and(eq(tagTranslations.tagId, projectTags.tagId), eq(tagTranslations.locale, a.locale)),
        )
        .where(eq(projectTags.projectId, p.id))
        .orderBy(asc(tagTranslations.name)),
    ]);
    return {
      type: a.type,
      id: a.id,
      locale: a.locale,
      title: t.title,
      slug: t.slug,
      lead: t.summary,
      bodyHtml: t.bodyHtml,
      status: displayState(t, a.now),
      project: {
        title: t.title,
        summary: t.summary,
        bodyHtml: t.bodyHtml,
        role: p.role,
        startedOn: p.startedOn,
        endedOn: p.endedOn,
        liveUrl: p.liveUrl,
        sourceUrl: p.sourceUrl,
        coverKey: p.coverKey,
        images,
        tags,
      },
      post: null,
    };
  }
  const [row] = await db
    .select({ post: posts, translation: postTranslations })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(and(eq(postTranslations.postId, a.id), eq(postTranslations.locale, a.locale)));
  if (!row) return null;
  const { post: p, translation: t } = row;
  const tags = await db
    .select({ slug: tagTranslations.slug, name: tagTranslations.name })
    .from(postTags)
    .innerJoin(
      tagTranslations,
      and(eq(tagTranslations.tagId, postTags.tagId), eq(tagTranslations.locale, a.locale)),
    )
    .where(eq(postTags.postId, p.id))
    .orderBy(asc(tagTranslations.name));
  return {
    type: a.type,
    id: a.id,
    locale: a.locale,
    title: t.title,
    slug: t.slug,
    lead: t.excerpt,
    bodyHtml: t.bodyHtml,
    status: displayState(t, a.now),
    project: null,
    post: {
      title: t.title,
      excerpt: t.excerpt,
      bodyHtml: t.bodyHtml,
      date: effectiveDate(t),
      updatedAt: t.updatedAt,
      coverKey: p.coverKey,
      tags,
    },
  };
}
````

`src/pages/admin/preview/[type]/[id]/[locale].astro`:

<!-- prettier-ignore -->
````astro
---
import PostArticle from "../../../../../components/public/PostArticle.astro";
import ProjectArticle from "../../../../../components/public/ProjectArticle.astro";
import PublicLayout from "../../../../../layouts/PublicLayout.astro";
import { isLocale } from "../../../../../lib/i18n/locales";
import { routes } from "../../../../../lib/routes";
import { loadPreview } from "../../../../../lib/server/content/admin/preview";
import { getDb } from "../../../../../lib/server/context";

const { type, id, locale } = Astro.params;
const kind = type === "project" || type === "post" ? type : null;
const numericId = Number(id);
if (!kind || !isLocale(locale) || !Number.isInteger(numericId)) {
  return new Response(null, { status: 404 });
}
const content = await loadPreview(getDb(), { type: kind, id: numericId, locale, now: new Date() });
if (!content) return new Response(null, { status: 404 });
const editHref = `/admin/${kind}s/${content.id}?locale=${locale}`;
---

<!-- The same article components as the public pages, inside the public layout, so the preview matches
     the real page. The page is under /admin: the middleware guards it and sets Cache-Control: no-store. -->
<PublicLayout
  locale={locale}
  title={`Preview: ${content.title}`}
  description={content.lead || content.title}
  alternates="none"
  path={(l) => routes.home(l)}
  noindex
>
  <p
    data-testid="preview-banner"
    class="mb-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line-strong bg-surface p-4"
  >
    <strong>Preview</strong>
    <span>
      {locale.toUpperCase()}
      {kind}, status: <span data-testid="preview-status">{content.status}</span> (shown whatever its state)
    </span>
    <a href={editHref} class="inline-flex min-h-11 items-center underline underline-offset-4">
      Back to editing
    </a>
  </p>
  {content.project && <ProjectArticle locale={locale} project={content.project} />}
  {content.post && <PostArticle locale={locale} post={content.post} />}
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/preview-article.test.ts test/admin/preview.test.ts && pnpm check; echo EXIT=$?`
Expected: `Tests  2 passed (2)` and Phase 4's preview test still `1 passed`, `EXIT=0`. If Phase 4's page used `StatusBadge`, it is no longer imported here; that is intended.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/content/admin/preview.ts src/pages/admin/preview test/pages/preview-article.test.ts
git commit -m "feat(admin): preview renders the public article components"
```

### Task 6.10: Browser flows and the extended admin e2e

**Files:**

- Create: `e2e/public-site.spec.ts`
- Modify: `e2e/admin-cms.spec.ts` (Phase 4)

**Interfaces:**

- Consumes: the built server on `tmp/e2e-data`; `sql` from Phase 3's `e2e/fixtures.ts`; `login`, `resetAuthState`; Phase 4's first admin-cms test (creates "Shipping v5" in en and fr, vi missing).
- Produces: e2e tests `visitor switches language on a detail page`, `a French list never shows English or hidden posts, and search stays in the language`, `scheduled and draft translations are not reachable`, `sitemap and robots describe only the public site`, `the résumé page and PDF answer 404 when no PDF is stored`, and in `admin-cms.spec.ts` `the French post is visible under /fr/blog and absent under /vi/blog` (a new step inside Phase 4's first test, named by a `test.step`).

- [ ] **Step 1: Write `e2e/public-site.spec.ts`.** It seeds rows with `sql()` (explicit ids 9001+) and removes them afterwards; cascade deletes clean the translations. It does not depend on other specs' data except that the résumé has no PDF (the e2e database never stores one).

<!-- prettier-ignore -->
````ts
import { expect, test } from "@playwright/test";
import { sql } from "./fixtures";

// Rows use explicit ids from 9001 up so they cannot collide with rows other specs create.
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

test.beforeAll(async () => {
  await cleanup();
  await sql(
    "insert into posts (id, created_at, updated_at) values (9001, ?, ?), (9002, ?, ?)",
    [NOW, NOW, NOW, NOW],
  );
  await sql(
    `insert into post_translations
       (post_id, locale, title, slug, excerpt, body_md, body_html, state, published_at, scheduled_at, updated_at)
     values
       (9001, 'en', 'Hello e2e', 'e2e-hello', 'English excerpt', '', '<p>English body</p>', 'published', ?, null, ?),
       (9001, 'fr', 'Bonjour e2e', 'e2e-bonjour', 'Extrait français', '', '<p>Corps français</p>', 'published', ?, null, ?),
       (9001, 'vi', 'Xin chào e2e', 'e2e-xin-chao', '', '', '<p>nháp</p>', 'draft', null, null, ?),
       (9002, 'en', 'Not yet e2e', 'e2e-not-yet', '', '', '<p>later</p>', 'scheduled', null, ?, ?)`,
    [NOW - 2 * DAY, NOW, NOW - DAY, NOW, NOW, NOW + 30 * DAY, NOW],
  );
});

test.afterAll(cleanup);

async function cleanup() {
  await sql("delete from posts where id in (9001, 9002)");
}

test("visitor switches language on a detail page", async ({ page }) => {
  await page.goto("/en/blog/e2e-hello");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello e2e");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  const switcher = page.getByRole("navigation", { name: "Language" });
  // Vietnamese is a draft, so it is listed as unavailable and is not a link.
  await expect(switcher.getByRole("link", { name: "Tiếng Việt" })).toHaveCount(0);
  await expect(switcher).toContainText("not available in this language");

  await switcher.getByRole("link", { name: "Français" }).click();
  await expect(page).toHaveURL(/\/fr\/blog\/e2e-bonjour$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bonjour e2e");
  await expect(page.getByTestId("article-body")).toContainText("Corps français");
  // The head says so too: canonical and alternates are absolute and list only public translations.
  const head = await page.locator("head").innerHTML();
  expect(head).toContain('rel="canonical" href="http://localhost:');
  expect(head).toContain('hreflang="en"');
  expect(head).not.toContain('hreflang="vi"');
});

test("a French list never shows English or hidden posts, and search stays in the language", async ({ page }) => {
  await page.goto("/fr/blog");
  await expect(page.getByRole("link", { name: "Bonjour e2e" })).toBeVisible();
  await expect(page.getByText("Hello e2e")).toHaveCount(0);
  await page.goto("/vi/blog");
  await expect(page.getByText("Chưa có bài viết nào bằng tiếng Việt.")).toBeVisible();
  await expect(page.getByText("Xin chào e2e")).toHaveCount(0);
  await page.goto("/en/blog");
  await page.getByRole("searchbox", { name: "Search" }).fill("excerpt");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/en\/blog\?q=excerpt/);
  await expect(page.getByRole("link", { name: "Hello e2e" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Not yet e2e" })).toHaveCount(0);
});

test("scheduled and draft translations are not reachable", async ({ page }) => {
  expect((await page.request.get("/en/blog/e2e-not-yet")).status()).toBe(404);
  expect((await page.request.get("/vi/blog/e2e-xin-chao")).status()).toBe(404);
});

test("sitemap and robots describe only the public site", async ({ page }) => {
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toContain("application/xml");
  const xml = await sitemap.text();
  expect(xml).toContain("/en/blog/e2e-hello</loc>");
  expect(xml).toContain("/fr/blog/e2e-bonjour</loc>");
  expect(xml).not.toContain("e2e-xin-chao");
  expect(xml).not.toContain("e2e-not-yet");
  const robots = await (await page.request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("/sitemap.xml");
});

test("the résumé page and PDF answer 404 when no PDF is stored", async ({ page }) => {
  expect((await page.request.get("/en/resume.pdf")).status()).toBe(404);
  await page.goto("/vi/about");
  await expect(page.locator("[data-missing-translation]")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});
````

- [ ] **Step 2: Extend Phase 4's `e2e/admin-cms.spec.ts`.** Phase 6 changes the preview markup (Task 6.9), so the preview assertions use the public article test ids, and the same flow then proves the public effect of the owner's publishing. Replace the block starting at the comment `// Previews render stored, sanitized HTML.` through the line `expect((await page.request.get(`/admin/preview/post/${id}/vi`)).status()).toBe(404);` with:

<!-- prettier-ignore -->
````ts
  // Previews render the public article components over stored, sanitized HTML.
  const id = postUrl.split("/").pop();
  await page.goto(`/admin/preview/post/${id}/en`);
  await expect(page.getByTestId("article-title")).toHaveText("Shipping v5");
  await expect(page.getByTestId("article-body").locator("strong")).toHaveText("world");
  expect(await page.getByTestId("article-body").innerHTML()).not.toContain("script");
  await page.goto(`/admin/preview/post/${id}/fr`);
  await expect(page.getByTestId("article-title")).toHaveText("Livrer la v5");
  expect((await page.request.get(`/admin/preview/post/${id}/vi`)).status()).toBe(404);

  await test.step("the French post is visible under /fr/blog and absent under /vi/blog", async () => {
    await page.goto("/fr/blog");
    await expect(page.getByRole("link", { name: "Livrer la v5" })).toBeVisible();
    await expect(page.getByText("Shipping v5")).toHaveCount(0);
    await page.getByRole("link", { name: "Livrer la v5" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Livrer la v5");
    await expect(page.getByTestId("article-body").locator("strong")).toHaveText("le monde");
    await page.goto("/vi/blog");
    await expect(page.getByText("Chưa có bài viết nào bằng tiếng Việt.")).toBeVisible();
    await expect(page.getByText("Livrer la v5")).toHaveCount(0);
    await expect(page.getByText("Shipping v5")).toHaveCount(0);
    // The English post is public too, and its switcher offers French but not Vietnamese.
    await page.goto("/en/blog/shipping-v5");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shipping v5");
    const switcher = page.getByRole("navigation", { name: "Language" });
    await expect(switcher.getByRole("link", { name: "Français" })).toHaveAttribute(
      "href",
      "/fr/blog/livrer-la-v5",
    );
    await expect(switcher.getByRole("link", { name: "Tiếng Việt" })).toHaveCount(0);
  });
````

The slugs `shipping-v5` and `livrer-la-v5` come from Phase 2's `slugify` of the titles typed earlier in the test. The test's later "Phase 4" steps (if any follow the replaced block) keep working because the block only reads.

- [ ] **Step 3: Run the e2e suite.**

Run: `pnpm e2e` (Linux/CI) or `pnpm e2e:docker` (macOS host).
Expected: Phase 1 to 5 specs unchanged and green, `public-site.spec.ts` 5 passed, `admin-cms.spec.ts` as before. Read the real exit code. Failures that name a locator are the first thing to check (the French labels are the dictionary's).

- [ ] **Step 4: Commit.**

```bash
git add e2e/public-site.spec.ts e2e/admin-cms.spec.ts
git commit -m "test(e2e): public site flows and the public effect of publishing in the admin flow"
```

### Task 6.11: README, gates and owner checks

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update `README.md`.** Add a "Public site" section documenting only what works: the routes (`/:locale/projects`, `/projects/:slug`, `/blog`, `/blog/:slug`, `/about`, `/resume`, `/resume.pdf`, `/sitemap.xml`, `/robots.txt`), that search (`?q=`) and tags (`?tag=`) stay in the page language, that a page without a translation shows a notice and is `noindex`, that `SITE_URL` must be set to the public origin for correct canonical, sitemap and Open Graph URLs (default `http://localhost:4321`), and that the admin preview shows the same components as the public pages. Remove any "coming in Phase 6" line.

- [ ] **Step 2: Run the gates.**

```bash
pnpm check; echo EXIT=$?
pnpm e2e:docker; echo EXIT=$?   # on Linux/CI: pnpm e2e
```

Expected: both `EXIT=0`. `bash scripts/image-smoke.sh` is not needed (Docker files are untouched).

- [ ] **Step 3: Owner checks (the owner does these; none is automated).**

1. With real content, read `/en/projects`, a project, `/en/blog`, a post, `/en/about` and `/en/resume` in light and dark and at 320 px; confirm the code-block and prose styling.
2. Open `/fr` and `/vi` pages that have no translation: the notice reads naturally; review the French and Vietnamese strings added in Task 6.3.
3. View source on a post: one canonical (`SITE_URL`-based), `hreflang` only for published translations, `x-default` is English, `BlogPosting` JSON-LD parses (paste into the schema.org validator).
4. Open `/sitemap.xml` and confirm no draft or scheduled-in-the-future URL appears; open `/robots.txt`.
5. Upload a PDF in `/admin/resume` and download `/en/resume.pdf` in a browser; delete it and confirm the link disappears and the URL answers 404.
6. Set `SITE_URL` in the compose `.env` to the box's LAN address and confirm the sitemap and canonical use it (pages themselves still work from any LAN address).

- [ ] **Step 4: Commit.**

```bash
git add README.md
git commit -m "docs: public site routes, search and SEO"
```

## Self-review

- **Spec coverage.** §6: language switcher lists only public translations (6.4, 6.5, e2e), missing-translation notice, `noindex` and no `hreflang` for an untranslated locale (6.6, 6.7), indexes list only that locale with a localized empty state (6.4, 6.5), missing detail pages are 404 (6.4, 6.5), missing experience/skills are omitted (6.6). §7 search/tag: page-level locale isolation and hidden-row tests (6.4, 6.5). §9: pages, nav, prose, no client JS, AA preserved by reusing tokens. §10 SEO: canonical, `hreflang` + `x-default`, OG, JSON-LD `Person`/`BlogPosting`, sitemap, robots, absolute URLs from `siteUrl()` (6.2, 6.3, 6.8). Résumé PDF (6.7). Preview swap (6.9). Review Focus 1 and 10 to 12 each have a named test. Not here by design: contact (Phase 7), home JSON-LD, RSS and analytics (out of scope in the spec).
- **Placeholder scan.** Every code step holds complete code; expected outputs are given with exact test counts. Owner-review items (FR/VI strings) are flagged, not blank.
- **Contract names.** `PublicLayout` props and `head` slot, `LanguageSwitcher`, `MissingTranslation`, `Alternate`, `ProjectDetail.alternates`, `listTags`, `getResume`, `Storage.get`, `MEDIA_KEY`, `getStorage`, `siteUrl`, `publicWhere` (via queries), `createTestDb`/`make*` signatures, `sql`/`login` fixtures as in the parent and Phases 2 to 5. Additions are listed below.

## Parent plan changes needed

1. **Public queries contract:** add `listPublicLocales(db, { now, kind })`, `listPublicDocuments(db, { now, kind })` (`PublicDocument { id, alternates, updatedAt }`), `listResumeLocales(db)` and `getSitemapData(db, now)` (`SitemapData`), all in `public.ts`, all behind `publicWhere` (Task 6.1). Update the `public.ts` row of the layout table to "2, 6" (already so).
2. **Public UI contract:** `PublicLayout.alternates` is documented for the switcher; add that `<SeoHead slot="head" alternates=… />` takes a separate list (`Alternate[]` of public translations, `"all"`, `"none"`) and that pages whose own locale has no content pass `noindex`. Add `src/components/public/{SeoHead,SearchForm,TagChips,ProjectArticle,PostArticle,ExperienceList,SkillList}.astro`, `src/lib/i18n/format.ts`, `src/lib/public/articles.ts`, `src/lib/server/resume-pdf.ts` to the directory table under Phase 6.
3. **Phase 4 Builder call "Preview route":** the preview page now renders `PublicLayout` plus `ProjectArticle`/`PostArticle`; test ids are `article-title`/`article-body` (Phase 4's e2e edit is in Task 6.10), and `PreviewContent` gains `project`/`post` (Task 6.9). Phase 4's Task 4.10 page code is superseded by Task 6.9.
4. **Phase 5 Task 5.5 `routes`:** Task 6.7 adds `routes.resumePdf`.
5. **Phase 5 dictionaries:** Task 6.3 adds groups `work`, `journal`, `search`, `about`, `resume` to all three files.
