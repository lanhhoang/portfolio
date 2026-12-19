// @ts-check
import node from "@astrojs/node";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { createHash } from "node:crypto";
import { defineConfig, envField } from "astro/config";
import { THEME_INIT_SCRIPT } from "./src/lib/theme/init-script.ts";

// Astro's csp:true hashes its own scripts but not an `is:inline` script, and
// Astro.csp.insertScriptHash from a layout had no effect (verified), so the
// hash of the one theme script is registered here, from the same string.
/** @type {`sha256-${string}`} */
const themeHash = `sha256-${createHash("sha256").update(THEME_INIT_SCRIPT).digest("base64")}`;

export default defineConfig({
  output: "server",
  trailingSlash: "never",
  adapter: node({ mode: "standalone" }),
  integrations: [svelte()],
  security: {
    checkOrigin: true,
    csp: {
      scriptDirective: {
        // `resources` replaces Astro's default 'self', so it is listed first. `hashes` is Phase 5's theme-script hash.
        resources: ["'self'", "https://challenges.cloudflare.com"],
        hashes: [themeHash],
      },
      directives: ["frame-src https://challenges.cloudflare.com"],
    },
    actionBodySizeLimit: 12 * 1024 * 1024,
  },
  vite: { plugins: [tailwindcss()] },
  env: {
    schema: {
      DATA_DIR: envField.string({ context: "server", access: "secret", default: "./data" }),
      SITE_URL: envField.string({
        context: "server",
        access: "secret",
        default: "http://localhost:4321",
      }),
      ADMIN_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
      ADMIN_PASSWORD_HASH: envField.string({ context: "server", access: "secret", optional: true }),
      ADMIN_TOTP_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
      RESEND_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      MAIL_FROM: envField.string({ context: "server", access: "secret", optional: true }),
      CONTACT_TO: envField.string({ context: "server", access: "secret", optional: true }),
      TURNSTILE_SITE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      TURNSTILE_SECRET_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
});
