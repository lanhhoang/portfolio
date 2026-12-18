import { afterEach, describe, expect, test, vi } from "vitest";
import {
  consoleMailer,
  MAIL_TIMEOUT_MS,
  RESEND_ENDPOINT,
  resendMailer,
} from "../../src/lib/server/mailer";

type Call = { url: string; init: RequestInit };

function fakeFetch(response: Response | Error) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (response instanceof Error) throw response;
    return response;
  }) as typeof fetch;
  return { impl, calls };
}

afterEach(() => vi.restoreAllMocks());

describe("resendMailer", () => {
  test("posts the message to Resend with bearer auth, JSON body and a 10 second timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { impl, calls } = fakeFetch(new Response('{"id":"abc"}', { status: 200 }));
    await resendMailer("re_test_key", "Portfolio <portfolio@example.com>", impl).send({
      to: "owner@example.com",
      subject: "[Portfolio] Hello",
      text: "Body text",
      replyTo: "visitor@example.com",
    });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(RESEND_ENDPOINT);
    expect(RESEND_ENDPOINT).toBe("https://api.resend.com/emails");
    expect(call?.init.method).toBe("POST");
    expect(call?.init.headers).toEqual({
      Authorization: "Bearer re_test_key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(call?.init.body))).toEqual({
      from: "Portfolio <portfolio@example.com>",
      to: ["owner@example.com"],
      subject: "[Portfolio] Hello",
      text: "Body text",
      reply_to: "visitor@example.com",
    });
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(MAIL_TIMEOUT_MS);
    expect(MAIL_TIMEOUT_MS).toBe(10_000);
  });

  test("omits reply_to when the message has none", async () => {
    const { impl, calls } = fakeFetch(new Response("{}", { status: 200 }));
    await resendMailer("k", "f@example.com", impl).send({
      to: "o@example.com",
      subject: "s",
      text: "t",
    });
    expect(JSON.parse(String(calls[0]?.init.body))).not.toHaveProperty("reply_to");
  });

  test("throws with the status and Resend's message when the API rejects the mail", async () => {
    const { impl } = fakeFetch(
      new Response(
        '{"statusCode":422,"name":"validation_error","message":"Invalid `from` field."}',
        { status: 422 },
      ),
    );
    await expect(
      resendMailer("k", "bad", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow("Resend responded 422: Invalid `from` field.");
  });

  test("throws on a non-JSON error body with the status only", async () => {
    const { impl } = fakeFetch(new Response("Bad gateway", { status: 502 }));
    await expect(
      resendMailer("k", "f", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow(/^Resend responded 502$/);
  });

  test("passes network errors through", async () => {
    const { impl } = fakeFetch(new TypeError("fetch failed"));
    await expect(
      resendMailer("k", "f", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow("fetch failed");
  });
});

describe("consoleMailer", () => {
  test("logs the recipient and subject and never the body", async () => {
    const lines: string[] = [];
    const capture = (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    };
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation(capture);
    }
    await consoleMailer().send({
      to: "owner@example.com",
      subject: "[Portfolio] Hello",
      text: "SECRET-BODY-TEXT",
      replyTo: "visitor@example.com",
    });
    expect(lines).toEqual(["mail to owner@example.com: [Portfolio] Hello"]);
    expect(lines.join("\n")).not.toContain("SECRET-BODY-TEXT");
  });
});
