// Refuses a laptop deploy unless the checkout is clean and HEAD is exactly the freshly fetched
// origin/master. A nonempty CI value returns early: CI deploys the exact SHA Quality tested.
// There is no override.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

/**
 * @param {string[]} argv
 * @returns {void}
 */
export function parseArgs(argv) {
  if (argv.length > 0) throw new Error("usage: deploy-guard.mjs (takes no arguments)");
}

/**
 * @param {string} cwd
 * @param {string[]} args
 * @param {string} failure
 * @returns {Promise<string>}
 */
async function git(cwd, args, failure) {
  try {
    const { stdout } = await exec("git", args, { cwd, encoding: "utf8" });
    return stdout;
  } catch {
    throw new Error(`deploy-guard: ${failure}`);
  }
}

/** @param {string} cwd */
async function assertClean(cwd) {
  const status = await git(
    cwd,
    ["status", "--porcelain=v1", "--untracked-files=all"],
    "cannot read the working tree (not a Git repository?)",
  );
  if (status !== "") throw new Error("deploy-guard: the working tree is not clean");
}

/**
 * @param {{ cwd: string, env: Record<string, string | undefined> }} options
 * @returns {Promise<void>}
 */
export async function assertDeployable({ cwd, env }) {
  if (env.CI) return;
  await assertClean(cwd);
  await git(cwd, ["fetch", "--quiet", "origin", "master"], "git fetch origin master failed");
  const fetched = (await git(cwd, ["rev-parse", "FETCH_HEAD"], "fetch left no FETCH_HEAD")).trim();
  const tracking = (
    await git(
      cwd,
      ["rev-parse", "--verify", "refs/remotes/origin/master"],
      "fetch left no origin/master",
    )
  ).trim();
  if (fetched !== tracking)
    throw new Error("deploy-guard: fetch did not update origin/master; check the fetch refspec");
  const head = (await git(cwd, ["rev-parse", "HEAD"], "cannot read HEAD")).trim();
  if (head !== tracking) throw new Error("deploy-guard: HEAD is not origin/master");
  await assertClean(cwd);
}

if (import.meta.main) {
  try {
    parseArgs(process.argv.slice(2));
    await assertDeployable({ cwd: process.cwd(), env: process.env });
    console.log("deploy-guard: clean checkout at origin/master");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
