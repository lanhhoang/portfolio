# Portfolio v5 Phase 2: Data Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the app its database, file storage and content rules: the full Drizzle schema with a committed first migration applied on every start, the storage adapter, crypto helpers, slug/markdown/upload pipelines, the publishing rules and the core public read queries, all tested against an in-memory SQLite database.

**Usable result:** `pnpm start` (and the Docker image) creates `DATA_DIR/portfolio.db` and `DATA_DIR/uploads/`, applies migrations, then serves; `/healthz` answers 200 only after a real query against the migrated schema. Later phases call `getDb()`, `getStorage()`, `publicWhere`, `applyIntent`, `checkPublishOrder`, `renderMarkdown`, `validateUpload`, the public queries and `createTestDb()` + fixture builders without writing any SQL plumbing. No new pages yet.

**Architecture:** One Drizzle schema (`src/lib/server/db/schema.ts`, camelCase in TS, snake_case in SQL) compiled to SQL by `drizzle-kit generate` into `drizzle/`. At runtime `scripts/migrate.mjs` (plain ESM, Node only) applies `drizzle/` through `drizzle-orm/libsql/migrator` before `dist/server/entry.mjs` starts. Domain modules are plain TypeScript taking `db: Db` and `now: Date` as arguments; only `src/lib/server/context.ts` reads `astro:env/server` and builds the singletons. Tests build a fresh `:memory:` database per test with `createTestDb()`.

**Tech Stack:** Drizzle ORM 0.45 + drizzle-kit 0.31, `@libsql/client` 0.18, marked 18 + marked-highlight 2 + highlight.js 11 (`lib/common`), sanitize-html 2.18, Web Crypto, Vitest 5, Astro 7.5 endpoints.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§3 portability, §5 adapters and CPU budget, §7 content model, publishing and markdown, §10 uploads, §11 migrations on start and `/healthz`, §13 testing)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts this phase implements (database schema, `Db`/`createDb`, composition root, storage, uploads, crypto, publishing, slug and markdown, public queries). The parent wins on conflict; edit both in one commit.

**Branch:** `20261215-portfolio-v5-phase-2-data-layer` (already created from `master` at `bfa168a`, after Phase 1's PR #97 merged). One phase, one PR.

**Depends on (Phase 1, by contract name):** `src/lib/i18n/locales.ts` (`LOCALES`, `Locale`); `astro.config.mjs` `env.schema` with `DATA_DIR` (default `"./data"`) and `SITE_URL` (default `"http://localhost:4321"`); `biome.json` with the `noNodejsModules`/`noProcessGlobal` override on `src/**` minus `src/lib/server/node/**` and `drizzle` in its ignore list; `vitest.config.ts` (`getViteConfig`, `test/**/*.test.ts`); `src/pages/healthz.ts` (static 200); `playwright.config.ts` with a `webServer` that runs the built server; `Dockerfile` (`base`/`build`/`runtime`, uid 65532, `ENTRYPOINT ["tini", "--"]`, `CMD ["node", "dist/server/entry.mjs"]`); `scripts/image-smoke.sh`; `package.json` scripts from the parent's Scripts contract with `start` = `node dist/server/entry.mjs`.

## Checked (spike, 2026-12-14)

Every code block in Tasks 2.1–2.7 was run in a throwaway copy of the spike app (`/tmp/v5spike/p2`, same dependency versions as the parent's toolchain facts) and passed: 46 Vitest tests, `biome check` on every new file, `astro check` with no errors in these files, `astro build`. Specifically verified:

1. `drizzle-kit generate --name init` turns the schema into one migration `drizzle/<timestamp>_init.sql` with 21 tables, every unique index and FK `ON DELETE cascade`; rerunning prints "No schema changes, nothing to migrate".
2. `migrate()` from `drizzle-orm/libsql/migrator` applies it to `:memory:` (in Vitest) and to a `file:` database (via `scripts/migrate.mjs`, twice, idempotent). `foreign_keys` is on (cascade delete test passes).
3. `publicWhere(postTranslations, now).toSQL()` compiles to `("post_translations"."state" = ? or ("post_translations"."state" = ? and "post_translations"."scheduled_at" <= ?))` with params `["published", "scheduled", now.getTime()]`.
4. `LIKE … ESCAPE '\'` with `%`, `_`, `\` escaped: `100%` does not match `1000`, `snake_case` does not match `snakeXcase`, a literal backslash matches; SQLite `LIKE` is ASCII case-insensitive.
5. `db.batch([...])` with a duplicate primary key rejects and leaves no row behind.
6. Markdown: raw block and inline HTML are dropped (`renderer.html → ""`), `javascript:`, `JaVaScRiPt:`, entity-encoded `&#106;avascript:`, `data:` and `vbscript:` hrefs are stripped to `<a>text</a>`, `img` keeps only `http(s)` or `/media/` sources, highlight.js classes survive sanitizing. Inline `<script>alert(1)</script>` leaves the inert text `alert(1)`; the test asserts that exact output.
7. Magic bytes: JPEG `FF D8 FF`, PNG 8-byte signature, WebP `RIFF….WEBP`, AVIF `….ftypavif|avis`, PDF `%PDF-`; client MIME and filename ignored; an SVG named `x.png` is rejected.
8. **Gotcha:** drizzle's `exists(sql\`select …\`)`renders`exists select …`without parentheses (SQLite syntax error). The tag filter writes`sql\`exists (select …)\`` directly.
9. `astro check` reports `'test' does not exist in type 'UserConfig'` on `vitest.config.ts` unless the file starts with `/// <reference types="vitest/config" />`. Phase 1's `vitest.config.ts` already has it; nothing to do.
10. `pnpm install` of these dependencies under pnpm 12 needs no new `allowBuilds` entry (libsql ships prebuilt binaries as optional dependencies).
11. Docker: the `runtime` stage with prod dependencies plus `drizzle/` and `scripts/migrate.mjs` boots as uid 65532 on an empty volume, the container's command logs `migrate: /data/portfolio.db is up to date`, creates `/data/uploads`, `/healthz` returns 200, `__drizzle_migrations` holds 1 row.
12. Without migrations (`createDb(":memory:")`) `databaseReady` is false and `/healthz` returns 503. With an unopenable `DATA_DIR`, `@libsql/client` 0.18 throws `ConnectionFailed` from `createClient` itself (it runs `SELECT 1` while connecting), so `getDb()` throws before `databaseReady` runs; the handler catches that too (corrected 2026-12-15, see below).

## Reverified against master (2026-12-15)

Tasks 2.1–2.7 were executed literally in a worktree of `master` at `bfa168a` (Phase 1 merged). Every RED and GREEN step matched, `pnpm check` exited 0 (61 tests: Phase 1's 16 minus the deleted healthz case, plus this phase's 46; 64 with the fixes below), `astro build` passed, `bash scripts/image-smoke.sh` printed `… /data writable, migrations 1/1, … stop 143` and `pnpm e2e:docker` passed 8/8. Three changes came out of it and are already written into the tasks below:

1. **`/healthz` gave 500, not 503, on an unopenable data folder** (fact 12). Task 2.2's handler now catches errors from `getDb()`, and the new `test/pages/healthz.test.ts` covers 200, unmigrated 503 and unopenable 503 (it fails against the old handler). Don't call `getDb.mockReset()` in a `beforeEach` there: under Vitest 5 it made the throwing implementation escape the handler's `try`.
2. **Experience order is the owner's manual order** (owner decision 2026-12-15). `listExperience` sorts by `position` asc, then `id` asc, so Phase 4's up/down buttons decide what visitors see. Spec §7 already calls `position` the sort order.
3. **Stale Phase 1 assumptions removed:** `vitest.config.ts` already has the vitest reference, `biome.json` already ignores `drizzle`, `.gitignore` already ignores `data/`, and `playwright.config.ts` already sets `DATA_DIR`. The image-smoke OK line, the Dockerfile comment, the spec's container command and the README sections that would go stale are now pinned explicitly.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders, and `test/middleware.test.ts`, which imports `src/middleware.ts` (resolved by `getViteConfig`).
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `npx --yes prettier@3 --check <file>`.

Phase-specific:

- **Schema changes only through migrations.** Edit `schema.ts`, run `pnpm db:generate`, commit `drizzle/` with it. Never edit a generated SQL file or `drizzle/meta/*` by hand; never delete a committed migration.
- **Generated files stay out of Biome.** `drizzle/` is in `biome.json` `files.includes` as `"!drizzle"` (drizzle-kit writes JSON Biome would reformat).
- **Tests use `createTestDb()`** (fresh `:memory:` database, all migrations) and the fixture builders in `test/helpers/db.ts`. No test touches `./data`.
- **Fixed clock in tests.** Fixtures and assertions use `T0` and `days(n)` from `test/helpers/db.ts`, never `new Date()` without an argument.
- **Code blocks here are Prettier-formatted (80 columns).** After pasting a block, run `pnpm format` so Biome (100 columns) owns the final layout; `pnpm check` runs `format:check`.

## Review Focus (parent items 1, 2, 4; phase-local P1–P3)

1. **Not-yet-due scheduled or draft content leaking** through list, detail, search, tag filter, tag list, sitemap or `hreflang` alternates. Task 2.7 test `"public queries hide drafts and not-yet-due scheduled translations everywhere"` (the sitemap half is Phase 6's).
2. **English-first rule after later edits.** Unpublishing English or rescheduling it later must be rejected while French or Vietnamese is public or scheduled earlier. Task 2.6 test `"checkPublishOrder blocks English changes that would strand other locales"` (the action half is Phase 4's).
3. **Stored XSS through markdown.** Raw HTML, `<script>`, event handlers and `javascript:` links never reach stored HTML. Task 2.5 test `"markdown drops raw html, scripts and javascript links"`.

- **P1. Search terms with LIKE wildcards** (`100%`, `snake_case`, `\`) match literally, never everything. Task 2.7 test `"search escapes LIKE wildcards and matches title, summary or body"`.
- **P2. Disguised uploads** (SVG renamed `.png`, wrong client MIME, empty or oversized file) are rejected by bytes, not by name. Task 2.4 test `"rejects disguised, empty and oversized files"`.
- **P3. Restarting on an existing data folder** must not fail or reapply migrations. Task 2.2 test `"migrate script creates the data folders and is safe to rerun"`.

---

## File map (this phase)

| File                                                                   | Responsibility                                                                                                    |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `package.json`                                                         | New dependencies; `start` prepends `node scripts/migrate.mjs`; `db:generate`                                      |
| `drizzle.config.ts` (new)                                              | drizzle-kit: `sqlite`, schema path, `out: ./drizzle`, `casing: snake_case`                                        |
| `src/lib/server/db/schema.ts` (new)                                    | Every table in the parent's schema contract                                                                       |
| `src/lib/server/db/client.ts` (new)                                    | `type Db`, `createDb(url)`, `databaseReady(db)`                                                                   |
| `drizzle/20261215223230_init.sql`, `drizzle/meta/**`                   | Generated first migration (committed, never hand-edited)                                                          |
| `test/helpers/db.ts` (new)                                             | `createTestDb()`, `T0`, `days()`, fixture builders                                                                |
| `scripts/migrate.mjs` (new)                                            | Creates `DATA_DIR` and `DATA_DIR/uploads`, applies `drizzle/` to `DATA_DIR/portfolio.db`                          |
| `src/lib/server/context.ts` (new)                                      | `getDb()`, `getStorage()`, `siteUrl()` from `astro:env/server` (Phase 7 adds `getMailer()`)                       |
| `src/pages/healthz.ts`                                                 | 200 after `databaseReady(getDb())`, else 503                                                                      |
| `playwright.config.ts`                                                 | `webServer` migrates a fresh `tmp/e2e-data` before starting                                                       |
| `Dockerfile`, `scripts/image-smoke.sh`                                 | Runtime image ships `drizzle/` + `scripts/migrate.mjs`; smoke checks migrations and `/data/uploads`               |
| `src/lib/server/crypto.ts` (new)                                       | `sha256Hex`, `randomToken`, `timingSafeEqual`, `toBase64Url`, `fromBase64Url`, `hashIp`                           |
| `src/lib/server/storage.ts` (new)                                      | `StoredFile`, `Storage`, `memoryStorage()`                                                                        |
| `src/lib/server/node/fs-storage.ts` (new)                              | `fsStorage(dir)` (Node only)                                                                                      |
| `src/lib/content/slug.ts` (new)                                        | `slugify`, `uniqueSlug`                                                                                           |
| `src/lib/content/uploads.ts` (new)                                     | `UploadKind`, `MEDIA_KEY`, `UploadCheck`, `validateUpload`, `contentKey`                                          |
| `src/lib/content/markdown.ts` (new)                                    | `renderMarkdown` (admin save path only)                                                                           |
| `src/lib/server/content/publishing.ts` (new)                           | `publicWhere`, `effectiveDate`, `displayState`, `TranslationTiming`, `checkPublishOrder`, `Intent`, `applyIntent` |
| `src/lib/server/content/public.ts` (new)                               | Public types and queries; `likePattern`                                                                           |
| `test/db/*.test.ts`, `test/content/*.test.ts`, `test/server/*.test.ts` | Vitest for all of the above                                                                                       |
| `test/pages/healthz.test.ts` (new)                                     | `/healthz` 200 / 503 with `getDb` mocked                                                                          |
| `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`             | §11 container command now migrates first                                                                          |
| `README.md`                                                            | Data folder, migrations, `pnpm db:generate`; stale health/start/`DATA_DIR` lines                                  |

## Builder calls made in this plan

- **Index and constraint names** are `<table>_<purpose>` (`post_translations_locale_slug`, `post_translations_public`, …). `admin_sessions.token_hash` gets a named unique index (`admin_sessions_token_hash`) instead of drizzle's generated `…_unique` name.
- **Extra indexes** beyond the parent: `project_images (project_id, position)`, `skills (skill_group_id, position)`, `project_tags (tag_id)`, `post_tags (tag_id)` (the composite primary keys already cover lookups by owner).
- **Singletons** (`profile`, `resume`) use a plain `integer().primaryKey()` (no autoincrement); writers always use id 1. `getProfile` on an empty database returns `{ email: null, links: [], portraitKey: null, translation: null, locales: [] }`.
- **`READ_STATES` and `DELIVERY_STATES`** constants are exported from `schema.ts` next to `STATES`, for Phase 7.
- **`databaseReady(db)`** in `client.ts` (not in the parent): a `select id from profile limit 1` that returns `false` on any error. `/healthz` uses it, so a missing or unmigrated database gives 503, not 200.
- **Migration file name:** `migrations: { prefix: "timestamp" }` in `drizzle.config.ts`, so files are `<UTC YYYYMMDDHHmmss>_<name>.sql`. `pnpm db:generate --name init` → `drizzle/20261215223230_init.sql` (owner decision 2026-12-15; the first migration was regenerated from the same schema, byte-identical SQL). Later migrations use a descriptive `--name`.
- **`scripts/migrate.mjs`** resolves `DATA_DIR` from `process.env.DATA_DIR || "./data"` (same default as the env schema), resolves `drizzle/` relative to the script (so the working directory does not matter), and logs one line.
- **e2e data:** `playwright.config.ts` deletes and re-migrates `tmp/e2e-data` on every run, so e2e always starts from an empty database.
- **`fsStorage`** takes `basename(key)` so a key can never leave the uploads folder; `get` on a missing file returns `null`; `delete` on a missing file is a no-op (same for `memoryStorage`). `memoryStorage` copies bytes in and out.
- **`timingSafeEqual`** returns `false` immediately for different lengths (lengths are not secret for hashes of fixed size); equal lengths are compared without early exit.
- **Upload errors** (admin, English): `"Choose a file to upload."`, `"File is larger than 5 MB."` / `"File is larger than 10 MB."`, `"File must be JPEG, PNG, WebP or AVIF."` / `"File must be PDF."`. Size is checked before reading bytes; 5 MB = 5 × 1024 × 1024 bytes (exactly 5 MB passes).
- **Slug:** `œ`/`Œ` → `oe`, `æ`/`Æ` → `ae`, `đ`/`Đ` → `d` before NFD; non-Latin scripts become `untitled`; after the 80-character cut, a trailing `-` is trimmed.
- **Markdown:** GFM on (tables, strikethrough, task-list checkboxes kept as disabled checkbox inputs); `h1`, `h2`, `img`, `del`, `span` added to sanitize-html's default tags (which already include `h3`–`h6`); only `hljs`/`language-*` classes on `code` and `hljs-*` on `span` survive; `img` without an `http(s)` or `/media/` source is removed entirely.
- **`applyIntent`:** `publish` on a due schedule keeps `scheduledAt` as `publishedAt` (the date visitors already saw); `publish` on a not-yet-due schedule publishes now. `schedule` rejects a time `<= now` with `"Schedule a time in the future."` and a missing time with `"Choose a date and time to schedule."`. `draft` and `unpublish` behave the same.
- **`checkPublishOrder`:** equal dates are allowed (en and fr published in the same save); when no English translation exists, every public or scheduled non-English translation is blocking. Blocking locales come back in input order.
- **Ordering:** `listProjects` = featured (`featured_position` asc) first, then effective date desc, then id desc. `listPosts` = effective date desc, then id desc. Effective date in SQL is `coalesce(published_at, scheduled_at)`, which equals `effectiveDate()` for rows that pass `publicWhere` because `applyIntent` clears the other column. `listExperience` = `position` asc, then `id` asc: the owner's manual order from Phase 4's up/down buttons, as spec §7 says (owner decision 2026-12-15; earlier drafts sorted current-first by date). Tags on cards are sorted by name; tags without a translation in the locale are omitted. `alternates` are in `LOCALES` order.
- **Search:** `likePattern(q)` is exported from `public.ts` (unit-tested); a blank `q` means no filter; matching is SQLite's ASCII case-insensitive `LIKE`.
- **`listTags`** returns distinct tags of public items in that locale, sorted by name.

---

## Phase 2: Data layer

### Task 2.1: Schema, first migration and the test database

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml` (dependencies, `db:generate` script). `vitest.config.ts` and `biome.json` already have what this phase needs (Checked 9; `"!drizzle"` is in `files.includes`).
- Create: `drizzle.config.ts`, `src/lib/server/db/schema.ts`, `src/lib/server/db/client.ts`, `drizzle/<timestamp>_init.sql`, `drizzle/meta/_journal.json`, `drizzle/meta/<timestamp>_snapshot.json` (generated), `test/helpers/db.ts`
- Test: `test/db/schema.test.ts`

**Interfaces:**

- Consumes: `LOCALES`, `Locale` from `src/lib/i18n/locales.ts` (Phase 1).
- Produces (`schema.ts`): table objects `projects`, `projectImages`, `projectTranslations`, `posts`, `postTranslations`, `tags`, `tagTranslations`, `projectTags`, `postTags`, `profile`, `profileTranslations`, `experiences`, `experienceTranslations`, `skillGroups`, `skillGroupTranslations`, `skills`, `resume`, `resumeTranslations`, `contactMessages`, `adminSessions`, `loginAttempts`; constants `LOCALE_VALUES`, `STATES`, `READ_STATES`, `DELIVERY_STATES`; type `PublicationState`.
- Produces (`client.ts`): `type Db = LibSQLDatabase<typeof schema>`, `createDb(url: string): Db`, `databaseReady(db: Db): Promise<boolean>`.
- Produces (`test/helpers/db.ts`), used by every later phase's Vitest:

```ts
export const T0: Date; // 2026-06-01T12:00:00Z
export function days(n: number, from?: Date): Date; // T0 (or from) + n days
export function createTestDb(): Promise<Db>; // fresh :memory: + all migrations
export interface TranslationFixture {
  locale: Locale;
  title: string;
  slug?: string; // default: title lowercased, non [a-z0-9] runs → "-"
  state?: PublicationState; // default "draft"
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  bodyMd?: string;
  bodyHtml?: string; // default `<p>${bodyMd}</p>` when bodyMd is set, else ""
}
export interface ProjectFixture {
  role?: string | null;
  startedOn?: string | null;
  endedOn?: string | null;
  liveUrl?: string | null;
  sourceUrl?: string | null;
  featuredPosition?: number | null;
  coverKey?: string | null;
  translations: (TranslationFixture & { summary?: string })[];
  tagIds?: number[];
  images?: { key: string; alt?: string }[]; // position = index
}
export interface PostFixture {
  coverKey?: string | null;
  translations: (TranslationFixture & { excerpt?: string })[];
  tagIds?: number[];
}
export function makeProject(db: Db, f: ProjectFixture): Promise<number>; // project id
export function makePost(db: Db, f: PostFixture): Promise<number>; // post id
export function makeTag(
  db: Db,
  translations: { locale: Locale; name: string; slug?: string }[],
): Promise<number>; // tag id
export interface ProfileFixture {
  email?: string | null;
  links?: { label: string; url: string }[];
  portraitKey?: string | null;
  translations: {
    locale: Locale;
    displayName: string;
    headline: string;
    intro?: string;
    bioHtml?: string;
    availability?: string;
  }[];
}
export function makeProfile(db: Db, f: ProfileFixture): Promise<void>; // row id 1
export interface ExperienceFixture {
  organization: string;
  organizationUrl?: string | null;
  location?: string;
  startedOn: string;
  endedOn?: string | null;
  position?: number; // default 0
  translations: { locale: Locale; role: string; summaryHtml?: string }[];
}
export function makeExperience(db: Db, f: ExperienceFixture): Promise<number>;
export interface SkillGroupFixture {
  position: number;
  translations: { locale: Locale; name: string }[];
  skills: string[]; // position = index
}
export function makeSkillGroup(db: Db, f: SkillGroupFixture): Promise<number>;
export interface ResumeFixture {
  updatedAt?: Date; // default T0
  translations: {
    locale: Locale;
    title: string;
    description?: string;
    pdfKey?: string | null;
  }[];
}
export function makeResume(db: Db, f: ResumeFixture): Promise<void>; // row id 1
```

All builders insert with `createdAt`/`updatedAt` = `T0` and `bodyMd`/`summaryMd`/`bioMd` = `""` where the fixture has no field for it. Phase 3 adds its own session/attempt rows directly with `db.insert(adminSessions)`/`db.insert(loginAttempts)`; Phase 7 with `db.insert(contactMessages)`.

- [ ] **Step 1: Add dependencies and the generate script.**

```bash
pnpm add drizzle-orm@^0.45.4 @libsql/client@^0.18.0 marked@^18.4.1 marked-highlight@^2.2.4 highlight.js@^11.12.0 sanitize-html@^2.18.2
pnpm add -D drizzle-kit@^0.31.11 @types/sanitize-html@^2.16.2
```

Expected: install finishes without an "ignored build scripts" error (Checked 10). If pnpm's `minimumReleaseAge` blocks a just-released version, add that package to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` (parent fact 2). In `package.json` `scripts`, add `"db:generate": "drizzle-kit generate"` after `test` (Phase 1 left it out; the parent's Scripts contract lists it).

- [ ] **Step 2: Write the failing schema test** `test/db/schema.test.ts`:

```ts
import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { LOCALES } from "../../src/lib/i18n/locales";
import {
  LOCALE_VALUES,
  posts,
  postTranslations,
  profile,
} from "../../src/lib/server/db/schema";
import { createTestDb, makePost, T0 } from "../helpers/db";

describe("schema", () => {
  test("migrations create every contract table", async () => {
    const db = await createTestDb();
    const rows = await db.all<{ name: string }>(
      sql`select name from sqlite_master where type = 'table' and name not like '\\_\\_%' escape '\\' and name != 'sqlite_sequence' order by name`,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "admin_sessions",
      "contact_messages",
      "experience_translations",
      "experiences",
      "login_attempts",
      "post_tags",
      "post_translations",
      "posts",
      "profile",
      "profile_translations",
      "project_images",
      "project_tags",
      "project_translations",
      "projects",
      "resume",
      "resume_translations",
      "skill_group_translations",
      "skill_groups",
      "skills",
      "tag_translations",
      "tags",
    ]);
  });

  test("schema locales match the app locales", () => {
    expect(LOCALE_VALUES).toEqual(LOCALES);
  });

  test("columns are snake_case in SQL", async () => {
    const db = await createTestDb();
    const columns = await db.all<{ name: string }>(
      sql`pragma table_info(post_translations)`,
    );
    expect(columns.map((c) => c.name)).toEqual([
      "id",
      "post_id",
      "locale",
      "title",
      "slug",
      "excerpt",
      "body_md",
      "body_html",
      "state",
      "scheduled_at",
      "published_at",
      "updated_at",
    ]);
  });

  test("a slug is unique per locale and a locale once per post", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [{ locale: "en", title: "Hello", slug: "hello" }],
    });
    await expect(
      makePost(db, {
        translations: [{ locale: "en", title: "Other", slug: "hello" }],
      }),
    ).rejects.toThrow();
    const id = await makePost(db, {
      translations: [{ locale: "fr", title: "Bonjour", slug: "hello" }],
    });
    await expect(
      db.insert(postTranslations).values({
        postId: id,
        locale: "fr",
        title: "x",
        slug: "x",
        updatedAt: T0,
      }),
    ).rejects.toThrow();
  });

  test("deleting a post cascades to its translations", async () => {
    const db = await createTestDb();
    await makePost(db, { translations: [{ locale: "en", title: "Hello" }] });
    await db.delete(posts);
    expect(await db.select().from(postTranslations)).toEqual([]);
  });

  test("batch rolls back every statement when one fails", async () => {
    const db = await createTestDb();
    await expect(
      db.batch([
        db.insert(profile).values({ id: 1, updatedAt: T0 }),
        db.insert(profile).values({ id: 1, updatedAt: T0 }),
      ]),
    ).rejects.toThrow();
    expect(await db.select().from(profile)).toEqual([]);
  });
});
```

- [ ] **Step 3: Run it to verify RED.**

Run: `pnpm vitest run test/db/schema.test.ts`
Expected: FAIL, `Cannot find module '../helpers/db'` (and `../../src/lib/server/db/schema`).

- [ ] **Step 4: Write the schema** `src/lib/server/db/schema.ts`:

```ts
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const LOCALE_VALUES = ["en", "fr", "vi"] as const;
export const STATES = ["draft", "scheduled", "published"] as const;
export type PublicationState = (typeof STATES)[number];
export const READ_STATES = ["unread", "read", "archived"] as const;
export const DELIVERY_STATES = ["pending", "delivered", "failed"] as const;

const id = () => integer().primaryKey({ autoIncrement: true });
const timestamp = () => integer({ mode: "timestamp_ms" });
const locale = () => text({ enum: LOCALE_VALUES }).notNull();
const state = () => text({ enum: STATES }).notNull().default("draft");

// Projects

export const projects = sqliteTable("projects", {
  id: id(),
  role: text(),
  startedOn: text(),
  endedOn: text(),
  liveUrl: text(),
  sourceUrl: text(),
  featuredPosition: integer(),
  coverKey: text(),
  createdAt: timestamp().notNull(),
  updatedAt: timestamp().notNull(),
});

export const projectImages = sqliteTable(
  "project_images",
  {
    id: id(),
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text().notNull(),
    alt: text().notNull().default(""),
    position: integer().notNull(),
  },
  (t) => [index("project_images_project").on(t.projectId, t.position)],
);

export const projectTranslations = sqliteTable(
  "project_translations",
  {
    id: id(),
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    slug: text().notNull(),
    summary: text().notNull().default(""),
    bodyMd: text().notNull().default(""),
    bodyHtml: text().notNull().default(""),
    state: state(),
    scheduledAt: timestamp(),
    publishedAt: timestamp(),
    updatedAt: timestamp().notNull(),
  },
  (t) => [
    uniqueIndex("project_translations_project_locale").on(
      t.projectId,
      t.locale,
    ),
    uniqueIndex("project_translations_locale_slug").on(t.locale, t.slug),
    index("project_translations_public").on(t.locale, t.state, t.publishedAt),
  ],
);

// Posts

export const posts = sqliteTable("posts", {
  id: id(),
  coverKey: text(),
  createdAt: timestamp().notNull(),
  updatedAt: timestamp().notNull(),
});

export const postTranslations = sqliteTable(
  "post_translations",
  {
    id: id(),
    postId: integer()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    slug: text().notNull(),
    excerpt: text().notNull().default(""),
    bodyMd: text().notNull().default(""),
    bodyHtml: text().notNull().default(""),
    state: state(),
    scheduledAt: timestamp(),
    publishedAt: timestamp(),
    updatedAt: timestamp().notNull(),
  },
  (t) => [
    uniqueIndex("post_translations_post_locale").on(t.postId, t.locale),
    uniqueIndex("post_translations_locale_slug").on(t.locale, t.slug),
    index("post_translations_public").on(t.locale, t.state, t.publishedAt),
  ],
);

// Tags

export const tags = sqliteTable("tags", {
  id: id(),
  createdAt: timestamp().notNull(),
});

export const tagTranslations = sqliteTable(
  "tag_translations",
  {
    id: id(),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    locale: locale(),
    name: text().notNull(),
    slug: text().notNull(),
  },
  (t) => [
    uniqueIndex("tag_translations_tag_locale").on(t.tagId, t.locale),
    uniqueIndex("tag_translations_locale_slug").on(t.locale, t.slug),
  ],
);

export const projectTags = sqliteTable(
  "project_tags",
  {
    projectId: integer()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.tagId] }),
    index("project_tags_tag").on(t.tagId),
  ],
);

export const postTags = sqliteTable(
  "post_tags",
  {
    postId: integer()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: integer()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.tagId] }),
    index("post_tags_tag").on(t.tagId),
  ],
);

// Profile (singleton, id = 1)

export const profile = sqliteTable("profile", {
  id: integer().primaryKey(),
  email: text(),
  links: text().notNull().default("[]"),
  portraitKey: text(),
  updatedAt: timestamp().notNull(),
});

export const profileTranslations = sqliteTable(
  "profile_translations",
  {
    id: id(),
    profileId: integer()
      .notNull()
      .references(() => profile.id, { onDelete: "cascade" }),
    locale: locale(),
    displayName: text().notNull(),
    headline: text().notNull(),
    intro: text().notNull().default(""),
    bioMd: text().notNull().default(""),
    bioHtml: text().notNull().default(""),
    availability: text().notNull().default(""),
  },
  (t) => [
    uniqueIndex("profile_translations_profile_locale").on(
      t.profileId,
      t.locale,
    ),
  ],
);

// Experience

export const experiences = sqliteTable("experiences", {
  id: id(),
  organization: text().notNull(),
  organizationUrl: text(),
  location: text().notNull().default(""),
  startedOn: text().notNull(),
  endedOn: text(),
  position: integer().notNull(),
});

export const experienceTranslations = sqliteTable(
  "experience_translations",
  {
    id: id(),
    experienceId: integer()
      .notNull()
      .references(() => experiences.id, { onDelete: "cascade" }),
    locale: locale(),
    role: text().notNull(),
    summaryMd: text().notNull().default(""),
    summaryHtml: text().notNull().default(""),
  },
  (t) => [
    uniqueIndex("experience_translations_experience_locale").on(
      t.experienceId,
      t.locale,
    ),
  ],
);

// Skills

export const skillGroups = sqliteTable("skill_groups", {
  id: id(),
  position: integer().notNull(),
});

export const skillGroupTranslations = sqliteTable(
  "skill_group_translations",
  {
    id: id(),
    skillGroupId: integer()
      .notNull()
      .references(() => skillGroups.id, { onDelete: "cascade" }),
    locale: locale(),
    name: text().notNull(),
  },
  (t) => [
    uniqueIndex("skill_group_translations_group_locale").on(
      t.skillGroupId,
      t.locale,
    ),
  ],
);

export const skills = sqliteTable(
  "skills",
  {
    id: id(),
    skillGroupId: integer()
      .notNull()
      .references(() => skillGroups.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull(),
  },
  (t) => [index("skills_group").on(t.skillGroupId, t.position)],
);

// Resume (singleton, id = 1)

export const resume = sqliteTable("resume", {
  id: integer().primaryKey(),
  updatedAt: timestamp().notNull(),
});

export const resumeTranslations = sqliteTable(
  "resume_translations",
  {
    id: id(),
    resumeId: integer()
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    locale: locale(),
    title: text().notNull(),
    description: text().notNull().default(""),
    pdfKey: text(),
  },
  (t) => [
    uniqueIndex("resume_translations_resume_locale").on(t.resumeId, t.locale),
  ],
);

// Contact

export const contactMessages = sqliteTable(
  "contact_messages",
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    locale: locale(),
    ipHash: text().notNull(),
    readState: text({ enum: READ_STATES }).notNull().default("unread"),
    deliveryState: text({ enum: DELIVERY_STATES }).notNull().default("pending"),
    deliveredAt: timestamp(),
    lastError: text(),
    createdAt: timestamp().notNull(),
  },
  (t) => [
    index("contact_messages_ip").on(t.ipHash, t.createdAt),
    index("contact_messages_read").on(t.readState, t.createdAt),
  ],
);

// Auth

export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: id(),
    tokenHash: text().notNull(),
    createdAt: timestamp().notNull(),
    expiresAt: timestamp().notNull(),
    lastSeenAt: timestamp().notNull(),
  },
  (t) => [uniqueIndex("admin_sessions_token_hash").on(t.tokenHash)],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: id(),
    ipHash: text().notNull(),
    createdAt: timestamp().notNull(),
  },
  (t) => [index("login_attempts_ip").on(t.ipHash, t.createdAt)],
);
```

- [ ] **Step 5: Write `drizzle.config.ts` and `src/lib/server/db/client.ts`.**

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/lib/server/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
  migrations: { prefix: "timestamp" },
});
```

```ts
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

export function createDb(url: string): Db {
  return drizzle(createClient({ url }), { casing: "snake_case", schema });
}

/** True when the database answers a query against the migrated schema. */
export async function databaseReady(db: Db): Promise<boolean> {
  try {
    await db.select({ id: schema.profile.id }).from(schema.profile).limit(1);
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 6: Generate the first migration.**

Run: `pnpm db:generate --name init`
Expected: `21 tables` listed, then `[✓] Your SQL migration file ➜ drizzle/<timestamp>_init.sql 🚀` (UTC `YYYYMMDDHHmmss`; the committed one is `20261215223230_init.sql`). `drizzle/` now holds `<timestamp>_init.sql`, `meta/_journal.json`, `meta/<timestamp>_snapshot.json`. Spot-check: `grep -c "ON DELETE cascade" drizzle/*_init.sql` → `13`; `grep "post_translations_locale_slug" drizzle/*_init.sql` shows `CREATE UNIQUE INDEX … (\`locale\`,\`slug\`)`. Run `pnpm db:generate`again →`No schema changes, nothing to migrate 😴`.

- [ ] **Step 7: Write the test database helper** `test/helpers/db.ts`:

```ts
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { Locale } from "../../src/lib/i18n/locales";
import { createDb, type Db } from "../../src/lib/server/db/client";
import {
  experiences,
  experienceTranslations,
  type PublicationState,
  posts,
  postTags,
  postTranslations,
  profile,
  profileTranslations,
  projectImages,
  projects,
  projectTags,
  projectTranslations,
  resume,
  resumeTranslations,
  skillGroups,
  skillGroupTranslations,
  skills,
  tags,
  tagTranslations,
} from "../../src/lib/server/db/schema";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Fixed clock for fixtures: 2026-06-01T12:00:00Z. */
export const T0 = new Date("2026-06-01T12:00:00Z");
/** T0 shifted by whole days (negative = earlier). */
export function days(n: number, from: Date = T0): Date {
  return new Date(from.getTime() + n * 24 * 60 * 60 * 1000);
}

/** Fresh in-memory database with every migration applied. */
export async function createTestDb(): Promise<Db> {
  const db = createDb(":memory:");
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

export interface TranslationFixture {
  locale: Locale;
  title: string;
  slug?: string; // default: title lowercased, non [a-z0-9] runs → "-"
  state?: PublicationState; // default "draft"
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  bodyMd?: string;
  bodyHtml?: string; // default `<p>${bodyMd}</p>` when bodyMd is set, else ""
}
export interface ProjectFixture {
  role?: string | null;
  startedOn?: string | null;
  endedOn?: string | null;
  liveUrl?: string | null;
  sourceUrl?: string | null;
  featuredPosition?: number | null;
  coverKey?: string | null;
  translations: (TranslationFixture & { summary?: string })[];
  tagIds?: number[];
  images?: { key: string; alt?: string }[];
}
export interface PostFixture {
  coverKey?: string | null;
  translations: (TranslationFixture & { excerpt?: string })[];
  tagIds?: number[];
}

function slugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
function translationValues(t: TranslationFixture) {
  return {
    locale: t.locale,
    title: t.title,
    slug: t.slug ?? slugOf(t.title),
    state: t.state ?? "draft",
    scheduledAt: t.scheduledAt ?? null,
    publishedAt: t.publishedAt ?? null,
    bodyMd: t.bodyMd ?? "",
    bodyHtml: t.bodyHtml ?? (t.bodyMd ? `<p>${t.bodyMd}</p>` : ""),
    updatedAt: T0,
  };
}

/** Inserts a project with its translations, tags and images; returns the project id. */
export async function makeProject(db: Db, f: ProjectFixture): Promise<number> {
  const [row] = await db
    .insert(projects)
    .values({
      role: f.role ?? null,
      startedOn: f.startedOn ?? null,
      endedOn: f.endedOn ?? null,
      liveUrl: f.liveUrl ?? null,
      sourceUrl: f.sourceUrl ?? null,
      featuredPosition: f.featuredPosition ?? null,
      coverKey: f.coverKey ?? null,
      createdAt: T0,
      updatedAt: T0,
    })
    .returning({ id: projects.id });
  for (const t of f.translations) {
    await db.insert(projectTranslations).values({
      projectId: row.id,
      summary: t.summary ?? "",
      ...translationValues(t),
    });
  }
  for (const tagId of f.tagIds ?? []) {
    await db.insert(projectTags).values({ projectId: row.id, tagId });
  }
  for (const [position, image] of (f.images ?? []).entries()) {
    await db.insert(projectImages).values({
      projectId: row.id,
      key: image.key,
      alt: image.alt ?? "",
      position,
    });
  }
  return row.id;
}

/** Inserts a post with its translations and tags; returns the post id. */
export async function makePost(db: Db, f: PostFixture): Promise<number> {
  const [row] = await db
    .insert(posts)
    .values({ coverKey: f.coverKey ?? null, createdAt: T0, updatedAt: T0 })
    .returning({ id: posts.id });
  for (const t of f.translations) {
    await db.insert(postTranslations).values({
      postId: row.id,
      excerpt: t.excerpt ?? "",
      ...translationValues(t),
    });
  }
  for (const tagId of f.tagIds ?? []) {
    await db.insert(postTags).values({ postId: row.id, tagId });
  }
  return row.id;
}

/** Inserts a tag with one translation per entry; slug defaults from name. Returns the tag id. */
export async function makeTag(
  db: Db,
  translations: { locale: Locale; name: string; slug?: string }[],
): Promise<number> {
  const [row] = await db
    .insert(tags)
    .values({ createdAt: T0 })
    .returning({ id: tags.id });
  for (const t of translations) {
    await db.insert(tagTranslations).values({
      tagId: row.id,
      locale: t.locale,
      name: t.name,
      slug: t.slug ?? slugOf(t.name),
    });
  }
  return row.id;
}

export interface ProfileFixture {
  email?: string | null;
  links?: { label: string; url: string }[];
  portraitKey?: string | null;
  translations: {
    locale: Locale;
    displayName: string;
    headline: string;
    intro?: string;
    bioHtml?: string;
    availability?: string;
  }[];
}
/** Inserts the singleton profile row (id 1) and its translations; call once per test db. */
export async function makeProfile(db: Db, f: ProfileFixture): Promise<void> {
  await db.insert(profile).values({
    id: 1,
    email: f.email ?? null,
    links: JSON.stringify(f.links ?? []),
    portraitKey: f.portraitKey ?? null,
    updatedAt: T0,
  });
  for (const t of f.translations) {
    await db.insert(profileTranslations).values({
      profileId: 1,
      locale: t.locale,
      displayName: t.displayName,
      headline: t.headline,
      intro: t.intro ?? "",
      bioMd: "",
      bioHtml: t.bioHtml ?? "",
      availability: t.availability ?? "",
    });
  }
}

export interface ExperienceFixture {
  organization: string;
  organizationUrl?: string | null;
  location?: string;
  startedOn: string;
  endedOn?: string | null;
  position?: number; // default 0
  translations: { locale: Locale; role: string; summaryHtml?: string }[];
}
/** Inserts an experience with its translations; returns the experience id. */
export async function makeExperience(
  db: Db,
  f: ExperienceFixture,
): Promise<number> {
  const [row] = await db
    .insert(experiences)
    .values({
      organization: f.organization,
      organizationUrl: f.organizationUrl ?? null,
      location: f.location ?? "",
      startedOn: f.startedOn,
      endedOn: f.endedOn ?? null,
      position: f.position ?? 0,
    })
    .returning({ id: experiences.id });
  for (const t of f.translations) {
    await db.insert(experienceTranslations).values({
      experienceId: row.id,
      locale: t.locale,
      role: t.role,
      summaryMd: "",
      summaryHtml: t.summaryHtml ?? "",
    });
  }
  return row.id;
}

export interface SkillGroupFixture {
  position: number;
  translations: { locale: Locale; name: string }[];
  skills: string[]; // stored with position = index
}
/** Inserts a skill group, its translations and skills; returns the group id. */
export async function makeSkillGroup(
  db: Db,
  f: SkillGroupFixture,
): Promise<number> {
  const [row] = await db
    .insert(skillGroups)
    .values({ position: f.position })
    .returning({ id: skillGroups.id });
  for (const t of f.translations) {
    await db
      .insert(skillGroupTranslations)
      .values({ skillGroupId: row.id, locale: t.locale, name: t.name });
  }
  for (const [position, name] of f.skills.entries()) {
    await db.insert(skills).values({ skillGroupId: row.id, name, position });
  }
  return row.id;
}

export interface ResumeFixture {
  updatedAt?: Date; // default T0
  translations: {
    locale: Locale;
    title: string;
    description?: string;
    pdfKey?: string | null;
  }[];
}
/** Inserts the singleton résumé row (id 1) and its translations. */
export async function makeResume(db: Db, f: ResumeFixture): Promise<void> {
  await db.insert(resume).values({ id: 1, updatedAt: f.updatedAt ?? T0 });
  for (const t of f.translations) {
    await db.insert(resumeTranslations).values({
      resumeId: 1,
      locale: t.locale,
      title: t.title,
      description: t.description ?? "",
      pdfKey: t.pdfKey ?? null,
    });
  }
}
```

- [ ] **Step 8: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/db/schema.test.ts`
Expected: 6 passed. Then `pnpm check; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 9: Commit.**

```bash
git add package.json pnpm-lock.yaml pnpm-workspace.yaml drizzle.config.ts drizzle src/lib/server/db test/helpers/db.ts test/db/schema.test.ts
git commit -m "feat(db): drizzle schema, first migration and test database"
```

(`pnpm-workspace.yaml` changes only if Step 1 needed a `minimumReleaseAgeExclude` entry; `git add` of an unchanged file is a no-op.)

### Task 2.2: Migrations on start, composition root and a real health check

**Files:**

- Create: `scripts/migrate.mjs`, `src/lib/server/context.ts`
- Modify: `package.json` (`start`), `src/pages/healthz.ts`, `playwright.config.ts` (`webServer.command`), `Dockerfile` (runtime stage and its CMD comment), `scripts/image-smoke.sh`, `test/pages/endpoints.test.ts`, `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§11 container command)
- Test: `test/db/migrate.test.ts`, `test/pages/healthz.test.ts` (new); existing Phase 1 e2e health test; `bash scripts/image-smoke.sh`

**Interfaces:**

- Consumes: `createDb`, `databaseReady`, `Db` (Task 2.1); `DATA_DIR`, `SITE_URL` from `astro:env/server` (Phase 1). `context.ts` starts with `getDb()` and `siteUrl()`; Task 2.3 adds `getStorage()` once `fsStorage` exists.
- Produces: `scripts/migrate.mjs` (run as `node scripts/migrate.mjs`, reads `DATA_DIR`); `package.json` `start` = `node scripts/migrate.mjs && node dist/server/entry.mjs`; `getDb(): Db` (singleton on `file:${DATA_DIR}/portfolio.db`); `siteUrl(): URL` (from `SITE_URL`); `/healthz` → 200 `ok` or 503 `database unavailable`, both `text/plain; charset=utf-8`, `Cache-Control: no-store`.

- [ ] **Step 1: Write the failing migration test** `test/db/migrate.test.ts`:

```ts
import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { createDb, databaseReady } from "../../src/lib/server/db/client";
import { createTestDb } from "../helpers/db";

const run = promisify(execFile);

describe("migrations", () => {
  test("migrate script creates the data folders and is safe to rerun", async () => {
    const dataDir = join(
      await mkdtemp(join(tmpdir(), "portfolio-migrate-")),
      "data",
    );
    const env = { ...process.env, DATA_DIR: dataDir };
    const first = await run("node", ["scripts/migrate.mjs"], { env });
    expect(first.stdout).toContain("portfolio.db is up to date");
    await run("node", ["scripts/migrate.mjs"], { env });
    expect((await stat(join(dataDir, "uploads"))).isDirectory()).toBe(true);
    const db = createDb(`file:${join(dataDir, "portfolio.db")}`);
    expect(await databaseReady(db)).toBe(true);
    const journal = JSON.parse(
      await readFile("drizzle/meta/_journal.json", "utf8"),
    );
    const applied = await db.get<{ n: number }>(
      sql`select count(*) as n from __drizzle_migrations`,
    );
    expect(applied.n).toBe(journal.entries.length);
  });

  test("databaseReady is false before migrations and true after", async () => {
    expect(await databaseReady(createDb(":memory:"))).toBe(false);
    expect(await databaseReady(await createTestDb())).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to verify RED.**

Run: `pnpm vitest run test/db/migrate.test.ts`
Expected: the first test FAILS (`Cannot find module '…/scripts/migrate.mjs'` in the child's stderr); the second passes already.

- [ ] **Step 3: Write `scripts/migrate.mjs`:**

```js
// Applies drizzle/ migrations to `${DATA_DIR}/portfolio.db` before the server
// starts (`pnpm start`). Creates DATA_DIR and DATA_DIR/uploads when missing.
// Plain ESM JavaScript so the runtime image needs no TypeScript tooling.
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

const dataDir = resolve(process.env.DATA_DIR || "./data");
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

await mkdir(resolve(dataDir, "uploads"), { recursive: true });
const client = createClient({
  url: `file:${resolve(dataDir, "portfolio.db")}`,
});
try {
  await migrate(drizzle(client), { migrationsFolder });
  console.log(`migrate: ${dataDir}/portfolio.db is up to date`);
} finally {
  client.close();
}
```

In `package.json` set `"start": "node scripts/migrate.mjs && node dist/server/entry.mjs"`. `.gitignore` already ignores `data/`, where local `pnpm start` writes.

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm vitest run test/db/migrate.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Write `src/lib/server/context.ts`** (Task 2.3 adds `getStorage()` to this file):

```ts
import { DATA_DIR, SITE_URL } from "astro:env/server";
import { createDb, type Db } from "./db/client";

// Composition root: the only module that reads astro:env and picks adapter implementations.
// The Workers phase swaps these bodies for D1/R2 bindings; callers do not change.

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(`file:${DATA_DIR}/portfolio.db`);
  return db;
}

export function siteUrl(): URL {
  return new URL(SITE_URL);
}
```

- [ ] **Step 6: Replace `src/pages/healthz.ts`:**

```ts
import type { APIRoute } from "astro";
import { getDb } from "../lib/server/context";
import { databaseReady } from "../lib/server/db/client";

const headers = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
};

/** 200 once the database opens and the migrated schema answers; 503 otherwise. */
export const GET: APIRoute = async () => {
  let ready = false;
  try {
    ready = await databaseReady(getDb());
  } catch {
    // getDb() throws when the database file cannot be opened.
  }
  return ready
    ? new Response("ok", { headers })
    : new Response("database unavailable", { status: 503, headers });
};
```

`getDb()` sits inside the `try` on purpose: `@libsql/client` 0.18 throws `ConnectionFailed` from `createClient` when the file cannot be opened, before `databaseReady` gets a chance to catch anything (Checked 12).

Delete the `"healthz answers ok without caching"` case (and the now-unused `healthz` import) from Phase 1's `test/pages/endpoints.test.ts`: it calls the handler with no database, which would now open `./data`. Replace it with `test/pages/healthz.test.ts`, which mocks the composition root:

```ts
import type { APIContext } from "astro";
import { expect, test, vi } from "vitest";
import { createDb, type Db } from "../../src/lib/server/db/client";
import { createTestDb } from "../helpers/db";

const getDb = vi.hoisted(() => vi.fn<() => Db>());
vi.mock("../../src/lib/server/context", () => ({ getDb }));

const { GET } = await import("../../src/pages/healthz");

test("healthz answers ok once the migrated database answers", async () => {
  const db = await createTestDb();
  getDb.mockImplementation(() => db);
  const response = await GET({} as APIContext);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("healthz answers 503 before migrations", async () => {
  const db = createDb(":memory:");
  getDb.mockImplementation(() => db);
  expect((await GET({} as APIContext)).status).toBe(503);
});

test("healthz answers 503 when the database cannot open", async () => {
  getDb.mockImplementation(() => {
    throw new Error("ConnectionFailed");
  });
  const response = await GET({} as APIContext);
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("database unavailable");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
```

Each test sets its own implementation; do not add `beforeEach(() => getDb.mockReset())` (under Vitest 5 it made the throwing implementation escape the handler's `try`). Without the `try` around `getDb()`, the last test fails with `Error: ConnectionFailed`.

Phase 1's e2e health test (`e2e/smoke.spec.ts`, "healthz answers ok") asserts 200 and `ok`, which the 200 branch keeps.

- [ ] **Step 7: Make e2e migrate a fresh database.** In `playwright.config.ts`, change `webServer.command` from `"pnpm start"` to `"rm -rf tmp/e2e-data && node scripts/migrate.mjs && node dist/server/entry.mjs"`. `webServer.env` already sets `DATA_DIR: "tmp/e2e-data"`, `PORT`, `HOST` and `SITE_URL`; leave it. `tmp/` is already git-ignored.

- [ ] **Step 8: Ship migrations in the image.** In `Dockerfile`'s `runtime` stage, after the line that copies `dist` from the `build` stage, add:

```dockerfile
# Applied by the image CMD (scripts/migrate.mjs) before the server listens.
COPY drizzle drizzle
COPY scripts/migrate.mjs scripts/migrate.mjs
```

Replace the Phase 1 comment and `CMD` at the end of the file with the migrate-then-serve command. `exec` makes node tini's direct child, so `docker stop`'s SIGTERM reaches it (exit 143):

```dockerfile
# Same commands as `pnpm start` (migrate, then serve), run directly: pnpm 12
# wraps scripts in a watchdog that SIGKILLs the process group, so node never
# shuts down cleanly. `exec` makes node tini's direct child.
ENTRYPOINT ["tini", "--"]
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node dist/server/entry.mjs"]
```

In the spec (`docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` §11, the `Dockerfile` bullet), replace `` `CMD ["node", "dist/server/entry.mjs"]` (the same command as `pnpm start`, run directly: `` with `` `CMD ["sh", "-c", "node scripts/migrate.mjs && exec node dist/server/entry.mjs"]` (the same commands as `pnpm start`, run directly: `` and leave the rest of the sentence.

`.dockerignore` excludes neither `drizzle` nor `scripts` (checked).

The `package.json` `start` script stays `node scripts/migrate.mjs && node dist/server/entry.mjs`; the image does not use it because pnpm's watchdog would SIGKILL the process group.

In `scripts/image-smoke.sh`, after the `/data` writable check, add:

```bash
docker exec "$name" test -d /data/uploads || fail "migrate did not create /data/uploads"
applied="$(docker exec "$name" node --input-type=module -e '
import { createClient } from "@libsql/client";
const c = createClient({ url: "file:/data/portfolio.db" });
console.log((await c.execute("select count(*) as n from __drizzle_migrations")).rows[0].n);
')" || fail "could not read __drizzle_migrations"
expected="$(grep -c '"tag"' drizzle/meta/_journal.json)"
[ "$applied" = "$expected" ] || fail "applied $applied migrations, expected $expected"
```

Change the final line to exactly (Phase 3 appends to it):

```bash
echo "image-smoke: OK ($image, $size, uid 65532, /healthz 200, /data writable, migrations $applied/$expected, / -> /fr, /en 200, /zz 404, stop 143)"
```

In the header comment, change `check /healthz answers 200, /data is writable,` to `check /healthz answers 200, /data is writable, migrate created /data/uploads and applied every migration,`.

- [ ] **Step 9: Verify.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0` (healthz 3 passed, migrate 2 passed).
Run: `pnpm build && DATA_DIR=tmp/manual-data pnpm start` in one shell; in another `curl -si http://localhost:4321/healthz` → `HTTP/1.1 200` and `ok`; the first shell printed `migrate: …/tmp/manual-data/portfolio.db is up to date`. Stop the server. `DATA_DIR=/nonexistent node dist/server/entry.mjs` + the same curl → `503` `database unavailable` (no migration ran, and `getDb()` throws `ConnectionFailed`, which the handler catches; before that fix it was a 500). (`PORT`/`HOST` as Phase 1's README says if 4321 is not the default.)
Run: `pnpm e2e:docker; echo EXIT=$?` (macOS) or `pnpm e2e` (Linux) → `EXIT=0`.
Run: `bash scripts/image-smoke.sh; echo EXIT=$?` → `EXIT=0`, the OK line shows `migrations 1/1`.

- [ ] **Step 10: Commit.**

```bash
git add scripts/migrate.mjs scripts/image-smoke.sh package.json src/lib/server/context.ts src/pages/healthz.ts playwright.config.ts Dockerfile test/db/migrate.test.ts test/pages/endpoints.test.ts test/pages/healthz.test.ts docs/superpowers/specs/2026-12-14-portfolio-v5-design.md
git commit -m "feat(db): run migrations on start and check the database in /healthz"
```

### Task 2.3: Crypto helpers and storage adapters

**Files:**

- Create: `src/lib/server/crypto.ts`, `src/lib/server/storage.ts`, `src/lib/server/node/fs-storage.ts`
- Modify: `src/lib/server/context.ts` (add `getStorage()`)
- Test: `test/server/crypto.test.ts`, `test/server/storage.test.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces: parent contracts **Crypto helpers** (`sha256Hex`, `randomToken`, `timingSafeEqual`, `toBase64Url`, `fromBase64Url`, `hashIp`) and **Storage** (`StoredFile`, `Storage`, `memoryStorage`, `fsStorage`) exactly; `getStorage(): Storage` in `context.ts` (singleton `fsStorage(\`${DATA_DIR}/uploads\`)`). Phase 3 uses `randomToken`, `sha256Hex`, `timingSafeEqual`, `toBase64Url`/`fromBase64Url`, `hashIp`; Phase 4 uses `getStorage()`and`memoryStorage()`.

- [ ] **Step 1: Write the failing tests.**

`test/server/crypto.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  fromBase64Url,
  hashIp,
  randomToken,
  sha256Hex,
  timingSafeEqual,
  toBase64Url,
} from "../../src/lib/server/crypto";

describe("crypto helpers", () => {
  test("sha256Hex matches the known digest for strings and bytes", async () => {
    const abc =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(await sha256Hex("abc")).toBe(abc);
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(abc);
  });

  test("base64url round-trips without padding or unsafe characters", () => {
    const bytes = Uint8Array.from([251, 255, 191, 0, 1, 2, 3]);
    const text = toBase64Url(bytes);
    expect(text).toBe("-_-_AAECAw");
    expect(fromBase64Url(text)).toEqual(bytes);
  });

  test("randomToken is base64url of the requested size and unique", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fromBase64Url(a)).toHaveLength(32);
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(randomToken()).not.toBe(a);
  });

  test("timingSafeEqual compares bytes", () => {
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 2))).toBe(
      true,
    );
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 3))).toBe(
      false,
    );
    expect(timingSafeEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3))).toBe(
      false,
    );
  });

  test("hashIp prefixes the address before hashing", async () => {
    expect(await hashIp("127.0.0.1")).toBe(await sha256Hex("ip:127.0.0.1"));
    expect(await hashIp("127.0.0.1")).not.toBe(await sha256Hex("127.0.0.1"));
  });
});
```

`test/server/storage.test.ts`:

```ts
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fsStorage } from "../../src/lib/server/node/fs-storage";
import { memoryStorage, type Storage } from "../../src/lib/server/storage";

const bytes = Uint8Array.of(1, 2, 3);

async function roundTrip(storage: Storage, key: string, contentType: string) {
  expect(await storage.get(key)).toBeNull();
  await storage.put(key, bytes, contentType);
  expect(await storage.get(key)).toEqual({ body: bytes, contentType });
  await storage.delete(key);
  expect(await storage.get(key)).toBeNull();
  await storage.delete(key); // deleting a missing key is not an error
}

describe("storage", () => {
  test("memory storage puts, gets and deletes", async () => {
    await roundTrip(memoryStorage(), "a.png", "image/png");
  });

  test("fs storage puts, gets and deletes with type from the extension", async () => {
    const dir = await mkdtemp(join(tmpdir(), "portfolio-storage-"));
    const storage = fsStorage(join(dir, "uploads"));
    await roundTrip(
      storage,
      "0123456789abcdef0123456789abcdef.pdf",
      "application/pdf",
    );
    await storage.put("x.webp", bytes, "ignored/type");
    expect((await storage.get("x.webp"))?.contentType).toBe("image/webp");
  });

  test("fs storage keeps keys inside its directory", async () => {
    const dir = await mkdtemp(join(tmpdir(), "portfolio-storage-"));
    const storage = fsStorage(join(dir, "uploads"));
    await storage.put("../escape.png", bytes, "image/png");
    expect(await readdir(dir)).toEqual(["uploads"]);
    expect(await readdir(join(dir, "uploads"))).toEqual(["escape.png"]);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/server`
Expected: both files FAIL with `Cannot find module '../../src/lib/server/crypto'` / `…/node/fs-storage`.

- [ ] **Step 3: Implement.**

`src/lib/server/crypto.ts`:

```ts
const encoder = new TextEncoder();

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", bytes as BufferSource),
  );
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Constant time for equal lengths; different lengths return false at once (length is not secret here). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function hashIp(ip: string): Promise<string> {
  return sha256Hex(`ip:${ip}`);
}
```

`src/lib/server/storage.ts`:

```ts
export interface StoredFile {
  body: Uint8Array;
  contentType: string;
}

export interface Storage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}

/** In-memory storage for tests. Copies bytes in and out so callers cannot mutate stored files. */
export function memoryStorage(): Storage {
  const files = new Map<string, StoredFile>();
  return {
    async put(key, body, contentType) {
      files.set(key, { body: body.slice(), contentType });
    },
    async get(key) {
      const file = files.get(key);
      return file
        ? { body: file.body.slice(), contentType: file.contentType }
        : null;
    },
    async delete(key) {
      files.delete(key);
    },
  };
}
```

`src/lib/server/node/fs-storage.ts`:

```ts
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Storage } from "../storage";

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
};

function contentTypeOf(key: string): string {
  const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  return CONTENT_TYPES[ext] ?? "application/octet-stream";
}

/** Files under `dir`, one per key. Keys are flattened with basename so "../x" cannot escape `dir`. */
export function fsStorage(dir: string): Storage {
  const pathOf = (key: string) => join(dir, basename(key));
  return {
    async put(key, body) {
      await mkdir(dir, { recursive: true });
      await writeFile(pathOf(key), body);
    },
    async get(key) {
      try {
        const body = new Uint8Array(await readFile(pathOf(key)));
        return { body, contentType: contentTypeOf(key) };
      } catch (error) {
        if ((error as { code?: unknown }).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}
```

In `src/lib/server/context.ts`, add the storage singleton so the file reads:

```ts
import { DATA_DIR, SITE_URL } from "astro:env/server";
import { createDb, type Db } from "./db/client";
import { fsStorage } from "./node/fs-storage";
import type { Storage } from "./storage";

// Composition root: the only module that reads astro:env and picks adapter implementations.
// The Workers phase swaps these bodies for D1/R2 bindings; callers do not change.

let db: Db | undefined;
let storage: Storage | undefined;

export function getDb(): Db {
  db ??= createDb(`file:${DATA_DIR}/portfolio.db`);
  return db;
}

export function getStorage(): Storage {
  storage ??= fsStorage(`${DATA_DIR}/uploads`);
  return storage;
}

export function siteUrl(): URL {
  return new URL(SITE_URL);
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/server`
Expected: 8 passed. Then `pnpm check; echo EXIT=$?` → `EXIT=0` (Biome accepts `node:` imports in `src/lib/server/node/**` only).

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/crypto.ts src/lib/server/storage.ts src/lib/server/node/fs-storage.ts src/lib/server/context.ts test/server
git commit -m "feat(server): crypto helpers and storage adapters"
```

### Task 2.4: Slugs and upload validation

**Files:**

- Create: `src/lib/content/slug.ts`, `src/lib/content/uploads.ts`
- Test: `test/content/slug.test.ts`, `test/content/uploads.test.ts`

**Interfaces:**

- Consumes: `sha256Hex` (Task 2.3).
- Produces: parent contracts `slugify(text: string): string`, `uniqueSlug(base, isTaken): Promise<string>`, `UploadKind`, `MEDIA_KEY`, `UploadCheck`, `validateUpload(file: File, kind: UploadKind): Promise<UploadCheck>`, `contentKey(bytes: Uint8Array, ext: string): Promise<string>`. Phase 4 calls `validateUpload` → `contentKey` → `getStorage().put(key, bytes, contentType)`; Phase 4's `/media/[key].ts` checks `MEDIA_KEY`.

- [ ] **Step 1: Write the failing tests.**

`test/content/slug.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { slugify, uniqueSlug } from "../../src/lib/content/slug";

describe("slugify", () => {
  test("strips French and Vietnamese diacritics", () => {
    expect(slugify("Élève à l'école")).toBe("eleve-a-l-ecole");
    expect(slugify("Tiếng Việt đẹp")).toBe("tieng-viet-dep");
    expect(slugify("ĐÀ NẴNG")).toBe("da-nang");
    expect(slugify("Cœur et Æther")).toBe("coeur-et-aether");
  });

  test("collapses punctuation and trims dashes", () => {
    expect(slugify("  Hello,   World!  ")).toBe("hello-world");
    expect(slugify("C++ & Rust: 2026")).toBe("c-rust-2026");
  });

  test("caps length at 80 without a trailing dash", () => {
    const slug = slugify(`${"a".repeat(79)} bcd`);
    expect(slug).toBe("a".repeat(79));
    expect(slugify("word ".repeat(40)).length).toBeLessThanOrEqual(80);
    expect(slugify("word ".repeat(40))).not.toMatch(/-$/);
  });

  test("falls back to untitled", () => {
    expect(slugify("")).toBe("untitled");
    expect(slugify("!!!")).toBe("untitled");
    expect(slugify("日本語")).toBe("untitled");
  });
});

describe("uniqueSlug", () => {
  test("appends the first free number", async () => {
    const taken = new Set(["hello", "hello-2"]);
    const isTaken = async (slug: string) => taken.has(slug);
    expect(await uniqueSlug("hello", isTaken)).toBe("hello-3");
    expect(await uniqueSlug("fresh", isTaken)).toBe("fresh");
  });
});
```

`test/content/uploads.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  contentKey,
  MEDIA_KEY,
  validateUpload,
} from "../../src/lib/content/uploads";

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const pad = (head: number[], size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const SAMPLES = {
  jpg: pad([0xff, 0xd8, 0xff, 0xe0]),
  png: pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  webp: pad([...ascii("RIFF"), 0x24, 0, 0, 0, ...ascii("WEBPVP8 ")]),
  avif: pad([0, 0, 0, 0x1c, ...ascii("ftypavif")]),
  pdf: pad(ascii("%PDF-1.7\n")),
};
// The client-supplied MIME type and name are deliberately wrong: only bytes count.
const file = (bytes: Uint8Array, name = "upload.bin", type = "text/plain") =>
  new File([bytes as BlobPart], name, { type });

describe("validateUpload", () => {
  test("accepts images by magic bytes, not by client MIME", async () => {
    for (const [ext, contentType] of [
      ["jpg", "image/jpeg"],
      ["png", "image/png"],
      ["webp", "image/webp"],
      ["avif", "image/avif"],
    ] as const) {
      const result = await validateUpload(file(SAMPLES[ext]), "image");
      expect(result).toMatchObject({ ok: true, ext, contentType });
    }
  });

  test("accepts a PDF only as a pdf upload", async () => {
    expect(await validateUpload(file(SAMPLES.pdf), "pdf")).toMatchObject({
      ok: true,
      ext: "pdf",
      contentType: "application/pdf",
    });
    expect(await validateUpload(file(SAMPLES.pdf), "image")).toEqual({
      ok: false,
      error: "File must be JPEG, PNG, WebP or AVIF.",
    });
    expect(await validateUpload(file(SAMPLES.png), "pdf")).toEqual({
      ok: false,
      error: "File must be PDF.",
    });
  });

  test("rejects disguised, empty and oversized files", async () => {
    const svg = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(
      await validateUpload(file(svg, "x.png", "image/png"), "image"),
    ).toEqual({
      ok: false,
      error: "File must be JPEG, PNG, WebP or AVIF.",
    });
    expect(await validateUpload(file(new Uint8Array(0)), "image")).toEqual({
      ok: false,
      error: "Choose a file to upload.",
    });
    const big = pad([0xff, 0xd8, 0xff], 5 * 1024 * 1024 + 1);
    expect(await validateUpload(file(big), "image")).toEqual({
      ok: false,
      error: "File is larger than 5 MB.",
    });
    const fiveMb = pad([0xff, 0xd8, 0xff], 5 * 1024 * 1024);
    expect((await validateUpload(file(fiveMb), "image")).ok).toBe(true);
    const bigPdf = pad(ascii("%PDF-"), 10 * 1024 * 1024 + 1);
    expect(await validateUpload(file(bigPdf), "pdf")).toEqual({
      ok: false,
      error: "File is larger than 10 MB.",
    });
  });
});

describe("contentKey", () => {
  test("is the first 32 hex chars of SHA-256 plus the extension", async () => {
    const key = await contentKey(new TextEncoder().encode("abc"), "png");
    expect(key).toBe("ba7816bf8f01cfea414140de5dae2223.png");
    expect(MEDIA_KEY.test(key)).toBe(true);
    expect(MEDIA_KEY.test("../etc/passwd")).toBe(false);
    expect(MEDIA_KEY.test("ba7816bf8f01cfea414140de5dae2223.svg")).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/content/slug.test.ts test/content/uploads.test.ts`
Expected: FAIL, `Cannot find module '../../src/lib/content/slug'` / `…/uploads`.

- [ ] **Step 3: Implement.**

`src/lib/content/slug.ts`:

```ts
const MAX_SLUG = 80;

export function slugify(text: string): string {
  const slug = text
    .replace(/[đĐ]/g, "d")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "ae")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG)
    .replace(/-+$/, "");
  return slug === "" ? "untitled" : slug;
}

export async function uniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  if (!(await isTaken(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
}
```

`src/lib/content/uploads.ts`:

```ts
import { sha256Hex } from "../server/crypto";

export type UploadKind = "image" | "pdf";
export const MEDIA_KEY = /^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/;
type Ext = "jpg" | "png" | "webp" | "avif" | "pdf";
export type UploadCheck =
  | { ok: true; ext: Ext; contentType: string; bytes: Uint8Array }
  | { ok: false; error: string };

const MB = 1024 * 1024;
const LIMITS: Record<
  UploadKind,
  { max: number; label: string; accepts: string }
> = {
  image: { max: 5 * MB, label: "5 MB", accepts: "JPEG, PNG, WebP or AVIF" },
  pdf: { max: 10 * MB, label: "10 MB", accepts: "PDF" },
};
const CONTENT_TYPES: Record<Ext, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
};

function startsWith(
  bytes: Uint8Array,
  signature: number[],
  offset = 0,
): boolean {
  return signature.every((b, i) => bytes[offset + i] === b);
}
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

/** Identifies the file type from its first bytes; null when not one of the allowed types. */
function sniff(bytes: Uint8Array): Ext | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8))
    return "webp";
  if (
    startsWith(bytes, ascii("ftyp"), 4) &&
    (startsWith(bytes, ascii("avif"), 8) || startsWith(bytes, ascii("avis"), 8))
  )
    return "avif";
  if (startsWith(bytes, ascii("%PDF-"))) return "pdf";
  return null;
}

export async function validateUpload(
  file: File,
  kind: UploadKind,
): Promise<UploadCheck> {
  const limit = LIMITS[kind];
  if (file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > limit.max)
    return { ok: false, error: `File is larger than ${limit.label}.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniff(bytes);
  const allowed =
    ext !== null && (kind === "pdf" ? ext === "pdf" : ext !== "pdf");
  if (!allowed) return { ok: false, error: `File must be ${limit.accepts}.` };
  return { ok: true, ext, contentType: CONTENT_TYPES[ext], bytes };
}

export async function contentKey(
  bytes: Uint8Array,
  ext: string,
): Promise<string> {
  return `${(await sha256Hex(bytes)).slice(0, 32)}.${ext}`;
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/content/slug.test.ts test/content/uploads.test.ts`
Expected: 9 passed. Then `pnpm check; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/content/slug.ts src/lib/content/uploads.ts test/content/slug.test.ts test/content/uploads.test.ts
git commit -m "feat(content): slugs and magic-byte upload validation"
```

### Task 2.5: Markdown pipeline

**Files:**

- Create: `src/lib/content/markdown.ts`
- Test: `test/content/markdown.test.ts`

**Interfaces:**

- Consumes: `marked`, `marked-highlight`, `highlight.js/lib/common`, `sanitize-html` (Task 2.1 installed them).
- Produces: `renderMarkdown(md: string): string` (parent contract). Phase 4 calls it on every save of `bodyMd`/`bioMd`/`summaryMd` and in `admin.markdown.preview`. Nothing on the public request path imports it; Task 2.7's request-path test pins that.

- [ ] **Step 1: Write the failing test** `test/content/markdown.test.ts`:

````ts
import { describe, expect, test } from "vitest";
import { renderMarkdown } from "../../src/lib/content/markdown";

describe("renderMarkdown", () => {
  test("markdown drops raw html, scripts and javascript links", () => {
    const html = renderMarkdown(
      [
        "# Title <script>alert(1)</script>",
        "",
        '<div onclick="alert(2)">raw block</div>',
        "",
        '<img src="x" onerror="alert(3)">',
        "",
        'Inline <b onmouseover="alert(4)">bold</b> and <iframe src="https://evil.test"></iframe>',
        "",
        "[click](javascript:alert(5)) [data](data:text/html;base64,PHNjcmlwdD4=) [vb](vbscript:x)",
        "",
        '![pic](javascript:alert(6)) ![pic2](data:image/png;base64,AAAA) ![ok](/media/abc.png "t")',
        "",
        "[JAVA](JaVaScRiPt:alert(7)) [entity](&#106;avascript:alert(8))",
      ].join("\n"),
    );
    expect(html).not.toMatch(
      /<script|<iframe|<div|onclick|onerror|onmouseover|<b\b/i,
    );
    expect(html).not.toMatch(/javascript:|vbscript:|data:/i);
    // Inline tags are dropped; the text between them stays as inert text.
    expect(html).toContain("<h1>Title alert(1)</h1>");
    expect(html).toContain("<p><a>click</a> <a>data</a> <a>vb</a></p>");
    expect(html).toContain("<p><a>JAVA</a> <a>entity</a></p>");
    expect(html).toContain('<img src="/media/abc.png" alt="ok" title="t" />');
  });

  test("keeps safe links, code highlighting and GFM", () => {
    const html = renderMarkdown(
      [
        "[site](https://example.com) [mail](mailto:me@example.com)",
        "",
        "```ts",
        "const answer: number = 42;",
        "```",
        "",
        "```",
        "plain",
        "```",
        "",
        "| a | b |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "~~gone~~",
      ].join("\n"),
    );
    expect(html).toContain('<a href="https://example.com">site</a>');
    expect(html).toContain('<a href="mailto:me@example.com">mail</a>');
    expect(html).toContain('<code class="hljs language-ts">');
    expect(html).toContain('<span class="hljs-keyword">const</span>');
    expect(html).toContain('<code class="hljs">plain');
    expect(html).toContain("<table>");
    expect(html).toContain("<del>gone</del>");
  });

  test("escapes HTML inside code blocks instead of dropping it", () => {
    expect(renderMarkdown("`<script>`")).toBe(
      "<p><code>&lt;script&gt;</code></p>\n",
    );
  });
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/content/markdown.test.ts`
Expected: FAIL, `Cannot find module '../../src/lib/content/markdown'`.

- [ ] **Step 3: Implement** `src/lib/content/markdown.ts`:

```ts
import hljs from "highlight.js/lib/common";
import { Marked } from "marked";
import { markedHighlight } from "marked-highlight";
import sanitizeHtml from "sanitize-html";

// Admin save path and preview only. Public requests read stored HTML and never import this module.
const marked = new Marked(
  markedHighlight({
    emptyLangClass: "hljs",
    langPrefix: "hljs language-",
    highlight: (code, lang) =>
      hljs.highlight(code, {
        language: hljs.getLanguage(lang) ? lang : "plaintext",
      }).value,
  }),
  { gfm: true, renderer: { html: () => "" } },
);

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    "img",
    "h1",
    "h2",
    "del",
    "input",
    "span",
  ],
  allowedAttributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title"],
    code: ["class"],
    span: ["class"],
    th: ["align"],
    td: ["align"],
    ol: ["start"],
    input: ["type", "checked", "disabled"],
  },
  allowedClasses: {
    code: ["hljs", /^language-[\w-]+$/],
    span: [/^hljs-[\w-]+$/],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
  exclusiveFilter: (frame) =>
    (frame.tag === "input" && frame.attribs.type !== "checkbox") ||
    (frame.tag === "img" && !isAllowedImageSrc(frame.attribs.src ?? "")),
};

function isAllowedImageSrc(src: string): boolean {
  return /^https?:\/\//i.test(src) || src.startsWith("/media/");
}

export function renderMarkdown(md: string): string {
  return sanitizeHtml(marked.parse(md, { async: false }), SANITIZE);
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/content/markdown.test.ts`
Expected: 3 passed. Then `pnpm check; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/content/markdown.ts test/content/markdown.test.ts
git commit -m "feat(content): sanitized markdown rendering with highlighting"
```

### Task 2.6: Publishing rules

**Files:**

- Create: `src/lib/server/content/publishing.ts`
- Test: `test/content/publishing.test.ts`

**Interfaces:**

- Consumes: `projectTranslations`, `postTranslations`, `PublicationState` (Task 2.1); `Locale` (Phase 1); `createTestDb`, `makePost`, `T0`, `days` (Task 2.1).
- Produces: parent contract **Publishing** exactly: `publicWhere(table, now): SQL`, `effectiveDate(t): Date | null`, `displayState(t, now): PublicationState`, `interface TranslationTiming`, `checkPublishOrder(all): { ok: true } | { ok: false; blocking: Locale[] }`, `type Intent`, `applyIntent(current, intent, scheduledAt, now)`. Error strings: `"Choose a date and time to schedule."`, `"Schedule a time in the future."`. Phase 4 maps `{ ok: false, blocking }` to the parent's admin messages.

- [ ] **Step 1: Write the failing test** `test/content/publishing.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  applyIntent,
  checkPublishOrder,
  displayState,
  effectiveDate,
  publicWhere,
  type TranslationTiming,
} from "../../src/lib/server/content/publishing";
import { postTranslations } from "../../src/lib/server/db/schema";
import { createTestDb, days, makePost, T0 } from "../helpers/db";

const published = (
  locale: TranslationTiming["locale"],
  at: Date,
): TranslationTiming => ({
  locale,
  state: "published",
  scheduledAt: null,
  publishedAt: at,
});
const scheduled = (
  locale: TranslationTiming["locale"],
  at: Date,
): TranslationTiming => ({
  locale,
  state: "scheduled",
  scheduledAt: at,
  publishedAt: null,
});
const draft = (locale: TranslationTiming["locale"]): TranslationTiming => ({
  locale,
  state: "draft",
  scheduledAt: null,
  publishedAt: null,
});

describe("publicWhere", () => {
  test("matches published and due scheduled rows only", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Published",
          state: "published",
          publishedAt: days(-3),
        },
      ],
    });
    await makePost(db, {
      translations: [
        { locale: "en", title: "Due", state: "scheduled", scheduledAt: T0 },
      ],
    });
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Not due",
          state: "scheduled",
          scheduledAt: days(1),
        },
      ],
    });
    await makePost(db, { translations: [{ locale: "en", title: "Draft" }] });
    const rows = await db
      .select({ title: postTranslations.title })
      .from(postTranslations)
      .where(publicWhere(postTranslations, T0))
      .orderBy(postTranslations.title);
    expect(rows.map((r) => r.title)).toEqual(["Due", "Published"]);
  });

  test("compiles to one parameterized predicate", async () => {
    const db = await createTestDb();
    const query = db
      .select({ id: postTranslations.id })
      .from(postTranslations)
      .where(publicWhere(postTranslations, T0))
      .toSQL();
    expect(query.sql).toContain(
      `where ("post_translations"."state" = ? or ("post_translations"."state" = ? and "post_translations"."scheduled_at" <= ?))`,
    );
    expect(query.params).toEqual(["published", "scheduled", T0.getTime()]);
  });
});

describe("effectiveDate and displayState", () => {
  test("effective date follows the state", () => {
    expect(effectiveDate(published("en", days(-1)))).toEqual(days(-1));
    expect(effectiveDate(scheduled("en", days(2)))).toEqual(days(2));
    expect(effectiveDate(draft("en"))).toBeNull();
  });

  test("a due schedule displays as published", () => {
    expect(displayState(scheduled("en", T0), T0)).toBe("published");
    expect(displayState(scheduled("en", days(1)), T0)).toBe("scheduled");
    expect(displayState(draft("en"), T0)).toBe("draft");
    expect(displayState(published("en", days(-1)), T0)).toBe("published");
  });
});

describe("checkPublishOrder", () => {
  test("checkPublishOrder blocks English changes that would strand other locales", () => {
    // Unpublishing English while French is published.
    expect(checkPublishOrder([draft("en"), published("fr", days(-1))])).toEqual(
      {
        ok: false,
        blocking: ["fr"],
      },
    );
    // Rescheduling English later than a French publish date and a Vietnamese schedule.
    expect(
      checkPublishOrder([
        scheduled("en", days(5)),
        published("fr", days(-1)),
        scheduled("vi", days(3)),
      ]),
    ).toEqual({ ok: false, blocking: ["fr", "vi"] });
    // English rescheduled later but still before the other schedule: fine.
    expect(
      checkPublishOrder([scheduled("en", days(2)), scheduled("vi", days(3))]),
    ).toEqual({
      ok: true,
    });
    // Unpublishing English while the others are drafts: fine.
    expect(checkPublishOrder([draft("en"), draft("fr"), draft("vi")])).toEqual({
      ok: true,
    });
  });

  test("non-English translations cannot go public before English", () => {
    expect(checkPublishOrder([published("fr", T0)])).toEqual({
      ok: false,
      blocking: ["fr"],
    });
    expect(checkPublishOrder([draft("en"), scheduled("vi", days(1))])).toEqual({
      ok: false,
      blocking: ["vi"],
    });
    expect(
      checkPublishOrder([scheduled("en", days(2)), scheduled("fr", days(1))]),
    ).toEqual({
      ok: false,
      blocking: ["fr"],
    });
    expect(
      checkPublishOrder([published("en", T0), published("fr", T0)]),
    ).toEqual({ ok: true });
    expect(
      checkPublishOrder([published("en", days(-2)), scheduled("fr", days(1))]),
    ).toEqual({
      ok: true,
    });
  });
});

describe("applyIntent", () => {
  test("publish sets publishedAt to now and keeps an existing one", () => {
    expect(applyIntent(draft("en"), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
    expect(applyIntent(published("en", days(-9)), "publish", null, T0)).toEqual(
      {
        ok: true,
        state: "published",
        scheduledAt: null,
        publishedAt: days(-9),
      },
    );
  });

  test("publishing a due schedule keeps the scheduled time as the publish date", () => {
    expect(applyIntent(scheduled("en", days(-1)), "publish", null, T0)).toEqual(
      {
        ok: true,
        state: "published",
        scheduledAt: null,
        publishedAt: days(-1),
      },
    );
    expect(applyIntent(scheduled("en", days(1)), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
  });

  test("schedule needs a future time", () => {
    expect(applyIntent(draft("en"), "schedule", days(1), T0)).toEqual({
      ok: true,
      state: "scheduled",
      scheduledAt: days(1),
      publishedAt: null,
    });
    expect(applyIntent(draft("en"), "schedule", null, T0)).toEqual({
      ok: false,
      error: "Choose a date and time to schedule.",
    });
    expect(applyIntent(draft("en"), "schedule", T0, T0)).toEqual({
      ok: false,
      error: "Schedule a time in the future.",
    });
  });

  test("draft and unpublish return to draft and clear dates", () => {
    for (const intent of ["draft", "unpublish"] as const) {
      expect(
        applyIntent(published("en", days(-1)), intent, days(3), T0),
      ).toEqual({
        ok: true,
        state: "draft",
        scheduledAt: null,
        publishedAt: null,
      });
    }
  });
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/content/publishing.test.ts`
Expected: FAIL, `Cannot find module '../../src/lib/server/content/publishing'`.

- [ ] **Step 3: Implement** `src/lib/server/content/publishing.ts`:

```ts
import { and, eq, lte, or, type SQL } from "drizzle-orm";
import type { Locale } from "../../i18n/locales";
import type {
  PublicationState,
  postTranslations,
  projectTranslations,
} from "../db/schema";

type PublishableTable = typeof projectTranslations | typeof postTranslations;

/** state = 'published' OR (state = 'scheduled' AND scheduled_at <= now) */
export function publicWhere(table: PublishableTable, now: Date): SQL {
  return or(
    eq(table.state, "published"),
    and(eq(table.state, "scheduled"), lte(table.scheduledAt, now)),
  ) as SQL;
}

interface Timing {
  state: PublicationState;
  scheduledAt: Date | null;
  publishedAt: Date | null;
}

/** published → publishedAt; scheduled → scheduledAt; draft → null */
export function effectiveDate(t: Timing): Date | null {
  if (t.state === "published") return t.publishedAt;
  if (t.state === "scheduled") return t.scheduledAt;
  return null;
}

/** Display state: scheduled and due counts as published. */
export function displayState(t: Timing, now: Date): PublicationState {
  if (
    t.state === "scheduled" &&
    t.scheduledAt !== null &&
    t.scheduledAt <= now
  ) {
    return "published";
  }
  return t.state;
}

export interface TranslationTiming {
  locale: Locale;
  state: PublicationState;
  scheduledAt: Date | null;
  publishedAt: Date | null;
}

/** For every non-en translation with an effective date, en must have an effective date <= it.
 *  Returns the non-en locales that break the rule. */
export function checkPublishOrder(
  all: TranslationTiming[],
): { ok: true } | { ok: false; blocking: Locale[] } {
  const en = all.find((t) => t.locale === "en");
  const enDate = en ? effectiveDate(en) : null;
  const blocking = all
    .filter((t) => t.locale !== "en")
    .filter((t) => {
      const date = effectiveDate(t);
      return date !== null && (enDate === null || enDate > date);
    })
    .map((t) => t.locale);
  return blocking.length === 0 ? { ok: true } : { ok: false, blocking };
}

export type Intent = "draft" | "publish" | "schedule" | "unpublish";

/** Next state fields for an intent. publish keeps an existing publishedAt; schedule requires scheduledAt;
 *  unpublish/draft → draft, clears scheduledAt, keeps publishedAt null. */
export function applyIntent(
  current: TranslationTiming,
  intent: Intent,
  scheduledAt: Date | null,
  now: Date,
):
  | {
      ok: true;
      state: PublicationState;
      scheduledAt: Date | null;
      publishedAt: Date | null;
    }
  | { ok: false; error: string } {
  switch (intent) {
    case "publish": {
      // A due schedule becomes the publish date, so publishing it does not move it later.
      const due =
        current.state === "scheduled" &&
        current.scheduledAt !== null &&
        current.scheduledAt <= now
          ? current.scheduledAt
          : null;
      return {
        ok: true,
        state: "published",
        scheduledAt: null,
        publishedAt: current.publishedAt ?? due ?? now,
      };
    }
    case "schedule":
      if (scheduledAt === null)
        return { ok: false, error: "Choose a date and time to schedule." };
      if (scheduledAt <= now)
        return { ok: false, error: "Schedule a time in the future." };
      return { ok: true, state: "scheduled", scheduledAt, publishedAt: null };
    case "draft":
    case "unpublish":
      return { ok: true, state: "draft", scheduledAt: null, publishedAt: null };
  }
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/content/publishing.test.ts`
Expected: 10 passed, including `checkPublishOrder blocks English changes that would strand other locales`. Then `pnpm check; echo EXIT=$?` → `EXIT=0`.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/content/publishing.ts test/content/publishing.test.ts
git commit -m "feat(content): publishing predicate, English-first rule and intents"
```

### Task 2.7: Public read queries

**Files:**

- Create: `src/lib/server/content/public.ts`
- Test: `test/content/public.test.ts`, `test/content/request-path.test.ts`

**Interfaces:**

- Consumes: `Db` (Task 2.1), every content table, `publicWhere`, `effectiveDate` (Task 2.6), `LOCALES`, `Locale`, all fixture builders.
- Produces: parent contract **Public queries** exactly: `Alternate`, `TagRef`, `ProjectCard`, `ProjectDetail`, `PostCard`, `PostDetail`, `ListFilter`, `listProjects`, `getProject`, `listPosts`, `getPost`, `listTags`, `getProfile`, `listExperience`, `listSkillGroups`, `getResume`; plus `likePattern(q: string | undefined): string | null`. Phase 5 (home) and Phase 6 (pages, sitemap) call them with `{ locale, now: new Date() }`.

- [ ] **Step 1: Write the failing tests.**

`test/content/request-path.test.ts` (spec §5 CPU budget; Phase 6 may add its page files to the list):

```ts
import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";

// Public requests must not pay for markdown rendering (spec §5 CPU budget).
const PUBLIC_READ_MODULES = [
  "src/lib/server/content/public.ts",
  "src/lib/server/content/publishing.ts",
  "src/lib/server/context.ts",
  "src/lib/server/db/client.ts",
  "src/lib/server/db/schema.ts",
];

describe("request path", () => {
  test("public read modules do not import the markdown renderer", async () => {
    for (const path of PUBLIC_READ_MODULES) {
      const source = await readFile(path, "utf8");
      expect(source, path).not.toMatch(
        /content\/markdown|from "marked|sanitize-html|highlight\.js/,
      );
    }
  });
});
```

`test/content/public.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  getPost,
  getProfile,
  getProject,
  getResume,
  likePattern,
  listExperience,
  listPosts,
  listProjects,
  listSkillGroups,
  listTags,
} from "../../src/lib/server/content/public";
import {
  createTestDb,
  days,
  makeExperience,
  makePost,
  makeProfile,
  makeProject,
  makeResume,
  makeSkillGroup,
  makeTag,
  T0,
} from "../helpers/db";

const now = T0;

describe("public queries", () => {
  test("public queries hide drafts and not-yet-due scheduled translations everywhere", async () => {
    const db = await createTestDb();
    const shown = await makeTag(db, [
      { locale: "en", name: "Shown" },
      { locale: "fr", name: "Visible" },
    ]);
    const hidden = await makeTag(db, [{ locale: "en", name: "Hidden" }]);
    // Public in en (published) and fr (scheduled, due now); draft in vi.
    await makeProject(db, {
      tagIds: [shown],
      translations: [
        {
          locale: "en",
          title: "Live",
          slug: "live",
          state: "published",
          publishedAt: days(-2),
          bodyMd: "needle",
        },
        {
          locale: "fr",
          title: "Vivant",
          slug: "vivant",
          state: "scheduled",
          scheduledAt: now,
          bodyMd: "needle",
        },
        { locale: "vi", title: "Song", slug: "song", bodyMd: "needle" },
      ],
    });
    // en scheduled for tomorrow; fr draft. Never public at `now`.
    await makeProject(db, {
      tagIds: [hidden],
      translations: [
        {
          locale: "en",
          title: "Soon",
          slug: "soon",
          state: "scheduled",
          scheduledAt: days(1),
          bodyMd: "needle",
        },
        { locale: "fr", title: "Bientot", slug: "bientot", bodyMd: "needle" },
      ],
    });
    await makePost(db, {
      tagIds: [shown],
      translations: [
        {
          locale: "en",
          title: "Post live",
          slug: "post-live",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "needle",
        },
        {
          locale: "fr",
          title: "Article futur",
          slug: "article-futur",
          state: "scheduled",
          scheduledAt: days(2),
          bodyMd: "needle",
        },
      ],
    });
    await makePost(db, {
      tagIds: [hidden],
      translations: [
        {
          locale: "en",
          title: "Post draft",
          slug: "post-draft",
          bodyMd: "needle",
        },
      ],
    });

    // Lists
    expect(
      (await listProjects(db, { locale: "en", now })).map((p) => p.slug),
    ).toEqual(["live"]);
    expect(
      (await listProjects(db, { locale: "fr", now })).map((p) => p.slug),
    ).toEqual(["vivant"]);
    expect(await listProjects(db, { locale: "vi", now })).toEqual([]);
    expect(
      (await listPosts(db, { locale: "en", now })).map((p) => p.slug),
    ).toEqual(["post-live"]);
    expect(await listPosts(db, { locale: "fr", now })).toEqual([]);

    // Search
    expect(
      (await listProjects(db, { locale: "en", now, q: "needle" })).map(
        (p) => p.slug,
      ),
    ).toEqual(["live"]);
    expect(
      (await listPosts(db, { locale: "en", now, q: "needle" })).map(
        (p) => p.slug,
      ),
    ).toEqual(["post-live"]);
    expect(await listProjects(db, { locale: "vi", now, q: "needle" })).toEqual(
      [],
    );

    // Tag filter
    expect(
      await listProjects(db, { locale: "en", now, tag: "hidden" }),
    ).toEqual([]);
    expect(await listPosts(db, { locale: "en", now, tag: "hidden" })).toEqual(
      [],
    );
    expect(
      (await listProjects(db, { locale: "fr", now, tag: "visible" })).map(
        (p) => p.slug,
      ),
    ).toEqual(["vivant"]);

    // Tag lists
    expect(await listTags(db, { locale: "en", now, kind: "project" })).toEqual([
      { slug: "shown", name: "Shown" },
    ]);
    expect(await listTags(db, { locale: "en", now, kind: "post" })).toEqual([
      { slug: "shown", name: "Shown" },
    ]);
    expect(await listTags(db, { locale: "fr", now, kind: "post" })).toEqual([]);
    expect(await listTags(db, { locale: "vi", now, kind: "project" })).toEqual(
      [],
    );

    // Details
    expect(
      await getProject(db, { locale: "en", slug: "soon", now }),
    ).toBeNull();
    expect(
      await getProject(db, { locale: "vi", slug: "song", now }),
    ).toBeNull();
    expect(
      await getPost(db, { locale: "en", slug: "post-draft", now }),
    ).toBeNull();
    expect(
      await getPost(db, { locale: "fr", slug: "article-futur", now }),
    ).toBeNull();

    // Alternates (hreflang)
    expect(
      (await getProject(db, { locale: "en", slug: "live", now }))?.alternates,
    ).toEqual([
      { locale: "en", slug: "live" },
      { locale: "fr", slug: "vivant" },
    ]);
    expect(
      (await getPost(db, { locale: "en", slug: "post-live", now }))?.alternates,
    ).toEqual([{ locale: "en", slug: "post-live" }]);

    // Becomes public once due.
    expect(
      (await listProjects(db, { locale: "en", now: days(1) })).map(
        (p) => p.slug,
      ),
    ).toEqual(["soon", "live"]);
  });

  test("lists never cross locales and slugs resolve only in their own locale", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Hello",
          slug: "hello",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "shared word",
        },
        {
          locale: "fr",
          title: "Bonjour",
          slug: "bonjour",
          state: "published",
          publishedAt: days(-1),
          bodyMd: "mot",
        },
      ],
    });
    expect(await listPosts(db, { locale: "fr", now, q: "shared" })).toEqual([]);
    expect(await getPost(db, { locale: "fr", slug: "hello", now })).toBeNull();
    expect(await getPost(db, { locale: "vi", slug: "hello", now })).toBeNull();
  });

  test("project list puts featured first, then newest", async () => {
    const db = await createTestDb();
    const pub = (title: string, at: Date) => ({
      locale: "en" as const,
      title,
      state: "published" as const,
      publishedAt: at,
    });
    await makeProject(db, { translations: [pub("Old", days(-30))] });
    await makeProject(db, { translations: [pub("New", days(-1))] });
    await makeProject(db, {
      featuredPosition: 2,
      translations: [pub("Second", days(-20))],
    });
    await makeProject(db, {
      featuredPosition: 1,
      translations: [pub("First", days(-40))],
    });
    await makeProject(db, {
      translations: [
        {
          locale: "en",
          title: "Due",
          state: "scheduled",
          scheduledAt: days(-5),
        },
      ],
    });
    const list = await listProjects(db, { locale: "en", now });
    expect(list.map((p) => [p.title, p.featured])).toEqual([
      ["First", true],
      ["Second", true],
      ["New", false],
      ["Due", false],
      ["Old", false],
    ]);
    expect(list.find((p) => p.title === "Due")?.date).toEqual(days(-5));
    expect(
      (await listProjects(db, { locale: "en", now, limit: 2 })).map(
        (p) => p.title,
      ),
    ).toEqual(["First", "Second"]);
  });

  test("search escapes LIKE wildcards and matches title, summary or body", async () => {
    const db = await createTestDb();
    const pub = {
      locale: "en" as const,
      state: "published" as const,
      publishedAt: days(-1),
    };
    await makePost(db, {
      translations: [{ ...pub, title: "100% done", slug: "a" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "1000 done", slug: "b" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "snake_case", slug: "c" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "snakeXcase", slug: "d" }],
    });
    await makePost(db, {
      translations: [{ ...pub, title: "back\\slash", slug: "e" }],
    });
    await makePost(db, {
      translations: [
        { ...pub, title: "Plain", slug: "f", excerpt: "in Excerpt" },
      ],
    });
    await makePost(db, {
      translations: [
        { ...pub, title: "Body", slug: "g", bodyMd: "deep inside body" },
      ],
    });
    const slugs = async (q: string) =>
      (await listPosts(db, { locale: "en", now, q })).map((p) => p.slug);
    expect(await slugs("100%")).toEqual(["a"]);
    expect(await slugs("snake_case")).toEqual(["c"]);
    expect(await slugs("back\\slash")).toEqual(["e"]);
    expect(await slugs("excerpt")).toEqual(["f"]);
    expect(await slugs("INSIDE")).toEqual(["g"]);
    expect(await slugs("   ")).toHaveLength(7);
    expect(likePattern(`  ${"x".repeat(150)}  `)).toBe(`%${"x".repeat(100)}%`);
    expect(likePattern("a%b_c\\d")).toBe("%a\\%b\\_c\\\\d%");
  });

  test("tag filter uses the localized slug and an unknown tag gives an empty list", async () => {
    const db = await createTestDb();
    const tag = await makeTag(db, [
      { locale: "en", name: "Design" },
      { locale: "fr", name: "Conception" },
    ]);
    const other = await makeTag(db, [{ locale: "en", name: "Astro" }]);
    await makePost(db, {
      tagIds: [tag, other],
      translations: [
        {
          locale: "en",
          title: "Tagged",
          state: "published",
          publishedAt: days(-1),
        },
        {
          locale: "fr",
          title: "Etiquete",
          state: "published",
          publishedAt: days(-1),
        },
      ],
    });
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Untagged",
          state: "published",
          publishedAt: days(-2),
        },
      ],
    });
    expect(
      (await listPosts(db, { locale: "en", now, tag: "design" })).map(
        (p) => p.title,
      ),
    ).toEqual(["Tagged"]);
    expect(
      await listPosts(db, { locale: "en", now, tag: "conception" }),
    ).toEqual([]);
    expect(await listPosts(db, { locale: "en", now, tag: "nope" })).toEqual([]);
    const [fr] = await listPosts(db, { locale: "fr", now, tag: "conception" });
    // The en-only tag has no fr translation and is omitted from fr cards.
    expect(fr.tags).toEqual([{ slug: "conception", name: "Conception" }]);
    expect((await listPosts(db, { locale: "en", now }))[0].tags).toEqual([
      { slug: "astro", name: "Astro" },
      { slug: "design", name: "Design" },
    ]);
  });

  test("project detail returns body, links and ordered images", async () => {
    const db = await createTestDb();
    await makeProject(db, {
      role: "Lead",
      liveUrl: "https://example.com",
      images: [{ key: "a.png", alt: "A" }, { key: "b.png" }],
      translations: [
        {
          locale: "en",
          title: "Site",
          slug: "site",
          state: "published",
          publishedAt: days(-1),
          bodyHtml: "<p>Hi</p>",
          summary: "Sum",
        },
      ],
    });
    expect(
      await getProject(db, { locale: "en", slug: "site", now }),
    ).toMatchObject({
      slug: "site",
      title: "Site",
      summary: "Sum",
      role: "Lead",
      bodyHtml: "<p>Hi</p>",
      liveUrl: "https://example.com",
      sourceUrl: null,
      featured: false,
      date: days(-1),
      images: [
        { key: "a.png", alt: "A" },
        { key: "b.png", alt: "" },
      ],
    });
  });

  test("profile, experience, skills and résumé read only the requested locale", async () => {
    const db = await createTestDb();
    expect(await getProfile(db, "en")).toEqual({
      email: null,
      links: [],
      portraitKey: null,
      translation: null,
      locales: [],
    });
    await makeProfile(db, {
      email: "me@example.com",
      links: [{ label: "GitHub", url: "https://github.com/me" }],
      translations: [
        { locale: "en", displayName: "Me", headline: "Engineer" },
        { locale: "vi", displayName: "Tôi", headline: "Kỹ sư" },
      ],
    });
    expect(await getProfile(db, "fr")).toMatchObject({
      email: "me@example.com",
      links: [{ label: "GitHub", url: "https://github.com/me" }],
      translation: null,
      locales: ["en", "vi"],
    });
    expect((await getProfile(db, "vi")).translation?.displayName).toBe("Tôi");

    await makeExperience(db, {
      organization: "Old Co",
      position: 3,
      startedOn: "2019-01",
      endedOn: "2021-06",
      translations: [{ locale: "en", role: "Dev" }],
    });
    await makeExperience(db, {
      organization: "Now Co",
      position: 1,
      startedOn: "2023-02",
      translations: [
        { locale: "en", role: "Lead" },
        { locale: "fr", role: "Responsable" },
      ],
    });
    await makeExperience(db, {
      organization: "Mid Co",
      position: 2,
      startedOn: "2021-07",
      endedOn: "2023-01",
      translations: [{ locale: "en", role: "Senior" }],
    });
    expect((await listExperience(db, "en")).map((e) => e.organization)).toEqual(
      ["Now Co", "Mid Co", "Old Co"],
    );
    expect(await listExperience(db, "fr")).toEqual([
      {
        id: expect.any(Number),
        organization: "Now Co",
        organizationUrl: null,
        location: "",
        startedOn: "2023-02",
        endedOn: null,
        role: "Responsable",
        summaryHtml: "",
      },
    ]);

    await makeSkillGroup(db, {
      position: 2,
      translations: [{ locale: "en", name: "Tools" }],
      skills: ["Docker", "Git"],
    });
    await makeSkillGroup(db, {
      position: 1,
      translations: [
        { locale: "en", name: "Languages" },
        { locale: "fr", name: "Langages" },
      ],
      skills: ["TypeScript"],
    });
    expect(await listSkillGroups(db, "en")).toEqual([
      { id: expect.any(Number), name: "Languages", skills: ["TypeScript"] },
      { id: expect.any(Number), name: "Tools", skills: ["Docker", "Git"] },
    ]);
    expect((await listSkillGroups(db, "fr")).map((g) => g.name)).toEqual([
      "Langages",
    ]);

    expect(await getResume(db, "en")).toBeNull();
    await makeResume(db, {
      translations: [
        {
          locale: "en",
          title: "Résumé",
          pdfKey: "0123456789abcdef0123456789abcdef.pdf",
        },
      ],
    });
    expect(await getResume(db, "en")).toEqual({
      title: "Résumé",
      description: "",
      pdfKey: "0123456789abcdef0123456789abcdef.pdf",
      updatedAt: T0,
    });
    expect(await getResume(db, "fr")).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/content/public.test.ts test/content/request-path.test.ts`
Expected: `public.test.ts` FAILS with `Cannot find module '../../src/lib/server/content/public'`; `request-path.test.ts` FAILS with `ENOENT … src/lib/server/content/public.ts`.

- [ ] **Step 3: Implement** `src/lib/server/content/public.ts`:

```ts
import { and, asc, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { LOCALES, type Locale } from "../../i18n/locales";
import type { Db } from "../db/client";
import {
  experiences,
  experienceTranslations,
  posts,
  postTags,
  postTranslations,
  profile,
  profileTranslations,
  projectImages,
  projects,
  projectTags,
  projectTranslations,
  resume,
  resumeTranslations,
  skillGroups,
  skillGroupTranslations,
  skills,
  tagTranslations,
} from "../db/schema";
import { effectiveDate, publicWhere } from "./publishing";

export interface Alternate {
  locale: Locale;
  slug: string;
}
export interface TagRef {
  slug: string;
  name: string;
}
export interface ProjectCard {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverKey: string | null;
  role: string | null;
  startedOn: string | null;
  endedOn: string | null;
  featured: boolean;
  date: Date;
  tags: TagRef[];
}
export interface ProjectDetail extends ProjectCard {
  bodyHtml: string;
  liveUrl: string | null;
  sourceUrl: string | null;
  images: { key: string; alt: string }[];
  alternates: Alternate[];
}
export interface PostCard {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverKey: string | null;
  date: Date;
  tags: TagRef[];
}
export interface PostDetail extends PostCard {
  bodyHtml: string;
  updatedAt: Date;
  alternates: Alternate[];
}
export interface ListFilter {
  locale: Locale;
  now: Date;
  q?: string;
  tag?: string;
  limit?: number;
}

const SEARCH_MAX = 100;

/** `%term%` with LIKE wildcards and the escape character escaped; null for a blank query. */
export function likePattern(q: string | undefined): string | null {
  const term = (q ?? "").trim().slice(0, SEARCH_MAX);
  if (term === "") return null;
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function searchWhere(pattern: string, columns: AnySQLiteColumn[]): SQL {
  return or(
    ...columns.map((column) => sql`${column} like ${pattern} escape '\\'`),
  ) as SQL;
}

function byLocaleOrder(a: Alternate, b: Alternate): number {
  return LOCALES.indexOf(a.locale) - LOCALES.indexOf(b.locale);
}

function dateOf(row: {
  state: "draft" | "scheduled" | "published";
  scheduledAt: Date | null;
  publishedAt: Date | null;
}): Date {
  // Rows reaching here passed publicWhere, so they have an effective date.
  return effectiveDate(row) as Date;
}

// Projects

const effectiveProjectDate = sql`coalesce(${projectTranslations.publishedAt}, ${projectTranslations.scheduledAt})`;

async function projectTagsFor(
  db: Db,
  locale: Locale,
  ids: number[],
): Promise<Map<number, TagRef[]>> {
  const map = new Map<number, TagRef[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      id: projectTags.projectId,
      slug: tagTranslations.slug,
      name: tagTranslations.name,
    })
    .from(projectTags)
    .innerJoin(
      tagTranslations,
      and(
        eq(tagTranslations.tagId, projectTags.tagId),
        eq(tagTranslations.locale, locale),
      ),
    )
    .where(inArray(projectTags.projectId, ids))
    .orderBy(asc(tagTranslations.name));
  for (const { id, slug, name } of rows)
    map.set(id, [...(map.get(id) ?? []), { slug, name }]);
  return map;
}

function tagFilter(
  tag: string | undefined,
  locale: Locale,
  joinTable: typeof projectTags | typeof postTags,
  owner: SQL,
): SQL | undefined {
  if (tag === undefined || tag === "") return undefined;
  // Raw `exists (...)`: drizzle's exists() does not parenthesize a sql`` fragment.
  return sql`exists (select 1 from ${joinTable} inner join ${tagTranslations} on ${tagTranslations.tagId} = ${joinTable.tagId} where ${owner} and ${tagTranslations.locale} = ${locale} and ${tagTranslations.slug} = ${tag})`;
}

export async function listProjects(
  db: Db,
  f: ListFilter,
): Promise<ProjectCard[]> {
  const pattern = likePattern(f.q);
  const query = db
    .select({
      id: projects.id,
      slug: projectTranslations.slug,
      title: projectTranslations.title,
      summary: projectTranslations.summary,
      coverKey: projects.coverKey,
      role: projects.role,
      startedOn: projects.startedOn,
      endedOn: projects.endedOn,
      featuredPosition: projects.featuredPosition,
      state: projectTranslations.state,
      scheduledAt: projectTranslations.scheduledAt,
      publishedAt: projectTranslations.publishedAt,
    })
    .from(projectTranslations)
    .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
    .where(
      and(
        eq(projectTranslations.locale, f.locale),
        publicWhere(projectTranslations, f.now),
        pattern === null
          ? undefined
          : searchWhere(pattern, [
              projectTranslations.title,
              projectTranslations.summary,
              projectTranslations.bodyMd,
            ]),
        tagFilter(
          f.tag,
          f.locale,
          projectTags,
          sql`${projectTags.projectId} = ${projects.id}`,
        ),
      ),
    )
    .orderBy(
      sql`${projects.featuredPosition} is null`,
      asc(projects.featuredPosition),
      desc(effectiveProjectDate),
      desc(projects.id),
    );
  const rows = await (f.limit === undefined ? query : query.limit(f.limit));
  const tagMap = await projectTagsFor(
    db,
    f.locale,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    summary: r.summary,
    coverKey: r.coverKey,
    role: r.role,
    startedOn: r.startedOn,
    endedOn: r.endedOn,
    featured: r.featuredPosition !== null,
    date: dateOf(r),
    tags: tagMap.get(r.id) ?? [],
  }));
}

export async function getProject(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<ProjectDetail | null> {
  const [row] = await db
    .select({ project: projects, translation: projectTranslations })
    .from(projectTranslations)
    .innerJoin(projects, eq(projects.id, projectTranslations.projectId))
    .where(
      and(
        eq(projectTranslations.locale, a.locale),
        eq(projectTranslations.slug, a.slug),
        publicWhere(projectTranslations, a.now),
      ),
    );
  if (!row) return null;
  const { project: p, translation: t } = row;
  const [tagMap, images, alternates] = await Promise.all([
    projectTagsFor(db, a.locale, [p.id]),
    db
      .select({ key: projectImages.key, alt: projectImages.alt })
      .from(projectImages)
      .where(eq(projectImages.projectId, p.id))
      .orderBy(asc(projectImages.position), asc(projectImages.id)),
    db
      .select({
        locale: projectTranslations.locale,
        slug: projectTranslations.slug,
      })
      .from(projectTranslations)
      .where(
        and(
          eq(projectTranslations.projectId, p.id),
          publicWhere(projectTranslations, a.now),
        ),
      ),
  ]);
  return {
    id: p.id,
    slug: t.slug,
    title: t.title,
    summary: t.summary,
    coverKey: p.coverKey,
    role: p.role,
    startedOn: p.startedOn,
    endedOn: p.endedOn,
    featured: p.featuredPosition !== null,
    date: dateOf(t),
    tags: tagMap.get(p.id) ?? [],
    bodyHtml: t.bodyHtml,
    liveUrl: p.liveUrl,
    sourceUrl: p.sourceUrl,
    images,
    alternates: alternates.sort(byLocaleOrder),
  };
}

// Posts

const effectivePostDate = sql`coalesce(${postTranslations.publishedAt}, ${postTranslations.scheduledAt})`;

async function postTagsFor(
  db: Db,
  locale: Locale,
  ids: number[],
): Promise<Map<number, TagRef[]>> {
  const map = new Map<number, TagRef[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      id: postTags.postId,
      slug: tagTranslations.slug,
      name: tagTranslations.name,
    })
    .from(postTags)
    .innerJoin(
      tagTranslations,
      and(
        eq(tagTranslations.tagId, postTags.tagId),
        eq(tagTranslations.locale, locale),
      ),
    )
    .where(inArray(postTags.postId, ids))
    .orderBy(asc(tagTranslations.name));
  for (const { id, slug, name } of rows)
    map.set(id, [...(map.get(id) ?? []), { slug, name }]);
  return map;
}

export async function listPosts(db: Db, f: ListFilter): Promise<PostCard[]> {
  const pattern = likePattern(f.q);
  const query = db
    .select({
      id: posts.id,
      slug: postTranslations.slug,
      title: postTranslations.title,
      excerpt: postTranslations.excerpt,
      coverKey: posts.coverKey,
      state: postTranslations.state,
      scheduledAt: postTranslations.scheduledAt,
      publishedAt: postTranslations.publishedAt,
    })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(
      and(
        eq(postTranslations.locale, f.locale),
        publicWhere(postTranslations, f.now),
        pattern === null
          ? undefined
          : searchWhere(pattern, [
              postTranslations.title,
              postTranslations.excerpt,
              postTranslations.bodyMd,
            ]),
        tagFilter(
          f.tag,
          f.locale,
          postTags,
          sql`${postTags.postId} = ${posts.id}`,
        ),
      ),
    )
    .orderBy(desc(effectivePostDate), desc(posts.id));
  const rows = await (f.limit === undefined ? query : query.limit(f.limit));
  const tagMap = await postTagsFor(
    db,
    f.locale,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    coverKey: r.coverKey,
    date: dateOf(r),
    tags: tagMap.get(r.id) ?? [],
  }));
}

export async function getPost(
  db: Db,
  a: { locale: Locale; slug: string; now: Date },
): Promise<PostDetail | null> {
  const [row] = await db
    .select({ post: posts, translation: postTranslations })
    .from(postTranslations)
    .innerJoin(posts, eq(posts.id, postTranslations.postId))
    .where(
      and(
        eq(postTranslations.locale, a.locale),
        eq(postTranslations.slug, a.slug),
        publicWhere(postTranslations, a.now),
      ),
    );
  if (!row) return null;
  const { post: p, translation: t } = row;
  const [tagMap, alternates] = await Promise.all([
    postTagsFor(db, a.locale, [p.id]),
    db
      .select({ locale: postTranslations.locale, slug: postTranslations.slug })
      .from(postTranslations)
      .where(
        and(
          eq(postTranslations.postId, p.id),
          publicWhere(postTranslations, a.now),
        ),
      ),
  ]);
  return {
    id: p.id,
    slug: t.slug,
    title: t.title,
    excerpt: t.excerpt,
    coverKey: p.coverKey,
    date: dateOf(t),
    tags: tagMap.get(p.id) ?? [],
    bodyHtml: t.bodyHtml,
    updatedAt: t.updatedAt,
    alternates: alternates.sort(byLocaleOrder),
  };
}

// Tags

export async function listTags(
  db: Db,
  a: { locale: Locale; now: Date; kind: "project" | "post" },
): Promise<TagRef[]> {
  const columns = { slug: tagTranslations.slug, name: tagTranslations.name };
  const rows =
    a.kind === "project"
      ? await db
          .selectDistinct(columns)
          .from(tagTranslations)
          .innerJoin(projectTags, eq(projectTags.tagId, tagTranslations.tagId))
          .innerJoin(
            projectTranslations,
            and(
              eq(projectTranslations.projectId, projectTags.projectId),
              eq(projectTranslations.locale, a.locale),
            ),
          )
          .where(
            and(
              eq(tagTranslations.locale, a.locale),
              publicWhere(projectTranslations, a.now),
            ),
          )
          .orderBy(asc(tagTranslations.name))
      : await db
          .selectDistinct(columns)
          .from(tagTranslations)
          .innerJoin(postTags, eq(postTags.tagId, tagTranslations.tagId))
          .innerJoin(
            postTranslations,
            and(
              eq(postTranslations.postId, postTags.postId),
              eq(postTranslations.locale, a.locale),
            ),
          )
          .where(
            and(
              eq(tagTranslations.locale, a.locale),
              publicWhere(postTranslations, a.now),
            ),
          )
          .orderBy(asc(tagTranslations.name));
  return rows;
}

// Profile, experience, skills, résumé

function parseLinks(json: string): { label: string; url: string }[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (l): l is { label: string; url: string } =>
        typeof l?.label === "string" && typeof l?.url === "string",
    );
  } catch {
    return [];
  }
}

export async function getProfile(
  db: Db,
  locale: Locale,
): Promise<{
  email: string | null;
  links: { label: string; url: string }[];
  portraitKey: string | null;
  translation: {
    displayName: string;
    headline: string;
    intro: string;
    bioHtml: string;
    availability: string;
  } | null;
  locales: Locale[];
}> {
  const [[row], translations] = await Promise.all([
    db.select().from(profile).where(eq(profile.id, 1)),
    db
      .select()
      .from(profileTranslations)
      .where(eq(profileTranslations.profileId, 1)),
  ]);
  const current = translations.find((t) => t.locale === locale);
  return {
    email: row?.email ?? null,
    links: row ? parseLinks(row.links) : [],
    portraitKey: row?.portraitKey ?? null,
    translation: current
      ? {
          displayName: current.displayName,
          headline: current.headline,
          intro: current.intro,
          bioHtml: current.bioHtml,
          availability: current.availability,
        }
      : null,
    locales: LOCALES.filter((l) => translations.some((t) => t.locale === l)),
  };
}

export async function listExperience(
  db: Db,
  locale: Locale,
): Promise<
  {
    id: number;
    organization: string;
    organizationUrl: string | null;
    location: string;
    startedOn: string;
    endedOn: string | null;
    role: string;
    summaryHtml: string;
  }[]
> {
  return db
    .select({
      id: experiences.id,
      organization: experiences.organization,
      organizationUrl: experiences.organizationUrl,
      location: experiences.location,
      startedOn: experiences.startedOn,
      endedOn: experiences.endedOn,
      role: experienceTranslations.role,
      summaryHtml: experienceTranslations.summaryHtml,
    })
    .from(experiences)
    .innerJoin(
      experienceTranslations,
      and(
        eq(experienceTranslations.experienceId, experiences.id),
        eq(experienceTranslations.locale, locale),
      ),
    )
    .orderBy(asc(experiences.position), asc(experiences.id));
}

export async function listSkillGroups(
  db: Db,
  locale: Locale,
): Promise<{ id: number; name: string; skills: string[] }[]> {
  const groups = await db
    .select({ id: skillGroups.id, name: skillGroupTranslations.name })
    .from(skillGroups)
    .innerJoin(
      skillGroupTranslations,
      and(
        eq(skillGroupTranslations.skillGroupId, skillGroups.id),
        eq(skillGroupTranslations.locale, locale),
      ),
    )
    .orderBy(asc(skillGroups.position), asc(skillGroups.id));
  if (groups.length === 0) return [];
  const rows = await db
    .select({ groupId: skills.skillGroupId, name: skills.name })
    .from(skills)
    .where(
      inArray(
        skills.skillGroupId,
        groups.map((g) => g.id),
      ),
    )
    .orderBy(asc(skills.position), asc(skills.id));
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    skills: rows.filter((s) => s.groupId === g.id).map((s) => s.name),
  }));
}

export async function getResume(
  db: Db,
  locale: Locale,
): Promise<{
  title: string;
  description: string;
  pdfKey: string | null;
  updatedAt: Date;
} | null> {
  const [row] = await db
    .select({
      title: resumeTranslations.title,
      description: resumeTranslations.description,
      pdfKey: resumeTranslations.pdfKey,
      updatedAt: resume.updatedAt,
    })
    .from(resume)
    .innerJoin(
      resumeTranslations,
      and(
        eq(resumeTranslations.resumeId, resume.id),
        eq(resumeTranslations.locale, locale),
      ),
    )
    .where(eq(resume.id, 1));
  return row ?? null;
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/content`
Expected: all pass (public 7, request-path 1, plus the earlier content files). Then `pnpm check; echo EXIT=$?` → `EXIT=0`; this phase's Vitest files hold 49 tests in total (schema 6, migrate 2, healthz 3, crypto 5, storage 3, slug 5, uploads 4, markdown 3, publishing 10, public 7, request-path 1); with Phase 1's remaining 15 the full run is 64 passed.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/server/content/public.ts test/content/public.test.ts test/content/request-path.test.ts
git commit -m "feat(content): public read queries behind the publishing predicate"
```

### Task 2.8: Docs and gates for Phase 2

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update README.** Add a "Data" section describing only what works now:
  - `DATA_DIR` (default `./data`; `/data` in Docker) holds `portfolio.db` (SQLite) and `uploads/`; `pnpm start` runs `scripts/migrate.mjs` first, which creates both and applies `drizzle/` migrations; one process per database file.
  - Changing the schema: edit `src/lib/server/db/schema.ts`, run `pnpm db:generate --name <change>`, commit `drizzle/` with the schema; never hand-edit generated files.
  - `/healthz` returns 200 only after a query against the migrated database (503 otherwise), which is what the compose healthcheck reads.
  - Tests use an in-memory database (`createTestDb()` in `test/helpers/db.ts`); e2e uses a fresh `tmp/e2e-data`.
  - `pnpm dev` does not migrate: run `node scripts/migrate.mjs` once (and after pulling a new migration) before `pnpm dev`, or `/healthz` answers 503.

  Fix the lines this phase makes stale:
  - "What works today": `` `/healthz` answers `200 ok`. `` → `` `/healthz` answers `200 ok` once the migrated database answers a query, `503` otherwise. ``
  - "Develop" block: add `node scripts/migrate.mjs   # creates ./data and applies migrations` before `pnpm dev`.
  - Scripts table: `pnpm start` → "Applies migrations, then runs the built server (`PORT`, `HOST`, `DATA_DIR`, `SITE_URL` from the env)"; add a `pnpm db:generate` row ("Generates a migration in `drizzle/` from `schema.ts`; pass `--name <change>`"); the `image-smoke.sh` row adds "migrations" to its list.
  - Configuration: `DATA_DIR` meaning → "Holds `portfolio.db` and `uploads/` (`/data` in Docker)".

  Do not describe admin, uploads UI or public pages; they do not exist yet.

- [ ] **Step 2: Gates.**

```bash
npx --yes prettier@3 --check README.md docs/superpowers/plans/2026-12-14-portfolio-v5-phase-2-data-layer.md docs/superpowers/plans/2026-12-14-portfolio-v5.md
pnpm check; echo EXIT=$?
pnpm e2e:docker; echo EXIT=$?      # macOS host; on Linux/CI: pnpm e2e
bash scripts/image-smoke.sh; echo EXIT=$?
```

Expected: Prettier clean; every `EXIT=0`, read directly (no pipe to `tail`); image-smoke's OK line includes `migrations 1/1`. `git status --short` shows no `data/` or `tmp/` paths.

- [ ] **Step 3: Owner checks (record as pending, don't claim).**
  - On the Mac: `pnpm build && pnpm start`, open `http://localhost:4321/healthz` → `ok`; `./data/portfolio.db` and `./data/uploads/` exist.
  - On the home box after merge: `git pull && docker compose up -d --build`, `docker compose ps` shows `healthy`; `docker compose logs app | grep migrate` shows `is up to date`.

- [ ] **Step 4: Commit.**

```bash
git add README.md
git commit -m "docs: describe the data folder, migrations and health check"
```

No push, PR or merge without the owner.

---

## Self-review

**Spec coverage (this phase).** §5 adapters: database (`createDb`, `getDb`, libsql `file:` under `DATA_DIR`, `batch` verified), storage (`Storage`, `fsStorage`, `memoryStorage`, `getStorage`) — Tasks 2.1–2.3; mailer is Phase 7. §5 CPU budget: indexes `(locale, state, published_at)` and unique `(locale, slug)` in Task 2.1; markdown kept off the request path (Task 2.7 request-path test). §7 content model: every entity and translation table with `unique (parent, locale)` (Task 2.1); publication states, shared predicate, effective date, due-schedule-as-published, English-first rule incl. later edits, unpublish → draft (Task 2.6); slugs with diacritics (Task 2.4); markdown render → drop raw HTML → sanitize → highlight (Task 2.5); search `LIKE` within locale with predicate, tag filter by localized slug, tags without a translation omitted (Task 2.7). §6 missing content: public queries return `null`/empty for untranslated locales, never English (Task 2.7 tests). §10 uploads: allowlist JPEG/PNG/WebP/AVIF/PDF by magic bytes, 5 MB/10 MB caps, content-addressed keys (Task 2.4). §11 migrations on start before listening (spec's container command updated in Task 2.2), `/healthz` after a DB query with 503 on any failure, image smoke checks migrations (Task 2.2). §13 tests: predicate incl. due/not-due/draft, English-first, unique slugs per locale, slug diacritics, markdown, search/tag isolation, `hreflang` alternates, upload validation — all present.

**Placeholder scan.** Every code step has the full file; every run step has a command and expected output. No conditional edits remain: the Phase 1 files were checked on 2026-12-15 and each instruction names the exact current content it changes.

**Contract-name consistency.** Names and signatures match the parent: `Db`, `createDb`, `getDb`, `getStorage`, `siteUrl`, `StoredFile`, `Storage`, `memoryStorage`, `fsStorage`, `UploadKind`, `MEDIA_KEY`, `UploadCheck`, `validateUpload`, `contentKey`, `sha256Hex`, `randomToken`, `timingSafeEqual`, `toBase64Url`, `fromBase64Url`, `hashIp`, `publicWhere`, `effectiveDate`, `displayState`, `TranslationTiming`, `checkPublishOrder`, `Intent`, `applyIntent`, `slugify`, `uniqueSlug`, `renderMarkdown`, and all public-query types/functions. Additions (`databaseReady`, `likePattern`, `READ_STATES`, `DELIVERY_STATES`, fixture builders) are listed below for the parent.

## Parent plan changes

All applied to `2026-12-14-portfolio-v5.md` already; do not edit the parent again for them: `databaseReady` in the `client.ts` contract, the fixture-builder pointer for `test/helpers/db.ts`, `READ_STATES`/`DELIVERY_STATES`, `likePattern`, the two `applyIntent` error strings, toolchain facts 15 and 19, and (2026-12-15) `listExperience` ordered by `position`.

Spec deviations, recorded here rather than in the spec: Vitest uses `:memory:` databases (spec §13 says a temp SQLite file; only the migrate test uses a file); `listProjects` keeps featured projects first even when `q` is set (spec §7 says search results are newest first; the parent's ordering wins).
