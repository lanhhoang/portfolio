// Runs before every production deploy, after `pnpm build:cf:prod`: the account must match the
// config and the built Worker must serve the production origin.
import { assertAccount, assertProductionBuild } from "./remote-config.mjs";

/**
 * @param {{ cwd: string, env: Record<string, string | undefined> }} options
 * @returns {Promise<void>}
 */
export async function runPreflight({ cwd, env }) {
  assertAccount({ cwd, env });
  await assertProductionBuild({ cwd });
}

if (import.meta.main) {
  try {
    await runPreflight({ cwd: process.cwd(), env: process.env });
    console.log("cf-preflight: account and production origin ok");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
