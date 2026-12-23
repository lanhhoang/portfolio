# AGENTS.md

portfolio: Lanh Hoang's personal site and admin CMS (v5). Astro 7 SSR (Node adapter, standalone) with Svelte 5 islands and Tailwind 4, Drizzle on libsql SQLite, Node 26, pnpm. One Docker container on the LAN today; Cloudflare Workers later.

Read the playbook file that matches your step before you start it:

- `docs/playbook/workflow.md`: starting any task; how to work with the owner.
- `docs/playbook/plans.md`: writing or revising a plan.
- `docs/playbook/execution.md`: implementing a plan, subagents, review rounds.
- `docs/playbook/testing.md`: running checks, writing unit and e2e tests.
- `docs/playbook/environment.md`: this macOS host, Docker, pnpm and tool surprises.
- `docs/playbook/shipping.md`: branches, commits, PRs, releases, docs upkeep.
- `docs/playbook/stack.md`: Astro, CSP, Drizzle, i18n, design-token and portability rules.
- `docs/playbook/incidents.md`: past mistakes; how to add a lesson.

Hard rules:

- Gate: `pnpm check` must pass; read the real exit code. Before a PR, also run e2e: `pnpm e2e:docker` on this macOS host, `pnpm e2e` on Linux. Docker stopped is a failure to fix, never a skip.
- Never run e2e in the installed Google Chrome; e2e runs in Playwright's own Chromium only.
- Never stop, recreate or `docker compose down` the owner's live `portfolio` container (port 4321). Use another port (4322) for your own servers.
- Never hand-edit `drizzle/`; generate migrations with `pnpm db:generate --name <change>`.
- Base branch is `master`. Never push, merge or open a PR without the owner's go-ahead.
- Product and design context: `PRODUCT.md`, `DESIGN.md`. Runbook: `docs/operations.md`. Specs and plans: `docs/superpowers/`, deleted once the work ships.
- Learned something durable? Follow "How to add a lesson" in `docs/playbook/incidents.md`.
