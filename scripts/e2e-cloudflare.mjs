// Owns the e2e preview lifecycle for the Cloudflare target: fresh state and env dirs, migrations,
// then `astro preview` in the foreground. Never touches the developer's `.dev.vars` or port 4321.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET } from "../e2e/constants.ts";

const PORT = 4399;

/**
 * Resolves a scratch directory and refuses anything outside the repository's tmp/, because
 * freshDir deletes it recursively and the path may come from the shell environment.
 * @param {string} dir
 * @returns {string}
 */
export function scratchDir(dir) {
  const path = resolve(dir);
  const rel = relative(resolve("tmp"), path);
  if (rel === "" || rel.startsWith("..") || rel.startsWith(sep) || resolve("tmp", rel) !== path)
    throw new Error(`refusing ${dir}: e2e scratch dirs must be inside tmp/`);
  return path;
}

/**
 * `SITE_URL` is baked into the Worker at build time. Refuse to preview a build made for another
 * origin (for example a `preview:cf` build on 4322), which would otherwise fail later and obscurely.
 * @param {string} configPath worker.config.json
 * @param {string} siteUrl
 * @returns {void}
 */
export function assertBuiltSiteUrl(configPath, siteUrl) {
  /** @type {unknown} */
  let built;
  try {
    built = JSON.parse(readFileSync(configPath, "utf8")).env?.SITE_URL?.value;
  } catch {
    throw new Error(
      `no Cloudflare build at ${configPath}; run pnpm build:cf with SITE_URL=${siteUrl}`,
    );
  }
  if (built !== siteUrl)
    throw new Error(
      `the Cloudflare build serves SITE_URL ${built}, not ${siteUrl}; rerun pnpm build:cf with SITE_URL=${siteUrl}`,
    );
}

/**
 * @param {string} dir
 * @returns {string}
 */
function freshDir(dir) {
  const path = scratchDir(dir);
  rmSync(path, { recursive: true, force: true });
  mkdirSync(path, { recursive: true });
  return path;
}

function main() {
  const siteUrl = process.env.SITE_URL ?? `http://127.0.0.1:${PORT}`;
  assertBuiltSiteUrl(resolve(".cloudflare/output/v1/workers/default/worker.config.json"), siteUrl);
  const stateDir = freshDir(process.env.CF_STATE_DIR ?? "tmp/e2e-cf-state");
  const envDir = freshDir(process.env.CF_ENV_DIR ?? "tmp/e2e-cf-env");
  const vars = {
    ADMIN_EMAIL,
    ADMIN_PASSWORD_HASH,
    ADMIN_TOTP_SECRET,
    CONTACT_TO: "owner@example.test",
    SITE_URL: siteUrl,
  };
  writeFileSync(
    join(envDir, ".dev.vars"),
    `${Object.entries(vars)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n")}\n`,
  );

  // `astro preview` starts Vite with `root` = the Astro root and no `envDir`, so it reads `.dev.vars`
  // from the root. Previewing from `envDir` (a root of its own) keeps the developer's `.dev.vars` out.
  cpSync(resolve(".cloudflare/output"), join(envDir, ".cloudflare/output"), { recursive: true });
  writeFileSync(
    join(envDir, "astro.config.mjs"),
    `export { default } from ${JSON.stringify(resolve("astro.config.mjs"))};\n`,
  );

  const env = { ...process.env, CF_STATE_DIR: stateDir, CF_ENV_DIR: envDir, SITE_URL: siteUrl };
  const migrated = spawnSync(process.execPath, ["scripts/migrate-d1.mjs", "--local"], {
    env,
    stdio: "inherit",
  });
  if (migrated.status !== 0) process.exit(migrated.status ?? 1);

  const child = spawn(
    process.execPath,
    [
      resolve("node_modules/astro/bin/astro.mjs"),
      "preview",
      "--root",
      envDir,
      "--ignore-lock",
      "--host",
      "127.0.0.1",
      "--port",
      String(PORT),
    ],
    {
      env: { ...env, ASTRO_PREVIEW_BACKGROUND: "false", DEPLOY_TARGET: "cloudflare" },
      stdio: "inherit",
    },
  );
  for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"]))
    process.on(signal, () => child.kill(signal));
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

if (import.meta.main) main();
