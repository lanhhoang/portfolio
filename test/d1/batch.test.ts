import { describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/d1/migrator";
import { fileURLToPath } from "node:url";
import { createD1Db, probeMiniflare } from "../helpers/d1";
import {
  createTestDb,
  makeExperience,
  makePost,
  makeProject,
  makeSkillGroup,
  makeTag,
  T0,
} from "../helpers/db";
import { form } from "../admin/helpers";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { LOGIN_MAX_FAILURES, claimLoginAttempt } from "../../src/lib/server/auth/throttle";
import { createExperience } from "../../src/lib/server/content/admin/experience";
import { createPost } from "../../src/lib/server/content/admin/posts";
import { createProject } from "../../src/lib/server/content/admin/projects";
import { createSkillGroup } from "../../src/lib/server/content/admin/skills";
import { createTag } from "../../src/lib/server/content/admin/tags";
import { memoryStorage } from "../../src/lib/server/storage";
import { eq } from "drizzle-orm";
import {
  experienceTranslations,
  loginAttempts,
  postTranslations,
  projectTranslations,
  skillGroupTranslations,
  skillGroups,
  tagTranslations,
  tags,
} from "../../src/lib/server/db/schema";
import type { Db } from "../../src/lib/server/db/client";

type Opener = () => Promise<{ db: Db; dispose: () => Promise<void> }>;
const libsql: Opener = async () => ({
  db: await createTestDb(),
  dispose: async () => {},
});
const d1: Opener = createD1Db;

const probe = await probeMiniflare();
if (!probe.ok && process.env.CI) throw new Error(`Miniflare cannot start in CI: ${probe.reason}`);

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));
const trackingSql = sql`select hash, created_at from __drizzle_migrations order by created_at`;
const namesSql = sql`select type, name from sqlite_master where type in ('table', 'index') and name not glob 'sqlite_*' and name not glob '_cf_*' order by type, name`;

describe.skipIf(!probe.ok)("D1 proof", () => {
  // Q3: tracking rows and schema names match the libsql reference, and a rerun changes nothing.
  test("Q3: tracking rows, schema names and rerun match libsql", async () => {
    const reference = await libsql();
    const { db, dispose } = await d1();
    try {
      expect(await db.all(trackingSql)).toEqual(await reference.db.all(trackingSql));
      expect(await db.all(namesSql)).toEqual(await reference.db.all(namesSql));
      await migrate(db, { migrationsFolder: MIGRATIONS });
      expect(await db.all(trackingSql)).toEqual(await reference.db.all(trackingSql));
      expect(await db.all(namesSql)).toEqual(await reference.db.all(namesSql));
    } finally {
      await dispose();
      await reference.dispose();
    }
  });

  // Q2: the five real create paths keep each child's FK equal to its new parent, on both drivers.
  // Seeded parents make parent and child ids diverge; two runs catch an id taken from the wrong statement.
  test.each([
    ["libsql", libsql],
    ["D1", d1],
  ])("Q2 on %s: parent ids match child foreign keys", async (_name, open) => {
    const { db, dispose } = await open();
    try {
      const deps = { db, storage: memoryStorage(), now: T0 };
      await makeProject(db, {
        translations: [{ locale: "en", title: "Seed" }],
      });
      await makePost(db, { translations: [{ locale: "en", title: "Seed" }] });
      await makeTag(db, [{ locale: "en", name: "seed" }]);
      await makeExperience(db, {
        organization: "Seed",
        startedOn: "2020-01",
        translations: [{ locale: "en", role: "Seed" }],
      });
      await makeSkillGroup(db, {
        position: 0,
        translations: [{ locale: "en", name: "Seed" }],
        skills: [],
      });

      // Children whose FK equals the new parent exist, and they are the only new children.
      const expectLinked = async <T extends SQLiteTable>(
        child: T,
        fk: SQLiteColumn,
        parentId: number,
        before: number,
      ) => {
        const linked = await db.select().from(child).where(eq(fk, parentId));
        expect(linked.length).toBeGreaterThan(0);
        expect((await db.select().from(child)).length).toBe(before + linked.length);
      };
      const countOf = async (t: SQLiteTable) => (await db.select().from(t)).length;
      const newId = async (read: () => Promise<number[]>, before: number[]) => {
        const [id] = (await read()).filter((x) => !before.includes(x));
        return id;
      };
      const tagIds = async () => (await db.select({ id: tags.id }).from(tags)).map((r) => r.id);
      const groupIds = async () =>
        (await db.select({ id: skillGroups.id }).from(skillGroups)).map((r) => r.id);

      for (let run = 0; run < 2; run++) {
        let before = await countOf(projectTranslations);
        const project = await createProject(deps, form({ title: `D1 proof ${run}` }));
        if (!project.ok || !project.data)
          throw new Error("createProject failed or returned no data");
        await expectLinked(
          projectTranslations,
          projectTranslations.projectId,
          project.data.id,
          before,
        );

        before = await countOf(tagTranslations);
        const tagsBefore = await tagIds();
        if (!(await createTag(deps, form({ name: `d1-proof-${run}` }))).ok)
          throw new Error("createTag failed");
        await expectLinked(
          tagTranslations,
          tagTranslations.tagId,
          await newId(tagIds, tagsBefore),
          before,
        );

        before = await countOf(skillGroupTranslations);
        const groupsBefore = await groupIds();
        if (!(await createSkillGroup(deps, form({ name: `D1 proof ${run}` }))).ok)
          throw new Error("createSkillGroup failed");
        await expectLinked(
          skillGroupTranslations,
          skillGroupTranslations.skillGroupId,
          await newId(groupIds, groupsBefore),
          before,
        );

        before = await countOf(experienceTranslations);
        const experience = await createExperience(
          deps,
          form({
            organization: `D1 proof ${run}`,
            role: "Tester",
            startedOn: "2026-01",
          }),
        );
        if (!experience.ok || !experience.data)
          throw new Error("createExperience failed or returned no data");
        await expectLinked(
          experienceTranslations,
          experienceTranslations.experienceId,
          experience.data.id,
          before,
        );

        before = await countOf(postTranslations);
        const post = await createPost(deps, form({ title: `D1 proof post ${run}` }));
        if (!post.ok || !post.data) throw new Error("createPost failed or returned no data");
        await expectLinked(postTranslations, postTranslations.postId, post.data.id, before);
      }
    } finally {
      await dispose();
    }
  });

  // Claim batch: the D1 batch returns the inserted id; the public claimLoginAttempt API stays boolean.
  test("claim batch exposes the inserted id; the public API stays boolean", async () => {
    const { db, dispose } = await d1();
    try {
      const insert = db.insert(loginAttempts).values({ ipHash: "probe", createdAt: T0 });
      const [, inserted] = await db.batch([
        db.delete(loginAttempts),
        insert.returning({ id: loginAttempts.id }),
      ]);
      expect(inserted[0].id).toEqual(expect.any(Number));
      for (let i = 0; i < LOGIN_MAX_FAILURES; i++)
        expect(await claimLoginAttempt(db, "client", T0)).toBe(true);
      expect(await claimLoginAttempt(db, "client", T0)).toBe(false);
    } finally {
      await dispose();
    }
  });
});
