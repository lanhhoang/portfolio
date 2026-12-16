import { describe, expect, test } from "vitest";
import { loadDashboard } from "../../src/lib/server/content/admin/dashboard";
import { contactMessages } from "../../src/lib/server/db/schema";
import { days, makePost, makeProject, T0 } from "../helpers/db";
import { adminDeps } from "./helpers";

const message = (over: Partial<typeof contactMessages.$inferInsert>) => ({
  name: "A",
  email: "a@example.com",
  subject: "Hi",
  body: "Hello",
  locale: "en" as const,
  ipHash: "x",
  createdAt: T0,
  ...over,
});

describe("dashboard", () => {
  test("lists drafts and upcoming scheduled items, not published or due ones", async () => {
    const { db } = await adminDeps();
    await makePost(db, {
      translations: [
        { locale: "en", title: "Draft post" },
        { locale: "fr", title: "Brouillon", state: "published", publishedAt: days(-1) },
      ],
    });
    await makeProject(db, {
      translations: [
        { locale: "en", title: "Soon", state: "scheduled", scheduledAt: days(3) },
        { locale: "vi", title: "Đã đến hạn", state: "scheduled", scheduledAt: days(-1) },
      ],
    });
    const dash = await loadDashboard(db, T0);
    expect(dash.drafts.map((d) => d.title)).toEqual(["Draft post"]);
    expect(dash.scheduled.map((d) => [d.title, d.kind, d.locale])).toEqual([
      ["Soon", "project", "en"],
    ]);
  });

  test("counts unread messages and failed deliveries, ignoring archived ones", async () => {
    const { db } = await adminDeps();
    await db
      .insert(contactMessages)
      .values([
        message({}),
        message({ readState: "read", deliveryState: "failed" }),
        message({ readState: "archived", deliveryState: "failed" }),
        message({ deliveryState: "delivered" }),
      ]);
    const dash = await loadDashboard(db, T0);
    expect(dash.unreadMessages).toBe(2);
    expect(dash.failedDeliveries).toBe(1);
  });
});
