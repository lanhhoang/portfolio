# Admin TOTP Phase 1: Secret and Enrollment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the owner a way to generate a TOTP secret and enroll an authenticator app, backed by an RFC 6238 module that Phase 2 will use at login.

**Usable result:** `pnpm admin:totp` prints a 160-bit Base32 secret, a matching `otpauth://` URI and a terminal QR code; the owner scans it and keeps the secret for `ADMIN_TOTP_SECRET`. Admin login is unchanged in this phase.

**Architecture:** A pure Web Crypto TOTP module (`src/lib/server/auth/totp.ts`) with no database or request-path use yet, plus a Node CLI script in `scripts/` like `admin-hash.ts`.

**Tech Stack:** Web Crypto (HMAC-SHA1), Vitest, `uqr` (dev-only, terminal QR), Node 24 type stripping for the script.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-totp-design.md` (Setup, Code verification)

**Phase index:** `docs/superpowers/plans/2026-12-18-admin-totp-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-18-admin-totp.md`, Task 1 and Task 4 steps 1–4 plus the README Scripts row. The parent wins on conflict.

**Branch:** `YYYYMMDD-admin-totp-phase-1-setup` (`date +%Y%m%d` at creation), from `master`. One phase, one PR.

## Global Constraints

- RFC 6238: HMAC-SHA1, 6 digits, period 30 s, T0 = 0, accept steps `now-1`, `now`, `now+1`.
- Secret: Base32 (RFC 4648 alphabet, case-insensitive, spaces and `=` ignored), at least 16 decoded bytes; generated secrets are 20 bytes (160 bits).
- `totp.ts` uses Web-standard APIs only (Biome `noProcessGlobal` / `node:` rule in `src/**`). No new runtime dependency; `uqr` is a devDependency.
- `totp.ts` imports siblings with the `.ts` extension (`../crypto.ts`), as `password.ts` does, because `scripts/admin-totp.ts` runs it directly under Node.

## Review Focus

- Secret pasted in lowercase or with spaces/`=` padding (as some apps display it) → accepted. Test in Task 1.
- Script run with no `ADMIN_EMAIL` in the env → account label `admin`, still a valid URI. Test in Task 2.

---

### Task 1: TOTP core (Base32 + code generation and matching)

Parent Task 1, unchanged.

**Files:**
- Create: `src/lib/server/auth/totp.ts`
- Test: `test/auth/totp.test.ts`

**Interfaces:**
- Produces:
  - `TOTP_PERIOD_SECONDS = 30`, `TOTP_DIGITS = 6`
  - `encodeBase32(bytes: Uint8Array): string` (upper case, no padding)
  - `parseTotpSecret(value: string | undefined): Uint8Array | null` (null when unset, empty, invalid Base32, or < 16 bytes)
  - `totpStep(now: Date): number` (`Math.floor(now.getTime() / 1000 / 30)`)
  - `totpCode(secret: Uint8Array, step: number, digits?: number): Promise<string>` (zero-padded)
  - `matchTotpStep(secret: Uint8Array, code: string, now: Date): Promise<number | null>` (the matched step among now-1, now, now+1, else null; `code` must be exactly 6 ASCII digits, else null)

- [ ] **Step 1: Write the failing tests**

```ts
const RFC_SECRET = new TextEncoder().encode("12345678901234567890");
test("totpCode matches the RFC 6238 SHA-1 vectors", async () => {
  for (const [seconds, code] of [
    [59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"],
    [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"],
  ] as const) {
    expect(await totpCode(RFC_SECRET, totpStep(new Date(seconds * 1000)), 8)).toBe(code);
  }
  expect(await totpCode(RFC_SECRET, totpStep(new Date(59_000)))).toBe("287082");
});
test("matchTotpStep accepts ±1 step and rejects ±2", ...)       // returns step for -1/0/+1, null for -2/+2
test("matchTotpStep rejects non-6-digit input", ...)            // "", "12345", "1234567", "12a456" → null
test("parseTotpSecret round-trips encodeBase32 and tolerates case, spaces and padding", ...)
  // parseTotpSecret(encodeBase32(RFC_SECRET).toLowerCase().replace(/(.{4})/g, "$1 ") + "====") equals RFC_SECRET
test("parseTotpSecret rejects unset, empty, invalid and short secrets", ...)
  // undefined, "", "   ", "not base32!", "0189" (0/1/8/9 not in alphabet), encodeBase32(15 bytes) → null
```

- [ ] **Step 2: Run** `pnpm vitest run test/auth/totp.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/server/auth/totp.ts`**

`totpCode`: HMAC-SHA1 via `crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"])` over the step as an 8-byte big-endian counter (use `DataView.setBigUint64`), then RFC 4226 dynamic truncation (`offset = mac[19] & 0x0f`, 31-bit int, `% 10 ** digits`, `padStart`). `matchTotpStep` compares with `timingSafeEqual` from `../crypto.ts` on the encoded strings and checks all three steps (no early exit).

- [ ] **Step 4: Run** `pnpm vitest run test/auth/totp.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "feat(auth): RFC 6238 TOTP with Web Crypto"`

---

### Task 2: `pnpm admin:totp`

Parent Task 4 steps 1–4, plus the README Scripts row from step 5. The rest of parent Task 4 step 5 (`.env.example`, `compose.yaml`, Configuration table, Owner login, operations runbook) is Phase 2, because those describe enforcement that does not exist yet.

**Files:**
- Create: `scripts/admin-totp.ts`
- Modify: `package.json` (script `"admin:totp": "node scripts/admin-totp.ts"`, devDependency `uqr`)
- Test: `test/scripts/admin-totp.test.ts`
- Modify: `README.md` (Scripts table row only)

**Interfaces:**
- Consumes: `encodeBase32`, `parseTotpSecret` (Task 1).
- Produces: `otpauthUri(secret: string, account: string): string` exported from `scripts/admin-totp.ts` (main runs only when executed directly, e.g. `import.meta.main` or an `argv[1]` check, matching what Node 24 supports).

- [ ] **Step 1: Write the failing test**

```ts
test("otpauthUri has the issuer, account and parameters", () => {
  expect(otpauthUri("JBSWY3DPEHPK3PXP", "owner@example.com")).toBe(
    "otpauth://totp/Portfolio:owner%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Portfolio&algorithm=SHA1&digits=6&period=30",
  );
});
test("the script prints a secret that parses as 20 bytes and a matching URI", ...)
  // spawn `node scripts/admin-totp.ts` with ADMIN_EMAIL set; stdout's first line is the secret
  // (parseTotpSecret → 20 bytes); output contains otpauthUri(secret, ADMIN_EMAIL)
test("without ADMIN_EMAIL the account is admin", ...)
  // spawn with ADMIN_EMAIL removed from env; output contains otpauthUri(secret, "admin")
```

- [ ] **Step 2: Run** `pnpm vitest run test/scripts/admin-totp.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `pnpm add -D uqr`; the script writes to stdout: line 1 the secret, then the URI, then `renderUnicodeCompact(uri)` from `uqr`. Account is `ADMIN_EMAIL` from the env, else `"admin"`. A closing stderr hint: `Set ADMIN_TOTP_SECRET=<secret> and scan the QR code with your authenticator app.`

- [ ] **Step 4: Run** `pnpm vitest run test/scripts/admin-totp.test.ts`. Expected: PASS.

- [ ] **Step 5: README** Scripts table row: `pnpm admin:totp` | Prints a new `ADMIN_TOTP_SECRET` value, its `otpauth://` URI and a QR code to scan.

- [ ] **Step 6: Verify** `pnpm check`. Expected: PASS. Run `pnpm admin:totp` once by hand and scan the QR with an authenticator app; it adds an entry named `Portfolio`.

- [ ] **Step 7: Commit** `git commit -m "feat(auth): admin:totp script"`
