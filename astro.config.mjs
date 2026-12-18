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
    csp: { scriptDirective: { hashes: [themeHash] } },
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
    },
  },
});
