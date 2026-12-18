---
name: Anthony Hoang Portfolio
description: A quiet museum wall of one name, one label in three languages, and the work hung below it.
colors:
  canvas-light: "#f4f4f2"
  canvas-dark: "#121413"
  surface-light: "#ffffff"
  surface-dark: "#1b1e1c"
  ink-light: "#161616"
  ink-dark: "#ededea"
  muted-light: "#5d5d5d"
  muted-dark: "#a3a7a4"
  line-light: "#dcdcd8"
  line-dark: "#2e3330"
  line-strong-light: "#161616"
  line-strong-dark: "#ededea"
  accent-light: "#2f5d50"
  accent-dark: "#8cc2b0"
  accent-ink-light: "#ffffff"
  accent-ink-dark: "#121413"
typography:
  display:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3rem, 1.5rem + 6.5vw, 7rem)"
    fontWeight: 600
    lineHeight: 0.95
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.2rem + 1.4vw, 2.25rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  lede:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0em"
  card-title:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: "1.75rem"
    letterSpacing: "0em"
  body:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 450
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.6
    letterSpacing: "0.1em"
rounded:
  none: "0px"
spacing:
  gutter-mobile: "1.25rem"
  gutter-tablet: "2.5rem"
  gutter-desktop: "6rem"
  section-gap: "8rem"
  wall-pad-mobile: "1.75rem"
  wall-pad: "2rem"
components:
  wall-label:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    padding: "2rem"
  wall-label-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    padding: "2rem"
  language-tag:
    textColor: "{colors.accent-light}"
    typography: "{typography.label}"
  language-tag-dark:
    textColor: "{colors.accent-dark}"
    typography: "{typography.label}"
  action-link:
    textColor: "{colors.accent-light}"
    typography: "{typography.lede}"
  action-link-dark:
    textColor: "{colors.accent-dark}"
    typography: "{typography.lede}"
  work-label:
    backgroundColor: "{colors.line-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.card-title}"
  work-label-dark:
    backgroundColor: "{colors.line-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.card-title}"
---

# Design System: Anthony Hoang Portfolio

## Overview

**Creative North Star: "The Museum Wall Label"**

The public site is a gallery wall. The name hangs large at the bottom left of the first viewport, like an exhibition title. A small white label beside it says what he is, in English, French and Vietnamese, with one action. The work hangs below it, each piece with its own short label. Nothing else competes for the wall.

The personality is quiet, exact and unhurried. Space is the main material: wide margins, a large gap between the hall and the works, and very few devices. The site refuses the hello-headline-plus-card-grid portfolio by saying less and setting it exactly. Hierarchy comes from weight and size inside one typeface, not from colour, ornament or a second family.

The visitor is a recruiter or hiring manager who decides in seconds. The layout puts identity, role, kind of work and one next step on the first screen, with real proof below it. Verified against the build: the header, the name, the label, the three work labels and the journal rows are all present in `src/pages/[locale]/index.astro` and render as shown in `.impeccable/review/desktop.png` and `mobile.png`.

**Key Characteristics:**

- One typeface, Manrope Variable, with weight carrying the hierarchy.
- Flat surfaces: a white or dark label card on an off-white or near-black wall. No shadows, no gradients.
- Square corners everywhere. No radius.
- One deep green accent (`#2f5d50` light, `#8cc2b0` dark), used only for language tags and the action.
- Underlined text links as the only interactive device.
- Three languages stated as identity, with missing translations shown as a notice, never silently replaced by English.

## Colors

A near-monochrome wall: warm off-white or near-black, black or light ink, and one deep green used sparingly. The palette is defined as light-dark() pairs on `:root[data-theme]` in `src/styles/global.css`; the frontmatter lists each light and dark value as its own entry.

### Primary

- **Deep Gallery Green** (`#2f5d50` light / `#8cc2b0` dark, tokens `accent`): The only colour that signals action or language. Used for the language tags (EN, FR, VI) on the wall label, the "Get in touch" action, the focus outline and the text selection background. It is never used for large fills.
- **Green Ink** (`#ffffff` light / `#121413` dark, tokens `accent-ink`): Text placed on the accent, for example the skip link when it is focused.

### Neutral

- **Off-White Wall** (`#f4f4f2` light / `#121413` dark, token `canvas`): The page background.
- **Label White** (`#ffffff` light / `#1b1e1c` dark, token `surface`): The wall label card, the 404 and missing-translation cards, and the header/footer bands sit on the canvas. This is the only raised plane.
- **Near-Black Ink** (`#161616` light / `#ededea` dark, token `ink`): Name, titles, body text.
- **Gallery Grey** (`#5d5d5d` light / `#a3a7a4` dark, token `muted`): Meta lines, summaries, captions, the footer and inactive locale codes. Both pairs meet WCAG AA on canvas and surface, as pinned by `test/design/contrast.test.ts`.
- **Hairline Grey** (`#dcdcd8` light / `#2e3330` dark, token `line`): Placeholder plates behind work images that have no cover.
- **Ink Rule** (`#161616` light / `#ededea` dark, token `line-strong`): The UI boundary colour, held to a 3:1 minimum by the contrast test. In the build it drives the scrollbar thumb; it matches ink in both themes.

### Named Rules

**The One Green Rule.** The accent appears only on language codes and the single action in the wall label. If a new element wants green, it is probably wrong.

**The Ink-Only Rule.** Text is ink or muted. The accent is the one exception, and only for language codes and the action. No other text colours are introduced.

## Typography

**Display Font:** Manrope Variable (`@fontsource-variable/manrope`, self-hosted, with the Vietnamese subset)
**Body Font:** Manrope Variable (same family)
**Label Font:** Manrope Variable (same family, uppercase only for language codes)

**Character:** A single geometric-humanist sans. The name is set heavy and tight; the label is set in weights 700 and 450. Manrope's Vietnamese glyphs are part of the reason it was chosen: the site must render stacked diacritics correctly.

### Hierarchy

- **Display** (600, `clamp(3rem, 1.5rem + 6.5vw, 7rem)`, line-height 0.95, letter-spacing -0.035em): The name on the home page and the "404" on the not-found page. The only large type on a page.
- **Title** (600, `clamp(1.5rem, 1.2rem + 1.4vw, 2.25rem)`, line-height 1.1, letter-spacing -0.02em): Section headings such as "Selected work" and "From the journal".
- **Lede** (700, 1.25rem, line-height 1.35): The label's main line and the notice titles.
- **Card title** (700, 1.125rem, line-height 1.75rem): Work and journal entry titles.
- **Body** (450, 1.0625rem, line-height 1.6): Running text, summaries and excerpts. Prose blocks cap at `max-w-prose`.
- **Label** (700, 0.75rem, letter-spacing 0.1em, uppercase): Language codes only (EN, FR, VI).

### Named Rules

**The One Family Rule.** One typeface. Hierarchy is weight and size, never a second family.

**The Vietnamese Leading Rule.** Headings in `lang="vi"` use line-height 1.25 instead of 1.1, so stacked diacritics are not clipped.

**The Tabular Date Rule.** `time` elements use tabular numerals so dates align down the journal list.

## Layout

A single centred column, `max-w-page` (78rem), with gutters that grow with the viewport: 1.25rem on mobile, 2.5rem from 640px, 6rem from 1024px. The header and the footer share these gutters.

The home first viewport is a two-part hall: the name fills the left column and the wall label sits in a fixed 26rem right column (`lg:grid-cols-[1fr_26rem]`), bottom-aligned, with a 6rem gap between them. Below 1024px the grid stacks: the name, then the label at full width.

Work is a three-column grid from 768px (`md:grid-cols-3`) with 3rem column gaps and 8rem before the next section. Below 768px the works stack in one column. The journal list is a two-column row (12rem date, then title and excerpt) from 768px, and stacks below that.

The header is one flex row: name on the left, locale codes, then the main nav wrapping onto its own line on small screens. The footer sits 8rem below the content.

Vertical rhythm: sections are separated by roughly 5 to 8rem (`pb-20` to `pb-32`) of empty wall. Gaps inside a section are 2.5rem or less.

## Elevation & Depth

Flat. The system uses tonal layering only: the label card (`surface`) is one step lighter than the wall (`canvas`) in light theme and one step lighter in dark theme. No shadows, no `box-shadow`, no blur, no gradients, and no backdrop filters appear anywhere in the built CSS or component templates.

Depth is communicated by the difference between canvas and surface, and by the focus outline (3px accent, 3px offset) when keyboard focus is on an element.

### Named Rules

**The Flat Wall Rule.** Surfaces are flat at rest. The only raised plane is the label card. Do not add shadows to lift anything.

## Shapes

Square. Every box is a rectangle with `border-radius: 0`. The only geometric device is the 1.5px underline under text links and the active locale code, and a 10px square outline used as the dark-theme indicator in the footer toggle.

Placeholder plates for work are 5:2 rectangles with a 1px inset outline. Work images are `object-cover` to the same 5:2 frame.

Borders are used only where a rule is needed: the theme toggle's square indicator (1.5px border), and the focus outline.

## Components

Each component is a plain typographic element. Shape and colour come from the label card and the single accent.

### Wall Label

- **Shape:** Rectangle, 0 radius. Padding 2rem (1.75rem on mobile).
- **Colour:** `surface` background, `ink` text (dark theme: `surface` and `ink` dark values).
- **Content, in order:** the headline in the owner's current language, prefixed by a language tag; the same headline in other languages as caption lines, each with its own tag and muted; availability as medium-weight text; and the action link.
- **Behaviour:** The label fades in once after the title (500ms, one keyframe, `opacity 0 → 1`). It is named `wall-label` so that a locale switch keeps it in place under a 180ms cross-document view transition.

### Language Tag

- **Style:** Uppercase two-letter code, 0.75rem, weight 700, letter-spacing 0.1em, accent colour, inline before the text it labels.
- **Rule:** Used only inside the wall label and its caption lines. It is a language code, not a section eyebrow.

### Action Link (Get in Touch)

- **Style:** Accent text, weight 700, 1.5px underline offset 6px, minimum height 44px.
- **Behaviour:** Links to `mailto:` when a public email exists, otherwise to the contact page. Colour changes over 120ms, only when motion is allowed.

### Work Label

- **Style:** A 5:2 plate, then the title in card-title weight, followed by `, period` in muted weight 500 on the same line, then a one-line summary in muted body text.
- **State:** Hover underlines the title. The whole card is the link via an absolute overlay.

### Journal Row

- **Style:** A two-column row: date in muted body text on the left (tabular numerals), then the title in card-title weight and the excerpt in muted text on the right. Separated only by spacing, not a rule.

### Search Form

- **Style:** A single row on the list pages (`/projects`, `/blog`), inside a `<search>` landmark: a square input (1px `line-strong` border, `canvas` fill, 44px minimum height, hidden label for screen readers), then the submit as underlined text in weight 500 (1.5px underline, offset 6px), and a "Clear filters" link in the same style only while a search or tag is active.
- **Rule:** The submit is a text link, not a button box: no fill, no border, no accent. The accent stays with the language tags and the one action.
- **Behaviour:** A plain `GET` form with no script. A search stays inside the page language, and the results page is not indexed.

### Tag Filter

- **Style:** A row of underlined text links under the search form, set like the header nav: weight 500, a 44px touch target, the current filter underlined at 1.5px (`aria-current`). The first entry, "All", clears the tag. Tag names appear plain, with no `#` and no pill.
- **Behaviour:** Each link keeps the current search; only the tags of public items in the page language are offered. On an article, the same links under the body lead to the filtered list.

### Article

- **Style:** One column capped at `max-w-prose`: a muted date line (tabular numerals; "Updated" only for a later edit on another day), the title at the title scale, the lede, then the stored body in `.prose-body`. A cover or gallery image is a plain square-cornered image, full column width, with no frame or caption chrome.
- **Prose:** Headings at weight 600, links in the ink colour with the 1.5px underline at 6px offset (never the accent), blockquotes with a 3px `line-strong` rule on the left, code on `surface`, square. Code highlighting uses weight and italic only, so no new colour is introduced.
- **Rule:** A project or post shows the same markup in the admin preview and on the public page, so the preview is the real page.

### Language Switcher (Header)

- **Style:** Three codes (EN, FR, VI) in one row, weight 500 when linked, weight 600 with an underline when current, and muted with `abbr` when unavailable.
- **Behaviour:** Unavailable languages are not links; they carry a screen-reader note.

### Missing-Translation Notice

- **Style:** A surface card (`max-w-md`, padding 2rem) containing a lede-weight notice and an underlined action to read the English version.
- **Rule:** Shown instead of content whenever a translation does not exist. English text is never presented as localized.

### Theme Toggle (Footer)

- **Style:** A square outline (10px, 1.5px border) followed by "Dark theme"; the square fills when dark theme is active.
- **Behaviour:** Hidden until JavaScript runs. Saves the visitor's override to local storage. Otherwise the page follows the system preference.

### Footer

- **Style:** Muted text, rights line on the left and the theme toggle beside it, contact links underlined on the right. Sits 8rem below the last section.

## Do's and Don'ts

### Do:

- **Do** set every heading in Manrope Variable at weight 600, with the tight tracking of the display and title scales.
- **Do** use the wall label, with its surface card and its language tag, for any identity statement that must appear in more than one language.
- **Do** keep the accent to the language tags and the single action. The accent is the only colour that signals a link or a language.
- **Do** use underlined text as the link device. It is the world's native affordance, used in the header, the footer and the work list.
- **Do** keep the 404 on the hall layout: a large display numeral on the left and the label card on the right.
- **Do** show a missing-translation notice in place of content when a translation is not published.
- **Do** keep all motion inside `prefers-reduced-motion: no-preference`, as the global stylesheet does.

### Don't:

- **Don't** add `box-shadow`, gradients, backdrop blur or any depth effect. Depth is tonal only.
- **Don't** add rounded corners or radius utilities. Every box is square.
- **Don't** introduce a second typeface, including system display faces, to create contrast.
- **Don't** use the accent as a fill, a header band or a decorative background.
- **Don't** fall back silently to English on a non-English page.
- **Don't** add section eyebrows or kicker labels above headings. The language tag is reserved for language codes in the wall label.
- **Don't** add horizontal rules or dividers. Separation comes from space and the surface card.
- **Don't** add icons, glyph markers or decorative shapes beside links or labels.
