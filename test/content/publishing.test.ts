import { describe, expect, test } from "vitest";
import {
  applyIntent,
  checkPublishOrder,
  displayState,
  effectiveDate,
  publicWhere,
  type TranslationTiming,
} from "../../src/lib/server/content/publishing";
import { postTranslations } from "../../src/lib/server/db/schema";
import { createTestDb, days, makePost, T0 } from "../helpers/db";

const published = (locale: TranslationTiming["locale"], at: Date): TranslationTiming => ({
  locale,
  state: "published",
  scheduledAt: null,
  publishedAt: at,
});
const scheduled = (locale: TranslationTiming["locale"], at: Date): TranslationTiming => ({
  locale,
  state: "scheduled",
  scheduledAt: at,
  publishedAt: null,
});
const draft = (locale: TranslationTiming["locale"]): TranslationTiming => ({
  locale,
  state: "draft",
  scheduledAt: null,
  publishedAt: null,
});

describe("publicWhere", () => {
  test("matches published and due scheduled rows only", async () => {
    const db = await createTestDb();
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Published",
          state: "published",
          publishedAt: days(-3),
        },
      ],
    });
    await makePost(db, {
      translations: [{ locale: "en", title: "Due", state: "scheduled", scheduledAt: T0 }],
    });
    await makePost(db, {
      translations: [
        {
          locale: "en",
          title: "Not due",
          state: "scheduled",
          scheduledAt: days(1),
        },
      ],
    });
    await makePost(db, { translations: [{ locale: "en", title: "Draft" }] });
    const rows = await db
      .select({ title: postTranslations.title })
      .from(postTranslations)
      .where(publicWhere(postTranslations, T0))
      .orderBy(postTranslations.title);
    expect(rows.map((r) => r.title)).toEqual(["Due", "Published"]);
  });

  test("compiles to one parameterized predicate", async () => {
    const db = await createTestDb();
    const query = db
      .select({ id: postTranslations.id })
      .from(postTranslations)
      .where(publicWhere(postTranslations, T0))
      .toSQL();
    expect(query.sql).toContain(
      `where ("post_translations"."state" = ? or ("post_translations"."state" = ? and "post_translations"."scheduled_at" <= ?))`,
    );
    expect(query.params).toEqual(["published", "scheduled", T0.getTime()]);
  });
});

describe("effectiveDate and displayState", () => {
  test("effective date follows the state", () => {
    expect(effectiveDate(published("en", days(-1)))).toEqual(days(-1));
    expect(effectiveDate(scheduled("en", days(2)))).toEqual(days(2));
    expect(effectiveDate(draft("en"))).toBeNull();
  });

  test("a due schedule displays as published", () => {
    expect(displayState(scheduled("en", T0), T0)).toBe("published");
    expect(displayState(scheduled("en", days(1)), T0)).toBe("scheduled");
    expect(displayState(draft("en"), T0)).toBe("draft");
    expect(displayState(published("en", days(-1)), T0)).toBe("published");
  });
});

describe("checkPublishOrder", () => {
  test("checkPublishOrder blocks English changes that would strand other locales", () => {
    // Unpublishing English while French is published.
    expect(checkPublishOrder([draft("en"), published("fr", days(-1))])).toEqual({
      ok: false,
      blocking: ["fr"],
    });
    // Rescheduling English later than a French publish date and a Vietnamese schedule.
    expect(
      checkPublishOrder([
        scheduled("en", days(5)),
        published("fr", days(-1)),
        scheduled("vi", days(3)),
      ]),
    ).toEqual({ ok: false, blocking: ["fr", "vi"] });
    // English rescheduled later but still before the other schedule: fine.
    expect(checkPublishOrder([scheduled("en", days(2)), scheduled("vi", days(3))])).toEqual({
      ok: true,
    });
    // Unpublishing English while the others are drafts: fine.
    expect(checkPublishOrder([draft("en"), draft("fr"), draft("vi")])).toEqual({
      ok: true,
    });
  });

  test("non-English translations cannot go public before English", () => {
    expect(checkPublishOrder([published("fr", T0)])).toEqual({
      ok: false,
      blocking: ["fr"],
    });
    expect(checkPublishOrder([draft("en"), scheduled("vi", days(1))])).toEqual({
      ok: false,
      blocking: ["vi"],
    });
    expect(checkPublishOrder([scheduled("en", days(2)), scheduled("fr", days(1))])).toEqual({
      ok: false,
      blocking: ["fr"],
    });
    expect(checkPublishOrder([published("en", T0), published("fr", T0)])).toEqual({ ok: true });
    expect(checkPublishOrder([published("en", days(-2)), scheduled("fr", days(1))])).toEqual({
      ok: true,
    });
  });
});

describe("applyIntent", () => {
  test("publish sets publishedAt to now and keeps an existing one", () => {
    expect(applyIntent(draft("en"), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
    expect(applyIntent(published("en", days(-9)), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: days(-9),
    });
  });

  test("publishing a due schedule keeps the scheduled time as the publish date", () => {
    expect(applyIntent(scheduled("en", days(-1)), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: days(-1),
    });
    expect(applyIntent(scheduled("en", days(1)), "publish", null, T0)).toEqual({
      ok: true,
      state: "published",
      scheduledAt: null,
      publishedAt: T0,
    });
  });

  test("schedule needs a future time", () => {
    expect(applyIntent(draft("en"), "schedule", days(1), T0)).toEqual({
      ok: true,
      state: "scheduled",
      scheduledAt: days(1),
      publishedAt: null,
    });
    expect(applyIntent(draft("en"), "schedule", null, T0)).toEqual({
      ok: false,
      error: "Choose a date and time to schedule.",
    });
    expect(applyIntent(draft("en"), "schedule", T0, T0)).toEqual({
      ok: false,
      error: "Schedule a time in the future.",
    });
  });

  test("draft and unpublish return to draft and clear dates", () => {
    for (const intent of ["draft", "unpublish"] as const) {
      expect(applyIntent(published("en", days(-1)), intent, days(3), T0)).toEqual({
        ok: true,
        state: "draft",
        scheduledAt: null,
        publishedAt: null,
      });
    }
  });
});
