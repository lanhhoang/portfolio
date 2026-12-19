import type { Db } from "../db/client";
import { isPasswordHash, verifyPassword } from "./password";
import { createSession, deleteSession } from "./session";
import { claimLoginAttempt, clearLoginFailures } from "./throttle";
import { matchTotpStep, parseTotpSecret } from "./totp";
import { claimTotpStep } from "./totp-replay";

export const LOGIN_FAILED = "Email, password or code is incorrect.";
export const LOGIN_BLOCKED = "Too many attempts. Try again in 15 minutes.";
/** hashPassword("portfolio-dummy-password"); verified when the email is wrong or the env is unset so timing reveals nothing. */
export const DUMMY_HASH =
  "pbkdf2_sha256:100000:0aKw_bwbhCduYNeJb9jBUA:ceITevcgr67RW4lTwpPgjAU-DIp67Cieu12-M2os1Xk";

export interface LoginDeps {
  db: Db;
  now: Date;
  adminEmail: string | undefined;
  adminPasswordHash: string | undefined;
  adminTotpSecret: string | undefined;
}
export type LoginOutcome =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; error: typeof LOGIN_FAILED | typeof LOGIN_BLOCKED };

export async function attemptLogin(
  deps: LoginDeps,
  input: { email: string; password: string; code: string; ipHash: string; previousToken?: string },
): Promise<LoginOutcome> {
  const { db, now } = deps;
  // The attempt row is written before hashing; a wrong password simply leaves it as the failure.
  if (!(await claimLoginAttempt(db, input.ipHash, now))) return { ok: false, error: LOGIN_BLOCKED };
  const adminEmail = deps.adminEmail?.trim().toLowerCase();
  let stored = deps.adminPasswordHash?.trim();
  if (stored && !isPasswordHash(stored)) {
    // Treated as unset, so the dummy hash still runs and timing does not reveal the email.
    console.error("ADMIN_PASSWORD_HASH is malformed; generate a new one with `pnpm admin:hash`.");
    stored = undefined;
  }
  const totpSecret = parseTotpSecret(deps.adminTotpSecret);
  if (!totpSecret) {
    // Unset, empty and malformed alike: the owner must generate one before anyone can sign in.
    console.error("ADMIN_TOTP_SECRET is unset or malformed; generate one with `pnpm admin:totp`.");
  }
  const emailMatches =
    Boolean(adminEmail && stored && totpSecret) && input.email.trim().toLowerCase() === adminEmail;
  const passwordMatches = await verifyPassword(
    input.password,
    emailMatches && stored ? stored : DUMMY_HASH,
  );
  if (!emailMatches || !passwordMatches || !totpSecret) return { ok: false, error: LOGIN_FAILED };
  // A code works once: the step must be newer than the last accepted one.
  const step = await matchTotpStep(totpSecret, input.code.replace(/\s+/g, ""), now);
  if (step === null || !(await claimTotpStep(db, step))) return { ok: false, error: LOGIN_FAILED };
  await clearLoginFailures(db, input.ipHash);
  // Signing in again while signed in replaces the old session instead of leaving it alive.
  if (input.previousToken) await deleteSession(db, input.previousToken);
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
