# Header Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the theme button once on every public page, right after a language button that shows only its code.

**Architecture:** `SiteHeader` renders `LanguageSwitcher` then `ThemeToggle` in one group. The last nav link keeps reserving that group's width, so the group wraps with Contact. `ThemeToggle` reserves its own 44px box while its button is hidden.

**Tech Stack:** Astro 7, Tailwind 4, Vitest 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-header-controls-design.md`

## Global Constraints

- Branch: `20261223-portfolio-v5-dark-mode-button` (already checked out). No push or PR without the owner's go-ahead.
- Both buttons are at least 44 × 44px; no sideways scroll at 320px in `en`, `fr`, `vi`.
- The theme button keeps its `hidden` attribute until its script runs; its space is reserved.
- No new dictionary keys, dependencies or components.
- Commit only after `pnpm check > tmp/check.log 2>&1; echo EXIT=$?` prints `EXIT=0`.

## Review Focus

- JavaScript off: no theme button, and the nav sits exactly where it does with JavaScript (Task 2, e2e).
- Only English public: the theme button still wraps with Contact at every width (Task 2, e2e).
- Opening soon on, contact page at 320px: name, code and theme button fit (Task 2, e2e).
- A page with no other language: the muted code keeps the same 44px box (Task 1, unit).

---

### Task 1: Language button shows only the code

**Files:**

- Modify: `src/components/public/LanguageSwitcher.astro`, `src/components/public/Icon.astro`, `src/components/public/SiteHeader.astro`, `DESIGN.md`
- Test: `test/pages/layout.test.ts`, `test/pages/public-layout.test.ts`

**Interfaces:**

- Produces: a language button exactly 44px (`11` in Tailwind units) wide, in both its link and muted forms.

- [ ] **Step 1: Update the tests**

In `test/pages/layout.test.ts`, rename "the language button shows a globe and the code, and names both languages" to
"the language button shows only the code, and names both languages". Replace its `<svg` assertion with:

```ts
expect(link).not.toContain("<svg");
expect(link).toContain("min-w-11");
```

In the muted-button `test.each`, add:

```ts
expect(html).not.toContain("<svg");
expect(html).toContain("min-w-11");
```

In `test/pages/public-layout.test.ts`, "with only English public…": change `last:pr-16` to `last:pr-14` and `-ml-16` to
`-ml-14` in all four assertions.

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm vitest run test/pages/layout.test.ts test/pages/public-layout.test.ts`
Expected: FAIL on the `<svg`, `min-w-11` and `last:pr-14` assertions.

- [ ] **Step 3: Implement**

- `LanguageSwitcher.astro`: remove both `<Icon name="globe" />` and the import. On the `<a>` and the muted `<span>`,
  replace `gap-2` with `min-w-11 justify-center`. Drop `w-6 text-center` from the code spans; keep the hover underline.
- `Icon.astro`: remove `globe` from the type and `PATHS`; its comment now says icons are only for the theme control.
- `SiteHeader.astro`: the reserved room is now 44px plus the gap: `last:pr-14 sm:last:pr-17` and `-ml-14 sm:-ml-17`.

- [ ] **Step 4: Update `DESIGN.md`**

- Key Characteristics: "only the theme control uses an icon".
- Shapes: "The theme icons are line drawings with square ends."
- Language Switcher, Style: "One control after the section links, 44px square: the current language's code at weight 600,
  centred, so nothing shifts between languages. No icon, border, fill or accent. Hover underlines the code. No flags: a
  flag names a country, not a language."
- Don't add icons: "The theme control is the only exception".

- [ ] **Step 5: Verify and commit**

Run the Step 2 command (expected: PASS), then `rg -n globe src test e2e DESIGN.md` (expected: no output), then the gate.

```bash
git add src test DESIGN.md
git commit -m "feat(public): show only the code on the language button"
```

### Task 2: Theme button after the language button

**Files:**

- Modify: `src/components/public/SiteHeader.astro`, `SiteFooter.astro`, `ThemeToggle.astro`, `OpeningSoon.astro` (same folder), `DESIGN.md`
- Test: `test/pages/public-layout.test.ts`, `test/pages/opening-soon.test.ts`, `e2e/public-shell.spec.ts`, `e2e/languages.spec.ts`, `e2e/opening-soon.spec.ts`

**Interfaces:**

- Consumes: the 44px language button from Task 1.

- [ ] **Step 1: Update the unit tests**

`test/pages/public-layout.test.ts`:

- "the theme button is hidden until the script runs…": search the header instead of the footer, fix the comment, and add:

```ts
expect(html.match(/<button[^>]*data-theme-toggle/g)).toHaveLength(1);
expect(header.indexOf("data-theme-toggle")).toBeGreaterThan(
  header.indexOf('aria-label="Language"'),
);
```

- "while visitors see the opening page…": rename it to "…the header keeps only the name, the language and the theme"
  and add `expect(header).toMatch(/data-language="fr"[\s\S]*data-theme-toggle/);`
- "with only English public…": rename it to "…the header has no language button and reserves room for the theme button
  only". `two` expects `last:pr-25` and `-ml-25`. `one` expects `last:pr-14`, `-ml-14` and `data-theme-toggle`, and
  still no `aria-label="Language"`.

`test/pages/opening-soon.test.ts`, "the opening page keeps the skip link…": add
`expect(html).toMatch(/data-language="fr"[\s\S]*data-theme-toggle/);`

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm vitest run test/pages/public-layout.test.ts test/pages/opening-soon.test.ts`
Expected: FAIL, because the button is in the footer, or before the language button on the opening page.

- [ ] **Step 3: Implement**

- `ThemeToggle.astro`: wrap the button in `<span class="inline-flex size-11">` to reserve its space. Remove
  `hover:text-ink`; keep `hidden` on the button.
- `SiteFooter.astro`: remove `ThemeToggle` and its import. The rights `<p>` loses its flex classes and inner `<span>`.
- `SiteHeader.astro`, full: always render the group, as `flex items-center` holding `LanguageSwitcher` then
  `ThemeToggle`. The room depends on `hasLanguageButton`:

| Public languages | Last link                  | Group              |
| ---------------- | -------------------------- | ------------------ |
| two or more      | `last:pr-25 sm:last:pr-28` | `-ml-25 sm:-ml-28` |
| one              | `last:pr-14 sm:last:pr-17` | `-ml-14 sm:-ml-17` |

Write the classes out in full so Tailwind finds them. Add `lg:-mr-3` to the row that holds the nav and the group, so
the icon meets the margin. Update the comment and the `reduced` prop's doc comment to name both buttons.

- `SiteHeader.astro`, reduced: the same two components in `<div class="-mr-3 flex items-center">`.
- `OpeningSoon.astro`: `LanguageSwitcher` before `ThemeToggle`. In `.controls`, remove `gap` and add
  `margin-right: -0.75rem`.

Run the Step 2 command. Expected: PASS.

- [ ] **Step 4: Update the e2e tests**

`e2e/public-shell.spec.ts`:

- Delete the "with a mouse" block; that hover change is gone.
- Rename the every-width test to "the language and theme buttons follow Contact on the same line at every width". Locate
  the theme button with `header [data-theme-toggle]`, include it in the missing-element check, and add:

```ts
expect(
  Math.abs(theme.y - contact.y),
  `${at}: theme on the same line`,
).toBeLessThanOrEqual(1);
expect(theme.x, `${at}: theme after language`).toBeGreaterThanOrEqual(
  button.x + button.width,
);
expect(button.width, `${at}: language target`).toBeGreaterThanOrEqual(44);
expect(theme.width, `${at}: theme target`).toBeGreaterThanOrEqual(44);
```

- Add "the nav does not move when the theme button appears": at 390px and 1440px, compare the `boundingBox()` of
  `header a[data-language]` on `/en` in a context with JavaScript and one without. The boxes are equal, and without
  JavaScript `header [data-theme-toggle]` is hidden.

`e2e/languages.spec.ts`: add "with only English public, the theme button follows Contact on the same line". Set
`public_locales` to `["en"]` in `site_settings`, using the insert in `turnFrenchOff`. At 320, 390, 640, 1024 and 1440px,
the theme button's `y` is within 1px of Contact's, its `x` is at or after Contact's right edge, and nothing scrolls sideways.

`e2e/opening-soon.spec.ts`:

- In "the theme button changes the scene…", swap the position checks: `language.x` is at or after the lamp's right
  edge, and `language.x + language.width` is at most `theme.x`.
- Add "the reduced header fits the name, language and theme on a phone": with `switchOn()`, `/en/contact` at 320px has
  the language button before the theme button, within 1px of the same `y`, with no sideways scroll.

- [ ] **Step 5: Update `DESIGN.md`**

- Layout: "…the section links followed by the language and theme buttons, which wrap together onto their own lines on
  small screens."
- Language Switcher: Hidden says no room is reserved for the language button; Wrapping says "The last section link
  reserves room for the language and theme buttons, so all three always share a line."
- Theme Button: the heading becomes "Theme Button (Header and Opening Soon Page)". Style places it right after the
  language button, in the text colour, and drops the muted and hover sentence. Behaviour ends "Hidden until JavaScript
  runs, with its space reserved."
- Footer: "Muted text, rights line on the left, contact links underlined on the right."

- [ ] **Step 6: Verify and commit**

Run the gate (`EXIT=0`), then `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?` (expected: `EXIT=0`). In the Playwright
container, take screenshots of `/en`, `/fr` and `/vi` at iPhone 13 width and desktop, light and dark, plus the opening
page and its contact page. Read them against the spec's sketch.

```bash
git add src test e2e DESIGN.md
git commit -m "feat(public): move the theme button after the language button"
```
