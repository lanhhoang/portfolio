# Plans

- Files: `docs/superpowers/plans/YYYY-MM-DD-<slug>.md` (parent), `...-phases.md` (index), `...-phase-N-<slug>.md`
  (one per phase). Splitting: simplest → most complex, each phase atomic with a usable result; keep the parent as is.
- Phase files copy the parent's tasks, or split a task with an a/b/c suffix without changing its decisions. The parent
  wins on conflict; edit parent and phase in one commit.
- Before implementing, check every path, function, test helper, test id, count and expected string against current
  code. Verify in a scratch worktree (`git fetch`, `git worktree add --detach /tmp/pN-verify origin/master`, then
  `git worktree remove --force /tmp/pN-verify`), never over the working tree.
- Removing or renaming UI? Grep `e2e/` and `test/` for its text and `data-testid` and add those edits to the plan.
- Test counts in plans are estimates; record the real ones in Evidence.
- Prove risky library claims against the pinned version with a throwaway script, not memory (e.g. drizzle's `exists()`
  output, see stack.md).
- Code snippets in plans are a sketch: let `pnpm format` decide line width.
- Commit the rewrite before any code: `docs: update <phase> plan with pre-implementation revision notes`, with a
  revision-notes block at the top of the phase file.
- Plan docs are not Biome-checked; check them with `pnpm dlx prettier@3 --check <file>` (not `npx`, see
  environment.md).
