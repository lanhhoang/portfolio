# Portfolio v5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan phase by phase. Work from the phase files listed in the phase index; this parent holds the shared contracts. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build portfolio v5: a public portfolio and blog in English, French and Vietnamese plus a single-owner admin CMS, shipped as one Docker container on the owner's home Linux box (LAN only), with code kept portable to Cloudflare Workers.

**Architecture:** Astro 7 SSR monolith (`output: "server"`, `@astrojs/node` standalone). Public pages are server-rendered Astro with almost no client JS; the admin is Astro pages plus HTML forms handled by Astro Actions, with three small Svelte 5 islands. SQLite through Drizzle on `@libsql/client` (async, `batch`, same shape as D1). Domain logic is plain TypeScript modules that take their dependencies (`db`, `now`, `storage`, `mailer`) as arguments, so Vitest tests them without Astro. Only `src/lib/server/context.ts` reads `astro:env` and only `src/lib/server/node/**` imports Node built-ins.

**Tech Stack:** Node 24, pnpm 12, Astro 7.5, Svelte 5, Tailwind CSS 4 (`@tailwindcss/vite`), Drizzle ORM 0.45 + drizzle-kit 0.31, `@libsql/client` 0.18, marked 18 + marked-highlight + highlight.js + sanitize-html, Vitest 5, Playwright 1.66, Biome 2.6, TypeScript ~6.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

---

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-portfolio-v5-phase-<n>-<slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders, and `test/middleware.test.ts`, which imports `src/middleware.ts` (resolved by `getViteConfig`).
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `npx --yes prettier@3 --check <file>`.

## Verified toolchain facts (spike, 2026-12-14, throwaway app)

Every phase relies on these; do not rediscover them.

1. `typescript@~6` is required; TS 7 breaks `@astrojs/check` and `@astrojs/svelte` peers.
2. pnpm 12 refuses unapproved build scripts: `pnpm-workspace.yaml` needs `allowBuilds: { esbuild: true }` (add others only if install fails naming them). pnpm 12's `minimumReleaseAge` may require a `minimumReleaseAgeExclude` entry for a just-released package; add it there, never lower the age globally.
3. `astro.config.mjs`: `output: "server"`, `adapter: node({ mode: "standalone" })`, `integrations: [svelte()]`, `security: { checkOrigin: true, csp: true, actionBodySizeLimit: 12 * 1024 * 1024 }` (`actionBodySizeLimit` from Phase 4: Astro's default 1 MB action body limit returns 413 on uploads), `vite: { plugins: [tailwindcss()] }`, `env: { schema: {...} }`. `svelte.config.js` uses `vitePreprocess()`. `tsconfig.json` extends `astro/tsconfigs/strict`. `src/styles/global.css` starts with `@import "tailwindcss";`. Build output runs with `PORT=… HOST=… node dist/server/entry.mjs`.
4. `security.csp: true` emits a `content-security-policy` header with hashes for Astro-processed (hoisted/hydration) scripts and styles, but **not** for `<script is:inline>`, and `Astro.csp.insertScriptHash` from a layout has no effect (headers are already sent). Register the no-flash theme script hash in config: `security.csp: { scriptDirective: { hashes: [themeHash] } }` (Phase 5 Task 5.4). Phase 7 adds Turnstile statically: `scriptDirective.resources: ["'self'", "https://challenges.cloudflare.com"]` (`resources` replaces the default `'self'`, so list it) and `directives: ["frame-src https://challenges.cloudflare.com"]`.
5. `checkOrigin: true`: same-origin form POST → 200; foreign `Origin` → 403.
6. Astro Actions: `defineAction({ accept: "form", handler: async (formData, context) => … })` **without** an `input` schema receives raw `FormData`; returning `{ ok: false, errors, values }` lets the page re-render with preserved input via `Astro.getActionResult(actions.x)`; on success the page does `return Astro.redirect(...)` (302, Post/Redirect/Get). Forms use `method="POST" action={actions.x}`; uploads add `enctype="multipart/form-data"` and arrive as `File`.
7. Actions run when posted to **any** page path (`?_action=<name>`) and through `POST /_actions/<name>`. Middleware can read the name with `getActionContext(context).action?.name` (`import { getActionContext } from "astro:actions"`).
8. A page or endpoint returning `new Response(null, { status: 404 })` renders `src/pages/404.astro` with status 404; so does any unmatched path.
9. Middleware: `defineMiddleware` from `astro:middleware`; `context.params.locale` is set for `src/pages/[locale]/**`; headers can be set on `await next()`'s response.
10. Drizzle: `drizzle(client, { casing: "snake_case", schema })` from `drizzle-orm/libsql`, and `casing: "snake_case"` in `drizzle.config.ts` (`dialect: "sqlite"`, `out: "./drizzle"`, `migrations: { prefix: "timestamp" }` so files are `<UTC YYYYMMDDHHmmss>_<name>.sql`). `text({ enum: [...] })`, `integer({ mode: "timestamp_ms" })`, indexes as the table's third argument array. `drizzle-kit generate` writes SQL to `drizzle/`. `migrate(db, { migrationsFolder: "./drizzle" })` from `drizzle-orm/libsql/migrator` is async.
11. `@libsql/client` `createClient({ url: "file:<path>" })` or `":memory:"`; `foreign_keys` is ON by default; `db.batch([...])` rolls back entirely on a constraint error. `better-sqlite3` is unsuitable (sync only, no `batch`, async transactions throw).
12. `astro:env`: declare in `env.schema` with `envField.string({ context: "server", access: "secret", optional: true | default })`; read with `import { NAME } from "astro:env/server"` (works at runtime from `process.env`). `getSecret("X")` ignores schema defaults; do not use it.
13. Markdown: `new Marked(markedHighlight({ emptyLangClass: "hljs", langPrefix: "hljs language-", highlight: (code, lang) => hljs.highlight(code, { language: hljs.getLanguage(lang) ? lang : "plaintext" }).value }))` with `highlight.js/lib/common`, then `.use({ renderer: { html: () => "" } })` drops raw HTML; `sanitize-html` with `allowedSchemes: ["http", "https", "mailto"]` strips `javascript:` links.
14. PBKDF2-SHA256 100 000 iterations via `crypto.subtle.deriveBits` takes ~50 ms on the owner's Intel Mac (fine on Node; a Workers-phase risk already named in spec §11).
15. Vitest: `vitest.config.ts` starts with `/// <reference types="vitest/config" />` (else `astro check` fails with `ts(2353): 'test' does not exist in type 'UserConfig'`) and exports `getViteConfig({ test: {...} })` from `astro/config`. `experimental_AstroContainer` from `astro/container` renders `.astro` components in tests. libsql `:memory:` works in Vitest.
16. Playwright `webServer: { command, url, env }` against the built server works.
17. Biome 2.6 with the alf config checks `.astro`/`.svelte` (e.g. flags `useButtonType`). `node file.ts` runs TypeScript directly on Node 24 (type stripping), used for `scripts/*.ts`.
18. pnpm 12 writes `pnpm-lock.yaml` with mode `0600`; the Dockerfile copies manifests with `COPY --chmod=644` or `pnpm start` fails as uid 65532 with `ERR_PNPM_LOCKFILE_READ_FILE`.
19. Drizzle's `exists(sql`…`)` does not parenthesize a raw fragment; write `sql`exists (select …)`` instead.
20. **Host and origin on the LAN.** With `security.allowedDomains` empty, `@astrojs/node` ignores the `Host` header and builds `Astro.url`/`context.url` as `http://localhost:<PORT>`, and ignores `X-Forwarded-*` (so `clientAddress` is the socket address). `checkOrigin` accepts a POST when `Sec-Fetch-Site` is `same-origin`/`none` (every current browser sends it), otherwise compares `Origin` with that localhost origin. Consequences: real browser forms work from `http://192.168.x.y:4321` (verified 302); test or `curl` POSTs must send `Sec-Fetch-Site: same-origin` (an `Origin` header alone to `127.0.0.1` or a LAN IP gets 403); absolute URLs (canonical, `hreflang`, sitemap, OG, JSON-LD, emails) are built from `siteUrl()`, never from `Astro.url.origin`; redirects use paths. Playwright's Chromium sends `Sec-Fetch-Site`, so e2e is unaffected.

---

## Directory layout and file boundaries

| Path                                                                                           | Responsibility                                                                                                                       | Phase         |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| `astro.config.mjs`, `svelte.config.js`                                                         | Astro config, env schema, CSP, adapter                                                                                               | 1             |
| `biome.json`, `tsconfig.json`                                                                  | Lint/format, strict TS                                                                                                               | 1             |
| `vitest.config.ts`, `playwright.config.ts`                                                     | Test runners                                                                                                                         | 1             |
| `Dockerfile`, `compose.yaml`, `.dockerignore`                                                  | Image and LAN runtime                                                                                                                | 1             |
| `scripts/image-smoke.sh`, `scripts/e2e-docker.sh`                                              | Image smoke, macOS e2e                                                                                                               | 1             |
| `.github/workflows/quality.yml`, `.github/dependabot.yml`                                      | CI                                                                                                                                   | 1             |
| `.env.example`                                                                                 | Documents compose/runtime env (`SITE_URL`, `PORT_BIND`, `HOST_DATA_DIR`, `APP_UID`, `APP_GID`); later phases append                  | 1, 3, 7       |
| `src/env.d.ts`                                                                                 | `App.Locals` (`locale` from Phase 1, `adminSessionId` from Phase 3)                                                                  | 1, 3          |
| `src/middleware.ts`                                                                            | Locale guard, locale cookie, admin guard, security headers                                                                           | 1, 3          |
| `src/lib/i18n/locales.ts`                                                                      | `LOCALES`, `Locale`, `isLocale`, `pickLocale`                                                                                        | 1             |
| `src/pages/index.ts`, `src/pages/healthz.ts`, `src/pages/404.astro`                            | `/` redirect, health, not-found                                                                                                      | 1, 2          |
| `src/lib/server/db/schema.ts`                                                                  | Drizzle schema (all tables, below)                                                                                                   | 2             |
| `src/lib/server/db/client.ts`                                                                  | `type Db`, `createDb(url)`                                                                                                           | 2             |
| `drizzle/`, `drizzle.config.ts`                                                                | Generated SQL migrations                                                                                                             | 2             |
| `scripts/migrate.mjs`                                                                          | Runs migrations against `DATA_DIR` before the server starts                                                                          | 2             |
| `src/lib/server/context.ts`                                                                    | Composition root: `getDb()`, `getStorage()`, `getMailer()` from `astro:env/server`                                                   | 2, 7          |
| `src/lib/server/storage.ts`                                                                    | `Storage` interface, `memoryStorage()` for tests                                                                                     | 2             |
| `src/lib/server/node/fs-storage.ts`                                                            | `fsStorage(dir)` (Node only)                                                                                                         | 2             |
| `src/lib/server/content/publishing.ts`                                                         | `publicWhere`, `effectiveDate`, `checkPublishOrder`, `applyIntent`                                                                   | 2             |
| `src/lib/server/content/public.ts`                                                             | All public read queries                                                                                                              | 2, 6          |
| `src/lib/content/slug.ts`                                                                      | `slugify`, `uniqueSlug`                                                                                                              | 2             |
| `src/lib/content/markdown.ts`                                                                  | `renderMarkdown`                                                                                                                     | 2             |
| `src/lib/content/uploads.ts`                                                                   | `validateUpload`, `contentKey`                                                                                                       | 2             |
| `src/lib/server/crypto.ts`                                                                     | `sha256Hex`, `randomToken`, `timingSafeEqual`, base64url helpers                                                                     | 2             |
| `test/helpers/db.ts`                                                                           | `T0`, `days`, `createTestDb()`, `makeProject/Post/Tag/Profile/Experience/SkillGroup/Resume` (signatures in Phase 2 Task 2.1)         | 2             |
| `src/lib/server/auth/password.ts`                                                              | `hashPassword`, `verifyPassword`                                                                                                     | 3             |
| `src/lib/server/auth/session.ts`                                                               | `createSession`, `validateSession`, `deleteSession`, cookie options                                                                  | 3             |
| `src/lib/server/auth/throttle.ts`                                                              | Login throttling                                                                                                                     | 3             |
| `src/lib/server/auth/guard.ts`                                                                 | `adminGuardDecision`, `requireAdmin`                                                                                                 | 3             |
| `src/lib/server/auth/login.ts`                                                                 | `attemptLogin`, `safeNext`, dummy hash                                                                                               | 3             |
| `scripts/admin-hash.ts`                                                                        | `pnpm admin:hash`                                                                                                                    | 3             |
| `src/lib/server/forms.ts`                                                                      | `parseForm` (zod over `FormData`), `FormResult` type                                                                                 | 3             |
| `src/actions/index.ts`                                                                         | `server = { auth, admin, contact }`                                                                                                  | 3, 4, 7       |
| `src/actions/auth.ts`, `src/actions/admin/*.ts`                                                | Action definitions; thin wrappers over domain modules                                                                                | 3, 4          |
| `src/actions/admin/_form.ts`, `test/admin/helpers.ts`                                          | `adminForm` helper (guards and wires every admin form action); shared test helpers `adminDeps()`, `form()`, `pngFile()`, `pdfFile()` | 4             |
| `src/lib/server/content/admin/*.ts`                                                            | Admin domain writes per record type                                                                                                  | 4             |
| `src/layouts/AdminLayout.astro`, `src/components/admin/**`                                     | Admin shell and form components                                                                                                      | 3, 4          |
| `src/components/admin/*.svelte`                                                                | Islands: `MarkdownEditor`, `ScheduleInput`, `ImagePreview`                                                                           | 4             |
| `src/pages/admin/**`                                                                           | Admin pages                                                                                                                          | 3, 4          |
| `src/pages/media/[key].ts`                                                                     | Serves stored files                                                                                                                  | 4             |
| `DESIGN.md`, `src/styles/global.css`                                                           | Design system and tokens                                                                                                             | 5             |
| `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `src/lib/i18n/t.ts`                                 | Public UI strings                                                                                                                    | 5             |
| `src/layouts/PublicLayout.astro`, `src/components/public/**`                                   | Public shell and components                                                                                                          | 5, 6          |
| `src/pages/[locale]/**`                                                                        | Public pages                                                                                                                         | 5, 6, 7       |
| `src/pages/sitemap.xml.ts`, `src/pages/robots.txt.ts`                                          | SEO                                                                                                                                  | 6             |
| `src/lib/server/seo.ts`                                                                        | Canonical, `hreflang`, JSON-LD builders                                                                                              | 6             |
| `src/lib/i18n/format.ts`                                                                       | `formatDate`, `formatYearMonth`, `formatPeriod`, `isoDate` (UTC, per locale)                                                         | 6             |
| `src/lib/public/articles.ts`                                                                   | `ProjectArticleData`, `PostArticleData` (shared by public pages and admin preview)                                                   | 6             |
| `src/lib/server/resume-pdf.ts`                                                                 | `resumePdfResponse` (streams the stored résumé PDF)                                                                                  | 6             |
| `src/lib/routes.ts`                                                                            | `routes` (public paths per locale; Phase 6 adds `resumePdf`)                                                                         | 5, 6          |
| `src/lib/public/owner.ts`                                                                      | `Owner`, `ownerFrom(profile)` (what the footer shows)                                                                                | 5             |
| `src/lib/server/mailer.ts`, `src/lib/server/turnstile.ts`, `src/lib/server/content/contact.ts` | Contact                                                                                                                              | 7             |
| `scripts/backup.mjs`, `docs/operations.md`                                                     | Backups, runbook                                                                                                                     | 8             |
| `scripts/restore-drill.sh`, `test/scripts/backup.test.ts`                                      | Restore drill on throwaway volumes; rotation tests                                                                                   | 8             |
| `test/**/*.test.ts`                                                                            | Vitest                                                                                                                               | all           |
| `e2e/**/*.spec.ts`, `e2e/fixtures.ts`                                                          | Playwright                                                                                                                           | 1, 3, 4, 6, 7 |

---

## Shared contracts

Phase files implement these exactly. If a phase needs to change one, change it here in the same commit.

### Environment (`astro.config.mjs` `env.schema`, all `context: "server", access: "secret"`)

| Name                                         | Kind                                      | Phase | Notes                                                   |
| -------------------------------------------- | ----------------------------------------- | ----- | ------------------------------------------------------- |
| `DATA_DIR`                                   | string, default `"./data"`                | 1     | SQLite file `portfolio.db` and `uploads/` live here     |
| `SITE_URL`                                   | string, default `"http://localhost:4321"` | 1     | Absolute URLs (canonical, sitemap, OG, emails)          |
| `ADMIN_EMAIL`                                | string, optional                          | 3     | Login refused when unset                                |
| `ADMIN_PASSWORD_HASH`                        | string, optional                          | 3     | Output of `pnpm admin:hash`; login refused when unset   |
| `RESEND_API_KEY`                             | string, optional                          | 7     | Unset → console mailer                                  |
| `MAIL_FROM`                                  | string, optional                          | 7     | Resend sender, e.g. `Portfolio <portfolio@example.com>` |
| `CONTACT_TO`                                 | string, optional                          | 7     | Owner inbox                                             |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | string, optional                          | 7     | Both set → Turnstile on                                 |

Phase 8 adds `BACKUP_DIR` (default `/backups`), `BACKUP_KEEP` (default 7) and `HOST_BACKUP_DIR` (compose bind for `/backups`). Only `scripts/backup.mjs` and `compose.yaml` read them, not Astro.

### Scripts (`package.json`)

`dev` (`astro dev`), `build` (`astro build`), `start` (`node scripts/migrate.mjs && node dist/server/entry.mjs`), `format` (`biome format --write .`), `format:check` (`biome format .`), `lint` (`biome lint .`), `typecheck` (`astro check`), `test` (`vitest run`), `check` (`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`), `e2e` (`pnpm build && playwright test`), `e2e:docker` (`bash scripts/e2e-docker.sh`), `db:generate` (`drizzle-kit generate`, Phase 2), `admin:hash` (`node scripts/admin-hash.ts`, Phase 3). `packageManager: "pnpm@12.9.1"`, `.nvmrc` `24`, `"type": "module"`.

Phase 1 cannot run `scripts/migrate.mjs` yet; its `start` is `node dist/server/entry.mjs` and Phase 2 prepends the migration.

### Locales (`src/lib/i18n/locales.ts`, Phase 1)

```ts
export const LOCALES = ["en", "fr", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";
export function isLocale(value: unknown): value is Locale;
export const LOCALE_LABELS: Record<Locale, string>; // { en: "English", fr: "Français", vi: "Tiếng Việt" }
/** Cookie wins if valid, then the first supported Accept-Language tag by q-value (primary subtag), then "en". */
export function pickLocale(
  cookie: string | undefined,
  acceptLanguage: string | null,
): Locale;
```

Middleware sets `locale=<l>; Path=/; Max-Age=31536000; SameSite=Lax` on every successful `/:locale/**` response.

### Database schema (`src/lib/server/db/schema.ts`, Phase 2)

Drizzle column names are camelCase in TS, snake_case in SQL. Timestamps are `integer({ mode: "timestamp_ms" })` (`Date` in TS). Calendar dates (experience, project start/end) are `text` `YYYY-MM` or `YYYY-MM-DD` strings. Every FK to a parent uses `onDelete: "cascade"`. Every translation table has `uniqueIndex(<parent>_locale)` on `(parentId, locale)`.

```ts
export const LOCALE_VALUES = ["en", "fr", "vi"] as const;     // same as LOCALES
export const STATES = ["draft", "scheduled", "published"] as const;
export type PublicationState = (typeof STATES)[number];
export const READ_STATES = ["unread", "read", "archived"] as const;
export const DELIVERY_STATES = ["pending", "delivered", "failed"] as const;

projects            { id pk, role text?, startedOn text?, endedOn text?, liveUrl text?, sourceUrl text?,
                      featuredPosition integer?, coverKey text?, createdAt, updatedAt }
project_images      { id pk, projectId fk, key text, alt text not null default "", position integer }
project_translations{ id pk, projectId fk, locale, title, slug, summary text not null default "",
                      bodyMd text not null default "", bodyHtml text not null default "",
                      state default "draft", scheduledAt?, publishedAt?, updatedAt }
                      unique (projectId, locale); unique (locale, slug); index (locale, state, publishedAt)
posts               { id pk, coverKey text?, createdAt, updatedAt }
post_translations   { id pk, postId fk, locale, title, slug, excerpt text not null default "",
                      bodyMd, bodyHtml (as above), state, scheduledAt?, publishedAt?, updatedAt }
                      unique (postId, locale); unique (locale, slug); index (locale, state, publishedAt)
tags                { id pk, createdAt }
tag_translations    { id pk, tagId fk, locale, name, slug }  unique (tagId, locale); unique (locale, slug)
project_tags        { projectId fk, tagId fk }  primary key (projectId, tagId)
post_tags           { postId fk, tagId fk }     primary key (postId, tagId)
profile             { id pk (always 1), email text?, links text not null default "[]" (JSON {label,url}[]),
                      portraitKey text?, updatedAt }
profile_translations{ id pk, profileId fk, locale, displayName, headline, intro text default "",
                      bioMd, bioHtml (default ""), availability text default "" }
experiences         { id pk, organization, organizationUrl text?, location text default "",
                      startedOn text, endedOn text?, position integer }
experience_translations { id pk, experienceId fk, locale, role, summaryMd, summaryHtml (default "") }
skill_groups        { id pk, position integer }
skill_group_translations { id pk, skillGroupId fk, locale, name }
skills              { id pk, skillGroupId fk, name, position integer }
resume              { id pk (always 1), updatedAt }
resume_translations { id pk, resumeId fk, locale, title, description text default "", pdfKey text? }
contact_messages    { id pk, name, email, subject, body, locale, ipHash,
                      readState text enum ["unread","read","archived"] default "unread",
                      deliveryState text enum ["pending","delivered","failed"] default "pending",
                      deliveredAt?, lastError text?, createdAt }
                      index (ipHash, createdAt); index (readState, createdAt)
admin_sessions      { id pk, tokenHash text unique, createdAt, expiresAt, lastSeenAt }
login_attempts      { id pk, ipHash, createdAt }  index (ipHash, createdAt)
```

`src/lib/server/db/client.ts`:

```ts
export type Db = LibSQLDatabase<typeof schema>;
export function createDb(url: string): Db; // drizzle(createClient({ url, timeout: 5_000 }), …): waits for a backup's read lock (Phase 8)
export function databaseReady(db: Db): Promise<boolean>; // select from profile; false on any error (used by /healthz)
```

### Composition root (`src/lib/server/context.ts`)

```ts
export function getDb(): Db; // Phase 2: singleton, `file:${DATA_DIR}/portfolio.db`
export function getStorage(): Storage; // Phase 2: fsStorage(`${DATA_DIR}/uploads`)
export function getMailer(): Mailer; // Phase 7: resendMailer when RESEND_API_KEY+MAIL_FROM, else consoleMailer
export function contactSettings(): {
  to: string | null;
  turnstile: { siteKey: string; secretKey: string } | null; // non-null only when both keys are set
}; // Phase 7
export function siteUrl(): URL; // Phase 2
```

### Storage (`src/lib/server/storage.ts`, Phase 2)

```ts
export interface StoredFile {
  body: Uint8Array;
  contentType: string;
}
export interface Storage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}
export function memoryStorage(): Storage; // tests
// src/lib/server/node/fs-storage.ts
export function fsStorage(dir: string): Storage; // content type from the key's extension
```

### Uploads (`src/lib/content/uploads.ts`, Phase 2)

```ts
export type UploadKind = "image" | "pdf";
export const MEDIA_KEY = /^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/;
export type UploadCheck =
  | {
      ok: true;
      ext: "jpg" | "png" | "webp" | "avif" | "pdf";
      contentType: string;
      bytes: Uint8Array;
    }
  | { ok: false; error: string };
/** Sniffs magic bytes (not the client MIME); images ≤ 5 MB, PDF ≤ 10 MB; empty file → error. */
export function validateUpload(
  file: File,
  kind: UploadKind,
): Promise<UploadCheck>;
/** First 32 hex chars of SHA-256(bytes) + "." + ext. */
export function contentKey(bytes: Uint8Array, ext: string): Promise<string>;
```

`/media/[key].ts` (Phase 4) returns 404 unless `MEDIA_KEY` matches and the file exists; success sets `Cache-Control: public, max-age=31536000, immutable` (the middleware skips the session lookup for `GET`/`HEAD` `/media/` requests, so signed-in requests keep these headers too; an action posted to a `/media/` path still needs a session) and `X-Content-Type-Options: nosniff`; PDFs also `Content-Disposition: inline`.

### Crypto helpers (`src/lib/server/crypto.ts`, Phase 2)

```ts
export function sha256Hex(input: string | Uint8Array): Promise<string>;
export function randomToken(bytes?: number): string; // base64url, default 32 bytes
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
export function toBase64Url(bytes: Uint8Array): string;
export function fromBase64Url(text: string): Uint8Array;
export function hashIp(ip: string): Promise<string>; // sha256Hex(`ip:${ip}`)
```

### Publishing (`src/lib/server/content/publishing.ts`, Phase 2)

```ts
type PublishableTable = typeof projectTranslations | typeof postTranslations;
/** state = 'published' OR (state = 'scheduled' AND scheduled_at <= now) */
export function publicWhere(table: PublishableTable, now: Date): SQL;
/** published → publishedAt; scheduled → scheduledAt; draft → null */
export function effectiveDate(t: { state: PublicationState; scheduledAt: Date | null; publishedAt: Date | null }): Date | null;
/** Display state: scheduled and due counts as published. */
export function displayState(t: {...same}, now: Date): PublicationState;
export interface TranslationTiming { locale: Locale; state: PublicationState; scheduledAt: Date | null; publishedAt: Date | null }
/** For every non-en translation with an effective date, en must have an effective date <= it.
 *  Returns the non-en locales that break the rule. */
export function checkPublishOrder(all: TranslationTiming[]): { ok: true } | { ok: false; blocking: Locale[] };
export type Intent = "draft" | "publish" | "schedule" | "unpublish";
/** Next state fields for an intent. publish keeps an existing publishedAt; schedule requires scheduledAt;
 *  unpublish/draft → draft, clears scheduledAt, keeps publishedAt null. */
export function applyIntent(current: TranslationTiming, intent: Intent, scheduledAt: Date | null, now: Date):
  { ok: true; state: PublicationState; scheduledAt: Date | null; publishedAt: Date | null } | { ok: false; error: string };
```

`applyIntent` errors: `"Choose a date and time to schedule."` (schedule without date) and `"Schedule a time in the future."`; `publish` on a due schedule keeps `scheduledAt` as `publishedAt`.

Admin saves call `applyIntent`, then build the would-be set of all translations and call `checkPublishOrder`; on `{ ok: false }` the save is rejected with "Unpublish or reschedule these translations first: fr, vi" (for an English change) or "Publish English first, or schedule this translation after English" (for a non-English change).

### Slug and markdown (`src/lib/content/*.ts`, Phase 2)

```ts
export function slugify(text: string): string; // NFD, strip marks, đ/Đ → d, œ → oe, æ → ae, lowercase, [^a-z0-9]+ → "-", trim "-", max 80; "" → "untitled"
export function uniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string>; // base, base-2, base-3, …
export function renderMarkdown(md: string): string; // marked + highlight, raw HTML dropped, sanitize-html (http/https/mailto; img src http/https or /media/)
```

### Public queries (`src/lib/server/content/public.ts`, Phase 2 core, Phase 6 extends)

All take `db` and `{ locale, now }` and apply `publicWhere`. Each returns plain objects (no Drizzle rows leaking table internals).

```ts
export interface Alternate {
  locale: Locale;
  slug: string;
}
export interface TagRef {
  slug: string;
  name: string;
}
export interface ProjectCard {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverKey: string | null;
  role: string | null;
  startedOn: string | null;
  endedOn: string | null;
  featured: boolean;
  date: Date;
  tags: TagRef[];
}
export interface ProjectDetail extends ProjectCard {
  bodyHtml: string;
  liveUrl: string | null;
  sourceUrl: string | null;
  images: { key: string; alt: string }[];
  alternates: Alternate[]; /* public translations incl. current */
}
export interface PostCard {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverKey: string | null;
  date: Date;
  tags: TagRef[];
}
export interface PostDetail extends PostCard {
  bodyHtml: string;
  updatedAt: Date;
  alternates: Alternate[];
}
export interface ListFilter {
  locale: Locale;
  now: Date;
  q?: string;
  tag?: string;
  limit?: number;
}

export function listProjects(db: Db, f: ListFilter): Promise<ProjectCard[]>; // featured first (featuredPosition asc), then date desc
export function getProject(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<ProjectDetail | null>;
export function listPosts(db: Db, f: ListFilter): Promise<PostCard[]>; // date desc
export function getPost(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<PostDetail | null>;
export function listTags(
  db: Db,
  a: { locale: Locale; now: Date; kind: "project" | "post" },
): Promise<TagRef[]>; // only tags used by public items in that locale
export function getProfile(
  db: Db,
  locale: Locale,
): Promise<{
  email: string | null;
  links: { label: string; url: string }[];
  portraitKey: string | null;
  translation: {
    displayName: string;
    headline: string;
    intro: string;
    bioHtml: string;
    availability: string;
  } | null;
  locales: Locale[]; /* locales with a profile translation */
}>;
export function listExperience(
  db: Db,
  locale: Locale,
): Promise<
  {
    id: number;
    organization: string;
    organizationUrl: string | null;
    location: string;
    startedOn: string;
    endedOn: string | null;
    role: string;
    summaryHtml: string;
  }[]
>; // only translated rows; position asc, then id asc (owner's manual order)
export function listSkillGroups(
  db: Db,
  locale: Locale,
): Promise<{ id: number; name: string; skills: string[] }[]>; // only translated groups, by position
export function getResume(
  db: Db,
  locale: Locale,
): Promise<{
  title: string;
  description: string;
  pdfKey: string | null;
  updatedAt: Date;
} | null>;
```

Phase 6 adds sitemap reads to `public.ts`, behind `publicWhere` (Phase 6 Task 6.1):

```ts
export type PublicKind = "project" | "post";
export interface PublicDocument {
  id: number;
  alternates: Alternate[]; // public translations only, LOCALES order
  updatedAt: Date; // newest updatedAt among the public translations
}
export interface SitemapData {
  profileLocales: Locale[];
  resumeLocales: Locale[];
  projectLocales: Locale[];
  postLocales: Locale[];
  projects: PublicDocument[];
  posts: PublicDocument[];
}

export function listPublicLocales(
  db: Db,
  a: { now: Date; kind: PublicKind },
): Promise<Locale[]>; // locales with at least one public translation, LOCALES order
export function listPublicDocuments(
  db: Db,
  a: { now: Date; kind: PublicKind },
): Promise<PublicDocument[]>; // one per project or post with a public translation
export function listResumeLocales(db: Db): Promise<Locale[]>; // locales with a résumé translation
export function getSitemapData(db: Db, now: Date): Promise<SitemapData>;
```

`getProject` (`liveUrl`, `sourceUrl`) and `listExperience` (`organizationUrl`) return only http(s) URLs, like the profile links. `SeoHead.astro` (Phase 6) takes its own `alternates` for `hreflang` (only locales with public content), separate from the switcher, which may get `"all"`; a page with one public translation emits no `hreflang`. Phase 6 Task 6.9 supersedes Phase 4's preview rendering and renames the preview test ids to `article-title`/`article-body` (the id swap in Phase 4's e2e ships in the same task).

`export function likePattern(q: string | undefined): string | null;` builds the search pattern (null for blank).

Search (`q`): trimmed, max 100 chars, `LIKE` with `%`, `_`, `\` escaped (`ESCAPE '\'`), over title, summary/excerpt and bodyMd, within the locale. Tag (`tag`): a localized tag slug in the same locale; unknown tag → empty list.

### Auth (Phase 3)

```ts
// password.ts — stored format avoids "$" so docker compose .env interpolation cannot mangle it
export const PASSWORD_ITERATIONS = 100_000;
export function hashPassword(
  password: string,
  iterations?: number,
): Promise<string>; // "pbkdf2_sha256:<iter>:<salt b64url>:<hash b64url>"
export function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean>; // false on malformed

// session.ts
export const SESSION_COOKIE = "portfolio_session";
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export function createSession(
  db: Db,
  now: Date,
): Promise<{ token: string; expiresAt: Date }>;
export function validateSession(
  db: Db,
  token: string | undefined,
  now: Date,
): Promise<{ id: number; renewedUntil: Date | null } | null>; // slides expiresAt when lastSeenAt older than SESSION_TOUCH_MS (1 h); renewedUntil set only when it slid, so middleware re-sets the cookie; deletes expired
export const SESSION_TOUCH_MS = 60 * 60 * 1000;
export function deleteSession(db: Db, token: string): Promise<void>;
export function sessionCookieOptions(
  url: URL,
  expiresAt: Date,
): AstroCookieSetOptions; // httpOnly, sameSite "lax", path "/", secure when https

// throttle.ts
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export function isLoginBlocked(
  db: Db,
  ipHash: string,
  now: Date,
): Promise<boolean>;
export function recordLoginFailure(
  db: Db,
  ipHash: string,
  now: Date,
): Promise<void>;
/** Login path: inserts the attempt before the password check (no parallel-guess race); false + row removed when past the limit. */
export function claimLoginAttempt(
  db: Db,
  ipHash: string,
  now: Date,
): Promise<boolean>;
export function clearLoginFailures(db: Db, ipHash: string): Promise<void>;

// guard.ts
export type GuardDecision = "allow" | "redirect-login" | "unauthorized";
/** Pure: /admin/** except /admin/login, and any action named admin.*, need a session. */
export function adminGuardDecision(a: {
  pathname: string;
  actionName: string | undefined;
  hasSession: boolean;
}): GuardDecision;
export function requireAdmin(context: ActionAPIContext): void; // throws ActionError UNAUTHORIZED when !context.locals.adminSessionId
```

`App.Locals` (`src/env.d.ts`): `{ adminSessionId: number | null; locale: Locale | null }`.

Login is `actions.auth.login` (public action): email compared with `ADMIN_EMAIL` and password with `verifyPassword` (always run `verifyPassword` even for a wrong email, against a fixed dummy hash, so timing does not reveal the email); blocked IP → same generic error "Too many attempts. Try again in 15 minutes."; a blocked attempt is not recorded as a failure; success clears failures, creates the session, sets the cookie and returns `{ ok: true, data: { redirectTo } }` where `redirectTo = safeNext(next)` (parsed with `new URL(next, base)`; must stay same-origin under `/admin`, never `/admin/login` or `/admin/logout`; else `/admin`), and `/admin/login` does the 303. `attemptLogin` and `safeNext` live in `src/lib/server/auth/login.ts`. The middleware adds `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` to every response and `Cache-Control: no-store` under `/admin`. Logout is `POST /admin/logout` (form; `GET` → 405).

### Forms (`src/lib/server/forms.ts`, Phase 3)

```ts
export type FormResult<T = unknown> =
  | { ok: true; data?: T }
  | {
      ok: false;
      errors: Record<string, string>;
      values: Record<string, string>;
    };
/** Reads string fields from FormData (Files skipped), runs schema.safeParse, maps the first issue per path to errors. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  fd: FormData,
):
  | { success: true; data: z.infer<S> }
  | {
      success: false;
      errors: Record<string, string>;
      values: Record<string, string>;
    };
```

`z` comes from `astro/zod`.

### Actions tree (`src/actions/index.ts`)

```ts
export const server = {
  auth: { login }, // Phase 3
  admin: {
    ping, // Phase 3: requireAdmin canary for the guard e2e; kept permanently
    // Phase 4; every handler starts with requireAdmin(context)
    profile: { save, saveTranslation },
    experience: { create, save, saveTranslation, move, remove },
    skills: {
      createGroup,
      saveGroup, // same function as saveGroupTranslation (a group's only shared field is its position, set by moveGroup)
      saveGroupTranslation,
      moveGroup,
      removeGroup,
      addSkill,
      saveSkill,
      moveSkill,
      removeSkill,
    },
    resume: { saveTranslation, removePdf },
    tags: { create, saveTranslation, remove },
    projects: {
      create,
      save,
      saveTranslation,
      removeTranslation,
      addImage,
      saveImage,
      moveImage,
      removeImage,
      remove,
    },
    posts: { create, save, saveTranslation, removeTranslation, remove },
    media: { upload }, // returns { ok: true, data: { key } }
    markdown: { preview }, // returns { html }; BAD_REQUEST over 200 000 chars
    // every admin form action is wrapped by adminForm (src/actions/admin/_form.ts), which calls requireAdmin
    messages: { setReadState, retry, remove }, // Phase 7
  },
  contact: { send }, // Phase 7
};
```

Every form action returns `FormResult`. Action names follow the tree (`admin.posts.saveTranslation`).

### Admin routes and islands (Phase 4)

Record edit pages take `?locale=en|fr|vi` (default `en`) and show locale tabs as links with each locale's display state (`missing | draft | scheduled | published`). Translation forms carry `intent` buttons (`draft`, `publish`, `schedule`, `unpublish`) and a `scheduledAt` hidden UTC ISO field filled by `ScheduleInput`; without JS the visible `datetime-local` input is labeled UTC and parsed as UTC.

Preview route `type` is singular: `/admin/preview/project|post/:id/:locale`. The tag picker is plain checkboxes. Shared admin files: `src/lib/server/media.ts`, `src/lib/admin/{form-state,ui}.ts`, `src/components/admin/*` (Phase 4 Task 4.1).

Islands (Svelte 5 runes, `client:visible` or `client:load`):

- `MarkdownEditor.svelte` `{ name: string; value: string; label: string }`: textarea + Preview tab that POSTs to `actions.admin.markdown.preview`; works as a plain textarea without JS.
- `ScheduleInput.svelte` `{ name: string; value: string | null }`: `datetime-local` in the browser's zone → hidden UTC ISO input.
- `ImagePreview.svelte` `{ name: string; currentKey: string | null }`: file input with local object-URL preview.

### Public UI (Phases 5–6)

```ts
// src/lib/i18n/dictionaries/en.ts
export const en = { … } as const;               // nested plain strings; functions allowed for plurals/interpolation
export type Dictionary = DeepWiden<typeof en>;  // same shape, string values
// fr.ts / vi.ts: export const fr: Dictionary = { … }; — a missing key fails `astro check`
// src/lib/i18n/t.ts
export function dictionary(locale: Locale): Dictionary;
```

`PublicLayout.astro` props: `{ locale: Locale; title: string; description: string; alternates: Alternate[] | "all" | "none"; path: (l: Locale, slug?: string) => string; noindex?: boolean; jsonLd?: object[] }`. Theme: `<html data-theme>` set before first paint by one inline script reading `localStorage.theme` (`light | dark | system`), toggled by a small script; its SHA-256 is registered in `astro.config.mjs` `scriptDirective.hashes` (fact 4). Extra layout props: `owner?: Owner`, named slot `head`. `alternates`: `Alternate[]` links exactly those locales; `"all"` every locale (pages with no authored content per locale); `"none"` no alternates. Components: `src/components/public/LanguageSwitcher.astro` `{ locale, alternates, path }`, `src/components/public/MissingTranslation.astro` `{ locale, enPath }`. A page whose own locale has no content shows the notice (or an empty state) and passes `noindex`, so it has no canonical and no `hreflang` (Phase 6).

### Contact (Phase 7)

```ts
// src/lib/server/mailer.ts
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}
export interface Mailer {
  send(m: MailMessage): Promise<void>;
} // throws on failure
export function resendMailer(
  apiKey: string,
  from: string,
  fetchImpl?: typeof fetch,
): Mailer; // POST https://api.resend.com/emails, 10 s timeout
export function consoleMailer(): Mailer; // logs "mail to <to>: <subject>" only, never the body
// src/lib/server/turnstile.ts
export function verifyTurnstile(
  secret: string,
  token: string,
  ip: string,
  fetchImpl?: typeof fetch,
): Promise<boolean>;
// src/lib/server/content/contact.ts
export const CONTACT_MAX_PER_HOUR = 3;
export function submitContact(
  deps: { db: Db; mailer: Mailer; to: string | null; now: Date },
  input: {
    name: string;
    email: string;
    subject: string;
    body: string;
    locale: Locale;
    ipHash: string;
  },
): Promise<{ ok: true; id: number } | { ok: false; reason: "rate-limited" }>;
export function retryDelivery(
  deps: { db: Db; mailer: Mailer; to: string | null; now: Date },
  id: number,
): Promise<"delivered" | "failed">;
```

The message row is inserted as `pending` first; delivery then sets `delivered` + `deliveredAt` or `failed` + `lastError` (error class and message only, max 200 chars, never the body). `to` null → `failed` with "CONTACT_TO is not set". The form posts a hidden `locale` field (the action reads it, not `context.params`). Honeypot field `website`: non-empty → respond as success without saving.

---

## Review Focus

Each item is pinned to a named test the executing phase must contain.

1. **Not-yet-due scheduled or draft content leaking** through list, detail, search, tag filter, tag list, sitemap or `hreflang` alternates. Phase 2 Task "Public queries" test `"public queries hide drafts and not-yet-due scheduled translations everywhere"`; Phase 6 test `"sitemap lists only public translations"`.
2. **English-first rule after later edits.** Unpublishing English or rescheduling it later must be rejected while French or Vietnamese is public or scheduled earlier. Phase 2 test `"checkPublishOrder blocks English changes that would strand other locales"`; Phase 4 test `"saving an English unpublish is rejected while French is published"`.
3. **Admin actions reached without a session** through a public page path (`/en?_action=admin.posts.remove`) or `/_actions/admin.posts.remove`. Phase 3 tests `"admin guard covers admin pages and admin actions on any path"` (unit) and e2e `"anonymous admin action is rejected on a public path"`.
4. **Stored XSS through markdown.** Raw HTML, `<script>`, event handlers and `javascript:` links never reach stored HTML. Phase 2 test `"markdown drops raw html, scripts and javascript links"`.
5. **Contact message lost on email failure.** A failing mailer leaves the row `failed` with a safe error and retry can deliver it. Phase 7 test `"failed delivery keeps the message and retry delivers it"`.

---

## Phase order

| #   | Phase            | File                                                  | Usable result                                                                                                                        |
| --- | ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Scaffold and CI  | `2026-12-14-portfolio-v5-phase-1-scaffold.md`         | `pnpm check`/`e2e` green; `/healthz`, `/` → `/en`, placeholder `/:locale`; Docker image boots; CI workflow                           |
| 2   | Data layer       | `2026-12-14-portfolio-v5-phase-2-data-layer.md`       | Schema + migrations applied on start; storage; publishing rules; slug/markdown/upload pipelines; public queries                      |
| 3   | Admin auth       | `2026-12-14-portfolio-v5-phase-3-admin-auth.md`       | Owner logs in/out; admin pages and admin actions guarded; throttling; security headers                                               |
| 4   | Admin CMS        | `2026-12-14-portfolio-v5-phase-4-admin-cms.md`        | Owner manages profile, experience, skills, résumé, tags, projects, posts (translate, schedule, publish), uploads, preview, dashboard |
| 5   | Design direction | `2026-12-14-portfolio-v5-phase-5-design-direction.md` | `DESIGN.md`, tokens, type, public layout (nav, theme, language switcher), dictionaries, home page                                    |
| 6   | Public site      | `2026-12-14-portfolio-v5-phase-6-public-site.md`      | Work, Journal, About, Résumé pages; search/tags; missing-translation notices; SEO, sitemap, robots, JSON-LD                          |
| 7   | Contact          | `2026-12-14-portfolio-v5-phase-7-contact.md`          | Contact form with rate limit, honeypot, optional Turnstile; Resend notify; admin inbox with retry                                    |
| 8   | LAN release      | `2026-12-14-portfolio-v5-phase-8-lan-release.md`      | Backups + restore, operations runbook, polish/audit pass, release-boundary checklist on the box                                      |

Later, not planned here: TOTP (before any public launch), Cloudflare Workers move, VPS fallback (spec §11).
