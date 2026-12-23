import type { APIRoute } from "astro";
import { LANGUAGE_COOKIE } from "../lib/i18n/locales";
import { publicLocalesOf } from "../lib/public/languages";
import { visitorLocale } from "../lib/server/visitor";

export const GET: APIRoute = async ({ cookies, locals, request }) => {
  const enabled = await publicLocalesOf(locals);
  const locale = visitorLocale(request, cookies.get(LANGUAGE_COOKIE)?.value, enabled);
  return new Response(null, {
    status: 302,
    headers: {
      location: `/${locale}`,
      vary: "Accept-Language, Cookie",
      "cache-control": "no-store",
    },
  });
};
