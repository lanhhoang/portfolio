import { type ActionAPIContext, ActionError } from "astro:actions";

export type GuardDecision = "allow" | "redirect-login" | "unauthorized";

export const LOGIN_PATH = "/admin/login";
const LOGOUT_PATH = "/admin/logout";

function isAdminPage(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === LOGIN_PATH || path === LOGOUT_PATH) return false;
  return path === "/admin" || path.startsWith("/admin/");
}

function isAdminAction(name: string | undefined): boolean {
  return name !== undefined && (name === "admin" || name.startsWith("admin."));
}

/** Pure: /admin/** except /admin/login and /admin/logout, and any action named admin.*, need a session. */
export function adminGuardDecision(a: {
  pathname: string;
  actionName: string | undefined;
  hasSession: boolean;
}): GuardDecision {
  if (a.hasSession) return "allow";
  if (isAdminPage(a.pathname)) return "redirect-login";
  if (isAdminAction(a.actionName)) return "unauthorized";
  return "allow";
}

/** Second line of defence inside every admin action handler. */
export function requireAdmin(context: ActionAPIContext): void {
  if (!context.locals.adminSessionId) {
    throw new ActionError({ code: "UNAUTHORIZED", message: "Sign in again to continue." });
  }
}
