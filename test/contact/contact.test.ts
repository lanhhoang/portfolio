import { eq } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CONTACT_MAX_PER_HOUR,
  type ContactInput,
  DELIVERY_STALE_MS,
  retryDelivery,
  submitContact,
} from "../../src/lib/server/content/contact";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");
const BODY = "Hello, I would like to talk about a role. SECRET-BODY-TEXT";

afterEach(() => vi.restoreAllMocks());

function input(overrides: Partial<ContactInput> = {}): ContactInput {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    subject: "A role",
    body: BODY,
    locale: "fr",
    ipHash: "hash-a",
    ...overrides,
  };
}

/** Records sends; fails while `failing` is true. */
function fakeMailer() {
  const sent: MailMessage[] = [];
  const state = { failing: false };
  const mailer: Mailer = {
    async send(m) {
      if (state.failing) throw new TypeError("fetch failed");
      sent.push(m);
    },
  };
  return { mailer, sent, state };
}

async function row(db: Awaited<ReturnType<typeof createTestDb>>, id: number) {
  const [r] = await db.select().from(contactMessages).where(eq(contactMessages.id, id));
  return r;
}

describe("submitContact", () => {
  test("saves the message and notifies the owner", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const result = await submitContact({ db, mailer, to: "owner@example.com", now: NOW }, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(await row(db, result.id)).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@example.com",
      subject: "A role",
      body: BODY,
      locale: "fr",
      ipHash: "hash-a",
      readState: "unread",
      deliveryState: "delivered",
      deliveredAt: NOW,
      lastError: null,
      createdAt: NOW,
    });
    expect(sent).toEqual([
      {
        to: "owner@example.com",
        subject: "[Portfolio] A role",
        text: `From: Ada Lovelace <ada@example.com>\nLocale: fr\n\n${BODY}`,
        replyTo: "ada@example.com",
      },
    ]);
  });

  test("failed delivery keeps the message and retry delivers it", async () => {
    const db = await createTestDb();
    const { mailer, sent, state } = fakeMailer();
    const deps = { db, mailer, to: "owner@example.com", now: NOW };
    state.failing = true;

    const result = await submitContact(deps, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const failed = await row(db, result.id);
    expect(failed).toMatchObject({ body: BODY, deliveryState: "failed", deliveredAt: null });
    expect(failed?.lastError).toMatch(/^TypeError: fetch failed/);
    expect(failed?.lastError?.length).toBeLessThanOrEqual(200);

    state.failing = false;
    const later = new Date(NOW.getTime() + 60_000);
    expect(await retryDelivery({ ...deps, now: later }, result.id)).toBe("delivered");
    expect(await row(db, result.id)).toMatchObject({
      deliveryState: "delivered",
      deliveredAt: later,
      lastError: null,
    });
    expect(sent).toHaveLength(1);
  });

  test("line breaks in the name and subject are collapsed in the notification", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    await submitContact(
      { db, mailer, to: "o@example.com", now: NOW },
      input({ name: "Ada\r\nBcc: x@example.com", subject: "Hi\nthere" }),
    );
    expect(sent[0]?.subject).toBe("[Portfolio] Hi there");
    expect(sent[0]?.text.startsWith("From: Ada Bcc: x@example.com <ada@example.com>\n")).toBe(true);
  });

  test("lastError is capped at 200 characters", async () => {
    const db = await createTestDb();
    const mailer: Mailer = {
      async send() {
        throw new Error("x".repeat(500));
      },
    };
    const result = await submitContact({ db, mailer, to: "o@example.com", now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    const r = await row(db, result.id);
    expect(r?.lastError).toBe(`Error: ${"x".repeat(193)}`);
    expect(r?.lastError).toHaveLength(200);
  });

  test("a missing CONTACT_TO fails delivery without calling the mailer", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const result = await submitContact({ db, mailer, to: null, now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await row(db, result.id)).toMatchObject({
      deliveryState: "failed",
      lastError: "CONTACT_TO is not set",
    });
    expect(sent).toHaveLength(0);
  });

  test(`allows ${CONTACT_MAX_PER_HOUR} messages per hour per ip hash, then rate limits`, async () => {
    const db = await createTestDb();
    const { mailer } = fakeMailer();
    const at = (ms: number) => ({
      db,
      mailer,
      to: "o@example.com",
      now: new Date(NOW.getTime() + ms),
    });
    expect(CONTACT_MAX_PER_HOUR).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect((await submitContact(at(i * 1000), input())).ok).toBe(true);
    }
    expect(await submitContact(at(5000), input())).toEqual({ ok: false, reason: "rate-limited" });
    expect(await db.select().from(contactMessages)).toHaveLength(3);
    // another network is not affected
    expect((await submitContact(at(5000), input({ ipHash: "hash-b" }))).ok).toBe(true);
    // the first message leaves the window one hour after it was sent
    expect((await submitContact(at(60 * 60 * 1000 + 1), input())).ok).toBe(true);
  });

  test("rate limit counts failed deliveries too", async () => {
    const db = await createTestDb();
    const { mailer, state } = fakeMailer();
    state.failing = true;
    const deps = { db, mailer, to: "o@example.com", now: NOW };
    for (let i = 0; i < 3; i++) await submitContact(deps, input());
    expect(await submitContact(deps, input())).toEqual({ ok: false, reason: "rate-limited" });
  });

  test("a database error after saving still answers success and keeps the message", async () => {
    const db = await createTestDb();
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    const { mailer, sent } = fakeMailer();
    vi.spyOn(db, "update").mockImplementation(() => {
      throw new Error("database is locked");
    });
    const result = await submitContact({ db, mailer, to: "o@example.com", now: NOW }, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    vi.mocked(db.update).mockRestore();
    expect(sent).toHaveLength(1);
    expect((await row(db, result.id))?.deliveryState).toBe("pending");
    expect(lines).toEqual([
      `contact message ${result.id}: could not record delivery: Error: database is locked`,
    ]);
  });

  test("the message body never reaches logs or lastError", async () => {
    const db = await createTestDb();
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const mailer: Mailer = {
      async send() {
        throw new Error("Resend responded 422: Invalid `from` field.");
      },
    };
    const result = await submitContact({ db, mailer, to: "o@example.com", now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    const r = await row(db, result.id);
    expect(r?.lastError).toBe("Error: Resend responded 422: Invalid `from` field.");
    expect(lines).toEqual([
      `contact message ${result.id}: delivery failed: Error: Resend responded 422: Invalid \`from\` field.`,
    ]);
    expect(lines.join("\n")).not.toContain("SECRET-BODY-TEXT");
  });
});

describe("retryDelivery", () => {
  test("does not send a delivered message twice", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const deps = { db, mailer, to: "o@example.com", now: NOW };
    const result = await submitContact(deps, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await retryDelivery(deps, result.id)).toBe("delivered");
    expect(sent).toHaveLength(1);
  });

  test("a retry that fails again stays failed with the new error", async () => {
    const db = await createTestDb();
    const { mailer, state } = fakeMailer();
    state.failing = true;
    const result = await submitContact({ db, mailer, to: null, now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await retryDelivery({ db, mailer, to: "o@example.com", now: NOW }, result.id)).toBe(
      "failed",
    );
    expect((await row(db, result.id))?.lastError).toMatch(/^TypeError: fetch failed/);
  });

  test("two retries at once send one email", async () => {
    const db = await createTestDb();
    const { mailer, sent, state } = fakeMailer();
    state.failing = true;
    const deps = { db, mailer, to: "o@example.com", now: NOW };
    const result = await submitContact(deps, input());
    if (!result.ok) throw new Error("expected ok");
    state.failing = false;
    const later = { ...deps, now: new Date(NOW.getTime() + 60_000) };
    const outcomes = await Promise.all([
      retryDelivery(later, result.id),
      retryDelivery(later, result.id),
    ]);
    expect(outcomes).toContain("delivered");
    expect(sent).toHaveLength(1);
  });

  test("a message stuck in pending can be retried once its last attempt is stale", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const [stuck] = await db
      .insert(contactMessages)
      .values({ ...input(), createdAt: NOW, attemptedAt: NOW })
      .returning();
    if (!stuck) throw new Error("insert");
    const at = (ms: number) => ({
      db,
      mailer,
      to: "o@example.com",
      now: new Date(NOW.getTime() + ms),
    });
    expect(await retryDelivery(at(DELIVERY_STALE_MS - 1), stuck.id)).toBe("pending");
    expect(sent).toHaveLength(0);
    expect(await retryDelivery(at(DELIVERY_STALE_MS + 1), stuck.id)).toBe("delivered");
    expect(sent).toHaveLength(1);
  });

  test("throws for an unknown id", async () => {
    const db = await createTestDb();
    const { mailer } = fakeMailer();
    await expect(retryDelivery({ db, mailer, to: "o@example.com", now: NOW }, 999)).rejects.toThrow(
      "contact message 999 not found",
    );
  });
});
