// Runs before every production deploy, after `pnpm build:cf:prod`: the account must match the
// config and the built Worker must serve the production origin.
import { assertAccount, assertProductionBuild } from "./remote-config.mjs";

/**
 * @param {{ cwd: string, env: Record<string, string | undefined> }} options
 * @returns {void}
 */
export function runPreflight({ cwd, env }) {
  assertAccount({ cwd, env });
  assertProductionBuild({ cwd });
}

if (import.meta.main) {
  try {
    runPreflight({ cwd: process.cwd(), env: process.env });
    console.log("cf-preflight: account and production origin ok");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
