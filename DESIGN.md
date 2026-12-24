---
name: Anthony Hoang Portfolio
description: A quiet museum wall of one name, one label, and the work hung below it.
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
  floor-light: "#c6c6c1"
  floor-dark: "#1b1e1c"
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

The public site is a gallery wall. The name hangs large at the bottom left of the first viewport, like an exhibition title. A small white label beside it says what he is, in the language of the page, with one action. The work hangs below it, each piece with its own short label. Nothing else competes for the wall.

The personality is quiet, exact and unhurried. Space is the main material: wide margins, a large gap between the hall and the works, and very few devices. The site refuses the hello-headline-plus-card-grid portfolio by saying less and setting it exactly. Hierarchy comes from weight and size inside one typeface, not from colour, ornament or a second family.

The visitor is a recruiter or hiring manager who decides in seconds. The layout puts identity, role, kind of work and one next step on the first screen, with real proof below it. Verified against the build: the header, the name, the label, the three work labels and the journal rows are all present in `src/pages/[locale]/index.astro`.

**Key Characteristics:**

- One typeface, Manrope Variable, with weight carrying the hierarchy.
- Flat surfaces: a white or dark label card on an off-white or near-black wall. No shadows, no gradients.
- Square corners everywhere. No radius.
- One deep green accent (`#2f5d50` light, `#8cc2b0` dark), used only for a page's main action, the skip link, the focus outline and the text selection.
- Underlined text links as the main interactive device; only the theme control uses an icon.
- One language per page, with missing translations shown as a notice, never silently replaced by English.

## Colors

A near-monochrome wall: warm off-white or near-black, black or light ink, and one deep green used sparingly. The palette is defined as light-dark() pairs on `:root[data-theme]` in `src/styles/global.css`; the frontmatter lists each light and dark value as its own entry.

### Primary

- **Deep Gallery Green** (`#2f5d50` light / `#8cc2b0` dark, tokens `accent`): The only colour that signals action. Used for a page's main action ("Get in touch" on the wall label), the skip link, the focus outline and the text selection background. It is never used for large fills.
- **Green Ink** (`#ffffff` light / `#121413` dark, tokens `accent-ink`): Text placed on the accent, for example the skip link when it is focused.

### Neutral

- **Off-White Wall** (`#f4f4f2` light / `#121413` dark, token `canvas`): The page background.
- **Label White** (`#ffffff` light / `#1b1e1c` dark, token `surface`): The wall label card, the 404 and missing-translation cards, and the header/footer bands sit on the canvas. This is the only raised plane.
- **Near-Black Ink** (`#161616` light / `#ededea` dark, token `ink`): Name, titles, body text.
- **Gallery Grey** (`#5d5d5d` light / `#a3a7a4` dark, token `muted`): Meta lines, summaries, captions, the footer and a language code with no other language to open. Both pairs meet WCAG AA on canvas and surface, as pinned by `test/design/contrast.test.ts`.
- **Hairline Grey** (`#dcdcd8` light / `#2e3330` dark, token `line`): Placeholder plates behind work images that have no cover.
- **Ink Rule** (`#161616` light / `#ededea` dark, token `line-strong`): The UI boundary colour, held to a 3:1 minimum by the contrast test. In the build it drives the scrollbar thumb; it matches ink in both themes.

### Opening Scene

- **Gallery Floor** (`#c6c6c1` light / `#1b1e1c` dark, token `scene-floor`): The floor of the opening soon page, and nothing else. The scene's other tokens (`scene-wall`, `scene-light`, `scene-doorway`, `scene-leaf`, `scene-handle`) reuse the values above. Text on the wall and in the light meets WCAG AA, as pinned by the contrast test.

### Named Rules

**The One Green Rule.** The accent appears only on a page's main action, the skip link, the focus outline and the text selection. If a new element wants green, it is probably wrong.

**The Ink-Only Rule.** Text is ink or muted. The accent is the one exception, and only for a page's main action. No other text colours are introduced.

## Typography

**Display Font:** Manrope Variable (`@fontsource-variable/manrope`, self-hosted, with the Vietnamese subset)
**Body Font:** Manrope Variable (same family)

**Character:** A single geometric-humanist sans. The name is set heavy and tight; the label is set in weights 700 and 450. Manrope's Vietnamese glyphs are part of the reason it was chosen: the site must render stacked diacritics correctly.

### Hierarchy

- **Display** (600, `clamp(3rem, 1.5rem + 6.5vw, 7rem)`, line-height 0.95, letter-spacing -0.035em): The name on the home page and the "404" on the not-found page. The only large type on a page.
- **Title** (600, `clamp(1.5rem, 1.2rem + 1.4vw, 2.25rem)`, line-height 1.1, letter-spacing -0.02em): Section headings such as "Selected work" and "From the journal".
- **Lede** (700, 1.25rem, line-height 1.35): The label's main line and the notice titles.
- **Card title** (700, 1.125rem, line-height 1.75rem): Work and journal entry titles.
- **Body** (450, 1.0625rem, line-height 1.6): Running text, summaries and excerpts. Prose blocks cap at `max-w-prose`.

### Named Rules

**The One Family Rule.** One typeface. Hierarchy is weight and size, never a second family.

**The Vietnamese Leading Rule.** Headings in `lang="vi"` use line-height 1.25 instead of 1.1, so stacked diacritics are not clipped.

**The Tabular Date Rule.** `time` elements use tabular numerals so dates align down the journal list.

## Layout

A single centred column, `max-w-page` (78rem), with gutters that grow with the viewport: 1.25rem on mobile, 2.5rem from 640px, 6rem from 1024px. The header and the footer share these gutters.

The home first viewport is a two-part hall: the name fills the left column and the wall label sits in a fixed 26rem right column (`lg:grid-cols-[1fr_26rem]`), bottom-aligned, with a 6rem gap between them. Below 1024px the grid stacks: the name, then the label at full width.

Work is a three-column grid from 768px (`md:grid-cols-3`) with 3rem column gaps and 8rem before the next section. Below 768px the works stack in one column. The journal list is a two-column row (12rem date, then title and excerpt) from 768px, and stacks below that.

From 768px the header is one row: name on the left, then the section links and the language and theme buttons on the right. Below 768px it is two rows: name and buttons, then the five links at 16px spread across the width (left aligned from 640px). French links may wrap below 360px. The footer sits 8rem below the content.

Vertical rhythm: sections are separated by roughly 5 to 8rem (`pb-20` to `pb-32`) of empty wall. Gaps inside a section are 2.5rem or less.

## Elevation & Depth

Flat. The system uses tonal layering only: the label card (`surface`) is one step lighter than the wall (`canvas`) in light theme and one step lighter in dark theme. No shadows, no `box-shadow`, no blur, no gradients, and no backdrop filters appear anywhere in the built CSS or component templates.

Depth is communicated by the difference between canvas and surface, and by the focus outline (3px accent, 3px offset) when keyboard focus is on an element.

### Named Rules

**The Flat Wall Rule.** Surfaces are flat at rest. The only raised plane is the label card. Do not add shadows to lift anything.

## Shapes

Square. Every box is a rectangle with `border-radius: 0`. The only geometric device is the 1.5px underline under text links and the current page. The theme icons are line drawings with square ends.

Placeholder plates for work are 5:2 rectangles with a 1px inset outline. Work images are `object-cover` to the same 5:2 frame.

Borders are used only where a rule is needed, such as the search input and the focus outline.

## Components

Each component is a plain typographic element. Shape and colour come from the label card and the single accent.

### Wall Label

- **Shape:** Rectangle, 0 radius. Padding 2rem (1.75rem on mobile).
- **Colour:** `surface` background, `ink` text (dark theme: `surface` and `ink` dark values).
- **Content, in order:** the headline in the page language only; availability as medium-weight text; and the action link.
- **Behaviour:** The label fades in once after the title (500ms, one keyframe, `opacity 0 → 1`). It is named `wall-label` so that a locale switch keeps it in place under a 180ms cross-document view transition.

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
- **Rule:** The submit is a text link, not a button box: no fill, no border, no accent. The accent stays with the one action.
- **Behaviour:** A plain `GET` form with no script. A search stays inside the page language, and the results page is not indexed.

### Tag Filter

- **Style:** A row of underlined text links under the search form, set like the header nav: weight 500, a 44px touch target, the current filter underlined at 1.5px (`aria-current`). The first entry, "All", clears the tag. Tag names appear plain, with no `#` and no pill.
- **Behaviour:** Each link keeps the current search; only the tags of public items in the page language are offered. On an article, the same links under the body lead to the filtered list.

### Article

- **Style:** One column capped at `max-w-prose`: a muted date line (tabular numerals; "Updated" only for a later edit on another day), the title at the title scale, the lede, then the stored body in `.prose-body`. A cover or gallery image is a plain square-cornered image, full column width, with no frame or caption chrome.
- **Prose:** Headings at weight 600, links in the ink colour with the 1.5px underline at 6px offset (never the accent), blockquotes with a 3px `line-strong` rule on the left, code on `surface`, square. Code highlighting uses weight and italic only, so no new colour is introduced.
- **Rule:** A project or post shows the same markup in the admin preview and on the public page, so the preview is the real page.

### Language Switcher (Header)

- **Style:** One control after the section links (beside the name below 768px), 44px square: the current language's code at weight 600, centred, so nothing shifts between languages. No icon, border, fill or accent. Hover underlines the code. No flags: a flag names a country, not a language.
- **Behaviour:** A plain link to the same page in the next public language that has it (EN, FR, VI, then EN again). With no other language, on the 404 page and in admin previews, it is muted and not a link. The accessible name and tooltip give the current language and the one a click opens.
- **Hidden:** With only English public there is no button at all, in the header or on the opening soon page.
- **Wrapping:** Below 768px the language and theme buttons sit beside the name, never among the links. A long name wraps in its own space.

### Missing-Translation Notice

- **Style:** A surface card (`max-w-md`, padding 2rem) containing a lede-weight notice and an underlined action to read the English version.
- **Rule:** Shown instead of content whenever a translation does not exist. English text is never presented as localized.

### Theme Button (Header and Opening Soon Page)

- **Style:** One 44 × 44px button right after the language button, with an icon for the current setting: sun for light, moon for dark, monitor for system. Icons are 20px, 1.5px stroke, square ends, in the text colour. No box and no visible text.
- **Behaviour:** Each click moves to the next setting. From system the first click goes to the opposite of what the visitor sees, then the other theme, then system again. Light and dark are saved in local storage; system removes the saved value and follows the device. The accessible name and tooltip state the setting ("Theme: dark"). Hidden until JavaScript runs, with its space reserved.

### Footer

- **Style:** Muted text, rights line on the left, contact links underlined on the right. Sits 8rem below the last section.

### Opening Soon Scene

The one page with a picture. Visitors see it at `/en`, `/fr` and `/vi` (the public ones) while the owner keeps the site closed; it is an opening, not a maintenance notice.

- **Scene:** Flat shapes in palette colours: a lamp hanging from the ceiling over the name, its light widening down the wall, an open door, and the light from the doorway on the floor. No shadows, gradients or outlines beyond the 1.5px door frame. All of it is hidden from screen readers.
- **Text:** Inside the light: the name as the page title, the status in lede weight, the headline, a muted note and the action link to the contact form. Only the theme and language buttons sit outside it, at the top right, in ink. No header or footer.
- **Long names:** The name wraps by word inside the light, which holds about eight letters per line; a longer single word ("Christopher") breaks inside the word instead of leaving the light.
- **Small screens:** Below 1024px the door moves under the text, at the right.
- **Motion:** One moment, once per page load: the lamp's light widens while the door opens and the light spreads across the floor. All three start at 0.5s, last 2.6s and share `cubic-bezier(0.16, 1, 0.3, 1)`. The text never moves. With reduced motion the finished scene shows at once.

## Do's and Don'ts

### Do:

- **Do** set every heading in Manrope Variable at weight 600, with the tight tracking of the display and title scales.
- **Do** use the wall label, with its surface card, for the identity statement, in the page language only.
- **Do** keep the accent to a page's main action, the skip link, the focus outline and the text selection.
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
- **Don't** add section eyebrows or kicker labels above headings.
- **Don't** add horizontal rules or dividers. Separation comes from space and the surface card.
- **Don't** add icons, glyph markers or decorative shapes beside links or labels. The theme control is the only exception, and the opening soon scene is the only picture made of shapes. Do not carry its lamp, door or light to another page.
- **Don't** use emoji in the interface, public or admin. Icons are inline SVG in the text colour. Emoji the owner writes in content are shown as written.
