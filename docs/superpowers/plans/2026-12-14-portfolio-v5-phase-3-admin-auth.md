# Portfolio v5 Phase 3: Admin Auth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the single owner sign in and out, and make sure nothing under `/admin` and no action named `admin.*` can be reached without a session, on any URL.

**Usable result:** `/admin/login` signs the owner in with `ADMIN_EMAIL` and a password checked against `ADMIN_PASSWORD_HASH` (made with `pnpm admin:hash`); a 14-day sliding session cookie keeps them in; `/admin` is a placeholder dashboard inside an English admin shell with a Sign out button; `POST /admin/logout` deletes the session. Anonymous `/admin/**` page requests redirect to `/admin/login?next=<path>`; anonymous `admin.*` actions are refused with 401 whether they are posted to `/admin/…`, to a public page (`/en?_action=admin.ping`) or to `/_actions/admin.ping`. Five failed logins from one address block that address for 15 minutes. Every response carries the security headers and every `/admin` response is `Cache-Control: no-store`. One guarded action, `admin.ping`, exists so the guard is testable before Phase 4 adds the real tree.

**Architecture:** Pure, injected modules under `src/lib/server/auth/` (`password`, `session`, `throttle`, `login`, `guard`) take `db: Db` and `now: Date`, so Vitest covers them against `createTestDb()` without Astro. Thin Astro glue sits on top: the middleware validates the session cookie and applies the guard, one public action (`auth.login`) wraps `attemptLogin`, and two pages plus one endpoint (`/admin/login`, `/admin`, `/admin/logout`) use an `AdminLayout`. CSRF is Astro's built-in `checkOrigin` (parent fact 20); there is no custom origin code.

**Tech Stack:** Astro 7.5 (middleware, Actions, `astro:env`), Web Crypto PBKDF2-SHA256, Drizzle + libsql, `astro/zod`, Tailwind 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§8 admin shell, §10 auth, sessions, CSRF, headers, §11 smoke test, §13 testing)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts this phase implements (Environment rows `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`, **Auth**, **Forms**, `App.Locals`, the `server` actions tree). The parent wins on conflict; edit both in one commit. Differences are listed under "Parent plan changes needed".

**Branch:** `20261215-portfolio-v5-phase-3-admin-auth`, already created from `master` at `1762841` (Phase 2 merge, PR #98). One phase, one PR.

**Depends on (earlier phases, by contract name):**

- Phase 1: `src/middleware.ts` (locale guard + locale cookie, **replaced** here by a superset), `src/lib/i18n/locales.ts` (`isLocale`, `LOCALE_COOKIE`, `Locale`), `src/env.d.ts` (`App.Locals.locale`), `astro.config.mjs` (`security: { checkOrigin: true, csp: true }`, `env.schema`), `playwright.config.ts` (`webServer.env`), `compose.yaml`, `.env.example`, `scripts/image-smoke.sh`, `biome.json` (portability override), `vitest.config.ts`, `src/styles/global.css`, `src/pages/healthz.ts`, `src/pages/404.astro`.
- Phase 2: `Db`, `createDb`, schema tables `adminSessions` and `loginAttempts`, `src/lib/server/context.ts` (`getDb()`), `src/lib/server/crypto.ts` (`sha256Hex`, `randomToken`, `timingSafeEqual`, `toBase64Url`, `fromBase64Url`, `hashIp`), `test/helpers/db.ts` (`createTestDb`, `T0`), `scripts/migrate.mjs`, the `rm -rf tmp/e2e-data && node scripts/migrate.mjs && node dist/server/entry.mjs` e2e `webServer.command`.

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
- Plan files are checked with `pnpm dlx prettier@3 --check <file>` (`npx --yes prettier@3` exits 127 under npx 12 on this host).

Phase 3 additions:

- **No custom origin or CSRF code.** Astro's `checkOrigin` (parent fact 20) protects every form, including login and logout. Test and `curl` POSTs send `Sec-Fetch-Site: same-origin`.
- **Never log or echo a password, a session token or a password hash.** Error text is generic; the token is stored only as SHA-256.
- **The admin password is never a literal in `src/`.** The one committed hash lives in `e2e/fixtures.ts` and is for the e2e password only.
- **Code blocks here are the files that ran in the spike**, already Biome-formatted. After pasting, `pnpm format` is a no-op or a whitespace-only change; `pnpm check` runs `format:check`.

## Review Focus (parent item 3; phase-local L1–L3)

3. **Admin actions reached without a session** through a public page path (`/en?_action=admin.posts.remove`) or `/_actions/admin.posts.remove`. Task 3.3 unit test `"admin guard covers admin pages and admin actions on any path"`; Task 3.5 unit test `"anonymous admin requests never reach the page or the action"`; Task 3.7 e2e `"anonymous admin action is rejected on a public path"` (form post to a public path and RPC, using the real action `admin.ping`).

- **L1. Open redirect through `next`.** After login the owner only ever lands on an admin page other than login/logout: absolute URLs, `//host`, backslash and tab tricks, `/admin/login` and `/admin/logout` all fall back to `/admin`. Task 3.4 test `"next only follows admin paths on this site"`; e2e `"login ignores a next that leaves the admin area"`.
- **L2. Login does not reveal which half was wrong, and cannot be brute-forced.** One generic error for wrong email, wrong password and unset env; `verifyPassword` always runs (dummy hash for a wrong email); five failures in 15 minutes block the address even for the right password. Task 3.4 tests `"a wrong email or password gives one generic error and records a failure"`, `"login is refused when the admin env is not set"`, `"a blocked address gets the throttle error even with the right password"`; e2e `"five failures block even the right password"`.
- **L3. Sessions expire, slide and die on logout.** An expired token is rejected and its row deleted; activity after an hour renews the expiry; logout deletes the row and `GET /admin/logout` is 405. Task 3.2 tests `"an expired session is rejected and deleted"`, `"a session seen more than an hour ago slides its expiry"`; e2e `"an expired session sends you back to login"`, `"a session last seen over an hour ago slides its expiry"`, `"signing out deletes the session and logout by GET is refused"`.

---

## File map (this phase)

| File                                                                | Responsibility                                                                          | Task |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---- |
| `astro.config.mjs`                                                  | `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` in `env.schema`                                    | 3.1  |
| `.env.example`, `compose.yaml`                                      | Document and pass through the two admin variables                                       | 3.1  |
| `src/env.d.ts`                                                      | `App.Locals.adminSessionId`                                                             | 3.1  |
| `src/lib/server/auth/password.ts`, `test/auth/password.test.ts`     | `hashPassword`, `verifyPassword`, `PASSWORD_ITERATIONS`                                 | 3.1  |
| `scripts/admin-hash.ts`, `package.json`                             | `pnpm admin:hash`                                                                       | 3.1  |
| `src/lib/server/auth/session.ts`, `test/auth/session.test.ts`       | Session create, validate (sliding), delete, cookie options                              | 3.2  |
| `src/lib/server/auth/throttle.ts`, `test/auth/throttle.test.ts`     | Login failure counting per address                                                      | 3.2  |
| `src/lib/server/forms.ts`, `test/forms.test.ts`                     | `parseForm`, `FormResult`                                                               | 3.3  |
| `src/lib/server/auth/guard.ts`, `test/auth/guard.test.ts`           | `adminGuardDecision`, `requireAdmin`, `LOGIN_PATH`                                      | 3.3  |
| `src/lib/server/auth/login.ts`, `test/auth/login.test.ts`           | `attemptLogin`, `safeNext`, dummy hash, error strings                                   | 3.4  |
| `src/actions/auth.ts`, `src/actions/index.ts`                       | `auth.login` action; `server` tree with `admin.ping`                                    | 3.4  |
| `src/middleware.ts`, `test/middleware.test.ts`                      | Locale guard, session validation, admin guard, security headers, `no-store` on `/admin` | 3.5  |
| `src/layouts/AdminLayout.astro`, `test/pages/admin-layout.test.ts`  | English admin shell and nav                                                             | 3.6  |
| `src/pages/admin/index.astro`, `login.astro`, `logout.ts`           | Dashboard placeholder, sign-in form, sign-out endpoint                                  | 3.6  |
| `e2e/fixtures.ts`, `e2e/admin-auth.spec.ts`, `playwright.config.ts` | Test credentials, `login(page)`, auth e2e; webServer env                                | 3.7  |
| `test/auth/e2e-fixture.test.ts`                                     | The committed e2e hash matches the e2e password                                         | 3.7  |
| `scripts/image-smoke.sh`                                            | `/admin/login` 200 and `/admin` → login probes                                          | 3.7  |
| `README.md`                                                         | Admin sign-in, `pnpm admin:hash`, env                                                   | 3.8  |

## Builder calls made in this plan

- **`validateSession` returns `{ id, renewedUntil }`**, a superset of the parent's `{ id }`. `renewedUntil` is non-null only when the call slid the expiry, so the middleware knows to re-set the cookie with the new `Expires`. See "Parent plan changes needed".
- **Sliding.** `expiresAt` moves to `now + 14 days` when `lastSeenAt` is at least one hour old (`SESSION_TOUCH_MS`, exported next to the parent's constants); otherwise nothing is written, so most requests do not touch the database.
- **Throttle details.** Failures are rows in `login_attempts`, keyed by `hashIp(clientAddress)`. Blocked means `>= 5` rows newer than `now - 15 min`. Recording a failure also deletes that address's rows older than the window, so the table does not grow. A successful login clears that address's rows. A blocked attempt is **not** recorded (no extending the block by retrying) and `verifyPassword` does not run for it. **Changed after the final review:** `attemptLogin` calls `claimLoginAttempt`, which inserts the attempt row _before_ the password check and counts rows up to its own id; past the limit it deletes its row and returns false. A wrong password leaves the row as the failure. This closes a check-then-record race where 20 parallel guesses all got checked (test `"parallel guesses from one address cannot get past the failure limit"`). `isLoginBlocked` and `recordLoginFailure` stay as the parent contract's helpers.
- **Client address.** With `security.allowedDomains` empty `@astrojs/node` ignores `X-Forwarded-*` (parent fact 20), so `context.clientAddress` is the socket address and cannot be spoofed by a header. Behind a reverse proxy later, every client would share one bucket; that is a Phase 8/launch concern.
- **Dummy hash.** `DUMMY_HASH` is a fixed full-strength (100 000 iterations) hash of a throwaway string, committed in `login.ts`. It is verified whenever the email does not match or the env is unset, so response time does not reveal which half was wrong. A test pins its format.
- **Email compare** is trimmed and lowercased on both sides (`ADMIN_EMAIL` may be typed in any case).
- **`safeNext` uses `new URL(next, "http://admin.invalid")`** instead of string prefix checks: the parser normalizes backslashes, tabs/newlines and dot segments, so `//evil.test`, `/\evil.test`, `/<TAB>/evil.test` and `/admin/../en` all resolve outside the admin area and are rejected. An allowed target must have the admin pathname (`/admin` or `/admin/…`), is not `/admin/login` or `/admin/logout` (trailing slash ignored) and keeps its query string. The login page and the action both run `safeNext`.
- **Login is Post/Redirect/Get** (parent fact 6): the action returns `{ ok: true, data: { redirectTo } }` and sets the cookie; `/admin/login` sees the action result and returns `Astro.redirect(redirectTo, 303)`. A signed-in visitor to `/admin/login` is redirected to `/admin`. On failure the page re-renders with the generic error, the typed email (never the password) and the `next` value.
- **`/admin/logout` is not an action.** It is a plain endpoint (`POST` deletes the row and the cookie, 303 to `/admin/login`; `GET` → 405 with `Allow: POST`). The page guard still covers it, so an anonymous POST is redirected to login; a cross-site POST is stopped by `checkOrigin` (403) before the middleware runs.
- **Guard order in the middleware:** unknown-locale 404 → session lookup → guard decision → `next()`. The session lookup also runs for public pages (one indexed query per request that carries a cookie; none without it). A stale cookie is deleted.
- **Guard responses.** Page → `303` to `/admin/login?next=<encoded path+query>`. Action over a form post (or any non-RPC) → `401 text/plain "Sign in to continue."`. Action over RPC (`/_actions/…`) → the standard action error JSON (`code: "UNAUTHORIZED"`, status 401) built with Astro's own `serializeActionResult`, so the generated client sees a normal `ActionError`. A request to an unmatched path (`POST /nope?_action=admin.ping`) is 404 because Astro never runs an action without a route; the e2e test pins that.
- **Security headers** (spec §10 plus parent): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, applied by the middleware to every response it produces or passes through, including its own 303/401/404. CSP stays Astro's (`security.csp: true`).
- **`Cache-Control: no-store`** is set on every response whose path is `/admin` or starts with `/admin/`, including the guard redirect.
- **Admin shell:** `AdminLayout.astro` takes only `title`; it reads `Astro.locals.adminSessionId` (nav and Sign out are shown only when signed in) and `Astro.url.pathname` (marks the current nav item with `aria-current="page"`; `/admin` matches only itself, other items match their subtree). Restrained Tailwind, no design tokens (Phase 5 owns the design system). `<meta name="robots" content="noindex, nofollow">`. The nav lists pages that Phase 4 creates; until then they 404, which is expected and not tested.
- **`admin.ping` stays.** It is the smallest guarded action (`requireAdmin`, returns `{ ok: true }`), registered under `admin` so every phase can test the guard end to end. Phase 4 adds the real tree beside it.
- **`admin:hash`**: with a TTY it prompts twice without echo (raw mode); with piped stdin it reads the whole input and strips one trailing newline. Minimum 12 characters. The hash goes to stdout, prompts and errors to stderr, so `pnpm --silent admin:hash > hash.txt` works. Node 24 runs the `.ts` file directly (parent fact 17), importing `password.ts` with an explicit `.ts` extension.
- **e2e hash.** `e2e/fixtures.ts` commits a hash of the fixed test password `e2e-test-password`, produced with `scripts/admin-hash.ts`; a Vitest test proves they match. It is test-only and useless against the owner's real deployment.
- **e2e state.** The auth spec shares one database and one client address (throttling is per address), so `playwright.config.ts` sets `workers: 1` and every auth test starts with `resetAuthState()` (deletes `login_attempts` and `admin_sessions` through `@libsql/client` on `tmp/e2e-data/portfolio.db`).
- **Cross-site e2e.** A POST with only a foreign `Origin` (no `Sec-Fetch-Site`) gets 403 from `checkOrigin` before the guard; the e2e test pins that protection still applies to admin actions.

## Checked (spike, 2026-12-14, `/tmp/v5spike/p3`)

The code blocks below are the files from that spike, after dropping the earlier attempt's custom origin check. Results:

- Vitest: 9 files, 34 tests green. `astro check`: 0 errors, 0 warnings. `biome check` on `src test e2e scripts playwright.config.ts astro.config.mjs`: clean.
- RED runs: with `password.ts`, `guard.ts`, or `AdminLayout.astro` and `logout.ts` moved away, the matching test files fail with `Cannot find module '../../src/lib/server/auth/password'` (and the same for `guard`, and `AdminLayout.astro`).
- `getActionContext(context).action?.name` is `admin.ping` for both `POST /en?_action=admin.ping` and `POST /_actions/admin.ping`, with `calledFrom` `"form"` / `"rpc"`; `serializeActionResult` builds the standard JSON error for RPC.
- Docker e2e (`mcr.microsoft.com/playwright:v1.66.0-noble`, the built server, `checkOrigin: true`): **10 passed**. First run failed 4 tests, all test bugs fixed above: sessions left over by earlier tests (now `resetAuthState`) and a wrong expectation that a POST to an unmatched path would be 401 (it is 404).
- `curl` against the built server: `/admin/login` → 200; `/admin` → 303 `…/admin/login?next=%2Fadmin`; `cache-control: no-store`, `x-frame-options: DENY` and a `content-security-policy` header on `/admin/login`.
- `scripts/admin-hash.ts`: piped `short` → `admin:hash: Use at least 12 characters.` exit 1; a long piped password prints a `pbkdf2_sha256:100000:…` line; under a pseudo-terminal (python `pty`) it prompts twice, the typed password never appears in the output, and it prints the hash.
- `docker compose config` with the two new `environment:` lines and a `.env` holding both values shows both interpolated.
- The URL-based `safeNext` rejects `/\evil.test`, `/<TAB>/evil.test`, `/admin/../en`, `javascript:alert(1)` (all in the unit test).
- **Not run in the spike:** `bash scripts/image-smoke.sh` (the spike has no Dockerfile). Task 3.8 runs it for real on the executing machine; the same two probes were checked with `curl` against the built server (above).

## Reverified against master (2026-12-15, `1762841`)

Tasks 3.1–3.7 and 3.8 Step 1 were replayed in a throwaway worktree of `master` after Phase 2 merged, pasting every block as written:

- Phase 2 contracts match: `crypto.ts` exports, `adminSessions`/`loginAttempts` (`timestamp_ms` columns), `createTestDb`/`T0`, `getDb()`, the e2e `webServer.command` and `DATA_DIR`, the image-smoke `/zz` line and OK line.
- Every RED step failed as stated; every GREEN count matched. `pnpm format` changed nothing after any task; `pnpm check` exited 0 after each (baseline 15 files / 64 tests, end 23 files / 95 tests).
- `pnpm e2e:docker`: 18 passed (8 smoke + 10 admin-auth). `bash scripts/image-smoke.sh`: OK line ending `stop 143, /admin/login 200, /admin -> login)`.
- Fixed in this plan after the replay: the carried-over middleware test keeps Phase 1's exact name (`…without a cookie`); the README table rows are now Prettier-clean (the Configuration table is replaced whole); Prettier runs through `pnpm dlx`; Step 1 uses the existing branch.

---

## Phase 3: Admin auth

### Task 3.1: Admin env, password hashing and `pnpm admin:hash`

**Files:**

- Modify: `astro.config.mjs`, `.env.example`, `compose.yaml`, `src/env.d.ts`, `package.json`
- Create: `src/lib/server/auth/password.ts`, `scripts/admin-hash.ts`
- Test: `test/auth/password.test.ts`

**Interfaces:**

- Consumes: `toBase64Url`, `fromBase64Url`, `timingSafeEqual` from `src/lib/server/crypto.ts` (Phase 2).
- Produces: parent **Environment** rows `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` (`import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH } from "astro:env/server"`, both `string | undefined`); parent **Auth** `password.ts` exactly:

```ts
export const PASSWORD_ITERATIONS = 100_000;
export function hashPassword(
  password: string,
  iterations?: number,
): Promise<string>; // "pbkdf2_sha256:<iter>:<salt b64url>:<hash b64url>"
export function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean>; // false on malformed
```

- Produces: `App.Locals.adminSessionId: number | null`; script `pnpm admin:hash`.

- [ ] **Step 1: Confirm the branch.** It already exists and has no commits beyond `master`.

```bash
git switch 20261215-portfolio-v5-phase-3-admin-auth
git log --oneline master..HEAD   # empty, or only plan/docs commits
```

- [ ] **Step 2: Write the failing test** `test/auth/password.test.ts`.

<!-- prettier-ignore -->
```ts
import { expect, test } from "vitest";
import {
  hashPassword,
  PASSWORD_ITERATIONS,
  verifyPassword,
} from "../../src/lib/server/auth/password";

test("a hashed password verifies and a wrong one does not", async () => {
  const stored = await hashPassword("correct horse battery staple", 1_000);
  expect(stored).toMatch(/^pbkdf2_sha256:1000:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/);
  expect(await verifyPassword("correct horse battery staple", stored)).toBe(true);
  expect(await verifyPassword("correct horse battery stapler", stored)).toBe(false);
});

test("hashes use the full iteration count by default, a fresh salt each time and no dollar sign", async () => {
  const a = await hashPassword("same password");
  const b = await hashPassword("same password");
  expect(a.split(":")[1]).toBe(String(PASSWORD_ITERATIONS));
  expect(a).not.toBe(b);
  expect(a).not.toContain("$");
});

test("malformed stored hashes never verify", async () => {
  const good = await hashPassword("pw", 1_000);
  const [, , salt, hash] = good.split(":");
  for (const stored of [
    "",
    "not-a-hash",
    `bcrypt:1000:${salt}:${hash}`,
    `pbkdf2_sha256:0:${salt}:${hash}`,
    `pbkdf2_sha256:abc:${salt}:${hash}`,
    `pbkdf2_sha256:100001:${salt}:${hash}`,
    `pbkdf2_sha256:1000:${salt}:${hash.slice(0, 10)}`,
    `pbkdf2_sha256:1000::${hash}`,
    `pbkdf2_sha256:1000:${salt}:${hash}:extra`,
    `pbkdf2_sha256:1000:${salt}:!!!`,
  ]) {
    expect(await verifyPassword("pw", stored), stored).toBe(false);
  }
});

test("surrounding whitespace in the stored hash is ignored", async () => {
  const stored = await hashPassword("pw", 1_000);
  expect(await verifyPassword("pw", ` ${stored}\n`)).toBe(true);
});
```

- [ ] **Step 3: Run to verify RED.**

Run: `pnpm vitest run test/auth/password.test.ts`
Expected: 1 failed file, `Cannot find module '../../src/lib/server/auth/password'`.

- [ ] **Step 4: Implement `src/lib/server/auth/password.ts`.** The stored format has no `$`, so `docker compose` `.env` interpolation cannot mangle it. `verifyPassword` rejects iteration counts above 100 000 (Workers' PBKDF2 cap, spec §10) and anything malformed.

<!-- prettier-ignore -->
```ts
import { fromBase64Url, timingSafeEqual, toBase64Url } from "../crypto.ts";

/** Workers caps PBKDF2 at 100 000 iterations (spec §10). */
export const PASSWORD_ITERATIONS = 100_000;
const PREFIX = "pbkdf2_sha256";
const SALT_BYTES = 16;
const HASH_BITS = 256;

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** "pbkdf2_sha256:<iterations>:<salt b64url>:<hash b64url>"; no "$", so compose .env files keep it intact. */
export async function hashPassword(
  password: string,
  iterations: number = PASSWORD_ITERATIONS,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, iterations);
  return `${PREFIX}:${iterations}:${toBase64Url(salt)}:${toBase64Url(hash)}`;
}

/** Constant-time compare; false for any malformed stored value. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.trim().split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PASSWORD_ITERATIONS) {
    return false;
  }
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = fromBase64Url(parts[2]);
    expected = fromBase64Url(parts[3]);
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length !== HASH_BITS / 8) return false;
  return timingSafeEqual(await derive(password, salt, iterations), expected);
}
```

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm vitest run test/auth/password.test.ts`
Expected: `Tests  4 passed (4)`.

- [ ] **Step 6: Add the env rows and `Locals`.** In `astro.config.mjs`, inside `env.schema`, after `SITE_URL`, add:

<!-- prettier-ignore -->
```js
      ADMIN_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
      ADMIN_PASSWORD_HASH: envField.string({ context: "server", access: "secret", optional: true }),
```

Replace `src/env.d.ts` with:

<!-- prettier-ignore -->
```ts
declare namespace App {
  interface Locals {
    /** Set by middleware for /:locale/** requests; null elsewhere. */
    locale: import("./lib/i18n/locales").Locale | null;
    /** Set by middleware when the request carries a valid admin session; null otherwise. */
    adminSessionId: number | null;
  }
}
```

In `package.json` `scripts`, add after `e2e:docker` (and after Phase 2's `db:generate`): `"admin:hash": "node scripts/admin-hash.ts"`.

Append to `.env.example`:

<!-- prettier-ignore -->
```bash

# Owner login for /admin. Login is refused while either is unset.
# Generate the hash with `pnpm admin:hash` (prompts without echo) and paste it
# here unquoted; it contains no "$", so compose does not rewrite it.
# ADMIN_EMAIL=owner@example.com
# ADMIN_PASSWORD_HASH=pbkdf2_sha256:100000:<salt>:<hash>
```

In `compose.yaml` under `services.app.environment`, after the `SITE_URL` line, add:

<!-- prettier-ignore -->
```yaml
      # Owner login (phase 3). Leave unset to refuse every login. Make the hash with `pnpm admin:hash`.
      ADMIN_EMAIL: ${ADMIN_EMAIL:-}
      ADMIN_PASSWORD_HASH: ${ADMIN_PASSWORD_HASH:-}
```

Also change the header comment line `# Setup: cp .env.example .env (…)` to mention `ADMIN_EMAIL, ADMIN_PASSWORD_HASH`. An empty variable (`${…:-}`) reaches the app as an empty string, which login treats as unset.

- [ ] **Step 7: Write `scripts/admin-hash.ts`.**

<!-- prettier-ignore -->
```ts
// Prints a PBKDF2 hash for ADMIN_PASSWORD_HASH. Usage: `pnpm admin:hash` (prompts without echo)
// or `printf '%s' "$PASSWORD" | pnpm --silent admin:hash`.
import { stderr, stdin, stdout } from "node:process";
import { hashPassword } from "../src/lib/server/auth/password.ts";

const MIN_LENGTH = 12;

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const finish = (result: string | null) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stderr.write("\n");
      if (result === null) reject(new Error("cancelled"));
      else resolve(result);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return finish(value);
        if (ch === "\u0003") return finish(null);
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPiped(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
}

async function main(): Promise<void> {
  let password: string;
  if (stdin.isTTY) {
    password = await readHidden("Admin password: ");
    const again = await readHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match.");
  } else {
    password = await readPiped();
  }
  if (password.length < MIN_LENGTH) throw new Error(`Use at least ${MIN_LENGTH} characters.`);
  stdout.write(`${await hashPassword(password)}\n`);
}

main().catch((error: unknown) => {
  stderr.write(`admin:hash: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
```

- [ ] **Step 8: Try the script.**

```bash
printf 'short' | pnpm --silent admin:hash; echo EXIT=$?
printf '%s\n' 'a long enough password' | pnpm --silent admin:hash
pnpm --silent admin:hash   # in a terminal: type twice, nothing is echoed
```

Expected: first `admin:hash: Use at least 12 characters.` and `EXIT=1`; second one line `pbkdf2_sha256:100000:<22 chars>:<43 chars>`; third prompts `Admin password:` and `Repeat password:` and prints the same format.

- [ ] **Step 9: Run the gate.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: `EXIT=0`. (`astro check` also regenerates `astro:env` types for the new variables.)

- [ ] **Step 10: Commit.**

```bash
git add astro.config.mjs .env.example compose.yaml src/env.d.ts package.json src/lib/server/auth/password.ts scripts/admin-hash.ts test/auth/password.test.ts
git commit -m "feat(auth): admin env, PBKDF2 password hashing and admin:hash script"
```

### Task 3.2: Sessions and login throttling

**Files:**

- Create: `src/lib/server/auth/session.ts`, `src/lib/server/auth/throttle.ts`
- Test: `test/auth/session.test.ts`, `test/auth/throttle.test.ts`

**Interfaces:**

- Consumes: `randomToken`, `sha256Hex` (Phase 2 `crypto.ts`); `adminSessions`, `loginAttempts` tables; `Db`; `createTestDb`, `T0`.
- Produces: parent **Auth** `session.ts` (`SESSION_COOKIE`, `SESSION_TTL_MS`, `createSession`, `validateSession`, `deleteSession`, `sessionCookieOptions`) with `validateSession` returning `{ id, renewedUntil } | null` (see Builder calls) plus `SESSION_TOUCH_MS`; parent `throttle.ts` exactly (`LOGIN_MAX_FAILURES`, `LOGIN_WINDOW_MS`, `isLoginBlocked`, `recordLoginFailure`, `clearLoginFailures`).

- [ ] **Step 1: Write the failing tests.**

`test/auth/session.test.ts`:

<!-- prettier-ignore -->
```ts
import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import {
  createSession,
  deleteSession,
  SESSION_TTL_MS,
  sessionCookieOptions,
  validateSession,
} from "../../src/lib/server/auth/session";
import { sha256Hex } from "../../src/lib/server/crypto";
import type { Db } from "../../src/lib/server/db/client";
import { adminSessions } from "../../src/lib/server/db/schema";
import { createTestDb, T0 } from "../helpers/db";

const HOUR = 60 * 60 * 1000;
const at = (ms: number) => new Date(T0.getTime() + ms);
let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

test("a new session stores only the token hash and validates", async () => {
  const { token, expiresAt } = await createSession(db, T0);
  expect(expiresAt).toEqual(at(SESSION_TTL_MS));
  const [row] = await db.select().from(adminSessions);
  expect(row.tokenHash).toBe(await sha256Hex(token));
  expect(row.tokenHash).not.toContain(token);
  expect(await validateSession(db, token, at(1000))).toEqual({ id: row.id, renewedUntil: null });
});

test("unknown, empty and missing tokens do not validate", async () => {
  await createSession(db, T0);
  expect(await validateSession(db, undefined, T0)).toBeNull();
  expect(await validateSession(db, "", T0)).toBeNull();
  expect(await validateSession(db, "not-a-token", T0)).toBeNull();
});

test("an expired session is rejected and deleted", async () => {
  const { token } = await createSession(db, T0);
  expect(await validateSession(db, token, at(SESSION_TTL_MS))).toBeNull();
  expect(await db.select().from(adminSessions)).toHaveLength(0);
});

test("a session seen more than an hour ago slides its expiry", async () => {
  const { token } = await createSession(db, T0);
  const quiet = await validateSession(db, token, at(HOUR - 1));
  expect(quiet?.renewedUntil).toBeNull();
  const later = at(HOUR);
  const renewed = await validateSession(db, token, later);
  if (!renewed) throw new Error("session should still be valid");
  expect(renewed?.renewedUntil).toEqual(at(HOUR + SESSION_TTL_MS));
  const [row] = await db.select().from(adminSessions).where(eq(adminSessions.id, renewed.id));
  expect(row.lastSeenAt).toEqual(later);
  expect(row.expiresAt).toEqual(at(HOUR + SESSION_TTL_MS));
  expect(await validateSession(db, token, at(SESSION_TTL_MS + HOUR / 2))).not.toBeNull();
});

test("deleting a session logs that token out only", async () => {
  const a = await createSession(db, T0);
  const b = await createSession(db, T0);
  await deleteSession(db, a.token);
  expect(await validateSession(db, a.token, T0)).toBeNull();
  expect(await validateSession(db, b.token, T0)).not.toBeNull();
});

test("the session cookie is http-only, lax, site-wide and secure only over https", () => {
  const expires = at(SESSION_TTL_MS);
  expect(sessionCookieOptions(new URL("http://192.168.1.20:4321/admin"), expires)).toEqual({
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
    expires,
  });
  expect(sessionCookieOptions(new URL("https://example.com/admin"), expires).secure).toBe(true);
});
```

`test/auth/throttle.test.ts`:

<!-- prettier-ignore -->
```ts
import { beforeEach, expect, test } from "vitest";
import {
  clearLoginFailures,
  isLoginBlocked,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  recordLoginFailure,
} from "../../src/lib/server/auth/throttle";
import type { Db } from "../../src/lib/server/db/client";
import { loginAttempts } from "../../src/lib/server/db/schema";
import { createTestDb, T0 } from "../helpers/db";

const at = (ms: number) => new Date(T0.getTime() + ms);
let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

test("five failures within fifteen minutes block that address only", async () => {
  expect(LOGIN_MAX_FAILURES).toBe(5);
  expect(LOGIN_WINDOW_MS).toBe(15 * 60 * 1000);
  for (let i = 0; i < 4; i++) await recordLoginFailure(db, "ip-a", at(i * 1000));
  expect(await isLoginBlocked(db, "ip-a", at(5000))).toBe(false);
  await recordLoginFailure(db, "ip-a", at(5000));
  expect(await isLoginBlocked(db, "ip-a", at(6000))).toBe(true);
  expect(await isLoginBlocked(db, "ip-b", at(6000))).toBe(false);
});

test("failures older than the window stop counting and are pruned", async () => {
  for (let i = 0; i < 5; i++) await recordLoginFailure(db, "ip-a", T0);
  expect(await isLoginBlocked(db, "ip-a", at(LOGIN_WINDOW_MS - 1))).toBe(true);
  expect(await isLoginBlocked(db, "ip-a", at(LOGIN_WINDOW_MS))).toBe(false);
  await recordLoginFailure(db, "ip-a", at(LOGIN_WINDOW_MS));
  expect(await db.select().from(loginAttempts)).toHaveLength(1);
});

test("clearing failures unblocks the address", async () => {
  for (let i = 0; i < 5; i++) await recordLoginFailure(db, "ip-a", T0);
  await recordLoginFailure(db, "ip-b", T0);
  await clearLoginFailures(db, "ip-a");
  expect(await isLoginBlocked(db, "ip-a", T0)).toBe(false);
  expect(await db.select().from(loginAttempts)).toHaveLength(1);
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/auth/session.test.ts test/auth/throttle.test.ts`
Expected: 2 failed files, `Cannot find module '../../src/lib/server/auth/session'` and `…/throttle'`.

- [ ] **Step 3: Implement `src/lib/server/auth/session.ts`.** Only the SHA-256 of the token is stored. `Secure` follows the request protocol (plain HTTP on the LAN, HTTPS later).

<!-- prettier-ignore -->
```ts
import type { AstroCookieSetOptions } from "astro";
import { eq } from "drizzle-orm";
import { randomToken, sha256Hex } from "../crypto";
import type { Db } from "../db/client";
import { adminSessions } from "../db/schema";

export const SESSION_COOKIE = "portfolio_session";
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** expiresAt slides forward at most once per hour, so most requests do not write. */
export const SESSION_TOUCH_MS = 60 * 60 * 1000;

export async function createSession(
  db: Db,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.insert(adminSessions).values({
    tokenHash: await sha256Hex(token),
    createdAt: now,
    expiresAt,
    lastSeenAt: now,
  });
  return { token, expiresAt };
}

/** renewedUntil is set when this call slid the expiry; the caller re-sets the cookie then. */
export async function validateSession(
  db: Db,
  token: string | undefined,
  now: Date,
): Promise<{ id: number; renewedUntil: Date | null } | null> {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const [row] = await db.select().from(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
  if (!row) return null;
  if (row.expiresAt.getTime() <= now.getTime()) {
    await db.delete(adminSessions).where(eq(adminSessions.id, row.id));
    return null;
  }
  if (now.getTime() - row.lastSeenAt.getTime() < SESSION_TOUCH_MS) {
    return { id: row.id, renewedUntil: null };
  }
  const renewedUntil = new Date(now.getTime() + SESSION_TTL_MS);
  await db
    .update(adminSessions)
    .set({ lastSeenAt: now, expiresAt: renewedUntil })
    .where(eq(adminSessions.id, row.id));
  return { id: row.id, renewedUntil };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.tokenHash, await sha256Hex(token)));
}

/** Secure follows the request protocol: plain HTTP on the LAN, HTTPS later. */
export function sessionCookieOptions(url: URL, expiresAt: Date): AstroCookieSetOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: url.protocol === "https:",
    expires: expiresAt,
  };
}
```

- [ ] **Step 4: Implement `src/lib/server/auth/throttle.ts`.**

<!-- prettier-ignore -->
```ts
import { and, count, eq, gt, lte } from "drizzle-orm";
import type { Db } from "../db/client";
import { loginAttempts } from "../db/schema";

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function windowStart(now: Date): Date {
  return new Date(now.getTime() - LOGIN_WINDOW_MS);
}

/** Blocked once LOGIN_MAX_FAILURES failures fall inside the last LOGIN_WINDOW_MS. */
export async function isLoginBlocked(db: Db, ipHash: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ n: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ipHash, ipHash), gt(loginAttempts.createdAt, windowStart(now))));
  return row.n >= LOGIN_MAX_FAILURES;
}

/** Records one failure and prunes this IP's failures older than the window. */
export async function recordLoginFailure(db: Db, ipHash: string, now: Date): Promise<void> {
  await db.batch([
    db
      .delete(loginAttempts)
      .where(and(eq(loginAttempts.ipHash, ipHash), lte(loginAttempts.createdAt, windowStart(now)))),
    db.insert(loginAttempts).values({ ipHash, createdAt: now }),
  ]);
}

export async function clearLoginFailures(db: Db, ipHash: string): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.ipHash, ipHash));
}
```

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm vitest run test/auth/session.test.ts test/auth/throttle.test.ts`
Expected: `Tests  9 passed (9)` (6 session + 3 throttle).

- [ ] **Step 6: Run the gate, then commit.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0`.

```bash
git add src/lib/server/auth/session.ts src/lib/server/auth/throttle.ts test/auth/session.test.ts test/auth/throttle.test.ts
git commit -m "feat(auth): sliding admin sessions and login throttling"
```

### Task 3.3: Form parsing and the admin guard

**Files:**

- Create: `src/lib/server/forms.ts`, `src/lib/server/auth/guard.ts`
- Test: `test/forms.test.ts`, `test/auth/guard.test.ts`

**Interfaces:**

- Consumes: `z` and `ZodType` from `astro/zod`; `ActionError`, `ActionAPIContext` from `astro:actions` (the guard test imports `astro:actions` too, which Vitest resolves through `getViteConfig`, like Phase 1's middleware test imports `astro:middleware`).
- Produces: parent **Forms** exactly (`FormResult<T>`, `parseForm(schema, fd)`); parent **Auth** `guard.ts` (`GuardDecision`, `adminGuardDecision`, `requireAdmin`) plus `LOGIN_PATH = "/admin/login"`.

- [ ] **Step 1: Write the failing tests.**

`test/forms.test.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import { expect, test } from "vitest";
import { parseForm } from "../src/lib/server/forms";

const schema = z.object({
  title: z.string().trim().min(1, "Enter a title."),
  count: z.coerce.number().int("Whole number only.").min(1, "At least 1."),
  note: z.string().optional(),
});

function fd(entries: [string, string | File][]): FormData {
  const form = new FormData();
  for (const [k, v] of entries) form.append(k, v);
  return form;
}

test("parseForm returns parsed data for valid input", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "  Hello "],
      ["count", "3"],
    ]),
  );
  expect(result).toEqual({ success: true, data: { title: "Hello", count: 3 } });
});

test("parseForm maps the first issue per field and echoes string values without files", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "   "],
      ["count", "0.5"],
      ["upload", new File(["x"], "a.png", { type: "image/png" })],
    ]),
  );
  expect(result).toEqual({
    success: false,
    errors: { title: "Enter a title.", count: "Whole number only." },
    values: { title: "   ", count: "0.5" },
  });
});

test("parseForm keeps the first value of a repeated field", () => {
  const result = parseForm(
    schema,
    fd([
      ["title", "a"],
      ["title", "b"],
      ["count", "1"],
    ]),
  );
  expect(result.success && result.data.title).toBe("a");
});

test("parseForm reports object-level issues under form", () => {
  const pair = z
    .object({ a: z.string(), b: z.string() })
    .refine((v) => v.a === v.b, { message: "Values must match." });
  expect(
    parseForm(
      pair,
      fd([
        ["a", "1"],
        ["b", "2"],
      ]),
    ),
  ).toEqual({
    success: false,
    errors: { form: "Values must match." },
    values: { a: "1", b: "2" },
  });
});
```

`test/auth/guard.test.ts`:

<!-- prettier-ignore -->
```ts
import { isActionError } from "astro:actions";
import { expect, test } from "vitest";
import { adminGuardDecision, requireAdmin } from "../../src/lib/server/auth/guard";

test("admin guard covers admin pages and admin actions on any path", () => {
  const anon = (pathname: string, actionName?: string) =>
    adminGuardDecision({ pathname, actionName, hasSession: false });
  const signedIn = (pathname: string, actionName?: string) =>
    adminGuardDecision({ pathname, actionName, hasSession: true });

  for (const path of ["/admin", "/admin/", "/admin/posts", "/admin/posts/3", "/admin/logout"]) {
    expect(anon(path), path).toBe("redirect-login");
    expect(signedIn(path), path).toBe("allow");
  }
  expect(anon("/admin/login")).toBe("allow");
  expect(anon("/admin/login/")).toBe("allow");
  expect(anon("/administrator")).toBe("allow");
  expect(anon("/en/admin")).toBe("allow");

  // An admin action is stopped wherever it is posted, including a public page and the RPC path.
  for (const path of ["/en", "/fr/blog/x", "/_actions/admin.posts.remove", "/admin/login", "/"]) {
    expect(anon(path, "admin.posts.remove"), path).toBe("unauthorized");
    expect(anon(path, "admin.media.upload"), path).toBe("unauthorized");
    expect(signedIn(path, "admin.posts.remove"), path).toBe("allow");
  }
  // On an admin page the page redirect wins over the action rejection.
  expect(anon("/admin/posts", "admin.posts.remove")).toBe("redirect-login");
  expect(anon("/en", "admin")).toBe("unauthorized");
  expect(anon("/admin/login", "auth.login")).toBe("allow");
  expect(anon("/en", "contact.send")).toBe("allow");
  expect(anon("/en", "administrator.x")).toBe("allow");
  expect(anon("/en")).toBe("allow");
});

test("requireAdmin throws UNAUTHORIZED without a session and passes with one", () => {
  const ctx = (adminSessionId: number | null) =>
    ({ locals: { adminSessionId, locale: null } }) as Parameters<typeof requireAdmin>[0];
  let thrown: unknown;
  try {
    requireAdmin(ctx(null));
  } catch (error) {
    thrown = error;
  }
  expect(isActionError(thrown)).toBe(true);
  expect((thrown as { code: string }).code).toBe("UNAUTHORIZED");
  expect(() => requireAdmin(ctx(7))).not.toThrow();
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/forms.test.ts test/auth/guard.test.ts`
Expected: 2 failed files, `Cannot find module '../src/lib/server/forms'` and `Cannot find module '../../src/lib/server/auth/guard'`.

- [ ] **Step 3: Implement `src/lib/server/forms.ts`.** The first value of a repeated field wins; `File` values are skipped; errors are keyed by the issue path joined with `.`, object-level issues go under `form`.

<!-- prettier-ignore -->
```ts
import type { z } from "astro/zod";

export type FormResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; errors: Record<string, string>; values: Record<string, string> };

/** Reads string fields from FormData (Files skipped), runs schema.safeParse, maps the first issue per path to errors. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  fd: FormData,
):
  | { success: true; data: z.infer<S> }
  | { success: false; errors: Record<string, string>; values: Record<string, string> } {
  const values: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (typeof value === "string" && !(key in values)) values[key] = value;
  }
  const parsed = schema.safeParse(values);
  if (parsed.success) return { success: true, data: parsed.data };
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    if (!(key in errors)) errors[key] = issue.message;
  }
  return { success: false, errors, values };
}
```

- [ ] **Step 4: Implement `src/lib/server/auth/guard.ts`.** `/admin/login` is the only unguarded page; `/administrator` and `/en/admin` are not admin pages. An action named `admin` or `admin.*` is guarded wherever it is posted; on an admin page the redirect wins.

<!-- prettier-ignore -->
```ts
import { type ActionAPIContext, ActionError } from "astro:actions";

export type GuardDecision = "allow" | "redirect-login" | "unauthorized";

export const LOGIN_PATH = "/admin/login";

function isAdminPage(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === LOGIN_PATH) return false;
  return path === "/admin" || path.startsWith("/admin/");
}

function isAdminAction(name: string | undefined): boolean {
  return name !== undefined && (name === "admin" || name.startsWith("admin."));
}

/** Pure: /admin/** except /admin/login, and any action named admin.*, need a session. */
export function adminGuardDecision(a: {
  pathname: string;
  actionName: string | undefined;
  hasSession: boolean;
}): GuardDecision {
  if (a.hasSession) return "allow";
  if (isAdminPage(a.pathname)) return "redirect-login";
  if (isAdminAction(a.actionName)) return "unauthorized";
  return "allow";
}

/** Second line of defence inside every admin action handler. */
export function requireAdmin(context: ActionAPIContext): void {
  if (!context.locals.adminSessionId) {
    throw new ActionError({ code: "UNAUTHORIZED", message: "Sign in again to continue." });
  }
}
```

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm vitest run test/forms.test.ts test/auth/guard.test.ts`
Expected: `Tests  6 passed (6)` (4 forms + 2 guard).

- [ ] **Step 6: Run the gate, then commit.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0`.

```bash
git add src/lib/server/forms.ts src/lib/server/auth/guard.ts test/forms.test.ts test/auth/guard.test.ts
git commit -m "feat(auth): parseForm and the admin guard decision"
```

### Task 3.4: Login logic, login action and the actions tree

**Files:**

- Create: `src/lib/server/auth/login.ts`, `src/actions/auth.ts`, `src/actions/index.ts`
- Test: `test/auth/login.test.ts`

**Interfaces:**

- Consumes: `verifyPassword`, `createSession`, throttle functions (Tasks 3.1–3.2), `parseForm`, `FormResult` (3.3), `getDb()` (Phase 2), `hashIp` (Phase 2), `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`.
- Produces: `attemptLogin(deps, input)`, `safeNext(next)`, `DUMMY_HASH`, `LOGIN_FAILED = "Email or password is incorrect."`, `LOGIN_BLOCKED = "Too many attempts. Try again in 15 minutes."`, `type LoginDeps`, `type LoginOutcome`; the public action `actions.auth.login` (form) returning `FormResult<{ redirectTo: string }>`; `src/actions/index.ts` exporting `server = { auth: { login }, admin: { ping } }` (parent **Actions tree**; Phase 4 adds the rest of `admin`, Phase 7 adds `contact`).

- [ ] **Step 1: Write the failing test** `test/auth/login.test.ts`.

<!-- prettier-ignore -->
```ts
import { beforeEach, expect, test } from "vitest";
import {
  attemptLogin,
  DUMMY_HASH,
  LOGIN_BLOCKED,
  LOGIN_FAILED,
  type LoginDeps,
  safeNext,
} from "../../src/lib/server/auth/login";
import { hashPassword, verifyPassword } from "../../src/lib/server/auth/password";
import { validateSession } from "../../src/lib/server/auth/session";
import { isLoginBlocked } from "../../src/lib/server/auth/throttle";
import type { Db } from "../../src/lib/server/db/client";
import { adminSessions, loginAttempts } from "../../src/lib/server/db/schema";
import { createTestDb, T0 } from "../helpers/db";

const PASSWORD = "correct horse battery staple";
let db: Db;
let deps: LoginDeps;
beforeEach(async () => {
  db = await createTestDb();
  deps = {
    db,
    now: T0,
    adminEmail: "owner@example.com",
    adminPasswordHash: await hashPassword(PASSWORD, 1_000),
  };
});
const input = (email: string, password: string) => ({ email, password, ipHash: "ip-a" });

test("the right email and password create a session and clear earlier failures", async () => {
  await attemptLogin(deps, input("owner@example.com", "wrong"));
  const outcome = await attemptLogin(deps, input(" Owner@Example.com ", PASSWORD));
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  expect(await validateSession(db, outcome.token, T0)).not.toBeNull();
  expect(await db.select().from(loginAttempts)).toHaveLength(0);
});

test("a wrong email or password gives one generic error and records a failure", async () => {
  expect(await attemptLogin(deps, input("someone@example.com", PASSWORD))).toEqual({
    ok: false,
    error: LOGIN_FAILED,
  });
  expect(await attemptLogin(deps, input("owner@example.com", "nope"))).toEqual({
    ok: false,
    error: LOGIN_FAILED,
  });
  expect(await db.select().from(loginAttempts)).toHaveLength(2);
  expect(await db.select().from(adminSessions)).toHaveLength(0);
});

test("login is refused when the admin env is not set", async () => {
  for (const missing of [
    { adminEmail: undefined },
    { adminPasswordHash: undefined },
    { adminEmail: "" },
  ]) {
    const outcome = await attemptLogin(
      { ...deps, ...missing },
      input("owner@example.com", PASSWORD),
    );
    expect(outcome).toEqual({ ok: false, error: LOGIN_FAILED });
  }
});

test("a blocked address gets the throttle error even with the right password", async () => {
  for (let i = 0; i < 5; i++) await attemptLogin(deps, input("owner@example.com", "nope"));
  expect(await isLoginBlocked(db, "ip-a", T0)).toBe(true);
  expect(await attemptLogin(deps, input("owner@example.com", PASSWORD))).toEqual({
    ok: false,
    error: LOGIN_BLOCKED,
  });
  expect(LOGIN_BLOCKED).toBe("Too many attempts. Try again in 15 minutes.");
  expect(await db.select().from(adminSessions)).toHaveLength(0);
});

test("the dummy hash is a well-formed full-strength hash", async () => {
  expect(DUMMY_HASH.split(":").slice(0, 2)).toEqual(["pbkdf2_sha256", "100000"]);
  expect(await verifyPassword("anything", DUMMY_HASH)).toBe(false);
});

test("next only follows admin paths on this site", () => {
  expect(safeNext("/admin/posts?locale=fr")).toBe("/admin/posts?locale=fr");
  expect(safeNext("/admin")).toBe("/admin");
  expect(safeNext("/admin/")).toBe("/admin/");
  for (const bad of [
    null,
    undefined,
    "",
    "/en",
    "https://evil.test/admin",
    "//evil.test/admin",
    "/admin\\..\\x",
    "/administrator",
    "/admin/login",
    "/admin/login/",
    "/admin/login?next=/admin",
    "/admin/logout",
    "/admin/../en",
    "/\\evil.test",
    "/\t/evil.test",
    "javascript:alert(1)",
  ]) {
    expect(safeNext(bad), String(bad)).toBe("/admin");
  }
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/auth/login.test.ts`
Expected: 1 failed file, `Cannot find module '../../src/lib/server/auth/login'`.

- [ ] **Step 3: Implement `src/lib/server/auth/login.ts`.** `DUMMY_HASH` is a real hash of a throwaway string (the test checks its format and that it verifies false for another input). A blocked address returns before any hashing and does not add a failure.

<!-- prettier-ignore -->
```ts
import type { Db } from "../db/client";
import { verifyPassword } from "./password";
import { createSession } from "./session";
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from "./throttle";

export const LOGIN_FAILED = "Email or password is incorrect.";
export const LOGIN_BLOCKED = "Too many attempts. Try again in 15 minutes.";
/** hashPassword("portfolio-dummy-password"); verified when the email is wrong or the env is unset so timing reveals nothing. */
export const DUMMY_HASH =
  "pbkdf2_sha256:100000:0aKw_bwbhCduYNeJb9jBUA:ceITevcgr67RW4lTwpPgjAU-DIp67Cieu12-M2os1Xk";

export interface LoginDeps {
  db: Db;
  now: Date;
  adminEmail: string | undefined;
  adminPasswordHash: string | undefined;
}
export type LoginOutcome =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; error: typeof LOGIN_FAILED | typeof LOGIN_BLOCKED };

export async function attemptLogin(
  deps: LoginDeps,
  input: { email: string; password: string; ipHash: string },
): Promise<LoginOutcome> {
  const { db, now } = deps;
  if (await isLoginBlocked(db, input.ipHash, now)) return { ok: false, error: LOGIN_BLOCKED };
  const adminEmail = deps.adminEmail?.trim().toLowerCase();
  const stored = deps.adminPasswordHash?.trim();
  const emailMatches =
    Boolean(adminEmail && stored) && input.email.trim().toLowerCase() === adminEmail;
  const passwordMatches = await verifyPassword(
    input.password,
    emailMatches && stored ? stored : DUMMY_HASH,
  );
  if (!emailMatches || !passwordMatches) {
    await recordLoginFailure(db, input.ipHash, now);
    return { ok: false, error: LOGIN_FAILED };
  }
  await clearLoginFailures(db, input.ipHash);
  const session = await createSession(db, now);
  return { ok: true, ...session };
}

/**
 * Only admin pages other than login/logout on this site. Parsing with `URL` normalizes
 * backslashes, tabs and dot segments, and exposes absolute or protocol-relative targets
 * (`//evil.test`, `/\\evil.test`) as a foreign origin. Anything else gives "/admin".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return "/admin";
  let url: URL;
  try {
    url = new URL(next, "http://admin.invalid");
  } catch {
    return "/admin";
  }
  if (url.origin !== "http://admin.invalid") return "/admin";
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/admin/login" || path === "/admin/logout") return "/admin";
  if (path === "/admin" || path.startsWith("/admin/")) return url.pathname + url.search;
  return "/admin";
}
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm vitest run test/auth/login.test.ts`
Expected: `Tests  6 passed (6)`.

- [ ] **Step 5: Implement the action and the tree.** The action keeps the typed email and the raw `next` for re-rendering; the page runs `safeNext` again before putting `next` into the form. `context.clientAddress` is the socket address (parent fact 20). `admin.ping` is the guard's canary (Builder calls).

`src/actions/auth.ts`:

<!-- prettier-ignore -->
```ts
import { defineAction } from "astro:actions";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH } from "astro:env/server";
import { z } from "astro/zod";
import { attemptLogin, safeNext } from "../lib/server/auth/login";
import { SESSION_COOKIE, sessionCookieOptions } from "../lib/server/auth/session";
import { getDb } from "../lib/server/context";
import { hashIp } from "../lib/server/crypto";
import { type FormResult, parseForm } from "../lib/server/forms";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email."),
  password: z.string().min(1, "Enter your password."),
});

export const login = defineAction({
  accept: "form",
  handler: async (fd, context): Promise<FormResult<{ redirectTo: string }>> => {
    const parsed = parseForm(loginSchema, fd);
    const next = typeof fd.get("next") === "string" ? String(fd.get("next")) : "";
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.errors,
        values: { email: parsed.values.email ?? "", next },
      };
    }
    const outcome = await attemptLogin(
      {
        db: getDb(),
        now: new Date(),
        adminEmail: ADMIN_EMAIL,
        adminPasswordHash: ADMIN_PASSWORD_HASH,
      },
      { ...parsed.data, ipHash: await hashIp(context.clientAddress) },
    );
    if (!outcome.ok)
      return {
        ok: false,
        errors: { form: outcome.error },
        values: { email: parsed.data.email, next },
      };
    context.cookies.set(
      SESSION_COOKIE,
      outcome.token,
      sessionCookieOptions(context.url, outcome.expiresAt),
    );
    return { ok: true, data: { redirectTo: safeNext(next) } };
  },
});
```

`src/actions/index.ts`:

<!-- prettier-ignore -->
```ts
import { defineAction } from "astro:actions";
import { requireAdmin } from "../lib/server/auth/guard";
import { login } from "./auth";

/** Smallest guarded action. Phase 4 adds the real admin tree next to it; keep it as the guard's canary. */
const ping = defineAction({
  accept: "form",
  handler: async (_fd, context) => {
    requireAdmin(context);
    return { ok: true as const };
  },
});

export const server = {
  auth: { login },
  admin: { ping },
};
```

- [ ] **Step 6: Run the gate, then commit.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0` (`astro check` type-checks the action against `FormResult`).

```bash
git add src/lib/server/auth/login.ts src/actions/auth.ts src/actions/index.ts test/auth/login.test.ts
git commit -m "feat(auth): login with throttling, safe next and the guarded admin.ping action"
```

### Task 3.5: Middleware: sessions, admin guard, security headers

**Files:**

- Modify (full replacement): `src/middleware.ts`, `test/middleware.test.ts`

**Interfaces:**

- Consumes: `isLocale`, `LOCALE_COOKIE` (Phase 1), `adminGuardDecision`, `LOGIN_PATH` (3.3), `validateSession`, `sessionCookieOptions`, `SESSION_COOKIE` (3.2), `getDb()` (Phase 2), `getActionContext`, `ActionError` from `astro:actions`.
- Produces: `onRequest` (same export name as Phase 1) and `SECURITY_HEADERS`. Behaviour, in order: unknown locale → 404 (no `next()`); set `locals.locale`; validate the `portfolio_session` cookie → `locals.adminSessionId` (`number | null`), deleting a stale cookie and re-setting a renewed one; `adminGuardDecision` → `303` to `/admin/login?next=…` or `401`; otherwise `next()`, the locale cookie on 2xx `/:locale/**`; every response gets the security headers; `/admin/**` responses get `Cache-Control: no-store`. Phase 1's locale tests are carried over (their fake context now needs `url`, `request`, `cookies`, `redirect`).

- [ ] **Step 1: Replace `test/middleware.test.ts`.** It keeps Phase 1's three locale tests (same names), with a fuller fake context, and adds the security-header, `no-store` and anonymous-admin tests. The fake `cookies.get` returns nothing, so no database is touched (the session lookup runs only when a cookie is present).

<!-- prettier-ignore -->
```ts
import type { APIContext, MiddlewareNext } from "astro";
import { expect, test } from "vitest";
import { onRequest } from "../src/middleware";

interface FakeOptions {
  locale?: string;
  method?: string;
  path?: string;
  routePattern?: string;
}
function context({
  locale,
  method = "GET",
  path = "/",
  routePattern = "/",
}: FakeOptions = {}): APIContext {
  const url = new URL(path, "http://localhost:4321");
  return {
    params: { locale },
    locals: {},
    url,
    request: new Request(url, { method }),
    routePattern,
    cookies: { get: () => undefined, set: () => {}, delete: () => {} },
    redirect: (location: string, status = 302) =>
      new Response(null, { status, headers: { location } }),
  } as unknown as APIContext;
}

const ok: MiddlewareNext = async () => new Response("page");

test("middleware 404s unknown locales without rendering the page", async () => {
  let rendered = false;
  const response = await onRequest(
    context({ locale: "zz", path: "/zz", routePattern: "/[locale]" }),
    async () => {
      rendered = true;
      return new Response("page");
    },
  );
  expect((response as Response).status).toBe(404);
  expect(rendered).toBe(false);
});

test("middleware saves a valid locale in a year-long cookie", async () => {
  const ctx = context({ locale: "fr", path: "/fr", routePattern: "/[locale]" });
  const response = (await onRequest(ctx, ok)) as Response;
  expect(ctx.locals.locale).toBe("fr");
  expect(response.headers.get("set-cookie")).toBe(
    "locale=fr; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test("middleware leaves non-locale routes and failed responses without a cookie", async () => {
  const plain = context({ path: "/healthz", routePattern: "/healthz" });
  const response = (await onRequest(plain, ok)) as Response;
  expect(plain.locals.locale).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();

  const missing = (await onRequest(
    context({ locale: "vi", path: "/vi/x", routePattern: "/[locale]/x" }),
    async () => new Response(null, { status: 404 }),
  )) as Response;
  expect(missing.headers.get("set-cookie")).toBeNull();
});

test("every response carries the security headers", async () => {
  for (const response of [
    (await onRequest(context({ path: "/healthz", routePattern: "/healthz" }), ok)) as Response,
    (await onRequest(context({ locale: "zz", path: "/zz" }), ok)) as Response,
    (await onRequest(context({ path: "/admin", routePattern: "/admin" }), ok)) as Response,
    (await onRequest(
      context({
        path: "/_actions/admin.posts.remove",
        method: "POST",
        routePattern: "/_actions/[...path]",
      }),
      ok,
    )) as Response,
  ]) {
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  }
});

test("admin responses are never cached, public ones are left alone", async () => {
  const admin = (await onRequest(
    context({ path: "/admin/login", routePattern: "/admin/login" }),
    ok,
  )) as Response;
  expect(admin.headers.get("cache-control")).toBe("no-store");
  const guarded = (await onRequest(
    context({ path: "/admin", routePattern: "/admin" }),
    ok,
  )) as Response;
  expect(guarded.status).toBe(303);
  expect(guarded.headers.get("cache-control")).toBe("no-store");
  const publicPage = (await onRequest(
    context({ path: "/healthz", routePattern: "/healthz" }),
    ok,
  )) as Response;
  expect(publicPage.headers.get("cache-control")).toBeNull();
});

test("anonymous admin requests never reach the page or the action", async () => {
  let reached = 0;
  const spy: MiddlewareNext = async () => {
    reached++;
    return new Response("page");
  };
  const page = (await onRequest(
    context({ path: "/admin/posts?locale=fr", routePattern: "/admin/posts" }),
    spy,
  )) as Response;
  expect(page.status).toBe(303);
  expect(page.headers.get("location")).toBe("/admin/login?next=%2Fadmin%2Fposts%3Flocale%3Dfr");
  const form = (await onRequest(
    context({
      locale: "en",
      path: "/en?_action=admin.posts.remove",
      method: "POST",
      routePattern: "/[locale]",
    }),
    spy,
  )) as Response;
  expect(form.status).toBe(401);
  const rpc = (await onRequest(
    context({
      path: "/_actions/admin.posts.remove",
      method: "POST",
      routePattern: "/_actions/[...path]",
    }),
    spy,
  )) as Response;
  expect(rpc.status).toBe(401);
  expect(await rpc.json()).toMatchObject({ type: "AstroActionError", code: "UNAUTHORIZED" });
  expect(reached).toBe(0);
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/middleware.test.ts`
Expected: the three carried-over locale tests pass; `every response carries the security headers`, `admin responses are never cached, public ones are left alone` and `anonymous admin requests never reach the page or the action` fail (Phase 1's middleware sets none of those headers and has no guard).

- [ ] **Step 3: Replace `src/middleware.ts`.** Notes: `secure()` copies a response whose headers are immutable (a `Response` returned by `fetch`, e.g. from a redirect helper) before setting headers; the guard answers an RPC call with Astro's own serialized `ActionError`, so the generated client sees a normal `UNAUTHORIZED`; the locale cookie code is Phase 1's, unchanged.

<!-- prettier-ignore -->
```ts
import { ActionError, getActionContext } from "astro:actions";
import { defineMiddleware } from "astro:middleware";
import { isLocale, LOCALE_COOKIE } from "./lib/i18n/locales";
import { adminGuardDecision, LOGIN_PATH } from "./lib/server/auth/guard";
import { SESSION_COOKIE, sessionCookieOptions, validateSession } from "./lib/server/auth/session";
import { getDb } from "./lib/server/context";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Adds the security headers; copies the response first if its headers are immutable. */
function secure(response: Response, pathname: string): Response {
  let out = response;
  try {
    out.headers.set("X-Content-Type-Options", SECURITY_HEADERS["X-Content-Type-Options"]);
  } catch {
    out = new Response(response.body, response);
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  if (isAdminPath(pathname)) out.headers.set("Cache-Control", "no-store");
  return out;
}

function unauthorized(
  rpc: boolean,
  serialize: ReturnType<typeof getActionContext>["serializeActionResult"],
): Response {
  if (!rpc) {
    return new Response("Sign in to continue.", {
      status: 401,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const result = serialize({
    data: undefined,
    error: new ActionError({ code: "UNAUTHORIZED", message: "Sign in to continue." }),
  });
  return new Response(result.type === "empty" ? null : result.body, {
    status: result.status,
    headers: result.type === "empty" ? {} : { "Content-Type": result.contentType },
  });
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export const onRequest = defineMiddleware(async (context, next) => {
  const param = context.params.locale;
  if (param !== undefined && !isLocale(param)) {
    return secure(new Response(null, { status: 404 }), context.url.pathname);
  }
  context.locals.locale = param ?? null;

  const token = context.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await validateSession(getDb(), token, new Date()) : null;
  context.locals.adminSessionId = session?.id ?? null;
  if (token && !session) context.cookies.delete(SESSION_COOKIE, { path: "/" });
  if (token && session?.renewedUntil) {
    context.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(context.url, session.renewedUntil),
    );
  }

  const actionContext = getActionContext(context);
  const decision = adminGuardDecision({
    pathname: context.url.pathname,
    actionName: actionContext.action?.name,
    hasSession: session !== null,
  });
  if (decision === "redirect-login") {
    const back = context.url.pathname + context.url.search;
    return secure(
      context.redirect(`${LOGIN_PATH}?next=${encodeURIComponent(back)}`, 303),
      context.url.pathname,
    );
  }
  if (decision === "unauthorized") {
    return secure(
      unauthorized(actionContext.action?.calledFrom === "rpc", actionContext.serializeActionResult),
      context.url.pathname,
    );
  }

  const response = await next();
  if (param !== undefined && response.ok) {
    response.headers.append(
      "set-cookie",
      `${LOCALE_COOKIE}=${param}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`,
    );
  }
  return secure(response, context.url.pathname);
});
```

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm vitest run test/middleware.test.ts`
Expected: `Tests  6 passed (6)`.

- [ ] **Step 5: Run the gate, then commit.**

Run: `pnpm format && pnpm check; echo EXIT=$?` → `EXIT=0`. (Phase 1's other tests, including the e2e smoke later, still pass because public routes only gained headers.)

```bash
git add src/middleware.ts test/middleware.test.ts
git commit -m "feat(auth): validate sessions in middleware, guard admin pages and actions, add security headers"
```

### Task 3.6: Admin shell, login page, dashboard and logout

**Files:**

- Create: `src/layouts/AdminLayout.astro`, `src/pages/admin/index.astro`, `src/pages/admin/login.astro`, `src/pages/admin/logout.ts`
- Test: `test/pages/admin-layout.test.ts`

**Interfaces:**

- Consumes: `actions.auth.login`, `safeNext` (3.4), `deleteSession`, `SESSION_COOKIE` (3.2), `getDb()`, `Astro.locals.adminSessionId` (3.5), `src/styles/global.css` (Phase 1).
- Produces: `AdminLayout.astro` with props `{ title: string }` and a default slot (nav: Dashboard, Projects, Posts, Tags, Profile, Experience, Skills, Résumé, Messages, and a Sign out `<form method="POST" action="/admin/logout">`; nav and sign-out only when signed in; `aria-current="page"` on the current item); `GET /admin`; `/admin/login`; `POST /admin/logout` (303 → `/admin/login`) and `GET /admin/logout` → 405 `Allow: POST`. Phase 4 builds its pages inside `AdminLayout`.

- [ ] **Step 1: Write the failing test** `test/pages/admin-layout.test.ts` (container render; `request` supplies the path the layout reads).

<!-- prettier-ignore -->
```ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import AdminLayout from "../../src/layouts/AdminLayout.astro";

async function render(path: string, adminSessionId: number | null) {
  const container = await AstroContainer.create();
  return container.renderToString(AdminLayout, {
    props: { title: "Page" },
    request: new Request(`http://localhost${path}`),
    locals: { adminSessionId, locale: null },
    slots: { default: "<p>body</p>" },
  });
}

test("the admin shell shows the nav, marks the current page and offers a POST sign-out", async () => {
  const html = await render("/admin/projects/3", 1);
  for (const label of [
    "Dashboard",
    "Projects",
    "Posts",
    "Tags",
    "Profile",
    "Experience",
    "Skills",
    "Résumé",
    "Messages",
    "Sign out",
  ]) {
    expect(html, label).toContain(`>${label}<`);
  }
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/href="\/admin\/projects"[^>]*aria-current="page"/);
  expect(html).toContain('<form method="POST" action="/admin/logout"');
  expect(html).toContain('<html lang="en"');
  expect(html).toContain('content="noindex, nofollow"');
});

test("only the dashboard is current on /admin, and signed-out pages show no nav", async () => {
  const dash = await render("/admin", 1);
  expect(dash).toMatch(/href="\/admin"[^>]*aria-current="page"/);
  expect(dash.match(/aria-current="page"/g)).toHaveLength(1);
  const anon = await render("/admin/login", null);
  expect(anon).not.toContain("Projects");
  expect(anon).not.toContain("Sign out");
});
```

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/pages/admin-layout.test.ts`
Expected: 1 failed file, `Cannot find module '../../src/layouts/AdminLayout.astro'`.

- [ ] **Step 3: Implement the layout.**

<!-- prettier-ignore -->
```astro
---
import "../styles/global.css";

interface Props {
  title: string;
}

const { title } = Astro.props;
const signedIn = Astro.locals.adminSessionId !== null;
const path = Astro.url.pathname.replace(/\/+$/, "") || "/";
const nav = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/projects", label: "Projects" },
  { href: "/admin/posts", label: "Posts" },
  { href: "/admin/tags", label: "Tags" },
  { href: "/admin/profile", label: "Profile" },
  { href: "/admin/experience", label: "Experience" },
  { href: "/admin/skills", label: "Skills" },
  { href: "/admin/resume", label: "Résumé" },
  { href: "/admin/messages", label: "Messages" },
];
const isCurrent = (href: string) =>
  href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`);
---

<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>{title} · Admin</title>
  </head>
  <body class="min-h-screen bg-white font-sans text-neutral-900">
    {signedIn && (
      <header class="border-b border-neutral-200">
        <nav
          aria-label="Admin"
          class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 p-4"
        >
          {nav.map((item) => (
            <a
              href={item.href}
              class="underline-offset-4 hover:underline aria-[current=page]:font-semibold"
              aria-current={isCurrent(item.href) ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
          <form method="POST" action="/admin/logout" class="ml-auto">
            <button type="submit" class="underline-offset-4 hover:underline">
              Sign out
            </button>
          </form>
        </nav>
      </header>
    )}
    <main class="mx-auto max-w-5xl p-4">
      <slot />
    </main>
  </body>
</html>
```

- [ ] **Step 4: Implement the pages and the endpoint.**

`src/pages/admin/index.astro`:

<!-- prettier-ignore -->
```astro
---
import AdminLayout from "../../layouts/AdminLayout.astro";
---

<AdminLayout title="Dashboard">
  <h1 class="text-2xl font-semibold">Dashboard</h1>
  <p class="mt-2 text-neutral-600">Content management arrives in the next phase.</p>
</AdminLayout>
```

`src/pages/admin/login.astro` (a signed-in visitor goes to `/admin`; after a successful action the page redirects with 303 to the validated target; a failure shows one generic message, the typed email and the `next` value; the password is never echoed):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import AdminLayout from "../../layouts/AdminLayout.astro";
import { safeNext } from "../../lib/server/auth/login";

if (Astro.locals.adminSessionId !== null) return Astro.redirect("/admin", 303);

const result = Astro.getActionResult(actions.auth.login);
if (result?.data?.ok) return Astro.redirect(result.data.data?.redirectTo ?? "/admin", 303);
const failed = result?.data && !result.data.ok ? result.data : null;
const next = safeNext(failed?.values.next ?? Astro.url.searchParams.get("next"));
---

<AdminLayout title="Sign in">
  <h1 class="text-2xl font-semibold">Sign in</h1>
  <form method="POST" action={actions.auth.login} class="mt-4 grid max-w-sm gap-4">
    <input type="hidden" name="next" value={next}>
    {failed?.errors.form && (
      <p role="alert" class="text-red-700">
        {failed.errors.form}
      </p>
    )}
    {result?.error && (
      <p role="alert" class="text-red-700">
        Something went wrong. Try again.
      </p>
    )}
    <label class="grid gap-1">
      Email
      <input
        name="email"
        type="email"
        autocomplete="username"
        required
        value={failed?.values.email ?? ""}
        class="rounded border border-neutral-400 p-2"
      >
      {failed?.errors.email && <span class="text-sm text-red-700">{failed.errors.email}</span>}
    </label>
    <label class="grid gap-1">
      Password
      <input
        name="password"
        type="password"
        autocomplete="current-password"
        required
        class="rounded border border-neutral-400 p-2"
      >
      {failed?.errors.password && (
        <span class="text-sm text-red-700">{failed.errors.password}</span>
      )}
    </label>
    <button type="submit" class="rounded bg-neutral-900 p-2 text-white">Sign in</button>
  </form>
</AdminLayout>
```

`src/pages/admin/logout.ts`:

<!-- prettier-ignore -->
```ts
import type { APIRoute } from "astro";
import { deleteSession, SESSION_COOKIE } from "../../lib/server/auth/session";
import { getDb } from "../../lib/server/context";

export const POST: APIRoute = async ({ cookies, redirect }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(getDb(), token);
  cookies.delete(SESSION_COOKIE, { path: "/" });
  return redirect("/admin/login", 303);
};

export const GET: APIRoute = () =>
  new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
```

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm format && pnpm check; echo EXIT=$?`
Expected: `astro check` 0 errors, Vitest includes `test/pages/admin-layout.test.ts` with 2 tests, `EXIT=0`.

- [ ] **Step 6: Probe the built server by hand.**

```bash
pnpm build
DATA_DIR=tmp/manual-data node scripts/migrate.mjs
PORT=4412 HOST=127.0.0.1 DATA_DIR=tmp/manual-data node dist/server/entry.mjs &
sleep 2
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4412/admin/login
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://127.0.0.1:4412/admin
curl -s -D - -o /dev/null http://127.0.0.1:4412/admin/login | grep -iE '^(cache-control|x-frame-options|x-content-type-options)'
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Sec-Fetch-Site: same-origin' 'http://127.0.0.1:4412/en?_action=admin.ping'
kill %1
```

Expected, in order: `200`; `303 http://127.0.0.1:4412/admin/login?next=%2Fadmin`; `cache-control: no-store`, `x-frame-options: DENY`, `x-content-type-options: nosniff`; `401`.

- [ ] **Step 7: Commit.**

```bash
git add src/layouts/AdminLayout.astro src/pages/admin test/pages/admin-layout.test.ts
git commit -m "feat(admin): admin shell, login page, dashboard placeholder and logout endpoint"
```

### Task 3.7: e2e, fixtures and the image-smoke probe

**Files:**

- Create: `e2e/fixtures.ts`, `e2e/admin-auth.spec.ts`, `test/auth/e2e-fixture.test.ts`
- Modify: `playwright.config.ts`, `scripts/image-smoke.sh`

**Interfaces:**

- Consumes: the running built server (`pnpm start` equivalent), `@libsql/client` (Phase 2 dependency) for direct database reads in tests.
- Produces: `e2e/fixtures.ts` exporting `ADMIN_EMAIL` (`owner@example.test`), `ADMIN_PASSWORD` (`e2e-test-password`), `ADMIN_PASSWORD_HASH` (fixed committed hash, real format), `sql(statement, args)`, `resetAuthState()` and `login(page, next?)`. Later phases' e2e specs `import { login } from "./fixtures"`. `playwright.config.ts` passes `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` into the web server env. `scripts/image-smoke.sh` gains the `/admin/login` probe (Phase 1 Interfaces: "Phase 3 adds the `/admin/login` probe").

- [ ] **Step 1: Write `e2e/fixtures.ts`.** The hash was produced with `printf '%s' 'e2e-test-password' | node scripts/admin-hash.ts`.

<!-- prettier-ignore -->
```ts
import { createClient } from "@libsql/client";
import type { Page } from "@playwright/test";

export const ADMIN_EMAIL = "owner@example.test";
export const ADMIN_PASSWORD = "e2e-test-password";
/** `hashPassword("e2e-test-password")`, generated once with `pnpm admin:hash`. Committed on purpose: test-only. */
export const ADMIN_PASSWORD_HASH =
  "pbkdf2_sha256:100000:gQbjn1jgsdR7IqokVbYSvQ:JLMxzCTOoMT3OF4e4eRx_vLoZl9dvHrQihdLNrUVQIg";

/** The database the e2e server uses (playwright.config.ts sets DATA_DIR=tmp/e2e-data). */
export async function sql(statement: string, args: (string | number)[] = []) {
  const client = createClient({ url: "file:tmp/e2e-data/portfolio.db" });
  try {
    return (await client.execute({ sql: statement, args })).rows;
  } finally {
    client.close();
  }
}

/** Every test shares one database and one client address, so auth tests start from a clean slate. */
export async function resetAuthState(): Promise<void> {
  await sql("delete from login_attempts");
  await sql("delete from admin_sessions");
}

export async function login(page: Page, next?: string): Promise<void> {
  await page.goto(next ? `/admin/login?next=${encodeURIComponent(next)}` : "/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/admin/login"));
}
```

And `test/auth/e2e-fixture.test.ts`, which keeps the committed hash honest:

<!-- prettier-ignore -->
```ts
import { expect, test } from "vitest";
import { ADMIN_PASSWORD, ADMIN_PASSWORD_HASH } from "../../e2e/fixtures";
import { verifyPassword } from "../../src/lib/server/auth/password";

test("the committed e2e hash matches the e2e password", async () => {
  expect(await verifyPassword(ADMIN_PASSWORD, ADMIN_PASSWORD_HASH)).toBe(true);
  expect(await verifyPassword("something else", ADMIN_PASSWORD_HASH)).toBe(false);
});
```

- [ ] **Step 2: Update `playwright.config.ts`.** Phase 2 already changed `webServer.command` to `rm -rf tmp/e2e-data && node scripts/migrate.mjs && node dist/server/entry.mjs` and set `DATA_DIR`; keep those, import the fixtures, add `forbidOnly` and `workers: 1`, and add the two env rows. The whole file after this step:

<!-- prettier-ignore -->
```ts
import { defineConfig, devices } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH } from "./e2e/fixtures";

const PORT = 4399;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // One worker: the auth specs share one database and one client address (throttling is per address).
  workers: 1,
  use: {
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    baseURL: `http://127.0.0.1:${PORT}`,
  },
  webServer: {
    command: "rm -rf tmp/e2e-data && node scripts/migrate.mjs && node dist/server/entry.mjs",
    url: `http://127.0.0.1:${PORT}/healthz`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      HOST: "127.0.0.1",
      DATA_DIR: "tmp/e2e-data",
      SITE_URL: `http://127.0.0.1:${PORT}`,
      ADMIN_EMAIL,
      ADMIN_PASSWORD_HASH,
    },
  },
});
```

- [ ] **Step 3: Write the e2e spec** `e2e/admin-auth.spec.ts`. Test names are required verbatim: `anonymous admin action is rejected on a public path`.

<!-- prettier-ignore -->
```ts
import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, login, resetAuthState, sql } from "./fixtures";

test.beforeEach(async () => {
  await resetAuthState();
});

test("anonymous admin action is rejected on a public path", async ({ request }) => {
  // Form post to a public page: Astro runs the named action there, so middleware must stop it.
  const form = await request.post("/en?_action=admin.ping", {
    form: { x: "1" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(form.status()).toBe(401);
  expect(await form.text()).not.toContain('"ok"');

  // The RPC endpoint.
  const rpc = await request.post("/_actions/admin.ping", {
    data: {},
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(rpc.status()).toBe(401);
  expect(await rpc.json()).toMatchObject({ code: "UNAUTHORIZED" });

  // A path that matches no route never runs the action at all (404, no action result).
  const stray = await request.post("/nope?_action=admin.ping", {
    form: { x: "1" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(stray.status()).toBe(404);

  // A public action is not blocked by the guard.
  const open = await request.post("/_actions/auth.login", {
    form: { email: "", password: "" },
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(open.status()).not.toBe(401);
});

test("anonymous admin pages redirect to login and remember where you were going", async ({
  request,
}) => {
  const response = await request.get("/admin/posts?locale=fr", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe("/admin/login?next=%2Fadmin%2Fposts%3Flocale%3Dfr");
  expect(response.headers()["cache-control"]).toBe("no-store");
});

test("signing in with the right password opens the dashboard and next is honoured", async ({
  page,
}) => {
  await login(page, "/admin/tags");
  await expect(page).toHaveURL(/\/admin\/tags$/);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  for (const name of [
    "Projects",
    "Posts",
    "Tags",
    "Profile",
    "Experience",
    "Skills",
    "Résumé",
    "Messages",
  ]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  const response = await page.request.get("/admin");
  const headers = response.headers();
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
});

test("login ignores a next that leaves the admin area", async ({ page }) => {
  for (const next of ["https://evil.test/admin", "//evil.test/admin", "/en", "/admin/login"]) {
    await login(page, next);
    await expect(page).toHaveURL(/\/admin$/);
    await page.request.post("/admin/logout", { headers: { "sec-fetch-site": "same-origin" } });
    await page.context().clearCookies();
  }
});

test("wrong credentials show one generic error and keep the email", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("someone@example.test");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
  await expect(page.getByLabel("Email")).toHaveValue("someone@example.test");

  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
});

test("five failures block even the right password", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password").fill(`wrong ${i}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("incorrect");
  }
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Too many attempts. Try again in 15 minutes.");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("an expired session sends you back to login", async ({ page }) => {
  await login(page);
  await sql("update admin_sessions set expires_at = ?", [Date.now() - 1000]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin$/);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 0 }]);
});

test("a session last seen over an hour ago slides its expiry", async ({ page }) => {
  await login(page);
  const hourAgo = Date.now() - 61 * 60 * 1000;
  const soon = Date.now() + 60 * 60 * 1000;
  await sql("update admin_sessions set last_seen_at = ?, expires_at = ?", [hourAgo, soon]);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const [row] = await sql("select expires_at as e from admin_sessions");
  expect(Number(row.e)).toBeGreaterThan(Date.now() + 13 * 24 * 60 * 60 * 1000);
});

test("signing out deletes the session and logout by GET is refused", async ({ page }) => {
  await login(page);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 1 }]);
  const get = await page.request.get("/admin/logout", { maxRedirects: 0 });
  expect(get.status()).toBe(405);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 1 }]);

  await page.goto("/admin");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(await sql("select count(*) as n from admin_sessions")).toMatchObject([{ n: 0 }]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("a cross-site admin action is rejected before it reaches the guard", async ({ request }) => {
  const response = await request.post("/en?_action=admin.ping", {
    form: { x: "1" },
    headers: { origin: "http://evil.example" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
});
```

- [ ] **Step 4: Add the image-smoke probes.** In `scripts/image-smoke.sh`, directly after the line `[ "$(status /zz)" = 404 ] || fail "/zz did not return 404"`, add:

<!-- prettier-ignore -->
```bash
[ "$(status /admin/login)" = 200 ] || fail "/admin/login did not return 200"
admin_location="$(curl -s --max-time 5 -o /dev/null -w '%{redirect_url}' "http://127.0.0.1:$port/admin")"
[ "$admin_location" = "http://127.0.0.1:$port/admin/login?next=%2Fadmin" ] \
  || fail "/admin redirected to '$admin_location', expected the login page"
```

and extend the final line's list (Phase 2's version ends `…, migrations $applied/$expected, / -> /fr, /en 200, /zz 404, stop 143)`) by inserting `, /admin/login 200, /admin -> login` before the closing parenthesis. The smoke container sets no `ADMIN_*` variables on purpose: the login page must render and a guarded page must redirect even when login is unconfigured.

- [ ] **Step 5: Run the e2e suite.** On the macOS host: `pnpm e2e:docker; echo EXIT=$?`. On Linux or CI: `pnpm e2e; echo EXIT=$?`.
      Expected: Phase 1's 8 smoke tests plus the 10 below pass: `anonymous admin action is rejected on a public path`, `anonymous admin pages redirect to login and remember where you were going`, `signing in with the right password opens the dashboard and next is honoured`, `login ignores a next that leaves the admin area`, `wrong credentials show one generic error and keep the email`, `five failures block even the right password`, `an expired session sends you back to login`, `a session last seen over an hour ago slides its expiry`, `signing out deletes the session and logout by GET is refused`, `a cross-site admin action is rejected before it reaches the guard`; `EXIT=0`.

- [ ] **Step 6: Run the unit gate and the image smoke, then commit.**

```bash
pnpm format && pnpm check; echo CHECK=$?
bash scripts/image-smoke.sh; echo SMOKE=$?
```

Expected: `CHECK=0`; `SMOKE=0` and an OK line that ends `…/admin/login 200, /admin -> login)`.

```bash
git add e2e/fixtures.ts e2e/admin-auth.spec.ts test/auth/e2e-fixture.test.ts playwright.config.ts scripts/image-smoke.sh
git commit -m "test(auth): admin auth e2e, login fixture and image-smoke probe"
```

### Task 3.8: Docs and gates for Phase 3

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update `README.md`.** In "What works today", append:

<!-- prettier-ignore -->
```markdown
- `/admin/login` signs the owner in (one account: `ADMIN_EMAIL` plus a password checked against `ADMIN_PASSWORD_HASH`). A 14-day session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS) slides forward with use; Sign out deletes it. `/admin` is a placeholder dashboard in an English admin shell.
- Anonymous requests to `/admin/**` redirect to `/admin/login`; anonymous admin actions are refused with 401 on any URL. Five failed logins from one address block it for 15 minutes.
- Every response carries `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY` and `Permissions-Policy`; `/admin` responses are `Cache-Control: no-store`.
```

In "Scripts", add this row before the `bash scripts/image-smoke.sh` row:

<!-- prettier-ignore -->
```markdown
| `pnpm admin:hash`             | Reads a password (hidden prompt, or stdin) and prints the `ADMIN_PASSWORD_HASH` value                |
```

In "Configuration", replace the whole table (the new names widen every column):

<!-- prettier-ignore -->
```markdown
| Name                  | Default                 | Meaning                                                                       |
| --------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `DATA_DIR`            | `./data`                | Holds `portfolio.db` and `uploads/` (`/data` in Docker)                       |
| `SITE_URL`            | `http://localhost:4321` | Absolute public URL of the site                                               |
| `ADMIN_EMAIL`         | unset                   | Owner login email. Login is refused while unset or empty                      |
| `ADMIN_PASSWORD_HASH` | unset                   | Output of `pnpm admin:hash` (`pbkdf2_sha256:…`). Login is refused while unset |
```

And add a section before "Portability rule":

<!-- prettier-ignore -->
````markdown
## Owner login

```sh
pnpm --silent admin:hash          # type the password twice; copy the printed line
# in .env (or the shell for `pnpm start`):
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD_HASH=pbkdf2_sha256:100000:…
```

Use at least 12 characters. The hash has no `$`, so Docker Compose leaves it alone. To rotate the password, make a new hash, update `.env`, and `docker compose up -d`; existing sessions stay valid until they expire or you sign out (delete rows from `admin_sessions` to end them all).
````

- [ ] **Step 2: Gates.** Read each exit code directly (no pipe to `tail`).

```bash
pnpm dlx prettier@3 --check README.md; echo PRETTIER=$?
pnpm check; echo CHECK=$?
pnpm e2e:docker; echo E2E=$?          # macOS host; on Linux/CI: pnpm e2e
bash scripts/image-smoke.sh; echo SMOKE=$?
git status --short                    # only README.md modified
```

Expected: `PRETTIER=0`, `CHECK=0`, `E2E=0` with every spec passing (Phase 1's 8 smoke tests plus the 10 here; any e2e Phase 2 added counts too), `SMOKE=0`, and `git status` shows no `data/`, `tmp/`, `dist/`, `test-results/` paths.

- [ ] **Step 3: Owner checks (record as pending in the PR body; do not claim them).**
  - On the home box: `pnpm admin:hash`, put `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` in `.env`, `docker compose up -d --build`, open `http://<box>:4321/admin` from a phone on the LAN: it redirects to the login page, the right password opens the dashboard, Sign out returns to the login page.
  - Five wrong passwords block the phone's address; the right password is then refused with the "Try again in 15 minutes" message.
  - After login, `GET /admin/logout` in the address bar shows "Method Not Allowed".

- [ ] **Step 4: Commit.**

```bash
git add README.md
git commit -m "docs: describe admin sign-in and the admin:hash script"
```

No push, PR or merge without the owner. PR title `YYYY.MM.DD - Portfolio v5 Admin Auth`; body Summary / Evidence (the gate outputs above) / Merge Danger (adds `ADMIN_*` env; login is refused until the owner sets them; replaces Phase 1's middleware with a superset).

## Self-review

- **Spec coverage (this phase).** §10 auth: env credentials and `pnpm admin:hash` (3.1), PBKDF2-SHA256 at 100 000 iterations with a `$`-free format (3.1), random token stored as SHA-256 with `HttpOnly`/`SameSite=Lax`/`Secure`-on-HTTPS, 14-day sliding expiry, logout deletes the row (3.2, 3.6, e2e), `login_attempts` throttling 5 per 15 minutes (3.2, 3.4), CSRF through `checkOrigin` and no custom origin code (cross-site e2e in 3.7), security headers (3.5), admin pages and actions guarded twice (3.3 guard + `requireAdmin` in `admin.ping`, 3.4/3.5). §8 admin shell and `/admin` dashboard placeholder, English only (3.6). §11 `/admin/login` in the image smoke (3.7). §13 "auth: password verify, session create/expire/logout, login throttling, admin routes reject anonymous requests" (3.1, 3.2, 3.4, e2e). Deferred by design: TOTP (spec §11 later), the real admin pages (Phase 4), per-IP behaviour behind a reverse proxy (launch).
- **Required tests present verbatim.** `admin guard covers admin pages and admin actions on any path` (3.3); `anonymous admin action is rejected on a public path` (3.7, covers `/en?_action=admin.ping` and `/_actions/admin.ping`); login success, failure, throttle (3.4 unit, 3.7 e2e); session expiry and sliding (3.2 unit, 3.7 e2e); logout deletes the session (3.7 e2e).
- **Placeholder scan.** Every code block is a file from the spike run; every command has its expected result. No "TBD".
- **Contract names.** `hashPassword`, `verifyPassword`, `PASSWORD_ITERATIONS`, `SESSION_COOKIE`, `SESSION_TTL_MS`, `createSession`, `validateSession`, `deleteSession`, `sessionCookieOptions`, `LOGIN_MAX_FAILURES`, `LOGIN_WINDOW_MS`, `isLoginBlocked`, `recordLoginFailure`, `clearLoginFailures`, `GuardDecision`, `adminGuardDecision`, `requireAdmin`, `FormResult`, `parseForm`, `App.Locals { adminSessionId, locale }`, `actions.auth.login`, `server = { auth: { login }, admin: … }` match the parent; the two deviations are listed below.

## Parent plan changes needed

1. **Auth contract, `validateSession`:** change the return type to `Promise<{ id: number; renewedUntil: Date | null } | null>` and add `export const SESSION_TOUCH_MS = 60 * 60 * 1000;`. `renewedUntil` is set when the call slid the expiry, so the middleware can re-set the cookie with the new `Expires` (without it a sliding session would still lose its cookie after the original 14 days).
2. **Auth contract, `login` redirect wording:** "success … redirects to the `next` form field when it starts with `/admin` else `/admin`" should read: the action returns `{ ok: true, data: { redirectTo } }` and sets the cookie; `/admin/login` performs the `303` (Post/Redirect/Get, fact 6; an action cannot redirect). `redirectTo` is `safeNext(next)`: an admin path other than `/admin/login` and `/admin/logout`, parsed with `URL` so `//host`, backslash and tab tricks fall back to `/admin`.
3. **Actions tree:** add `ping` under `admin` (`admin: { ping, … }`): the guard's canary, `requireAdmin` then `{ ok: true }`. Phase 4 keeps it.
4. **Directory layout:** add `src/lib/server/auth/login.ts` (`attemptLogin`, `safeNext`, `DUMMY_HASH`, error strings), `e2e/fixtures.ts` is already listed; `src/pages/admin/{index,login}.astro` and `logout.ts` belong to Phase 3 (the table says `src/pages/admin/**` is "3, 4": fine).
5. **Middleware row (Locale guard, locale cookie, admin guard, security headers):** security headers are exactly `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, plus `Cache-Control: no-store` on `/admin/**`.

## Post-review fixes

These changes followed the final review. The code blocks above show the code as it was first built; the repository is the source of truth.

- **Re-login:** `attemptLogin` takes an optional `previousToken` (the action passes the current `portfolio_session` cookie) and deletes that session once the new one is created.
- **Malformed `ADMIN_PASSWORD_HASH`:** `password.ts` exports `isPasswordHash`. `attemptLogin` logs a malformed hash and treats it as unset, so the dummy hash still runs and timing does not reveal the email.
- **`no-store`:** besides `/admin/**`, it is set on any action request and on any request that carries the session cookie (which covers renewal and deletion).
- **Session lookup failure:** if the database throws while validating the cookie, a request the guard would allow anyway renders signed out (the cookie is kept and the error logged). A guarded request rethrows.
- **Logout:** `/admin/logout` is outside the page guard, alongside `/admin/login`. It handles a missing session itself, so anonymous `GET` gets 405 and `POST` gets 303 to `/admin/login`.
- **`admin:hash` prompt:** one raw-mode reader serves both prompts and is always closed in `finally`. Pasted lines answer the prompts in order, `CRLF` counts as one Enter, and escape sequences (arrow keys and similar) are ignored.
