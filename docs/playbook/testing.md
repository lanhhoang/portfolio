# Testing and verification

Tools: Vitest 5, `astro check` (typecheck), Biome 2 (format + lint), Playwright.

## Verification

- `pnpm check` is the gate: format:check → lint → typecheck → vitest. Run it before claiming done.
- Read the real exit code. Never pipe check output through `tail` before reading status; redirect to a file instead
  (`pnpm check > tmp/check.log 2>&1; echo EXIT=$?`).
- CI (`.github/workflows/quality.yml`) runs `pnpm check`, `pnpm e2e`, `pnpm audit --prod --audit-level high` and
  `scripts/image-smoke.sh`. After a `Dockerfile` or `compose.yaml` change, run `bash scripts/image-smoke.sh` locally.
- Fast loops: `pnpm vitest run test/admin`, `pnpm vitest run test/db/schema.test.ts`, `pnpm typecheck`, `pnpm format`.
- Prove a failure pre-exists in a scratch worktree: `git worktree add --detach /tmp/<name> master`, run it there,
  `git worktree remove --force /tmp/<name>`. Never `git checkout <sha> -- .` over the working tree.
- UI changes: screenshot at iPhone 13 width and desktop, light and dark, in `en`, `fr` and `vi`, and read the PNGs
  yourself. Check against `DESIGN.md`. Browsers run on this host only in the Playwright container (`pnpm e2e:docker`);
  take screenshots there.

## Where tests live

- `test/**` mirrors `src/` by area (`admin`, `auth`, `contact`, `content`, `db`, `design`, `i18n`, `pages`, `seo`,
  `server`, `theme`, …). Database tests use `createTestDb()` from `test/helpers/db.ts` (in-memory, migrated).
- `test/db/schema.test.ts` lists every table; add new tables there.
- `test/db/migrate.test.ts` spawns `scripts/migrate.mjs` (~3–4 s each). Under host load (Docker e2e running) it can hit
  the 5 s timeout: rerun alone before calling it a regression.
- `test/design/*` keeps `DESIGN.md`, `src/styles/global.css`, fonts and contrast in step: change them together.

## e2e

- `pnpm e2e` builds and runs `e2e/*.spec.ts` on Linux (Playwright Chromium, iPhone 13 device). On this macOS host run
  `pnpm e2e:docker`: same suite in the Playwright container, `node_modules` in per-checkout volumes, `data/` hidden.
  Never fall back to the installed Chrome.
- Arguments go to Playwright. A bare argument is a file-path regex; filter by test title with `-g`
  (`pnpm e2e:docker -g healthz`). List with `pnpm e2e:docker --list`.
- Docker stopped makes `pnpm e2e:docker` exit 1: start Docker Desktop and rerun. Never report e2e as skipped.
- The server runs on `127.0.0.1:4399` with `DATA_DIR=tmp/e2e-data` (wiped per run). `workers: 1` is deliberate: the auth
  specs share one database and one client address, and login throttling is per address. Credentials and the TOTP
  secret come from `e2e/fixtures.ts`.
