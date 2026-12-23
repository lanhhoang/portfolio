# One Language, Phase 3: Language by Country

> **Revision notes (2026-12-23, before implementation).** Checked against `master` at `49ebb16` (phases 1 and 2 merged)
> with a throwaway prototype of both tasks in a scratch worktree, run in the Playwright container on both targets. No
> product decision changed.
>
> - **Country in e2e (2a, Step 5):** the local Worker really does carry the developer's country (`CA` here), and the 404
>   page now follows it too, so `/zz` could turn Vietnamese or French. Pinning only the `/` requests was not enough: one
>   line in `playwright.config.ts` now pins every request to `XX`, including contexts made with `browser.newContext()`.
> - **Endpoint body (2b, Step 3):** `request.formData()` reads whatever is sent. The prototype swallowed a 20 MB post and
>   answered 204; the Node adapter allows 1 GB. Anyone can post here, so the step now stops reading after 1 KB **(call)**.
> - **Opening soon (2b):** phase 2's middleware would read its setting for `POST /language`. The path joins the ones that
>   never need it. A click on the opening page must be remembered too, so its e2e spec now proves it.
> - **Tests that proved nothing (2a, Step 1):** `/en/nope` with country `VN` is already English today, so it also sends
>   `accept-language: vi`, which fails before the change.
> - **Tests the plan missed (2b):** a failed save, JavaScript off, `GET /language`, and the list of paths that never read
>   the opening soon setting.
> - **Confirmed:** the `CF-IPCountry` header and `request.cf` both reach the app on the Worker; `/en/nope` and
>   `/en/blog/nope` stay English from Vietnam; the content security policy allows the save; a cross-site post gets 403.
> - **Baseline:** the finished prototype passes `pnpm check` with 828 tests. All e2e specs passed on both targets; after
>   the 1 KB limit was added, the smoke, shell and opening soon specs passed again on both.
>   `test/scripts/deploy-cf.test.ts` timed out once under load and passed alone.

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
- **An unknown, forged or odd country value** (`XX`, `T1`, `constructor`, lower case): `XX`, `T1` and `constructor` fall through to the browser language; `vn` counts as `VN`; nothing crashes. Task 2a.
- **A visitor with the old `locale` cookie:** it is ignored, so they are treated as new once. Task 2b.
- **The save request fails or JavaScript is off:** the link still opens the page. Task 2b.
- **A junk, empty or very large `POST /language`:** 400 and no cookie, without reading the whole body. Task 2b.
- **A click while the opening soon page is on:** it is remembered, like any other. Task 2b.

---

### Task 2a: Pick the language by country

**Files:**

- Create: `src/lib/server/visitor.ts`
- Modify: `src/lib/i18n/locales.ts`, `src/pages/index.ts`, `src/pages/404.astro`, `playwright.config.ts`, `README.md`, `docs/operations.md`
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

`notfound.test.ts`: `/en/nope` with country `VN` and `accept-language: vi` is English; `/nope` with `VN` and no `accept-language` is Vietnamese. Give the `render` helper a path argument.

- [ ] **Step 2: Run** `pnpm vitest run test/i18n test/server/visitor.test.ts test/pages`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement selection.** Keep the country map in `locales.ts` as a `Map`, so `constructor` finds nothing. In `visitor.ts`, read `cf` through a local structural type and upper-case the value.
- [ ] **Step 4: Update `/` and the 404 page.** The 404 page uses the first path segment when it is a locale, otherwise `visitorLocale`. Astro renders `404.astro` with the original request URL, so the segment is available.
- [ ] **Step 5: Update e2e and docs.** In `playwright.config.ts`, add `extraHTTPHeaders: { "cf-ipcountry": "XX" }` to `use`, with a comment: the local Worker would otherwise see the developer's real country. A test that needs a country overrides the header on its request. In `smoke.spec.ts`:
  - country `VN` with `accept-language: fr` opens `/vi`;
  - a new test, "a dead link keeps the language of its address": with country `VN`, `/en/nope` and `/en/blog/nope` are 404 in English and `/nope` is 404 in Vietnamese (`<html lang=`).

  Update the selection order in the first bullet of "What works today" in `README.md`. In `docs/operations.md`, under "Set up the tunnel", add a step: turn on IP Geolocation (Cloudflare dashboard, the domain, Network), or visitors through the tunnel get their browser's language instead of their country's.

- [ ] **Step 6: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 7: Gate and commit** `feat(i18n): choose the language by country at the front door`

---

### Task 2b: Remember only a click

**Files:**

- Create: `src/pages/language.ts`
- Modify: `src/lib/i18n/locales.ts`, `src/middleware.ts`, `src/pages/index.ts`, `src/pages/404.astro`, `src/components/public/LanguageSwitcher.astro`, `README.md`, `PRODUCT.md`
- Test: `test/middleware.test.ts`, `test/pages/endpoints.test.ts`, `test/pages/notfound.test.ts`, `e2e/smoke.spec.ts`, `e2e/public-shell.spec.ts`, `e2e/opening-soon.spec.ts`

**Interfaces:**

- Consumes: `visitorLocale` (Task 2a); the switcher link's `data-language` (phase 1)
- Produces: `LANGUAGE_COOKIE = "language"` in `locales.ts`, replacing `LOCALE_COOKIE`; `POST /language` with a form body `language=<locale>`

- [ ] **Step 1: Write the failing tests.**

`endpoints.test.ts`: the `language` cookie wins at `/`; a `locale` cookie is ignored (the fake `cookies.get` must answer by name). `POST /language` with body `language=fr` gives 204 with exactly `language=fr; Path=/; Max-Age=31536000; SameSite=Lax`; `language=de`, an empty body, no body at all, a JSON body and `language=fr` followed by 2,000 more characters all give 400 and no cookie.

`notfound.test.ts`: change the cookie case to `language=fr`.

`middleware.test.ts`: replace "middleware saves a valid locale in a year-long cookie" with "opening a page never saves a language": `GET /fr` sets `locals.locale` to `fr` and sends no `set-cookie`. Merge what is left of the next test ("leaves non-locale routes and failed responses without a cookie") into it. Add `/language` to the paths in "requests that show neither the site nor the reminder never read the setting".

- [ ] **Step 2: Run** `pnpm vitest run test/pages test/middleware.test.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement.** Rename the cookie, and move the one-year constant from the middleware to the endpoint along with the cookie write. Add `/language` to `ignoresOpeningSoon`. The endpoint needs no database. It reads the body as a stream and gives up after 1 KB, then parses the text with `URLSearchParams`, so no odd content type can throw. Do not trust `Content-Length`, which a sender can leave out:

```ts
/** The body as text, or "" once it is longer than any real one: anyone can post here. */
async function shortBody(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return "";
    }
    text += decoder.decode(value, { stream: true });
  }
}
```

- [ ] **Step 4: Save on click.** The switcher script posts `language=<data-language>` to `/language` with `fetch(..., { method: "POST", keepalive: true })`, using `URLSearchParams` as the body. It ignores failures (`.catch(() => {})`) and never blocks the navigation. Select `a[data-language]`, so the muted button does nothing.
- [ ] **Step 5: Update e2e.** Every request already says `XX` (Task 2a).
  - Smoke: use the `language` cookie, and let it win over country `FR`. Replace "visiting a locale saves it…" with "opening a page saves no language": after `/vi` there is no cookie at all, and `/` opens `/en`. Add `/language` (a `GET`) to the dead-link test: a 404 in Vietnamese.
  - Shell: from `/fr`, click to Vietnamese, poll for the cookie (`vi`, `Lax`, path `/`), then `/` opens `/vi`, with no console error.
  - Shell: the link still opens the page when the request to `/language` is aborted, and in a context with `javaScriptEnabled: false`.
  - Opening soon: on the visitor's `/nope`, expect `<html lang="fr">`. That proves the click made while the page was on was saved, and that the check for `/fr/projects` below it looks at the French page.
- [ ] **Step 6: Update the docs.** `README.md`, "What works today": the first two bullets (cookie name; opening a page no longer saves it) and the language button bullet (a click is remembered for a year). `PRODUCT.md`: one language per visitor, chosen by country first.
- [ ] **Step 7: Run** the Step 2 command. Expected: PASS.
- [ ] **Step 8: Gate and commit** `feat(i18n): remember only a clicked language`

---

### Task 6b: Prove phase 3 in a browser

- [ ] **Step 1: Run** `pnpm e2e:docker > tmp/e2e.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0`.
- [ ] **Step 2: Run** `E2E_TARGET=cloudflare pnpm e2e:docker > tmp/e2e-cf.log 2>&1; echo EXIT=$?`. Expected: `EXIT=0` with no skips, including the `VN` case, which proves the header reaches the Worker.
- [ ] **Step 3: Whole-branch review** on the most capable model; fix all findings, minors included, then rerun `pnpm check` and both e2e targets.

## Not covered by automated tests

- `request.cf.country` with a real visitor, and the tunnel's IP Geolocation setting. After a deploy, open `/` once from a phone on mobile data and once through a VPN in Vietnam or France.
- Safari keeping the saved language longer than seven days.

The branch is not pushed and no PR is opened without the owner's go-ahead.
