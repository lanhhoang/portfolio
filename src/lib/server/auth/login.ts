import type { Db } from "../db/client";
import { verifyPassword } from "./password";
import { createSession } from "./session";
import { claimLoginAttempt, clearLoginFailures } from "./throttle";

export const LOGIN_FAILED = "Email or password is incorrect.";
export const LOGIN_BLOCKED = "Too many attempts. Try again in 15 minutes.";
/** hashPassword("portfolio-dummy-password"); verified when the email is wrong or the env is unset so timing reveals nothing. */
export const DUMMY_HASH =
  "pbkdf2_sha256:100000:0aKw_bwbhCduYNeJb9jBUA:ceITevcgr67RW4lTwpPgjAU-DIp67Cieu12-M2os1Xk";

export interface LoginDeps {
  db: Db;
  now: Date;
  adminEmail: string | undefined;
  adminPasswordHash: string | undefined;
}
export type LoginOutcome =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; error: typeof LOGIN_FAILED | typeof LOGIN_BLOCKED };

export async function attemptLogin(
  deps: LoginDeps,
  input: { email: string; password: string; ipHash: string },
): Promise<LoginOutcome> {
  const { db, now } = deps;
  // The attempt row is written before hashing; a wrong password simply leaves it as the failure.
  if (!(await claimLoginAttempt(db, input.ipHash, now))) return { ok: false, error: LOGIN_BLOCKED };
  const adminEmail = deps.adminEmail?.trim().toLowerCase();
  const stored = deps.adminPasswordHash?.trim();
  const emailMatches =
    Boolean(adminEmail && stored) && input.email.trim().toLowerCase() === adminEmail;
  const passwordMatches = await verifyPassword(
    input.password,
    emailMatches && stored ? stored : DUMMY_HASH,
  );
  if (!emailMatches || !passwordMatches) return { ok: false, error: LOGIN_FAILED };
  await clearLoginFailures(db, input.ipHash);
  const session = await createSession(db, now);
  return { ok: true, ...session };
}

/**
 * Only admin pages other than login/logout on this site. Parsing with `URL` normalizes
 * backslashes, tabs and dot segments, and exposes absolute or protocol-relative targets
 * (`//evil.test`, `/\\evil.test`) as a foreign origin. Anything else gives "/admin".
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return "/admin";
  let url: URL;
  try {
    url = new URL(next, "http://admin.invalid");
  } catch {
    return "/admin";
  }
  if (url.origin !== "http://admin.invalid") return "/admin";
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/admin/login" || path === "/admin/logout") return "/admin";
  if (path === "/admin" || path.startsWith("/admin/")) return url.pathname + url.search;
  return "/admin";
}
