# One Language: Phase Index

The parent plan `2026-12-22-one-language.md` holds the shared contracts, constraints and task list. Each phase below has its own plan file, branch and PR. Phase files copy the parent's tasks or split them with an a/b/c suffix without changing their decisions; the parent wins on conflict. Edit both in one commit.

| #   | Phase            | Plan                                                  | Complexity                                                         | Usable result                                                                           |
| --- | ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| 1   | Interface        | `2026-12-22-one-language-phase-1-interface.md`        | Low: components, copy and docs                                     | One headline, one globe language button, one theme button                               |
| 2   | Country          | `2026-12-22-one-language-phase-2-country.md`          | Medium: selection logic, one endpoint, the saved choice            | `/` opens in the visitor's country language; only a click is remembered                 |
| 3   | Public languages | `2026-12-22-one-language-phase-3-public-languages.md` | High: migration, admin page, redirects, sitemap, every public page | The owner turns French and Vietnamese on or off, and the public site follows everywhere |

## Where the parent's tasks went

| Parent task            | Phase 1                | Phase 2                          | Phase 3                      |
| ---------------------- | ---------------------- | -------------------------------- | ---------------------------- |
| 1 Database and admin   |                        |                                  | 1                            |
| 2 Choose the language  |                        | 2a selection, 2b saved choice    | 2c read the owner's setting  |
| 3 Turned-off languages |                        |                                  | 3                            |
| 4 Headline and button  | 4a headline, 4b button | 2b adds the save-on-click script | 4c hide turned-off languages |
| 5 Theme button         | 5                      |                                  |                              |
| 6 Browser proof        | 6a                     | 6b                               | 6c                           |

The parent runs task 1 first. Here it moves to the last phase, because switches that do nothing are not a usable result.

## Order and dependencies

Strictly sequential: each branch starts from `master` after the previous phase merges. Branch names use the system date at creation: `YYYYMMDD-one-language-phase-1-interface`, `-phase-2-country`, `-phase-3-public-languages`. The spec and these plans stay on `20261222-portfolio-v5-one-language-design`.

- Phase 1 needs nothing. The middleware still saves every visited language, so the new button is remembered from day one.
- Phase 2 needs phase 1's button and its `data-language` attribute.
- Phase 3 needs phase 2's `visitorLocale(request, saved, enabled)` and `LANGUAGE_COOKIE`, and phase 1's button.

You can stop after any phase and the site is complete as it stands.

All three phase plans are written before phase 1 ships. **Before executing a phase, verify it against current `master` and rewrite it if stale** (`docs/playbook/workflow.md`, `docs/playbook/plans.md`).
