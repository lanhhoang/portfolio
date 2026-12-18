# Portfolio v5 Phase 5: Design Direction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Choose the public design direction with the owner through the `impeccable` skill (product truth, then a direction round), stop to amend this plan from the chosen direction, then build the design foundation: tokens, self-hosted Vietnamese-capable fonts, typed en/fr/vi dictionaries, the public layout (skip link, header, language switcher, theme toggle, footer), the missing-translation notice, a localized 404, and the real home page. Finally, document the built system as `DESIGN.md` and run the `design-taste-frontend` checks on the result.

**Status (2026-12-17, Task 5.1b done):** Task 5.1 is complete. The owner chose **Museum Wall Label** (surface brief `.impeccable/surfaces/src-pages-locale-index-astro.md`, sketch `.impeccable/mocks/decision/grounded-label.html`), and Tasks 5.2, 5.3, 5.5 and 5.6 below are written for it. Tasks 5.2–5.8 are ready to execute in order.

**Mock content (owner, 2026-12-17: "any content that has not entered yet just mock it").** `data/portfolio.db` holds the owner's real profile, projects and posts plus these mocks: email `hello@anthonyhoang.example`, a LinkedIn link `https://www.linkedin.com/in/anthony-hoang-example`, all three projects featured (positions 1–3), and plain grey cover plates for the three projects (`tmp/mock-covers/`, stored through `storeUpload`). There is no portrait. The owner replaces every mock in `/admin` before ship (Task 5.8 Step 7).

**Usable result:** `/en`, `/fr` and `/vi` render the real home page (owner name, headline, three-language line, featured work, latest posts) in the chosen design, in light and dark, with a working language switcher and a no-flash theme toggle. `PRODUCT.md` and `DESIGN.md` exist at the repo root and agree with `src/styles/global.css`. Phase 6 builds every other public page on this layout.

**Architecture:** The chosen direction lives first in the impeccable surface brief, then in `src/styles/global.css` (`@theme` + `light-dark()` custom properties; a Vitest test checks WCAG AA contrast). impeccable's documenter writes `DESIGN.md` from the built pages at the end (Task 5.8), and a Vitest test then keeps its colours in sync with `global.css`. Public strings come from typed dictionaries (`en` is the source; `fr`/`vi` are typed `Dictionary`). One `PublicLayout.astro` owns the document shell. The theme is set before first paint by one inline script that Astro's CSP hashes (see Builder calls). Pages and components are tested with `experimental_AstroContainer`, with the data layer mocked.

**Tech Stack:** Astro 7.5, Tailwind CSS 4, `@fontsource-variable/*` (self-hosted), Vitest 5, Playwright 1.66, Biome 2.6.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (§6 missing content and navigation, §9 public experience and visual design, §13 presentation checks)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts (Public UI, Public queries). The parent wins on conflict; edit both in one commit.

**Branch:** `20261217-portfolio-v5-phase-5-design-direction` (already created from `master` after Phase 4 merged as PR #100). One phase, one PR.

**Skills:** `impeccable` 0.1.34 at `~/.agents/skills/impeccable` (its references say `.agents/skills/impeccable/…`; this repo has no project copy, so use `IMP=~/.agents/skills/impeccable/scripts/impeccable`). `design-taste-frontend` at `~/.config/pi/skills/design-taste-frontend` (`TASTE=…/scripts`). It is used **for checks only** (copy-lint and the finish gate on the built `/en`, Task 5.8). Its asset kit, layout deals and palette dealer are not used: they conflict with impeccable's roll, the no-CDN rule and the Astro components.

**Depends on (by contract name):**

- Phase 1: `src/lib/i18n/locales.ts` (`LOCALES`, `Locale`, `isLocale`, `LOCALE_LABELS`, `LOCALE_COOKIE`, `pickLocale`), `src/middleware.ts`, `src/pages/[locale]/index.astro` (the placeholder this phase replaces), `src/pages/404.astro` (replaced), `astro.config.mjs` (`security.csp`), `playwright.config.ts`, `biome.json` (with `css.parser.tailwindDirectives`), `vitest.config.ts`.
- Phase 2: `getDb()` (`src/lib/server/context.ts`), `getProfile`, `listProjects`, `listPosts`, `Alternate`, `ProjectCard`, `PostCard` (`src/lib/server/content/public.ts`).
- Phase 3: Phase 3's `AdminLayout.astro` imports `src/styles/global.css`; Task 5.2 keeps admin pages unaffected (public rules are scoped to `:root[data-theme]`; verify `/admin` still renders after Task 5.2).
- Phase 4: real content entered through `/admin` (the owner judges the design with it, Task 5.1 Step 1). Not yet entered on 2026-12-17.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders.
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `pnpm dlx prettier@3 --check <file>` (`npx --yes prettier@3` fails on this host: `prettier: command not found`).

Phase 5 additions:

- **No CDN, no remote fonts.** Fonts come from `@fontsource-variable/*` packages, bundled and served from `/_astro/`. The CSP stays `Astro security.csp` with no extra `font-src`/`style-src` origins. A test fails when `global.css` references a URL.
- **Every font family must ship a Vietnamese subset** (`unicode-range` containing `U+1EA0-1EF9`). A test fails otherwise.
- `PRODUCT.md` (Task 5.1) and `DESIGN.md` (Task 5.8) are written through impeccable with the owner deciding. Tasks 5.2, 5.5 and 5.6 carry the chosen direction (Museum Wall Label, Task 5.1b). The tests are value-independent.
- **Code-first build path** (owner, 2026-12-17): no generated comp images, so the OpenAI key in the environment is not billed.
- The admin shell is untouched: all public rules in `global.css` are scoped to `:root[data-theme]`, which only `PublicLayout` sets.

## Review Focus

None of parent items 1–5 is exercised by this phase (it reads content through Phase 2's tested queries and mocks them in unit tests). Phase-local items, each pinned to a test:

6. **Missing translations never show English as if localized.** Home under `/vi` with no Vietnamese profile shows the notice and no English profile text; the language switcher links only existing translations on per-item pages (home is a singleton and uses `alternates="all"`: every locale links, and an untranslated one shows the notice). Tests `"home without a translated profile shows the notice, noindex and no English content"` and `"the language switcher links only the published translations"`.
7. **Every public UI string exists in en, fr and vi** (typed, and tested). Test `"every public UI string key exists in all three locales"`.
8. **The theme never flashes and its inline script is allowed by the CSP.** e2e `"theme toggle persists and no flash"` and `"the inline theme script is allowed by the content security policy"`.
9. **The design is accessible by construction:** AA contrast in both themes, Vietnamese font subset present, skip link first, no horizontal scroll at 320 px. Tests `"text and control colours meet WCAG AA in both themes"`, `"every imported font stylesheet ships a Vietnamese subset"`, e2e `"the skip link is the first tab stop and moves focus to main"` and `"every locale fits 320 px wide and loads fonts from this origin only"`.

---

## File map (this phase)

| File                                                                                                                                                                                 | Responsibility                                     | Task |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ---- |
| `PRODUCT.md`, `.impeccable/config.json`, home surface brief, `.gitignore`                                                                                                            | Product truth, build path, direction contract      | 5.1  |
| this plan                                                                                                                                                                            | Direction-dependent steps rewritten from the brief | 5.1b |
| `package.json`, `pnpm-lock.yaml`                                                                                                                                                     | One `@fontsource-variable` package (`manrope`)     | 5.2  |
| `src/styles/global.css`, `test/design/{contrast,fonts}.test.ts`                                                                                                                      | Tokens, type scale, contrast and font tests        | 5.2  |
| `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `src/lib/i18n/t.ts`, `test/i18n/dictionaries.test.ts`                                                                                     | Typed public strings                               | 5.3  |
| `src/lib/theme/init-script.ts`, `astro.config.mjs`, `test/theme/init-script.test.ts`                                                                                                 | No-flash script and CSP hash                       | 5.4  |
| `src/lib/routes.ts`, `src/lib/public/owner.ts`                                                                                                                                       | Public paths, footer owner data                    | 5.5  |
| `src/layouts/PublicLayout.astro`, `src/components/public/{SiteHeader,SiteFooter,ThemeToggle,LanguageSwitcher,MissingTranslation}.astro`, `test/pages/{layout,public-layout}.test.ts` | Shell and shared components                        | 5.5  |
| `src/components/public/{ProjectCard,PostCard}.astro`, `src/pages/[locale]/index.astro`, `src/pages/404.astro`, `test/pages/{home,notfound}.test.ts`                                  | Home and localized 404                             | 5.6  |
| `e2e/public-shell.spec.ts`                                                                                                                                                           | Browser flows                                      | 5.7  |
| `DESIGN.md`, `.impeccable/design.json`, `test/design/design-md.test.ts`, `README.md`                                                                                                 | Documented system, sync test, what works           | 5.8  |

## Builder calls made in this plan

- **Direction: Museum Wall Label** (owner, hand 4, safer register, 2026-12-17). An off-white wall, the name set large like an exhibition title, one white label beside it (headline, availability, intro, the headline captioned in the other translated languages, "Get in touch"), and the works hung below with their own labels. Space is the main material. No shadows, gradients, icons, rounded corners or rules; the only line is the active-item underline.
- **One font family by design:** `@fontsource-variable/manrope` 5.3.2 (weight carries the hierarchy: 600 display, 700 label titles, 400–500 text). Verified to ship `manrope-vietnamese-wght-normal.woff2` with `U+1EA0-1EF9`. The font test therefore requires at least one import, not two. `schibsted-grotesk` has no Vietnamese subset (the negative probe).
- **Captions in other languages are identity, not fallback.** The label captions the headline of every _other_ locale that has a profile translation, each in an element with its own `lang`. They appear only when the current locale has its own translation; a page without one still shows the notice and no other-language text. Home calls `getProfile` once per locale (three small reads) for this.
- **Locale switch and label motion are CSS only:** cross-document `@view-transition { navigation: auto; }` with `view-transition-name: wall-label` on the label, and a one-time fade-in of the label, both inside `prefers-reduced-motion: no-preference`. No client JS is added.
- **Colour tokens use `light-dark()`** with `color-scheme`, so one declaration serves light, dark and the `prefers-color-scheme` system mode; `[data-theme="light"|"dark"]` only sets `color-scheme`. The build output keeps `light-dark(...)` intact (verified).
- **Public rules are scoped to `:root[data-theme]`** so Phase 3's admin pages, which import the same `global.css` but never set `data-theme`, keep Tailwind's defaults.
- **CSP hash for the theme script (verified, differs from an earlier assumption).** With `security.csp: true`, Astro did **not** add the `is:inline` script's hash to the header (the module script from a `<script>` tag was hashed; the inline one was not), and `Astro.csp.insertScriptHash` called from the layout also had no effect. What works: `security.csp: { scriptDirective: { hashes: [themeHash] } }` in `astro.config.mjs`, where `themeHash` is computed from the same `THEME_INIT_SCRIPT` constant that the layout inlines with `set:html`. The e2e test recomputes every inline script's hash from the response body and asserts it is in the header. This conflicts with parent fact 4 and the Public UI contract ("CSP hashes it automatically"); see Parent plan changes needed.
- **`PublicLayout` extra props and slot:** the parent contract lists `{ locale, title, description, alternates, path, noindex?, jsonLd? }`. This plan adds optional `owner?: Owner` (name, email, links for header brand and footer) and a named slot `head` for Phase 6 canonical/`hreflang`/OG tags. Both optional, so the contract's callers still type-check.
- **`alternates` semantics:** `Alternate[]` = only those locales are links (to their own slug via `path(l, slug)`); `"all"` = every locale links to `path(l)` (singleton pages such as home whose chrome exists in all three); `"none"` = no other locale links (404). The current locale is never a link.
- **Home uses `alternates="all"`:** switching to `/fr` when French is untranslated shows the localized chrome plus the missing-translation notice, per spec §6.
- **Featured work on home:** up to three featured projects (`featured: true`), else the first three, hung in one row like the sketch; `listProjects` is already ordered featured first. Posts: `limit: 3`, as plain label lines (date, title, excerpt).
- **"Get in touch" on the label** goes to `mailto:<profile email>` when the profile has one, else to `routes.contact(locale)` (Phase 7). The mock email makes it work now.
- **Work plates:** each work on home hangs a plate: the project's `coverKey` as `/media/<key>` (`alt=""`, decorative, because the title follows; width/height set, lazy) or an empty `bg-line` plate when there is none. No portrait on home in this direction (`portraitKey` is unused until Phase 6's About page).
- **Header navigation is always the five contract labels** (Work, Journal, About, Résumé, Contact) and links to Phase 6/7 routes that 404 until those phases land (expected, not tested). Routes are centralized in `src/lib/routes.ts` (`/projects`, `/blog`, `/about`, `/resume`, `/contact`, matching spec §6).
- **No mobile menu.** Five short links wrap onto a second row at 320 px with 44 px targets (verified: no horizontal scroll in en/fr/vi). The spec allows a mobile menu "if needed"; it is not needed, so no client JS beyond the theme toggle.
- **Theme toggle** is a two-state button (`aria-pressed` = dark) rendered `hidden` and revealed by its script, so it never shows without working. It stores `light`/`dark`; absence means `system`. Reset to system is not offered.
- **The CSP e2e test checks bare `<script>` bodies only.** Its regex skips `<script type="application/ld+json">` (data, not executed, so not subject to `script-src`) and Astro's module scripts (`type="module"`, hashed by Astro). The scout's concern that JSON-LD would break it does not apply.
- **Vitest test for `DESIGN.md` compares the set of colour values**, not key names, so renaming keys in the skill's output does not break it.
- **Unverified, verify during execution:** (a) a full impeccable direction round with the decision page (2026-12-17: `concept-seed` ran signed out against the catalog, `source: api`, and printed an assignment plus challengers; `serve-question` and the finish reviewer were not run) and the taste gate against an Astro server URL (its markers are taste-kit specific, hence the waiver rule in Task 5.8); (b) visual quality of the default direction (never screenshotted; Task 5.8 presentation checks do that); (c) 200% zoom and a keyboard pass beyond the skip link; (d) `pnpm check` on the real repo (the spike tree had unrelated stale files, so `astro check` over the whole tree was not clean; the new files produced no errors); (e) Manrope was checked for the Vietnamese subset and the palette for contrast, but neither has been rendered in the Astro build yet.

## Checked (spike, 2026-12-15, `/tmp/v5spike/p5` and `/tmp/v5spike/p5e`)

- **CSP:** built server header for `/en` contained the theme script hash only with the config-level `scriptDirective.hashes`; `csp: true` alone and `Astro.csp.insertScriptHash` in the layout both left it out (three runs, `hash.mjs` recomputing sha256 of each inline script). With the config hash, the e2e CSP test passed.
- **Fonts (spike, direction A, historical; Manrope is checked under Builder calls):** `@fontsource-variable/bricolage-grotesque` 5.3.2 and `hanken-grotesk` 5.3.1 each contain `*-vietnamese-wght-normal.woff2`; a production build emitted both into `dist/client/_astro/`; Chromium loaded a font face with `U+1EA0-1EF9` on `/vi` and made no foreign request. `schibsted-grotesk` has no vietnamese file (the font test fails on it, verified). `onest`, `source-serif-4` (`opsz.css`), `literata` and `libre-franklin` have it too.
- **Dictionaries:** deleting one key from `fr.ts` gives `ts(2741): Property 'cards' is missing` from `astro check` and fails the Vitest key test.
- **Vitest (spike figure; this plan's test set totals 21 tests across 9 files):** 9 files, 18 tests green (i18n, layout, public-layout, home, notfound, init-script, contrast, fonts, design-md). Biome format and lint clean on all new files. `impeccable detect --json` on components, layouts, home and styles: `[]`.
- **Playwright (Docker, `mcr.microsoft.com/playwright:v1.66.0-noble`, iPhone 13 profile, built server):** the five specs in Task 5.7 passed.
- **Contrast (wall label, 2026-12-17):** minimum text ratio 5.98 (muted on light canvas) and 6.90 (muted on dark surface); accent 6.80 / 8.37 or better; `line-strong` equals `ink`. The spike's direction A figures were 6.2 and 7.4, and its two alternates (blue; olive-lime) pass the same test with their listed values.

---

### Task 5.1: Product truth and the direction round (owner decision task, then stop)

**Files:**

- Create: `PRODUCT.md`, `.impeccable/config.json`, the home surface brief written by `impeccable surface-brief write`
- Modify: `.gitignore` (skill working folders)
- Not here: `DESIGN.md`. impeccable's documenter writes it from the built pages in Task 5.8 (`reference/new-work.md` §5: a rulebook written before the build gets defended against reality).

**Interfaces:**

- Consumes: v4's `PRODUCT.md` for audience and positioning only (below). The v4 visuals (palette, accent presets, Be Vietnam Pro) are **not** carried over unless the owner chooses them.
- Produces: `PRODUCT.md` (impeccable product schema 1), `buildPath: "code"` in `.impeccable/config.json`, and a `## Direction contract` (THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, FORM with `seed:`, FINISH) in `.impeccable/surfaces/src-pages-locale-index-astro.md`. Task 5.1b turns the contract into Tasks 5.2–5.6.

This task is interactive. The skills ask the owner questions; never answer them for the owner. **Tasks 5.2, 5.5 and 5.6 do not start** until Task 5.1b has rewritten them. Tasks 5.3 and 5.4 may run in parallel with this task.

The skill lives outside the repo. Its references write `.agents/skills/impeccable/scripts/impeccable`; in this repo use the user-level copy:

```bash
IMP=~/.agents/skills/impeccable/scripts/impeccable
REF=~/.agents/skills/impeccable/reference
cat ~/.agents/skills/impeccable/scripts/VERSION   # 0.1.34 (`impeccable --version` prints the engine version, 4.13.0)
```

- [ ] **Step 1: Content gate.** The owner enters real content in `/admin` (Phase 4): an English profile (name, headline, intro), at least two projects (one featured) and two posts, all published, plus French and Vietnamese profile translations. The executor does not invent this content. Check it:

```bash
sqlite3 data/portfolio.db "select locale from profile_translations order by locale;
  select 'projects', count(*) from project_translations where locale = 'en' and state = 'published';
  select 'featured', count(*) from projects where featured_position is not null;
  select 'posts', count(*) from post_translations where locale = 'en' and state = 'published';"
```

Expected: `en`, `fr`, `vi`, then `projects|2` or more, `featured|1` or more, `posts|2` or more. Otherwise ask the owner. Steps 2–3 may proceed without content; Step 4 (the direction round) does not, because the owner judges directions against real strings. Re-check before Task 5.6 Step 5 and Task 5.8. (On 2026-12-17 the local database was empty.)

- [ ] **Step 2: Recover v4's product facts.**

```bash
git show adc15e32:PRODUCT.md > tmp/v4-PRODUCT.md
```

The v4 file says: primary audience hiring managers and recruiters skimming cold from a link, secondary developer peers reading the blog; the owner is a **product engineer** working across **English, French and Vietnamese**, and that trilingual capability is part of the identity, never a hidden utility; principles: identity before ornament, proof over claims, three languages first-class, one clear next step, layouts that survive long French/Vietnamese strings and missing translations; accessibility: AA contrast in both themes, keyboard with visible focus, reduced motion, 320 px and 200% zoom, correct `lang`/`hreflang`. Open: exact job title, seniority, location, remote preference. v4's technology facts (Rails, Hotwire, accent presets) are obsolete; do not copy them.

- [ ] **Step 3: `impeccable init` (product truth) with the owner.**

```bash
"$IMP" context
```

Expected: the output starts with `NO_PRODUCT_MD`. It also reports `IMAGE_GEN_AVAILABLE` (an OpenAI key is present). Follow `$REF/init.md`: interview the owner (at most three questions per round; confirm the v4 facts above rather than re-asking them). Then write `PRODUCT.md` with that reference's template: `# Product`, the `<!-- impeccable:product-schema 1 -->` comment verbatim, Platform `web`, Stack `Astro 7 SSR, Tailwind 4, delegated to the v5 plan`, and the remaining sections. Do not ask about colours or typography here. **Owner decision point 1:** the owner confirms `PRODUCT.md`.

**Build path (already decided, 2026-12-17): code-first.** Write `{"buildPath": "code"}` to `.impeccable/config.json` (merge with any keys already there). Because `IMAGE_GEN_AVAILABLE` is reported, the decision page still renders a build-path toggle and expects comp reserves (see Step 4). To keep the key unbilled, run the round with the OpenAI key unset in that shell (`env -u OPENAI_API_KEY "$IMP" …`; confirm with `context` that `IMAGE_GEN_AVAILABLE` is gone). Then no toggle renders and cards carry palette chips and facts. If the key cannot be unset and the owner flips the toggle (`--wait` prints `BUILD PATH FLIPPED`), ask the owner before generating any image.

- [ ] **Step 4: The direction round (`$REF/new-work-world.md`) for the home page as an Experience-mode surface.** Read `$REF/new-work.md` and `$REF/new-work-world.md` in full first. Do `new-work-world.md` steps 1–3 **before** the roll: name the mechanism and the audience's scene, list **seven** concrete visual systems from the audience's world, ordered by resonance, and turn them into complete directions. Then roll:

```bash
"$IMP" concept-seed --scope direction --mode experience
```

Follow its output exactly. It assigns one of your own grounded directions by index (a test roll on 2026-12-17 assigned 4 of 7) and deals catalog challengers (it works signed out, `source: api`). Fuse and judge each challenger as the output says. Build the payload from `"$IMP" serve-question --schema`: every card declares `kind` (`assigned`, `pick`, `challenger`, `grounded`), challengers carry `catalogId` (the printed SOURCE ID), every card has the same anatomy (thesis, palette, materials, first viewport, honest risk) plus a first-viewport `html` sketch or `wireframe`, and a `canonCard` is included. Then `--start --payload <file>`, then `--wait --key <key>`, repeating while it exits 3. Put the payload under `tmp/impeccable/`. Re-roll, exit 4 and exit 5 handling is as the reference says. If `--start` exits 2, ask through `ask_user_question` and say so. **Owner decision point 2:** the owner picks a direction, re-rolls, or takes the category-standard exit.

Rules on top of the skill's: every font must be an `@fontsource-variable` (or `@fontsource`) package; no CDN (the CSP and privacy stance forbid it). The direction must keep these spec constraints: light and dark themes, AA contrast, readable at 320 px, the three languages visible as identity, no silent English fallback. A direction that cannot keep them is grounds for a factual re-roll. The skill's reflex-font list applies.

The planning spike's three hands (A "Trilingual Index": Bricolage Grotesque + Hanken Grotesk, teal; B "Editorial Serif": Source Serif 4 + Onest, blue; C "Plain Monochrome": Libre Franklin + Literata) may sit among your grounded list. They have no special standing: the roll decides.

- [ ] **Step 5: Check the chosen fonts cover Vietnamese before locking them.** Use a scratch directory so the lockfile is not touched yet:

```bash
mkdir -p tmp/fontcheck && cd tmp/fontcheck && npm pack --silent @fontsource-variable/<display> @fontsource-variable/<body> && for f in *.tgz; do tar -xzf "$f" && grep -c 'U+1EA0-1EF9' package/index.css && ls package/files | grep -c vietnamese; rm -rf package; done; cd -
```

Expected: both counts are at least `1` for each package. A package without them (for example `schibsted-grotesk`) is rejected, and the owner picks again. If a family needs a non-default stylesheet (for example `opsz.css`), note which one for Task 5.1b.

- [ ] **Step 6: Record the direction contract.** Write the contract into one body file under `tmp/impeccable/home-brief.md`, roughly 150 words in six blocks (`$REF/new-work.md` §5):

- THESIS: the one idea, and the category default it refuses.
- OWN-WORLD: the palette as light/dark hex per role (canvas, surface, ink, muted, line, line-strong, accent, accent-ink), the two font packages, and the component language.
- STORY.
- FIRST VIEWPORT: the exact composition and where the primary action sits.
- FORM: the chosen form, its position on the ordered list, and `seed:` plus 16 hex from the SEED REFERENCE.
- FINISH, verbatim: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance".

Then:

```bash
"$IMP" surface-brief write "src/pages/[locale]/index.astro" tmp/impeccable/home-brief.md "src/pages/404.astro" "src/layouts/PublicLayout.astro"
"$IMP" surface-brief read "src/pages/[locale]/index.astro"
```

Expected: the read shows all six blocks with the `seed:` line, written to `.impeccable/surfaces/src-pages-locale-index-astro.md`. The contract never goes into `src/` or rendered HTML. OWN-WORLD and FIRST VIEWPORT are the inputs to Task 5.1b.

- [ ] **Step 7: Ignore the skills' working folders, then commit.**

Append to `.gitignore` under `# Agent scratch`:

```gitignore
.impeccable/mocks/
.impeccable/review/
.taste-skill/
```

```bash
git add .gitignore PRODUCT.md .impeccable
git status --short   # only PRODUCT.md, .gitignore, .impeccable/config.json, .impeccable/surfaces/src-pages-locale-index-astro.md
git commit -m "docs(design): product truth and the chosen direction"
```

**Stop here.** Report the chosen direction to the owner and hand off to Task 5.1b.

### Task 5.1b: Amend this plan from the chosen direction (planning, no product code)

**Files:**

- Modify: this plan (Tasks 5.2, 5.5, 5.6 and Builder calls); the parent plan if a contract changes

Tasks 5.3 (dictionaries) and 5.4 (theme script and CSP hash) are direction-independent and may be executed before this amendment. Tasks 5.2, 5.5 and 5.6 carried **direction A placeholders** (values, `@import` lines, markup and class lists) until this task rewrote them.

**Done 2026-12-17** (Museum Wall Label; mock content per the owner, see Status).

- [x] **Step 1: Rewrite the direction-dependent steps** from the surface brief:
  - Task 5.2: the `@import` lines, font stacks, the `light-dark()` values and the type-scale utilities.
  - Task 5.5: header, footer, switcher and toggle markup and classes.
  - Task 5.6: home composition, list cards and the 404 markup. Add or remove the matching `home.*`/`cards.*` keys in `en`/`fr`/`vi` in the same Task 5.6 commit; Task 5.3's home keys were direction A copy (now `getInTouch`, `alsoIn`, work and journal keys).

  Keep unchanged: every test name in Review Focus, the contracts (`PublicLayout` props, `alternates` semantics, `dictionary`), the `:root[data-theme]` scoping, and the token names (`--canvas … --accent-ink`) that the contrast test reads. If the direction needs a token or a component the tests do not cover (for example card imagery from `coverKey`), add its test in the same task.

- [x] **Step 2: Verify the amended plan:** `pnpm dlx prettier@3 --check <this plan>`, then a fresh reviewer subagent reads Tasks 5.2–5.8 against the surface brief and `PRODUCT.md`. The owner approves the amended plan (**owner decision point 3**).
- [x] **Step 3: Commit** (docs only): `git commit -m "docs(plan): phase 5 tasks from the chosen direction"`.

### Task 5.2: Tokens, fonts and the design tests

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml`, `src/styles/global.css`
- Test: `test/design/contrast.test.ts`, `test/design/fonts.test.ts` (`design-md.test.ts` moves to Task 5.8, where `DESIGN.md` is written)

**Interfaces:**

- Consumes: the palette and font recorded in the surface brief (Museum Wall Label).
- Produces: Tailwind utilities `bg-canvas bg-surface bg-line text-ink text-muted border-line border-line-strong bg-accent text-accent text-accent-ink decoration-accent font-display max-w-page text-display text-title text-lede` and the `wall-label` class (view-transition name plus one fade-in); custom properties `--canvas --surface --ink --muted --line --line-strong --accent --accent-ink` (light and dark through `light-dark()`), active only under `:root[data-theme]`.

- [ ] **Step 1: Install the font.**

```bash
pnpm add @fontsource-variable/manrope
```

Expected: added with no build-script prompt (it ships only CSS and woff2).

- [ ] **Step 2: Write the tests first.**

`test/design/contrast.test.ts`:

<!-- prettier-ignore -->
````ts
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

/** Reads `--name: light-dark(#aaaaaa, #bbbbbb);` from :root into { light, dark }. */
function token(name: string): { light: string; dark: string } {
  const match = new RegExp(
    `--${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`,
    "i",
  ).exec(css);
  if (!match) throw new Error(`token --${name} not found as light-dark(#hex, #hex)`);
  return { light: match[1], dark: match[2] };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum ratio]: 4.5 for text, 3 for UI boundaries and large text. */
const PAIRS: [string, string, number][] = [
  ["ink", "canvas", 4.5],
  ["ink", "surface", 4.5],
  ["muted", "canvas", 4.5],
  ["muted", "surface", 4.5],
  ["accent", "canvas", 4.5],
  ["accent", "surface", 4.5],
  ["accent-ink", "accent", 4.5],
  ["line-strong", "canvas", 3],
  ["line-strong", "surface", 3],
];

test("text and control colours meet WCAG AA in both themes", () => {
  for (const [fg, bg, min] of PAIRS) {
    for (const theme of ["light", "dark"] as const) {
      const ratio = contrast(token(fg)[theme], token(bg)[theme]);
      expect(ratio, `${fg} on ${bg} (${theme}) = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
    }
  }
});
````

`test/design/fonts.test.ts`:

<!-- prettier-ignore -->
````ts
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

/** Every `@import "@fontsource…"` in global.css: the package directory and the stylesheet it loads. */
const imports = [
  ...css.matchAll(/@import\s+"(@fontsource(?:-variable)?\/[^"/]+)(\/[^"]+)?";/g),
].map((m) => ({
  dir: `node_modules/${m[1]}`,
  file: m[2] ? m[2].slice(1) : "index.css",
  name: m[1],
}));

test("the design uses self-hosted fontsource families only", () => {
  expect(imports.length).toBeGreaterThanOrEqual(1);
  expect(css).not.toMatch(/https?:\/\//);
  expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|typekit/i);
});

test("every imported font stylesheet ships a Vietnamese subset", () => {
  for (const { dir, file, name } of imports) {
    const faces = readFileSync(`${dir}/${file}`, "utf8");
    const vietnamese = /\/\* [a-z0-9-]+-vietnamese-[a-z-]+ \*\/\s*@font-face\s*{[^}]*}/.exec(
      faces,
    )?.[0];
    expect(vietnamese, `${name}/${file} has a vietnamese @font-face`).toBeDefined();
    expect(vietnamese, `${name}/${file} covers U+1EA0-1EF9`).toContain("U+1EA0-1EF9");
    const woff2 = /url\(\.\/(files\/[^)]+\.woff2)\)/.exec(vietnamese ?? "")?.[1];
    expect(woff2 && existsSync(`${dir}/${woff2}`), `${name} ${woff2} exists`).toBe(true);
  }
});
````

- [ ] **Step 3: Run to verify RED.**

Run: `pnpm vitest run test/design`
Expected: `contrast.test.ts` fails with `token --ink not found as light-dark(#hex, #hex)` (Phase 1's `global.css` has only the Tailwind import), `fonts.test.ts` fails with `expected 0 to be greater than or equal to 1`.

- [ ] **Step 4: Implement `src/styles/global.css`.** Replace Phase 1's single line. Values are the surface brief's OWN-WORLD line (Museum Wall Label).

`src/styles/global.css`:

<!-- prettier-ignore -->
````css
@import "@fontsource-variable/manrope";
@import "tailwindcss";

/* Tokens: Museum Wall Label. One family; weight carries the hierarchy. DESIGN.md documents them (Task 5.8). */
@theme inline {
  --font-display: "Manrope Variable", ui-sans-serif, system-ui, sans-serif;
  --font-body: "Manrope Variable", ui-sans-serif, system-ui, sans-serif;
  --color-canvas: var(--canvas);
  --color-surface: var(--surface);
  --color-ink: var(--ink);
  --color-muted: var(--muted);
  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-accent: var(--accent);
  --color-accent-ink: var(--accent-ink);
  --container-page: 78rem;
}

/* Everything below applies only to public pages: PublicLayout sets <html data-theme>.
   The admin shell (no data-theme) keeps Tailwind's defaults. */
:root[data-theme] {
  color-scheme: light dark;
  /* Wall, label card, ink, captions, plates, underlines, the one green. */
  --canvas: light-dark(#f4f4f2, #121413);
  --surface: light-dark(#ffffff, #1b1e1c);
  --ink: light-dark(#161616, #ededea);
  --muted: light-dark(#5d5d5d, #a3a7a4);
  --line: light-dark(#dcdcd8, #2e3330);
  --line-strong: light-dark(#161616, #ededea);
  --accent: light-dark(#2f5d50, #8cc2b0);
  --accent-ink: light-dark(#ffffff, #121413);
}
:root[data-theme="light"] {
  color-scheme: light;
}
:root[data-theme="dark"] {
  color-scheme: dark;
}

@layer base {
  :root[data-theme] {
    font-family: var(--font-body);
    -webkit-text-size-adjust: 100%;
    scroll-padding-top: 1rem;
  }
  :root[data-theme] body {
    background: var(--canvas);
    color: var(--ink);
    font-size: 1.0625rem;
    font-weight: 450;
    line-height: 1.6;
  }
  :root[data-theme] :is(h1, h2, h3) {
    font-family: var(--font-display);
    letter-spacing: -0.02em;
    line-height: 1.1;
    text-wrap: balance;
  }
  /* Vietnamese stacks two diacritics on capitals; tight leading clips them. */
  :root[data-theme]:lang(vi) :is(h1, h2, h3) {
    line-height: 1.25;
  }
  :root[data-theme] :focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 3px;
  }
  :root[data-theme] main:focus {
    outline: none;
  }
}

/* Type scale (DESIGN.md Typography). */
/* Type scale (DESIGN.md Typography). The exhibition title is the only large type on a page. */
@utility text-display {
  font-size: clamp(3rem, 1.5rem + 6.5vw, 7rem);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 0.95;
}
@utility text-title {
  font-size: clamp(1.5rem, 1.2rem + 1.4vw, 2.25rem);
  font-weight: 600;
  letter-spacing: -0.02em;
}
@utility text-lede {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.35;
}

/* The wall label keeps its place across a locale switch; only its words change. */
.wall-label {
  view-transition-name: wall-label;
}

@media (prefers-reduced-motion: no-preference) {
  @view-transition {
    navigation: auto;
  }
  ::view-transition-group(wall-label) {
    animation-duration: 180ms;
  }
  .wall-label {
    animation: label-in 400ms 150ms ease-out both;
  }
  @keyframes label-in {
    from {
      opacity: 0;
    }
  }
  a,
  button {
    transition:
      text-decoration-color 120ms ease,
      color 120ms ease;
  }
}
````

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/design && pnpm check; echo EXIT=$?`
Expected: `test/design` 2 files 3 tests passed, `EXIT=0`. Negative probe (optional, proves the font test bites): temporarily import `@fontsource-variable/schibsted-grotesk` (`pnpm add -D` it for the probe) next to Manrope and see `has a vietnamese @font-face` fail; revert and remove it.

- [ ] **Step 6: Commit.**

```bash
git add package.json pnpm-lock.yaml src/styles/global.css test/design
git commit -m "feat(design): tokens, self-hosted fonts and design tests"
```

### Task 5.3: Dictionaries and `dictionary(locale)`

**Files:**

- Create: `src/lib/i18n/dictionaries/en.ts`, `src/lib/i18n/dictionaries/fr.ts`, `src/lib/i18n/dictionaries/vi.ts`, `src/lib/i18n/t.ts`
- Test: `test/i18n/dictionaries.test.ts`

**Interfaces:**

- Consumes: `Locale` (Phase 1).
- Produces (parent "Public UI" contract): `en` (`as const`), `type Dictionary`, `fr: Dictionary`, `vi: Dictionary`, `dictionary(locale): Dictionary`. Phase 6 and 7 add their keys to all three files in the same commit as the page that uses them.

- [ ] **Step 1: Write the failing test.**

`test/i18n/dictionaries.test.ts`:

<!-- prettier-ignore -->
````ts
import { expect, test } from "vitest";
import { LOCALES } from "../../src/lib/i18n/locales";
import { dictionary } from "../../src/lib/i18n/t";

type Leaf = string | ((...args: string[]) => string);
interface Tree {
  [key: string]: Leaf | Tree;
}

function flatten(node: Tree, prefix = ""): Map<string, Leaf> {
  const out = new Map<string, Leaf>();
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string" || typeof value === "function") out.set(path, value);
    else for (const [p, v] of flatten(value, path)) out.set(p, v);
  }
  return out;
}

const SAMPLES = ["2026", "Ada Lovelace"];
/** Calls an interpolating string with one sample per declared parameter. */
const text = (leaf: Leaf): string =>
  typeof leaf === "function" ? leaf(...SAMPLES.slice(0, leaf.length)) : leaf;

test("every public UI string key exists in all three locales", () => {
  const maps = Object.fromEntries(
    LOCALES.map((l) => [l, flatten(dictionary(l) as unknown as Tree)]),
  );
  const expected = [...maps.en.keys()].sort();
  expect(expected.length).toBeGreaterThan(20);
  for (const locale of LOCALES) {
    expect([...maps[locale].keys()].sort(), `keys of ${locale}`).toEqual(expected);
  }
});

test("no public UI string is empty and interpolating functions keep their arguments", () => {
  for (const locale of LOCALES) {
    for (const [path, leaf] of flatten(dictionary(locale) as unknown as Tree)) {
      expect(text(leaf).trim(), `${locale}.${path}`).not.toBe("");
      if (typeof leaf === "function") {
        for (const sample of SAMPLES.slice(0, leaf.length)) {
          expect(text(leaf), `${locale}.${path} uses every argument`).toContain(sample);
        }
      }
    }
  }
});
````

- [ ] **Step 2: Run to verify RED.**

Run: `pnpm vitest run test/i18n`
Expected: fail with `Cannot find module '../../src/lib/i18n/t'`.

- [ ] **Step 3: Implement the dictionaries.** French and Vietnamese strings are drafts for the owner to review (the owner is a native speaker of the three languages; flag any they want reworded in the PR).

`src/lib/i18n/dictionaries/en.ts`:

<!-- prettier-ignore -->
````ts
/** Same shape as T, every string widened to `string` (functions keep their parameters). */
type DeepWiden<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: DeepWiden<T[K]> };

export const en = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Skip to main content", mainNav: "Main" },
  nav: {
    work: "Work",
    journal: "Journal",
    about: "About",
    resume: "Résumé",
    contact: "Contact",
  },
  theme: { toggle: "Dark theme" },
  language: { label: "Language", unavailable: "not available in this language" },
  missing: {
    notice: "This page is not yet available in English.",
    readEnglish: "Read the English version",
  },
  notFound: {
    title: "Page not found",
    body: "This page does not exist or has moved.",
    home: "Go to the home page",
  },
  home: {
    getInTouch: "Get in touch",
    alsoIn: "In my other languages",
    workHeading: "Selected work",
    allWork: "All work",
    emptyWork: "No projects published in English yet.",
    journalHeading: "From the journal",
    allJournal: "All posts",
    emptyJournal: "No posts published in English yet.",
    empty: "Nothing is published yet.",
  },
  cards: { present: "present" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Elsewhere",
    email: "Email",
  },
} as const;

export type Dictionary = DeepWiden<typeof en>;
````

`src/lib/i18n/dictionaries/fr.ts`:

<!-- prettier-ignore -->
````ts
import type { Dictionary } from "./en";

export const fr: Dictionary = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Aller au contenu principal", mainNav: "Principale" },
  nav: {
    work: "Réalisations",
    journal: "Journal",
    about: "À propos",
    resume: "CV",
    contact: "Contact",
  },
  theme: { toggle: "Thème sombre" },
  language: { label: "Langue", unavailable: "non disponible dans cette langue" },
  missing: {
    notice: "Cette page n’est pas encore disponible en français.",
    readEnglish: "Lire la version anglaise",
  },
  notFound: {
    title: "Page introuvable",
    body: "Cette page n’existe pas ou a été déplacée.",
    home: "Aller à l’accueil",
  },
  home: {
    getInTouch: "Me contacter",
    alsoIn: "Dans mes autres langues",
    workHeading: "Réalisations choisies",
    allWork: "Toutes les réalisations",
    emptyWork: "Aucun projet publié en français pour l’instant.",
    journalHeading: "Dans le journal",
    allJournal: "Tous les articles",
    emptyJournal: "Aucun article publié en français pour l’instant.",
    empty: "Rien n’est encore publié.",
  },
  cards: { present: "aujourd’hui" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Ailleurs",
    email: "E-mail",
  },
};
````

`src/lib/i18n/dictionaries/vi.ts`:

<!-- prettier-ignore -->
````ts
import type { Dictionary } from "./en";

export const vi: Dictionary = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Chuyển đến nội dung chính", mainNav: "Chính" },
  nav: {
    work: "Dự án",
    journal: "Bài viết",
    about: "Giới thiệu",
    resume: "Hồ sơ",
    contact: "Liên hệ",
  },
  theme: { toggle: "Giao diện tối" },
  language: { label: "Ngôn ngữ", unavailable: "chưa có bằng ngôn ngữ này" },
  missing: {
    notice: "Trang này chưa có bản tiếng Việt.",
    readEnglish: "Đọc bản tiếng Anh",
  },
  notFound: {
    title: "Không tìm thấy trang",
    body: "Trang này không tồn tại hoặc đã được chuyển.",
    home: "Về trang chủ",
  },
  home: {
    getInTouch: "Liên hệ với tôi",
    alsoIn: "Bằng các ngôn ngữ khác của tôi",
    workHeading: "Dự án nổi bật",
    allWork: "Tất cả dự án",
    emptyWork: "Chưa có dự án nào bằng tiếng Việt.",
    journalHeading: "Từ các bài viết",
    allJournal: "Tất cả bài viết",
    emptyJournal: "Chưa có bài viết nào bằng tiếng Việt.",
    empty: "Chưa có nội dung nào được đăng.",
  },
  cards: { present: "nay" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Nơi khác",
    email: "Email",
  },
};
````

`src/lib/i18n/t.ts`:

<!-- prettier-ignore -->
````ts
import type { Locale } from "./locales";
import { type Dictionary, en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";
import { vi } from "./dictionaries/vi";

const dictionaries: Record<Locale, Dictionary> = { en, fr, vi };

/** The public UI strings for a locale. Never falls back: a missing key is a type error. */
export function dictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
````

- [ ] **Step 4: Run to verify GREEN, and prove the type contract.**

Run: `pnpm vitest run test/i18n/dictionaries.test.ts && pnpm typecheck; echo EXIT=$?`
Expected: `2 passed`, `EXIT=0`. Then delete the `cards:` line from `fr.ts` and run `pnpm typecheck`: `ts(2741): Property 'cards' is missing in type …` (and the Vitest key test fails); restore the line.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/i18n test/i18n
git commit -m "feat(i18n): typed public dictionaries for en, fr and vi"
```

### Task 5.4: No-flash theme script and its CSP hash

**Files:**

- Create: `src/lib/theme/init-script.ts`
- Modify: `astro.config.mjs`
- Test: `test/theme/init-script.test.ts`

**Interfaces:**

- Consumes: Phase 1's `astro.config.mjs` (`security: { checkOrigin: true, csp: true }`, plus Phase 4's `actionBodySizeLimit`).
- Produces: `THEME_STORAGE_KEY`, `THEME_INIT_SCRIPT` (a self-contained IIFE string) used by `PublicLayout` and the toggle; the CSP `script-src` includes its hash.

- [ ] **Step 1: Write the failing test.**

`test/theme/init-script.test.ts`:

<!-- prettier-ignore -->
````ts
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { THEME_INIT_SCRIPT } from "../../src/lib/theme/init-script";

function run(stored: string | null | "throws"): string | undefined {
  const root: { dataset: { theme?: string } } = { dataset: {} };
  runInNewContext(THEME_INIT_SCRIPT, {
    document: { documentElement: root },
    localStorage: {
      getItem: () => {
        if (stored === "throws") throw new Error("blocked");
        return stored;
      },
    },
  });
  return root.dataset.theme;
}

test("the init script applies a saved theme before first paint", () => {
  expect(run("dark")).toBe("dark");
  expect(run("light")).toBe("light");
});

test("the init script falls back to system for nothing, junk or blocked storage", () => {
  expect(run(null)).toBe("system");
  expect(run("purple")).toBe("system");
  expect(run("throws")).toBe("system");
});
````

- [ ] **Step 2: Run to verify RED.** `pnpm vitest run test/theme` → `Cannot find module '../../src/lib/theme/init-script'`.

- [ ] **Step 3: Implement the script module.**

`src/lib/theme/init-script.ts`:

<!-- prettier-ignore -->
````ts
export const THEME_STORAGE_KEY = "theme";
export const THEME_INIT_SCRIPT = `(()=>{let t="system";try{t=localStorage.getItem("${THEME_STORAGE_KEY}")??"system"}catch{}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:"system"})();`;
````

- [ ] **Step 4: Register its hash in `astro.config.mjs`.** Keep every existing key; add the imports, the `themeHash` constant and replace `csp: true` with the object. (`astro.config.mjs` is a config file, so `node:crypto` is allowed there.)

<!-- prettier-ignore -->
````js
import { createHash } from "node:crypto";
import { THEME_INIT_SCRIPT } from "./src/lib/theme/init-script.ts";

// Astro's csp:true hashes its own scripts but not an `is:inline` script, and
// Astro.csp.insertScriptHash from a layout had no effect (verified), so the
// hash of the one theme script is registered here, from the same string.
const themeHash = `sha256-${createHash("sha256").update(THEME_INIT_SCRIPT).digest("base64")}`;

// inside defineConfig({ ... }):
//   security: {
//     checkOrigin: true,
//     csp: { scriptDirective: { hashes: [themeHash] } },
//     actionBodySizeLimit: 12 * 1024 * 1024,
//   },
````

Keep `actionBodySizeLimit` if Phase 4 added it. Importing a `.ts` file from `astro.config.mjs` works under Node 24 (type stripping; the spike did exactly this).

- [ ] **Step 5: Run to verify GREEN.**

Run: `pnpm vitest run test/theme && pnpm build && pnpm check; echo EXIT=$?`
Expected: `2 passed`, `EXIT=0`. The header check happens in Task 5.7's e2e once the layout exists.

- [ ] **Step 6: Commit.**

```bash
git add src/lib/theme astro.config.mjs test/theme
git commit -m "feat(theme): no-flash init script with a CSP hash"
```

### Task 5.5: Public layout, header, language switcher, theme toggle, footer, missing-translation notice

**Files:**

- Create: `src/lib/routes.ts`, `src/lib/public/owner.ts`, `src/layouts/PublicLayout.astro`, `src/components/public/SiteHeader.astro`, `SiteFooter.astro`, `ThemeToggle.astro`, `LanguageSwitcher.astro`, `MissingTranslation.astro`
- Test: `test/pages/layout.test.ts`, `test/pages/public-layout.test.ts`

**Interfaces:**

- Consumes: `dictionary` (5.3), `THEME_INIT_SCRIPT` (5.4), tokens (5.2), `Alternate` (Phase 2), `Locale` (Phase 1).
- Produces (parent "Public UI" contract plus Builder calls): `PublicLayout` props `{ locale, title, description, alternates: Alternate[] | "all" | "none", path: (l, slug?) => string, noindex?, jsonLd?, owner? }` and slot `head`; `LanguageSwitcher` props `{ locale, alternates, path }`; `MissingTranslation` props `{ locale, enPath }` (root has `data-missing-translation`); `routes` (`home work project journal post about resume contact`); `Owner` and `ownerFrom(profile)`.

- [ ] **Step 1: Write the failing tests.**

`test/pages/layout.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import LanguageSwitcher from "../../src/components/public/LanguageSwitcher.astro";
import MissingTranslation from "../../src/components/public/MissingTranslation.astro";
import { routes } from "../../src/lib/routes";

const path = (l: "en" | "fr" | "vi", slug?: string) =>
  slug ? `/${l}/blog/${slug}` : routes.home(l);

async function render(
  component: Parameters<AstroContainer["renderToString"]>[0],
  props: Record<string, unknown>,
) {
  const container = await AstroContainer.create();
  return container.renderToString(component, { props });
}

test("the language switcher links only the published translations", async () => {
  const html = await render(LanguageSwitcher, {
    locale: "en",
    alternates: [
      { locale: "en", slug: "hello" },
      { locale: "fr", slug: "bonjour" },
    ],
    path,
  });
  expect(html).toContain('href="/fr/blog/bonjour"');
  expect(html).not.toContain('href="/vi');
  expect(html).toContain('aria-current="true"');
  expect(html).toContain("not available in this language");
});

test("alternates all links every language and none links no other", async () => {
  const all = await render(LanguageSwitcher, { locale: "fr", alternates: "all", path });
  expect(all).toContain('href="/en"');
  expect(all).toContain('href="/vi"');
  const none = await render(LanguageSwitcher, { locale: "fr", alternates: "none", path });
  expect(none).not.toContain("href=");
});

test("the missing translation notice speaks the page language and links the English page", async () => {
  const html = await render(MissingTranslation, { locale: "vi", enPath: "/en/about" });
  expect(html).toContain("Trang này chưa có bản tiếng Việt.");
  expect(html).toContain('href="/en/about"');
});
````

`test/pages/public-layout.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import PublicLayout from "../../src/layouts/PublicLayout.astro";
import type { Locale } from "../../src/lib/i18n/locales";
import { routes } from "../../src/lib/routes";

async function render(
  locale: Locale,
  url: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(PublicLayout, {
    props: {
      locale,
      title: "T",
      description: "D",
      alternates: "all",
      path: (l: Locale) => routes.home(l),
      ...extra,
    },
    slots: { default: "<p>body</p>" },
    request: new Request(url),
  });
}

test("the layout puts the skip link first, then the header, a labelled main and the footer", async () => {
  const html = await render("fr", "http://localhost/fr");
  expect(html).toContain('<html lang="fr"');
  expect(html).toContain('data-theme="system"');
  const skip = html.indexOf('href="#main"');
  expect(skip).toBeGreaterThan(-1);
  expect(skip).toBeLessThan(html.indexOf("<header"));
  expect(html).toContain("Aller au contenu principal");
  expect(html).toContain('id="main"');
  expect(html.indexOf("<main")).toBeLessThan(html.indexOf("<footer"));
});

test("the header nav lists Work, Journal, About, Résumé and Contact in the page language", async () => {
  const html = await render("vi", "http://localhost/vi/blog/bai-viet");
  for (const href of ["/vi/projects", "/vi/blog", "/vi/about", "/vi/resume", "/vi/contact"]) {
    expect(html).toContain(`href="${href}"`);
  }
  expect(html).toContain("Dự án");
  expect(html).toContain("Hồ sơ");
  // Only the current section is marked, and it matches by subtree.
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/href="\/vi\/blog"[^>]*aria-current="page"/);
});

test("noindex and JSON-LD are opt-in and JSON-LD cannot close its script element", async () => {
  const plain = await render("en", "http://localhost/en");
  expect(plain).not.toContain('name="robots"');
  expect(plain).not.toContain("ld+json");
  const html = await render("en", "http://localhost/en", {
    noindex: true,
    jsonLd: [{ "@type": "Person", name: "</script><script>alert(1)</script>" }],
  });
  expect(html).toContain('content="noindex"');
  expect(html).toContain("\\u003c/script>");
  expect(html).not.toContain("</script><script>alert(1)");
});

test("the theme toggle is hidden until the script runs, so it never appears without working", async () => {
  const html = await render("en", "http://localhost/en");
  expect(html).toMatch(/<button[^>]*data-theme-toggle[^>]*hidden/);
  expect(html).toContain('aria-pressed="false"');
});

test("pages can add head tags through the head slot", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(PublicLayout, {
    props: {
      locale: "en",
      title: "T",
      description: "D",
      alternates: "all",
      path: (l: Locale) => routes.home(l),
    },
    slots: { default: "<p>body</p>", head: '<link rel="canonical" href="https://x.test/en">' },
    request: new Request("http://localhost/en"),
  });
  expect(html.indexOf('rel="canonical"')).toBeGreaterThan(html.indexOf("<head"));
  expect(html.indexOf('rel="canonical"')).toBeLessThan(html.indexOf("</head>"));
});
````

- [ ] **Step 2: Run to verify RED.** `pnpm vitest run test/pages/layout.test.ts test/pages/public-layout.test.ts` → `Cannot find module '../../src/components/public/LanguageSwitcher.astro'` (and `PublicLayout.astro`, `routes`).

- [ ] **Step 3: Implement.** Every `<a>` and button is at least 44 px tall (`min-h-11`); focus rings come from `global.css`.

`src/lib/routes.ts`:

<!-- prettier-ignore -->
````ts
import type { Locale } from "./i18n/locales";

/** Public URL paths. Every public link is built here so a route rename touches one file. */
export const routes = {
  home: (l: Locale) => `/${l}`,
  work: (l: Locale) => `/${l}/projects`,
  project: (l: Locale, slug: string) => `/${l}/projects/${slug}`,
  journal: (l: Locale) => `/${l}/blog`,
  post: (l: Locale, slug: string) => `/${l}/blog/${slug}`,
  about: (l: Locale) => `/${l}/about`,
  resume: (l: Locale) => `/${l}/resume`,
  contact: (l: Locale) => `/${l}/contact`,
} as const;
````

`src/lib/public/owner.ts`:

<!-- prettier-ignore -->
````ts
/** What the footer shows about the site owner. Pages that load the profile pass it to PublicLayout. */
export interface Owner {
  name: string;
  email: string | null;
  links: { label: string; url: string }[];
}

export function ownerFrom(profile: {
  email: string | null;
  links: { label: string; url: string }[];
  translation: { displayName: string } | null;
}): Owner | undefined {
  if (!profile.translation) return undefined;
  return { name: profile.translation.displayName, email: profile.email, links: profile.links };
}
````

`src/components/public/ThemeToggle.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";

interface Props {
  locale: Locale;
}

const t = dictionary(Astro.props.locale);
---

<button
  type="button"
  data-theme-toggle
  hidden
  aria-pressed="false"
  class="group inline-flex min-h-11 items-center gap-2 font-medium underline-offset-8 hover:underline"
>
  <span
    aria-hidden="true"
    class="inline-block size-2.5 border-[1.5px] border-current group-aria-pressed:bg-current"
  ></span>
  {t.theme.toggle}
</button>

<script>
  import { THEME_STORAGE_KEY } from "../../lib/theme/init-script";

  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const isDark = () =>
    root.dataset.theme === "dark" || (root.dataset.theme !== "light" && media.matches);
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]");
  const sync = () => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(isDark()));
  };

  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Storage blocked: the choice lasts for this page only.
      }
      sync();
    });
  }
  media.addEventListener("change", sync);
  sync();
</script>
````

`src/components/public/LanguageSwitcher.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Alternate } from "../../lib/server/content/public";
import { LOCALE_LABELS, LOCALES, type Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";

interface Props {
  locale: Locale;
  /** "all": every language is a link (pages whose chrome exists in all three). A list: only those
   *  languages are links, to their own slug. "none": no other language is a link. */
  alternates: Alternate[] | "all" | "none";
  path: (l: Locale, slug?: string) => string;
}

const { locale, alternates, path } = Astro.props;
const t = dictionary(locale);

function hrefFor(l: Locale): string | null {
  if (alternates === "all") return path(l);
  if (alternates === "none") return null;
  const match = alternates.find((a) => a.locale === l);
  return match ? path(l, match.slug) : null;
}
---

<nav aria-label={t.language.label}>
  <ul class="flex flex-wrap gap-x-5 gap-y-1">
    {LOCALES.map((l) => {
      const href = hrefFor(l);
      return (
        <li>
          {l === locale ? (
            <span
              lang={l}
              aria-current="true"
              class="inline-flex min-h-11 items-center font-semibold underline decoration-[1.5px] underline-offset-8"
            >
              {LOCALE_LABELS[l]}
            </span>
          ) : href ? (
            <a
              href={href}
              lang={l}
              hreflang={l}
              class="inline-flex min-h-11 items-center font-medium underline-offset-8 hover:underline"
            >
              {LOCALE_LABELS[l]}
            </a>
          ) : (
            <span lang={l} class="inline-flex min-h-11 items-center text-muted">
              {LOCALE_LABELS[l]}
              <span class="sr-only">, {t.language.unavailable}</span>
            </span>
          )}
        </li>
      );
    })}
  </ul>
</nav>
````

`src/components/public/MissingTranslation.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";

interface Props {
  locale: Locale;
  /** The same page in English. */
  enPath: string;
}

const { locale, enPath } = Astro.props;
const t = dictionary(locale);
---

<aside data-missing-translation class="max-w-md bg-surface p-8">
  <p class="text-lede">{t.missing.notice}</p>
  <p class="mt-5">
    <a
      href={enPath}
      hreflang="en"
      class="inline-flex min-h-11 items-center font-bold text-accent underline decoration-[1.5px] underline-offset-6"
    >
      {t.missing.readEnglish}
    </a>
  </p>
</aside>
````

`src/components/public/SiteHeader.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Alternate } from "../../lib/server/content/public";
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { routes } from "../../lib/routes";
import LanguageSwitcher from "./LanguageSwitcher.astro";
import ThemeToggle from "./ThemeToggle.astro";

interface Props {
  locale: Locale;
  name: string;
  alternates: Alternate[] | "all" | "none";
  path: (l: Locale, slug?: string) => string;
}

const { locale, name, alternates, path } = Astro.props;
const t = dictionary(locale);
const here = Astro.url.pathname.replace(/\/+$/, "");
const items = [
  { href: routes.work(locale), label: t.nav.work },
  { href: routes.journal(locale), label: t.nav.journal },
  { href: routes.about(locale), label: t.nav.about },
  { href: routes.resume(locale), label: t.nav.resume },
  { href: routes.contact(locale), label: t.nav.contact },
];
const isCurrent = (href: string) => here === href || here.startsWith(`${href}/`);
---

<header>
  <div
    class="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8 gap-y-1 px-5 py-4 sm:px-10 sm:py-7 lg:px-24"
  >
    <a href={routes.home(locale)} class="inline-flex min-h-11 items-center font-bold">
      {name}
    </a>
    <div class="flex flex-wrap items-center gap-x-6 gap-y-1 lg:ml-auto">
      <LanguageSwitcher locale={locale} alternates={alternates} path={path} />
      <ThemeToggle locale={locale} />
    </div>
    <nav aria-label={t.a11y.mainNav} class="w-full lg:w-auto">
      <ul class="flex flex-wrap gap-x-6 gap-y-0">
        {items.map((item) => (
          <li>
            <a
              href={item.href}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              class="inline-flex min-h-11 items-center font-medium underline-offset-8 hover:underline aria-[current=page]:underline aria-[current=page]:decoration-[1.5px]"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  </div>
</header>
````

`src/components/public/SiteFooter.astro`:

<!-- prettier-ignore -->
````astro
---
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import type { Owner } from "../../lib/public/owner";

interface Props {
  locale: Locale;
  owner?: Owner;
}

const { locale, owner } = Astro.props;
const t = dictionary(locale);
const name = owner?.name ?? t.site.fallbackName;
---

<footer class="mt-32">
  <div
    class="mx-auto flex max-w-page flex-col gap-4 px-5 py-10 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-10 lg:px-24"
  >
    <p class="text-muted">{t.footer.rights(String(new Date().getFullYear()), name)}</p>
    {owner && (owner.email || owner.links.length > 0) && (
      <nav aria-label={t.footer.elsewhere}>
        <ul class="flex flex-wrap gap-x-5">
          {owner.email && (
            <li>
              <a
                class="inline-flex min-h-11 items-center underline underline-offset-4"
                href={`mailto:${owner.email}`}
              >
                {t.footer.email}
              </a>
            </li>
          )}
          {owner.links.map((link) => (
            <li>
              <a
                class="inline-flex min-h-11 items-center underline underline-offset-4"
                href={link.url}
                rel="me noopener"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    )}
  </div>
</footer>
````

`src/layouts/PublicLayout.astro`:

<!-- prettier-ignore -->
````astro
---
import "../styles/global.css";
import SiteFooter from "../components/public/SiteFooter.astro";
import SiteHeader from "../components/public/SiteHeader.astro";
import type { Locale } from "../lib/i18n/locales";
import { dictionary } from "../lib/i18n/t";
import type { Owner } from "../lib/public/owner";
import type { Alternate } from "../lib/server/content/public";
import { THEME_INIT_SCRIPT } from "../lib/theme/init-script";

interface Props {
  locale: Locale;
  title: string;
  description: string;
  alternates: Alternate[] | "all" | "none";
  path: (l: Locale, slug?: string) => string;
  noindex?: boolean;
  jsonLd?: object[];
  owner?: Owner;
}

const {
  locale,
  title,
  description,
  alternates,
  path,
  noindex = false,
  jsonLd = [],
  owner,
} = Astro.props;
const t = dictionary(locale);
// "<" is escaped so no stored string can close the script element.
const jsonLdText = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");
---

<!doctype html>
<html lang={locale} data-theme="system">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>{title}</title>
    <meta name="description" content={description}>
    {noindex && <meta name="robots" content="noindex" />}
    <slot name="head" />
    <script is:inline set:html={THEME_INIT_SCRIPT} />
    {jsonLd.map((data) => (
      <script type="application/ld+json" is:inline set:html={jsonLdText(data)} />
    ))}
  </head>
  <body class="min-h-dvh">
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-accent focus:px-4 focus:py-3 focus:font-semibold focus:text-accent-ink"
    >
      {t.a11y.skip}
    </a>
    <SiteHeader
      locale={locale}
      name={owner?.name ?? t.site.fallbackName}
      alternates={alternates}
      path={path}
    />
    <main id="main" tabindex="-1" class="mx-auto max-w-page px-5 pt-10 sm:px-10 sm:pt-20 lg:px-24">
      <slot />
    </main>
    <SiteFooter locale={locale} owner={owner} />
  </body>
</html>
````

Note on the theme toggle script: it is a plain `<script>` in the component, which Astro bundles into one hashed module (verified: header contains its hash). It imports `THEME_STORAGE_KEY` so the key lives in one place.

- [ ] **Step 4: Run to verify GREEN.**

Run: `pnpm format && pnpm vitest run test/pages/layout.test.ts test/pages/public-layout.test.ts && pnpm check; echo EXIT=$?`
Expected: 3 + 5 tests passed, `EXIT=0`. `pnpm format` may rewrap long class strings; commit what it writes.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/routes.ts src/lib/public src/layouts src/components/public test/pages/layout.test.ts test/pages/public-layout.test.ts
git commit -m "feat(public): layout, header, language switcher, theme toggle and footer"
```

### Task 5.6: Home page, list cards and the localized 404

**Files:**

- Create: `src/components/public/ProjectCard.astro`, `src/components/public/PostCard.astro`
- Modify: `src/pages/[locale]/index.astro` (replaces Phase 1's placeholder), `src/pages/404.astro`
- Test: `test/pages/home.test.ts`, `test/pages/notfound.test.ts`; Phase 1's `test/pages/placeholder.test.ts` is **deleted** (it asserts the placeholder) and its 404 case moves to `notfound.test.ts`.

**Interfaces:**

- Consumes: `getDb` (`src/lib/server/context.ts`), `getProfile`, `listProjects`, `listPosts` (Phase 2 public queries), `PublicLayout`, `MissingTranslation`, `routes`, `ownerFrom`.
- Produces: the real `/:locale` page. The page reads only through the Phase 2 queries (which apply `publicWhere`); it never touches tables.

- [ ] **Step 1: Write the failing tests.** The home test mocks the context and the query module (the container does not read `astro:env`).

`test/pages/home.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeEach, expect, test, vi } from "vitest";
import Home from "../../src/pages/[locale]/index.astro";

const profile = vi.hoisted(() => ({ byLocale: {} as Record<string, unknown> }));
const lists = vi.hoisted(() => ({ projects: [] as unknown[], posts: [] as unknown[] }));
vi.mock("../../src/lib/server/context", () => ({ getDb: () => ({}) }));
vi.mock("../../src/lib/server/content/public", () => ({
  getProfile: async (_db: unknown, locale: string) => profile.byLocale[locale],
  listProjects: async () => lists.projects,
  listPosts: async () => lists.posts,
}));

const ada = {
  email: "ada@example.test",
  links: [{ label: "GitHub", url: "https://github.com/ada" }],
  portraitKey: null,
  translation: {
    displayName: "Ada",
    headline: "Product engineer",
    intro: "I ship.",
    bioHtml: "",
    availability: "Open to work",
  },
  locales: ["en", "fr"],
};

const withTranslation = (headline: string | null) => ({
  ...ada,
  translation: headline === null ? null : { ...ada.translation, headline },
});

beforeEach(() => {
  profile.byLocale = {
    en: withTranslation("Product engineer"),
    fr: withTranslation("Ingénieure produit"),
    vi: withTranslation(null),
  };
  lists.projects = [];
  lists.posts = [];
});

async function render(locale: string) {
  const container = await AstroContainer.create();
  return container.renderToString(Home, {
    params: { locale },
    request: new Request(`http://localhost/${locale}`),
  });
}

test("home shows the owner, featured work and the latest posts", async () => {
  lists.projects = [
    {
      id: 1,
      slug: "alpha",
      title: "Alpha",
      summary: "S",
      coverKey: null,
      role: "Lead",
      startedOn: "2024-01",
      endedOn: null,
      featured: false,
      date: new Date(),
      tags: [],
    },
    {
      id: 2,
      slug: "beta",
      title: "Beta",
      summary: "S",
      coverKey: "cover.webp",
      role: null,
      startedOn: null,
      endedOn: null,
      featured: true,
      date: new Date(),
      tags: [],
    },
  ];
  lists.posts = [
    {
      id: 1,
      slug: "p",
      title: "Post",
      excerpt: "E",
      coverKey: null,
      date: new Date("2026-05-01T00:00:00Z"),
      tags: [],
    },
  ];
  const html = await render("en");
  expect(html).toContain("<h1");
  expect(html).toContain("Ada");
  expect(html).toContain('href="/en/projects/beta"');
  expect(html).not.toContain('href="/en/projects/alpha"');
  expect(html).toContain('src="/media/cover.webp"');
  expect(html).toContain('href="/en/blog/p"');
  expect(html).toContain("May 1, 2026");
});

test("the wall label captions the headline in the other translated languages only", async () => {
  const html = await render("en");
  expect(html).toMatch(/<p lang="fr"[^>]*>[\s\S]*?Ingénieure produit<\/p>/);
  expect(html).not.toMatch(/<p[^>]*lang="vi"/);
  expect(html).toContain('href="mailto:ada@example.test"');
});

test("home without a translated profile shows the notice, noindex and no English content", async () => {
  const html = await render("vi");
  expect(html).toMatch(/data-missing-translation[\s\S]*?href="\/en"/);
  expect(html).toContain('content="noindex"');
  expect(html).not.toContain("Product engineer");
  expect(html).not.toContain("Ingénieure produit");
});
````

`test/pages/notfound.test.ts`:

<!-- prettier-ignore -->
````ts
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { expect, test } from "vitest";
import NotFound from "../../src/pages/404.astro";

async function render(headers: Record<string, string>) {
  const container = await AstroContainer.create();
  return container.renderToString(NotFound, {
    request: new Request("http://localhost/nope", { headers }),
  });
}

test("the not-found page speaks the visitor's language", async () => {
  const vi = await render({ "accept-language": "vi-VN,vi;q=0.9" });
  expect(vi).toContain('<html lang="vi"');
  expect(vi).toContain("Không tìm thấy trang");
  expect(await render({ cookie: "locale=fr" })).toContain("Page introuvable");
  expect(await render({})).toContain("Page not found");
});
````

- [ ] **Step 2: Run to verify RED.** `pnpm vitest run test/pages/home.test.ts test/pages/notfound.test.ts` → home fails on the placeholder markup (`expected … to contain "Ada"`), not-found fails on `Page not found` lacking `lang="vi"`.

- [ ] **Step 3: Implement.**

`src/components/public/ProjectCard.astro`:

<!-- prettier-ignore -->
````astro
---
import type { ProjectCard } from "../../lib/server/content/public";
import type { Locale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { routes } from "../../lib/routes";

interface Props {
  locale: Locale;
  project: ProjectCard;
}

const { locale, project } = Astro.props;
const t = dictionary(locale);
const period = [
  project.startedOn?.slice(0, 4),
  project.endedOn ? project.endedOn.slice(0, 4) : project.startedOn ? t.cards.present : null,
]
  .filter(Boolean)
  .join(" – ");
---

<article class="group relative">
  {project.coverKey ? (
    <img
      src={`/media/${project.coverKey}`}
      alt=""
      width="800"
      height="500"
      loading="lazy"
      class="aspect-[8/5] w-full bg-line object-cover"
    />
  ) : (
    <div aria-hidden="true" class="aspect-[8/5] w-full bg-line"></div>
  )}
  <h3 class="mt-5 text-lg font-bold">
    <a
      href={routes.project(locale, project.slug)}
      class="after:absolute after:inset-0 decoration-[1.5px] underline-offset-6 group-hover:underline"
    >
      {project.title}
    </a>
    {period && <span class="font-medium text-muted">, {period}</span>}
  </h3>
  {project.role && <p class="text-muted">{project.role}</p>}
  {project.summary && <p class="mt-2 max-w-prose text-muted">{project.summary}</p>}
</article>
````

`src/components/public/PostCard.astro`:

<!-- prettier-ignore -->
````astro
---
import type { PostCard } from "../../lib/server/content/public";
import type { Locale } from "../../lib/i18n/locales";
import { routes } from "../../lib/routes";

interface Props {
  locale: Locale;
  post: PostCard;
}

const { locale, post } = Astro.props;
const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
  post.date,
);
---

<article class="group relative grid gap-x-12 gap-y-1 py-5 md:grid-cols-[12rem_1fr]">
  <p class="text-muted"><time datetime={post.date.toISOString()}>{date}</time></p>
  <div>
    <h3 class="text-lg font-bold">
      <a
        href={routes.post(locale, post.slug)}
        class="after:absolute after:inset-0 decoration-[1.5px] underline-offset-6 group-hover:underline"
      >
        {post.title}
      </a>
    </h3>
    {post.excerpt && <p class="mt-1 max-w-prose text-muted">{post.excerpt}</p>}
  </div>
</article>
````

`src/pages/[locale]/index.astro`:

<!-- prettier-ignore -->
````astro
---
import MissingTranslation from "../../components/public/MissingTranslation.astro";
import PostCard from "../../components/public/PostCard.astro";
import ProjectCard from "../../components/public/ProjectCard.astro";
import { LOCALES, isLocale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { ownerFrom } from "../../lib/public/owner";
import { routes } from "../../lib/routes";
import { getDb } from "../../lib/server/context";
import { getProfile, listPosts, listProjects } from "../../lib/server/content/public";
import PublicLayout from "../../layouts/PublicLayout.astro";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const t = dictionary(locale);
const db = getDb();
const now = new Date();
const others = LOCALES.filter((l) => l !== locale);
const [profile, projects, posts, ...otherProfiles] = await Promise.all([
  getProfile(db, locale),
  listProjects(db, { locale, now, limit: 3 }),
  listPosts(db, { locale, now, limit: 3 }),
  ...others.map((l) => getProfile(db, l)),
]);

const me = profile.translation;
// The headline in the owner's other languages: identity on the label, shown only beside a translated page.
const captions = others.flatMap((l, i) => {
  const headline = otherProfiles[i]?.translation?.headline;
  return headline ? [{ locale: l, headline }] : [];
});
const featured = projects.filter((p) => p.featured);
const shown = (featured.length > 0 ? featured : projects).slice(0, 3);
const title = me ? `${me.displayName} — ${me.headline}` : t.site.fallbackName;
const contactHref = profile.email ? `mailto:${profile.email}` : routes.contact(locale);
---

<PublicLayout
  locale={locale}
  title={title}
  description={me?.intro || me?.headline || t.site.fallbackName}
  alternates="all"
  path={(l) => routes.home(l)}
  noindex={!me}
  owner={ownerFrom(profile)}
>
  {me ? (
    <>
      <section
        aria-labelledby="intro"
        class="grid gap-10 pb-24 sm:pb-32 lg:grid-cols-[1fr_26rem] lg:items-end lg:gap-24"
      >
        <h1 id="intro" class="text-display max-w-[10ch] break-words">
          {me.displayName}
        </h1>
        <div class="wall-label bg-surface p-7 sm:p-8">
          <p class="text-lede">{me.headline}</p>
          {me.availability && <p class="mt-1 text-muted">{me.availability}</p>}
          {me.intro && <p class="mt-5">{me.intro}</p>}
          {captions.length > 0 && (
            <div class="mt-5">
              <h2 class="sr-only">{t.home.alsoIn}</h2>
              {captions.map((c) => (
                <p lang={c.locale} class="mt-2 text-muted">
                  <span class="mr-2 text-xs font-bold tracking-widest text-accent uppercase">
                    {c.locale}
                  </span>
                  {c.headline}
                </p>
              ))}
            </div>
          )}
          <a
            href={contactHref}
            class="mt-6 inline-flex min-h-11 items-center font-bold text-accent underline decoration-[1.5px] underline-offset-6"
          >
            {t.home.getInTouch}
          </a>
        </div>
      </section>

      <section aria-labelledby="work" class="pb-24 sm:pb-32">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="work" class="text-title">
            {t.home.workHeading}
          </h2>
          <a
            href={routes.work(locale)}
            class="inline-flex min-h-11 items-center font-medium underline underline-offset-6"
          >
            {t.home.allWork}
          </a>
        </div>
        <div class="mt-10 grid gap-12 md:grid-cols-3" data-testid="home-work">
          {shown.length > 0 ? (
            shown.map((project) => <ProjectCard locale={locale} project={project} />)
          ) : (
            <p class="text-muted">{t.home.emptyWork}</p>
          )}
        </div>
      </section>

      <section aria-labelledby="journal">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="journal" class="text-title">
            {t.home.journalHeading}
          </h2>
          <a
            href={routes.journal(locale)}
            class="inline-flex min-h-11 items-center font-medium underline underline-offset-6"
          >
            {t.home.allJournal}
          </a>
        </div>
        <div class="mt-6" data-testid="home-journal">
          {posts.length > 0 ? (
            posts.map((post) => <PostCard locale={locale} post={post} />)
          ) : (
            <p class="text-muted">{t.home.emptyJournal}</p>
          )}
        </div>
      </section>
    </>
  ) : (
    <section aria-labelledby="missing" class="grid gap-10 lg:grid-cols-[1fr_26rem] lg:items-end">
      <h1 id="missing" class="text-display">
        {t.site.fallbackName}
      </h1>
      <div>
        {locale === "en" ? (
          <p class="bg-surface p-8 text-muted">{t.home.empty}</p>
        ) : (
          <MissingTranslation locale={locale} enPath={routes.home("en")} />
        )}
      </div>
    </section>
  )}
</PublicLayout>
````

`src/pages/404.astro`:

<!-- prettier-ignore -->
````astro
---
import PublicLayout from "../layouts/PublicLayout.astro";
import { LOCALE_COOKIE, pickLocale } from "../lib/i18n/locales";
import { dictionary } from "../lib/i18n/t";
import { routes } from "../lib/routes";

// An unmatched path has no locale segment: use the saved choice, then Accept-Language, then en.
const locale = pickLocale(
  Astro.cookies.get(LOCALE_COOKIE)?.value,
  Astro.request.headers.get("accept-language"),
);
const t = dictionary(locale);
---

<PublicLayout
  locale={locale}
  title={t.notFound.title}
  description={t.notFound.body}
  alternates="none"
  path={(l) => routes.home(l)}
  noindex
>
  <section class="grid gap-10 lg:grid-cols-[1fr_26rem] lg:items-end lg:gap-24">
    <p aria-hidden="true" class="text-display">404</p>
    <div class="bg-surface p-7 sm:p-8">
      <h1 class="text-lede">{t.notFound.title}</h1>
      <p class="mt-2 text-muted">{t.notFound.body}</p>
      <a
        href={routes.home(locale)}
        class="mt-6 inline-flex min-h-11 items-center font-bold text-accent underline decoration-[1.5px] underline-offset-6"
      >
        {t.notFound.home}
      </a>
    </div>
  </section>
</PublicLayout>
````

- [ ] **Step 4: Run to verify GREEN.**

```bash
git rm test/pages/placeholder.test.ts
pnpm format && pnpm check; echo EXIT=$?
```

Expected: all Vitest files pass (including Phase 1's `endpoints` and `middleware` tests), `EXIT=0`.

- [ ] **Step 5: Look at it.** Run `pnpm build && PORT=4321 HOST=127.0.0.1 DATA_DIR=./data pnpm start`, open `/en`, `/fr`, `/vi` with the real and mock content (see Status) next to `.impeccable/mocks/decision/grounded-label.html` at 1440 px. Match: the name large and bottom-aligned at left, the white label at right (headline, availability, intro, the other two languages' headlines with green tags, "Get in touch"), three works with plates in one row below, generous empty space. With an empty database `/en` shows the title and "Nothing is published yet."; `/vi` shows the notice and a link to `/en`.

- [ ] **Step 6: Commit.**

```bash
git add src/components/public src/pages test/pages
git commit -m "feat(public): home page with featured work, latest posts and a localized 404"
```

### Task 5.7: Playwright flows

**Files:**

- Create: `e2e/public-shell.spec.ts`

**Interfaces:**

- Consumes: the built server from `playwright.config.ts` (iPhone 13 profile, `baseURL`), Phase 2's migrated empty database (home shows the empty state; the spec does not depend on content).
- Produces: e2e tests `theme toggle persists and no flash`, `the inline theme script is allowed by the content security policy`, `language switcher on home`, `the skip link is the first tab stop and moves focus to main`, `every locale fits 320 px wide and loads fonts from this origin only`.

- [ ] **Step 1: Write the spec.**

`e2e/public-shell.spec.ts`:

<!-- prettier-ignore -->
````ts
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";

interface FirstPaint {
  theme: string | undefined;
  scheme: string;
  background: string;
}
type Probed = Window & { __firstPaint?: FirstPaint };

test("theme toggle persists and no flash", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en");

  const toggle = page.getByRole("button", { name: "Dark theme" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");

  // On the next navigation, record how the very first rendered <body> looks.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const w = window as Probed;
      if (document.body && !w.__firstPaint) {
        w.__firstPaint = {
          theme: document.documentElement.dataset.theme,
          scheme: getComputedStyle(document.documentElement).colorScheme,
          background: getComputedStyle(document.body).backgroundColor,
        };
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto("/fr");
  const first = await page.evaluate(() => (window as Probed).__firstPaint);
  const settled = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(first?.theme).toBe("dark");
  expect(first?.scheme).toBe("dark");
  expect(first?.background).toBe(settled);
  expect(first?.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(problems).toEqual([]);
});

test("the inline theme script is allowed by the content security policy", async ({ request }) => {
  const response = await request.get("/en");
  const csp = response.headers()["content-security-policy"];
  const html = await response.text();
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(inline.length).toBeGreaterThan(0);
  for (const body of inline) {
    const hash = `sha256-${createHash("sha256").update(body).digest("base64")}`;
    expect(csp, `hash for ${body.slice(0, 30)}`).toContain(hash);
  }
});

test("language switcher on home", async ({ page }) => {
  await page.goto("/en");
  const nav = page.getByRole("navigation", { name: "Language" });
  await expect(nav.getByText("English")).toHaveAttribute("aria-current", "true");
  await nav.getByRole("link", { name: "Français" }).click();
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  const french = page.getByRole("navigation", { name: "Langue" });
  await expect(french.getByText("Français")).toHaveAttribute("aria-current", "true");
  await french.getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
});

test("the skip link is the first tab stop and moves focus to main", async ({ page }) => {
  await page.goto("/fr");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Aller au contenu principal" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("main")).toBeFocused();
});

test("every locale fits 320 px wide and loads fonts from this origin only", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "").origin;
  const foreign: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith("data:")) foreign.push(r.url());
  });
  await page.setViewportSize({ width: 320, height: 700 });
  for (const locale of ["en", "fr", "vi"]) {
    await page.goto(`/${locale}`);
    await page.evaluate(() => document.fonts.ready);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fits, `${locale} has no horizontal scroll at 320 px`).toBe(true);
  }
  await page.goto("/vi");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.unicodeRange),
  );
  expect(loaded.some((range) => range.includes("U+1EA0-1EF9"))).toBe(true);
  expect(foreign).toEqual([]);
});
````

Notes: on an empty database the page is the empty state, which still has the layout, the language switcher, the toggle and the fonts. The 320 px test therefore proves chrome and fonts; content overflow is checked by the manual steps in Task 5.8 with real content.

- [ ] **Step 2: Run.**

Run: `pnpm e2e:docker` (macOS) or `pnpm e2e` (Linux/CI).
Expected: Phase 1–4 specs plus the five new ones pass. If `the inline theme script is allowed by the content security policy` fails, the `themeHash` in Task 5.4 does not match the inlined string: the layout must inline exactly `THEME_INIT_SCRIPT`. (RED check: with Task 5.4's `astro.config.mjs` change reverted, this test fails with `hash for (()=>{let t="system"…`; verified in the spike.)

- [ ] **Step 3: Commit.**

```bash
git add e2e/public-shell.spec.ts
git commit -m "test(e2e): theme, CSP, language switcher, skip link and 320 px"
```

### Task 5.8: Presentation checks, finish review, `DESIGN.md`, docs and gates

**Files:**

- Create: `DESIGN.md` (impeccable documenter), `test/design/design-md.test.ts`
- Modify: `README.md`; product files only for fixes the reviews return

- [ ] **Step 1: Capture and detect with content loaded** (record findings in the PR body). `data/` must hold the owner's content from Task 5.1 Step 1.

```bash
pnpm build && (PORT=4321 HOST=127.0.0.1 DATA_DIR=./data pnpm start > tmp/server.log 2>&1 &) && sleep 3
"$IMP" first-viewport http://127.0.0.1:4321/en --thesis "h1" --action ".wall-label a" --viewport 1440x900 --viewport 390x844 --capture .impeccable/review
"$IMP" detect --json src/components/public src/layouts/PublicLayout.astro "src/pages/[locale]/index.astro" src/pages/404.astro src/styles
```

`first-viewport` and the taste gate drive the installed Google Chrome headless on the macOS host. That is allowed: the "never Playwright against installed Chrome" rule covers the e2e suite only.

Expected: `desktop.png` and `mobile.png` in `.impeccable/review/` (ignored by git), and `detect` prints `[]` or findings to fix. Open each capture once and confirm it shows what its name says (`$REF/new-work.md` §6).

Then check by hand, for each of `/en`, `/fr`, `/vi`, in light and dark:

1. 320 px wide (devtools): no horizontal scroll; header wraps; nothing clipped. The longest French strings and Vietnamese capitals with stacked diacritics are fully visible.
2. 200% browser zoom at 1280 px wide (same as 640 CSS px): content reflows, no scroll bars on the page.
3. Keyboard: Tab order is skip link, brand, language links, theme toggle, five nav links, then content (source order equals visual order at every width); focus ring visible on each; Enter on the skip link moves focus to the main area.
4. Contrast: the automated test covers token pairs; spot-check the muted text on the notice and the focus ring in dark mode.
5. No flash: set dark, hard reload throttled to "Slow 3G"; the page never shows a white frame.
6. Reduced motion (OS setting on): nothing animates.

- [ ] **Step 2: taste checks (copy and layout gate) on the built `/en`.** Checks only: no kit, no deals. The page kind is `service` (people are hired). Pass `--profile .taste-skill/chrome-gate` so the headless Chrome profile stays inside the ignored `.taste-skill/`.

```bash
TASTE=~/.config/pi/skills/design-taste-frontend/scripts
curl -s http://127.0.0.1:4321/en > tmp/taste-en.html
node "$TASTE/copy-lint.mjs" tmp/taste-en.html --kind service; echo COPY=$?
node "$TASTE/gate.mjs" --start http://127.0.0.1:4321/en --kind service --category "product engineering work" --primary "Get in touch" --profile .taste-skill/chrome-gate
node "$TASTE/gate.mjs" http://127.0.0.1:4321/en --profile .taste-skill/chrome-gate
```

Fix every copy-lint FAIL in dictionary strings (a FAIL on the owner's CMS text is reported to the owner, never rewritten). Run the gate at most three rounds and fix real findings: overflow, collisions and tap size at 320 px, and copy. The gate also holds taste-kit FAILs this checks-only run does not adopt, such as `hero-enter`, `moment-none` and the layout checker's `.wrap` container and edge rules. **`GATE: OPEN` after round 3 is the expected result.** Record every open FAIL in the PR body with one line on why it stays. Waive only true false positives in `.taste-skill/waivers.json`, five at most (a sixth makes the waiver file itself a FAIL; `kit-edited` and `checker-gaming` cannot be waived). Never game a check. `GATE: SETUP`, `ERROR` or `OFF`: record the line in the PR body and continue. A PASS or OPEN result closes the build by itself; use `gate.mjs --done "<owner's words>"` only if the owner says to stop early.

- [ ] **Step 3: impeccable finish review.** Run it with the server from Step 1 still up. Spawn the shipped finish reviewer (`$REF/new-work.md` §7; the degraded prompt is `$REF/degraded/finish-reviewer.md` when no named agent exists). Give it the request, the confirmed answers, the artifact paths, the captures, the surface brief and the Step 1–2 findings. Act on its disposition word. Apply fixes in one batch, re-run `pnpm check`, and recapture if the build changed.

- [ ] **Step 4: Write `DESIGN.md` with the documenter, then pin it with a test.** Run the shipped documenter (`$REF/document.md`; degraded prompt `$REF/degraded/documenter.md`) over the built world. It writes YAML frontmatter (`name`, `description`, `colors` as hex with one entry per light/dark value, `typography`, `rounded`, `spacing`, `components`) and the eight sections in order: `## Overview`, `## Colors`, `## Typography`, `## Layout`, `## Elevation & Depth`, `## Shapes`, `## Components`, `## Do's and Don'ts`. **Owner decision point 4:** the owner confirms `DESIGN.md`.

The documenter also writes `.impeccable/design.json` (`$REF/document.md` Step 4b), which is committed. Then stop the server (`kill $(lsof -ti tcp:4321)`) and add the sync test (moved here from Task 5.2):

`test/design/design-md.test.ts`:

<!-- prettier-ignore -->
````ts
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");
const design = readFileSync("DESIGN.md", "utf8");

/** Every `"#rrggbb"` value in DESIGN.md's `colors:` frontmatter block (key names may change). */
function designColours(): Set<string> {
  const front = /^---\n([\s\S]*?)\n---/.exec(design)?.[1] ?? "";
  const block = /^colors:\n((?:[ \t]+.*\n?)+)/m.exec(front)?.[1] ?? "";
  return new Set([...block.matchAll(/"(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()));
}

/** Every colour inside a `light-dark(#aaaaaa, #bbbbbb)` token in global.css. */
function cssColours(): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/gi)) {
    out.add(m[1].toLowerCase());
    out.add(m[2].toLowerCase());
  }
  return out;
}

test("DESIGN.md colours and the global.css tokens are the same set of values", () => {
  const fromDesign = designColours();
  const fromCss = cssColours();
  expect(fromCss.size).toBeGreaterThanOrEqual(10);
  expect([...fromDesign].sort()).toEqual([...fromCss].sort());
});

test("DESIGN.md uses the canonical section order", () => {
  const headings = [...design.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  expect(headings).toEqual([
    "Overview",
    "Colors",
    "Typography",
    "Layout",
    "Elevation & Depth",
    "Shapes",
    "Components",
    "Do's and Don'ts",
  ]);
});
````

Run: `pnpm vitest run test/design; echo EXIT=$?`. Expected: 3 files, 5 tests passed, `EXIT=0`. If the colour sets differ, fix `DESIGN.md` (it documents the code; the code is not changed to match prose).

- [ ] **Step 5: Update `README.md`.** Add under "What works today" (keep Phase 1–4 text):

```markdown
- `/en`, `/fr`, `/vi` show the home page in the chosen design: owner name, headline, the three languages, featured work and the latest posts, with a language switcher and a light/dark toggle (saved in the browser, applied before first paint). A language with no translated profile shows a notice linking to the English page.
- `PRODUCT.md` and `DESIGN.md` describe the audience and the design system; `src/styles/global.css` holds the tokens and a test keeps the two in step.

## Design system

Fonts are self-hosted through `@fontsource-variable` packages (no CDN) and must include a Vietnamese subset. To change the design, change the colours and `@import` lines in `src/styles/global.css` and the matching values in `DESIGN.md` together; `pnpm test` (among its other tests) checks contrast, font coverage and that the two agree. Public UI strings live in `src/lib/i18n/dictionaries/{en,fr,vi}.ts`; a key missing from `fr` or `vi` fails `pnpm typecheck`.
```

- [ ] **Step 6: Gates.** Read each exit code directly.

```bash
pnpm dlx prettier@3 --check README.md; echo PRETTIER=$?
pnpm check; echo CHECK=$?
pnpm e2e:docker; echo E2E=$?          # macOS host; on Linux/CI: pnpm e2e
git status --short
```

Expected: `PRETTIER=0`, `CHECK=0`, `E2E=0`, and `git status` shows only intended files. No Docker file changed this phase, so `scripts/image-smoke.sh` is not required; run it anyway if `astro.config.mjs` changed (it did): `bash scripts/image-smoke.sh; echo SMOKE=$?` → `image-smoke: OK`.

- [ ] **Step 7: Owner checks (record as pending in the PR body; do not claim them).**
  - The owner replaced the mock content (email, LinkedIn link, project cover plates; see Status) in `/admin`, or chose to keep a mock deliberately.
  - The owner confirmed `PRODUCT.md`, the chosen direction, the amended plan and `DESIGN.md` (decision points 1–4).
  - The owner reviewed the French and Vietnamese UI strings.
  - On a phone on the LAN, the home page looks right in both themes and all three languages.

- [ ] **Step 8: Commit** (review fixes from Step 3 are committed separately first, as `fix(design): …`).

```bash
git add README.md DESIGN.md .impeccable/design.json .impeccable/surfaces test/design/design-md.test.ts
git commit -m "docs: document the design system and the public shell"
```

## Self-review

- **Spec coverage.** §9: fresh direction through impeccable with owner decisions (5.1, 5.1b), with design-taste-frontend as finish checks (5.8), Vietnamese-capable self-hosted type (5.2), light/dark following the system with a saved override applied before first paint (5.4, 5.7), AA contrast (5.2 test), visible focus, keyboard, reduced motion (global.css, 5.5, 5.8), mobile-first at 320 px (5.7, 5.8), correct `lang` and a localized `<title>`/description (5.5, 5.6), typed per-locale dictionaries with a missing-key failure (5.3). §6: five translated nav labels, language switcher that never links a missing translation, missing-content notice with `noindex` (5.5, 5.6). §13: dictionary test, presentation checks (5.8), theme/language e2e (5.7). Not here by design: other pages, canonical/`hreflang`/JSON-LD content and sitemap (Phase 6; the layout provides `noindex`, `jsonLd` and the `head` slot), contact (Phase 7).
- **Placeholder scan.** The values and markup in 5.2, 5.5 and 5.6 were rewritten from the Museum Wall Label brief in Task 5.1b; owner content not yet entered is mocked and listed under Status. Task 5.1 steps are commands and decision points, not code. Unverified items are listed under Builder calls.
- **Contract names.** `PublicLayout` props, `LanguageSwitcher { locale, alternates, path }`, `MissingTranslation { locale, enPath }`, `Dictionary`, `dictionary`, `en`/`fr`/`vi` as in the parent; `listProjects`/`listPosts`/`getProfile` called with `{ locale, now, limit }`; `Alternate` imported from `public.ts`.

## Parent plan changes needed

1. **Verified fact 4 and "Public UI" paragraph:** `security.csp: true` does not hash an `is:inline` script in the header and `Astro.csp.insertScriptHash` from a layout had no effect (Astro 7.5.1, built Node server). Use `security.csp: { scriptDirective: { hashes: [hash] } }` computed in `astro.config.mjs` from the shared script string. Replace "CSP hashes it automatically" accordingly. (Fact 4 holds for Astro's own bundled `<script>` tags.)
2. **`PublicLayout` props:** add optional `owner?: Owner`, and document the named slot `head`.
3. **`alternates` semantics:** document `Alternate[]` (links only those), `"all"`, `"none"` as in Builder calls.
4. **Phase 1 `test/pages/placeholder.test.ts`** is deleted by Task 5.6; note it in Phase 1's file map or accept the deletion here.
