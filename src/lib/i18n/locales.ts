export const LOCALES = ["en", "fr", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  vi: "Tiếng Việt",
};

/** RFC 9110 qvalue: 0 to 1 with up to three decimals. */
const Q_VALUE = /^(0(\.\d{0,3})?|1(\.0{0,3})?)$/;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Cookie wins if valid, then the first supported Accept-Language tag by q-value (primary subtag), then "en". */
export function pickLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(cookie)) return cookie;
  const ranked: { locale: Locale; q: number; index: number }[] = [];
  for (const [index, part] of (acceptLanguage ?? "").split(",").entries()) {
    const [tag = "", ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isLocale(primary)) continue;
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
