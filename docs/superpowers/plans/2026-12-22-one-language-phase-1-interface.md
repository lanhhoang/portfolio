# One Language, Phase 1: Interface

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One headline on the home page, one globe button for the language, and one icon button for the theme.

**Architecture:** Component changes only. No database, middleware or address changes. The middleware still saves the language of any page opened, so the new button is remembered as the old links were; phase 3 replaces that.

**Tech Stack:** Astro 7, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-one-language-design.md` ("Headline", "Language switcher", "Theme button"). **Parent:** `2026-12-22-one-language.md`, tasks 4, 5 and 6, which wins on conflict.

**Usable result:** The new header, home label and footer are live in all three languages.

## Not in this phase

- Country selection and saving only on a click: phase 3.
- Turning languages off. All three are public here, so the switcher always appears: phase 4.
- The opening soon page, which uses this button: phase 2.

## Global Constraints

- Language order everywhere: en, fr, vi.
- No emoji in the interface. Icons are inline SVG: `currentColor`, 20 px, 1.5 px stroke, square ends, `aria-hidden="true"`. No icon package.
- New public strings go in all three dictionaries.
- Each task ends with `pnpm check > tmp/check.log 2>&1 && git commit ...`; read the real exit code.
- Browsers run only through `pnpm e2e:docker`. Never touch the live container on port 4321.

## Review Focus

- **An article is missing the next language** (a Vietnamese draft): the button skips it instead of leading to a 404. Task 4b.
- **An article exists in one language only, a 404, or an admin preview:** the code is muted and is not a link. Task 4b.
- **A 320 px phone in French**, which has the longest section names: the button wraps with the last link and nothing scrolls sideways. Tasks 4b and 6a.
- **Browser storage is blocked:** the theme button still cycles for the current page. Task 5.
- **A visitor who saved a theme earlier:** it still applies before first paint and the button continues from it. Task 5.

## Found while splitting

The parent plan does not list these; they break in this phase:

- `test/pages/projects.test.ts` expects the text "not available in this language".
- `e2e/smoke.spec.ts` ("visiting a locale saves it…") looks for `[aria-current]` in the switcher.

---

### Task 4a: One headline

**Files:**

- Modify: `src/pages/[locale]/index.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/src-pages-locale-index-astro.md`, `README.md`
- Test: `test/pages/home.test.ts`

**Interfaces:**

- Produces: `home.alsoIn` is deleted from the dictionaries

- [ ] **Step 1: Write the failing tests.** Replace the two wall-label tests ("captions the headline in the other translated languages only" and "tags its own language too…") with:

```ts
test("the wall label shows the headline in the page language only", async () => {
  const html = await render("en");
  const label = /class="wall-label[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  expect(label).toContain("Product engineer");
  expect(label).not.toContain("Ingénieure produit");
  expect(label).not.toMatch(/<p[^>]*lang=/);
  expect(label).not.toMatch(/>\s*en\s*<\/span>/);
  expect(label).not.toContain("I ship.");
  expect(label).toContain('href="mailto:ada@example.test"');
  expect(html).toContain('<meta name="description" content="I ship."');
});
```

The hyphen and no-email tests stay as they are.

- [ ] **Step 2: Run** `pnpm vitest run test/pages/home.test.ts`. Expected: FAIL, because the French headline is in the label.
- [ ] **Step 3: Simplify the page.** Load one profile; delete `captions`, `others`, the inline language tag, the `LOCALES` import and `home.alsoIn`. Keep the `words()` wrapping.
- [ ] **Step 4: Update the docs.** `PRODUCT.md`: languages remain part of who the owner is, but the home label no longer displays them. `DESIGN.md`: description, overview, key characteristics, wall label, accent use and Do's; remove the `language-tag` components and section, and keep every colour value, because `test/design` compares them. Update the surface brief and the home line in `README.md`.
- [ ] **Step 5: Run** `pnpm vitest run test/pages test/i18n test/design`. Expected: PASS.
- [ ] **Step 6: Gate and commit** `feat(public): show the headline in one language`

---

### Task 4b: One language button

**Files:**

- Create: `src/components/public/Icon.astro`
- Modify: `src/components/public/LanguageSwitcher.astro`, `src/components/public/SiteHeader.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `DESIGN.md`, `README.md`
- Test: `test/pages/layout.test.ts`, `test/pages/public-layout.test.ts`, `test/pages/projects.test.ts`, `e2e/public-shell.spec.ts`, `e2e/public-site.spec.ts`, `e2e/admin-cms.spec.ts`, `e2e/smoke.spec.ts`

**Interfaces:**

- Produces: `<Icon name="globe" | "sun" | "moon" | "monitor" class? />`
- Produces: dictionary keys `language.switchTo(current, next)` and `language.unavailable(current)`, both functions returning a string
- Produces: the link carries `data-language="<next>"`, which phase 3 uses to save the choice. The component's props do not change.

Copy:

| Key           | en                                            | fr                                                | vi                                             |
| ------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| `switchTo`    | `${current}, switch to ${next}`               | `${current}, passer en ${next}`                   | `${current}, chuyển sang ${next}`              |
| `unavailable` | `${current}, no other language for this page` | `${current}, aucune autre langue pour cette page` | `${current}, trang này không có ngôn ngữ khác` |

- [ ] **Step 1: Write the failing tests.** Replace the three switcher tests in `layout.test.ts`:

| Page | Alternates   | Result                          |
| ---- | ------------ | ------------------------------- |
| en   | all          | links `/fr`                     |
| fr   | all          | links `/vi`                     |
| vi   | all          | links `/en`                     |
| en   | en, vi slugs | links the vi slug, skipping fr  |
| en   | en slug only | no link, muted, with the notice |
| fr   | none         | no link, muted, with the notice |

For the first row also assert: exactly one `<a`, visible `EN`, accessible text and `title` containing "English, switch to Français", `hreflang="fr"`, `data-language="fr"`, no `aria-label` on the link, and an `<svg` with `aria-hidden="true"`. In `public-layout.test.ts`, the switcher's `<nav` comes after the `/contact` link. In `projects.test.ts`, replace the "not available in this language" assertion with `expect(page).toContain('data-language="fr"')` and update the comment above it.

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/i18n`. Expected: FAIL on the new cases.
- [ ] **Step 3: Create `Icon.astro`** with the four icons drawn to the Global Constraints.
- [ ] **Step 4: Build the button.** Keep `<nav aria-label={t.language.label}>` around one link (or one muted `<span>`): 44 px high, icon, then the code at weight 600 in a fixed-width centred box, underlined on hover. The rest of the name is `sr-only` text after the visible code, not an `aria-label`. It is a plain link; no script in this phase.
- [ ] **Step 5: Move it after the section links.** Wrap the main nav and the switcher in one wrapping flex row (`w-full lg:w-auto`), with `display: contents` on the main nav and its list so the button follows the last link in the same row. Keep both landmarks separate.
- [ ] **Step 6: Update e2e.** Shell: click en → fr → vi → en, checking `lang` each time. Site: the article switcher goes en → fr and back to en, never to the Vietnamese draft. Admin CMS: update the switcher assertion near line 89. Smoke: expect the button to show `VI` instead of `[aria-current]`; its cookie assertions stay until phase 3.
- [ ] **Step 7: Update the docs.** `DESIGN.md`: the switcher section, the header description and the no-emoji rule under Don't. `README.md`: the language button.
- [ ] **Step 8: Run** `pnpm vitest run test/pages test/i18n test/design`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(public): make the language switcher one button`

---

### Task 5: One theme button

**Files:**

- Create: `src/lib/theme/next-theme.ts`
- Modify: `src/components/public/ThemeToggle.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `DESIGN.md`, `PRODUCT.md`, `README.md`
- Test: `test/theme/next-theme.test.ts` (new), `test/pages/public-layout.test.ts`, `e2e/public-shell.spec.ts`

**Interfaces:**

- Consumes: `Icon` (Task 4b), `THEME_STORAGE_KEY`
- Produces: `type Theme = "system" | "light" | "dark"`; `nextTheme(current: Theme, deviceIsDark: boolean): Theme`; dictionary keys `theme.system`, `theme.light`, `theme.dark` replacing `theme.toggle`

Copy: en "Theme: system / light / dark"; fr "Thème : système / clair / sombre"; vi "Giao diện: theo hệ thống / sáng / tối".

- [ ] **Step 1: Write the failing tests**

```ts
test.each([
  [false, ["system", "dark", "light", "system"]],
  [true, ["system", "light", "dark", "system"]],
] as const)(
  "the first click always changes what is seen (dark device: %s)",
  (dark, order) => {
    for (let i = 0; i < 3; i++)
      expect(nextTheme(order[i], dark)).toBe(order[i + 1]);
  },
);
```

`public-layout.test.ts`: the button is in the footer, `hidden`, has no `aria-pressed`, holds three `aria-hidden` icons and carries the three labels as `data-label-*`.

- [ ] **Step 2: Run** `pnpm vitest run test/theme test/pages/public-layout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The button is 44 × 44 px. CSS shows the icon matching `:root[data-theme]`, so nothing depends on script timing. On click the script sets `data-theme`, stores light or dark, removes the key for system, and sets `aria-label` and `title`. Storage errors are ignored. Do not change `init-script.ts`, or its CSP hash changes.
- [ ] **Step 4: Update the e2e theme test:** light device, name "Theme: system" → click → dark, stored → survives `/fr` with no flash → click → light → click → system with the key removed. Add one case where `localStorage.setItem` throws and the button still changes the theme.
- [ ] **Step 5: Update** the theme sections of `DESIGN.md`, `PRODUCT.md` and `README.md`, and the theme icons in the surface brief.
- [ ] **Step 6: Run** `pnpm vitest run test/theme test/pages test/design`. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(public): one theme button with sun, moon and system icons`

---

### Task 6a: Prove phase 1 in a browser

- [ ] **Step 1: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`, then `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0` for both.
- [ ] **Step 2: Look at it.** In the Playwright container, take screenshots of `/en`, `/fr` and `/vi` at iPhone 13 and 1440 px, light and dark, plus 320 px wide. Read each one: the button follows Contact, icons are crisp and level with the text, and nothing shifts between languages. Fix what is wrong and rerun the affected checks.
- [ ] **Step 3: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

The branch is not pushed and no PR is opened without the owner's go-ahead.
