# Execution and review

- Pick one mode and say which: inline (one context) for short or tightly coupled plans; subagent-driven (fresh
  implementer per task → task review → fix → scoped re-review) for long ones. Either way, end with a whole-branch
  review on the most capable model.
- TDD: the test must fail for the expected reason before you write the code. Put RED output in Evidence.
- Ledger: `.superpowers/sdd/<plan-slug>/progress.md` (gitignored). Each judgement call, including every reviewer
  "declined to judge" item, is `Ruling: <decision> — <why> — <cost if wrong>`. Delete it when the phase ships.
- Don't stop between tasks to ask whether to continue. Stop only for destructive, irreversible or security-sensitive
  actions, a push or merge, or a plan so broken every path is a guess.
- Commit only on a green gate: `pnpm check > tmp/check.log 2>&1 && git commit …`, never `pnpm check; git commit`.
  One commit per task; amend a task's own commit when the fix belongs to it, before the
  owner pushes; after that, add a new commit.
- After any scripted edit (sed, python), re-read the changed lines: a silent no-op still passes the gate.
- Reviewer severity labels are advice; re-grade by what the owner or a visitor gets if it ships.
- After the last task, re-run `pnpm check` and e2e yourself. Don't trust subagent reports.
