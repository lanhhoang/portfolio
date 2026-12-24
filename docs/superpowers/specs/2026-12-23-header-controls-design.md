# Header controls: theme button and language code

Size: a small change. One branch, one PR.

## Why

The theme button is in the footer on normal pages and at the top on the opening soon page. The owner wants one
consistent place: the nav bar, right after the language button. The owner also does not want the globe icon.

## What changes

```text
Normal     Lanh Hoang    Work Journal About Résumé Contact  EN  ☾
Reduced    Lanh Hoang                                       EN  ☾
Opening                                                     EN  ☾
```

- The theme button leaves the footer. Every public page shows it once, right after the language button: the full
  header, the reduced header (contact page while opening soon is on) and the opening soon page.
- The language button shows only the current code: EN, FR or VI. No globe, box or flag.
- The language and theme buttons stay together on Contact's line at every width. With one public language, the theme
  button follows Contact directly.
- The theme button is in the text colour, like the code. The footer's grey and the grey-to-ink hover go away.

## Stays the same

The sun, moon and monitor icons; the system/light/dark cycle; the saved choice; the language order, link, hover
underline, tooltip and screen-reader text; the muted language code when a page has no other language.

## Constraints

- Both buttons are at least 44 × 44px.
- The theme button stays hidden until its script runs, but its space is reserved, so the nav never shifts.
- No sideways scroll at 320px in `en`, `fr` or `vi`.

## Approaches

Placement:

1. **Extend the existing header layout (chosen).** Smallest change; keeps the rule that the buttons wrap with Contact.
2. A second button in the header, keeping the footer one. Rejected: two places is the problem being fixed.
3. A shared controls component. Rejected: too much for two adjacent buttons.

Language button:

1. **Code only (chosen by the owner).** Clearest label, least room, fits the text-led design; looks less like a button.
2. Code in a square outline. Looks more like a button, but adds a box around a control.
3. Flag and code. Adds bright colours, needs a UK or US choice, and a flag names a country, not a language.

## Calls made while writing this

- The two buttons sit side by side with no extra gap: their 44px boxes already space them.
- Where the buttons sit at the right edge, the theme icon itself lines up with the page's right margin, not its
  invisible 44px box.
- The globe drawing is deleted from `Icon.astro`, since nothing else uses it.
