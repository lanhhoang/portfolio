# Workflow

1. Read the plan, spec and code the request touches before asking anything. Reply with how it works today and what the
   change would touch. Never ask what the repo answers.
2. Ask only what the code cannot answer: 2–3 labelled options with trade-offs and your pick first.
3. Spec in `docs/superpowers/specs/YYYY-MM-DD-<slug>-design.md` → owner approval → its own design PR (e.g. #106) →
   parent plan → `-phases.md` index → one file per phase, simplest to most complex. Each phase is atomic, leaves the
   owner something usable, and ships on its own branch and PR.
4. After the last phase merges, delete that feature's specs and plans in one `chore:`/`refactor:` commit (e.g.
   `ee6dd3c`). Git history and the PRs keep the record.

## Standing requests

The owner's standing requests. Do them without being asked again:

- Before implementing a phase, review the repo state, verify the plan against current code and rewrite it if stale
  ("verify, replan"). See plans.md.
- Use subagents (`planner`, `researcher`, `reviewer`, `scout`, `worker`, `writer`) where they cut context bloat. Give
  each one job; integrate and check what they return.
- Implement in place on the phase branch, without a worktree, unless the owner asks for one.
- After implementing, fix Critical and Important findings, then fix all minors in the same phase ("fix minors").
- Write unplanned phase files one at a time, in order. Never fan them out to a parallel chain (see incidents.md).
- Infra, CI, release and PR formats: copy the sibling repos (`~/Developer/video-downloaders/yourtube`,
  `~/Developer/french/alf`) before inventing anything.

## Working with the owner

- Be brief and answer in English. When asked "what are you working on?", stop and say.
- The owner runs the dev server and the manual smoke tests; you own code and automated tests. Name each manual check
  with its exact URL or command. "Just tell me what to do" means give the steps; don't run them.
- For visual work, show alternatives (e.g. minimal vs. aesthetic) and mock missing content instead of waiting for it.
- Scope: one owner, one admin login (password + TOTP). Public pages in `en`, `fr`, `vi`.
