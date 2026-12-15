# Portfolio v5

Personal portfolio and blog in English, French and Vietnamese, with a single-owner admin (coming in later phases). Astro 7 server-rendered on Node 24, shipped as one Docker container for the owner's home Linux box (LAN only).

Design: `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`. Plans: `docs/superpowers/plans/`.

## What works today

- `/` redirects to `/en`, `/fr` or `/vi`: a saved `locale` cookie wins, then the browser's `Accept-Language`, then English.
- `/en`, `/fr`, `/vi` show a placeholder page and save the locale in a `locale` cookie (one year, `SameSite=Lax`).
- Any other first path segment (`/zz`, `/zz/anything`) and any unknown path render the not-found page with status 404.
- `/healthz` answers `200 ok`.
- Every page has one URL: a trailing slash (`/en/`) answers `301` to the bare path (`trailingSlash: "never"`).
- Every HTML page carries a `Content-Security-Policy` header with hashes for Astro's own scripts and styles; cross-origin form posts are rejected with 403.

## Requirements

- Node 24 (`.nvmrc`), pnpm 12.9.1 through corepack (`corepack enable`).
- Docker (Docker Desktop on macOS) for `pnpm e2e:docker` and the image smoke test.

## Develop

```sh
corepack enable
pnpm install
pnpm dev            # http://localhost:4321
```

## Scripts

| Command                       | What it does                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`                    | Astro dev server                                                             |
| `pnpm build`                  | Production build into `dist/`                                                |
| `pnpm start`                  | Runs the built server (`PORT`, `HOST`, `DATA_DIR`, `SITE_URL` from the env)  |
| `pnpm format`                 | Biome format, writing changes                                                |
| `pnpm check`                  | `format:check`, `lint` (Biome), `typecheck` (`astro check`), `test` (Vitest) |
| `pnpm e2e`                    | Build, then Playwright against the built server (Linux and CI)               |
| `pnpm e2e:docker`             | The same e2e suite inside the Playwright container (macOS host)              |
| `bash scripts/image-smoke.sh` | Builds the Docker image, boots it and checks health, uid, `/data`, routes    |

On the macOS host, always use `pnpm e2e:docker`; Playwright has no Chromium build for it.

## Configuration

Server-only environment variables, declared in `astro.config.mjs`:

| Name       | Default                 | Meaning                                                      |
| ---------- | ----------------------- | ------------------------------------------------------------ |
| `DATA_DIR` | `./data`                | Where the database and uploads will live (`/data` in Docker) |
| `SITE_URL` | `http://localhost:4321` | Absolute public URL of the site                              |

`PORT` and `HOST` are read by the Node adapter (`4321` and `0.0.0.0` in Docker).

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
