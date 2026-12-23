import type { APIContext } from "astro";
import { expect, test } from "vitest";
import type { Locale } from "../../src/lib/i18n/locales";
import { GET as root } from "../../src/pages/index";
import { POST as saveLanguage } from "../../src/pages/language";

function context(
  headers: Record<string, string>,
  cookies: Record<string, string> = {},
  locals: Partial<App.Locals> = {},
): APIContext {
  return {
    locals,
    request: new Request("http://localhost/", { headers }),
    cookies: {
      get: (name: string) => (cookies[name] ? { value: cookies[name] } : undefined),
    },
  } as unknown as APIContext;
}

test("root redirects to the saved language, then the country, then Accept-Language, then en", async () => {
  const saved = await root(context({ "accept-language": "fr" }, { language: "vi" }));
  expect(saved.status).toBe(302);
  expect(saved.headers.get("location")).toBe("/vi");
  expect(saved.headers.get("vary")).toBe("Accept-Language, Cookie");

  const country = await root(context({ "accept-language": "fr", "cf-ipcountry": "VN" }));
  expect(country.status).toBe(302);
  expect(country.headers.get("location")).toBe("/vi");
  expect(country.headers.get("cache-control")).toBe("no-store");

  const header = await root(context({ "accept-language": "fr-CA,fr;q=0.9" }));
  expect(header.headers.get("location")).toBe("/fr");

  // The old cookie was set by merely opening a page, so it is not a choice.
  const old = await root(context({}, { locale: "vi" }));
  expect(old.headers.get("location")).toBe("/en");

  const none = await root(context({}));
  expect(none.headers.get("location")).toBe("/en");
});

test("root never opens a language that is turned off", async () => {
  const only = (...enabled: Locale[]) => ({ publicLocales: async () => enabled });
  const headers = { "accept-language": "vi, fr;q=0.5", "cf-ipcountry": "VN" };
  const next = await root(context(headers, {}, only("en", "fr")));
  expect(next.headers.get("location")).toBe("/fr");
  const saved = await root(context({}, { language: "vi" }, only("en", "fr")));
  expect(saved.headers.get("location")).toBe("/en");
});

const post = (body?: BodyInit, headers?: HeadersInit) =>
  saveLanguage({
    request: new Request("http://localhost/language", { method: "POST", body, headers }),
  } as unknown as APIContext);

test("a clicked language is saved in a year-long cookie", async () => {
  const response = await post(new URLSearchParams({ language: "fr" }));
  expect(response.status).toBe(204);
  expect(response.headers.get("set-cookie")).toBe(
    "language=fr; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test.each<[string, BodyInit | undefined, HeadersInit?]>([
  ["an unknown language", new URLSearchParams({ language: "de" })],
  ["an empty form", new URLSearchParams()],
  ["no body", undefined],
  ["JSON", '{"language":"fr"}', { "content-type": "application/json" }],
  ["a body longer than any real one", `language=fr&x=${"a".repeat(2000)}`],
])("saving a language refuses %s", async (_, body, headers) => {
  const response = await post(body, headers);
  expect(response.status).toBe(400);
  expect(response.headers.get("set-cookie")).toBeNull();
});

test("saving a language stops reading a body that is too long", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent++;
      controller.enqueue(new Uint8Array(512));
    },
  });
  const request = new Request("http://localhost/language", {
    method: "POST",
    body: endless,
    duplex: "half",
  } as RequestInit);
  const response = await saveLanguage({ request } as unknown as APIContext);
  expect(response.status).toBe(400);
  expect(sent).toBeLessThan(10);
});
