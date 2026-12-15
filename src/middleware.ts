import { defineMiddleware } from "astro:middleware";
import { isLocale, LOCALE_COOKIE } from "./lib/i18n/locales";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const onRequest = defineMiddleware(async (context, next) => {
  const param = context.params.locale;
  if (param !== undefined && !isLocale(param)) {
    return new Response(null, { status: 404 });
  }
  context.locals.locale = param ?? null;

  const response = await next();
  if (param !== undefined && response.ok) {
    response.headers.append(
      "set-cookie",
      `${LOCALE_COOKIE}=${param}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`,
    );
  }
  return response;
});
