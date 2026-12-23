# One Language: Phase Index

Four phases, each with its own plan file, branch and PR. Phases 1, 3 and 4 come from the parent plan `2026-12-22-one-language.md`, which holds their shared contracts and constraints. Their files copy the parent's tasks or split them with an a/b/c suffix without changing their decisions; the parent wins on conflict, with one exception below. Phase 2 has its own spec, `2026-12-22-opening-soon-design.md`, and is not in the parent.

| #   | Phase            | Plan                                                  | Complexity                                                                            | Usable result                                                                           |
| --- | ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Interface        | `2026-12-22-one-language-phase-1-interface.md`        | Low: components, copy and docs                                                        | One headline, one globe language button, one theme button                               |
| 2   | Opening soon     | `2026-12-22-one-language-phase-2-opening-soon.md`     | Medium: migration, one admin switch, one check before public pages, the animated page | The site can launch on its domain before the content exists                             |
| 3   | Country          | `2026-12-22-one-language-phase-3-country.md`          | Medium: selection logic, one endpoint, the saved choice                               | `/` opens in the visitor's country language; only a click is remembered                 |
| 4   | Public languages | `2026-12-22-one-language-phase-4-public-languages.md` | High: admin page, redirects, sitemap, every public page                               | The owner turns French and Vietnamese on or off, and the public site follows everywhere |

**Exception to "the parent wins":** the parent creates the `site_settings` table for the public languages. Phase 2 now creates it, and phase 4 adds a nullable `publicLocales` column instead.

## Where the parent's tasks went

| Parent task            | Phase 1                | Phase 3                          | Phase 4                      |
| ---------------------- | ---------------------- | -------------------------------- | ---------------------------- |
| 1 Database and admin   |                        |                                  | 1, as a new column           |
| 2 Choose the language  |                        | 2a selection, 2b saved choice    | 2c read the owner's setting  |
| 3 Turned-off languages |                        |                                  | 3                            |
| 4 Headline and button  | 4a headline, 4b button | 2b adds the save-on-click script | 4c hide turned-off languages |
| 5 Theme button         | 5                      |                                  |                              |
| 6 Browser proof        | 6a                     | 6b                               | 6c                           |

The parent runs task 1 first. Here it moves to the last phase, because switches that do nothing are not a usable result. Opening soon comes second because the owner wants to launch the domain early; it needs only phase 1's button.

## Order and dependencies

Strictly sequential: each branch starts from `master` after the previous phase merges. Branch names use the system date at creation: `YYYYMMDD-one-language-phase-1-interface`, `-phase-2-opening-soon`, `-phase-3-country`, `-phase-4-public-languages`. The specs and these plans stay on `20261222-portfolio-v5-one-language-design`.

- Phase 1 needs nothing. The middleware still saves every visited language, so the new button is remembered from day one.
- Phase 2 needs phase 1's language button and `Icon`. **The domain can move after this phase**, following the launch notes it adds to `docs/operations.md`. Until phase 3, `/` uses the visitor's browser language.
- Phase 3 needs phase 1's button and its `data-language` attribute.
- Phase 4 needs phase 3's `visitorLocale(request, saved, enabled)` and `LANGUAGE_COOKIE`, phase 2's `site_settings` table and middleware step, and phase 1's button.

You can stop after any phase and the site is complete as it stands.

All phase plans are written before phase 1 ships. **Before executing a phase, verify it against current `master` and rewrite it if stale** (`docs/playbook/workflow.md`, `docs/playbook/plans.md`).
