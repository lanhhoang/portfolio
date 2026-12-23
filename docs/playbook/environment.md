# Environment gotchas

- Host is macOS 13.6 (Intel): Playwright ships no Chromium for it. Host `pnpm check`, `pnpm dev` and vitest are fine.
  Browsers run in Docker via `pnpm e2e:docker`. Docker Desktop may be stopped: `open -a Docker`, wait for `docker info`.
- The owner's live `portfolio` container holds port 4321 (`compose.yaml` pins the container name; the port comes from
  `PORT_BIND`, default 4321). Never `docker compose up`, `down` or `stop` it. Run your own servers on 4322:
  `pnpm build && DATA_DIR=tmp/<x> node scripts/migrate.mjs && PORT=4322 HOST=127.0.0.1 DATA_DIR=tmp/<x> node dist/server/entry.mjs`,
  or `pnpm dev --port 4322`. The owner also runs `pnpm dev` themselves.
- `pnpm dev` does not migrate. Run `node scripts/migrate.mjs` first against a fresh `DATA_DIR`; `pnpm start` does both.
- Scripted POSTs (curl, fetch) get 403 from Astro's `checkOrigin` unless they send
  `-H 'Sec-Fetch-Site: same-origin'`. Browsers send it, except on a plain-HTTP LAN address (incidents.md). Don't add a custom origin check (`docs/operations.md`).
- BSD `sed`: `sed -i ''` for single-line edits only. Rewrite multi-line edits (e.g. `compose.yaml` env blocks) with
  the edit tool or `python3 -I - <<'EOF'`, then re-read the file.
- `npx --yes prettier@3` exits 127 on this host (npm 11). Use `pnpm dlx prettier@3 --check <file>`.
- `astro check` also scans the gitignored `tmp/`. Name scratch files there `.txt`, or delete `.ts`/`.astro` scratch
  before the gate.
- TypeScript stays on `~6.0` (TS 7 breaks `@astrojs/check` and `@astrojs/svelte`). Don't bump it.
- npm release dates: read `npm view <pkg> time --json` per version. `time.modified` is the registry's last write,
  not a release date.
- pnpm 12 `minimumReleaseAge` can block just-released versions and write `minimumReleaseAgeExclude` into
  `pnpm-workspace.yaml`. Check that file after every install and commit only what you meant.
- The image runs as uid 65532 (`APP_UID`/`APP_GID`) with prod deps only. Bind-mounted host folders must be writable
  by that uid.
- Dates: use the system date (`date +%Y.%m.%d`, `date +%Y%m%d`) for PR titles and branch names, not commit dates.

## Cloudflare target (local)

- `cf` (the Cloudflare CLI, pinned in `package.json`) has no `preview`, `types` or `d1 execute` subcommands. Build with
  `pnpm build:cf`, preview with `pnpm preview:cf` (builds, migrates the local D1, then `astro preview` on
  `127.0.0.1:4322`; never 4321). No Cloudflare account or token is needed. When `astro preview` detects it runs under a
  coding agent it backgrounds itself; set `ASTRO_PREVIEW_BACKGROUND=false` to keep it in the foreground, or stop a
  background preview with `pnpm exec astro preview stop`.
- `SITE_URL` is baked into the Worker at build time from the shell (default `http://127.0.0.1:4322`), not read from
  `.dev.vars`. `pnpm e2e:cf` rebuilds `.cloudflare/output` for 4399, so run `pnpm preview:cf` (which rebuilds) after
  it; local D1 and R2 state in `.cloudflare/state` is untouched. The e2e runner refuses a build made for another origin.
- Migrate the local D1 with `pnpm db:migrate:cf --local` (`scripts/migrate-d1.mjs --local`, drizzle's D1 migrator through
  Miniflare). The Worker types come from the committed ambient declaration
  `src/lib/server/cloudflare/workers.d.ts`; nothing is generated before `pnpm check`.
- Ignored state: `.cloudflare/` (build output, preview state in `.cloudflare/state`), `.wrangler/`, `.dev.vars*`
  (except `.dev.vars.example`), and for e2e `tmp/e2e-cf-env` and `tmp/e2e-cf-state`.
- `astro preview` reads `.dev.vars` from the Astro root, so `vite.envDir` does not isolate it. `scripts/e2e-cloudflare.mjs`
  previews with `--root tmp/e2e-cf-env`, a directory holding a copy of `.cloudflare/output`, a re-exporting
  `astro.config.mjs` and the e2e `.dev.vars`. `vite.envDir` is still set for the build.
- `cf d1 raw` (1.2.0) has no file or stdin input: SQL goes in one argument (Linux caps it at 128 KiB) and `params` are
  strings only, so `push-to-cf.mjs` sends typed SQL literals without parameters. Remote is the default;
  `--local --persist-to <dir>` runs the same command against a throwaway local D1.
- Miniflare's D1 export (`PRAGMA miniflare_d1_export`) turns a literal `\n` into a newline when the same value also has
  a real newline. Remote D1 does not. Keep that pair out of round-trip fixtures.
- `compose.tunnel.yaml` is Linux-only (host networking), needs `-p portfolio-fallback --profile fallback`, and must never
  be combined with `compose.yaml`. Test it by rendering or with `ingress validate`, without real credentials.
- Docker e2e: `pnpm e2e:docker` runs the Node target, `E2E_TARGET=cloudflare pnpm e2e:docker` the Cloudflare target.
  Both serve on `127.0.0.1:4399` inside the container. `scripts/e2e-docker.sh` mounts per-checkout volumes for
  `.cloudflare` and `.wrangler` so Linux workerd output stays off the host. The runner's `tmp/e2e-cf-env` (a copy of
  that output plus the e2e `.dev.vars`) and `tmp/e2e-cf-state` are written under the bind-mounted `tmp/`, so they do
  land on the host; both are throwaway and recreated on every run.
