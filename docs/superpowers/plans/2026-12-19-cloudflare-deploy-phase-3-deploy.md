# Cloudflare Deploy Phase 3: Production Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy the Worker to `*.workers.dev`, record real-edge CPU on Workers Paid, then enable deploy-on-merge with D1 Time Travel bookmarks and a guarded laptop deploy path.

**Usable result:** An owner-tested Worker, deploys following successful Quality runs on `master`, and a documented code and data rollback. The production hostname and home-box data stay unchanged until phase 5.

**Architecture:** Assume phases 1 and 2 merged. Keep `context.ts` → `#platform`, the shared `Db` in `src/lib/server/db/client.ts`, Node `createDb` in `node/db.ts`, and Cloudflare `platform.ts` and `r2-storage.ts` unchanged. Extend `scripts/migrate-d1.mjs`, beside phase 2's `--local` mode, with a `--remote` mode that uses a remote transport and keeps Drizzle's migrator logic. Deploy from prebuilt output only, after recording a D1 Time Travel bookmark.

**Tech Stack:** Astro 7.5, Cloudflare adapter 15, `cf` 1.2, `@cloudflare/config` 1.3, Drizzle 0.45.4, Miniflare 5, Vitest 5, GitHub Actions. Recheck merged lockfile versions before execution.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md` (§§5–6, 9, 11).

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`.

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md`, Tasks 3.1–3.4, the scripts and deploy contracts, Q5 and Q7, and the deviations section. The parent wins on any conflict.

**Revision notes (2026-12-19, pre-implementation verify):** Checked against `origin/master` `96e2e07` (phase 2 merged, PR #112; local HEAD equals it). Changes:

1. **Production `SITE_URL` (owner decision: production build script plus check).** `SITE_URL` is baked in at build time from `process.env.SITE_URL ?? "http://127.0.0.1:4322"` (`cloudflare.config.ts`, `scripts/e2e-cloudflare.mjs` `assertBuiltSiteUrl`). A plain `pnpm build:cf` would therefore ship the local origin to production. Task 3.1 adds `build:cf:prod` in `package.json`, the origin's only source, which `scripts/remote-config.mjs` reads with a strict pattern. `cf-preflight.mjs` also refuses a build whose `worker.config.json` `SITE_URL` is not that origin, reusing `assertBuiltSiteUrl`. Every production build (bootstrap, Task 3.2 redeploy, `deploy:cf` and the workflow) uses `build:cf:prod`, and the preflight now runs after the build. The parent's scripts table and workflow contract are edited in the same commit.
2. **CPU gate (owner decision: measure first, then decide).** A local workerd probe (Miniflare 5, compatibility date `2026-12-01`) took about 41 ms per 100,000-iteration PBKDF2-SHA256 `deriveBits`, and Node on the owner's laptop took 42–50 ms of CPU. Task 3.2 will very probably stop the phase. The plan still measures on the real edge before deciding; see Task 3.2 Step 6 for what happens after the owner's decision.
3. **CLI corrections.** `cf workers secrets update` has no stdin input; it prompts (masked) or takes `--text`, which puts the value in argv and is forbidden. `cf deploy` declares `--provision` (default true), and cf's parser accepts the `--no-provision` negation (a `--dry-run --prebuilt --no-provision` run was accepted, while an unknown flag fails with a usage error). `--prebuilt` reads `.cloudflare/output/v1/` whatever `DEPLOY_TARGET` says. Restore prints the API response; the plan no longer asserts a `previous_bookmark` field name.
4. **Smaller corrections.** The branch name is the existing `20261219-portfolio-v5-cloudflare-deploy-phase-3-deploy`. The remote migration uses the same `drizzle(binding, { casing: "snake_case", schema })` call as `migrateLocal`.

**Revision note (2026-12-20, Task 3.2 outcome):** The first real-edge sample (deployed `dcb5d01`, Free plan) reported `cpuTimeMs` 17 for a login request, so Step 6's hard stop fired. The owner chose option (a), Workers Paid. Steps 4–6 are rerun on Paid with the criterion "no `exceededCpu` outcome, numbers recorded"; Q7 (Step 7) is unchanged.

**Earlier revision note:** The first deploy carries the eight secrets through `cf deploy --secrets-file` (Task 3.1 Step 11), because the CLI cannot set secrets on a Worker that does not exist yet; this is how the parent's "set with `cf`" is carried out, not a change to it. CLI claims were checked against the installed `cf@1.2.0` source without authenticating or calling Cloudflare; live acceptance is proved in this phase.

**Branch:** `20261219-portfolio-v5-cloudflare-deploy-phase-3-deploy`, already cut from `master` `96e2e07`. One phase, one pull request.

## Global Constraints

- Before implementation, read AGENTS.md, the playbook, `docs/operations.md`, the spec, the parent and both earlier phase files. Verify the current `origin/master` in a disposable `/tmp` worktree, as `docs/playbook/plans.md` requires, and commit the revised plan before any code. No dependency upgrade is planned.
- Phase 2 leaves `cloudflare.config.ts`, the eight `bindings.secret()` declarations, ignored `.dev.vars`, `build:cf`, `preview:cf`, `e2e:cf`, `scripts/{local-d1,migrate-d1,e2e-cloudflare,check-bundle}.mjs`, `test/helpers/d1.ts`, and Quality's mandatory `e2e-cloudflare` job. Reuse them; do not reintroduce pre-seam paths or a second migration runner.
- Keep Node builds, Docker, backup and restore, and both full end-to-end suites working. No runtime platform branch, schema change, custom domain, data import, production-copy script or new application environment variable belongs in this phase. Never hand-edit `drizzle/`, and never use `cf d1 migrations apply` or `d1_migrations`.
- **Agent:** writes code, fake-runner tests and documentation, runs local checks, and supplies value-free commands. **Owner:** controls accounts, logins, credentials, every remote resource, migration and deploy command, production browser checks and GitHub settings. The agent never receives passwords, password hashes, authenticator secrets, tokens, cookies, the secrets file or secret-bearing output. The owner disables shell tracing and screen recording during secret entry.
- Workers plan (owner decision 2026-12-20, Task 3.2): **Workers Paid**. The Free plan's 10 ms CPU limit failed at 17 ms on a login request. The gzip-compressed Worker bundle must stay below 3,000,000 bytes (the project's budget). Gzip here means the RFC 1952 container, measured with Node's `zlib` `gzipSync` at its default level. Any `exceededCpu` outcome stops the phase (Task 3.2); all CPU numbers are recorded. Preserve PBKDF2-SHA256 at 100,000 iterations. Do not weaken hashing or change the plan without the owner.
- `SITE_URL` is a plain binding; all eight named secrets are secret bindings. No domain route until phase 5. No real content migration or DNS change. Until phase 4 supplies off-Cloudflare copies, use disposable benchmark content and keep the home box as the authoritative dataset.
- After every task, run `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?` and read `EXIT=0` before committing. Scratch scripts and logs belong under `/tmp`, never the repository `tmp/`. Before handoff, run both Docker test targets; stopped Docker is a failure, never a skip. Never touch the live `portfolio` container or port 4321; local preview uses 4322, tests 4399, and Playwright Chromium only.
- One code commit per task, with documentation committed separately. No push, pull request or merge without the owner. Enable automation only after resource, migration, CPU and client-address proofs pass. Once enabled, every merge to `master` deploys to production.

**Terms:** CF means Cloudflare; D1 is its SQL database and R2 its object store. CPU means central processing unit; CI means continuous integration; CLI means command-line interface; API means application programming interface; HTTP means Hypertext Transfer Protocol; JSON means JavaScript Object Notation; SQL means Structured Query Language; URL means Uniform Resource Locator; PR means pull request; SHA means Secure Hash Algorithm, here a Git commit identifier; UUID means universally unique identifier; MIME means Multipurpose Internet Mail Extensions, the media content type; TOTP means time-based one-time password; P50 and P99 mean the 50th and 99th percentile of CPU samples. Upload sizes use the application's binary limits (5 × 1,048,576 and 10 × 1,048,576 bytes); the bundle limit uses decimal bytes.

## Verified facts this phase relies on

- Installed `drizzle-orm@0.45.4` `d1/migrator.js` emits its statements with `sql.raw`. Each migration's SQL text, hash and `created_at` (the journal's `when`) are inlined as literals, so the migrator binds no parameters. It calls `db.session.run`, `db.values` and `db.session.batch`, and it does not provide a remote connection itself.
- The `/tmp/portfolio-phase3-drizzle-probe.mjs` experiment ran the real D1 migrator through a D1-shaped fake transport backed by in-memory libsql. The three current tracking rows matched libsql's, one pending batch was submitted, and a rerun submitted none. This proves the seam, not Cloudflare transport or remote atomicity.
- Installed `cf@1.2.0` (`dist/_meta/commands.json`, `d1-036ee590.mjs`, `output-6d341efe.mjs`) defines the commands in this plan. Remote is the default for `d1` commands, and `raw` and `query` have no `--remote` flag. `d1 raw <UUID> --batch <JSON>` takes a JSON array of `{sql, params}` objects and returns an array of `{success, meta, results:{columns, rows}}`. `d1 query` returns object rows. `d1 time-travel get-bookmark <UUID>` returns `{bookmark}`. `d1 time-travel restore <UUID> --bookmark <BOOKMARK>` asks for confirmation: "This reverts the D1 database to a previous point in time. Data written after the bookmark will be lost." Its `--force` (`-f`) flag skips that prompt. Restore prints the API response; save whatever previous-bookmark value it reports. These shapes are source-verified, not live-tested.
- Installed `cf@1.2.0` `deploy` refuses to deploy when declared secrets are missing and the Worker does not exist yet. Its error text says secrets cannot be set on a nonexistent Worker and directs the user to `deploy --secrets-file <path>`, described as a file of `SECRET_NAME=value` lines "(or JSON)". Source-verified in `upload-error-8f3e8543.mjs`: `io` reads the secrets file, parses JSON first and falls back to dotenv; its validator `no` requires a JSON object whose non-null values are all strings (error: "It should be a JSON object of string values."); deploy maps `Object.entries` to `{type: secret_text, value}`. So the JSON object of string values is source-verified; a live deployment with it is not exercised. Deploy's strict conflict check is overridden only by `--force`, which this plan never uses automatically. Source-verified in `shared-ccd8b3c1.mjs`: an active gradual split makes deploy ask whether to replace it with 100%; noninteractive CI without `--force` cancels and leaves the split unchanged.
- `workers secrets update <NAME> --worker portfolio --type secret_text` prompts for the value with a masked prompt when `--text` is absent (`workers-4c15b12e.mjs`). It has no stdin option, and `--text` would put the value in argv, so rotation is interactive only. Secret values never belong in argv.
- `cf deploy` options (`dist/_meta/commands.json`, `cf deploy --help`): `--prebuilt`, `--message`, `--secrets-file`, `--provision` (boolean, default true; `--no-provision` is its parser negation), and `--force/-f`. `--prebuilt` deploys the Build Output under `.cloudflare/output/v1/`, not anything selected by `DEPLOY_TARGET`. A credential-free `cf deploy --prebuilt --no-provision --dry-run` against the phase-2 build listed the bindings, including `SITE_URL ("http://127.0.0.1:4322")`, and reported a total upload of 2,060.17 KiB (515.44 KiB gzip). For JSON secrets files, `io` parses JSON first; the help text's warning that the process environment overrides file values, including empty ones, applies to the dotenv path. As a precaution, the owner exports none of the eight names in the deploy shell anyway.
- `SITE_URL` is a build-time literal: `cloudflare.config.ts` reads `process.env.SITE_URL ?? "http://127.0.0.1:4322"` and `cf build` writes it to `.cloudflare/output/v1/workers/default/worker.config.json` as `env.SITE_URL.value`. `scripts/e2e-cloudflare.mjs` exports `assertBuiltSiteUrl(configPath, siteUrl)` and is import-safe (`import.meta.main`). Production canonical URLs, sitemap, robots and JSON-LD come from it; `checkOrigin` and Turnstile do not.
- PBKDF2 cost: a throwaway Miniflare 5 Worker at compatibility date `2026-12-01` took 41–45 ms wall time per 100,000-iteration `deriveBits` (no I/O, so roughly CPU time), on the owner's Intel i9 laptop. Edge hardware differs, but 10 ms is very unlikely.
- `@cloudflare/config@1.3.0` public types expose top-level `accountId`, `bindings.d1({id,name})`, `bindings.r2({name})`, `bindings.secret()`, and `worker.observability` with `enabled`, `headSamplingRate`, and `logs.enabled` and `logs.invocationLogs`. The npm integrity digests of this package, `cf@1.2.0` and `@astrojs/cloudflare@15.0.0` were checked against the inspected tarballs.
- `@astrojs/cloudflare@15` `dist/utils/cf-helpers.js` validates `cf-connecting-ip`, and `handler.js` supplies it as `context.clientAddress`. The source establishes the validated header to `clientAddress` path; live proof that production delivers it remains Task 3.2's aggregated `login_attempts` counts. The stored values are one-way hashes, so Task 3.2 reads only aggregated counts.
- Public Cloudflare documentation defines `$workers.cpuTimeMs`, `$workers.wallTimeMs` and `$workers.outcome` for invocation logs. CPU time is rounded down to whole milliseconds and excludes input and output waits. `cf observability tail --worker portfolio` streams invocation logs and may sample; it requires Workers Logs. Dashboard Metrics show CPU percentiles but not a maximum for each scenario. Browser latency and `performance.now()` do not measure billed CPU.
- Current upload actions are `actions.admin.media.upload` (`file`, `kind=image|pdf`) and `actions.admin.resume.saveTranslation` (`pdf`, locale, title, description). Both use `storeUpload`. Media reads preserve MIME types and cache headers. `astro.config.mjs` allows 12 binary megabytes per action. `/en/blog` renders stored titles and excerpts rather than Markdown at request time, so benchmark a populated list, never its empty state.
- `package.json` has no direct YAML parser or Prettier dependency. The lockfile contains YAML only transitively, so the workflow tests use plain text assertions. Prettier runs through `pnpm dlx prettier@3`, never `npx`.
- Quality pins, verified against `.github/workflows/quality.yml`: checkout `3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1), pnpm/action-setup `73e46992e05b19abd31f2f3c20e0e7370d762115` (v6.1.1) and setup-node `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0). Recopy them from merged Quality if the pins change before merge.
- Bare builtins (`fs`, `path`, `url`) are in the Worker bundle through postcss, source-map-js and nanoid, and phase 2 allowlisted them under Option A with no `nodejs_compat` (parent fact 11). Fallback C: if the Cloudflare upload or the first admin save rejects them at runtime, add `compatibilityFlags: ["nodejs_compat"]` and rerun Steps 9 to 11 with a new SHA. Owner authorization is required, as for any code change after the Step 9 commit.

## Open questions closed in this phase

These are acceptance requirements, not claims that live proofs have passed.

| Question                       | Proof                                                                                                                                                                                                                                                                                                                                                                        | Pass criterion                                                                                                                                                                                                                              | Parent fallback                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Q5: Remote Drizzle migrations  | Task 3.1 fake transport and parity tests, then the owner runs the real remote migration twice and a failed-batch probe.                                                                                                                                                                                                                                                      | Same ordered hashes and timestamps as local D1 and libsql; no change on rerun; no alternate tracking table; a failed batch leaves no partial schema or rows.                                                                                | Stop and ask the owner. Never switch to `d1_migrations` without redesigning pull and push.          |
| Q7, production: Client address | Task 3.2 read-only owner queries of `login_attempts.ip_hash`, returning aggregated counts only, within one 15-minute span: five invalid attempts and a throttled attempt from connection A, two invalid attempts from connection B while A is throttled, then one combined A-then-B query. No successful login during observations; no diagnostic deployment or code change. | Window A `count(distinct ip_hash)` is 1; window B is 1 and shows the generic failure, not the throttle; the combined A-then-B span is 2; repeated requests in each window stay at 1.                                                        | Stop and report a production mismatch. Never inject or trust a client-supplied production header.   |
| CPU gate, moved from phase 2   | Task 3.2 invocation CPU for login, 5 MB image, 10 MB PDF and populated `/en/blog`.                                                                                                                                                                                                                                                                                           | No sample reports `exceededCpu` on Workers Paid; all `$workers.cpuTimeMs` numbers recorded (Free's 9 ms criterion failed at 17 ms, owner chose Paid 2026-12-20); full unsampled evidence is recorded; gzip bundle is below 3,000,000 bytes. | Stop before Task 3.3 on any `exceededCpu`; present the numbers to the owner. Do not change hashing. |

## Review Focus

- **Remote SQL and tracking diverge** → future restores rerun migrations. Test the real Drizzle migrator, column order, atomic batches and second-run parity.
- **False-green CPU or address proof** → Free-plan failures or a shared throttle bucket. Require real edge CPU, complete samples, correct request attribution and both owner connections.
- **Laptop guard fails open** → unmerged or dirty code ships. Test temporary Git remotes, untracked files, fetch failures and the CI early return; there is no override.
- **Workflow deploys an untested or interleaved release** → unsafe production. Gate Quality's push event, branch and success, check out its exact SHA, serialize without cancellation, and keep activation owner-controlled.
- **Secrets leak through files, argv or logs** → production credential exposure. The owner creates and deletes the secrets file, the agent never reads it, and no value enters argv.

---

### Task 3.1: Resources, remote migrations and first manual deploy

Parent Task 3.1 closes Q5. Complete all local tests before the owner touches resources.

**Files:** Modify `cloudflare.config.ts`, `package.json` (`db:migrate:cf`, new `build:cf:prod`), `scripts/migrate-d1.mjs` (created in phase 2 with `parseMode` and `migrateLocal`), its phase-2 tests in `test/scripts/migrate-d1.test.ts`, and the `--local` callers that must keep working (`preview:cf`, `scripts/e2e-cloudflare.mjs`, which already pass `--local`). Create `scripts/remote-d1.mjs`, `scripts/remote-config.mjs` and `scripts/cf-preflight.mjs`. Keep `scripts/local-d1.mjs` behavior and its phase-2 exports (`openLocalD1`, `localD1Sql`) unchanged; `test/scripts/local-d1.test.ts` is not modified.

**Interfaces:** `db:migrate:cf` becomes `node scripts/migrate-d1.mjs` (today it hard-codes `--local`; README and `docs/playbook/environment.md` are updated in Task 3.4's docs commit to say `pnpm db:migrate:cf --local`) and accepts exactly one of `--local` or `--remote`; it rejects neither, both, duplicates and unknown flags. `scripts/remote-d1.mjs` exports `createRemoteD1({databaseId, run})`, where the injected `run(args)` resolves to stdout and rejects on failure. `scripts/remote-config.mjs` reads the two identifiers and performs the account check described in Step 3. `scripts/cf-preflight.mjs` is the executable form of that check, plus the production-origin check: the built `.cloudflare/output/v1/workers/default/worker.config.json` must carry `SITE_URL` equal to the production origin, checked with the existing `assertBuiltSiteUrl` from `scripts/e2e-cloudflare.mjs`. The production origin has one source, the `build:cf:prod` script in `package.json` (`SITE_URL=https://portfolio.<owner-subdomain>.workers.dev pnpm build:cf`), which `remote-config.mjs` reads with a strict pattern that accepts only an `https://<name>.<subdomain>.workers.dev` origin with no path. Every deploy runs the preflight after the production build and before any remote command. Use JSDoc types in these JavaScript files. Importing any script must not authenticate, start Miniflare or migrate; entrypoints use `import.meta.main`.

- [ ] **Step 1 (agent): Write failing tests.** Use normal Vitest imports and the new helper import. The fake `run` returns the raw response shape, and the test runs the real Drizzle migrator. Start with this transport contract:

```ts
import { expect, test, vi } from "vitest";
import { createRemoteD1 } from "../../scripts/remote-d1.mjs";

test("bound string SQL reaches remote raw without losing column order", async () => {
  const run = vi.fn().mockResolvedValue(
    JSON.stringify([
      {
        success: true,
        meta: {},
        results: { columns: ["b", "a"], rows: [["2", "1"]] },
      },
    ]),
  );
  const db = createRemoteD1({ databaseId: "test-uuid", run });
  expect(
    await db.prepare("select ? as b, ? as a").bind("2", "1").raw(),
  ).toEqual([["2", "1"]]);
  expect(run).toHaveBeenCalledWith([
    "d1",
    "raw",
    "test-uuid",
    "--batch",
    JSON.stringify([{ sql: "select ? as b, ? as a", params: ["2", "1"] }]),
  ]);
});
```

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/migrate-d1.test.ts`. Expected FAIL because `remote-d1.mjs` is absent. Then add these tests, none of which may reach the network: mode parsing (exactly one of `--local` or `--remote`; reject neither, both, duplicates and unknown flags); missing identifiers, duplicate or ambiguous `accountId` or `DB` `id` matches, and malformed `cloudflare.config.ts` text fail before any command; commented-out decoys (`//` and `/* */`) never supply a value, so a decoy with the real value absent fails, and a real value beside a decoy is used; malformed JSON, unsuccessful inner results, transport errors, timeouts and empty rows; every non-string parameter (numbers, `null`, booleans, `Uint8Array` and plain objects) is rejected before `run` is called; an account mismatch or a present but empty account variable fails before `run` is called. Update the phase-2 expectation that `--remote` is rejected, but keep rejecting remote access from the local-only helper.

- [ ] **Step 3 (agent): Implement the configuration reader and account check.** `remote-config.mjs` reads the literal top-level `accountId` and the literal `DB` `id` from `cloudflare.config.ts` using strict patterns. It never executes that file and never reads a token. It first strips `//` and `/* */` comments outside string literals, so comments are tolerated and ignored, never used. After stripping, a missing, duplicated or unrecognized identifier fails. Unsupported config shapes are rejected, never guessed. When `CLOUDFLARE_ACCOUNT_ID` is present, even as an empty string, it must exactly match the configured `accountId`; anything else fails before any remote command. An absent variable passes. An empty present variable is a mismatch and fails; this differs from the CI early return in Task 3.3, where an empty `CI` value still does not bypass Git. Explicit tests cover four account cases: match (passes), absent (passes), empty (present but empty, fails) and mismatch (fails).

Keep the two checks separate, as named exports of `remote-config.mjs`: `assertAccount({cwd, env})` (the account rule above) and `assertProductionBuild({cwd})`. The latter reads the production origin from `build:cf:prod` in `<cwd>/package.json`, failing on a missing, malformed or non-workers.dev value. It then calls `assertBuiltSiteUrl(<cwd>/.cloudflare/output/v1/workers/default/worker.config.json, origin)`. `remote-d1.mjs` calls only `assertAccount`, so `db:migrate:cf --remote` and the bookmark need no build. `cf-preflight.mjs` exports `runPreflight({cwd, env})`, which calls both, and its entrypoint runs that with `process.cwd()` and `process.env`, exiting nonzero on any failure. Tests point `cwd` at a temporary directory holding a fixture `package.json`, `cloudflare.config.ts` and, where needed, a built `worker.config.json`. The account cases use a valid build fixture, so only the account rule decides them. Phase 5 widens the origin pattern for the custom domain. Origin tests cover: a built config whose `SITE_URL` equals the production origin passes; the local default `http://127.0.0.1:4322`, a missing build and a malformed `build:cf:prod` all fail. A failing case must never call the runner, including the deploy stub for any deploy command.

- [ ] **Step 4 (agent): Implement the transport.** `remote-d1.mjs` runs the installed `cf` executable through `execFile("pnpm", ["exec", "cf", ...args])`, with argument arrays only and never a shell. It sets `maxBuffer: 10 * 1024 * 1024` and `timeout: 120_000` (milliseconds) and fails closed on truncation, timeout or a nonzero exit, reporting safe stderr only. It runs `assertAccount` (never `assertProductionBuild`) before every command. It inherits the owner's personal CLI session or CI's environment token and never reads or prints either.

- [ ] **Step 5 (agent): Implement the narrow migration adapter, not a second migrator.** The adapter is a small stand-in for D1's binding object. It implements only the methods Drizzle's D1 migrator calls: `prepare(sql)`, `bind(...params)`, `run()`, `raw()` and `batch(statements)`. `batch` sends all statements in one `cf d1 raw <UUID> --batch <JSON>` call. Every parameter must be a string. The adapter rejects any other type, and the remote runner rejects it again, both before calling `cf`. It is not a general D1 binding, and it adds no numeric, null, blob or HTTP fallback that could bypass the string rule. Raw results are translated into binding-compatible rows, keeping column order. There is no SQL interpolation, no splitting on semicolons, no per-statement subprocess loop and no extra tracking table. The migration call is the same as `migrateLocal`'s: `migrate(drizzle(binding, { casing: "snake_case", schema }), { migrationsFolder })` from `drizzle-orm/d1/migrator`, reusing the module's existing `migrationsFolder`. Add `migrateRemote({ run })`, with `run` injectable for tests, beside `migrateLocal`; `parseMode` returns `"local"` or `"remote"`, and the entrypoint dispatches on it.

- [ ] **Step 6 (agent): Retain the parity regression.** Back the fake runner with an isolated in-memory libsql database, translating raw request and result shapes and running each batch in one transaction. Apply the repository migrations through the real D1 migrator. Compare `hash, created_at` ordered by `created_at` with `createTestDb()` and with phase 2's local D1. Rerun and assert unchanged rows and schema and zero pending batches. Inject a SQL failure into a middle statement of a batch and prove that no schema change, data change or tracking insert remains. Test apostrophes and semicolons inside bound string parameters, and assert that columns keep their order. Test that an over-large command fails closed, with no silent chunking of a migration.

- [ ] **Step 7 (agent): Verify the tooling in `/tmp`.** Inspect the installed `cf` command, schema and output code, and relevant `--help` output, without credentials. Record versions and result shapes. If the CLI cannot preserve the narrow migration contract (atomic batch, string parameters in order, the result shape and the request-size limit), stop and ask the owner under Q5. Do not substitute another transport. Never choose Cloudflare's `d1_migrations` runner. Miniflare remote bindings are not assumed, and no generic-binding guarantee is claimed.

- [ ] **Step 8 (owner): Create the account and resources.** Choose Workers Free, register the account's workers.dev subdomain, and enable R2 if required. Any billing prerequisite needs explicit owner acceptance. Use a private terminal with a personal `cf` login. Share only public identifiers (account id and database UUID) and the actual workers.dev origin with the agent. These are commands for the owner to run, not agent actions:

```bash
pnpm exec cf auth login
pnpm exec cf d1 create --name portfolio
pnpm exec cf r2 buckets create --name portfolio-media
```

- [ ] **Step 9 (agent): Fill the configuration and prove the build needs no credentials.** Set top-level `accountId`, `DB: bindings.d1({id: "<UUID>", name: "portfolio"})`, `MEDIA: bindings.r2({name: "portfolio-media"})`, and leave `SITE_URL: bindings.text(process.env.SITE_URL ?? "http://127.0.0.1:4322")` unchanged so `preview:cf` and `e2e:cf` keep their local origins. Add `"build:cf:prod": "SITE_URL=https://portfolio.<owner-subdomain>.workers.dev pnpm build:cf"` with the actual origin the owner shared. Keep the compatibility date (no compatibility flags, per parent fact 11 and Option A; see the fallback in Verified facts), `workersDev: true`, all eight `bindings.secret()` declarations, and no domains, KV or Images. Adding `id` changes what `cf` resolves, so after editing, rerun phase 2's Q4 proof and `e2e/local-d1.spec.ts` on the Cloudflare target (`pnpm e2e:cf e2e/local-d1.spec.ts`; `scripts/local-d1.mjs` reads `env.DB`, including the new `id`, from the built `worker.config.json`) to confirm that local preview and `scripts/local-d1.mjs` still open the same local database (`.cloudflare/state/v3`, binding `DB`, worker `portfolio`). If they diverge, stop: the remote id must not change local state. Build with `pnpm build:cf:prod`, then run `node scripts/check-bundle.mjs cloudflare` and `node scripts/cf-preflight.mjs` (no `CLOUDFLARE_ACCOUNT_ID` set, so only the origin check bites). Rebuild with plain `pnpm build:cf` and confirm that the preflight now refuses the local origin. Put no credentials or secret values in config, `.env`, logs or fixtures. Future proof, not run in this revision: in a disposable `/tmp` checkout of the candidate commit with no `.dev.vars`, run `pnpm build:cf` with no `CLOUDFLARE_*` variables, a private empty `HOME`, and empty private `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` directories. A successful build establishes that building needs no credentials; record the command and result as Evidence. Then run the focused tests, both builds and bundle checks, and `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`, and commit `git commit -m "feat(deploy): migrate remote D1 with Drizzle tracking"`. This is the task's only code commit, made before any owner migration or bootstrap so that the Step 11 SHA exists. Any later code correction requires rerunning these checks and the owner's authorization of the replacement committed SHA.

- [ ] **Step 10 (owner): Close real Q5 before deployment.** Use only the new, empty D1; never run this probe on a populated production database. Run one remote batch with `pnpm exec cf d1 raw <UUID> --batch '<JSON>'`, where the JSON array holds three statements: create a uniquely named disposable table, insert one row into it, then run an intentionally invalid statement, such as an insert into a table that does not exist. Then confirm with `pnpm exec cf d1 query <UUID> --sql "select name from sqlite_master where name = '<table>'"` that the table does not exist. Any persisted table or row is a stop, not a cleanup-and-pass. Record the bookmark before the first migration with `pnpm exec cf d1 time-travel get-bookmark <UUID>`, and save the printed bookmark in private notes. It is the pre-migration recovery point (Task 3.4). Run `pnpm db:migrate:cf --remote` twice. Query `pnpm exec cf d1 query <UUID> --sql 'select hash, created_at from __drizzle_migrations order by created_at'` and compare with the agent's local expected rows. Confirm that `select name from sqlite_master where name = 'd1_migrations'` returns no rows, and record the second migration run as a no-op.

- [ ] **Step 11 (owner): Bootstrap the first deploy with its secrets.** The Worker does not exist yet, and the CLI cannot set secrets on a nonexistent Worker, so the first deploy carries all eight secrets through `--secrets-file`. Preconditions: `git status --porcelain=v1 --untracked-files=all` prints nothing, and `git rev-parse HEAD` equals the SHA the owner has authorized. Stop if either differs. The SHA is the Step 9 code commit or an owner-authorized replacement made after rerunning the Step 9 checks. The owner, not the agent, creates the secrets file in a private directory outside the repository and not under `/tmp`: `mkdir -m 700 <private-dir>`, then `umask 077` before writing the file, so it has mode 0600. The file is a JSON object that maps each of these eight names to its string value: `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Use JSON, not dotenv, because dotenv expands `$VAR` inside values. The owner writes the file in a private session with tracing and recording disabled. The agent never reads or creates it. From the same checkout at the authorized SHA, the owner runs this block in order:

```bash
export DEPLOY_TARGET=cloudflare
pnpm build:cf:prod
node scripts/check-bundle.mjs cloudflare
node scripts/cf-preflight.mjs
pnpm exec cf deploy --prebuilt --no-provision --message "$(git rev-parse HEAD)" --secrets-file <path-to-json-file>
```

Run each command only if the previous one succeeded. The `--prebuilt` deploy uses the Build Output of the build just run (`.cloudflare/output/v1/`), so the bundle check and the production-origin preflight must pass on that output. None of the eight secret names may be exported in this shell. Whatever the outcome, including a build or check failure, the owner deletes the secrets file immediately with plain `rm <path-to-json-file>`, confirms it is gone, and removes the private directory if it was created only for this step. Do not rely on secure-erase flags. If the deploy fails, the owner records the message and stops the phase; there is no retry with `--force`.

After success, confirm that the eight names are active with `pnpm exec cf workers secrets list --worker portfolio` (names and versions only). Smoke `https://portfolio.<owner-subdomain>.workers.dev/healthz` (200), `/en` (200), `/admin/login` (password plus TOTP), an image and a PDF upload with media read-back, and `/en/contact` (saved, delivered, Turnstile succeeds). If the first upload or the first admin save rejects bare Node builtins (`fs`, `path`, `url`) at runtime, stop the smoke: add `compatibilityFlags: ["nodejs_compat"]` to `cloudflare.config.ts` (parent fact 11, fallback C), rerun Steps 9 to 11 with a new SHA, and get owner authorization before deploying again. Share statuses only, never credentials or request bodies. Record the bootstrap SHA and bundle size. Any failure stops the phase. Later rotations are separate: once the Worker exists, the owner runs `pnpm exec cf workers secrets update <NAME> --worker portfolio --type secret_text` once per rotated name, at its masked prompt only. Never run it before the Worker exists, and never pass a value in argv.

- [ ] **Step 12 (agent): Final verification and evidence, with no second code commit.** Run the focused tests, both builds and bundle checks, and `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`, on the committed SHA. Record Q5 evidence, or record that Q5 is not yet proved and the phase stops here. Any code correction requires rerunning these checks and owner authorization of the replacement committed SHA before any deploy.

---

### Task 3.2: Real-edge CPU and production client-address gate

Parent Task 3.2. Do not start Task 3.3 until this gate passes or an explicit owner decision updates the governing plan.

**Files:** Modify `cloudflare.config.ts` only for invocation observability. Create `test/scripts/cloudflare-observability.test.ts`. No application, auth, media, upload or blog behavior changes, no diagnostic code and no temporary instrumentation.

**Interfaces:** The owner's benchmark record contains the deployed SHA, plan, compatibility flags, gzip bytes, time window, sample counts, route or action, the cold sample, P50/P99 (50th/99th percentile), minimum and maximum CPU per scenario, outcomes and sampling settings. Keep logs private. PR Evidence contains numbers and booleans, never IP addresses, hashes or credentials.

- [ ] **Step 1 (agent): Write a failing configuration regression** using Node `readFileSync` and Vitest `test` and `expect`:

```ts
test("benchmark deployment retains invocation CPU logs", () => {
  const config = readFileSync("cloudflare.config.ts", "utf8");
  expect(config).toMatch(/observability:\s*\{/);
  expect(config).toMatch(/headSamplingRate:\s*1\b/);
  expect(config).toMatch(/invocationLogs:\s*true\b/);
});
```

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/cloudflare-observability.test.ts`. If phase 2 already configured observability, add a missing structural assertion instead of claiming a failure. Set `worker.observability` to `{enabled: true, headSamplingRate: 1, logs: {enabled: true, invocationLogs: true}}`, validated against the installed config types. Run `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?` and read `EXIT=0`. Commit `git commit -m "test(deploy): gate Workers Free CPU and edge address"` as this task's only code commit, before the measured redeploy, so the deployed `--message` SHA is this commit. Any later code correction requires rerunning these checks and owner authorization of the replacement SHA. The owner then runs the measured redeploy in order from that SHA, with `DEPLOY_TARGET=cloudflare` exported: `pnpm build:cf:prod`, `node scripts/check-bundle.mjs cloudflare`, `node scripts/cf-preflight.mjs`, then `pnpm exec cf deploy --prebuilt --no-provision --message "$(git rev-parse HEAD)"`. Later deploys carry no `--secrets-file`, because the secrets already exist on the Worker. Record the logging allowance and retention, and obtain the owner's agreement before reducing sampling later.

- [ ] **Step 3 (owner): Prepare representative content privately.** Populate `/en/blog` with owner-approved public posts and excerpts through the normal admin forms, and record the row count and excerpt sizes. Do not import the home-box database. Prepare valid, renderable JPEG or PNG and PDF files of exactly 5,242,880 and 10,485,760 bytes, and record the actual sizes. Do not benchmark a signature-only invalid file or an early validation rejection.

- [ ] **Step 4 (owner): Measure invocation CPU, not response time.** Start `pnpm exec cf observability tail --worker portfolio` in a private terminal, or open Workers → portfolio → Observability → Logs. Confirm that each real invocation record includes `$workers.cpuTimeMs`, `$workers.outcome` and a request identifier. Match each request to its scenario by path or action, method and a narrow timestamp window. Form actions post to the page with an action query, so match on the action, not the redirect that follows it. If the tail is unavailable, use the dashboard invocation detail as a fallback; percentile panels alone cannot establish a maximum for every scenario. If CPU data is unavailable, missing, sampled or ambiguous, stop and ask the owner. Do not substitute wall time.

- [ ] **Step 5 (owner): Run a bounded sequential sample.** For each scenario, record one cold request and at least ten warm requests. The scenarios are: a successful `/admin/login` submission with the unchanged 100,000-iteration hash and a fresh TOTP code; a 5 MB image through the profile or project upload flow; a 10 MB PDF through `/admin/resume?locale=en`; and a cookie-free populated `/en/blog`. Identify the actual upload action in the browser network tools and include its CPU, not only the `/media` GET requests. Space successful logins at least 30 seconds apart so each uses a new TOTP step. Do not hit the five-failure throttle, and do not count a throttled request as a hashing sample. Verify upload success, R2 bytes and MIME type, and media read-back. Use owner-controlled browser sessions only; any scripted POST must send `Sec-Fetch-Site: same-origin`.

- [ ] **Step 6 (agent and owner): Evaluate the hard stop.** A reported `$workers.cpuTimeMs` of 10 or more, or any `exceededCpu` outcome, **stops the phase before Task 3.3**. CPU is rounded down to whole milliseconds, so a reported 9 is below the limit, and a reported 10 means the true value is at least 10 ms. Stop and ask the owner. Do not lower iterations, and do not change hashing. Report percentiles, maxima and every cold sample. The parent already anticipates that PBKDF2 may fail, and the local probe (about 41 ms) makes it likely. A stopped phase is the correct result, not permission to omit login. The owner chose to measure before deciding. After a stop, the owner picks one of these, and the affected documents are updated in one docs commit before Task 3.3 starts. (a) **Workers Paid:** the owner upgrades; no code changes. Rerun Steps 4 to 6 with the criterion "no `exceededCpu` outcome, numbers recorded". Change the Free-plan wording in the spec (§§5 and 9), the parent's Global Constraints and Task 3.2, and this file's Global Constraints line and the CPU row of the questions table. (b) **Lower iterations:** out of this phase. It changes `password.ts`, stored hashes and the admin-hash tooling, so it needs its own plan. Phase 3 pauses after Task 3.2 until that plan merges. Task 3.2's code commit and the deployed Worker can stay as they are; no admin password is set below 100,000 iterations by this phase.

- [ ] **Step 7 (owner): Close production Q7 with read-only queries.** Make no diagnostic deployment, add no instrumentation and change no code. Run this after the CPU sample and outside its window. `claimLoginAttempt` in `auth/throttle.ts` deletes same-IP rows older than 15 minutes, and a successful login clears failures (`clearLoginFailures`). So finish every observation and every read-only query within one 15-minute span, before any expiry, and make no successful login during the observations. Record each window's start and end in Unix milliseconds. Query remote D1 (the default, with no `--remote` flag):

```bash
pnpm exec cf d1 query <UUID> --sql "select count(distinct ip_hash) as hashes, count(*) as attempts from login_attempts where created_at between <startMs> and <endMs>"
```

Use aggregated counts only. Never select `ip_hash`, and never place a hash, code or instrumentation output in stdout, logs, the PR or an agent session: unsalted SHA-256 IP hashes can be brute-forced. The owner accounts for unrelated public traffic in each window; on an ambiguous count, stop and ask the owner. The sequence:

1. **Window A.** From owner connection A (one network), make five invalid logins, then one more attempt that is throttled. Query window A; `hashes` must be 1. Repeated requests within window A must also report 1.
2. **Window B.** From owner connection B (a different network with a distinct public address), make two invalid logins while A is throttled. Each must return the generic failure, not the throttle message. Query window B; `hashes` must be 1, and repeated requests within window B must also report 1.
3. **Combined.** Query one span covering A then B, sequentially, with no successful login in between; `hashes` must be 2.

Only after all queries complete may the owner wait 15 minutes before any further login. Any other result, such as one hash for both connections, two hashes within one connection, or unexplained extra rows, is a production mismatch. Stop and report it. Do not inject or trust a client-supplied production header.

- [ ] **Step 8 (agent): Record** the redacted CPU, bundle and Q7 count evidence after the owner's proof. This step makes no commit: the task's only code commit was made in Step 2. If any file changes, rerun the focused tests and `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`, and obtain owner authorization of the replacement SHA before any redeploy. Do not publish private logs in Git.

---

### Task 3.3: Deploy guard, bookmark and laptop deploy script

Parent Task 3.3. The CI early return below follows the parent contract.

**Files:** Create `scripts/deploy-guard.mjs`, `scripts/d1-bookmark.mjs`, `test/scripts/deploy-guard.test.ts` and `test/scripts/d1-bookmark.test.ts`. Modify `package.json`. Reuse `scripts/remote-d1.mjs`, `scripts/remote-config.mjs` and `scripts/cf-preflight.mjs` from Task 3.1 instead of copying identifiers or auth handling.

**Interfaces:** Export `assertDeployable({cwd, env})` and `recordBookmark({databaseId, run, log})` for tests. Executable scripts exit nonzero with a named, redacted error. `recordBookmark` returns the validated nonempty bookmark and logs the database id, timestamp, SHA and bookmark, never credentials. `cf-preflight.mjs` (`runPreflight`) runs the account check and the production-origin check on the built output, and exits nonzero on either failure. The guard has no override flag and rejects unknown arguments.

- [ ] **Step 1 (agent): Write failing guard tests** using `mkdtemp`, `tmpdir`, `join`, `execFileSync`, `writeFileSync`, `rmSync`, Vitest and the new export. Define `git(cwd, ...args)` as `execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "user.name=Deploy Test", "-c", "user.email=deploy-test@example.invalid", ...args], { cwd, encoding: "utf8", env: cleanEnv })`, where `cleanEnv` is `process.env` with `CI` and `GITHUB_ACTIONS` deleted. Each fixture runs `git init --bare --initial-branch=master origin.git` and `git init -b master work`, commits an initial `tracked.txt` with that helper, pushes it, and clones a second copy named `peer`. Remove every fixture in `afterEach`. Example:

```ts
test("untracked files block a clean, current master", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "untracked.txt"), "not reviewed");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow(
    "working tree",
  );
});
test("clean HEAD behind a newly fetched origin is refused", async () => {
  const { work, peer } = fixture();
  writeFileSync(join(peer, "tracked.txt"), "new remote commit");
  git(peer, "commit", "-am", "advance remote");
  git(peer, "push", "origin", "master");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow(
    "HEAD",
  );
});
```

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/deploy-guard.test.ts`. Expected FAIL because the module is absent. Add cases for tracked and staged changes, untracked directories and files, a clean and equal `master` that passes, ahead and divergent HEAD failures, fetch failure, a missing remote or a non-repository, a fetch refspec that leaves `origin/master` stale, unknown and override flags, and a detached HEAD that equals `origin/master`. Add CI cases: `{CI: "1"}` in a nonexistent directory passes without touching Git; `{CI: ""}` does not skip the Git checks; `{GITHUB_ACTIONS: "true"}` alone does not skip them.

- [ ] **Step 3 (agent): Implement the CI early return.** Following the parent's Task 3.3, a nonempty `CI` value returns early before any Git check. An empty `CI` value does not skip the checks, and `GITHUB_ACTIONS` alone does not skip them. Requiring `GITHUB_ACTIONS` as well is an owner decision outside this phase; this plan does not depend on it.

- [ ] **Step 4 (agent): Implement the Git checks in order.** Without a `CI` early return, `git status --porcelain=v1 --untracked-files=all` must print nothing. Then `git fetch origin master` must succeed, and `FETCH_HEAD` must equal `origin/master`, otherwise the check fails with `fetch`, so a stale tracking ref is never accepted. Then `git rev-parse HEAD` must equal `origin/master`, otherwise the check fails with `HEAD`. Recheck cleanliness immediately before reporting success. Failures print `working tree`, `fetch` or `HEAD`, as applicable. Do not add `--force`, an override variable or any path that swallows Git errors.

- [ ] **Step 5 (agent): Write a failing bookmark test** with a fake runner. No real `cf` process or network call is permitted in tests:

```ts
test("bookmark is validated and logged before returning", async () => {
  const run = vi.fn().mockResolvedValue('{"bookmark":"bookmark-test"}');
  const log = vi.fn();
  expect(await recordBookmark({ databaseId: "db-test", run, log })).toBe(
    "bookmark-test",
  );
  expect(run).toHaveBeenCalledWith([
    "d1",
    "time-travel",
    "get-bookmark",
    "db-test",
  ]);
  expect(JSON.stringify(log.mock.calls)).toContain("bookmark-test");
});
```

- [ ] **Step 6 (agent): Run** `pnpm vitest run test/scripts/d1-bookmark.test.ts`. Expected FAIL because the module is absent. Implement `cf d1 time-travel get-bookmark <UUID>` through the shared runner, parsing the default JSON stdout and reading `.bookmark` strictly. Reject a missing, blank or non-string bookmark, malformed JSON, a command rejection, a missing config and an unexpected envelope. Each rejection fails without reporting success. Use no `--json` or `--remote` flag. Unit-test that each failure prevents the later migrate and deploy commands, and that the successful command order is exact.

- [ ] **Step 7 (agent): Wire the package script.** Keep `&&` failure propagation. The guard runs first, then the production build (`build:cf:prod`), the bundle check, the preflight (account and production origin), the bookmark, the migration and the deploy. This refines the parent's `guard → build:cf → bookmark → migrate → deploy`: the production build is `build:cf` with the production `SITE_URL`. The deploy never passes `--secrets-file`, because the secrets already exist on the Worker. In `package.json`, the escaped quotes are required:

```json
{
  "deploy:cf": "node scripts/deploy-guard.mjs && pnpm install --frozen-lockfile && pnpm build:cf:prod && node scripts/check-bundle.mjs cloudflare && node scripts/cf-preflight.mjs && node scripts/d1-bookmark.mjs && pnpm db:migrate:cf --remote && DEPLOY_TARGET=cloudflare pnpm exec cf deploy --prebuilt --no-provision --message \"$(git rev-parse HEAD)\""
}
```

- [ ] **Step 8 (agent): Verify.** Confirm both scripts' imports are free of side effects. Test `cf-preflight.mjs` in its four cases (match, absent, empty but present, mismatch) and show that a mismatch, including an empty present value, exits before the deploy stub runs. Cover the package ordering with a source assertion and with a fake-executable harness: a temporary directory's `PATH` holds recording stubs for `pnpm`, `node` and `cf`, `CI` and `GITHUB_ACTIONS` are explicitly unset, and each stub records its arguments. Inject a failure at the guard, the build, the bundle check, the preflight, the bookmark and the migration in turn, and assert that no later stub runs. No production command runs in this harness. Run the focused tests and `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`. Commit `git commit -m "feat(deploy): guard laptop deploys and record D1 bookmarks"`. The owner tests the real clean-and-equal break-glass path only after this code is merged to `master`. Never bypass the guard to test a PR branch.

---

### Task 3.4: Deploy-after-Quality workflow and runbook

Parent Task 3.4. Commit the workflow disabled, then let the owner activate it only after all preceding proofs.

**Files:** Create `.github/workflows/deploy.yml` and `test/scripts/deploy-workflow.test.ts`. Modify `docs/operations.md` and `README.md` in one separate documentation commit. Quality keeps its phase-2 `e2e-cloudflare` job and its cancellation policy.

**Interfaces:** The repository variable `CF_DEPLOY_ENABLED` is absent or `false` by default. The GitHub environment `production` holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and its deployment branches are restricted to exactly `master` (Step 8). The token and account id appear only in the environment of the bookmark, migrate and deploy steps, never at workflow or job level and never in install or build steps. No application secret value appears in the workflow, because the Worker's secrets already live in Cloudflare.

- [ ] **Step 1 (agent): Write failing workflow contract tests** using `readFileSync` and Vitest, with plain text assertions because no YAML parser is a direct dependency. Assert the `workflow_run` trigger on Quality, `completed` and `master`; the success, push and master predicates; `environment: production`; the exact head-SHA checkout; action pins equal to merged Quality; serialized noncanceling concurrency; ordered commands; and credential scope. Start with this ordering test:

```ts
test("deploy consumes exactly the Quality-tested revision in safe order", () => {
  const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
  expect(yml).toContain("ref: ${{ github.event.workflow_run.head_sha }}");
  const commands = [
    "pnpm build:cf:prod",
    "node scripts/check-bundle.mjs cloudflare",
    "node scripts/cf-preflight.mjs && node scripts/d1-bookmark.mjs",
    "pnpm db:migrate:cf --remote",
    "cf deploy --prebuilt --no-provision --message",
  ];
  const offsets = commands.map((command) => yml.indexOf(command));
  expect(offsets.every((n) => n >= 0)).toBe(true);
  expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
});
```

For credential scope, split the file into step blocks at lines beginning with six spaces and a dash (`/^ {6}- /m`). The workflow has nine step blocks: checkout, pnpm setup, Node setup, install, `build:cf:prod`, the bundle check, and the three named remote steps. Assert that `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` appear only in the steps named `Record bookmark`, `Apply migrations` and `Deploy` (identified by `name:`, because their `run:` lines are compound). Assert that they appear nowhere before `steps:`, and nowhere in the install, build or bundle-check steps. Add negative fixtures showing that each of these fails the assertions: the token in job-level `env`, the token in the build step, and the account id in job-level `env`.

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/deploy-workflow.test.ts`. Expected FAIL because the workflow is absent. Add negative fixtures for removed activation, success, push and master predicates, a wrong SHA, cancellation, and swapped or missing steps. Static tests are guardrails, not proof of GitHub event behavior.

- [ ] **Step 3 (agent): Implement the contract.** Recopy the pinned setup steps from merged Quality, and do not invent new pins. Do not download artifacts or caches from the triggering run, do not accept PR-controlled shell interpolation, and add no `workflow_dispatch`, `continue-on-error`, `always()` deploy step, or deployment job inside the cancelable Quality workflow.

```yaml
name: Deploy
on:
  workflow_run:
    workflows: [Quality]
    types: [completed]
    branches: [master]
permissions:
  contents: read
concurrency:
  group: deploy-production
  cancel-in-progress: false
jobs:
  deploy:
    if: >-
      vars.CF_DEPLOY_ENABLED == 'true' &&
      github.event.workflow_run.conclusion == 'success' &&
      github.event.workflow_run.event == 'push' &&
      github.event.workflow_run.head_branch == 'master'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: production
    env:
      DEPLOY_TARGET: cloudflare
      DEPLOY_SHA: ${{ github.event.workflow_run.head_sha }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build:cf:prod
      - run: node scripts/check-bundle.mjs cloudflare
      - name: Record bookmark
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: node scripts/cf-preflight.mjs && node scripts/d1-bookmark.mjs
      - name: Apply migrations
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: pnpm db:migrate:cf --remote
      - name: Deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: node scripts/cf-preflight.mjs && pnpm exec cf deploy --prebuilt --no-provision --message "$DEPLOY_SHA"
```

- [ ] **Step 4 (agent): Verify and commit.** Confirm the source guards and the fake failure ordering. Note GitHub's behavior: `concurrency` serializes migrations and deploys, but it is not a first-in-first-out release queue. A pending run can be replaced, and runs can arrive out of order. Preserve the tested-SHA rule, do not substitute the current `master`, and do not change the cancellation policy. Report any observed stale deployment to the owner before adding a freshness policy. Run `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`. Commit `git commit -m "ci: deploy successful master Quality runs to Cloudflare"`.

- [ ] **Step 5 (agent): Write the documentation in one separate commit.** Preserve the complete home-box runbook in `docs/operations.md`. Add a Cloudflare section covering: owner setup; the eight Worker secrets: the first deploy's JSON bootstrap (Task 3.1 Step 11, with the secrets file deleted afterwards), then later rotations, each run as `pnpm exec cf workers secrets update <NAME> --worker portfolio --type secret_text` at its masked prompt, once per name, never before the Worker exists and never with values in argv; plain `SITE_URL`; the public resource identifiers, which live in config; testing a PR on the home box before merge; the repository activation variable; the Quality-then-Deploy ordering; where the logged bookmark appears in the Deploy log; normal merge deploys; and the guarded `pnpm deploy:cf` on a clean and equal `master` only. State the CI early return and that there is no override. The owner must save the bookmark printed before the first migration of each deploy, because it is the only recovery point for that migration. Also state that concurrent laptop and CI deploys are not prevented, because GitHub concurrency does not lock a laptop; what each failed stage leaves running; and that an uncertain migration or deploy outcome is never retried automatically, so the owner inspects the tracking table, the bookmark and the active SHA first. Source-verified in the installed `cf@1.2.0` deploy code: if a gradual traffic split is active, deploy's confirmation would replace the split with 100%, and in noninteractive CI without `--force` it cancels and leaves the split unchanged. Do not add `--force`; the owner inspects the active deployment first.

- [ ] **Step 6 (agent): Document rollback ownership and danger** in the same commit. A code rollback is a revert PR merged through green Quality, never a force push or an arbitrary local deploy, and it does not undo D1. Old code serves during a migration, so use expand and contract migrations: a revert must tolerate the expanded schema. Data rollback starts when the owner sets `CF_DEPLOY_ENABLED` to unset or `false`, waits for any active Deploy run to finish, freezes admin edits, and identifies the database UUID, the bookmark and the SHA. The owner accepts the loss of writes after that point. Then the owner runs `pnpm exec cf d1 time-travel restore <UUID> --bookmark <BOOKMARK>` and types the confirmation at its prompt. `--force` skips that prompt. The owner uses it only with explicit approval, recorded in the runbook entry, and the agent never adds it automatically. Save the previous bookmark that restore reports (printed API response) as the undo point for the restore. Verify the tracking table, `/healthz`, login, media and content against compatible code before re-enabling automation. Avoid an immediate redeploy that reapplies an unwanted migration. During the restore, nobody runs `pnpm deploy:cf` from a laptop; the owner waits until the restore and the verification are complete. Free Time Travel retention is seven days. Restore does not restore R2 and does not replace off-platform backups. Rehearse restore on disposable benchmark data only.

- [ ] **Step 7 (agent): Update README** in the same documentation commit: "What works today", the deploy targets, configuration and scripts. Cover workers.dev only, the unchanged home box, the build and test targets, `build:cf:prod` and the production `SITE_URL` check, `db:migrate:cf --local` and `--remote` (also fix the `db:migrate:cf` row in README and the line in `docs/playbook/environment.md`, which today imply no flag), `deploy:cf`, Worker secrets versus CI credentials, config-owned identifiers and the repository activation variable. Do not add deploy-only credentials to the app environment schema or Compose, and do not claim phase 4 backups or phase 5 cutover. Check both files with `pnpm dlx prettier@3 --check <file>`, then run `pnpm check > /tmp/portfolio-phase3-check.log 2>&1; echo EXIT=$?`, reading `EXIT=0`. Commit `git commit -m "docs: document Cloudflare deploy and rollback runbook"`.

- [ ] **Step 8 (owner, after the approved merge): Activate and prove.** In the `production` environment, add the secrets `CLOUDFLARE_API_TOKEN` (account-scoped Workers Scripts edit and D1 edit) and `CLOUDFLARE_ACCOUNT_ID`. Add no R2 management permission unless a real command requires it and the owner approves. Under Deployment branches and tags, choose Selected branches and tags, then add the exact branch name `master` (not a pattern). A job triggered by `workflow_run` has the default branch as its ref, so this restriction is compatible even when `head_sha` is checked out. The owner verifies on the first enabled run's log that the deployment ref is `master`; if it differs, disable `CF_DEPLOY_ENABLED` and stop. Leave `CF_DEPLOY_ENABLED` unset until CPU, Q5, Q7, secrets and manual deployment have all passed. The merged workflow must initially skip. Then set `CF_DEPLOY_ENABLED=true`, and make an owner-approved, migration-free no-op merge. Inspect its successful Quality push run and the exact SHA in the Deploy log, and verify build, bookmark, a no-op migration, the prebuilt no-provision deploy, `/healthz`, and the public, admin, upload and contact smoke tests. A failed or cancelled Quality run, a pull request run or a non-master run must not deploy. Validate those cases through fixture and event review and existing logs; do not break `master` to test the gate. Record both the skipped run and the enabled run.

## Phase done when

- Q5, production Q7 and the CPU gate have owner-run, redacted evidence with versions, the deployed SHA, complete samples, the gzip size and the actual results. The first-deploy secrets file is deleted after its attempt.
- `pnpm check`, both fresh builds and bundle checks, `pnpm e2e:docker`, `E2E_TARGET=cloudflare pnpm e2e:docker` and `bash scripts/image-smoke.sh` exit 0. Record the actual test counts, with no existing Cloudflare spec skipped and no CI D1 startup skip.
- Guard and fake-runner tests prove refusals, failure ordering and the CI early return. Credential-scope tests prove that the token and account id reach only the three remote steps. The committed workflow is disabled by default; final acceptance additionally needs the owner's post-merge activation and a migration-free deployment, not an untested promise of automation.
- `docs/operations.md` and `README.md` describe only working phase-3 behavior; rollback was rehearsed on disposable data. The home box remains intact, no production domain is attached, and no password-hashing change was made.
- PR `YYYY.MM.DD - Cloudflare Production Deploy`, with body Summary / Evidence / Merge Danger. **Merge Danger:** remote resources, migrations and the public workers.dev admin are live. A migration can be a one-way data door, and a code revert is not a data rollback. Free-plan CPU can block the phase. Enabling the repository variable makes every later merge live. Report all unverified owner and post-merge steps before handoff.
