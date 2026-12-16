// @ts-check
import node from "@astrojs/node";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";

export default defineConfig({
  output: "server",
  trailingSlash: "never",
  adapter: node({ mode: "standalone" }),
  integrations: [svelte()],
  security: { checkOrigin: true, csp: true, actionBodySizeLimit: 12 * 1024 * 1024 },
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
