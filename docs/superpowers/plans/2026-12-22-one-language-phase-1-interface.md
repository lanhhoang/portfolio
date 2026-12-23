# One Language, Phase 1: Interface

> **Revision notes (2026-12-23, before implementation).** Checked against `master` at `7dad713` with a throwaway
> prototype of all three tasks, run in a scratch worktree. No decision changed.
>
> - **Header (4b, Step 5):** `display: contents` alone does not keep the button with Contact. At 390 px in English and
>   Vietnamese it wrapped onto a line of its own, which the spec rules out. The step now reserves room beside Contact,
>   and a new e2e test covers it.
> - **Docs:** `DESIGN.md` forbids icons beside labels and mentions the removed parts in many more places than listed;
>   `PRODUCT.md` has a brand commitment that the new label breaks; `.impeccable/design.json` repeats both. All are now
>   listed per task.
> - **Blocked storage (5, Step 4):** the test now blocks reading `localStorage` itself, which also covers the return to
>   system. A throwing `setItem` alone does not.
> - **Screenshots (6a, Step 2):** the e2e database has no profile, so the home page would show the missing-translation
>   notice instead of the label. The step now seeds one and says how to run it.
> - **Confirmed:** exactly seven unit tests and four e2e tests break, all in files listed below. The first-paint script
>   and its CSP hash stay as they are. Baseline: `pnpm check` passes with 779 tests.
> - **Not checked in advance:** the Cloudflare e2e target. Task 6a runs it.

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
- **A phone or tablet of any width, in any language:** the button is never alone on a line; it wraps together with Contact, and nothing scrolls sideways. Tasks 4b and 6a.
- **Browser storage is blocked:** the theme button still cycles for the current page. Task 5.
- **A visitor who saved a theme earlier:** it still applies before first paint and the button continues from it. Task 5.

## Found while splitting

The parent plan does not list these; they break in this phase:

- `test/pages/projects.test.ts` expects the text "not available in this language".
- `e2e/smoke.spec.ts` ("visiting a locale saves it…") looks for `[aria-current]` in the switcher.

Breaking e2e tests: "theme toggle persists and no flash" and "language switcher on home" (`public-shell`), "visitor switches language on a detail page" (`public-site`), and the smoke test above. The `admin-cms` assertion still passes, so Task 4b only tightens it.

---

### Task 4a: One headline

**Files:**

- Modify: `src/pages/[locale]/index.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json`, `.impeccable/surfaces/src-pages-locale-index-astro.md`, `README.md`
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
- [ ] **Step 4: Update the docs.**
  - `PRODUCT.md`: under Brand Commitments, "The three working languages are visible as identity on the public site" becomes: the site is published in the three working languages, and the home label shows one at a time. The Positioning section stays.
  - `DESIGN.md`, remove: the `language-tag` and `language-tag-dark` components, the Language Tag section, and the `label` type style with its Hierarchy bullet and "Label Font" line, which only the tags used. Keep every colour value and the section order, because `test/design` compares them.
  - `DESIGN.md`, reword: description, Overview, the accent and "Three languages" characteristics, Deep Gallery Green, the One Green and Ink-Only rules, Wall Label content, the Search Form rule, the two Do's about the language tag, and the Don't about eyebrows. The accent now marks the action, focus and selection only.
  - `.impeccable/design.json`: the same statements, the `label` type entry, and the wall-label sample's HTML and CSS (`ds-code`, `ds-caption`). It must stay valid JSON.
  - The surface brief (THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, signature interaction) and "the three languages" in the home line of `README.md`.
- [ ] **Step 5: Run** `pnpm vitest run test/pages test/i18n test/design`. Expected: PASS.
- [ ] **Step 6: Gate and commit** `feat(public): show the headline in one language`

---

### Task 4b: One language button

**Files:**

- Create: `src/components/public/Icon.astro`
- Modify: `src/components/public/LanguageSwitcher.astro`, `src/components/public/SiteHeader.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `DESIGN.md`, `.impeccable/design.json`, `.impeccable/surfaces/src-pages-locale-index-astro.md`, `README.md`
- Test: `test/pages/layout.test.ts`, `test/pages/public-layout.test.ts`, `test/pages/projects.test.ts`, `e2e/public-shell.spec.ts`, `e2e/public-site.spec.ts`, `e2e/admin-cms.spec.ts`, `e2e/smoke.spec.ts`

**Interfaces:**

- Produces: `<Icon name="globe" | "sun" | "moon" | "monitor" class? />`
- Produces: dictionary keys `language.switchTo(current, next)` and `language.unavailable(current)`, both functions returning a string
- Produces: `SiteHeader` reserves room for the button beside Contact. Phase 2 (no section links) and phase 4 (no button) must drop that spacing in those cases.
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

In `e2e/public-shell.spec.ts`, add the layout test (run in Step 6):

```ts
test("the language button shares a line with Contact at every width", async ({
  page,
}) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const locale of ["en", "fr", "vi"]) {
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      const contact = await page
        .locator('header a[href$="/contact"]')
        .boundingBox();
      const button = await page.locator("header [data-language]").boundingBox();
      expect(button?.y, `${locale} at ${width}px`).toBe(contact?.y);
      expect(button?.x ?? 0, `${locale} at ${width}px`).toBeGreaterThan(
        contact?.x ?? 0,
      );
    }
  }
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/i18n`. Expected: FAIL on the new cases.
- [ ] **Step 3: Create `Icon.astro`** with the four icons drawn to the Global Constraints.
- [ ] **Step 4: Build the button.** Keep `<nav aria-label={t.language.label}>` around one link (or one muted `<span>`): 44 px high, icon, then the code at weight 600 in a fixed-width centred box, underlined on hover. The rest of the name is `sr-only` text after the visible code, not an `aria-label`. It is a plain link; no script in this phase.
- [ ] **Step 5: Move it after the section links.** Wrap the main nav and the switcher in one wrapping flex row (`w-full lg:w-auto`), with `display: contents` on the main nav and its list so the button follows the last link in the same row. Keep both landmarks separate. That alone lets the button wrap by itself, so also reserve its width plus the gap as right padding on the last link's `<li>`, and pull the button back by the same amount with a negative left margin. Contact then wraps early enough to take the button with it. In the prototype the button was 52 px wide and these values worked at every tested width:

```astro
<li class="last:pr-16 sm:last:pr-19">…</li>
<div class="-ml-16 sm:-ml-19"><LanguageSwitcher … /></div>
```

Recompute them if the button's width changes: 52 px + 12 px gap = `16`, 52 px + 24 px gap = `19`.

- [ ] **Step 6: Update e2e.** Shell: click en → fr → vi → en, checking `lang` each time. Site: the article switcher goes en → fr and back to en, never to the Vietnamese draft. Admin CMS, near line 89: the switcher has exactly one link, to the French post. Smoke: expect the button to show `VI` instead of `[aria-current]`; its cookie assertions stay until phase 3. Run `pnpm e2e:docker e2e/public-shell.spec.ts e2e/public-site.spec.ts e2e/admin-cms.spec.ts e2e/smoke.spec.ts > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`. Run the layout test once without the Step 5 spacing first and see it fail at 390 px.
- [ ] **Step 7: Update the docs.**
  - `DESIGN.md`: the switcher section, the header order in Layout, "inactive locale codes" under Gallery Grey, and "active locale code" under Shapes. Add the no-emoji rule under Don't. Change "Don't add icons, glyph markers or decorative shapes beside links or labels" to allow only the language and theme control icons, and "Underlined text links as the only interactive device" to match.
  - `.impeccable/design.json`: the same statements. Surface brief: header order in FIRST VIEWPORT, and "No … icons" in OWN-WORLD.
  - `README.md`: the language button.
- [ ] **Step 8: Run** `pnpm vitest run test/pages test/i18n test/design`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(public): make the language switcher one button`

---

### Task 5: One theme button

**Files:**

- Create: `src/lib/theme/next-theme.ts`
- Modify: `src/components/public/ThemeToggle.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `DESIGN.md`, `PRODUCT.md`, `README.md`, `.impeccable/design.json`, `.impeccable/surfaces/src-pages-locale-index-astro.md`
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

`public-layout.test.ts`, replacing the `aria-pressed` assertion: the button is in the footer, `hidden`, has no `aria-pressed`, holds three `aria-hidden` icons and carries the three labels as `data-label-*`.

- [ ] **Step 2: Run** `pnpm vitest run test/theme test/pages/public-layout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The button is 44 × 44 px. CSS shows the icon matching `:root[data-theme]` (Tailwind's `hidden in-data-[theme=dark]:block` works), so nothing depends on script timing. On click the script sets `data-theme`, stores light or dark, removes the key for system, and sets `aria-label` and `title`. Set the label before removing `hidden`. Storage errors are ignored, on removal too. Do not change `init-script.ts`, or its CSP hash changes.
- [ ] **Step 4: Update the e2e theme test:** light device, name "Theme: system" → click → dark, stored → survives `/fr` with no flash → click → light → click → system with the key removed. Add one case where reading `window.localStorage` throws (`Object.defineProperty` with a throwing getter, in `addInitScript`): three clicks still give dark, light, system, with no page error.
- [ ] **Step 5: Update the docs.** `DESIGN.md`: the Theme Toggle and Footer sections, and the square indicator mentioned twice under Shapes. `PRODUCT.md`: the light/dark line under Operating Context. `README.md`: the home line. `.impeccable/design.json` where it mentions the toggle, and the theme icons in the surface brief.
- [ ] **Step 6: Run** `pnpm vitest run test/theme test/pages test/design`. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(public): one theme button with sun, moon and system icons`

---

### Task 6a: Prove phase 1 in a browser

- [ ] **Step 1: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`, then `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0` for both.
- [ ] **Step 2: Look at it.** Write a throwaway `e2e/zz-shots.spec.ts` that inserts a `profile` row and three `profile_translations` rows with `sql()`, then saves full-page screenshots of `/en`, `/fr` and `/vi` to `tmp/shots/`: 390 px and 1440 px in light and dark, plus 320 px. Use `reducedMotion: "reduce"`, or the label is captured halfway through its fade. Run it with `pnpm e2e:docker e2e/zz-shots.spec.ts`, and delete the spec afterwards. Read each image: the button follows Contact, icons are crisp and level with the text, and nothing shifts between languages. Fix what is wrong and rerun the affected checks.
- [ ] **Step 3: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

The branch is not pushed and no PR is opened without the owner's go-ahead.
