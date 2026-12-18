import type { Locale } from "./locales";
import { type Dictionary, en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";
import { vi } from "./dictionaries/vi";

const dictionaries: Record<Locale, Dictionary> = { en, fr, vi };

/** The public UI strings for a locale. Never falls back: a missing key is a type error. */
export function dictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
