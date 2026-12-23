# Opening soon page

Status: approved by the owner on 2026-12-22. Branch: `20261222-portfolio-v5-one-language-design`. Ships as one phase, second
in the order: interface → **opening soon** → language by country → public languages.

Items marked **(call)** were settled by the author, not by the owner. The look is fixed by
[the approved mock](2026-12-22-opening-soon-mock.md).

## Intent

The owner wants to deploy on Cloudflare and move to a real domain now, but has no content to show yet. An admin switch
replaces the public site with one well-designed page until there is. This is an opening page, not a maintenance page.

## Goals

1. The owner turns the page on and off in the admin, without a deploy.
2. While it is on, visitors see only that page and the contact form.
3. The admin works exactly as today, and the owner still sees the real site while signed in.
4. The animation is pure CSS and belongs to the site's museum look.

## Non-goals

- Covering outages. The page is served by the site itself, so it cannot appear when the site or its database is down.
- An opening date, a countdown, or a sign-up list.
- Owner-editable page text. The wording lives in the dictionaries.
- Setting up email sending.

## Anti-goals

- Leaking a real page, by address, method, search listing or link, while the switch is on.
- A generic "under construction" look: no gears, cones, progress bars or endless loops.
- Losing a visitor's message.

## Approaches

|                                                 | How                                               | Trade-off                                                                                    |
| ----------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Switch inside the app (picked by the owner)** | A stored setting, checked before each public page | Uses the existing profile, languages, form and session. Needs phase 1 and a migration first. |
| Separate one-page site                          | A static page on the domain                       | Quicker, but no form or inbox, and opening means moving the domain again.                    |
| Page configured in Cloudflare                   | An edge rule                                      | Ruled out: the form and the signed-in view need exceptions.                                  |

## The switch

A new page, `/admin/site`, linked as "Site" in the admin navigation **(call)**:

```text
Site
[x] Opening soon page
    Visitors see only the opening page and the contact form.
    You still see the real site while signed in. To see what visitors
    see, open the site in a private window.

[Save]
```

- Off by default. Saving takes effect on the next request.
- While it is on, every admin page shows "Opening soon page is on", linking to this page **(call)**, because the owner's
  own view of the site looks normal.
- **Storage (call).** One additive migration creates the singleton table `site_settings` (id 1) with this setting. The public languages phase later adds its own column to the same table instead of creating it.
- The setting is read at most once per request, and not for `/media/`, `/healthz` or static files. No row
  means off. If the setting **cannot be read**, visitors get a short `503` "temporarily unavailable" text with `no-store`,
  never a real page, and the error is logged. A failed read must not publish the site. `/admin` keeps working.

## What visitors get while it is on

"Visitor" means any request without a valid admin session.

| Address                                                  | Result                                            |
| -------------------------------------------------------- | ------------------------------------------------- |
| `/`                                                      | Redirects to a language, as today                 |
| `/en`, `/fr`, `/vi`                                      | The opening page, status 200                      |
| `/{language}/contact`                                    | The contact form, with a reduced header           |
| Any other `/{language}/...` page, including `resume.pdf` | `302` to `/{language}`, `no-store`                |
| Unknown addresses                                        | The 404 page, status 404, with the reduced header |
| `/admin`, `/media/...`, `/healthz`, `/robots.txt`        | As today                                          |

- **Every method (call).** The rule covers all HTTP methods, not only `GET`, so a `POST` to `/en/blog` cannot render the
  real page. The contact form's own submission and thank-you page work as today.
- **Reduced header and footer (call).** The name and the language button, without the section links. The footer is
  unchanged: its links lead to other sites or to email.
- **Turning it off** restores everything at once. Turning it on changes no content, publishing state or schedule.

## Search engines

The site may stay closed for weeks, so the page is a normal, indexable home page: status 200, canonical address, and
`hreflang` between languages that have profile text, as today. The title is name and headline; the description is the
status line followed by the headline. A language without profile text stays `noindex`, as today.

`sitemap.xml` lists only the language home pages that have profile text, with `no-store` while the switch is on. A copy cached
before switching on can still list real addresses for up to five minutes. `robots.txt` does not change.

## The page

### Content, in order

1. The owner's display name (`h1`), from the profile in the page language.
2. Status, note and action from the dictionaries; the headline from the profile, in between:

|          | en                                          | fr                                                  | vi                                                     |
| -------- | ------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| Status   | This site opens soon.                       | Ce site ouvre bientôt.                              | Trang web sắp ra mắt.                                  |
| Headline | from the profile                            | from the profile                                    | from the profile                                       |
| Note     | I am still preparing the work to show here. | Je prépare encore les réalisations à présenter ici. | Tôi vẫn đang chuẩn bị các dự án để giới thiệu tại đây. |
| Action   | Get in touch                                | Me contacter                                        | Liên hệ với tôi                                        |

- The action always opens the contact form, never an email link.
- Without profile text in a language, the name falls back to "Portfolio", as elsewhere on the site, and the headline is
  left out. English text is never shown on another language's page.
- The language button from phase 1 sits at the top right. The theme button sits to its left (added at the
  owner's request on 2026-12-23). There is no other navigation or footer; the
  page follows the device or the theme the visitor saved earlier **(call)**.

### Scene

- **Decided by the owner:** one lamp; it hangs from the ceiling at the height and in the shape of option D; the name and
  headline are inside its light; an open door with light on the floor; both lights in sync.
- The lamp stands over the name. Its light is the same colour as the light on the floor.
- All text sits inside the fully open light in en, fr and vi, from 320 to 1920 px wide.
- On small screens the door is below the text, at the right. Scrolling to reach it is acceptable; the text comes first.
- The lamp, light, door and floor are decoration, hidden from screen readers.

### Motion

- One moment, played once per page load: the lamp's light widens while the door swings open and the light spreads across
  the floor. All three share the same start (0.5 s), length (2.6 s) and easing. Nothing loops.
- Text is present and readable from the first frame; it does not animate.
- CSS only. With reduced motion, the finished scene shows at once.
- **(call)** Switching language loads a new page, so the scene plays again.

### Colour

It uses the existing palette, plus one new value: the light-theme floor, `#c6c6c1`. In the light theme the wall is `line`,
the light `surface` and the door `ink`; in the dark theme the wall is `canvas`, the light `line`, and the floor and door
`surface`, with the doorway in `ink`. Text keeps AA contrast on both the wall and the light. No shadows or gradients.

## Contact

The owner chose the form over an email link. A message is saved first, then sent. While `CONTACT_TO` is **not set**, it
shows as "failed" in the admin inbox and can be resent from there later, as today. With `CONTACT_TO` set but Resend not
configured, the app only logs the message and marks it "delivered", so it could never be resent. The launch checklist
therefore says to leave `CONTACT_TO` empty until Resend works. The mailer does not change in this phase **(call)**. The dashboard already counts unread and failed
messages; nobody is alerted, so the owner has to look.

For a public launch, `docs/operations.md` should recommend setting the Turnstile keys, which the form already supports.

## Constraints

- `src/**` stays portable to Workers (`docs/playbook/stack.md`). The migration is generated, never hand-edited.
- The content security policy does not change: no inline script and no outside assets.
- No emoji in the interface.
- `/{language}/contact` and the opening page keep the skip link, visible focus and 44 px targets.

## Documents to update

- `PRODUCT.md`: the opening page and who sees it.
- `DESIGN.md`: the scene as a named exception to "no decorative shapes", limited to this page, and the new floor colour.
- `README.md` and `docs/operations.md`: the switch; a launch checklist (profile text in each language, real
  public email and links, Turnstile keys, `CONTACT_TO` empty until Resend works, private-window check); how to open.
- The cutover runbook in `docs/operations.md`: the push replaces everything on Cloudflare with the home box's data,
  `site_settings` included. So switch the page on **on the home box, before its final backup**, and check it as a
  signed-out visitor before the hostname rule is removed. Step 9 checks `/en/resume.pdf`, which redirects while the switch
  is on, unless signed in.
- `2026-12-22-one-language-design.md` and its plans: the new phase order and who creates `site_settings`.

## Verification

- **Unit:** the setting defaults to off, saves, and answers 503 for visitors when it cannot be read; the address table above, for visitors and for the
  signed-in owner, with `GET`, `HEAD` and `POST`.
- **Pages:** the opening page in three languages, with and without profile text; the reduced header; the sitemap.
- **Copies:** `pull-prod.mjs` and `push-to-cf.mjs` carry the new table.
- **e2e, on both targets:** switch on, check home, a closed page, a sent message reaching the inbox, and the signed-in
  view; switch off and check the site is back. The switch is global, so restore it even when the test fails.
- **Look:** text inside the light at 320, 390, 768, 1024, 1280, 1440 and 1920 px in three languages; light, dark and reduced
  motion; a long name must stay readable, even if it reaches past the light.

## Left to the builder

File layout, names, how the setting reaches pages, and how the lamp's position follows the text.
