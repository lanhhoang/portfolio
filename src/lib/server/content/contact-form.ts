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
    z
      .string()
      .trim()
      .min(1, { error: e.required })
      .max(max, { error: e.tooLong })
      // D1's SQL export writes a raw NUL, which no import accepts: one would break every backup.
      .refine((text) => !text.includes("\0"), { error: e.generic });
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
