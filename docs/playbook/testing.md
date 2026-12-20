# Testing and verification

Tools: Vitest 5, `astro check` (typecheck), Biome 2 (format + lint), Playwright.

## Verification

- `pnpm check` is the gate: format:check → lint → typecheck → vitest. Run it before claiming done.
- Read the real exit code. Never pipe check output through `tail` before reading status; redirect to a file instead
  (`pnpm check > tmp/check.log 2>&1; echo EXIT=$?`).
- CI (`.github/workflows/quality.yml`) runs `pnpm check`, `pnpm e2e` plus `node scripts/check-bundle.mjs node`, a
  separate `e2e-cloudflare` job (`pnpm e2e:cf` plus `node scripts/check-bundle.mjs cloudflare`),
  `pnpm audit --prod --audit-level high` and `scripts/image-smoke.sh`. No job deploys. After a `Dockerfile` or `compose.yaml` change, run `bash scripts/image-smoke.sh` locally.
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

## Cloudflare target

- Two e2e suites share `e2e/*.spec.ts`. `pnpm e2e` (Node, `dist/`) and `pnpm e2e:cf` (builds with `build:cf`, previews the
  Worker on `127.0.0.1:4399` with a local D1, state in `tmp/e2e-cf-state`). `E2E_TARGET` selects the target and is
  test-only; `DEPLOY_TARGET` is the build switch. On macOS use `pnpm e2e:docker` and
  `E2E_TARGET=cloudflare pnpm e2e:docker`.
- `local-d1.spec.ts` and `worker-markdown.spec.ts` skip on the Node target. Last Docker run: Node 57 passed, 3 skipped
  (those two files: `local-d1` has two tests); Cloudflare 60 passed, 0 skipped.
- `node scripts/check-bundle.mjs node` fails if `dist/server` references `cloudflare:workers`.
  `node scripts/check-bundle.mjs cloudflare` checks the Worker bundle against the Option A allowlist of Node builtins (no
  compatibility flag), a deny list, and a gzip budget of 3,000,000 bytes (about 575,280 bytes across 101 modules today).
- `test/d1/batch.test.ts` runs the D1 proof through Miniflare. If Miniflare cannot start it skips, but only outside CI:
  when `CI` is set (GitHub sets it) the suite throws instead. A skip is acceptable on a local host only; CI has zero skips.
