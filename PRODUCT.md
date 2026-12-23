# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Astro 7 SSR (Node adapter), Tailwind CSS 4, SQLite through Drizzle, Svelte islands only in the admin. Delegated to the v5 plan (`docs/superpowers/plans/2026-12-14-portfolio-v5.md`).

## Users

Primary: **people hiring a full-stack engineer who builds AI-powered products**, mostly recruiters and hiring managers. They arrive cold from a link in an application, LinkedIn or GitHub, skim on desktop or phone, and decide within seconds whether to read on. They need four answers fast: who this is, what role, what kind of work, and proof.

Secondary: **prospective freelance clients** who want a project built. They are welcome, but the site is not organised around them.

Tertiary: developer peers reading the blog. They need a good reading experience and links to source code.

The owner manages all content through `/admin`. That surface is English-only, Operate-mode and out of scope for public design decisions.

## Product Purpose

A personal portfolio, technical blog and résumé for Anthony Hoang, a full-stack engineer who designs and ships web products end to end and, increasingly, the AI features inside them. Success means a hiring visitor leaves knowing the owner's role and the kind of work he does, and takes one action: reads a project, downloads the résumé, or sends a message.

## Positioning

A full-stack engineer who works across **English, French and Vietnamese**, and whose work runs from the database to the interface, including AI features. The three languages are part of the owner's identity, not a reach feature. Every public page and every piece of authored content is published per language, and nothing falls back silently to another language.

Language levels are stated honestly: English and Vietnamese at full working level, French as a working language that is still improving. The site never overstates French fluency.

## Operating Context

- Visitors arrive at locale-prefixed routes (`/en`, `/fr`, `/vi`). Each translation is published independently, so content can exist in one language and not yet in another; a missing translation shows a notice, never English text presented as localized.
- Each visitor gets one language. At `/` it is the one they last picked with the language button, else the language of their country (Vietnam: Vietnamese; France and Monaco: French), else their browser's, else English. A language address always opens as asked, so shared links keep their language.
- Public pages: home, projects (index and detail), blog (index and post), about, résumé (page and localized PDF), contact form.
- The owner decides which languages visitors can see (`/admin/languages`). English is always public. A language that is off leaves the whole public site, and its addresses lead to a public language; its content is kept and stays editable.
- While the owner keeps the opening soon page on (`/admin/site`), visitors see only that page, in the public languages, and the contact form. The signed-in owner sees the real site. It exists so the domain can launch before the content does; it is not an outage page.
- The site follows the device's light or dark setting. One button cycles through system, light and dark, and light or dark is saved in the browser.
- Runs as one Node container on a small server on the owner's LAN first, behind no CDN. Fonts and assets are self-hosted; the content security policy allows no third-party origins.

## Capabilities and Constraints

- All public content comes from the CMS: profile (display name, headline, short intro, availability label, Markdown biography, portrait, public email, links), experience, skill groups, projects (role, dates, featured position, live and source URLs, cover and gallery, Markdown body, tags), posts (Markdown, tags, cover) and résumé (title, description, PDF per language). Designs must work with whatever the owner authors and must not hard-code the owner's copy.
- Content is authored English-first; French and Vietnamese translations are optional per item and published independently, with scheduling.
- Every interface string outside the CMS comes from typed en/fr/vi dictionaries.
- No analytics, comments, public accounts or newsletter. Contact messages are stored before email delivery is attempted.
- **Undecided:** location and remote preference (not shown unless the owner authors it); exact seniority wording.

## Brand Commitments

- The owner's name as authored: Anthony Hoang.
- The site is published in the three working languages. The home label shows one at a time, the language of the page.
- The v4 look (Be Vietnam Pro, five accent presets, the marcoroth.dev reference) is **not** carried over. v5's visual direction is chosen fresh.

## Evidence on Hand

- Profile text in English, French and Vietnamese (headline, short intro, availability, biography) entered in the CMS.
- Background the owner has published before: Electronics Engineering degree, then a full-stack Ruby on Rails bootcamp; core stack Ruby on Rails, React, TypeScript, PostgreSQL and AWS, also Python and Go.
- Planned proof: a mix of employer or client case studies and side or open-source projects (repos, live demos), plus technical writing. Not yet entered on 2026-12-17.
- Not yet supplied: portrait, public email, social links, résumé PDFs.
- Never invent metrics, clients, employers, testimonials, years of experience or outcomes.

## Product Principles

1. **Identity before ornament.** Within seconds a visitor knows who this is, what he builds and where the proof is.
2. **Proof over claims.** Projects show problem, role and outcome; adjectives do not stand in for evidence.
3. **Three languages are a first-class trait, stated honestly.** Translation is part of the owner's identity; never fall back silently, never overstate a level.
4. **One clear next step.** Every page leads to a project, the résumé or contact. Hiring comes first; a freelance enquiry uses the same contact path.
5. **Content-driven resilience.** Layouts survive long French and Vietnamese strings, stacked Vietnamese diacritics, missing translations, and few items or many.

## Accessibility & Inclusion

- WCAG AA contrast in both themes.
- Full keyboard use with visible focus; a skip link first.
- Respect reduced-motion preferences.
- Usable at 320 px width and at 200% zoom, with no horizontal scroll.
- Correct `lang` and `hreflang` per locale; fonts must include Vietnamese glyphs.
