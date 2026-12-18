/** Same shape as T, every string widened to `string` (functions keep their parameters). */
type DeepWiden<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: DeepWiden<T[K]> };

export const en = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Skip to main content", mainNav: "Main" },
  nav: {
    work: "Work",
    journal: "Journal",
    about: "About",
    resume: "Résumé",
    contact: "Contact",
  },
  theme: { toggle: "Dark theme" },
  language: { label: "Language", unavailable: "not available in this language" },
  missing: {
    notice: "This page is not yet available in English.",
    readEnglish: "Read the English version",
  },
  notFound: {
    title: "Page not found",
    body: "This page does not exist or has moved.",
    home: "Go to the home page",
  },
  home: {
    getInTouch: "Get in touch",
    alsoIn: "In my other languages",
    workHeading: "Selected work",
    allWork: "All work",
    emptyWork: "No projects published in English yet.",
    journalHeading: "From the journal",
    allJournal: "All posts",
    emptyJournal: "No posts published in English yet.",
    empty: "Nothing is published yet.",
  },
  cards: { present: "present" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Elsewhere",
    email: "Email",
  },
} as const;

export type Dictionary = DeepWiden<typeof en>;
