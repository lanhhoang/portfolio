# One Language, Phase 2: Opening Soon Page

> **Revision notes (2026-12-23, before implementation).** Checked against `master` at `5527741` with a throwaway
> prototype of tasks 1 to 3 in a scratch worktree, run in the Playwright container on both targets. No decision changed.
>
> - **Motion (2, Step 5):** copied as it is, the mock's CSS never animates in a production build. Lightning CSS turns an
>   `animation` shorthand without a name into `animation: none`. The step now asks for longhands, which do animate.
> - **One read per request (3):** a page that answers 404 runs the middleware twice, with new `locals` but the same
>   `Request`, so the setting was read twice. The step now remembers the read per `Request`.
> - **Tests the plan missed (1, 2):** the list of admin actions, the table count in the push round trip, and the typed
>   `locals` in the admin layout test all break.
> - **e2e (4):** the spec must seed a profile and delete it again. Left behind, it breaks `e2e/public-site.spec.ts`. It
>   must also clear the inbox, because the form accepts three messages per hour.
> - **Smaller:** a token for the door handle; contrast measured on the scene's own colours; `.impeccable/design.json`; the
>   "22 application tables" in the runbook; `pnpm dev` without the migration answers 503.
> - **Confirmed:** the scene matches the mock with the real font and button. Five names, one of 30 characters, stay inside
>   the light in three languages at twelve window sizes, with no sideways scroll. Every address in the spec's table
>   behaves, as do encoded and doubled-slash paths. The security policy blocks nothing.
> - **Baseline:** `pnpm check` passes with 785 tests.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin switch that replaces the public site with one animated "opens soon" page and the contact form, so the owner can launch the domain before the content exists.

**Architecture:** A singleton `site_settings` row holds the switch. The middleware reads it once per public request and decides: pass, go to the opening page, or answer 503. The home page renders the scene when the switch applies; the layout drops the section links everywhere else.

**Tech Stack:** Astro 7, Drizzle on SQLite/D1, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-opening-soon-design.md`, with the approved mock `2026-12-22-opening-soon-mock.md` beside it. The spec wins on conflict. This phase has no part in the parent plan `2026-12-22-one-language.md`.

**Needs:** phase 1 merged (the language button and `Icon`).

**Usable result:** The site can go live on its domain with this page while the content is written.

## Global Constraints

- "Visitor" means a request without a valid admin session. The owner sees the real site while signed in.
- No real page may reach a visitor while the switch is on, or while it cannot be read, by any HTTP method.
- Redirects are `302` with `no-store`. The opening page is `200` and indexable.
- Animation is CSS only, plays once, and sits inside `prefers-reduced-motion: no-preference`: start 0.5 s, length 2.6 s, `cubic-bezier(0.16, 1, 0.3, 1)`, the same for lamp, door and floor light.
- The content security policy does not change, so no `style="…"` attributes and no inline scripts.
- No emoji in the interface. New public strings go in all three dictionaries.
- `src/**` uses no `node:*` or `process`. Never hand-edit `drizzle/`.
- Each task ends with `pnpm check > tmp/check.log 2>&1 && git commit ...`; read the real exit code.
- Browsers run only through `pnpm e2e:docker`. Never touch the live container on port 4321.

## Review Focus

- **The switch cannot be read** (failed query, missing table): visitors get a 503, never a real page; the admin still works. Task 3.
- **A `POST` to a closed page**, with or without a form action: it redirects and renders nothing. Task 3.
- **The owner's session expires while the switch is on:** the next public page is the opening page, not the real one. Task 3.
- **A profile text is missing in one language:** the page shows "Portfolio" and no headline, never English. Task 2.
- **A one-line or long name on a phone:** it wraps inside the light and never scrolls sideways. Tasks 2 and 4.

## Verified before planning

- The middleware validates the session before it calls `next()`, so visitors and the owner can be told apart there.
- Astro runs the middleware again for `404.astro` with empty params, so `locals` is set for the 404 page too.
- `/admin/preview/...` also has `params.locale`; exclude admin paths explicitly.
- `test/middleware.test.ts` mocks `getDb` as `{}`. Every test with a locale needs the setting mocked, or it would get a 503.
- The minifier runs only in builds, so `pnpm dev` and unit tests cannot show the lost animation. Only e2e can.
- `test/design/design-md.test.ts` requires the colours in `DESIGN.md` and `global.css` to be the same set.
- `pull-prod.mjs` and `push-to-cf.mjs` copy every table in the schema; only the push fixture needs a row.
- With `CONTACT_TO` set and Resend not configured, messages are marked "delivered" though nothing was sent. The docs must say to leave `CONTACT_TO` empty; the mailer does not change.

---

### Task 1: The switch

**Files:**

- Create: `src/lib/server/content/site-settings.ts`, `src/lib/server/content/admin/site.ts`, `src/actions/admin/site.ts`, `src/pages/admin/site.astro`, generated `drizzle/*_site_settings.sql`
- Modify: `src/lib/server/db/schema.ts`, `src/actions/index.ts`, `src/layouts/AdminLayout.astro`, `test/helpers/push-to-cf.mjs`, `docs/operations.md`
- Test: `test/admin/site.test.ts` (new), `test/actions/tree.test.ts`, `test/scripts/push-to-cf-roundtrip.test.ts`, `test/db/schema.test.ts`, `test/pages/admin-layout.test.ts`, `e2e/release-polish.spec.ts`

**Interfaces:**

- Produces: table `siteSettings` (`site_settings`): `id` integer primary key, `openingSoon` boolean-mode integer not null default false, `updatedAt` timestamp not null. Phase 4 adds a column to it.
- Produces: `getOpeningSoon(db: Db): Promise<boolean>`, false without a row, **throws** when the query fails; `saveOpeningSoon(deps: AdminDeps, fd: FormData): Promise<FormResult>`; `actions.admin.site.save`

- [ ] **Step 1: Write the failing tests** in `test/admin/site.test.ts`

```ts
test("the opening page is off until the owner turns it on, and can be turned off again", async () => {
  const deps = await adminDeps();
  expect(await getOpeningSoon(deps.db)).toBe(false);
  expect(await saveOpeningSoon(deps, form({ openingSoon: "on" }))).toEqual({
    ok: true,
  });
  expect(await getOpeningSoon(deps.db)).toBe(true);
  expect(await saveOpeningSoon(deps, form({}))).toEqual({ ok: true });
  expect(await getOpeningSoon(deps.db)).toBe(false);
});

test("a setting that cannot be read is an error, not 'off'", async () => {
  const { db } = await adminDeps();
  await db.run(sql`drop table site_settings`);
  await expect(getOpeningSoon(db)).rejects.toThrow();
});
```

Add `"site_settings"` after `"resume_translations"` in `test/db/schema.test.ts`, `"site.save"` to the names in `test/actions/tree.test.ts`, and `"Site"` to the labels in `test/pages/admin-layout.test.ts`. In `test/scripts/push-to-cf-roundtrip.test.ts`, `22 + 4` becomes `23 + 4`.

- [ ] **Step 2: Run** `pnpm vitest run test/admin/site.test.ts test/actions test/db/schema.test.ts test/pages/admin-layout.test.ts test/scripts/push-to-cf-roundtrip.test.ts`. Expected: FAIL (missing modules, action, table and label).
- [ ] **Step 3: Add the table** under a `// Site settings (singleton, id = 1)` comment, then run `pnpm db:generate --name site_settings`. Expected: one new SQL file with a single `CREATE TABLE`.
- [ ] **Step 4: Implement the functions and the action.** The save upserts row 1 and sets only `openingSoon` and `updatedAt`, so later columns survive.
- [ ] **Step 5: Build the page.** Follow `resume.astro` for results, `afterSave` and `FormMessage`. Title "Site"; checkbox "Opening soon page" (`name="openingSoon"`); text "Visitors see only the opening page and the contact form. You still see the real site while signed in. To see what visitors see, open the site in a private window."; button "Save". Add the nav entry "Site" after "Messages".
- [ ] **Step 6: Cover the copies and layout checks.** Add an `insert into site_settings` row with the switch on to the fixture in `test/helpers/push-to-cf.mjs`, next to `admin_totp_state`, and `/admin/site` to `ADMIN_PATHS` in `e2e/release-polish.spec.ts`. The fixture's comment and "What the push does" in `docs/operations.md` say 22 tables; make both 23.
- [ ] **Step 7: Run** the Step 2 command plus `pnpm vitest run test/scripts`. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(admin): add the opening soon switch`

---

### Task 2: The page

Built before the rule that sends visitors to it, so no commit can redirect to a real home page.

**Files:**

- Create: `src/components/public/OpeningSoon.astro`
- Modify: `src/env.d.ts`, `src/pages/[locale]/index.astro`, `src/layouts/PublicLayout.astro`, `src/components/public/SiteHeader.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `src/styles/global.css`, `DESIGN.md`, `.impeccable/design.json`, `PRODUCT.md`
- Test: `test/pages/opening-soon.test.ts` (new), `test/pages/public-layout.test.ts`, `test/pages/admin-layout.test.ts`, `test/design/contrast.test.ts`

**Interfaces:**

- Produces: `App.Locals.openingSoon: boolean` (this response shows visitors the opening state) and `App.Locals.openingSoonReminder: boolean` (signed in, and the switch is on). Task 3 sets both; missing counts as false.
- Produces: `PublicLayout` prop `chrome?: "full" | "reduced" | "none"`, default `"reduced"` when `Astro.locals.openingSoon`, else `"full"`. `reduced` hides the section links in the header; `none` renders no header and no footer. The skip link and `<main id="main">` stay in all three.
- Produces: dictionary keys `opening.status`, `opening.note`, `opening.action`

Copy, exactly:

| Key      | en                                          | fr                                                  | vi                                                     |
| -------- | ------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| `status` | This site opens soon.                       | Ce site ouvre bientôt.                              | Trang web sắp ra mắt.                                  |
| `note`   | I am still preparing the work to show here. | Je prépare encore les réalisations à présenter ici. | Tôi vẫn đang chuẩn bị các dự án để giới thiệu tại đây. |
| `action` | Get in touch                                | Me contacter                                        | Liên hệ với tôi                                        |

- [ ] **Step 1: Write the failing tests.** `opening-soon.test.ts` renders the home page with `locals: { locale, adminSessionId: null, openingSoon: true, openingSoonReminder: false }` (the type wants all four), using the mocks of `home.test.ts`:

  - en: `<h1` contains "Ada"; the label has the status, "Product engineer" and the note, in that order; the action links `/en/contact` even though the profile has an email; `mailto:` does not appear.
  - en: no `home-work`, no `home-journal`, no link to `/en/projects`, no `<header`, no `<footer`; `listProjects` and `listPosts` are never called.
  - en: canonical is `https://example.test/en`, there is no `noindex`, and the description is "This site opens soon. Product engineer".
  - vi (no profile text): `<h1` contains "Portfolio", the Vietnamese status is present, "Product engineer" is absent, and the page is `noindex`.
  - The lamp, beam, door and floor elements have `aria-hidden="true"`, and no element has a `style=` attribute.

  `public-layout.test.ts`: with `openingSoon: true`, the header has the name and the language button but no link to `/en/projects`; the footer is still there. `contrast.test.ts`: add `ink`, `muted` and `accent` on `scene-wall` and on `scene-light`, each 4.5. `admin-layout.test.ts`: add both new fields, false, to its `locals`, or `pnpm typecheck` fails.

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/design`. Expected: FAIL on the new cases.
- [ ] **Step 3: Add `chrome`** to the layout and a matching prop to `SiteHeader`. In `none`, `<main>` also loses its width, margin and padding classes, or the scene becomes an inset box. In `reduced`, also drop the negative margin phase 1 puts around the language button; without the section links it would pull the button over the name.
- [ ] **Step 4: Add the scene colours** to `global.css` as `light-dark()` tokens with the mock's values: `--scene-wall`, `--scene-light`, `--scene-floor`, `--scene-doorway`, `--scene-leaf`, `--scene-handle`. Only `#c6c6c1` is new; add it to the `DESIGN.md` frontmatter as `floor-light`, with `floor-dark` `#1b1e1c`, and both to `colorMeta` in `.impeccable/design.json`.
- [ ] **Step 5: Build `OpeningSoon.astro`** from the mock: same geometry, timing and breakpoint, in a scoped `<style>`. Do not copy the mock's `animation: 2.6s 0.5s …` line: write `animation-duration`, `animation-delay`, `animation-timing-function` and `animation-fill-mode` separately, with a comment saying that the minifier drops a shorthand without a name. Replace the mock's `EN` with the real `LanguageSwitcher`. The name wraps by itself instead of `<br>`: give the `h1` a `max-width` of `4.1em` and `overflow-wrap: break-word`. Keep hyphenated words whole in the headline, as the home label does.
- [ ] **Step 6: Use it in the home page** when `Astro.locals.openingSoon`, with `chrome="none"` and without querying projects or posts. The page keeps its existing `SeoHead`.
- [ ] **Step 7: Update the docs.** `DESIGN.md`: the scene as a named exception to "no decorative shapes", for this page only, and its motion. Add the motion to `.impeccable/design.json` too. `PRODUCT.md`: the opening page and who sees it.
- [ ] **Step 8: Run** `pnpm vitest run test/pages test/design test/i18n`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(public): add the opening soon page`

---

### Task 3: Close the public site to visitors

**Files:**

- Create: `src/lib/server/opening-soon.ts`
- Modify: `src/middleware.ts`, `src/pages/sitemap.xml.ts`, `src/lib/server/seo.ts`, `src/layouts/AdminLayout.astro`
- Test: `test/server/opening-soon.test.ts` (new), `test/middleware.test.ts`, `test/pages/seo-endpoints.test.ts`, `test/pages/admin-layout.test.ts`

**Interfaces:**

- Consumes: `getOpeningSoon(db)` (Task 1); `locals.openingSoon`, `locals.openingSoonReminder` (Task 2)
- Produces: `type OpeningSoonState = "on" | "off" | "unreadable"` and the pure `openingSoonDecision(a: { pathname: string; locale: Locale | null; state: OpeningSoonState }): "pass" | "home" | "unavailable"`, called for visitors only

- [ ] **Step 1: Write the failing tests.** `openingSoonDecision`:

| Path               | off  | on   | unreadable  |
| ------------------ | ---- | ---- | ----------- |
| `/en`              | pass | pass | unavailable |
| `/fr/contact`      | pass | pass | unavailable |
| `/en/about`        | pass | home | unavailable |
| `/en/blog/x`       | pass | home | unavailable |
| `/en/contact/x`    | pass | home | unavailable |
| `/en/resume.pdf`   | pass | home | unavailable |
| `/sitemap.xml`     | pass | pass | unavailable |
| `/`, `/robots.txt` | pass | pass | pass        |

`middleware.test.ts`, with `getOpeningSoon` mocked (false by default, so the existing tests keep their meaning):

- On, visitor: `GET`, `HEAD` and `POST` `/en/blog` give 302, `/en`, `no-store`, the security headers, and the page never renders. The same for `POST /en/blog?_action=contact.send`.
- On, visitor: `/en` and `/en/contact` render with `locals.openingSoon` true; so does an unknown path, for the 404 page.
- On, valid session: every path of the table renders with `openingSoon` false, for `GET`, `HEAD` and `POST`; `/admin` renders with `openingSoonReminder` true. On, expired session: `/en/blog` gives 302.
- Rejecting: `/en/about` gives 503, `no-store`, plain text, logs once and renders nothing; `/admin` with a session renders with no reminder; an unknown path renders with `openingSoon` true.
- `/media/x`, `/healthz` and a signed-out `/admin/login` never read the setting. Two middleware runs with the same `Request` object read it once, as when Astro renders the 404 page.

`seo-endpoints.test.ts`: pass `locals` in the context. With `openingSoon: true`, a site with a French and an English profile and one public post lists exactly `/en` and `/fr`, with `no-store`. `admin-layout.test.ts`: with the reminder, the page contains "Opening soon page is on" linking to `/admin/site`; without it, it does not.

- [ ] **Step 2: Run** `pnpm vitest run test/server/opening-soon.test.ts test/middleware.test.ts test/pages`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement the decision and the middleware step.** Place it after the admin guard and before `next()`. Read the setting only for a visitor on a public path or the owner on an admin path, and keep the pending read in a module-level `WeakMap<Request, Promise<OpeningSoonState>>`, so that a 404 does not read or log twice. Set both `locals` on every path that reaches `next()`. The 503 body is "This site is temporarily unavailable. Please try again soon."
- [ ] **Step 4: Limit the sitemap** to the home page of each language with profile text when `locals.openingSoon`, with `Cache-Control: no-store`. In `seo.ts`, split the XML writing out of `sitemapXml` and reuse it with `group()` for the home pages only: `profileLocales` in `sitemapXml` also adds `/about`. Read the languages with `getProfile(db, "en")`, without querying projects or posts.
- [ ] **Step 5: Add the reminder** to `AdminLayout`, above the page content, for signed-in pages.
- [ ] **Step 6: Run** the Step 2 command plus `pnpm vitest run test/seo`. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(public): show visitors only the opening page while it is on`

---

### Task 4: Launch notes and browser proof

**Files:**

- Create: `e2e/opening-soon.spec.ts`
- Modify: `README.md`, `docs/operations.md`

- [ ] **Step 1: Write the spec.** Use `resetAuthState`, `login` and `sql` from `e2e/fixtures.ts`. In both `beforeEach` and `afterEach`, delete the rows of `site_settings`, `contact_messages`, `profile_translations` and `profile`, so a failure cannot leave the site closed, or a profile behind, for later specs. Then `beforeEach` inserts a profile with a name and headline in all three languages. Cases:

  - The owner turns it on in `/admin/site`, sees the reminder, and still sees the real `/en/projects`.
  - A fresh browser context gets the opening page at `/en`; `/en/projects` lands on `/en`; the language button leads to `/fr`; "Me contacter" opens the form; a sent message shows the thank-you page and appears in the admin inbox.
  - Turning it off brings `/en/projects` back in the fresh context.
  - Every text line sits inside the open light at 320, 390, 768, 1024, 1280, 1440 and 1920 px in en, fr and vi, with no sideways scroll. Measure as the mock does: the light widens by `--slope` per pixel below the lamp, on each side. Emulate reduced motion, so the light is fully open. Repeat at 320 and 1440 px with a 30-character name.
  - The scene starts at 0, 0 and is as wide as the window, at 320 and 1920 px.
  - With reduced motion, `document.getAnimations()` is empty. Otherwise it holds exactly three, and the computed delay, duration and easing of the lamp's light, the door and the floor light are `0.5s`, `2.6s` and `cubic-bezier(0.16, 1, 0.3, 1)`. This is the only test that catches the minifier problem.

- [ ] **Step 2: Write the launch notes** in `docs/operations.md`, "Launch with the opening soon page": profile text in each language; real public email and links; Turnstile keys; `CONTACT_TO` empty until Resend works; switch on; private-window check; how to open the site.
- [ ] **Step 3: Update the cutover.** Switch the page on **on the home box, before its final backup**, because the push replaces everything on Cloudflare, `site_settings` included. Before the hostname rule is removed, check as a signed-out visitor that `/en/projects` lands on `/en`. In step 9, `/en/resume.pdf` redirects while the switch is on, unless signed in, and `/sitemap.xml` lists only home pages. Its check that a message reaches your inbox cannot pass before Resend works: until then, the message must appear in `/admin/messages` as failed, with "CONTACT_TO is not set". In "Giving up", say to turn the switch off again if the home box should show the full site. Add the switch to `README.md`, and to its note on `pnpm dev`: until `node scripts/migrate.mjs` has run, public pages answer 503 too.
- [ ] **Step 4: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`, then `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0` for both.
- [ ] **Step 5: Look at it.** In the Playwright container, take screenshots of the page in all three languages at iPhone 13 and 1440 px, light and dark, plus 320 px, the contact form with its reduced header, and `/admin/site`. Add one of `/vi` with a Vietnamese name such as "Nguyễn Thị Phương Thảo", to check that stacked marks do not touch the line above. Compare the page with the mock. Fix what is wrong and rerun the affected checks.
- [ ] **Step 6: Gate and commit** `docs: explain launching with the opening soon page`, with the e2e spec in its own commit `test(e2e): close and open the public site`.
- [ ] **Step 7: Whole-branch review** on the most capable model, asked to look for any way a real page reaches a visitor. Fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

## Merge Danger, for the PR

- The migration only adds a table, and the switch is off by default, so merging changes nothing for visitors.
- Code without its migration answers 503 to visitors. Both start paths (`pnpm start`, `deploy:cf`) migrate first; `pnpm dev` does not, so run `node scripts/migrate.mjs` once after pulling.
- `push-to-cf.mjs` refuses to run while the home box and D1 have different migrations. Update both before the next copy.

The branch is not pushed and no PR is opened without the owner's go-ahead.
