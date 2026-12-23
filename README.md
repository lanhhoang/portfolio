# Portfolio v5

Personal portfolio and blog in English, French and Vietnamese, with the public site (including a contact form) and a single-owner admin. Astro 7 server-rendered on Node 26, shipped as one Docker container for the owner's home Linux box (LAN only). It is also built as a Cloudflare Worker, a second target served on workers.dev until the cutover moves the production hostname to it.

Design: `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`. Plans: `docs/superpowers/plans/`. Operations runbook: [`docs/operations.md`](docs/operations.md). Polish and audit results: [`docs/polish-audit.md`](docs/polish-audit.md).

## What works today

- `/` redirects to `/en`, `/fr` or `/vi`: a language the visitor picked with the language button wins, then the visitor's country (Vietnam opens Vietnamese; France and Monaco open French), then the browser's `Accept-Language`, then English. A language that is turned off is skipped at every step. The country comes from Cloudflare (`CF-IPCountry` or `request.cf`), so direct visits to the home box have none. The not-found page picks its language the same way, unless its address starts with a public one (`/en/...`).
- Only a click on the language button is remembered: it posts to `/language`, which sets a `language` cookie (one year, `SameSite=Lax`). Opening a page or a shared link saves nothing.
- Any other first path segment (`/zz`, `/zz/anything`) and any unknown path render the not-found page with status 404.
- `/healthz` answers `200 ok` once the migrated database answers a query, `503` otherwise.
- Every page has one URL: a trailing slash (`/en/`) answers `301` to the bare path (`trailingSlash: "never"`).
- Every HTML page carries a `Content-Security-Policy` header with hashes for Astro's own scripts and styles; cross-origin form posts are rejected with 403.
- `/admin/login` signs the owner in (one account: `ADMIN_EMAIL`, a password checked against `ADMIN_PASSWORD_HASH`, and a 6-digit code from an authenticator app checked against `ADMIN_TOTP_SECRET`; each code works once). A 14-day session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS) slides forward with use; Sign out deletes it. `/admin` is the dashboard of the English admin shell (see the admin bullets below).
- Anonymous requests to `/admin/**` redirect to `/admin/login`; anonymous admin actions are refused with 401 on any URL. Five failed logins from one address block it for 15 minutes.
- Every response carries `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY` and `Permissions-Policy`; `/admin` responses are `Cache-Control: no-store`.
- The admin (`/admin`, English, behind the sign-in) manages all content: profile (email, links, portrait, text per language), experience and skills (ordered), résumé (title, description, PDF per language), tags (names per language), projects (details, tags, cover, gallery, featured position) and posts. Each project and post has per-language tabs showing Missing / Draft / Scheduled / Published.
- Saving a translation can draft, publish, schedule or unpublish it. A French or Vietnamese translation cannot be public or scheduled before the English one, and English cannot be unpublished or pushed later while another language depends on it; the error names the languages to fix first. Slugs are generated from titles (diacritics stripped) and changing a published slug needs a confirmation.
- Markdown (with a live preview) is rendered, sanitized and highlighted when you save; public pages will only ever show the stored HTML. `/admin/preview/<project|post>/<id>/<locale>` shows any translation regardless of state, rendered by the same article components as the public pages inside the public layout.
- Images (JPEG, PNG, WebP, AVIF, up to 5 MB) and résumé PDFs (up to 10 MB) are checked by content, stored under unguessable content-addressed names in `DATA_DIR/uploads` and served from `/media/<name>`. Removing a record or link does not delete the file.
- The dashboard lists drafts, scheduled items, unread messages and failed email deliveries.
- `/admin/languages` chooses which languages visitors can see: French and Vietnamese can be turned off, English is always on. All three are on until you save something else, and you can edit all of them at any time.
- Turning a language off deletes and unpublishes nothing. Its public pages answer `302` to the same page in a public language, chosen as at `/`; an article goes to its translation there, or to the list when there is none. The language also leaves `hreflang` and the sitemap (which can lag by its five-minute cache). This applies to you too while signed in, but admin editing and previews still work. A contact form that was already open can still be sent. Turning the language on again restores everything at once.
- `/admin/site` has one switch, "Opening soon page" (off by default). While it is on, visitors see only an animated opening page in each public language (`/en`, `/fr`, `/vi`) and the contact form; every other public page redirects there, and the sitemap lists only the home pages. The signed-in owner still sees the real site, with a reminder on every admin page. See [Launch with the opening soon page](docs/operations.md#launch-with-the-opening-soon-page).
- `/en`, `/fr`, `/vi` show the home page in the chosen design: owner name, headline in the page language, featured work and the latest posts, with one language button (a globe and the current code; each click opens the next public language that has the page and is remembered for a year; no button when only English is public) and a theme button (system, light or dark; saved in the browser, applied before first paint). A language with no translated profile shows a notice linking to the English page.
- `/:locale/projects` and `/:locale/blog` list public work and posts with a search box (`?q=`) and tag links (`?tag=`); both stay inside the page language, and a search result page is not indexed. `/:locale/projects/<slug>` and `/:locale/blog/<slug>` show one item (404 unless that translation is public). `/:locale/about` and `/:locale/resume` show the profile, experience and skills; `/:locale/resume.pdf` streams the stored PDF (404 when there is none).
- Home, About and Résumé in a language with no translation show a notice linking to English and are marked `noindex`; the Work and Journal lists show a localized empty state instead. Detail pages link only the languages in which they are public.
- Every indexable page has an absolute canonical, `hreflang` links only where it has more than one public translation, Open Graph tags, and `BlogPosting` (posts) or `Person` (About) JSON-LD. `/sitemap.xml` lists only public translations and `/robots.txt` blocks `/admin`. Absolute URLs come from `SITE_URL` (see [Configuration](#configuration)); set it to the public origin. The sitemap is cached for five minutes, so a newly due scheduled item can take that long to appear.
- `/en/contact`, `/fr/contact` and `/vi/contact` take a message from a visitor; every message is saved and listed in `/admin/messages` (filters, mark read, archive, retry a failed email, delete), and the email to the owner is a notification on top (see [Contact form](#contact-form)).
- The same app builds as a Cloudflare Worker (`DEPLOY_TARGET=cloudflare`) with D1 and R2. `pnpm deploy:cf` and the deploy workflow are the two paths that publish it to `https://portfolio.hanthony.workers.dev` (workers.dev only). The workflow is committed disabled and stays off until the owner enables it (see [Cloudflare configuration](#cloudflare-configuration)).
- `pnpm db:migrate:cf --remote` applies `drizzle/` to the remote D1 with the same Drizzle migrator as local, and deploys record a D1 Time Travel bookmark before their first migration.
- `pnpm push:cf` is a dry run; with `--apply` it replaces the production database with a home-box snapshot and adds missing media to R2, and `scripts/compare-cf-data.mjs` proves the result. `compose.tunnel.yaml` can serve the production hostname from the home box. Both are tested offline only: the cutover and the failover drill are still to be done (see [`docs/operations.md`](docs/operations.md#cutover-failover-and-fail-back)).
- `PRODUCT.md` and `DESIGN.md` describe the audience and the design system; `src/styles/global.css` holds the tokens and a test keeps the two in step.

## Design system

Fonts are self-hosted through `@fontsource-variable` packages (no CDN) and must include a Vietnamese subset. To change the design, change the colours and `@import` lines in `src/styles/global.css` and the matching values in `DESIGN.md` together; `pnpm test` (among its other tests) checks contrast, font coverage and that the two agree. Public UI strings live in `src/lib/i18n/dictionaries/{en,fr,vi}.ts`; a key missing from `fr` or `vi` fails `pnpm typecheck`.

## Requirements

- Node 26.15.1 or later (`.nvmrc`), pnpm 12.19.0 through corepack. Node 26 does not include corepack: `npm install -g corepack`.
- Docker (Docker Desktop on macOS) for `pnpm e2e:docker` and the image smoke test.

## Develop

```sh
npm install -g corepack && corepack enable
pnpm install
node scripts/migrate.mjs   # creates ./data and applies migrations
pnpm dev                   # http://localhost:4321
```

## Scripts

| Command                       | What it does                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                    | Astro dev server                                                                                            |
| `pnpm build`                  | Production build into `dist/`                                                                               |
| `pnpm start`                  | Applies migrations, then runs the built server (`PORT`, `HOST`, `DATA_DIR`, `SITE_URL` from the env)        |
| `pnpm db:generate`            | Generates a migration in `drizzle/` from `schema.ts`; pass `--name <change>`                                |
| `pnpm format`                 | Biome format, writing changes                                                                               |
| `pnpm check`                  | `format:check`, `lint` (Biome), `typecheck` (`astro check`), `test` (Vitest)                                |
| `pnpm e2e`                    | Build, then Playwright against the built server (Linux and CI)                                              |
| `pnpm e2e:docker`             | The same e2e suite inside the Playwright container (macOS host)                                             |
| `pnpm build:cf`               | Cloudflare Worker build into `.cloudflare/output` (`DEPLOY_TARGET=cloudflare cf build`)                     |
| `pnpm build:cf:prod`          | `build:cf` with the production `SITE_URL` (`https://portfolio.hanthony.workers.dev`); used for deploys      |
| `pnpm preview:cf`             | Builds for Cloudflare, migrates the local D1, previews at `http://127.0.0.1:4322`                           |
| `pnpm db:migrate:cf --local`  | Applies `drizzle/` to the local D1 (`scripts/migrate-d1.mjs --local`); `--remote` targets the remote D1     |
| `pnpm deploy:cf`              | Guarded laptop deploy: clean, equal `master` only; frozen install, build, checks, bookmark, migrate, deploy |
| `pnpm push:cf`                | Dry run of replacing production D1 rows with a snapshot; `--apply` **overwrites production data**           |
| `pnpm e2e:cf`                 | The e2e suite against the Cloudflare preview (`E2E_TARGET=cloudflare pnpm e2e:docker` on macOS)             |
| `pnpm admin:hash`             | Reads a password (hidden prompt, or stdin) and prints the `ADMIN_PASSWORD_HASH` value                       |
| `pnpm admin:totp`             | Prints a new `ADMIN_TOTP_SECRET` value, its `otpauth://` URI and a QR code to scan                          |
| `bash scripts/image-smoke.sh` | Builds the Docker image, boots it and checks health, uid, `/data`, migrations, routes                       |

On the macOS host, always use `pnpm e2e:docker`; Playwright has no Chromium build for it.

## Configuration

Server-only environment variables, declared in `astro.config.mjs`:

| Name                   | Default                 | Meaning                                                                         |
| ---------------------- | ----------------------- | ------------------------------------------------------------------------------- |
| `DATA_DIR`             | `./data`                | Holds `portfolio.db` and `uploads/` (`/data` in Docker)                         |
| `SITE_URL`             | `http://localhost:4321` | Absolute public URL of the site                                                 |
| `ADMIN_EMAIL`          | unset                   | Owner login email. Login is refused while unset or empty                        |
| `ADMIN_PASSWORD_HASH`  | unset                   | Output of `pnpm admin:hash` (`pbkdf2_sha256:…`). Login is refused while unset   |
| `ADMIN_TOTP_SECRET`    | unset                   | Output of `pnpm admin:totp` (Base32). Login is refused while unset or malformed |
| `CONTACT_TO`           | unset                   | Where contact notifications go; see [Contact form](#contact-form)               |
| `RESEND_API_KEY`       | unset                   | Resend API key for notification email; see [Contact form](#contact-form)        |
| `MAIL_FROM`            | unset                   | Verified sender for notification email; see [Contact form](#contact-form)       |
| `TURNSTILE_SITE_KEY`   | unset                   | Turnstile widget key; see [Contact form](#contact-form)                         |
| `TURNSTILE_SECRET_KEY` | unset                   | Turnstile server secret; see [Contact form](#contact-form)                      |

`PORT` and `HOST` are read by the Node adapter (`4321` and `0.0.0.0` in Docker).

### Cloudflare configuration

The Worker keeps three kinds of value apart:

- **Worker secrets** (`ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`) are stored in Cloudflare and reach the Worker as secret bindings. `SITE_URL` is a plain binding, set at build time by `pnpm build:cf:prod`.
- **CI and laptop credentials** (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) are used only by the deploy steps. They are not in the app's environment schema (`astro.config.mjs`), `.env.example` or `compose.yaml`.
- **Identifiers** (the account id, the D1 UUID and the R2 bucket name) are public and live in `cloudflare.config.ts`, not in the environment.

The repository variable `CF_DEPLOY_ENABLED` must be `true` for the deploy workflow to run; it is unset by default. Setup, rotation, the bookmark, rollback and the laptop guard are in [`docs/operations.md`](docs/operations.md#cloudflare-workersdev).

## Cloudflare target

The site also builds as a Cloudflare Worker with a D1 database and R2 bucket. The Node build stays the default and the
home box is still the only copy of the content. No Cloudflare account is needed for the local target: `pnpm preview:cf`
runs the Worker in local workerd with state under `.cloudflare/state`.

- `DEPLOY_TARGET` (`node`, the default, or `cloudflare`) is read at build time only. `E2E_TARGET` is read only by the
  tests and Docker script. Neither is a runtime variable.
- The runtime environment is the same as in [Configuration](#configuration). For the preview, copy `.dev.vars.example` to
  `.dev.vars` (ignored by git) and fill in the same values. `SITE_URL` is the exception: it is baked in at build time
  from the shell (`SITE_URL=… pnpm build:cf`, default `http://127.0.0.1:4322`), so it does not go in `.dev.vars`.
- Production deploys and their checks are described in [`docs/operations.md`](docs/operations.md#cloudflare-workersdev).

## Data

- `DATA_DIR` (default `./data`; `/data` in Docker) holds `portfolio.db` (SQLite) and `uploads/`. `pnpm start` runs `scripts/migrate.mjs` first, which creates both and applies the `drizzle/` migrations. Run one process per database file.
- To change the schema, edit `src/lib/server/db/schema.ts`, run `pnpm db:generate --name <change>` and commit `drizzle/` with the schema. Migration files are named `<UTC YYYYMMDDHHmmss>_<change>.sql`. Never hand-edit generated files.
- `/healthz` returns 200 only after a query against the migrated database (503 otherwise). The compose healthcheck reads it.
- Tests use an in-memory database (`createTestDb()` in `test/helpers/db.ts`); e2e uses a fresh `tmp/e2e-data`.
- `pnpm dev` does not migrate. Run `node scripts/migrate.mjs` once (and after pulling a new migration) before `pnpm dev`, or `/healthz` answers 503 (new database) or the public pages do (missing the `site_settings` migration, which `/healthz` does not check).

## Owner login

```sh
pnpm --silent admin:hash          # type the password twice; copy the printed line
# in .env (or the shell for `pnpm start`):
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD_HASH=pbkdf2_sha256:100000:…
pnpm --silent admin:totp          # scan the QR code with an authenticator app; copy line 1
ADMIN_TOTP_SECRET=<Base32 secret>
```

Use at least 12 characters. The hash has no `$`, so Docker Compose leaves it alone. `pnpm admin:totp` prints the secret on line 1, then an `otpauth://` URI and a terminal QR code; it reads `ADMIN_EMAIL` for the account label, so set that first. Sign in with the email, the password and the 6-digit "Authentication code" (spaces are ignored). Codes are accepted one step either side of the current one (about ±30 s) and a code that already signed you in is refused, so if you just signed in elsewhere, wait for the next one. A failed code counts toward the five-failures block, and the error never says which of the three was wrong. While `ADMIN_TOTP_SECRET` is unset or malformed every login is refused and the server logs ``ADMIN_TOTP_SECRET is unset or malformed; generate one with `pnpm admin:totp`.`` To rotate the password, make a new hash, update `.env`, and `docker compose up -d`; existing sessions stay valid until they expire or you sign out (delete rows from `admin_sessions` to end them all).

## Contact form

`/en/contact`, `/fr/contact` and `/vi/contact` take a message from a visitor. Every message is saved first and shown in `/admin/messages`; the email to you is a notification on top.

| Variable                                        | Effect                                                                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONTACT_TO`                                    | Where notifications go. Unset: messages are saved and marked **Delivery failed** ("CONTACT_TO is not set").                                                |
| `RESEND_API_KEY` and `MAIL_FROM`                | Both set: email through Resend (the sender must be on a domain verified in Resend). Otherwise the server only logs `mail to …: <subject>`, never the body. |
| `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | Both set: the form shows a Cloudflare Turnstile check and verifies it on the server. Otherwise no check.                                                   |

Spam controls: a hidden `website` field (bots that fill it get a normal-looking success and nothing is saved), three messages per hour per network address, optional Turnstile. The address is stored only as a hash.

Inbox: `/admin/messages` filters by inbox, unread, read, archived and failed delivery. The failed filter and the dashboard tile count the same messages: delivery failed, or still pending ten minutes after the last attempt (the server stopped mid-send), and not archived. Opening a message marks it read. If the email failed, the message page shows the error and a **Retry delivery** button; a second click while a retry is running sends nothing. Delete asks for confirmation.

## Portability rule

Code under `src/` uses only Web-standard APIs so it can move to Cloudflare Workers later. Biome rejects `node:*` imports and the `process` global in `src/**`, except in `src/lib/server/node/**`. The database and file storage come from the `#platform` import, which `package.json` maps to `src/lib/server/node/platform.ts` (libsql file and uploads folder).

## Deploy on the home box (LAN)

```bash
cp .env.example .env    # SITE_URL, PORT_BIND, ADMIN_*, HOST_BACKUP_DIR, …
docker compose up -d --build
```

Update: `git pull && docker compose up -d --build`. The full runbook (first install, health, logs, rotating the admin password, checking contact email, troubleshooting, release checklist) is [`docs/operations.md`](docs/operations.md).

## Backups

Nightly, from the host's cron:

```cron
15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/backup.mjs >> "$HOME/portfolio-backup.log" 2>&1
```

Each run writes `/backups/<UTC stamp>/` (database via `VACUUM INTO`, `uploads/`) and keeps the 7 latest days. `/backups` is the volume `portfolio-backups`, or `HOST_BACKUP_DIR` (use a folder on a second disk). Restore, with the app stopped:

```bash
docker compose stop app
docker compose run --rm --no-deps app node scripts/backup.mjs restore <stamp> && docker compose up -d
```

`bash scripts/restore-drill.sh` rehearses the whole cycle on throwaway volumes. It also restores a pulled snapshot; `bash scripts/restore-drill.sh [image] --snapshot <absolute-snapshot-directory>` uses a snapshot you name instead of a generated one. The default run generates it on the host, so it needs Node 26 and `pnpm install`; on a Docker-only box pass `--snapshot`.

### Script and backup settings

These are read by the backup, pull and push scripts and by Compose, not by the app. They are not in `astro.config.mjs`, the Worker secrets, `.dev.vars` or the deploy workflow.

| Name                           | Default                    | Meaning                                                                                       |
| ------------------------------ | -------------------------- | --------------------------------------------------------------------------------------------- |
| `BACKUP_DIR`                   | `/backups` in Docker       | Where snapshots are written. Required for direct Node runs; never `DATA_DIR`                  |
| `BACKUP_KEEP`                  | `7`                        | Days of snapshots to keep (the newest snapshot of each day)                                   |
| `HOST_BACKUP_DIR`              | volume `portfolio-backups` | Compose only: the host folder mounted as `/backups`; use a folder on a second disk            |
| `CF_ACCOUNT_ID`                | unset                      | Pull and push: Cloudflare account id; must match `cloudflare.config.ts`                       |
| `CF_D1_DATABASE_ID`            | unset                      | Pull and push: D1 database UUID; must match `cloudflare.config.ts`                            |
| `CF_R2_BUCKET`                 | unset                      | Pull and push: R2 media bucket name; must match `cloudflare.config.ts`                        |
| `CF_PULL_TOKEN`                | unset                      | Pull only: the pull API token (secret). Required to pull                                      |
| `CF_PUSH_R2_ACCESS_KEY_ID`     | unset                      | Push only, never in `.env` or Compose: R2 key id with Object Read & Write on the media bucket |
| `CF_PUSH_R2_SECRET_ACCESS_KEY` | unset                      | Push only, never in `.env` or Compose: its secret                                             |
| `CF_TUNNEL_CONFIG`             | unset                      | `compose.tunnel.yaml` only: absolute path of the tunnel's `config.yml`                        |
| `CF_TUNNEL_CREDENTIALS_FILE`   | unset                      | `compose.tunnel.yaml` only: absolute path of the tunnel's credentials JSON                    |

Compose passes the four `CF_*` names to the container empty by default, so normal startup needs none of them. `docker compose exec` inherits only the container's configured environment, so the owner sets them in `.env` and recreates the service to apply them. In a direct Node run `BACKUP_DIR` is required, and Node does not read `.env` by itself:

```sh
BACKUP_DIR=<folder> node --env-file=<private-env-path> scripts/pull-prod.mjs
```

Security tradeoff. The pull never writes to Cloudflare, but `CF_PULL_TOKEN` needs **Account > D1 > Edit**, which is account-wide and can write. It is not a read-only token and must not be described as one. Any process in the container can read it. Keep the file that holds it private (mode 0600), never paste its value into a command, and never share `docker compose config` output. The pull adds no dependency and nothing to the Worker or Node bundles.

### Pulling production

`scripts/pull-prod.mjs` exports the production D1 database, copies the R2 media into a hidden folder, then publishes `/backups/<UTC stamp>/` in the same layout as `backup.mjs`, so `list` and `restore` work on it. It prints `pull-prod: <stamp> written; removed …`. Rotation is shared with `backup.mjs`. Setup, token permissions and limits are in [`docs/operations.md`](docs/operations.md#pulling-production).

Cron has three states:

1. Now, and during a home-box fallback: the `backup.mjs` line above stays. The pull is run by hand if at all, and is not scheduled.
2. Phase 4 (until cutover): the pull cron is a disabled example, not an installed job:

   ```cron
   # Enable only at phase-5 cutover, replacing the backup.mjs line, never alongside it.
   # 15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/pull-prod.mjs >> "$HOME/portfolio-pull.log" 2>&1
   ```

3. After the cutover: the owner replaces the `backup.mjs` line with the uncommented pull line. To switch back, stop any running producer before changing cron.

Use one producer at a time. Rotation is shared, so a manual pull can evict authoritative home-box backups: before cutover run trial pulls with `-e BACKUP_DIR=/backups/pull-trial` (see `docs/operations.md`). Adding credentials does not start any schedule.

## CI

`.github/workflows/quality.yml` runs on pushes and pull requests to `master`: `pnpm check` and `pnpm e2e` (Chromium) with the Node bundle check, a Cloudflare job (`pnpm e2e:cf` and the Worker bundle check), `pnpm audit --prod --audit-level high`, and the image smoke test. Dependabot opens weekly grouped updates for GitHub Actions and npm.
