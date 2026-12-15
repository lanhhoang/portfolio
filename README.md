# Portfolio v5

Personal portfolio and blog in English, French and Vietnamese, with a single-owner admin (coming in later phases). Astro 7 server-rendered on Node 24, shipped as one Docker container for the owner's home Linux box (LAN only).

Design: `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`. Plans: `docs/superpowers/plans/`.

## What works today

- `/` redirects to `/en`, `/fr` or `/vi`: a saved `locale` cookie wins, then the browser's `Accept-Language`, then English.
- `/en`, `/fr`, `/vi` show a placeholder page and save the locale in a `locale` cookie (one year, `SameSite=Lax`).
- Any other first path segment (`/zz`, `/zz/anything`) and any unknown path render the not-found page with status 404.
- `/healthz` answers `200 ok` once the migrated database answers a query, `503` otherwise.
- Every page has one URL: a trailing slash (`/en/`) answers `301` to the bare path (`trailingSlash: "never"`).
- Every HTML page carries a `Content-Security-Policy` header with hashes for Astro's own scripts and styles; cross-origin form posts are rejected with 403.
- `/admin/login` signs the owner in (one account: `ADMIN_EMAIL` plus a password checked against `ADMIN_PASSWORD_HASH`). A 14-day session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS) slides forward with use; Sign out deletes it. `/admin` is a placeholder dashboard in an English admin shell.
- Anonymous requests to `/admin/**` redirect to `/admin/login`; anonymous admin actions are refused with 401 on any URL. Five failed logins from one address block it for 15 minutes.
- Every response carries `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY` and `Permissions-Policy`; `/admin` responses are `Cache-Control: no-store`.

## Requirements

- Node 24 (`.nvmrc`), pnpm 12.9.1 through corepack (`corepack enable`).
- Docker (Docker Desktop on macOS) for `pnpm e2e:docker` and the image smoke test.

## Develop

```sh
corepack enable
pnpm install
node scripts/migrate.mjs   # creates ./data and applies migrations
pnpm dev                   # http://localhost:4321
```

## Scripts

| Command                       | What it does                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm dev`                    | Astro dev server                                                                                     |
| `pnpm build`                  | Production build into `dist/`                                                                        |
| `pnpm start`                  | Applies migrations, then runs the built server (`PORT`, `HOST`, `DATA_DIR`, `SITE_URL` from the env) |
| `pnpm db:generate`            | Generates a migration in `drizzle/` from `schema.ts`; pass `--name <change>`                         |
| `pnpm format`                 | Biome format, writing changes                                                                        |
| `pnpm check`                  | `format:check`, `lint` (Biome), `typecheck` (`astro check`), `test` (Vitest)                         |
| `pnpm e2e`                    | Build, then Playwright against the built server (Linux and CI)                                       |
| `pnpm e2e:docker`             | The same e2e suite inside the Playwright container (macOS host)                                      |
| `pnpm admin:hash`             | Reads a password (hidden prompt, or stdin) and prints the `ADMIN_PASSWORD_HASH` value                |
| `bash scripts/image-smoke.sh` | Builds the Docker image, boots it and checks health, uid, `/data`, migrations, routes                |

On the macOS host, always use `pnpm e2e:docker`; Playwright has no Chromium build for it.

## Configuration

Server-only environment variables, declared in `astro.config.mjs`:

| Name                  | Default                 | Meaning                                                                       |
| --------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `DATA_DIR`            | `./data`                | Holds `portfolio.db` and `uploads/` (`/data` in Docker)                       |
| `SITE_URL`            | `http://localhost:4321` | Absolute public URL of the site                                               |
| `ADMIN_EMAIL`         | unset                   | Owner login email. Login is refused while unset or empty                      |
| `ADMIN_PASSWORD_HASH` | unset                   | Output of `pnpm admin:hash` (`pbkdf2_sha256:…`). Login is refused while unset |

`PORT` and `HOST` are read by the Node adapter (`4321` and `0.0.0.0` in Docker).

## Data

- `DATA_DIR` (default `./data`; `/data` in Docker) holds `portfolio.db` (SQLite) and `uploads/`. `pnpm start` runs `scripts/migrate.mjs` first, which creates both and applies the `drizzle/` migrations. Run one process per database file.
- To change the schema, edit `src/lib/server/db/schema.ts`, run `pnpm db:generate --name <change>` and commit `drizzle/` with the schema. Migration files are named `<UTC YYYYMMDDHHmmss>_<change>.sql`. Never hand-edit generated files.
- `/healthz` returns 200 only after a query against the migrated database (503 otherwise). The compose healthcheck reads it.
- Tests use an in-memory database (`createTestDb()` in `test/helpers/db.ts`); e2e uses a fresh `tmp/e2e-data`.
- `pnpm dev` does not migrate. Run `node scripts/migrate.mjs` once (and after pulling a new migration) before `pnpm dev`, or `/healthz` answers 503.

## Owner login

```sh
pnpm --silent admin:hash          # type the password twice; copy the printed line
# in .env (or the shell for `pnpm start`):
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD_HASH=pbkdf2_sha256:100000:…
```

Use at least 12 characters. The hash has no `$`, so Docker Compose leaves it alone. To rotate the password, make a new hash, update `.env`, and `docker compose up -d`; existing sessions stay valid until they expire or you sign out (delete rows from `admin_sessions` to end them all).

## Portability rule

Code under `src/` uses only Web-standard APIs so it can move to Cloudflare Workers later. Biome rejects `node:*` imports and the `process` global in `src/**`, except in `src/lib/server/node/**`.

## Deploy on the home box (LAN)

```sh
cp .env.example .env    # set SITE_URL, PORT_BIND; APP_UID/APP_GID only with HOST_DATA_DIR
docker compose up -d --build
docker compose ps       # STATUS shows healthy
```

Update: `git pull && docker compose up -d --build`. The container runs as uid/gid 65532 (override with `APP_UID`/`APP_GID`) and keeps its data in the `portfolio-data` volume, or in `HOST_DATA_DIR` when set. See the header of `compose.yaml` for backup and data notes.

## CI

`.github/workflows/quality.yml` runs on pushes and pull requests to `master`: `pnpm check` and `pnpm e2e` (Chromium), `pnpm audit --prod --audit-level high`, and the image smoke test. Dependabot opens weekly grouped updates for GitHub Actions and npm.
