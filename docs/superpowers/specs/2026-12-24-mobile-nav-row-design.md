# Phone header: two tidy rows

Size: a small change. One branch, one PR, on top of `20261223-portfolio-v5-header-controls`.

## Why

On phones the header takes three lines (152px): the name, four links, then Contact alone with the language and theme
buttons. The owner finds this ugly. Visitors are mostly recruiters who decide in seconds, so the links stay visible.

## What changes

```text
Phone     Lanh Hoang              EN  ☾
          Work Journal About Résumé Contact

768px+    Lanh Hoang    Work Journal About Résumé Contact  EN  ☾
```

- **Below 768px:** the name and both buttons share the first row; the five links are spread across the second, at 16px.
- **From 768px:** everything is on one row, with links at today's 17px. Today that starts at 1024px.
- **French:** "Réalisations" is too long for one row, so the site says "Projets" everywhere:

| Where                        | Now                                                 | New                                            |
| ---------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Nav link, Work page title    | Réalisations                                        | Projets                                        |
| Home heading                 | Réalisations choisies                               | Projets choisis                                |
| Home link, project back link | Toutes les réalisations                             | Tous les projets                               |
| Opening page note            | Je prépare encore les réalisations à présenter ici. | Je prépare encore les projets à présenter ici. |

## Other French and Vietnamese words

Every public page was checked at 320, 360 and 390px in all three languages, with sample content.

- **French:** one more problem. The home heading "Réalisations choisies" pushes its link to a second line at all three
  widths. The new words fit on one row at 360 and 390px.
- **Vietnamese:** nothing to change at 360 or 390px.
- **At 320px only:** a few home headings still put their link on a second line. Accepted.
- Text the owner writes in the admin (titles, headline, tags) was not checked.

## Stays the same

The 44px tap targets, the current-page underline, the language and theme buttons, the opening soon layout, no sideways
scroll at 320px. At 320px French links may still wrap to an extra line, and English and Vietnamese are tight.

## Approaches

1. **Two tidy rows (chosen by the owner).** Everything visible, no extra tap or script; needed a shorter French word.
2. One row with a "Menu" button. Cleanest look, but hides Work and Résumé behind a tap.
3. A bar fixed to the bottom. Easy to reach, but feels like an app and always covers content.

## Calls made while writing this

- From 640 to 767px the links sit at the left with normal gaps, because spreading five short words that wide looks loose.
- A long owner name wraps inside its own space, so it never pushes the buttons to another row.
- Keyboard and screen-reader order stays name, links, language, theme at every width, matching the wide layout.
- `/fr/projects` and every other address stay the same.
