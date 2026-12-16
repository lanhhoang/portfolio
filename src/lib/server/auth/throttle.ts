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

/**
 * Records the attempt before the password is checked, so parallel guesses cannot all pass a
 * check-then-record race. Returns false (and removes the row again, so a blocked attempt is not
 * counted) when this attempt is past LOGIN_MAX_FAILURES in the window. Ids order the attempts.
 */
export async function claimLoginAttempt(db: Db, ipHash: string, now: Date): Promise<boolean> {
  const [, inserted] = await db.batch([
    db
      .delete(loginAttempts)
      .where(and(eq(loginAttempts.ipHash, ipHash), lte(loginAttempts.createdAt, windowStart(now)))),
    db.insert(loginAttempts).values({ ipHash, createdAt: now }).returning({ id: loginAttempts.id }),
  ]);
  const id = inserted[0].id;
  const [row] = await db
    .select({ n: count() })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.ipHash, ipHash),
        gt(loginAttempts.createdAt, windowStart(now)),
        lte(loginAttempts.id, id),
      ),
    );
  if (row.n <= LOGIN_MAX_FAILURES) return true;
  await db.delete(loginAttempts).where(eq(loginAttempts.id, id));
  return false;
}

export async function clearLoginFailures(db: Db, ipHash: string): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.ipHash, ipHash));
}
