import { lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { adminTotpState } from "../db/schema";

/**
 * Claim a TOTP step so its code works once. True only if `step` is newer than
 * the last accepted step (or none exists); one statement, so it is safe on D1.
 */
export async function claimTotpStep(db: Db, step: number): Promise<boolean> {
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
}
