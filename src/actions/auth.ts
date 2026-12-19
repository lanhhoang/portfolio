import { defineAction } from "astro:actions";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "astro:env/server";
import { z } from "astro/zod";
import { attemptLogin, safeNext } from "../lib/server/auth/login";
import { SESSION_COOKIE, sessionCookieOptions } from "../lib/server/auth/session";
import { getDb } from "../lib/server/context";
import { hashIp } from "../lib/server/crypto";
import { type FormResult, parseForm } from "../lib/server/forms";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email."),
  password: z.string().min(1, "Enter your password."),
  code: z.string().trim().min(1, "Enter the code from your authenticator app."),
});

export const login = defineAction({
  accept: "form",
  handler: async (fd, context): Promise<FormResult<{ redirectTo: string }>> => {
    const parsed = parseForm(loginSchema, fd);
    const next = typeof fd.get("next") === "string" ? String(fd.get("next")) : "";
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.errors,
        values: { email: parsed.values.email ?? "", next },
      };
    }
    const outcome = await attemptLogin(
      {
        db: getDb(),
        now: new Date(),
        adminEmail: ADMIN_EMAIL,
        adminPasswordHash: ADMIN_PASSWORD_HASH,
        adminTotpSecret: ADMIN_TOTP_SECRET,
      },
      {
        ...parsed.data,
        ipHash: await hashIp(context.clientAddress),
        previousToken: context.cookies.get(SESSION_COOKIE)?.value,
      },
    );
    if (!outcome.ok)
      return {
        ok: false,
        errors: { form: outcome.error },
        values: { email: parsed.data.email, next },
      };
    context.cookies.set(
      SESSION_COOKIE,
      outcome.token,
      sessionCookieOptions(context.url, outcome.expiresAt),
    );
    return { ok: true, data: { redirectTo: safeNext(next) } };
  },
});
