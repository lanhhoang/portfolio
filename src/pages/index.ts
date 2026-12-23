import type { APIRoute } from "astro";
import { LOCALE_COOKIE, LOCALES } from "../lib/i18n/locales";
import { visitorLocale } from "../lib/server/visitor";

export const GET: APIRoute = ({ cookies, request }) => {
  const locale = visitorLocale(request, cookies.get(LOCALE_COOKIE)?.value, LOCALES);
  return new Response(null, {
    status: 302,
    headers: {
      location: `/${locale}`,
      vary: "Accept-Language, Cookie",
      "cache-control": "no-store",
    },
  });
};
