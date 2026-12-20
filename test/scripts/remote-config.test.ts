import { spawnSync } from "node:child_process";
import { expect, test, vi } from "vitest";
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
])("account %s", (_, env, ok) => {
  const cwd = fixture();
  const exec = vi.fn();
  if (ok) {
    expect(assertAccount({ cwd, env }).databaseId).toBe(DATABASE);
    expect(() => runPreflight({ cwd, env })).not.toThrow();
  } else {
    expect(() => assertAccount({ cwd, env })).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    expect(() => runPreflight({ cwd, env })).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    expect(() => runCf(["d1", "list"], { cwd, env, exec: exec as never })).toThrow(
      /CLOUDFLARE_ACCOUNT_ID/,
    );
    expect(exec).not.toHaveBeenCalled();
  }
});

test("a build serving the production origin passes", () => {
  const cwd = fixture();
  expect(readProductionOrigin({ cwd })).toBe(ORIGIN);
  expect(() => assertProductionBuild({ cwd })).not.toThrow();
});

test("the local default origin fails", () => {
  const cwd = fixture({ builtSiteUrl: "http://127.0.0.1:4322" });
  expect(() => runPreflight({ cwd, env: {} })).toThrow(/127\.0\.0\.1:4322/);
});

test("a missing build fails", () => {
  expect(() => runPreflight({ cwd: fixture({ builtSiteUrl: null }), env: {} })).toThrow(
    /no Cloudflare build/,
  );
});

test.each([
  ["missing", ""],
  ["http", "SITE_URL=http://portfolio.owner.workers.dev pnpm build:cf"],
  ["path", "SITE_URL=https://portfolio.owner.workers.dev/en pnpm build:cf"],
  ["trailing slash", "SITE_URL=https://portfolio.owner.workers.dev/ pnpm build:cf"],
  ["not workers.dev", "SITE_URL=https://lanhhoang.com pnpm build:cf"],
  ["placeholder", "SITE_URL=https://portfolio.<owner-subdomain>.workers.dev pnpm build:cf"],
  ["extra command", `SITE_URL=${ORIGIN} pnpm build:cf && echo hi`],
])("a malformed build:cf:prod (%s) fails", (_, buildProd) => {
  const cwd = fixture({ buildProd });
  expect(() => runPreflight({ cwd, env: {} })).toThrow(/build:cf:prod/);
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
