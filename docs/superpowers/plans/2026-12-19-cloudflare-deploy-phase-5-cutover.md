# Cloudflare Deploy Phase 5: Cutover and Fallback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the production hostname and authoritative home-box data to Cloudflare, with repeatable fail-back and a rehearsed home-box fallback.

**Usable result:** Production serves from Workers/D1/R2, nightly pulls protect it off-platform, and an owner-operated tunnel can temporarily serve the home box.

**Architecture:** Assume phases 1–4 merged and accepted. Reuse their strict configuration/account reader, `cf` runner, `recordBookmark`, S3 client and snapshot/restore machinery. `push:cf` replaces D1 application rows, preserves migration tracking, and only creates missing R2 objects. Domain attachment ships through the existing deploy-after-Quality workflow, never an agent dashboard change.

**Tech Stack:** Node 24, libsql 0.18, Drizzle 0.45.4, `cf` 1.2, Cloudflare config 1.3, phase 4's AWS S3 SDK, Vitest 5, Miniflare/workerd, Docker Compose and cloudflared. Recheck merged versions before implementation.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md`, §§8, 10–11.

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`.

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md`, Tasks 5.1–5.3 and shared contracts. The parent wins on conflict; report contradictions rather than silently revising it.

**Revision notes:** Planning inspected repository sources and cached pinned tooling/OpenAPI/S3 documentation without Cloudflare or DNS calls. A `/tmp/portfolio-phase5-proof/probe.mjs` libsql experiment verified all migrations, dependency ordering and literal byte round trips. Remote limits, tunnel routing and real push/pull acceptance remain execution gates, not completed proofs.

**Pre-implementation revision (2026-12-21, against `origin/master` `e635a82`). Where a task below disagrees, this block wins.**

- **Hostname is undecided (owner).** This phase ships everything except the hostname. `cloudflare.config.ts` and `build:cf:prod` keep serving workers.dev. The cutover becomes a small follow-up PR that edits those two files; merging this phase's PR does not cut over. `SITE_URL` keeps its shape (`bindings.text(process.env.SITE_URL ?? …)`): its only source is `build:cf:prod`, so Task 5.2's `SITE_URL` literal and its regex test are dropped.
- **Preflight enforces a whole cutover.** `readProductionOrigin` accepts a custom hostname only when `cloudflare.config.ts` lists exactly that host in `domains` and sets `workersDev: false` and `previewUrls: false`. A declared domain with a workers.dev origin also fails. A half-edited cutover therefore cannot deploy.
- **Phase 4 shipped REST with one bearer token, not an S3 SDK.** The owner chose the S3 API signed with `aws4fetch` (dev dependency) for the push. R2 documents `PutObject` with `If-None-Match: *` as atomic; the REST upload (`cf r2 objects put`, the `cloudflare` SDK) documents no conditional header. The client is `scripts/r2-s3.mjs`; keys are `CF_PUSH_R2_ACCESS_KEY_ID` / `CF_PUSH_R2_SECRET_ACCESS_KEY`. Read "SDK" as this client throughout.
- **Values the export cannot carry are refused (owner).** D1's export writes a raw NUL (the import then stops) and rounds integers beyond 2^53 ([measurements](https://github.com/curlewlabs-com/d1-copy), reproduced locally on Miniflare). `push:cf` refuses them before the bookmark, naming table and column only. The encoder still handles both. The round-trip test covers neither.
- **Contact form rejects NUL (owner), Task 5.0.** One public message holding a NUL would break every later `pull:prod`.
- **Miniflare's exporter also merges a literal backslash-n with real newlines** in the same value; remote D1 is reported fixed. The round-trip fixture avoids that pair and the real comparator run covers it.
- **Statement caps.** 32 KiB per statement would refuse an ordinary long post (`bodyMd` plus `bodyHtml`). Batches still pack to 48 KiB and 50 statements, but one larger statement may travel alone up to phase 3's limits: 100,000 bytes of SQL (documented) and 120,000 bytes of JSON (`MAX_ARG_STRLEN`). Larger rows are refused, never split.
- **Limits, from [D1 limits](https://developers.cloudflare.com/d1/platform/limits/):** 100 KB statement, 2 MB row, 30 s for a whole batch call, 10 restores per 10 minutes, Time Travel 30 days on Workers Paid (the account's plan). Every "7-day Free" below reads 30 days.
- **Table inventory** comes from `schema.ts`, as `migrate-d1.mjs` already imports it, so a new table cannot be forgotten.
- `createRemoteD1`, `runCf` and `recordBookmark` are already exported: no `cf-runner.mjs`. `cf d1 raw` 1.2.0 still has no file or stdin input.

**Carried from the phase 3 revision (2026-12-19), to settle when this phase is verified:** phase 3 bakes the production `SITE_URL` in at build time through `build:cf:prod` in `package.json`, not through a literal in `cloudflare.config.ts`. `cf-preflight.mjs` accepts only a workers.dev origin. The cutover must change the origin in `build:cf:prod`, widen the preflight pattern to the approved hostname, and rewrite this phase's `SITE_URL` interface and test (Task 5.2) to match.

**Branch:** `YYYYMMDD-cf-cutover` (`date +%Y%m%d`), from `master` after phase 4 merges. Use one phase PR; the required post-merge planning cleanup is a separate chore PR.

**Execution order:** Complete Task 5.1 offline work, Task 5.2 Steps 1, 2 and 8 configuration, full pre-merge testing and rollback preparation, then Task 5.3 Steps 1, 2, 3 and 9 tunnel setup and runbook preparation. Commit all candidate code/docs and finish both full Docker suites, image smoke and owner isolated-copy testing at 4322 before the Task 5.2 Step 3 freeze. Task 5.2 Steps 3–7 cover fenced transfer/merge; of those pre-merge test gates, only the final live-vs-pushed comparison remains inside the window. Task 5.3 Steps 4–8 drill and evidence follow cutover; Step 10 cleanup follows acceptance. This ordering keeps the domain and tunnel code in the same phase PR without requiring an uncommitted production candidate.

## Global Constraints

- Re-read AGENTS.md, playbooks, operations, governing plans and merged artifacts first. Verify current `origin/master` in a disposable `/tmp` worktree before coding; commit any pre-implementation plan revision separately. No hand-edited migrations, new application variables, runtime platform branch or password changes belong here.
- **Agent:** implements code, synthetic fixtures, offline tests and value-free instructions. **Owner:** handles every login, secret, Cloudflare/DNS request, production dump, home-box operation, browser check, merge and cron change. Never expose production SQL, contact details, sessions, credentials, signed URLs or raw transport errors to an agent or PR.
- The agent never stops, recreates, restores or otherwise touches the live `portfolio` container on 4321. Agent servers use 4322, end-to-end tests use 4399 and Playwright Chromium. Only the owner operates the real home box, including tunnel access to its port 4321.
- Preserve both builds, bundle checks, complete test suites, Docker startup and backup/list/restore. Keep `__drizzle_migrations` untouched; never introduce `d1_migrations`, change phase 3's string-only parameters or put `cf`/workerd into the production image.
- `push:cf` is dry-run by default. Exactly `--apply` enables writes; optionally accept explicit `--dry-run`, but reject combined, repeated and unknown flags. A dry-run may read remote state but never records a bookmark, changes files, runs migrations, uploads objects or changes remote data/configuration.
- An apply requires owner-confirmed sole authority, frozen home data and a fully fenced Worker. Block **all** application traffic on every alias, not just admin edits: contact posts and session/throttle updates also write. A zone rule does not fence `*.workers.dev` or version preview URLs: the owner disables both on the live Worker through dashboard/`cf` before the final pull and verifies every alias refuses requests. This briefly drifts from pre-merge config until the merge deploy reconciles it. Pause `CF_DEPLOY_ENABLED`, drain active/pending Deploy and outstanding master Quality runs, prohibit concurrent merges/laptop deploys, and pause overlapping backup/pull/restore jobs. GitHub concurrency does not lock this script.
- Require `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` after each task; create `tmp/` first and read `EXIT=0` before any commit. Throwaway proofs stay under `/tmp`. Commit code per task and docs separately; never push, open a PR or merge without approval.

**Terms:** WAL means write-ahead log; UUID means universally unique identifier; TTL means time to live; MIME means Multipurpose Internet Mail Extensions, identifying media types; CR/LF means carriage return/line feed; MiB means 1,048,576 bytes. CF means Cloudflare. D1 is its SQL database and R2 its object store. SQL means Structured Query Language; FK means foreign key; BLOB means binary large object; int64 means signed 64-bit integer. CLI means command-line interface; API means application programming interface; SDK means software development kit; AWS S3 means Amazon Web Services Simple Storage Service, whose interface R2 supports. JSON means JavaScript Object Notation; UTF-8 is the Unicode text encoding. DNS means Domain Name System; TLS means Transport Layer Security; URL means Uniform Resource Locator; HTTP means Hypertext Transfer Protocol. CI means continuous integration; PR means pull request; SHA means Secure Hash Algorithm, here a Git revision identifier; TOTP means time-based one-time password. UTC means Coordinated Universal Time; uid/gid identify operating-system users/groups. ESM means ECMAScript modules; JSDoc supplies types in JavaScript. KiB means 1,024 bytes; an ETag is an opaque object-version identifier, not a checksum.

## Verified facts this phase relies on

- Today's branch is a planning baseline: `cloudflare.config.ts` and phases 1–4's scripts do not yet exist here. Their merged interfaces, not pre-seam paths, are assumed. Phase 3 leaves `remote-config.mjs`, `remote-d1.mjs`, `cf-preflight.mjs`, `d1-bookmark.mjs` and `deploy.yml`; phase 4 leaves `pull-prod.mjs`, `pull-prod-api.mjs`, the production S3 dependency and backup-compatible snapshots.
- All three current `drizzle/*.sql` files applied successfully to in-memory libsql in the scratch proof. They create **22 application tables**, with no BLOB columns. FK edges are acyclic. Schema types are text/integer; timestamps are stored integers, not JavaScript dates. SQL creation order is not dependency order.
- One valid parent-first order is: `admin_sessions`, `admin_totp_state`, `contact_messages`, `experiences`, `login_attempts`, `posts`, `profile`, `projects`, `resume`, `skill_groups`, `tags`, then `experience_translations`, `post_tags`, `post_translations`, `profile_translations`, `project_images`, `project_tags`, `project_translations`, `resume_translations`, `skill_group_translations`, `skills`, `tag_translations`. Reverse it for deletes. Auth, TOTP, throttle and inbox tables are application data too.
- The scratch proof preserved NULL, empty text, apostrophes, injected SQL-looking text, line breaks, Vietnamese/emoji, signed int64 endpoints and BLOB bytes using SQL literals. **Direct libsql text reads truncated at an embedded zero byte.** Reading `hex(CAST(value AS BLOB))` verified intact stored bytes, including text after that byte. Never trust a direct text read for lossless copying.
- Cached `cf@1.2.0` command source accepts `d1 raw <UUID> --batch <JSON>` with `{sql, params}` objects and string-only parameters. Its raw builder/handler exposes argv `--sql`, `--batch` and `--body`, not file/stdin input; recheck the merged version offline before choosing transport. Remote is the default: `raw`, `query` and bookmark commands have **no `--remote` flag**. Reuse phase 3's checked result handling, timeout and argument-array runner; do not use a shell or split SQL on semicolons.
- Cached OpenAPI `/tmp/cf-openapi.json` contains a real D1 `/import` endpoint with `init`, `ingest` and `poll` actions, permission `d1.write`, and blocking-import semantics. Its batch schema gives no numeric maximum. This proves existence, not operational limits or remote atomicity. Phase 3's successful atomic-batch acceptance is a prerequisite.
- Cached config 1.3 supports `worker.domains`, `worker.workersDev` and `worker.previewUrls`; it maps the last to `preview_urls`. Domains and alias settings apply on deployment. Cached phase-4 S3 documentation supports atomic `PutObject` with `If-None-Match: *`, including a 412 response for a racing create. R2 Object Read & Write keys can be bucket-scoped, but are not add-only credentials.
- `backup.mjs` exports naming/retention/restore helpers. Snapshots contain `portfolio.db`, `uploads/`, `manifest.json`; retention keeps one newest snapshot per retained UTC day. `migrate.mjs` always prints “is up to date” on success, so text alone cannot prove a migration no-op. The runtime image contains production dependencies only, not `cf`.
- A scratch copy of phase 1's planned `storage.ts` shape (current interfaces plus the moved `contentTypeOf` function) imported directly on Node 24.21.0, without flags. All seven extension/fallback cases passed. This verifies native erasable-TypeScript loading, not the future merged file.
- Sibling `yourtube`/`alf` Compose files provide existing non-root, read-only-mount and restart conventions, but no cloudflared service. A separate opt-in tunnel Compose file avoids loading or changing this repository's pinned live app service.

## Open questions closed in this phase

These are required acceptance proofs, not claims of live verification.

| Question                       | Decision and proof                                                                            | Failure action                           |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Literal SQL or D1 import?      | Prefer literals through the existing runner; prove types and bounds.                          | Review import; ask before switching.     |
| Which D1 limits apply?         | Record official limits and owner disposable probes in Task 5.1.                               | Stop before any production write.        |
| How is add-only enforced?      | Conditional S3 puts, with a racing-create test.                                               | Never use unconditional puts.            |
| Which tunnel hostname?         | Reuse the production hostname after detaching the Worker.                                     | Stop if routing/TLS cannot be proved.    |
| Keep alternate aliases public? | Owner disables live workers.dev and version previews before copying; merge reconciles config. | Stop if any alias still serves requests. |

**Transport choice:** Use typed SQL literals with `params: []`; do not weaken the string-only adapter. This reuses tested account/auth/bookmark behavior and avoids introducing an upload/poll/credential path for small data. Prefer one atomic request when the whole replacement fits proved bounds; otherwise use explicit ordered batches under the complete maintenance fence. There is no cross-request transaction. Oversized rows, unproved sequence support or missing atomicity stop the push. The real import endpoint is a possible **owner-approved redesign**, not an automatic fallback: prove data-only import, migration preservation, FK/sequence behavior, blocking, limits and D1 Edit authorization first. Never import a full schema dump over production or quietly broaden permissions.

**Reported to owner (PR body):** Leave the parent and phase index untouched. Report these slips and departures explicitly; neither slip blocks cutover awaiting a clarification.

1. Parent Task 5.2's `SITE_URL` “secret” wording is a slip: the shared contract and spec §5 require a plain var in `cloudflare.config.ts`, using `bindings.text`. Do not create/rotate a secret by that name.
2. The phase index says owner steps occur only in phases 3 and 5; they actually occur in phases 3, 4 and 5.
3. Adding **Zone > Workers Routes > Write**, scoped only to this zone, to the deploy token departs from phase 3/the parent's account-only permissions. Require explicit owner approval and a read-only scope check before the freeze.
4. Separate host-only `CF_PUSH_R2_ACCESS_KEY_ID` / `CF_PUSH_R2_SECRET_ACCESS_KEY` write credentials depart from the parent's personal-login-only push sketch. Report their bucket-scoped Object Read & Write capabilities, including overwrite/delete powers the script never uses.

## Review Focus

- **Schema mismatch or tracking modification** can make either target unbootable. Pin exact ordered migration comparison, table inventory and unchanged tracking tests.
- **Literal injection, int64 rounding or text truncation** can silently corrupt a wholesale replacement. Pin byte-oriented extraction, encoder execution and round-trip checksums.
- **Partial replacement or live writers** can lose inbox/auth/content rows. Pin bookmark-first ordering, limits, maintenance fencing, failure stops and recovery instructions.
- **A racing R2 upload overwrites an object** breaks immutable media assumptions. Pin conditional puts, exact bytes, content type and no delete interface.
- **Deploy reattaches the Worker during fallback** can split authority. Pin disabled/drained automation, one hostname owner, single cron producer and an end-to-end revert drill.

---

### Task 5.1: Repeatable, dry-run-first `push-to-cf`

Parent Task 5.1. Complete offline tests before any owner production command.

**Files:** Create `scripts/push-to-cf.mjs`, `scripts/push-to-cf-sql.mjs`, `scripts/compare-cf-data.mjs`, `test/scripts/push-to-cf.test.ts`, `test/scripts/push-to-cf-sql.test.ts`, `test/scripts/push-to-cf-roundtrip.test.ts` and `test/helpers/push-to-cf.mjs`. Modify `package.json`; reuse phase 3/4 helpers without changing their existing contracts. If the merged runner is private, extract its unchanged implementation to `scripts/cf-runner.mjs` and update its existing consumers/tests, rather than duplicating subprocess/account logic. Add host-only placeholders to `.env.example` and documentation separately. Do not copy the push tooling or write keys into Docker/Compose.

**Interfaces:** `push:cf` = `node scripts/push-to-cf.mjs`. Export import-safe, JSDoc-typed `runPush({dataDir, apply = false, config, run, s3, log})`, `sqlLiteral(cell: Cell)` and `buildReplacement(source)`; guard entrypoints with `import.meta.main`. `run` is phase 3's injected argument-array runner; `s3` is an explicit SDK client. Return counts, batch sizes, mode and the apply bookmark, never rows or credentials. The script reads `DATA_DIR/portfolio.db` plus `DATA_DIR/uploads`; `DATA_DIR` defaults to `./data`.

- [ ] **Step 1 (agent): Close the transport/limits gate in `/tmp`.** Inspect merged pinned CLI source, D1 raw/batch/import documentation and the actual SDK. Record the sources and current limits for SQL bytes, batch statements/request bytes, bound parameters, row/BLOB size, response size, execution duration and daily quota. Distinguish binding invocation limits from the CLI's remote HTTP API. Record D1's **100 KB SQL statement limit** and Linux **MAX_ARG_STRLEN = 128 KiB per argument** (including its terminator on the target 4 KiB-page host), plus macOS/Linux total argv/environment limits and phase 3's 10 MiB output buffer/120-second timeout. Prefer file/stdin input if the merged `cf d1 raw` supports it: verify pinned source/help and a synthetic local test first. Cached 1.2.0 does not; do not invent `--file`, `@file` or stdin support. Preserve the bounded argv path unless a supported shared-runner change is proved. No inferred “unlimited” batch and no unverified server maximum is acceptable.
  1. Begin with conservative **local caps**, not claimed D1 maxima: each statement is at most 32 KiB, and the **entire** serialized JSON argument is at most 48 KiB and 50 statements. Pack until either aggregate bound would be exceeded; maxima need not be reached together. Dry-run prints the actual total statement/batch counts and largest bytes for the frozen dataset. Lower these to satisfy documented/proved server and operating-system bounds. Reject even one oversized single-row statement before the bookmark, R2 upload or delete with a clear message such as “Row statement exceeds the effective SQL/transport byte limit; no writes performed.” Include byte count/limit and table, never row contents. Measure UTF-8 SQL and serialized JSON separately; never truncate or auto-split a value. Test a post row containing both `bodyMd` and `bodyHtml`: hex-encoding all text would roughly double their combined SQL size.
  2. Prove boundary packing, output bounds and timeout handling offline. Reuse phase 3's atomic-batch evidence; the owner must separately test actual chosen caps and `sqlite_sequence` DML on a disposable, identically migrated D1 before production. A failed-middle-statement batch must roll back. Record actual limits/results in Evidence; unavailable proof blocks apply.
  3. Prove runner reuse with a fake executable: actual spawning must remain `execFile("pnpm", ["exec", "cf", ...args])` with phase 3's account check, redaction, buffer and timeout behavior. Keep existing `createRemoteD1`/`recordBookmark` interfaces unchanged; only add a shared export if needed. Push always passes `params: []`; neither extraction nor tests may relax the adapter's string-only rule.
  4. SQL literals in CLI argv can expose private rows to local process inspection and D1 query observability. Require a trusted owner host/private session and owner acceptance of platform logging/retention before use. Redact subprocess errors and never log argv, SQL, SDK errors or row checksums publicly. If this exposure is unacceptable, stop and ask about the reviewed import redesign, not a second ad-hoc transport.

- [ ] **Step 2 (agent): Define the tagged cell input and write concrete failing encoder tests.** Step 6's extraction produces exactly this union; `sqlLiteral` accepts it, not untagged JavaScript/JSON values. Use actual SQLite execution, not escaping-string snapshots alone:

```ts
type Cell =
  | { type: "null" }
  | { type: "integer"; value: bigint }
  | { type: "real"; value: number }
  | { type: "text"; value: string }
  | { type: "blob"; hex: string };
```

```ts
import { createClient } from "@libsql/client";
import { expect, test } from "vitest";
import { sqlLiteral } from "../../scripts/push-to-cf-sql.mjs";

test("text is byte-exact and cannot become SQL", async () => {
  const db = createClient({ url: ":memory:" });
  const value = "O'Brien\n'); DROP TABLE proof;--\r\0Việt 🇻🇳";
  try {
    await db.execute("create table proof(v text)");
    await db.execute(
      `insert into proof values (${sqlLiteral({ type: "text", value })})`,
    );
    const result = await db.execute(
      "select hex(cast(v as blob)) as h from proof",
    );
    expect(result.rows[0].h).toBe(
      Buffer.from(value).toString("hex").toUpperCase(),
    );
  } finally {
    db.close();
  }
});
test("NULL and int64 never become quoted strings or rounded numbers", () => {
  expect(sqlLiteral({ type: "null" })).toBe("NULL");
  expect(sqlLiteral({ type: "integer", value: -9223372036854775808n })).toBe(
    "-9223372036854775808",
  );
  expect(sqlLiteral({ type: "integer", value: 9223372036854775807n })).toBe(
    "9223372036854775807",
  );
  expect(() =>
    sqlLiteral({ type: "integer", value: 9223372036854775808n }),
  ).toThrow();
  expect(() =>
    sqlLiteral({
      type: "integer",
      value: Number.MAX_SAFE_INTEGER + 1,
    } as never),
  ).toThrow();
  expect(() => sqlLiteral(undefined as never)).toThrow();
});
```

- [ ] **Step 3 (agent): Run** `pnpm vitest run test/scripts/push-to-cf-sql.test.ts`. Expected FAIL: module absent. Add tagged empty text/BLOB, quotes, backslashes, semicolons, CR/LF, NUL, Unicode, negative/zero bigint integers and int64 overflow. Assert ordinary text uses quoted literals with apostrophes doubled, and only NUL-containing text uses hex/cast or quoted segments joined with `char(0)`. Test finite REAL round trips, including fractions, plus rejection of non-finite REALs, unsafe integral number inputs, malformed tags/hex, untagged values, booleans and lone surrogates. Execute every accepted cell type against libsql and local D1, checking `typeof` and bytes. REAL/BLOB codec coverage is defensive; the current schema has neither. Extraction rejects unexpected stored REAL/BLOB or other schema/type drift pending review.

- [ ] **Step 4 (agent): Write failing orchestration tests.** Build the fixture first: two independently migrated libsql databases, frozen local uploads, fake `run` handling exact raw/bookmark command shapes, and a fake SDK `send` that handles only list/get/conditional-put commands. Execute incoming SQL batches in remote transactions; inject failures without implementing the push algorithm. Allocate/clean files under `/tmp`, disable credential discovery and network access, and record semantic events. Seed at least one real local upload absent from the fake remote bucket (`localOnlyMedia: 1`). `f.options` supplies the declared interface; `f.writes` records D1/R2 mutations, not reads or bookmarks.

```ts
import { expect, test } from "vitest";
import { runPush } from "../../scripts/push-to-cf.mjs";
import { pushFixture } from "../helpers/push-to-cf.mjs";

test("mismatch refuses before bookmark or any write", async () => {
  const f = await pushFixture({ migrationMismatch: true });
  await expect(runPush({ ...f.options, apply: true })).rejects.toThrow(
    "migration",
  );
  expect(f.events).not.toContain("bookmark");
  expect(f.writes).toEqual([]);
});
test("default dry-run reads a plan but writes nothing", async () => {
  const f = await pushFixture();
  const result = await runPush(f.options);
  expect(result.mode).toBe("dry-run");
  expect(f.events).not.toContain("bookmark");
  expect(f.writes).toEqual([]);
  expect(await f.localFilesUnchanged()).toBe(true);
});
test("apply bookmarks before uploads and replacement; rerun is idempotent", async () => {
  const f = await pushFixture({
    extraRemoteRows: true,
    existingRemoteMedia: true,
    localOnlyMedia: 1,
  });
  await runPush({ ...f.options, apply: true });
  expect(
    f.events.filter((e) => ["bookmark", "put", "d1-write"].includes(e))[0],
  ).toBe("bookmark");
  expect(await f.sameApplicationData()).toBe(true);
  expect(await f.trackingUnchanged()).toBe(true);
  const puts = f.putCount();
  expect(puts).toBeGreaterThan(0);
  await runPush({ ...f.options, apply: true });
  expect(f.putCount()).toBe(puts);
  expect(await f.sameApplicationData()).toBe(true);
});
```

- [ ] **Step 5 (agent): Run** `pnpm vitest run test/scripts/push-to-cf.test.ts`. Expected FAIL: push module absent. Add retained tests for failed/malformed bookmarks and batches; every flag refusal; absent/empty/mismatched account; missing database/uploads, symlinks, invalid keys and schema drift; all 22 tables including empty/source-only/remote-only rows; FK ordering; unchanged tracking/internal tables; sequence high-water marks; statement/JSON limits; dry-run filesystem and remote immutability; import side-effect freedom; failure stops with no later writes or automatic retries. Verify reports omit seeded private sentinel values.

- [ ] **Step 6 (agent): Implement lossless local reads and literals.** Never migrate the source.
  1. Require existing regular database/uploads paths and a frozen, owner-prepared consistent dataset. Read all source tables/tracking/sequence inside one read transaction; reject corrupt/orphaned data. Dry-run uses memory only, not `runBackup`, temporary snapshots or retention. Prove opening/closing the supported read path leaves source bytes and directory entries unchanged; if the client would create sidecars, use an owner-prepared closed snapshot rather than claiming read-only access to a live WAL database.
  2. Produce Step 2's `Cell` union by selecting `typeof(col)` for every cell. Select `CAST(col AS TEXT)` for integers inside SQLite, validate signed decimal int64 and convert directly to bigint, never through a JSON/JavaScript number (avoiding loss above 2^53). Select text/BLOB as `hex(CAST(col AS BLOB))`, strictly validate hex and UTF-8 before decoding text, preserving NUL and trailing bytes. Tag NULL explicitly; REAL maps to a finite number only for separately approved schemas. Reject current-schema REAL/BLOB drift. Enumerate/quote validated table/column identifiers with doubled double-quotes; never interpolate unchecked identifiers.
  3. Encode ordinary text as quoted `'...'` literals with each apostrophe doubled. Use `CAST(X'<validated UTF-8 hex>' AS TEXT)` or quoted segments concatenated with `char(0)` only for NUL-containing text; BLOB uses `X'<validated hex>'`. Encode NULL as `NULL`, bigint integers as validated base-10 int64 literals and approved REALs as finite round-trip decimal literals preserving REAL storage (including `.0` when needed); reject unsafe integral number inputs and malformed/out-of-range cells. Never hex-encode all text. Every statement has `params: []`; keep phase 3's string-only adapter tests unchanged.

- [ ] **Step 7 (agent): Implement preflight and replacement planning.** Reuse strict config parsing and account checks before every remote command; validate `CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`, `CF_R2_BUCKET` against config as phase 4 does. Compare exactly `select hash from __drizzle_migrations order by created_at` on both sides; additionally require matching journal timestamps and table/column/FK inventories. Missing/empty/unexpected tracking refuses. Never repair tracking.
  1. Build an explicit complete application-table inventory from the migrated schema and validate it against source/remote metadata. Exclude `__drizzle_migrations`, SQLite internals and D1 `_cf_*` internals; unknown application tables require replan, never omission. Derive a topological order from FKs, assert it covers all 22 current tables, and reject cycles pending a separately proved deferred-key design.
  2. Plan deletes in reverse order, then explicit-column inserts with original ids in parent-first order. Do not disable FK enforcement, drop tables, use `INSERT OR REPLACE`, or import schema. Precompute every statement and batch bound before writes. Prefer one request for the complete plan when it fits; otherwise display that replacement is non-atomic and requires the full traffic fence throughout.
  3. After inserts, replace only application AUTOINCREMENT entries in `sqlite_sequence` with source values, including high-water marks above current maximum ids and absent source entries. Leave tracking/internal sequence entries alone. Validate sequence values against source ids. Prove the next allocated id after a deleted high id on both targets; unsupported sequence writes block apply.

- [ ] **Step 8 (agent): Implement bookmark-first apply and add-only R2.** The owner supplies a personal `cf` session with D1 write capability; never use the nightly pull credential implicitly. Reuse `recordBookmark({databaseId, run, log})` from `d1-bookmark.mjs`; require its validated, logged bookmark before **any** D1 or R2 mutation. Recheck migrations immediately before replacement; drift stops without D1 writes.
  1. Reuse the explicit S3 constructor, endpoint and pagination handling from phase 4, but use separately supplied host-only `CF_PUSH_R2_ACCESS_KEY_ID` / `CF_PUSH_R2_SECRET_ACCESS_KEY`. The owner approves bucket-scoped **Object Read & Write**, which can overwrite/delete despite this script's restrictions. Never broaden phase 4's read keys, copy write keys into app containers or add them to CI/Worker secrets. Node does not auto-load `.env`; document `node --env-file=<private-env-path> scripts/push-to-cf.mjs [--apply]`.
  2. List every bucket page and compare validated flat `MEDIA_KEY` names. Skip present keys without overwriting metadata; preserve remote-only keys. For every missing local file, issue `PutObjectCommand` with `IfNoneMatch: "*"`, exact bytes and `ContentType: contentTypeOf(key)`. Import `contentTypeOf` directly from phase 1's `src/lib/server/storage.ts` using Node 24's native type stripping, as proved on the scratch module. Recheck the merged file on the minimum supported Node version; if loading fails, stop and ask before extraction. Keep a single implementation and test pushed content types against storage/upload behavior for every supported extension and fallback; never duplicate the map.
  3. Upload missing objects **before** deleting D1 rows, but after the bookmark. A racing 412 means preserve the existing object; verify its bytes before proceeding. Conflicting bytes stop and ask, never overwrite. Retain fake-SDK tests asserting the actual command input and loopback SDK wire header, including the 412 race. Expose no R2 delete/unconditional-put path. Upload failure leaves D1 intact; additive objects may remain.
  4. Submit validated batches sequentially through the shared runner. Require the expected result count and every inner success. On error/timeout, stop immediately, retain the bookmark and report the uncertain stage safely; never resume automatically or imply earlier batches rolled back. After owner inspection, choose (a) rerun the **full push**, because wholesale replacement is idempotent, or (b) Time Travel restore to the saved **push bookmark**, following Task 5.2 Step 8. Time Travel permits **10 restores per 10 minutes**, with **7-day retention on Free**; record/recheck these limits before execution. A multi-batch push whose deletes committed leaves the site empty until a complete push or restore finishes. Keep every alias fenced; never resume a partial batch sequence.

- [ ] **Step 9 (agent): Prove the pull round trip.** In `push-to-cf-roundtrip.test.ts`, seed local D1/libsql with all table families, relationships, auth rows, empty tables, newline/zero-byte text and a deleted high id. Use the real replacement builder and local D1, then phase 4's genuine Miniflare exporter/fake HTTP+S3 source through real `runPull`. Do not substitute a hand-written dump or merely compare the fake's request log. Run `pnpm vitest run test/scripts/push-to-cf-roundtrip.test.ts` before implementation; the expected first failure is the missing `scripts/compare-cf-data.mjs` comparator module, imported by the test (push modules exist by this step).
  1. Compare every application table's counts and deterministic checksums: fixed column order, type-tagged cells, integer decimal strings, text/BLOB hex, length-framed rows sorted bytewise. Include exact tracking rows and application sequence state. This avoids JSON bigint errors, text truncation and unspecified row order. Keep row data/checksums private; publish counts/pass-fail only.
  2. Compare every local upload key/byte checksum as a subset of pulled keys; pulled keys must equal the pre-push bucket set union local uploads under the fence. Exact local/pulled key equality would wrongly reject permitted remote-only R2 objects. Verify MIME types separately. Restore the pulled snapshot and prove Node migration changes neither schema, tracking nor rows.
  3. Implement the same private, read-only comparator as an import-safe executable: `node scripts/compare-cf-data.mjs <frozen-source-directory> <post-push-pull-directory> <pre-push-pull-directory>`. The third directory establishes the before-bucket key set. Exit nonzero on mismatch; print table counts and pass/fail, never rows, secret fields or raw checksums. Unit-test a changed cell with unchanged row count and a missing/extra media key. The owner runs it after real `pull:prod`, while writes remain fenced and before browser smoke. A failed comparison blocks domain attachment/fail-back. If the genuine exporter/pull cannot preserve a tested type or zero-byte text, stop and ask; never weaken the fixture or truncate data.

- [ ] **Step 10 (agent): Verify and commit.** Run focused push/encoder/round-trip plus existing remote-D1/bookmark/pull/backup tests, both builds and bundle checks, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. Commit `feat(deploy): add dry-run-first D1 replacement and add-only R2 push`. Keep real push acceptance pending Task 5.2; no agent production execution occurs.

---

### Task 5.2: Owner-in-the-loop production cutover

Parent Task 5.2. Prepare the configuration and runbook in the phase PR; the merge is the domain-attachment deployment.

**Files:** Modify `cloudflare.config.ts`, README.md and `docs/operations.md`; create `test/scripts/cutover-config.test.ts`. Host-only push settings belong in `.env.example` and README's script table, not `astro.config.mjs` or app Compose. No deploy-workflow permission escalation is automatic.

**Interfaces:** Add `worker.domains: ["<owner-approved-production-hostname>"]` and `workersDev: false` and `previewUrls: false`; set `worker.env.SITE_URL` through existing `bindings.text("https://<canonical-hostname>")`. Retain account, resource ids, secrets, compatibility settings and existing deployment gates. Add aliases only when the owner specifies their canonical/redirect behavior and proves each hostname.

- [ ] **Step 1 (agent): Write a failing config regression**, with normal Vitest and Node filesystem imports:

```ts
test("production domain configuration closes workers.dev and keeps SITE_URL plain", () => {
  const source = readFileSync("cloudflare.config.ts", "utf8");
  expect(source).toMatch(/domains:\s*\[\s*"[^"<>]+"/);
  expect(source).toMatch(/workersDev:\s*false/);
  expect(source).toMatch(/previewUrls:\s*false/);
  expect(source).toMatch(/SITE_URL:\s*bindings\.text\("https:\/\//);
});
```

- [ ] **Step 2 (agent and owner, before the freeze): Run** `pnpm vitest run test/scripts/cutover-config.test.ts`. Expected FAIL because domains and disabled workers.dev/preview settings are absent; the plain SITE_URL assertion should already pass. Implement using the owner's public hostnames, then strengthen tests to compare the actual canonical host/domain list and unchanged resource identifiers. Review documented domain-attachment requirements with the owner; a permission failure stops, never adds zone/DNS powers silently.
  1. The agent runs both fresh builds/bundle checkers, `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`, `pnpm e2e:docker`, `E2E_TARGET=cloudflare pnpm e2e:docker` and image smoke. Require exit 0 and record results before scheduling the freeze.
  2. The owner tests the approved committed PR branch against an isolated copy on the home box at 4322, without touching the live container/dataset. Finish this before the freeze. Candidate corrections invalidate these results: repeat the full gates and owner test before entering a new freeze.

- [ ] **Step 3 (owner): Prepare permissions, DNS, recovery and authority, then freeze.** Confirm the zone is active on Cloudflare, preserve records including mail, capture routing/TTL and certificate readiness, and archive the last authoritative home snapshot outside rotation. Identify the preserved real home dataset; phase-4 benchmark data may have replaced staging. Approve the source SHA, hostname, window and rollback handling. SITE_URL stays a plain var; no clarification approval is needed.
  1. **Before the freeze**, explicitly decide whether to approve adding **Zone > Workers Routes > Write**, scoped to **this zone only**, to the deploy token; phase 3's token lacks the permission required to attach a Workers custom domain. The owner performs any approved token change and confirms the exact permission/resource scope with a **read-only token-policy inspection** (dashboard or supported read-only API), not a test attachment. Token validity alone does not prove scopes. Report this departure in the PR. Declining or an unverifiable scope stops cutover before the freeze; never add all-zone/DNS powers silently.
  2. Freeze merges, disable/drain automation and pause cron as above. **Fence before the final pull:** enable an owner-managed zone maintenance rule denying every request to every production hostname, and prove it runs before Worker execution and survives domain attachment. The zone rule does **not** cover `*.workers.dev` or version preview URLs. The owner separately turns off **workers.dev and preview URLs on the live Worker**, through dashboard/verified `cf` controls, and inventories/verifies **each alias refuses requests** externally with no application writes. `workersDev: false` and `previewUrls: false` in the PR land only after push/merge; document brief dashboard/config drift until merge reconciles these settings, including verified preview-disable configuration. Record private rule/control reversal steps. Stop if any alias is reachable; allow no smoke bypass during copying.
  3. Enforce the home fence over LAN/public/tunnel ingress to 4321 and stop owner/local requests; drain pending writes. With both fences verified, take a **final `pull:prod`** of pre-cutover D1/R2 and archive it as the comparator's before-state, never over newer home data. Create/retain a consistent home snapshot using existing backup machinery as the frozen push `DATA_DIR`; hold the home fence through handover.
  4. Compare datasets privately and choose authority explicitly. If home has newer/required data, dry-run then apply; if identical, verify and skip replacement. Divergent writes require owner reconciliation, never automatic timestamp selection or two-way merge. Preserve remote-only messages before wholesale replacement.

- [ ] **Step 4 (owner): Transfer and verify.** On the approved committed candidate and trusted private host, run `DATA_DIR=<frozen-home-snapshot> node --env-file=<private-path> scripts/push-to-cf.mjs`; inspect table/sequence/batch/object counts and atomic/non-atomic mode. Only after acceptance run `DATA_DIR=<same-snapshot> node --env-file=<private-path> scripts/push-to-cf.mjs --apply`, loading the host-only R2 write keys explicitly. Save the bookmark privately. Run `pull:prod` and Task 5.1's comparator before browser/admin writes; counts/checksums, tracking/sequence and permitted upload union must match. On failure keep every fence active and choose a full idempotent push rerun or Time Travel restore to the push bookmark (Step 8), never partial continuation. Committed deletes in a multi-batch push can leave the site empty until recovery completes.

- [ ] **Step 5 (owner): Check live-vs-pushed data immediately before merge.** Compare the live home dataset with the pushed snapshot using byte-preserving table/media checks, not a snapshot-only pass. Changes require reconciliation and a fresh push/pull comparison. Any candidate correction requires leaving the window, repeating Step 2's full pre-freeze gates/owner test, rechecking schema parity and establishing a fresh freeze; do not run full Docker suites or 4322 testing inside this window.

- [ ] **Step 6 (owner, approved merge): Attach the hostname normally.**
  1. Keep the home dataset frozen and prevent competing merges. Drain earlier runs, re-enable `CF_DEPLOY_ENABLED` just for the approved merge, then merge the phase PR.
  2. Require green Quality and Deploy for its exact SHA, with build → bookmark → no-op migration → deploy attaching domains and plain SITE_URL. The deploy is the **routing cutover**; the independently verified zone rule must still block public application traffic. Immediately disable `CF_DEPLOY_ENABLED` again until smoke completes.
  3. Remove only conflicting origin records as the verified custom-domain procedure requires; do not point a CNAME blindly at workers.dev. Certificate, DNS and permission failures stop cutover, not trigger `--force`.
  4. Confirm Worker domain ownership/TLS through owner control-plane checks with maintenance still enabled. Open only the verified owner bypass for smoke. Verify `https://<production-host>/healthz`, `/en`, `/fr`, `/vi`, `/sitemap.xml`, canonical URLs, `/admin/login` with TOTP, `/media/<known-key>`, résumé PDF and `/en/contact` delivery/Turnstile. The owner allows the production hostname in Turnstile. Verify every workers.dev/version preview alias still refuses requests and merge reconciled the temporary config drift without reopening previews. Browser smoke follows the checksum checkpoint because login/contact modify rows. On success remove the zone maintenance rule, verify public requests from a separate connection, then re-enable ordinary deploys. On failure retain maintenance and execute the prepared owner rollback; domain attachment alone is not acceptance.
  5. Keep the home container running as fallback/staging. Once the Worker is accepted, the owner restores its LAN/staging `SITE_URL` and appropriate Turnstile/mail configuration; it must not advertise production canonicals during staging tests. Before fallback it is explicitly returned to the production URL. Staging edits never sync automatically.

- [ ] **Step 7 (owner): Switch exactly one nightly producer.** After acceptance and with no active producer, replace the home `backup.mjs` cron line with `15 3 * * * cd /srv/portfolio && docker compose exec -T app node scripts/pull-prod.mjs >> "$HOME/portfolio-pull.log" 2>&1`. Record the timezone and retain phase 4's accepted export-blocking threshold. Never run both lines, never auto-restore. Verify one manual pull and the next nightly result, permissions, snapshot layout and unchanged staging data. Preserve the separate pre-cutover archive from daily rotation.

- [ ] **Step 8 (agent): Document rollback and commit.**
  1. Before attachment failure, keep/reopen home serving with its preserved dataset, leave domains unattached and do not switch cron.
  2. After attachment, an owner rollback disables/drains Deploy, retains/enables the zone maintenance rule, preserves any new Worker messages/data and detaches the Worker custom domain (automatically removing its managed DNS record), then immediately runs `cloudflared tunnel route dns portfolio-fallback <production-hostname>` for the prepared tunnel. Its connector/configuration must be ready before cutover; until the actual hostname drill has passed, do not call it tested or promise immediate recovery. Keep maintenance active until the replacement route/TLS and home authority are verified, then explicitly lift it. Never discard new production writes by blindly restoring the old home snapshot.
  3. For D1 undo, the owner explicitly accepts post-bookmark data loss and runs `pnpm exec cf d1 time-travel restore <UUID> --bookmark <BOOKMARK>` at its confirmation prompt, saving `previous_bookmark`. The alternatives after push failure are a new full idempotent push or this restore to the push bookmark, never partial resume. Time Travel is limited to 10 restores per 10 minutes and 7-day retention on Free; committed multi-batch deletes can leave the site empty until one recovery completes. No automatic `--force`; R2 additions remain.
  4. Code rollback is a green revert PR and does not restore data. Run the config tests, Markdown checks and full gate before `feat(deploy): configure production domain cutover`; commit the durable runbook separately with Task 5.3 docs.

---

### Task 5.3: Isolated tunnel, failover/fail-back drill and durable docs

Parent Task 5.3. Prepare and validate tooling before cutover; perform the production-hostname drill only after Task 5.2 acceptance. Unrun post-merge work remains explicitly pending.

**Files:** Create `compose.tunnel.yaml`, `test/scripts/tunnel-config.test.ts`; modify `docs/operations.md`, README.md, `docs/playbook/stack.md`, `docs/playbook/environment.md` and value-free `.env.example` comments. Leave the live app service and Dockerfile unchanged. Delete the feature spec/plans only in the final post-merge chore described below.

**Interfaces:** A standalone Compose file declares only `tunnel`, under profile `fallback`, with a version-and-digest-pinned `cloudflare/cloudflared` image and Linux host networking. The owner-managed ingress config targets `http://<existing-home-bind-address>:4321` and ends with `http_status:404`. Use `127.0.0.1` only if the existing `PORT_BIND` is reachable there; a LAN-address-only publication requires that LAN address. Never recreate/rebind the live app to accommodate the tunnel. Private config and tunnel credentials are read-only file mounts outside the repo, selected by required host-only `CF_TUNNEL_CONFIG` / `CF_TUNNEL_CREDENTIALS_FILE` paths. Credentials never enter argv, environment tokens, image layers or Git.

**Known fallback limitation / open owner decision:** Node sees cloudflared's local address as `clientAddress`, so all visitors share the login throttle bucket (5 failures per 15 minutes) and contact bucket (3/hour). The HTTP origin makes Node see `http`; `src/lib/server/auth/session.ts`'s `sessionCookieOptions` sets `secure: url.protocol === "https:"` (verified near line 62), so the session cookie loses `Secure` even when the visitor uses HTTPS. The owner must decide whether these limits are acceptable **before relying on fallback**, and record the decision in the drill and durable runbook. Trusting `cf-connecting-ip` from loopback or forwarded-proto headers requires explicit owner approval in a **separate PR**; this phase adds no header trust or auth weakening.

- [ ] **Step 1 (agent): Write a failing isolation regression**, initially failing because the file is absent. Use these assertions plus fake-environment Compose rendering, not regex as the only isolation proof:

```ts
test("tunnel composition cannot recreate the portfolio app", () => {
  const source = readFileSync("compose.tunnel.yaml", "utf8");
  expect(source).toMatch(/profiles:\s*\["?fallback"?\]/);
  expect(source).toContain("network_mode: host");
  expect(source).not.toMatch(/container_name:|depends_on:|build:|ports:/);
  expect(source).not.toContain("portfolio-data");
  expect(source).not.toContain("TUNNEL_TOKEN");
});
```

- [ ] **Step 2 (agent): Implement the standalone service.**
  1. Follow sibling non-root/read-only-mount conventions. Validate a maintained image's command/help and uid/gid in an isolated container, without tunnel credentials or network; no repository installs.
  2. Use `tunnel --no-autoupdate --config /etc/cloudflared/config.yml run`, mounting the owner's config/credentials to exact paths; config's `credentials-file` names the mounted credential file. Use `restart: unless-stopped`; explicit stop after the drill must persist across daemon restarts, and ordinary app Compose commands never load this standalone file.
  3. Require owner-readable private files for the selected container uid, without making secrets world-readable. Profiles alone do not isolate a base Compose command, so never combine this file with `compose.yaml`. Use a distinct project name.
  4. Render using an empty/fake env file and synthetic files under `/tmp`: `docker compose --env-file <fake-env> -p portfolio-fallback-test -f compose.tunnel.yaml --profile fallback config --services` must print only `tunnel`. Inspect rendered mounts/network/profile and prove no app/data/port publications. Do not print the real owner's resolved configuration.
  5. Run focused tests, image smoke because Compose infrastructure changed, and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. Commit `feat(ops): add isolated opt-in Cloudflare Tunnel service`. This creates no remote tunnel and starts nothing on the home box.

- [ ] **Step 3 (owner): Set up the named tunnel once.**
  1. Privately install/use cloudflared on the Linux home host. After rechecking current help/documentation, run `cloudflared tunnel login`, then `cloudflared tunnel create portfolio-fallback`; these are owner-only commands in a private session.
  2. Keep account certificates, tunnel credentials and ingress configuration outside the repository with private permissions. The agent sees only public tunnel id, hostname and status.
  3. Validate ingress and credential-file permissions, and verify that the configured origin address actually reaches the existing `PORT_BIND` without changing it. The config lists the production hostname and existing home port 4321; no new origin port is published and no alternate staging hostname is required. Creating the tunnel must not route the live hostname yet. Record the owner's open decision on shared throttles and loss of cookie Secure before fallback is relied upon; an unaccepted limitation blocks relying on this recovery path.

- [ ] **Step 4 (owner): Prepare the failover drill.**
  1. Save routing/DNS state and the active Worker SHA, announce downtime, disable/drain deployments and all concurrent writers/merges, and pause cron.
  2. Re-enable and verify the durable zone maintenance rule and separately verify every workers.dev/version preview alias remains disabled/refuses requests before taking a final pull when D1 is available. Archive staging work separately.
  3. Choose the latest **completed production pull**, state its age and acceptable recovery-point loss; never expose arbitrary staging data.
  4. Restore it through existing `backup.mjs` restore steps with the real app stopped **by the owner only**, then set home `SITE_URL` to the production origin and verify Turnstile allows it. Restart/health-check home and verify local content/media before switching traffic.

- [ ] **Step 5 (owner): Switch the production hostname exclusively to the tunnel.**
  1. Start only `docker compose -p portfolio-fallback -f compose.tunnel.yaml --profile fallback up -d --no-deps tunnel`.
  2. Verify connector health, then detach the Worker's custom domain; its managed DNS record is removed automatically, not manually deleted. **Immediately after detach**, run `cloudflared tunnel route dns portfolio-fallback <production-hostname>` to create the production-hostname route to its `<tunnel-id>.cfargotunnel.com` target. A conflict stops the procedure; never add a blind overwrite flag.
  3. With maintenance still denying public requests, verify TLS/routing and home readiness through the owner bypass from outside the LAN, then lift maintenance to let home serve.
  4. Do not layer a Worker custom domain over the same tunnel hostname or leave both backends writable. Automation remains disabled because config still declares the Worker's desired domain.

- [ ] **Step 6 (owner): Verify useful fallback, not only connectivity.**
  1. Confirm production `/healthz`, all three locales, expected content, canonical URLs, image/PDF MIME types, admin login with TOTP, one harmless retained content edit/upload and a real delivered contact message.
  2. Verify and record the known limitation: cloudflared's local clientAddress merges all visitors into one 5-failure login bucket and one 3/hour contact bucket, and Node's HTTP URL omits Secure on the session cookie. Record owner acceptance/open decision in the drill and runbook; any loopback `cf-connecting-ip` or forwarded-proto trust waits for an owner-approved separate PR. Observe saved changes on home and no writes in D1.
  3. Switch the sole nightly producer to `backup.mjs` while fallback serves; run one backup and verify it.
  4. Record timings, snapshot age and statuses privately. Workers/D1/R2 failure is covered; a Cloudflare-wide/DNS/tunnel outage is not.

- [ ] **Step 7 (owner): Rehearse fail-back with `push:cf`.**
  1. Re-enable the durable zone maintenance rule and freeze **all** home ingress/writes, pause cron and keep Worker traffic fenced.
  2. Save a local backup outside rotation and take/archive a pre-push `pull:prod` now that D1/R2 are available, establishing the comparator's before-bucket set.
  3. On the trusted owner host, run `DATA_DIR=<frozen-home-snapshot> node --env-file=<private-path> scripts/push-to-cf.mjs`, then the same command with `--apply`, against exactly that frozen dataset; migration mismatch stops until both sides are deliberately brought to the same committed schema. Save the new bookmark.
  4. Run `pull:prod` and the three-directory comparator before any browser check.
  5. Only after data verification, with maintenance still enabled, the owner removes the **tunnel DNS record**: custom-domain creation fails while a DNS record exists. On clean `master` equal to `origin/master`, the owner runs **guarded `pnpm deploy:cf`**, with no CI bypass, to reattach domains from `cloudflare.config.ts` (or re-runs the deploy workflow for that exact approved master SHA). Keep competing Deploy runs disabled/drained; authorize only this deployment. Do not merely ask for dashboard reattachment.
  6. Verify sole Worker ownership/TLS, every workers.dev/version preview alias refusing requests and reconciled dashboard/config drift before opening the owner smoke bypass and, after smoke, lifting maintenance. Re-enable normal Deploy only after acceptance. A failed push/comparison leaves home authoritative and routes unchanged; a reattachment failure after tunnel DNS removal keeps maintenance active while the owner deliberately restores the tunnel DNS route or retries the guarded deploy.

- [ ] **Step 8 (owner): Revert the drill completely.**
  1. Verify the retained drill edit/upload/message through the Worker and repeat health/admin/media/contact checks.
  2. Replace backup cron with the sole pull cron and confirm a successful pull. Return home to its staging URL/configuration.
  3. Stop only `docker compose -p portfolio-fallback -f compose.tunnel.yaml --profile fallback stop tunnel`; leave the named tunnel configured but stopped.
  4. Confirm no active connector and no production DNS route to it. Verify the zone maintenance rule is removed, then re-enable/drain normal deployment flow deliberately.
  5. Record the next nightly pull result; never claim the drill passed if revert or cron verification is pending.

- [ ] **Step 9 (agent): Finish durable documentation in a separate commit.** Operations must contain numbered cutover, failover, fail-back and recovery procedures, exact owner commands/URLs, maintenance/deploy fencing, bookmark recovery and uncertainty handling, credential creation/rotation/revocation ownership, snapshot-age loss, sole-producer cron states and the completed drill record, including shared login/contact throttle buckets, loss of session-cookie Secure and the owner's fallback acceptance/open decision. Header-trust fixes require an owner-approved separate PR. Preserve Node install/restore instructions but label them staging/fallback. Document moving DNS elsewhere and exposing home by another owner-approved path for a Cloudflare-wide outage; do not build it.
  1. README updates “What works today”, deploy targets, `push:cf` default/apply danger, host-only script settings, secret scope tradeoffs and the production/staging distinction. stack.md records unchanged platform boundaries and that copying is not synchronization. environment.md covers runner flags, string-only parameters/literals, Linux-only host networking, private file mounts and tunnel-only commands. Remove stale workers.dev-only and backup-only claims; link durable runbooks, not soon-deleted plans.
  2. Run `pnpm dlx prettier@3 --check README.md docs/operations.md docs/playbook/stack.md docs/playbook/environment.md`, inspect dotenv placeholders directly, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`. Commit `docs: document Cloudflare cutover and failover runbooks` only after exit 0; record outstanding owner steps honestly. Post-merge drill evidence belongs in a follow-up docs commit if necessary, never a fictional pre-merge success.

- [ ] **Step 10 (agent, after the whole effort merges and owner acceptance): Prepare final cleanup.**
  1. On a fresh owner-approved branch/PR, delete exactly the Cloudflare deploy design spec, parent plan, phase index and phases 1–5, including this file. Preserve unrelated specs/plans.
  2. Grep for links to these paths and remove/update them to durable operations/playbook sections.
  3. Run Markdown checks and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0` before `chore: remove shipped Cloudflare deploy spec and plans`.
  4. The owner approves/pushes/merges the cleanup; it also triggers normal deployment. Never delete plans in the cutover PR before its merge or lose uncompleted acceptance steps.

## Phase done when

- Owner-approved D1 limit/atomicity/sequence proofs and typed encoder tests pass. Dry-run has zero writes; mismatch/bookmark failure cannot mutate data. All application rows replace wholesale, tracking stays unchanged, R2 is conditional-create-only and reruns are idempotent.
- A frozen real home → D1/R2 → `pull-prod` round trip matches counts/checksums, tracking, sequence and the permitted media union. The owner accepts hostname/TLS/SITE_URL/Turnstile behavior; workers.dev and version previews are disabled, every alias refuses requests, and the home box is staging with no automatic restore.
- `pnpm check`, both fresh builds and bundle checks, `pnpm e2e:docker`, `E2E_TARGET=cloudflare pnpm e2e:docker`, image smoke and both restore-drill cycles exit 0. Record real test counts, versions, limits and sizes; no existing Cloudflare spec or CI D1 proof is skipped. Run final gates again after corrections.
- The owner has completed cutover, a real hostname tunnel drill, a repeatable push-based fail-back, tunnel shutdown and next-night pull verification. Before merge, identify those post-merge checks as pending; final operational acceptance waits for them. Cleanup ships only after all acceptance, in its separate final chore PR.
- PR **`YYYY.MM.DD - Cloudflare Cutover`**, with Summary / Evidence / Merge Danger, the complete **Reported to owner** slips/departures above, fallback-limit acceptance/open decision and any unverified work. **Merge Danger:** domain/config merge goes live; D1 replacement and Time Travel can destroy newer rows, multi-batch replacement is not globally atomic, credentials carry broader capabilities than script behavior, exports block D1, and route/cron mistakes can split authority or lose backups. A code revert alone restores neither data nor DNS; recovery requires the preserved bookmark/snapshots and owner-controlled routing.
