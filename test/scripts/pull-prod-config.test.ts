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

test("push keys are documented but reach neither the container, the app nor CI", () => {
  for (const name of ["CF_PUSH_R2_ACCESS_KEY_ID", "CF_PUSH_R2_SECRET_ACCESS_KEY"]) {
    for (const doc of [".env.example", "README.md", "docs/operations.md"])
      expect(readFileSync(doc, "utf8")).toContain(name);
    expect(readFileSync(".env.example", "utf8")).not.toMatch(new RegExp(`^#? ?${name}=`, "m"));
    for (const file of ["compose.yaml", "astro.config.mjs", ".github/workflows/deploy.yml"])
      expect(readFileSync(file, "utf8")).not.toContain(name);
  }
});
