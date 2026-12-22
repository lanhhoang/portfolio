import { describe, expect, test } from "vitest";
import { dictionary } from "../../src/lib/i18n/t";
import { handleContactForm, HONEYPOT_FIELD } from "../../src/lib/server/content/contact-form";
import { hashIp } from "../../src/lib/server/crypto";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { TURNSTILE_FIELD } from "../../src/lib/server/turnstile";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const valid = {
  name: "  Ada Lovelace ",
  email: " ada@example.com ",
  subject: "A role",
  body: "Hello there",
};

async function setup(
  overrides: { turnstileSecret?: string | null; fetchImpl?: typeof fetch } = {},
) {
  const db = await createTestDb();
  const sent: MailMessage[] = [];
  const mailer: Mailer = {
    async send(m) {
      sent.push(m);
    },
  };
  const deps = {
    db,
    mailer,
    to: "owner@example.com",
    now: NOW,
    ip: "203.0.113.9",
    turnstileSecret: overrides.turnstileSecret ?? null,
    fetchImpl: overrides.fetchImpl,
  };
  return { db, sent, deps };
}

function turnstileFetch(success: boolean) {
  const calls: URLSearchParams[] = [];
  const impl = (async (_input: string | URL | Request, init?: RequestInit) => {
    calls.push(init?.body as URLSearchParams);
    return Response.json({ success });
  }) as typeof fetch;
  return { impl, calls };
}

describe("handleContactForm", () => {
  test("a valid message is saved trimmed with the locale and the hashed ip", async () => {
    const { db, sent, deps } = await setup();
    expect(await handleContactForm(deps, form(valid), "vi")).toEqual({ ok: true });
    const rows = await db.select().from(contactMessages);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@example.com",
      locale: "vi",
      ipHash: await hashIp("203.0.113.9"),
    });
    expect(rows[0]?.ipHash).not.toContain("203.0.113.9");
    expect(sent).toHaveLength(1);
  });

  test("a filled honeypot answers success and saves nothing", async () => {
    const { db, sent, deps } = await setup();
    const result = await handleContactForm(
      deps,
      form({ ...valid, [HONEYPOT_FIELD]: "https://spam.example" }),
      "en",
    );
    expect(result).toEqual({ ok: true });
    expect(HONEYPOT_FIELD).toBe("website");
    expect(await db.select().from(contactMessages)).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  test("validation errors use the visitor's locale and keep the input", async () => {
    const { db, deps } = await setup();
    const fr = dictionary("fr").contact.errors;
    const result = await handleContactForm(
      deps,
      form({ name: "", email: "not-an-email", subject: "s".repeat(151), body: "Hi" }),
      "fr",
    );
    expect(result).toEqual({
      ok: false,
      errors: { name: fr.required, email: fr.email, subject: fr.tooLong },
      values: { name: "", email: "not-an-email", subject: "s".repeat(151), body: "Hi" },
    });
    expect(await db.select().from(contactMessages)).toHaveLength(0);
  });

  test.each(["name", "subject", "body"])("a NUL character in %s is refused", async (field) => {
    const { db, sent, deps } = await setup();
    const result = await handleContactForm(deps, form({ ...valid, [field]: "a\0b" }), "en");
    expect(result).toMatchObject({
      ok: false,
      errors: { [field]: dictionary("en").contact.errors.generic },
    });
    expect(await db.select().from(contactMessages)).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  test("the fourth message in an hour gets the localized rate-limit error", async () => {
    const { db, deps } = await setup();
    for (let i = 0; i < 3; i++) {
      expect((await handleContactForm(deps, form(valid), "en")).ok).toBe(true);
    }
    const result = await handleContactForm(deps, form(valid), "vi");
    expect(result).toMatchObject({
      ok: false,
      errors: { form: dictionary("vi").contact.errors.rateLimited },
    });
    expect(await db.select().from(contactMessages)).toHaveLength(3);
  });

  test("Turnstile off: no token needed and Cloudflare is not called", async () => {
    const { impl, calls } = turnstileFetch(false);
    const { db, deps } = await setup({ turnstileSecret: null, fetchImpl: impl });
    expect(await handleContactForm(deps, form(valid), "en")).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
    expect(await db.select().from(contactMessages)).toHaveLength(1);
  });

  test("Turnstile on: a passing token is verified with the client ip and the message is saved", async () => {
    const { impl, calls } = turnstileFetch(true);
    const { db, deps } = await setup({ turnstileSecret: "ts-secret", fetchImpl: impl });
    const result = await handleContactForm(
      deps,
      form({ ...valid, [TURNSTILE_FIELD]: "tok" }),
      "en",
    );
    expect(result).toEqual({ ok: true });
    expect(Object.fromEntries(calls[0] ?? [])).toEqual({
      secret: "ts-secret",
      response: "tok",
      remoteip: "203.0.113.9",
    });
    expect(await db.select().from(contactMessages)).toHaveLength(1);
  });

  test("Turnstile on: a failing or missing token is rejected with a localized error and nothing is saved", async () => {
    const { impl } = turnstileFetch(false);
    const { db, deps } = await setup({ turnstileSecret: "ts-secret", fetchImpl: impl });
    const expected = { ok: false, errors: { form: dictionary("fr").contact.errors.turnstile } };
    expect(
      await handleContactForm(deps, form({ ...valid, [TURNSTILE_FIELD]: "bad" }), "fr"),
    ).toMatchObject(expected);
    expect(await handleContactForm(deps, form(valid), "fr")).toMatchObject(expected);
    expect(await db.select().from(contactMessages)).toHaveLength(0);
  });
});
