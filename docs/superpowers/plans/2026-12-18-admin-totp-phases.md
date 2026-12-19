# Admin TOTP: Phase Index

The parent plan `2026-12-18-admin-totp.md` holds the shared contracts (module signatures, table, env, review focus, copy). Each phase below has its own plan file, branch and PR. Phase files implement the parent's contracts exactly; the parent wins on conflict. Edit both together.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-totp-design.md`

| #   | Phase                    | Plan                                     | Parent tasks                          | Usable result                                                                                                                                            |
| --- | ------------------------ | ---------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Secret and enrollment    | `2026-12-18-admin-totp-phase-1-setup.md` | 1, 4 (script, test, Scripts row only) | `pnpm admin:totp` prints a secret, `otpauth://` URI and terminal QR; the owner enrolls an authenticator app. Login is unchanged.                         |
| 2   | Enforce the code at login | `2026-12-18-admin-totp-phase-2-login.md` | 2, 3, 4 (step 5 docs and config)      | Admin login requires email, password and a current, unused 6-digit code; unset or malformed `ADMIN_TOTP_SECRET` refuses login; runbook and config updated. |

## Why two phases

- Phase 1 adds pure functions and a CLI script. No request path, schema or login change, so it cannot lock the owner out. It lets the owner enroll before enforcement lands.
- Phase 2 holds everything that changes behaviour: the migration, the login check, the e2e fixture and the operations docs. Splitting reuse protection (parent Task 2) into its own phase was rejected: login without it would accept a code twice, which the spec lists as an anti-goal.

## Order and dependencies

Strictly sequential. Phase 2 branches from `master` after Phase 1 merges.

- Phase 2 needs Phase 1's `src/lib/server/auth/totp.ts` (`parseTotpSecret`, `matchTotpStep`, `totpCode`, `totpStep`, `encodeBase32`) and `pnpm admin:totp`.

Branch names use the system date at creation: `YYYYMMDD-admin-totp-phase-1-setup`, `YYYYMMDD-admin-totp-phase-2-login`.

**Before executing a phase, reverify it against current `master`.** After TOTP, the next design is the Cloudflare Workers move (adapter, D1, R2, Cloudflare Access on `/admin*`, `lanhhoang.dev` cutover from Vercel).
