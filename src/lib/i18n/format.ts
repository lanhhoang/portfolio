import type { Locale } from "./locales";

/** Long date in UTC, e.g. "June 1, 2026", "1 juin 2026", "1 tháng 6, 2026". */
export function formatDate(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/** "YYYY-MM" or "YYYY-MM-DD" as a short month and year, e.g. "Mar 2024", "mars 2024", "thg 3 2024". */
export function formatYearMonth(value: string, locale: Locale): string {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/** "Mar 2024 – Present"; null start → "". */
export function formatPeriod(
  start: string | null,
  end: string | null,
  locale: Locale,
  present: string,
): string {
  if (start === null) return end === null ? "" : formatYearMonth(end, locale);
  return `${formatYearMonth(start, locale)} – ${end === null ? present : formatYearMonth(end, locale)}`;
}

/** ISO date for <time datetime>. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
