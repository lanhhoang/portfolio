# One Language per Visitor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each visitor one language, chosen by country at `/`, let the owner turn French and Vietnamese on or off, and replace the language row and theme toggle with compact icon buttons.

**Architecture:** A singleton table stores the public languages. The middleware exposes them as a lazy, once-per-request `locals.publicLocales()` and redirects pages of a turned-off language. Pure functions decide the language and the next theme; components stay plain Astro with small scripts.

**Tech Stack:** Astro 7, Drizzle on SQLite/D1, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-one-language-design.md` (read it first; it wins on conflict)

> **Changed by phase 2 (2026-12-23):** phase 2 created `site_settings` and `site-settings.ts`, so task 1 adds a column there and `getPublicLocales` lives in that file. In task 3 the opening soon decision runs before the language redirect, and its 503 for an unreadable setting stays. See the phase 4 file.

## Global Constraints

- English is the default and always public. Order everywhere: en, fr, vi.
- Countries: `VN` → vi; `FR`, `MC` → fr; no other country decides. `XX`, `T1` and missing decide nothing.
- Selection order: clicked choice, country, `Accept-Language`, English. A turned-off language is skipped at each step.
- Cookie: `language=<l>; Path=/; Max-Age=31536000; SameSite=Lax`, set by the server only. The old `locale` cookie is ignored.
- No emoji in the interface. Icons are inline SVG: `currentColor`, 20 px, 1.5 px stroke, square ends, `aria-hidden="true"`. No icon package.
- `src/**` uses no `node:*` or `process`. No Cloudflare type leaks into shared code.
- Never hand-edit `drizzle/`. New public strings go in all three dictionaries.
- Each task ends with `pnpm check > tmp/check.log 2>&1 && git commit ...`; read the real exit code.
- Browsers run only through `pnpm e2e:docker`. Never touch the live container on port 4321.

## Review Focus

- **The settings table cannot be read** (failed query, or code running before its migration): pages, `/` and the 404 still answer, with all languages on. Task 2.
- **Junk in the form or the stored value** (`de`, invalid JSON, no English): English stays on and nothing crashes. Task 1.
- **An article has a public translation in a language that is turned off:** the switcher and head tags never offer it. Tasks 3 and 4.
- **Someone returns to an open contact form after its language was turned off:** the message is accepted and the thank-you page still appears. Task 3.
- **Browser storage is blocked:** the theme button still cycles for the current page. Task 5.

## Verified before planning

- Astro 7.5.2 runs the middleware again when it renders `404.astro`, with the original request URL and empty params (`astro/dist/core/errors/default-handler.js`). So `locals` is set there and a redirect keyed on `params.locale` cannot loop. If middleware throws, the page is retried without it, so helpers must tolerate missing locals.
- `/admin/preview/[type]/[id]/[locale]` also has `params.locale`; exclude admin paths explicitly.
- `push-to-cf.mjs` takes its table list from the schema; only its test fixture needs a row.
- Playwright runs with `workers: 1`; later spec files share the database.

## Files

| File                                                                      | Responsibility                                     |
| ------------------------------------------------------------------------- | -------------------------------------------------- |
| `src/lib/server/content/languages.ts` (new)                               | read the public languages                          |
| `src/lib/server/content/admin/languages.ts` (new)                         | save them                                          |
| `src/actions/admin/languages.ts`, `src/pages/admin/languages.astro` (new) | admin form                                         |
| `src/lib/i18n/locales.ts`                                                 | `pickLocale`, cookie name, country map             |
| `src/lib/server/visitor.ts` (new)                                         | country and language of a request                  |
| `src/lib/public/languages.ts` (new)                                       | `publicLocalesOf(locals)` for pages and components |
| `src/pages/language.ts` (new)                                             | `POST` that saves a clicked choice                 |
| `src/lib/server/content/language-redirect.ts` (new)                       | where a turned-off page goes                       |
| `src/components/public/Icon.astro` (new)                                  | globe, sun, moon, monitor                          |
| `src/lib/theme/next-theme.ts` (new)                                       | theme order                                        |

---

### Task 1: Public languages in the database and the admin

**Files:**

- Create: `src/lib/server/content/languages.ts`, `src/lib/server/content/admin/languages.ts`, `src/actions/admin/languages.ts`, `src/pages/admin/languages.astro`, generated `drizzle/*_site_settings.sql`
- Modify: `src/lib/server/db/schema.ts`, `src/actions/index.ts`, `src/layouts/AdminLayout.astro`, `test/helpers/push-to-cf.mjs`, `README.md`
- Test: `test/admin/languages.test.ts` (new), `test/db/schema.test.ts`, `test/pages/admin-layout.test.ts`, `e2e/release-polish.spec.ts`

**Interfaces:**

- Produces: table `siteSettings` (`site_settings`): `id` integer primary key, `publicLocales` text not null (JSON array), `updatedAt` timestamp not null
- Produces: `getPublicLocales(db: Db): Promise<Locale[]>`; `savePublicLocales(deps: AdminDeps, fd: FormData): Promise<FormResult>`; `actions.admin.languages.save`

- [ ] **Step 1: Write the failing tests** in `test/admin/languages.test.ts`

```ts
const store = (db: Db, publicLocales: string) =>
  db.insert(siteSettings).values({ id: 1, publicLocales, updatedAt: T0 });

test("every language is public until the owner saves", async () => {
  const { db } = await adminDeps();
  expect(await getPublicLocales(db)).toEqual(["en", "fr", "vi"]);
});

test("saving keeps English, site order and only known languages", async () => {
  const deps = await adminDeps();
  expect(
    await savePublicLocales(deps, form({ language: ["vi", "de"] })),
  ).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "vi"]);
  expect(
    await savePublicLocales(deps, form({ language: ["vi", "fr"] })),
  ).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en", "fr", "vi"]);
  expect(await savePublicLocales(deps, form({}))).toEqual({ ok: true });
  expect(await getPublicLocales(deps.db)).toEqual(["en"]);
});

test.each([
  ["not json", ["en", "fr", "vi"]],
  ['{"fr":true}', ["en", "fr", "vi"]],
  ['["fr","xx"]', ["en", "fr"]],
])(
  "a stored value of %s cannot take the site down",
  async (stored, expected) => {
    const { db } = await adminDeps();
    await store(db, stored);
    expect(await getPublicLocales(db)).toEqual(expected);
  },
);
```

Add `"site_settings"` after `"resume_translations"` in the table list of `test/db/schema.test.ts`, and `"Languages"` to the labels in `test/pages/admin-layout.test.ts`. The list is alphabetical.

- [ ] **Step 2: Run** `pnpm vitest run test/admin/languages.test.ts test/db/schema.test.ts test/pages/admin-layout.test.ts`. Expected: FAIL (missing modules, table and label).
- [ ] **Step 3: Add the table** to `schema.ts` under a `// Site settings (singleton, id = 1)` comment, then run `pnpm db:generate --name site_settings`. Expected: one new SQL file with a single `CREATE TABLE`.
- [ ] **Step 4: Implement the two functions.** The save reads `fd.getAll("language")` and upserts row 1 with `updatedAt: deps.now`.
- [ ] **Step 5: Add the action** with `adminForm(savePublicLocales)` and register `languages` in `src/actions/index.ts`.
- [ ] **Step 6: Build the page.** Follow `resume.astro` for results, `afterSave` and `FormMessage`. Title "Languages"; text "Visitors can see the site in these languages. You can edit all of them at any time."; one checkbox per language (`name="language"`, label from `LOCALE_LABELS`); English is checked and disabled, labelled "English (default, always on)"; button "Save languages". Add the nav entry after "Messages".
- [ ] **Step 7: Cover the copies and layout checks.** Add an `insert into site_settings` row to the fixture list in `test/helpers/push-to-cf.mjs`, next to `admin_totp_state`, and `/admin/languages` to `ADMIN_PATHS` in `e2e/release-polish.spec.ts`. Add the page to the admin list in `README.md`.
- [ ] **Step 8: Run** the Step 2 command plus `pnpm vitest run test/scripts`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(admin): choose the public languages`

---

### Task 2: Choose the visitor's language

**Files:**

- Create: `src/lib/server/visitor.ts`, `src/lib/public/languages.ts`, `src/pages/language.ts`
- Modify: `src/lib/i18n/locales.ts`, `src/env.d.ts`, `src/middleware.ts`, `src/pages/index.ts`, `src/pages/404.astro`, `playwright.config.ts`, `README.md`, `docs/operations.md`
- Test: `test/i18n/locales.test.ts`, `test/server/visitor.test.ts` (new), `test/pages/endpoints.test.ts`, `test/pages/notfound.test.ts`, `test/middleware.test.ts`, `e2e/smoke.spec.ts`

**Interfaces:**

- Consumes: `getPublicLocales(db)`
- Produces, in `locales.ts`: `LANGUAGE_COOKIE = "language"` (replaces `LOCALE_COOKIE`) and `pickLocale(v: { saved?: string; country?: string | null; acceptLanguage: string | null; enabled: readonly Locale[] }): Locale`
- Produces, in `visitor.ts`: `visitorCountry(request: Request): string | null` and `visitorLocale(request: Request, saved: string | undefined, enabled: readonly Locale[]): Locale`
- Produces: `App.Locals.publicLocales: () => Promise<readonly Locale[]>`, and `publicLocalesOf(locals: Partial<App.Locals>): Promise<readonly Locale[]>`, which returns `LOCALES` when the function is missing

- [ ] **Step 1: Write the failing tests.** Convert the existing `pickLocale` cases to the object form with `enabled: LOCALES`, then add:

```ts
const all = LOCALES;
test("a click beats the country, which beats the browser", () => {
  const acceptLanguage = "fr";
  expect(
    pickLocale({ saved: "en", country: "VN", acceptLanguage, enabled: all }),
  ).toBe("en");
  expect(pickLocale({ country: "VN", acceptLanguage, enabled: all })).toBe(
    "vi",
  );
  expect(
    pickLocale({ country: "MC", acceptLanguage: "vi", enabled: all }),
  ).toBe("fr");
});
test.each(["BE", "CA", "CH", "XX", "T1", "constructor", null])(
  "country %s decides nothing",
  (country) => {
    expect(pickLocale({ country, acceptLanguage: "vi", enabled: all })).toBe(
      "vi",
    );
  },
);
test("a language that is off is skipped at every step", () => {
  const enabled = ["en", "fr"] as const;
  expect(
    pickLocale({
      saved: "vi",
      country: "VN",
      acceptLanguage: "vi, fr;q=0.5",
      enabled,
    }),
  ).toBe("fr");
  expect(
    pickLocale({ saved: "vi", country: "VN", acceptLanguage: "vi", enabled }),
  ).toBe("en");
});
```

`visitor.test.ts`: header `cf-ipcountry: vn` gives `"VN"`; with no header, a request carrying `cf: { country: "FR" }` (`Object.assign`) gives `"FR"`; the header wins over `cf`; neither gives `null`.

`endpoints.test.ts`: for `/`, the `language` cookie wins, country `VN` gives `/vi`, a `locale` cookie is ignored, and the response is 302 with `no-store`. For `POST /language`, body `language=fr` gives 204 with exactly `language=fr; Path=/; Max-Age=31536000; SameSite=Lax`; `language=de` and an empty body give 400 and no cookie.

`notfound.test.ts`: `/en/nope` with country `VN` is English; `/nope` with `VN` is Vietnamese; `/fr/nope` with only `en` and `vi` public and country `VN` is Vietnamese.

`middleware.test.ts`: replace the year-long cookie test with "opening a page never saves a language". Mock `getPublicLocales` and add: calling `ctx.locals.publicLocales()` twice queries once; when it rejects, it returns all three and logs once.

- [ ] **Step 2: Run** `pnpm vitest run test/i18n test/server/visitor.test.ts test/pages test/middleware.test.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement selection.** Keep the country map in `locales.ts` as a `Map`. In `visitor.ts`, read `cf` through a local structural type.
- [ ] **Step 4: Update the middleware.** Stop writing the cookie and set the memoized `locals.publicLocales` before any early return that renders a page. It catches failures, logs them and returns `LOCALES`. It queries only when called, so `/media` and `/healthz` cost nothing.
- [ ] **Step 5: Update `/`, the 404 page and add `POST /language`.** The 404 page uses the first path segment when it is a public language, otherwise `visitorLocale`. The endpoint needs no database and stops reading the body after 1 KB (phase 3, Task 2b).
- [ ] **Step 6: Update e2e and docs.** In `playwright.config.ts`, send `cf-ipcountry: XX` with every request, because local Workers carry the developer's real country. In `smoke.spec.ts`, use the `language` cookie; add a `VN` case; change the "visiting a locale saves it" test to assert that no cookie is saved. Update the selection order in `README.md`; in `docs/operations.md`, note it and add "turn on IP Geolocation (zone, Network)" to "Set up the tunnel".
- [ ] **Step 7: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(i18n): choose the language by country at the front door`

---

### Task 3: Turned-off languages leave the public site

**Files:**

- Create: `src/lib/server/content/language-redirect.ts`
- Modify: `src/middleware.ts`, `src/lib/server/content/public.ts`, `src/pages/sitemap.xml.ts`, `src/components/public/SeoHead.astro`, `README.md`
- Test: `test/content/language-redirect.test.ts` (new), `test/middleware.test.ts`, `test/seo/sitemap.test.ts`, `test/pages/seo-head.test.ts`

**Interfaces:**

- Consumes: `locals.publicLocales()`, `publicLocalesOf`, `visitorLocale`, `LANGUAGE_COOKIE`
- Produces: `languageRedirect(db: Db, a: { url: URL; slug?: string; from: Locale; to: Locale; now: Date }): Promise<string>`
- Produces: `getSitemapData(db, now, enabled: readonly Locale[] = LOCALES)`

- [ ] **Step 1: Write the failing tests.** `language-redirect.test.ts`, from `fr` to `en`, with a post public in both languages, a second post public only in French, and a project public in both:

| From                          | To                   |
| ----------------------------- | -------------------- |
| `/fr`                         | `/en`                |
| `/fr/about`                   | `/en/about`          |
| `/fr/blog?tag=x&q=y`          | `/en/blog`           |
| `/fr/contact?sent=1`          | `/en/contact?sent=1` |
| `/fr/contact?sent=2`          | `/en/contact`        |
| `/fr/resume.pdf`              | `/en/resume`         |
| `/fr/blog/bonjour`            | `/en/blog/hello`     |
| `/fr/blog/seul` (French only) | `/en/blog`           |
| `/fr/projects/inconnu`        | `/en/projects`       |
| `/fr/projects/vivant`         | `/en/projects/live`  |

Middleware tests, with only `en` and `vi` public: `GET` and `HEAD` `/fr/about` with country `VN` give 302, `/vi/about`, `no-store` and the security headers, without rendering; `POST /fr/contact` renders; `/admin/preview/post/1/fr` with a session renders; `/vi/about` renders.

Sitemap test: with `["en"]`, a project public in en and fr yields only its English URL, no `hreflang`, and an item public only in French is absent. Head test: with `locals.publicLocales` returning `["en", "vi"]` and alternates in all three, there is no `hreflang="fr"` and no `og:locale:alternate` of `fr_FR`.

- [ ] **Step 2: Run** `pnpm vitest run test/content test/middleware.test.ts test/seo test/pages/seo-head.test.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement `languageRedirect`.** Use `getProject` / `getPost` with the source language and read the target slug from `alternates`. Build paths with `routes`. Take the slug from `context.params`, not from the raw URL.
- [ ] **Step 4: Redirect in the middleware**, after the admin guard and before `next()`, when `params.locale` is off, the method is `GET` or `HEAD`, and the path is not under `/admin`.
- [ ] **Step 5: Filter the sitemap and the head.** Filter sitemap rows by language before grouping, so a hidden translation cannot change `lastmod`. `SeoHead` filters `expandAlternates(alternates)` by `publicLocalesOf(Astro.locals)`.
- [ ] **Step 6: Document** in `README.md` what turning a language off does.
- [ ] **Step 7: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(i18n): redirect and unlist turned-off languages`

---

### Task 4: One headline and one language button

**Files:**

- Create: `src/components/public/Icon.astro`
- Modify: `src/pages/[locale]/index.astro`, `src/components/public/LanguageSwitcher.astro`, `src/components/public/SiteHeader.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/src-pages-locale-index-astro.md`, `README.md`
- Test: `test/pages/home.test.ts`, `test/pages/layout.test.ts`, `test/pages/public-layout.test.ts`, `e2e/public-shell.spec.ts`, `e2e/public-site.spec.ts`, `e2e/admin-cms.spec.ts`

**Interfaces:**

- Consumes: `publicLocalesOf`, `POST /language`
- Produces: `<Icon name="globe" | "sun" | "moon" | "monitor" class? />`
- Produces: dictionary keys `language.switchTo(current, next)` and `language.unavailable(current)`; `home.alsoIn` is deleted

Copy:

| Key           | en                                            | fr                                                | vi                                             |
| ------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| `switchTo`    | `${current}, switch to ${next}`               | `${current}, passer en ${next}`                   | `${current}, chuyển sang ${next}`              |
| `unavailable` | `${current}, no other language for this page` | `${current}, aucune autre langue pour cette page` | `${current}, trang này không có ngôn ngữ khác` |

- [ ] **Step 1: Write the failing tests.** Home: the label contains "Product engineer", no other headline, no `<p lang=` and no language code; the existing hyphen and no-email tests stay. Replace the three switcher tests in `layout.test.ts`, rendering with `locals: { publicLocales: async () => [...] }`:

| Page | Public     | Alternates   | Result                         |
| ---- | ---------- | ------------ | ------------------------------ |
| en   | en, fr, vi | all          | links `/fr`                    |
| vi   | en, fr, vi | all          | links `/en`                    |
| en   | en, vi     | all          | links `/vi`                    |
| en   | en         | all          | renders nothing, no `<nav`     |
| en   | en, fr, vi | en, vi slugs | links the vi slug, skipping fr |
| en   | en, vi     | en, fr slugs | no link, muted                 |
| fr   | en, fr, vi | none         | no link, muted                 |

Also assert, for the first row: one `<a>`, visible `EN`, accessible text and `title` containing "English, switch to Français", `hreflang="fr"`, `data-language="fr"`, and an `<svg` with `aria-hidden="true"`. In `public-layout.test.ts`: the switcher comes after the `/contact` link.

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/i18n`. Expected: FAIL on the new cases.
- [ ] **Step 3: Simplify the home page.** Load one profile; delete `captions`, `others`, the inline language tag and `home.alsoIn`. Keep the `words()` wrapping.
- [ ] **Step 4: Build the button.** Keep `<nav aria-label={t.language.label}>` around one link (or one muted `<span>`): 44 px high, icon, then the code at weight 600 in a fixed-width centred box, underlined on hover. The rest of the name is `sr-only` text after the visible code, not an `aria-label`. The script posts `language=<data-language>` to `/language` on click with `fetch(..., { method: "POST", keepalive: true })`, ignores failures and never blocks the navigation.
- [ ] **Step 5: Move it after the section links.** Wrap the main nav and the switcher in one wrapping flex row (`w-full lg:w-auto`), with `display: contents` on the main nav and its list so the button follows the last link in the same row. Reserve the button's width beside the last link, so the two wrap together (phase 1, Task 4b). Keep both landmarks separate.
- [ ] **Step 6: Update e2e.** Shell: click en → fr → vi → en, and the saved choice then drives `/` (poll for the cookie). Site: the article switcher goes en → fr and back to en, never to the Vietnamese draft. Admin CMS: update the switcher assertion near line 89.
- [ ] **Step 7: Update the docs** listed in the spec for the headline, the switcher and the no-emoji rule. In `DESIGN.md`, remove the `language-tag` components and keep every colour value, because `test/design` compares them.
- [ ] **Step 8: Run** `pnpm vitest run test/pages test/i18n test/design`. Expected: PASS.
- [ ] **Step 9: Gate and commit** `feat(public): one headline and one language button`

---

### Task 5: One theme button

**Files:**

- Create: `src/lib/theme/next-theme.ts`
- Modify: `src/components/public/ThemeToggle.astro`, `src/lib/i18n/dictionaries/{en,fr,vi}.ts`, `DESIGN.md`, `PRODUCT.md`, `README.md`
- Test: `test/theme/next-theme.test.ts` (new), `test/pages/public-layout.test.ts`, `e2e/public-shell.spec.ts`

**Interfaces:**

- Consumes: `Icon`, `THEME_STORAGE_KEY`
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
- [ ] **Step 5: Update** the theme sections of `DESIGN.md`, `PRODUCT.md` and `README.md`.
- [ ] **Step 6: Run** `pnpm vitest run test/theme test/pages test/design`. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(public): one theme button with sun, moon and system icons`

---

### Task 6: Prove it in a browser

**Files:**

- Create: `e2e/languages.spec.ts`

- [ ] **Step 1: Write the spec.** Use `resetAuthState` and `login`; delete the `site_settings` row in `beforeEach` and `afterEach`, so a failure cannot leave a language off. Cases: English is checked and disabled; turning French off makes `/fr/about` land on `/en/about`, makes the button go en → vi and removes `/fr` from new head tags; turning both off removes the button; turning them on again restores `/fr/about`.
- [ ] **Step 2: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`.
- [ ] **Step 3: Run** `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`, including the `VN` case from Task 2, which proves the header reaches the Worker.
- [ ] **Step 4: Look at it.** In the Playwright container, take screenshots of `/en`, `/fr` and `/vi` at iPhone 13 and 1440 px, light and dark, plus 320 px wide and `/admin/languages`. Read each one: the button follows Contact, icons are crisp and level with the text, and nothing shifts between languages. Fix what is wrong and rerun the affected checks.
- [ ] **Step 5: Gate and commit** `test(e2e): turn public languages off and on`
- [ ] **Step 6: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

## Not covered by automated tests

- `request.cf.country` with a real visitor, and the tunnel's IP Geolocation setting. After a deploy, open `/` once from a phone on mobile data and once through a VPN in Vietnam or France.
- Safari keeping the saved language longer than seven days.

The branch is not pushed and no PR is opened without the owner's go-ahead.
