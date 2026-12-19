# Admin TOTP Phase 2: Enforce the Code at Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a current, unused 6-digit TOTP code, alongside email and password, for every admin login.

**Usable result:** `/admin/login` has an "Authentication code" field. Sign-in succeeds only with the right email, password and a code from the owner's app that has not been used before. Every failure shows `"Email, password or code is incorrect."` and counts toward the existing throttle. With `ADMIN_TOTP_SECRET` unset, empty or malformed, every login is refused and the server logs why. `.env.example`, `compose.yaml`, README and `docs/operations.md` describe setup, replacing the authenticator, and troubleshooting.

**Architecture:** A one-row replay table claimed with a single conditional upsert (works on libsql and D1) in its own module `auth/totp-replay.ts`, and a third check inside the existing `attemptLogin`. `auth/totp.ts` stays pure (no DB imports), because `pnpm admin:totp` runs it directly under Node. The secret comes from the `ADMIN_TOTP_SECRET` env var (`astro:env` server secret).

**Tech Stack:** Astro 7 actions, `astro:env`, Drizzle (libsql now, D1 later), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-totp-design.md` (Configuration, Login, Code verification, Docs and config, Consequences)

**Phase index:** `docs/superpowers/plans/2026-12-18-admin-totp-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-18-admin-totp.md`, Tasks 2 and 3, and Task 4 step 5 except the README Scripts row (done in Phase 1). The parent wins on conflict.

**Branch:** `20261219-admin-totp-phase-2-login` (already created from `master` at `0a338b3`, Phase 1 merged). One phase, one PR.

**Depends on (Phase 1, merged, verified present):** `src/lib/server/auth/totp.ts` (`parseTotpSecret`, `matchTotpStep`, `totpCode`, `totpStep`, `encodeBase32`), `pnpm admin:totp`, README Scripts row.

## Global Constraints

- Unset, empty or malformed `ADMIN_TOTP_SECRET` refuses every login and logs `console.error` naming the variable and `pnpm admin:totp`. All three cases log, not only malformed.
- One failure message for every failure kind: `"Email, password or code is incorrect."`
- Request path uses Web-standard APIs only (Biome `noNodejsModules` / `noProcessGlobal` in `src/**`). No new runtime dependency.
- `src/lib/server/auth/totp.ts` must not import the DB, schema or drizzle: `scripts/admin-totp.ts` loads it with plain `node` (type stripping, no extensionless resolution). `test/scripts/admin-totp.test.ts` guards this.
- Replay state is written by one statement (no interactive transaction), so it works on D1.
- Migrations only via `pnpm db:generate --name <change>`; never hand-edit generated files.

## Review Focus

- Code typed with spaces (`123 456`) or pasted with a trailing newline → accepted (strip all whitespace). Test in Task 2.
- Same valid code submitted twice in a row (double-click, back button) → second is refused, and the refusal counts toward the throttle like any failure. Test in Task 2.
- Two logins inside one 30 s window in e2e → every e2e login path (the `login()` helper and the raw re-login request in `admin-auth.spec.ts`) clears `admin_totp_state` first. Handled in Task 2.
- Code from an older step after a newer one was accepted → refused. Test in Task 1.
- Upgrading the LAN box without setting `ADMIN_TOTP_SECRET` → login refused with a log line that says what to do. Test in Task 2, documented in Task 3.

---

### Task 1: Replay state (table, migration, claim)

Parent Task 2, except the claim lives in `auth/totp-replay.ts` instead of `auth/totp.ts` (see Global Constraints).

**Files:**
- Modify: `src/lib/server/db/schema.ts` (Auth section, after `loginAttempts`)
- Create: `drizzle/<timestamp>_admin_totp_state.sql` (+ `drizzle/meta` snapshot and `_journal.json`) via `pnpm db:generate --name admin_totp_state`
- Create: `src/lib/server/auth/totp-replay.ts`
- Test: `test/auth/totp-replay.test.ts`

**Interfaces:**
- Consumes: `Db` from `../db/client`, `adminTotpState` from `../db/schema`.
- Produces:
  - table `adminTotpState` / `admin_totp_state`: `id: integer().primaryKey()` (always 1, no autoincrement), `lastStep: integer().notNull()`.
  - `claimTotpStep(db: Db, step: number): Promise<boolean>`: true only if `step` is greater than the stored step (or no row exists); then stores it.

- [ ] **Step 1: Write the failing tests** (`beforeEach`: `db = await createTestDb()` from `test/helpers/db.ts`)

```ts
test("claimTotpStep accepts a newer step once and refuses the same or an older one", async () => {
  expect(await claimTotpStep(db, 100)).toBe(true);
  expect(await claimTotpStep(db, 100)).toBe(false);
  expect(await claimTotpStep(db, 99)).toBe(false);
  expect(await claimTotpStep(db, 101)).toBe(true);
  expect(await db.select().from(adminTotpState)).toEqual([{ id: 1, lastStep: 101 }]);
});
test("two concurrent claims of one step: exactly one wins", async () => {
  const results = await Promise.all([claimTotpStep(db, 200), claimTotpStep(db, 200)]);
  expect(results.filter(Boolean)).toHaveLength(1);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/auth/totp-replay.test.ts`. Expected: FAIL (module missing).

- [ ] **Step 3: Add the table, generate the migration, implement `claimTotpStep`**

Table in `schema.ts` next to `loginAttempts` (comment: singleton row, last accepted TOTP step). Run `pnpm db:generate --name admin_totp_state` and commit the generated SQL and meta as-is.

`totp-replay.ts`, one statement (verified on libsql: emits `insert … on conflict ("id") do update set "last_step" = ? where "last_step" < ? returning "id"`):

```ts
const rows = await db
  .insert(adminTotpState)
  .values({ id: 1, lastStep: step })
  .onConflictDoUpdate({
    target: adminTotpState.id,
    set: { lastStep: step },
    setWhere: lt(adminTotpState.lastStep, step),
  })
  .returning({ id: adminTotpState.id });
return rows.length === 1;
```

- [ ] **Step 4: Run** `pnpm vitest run test/auth test/scripts && pnpm typecheck`. Expected: PASS (`test/scripts/admin-totp.test.ts` proves `totp.ts` still runs under plain `node`).

- [ ] **Step 5: Commit** `git commit -m "feat(auth): TOTP replay state"` (schema, `drizzle/`, `totp-replay.ts`, test).

---

### Task 2: Require the code at login

Parent Task 3, with the logging, existing-test and e2e details below.

**Files:**
- Modify: `astro.config.mjs` (env schema: `ADMIN_TOTP_SECRET: envField.string({ context: "server", access: "secret", optional: true })`)
- Modify: `src/lib/server/auth/login.ts`, `src/actions/auth.ts`, `src/pages/admin/login.astro`
- Modify: `test/auth/login.test.ts`
- Modify: `e2e/fixtures.ts`, `playwright.config.ts`, `e2e/admin-auth.spec.ts`, `test/auth/e2e-fixture.test.ts`

**Interfaces:**
- Consumes: `parseTotpSecret`, `matchTotpStep`, `totpCode`, `totpStep`, `encodeBase32` (Phase 1), `claimTotpStep` (Task 1).
- Produces:
  - `LoginDeps.adminTotpSecret: string | undefined`
  - `attemptLogin` input gains `code: string`
  - `LOGIN_FAILED = "Email, password or code is incorrect."`
  - e2e: `ADMIN_TOTP_SECRET` (committed test-only Base32 constant) and `currentCode(): Promise<string>` in `e2e/fixtures.ts`.

- [ ] **Step 1: Write the failing unit tests in `test/auth/login.test.ts`**

Setup: `const SECRET_B32 = encodeBase32(new TextEncoder().encode("login-test-secret-20"))` (20 bytes); `codeAt(now)` = `totpCode(parseTotpSecret(SECRET_B32)!, totpStep(now))`. In `beforeEach`, `deps` gains `adminTotpSecret: SECRET_B32` and `code = await codeAt(T0)`. `input(email, password, c = code)` returns `{ email, password, code: c, ipHash: "ip-a" }`. Every existing test then passes a code through `input()` without other changes, except as noted.

New tests:

```ts
test("the right email, password and code create a session", ...)            // ok, attempts cleared
test("a code with spaces or a trailing newline is accepted", ...)             // ` ${code.slice(0,3)} ${code.slice(3)}\n`
test("a wrong code gives the generic error and counts as a failure", ...)     // a 6-digit code not equal to codeAt(T0 ±30 s): LOGIN_FAILED, 1 login_attempts row, no session
test("the same code twice: the second login is refused and counted", ...)     // ok, then LOGIN_FAILED; 1 attempts row; 1 session
test("login is refused and logged when ADMIN_TOTP_SECRET is unset, empty or malformed", ...)
  // for undefined, "", "not base32!": LOGIN_FAILED, no session, and console.error called with
  // expect.stringContaining("ADMIN_TOTP_SECRET") and expect.stringContaining("pnpm admin:totp")
test("five wrong codes block the address", ...)                               // 6th attempt with the right code → LOGIN_BLOCKED
```

Existing tests to change:
- "signing in again replaces the session the browser already had": the second login uses `{ ...deps, now: new Date(T0.getTime() + 30_000) }` with `await codeAt(thatDate)` (the T0 code is already spent), and `validateSession` is checked at that later time.
- "a malformed password hash is logged…": keep; the TOTP log may also fire, so keep the `stringContaining("ADMIN_PASSWORD_HASH is malformed")` matcher (no exact-call-count assertion).
- No literal message text in `login.test.ts` today; assertions already use `LOGIN_FAILED`.

- [ ] **Step 2: Run** `pnpm vitest run test/auth/login.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**

- `login.ts`:
  - `LOGIN_FAILED = "Email, password or code is incorrect."`
  - After claiming the attempt: `const totpSecret = parseTotpSecret(deps.adminTotpSecret)`; if null → `console.error("ADMIN_TOTP_SECRET is unset or malformed; generate one with `pnpm admin:totp`.")`. Logs for unset, empty and malformed alike (spec Configuration). `parseTotpSecret("")` is already null.
  - `emailMatches` also requires `totpSecret` (so an unset secret still runs the dummy hash, as for the other `ADMIN_*` values).
  - After the password matches: `const step = await matchTotpStep(totpSecret, input.code.replace(/\s+/g, ""), now)`; fail with `LOGIN_FAILED` unless `step !== null && (await claimTotpStep(db, step))`. Only then clear failures, delete `previousToken` and create the session.
- `auth.ts`: schema gains `code: z.string().trim().min(1, "Enter the code from your authenticator app.")`; import `ADMIN_TOTP_SECRET` from `astro:env/server` and pass `adminTotpSecret: ADMIN_TOTP_SECRET`. `parsed.data` already spreads `code` into the input. `values` stay `{ email, next }`, so the code is never echoed back.
- `login.astro`: third `<label class="grid gap-1">` after Password: text "Authentication code", `<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="\s*(\d\s*){6}" maxlength="12" required class="rounded border border-neutral-400 p-2">` with no `value`, and `{failed?.errors.code && <span class="text-sm text-red-700">{failed.errors.code}</span>}`.

- [ ] **Step 4: Run** `pnpm vitest run test/auth`. Expected: PASS.

- [ ] **Step 5: Update e2e**

- `e2e/fixtures.ts`:
  - `export const ADMIN_TOTP_SECRET = "<32 Base32 chars>"`, generated once from 20 random bytes (`pnpm --silent admin:totp | head -1`), comment "test-only, committed on purpose".
  - `export async function currentCode()`: `totpCode(parseTotpSecret(ADMIN_TOTP_SECRET)!, totpStep(new Date()))`, importing from `../src/lib/server/auth/totp` (Playwright and Vitest both resolve it; `playwright.config.ts` imports this file too).
  - `resetAuthState()` also runs `delete from admin_totp_state`.
  - `login()` runs `sql("delete from admin_totp_state")` before `page.goto` (so back-to-back logins in one 30 s window work) and fills `getByLabel("Authentication code")` with `await currentCode()`.
- `playwright.config.ts`: import `ADMIN_TOTP_SECRET` and add it to `webServer.env`.
- `e2e/admin-auth.spec.ts`:
  - "wrong credentials show one generic error and keep the email" and "five failures block even the right password": fill "Authentication code" on every submit (`"000000"` for the wrong-credential submits; the browser blocks submission without a pattern-valid code). Expected alert text becomes `"Email, password or code is incorrect."`. Also assert the code field is empty after the failure.
  - "signing in again while signed in replaces the old session": run `sql("delete from admin_totp_state")` before the raw POST and add `code: await currentCode()` to its form.
  - New test "the right password with a wrong code is refused": email `ADMIN_EMAIL`, password `ADMIN_PASSWORD`, a code that differs from `currentCode()` (e.g. flip its last digit: `String((Number(c.at(-1)) + 5) % 10)`). Expect the generic alert, the URL still `/admin/login`, and no `admin_sessions` row.
  - Leave the raw `/_actions/auth.login` probe with `{ email: "", password: "" }` as is (it only checks "not 401").
- `test/auth/e2e-fixture.test.ts`: assert `parseTotpSecret(ADMIN_TOTP_SECRET)` has length 20.
- Other specs (`admin-cms`, `admin-records`, `contact`, `release-polish`) use only `login()` / `resetAuthState()` and need no change.

- [ ] **Step 6: Verify** `pnpm check && pnpm e2e:docker` (macOS). Expected: all pass.

- [ ] **Step 7: Commit** `git commit -m "feat(auth): require a TOTP code at admin login"`

---

### Task 3: Config and docs

Parent Task 4 step 5, without the README Scripts row (Phase 1).

**Files:**
- Modify: `.env.example`, `compose.yaml`, `README.md`, `docs/operations.md`

- [ ] **Step 1: Config**

- `.env.example`: in the owner-login block, change "Login is refused while either is unset" to cover all three values; add `# ADMIN_TOTP_SECRET=` with a line: generate with `pnpm admin:totp` and scan the QR code; login is refused while it is unset.
- `compose.yaml`: `ADMIN_TOTP_SECRET: ${ADMIN_TOTP_SECRET:-}` after `ADMIN_PASSWORD_HASH`; add `ADMIN_TOTP_SECRET` to the Setup comment's variable list.

- [ ] **Step 2: Docs**

- `README.md`: Configuration table row `ADMIN_TOTP_SECRET` (unset; output of `pnpm admin:totp`; login is refused while unset or malformed); Owner login section adds `pnpm --silent admin:totp` (scan the QR, put the secret in `.env`); the "What works today" `/admin/login` bullet mentions the authenticator code and one-time use.
- `docs/operations.md`:
  - First install: step 2 lists `ADMIN_TOTP_SECRET`; step 3 also runs `docker run --rm -it -e ADMIN_EMAIL=you@example.com portfolio-tools pnpm --silent admin:totp`, scan the QR, paste the secret into `.env`.
  - New section "Replace the authenticator (lost phone)" after "Rotate the admin password": run the same command, replace `ADMIN_TOTP_SECRET`, `docker compose up -d`, scan the new QR; the old app's codes stop working. Ending existing sessions: same command as in "Rotate the admin password".
  - Deploy an update: note that the first update with TOTP refuses every login until `ADMIN_TOTP_SECRET` is set (spec Consequences).
  - Troubleshooting: "**Login always fails with the right password.**" → `docker compose logs app | grep ADMIN_TOTP_SECRET` (unset or malformed); otherwise check the box's clock (NTP, `timedatectl`), since codes are valid for about ±30 s; and a code works once, so wait for the next one after a failed retry.

- [ ] **Step 3: Verify** `pnpm check && bash scripts/image-smoke.sh`. Expected: PASS (the image boots, applies every migration including `admin_totp_state`, and `/admin/login` answers 200).

- [ ] **Step 4: Commit** `git commit -m "docs(auth): ADMIN_TOTP_SECRET setup and runbook"`
