import { ActionError, getActionContext } from "astro:actions";
import { defineMiddleware } from "astro:middleware";
import { isLocale, LOCALE_COOKIE } from "./lib/i18n/locales";
import { adminGuardDecision, LOGIN_PATH } from "./lib/server/auth/guard";
import { SESSION_COOKIE, sessionCookieOptions, validateSession } from "./lib/server/auth/session";
import { getDb } from "./lib/server/context";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Adds the security headers; copies the response first if its headers are immutable. */
function secure(response: Response, pathname: string): Response {
  let out = response;
  try {
    out.headers.set("X-Content-Type-Options", SECURITY_HEADERS["X-Content-Type-Options"]);
  } catch {
    out = new Response(response.body, response);
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  if (isAdminPath(pathname)) out.headers.set("Cache-Control", "no-store");
  return out;
}

function unauthorized(
  rpc: boolean,
  serialize: ReturnType<typeof getActionContext>["serializeActionResult"],
): Response {
  if (!rpc) {
    return new Response("Sign in to continue.", {
      status: 401,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const result = serialize({
    data: undefined,
    error: new ActionError({ code: "UNAUTHORIZED", message: "Sign in to continue." }),
  });
  return new Response(result.type === "empty" ? null : result.body, {
    status: result.status,
    headers: result.type === "empty" ? {} : { "Content-Type": result.contentType },
  });
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export const onRequest = defineMiddleware(async (context, next) => {
  const param = context.params.locale;
  if (param !== undefined && !isLocale(param)) {
    return secure(new Response(null, { status: 404 }), context.url.pathname);
  }
  context.locals.locale = param ?? null;

  const token = context.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await validateSession(getDb(), token, new Date()) : null;
  context.locals.adminSessionId = session?.id ?? null;
  if (token && !session) context.cookies.delete(SESSION_COOKIE, { path: "/" });
  if (token && session?.renewedUntil) {
    context.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(context.url, session.renewedUntil),
    );
  }

  const actionContext = getActionContext(context);
  const decision = adminGuardDecision({
    pathname: context.url.pathname,
    actionName: actionContext.action?.name,
    hasSession: session !== null,
  });
  if (decision === "redirect-login") {
    const back = context.url.pathname + context.url.search;
    return secure(
      context.redirect(`${LOGIN_PATH}?next=${encodeURIComponent(back)}`, 303),
      context.url.pathname,
    );
  }
  if (decision === "unauthorized") {
    return secure(
      unauthorized(actionContext.action?.calledFrom === "rpc", actionContext.serializeActionResult),
      context.url.pathname,
    );
  }

  const response = await next();
  if (param !== undefined && response.ok) {
    response.headers.append(
      "set-cookie",
      `${LOCALE_COOKIE}=${param}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`,
    );
  }
  return secure(response, context.url.pathname);
});
