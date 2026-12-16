import { isActionError } from "astro:actions";
import { expect, test } from "vitest";
import { adminGuardDecision, requireAdmin } from "../../src/lib/server/auth/guard";

test("admin guard covers admin pages and admin actions on any path", () => {
  const anon = (pathname: string, actionName?: string) =>
    adminGuardDecision({ pathname, actionName, hasSession: false });
  const signedIn = (pathname: string, actionName?: string) =>
    adminGuardDecision({ pathname, actionName, hasSession: true });

  for (const path of ["/admin", "/admin/", "/admin/posts", "/admin/posts/3"]) {
    expect(anon(path), path).toBe("redirect-login");
    expect(signedIn(path), path).toBe("allow");
  }
  expect(anon("/admin/login")).toBe("allow");
  expect(anon("/admin/login/")).toBe("allow");
  // Logout handles a missing session itself, so GET still gets its 405.
  expect(anon("/admin/logout")).toBe("allow");
  expect(anon("/administrator")).toBe("allow");
  expect(anon("/en/admin")).toBe("allow");

  // An admin action is stopped wherever it is posted, including a public page and the RPC path.
  for (const path of ["/en", "/fr/blog/x", "/_actions/admin.posts.remove", "/admin/login", "/"]) {
    expect(anon(path, "admin.posts.remove"), path).toBe("unauthorized");
    expect(anon(path, "admin.media.upload"), path).toBe("unauthorized");
    expect(signedIn(path, "admin.posts.remove"), path).toBe("allow");
  }
  // On an admin page the page redirect wins over the action rejection.
  expect(anon("/admin/posts", "admin.posts.remove")).toBe("redirect-login");
  expect(anon("/en", "admin")).toBe("unauthorized");
  expect(anon("/admin/login", "auth.login")).toBe("allow");
  expect(anon("/en", "contact.send")).toBe("allow");
  expect(anon("/en", "administrator.x")).toBe("allow");
  expect(anon("/en")).toBe("allow");
});

test("requireAdmin throws UNAUTHORIZED without a session and passes with one", () => {
  const ctx = (adminSessionId: number | null) =>
    ({ locals: { adminSessionId, locale: null } }) as Parameters<typeof requireAdmin>[0];
  let thrown: unknown;
  try {
    requireAdmin(ctx(null));
  } catch (error) {
    thrown = error;
  }
  expect(isActionError(thrown)).toBe(true);
  expect((thrown as { code: string }).code).toBe("UNAUTHORIZED");
  expect(() => requireAdmin(ctx(7))).not.toThrow();
});
