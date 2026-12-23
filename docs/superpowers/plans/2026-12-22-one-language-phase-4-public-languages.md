# One Language, Phase 4: Public Languages

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner turns French and Vietnamese on or off in the admin, and a language that is off leaves the whole public site without losing content.

**Architecture:** A new column in the `site_settings` table from phase 2 stores the public languages. The middleware exposes them as a lazy, once-per-request `locals.publicLocales()` and redirects pages of a turned-off language. The language picker, switcher, head tags and sitemap all read the same list.

**Tech Stack:** Astro 7, Drizzle on SQLite/D1, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-one-language-design.md` ("Public languages in the admin", "What turning a language off does"). **Parent:** `2026-12-22-one-language.md`, tasks 1, 2, 3, 4 and 6, which wins on conflict.

**Needs:** phases 1, 2 and 3 merged.

**Usable result:** The switches work end to end. Task 1 alone would show switches that do nothing, so this phase ships as one PR.

## Global Constraints

- English is the default and always public. Order everywhere: en, fr, vi.
- A turned-off language is skipped at each step of the selection: clicked choice, country, `Accept-Language`, English.
- Redirects are `302` with `no-store`, never permanent.
- Stored content, publishing states, admin editing, admin previews and `/media/...` files do not change.
- `src/**` uses no `node:*` or `process`. Never hand-edit `drizzle/`.
- Each task ends with `pnpm check > tmp/check.log 2>&1 && git commit ...`; read the real exit code.
- Browsers run only through `pnpm e2e:docker`. Never touch the live container on port 4321.

## Review Focus

- **The settings table cannot be read** (failed query, or code running before its migration): pages, `/` and the 404 still answer, with all languages on. Task 2c.
- **Junk in the form or the stored value** (`de`, invalid JSON, no English): English stays on and nothing crashes. Task 1.
- **An article has a public translation in a language that is turned off:** the switcher and head tags never offer it. Tasks 3 and 4c.
- **Someone returns to an open contact form after its language was turned off:** the message is accepted and the thank-you page still appears. Task 3.
- **The owner previews a translation in a turned-off language:** it renders instead of redirecting. Task 3.

## Verified before planning

- Astro 7.5.2 runs the middleware again when it renders `404.astro`, with the original request URL and empty params (`astro/dist/core/errors/default-handler.js`). So `locals` is set there and a redirect keyed on `params.locale` cannot loop. If middleware throws, the page is retried without it, so helpers must tolerate missing locals.
- `/admin/preview/[type]/[id]/[locale]` also has `params.locale`; exclude admin paths explicitly.
- `push-to-cf.mjs` takes its table list from the schema; only its test fixture needs the new column.
- Playwright runs with `workers: 1`; later spec files share the database.
- Found while splitting: `test/pages/seo-endpoints.test.ts` calls the sitemap with `{}` and the `/` test context has no `locals`. Both need `locals: {}` once those pages read the setting.

---

### Task 1: Public languages in the database and the admin

**Files:**

- Create: `src/lib/server/content/languages.ts`, `src/lib/server/content/admin/languages.ts`, `src/actions/admin/languages.ts`, `src/pages/admin/languages.astro`, generated `drizzle/*_public_locales.sql`
- Modify: `src/lib/server/db/schema.ts`, `src/actions/index.ts`, `src/layouts/AdminLayout.astro`, `test/helpers/push-to-cf.mjs`, `README.md`
- Test: `test/admin/languages.test.ts` (new), `test/pages/admin-layout.test.ts`, `e2e/release-polish.spec.ts`

**Interfaces:**

- Consumes: table `siteSettings` (phase 2)
- Produces: its new column `publicLocales`, nullable text (JSON array); null means all languages. This replaces the parent's new table, because phase 2 already created it.
- Produces: `getPublicLocales(db: Db): Promise<Locale[]>`; `savePublicLocales(deps: AdminDeps, fd: FormData): Promise<FormResult>`; `actions.admin.languages.save`

- [ ] **Step 1: Write the failing tests** in `test/admin/languages.test.ts`

```ts
const store = (db: Db, publicLocales: string) =>
  db.insert(siteSettings).values({ id: 1, publicLocales, updatedAt: T0 });

test("every language is public until the owner saves", async () => {
  const { db } = await adminDeps();
  expect(await getPublicLocales(db)).toEqual(["en", "fr", "vi"]);
});

test("saving keeps English, site order and only known languages", async () => {
  const deps = await adminDeps();
  expect(
    await savePublicLocales(deps, form({ language: ["vi", "de"] })),
  ).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "vi"]);
  expect(
    await savePublicLocales(deps, form({ language: ["vi", "fr"] })),
  ).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "fr", "vi"]);
  expect(await savePublicLocales(deps, form({}))).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en"]);
});

test.each([
  ["not json", ["en", "fr", "vi"]],
  ['{"fr":true}', ["en", "fr", "vi"]],
  ['["fr","xx"]', ["en", "fr"]],
])(
  "a stored value of %s cannot take the site down",
  async (stored, expected) => {
    const { db } = await adminDeps();
    await store(db, stored);
    expect(await getPublicLocales(db)).toEqual(expected);
  },
);
```

Also test that the two settings do not overwrite each other: with the opening soon page on, saving languages keeps it on, and `getPublicLocales` returns all three when only the opening soon setting was ever saved.

Add `"Languages"` to the labels in `test/pages/admin-layout.test.ts`.

- [ ] **Step 2: Run** `pnpm vitest run test/admin/languages.test.ts test/pages/admin-layout.test.ts`. Expected: FAIL (missing modules, column and label).
- [ ] **Step 3: Add the column** to `siteSettings`, then run `pnpm db:generate --name public_locales`. Expected: one new SQL file with a single `ALTER TABLE … ADD`.
- [ ] **Step 4: Implement the two functions.** The save reads `fd.getAll("language")` and upserts row 1, setting only `publicLocales` and `updatedAt`.
- [ ] **Step 5: Add the action** with `adminForm(savePublicLocales)` and register `languages` in `src/actions/index.ts`.
- [ ] **Step 6: Build the page.** Follow `resume.astro` for results, `afterSave` and `FormMessage`. Title "Languages"; text "Visitors can see the site in these languages. You can edit all of them at any time."; one checkbox per language (`name="language"`, label from `LOCALE_LABELS`); English is checked and disabled, labelled "English (default, always on)"; button "Save languages". Add the nav entry after "Messages", before "Site".
- [ ] **Step 7: Cover the copies and layout checks.** Give the `site_settings` row in `test/helpers/push-to-cf.mjs` a value for the new column and `/admin/languages` to `ADMIN_PATHS` in `e2e/release-polish.spec.ts`. Add the page to the admin list in `README.md`.
- [ ] **Step 8: Run** the Step 2 command plus `pnpm vitest run test/scripts`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(admin): choose the public languages`

---

### Task 2c: Read the setting once per request

**Files:**

- Create: `src/lib/public/languages.ts`
- Modify: `src/env.d.ts`, `src/middleware.ts`, `src/pages/index.ts`, `src/pages/404.astro`
- Test: `test/middleware.test.ts`, `test/pages/endpoints.test.ts`, `test/pages/notfound.test.ts`

**Interfaces:**

- Consumes: `getPublicLocales(db)` (Task 1); `visitorLocale(request, saved, enabled)` (phase 3)
- Produces: `App.Locals.publicLocales: () => Promise<readonly Locale[]>`, and `publicLocalesOf(locals: Partial<App.Locals>): Promise<readonly Locale[]>`, which returns `LOCALES` when the function is missing

- [ ] **Step 1: Write the failing tests.**

`middleware.test.ts`: mock `getPublicLocales`. Calling `ctx.locals.publicLocales()` twice queries once; when it rejects, it returns all three and logs once; a request that never calls it never queries.

`endpoints.test.ts`: with `en` and `fr` public, country `VN` and `accept-language: vi, fr;q=0.5` gives `/fr`; a saved `vi` with nothing else gives `/en`.

`notfound.test.ts`: `/fr/nope` with only `en` and `vi` public and country `VN` is Vietnamese.

- [ ] **Step 2: Run** `pnpm vitest run test/middleware.test.ts test/pages`. Expected: FAIL on the new cases.
- [ ] **Step 3: Update the middleware.** Set the memoized `locals.publicLocales` before any early return that renders a page. It catches failures, logs them and returns `LOCALES`. It queries only when called, so `/media` and `/healthz` cost nothing.
- [ ] **Step 4: Use it** in `/` and the 404 page instead of `LOCALES`. The 404 page uses the first path segment only when it is a public language.
- [ ] **Step 5: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 6: Gate and commit** `feat(i18n): pick only public languages`

---

### Task 3: Turned-off languages leave the public site

**Files:**

- Create: `src/lib/server/content/language-redirect.ts`
- Modify: `src/middleware.ts`, `src/lib/server/content/public.ts`, `src/pages/sitemap.xml.ts`, `src/components/public/SeoHead.astro`, `README.md`
- Test: `test/content/language-redirect.test.ts` (new), `test/middleware.test.ts`, `test/seo/sitemap.test.ts`, `test/pages/seo-head.test.ts`, `test/pages/seo-endpoints.test.ts`

**Interfaces:**

- Consumes: `locals.publicLocales()`, `publicLocalesOf`, `visitorLocale`, `LANGUAGE_COOKIE`
- Produces: `languageRedirect(db: Db, a: { url: URL; slug?: string; from: Locale; to: Locale; now: Date }): Promise<string>`
- Produces: `getSitemapData(db, now, enabled: readonly Locale[] = LOCALES)`

- [ ] **Step 1: Write the failing tests.** `language-redirect.test.ts`, from `fr` to `en`, with a post public in both languages, a second post public only in French, and a project public in both:

| From                          | To                   |
| ----------------------------- | -------------------- |
| `/fr`                         | `/en`                |
| `/fr/about`                   | `/en/about`          |
| `/fr/blog?tag=x&q=y`          | `/en/blog`           |
| `/fr/contact?sent=1`          | `/en/contact?sent=1` |
| `/fr/contact?sent=2`          | `/en/contact`        |
| `/fr/resume.pdf`              | `/en/resume`         |
| `/fr/blog/bonjour`            | `/en/blog/hello`     |
| `/fr/blog/seul` (French only) | `/en/blog`           |
| `/fr/projects/inconnu`        | `/en/projects`       |
| `/fr/projects/vivant`         | `/en/projects/live`  |

Middleware tests, with only `en` and `vi` public: `GET` and `HEAD` `/fr/about` with country `VN` give 302, `/vi/about`, `no-store` and the security headers, without rendering; `POST /fr/contact` renders; `/admin/preview/post/1/fr` with a session renders; `/vi/about` renders. With the opening soon page also on, `GET /fr` goes to a public language, and `POST /fr/blog` gives 302 without rendering.

Sitemap test: the opening soon sitemap also leaves out turned-off languages. With `["en"]`, a project public in en and fr yields only its English URL, no `hreflang`, and an item public only in French is absent. Head test: with `locals.publicLocales` returning `["en", "vi"]` and alternates in all three, there is no `hreflang="fr"` and no `og:locale:alternate` of `fr_FR`.

- [ ] **Step 2: Run** `pnpm vitest run test/content test/middleware.test.ts test/seo test/pages`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement `languageRedirect`.** Use `getProject` / `getPost` with the source language and read the target slug from `alternates`. Build paths with `routes`. Take the slug from `context.params`, not from the raw URL.
- [ ] **Step 4: Redirect in the middleware**, after the admin guard and before `next()`, when `params.locale` is off, the method is `GET` or `HEAD`, and the path is not under `/admin`. It runs **before** the opening soon step, so a turned-off language never shows an opening page of its own.
- [ ] **Step 5: Filter the sitemap and the head.** Filter sitemap rows by language before grouping, so a hidden translation cannot change `lastmod`. `SeoHead` filters `expandAlternates(alternates)` by `publicLocalesOf(Astro.locals)`.
- [ ] **Step 6: Document** in `README.md` what turning a language off does.
- [ ] **Step 7: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(i18n): redirect and unlist turned-off languages`

---

### Task 4c: The button follows the setting

**Files:**

- Modify: `src/components/public/LanguageSwitcher.astro`, `src/components/public/SiteHeader.astro`, `PRODUCT.md`, `DESIGN.md`, `README.md`
- Test: `test/pages/layout.test.ts`

**Interfaces:**

- Consumes: `publicLocalesOf(Astro.locals)` (Task 2c)

- [ ] **Step 1: Write the failing tests**, rendering with `locals: { publicLocales: async () => [...] }`. The phase 1 cases stay as the "all public" cases.

| Page | Public | Alternates   | Result                         |
| ---- | ------ | ------------ | ------------------------------ |
| en   | en, vi | all          | links `/vi`                    |
| vi   | en, vi | all          | links `/en`                    |
| en   | en     | all          | renders nothing, no `<nav`     |
| en   | en, vi | en, fr slugs | no link, muted                 |
| fr   | en, vi | none         | no link, muted (admin preview) |

- [ ] **Step 2: Run** `pnpm vitest run test/pages/layout.test.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement** in the component's frontmatter: candidates must be public, and fewer than two public languages renders nothing. In that case `SiteHeader` also drops the room phase 1 reserves beside Contact.
- [ ] **Step 4: Update the docs.** `PRODUCT.md`: owner-controlled languages. `DESIGN.md` and `README.md`: when the button is hidden.
- [ ] **Step 5: Run** `pnpm vitest run test/pages test/design`. Expected: PASS.
- [ ] **Step 6: Gate and commit** `feat(public): offer only public languages`

---

### Task 6c: Prove phase 4 in a browser

**Files:**

- Create: `e2e/languages.spec.ts`

- [ ] **Step 1: Write the spec.** Use `resetAuthState` and `login`; delete the `site_settings` row in `beforeEach` and `afterEach`, so a failure cannot leave a language off. Cases: English is checked and disabled; turning French off makes `/fr/about` land on `/en/about`, makes the button go en → vi and removes `/fr` from new head tags; turning both off removes the button; turning them on again restores `/fr/about`. Phase 3 already sends `cf-ipcountry: XX` with every request, so the landing language does not depend on where the tests run.
- [ ] **Step 2: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`.
- [ ] **Step 3: Run** `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`.
- [ ] **Step 4: Look at it.** In the Playwright container, take screenshots of `/admin/languages` and of the header with three, two and one public languages, at iPhone 13 and 1440 px. Fix what is wrong and rerun the affected checks.
- [ ] **Step 5: Gate and commit** `test(e2e): turn public languages off and on`
- [ ] **Step 6: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

## Merge Danger, for the PR

- The migration only adds a nullable column. Rolling the code back leaves it unused.
- `push-to-cf.mjs` refuses to run while the home box and D1 have different migrations. After merging, update both before the next copy.

After the merge, delete this feature's spec and plans in one commit (`docs/playbook/workflow.md`).

The branch is not pushed and no PR is opened without the owner's go-ahead.
