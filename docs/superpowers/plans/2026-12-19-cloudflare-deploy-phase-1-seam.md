# Cloudflare Deploy Phase 1: Platform Seam Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Revision notes (2026-12-19, pre-implementation dry run on `master` dab3e0b, scratch worktree):** Tasks 1.1–1.2
> ran as written; `pnpm check` EXIT=0 after each task, `pnpm build` clean, no `#platform` left in `dist/server`.
> Vitest 313 → 315 → 317. `DrizzleD1Database` type import needs no `@cloudflare/workers-types`. No caller outside
> fact 5 (`scripts/`, `e2e/`, Dockerfile, `astro.config.mjs` checked). Fixes: Task 1.1 keeps the `createDb` test
> import on the old path until Step 3 (else Step 2 also fails with TS2307); snippets merge into existing files; run
> `pnpm format` before each gate (snippets are not Biome-formatted); `storage.test.ts` import note moved to its
> bullet; branch is the existing `20261219-portfolio-v5-cloudflare-deploy-phase-1-seam`.

> **Implementation notes (after final review):** the source guard in `test/db/client.test.ts` became
> `runtimeDriverImports()`, which flags any statement naming `@libsql/*` or `drizzle-orm/(libsql|d1)` that is not
> `import type`/`export type` (bare, dynamic, subpath and single-quoted imports included), with its own cases, and reads
> `client.ts` via `import.meta.url`. `Db` no longer borrows `batch` from `LibSQLDatabase`: `client.ts` names no driver
> module at all. Parent "Shared contracts → Db" updated to match. Vitest 328.

**Goal:** Put the database driver and file storage behind one build-time platform module, with a `Db` type both libsql
and D1 satisfy, without changing what the Node site does.

**Usable result:** The same Node site, Docker image and e2e suite as today. `src/lib/server/db/client.ts` no longer
loads libsql at runtime, and `context.ts` gets its database and storage from `#platform`, so phase 2 can add a second
target by adding one file and one alias.

**Architecture:** `createDb` moves to `src/lib/server/node/db.ts`. `src/lib/server/platform.ts` declares the
`Platform` contract; `src/lib/server/node/platform.ts` implements it with libsql and `fsStorage`. `package.json`
`imports` maps `#platform` to the Node file, so TypeScript, Vitest and `astro build` resolve it with no config.

**Tech Stack:** Astro 7.5 (`@astrojs/node`), Drizzle ORM 0.45.4, `@libsql/client` 0.18, Vitest 5 (`expectTypeOf`),
Biome 2.6.

**Spec:** `docs/superpowers/specs/2026-12-19-cloudflare-deploy-design.md` (§2 Platform seam)

**Phase index:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-19-cloudflare-deploy.md`, Tasks 1.1–1.3 and the Db, Platform,
Module resolution and Storage contracts. The parent wins on conflict.

**Branch:** `20261219-portfolio-v5-cloudflare-deploy-phase-1-seam` (already created from `master` dab3e0b). One phase,
one PR.

## Global Constraints

- No behavior change. `pnpm build` still emits `dist/server/entry.mjs`; `pnpm start`, `scripts/migrate.mjs`,
  `scripts/backup.mjs`, the Dockerfile and `compose.yaml` are untouched.
- `context.ts` keeps its exports and signatures: `getDb(): Db`, `getStorage(): Storage`, `siteUrl(): URL`,
  `getMailer(): Mailer`, `contactSettings(): ContactSettings`, and stays the only reader of `astro:env`.
- Only `context.ts` (and tests) import `#platform`. Nothing outside `src/lib/server/node/**` imports from that folder except
  tests and `context.ts` through `#platform`.
- `src/lib/server/db/client.ts` has only type imports from `drizzle-orm/libsql` and `drizzle-orm/sqlite-core`, and no
  import of `@libsql/client`.
- No new dependency. No Cloudflare package in this phase.
- `pnpm check` passes after every task (read the real exit code; `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`).
  Before handing back: `pnpm e2e:docker` and `bash scripts/image-smoke.sh` pass.
- One commit per task, `type(scope): summary`; docs in their own commit.

## Verified facts this phase relies on (parent "Verified facts")

- Fact 2: the shared `Db` type passes `astro check` on the whole repo only if `createDb` returns
  `LibSQLDatabase<typeof schema>` (`drizzle-orm/libsql/migrator` needs the concrete type in `test/helpers/db.ts`).
- Fact 4: `src/pages/healthz.ts` imports `databaseReady` from `db/client.ts`; that is why `createDb` leaves the file.
- Fact 5: `createDb` callers are `context.ts`, `test/helpers/db.ts`, `test/db/migrate.test.ts`,
  `test/db/client.test.ts`, `test/pages/healthz.test.ts`.
- Fact 14: `"imports": { "#platform": "./src/lib/server/node/platform.ts" }` resolves in `astro check`, Vitest and
  `pnpm build` with no other config.
- `fsStorage` callers: `context.ts`, `test/server/storage.test.ts`. `contentTypeOf` is private to
  `src/lib/server/node/fs-storage.ts` today.

## Review Focus

- **A runtime libsql import creeps back into `db/client.ts`** (e.g. a non-type `import { LibSQLDatabase }`, or a
  helper that calls `createClient`) → phase 2's Workers bundle pulls libsql. Pinned by the source-guard test in Task
  1.1.
- **`Db` drifts back to libsql-only** (a `$client` member, or `run()` typed as libsql's `ResultSet`) → shared code
  starts relying on libsql results and breaks on D1 in phase 2. Pinned by the `expectTypeOf` tests in Task 1.1 (D1
  fits `Db`; `Db["run"]` resolves to `unknown`).
- **`#platform` resolves to something other than the Node file in tests or the Node build** → wrong driver in Docker.
  Pinned by the platform test importing `#platform` (Task 1.2) and by `pnpm e2e:docker` + image smoke.
- **`/healthz` stops answering 503 when the database cannot open** after `getDb()` moves into the platform module.
  Pinned by the existing `test/pages/healthz.test.ts` (kept, imports updated).
- **Upload served with a different content type** after `contentTypeOf` moves. Pinned by the moved
  `contentTypeOf` cases plus the existing fs-storage round-trip test (Task 1.2).

---

### Task 1.1: Shared `Db` type and `createDb` move

Parent Task 1.1.

**Files:**

- Modify: `src/lib/server/db/client.ts`
- Create: `src/lib/server/node/db.ts`
- Modify: `src/lib/server/context.ts` (import path only)
- Modify: `test/helpers/db.ts`, `test/db/migrate.test.ts`, `test/db/client.test.ts`, `test/pages/healthz.test.ts`
  (only `createDb` moves to `src/lib/server/node/db`; `Db` and `databaseReady` stay imported from `db/client`)

**Interfaces:**

- Produces:
  - `src/lib/server/db/client.ts`:
    `export type Db = BaseSQLiteDatabase<"async", unknown, typeof schema> & { batch(…) }` (fact 1's signature, from
    `drizzle-orm/batch` types; as shipped after the final review, see Implementation notes) and `databaseReady(db: Db): Promise<boolean>` (body unchanged).
  - `src/lib/server/node/db.ts`: `export function createDb(url: string): LibSQLDatabase<typeof schema>` (body and
    `LOCK_WAIT_MS` doc comment moved unchanged).

- [ ] **Step 1: Write the failing tests** in `test/db/client.test.ts`. Merge into the existing file: keep the
      busy-wait test and its imports (`createDb` stays on `../../src/lib/server/db/client` until Step 3), add only
      the new imports and tests below.

```ts
import { readFile } from "node:fs/promises";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { expect, expectTypeOf, test } from "vitest";
import type { Db } from "../../src/lib/server/db/client";
import type * as schema from "../../src/lib/server/db/schema";

test("both drivers' databases fit the shared, driver-neutral Db type", () => {
  expectTypeOf<LibSQLDatabase<typeof schema>>().toExtend<Db>();
  expectTypeOf<DrizzleD1Database<typeof schema>>().toExtend<Db>();
  // Driver-neutral: run() results are not libsql's ResultSet. Fails to type-check on today's Db.
  expectTypeOf<Awaited<ReturnType<Db["run"]>>>().toBeUnknown();
});

test("db/client.ts loads no database driver at runtime", async () => {
  const source = await readFile("src/lib/server/db/client.ts", "utf8");
  expect(source).not.toMatch(/from "@libsql\/client"/);
  // Only `import type` may name a driver module.
  expect(source).not.toMatch(
    /^(import|export) (?!type )[^;]*from "drizzle-orm\/(libsql|d1)[/"]/m,
  );
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/db/client.test.ts` and `pnpm typecheck`. Expected: the source-guard test
      FAILS (client.ts imports `@libsql/client`); `typecheck` FAILS on the `toBeUnknown` line only (D1 already fits
      today's `LibSQLDatabase`-based `Db`, verified).

- [ ] **Step 3: Implement.** Move `createDb` and `LOCK_WAIT_MS` to `src/lib/server/node/db.ts` with return type
      `LibSQLDatabase<typeof schema>`. Rewrite `client.ts` to the `Db` type above (both imports `import type`) plus
      `databaseReady`. Point the five callers at the new path (`context.ts`: `./node/db`; every test
      file, `test/helpers/db.ts` included: `../../src/lib/server/node/db`). Only `createDb` moves: split imports
      such as `import { createDb, type Db } from ".../db/client"` into two lines.

- [ ] **Step 4: Run** `pnpm format`, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`
      (dry run: 315 tests).

- [ ] **Step 5: Commit** `git commit -m "refactor(db): shared Db type for libsql and D1"`

---

### Task 1.2: Platform contract and `#platform` import

Parent Task 1.2.

**Files:**

- Create: `src/lib/server/platform.ts`, `src/lib/server/node/platform.ts`
- Modify: `package.json` (`imports`), `src/lib/server/context.ts`, `src/lib/server/storage.ts`,
  `src/lib/server/node/fs-storage.ts`
- Test: `test/server/storage.test.ts`, create `test/server/platform.test.ts`

**Interfaces:**

- Consumes: `Db` (Task 1.1), `createDb` from `./db` inside `node/`, `fsStorage`.
- Produces:
  - `src/lib/server/platform.ts` (types only) and `src/lib/server/node/platform.ts`:

    ```ts
    // platform.ts
    export interface PlatformConfig {
      /** From DATA_DIR; ignored on Cloudflare. */
      dataDir: string;
    }
    export interface Platform {
      openDb(config: PlatformConfig): Db;
      openStorage(config: PlatformConfig): Storage;
    }

    // node/platform.ts
    export function openDb({
      dataDir,
    }: PlatformConfig): LibSQLDatabase<typeof schema>; // createDb(`file:${dataDir}/portfolio.db`)
    export function openStorage({ dataDir }: PlatformConfig): Storage; // fsStorage(`${dataDir}/uploads`)
    ({ openDb, openStorage }) satisfies Platform;
    ```

  - `package.json`: `"imports": { "#platform": "./src/lib/server/node/platform.ts" }`.
  - `src/lib/server/storage.ts`: `export function contentTypeOf(key: string): string` (map and fallback moved from
    `fs-storage.ts` unchanged).
  - `context.ts`: `getDb()` → `db ??= openDb({ dataDir: DATA_DIR })`; `getStorage()` →
    `storage ??= openStorage({ dataDir: DATA_DIR })`; imports from `#platform`; no `./node/*` import left. Replace the
    header comment's "The Workers phase swaps these bodies…" line with: "Database and storage come from `#platform`,
    picked at build time (`package.json` `imports`; the Cloudflare build aliases it)."

- [ ] **Step 1: Write the failing tests**

`test/server/storage.test.ts` gains (add `contentTypeOf` to the existing `../../src/lib/server/storage` import):

```ts
test("contentTypeOf maps known extensions case-insensitively, else octet-stream", () => {
  expect(contentTypeOf("a.JPG")).toBe("image/jpeg");
  expect(contentTypeOf("a.png")).toBe("image/png");
  expect(contentTypeOf("a.webp")).toBe("image/webp");
  expect(contentTypeOf("a.avif")).toBe("image/avif");
  expect(contentTypeOf("x.pdf")).toBe("application/pdf");
  expect(contentTypeOf("x.bin")).toBe("application/octet-stream");
  expect(contentTypeOf("noext")).toBe("application/octet-stream");
});
```

`test/server/platform.test.ts` (new file):

```ts
import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, openStorage } from "#platform";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, test } from "vitest";
import { databaseReady } from "../../src/lib/server/db/client";

test("#platform is the Node platform: libsql file and uploads folder under dataDir", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "portfolio-platform-"));
  const db = openDb({ dataDir });
  await migrate(db, { migrationsFolder: "drizzle" }); // drizzle-orm/libsql/migrator
  expect(await databaseReady(db)).toBe(true);
  expect((await stat(join(dataDir, "portfolio.db"))).isFile()).toBe(true);
  const storage = openStorage({ dataDir });
  await storage.put(
    "0123456789abcdef0123456789abcdef.png",
    Uint8Array.of(1),
    "image/png",
  );
  expect(await readdir(join(dataDir, "uploads"))).toEqual([
    "0123456789abcdef0123456789abcdef.png",
  ]);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/server`. Expected: FAIL (`contentTypeOf` not exported; `#platform` not
      resolvable).

- [ ] **Step 3: Implement** the files and changes listed in Interfaces. `fs-storage.ts` imports `contentTypeOf` from
      `../storage` and drops its local copy.

- [ ] **Step 4: Run** `pnpm format`, then `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`
      (dry run: 317 tests). Then
      `grep -n "node/" src/lib/server/context.ts` prints nothing.

- [ ] **Step 5: Run the Node target end to end.** `pnpm e2e:docker` (start Docker Desktop first if `docker info`
      fails) and `bash scripts/image-smoke.sh`. Expected: both exit 0, same test count as `master`. Then
      `pnpm build && grep -rn "#platform" dist/server` prints nothing (the import was resolved at build; the host
      `dist/` must be rebuilt because `e2e:docker` builds into a Docker volume).

- [ ] **Step 6: Commit** `git commit -m "refactor(server): platform module behind #platform"`

---

### Task 1.3: Docs

Parent Task 1.3.

**Files:**

- Modify: `docs/playbook/stack.md` (portability bullet near line 15), `README.md` (portability paragraph, line ~122)

- [ ] **Step 1: Write.** stack.md: add a bullet after the portability rule: "Platform seam: `context.ts` gets `openDb` /
      `openStorage` from `#platform` (`package.json` `imports`, Node file by default). Platform code lives only in
      `src/lib/server/node/**` and (from the Cloudflare phase) `src/lib/server/cloudflare/**`; nothing else imports
      them. `Db` in `db/client.ts` is driver-neutral: type-only driver imports, no `ResultSet`/`$client` use in shared
      code." README: extend the portability paragraph with one sentence naming `#platform` and
      `src/lib/server/node/platform.ts`.

- [ ] **Step 2: Run** `pnpm dlx prettier@3 --check docs/playbook/stack.md README.md` and `pnpm check`. Expected: both
      pass.

- [ ] **Step 3: Commit** `git commit -m "docs: platform seam rule"`

---

## Phase done when

- `pnpm check` exit 0; `pnpm e2e:docker` and `bash scripts/image-smoke.sh` exit 0, test counts recorded in the PR
  Evidence.
- `src/lib/server/db/client.ts` has type-only driver imports; `context.ts` imports no `./node/*` path.
- PR `YYYY.MM.DD - Cloudflare Platform Seam`, Merge Danger: none expected (refactor, no schema or env change).
