import { describe, expect, test } from "vitest";
import {
  createExperience,
  getAdminExperience,
  listAdminExperience,
  moveExperience,
  removeExperience,
  saveExperience,
  saveExperienceTranslation,
} from "../../src/lib/server/content/admin/experience";
import { makeExperience } from "../helpers/db";
import { adminDeps, form } from "./helpers";

async function seed(deps: Awaited<ReturnType<typeof adminDeps>>) {
  for (const [organization, role] of [
    ["Acme", "Engineer"],
    ["Globex", "Lead"],
    ["Initech", "Staff"],
  ]) {
    await createExperience(deps, form({ organization, role, startedOn: "2020-01" }));
  }
}

describe("admin experience", () => {
  test("create appends with an English role; the list keeps position order", async () => {
    const deps = await adminDeps();
    await seed(deps);
    const list = await listAdminExperience(deps.db);
    expect(list.map((r) => [r.organization, r.role])).toEqual([
      ["Acme", "Engineer"],
      ["Globex", "Lead"],
      ["Initech", "Staff"],
    ]);
    expect(list[0].statuses).toEqual({ en: "saved", fr: "missing", vi: "missing" });
  });

  test("create and save validate dates and URLs and keep the input", async () => {
    const deps = await adminDeps();
    expect(
      await createExperience(deps, form({ organization: "A", role: "R", startedOn: "2020-13" })),
    ).toMatchObject({ ok: false, errors: { startedOn: "Use YYYY-MM or YYYY-MM-DD." } });
    await seed(deps);
    const result = await saveExperience(
      deps,
      form({
        id: "1",
        organization: "Acme",
        organizationUrl: "ftp://x",
        startedOn: "2021-05",
        endedOn: "2020-01",
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      errors: {
        organizationUrl: "Enter a full URL starting with http:// or https://.",
        endedOn: "End date must be after the start date.",
      },
      values: { organizationUrl: "ftp://x" },
    });
  });

  test("YYYY-MM and YYYY-MM-DD dates compare by month when one side has no day", async () => {
    const deps = await adminDeps();
    await seed(deps);
    const save = (startedOn: string, endedOn: string) =>
      saveExperience(deps, form({ id: "1", organization: "Acme", startedOn, endedOn }));
    expect(await save("2021-05-10", "2021-05")).toEqual({ ok: true });
    expect(await save("2021-05", "2021-05-10")).toEqual({ ok: true });
    expect(await save("2021-05-10", "2021-04")).toMatchObject({
      ok: false,
      errors: { endedOn: "End date must be after the start date." },
    });
  });

  test("moves renumber the scope when positions tie", async () => {
    const deps = await adminDeps();
    for (const organization of ["A", "B", "C"]) {
      await makeExperience(deps.db, {
        organization,
        startedOn: "2020-01",
        translations: [{ locale: "en", role: "R" }],
      });
    }
    expect(await moveExperience(deps, form({ id: "2", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "B",
      "A",
      "C",
    ]);
    expect(await moveExperience(deps, form({ id: "3", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "B",
      "C",
      "A",
    ]);
  });

  test("a blank end date means current and saves nulls for blank optionals", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await saveExperience(
      deps,
      form({ id: "1", organization: "Acme", startedOn: "2020-01", location: "Paris" }),
    );
    const saved = await getAdminExperience(deps.db, 1);
    expect(saved).toMatchObject({ endedOn: null, organizationUrl: null, location: "Paris" });
  });

  test("translations render markdown and update in place", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await saveExperienceTranslation(
      deps,
      form({ id: "1", locale: "fr", role: "Ingénieur", summaryMd: "Un **bon** poste" }),
    );
    await saveExperienceTranslation(
      deps,
      form({ id: "1", locale: "fr", role: "Ingénieure", summaryMd: "Un poste" }),
    );
    const saved = await getAdminExperience(deps.db, 1);
    expect(saved?.translations.filter((t) => t.locale === "fr")).toEqual([
      { locale: "fr", role: "Ingénieure", summaryMd: "Un poste" },
    ]);
    expect(saved?.statuses.fr).toBe("saved");
  });

  test("move swaps with the neighbour and ignores moves past either end", async () => {
    const deps = await adminDeps();
    await seed(deps);
    expect(await moveExperience(deps, form({ id: "3", direction: "up" }))).toEqual({ ok: true });
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
      "Globex",
    ]);
    await moveExperience(deps, form({ id: "1", direction: "up" }));
    await moveExperience(deps, form({ id: "2", direction: "down" }));
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
      "Globex",
    ]);
    expect(await moveExperience(deps, form({ id: "99", direction: "up" }))).toMatchObject({
      ok: false,
      errors: { form: "This record no longer exists. Reload the page." },
    });
  });

  test("remove deletes the row with its translations", async () => {
    const deps = await adminDeps();
    await seed(deps);
    await removeExperience(deps, form({ id: "2" }));
    expect((await listAdminExperience(deps.db)).map((r) => r.organization)).toEqual([
      "Acme",
      "Initech",
    ]);
    expect(await getAdminExperience(deps.db, 2)).toBeNull();
  });
});
