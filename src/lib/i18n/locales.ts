export const LOCALES = ["en", "fr", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
/** The language the visitor clicked; only `POST /language` sets it. */
export const LANGUAGE_COOKIE = "language";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  vi: "Tiếng Việt",
};

/** The only countries that decide a language. A Map, so a forged value like "constructor" finds nothing. */
const COUNTRY_LOCALES: ReadonlyMap<string, Locale> = new Map([
  ["VN", "vi"],
  ["FR", "fr"],
  ["MC", "fr"],
]);

/** RFC 9110 qvalue: 0 to 1 with up to three decimals. */
const Q_VALUE = /^(0(\.\d{0,3})?|1(\.0{0,3})?)$/;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/**
 * The first enabled language of: the saved one, the country's, the Accept-Language tags by q-value
 * (primary subtag). Otherwise "en".
 */
export function pickLocale({
  saved,
  country,
  acceptLanguage,
  enabled,
}: {
  saved?: string;
  country?: string | null;
  acceptLanguage: string | null;
  enabled: readonly Locale[];
}): Locale {
  const isEnabled = (value: unknown): value is Locale => isLocale(value) && enabled.includes(value);
  if (isEnabled(saved)) return saved;
  const byCountry = COUNTRY_LOCALES.get(country ?? "");
  if (isEnabled(byCountry)) return byCountry;
  const ranked: { locale: Locale; q: number; index: number }[] = [];
  for (const [index, part] of (acceptLanguage ?? "").split(",").entries()) {
    const [tag = "", ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isEnabled(primary)) continue;
    let q = 1;
    for (const param of params) {
      const [key = "", raw = ""] = param.split("=");
      const value = raw.trim();
      if (key.trim().toLowerCase() === "q") q = Q_VALUE.test(value) ? Number(value) : 0;
    }
    if (q > 0) ranked.push({ locale: primary, q, index });
  }
  ranked.sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked[0]?.locale ?? DEFAULT_LOCALE;
}
