# SDD ledger — plan: docs/superpowers/plans/2026-12-14-portfolio-v5-phase-4-admin-cms.md
Branch: 20261215-portfolio-v5-phase-4-admin-cms (no worktree, per user). Spec: docs/superpowers/specs/2026-12-14-portfolio-v5-design.md
Pre-flight: plan code was applied end-to-end to scratch /tmp/p4d on master fc04dd7 (pnpm check 0, e2e:docker 30/30); interfaces across tasks consistent there.
Task 4.1: complete (commits 791b414..1b34572, tests: pnpm check → exit 0 —    Duration  2.76s (import 64%, tests 18%, transform 17%, worker 1%) (log: task-4.1-tests.log))
Task 4.2: complete (commits 1b34572..b51c2b6, tests: pnpm check → exit 0 —    Duration  2.77s (import 63%, tests 18%, transform 18%, worker 1%) (log: task-4.2-tests.log))
Task 4.3: complete (commits b51c2b6..1e67c2b, tests: pnpm check → exit 0 —    Duration  2.90s (import 66%, tests 18%, transform 15%, worker 1%) (log: task-4.3-tests.log))
Task 4.4: complete (commits 1e67c2b..63fa06e, tests: pnpm check → exit 0 —    Duration  3.00s (import 66%, tests 19%, transform 14%, worker 1%) (log: task-4.4-tests.log))
Task 4.5: complete (commits 63fa06e..b2f34b7, tests: pnpm check → exit 0 —    Duration  3.08s (import 68%, tests 19%, transform 12%, worker 1%) (log: task-4.5-tests.log))
Task 4.6: complete (commits b2f34b7..74f8132, tests: pnpm check → exit 0 —              at least ~257ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.6-tests.log))
Task 4.7: complete (commits 74f8132..be5e230, tests: pnpm check → exit 0 —              at least ~270ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.7-tests.log))
Task 4.8: complete (commits be5e230..5d7ae69, tests: pnpm check → exit 0 —              at least ~289ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.8-tests.log))
Task 4.9: complete (commits 5d7ae69..75d5ddf, tests: pnpm check → exit 0 —              at least ~320ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.9-tests.log))
Task 4.10: complete (commits 75d5ddf..1be9970, tests: pnpm check → exit 0 —              at least ~338ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.10-tests.log))
Task 4.11: complete (commits 1be9970..dd5fc03, tests: pnpm check → exit 0 —              at least ~380ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.11-tests.log))
Task 4.12: complete (commits dd5fc03..fc0858c, tests: pnpm check → exit 0 —              at least ~387ms faster with isolate: false — reuses workers across files instead of one per file (log: task-4.12-tests.log))
Task 4.12: Ruling: plan expects Vitest 37 files/176 tests, actual 38/177 — the plan count came from scratch /tmp/p4d which lacked test/pages/locale-tabs.test.ts (1 test); no failure — cost if wrong: none
Final: fixed F1 project end date across YYYY-MM forms — "an end date in YYYY-MM form is compared by month against a full start date" RED→GREEN, suite 38/180
Final: fixed F2 failed save keeps tags and remove-cover — "a failed save carries the submitted tag ids and remove-cover choice" (projects, posts) RED→GREEN, suite 38/180
