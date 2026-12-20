import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "portfolio",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    env: {
      DB: bindings.d1(),
      MEDIA: bindings.r2(),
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
