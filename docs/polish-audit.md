# Polish and audit results

Date: 2026-12-18. Audited commit: `613770a` (fixes below are on top of it, up to `ac431b9`).
Method: the built site on `127.0.0.1:4322` with a throwaway data folder (`tmp/audit-data`: profile with portrait, two experiences, three skill groups, two projects with images, a post with a code block and image, a résumé PDF, en/fr/vi for all of it, two contact messages). `impeccable detect` on `src` and on every public URL and saved admin page, screenshots at 1440 and 390 in the dark scheme, the `design-taste-frontend` gate, and `e2e/release-polish.spec.ts` in Docker (320 px, 200% zoom, 400% reflow, focus ring, theme flash, reduced motion).

## Scores (0 to 4)

| Dimension           | Before | After | Key finding                                                       |
| ------------------- | ------ | ----- | ----------------------------------------------------------------- |
| Accessibility       | 3      | 4     | 20 px wide tap targets in the header; no skip link in the admin   |
| Performance         | 4      | 4     | Gallery and project cover images are not lazy or sized (nice)     |
| Theming             | 3      | 3     | Admin uses Tailwind neutral palette, light only, by design        |
| Responsive          | 3      | 4     | Header language and nav links under 44 px wide on a phone         |
| Implementation Int. | 4      | 4     | Detector: 0 anti-patterns; 2 advisory font sizes in `.prose-body` |
| **Total**           | 17     | 19    |                                                                   |

## Findings

| #   | Severity | Page                        | Finding                                                                                            | Status                                                                              |
| --- | -------- | --------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | should   | all public, 320 to 390 px   | Language codes (EN, FR, VI) were 20 x 44 px, 4 px from the next target                             | fixed in `a98949d`                                                                  |
| 2   | should   | all admin pages             | No skip link before the admin navigation                                                           | fixed in `b4d4a4d` (follow-up `fd99f3e` drops an outline override the gate flagged) |
| 3   | nice     | all public                  | Paragraph last line held one word ("catalogue.")                                                   | fixed in `d63934d` (`text-wrap: pretty`)                                            |
| 4   | should   | all public, 320 px (fr)     | French main-nav link "CV" was 22 px wide, 0 px from the next                                       | fixed in `ac431b9`                                                                  |
| 5   | nice     | project detail              | Project gallery and cover images carry no width/height or lazy loading, so they can shift layout   | open (nice)                                                                         |
| 6   | nice     | `global.css` lines 139, 142 | `.prose-body` h2/h3 sizes (1.6rem, 1.3rem) are off the DESIGN.md ramp (detector advisory)          | open (nice); the ramp has no stored-Markdown heading step                           |
| 7   | nice     | fr, 390 px                  | Main nav wraps to two rows with the longer French labels (gate `nav`)                              | waived: DESIGN.md says the nav wraps on small screens                               |
| 8   | nice     | admin                       | Admin is light only and uses the Tailwind neutral palette; it does not follow the visitor's scheme | open (nice); admin is out of scope for the public design system                     |

No blocking finding was found. Not found: horizontal scroll at 320 px, 200% zoom or 400% reflow (e2e passes on 9 public and 9 admin paths), missing labels (every admin input has a label), missing alt text on public images (decorative covers use empty alt on purpose), theme flash (e2e), reduced-motion breakage.

## Gate

Flags: `--kind service --category "product engineering work" --primary "Get in touch"`.

```
en: GATE: OPEN 24 (rounds used up)
fr: GATE: OPEN 24 (rounds used up)
vi: GATE: OPEN 24 (rounds used up)
```

A later re-arm of `/en` with no file changes stayed at `GATE: FAIL 24 (round 1 of 3)` with the same 24 findings (the gate did not advance its round counter; not retried further).

The 24 open FAILs are the taste-kit checks this checks-only use does not adopt, none a defect in this site: `container` and six `container-edges` (the kit's `.wrap`), `hero-screen`, `hero-fill`, `section-height`, `one-section`, `one-heading`, `section-gaps` (one-screen sections), `no-visual` and `text-only` (a feature section needs a picture), `cta` (a button in the hero and in the closing section), `moment-none`, `row-lines`, `split-pair`. The Phase 5 design is a quiet one-column wall by decision (DESIGN.md), so none was changed. The real findings the gate raised (tap size at 320 px, a focus-ring override) were fixed.

## Waivers (`.taste-skill/waivers.json`, 5 of 5 used, 1 spare removed: 5 total)

1. `focus-ring` `:root[data-theme] main:focus`: main is the skip-link target (tabindex -1), reached programmatically; interactive elements keep the 3px `:focus-visible` ring (Phase 5).
2. `copy-headline` `h1#intro`: the h1 is the owner's name as authored (PRODUCT.md brand commitment); the category line is directly under it.
3. `copy-headings` `h2#journal`: section headings are dictionary strings fixed by DESIGN.md.
4. `copy-headings` `h2#work`: same, for the work heading in Vietnamese.
5. `nav` (header nav wraps at 390 px in French): DESIGN.md specifies the wrap; every link stays a 44 px target.

## What could not be checked

- No screen-reader run (VoiceOver, NVDA) and no real phone or tablet hardware; phone checks are emulated viewports.
- Keyboard order and focus visibility were checked by the e2e focus test and by reading the markup, not by a full manual tab pass of every admin form. The Markdown editor uses two `aria-pressed` buttons (not a tab pattern) and the ScheduleInput has a label in both its no-JS and hydrated states; neither was exercised with a screen reader.
- Admin colour contrast was checked from the palette (neutral-900 on white, neutral-600 hints, red-700/800, green-900), not measured per pixel; the admin has no dark theme.
- Admin pages were audited from their saved HTML (detector) and markup, not rendered in screenshots.
- Public contrast in both themes is pinned by `test/design/contrast.test.ts`; screenshots were taken in the dark scheme only.
- The audit ran in Chrome via the gate's own profile; Firefox and Safari were not run.
