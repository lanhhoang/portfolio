import type { Dictionary } from "./en";

export const fr: Dictionary = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Aller au contenu principal", mainNav: "Principale" },
  nav: {
    work: "Réalisations",
    journal: "Journal",
    about: "À propos",
    resume: "CV",
    contact: "Contact",
  },
  theme: { toggle: "Thème sombre" },
  language: { label: "Langue", unavailable: "non disponible dans cette langue" },
  missing: {
    notice: "Cette page n’est pas encore disponible en français.",
    readEnglish: "Lire la version anglaise",
  },
  notFound: {
    title: "Page introuvable",
    body: "Cette page n’existe pas ou a été déplacée.",
    home: "Aller à l’accueil",
  },
  home: {
    getInTouch: "Me contacter",
    alsoIn: "Dans mes autres langues",
    workHeading: "Réalisations choisies",
    allWork: "Toutes les réalisations",
    emptyWork: "Aucun projet publié en français pour l’instant.",
    journalHeading: "Dans le journal",
    allJournal: "Tous les articles",
    emptyJournal: "Aucun article publié en français pour l’instant.",
    empty: "Rien n’est encore publié.",
  },
  cards: { present: "aujourd’hui" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Ailleurs",
    email: "E-mail",
  },
};
