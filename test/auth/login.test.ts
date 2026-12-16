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
  const second = await attemptLogin(deps, {
    ...input("owner@example.com", PASSWORD),
    previousToken: first.token,
  });
  expect(second.ok).toBe(true);
  expect(await validateSession(db, first.token, T0)).toBeNull();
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
