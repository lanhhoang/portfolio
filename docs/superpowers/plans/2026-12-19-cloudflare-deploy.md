# Cloudflare Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan phase by phase. Work from the phase files listed in the phase
> index; this parent holds the shared contracts and the task list. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Cloudflare Workers (D1 + R2 + Worker secrets) production, deployed on every merge to `master`, while the
home-box Docker container keeps building from the same code as staging and fallback with a nightly copy of production
data.

**Architecture:** `DEPLOY_TARGET=node|cloudflare` (default `node`) picks the Astro adapter and one platform module at
build time. `src/lib/server/context.ts` stays the only composition root; it calls `openDb()` / `openStorage()` from
the module behind the `#platform` import, which is `src/lib/server/node/platform.ts` (libsql + files) unless the
Cloudflare build aliases it to `src/lib/server/cloudflare/platform.ts` (D1 + R2). Both targets share one schema, one
`drizzle/` folder and one migration tracking table, so database snapshots move between them as plain SQLite.

**Tech Stack:** Astro 7.5, `@astrojs/node` 11, `@astrojs/cloudflare` 15 (Cloudflare Vite plugin 2, workerd), `cf`
CLI + `cloudflare.config.ts`, Drizzle ORM 0.45 (`drizzle-orm/libsql`, `drizzle-orm/d1`), Miniflare (tests), Vitest 5,
Playwright 1.66, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md`

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`

---

## Global Constraints

- Each phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-cf-<phase-slug>`.
  Verify and replan the phase file against current `master` before coding (plans.md).
- `DEPLOY_TARGET` unset or `node` must build exactly today's Node server: `pnpm build`, `pnpm e2e`, `pnpm e2e:docker`,
  `docker compose up -d --build`, `scripts/backup.mjs`, `scripts/restore-drill.sh` keep working unchanged.
- No runtime platform branching in `src/` (spec anti-goal). Platform code lives only in `src/lib/server/node/**` and
  `src/lib/server/cloudflare/**`; nothing else imports from either folder except `context.ts` through `#platform`.
- The Node bundle never contains `cloudflare:workers`; the Workers bundle never contains `@libsql/client`, `libsql`,
  `@libsql/*`, `node:fs`, `node:fs/promises` or `node:path`. Every other Node builtin in the Workers bundle must be on the
  checker's allowlist with a reason (Option A, phase 2). Enforced by `scripts/check-bundle.mjs` in CI from phase 2.
- `context.ts` keeps its exports and signatures: `getDb(): Db`, `getStorage(): Storage`, `siteUrl(): URL`,
  `getMailer(): Mailer`, `contactSettings(): ContactSettings`. It stays the only reader of `astro:env`.
- Biome: `noNodejsModules` / `noProcessGlobal` keep applying to `src/**` except `src/lib/server/node/**`. That includes
  `src/lib/server/cloudflare/**`; `cloudflare:workers` is not a `node:` module and needs no exception.
- **One migration tracking table on both targets:** drizzle's `__drizzle_migrations` (`hash`, `created_at` =
  journal `when`), written by drizzle's own migrator logic. Cloudflare's `d1_migrations` runner is not used, so a D1
  export imports into libsql and `scripts/migrate.mjs` sees it as up to date, and the reverse.
- Migrations stay backward-compatible with the previous release (expand, then contract in a later PR). Never
  hand-edit `drizzle/`; `pnpm db:generate --name <change>`.
- Workers Paid plan (owner decision 2026-12-20, after Free's 10 ms CPU limit failed at 17 ms on login; 3 MB compressed
  bundle budget kept). Password hashing (PBKDF2-SHA256, 100 000
  iterations) is not changed without the owner.
- `@astrojs/cloudflare`, `cf` and `miniflare` are devDependencies: the Node runtime image (`pnpm install --prod`) must
  not grow by the workerd binary.
- Secrets never enter the repo. Committed: `.dev.vars.example` only; `.dev.vars` is gitignored (phase 2 adds the
  rule; today's `.env.*` rule does not cover it).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e:docker` on
  this host (both targets from phase 2). One commit per task, `type(scope): summary`; docs in their own commit. No
  push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge
  Danger.
- Never touch the owner's live `portfolio` container or port 4321; own servers use 4322 (environment.md). e2e servers
  keep 4399.
- Plan files are checked with `pnpm dlx prettier@3 --check <file>`.

## Verified facts (2026-12-19, current `master` f504605)

1. drizzle-orm 0.45.4: `LibSQLDatabase<S>` and `DrizzleD1Database<S>` both extend
   `BaseSQLiteDatabase<'async', R, S>` and declare the same `batch<U extends BatchItem<'sqlite'>, T extends
Readonly<[U, ...U[]]>>(batch: T): Promise<BatchResponse<T>>`.
2. `type Db = BaseSQLiteDatabase<"async", unknown, typeof schema> & Pick<LibSQLDatabase<typeof schema>, "batch">`
   accepts both drivers. With it, `astro check` on the whole repo passes (0 errors, scratch worktree) **only if**
   `createDb` returns `LibSQLDatabase<typeof schema>`: `drizzle-orm/libsql/migrator`'s `migrate` (used by
   `test/helpers/db.ts`) needs the concrete type.
3. `drizzle-orm/d1/migrator` writes the same `__drizzle_migrations` rows as the libsql migrator (`hash`,
   `created_at` = `folderMillis`) and applies pending migrations in one `session.batch`.
4. `src/pages/healthz.ts` imports `databaseReady` from `db/client.ts`, which imports `@libsql/client`. `createDb`
   must leave that file or the Workers bundle drags libsql in.
5. `createDb` callers: `context.ts`, `test/helpers/db.ts`, `test/db/migrate.test.ts`, `test/db/client.test.ts`,
   `test/pages/healthz.test.ts`.
6. Five `last_insert_rowid()` batches: `src/lib/server/content/admin/{projects,tags,skills,experience,posts}.ts`. 19
   `db.batch` call sites in `src/` in total (also `auth/throttle.ts`, `admin/{shared,profile,resume}.ts`).
7. `e2e/fixtures.ts` `sql()` opens `tmp/e2e-data/portfolio.db` with libsql directly (auth reset, login replay clear,
   contact and public-site specs). A workerd e2e run needs another way to reach the local D1 (phase 2 decides).
8. `fsStorage` derives `contentType` from the key's extension (`jpg png webp avif pdf`, else
   `application/octet-stream`); it ignores the `contentType` passed to `put`.
9. `cf deploy` and `cf build` run the framework command (`astro build`) themselves, not the package `build` script; the
   `DEPLOY_TARGET` env must be set on the `cf` process. `cf deploy --prebuilt` deploys existing Build Output;
   `--no-provision` refuses to create resources; `--dry-run` needs no credentials. `cf` needs `"type": "module"`
   (already set) and `cf` as a devDependency for `cf/config`.
10. `@astrojs/cloudflare@15` peers `astro ^7.5.0` and depends on `@cloudflare/vite-plugin ^2.0.3` and `vite ^8.4.2`.
11. `sanitize-html` pulls `postcss`, whose `lib/{input,map-generator,previous-map}.js` require `fs`/`path`. It is
    imported only on admin save paths (`content/markdown.ts`), but it is in the Workers bundle. **Measured (2026-12-19,
    `master` 6c3ffd4):** the bundle has bare `fs`, `path` and `url` imports (postcss, source-map-js, nanoid via
    sanitize-html). workerd at compatibility date `2026-12-01` resolves them with no flags, so `nodejs_compat` is not
    set. Owner decision (Option A): these three are allowlisted in the checker; `node:fs`, `node:path` and libsql stay
    denied. Fallback C, adding `nodejs_compat` if the Cloudflare upload or the first admin save rejects bare builtins,
    is recorded in phase 3.
12. Quality workflow uses `concurrency: quality-${{ github.ref }}` with `cancel-in-progress: true`; a deploy job inside
    it could be cancelled mid-migration, so deploy is a separate workflow.
13. Sibling repos (`yourtube`, `alf`) have only `quality.yml`; no deploy workflow to copy.
14. `package.json` `"imports": { "#platform": "./src/lib/server/node/platform.ts" }` resolves in `astro check`,
    Vitest and `pnpm build` with no other config (scratch worktree probe).
15. Biome 2.6 `noNodejsModules` does not flag `import { env } from "cloudflare:workers"` under `src/**`.

## Open questions each phase must close first (throwaway script, pinned versions)

| #   | Question                                                                                                           | Phase | Fallback if "no"                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Does the Cloudflare build resolve `#platform` through `vite.resolve.alias` set in `astro.config.mjs`?              | 2     | Proven in scratch (6c3ffd4): the alias wins; the Worker bundle imports `cloudflare:workers` and the Node build does not. Else alias in the Cloudflare Vite plugin config, or a `workerd` condition in `package.json` `imports`           |
| Q2  | Do the five `last_insert_rowid()` batches return the same ids on D1 (Miniflare) as on libsql?                      | 2     | Rewrite those five to insert the parent with `.returning()`, then batch the children (smallest diff)                                                                                                                                     |
| Q3  | Does `drizzle-orm/d1/migrator` apply `drizzle/` to a Miniflare D1 unchanged?                                       | 2     | Stop and report: the one-tracking-table rule depends on it                                                                                                                                                                               |
| Q4  | How do Node scripts reach local D1 (e2e `sql()`, local migrate)?                                                   | 2     | Proven: Miniflare 5 native options (`resourcePersistencePath` = preview's `.cloudflare/state/v3`, `env: { DB: { type: "d1" } }`, no D1 id) reach the same database, both ways; else stop and ask (`cf d1 execute` is absent in cf 1.2.0) |
| Q5  | How is remote D1 migrated with drizzle's tracking rows (D1 REST `/query` from `scripts/migrate-d1.mjs`, or other)? | 3     | Owner decision; do not switch to `d1_migrations` without updating pull/push                                                                                                                                                              |
| Q6  | Which API exports D1 and lists/reads R2 with the narrowest token (D1 export REST + R2 REST, or R2 S3 API)?         | 4     | Use what works; record the token scopes in `docs/operations.md`                                                                                                                                                                          |
| Q7  | Does workerd give a stable non-empty `context.clientAddress` locally, and `cf-connecting-ip` in prod?              | 2, 3  | Locally proven in scratch: `astro preview` gives `127.0.0.1` for both, so no header shim is needed; prod mismatch is a stop-and-report                                                                                                   |

---

## Directory layout and file boundaries

| Path                                        | Responsibility                                                                    | Phase |
| ------------------------------------------- | --------------------------------------------------------------------------------- | ----- |
| `src/lib/server/db/client.ts`               | `type Db` (shared), `databaseReady(db)`; no driver import                         | 1     |
| `src/lib/server/node/db.ts`                 | `createDb(url)` on libsql (moved from `db/client.ts`)                             | 1     |
| `src/lib/server/node/platform.ts`           | Node `openDb`, `openStorage` (libsql file, `fsStorage`)                           | 1     |
| `src/lib/server/platform.ts`                | `PlatformConfig`, `Platform` types only                                           | 1     |
| `src/lib/server/storage.ts`                 | `Storage`, `memoryStorage`, `contentTypeOf(key)` (moved from `fs-storage.ts`)     | 1     |
| `src/lib/server/context.ts`                 | Composition root; imports `#platform`                                             | 1     |
| `package.json` `imports`                    | `"#platform": "./src/lib/server/node/platform.ts"`                                | 1     |
| `astro.config.mjs`                          | `DEPLOY_TARGET` switch: adapter, `session`, `#platform` alias                     | 2     |
| `src/lib/server/cloudflare/platform.ts`     | Workers `openDb` (drizzle d1 on `env.DB`), `openStorage` (`r2Storage(env.MEDIA)`) | 2     |
| `src/lib/server/cloudflare/r2-storage.ts`   | `r2Storage(bucket)`; no `cloudflare:workers` import (unit-testable)               | 2     |
| `cloudflare.config.ts`                      | Worker name, `compatibilityDate`, flags, `DB`, `MEDIA`, (phase 5) domain          | 2, 5  |
| `.dev.vars.example`                         | Local workerd secrets template (e2e values)                                       | 2     |
| `scripts/check-bundle.mjs`                  | Forbidden-import and size check per target                                        | 2     |
| `test/d1/batch.test.ts`                     | Q2/Q3 on Miniflare D1                                                             | 2     |
| `test/server/r2-storage.test.ts`            | `r2Storage` against a fake bucket                                                 | 2     |
| `playwright.config.ts`, `e2e/fixtures.ts`   | `E2E_TARGET=node\|cloudflare` server and db access                                | 2     |
| `.github/workflows/quality.yml`             | Adds workerd e2e and bundle checks                                                | 2     |
| `scripts/migrate-d1.mjs`                    | Applies `drizzle/` to remote D1 with drizzle tracking rows (Q5)                   | 3     |
| `scripts/deploy-guard.mjs`                  | Laptop guard: clean tree, `HEAD == origin/master`                                 | 3     |
| `scripts/d1-bookmark.mjs`                   | Prints the current D1 Time Travel bookmark                                        | 3     |
| `.github/workflows/deploy.yml`              | Deploy after Quality succeeds on `master`                                         | 3     |
| `scripts/pull-prod.mjs`                     | D1 export + R2 sync → `BACKUP_DIR` snapshot                                       | 4     |
| `scripts/push-to-cf.mjs`                    | Home box data → D1 (replace) + R2 (add-only)                                      | 5     |
| `docs/operations.md`, `README.md`, playbook | Runbooks and rules                                                                | 1–5   |

## Shared contracts

### Db (`src/lib/server/db/client.ts`, phase 1)

```ts
// No driver module at all, not even as a type (pinned by test/db/client.test.ts).
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
export type Db = BaseSQLiteDatabase<"async", unknown, typeof schema> & {
  batch<U extends BatchItem<"sqlite">, T extends Readonly<[U, ...U[]]>>(
    batch: T,
  ): Promise<BatchResponse<T>>;
}; // fact 1: the signature libsql and D1 both declare
export async function databaseReady(db: Db): Promise<boolean>; // body unchanged
```

`src/lib/server/node/db.ts`: `export function createDb(url: string): LibSQLDatabase<typeof schema>` (body unchanged,
`LOCK_WAIT_MS` moves with it). No caller uses `.run()` results or `ResultSet` fields today; code that needs them must
not be added to shared modules.

### Platform (`src/lib/server/platform.ts`, phase 1)

```ts
export interface PlatformConfig {
  dataDir: string; // from astro:env DATA_DIR; ignored on Cloudflare
}
export interface Platform {
  openDb(config: PlatformConfig): Db;
  openStorage(config: PlatformConfig): Storage;
}
```

Each platform file exports `openDb` and `openStorage` as named functions and ends with
`({ openDb, openStorage }) satisfies Platform;` so `astro check` type-checks both files against one contract even
though only one is ever resolved. Node: `openDb({ dataDir })` → `createDb(\`file:${dataDir}/portfolio.db\`)`,
`openStorage({ dataDir })`→`fsStorage(\`${dataDir}/uploads\`)`. Cloudflare: `drizzle(env.DB, { casing: "snake_case",
schema })`from`drizzle-orm/d1`, `r2Storage(env.MEDIA)`, with `import { env } from "cloudflare:workers"`.

`context.ts` keeps its lazy singletons and calls `openDb({ dataDir: DATA_DIR })` / `openStorage(...)` from
`#platform`.

### Module resolution

- `package.json`: `"imports": { "#platform": "./src/lib/server/node/platform.ts" }`. TypeScript (`moduleResolution:
Bundler`), Vitest and the Node build all resolve it there with no config.
- `astro.config.mjs` on `DEPLOY_TARGET=cloudflare` adds
  `vite.resolve.alias: { "#platform": fileURLToPath(new URL("./src/lib/server/cloudflare/platform.ts", import.meta.url)) }`
  (Q1). Any other `DEPLOY_TARGET` value than `node`, `cloudflare` or unset throws at config load with the allowed
  values.

### Storage

- `contentTypeOf(key: string): string` moves to `src/lib/server/storage.ts` (same map, same fallback); `fsStorage`
  imports it.
- `r2Storage(bucket: MediaBucket): Storage` in `src/lib/server/cloudflare/r2-storage.ts`, where `MediaBucket` is a
  local structural interface (the subset of `R2Bucket` used: `put(key, value, { httpMetadata: { contentType } })`,
  `get(key)` → `{ arrayBuffer(), httpMetadata?: { contentType? } } | null`, `delete(key)`). `get` returns
  `httpMetadata.contentType` when set, else `contentTypeOf(key)`. Keys are stored as given (flat `MEDIA_KEY` names);
  `serveMedia` already rejects anything else.

### Cloudflare config (`cloudflare.config.ts`, phase 2)

- `worker.name: "portfolio"`, `compatibilityDate: "2026-12-01"` (≥ 2026-08-04; use the newest date the installed
  workerd accepts). No `compatibilityFlags`: fact 11 is closed without `nodejs_compat` (Option A).
- `worker.env`: `DB` = D1 binding, `MEDIA` = R2 binding, `SITE_URL` plain value. Resource ids/names filled in phase 3
  (`portfolio` D1 database, `portfolio-media` R2 bucket). No KV, no Images.
- Secrets (set with `cf`, not in the file): `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`,
  `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`.
- `workersDev: true` until cutover; `domains: [<production hostname>]` added in phase 5.
- `.gitignore` gains `.dev.vars`, `.dev.vars.*` (with `!.dev.vars.example`), `.cloudflare/`, `.wrangler/`.

### Scripts (`package.json`)

| Script          | Command (sketch)                                                                                                                                   | Phase |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `build`         | unchanged (`astro build`, Node)                                                                                                                    | –     |
| `build:cf`      | `DEPLOY_TARGET=cloudflare cf build`                                                                                                                | 2     |
| `preview:cf`    | local workerd on port 4322 with local D1/R2, migrated first                                                                                        | 2     |
| `db:migrate:cf` | `node scripts/migrate-d1.mjs --local \| --remote`                                                                                                  | 2, 3  |
| `e2e:cf`        | `pnpm build:cf && E2E_TARGET=cloudflare playwright test`                                                                                           | 2     |
| `build:cf:prod` | `SITE_URL=<workers.dev origin> pnpm build:cf` (`SITE_URL` is baked in at build time)                                                               | 3     |
| `deploy:cf`     | guard (outside CI) → `build:cf:prod` → bundle check → `cf-preflight` → bookmark → `db:migrate:cf --remote` → `cf deploy --prebuilt --no-provision` | 3     |
| `pull:prod`     | `node scripts/pull-prod.mjs`                                                                                                                       | 4     |
| `push:cf`       | `node scripts/push-to-cf.mjs`                                                                                                                      | 5     |

`scripts/e2e-docker.sh` forwards `E2E_TARGET` into the container so `E2E_TARGET=cloudflare pnpm e2e:docker` runs the
workerd suite on this host (workerd's Linux binary installs into the container's `node_modules` volume).

### Environment

- Build-time: `DEPLOY_TARGET` (read in `astro.config.mjs` via `process.env`, not in `env.schema`). Test-only:
  `E2E_TARGET`. Both documented in README.
- Runtime env schema unchanged. Phase 4 adds `pull-prod` variables (`CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`,
  `CF_R2_BUCKET`, `CF_PULL_TOKEN`, plus R2 S3 keys if Q6 picks S3) to `.env.example`, `compose.yaml`, README table;
  they are script env, not `astro:env`.

### Deploy workflow (`.github/workflows/deploy.yml`, phase 3)

- `on: workflow_run: { workflows: [Quality], types: [completed], branches: [master] }`; job `if:
github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'`.
- `concurrency: { group: deploy-production, cancel-in-progress: false }`.
- `environment: production` holding `CLOUDFLARE_API_TOKEN` (Workers Scripts edit + D1 edit, this account) and
  `CLOUDFLARE_ACCOUNT_ID`.
- Checks out `github.event.workflow_run.head_sha`; steps `pnpm build:cf:prod` → `check-bundle.mjs cloudflare` → `cf-preflight` → `node scripts/d1-bookmark.mjs` (logged) →
  `pnpm db:migrate:cf --remote` → `cf deploy --prebuilt --no-provision --message <sha>`. Action pins as in
  `quality.yml`.
- Quality must include the workerd e2e job (phase 2) so "Quality green" covers both targets.

### Snapshots (phases 4–5)

- `pull-prod` writes `${BACKUP_DIR}/<NAME>/portfolio.db` + `uploads/` in `backup.mjs`'s layout and `NAME` format
  (`YYYY-MM-DDTHHMMSSZ`), then applies `backup.mjs`'s keep rule (reuse its exported functions; extract them to a shared
  module if they are not exported).
- `push-to-cf` refuses unless `select hash from __drizzle_migrations order by created_at` is identical on both sides;
  it never touches `__drizzle_migrations` and replaces every other table's rows.

---

## Tasks

Phase files copy these tasks (or split them a/b/c) and add the steps. The parent wins on conflict.

### Phase 1: Platform seam, Node only

**Task 1.1: Shared `Db` type and `createDb` move.** Modify `src/lib/server/db/client.ts`; create
`src/lib/server/node/db.ts`; update the five `createDb` callers (fact 5). Test: existing suite; add a type-level test in
`test/db/client.test.ts` that a `DrizzleD1Database<typeof schema>` value is assignable to `Db` (`expectTypeOf`).
Done when `pnpm check` passes and `src/lib/server/db/client.ts` has no runtime import of `@libsql/client` or
`drizzle-orm/libsql`.

**Task 1.2: Platform contract and `#platform` import.** Create `src/lib/server/platform.ts`,
`src/lib/server/node/platform.ts`; add `package.json` `imports`; rewrite `context.ts` bodies; move `contentTypeOf` to
`storage.ts`. Tests: `test/server/storage.test.ts` gains `contentTypeOf` cases (`a.JPG` → `image/jpeg`, `x.pdf` →
`application/pdf`, `x.bin` and `noext` → `application/octet-stream`); a new `test/server/platform.test.ts` opens the
Node platform on a temp dir and round-trips a file and a `databaseReady` call after `migrate`. Done when `pnpm check`,
`pnpm e2e:docker` and `bash scripts/image-smoke.sh` pass with no behavior change.

**Task 1.3: Docs.** `docs/playbook/stack.md` (platform seam rule, `#platform`, the two platform folders),
`README.md` portability paragraph. Docs commit.

### Phase 2: Cloudflare target, local only

**Task 2.1: Adapter switch and config.** Add devDependencies `@astrojs/cloudflare@^15`, `cf`, `miniflare` (check
`pnpm-workspace.yaml` `allowBuilds` / `minimumReleaseAgeExclude` after install); `astro.config.mjs` switch (node
default; `cloudflare({ imageService: "passthrough" })`, `session: false`, `#platform` alias; unknown value throws);
`cloudflare.config.ts`; `.gitignore`; `.dev.vars.example`. Close Q1. Done when `pnpm build` output is unchanged in kind
(`dist/server/entry.mjs`) and `pnpm build:cf` succeeds.

**Task 2.2: Cloudflare platform and `r2Storage`.** Create `src/lib/server/cloudflare/{platform,r2-storage}.ts`. Tests
in `test/server/r2-storage.test.ts` with an in-memory fake `MediaBucket`: put then get returns the same bytes and the
put content type; an object without `httpMetadata` gets `contentTypeOf(key)`; get of a missing key → `null`; delete
then get → `null`; returned bytes are a copy (mutating them does not change a second get).

**Task 2.3: D1 proof tests.** `test/d1/batch.test.ts` on Miniflare D1: apply `drizzle/` with `drizzle-orm/d1/migrator`
(Q3); assert `__drizzle_migrations` hashes equal the libsql migrator's on `createTestDb()`; run `createProject`,
`createTag`, the skills, experience and post create paths through `Db` and assert the child rows reference the parent
id returned (Q2); `claimLoginAttempt` returns a boolean and reads the inserted id internally from `.returning({ id })` (test that dependency; keep the boolean API). Fix per the Q2 fallback if needed. Mark the file so it
skips with a clear message only if Miniflare cannot start on the host, and runs in CI always.

**Task 2.4: Bundle check.** `scripts/check-bundle.mjs <node|cloudflare>`: fails if the target's server output
contains a forbidden specifier (Global Constraints) or, for `cloudflare`, the gzipped Worker bundle is ≥ 3 MB; prints
the size. Fact 11 is closed by the Option A allowlist and deny list (no `nodejs_compat`).

**Task 2.5: Local workerd run and e2e.** `preview:cf`, `db:migrate:cf --local` (close Q4), `E2E_TARGET` in
`playwright.config.ts` (cloudflare: migrate local D1 fresh, serve the Cloudflare build on 4399 with `.dev.vars` values
from `e2e/fixtures.ts`), `e2e/fixtures.ts` `sql()` per target, `scripts/e2e-docker.sh` forwards `E2E_TARGET`. Close
Q7 locally. Done when the full existing suite passes on both targets with no spec skipped for `cloudflare`.

**Task 2.6: CI.** `quality.yml`: `scripts/check-bundle.mjs node` after `pnpm e2e`; new job `e2e-cloudflare` (same
setup, `pnpm e2e:cf`, `check-bundle.mjs cloudflare`). Docs: `docs/playbook/environment.md` (`cf`, workerd e2e on this
host), `testing.md` (two targets). Docs commit.

### Phase 3: Production on `*.workers.dev` and deploy-on-merge

**Task 3.1: Resources and first manual deploy (owner in the loop).** Owner creates the D1 database and R2 bucket
(commands listed in the phase file) and sets Worker secrets; ids go into `cloudflare.config.ts`, and the `workers.dev`
`SITE_URL` comes from `build:cf:prod` (checked on the built output by `cf-preflight`). `scripts/migrate-d1.mjs --remote` (close Q5), first `cf deploy --prebuilt --no-provision`.
Owner smoke: `/healthz`, `/en`, admin login with TOTP, an upload, the contact form.

**Task 3.2: CPU benchmark gate.** Moved here from spec phase 2: measuring needs a real Worker, and this is the first
one. Measure CPU ms (Workers observability or `cf` tail) for login, a 5 MB image upload, a 10 MB PDF upload, and
`/en/blog`. Record numbers and compressed bundle size in the phase PR. The Free 10 ms limit failed (17 ms on a login request) and the owner chose
Workers Paid (2026-12-20): record the numbers, and **stop on any `exceededCpu` outcome**; do not continue to 3.3
until the numbers are recorded. Close Q7 in prod
(`clientAddress` = `cf-connecting-ip`).

**Task 3.3: Deploy scripts and guard.** `scripts/deploy-guard.mjs` (exits non-zero with the failed check's name unless
`CI` is set, or the tree is clean including untracked files and `HEAD` equals `origin/master` after `git fetch origin
master`; no override flag), `scripts/d1-bookmark.mjs`, `deploy:cf`. Tests in `test/scripts/deploy-guard.test.ts` on a
temp git repo with a bare `origin`: dirty tracked file → fails "working tree"; untracked file → fails; behind
`origin/master` → fails "HEAD"; ahead → fails; clean and equal → passes; `CI=1` → passes without git checks.

**Task 3.4: Deploy workflow.** `.github/workflows/deploy.yml` per the contract; owner creates the `production`
environment and token. Verified by the next merge's run log (build → bookmark → migrate → deploy) and a deliberate
no-op migration-free merge. Docs: `docs/operations.md` Cloudflare section (setup, secrets, deploy, break-glass,
rollback = revert PR, Time Travel restore from the logged bookmark, expand/contract rule, home-box testing of a PR
branch before merge). Docs commit.

### Phase 4: Production → home box copies

**Task 4.1: `pull-prod`.** Close Q6. `scripts/pull-prod.mjs` (plain ESM, runs in the container: `docker compose exec
-T app node scripts/pull-prod.mjs`): D1 export → fresh SQLite file → R2 incremental sync (download only keys not in
the previous snapshot's `uploads/` or the target folder) → snapshot in `BACKUP_DIR` → rotation. Writes to a temp name
and renames on success, so a failed run leaves no partial snapshot. Dockerfile copies the script. Tests in
`test/scripts/pull-prod.test.ts` with a fake API (local HTTP server): snapshot layout and name match `backup.mjs`;
second run downloads only new keys; a failed export leaves no snapshot dir; rotation keeps `BACKUP_KEEP`.

**Task 4.2: Restore compatibility.** `scripts/restore-drill.sh` gains a run against a pulled snapshot; a test asserts
that a snapshot built from a D1-shaped dump (`__drizzle_migrations` present, written by the D1 migrator in Miniflare)
restores and `scripts/migrate.mjs` reports it up to date without re-running `init`.

**Task 4.3: Cron and docs.** `compose.yaml` comment and `docs/operations.md`: nightly cron runs `pull-prod` instead of
`backup.mjs` after cutover, never both; manual restore only; token scopes. New env vars in `.env.example`,
`compose.yaml`, README. Docs commit.

### Phase 5: Cutover and fallback

**Task 5.1: `push-to-cf`.** `scripts/push-to-cf.mjs` (runs on the home-box host or laptop with a personal `cf` login):
refuse on migration mismatch; print a Time Travel bookmark; replace all non-tracking tables in remote D1 with the home
box rows (one atomic request if the API allows, else ordered deletes then inserts with foreign keys respected);
upload `uploads/` files missing from R2 with `contentType = contentTypeOf(key)`. Tests with a fake API: mismatch
refuses before any write; tracking table never written; rows and missing keys sent, present keys skipped; rerun is
idempotent.

**Task 5.2: Cutover (owner in the loop).** Runbook steps: freeze admin edits on the home box, `push:cf`, `pull:prod`
and compare row counts per table + uploads key set, add `domains` to `cloudflare.config.ts` and merge (deploys),
switch Turnstile hostname and `SITE_URL` secret, switch cron to `pull-prod`.

**Task 5.3: Tunnel fallback, set up once.** `cloudflared` on the home box routed to the production hostname, tested
end to end once with the Worker's domain detached, then stopped. Docs: `docs/operations.md` failover and fail-back
runbook (spec §10), home-box section reframed as staging + fallback; README deploy targets table. Docs commit. After
this phase merges, delete this feature's spec and plans (workflow.md step 4).

---

## Review Focus

- **Workers bundle drags in Node-only code** (a shared module imports `node/**`, `@libsql/client` or `node:fs`/`node:path` through
  a new path) → build or first request fails in production only. Pinned by `scripts/check-bundle.mjs` in CI (Task
  2.4) plus the workerd e2e job (Task 2.6).
- **Snapshot moved between targets is not recognised as migrated** (tracking table mismatch) → home box
  `migrate.mjs` re-runs `init` on a restored pull and crashes, or `push-to-cf` writes into a mismatched schema. Pinned
  by Task 2.3 (identical hashes), Task 4.2 (restore then migrate is a no-op) and Task 5.1 (mismatch refuses).
- **Upload without stored content type** (objects written by `push-to-cf`, or by hand in the dashboard) → served as
  `application/octet-stream` and images break. Pinned by the `r2Storage` fallback test (Task 2.2) and `push-to-cf`
  setting `contentTypeOf(key)` (Task 5.1).
- **Login throttle keyed on a missing or shared address under workerd** → every visitor shares one throttle bucket,
  or login throws. Pinned by running `e2e/admin-auth.spec.ts` throttle tests on the Cloudflare target (Task 2.5) and
  the production `clientAddress` check (Task 3.2).
- **Two quick merges, or a red Quality run** → interleaved migrate/deploy, or broken code shipped. Pinned by
  `deploy.yml`'s `workflow_run` success condition and no-cancel concurrency (Task 3.4); the laptop path by the guard
  tests (Task 3.3).

## Phase order

| #   | Phase                 | File                                              | Usable result                                                                             |
| --- | --------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Platform seam         | `2026-12-19-cloudflare-deploy-phase-1-seam.md`    | Same Node site; `Db` and storage behind `#platform`; ready for a second target            |
| 2   | Cloudflare target     | `2026-12-19-cloudflare-deploy-phase-2-target.md`  | `pnpm build:cf` / `preview:cf` run the site in local workerd; CI e2e on both targets      |
| 3   | Production and deploy | `2026-12-19-cloudflare-deploy-phase-3-deploy.md`  | Site live on `*.workers.dev`; CPU numbers; every merge deploys; break-glass `deploy:cf`   |
| 4   | Pull production       | `2026-12-19-cloudflare-deploy-phase-4-pull.md`    | Nightly off-Cloudflare snapshots usable as backup and staging data                        |
| 5   | Cutover and fallback  | `2026-12-19-cloudflare-deploy-phase-5-cutover.md` | Production hostname on Cloudflare; repeatable fail-back; tested tunnel fallback; runbooks |

## Deviations from the spec (for the owner)

- CPU benchmark gate moves from phase 2 to phase 3 Task 3.2: it needs a real Worker, and phase 3's first manual deploy
  on `*.workers.dev` is that Worker. Auto-deploy (Task 3.4) still waits for the gate.
- D1 migrations use drizzle's migrator logic (`__drizzle_migrations`) instead of the `cf` D1 migrations command, so one
  tracking table works on both targets (spec §4 allowed this fallback; chosen up front because the `cf` runner's own
  table would break `pull-prod` restores).
- Expected outcome to plan for: PBKDF2 at 100 000 iterations likely costs more than 10 ms CPU on Workers (≈50 ms on the
  owner's Intel Mac in Node). The gate will probably stop phase 3 for an owner decision.
