# Cloudflare Deploy: Phase Index

The parent plan `2026-12-19-cloudflare-deploy.md` holds the shared contracts (Db, Platform, module resolution,
storage, Cloudflare config, scripts, deploy workflow, snapshots), the open questions and the task list. Each phase below
has its own plan file, branch and PR. Phase files copy the parent's tasks or split them with an a/b/c suffix without
changing their decisions; the parent wins on conflict. Edit both in one commit.

| #   | Phase                 | Plan                                              | Usable result                                                                             |
| --- | --------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Platform seam         | `2026-12-19-cloudflare-deploy-phase-1-seam.md`    | Same Node site; `Db` and storage behind `#platform`; ready for a second target            |
| 2   | Cloudflare target     | `2026-12-19-cloudflare-deploy-phase-2-target.md`  | `pnpm build:cf` / `preview:cf` run the site in local workerd; CI e2e on both targets      |
| 3   | Production and deploy | `2026-12-19-cloudflare-deploy-phase-3-deploy.md`  | Site live on `*.workers.dev`; CPU numbers; every merge deploys; break-glass `deploy:cf`   |
| 4   | Pull production       | `2026-12-19-cloudflare-deploy-phase-4-pull.md`    | Nightly off-Cloudflare snapshots usable as backup and staging data                        |
| 5   | Cutover and fallback  | `2026-12-19-cloudflare-deploy-phase-5-cutover.md` | Production hostname on Cloudflare; repeatable fail-back; tested tunnel fallback; runbooks |

## Order and dependencies

Strictly sequential: each branch starts from `master` after the previous phase merges. Branch names use the system date
at creation: `YYYYMMDD-cf-seam`, `-cf-target`, `-cf-deploy`, `-cf-pull`, `-cf-cutover`. The spec and this planning
work stay on `20261219-portfolio-v5-cloudflare-release`.

- Phase 2 needs phase 1's `Db` type, `Platform` contract, `#platform` import and `contentTypeOf`.
- Phase 3 needs phase 2's Cloudflare build, `cloudflare.config.ts`, `scripts/migrate-d1.mjs --local` (extended to
  `--remote`) and the workerd e2e job in Quality (deploy waits for a green Quality run).
- Phase 4 needs phase 3's production D1 and R2 to pull from, and phase 2's proof that drizzle's D1 migrator writes the
  same `__drizzle_migrations` rows as libsql.
- Phase 5 needs phase 4's `pull-prod` to verify a push, and phase 3's deploy workflow to attach the custom domain by
  merge.

Owner-in-the-loop steps (Cloudflare account, secrets, GitHub environment, DNS, tunnel) are in phases 3 and 5 only.
Phases 1 and 2 need no Cloudflare account.

Every phase plan is written before the earlier phases ship. **Before executing a phase, verify it against current
`master` and rewrite it if stale** (workflow.md standing request; plans.md revision-notes rule).
