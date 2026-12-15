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
