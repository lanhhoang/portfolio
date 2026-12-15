import type { APIRoute } from "astro";
import { LOCALE_COOKIE, pickLocale } from "../lib/i18n/locales";

export const GET: APIRoute = ({ cookies, request }) => {
  const locale = pickLocale(
    cookies.get(LOCALE_COOKIE)?.value,
    request.headers.get("accept-language"),
  );
  return new Response(null, {
    status: 302,
    headers: {
      location: `/${locale}`,
      vary: "Accept-Language, Cookie",
      "cache-control": "no-store",
    },
  });
};
