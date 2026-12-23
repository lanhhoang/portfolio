import { type Locale, pickLocale } from "../i18n/locales";

/**
 * The visitor's country code as Cloudflare reports it, or null. The header reaches the home box through
 * the tunnel too; `request.cf` covers a Worker whose zone does not add the header. A sender can forge
 * the header, so use it only for a preference.
 */
export function visitorCountry(request: Request): string | null {
  const { cf } = request as Request & { cf?: { country?: string } };
  return (request.headers.get("cf-ipcountry") ?? cf?.country)?.toUpperCase() ?? null;
}

/** The language of a visitor whose address does not name one. */
export function visitorLocale(
  request: Request,
  saved: string | undefined,
  enabled: readonly Locale[],
): Locale {
  return pickLocale({
    saved,
    country: visitorCountry(request),
    acceptLanguage: request.headers.get("accept-language"),
    enabled,
  });
}
