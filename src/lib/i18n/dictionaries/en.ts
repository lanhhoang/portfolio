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
  theme: { system: "Theme: system", light: "Theme: light", dark: "Theme: dark" },
  language: {
    label: "Language",
    switchTo: (current: string, next: string) => `${current}, switch to ${next}`,
    unavailable: (current: string) => `${current}, no other language for this page`,
  },
  missing: {
    notice: "This page is not yet available in English.",
    readEnglish: "Read the English version",
  },
  notFound: {
    title: "Page not found",
    body: "This page does not exist or has moved.",
    home: "Go to the home page",
  },
  opening: {
    status: "This site opens soon.",
    note: "I am still preparing the work to show here.",
    action: "Get in touch",
  },
  home: {
    getInTouch: "Get in touch",
    workHeading: "Selected work",
    allWork: "All work",
    emptyWork: "No projects published in English yet.",
    journalHeading: "From the journal",
    allJournal: "All posts",
    emptyJournal: "No posts published in English yet.",
    empty: "Nothing is published yet.",
  },
  work: {
    title: "Work",
    description: "Projects I have built, with the role I played and what shipped.",
    empty: "No projects published in English yet.",
    noMatch: "No projects match your search.",
    live: "Live site",
    source: "Source code",
    role: "Role",
    back: "All work",
    results: "Projects",
  },
  journal: {
    title: "Journal",
    description: "Notes on building products and software.",
    empty: "No posts published in English yet.",
    noMatch: "No posts match your search.",
    updated: (date: string) => `Updated ${date}`,
    back: "All posts",
    results: "Posts",
  },
  search: {
    label: "Search",
    button: "Search",
    clear: "Clear filters",
    tags: "Filter by tag",
    allTags: "All",
  },
  about: {
    title: "About",
    experience: "Experience",
    skills: "Skills",
    contact: "Get in touch",
    portraitAlt: (name: string) => `Portrait of ${name}`,
  },
  resume: {
    title: "Résumé",
    description: "Experience and skills, with a PDF to download.",
    download: "Download the PDF",
    experience: "Experience",
    skills: "Skills",
    noPdf: "No PDF is available in this language.",
  },
  cards: { present: "present" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Elsewhere",
    email: "Email",
  },
  contact: {
    title: "Contact",
    description: "Send me a message about a role, a project or something you read here.",
    heading: "Get in touch",
    intro: "I read every message and usually reply within a few days.",
    name: "Name",
    email: "Email",
    subject: "Subject",
    message: "Message",
    honeypot: "Leave this field empty",
    send: "Send message",
    sentTitle: "Message sent",
    sentBody: "Thank you. Your message has reached me and I will reply by email.",
    errors: {
      required: "This field is required.",
      email: "Enter a valid email address.",
      tooLong: "This is too long.",
      rateLimited: "Too many messages from your network. Please try again in an hour.",
      turnstile: "The anti-spam check failed. Please try again.",
      generic: "Something went wrong. Please try again.",
    },
  },
} as const;

export type Dictionary = DeepWiden<typeof en>;
