import type { Locale } from "./i18n/locales";

/** Public URL paths. Every public link is built here so a route rename touches one file. */
export const routes = {
  home: (l: Locale) => `/${l}`,
  work: (l: Locale) => `/${l}/projects`,
  project: (l: Locale, slug: string) => `/${l}/projects/${slug}`,
  journal: (l: Locale) => `/${l}/blog`,
  post: (l: Locale, slug: string) => `/${l}/blog/${slug}`,
  about: (l: Locale) => `/${l}/about`,
  resume: (l: Locale) => `/${l}/resume`,
  resumePdf: (l: Locale) => `/${l}/resume.pdf`,
  contact: (l: Locale) => `/${l}/contact`,
} as const;
