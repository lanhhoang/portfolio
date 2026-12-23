# Incidents

Past mistakes and the rules they produced, newest first.

## 2026-12-23: Forms are refused on a plain-HTTP LAN address

**What happened.** The runbook said every browser sends `Sec-Fetch-Site`, so a LAN IP works. Chromium omits it on
`http://<LAN IP>`; Astro then compares `Origin` with `http://localhost:<port>` and answers 403. e2e runs on `127.0.0.1`,
where browsers do send it, so nothing failed.

**Rules.** A test on `127.0.0.1` proves nothing about a plain-HTTP LAN address: probe the container's own IP. Changing
what the origin check trusts (`security.allowedDomains`) is the owner's decision.

## 2026-12-18: A commit went in while `pnpm check` was failing

**What happened.** `pnpm check` and `git commit` were chained without stopping on failure. The commit landed with a
format error; it was fixed and amended before anything was pushed.

**Rules.** Commit only after a green gate: `pnpm check > tmp/check.log 2>&1 && git commit …`, or read `EXIT=` first.
See execution.md.

## 2026-12-18: BSD `sed` skipped the compose env entries; the gate still passed

**What happened.** Adding five `environment:` entries to `compose.yaml` with `sed` failed on this host. Nothing checks
compose entries, so the first gate run passed with them missing. A Python replace added them.

**Rules.**

- Multi-line edits: the edit tool or `python3 -I`, never BSD `sed`.
- Re-read the changed lines after any scripted edit. A green gate doesn't prove the edit happened.

## 2026-12-18: A plan kept an e2e assertion on removed UI

**What happened.** `e2e/smoke.spec.ts` asserted a placeholder's `data-testid`. The plan replaced that page but didn't
list the spec, so e2e failed after the change.

**Rules.** When a plan removes or renames UI, grep `e2e/` and `test/` for its text and test ids, and put the edits in
the plan. See plans.md.

## 2026-12-15: Scripted form POSTs returned 403

**What happened.** Login and contact POSTs from `curl` got 403 and looked like a broken form. Astro's `checkOrigin`
rejects POSTs without `Sec-Fetch-Site: same-origin`; browsers send it over HTTPS and on localhost only (see 2026-12-23).

**Rules.** Add `-H 'Sec-Fetch-Site: same-origin'` to scripted POSTs. Don't add a custom origin check
(`docs/operations.md`, Troubleshooting).

## 2026-12-15: A Playwright filter matched no tests

**What happened.** `pnpm e2e:docker healthz` ran nothing: a bare Playwright argument is a file-path regex.

**Rules.** Filter by title with `-g` (`pnpm e2e:docker -g healthz`). See testing.md.

## 2026-12-15: "Latest" versions read from `time.modified`

**What happened.** Choosing TypeScript and Svelte versions, npm's `time.modified` was read as a release date, so the
pick was wrong. The owner asked why not the second-latest. TS 7 also breaks `@astrojs/check`.

**Rules.** Read per-version dates from `npm view <pkg> time --json`. Keep TypeScript on `~6.0`. See environment.md.

## 2026-12-15: A parallel chain of phase writers stalled

**What happened.** Phases 3–8 of the v5 plan were handed to a parallel chain of writer subagents. It stalled with no
output; the owner asked to write the remaining phases one by one.

**Rules.** Write phase plans sequentially, one per subagent or turn, and check each before the next. See workflow.md.

## 2026-12-15: Invented CI and image hosting instead of copying the siblings

**What happened.** For CI, the options offered were GHCR publishing and a self-hosted runner. The owner answered "None
of these options. Refer to yourtube and alf."

**Rules.** For CI, Docker, e2e, release and PR formats, read `~/Developer/video-downloaders/yourtube` and
`~/Developer/french/alf` first and follow them. Offer something new only with a reason the siblings don't cover.

## How to add a lesson

- New incidents go at the top of the list above, newest first. Heading: `## YYYY-MM-DD: short title`.
- Each incident has What happened (or Why) and Rules (imperative bullets).
- Put the durable rule in the matching topic file in `docs/playbook/` too. When a newer rule replaces an older one,
  amend it and say so.
- Keep each file short; split it when it outgrows one topic. One-off feature details belong in the spec or plan.
- Never paste secrets, hashes, TOTP secrets or private profile content into an incident.
