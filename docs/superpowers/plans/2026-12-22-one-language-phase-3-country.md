# One Language, Phase 3: Language by Country

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/` opens the site in the language of the visitor's country, and only a click on the language button is remembered.

**Architecture:** Pure functions pick the language from the saved choice, the country and the browser. The country comes from Cloudflare's `CF-IPCountry` header or `request.cf`. A small `POST /language` endpoint sets the cookie on a click, and the middleware stops setting it on every page view.

**Tech Stack:** Astro 7, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-one-language-design.md` ("Choosing the language at `/`"). **Parent:** `2026-12-22-one-language.md`, tasks 2, 4 and 6, which wins on conflict.

**Needs:** phases 1 and 2 merged (the button and its `data-language` attribute; the middleware's opening soon step).

**Usable result:** Visitors in Vietnam land on Vietnamese and those in France and Monaco on French, unless they picked another language. Opening a shared link no longer changes what a visitor sees next time.

## Not in this phase

- Turning languages off. Every caller passes `LOCALES` as `enabled`; phase 4 passes the owner's setting. `pickLocale` takes `enabled` now so its contract does not change later.

## Global Constraints

- Do not weaken phase 2: while the opening soon page is on, visitors still see only that page and the contact form. Its e2e spec must keep passing.
- English is the default. Order everywhere: en, fr, vi.
- Countries: `VN` → vi; `FR`, `MC` → fr; no other country decides. `XX`, `T1` and missing decide nothing.
- Selection order: clicked choice, country, `Accept-Language`, English.
- Cookie: `language=<l>; Path=/; Max-Age=31536000; SameSite=Lax`, set by the server only. The old `locale` cookie is ignored.
- `src/**` uses no `node:*` or `process`. No Cloudflare type leaks into shared code.
- Each task ends with `pnpm check > tmp/check.log 2>&1 && git commit ...`; read the real exit code.
- Browsers run only through `pnpm e2e:docker`. Never touch the live container on port 4321.

## Review Focus

- **A dead link under `/en/...` opened from Vietnam:** the 404 stays in English. Task 2a.
- **An unknown, forged or odd country value** (`XX`, `T1`, `constructor`, lower case): it falls through to the browser language or matches normally, and never crashes. Task 2a.
- **A visitor with the old `locale` cookie:** it is ignored, so they are treated as new once. Task 2b.
- **The save request fails or JavaScript is off:** the link still opens the page. Task 2b.
- **A junk or empty `POST /language`:** 400 and no cookie. Task 2b.

---

### Task 2a: Pick the language by country

**Files:**

- Create: `src/lib/server/visitor.ts`
- Modify: `src/lib/i18n/locales.ts`, `src/pages/index.ts`, `src/pages/404.astro`, `README.md`, `docs/operations.md`
- Test: `test/i18n/locales.test.ts`, `test/server/visitor.test.ts` (new), `test/pages/endpoints.test.ts`, `test/pages/notfound.test.ts`, `e2e/smoke.spec.ts`

**Interfaces:**

- Produces, in `locales.ts`: `pickLocale(v: { saved?: string; country?: string | null; acceptLanguage: string | null; enabled: readonly Locale[] }): Locale`
- Produces, in `visitor.ts`: `visitorCountry(request: Request): string | null` and `visitorLocale(request: Request, saved: string | undefined, enabled: readonly Locale[]): Locale`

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

`endpoints.test.ts`: country `VN` with `accept-language: fr` gives `/vi`; the response is 302 with `no-store`; the existing cookie case stays until Task 2b.

`notfound.test.ts`: `/en/nope` with country `VN` is English; `/nope` with `VN` is Vietnamese.

- [ ] **Step 2: Run** `pnpm vitest run test/i18n test/server/visitor.test.ts test/pages`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement selection.** Keep the country map in `locales.ts` as a `Map`. In `visitor.ts`, read `cf` through a local structural type.
- [ ] **Step 4: Update `/` and the 404 page.** The 404 page uses the first path segment when it is a locale, otherwise `visitorLocale`. Astro renders `404.astro` with the original request URL, so the segment is available.
- [ ] **Step 5: Update e2e and docs.** In `smoke.spec.ts`, send `cf-ipcountry: XX` with every `/` request (`setExtraHTTPHeaders` for page visits), because local Workers may carry the developer's real country, and add a `VN` case. Update the selection order in `README.md`; in `docs/operations.md`, note it and add "turn on IP Geolocation (zone, Network)" to "Set up the tunnel".
- [ ] **Step 6: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(i18n): choose the language by country at the front door`

---

### Task 2b: Remember only a click

**Files:**

- Create: `src/pages/language.ts`
- Modify: `src/lib/i18n/locales.ts`, `src/middleware.ts`, `src/pages/index.ts`, `src/pages/404.astro`, `src/components/public/LanguageSwitcher.astro`, `README.md`, `PRODUCT.md`
- Test: `test/middleware.test.ts`, `test/pages/endpoints.test.ts`, `test/pages/notfound.test.ts`, `e2e/smoke.spec.ts`, `e2e/public-shell.spec.ts`

**Interfaces:**

- Consumes: `visitorLocale` (Task 2a); the switcher link's `data-language` (phase 1)
- Produces: `LANGUAGE_COOKIE = "language"` in `locales.ts`, replacing `LOCALE_COOKIE`; `POST /language` with a form body `language=<locale>`

- [ ] **Step 1: Write the failing tests.**

`endpoints.test.ts`: the `language` cookie wins at `/`; a `locale` cookie is ignored. `POST /language` with body `language=fr` gives 204 with exactly `language=fr; Path=/; Max-Age=31536000; SameSite=Lax`; `language=de` and an empty body give 400 and no cookie.

`notfound.test.ts`: change the cookie case to `language=fr`.

`middleware.test.ts`: replace "middleware saves a valid locale in a year-long cookie" with "opening a page never saves a language": `GET /fr` sets `locals.locale` to `fr` and sends no `set-cookie`. Merge what is left of the next test into it.

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/middleware.test.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement.** Rename the cookie, remove the cookie write from the middleware, and add the endpoint, which needs no database.
- [ ] **Step 4: Save on click.** The switcher script posts `language=<data-language>` to `/language` with `fetch(..., { method: "POST", keepalive: true })`, using `URLSearchParams` as the body. It ignores failures and never blocks the navigation.
- [ ] **Step 5: Update e2e.** Smoke: use the `language` cookie, and change "visiting a locale saves it…" to assert that no language cookie is saved and `/` does not follow the visit. Shell: after clicking to Vietnamese, poll for the cookie, then `/` with `cf-ipcountry: XX` opens `/vi`.
- [ ] **Step 6: Update the docs.** `README.md`: the cookie name and when it is set. `PRODUCT.md`: one language per visitor, chosen by country first.
- [ ] **Step 7: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(i18n): remember only a clicked language`

---

### Task 6b: Prove phase 3 in a browser

- [ ] **Step 1: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`.
- [ ] **Step 2: Run** `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`, including the `VN` case, which proves the header reaches the Worker.
- [ ] **Step 3: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

## Not covered by automated tests

- `request.cf.country` with a real visitor, and the tunnel's IP Geolocation setting. After a deploy, open `/` once from a phone on mobile data and once through a VPN in Vietnam or France.
- Safari keeping the saved language longer than seven days.

The branch is not pushed and no PR is opened without the owner's go-ahead.
