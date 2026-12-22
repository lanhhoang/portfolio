// Reads the public Cloudflare identifiers and the production origin without executing any config
// and without reading a token. Every remote script checks the account before calling `cf`.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ACCOUNT_ID = /^[0-9a-f]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// A DNS name under an alphabetic top-level domain: no port, path, IP address or bare label.
const BUILD_PROD = new RegExp(`^SITE_URL=https://((?:${LABEL}\\.)+[a-z]{2,63}) pnpm build:cf$`);

/**
 * Removes `//` and `/* *\/` comments outside string literals, so a commented-out value is never
 * read. String contents are kept as they are.
 * @param {string} text
 * @returns {string}
 */
export function stripComments(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length) throw new Error("cloudflare.config.ts: unterminated string literal");
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("cloudflare.config.ts: unterminated block comment");
      out += " ";
      i = end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * @param {string} text
 * @param {RegExp} pattern global pattern with one capture group
 * @param {string} what
 * @returns {string}
 */
function only(text, pattern, what) {
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1)
    throw new Error(
      `cloudflare.config.ts: expected exactly one ${what}, found ${matches.length}; unsupported config shape`,
    );
  return matches[0][1];
}

/**
 * The literal top-level `accountId` and the literal `DB` D1 `id` from `<cwd>/cloudflare.config.ts`.
 * @param {{ cwd: string }} options
 * @returns {{ accountId: string, databaseId: string }}
 */
export function readRemoteConfig({ cwd }) {
  const text = stripComments(readFileSync(join(cwd, "cloudflare.config.ts"), "utf8"));
  only(text, /\b(accountId)\b/g, "accountId key");
  const accountId = only(text, /\baccountId\s*:\s*"([^"\n]*)"/g, 'accountId: "<literal>"');
  if (!ACCOUNT_ID.test(accountId))
    throw new Error("cloudflare.config.ts: accountId must be 32 lowercase hex characters");
  only(text, /\b(DB)\s*:/g, "DB binding");
  const db = only(text, /\bDB\s*:\s*bindings\.d1\(\s*\{([^{}]*)\}\s*\)/g, "DB: bindings.d1({...})");
  only(db, /\b(id)\s*:/g, "DB id key");
  const databaseId = only(db, /\bid\s*:\s*"([^"\n]*)"/g, 'DB id: "<literal>"');
  if (!UUID.test(databaseId)) throw new Error("cloudflare.config.ts: DB id must be a UUID");
  return { accountId, databaseId };
}

/**
 * The literal R2 bucket name of the `MEDIA` binding (not its key) from `<cwd>/cloudflare.config.ts`.
 * @param {{ cwd: string }} options
 * @returns {string}
 */
export function readMediaBucket({ cwd }) {
  const text = stripComments(readFileSync(join(cwd, "cloudflare.config.ts"), "utf8"));
  only(text, /\b(MEDIA)\s*:/g, "MEDIA binding");
  const media = only(
    text,
    /\bMEDIA\s*:\s*bindings\.r2\(\s*\{([^{}]*)\}\s*\)/g,
    "MEDIA: bindings.r2({...})",
  );
  only(media, /\b(name)\s*:/g, "MEDIA name key");
  const name = only(media, /\bname\s*:\s*"([^"\n]*)"/g, 'MEDIA name: "<literal>"');
  if (!BUCKET.test(name))
    throw new Error(
      "cloudflare.config.ts: MEDIA bucket name must be 3-63 lowercase letters, digits or hyphens",
    );
  return name;
}

/**
 * Fails unless `CLOUDFLARE_ACCOUNT_ID`, when present (even empty), equals the configured account.
 * @param {{ cwd: string, env: Record<string, string | undefined> }} options
 * @returns {{ accountId: string, databaseId: string }}
 */
export function assertAccount({ cwd, env }) {
  const config = readRemoteConfig({ cwd });
  if (Object.hasOwn(env, "CLOUDFLARE_ACCOUNT_ID") && env.CLOUDFLARE_ACCOUNT_ID !== config.accountId)
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID does not match accountId in cloudflare.config.ts; refusing to run",
    );
  return config;
}

/**
 * The production origin, whose only source is the `build:cf:prod` script in `<cwd>/package.json`.
 * The config must agree with it: a workers.dev origin declares no `domains` and keeps workers.dev
 * open; a custom hostname is the only domain, with workers.dev and preview URLs closed. A
 * half-edited cutover cannot deploy.
 * @param {{ cwd: string }} options
 * @returns {string}
 */
export function readProductionOrigin({ cwd }) {
  const script = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")).scripts?.[
    "build:cf:prod"
  ];
  const host = typeof script === "string" ? BUILD_PROD.exec(script)?.[1] : undefined;
  if (!host)
    throw new Error(
      'package.json "build:cf:prod" must be exactly "SITE_URL=https://<hostname> pnpm build:cf"',
    );
  const text = stripComments(readFileSync(join(cwd, "cloudflare.config.ts"), "utf8"));
  if (host.endsWith(".workers.dev")) {
    if (/\bdomains\s*:/.test(text))
      throw new Error(
        'cloudflare.config.ts declares domains, but "build:cf:prod" still uses workers.dev',
      );
    if (/\bworkersDev\s*:\s*false\b/.test(text))
      throw new Error(
        'cloudflare.config.ts sets workersDev: false, but "build:cf:prod" still uses workers.dev',
      );
  } else {
    const domains = only(text, /\bdomains\s*:\s*\[([^\]]*)\]/g, "domains list");
    if (!new RegExp(`^\\s*"${host.replaceAll(".", "\\.")}"\\s*,?\\s*$`).test(domains))
      throw new Error(`cloudflare.config.ts: domains must be exactly ["${host}"]`);
    for (const key of ["workersDev", "previewUrls"])
      only(text, new RegExp(`\\b(${key})\\s*:\\s*false\\b`, "g"), `${key}: false`);
  }
  return `https://${host}`;
}

/**
 * Fails unless the Cloudflare build output serves the production origin and, for a custom hostname,
 * attaches only it with workers.dev and preview URLs closed. The output is what gets deployed.
 * @param {{ cwd: string }} options
 * @returns {Promise<void>}
 */
export async function assertProductionBuild({ cwd }) {
  const origin = readProductionOrigin({ cwd });
  // Dynamic: e2e-cloudflare.mjs imports e2e/constants.ts (test credentials), which the pull
  // path (readRemoteConfig, assertAccount, readMediaBucket) and the production image must not load.
  const { assertBuiltSiteUrl } = await import("./e2e-cloudflare.mjs");
  const output = join(cwd, ".cloudflare/output/v1/workers/default/worker.config.json");
  assertBuiltSiteUrl(output, origin);
  const { domains = [], workersDev, previewUrls } = JSON.parse(readFileSync(output, "utf8"));
  const host = new URL(origin).hostname;
  const ok = host.endsWith(".workers.dev")
    ? domains.length === 0 && workersDev !== false
    : JSON.stringify(domains) === JSON.stringify([host]) &&
      workersDev === false &&
      previewUrls === false;
  if (!ok)
    throw new Error("the Cloudflare build does not match the production hostname; rebuild it");
}
