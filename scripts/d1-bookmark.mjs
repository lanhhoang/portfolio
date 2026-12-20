// Records the remote D1 Time Travel bookmark before a migration or deploy, so data can be
// restored to this point. Prints the database id, time, SHA and bookmark; never credentials.
import { execFileSync } from "node:child_process";
import { assertAccount } from "./remote-config.mjs";
import { runCf } from "./remote-d1.mjs";

/**
 * @param {{ databaseId: string, run: import("./remote-d1.mjs").Run, log: (line: string) => void, sha?: string, now?: () => Date }} options
 * @returns {Promise<string>}
 */
export async function recordBookmark({
  databaseId,
  run,
  log,
  sha = "unknown",
  now = () => new Date(),
}) {
  const stdout = await run(["d1", "time-travel", "get-bookmark", databaseId]);
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("d1-bookmark: get-bookmark returned malformed JSON");
  }
  const bookmark =
    parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? /** @type {Record<string, unknown>} */ (parsed).bookmark
      : undefined;
  if (typeof bookmark !== "string" || bookmark.trim() === "")
    throw new Error("d1-bookmark: get-bookmark returned no bookmark");
  log(
    `d1-bookmark: database ${databaseId} at ${now().toISOString()} sha ${sha} bookmark ${bookmark}`,
  );
  return bookmark;
}

if (import.meta.main) {
  try {
    const { databaseId } = assertAccount({ cwd: process.cwd(), env: process.env });
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    await recordBookmark({ databaseId, run: runCf, log: console.log, sha });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
