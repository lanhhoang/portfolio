---
version: 1
slug: "src-pages-locale-index-astro"
primary_target: "src/pages/[locale]/index.astro"
related_targets: ["src/pages/404.astro","src/layouts/PublicLayout.astro"]
---

# Home surface brief

Scope: public home `/[locale]/` (en, fr, vi), Experience mode, code-led. 404 and PublicLayout chrome inherit the world.
Audience and job: a recruiter or hiring manager arrives cold from a link and decides within seconds whether to read on. Action: get in touch. Proof: pi-dcp, pi-subagents, pi-tools (real figures only). Constraints: PRODUCT.md accessibility list; no invented claims.
Chosen sketch: `.impeccable/mocks/decision/assigned-r2.html` (composition the build matches; its Red Hat faces are swapped for the fonts below because they lack U+1EA0-1EF1).
Unresolved: location field (owner undecided, render "to be confirmed" in the inferred style or hide); contact channel (no email or links in DB yet, so the stub needs a working target before ship).

## Direction contract

THESIS: The visitor is handed a boarding pass for one engineer: passenger, route (Database → AI features → Interface), languages and status printed as fields on a working document. It refuses the hello-headline-plus-card-grid portfolio.

OWN-WORLD: A grey counter ground with white ticket stock, a dark perforated stub, small mono field labels above large values, and one blue route rule. Light: canvas #e9ecef, surface #ffffff, ink #101820, muted #56616b, line #c8ced4, line-strong #101820, accent #1f5eff, accent-ink #ffffff. Dark: canvas #0b1016, surface #151c24, ink #eef1f4, muted #9aa6b1, line #2a3440, line-strong #eef1f4, accent #7a9dff, accent-ink #0b1016. Fonts: @fontsource-variable/archivo (values, display, body; wdth+wght) and @fontsource-variable/chivo-mono (field labels, codes). Components: label/value fields on one baseline grid, a dashed tear line, segment strips with a left accent bar, mono locale tabs. Shipped facts are set solid; inferred or improving items (FR, plans) use the lighter weight in muted. No shadows, gradients or icons. The route rule is the only line that runs edge to edge.

STORY: The visitor learns who (name), what (full-stack, AI-powered products), how they work (EN, VI full; FR improving), and that he is available, sees three shipped segments with one real figure, and tears the stub: get in touch.

FIRST VIEWPORT: Slim header (name left; Work, Writing, Contact, and the EN/FR/VI tabs right, active tab inverted). One wide pass fills about 55% of the height. Its left section has PASSENGER with the name at roughly 104px, then the FROM Database → VIA AI features → TO Interface route row with blue arrows over a strong rule, then a four-field row (Class = headline, Languages, Status, Location). The dark stub on the right reads Boarding: Now, a scannable code, and the primary "Get in touch" action. Below it, three segment strips (pi-dcp with 94.7%, pi-subagents, pi-tools) start the next section. At 320px the stub becomes a bottom band and the route stacks vertically. Signature interaction: switching locale reprints the field values with a short view-transition, leaving the labels fixed. Motion grammar: one print-in on load (fields stagger down the baseline), static under reduced motion.

FORM: Boarding pass / multilingual e-ticket, position 7 of my ordered list (hand 3, plain re-roll 2). seed:de62aceb768af941

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
