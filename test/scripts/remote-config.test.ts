import { spawnSync } from "node:child_process";
import { describe, expect, test, vi } from "vitest";
import { runPreflight } from "../../scripts/cf-preflight.mjs";
import {
  assertAccount,
  assertProductionBuild,
  readMediaBucket,
  readProductionOrigin,
  readRemoteConfig,
} from "../../scripts/remote-config.mjs";
import { runCf } from "../../scripts/remote-d1.mjs";
import { ACCOUNT, configText, DATABASE, fixture, ORIGIN } from "./remote-fixtures";

const OTHER = "ffffffffffffffffffffffffffffffff";
const OTHER_DB = "99999999-2222-4333-8444-555555555555";

test("reads the literal accountId and DB id", () => {
  expect(readRemoteConfig({ cwd: fixture() })).toEqual({
    accountId: ACCOUNT,
    databaseId: DATABASE,
  });
});

test.each([
  ["missing accountId", configText({ account: "" })],
  ["missing DB id", configText({ db: 'DB: bindings.d1({ name: "portfolio" }),' })],
  ["DB without options", configText({ db: "DB: bindings.d1()," })],
  ["duplicate accountId", configText({ extra: `accountId: "${OTHER}",` })],
  ["accountId from the environment", configText({ account: "accountId: process.env.ACCOUNT," })],
  ["malformed accountId", configText({ account: 'accountId: "not-an-account",' })],
  ["malformed DB id", configText({ db: 'DB: bindings.d1({ id: "nope", name: "portfolio" }),' })],
  [
    "duplicate DB id key",
    configText({ db: `DB: bindings.d1({ id: "${DATABASE}", id: "${OTHER_DB}" }),` }),
  ],
  ["second DB binding", configText({ extra: `DB: bindings.d1({ id: "${OTHER_DB}" }),` })],
  ["decoy line comment only", configText({ account: `// accountId: "${ACCOUNT}",` })],
  [
    "decoy block comment only",
    configText({ db: `/* DB: bindings.d1({ id: "${DATABASE}", name: "portfolio" }), */` }),
  ],
  ["unterminated block comment", `${configText()}\n/* never closed`],
])("%s fails before any command", (_, config) => {
  const cwd = fixture({ config });
  const exec = vi.fn();
  expect(() => readRemoteConfig({ cwd })).toThrow();
  expect(() => runCf(["d1", "list"], { cwd, env: {}, exec: exec as never })).toThrow();
  expect(exec).not.toHaveBeenCalled();
});

test("a real value beside commented-out decoys is used", () => {
  const config = configText({
    account: `// accountId: "${OTHER}",\n  /* accountId: "${OTHER}", */\n  accountId: "${ACCOUNT}",`,
    db: `// DB: bindings.d1({ id: "${OTHER_DB}" }),\n      DB: bindings.d1({ id: "${DATABASE}", name: "portfolio" }), /* id: "${OTHER_DB}" */`,
  });
  expect(readRemoteConfig({ cwd: fixture({ config }) })).toEqual({
    accountId: ACCOUNT,
    databaseId: DATABASE,
  });
});

test("comment markers inside strings are not comments", () => {
  const config = configText({ extra: 'note: "https://example.test/* not a comment",' });
  expect(readRemoteConfig({ cwd: fixture({ config }) }).accountId).toBe(ACCOUNT);
});

test.each([
  ["match", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, true],
  ["absent", {}, true],
  ["empty", { CLOUDFLARE_ACCOUNT_ID: "" }, false],
  ["mismatch", { CLOUDFLARE_ACCOUNT_ID: OTHER }, false],
])("account %s", async (_, env, ok) => {
  const cwd = fixture();
  const exec = vi.fn();
  if (ok) {
    expect(assertAccount({ cwd, env }).databaseId).toBe(DATABASE);
    await expect(runPreflight({ cwd, env })).resolves.toBeUndefined();
  } else {
    expect(() => assertAccount({ cwd, env })).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    await expect(runPreflight({ cwd, env })).rejects.toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    expect(() => runCf(["d1", "list"], { cwd, env, exec: exec as never })).toThrow(
      /CLOUDFLARE_ACCOUNT_ID/,
    );
    expect(exec).not.toHaveBeenCalled();
  }
});

test("a build serving the production origin passes", async () => {
  const cwd = fixture();
  expect(readProductionOrigin({ cwd })).toBe(ORIGIN);
  await expect(assertProductionBuild({ cwd })).resolves.toBeUndefined();
});

test("the local default origin fails", async () => {
  const cwd = fixture({ builtSiteUrl: "http://127.0.0.1:4322" });
  await expect(runPreflight({ cwd, env: {} })).rejects.toThrow(/127\.0\.0\.1:4322/);
});

test("a missing build fails", async () => {
  await expect(runPreflight({ cwd: fixture({ builtSiteUrl: null }), env: {} })).rejects.toThrow(
    /no Cloudflare build/,
  );
});

test.each([
  ["missing", ""],
  ["http", "SITE_URL=http://portfolio.owner.workers.dev pnpm build:cf"],
  ["path", "SITE_URL=https://portfolio.owner.workers.dev/en pnpm build:cf"],
  ["trailing slash", "SITE_URL=https://portfolio.owner.workers.dev/ pnpm build:cf"],
  ["bare label", "SITE_URL=https://localhost pnpm build:cf"],
  ["IP address", "SITE_URL=https://192.168.1.20 pnpm build:cf"],
  ["port", "SITE_URL=https://www.example.com:8443 pnpm build:cf"],
  ["placeholder", "SITE_URL=https://portfolio.<owner-subdomain>.workers.dev pnpm build:cf"],
  ["extra command", `SITE_URL=${ORIGIN} pnpm build:cf && echo hi`],
])("a malformed build:cf:prod (%s) fails", async (_, buildProd) => {
  const cwd = fixture({ buildProd });
  await expect(runPreflight({ cwd, env: {} })).rejects.toThrow(/build:cf:prod/);
});

describe("custom domain", () => {
  const HOST = "www.example.com";
  const CUTOVER = `domains: ["${HOST}"], workersDev: false, previewUrls: false,`;
  const BUILT = { domains: [HOST], workersDev: false, previewUrls: false };
  const cutover = (
    worker: string,
    origin = `https://${HOST}`,
    built: Record<string, unknown> = BUILT,
  ) =>
    fixture({
      built,
      config: configText({ worker }),
      buildProd: `SITE_URL=${origin} pnpm build:cf`,
      builtSiteUrl: origin,
    });

  test("a complete cutover passes", async () => {
    const cwd = cutover(CUTOVER);
    expect(readProductionOrigin({ cwd })).toBe(`https://${HOST}`);
    await expect(runPreflight({ cwd, env: {} })).resolves.toBeUndefined();
  });

  test.each([
    ["no domains", "workersDev: false, previewUrls: false,"],
    ["another domain", CUTOVER.replace(HOST, "example.com")],
    ["an extra domain", CUTOVER.replace(`"${HOST}"`, `"${HOST}", "example.com"`)],
    ["a commented domain", CUTOVER.replace("domains", "// domains")],
    ["workers.dev still on", CUTOVER.replace("workersDev: false", "workersDev: true")],
    ["workers.dev not closed", CUTOVER.replace("workersDev: false,", "")],
    ["previews still on", CUTOVER.replace("previewUrls: false", "previewUrls: true")],
    ["previews not closed", CUTOVER.replace("previewUrls: false,", "")],
    ["domains twice", `${CUTOVER} domains: ["${HOST}"],`],
  ])("a custom origin with %s fails", async (_, worker) => {
    await expect(runPreflight({ cwd: cutover(worker), env: {} })).rejects.toThrow(
      /cloudflare\.config\.ts/,
    );
  });

  test.each([
    ["no domain", { ...BUILT, domains: undefined }],
    ["another domain", { ...BUILT, domains: ["example.com"] }],
    ["an extra domain", { ...BUILT, domains: [HOST, "example.com"] }],
    ["workers.dev on", { ...BUILT, workersDev: true }],
    ["previews on", { ...BUILT, previewUrls: true }],
    ["previews unset", { ...BUILT, previewUrls: undefined }],
  ])("a build with %s fails even when the config text looks right", async (_, built) => {
    const cwd = cutover(CUTOVER, undefined, built);
    await expect(runPreflight({ cwd, env: {} })).rejects.toThrow(/Cloudflare build/);
  });

  test("closing workers.dev without attaching a domain fails, in the config and in the build", async () => {
    const config = configText({ worker: "workersDev: false, previewUrls: false," });
    await expect(runPreflight({ cwd: fixture({ config }), env: {} })).rejects.toThrow(/workersDev/);
    const cwd = fixture({ built: { workersDev: false } });
    await expect(runPreflight({ cwd, env: {} })).rejects.toThrow(/Cloudflare build/);
  });

  test("a workers.dev build that attaches a domain fails", async () => {
    const cwd = fixture({ built: { domains: [HOST] } });
    await expect(runPreflight({ cwd, env: {} })).rejects.toThrow(/Cloudflare build/);
  });

  test("a declared domain with a workers.dev origin fails", async () => {
    await expect(runPreflight({ cwd: cutover(CUTOVER, ORIGIN), env: {} })).rejects.toThrow(
      /domains/,
    );
  });

  test("this repository's own origin and config agree", () => {
    expect(readProductionOrigin({ cwd: process.cwd() })).toMatch(/^https:\/\//);
  });
});

test("the preflight entrypoint exits nonzero on failure", () => {
  const cwd = fixture({ builtSiteUrl: "http://127.0.0.1:4322" });
  const result = spawnSync(process.execPath, [`${process.cwd()}/scripts/cf-preflight.mjs`], {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH },
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/SITE_URL/);
});

test("importing the remote scripts starts nothing", () => {
  const code = [
    "import('./scripts/remote-config.mjs')",
    ".then(() => import('./scripts/remote-d1.mjs'))",
    ".then(() => import('./scripts/cf-preflight.mjs'))",
    ".then(() => import('./scripts/deploy-guard.mjs'))",
    ".then(() => import('./scripts/d1-bookmark.mjs'))",
    ".then(() => { const h = process.getActiveResourcesInfo().filter((r) => !['TTYWrap', 'PipeWrap'].includes(r)); console.log(JSON.stringify(h)); })",
  ].join("");
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout.trim())).toEqual([]);
}, 30_000);

test("reads the literal MEDIA bucket name, not its binding key", () => {
  expect(readMediaBucket({ cwd: fixture() })).toBe("portfolio-media");
});

test.each([
  ["missing", configText().replace(/ {6}MEDIA: .*\n/, "")],
  ["no options", configText().replace('bindings.r2({ name: "portfolio-media" })', "bindings.r2()")],
  [
    "no name",
    configText().replace(
      'bindings.r2({ name: "portfolio-media" })',
      'bindings.r2({ jurisdiction: "eu" })',
    ),
  ],
  ["from the environment", configText().replace('"portfolio-media"', "process.env.BUCKET")],
  ["malformed name", configText().replace("portfolio-media", "Not_A_Bucket")],
  ["duplicate binding", configText({ extra: 'MEDIA: bindings.r2({ name: "other-media" }),' })],
  [
    "decoy comment only",
    configText().replace(/MEDIA: .*\n/, '// MEDIA: bindings.r2({ name: "portfolio-media" }),\n'),
  ],
])("MEDIA bucket %s fails", (_, config) => {
  expect(() => readMediaBucket({ cwd: fixture({ config }) })).toThrow();
});

test("a commented-out MEDIA decoy beside the real one is ignored", () => {
  const config = configText().replace(
    /MEDIA: .*\n/,
    '// MEDIA: bindings.r2({ name: "decoy-media" }),\n      MEDIA: bindings.r2({ name: "portfolio-media" }),\n',
  );
  expect(readMediaBucket({ cwd: fixture({ config }) })).toBe("portfolio-media");
});

test("the pull's config readers load no e2e code", () => {
  // A resolve hook records every specifier; e2e-cloudflare.mjs imports e2e/constants.ts (test
  // credentials) and must stay out of the production image's import graph.
  const hook = [
    "import { registerHooks } from 'node:module';",
    "globalThis.__resolved = [];",
    "registerHooks({ resolve(s, c, next) { const r = next(s, c); globalThis.__resolved.push(r.url); return r; } });",
  ].join("\n");
  const code = [
    "const m = await import('./scripts/remote-config.mjs');",
    "m.readMediaBucket({ cwd: process.argv[1] });",
    "m.readRemoteConfig({ cwd: process.argv[1] });",
    "m.assertAccount({ cwd: process.argv[1], env: {} });",
    "console.log(JSON.stringify(globalThis.__resolved.filter((u) => /e2e/.test(u))));",
  ].join("\n");
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      `data:text/javascript,${encodeURIComponent(hook)}`,
      "--input-type=module",
      "-e",
      code,
      fixture(),
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout.trim())).toEqual([]);
}, 30_000);
