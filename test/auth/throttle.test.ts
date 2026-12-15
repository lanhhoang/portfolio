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
