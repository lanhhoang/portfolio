# Agent Playbook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `AGENTS.md` and `docs/playbook/` so an agent works in this repo the way the owner works, without per-prompt reminders.

**Architecture:** Docs only. Same skeleton as `/Users/lanh/Developer/video-downloaders/yourtube` and `/Users/lanh/Developer/french/alf` (`AGENTS.md` + `docs/playbook/*.md`), plus a portfolio-specific `stack.md` (the role alf's `courses.md` plays).

**Tech Stack:** Markdown, checked with `pnpm dlx prettier@3 --check` (Biome excludes md).

**Spec:** Short design approved in chat on 2026-12-19 (not committed: this repo deletes specs and plans after the work ships). It goes into the PR body.

## Global Constraints

- Each file stays close to its sibling's length; whole playbook ~250–300 lines. Rules are imperative one-liners with a short why where it isn't obvious.
- Copy sibling wording where the rule is identical; adapt names, commands, ports, and paths to this repo. Never cite a command or path that doesn't exist here — verify each against `package.json`, `scripts/`, `playwright.config.ts`, `compose.yaml`, `astro.config.mjs`.
- Specs and plans live in `docs/superpowers/{specs,plans}/` while in flight and are deleted in a `chore:` commit once shipped. This plan included.
- Branch `20261219-playbook` (already checked out). Commit `docs(playbook): …`. PR title `2026.12.19 - Agent playbook`.
- Don't touch README, `docs/operations.md`, or code. Link to `docs/operations.md` instead of duplicating runbook content.

## Review Focus

1. A command in the playbook that doesn't exist or has the wrong flags (e.g. Playwright bare arg vs `-g`). Check: every backticked `pnpm …`/`scripts/…` resolves.
2. A rule copied from alf that conflicts with this repo (committed specs, `master` vs `main`, ports). Check: compare default branch with `git remote show origin`, ports with configs.
3. Contradiction between files (e.g. workflow says worktree, execution says in place). Check: final read-through of all files in one pass.
4. Incident entries that leak secrets or private content (TOTP secrets, admin hashes, profile data). Check: grep for hashes/keys.
5. Prettier drift in tables/lists. Check: prettier `--check` on every new file.

---

### Task 1: Core playbook files

**Files:**
- Create: `AGENTS.md`, `docs/playbook/{workflow,plans,execution,testing,environment,shipping}.md`

Contents (one line per rule; read the sibling file of the same name first and mirror its sections):

- `AGENTS.md`: one-line summary (Portfolio v5: Astro 7 SSR + Svelte 5 + Tailwind 4, Drizzle/libsql, Node 24, pnpm); "read the playbook file for your step" list incl. `stack.md`, `incidents.md`; Hard rules: gate exit code, never push/merge without go-ahead, never stop/`down` the owner's `portfolio` container, never hand-edit `drizzle/`, specs/plans deleted after ship.
- `workflow.md`: lifecycle brainstorm → design PR → parent plan → `-phases.md` + `-phase-N-slug.md` → per phase verify/replan → implement → fix minors → owner pushes → PR. Standing requests: verify against code and replan before each phase; use subagents (planner, researcher, reviewer, scout, worker, writer) to reduce context; implement in place, no worktree; fix all minors in the same phase; write phase plans one at a time (no parallel writer chains); follow yourtube/alf before inventing infra; owner runs dev server and manual smoke tests; give manual steps when asked; reply in English.
- `plans.md`: split parent simplest→most complex, each phase atomic with usable result, parent kept as is; verify in `/tmp/pN-verify` scratch worktree; commit revision before code; grep `e2e/` when removing UI; let Biome format snippets; prettier-check plan docs; test counts are estimates.
- `execution.md`: ledger `.superpowers/sdd/<plan-slug>/progress.md` with `Ruling: <decision> — <why> — <cost if wrong>` (also for reviewer "declined to judge"); TDD RED evidence; don't stop between tasks; re-run gate yourself; `pnpm check && git commit`; BSD sed single line only, `python3 -I` for multi-line, re-read file after; one commit per task.
- `testing.md`: `pnpm check > tmp/check.log 2>&1; echo EXIT=$?`, never pipe to tail; Vitest in `test/**`, `createTestDb()`; `pnpm e2e:docker`, filter with `-g <title>`; Docker stopped = failure; `workers: 1` reason; `test/db/schema.test.ts` lists every table; `migrate.test.ts` 5 s timeout under load; `astro check` scans `tmp/` → `.txt` scratch; CI jobs mirrored.
- `environment.md`: macOS 13 Intel, no Playwright Chromium, never installed Chrome; `pnpm dlx prettier@3` not `npx`; `pnpm dev` doesn't migrate (`node scripts/migrate.mjs` or the script name in package.json); live container on 4321, audit servers on 4322; curl POSTs need `-H 'Sec-Fetch-Site: same-origin'`; check npm release dates via `time[<version>]`, not `time.modified`; TS pinned ~6.0.
- `shipping.md`: branch `YYYYMMDD-slug` from default branch; commits `type(scope): summary`, docs separate; PR title from system `date +%Y.%m.%d`; body `## Summary` / `## Evidence` / `## Merge Danger` (+ Departures from the plan), name what's unverified; owner pushes, then create PR via GitHub MCP; delete specs/plans after ship; releases follow yourtube format (`YYYY.MM.DD - vX.Y.Z`).

- [ ] **Step 1:** Read the sibling files and the repo files each rule cites; write the seven files.
- [ ] **Step 2:** Verify: `pnpm dlx prettier@3 --check AGENTS.md docs/playbook/*.md` → exit 0; every cited script exists (`node -e` over `package.json` scripts + `ls scripts/`).
- [ ] **Step 3:** Commit `docs(playbook): add agent playbook`.

### Task 2: stack.md and incidents.md

**Files:**
- Create: `docs/playbook/stack.md`, `docs/playbook/incidents.md`
- Modify: `AGENTS.md` (only if Task 1 list needs the links fixed)

- `stack.md`: CSP hashes computed in `astro.config.mjs` (`sha256-${string}` JSDoc type; `insertScriptHash` from layout has no effect); `checkOrigin` — don't add a custom origin check; env schema in `astro.config.mjs` + every var in compose as `${X:-}`; Drizzle: `pnpm db:generate --name <change>`, timestamp prefix, `sql\`exists (select …)\``; SQLite `LIKE` ASCII-only case folding; portability: no `node:*`/`process` in `src/**` outside `src/lib/server/node/**` (Cloudflare Workers later); i18n `en/fr/vi` dictionaries, missing key fails typecheck; `DESIGN.md` ↔ `src/styles/global.css` kept in step by test; PRODUCT.md/DESIGN.md for UI work (impeccable).
- `incidents.md`: newest first, `## YYYY-MM-DD: title` + What happened / Why / Rules, ending with "How to add a lesson". Entries: committed after failing `pnpm check` (amended); BSD sed silently skipped compose env entries; parallel phase-writer chain stalled; invented GHCR/self-hosted CI instead of following siblings; misread npm `time.modified` → wrong "latest" TS/Svelte; Playwright bare arg filtered by path; scripted login 403 (Sec-Fetch-Site); smoke spec asserted removed testid. Dates from session/ledger files.

- [ ] **Step 1:** Write both files; date incidents from `/Users/lanh/Developer/dotfiles/configs/pi/sessions/--Users-lanh-Developer-portfolio--/` filenames.
- [ ] **Step 2:** Verify: prettier check → exit 0; grep new files for `\$argon|otpauth|secret=` → none; one read-through of all nine files for contradictions (Review Focus 3).
- [ ] **Step 3:** Commit `docs(playbook): add stack rules and incidents`.
- [ ] **Step 4:** Tell the owner the branch is ready to push; after push, open PR `2026.12.19 - Agent playbook` with the approved design in `## Summary`. Delete this plan in a `chore:` commit before or after merge per owner.
