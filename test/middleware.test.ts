import type { APIContext, MiddlewareNext } from "astro";
import { expect, test } from "vitest";
import { onRequest } from "../src/middleware";

function context(locale: string | undefined): APIContext {
  return { params: { locale }, locals: {} } as unknown as APIContext;
}

const ok: MiddlewareNext = async () => new Response("page");

test("middleware 404s unknown locales without rendering the page", async () => {
  for (const locale of ["zz", "de", "EN"]) {
    let rendered = false;
    const response = await onRequest(context(locale), async () => {
      rendered = true;
      return new Response("page");
    });
    expect((response as Response).status).toBe(404);
    expect(rendered).toBe(false);
  }
});

test("middleware saves a valid locale in a year-long cookie", async () => {
  const ctx = context("fr");
  const response = (await onRequest(ctx, ok)) as Response;
  expect(ctx.locals.locale).toBe("fr");
  expect(response.headers.get("set-cookie")).toBe(
    "locale=fr; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test("middleware leaves non-locale routes and failed responses without a cookie", async () => {
  const plain = context(undefined);
  const response = (await onRequest(plain, ok)) as Response;
  expect(plain.locals.locale).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();

  const missing = (await onRequest(
    context("vi"),
    async () => new Response(null, { status: 404 }),
  )) as Response;
  expect(missing.headers.get("set-cookie")).toBeNull();
});
