import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { LOCALES } from "../../src/lib/i18n/locales";
import { LOCALE_VALUES, posts, postTranslations, profile } from "../../src/lib/server/db/schema";
import { createTestDb, makePost, T0 } from "../helpers/db";

describe("schema", () => {
  test("migrations create every contract table", async () => {
    const db = await createTestDb();
    const rows = await db.all<{ name: string }>(
      sql`select name from sqlite_master where type = 'table' and name not like '\\_\\_%' escape '\\' and name != 'sqlite_sequence' order by name`,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "admin_sessions",
      "admin_totp_state",
      "contact_messages",
      "experience_translations",
      "experiences",
      "login_attempts",
      "post_tags",
      "post_translations",
      "posts",
      "profile",
      "profile_translations",
      "project_images",
      "project_tags",
      "project_translations",
      "projects",
      "resume",
      "resume_translations",
      "site_settings",
      "skill_group_translations",
      "skill_groups",
      "skills",
      "tag_translations",
      "tags",
    ]);
  });

  test("schema locales match the app locales", () => {
    expect(LOCALE_VALUES).toEqual(LOCALES);
  });

  test("columns are snake_case in SQL", async () => {
    const db = await createTestDb();
    const columns = await db.all<{ name: string }>(sql`pragma table_info(post_translations)`);
    expect(columns.map((c) => c.name)).toEqual([
      "id",
      "post_id",
      "locale",
      "title",
      "slug",
      "excerpt",
      "body_md",
      "body_html",
      "state",
      "scheduled_at",
      "published_at",
      "updated_at",
    ]);
  });

  test("a slug is unique per locale and a locale once per post", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [{ locale: "en", title: "Hello", slug: "hello" }],
    });
    await expect(
      makePost(db, {
        translations: [{ locale: "en", title: "Other", slug: "hello" }],
      }),
    ).rejects.toThrow();
    const id = await makePost(db, {
      translations: [{ locale: "fr", title: "Bonjour", slug: "hello" }],
    });
    await expect(
      db.insert(postTranslations).values({
        postId: id,
        locale: "fr",
        title: "x",
        slug: "x",
        updatedAt: T0,
      }),
    ).rejects.toThrow();
  });

  test("deleting a post cascades to its translations", async () => {
    const db = await createTestDb();
    await makePost(db, { translations: [{ locale: "en", title: "Hello" }] });
    await db.delete(posts);
    expect(await db.select().from(postTranslations)).toEqual([]);
  });

  test("batch rolls back every statement when one fails", async () => {
    const db = await createTestDb();
    await expect(
      db.batch([
        db.insert(profile).values({ id: 1, updatedAt: T0 }),
        db.insert(profile).values({ id: 1, updatedAt: T0 }),
      ]),
    ).rejects.toThrow();
    expect(await db.select().from(profile)).toEqual([]);
  });
});
