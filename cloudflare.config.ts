import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  accountId: "f46195e771e56424672a6837b2f36d51",
  worker: {
    name: "portfolio",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: { enabled: true, invocationLogs: true },
    },
    env: {
      DB: bindings.d1({ id: "b1a2a988-6df9-4369-bfeb-7f2d8a0fa671", name: "portfolio" }),
      MEDIA: bindings.r2({ name: "portfolio-media" }),
      SITE_URL: bindings.text(process.env.SITE_URL ?? "http://127.0.0.1:4322"),
      ADMIN_EMAIL: bindings.secret(),
      ADMIN_PASSWORD_HASH: bindings.secret(),
      ADMIN_TOTP_SECRET: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      MAIL_FROM: bindings.secret(),
      CONTACT_TO: bindings.secret(),
      TURNSTILE_SITE_KEY: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    },
  },
});
