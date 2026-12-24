import { ActionError, getActionContext } from "astro:actions";
import { defineMiddleware } from "astro:middleware";
import { isLocale, LANGUAGE_COOKIE, LOCALES, type Locale } from "./lib/i18n/locales";
import { routes } from "./lib/routes";
import { adminGuardDecision, LOGIN_PATH } from "./lib/server/auth/guard";
import { SESSION_COOKIE, sessionCookieOptions, validateSession } from "./lib/server/auth/session";
import { languageRedirect } from "./lib/server/content/language-redirect";
import { getOpeningSoon, getPublicLocales } from "./lib/server/content/site-settings";
import { getDb } from "./lib/server/context";
import { type OpeningSoonState, openingSoonDecision } from "./lib/server/opening-soon";
import { visitorLocale } from "./lib/server/visitor";

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Adds the security headers; copies the response first if its headers are immutable. */
function secure(response: Response, noStore: boolean): Response {
  let out = response;
  try {
    out.headers.set("X-Content-Type-Options", SECURITY_HEADERS["X-Content-Type-Options"]);
  } catch {
    out = new Response(response.body, response);
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  if (noStore) out.headers.set("Cache-Control", "no-store");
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

/** Public addresses that show nothing of the site, so they never need the opening-soon setting. */
function ignoresOpeningSoon(pathname: string): boolean {
  return (
    ["/", "/healthz", "/language", "/robots.txt"].includes(pathname) ||
    pathname.startsWith("/media/")
  );
}

/** Never throws, not even when the database cannot be opened: a failure must not look like "off". */
async function readOpeningSoon(): Promise<OpeningSoonState> {
  try {
    return (await getOpeningSoon(getDb())) ? "on" : "off";
  } catch (error) {
    console.error("Opening soon setting could not be read; public pages answer 503.", error);
    return "unreadable";
  }
}

const openingSoonReads = new WeakMap<Request, Promise<OpeningSoonState>>();
/** One read per request: Astro runs the middleware again, with the same request, to render the 404 page. */
function openingSoonState(request: Request): Promise<OpeningSoonState> {
  let read = openingSoonReads.get(request);
  if (!read) {
    read = readOpeningSoon();
    openingSoonReads.set(request, read);
  }
  return read;
}

/** Never throws: when the setting cannot be read, every language stays public. */
async function readPublicLocales(): Promise<readonly Locale[]> {
  try {
    return await getPublicLocales(getDb());
  } catch (error) {
    console.error("Public languages could not be read; all of them stay on.", error);
    return LOCALES;
  }
}

const publicLocalesReads = new WeakMap<Request, Promise<readonly Locale[]>>();
/** One read per request, for the same reason as `openingSoonState`. */
function publicLocales(request: Request): Promise<readonly Locale[]> {
  let read = publicLocalesReads.get(request);
  if (!read) {
    read = readPublicLocales();
    publicLocalesReads.set(request, read);
  }
  return read;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const param = context.params.locale;
  if (param !== undefined && !isLocale(param)) {
    return secure(new Response(null, { status: 404 }), isAdminPath(context.url.pathname));
  }
  context.locals.locale = param ?? null;
  context.locals.publicLocales = () => publicLocales(context.request);

  const actionContext = getActionContext(context);
  // Cacheable /media reads never touch the session: no DB lookup, no cookie renewal, no no-store.
  // An action (or any other method) still takes the normal path, so admin actions posted here fail closed.
  const mediaRead =
    (context.request.method === "GET" || context.request.method === "HEAD") &&
    context.url.pathname.startsWith("/media/") &&
    !actionContext.action;
  const token = mediaRead ? undefined : context.cookies.get(SESSION_COOKIE)?.value;
  // Admin paths, any action, and anything sent with or setting the session cookie stay out of caches.
  const noStore =
    isAdminPath(context.url.pathname) || token !== undefined || !!actionContext.action;
  const guard = (hasSession: boolean) =>
    adminGuardDecision({
      pathname: context.url.pathname,
      actionName: actionContext.action?.name,
      hasSession,
    });

  let session: Awaited<ReturnType<typeof validateSession>> = null;
  let lookupFailed = false;
  if (token) {
    try {
      session = await validateSession(getDb(), token, new Date());
    } catch (error) {
      // Public pages still render for a visitor holding the cookie; admin requests fail loudly.
      if (guard(false) !== "allow") throw error;
      console.error("Session lookup failed; continuing signed out.", error);
      lookupFailed = true;
    }
  }
  context.locals.adminSessionId = session?.id ?? null;
  if (token && !session && !lookupFailed) context.cookies.delete(SESSION_COOKIE, { path: "/" });
  if (token && session?.renewedUntil) {
    context.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(context.url, session.renewedUntil),
    );
  }

  const decision = guard(session !== null);
  if (decision === "redirect-login") {
    const back = context.url.pathname + context.url.search;
    return secure(context.redirect(`${LOGIN_PATH}?next=${encodeURIComponent(back)}`, 303), noStore);
  }
  if (decision === "unauthorized") {
    return secure(
      unauthorized(actionContext.action?.calledFrom === "rpc", actionContext.serializeActionResult),
      noStore,
    );
  }

  context.locals.openingSoon = false;
  context.locals.openingSoonReminder = null;
  const { pathname } = context.url;
  const { method } = context.request;
  if (isAdminPath(pathname)) {
    if (session) {
      const state = await openingSoonState(context.request);
      context.locals.openingSoonReminder = state === "off" ? null : state;
    }
  } else {
    const visitor = !session && (context.routePattern === "/404" || !ignoresOpeningSoon(pathname));
    const state = visitor ? await openingSoonState(context.request) : "off";
    const outcome = openingSoonDecision({ pathname, locale: context.locals.locale, state });
    if (outcome === "unavailable") {
      return secure(
        new Response("This site is temporarily unavailable. Please try again soon.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
        true,
      );
    }
    if (param !== undefined) {
      const enabled = await context.locals.publicLocales();
      const to = enabled.includes(param)
        ? param
        : visitorLocale(context.request, context.cookies.get(LANGUAGE_COOKIE)?.value, enabled);
      // Must stay before the article lookup: a closed site may not reveal an article's address.
      if (outcome === "home") return secure(context.redirect(routes.home(to), 302), true);
      // Posts still render, so a contact form that is already open can be sent.
      if (to !== param && (method === "GET" || method === "HEAD")) {
        const { slug } = context.params;
        const page = { url: context.url, slug, from: param, to, now: new Date() };
        return secure(context.redirect(await languageRedirect(getDb(), page), 302), true);
      }
    }
    context.locals.openingSoon = state !== "off";
  }

  return secure(await next(), noStore);
});
