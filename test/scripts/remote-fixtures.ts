import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";

export const ACCOUNT = "0123456789abcdef0123456789abcdef";
export const DATABASE = "11111111-2222-4333-8444-555555555555";
export const ORIGIN = "https://portfolio.owner.workers.dev";

export function configText({
  account = `accountId: "${ACCOUNT}",`,
  db = `DB: bindings.d1({ id: "${DATABASE}", name: "portfolio" }),`,
  extra = "",
  worker = "",
} = {}): string {
  return `import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  ${account}
  ${extra}
  worker: {
    name: "portfolio",
    ${worker}
    env: {
      ${db}
      MEDIA: bindings.r2({ name: "portfolio-media" }),
      SITE_URL: bindings.text(process.env.SITE_URL ?? "http://127.0.0.1:4322"),
    },
  },
});
`;
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A temporary project directory with a config, a package.json and optionally a build. */
export function fixture({
  config = configText(),
  buildProd = `SITE_URL=${ORIGIN} pnpm build:cf`,
  builtSiteUrl = ORIGIN as string | null,
  built = {} as Record<string, unknown>,
} = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "remote-config-"));
  dirs.push(dir);
  writeFileSync(join(dir, "cloudflare.config.ts"), config);
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ scripts: { "build:cf": "cf build", "build:cf:prod": buildProd } }),
  );
  if (builtSiteUrl !== null) {
    const out = join(dir, ".cloudflare/output/v1/workers/default");
    mkdirSync(out, { recursive: true });
    writeFileSync(
      join(out, "worker.config.json"),
      JSON.stringify({ ...built, env: { SITE_URL: { type: "plain_text", value: builtSiteUrl } } }),
    );
  }
  return dir;
}
