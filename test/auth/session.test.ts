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
