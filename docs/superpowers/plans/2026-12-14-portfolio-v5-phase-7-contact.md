# Portfolio v5 Phase 7: Contact Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a visitor write to the owner from `/:locale/contact` without the owner ever losing a message, and give the owner an inbox to read, archive, retry and delete them.

**Usable result:** `/en/contact`, `/fr/contact` and `/vi/contact` show a localized form (name, email, subject, message, a hidden honeypot, and the Cloudflare Turnstile widget when both keys are set). A valid post is saved as a `contact_messages` row first, then emailed to `CONTACT_TO` through Resend (or logged by the console mailer when `RESEND_API_KEY` or `MAIL_FROM` is unset); the visitor is redirected to `?sent=1`. Invalid input re-renders the form with localized errors and the typed values. Three messages per hour per address are accepted, the fourth gets a localized error. A failed email leaves the message `failed` with a short safe error. `/admin/messages` lists messages (filters inbox, unread, read, archived, failed; a "Delivery failed" badge) and `/admin/messages/[id]` shows one (opening marks it read; archive, restore, retry delivery, delete with confirmation). The dashboard's unread and failed-delivery tiles link to the filtered inbox.

**Architecture:** Plain modules take their dependencies as arguments: `mailer.ts` (`resendMailer` over an injected `fetch`, `consoleMailer`), `turnstile.ts` (`verifyTurnstile` over an injected `fetch`), `content/contact.ts` (`submitContact`, `retryDelivery`, rate limit), `content/contact-form.ts` (honeypot, validation with the visitor's dictionary, Turnstile, then `submitContact`) and `content/admin/messages.ts` (inbox reads and writes). Astro glue stays thin: one public action `contact.send` and three guarded admin actions built with Phase 4's `adminForm`, `getMailer()` and `contactSettings()` in the composition root, two admin pages and one public page. CSRF is Astro's built-in `checkOrigin`; the client address is `context.clientAddress` (parent fact 20), never a header.

**Tech Stack:** Astro 7.5 (Actions, `astro:env`, `security.csp`), Drizzle + libsql, `astro/zod`, Tailwind 4, Resend HTTP API via `fetch`, Cloudflare Turnstile, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-14-portfolio-v5-design.md` (contact, inbox, privacy, CSP)

**Phase index:** `docs/superpowers/plans/2026-12-14-portfolio-v5-phases.md`

**Parent plan:** `docs/superpowers/plans/2026-12-14-portfolio-v5.md`. It holds the shared contracts this phase implements (Environment rows for Resend/Turnstile, **Contact**, **Composition root** `getMailer`, the `server` actions tree entries `admin.messages` and `contact`). The parent wins on conflict; edit both in one commit. Differences are listed under "Parent plan changes needed".

**Branch:** `YYYYMMDD-portfolio-v5-phase-7-contact` (`date +%Y%m%d` at creation; in use: `20261218-portfolio-v5-phase-7-contact`), from `master` after Phase 6 (`-portfolio-v5-phase-6-public-site`, PR #102) merged. One phase, one PR.

**Depends on (earlier phases, by contract name):**

- Phase 1: `astro.config.mjs` (`env.schema`, `security`), `compose.yaml` (`environment:` passthrough), `.env.example`, `scripts/image-smoke.sh`, `playwright.config.ts`, `vitest.config.ts`.
- Phase 2: `Db`, schema table `contactMessages` and `READ_STATES`, `getDb()`, `siteUrl()` in `src/lib/server/context.ts`, `hashIp`, `createTestDb()`, `scripts/migrate.mjs`.
- Phase 3: `parseForm`, `FormResult`, `requireAdmin`, the middleware's `admin.*` guard (public `contact.send` stays allowed; Phase 3's guard test already asserts it), `AdminLayout.astro`, `e2e/fixtures.ts` (`login`, `sql`, `resetAuthState`), `src/actions/index.ts` tree.
- Phase 4: `adminForm` (`src/actions/admin/_form.ts`), `src/lib/admin/form-state.ts` (`formErrors`, `wasOk`), `src/lib/admin/ui.ts` (`inputClass`, `buttonClass`, `primaryClass`), components `PageHeader`, `FormMessage`, `DeleteConfirm`, `TextField`, `TextArea`; the dashboard page `src/pages/admin/index.astro` with `data-testid="unread-messages"` and `data-testid="failed-deliveries"` tiles (they already count from `contact_messages`).
- Phase 5: `PublicLayout.astro`, `routes.contact`, `ownerFrom`, `dictionary(locale)` and the three dictionary files, Phase 5's config-level `security.csp.scriptDirective.hashes`.
- Phase 6: `SeoHead.astro`, `getProfile` (already in `public.ts`), the `.prose-body` styles.

## Global Constraints

- Every phase starts from `master` after the previous phase merged, on branch `$(date +%Y%m%d)-v5-<phase-slug>`. Reverify paths against `master` before starting; earlier phases may have drifted from this plan.
- **Portability rule (spec §3).** Files under `src/` use only Web-standard APIs (`fetch`, `Request`/`Response`, `crypto.subtle`, `crypto.getRandomValues`, `URL`, `TextEncoder`, `File`/`Blob`). Node built-ins (`node:fs`, `node:path`, `process`, `Buffer`) are allowed only in `src/lib/server/node/**`, `scripts/**`, `test/**`, `e2e/**` and config files. Biome enforces this with `noNodejsModules` + `noProcessGlobal` on `src/**` minus `src/lib/server/node/**`.
- **No `db.transaction`.** D1 has no interactive transactions. Multi-statement writes that must be atomic use `db.batch([...])`.
- **No silent English fallback** under `/fr` or `/vi` (spec §6). Every public query takes an explicit `locale`.
- **One public predicate.** Every public read of projects and posts goes through `publicWhere(table, now)` from `src/lib/server/content/publishing.ts`. No hand-written `state = 'published'` anywhere else.
- **Markdown rendered at save time only.** Public requests never import `src/lib/content/markdown.ts`.
- **Dependency injection over globals.** Domain modules export functions taking `db: Db` (and `now: Date` where time matters). Only `src/lib/server/context.ts` constructs the db, storage and mailer from `astro:env/server`. Tests never import `astro:*` modules except through `experimental_AstroContainer` component renders.
- **Admin actions are guarded twice**: middleware rejects any action whose name starts with `admin.` without a valid session (Astro runs form actions on any page path, `/en?_action=admin.x`, and exposes `/_actions/<name>` RPC), and every admin handler calls `requireAdmin(context)` first.
- Admin UI is English only; public UI strings come from typed dictionaries (`en` is the source; missing `fr`/`vi` keys fail `astro check`).
- `pnpm check` passes after every task (read the real exit code). Before handing a phase back: `pnpm e2e` on Linux/CI or `pnpm e2e:docker` on the macOS host. Never run Playwright against installed Chrome on the macOS host.
- One commit per task, `type(scope): summary`; plan/docs changes in their own commit. No push, PR or merge without the owner. PR title `YYYY.MM.DD - Short Description`, body Summary / Evidence / Merge Danger.
- Plan files are checked with `npx --yes prettier@3 --check <file>`.

Phase 7 additions:

- **The message body never leaves the database except in the owner's email and the admin detail page.** It is not logged, not put in `lastError`, not sent to Turnstile, not in a URL.
- **The client address is `context.clientAddress`.** No `X-Forwarded-For` parsing anywhere (parent fact 20). The address is stored only as `hashIp(ip)`.
- **No custom origin check.** The contact form is protected by Astro's `checkOrigin` like every other form; tests and `curl` POSTs send `Sec-Fetch-Site: same-origin`.
- **Secrets stay server-side.** `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` are never rendered into a page; only `TURNSTILE_SITE_KEY` is (it is public by design).

## Review Focus

Copied from the parent (number kept); the named test exists verbatim in Task 7.2.

5. **Contact message lost on email failure.** A failing mailer leaves the row `failed` with a safe error and retry can deliver it. Phase 7 test `"failed delivery keeps the message and retry delivers it"`.

Phase-local items, each pinned to a test:

- **L1. Spam controls hold.** A filled honeypot saves nothing and looks like success; the fourth message from one address within an hour is refused; with Turnstile on a missing or failing token saves nothing, with it off Cloudflare is never called. Tests `"a filled honeypot answers success and saves nothing"`, `"the fourth message in an hour gets the localized rate-limit error"`, `"Turnstile on: a failing or missing token is rejected with a localized error and nothing is saved"`, `"Turnstile off: no token needed and Cloudflare is not called"` (Task 7.3).
- **L2. Mail secrets and bodies stay out of logs.** `consoleMailer` logs recipient and subject only; delivery failures log the safe error only. Tests `"consoleMailer logs the recipient and subject and never the body"` (7.1), `"the message body never reaches logs or lastError"` (7.2).
- **L3. Turnstile works under the CSP.** The built server's `content-security-policy` allows `https://challenges.cloudflare.com` for scripts and frames. Test `"the contact page content security policy allows Turnstile"` (Task 7.7) and the config unit test in Task 7.1.

## File map (this phase)

| File                                                                                                         | Responsibility                                                        | Task |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | ---- |
| `astro.config.mjs`                                                                                           | Five env fields; CSP `resources` + `directives` for Turnstile         | 7.1  |
| `.env.example`, `compose.yaml`                                                                               | Document and pass through the five variables                          | 7.1  |
| `src/lib/server/mailer.ts`, `test/contact/mailer.test.ts`                                                    | `Mailer`, `resendMailer`, `consoleMailer`                             | 7.1  |
| `src/lib/server/turnstile.ts`, `test/contact/turnstile.test.ts`                                              | `verifyTurnstile`, constants                                          | 7.1  |
| `test/contact/csp-config.test.ts`                                                                            | CSP config allows Turnstile; no `allowedDomains`                      | 7.1  |
| `src/lib/server/content/contact.ts`, `test/contact/contact.test.ts`                                          | `submitContact`, `retryDelivery`, `CONTACT_MAX_PER_HOUR`, `safeError` | 7.2  |
| `src/lib/server/context.ts`                                                                                  | `getMailer()`, `contactSettings()`                                    | 7.3  |
| `src/lib/i18n/dictionaries/{en,fr,vi}.ts`                                                                    | `contact` group                                                       | 7.3  |
| `src/lib/server/content/contact-form.ts`, `test/contact/contact-form.test.ts`                                | `handleContactForm`, schema, honeypot, Turnstile, limits              | 7.3  |
| `src/actions/contact.ts`, `src/actions/index.ts`, `src/pages/[locale]/contact.astro`                         | `contact.send`, public page                                           | 7.4  |
| `src/lib/server/content/admin/messages.ts`, `src/actions/admin/messages.ts`, `test/admin/messages.test.ts`   | Inbox reads/writes, guarded actions                                   | 7.5  |
| `src/pages/admin/messages/index.astro`, `src/pages/admin/messages/[id].astro`, `src/pages/admin/index.astro` | Inbox list, message page, dashboard links                             | 7.6  |
| `playwright.config.ts`, `e2e/contact.spec.ts`                                                                | `CONTACT_TO` for the e2e server; visitor and owner flows; CSP check   | 7.7  |
| `README.md`                                                                                                  | Contact setup                                                         | 7.8  |

## Builder calls made in this plan

- **Turnstile and the CSP: a static allow in `astro.config.mjs`.** Verified (below): `security.csp: { scriptDirective: { resources: ["'self'", "https://challenges.cloudflare.com"], hashes: [...] }, directives: ["frame-src https://challenges.cloudflare.com"] }` puts both entries in every page's header. A per-page `Astro.csp.insertScriptResource` would also work but needs the page to opt in and replaces the default `'self'` on first call; the static allow is one config line, easy to test, and costs nothing when no widget is on the page (no page loads that origin). The price is that the allowance is also in the header of pages that never use Turnstile; the owner accepts that. `'self'` is listed explicitly in `resources`. Phase 5's `hashes` entry stays alongside.
- **Console mailer when unconfigured.** `getMailer()` returns `resendMailer` only when both `RESEND_API_KEY` and `MAIL_FROM` are non-empty (compose passes unset variables as empty strings). Otherwise `consoleMailer` logs `mail to <to>: <subject>` and delivery counts as delivered. The owner is told in the README that this means no email.
- **`CONTACT_TO` unset** → the row is saved and marked `failed` with `CONTACT_TO is not set` (parent contract); the owner finds it in the inbox with the failed badge.
- **Insert first, deliver second.** `submitContact` inserts the row as `pending`, then `deliver` flips it to `delivered` or `failed`. The visitor sees success either way, because the message is safe; only a rate limit or a validation error is shown as an error.
- **Rate limit counts every row for the address in the last hour, delivered or not,** and the honeypot and validation failures create no rows, so they do not count. The count-then-insert is not atomic: a burst of parallel posts from one address can get a few past the limit. That is accepted for a single-process LAN site (D1 has no interactive transactions anyway).
- **Locale comes from a hidden `locale` field**, checked with `isLocale`, not from `context.params` (form actions run on whichever page path received the POST; the field removes the dependency). A bad value falls back to `en`.
- **`mailto:` replies.** The email sets `reply_to` to the visitor's address. The visitor's `name` and `subject` are collapsed to one line before they enter the email subject or header-like line, so a visitor cannot inject headers or fake lines.
- **Honeypot** is a text input `website` in an `aria-hidden` wrapper moved off-screen with `sr-only`-style classes and `tabindex="-1"` `autocomplete="off"`. A non-empty value returns `{ ok: true }` before validation, so a bot cannot tell it was caught.
- **Form has `novalidate`.** The browser's own validation messages are in the browser's language, not the page's; the server returns localized messages and keeps the values. The inputs still carry `type`, `maxlength` and `autocomplete`.
- **Admin inbox.** Filters are links `?filter=inbox|unread|read|archived|failed` (default `inbox` = unread + read). "Archive" and "Move to inbox" are the only read-state buttons; there is no "mark unread" because opening the page marks it read again. Delete uses Phase 4's `DeleteConfirm` (a `<details>` with a confirming form), so there is no extra confirmation checkbox field.
- **Retry on an already delivered message** is a no-op that reports `delivered` (parent `retryDelivery`); the page only shows the Retry button while the message is not delivered.
- **Dashboard.** Phase 4's `loadDashboard` already counts unread messages and non-archived failed deliveries from `contact_messages`. This phase does not add a second counter; it points the two tiles at `/admin/messages?filter=unread` and `?filter=failed` and pins the numbers in the e2e test.

## Checked (spike, 2026-12-15, `/tmp/v5spike/p7`)

The mailer, Turnstile, contact, contact-form and admin-messages modules and their Vitest files below come from a stopped spike attempt in `/tmp/v5spike/p7` (the spike ran against a trimmed schema and a stub context), with the custom origin check dropped and `allowTurnstile` replaced by the static CSP config. Re-run in this session:

- **CSP.** `astro build` with `security.csp: { scriptDirective: { resources: ["'self'", "https://challenges.cloudflare.com"], hashes: [...] }, directives: ["frame-src https://challenges.cloudflare.com"] }` and the built server answered `/en/contact` with `content-security-policy: frame-src https://challenges.cloudflare.com; script-src 'self' https://challenges.cloudflare.com 'sha256-…' …; style-src …`. The `hashes` entry and Astro's own page hashes sit in the same `script-src`. A per-page `insertScriptResource("'self'")` plus the config resources duplicated the entries but still worked; the plan uses config only.
- The Turnstile `<div class="cf-turnstile" data-sitekey>` and `<script is:inline src="https://challenges.cloudflare.com/turnstile/v0/api.js">` rendered when both keys were set (`grep -c cf-turnstile` → 1).
- **Not run here:** Cloudflare's real widget and Resend's real API (no keys); both are covered by fake-`fetch` tests. The first execution with real keys is an owner check in Task 7.8. `pnpm check` and Docker e2e on the real repo are Task 7.8's gates.

---

## Phase 7: Contact

### Task 7.1: Environment, mailer, Turnstile verification and the CSP allowance

**Files:**

- Create: `src/lib/server/mailer.ts`, `src/lib/server/turnstile.ts`, `test/contact/mailer.test.ts`, `test/contact/turnstile.test.ts`, `test/contact/csp-config.test.ts`
- Modify: `astro.config.mjs`, `.env.example`, `compose.yaml`

**Interfaces:**

- Consumes: nothing from earlier phases except Phase 1's config files.
- Produces (parent **Contact**, exactly): `interface MailMessage { to; subject; text; replyTo? }`, `interface Mailer { send(m): Promise<void> }`, `resendMailer(apiKey, from, fetchImpl?)`, `consoleMailer()`, `verifyTurnstile(secret, token, ip, fetchImpl?)`. Extras: `RESEND_ENDPOINT`, `MAIL_TIMEOUT_MS`, `TURNSTILE_VERIFY_URL`, `TURNSTILE_SCRIPT_URL`, `TURNSTILE_FIELD`, `TURNSTILE_ORIGIN`. Parent **Environment** rows `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (all `string | undefined` from `astro:env/server`).

- [ ] **Step 1: Write the failing tests.**

`test/contact/mailer.test.ts`:

<!-- prettier-ignore -->
```ts
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  consoleMailer,
  MAIL_TIMEOUT_MS,
  RESEND_ENDPOINT,
  resendMailer,
} from "../../src/lib/server/mailer";

type Call = { url: string; init: RequestInit };

function fakeFetch(response: Response | Error) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (response instanceof Error) throw response;
    return response;
  }) as typeof fetch;
  return { impl, calls };
}

afterEach(() => vi.restoreAllMocks());

describe("resendMailer", () => {
  test("posts the message to Resend with bearer auth, JSON body and a 10 second timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { impl, calls } = fakeFetch(new Response('{"id":"abc"}', { status: 200 }));
    await resendMailer("re_test_key", "Portfolio <portfolio@example.com>", impl).send({
      to: "owner@example.com",
      subject: "[Portfolio] Hello",
      text: "Body text",
      replyTo: "visitor@example.com",
    });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(RESEND_ENDPOINT);
    expect(RESEND_ENDPOINT).toBe("https://api.resend.com/emails");
    expect(call?.init.method).toBe("POST");
    expect(call?.init.headers).toEqual({
      Authorization: "Bearer re_test_key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(call?.init.body))).toEqual({
      from: "Portfolio <portfolio@example.com>",
      to: ["owner@example.com"],
      subject: "[Portfolio] Hello",
      text: "Body text",
      reply_to: "visitor@example.com",
    });
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(MAIL_TIMEOUT_MS);
    expect(MAIL_TIMEOUT_MS).toBe(10_000);
  });

  test("omits reply_to when the message has none", async () => {
    const { impl, calls } = fakeFetch(new Response("{}", { status: 200 }));
    await resendMailer("k", "f@example.com", impl).send({
      to: "o@example.com",
      subject: "s",
      text: "t",
    });
    expect(JSON.parse(String(calls[0]?.init.body))).not.toHaveProperty("reply_to");
  });

  test("throws with the status and Resend's message when the API rejects the mail", async () => {
    const { impl } = fakeFetch(
      new Response(
        '{"statusCode":422,"name":"validation_error","message":"Invalid `from` field."}',
        { status: 422 },
      ),
    );
    await expect(
      resendMailer("k", "bad", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow("Resend responded 422: Invalid `from` field.");
  });

  test("throws on a non-JSON error body with the status only", async () => {
    const { impl } = fakeFetch(new Response("Bad gateway", { status: 502 }));
    await expect(
      resendMailer("k", "f", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow(/^Resend responded 502$/);
  });

  test("passes network errors through", async () => {
    const { impl } = fakeFetch(new TypeError("fetch failed"));
    await expect(
      resendMailer("k", "f", impl).send({ to: "o@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow("fetch failed");
  });
});

describe("consoleMailer", () => {
  test("logs the recipient and subject and never the body", async () => {
    const lines: string[] = [];
    const capture = (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    };
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation(capture);
    }
    await consoleMailer().send({
      to: "owner@example.com",
      subject: "[Portfolio] Hello",
      text: "SECRET-BODY-TEXT",
      replyTo: "visitor@example.com",
    });
    expect(lines).toEqual(["mail to owner@example.com: [Portfolio] Hello"]);
    expect(lines.join("\n")).not.toContain("SECRET-BODY-TEXT");
  });
});
```

`test/contact/turnstile.test.ts`:

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import { TURNSTILE_VERIFY_URL, verifyTurnstile } from "../../src/lib/server/turnstile";

function fakeFetch(result: Response | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (result instanceof Error) throw result;
    return result;
  }) as typeof fetch;
  return { impl, calls };
}

describe("verifyTurnstile", () => {
  test("posts secret, token and ip to siteverify and accepts success", async () => {
    const { impl, calls } = fakeFetch(Response.json({ success: true }));
    expect(await verifyTurnstile("secret-1", "token-1", "203.0.113.9", impl)).toBe(true);
    expect(calls[0]?.url).toBe(TURNSTILE_VERIFY_URL);
    expect(TURNSTILE_VERIFY_URL).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(calls[0]?.init.method).toBe("POST");
    const body = calls[0]?.init.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({
      secret: "secret-1",
      response: "token-1",
      remoteip: "203.0.113.9",
    });
  });

  test("rejects a failed verification, an HTTP error and a network error", async () => {
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(Response.json({ success: false })).impl),
    ).toBe(false);
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(new Response("x", { status: 500 })).impl),
    ).toBe(false);
    expect(
      await verifyTurnstile("s", "t", "ip", fakeFetch(new TypeError("fetch failed")).impl),
    ).toBe(false);
  });

  test("rejects an empty token without calling Cloudflare", async () => {
    const { impl, calls } = fakeFetch(Response.json({ success: true }));
    expect(await verifyTurnstile("s", "", "ip", impl)).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
```

`test/contact/csp-config.test.ts`:

<!-- prettier-ignore -->
```ts
import { expect, test } from "vitest";
import config from "../../astro.config.mjs";

const TURNSTILE = "https://challenges.cloudflare.com";

test("the content security policy allows Turnstile scripts and frames and keeps 'self'", () => {
  const csp = config.security?.csp;
  if (!csp || typeof csp === "boolean") throw new Error("security.csp must be an object");
  expect(csp.scriptDirective?.resources).toEqual(expect.arrayContaining(["'self'", TURNSTILE]));
  expect(csp.directives).toContain(`frame-src ${TURNSTILE}`);
});

test("the server never trusts X-Forwarded-* headers", () => {
  expect(config.security?.allowedDomains).toBeUndefined();
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact
```

Expected: FAIL. `mailer.test.ts` and `turnstile.test.ts` with `Failed to resolve import "../../src/lib/server/mailer"` (and `turnstile`); `csp-config.test.ts` with `AssertionError` on `scriptDirective.resources` (the config has no `resources` yet).

- [ ] **Step 3: Implement the mailer.**

`src/lib/server/mailer.ts`:

<!-- prettier-ignore -->
```ts
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

/** `send` resolves when the provider accepted the message and throws otherwise. */
export interface Mailer {
  send(m: MailMessage): Promise<void>;
}

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const MAIL_TIMEOUT_MS = 10_000;

export function resendMailer(
  apiKey: string,
  from: string,
  fetchImpl: typeof fetch = fetch,
): Mailer {
  return {
    async send(m) {
      const response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [m.to],
          subject: m.subject,
          text: m.text,
          ...(m.replyTo ? { reply_to: m.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`Resend responded ${response.status}${await resendReason(response)}`);
      }
    },
  };
}

/** Resend error bodies look like {"statusCode":422,"name":"validation_error","message":"…"}. */
async function resendReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body.message === "string" ? `: ${body.message.slice(0, 120)}` : "";
  } catch {
    return "";
  }
}

/** Used when Resend is not configured: logs who and what, never the body. */
export function consoleMailer(): Mailer {
  return {
    async send(m) {
      console.info(`mail to ${m.to}: ${m.subject}`);
    },
  };
}
```

- [ ] **Step 4: Implement Turnstile verification.**

`src/lib/server/turnstile.ts`:

<!-- prettier-ignore -->
```ts
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
export const TURNSTILE_VERIFY_URL = `${TURNSTILE_ORIGIN}/turnstile/v0/siteverify`;
export const TURNSTILE_SCRIPT_URL = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js`;
/** Field name the Turnstile widget adds to the form. */
export const TURNSTILE_FIELD = "cf-turnstile-response";
export const TURNSTILE_TIMEOUT_MS = 10_000;

/** True only when Cloudflare answers `success: true`. Network errors and timeouts count as failure. */
export async function verifyTurnstile(
  secret: string,
  token: string,
  ip: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: unknown };
    return result.success === true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 5: Config, `.env.example`, compose.**

In `astro.config.mjs` add five fields to `env.schema` next to the admin ones:

<!-- prettier-ignore -->
```js
      RESEND_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      MAIL_FROM: envField.string({ context: "server", access: "secret", optional: true }),
      CONTACT_TO: envField.string({ context: "server", access: "secret", optional: true }),
      TURNSTILE_SITE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      TURNSTILE_SECRET_KEY: envField.string({ context: "server", access: "secret", optional: true }),
```

and extend the `security.csp` object Phase 5 made (keep its `hashes` entry and everything else in `security`; if `scriptDirective` or `directives` already exist, merge into them):

<!-- prettier-ignore -->
```js
    csp: {
      scriptDirective: {
        // `resources` replaces Astro's default 'self', so it is listed first. `hashes` is Phase 5's theme-script hash.
        resources: ["'self'", "https://challenges.cloudflare.com"],
        hashes: [themeHash],
      },
      directives: ["frame-src https://challenges.cloudflare.com"],
    },
```

`.env.example` (append, keep the file's comment style):

<!-- prettier-ignore -->
```sh
# Contact form. Without RESEND_API_KEY and MAIL_FROM messages are saved and logged, not emailed.
# RESEND_API_KEY=re_xxxxxxxx
# MAIL_FROM=Portfolio <portfolio@your-verified-domain.example>
# CONTACT_TO=you@example.com
# Turnstile is on only when both keys are set (Cloudflare dashboard → Turnstile).
# TURNSTILE_SITE_KEY=
# TURNSTILE_SECRET_KEY=
```

Separate the appended `.env.example` block from the admin block with one blank line, like the file's other sections.

`compose.yaml`: append `, CONTACT_TO, RESEND_API_KEY, MAIL_FROM, TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY` to the variable list in the `# Setup:` header comment (the parentheses are a list of variables to set, and an optional one is still worth naming). Then, in the service's `environment:` block next to the admin variables (an unset variable becomes an empty string, which the app treats as unset):

<!-- prettier-ignore -->
```yaml
      RESEND_API_KEY: ${RESEND_API_KEY:-}
      MAIL_FROM: ${MAIL_FROM:-}
      CONTACT_TO: ${CONTACT_TO:-}
      TURNSTILE_SITE_KEY: ${TURNSTILE_SITE_KEY:-}
      TURNSTILE_SECRET_KEY: ${TURNSTILE_SECRET_KEY:-}
```

- [ ] **Step 6: Run to verify GREEN, then the gate.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact && pnpm format && pnpm check; echo EXIT=$?
```

Expected: `Tests  11 passed (11)` for `test/contact` (mailer 6, Turnstile 3, CSP config 2), `EXIT=0`.

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add astro.config.mjs .env.example compose.yaml src/lib/server/mailer.ts src/lib/server/turnstile.ts test/contact
git commit -m "feat(contact): mailer, Turnstile verification, env variables and CSP allowance"
```

---

### Task 7.2: Contact submission, rate limit and retry (Review Focus 5)

**Files:**

- Create: `src/lib/server/content/contact.ts`, `test/contact/contact.test.ts`

**Interfaces:**

- Consumes: `Db`, `contactMessages` (Phase 2), `Mailer` (Task 7.1), `createTestDb` (Phase 2).
- Produces (parent **Contact**, exactly): `CONTACT_MAX_PER_HOUR = 3`, `submitContact(deps: { db; mailer; to: string | null; now }, input: { name; email; subject; body; locale; ipHash })` → `{ ok: true; id } | { ok: false; reason: "rate-limited" }`, `retryDelivery(deps, id)` → `"delivered" | "failed"`. Extras: `ContactDeps`, `ContactInput`, `safeError(error)`.

- [ ] **Step 1: Write the failing tests.**

`test/contact/contact.test.ts`:

<!-- prettier-ignore -->
```ts
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CONTACT_MAX_PER_HOUR,
  type ContactInput,
  retryDelivery,
  submitContact,
} from "../../src/lib/server/content/contact";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");
const BODY = "Hello, I would like to talk about a role. SECRET-BODY-TEXT";

afterEach(() => vi.restoreAllMocks());

function input(overrides: Partial<ContactInput> = {}): ContactInput {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    subject: "A role",
    body: BODY,
    locale: "fr",
    ipHash: "hash-a",
    ...overrides,
  };
}

/** Records sends; fails while `failing` is true. */
function fakeMailer() {
  const sent: MailMessage[] = [];
  const state = { failing: false };
  const mailer: Mailer = {
    async send(m) {
      if (state.failing) throw new TypeError("fetch failed");
      sent.push(m);
    },
  };
  return { mailer, sent, state };
}

async function row(db: Awaited<ReturnType<typeof createTestDb>>, id: number) {
  const [r] = await db.select().from(contactMessages).where(eq(contactMessages.id, id));
  return r;
}

describe("submitContact", () => {
  test("saves the message and notifies the owner", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const result = await submitContact({ db, mailer, to: "owner@example.com", now: NOW }, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(await row(db, result.id)).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@example.com",
      subject: "A role",
      body: BODY,
      locale: "fr",
      ipHash: "hash-a",
      readState: "unread",
      deliveryState: "delivered",
      deliveredAt: NOW,
      lastError: null,
      createdAt: NOW,
    });
    expect(sent).toEqual([
      {
        to: "owner@example.com",
        subject: "[Portfolio] A role",
        text: `From: Ada Lovelace <ada@example.com>\nLocale: fr\n\n${BODY}`,
        replyTo: "ada@example.com",
      },
    ]);
  });

  test("failed delivery keeps the message and retry delivers it", async () => {
    const db = await createTestDb();
    const { mailer, sent, state } = fakeMailer();
    const deps = { db, mailer, to: "owner@example.com", now: NOW };
    state.failing = true;

    const result = await submitContact(deps, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const failed = await row(db, result.id);
    expect(failed).toMatchObject({ body: BODY, deliveryState: "failed", deliveredAt: null });
    expect(failed?.lastError).toMatch(/^TypeError: fetch failed/);
    expect(failed?.lastError?.length).toBeLessThanOrEqual(200);

    state.failing = false;
    const later = new Date(NOW.getTime() + 60_000);
    expect(await retryDelivery({ ...deps, now: later }, result.id)).toBe("delivered");
    expect(await row(db, result.id)).toMatchObject({
      deliveryState: "delivered",
      deliveredAt: later,
      lastError: null,
    });
    expect(sent).toHaveLength(1);
  });

  test("line breaks in the name and subject are collapsed in the notification", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    await submitContact(
      { db, mailer, to: "o@example.com", now: NOW },
      input({ name: "Ada\r\nBcc: x@example.com", subject: "Hi\nthere" }),
    );
    expect(sent[0]?.subject).toBe("[Portfolio] Hi there");
    expect(sent[0]?.text.startsWith("From: Ada Bcc: x@example.com <ada@example.com>\n")).toBe(true);
  });

  test("lastError is capped at 200 characters", async () => {
    const db = await createTestDb();
    const mailer: Mailer = {
      async send() {
        throw new Error("x".repeat(500));
      },
    };
    const result = await submitContact({ db, mailer, to: "o@example.com", now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    const r = await row(db, result.id);
    expect(r?.lastError).toBe(`Error: ${"x".repeat(193)}`);
    expect(r?.lastError).toHaveLength(200);
  });

  test("a missing CONTACT_TO fails delivery without calling the mailer", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const result = await submitContact({ db, mailer, to: null, now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await row(db, result.id)).toMatchObject({
      deliveryState: "failed",
      lastError: "CONTACT_TO is not set",
    });
    expect(sent).toHaveLength(0);
  });

  test(`allows ${CONTACT_MAX_PER_HOUR} messages per hour per ip hash, then rate limits`, async () => {
    const db = await createTestDb();
    const { mailer } = fakeMailer();
    const at = (ms: number) => ({
      db,
      mailer,
      to: "o@example.com",
      now: new Date(NOW.getTime() + ms),
    });
    expect(CONTACT_MAX_PER_HOUR).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect((await submitContact(at(i * 1000), input())).ok).toBe(true);
    }
    expect(await submitContact(at(5000), input())).toEqual({ ok: false, reason: "rate-limited" });
    expect(await db.select().from(contactMessages)).toHaveLength(3);
    // another network is not affected
    expect((await submitContact(at(5000), input({ ipHash: "hash-b" }))).ok).toBe(true);
    // the first message leaves the window one hour after it was sent
    expect((await submitContact(at(60 * 60 * 1000 + 1), input())).ok).toBe(true);
  });

  test("rate limit counts failed deliveries too", async () => {
    const db = await createTestDb();
    const { mailer, state } = fakeMailer();
    state.failing = true;
    const deps = { db, mailer, to: "o@example.com", now: NOW };
    for (let i = 0; i < 3; i++) await submitContact(deps, input());
    expect(await submitContact(deps, input())).toEqual({ ok: false, reason: "rate-limited" });
  });

  test("the message body never reaches logs or lastError", async () => {
    const db = await createTestDb();
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const mailer: Mailer = {
      async send() {
        throw new Error("Resend responded 422: Invalid `from` field.");
      },
    };
    const result = await submitContact({ db, mailer, to: "o@example.com", now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    const r = await row(db, result.id);
    expect(r?.lastError).toBe("Error: Resend responded 422: Invalid `from` field.");
    expect(lines).toEqual([
      `contact message ${result.id}: delivery failed: Error: Resend responded 422: Invalid \`from\` field.`,
    ]);
    expect(lines.join("\n")).not.toContain("SECRET-BODY-TEXT");
  });
});

describe("retryDelivery", () => {
  test("does not send a delivered message twice", async () => {
    const db = await createTestDb();
    const { mailer, sent } = fakeMailer();
    const deps = { db, mailer, to: "o@example.com", now: NOW };
    const result = await submitContact(deps, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await retryDelivery(deps, result.id)).toBe("delivered");
    expect(sent).toHaveLength(1);
  });

  test("a retry that fails again stays failed with the new error", async () => {
    const db = await createTestDb();
    const { mailer, state } = fakeMailer();
    state.failing = true;
    const result = await submitContact({ db, mailer, to: null, now: NOW }, input());
    if (!result.ok) throw new Error("expected ok");
    expect(await retryDelivery({ db, mailer, to: "o@example.com", now: NOW }, result.id)).toBe(
      "failed",
    );
    expect((await row(db, result.id))?.lastError).toMatch(/^TypeError: fetch failed/);
  });

  test("throws for an unknown id", async () => {
    const db = await createTestDb();
    const { mailer } = fakeMailer();
    await expect(retryDelivery({ db, mailer, to: "o@example.com", now: NOW }, 999)).rejects.toThrow(
      "contact message 999 not found",
    );
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact/contact.test.ts
```

Expected: FAIL with `Failed to resolve import "../../src/lib/server/content/contact"`.

- [ ] **Step 3: Implement.**

`src/lib/server/content/contact.ts`:

<!-- prettier-ignore -->
```ts
import { and, count, eq, gt } from "drizzle-orm";
import type { Locale } from "../../i18n/locales";
import type { Db } from "../db/client";
import { contactMessages } from "../db/schema";
import type { Mailer } from "../mailer";

export const CONTACT_MAX_PER_HOUR = 3;
const HOUR_MS = 60 * 60 * 1000;
const ERROR_MAX = 200;

export interface ContactDeps {
  db: Db;
  mailer: Mailer;
  to: string | null;
  now: Date;
}

export interface ContactInput {
  name: string;
  email: string;
  subject: string;
  body: string;
  locale: Locale;
  ipHash: string;
}

type MessageRow = typeof contactMessages.$inferSelect;

/** Saves first, notifies second: a failing mailer never loses the message. */
export async function submitContact(
  deps: ContactDeps,
  input: ContactInput,
): Promise<{ ok: true; id: number } | { ok: false; reason: "rate-limited" }> {
  const since = new Date(deps.now.getTime() - HOUR_MS);
  const [recent] = await deps.db
    .select({ n: count() })
    .from(contactMessages)
    .where(and(eq(contactMessages.ipHash, input.ipHash), gt(contactMessages.createdAt, since)));
  if ((recent?.n ?? 0) >= CONTACT_MAX_PER_HOUR) return { ok: false, reason: "rate-limited" };

  const [row] = await deps.db
    .insert(contactMessages)
    .values({ ...input, createdAt: deps.now })
    .returning();
  if (!row) throw new Error("contact message insert returned no row");
  await deliver(deps, row);
  return { ok: true, id: row.id };
}

/** Sends a pending or failed message again. A delivered message is not sent twice. Throws when the id is unknown. */
export async function retryDelivery(
  deps: ContactDeps,
  id: number,
): Promise<"delivered" | "failed"> {
  const [row] = await deps.db.select().from(contactMessages).where(eq(contactMessages.id, id));
  if (!row) throw new Error(`contact message ${id} not found`);
  if (row.deliveryState === "delivered") return "delivered";
  return deliver(deps, row);
}

async function deliver(deps: ContactDeps, row: MessageRow): Promise<"delivered" | "failed"> {
  if (!deps.to) return markFailed(deps.db, row.id, "CONTACT_TO is not set");
  try {
    await deps.mailer.send({
      to: deps.to,
      subject: `[Portfolio] ${oneLine(row.subject)}`,
      text: `From: ${oneLine(row.name)} <${row.email}>\nLocale: ${row.locale}\n\n${row.body}`,
      replyTo: row.email,
    });
  } catch (error) {
    return markFailed(deps.db, row.id, safeError(error));
  }
  await deps.db
    .update(contactMessages)
    .set({ deliveryState: "delivered", deliveredAt: deps.now, lastError: null })
    .where(eq(contactMessages.id, row.id));
  return "delivered";
}

async function markFailed(db: Db, id: number, lastError: string): Promise<"failed"> {
  console.warn(`contact message ${id}: delivery failed: ${lastError}`);
  await db
    .update(contactMessages)
    .set({ deliveryState: "failed", lastError })
    .where(eq(contactMessages.id, id));
  return "failed";
}

/** Header-bound fields never carry line breaks into the email. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Error class and message only, capped; never the mail body. */
export function safeError(error: unknown): string {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : `Unknown error: ${String(error)}`;
  return text.slice(0, ERROR_MAX);
}
```

- [ ] **Step 4: Run to verify GREEN, then the gate.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact/contact.test.ts && pnpm format && pnpm check; echo EXIT=$?
```

Expected: `Tests  11 passed (11)` for the file, `EXIT=0`.

- [ ] **Step 5: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/contact.ts test/contact/contact.test.ts
git commit -m "feat(contact): save messages first, notify second, rate limit and retry"
```

---

### Task 7.3: Composition root, dictionary keys and the contact form logic

**Files:**

- Create: `src/lib/server/content/contact-form.ts`, `test/contact/contact-form.test.ts`
- Modify: `src/lib/server/context.ts`, `src/lib/i18n/dictionaries/en.ts`, `fr.ts`, `vi.ts`

**Interfaces:**

- Consumes: `submitContact` (7.2), `verifyTurnstile`, `TURNSTILE_FIELD` (7.1), `parseForm`, `FormResult` (Phase 3), `hashIp` (Phase 2), `dictionary`, `Dictionary` (Phase 5), `createTestDb`.
- Produces: parent `getMailer(): Mailer` in `context.ts`; `contactSettings(): { to: string | null; turnstile: { siteKey; secretKey } | null }`; dictionary group `contact` in all three languages; `handleContactForm(deps, fd, locale): Promise<FormResult>`, `contactFormSchema(d)`, `HONEYPOT_FIELD = "website"`, `CONTACT_FIELDS`, `CONTACT_LIMITS`, `type ContactFormDeps`.

- [ ] **Step 1: Add the dictionary group.** Add this group inside each dictionary object (after the last existing group, before `} as const;` in `en.ts`, before `};` in `fr.ts` and `vi.ts`). `en.ts`:

<!-- prettier-ignore -->
```ts
  contact: {
    title: "Contact",
    description: "Send me a message about a role, a project or something you read here.",
    heading: "Get in touch",
    intro: "I read every message and usually reply within a few days.",
    name: "Name",
    email: "Email",
    subject: "Subject",
    message: "Message",
    honeypot: "Leave this field empty",
    send: "Send message",
    sentTitle: "Message sent",
    sentBody: "Thank you. Your message has reached me and I will reply by email.",
    errors: {
      required: "This field is required.",
      email: "Enter a valid email address.",
      tooLong: "This is too long.",
      rateLimited: "Too many messages from your network. Please try again in an hour.",
      turnstile: "The anti-spam check failed. Please try again.",
      generic: "Something went wrong. Please try again.",
    },
  },
```

`fr.ts`:

<!-- prettier-ignore -->
```ts
  contact: {
    title: "Contact",
    description: "Écrivez-moi à propos d’un poste, d’un projet ou d’un article lu ici.",
    heading: "Me contacter",
    intro: "Je lis chaque message et réponds en général sous quelques jours.",
    name: "Nom",
    email: "E-mail",
    subject: "Objet",
    message: "Message",
    honeypot: "Laissez ce champ vide",
    send: "Envoyer le message",
    sentTitle: "Message envoyé",
    sentBody: "Merci. Votre message m’est bien parvenu et je répondrai par e-mail.",
    errors: {
      required: "Ce champ est obligatoire.",
      email: "Saisissez une adresse e-mail valide.",
      tooLong: "Ce texte est trop long.",
      rateLimited: "Trop de messages depuis votre réseau. Réessayez dans une heure.",
      turnstile: "La vérification anti-spam a échoué. Réessayez.",
      generic: "Une erreur est survenue. Réessayez.",
    },
  },
```

`vi.ts`:

<!-- prettier-ignore -->
```ts
  contact: {
    title: "Liên hệ",
    description: "Hãy nhắn cho tôi về một vị trí, một dự án hoặc một bài viết bạn đã đọc ở đây.",
    heading: "Liên hệ với tôi",
    intro: "Tôi đọc mọi tin nhắn và thường trả lời trong vài ngày.",
    name: "Họ tên",
    email: "Email",
    subject: "Chủ đề",
    message: "Nội dung",
    honeypot: "Hãy để trống ô này",
    send: "Gửi tin nhắn",
    sentTitle: "Đã gửi tin nhắn",
    sentBody: "Cảm ơn bạn. Tin nhắn đã đến tay tôi và tôi sẽ trả lời qua email.",
    errors: {
      required: "Vui lòng điền ô này.",
      email: "Hãy nhập một địa chỉ email hợp lệ.",
      tooLong: "Nội dung này quá dài.",
      rateLimited: "Mạng của bạn đã gửi quá nhiều tin nhắn. Vui lòng thử lại sau một giờ.",
      turnstile: "Kiểm tra chống spam không thành công. Vui lòng thử lại.",
      generic: "Đã có lỗi xảy ra. Vui lòng thử lại.",
    },
  },
```

If Phase 5 or 6 already put a top-level `contact` key in the dictionaries (they use `nav.contact` and `about.contact`, which are different paths), merge instead of duplicating.

- [ ] **Step 2: Write the failing tests.**

`test/contact/contact-form.test.ts`:

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import { dictionary } from "../../src/lib/i18n/t";
import { handleContactForm, HONEYPOT_FIELD } from "../../src/lib/server/content/contact-form";
import { hashIp } from "../../src/lib/server/crypto";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { TURNSTILE_FIELD } from "../../src/lib/server/turnstile";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const valid = {
  name: "  Ada Lovelace ",
  email: " ada@example.com ",
  subject: "A role",
  body: "Hello there",
};

async function setup(
  overrides: { turnstileSecret?: string | null; fetchImpl?: typeof fetch } = {},
) {
  const db = await createTestDb();
  const sent: MailMessage[] = [];
  const mailer: Mailer = {
    async send(m) {
      sent.push(m);
    },
  };
  const deps = {
    db,
    mailer,
    to: "owner@example.com",
    now: NOW,
    ip: "203.0.113.9",
    turnstileSecret: overrides.turnstileSecret ?? null,
    fetchImpl: overrides.fetchImpl,
  };
  return { db, sent, deps };
}

function turnstileFetch(success: boolean) {
  const calls: URLSearchParams[] = [];
  const impl = (async (_input: string | URL | Request, init?: RequestInit) => {
    calls.push(init?.body as URLSearchParams);
    return Response.json({ success });
  }) as typeof fetch;
  return { impl, calls };
}

describe("handleContactForm", () => {
  test("a valid message is saved trimmed with the locale and the hashed ip", async () => {
    const { db, sent, deps } = await setup();
    expect(await handleContactForm(deps, form(valid), "vi")).toEqual({ ok: true });
    const rows = await db.select().from(contactMessages);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@example.com",
      locale: "vi",
      ipHash: await hashIp("203.0.113.9"),
    });
    expect(rows[0]?.ipHash).not.toContain("203.0.113.9");
    expect(sent).toHaveLength(1);
  });

  test("a filled honeypot answers success and saves nothing", async () => {
    const { db, sent, deps } = await setup();
    const result = await handleContactForm(
      deps,
      form({ ...valid, [HONEYPOT_FIELD]: "https://spam.example" }),
      "en",
    );
    expect(result).toEqual({ ok: true });
    expect(HONEYPOT_FIELD).toBe("website");
    expect(await db.select().from(contactMessages)).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  test("validation errors use the visitor's locale and keep the input", async () => {
    const { db, deps } = await setup();
    const fr = dictionary("fr").contact.errors;
    const result = await handleContactForm(
      deps,
      form({ name: "", email: "not-an-email", subject: "s".repeat(151), body: "Hi" }),
      "fr",
    );
    expect(result).toEqual({
      ok: false,
      errors: { name: fr.required, email: fr.email, subject: fr.tooLong },
      values: { name: "", email: "not-an-email", subject: "s".repeat(151), body: "Hi" },
    });
    expect(await db.select().from(contactMessages)).toHaveLength(0);
  });

  test("the fourth message in an hour gets the localized rate-limit error", async () => {
    const { db, deps } = await setup();
    for (let i = 0; i < 3; i++) {
      expect((await handleContactForm(deps, form(valid), "en")).ok).toBe(true);
    }
    const result = await handleContactForm(deps, form(valid), "vi");
    expect(result).toMatchObject({
      ok: false,
      errors: { form: dictionary("vi").contact.errors.rateLimited },
    });
    expect(await db.select().from(contactMessages)).toHaveLength(3);
  });

  test("Turnstile off: no token needed and Cloudflare is not called", async () => {
    const { impl, calls } = turnstileFetch(false);
    const { db, deps } = await setup({ turnstileSecret: null, fetchImpl: impl });
    expect(await handleContactForm(deps, form(valid), "en")).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
    expect(await db.select().from(contactMessages)).toHaveLength(1);
  });

  test("Turnstile on: a passing token is verified with the client ip and the message is saved", async () => {
    const { impl, calls } = turnstileFetch(true);
    const { db, deps } = await setup({ turnstileSecret: "ts-secret", fetchImpl: impl });
    const result = await handleContactForm(
      deps,
      form({ ...valid, [TURNSTILE_FIELD]: "tok" }),
      "en",
    );
    expect(result).toEqual({ ok: true });
    expect(Object.fromEntries(calls[0] ?? [])).toEqual({
      secret: "ts-secret",
      response: "tok",
      remoteip: "203.0.113.9",
    });
    expect(await db.select().from(contactMessages)).toHaveLength(1);
  });

  test("Turnstile on: a failing or missing token is rejected with a localized error and nothing is saved", async () => {
    const { impl } = turnstileFetch(false);
    const { db, deps } = await setup({ turnstileSecret: "ts-secret", fetchImpl: impl });
    const expected = { ok: false, errors: { form: dictionary("fr").contact.errors.turnstile } };
    expect(
      await handleContactForm(deps, form({ ...valid, [TURNSTILE_FIELD]: "bad" }), "fr"),
    ).toMatchObject(expected);
    expect(await handleContactForm(deps, form(valid), "fr")).toMatchObject(expected);
    expect(await db.select().from(contactMessages)).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact/contact-form.test.ts
```

Expected: FAIL with `Failed to resolve import "../../src/lib/server/content/contact-form"`.

- [ ] **Step 4: Implement the form logic.**

`src/lib/server/content/contact-form.ts`:

<!-- prettier-ignore -->
```ts
import { z } from "astro/zod";
import type { Dictionary } from "../../i18n/dictionaries/en";
import type { Locale } from "../../i18n/locales";
import { dictionary } from "../../i18n/t";
import { hashIp } from "../crypto";
import { type FormResult, parseForm } from "../forms";
import { TURNSTILE_FIELD, verifyTurnstile } from "../turnstile";
import { type ContactDeps, submitContact } from "./contact";

export const HONEYPOT_FIELD = "website";
export const CONTACT_FIELDS = ["name", "email", "subject", "body"] as const;
export const CONTACT_LIMITS = { name: 100, email: 254, subject: 150, body: 5000 } as const;

export function contactFormSchema(d: Dictionary) {
  const e = d.contact.errors;
  const field = (max: number) =>
    z.string().trim().min(1, { error: e.required }).max(max, { error: e.tooLong });
  return z.object({
    name: field(CONTACT_LIMITS.name),
    email: field(CONTACT_LIMITS.email).pipe(z.email({ error: e.email })),
    subject: field(CONTACT_LIMITS.subject),
    body: field(CONTACT_LIMITS.body),
  });
}

export interface ContactFormDeps extends ContactDeps {
  /** `context.clientAddress` (the socket address; forwarded headers are ignored). */
  ip: string;
  /** Null when Turnstile is off (either key unset). */
  turnstileSecret: string | null;
  fetchImpl?: typeof fetch;
}

/** The whole public contact form: honeypot, validation, Turnstile, rate limit, save, notify. */
export async function handleContactForm(
  deps: ContactFormDeps,
  fd: FormData,
  locale: Locale,
): Promise<FormResult> {
  const d = dictionary(locale);
  if (String(fd.get(HONEYPOT_FIELD) ?? "") !== "") return { ok: true };

  const parsed = parseForm(contactFormSchema(d), fd);
  const values = pickValues(fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values };

  if (deps.turnstileSecret) {
    const token = String(fd.get(TURNSTILE_FIELD) ?? "");
    const passed = await verifyTurnstile(deps.turnstileSecret, token, deps.ip, deps.fetchImpl);
    if (!passed) return { ok: false, errors: { form: d.contact.errors.turnstile }, values };
  }

  const result = await submitContact(deps, {
    ...parsed.data,
    locale,
    ipHash: await hashIp(deps.ip),
  });
  if (!result.ok) return { ok: false, errors: { form: d.contact.errors.rateLimited }, values };
  return { ok: true };
}

function pickValues(fd: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of CONTACT_FIELDS) values[key] = String(fd.get(key) ?? "");
  return values;
}
```

- [ ] **Step 5: Add `getMailer()` and `contactSettings()` to the composition root.** In `src/lib/server/context.ts` extend the `astro:env/server` import with `CONTACT_TO, MAIL_FROM, RESEND_API_KEY, TURNSTILE_SECRET_KEY, TURNSTILE_SITE_KEY`, import `consoleMailer, type Mailer, resendMailer` from `./mailer`, and append:

<!-- prettier-ignore -->
```ts
let mailer: Mailer | undefined;
/** Resend when both RESEND_API_KEY and MAIL_FROM are set (empty counts as unset), else the console mailer. */
export function getMailer(): Mailer {
  mailer ??=
    RESEND_API_KEY && MAIL_FROM ? resendMailer(RESEND_API_KEY, MAIL_FROM) : consoleMailer();
  return mailer;
}

export interface ContactSettings {
  to: string | null;
  /** Non-null only when both keys are set. */
  turnstile: { siteKey: string; secretKey: string } | null;
}

export function contactSettings(): ContactSettings {
  return {
    to: CONTACT_TO || null,
    turnstile:
      TURNSTILE_SITE_KEY && TURNSTILE_SECRET_KEY
        ? { siteKey: TURNSTILE_SITE_KEY, secretKey: TURNSTILE_SECRET_KEY }
        : null,
  };
}
```

- [ ] **Step 6: Run to verify GREEN, then the gate.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/contact/contact-form.test.ts && pnpm format && pnpm check; echo EXIT=$?
```

Expected: `Tests  7 passed (7)` for the file; `astro check` passes only if `fr.ts` and `vi.ts` define every `contact` key (a missing one fails with `Property 'contact' is missing`); `EXIT=0`.

- [ ] **Step 7: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/context.ts src/lib/server/content/contact-form.ts src/lib/i18n/dictionaries test/contact/contact-form.test.ts
git commit -m "feat(contact): contact form rules, getMailer and localized contact strings"
```

---

### Task 7.4: The `contact.send` action and the `/:locale/contact` page

**Files:**

- Create: `src/actions/contact.ts`, `src/pages/[locale]/contact.astro`
- Modify: `src/actions/index.ts`

**Interfaces:**

- Consumes: `handleContactForm` (7.3), `getDb`, `getMailer`, `contactSettings` (7.3), `isLocale`, `PublicLayout`, `SeoHead`, `routes.contact`, `ownerFrom`, `getProfile`, `dictionary`, `TURNSTILE_SCRIPT_URL`, `TURNSTILE_FIELD`.
- Produces: public action `actions.contact.send` (form fields `name`, `email`, `subject`, `body`, `locale`, honeypot `website`, and `cf-turnstile-response` added by the widget) returning `FormResult`; page `/en|fr|vi/contact` (success is a 302 to `?sent=1`).

The page logic is covered by the form tests (7.3) and the browser flows (7.7); there is no container test because the page depends on Astro Actions' request state.

- [ ] **Step 1: Write the action.** `src/actions/contact.ts`:

<!-- prettier-ignore -->
```ts
import { defineAction } from "astro:actions";
import { isLocale } from "../lib/i18n/locales";
import { handleContactForm } from "../lib/server/content/contact-form";
import { contactSettings, getDb, getMailer } from "../lib/server/context";

/** Public (no `admin.` prefix, so the middleware lets it through). Spam controls live in `handleContactForm`. */
export const contact = {
  send: defineAction({
    accept: "form",
    handler: async (formData, context) => {
      const field = formData.get("locale");
      const locale = isLocale(field) ? field : "en";
      const settings = contactSettings();
      return handleContactForm(
        {
          db: getDb(),
          mailer: getMailer(),
          to: settings.to,
          now: new Date(),
          ip: context.clientAddress,
          turnstileSecret: settings.turnstile?.secretKey ?? null,
        },
        formData,
        locale,
      );
    },
  }),
};
```

In `src/actions/index.ts` add `import { contact } from "./contact";` and `contact` to the `server` object (Phase 7 also adds `messages` under `admin` in Task 7.5; add both imports then).

- [ ] **Step 2: Write the page.** `src/pages/[locale]/contact.astro` (token classes are Phase 5's; the honeypot wrapper is hidden from sighted users and assistive tech):

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import SeoHead from "../../components/public/SeoHead.astro";
import PublicLayout from "../../layouts/PublicLayout.astro";
import { isLocale } from "../../lib/i18n/locales";
import { dictionary } from "../../lib/i18n/t";
import { ownerFrom } from "../../lib/public/owner";
import { routes } from "../../lib/routes";
import { contactSettings, getDb } from "../../lib/server/context";
import { CONTACT_LIMITS } from "../../lib/server/content/contact-form";
import { getProfile } from "../../lib/server/content/public";
import { TURNSTILE_SCRIPT_URL } from "../../lib/server/turnstile";

const { locale } = Astro.params;
if (!isLocale(locale)) return new Response(null, { status: 404 });

const result = Astro.getActionResult(actions.contact.send);
// Post/Redirect/Get: a reload of the thank-you page never re-sends.
if (result?.data?.ok) return Astro.redirect(`${routes.contact(locale)}?sent=1`);
const sent = Astro.url.searchParams.get("sent") === "1";
const t = dictionary(locale);
const d = t.contact;
const failed = result?.data && !result.data.ok ? result.data : null;
const generic = result?.error ? d.errors.generic : undefined;
const errors: Record<string, string> = failed?.errors ?? {};
const values: Record<string, string> = failed?.values ?? {};
const formError = errors.form ?? generic;
const turnstile = sent ? null : contactSettings().turnstile;
const profile = await getProfile(getDb(), locale);

const input = "mt-1 block w-full rounded-lg border border-line-strong bg-surface p-3 text-ink";
---

<PublicLayout
  locale={locale}
  title={d.title}
  description={d.description}
  alternates="all"
  path={(l) => routes.contact(l)}
  noindex={sent}
  owner={ownerFrom(profile)}
>
  <SeoHead
    slot="head"
    locale={locale}
    title={d.title}
    description={d.description}
    alternates={[]}
    path={(l) => routes.contact(l)}
    noindex={sent}
  />
  <h1 class="text-title">{d.heading}</h1>
  {sent ? (
    <section class="mt-8 max-w-prose" aria-labelledby="sent-title" data-testid="contact-sent">
      <h2 id="sent-title" class="text-lede font-medium">{d.sentTitle}</h2>
      <p class="mt-2">{d.sentBody}</p>
    </section>
  ) : (
    <>
      <p class="text-lede mt-4 max-w-prose">{d.intro}</p>
      <form method="POST" action={actions.contact.send} novalidate class="mt-8 grid max-w-prose gap-6">
        <input type="hidden" name="locale" value={locale}>
        {formError && (
          <p role="alert" class="rounded-lg border border-line-strong p-3 font-medium" id="form-error">
            {formError}
          </p>
        )}
        <div>
          <label for="name">{d.name}</label>
          <input
            id="name" name="name" type="text" autocomplete="name"
            maxlength={CONTACT_LIMITS.name} value={values.name ?? ""} class={input}
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? "name-error" : undefined}
          >
          {errors.name && <p id="name-error" class="mt-1 font-medium">{errors.name}</p>}
        </div>
        <div>
          <label for="email">{d.email}</label>
          <input
            id="email" name="email" type="email" autocomplete="email"
            maxlength={CONTACT_LIMITS.email} value={values.email ?? ""} class={input}
            aria-invalid={errors.email ? "true" : undefined}
            aria-describedby={errors.email ? "email-error" : undefined}
          >
          {errors.email && <p id="email-error" class="mt-1 font-medium">{errors.email}</p>}
        </div>
        <div>
          <label for="subject">{d.subject}</label>
          <input
            id="subject" name="subject" type="text"
            maxlength={CONTACT_LIMITS.subject} value={values.subject ?? ""} class={input}
            aria-invalid={errors.subject ? "true" : undefined}
            aria-describedby={errors.subject ? "subject-error" : undefined}
          >
          {errors.subject && <p id="subject-error" class="mt-1 font-medium">{errors.subject}</p>}
        </div>
        <div>
          <label for="body">{d.message}</label>
          <textarea
            id="body" name="body" rows="8" maxlength={CONTACT_LIMITS.body} class={input}
            aria-invalid={errors.body ? "true" : undefined}
            aria-describedby={errors.body ? "body-error" : undefined}>{values.body ?? ""}</textarea>
          {errors.body && <p id="body-error" class="mt-1 font-medium">{errors.body}</p>}
        </div>
        <div aria-hidden="true" class="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label for="website">{d.honeypot}</label>
          <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
        </div>
        {turnstile && <div class="cf-turnstile" data-sitekey={turnstile.siteKey}></div>}
        <div>
          <button
            type="submit"
            class="inline-flex min-h-12 items-center rounded-lg bg-accent px-6 font-semibold text-accent-ink hover:brightness-110"
          >
            {d.send}
          </button>
        </div>
      </form>
      {turnstile && <script is:inline src={TURNSTILE_SCRIPT_URL} async defer></script>}
    </>
  )}
</PublicLayout>
```

`SeoHead` gets `alternates={[]}`: the form has no per-language content, so no `hreflang`.

- [ ] **Step 3: Gate and a manual look.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `EXIT=0`; `astro check` accepts `actions.contact.send` (a misspelled action name fails here). Then `pnpm build` and run the server as Phase 1 documents (`DATA_DIR=./tmp/try node scripts/migrate.mjs && DATA_DIR=./tmp/try PORT=4321 node dist/server/entry.mjs`), open `http://localhost:4321/vi/contact`, submit an empty form: Vietnamese errors, no data lost. Submit a valid one: redirect to `?sent=1` and the server log shows `mail to … : [Portfolio] …` only when `CONTACT_TO` is set, else `contact message 1: delivery failed: CONTACT_TO is not set`.

- [ ] **Step 4: Commit.**

<!-- prettier-ignore -->
```bash
git add src/actions/contact.ts src/actions/index.ts "src/pages/[locale]/contact.astro"
git commit -m "feat(contact): public contact action and localized form page"
```

---

### Task 7.5: Inbox domain functions and the guarded message actions

**Files:**

- Create: `src/lib/server/content/admin/messages.ts`, `src/actions/admin/messages.ts`, `test/admin/messages.test.ts`
- Modify: `src/actions/index.ts`

**Interfaces:**

- Consumes: `contactMessages`, `READ_STATES` (Phase 2), `retryDelivery`, `ContactDeps` (7.2), `parseForm`, `FormResult` (Phase 3), `adminForm`, `AdminDeps` (Phase 4), `getMailer`, `contactSettings` (7.3), `createTestDb`.
- Produces: `MESSAGE_FILTERS`, `type MessageFilter`, `listMessages(db, filter)`, `getMessage(db, id)`, `markOpened(db, id)`, `setReadState(db, id, readState)`, `deleteMessage(db, id)`, `messageCounts(db)`; form functions `setMessageReadState(deps, fd)`, `retryMessage(deps, fd)`, `removeMessage(deps, fd)`; actions `actions.admin.messages.{setReadState, retry, remove}` (parent tree), each through `adminForm`.

- [ ] **Step 1: Write the failing tests.** `test/admin/messages.test.ts`:

<!-- prettier-ignore -->
```ts
import { describe, expect, test } from "vitest";
import {
  deleteMessage,
  getMessage,
  listMessages,
  markOpened,
  messageCounts,
  removeMessage,
  retryMessage,
  setMessageReadState,
  setReadState,
} from "../../src/lib/server/content/admin/messages";
import { contactMessages } from "../../src/lib/server/db/schema";
import type { Mailer, MailMessage } from "../../src/lib/server/mailer";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T12:00:00Z");

async function seed() {
  const db = await createTestDb();
  const base = { email: "v@example.com", body: "b", locale: "en" as const, ipHash: "h" };
  await db.insert(contactMessages).values([
    { ...base, name: "Old unread", subject: "s1", createdAt: new Date("2026-12-01T00:00:00Z") },
    {
      ...base,
      name: "Read failed",
      subject: "s2",
      readState: "read",
      deliveryState: "failed",
      lastError: "Error: x",
      createdAt: new Date("2026-12-02T00:00:00Z"),
    },
    {
      ...base,
      name: "Archived",
      subject: "s3",
      readState: "archived",
      deliveryState: "delivered",
      createdAt: new Date("2026-12-03T00:00:00Z"),
    },
    {
      ...base,
      name: "New unread",
      subject: "s4",
      deliveryState: "failed",
      createdAt: new Date("2026-12-04T00:00:00Z"),
    },
  ]);
  return db;
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("inbox reads and writes", () => {
  test("filters list newest first; inbox hides archived", async () => {
    const db = await seed();
    const names = async (f: Parameters<typeof listMessages>[1]) =>
      (await listMessages(db, f)).map((m) => m.name);
    expect(await names("inbox")).toEqual(["New unread", "Read failed", "Old unread"]);
    expect(await names("unread")).toEqual(["New unread", "Old unread"]);
    expect(await names("read")).toEqual(["Read failed"]);
    expect(await names("archived")).toEqual(["Archived"]);
    expect(await names("failed")).toEqual(["New unread", "Read failed"]);
  });

  test("opening an unread message marks it read but leaves archived alone", async () => {
    const db = await seed();
    const [unread] = await listMessages(db, "unread");
    const [archived] = await listMessages(db, "archived");
    if (!unread || !archived) throw new Error("seed");
    await markOpened(db, unread.id);
    await markOpened(db, archived.id);
    expect((await getMessage(db, unread.id))?.readState).toBe("read");
    expect((await getMessage(db, archived.id))?.readState).toBe("archived");
  });

  test("setReadState and deleteMessage report unknown ids", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox");
    if (!first) throw new Error("seed");
    expect(await setReadState(db, first.id, "archived")).toBe(true);
    expect((await getMessage(db, first.id))?.readState).toBe("archived");
    expect(await setReadState(db, 999, "read")).toBe(false);
    expect(await deleteMessage(db, first.id)).toBe(true);
    expect(await getMessage(db, first.id)).toBeNull();
    expect(await deleteMessage(db, first.id)).toBe(false);
  });

  test("dashboard counts unread messages and failed deliveries", async () => {
    const db = await seed();
    expect(await messageCounts(db)).toEqual({ unread: 2, failed: 2 });
  });
});

describe("inbox form functions", () => {
  const storage = undefined as never; // admin form functions in this file never touch storage

  test("setMessageReadState archives, and rejects an unknown state or id", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox");
    if (!first) throw new Error("seed");
    const deps = { db, storage, now: NOW };
    expect(await setMessageReadState(deps, form({ id: String(first.id), readState: "archived" }))).toEqual({
      ok: true,
    });
    expect((await getMessage(db, first.id))?.readState).toBe("archived");
    expect((await setMessageReadState(deps, form({ id: String(first.id), readState: "bogus" }))).ok).toBe(false);
    expect(await setMessageReadState(deps, form({ id: "999", readState: "read" }))).toMatchObject({
      ok: false,
      errors: { form: "Message not found" },
    });
  });

  test("retryMessage delivers a failed message and reports the new state", async () => {
    const db = await seed();
    const sent: MailMessage[] = [];
    const mailer: Mailer = {
      async send(m) {
        sent.push(m);
      },
    };
    const [failed] = await listMessages(db, "failed");
    if (!failed) throw new Error("seed");
    const result = await retryMessage(
      { db, mailer, to: "owner@example.com", now: NOW },
      form({ id: String(failed.id) }),
    );
    expect(result).toEqual({ ok: true, data: { state: "delivered" } });
    expect(sent).toHaveLength(1);
    expect((await getMessage(db, failed.id))?.deliveryState).toBe("delivered");
    expect(
      await retryMessage({ db, mailer, to: "owner@example.com", now: NOW }, form({ id: "999" })),
    ).toMatchObject({ ok: false, errors: { form: "Message not found" } });
  });

  test("retryMessage reports failed again when the mailer still fails", async () => {
    const db = await seed();
    const mailer: Mailer = {
      async send() {
        throw new Error("still down");
      },
    };
    const [failed] = await listMessages(db, "failed");
    if (!failed) throw new Error("seed");
    expect(
      await retryMessage({ db, mailer, to: "o@example.com", now: NOW }, form({ id: String(failed.id) })),
    ).toEqual({ ok: true, data: { state: "failed" } });
    expect((await getMessage(db, failed.id))?.lastError).toBe("Error: still down");
  });

  test("removeMessage deletes the row", async () => {
    const db = await seed();
    const [first] = await listMessages(db, "inbox");
    if (!first) throw new Error("seed");
    expect(await removeMessage({ db, storage, now: NOW }, form({ id: String(first.id) }))).toEqual({ ok: true });
    expect(await getMessage(db, first.id)).toBeNull();
    expect(await removeMessage({ db, storage, now: NOW }, form({ id: String(first.id) }))).toMatchObject({
      ok: false,
    });
  });
});
```

- [ ] **Step 2: Run to verify RED.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/messages.test.ts
```

Expected: FAIL with `Failed to resolve import "../../src/lib/server/content/admin/messages"`.

- [ ] **Step 3: Implement the domain module.** `src/lib/server/content/admin/messages.ts`:

<!-- prettier-ignore -->
```ts
import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "astro/zod";
import type { Db } from "../../db/client";
import { contactMessages, READ_STATES } from "../../db/schema";
import { type FormResult, parseForm } from "../../forms";
import { type ContactDeps, retryDelivery } from "../contact";
import { type AdminDeps, type Failure, idField } from "./shared";

export const MESSAGE_FILTERS = ["inbox", "unread", "read", "archived", "failed"] as const;
export type MessageFilter = (typeof MESSAGE_FILTERS)[number];
export const MESSAGE_LIST_LIMIT = 200;

export type ContactMessage = typeof contactMessages.$inferSelect;
export type ReadState = ContactMessage["readState"];
export type MessageSummary = Pick<
  ContactMessage,
  "id" | "name" | "email" | "subject" | "locale" | "readState" | "deliveryState" | "createdAt"
>;

/** "inbox" = unread + read; "failed" = failed delivery in any read state; newest first. */
export async function listMessages(db: Db, filter: MessageFilter): Promise<MessageSummary[]> {
  const where: SQL =
    filter === "inbox"
      ? inArray(contactMessages.readState, ["unread", "read"])
      : filter === "failed"
        ? eq(contactMessages.deliveryState, "failed")
        : eq(contactMessages.readState, filter);
  return db
    .select({
      id: contactMessages.id,
      name: contactMessages.name,
      email: contactMessages.email,
      subject: contactMessages.subject,
      locale: contactMessages.locale,
      readState: contactMessages.readState,
      deliveryState: contactMessages.deliveryState,
      createdAt: contactMessages.createdAt,
    })
    .from(contactMessages)
    .where(where)
    .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
    .limit(MESSAGE_LIST_LIMIT);
}

export async function getMessage(db: Db, id: number): Promise<ContactMessage | null> {
  const [row] = await db.select().from(contactMessages).where(eq(contactMessages.id, id));
  return row ?? null;
}

/** Opening a message marks it read; archived and read messages are left alone. */
export async function markOpened(db: Db, id: number): Promise<void> {
  await db
    .update(contactMessages)
    .set({ readState: "read" })
    .where(and(eq(contactMessages.id, id), eq(contactMessages.readState, "unread")));
}

export async function setReadState(db: Db, id: number, readState: ReadState): Promise<boolean> {
  const rows = await db
    .update(contactMessages)
    .set({ readState })
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return rows.length > 0;
}

export async function deleteMessage(db: Db, id: number): Promise<boolean> {
  const rows = await db
    .delete(contactMessages)
    .where(eq(contactMessages.id, id))
    .returning({ id: contactMessages.id });
  return rows.length > 0;
}

/** Unread messages and failed deliveries, all read states (the dashboard in Phase 4 counts failures that are not archived). */
export async function messageCounts(db: Db): Promise<{ unread: number; failed: number }> {
  const [unread] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.readState, "unread"));
  const [failed] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(eq(contactMessages.deliveryState, "failed"));
  return { unread: unread?.n ?? 0, failed: failed?.n ?? 0 };
}

// --- form functions behind the guarded actions (each takes the same (deps, FormData) shape as Phase 4) ---

// `Failure` (not `FormResult`) so it is assignable to `FormResult<{ state }>` in `retryMessage`.
const NOT_FOUND: Failure = { ok: false, errors: { form: "Message not found" }, values: {} };

export async function setMessageReadState(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(z.object({ id: idField, readState: z.enum(READ_STATES) }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  return (await setReadState(deps.db, parsed.data.id, parsed.data.readState)) ? { ok: true } : NOT_FOUND;
}

export async function retryMessage(
  deps: ContactDeps,
  fd: FormData,
): Promise<FormResult<{ state: "delivered" | "failed" }>> {
  const parsed = parseForm(z.object({ id: idField }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  if (!(await getMessage(deps.db, parsed.data.id))) return NOT_FOUND;
  return { ok: true, data: { state: await retryDelivery(deps, parsed.data.id) } };
}

export async function removeMessage(deps: AdminDeps, fd: FormData): Promise<FormResult> {
  const parsed = parseForm(z.object({ id: idField }), fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values: parsed.values };
  return (await deleteMessage(deps.db, parsed.data.id)) ? { ok: true } : NOT_FOUND;
}
```

`messageCounts` stays as a tested helper for later use, but the dashboard keeps Phase 4's `loadDashboard` (`failed` here counts all failed rows, the dashboard excludes archived ones; the dashboard numbers are pinned by the e2e test in Task 7.7, not here).

- [ ] **Step 4: Implement the actions.** `src/actions/admin/messages.ts`:

<!-- prettier-ignore -->
```ts
import {
  removeMessage,
  retryMessage,
  setMessageReadState,
} from "../../lib/server/content/admin/messages";
import { contactSettings, getMailer } from "../../lib/server/context";
import { adminForm } from "./_form";

/** Every action is guarded by `adminForm` (requireAdmin first) and by the middleware's `admin.` prefix rule. */
export const messages = {
  setReadState: adminForm(setMessageReadState),
  retry: adminForm((deps, fd) =>
    retryMessage(
      { db: deps.db, mailer: getMailer(), to: contactSettings().to, now: deps.now },
      fd,
    ),
  ),
  remove: adminForm(removeMessage),
};
```

In `src/actions/index.ts` add `import { messages } from "./admin/messages";` and `messages` inside `admin: { …, messages }`.

- [ ] **Step 5: Run to verify GREEN, then the gate.**

<!-- prettier-ignore -->
```bash
pnpm vitest run test/admin/messages.test.ts && pnpm format && pnpm check; echo EXIT=$?
```

Before the gate, add `"messages.setReadState"`, `"messages.retry"`, `"messages.remove"` to the hand-written name list in `test/actions/tree.test.ts` (test `"the admin action tree has exactly the parent contract's names"` compares with `toEqual`, so it fails otherwise). Its other tests walk the tree and call each action without a session, so they cover `admin.messages.*` automatically.

Expected: `Tests  8 passed (8)` for the file, the tree test green, `EXIT=0`.

- [ ] **Step 6: Commit.**

<!-- prettier-ignore -->
```bash
git add src/lib/server/content/admin/messages.ts src/actions/admin/messages.ts src/actions/index.ts test/admin/messages.test.ts test/actions/tree.test.ts
git commit -m "feat(admin): inbox queries and guarded read-state, retry and delete actions"
```

---

### Task 7.6: Admin inbox pages and dashboard links

**Files:**

- Create: `src/pages/admin/messages/index.astro`, `src/pages/admin/messages/[id].astro`
- Modify: `src/pages/admin/index.astro`

**Interfaces:**

- Consumes: `listMessages`, `getMessage`, `markOpened`, `MESSAGE_FILTERS` (7.5), `actions.admin.messages.*`, `AdminLayout` (Phase 3), `PageHeader`, `FormMessage`, `DeleteConfirm` (Phase 4), `formErrors`, `wasOk` (`src/lib/admin/form-state.ts`), `buttonClass`, `primaryClass` (`src/lib/admin/ui.ts`).
- Produces: `/admin/messages?filter=` and `/admin/messages/[id]`; test ids `message-row`, `message-state`, `delivery-badge`, `message-body`, `retry-message`, `archive-message`; the dashboard tiles link to `?filter=unread` and `?filter=failed`.

- [ ] **Step 1: The list page.** `src/pages/admin/messages/index.astro`:

<!-- prettier-ignore -->
```astro
---
import PageHeader from "../../../components/admin/PageHeader.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import {
  listMessages,
  MESSAGE_FILTERS,
  type MessageFilter,
} from "../../../lib/server/content/admin/messages";
import { getDb } from "../../../lib/server/context";

const asked = Astro.url.searchParams.get("filter");
const filter: MessageFilter = MESSAGE_FILTERS.find((f) => f === asked) ?? "inbox";
const messages = await listMessages(getDb(), filter);
const when = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
const LABELS: Record<MessageFilter, string> = {
  inbox: "Inbox",
  unread: "Unread",
  read: "Read",
  archived: "Archived",
  failed: "Failed delivery",
};
---

<AdminLayout title="Messages">
  <PageHeader title="Messages" />
  {Astro.url.searchParams.get("deleted") === "1" && (
    <p role="status" class="mb-4 rounded border border-green-700 bg-green-50 p-3 text-green-900">
      Message deleted.
    </p>
  )}
  <nav aria-label="Message filters" class="mb-4 flex flex-wrap gap-3">
    {MESSAGE_FILTERS.map((f) => (
      <a
        href={`/admin/messages?filter=${f}`}
        class={`rounded border px-3 py-1 ${f === filter ? "border-neutral-900 font-semibold underline" : "border-neutral-300"}`}
        aria-current={f === filter ? "page" : undefined}
      >
        {LABELS[f]}
      </a>
    ))}
  </nav>
  {messages.length === 0 && <p class="text-neutral-600">No messages here.</p>}
  <ul class="grid gap-2">
    {messages.map((m) => (
      <li class="rounded border border-neutral-300 p-3" data-testid="message-row">
        <a href={`/admin/messages/${m.id}`} class="underline underline-offset-4">
          <span class={m.readState === "unread" ? "font-semibold" : ""}>{m.subject}</span>
        </a>
        <span class="text-sm text-neutral-600">
          {" "}from {m.name} &lt;{m.email}&gt; · {m.locale.toUpperCase()} · {when(m.createdAt)}
        </span>
        {m.readState === "unread" && (
          <span class="ml-2 rounded border border-neutral-900 px-2 text-sm">Unread</span>
        )}
        {m.readState === "archived" && (
          <span class="ml-2 rounded border border-dashed border-neutral-600 px-2 text-sm">Archived</span>
        )}
        {m.deliveryState !== "delivered" && (
          <span
            class="ml-2 rounded border border-red-700 bg-red-50 px-2 text-sm text-red-800"
            data-testid="delivery-badge"
          >
            {m.deliveryState === "failed" ? "Delivery failed" : "Delivery pending"}
          </span>
        )}
      </li>
    ))}
  </ul>
</AdminLayout>
```

- [ ] **Step 2: The message page.** `src/pages/admin/messages/[id].astro`. A GET marks the message read; action posts (archive, retry, delete) do not. The email address is a `mailto:` link, the body is printed as text (escaped by Astro), never as HTML.

<!-- prettier-ignore -->
```astro
---
import { actions } from "astro:actions";
import DeleteConfirm from "../../../components/admin/DeleteConfirm.astro";
import FormMessage from "../../../components/admin/FormMessage.astro";
import PageHeader from "../../../components/admin/PageHeader.astro";
import AdminLayout from "../../../layouts/AdminLayout.astro";
import { formErrors, wasOk } from "../../../lib/admin/form-state";
import { buttonClass, primaryClass } from "../../../lib/admin/ui";
import { getMessage, markOpened } from "../../../lib/server/content/admin/messages";
import { getDb } from "../../../lib/server/context";

const id = Number(Astro.params.id);
if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });

const archive = Astro.getActionResult(actions.admin.messages.setReadState);
const retry = Astro.getActionResult(actions.admin.messages.retry);
const remove = Astro.getActionResult(actions.admin.messages.remove);
if (wasOk(remove)) return Astro.redirect("/admin/messages?deleted=1", 303);
if (wasOk(archive)) return Astro.redirect(`/admin/messages/${id}?saved=1`, 303);
// `wasOk` returns a plain boolean and does not narrow, so read the result directly (as login.astro does).
if (retry?.data?.ok) {
  return Astro.redirect(`/admin/messages/${id}?retried=${retry.data.data?.state ?? "failed"}`, 303);
}

const db = getDb();
if (!(await getMessage(db, id))) return new Response(null, { status: 404 });
if (Astro.request.method === "GET") await markOpened(db, id);
const message = await getMessage(db, id);
if (!message) return new Response(null, { status: 404 });

const actionError =
  formErrors(archive)?.errors.form ?? formErrors(retry)?.errors.form ?? formErrors(remove)?.errors.form;
const retried = Astro.url.searchParams.get("retried");
const when = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
---

<AdminLayout title={message.subject}>
  <PageHeader title={message.subject} back={{ href: "/admin/messages", label: "Messages" }} />
  <FormMessage error={actionError} saved={Astro.url.searchParams.get("saved") === "1"} />
  {retried === "delivered" && (
    <p role="status" class="mb-4 rounded border border-green-700 bg-green-50 p-3 text-green-900">
      Delivered to your inbox.
    </p>
  )}
  {retried === "failed" && (
    <p role="alert" class="mb-4 rounded border border-red-700 bg-red-50 p-3 text-red-800">
      Delivery failed again. The message is still saved.
    </p>
  )}
  <dl class="mb-4 grid gap-1">
    <div><dt class="inline font-medium">From: </dt><dd class="inline">{message.name} <a href={`mailto:${message.email}`} class="underline">{message.email}</a></dd></div>
    <div><dt class="inline font-medium">Received: </dt><dd class="inline">{when(message.createdAt)}</dd></div>
    <div><dt class="inline font-medium">Language: </dt><dd class="inline">{message.locale.toUpperCase()}</dd></div>
    <div>
      <dt class="inline font-medium">State: </dt>
      <dd class="inline" data-testid="message-state">{message.readState}</dd>
    </div>
    <div>
      <dt class="inline font-medium">Email delivery: </dt>
      <dd class="inline" data-testid="delivery-badge">{message.deliveryState}</dd>
      {message.lastError && <dd class="text-sm text-red-800">{message.lastError}</dd>}
    </div>
  </dl>
  <pre class="mb-6 whitespace-pre-wrap rounded border border-neutral-300 p-4" data-testid="message-body">{message.body}</pre>
  <div class="mb-6 flex flex-wrap gap-3">
    {message.deliveryState !== "delivered" && (
      <form method="POST" action={actions.admin.messages.retry}>
        <input type="hidden" name="id" value={message.id}>
        <button type="submit" class={primaryClass} data-testid="retry-message">Retry delivery</button>
      </form>
    )}
    <form method="POST" action={actions.admin.messages.setReadState}>
      <input type="hidden" name="id" value={message.id}>
      <input type="hidden" name="readState" value={message.readState === "archived" ? "read" : "archived"}>
      <button type="submit" class={buttonClass} data-testid="archive-message">
        {message.readState === "archived" ? "Move to inbox" : "Archive"}
      </button>
    </form>
  </div>
  <DeleteConfirm
    action={actions.admin.messages.remove}
    label="Delete message"
    warning="This permanently deletes the message. It cannot be undone."
    fields={{ id: message.id }}
  />
</AdminLayout>
```

- [ ] **Step 3: Dashboard links.** In `src/pages/admin/index.astro` (Phase 4) the two tiles both link to `/admin/messages`. Change the one with `data-testid="unread-messages"` to `href="/admin/messages?filter=unread"` and the one with `data-testid="failed-deliveries"` to `href="/admin/messages?filter=failed"`. Nothing else on the page changes: the counts already come from `loadDashboard`.

- [ ] **Step 4: Gate.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
```

Expected: `EXIT=0` (`astro check` verifies every `actions.admin.messages.*` reference and the typed `formErrors`/`wasOk` calls).

- [ ] **Step 5: Commit.**

<!-- prettier-ignore -->
```bash
git add src/pages/admin/messages src/pages/admin/index.astro
git commit -m "feat(admin): message inbox, message page with retry, archive and delete, dashboard links"
```

---

### Task 7.7: Browser flows

**Files:**

- Create: `e2e/contact.spec.ts`
- Modify: `playwright.config.ts`

**Interfaces:**

- Consumes: Phase 3 `e2e/fixtures.ts` (`login`, `sql`, `resetAuthState`), the built server, the pages from 7.4 and 7.6.
- Produces: e2e tests `visitor submits the contact form and the owner sees it in the inbox`, `a visitor sees localized errors and keeps what they typed`, `the owner retries a failed delivery and archives and deletes a message`, `the contact page content security policy allows Turnstile`, `the contact form is not reachable as an admin action`.

The e2e server has no `RESEND_API_KEY`, so it uses the console mailer, and no Turnstile keys, so the widget is off. `CONTACT_TO` is set so delivery succeeds.

- [ ] **Step 1: Config.** In `playwright.config.ts` add `CONTACT_TO: "owner@example.test",` to the `webServer.env` object (next to Phase 3's `ADMIN_EMAIL`). Leave Resend and Turnstile unset.

- [ ] **Step 2: Write the spec.** `e2e/contact.spec.ts`:

<!-- prettier-ignore -->
```ts
import { expect, test } from "@playwright/test";
import { login, resetAuthState, sql } from "./fixtures";

// One database and one client address: start every test with an empty inbox and no rate-limit rows.
test.beforeEach(async () => {
  await resetAuthState();
  await sql("delete from contact_messages");
});

test("visitor submits the contact form and the owner sees it in the inbox", async ({ page }) => {
  await page.goto("/fr/contact");
  await page.getByLabel("Nom", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("E-mail", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Objet", { exact: true }).fill("Un poste");
  await page.getByLabel("Message", { exact: true }).fill("Bonjour, parlons d’un poste.");
  await page.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/\/fr\/contact\?sent=1$/);
  await expect(page.getByTestId("contact-sent")).toContainText("Message envoyé");

  const rows = await sql("select delivery_state, locale, read_state from contact_messages");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ delivery_state: "delivered", locale: "fr", read_state: "unread" });

  await login(page);
  await expect(page.getByTestId("unread-messages")).toContainText("1");
  await page.getByTestId("unread-messages").click();
  await expect(page).toHaveURL(/\/admin\/messages\?filter=unread$/);
  await expect(page.getByTestId("message-row")).toContainText("Un poste");
  await page.getByRole("link", { name: "Un poste" }).click();
  await expect(page.getByTestId("message-body")).toHaveText("Bonjour, parlons d’un poste.");
  await expect(page.getByTestId("message-state")).toHaveText("read");
  await page.goto("/admin");
  await expect(page.getByTestId("unread-messages")).toContainText("0");
});

test("a visitor sees localized errors and keeps what they typed", async ({ page }) => {
  await page.goto("/vi/contact");
  await page.getByLabel("Họ tên", { exact: true }).fill("Nguyễn An");
  await page.getByLabel("Email", { exact: true }).fill("not-an-email");
  await page.getByLabel("Chủ đề", { exact: true }).fill("Xin chào");
  await page.getByRole("button", { name: "Gửi tin nhắn" }).click();
  await expect(page.locator("#email-error")).toHaveText("Hãy nhập một địa chỉ email hợp lệ.");
  await expect(page.locator("#body-error")).toHaveText("Vui lòng điền ô này.");
  await expect(page.getByLabel("Họ tên", { exact: true })).toHaveValue("Nguyễn An");
  await expect(page.getByLabel("Chủ đề", { exact: true })).toHaveValue("Xin chào");
  expect(await sql("select id from contact_messages")).toHaveLength(0);
});

test("the owner retries a failed delivery and archives and deletes a message", async ({ page }) => {
  await sql(
    `insert into contact_messages (name, email, subject, body, locale, ip_hash, read_state, delivery_state, last_error, created_at)
     values ('Grace', 'grace@example.com', 'Stuck mail', 'Body that was never emailed', 'en', 'seed', 'unread', 'failed', 'TypeError: fetch failed', ?)`,
    [Date.now()],
  );
  await login(page);
  await expect(page.getByTestId("failed-deliveries")).toContainText("1");
  await page.getByTestId("failed-deliveries").click();
  await expect(page.getByTestId("delivery-badge")).toHaveText("Delivery failed");
  await page.getByRole("link", { name: "Stuck mail" }).click();
  await expect(page.getByText("TypeError: fetch failed")).toBeVisible();

  await page.getByTestId("retry-message").click();
  await expect(page.getByText("Delivered to your inbox.")).toBeVisible();
  await expect(page.getByTestId("delivery-badge")).toHaveText("delivered");
  await expect(page.getByTestId("retry-message")).toHaveCount(0);

  await page.getByTestId("archive-message").click();
  await expect(page.getByTestId("message-state")).toHaveText("archived");
  await page.goto("/admin/messages");
  await expect(page.getByText("No messages here.")).toBeVisible();
  await page.goto("/admin/messages?filter=archived");
  await expect(page.getByTestId("message-row")).toHaveCount(1);

  await page.getByRole("link", { name: "Stuck mail" }).click();
  await page.getByText("Delete message", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete message" }).click();
  await expect(page).toHaveURL(/\/admin\/messages\?deleted=1$/);
  await expect(page.getByText("Message deleted.")).toBeVisible();
  expect(await sql("select id from contact_messages")).toHaveLength(0);
});

test("the contact page content security policy allows Turnstile", async ({ request }) => {
  const response = await request.get("/en/contact");
  expect(response.status()).toBe(200);
  const csp = response.headers()["content-security-policy"] ?? "";
  const script = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
  expect(script).toContain("'self'");
  expect(script).toContain("https://challenges.cloudflare.com");
  expect(csp).toMatch(/frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
});

test("the contact form is not reachable as an admin action", async ({ request }) => {
  // A public visitor may post contact.send but never an admin.messages action (Review Focus 3 covers admin.* in general).
  const response = await request.post("/en/contact?_action=admin.messages.remove", {
    headers: { "Sec-Fetch-Site": "same-origin" },
    form: { id: "1" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
});
```

The e2e test ids `unread-messages` and `failed-deliveries` come from Phase 4's dashboard; `login(page)` lands on `/admin`.

- [ ] **Step 3: Run.** On Linux or CI `pnpm e2e e2e/contact.spec.ts`; on the macOS host `pnpm e2e:docker e2e/contact.spec.ts` (the script passes its arguments to `pnpm e2e`). Task 7.8 runs the whole suite.

Expected: 5 contact tests pass. If the first test's dashboard count is not `1`, an earlier spec left rows: check that `beforeEach` runs and that `contact_messages` is the table the pages read.

- [ ] **Step 4: Commit.**

<!-- prettier-ignore -->
```bash
git add e2e/contact.spec.ts playwright.config.ts
git commit -m "test(contact): visitor, inbox, retry and CSP flows in the browser"
```

---

### Task 7.8: Docs and gates for Phase 7

**Files:**

- Modify: `README.md`

- [ ] **Step 1: README.** Four edits, documenting only what works:

1. Line 3 intro: drop "(the contact form comes in a later phase)" and mention the contact form with the public site.
2. "What works today": add a bullet for the contact form and inbox, and drop "(messages arrive with the contact form in a later phase)" from the dashboard bullet.
3. `## Configuration` table: add rows for `CONTACT_TO`, `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (default `unset`, one-line meaning each, pointing at the section below).
4. Add this section right after `## Owner login`:

<!-- prettier-ignore -->
```markdown
## Contact form

`/en/contact`, `/fr/contact` and `/vi/contact` take a message from a visitor. Every message is saved first and shown in `/admin/messages`; the email to you is a notification on top.

| Variable                                       | Effect                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `CONTACT_TO`                                   | Where notifications go. Unset: messages are saved and marked **Delivery failed** ("CONTACT_TO is not set"). |
| `RESEND_API_KEY` and `MAIL_FROM`               | Both set: email through Resend (the sender must be on a domain verified in Resend). Otherwise the server only logs `mail to …: <subject>`, never the body. |
| `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | Both set: the form shows a Cloudflare Turnstile check and verifies it on the server. Otherwise no check. |

Spam controls: a hidden `website` field (bots that fill it get a normal-looking success and nothing is saved), three messages per hour per network address, optional Turnstile. The address is stored only as a hash.

Inbox: `/admin/messages` filters by inbox, unread, read, archived and failed delivery. Opening a message marks it read. If the email failed, the message page shows the error and a **Retry delivery** button. Delete asks for confirmation.
```

- [ ] **Step 2: Gates.**

<!-- prettier-ignore -->
```bash
pnpm format && pnpm check; echo EXIT=$?
pnpm e2e            # Linux/CI
pnpm e2e:docker     # macOS host
```

Expected: `EXIT=0`; all earlier specs plus the five contact tests pass. This phase changes `compose.yaml` and the image's environment only, so also run `bash scripts/image-smoke.sh` (expected: its existing probes pass; the image boots with the new variables unset).

- [ ] **Step 3: Owner checks** (need real accounts; not automatable):
  1. Set `RESEND_API_KEY`, `MAIL_FROM` (verified sender) and `CONTACT_TO` in `.env`, `docker compose up -d --build`, send a message from `/en/contact`: the email arrives with the visitor as Reply-To and the inbox shows **delivered**.
  2. Put a wrong `RESEND_API_KEY` in `.env`, restart, send another: the visitor still sees "Message sent", the inbox shows **Delivery failed** with `Resend responded 401…`; fix the key, restart, **Retry delivery** → delivered.
  3. Create a Turnstile widget in Cloudflare for the hostname you will use, set both keys, restart: the widget renders on `/vi/contact`, the browser console shows no CSP violation, a submit succeeds. Note: Turnstile checks the hostname; a plain LAN IP is not a valid widget hostname, so this check belongs to the public launch (use Cloudflare's test keys `1x00000000000000000000AA` / `1x0000000000000000000000000000000AA` on the LAN to see the widget and the flow).
  4. Send four messages within an hour from one device: the fourth shows the localized rate-limit error.

- [ ] **Step 4: Commit.**

<!-- prettier-ignore -->
```bash
git add README.md
git commit -m "docs: contact form, inbox and mail setup"
```

---

## Self-review

- **Spec coverage (Phase 7).** Env + compose + `.env.example` (7.1); `resendMailer` with 10 s timeout, `consoleMailer` without body (7.1); `verifyTurnstile` (7.1); `submitContact`/`retryDelivery`/`CONTACT_MAX_PER_HOUR` (7.2); `getMailer` (7.3); honeypot, localized validation, Turnstile on/off (7.3); public action + page with preserved values and `?sent=1` redirect (7.4); inbox with filters, failed badge, mark-read-on-open, archive, retry, delete with confirm, using Phase 4 `adminForm` and shared components (7.5–7.6); dashboard counts linked (7.6); CSP for Turnstile verified and made static (7.1, 7.7); Review Focus 5 test verbatim (7.2); visitor and owner e2e (7.7).
- **Placeholder scan.** None. The tree-test update in 7.5 is unconditional (the test lists names by hand).
- **Contract names.** `MailMessage`, `Mailer`, `resendMailer`, `consoleMailer`, `verifyTurnstile`, `CONTACT_MAX_PER_HOUR`, `submitContact`, `retryDelivery`, `getMailer`, action tree `admin.messages.{setReadState,retry,remove}` and `contact.send` are as in the parent. `contactSettings()` is an addition to `context.ts` (see below).

## Parent plan changes needed

1. **Composition root:** the parent already declares `contactSettings()` as `{ to; turnstileSiteKey: string | null; turnstileSecret: string | null }` (`portfolio-v5.md`, Composition root). Change it to `{ to: string | null; turnstile: { siteKey: string; secretKey: string } | null }` (one nullable object, so "Turnstile on" means both keys are set). **Done** in the parent, in the same docs commit as this replan (2026-12-18).
2. **Admin dashboard wording (Phase 4):** Phase 4's dashboard counts failed deliveries that are not archived, while `messageCounts` here counts all failed rows; the two are intentionally different and only the dashboard's is user-visible. No parent change, noted for reviewers.
3. **CSP (parent fact 4 and Public UI paragraph):** record that `security.csp` also carries `scriptDirective.resources: ["'self'", "https://challenges.cloudflare.com"]` and `directives: ["frame-src https://challenges.cloudflare.com"]` for Turnstile (verified on Astro 7.5.1); `resources` replaces Astro's default `'self'`, so `'self'` must be listed.
4. **Contact contract:** the honeypot is described as responding "as success without saving"; this plan also reads a hidden `locale` form field (not `context.params`) to choose the dictionary. Add `locale` to the form-field list.
