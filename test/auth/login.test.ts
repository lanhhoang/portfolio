import { beforeEach, expect, test, vi } from "vitest";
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
import { encodeBase32, parseTotpSecret, totpCode, totpStep } from "../../src/lib/server/auth/totp";
import type { Db } from "../../src/lib/server/db/client";
import { adminSessions, loginAttempts } from "../../src/lib/server/db/schema";
import { createTestDb, T0 } from "../helpers/db";

const PASSWORD = "correct horse battery staple";
const SECRET_B32 = encodeBase32(new TextEncoder().encode("login-test-secret-20"));
const SECRET = parseTotpSecret(SECRET_B32) as Uint8Array;
const codeAt = (now: Date) => totpCode(SECRET, totpStep(now));
let db: Db;
let deps: LoginDeps;
let code: string;
beforeEach(async () => {
  db = await createTestDb();
  deps = {
    db,
    now: T0,
    adminEmail: "owner@example.com",
    adminPasswordHash: await hashPassword(PASSWORD, 1_000),
    adminTotpSecret: SECRET_B32,
  };
  code = await codeAt(T0);
});
const input = (email: string, password: string, c = code) => ({
  email,
  password,
  code: c,
  ipHash: "ip-a",
});
/** A well-formed code that matches no step in the T0 ±30 s window (three valid codes, four candidates). */
async function wrongCode(): Promise<string> {
  const valid = await Promise.all(
    [-30_000, 0, 30_000].map((d) => codeAt(new Date(T0.getTime() + d))),
  );
  return ["000000", "111111", "222222", "333333"].find((c) => !valid.includes(c)) ?? "444444";
}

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

test("parallel guesses from one address cannot get past the failure limit", async () => {
  const guesses = Array.from({ length: 20 }, (_, i) =>
    attemptLogin(deps, input("owner@example.com", i === 19 ? PASSWORD : `nope ${i}`)),
  );
  const outcomes = await Promise.all(guesses);
  expect(outcomes.filter((o) => !o.ok && o.error === LOGIN_FAILED)).toHaveLength(5);
  expect(outcomes.filter((o) => o.ok)).toHaveLength(0);
  expect(await db.select().from(loginAttempts)).toHaveLength(5);
});

test("signing in again replaces the session the browser already had", async () => {
  const first = await attemptLogin(deps, input("owner@example.com", PASSWORD));
  if (!first.ok) throw new Error("first login failed");
  // The T0 code is spent; the next login uses the next window's code.
  const later = new Date(T0.getTime() + 30_000);
  const second = await attemptLogin(
    { ...deps, now: later },
    { ...input("owner@example.com", PASSWORD, await codeAt(later)), previousToken: first.token },
  );
  expect(second.ok).toBe(true);
  expect(await validateSession(db, first.token, later)).toBeNull();
  expect(await db.select().from(adminSessions)).toHaveLength(1);
});

test("a malformed password hash is logged and treated as unset", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const outcome = await attemptLogin(
      { ...deps, adminPasswordHash: "pbkdf2_sha256$100000$salt$hash" },
      input("owner@example.com", PASSWORD),
    );
    expect(outcome).toEqual({ ok: false, error: LOGIN_FAILED });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("ADMIN_PASSWORD_HASH is malformed"));
  } finally {
    log.mockRestore();
  }
});

test("the right email, password and code create a session", async () => {
  const outcome = await attemptLogin(deps, input("owner@example.com", PASSWORD));
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  expect(await validateSession(db, outcome.token, T0)).not.toBeNull();
  expect(await db.select().from(loginAttempts)).toHaveLength(0);
});

test("a code with spaces or a trailing newline is accepted", async () => {
  const typed = ` ${code.slice(0, 3)} ${code.slice(3)}\n`;
  const outcome = await attemptLogin(deps, input("owner@example.com", PASSWORD, typed));
  expect(outcome.ok).toBe(true);
});

test("a wrong code gives the generic error and counts as a failure", async () => {
  const outcome = await attemptLogin(deps, input("owner@example.com", PASSWORD, await wrongCode()));
  expect(outcome).toEqual({ ok: false, error: LOGIN_FAILED });
  expect(LOGIN_FAILED).toBe("Email, password or code is incorrect.");
  expect(await db.select().from(loginAttempts)).toHaveLength(1);
  expect(await db.select().from(adminSessions)).toHaveLength(0);
});

test("the same code twice: the second login is refused and counted", async () => {
  expect((await attemptLogin(deps, input("owner@example.com", PASSWORD))).ok).toBe(true);
  expect(await attemptLogin(deps, input("owner@example.com", PASSWORD))).toEqual({
    ok: false,
    error: LOGIN_FAILED,
  });
  expect(await db.select().from(loginAttempts)).toHaveLength(1);
  expect(await db.select().from(adminSessions)).toHaveLength(1);
});

test("login is refused and logged when ADMIN_TOTP_SECRET is unset, empty or malformed", async () => {
  for (const secret of [undefined, "", "not base32!"]) {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const outcome = await attemptLogin(
        { ...deps, adminTotpSecret: secret },
        input("owner@example.com", PASSWORD),
      );
      expect(outcome, String(secret)).toEqual({ ok: false, error: LOGIN_FAILED });
      expect(log).toHaveBeenCalledWith(expect.stringContaining("ADMIN_TOTP_SECRET"));
      expect(log).toHaveBeenCalledWith(expect.stringContaining("pnpm admin:totp"));
    } finally {
      log.mockRestore();
    }
  }
  expect(await db.select().from(adminSessions)).toHaveLength(0);
});

test("five wrong codes block the address", async () => {
  const bad = await wrongCode();
  for (let i = 0; i < 5; i++) await attemptLogin(deps, input("owner@example.com", PASSWORD, bad));
  expect(await attemptLogin(deps, input("owner@example.com", PASSWORD))).toEqual({
    ok: false,
    error: LOGIN_BLOCKED,
  });
});
