import type { APIContext, MiddlewareNext } from "astro";
import { beforeEach, expect, test, vi } from "vitest";
import { validateSession } from "../src/lib/server/auth/session";
import { onRequest } from "../src/middleware";

vi.mock("../src/lib/server/context", () => ({ getDb: () => ({}) }));
vi.mock("../src/lib/server/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/server/auth/session")>()),
  validateSession: vi.fn(),
}));
const lookup = vi.mocked(validateSession);
beforeEach(() => {
  lookup.mockReset();
});

interface FakeOptions {
  locale?: string;
  method?: string;
  path?: string;
  routePattern?: string;
  token?: string;
}
function context({
  locale,
  method = "GET",
  path = "/",
  routePattern = "/",
  token,
}: FakeOptions = {}): APIContext {
  const url = new URL(path, "http://localhost:4321");
  return {
    params: { locale },
    locals: {},
    url,
    request: new Request(url, { method }),
    routePattern,
    cookies: {
      get: () => (token === undefined ? undefined : { value: token }),
      set: vi.fn(),
      delete: vi.fn(),
    },
    redirect: (location: string, status = 302) =>
      new Response(null, { status, headers: { location } }),
  } as unknown as APIContext;
}

const ok: MiddlewareNext = async () => new Response("page");

test("middleware 404s unknown locales without rendering the page", async () => {
  let rendered = false;
  const response = await onRequest(
    context({ locale: "zz", path: "/zz", routePattern: "/[locale]" }),
    async () => {
      rendered = true;
      return new Response("page");
    },
  );
  expect((response as Response).status).toBe(404);
  expect(rendered).toBe(false);
});

test("middleware saves a valid locale in a year-long cookie", async () => {
  const ctx = context({ locale: "fr", path: "/fr", routePattern: "/[locale]" });
  const response = (await onRequest(ctx, ok)) as Response;
  expect(ctx.locals.locale).toBe("fr");
  expect(response.headers.get("set-cookie")).toBe(
    "locale=fr; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test("middleware leaves non-locale routes and failed responses without a cookie", async () => {
  const plain = context({ path: "/healthz", routePattern: "/healthz" });
  const response = (await onRequest(plain, ok)) as Response;
  expect(plain.locals.locale).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();

  const missing = (await onRequest(
    context({ locale: "vi", path: "/vi/x", routePattern: "/[locale]/x" }),
    async () => new Response(null, { status: 404 }),
  )) as Response;
  expect(missing.headers.get("set-cookie")).toBeNull();
});

test("every response carries the security headers", async () => {
  for (const response of [
    (await onRequest(context({ path: "/healthz", routePattern: "/healthz" }), ok)) as Response,
    (await onRequest(context({ locale: "zz", path: "/zz" }), ok)) as Response,
    (await onRequest(context({ path: "/admin", routePattern: "/admin" }), ok)) as Response,
    (await onRequest(
      context({
        path: "/_actions/admin.posts.remove",
        method: "POST",
        routePattern: "/_actions/[...path]",
      }),
      ok,
    )) as Response,
  ]) {
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  }
});

test("admin responses are never cached, public ones are left alone", async () => {
  const admin = (await onRequest(
    context({ path: "/admin/login", routePattern: "/admin/login" }),
    ok,
  )) as Response;
  expect(admin.headers.get("cache-control")).toBe("no-store");
  const guarded = (await onRequest(
    context({ path: "/admin", routePattern: "/admin" }),
    ok,
  )) as Response;
  expect(guarded.status).toBe(303);
  expect(guarded.headers.get("cache-control")).toBe("no-store");
  const publicPage = (await onRequest(
    context({ path: "/healthz", routePattern: "/healthz" }),
    ok,
  )) as Response;
  expect(publicPage.headers.get("cache-control")).toBeNull();
});

test("anonymous admin requests never reach the page or the action", async () => {
  let reached = 0;
  const spy: MiddlewareNext = async () => {
    reached++;
    return new Response("page");
  };
  const page = (await onRequest(
    context({ path: "/admin/posts?locale=fr", routePattern: "/admin/posts" }),
    spy,
  )) as Response;
  expect(page.status).toBe(303);
  expect(page.headers.get("location")).toBe("/admin/login?next=%2Fadmin%2Fposts%3Flocale%3Dfr");
  const form = (await onRequest(
    context({
      locale: "en",
      path: "/en?_action=admin.posts.remove",
      method: "POST",
      routePattern: "/[locale]",
    }),
    spy,
  )) as Response;
  expect(form.status).toBe(401);
  const rpc = (await onRequest(
    context({
      path: "/_actions/admin.posts.remove",
      method: "POST",
      routePattern: "/_actions/[...path]",
    }),
    spy,
  )) as Response;
  expect(rpc.status).toBe(401);
  expect(await rpc.json()).toMatchObject({ type: "AstroActionError", code: "UNAUTHORIZED" });
  expect(reached).toBe(0);
});

test("responses that carry the session cookie or an action are never cached", async () => {
  lookup.mockResolvedValue(null);
  const withCookie = (await onRequest(
    context({ path: "/healthz", routePattern: "/healthz", token: "stale" }),
    ok,
  )) as Response;
  expect(withCookie.headers.get("cache-control")).toBe("no-store");
  const rpc = (await onRequest(
    context({
      path: "/_actions/contact.send",
      method: "POST",
      routePattern: "/_actions/[...path]",
    }),
    ok,
  )) as Response;
  expect(rpc.headers.get("cache-control")).toBe("no-store");
});

test("a failed session lookup keeps public pages up but not admin pages", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    lookup.mockRejectedValue(new Error("database is locked"));
    const ctx = context({ path: "/healthz", routePattern: "/healthz", token: "t" });
    const page = (await onRequest(ctx, ok)) as Response;
    expect(page.status).toBe(200);
    expect(ctx.locals.adminSessionId).toBeNull();
    // The cookie may still be valid, so it is kept for the next request.
    expect(ctx.cookies.delete).not.toHaveBeenCalled();
    await expect(
      onRequest(context({ path: "/admin", routePattern: "/admin", token: "t" }), ok),
    ).rejects.toThrow("database is locked");
  } finally {
    log.mockRestore();
  }
});

test("a signed-in /media read keeps its immutable cache header and never touches the session", async () => {
  const immutable = "public, max-age=31536000, immutable";
  const ctx = context({
    path: `/media/${"a".repeat(32)}.png`,
    routePattern: "/media/[key]",
    token: "t",
  });
  const response = (await onRequest(
    ctx,
    async () => new Response("png", { headers: { "Cache-Control": immutable } }),
  )) as Response;
  expect(response.headers.get("cache-control")).toBe(immutable);
  expect(lookup).not.toHaveBeenCalled();
  expect(ctx.locals.adminSessionId).toBeNull();
  expect(ctx.cookies.set).not.toHaveBeenCalled();
  expect(ctx.cookies.delete).not.toHaveBeenCalled();
});

test("an admin action posted to a /media path without a session is still rejected", async () => {
  lookup.mockResolvedValue(null);
  let reached = 0;
  const response = (await onRequest(
    context({
      path: "/media/x?_action=admin.posts.remove",
      method: "POST",
      routePattern: "/media/[key]",
      token: "t",
    }),
    async () => {
      reached++;
      return new Response("png");
    },
  )) as Response;
  expect(response.status).toBe(401);
  expect(reached).toBe(0);
});
