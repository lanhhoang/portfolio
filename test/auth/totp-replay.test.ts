import { beforeEach, expect, test } from "vitest";
import { claimTotpStep } from "../../src/lib/server/auth/totp-replay";
import type { Db } from "../../src/lib/server/db/client";
import { adminTotpState } from "../../src/lib/server/db/schema";
import { createTestDb } from "../helpers/db";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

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
