import { describe, expect, test } from "vitest";
import { TURNSTILE_VERIFY_URL, verifyTurnstile } from "../../src/lib/server/turnstile";

function fakeFetch(result: Response | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (result instanceof Error) throw result;
    return result;
  }) as typeof fetch;
  return { impl, calls };
}

describe("verifyTurnstile", () => {
  test("posts secret, token and ip to siteverify and accepts success", async () => {
    const { impl, calls } = fakeFetch(Response.json({ success: true }));
    expect(await verifyTurnstile("secret-1", "token-1", "203.0.113.9", impl)).toBe(true);
    expect(calls[0]?.url).toBe(TURNSTILE_VERIFY_URL);
    expect(TURNSTILE_VERIFY_URL).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(calls[0]?.init.method).toBe("POST");
    const body = calls[0]?.init.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({
      secret: "secret-1",
      response: "token-1",
      remoteip: "203.0.113.9",
    });
  });

  test("rejects a failed verification, an HTTP error and a network error", async () => {
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(Response.json({ success: false })).impl),
    ).toBe(false);
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(new Response("x", { status: 500 })).impl),
    ).toBe(false);
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(new TypeError("fetch failed")).impl),
    ).toBe(false);
  });

  test("rejects an empty token without calling Cloudflare", async () => {
    const { impl, calls } = fakeFetch(Response.json({ success: true }));
    expect(await verifyTurnstile("s", "", "ip", impl)).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
