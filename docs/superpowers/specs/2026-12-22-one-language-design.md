# One language per visitor, public languages and an icon theme button

Status: approved by the owner on 2026-12-22. Branch: `20261222-portfolio-v5-one-language-design`. Four phases, one PR
each (the second is the [opening soon page](2026-12-22-opening-soon-design.md)): see `docs/superpowers/plans/2026-12-22-one-language-phases.md`.

Items marked **(call)** were settled by the author, not by the owner.

## Intent

A visitor sees the site in one language, chosen first by the country they open it from. The owner decides in the admin
which languages the public can see, while still editing all three. The theme control becomes one compact icon button.

The owner did not give a reason beyond these outcomes, so none is recorded here.

## Goals

1. The home headline appears in the current language only.
2. `/` picks the language by country.
3. The owner turns French and Vietnamese on or off in the admin. English is the default and always on.
4. The language switcher is one compact button, shown only when two or more languages are on.
5. The theme control is one button with sun, moon and system icons.

## Non-goals

- Dropping `/en`, `/fr` and `/vi` from addresses.
- Redirecting a visitor away from an enabled language because of their country.
- Hiding languages in the admin. Language tabs, status badges and the Tags and Skills forms stay as they are.
- Translating fields stored once (project role, image alt text, experience location).
- Adding languages, or a geolocation database for the home box.

## Anti-goals

- A shared `/en/...` link opening in another language.
- Losing or unpublishing content when a language is turned off.
- English content shown under another language's address.

## Approaches

|                                                  | How                                                         | Trade-off                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **A. Country at `/` only (picked by the owner)** | `/` redirects by country; language addresses open as asked  | Shared links and search results keep working. A visitor in Vietnam opening an `/en` link gets English until they switch. |
| B. Country on every page                         | Any page redirects unless the visitor has chosen a language | Strictest, but links in a chosen language are unreliable and crawlers can be redirected away.                            |
| C. One address, language varies                  | No language in the address                                  | Breaks sharing and search. Ruled out.                                                                                    |

## Today

- `src/pages/index.ts` redirects by the `locale` cookie, then `Accept-Language`, then `en` (`pickLocale`).
  `src/pages/404.astro` uses the same function.
- `src/middleware.ts` writes the `locale` cookie on every successful `/{locale}/...` page, so opening a link saves it.
  Admin previews have the same `locale` route parameter, so they write it too.
- `src/pages/[locale]/index.astro` loads all three profiles and prints the other headlines as captions.
- `LanguageSwitcher.astro` always lists all three languages in a row. `alternates="all"` and `expandAlternates` also mean all.
- `ThemeToggle.astro` is a light/dark button with a text label. "System" is only the state before the first click.

## Behaviour

### Headline

The wall label shows the current language's headline, then availability and the action. The caption lines, the small
language code beside the headline and the `home.alsoIn` strings are removed. The page loads one profile.

This was the only public section that showed translations side by side.

### Choosing the language at `/`

The first of these that is a public language wins:

1. the language the visitor clicked in the switcher;
2. country: `VN` → Vietnamese; `FR` and `MC` → French; no other country decides;
3. `Accept-Language`, ranked as today;
4. English, the default.

The response stays a `302` with `no-store`.

**404 page (call).** When the address starts with a public language, the page uses it, so a dead link under `/en/...`
stays in English for a visitor in Vietnam. Otherwise it picks its language as `/` does.

**Country source (call).** Read the `CF-IPCountry` header first, then Cloudflare's `request.cf.country`. The header
covers the tunnel fallback and lets tests set a country; `request.cf` covers the Worker when the zone does not add the
header. Unknown values (`XX`, `T1`, missing) decide nothing. A forged header only changes the sender's own language.
Direct visits to the home box have neither, so they start at step 3. The tunnel needs Cloudflare's "IP Geolocation"
setting on; add that to `docs/operations.md`.

**Saved choice (call).** Only a click on a switcher link saves a language; the middleware stops writing the cookie. The
links keep their plain addresses. On click, a small script posts the choice in the background to a same-origin endpoint,
and the server sets the cookie. It is not written by the script itself, because Safari deletes script-written cookies
after seven days. Without JavaScript the link works but is not remembered. Use a new cookie name,
`language`, with the old attributes (`Path=/`, one year, `SameSite=Lax`). The old `locale` cookie was set by merely
opening pages, so it is ignored and left to expire.

### Public languages in the admin

A new page, `/admin/languages`, linked as "Languages" in the admin navigation:

```text
Languages
Visitors can see the site in these languages. You can edit all of them at any time.

[x] English (default, always on)
[x] Français
[ ] Tiếng Việt

[Save languages]
```

- All three are on until the owner saves something else.
- English is shown ticked and disabled. The server keeps it on whatever the form sends.
- English also stays the required source language for content.
- The action goes through `adminForm`, like every other admin write.

**Storage (call).** The public languages are a nullable column in the singleton table `site_settings` (id 1), which
the opening soon phase creates. No row or no value means all three. An unreadable value also counts as all three, so a bad row cannot take the
site down. English is public whatever is stored. The whole-copy scripts (`pull-prod.mjs`, `push-to-cf.mjs`) must carry the table; verify that with their tests.

### What turning a language off does

- **Pages:** `GET` and `HEAD` requests for its public pages (not `/admin/preview/...`) answer `302` with `no-store`. It must not be permanent, because the
  language can come back.
- **Redirect target (call):** the language is chosen as at `/`. Home, about, résumé, contact and the list pages go to the
  same page. An article goes to its public translation in the target language, or to that language's list page when there
  is none or the address is unknown. `resume.pdf` goes to the résumé page. The query is dropped, because tags differ per
  language, except `sent=1` on the contact page.
- **Form posts (call):** a contact form already open in that language is still accepted. The thank-you page then
  redirects as above.
- **Listings:** it disappears from the switcher, `hreflang`, `og:locale:alternate` and `sitemap.xml`. The sitemap may lag
  by its existing five-minute cache.
- **Unchanged:** stored content, publishing states, schedules, admin editing and admin previews. Uploaded files keep
  their `/media/...` addresses.

Turning a language on again restores everything at once.

### Language switcher

One compact control in the header, 44 px high and about 64 px wide, after the section links (Work to Contact), in both visual and keyboard order. Like
the theme button, it never expands and has no menu.

```text
Lanh Hoang            Work  Journal  About  Résumé  Contact  [globe icon] EN
```

**(call)** On small screens, where the section links wrap under the name, it follows the last link in the same wrapping
row instead of taking a line of its own.

- It shows a globe icon followed by the current language's code. Each click opens the same page in the next public language: en → fr → vi → en.
  With two languages on, it switches between them. Going from English to Vietnamese takes two clicks when French is on.
- **(call)** It is a real link to the next language's address, so it works without JavaScript. Each click also saves the
  language it opens, as described under "Saved choice".
- **(call)** On an article, it skips languages that have no public translation. With no other translation, the code is
  shown muted and is not a link. The 404 page and admin previews always show it that way.
- **(call)** The globe is drawn like the theme icons: inline SVG in the text colour, about 20 px, 1.5 px strokes, hidden
  from screen readers. The code is weight 600 with even letter widths, so the control does not shift between languages.
  No border, fill or accent; hover underlines the code. No flags, because a flag names a country, not a language.
- Only English public: no switcher at all, including its landmark.
- The accessible name and tooltip give the current language and the one a click opens, in the page language, and include
  the visible code.
- The missing-translation notice stays for public languages whose text is not written yet.

### Theme button

One 44 × 44 px button in the footer, where the toggle is now. It never expands and has no menu.

```text
© 2026 Lanh Hoang   [moon icon]                    Email  GitHub
```

- The icon shows the current setting: sun for light, moon for dark, monitor for system.
- Each click moves to the next setting. **(call)** From system, the first click goes to the opposite of what the visitor
  sees, so it always has a visible effect; the next goes to the other theme; the third returns to system. On a light
  device: system → dark → light → system. On a dark device: system → light → dark → system. A visitor who arrives with a
  saved theme continues in that same order.
- Light and dark are saved as today. System removes the saved value and follows the device again, including live changes.
- The accessible name and tooltip state the setting in the page language, for example "Theme: dark". It replaces
  `aria-pressed`, which cannot express three states.
- Icons are inline SVG in the current text colour, about 20 px, 1.5 px strokes, square ends, hidden from screen readers.
  No icon package.
- It stays hidden until its script runs. The inline first-paint script and its CSP hash do not change.

## Constraints

- No emoji in the interface, public or admin: icons are inline SVG. Emoji the owner writes in content are shown as
  written.
- `src/**` stays portable to Workers (`docs/playbook/stack.md`). The Cloudflare type for `request.cf` must not leak
  into shared code.
- The migration is generated with `pnpm db:generate --name <change>`.
- New public strings exist in en, fr and vi. The admin stays in English.
- The language setting is read once per request where needed, and not for `/media/`.

## Documents to update

- `PRODUCT.md`: one language per visitor, owner-controlled languages, three-state theme. Languages remain part of who the
  owner is, but the home label no longer displays them.
- `DESIGN.md`: description, overview, wall label, language tag (removed), accent use, switcher, theme button, and the
  no-emoji rule under Don't.
- `.impeccable/surfaces/src-pages-locale-index-astro.md`: the label and the theme icons.
- `README.md` and `docs/operations.md`: the Languages page, the selection order and the tunnel setting.

## Verification

- **Unit:** selection order with each step missing or turned off; country mapping and unknown codes; English always
  public; default without a row; the theme order on light and dark devices.
- **Pages:** one headline on home; switcher with one, two and three languages, skipping a missing article translation; sitemap and `hreflang` without a
  turned-off language; the missing-translation notice still links to English.
- **Middleware:** no cookie written; each redirect case; posts pass; admin previews unaffected.
- **e2e:** turn a language off, see its page redirect and the switcher change, turn it on again; a switcher click is
  remembered at `/` while a plain visit is not; the theme button cycles and survives navigation. The language setting is
  global and later specs share the server, so restore it even when the test fails.
- **Gates:** `pnpm check`, `pnpm e2e:docker`, and `pnpm e2e:cf` for the Worker path. Tests on the Worker target set the
  country header, because local `request.cf` may carry the developer's real country.

## Left to the builder

File layout, function names, the column format of the setting, how pages receive the public languages, and the exact
French and Vietnamese wording of the theme and language labels.
