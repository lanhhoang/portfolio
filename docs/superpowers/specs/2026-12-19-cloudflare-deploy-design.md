# Cloudflare deploy, home box kept: design

Status: approved. Date: 2026-12-19.

## Intent

Cloudflare Workers becomes production for the public site and the admin. The home box (today's Docker
container) stays for two jobs:

1. **Production-like testing**: run a release on real-looking data before it goes to Cloudflare.
2. **Backup and fallback**: hold a recent copy of production data, and be able to serve the site if Cloudflare
   fails or is abandoned.

Both targets run the same code from this repo.

## Goals

- `pnpm build` produces either a Workers bundle (D1, R2, Worker secrets) or today's Node server, picked at build
  time. No runtime branching inside `src/`.
- A documented, repeatable deploy to Cloudflare, with D1 migrations applied before new code serves traffic.
- A one-way copy of production (D1 + R2) to the home box, usable both as a nightly backup and as data for
  testing on the home box.
- A one-time move of today's home-box data (SQLite + `uploads/`) into D1 and R2 for the cutover.
- The Cloudflare build is exercised before merge (CI) in workerd, not only the Node build.

## Non-goals

- Two-way sync, or the home box accepting edits that flow back to production.
- Automatic failover. Switching to the home box is a manual, documented runbook step.
- Using Cloudflare-only features beyond D1, R2 and secrets (KV sessions, Images, Queues, Durable Objects, Cron
  Triggers).
- Changing what the site does. Pages, admin flows and contact behave the same on both targets.

## Anti-goals (failure even if it "works")

- The home box can no longer be built, run, backed up or restored the way `docs/operations.md` describes today.
- Business code in `src/` learns which platform it is on (`if (cloudflare) …`).
- Production data only exists in Cloudflare with no off-Cloudflare copy.
- A deploy that can serve new code against an unmigrated D1.

## Constraints (from the repo)

- Astro 7.5, `output: "server"`, `@astrojs/node` standalone today. `@astrojs/cloudflare` v15 supports Astro ≥ 7.4
  and uses the `cf` CLI and `cloudflare.config.ts` (Wrangler and `wrangler.jsonc` are gone in v15).
- Portability rule (`docs/playbook/stack.md`): `src/**` bans `node:*` and `process`; Node code lives in
  `src/lib/server/node/**`. Composition root is `src/lib/server/context.ts` (`getDb`, `getStorage`, `getMailer`,
  `siteUrl`, `contactSettings`).
- `Db` is `LibSQLDatabase<typeof schema>`. ~20 writes use `db.batch([...])`; five insert a parent then a child
  with `sql\`last_insert_rowid()\`` in the same batch (`projects.ts`, `tags.ts`, `skills.ts`, `experience.ts`,
`posts.ts`under`src/lib/server/content/admin/`).
- Auth: own sessions in the database, PBKDF2 at 100 000 iterations (Workers cap), TOTP, login throttling by hashed
  `context.clientAddress`. Astro's Sessions API and `astro:assets` are not used.
- Uploads are content-addressed keys (`MEDIA_KEY`), served by `src/pages/media/[key].ts` through `Storage`.
- Secrets read via `astro:env/server`, which the Cloudflare adapter supports.
- Migrations: drizzle-kit generated SQL in `drizzle/` (timestamp prefix); never hand-edited. Home box applies them
  with `scripts/migrate.mjs` at container start.
- Backups: `scripts/backup.mjs` snapshots `portfolio.db` + `uploads/` into `BACKUP_DIR`; `restore <name>` with the
  app stopped; `scripts/restore-drill.sh`.
- CI: `.github/workflows/quality.yml` runs `pnpm check` and Playwright e2e against the Node build. Infra and CI
  formats copy the sibling repos first (workflow.md).

## Approaches considered

1. **One codebase, two build targets (chosen by owner).** `DEPLOY_TARGET` picks the adapter and one platform
   module; the rest of `src/` is shared. Home box keeps its Docker, migrate, backup tooling. Trade-off: home box
   runs Node, production runs workerd, so runtime differences only show on the Cloudflare build; covered by a
   workerd e2e pass.
2. **Cloudflare build everywhere**, home box runs workerd + Miniflare local D1/R2 in Docker. Closest parity, one
   build. Rejected: the fallback would rest on dev tooling with an opaque on-disk format, and it discards the
   working Docker, backup and restore-drill setup.
3. **Two-way sync** between targets. Rejected: edit conflicts and complexity for a one-owner site.

Data option chosen by owner: **one-way copy Cloudflare → home box** (B).

## Design

### 1. Build target switch

- `DEPLOY_TARGET` env at build time: `node` (default, so today's Docker and CI keep working unchanged) or
  `cloudflare`.
- `astro.config.mjs` picks `node({ mode: "standalone" })` or `cloudflare({ imageService: "passthrough" })`, and
  sets `session: false` on Cloudflare so no KV namespace is provisioned (the app does not use Astro sessions).
- Everything else in the config (CSP, `checkOrigin`, `actionBodySizeLimit`, env schema) is shared. `DATA_DIR`
  stays in the schema; it is ignored on Cloudflare.

### 2. Platform seam

- `context.ts` stays the only composition root and keeps its exported functions and signatures. Its bodies call a
  platform module that is resolved at build time to one of two files:
  - `src/lib/server/node/platform.ts`: libsql `createDb(file:${DATA_DIR}/portfolio.db)`, `fsStorage`.
  - `src/lib/server/cloudflare/platform.ts`: drizzle `d1` over `env.DB`, an `r2Storage(env.MEDIA)` adapter, from
    `import { env } from "cloudflare:workers"`.
- Mailer, `siteUrl`, `contactSettings` stay in `context.ts` (they only use `astro:env` and `fetch`).
- The mechanism for resolving the platform module (Vite alias, package `imports` condition, or similar) is left to
  the builder, with these requirements: the Node bundle never contains `cloudflare:workers`, the Workers bundle
  never contains `@libsql/client` or `node:fs`, and `astro check` type-checks both files.
- `Db` becomes a type both drivers satisfy (e.g. drizzle's async `BaseSQLiteDatabase<"async", …, typeof schema>`
  plus `batch`). `databaseReady` and every caller keep working unchanged.
- Biome: add `src/lib/server/cloudflare/**` as the place allowed to import `cloudflare:workers`; the `node:*` ban
  still applies there.

### 3. Storage on R2

- `r2Storage(bucket)` implements the existing `Storage` interface (`put` with `httpMetadata.contentType`, `get`
  returning bytes + stored content type, `delete`). Keys are the same `MEDIA_KEY` names as on disk, flat, no
  prefix, so a home-box `uploads/<key>` maps 1:1 to an R2 object `<key>`.
- Served through the existing `/media/[key]` route, so headers, caching and the PDF résumé route are unchanged. No
  public R2 bucket.

### 4. Database on D1

- Same schema, same `drizzle/` migrations. Production migrations are applied with the `cf` D1 migrations command
  pointed at `drizzle/`, as a step before the deploy step; deploy stops if it fails.
- Must be proven on local D1 before relying on it (spike in phase 1 or 2):
  - every `db.batch` path, especially the five `last_insert_rowid()` batches, returns the same ids as libsql;
  - drizzle-kit's generated SQL and migration naming are accepted by the D1 migrations runner, and its tracking
    table does not clash with drizzle's `__drizzle_migrations` when the same SQL is later imported into libsql.
  - If either fails, the builder picks the smallest fix (e.g. rewrite the three batches to use `returning` ids, or
    run drizzle's own D1 migrator) and records it in the plan.

### 5. Cloudflare config and secrets

- Workers **Paid plan** (owner decision, 2026-12-20, after the phase 3 CPU gate measured 17 ms on a login request
  against Free's 10 ms). Paid's default CPU limit per request is 30 s; the project keeps its 3 MB compressed bundle
  budget (`scripts/check-bundle.mjs`). See §9 for the CPU benchmark gate.
- DNS for the domain is on Cloudflare (owner). The Worker serves the production hostname through a custom domain
  route. Before cutover (phase 3) it is reached on its `*.workers.dev` hostname only (builder's call: admin is
  already password + TOTP, so no extra access control).
- `cloudflare.config.ts` declares the Worker name, `compatibilityDate` ≥ 2026-08-04, bindings `DB` (D1) and `MEDIA`
  (R2), and the custom domain route. No KV, no Images binding.
- Secrets (`ADMIN_*`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_*`) are Worker secrets, set with the
  `cf` CLI; `SITE_URL` is a plain var. Local workerd runs read `.dev.vars` (gitignored, with a committed
  `.dev.vars.example`).
- Turnstile keys must allow the production hostname.
- `context.clientAddress` on Workers comes from `cf-connecting-ip` (adapter default); the throttle and contact
  rate limit keep using it.

### 6. Deploy flow

- Scripts: `build:cf` (`DEPLOY_TARGET=cloudflare astro build`), `preview:cf` (workerd locally, local D1/R2),
  `db:migrate:cf` (local or remote), `deploy:cf` (migrate remote, then deploy).
- **GitHub Actions deploys every push to `master` automatically** (owner decision), Dependabot merges included.
  Requirements:
  - Never deploys a commit whose Quality checks (`pnpm check`, Node e2e, workerd e2e) failed. Mechanism (a `needs:`
    job in `quality.yml`, or a separate workflow on `workflow_run`) is the builder's.
  - One deploy at a time (`concurrency` group, no cancel-in-progress), so two quick merges cannot interleave
    migrate and deploy.
  - Order: build → record a D1 Time Travel bookmark → migrate remote D1 → deploy. Stops at the first failure.
  - Cloudflare API token in a GitHub environment (e.g. `production`) scoped to this account's Workers + D1 edit.
  - Disabled until phase 3 creates the production resources.
- Consequence: **the home box test happens before merge, not after.** To try a release on production-like data,
  the owner builds the PR branch on the home box (`git checkout <branch> && docker compose up -d --build`) after
  a fresh `pull-prod` restore. Merging is the go-live. `docs/operations.md` describes this flow.
- Migrations must be backward-compatible with the previous release (expand, then contract in a later PR), because
  the old Worker serves traffic between migrate and deploy, and because a code rollback does not undo a migration.
- Rollback: revert the PR and merge (redeploys the previous code). Data rollback: D1 Time Travel to the bookmark
  logged by the deploy job.
- Break-glass: `pnpm deploy:cf` from the laptop with a personal `cf` login, same script, documented in the
  runbook. Outside CI (no `CI` env), `deploy:cf` first runs a guard (owner decision) and exits non-zero, deploying
  nothing, unless:
  - the working tree is clean (`git status --porcelain` empty, untracked files included);
  - after `git fetch origin master`, `HEAD` equals `origin/master`.
    The guard prints which check failed. It has no override flag; to ship something else, merge it first.

### 7. Production → home box copy

- New `scripts/pull-prod.mjs` (Node, runs on the home box or in its container) with a read-only Cloudflare API
  token:
  1. Export D1 to SQL (`cf d1 export` or the D1 export API), load it into a fresh SQLite file.
  2. Sync R2 into an uploads folder: list objects, download only keys not already present (keys are
     content-addressed, so a present key never changes).
  3. Write the result as a normal snapshot in `BACKUP_DIR` (same layout and name format as `backup.mjs`), then
     rotate with the existing keep rule.
- The home box takes production data with the existing `backup.mjs restore <name>` (app stopped), only when the
  owner runs it; no automatic restore, so staging work is never wiped by cron.
- Cron (builder's call): after cutover the host cron runs `pull-prod` nightly **instead of** `backup.mjs`, since the
  home box database is then only staging data. While the home box is serving in fallback (§10), the runbook
  switches cron back to `backup.mjs`. One job at a time keeps the shared rotation rule correct.
- API token: scoped as tightly as the D1 export and R2 read APIs allow (builder's call, read-only if possible).
- Effect: every snapshot is both an off-Cloudflare backup of production and a ready test dataset. D1 Time Travel
  covers short-term undo inside Cloudflare.
- `scripts/restore-drill.sh` gains a run against a pulled snapshot.

### 8. Push home box → Cloudflare (cutover and fail-back)

- `scripts/push-to-cf.mjs`, **repeatable** (owner decision: fail-back re-pushes): replaces all application data in
  the migrated remote D1 with the home box SQLite data (data only; schema comes from migrations; migration
  tracking table untouched), and uploads every file in `uploads/` missing from R2. R2 objects not on the home box
  are left alone (content-addressed, harmless).
- Refuses to run unless the home box database is at the same migration as D1.
- Takes a D1 Time Travel bookmark first and prints it.
- Verified by `pull-prod` afterwards and comparing row counts per table and the uploads key set.
- Used twice: the first cutover (runbook: freeze admin edits on the home box, push, verify, attach custom
  domain, keep the home box running as fallback) and every fail-back (§10).

### 9. Testing

- Unit tests stay on libsql (fast, existing helpers).
- New focused tests: `r2Storage` against a local R2 binding or a fake with the R2 API shape; the batch +
  `last_insert_rowid()` paths against local D1.
- E2E: the existing Playwright suite also runs against the Cloudflare build under workerd (`astro preview`, local
  D1 migrated, `.dev.vars` from `e2e/fixtures`). CI runs both targets. `pnpm e2e:docker` on macOS keeps covering
  Node; how the workerd e2e runs on this macOS host is left to the builder (`environment.md`).
- Throttle tests rely on one client address; confirm workerd preview gives a stable `clientAddress` locally.
- **CPU benchmark gate (phase 2):** measure CPU time per request under workerd for login (PBKDF2 100 000), image
  upload, and the heaviest public page (blog list with markdown). The Free plan's 10 ms failed in phase 3 (17 ms on a
  login request); the owner chose the Paid plan. The gate now records the numbers and stops on any `exceededCpu`
  outcome. Password hashing is not
  changed without the owner. Also check the Cloudflare bundle against 3 MB compressed.

### 10. Failover to the home box

- Reach: a Cloudflare Tunnel (`cloudflared` on the home box) to the production hostname. This covers a Workers,
  D1 or R2 outage, not losing Cloudflare entirely; for that, the runbook says to move DNS elsewhere and expose the
  home box another way (documented, not built).
- Steps (runbook): restore the latest pulled snapshot, set `SITE_URL` to the production URL, check Turnstile allows
  the hostname, detach the Worker's custom domain and route the hostname to the tunnel, switch cron to
  `backup.mjs`. The admin stays fully usable.
- Fail-back: freeze admin edits, `push-to-cf` (§8), verify, move the hostname back to the Worker, switch cron back
  to `pull-prod`.
- The tunnel is set up and tested once in phase 5, then left stopped.

### 11. Docs

- `docs/operations.md`: Cloudflare section (setup, secrets, deploy, migrate, rollback, pull-prod, failover to home
  box, cutover). Home-box section stays, reframed as staging + fallback.
- `README.md`: deploy targets table; portability rule mentions the `cloudflare/` folder.
- `docs/playbook/stack.md` and `environment.md`: platform seam rule, `cf` CLI notes.

## Phasing (proposal; the plan decides)

1. Platform seam + shared `Db` type, Node only. No behavior change; `pnpm check` and e2e green.
2. Cloudflare target: adapter switch, `cloudflare/platform.ts`, `r2Storage`, `cloudflare.config.ts`, local D1
   migrations, D1 batch spike, CPU benchmark gate, workerd e2e in CI.
3. Production setup and deploy: Cloudflare resources, secrets, `deploy:cf`, deploy-on-merge workflow, runbook.
   Served on `*.workers.dev` only.
4. Production → home box `pull-prod` snapshots, cron, restore drill.
5. Cutover and fallback: `push-to-cf`, verify, attach custom domain, tunnel set up and tested, docs.

## Left to the builder

- Platform module resolution mechanism (within the requirements in §2).
- Exact shared `Db` type expression.
- `pull-prod` export path (`cf` CLI vs HTTP API) and how it runs inside or beside the container.
- File names of new scripts and package script names.
- How workerd e2e runs on macOS.

## Owner decisions

- Cloudflare is production; the home box is staging and fallback.
- Approach 1 (two build targets); data option B (one-way copy to the home box).
- Workers Free plan, benchmark first, consider Paid later. Benchmarked in phase 3: Free failed; Workers Paid (2026-12-20).
- GitHub Actions deploys on every merge to `master`.
- Fail-back re-pushes home box data to Cloudflare (`push-to-cf` is repeatable).
- DNS on Cloudflare; fallback reached through a Cloudflare Tunnel.
- Laptop break-glass deploy guarded: clean tree and `HEAD` = `origin/master`, no override.

## Calls made for the owner to check

- Home-box testing moves before merge (build the PR branch), because merge now deploys.
- Phase 3 runs on `*.workers.dev` with no extra access control.
- Nightly cron runs `pull-prod` instead of `backup.mjs` after cutover; switched back during fallback. No automatic
  restore into the home box.
- `push-to-cf` replaces D1 data wholesale and only adds to R2.
- Deploy job takes a D1 Time Travel bookmark before every migration.
