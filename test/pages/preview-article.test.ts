import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test, vi } from "vitest";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import Preview from "../../src/pages/admin/preview/[type]/[id]/[locale].astro";
import { loadPreview } from "../../src/lib/server/content/admin/preview";
import { createTestDb, days, makePost, makeProfile, makeProject, makeTag, T0 } from "../helpers/db";

test("a preview carries what the public article components render, whatever the state", async () => {
  const db = await createTestDb();
  const tag = await makeTag(db, [
    { locale: "en", name: "Web" },
    { locale: "fr", name: "Toile" },
  ]);
  const projectId = await makeProject(db, {
    role: "Lead",
    startedOn: "2024-01",
    liveUrl: "https://live.example",
    tagIds: [tag],
    images: [{ key: `${"a".repeat(32)}.png`, alt: "Shot" }],
    translations: [{ locale: "en", title: "Hidden", summary: "S", bodyMd: "body", state: "draft" }],
  });
  const postId = await makePost(db, {
    coverKey: `${"b".repeat(32)}.webp`,
    translations: [{ locale: "fr", title: "Plus tard", state: "scheduled", scheduledAt: days(3) }],
  });

  const project = await loadPreview(db, { type: "project", id: projectId, locale: "en", now: T0 });
  expect(project?.status).toBe("draft");
  expect(project?.project).toMatchObject({
    title: "Hidden",
    summary: "S",
    bodyHtml: "<p>body</p>",
    role: "Lead",
    liveUrl: "https://live.example",
    images: [{ key: `${"a".repeat(32)}.png`, alt: "Shot" }],
    tags: [{ slug: "web", name: "Web" }],
  });
  expect(project?.post).toBeNull();

  const post = await loadPreview(db, { type: "post", id: postId, locale: "fr", now: T0 });
  expect(post?.status).toBe("scheduled");
  expect(post?.post).toMatchObject({
    title: "Plus tard",
    date: days(3),
    coverKey: `${"b".repeat(32)}.webp`,
  });
  expect(post?.project).toBeNull();
  expect(await loadPreview(db, { type: "post", id: postId, locale: "en", now: T0 })).toBeNull();
});

test("the preview page renders the public article inside the public layout, noindex, for a draft", async () => {
  const db = await createTestDb();
  holder.db = db;
  const id = await makePost(db, {
    translations: [{ locale: "en", title: "Secret draft", bodyMd: "Hi **there**", state: "draft" }],
  });
  const container = await AstroContainer.create();
  const render = (type: string, locale: string, pid: number) =>
    container.renderToResponse(Preview, {
      params: { type, id: String(pid), locale },
      request: new Request(`http://localhost/admin/preview/${type}/${pid}/${locale}`),
    });

  const ok = await render("post", "en", id);
  expect(ok.status).toBe(200);
  const html = await ok.text();
  expect(html).toContain('data-testid="article-title"');
  expect(html).toContain("Secret draft");
  expect(html).toContain("<p>Hi **there**</p>");
  expect(html).toContain('data-testid="preview-status">draft<');
  expect(html).toContain('content="noindex"');
  expect(html).toContain(`href="/admin/posts/${id}?locale=en"`);
  expect(html).not.toContain("canonical");

  expect((await render("post", "fr", id)).status).toBe(404);
  expect((await render("page", "en", id)).status).toBe(404);
  expect((await render("post", "zz", id)).status).toBe(404);
});

test("the preview rechecks project links and shows the owner like the public page", async () => {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, {
    translations: [{ locale: "en", displayName: "Lan Hoang", headline: "Engineer" }],
  });
  const id = await makeProject(db, {
    liveUrl: "javascript:alert(1)",
    sourceUrl: "https://github.com/lan/site",
    translations: [{ locale: "en", title: "Site", state: "draft" }],
  });
  const content = await loadPreview(db, { type: "project", id, locale: "en", now: T0 });
  expect(content?.project?.liveUrl).toBeNull();
  expect(content?.project?.sourceUrl).toBe("https://github.com/lan/site");

  const container = await AstroContainer.create();
  const html = await container.renderToString(Preview, {
    params: { type: "project", id: String(id), locale: "en" },
    request: new Request(`http://localhost/admin/preview/project/${id}/en`),
  });
  expect(html).not.toContain("javascript:");
  expect(html).toMatch(/© \d{4} Lan Hoang/);
});
