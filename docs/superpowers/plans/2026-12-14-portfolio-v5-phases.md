# Portfolio v5: Phase Index

The parent plan `2026-12-14-portfolio-v5.md` holds the shared contracts (schema, module signatures, actions tree, env, review focus). Each phase below has its own plan file, branch and PR. Phase files implement the parent's contracts exactly; the parent wins on conflict. Edit both together.

| #   | Phase            | Plan                                                  | Usable result                                                                                                                        |
| --- | ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Scaffold and CI  | `2026-12-14-portfolio-v5-phase-1-scaffold.md`         | `pnpm check`/`e2e` green; `/healthz`, `/` → `/en`, placeholder `/:locale`; Docker image boots; CI workflow                           |
| 2   | Data layer       | `2026-12-14-portfolio-v5-phase-2-data-layer.md`       | Schema + migrations applied on start; storage; publishing rules; slug/markdown/upload pipelines; public queries                      |
| 3   | Admin auth       | `2026-12-14-portfolio-v5-phase-3-admin-auth.md`       | Owner logs in/out; admin pages and admin actions guarded; throttling; security headers                                               |
| 4   | Admin CMS        | `2026-12-14-portfolio-v5-phase-4-admin-cms.md`        | Owner manages profile, experience, skills, résumé, tags, projects, posts (translate, schedule, publish), uploads, preview, dashboard |
| 5   | Design direction | `2026-12-14-portfolio-v5-phase-5-design-direction.md` | `PRODUCT.md`, `DESIGN.md`, tokens, type, public layout (nav, theme, language switcher), dictionaries, home page                      |
| 6   | Public site      | `2026-12-14-portfolio-v5-phase-6-public-site.md`      | Work, Journal, About, Résumé pages; search/tags; missing-translation notices; SEO, sitemap, robots, JSON-LD                          |
| 7   | Contact          | `2026-12-14-portfolio-v5-phase-7-contact.md`          | Contact form with rate limit, honeypot, optional Turnstile; Resend notify; admin inbox with retry                                    |
| 8   | LAN release      | `2026-12-14-portfolio-v5-phase-8-lan-release.md`      | Backups + restore, operations runbook, polish/audit pass, release-boundary checklist on the box                                      |

## Order and dependencies

Strictly sequential: each branch starts from `master` after the previous phase merges. Branch names use the system date at creation: `YYYYMMDD-v5-scaffold` (Phase 1 actually uses `20261215-portfolio-v5-phase-1-scaffold`), `-v5-data-layer`, `-v5-admin-auth`, `-v5-admin-cms`, `-v5-design-direction`, `-v5-public-site`, `-v5-contact`, `-v5-lan-release`. This planning change stays on `20261214-portfolio-v5-planning`.

- Phase 2 needs Phase 1's toolchain, middleware and `/healthz`.
- Phase 3 needs Phase 2's `Db`, `createTestDb`, `crypto.ts` and the `admin_sessions`/`login_attempts` tables.
- Phase 4 needs Phase 3's guard, `requireAdmin`, `parseForm`, `AdminLayout` and the e2e login fixture; and Phase 2's publishing, slug, markdown, upload and storage modules.
- Phase 5 needs Phase 2's public queries (home page) and real content entered through Phase 4's admin to judge the design.
- Phase 6 needs Phase 5's layout, dictionaries and components.
- Phase 7 needs Phase 5's layout and dictionaries (public form) and Phase 4's admin shell (inbox).
- Phase 8 needs everything.

Every phase plan was written on 2026-12-14 before any app code existed. **Before executing a phase, reverify it against current `master`** (the owner's flow: brainstorming "verify if it's ready to implement, otherwise replan"), because earlier phases may land with different details.

Later, not planned: TOTP (before any public launch), Cloudflare Workers move, VPS fallback (spec §11).
