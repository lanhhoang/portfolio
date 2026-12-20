# Cloudflare Deploy Phase 2: Build Target Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add local Cloudflare Workers/D1/R2 without changing the Node site or home-box tooling.

**Usable result:** `pnpm build:cf` / `pnpm preview:cf` run the site in workerd; Quality tests both targets without an account.

**Architecture:** Assume phase 1 merged: `src/lib/server/db/client.ts` holds shared `Db`/`databaseReady`, `src/lib/server/node/db.ts` exports concrete libsql `createDb`, `src/lib/server/platform.ts` holds `PlatformConfig`/`Platform`, `context.ts` imports `#platform`, and `storage.ts` exports `contentTypeOf`. Only Cloudflare builds alias the package's Node-default import. D1 shares schema/migrations/tracking; R2 implements `Storage` behind existing media routes.

**Tech Stack:** Astro 7.5, `@astrojs/cloudflare` 15.0.0, `cf` 1.2.0, `@cloudflare/vite-plugin` 2.2.0, Miniflare 5.20261216.0 (workerd), Drizzle 0.45.4, Vitest 5.1.2, Playwright 1.66, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md` (§§1–5, 9)

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md` and its shared contracts are authoritative, including CPU benchmarks in Task 3.2.

**Parent plan tasks:** Tasks 2.1–2.6 are retained. Task 2.1 is split into 2.1a/2.1b, as permitted by `docs/playbook/plans.md`; decisions are unchanged. Execute **2.1a → 2.2 → 2.4 (bundle check and Worker-runtime parity) → 2.1b → 2.3 → 2.5 → 2.6**. Each listed task has its own acceptance gate and commit.

**Branch:** `20261219-portfolio-v5-cloudflare-deploy-phase-2-target` (the real branch; the earlier `YYYYMMDD-cf-target` placeholder is retired). Created from `master` after phase 1 merges. One phase, one PR.

**Verified against:** `master` `6c3ffd4` in the scratch worktree `/tmp/p2-verify`, with the pinned versions above. Phase 1 is present on `master` (`src/lib/server/platform.ts`, `src/lib/server/node/{db,platform,fs-storage}.ts`); `src/lib/server/cloudflare/` does not exist yet.

**Revision notes:**

1. **Fact 11 is closed with a measured result.** The Worker bundle contains bare `fs`, `path` and `url` imports (from postcss, source-map-js and nanoid via sanitize-html). workerd resolves them without `nodejs_compat`, so no compatibility flag is set. The owner chose **Option A** (2026-12-19): the checker denies `@libsql/client`, `node:fs`, `node:fs/promises` and `node:path`, and allowlists each other builtin with a reason. Fallback C (`nodejs_compat`) is recorded in phase 3.
2. **Miniflare v5 native options replace the v4 shape.** `new Miniflare({ modules, d1Databases, script })` is rejected by 5.20261216.0. Tests use `workers: [{ config: { … } }]`, `resourcePersistencePath` and `env: { DB: { type: "d1" } }` with **no D1 id**. Miniflare with id `DB` or `portfolio` opens a different database.
3. **Types come from a committed ambient declaration**, `src/lib/server/cloudflare/workers.d.ts`. `cf` 1.2.0 has no type generator, and including `.cloudflare/types/index.d.ts` in `tsconfig` breaks `e2e/smoke.spec.ts` (workerd globals conflict with DOM types). Generated `.cloudflare/` output is excluded from `tsconfig`.
4. **`SITE_URL` is a build-time text binding** read from `process.env` in `cloudflare.config.ts`, with fallback `http://127.0.0.1:4322`. Setting it at preview time does not change the served value; the e2e build sets it to 4399.
5. **`.dev.vars` wins over the shell environment.** The adapter overwrites declared secrets from `.dev.vars` when the file exists. The e2e runner therefore loads secrets from a temporary directory, not the developer's `.dev.vars`, and this isolation is proven before use.
6. **`astro preview` runs in the foreground only when asked.** It backgrounds with `--background`, or when agent detection fires unless `ASTRO_PREVIEW_BACKGROUND` is set. `scripts/e2e-cloudflare.mjs` runs `astro preview --ignore-lock --host 127.0.0.1 --port 4399` in the foreground with `ASTRO_PREVIEW_BACKGROUND=false` (verified in `node_modules/astro/dist/cli/preview/index.js`), inherits stdio, and forwards signals. Playwright's `webServer` sets `gracefulShutdown: { signal: "SIGTERM", timeout: 5000 }`. `astro preview stop` applies only to backgrounded previews.
7. **Q4 is proven:** a separate Miniflare 5 connection, with the native options above and the same persistence root, reads and writes the same D1 database as `astro preview` while preview is running, in both directions.
8. **Local Q7 is proven:** no proxy is needed. Preview delivers a stable `cf-connecting-ip` of `127.0.0.1` when the header is absent. The parent's fallback proxy is not used.
9. **Worker-runtime parity is a test.** `renderMarkdown` output from the built Worker matches Node output for a fixed sample, and a Cloudflare-only Playwright spec asserts this through the admin preview action.
10. **Vitest skip uses a top-level probe.** Vitest 5.1.2 rejects `beforeAll(ctx => ctx.skip())`. The D1 suite probes Miniflare at module load with `describe.skipIf`, and a failed probe throws when `CI` is set.
11. **Docker and host mounts are isolated.** `scripts/e2e-docker.sh` bind-mounts the whole checkout, so host `.dev.vars` and `.cloudflare` state reach the container. The script gives `.cloudflare` and `.wrangler` their own volumes. The host `.dev.vars` stays visible at `/work/.dev.vars`; isolation relies only on `CF_ENV_DIR`/`vite.envDir` (`.dockerignore` applies to image builds, not bind mounts).
12. **Parent wording conflict is corrected.** The parent says `claimLoginAttempt` "returns the inserted id". Its API returns `boolean` and reads the id internally from `.returning({ id })`. The parent wording is corrected in the same edit set; behavior is unchanged.
13. **Tests are in Step 1 of every task**, and dense steps are split into numbered sub-steps.
14. Second review round folded in

## Global Constraints

- Revalidate paths against merged phase 1 before implementation; do not copy today's pre-seam imports. Throwaway probes belong under `/tmp`, not repository `tmp/`, which `astro check` scans. Record pinned versions, commands, exit codes and actual test counts in the pull request's Evidence section.
- Do not branch on the runtime platform in `src/`. Preserve `context.ts` signatures, lazy singletons and exclusive ownership of `astro:env`. Biome's Node-module/process bans also cover `cloudflare/**` (the override is `src/** !src/lib/server/node/**`); `cloudflare:workers` needs no exception.
- **Forbidden imports (Option A).** Node output must not contain `cloudflare:workers`. Worker output must not contain `@libsql/client`, `libsql`, `@libsql/*`, `node:fs`, `node:fs/promises` or `node:path`. Every other Node builtin specifier, bare or `node:`-prefixed, must appear on the checker's allowlist with a reason; unlisted builtins fail. The gzip-compressed Worker must be **< 3 MB (3,000,000 bytes)**. CPU and password decisions remain with phase 3 and the owner.
- Both databases must use only drizzle's `__drizzle_migrations` tracking table, with identical hashes and journal timestamps. Never hand-edit `drizzle/`, use `cf d1 migrations apply`, or open workerd's internal SQLite with libsql. This phase creates no production resources, identifiers, domains, deployments or remote migrations.
- Cloudflare packages remain development dependencies. Preserve Node build/start, Docker, backup/restore and developer secrets/state. Never touch the live `portfolio` container or port 4321. Use 4322 for local preview and 4399 for end-to-end tests, with Chromium only.
- Entry scripts (`scripts/local-d1.mjs`, `scripts/migrate-d1.mjs`, `scripts/e2e-cloudflare.mjs`, `scripts/check-bundle.mjs`) guard their CLI code with `import.meta.main`. Importing them must not start Miniflare, read build output or touch the network.
- After every task, run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` and read `EXIT=0` before committing. Both full Docker test targets are required before handoff; stopped Docker is a failure, not a skip.
- Make one commit per task, with Task 2.6 documentation committed separately. Do not push, open a pull request or merge without the owner. Task 2.1a requires only the Node build; Task 2.1b closes the Cloudflare build acceptance and requires the real Cloudflare build after Tasks 2.2 and 2.4.

**Terms:** CF means Cloudflare; D1 and R2 are its database and object-storage products. DB means database; SQL means Structured Query Language; FK means foreign key; SSR means server-side rendering; KV means key-value storage. CI means continuous integration; e2e means end-to-end testing; PR means pull request; CLI means command-line interface; API means application programming interface; CPU means central processing unit. TS means TypeScript; MIME means Multipurpose Internet Mail Extensions and identifies media types; CSP means Content Security Policy; HTTP means Hypertext Transfer Protocol; URL means Uniform Resource Locator; JSON means JavaScript Object Notation. MB here means 1,000,000 bytes. Miniflare is the local Cloudflare runtime library; workerd is the runtime it runs.

## Verified facts this phase relies on

Each fact has its evidence. Facts resolved by the scratch build of 2026-12-19 (`/tmp/p2-verify`, master `6c3ffd4`) are marked **Proven**.

- **Packages (Proven).** `pnpm add -D @astrojs/cloudflare@15.0.0 cf@1.2.0 miniflare@5.20261216.0` installs cleanly. `pnpm-workspace.yaml` needs `workerd: true` under `allowBuilds` (current value is only `esbuild: true`); no `minimumReleaseAge` exception. The lock pulls `@cloudflare/vite-plugin` 2.2.0, `@cloudflare/workers-types` 5.20261216.1, `vite` 8.4.3 and `workerd` 1.20261216.1.
- **Adapter and CLI (Proven).** `@astrojs/cloudflare@15` peers `astro ^7.5.0` and depends on `@cloudflare/vite-plugin ^2.0.3` and `vite ^8.4.2`. It accepts `imageService: "passthrough"`; `session: false` suppresses KV. `DEPLOY_TARGET=cloudflare pnpm exec cf build` exits 0 without credentials and without `nodejs_compat`. `cf build` runs `astro build` itself, so `DEPLOY_TARGET` must be set on the `cf` process.
- **`cf` 1.2.0 surface (Proven).** Top-level commands: `build`, `deploy`, `dev`, `migrate`, `d1`, `r2`, `workers`. There is **no** `cf preview`, no `cf types` and no `cf d1 execute`. `cf d1` subcommands are `create delete edit get insights list migrations query raw time-travel undelete`, with global `--local` and `--persist-to`. Local `cf d1 query` is not used in this phase. `cf --help` prints an "AGENT COMMAND DISCOVERY" banner; ignore it.
- **Build output (Proven).** `.cloudflare/output/v1/config.json` is written by the producer only. The Worker is at `.cloudflare/output/v1/workers/default/{bundle/,assets/,worker.config.json}`. `bundle/` holds `entry.mjs` plus `chunks/*.mjs` (101 modules). `worker.config.json` has `manifest: { type: "partial", mainModule: "entry.mjs", modules: {} }`: the module list is **not** in the manifest, so the checker walks `bundle/` recursively. `workers/prerender/` also exists and is excluded. The adapter adds `nodejs_als` to the prerender worker at build time only.
- **Bundle contents (Proven).** Gzip total of non-map files in `bundle/` is **576,133 bytes**, well below 3 MB. Non-relative specifiers: `highlight.js` (and `/private`), `drizzle-orm/sqlite-core`, `cloudflare:workers`, `svelte`, `astro:middleware`, `#shared`, `#server`, `astro`, `node:async_hooks` (svelte render context, one dynamic `import()`; the other hit is a JSDoc `@import` comment), `node:crypto` (svelte server `sha256` fallback, reached only through `obfuscated_import("node:crypto")`, so a lexer does not report it as an import), and bare `fs`, `path`, `url` (three static `import * as` in `chunks/markdown_*.mjs`, from postcss 8.5.35, source-map-js 1.3.0 and nanoid via sanitize-html). No `node:fs` and no `node:path`. The string `libsql` appears only inside drizzle comment paths, so the checker must parse import specifiers, not grep raw text.
- **Bare builtins under workerd (Proven).** workerd at compatibility date `2026-12-01` resolves bare `fs` and `path` with flags `[]` and with `["nodejs_compat"]`; `typeof fs.readFileSync` is `function` in both. Owner decision (Option A) keeps flags unset. Fallback C, adding `nodejs_compat` if the Cloudflare upload or the first admin save rejects bare builtins, is recorded in phase 3.
- **Worker markdown parity (Proven in scratch).** `renderMarkdown` from the built Worker chunk runs in workerd with no flags. Its output matches Node's Vitest output for a sample containing `<script>`, `<style>`, an `onclick` attribute and a code fence. The fixed sample and expected HTML are committed in `e2e/markdown-parity.ts` (Task 2.4).
- **Type-checking (Proven).** `import { env } from "cloudflare:workers"` fails `astro check` with TS2307 with or without `.cloudflare/`. Including `.cloudflare/types/index.d.ts` in `tsconfig` makes `e2e/smoke.spec.ts` fail (workerd globals collide with DOM `HTMLFormElement`/`Response`). A committed ambient `src/lib/server/cloudflare/workers.d.ts` passes `astro check` with 0 errors and passes Biome. No new dependency.
- **Preview (Proven).** `DEPLOY_TARGET=cloudflare astro preview --host 127.0.0.1 --port 4322` starts a background daemon controlled with `astro preview stop|status|logs`. With `--ignore-lock` and `ASTRO_PREVIEW_BACKGROUND=false` it stays in the foreground, and `/healthz` returns 200 after `cf build`. It warns "Missing required secrets" but runs. `/healthz` is 503 until migrated and 200 afterwards. Preview state is `.cloudflare/state/v3/{d1,r2,kv,cache,…}`. Preview passes D1 to Miniflare as `env: { DB: { type: "d1" } }` (no id) with worker name `portfolio` and `resourcePersistencePath` `<root>/.cloudflare/state/v3`.
- **Persistence override (Proven).** `cloudflare({ persistState: { path: X } })` stores state at `X/v3`. Default is `.cloudflare/state/v3`.
- **Q4, D1 sharing (Proven).** A separate Miniflare 5 instance with native options `{ resourcePersistencePath: ".cloudflare/state/v3", enableDevRegistry: false, telemetry: { enabled: false }, workers: [{ config: { name: "portfolio", compatibilityDate: "2026-12-01", env: { DB: { type: "d1" } }, manifest: { mainModule: "m.mjs", modules: { "m.mjs": { type: "esm", contents: "export default { fetch() { return new Response('ok') } }" } } } } }] }` makes `getD1Database("DB")` open the same database as preview. Migrated through drizzle's D1 migrator before preview, preview `/healthz` returns 200. A script write while preview is alive is visible to preview; a preview login action write is visible to the script; a script reconnect reads it back.
- **Miniflare v5 API (Proven).** The v4 shape `new Miniflare({ modules: true, d1Databases, script, compatibilityDate })` is rejected with "Unrecognized keys". Use the native v5 `workers` option or `convertV4MiniflareOptions({...})` (accepts modules, script, `d1Databases`, compatibility; throws on `modulesRules`). Confirmed: `mf.ready`, `getD1Database`, `dispose`, `resourcePersistencePath`. The `d1Persist` option does not exist in v5.
- **Q3, D1 side (Proven).** `drizzle-orm/d1/migrator` applied to `drizzle/` in a fresh Miniflare D1 writes 3 tracking rows, and a rerun changes nothing. The `sqlite_master` names that differ from libsql are not yet compared; that comparison is a Task 2.3 test.
- **Q1, module alias (Proven).** The Cloudflare bundle imports `cloudflare:workers` four times and sends queries to D1 (`D1PreparedQuery`). Node `pnpm build` exits 0, writes `dist/server/entry.mjs`, and `dist/server` contains no `cloudflare:workers`.
- **Q7, local client address (Proven).** Preview with no `cf-connecting-ip` gives `context.clientAddress` `127.0.0.1` and header `127.0.0.1`. An explicit header `9.9.9.9` gives `clientAddress` `9.9.9.9`, so a loopback request can spoof the header locally; this is a local-only concern. Miniflare's core entry worker takes `request.cf.clientIp` from the workerd connection and fills the header when missing. The `@astrojs/cloudflare` adapter validates the header (`dist/utils/cf-helpers.js`). The production proof remains Task 3.2.
- **`SITE_URL` (Proven).** A text binding is baked into `worker.config.json` at build time. `SITE_URL=http://127.0.0.1:4399 cf build` serves 4399 even when preview starts on `--port 4399`. Setting `SITE_URL` only at preview time does not change it. `public-site.spec.ts:55` requires `SITE_URL` to equal Playwright's `baseURL`.
- **Secrets and `.dev.vars` (Proven).** Shell variables reach `astro:env` secrets when no `.dev.vars` exists (`ADMIN_EMAIL=shell@x` worked). When `.dev.vars` exists, it **wins** over the shell: the adapter's `setProcessEnvFromBindings` (`cloudflare-config.js`) overwrites declared secrets from `.dev.vars.<mode>` or `.dev.vars` under the directory given by `vite.envDir`. The e2e run sets `vite.envDir` to `process.env.CF_ENV_DIR`, an empty temporary directory, so the root `.dev.vars` is never read. Task 2.5 Step 5 proves it.
- **Vitest 5.1.2 (Proven).** `beforeAll(ctx => ctx.skip())` fails with `FixtureParseError`. Use a top-level probe with `describe.skipIf`.
- **Svelte `obfuscated_import` (Proven).** The shipped chunk `chunks/runtime_*.mjs` contains a multi-line `var obfuscated_import = (module_name) => import(/* @vite-ignore */ module_name);`, then `crypto$1 ??= globalThis.crypto?.subtle?.digest ? globalThis.crypto : (await obfuscated_import("node:crypto")).webcrypto;`. Its only other dynamic specifiers are relative chunk imports. `node:async_hooks` in svelte's `render-context.js` is `import("node:async_hooks")`, dynamic only. `es-module-lexer@3` (transitive, already in the lockfile) reports this as a dynamic import with `specifier` `undefined` for the variable argument.
- **Biome override (Proven).** The existing override `src/** !src/lib/server/node/**` already covers `src/lib/server/cloudflare/**`.
- **Docker context (not yet proven).** `Dockerfile` line 20 `COPY . .` in the `build` stage copies everything not in `.dockerignore`. Task 2.1a Step 5 proves the exclusion.
- **Drizzle 0.45.4 (from the parent).** `LibSQLDatabase<S>` and `DrizzleD1Database<S>` share `batch`; `migrate` from `drizzle-orm/libsql/migrator` and `drizzle-orm/d1/migrator` both write `__drizzle_migrations` with `hash` and `created_at` = journal `when`. D1 batches pending statements.
- **Five parent/child batches.** In admin `projects`, `tags`, `skills`, `experience` and `posts`. Tag and group creation return success without data. `FormResult<T>` in `src/lib/server/forms.ts` has success shape `{ ok: true; data?: T }`, so successful results still need a data guard before `.id` access.
- **`claimLoginAttempt` (source, `src/lib/server/auth/throttle.ts`).** Signature `(db: Db, ipHash: string, now: Date): Promise<boolean>`. Its batch uses `.returning({ id: loginAttempts.id })` and reads `inserted[0].id`. It returns `false` after deleting its own row when the count exceeds `LOGIN_MAX_FAILURES` (5). The parent's "returns the inserted id" is corrected in the parent (Revision note 12).
- **PostCSS, fixture rows (source).** `sanitize-html` pulls PostCSS 8.5.35, which requires bare `fs`/`path` (allowlisted under Option A). Fixture SQL returns bound-parameter row objects used by auth, contact and public-site tests. Preserve Quality's pinned setup/browser-cache, audit, image and concurrency patterns.
- **Quality pins (source).** `.github/workflows/quality.yml`: `concurrency: quality-${{ github.ref }}` with `cancel-in-progress: true`; the job list and pinned actions are copied verbatim into the new job.

## Open questions still open in this phase

The table keeps only what the findings do not settle. Settled questions are in Verified facts above, and the acceptance tests below keep them as regressions.

| Question                              | Proof                                                                                                          | Pass criterion                                                                                                 | Parent fallback                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Q2: Do all five batches preserve ids? | Task 2.3 Step 5 compares the five real create paths on Miniflare D1 and libsql.                                | Every child FK matches its new parent, including repeated inserts and batch-returned rows.                     | Insert the parent with `.returning()`, then batch children; report lost atomicity.                              |
| Q3: Do the two databases match?       | Task 2.3 Step 4 compares the filtered `sqlite_master` names, tracking hashes and timestamps, and reruns.       | Equal names, equal tracking rows, no change on rerun.                                                          | Stop and report; the one-tracking-table rule depends on it.                                                     |
| Q4 and Q1 acceptance                  | Task 2.5 Step 3 proves Q4 in `/tmp`; Task 2.5 Step 6 repeats it in Playwright. Task 2.1b repeats the Q1 build. | Bound writes are visible in both directions without credentials; Cloudflare platform is selected in the build. | If shared persistence fails, stop and ask; `cf d1 execute` does not exist in cf 1.2.0, so no silent substitute. |

## Review Focus

- **Wrong platform resolves** → runtime-only crashes. Pinned by the Q1 build check and the bundle checker.
- **D1 ids or tracking drift** → orphaned children or restored migrations rerun. Pinned by the Q2/Q3 tests.
- **R2 loses MIME or bytes** → broken media or mutable storage. Pinned by five storage cases with a copying fake.
- **Fixture D1 differs from preview, or the address is unstable** → false-green auth and e2e. Pinned by bidirectional D1 access and the login-throttle spec on the Cloudflare target.
- **Forbidden import slips past the checker** (dynamic import, unlisted builtin, chunk) → production-only breakage. Pinned by adversarial checker tests.
- **Developer secrets or state leak into a run or image** (`.dev.vars` wins over shell; Docker bind mount) → false-green or leaked secrets. Pinned by the isolation proof and the Docker context check.

---

### Task 2.1a: Dependencies and Node-safe target configuration

This is the first half of parent Task 2.1. Cloudflare acceptance belongs to Task 2.1b, not this commit.

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `astro.config.mjs`, `.gitignore`, `.dockerignore`, `tsconfig.json`
- Create: `cloudflare.config.ts`, `.dev.vars.example`, `test/server/deploy-target.test.ts`

**Interfaces:** Node-default package import unchanged; `build:cf` = `DEPLOY_TARGET=cloudflare cf build`.

- [ ] **Step 1: Write the failing tests** in `test/server/deploy-target.test.ts` (normal Vitest and Node imports):

```ts
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test("Cloudflare build sets target on cf itself", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  expect(pkg.scripts["build:cf"]).toBe("DEPLOY_TARGET=cloudflare cf build");
});

function loadConfig(target: string | undefined) {
  const env = { ...process.env };
  if (target === undefined) delete env.DEPLOY_TARGET;
  else env.DEPLOY_TARGET = target;
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "await import('./astro.config.mjs')"],
    { env, encoding: "utf8", cwd: process.cwd() },
  );
}

test("unknown or empty DEPLOY_TARGET fails at config load", () => {
  for (const bad of ["bogus", ""]) {
    const result = loadConfig(bad);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("DEPLOY_TARGET must be node or cloudflare");
  }
});

test("unset and node DEPLOY_TARGET load the Node config", () => {
  expect(loadConfig(undefined).status).toBe(0);
  expect(loadConfig("node").status).toBe(0);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/server/deploy-target.test.ts`. Expected FAIL: the script is absent, and the config accepts `bogus`.
- [ ] **Step 3: Implement the dependencies and config.**
  1. `pnpm add -D @astrojs/cloudflare@15.0.0 cf@1.2.0 miniflare@5.20261216.0`.
  2. In `pnpm-workspace.yaml`, add `workerd: true` under `allowBuilds` beside `esbuild: true`. Add no `minimumReleaseAgeExclude`.
  3. Keep TypeScript at `~6.0`.
  4. In `astro.config.mjs`, import `cloudflare` from `@astrojs/cloudflare` and `fileURLToPath` from `node:url`. Preserve CSP, origin, body-size, env and plugins. Add:

```js
const target = process.env.DEPLOY_TARGET ?? "node";
if (!["node", "cloudflare"].includes(target)) throw new Error("DEPLOY_TARGET must be node or cloudflare");
// Inside defineConfig:
adapter: target === "cloudflare" ? cloudflare({ imageService: "passthrough" }) : node({ mode: "standalone" }),
session: target === "cloudflare" ? false : undefined,
```

5. Only when `target === "cloudflare"`, merge into the existing `vite.resolve.alias`:
   `{ "#platform": fileURLToPath(new URL("./src/lib/server/cloudflare/platform.ts", import.meta.url)) }`.

6. Create `cloudflare.config.ts`:

```ts
import { bindings, defineConfig } from "cf/config";
export default defineConfig({
  worker: {
    name: "portfolio",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    env: {
      DB: bindings.d1(),
      MEDIA: bindings.r2(),
      SITE_URL: bindings.text(process.env.SITE_URL ?? "http://127.0.0.1:4322"),
    },
  },
});
```

No `compatibilityFlags` (Option A). No D1 id and no R2 name; those are phase 3.

- [ ] **Step 4: Declare secrets and ignores.**
  1. In `cloudflare.config.ts`, add `bindings.secret()` for the eight keys `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`. Do not put values in the file.
  2. Create `.dev.vars.example` with placeholders and a comment that tells the developer to copy it to `.dev.vars` for a local preview. It contains no owner values.
  3. In `.gitignore`, add these lines in order: `.dev.vars`, `.dev.vars.*`, `!.dev.vars.example`, `.cloudflare/`, `.wrangler/`.
  4. Prove with `git check-ignore -v .dev.vars .dev.vars.local .cloudflare/x .wrangler/x` (all match) and `git check-ignore .dev.vars.example` (no output, meaning not ignored).
- [ ] **Step 5: Protect Docker and typechecking.**
  1. Add `.dev.vars`, `.dev.vars.*`, `.cloudflare` and `.wrangler` to `.dockerignore`. The Dockerfile's `build` stage runs `COPY . .`, so Git exclusions do not protect secrets or state.
  2. Add `.cloudflare` and `.wrangler` to `tsconfig.json`'s existing `exclude` beside `dist`. Do not remove `dist`.
  3. Prove the Docker context. Run `docker build --target build -t portfolio-ctx-probe .` with throwaway `.dev.vars`, `.dev.vars.local`, `.cloudflare/x` and `.wrangler/x` in the checkout. Then, for each path, run `docker run --rm portfolio-ctx-probe ls /app/<path>`. Each run must exit nonzero and print `No such file` for that path. Run the paths one at a time (`/app/.dev.vars`, `/app/.dev.vars.local`, `/app/.cloudflare`, `/app/.wrangler`). Delete the throwaway files and the probe image afterwards.
  4. Run `bash scripts/image-smoke.sh` and report its exit code.
- [ ] **Step 6: Run** `pnpm build`; it must still produce `dist/server/entry.mjs`. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. No Cloudflare build is required or claimed complete here.
- [ ] **Step 7: Commit** `git commit -m "feat(build): add local Cloudflare target configuration"`

---

### Task 2.2: Cloudflare platform and R2 storage

Parent Task 2.2 supplies the real platform for Task 2.1b.

**Files:**

- Create: `src/lib/server/cloudflare/platform.ts`, `src/lib/server/cloudflare/r2-storage.ts`, `src/lib/server/cloudflare/workers.d.ts` (the committed ambient declaration), `test/server/r2-storage.test.ts`.

**Interfaces:** `r2Storage(bucket: MediaBucket): Storage`. Named platform exports accept `PlatformConfig` and return shared `Db`/`Storage`. Export this exact structural bucket subset from `r2-storage.ts`:

```ts
export interface MediaBucket {
  put(
    key: string,
    value: Uint8Array,
    opts?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(key: string): Promise<unknown>;
}
```

- [ ] **Step 1: Write the failing tests** in `test/server/r2-storage.test.ts`. The fake bucket copies input into a stored `ArrayBuffer` and preserves put metadata. A fake-only `seed(key, bytes)` omits metadata. `get().arrayBuffer()` returns the **stored buffer itself, without a copy**, so only the adapter's copy keeps the mutation test green:

```ts
const key = "0123456789abcdef0123456789abcdef.png";
test("roundtrip bytes and supplied MIME", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/custom");
  expect(await s.get(key)).toEqual({
    body: Uint8Array.of(1),
    contentType: "image/custom",
  });
});
test("metadata fallback to contentTypeOf", async () => {
  const b = fakeBucket();
  b.seed(key, Uint8Array.of(1));
  expect((await r2Storage(b).get(key))?.contentType).toBe("image/png");
});
test("missing returns null", async () => {
  expect(await r2Storage(fakeBucket()).get(key)).toBeNull();
});
test("delete removes", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/png");
  await s.delete(key);
  expect(await s.get(key)).toBeNull();
});
test("read bytes are copies", async () => {
  const s = r2Storage(fakeBucket());
  await s.put(key, Uint8Array.of(1), "image/png");
  const first = await s.get(key);
  if (!first) throw new Error("missing");
  first.body[0] = 9;
  expect((await s.get(key))?.body[0]).toBe(1);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/server/r2-storage.test.ts`. Expected FAIL: `r2-storage.ts` is absent.
- [ ] **Step 3: Implement the storage adapter** in `src/lib/server/cloudflare/r2-storage.ts`. `put` calls `await bucket.put(key, body, { httpMetadata: { contentType } })`, `delete` calls `await bucket.delete(key)`, and `get` is below. Keys stay flat and unchanged. The file imports nothing from `cloudflare:workers`:

```ts
async function get(key: string): Promise<StoredFile | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const body = new Uint8Array(await object.arrayBuffer()).slice();
  const contentType = object.httpMetadata?.contentType ?? contentTypeOf(key);
  return { body, contentType };
}
```

- [ ] **Step 4: Implement the platform and the ambient types.**
  1. Create `src/lib/server/cloudflare/workers.d.ts`, the committed ambient declaration. It uses no generated output:

```ts
declare module "cloudflare:workers" {
  import type { AnyD1Database } from "drizzle-orm/d1";
  import type { MediaBucket } from "./r2-storage";
  export const env: { DB: AnyD1Database; MEDIA: MediaBucket };
}
```

If TypeScript rejects the relative import inside `declare module` (TS2439), inline the `MediaBucket` shape in this file and have `r2-storage.ts` import it from here. Record which form passed. 2. Create `src/lib/server/cloudflare/platform.ts`:

```ts
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import type { Db } from "../db/client";
import type { Platform, PlatformConfig } from "../platform";
import type { Storage } from "../storage";
import { r2Storage } from "./r2-storage";

export function openDb(_config: PlatformConfig): Db {
  return drizzle(env.DB, { casing: "snake_case", schema });
}
export function openStorage(_config: PlatformConfig): Storage {
  return r2Storage(env.MEDIA);
}
({ openDb, openStorage }) satisfies Platform;
```

3. Use the same field names as `src/lib/server/node/platform.ts`; if the imports differ in phase 1's final code, follow the phase 1 files, not this sketch.

- [ ] **Step 5: Prove type-checking without generated output.**
  1. Run `pnpm exec astro check` with `.cloudflare` absent. Record the exit code.
  2. Run `DEPLOY_TARGET=cloudflare pnpm exec cf build`, then `pnpm exec astro check` again with `.cloudflare` present. Record the exit code.
  3. Both must pass with identical diagnostics (0 errors). If either fails, stop and report; do not weaken checks or add dependencies.
- [ ] **Step 6: Run** `pnpm vitest run test/server/r2-storage.test.ts`, `pnpm build` and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. The Cloudflare build acceptance follows Task 2.1b.
- [ ] **Step 7: Commit** `git commit -m "feat(storage): implement Cloudflare D1 platform and R2 storage"`

---

### Task 2.4: Bundle check and Worker-runtime parity

Parent Task 2.4 runs immediately after Task 2.2, before Task 2.1b. It closes fact 11 under Option A and adds the Worker-runtime markdown parity proof.

**Files:**

- Create: `scripts/check-bundle.mjs`, `test/scripts/check-bundle.test.ts`, `e2e/markdown-parity.ts`, `e2e/worker-markdown.spec.ts`
- Modify: `test/content/markdown.test.ts` (adds the Node parity assertion), `package.json` (adds `es-module-lexer` as a direct dev dependency)
- No `cloudflare.config.ts` change: no compatibility flag is set (Option A).

**Interfaces:** CLI `node scripts/check-bundle.mjs <node|cloudflare>` fails closed on an unknown target or missing output. Output roots resolve from the repository root (`new URL("../", import.meta.url)`), never from `process.cwd()`. Tests may override the root with `CHECK_BUNDLE_ROOT`, used only by tests. Pure exports for tests: `assertAllowed(target, source)`, `assertCloudflareSize(size)`, `listSpecifiers(source)`, `ALLOWED_BUILTINS`. Importing the module starts no check; the CLI body is gated by `import.meta.main`.

**Parser (defect 1).** `listSpecifiers` uses `es-module-lexer` (`parse` from the `es-module-lexer` package), which is already a transitive dependency; Step 3 makes it direct with `pnpm add -D es-module-lexer`. Lexer records: static imports and re-exports (`type` `static`) give their `specifier`; dynamic imports (`type` `dynamic`) with a literal argument give their `specifier`; dynamic imports with a variable argument have `specifier` `undefined`. Variable-argument dynamic imports are allowed in exactly one place: svelte's `obfuscated_import` (`svelte/src/internal/server/crypto.js`), whose shape is `var obfuscated_import = (module_name) => import(/* @vite-ignore */ module_name);`. The checker matches that shape with a whitespace-tolerant regex and requires it to occur exactly once in the bundle. Literal arguments of `obfuscated_import(...)` calls (for example `obfuscated_import("node:crypto")`) are added to the specifier list. Any other variable-argument dynamic import fails. `require("x")` with a literal argument is listed; a non-literal `require(` fails closed.

- [ ] **Step 1 (agent): Write the failing tests and the Node parity pin** in `test/scripts/check-bundle.test.ts` and `test/content/markdown.test.ts`. These are written tests; later steps only run them. Imports:

```ts
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  assertAllowed,
  assertCloudflareSize,
  listSpecifiers,
} from "../../scripts/check-bundle.mjs";

const SVELTE_SHAPE = `var obfuscated_import = (module_name) => import(\n\t/* @vite-ignore */\n\tmodule_name\n);`;
```

Test cases, all in this step:

```ts
test("Node output rejects cloudflare:workers", () => {
  expect(() =>
    assertAllowed("node", 'import { env } from "cloudflare:workers";'),
  ).toThrow();
});
test("Worker output denies libsql and node:fs/path variants", () => {
  for (const name of [
    "@libsql/client",
    "libsql",
    "@libsql/web",
    "node:fs",
    "node:fs/promises",
    "node:path",
  ])
    expect(() =>
      assertAllowed("cloudflare", `import x from "${name}";`),
    ).toThrow();
});
test("Worker output allows the Option A builtins", () => {
  for (const name of ["fs", "path", "url", "node:async_hooks", "node:crypto"])
    expect(() =>
      assertAllowed("cloudflare", `import * as m from "${name}";`),
    ).not.toThrow();
});
test("unlisted builtins fail, bare and prefixed, including any node: specifier", () => {
  for (const name of [
    "net",
    "node:net",
    "fs/promises",
    "child_process",
    "node:os",
    "node:anything-new",
  ])
    expect(() => assertAllowed("cloudflare", `import "${name}";`)).toThrow();
});
test("static, dynamic, re-export and require specifiers are parsed", () => {
  expect(() =>
    assertAllowed("cloudflare", 'await import("@libsql/client");'),
  ).toThrow();
  expect(() => assertAllowed("cloudflare", 'require("node:fs");')).toThrow();
  expect(() =>
    assertAllowed("cloudflare", 'export * from "node:path";'),
  ).toThrow();
});
test("a variable-argument dynamic import fails closed", () => {
  expect(() => assertAllowed("cloudflare", "await import(name);")).toThrow();
});
test("the svelte obfuscated_import shape is allowed exactly once", () => {
  expect(() =>
    assertAllowed("cloudflare", `${SVELTE_SHAPE}\nexport {};`),
  ).not.toThrow();
  expect(() =>
    assertAllowed("cloudflare", `${SVELTE_SHAPE}\n${SVELTE_SHAPE}`),
  ).toThrow();
  expect(() =>
    assertAllowed("cloudflare", `${SVELTE_SHAPE}\nawait import(other);`),
  ).toThrow();
});
test("literal obfuscated_import arguments are checked as specifiers", () => {
  expect(() =>
    assertAllowed(
      "cloudflare",
      `${SVELTE_SHAPE}\nawait obfuscated_import("node:crypto");`,
    ),
  ).not.toThrow();
  expect(() =>
    assertAllowed(
      "cloudflare",
      `${SVELTE_SHAPE}\nawait obfuscated_import("@libsql/client");`,
    ),
  ).toThrow();
});
test("benign relative and package specifiers pass", () => {
  expect(() =>
    assertAllowed("cloudflare", 'import "./chunks/a.mjs"; import "svelte";'),
  ).not.toThrow();
});
test("the word libsql in a comment is not a specifier", () => {
  expect(
    listSpecifiers("// node_modules/@libsql/client/x\nexport {};"),
  ).toEqual([]);
});
test("gzip boundary", () => {
  expect(() => assertCloudflareSize(3_000_000)).toThrow();
  expect(() => assertCloudflareSize(2_999_999)).not.toThrow();
});
```

Fixture roots for the CLI tests, each removed in `afterEach`:

```ts
let roots: string[] = [];
afterEach(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
  roots = [];
});
function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "check-bundle-"));
  roots.push(root);
  return root;
}
test("unknown target and missing output fail closed", () => {
  const checker = join(process.cwd(), "scripts/check-bundle.mjs");
  expect(
    spawnSync(process.execPath, [checker, "bogus"], { encoding: "utf8" })
      .status,
  ).not.toBe(0);
  const empty = fixtureRoot();
  const missing = spawnSync(process.execPath, [checker, "node"], {
    encoding: "utf8",
    env: { ...process.env, CHECK_BUNDLE_ROOT: empty },
  });
  expect(missing.status).not.toBe(0);
});
test("the CLI names the file and specifier it rejects", () => {
  const root = fixtureRoot();
  const bundle = join(root, ".cloudflare/output/v1/workers/default/bundle");
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, "entry.mjs"), 'import "@libsql/client";\n');
  const result = spawnSync(
    process.execPath,
    [join(process.cwd(), "scripts/check-bundle.mjs"), "cloudflare"],
    {
      encoding: "utf8",
      env: { ...process.env, CHECK_BUNDLE_ROOT: root },
    },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("entry.mjs");
  expect(result.stderr).toContain("@libsql/client");
});
```

Add the Node parity pin to `test/content/markdown.test.ts`, importing from `../../e2e/markdown-parity`. `e2e/markdown-parity.ts` exports `PARITY_SAMPLE`, a Markdown string with a `<script>` element, a `<style>` element, an `onclick` attribute and a fenced code block. Its `PARITY_HTML` is the output of `renderMarkdown(PARITY_SAMPLE)` on Node, computed once in this step with a one-off command and pasted as a string constant:

```ts
test("Node markdown output is pinned for Worker parity", () => {
  expect(renderMarkdown(PARITY_SAMPLE)).toBe(PARITY_HTML);
});
```

Write the Worker-side Playwright spec in `e2e/worker-markdown.spec.ts` in this step as well. It uses the same selectors and flow as `e2e/admin-cms.spec.ts:131-139`: `login(page)` from `e2e/fixtures.ts`, `page.goto("/admin/posts/new")`, `getByLabel("English title of the new post")`, `getByRole("button", { name: "Create post" })`, `getByLabel("Body (Markdown)")`, `getByRole("button", { name: "Preview", exact: true })`, and `getByTestId("md-preview")`. It compares the normalized DOM inside `page.evaluate`: `PARITY_HTML` is put into a `<template>` element, and its `innerHTML` is compared with a clone of the `md-preview` element after removing comment nodes (Svelte `{@html}` anchors). Gate it with `test.skip(process.env.E2E_TARGET !== "cloudflare", "Worker parity applies only to Cloudflare")`.

```ts
test("the Worker preview matches Node's normalized DOM", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Parity probe");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Body (Markdown)").fill(PARITY_SAMPLE);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("md-preview")).not.toBeEmpty();
  const same = await page.evaluate((html) => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const preview = document
      .querySelector('[data-testid="md-preview"]')
      ?.cloneNode(true);
    if (!(preview instanceof Element)) return false;
    // Svelte's {@html} leaves comment anchors that renderMarkdown never emits.
    const walker = document.createTreeWalker(preview, NodeFilter.SHOW_COMMENT);
    const comments: Node[] = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    for (const c of comments) c.parentNode?.removeChild(c);
    return template.innerHTML === preview.innerHTML;
  }, PARITY_HTML);
  expect(same).toBe(true);
});
```

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/check-bundle.test.ts test/content/markdown.test.ts`. Expected FAIL: the checker and the parity module are absent.
- [ ] **Step 3 (agent): Add the parser and implement the checker.**
  1. Run `pnpm add -D es-module-lexer@3.0.6`. The lockfile also carries 2.x, whose API uses `n`/`t` fields; the checker relies on the 3.x `specifier`/`type` fields.
  2. Implement `scripts/check-bundle.mjs`:
     - Node target: walk `dist/server` recursively, skip `*.map`, and fail if any file lists `cloudflare:workers`.
     - Cloudflare target: walk `.cloudflare/output/v1/workers/default/bundle/` recursively, skip `*.map`. `workers/prerender` is outside that path, so it is never read. Read each remaining file as UTF-8 and fail closed on a NUL byte.
     - Specifiers: `listSpecifiers(source)` returns lexer static and dynamic specifiers with literal arguments, literal `obfuscated_import("…")` arguments, and literal `require("…")` arguments. Variable-argument dynamic imports are not returned; `assertAllowed` handles them (see the parser note above).
     - Option A: deny `@libsql/client`, `libsql`, any `@libsql/*`, `node:fs`, `node:fs/promises` and `node:path`. Any `node:`-prefixed specifier, and any name in `builtinModules` from `node:module`, is a builtin. Builtins must be in `ALLOWED_BUILTINS`, with a reason:
       - `fs`, `path`, `url`: postcss, source-map-js and nanoid via sanitize-html. Only postcss `source-map` `loadFile` touches `fs`, and it is unreachable because the sanitizer allows no `style` attribute. The chunk runs only on admin save and preview.
       - `node:async_hooks`: svelte's render context, `import("node:async_hooks")` in `render-context.js`, dynamic only.
       - `node:crypto`: reached only through svelte's `obfuscated_import` fallback, used only when `crypto.subtle` is missing.
     - Variable dynamic import: allowed only if the svelte `obfuscated_import` shape matches exactly once; any other variable-argument dynamic import fails.
     - Gzip each file with `gzipSync` from `node:zlib` (default level) and sum. `assertCloudflareSize(size)` throws when `size >= 3_000_000`. Print the total bytes and module count.
     - Exit nonzero with the file path and specifier in the message. Fail closed on an unknown target and on missing output.
  3. Wire the CLI body with `if (import.meta.main) { … }`.
- [ ] **Step 4 (agent): Check the parity sources.** Run `pnpm vitest run test/content/markdown.test.ts`. The Step 1 pin must pass. `e2e/worker-markdown.spec.ts` is type-checked by `pnpm check` and run in Task 2.5 Step 6, where it is accepted on the Cloudflare target.
- [ ] **Step 5 (agent): Run the checker on real output.** Run `pnpm build`, then `node scripts/check-bundle.mjs node`, which must exit 0 and find `dist/server/entry.mjs`. Run `pnpm build:cf` directly (no reference to Task 2.1b), then `node scripts/check-bundle.mjs cloudflare`. Record the gzip total (576,133 bytes in the scratch build), module count and checker output. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`.
- [ ] **Step 6 (agent): Commit** `git commit -m "test(build): enforce target isolation, Option A allowlist and Worker parity"`.

---

### Task 2.1b: Close target resolution and Cloudflare build acceptance

This completes parent Task 2.1 after Tasks 2.2 and 2.4 pass.

**Files:** Modify `test/server/deploy-target.test.ts` for the retained Q1 regression. `astro.config.mjs` changes only if the Q1 proof fails and the permitted fallback is needed.

- [ ] **Step 1: Write the regression** in `test/server/deploy-target.test.ts`. It reads `astro.config.mjs` and asserts that the `#platform` alias in the Cloudflare branch points to `./src/lib/server/cloudflare/platform.ts`, and that `package.json` `imports` still points `#platform` to `./src/lib/server/node/platform.ts`. Run `pnpm vitest run test/server/deploy-target.test.ts`. It is a guard that passes once the alias exists; to prove it can fail, remove the alias in a `/tmp` copy and confirm the test goes red, not in the repository.
- [ ] **Step 2: Run the builds and the checkers** (no credentials):
  1. `pnpm build`, then `node scripts/check-bundle.mjs node`. Require exit 0 and `dist/server/entry.mjs`.
  2. `pnpm build:cf`, then `node scripts/check-bundle.mjs cloudflare`. Require exit 0 and a gzip total below 3,000,000 bytes (measured 576,133 in the scratch build).
  3. Confirm Q1 in the Cloudflare output: `grep -l 'cloudflare:workers' .cloudflare/output/v1/workers/default/bundle/entry.mjs` (found), and `grep -rl 'D1PreparedQuery' .cloudflare/output/v1/workers/default/bundle/` (found). Record the output. Confirm the Node bundle has no `cloudflare:workers`.
  4. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`.
- [ ] **Step 3: Record and commit.** Put the Q1 commands and results in the regression test's comments. Run `git commit -m "test(build): prove Cloudflare target resolution and build"`. Task 2.1 is complete only now.

---

### Task 2.3: D1 migration and batch proof tests

Parent Task 2.3. Q3 before Q2.

**Files:**

- Create: `test/d1/batch.test.ts`, `test/helpers/d1.ts`
- Only on Q2 failure: the five admin create paths and their existing tests, per the parent fallback. No auth API change without clarification.

**Interfaces:** `test/helpers/d1.ts` exports `probeMiniflare(): Promise<{ ok: true } | { ok: false; reason: string }>` and `createD1Db(): Promise<{ db: Db; dispose(): Promise<void> }>`. The helper returns a concrete `drizzle-orm/d1` database for the migrator, typed as `Db`. `createTestDb()` remains libsql, using phase 1's `node/db.ts` indirectly. Both openers share one shape, `() => Promise<{ db: Db; dispose(): Promise<void> }>`, so the libsql reference is wrapped as `async () => ({ db: await createTestDb(), dispose: async () => {} })`.

- [ ] **Step 1 (agent): Write the failing tests** in `test/d1/batch.test.ts` (normal schema, auth and Vitest imports). Every test in this step is a written test, including the Q3 and rerun checks, the five-path table and the claim-batch test. Later steps only run them. The probe runs at module load, and every test opens its database through the helper's opener and disposes it in `finally`, so cleanup happens even after a failure. Do not use `ctx.skip`:

```ts
import { describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/d1/migrator";
import { fileURLToPath } from "node:url";
import { createD1Db, probeMiniflare } from "../helpers/d1";
import {
  createTestDb,
  makeExperience,
  makePost,
  makeProject,
  makeSkillGroup,
  makeTag,
  T0,
} from "../helpers/db";
import { form } from "../admin/helpers";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import {
  LOGIN_MAX_FAILURES,
  claimLoginAttempt,
} from "../../src/lib/server/auth/throttle";
import { createExperience } from "../../src/lib/server/content/admin/experience";
import { createPost } from "../../src/lib/server/content/admin/posts";
import { createProject } from "../../src/lib/server/content/admin/projects";
import { createSkillGroup } from "../../src/lib/server/content/admin/skills";
import { createTag } from "../../src/lib/server/content/admin/tags";
import { memoryStorage } from "../../src/lib/server/storage";
import { eq } from "drizzle-orm";
import {
  experienceTranslations,
  loginAttempts,
  postTranslations,
  projectTranslations,
  skillGroupTranslations,
  skillGroups,
  tagTranslations,
  tags,
} from "../../src/lib/server/db/schema";
import type { Db } from "../../src/lib/server/db/client";

type Opener = () => Promise<{ db: Db; dispose: () => Promise<void> }>;
const libsql: Opener = async () => ({
  db: await createTestDb(),
  dispose: async () => {},
});
const d1: Opener = createD1Db;

const probe = await probeMiniflare();
if (!probe.ok && process.env.CI)
  throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));
const trackingSql = sql`select hash, created_at from __drizzle_migrations order by created_at`;
const namesSql = sql`select type, name from sqlite_master where type in ('table', 'index') and name not glob 'sqlite_*' and name not glob '_cf_*' order by type, name`;

describe.skipIf(!probe.ok)("D1 proof", () => {
  // Q3: tracking rows and schema names match the libsql reference, and a rerun changes nothing.
  test("Q3: tracking rows, schema names and rerun match libsql", async () => {
    const reference = await libsql();
    const { db, dispose } = await d1();
    try {
      expect(await db.all(trackingSql)).toEqual(
        await reference.db.all(trackingSql),
      );
      expect(await db.all(namesSql)).toEqual(await reference.db.all(namesSql));
      await migrate(db, { migrationsFolder: MIGRATIONS });
      expect(await db.all(trackingSql)).toEqual(
        await reference.db.all(trackingSql),
      );
      expect(await db.all(namesSql)).toEqual(await reference.db.all(namesSql));
    } finally {
      await dispose();
      await reference.dispose();
    }
  });

  // Q2: the five real create paths keep each child's FK equal to its new parent, on both drivers.
  // Seeded parents make parent and child ids diverge; two runs catch an id taken from the wrong statement.
  test.each([
    ["libsql", libsql],
    ["D1", d1],
  ])("Q2 on %s: parent ids match child foreign keys", async (_name, open) => {
    const { db, dispose } = await open();
    try {
      const deps = { db, storage: memoryStorage(), now: T0 };
      await makeProject(db, {
        translations: [{ locale: "en", title: "Seed" }],
      });
      await makePost(db, { translations: [{ locale: "en", title: "Seed" }] });
      await makeTag(db, [{ locale: "en", name: "seed" }]);
      await makeExperience(db, {
        organization: "Seed",
        startedOn: "2020-01",
        translations: [{ locale: "en", role: "Seed" }],
      });
      await makeSkillGroup(db, {
        position: 0,
        translations: [{ locale: "en", name: "Seed" }],
        skills: [],
      });

      // Children whose FK equals the new parent exist, and they are the only new children.
      const expectLinked = async <T extends SQLiteTable>(
        child: T,
        fk: SQLiteColumn,
        parentId: number,
        before: number,
      ) => {
        const linked = await db.select().from(child).where(eq(fk, parentId));
        expect(linked.length).toBeGreaterThan(0);
        expect((await db.select().from(child)).length).toBe(
          before + linked.length,
        );
      };
      const countOf = async (t: SQLiteTable) =>
        (await db.select().from(t)).length;
      const newId = async (read: () => Promise<number[]>, before: number[]) => {
        const [id] = (await read()).filter((x) => !before.includes(x));
        return id;
      };
      const tagIds = async () =>
        (await db.select({ id: tags.id }).from(tags)).map((r) => r.id);
      const groupIds = async () =>
        (await db.select({ id: skillGroups.id }).from(skillGroups)).map(
          (r) => r.id,
        );

      for (let run = 0; run < 2; run++) {
        let before = await countOf(projectTranslations);
        const project = await createProject(
          deps,
          form({ title: `D1 proof ${run}` }),
        );
        if (!project.ok || !project.data)
          throw new Error("createProject failed or returned no data");
        await expectLinked(
          projectTranslations,
          projectTranslations.projectId,
          project.data.id,
          before,
        );

        before = await countOf(tagTranslations);
        const tagsBefore = await tagIds();
        if (!(await createTag(deps, form({ name: `d1-proof-${run}` }))).ok)
          throw new Error("createTag failed");
        await expectLinked(
          tagTranslations,
          tagTranslations.tagId,
          await newId(tagIds, tagsBefore),
          before,
        );

        before = await countOf(skillGroupTranslations);
        const groupsBefore = await groupIds();
        if (
          !(await createSkillGroup(deps, form({ name: `D1 proof ${run}` }))).ok
        )
          throw new Error("createSkillGroup failed");
        await expectLinked(
          skillGroupTranslations,
          skillGroupTranslations.skillGroupId,
          await newId(groupIds, groupsBefore),
          before,
        );

        before = await countOf(experienceTranslations);
        const experience = await createExperience(
          deps,
          form({
            organization: `D1 proof ${run}`,
            role: "Tester",
            startedOn: "2026-01",
          }),
        );
        if (!experience.ok || !experience.data)
          throw new Error("createExperience failed or returned no data");
        await expectLinked(
          experienceTranslations,
          experienceTranslations.experienceId,
          experience.data.id,
          before,
        );

        before = await countOf(postTranslations);
        const post = await createPost(
          deps,
          form({ title: `D1 proof post ${run}` }),
        );
        if (!post.ok || !post.data)
          throw new Error("createPost failed or returned no data");
        await expectLinked(
          postTranslations,
          postTranslations.postId,
          post.data.id,
          before,
        );
      }
    } finally {
      await dispose();
    }
  });

  // Claim batch: the D1 batch returns the inserted id; the public claimLoginAttempt API stays boolean.
  test("claim batch exposes the inserted id; the public API stays boolean", async () => {
    const { db, dispose } = await d1();
    try {
      const insert = db
        .insert(loginAttempts)
        .values({ ipHash: "probe", createdAt: T0 });
      const [, inserted] = await db.batch([
        db.delete(loginAttempts),
        insert.returning({ id: loginAttempts.id }),
      ]);
      expect(inserted[0].id).toEqual(expect.any(Number));
      for (let i = 0; i < LOGIN_MAX_FAILURES; i++)
        expect(await claimLoginAttempt(db, "client", T0)).toBe(true);
      expect(await claimLoginAttempt(db, "client", T0)).toBe(false);
    } finally {
      await dispose();
    }
  });
});
```

The five-path table below lists the expected parent/child relations for Q2. Each row is a check inside the Q2 test above, not a separate test. The expected assertions are:

| Create path        | Result guard                                       | Parent id and child FK                                                        |
| ------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| `createProject`    | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `projectTranslations.projectId`                       |
| `createTag`        | Throw unless `result.ok`                           | New id from before/after id sets equals `tagTranslations.tagId`               |
| `createSkillGroup` | Throw unless `result.ok`                           | New id from before/after id sets equals `skillGroupTranslations.skillGroupId` |
| `createExperience` | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `experienceTranslations.experienceId`                 |
| `createPost`       | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `postTranslations.postId`                             |

The Step 1 code seeds one parent of each kind first, so new parent and child ids diverge, with `makeProject`, `makePost`, `makeTag`, `makeExperience`, `makeSkillGroup`, `makeProfile` and `makeResume` from `test/helpers/db.ts`, passing `db` as the first argument so the same helper runs on both drivers. Run each create path twice on each driver. Use `memoryStorage()` and `T0`, and build `FormData` with `form()` from `test/admin/helpers.ts` (`Object.assign(new FormData(), …)` sets no fields).

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/d1/batch.test.ts`. Expected FAIL: `test/helpers/d1.ts` is absent. The suite must not be silently skipped; if Miniflare cannot start locally, the skip reason appears in the output.
- [ ] **Step 3 (agent): Implement the helper** in `test/helpers/d1.ts`:
  1. Define `const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url))`, as in `test/helpers/db.ts`.
  2. Open Miniflare with the v5 native options (Verified facts):

```ts
const mf = new Miniflare({
  resourcePersistencePath: undefined,
  enableDevRegistry: false,
  telemetry: { enabled: false },
  workers: [
    {
      config: {
        name: "portfolio",
        compatibilityDate: "2026-12-01",
        env: { DB: { type: "d1" } },
        manifest: {
          mainModule: "m.mjs",
          modules: {
            "m.mjs": {
              type: "esm",
              contents:
                "export default { fetch() { return new Response('ok') } }",
            },
          },
        },
      },
    },
  ],
});
await mf.ready;
const db = drizzle(await mf.getD1Database("DB"), {
  casing: "snake_case",
  schema,
});
await migrate(db, { migrationsFolder: MIGRATIONS });
return { db, dispose: () => mf.dispose() };
```

Use `resourcePersistencePath` only with a temporary directory per test, and never the e2e or developer state. Do not set a D1 id. On failed setup, dispose any partial instance before rethrowing. 3. `probeMiniflare()` creates one instance with the same options, awaits `ready`, disposes it, and returns `{ ok: false, reason }` on error. The suite calls it once at module load.

- [ ] **Step 4 (agent): Prove Q3 in `/tmp`, then keep it as the Step 1 regression.** Apply unchanged `drizzle/` twice to a fresh Miniflare D1, then confirm the Step 1 Q3 test passes:
  1. Compare `__drizzle_migrations` `hash` and `created_at` (`select hash, created_at … order by created_at`) against `createTestDb()`. They must be equal.
  2. Compare sorted names from `sqlite_master` for `type` `table` and `index`, excluding names starting with the literal prefixes `sqlite_` and `_cf_`. The two databases must match. Report any extra name.
  3. Rerun `migrate` and assert the tracking rows and names are unchanged.
  4. If any assertion fails, **stop and report**. The one-tracking-table rule depends on it.
- [ ] **Step 5 (agent): Prove Q2 in `/tmp`, then keep the five-path table as the Step 1 regression.** Run the Step 1 Q2 test (seeded, two runs per driver) and check the table's guards. If Q2 fails on D1, insert the parent with `.returning()`, then batch the children, in those five paths only. Report the atomicity loss, and stop and ask if behavior cannot be preserved. Do not use driver-result shortcuts.
- [ ] **Step 6 (agent): Run** `pnpm vitest run test/d1/batch.test.ts` locally and in the Linux Docker run later. Then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. **Commit** `git commit -m "test(db): prove D1 migrations and batch parity"`.

---

### Task 2.5: Local migrations, preview and both-target e2e

Parent Task 2.5 closes local Q4 access and local Q7 acceptance.

**Files:**

- Modify: `package.json`, `playwright.config.ts`, `e2e/fixtures.ts`, `scripts/e2e-docker.sh`, `astro.config.mjs`
- Create: `scripts/{local-d1,migrate-d1,e2e-cloudflare}.mjs`, `test/scripts/local-d1.test.ts`, `test/scripts/migrate-d1.test.ts`, `e2e/local-d1.spec.ts`

**Interfaces:**

- `scripts/local-d1.mjs` exports `openLocalD1({ stateDir? } = {})` (returns `{ binding, dispose }`) and `localD1Sql(statement: string, args: (string | number)[] = [], { open = openLocalD1 } = {})` returning `Promise<Record<string, unknown>[]>`. JSDoc types. State root: `process.env.CF_STATE_DIR ?? ".cloudflare/state"` plus `/v3`. Binding `DB`, worker name `portfolio`. The D1 binding options are read from `env.DB` in `.cloudflare/output/v1/workers/default/worker.config.json` (so a phase-3 `id` is honoured exactly as preview honours it), falling back to `{ type: "d1" }` when the file is absent. Export `readDbBinding(configPath)` for tests.
- `scripts/migrate-d1.mjs` exports `parseMode(argv)` and `migrateLocal({ open })`. The CLI accepts exactly `--local`. Phase 3 extends it with `--remote`.
- `scripts/e2e-cloudflare.mjs` owns the e2e preview lifecycle (Step 5).
- `db:migrate:cf` = `node scripts/migrate-d1.mjs --local`. `preview:cf` = `DEPLOY_TARGET=cloudflare pnpm build:cf && node scripts/migrate-d1.mjs --local && DEPLOY_TARGET=cloudflare pnpm exec astro preview --host 127.0.0.1 --port 4322` (backgrounded by agent detection unless `ASTRO_PREVIEW_BACKGROUND` is set, which is a developer decision; `preview:cf` is for the developer, not the e2e runner). `e2e:cf` = `SITE_URL=http://127.0.0.1:4399 CF_ENV_DIR=tmp/e2e-cf-env pnpm build:cf && E2E_TARGET=cloudflare playwright test`. `tmp/e2e-cf-env` is the single e2e env dir; the build sees it absent or holding only the previous run's e2e `.dev.vars`, never the developer's. The Node `e2e` is unchanged.

- [ ] **Step 1: Write the failing tests.** Every test in this step (unit and e2e) is a written test, and later steps only run them.
  1. `test/scripts/local-d1.test.ts`: inject a fake `open` that returns a binding whose `prepare(sql).bind(...args).all()` yields `{ results }`. Cover bound arguments reaching `bind`, returned `results`, empty results as `[]`, SQL errors propagating, and `dispose` being called in `finally` even on failure. `readDbBinding` returns `env.DB` (including an `id`) from a temp `worker.config.json`, and `{ type: "d1" }` for a missing file. Importing the module must not start Miniflare.
  2. `test/scripts/migrate-d1.test.ts`: `parseMode(["--local"])` returns `"local"`; `parseMode([])`, `parseMode(["--remote"])` (rejected in phase 2), `parseMode(["--local", "--local"])` and `parseMode(["--bogus"])` throw.
     No unit test reads `.cloudflare` output or starts a preview.
  3. `e2e/local-d1.spec.ts`: `test.skip(process.env.E2E_TARGET !== "cloudflare", "Local D1 sharing applies only to Cloudflare")`. Reset auth, submit one invalid login through the browser, and read its `login_attempts` row through `sql()` (preview to Miniflare). Insert four more attempts with `ip_hash` and `Date.now()` through `sql()` with bound parameters (Miniflare to preview), then require the next browser login to show `Too many attempts. Try again in 15 minutes.`. Clean up in `finally`.
  4. Q7 local (`e2e/local-d1.spec.ts`, second test): on the Cloudflare target, reset auth state, then submit one invalid login from each of two browser contexts (a successful login calls `clearLoginFailures` and deletes the rows). Each context must produce a `login_attempts` row, read through `sql()`. Assert that `ip_hash` is equal in both contexts and equals `hashIp("127.0.0.1")`, the real export of `src/lib/server/crypto.ts` (`export function hashIp(ip: string): Promise<string>`, so `await hashIp("127.0.0.1")`). Keep the existing `e2e/admin-auth.spec.ts` throttle tests unchanged; they must pass on the Cloudflare target.
  5. No existing spec may be skipped on Cloudflare. Only `e2e/local-d1.spec.ts` and `e2e/worker-markdown.spec.ts` skip on Node.
- [ ] **Step 2: Run** `pnpm vitest run test/scripts/local-d1.test.ts test/scripts/migrate-d1.test.ts`. Expected FAIL: the modules are absent. The e2e specs from Step 1 run in Step 6, once the runner exists.
- [ ] **Step 3: Prove Q4 in `/tmp`.** Run a throwaway script in `/tmp` that does the following, without committing resource identifiers:
  1. Migrate `.cloudflare/state/v3` through drizzle's D1 migrator, then start `astro preview` on 4322.
  2. Open a separate Miniflare 5 instance with `resourcePersistencePath: ".cloudflare/state/v3"` and no D1 id (Verified facts).
  3. Perform parameter-bound writes and reads both ways while preview is alive: a script insert seen by preview, and a preview write seen by the script. Check migration tracking, locking, disposal and reconnect.
  4. Pass criterion: identical rows and tracking, without credentials. If shared access fails, stop and ask. Do not substitute `cf d1 raw --local` without owner agreement.
  5. Stop preview with `astro preview stop` and record the result.
- [ ] **Step 4: Implement the helpers.**
  1. `scripts/local-d1.mjs` opens Miniflare with the Step 3 options, using `process.env.CF_STATE_DIR`. `localD1Sql` executes `binding.prepare(statement).bind(...args).all()`, returns `result.results`, propagates errors and disposes in `finally`.
  2. `scripts/migrate-d1.mjs` calls `migrate(drizzle(binding, { casing: "snake_case", schema }), { migrationsFolder })` from `drizzle-orm/d1/migrator`, with the folder resolved by `fileURLToPath(new URL("../drizzle", import.meta.url))`. Run it twice; the second run must change nothing. Gate the CLI on `import.meta.main`.
  3. In `e2e/fixtures.ts`, keep `sql()`'s signature and its return type (the rows array) for both targets. Add a Cloudflare branch that opens one Miniflare per runner process (lazy module-level singleton via `openLocalD1()`, disposed in Playwright `globalTeardown` or process exit) and passes it to `localD1Sql(statement, args, { open: () => shared })` with a no-op `dispose`, because `login()` calls `sql()` on every test. The Node branch is unchanged.
- [ ] **Step 5: Wire the Cloudflare e2e runner.**
  1. `astro.config.mjs`, Cloudflare branch only: `cloudflare({ imageService: "passthrough", persistState: { path: process.env.CF_STATE_DIR ?? ".cloudflare/state" } })`. The e2e runs always set `CF_STATE_DIR` (step 3), so the e2e state is `tmp/e2e-cf-state/v3`. The Node branch keeps its exact config.
  2. Prove isolation in `/tmp` before use. With a root `.dev.vars` that sets `SITE_URL=http://x` and `ADMIN_EMAIL=dev@x`, build and preview with `CF_ENV_DIR` set to an empty temporary directory. The served `SITE_URL` must be `http://127.0.0.1:4399`, and login must use the e2e secrets. Record the observed values of `ADMIN_EMAIL`, `CONTACT_TO` and `SITE_URL` from the workerd response.
  3. `astro.config.mjs`, Cloudflare branch: set `vite.envDir: process.env.CF_ENV_DIR`, and nothing else in `vite`. The `e2e:cf` build and preview both use `CF_ENV_DIR=tmp/e2e-cf-env`. Step 5.2 also proves the build succeeds when that directory does not exist yet. `playwright.config.ts` sets `process.env.CF_STATE_DIR ??= "tmp/e2e-cf-state"` at module scope, so the runner's `sql()` sees the same state.
  4. `scripts/e2e-cloudflare.mjs` (JSDoc types, `import.meta.main` gate): empty and recreate `CF_STATE_DIR` (`tmp/e2e-cf-state`) and `CF_ENV_DIR` (`tmp/e2e-cf-env`), with the e2e secrets written to `CF_ENV_DIR/.dev.vars` from the fixture constants plus `CONTACT_TO` and `SITE_URL`; run `migrate-d1.mjs --local` with `CF_STATE_DIR`; then run `ASTRO_PREVIEW_BACKGROUND=false DEPLOY_TARGET=cloudflare astro preview --ignore-lock --host 127.0.0.1 --port 4399` in the foreground with `stdio: "inherit"`, forwarding `SIGINT` and `SIGTERM` to the child and exiting with its status. Never touch the developer's `.dev.vars` or port 4321.
  5. `playwright.config.ts`: when `E2E_TARGET` is `cloudflare`, `webServer.command` is `node scripts/e2e-cloudflare.mjs`, `url` is `http://127.0.0.1:4399/healthz`, `gracefulShutdown: { signal: "SIGTERM", timeout: 5000 }`, and `env` carries `CF_STATE_DIR`, `CF_ENV_DIR` and `SITE_URL`. Node keeps its exact `webServer`. Keep `workers: 1` and `reuseExistingServer: false`. Reject unknown `E2E_TARGET` values.
  6. Prove shutdown in `/tmp`: run `scripts/e2e-cloudflare.mjs` under `timeout -s TERM 30`, then check that nothing listens on port 4399 (`curl` fails or `lsof -nP -iTCP:4399 -sTCP:LISTEN` is empty). `astro preview stop` is not used here, because it applies only to backgrounded previews.
- [ ] **Step 6: Run the Cloudflare e2e from Step 1.** `pnpm e2e:cf e2e/local-d1.spec.ts e2e/admin-auth.spec.ts e2e/worker-markdown.spec.ts` must pass, then the full `pnpm e2e:cf`; confirm no existing spec is skipped on Cloudflare.
- [ ] **Step 7: Docker.**
  1. `scripts/e2e-docker.sh`: forward `-e E2E_TARGET`. The inner command runs `pnpm e2e:cf` when `E2E_TARGET=cloudflare`, otherwise unchanged `pnpm e2e`, forwarding `"$@"`.
  2. Add `-v "$prefix-cloudflare:/work/.cloudflare"` and `-v "$prefix-wrangler:/work/.wrangler"`, so Linux workerd output cannot overwrite the host's.
  3. Host `.dev.vars` isolation inside `scripts/e2e-docker.sh` relies only on `CF_ENV_DIR`/`vite.envDir`: the bind mount `$PWD:/work` exposes any host `.dev.vars*`, and `.dockerignore` (which excludes `.dev.vars` and `.dev.vars.*`) applies only to image builds. The e2e runs point `CF_ENV_DIR` at `tmp/e2e-cf-env`, so the root `.dev.vars*` is never read. The Docker run does not mount `/dev/null` over `.dev.vars`, because doing so creates an empty host file when none exists.
  4. Prove a cold frozen install supplies Linux workerd, not the host's `node_modules`, and, with a host `.dev.vars` setting `ADMIN_EMAIL=dev@x` present, that the container run logs in with the secrets from `tmp/e2e-cf-env/.dev.vars`, not `dev@x`.
  5. Run `bash scripts/e2e-docker.sh` (Node) and `E2E_TARGET=cloudflare bash scripts/e2e-docker.sh` (Cloudflare). Record counts and confirm no Cloudflare skips. Recheck both bundles.
- [ ] **Step 8: Run** `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. **Commit** `git commit -m "feat(test): run local D1 preview and e2e on both targets"`.

---

### Task 2.6: Quality CI and documentation

Parent Task 2.6. Documentation is committed separately. There is no deploy job.

**Files:**

- Modify: `.github/workflows/quality.yml`, `docs/playbook/{environment,testing}.md`, `README.md`
- Create: `test/scripts/quality-cloudflare.test.ts`

**Interfaces:** Quality runs both e2e targets and both bundle checks; D1 startup failures are fatal in CI; the pinned setup, audit, image and concurrency patterns are preserved.

- [ ] **Step 1: Write the failing guard** in `test/scripts/quality-cloudflare.test.ts` (normal Vitest and Node imports). Execution evidence is still required:

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("Quality covers both targets", () => {
  const yml = readFileSync(".github/workflows/quality.yml", "utf8");
  for (const text of [
    "e2e-cloudflare:",
    "pnpm e2e:cf",
    "check-bundle.mjs node",
    "check-bundle.mjs cloudflare",
  ])
    expect(yml).toContain(text);
});
test("no deploy, no continue-on-error, concurrency unchanged", () => {
  const yml = readFileSync(".github/workflows/quality.yml", "utf8");
  expect(yml).not.toMatch(
    /continue-on-error|deploy:|wrangler deploy|cf deploy/,
  );
  expect(yml).toContain("cancel-in-progress: true");
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/scripts/quality-cloudflare.test.ts`. Expected FAIL: the Cloudflare job is absent.
- [ ] **Step 3: Implement the workflow.**
  1. After the existing `pnpm e2e` step, add `node scripts/check-bundle.mjs node`.
  2. Add a new `e2e-cloudflare` job that copies the pinned setup steps, frozen install, browser cache and Chromium dependencies from the existing `e2e` job verbatim. Its run steps are `pnpm e2e:cf` and then `node scripts/check-bundle.mjs cloudflare`, with distinct failure artifacts. Set `timeout-minutes: 20`.
  3. Generate nothing; `pnpm check` runs on a clean checkout with the committed ambient declaration. No token, no `continue-on-error`, no deploy.

```yaml
e2e-cloudflare:
  runs-on: ubuntu-latest
  timeout-minutes: 20
  steps:
    # Existing pinned setup, frozen install, browser cache and Chromium steps copied verbatim.
    - name: Run Cloudflare e2e
      run: pnpm e2e:cf
    - name: Check Worker bundle
      run: node scripts/check-bundle.mjs cloudflare
```

- [ ] **Step 4: Run and verify.** Run `bash scripts/e2e-docker.sh` and `E2E_TARGET=cloudflare bash scripts/e2e-docker.sh`. Run `bash scripts/image-smoke.sh` and inspect the production runtime image for absence of `workerd`, `miniflare` and `@astrojs/cloudflare`. Review the workflow against its siblings. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. **Commit** `git commit -m "ci: check Node and Cloudflare build targets"`.
- [ ] **Step 5: Write the documentation** in a separate commit.
  1. `docs/playbook/environment.md`: document `cf` (no preview, types or `d1 execute` subcommands), the migration command and the committed ambient declaration, the ignored state directories, and both Docker commands and ports.
  2. `docs/playbook/testing.md`: explain both suites and both bundle checkers, the startup-only D1 skip (never in CI), and the Node-only skips for `local-d1.spec.ts` and `worker-markdown.spec.ts`.
  3. `README.md`: document the target and scripts, `DEPLOY_TARGET` (build-only) versus `E2E_TARGET` (test-only), the unchanged runtime environment, `.dev.vars.example`, and account-free local use. Production, CPU and remote Q7 stay in phase 3.
- [ ] **Step 6: Run** `pnpm dlx prettier@3 --check docs/playbook/environment.md docs/playbook/testing.md README.md docs/superpowers/plans/2026-12-19-cloudflare-deploy-phase-2-target.md`, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`.
- [ ] **Step 7: Commit** `git commit -m "docs: document local Cloudflare target and verification"`.

---

## Phase done when

- Fact 11 is closed by the Option A checker (allowlist and deny list), with no compatibility flag. Q1, Q4 and local Q7 are proven and kept as regressions. Q2 and Q3 pass against the real five create paths and the migrator, on both databases. Every result and evidence line records pinned versions and actual counts.
- Node and Cloudflare builds, migrated preview, both bundle checks (gzip below 3,000,000 bytes), `pnpm check`, both full Docker e2e suites and image smoke all exit 0. CI D1 has zero skips. Record real counts, size and flags.
- No production resources, secrets, deploy or password change. CPU and production client-address gates remain phase 3.
- PR `YYYY.MM.DD - Cloudflare Build Target`, body Summary / Evidence / Merge Danger. **Merge Danger:** build tooling and native dev binaries (workerd), D1 parity and preview persistence; Node default retained, no schema or production env change expected.
