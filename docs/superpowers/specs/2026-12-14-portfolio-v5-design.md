# Portfolio v5 Design

**Date:** 2026-12-14
**Status:** Draft for approval
**Architecture:** Astro 7 SSR monolith with Svelte islands, SQLite via Drizzle

## 1. Purpose and Why

Portfolio v5 is a personal website with two surfaces:

1. A public portfolio and technical blog presenting the owner as a product engineer who works across English, French, and Vietnamese.
2. A private, single-owner admin for managing all public content and contact messages.

Audience: hiring managers and recruiters first, developer peers reading the blog second. The three languages are part of the owner's identity, so French and Vietnamese pages must be first-class, indexable, and shareable.

**Why v5 exists.** v4 (Rails 8.1, built Sept–Nov 2026, deleted 2026-12-14) satisfied the product but cannot run on Cloudflare Workers, the preferred long-term host. v5 keeps v4's product decisions and replaces the stack with one that runs on both a Node server and Cloudflare Workers Free.

## 2. Goals, Non-goals, Anti-goals

### Goals

- Public site: home, about (profile, experience, skills), projects, blog, résumé (page + per-locale PDF), contact.
- Content in `en`, `fr`, `vi`; interface chrome translated for the public site; admin UI in English only.
- Mobile-first responsive public site and admin.
- Owner can create, translate, preview, publish, unpublish, and schedule content without touching Git.
- First deploy: Docker container on the owner's home Linux box, reachable on the LAN only.
- Code stays portable to Cloudflare Workers Free (later target), with a VPS as fallback.

### Non-goals (v5)

Public accounts, multiple admins/roles, machine translation, translated admin, comments, public API, headless CMS, Git-backed content, page builder, revision history, media library, dedicated search service, analytics, RSS, newsletter, owner-selectable accent presets, image resizing/transforms.

### Anti-goals (failure even if it "works")

- English content silently served under `/fr` or `/vi` URLs.
- Draft or not-yet-due scheduled content reachable publicly (including via search, tags, sitemap, `hreflang`).
- A public request path that depends on Node-only APIs, blocking the Workers move.
- A public site that looks templated or "AI-made" (see §9).
- Contact messages lost because email delivery failed.

## 3. Constraints

- **Tooling (owner's choice):** pnpm, Vitest, Biome, Tailwind CSS.
- **Runtime now:** Node 24 LTS in Docker on Linux, LAN only. Dev and test also run in Docker.
- **Runtime later:** Cloudflare Workers Free: 10 ms CPU per request (occasional overrun tolerated), 128 MB memory, 50 subrequests, 100k requests/day; D1 (5M rows read/day, 100k written/day, 500 MB); R2 for files. Avoid KV (1k writes/day free).
- **Portability rule:** application code (pages, actions, domain logic) uses only Web-standard APIs (`fetch`, `Request`/`Response`, Web Crypto, `URL`, `TextEncoder`). Node-only code lives behind the three adapter interfaces in §5 and in scripts.
- **Scale:** one owner, tens of projects, low hundreds of posts, low traffic. No caching layer until measured.

## 4. Approaches Considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **Astro 7 + Svelte islands** | File routing, layouts, Actions, Node and Cloudflare adapters built in; zero JS on public pages by default; admin interactivity via small Svelte islands | **Chosen** |
| SvelteKit | Strongest form actions for the admin; ships a client runtime on every page; public site is mostly static reading | Runner-up |
| Hono + Svelte (`svelte/server`) | Most portable and lightest CPU, but the owner hand-builds routing, layouts, hydration, and dev/build pipeline | Rejected: rebuilds a framework |
| Rails 8 | v4 stack; no Workers support | Rejected: hosting target |

Deployment readiness was decided as **Option A: Node first, Workers-safe code**. Ship on Node/Docker; enforce the portability rule; migrate to the Cloudflare adapter, D1, and R2 in a dedicated later phase rather than running both targets in CI from day one.

## 5. Technical Architecture

### Stack (versions current on 2026-12-14; pin at scaffold time)

- `astro` 7.x, `output: "server"`; `@astrojs/node` (standalone) now, `@astrojs/cloudflare` later
- `@astrojs/svelte` + `svelte` 5 for admin islands (and, rarely, public interactive bits)
- `tailwindcss` 4 via `@tailwindcss/vite`; design tokens as CSS custom properties in `@theme`
- `drizzle-orm` + `drizzle-kit` (SQLite dialect); `@libsql/client` driver on Node (async API with `batch`, like D1), D1 later; SQL migrations committed and shared by both
- Markdown: a pure-JS renderer (e.g. `marked`) + HTML sanitizer; syntax highlighting at save time only
- Tests: `vitest`, `@playwright/test`; lint/format: `@biomejs/biome` (Biome's `.astro`/`.svelte` support is partial; formatter may need to skip those files, builder's call)
- Package manager: `pnpm`

### Adapter interfaces (the portability seam)

Each has a Node implementation now and a Cloudflare implementation in the Workers phase. Selected at startup from environment.

- **Database:** Drizzle instance. Node: `@libsql/client` with a `file:` SQLite database under `DATA_DIR` (spike showed `better-sqlite3` is sync-only in Drizzle, with no `batch` and no async transactions). Workers: D1 binding. Use only query features D1 supports (no long interactive transactions; use `batch` where atomicity matters).
- **Storage:** `put(key, bytes, contentType)`, `get(key)`, `delete(key)`. Node: files under `DATA_DIR/uploads`. Workers: R2. Served through an app route (`/media/:key`) with long cache headers and immutable content-addressed keys. Uploaded files are treated as public-by-unguessable-URL: an image attached to a draft is reachable only if its random key is known, and unpublishing does not revoke it. Résumé PDFs for a locale are only linked once that locale's résumé translation exists. *(Builder's call; acceptable for a personal portfolio.)*
- **Mailer:** `send({to, subject, text})`. Implemented with Resend's HTTP API via `fetch` on both targets (no SMTP). A no-op/console mailer in dev and test.

### Request-time CPU budget

Public requests do only: one or two indexed SQL queries + template rendering of stored HTML. Markdown rendering, sanitization, and highlighting happen in the admin save path. Index `(locale, state, published_at)` on translation tables and `(locale, slug)` unique.

### No background job runner

There is no queue. Work that v4 put in jobs is handled as follows:

- **Scheduled publishing:** evaluated at read time (§7).
- **Contact email:** sent after the message row is committed, in the same request (Node: awaited with a short timeout; Workers: `ctx.waitUntil`). Failure is recorded and retryable from admin (§8).

## 6. Routes

### Public

All public pages are a single set of route files under `src/pages/[locale]/`; middleware rejects locales other than `en|fr|vi` with 404.

- `/:locale` home
- `/:locale/projects` (search `?q=`, tag `?tag=`), `/:locale/projects/:slug`
- `/:locale/blog` (search, tag), `/:locale/blog/:slug`
- `/:locale/about`: biography, experience, skills
- `/:locale/resume`: summary, experience, skills, PDF download link; `/:locale/resume.pdf`
- `/:locale/contact`
- `/sitemap.xml`, `/robots.txt`, `/media/:key`, `/healthz`
- `/` redirects: saved locale cookie → `Accept-Language` → `/en`
- One URL per page: `trailingSlash: "never"`, so `/en/` answers `301` to `/en`.

**Missing authored content (owner's decision).** Singleton/aggregate pages (home, about, résumé) whose authored content is not translated in the active locale render the localized page chrome plus a short localized notice ("Not yet available in French") linking to the `/en` equivalent, with `noindex` and no `hreflang` entry for that locale. Missing experience/skill translations are omitted from that locale's lists. Projects and blog indexes list only that locale's published translations, with a localized empty state. Missing detail pages (`/:locale/blog/:slug`) return 404. English text is never rendered as if it were the active locale.

Slugs are translated per locale. The language switcher links to the equivalent translation when one is published and marks others unavailable; it never falls back to English content under another locale.

Navigation labels (translated): Work, Journal, About, Résumé, Contact.

**Why path prefixes:** a same-URL approach (cookie/header-selected language) would let search engines index only one language, break shared links, and defeat Cloudflare caching (`Vary: Cookie`). Path prefixes keep every language indexable with `hreflang`.

### Admin (English, auth required; middleware-guarded)

- `/admin/login`, `/admin/logout`
- `/admin` dashboard
- `/admin/projects`, `/admin/projects/new`, `/admin/projects/:id`
- `/admin/posts`, `/admin/posts/new`, `/admin/posts/:id`
- `/admin/tags`
- `/admin/profile` (profile, social links, portrait)
- `/admin/experience`, `/admin/skills`
- `/admin/resume` (per-locale PDFs)
- `/admin/messages`, `/admin/messages/:id`
- `/admin/preview/:type/:id/:locale`: renders a translation in the public layout regardless of state

## 7. Content Model and Publishing

Shared record + per-locale translation rows. English translation is required for every translatable record; French and Vietnamese are optional. Unique `(parent_id, locale)` on every translation table.

- **Project:** role, start/end date, live URL, source URL, featured position (nullable), cover image key, gallery image keys (ordered), tags.
  **ProjectTranslation:** locale, title, slug (unique per locale), summary, body markdown, body HTML, state, scheduled_at, published_at.
- **Post:** cover image key (optional), tags.
  **PostTranslation:** locale, title, slug, excerpt, body markdown, body HTML, state, scheduled_at, published_at.
- **Tag** + **TagTranslation** (locale, name, slug unique per locale) + taggings for projects and posts. A tag without a translation in a locale is omitted from that locale's filters.
- **Profile** (singleton): public email, social links, portrait key.
  **ProfileTranslation:** display name, headline, short intro, biography markdown/HTML, availability label.
- **Experience:** organization, organization URL, location, start date, end date (nullable = current), position (sort order).
  **ExperienceTranslation:** role title, summary markdown/HTML.
- **SkillGroup** (position) + **SkillGroupTranslation** (name); **Skill:** group, name, position. Skill names are not translated (they are proper nouns like "TypeScript"). *(Builder's call, adjustable.)*
- **Resume** (singleton, updated date) + **ResumeTranslation:** title, short description, PDF key.
- **ContactMessage:** name, email, subject, body, read state (`unread|read|archived`), delivery state (`pending|delivered|failed`), delivered_at, last_error, created_at.
- **Auth:** `admin_sessions` (hashed token, created/expires/last-seen), `login_attempts` (for rate limiting). Owner credentials come from environment (§10).

### Publication states (projects and posts, per translation)

- `draft`: admin and preview only.
- `scheduled` with `scheduled_at`: public once `scheduled_at <= now`. All public queries use one shared predicate: `state = 'published' OR (state = 'scheduled' AND scheduled_at <= now)`. The effective publish date is `published_at ?? scheduled_at`. No cron is needed; admin listings show due items as published.
- `published` with `published_at`.

Rules: a non-English translation cannot be published or scheduled earlier than its English translation. The rule holds after later edits: unpublishing English, or rescheduling it later, is rejected while another locale is published or scheduled earlier; the admin error says which locales to unpublish first. *(Builder's call.)* Unpublishing returns to `draft` and keeps the slug. Slugs auto-generate from titles (with Vietnamese/French diacritics stripped) and stay editable; changing a published slug is allowed but warned. The scheduling input uses the browser's local time converted to UTC by a small script; without JS it is labeled UTC.

### Markdown

On save: render → disable raw HTML → sanitize → highlight code blocks → store HTML. Public pages emit stored HTML only. Admin preview uses the same pipeline (server round-trip, or the same pure-JS module in a Svelte island).

### Search and filtering

Parameterized `LIKE` over title, summary/excerpt, and markdown body within the active locale, published-predicate applied, newest first. Tag filter by localized tag slug. No FTS until measured need.

## 8. Contact Flow

1. Visitor submits the localized form (name, email, subject, message).
2. Server validates; rate limits per IP (stored in DB); verifies Turnstile **when keys are configured** (on the LAN deploy Turnstile is off and rate limiting + a honeypot field apply).
3. Message row committed with `pending`.
4. Mailer notifies the owner; result sets `delivered` or `failed` + safe error summary.
5. Visitor sees confirmation as soon as the row is saved, not tied to email success.
6. Admin inbox: read/unread/archive, retry failed delivery. Message content never logged.

## 9. Public Experience and Visual Design

**Direction is fresh**, produced during implementation with the `design-taste-frontend` and `impeccable` skills: a design-direction phase produces tokens, type scale, and page compositions before page building, and a polish/audit pass runs at the end. v4's visuals (palette, accent presets, Be Vietnam Pro) are **not** carried over by default. The type choice must cover Vietnamese diacritics.

Fixed constraints for whatever direction is chosen:

- Light and dark themes following `prefers-color-scheme`, with a visitor override saved locally and applied before first paint (no flash).
- WCAG AA contrast, visible focus, keyboard operable, `prefers-reduced-motion` respected.
- Mobile-first: works at 320 px and 200 % zoom without horizontal scroll; no hover-only actions; content order identical across breakpoints.
- Correct `lang` on `<html>`; localized `<title>`/description; canonical; `hreflang` for published translations only; Open Graph; sitemap; JSON-LD `Person` and `BlogPosting`.
- No client JS on public pages except theme toggle, mobile menu, and (if needed) the contact form enhancement.

Public UI strings live in typed per-locale dictionaries (`en` is the source of truth; missing `fr`/`vi` keys fail type-check or a test).

## 10. Admin Experience and Security

- Restrained utility layout, English only, mobile-first (stacked forms, record cards before tables). Built with plain Astro pages and HTML forms handled by Astro Actions; works without JS.
- Svelte islands only where they earn it: locale tabs with per-locale status, markdown editor + live preview, scheduling time conversion, image upload preview, tag picker.
- Dashboard: drafts, upcoming scheduled, unread messages, failed deliveries.
- Destructive actions confirm. Validation errors preserve input.

### Auth (v5 initial)

- Single owner. `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` from environment; a `pnpm admin:hash` script produces the hash.
- Password hashing via Web Crypto PBKDF2-SHA256 (works on Node and Workers; Workers caps iterations at 100 000). Constant-time compare.
- Session: random token in `HttpOnly`, `SameSite=Lax`, `Secure` (when served over HTTPS) cookie; SHA-256 of token stored in `admin_sessions`; 14-day expiry, sliding; logout deletes the row.
- Login throttling via `login_attempts` (e.g. 5 failures / 15 min per IP).
- CSRF: Astro's origin check on all non-GET requests (enabled explicitly).
- Security headers + CSP (no inline scripts except the hashed theme script).
- Uploads: allowlisted MIME/extension (JPEG, PNG, WebP, AVIF, PDF), size caps (images 5 MB, PDF 10 MB), content-addressed keys.
- **TOTP is a planned phase before any public (internet) launch**, not part of the LAN release.

## 11. Deployment and Operations

### Docker

Follows the owner's existing pattern (`~/Developer/french/alf`, `~/Developer/video-downloaders/yourtube`):

- `Dockerfile`: three stages (`base` pins pnpm via corepack from `packageManager`, `build` runs `pnpm build`, `runtime` has prod deps + built output only), `node:24-*-slim`, runs as uid/gid 65532, `pnpm_config_verify_deps_before_run=false`, `ENTRYPOINT ["tini", "--"]` with `CMD ["sh", "-c", "node scripts/migrate.mjs && exec node dist/server/entry.mjs"]` (the same commands as `pnpm start`, run directly: pnpm 12's watchdog SIGKILLs the process group, and node as PID 1 ignores SIGTERM; tini forwards it so `docker stop` exits 143).
- `compose.yaml`: single `app` service, `build: .` + `image: portfolio:latest`, `user: "${APP_UID:-65532}:${APP_GID:-65532}"`, `/data` from a fixed-name volume `portfolio-data` or `HOST_DATA_DIR` bind, healthcheck via `node -e fetch(.../healthz)`, `restart: unless-stopped`, header comment documenting setup, health, backup.
- Dev runs on the host (`pnpm dev`); there is no dev compose profile.
- `scripts/image-smoke.sh`: builds the image, boots it on a random port with a throwaway `/data` volume, checks `/healthz` 200, `/data` writable, uid 65532, migrations applied, a public page and `/admin/login` respond, then cleans up.
- `scripts/e2e-docker.sh` (`pnpm e2e:docker`): runs the Playwright suite inside `mcr.microsoft.com/playwright:v<lockfile version>-noble`, Linux `node_modules` in named volumes, for the macOS host where Playwright has no Chromium. On Linux and CI, `pnpm e2e` runs directly.
- Migrations run on container start (`drizzle-kit migrate` or the Drizzle runtime migrator) before the server listens.
- `/healthz` returns 200 after a trivial DB query.

### Home Linux box (LAN only)

- `docker compose up -d` on the box; port bound to the LAN interface; plain HTTP is acceptable on LAN (cookie `Secure` flag follows the request protocol).
- Config via `.env` (never committed): `DATA_DIR`, `SITE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` (if needed), `RESEND_API_KEY`, `CONTACT_TO`, optional `TURNSTILE_*`.
- Deploy is manual, as in the owner's other apps: on the box, `git pull && docker compose up -d --build`, then `docker compose ps` shows healthy. No CD pipeline, registry, self-hosted runner, or inbound access from GitHub. Documented in `README.md` and the `compose.yaml` header.

### CI (GitHub Actions)

One workflow, `.github/workflows/quality.yml`, mirroring `alf`:

- Triggers: push and PR to `master`, `workflow_dispatch`; `permissions: contents: read`; `concurrency` cancels superseded runs; `timeout-minutes: 20`; every action pinned by commit SHA with a version comment.
- Job `quality`: checkout, `pnpm/action-setup`, `setup-node` with `node-version-file: .nvmrc` and pnpm cache, `pnpm install --frozen-lockfile`, `pnpm check`, then Playwright Chromium (browser cache keyed on runner image + Playwright version from the lockfile), `pnpm e2e`, upload `test-results` on failure.
- Job `audit`: `pnpm audit --prod --audit-level high` (fix via `overrides` in `pnpm-workspace.yaml`, or a dated `auditConfig.ignoreGhsas` entry).
- Job `image`: `bash scripts/image-smoke.sh`.
- `.github/dependabot.yml`: weekly, grouped updates for `github-actions` and `npm`.
- Root scripts: `format`, `format:check`, `lint`, `typecheck` (`astro check`), `test`, `check` (= format:check → lint → typecheck → test), `e2e`, `e2e:docker`, `build`, `start`.
- Workers phase adds a job that builds with the Cloudflare adapter and runs the D1 tests via `wrangler`; deploying to Workers is decided in that phase.

### Backups (LAN phase)

Nightly host cron: SQLite `VACUUM INTO` (via `@libsql/client`; the image has no `sqlite3` binary) to a snapshot + copy of `uploads/` to a second disk/location on the box, keeping 7 daily copies; documented restore command tested once before calling the LAN deploy done. Off-site encrypted backups are part of the public-launch phase.

### Later phases (designed for, not built now)

1. **TOTP** for admin (before going public).
2. **Cloudflare Workers move:** `@astrojs/cloudflare` adapter, D1 binding, R2 storage, Workers secrets, `wrangler` local tests in CI, Turnstile on, data migrated from the LAN SQLite file into D1 and uploads into R2. Verify CPU per request against the 10 ms limit; if PBKDF2 login or save-time highlighting overruns persistently, options are Cloudflare Access in front of `/admin`, lighter highlighting, or the $5 Workers Paid plan.
3. VPS fallback: same Docker image as the LAN deploy, behind a TLS reverse proxy.

## 12. Error Handling

- Unknown locale, unknown slug, unpublished translation → branded localized 404.
- Invalid forms re-render with field errors and preserved input.
- Failed contact email never rolls back the message.
- Upload rejected → field error, no partial records.
- Public error pages never expose stack traces.

## 13. Testing

**Vitest** (fast, in-process, against a temp SQLite file):

- published predicate incl. scheduled-and-due, scheduled-not-due, draft
- English-first publishing rule, unique slugs per locale, slug generation with diacritics
- markdown pipeline strips raw HTML / scripts
- locale detection order for `/`
- search and tag filters never cross locales or expose unpublished rows
- `hreflang`/language-switcher only list published translations
- auth: password verify, session create/expire/logout, login throttling, admin routes reject anonymous requests
- contact: validation, rate limit, delivered vs failed state, retry
- upload validation
- every public UI string key exists in all three locales

**Playwright smoke** (against the built Node server; `pnpm e2e` on Linux/CI, `pnpm e2e:docker` on the macOS host; phone viewport):

1. Owner logs in, creates an English post, adds a French translation, publishes both; both appear under their locales, and the French page is absent under `/vi`.
2. Visitor submits contact form; owner sees it in the inbox.
3. Visitor switches language on a detail page and toggles theme; preferences persist.

**Presentation checks** (manual or scripted during the design/polish phases): 320 px, 200 % zoom, keyboard pass, contrast in both themes, no theme flash.

## 14. Release Boundary (LAN release)

- All public and admin flows working on the LAN box from phone and desktop.
- English profile, experience, skills, résumé PDF, at least one project and one post loaded.
- Public UI strings complete in en/fr/vi; authored fr/vi content may come later.
- `Quality` workflow green on `master` (check, e2e, audit, image smoke).
- Contact email delivery verified from the box.
- Backup + restore exercised once.

## 15. Suggested Phase Order (for writing-plans)

1. Scaffold: Astro + Svelte + Tailwind + Biome + Vitest + Playwright, Dockerfile/compose, `image-smoke.sh`, `e2e-docker.sh`, `quality.yml`, Dependabot, `/healthz`.
2. Data layer: Drizzle schema, migrations, adapter interfaces, published predicate, slug + markdown pipelines.
3. Admin auth: password, sessions, throttling, middleware, CSRF/headers.
4. Admin CMS: profile, experience, skills, projects, posts, tags, résumé, uploads, preview, scheduling.
5. Design direction (taste + impeccable skills): tokens, type, layouts, components.
6. Public site: locale routing, dictionaries, all pages, search/tags, theme toggle, SEO.
7. Contact: form, rate limit, honeypot/Turnstile, mailer, inbox.
8. LAN deploy, backups, operations doc, polish/audit pass.
9. *(Later)* TOTP. 10. *(Later)* Cloudflare Workers move.

## 16. Left to the Builder

Exact markdown/highlighting libraries (must be pure JS and sanitize), Biome configuration for `.astro`/`.svelte`, Drizzle migrator choice, directory layout, dictionary format, image key scheme, the deploy mechanics on the box, and rate-limit thresholds within the stated intent.
