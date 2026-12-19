# Admin TOTP Phase 2: Enforce the Code at Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a current, unused 6-digit TOTP code, alongside email and password, for every admin login.

**Usable result:** `/admin/login` has an "Authentication code" field. Sign-in succeeds only with the right email, password and a code from the owner's app that has not been used before. Every failure shows `"Email, password or code is incorrect."` and counts toward the existing throttle. With `ADMIN_TOTP_SECRET` unset or malformed, every login is refused and the server logs why. `.env.example`, `compose.yaml`, README and `docs/operations.md` describe setup, replacing the authenticator, and troubleshooting.

**Architecture:** A one-row replay table claimed with a single conditional upsert (works on libsql and D1), and a third check inside the existing `attemptLogin`. The secret comes from the `ADMIN_TOTP_SECRET` env var (`astro:env` server secret).

**Tech Stack:** Astro 7 actions, `astro:env`, Drizzle (libsql now, D1 later), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-totp-design.md` (Configuration, Login, Code verification, Docs and config, Consequences)

**Phase index:** `docs/superpowers/plans/2026-12-18-admin-totp-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-18-admin-totp.md`, Tasks 2 and 3, and Task 4 step 5 except the README Scripts row (done in Phase 1). The parent wins on conflict.

**Branch:** `YYYYMMDD-admin-totp-phase-2-login` (`date +%Y%m%d` at creation), from `master` after Phase 1 merged. One phase, one PR.

**Depends on (Phase 1, by contract name):** `src/lib/server/auth/totp.ts` (`parseTotpSecret`, `matchTotpStep`, `totpCode`, `totpStep`, `encodeBase32`), `pnpm admin:totp`.

## Global Constraints

- Unset, empty or malformed `ADMIN_TOTP_SECRET` refuses every login and logs `console.error` naming the variable and `pnpm admin:totp`.
- One failure message for every failure kind: `"Email, password or code is incorrect."`
- Request path uses Web-standard APIs only (Biome `noProcessGlobal` / `node:` rule in `src/**`). No new runtime dependency.
- Replay state is written by one statement (no interactive transaction), so it works on D1.
- Migrations only via `pnpm db:generate --name <change>`; never hand-edit generated files.

## Review Focus

- Code typed with spaces (`123 456`) or pasted with a trailing newline → accepted (strip all whitespace). Test in Task 2.
- Same valid code submitted twice in a row (double-click, back button) → second is refused, and the refusal counts toward the throttle like any failure. Test in Task 2.
- Two fast successive e2e logins in the same 30 s window → the e2e `login()` helper must not trip replay protection; it clears the replay row first. Handled in Task 2.
- Code from the previous window after a successful login in the current one (older step) → refused. Test in Task 1.
- Upgrading the LAN box without setting `ADMIN_TOTP_SECRET` → login refused with a log line that says what to do. Documented in Task 3.

---

### Task 1: Replay state (table, migration, claim)

Parent Task 2, unchanged.

**Files:**
- Modify: `src/lib/server/db/schema.ts`
- Create: `drizzle/<generated>_admin_totp_state.sql` (+ `drizzle/meta` updates) via `pnpm db:generate --name admin_totp_state`
- Modify: `src/lib/server/auth/totp.ts`
- Test: `test/auth/totp.test.ts`

**Interfaces:**
- Consumes: `Db` from `../db/client`.
- Produces:
  - table `adminTotpState` / `admin_totp_state`: `id integer primary key` (always 1), `lastStep integer not null`.
  - `claimTotpStep(db: Db, step: number): Promise<boolean>`: true only if `step` is greater than the stored step (or no row exists); then stores it.

- [ ] **Step 1: Write the failing tests** (use `createTestDb()` from `test/helpers/db.ts`)

```ts
test("claimTotpStep accepts a newer step once and refuses the same or an older one", async () => {
  expect(await claimTotpStep(db, 100)).toBe(true);
  expect(await claimTotpStep(db, 100)).toBe(false);
  expect(await claimTotpStep(db, 99)).toBe(false);
  expect(await claimTotpStep(db, 101)).toBe(true);
});
test("two concurrent claims of one step: exactly one wins", async () => {
  const results = await Promise.all([claimTotpStep(db, 200), claimTotpStep(db, 200)]);
  expect(results.filter(Boolean)).toHaveLength(1);
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/auth/totp.test.ts`. Expected: FAIL.

- [ ] **Step 3: Add the table to `schema.ts`, run `pnpm db:generate --name admin_totp_state`, implement `claimTotpStep`**

One statement: `db.insert(adminTotpState).values({ id: 1, lastStep: step }).onConflictDoUpdate({ target: adminTotpState.id, set: { lastStep: step }, setWhere: lt(adminTotpState.lastStep, step) }).returning({ id: adminTotpState.id })`; success is `rows.length === 1`.

- [ ] **Step 4: Run** `pnpm vitest run test/auth && pnpm typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "feat(auth): TOTP replay state"` (schema, `drizzle/`, totp, test).

---

### Task 2: Require the code at login

Parent Task 3, unchanged.

**Files:**
- Modify: `astro.config.mjs` (env schema: `ADMIN_TOTP_SECRET`, server, secret, optional)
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

`deps` gains `adminTotpSecret: SECRET_B32` (a fixed test secret); `input()` gains a `code` argument, computed with `totpCode(parseTotpSecret(SECRET_B32)!, totpStep(T0))`.

```ts
test("the right email, password and code create a session", ...)            // ok, attempts cleared
test("a code with spaces or a trailing newline is accepted", ...)             // " 123 456\n"-style form of the valid code
test("a wrong code gives the generic error and counts as a failure", ...)     // LOGIN_FAILED, 1 login_attempts row, no session
test("the same code twice: the second login is refused and counted", ...)     // ok, then LOGIN_FAILED; 1 attempts row
test("login is refused when ADMIN_TOTP_SECRET is unset, empty or malformed", ...)
  // undefined, "", "not base32!" → LOGIN_FAILED; console.error called mentioning "ADMIN_TOTP_SECRET" when set-but-malformed
test("five wrong codes block the address", ...)                               // 6th attempt → LOGIN_BLOCKED
```

Update existing assertions that expect the old message text to use `LOGIN_FAILED`.

- [ ] **Step 2: Run** `pnpm vitest run test/auth/login.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**

- `login.ts`: parse the secret like the password hash; malformed and set → `console.error("ADMIN_TOTP_SECRET is malformed; generate a new one with `pnpm admin:totp`.")` and treat as unset. Unset secret makes `emailMatches` false (dummy hash still runs, as today). After the password matches: `code = input.code.replace(/\s+/g, "")`, `step = await matchTotpStep(secret, code, now)`; fail unless `step !== null && await claimTotpStep(db, step)`. Only then clear failures and create the session.
- `auth.ts`: schema gains `code: z.string().trim().min(1, "Enter the code from your authenticator app.")`; pass `adminTotpSecret: ADMIN_TOTP_SECRET` and `code`.
- `login.astro`: third label "Authentication code", `name="code"`, `inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern="\s*(\d\s*){6}"`, `maxlength="12"`, `required`, error span like the others; field never re-filled after a failure.

- [ ] **Step 4: Run** `pnpm vitest run test/auth`. Expected: PASS.

- [ ] **Step 5: Update e2e**

- `e2e/fixtures.ts`: export `ADMIN_TOTP_SECRET` (20 random bytes, Base32, comment "test-only, committed on purpose") and `currentCode()`. `login()` runs `sql("delete from admin_totp_state")` before filling the form (so back-to-back logins inside one 30 s window work), and fills "Authentication code". `resetAuthState()` also clears `admin_totp_state`.
- `playwright.config.ts`: pass `ADMIN_TOTP_SECRET` to the web server env.
- `e2e/admin-auth.spec.ts`: hand-written logins fill the code field; expected alert text becomes `"Email, password or code is incorrect."`; add one test: valid email and password with code `"000000"` (or any code ≠ current) shows the alert and stays on `/admin/login`.
- `test/auth/e2e-fixture.test.ts`: assert `parseTotpSecret(ADMIN_TOTP_SECRET)` is non-null.

- [ ] **Step 6: Verify** `pnpm check && pnpm e2e:docker` (macOS). Expected: all pass.

- [ ] **Step 7: Commit** `git commit -m "feat(auth): require a TOTP code at admin login"`

---

### Task 3: Config and docs

Parent Task 4 step 5, without the README Scripts row (Phase 1).

**Files:**
- Modify: `.env.example`, `compose.yaml`, `README.md`, `docs/operations.md`

- [ ] **Step 1: Config**

- `.env.example`: `# ADMIN_TOTP_SECRET=` under the owner-login block, with a line on `pnpm admin:totp` and that login is refused while it is unset.
- `compose.yaml`: `ADMIN_TOTP_SECRET: ${ADMIN_TOTP_SECRET:-}`.

- [ ] **Step 2: Docs**

- `README.md`: Configuration table row; Owner login section adds the `admin:totp` step; the "What works today" login bullet mentions the code.
- `docs/operations.md`: first install step, "Replace the authenticator (lost phone)" section, troubleshooting entry "login always fails → check ADMIN_TOTP_SECRET and the box's clock (NTP)", and the note that upgrading the LAN box needs the variable before anyone can sign in. The tools-image command pattern from "Rotate the admin password" applies.

- [ ] **Step 3: Verify** `pnpm check && bash scripts/image-smoke.sh`. Expected: PASS (the image boots and `/admin/login` answers 200 with the new field).

- [ ] **Step 4: Commit** `git commit -m "docs(auth): ADMIN_TOTP_SECRET setup and runbook"`
