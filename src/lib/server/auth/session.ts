import type { AstroCookieSetOptions } from "astro";
import { eq } from "drizzle-orm";
import { randomToken, sha256Hex } from "../crypto";
import type { Db } from "../db/client";
import { adminSessions } from "../db/schema";

export const SESSION_COOKIE = "portfolio_session";
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** expiresAt slides forward at most once per hour, so most requests do not write. */
export const SESSION_TOUCH_MS = 60 * 60 * 1000;

export async function createSession(
  db: Db,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.insert(adminSessions).values({
    tokenHash: await sha256Hex(token),
    createdAt: now,
    expiresAt,
    lastSeenAt: now,
  });
  return { token, expiresAt };
}

/** renewedUntil is set when this call slid the expiry; the caller re-sets the cookie then. */
export async function validateSession(
  db: Db,
  token: string | undefined,
  now: Date,
): Promise<{ id: number; renewedUntil: Date | null } | null> {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const [row] = await db.select().from(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
  if (!row) return null;
  if (row.expiresAt.getTime() <= now.getTime()) {
    await db.delete(adminSessions).where(eq(adminSessions.id, row.id));
    return null;
  }
  if (now.getTime() - row.lastSeenAt.getTime() < SESSION_TOUCH_MS) {
    return { id: row.id, renewedUntil: null };
  }
  const renewedUntil = new Date(now.getTime() + SESSION_TTL_MS);
  await db
    .update(adminSessions)
    .set({ lastSeenAt: now, expiresAt: renewedUntil })
    .where(eq(adminSessions.id, row.id));
  return { id: row.id, renewedUntil };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.tokenHash, await sha256Hex(token)));
}

/** Secure follows the request protocol: plain HTTP on the LAN, HTTPS later. */
export function sessionCookieOptions(url: URL, expiresAt: Date): AstroCookieSetOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: url.protocol === "https:",
    expires: expiresAt,
  };
}
