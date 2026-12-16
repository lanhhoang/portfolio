import { describe, expect, test } from "vitest";
import {
  ENGLISH_BLOCKED,
  OTHER_BLOCKED,
  planPublication,
  resolveSlug,
} from "../../src/lib/server/content/admin/publishable";
import { parseScheduledAt } from "../../src/lib/server/content/admin/shared";
import { days, T0 } from "../helpers/db";

const en = (state: "draft" | "published", at = days(-3)) => ({
  locale: "en" as const,
  state,
  scheduledAt: null,
  publishedAt: state === "published" ? at : null,
});
const fr = { ...en("published", days(-1)), locale: "fr" as const };

describe("publishable save helpers", () => {
  test("publishing English alone is allowed and sets publishedAt to now", () => {
    expect(planPublication([en("draft")], "en", "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
  });

  test("an English change that strands French names the locales; a French one asks for English", () => {
    expect(planPublication([en("published"), fr], "en", "unpublish", null, T0)).toEqual({
      ok: false,
      error: `${ENGLISH_BLOCKED} fr`,
    });
    expect(planPublication([en("draft")], "fr", "publish", null, T0)).toEqual({
      ok: false,
      error: OTHER_BLOCKED,
    });
  });

  test("a typed slug is slugified and checked in its locale; a blank one keeps or derives", async () => {
    const taken = async (slug: string) => slug === "taken";
    const base = { title: "Mon titre", locale: "fr" as const, isTaken: taken, noun: "post" };
    expect(await resolveSlug({ ...base, input: "Un Slug!", existing: null })).toEqual({
      ok: true,
      slug: "un-slug",
    });
    expect(await resolveSlug({ ...base, input: "taken", existing: null })).toEqual({
      ok: false,
      error: "Another post in French already uses this slug.",
    });
    expect(await resolveSlug({ ...base, input: "", existing: "kept" })).toEqual({
      ok: true,
      slug: "kept",
    });
    expect(await resolveSlug({ ...base, input: " ", existing: null })).toEqual({
      ok: true,
      slug: "mon-titre",
    });
  });

  test("scheduledAt accepts UTC ISO and bare datetime-local (as UTC), blank is null", () => {
    expect(parseScheduledAt("2030-01-02T03:04:00.000Z")).toEqual(new Date("2030-01-02T03:04:00Z"));
    expect(parseScheduledAt("2030-01-02T03:04")).toEqual(new Date("2030-01-02T03:04:00Z"));
    expect(parseScheduledAt("")).toBeNull();
    expect(parseScheduledAt("tomorrow")).toBe("invalid");
  });
});
