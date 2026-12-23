import type { APIContext, MiddlewareNext } from "astro";
import { beforeEach, expect, test, vi } from "vitest";
import { SESSION_COOKIE, validateSession } from "../src/lib/server/auth/session";
import { getPost } from "../src/lib/server/content/public";
import { getOpeningSoon, getPublicLocales } from "../src/lib/server/content/site-settings";
import { onRequest } from "../src/middleware";

const database = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("../src/lib/server/context", () => ({ getDb: database.open }));
vi.mock("../src/lib/server/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/server/auth/session")>()),
  validateSession: vi.fn(),
}));
vi.mock("../src/lib/server/content/site-settings", () => ({
  getOpeningSoon: vi.fn(),
  getPublicLocales: vi.fn(),
}));
vi.mock("../src/lib/server/content/public", () => ({ getPost: vi.fn(), getProject: vi.fn() }));
const findPost = vi.mocked(getPost);
const lookup = vi.mocked(validateSession);
const openingSoon = vi.mocked(getOpeningSoon);
const languages = vi.mocked(getPublicLocales);
beforeEach(() => {
  database.open.mockReset().mockReturnValue({});
  lookup.mockReset();
  findPost.mockReset().mockResolvedValue(null);
  openingSoon.mockReset().mockResolvedValue(false);
  languages.mockReset().mockResolvedValue(["en", "fr", "vi"]);
});

interface FakeOptions {
  locale?: string;
  method?: string;
  path?: string;
  routePattern?: string;
  token?: string;
  slug?: string;
  country?: string;
  saved?: string;
}
function context({
  locale,
  method = "GET",
  path = "/",
  routePattern = "/",
  token,
  slug,
  country,
  saved,
}: FakeOptions = {}): APIContext {
  const url = new URL(path, "http://localhost:4321");
  const cookies: Record<string, string | undefined> = { [SESSION_COOKIE]: token, language: saved };
  const headers: HeadersInit = country ? { "cf-ipcountry": country } : {};
  return {
    params: { locale, slug },
    locals: {},
    url,
    request: new Request(url, { method, headers }),
    routePattern,
    cookies: {
      get: (name: string) => {
        const value = cookies[name];
        return value === undefined ? undefined : { value };
      },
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

test("opening a page never saves a language", async () => {
  const page = context({ locale: "fr", path: "/fr", routePattern: "/[locale]" });
  const response = (await onRequest(page, ok)) as Response;
  expect(page.locals.locale).toBe("fr");
  expect(response.headers.get("set-cookie")).toBeNull();

  const plain = context({ path: "/healthz", routePattern: "/healthz" });
  await onRequest(plain, ok);
  expect(plain.locals.locale).toBeNull();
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

/** The spec's address table, for the pages a visitor may not see. */
const CLOSED = [
  ["/en/blog", "/[locale]/blog"],
  ["/en/blog/x", "/[locale]/blog/[slug]"],
  ["/en/about", "/[locale]/about"],
  ["/en/projects", "/[locale]/projects"],
  ["/en/resume", "/[locale]/resume"],
  ["/en/resume.pdf", "/[locale]/resume.pdf"],
] as const;
const OPEN = [
  ["/en", "/[locale]"],
  ["/en/contact", "/[locale]/contact"],
] as const;
const METHODS = ["GET", "HEAD", "POST"] as const;
const signedIn = () =>
  lookup.mockResolvedValue({ id: 7, renewedUntil: null } as unknown as Awaited<
    ReturnType<typeof validateSession>
  >);

/** Runs the middleware and counts how often the page behind it renders. */
async function run(ctx: APIContext) {
  let rendered = 0;
  const response = (await onRequest(ctx, async () => {
    rendered++;
    return new Response("page");
  })) as Response;
  return { response, rendered, locals: ctx.locals };
}

test("while the opening page is on, a visitor is sent home from every other page, by any method", async () => {
  openingSoon.mockResolvedValue(true);
  for (const method of METHODS) {
    for (const [path, routePattern] of [
      ...CLOSED,
      ["/en/blog?_action=contact.send", "/[locale]/blog"] as const,
    ]) {
      const { response, rendered } = await run(
        context({ locale: "en", path, method, routePattern }),
      );
      const label = `${method} ${path}`;
      expect(response.status, label).toBe(302);
      expect(response.headers.get("location"), label).toBe("/en");
      expect(response.headers.get("cache-control"), label).toBe("no-store");
      expect(response.headers.get("x-frame-options"), label).toBe("DENY");
      expect(rendered, label).toBe(0);
    }
  }
});

test("while the opening page is on, home, contact and the 404 page render in the opening state", async () => {
  openingSoon.mockResolvedValue(true);
  for (const method of METHODS) {
    for (const [path, routePattern] of OPEN) {
      const { response, rendered, locals } = await run(
        context({ locale: "en", path, method, routePattern }),
      );
      expect(response.status, path).toBe(200);
      expect(rendered, path).toBe(1);
      expect(locals.openingSoon, path).toBe(true);
    }
  }
  const missing = await run(context({ path: "/nope", routePattern: "/404" }));
  expect(missing.rendered).toBe(1);
  expect(missing.locals.openingSoon).toBe(true);
});

test("while the opening page is on, the signed-in owner gets the real site and a reminder in the admin", async () => {
  openingSoon.mockResolvedValue(true);
  signedIn();
  for (const method of METHODS) {
    for (const [path, routePattern] of [...OPEN, ...CLOSED]) {
      const { rendered, locals } = await run(
        context({ locale: "en", path, method, routePattern, token: "t" }),
      );
      expect(rendered, `${method} ${path}`).toBe(1);
      expect(locals.openingSoon, `${method} ${path}`).toBe(false);
    }
  }
  const admin = await run(context({ path: "/admin", routePattern: "/admin", token: "t" }));
  expect(admin.rendered).toBe(1);
  expect(admin.locals.openingSoonReminder).toBe("on");
  const preview = await run(
    context({
      locale: "fr",
      path: "/admin/preview/post/1/fr",
      routePattern: "/admin/preview/[type]/[id]/[locale]",
      token: "t",
    }),
  );
  expect(preview.rendered).toBe(1);
  expect(preview.locals.openingSoon).toBe(false);
});

test("an expired session, or one that cannot be checked, counts as a visitor", async () => {
  openingSoon.mockResolvedValue(true);
  lookup.mockResolvedValue(null);
  const blog = { locale: "en", path: "/en/blog", routePattern: "/[locale]/blog", token: "old" };
  const expired = await run(context(blog));
  expect(expired.response.status).toBe(302);
  expect(expired.rendered).toBe(0);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    lookup.mockRejectedValue(new Error("database is locked"));
    const unknown = await run(context(blog));
    expect(unknown.response.status).toBe(302);
    expect(unknown.rendered).toBe(0);
  } finally {
    log.mockRestore();
  }
});

test("a setting that cannot be read closes the public pages and keeps the admin open", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    openingSoon.mockRejectedValue(new Error("no such table: site_settings"));
    const page = await run(
      context({ locale: "en", path: "/en/about", routePattern: "/[locale]/about" }),
    );
    expect(page.response.status).toBe(503);
    expect(page.response.headers.get("cache-control")).toBe("no-store");
    expect(page.response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await page.response.text()).toBe(
      "This site is temporarily unavailable. Please try again soon.",
    );
    expect(page.rendered).toBe(0);
    expect(log).toHaveBeenCalledTimes(1);

    const missing = await run(context({ path: "/nope", routePattern: "/404" }));
    expect(missing.rendered).toBe(1);
    expect(missing.locals.openingSoon).toBe(true);

    signedIn();
    const admin = await run(context({ path: "/admin", routePattern: "/admin", token: "t" }));
    expect(admin.rendered).toBe(1);
    expect(admin.locals.openingSoonReminder).toBe("unreadable");
  } finally {
    log.mockRestore();
  }
});

test("a database that cannot be opened closes the public pages too", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    database.open.mockImplementation(() => {
      throw new Error("unable to open database file");
    });
    const page = await run(context({ locale: "en", path: "/en", routePattern: "/[locale]" }));
    expect(page.response.status).toBe(503);
    expect(page.response.headers.get("cache-control")).toBe("no-store");
    const missing = await run(context({ path: "/nope", routePattern: "/404" }));
    expect(missing.rendered).toBe(1);
    expect(missing.locals.openingSoon).toBe(true);
  } finally {
    log.mockRestore();
  }
});

test("the sitemap follows the setting, and the contact form's own submission always passes", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    openingSoon.mockResolvedValue(true);
    const sitemap = await run(context({ path: "/sitemap.xml", routePattern: "/sitemap.xml" }));
    expect(sitemap.rendered).toBe(1);
    expect(sitemap.locals.openingSoon).toBe(true);
    const send = await run(
      context({
        path: "/_actions/contact.send",
        method: "POST",
        routePattern: "/_actions/[...path]",
      }),
    );
    expect(send.rendered).toBe(1);
    openingSoon.mockRejectedValue(new Error("no such table: site_settings"));
    const closed = await run(context({ path: "/sitemap.xml", routePattern: "/sitemap.xml" }));
    expect(closed.response.status).toBe(503);
    expect(closed.rendered).toBe(0);
  } finally {
    log.mockRestore();
  }
});

test("requests that show neither the site nor the reminder never read the setting", async () => {
  for (const path of ["/media/x", "/healthz", "/language", "/robots.txt", "/", "/admin/login"]) {
    await run(context({ path, routePattern: path }));
    expect(openingSoon, path).not.toHaveBeenCalled();
  }
});

test("the 404 page of a missing file follows the setting too", async () => {
  openingSoon.mockResolvedValue(true);
  const { locals } = await run(context({ path: "/media/x", routePattern: "/404" }));
  expect(locals.openingSoon).toBe(true);
});

test("rendering the 404 page for the same request does not read the setting again", async () => {
  openingSoon.mockResolvedValue(true);
  const first = context({ path: "/nope", routePattern: "/404" });
  const second = context({ path: "/nope", routePattern: "/404" });
  (second as { request: Request }).request = first.request;
  await run(first);
  const { locals } = await run(second);
  expect(locals.openingSoon).toBe(true);
  expect(openingSoon).toHaveBeenCalledTimes(1);
});

test("the public languages are read once per request, also when its 404 page renders", async () => {
  languages.mockResolvedValue(["en", "vi"]);
  const first = context({ path: "/nope", routePattern: "/404" });
  const second = context({ path: "/nope", routePattern: "/404" });
  (second as { request: Request }).request = first.request;
  await run(first);
  await run(second);
  for (const ctx of [first, first, second]) {
    expect(await ctx.locals.publicLocales()).toEqual(["en", "vi"]);
  }
  expect(languages).toHaveBeenCalledTimes(1);
});

test("languages that cannot be read all stay public, and the failure is logged once", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const fail of [
      () => languages.mockRejectedValue(new Error("no such column: public_locales")),
      () =>
        database.open.mockImplementation(() => {
          throw new Error("unable to open database file");
        }),
    ]) {
      log.mockClear();
      fail();
      const ctx = context();
      await run(ctx);
      expect(await ctx.locals.publicLocales()).toEqual(["en", "fr", "vi"]);
      expect(await ctx.locals.publicLocales()).toEqual(["en", "fr", "vi"]);
      expect(log).toHaveBeenCalledTimes(1);
    }
  } finally {
    log.mockRestore();
  }
});

test("requests that need no language never read the public languages", async () => {
  for (const path of ["/media/x", "/healthz", "/language", "/robots.txt"]) {
    const { rendered } = await run(context({ path, routePattern: path }));
    expect(rendered, path).toBe(1);
  }
  expect(languages).not.toHaveBeenCalled();
});

const frenchAbout = {
  locale: "fr",
  path: "/fr/about",
  routePattern: "/[locale]/about",
  country: "VN",
};
const frenchPost = {
  locale: "fr",
  path: "/fr/blog/bonjour",
  routePattern: "/[locale]/blog/[slug]",
  slug: "bonjour",
  country: "VN",
};

test("a page of a turned-off language redirects to the visitor's public one, for the owner too", async () => {
  languages.mockResolvedValue(["en", "vi"]);
  signedIn();
  for (const extra of [{ method: "GET" }, { method: "HEAD" }, { token: "t" }]) {
    const { response, rendered } = await run(context({ ...frenchAbout, ...extra }));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/vi/about");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(rendered).toBe(0);
  }
  const clicked = await run(context({ ...frenchAbout, saved: "en" }));
  expect(clicked.response.headers.get("location")).toBe("/en/about");
});

test("an article of a turned-off language redirects to its own translation", async () => {
  languages.mockResolvedValue(["en", "vi"]);
  findPost.mockResolvedValue({
    alternates: [{ locale: "vi", slug: "xin-chao" }],
  } as Awaited<ReturnType<typeof getPost>>);
  const { response } = await run(context(frenchPost));
  expect(response.headers.get("location")).toBe("/vi/blog/xin-chao");
  expect(findPost.mock.calls[0]?.[1]).toMatchObject({ locale: "fr", slug: "bonjour" });
});

test("a turned-off language still takes form posts and shows admin previews", async () => {
  languages.mockResolvedValue(["en", "vi"]);
  signedIn();
  for (const options of [
    { locale: "fr", path: "/fr/contact", method: "POST", routePattern: "/[locale]/contact" },
    {
      locale: "fr",
      path: "/admin/preview/post/1/fr",
      routePattern: "/admin/preview/[type]/[id]/[locale]",
      token: "t",
    },
    { ...frenchAbout, locale: "vi", path: "/vi/about" },
  ]) {
    expect((await run(context(options))).rendered, options.path).toBe(1);
  }
});

test("while the opening page is on, a turned-off language goes straight to a public opening page", async () => {
  openingSoon.mockResolvedValue(true);
  languages.mockResolvedValue(["en", "vi"]);
  for (const [options, target] of [
    [{ ...frenchAbout, path: "/fr", routePattern: "/[locale]" }, "/vi"],
    [{ ...frenchAbout, path: "/fr/blog", method: "POST" }, "/vi"],
    [frenchPost, "/vi"],
    [{ ...frenchAbout, path: "/fr/contact?sent=1" }, "/vi/contact?sent=1"],
  ] as const) {
    const { response, rendered } = await run(context(options));
    expect(response.status, options.path).toBe(302);
    expect(response.headers.get("location"), options.path).toBe(target);
    expect(response.headers.get("cache-control"), options.path).toBe("no-store");
    expect(rendered, options.path).toBe(0);
  }
  // Its address would tell a visitor that the article exists.
  expect(findPost).not.toHaveBeenCalled();
});

test("an unreadable opening soon setting closes a turned-off language too", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    openingSoon.mockRejectedValue(new Error("no such table: site_settings"));
    languages.mockResolvedValue(["en", "vi"]);
    const { response, rendered } = await run(context(frenchPost));
    expect(response.status).toBe(503);
    expect(rendered).toBe(0);
    expect(findPost).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
