import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { assertDeployable, parseArgs } from "../../scripts/deploy-guard.mjs";

const cleanEnv = { ...process.env };
delete cleanEnv.CI;
delete cleanEnv.GITHUB_ACTIONS;

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "commit.gpgsign=false",
      "-c",
      "user.name=Deploy Test",
      "-c",
      "user.email=deploy-test@example.invalid",
      ...args,
    ],
    { cwd, encoding: "utf8", env: cleanEnv },
  );
}

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "deploy-guard-"));
  roots.push(root);
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  const peer = join(root, "peer");
  git(root, "init", "-q", "--bare", "--initial-branch=master", origin);
  git(root, "init", "-q", "-b", "master", work);
  writeFileSync(join(work, "tracked.txt"), "initial");
  git(work, "add", "tracked.txt");
  git(work, "commit", "-qm", "initial");
  git(work, "remote", "add", "origin", origin);
  git(work, "push", "-q", "-u", "origin", "master");
  git(root, "clone", "-q", origin, peer);
  return { root, origin, work, peer };
}

function advance(peer: string, text = "new remote commit") {
  writeFileSync(join(peer, "tracked.txt"), text);
  git(peer, "commit", "-qam", "advance remote");
  git(peer, "push", "-q", "origin", "master");
}

test("a clean HEAD equal to origin/master passes", async () => {
  const { work } = fixture();
  await expect(assertDeployable({ cwd: work, env: {} })).resolves.toBeUndefined();
});

test("untracked files block a clean, current master", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "untracked.txt"), "not reviewed");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("working tree");
});

test("an untracked directory blocks", async () => {
  const { work } = fixture();
  mkdirSync(join(work, "new-dir"));
  writeFileSync(join(work, "new-dir", "file.txt"), "x");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("working tree");
});

test("tracked and staged changes block", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "tracked.txt"), "edited");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("working tree");
  git(work, "add", "tracked.txt");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("working tree");
});

test("clean HEAD behind a newly fetched origin is refused", async () => {
  const { work, peer } = fixture();
  advance(peer);
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("HEAD");
});

test("a HEAD ahead of origin/master is refused", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "tracked.txt"), "local only");
  git(work, "commit", "-qam", "local");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("HEAD");
});

test("a divergent HEAD is refused", async () => {
  const { work, peer } = fixture();
  advance(peer);
  writeFileSync(join(work, "tracked.txt"), "local only");
  git(work, "commit", "-qam", "local");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("HEAD");
});

test("a detached HEAD equal to origin/master passes", async () => {
  const { work } = fixture();
  git(work, "checkout", "-q", "--detach");
  await expect(assertDeployable({ cwd: work, env: {} })).resolves.toBeUndefined();
});

test("a fetch failure is refused", async () => {
  const { work, origin } = fixture();
  rmSync(origin, { recursive: true, force: true });
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("fetch");
});

test("a missing remote is refused", async () => {
  const { work } = fixture();
  git(work, "remote", "remove", "origin");
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("fetch");
});

test("a non-repository is refused", async () => {
  const root = mkdtempSync(join(tmpdir(), "deploy-guard-norepo-"));
  roots.push(root);
  await expect(assertDeployable({ cwd: root, env: {} })).rejects.toThrow("working tree");
});

test("a refspec that leaves origin/master stale is refused", async () => {
  const { work, peer } = fixture();
  git(work, "config", "remote.origin.fetch", "+refs/heads/none:refs/remotes/origin/none");
  advance(peer);
  // Fetch updates FETCH_HEAD but not origin/master; HEAD equals the stale origin/master.
  await expect(assertDeployable({ cwd: work, env: {} })).rejects.toThrow("fetch");
});

test("CI=1 returns early without touching Git", async () => {
  await expect(
    assertDeployable({ cwd: join(tmpdir(), "deploy-guard-does-not-exist"), env: { CI: "1" } }),
  ).resolves.toBeUndefined();
});

test("an empty CI does not skip the checks", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "untracked.txt"), "x");
  await expect(assertDeployable({ cwd: work, env: { CI: "" } })).rejects.toThrow("working tree");
});

test("GITHUB_ACTIONS alone does not skip the checks", async () => {
  const { work } = fixture();
  writeFileSync(join(work, "untracked.txt"), "x");
  await expect(assertDeployable({ cwd: work, env: { GITHUB_ACTIONS: "true" } })).rejects.toThrow(
    "working tree",
  );
});

test.each([[["--force"]], [["--skip"]], [["--override"]], [["anything"]]])(
  "argument %j is rejected",
  (argv) => {
    expect(() => parseArgs(argv)).toThrow(/usage/);
  },
);

test("no arguments are accepted", () => {
  expect(() => parseArgs([])).not.toThrow();
});
