# Phone Header Rows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fit the phone header in two rows and the 768px header in one, in English, French and Vietnamese.

**Architecture:** `SiteHeader` keeps the source order name, nav, buttons. A wrapper around nav and buttons is `display: contents` below `md`, so the nav can drop to its own full-width row; from `md` it is a flex row. This replaces the reserved-padding and negative-margin trick.

**Tech Stack:** Astro 7, Tailwind 4, Vitest 5, Playwright.

**Spec:** the `mobile-nav-row-design.md` file of the same date in `docs/superpowers/specs/`

## Global Constraints

- One row of links from 360px in `en`, `fr`, `vi`; one header row from 768px; no sideways scroll at 320px.
- Links are 16px below 768px and 17px from 768px. Every link and button is at least 44 × 44px.
- No new dictionary keys, dependencies, components or client scripts. No push or PR without the owner's go-ahead.
- Commit only after `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` prints `EXIT=0`.

## Review Focus

- A long owner name on a phone: the name wraps, the buttons stay at the top right (Task 2, e2e).
- Only English public: the header has the same rows without the language button (Task 2, e2e).
- Opening soon on: the reduced header still fits at 320px (existing e2e in `opening-soon.spec.ts`).
- JavaScript off: nothing moves (existing e2e in `public-shell.spec.ts`).

---

### Task 1: French says "Projets"

**Files:**

- Modify: `src/lib/i18n/dictionaries/fr.ts`
- Test: `e2e/public-site.spec.ts`, `test/i18n/french-work-words.test.ts` (new)

- [ ] **Step 1: Write the failing test**

"French calls the work section Projets everywhere":

```ts
expect(fr.nav.work).toBe("Projets");
expect(fr.work.title).toBe("Projets");
expect(fr.home.workHeading).toBe("Projets choisis");
expect(fr.home.allWork).toBe("Tous les projets");
expect(fr.work.back).toBe("Tous les projets");
expect(fr.opening.note).toBe("Je prépare encore les projets à présenter ici.");
expect(JSON.stringify(fr)).not.toMatch(/réalisation/i);
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm vitest run test/i18n/french-work-words.test.ts`
Expected: FAIL, received "Réalisations".

- [ ] **Step 3: Change the six strings in `fr.ts`** to the values above. Run Step 2 again. Expected: PASS.

- [ ] **Step 4: Add an e2e test to `e2e/public-site.spec.ts`**

"on a phone, the home headings share a line with their links": seed a profile translation for `fr` and `vi` as
`e2e/languages.spec.ts` does, and clean it up afterwards. At 360 and 390px on `/fr` and `/vi`, the link next to `#work`
and the one next to `#journal` each start above the bottom of their heading.

- [ ] **Step 5: Verify and commit**

Run the gate and `pnpm e2e:docker e2e/public-site.spec.ts`. Expected: both exit 0.

```bash
git add src test e2e
git commit -m "feat(i18n): call the French work section Projets"
```

### Task 2: Two rows on phones, one from 768px

**Files:**

- Modify: `src/components/public/SiteHeader.astro`, `DESIGN.md`
- Test: `test/pages/public-layout.test.ts`, `e2e/public-shell.spec.ts`, `e2e/languages.spec.ts`

**Interfaces:**

- Consumes: the shorter French nav label from Task 1.

- [ ] **Step 1: Update the tests**

`test/pages/public-layout.test.ts`, "with only English public…": rename it to "with only English public, the header has
the theme button and no language button". Drop the four padding and margin class assertions; keep the rest.

`e2e/public-shell.spec.ts`: replace "the language and theme buttons follow Contact…" with "the header is two rows on
phones and one from 768px". For `en`, `fr` and `vi`, with the profile name "Lanh Hoang", using `boundingBox()`:

| Width                        | Expect                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------- |
| 320                          | name, language and theme on one row; links below; no sideways scroll          |
| 360, 375, 390, 430, 640, 767 | the same, and all five links share one `y`                                    |
| 768, 1024, 1440              | name, links and buttons share one row (vertical centres within 1px), in order |

At every width, each link and button is at least 44px wide and high. From 360px, neighbouring link texts are at least
8px apart, measured with a `Range` around each text. The link font size is `16px` at 767 and `17px` at 768.

Add "a long owner name wraps and leaves the buttons at the top right": with the name "Alexandra Konstantinopoulou-Nguyen"
at 320 and 390px, both buttons are on the first row, the icon ends at the page margin and nothing scrolls sideways.

`e2e/languages.spec.ts`: rename the only-English header test to "with only English public, the theme button sits beside
the name on phones". At 320 and 390px the theme button is level with the name and above Contact; at 768 and 1440px it is
level with Contact and after it. Keep the no-scroll check.

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm e2e:docker e2e/public-shell.spec.ts e2e/languages.spec.ts`
Expected: the three changed or new tests FAIL, because the buttons are on Contact's row.

- [ ] **Step 3: Implement in `SiteHeader.astro`**

- One markup for both modes: the name, then a wrapper holding the nav (only when not `reduced`) and the button group.
- Wrapper: `contents md:ml-auto md:flex md:items-center md:gap-x-6`.
- Name link: add `max-w-[calc(100%-7rem)] md:max-w-none`, so a long name wraps beside the 76px buttons and the 32px gap.
- Nav: `order-last w-full md:order-none md:w-auto`, no longer `contents`.
- List: `flex flex-wrap justify-between sm:justify-start sm:gap-x-6`. The first link is `justify-start`, so its text
  starts at the page margin.
- Links: 16px below `md`, inherited 17px from `md`; keep `min-h-11 min-w-11` at every width.
- Button group: `-mr-3 flex items-center`.
- Remove `hasLanguageButton`, its import and all `last:pr-*` and `-ml-*` classes. Rewrite the comment to explain
  `contents` and the source order.

- [ ] **Step 4: Update `DESIGN.md`**

- Layout: "From 768px the header is one row: name on the left, then the section links and the language and theme buttons
  on the right. Below 768px it is two rows: name and buttons, then the five links at 16px spread across the width (left
  aligned from 640px). French links may wrap below 360px. The footer sits 8rem below the content."
- Language Switcher, Wrapping: "Below 768px the language and theme buttons sit beside the name, never among the links. A
  long name wraps in its own space."
- Language Switcher, Hidden: drop the clause about reserved room.

- [ ] **Step 5: Verify and commit**

Run the gate, then the full `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: both exit 0. In the Playwright
container, take screenshots of `/en`, `/fr` and `/vi` at 360, 390, 640, 768 and 1440px, light and dark, plus the contact
page with opening soon on. Read them against the spec's sketch.

```bash
git add src test e2e DESIGN.md
git commit -m "feat(public): fit the phone header in two rows"
```
