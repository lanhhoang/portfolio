# Cloudflare Deploy Phase 2: Build Target Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add local Cloudflare Workers/D1/R2 without changing the Node site or home-box tooling.

**Usable result:** `pnpm build:cf` / `pnpm preview:cf` run the site in workerd; Quality tests both targets without an account.

**Architecture:** Assume phase 1 merged: `src/lib/server/db/client.ts` holds shared `Db`/`databaseReady`, `src/lib/server/node/db.ts` exports concrete libsql `createDb`, `src/lib/server/platform.ts` holds `PlatformConfig`/`Platform`, `context.ts` imports `#platform`, and `storage.ts` exports `contentTypeOf`. Only Cloudflare builds alias the package's Node-default import. D1 shares schema/migrations/tracking; R2 implements `Storage` behind existing media routes.

**Tech Stack:** Astro 7.5, `@astrojs/cloudflare` 15, `cf` 1.2, Vite plugin 2, Miniflare 5/workerd, Drizzle 0.45.4, Vitest 5, Playwright 1.66, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md` (§§1–5, 9)

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md` and its shared contracts are authoritative, including CPU benchmarks in Task 3.2.

**Parent plan tasks:** Tasks 2.1–2.6 are retained. Task 2.1 is split into 2.1a/2.1b, as permitted by `docs/playbook/plans.md`; decisions are unchanged. Execute **2.1a → 2.2 → 2.4 (bundle/compatibility probe) → 2.1b → 2.3 → 2.5 → 2.6**. Each listed task has its own acceptance gate and commit.

**Revision notes:** This revision separates Node-safe configuration from Cloudflare build acceptance, brings the compatibility blocker forward, and makes database, type-generation and local-preview proofs explicit.

**Branch:** `YYYYMMDD-cf-target` (`date +%Y%m%d`), from `master` after phase 1 merges. One phase, one PR.

## Global Constraints

- Revalidate paths against merged phase 1 before implementation; do not copy today's pre-seam imports. Throwaway probes belong under `/tmp`, not repository `tmp/`, which `astro check` scans. Record pinned versions, commands, exit codes and actual test counts in the pull request's Evidence section.
- Do not branch on the runtime platform in `src/`. Preserve `context.ts` signatures, lazy singletons and exclusive ownership of `astro:env`. Biome's Node-module/process bans also cover `cloudflare/**`; `cloudflare:workers` needs no exception.
- Node output must exclude `cloudflare:workers`. Worker output must exclude `@libsql/client`, `node:fs` and `node:path`, even with compatibility enabled. The gzip-compressed Worker must be **< 3 MB (3,000,000 bytes)**. CPU/password decisions remain with phase 3 and the owner.
- Both databases must use only drizzle's `__drizzle_migrations` tracking table, with identical hashes and journal timestamps. Never hand-edit `drizzle/`, use `cf d1 migrations apply`, or open workerd's internal SQLite with libsql. This phase creates no production resources, identifiers, domains, deployments or remote migrations.
- Cloudflare packages remain development dependencies. Preserve Node build/start, Docker, backup/restore and developer secrets/state. Never touch the live `portfolio` container or port 4321. Use 4322 for local preview and 4399 for end-to-end tests, with Chromium only.
- After every task, run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` and read `EXIT=0` before committing. Both full Docker test targets are required before handoff; stopped Docker is a failure, not a skip.
- Make one commit per task, with Task 2.6 documentation committed separately. Do not push, open a pull request or merge without the owner. Task 2.1a requires only the Node build; Task 2.1b closes Q1 and requires the real Cloudflare build after Tasks 2.2 and 2.4.

**Terms:** CF means Cloudflare; D1 and R2 are its database and object-storage products. DB means database; SQL means Structured Query Language; FK means foreign key; SSR means server-side rendering; KV means key-value storage. CI means continuous integration; e2e means end-to-end testing; PR means pull request; CLI means command-line interface; API means application programming interface; CPU means central processing unit. TS means TypeScript; MIME means Multipurpose Internet Mail Extensions and identifies media types; CSP means Content Security Policy; HTTP means Hypertext Transfer Protocol; URL means Uniform Resource Locator; JSON means JavaScript Object Notation. MB here means 1,000,000 bytes.

## Verified facts this phase relies on (parent "Verified facts")

- The `@astrojs/cloudflare@15.0.0` tarball supports passthrough images. Astro-level `session: false` suppresses KV, and passthrough suppresses Images. The adapter peers on `astro ^7.5.0` and depends on Vite plugin `^2.0.3`.
- The `cf@1.2.0` CLI and `@cloudflare/config@1.3.0` types support `cf/config`, optional D1 identifiers/R2 names and the Worker fields below. `cf build` runs `astro build`, not the package's build script. Deploy builds unless `--prebuilt` is given and supports `--no-provision`/`--dry-run`. There is **no `cf preview` or `cf d1 execute`**; local `raw` is documented, while local `query` remains unproven.
- Vite plugin `2.2.0` loads `cloudflare.config.ts` and generates `.cloudflare/types/index.d.ts`. The adapter adds ASSETS and reads declared secrets from `.dev.vars`. `astro preview` reads `.cloudflare/output/v1/config.json`. Persistence defaults to `.cloudflare/state/v3`; `persistState: { path }` appends `/v3`. Q4 must still prove shared identity/access.
- Miniflare `5.20261216.0` supports `d1Databases`, `modules`, `script`, `resourcePersistencePath`, `ready`, `getD1Database` and `dispose`. The inspected v4 `d1Persist` option is absent in v5.
- Installed Drizzle `0.45.4` supports `migrate(db, { migrationsFolder })` and shares hashes, journal timestamps and tracking-table logic across drivers; D1 batches pending statements. No `drizzle/*.sql` file contains `PRAGMA` or `BEGIN` (verified with `grep -nEi '\b(PRAGMA|BEGIN)\b' drizzle/*.sql`, no matches). Q3 still requires runtime proof.
- The five parent/child batches are in admin projects, tags, skills, experience and posts. Tag/group creation returns success without data. `FormResult<T>` in `src/lib/server/forms.ts` has success shape `{ ok: true; data?: T }`, so successful results still need a data guard before `.id` access.
- **Reported parent conflict for the owner:** Task 2.3 says `claimLoginAttempt` “returns the inserted id,” but its API returns boolean and internally consumes `.returning({ id })`. Preserve that API and test the internal dependency; ask the owner to correct the parent wording rather than changing behavior.
- PostCSS `8.5.35`, reached through `sanitize-html`, requires bare `fs`/`path`. Loading and emitted specifiers remain unproven, so Task 2.4 runs early. The adapter validates `cf-connecting-ip`; Miniflare's core entry worker synthesizes that header from the workerd connection if absent. Task 2.5 must confirm the local value. Fixture SQL returns bound-parameter row objects used by auth, contact and public-site tests. Preserve Quality's pinned setup/browser-cache, audit, image and concurrency patterns.

## Open questions closed in this phase

These are acceptance requirements, not claims that the probes already passed.

| Question                                    | Proof                                                                                                 | Pass criterion                                                                                               | Parent fallback                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Q1: Does the build alias select Cloudflare? | Task 2.1b inspects the resolved SSR graph and real build.                                             | Cloudflare platform is selected; Node/libsql, KV and Images are absent.                                      | Use the Cloudflare Vite plugin alias or a `workerd` import condition; otherwise stop/ask.                                 |
| Q2: Do all five batches preserve ids?       | Task 2.3 compares actual create paths on D1 and libsql.                                               | Every child FK matches its new parent, including repeated inserts and batch-returned rows.                   | Insert the parent with `.returning()`, then batch children; report lost atomicity.                                        |
| Q3: Do unchanged migrations work?           | Task 2.3 migrates twice and retains parity assertions.                                                | Tracking hashes/timestamps and filtered `sqlite_master` names equal `createTestDb()`; rerun changes nothing. | Stop/report; the one-table rule depends on this.                                                                          |
| Q4: Can scripts reach preview's D1?         | Task 2.5 step 3 proves bidirectional live access; a Cloudflare-only Playwright regression repeats it. | Bound writes are visible in both directions, including after reconnect, without credentials.                 | Share Miniflare persistence; otherwise `cf d1 execute --local`, unavailable in cf 1.2.0, requires an owner decision.      |
| Q7 (local): Is the client address stable?   | Task 2.5 inspects two contexts and runs login throttling.                                             | A stable nonempty local address/hash reaches the application and throttling passes.                          | Set `cf-connecting-ip` in the e2e server only and prove delivery; otherwise stop/ask. Production proof stays in Task 3.2. |

## Review Focus

- **Wrong platform resolves** → runtime-only crashes. Pin Q1 plus both bundle checks.
- **D1 ids/tracking drift** → orphaned children or restored migrations rerun. Pin Q2/Q3.
- **R2 loses MIME/aliases bytes** → broken media/mutable storage. Pin all five storage cases.
- **Fixture D1 differs from preview/address unstable** → false-green auth/e2e. Pin bidirectional Q4/local Q7.
- **Checker misses chunks/compat imports or CI skips workerd** → production-only breakage. Pin adversarial tests, markdown saves, mandatory CI.

---

### Task 2.1a: Dependencies and Node-safe target configuration

This is the first half of parent Task 2.1. Cloudflare acceptance belongs to Task 2.1b, not this commit.

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `astro.config.mjs`, `.gitignore`, `.dockerignore`, `tsconfig.json`
- Create: `cloudflare.config.ts`, `.dev.vars.example`, `test/server/deploy-target.test.ts`

**Interfaces:** Node-default package import unchanged; `build:cf` = `DEPLOY_TARGET=cloudflare cf build`.

- [ ] **Step 1: Write failing test** (normal Vitest/Node imports):

```ts
test("Cloudflare build sets target on cf itself", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  expect(pkg.scripts["build:cf"]).toBe("DEPLOY_TARGET=cloudflare cf build");
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/server/deploy-target.test.ts`. Expected FAIL: script absent. Test config loading from the repository root with `spawnSync(process.execPath, ["--input-type=module", "-e", "await import('./astro.config.mjs')"], { env: { ...process.env, DEPLOY_TARGET: "bogus" }, encoding: "utf8" })`. Expect a nonzero status and stderr containing `DEPLOY_TARGET must be node or cloudflare`. Repeat for the empty string; unset (delete the environment key) and `node` must exit 0.
- [ ] **Step 3: Implement** development dependencies `@astrojs/cloudflare@^15`, `cf`, `miniflare`; inspect lock versions, workspace `allowBuilds`/`minimumReleaseAgeExclude` after install (no broad exceptions); keep TS `~6.0`. Import `cloudflare`, `fileURLToPath` (`node:url`); preserve CSP/origin/body-size/env/plugins:

```js
const target = process.env.DEPLOY_TARGET ?? "node";
if (!["node", "cloudflare"].includes(target)) throw new Error("DEPLOY_TARGET must be node or cloudflare");
// defineConfig properties:
adapter: target === "cloudflare" ? cloudflare({ imageService: "passthrough" }) : node({ mode: "standalone" }),
session: target === "cloudflare" ? false : undefined,
// Only for Cloudflare: merge this vite.resolve.alias beside existing plugins.
{ "#platform": fileURLToPath(new URL("./src/lib/server/cloudflare/platform.ts", import.meta.url)) }
```

```ts
// cloudflare.config.ts
import { bindings, defineConfig } from "cf/config";
export default defineConfig({
  worker: {
    name: "portfolio",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    env: {
      DB: bindings.d1(),
      MEDIA: bindings.r2(),
      SITE_URL: bindings.text("http://127.0.0.1:4322"),
    },
  },
});
```

- [ ] **Step 4: Declare** the parent's eight secret keys with `bindings.secret()` (no values). `.dev.vars.example` lists placeholders/test-fixture instructions, never owner values. In `.gitignore`, add `.dev.vars`, `.dev.vars.*`, then `!.dev.vars.example`, `.cloudflare/` and `.wrangler/`; prove secret/state exclusions and the template exception with `git check-ignore`.
- [ ] **Step 5: Protect Docker and typechecking.** Add `.dev.vars`, `.dev.vars.*`, `.cloudflare` and `.wrangler` to `.dockerignore`: the Dockerfile build stage does `COPY . .`, so Git exclusions alone do not protect secrets/state. Add `.cloudflare` and `.wrangler` to `tsconfig.json`'s existing `exclude` array without replacing `dist`. Task 2.2 must explicitly include any needed generated declarations without scanning generated Worker sources. Run `bash scripts/image-smoke.sh` and inspect the build context to prove these paths are excluded.
- [ ] **Step 6: Run** `pnpm build`; it must still produce `dist/server/entry.mjs`. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. No Cloudflare build is required or claimed complete here.
- [ ] **Step 7: Commit** `git commit -m "feat(build): add local Cloudflare target configuration"`

---

### Task 2.2: Cloudflare platform and R2 storage

Parent Task 2.2 supplies the real platform for Task 2.1b.

**Files:**

- Create: `src/lib/server/cloudflare/{platform,r2-storage}.ts`, `test/server/r2-storage.test.ts`
- If proved necessary: generated Worker declaration output and `package.json` type-generation prerequisite.

**Interfaces:** `r2Storage(bucket: MediaBucket): Storage`. Named platform exports accept `PlatformConfig` and return shared `Db`/`Storage`. Export this exact structural bucket subset:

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

- [ ] **Step 1: Write five failing cases** against real `r2Storage`, not `memoryStorage`. The typed fake copies input into a stored `ArrayBuffer`, preserves put metadata and supports delete; fake-only `seed(key, bytes)` omits metadata. Crucially, `get().arrayBuffer()` returns the **stored buffer itself, without a copy**, so only the adapter's copy can keep the mutation test green:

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
test("metadata fallback", async () => {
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

- [ ] **Step 2: Run** `pnpm vitest run test/server/r2-storage.test.ts`. Expected FAIL: module absent.
- [ ] **Step 3: Implement** put `await bucket.put(key,body,{httpMetadata:{contentType}})`, delete `await bucket.delete(key)`, get below; keys flat/unchanged. No Workers import in storage adapter:

```ts
async function get(key: string): Promise<StoredFile | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const body = new Uint8Array(await object.arrayBuffer()).slice();
  const contentType = object.httpMetadata?.contentType ?? contentTypeOf(key);
  return { body, contentType };
}
// platform.ts: env from cloudflare:workers; drizzle from drizzle-orm/d1; schema from ../db/schema.
export function openDb(_config: PlatformConfig): Db {
  return drizzle(env.DB, { casing: "snake_case", schema });
}
export function openStorage(_config: PlatformConfig): Storage {
  return r2Storage(env.MEDIA);
}
({ openDb, openStorage }) satisfies Platform;
```

- [ ] **Step 4: Prove type generation in `/tmp`.** Inspect `cf workers types --help`; prove deterministic generation before typechecking or supported committed declarations. Both platforms and inferred DB/MEDIA must typecheck without casts with Node as default. Ignored build-generated types alone are insufficient because Quality runs `pnpm check` before any Cloudflare build. Use explicit declaration references outside the excluded generated source tree if needed. On a clean checkout run `pnpm exec astro check` with `.cloudflare` absent, then with real generated `.cloudflare` output present; both must pass with identical diagnostics. Also retain `.wrangler` exclusion. Stop/ask if unsupported; do not weaken checks or add unapproved dependencies.
- [ ] **Step 5: Run** focused storage tests, `pnpm build` and `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`. Cloudflare build acceptance follows the early Task 2.4 probe.
- [ ] **Step 6: Commit** `git commit -m "feat(storage): implement Cloudflare D1 platform and R2 storage"`

---

### Task 2.4: Bundle checks and compatibility decision

Parent Task 2.4 runs immediately after Task 2.2, before Task 2.1b. It closes parent verified fact 11 without weakening the forbidden-import rules.

**Files:**

- Create: `scripts/check-bundle.mjs`, `test/scripts/check-bundle.test.ts`
- Modify: `cloudflare.config.ts` only if proved necessary: `compatibilityFlags:["nodejs_compat"]`.

**Interfaces:** CLI `<node|cloudflare>` fails closed on unknown target/missing output; pure assertion exports for tests.

- [ ] **Step 1: Write failing test** importing absent exports:

```ts
test("target imports and gzip boundary", () => {
  expect(() => assertAllowed("node", 'import "cloudflare:workers"')).toThrow();
  for (const name of ["@libsql/client", "node:fs", "node:path"])
    expect(() => assertAllowed("cloudflare", `import "${name}"`)).toThrow();
  expect(() => assertCloudflareSize(3_000_000)).toThrow();
  expect(() => assertCloudflareSize(2_999_999)).not.toThrow();
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/scripts/check-bundle.test.ts`. Expected FAIL: checker absent. Add bad nested chunk, dynamic import/require, package subpath, benign module, unknown-target/missing-output cases.
- [ ] **Step 3: Implement** recursive Node `dist/server` scan; Cloudflare starts at Build Output config, resolves **all deployed Worker modules/chunks**, binary included, maps/client excluded. Prove manifest schema/paths with `/tmp` inspector; stop/ask if unknown. Check forbidden specifiers/subpaths; gzip/print total bytes and module count:

```js
const bytes = modules.reduce((n, m) => n + gzipSync(m.contents).byteLength, 0);
export function assertCloudflareSize(size) {
  if (size >= 3_000_000) throw new Error(`Worker gzip ${size} >= 3000000`);
}
```

- [ ] **Step 4: Run the early compatibility/bundle probe in `/tmp`.** Build the real Worker, seed disposable local D1 using Drizzle's migrator, start workerd preview and perform an authenticated Markdown save through `sanitize-html` → PostCSS. This throwaway setup does not depend on Task 2.5 scripts. First test without compatibility flags; if necessary, try only `nodejs_compat`, rebuild and repeat. Inspect emitted, external and hidden imports, including bare `fs`/`path`; save must work **and** forbidden-import checks must pass.
- [ ] **Stop gate:** If the Worker would require `node:fs`/`node:path` (including unresolved bare equivalents), stop before Task 2.1b. Ask the owner: **“PostCSS, reached through sanitize-html, needs filesystem/path support. May we (1) allow `nodejs_compat` and `node:fs`/`node:path` in the Worker bundle from PostCSS only, (2) replace/alias the dependency, or (3) move sanitizing elsewhere?”** Option 1 conflicts with the parent's current ban; no option is authorized by this phase plan. Do not whitelist imports or rewrite sanitizing without the owner's decision and corresponding parent-plan update.
- [ ] **Step 5: Run** fresh Node build/checker then Cloudflare build/checker; record compressed size, module count and the compatibility-flag decision; `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` → `EXIT=0`.
- [ ] **Step 6: Commit** `git commit -m "test(build): enforce target isolation and Worker bundle limit"`

---

### Task 2.1b: Close target resolution and Cloudflare build acceptance

This completes parent Task 2.1 after Tasks 2.2 and 2.4 pass. Do not proceed past an unresolved compatibility stop gate.

**Files:** Modify `test/server/deploy-target.test.ts` for the retained resolution regression/evidence. Modify `astro.config.mjs` or `cloudflare.config.ts` only if Q1 needs its permitted alias fallback; change `package.json` only if the `workerd` imports condition is necessary.

- [ ] **Step 1: Prove Q1 in `/tmp`.** Inspect the resolved SSR graph and real Cloudflare output. Require the Cloudflare platform, no Node platform/libsql, no KV/Images and an accepted compatibility date. If the Astro alias fails, try the parent's Cloudflare Vite plugin alias or `workerd` import condition; otherwise stop/ask. Never introduce a runtime platform switch. Retain a regression assertion of the selected platform.
- [ ] **Step 2: Run** `pnpm build` and its Node bundle checker, then `pnpm build:cf` and its Cloudflare bundle checker without credentials. Require both builds to exit 0, unchanged Node output kind and a Worker below the size limit. Run `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`; require `EXIT=0`.
- [ ] **Step 3: Record and commit** Q1 commands/results and build evidence in the regression test's comments or assertions. Run `git commit -m "test(build): prove Cloudflare target resolution and build"`. Task 2.1 is complete only now.

---

### Task 2.3: D1 migration and batch proof tests

Parent Task 2.3; Q3 before Q2.

**Files:**

- Create: `test/d1/batch.test.ts`, `test/helpers/d1.ts`
- Only on Q2 failure: five admin create paths/existing tests per parent fallback; no auth API change without clarification.

**Interfaces:** Helper returns concrete drizzle D1 database for migrator; application tests consume shared `Db`. `createTestDb()` remains libsql, using phase 1's `node/db.ts` indirectly.

- [ ] **Step 1: Write failing tests** importing absent helper; normal schema/auth/Vitest imports; beforeEach opens fresh D1, afterEach disposes it, including on failure:

```ts
const trackingSql = sql`select hash, created_at from __drizzle_migrations order by created_at`;
test("tracking equals libsql; second migration is a no-op", async () => {
  const reference = await createTestDb();
  expect(await db.all(trackingSql)).toEqual(await reference.all(trackingSql));
  await migrate(db, { migrationsFolder: MIGRATIONS });
  expect(await db.all(trackingSql)).toEqual(await reference.all(trackingSql));
});
test("project child references returned parent id", async () => {
  const form = new FormData();
  form.set("title", "D1 proof");
  const result = await createProject(
    { db, storage: memoryStorage(), now: T0 },
    form,
  );
  if (!result.ok || !result.data)
    throw new Error("createProject failed or missing data");
  const [child] = await db.select().from(projectTranslations);
  expect(child.projectId).toBe(result.data.id);
});
test("claim batch exposes id; public API stays boolean", async () => {
  const insert = db
    .insert(loginAttempts)
    .values({ ipHash: "probe", createdAt: T0 });
  const [, inserted] = await db.batch([
    db.delete(loginAttempts),
    insert.returning({ id: loginAttempts.id }),
  ]);
  expect(inserted[0].id).toEqual(expect.any(Number));
  // claimLoginAttempt proves D1 batch .returning() rows exist: its inserted[0].id would throw otherwise.
  for (let i = 0; i < 5; i++)
    expect(await claimLoginAttempt(db, "client", T0)).toBe(true);
  expect(await claimLoginAttempt(db, "client", T0)).toBe(false);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/d1/batch.test.ts`. Expected FAIL: helper absent, not skipped.
- [ ] **Step 3: Implement the helper** with cleanup on failed setup and the verified v5 API. As in `test/helpers/db.ts`, import `fileURLToPath` from `node:url` and define `const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url))` in `test/helpers/d1.ts` (and the test that reruns migrations):

```ts
const mf = new Miniflare({
  modules: true,
  d1Databases: { DB: "portfolio-phase2-test" },
  script: "export default { fetch() { return new Response('ok'); } }",
});
await mf.ready;
const db = drizzle(await mf.getD1Database("DB"), {
  casing: "snake_case",
  schema,
});
await migrate(db, { migrationsFolder: MIGRATIONS });
return { db, dispose: () => mf.dispose() };
```

- [ ] **Step 4: Prove Q3 in `/tmp` and retain regression assertions.** Apply unchanged `drizzle/` twice to fresh D1. Compare sorted `sqlite_master` names against libsql's `createTestDb()`, excluding names starting with `sqlite_` or `_cf_` (literal prefixes, not unescaped SQL LIKE wildcards). Also compare `__drizzle_migrations` hashes **and timestamps**. Require equal names, no extra tracking table and no new tracking rows/schema changes on rerun. Keep all assertions in `test/d1/batch.test.ts`. If any fail, **stop/report**; the one-tracking-table rule depends on this.
- [ ] **Step 5: Prove Q2 in `/tmp` and retain a five-path table-driven regression.** Call actual `createProject`, `createTag`, `createSkillGroup`, `createExperience` and `createPost` with `AdminDeps` (`memoryStorage()`, `T0`) and valid FormData (`title`, `name`, or `organization`/`role`/`startedOn`). Run each twice after seeding nontrivial ids and compare identical libsql scenarios. For project/experience/post, use `if (!result.ok || !result.data) throw new Error("create failed or missing data")` before `result.data.id`; assert the English child's FK equals that id. For tag/group, guard `result.ok` and identify the single new parent by before/after id sets, since no data is returned. Require all five relationships plus batch-id/throttle assertions to pass. If Q2 fails, insert the parent with `.returning()`, then batch children in those five paths; report atomicity loss and stop/ask if behavior cannot be preserved. Do not use driver-result shortcuts.
      The table-driven cases must retain these result guards before checking parent/child relationships:

| Create path        | Result guard                                       | Parent id and child FK                                                        |
| ------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| `createProject`    | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `projectTranslations.projectId`                       |
| `createTag`        | Throw unless `result.ok`                           | New id from before/after id sets equals `tagTranslations.tagId`               |
| `createSkillGroup` | Throw unless `result.ok`                           | New id from before/after id sets equals `skillGroupTranslations.skillGroupId` |
| `createExperience` | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `experienceTranslations.experienceId`                 |
| `createPost`       | Throw unless `result.ok` and `result.data` are set | `result.data.id` equals `postTranslations.postId`                             |

- [ ] **Step 6: Name and restrict the skip mechanism.** Use `beforeAll` with a catch around **only** a separate `mf.ready` startup probe. Dispose partial instances; if `process.env.CI` is set, rethrow. Otherwise call Vitest hook context `ctx.skip(true, "Miniflare cannot start on this host: <actual error>")`. Keep migrations, queries and assertions outside that catch, so their failures never skip. After successful probing, create/dispose fresh test databases in `beforeEach`/`afterEach`.
- [ ] **Step 7: Run** focused tests locally/in Linux Docker; `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` → `EXIT=0`. **Commit** `git commit -m "test(db): prove D1 migrations and batch parity"`

---

### Task 2.5: Local migrations, preview and both-target e2e

Parent Task 2.5 closes Q4 and local Q7. Production Q7 remains in Task 3.2.

**Files:**

- Modify: `package.json`, `playwright.config.ts`, `e2e/fixtures.ts`, `scripts/e2e-docker.sh`
- Create: `scripts/{local-d1,migrate-d1,e2e-cloudflare}.mjs`, `test/scripts/local-d1.test.ts`, `e2e/local-d1.spec.ts`

**Interfaces:** `db:migrate:cf` = `node scripts/migrate-d1.mjs` (`--local` only, reject remote/unknown). `preview:cf` builds Cloudflare, migrates, then `DEPLOY_TARGET=cloudflare astro preview --host 127.0.0.1 --port 4322`. `e2e:cf` = `pnpm build:cf && E2E_TARGET=cloudflare playwright test`; Node e2e unchanged.

- [ ] **Step 1: Write failing pure unit tests** in `test/scripts/local-d1.test.ts` for local/remote/unknown flag parsing, SQL error propagation and empty query results. Inject a fake binding for query cases. Importing the helper must not start Miniflare, read generated build output or require a running preview. Quality runs `pnpm check` before any Cloudflare build, so no preview integration test belongs in this Vitest file.
- [ ] **Step 2: Run** `pnpm vitest run test/scripts/local-d1.test.ts`. Expected FAIL: helper absent. The eventual tests must pass with no `.cloudflare` directory and no preview server.
- [ ] **Step 3: Prove Q4 in `/tmp`.** Discover the resolved local DB identifier and persistence root without committing resource identifiers. A separate Miniflare 5 connection uses `getD1Database("DB")` with preview's exact identifier/root. Prove parameter-bound reads/writes **both ways while preview stays alive**, including migration tracking, locking, disposal and reconnect. The pass criterion is identical rows/tracking without credentials. The parent fallback is shared-persistence Miniflare, otherwise `cf d1 execute --local`; the latter is **unavailable in cf 1.2.0**. If shared access fails, stop/ask; propose testing `cf d1 raw --local` only with owner agreement, never silently substitute it.
- [ ] **Step 4: Implement the proved helper and regression.** In `scripts/local-d1.mjs`, export `localD1Sql(statement: string, args: (string | number)[] = []): Promise<Record<string, unknown>[]>` (use JSDoc types in `.mjs`). It resolves the active isolated preview configuration, opens the proved shared-persistence connection, executes `binding.prepare(statement).bind(...args).all()`, returns `result.results`, propagates errors and always disposes in `finally`. Keep parsing/query operations dependency-injectable for pure unit tests. In the Cloudflare branch of `e2e/fixtures.ts`'s existing `sql()` use `return (await import("../scripts/local-d1.mjs")).localD1Sql(statement, args)`; leave the Node branch/signature and row objects unchanged. The migrator reuses the same connection/configuration logic and concrete D1 Drizzle type; resolve migrations with `fileURLToPath(new URL("../drizzle", import.meta.url))`. Prove twice-run idempotence and nonzero failures without wiping normal preview data.

In `e2e/local-d1.spec.ts`, import `test`/`expect` from `@playwright/test` and existing fixtures. Declare `test.skip(process.env.E2E_TARGET !== "cloudflare", "Local D1 sharing applies only to Cloudflare")`. This **new** spec is intentionally skipped on Node; no existing spec may be skipped on Cloudflare. With the real preview running, reset auth, submit one invalid login through the browser, and read its `login_attempts` row through fixture `sql()` (preview → Miniflare). Use that row's `ip_hash` and current millisecond timestamps (`Date.now()`, matching `timestamp_ms`) to insert four more attempts with bound parameters through `sql()`, then require the next browser login to show the existing alert `Too many attempts. Try again in 15 minutes.` (Miniflare → preview). Each helper call reconnects; clean auth in `finally`. This provides both directions without undefined helpers, a diagnostic route or a production-code change.

- [ ] **Step 5: Wire** unset/node Playwright to existing command/env unchanged; reject unknown E2E_TARGET. Cloudflare runner: fresh isolated state, 4399, disposable env directory/`.dev.vars` from fixture constants plus CONTACT_TO/SITE_URL. **Prove in `/tmp`** mode/env-directory loading, plain SITE_URL override matching served origin, and `astro:env/server` ADMIN/mail values reaching workerd (DATA_DIR ignored). Stop/ask if isolation fails; never overwrite developer secrets. Keep workers:1/reuseExistingServer:false, no existing spec skipped on Cloudflare; only the new local-D1 spec is skipped on Node.
- [ ] **Step 6: Prove local Q7 in `/tmp`.** Recheck installed `node_modules/@cloudflare/vite-plugin` preview/request-handler code and Miniflare's `dist/src/workers/core/entry.worker.js`. The inspected plugin `2.2.0` forwards preview requests to `miniflare.dispatchFetch`; Miniflare `5.20261216.0` takes `request.cf.clientIp` from the workerd connection and sets `CF-Connecting-IP` when missing. The adapter reads/validates that header, so local `clientAddress` is expected to be the bridge's loopback address (normally `127.0.0.1`, not the external browser's address). Temporarily inspect the received header and `context.clientAddress` in two real contexts; record the exact observed value, stable hash and passing login-throttling e2e results, not just the expectation. If synthesis is absent/unstable, accept parent Q7's fallback: `scripts/e2e-cloudflare.mjs` starts a loopback-only proxy on 4399 to preview on a private ephemeral port and **overwrites** `cf-connecting-ip` with `127.0.0.1` on every forwarded request. Preserve the served origin/Host for forms. Prove the adapter then returns `127.0.0.1` and all throttling tests still pass; otherwise stop/ask. Remove diagnostics and keep injection in the e2e runner only; do not change production header trust.
- [ ] **Step 7: Forward** Docker `-e E2E_TARGET`; choose `pnpm e2e:cf` or unchanged `pnpm e2e`, forward args. Per-checkout Cloudflare output/state/type volumes prevent Linux overwriting host artifacts; prove cold frozen install supplies Linux workerd, not host node_modules. Run full `pnpm e2e:docker` and `E2E_TARGET=cloudflare pnpm e2e:docker`; record counts/no Cloudflare skips, recheck both bundles.
- [ ] **Step 8: Run** `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` → `EXIT=0`. **Commit** `git commit -m "feat(test): run local D1 preview and e2e on both targets"`

---

### Task 2.6: Quality CI and documentation

Parent Task 2.6; separate docs commit, no deploy job.

**Files:**

- Modify: `.github/workflows/quality.yml`, `docs/playbook/{environment,testing}.md`, `README.md`
- Create: `test/scripts/quality-cloudflare.test.ts`

**Interfaces:** Quality requires both e2e/bundle targets and D1 without skips; preserve pinned setup/audit/image/concurrency.

- [ ] **Step 1: Write failing guard** (normal Vitest/Node imports; execution evidence still required):

```ts
test("Quality covers both targets", () => {
  const yml = readFileSync(".github/workflows/quality.yml", "utf8");
  const commands = [
    "e2e-cloudflare:",
    "pnpm e2e:cf",
    "check-bundle.mjs node",
    "check-bundle.mjs cloudflare",
  ];
  for (const text of commands) expect(yml).toContain(text);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/scripts/quality-cloudflare.test.ts`. Expected FAIL: workerd job absent.
- [ ] **Step 3: Implement** Node checker after `pnpm e2e`; new `e2e-cloudflare` job copies current pinned actions/frozen install/browser cache/Chromium-deps, runs `pnpm e2e:cf` then Worker checker, distinct failure artifacts. Generate types before clean-checkout `pnpm check`; D1 startup errors fatal in CI. No token/continue-on-error/deploy.

```yaml
# New job: copy existing pinned setup/install/browser steps before these run steps.
e2e-cloudflare:
  runs-on: ubuntu-latest
  timeout-minutes: 20
  steps:
    # Existing setup steps copied verbatim here.
    - name: Run Cloudflare e2e
      run: pnpm e2e:cf
    - name: Check Worker bundle
      run: node scripts/check-bundle.mjs cloudflare
```

- [ ] **Step 4: Run** both Docker suites/checkers, `bash scripts/image-smoke.sh` (also inspect prod-only runtime image for no workerd/Miniflare), then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` → `EXIT=0`; review workflow against siblings. **Commit** `git commit -m "ci: check Node and Cloudflare build targets"`
- [ ] **Step 5: Write docs separately.** In environment.md, document `cf` (no preview/execute subcommands), the proved migration/type-generation commands, ignored state and both Docker commands/ports. In testing.md, explain both suites/checkers, startup-only local D1 skips (never CI), and the new local-D1 spec's Node-only skip. In README, document target/scripts, build-only DEPLOY_TARGET versus test-only E2E_TARGET, unchanged runtime environment, `.dev.vars.example` and account-free local use. Production, CPU and remote Q7 remain in phase 3.
- [ ] **Step 6: Run** `pnpm dlx prettier@3 --check docs/playbook/environment.md docs/playbook/testing.md README.md` and this phase file's Prettier check; `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` → `EXIT=0`.
- [ ] **Step 7: Commit** `git commit -m "docs: document local Cloudflare target and verification"`

---

## Phase done when

- Q1/Q2/Q3/Q4/local Q7 proofs pass with pinned Evidence; unresolved API/fallback conflicts go to owner, never silently change parent. Both platforms typecheck from clean checkout.
- Node/Cloudflare builds, migrated preview, both bundle checks (< 3 MB gzip), `pnpm check`, both full Docker e2e suites and image smoke exit 0. CI D1 has zero skips; record real counts/size/flags.
- No production resources/secrets/deploy/password change; CPU/production client-address gates remain phase 3.
- PR `YYYY.MM.DD - Cloudflare Build Target`, body Summary / Evidence / Merge Danger. **Merge Danger:** build tooling/native dev binaries, D1 parity/preview persistence; Node default retained, no schema/production env change expected.
