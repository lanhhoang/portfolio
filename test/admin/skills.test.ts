import { describe, expect, test } from "vitest";
import {
  addSkill,
  createSkillGroup,
  listAdminSkillGroups,
  moveSkill,
  moveSkillGroup,
  removeSkill,
  removeSkillGroup,
  saveSkill,
  saveSkillGroupTranslation,
} from "../../src/lib/server/content/admin/skills";
import { adminDeps, form } from "./helpers";

describe("admin skills", () => {
  test("groups append in order with an English name and take translations", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "Languages" }));
    await createSkillGroup(deps, form({ name: "Tools" }));
    await saveSkillGroupTranslation(deps, form({ id: "1", locale: "fr", name: "Langages" }));
    await saveSkillGroupTranslation(
      deps,
      form({ id: "1", locale: "fr", name: "Langages de code" }),
    );
    const groups = await listAdminSkillGroups(deps.db);
    expect(groups.map((g) => g.names.en)).toEqual(["Languages", "Tools"]);
    expect(groups[0].names.fr).toBe("Langages de code");
    expect(groups[0].statuses).toEqual({ en: "saved", fr: "saved", vi: "missing" });
  });

  test("an empty name keeps the input and a missing group is reported", async () => {
    const deps = await adminDeps();
    expect(await createSkillGroup(deps, form({ name: " " }))).toEqual({
      ok: false,
      errors: { name: "Enter a group name." },
      values: { name: " " },
    });
    expect(
      await saveSkillGroupTranslation(deps, form({ id: "9", locale: "vi", name: "Công cụ" })),
    ).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });

  test("groups move and delete with their skills", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "A" }));
    await createSkillGroup(deps, form({ name: "B" }));
    await addSkill(deps, form({ id: "1", name: "TypeScript" }));
    await moveSkillGroup(deps, form({ id: "2", direction: "up" }));
    expect((await listAdminSkillGroups(deps.db)).map((g) => g.names.en)).toEqual(["B", "A"]);
    await removeSkillGroup(deps, form({ id: "1" }));
    const groups = await listAdminSkillGroups(deps.db);
    expect(groups.map((g) => g.names.en)).toEqual(["B"]);
    expect(groups[0].skills).toEqual([]);
  });

  test("skills append, rename, move within their group and delete", async () => {
    const deps = await adminDeps();
    await createSkillGroup(deps, form({ name: "A" }));
    await createSkillGroup(deps, form({ name: "B" }));
    for (const name of ["One", "Two", "Three"]) await addSkill(deps, form({ id: "1", name }));
    await addSkill(deps, form({ id: "2", name: "Other" }));
    await moveSkill(deps, form({ id: "3", direction: "up" }));
    await moveSkill(deps, form({ id: "4", direction: "up" }));
    await saveSkill(deps, form({ id: "1", name: "Uno" }));
    const [a, b] = await listAdminSkillGroups(deps.db);
    expect(a.skills.map((s) => s.name)).toEqual(["Uno", "Three", "Two"]);
    expect(b.skills.map((s) => s.name)).toEqual(["Other"]);
    await removeSkill(deps, form({ id: "2" }));
    expect((await listAdminSkillGroups(deps.db))[0].skills.map((s) => s.name)).toEqual([
      "Uno",
      "Three",
    ]);
  });

  test("adding a skill to a deleted group or with no name is a field error", async () => {
    const deps = await adminDeps();
    expect(await addSkill(deps, form({ id: "5", name: "Go" }))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
    expect(await addSkill(deps, form({ id: "5", name: "" }))).toMatchObject({
      ok: false,
      errors: { name: "Enter a skill." },
    });
  });
});
