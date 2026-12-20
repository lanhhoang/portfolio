import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("pull settings reach scripts but never Astro runtime schema", () => {
  const names = ["CF_ACCOUNT_ID", "CF_D1_DATABASE_ID", "CF_R2_BUCKET", "CF_PULL_TOKEN"];
  for (const name of names) {
    expect(readFileSync("compose.yaml", "utf8")).toContain(`${name}: \${${name}:-}`);
    expect(readFileSync(".env.example", "utf8")).toContain(name);
    expect(readFileSync("README.md", "utf8")).toContain(name);
    expect(readFileSync("astro.config.mjs", "utf8")).not.toContain(name);
  }
});
