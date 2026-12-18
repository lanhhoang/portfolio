import { describe, expect, test } from "vitest";
import {
  deleteMessage,
  getMessage,
  listMessages,
  markOpened,
  removeMessage,
  retryMessage,
  setMessageReadState,
  setReadState,
} from "../../src/lib/server/content/admin/messages";
import { loadDashboard } from "../../src/lib/server/content/admin/dashboard";
import { DELIVERY_STALE_MS } from "../../src/lib/server/content/contact";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");

async function seed() {
  const db = await createTestDb();
  const base = { email: "v@example.com", body: "b", locale: "en" as const, ipHash: "h" };
  await db.insert(contactMessages).values([
    { ...base, name: "Old unread", subject: "s1", createdAt: new Date("2026-12-01T00:00:00Z") },
    {
      ...base,
      name: "Read failed",
      subject: "s2",
      readState: "read",
      deliveryState: "failed",
      lastError: "Error: x",
      createdAt: new Date("2026-12-02T00:00:00Z"),
    },
    {
      ...base,
      name: "Archived",
      subject: "s3",
      readState: "archived",
      deliveryState: "delivered",
      createdAt: new Date("2026-12-03T00:00:00Z"),
    },
    {
      ...base,
      name: "New unread",
      subject: "s4",
      deliveryState: "failed",
      createdAt: new Date("2026-12-04T00:00:00Z"),
    },
  ]);
  return db;
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("inbox reads and writes", () => {
  test("filters list newest first; inbox hides archived", async () => {
    const db = await seed();
    const names = async (f: Parameters<typeof listMessages>[1]) =>
      (await listMessages(db, f, NOW)).map((m) => m.name);
    expect(await names("inbox")).toEqual(["New unread", "Read failed", "Old unread"]);
    expect(await names("unread")).toEqual(["New unread", "Old unread"]);
    expect(await names("read")).toEqual(["Read failed"]);
    expect(await names("archived")).toEqual(["Archived"]);
    expect(await names("failed")).toEqual(["New unread", "Read failed", "Old unread"]);
  });

  test("opening an unread message marks it read but leaves archived alone", async () => {
    const db = await seed();
    const [unread] = await listMessages(db, "unread", NOW);
    const [archived] = await listMessages(db, "archived", NOW);
    if (!unread || !archived) throw new Error("seed");
    await markOpened(db, unread.id);
    await markOpened(db, archived.id);
    expect((await getMessage(db, unread.id))?.readState).toBe("read");
    expect((await getMessage(db, archived.id))?.readState).toBe("archived");
  });

  test("setReadState and deleteMessage report unknown ids", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox", NOW);
    if (!first) throw new Error("seed");
    expect(await setReadState(db, first.id, "archived")).toBe(true);
    expect((await getMessage(db, first.id))?.readState).toBe("archived");
    expect(await setReadState(db, 999, "read")).toBe(false);
    expect(await deleteMessage(db, first.id)).toBe(true);
    expect(await getMessage(db, first.id)).toBeNull();
    expect(await deleteMessage(db, first.id)).toBe(false);
  });

  test("the failed filter shows failed and stuck messages that are not archived", async () => {
    const db = await createTestDb();
    const base = {
      email: "v@example.com",
      body: "b",
      locale: "en" as const,
      ipHash: "h",
      subject: "s",
    };
    const stale = new Date(NOW.getTime() - DELIVERY_STALE_MS - 1);
    const fresh = new Date(NOW.getTime() - 1000);
    await db.insert(contactMessages).values([
      { ...base, name: "Failed", deliveryState: "failed", createdAt: fresh },
      {
        ...base,
        name: "Archived failed",
        deliveryState: "failed",
        readState: "archived",
        createdAt: fresh,
      },
      { ...base, name: "Stuck", createdAt: stale, attemptedAt: stale },
      { ...base, name: "Stuck before attempts were recorded", createdAt: stale },
      { ...base, name: "Sending", createdAt: fresh, attemptedAt: fresh },
      { ...base, name: "Delivered", deliveryState: "delivered", createdAt: stale },
    ]);
    expect((await listMessages(db, "failed", NOW)).map((m) => m.name).sort()).toEqual([
      "Failed",
      "Stuck",
      "Stuck before attempts were recorded",
    ]);
    expect((await loadDashboard(db, NOW)).failedDeliveries).toBe(3);
  });
});

describe("inbox form functions", () => {
  const storage = undefined as never; // admin form functions in this file never touch storage

  test("setMessageReadState archives, and rejects an unknown state or id", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox", NOW);
    if (!first) throw new Error("seed");
    const deps = { db, storage, now: NOW };
    expect(
      await setMessageReadState(deps, form({ id: String(first.id), readState: "archived" })),
    ).toEqual({
      ok: true,
    });
    expect((await getMessage(db, first.id))?.readState).toBe("archived");
    expect(
      (await setMessageReadState(deps, form({ id: String(first.id), readState: "bogus" }))).ok,
    ).toBe(false);
    expect(await setMessageReadState(deps, form({ id: "999", readState: "read" }))).toMatchObject({
      ok: false,
      errors: { form: "Message not found" },
    });
  });

  test("retryMessage delivers a failed message and reports the new state", async () => {
    const db = await seed();
    const sent: MailMessage[] = [];
    const mailer: Mailer = {
      async send(m) {
        sent.push(m);
      },
    };
    const [failed] = await listMessages(db, "failed", NOW);
    if (!failed) throw new Error("seed");
    const result = await retryMessage(
      { db, mailer, to: "owner@example.com", now: NOW },
      form({ id: String(failed.id) }),
    );
    expect(result).toEqual({ ok: true, data: { state: "delivered" } });
    expect(sent).toHaveLength(1);
    expect((await getMessage(db, failed.id))?.deliveryState).toBe("delivered");
    expect(
      await retryMessage({ db, mailer, to: "owner@example.com", now: NOW }, form({ id: "999" })),
    ).toMatchObject({ ok: false, errors: { form: "Message not found" } });
  });

  test("retryMessage reports failed again when the mailer still fails", async () => {
    const db = await seed();
    const mailer: Mailer = {
      async send() {
        throw new Error("still down");
      },
    };
    const [failed] = await listMessages(db, "failed", NOW);
    if (!failed) throw new Error("seed");
    expect(
      await retryMessage(
        { db, mailer, to: "o@example.com", now: NOW },
        form({ id: String(failed.id) }),
      ),
    ).toEqual({ ok: true, data: { state: "failed" } });
    expect((await getMessage(db, failed.id))?.lastError).toBe("Error: still down");
  });

  test("removeMessage deletes the row", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox", NOW);
    if (!first) throw new Error("seed");
    expect(await removeMessage({ db, storage, now: NOW }, form({ id: String(first.id) }))).toEqual({
      ok: true,
    });
    expect(await getMessage(db, first.id)).toBeNull();
    expect(
      await removeMessage({ db, storage, now: NOW }, form({ id: String(first.id) })),
    ).toMatchObject({
      ok: false,
    });
  });
});
