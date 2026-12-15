import type { APIContext } from "astro";
import { expect, test } from "vitest";
import { GET as healthz } from "../../src/pages/healthz";
import { GET as root } from "../../src/pages/index";

function context(headers: Record<string, string>, cookie?: string): APIContext {
  return {
    request: new Request("http://localhost/", { headers }),
    cookies: {
      get: (name: string) => (name === "locale" && cookie ? { value: cookie } : undefined),
    },
  } as unknown as APIContext;
}

test("root redirects to the cookie locale, then Accept-Language, then en", async () => {
  const saved = await root(context({ "accept-language": "fr" }, "vi"));
  expect(saved.status).toBe(302);
  expect(saved.headers.get("location")).toBe("/vi");
  expect(saved.headers.get("vary")).toBe("Accept-Language, Cookie");

  const header = await root(context({ "accept-language": "fr-CA,fr;q=0.9" }));
  expect(header.headers.get("location")).toBe("/fr");

  const none = await root(context({}));
  expect(none.headers.get("location")).toBe("/en");
});

test("healthz answers ok without caching", async () => {
  const response = await healthz({} as APIContext);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
