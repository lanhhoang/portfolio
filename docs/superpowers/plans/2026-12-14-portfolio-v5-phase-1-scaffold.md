# Portfolio v5 Phase 1: Scaffold and CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the empty Astro 7 app with its full toolchain (Svelte, Tailwind, Biome, Vitest, Playwright), locale routing, `/healthz`, the Docker image and compose file, the image smoke and e2e-in-Docker scripts, and the GitHub Actions quality workflow.

**Usable result:** `pnpm check` and `pnpm e2e:docker` (macOS) / `pnpm e2e` (Linux, CI) are green. `/` redirects to `/en`, `/fr` or `/vi` (cookie → `Accept-Language` → `en`); `/:locale` shows a placeholder and saves the locale cookie; `/zz` is a 404 page; `/healthz` answers `200 ok`. `bash scripts/image-smoke.sh` builds and boots the image as uid 65532. `.github/workflows/quality.yml` runs check + e2e, audit and image smoke.

**Architecture:** Astro 7 SSR (`output: "server"`, `@astrojs/node` standalone) with the Svelte and Tailwind integrations wired but unused until later phases. One pure module, `src/lib/i18n/locales.ts`, owns the locale list and `pickLocale`; the middleware and the `/` endpoint are thin wrappers over it. No database yet: Phase 2 adds it, the migration step in `start`, and the DB query in `/healthz`.

**Tech Stack:** Node 24, pnpm 12.9.1, Astro 7.5.1, `@astrojs/node` 11.2, `@astrojs/svelte` 9.1, Svelte 5.61, Tailwind CSS 4.3 (`@tailwindcss/vite`), Vitest 5.1, Playwright 1.66, Biome 2.6.11, TypeScript 6.0, `@astrojs/check` 0.9.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§3 constraints, §5 stack, §6 routes, §11 deployment and CI)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts (Environment, Scripts, Locales). The parent wins on conflict; edit both in one commit.

**Branch:** `20261215-portfolio-v5-phase-1-scaffold`, already created from `master` at `1379f9c` (planning PR #96 merged). One phase, one PR.

**Depends on:** nothing from earlier phases. The repo holds only `.gitignore`, `.ruby-lsp/` (ignored by its own `.gitignore`), `tmp/` (ignored) and `docs/`.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders.
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `pnpm dlx prettier@3 --check <file>`.

Phase 1 additions:

- Write every file by hand from this plan. No `pnpm create astro`, no `astro add`: they write different defaults (sample pages, `tsconfig` variants, Prettier) that this plan does not want.
- Dependency ranges are exactly the ones in Task 1.1's `package.json`. If `pnpm install` resolves a newer patch or minor, that is fine; a resolution that breaks `pnpm check` is pinned back with an exact version in `package.json`, and the reason goes in the PR body.
- `typescript` stays `~6.0.3` (parent fact 1). Do not accept a TypeScript 7 bump.
- `test/middleware.test.ts` imports `src/middleware.ts`, which imports `astro:middleware`. That is allowed: Vitest runs through `getViteConfig`, which resolves `astro:*` virtual modules. The "tests never import `astro:*`" rule is about domain modules, not the middleware's own unit test.

## Review Focus

None of the parent's Review Focus items (1–5) are exercised in this phase: there is no content, no admin, no markdown and no contact yet. Phase-local items, each pinned to a test in this plan:

6. **An unknown first path segment must never render a page as if it were a locale** (`/zz`, `/de/anything`, `/EN`). Task 1.2 unit test `"middleware 404s unknown locales without rendering the page"` and Task 1.3 e2e `"an unknown locale is a 404 page"`.
7. **Locale detection order for `/`**: a valid saved cookie beats `Accept-Language`; an invalid cookie is ignored; `q=0`, malformed and out-of-range `q` values are skipped; the parameter name `q` is case-insensitive and may have spaces (`fr;Q=0.5`, `fr;q = 0.5`); nothing supported → `en`. Task 1.1 tests `"a valid locale cookie wins over Accept-Language"`, `"an invalid cookie is ignored"`, `"q=0 and malformed entries are skipped"`, `"the q parameter name is case-insensitive and may have spaces"`, `"falls back to en without a supported language"`.
8. **Cross-origin form posts are rejected** (spec §10 CSRF, parent fact 5), so later admin forms inherit the protection from config, not from per-form code. Task 1.3 e2e `"a cross-origin form post is rejected"`, and the same-origin control `"a same-origin form post from the page is accepted"` (a real form still gets through the check).

---

## File map (this phase)

| File                                                                                      | Responsibility                                                                      | Task |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---- |
| `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.nvmrc`                         | Dependencies, scripts (parent "Scripts" contract), pnpm 12 build approvals, Node 24 | 1.1  |
| `.gitignore`                                                                              | Rewritten for this Astro app                                                        | 1.1  |
| `tsconfig.json`, `src/env.d.ts`                                                           | Strict TS; `App.Locals.locale`                                                      | 1.1  |
| `astro.config.mjs`, `svelte.config.js`                                                    | SSR, Node adapter, Svelte, Tailwind, CSP, origin check, env schema                  | 1.1  |
| `biome.json`                                                                              | Format + lint (alf config) with the portability override                            | 1.1  |
| `vitest.config.ts`                                                                        | Vitest through `getViteConfig`                                                      | 1.1  |
| `src/styles/global.css`                                                                   | `@import "tailwindcss";` (Phase 5 adds tokens)                                      | 1.1  |
| `src/lib/i18n/locales.ts`, `test/i18n/locales.test.ts`                                    | Parent "Locales" contract                                                           | 1.1  |
| `src/middleware.ts`, `test/middleware.test.ts`                                            | Locale guard + locale cookie                                                        | 1.2  |
| `src/pages/index.ts`, `src/pages/healthz.ts`, `test/pages/endpoints.test.ts`              | `/` redirect; `/healthz` (no DB until Phase 2)                                      | 1.2  |
| `src/pages/[locale]/index.astro`, `src/pages/404.astro`, `test/pages/placeholder.test.ts` | Placeholder locale home; not-found page (container renders)                         | 1.2  |
| `playwright.config.ts`, `e2e/smoke.spec.ts`                                               | e2e against the built server                                                        | 1.3  |
| `scripts/e2e-docker.sh`                                                                   | `pnpm e2e:docker` for the macOS host                                                | 1.3  |
| `Dockerfile`, `.dockerignore`, `compose.yaml`, `.env.example`                             | Image and LAN runtime                                                               | 1.4  |
| `scripts/image-smoke.sh`                                                                  | Build, boot and probe the image                                                     | 1.4  |
| `.github/workflows/quality.yml`, `.github/dependabot.yml`                                 | CI and dependency updates                                                           | 1.5  |
| `README.md`                                                                               | What works after this phase                                                         | 1.6  |

## Builder calls made in this plan

- **Container port 4321** (Astro's default) everywhere: `Dockerfile` `PORT`, `compose.yaml`, healthcheck, smoke script, `SITE_URL` default. e2e uses 4399 so it never collides with `pnpm dev`.
- **`compose.yaml` publishes `${PORT_BIND:-4321}:4321`.** The spec says "port bound to the LAN interface"; the owner sets `PORT_BIND=192.168.x.y:4321` in `.env` on the box. A new `.env.example` documents it with `SITE_URL`, `HOST_DATA_DIR`, `APP_UID`, `APP_GID`.
- **Locale cookie only on 2xx responses** of `/:locale/**` (`response.ok`). A 404 under `/vi/...` does not overwrite a saved choice.
- **`/` answers `302`** with `Vary: Accept-Language, Cookie` and `Cache-Control: no-store`, so no cache ever serves one visitor's redirect to another.
- **Malformed or out-of-range `q`** (`q=abc`, `q=2`) counts as `q=0` (skipped), per RFC 9110's qvalue grammar. Equal `q` keeps header order.
- **Placeholder and 404 pages are English, minimal and `noindex`.** Phase 5 replaces both with the localized design; the placeholder's only content is the locale label and links to the three locales.
- **`security.actionBodySizeLimit` is left to Phase 4** (parent fact 3 lists it; Phase 4 adds it with the upload e2e that proves it). Phase 1 sets only `checkOrigin` and `csp`.
- **`db:generate` and `admin:hash` scripts are left to Phases 2 and 3**, which add the tools they run.
- **`App.Locals` in Phase 1 has only `locale: Locale | null`.** Phase 3 adds `adminSessionId` (parent contract); declaring it now would leave an unset field typed as always present.
- **`@types/node` is a devDependency** for `process.env` in `playwright.config.ts` (config files may use Node, per the portability rule).
- **`e2e-docker.sh` keeps Linux `node_modules`, `dist/` and `.astro/` in named volumes**, so the container's Linux build never overwrites the host's and leaves no root-owned files in the working tree. Single package, so there is one `node_modules` volume (alf has one per workspace package).
- **Middleware and endpoint unit tests call the handlers directly** with a minimal fake context; the container render covers the two `.astro` pages. e2e covers the same behaviour once more end to end through the built server.
- **`CMD` runs node directly under tini.** `ENTRYPOINT ["tini", "--"]` with `CMD ["node", "dist/server/entry.mjs"]`, not `pnpm start`: pnpm 12 wraps scripts in a watchdog that SIGKILLs the process group, so `docker stop` ended node with exit 137, and node as PID 1 ignores SIGTERM. `docker stop` now exits 143 and `image-smoke.sh` asserts it. `pnpm_config_verify_deps_before_run=false` stays.
- **One URL per page.** `trailingSlash: "never"` in `astro.config.mjs`: `/en/` and `/healthz/` answer `301` to the bare path, and the e2e suite checks it.

## Checked (spike, 2026-12-14, `/tmp/v5spike/p1`, a fresh copy built from this plan's files)

Every file in this plan was written there, installed with pnpm 12.9.1 on Node 24.21 and run. Results:

- `pnpm install` resolved exactly: astro 7.5.1, @astrojs/node 11.2.0, @astrojs/svelte 9.1.7, svelte 5.61.0, tailwindcss + @tailwindcss/vite 4.3.5, @astrojs/check 0.9.12, @biomejs/biome 2.6.11, @playwright/test 1.66.0, @types/node 26.6.12, typescript 6.0.3, vitest 5.1.2. Only `esbuild` needed `allowBuilds`; no `minimumReleaseAgeExclude` entry was needed.
- `pnpm check` → `EXIT=0` (Biome format + lint on 24 files including `.astro`, `astro check` 0 errors, Vitest 4 files / 15 tests).
- **`astro check` fails on a `vitest.config.ts` without `/// <reference types="vitest/config" />`** (`ts(2353): 'test' does not exist in type 'UserConfig'`). This plan includes the reference (parent fact 15).
- Biome's override flags `process.env` in `src/lib/bad.ts` (`lint/correctness/noProcessGlobal`) and accepts `node:fs/promises` in `src/lib/server/node/ok.ts` (both throwaway files, deleted after).
- RED runs: with the source files absent, the test files fail with `Cannot find module '../../src/lib/i18n/locales'`, `'../src/middleware'`, `'../../src/pages/healthz'`, `'../../src/pages/[locale]/index.astro'`.
- `experimental_AstroContainer.renderToString(Page, { params: { locale: "vi" } })` renders the dynamic page; importing `src/middleware.ts` (which imports `astro:middleware`) works under `getViteConfig`.
- Built server (`node dist/server/entry.mjs`) by `curl`: `/` → 302 `/en`; `Accept-Language: fr-CA,fr;q=0.9` → `/fr`; cookie `locale=vi` + `Accept-Language: fr` → `/vi`; cookie `locale=xx` + `vi` → `/vi`; `/en` 200 with `set-cookie: locale=en; Path=/; Max-Age=31536000; SameSite=Lax` and a `content-security-policy` header; `/zz`, `/zz/x`, `/nope` → 404 rendering `404.astro`; `/healthz` 200 `ok`; `POST /en` with `Origin: http://evil.example` → 403.
- `pnpm e2e:docker` in `mcr.microsoft.com/playwright:v1.66.0-noble` → 6 passed.
- `bash scripts/image-smoke.sh` → `image-smoke: OK (portfolio:smoke, 670MB, uid 65532, /healthz 200, /data writable, / -> /fr, /en 200, /zz 404)`. **First attempt failed**: the container exited with `ERR_PNPM_LOCKFILE_READ_FILE … Permission denied`, because pnpm 12 writes a fresh `pnpm-lock.yaml` with mode `0600` and `pnpm start` reads it as uid 65532. The Dockerfile's `COPY --chmod=644` fixes it (a git checkout gives `0644`, which is why alf never hit it).
- `docker compose config -q` passes. `rhysd/actionlint:1.7.7` on the workflow and `shellcheck` 0.12 on both scripts: no findings.
- `pnpm audit --prod --audit-level high` exits 0 (3 moderate advisories at the time: GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff).
- In a separate fresh copy holding only Task 1.1's files (no pages, no middleware), `pnpm install --frozen-lockfile`, `pnpm check` (`EXIT=0`, 8 tests) and `pnpm build` all pass, so Task 1.1 is green on its own.

## Post-review fixes (2026-12-15)

A review of the committed phase (`64288f1`, `96115d0`, `6dd1196`) found four issues. The plan text below now matches the fixed files:

1. **Case-insensitive `q`.** The `q` parameter name is matched case-insensitively and trimmed (`fr;Q=0.5`, `fr;q = 0.5`) in `src/lib/i18n/locales.ts`; unit test `"the q parameter name is case-insensitive and may have spaces"` (Task 1.1).
2. **One URL per page.** `trailingSlash: "never"` in `astro.config.mjs`; `/en/` and `/healthz/` answer `301` to the bare path (Tasks 1.1 and 1.3).
3. **Same-origin form post accepted.** e2e `"a same-origin form post from the page is accepted"` proves the origin check lets a real form through (Task 1.3).
4. **`docker stop` ends with SIGTERM.** tini is PID 1 (`ENTRYPOINT ["tini", "--"]`) and runs `node dist/server/entry.mjs` directly, because pnpm 12's watchdog had SIGKILLed the process group (exit 137). `scripts/image-smoke.sh` asserts exit 143 (Task 1.4).

The counts in "Checked" above are from the spike before these fixes (6 e2e tests, 15 unit tests, a smoke OK line without `stop 143`). The Expected lines carry the current counts: 8 e2e tests, 16 unit tests.

---

### Task 1.1: Toolchain and locales

**Files:**

- Create: `package.json`, `pnpm-lock.yaml` (generated), `pnpm-workspace.yaml`, `.nvmrc`, `tsconfig.json`, `astro.config.mjs`, `svelte.config.js`, `biome.json`, `vitest.config.ts`, `src/env.d.ts`, `src/styles/global.css`, `src/lib/i18n/locales.ts`
- Modify: `.gitignore` (full rewrite)
- Test: `test/i18n/locales.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: the parent's **Scripts** contract (with Phase 1's `start` = `node dist/server/entry.mjs`; Phase 2 prepends `node scripts/migrate.mjs && `), the parent's **Environment** rows for `DATA_DIR` and `SITE_URL` (readable with `import { DATA_DIR, SITE_URL } from "astro:env/server"`), and the parent's **Locales** contract exactly:

```ts
export const LOCALES = ["en", "fr", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";
export const LOCALE_LABELS: Record<Locale, string>;
export function isLocale(value: unknown): value is Locale;
export function pickLocale(
  cookie: string | undefined,
  acceptLanguage: string | null,
): Locale;
```

- Produces: `App.Locals.locale: Locale | null` in `src/env.d.ts`.

- [ ] **Step 1: Confirm the branch.**

```bash
git fetch origin && git status -sb   # on 20261215-portfolio-v5-phase-1-scaffold, clean
git merge-base --is-ancestor origin/master HEAD && echo up-to-date
```

Expected: the branch line names `20261215-portfolio-v5-phase-1-scaffold` and `up-to-date` prints. If `origin/master` moved, `git rebase origin/master` first.

- [ ] **Step 2: Write `package.json`.**

<!-- prettier-ignore -->
```json
{
  "name": "portfolio",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.9.1",
  "engines": {
    "node": ">=24.15.0"
  },
  "scripts": {
    "dev": "astro dev",
    "build": "astro build",
    "start": "node dist/server/entry.mjs",
    "format": "biome format --write .",
    "format:check": "biome format .",
    "lint": "biome lint .",
    "typecheck": "astro check",
    "test": "vitest run",
    "check": "pnpm format:check && pnpm lint && pnpm typecheck && pnpm test",
    "e2e": "pnpm build && playwright test",
    "e2e:docker": "bash scripts/e2e-docker.sh"
  },
  "dependencies": {
    "@astrojs/node": "^11.2.0",
    "@astrojs/svelte": "^9.1.7",
    "@tailwindcss/vite": "^4.3.5",
    "astro": "^7.5.1",
    "svelte": "^5.61.0",
    "tailwindcss": "^4.3.5"
  },
  "devDependencies": {
    "@astrojs/check": "^0.9.12",
    "@biomejs/biome": "^2.6.11",
    "@playwright/test": "^1.66.0",
    "@types/node": "^26.6.12",
    "typescript": "~6.0.3",
    "vitest": "^5.1.2"
  }
}
```

- [ ] **Step 3: Write `pnpm-workspace.yaml` and `.nvmrc`.** pnpm 12 refuses unapproved build scripts (parent fact 2); only `esbuild` needs approval here.

<!-- prettier-ignore -->
```yaml
allowBuilds:
  esbuild: true
```

`.nvmrc` holds the single line `24`.

- [ ] **Step 4: Rewrite `.gitignore`** (replaces the generic Node template that is there now; keeps `tmp/`, agent scratch and `.ruby-lsp/` ignored).

<!-- prettier-ignore -->
```gitignore
# Dependencies
node_modules/
.pnpm-store/

# Build output and Astro's generated types
dist/
.astro/

# App data (SQLite database, uploads)
data/

# Test output
test-results/
playwright-report/
coverage/

# Environment (never commit secrets)
.env
.env.*
!.env.example

# Logs
*.log

# Caches and scratch
tmp/
.cache/
*.tsbuildinfo
vite.config.*.timestamp-*

# Agent scratch
.claude/
.playwright-mcp/
.superpowers/
.ruby-lsp/

# OS
.DS_Store
```

- [ ] **Step 5: Install.**

Run: `corepack enable && pnpm install; echo EXIT=$?`
Expected: `EXIT=0`, a new `pnpm-lock.yaml`, and the dependency list printed with astro 7.5.x, svelte 5.61.x, vitest 5.1.x, typescript 6.0.x. If pnpm stops on an unapproved build script, add exactly that package to `allowBuilds` (parent fact 2). If it stops on `minimumReleaseAge`, add the exact `name@version` it names to a `minimumReleaseAgeExclude` list in `pnpm-workspace.yaml`; never lower the age.

- [ ] **Step 6: Write the configs.**

`tsconfig.json`:

<!-- prettier-ignore -->
```json
{
  "extends": "astro/tsconfigs/strict",
  "include": [".astro/types.d.ts", "**/*"],
  "exclude": ["dist"]
}
```

`astro.config.mjs` (parent fact 3; Phases 3 and 7 add their env rows to `env.schema`):

<!-- prettier-ignore -->
```js
// @ts-check
import node from "@astrojs/node";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";

export default defineConfig({
  output: "server",
  trailingSlash: "never",
  adapter: node({ mode: "standalone" }),
  integrations: [svelte()],
  security: { checkOrigin: true, csp: true },
  vite: { plugins: [tailwindcss()] },
  env: {
    schema: {
      DATA_DIR: envField.string({ context: "server", access: "secret", default: "./data" }),
      SITE_URL: envField.string({
        context: "server",
        access: "secret",
        default: "http://localhost:4321",
      }),
    },
  },
});
```

`svelte.config.js`:

<!-- prettier-ignore -->
```js
import { vitePreprocess } from "@astrojs/svelte";

export default { preprocess: vitePreprocess() };
```

`biome.json` (alf's config; the override is the portability rule; `useIgnoreFile` keeps `dist/`, `.astro/` and `node_modules/` out through `.gitignore`):

<!-- prettier-ignore -->
```json
{
  "$schema": "https://biomejs.dev/schemas/2.6.11/schema.json",
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "includes": ["**", "!**/*.md", "!pnpm-lock.yaml", "!drizzle"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "preset": "recommended"
    }
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "double",
      "semicolons": "always"
    }
  },
  "html": {
    "experimentalFullSupportEnabled": true,
    "formatter": {
      "enabled": true,
      "indentScriptAndStyle": true
    }
  },
  "assist": {
    "enabled": true,
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  },
  "css": {
    "parser": {
      "tailwindDirectives": true
    }
  },
  "overrides": [
    {
      "includes": ["src/**", "!src/lib/server/node/**"],
      "linter": {
        "rules": {
          "correctness": {
            "noNodejsModules": "error",
            "noProcessGlobal": "error"
          }
        }
      }
    }
  ]
}
```

`vitest.config.ts` (the triple-slash reference is required: without it `astro check` reports `ts(2353): Object literal may only specify known properties, and 'test' does not exist in type 'UserConfig'`):

<!-- prettier-ignore -->
```ts
/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

export default getViteConfig({
  test: {
    include: ["test/**/*.test.ts"],
  },
});
```

`src/styles/global.css`:

<!-- prettier-ignore -->
```css
@import "tailwindcss";
```

`src/env.d.ts`:

<!-- prettier-ignore -->
```ts
declare namespace App {
  interface Locals {
    /** Set by middleware for /:locale/** requests; null elsewhere. */
    locale: import("./lib/i18n/locales").Locale | null;
  }
}
```

- [ ] **Step 7: Write the failing locale tests** in `test/i18n/locales.test.ts`.

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_LABELS,
  LOCALES,
  pickLocale,
} from "../../src/lib/i18n/locales";

describe("isLocale", () => {
  test("accepts the three supported locales only", () => {
    for (const locale of LOCALES) expect(isLocale(locale)).toBe(true);
    for (const value of ["", "EN", "de", "en-US", "zz", undefined, null, 1]) {
      expect(isLocale(value)).toBe(false);
    }
  });
});

test("every locale has a native label", () => {
  expect(LOCALE_LABELS).toEqual({ en: "English", fr: "Français", vi: "Tiếng Việt" });
  expect(DEFAULT_LOCALE).toBe("en");
});

describe("pickLocale", () => {
  test("a valid locale cookie wins over Accept-Language", () => {
    expect(pickLocale("vi", "fr-FR,fr;q=0.9")).toBe("vi");
  });

  test("an invalid cookie is ignored", () => {
    expect(pickLocale("de", "fr-FR,fr;q=0.9")).toBe("fr");
    expect(pickLocale("", "vi")).toBe("vi");
  });

  test("the highest-q supported language wins, matched on the primary subtag", () => {
    expect(pickLocale(undefined, "de-DE,de;q=0.9,vi;q=0.8,fr;q=0.7")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=0.5, vi-VN;q=0.9")).toBe("vi");
    expect(pickLocale(undefined, "FR-ca")).toBe("fr");
  });

  test("equal q-values keep header order", () => {
    expect(pickLocale(undefined, "fr, vi")).toBe("fr");
    expect(pickLocale(undefined, "vi;q=0.8, fr;q=0.8")).toBe("vi");
  });

  test("q=0 and malformed entries are skipped", () => {
    expect(pickLocale(undefined, "fr;q=0, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=abc, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, "fr;q=2, vi;q=0.1")).toBe("vi");
    expect(pickLocale(undefined, ";;, ,vi")).toBe("vi");
  });

  test("the q parameter name is case-insensitive and may have spaces", () => {
    expect(pickLocale(undefined, "fr;Q=0.5, vi;q=0.6")).toBe("vi");
    expect(pickLocale(undefined, "fr;q = 0.5, vi;q=0.6")).toBe("vi");
  });

  test("falls back to en without a supported language", () => {
    expect(pickLocale(undefined, null)).toBe("en");
    expect(pickLocale(undefined, "")).toBe("en");
    expect(pickLocale(undefined, "de-DE,ja;q=0.8,*;q=0.5")).toBe("en");
  });
});
```

- [ ] **Step 8: Run to verify RED.**

Run: `pnpm vitest run test/i18n/locales.test.ts`
Expected: FAIL, `Error: Cannot find module '../../src/lib/i18n/locales'`.

- [ ] **Step 9: Implement `src/lib/i18n/locales.ts`.** Parsing rule: split the header on `,`; for each entry take the tag before `;`, lowercase it, keep the primary subtag (before `-`), skip it unless `isLocale`; `q` defaults to 1, a `q` param that does not match the RFC 9110 qvalue grammar counts as 0; drop `q = 0`; sort by `q` descending, then header position.

<!-- prettier-ignore -->
```ts
export const LOCALES = ["en", "fr", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  vi: "Tiếng Việt",
};

/** RFC 9110 qvalue: 0 to 1 with up to three decimals. */
const Q_VALUE = /^(0(\.\d{0,3})?|1(\.0{0,3})?)$/;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Cookie wins if valid, then the first supported Accept-Language tag by q-value (primary subtag), then "en". */
export function pickLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(cookie)) return cookie;
  const ranked: { locale: Locale; q: number; index: number }[] = [];
  for (const [index, part] of (acceptLanguage ?? "").split(",").entries()) {
    const [tag = "", ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isLocale(primary)) continue;
    let q = 1;
    for (const param of params) {
      const [key = "", raw = ""] = param.split("=");
      const value = raw.trim();
      if (key.trim().toLowerCase() === "q") q = Q_VALUE.test(value) ? Number(value) : 0;
    }
    if (q > 0) ranked.push({ locale: primary, q, index });
  }
  ranked.sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked[0]?.locale ?? DEFAULT_LOCALE;
}
```

- [ ] **Step 10: Run to verify GREEN.**

Run: `pnpm vitest run test/i18n/locales.test.ts`
Expected: PASS, `Tests  9 passed (9)`.

- [ ] **Step 11: Format and run the full gate.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: Biome `No fixes applied` on the check pass, `astro check` `0 errors`, Vitest `9 passed`, `EXIT=0`.

- [ ] **Step 12: Check the portability override bites.** Create two throwaway files, lint, then delete them:

```bash
mkdir -p src/lib/server/node
printf 'export const x = process.env.X;\n' > src/lib/bad.ts
printf 'import { readFile } from "node:fs/promises";\nexport const y = readFile;\n' > src/lib/server/node/ok.ts
pnpm lint; echo EXIT=$?
rm src/lib/bad.ts src/lib/server/node/ok.ts && rmdir src/lib/server/node src/lib/server
```

Expected: exactly one diagnostic, `src/lib/bad.ts … lint/correctness/noProcessGlobal`, `Found 1 error.`, `EXIT=1`; nothing reported for `ok.ts`. After the `rm`, `git status --short` lists no `src/lib/server` path.

- [ ] **Step 13: Commit.**

```bash
git add .gitignore .nvmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json astro.config.mjs svelte.config.js biome.json vitest.config.ts src/env.d.ts src/styles/global.css src/lib/i18n/locales.ts test/i18n/locales.test.ts
git commit -m "chore(scaffold): astro toolchain and locale detection"
```

### Task 1.2: Locale routing, `/` redirect, `/healthz` and the 404 page

**Files:**

- Create: `src/middleware.ts`, `src/pages/index.ts`, `src/pages/healthz.ts`, `src/pages/[locale]/index.astro`, `src/pages/404.astro`
- Test: `test/middleware.test.ts`, `test/pages/endpoints.test.ts`, `test/pages/placeholder.test.ts`

**Interfaces:**

- Consumes: `isLocale`, `pickLocale`, `LOCALE_COOKIE`, `LOCALES`, `LOCALE_LABELS` from Task 1.1.
- Produces:
  - `src/middleware.ts` exports `onRequest` (built with `defineMiddleware` from `astro:middleware`). Behaviour: when `context.params.locale` is defined and not a `Locale` → `new Response(null, { status: 404 })` without calling `next()` (Astro renders `404.astro`, parent fact 8); otherwise sets `context.locals.locale` (`Locale` or `null`), calls `next()`, and on a 2xx response for a `/:locale/**` route appends `set-cookie: locale=<l>; Path=/; Max-Age=31536000; SameSite=Lax` (parent Locales contract). Phase 3 extends this file with the admin guard and security headers; keep the locale block first.
  - `GET /` → `302`, `Location: /<pickLocale(cookie, Accept-Language)>`, `Vary: Accept-Language, Cookie`, `Cache-Control: no-store`.
  - `GET /healthz` → `200`, body `ok`, `Content-Type: text/plain; charset=utf-8`, `Cache-Control: no-store`. Phase 2 adds a trivial DB query before answering.
  - `src/pages/[locale]/index.astro`: placeholder with `<html lang={locale}>`, `data-testid="placeholder"` heading `Portfolio (<label>)`, and links to `/en`, `/fr`, `/vi`. Phase 5 replaces it with the home page.
  - `src/pages/404.astro`: English, `noindex`, heading `Page not found`, link to `/`. Phase 5 localizes it.

- [ ] **Step 1: Write the failing tests.**

`test/middleware.test.ts`:

<!-- prettier-ignore -->
```ts
import type { APIContext, MiddlewareNext } from "astro";
import { expect, test } from "vitest";
import { onRequest } from "../src/middleware";

function context(locale: string | undefined): APIContext {
  return { params: { locale }, locals: {} } as unknown as APIContext;
}

const ok: MiddlewareNext = async () => new Response("page");

test("middleware 404s unknown locales without rendering the page", async () => {
  for (const locale of ["zz", "de", "EN"]) {
    let rendered = false;
    const response = await onRequest(context(locale), async () => {
      rendered = true;
      return new Response("page");
    });
    expect((response as Response).status).toBe(404);
    expect(rendered).toBe(false);
  }
});

test("middleware saves a valid locale in a year-long cookie", async () => {
  const ctx = context("fr");
  const response = (await onRequest(ctx, ok)) as Response;
  expect(ctx.locals.locale).toBe("fr");
  expect(response.headers.get("set-cookie")).toBe(
    "locale=fr; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test("middleware leaves non-locale routes and failed responses without a cookie", async () => {
  const plain = context(undefined);
  const response = (await onRequest(plain, ok)) as Response;
  expect(plain.locals.locale).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();

  const missing = (await onRequest(
    context("vi"),
    async () => new Response(null, { status: 404 }),
  )) as Response;
  expect(missing.headers.get("set-cookie")).toBeNull();
});
```

`test/pages/endpoints.test.ts`:

<!-- prettier-ignore -->
```ts
import type { APIContext } from "astro";
import { expect, test } from "vitest";
import { GET as healthz } from "../../src/pages/healthz";
import { GET as root } from "../../src/pages/index";

function context(headers: Record<string, string>, cookie?: string): APIContext {
  return {
    request: new Request("http://localhost/", { headers }),
    cookies: {
      get: (name: string) => (name === "locale" && cookie ? { value: cookie } : undefined),
    },
  } as unknown as APIContext;
}

test("root redirects to the cookie locale, then Accept-Language, then en", async () => {
  const saved = await root(context({ "accept-language": "fr" }, "vi"));
  expect(saved.status).toBe(302);
  expect(saved.headers.get("location")).toBe("/vi");
  expect(saved.headers.get("vary")).toBe("Accept-Language, Cookie");

  const header = await root(context({ "accept-language": "fr-CA,fr;q=0.9" }));
  expect(header.headers.get("location")).toBe("/fr");

  const none = await root(context({}));
  expect(none.headers.get("location")).toBe("/en");
});

test("healthz answers ok without caching", async () => {
  const response = await healthz({} as APIContext);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
```

`test/pages/placeholder.test.ts`:

<!-- prettier-ignore -->
```ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LocaleHome from "../../src/pages/[locale]/index.astro";
import NotFound from "../../src/pages/404.astro";

test("the locale placeholder renders in the requested language", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(LocaleHome, { params: { locale: "vi" } });
  expect(html).toContain('<html lang="vi"');
  expect(html).toContain("Portfolio (Tiếng Việt)");
  expect(html).toContain('href="/fr"');
});

test("the not-found page renders", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(NotFound);
  expect(html).toContain("Page not found");
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/middleware.test.ts test/pages`
Expected: 3 failed files, `Cannot find module '../src/middleware'`, `Cannot find module '../../src/pages/healthz'`, `Cannot find module '../../src/pages/[locale]/index.astro'`.

- [ ] **Step 3: Implement `src/middleware.ts`.**

<!-- prettier-ignore -->
```ts
import { defineMiddleware } from "astro:middleware";
import { isLocale, LOCALE_COOKIE } from "./lib/i18n/locales";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const onRequest = defineMiddleware(async (context, next) => {
  const param = context.params.locale;
  if (param !== undefined && !isLocale(param)) {
    return new Response(null, { status: 404 });
  }
  context.locals.locale = param ?? null;

  const response = await next();
  if (param !== undefined && response.ok) {
    response.headers.append(
      "set-cookie",
      `${LOCALE_COOKIE}=${param}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`,
    );
  }
  return response;
});
```

- [ ] **Step 4: Implement `src/pages/index.ts` and `src/pages/healthz.ts`.**

<!-- prettier-ignore -->
```ts
import type { APIRoute } from "astro";
import { LOCALE_COOKIE, pickLocale } from "../lib/i18n/locales";

export const GET: APIRoute = ({ cookies, request }) => {
  const locale = pickLocale(
    cookies.get(LOCALE_COOKIE)?.value,
    request.headers.get("accept-language"),
  );
  return new Response(null, {
    status: 302,
    headers: {
      location: `/${locale}`,
      vary: "Accept-Language, Cookie",
      "cache-control": "no-store",
    },
  });
};
```

<!-- prettier-ignore -->
```ts
import type { APIRoute } from "astro";

export const GET: APIRoute = () =>
  new Response("ok", {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
```

- [ ] **Step 5: Implement the two pages.** The `isLocale` check in the page narrows the type for TypeScript; the middleware has already rejected anything else.

`src/pages/[locale]/index.astro`:

<!-- prettier-ignore -->
```astro
---
import "../../styles/global.css";
import { isLocale, LOCALE_LABELS, LOCALES } from "../../lib/i18n/locales";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });
---

<html lang={locale}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Portfolio</title>
  </head>
  <body class="mx-auto max-w-prose p-6 font-sans">
    <h1 class="text-2xl font-bold" data-testid="placeholder">
      Portfolio ({LOCALE_LABELS[locale]})
    </h1>
    <nav class="mt-4 flex gap-4" aria-label="Language">
      {LOCALES.map((l) => (
        <a href={`/${l}`} lang={l} aria-current={l === locale ? "page" : undefined}>
          {LOCALE_LABELS[l]}
        </a>
      ))}
    </nav>
  </body>
</html>
```

`src/pages/404.astro`:

<!-- prettier-ignore -->
```astro
---
import "../styles/global.css";
---

<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Page not found</title>
  </head>
  <body class="mx-auto max-w-prose p-6 font-sans">
    <h1 class="text-2xl font-bold">Page not found</h1>
    <p class="mt-4"><a class="underline" href="/">Go to the home page</a></p>
  </body>
</html>
```

- [ ] **Step 6: Run to verify GREEN.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: `astro check` `0 errors`, Vitest `Test Files  4 passed (4)`, `Tests  16 passed (16)`, `EXIT=0`.

- [ ] **Step 7: Probe the built server by hand.**

```bash
pnpm build
PORT=4411 HOST=127.0.0.1 node dist/server/entry.mjs &
sleep 2
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -H 'Accept-Language: fr-CA,fr;q=0.9' http://127.0.0.1:4411/
curl -s -D - -o /dev/null http://127.0.0.1:4411/en | grep -iE '^(HTTP|set-cookie|content-security-policy)' | cut -c1-80
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4411/zz/anything
curl -s http://127.0.0.1:4411/healthz; echo
kill %1
```

Expected, in order: `302 http://127.0.0.1:4411/fr`; `HTTP/1.1 200 OK`, `content-security-policy: script-src 'self' 'sha256-…`, `set-cookie: locale=en; Path=/; Max-Age=31536000; SameSite=Lax`; `404`; `ok`.

- [ ] **Step 8: Commit.**

```bash
git add src/middleware.ts src/pages test/middleware.test.ts test/pages
git commit -m "feat(i18n): locale routing, root redirect, healthz and 404 page"
```

### Task 1.3: Playwright e2e and `pnpm e2e:docker`

**Files:**

- Create: `playwright.config.ts`, `e2e/smoke.spec.ts`, `scripts/e2e-docker.sh`

**Interfaces:**

- Consumes: the routes from Task 1.2; scripts `e2e` (`pnpm build && playwright test`) and `e2e:docker` (`bash scripts/e2e-docker.sh`) from Task 1.1.
- Produces: `playwright.config.ts` running `pnpm start` on `127.0.0.1:4399` with `DATA_DIR=tmp/e2e-data` and `SITE_URL=http://127.0.0.1:4399`, phone viewport (`iPhone 13` on Chromium), ready-check on `/healthz`. Later phases add specs under `e2e/` and env rows to `webServer.env` (Phase 3: `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`), and may add `e2e/fixtures.ts`.
- Produces: `scripts/e2e-docker.sh [playwright args…]`, which reads the Playwright version from `pnpm-lock.yaml` and the pnpm version from `packageManager`, and runs `pnpm install --frozen-lockfile && pnpm e2e "$@"` in `mcr.microsoft.com/playwright:v<version>-noble`.

- [ ] **Step 1: Write `playwright.config.ts`.** `reuseExistingServer: false` so a stray `pnpm dev` or old build never answers for the suite.

<!-- prettier-ignore -->
```ts
import { defineConfig, devices } from "@playwright/test";

const PORT = 4399;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // Phone viewport and touch on Chromium: Playwright has no WebKit build for every host OS.
  use: {
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    baseURL: `http://127.0.0.1:${PORT}`,
  },
  webServer: {
    command: "pnpm start",
    url: `http://127.0.0.1:${PORT}/healthz`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      HOST: "127.0.0.1",
      DATA_DIR: "tmp/e2e-data",
      SITE_URL: `http://127.0.0.1:${PORT}`,
    },
  },
});
```

- [ ] **Step 2: Write `e2e/smoke.spec.ts`.**

<!-- prettier-ignore -->
```ts
import { expect, test } from "@playwright/test";

test("root redirects by Accept-Language and the locale cookie", async ({ request }) => {
  const french = await request.get("/", {
    headers: { "accept-language": "fr-CA,fr;q=0.9,en;q=0.8" },
    maxRedirects: 0,
  });
  expect(french.status()).toBe(302);
  expect(french.headers().location).toBe("/fr");

  const unknown = await request.get("/", {
    headers: { "accept-language": "de-DE" },
    maxRedirects: 0,
  });
  expect(unknown.headers().location).toBe("/en");

  const saved = await request.get("/", {
    headers: { "accept-language": "fr", cookie: "locale=vi" },
    maxRedirects: 0,
  });
  expect(saved.headers().location).toBe("/vi");
});

test("visiting a locale saves it and the root then follows it", async ({ page, context }) => {
  await page.goto("/vi");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.getByTestId("placeholder")).toContainText("Tiếng Việt");
  const cookie = (await context.cookies()).find((c) => c.name === "locale");
  expect(cookie?.value).toBe("vi");
  expect(cookie?.sameSite).toBe("Lax");

  await page.goto("/");
  await expect(page).toHaveURL(/\/vi$/);
});

test("an unknown locale is a 404 page", async ({ page }) => {
  const response = await page.goto("/zz");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  for (const path of ["/zz/anything", "/de/anything", "/EN"]) {
    const other = await page.request.get(path);
    expect(other.status(), path).toBe(404);
  }
});

test("healthz answers ok", async ({ request }) => {
  const response = await request.get("/healthz");
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("ok");
});

test("pages send a content security policy", async ({ request }) => {
  const response = await request.get("/en");
  expect(response.headers()["content-security-policy"]).toContain("script-src 'self'");
});

test("a cross-origin form post is rejected", async ({ request }) => {
  const response = await request.post("/en", {
    headers: { origin: "http://evil.example" },
    form: { x: "1" },
  });
  expect(response.status()).toBe(403);
});

test("a same-origin form post from the page is accepted", async ({ page }) => {
  await page.goto("/en");
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.evaluate(() => {
      const form = document.createElement("form");
      form.method = "post";
      form.action = "/en";
      document.body.append(form);
      form.submit();
    }),
  ]);
  expect(response.status()).toBe(200);
});

test("each page has one URL: a trailing slash redirects to the bare path", async ({ request }) => {
  for (const path of ["/en/", "/healthz/"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe(path.slice(0, -1));
  }
});
```

- [ ] **Step 3: Write `scripts/e2e-docker.sh`** (alf's script, single package: one `node_modules` volume plus `dist/` and `.astro/` volumes, no `courses/`).

<!-- prettier-ignore -->
```bash
#!/usr/bin/env bash
# Run the e2e suite inside the Playwright container (docker or podman).
# Arguments go straight to Playwright: `pnpm e2e:docker --list`.
# Made for Docker Desktop on macOS; on a Linux host run `pnpm e2e` instead
# (the container runs as root and would leave root-owned files in tmp/ and dist).
set -euo pipefail

cd "$(dirname "$0")/.."

tool=""
for candidate in docker podman; do
  if command -v "$candidate" >/dev/null 2>&1; then
    tool="$candidate"
    break
  fi
done
if [ -z "$tool" ]; then
  echo "No docker or podman found. Install Docker Desktop (or OrbStack/Colima/podman) to run e2e on this host." >&2
  exit 1
fi

if ! "$tool" info >/dev/null 2>&1; then
  echo "$tool is installed but not running. Start Docker Desktop (or OrbStack/Colima), or run 'podman machine start', then try again." >&2
  exit 1
fi

version="$(sed -n "s/^  '@playwright\/test@\([0-9.]*\)':\$/\1/p" pnpm-lock.yaml | head -1)"
if [ -z "$version" ]; then
  echo "Could not read the @playwright/test version from pnpm-lock.yaml." >&2
  exit 1
fi
image="mcr.microsoft.com/playwright:v${version}-noble"

pnpm_version="$(sed -n 's/^  *"packageManager": *"pnpm@\([^"]*\)".*/\1/p' package.json | head -1)"
if [ -z "$pnpm_version" ]; then
  echo "Could not read the pnpm version from package.json packageManager." >&2
  exit 1
fi

echo "Running e2e in $image via $tool"

if ! "$tool" image inspect "$image" >/dev/null 2>&1; then
  if ! "$tool" pull "$image"; then
    echo "Could not pull $image." >&2
    exit 1
  fi
fi

tty_flag=""
if [ -t 0 ] && [ -t 1 ]; then
  tty_flag="-it"
elif [ -t 1 ]; then
  tty_flag="-t"
fi

# Linux node_modules live in a named volume so the host's macOS binaries
# (esbuild, rollup, libsql) are never replaced. dist/ and .astro/ get their
# own volumes too, so a Linux build never overwrites the host's. The name
# carries a hash of the repo path so two worktrees don't share them. e2e
# data goes to tmp/e2e-data only; data/ is hidden behind an empty tmpfs.
prefix="portfolio-e2e-$(printf '%s' "$PWD" | cksum | cut -d' ' -f1)"
mounts=(
  -v "$prefix-node-modules:/work/node_modules"
  -v "$prefix-dist:/work/dist"
  -v "$prefix-astro:/work/.astro"
  -v "$prefix-cache:/root/.cache"
)
if [ -d data ]; then
  mounts+=(--mount "type=tmpfs,dst=/work/data")
fi

# Expanded inside the container, not here.
# shellcheck disable=SC2016
inner='set -e
if ! command -v pnpm >/dev/null 2>&1; then
  npm install -g --silent --prefix /root/.cache/npm-global "pnpm@$pnpm_version"
fi
pnpm install --frozen-lockfile
exec pnpm e2e "$@"'

# shellcheck disable=SC2086
"$tool" run --rm --init --ipc=host $tty_flag \
  -v "$PWD":/work -w /work \
  "${mounts[@]}" \
  -e CI \
  -e "pnpm_version=$pnpm_version" \
  -e pnpm_config_store_dir=/root/.cache/pnpm-store \
  -e PATH=/root/.cache/npm-global/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  "$image" bash -c "$inner" bash ${@+"$@"}
```

Then `chmod +x scripts/e2e-docker.sh`.

- [ ] **Step 4: Run the e2e suite.** On the macOS host (Docker Desktop running):

Run: `pnpm e2e:docker; echo EXIT=$?`
Expected: the first run pulls `mcr.microsoft.com/playwright:v1.66.0-noble` (about 2 GB), installs, builds, then `8 passed` and `EXIT=0`. On Linux or CI run `pnpm e2e; echo EXIT=$?` instead, same expectation. To see the suite fail first, temporarily change the `healthz answers ok` expectation to `"nope"` and run `pnpm e2e:docker -g healthz`: 1 failed, `Expected: "nope" Received: "ok"`; then revert.

- [ ] **Step 5: Run the gate.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: `EXIT=0` (Biome now also formats `e2e/` and `playwright.config.ts`; `astro check` covers them through `tsconfig.json`).

- [ ] **Step 6: Commit.**

```bash
git add playwright.config.ts e2e/smoke.spec.ts scripts/e2e-docker.sh
git commit -m "test(e2e): playwright smoke suite and docker runner"
```

### Task 1.4: Docker image, compose and image smoke

**Files:**

- Create: `Dockerfile`, `.dockerignore`, `compose.yaml`, `.env.example`, `scripts/image-smoke.sh`

**Interfaces:**

- Consumes: `pnpm build`, `pnpm start`, `/healthz`, `/`, `/:locale` from Tasks 1.1–1.2.
- Produces: image running `node dist/server/entry.mjs` under tini as uid/gid 65532 with `DATA_DIR=/data PORT=4321 HOST=0.0.0.0 NODE_ENV=production`, `pnpm_config_verify_deps_before_run=false`; runtime holds prod `node_modules`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `dist/` only. Phase 2 adds `COPY drizzle drizzle` and `COPY scripts/migrate.mjs scripts/` to the runtime stage (migrations run from `pnpm start`), and extends `scripts/image-smoke.sh` with "migrations applied"; Phase 3 adds the `/admin/login` probe.
- Produces: `compose.yaml` service `app`, image `portfolio:latest`, container `portfolio`, volume `portfolio-data` (fixed name) or `HOST_DATA_DIR`, healthcheck on `/healthz`. Later phases add their env rows to `environment:` and `.env.example`.

- [ ] **Step 1: Write `Dockerfile`.** Same three stages as alf. The `--chmod=644` on the manifest copy is required: pnpm 12 writes a fresh `pnpm-lock.yaml` as `0600`, and `pnpm start` running as uid 65532 then exits with `ERR_PNPM_LOCKFILE_READ_FILE … Permission denied`.

<!-- prettier-ignore -->
```dockerfile
# Three stages: `base` pins pnpm, `build` runs `astro build` with every dev
# tool, `runtime` ships only prod deps plus the built server, run as a
# non-root user.

FROM node:24-trixie-slim AS base
# Install pnpm (version from `packageManager`) into the image now, in a
# world-readable place. Otherwise corepack downloads it on first use, which
# the non-root runtime user can't do offline or without a writable home.
ENV COREPACK_HOME=/opt/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
# --chmod: pnpm 12 writes pnpm-lock.yaml as 0600 on the host, and `pnpm start`
# reads it as the non-root user.
COPY --chmod=644 package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install

# Full install and `astro build`; only dist/ leaves this stage.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# Prod deps plus the built server, and nothing else.
FROM base AS runtime
# tini as PID 1 forwards `docker stop`'s SIGTERM to node; node as PID 1 would
# ignore it (no handler) and get SIGKILLed after the stop timeout.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*
RUN pnpm install --frozen-lockfile --prod && rm -rf /root/.cache /root/.local/share/pnpm
COPY --from=build /app/dist dist
# uid/gid 65532 is the distroless "nonroot" id; it avoids typical host users.
RUN groupadd --system --gid 65532 app \
 && useradd --system --uid 65532 --gid app --home-dir /app --shell /usr/sbin/nologin app \
 && mkdir -p /data && chown app:app /data
USER app
# pnpm 12 runs an install before every script when it thinks node_modules is
# stale. The non-root user can't write node_modules, and the runtime must
# never install, so turn the check off.
ENV pnpm_config_verify_deps_before_run=false
ENV NODE_ENV=production DATA_DIR=/data PORT=4321 HOST=0.0.0.0
EXPOSE 4321
# Same command as `pnpm start`, run directly: pnpm 12 wraps scripts in a
# watchdog that SIGKILLs the process group, so node never shuts down cleanly.
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/server/entry.mjs"]
```

- [ ] **Step 2: Write `.dockerignore`.**

<!-- prettier-ignore -->
```gitignore
**/node_modules
.git
.astro
dist
data
tmp
.env
.env.*
test-results
playwright-report
.claude
.superpowers
.ruby-lsp
```

- [ ] **Step 3: Write `compose.yaml` and `.env.example`.**

<!-- prettier-ignore -->
```yaml
# Portfolio v5 on the home Linux box (LAN only).
#
# Setup:   cp .env.example .env   (SITE_URL, PORT_BIND, HOST_DATA_DIR, APP_UID/APP_GID)
# Run:     docker compose up -d --build
# Deploy:  git pull && docker compose up -d --build
# Health:  docker compose ps   (STATUS shows healthy / unhealthy)
#
# Data:    /data holds portfolio.db and uploads/. By default it is the named
#          volume portfolio-data; set HOST_DATA_DIR in .env to bind a host
#          folder instead.
# Backup:  stop the app, copy /data out, start it again, e.g.
#            docker compose stop
#            docker run --rm -v portfolio-data:/data -v "$PWD:/out" alpine cp -a /data /out/portfolio-data-backup
#            docker compose start
#
# One process per portfolio.db: never run `pnpm start` on the host, or a
# second container, against the same data folder while this one is up.
#
# The image runs as uid/gid 65532. Docker Desktop on macOS maps bind-mount
# ownership, so the default works. On a Linux host with HOST_DATA_DIR set,
# also set APP_UID and APP_GID (`id -u`, `id -g`) in .env so the container can
# write the host-owned folder. Leave them unset with the named volume: it is
# created owned by 65532.
services:
  app:
    build: .
    image: portfolio:latest
    container_name: portfolio
    user: "${APP_UID:-65532}:${APP_GID:-65532}"
    environment:
      # Path inside the container; the host folder is the volume below.
      DATA_DIR: /data
      SITE_URL: ${SITE_URL:-http://localhost:4321}
      HOST: 0.0.0.0
      PORT: "4321"
    ports:
      # Set PORT_BIND to the box's LAN address (e.g. 192.168.1.20:4321) to
      # keep it off other interfaces.
      - "${PORT_BIND:-4321}:4321"
    volumes:
      - ${HOST_DATA_DIR:-portfolio-data}:/data
    healthcheck:
      # The image has no curl; node is already there.
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:4321/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))",
        ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 20s
    restart: unless-stopped

volumes:
  # Fixed name, so the commands above address this exact volume.
  portfolio-data:
    name: portfolio-data
```

`.env.example`:

<!-- prettier-ignore -->
```bash
# Copy to .env (never committed). Every value is optional.

# Absolute public URL of the site, used for canonical links and emails.
SITE_URL=http://localhost:4321

# Host side of the published port. Use the box's LAN address to bind one
# interface only, e.g. 192.168.1.20:4321.
PORT_BIND=4321

# Bind a host folder as /data instead of the portfolio-data volume.
# HOST_DATA_DIR=/srv/portfolio/data

# On a Linux host, run as the owner of HOST_DATA_DIR (`id -u`, `id -g`).
# APP_UID=1000
# APP_GID=1000
```

Run: `docker compose config -q; echo EXIT=$?`
Expected: `EXIT=0`, no output.

- [ ] **Step 4: Write `scripts/image-smoke.sh`.**

<!-- prettier-ignore -->
```bash
#!/usr/bin/env bash
# Build the image, boot it on a random port with a throwaway /data volume, and
# check /healthz answers 200, /data is writable, the container runs as uid
# 65532, pnpm did not try to install anything at start, / redirects to a
# locale, a locale page renders, an unknown locale is a 404 and `docker stop`
# ends the server with SIGTERM. Then clean up.
set -euo pipefail

cd "$(dirname "$0")/.."

image="${1:-portfolio:smoke}"
keep_image="${1:+yes}"
name="portfolio-smoke-$$"
data_volume="portfolio-smoke-data-$$"

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm -f "$data_volume" >/dev/null 2>&1 || true
  # Drop the default throwaway tag; keep an image the caller named.
  [ -n "$keep_image" ] || docker image rm -f "$image" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "image-smoke: $1" >&2
  docker logs "$name" >&2 || true
  exit 1
}

docker build -t "$image" .

docker run -d --name "$name" \
  -p 127.0.0.1::4321 \
  -v "$data_volume":/data \
  "$image" >/dev/null

port=""
status() {
  curl -s --max-time 5 -o /dev/null -w '%{http_code}' "${@:2}" "http://127.0.0.1:$port$1" || true
}

port="$(docker port "$name" 4321/tcp | head -1 | sed 's/.*://')" \
  || fail "container exited before its port could be read"
healthy=""
for _ in $(seq 1 30); do
  if [ "$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null || true)" != "true" ]; then
    fail "container exited before /healthz answered"
  fi
  if [ "$(status /healthz)" = "200" ]; then
    healthy=yes
    break
  fi
  sleep 2
done
[ -n "$healthy" ] || fail "/healthz did not return 200 within 60 s"

docker exec "$name" touch /data/.smoke || fail "/data is not writable"

uid="$(docker exec "$name" id -u)"
[ "$uid" = 65532 ] || fail "container runs as uid $uid, expected 65532"

if grep -q 'install that runs before scripts failed' <<<"$(docker logs "$name" 2>&1)"; then
  fail "pnpm tried to install at start"
fi

location="$(curl -s --max-time 5 -o /dev/null -w '%{redirect_url}' \
  -H 'Accept-Language: fr-FR,fr;q=0.9' "http://127.0.0.1:$port/")"
[ "$location" = "http://127.0.0.1:$port/fr" ] || fail "/ redirected to '$location', expected /fr"
[ "$(status /en)" = 200 ] || fail "/en did not return 200"
[ "$(status /zz)" = 404 ] || fail "/zz did not return 404"

# `docker stop` sends SIGTERM; the server must end on it (143), not be
# SIGKILLed after the timeout or by a wrapper (137).
docker stop -t 10 "$name" >/dev/null
exit_code="$(docker inspect -f '{{.State.ExitCode}}' "$name")"
[ "$exit_code" = 143 ] || fail "docker stop ended the server with $exit_code, expected 143 (SIGTERM)"

# `image ls` reports the unpacked size; `image inspect` reports the compressed
# size under Docker Desktop's containerd image store.
size="$(docker image ls --format '{{.Size}}' "$image" | head -1)"

echo "image-smoke: OK ($image, $size, uid 65532, /healthz 200, /data writable, / -> /fr, /en 200, /zz 404, stop 143)"
```

Then `chmod +x scripts/image-smoke.sh`.

- [ ] **Step 5: Run the smoke test.**

Run: `bash scripts/image-smoke.sh; echo EXIT=$?`
Expected: last line `image-smoke: OK (portfolio:smoke, <size>, uid 65532, /healthz 200, /data writable, / -> /fr, /en 200, /zz 404, stop 143)` (about 670 MB on the spike) and `EXIT=0`. If it fails with `container exited before /healthz answered` and the log shows `ERR_PNPM_LOCKFILE_READ_FILE`, the `--chmod=644` from Step 1 is missing.

- [ ] **Step 6: Run the gate.** Biome 2.6 formats YAML too, so `compose.yaml` is checked here (and `.github/**` in Task 1.5).

Run: `pnpm check; echo EXIT=$?`
Expected: `EXIT=0`.

- [ ] **Step 7: Commit.**

```bash
git add Dockerfile .dockerignore compose.yaml .env.example scripts/image-smoke.sh
git commit -m "build(docker): image, compose and image smoke test"
```

### Task 1.5: GitHub Actions quality workflow and Dependabot

**Files:**

- Create: `.github/workflows/quality.yml`, `.github/dependabot.yml`

**Interfaces:**

- Consumes: `pnpm check`, `pnpm e2e`, `scripts/image-smoke.sh`, `.nvmrc`, `packageManager` (read by `pnpm/action-setup`).
- Produces: workflow `Quality` with jobs `quality` (Check and e2e), `audit` (Dependency audit), `image` (Image smoke). The owner's release boundary (spec §14) requires all three green on `master`.

- [ ] **Step 1: Write `.github/workflows/quality.yml`.** Every action pinned by commit SHA with its version comment, as in alf. Single package, so Playwright runs with `pnpm exec` and failure output is `test-results/` at the repo root.

<!-- prettier-ignore -->
```yaml
name: Quality

on:
  push:
    branches: [master]
  pull_request:
    branches: [master]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: quality-${{ github.ref }}
  cancel-in-progress: true

jobs:
  quality:
    name: Check and e2e
    runs-on: ubuntu-latest
    timeout-minutes: 20

    steps:
      - name: Check out repository
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Install pnpm
        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1

      - name: Set up Node
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Run all checks
        run: pnpm check

      - name: Read Playwright version
        id: pw
        run: |
          v=$(sed -n "s/^  '@playwright\/test@\([0-9.]*\)':\$/\1/p" pnpm-lock.yaml | head -1)
          [ -n "$v" ] || { echo "could not read Playwright version"; exit 1; }
          echo "version=$v" >> "$GITHUB_OUTPUT"
          # ImageOS comes from the runner; the env context can't see it.
          echo "imageos=$ImageOS" >> "$GITHUB_OUTPUT"

      - name: Cache Playwright browsers
        id: pw-cache
        uses: actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0
        with:
          path: ~/.cache/ms-playwright
          key: playwright-${{ runner.os }}-${{ steps.pw.outputs.imageos }}-${{ steps.pw.outputs.version }}

      - name: Install Chromium
        if: steps.pw-cache.outputs.cache-hit != 'true'
        run: pnpm exec playwright install --with-deps chromium

      - name: Install Chromium system deps
        if: steps.pw-cache.outputs.cache-hit == 'true'
        run: pnpm exec playwright install-deps chromium

      - name: Run e2e
        run: pnpm e2e

      - name: Upload e2e failure output
        if: failure()
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: e2e-test-results
          path: test-results
          if-no-files-found: ignore
          retention-days: 7

  audit:
    name: Dependency audit
    runs-on: ubuntu-latest
    timeout-minutes: 20

    steps:
      - name: Check out repository
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Install pnpm
        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1

      - name: Set up Node
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc

      - name: Audit production dependencies
        run: pnpm audit --prod --audit-level high

  image:
    name: Image smoke
    runs-on: ubuntu-latest
    timeout-minutes: 20

    steps:
      - name: Check out repository
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Build and smoke-test the image
        run: bash scripts/image-smoke.sh
```

- [ ] **Step 2: Write `.github/dependabot.yml`.**

<!-- prettier-ignore -->
```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      actions:
        patterns: ["*"]

  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    groups:
      npm:
        patterns: ["*"]
    ignore:
      # TypeScript 7 breaks @astrojs/check and the @astrojs/svelte peers;
      # bump the major by hand once they support it.
      - dependency-name: "typescript"
        update-types: ["version-update:semver-major"]
```

- [ ] **Step 3: Lint the workflow and scripts.**

Run:

```bash
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.7 -color; echo ACTIONLINT=$?
shellcheck scripts/*.sh; echo SHELLCHECK=$?
```

Expected: no findings, `ACTIONLINT=0`, `SHELLCHECK=0`. (Without a local `shellcheck`, use `docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:stable scripts/image-smoke.sh scripts/e2e-docker.sh`.)

- [ ] **Step 4: Run the audit the workflow runs.**

Run: `pnpm audit --prod --audit-level high; echo EXIT=$?`
Expected: `EXIT=0` (moderate advisories may be listed). On a high or critical advisory, fix through `overrides` in `pnpm-workspace.yaml`, or a dated `auditConfig.ignoreGhsas` entry in `pnpm-workspace.yaml` with a comment naming the advisory and the date, and say which in the PR body.

- [ ] **Step 5: Run the gate.** `pnpm check; echo EXIT=$?` → `EXIT=0` (Biome formats both YAML files).

- [ ] **Step 6: Commit.**

```bash
git add .github
git commit -m "ci: quality workflow and dependabot"
```

### Task 1.6: Docs and gates for Phase 1

**Files:**

- Create: `README.md`

- [ ] **Step 1: Write `README.md`.** Document only what works after this phase.

<!-- prettier-ignore -->
````markdown
# Portfolio v5

Personal portfolio and blog in English, French and Vietnamese, with a single-owner admin (coming in later phases). Astro 7 server-rendered on Node 24, shipped as one Docker container for the owner's home Linux box (LAN only).

Design: `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md`. Plans: `docs/superpowers/plans/`.

## What works today

- `/` redirects to `/en`, `/fr` or `/vi`: a saved `locale` cookie wins, then the browser's `Accept-Language`, then English.
- `/en`, `/fr`, `/vi` show a placeholder page and save the locale in a `locale` cookie (one year, `SameSite=Lax`).
- Any other first path segment (`/zz`, `/zz/anything`) and any unknown path render the not-found page with status 404.
- `/healthz` answers `200 ok`.
- Every page has one URL: a trailing slash (`/en/`) answers `301` to the bare path (`trailingSlash: "never"`).
- Every HTML page carries a `Content-Security-Policy` header with hashes for Astro's own scripts and styles; cross-origin form posts are rejected with 403.

## Requirements

- Node 24 (`.nvmrc`), pnpm 12.9.1 through corepack (`corepack enable`).
- Docker (Docker Desktop on macOS) for `pnpm e2e:docker` and the image smoke test.

## Develop

```sh
corepack enable
pnpm install
pnpm dev            # http://localhost:4321
```

## Scripts

| Command                       | What it does                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`                    | Astro dev server                                                             |
| `pnpm build`                  | Production build into `dist/`                                                |
| `pnpm start`                  | Runs the built server (`PORT`, `HOST`, `DATA_DIR`, `SITE_URL` from the env)  |
| `pnpm format`                 | Biome format, writing changes                                                |
| `pnpm check`                  | `format:check`, `lint` (Biome), `typecheck` (`astro check`), `test` (Vitest) |
| `pnpm e2e`                    | Build, then Playwright against the built server (Linux and CI)               |
| `pnpm e2e:docker`             | The same e2e suite inside the Playwright container (macOS host)              |
| `bash scripts/image-smoke.sh` | Builds the Docker image, boots it and checks health, uid, `/data`, routes    |

On the macOS host, always use `pnpm e2e:docker`; Playwright has no Chromium build for it.

## Configuration

Server-only environment variables, declared in `astro.config.mjs`:

| Name       | Default                 | Meaning                                                      |
| ---------- | ----------------------- | ------------------------------------------------------------ |
| `DATA_DIR` | `./data`                | Where the database and uploads will live (`/data` in Docker) |
| `SITE_URL` | `http://localhost:4321` | Absolute public URL of the site                              |

`PORT` and `HOST` are read by the Node adapter (`4321` and `0.0.0.0` in Docker).

## Portability rule

Code under `src/` uses only Web-standard APIs so it can move to Cloudflare Workers later. Biome rejects `node:*` imports and the `process` global in `src/**`, except in `src/lib/server/node/**`.

## Deploy on the home box (LAN)

```sh
cp .env.example .env    # set SITE_URL, PORT_BIND; APP_UID/APP_GID only with HOST_DATA_DIR
docker compose up -d --build
docker compose ps       # STATUS shows healthy
```

Update: `git pull && docker compose up -d --build`. The container runs as uid/gid 65532 (override with `APP_UID`/`APP_GID`) and keeps its data in the `portfolio-data` volume, or in `HOST_DATA_DIR` when set. See the header of `compose.yaml` for backup and data notes.

## CI

`.github/workflows/quality.yml` runs on pushes and pull requests to `master`: `pnpm check` and `pnpm e2e` (Chromium), `pnpm audit --prod --audit-level high`, and the image smoke test. Dependabot opens weekly grouped updates for GitHub Actions and npm.
````

- [ ] **Step 2: Gates.** Read each exit code directly (no pipe to `tail`).

```bash
pnpm dlx prettier@3 --check README.md; echo PRETTIER=$?
pnpm check; echo CHECK=$?
pnpm e2e:docker; echo E2E=$?          # macOS host; on Linux/CI: pnpm e2e
bash scripts/image-smoke.sh; echo SMOKE=$?
git status --short                    # clean apart from README.md
```

Expected: `PRETTIER=0`, `CHECK=0`, `E2E=0` with `8 passed`, `SMOKE=0` with `image-smoke: OK (…)`, and `git status` shows only `?? README.md` (no `dist/`, `.astro/`, `tmp/`, `test-results/` or `node_modules/`).

- [ ] **Step 3: Owner checks (record as pending in the PR body; do not claim them).**
  - The `Quality` workflow runs green on the PR (needs a push, which the owner does).
  - On the home box: `cp .env.example .env`, set `PORT_BIND` to the box's LAN address (and `APP_UID`/`APP_GID` only if `HOST_DATA_DIR` is set), `docker compose up -d --build`, `docker compose ps` shows `healthy`, and `http://<box>:4321/` opens `/en` (or the phone's language) from a phone on the LAN.

- [ ] **Step 4: Commit.**

```bash
git add README.md
git commit -m "docs: describe the phase 1 scaffold"
```

No push, PR or merge without the owner. PR title `YYYY.MM.DD - Portfolio v5 Scaffold and CI`; body Summary / Evidence (the gate outputs above) / Merge Danger (none: new app, no data).

## Self-review

- **Spec coverage (this phase).** §3 tooling (pnpm, Vitest, Biome, Tailwind) and the portability rule: Task 1.1 (Step 12 proves the Biome override). §5 stack pins: Task 1.1. §6 `/` redirect order, locale-prefixed routes and 404 for other locales, `/healthz`, one URL per page (trailing slash `301`): Tasks 1.1–1.2, e2e in 1.3. §10 CSRF origin check and CSP: `astro.config.mjs` in 1.1, e2e in 1.3. §11 Dockerfile (three stages, corepack pnpm, `node:24-*-slim`, uid 65532, `pnpm_config_verify_deps_before_run=false`, `ENTRYPOINT ["tini", "--"]` and `CMD ["node", "dist/server/entry.mjs"]`), compose (single `app`, `portfolio:latest`, `APP_UID`/`APP_GID`, `portfolio-data` or `HOST_DATA_DIR`, node healthcheck, `unless-stopped`, header comment for setup, health and backup), `image-smoke.sh`, `e2e-docker.sh`, `quality.yml` (triggers, permissions, concurrency, 20-minute timeouts, SHA pins, Playwright browser cache, failure artifact, audit and image jobs), Dependabot, root scripts: Tasks 1.3–1.5. Deferred by the parent: migrations on start and the DB query in `/healthz` (Phase 2); "migrations applied" and `/admin/login` in the image smoke (Phases 2 and 3).
- **Placeholder scan.** Every file is given in full; every command has its expected output. No "TBD" or "as appropriate".
- **Contract names.** `LOCALES`, `Locale`, `DEFAULT_LOCALE`, `LOCALE_COOKIE`, `LOCALE_LABELS`, `isLocale`, `pickLocale(cookie, acceptLanguage)` match the parent exactly; cookie string `locale=<l>; Path=/; Max-Age=31536000; SameSite=Lax` matches; env names `DATA_DIR` (`./data`) and `SITE_URL` (`http://localhost:4321`) match; script names and commands match the parent's Scripts contract with Phase 1's `start`, minus `db:generate` (Phase 2) and `admin:hash` (Phase 3).

## Parent plan changes needed

None outstanding. Applied on 2026-12-15 in the readiness review: facts 15 and 18, the `.env.example`/`src/env.d.ts` directory rows, the Phase 4 tag on fact 3's `actionBodySizeLimit`, phase tags on the `db:generate`/`admin:hash` scripts, and the middleware-test exception to the `astro:*` rule.
