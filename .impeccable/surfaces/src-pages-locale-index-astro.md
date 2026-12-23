---
version: 1
slug: "src-pages-locale-index-astro"
primary_target: "src/pages/[locale]/index.astro"
related_targets: ["src/pages/404.astro","src/layouts/PublicLayout.astro"]
---

# Home surface brief

Scope: public home `/[locale]/` (en, fr, vi), Experience mode, code-led. 404 and PublicLayout chrome inherit the world.
Audience and job: a recruiter or hiring manager arrives cold from a link and decides within seconds whether to read on. Action: get in touch. Proof: pi-dcp, pi-subagents, pi-tools (real figures only). Constraints: PRODUCT.md accessibility list; no invented claims.
Chosen sketch: `.impeccable/mocks/decision/grounded-label.html` (hand 4, safer register; the owner asked for minimal and aesthetic). It supersedes the boarding pass chosen in hand 3.
Unresolved: contact channel (no email or links in DB yet, so the label's "Get in touch" needs a working target before ship); work thumbnails (the sketch's grey plates need real project imagery or a typographic stand-in).

## Direction contract

THESIS: A quiet gallery wall with one precise label: the name hangs like an exhibition title, a small label says what he is in the language of the page, and the work hangs below with its own labels. It refuses the hello-headline-plus-card-grid portfolio by saying less, set exactly.

OWN-WORLD: Off-white wall, white label cards, near-black ink, one deep green accent used only for the action, the focus outline and the text selection. Light: canvas #f4f4f2, surface #ffffff, ink #161616, muted #5d5d5d, line #dcdcd8, line-strong #161616, accent #2f5d50, accent-ink #ffffff. Dark: canvas #121413, surface #1b1e1c, ink #ededea, muted #a3a7a4, line #2e3330, line-strong #ededea, accent #8cc2b0, accent-ink #121413. Fonts: @fontsource-variable/manrope only (one family by design, as on a gallery wall; weight carries the hierarchy: 600 display, 700 label titles, 400-500 text). Components: the wall label (white block, bold title, availability line, underlined action); work labels (plate, "title, year", one-line caption); text links underlined in place. No shadows, gradients, icons (except the globe on the language button and the sun, moon or monitor on the footer theme button), rules beyond the active-tab underline, or rounded corners. Space is the main material: wide margins, large gaps between hall and works.

STORY: The visitor sees the name, reads the label (full-stack engineer, database to interface with AI features, open to new roles, in the page language), takes the action or moves down to three works with real figures (pi-dcp 94.7%), then writing.

FIRST VIEWPORT: Top line: name left; the section links (Work to Contact) then the language button (globe and current code) right, the current page underlined. Hall: the name at about 112px, weight 600, tight tracking, bottom-aligned at left; the label (about 420px wide) to its right holds the title, availability and "Get in touch". Below a large gap, three works in a row each with plate, "pi-dcp, 2026" and caption. At 320px the label drops under the name at full width and the works stack. Signature interaction: switching locale keeps the wall and reprints only the label with a short view transition. Motion grammar: the label fades in once after the title; static under reduced motion.

FORM: Museum wall label, grounded candidate 4 of my hand-3 ordered list, shown in the safer-register round 4. seed:de62aceb768af941

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
