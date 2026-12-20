# Cloudflare Deploy Phase 4: Pull Production Snapshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Copy production D1 and R2 into ordinary, restorable home-box snapshots without touching staging data.

**Usable result:** An owner-run `pull:prod`, incremental media copies, a pulled-snapshot restore drill, and a documented nightly job ready for phase 5. The existing home-box backup job remains active until cutover.

**Architecture:** Phases 1–3 are merged (`origin/master` `ef695b0`, PR #113). A plain Node script exports D1 SQL, imports it with libsql into a fresh SQLite file, and copies R2 objects into a hidden snapshot directory. It publishes by same-filesystem rename, then reuses `backup.mjs` retention. Q6 is decided: the official D1 export HTTP API and the Cloudflare R2 REST object API, both through plain `fetch` with one dedicated pull token. Production copying never runs migrations or restores automatically.

**Tech Stack:** Node 24 (built-in `fetch`), `@libsql/client` 0.18, Drizzle 0.45.4, Vitest 5, Miniflare 5 for local proofs. No new dependency: no AWS SDK, S3 keys, signing or XML parsing.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md`, §7.

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`.

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md`, Tasks 4.1–4.3, Snapshots and Environment contracts, and Q6. The parent wins on conflict; this phase changes none of its decisions.

**Revision notes (2026-12-20, pre-implementation):** Re-verified against merged `origin/master` `ef695b0`: `backup.mjs`, `remote-config.mjs`, `remote-d1.mjs`, `local-d1.mjs`, `test/helpers/d1.ts`, `test/scripts/remote-fixtures.ts`, `restore-drill.sh`, `image-smoke.sh`, Dockerfile, Compose, CI and docs; re-ran the Miniflare `5.20261216.0` export probe (all exporter claims hold). The owner closed Q6's design choices: **option A** (D1 export API with a dedicated pull-only D1 Edit token; option B is dropped) and **R2 via the Cloudflare REST API with plain `fetch` and the same token** (no `@aws-sdk/client-s3`, no S3 keys). The REST list/get schemas accept the bucket-scopable **Workers R2 Storage Bucket Item Read** permission, so the token requests that first; account-wide **Workers R2 Storage Read** is the owner-accepted fallback. The parent's Q6 row already allows “D1 export REST + R2 REST”; no parent edit is needed. Live token proof, availability measurements and restore acceptance remain owner gates.

**Branch:** `20261220-portfolio-v5-cloudflare-deploy-phase-4-pull`, from `master` `ef695b0`. Use one phase and one pull request.

## Global Constraints

- Before coding, read AGENTS.md, the named playbooks, operations, the spec, parent and earlier phases. Verify merged `origin/master` in a disposable `/tmp` worktree as plans.md requires; commit any pre-implementation revision separately.
- Reuse phase 3's strict `scripts/remote-config.mjs` account/configuration checks and `cf-preflight.mjs` behavior. `scripts/migrate-d1.mjs --remote` uses `cf d1 raw <UUID> --batch <JSON>`; it is a migrator, not an exporter. Never change its string-parameter contract, introduce `d1_migrations`, or invoke it from a pull.
- **Agent:** writes code, synthetic fixture data, tests and value-free instructions. **Owner:** creates credentials, performs every Cloudflare request, handles production dumps privately, configures the home box and runs real restores. The agent never handles secret values, signed download URLs, production SQL, cookies or secret-bearing logs. Never use a deploy token or personal CLI login as an implicit pull credential.
- Preserve Node and Cloudflare builds, both full end-to-end suites, Docker startup, backup/list/restore and migration behavior. No `src/**`, application environment schema, generated `drizzle/`, deploy workflow, domain, password or phase-5 push changes are planned. Every merge already deploys through phase 3; the owner tests before merge.
- Keep snapshots in `BACKUP_DIR`, never `DATA_DIR`. No automatic restore. Before phase 5, keep home-box `backup.mjs` cron; document pull alongside it but leave the pull cron disabled. After cutover use exactly one producer, switching back to backup during fallback. Never overlap manual backup, pull, restore or retention operations.
- Never touch the owner's live `portfolio` container or port 4321. Automated Docker tests use isolated names, volumes and no published port, or port 4322; browser tests use Playwright Chromium. Only the owner may stop/recreate the real home-box service.
- After each task, require a real zero gate exit before committing. The standard command is `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; create the log directory first and read the exit value, never pipe through `tail`. Throwaway probes belong under `/tmp`. Commit code per task and documentation separately; no push, PR or merge without approval.

**Terms:** CF means Cloudflare; D1 is its SQL database and R2 its object store. SQL means Structured Query Language; ESM means ECMAScript modules. CLI means command-line interface; API means application programming interface; HTTP means Hypertext Transfer Protocol; REST means Representational State Transfer. SDK means software development kit; AWS means Amazon Web Services; S3 is its Simple Storage Service-compatible interface. JSON and XML mean JavaScript Object Notation and Extensible Markup Language. BLOB means binary large object; int64 means a signed 64-bit integer. An ETag (entity tag) is an opaque object-version string, not a checksum.

Miniflare simulates Workers locally using workerd, Cloudflare's Worker runtime. Drizzle is the database toolkit; libsql is the SQLite-compatible client/engine. Biome is the repository's formatter/linter. An inode identifies a filesystem object; hardlinks share one inode. uid/gid mean numeric user/group identifiers. WAL means write-ahead log; DNS means Domain Name System. UTC means Coordinated Universal Time; CI means continuous integration; PR means pull request; UUID means universally unique identifier. HTTPS means encrypted HTTP; I/O means input/output; JSDoc supplies types in JavaScript comments. AUTOINCREMENT is SQLite's increasing row-id allocation mechanism. A no-op changes no schema, migration records or application rows.

## Verified facts this phase relies on

- Earlier planning covered AGENTS.md, playbooks plans/testing/environment/stack/shipping/incidents, operations, spec, parent/index, phases 1–3, backup/restore-drill/migrate scripts, Dockerfile/Compose, `.env.example`, README, Astro config, filesystem storage and backup/migration tests in full. Phase 1–3 artifacts are now merged and re-verified on `ef695b0`.
- `scripts/remote-config.mjs` exports `stripComments`, `readRemoteConfig({cwd})` → `{accountId, databaseId}`, `assertAccount({cwd, env})`, `readProductionOrigin` and `assertProductionBuild`; it does **not** parse the `MEDIA` R2 bucket name yet. `test/scripts/remote-fixtures.ts`'s `configText()` already includes `MEDIA: bindings.r2({ name: "portfolio-media" })`.
- `test/helpers/d1.ts` is TypeScript with extensionless `src` imports, so Node cannot run it directly; it shows the Miniflare pattern (`workers: [{ compatibilityDate: "2026-12-01", d1Databases/env DB }]`, `drizzle-orm/d1` `migrate`). Existing D1 tests guard with `probeMiniflare()` and `describe.skipIf(!probe.ok)`. This phase's D1 proofs must **not** use that skip: CI (`quality.yml`, Linux) must run them, and a Miniflare start failure fails the suite. CI does not run `restore-drill.sh`.
- Existing manifests are written by `runBackup`; `listSnapshots` returns newest-first `{ name, dbBytes, uploads }` (or `null` fields without a manifest). `runRestore` copies with `cpSync`. `restore-drill.sh` accepts only an optional `[image]` (`image="${1:-portfolio:drill}"`, `keep_image="${1:+yes}"`) and does not force uid 65532.
- `backup.mjs` already exports `snapshotName`, `parseSnapshotName`, `backupsToDelete`, `listSnapshots`, `runRestore`, `DB_FILE`, `UPLOADS_DIR`, `DEFAULT_KEEP` and `PARTIAL_PREFIX`. No extraction is needed. It writes `portfolio.db`, `uploads/` and `manifest.json`; the manifest fields are `name`, `createdAt`, `dbBytes`, `uploads`.
- Retention keeps the newest snapshot of each of the latest `BACKUP_KEEP` distinct UTC days with snapshots, not the latest N directories. Same-day older snapshots are removed. Foreign names are ignored; `.partial-<NAME>` directories older than one hour are removed. Invalid retention is rejected before writes.
- `runRestore` integrity-checks the database, copies database/uploads and moves current data aside. The executable refuses when `/healthz` answers, even with an unhealthy response. `restore-drill.sh` already proves refusal, stopped-app restore, restart and moved-aside data on isolated volumes. Preserve those checks.
- `migrate.mjs` always prints `portfolio.db is up to date` after successful migration, even when it applied migrations. That string and the earlier hand-written SQL import probe do not prove D1 compatibility. Require a genuine Miniflare dump and unchanged schema, tracking and application rows.
- Miniflare `5.20261216.0` source at `dist/src/workers/d1/database.worker.js` intercepts exactly `PRAGMA miniflare_d1_export(?,?,?);`. Parameters are `[noSchema, noData, ...tables]`; `[0, 0]` selects all schema/data. Its `dumpSql` emits each CREATE TABLE followed by its INSERTs in creation order, with `sqlite_sequence` last, and skips `_cf_*`. The entry worker preserves the SQL-line array for `.raw()`. This is the exporter used by `wrangler d1 export --local`; no Wrangler dependency is needed. Revalidate against phase 2's installed devDependency at implementation.
- `drizzle/20261215223230_init.sql` creates `experience_translations` before `experiences` and `post_tags` before `posts`. With child rows, libsql's default `foreign_keys=1` makes that dump fail with `no such table: main.<parent>`. The dump's `PRAGMA defer_foreign_keys=TRUE` does not prevent missing-parent-table errors. Disable enforcement before importing into the fresh file, then require a clean foreign-key check.
- Installed `cf@1.2.0` command metadata and `dist/d1-036ee590.mjs` contain no `d1 export`; `query` and `raw` run SQL. `dist/r2-792c1a0f.mjs` wraps the REST object endpoints used below. The runtime image has no `cf`, so the pull calls those endpoints directly with `fetch`.
- [D1 import/export documentation](https://developers.cloudflare.com/d1/best-practices/import-export-data/) explicitly says `cf d1` has no export command, documents REST polling and a signed SQL URL, requires **Account > D1 > Edit**, and warns that export blocks database requests. The locally inspected public OpenAPI schema's export operation likewise declares `D1 Write`; its response uses `result.status`, `result.at_bookmark`, and `result.result.signed_url`. The API reference page returned 403 during planning; revalidate its schema at execution.
- The D1 export request body is `{ output_format: "polling", current_bookmark?, dump_options: { tables, no_schema, no_data } }`. Active responses return HTTP 202 with `result.status: "active"`; completion returns `result.status: "complete"` and `result.result.{filename, signed_url}`; the signed URL is valid for one hour. The client must keep polling or the export is cancelled. D1 Edit has no per-database scope.
- [List Objects](https://developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/objects/methods/list/): `GET https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets/{bucket}/objects` with `per_page` (1–1000, default 20), `cursor`, `prefix`, `start_after`; response `result[]` with `key`, `size`, `etag`, `last_modified`, and `result_info.{cursor, is_truncated}`. The JSON `etag` is the **raw hex digest without quotes**.
- [Get Object](https://developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/objects/methods/get/): `GET …/objects/{key}` returns the raw body (`application/octet-stream`) and an RFC 7232 **quoted** `ETag` header. It supports `If-None-Match`/`If-Modified-Since`, **not** `If-Match`, so version safety is a post-read comparison of the header with the listed ETag plus byte length.
- Both object endpoints accept any of **Workers R2 Storage Bucket Item Read** (bucket-scopable), Bucket Item Write, Workers R2 Storage Read or Write. The [R2 token page](https://developers.cloudflare.com/r2/api/tokens/) says bucket-scoped Object Read applies to the S3 API, so bucket scoping on REST is schema-documented but **unproved** until Step 10. Cloudflare recommends S3 or bindings “for most workloads”; a nightly read of a small flat bucket is within the REST API's intended use.
- Filesystem uploads are flat. `src/lib/content/uploads.ts` defines `MEDIA_KEY` as `/^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/`. No current migration creates a virtual table or trigger (grep verified). The runtime image has production dependencies only, no `cf`, Miniflare or SQLite CLI; Docker must explicitly copy every new script/import/config text it needs. Dockerfile already sets `ENV BACKUP_DIR=/backups`; do not duplicate it in Compose.

## Open questions closed in this phase

These are required acceptance proofs, not claims that live checks passed.

| Question                            | Proof                                                 | Pass criterion                                            | On failure                   |
| ----------------------------------- | ----------------------------------------------------- | --------------------------------------------------------- | ---------------------------- |
| Q6a: Which D1 path and scope?       | Decided: export API, pull-only D1 Edit token.         | Live export completes and preserves types and tracking.   | Stop and ask.                |
| Q6b: How can Node read R2 narrowly? | Decided: REST + `fetch`; owner proves token scope.    | All pages and bytes arrive with the narrowest read scope. | Ask before broadening scope. |
| Is snapshot migration portable?     | Restore a Miniflare export and run Node migration.    | Schema, rows and tracking do not change.                  | Never repair tracking.       |
| Is scheduled blocking acceptable?   | The owner accepts the window and measures both pulls. | Each measured block window is under 10 seconds.           | Stop and ask.                |

**Q6 decision (owner, 2026-12-20):** One dedicated home-box pull token with **Account > D1 > Edit** (account-wide; it can write despite the script's read-only behavior) and **Workers R2 Storage Bucket Item Read** limited to the production media bucket. If the live REST calls reject the bucket-scoped permission, the owner has accepted replacing it with account-wide **Workers R2 Storage Read** (read-only); record which one was used. No Workers, DNS, token-management, R2 write or administration permissions; never reuse the deploy token or a personal CLI login. The `/raw` D1 Read alternative (old option B) and the S3/AWS SDK path are dropped; never fall back to either silently.

**Other fallbacks:** If REST reads fail for a reason other than scope, stop and ask; S3 keys, an SDK or tooling outside the runtime container need owner approval and possibly a parent revision. Missing tracking, invalid imports or schema mismatch stop the pull; never regenerate tracking or migrate a pulled snapshot to repair it. The phase index's “owner steps only in phases 3 and 5” wording is stale; raise it in the PR for the owner without editing that file here.

## Review Focus

- **Incomplete export or mismatched tracking** produces a valid SQLite file that cannot safely start. Pin complete-export polling, integrity/foreign-key checks and the restore/no-op regression.
- **Premature publication or early rotation** destroys the last good backup. Pin hidden construction, atomic rename, failure cleanup and daily-retention tests.
- **Incorrect incremental reuse** loses bytes or mutates earlier snapshots. Pin source identity, ETag/size checks, immutable hardlinks, copy fallback and missing-file tests.
- **Credentials or hostile keys escape their boundaries** exposes secrets or overwrites files. Pin account checks, least-privilege token scope (D1 Edit is a write capability), no bearer header on signed-URL downloads, safe diagnostics, strict keys and symlink rejection.
- **Cron or restore hits the wrong dataset** wipes staging or rotates authoritative home-box backups. Pin script-only configuration, isolated drills, phase-5 activation and single-producer operations.

---

### Task 4.1: Export D1 and incrementally copy R2 into atomic snapshots

Parent Task 4.1 closes Q6 with the transport decided above.

**Files:** Create `scripts/pull-prod.mjs`, `scripts/pull-prod-api.mjs`, `test/scripts/pull-prod.test.ts`, `test/helpers/pull-prod.mjs` and `test/helpers/d1-export.mjs`. Modify `package.json` (script only), Dockerfile, `scripts/image-smoke.sh` and, only for the `MEDIA` bucket-name literal, `scripts/remote-config.mjs` plus its tests. No dependency, lockfile or workspace changes. Do not modify the Cloudflare deployment configuration values.

**Interfaces:** Use plain ESM, JSDoc-typed, import-safe entrypoints guarded by `import.meta.main`.

```js
// pull-prod.mjs. API is an injected data source, not an authorization decision.
export async function runPull({
  backupDir,
  keep = DEFAULT_KEEP,
  now = new Date(),
  source,
  api,
}) {}
// Returns { name, path, removed }, exactly like runBackup.
// source = { accountId, databaseId, bucket }; no credentials are returned or serialized.
// api.exportSql(): Promise<string> contains the full SQL dump.
// api.listObjects(cursor?): Promise<{ objects: { key, etag, size }[], cursor?: string }>.
// api.getObject({ key, etag, size }): Promise<Uint8Array>; rejects unless the response
//   ETag header (unquoted) equals the listed etag and the byte length equals size.
// pull-prod-api.mjs exports readPullConfig({ env, cwd }) and
// createPullApi({ config, fetch, apiBase }) for injected transports.
// apiBase defaults to "https://api.cloudflare.com/client/v4"; tests pass a loopback base
// as a constructor argument, never through the environment.
// readPullConfig returns { accountId, databaseId, bucket, token };
// never log or serialize this object. It validates env against the strict config reader
// before any network call.
```

- [ ] **Step 1 (agent): Revalidate the endpoint schemas without credentials.** Re-read the D1 export, R2 List Objects and Get Object API reference pages linked above. Record the URLs and any drift in envelopes, status codes, ETag quoting or permissions; stop and ask on drift. Do not add Wrangler, `cf`, an SDK or the `/raw` path.
- [ ] **Step 2 (owner): Confirm the token and availability gates.** Q6's transport is decided; the owner confirms before live use:
  1. The token's exact permissions and resources from the Q6 decision above, created only by the owner, stored only in the home-box private environment file.
  2. Acceptance that the export blocks other D1 requests while it runs, including at the proposed **03:15 nightly cron**, with the cron timezone recorded (fixtures use UTC), a **strictly under 10-second** blocking threshold and Step 10's measurement procedure. Longer blocking stops for an owner scheduling decision.
- [ ] **Step 3 (agent): Prepare genuine fixtures and failing tests.** Keep all disposable probes under `/tmp`.
  1. Build plain-ESM `test/helpers/d1-export.mjs` using phase 2's installed Miniflare and Drizzle D1 migration pattern. Apply the real migrations to a fresh local D1. Seed valid `experiences`/`experience_translations` and `posts`/`post_tags` pairs, their required tag, a valid media key and a string containing a newline. Seed an AUTOINCREMENT table so `sqlite_sequence` has data; read real tracking hashes/timestamps.
  2. Recheck the installed Miniflare `dist/src/workers/d1/{database,entry}.worker.js` exporter contract, or inspect the same pinned source under `/tmp`. Call `db.prepare("PRAGMA miniflare_d1_export(?,?,?);").bind(0, 0).raw()`; take its first row (the SQL-line array) and join with `"\n"`. The special interceptor accepts these two parameters for all tables despite the three placeholders. Use this actual `dumpSql` output, the same exporter as `wrangler d1 export --local`; never hand-serialize rows or substitute “migrated synthetic SQL.”
  3. Assert the dump contains `__drizzle_migrations`, `sqlite_sequence` data and newline encoding using `replace(...,char(10))`, and contains no `_cf_*` table definitions or inserts. Assert the child INSERTs precede their parent CREATEs, so the foreign-key regression is genuine. Also assert the imported `sqlite_schema` has no `_cf_*` tables. Retain newline, relationship and sequence-value round-trip assertions, not just SQL text checks.
  4. Build `test/helpers/pull-prod.mjs`: `fixture()` allocates `/tmp` directories, a loopback `node:http` server, an empty request log, fixed source identity and this genuine dump. Emulate the D1 export envelopes (202 active, then 200 complete with a loopback `signed_url`), the SQL download, paginated REST List Objects envelopes (`result`, `result_info.cursor`, `is_truncated`) and Get Object raw bodies with a quoted `ETag` header. Use the real `createPullApi` with a fake token and the loopback `apiBase`. The request log records method, path, query and whether an `Authorization` header was present, never its value. `f.pull(day, keep=7)` calls `runPull` at 03:15 UTC in December 2026; `f.names()` lists backup-root entries or returns `[]`; `f.failExport()` returns an error envelope. Register Vitest `afterEach` cleanup for the server, Miniflare and files.
  5. Start with these tests, importing Vitest, filesystem helpers, `fixture` and the absent production module. Retain a success-expecting full-dump import regression: once a minimal importer exists, run it before Step 7's foreign-key fix and capture the missing-parent-table failure, then require green after the fix. Missing-module failures alone do not prove C1.

```ts
test("publishes backup-compatible layout and manifest", async () => {
  const f = await fixture();
  const r = await f.pull(19);
  expect(r.name).toBe("2026-12-19T031500Z");
  expect((await readdir(r.path)).sort()).toEqual([
    "manifest.json",
    "portfolio.db",
    "uploads",
  ]);
  expect(listSnapshots(f.backupDir)).toEqual([
    { name: r.name, dbBytes: expect.any(Number), uploads: 1 },
  ]);
});
test("failed export publishes nothing and never rotates", async () => {
  const f = await fixture();
  await f.pull(18);
  f.failExport();
  await expect(f.pull(19, 1)).rejects.toThrow();
  expect(await f.names()).toEqual(["2026-12-18T031500Z"]);
});
```

- [ ] **Step 4 (agent): Run** `pnpm vitest run test/scripts/pull-prod.test.ts`. Expect failure because the production module/export does not exist. Add retained cases from the matrix below before implementing each behavior. A fake must only supply responses and observe filesystem state; it must not implement the snapshot algorithm itself.

| Case                          | Required assertion                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atomic visibility             | Hold the last media response open. Only the previous snapshot is listed; the new database stays under `.partial-<NAME>`. Release it and require one complete directory, no partial, then retention.                                                                                                                                             |
| Incremental reuse             | Fetch only a new key on the second run. Assert reused files share `stat.dev` and `stat.ino`. Unlink the older snapshot and require the newer bytes to survive.                                                                                                                                                                                  |
| ETag forms                    | List JSON ETags unquoted (including a multipart form such as `0123456789abcdef-3`) and return them quoted in the Get `ETag` header. Store the listed string exactly; strip only one pair of surrounding quotes from the header; reject a mismatch or a weak/unquoted header.                                                                    |
| Changed or missing media      | Download again for changed ETag/size, absent metadata, missing file or wrong local size. Do not trust a local-backup or different account/database/bucket manifest.                                                                                                                                                                             |
| Copy fallback                 | Inject `EXDEV`, `EPERM` or `EOPNOTSUPP` on hardlink. Require an exact copy without opening an existing snapshot for writing.                                                                                                                                                                                                                    |
| Failure safety                | Export failure/timeout, malformed SQL, invalid database, page-two failure, interrupted download, size/ETag mismatch, missing object or a non-200 status removes only the current partial and preserves old snapshots.                                                                                                                           |
| Pagination and input safety   | Accept an empty bucket and every valid page. Reject repeated cursors, duplicate keys, malformed fields, traversal, absolute paths, unexpected keys and symlinks.                                                                                                                                                                                |
| Rotation and collision        | Retain seven newest distinct days from nine dates and only the newest snapshot per day. Preserve foreign names/young partials; apply existing stale-partial rules. Reject invalid keep before I/O and collisions/concurrent pulls without deletion. Release only this invocation's lock.                                                        |
| Account and secret boundaries | Reject missing/empty/mismatched ids, ambiguous/commented config decoys and a mismatched present `CLOUDFLARE_ACCOUNT_ID` before networking. Reject a missing `CF_PULL_TOKEN`. The signed-URL request has no `Authorization` header. Never use deploy credentials or echo tokens, SQL, authorization headers, signed URLs or raw response bodies. |

- [ ] **Step 5 (agent): Implement the D1 export adapter.**
  1. Reuse strict literal config parsing/account comparison behind `cf-preflight.mjs`, not executable Cloudflare configuration. `readPullConfig` requires `CF_ACCOUNT_ID` to equal top-level `accountId`, `CF_D1_DATABASE_ID` to equal DB's `id`, and `CF_R2_BUCKET` to equal `MEDIA: bindings.r2({name})`'s name, not its binding key. Extend `remote-config.mjs` with that `MEDIA` literal parsing (it does not exist yet), with the same strict/commented-decoy rejection rules and tests; retain phase-3 rejection cases. A present `CLOUDFLARE_ACCOUNT_ID`, even empty, must match exactly. Require `CF_PULL_TOKEN`; never fall back to `CLOUDFLARE_API_TOKEN`.
  2. POST only to `https://api.cloudflare.com/client/v4/accounts/<account>/d1/database/<database>/export` with bearer authentication and `{output_format:"polling", dump_options:{tables:[], no_schema:false, no_data:false}}`. Pass these explicit dump options on polling requests too, with `current_bookmark` from `result.at_bookmark`. Validate HTTP status, outer/inner success, active/complete/error shapes and bookmarks. Completion requires `result.status === "complete"`; the URL is `result.result.signed_url`. Reject unknown statuses, missing fields and exceeded limits. Revalidate the current schema; never guess around drift.
  3. Poll active exports every second, with 30-second request timeouts and a 30-minute total pull deadline; verify bounds against current guidance and owner data size. These safety timeouts do not waive the under-10-second availability gate. Cap SQL at 256 binary megabytes before materializing in memory. Overflow stops for a separately proved streaming/library design, never truncation. Fetch the HTTPS signed URL separately without authentication (`redirect: "error"`); never forward bearer headers or log SQL, URLs or export messages. Return the complete SQL through `api.exportSql()`; no hand-written test serializer substitutes for the genuine fixture.
- [ ] **Step 6 (agent): Implement R2 reads with `fetch`.** Node-only; nothing enters either application bundle.
  1. List with `GET {apiBase}/accounts/<account>/r2/buckets/<bucket>/objects?per_page=1000[&cursor=…]`, bearer token, 30-second request timeout. Validate HTTP 200, `success: true`, `result` as an array of `{ key: string, etag: string, size: non-negative integer }` and `result_info`. Continue while `result_info.is_truncated` is true; require a new non-empty cursor each page and reject repeated cursors or duplicate keys. Do not send `delimiter`; the bucket is flat.
  2. Get each needed object with `GET …/objects/<encodeURIComponent(key)>` (keys already match `MEDIA_KEY`, so no slash handling). Require HTTP 200, read `arrayBuffer()` and require `byteLength === size`. Require the `ETag` header to be a strong quoted value whose unquoted text equals the listed `etag` exactly; never treat ETags as hashes or split multipart suffixes. The REST API has no `If-Match`, so this post-read comparison is the version check; a mismatch fails the run.
  3. Send no `cf-r2-jurisdiction` header (phase 3 uses the default jurisdiction). Expose no put/delete operation. Keep `apiBase` a constructor argument for tests, never an environment override. The runtime works offline-from-npm: no `cf`, Miniflare or development dependencies.
- [ ] **Step 7 (agent): Implement snapshot construction.** Reuse backup behavior; never run migrations during a production pull.
  1. Import existing constants, naming, listing and `backupsToDelete`; validate `keep` with the existing rule on an empty list before I/O. Acquire an exclusive backup-root `.pull-prod.lock` directory. Release only this invocation's lock in `finally`, including rotation failure. Refuse concurrent pulls and existing final/partial names without deleting them. Never auto-steal a lock; document manual recovery after confirming no producer runs. Bound pulls below the one-hour stale-partial threshold; never overlap backup/restore/retention.
  2. Create `.partial-<NAME>` on the final directory's filesystem and open a **fresh** `portfolio.db` with libsql. Before `executeMultiple`, outside any transaction, execute **`PRAGMA foreign_keys=OFF`** on that same client and assert `PRAGMA foreign_keys` returns 0. Import the entire SQL dump with `executeMultiple`; do not split semicolons or copy D1 internal files. The dump's deferred-key pragma alone cannot handle child INSERTs before parent CREATEs.
  3. Require `PRAGMA integrity_check` to return `ok`, **`PRAGMA foreign_key_check` to return no rows**, and `__drizzle_migrations` to exist. Close the client after validation, also in failure cleanup, and require no external journal/WAL dependencies. Do not re-enable enforcement before the dump or migrate to repair it. Retain the full-dump fail-first test and an orphan-row negative case proving the post-import check is enforced.
  4. List R2 **after** D1 export. Enforce the flat `MEDIA_KEY` pattern and test parity with the source constant. Reject unknown keys rather than flattening/omitting them. Choose the newest completed snapshot with matching source identity. Keep the four backup manifest fields and add optional `source` and `media: [{key, etag, size}]`, with the exact listed (unquoted) ETag; add no other top-level files. Old manifests remain readable. Without trusted metadata, download again.
  5. Reuse only regular, nonsymlink files with matching key, exact ETag string, listed size and local size. Hardlink into new uploads, with copy fallback for the named filesystem errors; never modify reused bytes or link live `DATA_DIR`. Test inode equality for hardlinks and byte equality for fallback copies. Include only current listed objects; never delete R2 or previous files.
  6. Verify all pages/downloads, write the manifest last, remove transport artifacts, then rename once to `<NAME>`. On caught failure remove only this invocation's partial and never rotate. A forced kill can leave an unlisted partial/lock, never a published partial snapshot. Rename promises atomic visibility, not power-loss durability. After publication apply existing retention; pruning failure reports the published name plus nonzero status without deleting the new snapshot or claiming success.

- [ ] **Step 8 (agent): Wire and verify.** Add `pull:prod` = `node scripts/pull-prod.mjs`, with no automatic migration, deploy, restore or cron execution. Success logs `pull-prod: <NAME> written; removed …`; failures print a redacted stage/reason and exit 1. Copy both scripts, `backup.mjs`, the needed config reader and public `cloudflare.config.ts` text into the runtime image; never execute/import the TypeScript config or copy secrets. Test that importing either pull module performs no I/O. Extend image smoke checks for script availability, production-only dependencies and credential-free imports; keep startup unchanged. Run focused pull and backup tests, image smoke, and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`.
- [ ] **Step 9 (agent): Commit** only after local gates pass: `git commit -m "feat(backup): pull production into atomic incremental snapshots"`. Record owner proof as pending until Task 4.3 configures the candidate image.
- [ ] **Step 10 (owner, deferred until Task 4.3 Step 8): Close live Q6.** Privately run `docker compose exec -T app node scripts/pull-prod.mjs` twice against phase-3 data with the dedicated token; never paste credentials or log in through an agent session.
  1. First prove R2 scope: run with the bucket-scoped **Workers R2 Storage Bucket Item Read** token. If list/get return an authorization error, the owner edits the token to account-wide **Workers R2 Storage Read** (the accepted fallback) and records that; any other failure stops.
  2. Measure D1 blocking during each export with a concurrent harmless read-only probe (for example repeated `GET /healthz` plus a public page that reads D1) and monotonic timestamps. Record probe delay and the interval from export start to the first successful post-completion read as a conservative upper bound on blocked time, separately from SQL/media download time. Require this window to be **under 10 seconds on each run**; otherwise stop and ask about scheduling. Keep the 03:15 cron disabled until phase 5 even after passing.
  3. Verify completion, tracking presence, every object page, byte counts, exact ETag preservation, second-run reuse and unchanged home-box live data. Share only pass/fail, measured block windows, durations, counts, the R2 permission actually used and script version, never SQL or signed URLs. Any failed assumption blocks phase acceptance.

---

### Task 4.2: Restore a pulled snapshot and prove migration no-op

Parent Task 4.2 preserves the existing restore path, not a new Cloudflare-specific restore command.

**Files:** Modify `scripts/restore-drill.sh`; create `test/scripts/pull-prod-restore.test.ts`, `test/helpers/pulled-snapshot.mjs`; reuse phase 2's proven `test/helpers/d1.ts` setup pattern, Task 4.1's `test/helpers/d1-export.mjs` and its plain-ESM fake export server. The command-line fixture generator must run directly with Node and explicit JavaScript imports, not require Vitest or TypeScript resolution. Keep `scripts/migrate.mjs` and production restore semantics unchanged.

**Interfaces:** Preserve `bash scripts/restore-drill.sh [image]`. Add grammar `[image] [--snapshot <absolute-directory>]`, requiring an explicit image before `--snapshot`; reject missing values, unknown flags and extra arguments before Docker work. Parse arguments before assigning today's image/keep-image variables. It copies the selected snapshot into the drill's isolated backup volume, never mounts a writable source or real `/data`; the no-argument drill remains intact. The fixture generator accepts a `/tmp` output root and prints only the path of its genuine-export snapshot containing synthetic fixture data.

- [ ] **Step 1 (agent): Write the integration regression** using real libsql clients and a child process, with cleanup in `finally` and a realistic timeout. Define `d1Fixture()` in the new helper by reusing Task 4.1's **actual Miniflare export** of the real migrations and seeded relationship/newline/AUTOINCREMENT data. Do not construct SQL from schema/rows by hand or fabricate tracking. Feed the dump through the fake HTTP adapter and real `runPull`. Return `dataDir`, `backupDir`, `snapshot`, `tracking`, and `readTracking(dir)`, `readSchema(dir)`, `readTagCount(dir)` helpers that open/close libsql on each call. Assert relationship rows, newline bytes, sequence values and media bytes as well as this no-op test:

```ts
test("pulled D1 tracking restores and Node migration is a no-op", async () => {
  const f = await d1Fixture();
  await runRestore({
    dataDir: f.dataDir,
    backupDir: f.backupDir,
    name: f.snapshot.name,
  });
  const schemaBefore = await f.readSchema(f.dataDir);
  expect(await f.readTracking(f.dataDir)).toEqual(f.tracking);
  const r = await promisify(execFile)(
    process.execPath,
    ["scripts/migrate.mjs"],
    { env: { ...process.env, DATA_DIR: f.dataDir } },
  );
  expect(r.stdout).toContain("portfolio.db is up to date");
  expect(await f.readTracking(f.dataDir)).toEqual(f.tracking);
  expect(await f.readSchema(f.dataDir)).toEqual(schemaBefore);
  expect(await f.readTagCount(f.dataDir)).toBe(1);
}, 30_000);
```

- [ ] **Step 2 (agent): Add negative controls, not a substitute fail-first.** Omitting tracking is a **negative control**, not the genuine regression red run. Produce that variant with the real exporter by filtering out tracking via its table-selection parameters, not a hand serializer; require rejection or a failed tracking assertion. Add corrupted/truncated SQL and orphan-row controls. The genuine fail-first is Task 4.1's **full dump with translation rows**, which fails on missing parent tables before `foreign_keys=OFF` and succeeds after the fix. Compare ordered `hash, created_at` with local D1 and libsql's `createTestDb()`; require unchanged schema, application rows and media bytes after restore/migration. Never skip import failures. If Miniflare cannot start on macOS, run this mandatory proof in Linux Docker; CI must not skip it.
- [ ] **Step 3 (agent): Extend the drill.** Preserve the existing local-backup/refusal/moved-aside cycle, then add a second cycle for the pulled snapshot.
  1. Without a supplied snapshot, generate one under `/tmp` from Task 4.1's genuine Miniflare exporter using host development dependencies, never production-image tools. Validate/preserve the source `<NAME>` basename and select that explicit name, never `list | head`. Force the drill override to uid/gid 65532.
  2. Copy into an isolated named backup volume using a network-disabled one-off image container with `"$source:/pull-source:ro"` and `"$backup_volume:/backups"`. Use root only for copying/chown. Run `set -eu; mkdir "/backups/$1"; cp -a /pull-source/. "/backups/$1/"; chown -R 65532:65532 "/backups/$1"; chmod -R u+rwX "/backups/$1"` via `sh -c`, passing the validated name positionally. Existing targets must fail, never merge/overwrite; no real volume name may enter the command. Never mount a writable source or real `/data`.
  3. Before mutation, use image libsql with a read-only source mount to capture ordered per-application-table counts, tracking hashes/timestamps and media key/byte expectations into private `"$work/expected.json"`, not stdout. Compare with the same procedure after restore, so a real snapshot needs no hardcoded tag count or extra file.
  4. Mutate drill data, stop only the drill service, run its existing Compose `backup.mjs restore <NAME>`, restart and compare expected state and unchanged tracking. Prove later data is moved aside. Never label a local-backup SQLite copy as a pull. For owner-supplied snapshots, preserve the source and log only counts/booleans. Emit a separate `restore-drill: OK (…)` for the pulled cycle; both cycles must pass before exit 0.
- [ ] **Step 4 (agent): Run** focused restore/pull/backup tests, `bash scripts/restore-drill.sh` and `bash scripts/image-smoke.sh` against disposable resources. Require `restore-drill: OK (…)` and exit 0 for both cycles. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. **Commit** `git commit -m "test(backup): prove pulled snapshots restore without remigration"`.
- [ ] **Step 5 (owner, deferred until Task 4.3 Step 8 and two successful live pulls): Perform home-box acceptance privately.** Run `bash scripts/restore-drill.sh <image> --snapshot <absolute-pulled-snapshot-directory>` on the home box first. Then schedule an explicit real restore, preserving local staging work with a separate pre-restore backup outside the shared rotation pool. Use operations' existing sequence: list/select snapshot, `docker compose stop app`, `docker compose run --rm --no-deps app node scripts/backup.mjs restore <NAME>`, then `docker compose up -d` and health checks. Confirm `/healthz`, `/en`, admin content and `/media/<known-key>`, plus exact ordered migration hashes/timestamps. This is owner-authorized downtime, never an agent action. Log date/name/results privately and record status in the runbook's drill table. No automatic restore is added.

---

### Task 4.3: Script environment, cron transition and operations documentation

This implements parent Task 4.3; the actual cron switch belongs to phase 5.

**Files:** Modify `.env.example`, `compose.yaml`, README.md and `docs/operations.md`; create `test/scripts/pull-prod-config.test.ts`. Keep `astro.config.mjs` unchanged because no application module reads these values.

**Interfaces:** Required pull settings are `CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`, `CF_R2_BUCKET`, `CF_PULL_TOKEN` and `BACKUP_DIR`. `BACKUP_KEEP` retains its default of seven days. Credentials are optional for normal application startup, required only when pulling. The first three are public identifiers; the token is a secret.

- [ ] **Step 1 (agent): Write a failing configuration contract test.** Import Node `readFileSync` and Vitest; implement the missing entries only after this fails:

```ts
test("pull settings reach scripts but never Astro runtime schema", () => {
  const names = [
    "CF_ACCOUNT_ID",
    "CF_D1_DATABASE_ID",
    "CF_R2_BUCKET",
    "CF_PULL_TOKEN",
  ];
  for (const name of names) {
    expect(readFileSync("compose.yaml", "utf8")).toContain(
      name + ": ${" + name + ":-}",
    );
    expect(readFileSync(".env.example", "utf8")).toContain(name);
    expect(readFileSync("README.md", "utf8")).toContain(name);
    expect(readFileSync("astro.config.mjs", "utf8")).not.toContain(name);
  }
});
```

- [ ] **Step 2 (agent): Run** `pnpm vitest run test/scripts/pull-prod-config.test.ts`. Expect failure because pull entries are absent. Add the four `${X:-}` Compose environment entries, so ordinary Node startup still needs none of them. Keep Dockerfile's existing `ENV BACKUP_DIR=/backups`; add no redundant Compose line or assertion. Document that Docker's backup destination is the mounted `/backups`; `HOST_BACKUP_DIR` chooses the host second-disk folder. For direct Node execution, document `BACKUP_DIR` as required and `node --env-file=<private-env-path> scripts/pull-prod.mjs`; Node does not load `.env` automatically. Do not add these settings to Worker secrets, `.dev.vars`, deploy CI or `astro:env`.
- [ ] **Step 3 (agent): Explain the security tradeoff.** README's existing table covers app variables, so add a separate script/backup table with all names/defaults, including existing backup settings. `.env.example` contains empty commented placeholders only. The owner creates a private mode-0600 environment file, handles Compose interpolation safely, and never pastes secret values into commands or shares `docker compose config` output. Compose must name script variables because `exec` inherits only the container's configured environment; the owner alone recreates the real service to apply them. Note that container processes can access the token; its account-wide D1 Edit permission is a real write-capability risk despite read-only script behavior. Never describe it as a read-only token. State that the pull adds no dependency and nothing to Worker bundles.
- [ ] **Step 4 (agent): Document the three cron states** beside today's backup instructions in README, Compose comments and operations. Phase 4 adds the following **disabled example**, not an installed job:

```cron
# Enable only at phase-5 cutover, replacing the backup.mjs line, never alongside it.
# 15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/pull-prod.mjs >> "$HOME/portfolio-pull.log" 2>&1
```

Before cutover, and during home-box fallback, retain the existing `backup.mjs` cron. At phase-5 cutover/fail-back, the owner replaces that line with the uncommented pull line. To switch back, stop any active producer before changing cron. Shared rotation means pre-cutover experiments can evict authoritative local backups; archive those separately first, obtain owner approval for manual pulls into the shared root, and never promise that adding credentials activates scheduling.

- [ ] **Step 5 (agent): Complete operations.** Include the exact token permissions and resources (including which R2 read permission Step 10 proved), creation/rotation/revocation ownership, Q6 evidence, explicit acceptance of export blocking at 03:15 in the documented cron timezone, both measured block windows and the under-10-second stop gate, first pull and incremental verification, second-disk permissions for uid/gid 65532, bounded timeouts and safe log checks. Explain same-day retention, manifest additions/backward compatibility, disk usage/copy fallback, and that hardlinked snapshots are immutable: `chown` or `chmod` on one file affects every snapshot sharing its inode, not just its bytes. Rotation safely unlinks names; existing restore uses `cpSync`, so restored data is independent. Never edit or change ownership/modes of published snapshots in place. Describe stale partial cleanup, owner-only stale-lock removal after confirming no producer is running, collision retry in a later second, and pruning failures after publication. A D1 export and a later R2 listing are not a distributed transaction; immutable/add-only media supports references, but external object deletion or replacement can fail the run. Freeze edits for phase-5 push/pull comparisons. Preserve the current restore and pre-restore recovery runbook; reference Task 4.2's drill and owner pre-merge testing. Do not claim cutover, failover tooling or an active pull cron.
- [ ] **Step 6 (agent): Verify configuration separately from prose.** Use a fake environment and isolated Compose project to inspect resolved variable names/defaults, never the owner's `.env`; run image smoke because Compose changed. Run the config test, `pnpm dlx prettier@3 --check README.md docs/operations.md`, let Biome own Compose formatting, and inspect `.env.example` directly because Prettier has no dotenv parser, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. Commit executable configuration/test changes separately as `git commit -m "chore(backup): pass script-only pull settings to the home box"`. Commit docs/comments/examples separately as `git commit -m "docs: document production pulls and the cutover cron switch"`.

- [ ] **Step 7 (agent): Run the full final gate before owner handoff.** Run `pnpm build` then `node scripts/check-bundle.mjs node`, `pnpm build:cf` then `node scripts/check-bundle.mjs cloudflare`, `pnpm e2e:docker`, and `E2E_TARGET=cloudflare pnpm e2e:docker`. Require all exits 0, no existing Cloudflare spec skipped and no CI D1 proof skipped; record actual counts and bundle sizes. Re-run image smoke, both drill cycles and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` after any correction.
- [ ] **Step 8 (owner, before merge): Configure and accept the candidate on the home box.** In a private session, populate the script-only settings, back up current authoritative home-box data to a separate rotation pool, and build/test the approved PR branch before merge using phase 3's runbook. Only the owner recreates the real service to pass new Compose variables. Keep backup cron unchanged and prevent overlapping producers. Complete deferred Task 4.1 Step 10 (two pulls), then Task 4.2 Step 5 (isolated drill, then explicitly approved real restore). Share statuses only. If not completed, report outstanding acceptance; never mark this phase done or enable pull cron.

## Phase done when

- Q6 has owner-run evidence for the D1 export and REST R2 reads, the exact token permissions/resources (bucket-scoped or the accepted account-wide R2 read) documented, and no other escalation. The account-wide D1 Edit and 03:15 blocking are explicitly approved. Both live block windows are under 10 seconds, or the phase stops for an owner decision.
- Fake-server tests prove backup layout/name, hidden construction, cleanup, hardlink inode reuse, listed-versus-header ETag checks (including multipart forms) and daily rotation. The genuine Miniflare full dump records the missing-parent-table fail-first and passes with enforcement disabled before import and zero foreign-key violations afterward. Restore and real libsql migration change no schema, tracking or application data. Record actual counts, versions and commands.
- `pnpm check`, both fresh builds/bundle checks, `pnpm e2e:docker`, `E2E_TARGET=cloudflare pnpm e2e:docker`, image smoke and the extended restore drill all exit 0. Docker stopped is a failure to fix. Verify a production-only, non-root image can import/run the script with no development tooling or runtime installs.
- `package.json` dependencies and `pnpm-lock.yaml` are unchanged; neither application bundle contains pull code.
- The PR body raises the phase index's stale “owner steps only in phases 3 and 5” wording for the owner; this phase does not silently edit the index.
- The owner has privately verified two live pulls and a home-box pulled-snapshot restore; record status, not production data. Any pending owner step is explicitly outstanding, not a completed phase. Cron remains backup-only until phase 5; credentials alone never replace staging data.
- Title the PR `YYYY.MM.DD - Pull Production Snapshots`; include Summary / Evidence / Merge Danger and state departures or unverified owner work. **Merge Danger:** merging deploys through phase 3; this adds no schema/domain change, but export temporarily blocks D1 queries, credentials enter the home-box container, rotation can remove older snapshots, and an explicit restore replaces staging data with sensitive production data. Code/configuration changes are reversible; deleted snapshots and overwritten staging work are not recovered by a code revert.
