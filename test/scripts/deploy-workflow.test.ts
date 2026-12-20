import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const PATH = ".github/workflows/deploy.yml";
const SHA_REF = "ref: ${{ github.event.workflow_run.head_sha }}";
const COMMANDS = [
  "pnpm install --frozen-lockfile",
  "pnpm build:cf:prod",
  "node scripts/check-bundle.mjs cloudflare",
  "node scripts/cf-preflight.mjs && node scripts/d1-bookmark.mjs",
  "pnpm db:migrate:cf --remote",
  "cf deploy --prebuilt --no-provision --message",
];
const REMOTE_STEPS = ["Record bookmark", "Apply migrations", "Deploy"];
const CREDENTIALS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"];

function pins(yml: string): string[] {
  return [...yml.matchAll(/uses: (\S+@[0-9a-f]{40})/g)].map((m) => m[1]).sort();
}

/** Every contract assertion, so negative fixtures can prove each one bites. */
function assertContract(yml: string): void {
  expect(yml).toMatch(
    /^on:\n {2}workflow_run:\n {4}workflows: \[Quality\]\n {4}types: \[completed\]\n {4}branches: \[master\]\n/m,
  );
  for (const predicate of [
    "vars.CF_DEPLOY_ENABLED == 'true'",
    "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.event == 'push'",
    "github.event.workflow_run.head_branch == 'master'",
  ])
    expect(yml).toContain(predicate);
  expect(yml).toMatch(/^ {4}environment: production$/m);
  expect(yml).toContain(SHA_REF);
  expect(yml).toContain("DEPLOY_SHA: ${{ github.event.workflow_run.head_sha }}");
  expect(yml).toContain('--message "$DEPLOY_SHA"');
  expect(yml).toContain("persist-credentials: false");
  expect(yml).toMatch(
    /^concurrency:\n {2}group: deploy-production\n {2}cancel-in-progress: false$/m,
  );
  expect(yml).toMatch(/^permissions:\n {2}contents: read$/m);
  for (const banned of [
    "workflow_dispatch",
    "continue-on-error",
    "always()",
    "download-artifact",
    "actions/cache",
    "--force",
    "--secrets-file",
    "github.event.workflow_run.head_commit",
    "github.event.workflow_run.display_title",
  ])
    expect(yml).not.toContain(banned);

  const offsets = COMMANDS.map((c) => yml.indexOf(c));
  expect(offsets.every((n) => n >= 0)).toBe(true);
  expect(offsets).toEqual([...offsets].sort((a, b) => a - b));

  const [head, body] = yml.split(/^ {4}steps:$/m);
  expect(body).toBeDefined();
  for (const name of CREDENTIALS) expect(head).not.toContain(name);
  const steps = body.split(/^ {6}- /m).slice(1);
  expect(steps).toHaveLength(9);
  for (const step of steps) {
    const name = /^name: (.+)$/m.exec(step)?.[1];
    const remote = name !== undefined && REMOTE_STEPS.includes(name);
    for (const cred of CREDENTIALS)
      expect(step.includes(cred), `${cred} in step ${name ?? step.split("\n")[0]}`).toBe(remote);
  }
  expect(steps.map((s) => /^name: (.+)$/m.exec(s)?.[1]).filter(Boolean)).toEqual(REMOTE_STEPS);
}

const yml = readFileSync(PATH, "utf8");

test("deploy consumes exactly the Quality-tested revision in safe order", () => {
  expect(yml).toContain(SHA_REF);
  const commands = [
    "pnpm build:cf:prod",
    "node scripts/check-bundle.mjs cloudflare",
    "node scripts/cf-preflight.mjs && node scripts/d1-bookmark.mjs",
    "pnpm db:migrate:cf --remote",
    "cf deploy --prebuilt --no-provision --message",
  ];
  const offsets = commands.map((command) => yml.indexOf(command));
  expect(offsets.every((n) => n >= 0)).toBe(true);
  expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
});

test("the committed workflow meets the whole contract", () => {
  assertContract(yml);
});

test("action pins equal merged Quality's", () => {
  const quality = readFileSync(".github/workflows/quality.yml", "utf8");
  const qualityPins = new Set(pins(quality));
  const deployPins = pins(yml);
  expect(deployPins).toHaveLength(3);
  for (const pin of deployPins) expect(qualityPins.has(pin), pin).toBe(true);
});

describe("negative fixtures fail the contract", () => {
  const swap = (a: string, b: string) => {
    const i = yml.indexOf(a);
    const j = yml.indexOf(b);
    return yml.slice(0, i) + b + yml.slice(i + a.length, j) + a + yml.slice(j + b.length);
  };
  const fixtures: [string, string][] = [
    [
      "token in job-level env",
      yml.replace(
        "      DEPLOY_TARGET: cloudflare\n",
        "      DEPLOY_TARGET: cloudflare\n      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n",
      ),
    ],
    [
      "account id in job-level env",
      yml.replace(
        "      DEPLOY_TARGET: cloudflare\n",
        "      DEPLOY_TARGET: cloudflare\n      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}\n",
      ),
    ],
    [
      "token in the build step",
      yml.replace(
        "      - run: pnpm build:cf:prod\n",
        "      - run: pnpm build:cf:prod\n        env:\n          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n",
      ),
    ],
    ["activation removed", yml.replace("vars.CF_DEPLOY_ENABLED == 'true' &&", "")],
    ["success removed", yml.replace("github.event.workflow_run.conclusion == 'success' &&", "")],
    ["push removed", yml.replace("github.event.workflow_run.event == 'push' &&", "")],
    ["master removed", yml.replace("github.event.workflow_run.head_branch == 'master'", "true")],
    ["wrong SHA", yml.replace(SHA_REF, "ref: ${{ github.sha }}")],
    ["cancellation", yml.replace("cancel-in-progress: false", "cancel-in-progress: true")],
    ["manual trigger", yml.replace("on:\n", "on:\n  workflow_dispatch:\n")],
    ["migrate before bookmark", swap("Record bookmark", "Apply migrations")],
    [
      "deploy before migrate",
      swap("pnpm db:migrate:cf --remote", "node scripts/cf-preflight.mjs && pnpm exec cf deploy"),
    ],
    [
      "missing bundle check",
      yml.replace("      - run: node scripts/check-bundle.mjs cloudflare\n", ""),
    ],
    ["plain build", yml.replace("pnpm build:cf:prod", "pnpm build:cf")],
    ["forced deploy", yml.replace("--no-provision", "--no-provision --force")],
  ];
  test.each(fixtures)("%s", (_, mutated) => {
    expect(mutated).not.toBe(yml);
    expect(() => assertContract(mutated)).toThrow();
  });
});
