import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import AdminLayout from "../../src/layouts/AdminLayout.astro";
import { LOCALES } from "../../src/lib/i18n/locales";

async function render(
  path: string,
  adminSessionId: number | null,
  openingSoonReminder: App.Locals["openingSoonReminder"] = null,
) {
  const container = await AstroContainer.create();
  return container.renderToString(AdminLayout, {
    props: { title: "Page" },
    request: new Request(`http://localhost${path}`),
    locals: {
      adminSessionId,
      locale: null,
      publicLocales: async () => LOCALES,
      openingSoon: false,
      openingSoonReminder,
    },
    slots: { default: "<p>body</p>" },
  });
}

test("the admin shell shows the nav, marks the current page and offers a POST sign-out", async () => {
  const html = await render("/admin/projects/3", 1);
  for (const label of [
    "Dashboard",
    "Projects",
    "Posts",
    "Tags",
    "Profile",
    "Experience",
    "Skills",
    "Résumé",
    "Messages",
    "Languages",
    "Site",
    "Sign out",
  ]) {
    expect(html, label).toContain(`>${label}<`);
  }
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/href="\/admin\/projects"[^>]*aria-current="page"/);
  expect(html).toContain('<form method="POST" action="/admin/logout"');
  expect(html).toContain('<html lang="en"');
  expect(html).toContain('content="noindex, nofollow"');
});

test("only the dashboard is current on /admin, and signed-out pages show no nav", async () => {
  const dash = await render("/admin", 1);
  expect(dash).toMatch(/href="\/admin"[^>]*aria-current="page"/);
  expect(dash.match(/aria-current="page"/g)).toHaveLength(1);
  const anon = await render("/admin/login", null);
  expect(anon).not.toContain("Projects");
  expect(anon).not.toContain("Sign out");
});

test("the reminder that visitors see the opening page links to its switch, only while it is on", async () => {
  const on = await render("/admin/posts", 1, "on");
  expect(on).toMatch(/<main[\s\S]*href="\/admin\/site"[^>]*>\s*Opening soon page is on/);
  expect(await render("/admin/posts", 1)).not.toContain("Opening soon page is on");
});

test("every admin page says so when the opening soon setting cannot be read", async () => {
  const html = await render("/admin/posts", 1, "unreadable");
  expect(html).toContain("The opening soon setting could not be read");
  expect(html).toContain("Visitors see a temporary error instead of the site.");
});
