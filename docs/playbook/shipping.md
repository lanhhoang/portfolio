# Shipping

## Git and PRs

- Branch `YYYYMMDD-<kebab-slug>` from `master`, e.g. `20261219-admin-totp-phase-2-login`. One phase = one branch = one
  PR. Start from a clean tree (`git status --short`).
- Commits: `type(scope): summary`, one per task. Docs and plans in their own commits, separate from code.
- PR title `YYYY.MM.DD - Short Description` from `date +%Y.%m.%d`, naming the outcome, e.g.
  `2026.12.19 - Admin TOTP: phase 2 (the code at login)`. Read a merged PR first
  (`gh pr list --state merged -L 10`).
- PR body: `## Summary` (diff sketch, text sketch of the UI, or call tree), `## Evidence` (real output, exact counts),
  `## Merge Danger` (one-way or two-way door; blast radius), plus `## Departures from the plan` when the plan changed.
  Name what was not verified (manual smoke tests, e2e, live container).
- The owner pushes. After "I pushed the branch", create the PR with the GitHub MCP (or `gh`).
- Dependabot PRs that fail CI: fix on a new branch from `master`; don't push to Dependabot's branch.

## Releases

- Follow yourtube's format. Read the previous release first (`gh release view v4.0.0`). Annotated tag `vX.Y.Z` on the
  release commit; release title `YYYY.MM.DD - vX.Y.Z`. Body: `## Highlights` → `## Breaking Changes` (only if any) →
  `## What's Changed` (PR titles verbatim) → `**Full Changelog**` link. CI on `master` must be green before tagging.

## Dependency audit

- A high advisory fails CI's `pnpm audit --prod --audit-level high`. Fix with an upgrade or an `overrides:` entry in
  `pnpm-workspace.yaml`; never use the `pnpm` field of `package.json` (`pnpm.overrides`); pnpm 11+ ignores it. Name any ignore in Merge Danger.

## Docs upkeep

- In the phase that changes behaviour, update `README.md` ("What works today", the Configuration table),
  `.env.example`, `compose.yaml` and `docs/operations.md`. Document only what works.
- Every new env var the app reads (`src/**`): the `env.schema` in `astro.config.mjs`, `.env.example`, the README table, and a `${X:-}` entry in
  `compose.yaml` (compose passes only what it names).
- Keep `PRODUCT.md` and `DESIGN.md` current; the design tests hold `DESIGN.md` to `src/styles/global.css`.
- Delete shipped specs and plans (see workflow.md). Durable lessons go in `docs/playbook/` (see incidents.md).
