# Portfolio v5 Phase 4: Admin CMS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the signed-in owner manage every piece of public content from the browser: profile, experience, skills, résumé PDFs, tags, projects and posts in English, French and Vietnamese, with uploads, markdown preview, scheduling, publish/unpublish under the English-first rule, a preview page for any translation, and a dashboard of what needs attention.

**Usable result:** `/admin` shows drafts, upcoming scheduled items, unread messages and failed deliveries. `/admin/projects` and `/admin/posts` list every record with a Missing / Draft / Scheduled / Published badge per language; the edit page has language tabs, a markdown editor with preview, a scheduling input, and Save as draft / Publish / Schedule / Unpublish buttons. Publishing French before English, or unpublishing English while French is public, is refused with a message naming what to fix. Slugs generate from titles and a published slug needs an explicit confirmation to change. `/admin/profile`, `/admin/experience`, `/admin/skills`, `/admin/resume` and `/admin/tags` edit the rest, with portrait, cover, gallery and PDF uploads stored through the `Storage` adapter and served from `/media/<key>`. `/admin/preview/<type>/<id>/<locale>` renders any translation regardless of state. Every form works without JavaScript; three small Svelte islands improve the markdown editor, the schedule input and image previews.

**Architecture:** One domain module per record type under `src/lib/server/content/admin/` takes `deps = { db, storage, now }` and `FormData` and returns the parent's `FormResult`, so Vitest covers every write against `createTestDb()` and `memoryStorage()` without Astro. Projects and posts share `publishable.ts` (slug resolution, the English-first plan, markdown at save time). Thin actions in `src/actions/admin/*.ts` wrap each domain function with `requireAdmin` through one helper. Pages are plain Astro forms (`method="POST" action={actions.admin.x}`) that re-render with preserved input or redirect after success (Post/Redirect/Get); repeated markup lives in shared components under `src/components/admin/`.

**Tech Stack:** Astro 7.5 Actions and pages, Svelte 5 runes (three islands), Drizzle + libsql (`db.batch`, never `db.transaction`), `astro/zod`, Tailwind 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§7 content model and publishing, §10 admin experience, §6 admin routes, §13 testing)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts this phase implements (Actions tree, Admin routes and islands, Uploads, Publishing, Forms). The parent wins on conflict; edit both in one commit. Differences are listed under "Parent plan changes".

**Branch:** `$(date +%Y%m%d)-portfolio-v5-phase-4-admin-cms`, from `master` after Phase 3 (`-portfolio-v5-phase-3-admin-auth`) merges. One phase, one PR.

**Depends on (earlier phases, by contract name):**

- Phase 1: `astro.config.mjs` (`security`, `env.schema`), `biome.json`, `vitest.config.ts`, `playwright.config.ts`, `src/styles/global.css`, `src/lib/i18n/locales.ts` (`LOCALES`, `Locale`, `isLocale`).
- Phase 2: `Db`, every table in `schema.ts`, `getDb()` and `getStorage()` in `src/lib/server/context.ts`, `Storage` and `memoryStorage()`, `validateUpload`, `contentKey`, `MEDIA_KEY`, `slugify`, `uniqueSlug`, `renderMarkdown`, `applyIntent`, `checkPublishOrder`, `displayState`, `TranslationTiming`, `Intent`, `createTestDb`, `T0`, `days` and the `make*` fixture builders in `test/helpers/db.ts`, the public queries `getProfile` and `getResume` (used once in tests).
- Phase 3: `requireAdmin` (`src/lib/server/auth/guard.ts`), `parseForm` and `FormResult` (`src/lib/server/forms.ts`), `src/layouts/AdminLayout.astro` (props `{ title }`; nav Dashboard, Projects, Posts, Tags, Profile, Experience, Skills, Résumé, Messages, Sign out), the middleware guard, `src/actions/index.ts` with `server = { auth: { login }, admin: { ping } }`, `e2e/fixtures.ts` (`login(page)`, `resetAuthState()`), `workers: 1` in `playwright.config.ts`.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-portfolio-v5-phase-<n>-<slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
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

Phase 4 additions:

- **Every admin action is built with `adminForm(...)` (or `requireAdmin` directly).** A Vitest test walks the whole `server.admin` tree and proves each action rejects a request with no session, so a new action cannot ship unguarded.
- **Writes only through domain functions.** Pages and actions contain no queries that change data; pages call `list*`/`get*`/`load*` readers.
- **Validation errors preserve input.** A failed form returns `{ ok: false, errors, values }`; the page re-renders the same form with `values` and field errors. Success redirects with `?saved=1`.
- **Uploads are checked by bytes** (`validateUpload`), stored under content-addressed keys, and never deleted by this phase (a key can be shared by two records; cleanup is out of scope).
- **No new dependencies.** Everything uses packages Phases 1–3 installed.

## Review Focus (parent item 2; phase-local A1–A3)

2. **English-first rule after later edits.** Unpublishing English or rescheduling it later must be rejected while French or Vietnamese is public or scheduled earlier. Task 4.11 test `"saving an English unpublish is rejected while French is published"` (posts), with the same rule checked for projects and for rescheduling; the shared plan is unit-tested in Task 4.1 (`publishable.test.ts`).

- **A1. Every admin action is guarded.** Task 4.11 test `"every admin action refuses a request without a session"` calls each action in `server.admin` with no session and expects `UNAUTHORIZED`; `"the admin action tree has exactly the parent contract's names"` pins the names.
- **A2. Uploads cannot be disguised or oversized, and `/media` only serves stored content keys.** Task 4.1 tests `"a missing, disguised or wrong-kind file is a field error and stores nothing"` and `"/media serves stored files with long cache headers and 404s everything else"`; Task 4.11 e2e `"a 3 MB portrait is accepted (the action body limit covers the 5 MB image cap)"`.
- **A3. Saved markdown is sanitized before it is stored,** in every place it is saved. Task 4.9 `"saving renders markdown and stores sanitized html"` (posts), Task 4.3 `"a translation renders the biography and shows up publicly"`, Task 4.4 `"translations render markdown and update in place"`, and e2e `"the markdown editor previews through the action"` (Task 4.11).

---

## File map (this phase)

| File                                                                                                                                                                     | Responsibility                                                                                                                                                                            | Task |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `src/lib/server/content/admin/shared.ts`, `publishable.ts`, `media.ts`, `src/lib/server/media.ts`                                                                        | `AdminDeps`, field schemas, `storeUpload`, `moveByPosition`, status helpers; slug resolution, English-first plan, translation preparation; upload and preview functions; `/media` serving | 4.1  |
| `test/admin/helpers.ts`, `publishable.test.ts`, `media.test.ts`, `form-state.test.ts`, `test/pages/locale-tabs.test.ts`                                                  | `adminDeps()`, `form()`, `pngFile()`, `pdfFile()`; helper tests                                                                                                                           | 4.1  |
| `src/lib/admin/form-state.ts`, `ui.ts`                                                                                                                                   | Page-side helpers: result → errors/redirect, action URLs, class names                                                                                                                     | 4.1  |
| `src/components/admin/{TextField,TextArea,Select,FormMessage,StatusBadge,LocaleTabs,DeleteConfirm,MoveButtons,PageHeader,TagPicker,NewRecordForm,PublishableList}.astro` | Shared form and list components                                                                                                                                                           | 4.1  |
| `src/actions/admin/_form.ts`, `media.ts`, `markdown.ts`, `src/actions/index.ts`, `src/pages/media/[key].ts`, `astro.config.mjs`                                          | `adminForm` helper, `media.upload`, `markdown.preview`, `/media/<key>`, action body limit                                                                                                 | 4.1  |
| `src/middleware.ts`, `test/middleware.test.ts`                                                                                                                           | `/media` reads skip the session lookup so signed-in requests keep the immutable cache headers                                                                                             | 4.1  |
| `src/components/admin/{MarkdownEditor,ScheduleInput,ImagePreview}.svelte`, `ImageField.astro`, `PublishableForm.astro`                                                   | The three islands and the components that host them                                                                                                                                       | 4.2  |
| `src/lib/server/content/admin/profile.ts`, `src/actions/admin/profile.ts`, `src/pages/admin/profile.astro`, `test/admin/profile.test.ts`                                 | Profile                                                                                                                                                                                   | 4.3  |
| `.../experience.ts`, `src/actions/admin/experience.ts`, `src/pages/admin/experience/{index,[id]}.astro`, `test/admin/experience.test.ts`                                 | Experience                                                                                                                                                                                | 4.4  |
| `.../skills.ts`, `src/actions/admin/skills.ts`, `src/pages/admin/skills.astro`, `test/admin/skills.test.ts`                                                              | Skills                                                                                                                                                                                    | 4.5  |
| `.../resume.ts`, `src/actions/admin/resume.ts`, `src/pages/admin/resume.astro`, `test/admin/resume.test.ts`                                                              | Résumé                                                                                                                                                                                    | 4.6  |
| `.../tags.ts`, `src/actions/admin/tags.ts`, `src/pages/admin/tags.astro`, `test/admin/tags.test.ts`                                                                      | Tags                                                                                                                                                                                      | 4.7  |
| `.../projects.ts`, `src/actions/admin/projects.ts`, `src/pages/admin/projects/{index,new,[id]}.astro`, `test/admin/projects.test.ts`                                     | Projects                                                                                                                                                                                  | 4.8  |
| `.../posts.ts`, `src/actions/admin/posts.ts`, `src/pages/admin/posts/{index,new,[id]}.astro`, `test/admin/posts.test.ts`                                                 | Posts                                                                                                                                                                                     | 4.9  |
| `.../preview.ts`, `.../dashboard.ts`, `src/pages/admin/preview/[type]/[id]/[locale].astro`, `src/pages/admin/index.astro`, `test/admin/{preview,dashboard}.test.ts`      | Preview pages and dashboard                                                                                                                                                               | 4.10 |
| `test/admin/english-first.test.ts`, `test/actions/tree.test.ts`, `e2e/admin-cms.spec.ts`, `e2e/admin-records.spec.ts`                                                    | Review Focus tests and browser flows                                                                                                                                                      | 4.11 |
| `README.md`                                                                                                                                                              | What the admin can do now                                                                                                                                                                 | 4.12 |

## Builder calls made in this plan

- **Task order differs from the brief.** The three islands (`MarkdownEditor`, `ScheduleInput`, `ImagePreview`) are built in Task 4.2, before any record page, because the shared translation form and the profile page host them. Shared helpers, `media.upload`, `markdown.preview` and `/media/[key]` are Task 4.1.
- **One `adminForm(run)` helper** (`src/actions/admin/_form.ts`) turns a domain function `(deps, formData) => Promise<FormResult>` into a `defineAction({ accept: "form" })` whose handler calls `requireAdmin(context)` first. Every admin form action is one line, so guarding cannot be forgotten, and the tree test calls each action's `.orThrow` with a fake context to prove it (verified in the spike: Vitest can import `src/actions` when `astro:env` has its variables).
- **`FormResult` everywhere, including `media.upload`.** The parent says `media.upload` "returns `{ key }`"; it returns `{ ok: true, data: { key } }` (a `FormResult<{ key: string }>`) so a page form and an island read the same shape. Listed under Parent plan changes. `markdown.preview` returns `{ html }` and throws `ActionError` `BAD_REQUEST` for an oversized body, because its only client is the island.
- **`skills.saveGroup` and `skills.saveGroupTranslation` are the same function.** A group's only shared field is its position (changed by `moveGroup`), so "save group" is naming it in one locale. Both names exist because the parent tree lists both.
- **Upload body limit.** Astro's default action body limit is 1 MB (a 3 MB multipart post got `413` in the spike), which would reject legal 5 MB images. `astro.config.mjs` sets `security.actionBodySizeLimit: 12 * 1024 * 1024` (10 MB PDF cap plus form overhead). An e2e test uploads a 3 MB portrait.
- **`ScheduleInput` without and with JavaScript.** Server-rendered (and with JS off) it is one visible `datetime-local` input named `scheduledAt` labelled "Publish at (UTC)", parsed as UTC on save. After hydration it swaps to "Publish at (your local time)" plus a hidden `scheduledAt` carrying the UTC ISO instant. `parseScheduledAt` accepts both formats (unit-tested).
- **`/media` skips the session lookup (middleware).** The session cookie has `path: "/"`, so without this every `/media/<key>` request from the signed-in owner would run a session query and the middleware would overwrite `Cache-Control` with `no-store` (cookie-bearing responses are `no-store` by design). For a `GET`/`HEAD` whose path starts with `/media/` and that carries no action, `src/middleware.ts` ignores the cookie: no database hit, no cookie renewal or deletion on a cacheable response, no token-driven `no-store`. `adminSessionId` stays `null`, so an admin action posted to a `/media/...` path still fails closed (`unauthorized`). Task 4.1 owns it because it owns `/media`; the e2e check that a signed-in `page.request` sees `immutable` is in Task 4.11.
- **Expired session on an admin page form.** The middleware redirects `/admin/**` to the login page before the action runs, so a form posted with an expired session loses the typed input (accepted; the "Your session ended" message only appears for island calls and non-admin paths).
- **Dates are shown in UTC** in admin lists and the dashboard (`2026-12-14 09:30 UTC`); only the schedule input uses the browser's zone.
- **Post/Redirect/Get with `?saved=1`.** Every page that handles an action result calls `Astro.getActionResult(...)`; on success it redirects to the same page (without `_action`, keeping `?locale=`) plus `saved=1`, which shows a "Saved." status. Form `action` URLs are built with `actionUrl(action, { locale })` so the language tab survives a failed save (verified: Astro runs the named action on the page that received the POST and the page query string stays).
- **Locale tabs are links**, each showing that language's display state: `missing | draft | scheduled | published` for projects and posts (scheduled-and-due shows as `published`, via `displayState`) and `missing | saved` for records without publication state (profile, experience, skills, résumé, tags).
- **English is required and cannot be deleted alone.** `removeProjectTranslation` / `removePostTranslation` refuse `en`; the page only offers "Delete the FR translation" on non-English tabs. A new record is created from an English title (a draft).
- **Slugs.** Blank slug on the first save → `uniqueSlug(slugify(title))` per locale (`-2`, `-3`…); blank on a later save → keep the stored slug; typed slug → slugified and rejected when another record in that locale has it. Changing the slug of a translation whose display state is `published` is refused until the form's "Change the published slug" box is ticked (`confirmSlugChange`). Unpublishing keeps the slug (spec §7).
- **Intents.** Up to three submit buttons (`name="intent"`: `draft`, `publish`, `schedule`, `unpublish`) share one form. The buttons shown depend on the display state (`displayState(translation, now)`, so a due schedule counts as published): a draft or missing translation shows Save as draft / Publish / Schedule; a published one shows "Save changes" (`intent=publish`, which keeps `publishedAt` per `applyIntent`) and Unpublish, with Schedule hidden; a scheduled-not-due one shows "Save changes" (`intent=schedule`), Publish now and Unpublish. "Save as draft" is never offered on a non-draft translation, because `applyIntent("draft")` would silently unpublish it and erase `publishedAt`. `applyIntent` plus `checkPublishOrder` decide; the parent's two messages are used verbatim (`ENGLISH_BLOCKED`, `OTHER_BLOCKED` in `publishable.ts`).
- **Tags** have one English name at creation, per-locale names afterwards. A tag's slug follows its name in each locale (a clash in a locale is a field error); public tag URLs therefore change when a tag is renamed, which the single owner accepts. Tag pickers are checkboxes (no JS needed); the parent's "tag picker" island is not built because checkboxes meet the need.
- **Profile links** are repeated `linkLabel`/`linkUrl` rows (max 8, blank rows ignored, one spare blank row shown after each save), stored as the schema's JSON string. A failed save re-renders the submitted rows from `values.links` (JSON).
- **Ordering** (experience, skill groups, skills, gallery images) uses `position` with an up/down form per row. `moveByPosition` swaps the two `position` values in one `db.batch`; a move past either end is a no-op; a deleted row is a field error. Positions are not renumbered, so gaps are fine, except when the two positions tie (fixtures, seeds): then the whole scope is renumbered 0..n in its current order and the pair swapped, in the same `db.batch`. New rows go at `max(position) + 1`.
- **Featured position** is a `<select>` (Not featured, 1–6, plus the stored number if higher).
- **Files are never deleted from storage** when a record, image or PDF link is removed: keys are content-addressed and may be shared. A cleanup command is a later concern.
- **Preview route** is `/admin/preview/<project|post>/<id>/<locale>` (singular type). It renders stored HTML with `set:html` inside `AdminLayout` (safe: sanitized at save time). Phase 6 swaps the body for the public components. A missing translation is a 404.
- **Dashboard** counts drafts per translation (not per record), lists scheduled translations whose time has not come (due ones count as published and are omitted), unread messages (`read_state = 'unread'`) and failed deliveries that are not archived. It reads `contact_messages`, which Phase 2 already created, so it works before Phase 7 builds the inbox. The nav's Messages link 404s until Phase 7.
- **Admin styling** is restrained Tailwind utilities from `src/lib/admin/ui.ts` (class strings), no design tokens (Phase 5 owns tokens).

## Checked (spike, 2026-12-14, `/tmp/v5spike/p4`; re-verified on master `fc04dd7`)

The code blocks below started as the spike's files, Biome-formatted, and were then re-verified against the merged repo (see the last bullet). The spike used the Phase 2 schema, `test/helpers/db.ts`, `uploads.ts`, `markdown.ts`, `slug.ts`, `publishing.ts`, `forms.ts`, `guard.ts` and the Phase 3 `AdminLayout.astro` (copied from the Phase 3 plan), a middleware that faked `adminSessionId = 1`, and a stub `auth.login`. Results of the spike:

- Vitest: 16 files, 74 tests green; `astro check` 0 errors, 0 warnings, 0 hints on 105 files; `biome check` clean.
- RED run: with `profile.ts` moved away, `test/admin/profile.test.ts` fails with `Cannot find module '../../src/lib/server/content/admin/profile'`.
- **Multipart upload through a form action.** `curl -F file=@a.png` (with `Sec-Fetch-Site: same-origin`) to `/admin/up?_action=admin.media.upload` against the built server: `302` with the file's size and first bytes echoed. A 3 MB file got `413` with Astro's default body limit and `302` with `actionBodySizeLimit` raised. Playwright `setInputFiles` plus a form submit passed.
- **A Svelte island calling an action from the client.** `actions.admin.markdown.preview(formData)` inside a `client:load` island: a Playwright click on Preview showed the server-rendered result; `curl -F md=hello /_actions/admin.markdown.preview` returned the serialized data and a denying action returned `401 UNAUTHORIZED`.
- **Query string on action posts.** A form whose `action` is `?_action=admin.media.upload&locale=fr` runs the action and the page still sees `locale=fr` in `Astro.url.searchParams` (basis of `actionUrl`).
- **Docker e2e** (`mcr.microsoft.com/playwright:v1.66.0-noble`, built server, iPhone 13 profile): 10 specs passed (`e2e/admin-cms.spec.ts` ×5, `e2e/admin-records.spec.ts` ×5). Failures on the way were test bugs only: ambiguous `getByText`/`getByLabel` locators (fixed in the code below) and an assertion that a whitespace-only tag name shows the field error (an empty input is stopped by the browser's `required`, so the spec types spaces).
- **Actions are importable in Vitest.** `import { server } from "../../src/actions"` works when the `astro:env` variables resolve (the spike set `ADMIN_EMAIL`; the real schema makes it optional), each defined action is a function with `.orThrow`, and calling it with `this = { locals: { adminSessionId: null } }` throws `UNAUTHORIZED` (used by the tree test).
- **Not run in the spike:** the real Phase 3 middleware and login, `pnpm check` on the real repo and `scripts/image-smoke.sh` (no Docker image changes in this phase).
- **Re-verified on master `fc04dd7` (Phase 3 merged), 2026-12-15.** Every code block was applied to a scratch copy of master (never inside the repo) with the real Phase 3 middleware, `AdminLayout` and login. The first run found that the real middleware sets `Cache-Control: no-store` on every response to a request carrying the session cookie, which made the `/media` immutable e2e assertion fail (`Received: "no-store"`); Task 4.1 now changes the middleware (see Builder calls). Review passes also found and fixed: the published-slug checkbox and the intent buttons ignoring a due schedule, `ScheduleInput` reading a bare value as local time, ties in `position`, `YYYY-MM` vs `YYYY-MM-DD` end dates, a tag's unchanged English name clashing with its own auto-numbered slug, and silent skill-row and tag errors. After the fixes: `pnpm check` exit 0 (Biome format and lint clean, `astro check` 135 files with 0 errors, 0 warnings, 0 hints, Vitest 37 files, 176 tests passed); `pnpm e2e:docker` (`mcr.microsoft.com/playwright:v1.66.0-noble`) 30 passed (12 auth, 8 smoke, 10 new), exit 0. Per-file test counts match the "Expected" lines below. Not run: a manual browser session by the owner (Task 4.12 Step 3).

---

## Phase 4: Admin CMS

### Task 4.1: Shared admin pieces, uploads, markdown preview and `/media`

**Files:**

- Create: `src/lib/server/content/admin/shared.ts`, `src/lib/server/content/admin/publishable.ts`, `src/lib/server/content/admin/media.ts`, `src/lib/server/media.ts`, `src/lib/admin/form-state.ts`, `src/lib/admin/ui.ts`, `src/actions/admin/_form.ts`, `src/actions/admin/media.ts`, `src/actions/admin/markdown.ts`, `src/pages/media/[key].ts`, `src/components/admin/{TextField,TextArea,Select,FormMessage,StatusBadge,LocaleTabs,DeleteConfirm,MoveButtons,PageHeader,TagPicker,NewRecordForm,PublishableList}.astro`
- Modify: `src/actions/index.ts`, `astro.config.mjs`, `src/middleware.ts`
- Test: `test/admin/helpers.ts`, `test/admin/publishable.test.ts`, `test/admin/media.test.ts`, `test/admin/form-state.test.ts`, `test/pages/locale-tabs.test.ts`, `test/middleware.test.ts` (modify)

**Interfaces:**

- Consumes: `Db`, `tags`, `PublicationState` (Phase 2 schema); `validateUpload`, `contentKey`, `MEDIA_KEY` (`uploads.ts`); `Storage`, `memoryStorage()`; `slugify`, `uniqueSlug`; `renderMarkdown`; `applyIntent`, `checkPublishOrder`, `displayState`, `TranslationTiming`, `Intent` (`publishing.ts`); `parseForm`, `FormResult` (Phase 3 `forms.ts`); `requireAdmin` (Phase 3 `guard.ts`); Phase 3's `onRequest` middleware and `test/middleware.test.ts` (fake `context()` helper, mocked `validateSession`); `LOCALES`, `LOCALE_LABELS` (`locales.ts`); `getDb()`, `getStorage()`; `createTestDb`, `T0`, `days`.
- Produces (`shared.ts`): `AdminDeps { db, storage, now }`, `Failure`, `fail(fd, errors, extra?)`, `formValues(fd)`, `MISSING_RECORD`, zod fields `idField`, `localeField`, `intentField`, `directionField`, `requiredText`, `optionalText`, `optionalUrl`, `optionalCalendarDate`, `calendarDate`, `checkbox`, `isHttpUrl`, `parseScheduledAt`, `storeUpload`, `idList`, `existingTagIds`, `publishableStatuses`, `presenceStatuses`, `neighbor`, `swapPositions`, `moveByPosition`, `LANGUAGE_NAMES`, types `TranslationStatus`, `PresenceStatus`.
- Produces (`publishable.ts`): `planPublication`, `resolveSlug`, `prepareTranslation`, `ENGLISH_BLOCKED`, `OTHER_BLOCKED`, `SLUG_CHANGE_WARNING`. This is the parent's "publishable translation save helper": every project and post translation save goes through `prepareTranslation`.
- Produces (`media.ts`, `server/media.ts`): `uploadMedia(deps, fd): FormResult<{ key }>`, `previewMarkdown(fd)`, `serveMedia(storage, key): Promise<Response>` (parent **Uploads** `/media/[key].ts` contract).
- Produces (actions): `adminForm(run)`, `adminDeps()`, `actions.admin.media.upload` (field `file`, optional `kind` = `image` | `pdf`), `actions.admin.markdown.preview` (field `md`, returns `{ html }`).
- Produces (components): see the list; `LocaleTabs` props `{ path, current, statuses }` renders links to `<path>?locale=<l>` with each language's display state.

- [ ] **Step 1: Write the test helpers and the failing tests.** `test/admin/helpers.ts` is shared by every domain test in this phase:

`test/admin/helpers.ts`:

<!-- prettier-ignore -->
```ts
import type { AdminDeps } from "../../src/lib/server/content/admin/shared";
import type { Db } from "../../src/lib/server/db/client";
import { memoryStorage } from "../../src/lib/server/storage";
import { createTestDb, T0 } from "../helpers/db";

/** Fresh database, in-memory storage and the fixed clock. */
export async function adminDeps(now: Date = T0): Promise<AdminDeps & { db: Db }> {
  return { db: await createTestDb(), storage: memoryStorage(), now };
}

/** FormData from a plain object; arrays become repeated fields, Files are appended as is. */
export function form(fields: Record<string, string | string[] | File>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const v of value) fd.append(key, v);
    else fd.append(key, value);
  }
  return fd;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** A tiny file whose magic bytes say PNG. */
export function pngFile(name = "cover.png", extra = 0): File {
  const bytes = new Uint8Array(64);
  bytes.set(PNG);
  bytes[63] = extra;
  return new File([bytes], name, { type: "image/png" });
}
/** A tiny file whose magic bytes say PDF. */
export function pdfFile(name = "resume.pdf"): File {
  return new File([new TextEncoder().encode("%PDF-1.7\n%test\n")], name, {
    type: "application/pdf",
  });
}
```

`test/admin/publishable.test.ts` pins the shared save helpers (English-first plan, slug resolution, `scheduledAt` parsing):

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  ENGLISH_BLOCKED,
  OTHER_BLOCKED,
  planPublication,
  resolveSlug,
} from "../../src/lib/server/content/admin/publishable";
import { parseScheduledAt } from "../../src/lib/server/content/admin/shared";
import { days, T0 } from "../helpers/db";

const en = (state: "draft" | "published", at = days(-3)) => ({
  locale: "en" as const,
  state,
  scheduledAt: null,
  publishedAt: state === "published" ? at : null,
});
const fr = { ...en("published", days(-1)), locale: "fr" as const };

describe("publishable save helpers", () => {
  test("publishing English alone is allowed and sets publishedAt to now", () => {
    expect(planPublication([en("draft")], "en", "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
  });

  test("an English change that strands French names the locales; a French one asks for English", () => {
    expect(planPublication([en("published"), fr], "en", "unpublish", null, T0)).toEqual({
      ok: false,
      error: `${ENGLISH_BLOCKED} fr`,
    });
    expect(planPublication([en("draft")], "fr", "publish", null, T0)).toEqual({
      ok: false,
      error: OTHER_BLOCKED,
    });
  });

  test("a typed slug is slugified and checked in its locale; a blank one keeps or derives", async () => {
    const taken = async (slug: string) => slug === "taken";
    const base = { title: "Mon titre", locale: "fr" as const, isTaken: taken, noun: "post" };
    expect(await resolveSlug({ ...base, input: "Un Slug!", existing: null })).toEqual({
      ok: true,
      slug: "un-slug",
    });
    expect(await resolveSlug({ ...base, input: "taken", existing: null })).toEqual({
      ok: false,
      error: "Another post in French already uses this slug.",
    });
    expect(await resolveSlug({ ...base, input: "", existing: "kept" })).toEqual({
      ok: true,
      slug: "kept",
    });
    expect(await resolveSlug({ ...base, input: " ", existing: null })).toEqual({
      ok: true,
      slug: "mon-titre",
    });
  });

  test("scheduledAt accepts UTC ISO and bare datetime-local (as UTC), blank is null", () => {
    expect(parseScheduledAt("2030-01-02T03:04:00.000Z")).toEqual(new Date("2030-01-02T03:04:00Z"));
    expect(parseScheduledAt("2030-01-02T03:04")).toEqual(new Date("2030-01-02T03:04:00Z"));
    expect(parseScheduledAt("")).toBeNull();
    expect(parseScheduledAt("tomorrow")).toBe("invalid");
  });
});
```

`test/admin/media.test.ts` (upload, preview and `/media`; Review Focus A2):

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import { previewMarkdown, uploadMedia } from "../../src/lib/server/content/admin/media";
import { serveMedia } from "../../src/lib/server/media";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

describe("admin media", () => {
  test("an upload stores the file under a content key and returns it", async () => {
    const deps = await adminDeps();
    const result = await uploadMedia(deps, form({ file: pngFile() }));
    expect(result).toMatchObject({
      ok: true,
      data: { key: expect.stringMatching(/^[a-f0-9]{32}\.png$/) },
    });
    if (result.ok) expect(await deps.storage.get(result.data?.key ?? "")).not.toBeNull();
  });

  test("a missing, disguised or wrong-kind file is a field error and stores nothing", async () => {
    const deps = await adminDeps();
    expect(await uploadMedia(deps, form({}))).toMatchObject({
      ok: false,
      errors: { file: "Choose a file to upload." },
    });
    const text = new File(["<svg/>"], "x.png", { type: "image/png" });
    expect(await uploadMedia(deps, form({ file: text }))).toMatchObject({
      ok: false,
      errors: { file: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect(await uploadMedia(deps, form({ file: pngFile(), kind: "pdf" }))).toMatchObject({
      ok: false,
      errors: { file: "File must be PDF." },
    });
  });

  test("the markdown preview uses the save pipeline", () => {
    const result = previewMarkdown(form({ md: "**hi** <script>x</script> [a](javascript:x)" }));
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(result.html).toContain("<strong>hi</strong>");
      expect(result.html).not.toContain("script");
      expect(result.html).not.toContain("javascript:");
    }
    expect(previewMarkdown(form({ md: "x".repeat(200_001) }))).toEqual({
      ok: false,
      error: "Keep this under 200,000 characters.",
    });
  });

  test("/media serves stored files with long cache headers and 404s everything else", async () => {
    const deps = await adminDeps();
    const image = await uploadMedia(deps, form({ file: pngFile() }));
    const pdf = await uploadMedia(deps, form({ file: pdfFile(), kind: "pdf" }));
    if (!image.ok || !pdf.ok) throw new Error("upload failed");
    const png = await serveMedia(deps.storage, image.data?.key ?? "");
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(png.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(png.headers.get("x-content-type-options")).toBe("nosniff");
    expect(png.headers.get("content-disposition")).toBeNull();
    const doc = await serveMedia(deps.storage, pdf.data?.key ?? "");
    expect(doc.headers.get("content-disposition")).toBe("inline");
    expect((await serveMedia(deps.storage, `${"0".repeat(32)}.png`)).status).toBe(404);
    expect((await serveMedia(deps.storage, "../secret.png")).status).toBe(404);
    expect((await serveMedia(deps.storage, "index.html")).status).toBe(404);
  });
});
```

`test/admin/form-state.test.ts`:

<!-- prettier-ignore -->
```ts
import { expect, test } from "vitest";
import { actionUrl, afterSave, createdId, formErrors, wasOk } from "../../src/lib/admin/form-state";

test("action results become page state", () => {
  const failure = { ok: false, errors: { title: "Enter a title." }, values: { title: "" } };
  expect(formErrors({ data: failure })).toEqual(failure);
  expect(formErrors({ data: { ok: true } })).toBeNull();
  expect(formErrors(undefined)).toBeNull();
  expect(formErrors({ error: { code: "UNAUTHORIZED", message: "" } })?.errors.form).toBe(
    "Your session ended. Sign in again.",
  );
  expect(formErrors({ error: { code: "INTERNAL_SERVER_ERROR", message: "x" } })?.errors.form).toBe(
    "Something went wrong. Try again.",
  );
  expect(formErrors({ error: { code: "CONTENT_TOO_LARGE", message: "x" } })?.errors.form).toBe(
    "The upload is too large (images 5 MB, PDFs 10 MB).",
  );
  expect(wasOk({ data: { ok: true } })).toBe(true);
  expect(wasOk({ data: failure })).toBe(false);
  expect(createdId({ data: { ok: true, data: { id: 7 } } })).toBe(7);
  expect(createdId({ data: { ok: true } })).toBeNull();
});

test("form actions keep the language tab and saved pages drop the action", () => {
  expect(actionUrl("?_action=admin.posts.save", { locale: "fr" })).toBe(
    "?_action=admin.posts.save&locale=fr",
  );
  expect(actionUrl("?_action=admin.posts.save")).toBe("?_action=admin.posts.save");
  const url = new URL("http://localhost/admin/posts/3?_action=admin.posts.save&locale=fr");
  expect(afterSave(url)).toBe("/admin/posts/3?locale=fr&saved=1");
  expect(afterSave(url, { locale: "en" })).toBe("/admin/posts/3?locale=en&saved=1");
});
```

`test/pages/locale-tabs.test.ts`:

<!-- prettier-ignore -->
```ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LocaleTabs from "../../src/components/admin/LocaleTabs.astro";

test("locale tabs link to each language, show its state and mark the current one", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(LocaleTabs, {
    props: {
      path: "/admin/posts/4",
      current: "fr",
      statuses: { en: "published", fr: "draft", vi: "missing" },
    },
  });
  expect(html).toMatch(/href="\/admin\/posts\/4\?locale=en"[^>]*data-locale="en"/);
  expect(html).toMatch(/href="\/admin\/posts\/4\?locale=vi"[^>]*data-locale="vi"/);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-current="page"[^>]*data-locale="fr"/);
  for (const label of ["Published", "Draft", "Missing"]) expect(html).toContain(label);
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin test/pages/locale-tabs.test.ts
```

Expected: 4 failed files (`publishable`, `media`, `form-state`, `locale-tabs`), each `Cannot find module` for `src/lib/server/content/admin/shared`, `.../publishable`, `.../media`, `src/lib/server/media`, `src/lib/admin/form-state` or `src/components/admin/LocaleTabs.astro`.

- [ ] **Step 3: Implement the shared domain helpers.**

`src/lib/server/content/admin/shared.ts` (everything a domain write needs: deps, field schemas, uploads, statuses, ordering):

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { contentKey, type UploadKind, validateUpload } from "../../../content/uploads";
import { LOCALES, type Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { type PublicationState, tags } from "../../db/schema";
import type { Storage } from "../../storage";
import { displayState } from "../publishing";

/** Everything an admin write needs. Actions build it from the composition root; tests pass fakes. */
export interface AdminDeps {
  db: Db;
  storage: Storage;
  now: Date;
}

export type Failure = { ok: false; errors: Record<string, string>; values: Record<string, string> };

/** String fields of a form (Files skipped, first value wins), for re-rendering after an error. */
export function formValues(fd: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value === "string" && !(key in values)) values[key] = value;
  }
  return values;
}

/** `extra` adds values that `formValues` cannot carry, such as repeated rows serialized as JSON. */
export function fail(
  fd: FormData,
  errors: Record<string, string>,
  extra: Record<string, string> = {},
): Failure {
  return { ok: false, errors, values: { ...formValues(fd), ...extra } };
}

export const MISSING_RECORD = "This record no longer exists. Reload the page.";

export const idField = z.coerce
  .number({ error: "Missing record id." })
  .int("Missing record id.")
  .positive("Missing record id.");
export const localeField = z.enum(LOCALES, { error: "Choose a language." });
export const intentField = z.enum(["draft", "publish", "schedule", "unpublish"], {
  error: "Choose what to do with this translation.",
});
export const directionField = z.enum(["up", "down"], { error: "Choose a direction." });

export function requiredText(label: string, max: number) {
  return z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(1, `Enter ${label}.`)
    .max(max, `Keep this under ${max} characters.`);
}

export function optionalText(max: number) {
  return z.string().trim().max(max, `Keep this under ${max} characters.`).default("");
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** "" or an absolute http(s) URL. */
export const optionalUrl = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || isHttpUrl(v), "Enter a full URL starting with http:// or https://.");

const CALENDAR_DATE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
/** "" or YYYY-MM or YYYY-MM-DD (experience and project dates). */
export const optionalCalendarDate = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || CALENDAR_DATE.test(v), "Use YYYY-MM or YYYY-MM-DD.");
export const calendarDate = z
  .string({ error: "Enter a start date." })
  .trim()
  .refine((v) => CALENDAR_DATE.test(v), "Use YYYY-MM or YYYY-MM-DD.");

/** Checkbox: present ("on") → true. */
export const checkbox = z
  .string()
  .optional()
  .transform((v) => v !== undefined && v !== "");

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
const LOCAL_MINUTES = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/**
 * `scheduledAt` arrives as UTC ISO from ScheduleInput, or as a bare `datetime-local` value
 * (no JS) which the form labels UTC. "" → null; anything else → "invalid".
 */
export function parseScheduledAt(raw: string): Date | null | "invalid" {
  const value = raw.trim();
  if (value === "") return null;
  let date: Date | null = null;
  if (ISO_UTC.test(value)) date = new Date(value);
  else if (LOCAL_MINUTES.test(value)) date = new Date(`${value}:00Z`);
  return date === null || Number.isNaN(date.getTime()) ? "invalid" : date;
}

/** Optional upload field: no file or an empty file → key null; otherwise validated and stored. */
export async function storeUpload(
  storage: Storage,
  entry: FormDataEntryValue | null,
  kind: UploadKind,
): Promise<{ ok: true; key: string | null } | { ok: false; error: string }> {
  if (!(entry instanceof File) || entry.size === 0) return { ok: true, key: null };
  const check = await validateUpload(entry, kind);
  if (!check.ok) return check;
  const key = await contentKey(check.bytes, check.ext);
  await storage.put(key, check.bytes, check.contentType);
  return { ok: true, key };
}

/** Distinct positive integer ids from a multi-value field such as tag checkboxes. */
export function idList(fd: FormData, name: string): number[] {
  const ids = fd
    .getAll(name)
    .map((v) => (typeof v === "string" ? Number(v) : Number.NaN))
    .filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)];
}

/** Keeps only ids of tags that still exist (a tag deleted in another tab is dropped). */
export async function existingTagIds(db: Db, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: tags.id }).from(tags).where(inArray(tags.id, ids));
  return rows.map((r) => r.id);
}

export type TranslationStatus = "missing" | PublicationState;
export type PresenceStatus = "missing" | "saved";

/** Per-locale display state for projects and posts (scheduled and due shows as published). */
export function publishableStatuses(
  rows: {
    locale: Locale;
    state: PublicationState;
    scheduledAt: Date | null;
    publishedAt: Date | null;
  }[],
  now: Date,
): Record<Locale, TranslationStatus> {
  const statuses = { en: "missing", fr: "missing", vi: "missing" } as Record<
    Locale,
    TranslationStatus
  >;
  for (const row of rows) statuses[row.locale] = displayState(row, now);
  return statuses;
}

/** Per-locale presence for records without publication state. */
export function presenceStatuses(locales: Locale[]): Record<Locale, PresenceStatus> {
  const statuses = { en: "missing", fr: "missing", vi: "missing" } as Record<
    Locale,
    PresenceStatus
  >;
  for (const locale of locales) statuses[locale] = "saved";
  return statuses;
}

/** The row to swap with when moving `id` one step in `direction`; null at either end. */
export function neighbor<T extends { id: number; position: number }>(
  rows: T[],
  id: number,
  direction: "up" | "down",
): { current: T; other: T } | null {
  const sorted = [...rows].sort((a, b) => a.position - b.position || a.id - b.id);
  const index = sorted.findIndex((row) => row.id === id);
  if (index === -1) return null;
  const otherIndex = direction === "up" ? index - 1 : index + 1;
  const other = sorted[otherIndex];
  return other ? { current: sorted[index], other } : null;
}

export const LANGUAGE_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "French",
  vi: "Vietnamese",
};

/**
 * Swaps the two positions of a `neighbor` pair in one batch. When they tie (fixtures, seeds,
 * hand-inserted rows) a swap would change nothing, so the whole scope is renumbered 0..n in its
 * current order first and the pair is swapped within that numbering, in the same batch.
 */
export async function swapPositions<T extends { id: number; position: number }>(
  db: Db,
  pair: { current: T; other: T },
  write: (id: number, position: number) => BatchItem<"sqlite">,
  siblings: T[],
): Promise<void> {
  if (pair.current.position !== pair.other.position) {
    await db.batch([
      write(pair.current.id, pair.other.position),
      write(pair.other.id, pair.current.position),
    ]);
    return;
  }
  const order = [...siblings].sort((a, b) => a.position - b.position || a.id - b.id);
  const from = order.findIndex((row) => row.id === pair.current.id);
  const to = order.findIndex((row) => row.id === pair.other.id);
  [order[from], order[to]] = [order[to], order[from]];
  const [first, ...rest] = order.map((row, index) => write(row.id, index));
  await db.batch([first, ...rest]);
}

const moveSchema = z.object({ id: idField, direction: directionField });

/**
 * Moves the row named by `id` one step. `siblings` returns the ordered peers (including the row)
 * or an empty list when the row is gone; a move past either end is a no-op.
 */
export async function moveByPosition(
  db: Db,
  fd: FormData,
  a: {
    siblings: (id: number) => Promise<{ id: number; position: number }[]>;
    write: (id: number, position: number) => BatchItem<"sqlite">;
  },
): Promise<{ ok: true } | Failure> {
  const parsed = moveSchema.safeParse({ id: fd.get("id"), direction: fd.get("direction") });
  if (!parsed.success) return fail(fd, { form: parsed.error.issues[0]?.message ?? MISSING_RECORD });
  const { id, direction } = parsed.data;
  const siblings = await a.siblings(id);
  const pair = neighbor(siblings, id, direction);
  if (siblings.length === 0) return fail(fd, { form: MISSING_RECORD });
  if (pair !== null) await swapPositions(db, pair, a.write, siblings);
  return { ok: true };
}
```

`src/lib/server/content/admin/publishable.ts` (the one save path for project and post translations: English-first plan, slug resolution, markdown at save time):

<!-- prettier-ignore -->
```ts
import { renderMarkdown } from "../../../content/markdown";
import { slugify, uniqueSlug } from "../../../content/slug";
import type { Locale } from "../../../i18n/locales";
import type { PublicationState } from "../../db/schema";
import {
  applyIntent,
  checkPublishOrder,
  displayState,
  type Intent,
  type TranslationTiming,
} from "../publishing";
import { LANGUAGE_NAMES, parseScheduledAt } from "./shared";

export const ENGLISH_BLOCKED = "Unpublish or reschedule these translations first:";
export const OTHER_BLOCKED = "Publish English first, or schedule this translation after English";

export type PublicationPlan =
  | { ok: true; state: PublicationState; scheduledAt: Date | null; publishedAt: Date | null }
  | { ok: false; error: string };

/**
 * Applies `intent` to `locale` and checks the English-first rule against every other translation.
 * English changes are rejected while another locale would be public or scheduled earlier.
 */
export function planPublication(
  all: TranslationTiming[],
  locale: Locale,
  intent: Intent,
  scheduledAt: Date | null,
  now: Date,
): PublicationPlan {
  const current = all.find((t) => t.locale === locale) ?? {
    locale,
    state: "draft" as const,
    scheduledAt: null,
    publishedAt: null,
  };
  const next = applyIntent(current, intent, scheduledAt, now);
  if (!next.ok) return next;
  const after = [
    ...all.filter((t) => t.locale !== locale),
    { locale, state: next.state, scheduledAt: next.scheduledAt, publishedAt: next.publishedAt },
  ];
  const order = checkPublishOrder(after);
  if (!order.ok) {
    if (locale === "en")
      return { ok: false, error: `${ENGLISH_BLOCKED} ${order.blocking.join(", ")}` };
    if (order.blocking.includes(locale)) return { ok: false, error: OTHER_BLOCKED };
  }
  return next;
}

/**
 * Slug for a translation save. Blank input → from the title (kept when the translation already has
 * one), made unique with -2, -3…; typed input → slugified and must be free in this locale.
 */
export async function resolveSlug(a: {
  input: string;
  title: string;
  existing: string | null;
  locale: Locale;
  isTaken: (slug: string) => Promise<boolean>;
  noun: string;
}): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  if (a.input.trim() === "") {
    if (a.existing !== null) return { ok: true, slug: a.existing };
    return { ok: true, slug: await uniqueSlug(slugify(a.title), a.isTaken) };
  }
  const slug = slugify(a.input);
  if (slug !== a.existing && (await a.isTaken(slug))) {
    return {
      ok: false,
      error: `Another ${a.noun} in ${LANGUAGE_NAMES[a.locale]} already uses this slug.`,
    };
  }
  return { ok: true, slug };
}

export const SLUG_CHANGE_WARNING =
  "This translation is published. Changing the slug breaks links to it; tick “Change the published slug” to confirm.";

export interface ExistingTranslation extends TranslationTiming {
  slug: string;
}

export interface TranslationInput {
  locale: Locale;
  title: string;
  slug: string;
  bodyMd: string;
  intent: Intent;
  scheduledAt: string;
  confirmSlugChange: boolean;
}

/**
 * Shared save path for project and post translations: slug, English-first publication plan and
 * markdown. Returns the columns to write, or field errors keyed like the form.
 */
export async function prepareTranslation(a: {
  existing: ExistingTranslation[];
  input: TranslationInput;
  isTaken: (slug: string) => Promise<boolean>;
  noun: string;
  now: Date;
}): Promise<
  | {
      ok: true;
      slug: string;
      state: PublicationState;
      scheduledAt: Date | null;
      publishedAt: Date | null;
      bodyHtml: string;
    }
  | { ok: false; errors: Record<string, string> }
> {
  const { input, now } = a;
  const scheduledAt = parseScheduledAt(input.scheduledAt);
  if (scheduledAt === "invalid") {
    return { ok: false, errors: { scheduledAt: "Enter a valid date and time." } };
  }
  const current = a.existing.find((t) => t.locale === input.locale) ?? null;
  const slug = await resolveSlug({
    input: input.slug,
    title: input.title,
    existing: current?.slug ?? null,
    locale: input.locale,
    isTaken: a.isTaken,
    noun: a.noun,
  });
  if (!slug.ok) return { ok: false, errors: { slug: slug.error } };
  if (
    current !== null &&
    slug.slug !== current.slug &&
    displayState(current, now) === "published" &&
    !input.confirmSlugChange
  ) {
    return { ok: false, errors: { slug: SLUG_CHANGE_WARNING } };
  }
  const plan = planPublication(a.existing, input.locale, input.intent, scheduledAt, now);
  if (!plan.ok) {
    const field = input.intent === "schedule" && scheduledAt === null ? "scheduledAt" : "form";
    return { ok: false, errors: { [field]: plan.error } };
  }
  return {
    ok: true,
    slug: slug.slug,
    state: plan.state,
    scheduledAt: plan.scheduledAt,
    publishedAt: plan.publishedAt,
    bodyHtml: renderMarkdown(input.bodyMd),
  };
}
```

`src/lib/server/content/admin/media.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { renderMarkdown } from "../../../content/markdown";
import { type FormResult, parseForm } from "../../forms";
import { type AdminDeps, fail, storeUpload } from "./shared";

const uploadSchema = z.object({ kind: z.enum(["image", "pdf"]).default("image") });

/** Validates and stores one file for islands; returns its key. Files are public by unguessable key. */
export async function uploadMedia(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ key: string }>> {
  const parsed = parseForm(uploadSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const entry = fd.get("file");
  if (!(entry instanceof File) || entry.size === 0) {
    return fail(fd, { file: "Choose a file to upload." });
  }
  const stored = await storeUpload(deps.storage, entry, parsed.data.kind);
  if (!stored.ok) return fail(fd, { file: stored.error });
  return { ok: true, data: { key: stored.key ?? "" } };
}

const previewSchema = z.object({
  md: z.string().max(200_000, "Keep this under 200,000 characters."),
});

/** Same pipeline as saving, nothing stored. */
export function previewMarkdown(
  fd: FormData,
): { ok: true; html: string } | { ok: false; error: string } {
  const parsed = parseForm(previewSchema, fd);
  if (!parsed.success) return { ok: false, error: parsed.errors.md ?? "Nothing to preview." };
  return { ok: true, html: renderMarkdown(parsed.data.md) };
}
```

`src/lib/server/media.ts` (wrapped by the `/media/[key]` route; the parent's Uploads contract: 404 unless `MEDIA_KEY` matches and the file exists, immutable cache, `nosniff`, PDFs inline):

<!-- prettier-ignore -->
```ts
import { MEDIA_KEY } from "../content/uploads";
import type { Storage } from "./storage";

/** Serves one stored file: 404 unless the key has the content-addressed shape and exists. */
export async function serveMedia(storage: Storage, key: string): Promise<Response> {
  if (!MEDIA_KEY.test(key)) return new Response(null, { status: 404 });
  const file = await storage.get(key);
  if (file === null) return new Response(null, { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (file.contentType === "application/pdf") headers["Content-Disposition"] = "inline";
  return new Response(new Blob([file.body.slice()], { type: file.contentType }), { headers });
}
```

- [ ] **Step 4: Run to verify GREEN for the domain tests.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/publishable.test.ts test/admin/media.test.ts test/admin/form-state.test.ts
```

Expected: the first two files pass (`publishable` 4 tests, `media` 4 tests); `form-state` still fails until Step 5 adds `src/lib/admin/form-state.ts`.

- [ ] **Step 5: Page-side helpers, shared components, the action helper, the `/media` route and the body limit.**

`src/lib/admin/form-state.ts` (what a page needs from an action result; `afterSave` is the Post/Redirect/Get target):

<!-- prettier-ignore -->
```ts
/** What a page needs from the result of a form action it just ran. */
export interface FormErrors {
  errors: Record<string, string>;
  values: Record<string, string>;
}

type Outcome = { data?: unknown; error?: { code?: string; message: string } } | undefined | null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

/** The failure to re-render, or null when the action did not run or succeeded. */
export function formErrors(result: Outcome): FormErrors | null {
  if (!result) return null;
  if (result.error) {
    const message =
      result.error.code === "UNAUTHORIZED"
        ? "Your session ended. Sign in again."
        : result.error.code === "CONTENT_TOO_LARGE"
          ? "The upload is too large (images 5 MB, PDFs 10 MB)."
          : "Something went wrong. Try again.";
    return { errors: { form: message }, values: {} };
  }
  const data = asRecord(result.data);
  if (data && data.ok === false) {
    return data as unknown as FormErrors;
  }
  return null;
}

export function wasOk(result: Outcome): boolean {
  return asRecord(result?.data)?.ok === true;
}

/** `data.id` of a successful create action. */
export function createdId(result: Outcome): number | null {
  const id = asRecord(asRecord(asRecord(result?.data)?.data))?.id;
  return typeof id === "number" ? id : null;
}

/** `?_action=name` plus extra query parameters, for `<form action>` that must keep the locale tab. */
export function actionUrl(
  action: { toString(): string },
  query: Record<string, string | undefined> = {},
): string {
  const extra = new URLSearchParams(
    Object.entries(query).filter((e): e is [string, string] => e[1] !== undefined),
  ).toString();
  return extra ? `${action}&${extra}` : `${action}`;
}

/** Where to go after a successful save: this page without `_action`, plus `saved=1`. */
export function afterSave(url: URL, overrides: Record<string, string> = {}): string {
  const params = new URLSearchParams(url.search);
  params.delete("_action");
  params.delete("saved");
  for (const [key, value] of Object.entries(overrides)) params.set(key, value);
  params.set("saved", "1");
  return `${url.pathname}?${params}`;
}
```

`src/lib/admin/ui.ts`:

<!-- prettier-ignore -->
```ts
export const STATUS_LABELS: Record<string, string> = {
  missing: "Missing",
  saved: "Saved",
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
};

export const inputClass = "w-full rounded border border-neutral-400 p-2";
export const buttonClass = "rounded border border-neutral-900 px-3 py-2";
export const primaryClass = "rounded bg-neutral-900 px-3 py-2 text-white";
export const dangerClass = "rounded bg-red-700 px-3 py-2 text-white";
```

`src/components/admin/TextField.astro` (`id` lets several forms on one page share a field `name`):

<!-- prettier-ignore -->
```astro
---
import { inputClass } from "../../lib/admin/ui";

interface Props {
  name: string;
  /** Element id when several forms on a page share a field name. */
  id?: string;
  label: string;
  value?: string | null;
  error?: string;
  type?: "text" | "email" | "url" | "number";
  required?: boolean;
  hint?: string;
  maxlength?: number;
  placeholder?: string;
}

const {
  name,
  id = name,
  label,
  value = "",
  error,
  type = "text",
  required,
  hint,
  maxlength,
  placeholder,
} = Astro.props;
const hintId = hint ? `${id}-hint` : undefined;
const errorId = error ? `${id}-error` : undefined;
---

<div class="grid gap-1">
  <label for={id} class="font-medium">{label}</label>
  <input
    id={id}
    name={name}
    type={type}
    value={value ?? ""}
    required={required}
    maxlength={maxlength}
    placeholder={placeholder}
    class={inputClass}
    aria-invalid={error ? "true" : undefined}
    aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
  >
  {hint && (
    <p id={hintId} class="text-sm text-neutral-600">
      {hint}
    </p>
  )}
  {error && (
    <p id={errorId} class="text-sm text-red-700">
      {error}
    </p>
  )}
</div>
```

`src/components/admin/TextArea.astro`:

<!-- prettier-ignore -->
```astro
---
import { inputClass } from "../../lib/admin/ui";

interface Props {
  name: string;
  label: string;
  value?: string | null;
  error?: string;
  rows?: number;
  hint?: string;
}

const { name, label, value = "", error, rows = 4, hint } = Astro.props;
const hintId = hint ? `${name}-hint` : undefined;
const errorId = error ? `${name}-error` : undefined;
---

<div class="grid gap-1">
  <label for={name} class="font-medium">{label}</label>
  <textarea
    id={name}
    name={name}
    rows={rows}
    class={inputClass}
    aria-invalid={error ? "true" : undefined}
    aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
  >{value ?? ""}</textarea>
  {hint && (
    <p id={hintId} class="text-sm text-neutral-600">
      {hint}
    </p>
  )}
  {error && (
    <p id={errorId} class="text-sm text-red-700">
      {error}
    </p>
  )}
</div>
```

`src/components/admin/Select.astro`:

<!-- prettier-ignore -->
```astro
---
import { inputClass } from "../../lib/admin/ui";

interface Props {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  value?: string;
  error?: string;
}

const { name, label, options, value = "", error } = Astro.props;
---

<div class="grid gap-1">
  <label for={name} class="font-medium">{label}</label>
  <select id={name} name={name} class={inputClass} aria-invalid={error ? "true" : undefined}>
    {options.map((o) => (
      <option value={o.value} selected={o.value === value}>
        {o.label}
      </option>
    ))}
  </select>
  {error && <p class="text-sm text-red-700">{error}</p>}
</div>
```

`src/components/admin/FormMessage.astro`:

<!-- prettier-ignore -->
```astro
---
interface Props {
  /** The form-level error of the form that just failed. */
  error?: string;
  saved?: boolean;
}

const { error, saved } = Astro.props;
---

{error && (
  <p role="alert" class="rounded border border-red-700 bg-red-50 p-3 text-red-800">
    {error}
  </p>
)}
{saved && !error && (
  <p role="status" class="rounded border border-green-700 bg-green-50 p-3 text-green-900">
    Saved.
  </p>
)}
```

`src/components/admin/StatusBadge.astro` (dashed border for Missing, so state is not conveyed by colour alone):

<!-- prettier-ignore -->
```astro
---
import { STATUS_LABELS } from "../../lib/admin/ui";

interface Props {
  status: string;
}

const { status } = Astro.props;
const tone: Record<string, string> = {
  missing: "border-neutral-400 text-neutral-600 border-dashed",
  saved: "border-neutral-700 text-neutral-900",
  draft: "border-amber-700 text-amber-900",
  scheduled: "border-blue-700 text-blue-900",
  published: "border-green-700 text-green-900",
};
---

<span class={`inline-block rounded border px-2 py-0.5 text-sm ${tone[status] ?? tone.saved}`}
  >{STATUS_LABELS[status] ?? status}</span
>
```

`src/components/admin/LocaleTabs.astro`:

<!-- prettier-ignore -->
```astro
---
import { LOCALE_LABELS, LOCALES, type Locale } from "../../lib/i18n/locales";
import StatusBadge from "./StatusBadge.astro";

interface Props {
  /** Path of the edit page; each tab links to `<path>?locale=<l>`. */
  path: string;
  current: Locale;
  statuses: Record<Locale, string>;
}

const { path, current, statuses } = Astro.props;
---

<nav aria-label="Language" class="flex flex-wrap gap-2">
  {LOCALES.map((l) => (
    <a
      href={`${path}?locale=${l}`}
      class={`flex items-center gap-2 rounded border px-3 py-2 ${l === current ? "border-neutral-900 bg-neutral-100 font-semibold" : "border-neutral-300"}`}
      aria-current={l === current ? "page" : undefined}
      data-locale={l}
    >
      {LOCALE_LABELS[l]}
      <StatusBadge status={statuses[l]} />
    </a>
  ))}
</nav>
```

`src/components/admin/DeleteConfirm.astro` (a `<details>` that reveals a confirming POST form; works without JS):

<!-- prettier-ignore -->
```astro
---
import { dangerClass } from "../../lib/admin/ui";

interface Props {
  /** A form action reference, e.g. `actions.admin.posts.remove`. */
  action: string;
  label: string;
  warning: string;
  /** Hidden fields posted with the delete. */
  fields: Record<string, string | number>;
}

const { action, label, warning, fields } = Astro.props;
---

<details class="rounded border border-neutral-300 p-3">
  <summary class="cursor-pointer">{label}</summary>
  <form method="POST" action={action} class="mt-3 grid gap-3">
    {Object.entries(fields).map(([name, value]) => (
      <input type="hidden" name={name} value={String(value)}>
    ))}
    <p>{warning}</p>
    <button type="submit" class={dangerClass}>
      Yes, {label.charAt(0).toLowerCase() + label.slice(1)}
    </button>
  </form>
</details>
```

`src/components/admin/MoveButtons.astro`:

<!-- prettier-ignore -->
```astro
---
import { buttonClass } from "../../lib/admin/ui";

interface Props {
  action: string;
  id: number;
  /** What is moved, for the buttons' accessible names. */
  name: string;
  /** The hidden field carrying the id; most move actions read `id`. */
  idName?: string;
}

const { action, id, name, idName = "id" } = Astro.props;
---

<form method="POST" action={action} class="flex gap-1">
  <input type="hidden" name={idName} value={id}>
  <button
    type="submit"
    name="direction"
    value="up"
    class={buttonClass}
    aria-label={`Move ${name} up`}
  >
    ↑
  </button>
  <button
    type="submit"
    name="direction"
    value="down"
    class={buttonClass}
    aria-label={`Move ${name} down`}
  >
    ↓
  </button>
</form>
```

`src/components/admin/PageHeader.astro`:

<!-- prettier-ignore -->
```astro
---
interface Props {
  title: string;
  back?: { href: string; label: string };
}

const { title, back } = Astro.props;
---

<div class="mb-4 grid gap-1">
  {back && (
    <a href={back.href} class="text-sm underline underline-offset-4">
      ← {back.label}
    </a>
  )}
  <h1 class="text-2xl font-semibold">{title}</h1>
</div>
```

`src/components/admin/TagPicker.astro`:

<!-- prettier-ignore -->
```astro
---
interface Props {
  tags: { id: number; name: string }[];
  selected: number[];
}

const { tags, selected } = Astro.props;
---

<fieldset class="grid gap-2">
  <legend class="font-medium">Tags</legend>
  {tags.length === 0 && (
    <p class="text-sm text-neutral-600">
      No tags yet.{" "}
      <a href="/admin/tags" class="underline">
        Create one
      </a>
      .
    </p>
  )}
  <div class="flex flex-wrap gap-3">
    {tags.map((t) => (
      <label class="flex items-center gap-2">
        <input type="checkbox" name="tagIds" value={t.id} checked={selected.includes(t.id)}>
        {t.name}
      </label>
    ))}
  </div>
</fieldset>
```

`src/components/admin/NewRecordForm.astro`:

<!-- prettier-ignore -->
```astro
---
import { primaryClass } from "../../lib/admin/ui";
import FormMessage from "./FormMessage.astro";
import TextField from "./TextField.astro";

interface Props {
  action: string;
  noun: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

const { action, noun, errors = {}, values = {} } = Astro.props;
---

<form method="POST" action={action} class="grid max-w-xl gap-4">
  <FormMessage error={errors.form} />
  <TextField
    name="title"
    label={`English title of the new ${noun}`}
    value={values.title}
    error={errors.title}
    required
    maxlength={200}
  />
  <p class="text-sm text-neutral-600">
    It starts as an English draft. Add the text, other languages, tags and images on the next page.
  </p>
  <div><button type="submit" class={primaryClass}>Create {noun}</button></div>
</form>
```

`src/components/admin/PublishableList.astro` (the project and post list: title, per-language badges, last change):

<!-- prettier-ignore -->
```astro
---
import { primaryClass } from "../../lib/admin/ui";
import { LOCALES, type Locale } from "../../lib/i18n/locales";
import StatusBadge from "./StatusBadge.astro";

interface Props {
  basePath: string;
  noun: string;
  rows: {
    id: number;
    title: string;
    statuses: Record<Locale, string>;
    updatedAt: Date;
    extra?: string;
  }[];
}

const { basePath, noun, rows } = Astro.props;
---

<p class="mb-4"><a href={`${basePath}/new`} class={primaryClass}>New {noun}</a></p>
{rows.length === 0 && <p class="text-neutral-600">No {noun}s yet.</p>}
<ul class="grid gap-3">
  {rows.map((row) => (
    <li class="rounded border border-neutral-300 p-3">
      <a href={`${basePath}/${row.id}`} class="font-semibold underline underline-offset-4">
        {row.title}
      </a>
      {row.extra && <span class="ml-2 text-sm text-neutral-600">{row.extra}</span>}
      <ul class="mt-2 flex flex-wrap gap-2" aria-label="Languages">
        {LOCALES.map((l) => (
          <li class="flex items-center gap-1 text-sm" data-locale={l}>
            <span>{l.toUpperCase()}</span> <StatusBadge status={row.statuses[l]} />
          </li>
        ))}
      </ul>
      <p class="mt-1 text-sm text-neutral-600">
        Changed {row.updatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
      </p>
    </li>
  ))}
</ul>
```

`src/actions/admin/_form.ts` (the single place that guards and wires every admin form action):

<!-- prettier-ignore -->
```ts
import { defineAction } from "astro:actions";
import { requireAdmin } from "../../lib/server/auth/guard";
import type { AdminDeps } from "../../lib/server/content/admin/shared";
import { getDb, getStorage } from "../../lib/server/context";
import type { FormResult } from "../../lib/server/forms";

/** Dependencies for one admin write: the real database and storage, the current time. */
export function adminDeps(): AdminDeps {
  return { db: getDb(), storage: getStorage(), now: new Date() };
}

/**
 * A guarded form action: `requireAdmin` first (the middleware is the first guard), then the
 * domain function, whose `FormResult` goes back to the page unchanged.
 */
export function adminForm<T = undefined>(
  run: (deps: AdminDeps, fd: FormData) => Promise<FormResult<T>>,
) {
  return defineAction({
    accept: "form",
    handler: async (fd, context): Promise<FormResult<T>> => {
      requireAdmin(context);
      return run(adminDeps(), fd);
    },
  });
}
```

`src/actions/admin/media.ts`:

<!-- prettier-ignore -->
```ts
import { uploadMedia } from "../../lib/server/content/admin/media";
import { adminForm } from "./_form";

/** For islands that upload without a page form; returns `{ key }`. */
export const media = { upload: adminForm(uploadMedia) };
```

`src/actions/admin/markdown.ts`:

<!-- prettier-ignore -->
```ts
import { ActionError, defineAction } from "astro:actions";
import { requireAdmin } from "../../lib/server/auth/guard";
import { previewMarkdown } from "../../lib/server/content/admin/media";

/** The same pipeline as saving, nothing stored; the MarkdownEditor island calls it. */
export const markdown = {
  preview: defineAction({
    accept: "form",
    handler: async (fd, context) => {
      requireAdmin(context);
      const result = previewMarkdown(fd);
      if (!result.ok) throw new ActionError({ code: "BAD_REQUEST", message: result.error });
      return { html: result.html };
    },
  }),
};
```

`src/pages/media/[key].ts`:

<!-- prettier-ignore -->
```ts
import type { APIRoute } from "astro";
import { getStorage } from "../../lib/server/context";
import { serveMedia } from "../../lib/server/media";

export const GET: APIRoute = ({ params }) => serveMedia(getStorage(), params.key ?? "");
```

`src/actions/index.ts` (Phase 3's file plus the two new groups; later tasks add one group each):

<!-- prettier-ignore -->
```ts
import { defineAction } from "astro:actions";
import { requireAdmin } from "../lib/server/auth/guard";
import { markdown } from "./admin/markdown";
import { media } from "./admin/media";
import { login } from "./auth";

/** Smallest guarded action. Keep it as the guard's canary. */
const ping = defineAction({
  accept: "form",
  handler: async (_fd, context) => {
    requireAdmin(context);
    return { ok: true as const };
  },
});

export const server = {
  auth: { login },
  admin: { ping, media, markdown },
};
```

`astro.config.mjs`: raise Astro's action body limit (default 1 MB would reject legal images). Change the `security` line (keep whatever else Phase 1 and 3 put there):

<!-- prettier-ignore -->
```js
  security: { checkOrigin: true, csp: true, actionBodySizeLimit: 12 * 1024 * 1024 },
```

`src/middleware.ts`: keep `/media` reads out of the session machinery. Replace the `const token = ...` line (keep the `noStore` comment and expression below it as they are):

<!-- prettier-ignore -->
```ts
  // Cacheable /media reads never touch the session: no DB lookup, no cookie renewal, no no-store.
  // An action (or any other method) still takes the normal path, so admin actions posted here fail closed.
  const mediaRead =
    (context.request.method === "GET" || context.request.method === "HEAD") &&
    context.url.pathname.startsWith("/media/") &&
    !actionContext.action;
  const token = mediaRead ? undefined : context.cookies.get(SESSION_COOKIE)?.value;
```

`test/middleware.test.ts`: append these two tests at the end of the file (they use the file's existing `context()`, `lookup` and `onRequest`):

<!-- prettier-ignore -->
```ts
test("a signed-in /media read keeps its immutable cache header and never touches the session", async () => {
  const immutable = "public, max-age=31536000, immutable";
  const ctx = context({
    path: `/media/${"a".repeat(32)}.png`,
    routePattern: "/media/[key]",
    token: "t",
  });
  const response = (await onRequest(
    ctx,
    async () => new Response("png", { headers: { "Cache-Control": immutable } }),
  )) as Response;
  expect(response.headers.get("cache-control")).toBe(immutable);
  expect(lookup).not.toHaveBeenCalled();
  expect(ctx.locals.adminSessionId).toBeNull();
  expect(ctx.cookies.set).not.toHaveBeenCalled();
  expect(ctx.cookies.delete).not.toHaveBeenCalled();
});

test("an admin action posted to a /media path without a session is still rejected", async () => {
  lookup.mockResolvedValue(null);
  let reached = 0;
  const response = (await onRequest(
    context({
      path: "/media/x?_action=admin.posts.remove",
      method: "POST",
      routePattern: "/media/[key]",
      token: "t",
    }),
    async () => {
      reached++;
      return new Response("png");
    },
  )) as Response;
  expect(response.status).toBe(401);
  expect(reached).toBe(0);
});
```

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors; Vitest passes (`publishable` 4, `media` 4, `form-state` 2, `locale-tabs` 1 new tests, and 2 new tests in `middleware.test.ts`, which then has 10); `EXIT=0`. If Biome flags a spacing difference after pasting, `pnpm format` fixes it; commit the formatted result.

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin src/lib/server/media.ts src/lib/admin src/actions src/pages/media src/components/admin astro.config.mjs src/middleware.ts test/admin test/pages/locale-tabs.test.ts test/middleware.test.ts
git commit -m "feat(admin): shared admin helpers, components, media upload, markdown preview and /media"
```

### Task 4.2: Svelte islands, image field and the translation form

**Files:**

- Create: `src/components/admin/MarkdownEditor.svelte`, `src/components/admin/ScheduleInput.svelte`, `src/components/admin/ImagePreview.svelte`, `src/components/admin/ImageField.astro`, `src/components/admin/PublishableForm.astro`
- Test: none of their own; they are covered by `pnpm check` here and by the browser flows in Task 4.11 (editor preview, schedule input, image upload, publish/unpublish).

**Interfaces:**

- Consumes: `actions.admin.markdown.preview` (Task 4.1), `LOCALE_LABELS` (`src/lib/i18n/locales.ts`), `buttonClass`, `primaryClass` (`src/lib/admin/ui.ts`), `displayState` (`publishing.ts`), `TextField`, `TextArea`, `FormMessage`.
- Produces (parent **Admin routes and islands**, exactly): `MarkdownEditor.svelte` `{ name: string; value: string; label: string }`; `ScheduleInput.svelte` `{ name: string; value: string | null }`; `ImagePreview.svelte` `{ name: string; currentKey: string | null }`. Plus `ImageField.astro` `{ name, label, currentKey, error?, removeName? }` and `PublishableForm.astro` `{ kind: "project" | "post", id, locale, translation | null (with `state`, `scheduledAt`, `publishedAt`), now, action, errors?, values? }`, the one translation form both record types use.

- [ ] **Step 1: The markdown editor.** It is a labelled `<textarea name=…>` that posts with the form either way; with JavaScript a Write / Preview toggle appears and Preview sends the text to `actions.admin.markdown.preview` and shows the returned HTML (the same pipeline as saving). The preview HTML is sanitized server-side, which is why `{@html}` is acceptable here. Spike-verified: the island calls the action and renders its result.

`src/components/admin/MarkdownEditor.svelte`:

<!-- prettier-ignore -->
```svelte
<script lang="ts">
  import { actions } from "astro:actions";
  import { untrack } from "svelte";

  interface Props {
    name: string;
    value: string;
    label: string;
  }
  let { name, value, label }: Props = $props();
  // Only the initial value seeds the textarea on purpose; later prop changes do not reset typing.
  let text = $state(untrack(() => value));
  let tab = $state<"write" | "preview">("write");
  let html = $state("");
  let message = $state("");
  let busy = $state(false);

  async function show(next: "write" | "preview") {
    tab = next;
    if (next !== "preview") return;
    busy = true;
    message = "";
    const body = new FormData();
    body.set("md", text);
    const { data, error } = await actions.admin.markdown.preview(body);
    busy = false;
    if (error) {
      message =
        error.code === "UNAUTHORIZED" ? "Your session ended. Sign in again." : error.message;
      html = "";
    } else {
      html = data.html;
    }
  }
</script>

<div class="grid gap-1">
  <label for={name} class="font-medium">{label}</label>
  <div class="flex gap-2">
    <button
      type="button"
      class="rounded border px-3 py-1"
      aria-pressed={tab === "write"}
      onclick={() => show("write")}
    >
      Write
    </button>
    <button
      type="button"
      class="rounded border px-3 py-1"
      aria-pressed={tab === "preview"}
      onclick={() => show("preview")}
    >
      Preview
    </button>
  </div>
  <textarea
    id={name}
    {name}
    rows="14"
    bind:value={text}
    hidden={tab === "preview"}
    class="w-full rounded border border-neutral-400 p-2 font-mono"
  ></textarea>
  {#if tab === "preview"}
    <div
      class="prose min-h-32 rounded border border-neutral-300 p-3"
      aria-live="polite"
      data-testid="md-preview"
    >
      {#if busy}
        Rendering…
      {:else if message}
        <span class="text-red-700">{message}</span>
      {:else}
        {@html html}
      {/if}
    </div>
  {/if}
</div>
```

Without JavaScript the island's server-rendered output still contains the textarea and the two toggle buttons; the buttons do nothing until hydration. That is acceptable: saving never needs the preview.

- [ ] **Step 2: The schedule input.** Server render and no-JS: one `datetime-local` input named `scheduledAt`, labelled UTC. Hydrated: a local-time input plus a hidden UTC ISO field with the same name.

`src/components/admin/ScheduleInput.svelte`:

<!-- prettier-ignore -->
```svelte
<script lang="ts">
  import { untrack } from "svelte";

  interface Props {
    name: string;
    /** UTC ISO instant, or null. */
    value: string | null;
  }
  let { name, value }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, "0");
  /** `datetime-local` text for an instant in the browser's zone. */
  function toLocal(iso: string | null): string {
    if (!iso) return "";
    // A value without a zone (a bare datetime-local after a failed no-JS save) is UTC, not local.
    const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  // Server render and no-JS: the input itself is named and labelled UTC (parsed as UTC on save).
  // After hydration: the input shows local time and a hidden field carries the UTC instant.
  let mounted = $state(false);
  let local = $state("");
  // Only the initial value seeds the field on purpose; later prop changes do not reset typing.
  const utcText = untrack(() =>
    value && !Number.isNaN(new Date(value).getTime()) ? value.slice(0, 16) : "",
  );
  let text = $state(utcText);
  const utc = $derived(local ? new Date(local).toISOString() : "");
  $effect(() => {
    local = toLocal(value);
    mounted = true;
  });
</script>

<div class="grid gap-1">
  {#if mounted}
    <label for={`${name}-input`} class="font-medium">Publish at (your local time)</label>
    <input
      id={`${name}-input`}
      type="datetime-local"
      bind:value={local}
      class="w-full rounded border border-neutral-400 p-2"
    >
    <input type="hidden" {name} value={utc}>
    <p class="text-sm text-neutral-600">Stored as UTC: {utc || "not set"}</p>
  {:else}
    <label for={`${name}-input`} class="font-medium">Publish at (UTC)</label>
    <input
      id={`${name}-input`}
      {name}
      type="datetime-local"
      bind:value={text}
      class="w-full rounded border border-neutral-400 p-2"
    >
  {/if}
</div>
```

- [ ] **Step 3: The image preview and its host.**

`src/components/admin/ImagePreview.svelte`:

<!-- prettier-ignore -->
```svelte
<script lang="ts">
  interface Props {
    name: string;
    currentKey: string | null;
  }
  let { name, currentKey }: Props = $props();
  let previewUrl = $state<string | null>(null);

  function pick(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = file ? URL.createObjectURL(file) : null;
  }
  const shown = $derived(previewUrl ?? (currentKey ? `/media/${currentKey}` : null));
</script>

<div class="grid gap-2">
  {#if shown}
    <img
      src={shown}
      alt=""
      class="max-h-48 max-w-full rounded border border-neutral-300 object-contain"
    >
  {/if}
  <input
    id={name}
    {name}
    type="file"
    accept="image/jpeg,image/png,image/webp,image/avif"
    onchange={pick}
  >
</div>
```

`src/components/admin/ImageField.astro`:

<!-- prettier-ignore -->
```astro
---
import ImagePreview from "./ImagePreview.svelte";

interface Props {
  name: string;
  label: string;
  currentKey: string | null;
  error?: string;
  removeName?: string;
}

const { name, label, currentKey, error, removeName } = Astro.props;
---

<div class="grid gap-1">
  <label for={name} class="font-medium">{label}</label>
  <ImagePreview client:visible name={name} currentKey={currentKey} />
  {removeName && currentKey && (
    <label class="flex items-center gap-2 text-sm">
      <input type="checkbox" name={removeName}> Remove the current image
    </label>
  )}
  {error && <p class="text-sm text-red-700">{error}</p>}
</div>
```

- [ ] **Step 4: The translation form** shared by projects and posts. Intent buttons that depend on the display state (see Builder calls), the slug field with its confirm box whenever the server will demand it (display state published), the lead field (`summary` for projects, `excerpt` for posts) and both islands:

`src/components/admin/PublishableForm.astro`:

<!-- prettier-ignore -->
```astro
---
import { buttonClass, primaryClass } from "../../lib/admin/ui";
import { LOCALE_LABELS, type Locale } from "../../lib/i18n/locales";
import { displayState } from "../../lib/server/content/publishing";
import FormMessage from "./FormMessage.astro";
import MarkdownEditor from "./MarkdownEditor.svelte";
import ScheduleInput from "./ScheduleInput.svelte";
import TextArea from "./TextArea.astro";
import TextField from "./TextField.astro";

interface Props {
  kind: "project" | "post";
  id: number;
  locale: Locale;
  /** The stored translation, or null while the locale is still missing. */
  translation: {
    title: string;
    slug: string;
    lead: string;
    bodyMd: string;
    state: "draft" | "scheduled" | "published";
    scheduledAt: Date | null;
    publishedAt: Date | null;
  } | null;
  /** The request time; decides whether a due schedule already counts as published. */
  now: Date;
  /** `?_action=…&locale=…` of the translation action. */
  action: string;
  errors?: Record<string, string>;
  /** Submitted values to show instead of the stored ones after a failed save. */
  values?: Record<string, string>;
}

const { kind, id, locale, translation, now, action, errors = {}, values } = Astro.props;
const leadName = kind === "project" ? "summary" : "excerpt";
const v = (name: string, stored: string) => values?.[name] ?? stored;
// What the server will treat the translation as: a due schedule counts as published.
const shown = translation ? displayState(translation, now) : "draft";
const published = shown === "published";
const scheduled = shown === "scheduled";
---

<form method="POST" action={action} class="grid gap-4" data-testid="translation-form">
  <input type="hidden" name="id" value={id}>
  <input type="hidden" name="locale" value={locale}>
  <FormMessage error={errors.form} />
  <TextField
    name="title"
    label={`Title (${LOCALE_LABELS[locale]})`}
    value={v("title", translation?.title ?? "")}
    error={errors.title}
    required
    maxlength={200}
  />
  <TextField
    name="slug"
    label="Slug"
    value={v("slug", translation?.slug ?? "")}
    error={errors.slug}
    hint={translation
      ? "Leave blank to keep the current slug."
      : "Leave blank to build it from the title."}
  />
  {published && (
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        name="confirmSlugChange"
        checked={values?.confirmSlugChange !== undefined}
      >
      Change the published slug (links to the old address will break)
    </label>
  )}
  <TextArea
    name={leadName}
    label={kind === "project" ? "Summary" : "Excerpt"}
    value={v(leadName, translation?.lead ?? "")}
    error={errors[leadName]}
    rows={3}
  />
  <MarkdownEditor
    client:load
    name="bodyMd"
    label="Body (Markdown)"
    value={v("bodyMd", translation?.bodyMd ?? "")}
  />
  {errors.bodyMd && <p class="text-sm text-red-700">{errors.bodyMd}</p>}
  <div class="grid gap-1">
    <ScheduleInput
      client:load
      name="scheduledAt"
      value={values?.scheduledAt ||
        (translation?.scheduledAt ? translation.scheduledAt.toISOString() : null)}
    />
    {errors.scheduledAt && <p class="text-sm text-red-700">{errors.scheduledAt}</p>}
  </div>
  <div class="flex flex-wrap gap-2">
    {published ? (
      <button type="submit" name="intent" value="publish" class={primaryClass}>
        Save changes
      </button>
    ) : scheduled ? (
      <>
        <button type="submit" name="intent" value="schedule" class={primaryClass}>
          Save changes
        </button>
        <button type="submit" name="intent" value="publish" class={buttonClass}>
          Publish now
        </button>
      </>
    ) : (
      <>
        <button type="submit" name="intent" value="draft" class={buttonClass}>
          Save as draft
        </button>
        <button type="submit" name="intent" value="publish" class={primaryClass}>
          Publish
        </button>
        <button type="submit" name="intent" value="schedule" class={buttonClass}>
          Schedule
        </button>
      </>
    )}
    {published || scheduled ? (
      <button type="submit" name="intent" value="unpublish" class={buttonClass}>
        Unpublish
      </button>
    ) : null}
  </div>
</form>
```

- [ ] **Step 5: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors (Svelte props are type-checked at their `.astro` call sites in later tasks; here the components compile), `EXIT=0`.

- [ ] **Step 6: Commit.**

<!-- prettier-ignore -->
```bash
git add src/components/admin
git commit -m "feat(admin): markdown editor, schedule input, image preview and the translation form"
```

### Task 4.3: Profile (singleton, translations, links, portrait)

**Files:**

- Create: `src/lib/server/content/admin/profile.ts`, `src/actions/admin/profile.ts`, `src/pages/admin/profile.astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/profile.test.ts`

**Interfaces:**

- Consumes: `AdminDeps`, `fail`, `storeUpload`, `isHttpUrl`, `checkbox`, `presenceStatuses` (Task 4.1); `profile`, `profileTranslations`; `renderMarkdown`; `getProfile` (Phase 2, to prove the saved text is what the public query reads).
- Produces: `getAdminProfile(db)`, `saveProfile(deps, fd)` (fields `email`, repeated `linkLabel`/`linkUrl`, file `portrait`, checkbox `removePortrait`), `saveProfileTranslation(deps, fd)` (fields `locale`, `displayName`, `headline`, `intro`, `bioMd`, `availability`), `readLinkRows`, `parseStoredLinks`, `MAX_LINKS`; actions `actions.admin.profile.save` and `.saveTranslation`; page `/admin/profile?locale=`.

- [ ] **Step 1: Write the failing test.** The first save creates the singleton row `id = 1`; links are validated per row and the submitted rows survive an error.

<!-- prettier-ignore -->
```ts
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
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/profile.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/profile'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/profile.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { asc, eq } from "drizzle-orm";
import { renderMarkdown } from "../../../content/markdown";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { profile, profileTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  checkbox,
  fail,
  isHttpUrl,
  localeField,
  optionalText,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
  storeUpload,
} from "./shared";

export interface ProfileLink {
  label: string;
  url: string;
}

export interface AdminProfileTranslation {
  locale: Locale;
  displayName: string;
  headline: string;
  intro: string;
  bioMd: string;
  availability: string;
}

export interface AdminProfile {
  email: string | null;
  links: ProfileLink[];
  portraitKey: string | null;
  translations: AdminProfileTranslation[];
  statuses: Record<Locale, PresenceStatus>;
}

export const MAX_LINKS = 8;

/** Stored links JSON → rows; anything malformed becomes an empty list. */
export function parseStoredLinks(json: string): ProfileLink[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.flatMap((row) =>
      row && typeof row.label === "string" && typeof row.url === "string"
        ? [{ label: row.label, url: row.url }]
        : [],
    );
  } catch {
    return [];
  }
}

/** The singleton profile; an empty one before the first save. */
export async function getAdminProfile(db: Db): Promise<AdminProfile> {
  const [row] = await db.select().from(profile).where(eq(profile.id, 1));
  const translations = await db
    .select({
      locale: profileTranslations.locale,
      displayName: profileTranslations.displayName,
      headline: profileTranslations.headline,
      intro: profileTranslations.intro,
      bioMd: profileTranslations.bioMd,
      availability: profileTranslations.availability,
    })
    .from(profileTranslations)
    .where(eq(profileTranslations.profileId, 1))
    .orderBy(asc(profileTranslations.id));
  return {
    email: row?.email ?? null,
    links: parseStoredLinks(row?.links ?? "[]"),
    portraitKey: row?.portraitKey ?? null,
    translations,
    statuses: presenceStatuses(translations.map((t) => t.locale)),
  };
}

/** Pairs the repeated `linkLabel` / `linkUrl` fields row by row. Blank rows are dropped later. */
export function readLinkRows(fd: FormData): ProfileLink[] {
  const labels = fd.getAll("linkLabel").map(String);
  const urls = fd.getAll("linkUrl").map(String);
  const count = Math.max(labels.length, urls.length);
  return Array.from({ length: count }, (_, i) => ({
    label: (labels[i] ?? "").trim(),
    url: (urls[i] ?? "").trim(),
  }));
}

function checkLinks(rows: ProfileLink[]): { links: ProfileLink[]; error: string | null } {
  const links = rows.filter((r) => r.label !== "" || r.url !== "");
  if (links.length > MAX_LINKS) return { links, error: `Keep at most ${MAX_LINKS} links.` };
  for (const [i, row] of links.entries()) {
    if (row.label === "" || row.url === "") {
      return { links, error: `Link ${i + 1}: enter both a label and a URL.` };
    }
    if (row.label.length > 40) return { links, error: `Link ${i + 1}: keep the label short.` };
    if (!isHttpUrl(row.url)) {
      return { links, error: `Link ${i + 1}: enter a full URL starting with http:// or https://.` };
    }
  }
  return { links, error: null };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const saveSchema = z.object({
  email: z
    .string()
    .trim()
    .max(200, "Keep this under 200 characters.")
    .default("")
    .refine((v) => v === "" || EMAIL.test(v), "Enter a valid email address."),
  removePortrait: checkbox,
});

/** Shared fields: public email, social links and portrait. */
export async function saveProfile(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  const rows = readLinkRows(fd);
  const extra = { links: JSON.stringify(rows) };
  const checked = checkLinks(rows);
  if (!parsed.success || checked.error) {
    const errors = { ...(parsed.success ? {} : parsed.errors) };
    if (checked.error) errors.links = checked.error;
    return fail(fd, errors, extra);
  }
  const { db, storage, now } = deps;
  const upload = await storeUpload(storage, fd.get("portrait"), "image");
  if (!upload.ok) return fail(fd, { portrait: upload.error }, extra);
  const [current] = await db.select().from(profile).where(eq(profile.id, 1));
  const portraitKey =
    upload.key ?? (parsed.data.removePortrait ? null : (current?.portraitKey ?? null));
  const values = {
    email: parsed.data.email || null,
    links: JSON.stringify(checked.links),
    portraitKey,
    updatedAt: now,
  };
  await db
    .insert(profile)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: profile.id, set: values });
  return { ok: true };
}

const translationSchema = z.object({
  locale: localeField,
  displayName: requiredText("a display name", 120),
  headline: requiredText("a headline", 200),
  intro: optionalText(500),
  bioMd: optionalText(50_000),
  availability: optionalText(120),
});

/** Creates or updates the profile text for one locale; the biography is rendered here. */
export async function saveProfileTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const { locale, ...text } = parsed.data;
  const columns = { ...text, bioHtml: renderMarkdown(text.bioMd) };
  await db.batch([
    db.insert(profile).values({ id: 1, updatedAt: now }).onConflictDoNothing(),
    db
      .insert(profileTranslations)
      .values({ profileId: 1, locale, ...columns })
      .onConflictDoUpdate({
        target: [profileTranslations.profileId, profileTranslations.locale],
        set: columns,
      }),
    db.update(profile).set({ updatedAt: now }).where(eq(profile.id, 1)),
  ]);
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/profile.test.ts
```

Expected: `Tests  6 passed (6)` for `profile.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/profile.ts`:

<!-- prettier-ignore -->
```ts
import { saveProfile, saveProfileTranslation } from "../../lib/server/content/admin/profile";
import { adminForm } from "./_form";

export const profile = {
  save: adminForm(saveProfile),
  saveTranslation: adminForm(saveProfileTranslation),
};
```

`src/pages/admin/profile.astro` (language tabs show `missing | saved`; the link rows come from `values.links` after a failed save):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import FormMessage from "../../components/admin/FormMessage.astro";
import ImageField from "../../components/admin/ImageField.astro";
import LocaleTabs from "../../components/admin/LocaleTabs.astro";
import MarkdownEditor from "../../components/admin/MarkdownEditor.svelte";
import PageHeader from "../../components/admin/PageHeader.astro";
import TextArea from "../../components/admin/TextArea.astro";
import TextField from "../../components/admin/TextField.astro";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { actionUrl, afterSave, formErrors, wasOk } from "../../lib/admin/form-state";
import { inputClass, primaryClass } from "../../lib/admin/ui";
import { isLocale } from "../../lib/i18n/locales";
import { getAdminProfile, MAX_LINKS } from "../../lib/server/content/admin/profile";
import { getDb } from "../../lib/server/context";

const wanted = Astro.url.searchParams.get("locale");
const locale = isLocale(wanted) ? wanted : "en";
const saveShared = Astro.getActionResult(actions.admin.profile.save);
const saveTranslation = Astro.getActionResult(actions.admin.profile.saveTranslation);
if (wasOk(saveShared) || wasOk(saveTranslation)) return Astro.redirect(afterSave(Astro.url));

const profile = await getAdminProfile(getDb());
const sharedFailed = formErrors(saveShared);
const translationFailed = formErrors(saveTranslation);
const saved = Astro.url.searchParams.get("saved") === "1";
const current = profile.translations.find((t) => t.locale === locale) ?? null;
const tv = translationFailed?.values;
const text = (name: "displayName" | "headline" | "intro" | "availability" | "bioMd") =>
  tv?.[name] ?? current?.[name] ?? "";

// Link rows: after a failed save show what was submitted (kept as JSON in values.links).
let rows = profile.links;
if (sharedFailed?.values.links) {
  try {
    rows = JSON.parse(sharedFailed.values.links);
  } catch {}
}
const blanks = Math.max(0, Math.min(MAX_LINKS, rows.length + 1) - rows.length);
const linkRows = [...rows, ...Array.from({ length: blanks }, () => ({ label: "", url: "" }))];
---

<AdminLayout title="Profile">
  <PageHeader title="Profile" />
  <FormMessage saved={saved} />
  <div class="grid gap-8">
    <section class="grid gap-4" aria-labelledby="text-heading">
      <h2 id="text-heading" class="text-xl font-semibold">Text</h2>
      <LocaleTabs path="/admin/profile" current={locale} statuses={profile.statuses} />
      <form
        method="POST"
        action={actionUrl(actions.admin.profile.saveTranslation, { locale })}
        class="grid gap-4"
      >
        <input type="hidden" name="locale" value={locale}>
        <FormMessage error={translationFailed?.errors.form} />
        <TextField
          name="displayName"
          label="Display name"
          value={text("displayName")}
          error={translationFailed?.errors.displayName}
          required
        />
        <TextField
          name="headline"
          label="Headline"
          value={text("headline")}
          error={translationFailed?.errors.headline}
          required
        />
        <TextArea
          name="intro"
          label="Short intro"
          value={text("intro")}
          error={translationFailed?.errors.intro}
          rows={3}
        />
        <TextField
          name="availability"
          label="Availability label"
          value={text("availability")}
          error={translationFailed?.errors.availability}
        />
        <MarkdownEditor
          client:load
          name="bioMd"
          label="Biography (Markdown)"
          value={text("bioMd")}
        />
        <div>
          <button type="submit" class={primaryClass}>Save {locale.toUpperCase()} text</button>
        </div>
      </form>
    </section>

    <section aria-labelledby="shared-heading">
      <h2 id="shared-heading" class="mb-4 text-xl font-semibold">Email, links and portrait</h2>
      <form
        method="POST"
        action={actionUrl(actions.admin.profile.save, { locale })}
        enctype="multipart/form-data"
        class="grid gap-4"
      >
        <FormMessage error={sharedFailed?.errors.form} />
        <TextField
          name="email"
          type="email"
          label="Public email"
          value={sharedFailed?.values.email ?? profile.email}
          error={sharedFailed?.errors.email}
        />
        <fieldset class="grid gap-2">
          <legend class="font-medium">Links</legend>
          {linkRows.map((row, i) => (
            <div class="grid gap-2 sm:grid-cols-2">
              <label class="grid gap-1">
                Label {i + 1}
                <input name="linkLabel" value={row.label} class={inputClass}>
              </label>
              <label class="grid gap-1">
                URL {i + 1}
                <input name="linkUrl" type="url" value={row.url} class={inputClass}>
              </label>
            </div>
          ))}
          <p class="text-sm text-neutral-600">
            Blank rows are ignored. Save to get another blank row (up to {MAX_LINKS}).
          </p>
          {sharedFailed?.errors.links && (
            <p class="text-sm text-red-700">{sharedFailed.errors.links}</p>
          )}
        </fieldset>
        <ImageField
          name="portrait"
          label="Portrait"
          currentKey={profile.portraitKey}
          error={sharedFailed?.errors.portrait}
          removeName="removePortrait"
        />
        <div>
          <button type="submit" class={primaryClass}>Save email, links and portrait</button>
        </div>
      </form>
    </section>
  </div>
</AdminLayout>
```

`src/actions/index.ts`: import `profile` from `./admin/profile` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/profile.ts src/actions src/pages/admin/profile.astro test/admin/profile.test.ts
git commit -m "feat(admin): profile with links, portrait and per-language text"
```

### Task 4.4: Experience (list, create, edit, translations, move, delete)

**Files:**

- Create: `src/lib/server/content/admin/experience.ts`, `src/actions/admin/experience.ts`, `src/pages/admin/experience/index.astro`, `src/pages/admin/experience/[id].astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/experience.test.ts`

**Interfaces:**

- Consumes: `moveByPosition`, `calendarDate`, `optionalCalendarDate`, `optionalUrl`, `presenceStatuses` (Task 4.1); `experiences`, `experienceTranslations`; `renderMarkdown`.
- Produces: `listAdminExperience(db)`, `getAdminExperience(db, id)`, `createExperience`, `saveExperience`, `saveExperienceTranslation`, `moveExperience`, `removeExperience` (all `(deps, fd)`); actions `actions.admin.experience.{create,save,saveTranslation,move,remove}`; pages `/admin/experience` (list, add form, move buttons) and `/admin/experience/[id]?locale=`.

- [ ] **Step 1: Write the failing test.** A blank end date means "current"; `YYYY-MM` and `YYYY-MM-DD` dates compare by month; moves swap neighbours (renumbering first when positions tie) and ignore the ends.

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  createExperience,
  getAdminExperience,
  listAdminExperience,
  moveExperience,
  removeExperience,
  saveExperience,
  saveExperienceTranslation,
} from "../../src/lib/server/content/admin/experience";
import { makeExperience } from "../helpers/db";
import { adminDeps, form } from "./helpers";

async function seed(deps: Awaited<ReturnType<typeof adminDeps>>) {
  for (const [organization, role] of [
    ["Acme", "Engineer"],
    ["Globex", "Lead"],
    ["Initech", "Staff"],
  ]) {
    await createExperience(deps, form({ organization, role, startedOn: "2020-01" }));
  }
}

describe("admin experience", () => {
  test("create appends with an English role; the list keeps position order", async () => {
    const deps = await adminDeps();
    await seed(deps);
    const list = await listAdminExperience(deps.db);
    expect(list.map((r) => [r.organization, r.role])).toEqual([
      ["Acme", "Engineer"],
      ["Globex", "Lead"],
      ["Initech", "Staff"],
    ]);
    expect(list[0].statuses).toEqual({ en: "saved", fr: "missing", vi: "missing" });
  });

  test("create and save validate dates and URLs and keep the input", async () => {
    const deps = await adminDeps();
    expect(
      await createExperience(deps, form({ organization: "A", role: "R", startedOn: "2020-13" })),
    ).toMatchObject({ ok: false, errors: { startedOn: "Use YYYY-MM or YYYY-MM-DD." } });
    await seed(deps);
    const result = await saveExperience(
      deps,
      form({
        id: "1",
        organization: "Acme",
        organizationUrl: "ftp://x",
        startedOn: "2021-05",
        endedOn: "2020-01",
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      errors: {
        organizationUrl: "Enter a full URL starting with http:// or https://.",
        endedOn: "End date must be after the start date.",
      },
      values: { organizationUrl: "ftp://x" },
    });
  });

  test("YYYY-MM and YYYY-MM-DD dates compare by month when one side has no day", async () => {
    const deps = await adminDeps();
    await seed(deps);
    const save = (startedOn: string, endedOn: string) =>
      saveExperience(deps, form({ id: "1", organization: "Acme", startedOn, endedOn }));
    expect(await save("2021-05-10", "2021-05")).toEqual({ ok: true });
    expect(await save("2021-05", "2021-05-10")).toEqual({ ok: true });
    expect(await save("2021-05-10", "2021-04")).toMatchObject({
      ok: false,
      errors: { endedOn: "End date must be after the start date." },
    });
  });

  test("moves renumber the scope when positions tie", async () => {
    const deps = await adminDeps();
    for (const organization of ["A", "B", "C"]) {
      await makeExperience(deps.db, {
        organization,
        startedOn: "2020-01",
        translations: [{ locale: "en", role: "R" }],
      });
    }
    expect(await moveExperience(deps, form({ id: "2", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "B",
      "A",
      "C",
    ]);
    expect(await moveExperience(deps, form({ id: "3", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "B",
      "C",
      "A",
    ]);
  });

  test("a blank end date means current and saves nulls for blank optionals", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await saveExperience(
      deps,
      form({ id: "1", organization: "Acme", startedOn: "2020-01", location: "Paris" }),
    );
    const saved = await getAdminExperience(deps.db, 1);
    expect(saved).toMatchObject({ endedOn: null, organizationUrl: null, location: "Paris" });
  });

  test("translations render markdown and update in place", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await saveExperienceTranslation(
      deps,
      form({ id: "1", locale: "fr", role: "Ingénieur", summaryMd: "Un **bon** poste" }),
    );
    await saveExperienceTranslation(
      deps,
      form({ id: "1", locale: "fr", role: "Ingénieure", summaryMd: "Un poste" }),
    );
    const saved = await getAdminExperience(deps.db, 1);
    expect(saved?.translations.filter((t) => t.locale === "fr")).toEqual([
      { locale: "fr", role: "Ingénieure", summaryMd: "Un poste" },
    ]);
    expect(saved?.statuses.fr).toBe("saved");
  });

  test("move swaps with the neighbour and ignores moves past either end", async () => {
    const deps = await adminDeps();
    await seed(deps);
    expect(await moveExperience(deps, form({ id: "3", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
      "Globex",
    ]);
    await moveExperience(deps, form({ id: "1", direction: "up" }));
    await moveExperience(deps, form({ id: "2", direction: "down" }));
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
      "Globex",
    ]);
    expect(await moveExperience(deps, form({ id: "99", direction: "up" }))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });

  test("remove deletes the row with its translations", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await removeExperience(deps, form({ id: "2" }));
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
    ]);
    expect(await getAdminExperience(deps.db, 2)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/experience.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/experience'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/experience.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { asc, eq, max, sql } from "drizzle-orm";
import { renderMarkdown } from "../../../content/markdown";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { experiences, experienceTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  calendarDate,
  fail,
  idField,
  localeField,
  MISSING_RECORD,
  moveByPosition,
  optionalCalendarDate,
  optionalText,
  optionalUrl,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminExperienceRow {
  id: number;
  organization: string;
  role: string | null;
  startedOn: string;
  endedOn: string | null;
  statuses: Record<Locale, PresenceStatus>;
}

export interface AdminExperience {
  id: number;
  organization: string;
  organizationUrl: string | null;
  location: string;
  startedOn: string;
  endedOn: string | null;
  translations: { locale: Locale; role: string; summaryMd: string }[];
  statuses: Record<Locale, PresenceStatus>;
}

/** In position order, titled by the English role. */
export async function listAdminExperience(db: Db): Promise<AdminExperienceRow[]> {
  const rows = await db
    .select()
    .from(experiences)
    .orderBy(asc(experiences.position), asc(experiences.id));
  const translations = await db
    .select({
      experienceId: experienceTranslations.experienceId,
      locale: experienceTranslations.locale,
      role: experienceTranslations.role,
    })
    .from(experienceTranslations);
  return rows.map((row) => {
    const own = translations.filter((t) => t.experienceId === row.id);
    return {
      id: row.id,
      organization: row.organization,
      role: own.find((t) => t.locale === "en")?.role ?? null,
      startedOn: row.startedOn,
      endedOn: row.endedOn,
      statuses: presenceStatuses(own.map((t) => t.locale)),
    };
  });
}

export async function getAdminExperience(db: Db, id: number): Promise<AdminExperience | null> {
  const [row] = await db.select().from(experiences).where(eq(experiences.id, id));
  if (!row) return null;
  const translations = await db
    .select({
      locale: experienceTranslations.locale,
      role: experienceTranslations.role,
      summaryMd: experienceTranslations.summaryMd,
    })
    .from(experienceTranslations)
    .where(eq(experienceTranslations.experienceId, id))
    .orderBy(asc(experienceTranslations.id));
  return {
    id: row.id,
    organization: row.organization,
    organizationUrl: row.organizationUrl,
    location: row.location,
    startedOn: row.startedOn,
    endedOn: row.endedOn,
    translations,
    statuses: presenceStatuses(translations.map((t) => t.locale)),
  };
}

const createSchema = z.object({
  organization: requiredText("an organization", 160),
  role: requiredText("a role", 160),
  startedOn: calendarDate,
});

/** New experience at the end of the list, with its English role. */
export async function createExperience(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ id: number }>> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [last] = await db.select({ position: max(experiences.position) }).from(experiences);
  const [created] = await db.batch([
    db
      .insert(experiences)
      .values({
        organization: parsed.data.organization,
        startedOn: parsed.data.startedOn,
        position: (last?.position ?? -1) + 1,
      })
      .returning({ id: experiences.id }),
    db.insert(experienceTranslations).values({
      experienceId: sql`last_insert_rowid()`,
      locale: "en",
      role: parsed.data.role,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const saveSchema = z
  .object({
    id: idField,
    organization: requiredText("an organization", 160),
    organizationUrl: optionalUrl,
    location: optionalText(120),
    startedOn: calendarDate,
    endedOn: optionalCalendarDate,
  })
  .refine((v) => v.endedOn === "" || v.endedOn.padEnd(10, "-99") >= v.startedOn.padEnd(10, "-00"), {
    path: ["endedOn"],
    message: "End date must be after the start date.",
  });

/** Shared fields. A blank end date means the role is current. */
export async function saveExperience(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, ...input } = parsed.data;
  const updated = await deps.db
    .update(experiences)
    .set({
      organization: input.organization,
      organizationUrl: input.organizationUrl || null,
      location: input.location,
      startedOn: input.startedOn,
      endedOn: input.endedOn || null,
    })
    .where(eq(experiences.id, id))
    .returning({ id: experiences.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  role: requiredText("a role", 160),
  summaryMd: optionalText(20_000),
});

export async function saveExperienceTranslation(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, role, summaryMd } = parsed.data;
  const [row] = await db
    .select({ id: experiences.id })
    .from(experiences)
    .where(eq(experiences.id, id));
  if (!row) return fail(fd, { form: MISSING_RECORD });
  const columns = { role, summaryMd, summaryHtml: renderMarkdown(summaryMd) };
  await db
    .insert(experienceTranslations)
    .values({ experienceId: id, locale, ...columns })
    .onConflictDoUpdate({
      target: [experienceTranslations.experienceId, experienceTranslations.locale],
      set: columns,
    });
  return { ok: true };
}

export function moveExperience(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(experiences).where(eq(experiences.id, id));
      return row
        ? db.select({ id: experiences.id, position: experiences.position }).from(experiences)
        : [];
    },
    write: (id, position) => db.update(experiences).set({ position }).where(eq(experiences.id, id)),
  });
}

const removeSchema = z.object({ id: idField });

/** Deletes the experience with its translations (cascade). */
export async function removeExperience(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(experiences).where(eq(experiences.id, parsed.data.id));
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/experience.test.ts
```

Expected: `Tests  8 passed (8)` for `experience.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/experience.ts`:

<!-- prettier-ignore -->
```ts
import {
  createExperience,
  moveExperience,
  removeExperience,
  saveExperience,
  saveExperienceTranslation,
} from "../../lib/server/content/admin/experience";
import { adminForm } from "./_form";

export const experience = {
  create: adminForm(createExperience),
  save: adminForm(saveExperience),
  saveTranslation: adminForm(saveExperienceTranslation),
  move: adminForm(moveExperience),
  remove: adminForm(removeExperience),
};
```

`src/pages/admin/experience/index.astro`:

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import FormMessage from "../../../components/admin/FormMessage.astro";
import MoveButtons from "../../../components/admin/MoveButtons.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import StatusBadge from "../../../components/admin/StatusBadge.astro";
import TextField from "../../../components/admin/TextField.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { afterSave, createdId, formErrors, wasOk } from "../../../lib/admin/form-state";
import { primaryClass } from "../../../lib/admin/ui";
import type { Locale } from "../../../lib/i18n/locales";
import { listAdminExperience } from "../../../lib/server/content/admin/experience";
import { getDb } from "../../../lib/server/context";

const create = Astro.getActionResult(actions.admin.experience.create);
const move = Astro.getActionResult(actions.admin.experience.move);
const id = createdId(create);
if (id !== null) return Astro.redirect(`/admin/experience/${id}`);
if (wasOk(move)) return Astro.redirect(afterSave(Astro.url));
const createFailed = formErrors(create);
const moveFailed = formErrors(move);
const rows = await listAdminExperience(getDb());
const locales: Locale[] = ["en", "fr", "vi"];
---

<AdminLayout title="Experience">
  <PageHeader title="Experience" />
  <FormMessage error={moveFailed?.errors.form} />
  {rows.length === 0 && <p class="mb-4 text-neutral-600">No experience yet.</p>}
  <ul class="mb-8 grid gap-3">
    {rows.map((row) => (
      <li class="flex flex-wrap items-center gap-3 rounded border border-neutral-300 p-3">
        <a href={`/admin/experience/${row.id}`} class="font-semibold underline underline-offset-4">
          {row.role ?? "(no English role)"} · {row.organization}
        </a>
        <span class="text-sm text-neutral-600">
          {row.startedOn} – {row.endedOn ?? "present"}
        </span>
        <span class="flex gap-1">
          {locales.map((l) => (
            <span data-locale={l}>
              {l.toUpperCase()} <StatusBadge status={row.statuses[l]} />
            </span>
          ))}
        </span>
        <span class="ml-auto">
          <MoveButtons action={actions.admin.experience.move} id={row.id} name={row.organization} />
        </span>
      </li>
    ))}
  </ul>
  <h2 class="mb-3 text-xl font-semibold">Add experience</h2>
  <form method="POST" action={actions.admin.experience.create} class="grid max-w-xl gap-4">
    <FormMessage error={createFailed?.errors.form} />
    <TextField
      name="organization"
      label="Organization"
      value={createFailed?.values.organization}
      error={createFailed?.errors.organization}
      required
    />
    <TextField
      name="role"
      label="Role (English)"
      value={createFailed?.values.role}
      error={createFailed?.errors.role}
      required
    />
    <TextField
      name="startedOn"
      label="Started (YYYY-MM)"
      value={createFailed?.values.startedOn}
      error={createFailed?.errors.startedOn}
      required
    />
    <div><button type="submit" class={primaryClass}>Add experience</button></div>
  </form>
</AdminLayout>
```

`src/pages/admin/experience/[id].astro`:

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../../components/admin/FormMessage.astro";
import LocaleTabs from "../../../components/admin/LocaleTabs.astro";
import MarkdownEditor from "../../../components/admin/MarkdownEditor.svelte";
import PageHeader from "../../../components/admin/PageHeader.astro";
import TextField from "../../../components/admin/TextField.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { actionUrl, afterSave, formErrors, wasOk } from "../../../lib/admin/form-state";
import { primaryClass } from "../../../lib/admin/ui";
import { isLocale } from "../../../lib/i18n/locales";
import { getAdminExperience } from "../../../lib/server/content/admin/experience";
import { getDb } from "../../../lib/server/context";

const id = Number(Astro.params.id);
const wanted = Astro.url.searchParams.get("locale");
const locale = isLocale(wanted) ? wanted : "en";
const save = Astro.getActionResult(actions.admin.experience.save);
const saveTranslation = Astro.getActionResult(actions.admin.experience.saveTranslation);
const remove = Astro.getActionResult(actions.admin.experience.remove);
if (wasOk(remove)) return Astro.redirect("/admin/experience");
if (wasOk(save) || wasOk(saveTranslation)) return Astro.redirect(afterSave(Astro.url));

const row = Number.isInteger(id) ? await getAdminExperience(getDb(), id) : null;
if (!row) return new Response(null, { status: 404 });
const saveFailed = formErrors(save);
const translationFailed = formErrors(saveTranslation);
const removeFailed = formErrors(remove);
const saved = Astro.url.searchParams.get("saved") === "1";
const current = row.translations.find((t) => t.locale === locale) ?? null;
const sv = saveFailed?.values;
const val = (name: string, stored: string | null) => sv?.[name] ?? stored ?? "";
const tv = translationFailed?.values;
---

<AdminLayout title={row.organization}>
  <PageHeader title={row.organization} back={{ href: "/admin/experience", label: "Experience" }} />
  <FormMessage error={removeFailed?.errors.form} saved={saved} />
  <div class="grid gap-8">
    <section aria-labelledby="shared-heading">
      <h2 id="shared-heading" class="mb-4 text-xl font-semibold">Details</h2>
      <form
        method="POST"
        action={actionUrl(actions.admin.experience.save, { locale })}
        class="grid gap-4"
      >
        <input type="hidden" name="id" value={row.id}>
        <FormMessage error={saveFailed?.errors.form} />
        <TextField
          name="organization"
          label="Organization"
          value={val("organization", row.organization)}
          error={saveFailed?.errors.organization}
          required
        />
        <TextField
          name="organizationUrl"
          type="url"
          label="Organization URL"
          value={val("organizationUrl", row.organizationUrl)}
          error={saveFailed?.errors.organizationUrl}
        />
        <TextField
          name="location"
          label="Location"
          value={val("location", row.location)}
          error={saveFailed?.errors.location}
        />
        <TextField
          name="startedOn"
          label="Started (YYYY-MM)"
          value={val("startedOn", row.startedOn)}
          error={saveFailed?.errors.startedOn}
          required
        />
        <TextField
          name="endedOn"
          label="Ended (blank if current)"
          value={val("endedOn", row.endedOn)}
          error={saveFailed?.errors.endedOn}
        />
        <div><button type="submit" class={primaryClass}>Save details</button></div>
      </form>
    </section>
    <section class="grid gap-4" aria-labelledby="text-heading">
      <h2 id="text-heading" class="text-xl font-semibold">Role and summary</h2>
      <LocaleTabs path={`/admin/experience/${row.id}`} current={locale} statuses={row.statuses} />
      <form
        method="POST"
        action={actionUrl(actions.admin.experience.saveTranslation, { locale })}
        class="grid gap-4"
      >
        <input type="hidden" name="id" value={row.id}>
        <input type="hidden" name="locale" value={locale}>
        <FormMessage error={translationFailed?.errors.form} />
        <TextField
          name="role"
          label="Role"
          value={tv?.role ?? current?.role ?? ""}
          error={translationFailed?.errors.role}
          required
        />
        <MarkdownEditor
          client:load
          name="summaryMd"
          label="Summary (Markdown)"
          value={tv?.summaryMd ?? current?.summaryMd ?? ""}
        />
        <div>
          <button type="submit" class={primaryClass}>Save {locale.toUpperCase()} text</button>
        </div>
      </form>
    </section>
    <DeleteConfirm
      action={actions.admin.experience.remove}
      label="Delete experience"
      warning="This deletes the entry and every translation."
      fields={{ id: row.id }}
    />
  </div>
</AdminLayout>
```

`src/actions/index.ts`: import `experience` from `./admin/experience` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/experience.ts src/actions src/pages/admin/experience test/admin/experience.test.ts
git commit -m "feat(admin): experience list, edit, translations and ordering"
```

### Task 4.5: Skills (groups, translations, skills, move, delete)

**Files:**

- Create: `src/lib/server/content/admin/skills.ts`, `src/actions/admin/skills.ts`, `src/pages/admin/skills.astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/skills.test.ts`

**Interfaces:**

- Consumes: `moveByPosition`, `presenceStatuses`, `requiredText` (Task 4.1); `skillGroups`, `skillGroupTranslations`, `skills`.
- Produces: `listAdminSkillGroups(db)`, `createSkillGroup`, `saveSkillGroupTranslation`, `moveSkillGroup`, `removeSkillGroup`, `addSkill`, `saveSkill`, `moveSkill`, `removeSkill`; actions `actions.admin.skills.{createGroup,saveGroup,saveGroupTranslation,moveGroup,removeGroup,addSkill,saveSkill,moveSkill,removeSkill}` (`saveGroup` and `saveGroupTranslation` are the same function, see Builder calls); one page `/admin/skills` that handles every form on it.

- [ ] **Step 1: Write the failing test.** Skill names are not translated; groups are named per locale.

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  addSkill,
  createSkillGroup,
  listAdminSkillGroups,
  moveSkill,
  moveSkillGroup,
  removeSkill,
  removeSkillGroup,
  saveSkill,
  saveSkillGroupTranslation,
} from "../../src/lib/server/content/admin/skills";
import { adminDeps, form } from "./helpers";

describe("admin skills", () => {
  test("groups append in order with an English name and take translations", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "Languages" }));
    await createSkillGroup(deps, form({ name: "Tools" }));
    await saveSkillGroupTranslation(deps, form({ id: "1", locale: "fr", name: "Langages" }));
    await saveSkillGroupTranslation(
      deps,
      form({ id: "1", locale: "fr", name: "Langages de code" }),
    );
    const groups = await listAdminSkillGroups(deps.db);
    expect(groups.map((g) => g.names.en)).toEqual(["Languages", "Tools"]);
    expect(groups[0].names.fr).toBe("Langages de code");
    expect(groups[0].statuses).toEqual({ en: "saved", fr: "saved", vi: "missing" });
  });

  test("an empty name keeps the input and a missing group is reported", async () => {
    const deps = await adminDeps();
    expect(await createSkillGroup(deps, form({ name: " " }))).toEqual({
      ok: false,
      errors: { name: "Enter a group name." },
      values: { name: " " },
    });
    expect(
      await saveSkillGroupTranslation(deps, form({ id: "9", locale: "vi", name: "Công cụ" })),
    ).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });

  test("groups move and delete with their skills", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "A" }));
    await createSkillGroup(deps, form({ name: "B" }));
    await addSkill(deps, form({ id: "1", name: "TypeScript" }));
    await moveSkillGroup(deps, form({ id: "2", direction: "up" }));
    expect((await listAdminSkillGroups(deps.db)).map((g) => g.names.en)).toEqual(["B", "A"]);
    await removeSkillGroup(deps, form({ id: "1" }));
    const groups = await listAdminSkillGroups(deps.db);
    expect(groups.map((g) => g.names.en)).toEqual(["B"]);
    expect(groups[0].skills).toEqual([]);
  });

  test("skills append, rename, move within their group and delete", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "A" }));
    await createSkillGroup(deps, form({ name: "B" }));
    for (const name of ["One", "Two", "Three"]) await addSkill(deps, form({ id: "1", name }));
    await addSkill(deps, form({ id: "2", name: "Other" }));
    await moveSkill(deps, form({ id: "3", direction: "up" }));
    await moveSkill(deps, form({ id: "4", direction: "up" }));
    await saveSkill(deps, form({ id: "1", name: "Uno" }));
    const [a, b] = await listAdminSkillGroups(deps.db);
    expect(a.skills.map((s) => s.name)).toEqual(["Uno", "Three", "Two"]);
    expect(b.skills.map((s) => s.name)).toEqual(["Other"]);
    await removeSkill(deps, form({ id: "2" }));
    expect((await listAdminSkillGroups(deps.db))[0].skills.map((s) => s.name)).toEqual([
      "Uno",
      "Three",
    ]);
  });

  test("adding a skill to a deleted group or with no name is a field error", async () => {
    const deps = await adminDeps();
    expect(await addSkill(deps, form({ id: "5", name: "Go" }))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
    expect(await addSkill(deps, form({ id: "5", name: "" }))).toMatchObject({
      ok: false,
      errors: { name: "Enter a skill." },
    });
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/skills.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/skills'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/skills.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { asc, eq, max, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { skillGroups, skillGroupTranslations, skills } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  idField,
  localeField,
  MISSING_RECORD,
  moveByPosition,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminSkillGroup {
  id: number;
  position: number;
  names: Partial<Record<Locale, string>>;
  statuses: Record<Locale, PresenceStatus>;
  skills: { id: number; name: string; position: number }[];
}

/** Every group in position order with its per-locale names and its skills. */
export async function listAdminSkillGroups(db: Db): Promise<AdminSkillGroup[]> {
  const groups = await db
    .select()
    .from(skillGroups)
    .orderBy(asc(skillGroups.position), asc(skillGroups.id));
  const names = await db.select().from(skillGroupTranslations);
  const items = await db.select().from(skills).orderBy(asc(skills.position), asc(skills.id));
  return groups.map((group) => {
    const own = names.filter((n) => n.skillGroupId === group.id);
    return {
      id: group.id,
      position: group.position,
      names: Object.fromEntries(own.map((n) => [n.locale, n.name])),
      statuses: presenceStatuses(own.map((n) => n.locale)),
      skills: items
        .filter((s) => s.skillGroupId === group.id)
        .map((s) => ({ id: s.id, name: s.name, position: s.position })),
    };
  });
}

const createGroupSchema = z.object({ name: requiredText("a group name", 80) });

/** New group at the end, named in English. */
export async function createSkillGroup(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(createGroupSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [last] = await db.select({ position: max(skillGroups.position) }).from(skillGroups);
  await db.batch([
    db.insert(skillGroups).values({ position: (last?.position ?? -1) + 1 }),
    db.insert(skillGroupTranslations).values({
      skillGroupId: sql`last_insert_rowid()`,
      locale: "en",
      name: parsed.data.name,
    }),
  ]);
  return { ok: true };
}

const groupTranslationSchema = z.object({
  id: idField,
  locale: localeField,
  name: requiredText("a group name", 80),
});

/** Sets the group's name in one locale (creating that translation when missing). */
export async function saveSkillGroupTranslation(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult> {
  const parsed = parseForm(groupTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, name } = parsed.data;
  const [group] = await db
    .select({ id: skillGroups.id })
    .from(skillGroups)
    .where(eq(skillGroups.id, id));
  if (!group) return fail(fd, { form: MISSING_RECORD });
  await db
    .insert(skillGroupTranslations)
    .values({ skillGroupId: id, locale, name })
    .onConflictDoUpdate({
      target: [skillGroupTranslations.skillGroupId, skillGroupTranslations.locale],
      set: { name },
    });
  return { ok: true };
}

export function moveSkillGroup(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(skillGroups).where(eq(skillGroups.id, id));
      return row
        ? db.select({ id: skillGroups.id, position: skillGroups.position }).from(skillGroups)
        : [];
    },
    write: (id, position) => db.update(skillGroups).set({ position }).where(eq(skillGroups.id, id)),
  });
}

const removeSchema = z.object({ id: idField });

/** Deletes the group with its names and skills (cascade). */
export async function removeSkillGroup(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(skillGroups).where(eq(skillGroups.id, parsed.data.id));
  return { ok: true };
}

const addSkillSchema = z.object({ id: idField, name: requiredText("a skill", 60) });

/** Appends a skill to a group. Skill names are not translated. */
export async function addSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(addSkillSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, name } = parsed.data;
  const [group] = await db
    .select({ id: skillGroups.id })
    .from(skillGroups)
    .where(eq(skillGroups.id, id));
  if (!group) return fail(fd, { form: MISSING_RECORD });
  const [last] = await db
    .select({ position: max(skills.position) })
    .from(skills)
    .where(eq(skills.skillGroupId, id));
  await db.insert(skills).values({ skillGroupId: id, name, position: (last?.position ?? -1) + 1 });
  return { ok: true };
}

const saveSkillSchema = z.object({ id: idField, name: requiredText("a skill", 60) });

export async function saveSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSkillSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const updated = await deps.db
    .update(skills)
    .set({ name: parsed.data.name })
    .where(eq(skills.id, parsed.data.id))
    .returning({ id: skills.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

/** Moves a skill within its group. */
export function moveSkill(deps: AdminDeps, fd: FormData) {
  const { db } = deps;
  return moveByPosition(db, fd, {
    siblings: async (id) => {
      const [row] = await db.select().from(skills).where(eq(skills.id, id));
      return row
        ? db
            .select({ id: skills.id, position: skills.position })
            .from(skills)
            .where(eq(skills.skillGroupId, row.skillGroupId))
        : [];
    },
    write: (id, position) => db.update(skills).set({ position }).where(eq(skills.id, id)),
  });
}

export async function removeSkill(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(skills).where(eq(skills.id, parsed.data.id));
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/skills.test.ts
```

Expected: `Tests  5 passed (5)` for `skills.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/skills.ts`:

<!-- prettier-ignore -->
```ts
import {
  addSkill,
  createSkillGroup,
  moveSkill,
  moveSkillGroup,
  removeSkill,
  removeSkillGroup,
  saveSkill,
  saveSkillGroupTranslation,
} from "../../lib/server/content/admin/skills";
import { adminForm } from "./_form";

export const skills = {
  createGroup: adminForm(createSkillGroup),
  /** Names a group in one locale (the parent contract's `saveGroup` and `saveGroupTranslation` are one write). */
  saveGroup: adminForm(saveSkillGroupTranslation),
  saveGroupTranslation: adminForm(saveSkillGroupTranslation),
  moveGroup: adminForm(moveSkillGroup),
  removeGroup: adminForm(removeSkillGroup),
  addSkill: adminForm(addSkill),
  saveSkill: adminForm(saveSkill),
  moveSkill: adminForm(moveSkill),
  removeSkill: adminForm(removeSkill),
};
```

`src/pages/admin/skills.astro` (each row has its own small form; the page tells which form failed by the submitted `id` and `locale`):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../components/admin/FormMessage.astro";
import MoveButtons from "../../components/admin/MoveButtons.astro";
import PageHeader from "../../components/admin/PageHeader.astro";
import TextField from "../../components/admin/TextField.astro";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { afterSave, formErrors, wasOk } from "../../lib/admin/form-state";
import { buttonClass, inputClass, primaryClass } from "../../lib/admin/ui";
import { LOCALE_LABELS, LOCALES } from "../../lib/i18n/locales";
import { listAdminSkillGroups } from "../../lib/server/content/admin/skills";
import { getDb } from "../../lib/server/context";

const outcomes = {
  createGroup: Astro.getActionResult(actions.admin.skills.createGroup),
  saveGroupTranslation: Astro.getActionResult(actions.admin.skills.saveGroupTranslation),
  moveGroup: Astro.getActionResult(actions.admin.skills.moveGroup),
  removeGroup: Astro.getActionResult(actions.admin.skills.removeGroup),
  addSkill: Astro.getActionResult(actions.admin.skills.addSkill),
  saveSkill: Astro.getActionResult(actions.admin.skills.saveSkill),
  moveSkill: Astro.getActionResult(actions.admin.skills.moveSkill),
  removeSkill: Astro.getActionResult(actions.admin.skills.removeSkill),
};
for (const result of Object.values(outcomes)) {
  if (wasOk(result)) return Astro.redirect(afterSave(Astro.url));
}
const failures = Object.fromEntries(
  Object.entries(outcomes).map(([name, result]) => [name, formErrors(result)]),
);
const anyFormError = Object.values(failures).find((f) => f?.errors.form)?.errors.form;
/** Error of the rename, move or remove form that just failed for this skill (matched by submitted id). */
const rowError = (skillId: number) => {
  for (const failed of [failures.saveSkill, failures.moveSkill, failures.removeSkill]) {
    if (failed?.values.id === String(skillId)) return failed.errors.name ?? failed.errors.form;
  }
  return undefined;
};
const groups = await listAdminSkillGroups(getDb());
const saved = Astro.url.searchParams.get("saved") === "1";
---

<AdminLayout title="Skills">
  <PageHeader title="Skills" />
  <FormMessage error={anyFormError} saved={saved} />
  <ul class="mb-8 grid gap-6">
    {groups.map((group) => (
      <li class="grid gap-4 rounded border border-neutral-300 p-3">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-lg font-semibold">{group.names.en ?? "(no English name)"}</h2>
          <span class="ml-auto">
            <MoveButtons
              action={actions.admin.skills.moveGroup}
              id={group.id}
              name={group.names.en ?? "group"}
            />
          </span>
        </div>
        {LOCALES.map((l) => {
          const failed =
            failures.saveGroupTranslation?.values.id === String(group.id) &&
            failures.saveGroupTranslation.values.locale === l
              ? failures.saveGroupTranslation
              : null;
          return (
            <form
              method="POST"
              action={actions.admin.skills.saveGroupTranslation}
              class="grid items-end gap-2 sm:grid-cols-[1fr_auto]"
            >
              <input type="hidden" name="id" value={group.id}>
              <input type="hidden" name="locale" value={l}>
              <TextField
                name="name"
                id={`group-${group.id}-${l}`}
                label={`Group name (${LOCALE_LABELS[l]})`}
                value={failed?.values.name ?? group.names[l] ?? ""}
                error={failed?.errors.name}
              />
              <button
                type="submit"
                class={buttonClass}
                aria-label={`Save ${LOCALE_LABELS[l]} group name`}
              >
                Save
              </button>
            </form>
          );
        })}
        <ul class="grid gap-2">
          {group.skills.map((skill) => (
            <li class="flex flex-wrap items-center gap-2">
              <form method="POST" action={actions.admin.skills.saveSkill} class="flex flex-1 gap-2">
                <input type="hidden" name="id" value={skill.id}>
                <input
                  name="name"
                  value={skill.name}
                  class={inputClass}
                  aria-label={`Skill name ${skill.name}`}
                >
                <button type="submit" class={buttonClass}>
                  Rename
                </button>
              </form>
              {rowError(skill.id) && (
                <p role="alert" class="w-full text-sm text-red-700">
                  {rowError(skill.id)}
                </p>
              )}
              <MoveButtons
                action={actions.admin.skills.moveSkill}
                id={skill.id}
                name={skill.name}
              />
              <form method="POST" action={actions.admin.skills.removeSkill}>
                <input type="hidden" name="id" value={skill.id}>
                <button type="submit" class={buttonClass} aria-label={`Remove ${skill.name}`}>
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form
          method="POST"
          action={actions.admin.skills.addSkill}
          class="flex flex-wrap items-end gap-2"
        >
          <input type="hidden" name="id" value={group.id}>
          <TextField
            name="name"
            id={`add-${group.id}`}
            label="Add a skill"
            value={
              failures.addSkill?.values.id === String(group.id) ? failures.addSkill.values.name : ""
            }
            error={
              failures.addSkill?.values.id === String(group.id)
                ? failures.addSkill.errors.name
                : undefined
            }
          />
          <button type="submit" class={buttonClass}>
            Add skill
          </button>
        </form>
        <DeleteConfirm
          action={actions.admin.skills.removeGroup}
          label="Delete group"
          warning="This deletes the group and all its skills."
          fields={{ id: group.id }}
        />
      </li>
    ))}
  </ul>
  <h2 class="mb-3 text-xl font-semibold">Add a group</h2>
  <form method="POST" action={actions.admin.skills.createGroup} class="grid max-w-md gap-3">
    <TextField
      name="name"
      id="new-group"
      label="Group name (English)"
      value={failures.createGroup?.values.name}
      error={failures.createGroup?.errors.name}
      required
    />
    <div><button type="submit" class={primaryClass}>Add group</button></div>
  </form>
</AdminLayout>
```

`src/actions/index.ts`: import `skills` from `./admin/skills` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience, skills }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/skills.ts src/actions src/pages/admin/skills.astro test/admin/skills.test.ts
git commit -m "feat(admin): skill groups and skills with translations and ordering"
```

### Task 4.6: Résumé (per-language title, description and PDF)

**Files:**

- Create: `src/lib/server/content/admin/resume.ts`, `src/actions/admin/resume.ts`, `src/pages/admin/resume.astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/resume.test.ts`

**Interfaces:**

- Consumes: `storeUpload`, `presenceStatuses`, `localeField`, `requiredText`, `optionalText` (Task 4.1); `resume`, `resumeTranslations`; `getResume` (Phase 2).
- Produces: `getAdminResume(db)`, `saveResumeTranslation(deps, fd)` (fields `locale`, `title`, `description`, file `pdf`), `removeResumePdf(deps, fd)` (field `locale`); actions `actions.admin.resume.{saveTranslation,removePdf}`; page `/admin/resume?locale=`.

- [ ] **Step 1: Write the failing test.** A PDF is stored under a content key; saving without a file keeps the current one; removing clears one language only.

<!-- prettier-ignore -->
```ts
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
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/resume.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/resume'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/resume.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { asc, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { resume, resumeTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  localeField,
  optionalText,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
  storeUpload,
} from "./shared";

export interface AdminResumeTranslation {
  locale: Locale;
  title: string;
  description: string;
  pdfKey: string | null;
}

export interface AdminResume {
  translations: AdminResumeTranslation[];
  statuses: Record<Locale, PresenceStatus>;
}

export async function getAdminResume(db: Db): Promise<AdminResume> {
  const translations = await db
    .select({
      locale: resumeTranslations.locale,
      title: resumeTranslations.title,
      description: resumeTranslations.description,
      pdfKey: resumeTranslations.pdfKey,
    })
    .from(resumeTranslations)
    .where(eq(resumeTranslations.resumeId, 1))
    .orderBy(asc(resumeTranslations.id));
  return { translations, statuses: presenceStatuses(translations.map((t) => t.locale)) };
}

const translationSchema = z.object({
  locale: localeField,
  title: requiredText("a title", 120),
  description: optionalText(500),
});

/** Title, description and optional PDF for one locale. No new file keeps the current PDF. */
export async function saveResumeTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { locale, title, description } = parsed.data;
  const upload = await storeUpload(storage, fd.get("pdf"), "pdf");
  if (!upload.ok) return fail(fd, { pdf: upload.error });
  const set =
    upload.key === null ? { title, description } : { title, description, pdfKey: upload.key };
  await db.batch([
    db.insert(resume).values({ id: 1, updatedAt: now }).onConflictDoNothing(),
    db
      .insert(resumeTranslations)
      .values({ resumeId: 1, locale, title, description, pdfKey: upload.key })
      .onConflictDoUpdate({
        target: [resumeTranslations.resumeId, resumeTranslations.locale],
        set,
      }),
    db.update(resume).set({ updatedAt: now }).where(eq(resume.id, 1)),
  ]);
  return { ok: true };
}

const removePdfSchema = z.object({ locale: localeField });

/** Clears the locale's PDF link; the stored file stays (content-addressed keys may be shared). */
export async function removeResumePdf(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removePdfSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  await db.batch([
    db
      .update(resumeTranslations)
      .set({ pdfKey: null })
      .where(eq(resumeTranslations.locale, parsed.data.locale)),
    db.update(resume).set({ updatedAt: now }).where(eq(resume.id, 1)),
  ]);
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/resume.test.ts
```

Expected: `Tests  3 passed (3)` for `resume.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/resume.ts`:

<!-- prettier-ignore -->
```ts
import { removeResumePdf, saveResumeTranslation } from "../../lib/server/content/admin/resume";
import { adminForm } from "./_form";

export const resume = {
  saveTranslation: adminForm(saveResumeTranslation),
  removePdf: adminForm(removeResumePdf),
};
```

`src/pages/admin/resume.astro` (the PDF link only appears once that language has a saved PDF, matching the spec's rule that a locale's PDF is linked only when its résumé translation exists):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import FormMessage from "../../components/admin/FormMessage.astro";
import LocaleTabs from "../../components/admin/LocaleTabs.astro";
import PageHeader from "../../components/admin/PageHeader.astro";
import TextArea from "../../components/admin/TextArea.astro";
import TextField from "../../components/admin/TextField.astro";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { actionUrl, afterSave, formErrors, wasOk } from "../../lib/admin/form-state";
import { buttonClass, primaryClass } from "../../lib/admin/ui";
import { isLocale } from "../../lib/i18n/locales";
import { getAdminResume } from "../../lib/server/content/admin/resume";
import { getDb } from "../../lib/server/context";

const wanted = Astro.url.searchParams.get("locale");
const locale = isLocale(wanted) ? wanted : "en";
const save = Astro.getActionResult(actions.admin.resume.saveTranslation);
const removePdf = Astro.getActionResult(actions.admin.resume.removePdf);
if (wasOk(save) || wasOk(removePdf)) return Astro.redirect(afterSave(Astro.url));

const resume = await getAdminResume(getDb());
const saveFailed = formErrors(save);
const removeFailed = formErrors(removePdf);
const saved = Astro.url.searchParams.get("saved") === "1";
const current = resume.translations.find((t) => t.locale === locale) ?? null;
const sv = saveFailed?.values;
---

<AdminLayout title="Résumé">
  <PageHeader title="Résumé" />
  <FormMessage error={removeFailed?.errors.form} saved={saved} />
  <div class="grid gap-4">
    <LocaleTabs path="/admin/resume" current={locale} statuses={resume.statuses} />
    <form
      method="POST"
      action={actionUrl(actions.admin.resume.saveTranslation, { locale })}
      enctype="multipart/form-data"
      class="grid gap-4"
    >
      <input type="hidden" name="locale" value={locale}>
      <FormMessage error={saveFailed?.errors.form} />
      <TextField
        name="title"
        label="Title"
        value={sv?.title ?? current?.title ?? ""}
        error={saveFailed?.errors.title}
        required
      />
      <TextArea
        name="description"
        label="Short description"
        value={sv?.description ?? current?.description ?? ""}
        error={saveFailed?.errors.description}
        rows={3}
      />
      <div class="grid gap-1">
        <label for="pdf" class="font-medium">PDF (up to 10 MB)</label>
        <input id="pdf" name="pdf" type="file" accept="application/pdf">
        {saveFailed?.errors.pdf && <p class="text-sm text-red-700">{saveFailed.errors.pdf}</p>}
        {current?.pdfKey && (
          <p class="text-sm">
            Current file:{" "}
            <a href={`/media/${current.pdfKey}`} class="underline">
              open PDF
            </a>
            . Choosing a new file replaces it.
          </p>
        )}
      </div>
      <div>
        <button type="submit" class={primaryClass}>Save {locale.toUpperCase()} résumé</button>
      </div>
    </form>
    {current?.pdfKey && (
      <form method="POST" action={actionUrl(actions.admin.resume.removePdf, { locale })}>
        <input type="hidden" name="locale" value={locale}>
        <button type="submit" class={buttonClass}>
          Remove the {locale.toUpperCase()} PDF
        </button>
      </form>
    )}
  </div>
</AdminLayout>
```

`src/actions/index.ts`: import `resume` from `./admin/resume` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience, skills, resume }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/resume.ts src/actions src/pages/admin/resume.astro test/admin/resume.test.ts
git commit -m "feat(admin): resume title, description and PDF per language"
```

### Task 4.7: Tags (create with an English name, translations, delete)

**Files:**

- Create: `src/lib/server/content/admin/tags.ts`, `src/actions/admin/tags.ts`, `src/pages/admin/tags.astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/tags.test.ts`

**Interfaces:**

- Consumes: `presenceStatuses`, `LANGUAGE_NAMES` (Task 4.1); `slugify`, `uniqueSlug`; `tags`, `tagTranslations`, `projectTags`, `postTags`; `makePost` fixture.
- Produces: `listAdminTags(db)` (with usage counts), `listTagChoices(db)` (`{ id, name }[]` for the pickers in Tasks 4.8–4.9), `createTag`, `saveTagTranslation`, `removeTag`; actions `actions.admin.tags.{create,saveTranslation,remove}`; page `/admin/tags`.

- [ ] **Step 1: Write the failing test.** Tags are listed A to Z by English name; a name that clashes in a language is a field error; re-saving an unchanged name keeps its slug.

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  createTag,
  listAdminTags,
  listTagChoices,
  removeTag,
  saveTagTranslation,
} from "../../src/lib/server/content/admin/tags";
import { makePost } from "../helpers/db";
import { adminDeps, form } from "./helpers";

describe("admin tags", () => {
  test("create makes an English tag; names that slugify the same get numbered slugs, listed A to Z", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Design" }));
    await createTag(deps, form({ name: "design" }));
    const tags = await listAdminTags(deps.db);
    expect(tags).toHaveLength(2);
    expect(await listTagChoices(deps.db)).toEqual([
      { id: 2, name: "design" },
      { id: 1, name: "Design" },
    ]);
  });

  test("a translation sets the name and slug for that locale; a clash is rejected", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Web" }));
    await createTag(deps, form({ name: "Mobile" }));
    expect(
      await saveTagTranslation(deps, form({ id: "1", locale: "vi", name: "Nền tảng web" })),
    ).toEqual({ ok: true });
    expect(
      await saveTagTranslation(deps, form({ id: "2", locale: "vi", name: "nền tảng WEB" })),
    ).toMatchObject({
      ok: false,
      errors: { name: "Another tag in Vietnamese already uses this name." },
    });
    const web = (await listAdminTags(deps.db)).find((t) => t.id === 1);
    expect(web?.names).toEqual({ en: "Web", vi: "Nền tảng web" });
  });

  test("saving an unchanged English name keeps the stored slug", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Design" }));
    await createTag(deps, form({ name: "Design" }));
    expect(await saveTagTranslation(deps, form({ id: "2", locale: "en", name: "Design" }))).toEqual(
      { ok: true },
    );
    expect((await listAdminTags(deps.db)).find((t) => t.id === 2)?.names.en).toBe("Design");
    expect(
      await saveTagTranslation(deps, form({ id: "2", locale: "en", name: "Design 2" })),
    ).toEqual({ ok: true });
  });

  test("an empty name keeps the input", async () => {
    const deps = await adminDeps();
    expect(await createTag(deps, form({ name: "" }))).toEqual({
      ok: false,
      errors: { name: "Enter a tag name." },
      values: { name: "" },
    });
  });

  test("the list counts usage and delete removes the links", async () => {
    const deps = await adminDeps();
    await createTag(deps, form({ name: "Web" }));
    await makePost(deps.db, { translations: [{ locale: "en", title: "P" }], tagIds: [1] });
    expect((await listAdminTags(deps.db))[0]).toMatchObject({ postCount: 1, projectCount: 0 });
    await removeTag(deps, form({ id: "1" }));
    expect(await listAdminTags(deps.db)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/tags.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/tags'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/tags.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { slugify, uniqueSlug } from "../../../content/slug";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { postTags, projectTags, tags, tagTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import {
  type AdminDeps,
  fail,
  idField,
  LANGUAGE_NAMES,
  localeField,
  MISSING_RECORD,
  type PresenceStatus,
  presenceStatuses,
  requiredText,
} from "./shared";

export interface AdminTag {
  id: number;
  names: Partial<Record<Locale, string>>;
  statuses: Record<Locale, PresenceStatus>;
  projectCount: number;
  postCount: number;
}

/** Every tag, ordered by English name, with how many projects and posts use it. */
export async function listAdminTags(db: Db): Promise<AdminTag[]> {
  const rows = await db.select().from(tags).orderBy(asc(tags.id));
  const names = await db.select().from(tagTranslations);
  const projectUse = await db
    .select({ tagId: projectTags.tagId, n: sql<number>`count(*)` })
    .from(projectTags)
    .groupBy(projectTags.tagId);
  const postUse = await db
    .select({ tagId: postTags.tagId, n: sql<number>`count(*)` })
    .from(postTags)
    .groupBy(postTags.tagId);
  const list = rows.map((tag) => {
    const own = names.filter((n) => n.tagId === tag.id);
    return {
      id: tag.id,
      names: Object.fromEntries(own.map((n) => [n.locale, n.name])) as Partial<
        Record<Locale, string>
      >,
      statuses: presenceStatuses(own.map((n) => n.locale)),
      projectCount: projectUse.find((u) => u.tagId === tag.id)?.n ?? 0,
      postCount: postUse.find((u) => u.tagId === tag.id)?.n ?? 0,
    };
  });
  return list.sort((a, b) => (a.names.en ?? "").localeCompare(b.names.en ?? ""));
}

/** Tags for pickers: id plus the English name (every tag has one). */
export async function listTagChoices(db: Db): Promise<{ id: number; name: string }[]> {
  const rows = await listAdminTags(db);
  return rows.map((t) => ({ id: t.id, name: t.names.en ?? `Tag ${t.id}` }));
}

function slugTaken(db: Db, locale: Locale, exceptTagId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(tagTranslations.locale, locale),
      eq(tagTranslations.slug, slug),
      exceptTagId === null ? undefined : ne(tagTranslations.tagId, exceptTagId),
    );
    const rows = await db.select({ id: tagTranslations.id }).from(tagTranslations).where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ name: requiredText("a tag name", 40) });

/** New tag named in English; the slug comes from the name. */
export async function createTag(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const slug = await uniqueSlug(slugify(parsed.data.name), slugTaken(db, "en", null));
  await db.batch([
    db.insert(tags).values({ createdAt: now }),
    db.insert(tagTranslations).values({
      tagId: sql`last_insert_rowid()`,
      locale: "en",
      name: parsed.data.name,
      slug,
    }),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  name: requiredText("a tag name", 40),
});

/** Names the tag in one locale. The slug follows the name; a clash in that locale is an error. */
export async function saveTagTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const { id, locale, name } = parsed.data;
  const [tag] = await db.select({ id: tags.id }).from(tags).where(eq(tags.id, id));
  if (!tag) return fail(fd, { form: MISSING_RECORD });
  const [stored] = await db
    .select({ name: tagTranslations.name, slug: tagTranslations.slug })
    .from(tagTranslations)
    .where(and(eq(tagTranslations.tagId, id), eq(tagTranslations.locale, locale)));
  // Re-saving an unchanged name keeps its slug (an auto-numbered "design-2" would otherwise clash).
  const unchanged = stored !== undefined && stored.name === name;
  const slug = unchanged ? stored.slug : slugify(name);
  if (!unchanged && (await slugTaken(db, locale, id)(slug))) {
    return fail(fd, {
      name: `Another tag in ${LANGUAGE_NAMES[locale]} already uses this name.`,
    });
  }
  await db
    .insert(tagTranslations)
    .values({ tagId: id, locale, name, slug })
    .onConflictDoUpdate({
      target: [tagTranslations.tagId, tagTranslations.locale],
      set: { name, slug },
    });
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the tag; links from projects and posts go with it (cascade). */
export async function removeTag(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(tags).where(eq(tags.id, parsed.data.id));
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/tags.test.ts
```

Expected: `Tests  5 passed (5)` for `tags.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/tags.ts`:

<!-- prettier-ignore -->
```ts
import { createTag, removeTag, saveTagTranslation } from "../../lib/server/content/admin/tags";
import { adminForm } from "./_form";

export const tags = {
  create: adminForm(createTag),
  saveTranslation: adminForm(saveTagTranslation),
  remove: adminForm(removeTag),
};
```

`src/pages/admin/tags.astro` (one small form per language per tag; the shared `TextField` takes an `id` so field ids stay unique):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../components/admin/FormMessage.astro";
import PageHeader from "../../components/admin/PageHeader.astro";
import TextField from "../../components/admin/TextField.astro";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { afterSave, formErrors, wasOk } from "../../lib/admin/form-state";
import { buttonClass, primaryClass } from "../../lib/admin/ui";
import { LOCALE_LABELS, LOCALES } from "../../lib/i18n/locales";
import { listAdminTags } from "../../lib/server/content/admin/tags";
import { getDb } from "../../lib/server/context";

const create = Astro.getActionResult(actions.admin.tags.create);
const translate = Astro.getActionResult(actions.admin.tags.saveTranslation);
const remove = Astro.getActionResult(actions.admin.tags.remove);
for (const ok of [create, translate, remove]) {
  if (wasOk(ok)) return Astro.redirect(afterSave(Astro.url));
}
const createFailed = formErrors(create);
const translateFailed = formErrors(translate);
const removeFailed = formErrors(remove);
const tags = await listAdminTags(getDb());
const saved = Astro.url.searchParams.get("saved") === "1";
---

<AdminLayout title="Tags">
  <PageHeader title="Tags" />
  <FormMessage error={removeFailed?.errors.form ?? translateFailed?.errors.form} saved={saved} />
  <form method="POST" action={actions.admin.tags.create} class="mb-6 grid max-w-md gap-3">
    <FormMessage error={createFailed?.errors.form} />
    <TextField
      name="name"
      label="New tag (English name)"
      value={createFailed?.values.name}
      error={createFailed?.errors.name}
      required
      maxlength={40}
    />
    <div><button type="submit" class={primaryClass}>Create tag</button></div>
  </form>
  {tags.length === 0 && <p class="text-neutral-600">No tags yet.</p>}
  <ul class="grid gap-4">
    {tags.map((tag) => (
      <li class="grid gap-3 rounded border border-neutral-300 p-3">
        <h2 class="font-semibold">
          {tag.names.en}{" "}
          <span class="text-sm font-normal text-neutral-600">
            {tag.projectCount} projects, {tag.postCount} posts
          </span>
        </h2>
        {LOCALES.map((l) => {
          const failed =
            translateFailed?.values.id === String(tag.id) && translateFailed.values.locale === l
              ? translateFailed
              : null;
          return (
            <form
              method="POST"
              action={actions.admin.tags.saveTranslation}
              class="grid items-end gap-2 sm:grid-cols-[1fr_auto]"
            >
              <input type="hidden" name="id" value={tag.id}>
              <input type="hidden" name="locale" value={l}>
              <TextField
                name="name"
                id={`name-${tag.id}-${l}`}
                label={LOCALE_LABELS[l]}
                value={failed?.values.name ?? tag.names[l] ?? ""}
                error={failed?.errors.name}
              />
              <button
                type="submit"
                class={buttonClass}
                aria-label={`Save ${LOCALE_LABELS[l]} name`}
              >
                Save
              </button>
            </form>
          );
        })}
        <DeleteConfirm
          action={actions.admin.tags.remove}
          label="Delete tag"
          warning="The tag is removed from every project and post."
          fields={{ id: tag.id }}
        />
      </li>
    ))}
  </ul>
</AdminLayout>
```

`src/actions/index.ts`: import `tags` from `./admin/tags` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience, skills, resume, tags }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/tags.ts src/actions src/pages/admin/tags.astro test/admin/tags.test.ts
git commit -m "feat(admin): tags with per-language names"
```

### Task 4.8: Projects (list, create, edit, translations with intents, tags, cover, gallery, featured position, delete)

**Files:**

- Create: `src/lib/server/content/admin/projects.ts`, `src/actions/admin/projects.ts`, `src/pages/admin/projects/index.astro`, `src/pages/admin/projects/new.astro`, `src/pages/admin/projects/[id].astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/projects.test.ts`

**Interfaces:**

- Consumes: `prepareTranslation` (the shared translation save path), `storeUpload`, `existingTagIds`, `idList`, `moveByPosition`'s helpers `neighbor`/`swapPositions`, `publishableStatuses`, field schemas (Task 4.1); `PublishableForm`, `PublishableList`, `LocaleTabs`, `ImageField`, `TagPicker`, `MoveButtons`, `DeleteConfirm`, `NewRecordForm` (Tasks 4.1–4.2); `listTagChoices` (Task 4.7); `makeProject`, `makeTag`, `days` fixtures.
- Produces: `listAdminProjects(db, now)` (featured first, then newest change; each row has `statuses`), `getAdminProject(db, id, now)`, `createProject`, `saveProject` (fields `role`, `startedOn`, `endedOn`, `liveUrl`, `sourceUrl`, `featuredPosition`, `removeCover`, file `cover`, repeated `tagIds`), `saveProjectTranslation` (fields `id`, `locale`, `title`, `slug`, `summary`, `bodyMd`, `intent`, `scheduledAt`, `confirmSlugChange`), `removeProjectTranslation`, `addProjectImage` (file `image`, `alt`), `saveProjectImage`, `moveProjectImage`, `removeProjectImage`, `removeProject`; actions `actions.admin.projects.{create,save,saveTranslation,removeTranslation,addImage,saveImage,moveImage,removeImage,remove}`; pages `/admin/projects`, `/admin/projects/new`, `/admin/projects/[id]?locale=`.

- [ ] **Step 1: Write the failing test.** Create makes an English draft; the English-first rule and the slug rules are exercised through the shared helper.

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  addProjectImage,
  createProject,
  getAdminProject,
  listAdminProjects,
  moveProjectImage,
  removeProject,
  removeProjectImage,
  removeProjectTranslation,
  saveProject,
  saveProjectImage,
  saveProjectTranslation,
} from "../../src/lib/server/content/admin/projects";
import { projectImages } from "../../src/lib/server/db/schema";
import { days, makeProject, makeTag, T0 } from "../helpers/db";
import { adminDeps, form, pdfFile, pngFile } from "./helpers";

const shared = (id: number, fields: Record<string, string | string[] | File> = {}) =>
  form({ id: String(id), ...fields });

describe("admin projects", () => {
  test("create makes an English draft with a slug from the title", async () => {
    const deps = await adminDeps();
    expect(await createProject(deps, form({ title: "Hệ thống đặt vé" }))).toEqual({
      ok: true,
      data: { id: 1 },
    });
    const project = await getAdminProject(deps.db, 1, T0);
    expect(project?.translations).toMatchObject([
      { locale: "en", slug: "he-thong-dat-ve", state: "draft" },
    ]);
  });

  test("save validates links, dates and featured position and keeps the input", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    const result = await saveProject(
      deps,
      shared(id, {
        liveUrl: "javascript:alert(1)",
        startedOn: "2024-13",
        featuredPosition: "first",
        role: "Lead",
      }),
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        liveUrl: "Enter a full URL starting with http:// or https://.",
        startedOn: "Use YYYY-MM or YYYY-MM-DD.",
        featuredPosition: "Use a whole number, or leave blank.",
      },
      values: {
        id: String(id),
        liveUrl: "javascript:alert(1)",
        startedOn: "2024-13",
        featuredPosition: "first",
        role: "Lead",
      },
    });
  });

  test("an end date before the start date is rejected", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(
      await saveProject(deps, shared(id, { startedOn: "2025-05", endedOn: "2024-01" })),
    ).toMatchObject({ ok: false, errors: { endedOn: "End date must be after the start date." } });
  });

  test("save stores fields, cover, featured position and tags", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "Svelte" }]);
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    const result = await saveProject(
      deps,
      shared(id, {
        role: "Lead engineer",
        startedOn: "2024-02",
        endedOn: "",
        liveUrl: "https://example.com",
        sourceUrl: "",
        featuredPosition: "1",
        cover: pngFile(),
        tagIds: [String(tag)],
      }),
    );
    expect(result).toEqual({ ok: true });
    expect(await getAdminProject(deps.db, id, T0)).toMatchObject({
      role: "Lead engineer",
      startedOn: "2024-02",
      endedOn: null,
      liveUrl: "https://example.com",
      sourceUrl: null,
      featuredPosition: 1,
      coverKey: expect.stringMatching(/^[a-f0-9]{32}\.png$/),
      tagIds: [tag],
    });
  });

  test("featured projects list first", async () => {
    const deps = await adminDeps();
    await makeProject(deps.db, { translations: [{ locale: "en", title: "Plain" }] });
    await makeProject(deps.db, {
      featuredPosition: 2,
      translations: [{ locale: "en", title: "Second" }],
    });
    await makeProject(deps.db, {
      featuredPosition: 1,
      translations: [{ locale: "en", title: "First" }],
    });
    expect((await listAdminProjects(deps.db, T0)).map((p) => p.title)).toEqual([
      "First",
      "Second",
      "Plain",
    ]);
  });

  test("translations follow the English-first rule", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [
        { locale: "en", title: "P", state: "published", publishedAt: days(-3) },
        { locale: "vi", title: "Dự án", state: "published", publishedAt: days(-1) },
      ],
    });
    expect(
      await saveProjectTranslation(
        deps,
        form({ id: String(id), locale: "en", title: "P", intent: "unpublish" }),
      ),
    ).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: vi" },
    });
    expect(
      await saveProjectTranslation(
        deps,
        form({
          id: String(id),
          locale: "fr",
          title: "Projet",
          summary: "Résumé",
          intent: "publish",
        }),
      ),
    ).toEqual({ ok: true });
    expect((await getAdminProject(deps.db, id, T0))?.statuses).toEqual({
      en: "published",
      fr: "published",
      vi: "published",
    });
  });

  test("English cannot be removed alone", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(
      await removeProjectTranslation(deps, form({ id: String(id), locale: "en" })),
    ).toMatchObject({
      ok: false,
      errors: { form: "English is required. Delete the whole project instead." },
    });
  });

  test("gallery images append, reorder, change alt text and remove", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    await addProjectImage(deps, shared(id, { image: pngFile("a.png", 1), alt: "First" }));
    await addProjectImage(deps, shared(id, { image: pngFile("b.png", 2), alt: "Second" }));
    let images = (await getAdminProject(deps.db, id, T0))?.images ?? [];
    expect(images.map((i) => [i.alt, i.position])).toEqual([
      ["First", 0],
      ["Second", 1],
    ]);
    expect(images[0].key).not.toBe(images[1].key);

    await moveProjectImage(deps, form({ imageId: String(images[1].id), direction: "up" }));
    await moveProjectImage(deps, form({ imageId: String(images[1].id), direction: "up" }));
    await saveProjectImage(deps, form({ imageId: String(images[0].id), alt: "Renamed" }));
    images = (await getAdminProject(deps.db, id, T0))?.images ?? [];
    expect(images.map((i) => i.alt)).toEqual(["Second", "Renamed"]);

    await removeProjectImage(deps, form({ imageId: String(images[0].id) }));
    expect((await getAdminProject(deps.db, id, T0))?.images.map((i) => i.alt)).toEqual(["Renamed"]);
  });

  test("a gallery upload without a file, or with a PDF, is a field error", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, { translations: [{ locale: "en", title: "P" }] });
    expect(await addProjectImage(deps, shared(id, { alt: "x" }))).toMatchObject({
      ok: false,
      errors: { image: "Choose a file to upload." },
      values: { alt: "x" },
    });
    expect(await addProjectImage(deps, shared(id, { image: pdfFile() }))).toMatchObject({
      ok: false,
      errors: { image: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect(await deps.db.select().from(projectImages)).toEqual([]);
  });

  test("remove deletes the project and its images", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [{ locale: "en", title: "P" }],
      images: [{ key: `${"b".repeat(32)}.png` }],
    });
    expect(await removeProject(deps, form({ id: String(id) }))).toEqual({ ok: true });
    expect(await getAdminProject(deps.db, id, T0)).toBeNull();
    expect(await deps.db.select().from(projectImages)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/projects.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/projects'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/projects.ts` (the translation save is `prepareTranslation` from Task 4.1 plus one `onConflictDoUpdate` batch):

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { and, asc, desc, eq, max, ne, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { projectImages, projects, projectTags, projectTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { prepareTranslation } from "./publishable";
import {
  type AdminDeps,
  checkbox,
  directionField,
  existingTagIds,
  fail,
  idField,
  idList,
  intentField,
  localeField,
  MISSING_RECORD,
  neighbor,
  optionalCalendarDate,
  optionalText,
  optionalUrl,
  publishableStatuses,
  requiredText,
  storeUpload,
  swapPositions,
  type TranslationStatus,
} from "./shared";

export interface AdminProjectRow {
  id: number;
  title: string;
  featuredPosition: number | null;
  statuses: Record<Locale, TranslationStatus>;
  updatedAt: Date;
}

export interface AdminProjectTranslation {
  locale: Locale;
  title: string;
  slug: string;
  summary: string;
  bodyMd: string;
  bodyHtml: string;
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface AdminProject {
  id: number;
  role: string | null;
  startedOn: string | null;
  endedOn: string | null;
  liveUrl: string | null;
  sourceUrl: string | null;
  featuredPosition: number | null;
  coverKey: string | null;
  tagIds: number[];
  images: { id: number; key: string; alt: string; position: number }[];
  translations: AdminProjectTranslation[];
  statuses: Record<Locale, TranslationStatus>;
}

const translationColumns = {
  locale: projectTranslations.locale,
  title: projectTranslations.title,
  slug: projectTranslations.slug,
  summary: projectTranslations.summary,
  bodyMd: projectTranslations.bodyMd,
  bodyHtml: projectTranslations.bodyHtml,
  state: projectTranslations.state,
  scheduledAt: projectTranslations.scheduledAt,
  publishedAt: projectTranslations.publishedAt,
  updatedAt: projectTranslations.updatedAt,
};

/** Featured first (by position), then most recently changed. */
export async function listAdminProjects(db: Db, now: Date): Promise<AdminProjectRow[]> {
  const rows = await db
    .select()
    .from(projects)
    .orderBy(
      sql`${projects.featuredPosition} is null`,
      asc(projects.featuredPosition),
      desc(projects.updatedAt),
      desc(projects.id),
    );
  const translations = await db
    .select({ projectId: projectTranslations.projectId, ...translationColumns })
    .from(projectTranslations);
  return rows.map((project) => {
    const own = translations.filter((t) => t.projectId === project.id);
    return {
      id: project.id,
      title: own.find((t) => t.locale === "en")?.title ?? "(untitled)",
      featuredPosition: project.featuredPosition,
      statuses: publishableStatuses(own, now),
      updatedAt: project.updatedAt,
    };
  });
}

export async function getAdminProject(db: Db, id: number, now: Date): Promise<AdminProject | null> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) return null;
  const translations = await db
    .select(translationColumns)
    .from(projectTranslations)
    .where(eq(projectTranslations.projectId, id))
    .orderBy(asc(projectTranslations.id));
  const tagRows = await db
    .select({ tagId: projectTags.tagId })
    .from(projectTags)
    .where(eq(projectTags.projectId, id));
  const images = await db
    .select({
      id: projectImages.id,
      key: projectImages.key,
      alt: projectImages.alt,
      position: projectImages.position,
    })
    .from(projectImages)
    .where(eq(projectImages.projectId, id))
    .orderBy(asc(projectImages.position), asc(projectImages.id));
  return {
    id: project.id,
    role: project.role,
    startedOn: project.startedOn,
    endedOn: project.endedOn,
    liveUrl: project.liveUrl,
    sourceUrl: project.sourceUrl,
    featuredPosition: project.featuredPosition,
    coverKey: project.coverKey,
    tagIds: tagRows.map((r) => r.tagId),
    images,
    translations,
    statuses: publishableStatuses(translations, now),
  };
}

function slugTaken(db: Db, locale: Locale, exceptProjectId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(projectTranslations.locale, locale),
      eq(projectTranslations.slug, slug),
      exceptProjectId === null ? undefined : ne(projectTranslations.projectId, exceptProjectId),
    );
    const rows = await db
      .select({ id: projectTranslations.id })
      .from(projectTranslations)
      .where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ title: requiredText("a title", 200) });

/** New project with an English draft; the slug comes from the title. */
export async function createProject(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ id: number }>> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const translation = await prepareTranslation({
    existing: [],
    input: {
      locale: "en",
      title: parsed.data.title,
      slug: "",
      bodyMd: "",
      intent: "draft",
      scheduledAt: "",
      confirmSlugChange: false,
    },
    isTaken: slugTaken(db, "en", null),
    noun: "project",
    now,
  });
  if (!translation.ok) return fail(fd, translation.errors);
  const [created] = await db.batch([
    db.insert(projects).values({ createdAt: now, updatedAt: now }).returning({ id: projects.id }),
    db.insert(projectTranslations).values({
      projectId: sql`last_insert_rowid()`,
      locale: "en",
      title: parsed.data.title,
      slug: translation.slug,
      state: "draft",
      updatedAt: now,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const featuredField = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || /^\d{1,3}$/.test(v), "Use a whole number, or leave blank.")
  .transform((v) => (v === "" ? null : Number(v)));

const saveSchema = z
  .object({
    id: idField,
    role: optionalText(120),
    startedOn: optionalCalendarDate,
    endedOn: optionalCalendarDate,
    liveUrl: optionalUrl,
    sourceUrl: optionalUrl,
    featuredPosition: featuredField,
    removeCover: checkbox,
  })
  .refine((v) => v.endedOn === "" || v.startedOn === "" || v.endedOn >= v.startedOn, {
    path: ["endedOn"],
    message: "End date must be after the start date.",
  });

/** Shared fields: role, dates, links, featured position, cover and tags. */
export async function saveProject(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const input = parsed.data;
  const [project] = await db.select().from(projects).where(eq(projects.id, input.id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const upload = await storeUpload(storage, fd.get("cover"), "image");
  if (!upload.ok) return fail(fd, { cover: upload.error });
  const tagIds = await existingTagIds(db, idList(fd, "tagIds"));
  await db.batch([
    db
      .update(projects)
      .set({
        role: input.role || null,
        startedOn: input.startedOn || null,
        endedOn: input.endedOn || null,
        liveUrl: input.liveUrl || null,
        sourceUrl: input.sourceUrl || null,
        featuredPosition: input.featuredPosition,
        coverKey: upload.key ?? (input.removeCover ? null : project.coverKey),
        updatedAt: now,
      })
      .where(eq(projects.id, input.id)),
    db.delete(projectTags).where(eq(projectTags.projectId, input.id)),
    ...tagIds.map((tagId) => db.insert(projectTags).values({ projectId: input.id, tagId })),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  title: requiredText("a title", 200),
  slug: optionalText(120),
  summary: optionalText(500),
  bodyMd: optionalText(200_000),
  intent: intentField,
  scheduledAt: optionalText(40),
  confirmSlugChange: checkbox,
});

/** Creates or updates one translation, applying the intent and the English-first rule. */
export async function saveProjectTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const input = parsed.data;
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, input.id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const existing = await db
    .select(translationColumns)
    .from(projectTranslations)
    .where(eq(projectTranslations.projectId, input.id));
  const prepared = await prepareTranslation({
    existing,
    input,
    isTaken: slugTaken(db, input.locale, input.id),
    noun: "project",
    now,
  });
  if (!prepared.ok) return fail(fd, prepared.errors);
  const columns = {
    title: input.title,
    slug: prepared.slug,
    summary: input.summary,
    bodyMd: input.bodyMd,
    bodyHtml: prepared.bodyHtml,
    state: prepared.state,
    scheduledAt: prepared.scheduledAt,
    publishedAt: prepared.publishedAt,
    updatedAt: now,
  };
  await db.batch([
    db
      .insert(projectTranslations)
      .values({ projectId: input.id, locale: input.locale, ...columns })
      .onConflictDoUpdate({
        target: [projectTranslations.projectId, projectTranslations.locale],
        set: columns,
      }),
    db.update(projects).set({ updatedAt: now }).where(eq(projects.id, input.id)),
  ]);
  return { ok: true };
}

const removeTranslationSchema = z.object({ id: idField, locale: localeField });

/** Deletes a French or Vietnamese translation. English goes only with the whole project. */
export async function removeProjectTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, locale } = parsed.data;
  if (locale === "en") {
    return fail(fd, { form: "English is required. Delete the whole project instead." });
  }
  await deps.db.batch([
    deps.db
      .delete(projectTranslations)
      .where(and(eq(projectTranslations.projectId, id), eq(projectTranslations.locale, locale))),
    deps.db.update(projects).set({ updatedAt: deps.now }).where(eq(projects.id, id)),
  ]);
  return { ok: true };
}

const addImageSchema = z.object({ id: idField, alt: optionalText(300) });

/** Appends a gallery image (validated upload) at the end. */
export async function addProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(addImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { id, alt } = parsed.data;
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, id));
  if (!project) return fail(fd, { form: MISSING_RECORD });
  const entry = fd.get("image");
  if (!(entry instanceof File) || entry.size === 0) {
    return fail(fd, { image: "Choose a file to upload." });
  }
  const upload = await storeUpload(storage, entry, "image");
  if (!upload.ok) return fail(fd, { image: upload.error });
  const [last] = await db
    .select({ position: max(projectImages.position) })
    .from(projectImages)
    .where(eq(projectImages.projectId, id));
  await db.batch([
    db.insert(projectImages).values({
      projectId: id,
      key: upload.key ?? "",
      alt,
      position: (last?.position ?? -1) + 1,
    }),
    db.update(projects).set({ updatedAt: now }).where(eq(projects.id, id)),
  ]);
  return { ok: true };
}

const saveImageSchema = z.object({ imageId: idField, alt: optionalText(300) });

export async function saveProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const updated = await deps.db
    .update(projectImages)
    .set({ alt: parsed.data.alt })
    .where(eq(projectImages.id, parsed.data.imageId))
    .returning({ id: projectImages.id });
  return updated.length > 0 ? { ok: true } : fail(fd, { form: MISSING_RECORD });
}

const moveImageSchema = z.object({ imageId: idField, direction: directionField });

/** Swaps the image with its neighbour; a move past either end is a no-op. */
export async function moveProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(moveImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db } = deps;
  const [image] = await db
    .select()
    .from(projectImages)
    .where(eq(projectImages.id, parsed.data.imageId));
  if (!image) return fail(fd, { form: MISSING_RECORD });
  const siblings = await db
    .select({ id: projectImages.id, position: projectImages.position })
    .from(projectImages)
    .where(eq(projectImages.projectId, image.projectId));
  const pair = neighbor(siblings, image.id, parsed.data.direction);
  if (pair === null) return { ok: true };
  await swapPositions(
    db,
    pair,
    (imageId, position) =>
      db.update(projectImages).set({ position }).where(eq(projectImages.id, imageId)),
    siblings,
  );
  return { ok: true };
}

const removeImageSchema = z.object({ imageId: idField });

/** Removes the gallery row. The stored file stays (keys are content-addressed and may be shared). */
export async function removeProjectImage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeImageSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(projectImages).where(eq(projectImages.id, parsed.data.imageId));
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the project with its translations, images and tag links (cascade). */
export async function removeProject(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(projects).where(eq(projects.id, parsed.data.id));
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/projects.test.ts
```

Expected: `Tests  10 passed (10)` for `projects.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/projects.ts`:

<!-- prettier-ignore -->
```ts
import {
  addProjectImage,
  createProject,
  moveProjectImage,
  removeProject,
  removeProjectImage,
  removeProjectTranslation,
  saveProject,
  saveProjectImage,
  saveProjectTranslation,
} from "../../lib/server/content/admin/projects";
import { adminForm } from "./_form";

export const projects = {
  create: adminForm(createProject),
  save: adminForm(saveProject),
  saveTranslation: adminForm(saveProjectTranslation),
  removeTranslation: adminForm(removeProjectTranslation),
  addImage: adminForm(addProjectImage),
  saveImage: adminForm(saveProjectImage),
  moveImage: adminForm(moveProjectImage),
  removeImage: adminForm(removeProjectImage),
  remove: adminForm(removeProject),
};
```

`src/pages/admin/projects/index.astro`:

<!-- prettier-ignore -->
```astro
---
import PageHeader from "../../../components/admin/PageHeader.astro";
import PublishableList from "../../../components/admin/PublishableList.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { listAdminProjects } from "../../../lib/server/content/admin/projects";
import { getDb } from "../../../lib/server/context";

const projects = await listAdminProjects(getDb(), new Date());
const rows = projects.map((p) => ({
  ...p,
  extra: p.featuredPosition === null ? undefined : `Featured #${p.featuredPosition}`,
}));
---

<AdminLayout title="Projects">
  <PageHeader title="Projects" />
  <PublishableList basePath="/admin/projects" noun="project" rows={rows} />
</AdminLayout>
```

`src/pages/admin/projects/new.astro` (Post/Redirect/Get to the new record's edit page):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import NewRecordForm from "../../../components/admin/NewRecordForm.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { createdId, formErrors } from "../../../lib/admin/form-state";

const result = Astro.getActionResult(actions.admin.projects.create);
const id = createdId(result);
if (id !== null) return Astro.redirect(`/admin/projects/${id}`);
const failed = formErrors(result);
---

<AdminLayout title="New project">
  <PageHeader title="New project" back={{ href: "/admin/projects", label: "Projects" }} />
  <NewRecordForm
    action={actions.admin.projects.create}
    noun="project"
    errors={failed?.errors}
    values={failed?.values}
  />
</AdminLayout>
```

`src/pages/admin/projects/[id].astro` (one page, five forms: translation, shared details with cover and tags, gallery add, per-image alt text, per-image move and remove; `?locale=` selects the tab and survives failed saves):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../../components/admin/FormMessage.astro";
import ImageField from "../../../components/admin/ImageField.astro";
import LocaleTabs from "../../../components/admin/LocaleTabs.astro";
import MoveButtons from "../../../components/admin/MoveButtons.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import PublishableForm from "../../../components/admin/PublishableForm.astro";
import Select from "../../../components/admin/Select.astro";
import TagPicker from "../../../components/admin/TagPicker.astro";
import TextField from "../../../components/admin/TextField.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { actionUrl, afterSave, formErrors, wasOk } from "../../../lib/admin/form-state";
import { buttonClass, inputClass, primaryClass } from "../../../lib/admin/ui";
import { isLocale } from "../../../lib/i18n/locales";
import { getAdminProject } from "../../../lib/server/content/admin/projects";
import { listTagChoices } from "../../../lib/server/content/admin/tags";
import { getDb } from "../../../lib/server/context";

const now = new Date();
const id = Number(Astro.params.id);
const wanted = Astro.url.searchParams.get("locale");
const locale = isLocale(wanted) ? wanted : "en";

const saveShared = Astro.getActionResult(actions.admin.projects.save);
const saveTranslation = Astro.getActionResult(actions.admin.projects.saveTranslation);
const removeTranslation = Astro.getActionResult(actions.admin.projects.removeTranslation);
const addImage = Astro.getActionResult(actions.admin.projects.addImage);
const saveImage = Astro.getActionResult(actions.admin.projects.saveImage);
const moveImage = Astro.getActionResult(actions.admin.projects.moveImage);
const removeImage = Astro.getActionResult(actions.admin.projects.removeImage);
const remove = Astro.getActionResult(actions.admin.projects.remove);
if (wasOk(remove)) return Astro.redirect("/admin/projects");
if (wasOk(removeTranslation)) return Astro.redirect(afterSave(Astro.url, { locale: "en" }));
for (const ok of [saveShared, saveTranslation, addImage, saveImage, moveImage, removeImage]) {
  if (wasOk(ok)) return Astro.redirect(afterSave(Astro.url));
}

const db = getDb();
const project = Number.isInteger(id) ? await getAdminProject(db, id, now) : null;
if (!project) return new Response(null, { status: 404 });
const tagChoices = await listTagChoices(db);
const sharedFailed = formErrors(saveShared);
const translationFailed = formErrors(saveTranslation);
const galleryFailed =
  formErrors(addImage) ?? formErrors(saveImage) ?? formErrors(moveImage) ?? formErrors(removeImage);
const removeFailed = formErrors(removeTranslation) ?? formErrors(remove);
const saved = Astro.url.searchParams.get("saved") === "1";
const current = project.translations.find((t) => t.locale === locale) ?? null;
const title = project.translations.find((t) => t.locale === "en")?.title ?? "Project";
const path = `/admin/projects/${project.id}`;
const sv = sharedFailed?.values;
const val = (name: string, stored: string | number | null) =>
  sv?.[name] ?? (stored === null ? "" : String(stored));
const featuredNumbers = new Set([1, 2, 3, 4, 5, 6]);
const featuredNow = val("featuredPosition", project.featuredPosition);
if (/^\d+$/.test(featuredNow)) featuredNumbers.add(Number(featuredNow));
const featuredOptions = [
  { value: "", label: "Not featured" },
  ...[...featuredNumbers]
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: `Position ${n}` })),
];
---

<AdminLayout title={title}>
  <PageHeader title={title} back={{ href: "/admin/projects", label: "Projects" }} />
  <FormMessage error={removeFailed?.errors.form} saved={saved} />

  <div class="grid gap-8">
    <section class="grid gap-4" aria-labelledby="translation-heading">
      <h2 id="translation-heading" class="text-xl font-semibold">Text</h2>
      <LocaleTabs path={path} current={locale} statuses={project.statuses} />
      <PublishableForm
        kind="project"
        id={project.id}
        locale={locale}
        translation={current && {
          title: current.title,
          slug: current.slug,
          lead: current.summary,
          bodyMd: current.bodyMd,
          state: current.state,
          scheduledAt: current.scheduledAt,
          publishedAt: current.publishedAt,
        }}
        now={now}
        action={actionUrl(actions.admin.projects.saveTranslation, { locale })}
        errors={translationFailed?.errors}
        values={translationFailed?.values}
      />
      {current && (
        <a
          href={`/admin/preview/project/${project.id}/${locale}`}
          class="underline underline-offset-4"
        >
          Preview {locale.toUpperCase()}
        </a>
      )}
      {current && locale !== "en" && (
        <DeleteConfirm
          action={actionUrl(actions.admin.projects.removeTranslation, { locale: "en" })}
          label={`Delete the ${locale.toUpperCase()} translation`}
          warning="This removes the translation and its address. English stays."
          fields={{ id: project.id, locale }}
        />
      )}
    </section>

    <section aria-labelledby="shared-heading">
      <h2 id="shared-heading" class="mb-4 text-xl font-semibold">Details, cover and tags</h2>
      <form
        method="POST"
        action={actionUrl(actions.admin.projects.save, { locale })}
        enctype="multipart/form-data"
        class="grid gap-4"
      >
        <input type="hidden" name="id" value={project.id}>
        <FormMessage error={sharedFailed?.errors.form} />
        <TextField
          name="role"
          label="Role"
          value={val("role", project.role)}
          error={sharedFailed?.errors.role}
        />
        <div class="grid gap-4 sm:grid-cols-2">
          <TextField
            name="startedOn"
            label="Started (YYYY-MM)"
            value={val("startedOn", project.startedOn)}
            error={sharedFailed?.errors.startedOn}
          />
          <TextField
            name="endedOn"
            label="Ended (blank if ongoing)"
            value={val("endedOn", project.endedOn)}
            error={sharedFailed?.errors.endedOn}
          />
        </div>
        <TextField
          name="liveUrl"
          type="url"
          label="Live URL"
          value={val("liveUrl", project.liveUrl)}
          error={sharedFailed?.errors.liveUrl}
        />
        <TextField
          name="sourceUrl"
          type="url"
          label="Source URL"
          value={val("sourceUrl", project.sourceUrl)}
          error={sharedFailed?.errors.sourceUrl}
        />
        <Select
          name="featuredPosition"
          label="Featured position"
          options={featuredOptions}
          value={val("featuredPosition", project.featuredPosition)}
          error={sharedFailed?.errors.featuredPosition}
        />
        <ImageField
          name="cover"
          label="Cover image"
          currentKey={project.coverKey}
          error={sharedFailed?.errors.cover}
          removeName="removeCover"
        />
        <TagPicker tags={tagChoices} selected={project.tagIds} />
        <div><button type="submit" class={primaryClass}>Save details</button></div>
      </form>
    </section>

    <section aria-labelledby="gallery-heading" class="grid gap-4">
      <h2 id="gallery-heading" class="text-xl font-semibold">Gallery</h2>
      <FormMessage error={galleryFailed?.errors.form} />
      {project.images.length === 0 && <p class="text-neutral-600">No gallery images yet.</p>}
      <ul class="grid gap-4">
        {project.images.map((image) => (
          <li class="grid gap-2 rounded border border-neutral-300 p-3 sm:grid-cols-[8rem_1fr]">
            <img src={`/media/${image.key}`} alt="" class="max-h-32 rounded object-contain">
            <div class="grid gap-2">
              <form
                method="POST"
                action={actionUrl(actions.admin.projects.saveImage, { locale })}
                class="grid gap-2"
              >
                <input type="hidden" name="imageId" value={image.id}>
                <label class="grid gap-1">
                  Alt text
                  <input name="alt" value={image.alt} class={inputClass}>
                </label>
                <div>
                  <button type="submit" class={buttonClass}>
                    Save alt text
                  </button>
                </div>
              </form>
              <div class="flex flex-wrap gap-2">
                <MoveButtons
                  action={actionUrl(actions.admin.projects.moveImage, { locale })}
                  id={image.id}
                  name="image"
                  idName="imageId"
                />
                <DeleteConfirm
                  action={actionUrl(actions.admin.projects.removeImage, { locale })}
                  label="Remove image"
                  warning="The image leaves the gallery."
                  fields={{ imageId: image.id }}
                />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <form
        method="POST"
        action={actionUrl(actions.admin.projects.addImage, { locale })}
        enctype="multipart/form-data"
        class="grid gap-2 rounded border border-neutral-300 p-3"
      >
        <input type="hidden" name="id" value={project.id}>
        <ImageField
          name="image"
          label="Add an image"
          currentKey={null}
          error={galleryFailed?.errors.image}
        />
        <label class="grid gap-1"
          >Alt text
          <input name="alt" class={inputClass}>
        </label>
        <div><button type="submit" class={buttonClass}>Add image</button></div>
      </form>
    </section>

    <DeleteConfirm
      action={actions.admin.projects.remove}
      label="Delete project"
      warning="This deletes the project, its gallery links and every translation. It cannot be undone."
      fields={{ id: project.id }}
    />
  </div>
</AdminLayout>
```

`src/actions/index.ts`: import `projects` from `./admin/projects` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience, skills, resume, tags, projects }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/projects.ts src/actions src/pages/admin/projects test/admin/projects.test.ts
git commit -m "feat(admin): projects with translations, publishing intents, tags, cover and gallery"
```

### Task 4.9: Posts (same pattern, simpler)

**Files:**

- Create: `src/lib/server/content/admin/posts.ts`, `src/actions/admin/posts.ts`, `src/pages/admin/posts/index.astro`, `src/pages/admin/posts/new.astro`, `src/pages/admin/posts/[id].astro`
- Modify: `src/actions/index.ts`
- Test: `test/admin/posts.test.ts`

**Interfaces:**

- Consumes: Everything Task 4.8 consumes except the gallery and featured helpers.
- Produces: `listAdminPosts(db, now)`, `getAdminPost(db, id, now)`, `createPost`, `savePost` (file `cover`, `removeCover`, repeated `tagIds`), `savePostTranslation` (fields as projects but `excerpt` instead of `summary`), `removePostTranslation`, `removePost`; actions `actions.admin.posts.{create,save,saveTranslation,removeTranslation,remove}`; pages `/admin/posts`, `/admin/posts/new`, `/admin/posts/[id]?locale=`.

- [ ] **Step 1: Write the failing test.** Includes `"saving renders markdown and stores sanitized html"` (Review Focus A3). The English-unpublish and reschedule tests live in Task 4.11 (`english-first.test.ts`) next to the project variant.

<!-- prettier-ignore -->
```ts
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import {
  createPost,
  getAdminPost,
  listAdminPosts,
  removePost,
  removePostTranslation,
  savePost,
  savePostTranslation,
} from "../../src/lib/server/content/admin/posts";
import { postTags, postTranslations } from "../../src/lib/server/db/schema";
import { days, makePost, makeTag, T0 } from "../helpers/db";
import { adminDeps, form, pngFile } from "./helpers";

const translation = (id: number, fields: Record<string, string>) =>
  form({ id: String(id), locale: "en", title: "Hello", intent: "draft", ...fields });

describe("admin posts", () => {
  test("create makes an English draft with a slug from the title", async () => {
    const deps = await adminDeps();
    const result = await createPost(deps, form({ title: "Đà Lạt notes" }));
    expect(result).toEqual({ ok: true, data: { id: 1 } });
    const post = await getAdminPost(deps.db, 1, T0);
    expect(post?.translations).toMatchObject([
      { locale: "en", title: "Đà Lạt notes", slug: "da-lat-notes", state: "draft" },
    ]);
    expect(post?.statuses).toEqual({ en: "draft", fr: "missing", vi: "missing" });
  });

  test("create without a title keeps the input and names the field", async () => {
    const deps = await adminDeps();
    expect(await createPost(deps, form({ title: "  " }))).toEqual({
      ok: false,
      errors: { title: "Enter a title." },
      values: { title: "  " },
    });
  });

  test("a second post with the same title gets a numbered slug", async () => {
    const deps = await adminDeps();
    await createPost(deps, form({ title: "Notes" }));
    await createPost(deps, form({ title: "Notes" }));
    const post = await getAdminPost(deps.db, 2, T0);
    expect(post?.translations[0].slug).toBe("notes-2");
  });

  test("a typed slug already used in the same locale is rejected", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, { translations: [{ locale: "en", title: "Taken", slug: "taken" }] });
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Other" }] });
    const result = await savePostTranslation(deps, translation(id, { slug: "Taken" }));
    expect(result).toMatchObject({
      ok: false,
      errors: { slug: "Another post in English already uses this slug." },
      values: { slug: "Taken" },
    });
  });

  test("the same slug in another locale is fine", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, {
      translations: [{ locale: "fr", title: "Taken", slug: "taken", state: "draft" }],
    });
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Other" }] });
    expect(await savePostTranslation(deps, translation(id, { slug: "taken" }))).toEqual({
      ok: true,
    });
  });

  test("saving renders markdown and stores sanitized html", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    await savePostTranslation(
      deps,
      translation(id, { bodyMd: "**hi** <script>x()</script> [a](javascript:alert(1))" }),
    );
    const [row] = await deps.db
      .select()
      .from(postTranslations)
      .where(eq(postTranslations.postId, id));
    expect(row.bodyHtml).toContain("<strong>hi</strong>");
    expect(row.bodyHtml).not.toContain("<script");
    expect(row.bodyHtml).not.toContain("javascript:");
  });

  test("publish then add French and publish it", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    expect(await savePostTranslation(deps, translation(id, { intent: "publish" }))).toEqual({
      ok: true,
    });
    const fr = form({ id: String(id), locale: "fr", title: "Bonjour à tous", intent: "publish" });
    expect(await savePostTranslation(deps, fr)).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.statuses).toEqual({ en: "published", fr: "published", vi: "missing" });
    expect(post?.translations.find((t) => t.locale === "fr")).toMatchObject({
      slug: "bonjour-a-tous",
      publishedAt: T0,
    });
  });

  test("publishing French before English is rejected", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    const fr = form({ id: String(id), locale: "fr", title: "Bonjour", intent: "publish" });
    expect(await savePostTranslation(deps, fr)).toMatchObject({
      ok: false,
      errors: { form: "Publish English first, or schedule this translation after English" },
      values: { title: "Bonjour", intent: "publish" },
    });
  });

  test("schedule takes UTC ISO and the no-JS datetime-local value as UTC", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    await savePostTranslation(
      deps,
      translation(id, { intent: "schedule", scheduledAt: "2026-06-03T09:30" }),
    );
    let post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0]).toMatchObject({
      state: "scheduled",
      scheduledAt: new Date("2026-06-03T09:30:00Z"),
    });
    await savePostTranslation(
      deps,
      translation(id, { intent: "schedule", scheduledAt: "2026-06-04T01:15:00.000Z" }),
    );
    post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0].scheduledAt).toEqual(new Date("2026-06-04T01:15:00Z"));
    expect(post?.statuses.en).toBe("scheduled");
    expect((await getAdminPost(deps.db, id, days(5)))?.statuses.en).toBe("published");
  });

  test("schedule without a time or with garbage names the scheduledAt field", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, { translations: [{ locale: "en", title: "Hello" }] });
    expect(await savePostTranslation(deps, translation(id, { intent: "schedule" }))).toMatchObject({
      ok: false,
      errors: { scheduledAt: "Choose a date and time to schedule." },
    });
    expect(
      await savePostTranslation(deps, translation(id, { intent: "schedule", scheduledAt: "soon" })),
    ).toMatchObject({ ok: false, errors: { scheduledAt: "Enter a valid date and time." } });
  });

  test("changing a published slug needs confirmation", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", slug: "hello", state: "published", publishedAt: days(-1) },
      ],
    });
    const change = { intent: "publish", slug: "hello-world" };
    expect(await savePostTranslation(deps, translation(id, change))).toMatchObject({
      ok: false,
      errors: { slug: expect.stringContaining("Changing the slug breaks links") },
    });
    expect(
      await savePostTranslation(deps, translation(id, { ...change, confirmSlugChange: "on" })),
    ).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.translations[0]).toMatchObject({ slug: "hello-world", publishedAt: days(-1) });
  });

  test("a blank slug keeps the existing one", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello", slug: "kept" }],
    });
    await savePostTranslation(deps, translation(id, { title: "New title", slug: "" }));
    expect((await getAdminPost(deps.db, id, T0))?.translations[0].slug).toBe("kept");
  });

  test("save stores a validated cover and replaces tags", async () => {
    const deps = await adminDeps();
    const keep = await makeTag(deps.db, [{ locale: "en", name: "Keep" }]);
    const drop = await makeTag(deps.db, [{ locale: "en", name: "Drop" }]);
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello" }],
      tagIds: [drop],
    });
    const result = await savePost(
      deps,
      form({ id: String(id), cover: pngFile(), tagIds: [String(keep), "999"] }),
    );
    expect(result).toEqual({ ok: true });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.coverKey).toMatch(/^[a-f0-9]{32}\.png$/);
    expect(await deps.storage.get(post?.coverKey ?? "")).toMatchObject({
      contentType: "image/png",
    });
    expect(post?.tagIds).toEqual([keep]);
  });

  test("a disguised cover is rejected and nothing changes", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      coverKey: `${"a".repeat(32)}.png`,
      translations: [{ locale: "en", title: "Hello" }],
    });
    const svg = new File(["<svg onload=alert(1)>"], "x.png", { type: "image/png" });
    expect(await savePost(deps, form({ id: String(id), cover: svg }))).toMatchObject({
      ok: false,
      errors: { cover: "File must be JPEG, PNG, WebP or AVIF." },
    });
    expect((await getAdminPost(deps.db, id, T0))?.coverKey).toBe(`${"a".repeat(32)}.png`);
  });

  test("remove cover clears the key", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      coverKey: `${"a".repeat(32)}.png`,
      translations: [{ locale: "en", title: "Hello" }],
    });
    await savePost(deps, form({ id: String(id), removeCover: "on" }));
    expect((await getAdminPost(deps.db, id, T0))?.coverKey).toBeNull();
  });

  test("English cannot be removed alone; French can", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello" },
        { locale: "fr", title: "Bonjour" },
      ],
    });
    expect(await removePostTranslation(deps, form({ id: String(id), locale: "en" }))).toMatchObject(
      { ok: false, errors: { form: "English is required. Delete the whole post instead." } },
    );
    expect(await removePostTranslation(deps, form({ id: String(id), locale: "fr" }))).toEqual({
      ok: true,
    });
    expect((await getAdminPost(deps.db, id, T0))?.statuses).toEqual({
      en: "draft",
      fr: "missing",
      vi: "missing",
    });
  });

  test("remove deletes the post with its translations and tags", async () => {
    const deps = await adminDeps();
    const tag = await makeTag(deps.db, [{ locale: "en", name: "T" }]);
    const id = await makePost(deps.db, {
      translations: [{ locale: "en", title: "Hello" }],
      tagIds: [tag],
    });
    expect(await removePost(deps, form({ id: String(id) }))).toEqual({ ok: true });
    expect(await getAdminPost(deps.db, id, T0)).toBeNull();
    expect(await deps.db.select().from(postTranslations)).toEqual([]);
    expect(await deps.db.select().from(postTags)).toEqual([]);
  });

  test("the list shows every post with per-locale states, newest change first", async () => {
    const deps = await adminDeps();
    await makePost(deps.db, { translations: [{ locale: "en", title: "Old" }] });
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "New", state: "scheduled", scheduledAt: days(1) },
        { locale: "vi", title: "Mới", state: "scheduled", scheduledAt: days(2) },
      ],
    });
    await savePostTranslation(deps, translation(id, { intent: "publish", title: "New" }));
    expect(await listAdminPosts(deps.db, T0)).toEqual([
      {
        id,
        title: "New",
        statuses: { en: "published", fr: "missing", vi: "scheduled" },
        updatedAt: T0,
      },
      {
        id: 1,
        title: "Old",
        statuses: { en: "draft", fr: "missing", vi: "missing" },
        updatedAt: T0,
      },
    ]);
  });

  test("a save against a deleted post says so", async () => {
    const deps = await adminDeps();
    expect(await savePostTranslation(deps, translation(42, {}))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/posts.test.ts
```

Expected: 1 failed file, `Cannot find module '../../src/lib/server/content/admin/posts'`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/posts.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { posts, postTags, postTranslations } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { prepareTranslation } from "./publishable";
import {
  type AdminDeps,
  checkbox,
  existingTagIds,
  fail,
  idField,
  idList,
  intentField,
  localeField,
  MISSING_RECORD,
  optionalText,
  publishableStatuses,
  requiredText,
  storeUpload,
  type TranslationStatus,
} from "./shared";

export interface AdminPostRow {
  id: number;
  title: string;
  statuses: Record<Locale, TranslationStatus>;
  updatedAt: Date;
}

export interface AdminPostTranslation {
  locale: Locale;
  title: string;
  slug: string;
  excerpt: string;
  bodyMd: string;
  bodyHtml: string;
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface AdminPost {
  id: number;
  coverKey: string | null;
  tagIds: number[];
  translations: AdminPostTranslation[];
  statuses: Record<Locale, TranslationStatus>;
}

const translationColumns = {
  locale: postTranslations.locale,
  title: postTranslations.title,
  slug: postTranslations.slug,
  excerpt: postTranslations.excerpt,
  bodyMd: postTranslations.bodyMd,
  bodyHtml: postTranslations.bodyHtml,
  state: postTranslations.state,
  scheduledAt: postTranslations.scheduledAt,
  publishedAt: postTranslations.publishedAt,
  updatedAt: postTranslations.updatedAt,
};

/** Every post, most recently changed first, titled by its English translation. */
export async function listAdminPosts(db: Db, now: Date): Promise<AdminPostRow[]> {
  const rows = await db.select().from(posts).orderBy(desc(posts.updatedAt), desc(posts.id));
  const translations = await db
    .select({ postId: postTranslations.postId, ...translationColumns })
    .from(postTranslations);
  return rows.map((post) => {
    const own = translations.filter((t) => t.postId === post.id);
    return {
      id: post.id,
      title: own.find((t) => t.locale === "en")?.title ?? "(untitled)",
      statuses: publishableStatuses(own, now),
      updatedAt: post.updatedAt,
    };
  });
}

export async function getAdminPost(db: Db, id: number, now: Date): Promise<AdminPost | null> {
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  if (!post) return null;
  const translations = await db
    .select(translationColumns)
    .from(postTranslations)
    .where(eq(postTranslations.postId, id))
    .orderBy(asc(postTranslations.id));
  const tagRows = await db
    .select({ tagId: postTags.tagId })
    .from(postTags)
    .where(eq(postTags.postId, id));
  return {
    id: post.id,
    coverKey: post.coverKey,
    tagIds: tagRows.map((r) => r.tagId),
    translations,
    statuses: publishableStatuses(translations, now),
  };
}

function slugTaken(db: Db, locale: Locale, exceptPostId: number | null) {
  return async (slug: string) => {
    const where = and(
      eq(postTranslations.locale, locale),
      eq(postTranslations.slug, slug),
      exceptPostId === null ? undefined : ne(postTranslations.postId, exceptPostId),
    );
    const rows = await db.select({ id: postTranslations.id }).from(postTranslations).where(where);
    return rows.length > 0;
  };
}

const createSchema = z.object({ title: requiredText("a title", 200) });

/** New post with an English draft; the slug comes from the title. */
export async function createPost(
  deps: AdminDeps,
  fd: FormData,
): Promise<FormResult<{ id: number }>> {
  const parsed = parseForm(createSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const translation = await prepareTranslation({
    existing: [],
    input: {
      locale: "en",
      title: parsed.data.title,
      slug: "",
      bodyMd: "",
      intent: "draft",
      scheduledAt: "",
      confirmSlugChange: false,
    },
    isTaken: slugTaken(db, "en", null),
    noun: "post",
    now,
  });
  if (!translation.ok) return fail(fd, translation.errors);
  const [created] = await db.batch([
    db.insert(posts).values({ createdAt: now, updatedAt: now }).returning({ id: posts.id }),
    db.insert(postTranslations).values({
      postId: sql`last_insert_rowid()`,
      locale: "en",
      title: parsed.data.title,
      slug: translation.slug,
      state: "draft",
      updatedAt: now,
    }),
  ]);
  return { ok: true, data: { id: created[0].id } };
}

const saveSchema = z.object({ id: idField, removeCover: checkbox });

/** Shared fields: cover image (upload or remove) and tags. */
export async function savePost(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(saveSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, storage, now } = deps;
  const { id, removeCover } = parsed.data;
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  if (!post) return fail(fd, { form: MISSING_RECORD });
  const upload = await storeUpload(storage, fd.get("cover"), "image");
  if (!upload.ok) return fail(fd, { cover: upload.error });
  const coverKey = upload.key ?? (removeCover ? null : post.coverKey);
  const tagIds = await existingTagIds(db, idList(fd, "tagIds"));
  await db.batch([
    db.update(posts).set({ coverKey, updatedAt: now }).where(eq(posts.id, id)),
    db.delete(postTags).where(eq(postTags.postId, id)),
    ...tagIds.map((tagId) => db.insert(postTags).values({ postId: id, tagId })),
  ]);
  return { ok: true };
}

const translationSchema = z.object({
  id: idField,
  locale: localeField,
  title: requiredText("a title", 200),
  slug: optionalText(120),
  excerpt: optionalText(500),
  bodyMd: optionalText(200_000),
  intent: intentField,
  scheduledAt: optionalText(40),
  confirmSlugChange: checkbox,
});

/** Creates or updates one translation, applying the intent and the English-first rule. */
export async function savePostTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(translationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { db, now } = deps;
  const input = parsed.data;
  const [post] = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, input.id));
  if (!post) return fail(fd, { form: MISSING_RECORD });
  const existing = await db
    .select(translationColumns)
    .from(postTranslations)
    .where(eq(postTranslations.postId, input.id));
  const prepared = await prepareTranslation({
    existing,
    input,
    isTaken: slugTaken(db, input.locale, input.id),
    noun: "post",
    now,
  });
  if (!prepared.ok) return fail(fd, prepared.errors);
  const columns = {
    title: input.title,
    slug: prepared.slug,
    excerpt: input.excerpt,
    bodyMd: input.bodyMd,
    bodyHtml: prepared.bodyHtml,
    state: prepared.state,
    scheduledAt: prepared.scheduledAt,
    publishedAt: prepared.publishedAt,
    updatedAt: now,
  };
  await db.batch([
    db
      .insert(postTranslations)
      .values({ postId: input.id, locale: input.locale, ...columns })
      .onConflictDoUpdate({
        target: [postTranslations.postId, postTranslations.locale],
        set: columns,
      }),
    db.update(posts).set({ updatedAt: now }).where(eq(posts.id, input.id)),
  ]);
  return { ok: true };
}

const removeTranslationSchema = z.object({ id: idField, locale: localeField });

/** Deletes a French or Vietnamese translation. English goes only with the whole post. */
export async function removePostTranslation(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeTranslationSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  const { id, locale } = parsed.data;
  if (locale === "en") {
    return fail(fd, { form: "English is required. Delete the whole post instead." });
  }
  await deps.db.batch([
    deps.db
      .delete(postTranslations)
      .where(and(eq(postTranslations.postId, id), eq(postTranslations.locale, locale))),
    deps.db.update(posts).set({ updatedAt: deps.now }).where(eq(posts.id, id)),
  ]);
  return { ok: true };
}

const removeSchema = z.object({ id: idField });

/** Deletes the post, its translations and tag links (cascade). Uploaded files stay in storage. */
export async function removePost(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(removeSchema, fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  await deps.db.delete(posts).where(eq(posts.id, parsed.data.id));
  return { ok: true };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/posts.test.ts
```

Expected: `Tests  19 passed (19)` for `posts.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/actions/admin/posts.ts`:

<!-- prettier-ignore -->
```ts
import {
  createPost,
  removePost,
  removePostTranslation,
  savePost,
  savePostTranslation,
} from "../../lib/server/content/admin/posts";
import { adminForm } from "./_form";

export const posts = {
  create: adminForm(createPost),
  save: adminForm(savePost),
  saveTranslation: adminForm(savePostTranslation),
  removeTranslation: adminForm(removePostTranslation),
  remove: adminForm(removePost),
};
```

`src/pages/admin/posts/index.astro`:

<!-- prettier-ignore -->
```astro
---
import PageHeader from "../../../components/admin/PageHeader.astro";
import PublishableList from "../../../components/admin/PublishableList.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { listAdminPosts } from "../../../lib/server/content/admin/posts";
import { getDb } from "../../../lib/server/context";

const rows = await listAdminPosts(getDb(), new Date());
---

<AdminLayout title="Posts">
  <PageHeader title="Posts" />
  <PublishableList basePath="/admin/posts" noun="post" rows={rows} />
</AdminLayout>
```

`src/pages/admin/posts/new.astro`:

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import NewRecordForm from "../../../components/admin/NewRecordForm.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { createdId, formErrors } from "../../../lib/admin/form-state";

const result = Astro.getActionResult(actions.admin.posts.create);
const id = createdId(result);
if (id !== null) return Astro.redirect(`/admin/posts/${id}`);
const failed = formErrors(result);
---

<AdminLayout title="New post">
  <PageHeader title="New post" back={{ href: "/admin/posts", label: "Posts" }} />
  <NewRecordForm
    action={actions.admin.posts.create}
    noun="post"
    errors={failed?.errors}
    values={failed?.values}
  />
</AdminLayout>
```

`src/pages/admin/posts/[id].astro`:

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../../components/admin/FormMessage.astro";
import ImageField from "../../../components/admin/ImageField.astro";
import LocaleTabs from "../../../components/admin/LocaleTabs.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import PublishableForm from "../../../components/admin/PublishableForm.astro";
import TagPicker from "../../../components/admin/TagPicker.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { actionUrl, afterSave, formErrors, wasOk } from "../../../lib/admin/form-state";
import { primaryClass } from "../../../lib/admin/ui";
import { isLocale } from "../../../lib/i18n/locales";
import { getAdminPost } from "../../../lib/server/content/admin/posts";
import { listTagChoices } from "../../../lib/server/content/admin/tags";
import { getDb } from "../../../lib/server/context";

const now = new Date();
const id = Number(Astro.params.id);
const wanted = Astro.url.searchParams.get("locale");
const locale = isLocale(wanted) ? wanted : "en";

const saveShared = Astro.getActionResult(actions.admin.posts.save);
const saveTranslation = Astro.getActionResult(actions.admin.posts.saveTranslation);
const removeTranslation = Astro.getActionResult(actions.admin.posts.removeTranslation);
const remove = Astro.getActionResult(actions.admin.posts.remove);
if (wasOk(remove)) return Astro.redirect("/admin/posts");
if (wasOk(saveShared) || wasOk(saveTranslation)) return Astro.redirect(afterSave(Astro.url));
if (wasOk(removeTranslation)) return Astro.redirect(afterSave(Astro.url, { locale: "en" }));

const db = getDb();
const post = Number.isInteger(id) ? await getAdminPost(db, id, now) : null;
if (!post) return new Response(null, { status: 404 });
const tagChoices = await listTagChoices(db);
const sharedFailed = formErrors(saveShared);
const translationFailed = formErrors(saveTranslation);
const removeFailed = formErrors(removeTranslation) ?? formErrors(remove);
const saved = Astro.url.searchParams.get("saved") === "1";
const current = post.translations.find((t) => t.locale === locale) ?? null;
const title = post.translations.find((t) => t.locale === "en")?.title ?? "Post";
const path = `/admin/posts/${post.id}`;
---

<AdminLayout title={title}>
  <PageHeader title={title} back={{ href: "/admin/posts", label: "Posts" }} />
  <FormMessage error={removeFailed?.errors.form} saved={saved} />

  <div class="grid gap-8">
    <section class="grid gap-4" aria-labelledby="translation-heading">
      <h2 id="translation-heading" class="text-xl font-semibold">Text</h2>
      <LocaleTabs path={path} current={locale} statuses={post.statuses} />
      <PublishableForm
        kind="post"
        id={post.id}
        locale={locale}
        translation={current && {
          title: current.title,
          slug: current.slug,
          lead: current.excerpt,
          bodyMd: current.bodyMd,
          state: current.state,
          scheduledAt: current.scheduledAt,
          publishedAt: current.publishedAt,
        }}
        now={now}
        action={actionUrl(actions.admin.posts.saveTranslation, { locale })}
        errors={translationFailed?.errors}
        values={translationFailed?.values}
      />
      <p class="flex flex-wrap gap-4">
        {current && (
          <a href={`/admin/preview/post/${post.id}/${locale}`} class="underline underline-offset-4">
            Preview {locale.toUpperCase()}
          </a>
        )}
      </p>
      {current && locale !== "en" && (
        <DeleteConfirm
          action={actionUrl(actions.admin.posts.removeTranslation, { locale: "en" })}
          label={`Delete the ${locale.toUpperCase()} translation`}
          warning="This removes the translation and its address. English stays."
          fields={{ id: post.id, locale }}
        />
      )}
    </section>

    <section aria-labelledby="shared-heading">
      <h2 id="shared-heading" class="mb-4 text-xl font-semibold">Cover and tags</h2>
      <form
        method="POST"
        action={actionUrl(actions.admin.posts.save, { locale })}
        enctype="multipart/form-data"
        class="grid gap-4"
      >
        <input type="hidden" name="id" value={post.id}>
        <FormMessage error={sharedFailed?.errors.form} />
        <ImageField
          name="cover"
          label="Cover image"
          currentKey={post.coverKey}
          error={sharedFailed?.errors.cover}
          removeName="removeCover"
        />
        <TagPicker tags={tagChoices} selected={post.tagIds} />
        <div><button type="submit" class={primaryClass}>Save cover and tags</button></div>
      </form>
    </section>

    <DeleteConfirm
      action={actions.admin.posts.remove}
      label="Delete post"
      warning="This deletes the post and every translation. It cannot be undone."
      fields={{ id: post.id }}
    />
  </div>
</AdminLayout>
```

`src/actions/index.ts`: import `posts` from `./admin/posts` and add it to `admin` (the tree is now `admin: { ping, media, markdown, profile, experience, skills, resume, tags, projects, posts }`; keep imports sorted: run `pnpm biome check --write src/actions/index.ts`).

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/posts.ts src/actions src/pages/admin/posts test/admin/posts.test.ts
git commit -m "feat(admin): posts with translations, publishing intents, tags and cover"
```

### Task 4.10: Preview pages and the dashboard

**Files:**

- Create: `src/lib/server/content/admin/preview.ts`, `src/lib/server/content/admin/dashboard.ts`, `src/pages/admin/preview/[type]/[id]/[locale].astro`
- Modify: `src/pages/admin/index.astro`
- Test: `test/admin/preview.test.ts`, `test/admin/dashboard.test.ts`

**Interfaces:**

- Consumes: `displayState`, `TranslationStatus`; `projectTranslations`, `postTranslations`, `contactMessages` (Phase 2 schema; Phase 7 writes messages, this phase only reads them); `StatusBadge`, `PageHeader`; Phase 3's placeholder `src/pages/admin/index.astro` (replaced).
- Produces: `loadPreview(db, { type, id, locale, now })` → `PreviewContent | null`; `loadDashboard(db, now)` → `{ drafts, scheduled, unreadMessages, failedDeliveries }`; route `/admin/preview/<project|post>/<id>/<locale>` (404 for an unknown type, locale or missing translation); the dashboard page.

- [ ] **Step 1: Write the failing test.** Preview ignores state; the dashboard omits due scheduled items and archived failed deliveries.

<!-- prettier-ignore -->
```ts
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
```

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import { loadDashboard } from "../../src/lib/server/content/admin/dashboard";
import { contactMessages } from "../../src/lib/server/db/schema";
import { days, makePost, makeProject, T0 } from "../helpers/db";
import { adminDeps } from "./helpers";

const message = (over: Partial<typeof contactMessages.$inferInsert>) => ({
  name: "A",
  email: "a@example.com",
  subject: "Hi",
  body: "Hello",
  locale: "en" as const,
  ipHash: "x",
  createdAt: T0,
  ...over,
});

describe("dashboard", () => {
  test("lists drafts and upcoming scheduled items, not published or due ones", async () => {
    const { db } = await adminDeps();
    await makePost(db, {
      translations: [
        { locale: "en", title: "Draft post" },
        { locale: "fr", title: "Brouillon", state: "published", publishedAt: days(-1) },
      ],
    });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Soon", state: "scheduled", scheduledAt: days(3) },
        { locale: "vi", title: "Đã đến hạn", state: "scheduled", scheduledAt: days(-1) },
      ],
    });
    const dash = await loadDashboard(db, T0);
    expect(dash.drafts.map((d) => d.title)).toEqual(["Draft post"]);
    expect(dash.scheduled.map((d) => [d.title, d.kind, d.locale])).toEqual([
      ["Soon", "project", "en"],
    ]);
  });

  test("counts unread messages and failed deliveries, ignoring archived ones", async () => {
    const { db } = await adminDeps();
    await db
      .insert(contactMessages)
      .values([
        message({}),
        message({ readState: "read", deliveryState: "failed" }),
        message({ readState: "archived", deliveryState: "failed" }),
        message({ deliveryState: "delivered" }),
      ]);
    const dash = await loadDashboard(db, T0);
    expect(dash.unreadMessages).toBe(2);
    expect(dash.failedDeliveries).toBe(1);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/preview.test.ts test/admin/dashboard.test.ts
```

Expected: 2 failed files, `Cannot find module '../../src/lib/server/content/admin/preview'` and `.../dashboard`.

- [ ] **Step 3: Implement the domain module.**

`src/lib/server/content/admin/preview.ts`:

<!-- prettier-ignore -->
```ts
import { and, eq } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { postTranslations, projectTranslations } from "../../db/schema";
import { displayState } from "../publishing";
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
}

/** One translation regardless of its state, for the admin preview page. */
export async function loadPreview(
  db: Db,
  a: { type: PreviewType; id: number; locale: Locale; now: Date },
): Promise<PreviewContent | null> {
  if (a.type === "project") {
    const [row] = await db
      .select()
      .from(projectTranslations)
      .where(
        and(eq(projectTranslations.projectId, a.id), eq(projectTranslations.locale, a.locale)),
      );
    if (!row) return null;
    return {
      type: a.type,
      id: a.id,
      locale: a.locale,
      title: row.title,
      slug: row.slug,
      lead: row.summary,
      bodyHtml: row.bodyHtml,
      status: displayState(row, a.now),
    };
  }
  const [row] = await db
    .select()
    .from(postTranslations)
    .where(and(eq(postTranslations.postId, a.id), eq(postTranslations.locale, a.locale)));
  if (!row) return null;
  return {
    type: a.type,
    id: a.id,
    locale: a.locale,
    title: row.title,
    slug: row.slug,
    lead: row.excerpt,
    bodyHtml: row.bodyHtml,
    status: displayState(row, a.now),
  };
}
```

`src/lib/server/content/admin/dashboard.ts`:

<!-- prettier-ignore -->
```ts
import { and, count, eq, ne } from "drizzle-orm";
import type { Locale } from "../../../i18n/locales";
import type { Db } from "../../db/client";
import { contactMessages, postTranslations, projectTranslations } from "../../db/schema";
import { displayState } from "../publishing";

export interface DashboardItem {
  kind: "project" | "post";
  id: number;
  locale: Locale;
  title: string;
  at: Date | null;
}

export interface Dashboard {
  drafts: DashboardItem[];
  scheduled: DashboardItem[];
  unreadMessages: number;
  failedDeliveries: number;
}

/**
 * Drafts (any locale), translations scheduled for later (due ones count as published), and the
 * two message counters. Failed deliveries ignore archived messages.
 */
export async function loadDashboard(db: Db, now: Date): Promise<Dashboard> {
  const projectRows = await db
    .select({
      id: projectTranslations.projectId,
      locale: projectTranslations.locale,
      title: projectTranslations.title,
      state: projectTranslations.state,
      scheduledAt: projectTranslations.scheduledAt,
      publishedAt: projectTranslations.publishedAt,
      updatedAt: projectTranslations.updatedAt,
    })
    .from(projectTranslations)
    .where(ne(projectTranslations.state, "published"));
  const postRows = await db
    .select({
      id: postTranslations.postId,
      locale: postTranslations.locale,
      title: postTranslations.title,
      state: postTranslations.state,
      scheduledAt: postTranslations.scheduledAt,
      publishedAt: postTranslations.publishedAt,
      updatedAt: postTranslations.updatedAt,
    })
    .from(postTranslations)
    .where(ne(postTranslations.state, "published"));
  const all = [
    ...projectRows.map((r) => ({ kind: "project" as const, ...r })),
    ...postRows.map((r) => ({ kind: "post" as const, ...r })),
  ];
  const drafts: DashboardItem[] = [];
  const scheduled: DashboardItem[] = [];
  for (const row of all.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())) {
    const item = {
      kind: row.kind,
      id: row.id,
      locale: row.locale,
      title: row.title,
      at: row.scheduledAt,
    };
    const state = displayState(row, now);
    if (state === "draft") drafts.push({ ...item, at: null });
    else if (state === "scheduled") scheduled.push(item);
  }
  scheduled.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  const [unread] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.readState, "unread"));
  const [failed] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(
      and(eq(contactMessages.deliveryState, "failed"), ne(contactMessages.readState, "archived")),
    );
  return {
    drafts,
    scheduled,
    unreadMessages: unread?.n ?? 0,
    failedDeliveries: failed?.n ?? 0,
  };
}
```

- [ ] **Step 4: Run to verify GREEN.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/preview.test.ts test/admin/dashboard.test.ts
```

Expected: `Tests  1 passed (1)` for `preview.test.ts` and `Tests  2 passed (2)` for `dashboard.test.ts`.

- [ ] **Step 5: Add the actions and the pages.**

`src/pages/admin/preview/[type]/[id]/[locale].astro` (a deliberately simple layout that renders stored, already-sanitized HTML; Phase 6 swaps the article for the public components so the preview matches the real page):

<!-- prettier-ignore -->
```astro
---
import StatusBadge from "../../../../../components/admin/StatusBadge.astro";
import AdminLayout from "../../../../../layouts/AdminLayout.astro";
import { isLocale } from "../../../../../lib/i18n/locales";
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

<AdminLayout title={`Preview: ${content.title}`}>
  <p class="mb-4 flex flex-wrap items-center gap-3 rounded border border-amber-700 bg-amber-50 p-3">
    Preview of the {locale.toUpperCase()} {kind}, shown whatever its state.
    <StatusBadge status={content.status} />
    <a href={editHref} class="underline underline-offset-4">Back to editing</a>
  </p>
  <article lang={locale} class="mx-auto max-w-2xl">
    <h1 class="text-3xl font-semibold" data-testid="preview-title">{content.title}</h1>
    {content.lead && <p class="mt-2 text-lg text-neutral-700">{content.lead}</p>}
    <div class="mt-6 grid gap-4" data-testid="preview-body" set:html={content.bodyHtml} />
  </article>
</AdminLayout>
```

`src/pages/admin/index.astro` (replaces Phase 3's placeholder):

<!-- prettier-ignore -->
```astro
---
import PageHeader from "../../components/admin/PageHeader.astro";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { type DashboardItem, loadDashboard } from "../../lib/server/content/admin/dashboard";
import { getDb } from "../../lib/server/context";

const dashboard = await loadDashboard(getDb(), new Date());
const href = (item: DashboardItem) => `/admin/${item.kind}s/${item.id}?locale=${item.locale}`;
const when = (date: Date | null) =>
  date ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "";
---

<AdminLayout title="Dashboard">
  <PageHeader title="Dashboard" />
  <div class="mb-6 grid gap-3 sm:grid-cols-2">
    <a
      href="/admin/messages"
      class="rounded border border-neutral-300 p-4"
      data-testid="unread-messages"
    >
      <span class="block text-3xl font-semibold">{dashboard.unreadMessages}</span> unread messages
    </a>
    <a
      href="/admin/messages"
      class="rounded border border-neutral-300 p-4"
      data-testid="failed-deliveries"
    >
      <span class="block text-3xl font-semibold">{dashboard.failedDeliveries}</span> failed email
      deliveries
    </a>
  </div>
  <div class="grid gap-6 md:grid-cols-2">
    <section aria-labelledby="drafts-heading">
      <h2 id="drafts-heading" class="mb-2 text-xl font-semibold">Drafts</h2>
      {dashboard.drafts.length === 0 && <p class="text-neutral-600">No drafts.</p>}
      <ul class="grid gap-2">
        {dashboard.drafts.map((item) => (
          <li>
            <a href={href(item)} class="underline underline-offset-4">
              {item.title}
            </a>{" "}
            <span class="text-sm text-neutral-600">
              {item.kind} · {item.locale.toUpperCase()}
            </span>
          </li>
        ))}
      </ul>
    </section>
    <section aria-labelledby="scheduled-heading">
      <h2 id="scheduled-heading" class="mb-2 text-xl font-semibold">Scheduled</h2>
      {dashboard.scheduled.length === 0 && <p class="text-neutral-600">Nothing scheduled.</p>}
      <ul class="grid gap-2">
        {dashboard.scheduled.map((item) => (
          <li>
            <a href={href(item)} class="underline underline-offset-4">
              {item.title}
            </a>{" "}
            <span class="text-sm text-neutral-600">
              {item.kind} · {item.locale.toUpperCase()} · {when(item.at)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  </div>
</AdminLayout>
```

No new action in this task.

- [ ] **Step 6: Run the gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `astro check` 0 errors, Vitest green, `EXIT=0`. `astro check` type-checks every action reference used by the pages (a misspelled `actions.admin.…` name fails here).

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/preview.ts src/lib/server/content/admin/dashboard.ts src/pages/admin test/admin/preview.test.ts test/admin/dashboard.test.ts
git commit -m "feat(admin): preview pages for any translation and a dashboard of drafts, scheduled items and messages"
```

### Task 4.11: Review Focus tests and browser flows

**Files:**

- Create: `test/admin/english-first.test.ts`, `test/actions/tree.test.ts`, `e2e/admin-cms.spec.ts`, `e2e/admin-records.spec.ts`
- Modify: none (Phase 3's `e2e/fixtures.ts` and `workers: 1` config are used as they are; the `/media` middleware change is in Task 4.1).

**Interfaces:**

- Consumes: the whole admin from Tasks 4.1–4.10; `login(page)` and `resetAuthState()` from Phase 3's `e2e/fixtures.ts`; the built server on `tmp/e2e-data` (Phase 2's `webServer.command` migrates a fresh database per run).
- Produces: the parent's Review Focus 2 test `"saving an English unpublish is rejected while French is published"` for posts (and the same rule for projects), the action-tree guard test (A1), and the owner flows from the spec's Playwright smoke item 1.

- [ ] **Step 1: Write the English-first tests.** The three tests need no new production code; they pin the rule through the real save functions of both record types:

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import { getAdminPost, savePostTranslation } from "../../src/lib/server/content/admin/posts";
import {
  getAdminProject,
  saveProjectTranslation,
} from "../../src/lib/server/content/admin/projects";
import { days, makePost, makeProject, T0 } from "../helpers/db";
import { adminDeps, form } from "./helpers";

const postForm = (id: number, fields: Record<string, string>) =>
  form({ id: String(id), locale: "en", title: "Hello", intent: "draft", ...fields });

describe("the English-first rule holds after later edits", () => {
  test("saving an English unpublish is rejected while French is published", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Bonjour", state: "published", publishedAt: days(-1) },
      ],
    });
    const result = await savePostTranslation(deps, postForm(id, { intent: "unpublish" }));
    expect(result).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr" },
    });
    const post = await getAdminPost(deps.db, id, T0);
    expect(post?.statuses.en).toBe("published");
  });

  test("rescheduling English after a scheduled French is rejected", async () => {
    const deps = await adminDeps();
    const id = await makePost(deps.db, {
      translations: [
        { locale: "en", title: "Hello", state: "scheduled", scheduledAt: days(1) },
        { locale: "fr", title: "Bonjour", state: "scheduled", scheduledAt: days(2) },
      ],
    });
    const result = await savePostTranslation(
      deps,
      postForm(id, { intent: "schedule", scheduledAt: days(3).toISOString() }),
    );
    expect(result).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr" },
    });
  });

  test("a project's English unpublish is rejected the same way, and allowed once French is a draft", async () => {
    const deps = await adminDeps();
    const id = await makeProject(deps.db, {
      translations: [
        { locale: "en", title: "Site", state: "published", publishedAt: days(-2) },
        { locale: "fr", title: "Site FR", state: "published", publishedAt: days(-1) },
        { locale: "vi", title: "Site VI", state: "scheduled", scheduledAt: days(4) },
      ],
    });
    const unpublishEnglish = form({
      id: String(id),
      locale: "en",
      title: "Site",
      intent: "unpublish",
    });
    expect(await saveProjectTranslation(deps, unpublishEnglish)).toMatchObject({
      ok: false,
      errors: { form: "Unpublish or reschedule these translations first: fr, vi" },
    });
    for (const locale of ["fr", "vi"]) {
      const draft = form({ id: String(id), locale, title: "Site", intent: "draft" });
      expect(await saveProjectTranslation(deps, draft)).toEqual({ ok: true });
    }
    expect(await saveProjectTranslation(deps, unpublishEnglish)).toEqual({ ok: true });
    expect((await getAdminProject(deps.db, id, T0))?.statuses).toMatchObject({ en: "draft" });
  });
});
```

- [ ] **Step 2: Write the action-tree test.** It imports the real `server` tree. Defined actions are functions with `.orThrow`, so calling `orThrow` with a fake context whose `adminSessionId` is `null` proves every action refuses before touching the form (verified in the spike). If a future action is added without `adminForm`/`requireAdmin`, this test fails, and the names test fails until the parent contract is updated.

<!-- prettier-ignore -->
```ts
import { expect, test } from "vitest";
import { server } from "../../src/actions";

type Action = { orThrow: (this: unknown, input: FormData) => Promise<unknown> };

/** Every action under `node` with its dotted name (a defined action is a function). */
function leaves(node: object, prefix: string): [string, Action][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "function"
      ? [[`${prefix}.${key}`, value as unknown as Action] as [string, Action]]
      : leaves(value, `${prefix}.${key}`),
  );
}
const names = (node: object, prefix: string) => leaves(node, prefix).map(([name]) => name);

test("the admin action tree has exactly the parent contract's names", () => {
  expect(names(server.admin, "admin").sort()).toEqual(
    [
      "ping",
      "profile.save",
      "profile.saveTranslation",
      "experience.create",
      "experience.save",
      "experience.saveTranslation",
      "experience.move",
      "experience.remove",
      "skills.createGroup",
      "skills.saveGroup",
      "skills.saveGroupTranslation",
      "skills.moveGroup",
      "skills.removeGroup",
      "skills.addSkill",
      "skills.saveSkill",
      "skills.moveSkill",
      "skills.removeSkill",
      "resume.saveTranslation",
      "resume.removePdf",
      "tags.create",
      "tags.saveTranslation",
      "tags.remove",
      "projects.create",
      "projects.save",
      "projects.saveTranslation",
      "projects.removeTranslation",
      "projects.addImage",
      "projects.saveImage",
      "projects.moveImage",
      "projects.removeImage",
      "projects.remove",
      "posts.create",
      "posts.save",
      "posts.saveTranslation",
      "posts.removeTranslation",
      "posts.remove",
      "media.upload",
      "markdown.preview",
    ]
      .map((name) => `admin.${name}`)
      .sort(),
  );
});

test("every admin action refuses a request without a session", async () => {
  const anonymous = { locals: { adminSessionId: null } };
  for (const [name, action] of leaves(server.admin, "admin")) {
    await expect(action.orThrow.call(anonymous, new FormData()), name).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  }
});
```

- [ ] **Step 3: Run both.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/english-first.test.ts test/actions/tree.test.ts
```

Expected: `Tests  5 passed (5)` (3 + 2). They pass at once because Tasks 4.1–4.10 implemented the behaviour; to see them fail for the right reason, temporarily change `planPublication` in `publishable.ts` to `return next;` right after `applyIntent` and run again: the two English tests and the project test fail with `expected { ok: true } to match object { ok: false … }`. Restore the file.

- [ ] **Step 4: Write the e2e specs.** The first covers the spec's headline owner flow (create an English post, add French, publish both, check list states and previews), scheduling, the editor preview, uploads and the body limit. Ambiguous locators are already tightened (`exact`, roles) from the spike run.

<!-- prettier-ignore -->
```ts
import { expect, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

test.beforeEach(async () => {
  await resetAuthState();
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(56),
]);

test("owner creates an English post, adds French, publishes both and previews them", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Shipping v5");
  await page.getByRole("button", { name: "Create post" }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/\d+$/);
  const postUrl = new URL(page.url()).pathname;

  // English: body, then publish.
  await page.getByLabel("Excerpt").fill("How v5 shipped");
  await page.getByLabel("Body (Markdown)").fill("Hello **world** <script>alert(1)</script>");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="en"]')).toContainText(
    "Published",
  );
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Missing",
  );

  // A published translation offers Save changes and Unpublish, never Save as draft.
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unpublish" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as draft" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Schedule" })).toHaveCount(0);

  // French: a different slug, published.
  await page.locator('nav[aria-label="Language"] a[data-locale="fr"]').click();
  await expect(page).toHaveURL(/locale=fr/);
  await page.getByLabel("Title (Français)").fill("Livrer la v5");
  await page.getByLabel("Body (Markdown)").fill("Bonjour **le monde**");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Published",
  );

  // English can no longer be unpublished.
  await page.locator('nav[aria-label="Language"] a[data-locale="en"]').click();
  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Unpublish or reschedule these translations first: fr",
  );

  // The list shows both states.
  await page.goto("/admin/posts");
  const row = page.getByRole("listitem").filter({ hasText: "Shipping v5" }).first();
  await expect(row.locator('[data-locale="en"]')).toContainText("Published");
  await expect(row.locator('[data-locale="fr"]')).toContainText("Published");
  await expect(row.locator('[data-locale="vi"]')).toContainText("Missing");

  // Previews render stored, sanitized HTML.
  const id = postUrl.split("/").pop();
  await page.goto(`/admin/preview/post/${id}/en`);
  await expect(page.getByTestId("preview-title")).toHaveText("Shipping v5");
  await expect(page.getByTestId("preview-body").locator("strong")).toHaveText("world");
  expect(await page.getByTestId("preview-body").innerHTML()).not.toContain("script");
  await page.goto(`/admin/preview/post/${id}/fr`);
  await expect(page.getByTestId("preview-title")).toHaveText("Livrer la v5");
  expect((await page.request.get(`/admin/preview/post/${id}/vi`)).status()).toBe(404);
});

test("a post can be scheduled from the local-time input", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Coming later");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Publish at (your local time)").fill("2099-01-02T10:30");
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="en"]')).toContainText(
    "Scheduled",
  );
  await expect(page.getByRole("button", { name: "Publish now" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as draft" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Scheduled" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Coming later" })).toBeVisible();
  await page.goto("/admin/posts");
});

test("a 3 MB portrait is accepted (the action body limit covers the 5 MB image cap)", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/profile");
  await page.locator('input[name="portrait"]').setInputFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024, 7)]),
  });
  await page.getByRole("button", { name: "Save email, links and portrait" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});

test("the markdown editor previews through the action", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Preview me");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Body (Markdown)").fill("# Title\n\n[x](javascript:alert(1))");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("md-preview").locator("h1")).toHaveText("Title");
  expect(await page.getByTestId("md-preview").innerHTML()).not.toContain("javascript:");
});

test("a profile portrait uploads through a multipart form and is served from /media", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/profile");
  await page.getByLabel("Public email").fill("me@example.test");
  await page
    .locator('input[name="portrait"]')
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Save email, links and portrait" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const src = await page.locator("img").first().getAttribute("src");
  expect(src).toMatch(/^\/media\/[a-f0-9]{32}\.png$/);
  const response = await page.request.get(src as string);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  // page.request carries the signed-in cookie: /media must still be cacheable (middleware skips the session).
  expect(response.headers()["cache-control"]).toContain("immutable");
  expect((await page.request.get("/media/not-a-key.png")).status()).toBe(404);
});
```

The second covers the other record types:

<!-- prettier-ignore -->
```ts
import { expect, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

test.beforeEach(async () => {
  await resetAuthState();
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(56),
]);
const PDF = Buffer.from("%PDF-1.7\n%e2e\n");

test("tags are created in English and named in French", async ({ page }) => {
  await login(page);
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("Accessibility");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: "Accessibility" });
  await card.getByRole("textbox", { name: "Français" }).fill("Accessibilité");
  await card.getByRole("button", { name: "Save Français name" }).click();
  await expect(card.getByRole("textbox", { name: "Français" })).toHaveValue("Accessibilité");
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("   ");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByText("Enter a tag name.")).toBeVisible();
});

test("experience: add, translate, reorder and delete", async ({ page }) => {
  await login(page);
  await page.goto("/admin/experience");
  for (const [organization, role] of [
    ["Acme", "Engineer"],
    ["Globex", "Lead"],
  ]) {
    await page.getByLabel("Organization").fill(organization);
    await page.getByLabel("Role (English)").fill(role);
    await page.getByLabel("Started (YYYY-MM)").fill("2021-03");
    await page.getByRole("button", { name: "Add experience" }).click();
    await expect(page).toHaveURL(/\/admin\/experience\/\d+$/);
    await page.goto("/admin/experience");
  }
  await page.getByRole("button", { name: "Move Globex up" }).click();
  await expect(page.getByRole("listitem").first()).toContainText("Globex");
  await page.getByRole("link", { name: /Engineer · Acme/ }).click();
  await page.locator('nav[aria-label="Language"] a[data-locale="fr"]').click();
  await page.getByLabel("Role", { exact: true }).fill("Ingénieur");
  await page.getByRole("button", { name: "Save FR text" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Saved",
  );
  await page.getByText("Delete experience", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete experience" }).click();
  await expect(page).toHaveURL(/\/admin\/experience$/);
  await expect(page.getByText("Engineer · Acme")).toHaveCount(0);
});

test("skills: group, skill, French name and reorder", async ({ page }) => {
  await login(page);
  await page.goto("/admin/skills");
  await page.getByLabel("Group name (English)").last().fill("Languages");
  await page.getByRole("button", { name: "Add group" }).click();
  await page.getByLabel("Add a skill").first().fill("TypeScript");
  await page.getByRole("button", { name: "Add skill" }).first().click();
  await page.getByLabel("Add a skill").first().fill("Go");
  await page.getByRole("button", { name: "Add skill" }).first().click();
  await page.getByRole("button", { name: "Move Go up" }).click();
  await expect(page.getByLabel(/^Skill name/).first()).toHaveValue("Go");
  await page.getByRole("textbox", { name: "Group name (Français)" }).fill("Langages");
  await page.getByRole("button", { name: "Save Français group name" }).click();
  await expect(page.getByRole("textbox", { name: "Group name (Français)" })).toHaveValue(
    "Langages",
  );
});

test("résumé: a French PDF uploads and can be removed", async ({ page }) => {
  await login(page);
  await page.goto("/admin/resume?locale=fr");
  await page.getByLabel("Title").fill("CV");
  await page.locator('input[name="pdf"]').setInputFiles({
    name: "cv.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await page.getByRole("button", { name: "Save FR résumé" }).click();
  const link = page.getByRole("link", { name: "open PDF" });
  await expect(link).toBeVisible();
  const response = await page.request.get((await link.getAttribute("href")) as string);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toBe("inline");
  await page.getByRole("button", { name: "Remove the FR PDF" }).click();
  await expect(page.getByRole("link", { name: "open PDF" })).toHaveCount(0);
});

test("a project gets details, a tag, a gallery image and a featured position", async ({ page }) => {
  await login(page);
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("Web");
  await page.getByRole("button", { name: "Create tag" }).click();
  await page.goto("/admin/projects/new");
  await page.getByLabel("English title of the new project").fill("Portfolio v5");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/admin\/projects\/\d+$/);
  await page.getByLabel("Role").fill("Lead");
  await page.getByLabel("Started (YYYY-MM)").fill("2026-12");
  await page.getByLabel("Live URL").fill("ftp://example.test");
  await page.getByLabel("Web").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Enter a full URL starting with http:// or https://.")).toBeVisible();
  await expect(page.getByLabel("Role")).toHaveValue("Lead");
  await page.getByLabel("Live URL").fill("https://example.test");
  await page.getByLabel("Featured position").selectOption("1");
  await page.getByLabel("Web").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByLabel("Featured position")).toHaveValue("1");
  await expect(page.getByLabel("Web")).toBeChecked();

  for (const name of ["one.png", "two.png"]) {
    const buffer = Buffer.concat([PNG, Buffer.from(name)]);
    await page
      .locator('input[name="image"]')
      .setInputFiles({ name, mimeType: "image/png", buffer });
    await page.getByRole("button", { name: "Add image" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Move image up" })).toHaveCount(2);
  await page.getByRole("button", { name: "Move image up" }).last().click();
  await page.getByLabel("Alt text").first().fill("Home page");
  await page.getByRole("button", { name: "Save alt text" }).first().click();
  await expect(page.getByLabel("Alt text").first()).toHaveValue("Home page");
  await page.getByText("Remove image", { exact: true }).first().click();
  await page.getByRole("button", { name: "Yes, remove image" }).click();
  await expect(page.getByRole("button", { name: "Save alt text" })).toHaveCount(1);

  await page.goto("/admin/projects");
  const row = page.getByRole("listitem").filter({ hasText: "Portfolio v5" }).first();
  await expect(row).toContainText("Featured #1");
  await expect(row.locator('[data-locale="en"]')).toContainText("Draft");
});
```

- [ ] **Step 5: Run the e2e suite.**

<!-- prettier-ignore -->
```bash
pnpm e2e        # Linux or CI
pnpm e2e:docker # macOS host
```

Expected: `30 passed`: Phase 3's 12 auth specs, Phase 1's 8 smoke specs and 10 new specs (`admin-cms.spec.ts` 5, `admin-records.spec.ts` 5). The specs share one database and one client address with the auth specs (`workers: 1`), and `resetAuthState()` clears sessions before each test. Do not run them against installed Chrome on the macOS host.

- [ ] **Step 6: Run the gate and commit.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
git add test/admin/english-first.test.ts test/actions e2e/admin-cms.spec.ts e2e/admin-records.spec.ts
git commit -m "test(admin): English-first rule, action guard tree and owner browser flows"
```

Expected: `EXIT=0`.

### Task 4.12: Docs and gates for Phase 4

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update `README.md`.** Reword line 3: replace "with a single-owner admin (coming in later phases)" by "with a single-owner admin (the public pages come in later phases)". In the bullet that says "`/admin` is a placeholder dashboard in an English admin shell", replace that sentence with "`/admin` is the dashboard of the English admin shell (see the admin bullets below)". Then, in "What works today", append (document only what works):

<!-- prettier-ignore -->
```markdown
- The admin (`/admin`, English, behind the sign-in) manages all content: profile (email, links, portrait, text per language), experience and skills (ordered), résumé (title, description, PDF per language), tags (names per language), projects (details, tags, cover, gallery, featured position) and posts. Each project and post has per-language tabs showing Missing / Draft / Scheduled / Published.
- Saving a translation can draft, publish, schedule or unpublish it. A French or Vietnamese translation cannot be public or scheduled before the English one, and English cannot be unpublished or pushed later while another language depends on it; the error names the languages to fix first. Slugs are generated from titles (diacritics stripped) and changing a published slug needs a confirmation.
- Markdown (with a live preview) is rendered, sanitized and highlighted when you save; public pages will only ever show the stored HTML. `/admin/preview/<project|post>/<id>/<locale>` shows any translation regardless of state.
- Images (JPEG, PNG, WebP, AVIF, up to 5 MB) and résumé PDFs (up to 10 MB) are checked by content, stored under unguessable content-addressed names in `DATA_DIR/uploads` and served from `/media/<name>`. Removing a record or link does not delete the file.
- The dashboard lists drafts, scheduled items, unread messages and failed email deliveries (messages arrive with the contact form in a later phase).
```

- [ ] **Step 2: Run every gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
pnpm e2e         # Linux/CI; on the macOS host: pnpm e2e:docker
```

Expected: `EXIT=0`; the full Vitest run is 37 files, 176 tests; the e2e run ends `30 passed` with no failures. `bash scripts/image-smoke.sh` is not needed: this phase changes no Dockerfile, compose file or startup script (the data folder already contains `uploads/` from Phase 2).

- [ ] **Step 3: Owner checks** (once, by hand, with the real data folder: `pnpm build`, `pnpm --silent admin:hash`, set `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` in `.env`, then `pnpm start`):

- Sign in on a phone-width window; create a post, write markdown with a code block, press Preview, save as draft, then Publish. Check the list badges and the preview page.
- Add a French translation with its own title; publish it; try Unpublish on English and read the error.
- Schedule a post from the local-time input; check the dashboard shows it with a UTC time and the post edit page shows the date back in your zone.
- Upload a portrait (a real photo under 5 MB), a project cover and two gallery images; reorder them; open `/media/<key>` directly while signed in (it is cached, not `no-store`).
- Upload a résumé PDF for English; open it from the admin; remove it.
- With JavaScript disabled in the browser, repeat "create a post and publish it": it still works (the editor is a plain textarea, the schedule input is labelled UTC).

- [ ] **Step 4: Commit.**

<!-- prettier-ignore -->
```bash
git add README.md
git commit -m "docs: describe the admin CMS"
```

No push, PR or merge without the owner. PR title `YYYY.MM.DD - Portfolio v5 Admin CMS`; body Summary / Evidence (gate outputs above) / Merge Danger (largest phase: new `actionBodySizeLimit` of 12 MB in `astro.config.mjs`; files are written to `DATA_DIR/uploads` and never deleted; the admin nav's Messages link is a 404 until Phase 7).

## Self-review

- **Spec coverage (this phase).** §6 admin routes: dashboard, projects, posts (list/new/edit), tags, profile, experience, skills, résumé and the preview route (Tasks 4.3–4.10); messages are Phase 7. §7 content model: every record type with translations; projects' cover, gallery (ordered), tags, featured position; slugs auto-generated and warned on change; English required; English-first after later edits (4.1 plan, 4.11 tests); unpublish keeps the slug; scheduled stored as UTC with a local-time input and a UTC-labelled fallback. §7 markdown: rendered, sanitized and highlighted on save and in preview through one pipeline. §10: English-only, mobile-first stacked forms, works without JS, islands only where useful (editor + preview, schedule input, image preview; the tag picker is plain checkboxes), dashboard of drafts/scheduled/unread/failed, destructive actions confirm via `<details>`, validation errors preserve input, uploads allow-listed and byte-checked with size caps. §5 adapter: all file access through `Storage`; `/media/:key` with long cache headers. §13: Vitest for every domain write, Playwright smoke item 1.
- **Deliberately not here.** Deleting stored files, an image library, a tag-picker island, TOTP, the public pages (Phases 5–6), the messages inbox and `admin.messages.*` actions (Phase 7), swapping the preview to the public components (Phase 6).
- **Required tests present verbatim.** `saving an English unpublish is rejected while French is published` (Task 4.11, `english-first.test.ts`); `every admin action refuses a request without a session` and `the admin action tree has exactly the parent contract's names` (4.11); A2 and A3 tests as listed in Review Focus.
- **Placeholder scan.** Every code block is a file that ran in the re-verification on master `fc04dd7` (see Checked); every command has an expected result. The only conditional step is the optional RED demonstration in Task 4.11 Step 3.
- **Contract names.** The `server.admin` tree matches the parent exactly (verified by a test); `FormResult`, `parseForm`, `requireAdmin`, `applyIntent`, `checkPublishOrder`, `displayState`, `validateUpload`, `contentKey`, `MEDIA_KEY`, `renderMarkdown`, `slugify`, `uniqueSlug`, `getStorage`, `getDb`, `createTestDb` and the three island props are used as the parent and Phases 2–3 define them. Deviations are listed below.
- **Size.** This is the largest phase because it carries complete code for eight record types. Repetition is limited by sharing `publishable.ts`, `PublishableForm`/`PublishableList`/`LocaleTabs`/`DeleteConfirm`/`MoveButtons`/`TextField` and `adminForm`.

## Parent plan changes

Already in the parent (`docs/superpowers/plans/2026-12-14-portfolio-v5.md`), nothing to do:

1. `media.upload` returns `{ ok: true, data: { key } }` and `markdown.preview` returns `{ html }` with `BAD_REQUEST` over 200 000 characters (Actions tree, lines 567–568).
2. `security.actionBodySizeLimit: 12 * 1024 * 1024` (Verified toolchain fact 3, line 38).
3. The `adminForm` comment in the Actions tree (line 569).
4. The singular preview `type`, the checkbox tag picker and the UTC-labelled no-JS schedule input (Admin routes and islands, lines 580–582).
5. `src/lib/server/media.ts`, `src/lib/admin/{form-state,ui}.ts` and `src/components/admin/*` (line 582).

Applied together with this revision (same commit as the plan):

6. The `saveGroup` ≡ `saveGroupTranslation` note in the Actions tree (line 544).
7. `src/actions/admin/_form.ts` and `test/admin/helpers.ts` in the directory layout (line 97).
8. One sentence under **Uploads** (line 268): `/media` skips the session lookup, so signed-in requests keep the immutable cache headers, and an action posted to a `/media/` path still needs a session. The branch-name pattern in Global Constraints is now `-portfolio-v5-phase-<n>-<slug>`.

Nothing else remains.
